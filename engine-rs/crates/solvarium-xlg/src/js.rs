//! JavaScript value semantics shared by the field-book ports (`field_time` .. `plv_dash`): the JS cores take and return loose JSON
//! objects, so the ports read [`Value`]s the way JS reads them. `None` is JS `undefined` (a missing key), `Some(Value::Null)` is
//! `null`. Covered: `ToNumber` (`num`), `String(v)` (`jstr`, `num_str`), truthiness, `===` / SameValueZero (`strict_eq`, `key`),
//! relational `<` on primitives (`rel`), `Math.round`, `toFixed`, NaN-propagating `Math.min` / `max`, a stable merge sort, the UTC
//! calendar of `Date`, and `localeCompare` for printable ASCII (ICU root collation; other characters are refused by the callers).
//!
//! Not covered: `+` with a string operand (JS concatenates; the ports add numbers), and own-property lookups never reach
//! `Object.prototype` (a key such as `constructor` reads as absent).

use std::cmp::Ordering;
use std::collections::HashMap;

use serde_json::{Map, Value};

/// A JSON object
pub(crate) type Obj = Map<String, Value>;

/// `v.k` on an object; `undefined` (None) on anything else
pub(crate) fn g<'a>(v: &'a Value, k: &str) -> Option<&'a Value> {
    v.as_object().and_then(|o| o.get(k))
}

/// `v[k]` with `k` a property key string: own keys of an object, canonical indexes of an array
pub(crate) fn prop<'a>(v: Option<&'a Value>, k: &str) -> Option<&'a Value> {
    match v? {
        Value::Object(o) => o.get(k),
        Value::Array(a) => {
            let canonical = !k.is_empty() && (k == "0" || !k.starts_with('0'));
            let i: usize = k.parse().ok().filter(|_| canonical)?;
            a.get(i)
        }
        _ => None,
    }
}

/// The JS white space and line terminators of `trim` and `\s`
pub(crate) fn is_ws(c: char) -> bool {
    matches!(
        c,
        '\t' | '\n' | '\u{b}' | '\u{c}' | '\r' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'
            ..='\u{200a}'
                | '\u{2028}'
                | '\u{2029}'
                | '\u{202f}'
                | '\u{205f}'
                | '\u{3000}'
                | '\u{feff}'
    )
}

/// `String.prototype.trim`
pub(crate) fn trim(s: &str) -> &str {
    s.trim_matches(is_ws)
}

/// `ToNumber` of a string (decimal, `Infinity`, `0x` / `0o` / `0b`; empty or blank is 0)
pub(crate) fn str_num(s: &str) -> f64 {
    let t = trim(s);
    if t.is_empty() {
        return 0.0;
    }
    let radix = |p: &str, r: u32| {
        if p.is_empty() {
            return f64::NAN;
        }
        p.chars()
            .try_fold(0.0_f64, |acc, c| {
                c.to_digit(r).map(|d| acc * f64::from(r) + f64::from(d))
            })
            .unwrap_or(f64::NAN)
    };
    let low = t.get(..2).map(str::to_ascii_lowercase);
    match (low.as_deref(), t.get(2..)) {
        (Some("0x"), Some(p)) => return radix(p, 16),
        (Some("0o"), Some(p)) => return radix(p, 8),
        (Some("0b"), Some(p)) => return radix(p, 2),
        _ => {}
    }
    let body = t.strip_prefix(['+', '-']).unwrap_or(t);
    let neg = t.starts_with('-');
    if body == "Infinity" {
        return if neg {
            f64::NEG_INFINITY
        } else {
            f64::INFINITY
        };
    }
    let ok = body
        .bytes()
        .all(|b| b.is_ascii_digit() || matches!(b, b'.' | b'e' | b'E' | b'+' | b'-'));
    if !ok
        || !body
            .bytes()
            .next()
            .is_some_and(|b| b.is_ascii_digit() || b == b'.')
    {
        return f64::NAN;
    }
    t.parse::<f64>().unwrap_or(f64::NAN)
}

