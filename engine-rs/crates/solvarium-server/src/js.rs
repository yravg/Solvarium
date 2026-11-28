//! JavaScript semantics the Node API relies on, so the Rust pipeline answers the same: Node's view of request headers
//! (`req.headers`: latin1 text, duplicates joined or dropped as `IncomingMessage._addHeaderLine` does), `\s` / `String.prototype.trim`,
//! `String(value)` and truthiness of a parsed JSON body, `decodeURIComponent`, UTF-16 lengths, and an object writer that keeps key
//! order like `JSON.stringify` of an object literal (serde_json's `Map` sorts keys; its `preserve_order` feature would unify into the
//! engine crates, so it stays off). Not covered: non-integer numbers outside 1e-6..1e21 print with Rust's digits (same value, JS spelling
//! of the exponent kept), which only feeds the per-e-mail limit key.

use axum::http::HeaderMap;
use serde_json::Value;

/// Headers Node keeps once (the first value wins), from `IncomingMessage._addHeaderLine`.
const KEEP_FIRST: [&str; 18] = [
    "age",
    "authorization",
    "content-length",
    "content-type",
    "etag",
    "expires",
    "from",
    "host",
    "if-modified-since",
    "if-unmodified-since",
    "last-modified",
    "location",
    "max-forwards",
    "proxy-authorization",
    "referer",
    "retry-after",
    "server",
    "user-agent",
];

/// `req.headers[name]` as Node gives it: `None` when absent; the bytes read as latin1; a repeated header joined with `", "`
/// (`cookie`: `"; "`) or, for the headers in Node's keep-first list, only the first value.
pub fn node_header(headers: &HeaderMap, name: &str) -> Option<String> {
    let mut values = headers.get_all(name).iter().map(|v| latin1(v.as_bytes()));
    let first = values.next()?;
    if KEEP_FIRST.contains(&name) {
        return Some(first);
    }
    let sep = if name == "cookie" { "; " } else { ", " };
    Some(values.fold(first, |acc, v| acc + sep + &v))
}

/// Bytes read one char per byte (Node's `latin1` / `binary` decoding of header text).
pub fn latin1(bytes: &[u8]) -> String {
    bytes.iter().map(|&b| char::from(b)).collect()
}

/// JS `\s`: WhiteSpace and LineTerminator (U+FEFF included, U+0085 not, unlike Rust's `char::is_whitespace`).
pub fn is_space(c: char) -> bool {
    matches!(
        c,
        '\u{9}'..='\u{d}'
            | ' '
            | '\u{a0}'
            | '\u{1680}'
            | '\u{2000}'..='\u{200a}'
            | '\u{2028}'
            | '\u{2029}'
            | '\u{202f}'
            | '\u{205f}'
            | '\u{3000}'
            | '\u{feff}'
    )
}

/// `String.prototype.trim`.
pub fn trim(s: &str) -> &str {
    s.trim_matches(is_space)
}

/// `s.length` in JS: UTF-16 code units.
pub fn utf16_len(s: &str) -> usize {
    s.encode_utf16().count()
}

/// `s.slice(0, n)` in JS (UTF-16 code units; a split surrogate pair becomes U+FFFD).
pub fn slice_utf16(s: &str, n: usize) -> String {
    let units: Vec<u16> = s.encode_utf16().take(n).collect();
    String::from_utf16_lossy(&units)
}

/// JS truthiness of a parsed JSON value: `false`, `0`, `""` and `null` are falsy; every array and object is truthy.
pub fn truthy(v: &Value) -> bool {
    match v {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64().is_some_and(|f| f != 0.0 && !f.is_nan()),
        Value::String(s) => !s.is_empty(),
        Value::Array(_) | Value::Object(_) => true,
    }
}

