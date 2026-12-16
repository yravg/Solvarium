//! Port of `server/community.mjs` (COM-001 to COM-007): the forum of the app. Channels, posts with a repro pack or an attachment,
//! replies, reactions, the accepted answer, status by hand, follows, notifications, reports, moderation and the community trail,
//! and Test It. The channel list, the post types, the statuses, the emoji kinds and the repro FORMAT come from
//! `data/community.json`, written from the JS sources by `app/scripts/gen-server-rs-data.mjs` (the parity gate fails on drift).
//! The channel list, post types, statuses, emoji kinds, repro FORMAT and What's new releases come from
//! `data/community.json` and `data/releases.json`, written from the JS sources by `app/scripts/gen-server-rs-data.mjs`.
//! The staff are `SCHEDMATE_ADMIN_EMAILS` (index.mjs `createCommunity({ staff: admins })`).
//! Not equal: `String.fromCodePoint` of a lone surrogate (an entity such as `&#xd800;`) gives U+FFFD here, a lone UTF-16 unit in
//! Node, so the plain text of such a post differs by that character.

use crate::account::E;
use crate::auth::{Auth, User};
use crate::collab::{self, Svc};
use crate::db::{Row, SqlValue, Tx};
use crate::jsvalue::{self, JsValue};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::routes::Port;
use crate::{js, migrate};
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

const APP: &str = "solvarium";
const MAX_TITLE: usize = 200;
const MAX_BODY: usize = 20000;
const MAX_RAW: usize = 60000;
const MAX_COMMENT: usize = 10000;
const MAX_REPRO: usize = 1024 * 1024;
const MAX_REASON: usize = 500;
const MAX_ATTACHMENT: usize = 2 * 1024 * 1024;
const HOUR: f64 = 3_600_000.0;
/// The keys every JS object has through `Object.prototype` (`TYPES[k]` and `calendars[k]` are truthy for them).
const PROTO: [&str; 12] = [
    "constructor",
    "__proto__",
    "hasOwnProperty",
    "isPrototypeOf",
    "propertyIsEnumerable",
    "toLocaleString",
    "toString",
    "valueOf",
    "__defineGetter__",
    "__defineSetter__",
    "__lookupGetter__",
    "__lookupSetter__",
];

type F<T> = Result<T, Fail>;

struct Channel {
    id: String,
    name: String,
    staff_only: bool,
    read_only: bool,
}

struct ReleaseEntry {
    id: String,
    status: String,
    title: String,
    summary: String,
    gap: Option<String>,
}

struct Release {
    id: String,
    date: String,
    title: String,
    entries: Vec<ReleaseEntry>,
}

struct ReleaseNotePost {
    ref_id: String,
    title: String,
    body: String,
}

struct Data {
    groups: Vec<JsValue>,
    types: JsValue,
    statuses: Vec<String>,
    emoji: Vec<String>,
    format: String,
    channels: Vec<Channel>,
    releases: Vec<Release>,
}

fn data() -> F<&'static Data> {
    static D: OnceLock<Result<Data, String>> = OnceLock::new();
    D.get_or_init(|| {
        let v =
            jsvalue::parse(include_str!("../data/community.json")).map_err(|e| e.to_string())?;
        let rel_v =
            jsvalue::parse(include_str!("../data/releases.json")).map_err(|e| e.to_string())?;
        let strings = |k: &str| -> Vec<String> {
            v.get(k)
                .and_then(JsValue::as_arr)
                .map_or_else(Vec::new, |a| a.iter().map(JsValue::string).collect())
        };
        let groups = v
            .get("groups")
            .and_then(JsValue::as_arr)
            .cloned()
            .unwrap_or_default();
        let channels = groups
            .iter()
            .filter_map(|g| g.get("channels").and_then(JsValue::as_arr))
            .flatten()
            .map(|c| Channel {
                id: c.get("id").map(JsValue::string).unwrap_or_default(),
                name: c.get("name").map(JsValue::string).unwrap_or_default(),
                staff_only: c.get("staffOnly").is_some_and(JsValue::truthy),
                read_only: c.get("readOnly").is_some_and(JsValue::truthy),
            })
            .collect();
        let releases =
            rel_v
                .get("releases")
                .and_then(JsValue::as_arr)
                .map_or_else(Vec::new, |arr| {
                    arr.iter()
                        .map(|r| Release {
                            id: r.get("id").map(JsValue::string).unwrap_or_default(),
                            date: r.get("date").map(JsValue::string).unwrap_or_default(),
                            title: r.get("title").map(JsValue::string).unwrap_or_default(),
                            entries: r.get("entries").and_then(JsValue::as_arr).map_or_else(
                                Vec::new,
                                |es| {
                                    es.iter()
                                        .map(|e| ReleaseEntry {
                                            id: e
                                                .get("id")
                                                .map(JsValue::string)
                                                .unwrap_or_default(),
                                            status: e
                                                .get("status")
                                                .map(JsValue::string)
                                                .unwrap_or_default(),
                                            title: e
                                                .get("title")
                                                .map(JsValue::string)
                                                .unwrap_or_default(),
                                            summary: e
                                                .get("summary")
                                                .map(JsValue::string)
                                                .unwrap_or_default(),
                                            gap: e
                                                .get("gap")
                                                .filter(|g| g.truthy())
                                                .map(JsValue::string),
                                        })
                                        .collect()
                                },
                            ),
                        })
                        .collect()
                });
        Ok(Data {
            types: v.get("types").cloned().unwrap_or(JsValue::Obj(vec![])),
            statuses: strings("statuses"),
            emoji: strings("emoji"),
            format: v.get("format").map(JsValue::string).unwrap_or_default(),
            groups,
            channels,
            releases,
        })
    })
    .as_ref()
    .map_err(|e| Fail::Internal(format!("community.json: {e}")))
}

impl Data {
    fn channel(&self, v: Option<&JsValue>) -> Option<&Channel> {
        let id = v?.as_str()?;
        self.channels.iter().find(|c| c.id == id)
    }
    fn channel_id(&self, id: &str) -> Option<&Channel> {
        self.channels.iter().find(|c| c.id == id)
    }
    /// `TYPES[k]` truthy.
    fn is_type(&self, k: &str) -> bool {
        self.types.get(k).is_some_and(JsValue::truthy) || PROTO.contains(&k)
    }
}

// ---- small JS helpers

fn http(status: u16, message: impl Into<String>) -> Fail {
    Fail::Http {
        status,
        message: message.into(),
    }
}

fn internal(e: impl std::fmt::Display) -> Fail {
    Fail::Internal(e.to_string())
}

fn st(s: impl Into<String>) -> JsValue {
    JsValue::Str(s.into())
}

fn obj(pairs: Vec<(&str, JsValue)>) -> JsValue {
    let mut o = Vec::new();
    for (k, v) in pairs {
        jsvalue::set(&mut o, k, v);
    }
    JsValue::Obj(o)
}

fn text(s: &str) -> SqlValue {
    SqlValue::Text(s.to_string())
}

fn truthy(v: Option<&JsValue>) -> bool {
    v.is_some_and(JsValue::truthy)
}

/// `v != null`.
fn given(v: Option<&JsValue>) -> Option<&JsValue> {
    v.filter(|v| **v != JsValue::Null)
}

/// `Number(v) || 0`.
fn id_or0(v: Option<&JsValue>) -> f64 {
    let n = v.map_or(f64::NAN, JsValue::number);
    if n.is_nan() { 0.0 } else { n }
}

/// `String(n)` of a number.
fn num_str(n: f64) -> String {
    jsvalue::to_js_string(Some(&JsValue::Num(n)))
}

fn col(r: &Row, k: &str) -> JsValue {
    r.get(k).map_or(JsValue::Null, JsValue::sql)
}

fn val(r: &Row, k: &str) -> SqlValue {
    r.get(k).cloned().unwrap_or(SqlValue::Null)
}

/// `Number(r[k])`.
fn number(r: &Row, k: &str) -> f64 {
    match r.get(k) {
        Some(SqlValue::Integer(i)) => *i as f64,
        Some(SqlValue::Real(f)) => *f,
        Some(SqlValue::Text(s)) => js::number_of_str(s),
        Some(SqlValue::Null) | None => 0.0,
        Some(SqlValue::Blob(_)) => f64::NAN,
    }
}

fn is_null(r: &Row, k: &str) -> bool {
    matches!(r.get(k), Some(SqlValue::Null) | None)
}

/// `N(v)`: `null` stays, anything else is `Number(v)`.
fn n_of(r: &Row, k: &str) -> JsValue {
    if is_null(r, k) {
        JsValue::Null
    } else {
        JsValue::Num(number(r, k))
    }
}

/// `!!Number(v)`.
fn flag(r: &Row, k: &str) -> bool {
    let n = number(r, k);
    n != 0.0 && !n.is_nan()
}

/// `r[k] || null`.
fn or_null(r: &Row, k: &str) -> JsValue {
    if r.truthy(k) {
        col(r, k)
    } else {
        JsValue::Null
    }
}

/// `s.replace(/\s+/g, ' ')`.
fn collapse(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut run = false;
    for c in s.chars() {
        if js::is_space(c) {
            if !run {
                out.push(' ');
            }
            run = true;
        } else {
            out.push(c);
            run = false;
        }
    }
    out
}

fn len(s: &str) -> usize {
    js::utf16_len(s)
}

/// `user.name || user.email.split('@')[0]`.
fn short_name(u: &User) -> String {
    if u.name.is_empty() {
        u.email.split('@').next().unwrap_or_default().to_string()
    } else {
        u.name.clone()
    }
}

/// `user.name || user.email`.
fn long_name(u: &User) -> String {
    if u.name.is_empty() {
        u.email.clone()
    } else {
        u.name.clone()
    }
}

// ---- sanitiser (an allow-list): see community.mjs `sanitise`

const ALLOW: [&str; 16] = [
    "p",
    "br",
    "strong",
    "b",
    "em",
    "i",
    "u",
    "code",
    "pre",
    "ul",
    "ol",
    "li",
    "blockquote",
    "h3",
    "h4",
    "a",
];
const DROP: [&str; 15] = [
    "script",
    "style",
    "iframe",
    "object",
    "embed",
    "svg",
    "math",
    "template",
    "textarea",
    "noscript",
    "title",
    "xmp",
    "noembed",
    "noframes",
    "plaintext",
];

