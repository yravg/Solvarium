//! Port of `server/licence.mjs` and the `verifyLicence` it runs (`app/src/workspace/logic/licenceKey.js`): GET /api/licence/status
//! -> `{ configured }`, POST /api/licence/check `{ token, machine }` -> the verdict. Stateless; the vendor PUBLIC key
//! (SCHEDMATE_LICENCE_PUBLIC_KEY, base64url raw Ed25519) is the only input. Base64url is read like the JS (`atob` is forgiving: the
//! unused bits of the last character are ignored). A key that is not 32 bytes is `bad-key`; 32 bytes that are not a curve point fail
//! the signature (`bad-signature`), as WebCrypto in Node does.
//! Known differences: the dates of the payload go through [`crate::jsvalue::date_parse`] (ECMAScript format only, see there); WebCrypto
//! (OpenSSL) and ed25519-dalek may disagree on crafted non-canonical point encodings, which no issued key carries.

use crate::js;
use crate::jsvalue::{self, JsValue};
use ed25519_dalek::{Signature, Verifier, VerifyingKey};
use serde_json::{Value, json};

const MAX_TOKEN: usize = 4096;
const MAX_MACHINE: usize = 64;
const DAY: f64 = 86_400_000.0;
const PAID: [&str; 3] = ["pro", "standard", "lite"];

/// `String(env.SCHEDMATE_LICENCE_PUBLIC_KEY || '').trim()`.
pub fn key_of(raw: Option<&str>) -> String {
    js::trim(raw.unwrap_or("")).to_string()
}

/// GET /api/licence/status
pub fn status(key: &str) -> String {
    js::object(vec![("configured".into(), json!(!key.is_empty()))])
}

/// POST /api/licence/check: `Err((400, sentence))` for a refusal, else the verdict JSON.
pub fn check(body: &Value, key: &str, now: f64) -> Result<String, (u16, &'static str)> {
    let get = |k: &str| match body {
        Value::Object(o) => o.get(k),
        _ => None,
    };
    let token = match get("token") {
        Some(Value::String(t)) if !js::trim(t).is_empty() => t,
        _ => return Err((400, "Paste a licence key first.")),
    };
    if js::utf16_len(token) > MAX_TOKEN {
        return Err((400, "The licence key is too long."));
    }
    let machine = match get("machine") {
        None | Some(Value::Null) => None,
        Some(Value::String(m)) if js::utf16_len(m) <= MAX_MACHINE => Some(m.as_str()),
        Some(_) => return Err((400, "The machine ID is not valid.")),
    };
    Ok(verify(js::trim(token), key, now, machine))
}

/// `fromB64u(s)`: `None` where the JS throws.
pub fn from_b64u(s: &str) -> Option<Vec<u8>> {
    let b = s.as_bytes();
    if b.is_empty()
        || !b
            .iter()
            .all(|c| c.is_ascii_alphanumeric() || *c == b'_' || *c == b'-')
        || b.len() % 4 == 1
    {
        return None;
    }
    let val = |c: u8| -> u32 {
        match c {
            b'A'..=b'Z' => u32::from(c - b'A'),
            b'a'..=b'z' => u32::from(c - b'a') + 26,
            b'0'..=b'9' => u32::from(c - b'0') + 52,
            b'-' => 62,
            _ => 63,
        }
    };
    let mut out = Vec::with_capacity(b.len() * 3 / 4);
    for chunk in b.chunks(4) {
        let n = chunk
            .iter()
            .enumerate()
            .fold(0u32, |acc, (i, c)| acc | val(*c) << (18 - 6 * i));
        let bytes = n.to_be_bytes();
        out.extend_from_slice(&bytes[1..chunk.len()]);
    }
    Some(out)
}

fn fail(code: &str, text: &str) -> String {
    js::object(vec![
        ("ok".into(), json!(false)),
        ("code".into(), json!(code)),
        ("text".into(), json!(text)),
    ])
}

