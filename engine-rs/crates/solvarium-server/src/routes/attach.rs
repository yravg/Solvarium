//! The attachments of POST /api/ai/shell/turn: the Rust twin of server/chat/attach.mjs (port of Clausarium 9b446c97). An entry is
//! { name, data } (an uploaded file, base64) or { path } (an @mentioned path, read only inside SOLV_ATTACH_ROOTS, before and after
//! symlinks). At most 2 MB a file; text / PDF / xlsx become text, a binary is refused. Same text and messages as Node (parity
//! scenario app/scripts/server-rs/09-ai-chat.mjs). The block joins the system prompt, so the egress redaction applies to it.
use flate2::{Decompress, FlushDecompress, Status};
use regex::Regex;
use serde_json::Value;
use std::path::{Component, Path, PathBuf};
use std::sync::OnceLock;

pub(crate) const FILE_BYTES: usize = 2 * 1024 * 1024;
pub(crate) const FILE_CHARS: usize = 60000;
pub(crate) const TOTAL_CHARS: usize = 200000;
const INFLATE_MAX: usize = 8 * 1024 * 1024;
pub(crate) const HEAD: &str =
    "--- ATTACHED FILES (added by the planner, read-only; not the open schedule) ---";
const NO_ROOTS: &str = "Mentioned paths are read only from folders granted on this computer, or from a server's allowed folders (SOLV_ATTACH_ROOTS); attach the file instead.";
const SKIP: [&[u8]; 7] = [
    b"/Image",
    b"/Length1",
    b"/XRef",
    b"/ObjStm",
    b"/Type1C",
    b"/CIDFontType0C",
    b"/OpenType",
];

fn outside(n: &str) -> String {
    format!("{n}: that path is outside the allowed folders.")
}
fn too_large(n: &str) -> String {
    format!("{n}: larger than 2 MB; attach a smaller file or paste the part you need.")
}
fn binary(n: &str) -> String {
    format!("{n}: binary files cannot be read; attach text, PDF or xlsx.")
}

fn re(cell: &'static OnceLock<Option<Regex>>, pat: &str) -> Option<&'static Regex> {
    cell.get_or_init(|| Regex::new(pat).ok()).as_ref()
}

fn atrim(s: &str) -> &str {
    s.trim_matches(|c| matches!(c, ' ' | '\t' | '\r' | '\n' | '\x0c' | '\x0b' | '\0'))
}

fn base_name(p: &str) -> String {
    p.split(['/', '\\'])
        .rfind(|s| !s.is_empty())
        .unwrap_or("")
        .to_string()
}

fn js_string(v: Option<&Value>) -> String {
    match v {
        None | Some(Value::Null) => String::new(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(Value::Object(_)) => "[object Object]".into(),
        Some(Value::Array(_)) => String::new(),
    }
}

fn clean_name(s: &str) -> String {
    let no_ctl: String = s
        .chars()
        .filter(|c| !(*c < '\u{20}' || *c == '\u{7f}'))
        .collect();
    let out: String = atrim(&no_ctl).chars().take(120).collect();
    if out.is_empty() { "file".into() } else { out }
}

fn ext_of(n: &str) -> String {
    match n.rfind('.') {
        Some(i) if i > 0 => n[i + 1..].to_lowercase(),
        _ => String::new(),
    }
}

/// SOLV_ATTACH_ROOTS: the absolute folders (path-delimiter list) a mentioned path may be read from.
pub(crate) fn roots_of(raw: Option<&str>) -> Vec<String> {
    let raw = raw.unwrap_or("");
    if raw.trim().is_empty() {
        return vec![];
    }
    let d = if cfg!(windows) { ';' } else { ':' };
    raw.split(d)
        .map(str::trim)
        .filter(|s| !s.is_empty() && Path::new(s).is_absolute())
        .map(String::from)
        .collect()
}

/// `isLocalServer` of server/chat/attach.mjs (the demo-users rule): not NODE_ENV=production, and APP_URL unset or on this machine.
pub(crate) fn is_local_server(node_env: &str, app_url: &str) -> bool {
    static LOCAL: OnceLock<Option<Regex>> = OnceLock::new();
    node_env != "production"
        && (app_url.is_empty()
            || re(
                &LOCAL,
                r"(?i)^https?://(localhost|127\.0\.0\.1)(:[0-9]+)?(/|$)",
            )
            .is_some_and(|r| r.is_match(app_url)))
}

/// The folders granted on this computer (app/fs-grants.local.json, as app/cliPty.mjs): absolute paths only.
pub(crate) fn granted_roots(file: &Path) -> Vec<String> {
    let Ok(text) = std::fs::read_to_string(file) else {
        return vec![];
    };
    let Ok(j) = serde_json::from_str::<Value>(&text) else {
        return vec![];
    };
    j.get("grants")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(|g| g.get("path").and_then(Value::as_str))
                .filter(|p| Path::new(p).is_absolute())
                .map(String::from)
                .collect()
        })
        .unwrap_or_default()
}