fn word(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

fn starts_ci(s: &[u8], at: usize, pat: &str) -> bool {
    s.get(at..at + pat.len())
        .is_some_and(|x| x.eq_ignore_ascii_case(pat.as_bytes()))
}

/// The byte after the JS `\s*` run that starts at `at`.
fn skip_space(s: &str, at: usize) -> usize {
    s[at..]
        .char_indices()
        .find(|(_, c)| !js::is_space(*c))
        .map_or(s.len(), |(i, _)| at + i)
}

/// One pass of `s.replace(DROP, '')`: a dangerous container and its content, to its end tag or the end of the text.
fn drop_once(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = String::with_capacity(s.len());
    let (mut i, mut from) = (0, 0);
    while i < b.len() {
        if b[i] == b'<'
            && let Some(name) = DROP.iter().find(|n| {
                starts_ci(b, i + 1, n) && b.get(i + 1 + n.len()).is_none_or(|c| !word(*c))
            })
        {
            let mut end = s.len();
            let mut p = i + 1 + name.len();
            while p < b.len() {
                if b[p] == b'<' && b.get(p + 1) == Some(&b'/') && starts_ci(b, p + 2, name) {
                    let q = skip_space(s, p + 2 + name.len());
                    if b.get(q) == Some(&b'>') {
                        end = q + 1;
                        break;
                    }
                }
                p += 1;
            }
            out.push_str(&s[from..i]);
            i = end;
            from = end;
            continue;
        }
        i += 1;
    }
    out.push_str(&s[from..]);
    out
}

/// `s.replace(/<!--[\s\S]*?(-->|$)/g, '')`.
fn drop_comments(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(i) = rest.find("<!--") {
        out.push_str(&rest[..i]);
        let after = &rest[i + 4..];
        rest = after.find("-->").map_or("", |j| &after[j + 3..]);
    }
    out.push_str(rest);
    out
}

/// The text before `;` of an entity `escText` keeps (`#123`, `#x1f`, `amp`).
fn entity_ok(rest: &[u8]) -> bool {
    let run = |from: usize, ok: fn(&u8) -> bool| {
        rest.get(from..)
            .map_or(0, |r| r.iter().take_while(|c| ok(c)).count())
    };
    let semi = |at: usize| rest.get(at) == Some(&b';');
    match rest.first() {
        Some(b'#') if rest.get(1).is_some_and(|c| c.eq_ignore_ascii_case(&b'x')) => {
            let h = run(2, u8::is_ascii_hexdigit);
            (1..=6).contains(&h) && semi(2 + h)
        }
        Some(b'#') => {
            let d = run(1, u8::is_ascii_digit);
            (1..=7).contains(&d) && semi(1 + d)
        }
        Some(c) if c.is_ascii_alphabetic() => {
            let n = run(0, u8::is_ascii_alphanumeric);
            (2..=32).contains(&n) && semi(n)
        }
        _ => false,
    }
}

/// `escText`: a bare `&` (not an entity) and `<`, `>`, `"` as entities.
fn esc_text(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = String::with_capacity(s.len());
    let mut from = 0;
    for (i, c) in b.iter().enumerate() {
        let rep = match c {
            b'&' if !entity_ok(&b[i + 1..]) => "&amp;",
            b'<' => "&lt;",
            b'>' => "&gt;",
            b'"' => "&quot;",
            _ => continue,
        };
        out.push_str(&s[from..i]);
        out.push_str(rep);
        from = i + 1;
    }
    out.push_str(&s[from..]);
    out
}

/// `String.fromCodePoint(n)`: a RangeError above U+10FFFF.
fn code_point(n: f64) -> Result<char, String> {
    if n > f64::from(0x10_ffff_u32) {
        return Err(format!("RangeError: Invalid code point {}", num_str(n)));
    }
    Ok(char::from_u32(n as u32).unwrap_or('\u{fffd}'))
}

/// `&#x…;` (hex) or `&#…;` (decimal) entities to characters, the `;` optional.
fn decode_numeric(s: &str, hex: bool) -> Result<String, String> {
    let b = s.as_bytes();
    let mut out = String::with_capacity(s.len());
    let (mut i, mut from) = (0, 0);
    while i < b.len() {
        let head = if hex {
            b[i] == b'&'
                && b.get(i + 1) == Some(&b'#')
                && b.get(i + 2).is_some_and(|c| c.eq_ignore_ascii_case(&b'x'))
        } else {
            b[i] == b'&' && b.get(i + 1) == Some(&b'#')
        };
        let start = i + if hex { 3 } else { 2 };
        let digits = if head {
            b[start.min(b.len())..]
                .iter()
                .take_while(|c| {
                    if hex {
                        c.is_ascii_hexdigit()
                    } else {
                        c.is_ascii_digit()
                    }
                })
                .count()
        } else {
            0
        };
        if digits == 0 {
            i += 1;
            continue;
        }
        let ds = &s[start..start + digits];
        let n = if hex {
            ds.chars().fold(0.0, |a, c| {
                a * 16.0 + f64::from(c.to_digit(16).unwrap_or(0))
            })
        } else {
            js::number_of_str(ds)
        };
        let c = code_point(if n == 0.0 || n.is_nan() { 32.0 } else { n })?;
        out.push_str(&s[from..i]);
        out.push(c);
        i = start + digits + usize::from(b.get(start + digits) == Some(&b';'));
        from = i;
    }
    out.push_str(&s[from..]);
    Ok(out)
}

/// ASCII case-insensitive `s.replace(/pat/gi, rep)` of a literal.
fn replace_ci(s: &str, pat: &str, rep: &str) -> String {
    let b = s.as_bytes();
    let mut out = String::with_capacity(s.len());
    let (mut i, mut from) = (0, 0);
    while i < b.len() {
        if starts_ci(b, i, pat) {
            out.push_str(&s[from..i]);
            out.push_str(rep);
            i += pat.len();
            from = i;
        } else {
            i += 1;
        }
    }
    out.push_str(&s[from..]);
    out
}

/// community.mjs `decode`.
fn decode(s: &str) -> Result<String, String> {
    let s = decode_numeric(&decode_numeric(s, true)?, false)?;
    let s = replace_ci(&s, "&colon;", ":");
    Ok(replace_ci(&replace_ci(&s, "&tab;", ""), "&newline;", ""))
}

/// `encodeURIComponent(c)` of one character.
fn encode_char(c: char) -> String {
    if c == '\'' {
        return c.to_string();
    }
    let mut buf = [0u8; 4];
    c.encode_utf8(&mut buf)
        .bytes()
        .map(|b| format!("%{b:02X}"))
        .collect()
}

/// `safeHref(attrs)`: the `href` when it is http, https or mailto, made safe to quote; else `None`.
fn safe_href(attrs: &str) -> Result<Option<String>, String> {
    let b = attrs.as_bytes();
    let mut raw = None;
    for i in 0..b.len() {
        if !starts_ci(b, i, "href") || (i > 0 && word(b[i - 1])) {
            continue;
        }
        let eq = skip_space(attrs, i + 4);
        if b.get(eq) != Some(&b'=') {
            continue;
        }
        let v = skip_space(attrs, eq + 1);
        let found = match b.get(v) {
            Some(q @ (b'"' | b'\'')) => attrs[v + 1..]
                .find(char::from(*q))
                .map(|j| &attrs[v + 1..v + 1 + j]),
            Some(_) => {
                let end = attrs[v..]
                    .char_indices()
                    .find(|(_, c)| js::is_space(*c) || matches!(c, '"' | '\'' | '>'))
                    .map_or(attrs.len(), |(j, _)| v + j);
                (end > v).then(|| &attrs[v..end])
            }
            None => None,
        };
        if found.is_some() {
            raw = found;
            break;
        }
    }
    let Some(raw) = raw else { return Ok(None) };
    let plain: String = decode(js::trim(raw))?
        .chars()
        .filter(|c| !matches!(*c, '\u{0}'..=' ' | '\u{7f}'..='\u{9f}'))
        .collect();
    let lower = plain.get(..8).unwrap_or(&plain).to_ascii_lowercase();
    if !(lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("mailto:"))
    {
        return Ok(None);
    }
    Ok(Some(
        plain
            .chars()
            .map(|c| {
                if matches!(c, '<' | '>' | '"' | '\'' | '`') || js::is_space(c) {
                    encode_char(c)
                } else {
                    c.to_string()
                }
            })
            .collect(),
    ))
}

/// The parts of a tag `<…>` as `^<\s*(\/?)\s*([a-z][a-z0-9]*)\b([^>]*)>$/i` reads them.
fn tag_of(part: &str) -> Option<(bool, String, &str)> {
    let b = part.as_bytes();
    if b.first() != Some(&b'<') || b.last() != Some(&b'>') || part.len() < 2 {
        return None;
    }
    let mut i = skip_space(part, 1);
    let close = b.get(i) == Some(&b'/');
    if close {
        i = skip_space(part, i + 1);
    }
    if !b.get(i).is_some_and(u8::is_ascii_alphabetic) {
        return None;
    }
    let n = b[i..]
        .iter()
        .take_while(|c| c.is_ascii_alphanumeric())
        .count();
    if b.get(i + n) == Some(&b'_') {
        return None;
    }
    let attrs = &part[i + n..part.len() - 1];
    if attrs.contains('>') {
        return None;
    }
    Some((close, part[i..i + n].to_ascii_lowercase(), attrs))
}

/// `s.split(/(<[^<>]*>)/)`: text and tags in turn.
fn split_tags(s: &str) -> Vec<&str> {
    let b = s.as_bytes();
    let mut parts = Vec::new();
    let (mut i, mut from) = (0, 0);
    while i < b.len() {
        if b[i] == b'<'
            && let Some(j) = b[i + 1..].iter().position(|c| *c == b'<' || *c == b'>')
            && b[i + 1 + j] == b'>'
        {
            parts.push(&s[from..i]);
            parts.push(&s[i..i + 2 + j]);
            i += 2 + j;
            from = i;
            continue;
        }
        i += 1;
    }
    parts.push(&s[from..]);
    parts
}

/// community.mjs `sanitise(html)`: Err is the TypeError / RangeError Node throws (a 500).
fn sanitise(html: Option<&JsValue>) -> Result<String, String> {
    let mut s = match html {
        None | Some(JsValue::Null) => String::new(),
        v => jsvalue::to_js_string(v),
    };
    loop {
        let next = drop_once(&s);
        if next == s {
            break;
        }
        s = next;
    }
    let s = drop_comments(&s);
    let (mut out, mut open): (Vec<String>, Vec<String>) = (vec![], vec![]);
    for part in split_tags(&s) {
        let Some((close, tag, attrs)) = tag_of(part) else {
            if !part.is_empty() {
                out.push(esc_text(part));
            }
            continue;
        };
        if !ALLOW.contains(&tag.as_str()) {
            continue;
        }
        if tag == "br" {
            if !close {
                out.push("<br>".into());
            }
            continue;
        }
        if close {
            if let Some(i) = open.iter().rposition(|t| *t == tag) {
                while open.len() > i {
                    out.push(format!("</{}>", open.pop().unwrap_or_default()));
                }
            }
            continue;
        }
        if tag == "a" {
            out.push(match safe_href(attrs)? {
                Some(h) => format!("<a href=\"{h}\" rel=\"noopener nofollow\">"),
                None => "<a>".into(),
            });
        } else {
            out.push(format!("<{tag}>"));
        }
        open.push(tag);
    }
    while let Some(t) = open.pop() {
        out.push(format!("</{t}>"));
    }
    Ok(js::trim(&out.concat()).to_string())
}

/// community.mjs `plain(html)`: the text of the HTML, one space between words.
fn plain(html: &str) -> Result<String, String> {
    let b = html.as_bytes();
    let mut s = String::with_capacity(html.len());
    let (mut i, mut from) = (0, 0);
    while i < b.len() {
        if b[i] == b'<'
            && let Some(j) = b[i..].iter().position(|c| *c == b'>')
        {
            s.push_str(&html[from..i]);
            s.push(' ');
            i += j + 1;
            from = i;
            continue;
        }
        i += 1;
    }
    s.push_str(&html[from..]);
    let s = decode(&s)?
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"");
    Ok(js::trim(&collapse(&s)).to_string())
}

fn escape_html(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

// ---- repro pack (app/src/community/repro.js packHash / validatePack)

fn canon(v: &JsValue) -> String {
    match v {
        JsValue::Arr(a) => format!("[{}]", a.iter().map(canon).collect::<Vec<_>>().join(",")),
        JsValue::Obj(p) => {
            let mut keys: Vec<&(String, JsValue)> = p.iter().collect();
            keys.sort_by(|a, b| a.0.encode_utf16().cmp(b.0.encode_utf16()));
            let items: Vec<String> = keys
                .iter()
                .map(|(k, x)| format!("{}:{}", JsValue::Str(k.clone()).stringify(), canon(x)))
                .collect();
            format!("{{{}}}", items.join(","))
        }
        other => other.stringify(),
    }
}

fn hash_text(s: &str) -> String {
    let (mut a, mut b): (u32, u32) = (0x811c_9dc5, 0x0100_0193 ^ 0x5bd1_e995);
    for c in s.encode_utf16() {
        let c = u32::from(c);
        a = (a ^ c).wrapping_mul(0x0100_0193);
        b = (b ^ c).wrapping_mul(0x0100_0193) ^ (b >> 13);
    }
    format!("{a:08x}{b:08x}")
}

/// `packHash(pack)`: the hash of the pack without its own `packHash`.
fn pack_hash(pack: &JsValue) -> String {
    let rest = match pack {
        JsValue::Obj(p) => {
            JsValue::Obj(p.iter().filter(|(k, _)| k != "packHash").cloned().collect())
        }
        _ => JsValue::Obj(vec![]),
    };
    hash_text(&canon(&rest))
}

const L_HORIZON: f64 = 20000.0;

fn is_int(v: Option<&JsValue>) -> Option<f64> {
    match v {
        Some(JsValue::Num(n)) if n.is_finite() && n.fract() == 0.0 => Some(*n),
        _ => None,
    }
}

fn in_range(v: Option<&JsValue>, lo: f64, hi: f64) -> bool {
    matches!(v, Some(JsValue::Num(n)) if n.is_finite() && *n >= lo && *n <= hi)
}

fn days_ok(v: Option<&JsValue>) -> bool {
    match v {
        None | Some(JsValue::Null) => true,
        Some(JsValue::Arr(a)) => {
            a.len() <= 20002
                && a.iter()
                    .all(|t| is_int(Some(t)).is_some_and(|t| (0.0..=L_HORIZON + 1.0).contains(&t)))
        }
        _ => false,
    }
}

/// `calendars[k]` truthy (every calendar value passed the checks, so an own key is truthy).
fn has_key(o: &JsValue, k: &JsValue) -> bool {
    let k = k.string();
    o.get(&k).is_some_and(JsValue::truthy) || PROTO.contains(&k.as_str())
}

/// `Object.values(v)` of an object or an array.
fn values(v: &JsValue) -> Vec<&JsValue> {
    match v {
        JsValue::Obj(p) => p.iter().map(|(_, x)| x).collect(),
        JsValue::Arr(a) => a.iter().collect(),
        _ => vec![],
    }
}

/// `validatePack(pack)`: Err is the message of the first problem.
fn validate_pack(pack: &JsValue, format: &str) -> Result<(), String> {
    let bad = |why: &str| Err(format!("This is not a valid repro pack: {why}."));
    if !matches!(pack, JsValue::Obj(_)) || !pack.get("format").is_some_and(|f| f.is_str(format)) {
        return bad("wrong format");
    }
    let p = pack.get("project").filter(|p| matches!(p, JsValue::Obj(_)));
    let acts = p
        .and_then(|p| p.get("activities"))
        .and_then(JsValue::as_arr)
        .filter(|a| !a.is_empty());
    let (Some(p), Some(acts)) = (p, acts) else {
        return bad("no activities");
    };
    if !is_int(p.get("horizon")).is_some_and(|h| (1.0..=L_HORIZON).contains(&h)) {
        return bad("horizon must be 1 to 20000 days");
    }
    if acts.len() > 20000 {
        return bad("more than 20000 activities");
    }
    let Some(cal_obj) = p.get("calendars").filter(|c| matches!(c, JsValue::Obj(_))) else {
        return bad("no calendars");
    };
    let cals = values(cal_obj);
    if cals.is_empty() || cals.len() > 200 {
        return bad("1 to 200 calendars");
    }
    for c in cals {
        let week = c.get("week").and_then(JsValue::as_arr);
        if !week.is_some_and(|w| {
            w.len() == 7
                && w.iter().all(|x| {
                    matches!(x, JsValue::Bool(_))
                        || matches!(x, JsValue::Num(n) if *n == 0.0 || *n == 1.0)
                })
        }) {
            return bad("a calendar week must be 7 booleans");
        }
        if !is_int(c.get("day0")).is_some_and(|d| (0.0..=6.0).contains(&d)) {
            return bad("a calendar day0 must be 0 to 6");
        }
        if !is_int(c.get("horizon")).is_some_and(|h| (1.0..=L_HORIZON).contains(&h)) {
            return bad("a calendar horizon must be 1 to 20000 days");
        }
        if !days_ok(c.get("exceptions")) || !days_ok(c.get("workExceptions")) {
            return bad("calendar exceptions must be day numbers inside the horizon");
        }
    }
    let res = p.get("resources").filter(|r| r.truthy());
    let res_list = match res {
        None => Some(&[][..]),
        Some(JsValue::Arr(a)) => Some(&a[..]),
        Some(_) => None,
    };
    let Some(res_list) = res_list.filter(|r| r.len() <= 2000) else {
        return bad("more than 2000 resources");
    };
    for r in res_list {
        if !matches!(r, JsValue::Obj(_))
            || !r.get("id").is_some_and(|i| matches!(i, JsValue::Str(_)))
            || !in_range(r.get("cap"), 0.0, 1e6)
        {
            return bad("a resource needs an id and a capacity");
        }
    }
    let mut ids: HashSet<&str> = HashSet::new();
    for a in acts {
        match a.get("id") {
            Some(JsValue::Str(s)) if !s.is_empty() && ids.insert(s) => {}
            _ => return bad("activity ids must be distinct strings"),
        }
    }
    let mut links = 0;
    for a in acts {
        let id = a.get("id").map(JsValue::string).unwrap_or_default();
        if !in_range(a.get("dur"), 0.0, L_HORIZON) {
            return bad(&format!(
                "activity {id} needs a duration of 0 to 20000 days"
            ));
        }
        if let Some(c) = given(a.get("cal"))
            && !has_key(cal_obj, c)
        {
            return bad(&format!(
                "activity {id} uses a calendar the pack does not have"
            ));
        }
        let preds = match a.get("preds").filter(|x| x.truthy()) {
            None => Some(&[][..]),
            Some(JsValue::Arr(l)) => Some(&l[..]),
            Some(_) => None,
        };
        let Some(preds) = preds else {
            return bad(&format!("activity {id} has bad links"));
        };
        for l in preds {
            let typ = l.get("type").filter(|t| t.truthy());
            let lag = l
                .get("lag")
                .filter(|t| t.truthy())
                .cloned()
                .unwrap_or(JsValue::Num(0.0));
            let ok = matches!(l, JsValue::Obj(_))
                && l.get("id")
                    .and_then(JsValue::as_str)
                    .is_some_and(|x| ids.contains(x))
                && typ.is_none_or(|t| matches!(t.as_str(), Some("FS" | "SS" | "FF" | "SF")))
                && in_range(Some(&lag), -L_HORIZON, L_HORIZON);
            if !ok {
                return bad(&format!(
                    "activity {id} has a link to a missing activity or a bad type or lag"
                ));
            }
            links += 1;
            if links > 100_000 {
                return bad("more than 100000 links");
            }
        }
        if let Some(req) = given(a.get("req"))
            && (!req.is_object() || !values(req).iter().all(|n| in_range(Some(n), 0.0, 1e6)))
        {
            return bad(&format!("activity {id} has a bad resource demand"));
        }
    }
    if let Some(d) = given(p.get("defaultCal"))
        && !has_key(cal_obj, d)
    {
        return bad("the default calendar is missing");
    }
    Ok(())
}

/// `^[A-Z][A-Z0-9]{0,11}(-[A-Z0-9.]{1,12}){0,3}$`
fn card_ok(s: &str) -> bool {
    let mut parts = s.split('-');
    let head = parts.next().unwrap_or_default().as_bytes();
    let head_ok = head.first().is_some_and(u8::is_ascii_uppercase)
        && head.len() <= 12
        && head
            .iter()
            .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit());
    let rest: Vec<&str> = parts.collect();
    head_ok
        && rest.len() <= 3
        && rest.iter().all(|p| {
            (1..=12).contains(&p.len())
                && p.bytes()
                    .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == b'.')
        })
}

