//! JSON with JavaScript object order: `JSON.parse` and `JSON.stringify` (also with an indent of 2) as V8 does them. serde_json's
//! `Map` sorts keys (its `preserve_order` feature stays off for the whole workspace), so a body or a stored text that goes back
//! out (the audit detail, the records of the data export) goes through this tree instead. Order of an object's keys: array
//! indices (`"0"` to `"4294967294"`) ascending first, then the other keys in insertion order; a repeated key keeps its first
//! position and takes the last value.

use crate::db::{Row, SqlValue};
use crate::js;
use serde_json::Value;

/// A parsed JSON value whose objects keep their keys in insertion order.
#[derive(Debug, Clone, PartialEq)]
pub enum JsValue {
    /// `null`
    Null,
    /// `true` / `false`
    Bool(bool),
    /// a number (a JS double)
    Num(f64),
    /// a string
    Str(String),
    /// an array
    Arr(Vec<JsValue>),
    /// an object, keys in insertion order (see [`JsValue::set`])
    Obj(Vec<(String, JsValue)>),
}

fn index_key(k: &str) -> Option<u32> {
    let ok =
        k == "0" || (!k.starts_with('0') && !k.is_empty() && k.bytes().all(|b| b.is_ascii_digit()));
    if !ok || k.len() > 10 {
        return None;
    }
    k.parse::<u64>()
        .ok()
        .filter(|n| *n < 4_294_967_295)
        .map(|n| n as u32)
}

impl JsValue {
    /// `o[k] = v` on an object: a new key goes last, a known key keeps its place.
    pub fn set(pairs: &mut Vec<(String, JsValue)>, k: String, v: JsValue) {
        match pairs.iter_mut().find(|(n, _)| *n == k) {
            Some(p) => p.1 = v,
            None => pairs.push((k, v)),
        }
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
                for (i, (k, v)) in JsValue::ordered(p).into_iter().enumerate() {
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
}

/// `JSON.parse(s)`; `Err` where JS throws a SyntaxError.
pub fn parse(s: &str) -> Result<JsValue, String> {
    let mut p = Parser {
        b: s.as_bytes(),
        i: 0,
    };
    p.ws();
    let v = p.value(0);
    p.ws();
    match v {
        Some(v) if p.i == p.b.len() => Ok(v),
        _ => Err(format!(
            "SyntaxError: Unexpected token in JSON at position {}",
            p.i
        )),
    }
}

/// `JSON.stringify(v)`.
pub fn stringify(v: &JsValue) -> String {
    v.stringify()
}

struct Parser<'a> {
    b: &'a [u8],
    i: usize,
}

impl Parser<'_> {
    fn ws(&mut self) {
        while matches!(self.b.get(self.i), Some(b' ' | b'\t' | b'\n' | b'\r')) {
            self.i += 1;
        }
    }

    fn eat(&mut self, c: u8) -> Option<()> {
        (self.b.get(self.i) == Some(&c)).then(|| self.i += 1)
    }

    fn word(&mut self, w: &str, v: JsValue) -> Option<JsValue> {
        self.b[self.i..].starts_with(w.as_bytes()).then(|| {
            self.i += w.len();
            v
        })
    }

    fn value(&mut self, depth: usize) -> Option<JsValue> {
        if depth > 10_000 {
            return None;
        }
        match *self.b.get(self.i)? {
            b'n' => self.word("null", JsValue::Null),
            b't' => self.word("true", JsValue::Bool(true)),
            b'f' => self.word("false", JsValue::Bool(false)),
            b'"' => self.string().map(JsValue::Str),
            b'[' => {
                self.i += 1;
                let mut a = Vec::new();
                self.ws();
                if self.eat(b']').is_some() {
                    return Some(JsValue::Arr(a));
                }
                loop {
                    self.ws();
                    a.push(self.value(depth + 1)?);
                    self.ws();
                    if self.eat(b']').is_some() {
                        return Some(JsValue::Arr(a));
                    }
                    self.eat(b',')?;
                }
            }
            b'{' => {
                self.i += 1;
                let mut o = Vec::new();
                self.ws();
                if self.eat(b'}').is_some() {
                    return Some(JsValue::Obj(o));
                }
                loop {
                    self.ws();
                    let k = self.string()?;
                    self.ws();
                    self.eat(b':')?;
                    self.ws();
                    let v = self.value(depth + 1)?;
                    JsValue::set(&mut o, k, v);
                    self.ws();
                    if self.eat(b'}').is_some() {
                        return Some(JsValue::Obj(o));
                    }
                    self.eat(b',')?;
                }
            }
            _ => self.number(),
        }
    }

    fn number(&mut self) -> Option<JsValue> {
        let start = self.i;
        let digits = |p: &mut Self| {
            let s = p.i;
            while p.b.get(p.i).is_some_and(u8::is_ascii_digit) {
                p.i += 1;
            }
            p.i > s
        };
        self.eat(b'-');
        if self.eat(b'0').is_none() && !digits(self) {
            return None;
        }
        if self.eat(b'.').is_some() && !digits(self) {
            return None;
        }
        if matches!(self.b.get(self.i), Some(b'e' | b'E')) {
            self.i += 1;
            if matches!(self.b.get(self.i), Some(b'+' | b'-')) {
                self.i += 1;
            }
            if !digits(self) {
                return None;
            }
        }
        std::str::from_utf8(&self.b[start..self.i])
            .ok()?
            .parse::<f64>()
            .ok()
            .map(JsValue::Num)
    }

    fn hex4(&mut self) -> Option<u32> {
        let h = std::str::from_utf8(self.b.get(self.i..self.i + 4)?).ok()?;
        self.i += 4;
        u32::from_str_radix(h, 16).ok()
    }

    fn string(&mut self) -> Option<String> {
        self.eat(b'"')?;
        let mut out = String::new();
        loop {
            let start = self.i;
            while !matches!(self.b.get(self.i), Some(b'"' | b'\\') | None) {
                if *self.b.get(self.i)? < 0x20 {
                    return None;
                }
                self.i += 1;
            }
            out.push_str(std::str::from_utf8(&self.b[start..self.i]).ok()?);
            match *self.b.get(self.i)? {
                b'"' => {
                    self.i += 1;
                    return Some(out);
                }
                _ => {
                    self.i += 1;
                    let c = *self.b.get(self.i)?;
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
                            let mut u = self.hex4()?;
                            if (0xd800..0xdc00).contains(&u) && self.b[self.i..].starts_with(b"\\u")
                            {
                                let back = self.i;
                                self.i += 2;
                                let lo = self.hex4()?;
                                if (0xdc00..0xe000).contains(&lo) {
                                    u = 0x10000 + ((u - 0xd800) << 10) + (lo - 0xdc00);
                                } else {
                                    self.i = back;
                                }
                            }
                            // a lone surrogate has no Rust char: U+FFFD, as node:sqlite stores one
                            out.push(char::from_u32(u).unwrap_or('\u{fffd}'));
                        }
                        _ => return None,
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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
}