/// `String(value)` of a parsed JSON value: arrays join their items with `,` (`null` items as ``), objects are `[object Object]`.
pub fn string_of(v: &Value) -> String {
    match v {
        Value::Null => "null".to_string(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => n.as_f64().map_or_else(String::new, number),
        Value::String(s) => s.clone(),
        Value::Array(items) => items
            .iter()
            .map(|i| {
                if i.is_null() {
                    String::new()
                } else {
                    string_of(i)
                }
            })
            .collect::<Vec<_>>()
            .join(","),
        Value::Object(_) => "[object Object]".to_string(),
    }
}

/// `String(n)` for a finite double: integers below 1e21 without a fraction, exponents spelled `1e+21` / `1e-7`.
fn number(f: f64) -> String {
    if f == 0.0 {
        return "0".to_string();
    }
    let a = f.abs();
    if (1e-6..1e21).contains(&a) {
        return format!("{f}");
    }
    let e = format!("{f:e}");
    match e.split_once('e') {
        Some((m, x)) if !x.starts_with('-') => format!("{m}e+{x}"),
        _ => e,
    }
}

/// `String(v)` of an argument that may be `undefined` (`None`).
pub fn string_opt(v: Option<&Value>) -> String {
    v.map_or_else(|| "undefined".to_string(), string_of)
}

/// `String(v || '')`.
pub fn string_or_empty(v: Option<&Value>) -> String {
    v.filter(|x| truthy(x)).map(string_of).unwrap_or_default()
}

/// `String(n)` of a number, NaN and the infinities included.
pub fn number_string(f: f64) -> String {
    if f.is_nan() {
        "NaN".into()
    } else if f.is_infinite() {
        if f > 0.0 {
            "Infinity".into()
        } else {
            "-Infinity".into()
        }
    } else {
        number(f)
    }
}

/// `Number(v)` of a JSON value (`None` = `undefined`).
pub fn number_of(v: Option<&Value>) -> f64 {
    match v {
        None => f64::NAN,
        Some(Value::Null) => 0.0,
        Some(Value::Bool(b)) => f64::from(u8::from(*b)),
        Some(Value::Number(n)) => n.as_f64().unwrap_or(f64::NAN),
        Some(Value::String(s)) => number_of_str(s),
        Some(a @ Value::Array(_)) => number_of_str(&string_of(a)),
        Some(Value::Object(_)) => f64::NAN,
    }
}

/// `Number(s)` of a string: trimmed, empty is 0, `0x` / `0o` / `0b` integers, `Infinity`, else a decimal literal; NaN otherwise.
pub fn number_of_str(s: &str) -> f64 {
    let t = trim(s);
    if t.is_empty() {
        return 0.0;
    }
    let radix = |p: &str, r: u32| {
        t.get(2..)
            .filter(|d| {
                t.len() > 2
                    && t.get(..2).is_some_and(|x| x.eq_ignore_ascii_case(p))
                    && d.chars().all(|c| c.is_digit(r))
            })
            .map(|d| {
                d.chars().fold(0f64, |acc, c| {
                    acc * f64::from(r) + f64::from(c.to_digit(r).unwrap_or(0))
                })
            })
    };
    if let Some(v) = radix("0x", 16)
        .or_else(|| radix("0o", 8))
        .or_else(|| radix("0b", 2))
    {
        return v;
    }
    match t {
        "Infinity" | "+Infinity" => return f64::INFINITY,
        "-Infinity" => return f64::NEG_INFINITY,
        _ => {}
    }
    let body = t.strip_prefix(['+', '-']).unwrap_or(t);
    let (mantissa, exp) = match body.find(['e', 'E']) {
        Some(i) => (&body[..i], Some(&body[i + 1..])),
        None => (body, None),
    };
    let digits_ok = |d: &str| d.bytes().all(|b| b.is_ascii_digit());
    let m_ok = match mantissa.split_once('.') {
        Some((a, b)) => digits_ok(a) && digits_ok(b) && !(a.is_empty() && b.is_empty()),
        None => !mantissa.is_empty() && digits_ok(mantissa),
    };
    let e_ok = exp.is_none_or(|e| {
        let d = e.strip_prefix(['+', '-']).unwrap_or(e);
        !d.is_empty() && digits_ok(d)
    });
    if m_ok && e_ok {
        t.parse::<f64>().unwrap_or(f64::NAN)
    } else {
        f64::NAN
    }
}

/// The `URIError` of `decodeURIComponent`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct UriError;

impl std::fmt::Display for UriError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("URIError: URI malformed")
    }
}

impl std::error::Error for UriError {}

/// `decodeURIComponent(s)`; [`UriError`] where JS throws (a `%` without two hex digits, a broken or overlong UTF-8 sequence,
/// an encoded surrogate).
pub fn decode_uri_component(s: &str) -> Result<String, UriError> {
    let chars: Vec<char> = s.chars().collect();
    let hex = |k: usize| -> Result<u8, UriError> {
        let pair: String = chars.get(k..k + 2).ok_or(UriError)?.iter().collect();
        u8::from_str_radix(&pair, 16).map_err(|_| UriError)
    };
    let mut out = String::new();
    let mut k = 0;
    while let Some(&c) = chars.get(k) {
        if c != '%' {
            out.push(c);
            k += 1;
            continue;
        }
        let b = hex(k + 1)?;
        k += 3;
        if b & 0x80 == 0 {
            out.push(char::from(b));
            continue;
        }
        let n = b.leading_ones() as usize;
        if !(2..=4).contains(&n) {
            return Err(UriError);
        }
        let mut octets = vec![b];
        for _ in 1..n {
            if chars.get(k) != Some(&'%') {
                return Err(UriError);
            }
            let c2 = hex(k + 1)?;
            if c2 & 0xc0 != 0x80 {
                return Err(UriError);
            }
            octets.push(c2);
            k += 3;
        }
        out.push_str(std::str::from_utf8(&octets).map_err(|_| UriError)?);
    }
    Ok(out)
}