/// `^[a-z0-9][a-z0-9-]{0,39}(\.[a-z0-9][a-z0-9-]{0,39}){1,3}$`
fn listing_ok(s: &str) -> bool {
    let parts: Vec<&str> = s.split('.').collect();
    (2..=4).contains(&parts.len())
        && parts.iter().all(|p| {
            let b = p.as_bytes();
            b.first()
                .is_some_and(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
                && b.len() <= 40
                && b.iter()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-')
        })
}

// ---- the service

struct Cx<'a> {
    app: &'a App,
    u: &'a User,
    q: &'a [(String, String)],
    b: JsValue,
    d: &'static Data,
    staff: Vec<String>,
}

impl Cx<'_> {
    fn now(&self) -> f64 {
        (self.app.clock)() as f64
    }
    fn iso(&self) -> String {
        migrate::iso_from_ms((self.app.clock)())
    }
    fn is_staff(&self) -> bool {
        self.staff.contains(&self.u.email.to_lowercase())
    }
    /// `q[k]` when truthy (a non-empty value).
    fn q(&self, k: &str) -> Option<&str> {
        collab::query_of(self.q, k).filter(|v| !v.is_empty())
    }
    /// `b[k]`: a TypeError (500) when the body is `null`.
    fn b(&self, k: &str) -> F<Option<&JsValue>> {
        self.b.prop(k).map_err(Fail::Internal)
    }
    fn app_of(&self) -> F<()> {
        if self.q("app").unwrap_or(APP) != APP {
            return Err(http(404, "This community does not exist."));
        }
        Ok(())
    }
    async fn get(&self, sql: &str, a: Vec<SqlValue>) -> F<Option<Row>> {
        self.app.db.get(sql, a).await.map_err(internal)
    }
    async fn all(&self, sql: &str, a: Vec<SqlValue>) -> F<Vec<Row>> {
        self.app.db.all(sql, a).await.map_err(internal)
    }
    async fn run(&self, sql: &str, a: Vec<SqlValue>) -> F<()> {
        self.app.db.run(sql, a).await.map(|_| ()).map_err(internal)
    }
    fn uid(&self) -> SqlValue {
        text(&self.u.id)
    }

    /// `auth.orgsOf(user)`: (id, name, role), by name.
    async fn orgs(&self) -> F<Vec<(f64, JsValue, String)>> {
        let q = "SELECT o.id, o.name, m.role FROM members m JOIN accounts o ON o.id = m.account_id WHERE m.user_id = ? ORDER BY o.name";
        Ok(self
            .all(q, vec![self.uid()])
            .await?
            .iter()
            .map(|r| (number(r, "id"), col(r, "name"), r.text("role")))
            .collect())
    }
    async fn role_of(&self, org: f64) -> F<Option<String>> {
        let (id, o) = (self.u.id.clone(), SqlValue::number(org));
        self.app
            .db
            .call(move |t| Auth::role_in(t, &id, &o))
            .await
            .map_err(Fail::from)
    }
    async fn is_mod(&self, p: &Row) -> F<bool> {
        Ok(self.is_staff()
            || (!is_null(p, "org_id")
                && self.role_of(number(p, "org_id")).await?.as_deref() == Some("owner")))
    }
    /// The post `id` as the reader may see it, else 404; with the moderator flag.
    async fn readable(&self, id: f64) -> F<(Row, bool)> {
        let p = self
            .get(
                "SELECT * FROM community_posts WHERE id = ? AND app = ?",
                vec![SqlValue::number(id), text(APP)],
            )
            .await?;
        let Some(p) = p else {
            return Err(http(404, "Post not found."));
        };
        if !is_null(&p, "org_id") && self.role_of(number(&p, "org_id")).await?.is_none() {
            return Err(http(404, "Post not found."));
        }
        let m = self.is_mod(&p).await?;
        if p.truthy("hidden") && !m && p.text("author_id") != self.u.id {
            return Err(http(404, "Post not found."));
        }
        Ok((p, m))
    }

    /// The community account of the app (created on first use).
    async fn account(&self) -> F<f64> {
        if let Some(r) = self
            .get(
                "SELECT account_id FROM community_apps WHERE app = ?",
                vec![text(APP)],
            )
            .await?
        {
            return Ok(number(&r, "account_id"));
        }
        let at = self.iso();
        self.app
            .db
            .tx(move |t: &Tx<'_>| -> Result<f64, E> {
                if let Some(r) = t.get(
                    "SELECT account_id FROM community_apps WHERE app = ?",
                    &[text(APP)],
                )? {
                    return Ok(number(&r, "account_id"));
                }
                let a = t
                    .get(
                        "INSERT INTO accounts (name, created_at) VALUES (?, ?) RETURNING id",
                        &[text(&format!("Community: {APP}")), text(&at)],
                    )?
                    .ok_or_else(|| E::Other("INSERT returned no row".into()))?;
                t.run(
                    "INSERT INTO community_apps (app, account_id) VALUES (?, ?)",
                    &[text(APP), val(&a, "id")],
                )?;
                Ok(number(&a, "id"))
            })
            .await
            .map_err(Fail::from)
    }
    /// `trail(user, post, row)`: an audit row on the organisation of the post, else on the community account.
    async fn trail(&self, p: &Row, action: &str, message: String, detail: JsValue) -> F<()> {
        let acc = if is_null(p, "org_id") {
            self.account().await?
        } else {
            number(p, "org_id")
        };
        let row = obj(vec![
            ("project", st("community")),
            ("subject", st(format!("post:{}", p.text("id")))),
            ("action", st(action)),
            ("message", st(message)),
            ("detail", detail),
        ]);
        let (u, at) = (self.u.clone(), self.iso());
        self.app
            .db
            .call(move |t| crate::audit::append(t, &SqlValue::number(acc), &u, &row, &at))
            .await
            .map(|_| ())
            .map_err(Fail::from)
    }
    /// The rate limit of `kind` (staff are not limited): 429 with `retryAfter`.
    async fn limit(&self, kind: &str, n: usize, sql: &str) -> F<()> {
        if self.is_staff() {
            return Ok(());
        }
        let since = migrate::iso_from_ms((self.now() - HOUR) as i64);
        let rows = self
            .all(
                &format!("{sql} AND created_at > ? ORDER BY created_at LIMIT ?"),
                vec![self.uid(), text(&since), SqlValue::Integer(n as i64)],
            )
            .await?;
        if rows.len() >= n {
            let wait = ((jsvalue::date_parse(&rows[0].text("created_at")) + HOUR - self.now())
                / 1000.0)
                .ceil();
            let wait = if wait.is_nan() { wait } else { wait.max(1.0) };
            let message = format!(
                "You can write {n} {kind}s an hour. Try again in {} min.",
                num_str((wait / 60.0).ceil())
            );
            return Err(Fail::Refused {
                status: 429,
                body: obj(vec![
                    ("error", st(message)),
                    ("retryAfter", JsValue::Num(wait)),
                ])
                .stringify(),
            });
        }
        Ok(())
    }
    async fn notify(
        &self,
        users: Vec<String>,
        kind: &str,
        post: &SqlValue,
        msg: &str,
        except: Option<&str>,
    ) -> F<()> {
        let p = self
            .get(
                "SELECT org_id FROM community_posts WHERE id = ?",
                vec![post.clone()],
            )
            .await?;
        let members: Option<HashSet<String>> = match p.filter(|p| !is_null(p, "org_id")) {
            Some(p) => Some(
                self.all(
                    "SELECT user_id FROM members WHERE account_id = ?",
                    vec![SqlValue::number(number(&p, "org_id"))],
                )
                .await?
                .iter()
                .map(|r| r.text("user_id"))
                .collect(),
            ),
            None => None,
        };
        let mut seen = HashSet::new();
        for u in users {
            if u.is_empty()
                || !seen.insert(u.clone())
                || except == Some(u.as_str())
                || members.as_ref().is_some_and(|m| !m.contains(&u))
            {
                continue;
            }
            self.run(
                "INSERT INTO community_notifications (user_id, app, kind, post_id, text, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                vec![text(&u), text(APP), text(kind), post.clone(), text(&js::slice_utf16(msg, 300)), text(&self.iso())],
            )
            .await?;
        }
        Ok(())
    }
    async fn followers(&self, target: &str) -> F<Vec<String>> {
        Ok(self.all("SELECT DISTINCT user_id FROM community_subscriptions WHERE app = ? AND target IN (?)", vec![text(APP), text(target)]).await?.iter().map(|r| r.text("user_id")).collect())
    }
    async fn moderator_ids(&self, p: &Row) -> F<Vec<String>> {
        if !is_null(p, "org_id") {
            let rows = self
                .all(
                    "SELECT user_id FROM members WHERE account_id = ? AND role = 'owner'",
                    vec![SqlValue::number(number(p, "org_id"))],
                )
                .await?;
            return Ok(rows.iter().map(|r| r.text("user_id")).collect());
        }
        let mut set: Vec<&String> = Vec::new();
        for s in &self.staff {
            if !set.contains(&s) {
                set.push(s);
            }
        }
        if set.is_empty() {
            return Ok(vec![]);
        }
        let marks = vec!["?"; set.len()].join(", ");
        let rows = self
            .all(
                &format!("SELECT id FROM users WHERE LOWER(email) IN ({marks})"),
                set.iter().map(|s| text(s)).collect(),
            )
            .await?;
        Ok(rows.iter().map(|r| r.text("id")).collect())
    }
    /// `live(post, data)`: a company post tells the streams of its organisation.
    async fn live(&self, p: &Row, extra: Vec<(&str, JsValue)>) {
        if is_null(p, "org_id") {
            return;
        }
        let mut pairs = vec![("post", JsValue::Num(number(p, "id")))];
        pairs.extend(extra);
        collab::publish(
            &Svc::of(self.app),
            number(p, "org_id") as i64,
            "community",
            &obj(pairs).stringify(),
            None,
        )
        .await;
    }
    /// `reactionsOf(postIds, commentLevel)`: post (or comment) id -> `{ same, helpful, ...kinds }`.
    async fn reactions(&self, post: &SqlValue, comment_level: bool) -> F<HashMap<i64, JsValue>> {
        let sql = format!(
            "SELECT post_id, comment_id, kind, COUNT(*) AS n FROM community_reactions WHERE post_id IN (?){} GROUP BY post_id, comment_id, kind",
            if comment_level {
                ""
            } else {
                " AND comment_id = 0"
            }
        );
        let mut m: HashMap<i64, JsValue> = HashMap::new();
        for r in self.all(&sql, vec![post.clone()]).await? {
            let k = number(
                &r,
                if comment_level {
                    "comment_id"
                } else {
                    "post_id"
                },
            ) as i64;
            let o = m.entry(k).or_insert_with(zero);
            if let JsValue::Obj(p) = o {
                jsvalue::set(p, &r.text("kind"), JsValue::Num(number(&r, "n")));
            }
        }
        Ok(m)
    }
    async fn post_out(&self, p: &Row) -> F<JsValue> {
        let id = val(p, "id");
        let mut re = self.reactions(&id, false).await?;
        out_post(p, re.remove(&(number(p, "id") as i64)), false)
    }
    async fn system_comment(&self, p: &Row, msg: &str) -> F<()> {
        self.run(
            "INSERT INTO community_comments (post_id, parent_id, user_id, author, body, system, staff, created_at) VALUES (?, NULL, NULL, ?, ?, 1, 1, ?)",
            vec![val(p, "id"), text("Solvarium"), text(&escape_html(msg)), text(&self.iso())],
        )
        .await?;
        self.run(
            "UPDATE community_posts SET replies = replies + 1, updated_at = ? WHERE id = ?",
            vec![text(&self.iso()), val(p, "id")],
        )
        .await
    }
    async fn apply_status(&self, p: &Row, to: &str, note: &str, via: Option<&str>) -> F<JsValue> {
        let r = self
            .get(
                "UPDATE community_posts SET status = ?, updated_at = ? WHERE id = ? RETURNING *",
                vec![text(to), text(&self.iso()), val(p, "id")],
            )
            .await?
            .ok_or_else(|| internal("UPDATE returned no row"))?;
        let from = p.text("status");
        let none = |s: &str| {
            if s.is_empty() {
                "none".to_string()
            } else {
                s.to_string()
            }
        };
        let detail = obj(vec![
            ("from", col(p, "status")),
            ("to", st(to)),
            ("note", st(note)),
            ("via", via.map_or(JsValue::Null, st)),
        ]);
        let action = if via.is_some() {
            "community.sync"
        } else {
            "community.status"
        };
        self.trail(
            p,
            action,
            format!("{} -> {}", none(&from), none(to)),
            detail,
        )
        .await?;
        let note_s = if note.is_empty() {
            ".".to_string()
        } else {
            format!(". {note}")
        };
        let actor = match via {
            Some(v) => format!(": {v}"),
            None => format!(" by {}", long_name(self.u)),
        };
        self.system_comment(
            p,
            &format!(
                "Status moved from {} to {}{actor}{note_s}",
                none(&from),
                none(to),
            ),
        )
        .await?;
        let to_s = if to.is_empty() { "without status" } else { to };
        let f = self.followers(&format!("post:{}", p.text("id"))).await?;
        self.notify(
            f,
            "status",
            &val(p, "id"),
            &format!("{} is now {to_s}", p.text("title")),
            Some(self.u.id.as_str()),
        )
        .await?;
        self.live(p, vec![("status", st(to))]).await;
        self.post_out(&r).await
    }

    // ---- the routes

    async fn me(&self) -> F<JsValue> {
        self.app_of()?;
        let orgs = self
            .orgs()
            .await?
            .into_iter()
            .map(|(id, name, role)| {
                obj(vec![
                    ("id", JsValue::Num(id)),
                    ("name", name),
                    ("role", st(role)),
                ])
            })
            .collect();
        Ok(obj(vec![(
            "user",
            obj(vec![
                ("id", st(&self.u.id)),
                ("name", st(short_name(self.u))),
                ("staff", JsValue::Bool(self.is_staff())),
                ("orgs", JsValue::Arr(orgs)),
            ]),
        )]))
    }

    async fn channels(&self) -> F<JsValue> {
        self.app_of()?;
        let rows = self.all("SELECT target FROM community_subscriptions WHERE user_id = ? AND app = ? AND target LIKE 'channel:%'", vec![self.uid(), text(APP)]).await?;
        let mine: HashSet<String> = rows
            .iter()
            .map(|r| r.text("target").chars().skip(8).collect())
            .collect();
        let groups = self
            .d
            .groups
            .iter()
            .map(|g| {
                let mut g = g.clone();
                if let JsValue::Obj(p) = &mut g {
                    let ch: Vec<JsValue> = p
                        .iter()
                        .find(|(k, _)| k == "channels")
                        .and_then(|(_, c)| c.as_arr())
                        .map_or_else(Vec::new, |a| {
                            a.iter().map(|c| following(c, &mine)).collect()
                        });
                    jsvalue::set(p, "channels", JsValue::Arr(ch));
                }
                g
            })
            .collect();
        Ok(obj(vec![
            ("app", st(APP)),
            ("staff", JsValue::Bool(self.is_staff())),
            ("types", self.d.types.clone()),
            (
                "statuses",
                JsValue::Arr(self.d.statuses.iter().map(st).collect()),
            ),
            ("groups", JsValue::Arr(groups)),
        ]))
    }

    async fn list(&self) -> F<JsValue> {
        self.app_of()?;
        let orgs: Vec<f64> = self.orgs().await?.into_iter().map(|o| o.0).collect();
        let mut wh = vec!["app = ?".to_string(), "merged_into IS NULL".into()];
        let mut args = vec![text(APP)];
        if let Some(o) = self.q("org") {
            let n = js::number_of_str(o);
            if !orgs.contains(&n) {
                return Err(http(404, "Organisation not found."));
            }
            wh.push("org_id = ?".into());
            args.push(SqlValue::number(n));
        } else {
            let more = if orgs.is_empty() {
                String::new()
            } else {
                format!(" OR org_id IN ({})", vec!["?"; orgs.len()].join(", "))
            };
            wh.push(format!("(org_id IS NULL{more})"));
            args.extend(orgs.iter().map(|n| SqlValue::number(*n)));
        }
        if !self.is_staff() {
            wh.push("(hidden = 0 OR author_id = ?)".into());
            args.push(self.uid());
        }
        if let Some(c) = self.q("channel").filter(|c| *c != "all") {
            if self.d.channel_id(c).is_none() {
                return Err(http(404, "Channel not found."));
            }
            wh.push("channel = ?".into());
            args.push(text(c));
        }
        if let Some(l) = self.q("listing") {
            wh.push("listing = ?".into());
            args.push(text(&js::slice_utf16(l, 200)));
        }
        if let Some(t) = self.q("type") {
            if !self.d.is_type(t) {
                return Err(http(400, "Unknown post type."));
            }
            wh.push("type = ?".into());
            args.push(text(t));
        }
        if let Some(s) = self.q("q") {
            let low = js::slice_utf16(&s.to_lowercase(), 100);
            let mut like = String::from("%");
            for c in low.chars() {
                if matches!(c, '\\' | '%' | '_') {
                    like.push('\\');
                }
                like.push(c);
            }
            like.push('%');
            wh.push("(LOWER(title) LIKE ? ESCAPE '\\' OR LOWER(body) LIKE ? ESCAPE '\\')".into());
            args.push(text(&like));
            args.push(text(&like));
        }
        let mut counts = vec![("all".to_string(), JsValue::Num(0.0))];
        for r in self
            .all(
                &format!(
                    "SELECT status, COUNT(*) AS n FROM community_posts WHERE {} GROUP BY status",
                    wh.join(" AND ")
                ),
                args.clone(),
            )
            .await?
        {
            let all = JsValue::Obj(counts.clone())
                .get("all")
                .map_or(0.0, JsValue::number)
                + number(&r, "n");
            jsvalue::set(&mut counts, "all", JsValue::Num(all));
            if r.truthy("status") {
                jsvalue::set(
                    &mut counts,
                    &r.text("status"),
                    JsValue::Num(number(&r, "n")),
                );
            }
        }
        if let Some(s) = self.q("status").filter(|s| *s != "all") {
            if !self.d.statuses.iter().any(|x| x == s) {
                return Err(http(400, "Unknown status."));
            }
            wh.push("status = ?".into());
            args.push(text(s));
        }
        if let Some(c) = self.q("cursor") {
            wh.push("id < ?".into());
            let n = js::number_of_str(c);
            args.push(SqlValue::number(if n.is_nan() { 0.0 } else { n }));
        }
        let n = collab::parse_int(collab::query_of(self.q, "limit").unwrap_or(""))
            .filter(|n| *n != 0.0)
            .unwrap_or(20.0)
            .clamp(1.0, 50.0) as usize;
        args.push(SqlValue::Integer(n as i64 + 1));
        let rows = self
            .all(
                &format!(
                    "SELECT * FROM community_posts WHERE {} ORDER BY id DESC LIMIT ?",
                    wh.join(" AND ")
                ),
                args,
            )
            .await?;
        let page = &rows[..rows.len().min(n)];
        let mut posts = Vec::new();
        for p in page {
            let mut re = self.reactions(&val(p, "id"), false).await?;
            posts.push(out_post(p, re.remove(&(number(p, "id") as i64)), false)?);
        }
        let next = if rows.len() > n {
            JsValue::Num(number(&page[n - 1], "id"))
        } else {
            JsValue::Null
        };
        Ok(obj(vec![
            ("posts", JsValue::Arr(posts)),
            ("next", next),
            ("counts", JsValue::Obj(counts)),
        ]))
    }

    async fn get_post(&self, id: f64) -> F<JsValue> {
        self.app_of()?;
        let (p, m) = self.readable(id).await?;
        let rows = self
            .all(
                "SELECT * FROM community_comments WHERE post_id = ? ORDER BY id",
                vec![val(&p, "id")],
            )
            .await?;
        let mut re = self.reactions(&val(&p, "id"), true).await?;
        let mine: Vec<JsValue> = self
            .all("SELECT comment_id, kind FROM community_reactions WHERE post_id = ? AND user_id = ?", vec![val(&p, "id"), self.uid()])
            .await?
            .iter()
            .map(|r| {
                let c = number(r, "comment_id");
                obj(vec![("commentId", if c == 0.0 || c.is_nan() { JsValue::Null } else { JsValue::Num(c) }), ("kind", col(r, "kind"))])
            })
            .collect();
        let target = format!("post:{}", p.text("id"));
        let follow = self.get("SELECT 1 AS x FROM community_subscriptions WHERE user_id = ? AND app = ? AND target = ?", vec![self.uid(), text(APP), text(&target)]).await?.is_some();
        let comments: Vec<JsValue> = rows
            .iter()
            .filter(|x| {
                m || !flag(x, "hidden") || x.text("user_id") == self.u.id && !is_null(x, "user_id")
            })
            .map(|x| out_comment(x, re.get(&(number(x, "id") as i64))))
            .collect();
        Ok(obj(vec![
            (
                "post",
                out_post(&p, Some(re.remove(&0).unwrap_or_else(zero)), true)?,
            ),
            ("moderator", JsValue::Bool(m)),
            ("comments", JsValue::Arr(comments)),
            (
                "mine",
                obj(vec![
                    ("reactions", JsValue::Arr(mine)),
                    ("following", JsValue::Bool(follow)),
                ]),
            ),
        ]))
    }

    async fn create(&self) -> F<JsValue> {
        self.app_of()?;
        let staff = self.is_staff();
        let Some(chn) = self.d.channel(self.b("channel")?) else {
            return Err(http(400, "Pick a channel."));
        };
        if (chn.staff_only || chn.read_only) && !staff {
            return Err(http(
                403,
                format!("{} is written by the Solvarium team only.", chn.name),
            ));
        }
        let typ = self
            .b("type")?
            .filter(|t| t.truthy())
            .cloned()
            .unwrap_or_else(|| st("question"));
        if !self.d.is_type(&typ.string()) {
            return Err(http(400, "Unknown post type."));
        }
        if typ.is_str("announcement") && !staff {
            return Err(http(403, "Only the Solvarium team posts announcements."));
        }
        let title_v = self.b("title")?.filter(|t| t.truthy());
        let title = js::trim(&collapse(
            &title_v.map_or_else(String::new, JsValue::string),
        ))
        .to_string();
        if len(&title) < 3 {
            return Err(http(400, "Give the post a title."));
        }
        if len(&title) > MAX_TITLE {
            return Err(http(
                413,
                format!("A title is at most {MAX_TITLE} characters."),
            ));
        }
        let body_v = self.b("body")?;
        if len(&body_v
            .filter(|v| v.truthy())
            .map_or_else(String::new, JsValue::string))
            > MAX_RAW
        {
            return Err(http(413, "The post is too long."));
        }
        let body = sanitise(body_v).map_err(Fail::Internal)?;
        if plain(&body).map_err(Fail::Internal)?.is_empty() {
            return Err(http(400, "Write the post first."));
        }
        if len(&body) > MAX_BODY {
            return Err(http(
                413,
                format!("A post is at most {MAX_BODY} characters."),
            ));
        }
        let mut repro = None;
        if let Some(r) = given(self.b("repro")?) {
            let s = r.stringify();
            if len(&s) > MAX_REPRO {
                return Err(http(
                    413,
                    "The repro pack is larger than 1 MB: pick a selection or the driving path.",
                ));
            }
            let same = r.truthy()
                && r.get("format").is_some_and(|f| f.is_str(&self.d.format))
                && r.get("packHash").is_some_and(|h| h.is_str(&pack_hash(r)));
            if !same {
                return Err(http(
                    400,
                    "The repro pack was changed after it was built: build it again.",
                ));
            }
            validate_pack(r, &self.d.format).map_err(|e| http(400, e))?;
            repro = Some(s);
        }
        if typ.is_str("calc") && repro.is_none() {
            return Err(http(400, "A calculation question needs a repro pack."));
        }
        let listing = self
            .b("listing")?
            .filter(|l| l.truthy())
            .map(JsValue::string);
        if listing.as_deref().is_some_and(|l| !listing_ok(l)) {
            return Err(http(
                400,
                "A listing is an extension key such as acme.lookahead.",
            ));
        }
        let mut attachment = None;
        if let Some(a) = given(self.b("attachment")?) {
            let kind = a.get("kind");
            let text_kind = kind.is_some_and(|k| k.is_str("layout") || k.is_str("dashboard"));
            let bytes = if text_kind {
                a.get("data")
            } else {
                a.get("b64")
            };
            let known = kind
                .is_some_and(|k| k.is_str("layout") || k.is_str("solx") || k.is_str("dashboard"));
            let bytes = match bytes {
                Some(JsValue::Str(s))
                    if known
                        && !(kind.is_some_and(|k| k.is_str("solx"))
                            && !s.bytes().all(|c| {
                                c.is_ascii_alphanumeric() || matches!(c, b'+' | b'/' | b'=')
                            })) =>
                {
                    s
                }
                _ => {
                    return Err(http(
                        400,
                        "An attachment is a Gantt layout { data }, a Dashboard template { data } or a .solx package { b64 }.",
                    ));
                }
            };
            if len(bytes) > MAX_ATTACHMENT {
                return Err(http(413, "An attachment is at most 2 MB."));
            }
            if kind.is_some_and(|k| k.is_str("dashboard"))
                && !jsvalue::parse(bytes).is_ok_and(|t| {
                    t.get("kind")
                        .is_some_and(|k| k.is_str("solvarium.dashboard-template"))
                })
            {
                return Err(http(
                    400,
                    "A Dashboard attachment is a Solvarium dashboard template file.",
                ));
            }
            let name = js::slice_utf16(
                js::trim(&collapse(
                    &a.get("name")
                        .filter(|n| n.truthy())
                        .map_or_else(String::new, JsValue::string),
                )),
                120,
            );
            let k = kind.cloned().unwrap_or(JsValue::Null);
            attachment = Some(
                obj(vec![
                    ("kind", k),
                    ("name", st(name)),
                    (if text_kind { "data" } else { "b64" }, st(bytes.clone())),
                ])
                .stringify(),
            );
        }
        let card = self
            .b("card")?
            .filter(|c| c.truthy())
            .map(|c| js::trim(&c.string()).to_uppercase());
        if card.as_deref().is_some_and(|c| len(c) > 30 || !card_ok(c)) {
            return Err(http(400, "A card link is a board code such as PLG-031."));
        }
        let mut org = None;
        if let Some(o) = given(self.b("org")?).filter(|o| !o.is_str("")) {
            let n = o.number();
            if self.role_of(n).await?.is_none() {
                return Err(http(404, "Organisation not found."));
            }
            org = Some(n);
        }
        let mut company = SqlValue::Null;
        if truthy(self.b("showCompany")?) {
            let os = self.orgs().await?;
            let pick = os
                .iter()
                .find(|x| org.is_some_and(|o| x.0 == o))
                .or(os.first());
            if let Some((_, name, _)) = pick {
                company = match name {
                    JsValue::Str(s) => text(s),
                    _ => SqlValue::Null,
                };
            }
        }
        self.limit(
            "post",
            5,
            "SELECT created_at FROM community_posts WHERE author_id = ? AND ref IS NULL",
        )
        .await?;
        let JsValue::Str(typ) = typ else {
            return Err(internal(
                "TypeError: Provided value cannot be bound to SQLite parameter 4.",
            ));
        };
        let t = self.iso();
        let opt = |v: Option<String>| v.map_or(SqlValue::Null, |s| text(&s));
        let p = self
            .get(
                "INSERT INTO community_posts (app, org_id, channel, type, title, body, status, author_id, author, company, card, repro, listing, attachment, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *",
                vec![
                    text(APP),
                    org.map_or(SqlValue::Null, SqlValue::number),
                    text(&chn.id),
                    text(&typ),
                    text(&title),
                    text(&body),
                    text(""),
                    self.uid(),
                    text(&short_name(self.u)),
                    company,
                    opt(card),
                    opt(repro),
                    opt(listing),
                    opt(attachment),
                    text(&t),
                    text(&t),
                ],
            )
            .await?
            .ok_or_else(|| internal("INSERT returned no row"))?;
        let target = format!("post:{}", p.text("id"));
        self.run("INSERT INTO community_subscriptions (user_id, app, target, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING", vec![self.uid(), text(APP), text(&target), text(&t)]).await?;
        let f = self.followers(&format!("channel:{}", chn.id)).await?;
        self.notify(
            f,
            "post",
            &val(&p, "id"),
            &format!("New in {}: {title}", chn.name),
            Some(self.u.id.as_str()),
        )
        .await?;
        self.live(&p, vec![("created", JsValue::Bool(true))]).await;
        self.post_out(&p).await
    }

    async fn edit(&self, id: f64) -> F<JsValue> {
        self.app_of()?;
        let (p, m) = self.readable(id).await?;
        if p.text("author_id") != self.u.id && !m {
            return Err(http(403, "Only the author or a moderator edits a post."));
        }
        if flag(&p, "locked") && !m {
            return Err(http(403, "This thread is locked."));
        }
        let title = match given(self.b("title")?) {
            Some(t) => js::trim(&collapse(&t.string())).to_string(),
            None => p.text("title"),
        };
        if len(&title) < 3 || len(&title) > MAX_TITLE {
            return Err(http(
                400,
                format!("A title has 3 to {MAX_TITLE} characters."),
            ));
        }
        let body_v = given(self.b("body")?);
        if body_v.is_some_and(|b| len(&b.string()) > MAX_RAW) {
            return Err(http(413, "The post is too long."));
        }
        let body = match body_v {
            Some(b) => sanitise(Some(b)).map_err(Fail::Internal)?,
            None => p.text("body"),
        };
        if plain(&body).map_err(Fail::Internal)?.is_empty() || len(&body) > MAX_BODY {
            return Err(http(
                400,
                format!("Write the post first (at most {MAX_BODY} characters)."),
            ));
        }
        let r = self
            .get("UPDATE community_posts SET title = ?, body = ?, updated_at = ? WHERE id = ? RETURNING *", vec![text(&title), text(&body), text(&self.iso()), val(&p, "id")])
            .await?
            .ok_or_else(|| internal("UPDATE returned no row"))?;
        self.live(&p, vec![("edited", JsValue::Bool(true))]).await;
        self.post_out(&r).await
    }

    async fn comment(&self, id: f64) -> F<JsValue> {
        self.app_of()?;
        let (p, m) = self.readable(id).await?;
        let chn = self.d.channel_id(&p.text("channel"));
        if flag(&p, "locked") && !m {
            return Err(http(403, "This thread is locked."));
        }
        if let Some(c) = chn.filter(|c| c.read_only && !self.is_staff()) {
            return Err(http(403, format!("{} takes no replies.", c.name)));
        }
        let body_v = self.b("body")?;
        if len(&body_v
            .filter(|v| v.truthy())
            .map_or_else(String::new, JsValue::string))
            > MAX_RAW
        {
            return Err(http(413, "The reply is too long."));
        }
        let body = sanitise(body_v).map_err(Fail::Internal)?;
        let text_of = plain(&body).map_err(Fail::Internal)?;
        if text_of.is_empty() {
            return Err(http(400, "Write the reply first."));
        }
        if len(&body) > MAX_COMMENT {
            return Err(http(
                413,
                format!("A reply is at most {MAX_COMMENT} characters."),
            ));
        }
        let mut parent = SqlValue::Null;
        if let Some(pid) = given(self.b("parentId")?) {
            let par = self
                .get("SELECT id, parent_id FROM community_comments WHERE id = ? AND post_id = ? AND hidden = 0", vec![SqlValue::number(id_or0(Some(pid))), val(&p, "id")])
                .await?
                .ok_or_else(|| http(404, "The reply you answer is not here."))?;
            parent = SqlValue::number(number(
                &par,
                if is_null(&par, "parent_id") {
                    "id"
                } else {
                    "parent_id"
                },
            ));
        }
        self.limit(
            "comment",
            30,
            "SELECT created_at FROM community_comments WHERE user_id = ?",
        )
        .await?;
        let people: Vec<(String, String)> = self
            .all(
                "SELECT DISTINCT u.id AS user_id, u.email FROM users u WHERE u.id = ? OR u.id IN (SELECT user_id FROM community_comments WHERE post_id = ? AND user_id IS NOT NULL)",
                vec![val(&p, "author_id"), val(&p, "id")],
            )
            .await?
            .iter()
            .map(|r| (r.text("user_id"), r.text("email")))
            .collect();
        let mentions = collab::mentions_in(&text_of, &people);
        let (staff, t) = (self.is_staff(), self.iso());
        let r = self
            .get(
                "INSERT INTO community_comments (post_id, parent_id, user_id, author, body, mentions, system, staff, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?) RETURNING *",
                vec![
                    val(&p, "id"),
                    parent,
                    self.uid(),
                    text(&short_name(self.u)),
                    text(&body),
                    text(&JsValue::Arr(mentions.iter().map(st).collect()).stringify()),
                    SqlValue::Integer(i64::from(staff)),
                    text(&t),
                ],
            )
            .await?
            .ok_or_else(|| internal("INSERT returned no row"))?;
        let replied = staff || flag(&p, "staff_replied");
        self.run("UPDATE community_posts SET replies = replies + 1, staff_replied = ?, updated_at = ? WHERE id = ?", vec![SqlValue::Integer(i64::from(replied)), text(&t), val(&p, "id")]).await?;
        let title = p.text("title");
        let f = self.followers(&format!("post:{}", p.text("id"))).await?;
        self.notify(
            f,
            "comment",
            &val(&p, "id"),
            &format!("{} replied to {title}", long_name(self.u)),
            Some(self.u.id.as_str()),
        )
        .await?;
        self.notify(
            mentions,
            "mention",
            &val(&p, "id"),
            &format!("{} mentioned you in {title}", long_name(self.u)),
            Some(self.u.id.as_str()),
        )
        .await?;
        self.live(&p, vec![("comment", JsValue::Num(number(&r, "id")))])
            .await;
        Ok(out_comment(&r, None))
    }

    /// A reply of the post that is not a system note (nor hidden unless `any`), else 404.
    async fn reply_of(&self, p: &Row, cid: Option<&JsValue>, any: bool) -> F<f64> {
        let sql = if any {
            "SELECT id FROM community_comments WHERE id = ? AND post_id = ?"
        } else {
            "SELECT id FROM community_comments WHERE id = ? AND post_id = ? AND system = 0 AND hidden = 0"
        };
        if self
            .get(sql, vec![SqlValue::number(id_or0(cid)), val(p, "id")])
            .await?
            .is_none()
        {
            return Err(http(404, "Reply not found."));
        }
        Ok(cid.map_or(f64::NAN, JsValue::number))
    }

    async fn react(&self, id: f64) -> F<JsValue> {
        self.app_of()?;
        let (p, _) = self.readable(id).await?;
        let kind = self
            .b("kind")?
            .and_then(JsValue::as_str)
            .filter(|k| *k == "same" || *k == "helpful" || self.d.emoji.iter().any(|e| e == k));
        let Some(kind) = kind.map(str::to_string) else {
            return Err(http(
                400,
                format!(
                    "React with same, helpful or one of: {}.",
                    self.d.emoji.join(", ")
                ),
            ));
        };
        let mut cid = 0.0;
        if let Some(c) = given(self.b("commentId")?) {
            if kind == "same" {
                return Err(http(400, "\"I see this too\" is for the post."));
            }
            cid = self.reply_of(&p, Some(c), false).await?;
        }
        let key = vec![
            val(&p, "id"),
            SqlValue::number(cid),
            self.uid(),
            text(&kind),
        ];
        let has = self.get("SELECT 1 AS x FROM community_reactions WHERE post_id = ? AND comment_id = ? AND user_id = ? AND kind = ?", key.clone()).await?.is_some();
        let on = given(self.b("on")?).map_or(!has, JsValue::truthy);
        if on && !has {
            self.run("INSERT INTO community_reactions (post_id, comment_id, user_id, kind) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING", key.clone()).await?;
        }
        if !on && has {
            self.run("DELETE FROM community_reactions WHERE post_id = ? AND comment_id = ? AND user_id = ? AND kind = ?", key).await?;
        }
        let re = self
            .reactions(&val(&p, "id"), true)
            .await?
            .remove(&(cid as i64))
            .unwrap_or_else(zero);
        Ok(obj(vec![("reactions", re), ("mine", JsValue::Bool(on))]))
    }

    async fn accept(&self, id: f64) -> F<JsValue> {
        self.app_of()?;
        let (p, m) = self.readable(id).await?;
        if p.text("author_id") != self.u.id && !m {
            return Err(http(
                403,
                "Only the poster or a moderator marks the answer.",
            ));
        }
        let mut cid = SqlValue::Null;
        if let Some(c) = given(self.b("commentId")?) {
            cid = SqlValue::number(self.reply_of(&p, Some(c), false).await?);
        }
        let r = self
            .get("UPDATE community_posts SET accepted_id = ?, updated_at = ? WHERE id = ? RETURNING *", vec![cid, text(&self.iso()), val(&p, "id")])
            .await?
            .ok_or_else(|| internal("UPDATE returned no row"))?;
        self.post_out(&r).await
    }

    async fn set_status(&self, id: f64) -> F<JsValue> {
        self.app_of()?;
        let (p, m) = self.readable(id).await?;
        if !(self.is_staff() || (!is_null(&p, "org_id") && m)) {
            return Err(http(
                403,
                "Only the Solvarium team sets the status of a public post.",
            ));
        }
        let to = given(self.b("status")?).map_or_else(String::new, JsValue::string);
        if !to.is_empty() && !self.d.statuses.contains(&to) {
            return Err(http(
                400,
                format!("Status is one of {}.", self.d.statuses.join(", ")),
            ));
        }
        let note = self
            .b("note")?
            .filter(|n| n.truthy())
            .map_or_else(String::new, |n| js::slice_utf16(&n.string(), 300));
        if matches!(p.get("status"), Some(SqlValue::Text(s)) if *s == to) {
            return self.post_out(&p).await;
        }
        self.apply_status(&p, &to, &note, None).await
    }

    async fn sync(&self) -> F<JsValue> {
        self.app_of()?;
        if !self.is_staff() {
            return Err(http(403, "Only the Solvarium team syncs the board."));
        }
        let cards = match self.b("cards")? {
            Some(JsValue::Arr(a)) if a.len() <= 1000 => a.clone(),
            _ => {
                return Err(http(400, "Send cards: [{ code, state }] (at most 1000)."));
            }
        };
        let sw = match self.b("switches")? {
            Some(v @ JsValue::Obj(_)) => Some(v.clone()),
            _ => None,
        };
        let mut moved = Vec::new();
        for card in &cards {
            let code = js::trim(
                &card
                    .get("code")
                    .filter(|v| v.truthy())
                    .map_or_else(String::new, JsValue::string),
            )
            .to_uppercase();
            if !card_ok(&code) {
                continue;
            }
            let switch_on = sw
                .as_ref()
                .and_then(|o| o.get(&code))
                .filter(|v| !matches!(v, JsValue::Null))
                .map(JsValue::truthy);
            let entry = entry_for(&code, &self.d.releases);
            let computed = status_for(
                card.get("state"),
                entry.map(|e| e.status.as_str()),
                switch_on,
            );
            let posts = self
                .all(
                    "SELECT * FROM community_posts WHERE app = ? AND card = ? AND merged_into IS NULL ORDER BY id",
                    vec![text(APP), text(&code)],
                )
                .await?;
            for p in posts {
                let cur = p.text("status");
                let to = next_status(&cur, computed);
                if to == cur {
                    continue;
                }
                let state_s = card
                    .get("state")
                    .map_or_else(|| "undefined".to_string(), JsValue::string);
                let via = format!("board card {code} is {}", js::slice_utf16(&state_s, 40));
                self.apply_status(&p, to, "", Some(&via)).await?;
                moved.push(obj(vec![
                    ("post", JsValue::Num(number(&p, "id"))),
                    ("card", st(&code)),
                    ("from", col(&p, "status")),
                    ("to", st(to)),
                ]));
            }
        }
        Ok(obj(vec![("moved", JsValue::Arr(moved))]))
    }

    async fn release_notes(&self) -> F<JsValue> {
        self.app_of()?;
        if !self.is_staff() {
            return Err(http(
                403,
                "Only the Solvarium team publishes release notes.",
            ));
        }
        let mut created: i64 = 0;
        for r in release_note_posts(&self.d.releases) {
            let t = self.iso();
            let title = js::slice_utf16(&r.title, MAX_TITLE);
            let body = sanitise(Some(&st(&r.body))).map_err(internal)?;
            let row = self
                .get(
                    "INSERT INTO community_posts (app, org_id, channel, type, title, body, status, author_id, author, ref, created_at, updated_at) VALUES (?, NULL, 'rel', 'announcement', ?, ?, '', ?, 'Solvarium', ?, ?, ?) ON CONFLICT DO NOTHING RETURNING *",
                    vec![
                        text(APP),
                        text(&title),
                        text(&body),
                        self.uid(),
                        text(&r.ref_id),
                        text(&t),
                        text(&t),
                    ],
                )
                .await?;
            let Some(row) = row else {
                continue;
            };
            created += 1;
            let f = self.followers("channel:rel").await?;
            self.notify(
                f,
                "post",
                &val(&row, "id"),
                &format!("Release notes: {}", r.title),
                Some(self.u.id.as_str()),
            )
            .await?;
        }
        Ok(obj(vec![("created", JsValue::Num(created as f64))]))
    }

    async fn test_it(&self) -> F<JsValue> {
        self.app_of()?;
        let rows = self.all("SELECT feature FROM community_switches WHERE user_id = ? AND app = ? ORDER BY feature", vec![self.uid(), text(APP)]).await?;
        let mut sw = Vec::new();
        for r in rows {
            jsvalue::set(&mut sw, &r.text("feature"), JsValue::Bool(true));
        }
        Ok(obj(vec![("switches", JsValue::Obj(sw))]))
    }

    async fn set_test_it(&self) -> F<JsValue> {
        self.app_of()?;
        let feature = js::trim(
            &self
                .b("feature")?
                .filter(|f| f.truthy())
                .map_or_else(String::new, JsValue::string),
        )
        .to_uppercase();
        if !card_ok(&feature) {
            return Err(http(400, "Name the feature by its board code."));
        }
        if truthy(self.b("on")?) {
            let ready = self
                .get("SELECT id FROM community_posts WHERE app = ? AND card = ? AND status = 'Ready to test' AND hidden = 0 AND org_id IS NULL LIMIT 1", vec![text(APP), text(&feature)])
                .await?;
            if ready.is_none() {
                return Err(http(409, format!("{feature} is not ready to test.")));
            }
            self.run("INSERT INTO community_switches (user_id, app, feature, at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING", vec![self.uid(), text(APP), text(&feature), text(&self.iso())]).await?;
        } else {
            self.run(
                "DELETE FROM community_switches WHERE user_id = ? AND app = ? AND feature = ?",
                vec![self.uid(), text(APP), text(&feature)],
            )
            .await?;
        }
        self.test_it().await
    }

    async fn subscriptions(&self) -> F<JsValue> {
        self.app_of()?;
        let rows = self.all("SELECT target, created_at FROM community_subscriptions WHERE user_id = ? AND app = ? ORDER BY created_at", vec![self.uid(), text(APP)]).await?;
        Ok(obj(vec![(
            "subscriptions",
            JsValue::Arr(
                rows.iter()
                    .map(|r| {
                        obj(vec![
                            ("target", col(r, "target")),
                            ("at", col(r, "created_at")),
                        ])
                    })
                    .collect(),
            ),
        )]))
    }

    async fn subscribe(&self, on: bool) -> F<JsValue> {
        self.app_of()?;
        let target = match self.b("target")?.filter(|t| t.truthy()) {
            Some(t) => t.string(),
            None => self.q("target").unwrap_or_default().to_string(),
        };
        let chan = target
            .strip_prefix("channel:")
            .filter(|c| !c.is_empty() && c.bytes().all(|b| b.is_ascii_lowercase()));
        let post = target
            .strip_prefix("post:")
            .filter(|c| !c.is_empty() && c.bytes().all(|b| b.is_ascii_digit()));
        if chan.is_none() && post.is_none() {
            return Err(http(400, "Follow channel:<id> or post:<id>."));
        }
        if chan.is_some_and(|c| self.d.channel_id(c).is_none()) {
            return Err(http(404, "Channel not found."));
        }
        if let Some(p) = post.filter(|_| on) {
            let n = js::number_of_str(p);
            self.readable(if n.is_nan() { 0.0 } else { n }).await?;
        }
        if on {
            self.run("INSERT INTO community_subscriptions (user_id, app, target, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING", vec![self.uid(), text(APP), text(&target), text(&self.iso())]).await?;
        } else {
            self.run(
                "DELETE FROM community_subscriptions WHERE user_id = ? AND app = ? AND target = ?",
                vec![self.uid(), text(APP), text(&target)],
            )
            .await?;
        }
        self.subscriptions().await
    }

    async fn report(&self) -> F<JsValue> {
        self.app_of()?;
        let (p, _) = self.readable(id_or0(self.b("postId")?)).await?;
        let reason = js::trim(
            &self
                .b("reason")?
                .filter(|r| r.truthy())
                .map_or_else(String::new, JsValue::string),
        )
        .to_string();
        if len(&reason) < 3 {
            return Err(http(400, "Say what is wrong with it."));
        }
        let mut cid = SqlValue::Null;
        if let Some(c) = given(self.b("commentId")?) {
            cid = SqlValue::number(self.reply_of(&p, Some(c), true).await?);
        }
        self.limit(
            "report",
            20,
            "SELECT created_at FROM community_reports WHERE user_id = ?",
        )
        .await?;
        let r = self
            .get(
                "INSERT INTO community_reports (app, post_id, comment_id, user_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
                vec![text(APP), val(&p, "id"), cid, self.uid(), text(&js::slice_utf16(&reason, MAX_REASON)), text(&self.iso())],
            )
            .await?
            .ok_or_else(|| internal("INSERT returned no row"))?;
        let mods = self.moderator_ids(&p).await?;
        self.notify(
            mods,
            "report",
            &val(&p, "id"),
            &format!("Reported: {}", p.text("title")),
            Some(self.u.id.as_str()),
        )
        .await?;
        Ok(obj(vec![("id", JsValue::Num(number(&r, "id")))]))
    }

    async fn notifications(&self) -> F<JsValue> {
        self.app_of()?;
        let args = || vec![self.uid(), text(APP)];
        let rows = self.all("SELECT * FROM community_notifications WHERE user_id = ? AND app = ? ORDER BY id DESC LIMIT 50", args()).await?;
        let unread = self.get("SELECT COUNT(*) AS n FROM community_notifications WHERE user_id = ? AND app = ? AND read_at IS NULL", args()).await?;
        let list = rows
            .iter()
            .map(|r| {
                obj(vec![
                    ("id", JsValue::Num(number(r, "id"))),
                    ("kind", col(r, "kind")),
                    ("postId", n_of(r, "post_id")),
                    ("text", col(r, "text")),
                    ("read", JsValue::Bool(r.truthy("read_at"))),
                    ("at", col(r, "created_at")),
                ])
            })
            .collect();
        Ok(obj(vec![
            ("notifications", JsValue::Arr(list)),
            (
                "unread",
                JsValue::Num(unread.map_or(0.0, |u| number(&u, "n"))),
            ),
        ]))
    }

    async fn read_notifications(&self) -> F<JsValue> {
        self.app_of()?;
        let ids: Option<Vec<f64>> = self.b("ids")?.and_then(JsValue::as_arr).map(|a| {
            a.iter()
                .map(JsValue::number)
                .filter(|n| n.is_finite())
                .take(200)
                .collect()
        });
        if ids.as_ref().is_some_and(Vec::is_empty) {
            return self.notifications().await;
        }
        let mut sql = "UPDATE community_notifications SET read_at = ? WHERE user_id = ? AND app = ? AND read_at IS NULL".to_string();
        let mut args = vec![text(&self.iso()), self.uid(), text(APP)];
        if let Some(ids) = &ids {
            sql.push_str(&format!(" AND id IN ({})", vec!["?"; ids.len()].join(", ")));
            args.extend(ids.iter().map(|n| SqlValue::number(*n)));
        }
        self.run(&sql, args).await?;
        self.notifications().await
    }

    async fn mod_reports(&self) -> F<JsValue> {
        self.app_of()?;
        let status = if collab::query_of(self.q, "status") == Some("resolved") {
            "resolved"
        } else {
            "open"
        };
        let owned: Vec<f64> = self
            .orgs()
            .await?
            .into_iter()
            .filter(|o| o.2 == "owner")
            .map(|o| o.0)
            .collect();
        let staff = self.is_staff();
        if !staff && owned.is_empty() {
            return Err(http(403, "Only a moderator sees reports."));
        }
        let scope = if staff {
            String::new()
        } else {
            format!(" AND p.org_id IN ({})", vec!["?"; owned.len()].join(", "))
        };
        let mut args = vec![text(APP), text(status)];
        if !staff {
            args.extend(owned.iter().map(|n| SqlValue::number(*n)));
        }
        let rows = self
            .all(
                &format!("SELECT r.*, p.title, p.org_id, p.channel, u.email FROM community_reports r JOIN community_posts p ON p.id = r.post_id JOIN users u ON u.id = r.user_id WHERE r.app = ? AND r.status = ?{scope} ORDER BY r.id DESC LIMIT 200"),
                args,
            )
            .await?;
        let list = rows
            .iter()
            .map(|r| {
                obj(vec![
                    ("id", JsValue::Num(number(r, "id"))),
                    ("postId", JsValue::Num(number(r, "post_id"))),
                    ("commentId", n_of(r, "comment_id")),
                    ("title", col(r, "title")),
                    ("channel", col(r, "channel")),
                    ("org", n_of(r, "org_id")),
                    ("reason", col(r, "reason")),
                    ("by", col(r, "email")),
                    ("status", col(r, "status")),
                    ("note", or_null(r, "note")),
                    ("at", col(r, "created_at")),
                    ("resolvedAt", or_null(r, "resolved_at")),
                ])
            })
            .collect();
        Ok(obj(vec![("reports", JsValue::Arr(list))]))
    }

    async fn mod_post(&self, id: f64) -> F<JsValue> {
        self.app_of()?;
        let (p, m) = self.readable(id).await?;
        if !m {
            return Err(http(403, "Only a moderator does that."));
        }
        let action_v = self.b("action")?.cloned();
        let reason = self
            .b("reason")?
            .filter(|r| r.truthy())
            .map_or_else(String::new, |r| js::slice_utf16(&r.string(), 300));
        let t = self.iso();
        let mut detail = vec![];
        if let Some(a) = &action_v {
            jsvalue::set(&mut detail, "action", a.clone());
        }
        jsvalue::set(&mut detail, "reason", st(&reason));
        let action = action_v
            .as_ref()
            .and_then(JsValue::as_str)
            .unwrap_or_default()
            .to_string();
        let (set, arg, msg) = match action.as_str() {
            "hide" | "unhide" => (
                "hidden = ?",
                SqlValue::Integer(i64::from(action == "hide")),
                if action == "hide" {
                    "hidden by a moderator"
                } else {
                    "visible again"
                }
                .to_string(),
            ),
            "lock" | "unlock" => (
                "locked = ?",
                SqlValue::Integer(i64::from(action == "lock")),
                if action == "lock" {
                    "locked: no new replies"
                } else {
                    "open for replies again"
                }
                .to_string(),
            ),
            "move" => {
                let Some(to) = self.d.channel(self.b("channel")?) else {
                    return Err(http(400, "Move to which channel?"));
                };
                if to.id == p.text("channel") {
                    return self.post_out(&p).await;
                }
                let from = self.d.channel_id(&p.text("channel")).ok_or_else(|| {
                    internal("TypeError: Cannot read properties of undefined (reading 'name')")
                })?;
                jsvalue::set(&mut detail, "from", col(&p, "channel"));
                jsvalue::set(&mut detail, "to", st(&to.id));
                (
                    "channel = ?",
                    text(&to.id),
                    format!("moved from {} to {}", from.name, to.name),
                )
            }
            "merge" => {
                let into = id_or0(self.b("into")?);
                if into == number(&p, "id") {
                    return Err(http(400, "A post is not a duplicate of itself."));
                }
                if !is_null(&p, "merged_into") {
                    return Err(http(409, "This post was already merged."));
                }
                let (target, _) = self.readable(into).await?;
                if n_of(&target, "org_id") != n_of(&p, "org_id") {
                    return Err(http(
                        400,
                        "Merge only into a post of the same community or company.",
                    ));
                }
                if !is_null(&target, "merged_into") {
                    return Err(http(
                        409,
                        format!(
                            "That post was merged itself: merge into #{}.",
                            target.text("merged_into")
                        ),
                    ));
                }
                jsvalue::set(&mut detail, "into", JsValue::Num(into));
                let into_s = num_str(into);
                self.run(
                    "INSERT INTO community_subscriptions (user_id, app, target, created_at) SELECT user_id, app, ?, ? FROM community_subscriptions WHERE app = ? AND target = ? ON CONFLICT DO NOTHING",
                    vec![text(&format!("post:{into_s}")), text(&t), text(APP), text(&format!("post:{}", p.text("id")))],
                )
                .await?;
                self.system_comment(
                    &target,
                    &format!(
                        "A duplicate was merged here: #{} {}.",
                        p.text("id"),
                        p.text("title")
                    ),
                )
                .await?;
                (
                    "merged_into = ?, locked = 1",
                    SqlValue::number(into),
                    format!(
                        "merged as a duplicate of #{into_s} {}",
                        target.text("title")
                    ),
                )
            }
            _ => {
                return Err(http(
                    400,
                    "The action is hide, unhide, lock, unlock, move or merge.",
                ));
            }
        };
        let r = self
            .get(
                &format!(
                    "UPDATE community_posts SET {set}, updated_at = ? WHERE id = ? RETURNING *"
                ),
                vec![arg, text(&t), val(&p, "id")],
            )
            .await?
            .ok_or_else(|| internal("UPDATE returned no row"))?;
        let message = if reason.is_empty() {
            action.clone()
        } else {
            format!("{action}: {reason}")
        };
        self.trail(&p, "community.mod", message, JsValue::Obj(detail))
            .await?;
        if action != "hide" {
            let tail = if reason.is_empty() {
                ".".to_string()
            } else {
                format!(". {reason}")
            };
            self.system_comment(&p, &format!("This post was {msg}{tail}"))
                .await?;
        }
        self.notify(
            vec![p.text("author_id")],
            "moderation",
            &val(&p, "id"),
            &format!("{} was {msg}", p.text("title")),
            Some(self.u.id.as_str()),
        )
        .await?;
        self.live(&p, vec![("moderation", st(&action))]).await;
        self.post_out(&r).await
    }

    async fn mod_comment(&self, cid: f64) -> F<JsValue> {
        self.app_of()?;
        let cm = self
            .get(
                "SELECT * FROM community_comments WHERE id = ?",
                vec![SqlValue::number(cid)],
            )
            .await?
            .ok_or_else(|| http(404, "Reply not found."))?;
        let (p, m) = self.readable(number(&cm, "post_id")).await?;
        if !m {
            return Err(http(403, "Only a moderator does that."));
        }
        let action = self
            .b("action")?
            .and_then(JsValue::as_str)
            .filter(|a| *a == "hide" || *a == "unhide")
            .map(str::to_string);
        let Some(action) = action else {
            return Err(http(400, "The action is hide or unhide."));
        };
        if flag(&cm, "system") {
            return Err(http(400, "A system note stays."));
        }
        let hide = action == "hide";
        let r = self
            .get(
                "UPDATE community_comments SET hidden = ? WHERE id = ? RETURNING *",
                vec![SqlValue::Integer(i64::from(hide)), val(&cm, "id")],
            )
            .await?
            .ok_or_else(|| internal("UPDATE returned no row"))?;
        if hide && n_of(&p, "accepted_id") == JsValue::Num(number(&cm, "id")) {
            self.run(
                "UPDATE community_posts SET accepted_id = NULL WHERE id = ?",
                vec![val(&p, "id")],
            )
            .await?;
        }
        let why = self
            .b("reason")?
            .filter(|r| r.truthy())
            .map_or_else(String::new, |r| {
                format!(": {}", js::slice_utf16(&r.string(), 300))
            });
        let detail = obj(vec![
            ("action", st(&action)),
            ("comment", JsValue::Num(number(&cm, "id"))),
        ]);
        self.trail(
            &p,
            "community.mod",
            format!("{action} reply {}{why}", cm.text("id")),
            detail,
        )
        .await?;
        if cm.truthy("user_id") {
            let how = if hide { "hidden" } else { "shown again" };
            self.notify(
                vec![cm.text("user_id")],
                "moderation",
                &val(&p, "id"),
                &format!("Your reply on {} was {how} by a moderator", p.text("title")),
                Some(self.u.id.as_str()),
            )
            .await?;
        }
        Ok(out_comment(&r, None))
    }

    async fn resolve(&self, rid: f64) -> F<JsValue> {
        self.app_of()?;
        let r = self
            .get(
                "SELECT * FROM community_reports WHERE id = ? AND app = ?",
                vec![SqlValue::number(rid), text(APP)],
            )
            .await?
            .ok_or_else(|| http(404, "Report not found."))?;
        let (p, m) = self.readable(number(&r, "post_id")).await?;
        if !m {
            return Err(http(403, "Only a moderator resolves a report."));
        }
        if r.text("status") == "resolved" {
            return Err(http(409, "This report was already resolved."));
        }
        let note = self
            .b("note")?
            .filter(|n| n.truthy())
            .map(|n| js::slice_utf16(&n.string(), 300));
        self.run(
            "UPDATE community_reports SET status = 'resolved', resolved_by = ?, note = ?, resolved_at = ? WHERE id = ?",
            vec![self.uid(), note.as_deref().map_or(SqlValue::Null, text), text(&self.iso()), val(&r, "id")],
        )
        .await?;
        let tail = note.as_ref().map_or_else(String::new, |n| format!(": {n}"));
        let detail = obj(vec![
            ("action", st("resolve")),
            ("report", JsValue::Num(number(&r, "id"))),
        ]);
        self.trail(
            &p,
            "community.mod",
            format!("resolve report {}{tail}", r.text("id")),
            detail,
        )
        .await?;
        self.notify(
            vec![r.text("user_id")],
            "moderation",
            &val(&p, "id"),
            &format!("Your report on {} was handled{tail}", p.text("title")),
            Some(self.u.id.as_str()),
        )
        .await?;
        Ok(obj(vec![("resolved", JsValue::Bool(true))]))
    }

    async fn audit_rows(&self) -> F<JsValue> {
        if !self.is_staff() {
            return Err(http(
                403,
                "Only the Solvarium team reads the community trail.",
            ));
        }
        self.app_of()?;
        let acc = self.account().await?;
        let n = collab::parse_int(collab::query_of(self.q, "limit").unwrap_or(""))
            .filter(|n| *n != 0.0)
            .unwrap_or(100.0)
            .clamp(1.0, 500.0);
        let rows = self
            .all(
                "SELECT * FROM audit_log WHERE account_id = ? ORDER BY id DESC LIMIT ?",
                vec![SqlValue::number(acc), SqlValue::number(n)],
            )
            .await?;
        let out = rows
            .iter()
            .map(crate::audit::out)
            .collect::<Result<Vec<_>, E>>()
            .map_err(Fail::from)?;
        Ok(obj(vec![("rows", JsValue::Arr(out))]))
    }
}

