//! JS values for the ported routes that read stored JSON and must write it back as Node does: [`JsValue`] keeps the key order of
//! `JSON.parse` (array-index keys first, ascending, then the others in insertion order; a repeated key keeps its first place and takes
//! the last value), [`stringify()`] writes like `JSON.stringify` (no spaces), [`to_js_string`] is `String(v)`, and [`date_parse`] /
//! [`to_iso`] are `Date.parse` / `toISOString` for the ECMAScript date-time format.
//! Known differences: a lone surrogate escape (`"\ud800"`) reads as U+FFFD; nesting deeper than [`MAX_DEPTH`] is refused (Node reads
//! it); `Date.parse` reads only the ECMAScript format (Node's legacy forms such as `2026/01/01` give NaN here) and a date-time without
//! an offset as UTC (Node reads it in the server's time zone: equal under TZ=UTC, as on the VPS and CI).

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
    /// `v[k]` of an object; `None` (undefined) for anything else.
    pub fn get(&self, k: &str) -> Option<&JsValue> {
        match self {
            JsValue::Obj(o) => o.iter().find(|(n, _)| n == k).map(|(_, v)| v),
            _ => None,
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
        Some(JsValue::Num(n)) => crate::js::number_json(*n),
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
    let mut out = String::new();
    write(v, &mut out);
    out
}

fn write(v: &JsValue, out: &mut String) {
    match v {
        JsValue::Null => out.push_str("null"),
        JsValue::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        JsValue::Num(n) => out.push_str(&crate::js::number_json(*n)),
        JsValue::Str(s) => out.push_str(&serde_json::Value::String(s.clone()).to_string()),
        JsValue::Arr(items) => {
            out.push('[');
            for (i, x) in items.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                write(x, out);
            }
            out.push(']');
        }
        JsValue::Obj(o) => {
            out.push('{');
            for (i, (k, x)) in o.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                out.push_str(&serde_json::Value::String(k.clone()).to_string());
                out.push(':');
                write(x, out);
            }
            out.push('}');
        }
    }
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
}