/// `JSON.stringify(n)` of a number: integers without a fraction, non-finite as `null`.
pub fn number_json(f: f64) -> String {
    if f.is_finite() {
        number(f)
    } else {
        "null".to_string()
    }
}

/// A JSON object text with its keys in the order given, as `JSON.stringify({ ... })` writes an object literal; a repeated key keeps its
/// first position and takes the last value (`{ error, ...extra }` where `extra` also carries `error`).
pub fn object(pairs: Vec<(String, Value)>) -> String {
    object_raw(pairs.into_iter().map(|(k, v)| (k, v.to_string())).collect())
}

/// [`object`] with values that are JSON text already (nested objects and arrays built in order).
pub fn object_raw(pairs: Vec<(String, String)>) -> String {
    let mut keys: Vec<String> = Vec::new();
    let mut vals: Vec<String> = Vec::new();
    for (k, v) in pairs {
        match keys.iter().position(|x| *x == k) {
            Some(i) => {
                if let Some(slot) = vals.get_mut(i) {
                    *slot = v;
                }
            }
            None => {
                keys.push(k);
                vals.push(v);
            }
        }
    }
    let body: Vec<String> = keys
        .iter()
        .zip(&vals)
        .map(|(k, v)| format!("{}:{v}", Value::String(k.clone())))
        .collect();
    format!("{{{}}}", body.join(","))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn decode_uri_component_matches_js() {
        assert_eq!(decode_uri_component("a%20b%2F").as_deref(), Ok("a b/"));
        assert_eq!(decode_uri_component("%C3%A9").as_deref(), Ok("é"));
        assert_eq!(decode_uri_component("%F0%9F%98%80").as_deref(), Ok("😀"));
        for bad in [
            "%",
            "%4",
            "%zz",
            "%C3",
            "%C3%41",
            "%80",
            "%ED%A0%80",
            "%C0%AF",
            "%F8%80%80%80",
        ] {
            assert_eq!(decode_uri_component(bad), Err(UriError), "{bad}");
        }
    }

    #[test]
    fn string_and_truthiness_match_js() {
        assert_eq!(string_of(&json!(5)), "5");
        assert_eq!(string_of(&json!(1.5)), "1.5");
        assert_eq!(string_of(&json!(1e21)), "1e+21");
        assert_eq!(string_of(&json!(1e-7)), "1e-7");
        assert_eq!(string_of(&json!([1, null, [2, 3]])), "1,,2,3");
        assert_eq!(string_of(&json!({"a": 1})), "[object Object]");
        assert!(
            !truthy(&json!(0))
                && !truthy(&json!(""))
                && !truthy(&json!(false))
                && !truthy(&json!(null))
        );
        assert!(truthy(&json!([])) && truthy(&json!({})) && truthy(&json!("0")));
    }

    #[test]
    fn number_of_str_matches_js() {
        for (s, n) in [
            ("12", 12.0),
            (" 7 ", 7.0),
            ("", 0.0),
            ("0x1F", 31.0),
            ("1e3", 1000.0),
            (".5", 0.5),
            ("5.", 5.0),
            ("-3", -3.0),
        ] {
            assert_eq!(number_of_str(s), n, "{s}");
        }
        for s in ["abc", "1-2", "inf", "nan", "0x", "1e", ".", "1_0", "--1"] {
            assert!(number_of_str(s).is_nan(), "{s}");
        }
        assert_eq!(number_of_str("-Infinity"), f64::NEG_INFINITY);
    }

    #[test]
    fn trim_and_lengths_match_js() {
        assert_eq!(trim("\u{feff}\u{a0} x \u{2028}"), "x");
        assert_eq!(trim("\u{85}x"), "\u{85}x");
        assert_eq!(utf16_len("a😀"), 3);
        assert_eq!(slice_utf16("abcdefgh", 7), "abcdefg");
    }

    #[test]
    fn object_keeps_insertion_order_and_first_position() {
        let o = object(vec![
            ("error".into(), json!("a")),
            ("detail".into(), json!(1)),
            ("error".into(), json!("b")),
        ]);
        assert_eq!(o, r#"{"error":"b","detail":1}"#);
    }

    #[test]
    fn headers_join_like_node() {
        let mut h = HeaderMap::new();
        h.append("cookie", "a=1".parse().unwrap());
        h.append("cookie", "b=2".parse().unwrap());
        h.append("host", "one".parse().unwrap());
        h.append("host", "two".parse().unwrap());
        h.append("x-forwarded-for", "1.1.1.1".parse().unwrap());
        h.append("x-forwarded-for", "2.2.2.2".parse().unwrap());
        assert_eq!(node_header(&h, "cookie").as_deref(), Some("a=1; b=2"));
        assert_eq!(node_header(&h, "host").as_deref(), Some("one"));
        assert_eq!(
            node_header(&h, "x-forwarded-for").as_deref(),
            Some("1.1.1.1, 2.2.2.2")
        );
        assert_eq!(node_header(&h, "origin"), None);
    }
}