/// `rootsOf(process.env)`: SOLV_ATTACH_ROOTS when set; else, on a local server, the granted folders (SOLV_FS_GRANTS moves the file).
pub(crate) fn roots_from_env() -> Vec<String> {
    let var = |k: &str| std::env::var(k).unwrap_or_default();
    let raw = var("SOLV_ATTACH_ROOTS");
    if !raw.trim().is_empty() {
        return roots_of(Some(&raw));
    }
    if !is_local_server(&var("NODE_ENV"), &var("APP_URL")) {
        return vec![];
    }
    let file = std::env::var_os("SOLV_FS_GRANTS")
        .filter(|v| !v.is_empty())
        .map_or_else(
            || {
                crate::routes::pdf::repo_root()
                    .join("app")
                    .join("fs-grants.local.json")
            },
            PathBuf::from,
        );
    granted_roots(&file)
}

/// path.resolve: absolute, `.` and `..` folded without touching the disk.
fn lexical(base: &Path, p: &str) -> PathBuf {
    let full = if Path::new(p).is_absolute() {
        PathBuf::from(p)
    } else {
        base.join(p)
    };
    let mut out = PathBuf::new();
    for c in full.components() {
        match c {
            Component::Prefix(_) | Component::RootDir | Component::Normal(_) => out.push(c),
            Component::CurDir => {}
            Component::ParentDir => {
                if out.parent().is_some() {
                    out.pop();
                }
            }
        }
    }
    out
}

fn inside(p: &Path, r: &Path) -> bool {
    let (p, r) = (p.to_string_lossy(), r.to_string_lossy());
    let sep = std::path::MAIN_SEPARATOR;
    p == r || {
        let pre = if r.ends_with(sep) {
            r.to_string()
        } else {
            format!("{r}{sep}")
        };
        p.starts_with(&pre)
    }
}

fn read_path(raw: &str, name: &str, roots: &[String]) -> Result<Vec<u8>, String> {
    if roots.is_empty() {
        return Err(NO_ROOTS.into());
    }
    let lex: Vec<PathBuf> = roots.iter().map(|r| lexical(Path::new("/"), r)).collect();
    let real: Vec<PathBuf> = lex
        .iter()
        .filter_map(|r| std::fs::canonicalize(r).ok())
        .collect();
    let want = lexical(&lex[0], raw);
    if !lex.iter().chain(real.iter()).any(|r| inside(&want, r)) {
        return Err(outside(name));
    }
    let Ok(at) = std::fs::canonicalize(&want) else {
        return Err(format!("{name}: no such file in the allowed folders."));
    };
    if !real.iter().any(|r| inside(&at, r)) {
        return Err(outside(name));
    }
    let Ok(md) = std::fs::metadata(&at) else {
        return Err(format!("{name}: no such file in the allowed folders."));
    };
    if md.is_dir() {
        return Err(format!("{name}: is a folder, not a file; mention a file."));
    }
    if !md.is_file() {
        return Err(format!("{name}: no such file in the allowed folders."));
    }
    if md.len() > FILE_BYTES as u64 {
        return Err(too_large(name));
    }
    std::fs::read(&at).map_err(|_| format!("{name}: no such file in the allowed folders."))
}

fn from_b64(data: &str, name: &str) -> Result<Vec<u8>, String> {
    static B64: OnceLock<Option<Regex>> = OnceLock::new();
    if !re(&B64, r"^[A-Za-z0-9+/]*={0,2}$").is_some_and(|r| r.is_match(data)) {
        return Err(format!("{name}: the file data is not base64."));
    }
    if data.len() > FILE_BYTES.div_ceil(3) * 4 + 4 {
        return Err(too_large(name));
    }
    Ok(crate::routes::plugins::b64_decode(data))
}