fn zero() -> JsValue {
    obj(vec![
        ("same", JsValue::Num(0.0)),
        ("helpful", JsValue::Num(0.0)),
    ])
}

fn following(c: &JsValue, mine: &HashSet<String>) -> JsValue {
    let mut c = c.clone();
    if let JsValue::Obj(p) = &mut c {
        let id = p
            .iter()
            .find(|(k, _)| k == "id")
            .map(|(_, v)| v.string())
            .unwrap_or_default();
        jsvalue::set(p, "following", JsValue::Bool(mine.contains(&id)));
    }
    c
}

/// `reproHead(r)`.
fn repro_head(p: &Row) -> F<JsValue> {
    if !p.truthy("repro") {
        return Ok(JsValue::Null);
    }
    let x = jsvalue::parse(&p.text("repro")).map_err(internal)?;
    let pick = |k: &str, or: JsValue| x.get(k).filter(|v| v.truthy()).cloned().unwrap_or(or);
    let activities = match x.get("counts").filter(|c| c.truthy()) {
        Some(c) => c.get("activities").cloned(),
        None => Some(JsValue::Null),
    };
    let mut o = vec![];
    if let Some(a) = activities {
        o.push(("activities".to_string(), a));
    }
    o.push(("profile".into(), pick("profile", JsValue::Null)));
    o.push(("stamp".into(), pick("stamp", st(""))));
    o.push(("resultHash".into(), pick("resultHash", JsValue::Null)));
    Ok(JsValue::Obj(o))
}