/// `ToNumber(v)`: undefined NaN, null 0, booleans 0 / 1, strings parsed, arrays through their string, objects NaN
pub(crate) fn num(v: Option<&Value>) -> f64 {
    match v {
        None => f64::NAN,
        Some(Value::Null) => 0.0,
        Some(Value::Bool(b)) => f64::from(u8::from(*b)),
        Some(Value::Number(x)) => x.as_f64().unwrap_or(f64::NAN),
        Some(Value::String(s)) => str_num(s),
        Some(a @ Value::Array(_)) => str_num(&jstr(Some(a))),
        Some(Value::Object(_)) => f64::NAN,
    }
}

/// A `+` operand that keeps `+` numeric (undefined NaN, null 0, booleans, numbers); None for text, lists and objects, where JS
/// would concatenate strings (refused by the caller)
pub(crate) fn addend(v: Option<&Value>) -> Option<f64> {
    match v {
        None | Some(Value::Null | Value::Bool(_) | Value::Number(_)) => Some(num(v)),
        Some(_) => None,
    }
}

/// JS truthiness
pub(crate) fn truthy(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(x)) => x.as_f64().is_some_and(|f| f != 0.0 && !f.is_nan()),
        Some(Value::String(s)) => !s.is_empty(),
        Some(_) => true,
    }
}

/// `v == null`
pub(crate) fn nullish(v: Option<&Value>) -> bool {
    matches!(v, None | Some(Value::Null))
}

/// `a ?? b`
pub(crate) fn coalesce<'a>(a: Option<&'a Value>, b: Option<&'a Value>) -> Option<&'a Value> {
    if nullish(a) { b } else { a }
}

/// `Number.prototype.toString()` (shortest round trip, exponent below 1e-6 and from 1e21)
pub(crate) fn num_str(x: f64) -> String {
    if x.is_nan() {
        return "NaN".into();
    }
    if x.is_infinite() {
        return if x > 0.0 { "Infinity" } else { "-Infinity" }.into();
    }
    if x == 0.0 {
        return "0".into();
    }
    let a = x.abs();
    if (1e-6..1e21).contains(&a) {
        return format!("{x}");
    }
    let s = format!("{x:e}");
    match s.split_once('e') {
        Some((m, e)) if !e.starts_with('-') => format!("{m}e+{e}"),
        _ => s,
    }
}

/// `String(v)` (template literals): undefined, null, booleans, numbers, strings, arrays joined by commas, objects
pub(crate) fn jstr(v: Option<&Value>) -> String {
    match v {
        None => "undefined".into(),
        Some(Value::Null) => "null".into(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(Value::Number(x)) => num_str(x.as_f64().unwrap_or(f64::NAN)),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Array(a)) => a
            .iter()
            .map(|e| {
                if e.is_null() {
                    String::new()
                } else {
                    jstr(Some(e))
                }
            })
            .collect::<Vec<_>>()
            .join(","),
        Some(Value::Object(_)) => "[object Object]".into(),
    }
}

/// `String(v).padStart(2, '0')`
pub(crate) fn pad2(s: &str) -> String {
    match s.encode_utf16().count() {
        0 => "00".into(),
        1 => format!("0{s}"),
        _ => s.into(),
    }
}

/// A JS number as JSON: NaN and the infinities become null (JSON.stringify)
pub(crate) fn n(x: f64) -> Value {
    serde_json::Number::from_f64(x).map_or(Value::Null, Value::Number)
}

/// `undefined` in an array becomes null (JSON.stringify)
pub(crate) fn el(v: Option<&Value>) -> Value {
    v.cloned().unwrap_or(Value::Null)
}

/// Set `k` to `v`, or drop it when `v` is undefined (JSON.stringify leaves undefined keys out)
pub(crate) fn put(o: &mut Obj, k: &str, v: Option<&Value>) {
    match v {
        Some(x) => {
            o.insert(k.into(), x.clone());
        }
        None => {
            o.remove(k);
        }
    }
}

/// `{ ...v }`: an object's own keys, an array's or a string's indexes, nothing for the rest
pub(crate) fn spread(v: Option<&Value>) -> Obj {
    match v {
        Some(Value::Object(o)) => o.clone(),
        Some(Value::Array(a)) => a
            .iter()
            .enumerate()
            .map(|(i, x)| (i.to_string(), x.clone()))
            .collect(),
        Some(Value::String(s)) => s
            .chars()
            .enumerate()
            .map(|(i, c)| (i.to_string(), Value::String(c.into())))
            .collect(),
        _ => Obj::new(),
    }
}