/// zlib (`zlib` true) or raw deflate, whole stream only, at most 8 MB out: Node's inflateSync / inflateRawSync with maxOutputLength.
fn inflate(data: &[u8], zlib: bool) -> Option<Vec<u8>> {
    let mut d = Decompress::new(zlib);
    let mut out: Vec<u8> = Vec::with_capacity(data.len().saturating_mul(4).min(INFLATE_MAX));
    loop {
        if out.len() > INFLATE_MAX {
            return None;
        }
        if out.capacity() - out.len() < 32 * 1024 {
            out.reserve(64 * 1024);
        }
        let (i0, o0) = (d.total_in(), d.total_out());
        let from = usize::try_from(i0).ok()?;
        let st = d
            .decompress_vec(data.get(from..)?, &mut out, FlushDecompress::None)
            .ok()?;
        if st == Status::StreamEnd {
            break;
        }
        if d.total_in() == i0 && d.total_out() == o0 {
            return None;
        }
    }
    (out.len() <= INFLATE_MAX).then_some(out)
}

fn find(h: &[u8], n: &[u8], from: usize) -> Option<usize> {
    if from > h.len() || n.len() > h.len() {
        return None;
    }
    h[from..]
        .windows(n.len())
        .position(|w| w == n)
        .map(|i| i + from)
}
fn rfind(h: &[u8], n: &[u8]) -> Option<usize> {
    h.windows(n.len()).rposition(|w| w == n)
}
fn contains(h: &[u8], n: &[u8]) -> bool {
    find(h, n, 0).is_some()
}

fn lit_string(c: &[u8], i: usize) -> (String, usize) {
    let (mut depth, mut j, mut s) = (1u32, i + 1, String::new());
    let n = c.len();
    while j < n {
        let ch = c[j];
        if ch == b'\\' {
            let nx = c.get(j + 1).copied();
            j += 2;
            let Some(nx) = nx else { break };
            match nx {
                b'n' => s.push('\n'),
                b'r' => s.push('\r'),
                b't' => s.push('\t'),
                b'b' => s.push('\u{8}'),
                b'f' => s.push('\u{c}'),
                b'0'..=b'7' => {
                    let mut o = u32::from(nx - b'0');
                    let mut k = 1;
                    while k < 3 && j < n && (b'0'..=b'7').contains(&c[j]) {
                        o = o * 8 + u32::from(c[j] - b'0');
                        j += 1;
                        k += 1;
                    }
                    s.push(char::from((o & 0xff) as u8));
                }
                b'\r' => {
                    if c.get(j) == Some(&b'\n') {
                        j += 1;
                    }
                }
                b'\n' => {}
                other => s.push(char::from(other)),
            }
            continue;
        }
        if ch == b'(' {
            depth += 1;
        } else if ch == b')' {
            depth -= 1;
            if depth == 0 {
                j += 1;
                break;
            }
        }
        s.push(char::from(ch));
        j += 1;
    }
    (s, j)
}

fn content_text(c: &[u8]) -> String {
    let is_alpha = |b: u8| b.is_ascii_alphabetic();
    let is_ws = |b: u8| matches!(b, b' ' | b'\t' | b'\r' | b'\n' | b'\x0c' | b'\0');
    let is_delim = |b: u8| b"()<>[]{}/%".contains(&b);
    let (mut lines, mut line, mut in_text, mut pending): (Vec<String>, String, bool, Vec<String>) =
        (vec![], String::new(), false, vec![]);
    let flush = |line: &mut String, lines: &mut Vec<String>| {
        let t = atrim(line);
        if !t.is_empty() {
            lines.push(t.to_string());
        }
        line.clear();
    };
    let (n, mut i) = (c.len(), 0usize);
    while i < n {
        let ch = c[i];
        if ch == b'%' {
            while i < n && c[i] != b'\n' && c[i] != b'\r' {
                i += 1;
            }
            continue;
        }
        if ch == b'(' {
            let (s, end) = lit_string(c, i);
            i = end;
            if in_text {
                pending.push(s);
            }
            continue;
        }
        if ch == b'<' {
            if c.get(i + 1) == Some(&b'<') {
                i += 2;
                continue;
            }
            i = find(c, b">", i).map_or(n, |e| e + 1);
            continue;
        }
        if ch == b'/' {
            i += 1;
            while i < n && !is_delim(c[i]) && !is_ws(c[i]) {
                i += 1;
            }
            continue;
        }
        if is_alpha(ch) || ch == b'\'' || ch == b'"' {
            let mut j = i + 1;
            if is_alpha(ch) {
                while j < n && (is_alpha(c[j]) || c[j] == b'*') {
                    j += 1;
                }
            }
            let op = &c[i..j];
            i = j;
            match op {
                b"BT" => {
                    in_text = true;
                    pending.clear();
                }
                b"ET" => {
                    flush(&mut line, &mut lines);
                    in_text = false;
                    pending.clear();
                }
                b"Tj" | b"TJ" => line.push_str(&pending.drain(..).collect::<String>()),
                b"'" | b"\"" => {
                    flush(&mut line, &mut lines);
                    line.push_str(&pending.drain(..).collect::<String>());
                }
                b"Td" | b"TD" | b"T*" => {
                    flush(&mut line, &mut lines);
                    pending.clear();
                }
                _ => pending.clear(),
            }
            continue;
        }
        i += 1;
    }
    flush(&mut line, &mut lines);
    lines.join("\n")
}