/// `outPost(p, reactions, full)`.
fn out_post(p: &Row, reactions: Option<JsValue>, full: bool) -> F<JsValue> {
    let excerpt = js::slice_utf16(&plain(&p.text("body")).map_err(Fail::Internal)?, 220);
    let mut o = vec![
        ("id", JsValue::Num(number(p, "id"))),
        ("app", col(p, "app")),
        ("org", n_of(p, "org_id")),
        ("channel", col(p, "channel")),
        ("type", col(p, "type")),
        ("title", col(p, "title")),
        ("excerpt", st(excerpt)),
    ];
    if full {
        o.push(("body", col(p, "body")));
        let pack = if p.truthy("repro") {
            jsvalue::parse(&p.text("repro")).map_err(internal)?
        } else {
            JsValue::Null
        };
        o.push(("reproPack", pack));
    }
    let attachment = if !p.truthy("attachment") {
        JsValue::Null
    } else {
        let x = jsvalue::parse(&p.text("attachment")).map_err(internal)?;
        if full {
            x
        } else {
            let mut h = vec![];
            for k in ["kind", "name"] {
                if let Some(v) = x.get(k) {
                    h.push((k.to_string(), v.clone()));
                }
            }
            JsValue::Obj(h)
        }
    };
    o.extend([
        ("status", col(p, "status")),
        ("author", col(p, "author")),
        ("authorId", col(p, "author_id")),
        ("company", or_null(p, "company")),
        ("card", or_null(p, "card")),
        ("repro", repro_head(p)?),
        ("listing", or_null(p, "listing")),
        ("attachment", attachment),
        ("replies", JsValue::Num(number(p, "replies"))),
        ("staffReplied", JsValue::Bool(flag(p, "staff_replied"))),
        ("accepted", n_of(p, "accepted_id")),
        ("locked", JsValue::Bool(flag(p, "locked"))),
        ("hidden", JsValue::Bool(flag(p, "hidden"))),
        ("mergedInto", n_of(p, "merged_into")),
        ("reactions", reactions.unwrap_or_else(zero)),
        ("createdAt", col(p, "created_at")),
        ("updatedAt", col(p, "updated_at")),
    ]);
    Ok(obj(o))
}