/// An object from (key, value) pairs; undefined values are left out
pub(crate) fn obj<const K: usize>(pairs: [(&str, Option<Value>); K]) -> Value {
    let mut o = Obj::new();
    for (k, v) in pairs {
        if let Some(v) = v {
            o.insert(k.into(), v);
        }
    }
    Value::Object(o)
}

/// `a === b` (objects and arrays are never equal: JSON input holds no shared references)
pub(crate) fn strict_eq(a: Option<&Value>, b: Option<&Value>) -> bool {
    match (a, b) {
        (None, None) | (Some(Value::Null), Some(Value::Null)) => true,
        (Some(Value::Bool(x)), Some(Value::Bool(y))) => x == y,
        (Some(Value::Number(x)), Some(Value::Number(y))) => x.as_f64() == y.as_f64(),
        (Some(Value::String(x)), Some(Value::String(y))) => x == y,
        _ => false,
    }
}

/// `a === s` for a string literal
pub(crate) fn is(a: Option<&Value>, s: &str) -> bool {
    a.and_then(Value::as_str) == Some(s)
}

/// The SameValueZero key of a Map / Set entry (NaN equals NaN, -0 equals 0, objects by identity)
pub(crate) fn key(v: Option<&Value>) -> String {
    match v {
        None => "u".into(),
        Some(Value::Null) => "l".into(),
        Some(Value::Bool(b)) => format!("b{b}"),
        Some(Value::Number(x)) => format!("n{}", num_str(x.as_f64().unwrap_or(f64::NAN))),
        Some(Value::String(s)) => format!("s{s}"),
        Some(o) => format!("o{:p}", std::ptr::from_ref(o)),
    }
}

enum Prim {
    S(String),
    N(f64),
}
fn prim(v: Option<&Value>) -> Prim {
    match v {
        Some(Value::String(s)) => Prim::S(s.clone()),
        Some(a @ (Value::Array(_) | Value::Object(_))) => Prim::S(jstr(Some(a))),
        _ => Prim::N(num(v)),
    }
}

/// The relational comparison of `a < b` / `a > b` ...: strings by UTF-16 code units, otherwise numbers; None when a NaN is involved
pub(crate) fn rel(a: Option<&Value>, b: Option<&Value>) -> Option<Ordering> {
    match (prim(a), prim(b)) {
        (Prim::S(x), Prim::S(y)) => Some(x.encode_utf16().cmp(y.encode_utf16())),
        (x, y) => {
            let f = |p: Prim| match p {
                Prim::S(s) => str_num(&s),
                Prim::N(v) => v,
            };
            f(x).partial_cmp(&f(y))
        }
    }
}
/// `a < b`
pub(crate) fn lt(a: Option<&Value>, b: Option<&Value>) -> bool {
    rel(a, b) == Some(Ordering::Less)
}
/// `a <= b`
pub(crate) fn le(a: Option<&Value>, b: Option<&Value>) -> bool {
    matches!(rel(a, b), Some(Ordering::Less | Ordering::Equal))
}
/// `a > b`
pub(crate) fn gt(a: Option<&Value>, b: Option<&Value>) -> bool {
    rel(a, b) == Some(Ordering::Greater)
}
/// `a >= b`
pub(crate) fn ge(a: Option<&Value>, b: Option<&Value>) -> bool {
    matches!(rel(a, b), Some(Ordering::Greater | Ordering::Equal))
}

/// `Math.round`: the nearest integer, halves up
pub(crate) fn math_round(x: f64) -> f64 {
    let f = x.floor();
    if x - f >= 0.5 { f + 1.0 } else { f }
}

const POW10: [f64; 23] = [
    1e0, 1e1, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e14, 1e15, 1e16,
    1e17, 1e18, 1e19, 1e20, 1e21, 1e22,
];

/// `10 ** dp` for 0..=22 (exact), None above
pub(crate) fn pow10(dp: usize) -> Option<f64> {
    POW10.get(dp).copied()
}

