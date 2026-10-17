//! JavaScript semantics the field families reproduce: `String(x)` of a number or a cell, truthiness, `===`,
//! `Math.round`, `Date.prototype.toISOString`, and the input error every family refuses with.

use serde::{Deserialize, Deserializer};
use serde_json::Value;

/// The input leaves what the Rust port reads: the caller answers with the JavaScript family instead.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InputError(pub String);

impl std::fmt::Display for InputError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for InputError {}

/// Shorthand for an [`InputError`] result.
pub fn refuse<T>(why: impl Into<String>) -> Result<T, InputError> {
    Err(InputError(why.into()))
}

/// A JSON property that keeps JavaScript's undefined (`None`: the key is missing) apart from `null` (`Some(Value::Null)`).
/// Use with `#[serde(default, deserialize_with = "present")]`.
pub fn present<'de, D: Deserializer<'de>>(d: D) -> Result<Option<Value>, D::Error> {
    Value::deserialize(d).map(Some)
}

/// `Number.prototype.toString()`: the shortest digits that round-trip, in JavaScript's fixed / exponent layout.
pub fn num_string(x: f64) -> String {
    if x.is_nan() {
        return "NaN".into();
    }
    if x == 0.0 {
        return "0".into();
    }
    if x.is_infinite() {
        return if x > 0.0 { "Infinity" } else { "-Infinity" }.into();
    }
    if x < 0.0 {
        return format!("-{}", num_string(-x));
    }
    // `{:e}` is the shortest round-trip digits: "d.ddde<exp>"
    let e = format!("{x:e}");
    let (mant, exp) = e.split_once('e').unwrap_or((e.as_str(), "0"));
    let digits: String = mant.chars().filter(char::is_ascii_digit).collect();
    let k = digits.len() as i64;
    let n = exp.parse::<i64>().unwrap_or(0) + 1;
    if k <= n && n <= 21 {
        format!("{digits}{}", "0".repeat((n - k) as usize))
    } else if 0 < n && n <= 21 {
        format!("{}.{}", &digits[..n as usize], &digits[n as usize..])
    } else if -6 < n && n <= 0 {
        format!("0.{}{digits}", "0".repeat((-n) as usize))
    } else {
        let rest = if k > 1 {
            format!(".{}", &digits[1..])
        } else {
            String::new()
        };
        let sign = if n - 1 < 0 { '-' } else { '+' };
        format!("{}{rest}e{sign}{}", &digits[..1], (n - 1).abs())
    }
}

/// `String(v)` as `Array.prototype.join` writes an element: `null` / undefined blank. An object or a list is refused.
pub fn join_part(v: Option<&Value>) -> Result<String, InputError> {
    Ok(match v {
        None | Some(Value::Null) => String::new(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => num_string(n.as_f64().unwrap_or(f64::NAN)),
        Some(Value::Bool(b)) => b.to_string(),
        Some(_) => return refuse("a list or an object where a text is read"),
    })
}

/// `String(v)` of a value that is never undefined or null in the JavaScript (an activity id).
pub fn string_of(v: &Value) -> Result<String, InputError> {
    match v {
        Value::Null => Ok("null".into()),
        _ => join_part(Some(v)),
    }
}

/// JavaScript truthiness.
pub fn truthy(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_f64().is_some_and(|x| x != 0.0 && !x.is_nan()),
        Some(Value::String(s)) => !s.is_empty(),
        Some(_) => true,
    }
}

/// `a === b` over JSON values (undefined = `None`); two lists or objects are never the same object.
pub fn strict_eq(a: Option<&Value>, b: Option<&Value>) -> bool {
    match (a, b) {
        (None, None) | (Some(Value::Null), Some(Value::Null)) => true,
        (Some(Value::Number(x)), Some(Value::Number(y))) => x.as_f64() == y.as_f64(),
        (Some(Value::String(x)), Some(Value::String(y))) => x == y,
        (Some(Value::Bool(x)), Some(Value::Bool(y))) => x == y,
        _ => false,
    }
}