/// `outComment(c, reactions)`.
fn out_comment(c: &Row, reactions: Option<&JsValue>) -> JsValue {
    let mut re = match reactions {
        Some(JsValue::Obj(p)) => p.clone(),
        _ => vec![],
    };
    let helpful = reactions
        .and_then(|r| r.get("helpful"))
        .filter(|h| h.truthy())
        .cloned()
        .unwrap_or(JsValue::Num(0.0));
    jsvalue::set(&mut re, "helpful", helpful);
    obj(vec![
        ("id", JsValue::Num(number(c, "id"))),
        ("postId", JsValue::Num(number(c, "post_id"))),
        ("parentId", n_of(c, "parent_id")),
        ("author", col(c, "author")),
        ("authorId", or_null(c, "user_id")),
        ("body", col(c, "body")),
        ("system", JsValue::Bool(flag(c, "system"))),
        ("staff", JsValue::Bool(flag(c, "staff"))),
        ("hidden", JsValue::Bool(flag(c, "hidden"))),
        ("reactions", JsValue::Obj(re)),
        ("createdAt", col(c, "created_at")),
    ])
}

/// The community routes; `m` holds the capture groups.
pub(crate) async fn answer(app: &App, port: Port, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let u = ctx
        .user
        .as_ref()
        .ok_or_else(|| internal("signed-in route without a user"))?;
    let b = if matches!(
        port,
        Port::CmMe
            | Port::CmChannels
            | Port::CmPosts
            | Port::CmPost
            | Port::CmSubs
            | Port::CmNotes
            | Port::CmModReports
            | Port::CmAudit
            | Port::CmReleaseNotesSync
            | Port::CmTestIt
    ) {
        JsValue::Obj(vec![])
    } else {
        crate::routes::records::body_of(ctx)?
    };
    let staff = app
        .config
        .admins
        .iter()
        .map(|e| js::trim(e).to_lowercase())
        .filter(|e| !e.is_empty())
        .collect();
    let cx = Cx {
        app,
        u,
        q: &ctx.query,
        b,
        d: data()?,
        staff,
    };
    let id = || js::number_of_str(m.get(1).map_or("", String::as_str));
    let out = match port {
        Port::CmMe => cx.me().await,
        Port::CmChannels => cx.channels().await,
        Port::CmPosts => cx.list().await,
        Port::CmPostAdd => cx.create().await,
        Port::CmPost => cx.get_post(id()).await,
        Port::CmPostEdit => cx.edit(id()).await,
        Port::CmComment => cx.comment(id()).await,
        Port::CmReact => cx.react(id()).await,
        Port::CmAccept => cx.accept(id()).await,
        Port::CmStatus => cx.set_status(id()).await,
        Port::CmSubs => cx.subscriptions().await,
        Port::CmSubscribe => cx.subscribe(true).await,
        Port::CmUnsubscribe => cx.subscribe(false).await,
        Port::CmReport => cx.report().await,
        Port::CmNotes => cx.notifications().await,
        Port::CmNotesRead => cx.read_notifications().await,
        Port::CmModReports => cx.mod_reports().await,
        Port::CmModPost => cx.mod_post(id()).await,
        Port::CmModComment => cx.mod_comment(id()).await,
        Port::CmResolve => cx.resolve(id()).await,
        Port::CmAudit => cx.audit_rows().await,
        Port::CmSync => cx.sync().await,
        Port::CmReleaseNotesSync => cx.release_notes().await,
        Port::CmTestIt => cx.test_it().await,
        Port::CmTestItSet => cx.set_test_it().await,
        other => Err(internal(format!("{other:?} is not a community route"))),
    }?;
    Ok(Reply {
        status: 200,
        body: Some(out.stringify()),
        headers: vec![],
    })
}