fn pdf_text(b: &[u8]) -> String {
    let (mut out, mut pos) = (Vec::<String>::new(), 0usize);
    while let Some(i) = find(b, b"stream", pos) {
        if i >= 3 && &b[i - 3..i] == b"end" {
            pos = i + 6;
            continue;
        }
        let mut start = i + 6;
        if b.get(start) == Some(&b'\r') {
            start += 1;
        }
        if b.get(start) == Some(&b'\n') {
            start += 1;
        }
        let Some(j) = find(b, b"endstream", start) else {
            break;
        };
        pos = j + 9;
        let head = &b[i.saturating_sub(512)..i];
        let dict = rfind(head, b"obj").map_or(head, |o| &head[o..]);
        if SKIP.iter().any(|k| contains(dict, k)) {
            continue;
        }
        let raw = &b[start..j];
        let data: Vec<u8> = if contains(dict, b"/FlateDecode") {
            match inflate(raw, true) {
                Some(d) => d,
                None => continue,
            }
        } else if contains(dict, b"/Filter") {
            continue;
        } else {
            raw.to_vec()
        };
        let t = content_text(&data);
        if !t.is_empty() {
            out.push(t);
        }
    }
    out.join("\n")
}

fn u16le(b: &[u8], i: usize) -> usize {
    usize::from(u16::from_le_bytes([b[i], b[i + 1]]))
}
fn u32le(b: &[u8], i: usize) -> usize {
    u32::from_le_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]]) as usize
}

fn unzip(b: &[u8], want: impl Fn(&str) -> bool) -> Option<Vec<(String, Vec<u8>)>> {
    if b.len() < 22 {
        return None;
    }
    let lo = b.len().saturating_sub(65557);
    let e = (lo..=b.len() - 22)
        .rev()
        .find(|&i| u32le(b, i) == 0x0605_4b50)?;
    let count = u16le(b, e + 10);
    let mut p = u32le(b, e + 16);
    let mut out: Vec<(String, Vec<u8>)> = vec![];
    for _ in 0..count {
        if p + 46 > b.len() || u32le(b, p) != 0x0201_4b50 {
            return None;
        }
        let (method, csize, nlen) = (u16le(b, p + 10), u32le(b, p + 20), u16le(b, p + 28));
        let loff = u32le(b, p + 42);
        let name: String = b
            .get(p + 46..p + 46 + nlen)?
            .iter()
            .map(|&c| char::from(c))
            .collect();
        p += 46 + nlen + u16le(b, p + 30) + u16le(b, p + 32);
        if !want(&name) {
            continue;
        }
        if loff + 30 > b.len() || u32le(b, loff) != 0x0403_4b50 {
            return None;
        }
        let ds = loff + 30 + u16le(b, loff + 26) + u16le(b, loff + 28);
        if ds + csize > b.len() {
            return None;
        }
        let raw = &b[ds..ds + csize];
        let data = match method {
            0 => raw.to_vec(),
            8 => inflate(raw, false)?,
            _ => return None,
        };
        match out.iter_mut().find(|(n, _)| *n == name) {
            Some(slot) => slot.1 = data,
            None => out.push((name, data)),
        }
    }
    Some(out)
}

