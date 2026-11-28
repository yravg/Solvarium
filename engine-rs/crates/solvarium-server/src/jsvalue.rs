//! The one order-keeping JSON value of the Rust API: `JSON.parse` / `JSON.stringify` (also `JSON.stringify(v, null, 2)`) as V8
//! does them, for every route that reads a body or a stored text and writes it back (records, folders, audit, account export,
//! usage, ops, licence, release feed). serde_json's `Map` sorts keys and its `preserve_order` feature stays off for the whole
//! workspace, so these go through [`JsValue`] instead. Object key order: array-index keys (`"0"` to `"4294967294"`) ascending
//! first, then the other keys in insertion order; a repeated key keeps its first position and takes the last value. Also
//! `String(v)` ([`to_js_string`], [`JsValue::string`]), `Number(v)`, truthiness, property reads, object spread, the node:sqlite
//! row shape, and `Date.parse` / `toISOString` for the ECMAScript date-time format ([`date_parse`], [`to_iso`]).
//! Known differences: a lone surrogate escape (`"\ud800"`) reads as U+FFFD (Node keeps it); nesting deeper than [`MAX_DEPTH`]
//! is refused (Node reads it); `Date.parse` reads only the ECMAScript format (Node's legacy forms such as `2026/01/01` give NaN
//! here) and a date-time without an offset as UTC (Node reads it in the server's time zone: equal under TZ=UTC, as on the VPS
//! and CI).

use crate::db::{Row, SqlValue};
use crate::js;
use serde_json::Value;
use std::fmt;

/// Deeper nesting is refused (the tokio worker stack is small; Node's parser has no such limit).
pub const MAX_DEPTH: usize = 512;

/// A parsed JSON value with JS property order.
#[derive(Debug, Clone, PartialEq)]
pub enum JsValue {
    /// `null`
    Null,
    /// `true` / `false`
    Bool(bool),
    /// a number (`1e400` reads as Infinity, as in JS)
    Num(f64),
    /// a string
    Str(String),
    /// an array
    Arr(Vec<JsValue>),
    /// an object, in JS property order
    Obj(Vec<(String, JsValue)>),
}

/// `JSON.parse` refused the text.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParseError(pub String);

impl fmt::Display for ParseError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "SyntaxError: {}", self.0)
    }
}

impl std::error::Error for ParseError {}

/// A canonical array index (`"0"`, `"17"`; below 2^32 - 1): such keys come first in JS property order.
fn index_key(k: &str) -> Option<u32> {
    let b = k.as_bytes();
    if b.is_empty() || (b.len() > 1 && b[0] == b'0') || !b.iter().all(u8::is_ascii_digit) {
        return None;
    }
    k.parse::<u32>().ok().filter(|n| *n != u32::MAX)
}

/// `o[k] = v` on an object kept in JS property order.
pub fn set(o: &mut Vec<(String, JsValue)>, k: &str, v: JsValue) {
    if let Some(slot) = o.iter_mut().find(|(n, _)| n == k) {
        slot.1 = v;
        return;
    }
    let at = match index_key(k) {
        Some(n) => o
            .iter()
            .position(|(x, _)| index_key(x).is_none_or(|m| m > n))
            .unwrap_or(o.len()),
        None => o.len(),
    };
    o.insert(at, (k.to_string(), v));
}

impl JsValue {
    /// `o[k] = v` on an object ([`set`] with an owned key).
    pub fn set(pairs: &mut Vec<(String, JsValue)>, k: String, v: JsValue) {
        set(pairs, &k, v);
    }

    /// `o[k]` (`None` = undefined; anything but an object has no own keys here).
    pub fn get(&self, k: &str) -> Option<&JsValue> {
        match self {
            JsValue::Obj(p) => p.iter().find(|(n, _)| n == k).map(|(_, v)| v),
            _ => None,
        }
    }

    /// The same value as serde_json (object order lost: only for `String(v)`, truthiness and type tests).
    pub fn value(&self) -> Value {
        match self {
            JsValue::Null => Value::Null,
            JsValue::Bool(b) => Value::Bool(*b),
            JsValue::Num(n) => serde_json::Number::from_f64(*n).map_or(Value::Null, Value::Number),
            JsValue::Str(s) => Value::String(s.clone()),
            JsValue::Arr(a) => Value::Array(a.iter().map(JsValue::value).collect()),
            JsValue::Obj(p) => {
                Value::Object(p.iter().map(|(k, v)| (k.clone(), v.value())).collect())
            }
        }
    }