fn norm_phase(state: Option<&JsValue>) -> String {
    let raw = state
        .filter(|v| v.truthy())
        .map_or_else(String::new, JsValue::string);
    let trimmed = js::trim(&raw).to_lowercase();
    let mut out = String::with_capacity(trimmed.len());
    let mut sep = false;
    for ch in trimmed.chars() {
        if ch.is_whitespace() || ch == '_' || ch == '-' {
            if !sep {
                out.push(' ');
                sep = true;
            }
        } else {
            out.push(ch);
            sep = false;
        }
    }
    out
}

fn board_phase(state: Option<&JsValue>) -> Option<&'static str> {
    match norm_phase(state).as_str() {
        "open" | "todo" | "to do" | "backlog" | "new" | "planned" | "ready" | "queued" | "next" => {
            Some("planned")
        }
        "doing" | "in progress" | "claimed" | "wip" | "review" | "in review" | "qa" | "blocked"
        | "partial" | "testing" => Some("progress"),
        "done" | "completed" | "complete" | "shipped" | "merged" | "landed" | "released" => {
            Some("done")
        }
        "closed" | "cancelled" | "canceled" | "wontfix" | "won t fix" | "dropped" | "rejected"
        | "duplicate" => Some("closed"),
        _ => None,
    }
}