/// fieldTime `round(x, dp)` = `Math.round(x * 10 ** dp) / 10 ** dp` for dp 0..=3 (the cores' constants)
pub(crate) fn round(x: f64, dp: usize) -> f64 {
    let f = pow10(dp).unwrap_or(1.0);
    math_round(x * f) / f
}

/// `x.toFixed(dp)` for dp 0..=22: the exact decimal value rounded half up (as the spec says), `-` kept below 0
pub(crate) fn to_fixed(x: f64, dp: usize) -> String {
    if !x.is_finite() || x.abs() >= 1e21 {
        return num_str(x);
    }
    let exact = format!("{:.1100}", x.abs());
    let (int, frac) = exact.split_once('.').unwrap_or((&exact, ""));
    let mut digits: Vec<u8> = int.bytes().chain(frac.bytes().take(dp)).collect();
    if frac.as_bytes().get(dp).is_some_and(|&b| b >= b'5') {
        let mut i = digits.len();
        loop {
            if i == 0 {
                digits.insert(0, b'1');
                break;
            }
            i -= 1;
            if digits.get(i) == Some(&b'9') {
                if let Some(d) = digits.get_mut(i) {
                    *d = b'0';
                }
            } else {
                if let Some(d) = digits.get_mut(i) {
                    *d += 1;
                }
                break;
            }
        }
    }
    let split = digits.len().saturating_sub(dp);
    let (a, b) = digits.split_at(split);
    let mut s = String::from_utf8_lossy(a).into_owned();
    if dp > 0 {
        s.push('.');
        s.push_str(&String::from_utf8_lossy(b));
    }
    if x < 0.0 { format!("-{s}") } else { s }
}

/// `Math.min(a, b)` (NaN wins)
pub(crate) fn min(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else {
        a.min(b)
    }
}
/// `Math.max(a, b)` (NaN wins)
pub(crate) fn max(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else {
        a.max(b)
    }
}

/// A comparator's number as an ordering (0 and NaN are equal, as Array.prototype.sort reads them)
pub(crate) fn ord(x: f64) -> Ordering {
    if x > 0.0 {
        Ordering::Greater
    } else if x < 0.0 {
        Ordering::Less
    } else {
        Ordering::Equal
    }
}

/// A stable merge sort that never panics, whatever the comparator returns (equal to V8's sort for a consistent comparator)
pub(crate) fn sort_by<T: Clone>(v: &mut Vec<T>, cmp: &mut impl FnMut(&T, &T) -> Ordering) {
    if v.len() < 2 {
        return;
    }
    let right = v.split_off(v.len() / 2);
    let mut left = std::mem::take(v);
    let mut right = right;
    sort_by(&mut left, cmp);
    sort_by(&mut right, cmp);
    let mut out = Vec::with_capacity(left.len() + right.len());
    let (mut a, mut b) = (left.into_iter().peekable(), right.into_iter().peekable());
    loop {
        let take_right = match (a.peek(), b.peek()) {
            (Some(x), Some(y)) => cmp(y, x) == Ordering::Less,
            (Some(_), None) => false,
            (None, Some(_)) => true,
            (None, None) => break,
        };
        if let Some(x) = if take_right { b.next() } else { a.next() } {
            out.push(x);
        }
    }
    *v = out;
}

/// ICU root collation order of printable ASCII, letters case-folded (checked against Node's `localeCompare` on 500,000 pairs)
const COLL: &[u8] = b" _-,;:!?.'\"()[]{}@*/\\&#%`^+<=>|~$0123456789abcdefghijklmnopqrstuvwxyz";

fn weight(c: u8) -> Option<usize> {
    COLL.iter().position(|&x| x == c.to_ascii_lowercase())
}

/// `a.localeCompare(b)` for printable ASCII (space to `~`): primary weights first, then lower case before upper case; None for
/// any other character (a non-string or non-ASCII text is refused by the caller)
pub(crate) fn locale_cmp(a: Option<&Value>, b: Option<&Value>) -> Option<Ordering> {
    let (a, b) = (a?.as_str()?.as_bytes(), b?.as_str()?.as_bytes());
    let wa = a.iter().map(|&c| weight(c)).collect::<Option<Vec<_>>>()?;
    let wb = b.iter().map(|&c| weight(c)).collect::<Option<Vec<_>>>()?;
    let p = wa.cmp(&wb);
    if p != Ordering::Equal {
        return Some(p);
    }
    for (x, y) in a.iter().zip(b) {
        if x != y {
            return Some(if x.is_ascii_lowercase() {
                Ordering::Less
            } else {
                Ordering::Greater
            });
        }
    }
    Some(Ordering::Equal)
}