/// `verifyLicence(token, publicKey, { now, machine })`.
pub fn verify(token: &str, public_key: &str, now: f64, machine: Option<&str>) -> String {
    const MALFORMED: &str = "The licence key is not in the expected form.";
    let parts: Vec<&str> = token.split('.').collect();
    let [p0, p1] = parts.as_slice() else {
        return fail("malformed", MALFORMED);
    };
    if p0.is_empty() || p1.is_empty() {
        return fail("malformed", MALFORMED);
    }
    let (Some(body), Some(sig)) = (from_b64u(p0), from_b64u(p1)) else {
        return fail("malformed", MALFORMED);
    };
    let Some(key) = from_b64u(public_key).and_then(|k| <[u8; 32]>::try_from(k).ok()) else {
        return fail("bad-key", "The vendor key is not readable.");
    };
    let good = VerifyingKey::from_bytes(&key).ok().is_some_and(|vk| {
        Signature::from_slice(&sig)
            .ok()
            .is_some_and(|s| vk.verify(&body, &s).is_ok())
    });
    if !good {
        return fail(
            "bad-signature",
            "The licence key was not issued for this product or was changed.",
        );
    }
    let text = body.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(&body);
    let Some(lic) = std::str::from_utf8(text)
        .ok()
        .and_then(|t| jsvalue::parse(t).ok())
    else {
        return fail("payload", "The licence key carries no readable licence.");
    };
    let holder = lic.get("holder").and_then(JsValue::as_str);
    if !lic.truthy() || holder.is_none_or(|h| js::trim(h).is_empty()) {
        return fail("payload", "The licence key names no holder.");
    }
    let edition = lic.get("edition").and_then(JsValue::as_str);
    if !edition.is_some_and(|e| PAID.contains(&e)) {
        return fail(
            "edition",
            "The licence key names an edition this version does not know.",
        );
    }
    let present = |k: &str| lic.get(k).filter(|v| **v != JsValue::Null);
    let date = |k: &str| present(k).map(|v| jsvalue::date_parse(&jsvalue::to_js_string(Some(v))));
    let (from, to) = (date("issued"), date("expires"));
    if from.is_some_and(f64::is_nan) || to.is_some_and(f64::is_nan) {
        return fail("payload", "The licence key has an unreadable date.");
    }
    if from.is_some_and(|f| now < f) {
        let s = jsvalue::to_js_string(present("issued"));
        return fail("not-yet", &format!("The licence key starts on {s}."));
    }
    if to.is_some_and(|t| now >= t + DAY) {
        let s = jsvalue::to_js_string(present("expires"));
        return fail("expired", &format!("The licence key expired on {s}."));
    }
    if let Some(m) = present("machine")
        && m.as_str() != machine
    {
        return fail("machine", "The licence key is bound to another machine.");
    }
    let or_null = |k: &str| present(k).map_or_else(|| "null".to_string(), jsvalue::stringify);
    js::object_raw(vec![
        ("ok".into(), "true".into()),
        ("edition".into(), json!(edition).to_string()),
        ("holder".into(), json!(holder).to_string()),
        ("issued".into(), or_null("issued")),
        ("expires".into(), or_null("expires")),
        ("machine".into(), or_null("machine")),
    ])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn b64u_like_atob() {
        assert_eq!(from_b64u("QQ"), Some(b"A".to_vec()));
        assert_eq!(from_b64u("QR"), Some(b"A".to_vec()), "unused bits ignored");
        assert_eq!(from_b64u("QUJD"), Some(b"ABC".to_vec()));
        assert_eq!(from_b64u("_-8"), Some(vec![0xff, 0xef]));
        assert_eq!(from_b64u("a"), None);
        assert_eq!(from_b64u(""), None);
        assert_eq!(from_b64u("QQ=="), None);
    }

    #[test]
    fn refusals_before_the_key() {
        let k = key_of(Some("  "));
        assert_eq!(status(&k), r#"{"configured":false}"#);
        assert_eq!(
            check(&Value::Null, &k, 0.0),
            Err((400, "Paste a licence key first."))
        );
        assert_eq!(
            check(&json!({"token":"  "}), &k, 0.0),
            Err((400, "Paste a licence key first."))
        );
        let long = "a".repeat(4097);
        assert_eq!(
            check(&json!({"token": long}), &k, 0.0),
            Err((400, "The licence key is too long."))
        );
        assert_eq!(
            check(&json!({"token":"a.b","machine":5}), &k, 0.0),
            Err((400, "The machine ID is not valid."))
        );
        assert!(
            check(&json!({"token":"a.b"}), &k, 0.0)
                .unwrap()
                .contains("malformed")
        );
        assert!(
            check(&json!({"token":"QQ.QQ"}), &k, 0.0)
                .unwrap()
                .contains("bad-key")
        );
        let zero = "A".repeat(43);
        assert!(verify("QQ.QQ", &zero, 0.0, None).contains("bad-signature"));
    }
}