    /// A row as node:sqlite gives it: columns in SELECT order, integers and reals as numbers, a blob as a Uint8Array.
    pub fn row(r: &Row) -> JsValue {
        JsValue::Obj(
            r.columns
                .iter()
                .zip(&r.values)
                .map(|(c, v)| (c.clone(), JsValue::sql(v)))
                .collect(),
        )
    }

    /// One SQL value as JS sees it.
    pub fn sql(v: &SqlValue) -> JsValue {
        match v {
            SqlValue::Null => JsValue::Null,
            SqlValue::Integer(i) => JsValue::Num(*i as f64),
            SqlValue::Real(f) => JsValue::Num(*f),
            SqlValue::Text(s) => JsValue::Str(s.clone()),
            SqlValue::Blob(b) => JsValue::Obj(
                b.iter()
                    .enumerate()
                    .map(|(i, x)| (i.to_string(), JsValue::Num(f64::from(*x))))
                    .collect(),
            ),
        }
    }

    /// `JSON.stringify(v)`.
    pub fn stringify(&self) -> String {
        let mut out = String::new();
        self.write(&mut out, None, 0);
        out
    }

    /// `JSON.stringify(v, null, 2)`.
    pub fn pretty(&self) -> String {
        let mut out = String::new();
        self.write(&mut out, Some(2), 0);
        out
    }

    fn write(&self, out: &mut String, indent: Option<usize>, depth: usize) {
        let nl = |out: &mut String, d: usize| {
            if let Some(n) = indent {
                out.push('\n');
                out.push_str(&" ".repeat(n * d));
            }
        };
        match self {
            JsValue::Null => out.push_str("null"),
            JsValue::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
            JsValue::Num(n) => out.push_str(&js::number_json(*n)),
            JsValue::Str(s) => out.push_str(&Value::String(s.clone()).to_string()),
            JsValue::Arr(a) if a.is_empty() => out.push_str("[]"),
            JsValue::Arr(a) => {
                out.push('[');
                for (i, v) in a.iter().enumerate() {
                    if i > 0 {
                        out.push(',');
                    }
                    nl(out, depth + 1);
                    v.write(out, indent, depth + 1);
                }
                nl(out, depth);
                out.push(']');
            }
            JsValue::Obj(p) if p.is_empty() => out.push_str("{}"),
            JsValue::Obj(p) => {
                out.push('{');
                for (i, (k, v)) in ordered(p).into_iter().enumerate() {
                    if i > 0 {
                        out.push(',');
                    }
                    nl(out, depth + 1);
                    out.push_str(&Value::String(k.clone()).to_string());
                    out.push(':');
                    if indent.is_some() {
                        out.push(' ');
                    }
                    v.write(out, indent, depth + 1);
                }
                nl(out, depth);
                out.push('}');
            }
        }
    }

