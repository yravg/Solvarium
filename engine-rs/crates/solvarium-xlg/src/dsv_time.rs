//! The minute clock of the DSV book cores (XLG-20..59), ported from `app/src/analysis/xlg/dsvTime.js` (`tmin`, `fmtMin`), plus the
//! JSON plumbing the other `dsv_*` modules share: every core takes its JavaScript arguments as one JSON list and returns the JSON the
//! JavaScript returns (a `Map` as a list of `[key, value]` entries, a `Set` as a list, a callback as the table it reads).
//!
//! Every moment is an integer count of minutes since 1970-01-01 00:00 UTC. A value the JavaScript would coerce (a text where a number is
//! read) is refused here, so the caller answers with the JavaScript function.

use serde_json::{Map, Value};
use solvarium_fields::js;

/// Minutes in a day.
pub const MIN_DAY: f64 = 1440.0;
const MON: [&str; 12] = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/// A core's result: the JSON the JavaScript returns, or the text it throws (or why the input is refused).
pub type Out = Result<Value, String>;

/// Argument `i` of the argument list (undefined = `None`).
pub(crate) fn arg(args: &Value, i: usize) -> Option<&Value> {
    args.as_array().and_then(|a| a.get(i))
}

/// Property `k` of an object (undefined = `None`).
pub(crate) fn get<'a>(v: Option<&'a Value>, k: &str) -> Option<&'a Value> {
    v.and_then(|o| o.as_object()).and_then(|o| o.get(k))
}

/// A number as JSON: an integer when it is one, `null` for NaN / Infinity (what `JSON.stringify` writes).
pub(crate) fn num(x: f64) -> Value {
    if !x.is_finite() {
        return Value::Null;
    }
    if x.fract() == 0.0 && x.abs() < 9.007_199_254_740_992e15 {
        #[allow(clippy::cast_possible_truncation, reason = "integral and below 2^53")]
        return Value::from(x as i64);
    }
    serde_json::Number::from_f64(x).map_or(Value::Null, Value::Number)
}

/// A number property that must be a number.
pub(crate) fn f(v: Option<&Value>, what: &str) -> Result<f64, String> {
    v.and_then(Value::as_f64)
        .ok_or_else(|| format!("{what} is not a number"))
}

/// A property read with `x == null` checks: `None` for undefined / null, else a number (anything else refused).
pub(crate) fn of(v: Option<&Value>, what: &str) -> Result<Option<f64>, String> {
    match v {
        None | Some(Value::Null) => Ok(None),
        Some(x) => x
            .as_f64()
            .map(Some)
            .ok_or_else(|| format!("{what} is not a number")),
    }
}

/// A list argument or property.
pub(crate) fn list<'a>(v: Option<&'a Value>, what: &str) -> Result<&'a Vec<Value>, String> {
    v.and_then(Value::as_array)
        .ok_or_else(|| format!("{what} is not a list"))
}

/// An object argument or property.
pub(crate) fn obj<'a>(v: Option<&'a Value>, what: &str) -> Result<&'a Map<String, Value>, String> {
    v.and_then(Value::as_object)
        .ok_or_else(|| format!("{what} is not an object"))
}

/// `String(v)`: undefined and null spelled out, a list or an object refused.
pub(crate) fn s(v: Option<&Value>) -> Result<String, String> {
    match v {
        None => Ok("undefined".into()),
        Some(x) => js::string_of(x).map_err(|e| e.0),
    }
}

/// `String(v ?? '')`.
pub(crate) fn s0(v: Option<&Value>) -> Result<String, String> {
    js::join_part(v).map_err(|e| e.0)
}

/// `Number.prototype.toString()`.
pub(crate) fn ns(x: f64) -> String {
    js::num_string(x)
}

/// `a === b` of two primitives.
pub(crate) fn same(a: Option<&Value>, b: Option<&Value>) -> bool {
    js::strict_eq(a, b)
}