fn ent(s: &str) -> String {
    static ENT: OnceLock<Option<Regex>> = OnceLock::new();
    let Some(r) = re(&ENT, r"&(lt|gt|amp|quot|apos|#[0-9]+|#x[0-9a-fA-F]+);") else {
        return s.to_string();
    };
    r.replace_all(s, |c: &regex::Captures| {
        let k = &c[1];
        match k {
            "lt" => "<".into(),
            "gt" => ">".into(),
            "amp" => "&".into(),
            "quot" => "\"".into(),
            "apos" => "'".into(),
            _ => {
                let cp = match k.strip_prefix("#x") {
                    Some(h) => u32::from_str_radix(h, 16).ok(),
                    None => k[1..].parse::<u32>().ok(),
                };
                cp.and_then(char::from_u32)
                    .map_or_else(|| c[0].to_string(), String::from)
            }
        }
    })
    .into_owned()
}

fn runs(s: &str) -> String {
    static T: OnceLock<Option<Regex>> = OnceLock::new();
    re(&T, r"<t(?:\s[^>]*)?>([\s\S]*?)</t>")
        .map(|r| r.captures_iter(s).map(|m| ent(&m[1])).collect())
        .unwrap_or_default()
}

fn sheet_no(n: &str) -> Option<u64> {
    static S: OnceLock<Option<Regex>> = OnceLock::new();
    re(&S, r"^xl/worksheets/sheet([0-9]+)\.xml$")?
        .captures(n)
        .and_then(|m| m[1].parse().ok())
}