    /// JS truthiness.
    pub fn truthy(&self) -> bool {
        match self {
            JsValue::Null => false,
            JsValue::Bool(b) => *b,
            JsValue::Num(n) => *n != 0.0 && !n.is_nan(),
            JsValue::Str(s) => !s.is_empty(),
            JsValue::Arr(_) | JsValue::Obj(_) => true,
        }
    }
    /// `typeof v === 'object'` for a non-null value (arrays included).
    pub fn is_object(&self) -> bool {
        matches!(self, JsValue::Arr(_) | JsValue::Obj(_))
    }
    /// The string, when the value is one.
    pub fn as_str(&self) -> Option<&str> {
        match self {
            JsValue::Str(s) => Some(s),
            _ => None,
        }
    }
    /// `v[k]` where `v` may be `null`: a TypeError there, as JS throws.
    pub fn prop(&self, k: &str) -> Result<Option<&JsValue>, String> {
        match self {
            JsValue::Null => Err(format!(
                "TypeError: Cannot read properties of null (reading '{k}')"
            )),
            other => Ok(other.get(k)),
        }
    }
    /// The array items, when it is one (`Array.isArray`).
    pub fn as_arr(&self) -> Option<&Vec<JsValue>> {
        match self {
            JsValue::Arr(a) => Some(a),
            _ => None,
        }
    }
    /// `v === s` for a string `s`.
    pub fn is_str(&self, s: &str) -> bool {
        matches!(self, JsValue::Str(x) if x == s)
    }
    /// `String(v)` ([`to_js_string`] of a defined value).
    pub fn string(&self) -> String {
        to_js_string(Some(self))
    }
    /// `Number(v)`.
    pub fn number(&self) -> f64 {
        match self {
            JsValue::Null => 0.0,
            JsValue::Bool(b) => f64::from(u8::from(*b)),
            JsValue::Num(f) => *f,
            JsValue::Str(s) => js::number_of_str(s),
            JsValue::Arr(_) => js::number_of_str(&self.string()),
            JsValue::Obj(_) => f64::NAN,
        }
    }
    /// `JSON.stringify(({ ...keys, ...rest }) => rest)` with `keys` left out: the object spread of any value (a string spreads
    /// its UTF-16 units under index keys, an array its items, a number or boolean nothing).
    pub fn rest_text(&self, keys: &[&str]) -> String {
        let without = |o: &[(String, JsValue)]| {
            JsValue::Obj(
                o.iter()
                    .filter(|(k, _)| !keys.contains(&k.as_str()))
                    .cloned()
                    .collect(),
            )
            .stringify()
        };
        match self {
            JsValue::Obj(o) => without(o),
            JsValue::Arr(a) => {
                let o: Vec<(String, JsValue)> = a
                    .iter()
                    .enumerate()
                    .map(|(i, x)| (i.to_string(), x.clone()))
                    .collect();
                without(&o)
            }
            JsValue::Str(s) => {
                let parts: Vec<String> = s
                    .encode_utf16()
                    .enumerate()
                    .filter(|(i, _)| !keys.contains(&i.to_string().as_str()))
                    .map(|(i, u)| {
                        let v = if (0xD800..=0xDFFF).contains(&u) {
                            format!("\"\\u{u:04x}\"")
                        } else {
                            Value::String(String::from_utf16_lossy(&[u])).to_string()
                        };
                        format!("\"{i}\":{v}")
                    })
                    .collect();
                format!("{{{}}}", parts.join(","))
            }
            _ => "{}".into(),
        }
    }
}

/// An object's keys in JS order (array indices first, ascending), whatever order the vector holds them in.
fn ordered(p: &[(String, JsValue)]) -> Vec<&(String, JsValue)> {
    let mut idx: Vec<(u32, &(String, JsValue))> = p
        .iter()
        .filter_map(|e| index_key(&e.0).map(|n| (n, e)))
        .collect();
    idx.sort_by_key(|(n, _)| *n);
    idx.into_iter()
        .map(|(_, e)| e)
        .chain(p.iter().filter(|e| index_key(&e.0).is_none()))
        .collect()
}

/// `String(v)`; `None` is `undefined`.
pub fn to_js_string(v: Option<&JsValue>) -> String {
    match v {
        None => "undefined".to_string(),
        Some(JsValue::Null) => "null".to_string(),
        Some(JsValue::Bool(b)) => b.to_string(),
        Some(JsValue::Num(n)) if n.is_nan() => "NaN".to_string(),
        Some(JsValue::Num(n)) if n.is_infinite() => {
            if *n > 0.0 { "Infinity" } else { "-Infinity" }.to_string()
        }
        Some(JsValue::Num(n)) => js::number_json(*n),
        Some(JsValue::Str(s)) => s.clone(),
        Some(JsValue::Arr(items)) => items
            .iter()
            .map(|i| match i {
                JsValue::Null => String::new(),
                x => to_js_string(Some(x)),
            })
            .collect::<Vec<_>>()
            .join(","),
        Some(JsValue::Obj(_)) => "[object Object]".to_string(),
    }
}

/// `JSON.stringify(v)` without spaces.
pub fn stringify(v: &JsValue) -> String {
    v.stringify()
}

/// `JSON.parse(text)`.
pub fn parse(text: &str) -> Result<JsValue, ParseError> {
    let mut p = Parser {
        s: text.as_bytes(),
        i: 0,
    };
    p.ws();
    let v = p.value(0)?;
    p.ws();
    if p.i != p.s.len() {
        return Err(p.err("Unexpected non-whitespace character after JSON"));
    }
    Ok(v)
}

struct Parser<'a> {
    s: &'a [u8],
    i: usize,
}