/// The entry of `key` in a JS `Map` written as `[[key, value], ...]` (the last one wins, as `new Map(entries)` keeps it).
#[allow(dead_code, reason = "read by the dsv_log / dsv_dash ports")]
pub(crate) fn map_get<'a>(entries: &'a [Value], key: Option<&Value>) -> Option<&'a Value> {
    entries.iter().rev().find_map(|e| {
        let kv = e.as_array()?;
        (js::strict_eq(kv.first(), key)
            || (key.is_none() && kv.first().is_some_and(Value::is_null)))
        .then(|| kv.get(1))
        .flatten()
    })
}

/// JavaScript's WhiteSpace and LineTerminator (what `trim` and `\s` match).
pub(crate) fn space(c: char) -> bool {
    matches!(c, '\u{9}'..='\u{d}' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'..='\u{200a}' | '\u{2028}' | '\u{2029}' | '\u{202f}' | '\u{205f}' | '\u{3000}' | '\u{feff}')
}

/// `s.trim()`.
pub(crate) fn trim(s: &str) -> &str {
    s.trim_matches(space)
}

/// `String(t ?? '').toLowerCase().replace(/\s+/g, ' ').trim()`.
pub(crate) fn norm(t: Option<&Value>) -> Result<String, String> {
    let low = s0(t)?.to_lowercase();
    let mut out = String::new();
    let mut gap = false;
    for c in low.chars() {
        if space(c) {
            gap = true;
            continue;
        }
        if gap && !out.is_empty() {
            out.push(' ');
        }
        gap = false;
        out.push(c);
    }
    Ok(out)
}

/// JavaScript's ToNumber of undefined (NaN), null (0) or a number; any other value is refused.
pub(crate) fn jn(v: Option<&Value>, what: &str) -> Result<f64, String> {
    match v {
        None => Ok(f64::NAN),
        Some(Value::Null) => Ok(0.0),
        Some(x) => x.as_f64().ok_or_else(|| format!("{what} is not a number")),
    }
}

/// A `Map` / `Set` key for a primitive (SameValueZero: a number and a text never meet).
pub(crate) fn key(v: Option<&Value>) -> String {
    match v {
        None => "u".into(),
        Some(Value::Number(n)) => format!("n{}", ns(n.as_f64().unwrap_or(f64::NAN))),
        Some(Value::String(t)) => format!("s{t}"),
        Some(x) => format!("o{x}"),
    }
}

/// Inserts `k` when the value is defined (JSON.stringify drops an undefined property).
pub(crate) fn put(m: &mut Map<String, Value>, k: &str, v: Option<&Value>) {
    if let Some(v) = v {
        m.insert(k.into(), v.clone());
    }
}

/// `Math.round`.
pub(crate) fn round(x: f64) -> f64 {
    js::round(x)
}

/// UTC parts (year, month 1-12, day, hours, minutes) of a minute count; NaN or outside the Date range is refused (JS gives NaN parts).
pub(crate) fn parts(min: f64) -> Result<(i64, i64, i64, i64, i64), String> {
    let ms = min * 60000.0;
    if ms.is_nan() || ms.abs() > 8.64e15 {
        return Err("a moment outside the JavaScript Date range".into());
    }
    #[allow(clippy::cast_possible_truncation, reason = "bounded by 8.64e15 above")]
    let t = ms.trunc() as i64;
    let (days, in_day) = (t.div_euclid(86_400_000), t.rem_euclid(86_400_000));
    let (y, m, d) = civil(days);
    Ok((y, m, d, in_day / 3_600_000, in_day / 60_000 % 60))
}

/// Days since 1970-01-01 to (year, month 1-12, day)
fn civil(days: i64) -> (i64, i64, i64) {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (yoe + era * 400 + i64::from(m <= 2), m, d)
}

/// (year, month 1-12, day) to days since 1970-01-01
fn days_from(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * ((m + 9) % 12) + 2) / 5 + d - 1;
    era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719_468
}