/// Days since 1970-01-01 of a proleptic Gregorian date (month 1-12)
pub(crate) fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// (year, month 1-12, day) of a day number
pub(crate) fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (
        if m <= 2 {
            yoe + era * 400 + 1
        } else {
            yoe + era * 400
        },
        m,
        d,
    )
}

/// `MakeDay(year, month0, date)` of `Date.UTC` in days (month 0-based, may overflow into the next years)
pub(crate) fn make_day(y: i64, m0: i64, d: i64) -> i64 {
    days_from_civil(y + m0.div_euclid(12), m0.rem_euclid(12) + 1, 1) + d - 1
}

/// The UTC fields of `new Date(ms)`; None for an invalid date (NaN or beyond 8.64e15 ms)
#[derive(Clone, Copy)]
pub(crate) struct Utc {
    pub y: i64,
    /// 0-11
    pub mon: usize,
    pub d: i64,
    pub h: i64,
    pub mi: i64,
}

/// `new Date(ms)` in UTC
pub(crate) fn utc(ms: f64) -> Option<Utc> {
    if !ms.is_finite() || ms.abs() > 8.64e15 {
        return None;
    }
    #[allow(clippy::cast_possible_truncation, reason = "bounded to 8.64e15 above")]
    let t = ms.trunc() as i64;
    let (days, rem) = (t.div_euclid(86_400_000), t.rem_euclid(86_400_000));
    let (y, m, d) = civil_from_days(days);
    Some(Utc {
        y,
        mon: usize::try_from(m - 1).unwrap_or(0),
        d,
        h: rem / 3_600_000,
        mi: rem % 3_600_000 / 60_000,
    })
}

/// `new Date(min * 60000)`
pub(crate) fn utc_min(min: f64) -> Option<Utc> {
    utc(min * 60000.0)
}

/// An insertion-ordered Map keyed by SameValueZero (`new Map()`: `set` keeps the first position and the last value)
pub(crate) struct OMap<V> {
    pub keys: Vec<String>,
    pub vals: Vec<V>,
    at: HashMap<String, usize>,
}

impl<V> OMap<V> {
    pub(crate) fn new() -> Self {
        Self {
            keys: Vec::new(),
            vals: Vec::new(),
            at: HashMap::new(),
        }
    }
    pub(crate) fn get(&self, k: &str) -> Option<&V> {
        self.at.get(k).and_then(|&i| self.vals.get(i))
    }
    pub(crate) fn get_mut(&mut self, k: &str) -> Option<&mut V> {
        let i = *self.at.get(k)?;
        self.vals.get_mut(i)
    }
    pub(crate) fn has(&self, k: &str) -> bool {
        self.at.contains_key(k)
    }
    pub(crate) fn set(&mut self, k: String, v: V) {
        if let Some(slot) = self.get_mut(&k) {
            *slot = v;
        } else {
            self.at.insert(k.clone(), self.vals.len());
            self.keys.push(k);
            self.vals.push(v);
        }
    }
}

/// The elements of an array value
pub(crate) fn arr(v: Option<&Value>) -> Option<&Vec<Value>> {
    v.and_then(Value::as_array)
}

/// `for (const x of v)`: an array's elements or a string's characters; None for anything else
pub(crate) fn iter_of(v: Option<&Value>) -> Option<Vec<Value>> {
    match v? {
        Value::Array(a) => Some(a.clone()),
        Value::String(s) => Some(s.chars().map(|c| Value::String(c.into())).collect()),
        _ => None,
    }
}

/// usize as f64 (counts)
pub(crate) fn uf(x: usize) -> f64 {
    #[allow(clippy::cast_precision_loss, reason = "list lengths")]
    let f = x as f64;
    f
}