impl Parser<'_> {
    fn err(&self, what: &str) -> ParseError {
        ParseError(format!("{what} at position {}", self.i))
    }
    fn peek(&self) -> Option<u8> {
        self.s.get(self.i).copied()
    }
    fn ws(&mut self) {
        while matches!(self.peek(), Some(b' ' | b'\t' | b'\n' | b'\r')) {
            self.i += 1;
        }
    }
    fn lit(&mut self, word: &[u8], v: JsValue) -> Result<JsValue, ParseError> {
        if self.s.get(self.i..self.i + word.len()) == Some(word) {
            self.i += word.len();
            Ok(v)
        } else {
            Err(self.err("Unexpected token"))
        }
    }
    fn value(&mut self, depth: usize) -> Result<JsValue, ParseError> {
        if depth > MAX_DEPTH {
            return Err(self.err("JSON nested too deeply"));
        }
        match self.peek() {
            Some(b'n') => self.lit(b"null", JsValue::Null),
            Some(b't') => self.lit(b"true", JsValue::Bool(true)),
            Some(b'f') => self.lit(b"false", JsValue::Bool(false)),
            Some(b'"') => self.string().map(JsValue::Str),
            Some(b'[') => {
                self.i += 1;
                let mut items = Vec::new();
                self.ws();
                if self.peek() == Some(b']') {
                    self.i += 1;
                    return Ok(JsValue::Arr(items));
                }
                loop {
                    self.ws();
                    items.push(self.value(depth + 1)?);
                    self.ws();
                    match self.peek() {
                        Some(b',') => self.i += 1,
                        Some(b']') => {
                            self.i += 1;
                            return Ok(JsValue::Arr(items));
                        }
                        _ => return Err(self.err("Expected ',' or ']'")),
                    }
                }
            }
            Some(b'{') => {
                self.i += 1;
                let mut o = Vec::new();
                self.ws();
                if self.peek() == Some(b'}') {
                    self.i += 1;
                    return Ok(JsValue::Obj(o));
                }
                loop {
                    self.ws();
                    if self.peek() != Some(b'"') {
                        return Err(self.err("Expected property name"));
                    }
                    let k = self.string()?;
                    self.ws();
                    if self.peek() != Some(b':') {
                        return Err(self.err("Expected ':'"));
                    }
                    self.i += 1;
                    self.ws();
                    let v = self.value(depth + 1)?;
                    set(&mut o, &k, v);
                    self.ws();
                    match self.peek() {
                        Some(b',') => self.i += 1,
                        Some(b'}') => {
                            self.i += 1;
                            return Ok(JsValue::Obj(o));
                        }
                        _ => return Err(self.err("Expected ',' or '}'")),
                    }
                }
            }
            Some(b'-' | b'0'..=b'9') => self.number(),
            _ => Err(self.err("Unexpected token")),
        }
    }
    fn digits(&mut self) -> usize {
        let start = self.i;
        while matches!(self.peek(), Some(b'0'..=b'9')) {
            self.i += 1;
        }
        self.i - start
    }
    fn number(&mut self) -> Result<JsValue, ParseError> {
        let start = self.i;
        if self.peek() == Some(b'-') {
            self.i += 1;
        }
        match self.peek() {
            Some(b'0') => self.i += 1,
            Some(b'1'..=b'9') => {
                self.digits();
            }
            _ => return Err(self.err("No number after minus sign")),
        }
        if self.peek() == Some(b'.') {
            self.i += 1;
            if self.digits() == 0 {
                return Err(self.err("Unterminated fractional number"));
            }
        }
        if matches!(self.peek(), Some(b'e' | b'E')) {
            self.i += 1;
            if matches!(self.peek(), Some(b'+' | b'-')) {
                self.i += 1;
            }
            if self.digits() == 0 {
                return Err(self.err("Exponent part is missing a number"));
            }
        }
        let t = std::str::from_utf8(&self.s[start..self.i]).map_err(|_| self.err("bad number"))?;
        t.parse::<f64>()
            .map(JsValue::Num)
            .map_err(|_| self.err("bad number"))
    }
    fn hex4(&mut self) -> Result<u32, ParseError> {
        let h = self
            .s
            .get(self.i..self.i + 4)
            .and_then(|b| std::str::from_utf8(b).ok())
            .filter(|t| t.bytes().all(|c| c.is_ascii_hexdigit()))
            .and_then(|t| u32::from_str_radix(t, 16).ok())
            .ok_or_else(|| self.err("Bad Unicode escape"))?;
        self.i += 4;
        Ok(h)
    }
    fn string(&mut self) -> Result<String, ParseError> {
        self.i += 1;
        let mut out = String::new();
        loop {
            let start = self.i;
            while matches!(self.peek(), Some(c) if c != b'"' && c != b'\\' && c >= 0x20) {
                self.i += 1;
            }
            out.push_str(
                std::str::from_utf8(&self.s[start..self.i]).map_err(|_| self.err("bad text"))?,
            );
            match self.peek() {
                Some(b'"') => {
                    self.i += 1;
                    return Ok(out);
                }
                Some(b'\\') => {
                    self.i += 1;
                    let c = self.peek().ok_or_else(|| self.err("Unterminated string"))?;
                    self.i += 1;
                    match c {
                        b'"' => out.push('"'),
                        b'\\' => out.push('\\'),
                        b'/' => out.push('/'),
                        b'b' => out.push('\u{8}'),
                        b'f' => out.push('\u{c}'),
                        b'n' => out.push('\n'),
                        b'r' => out.push('\r'),
                        b't' => out.push('\t'),
                        b'u' => {
                            let hi = self.hex4()?;
                            let cp = if (0xD800..0xDC00).contains(&hi)
                                && self.s.get(self.i..self.i + 2) == Some(b"\\u")
                            {
                                let save = self.i;
                                self.i += 2;
                                let lo = self.hex4()?;
                                if (0xDC00..0xE000).contains(&lo) {
                                    0x10000 + ((hi - 0xD800) << 10) + (lo - 0xDC00)
                                } else {
                                    self.i = save;
                                    hi
                                }
                            } else {
                                hi
                            };
                            out.push(char::from_u32(cp).unwrap_or('\u{FFFD}'));
                        }
                        _ => return Err(self.err("Bad escaped character")),
                    }
                }
                _ => return Err(self.err("Unterminated string")),
            }
        }
    }
}

