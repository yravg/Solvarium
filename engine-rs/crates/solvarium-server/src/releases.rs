//! Port of `server/releases.mjs`: GET /v1/apps/release_info, the public release feed of the desktop app, read from releases.json in
//! SCHEDMATE_DATA_DIR. The file is a trust boundary: every entry is checked as `cleanApp` does (the JS regex tests coerce with
//! `String(v)`, so a value such as `["1.2.3"]` passes the version test and is written back as it is), a malformed entry is dropped,
//! and no path or parse error reaches the answer (server log only). No file, no data dir or an unreadable file answers `{ apps: [] }`.
//! Same JS failure kept: a `sha256` that passes the test but is not a string (an array) throws in Node (`toLowerCase`), here 500 too.

use crate::js;
use crate::jsvalue::{self, JsValue};

const MAX_FILE: usize = 1024 * 1024;

fn alnum_lower(c: u8) -> bool {
    c.is_ascii_lowercase() || c.is_ascii_digit()
}

/// `/^[a-z0-9][a-z0-9-]{0,63}$/`
fn id_ok(s: &str) -> bool {
    let b = s.as_bytes();
    (1..=64).contains(&b.len())
        && alnum_lower(b[0])
        && b[1..].iter().all(|c| alnum_lower(*c) || *c == b'-')
}

/// `/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]{1,64})?$/`
fn version_ok(s: &str) -> bool {
    let b = s.as_bytes();
    let mut i = 0;
    for part in 0..3 {
        let start = i;
        while b.get(i).is_some_and(u8::is_ascii_digit) {
            i += 1;
        }
        if i == start || (part < 2 && b.get(i) != Some(&b'.')) {
            return false;
        }
        if part < 2 {
            i += 1;
        }
    }
    match b.get(i) {
        None => true,
        Some(b'-' | b'+') => {
            let rest = &b[i + 1..];
            (1..=64).contains(&rest.len())
                && rest
                    .iter()
                    .all(|c| c.is_ascii_alphanumeric() || *c == b'.' || *c == b'-')
        }
        _ => false,
    }
}

/// `/^(?:windows|macos|linux)-(?:x86_64|aarch64)$/`
fn platform_ok(s: &str) -> bool {
    s.split_once('-').is_some_and(|(os, arch)| {
        matches!(os, "windows" | "macos" | "linux") && matches!(arch, "x86_64" | "aarch64")
    })
}

/// `/^[0-9a-f]{64}$/i`
fn sha_ok(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|c| c.is_ascii_hexdigit())
}

/// `/^[A-Za-z0-9+/]{86}==$/`
fn sig_ok(s: &str) -> bool {
    s.len() == 88
        && s.ends_with("==")
        && s.as_bytes()[..86]
            .iter()
            .all(|c| c.is_ascii_alphanumeric() || *c == b'+' || *c == b'/')
}

/// `RE.test(v)`: the pattern on `String(v)` (`undefined` for a missing key).
fn test(re: fn(&str) -> bool, v: Option<&JsValue>) -> bool {
    re(&jsvalue::to_js_string(v))
}

/// `obj(x)`: a non-null object that is not an array.
fn obj(v: Option<&JsValue>) -> bool {
    matches!(v, Some(JsValue::Obj(_)))
}

/// `httpsUrl(u)`: the string itself when it is at most 2048 UTF-16 units and parses (WHATWG URL) with the https scheme.
fn https_url(v: Option<&JsValue>) -> Option<&str> {
    let u = v?.as_str()?;
    (js::utf16_len(u) <= 2048 && url::Url::parse(u).is_ok_and(|p| p.scheme() == "https"))
        .then_some(u)
}

/// A key of the JS `Set` of seen ids (SameValueZero): an array or object id is never equal to another.
#[derive(PartialEq)]
enum Seen {
    Undefined,
    Prim(String),
    Unique,
}

