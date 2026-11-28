//! A JSON value with JavaScript semantics, for the records and folders routes (slice 2): `JSON.parse` / `JSON.stringify` with JS
//! property order (array-index keys ascending first, then the other keys in the order they were made; a repeated key keeps its
//! first position and takes the last value), `String(v)`, `Number(v)`, truthiness and property reads. serde_json's `Value`
//! sorts keys (its `preserve_order` feature stays off for the engine crates), so a stored record would not come back byte-equal.
//! Not covered: a lone UTF-16 surrogate in a string (an error here; Node keeps it), which only a record Node stored can hold,
//! since the request body already went through serde_json, which refuses one.

use std::fmt;

/// A parsed JSON value.
#[derive(Debug, Clone, PartialEq)]
pub enum JsValue {
    /// `null`
    Null,
    /// `true` / `false`
    Bool(bool),
    /// a number (f64, as JS reads it; `1e400` is Infinity)
    Num(f64),
    /// a string
    Str(String),
    /// an array
    Arr(Vec<JsValue>),
    /// an object, its keys in JS property order
    Obj(Obj),
}

/// An object's properties in JS order.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Obj(Vec<(String, JsValue)>);

/// A JSON text `JSON.parse` would refuse, or one this port does not cover (a lone surrogate, nesting past [`MAX_DEPTH`]).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParseError(pub String);

impl fmt::Display for ParseError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "SyntaxError: {}", self.0)
    }
}

impl std::error::Error for ParseError {}

/// Deepest nesting read (the request body is capped at 128 by serde_json before it gets here).
pub const MAX_DEPTH: usize = 4096;

/// A canonical array index (`"0"`, `"17"`; not `"01"`, not 2^32 - 1 or more): JS lists these keys first, ascending.
fn index_of(k: &str) -> Option<u32> {
    if k.is_empty() || (k.len() > 1 && k.starts_with('0')) || !k.bytes().all(|b| b.is_ascii_digit())
    {
        return None;
    }
    k.parse::<u32>().ok().filter(|&n| n != u32::MAX)
}

impl Obj {
    /// An empty object.
    pub fn new() -> Obj {
        Obj(Vec::new())
    }
    /// `o[k] = v`: an existing key keeps its place; a new one goes where JS puts it.
    pub fn set(&mut self, k: &str, v: JsValue) {
        if let Some(slot) = self.0.iter_mut().find(|(n, _)| n == k) {
            slot.1 = v;
            return;
        }
        let at = match index_of(k) {
            Some(i) => self
                .0
                .iter()
                .position(|(n, _)| index_of(n).is_none_or(|j| j > i))
                .unwrap_or(self.0.len()),
            None => self.0.len(),
        };
        self.0.insert(at, (k.to_string(), v));
    }
    /// `o[k]` (`None`: undefined).
    pub fn get(&self, k: &str) -> Option<&JsValue> {
        self.0.iter().find(|(n, _)| n == k).map(|(_, v)| v)
    }
    /// The properties in order.
    pub fn iter(&self) -> impl Iterator<Item = &(String, JsValue)> {
        self.0.iter()
    }
    /// The object without the keys named (`({ a, b, ...rest }) => rest`).
    pub fn without(&self, keys: &[&str]) -> Obj {
        Obj(self
            .0
            .iter()
            .filter(|(k, _)| !keys.contains(&k.as_str()))
            .cloned()
            .collect())
    }
}

/// `String(n)` of a number.
pub fn num_text(f: f64) -> String {
    if f.is_nan() {
        "NaN".into()
    } else if f.is_infinite() {
        if f > 0.0 { "Infinity" } else { "-Infinity" }.into()
    } else {
        crate::js::number_json(f)
    }
}

fn quote(s: &str) -> String {
    serde_json::Value::String(s.to_string()).to_string()
}