const MAX_TIME: f64 = 8.64e15;

fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y.rem_euclid(400);
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// `Date.parse(s)` for the ECMAScript date-time format (`YYYY`, `YYYY-MM`, `YYYY-MM-DD`, `±YYYYYY…`, then `THH:mm`, `:ss`, `.sss…`,
/// `Z` / `±HH:mm`); NaN otherwise. A day past the month's end rolls over, as in V8 (`2026-02-30` is 2 March).
pub fn date_parse(s: &str) -> f64 {
    iso_ms(s.as_bytes()).unwrap_or(f64::NAN)
}

fn iso_ms(b: &[u8]) -> Option<f64> {
    let mut i = 0;
    let num = |i: &mut usize, n: usize| -> Option<i64> {
        let t = b.get(*i..*i + n)?;
        if !t.iter().all(u8::is_ascii_digit) {
            return None;
        }
        *i += n;
        std::str::from_utf8(t).ok()?.parse().ok()
    };
    let year = match b.first()? {
        c @ (b'+' | b'-') => {
            i = 1;
            let y = num(&mut i, 6)?;
            if *c == b'-' {
                if y == 0 {
                    return None;
                }
                -y
            } else {
                y
            }
        }
        _ => num(&mut i, 4)?,
    };
    let (mut month, mut day) = (1, 1);
    if b.get(i) == Some(&b'-') {
        i += 1;
        month = num(&mut i, 2)?;
        if b.get(i) == Some(&b'-') {
            i += 1;
            day = num(&mut i, 2)?;
        }
    }
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }
    let (mut h, mut mi, mut sec, mut ms, mut offset) = (0, 0, 0, 0, 0);
    if b.get(i) == Some(&b'T') {
        i += 1;
        h = num(&mut i, 2)?;
        if b.get(i) != Some(&b':') {
            return None;
        }
        i += 1;
        mi = num(&mut i, 2)?;
        if b.get(i) == Some(&b':') {
            i += 1;
            sec = num(&mut i, 2)?;
            if b.get(i) == Some(&b'.') {
                i += 1;
                let start = i;
                while b.get(i).is_some_and(u8::is_ascii_digit) {
                    i += 1;
                }
                let frac = b.get(start..i)?;
                if frac.is_empty() {
                    return None;
                }
                let mut three = [b'0'; 3];
                for (slot, d) in three.iter_mut().zip(frac) {
                    *slot = *d;
                }
                ms = std::str::from_utf8(&three).ok()?.parse().ok()?;
            }
        }
        match b.get(i) {
            Some(b'Z') => i += 1,
            Some(c @ (b'+' | b'-')) => {
                let sign = if *c == b'-' { -1 } else { 1 };
                i += 1;
                let oh = num(&mut i, 2)?;
                if b.get(i) != Some(&b':') {
                    return None;
                }
                i += 1;
                let om = num(&mut i, 2)?;
                if oh > 23 || om > 59 {
                    return None;
                }
                offset = sign * (oh * 60 + om);
            }
            _ => {}
        }
        if mi > 59 || sec > 59 || h > 24 || (h == 24 && (mi, sec, ms) != (0, 0, 0)) {
            return None;
        }
    }
    if i != b.len() {
        return None;
    }
    let days = days_from_civil(year, month, 1) + day - 1;
    let t = (days * 86_400_000 + ((h * 60 + mi - offset) * 60 + sec) * 1000 + ms) as f64;
    (t.abs() <= MAX_TIME).then_some(t)
}