/// `cleanApp(a)` as JSON text and the id for the dedupe, or `None` to drop the entry; `Err` where the JS throws.
fn clean_app(a: &JsValue) -> Result<Option<(String, Seen)>, String> {
    let id = a.get("id");
    let name = a.get("name").and_then(JsValue::as_str);
    if !obj(Some(a))
        || !test(id_ok, id)
        || name.is_none_or(|n| js::trim(n).is_empty() || js::utf16_len(n) > 100)
        || !test(version_ok, a.get("version"))
    {
        return Ok(None);
    }
    let published = a
        .get("published_at")
        .and_then(JsValue::as_str)
        .map(jsvalue::date_parse)
        .filter(|t| t.is_finite());
    let (Some(published), Some(JsValue::Obj(platforms))) = (published, a.get("platforms")) else {
        return Ok(None);
    };
    let mut out: Vec<(String, String)> = Vec::new();
    for (k, p) in platforms {
        let url = if obj(Some(p)) {
            https_url(p.get("url"))
        } else {
            None
        };
        let size = p.get("size").and_then(|s| match s {
            JsValue::Num(n)
                if n.fract() == 0.0 && n.abs() <= 9_007_199_254_740_991.0 && *n > 0.0 =>
            {
                Some(*n)
            }
            _ => None,
        });
        let sig = p.get("sig");
        let (Some(url), Some(size)) = (url, size) else {
            continue;
        };
        if !platform_ok(k)
            || !test(sha_ok, p.get("sha256"))
            || sig.is_some_and(|s| !test(sig_ok, Some(s)))
        {
            continue;
        }
        let Some(sha) = p.get("sha256").and_then(JsValue::as_str) else {
            return Err("TypeError: p.sha256.toLowerCase is not a function".into());
        };
        let mut entry = vec![
            (
                "url".to_string(),
                serde_json::Value::String(url.into()).to_string(),
            ),
            (
                "sha256".to_string(),
                serde_json::Value::String(sha.to_lowercase()).to_string(),
            ),
            ("size".to_string(), js::number_json(size)),
        ];
        if let Some(s) = sig.filter(|s| s.truthy()) {
            entry.push(("sig".to_string(), jsvalue::stringify(s)));
        }
        out.push((k.clone(), js::object_raw(entry)));
    }
    if out.is_empty() {
        return Ok(None);
    }
    let seen = match id {
        None => Seen::Undefined,
        Some(JsValue::Arr(_) | JsValue::Obj(_)) => Seen::Unique,
        Some(JsValue::Num(n)) if *n == 0.0 => Seen::Prim("n:0".into()),
        Some(v @ JsValue::Num(_)) => Seen::Prim(format!("n:{}", jsvalue::to_js_string(Some(v)))),
        Some(v @ JsValue::Str(_)) => Seen::Prim(format!("s:{}", jsvalue::to_js_string(Some(v)))),
        Some(v) => Seen::Prim(format!("o:{}", jsvalue::to_js_string(Some(v)))),
    };
    let mut fields = Vec::new();
    if let Some(id) = id {
        fields.push(("id".to_string(), jsvalue::stringify(id)));
    }
    let release_notes = https_url(a.get("release_notes_url")).map_or_else(
        || "null".to_string(),
        |u| serde_json::Value::String(u.into()).to_string(),
    );
    fields.extend([
        (
            "name".to_string(),
            serde_json::Value::String(js::trim(name.unwrap_or("")).into()).to_string(),
        ),
        (
            "version".to_string(),
            a.get("version")
                .map_or_else(|| "null".into(), jsvalue::stringify),
        ),
        (
            "published_at".to_string(),
            serde_json::Value::String(jsvalue::to_iso(published)).to_string(),
        ),
        ("release_notes_url".to_string(), release_notes),
        ("platforms".to_string(), js::object_raw(out)),
    ]);
    Ok(Some((js::object_raw(fields), seen)))
}

/// `readReleases(dataDir)` -> the answer text; `Err` where the JS throws (500).
pub fn read(data_dir: &str) -> Result<String, String> {
    const EMPTY: &str = r#"{"apps":[]}"#;
    if data_dir.is_empty() {
        return Ok(EMPTY.into());
    }
    let bytes = match std::fs::read(std::path::Path::new(data_dir).join("releases.json")) {
        Ok(b) => b,
        Err(e) => {
            if e.kind() != std::io::ErrorKind::NotFound {
                eprintln!("release feed: cannot read releases.json: {:?}", e.kind());
            }
            return Ok(EMPTY.into());
        }
    };
    let text = String::from_utf8_lossy(&bytes);
    let doc = (js::utf16_len(&text) <= MAX_FILE)
        .then(|| jsvalue::parse(&text).ok())
        .flatten();
    let Some(JsValue::Arr(apps)) = doc
        .as_ref()
        .filter(|d| matches!(d, JsValue::Obj(_)))
        .and_then(|d| d.get("apps"))
    else {
        eprintln!("release feed: releases.json is not {{ apps: [...] }}");
        return Ok(EMPTY.into());
    };
    let mut seen: Vec<Seen> = Vec::new();
    let mut out = Vec::new();
    for a in apps {
        if let Some((text, id)) = clean_app(a)? {
            if id != Seen::Unique && seen.contains(&id) {
                continue;
            }
            seen.push(id);
            out.push(text);
        }
    }
    Ok(format!(r#"{{"apps":[{}]}}"#, out.join(",")))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn feed(json: &str) -> String {
        let dir =
            std::env::temp_dir().join(format!("rs-releases-{}-{}", std::process::id(), json.len()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("releases.json"), json).unwrap();
        let out = read(dir.to_str().unwrap()).unwrap();
        std::fs::remove_dir_all(&dir).unwrap();
        out
    }

    #[test]
    fn cleans_like_clean_app() {
        assert_eq!(read("").unwrap(), r#"{"apps":[]}"#);
        assert_eq!(read("/nonexistent-dir-for-test").unwrap(), r#"{"apps":[]}"#);
        let sha = "A".repeat(64);
        let doc = format!(
            r#"{{"apps":[{{"id":"app","name":" N ","version":"1.2.3","published_at":"2026-01-01","platforms":{{"macos-aarch64":{{"url":"https://x.test/a","sha256":"{sha}","size":1.0}},"bad":{{}}}}}},{{"id":"app","name":"dup","version":"1.0.0","published_at":"2026-01-01","platforms":{{"linux-x86_64":{{"url":"https://x.test/b","sha256":"{sha}","size":2}}}}}}]}}"#
        );
        assert_eq!(
            feed(&doc),
            format!(
                r#"{{"apps":[{{"id":"app","name":"N","version":"1.2.3","published_at":"2026-01-01T00:00:00.000Z","release_notes_url":null,"platforms":{{"macos-aarch64":{{"url":"https://x.test/a","sha256":"{}","size":1}}}}}}]}}"#,
                "a".repeat(64)
            )
        );
        assert_eq!(feed("[]"), r#"{"apps":[]}"#);
    }
}