fn xlsx_text(b: &[u8]) -> Option<String> {
    static NAME: OnceLock<Option<Regex>> = OnceLock::new();
    static SI: OnceLock<Option<Regex>> = OnceLock::new();
    static CELL: OnceLock<Option<Regex>> = OnceLock::new();
    static REF: OnceLock<Option<Regex>> = OnceLock::new();
    static TY: OnceLock<Option<Regex>> = OnceLock::new();
    static V: OnceLock<Option<Regex>> = OnceLock::new();
    static NUM: OnceLock<Option<Regex>> = OnceLock::new();
    let (name_re, si_re) = (
        re(&NAME, r#"<sheet\b[^>]*?\bname="([^"]*)""#)?,
        re(&SI, r"<si>([\s\S]*?)</si>")?,
    );
    let (cell_re, ref_re) = (
        re(&CELL, r"<c\b([^>]*?)(?:/>|>([\s\S]*?)</c>)")?,
        re(&REF, r#"\br="([A-Z]+)([0-9]+)""#)?,
    );
    let (ty_re, v_re, num_re) = (
        re(&TY, r#"\bt="([^"]*)""#)?,
        re(&V, r"<v>([\s\S]*?)</v>")?,
        re(&NUM, r"^[0-9]+$")?,
    );
    let files = unzip(b, |n| {
        n == "xl/workbook.xml" || n == "xl/sharedStrings.xml" || sheet_no(n).is_some()
    })?;
    let text = |n: &str| {
        files
            .iter()
            .find(|(k, _)| k == n)
            .map(|(_, d)| String::from_utf8_lossy(d).into_owned())
    };
    let mut sheets: Vec<(&String, u64)> = files
        .iter()
        .filter_map(|(n, _)| sheet_no(n).map(|k| (n, k)))
        .collect();
    if sheets.is_empty() {
        return None;
    }
    sheets.sort_by_key(|s| s.1);
    let wb = text("xl/workbook.xml").unwrap_or_default();
    let names: Vec<String> = name_re.captures_iter(&wb).map(|m| ent(&m[1])).collect();
    let ss: Vec<String> = text("xl/sharedStrings.xml").map_or_else(Vec::new, |x| {
        si_re.captures_iter(&x).map(|m| runs(&m[1])).collect()
    });
    let mut parts = vec![];
    for (k, (f, no)) in sheets.iter().enumerate() {
        let xml = text(f).unwrap_or_default();
        let (mut lines, mut row, mut cells): (Vec<String>, Option<String>, Vec<String>) =
            (vec![], None, vec![]);
        for m in cell_re.captures_iter(&xml) {
            let attrs = &m[1];
            let Some(r) = ref_re.captures(attrs) else {
                continue;
            };
            let t = ty_re
                .captures(attrs)
                .map(|c| c[1].to_string())
                .unwrap_or_default();
            let inner = m.get(2).map_or("", |x| x.as_str());
            let v = v_re.captures(inner).map(|c| c[1].to_string());
            let val = match t.as_str() {
                "s" => match v {
                    Some(v) if num_re.is_match(&v) => v
                        .parse::<usize>()
                        .ok()
                        .and_then(|i| ss.get(i).cloned())
                        .unwrap_or_default(),
                    _ => String::new(),
                },
                "inlineStr" => runs(inner),
                _ => v.map(|v| ent(&v)).unwrap_or_default(),
            };
            if val.is_empty() {
                continue;
            }
            if row.as_deref() != Some(&r[2]) {
                if !cells.is_empty() {
                    lines.push(cells.join("\t"));
                }
                row = Some(r[2].to_string());
                cells.clear();
            }
            cells.push(format!("{}{}={val}", &r[1], &r[2]));
        }
        if !cells.is_empty() {
            lines.push(cells.join("\t"));
        }
        let title = names
            .get(k)
            .cloned()
            .unwrap_or_else(|| format!("Sheet {no}"));
        parts.push(if lines.is_empty() {
            format!("## {title}")
        } else {
            format!("## {title}\n{}", lines.join("\n"))
        });
    }
    Some(parts.join("\n\n"))
}

fn text_of(name: &str, b: &[u8]) -> Result<String, String> {
    match ext_of(name).as_str() {
        "pdf" => {
            let t = pdf_text(b);
            if atrim(&t).is_empty() {
                return Err(format!(
                    "{name}: this PDF has no text layer (a scan?); paste the text instead."
                ));
            }
            Ok(t)
        }
        "xlsx" | "xlsm" => {
            xlsx_text(b).ok_or_else(|| format!("{name}: the workbook could not be read."))
        }
        _ => {
            if b.contains(&0) {
                return Err(binary(name));
            }
            let s = std::str::from_utf8(b).map_err(|_| binary(name))?;
            Ok(s.strip_prefix('\u{feff}').unwrap_or(s).to_string())
        }
    }
}

fn clip(text: &str, max: usize) -> (String, usize) {
    let n = text.chars().count();
    if n <= max {
        return (text.to_string(), n);
    }
    let head: String = text.chars().take(max).collect();
    (
        format!("{head}\n[cut: the first {max} of {n} characters]"),
        max,
    )
}

/// The system-prompt block of a turn's attachments ('' for none), or the 400 message of the first refused one.
pub(crate) fn attachment_block(atts: &[Value], roots: &[String]) -> Result<String, String> {
    let (mut parts, mut used, mut cut) = (Vec::<String>::new(), 0usize, false);
    for a in atts {
        let Value::Object(o) = a else { continue };
        let data = o.get("data").and_then(Value::as_str);
        let path = if data.is_none() {
            o.get("path").and_then(Value::as_str)
        } else {
            None
        };
        if data.is_none() && path.is_none() {
            continue;
        }
        let name = clean_name(&match path {
            Some(p) => base_name(p),
            None => js_string(o.get("name")),
        });
        let bytes = match (data, path) {
            (Some(d), _) => from_b64(d, &name)?,
            (None, Some(p)) => read_path(p, &name, roots)?,
            (None, None) => continue,
        };
        if bytes.len() > FILE_BYTES {
            return Err(too_large(&name));
        }
        let text = text_of(&name, &bytes)?.replace("\r\n", "\n");
        let room = TOTAL_CHARS.saturating_sub(used);
        if room == 0 {
            cut = true;
            continue;
        }
        let (t, n) = clip(&text, FILE_CHARS.min(room));
        used += n;
        let tag = if path.is_some() { " (mentioned)" } else { "" };
        parts.push(format!("### {name}{tag}\n{t}"));
    }
    if parts.is_empty() {
        return Ok(String::new());
    }
    let tail = if cut {
        format!("\n\n[more attachments left out: the {TOTAL_CHARS} character cap is reached]")
    } else {
        String::new()
    };
    Ok(format!("{HEAD}\n{}{tail}", parts.join("\n\n")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::io::Write;

    fn b64(b: &[u8]) -> String {
        crate::routes::plugins::b64_encode(b)
    }
    fn pdf_of(content: &str) -> Vec<u8> {
        let mut z = flate2::write::ZlibEncoder::new(vec![], flate2::Compression::default());
        z.write_all(content.as_bytes()).expect("deflate");
        let z = z.finish().expect("deflate");
        let mut out = format!(
            "%PDF-1.4\n1 0 obj\n<< /Length {} /Filter /FlateDecode >>\nstream\n",
            z.len()
        )
        .into_bytes();
        out.extend_from_slice(&z);
        out.extend_from_slice(b"\nendstream\nendobj\n%%EOF\n");
        out
    }
    /// A stored (method 0) zip of the given entries.
    fn zip_of(files: &[(&str, &str)]) -> Vec<u8> {
        let (mut out, mut cd) = (vec![], vec![]);
        for (name, body) in files {
            let off = out.len() as u32;
            let (n, b) = (name.as_bytes(), body.as_bytes());
            let mut local = vec![
                0x50, 0x4b, 0x03, 0x04, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
            ];
            local.extend_from_slice(&(b.len() as u32).to_le_bytes());
            local.extend_from_slice(&(b.len() as u32).to_le_bytes());
            local.extend_from_slice(&(n.len() as u16).to_le_bytes());
            local.extend_from_slice(&0u16.to_le_bytes());
            out.extend_from_slice(&local);
            out.extend_from_slice(n);
            out.extend_from_slice(b);
            let mut c = vec![
                0x50, 0x4b, 0x01, 0x02, 20, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
            ];
            c.extend_from_slice(&(b.len() as u32).to_le_bytes());
            c.extend_from_slice(&(b.len() as u32).to_le_bytes());
            c.extend_from_slice(&(n.len() as u16).to_le_bytes());
            c.extend_from_slice(&[0; 12]);
            c.extend_from_slice(&off.to_le_bytes());
            c.extend_from_slice(n);
            cd.extend_from_slice(&c);
        }
        let cd_off = out.len() as u32;
        out.extend_from_slice(&cd);
        let mut e = vec![0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0];
        e.extend_from_slice(&(files.len() as u16).to_le_bytes());
        e.extend_from_slice(&(files.len() as u16).to_le_bytes());
        e.extend_from_slice(&(cd.len() as u32).to_le_bytes());
        e.extend_from_slice(&cd_off.to_le_bytes());
        e.extend_from_slice(&[0, 0]);
        out.extend_from_slice(&e);
        out
    }

    #[test]
    fn mentioned_paths_stay_inside_the_roots() -> Result<(), String> {
        let tmp = std::env::temp_dir().join(format!("solv-attach-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        let (root, out) = (tmp.join("root"), tmp.join("outside"));
        std::fs::create_dir_all(root.join("sub")).map_err(|e| e.to_string())?;
        std::fs::create_dir_all(&out).map_err(|e| e.to_string())?;
        std::fs::write(root.join("notes.txt"), "\u{feff}line one\r\nline two")
            .map_err(|e| e.to_string())?;
        std::fs::write(out.join("secret.txt"), "SECRET").map_err(|e| e.to_string())?;
        std::fs::write(root.join("big.txt"), vec![b'x'; FILE_BYTES + 1])
            .map_err(|e| e.to_string())?;
        std::fs::write(root.join("blob.bin"), [1u8, 2, 0, 3]).map_err(|e| e.to_string())?;
        #[cfg(unix)]
        std::os::unix::fs::symlink(out.join("secret.txt"), root.join("link.txt"))
            .map_err(|e| e.to_string())?;
        let roots = vec![root.to_string_lossy().into_owned()];
        let one = |p: &str| attachment_block(&[json!({ "path": p })], &roots);
        assert_eq!(
            one("notes.txt")?,
            format!("{HEAD}\n### notes.txt (mentioned)\nline one\nline two")
        );
        assert_eq!(one("../outside/secret.txt"), Err(outside("secret.txt")));
        assert_eq!(
            one(&out.join("secret.txt").to_string_lossy()),
            Err(outside("secret.txt"))
        );
        assert_eq!(
            one(&out.join("nothing.txt").to_string_lossy()),
            Err(outside("nothing.txt"))
        );
        #[cfg(unix)]
        assert_eq!(one("link.txt"), Err(outside("link.txt")));
        assert_eq!(
            one("nope.txt"),
            Err("nope.txt: no such file in the allowed folders.".into())
        );
        assert_eq!(
            one("sub"),
            Err("sub: is a folder, not a file; mention a file.".into())
        );
        assert_eq!(one("big.txt"), Err(too_large("big.txt")));
        assert_eq!(one("blob.bin"), Err(binary("blob.bin")));
        assert_eq!(
            attachment_block(&[json!({ "path": "notes.txt" })], &[]),
            Err(NO_ROOTS.into())
        );
        let gfile = tmp.join("grants.json");
        std::fs::write(
            &gfile,
            json!({ "grants": [{ "path": root.to_string_lossy() }, { "path": "relative" }] })
                .to_string(),
        )
        .map_err(|e| e.to_string())?;
        let granted = granted_roots(&gfile);
        assert_eq!(
            granted, roots,
            "the granted folders are the roots on a local server"
        );
        assert_eq!(
            attachment_block(
                &[json!({ "path": root.join("notes.txt").to_string_lossy() })],
                &granted
            )?,
            format!("{HEAD}\n### notes.txt (mentioned)\nline one\nline two")
        );
        assert!(granted_roots(&tmp.join("missing.json")).is_empty());
        let _ = std::fs::remove_dir_all(&tmp);
        Ok(())
    }

    #[test]
    fn uploads_become_text_like_node() -> Result<(), String> {
        let pdf = pdf_of(
            "BT /F1 12 Tf 72 712 Td (Hello \\(site\\)) Tj 0 -14 Td [(Pour) -250 ( slab)] TJ ET",
        );
        let xlsx = zip_of(&[
            (
                "xl/workbook.xml",
                r#"<workbook><sheets><sheet name="Plan" sheetId="1" r:id="rId1"/></sheets></workbook>"#,
            ),
            (
                "xl/sharedStrings.xml",
                r#"<sst><si><t>Activity</t></si><si><t xml:space="preserve">Pile &amp; cap</t></si></sst>"#,
            ),
            (
                "xl/worksheets/sheet1.xml",
                r#"<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>Days</t></is></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"><v>12</v></c></row></sheetData></worksheet>"#,
            ),
        ]);
        let s = attachment_block(
            &[
                json!({}),
                json!({ "name": "n.md", "data": b64(b"hi") }),
                json!({ "name": "r.pdf", "data": b64(&pdf) }),
                json!({ "name": "p.xlsx", "data": b64(&xlsx) }),
            ],
            &[],
        )?;
        assert_eq!(
            s,
            format!(
                "{HEAD}\n### n.md\nhi\n\n### r.pdf\nHello (site)\nPour slab\n\n### p.xlsx\n## Plan\nA1=Activity\tB1=Days\nA2=Pile & cap\tB2=12"
            )
        );
        let scan = pdf_of("q 1 0 0 1 0 0 cm /Im1 Do Q");
        assert_eq!(
            attachment_block(&[json!({ "name": "scan.pdf", "data": b64(&scan) })], &[]),
            Err("scan.pdf: this PDF has no text layer (a scan?); paste the text instead.".into())
        );
        assert_eq!(
            attachment_block(
                &[json!({ "name": "w.xlsx", "data": b64(b"PK not a zip") })],
                &[]
            ),
            Err("w.xlsx: the workbook could not be read.".into())
        );
        assert_eq!(
            attachment_block(&[json!({ "name": "x.txt", "data": "not base64!" })], &[]),
            Err("x.txt: the file data is not base64.".into())
        );
        assert_eq!(
            attachment_block(
                &[json!({ "name": "bad.txt", "data": b64(&[0xff, 0xfe, 0x41]) })],
                &[]
            ),
            Err(binary("bad.txt"))
        );
        let big = "y".repeat(FILE_CHARS + 5);
        let four: Vec<Value> = (0..4)
            .map(|i| json!({ "name": format!("{i}.txt"), "data": b64(big.as_bytes()) }))
            .collect();
        let t = attachment_block(&four, &[])?;
        assert!(t.contains(&format!(
            "[cut: the first {} of",
            TOTAL_CHARS - 3 * FILE_CHARS
        )));
        let mut five = four.clone();
        five.push(json!({ "name": "5.txt", "data": b64(b"z") }));
        assert!(attachment_block(&five, &[])?.ends_with(&format!(
            "[more attachments left out: the {TOTAL_CHARS} character cap is reached]"
        )));
        assert_eq!(roots_of(Some(" /a : rel :")), vec!["/a".to_string()]);
        assert!(
            is_local_server("", "") && is_local_server("development", "http://127.0.0.1:33033")
        );
        assert!(
            !is_local_server("production", "") && !is_local_server("", "https://app.example.com")
        );
        Ok(())
    }
}