/// `new Date(t).toISOString()` for a time Date.parse gave (`±YYYYYY` outside years 0 to 9999).
pub fn to_iso(t: f64) -> String {
    let iso = crate::migrate::iso_from_ms(t as i64);
    let (neg, body) = match iso.strip_prefix('-') {
        Some(b) => (true, b),
        None => (false, iso.as_str()),
    };
    let (y, rest) = body.split_once('-').unwrap_or((body, ""));
    let year: i64 = y.parse().unwrap_or(0);
    if !neg && year <= 9999 {
        return iso;
    }
    format!("{}{year:06}-{rest}", if neg { '-' } else { '+' })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_js_property_order() {
        let v = parse(
            r#"{"b":1,"a":[1.0,2e0,-0,1e400],"2":"x","10":true,"1":null,"b":3,"s":"é\n😀\u001f"}"#,
        )
        .unwrap();
        assert_eq!(
            stringify(&v),
            r#"{"1":null,"2":"x","10":true,"b":3,"a":[1,2,0,null],"s":"é\n😀\u001f"}"#
        );
        for bad in [
            "",
            "01",
            "[1,]",
            "{\"a\":1,}",
            "1.",
            "\u{feff}1",
            "\"\t\"",
            "nul",
            "[1] x",
        ] {
            assert!(parse(bad).is_err(), "{bad}");
        }
        assert_eq!(
            to_js_string(parse("[1,null,[2,3],\"a\"]").ok().as_ref()),
            "1,,2,3,a"
        );
        assert_eq!(to_js_string(None), "undefined");
    }

    #[test]
    fn date_parse_like_v8() {
        for (s, t) in [
            ("2026-02-30", 1_772_409_600_000.0),
            ("2026", 1_767_225_600_000.0),
            ("2026-01", 1_767_225_600_000.0),
            ("2026-01-01T24:00Z", 1_767_312_000_000.0),
            ("2026-01-01T10:00:00.1234Z", 1_767_261_600_123.0),
            ("2026-01-01T10:00+07:00", 1_767_236_400_000.0),
            ("+002026-01-01", 1_767_225_600_000.0),
            ("+275760-09-13T00:00:00.000Z", 8.64e15),
            ("-271821-04-20T00:00Z", -8.64e15),
        ] {
            assert_eq!(date_parse(s), t, "{s}");
        }
        for s in [
            "2026-13-01",
            "2026-01-00",
            "2026-01-32",
            "2026-01-01T24:00:01Z",
            "2026-01-01T10:00:00.Z",
            "2026-01-01T10Z",
            "2026-01-01T10:60Z",
            "2026-01-01T23:59:60Z",
            "+275760-09-13T00:00:00.001Z",
            "20260101",
        ] {
            assert!(date_parse(s).is_nan(), "{s}");
        }
        assert_eq!(to_iso(1_767_261_600_123.0), "2026-01-01T10:00:00.123Z");
        assert_eq!(to_iso(8.64e15), "+275760-09-13T00:00:00.000Z");
        assert_eq!(to_iso(-8.64e15), "-271821-04-20T00:00:00.000Z");
    }

    #[test]
    fn order_like_v8() {
        let v = parse(r#"{"b":1,"2":0,"a":{"z":[1,2.5,-0,1e21]},"b":3,"10":1,"01":2}"#).unwrap();
        assert_eq!(
            v.stringify(),
            r#"{"2":0,"10":1,"b":3,"a":{"z":[1,2.5,0,1e+21]},"01":2}"#
        );
        assert_eq!(
            parse(r#"{"a":[],"b":{},"c":[1,{"d":null}]}"#)
                .unwrap()
                .pretty(),
            "{\n  \"a\": [],\n  \"b\": {},\n  \"c\": [\n    1,\n    {\n      \"d\": null\n    }\n  ]\n}"
        );
    }

    #[test]
    fn strings_and_refusals() {
        let v = parse(r#""é\/😀\u0001\"""#).unwrap();
        assert_eq!(v, JsValue::Str("\u{e9}/\u{1f600}\u{1}\"".into()));
        assert_eq!(v.stringify(), "\"\u{e9}/\u{1f600}\\u0001\\\"\"");
        for bad in [
            "",
            "01",
            "1.",
            "[1,]",
            "{\"a\" 1}",
            "tru",
            "\"\u{1}\"",
            "1 2",
            "-",
        ] {
            assert!(parse(bad).is_err(), "{bad}");
        }
        assert_eq!(parse(" 1e400 ").unwrap().stringify(), "null");
    }

    #[test]
    fn records_round_trip() {
        let round = |s: &str| parse(s).unwrap().stringify();
        assert_eq!(round(r#"{"b":1,"a":2}"#), r#"{"b":1,"a":2}"#);
        assert_eq!(
            round(r#"{"b":1,"2":0,"a":2,"1":3}"#),
            r#"{"1":3,"2":0,"b":1,"a":2}"#
        );
        assert_eq!(round(r#"{"a":1,"b":2,"a":3}"#), r#"{"a":3,"b":2}"#);
        assert_eq!(round(r#"{"01":1,"0":2}"#), r#"{"0":2,"01":1}"#);
        assert_eq!(
            round(r#"{"4294967295":1,"4294967294":2}"#),
            r#"{"4294967294":2,"4294967295":1}"#
        );
    }

    #[test]
    fn numbers_and_strings_like_js() {
        let round = |s: &str| parse(s).unwrap().stringify();
        assert_eq!(
            round("[1.0,-0,1e21,1e400,0.1,5e-7]"),
            "[1,0,1e+21,null,0.1,5e-7]"
        );
        assert_eq!(
            round(r#""\u00e9\ud83d\ude00\n\u0001/""#),
            "\"\u{e9}\u{1F600}\\n\\u0001/\""
        );
        assert_eq!(
            parse(r#""\ud800""#).unwrap(),
            JsValue::Str("\u{FFFD}".into())
        );
        assert!(parse(" {} x").is_err());
    }

    #[test]
    fn string_number_truthy() {
        let v = parse(r#"[null,1,"a",[2,3],{}]"#).unwrap();
        assert_eq!(v.string(), ",1,a,2,3,[object Object]");
        assert_eq!(JsValue::Str(" 12 ".into()).number(), 12.0);
        assert!(JsValue::Arr(vec![]).number() == 0.0);
        assert!(JsValue::Obj(vec![]).number().is_nan());
        assert!(!JsValue::Num(-0.0).truthy());
        assert!(JsValue::Null.prop("id").is_err());
        assert_eq!(JsValue::Num(5.0).prop("id"), Ok(None));
    }

    #[test]
    fn set_keeps_js_order() {
        let mut o = vec![];
        set(&mut o, "b", JsValue::Null);
        set(&mut o, "7", JsValue::Null);
        set(&mut o, "3", JsValue::Null);
        assert_eq!(
            JsValue::Obj(o).stringify(),
            r#"{"3":null,"7":null,"b":null}"#
        );
    }

    #[test]
    fn rest_like_object_spread() {
        let o = parse(r#"{"archived_at":1,"x":2,"updated_at":3}"#).unwrap();
        assert_eq!(o.rest_text(&["archived_at", "updated_at"]), r#"{"x":2}"#);
        assert_eq!(
            JsValue::Str("ab".into()).rest_text(&[]),
            r#"{"0":"a","1":"b"}"#
        );
        assert_eq!(
            JsValue::Arr(vec![JsValue::Num(1.0)]).rest_text(&[]),
            r#"{"0":1}"#
        );
        assert_eq!(JsValue::Bool(true).rest_text(&[]), "{}");
        assert_eq!(
            JsValue::Str("\u{1F600}".into()).rest_text(&[]),
            r#"{"0":"\ud83d","1":"\ude00"}"#
        );
    }
}