fn status_for(
    state: Option<&JsValue>,
    entry_status: Option<&str>,
    switch_on: Option<bool>,
) -> Option<&'static str> {
    let phase = board_phase(state);
    if phase == Some("closed") {
        return Some("Closed");
    }
    let shipped = entry_status.is_some_and(|s| s != "soon");
    if shipped && switch_on == Some(false) && phase != Some("planned") {
        return Some("Ready to test");
    }
    if phase == Some("done") {
        return Some(if switch_on == Some(false) {
            "Ready to test"
        } else {
            "Completed"
        });
    }
    if phase == Some("progress") {
        return Some("In progress");
    }
    if phase == Some("planned") {
        return Some("Planned");
    }
    if entry_status == Some("soon") {
        return Some("Planned");
    }
    None
}

fn next_status<'a>(current: &'a str, computed: Option<&'a str>) -> &'a str {
    if current == "Closed" {
        current
    } else {
        computed.unwrap_or(current)
    }
}

fn entry_for<'a>(code: &str, releases: &'a [Release]) -> Option<&'a ReleaseEntry> {
    releases
        .iter()
        .flat_map(|r| r.entries.iter())
        .find(|e| e.id == code)
}

fn esc_html(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            _ => out.push(ch),
        }
    }
    out
}

fn release_note_posts(releases: &[Release]) -> Vec<ReleaseNotePost> {
    releases
        .iter()
        .map(|r| {
            let mut body = String::from("<ul>");
            for e in &r.entries {
                let word = match e.status.as_str() {
                    "new" => "New",
                    "improved" => "Improved",
                    "soon" => "Coming soon",
                    other => other,
                };
                body.push_str("<li><strong>");
                body.push_str(&esc_html(word));
                body.push_str(": ");
                body.push_str(&esc_html(&e.title));
                body.push_str("</strong> (");
                body.push_str(&esc_html(&e.id));
                body.push_str(") ");
                body.push_str(&esc_html(&e.summary));
                if let Some(gap) = &e.gap
                    && !gap.is_empty()
                {
                    body.push_str(" <em>Still open: ");
                    body.push_str(&esc_html(gap));
                    body.push_str("</em>");
                }
                body.push_str("</li>");
            }
            body.push_str("</ul>");
            ReleaseNotePost {
                ref_id: format!("release:{}", r.id),
                title: format!("{} ({})", r.title, r.date),
                body,
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitise_like_node() {
        let s = |h: &str| sanitise(Some(&st(h))).unwrap();
        assert_eq!(
            s("<p>Hi <b>there</b><script>x</script></p>"),
            "<p>Hi <b>there</b></p>"
        );
        assert_eq!(s("<a href=\"javascript:alert(1)\">x</a>"), "<a>x</a>");
        assert_eq!(
            s("<a href='https://x.test/a b'>x"),
            "<a href=\"https://x.test/ab\" rel=\"noopener nofollow\">x</a>"
        );
        assert_eq!(
            s("<A HREF=\"https://x.test/&quot;\">y</a>"),
            "<a href=\"https://x.test/&quot;\" rel=\"noopener nofollow\">y</a>"
        );
        assert_eq!(
            s("a & b &amp; <i>c</em> <!-- no --> 1 < 2"),
            "a &amp; b &amp; <i>c  1 &lt; 2</i>"
        );
        assert_eq!(s("<<b>>x<STYLE>p{}</style >y<style>z"), "&lt;<b>&gt;xy</b>");
        assert_eq!(
            s("&#12345678; &#x1F600; &foo; &a; &#x; <h3 class=x>t</h3><pre>\n</pre>"),
            "&amp;#12345678; &#x1F600; &foo; &amp;a; &amp;#x; <h3>t</h3><pre>\n</pre>"
        );
        assert_eq!(
            s("<scr<script>x</script>ipt>alert</scr<script></script>ipt>"),
            ""
        );
        assert_eq!(s("<br/><br >x</br>"), "<br><br>x");
        assert_eq!(s("<u_x>y"), "&lt;u_x&gt;y");
        assert_eq!(sanitise(None).unwrap(), "");
        assert_eq!(
            plain("<p>a&amp;lt;b &#65;&#x42; &colon;</p>").unwrap(),
            "a<b AB :"
        );
        assert!(plain("&#x110000;").is_err());
    }

    #[test]
    fn hashes_and_checks() {
        // the values repro.js hashOf / packHash give in Node
        let h = |t: &str| hash_text(&canon(&jsvalue::parse(t).unwrap()));
        assert_eq!(h(r#""""#), "ffcaaa85c97bb006");
        assert_eq!(h(r#"{"b":1,"a":[true,null,"x"]}"#), "7e2a283e226077c5");
        assert_eq!(
            pack_hash(&jsvalue::parse(r#"{"b":1,"a":[true,null,"x"],"packHash":"zz"}"#).unwrap()),
            "7e2a283e226077c5"
        );
        assert_eq!(
            h(r#"{"é":" ","b":[1.5,-0,1e21],"A":{}}"#),
            "d704fce98da99966"
        );
        assert!(
            card_ok("PLG-031")
                && card_ok("A")
                && !card_ok("plg")
                && !card_ok("A-")
                && !card_ok("A-1-2-3-4")
        );
        assert!(listing_ok("acme.lookahead") && !listing_ok("acme") && !listing_ok("-a.b"));
        let ok = jsvalue::parse(
            r#"{"format":"solvarium-repro","project":{"horizon":10,"calendars":{"K1":{"week":[1,1,1,1,1,0,0],"day0":0,"horizon":10}},"activities":[{"id":"A1","dur":2,"cal":"K1"},{"id":"A2","dur":1,"preds":[{"id":"A1"}]}]}}"#,
        )
        .unwrap();
        assert_eq!(validate_pack(&ok, "solvarium-repro"), Ok(()));
        let bad = jsvalue::parse(r#"{"format":"solvarium-repro","project":{"horizon":10,"calendars":{"K1":{"week":[1,1,1,1,1,0,0],"day0":0,"horizon":10}},"activities":[{"id":"A1","dur":2,"cal":"K9"}]}}"#).unwrap();
        assert_eq!(validate_pack(&bad, "solvarium-repro"), Err("This is not a valid repro pack: activity A1 uses a calendar the pack does not have.".into()));
    }

    #[test]
    fn status_sync_and_release_notes_match_node() {
        assert_eq!(board_phase(Some(&st("  In_Progress "))), Some("progress"));
        assert_eq!(board_phase(Some(&st("won-t_fix"))), Some("closed"));
        assert_eq!(board_phase(Some(&st("unknown"))), None);
        assert_eq!(board_phase(None), None);
        assert_eq!(
            status_for(Some(&st("closed")), Some("new"), Some(false)),
            Some("Closed")
        );
        assert_eq!(
            status_for(Some(&st("done")), None, Some(false)),
            Some("Ready to test")
        );
        assert_eq!(
            status_for(Some(&st("done")), None, Some(true)),
            Some("Completed")
        );
        assert_eq!(status_for(Some(&st("done")), None, None), Some("Completed"));
        assert_eq!(
            status_for(Some(&st("in progress")), Some("new"), Some(false)),
            Some("Ready to test")
        );
        assert_eq!(
            status_for(Some(&st("planned")), Some("new"), Some(false)),
            Some("Planned")
        );
        assert_eq!(status_for(None, Some("soon"), None), Some("Planned"));
        assert_eq!(status_for(None, Some("new"), None), None);
        assert_eq!(next_status("Closed", Some("Completed")), "Closed");
        assert_eq!(next_status("Planned", None), "Planned");
        assert_eq!(next_status("Planned", Some("Completed")), "Completed");
        let rels = vec![Release {
            id: "r-1".into(),
            date: "2026-12-16".into(),
            title: "Wave & <1>".into(),
            entries: vec![ReleaseEntry {
                id: "F211".into(),
                status: "new".into(),
                title: "A & B".into(),
                summary: "Use \"x\"".into(),
                gap: Some("Pending <y>".into()),
            }],
        }];
        assert_eq!(
            entry_for("F211", &rels).map(|e| e.status.as_str()),
            Some("new")
        );
        assert!(entry_for("NOPE", &rels).is_none());
        let posts = release_note_posts(&rels);
        assert_eq!(posts.len(), 1);
        assert_eq!(posts[0].ref_id, "release:r-1");
        assert_eq!(posts[0].title, "Wave & <1> (2026-12-16)");
        assert_eq!(
            posts[0].body,
            "<ul><li><strong>New: A &amp; B</strong> (F211) Use &quot;x&quot; <em>Still open: Pending &lt;y&gt;</em></li></ul>"
        );
    }
}