/// `Date.UTC(y, m0, d) / 60000` for integer parts: the month and day overflow into the next year / month, and a year 0..99 is 1900 + y.
pub(crate) fn utc_min(y: i64, m0: i64, d: i64) -> i64 {
    let y = if (0..=99).contains(&y) { 1900 + y } else { y };
    let (y, m) = (y + m0.div_euclid(12), m0.rem_euclid(12) + 1);
    (days_from(y, m, 1) + d - 1) * 1440
}

/// `new Date(min * 60000).toISOString()` cut to `n` characters.
pub(crate) fn iso(min: f64, n: usize) -> Result<String, String> {
    js::iso_string(min * 60000.0)
        .map(|t| t.chars().take(n).collect())
        .map_err(|e| e.0)
}

fn digits(b: &[u8]) -> Option<i64> {
    (!b.is_empty() && b.iter().all(u8::is_ascii_digit))
        .then(|| b.iter().fold(0, |n, c| n * 10 + i64::from(c - b'0')))
}

/// `tmin(text)`: 'YYYY-MM-DD HH:MM' (a 'T' instead of the space) or 'YYYY-MM-DD' to minutes; throws `not a date (YYYY-MM-DD HH:MM): <text>`.
pub fn tmin(text: Option<&Value>) -> Result<f64, String> {
    let t = s(text)?;
    let bad = || format!("not a date (YYYY-MM-DD HH:MM): {t}");
    let b = t.as_bytes();
    if !(b.len() == 10 || (b.len() == 16 && (b[10] == b' ' || b[10] == b'T') && b[13] == b':'))
        || b[4] != b'-'
        || b[7] != b'-'
    {
        return Err(bad());
    }
    let p = |i: usize, n: usize| b.get(i..i + n).and_then(digits);
    let (Some(y), Some(m), Some(d)) = (p(0, 4), p(5, 2), p(8, 2)) else {
        return Err(bad());
    };
    let (h, mi) = if b.len() == 16 {
        match (p(11, 2), p(14, 2)) {
            (Some(h), Some(mi)) => (h, mi),
            _ => return Err(bad()),
        }
    } else {
        (0, 0)
    };
    #[allow(clippy::cast_precision_loss, reason = "a few digits")]
    let min = (utc_min(y, m - 1, d) + h * 60 + mi) as f64;
    if parts(min)?.2 != d {
        return Err(bad());
    }
    Ok(min)
}

fn p2(n: i64) -> String {
    format!("{n:02}")
}

/// `fmtMin(min, { year, time })`: '14-Feb 06:00' (the book's style), '14-Feb-26 06:00' with the year, '' for a non-number.
pub fn fmt_min(min: Option<&Value>, year: bool, time: bool) -> Result<String, String> {
    let Some(m) = min.and_then(Value::as_f64) else {
        return Ok(String::new());
    };
    let (y, mo, d, h, mi) = parts(m)?;
    let mon = usize::try_from(mo - 1)
        .ok()
        .and_then(|i| MON.get(i))
        .ok_or("month")?;
    let mut day = format!("{}-{mon}", p2(d));
    if year {
        day.push('-');
        day.extend(y.to_string().chars().skip(2));
    }
    Ok(if time {
        format!("{day} {}:{}", p2(h), p2(mi))
    } else {
        day
    })
}

/// The `{ year, time }` options of `fmtMin` (defaults false / true); null is refused (JS throws destructuring it).
pub(crate) fn fmt_opts(o: Option<&Value>) -> Result<(bool, bool), String> {
    if o.is_some_and(Value::is_null) {
        return Err("Cannot read properties of null (reading 'year')".into());
    }
    let flag = |k, d| get(o, k).map_or(d, |v| js::truthy(Some(v)));
    Ok((flag("year", false), flag("time", true)))
}

/// `dsvTime.js` by name: `tmin(text)`, `fmtMin(min, opts)`.
pub(crate) fn call(name: &str, a: &Value) -> Option<Out> {
    Some(match name {
        "tmin" => tmin(arg(a, 0)).map(num),
        "fmtMin" => {
            fmt_opts(arg(a, 1)).and_then(|(y, t)| fmt_min(arg(a, 0), y, t).map(Value::from))
        }
        _ => return None,
    })
}