impl JsValue {
    /// JS truthiness.
    pub fn truthy(&self) -> bool {
        match self {
            JsValue::Null => false,
            JsValue::Bool(b) => *b,
            JsValue::Num(f) => *f != 0.0 && !f.is_nan(),
            JsValue::Str(s) => !s.is_empty(),
            JsValue::Arr(_) | JsValue::Obj(_) => true,
        }
    }
    /// `v[k]` of an object (`None` for undefined, and for every key of a primitive or an array the routes read).
    pub fn get(&self, k: &str) -> Option<&JsValue> {
        match self {
            JsValue::Obj(o) => o.get(k),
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
    /// `String(v)`.
    pub fn string(&self) -> String {
        match self {
            JsValue::Null => "null".into(),
            JsValue::Bool(b) => b.to_string(),
            JsValue::Num(f) => num_text(*f),
            JsValue::Str(s) => s.clone(),
            JsValue::Arr(a) => a
                .iter()
                .map(|x| match x {
                    JsValue::Null => String::new(),
                    other => other.string(),
                })
                .collect::<Vec<_>>()
                .join(","),
            JsValue::Obj(_) => "[object Object]".into(),
        }
    }
    /// `Number(v)`.
    pub fn number(&self) -> f64 {
        match self {
            JsValue::Null => 0.0,
            JsValue::Bool(b) => f64::from(u8::from(*b)),
            JsValue::Num(f) => *f,
            JsValue::Str(s) => crate::js::number_of_str(s),
            JsValue::Arr(_) => crate::js::number_of_str(&self.string()),
            JsValue::Obj(_) => f64::NAN,
        }
    }
    /// `JSON.stringify(v)`.
    pub fn stringify(&self) -> String {
        let mut out = String::new();
        self.write(&mut out);
        out
    }
    fn write(&self, out: &mut String) {
        match self {
            JsValue::Null => out.push_str("null"),
            JsValue::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
            JsValue::Num(f) => out.push_str(&crate::js::number_json(*f)),
            JsValue::Str(s) => out.push_str(&quote(s)),
            JsValue::Arr(a) => {
                out.push('[');
                for (i, x) in a.iter().enumerate() {
                    if i > 0 {
                        out.push(',');
                    }
                    x.write(out);
                }
                out.push(']');
            }
            JsValue::Obj(o) => {
                out.push('{');
                for (i, (k, v)) in o.iter().enumerate() {
                    if i > 0 {
                        out.push(',');
                    }
                    out.push_str(&quote(k));
                    out.push(':');
                    v.write(out);
                }
                out.push('}');
            }
        }
    }
    /// `JSON.stringify(({ ...keys, ...rest }) => rest)` with `keys` left out: the object spread of any value (a string spreads
    /// its UTF-16 units under index keys, an array its items, a number or boolean nothing).
    pub fn rest_text(&self, keys: &[&str]) -> String {
        match self {
            JsValue::Obj(o) => JsValue::Obj(o.without(keys)).stringify(),
            JsValue::Arr(a) => {
                let mut o = Obj::new();
                for (i, x) in a.iter().enumerate() {
                    o.set(&i.to_string(), x.clone());
                }
                JsValue::Obj(o.without(keys)).stringify()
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
                            quote(&String::from_utf16_lossy(&[u]))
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

/// `JSON.stringify(v)` (no spaces).
pub fn stringify(v: &JsValue) -> String {
    v.stringify()
}

/// `JSON.parse(text)`.
pub fn parse(text: &str) -> Result<JsValue, ParseError> {
    let mut p = Parser {
        b: text.as_bytes(),
        s: text,
        i: 0,
    };
    p.ws();
    let v = p.value(0)?;
    p.ws();
    if p.i != p.b.len() {
        return Err(p.err("Unexpected non-whitespace character after JSON"));
    }
    Ok(v)
}

struct Parser<'a> {
    b: &'a [u8],
    s: &'a str,
    i: usize,
}

impl Parser<'_> {
    fn err(&self, m: &str) -> ParseError {
        ParseError(format!("{m} at position {}", self.i))
    }
    fn peek(&self) -> Option<u8> {
        self.b.get(self.i).copied()
    }
    fn ws(&mut self) {
        while matches!(self.peek(), Some(b' ' | b'\t' | b'\n' | b'\r')) {
            self.i += 1;
        }
    }
    fn lit(&mut self, word: &str, v: JsValue) -> Result<JsValue, ParseError> {
        if self.s.get(self.i..).is_some_and(|r| r.starts_with(word)) {
            self.i += word.len();
            Ok(v)
        } else {
            Err(self.err("Unexpected token"))
        }
    }
    fn value(&mut self, depth: usize) -> Result<JsValue, ParseError> {
        if depth > MAX_DEPTH {
            return Err(self.err("Nesting too deep"));
        }
        match self.peek() {
            Some(b'{') => {
                self.i += 1;
                let mut o = Obj::new();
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
                    o.set(&k, v);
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
            Some(b'[') => {
                self.i += 1;
                let mut a = Vec::new();
                self.ws();
                if self.peek() == Some(b']') {
                    self.i += 1;
                    return Ok(JsValue::Arr(a));
                }
                loop {
                    self.ws();
                    a.push(self.value(depth + 1)?);
                    self.ws();
                    match self.peek() {
                        Some(b',') => self.i += 1,
                        Some(b']') => {
                            self.i += 1;
                            return Ok(JsValue::Arr(a));
                        }
                        _ => return Err(self.err("Expected ',' or ']'")),
                    }
                }
            }
            Some(b'"') => Ok(JsValue::Str(self.string()?)),
            Some(b't') => self.lit("true", JsValue::Bool(true)),
            Some(b'f') => self.lit("false", JsValue::Bool(false)),
            Some(b'n') => self.lit("null", JsValue::Null),
            Some(b'-' | b'0'..=b'9') => self.number(),
            _ => Err(self.err("Unexpected token")),
        }
    }
    fn digits(&mut self) -> usize {
        let from = self.i;
        while self.peek().is_some_and(|c| c.is_ascii_digit()) {
            self.i += 1;
        }
        self.i - from
    }
    fn number(&mut self) -> Result<JsValue, ParseError> {
        let from = self.i;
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
        let t = self.s.get(from..self.i).unwrap_or("");
        t.parse::<f64>()
            .map(JsValue::Num)
            .map_err(|_| self.err("Bad number"))
    }
    fn hex4(&mut self) -> Result<u16, ParseError> {
        let h = self
            .s
            .get(self.i..self.i + 4)
            .filter(|h| h.bytes().all(|c| c.is_ascii_hexdigit()))
            .ok_or_else(|| self.err("Bad Unicode escape"))?;
        let u = u16::from_str_radix(h, 16).map_err(|_| self.err("Bad Unicode escape"))?;
        self.i += 4;
        Ok(u)
    }
    fn string(&mut self) -> Result<String, ParseError> {
        self.i += 1;
        let mut out = String::new();
        loop {
            let from = self.i;
            while self
                .peek()
                .is_some_and(|c| c != b'"' && c != b'\\' && c >= 0x20)
            {
                self.i += 1;
            }
            out.push_str(self.s.get(from..self.i).unwrap_or(""));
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
                            let u = self.hex4()?;
                            let ch = if (0xD800..0xDC00).contains(&u) {
                                let lo = if self.s.get(self.i..self.i + 2) == Some("\\u") {
                                    self.i += 2;
                                    self.hex4()?
                                } else {
                                    0
                                };
                                if !(0xDC00..0xE000).contains(&lo) {
                                    return Err(self.err("Lone surrogate (not ported)"));
                                }
                                char::decode_utf16([u, lo]).next().and_then(Result::ok)
                            } else {
                                char::from_u32(u32::from(u))
                            };
                            out.push(ch.ok_or_else(|| self.err("Lone surrogate (not ported)"))?);
                        }
                        _ => return Err(self.err("Bad escaped character")),
                    }
                }
                _ => return Err(self.err("Unterminated string")),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn round(s: &str) -> String {
        parse(s).unwrap().stringify()
    }

    #[test]
    fn keeps_js_property_order() {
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
        assert_eq!(
            round("[1.0,-0,1e21,1e400,0.1,5e-7]"),
            "[1,0,1e+21,null,0.1,5e-7]"
        );
        assert_eq!(
            round(r#""\u00e9\ud83d\ude00\n\u0001/""#),
            "\"\u{e9}\u{1F600}\\n\\u0001/\""
        );
        assert!(parse(r#""\ud800""#).is_err());
        assert!(parse("[1,]").is_err());
        assert!(parse("01").is_err());
        assert!(parse(" {} x").is_err());
    }

    #[test]
    fn string_number_truthy() {
        let v = parse(r#"[null,1,"a",[2,3],{}]"#).unwrap();
        assert_eq!(v.string(), ",1,a,2,3,[object Object]");
        assert_eq!(JsValue::Str(" 12 ".into()).number(), 12.0);
        assert!(JsValue::Arr(vec![]).number() == 0.0);
        assert!(JsValue::Obj(Obj::new()).number().is_nan());
        assert!(!JsValue::Num(-0.0).truthy());
        assert!(JsValue::Null.prop("id").is_err());
        assert_eq!(JsValue::Num(5.0).prop("id"), Ok(None));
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