/// `x == null` (undefined or null).
pub fn nullish(v: Option<&Value>) -> bool {
    matches!(v, None | Some(Value::Null))
}

/// `+v` (ToNumber) of undefined (NaN), null (0), a boolean, a number or a decimal text; a list, an object or a
/// 0x / 0o / 0b text is refused.
pub fn to_number(v: Option<&Value>) -> Result<f64, InputError> {
    match v {
        None => Ok(f64::NAN),
        Some(Value::Null) => Ok(0.0),
        Some(Value::Bool(b)) => Ok(f64::from(u8::from(*b))),
        Some(Value::Number(n)) => Ok(n.as_f64().unwrap_or(f64::NAN)),
        Some(Value::String(s)) => text_number(s),
        Some(_) => refuse("a list or an object where a number is read"),
    }
}

// JavaScript's StringToNumber: blanks (WhiteSpace, LineTerminator) trimmed, empty 0, [+-]Infinity, else a decimal literal or NaN
fn text_number(s: &str) -> Result<f64, InputError> {
    let blank = |c: char| matches!(c, '\u{9}'..='\u{d}' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'..='\u{200a}' | '\u{2028}' | '\u{2029}' | '\u{202f}' | '\u{205f}' | '\u{3000}' | '\u{feff}');
    let t = s.trim_matches(blank);
    if t.is_empty() {
        return Ok(0.0);
    }
    let low = t.to_ascii_lowercase();
    if ["0x", "0o", "0b"].iter().any(|p| low.starts_with(p)) {
        return refuse("a hexadecimal, octal or binary text where a number is read");
    }
    let (sign, body) = match t.as_bytes()[0] {
        b'+' => (1.0, &t[1..]),
        b'-' => (-1.0, &t[1..]),
        _ => (1.0, t),
    };
    if body == "Infinity" {
        return Ok(sign * f64::INFINITY);
    }
    // digits [. digits] or . digits, then an optional exponent [eE][+-]digits
    let b = body.as_bytes();
    let digits = |mut i: usize| {
        let from = i;
        while i < b.len() && b[i].is_ascii_digit() {
            i += 1;
        }
        (i, i > from)
    };
    let (mut i, int) = digits(0);
    let mut frac = false;
    if i < b.len() && b[i] == b'.' {
        (i, frac) = digits(i + 1);
    }
    if !(int || frac) {
        return Ok(f64::NAN);
    }
    if i < b.len() && (b[i] == b'e' || b[i] == b'E') {
        let j = if b.get(i + 1).is_some_and(|c| *c == b'+' || *c == b'-') {
            i + 2
        } else {
            i + 1
        };
        let (k, exp) = digits(j);
        if !exp {
            return Ok(f64::NAN);
        }
        i = k;
    }
    if i != b.len() {
        return Ok(f64::NAN);
    }
    Ok(body.parse::<f64>().map_or(f64::NAN, |x| sign * x))
}

/// `s.slice(start, end)` as JavaScript cuts a string: UTF-16 code units (a negative index counts from the end), kept as units.
pub fn slice16(s: &[u16], start: i64, end: Option<i64>) -> Vec<u16> {
    let len = s.len() as i64;
    let at = |i: i64| (if i < 0 { (len + i).max(0) } else { i.min(len) }) as usize;
    let (a, b) = (at(start), at(end.unwrap_or(len)));
    if a >= b { Vec::new() } else { s[a..b].to_vec() }
}

/// A string as JavaScript holds it: UTF-16 code units.
pub fn utf16(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}

/// `Math.round`: the nearest integer, a half rounds up (towards +infinity).
pub fn round(x: f64) -> f64 {
    let r = x.floor();
    if x - r >= 0.5 { r + 1.0 } else { r }
}

const DAY_MS: i64 = 86_400_000;

/// `new Date(ms).toISOString()`; a time outside the Date range (`|ms| > 8.64e15`) throws in JavaScript and is refused here.
pub fn iso_string(ms: f64) -> Result<String, InputError> {
    if ms.is_nan() || ms.abs() > 8.64e15 {
        return refuse("a date outside the JavaScript Date range");
    }
    let t = ms.trunc() as i64;
    let (days, in_day) = (t.div_euclid(DAY_MS), t.rem_euclid(DAY_MS));
    // civil date from days since 1970-01-01 (Howard Hinnant's days_from_civil, inverted)
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    let year = if (0..=9999).contains(&y) {
        format!("{y:04}")
    } else {
        format!("{}{:06}", if y < 0 { '-' } else { '+' }, y.abs())
    };
    let (h, mi, s, milli) = (
        in_day / 3_600_000,
        in_day / 60_000 % 60,
        in_day / 1000 % 60,
        in_day % 1000,
    );
    Ok(format!(
        "{year}-{m:02}-{d:02}T{h:02}:{mi:02}:{s:02}.{milli:03}Z"
    ))
}

/// `util/dates.js isoOfDay(day0Ms, days)`: 'YYYY-MM-DD' of `days` calendar days after day 0 (`days` given).
pub fn iso_of_day(day0: f64, days: f64) -> Result<String, InputError> {
    Ok(iso_string(day0 + days * 86_400_000.0)?
        .chars()
        .take(10)
        .collect())
}

/// Spider's wall-clock moment 'YYYY-MM-DD hh:mm' of UTC ms (`toISOString().slice(0, 16).replace('T', ' ')`).
pub fn minute(ms: f64) -> Result<String, InputError> {
    Ok(iso_string(ms)?
        .chars()
        .take(16)
        .collect::<String>()
        .replacen('T', " ", 1))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_print_as_javascript() {
        for (x, s) in [
            (4.0, "4"),
            (2.5, "2.5"),
            (0.1, "0.1"),
            (-3.25, "-3.25"),
            (1e21, "1e+21"),
            (1e20, "100000000000000000000"),
            (1.5e-7, "1.5e-7"),
            (0.000001, "0.000001"),
            (123456789.125, "123456789.125"),
            (1.7976931348623157e308, "1.7976931348623157e+308"),
        ] {
            assert_eq!(num_string(x), s);
        }
    }

    #[test]
    fn texts_read_as_javascript_numbers() {
        let n = |s: &str| to_number(Some(&Value::String(s.into())));
        for (s, x) in [
            (" 12 ", 12.0),
            ("", 0.0),
            (
                "
", 0.0,
            ),
            ("+1.5", 1.5),
            ("-.5", -0.5),
            ("5.", 5.0),
            ("1e3", 1000.0),
            ("-Infinity", f64::NEG_INFINITY),
        ] {
            assert_eq!(n(s), Ok(x), "{s:?}");
        }
        for s in ["1,5", "e5", ".", "1e", "inf", "nan", "1 2", "+-1"] {
            assert!(n(s).is_ok_and(f64::is_nan), "{s:?}");
        }
        assert!(n("0x10").is_err());
        assert_eq!(to_number(None).map(f64::is_nan), Ok(true));
        assert_eq!(to_number(Some(&Value::Null)), Ok(0.0));
    }

    #[test]
    fn dates_print_as_javascript() {
        assert_eq!(iso_string(0.0).as_deref(), Ok("1970-01-01T00:00:00.000Z"));
        assert_eq!(
            minute(1_704_067_200_000.0 + 8.0 * 3_600_000.0).as_deref(),
            Ok("2024-01-01 08:00")
        );
        assert_eq!(iso_string(-1.0).as_deref(), Ok("1969-12-31T23:59:59.999Z"));
        assert_eq!(
            iso_of_day(1_721_001_600_000.0, 2.0).as_deref(),
            Ok("2024-07-17")
        );
        assert!(iso_string(9e15).is_err());
        assert_eq!(round(2.5), 3.0);
        assert_eq!(round(-2.5), -2.0);
    }
}
