//! Contract completion dates (RS-XLG.8): `app/src/analysis/xlg/cdRules.js` (`edate`, `cdFromNtp`, `ntpChain`, `timeToCd`) and the pure
//! part of `app/src/io/xlsxCdBook.js` `readCdBook` (cells in, NTP groups out). Same JSON in and out, same error texts; golden-tested
//! against the JS (`golden/xlg-cd.json`). Dates are ISO `YYYY-MM-DD` calendar days, never working days.

use serde_json::{Map, Value, json};

use crate::{col_idx, col_name};

/// Days since 1970-01-01 of a proleptic Gregorian date
fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * ((m + 9) % 12) + 2) / 5 + d - 1;
    era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719_468
}

fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (yoe + era * 400 + i64::from(m <= 2), m, d)
}

/// `new Date(days * 86400000).toISOString().slice(0, 10)`; days may be fractional (the date of their floor)
pub(crate) fn iso_of_day(days: f64) -> Result<String, String> {
    if days.is_nan() || days.abs() > 1e8 {
        return Err("Invalid time value".into());
    }
    #[allow(clippy::cast_possible_truncation, reason = "bounded above")]
    let (y, m, d) = civil_from_days(days.floor() as i64);
    let s = if (0..=9999).contains(&y) {
        format!("{y:04}-{m:02}-{d:02}")
    } else {
        format!(
            "{}{:06}-{m:02}-{d:02}",
            if y < 0 { '-' } else { '+' },
            y.abs()
        )
    };
    Ok(s.chars().take(10).collect())
}

/// JS `String(n)` for the numbers these cores print
pub(crate) fn num_str(n: f64) -> String {
    if n == 0.0 { "0".into() } else { format!("{n}") }
}

/// JS `String(v)`; `None` is undefined
pub(crate) fn js_str(v: Option<&Value>) -> String {
    match v {
        None => "undefined".into(),
        Some(Value::Null) => "null".into(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => num_str(n.as_f64().unwrap_or(f64::NAN)),
        Some(Value::Bool(b)) => b.to_string(),
        Some(Value::Array(a)) => a
            .iter()
            .map(|x| {
                if x.is_null() {
                    String::new()
                } else {
                    js_str(Some(x))
                }
            })
            .collect::<Vec<_>>()
            .join(","),
        Some(Value::Object(_)) => "[object Object]".into(),
    }
}

pub(crate) fn truthy(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_f64().is_some_and(|x| x != 0.0 && !x.is_nan()),
        Some(Value::String(s)) => !s.is_empty(),
        Some(_) => true,
    }
}

/// JS `Number(v)` for cell values
pub(crate) fn js_num(v: &Value) -> f64 {
    match v {
        Value::Null => 0.0,
        Value::Bool(b) => f64::from(u8::from(*b)),
        Value::Number(n) => n.as_f64().unwrap_or(f64::NAN),
        Value::String(s) => {
            let t = s.trim();
            if t.is_empty() {
                0.0
            } else if t
                .bytes()
                .any(|c| c.is_ascii_alphabetic() && c != b'e' && c != b'E')
            {
                f64::NAN
            } else {
                t.parse().unwrap_or(f64::NAN)
            }
        }
        _ => f64::NAN,
    }
}

/// a finite JSON number, `null` for NaN / infinity (as `JSON.stringify` writes them)
pub(crate) fn num_json(n: f64) -> Value {
    if n.is_finite() { json!(n) } else { Value::Null }
}

pub(crate) fn put(m: &mut Map<String, Value>, k: &str, v: Option<&Value>) {
    if let Some(v) = v {
        m.insert(k.into(), v.clone());
    }
}

fn days_in_month(y: i64, m: i64) -> i64 {
    let leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;
    [
        31,
        if leap { 29 } else { 28 },
        31,
        30,
        31,
        30,
        31,
        31,
        30,
        31,
        30,
        31,
    ][usize::try_from(m - 1).unwrap_or(0) % 12]
}

/// `checkIso`: the date of a `YYYY-MM-DD` that exists, as days since 1970
fn check_iso(v: Option<&Value>, what: &str) -> Result<i64, String> {
    let s = js_str(v);
    let b = s.as_bytes();
    let shape = b.len() == 10
        && b.iter().enumerate().all(|(i, c)| {
            if i == 4 || i == 7 {
                *c == b'-'
            } else {
                c.is_ascii_digit()
            }
        });
    let num = |r: std::ops::Range<usize>| s.get(r).and_then(|x| x.parse::<i64>().ok()).unwrap_or(0);
    let (y, m, d) = (num(0..4), num(5..7), num(8..10));
    if shape && (1..=12).contains(&m) && d >= 1 && d <= days_in_month(y, m) {
        Ok(days_from_civil(y, m, d))
    } else {
        Err(format!("{what}: not a date (YYYY-MM-DD): {s}"))
    }
}

fn check_int(v: Option<&Value>, what: &str) -> Result<f64, String> {
    match v.and_then(Value::as_f64) {
        Some(n) if n.is_finite() && n.fract() == 0.0 => Ok(n),
        _ => Err(format!("{what}: not a whole number: {}", js_str(v))),
    }
}

pub(crate) fn edate_v(iso: Option<&Value>, months: Option<&Value>) -> Result<String, String> {
    let (y, m, d) = civil_from_days(check_iso(iso, "edate")?);
    let k = check_int(months, "edate months")?;
    #[allow(clippy::cast_precision_loss, reason = "years 0-9999")]
    let idx = (y * 12 + m - 1) as f64 + k;
    let y2 = (idx / 12.0).floor();
    if !(0.0..=9999.0).contains(&y2) {
        return Err(format!(
            "edate: {} + {} months is outside the years 0000-9999",
            js_str(iso),
            num_str(k)
        ));
    }
    #[allow(clippy::cast_possible_truncation, reason = "checked to 0-9999 above")]
    let (y2, m2) = (y2 as i64, (idx - y2 * 12.0) as i64 + 1);
    Ok(format!(
        "{y2:04}-{m2:02}-{:02}",
        d.min(days_in_month(y2, m2))
    ))
}

/// `edate({ iso, months })`: Excel EDATE, the same day number `months` later clamped to the month end (31 Jan + 1 m = 28 / 29 Feb)
///
/// # Errors
/// A date that does not exist, a non-integer month, or a result outside the years 0000-9999 (the JS texts).
pub fn edate(input: &Value) -> Result<Value, String> {
    edate_v(input.get("iso"), input.get("months")).map(Value::String)
}

/// `EDATE(serial, months)` of the workbook evaluator: `None` is `#NUM!` (serial below 1, a date outside 0000-9999, a result before serial 1)
pub(crate) fn edate_serial(d: f64, m: f64) -> Option<f64> {
    if d.is_nan() || d < 1.0 {
        return None;
    }
    let iso = iso_of_day(d.floor() - 25569.0).ok()?;
    let m = m.trunc();
    if !m.is_finite() {
        return None;
    }
    let out = check_iso(
        Some(&json!(edate_v(Some(&json!(iso)), Some(&json!(m))).ok()?)),
        "",
    )
    .ok()?;
    #[allow(clippy::cast_precision_loss, reason = "years 0-9999")]
    let s = (out + 25569) as f64;
    (s >= 1.0).then_some(s)
}

/// `daysBetween(a, b)`: calendar days from a to b (b is checked first, as in the JS)
pub(crate) fn days_between(a: Option<&Value>, b: Option<&Value>) -> Result<i64, String> {
    let tb = check_iso(b, "daysBetween")?;
    Ok(tb - check_iso(a, "daysBetween")?)
}

pub(crate) fn iso_add_days(start: &str, days: f64) -> Result<String, String> {
    let t = check_iso(Some(&json!(start)), "").map_err(|_| "Invalid time value".to_string())?;
    #[allow(clippy::cast_precision_loss, reason = "years 0-9999")]
    iso_of_day(t as f64 + days)
}

/// The CD book's adjustment columns O-X (`DEFAULT_ADJ`): `{ code: { label, days, unit } }`
#[must_use]
pub fn default_adj() -> Value {
    json!({
        "O": { "label": "Further platform", "days": 15, "unit": "platform" },
        "P": { "label": "Pipeline longer than 7 km", "days": 1, "unit": "km over 7" },
        "Q": { "label": "Topside reuse", "days": 7, "unit": "each" },
        "R": { "label": "Total reuse", "days": 14, "unit": "each" },
        "S": { "label": "WYE / PLEM", "days": 7, "unit": "each" },
        "T": { "label": "Post-installed riser", "days": 4, "unit": "each" },
        "U": { "label": "Tie-in spool", "days": 1, "unit": "each" },
        "V": { "label": "Cold cut and mechanical flange", "days": 3, "unit": "location" },
        "W": { "label": "Stand-alone pipeline and tie-in", "days": 1, "unit": "km" },
        "X": { "label": "Pipeline and tie-in testing", "days": 6, "unit": "each" },
    })
}

pub(crate) fn list(v: Option<&Value>) -> &[Value] {
    v.and_then(Value::as_array).map_or(&[], Vec::as_slice)
}

fn item_terms(items: Option<&Value>, catalogue: &Value, cd: &str) -> Result<Vec<Value>, String> {
    list(items)
        .iter()
        .map(|it| {
            let code = it.get("code");
            let rule = catalogue
                .get(js_str(code))
                .filter(|r| truthy(Some(r)))
                .ok_or_else(|| format!("unknown adjustment code: {}", js_str(code)))?;
            let qty = check_int(it.get("qty"), &format!("{} quantity", js_str(code)))?;
            let struck = truthy(it.get("struck"));
            let per = rule.get("days").map_or(f64::NAN, js_num);
            let mut t = Map::new();
            t.insert("cd".into(), json!(cd));
            put(&mut t, "label", rule.get("label"));
            let platform = it.get("platform").filter(|p| truthy(Some(p)));
            t.insert(
                "platform".into(),
                platform.cloned().unwrap_or_else(|| json!("")),
            );
            put(&mut t, "code", code);
            put(&mut t, "qty", it.get("qty"));
            t.insert(
                "days".into(),
                if struck {
                    json!(0)
                } else {
                    num_json(qty * per)
                },
            );
            if struck {
                put(&mut t, "struck", it.get("struck"));
            }
            t.insert("counted".into(), json!(!struck));
            Ok(Value::Object(t))
        })
        .collect()
}

fn ext_terms(exts: Option<&Value>, cd: &str) -> Result<Vec<Value>, String> {
    list(exts)
        .iter()
        .filter(|x| x.get("cd").and_then(Value::as_str) == Some(cd))
        .map(|x| {
            let days = check_int(x.get("days"), &format!("{} days", js_str(x.get("id"))))?;
            let counted = x.get("status").and_then(Value::as_str) == Some("approved");
            let mut t = Map::new();
            t.insert("cd".into(), json!(cd));
            put(&mut t, "label", x.get("id"));
            t.insert("platform".into(), json!(""));
            t.insert("code".into(), json!("EXT"));
            t.insert("qty".into(), json!(1));
            t.insert("days".into(), json!(if counted { days } else { 0.0 }));
            put(&mut t, "status", x.get("status"));
            t.insert("counted".into(), json!(counted));
            Ok(Value::Object(t))
        })
        .collect()
}

fn sum(terms: &[Value]) -> f64 {
    terms
        .iter()
        .map(|t| t.get("days").and_then(Value::as_f64).unwrap_or(f64::NAN))
        .sum()
}

/// `cdFromNtp(ntp, catalogue)`: base = EDATE(effective, months); CD1 = base + first-platform items + approved CD1 extensions;
/// CD2 = CD1 + further items + approved CD2 extensions. Out: `{ base, cd1, cd2, terms }`.
///
/// # Errors
/// A bad date, a non-integer month, quantity or extension, an unknown adjustment code (the JS texts).
pub fn cd_from_ntp(ntp: &Value, catalogue: &Value) -> Result<Value, String> {
    let base = edate_v(ntp.get("effective"), ntp.get("months"))?;
    let mut t1 = item_terms(ntp.get("first"), catalogue, "CD1")?;
    t1.extend(ext_terms(ntp.get("extensions"), "CD1")?);
    let mut t2 = item_terms(ntp.get("further"), catalogue, "CD2")?;
    t2.extend(ext_terms(ntp.get("extensions"), "CD2")?);
    let cd1 = iso_add_days(&base, sum(&t1))?;
    let cd2 = iso_add_days(&cd1, sum(&t2))?;
    t1.extend(t2);
    Ok(json!({ "base": base, "cd1": cd1, "cd2": cd2, "terms": t1 }))
}

/// `ntpChain(ntps)` in sequence order: each computed effective date = previous computed + previous interval.
/// Out: `[{ id, stated, computed, delta, interval }]`.
///
/// # Errors
/// A bad stated date, a non-integer interval, a first NTP without a stated date (the JS texts).
pub fn ntp_chain(ntps: &Value) -> Result<Value, String> {
    let mut out = Vec::new();
    let mut next: Option<String> = None;
    for n in list(Some(ntps)) {
        let id = js_str(n.get("id"));
        let interval = match n.get("interval") {
            Some(Value::Array(a)) => a
                .iter()
                .map(|t| t.get("days").and_then(Value::as_f64).unwrap_or(f64::NAN))
                .sum(),
            iv => check_int(iv, &format!("{id} interval"))?,
        };
        let stated = n.get("stated").filter(|s| truthy(Some(s)));
        if stated.is_some() {
            check_iso(stated, &format!("{id} stated"))?;
        }
        let computed = match (&next, stated) {
            (Some(c), _) => c.clone(),
            (None, Some(s)) => js_str(Some(s)),
            (None, None) => {
                return Err(format!(
                    "{id}: the first NTP of a chain needs a stated effective date"
                ));
            }
        };
        let delta = match stated {
            Some(s) => json!(days_between(Some(&json!(computed)), Some(s))?),
            None => Value::Null,
        };
        let mut row = Map::new();
        put(&mut row, "id", n.get("id"));
        row.insert("stated".into(), stated.cloned().unwrap_or(Value::Null));
        row.insert("computed".into(), json!(computed));
        row.insert("delta".into(), delta);
        row.insert("interval".into(), num_json(interval));
        out.push(Value::Object(row));
        next = Some(iso_add_days(&computed, interval)?);
    }
    Ok(Value::Array(out))
}

/// `timeToCd({ start, required, dataDate, progress?, actual?, forecasts? })`
/// -> `{ left, used, progress, band, forecasts: [{ source, finish, stamp, float }] }`
///
/// # Errors
/// A bad date, or `required` not after `start` (the JS texts).
pub fn time_to_cd(input: &Value) -> Result<Value, String> {
    let (start, required, data) = (
        input.get("start"),
        input.get("required"),
        input.get("dataDate"),
    );
    let left = days_between(data, required)?;
    let span = days_between(start, required)?;
    if span <= 0 {
        return Err(format!(
            "timeToCd: required {} is not after start {}",
            js_str(required),
            js_str(start)
        ));
    }
    let band = if truthy(input.get("actual")) {
        "achieved"
    } else if left < 0 {
        "overdue"
    } else if left <= 30 {
        "<=30"
    } else if left <= 90 {
        "31-90"
    } else {
        ">90"
    };
    #[allow(clippy::cast_precision_loss, reason = "day counts")]
    let used = days_between(start, data)? as f64 / span as f64;
    let forecasts = list(input.get("forecasts"))
        .iter()
        .map(|f| {
            let mut row = Map::new();
            put(&mut row, "source", f.get("source"));
            put(&mut row, "finish", f.get("finish"));
            let stamp = f.get("stamp").filter(|s| truthy(Some(s)));
            row.insert("stamp".into(), stamp.cloned().unwrap_or_else(|| json!("")));
            row.insert(
                "float".into(),
                json!(days_between(f.get("finish"), required)?),
            );
            Ok(Value::Object(row))
        })
        .collect::<Result<Vec<_>, String>>()?;
    Ok(json!({
        "left": left,
        "used": used,
        "progress": input.get("progress").cloned().unwrap_or(Value::Null),
        "band": band,
        "forecasts": forecasts,
    }))
}

// ---- readCdBook (io/xlsxCdBook.js): the planner's CD book sheet, cells in, NTP groups out

/// A top-level `+` / `-` term of a K / L / M / N formula
enum Term {
    N(f64),
    Ref(String),
    Range(String, i64, String, i64),
}

pub(crate) fn is_ws(c: char) -> bool {
    c.is_whitespace() || c == '\u{feff}'
}

/// `/^\$?([A-Z]{1,3})\$?(\d+)$/` (letters upper case unless `any_case`) -> (letters, digits)
fn cell_parts(t: &str, any_case: bool) -> Option<(String, String)> {
    let t = t.strip_prefix('$').unwrap_or(t);
    let n = t
        .bytes()
        .take_while(|c| {
            if any_case {
                c.is_ascii_alphabetic()
            } else {
                c.is_ascii_uppercase()
            }
        })
        .count();
    if !(1..=3).contains(&n) {
        return None;
    }
    let (col, rest) = t.split_at(n);
    let row = rest.strip_prefix('$').unwrap_or(rest);
    (!row.is_empty() && row.bytes().all(|c| c.is_ascii_digit()))
        .then(|| (col.to_string(), row.to_string()))
}

fn term(t: &str, sign: f64) -> Option<(f64, Term)> {
    let (int, frac) = t.split_once('.').unwrap_or((t, "1"));
    let digits = |s: &str| !s.is_empty() && s.bytes().all(|c| c.is_ascii_digit());
    if digits(int) && digits(frac) {
        return Some((sign, Term::N(t.parse().ok()?)));
    }
    if let Some((c, r)) = cell_parts(t, false) {
        return Some((sign, Term::Ref(c + &r)));
    }
    let inner = t
        .get(..4)
        .filter(|p| p.eq_ignore_ascii_case("SUM("))
        .and_then(|_| t.get(4..)?.strip_suffix(')'))?;
    let (a, b) = inner.split_once(':')?;
    let ((c1, r1), (c2, r2)) = (cell_parts(a, true)?, cell_parts(b, true)?);
    Some((
        sign,
        Term::Range(c1, r1.parse().ok()?, c2, r2.parse().ok()?),
    ))
}

/// `terms(f)`: `'=G26+P26+S26+12'` split into signed terms, `None` when one is not a ref, `SUM(range)` or a number
fn terms(f: &str) -> Option<Vec<(f64, Term)>> {
    let src: Vec<char> = f
        .strip_prefix('=')
        .unwrap_or(f)
        .chars()
        .filter(|c| !is_ws(*c))
        .collect();
    let (mut out, mut depth, mut start, mut sign) = (Vec::new(), 0_i64, 0, 1.0);
    for i in 0..=src.len() {
        let ch = src.get(i).copied();
        match ch {
            Some('(') => depth += 1,
            Some(')') => depth -= 1,
            _ => {}
        }
        let split = matches!(ch, Some('+' | '-')) && depth == 0 && i > 0;
        if ch.is_none() || split {
            let t: String = src.get(start..i)?.iter().collect();
            out.push(term(&t, sign)?);
            sign = if ch == Some('-') { -1.0 } else { 1.0 };
            start = i + 1;
        } else if i == 0 && ch == Some('-') {
            sign = -1.0;
            start = 1;
        }
    }
    Some(out)
}

fn cells_of(t: &Term) -> Vec<String> {
    match t {
        Term::Ref(r) => vec![r.clone()],
        Term::Range(c1, r1, c2, r2) => {
            let (a, b) = (
                i64::try_from(col_idx(c1)).unwrap_or(0),
                i64::try_from(col_idx(c2)).unwrap_or(0),
            );
            (*r1..=*r2)
                .flat_map(|r| (a..=b).map(move |c| format!("{}{r}", col_name(c))))
                .collect()
        }
        Term::N(_) => Vec::new(),
    }
}

/// `+ref.match(/\d+/)[0]`
fn row_of(r: &str) -> Option<i64> {
    let d: String = r
        .chars()
        .skip_while(|c| !c.is_ascii_digit())
        .take_while(char::is_ascii_digit)
        .collect();
    d.parse().ok()
}

fn word(c: Option<char>) -> bool {
    c.is_some_and(|c| c.is_ascii_alphanumeric() || c == '_')
}

/// `/(^|[^\d.])<n>\s*days?\b/i` with `.` of `<n>` matching any character but a line end, as the JS builds it
fn says_days(s: &str, n: &str) -> bool {
    let c: Vec<char> = s.chars().collect();
    let pat: Vec<char> = n.chars().collect();
    let at = |i: usize| c.get(i).copied();
    let rest = |mut i: usize| {
        for p in &pat {
            match at(i) {
                Some(x)
                    if (*p == '.' && !matches!(x, '\n' | '\r' | '\u{2028}' | '\u{2029}'))
                        || x == *p =>
                {
                    i += 1
                }
                _ => return false,
            }
        }
        while at(i).is_some_and(is_ws) {
            i += 1;
        }
        if !(0..3).all(|k| at(i + k).map(|x| x.to_ascii_lowercase()) == "day".chars().nth(k)) {
            return false;
        }
        i += 3;
        let b = |j: usize| word(at(j - 1)) != word(at(j));
        (at(i).is_some_and(|x| x.eq_ignore_ascii_case(&'s')) && b(i + 1)) || b(i)
    };
    (0..=c.len()).any(|q| {
        (q == 0 && rest(0)) || at(q).is_some_and(|x| !x.is_ascii_digit() && x != '.') && rest(q + 1)
    })
}

/// `/\b(?:CO|COP|VO|INS|EOT)-\d+/.exec(s)[0]`
fn named_change(s: &str) -> Option<String> {
    let c: Vec<char> = s.chars().collect();
    (0..c.len()).find_map(|p| {
        if word(p.checked_sub(1).and_then(|q| c.get(q).copied())) || !word(c.get(p).copied()) {
            return None;
        }
        ["CO", "COP", "VO", "INS", "EOT"].iter().find_map(|w| {
            let w: Vec<char> = w.chars().collect();
            let e = p + w.len();
            if c.get(p..e)? != w.as_slice() || c.get(e) != Some(&'-') {
                return None;
            }
            let d = c[e + 1..].iter().take_while(|x| x.is_ascii_digit()).count();
            (d > 0).then(|| c[p..e + 1 + d].iter().collect())
        })
    })
}

/// `/EDATE\(\s*\$?D\$?\d+\s*,\s*(-?\d+)\s*\)/i` on the G formula -> months
fn edate_months(f: &str) -> Option<f64> {
    let c: Vec<char> = f.chars().collect();
    let m = |p: usize| -> Option<f64> {
        let mut i = p;
        let lit = |i: &mut usize, s: &str| {
            let ok = s
                .chars()
                .enumerate()
                .all(|(k, x)| c.get(*i + k).is_some_and(|y| y.eq_ignore_ascii_case(&x)));
            if ok {
                *i += s.len();
            }
            ok
        };
        let ws = |i: &mut usize| {
            while c.get(*i).copied().is_some_and(is_ws) {
                *i += 1;
            }
        };
        let digits = |i: &mut usize| {
            let n = c[*i..].iter().take_while(|x| x.is_ascii_digit()).count();
            *i += n;
            n > 0
        };
        if !lit(&mut i, "EDATE(") {
            return None;
        }
        ws(&mut i);
        lit(&mut i, "$");
        if !lit(&mut i, "D") {
            return None;
        }
        lit(&mut i, "$");
        if !digits(&mut i) {
            return None;
        }
        ws(&mut i);
        if !lit(&mut i, ",") {
            return None;
        }
        ws(&mut i);
        let s = i;
        lit(&mut i, "-");
        if !digits(&mut i) {
            return None;
        }
        let v: String = c[s..i].iter().collect();
        ws(&mut i);
        lit(&mut i, ")").then(|| v.parse().ok())?
    };
    (0..c.len()).find_map(m)
}

/// `iso(s)`: an Excel serial to `YYYY-MM-DD`, `null` for anything but a positive number
fn serial_iso(v: Option<&Value>) -> Result<Value, String> {
    match v.and_then(Value::as_f64) {
        Some(s) if s > 0.0 => Ok(json!(iso_of_day(s.floor() - 25569.0)?)),
        _ => Ok(Value::Null),
    }
}

struct Sheet<'a> {
    at: std::collections::HashMap<&'a str, &'a Value>,
}

impl<'a> Sheet<'a> {
    fn v(&self, col: &str, r: i64) -> Option<&'a Value> {
        let c = self.at.get(format!("{col}{r}").as_str())?;
        c.get("v")
            .filter(|x| !x.is_null() && x.as_str() != Some(""))
    }
    fn f(&self, col: &str, r: i64) -> Option<&'a str> {
        self.at
            .get(format!("{col}{r}").as_str())?
            .get("f")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
    }
}

/// `readCdBook(cells, catalogue)`: cells `[{ ref, f, v }]` (dates as Excel serials) to NTP groups, each CD recomputed by
/// [`cd_from_ntp`] and compared with the book's cached value. See the JS header for the layout.
///
/// # Errors
/// A cell ref without a row number, or a date past the JS range.
pub fn read_cd_book(cells: &Value, catalogue: &Value) -> Result<Value, String> {
    let cells = list(Some(cells));
    let mut sheet = Sheet {
        at: std::collections::HashMap::new(),
    };
    let mut rows = Vec::new();
    for c in cells {
        let r = c.get("ref").and_then(Value::as_str).unwrap_or_default();
        rows.push(row_of(r).ok_or_else(|| format!("cell ref without a row number: {r}"))?);
        sheet.at.insert(r, c);
    }
    rows.sort_unstable();
    rows.dedup();
    let (mut groups, mut basis, mut in_table) = (
        Vec::<(String, String, [i64; 2], Vec<String>)>::new(),
        String::new(),
        false,
    );
    let mut open = false;
    for r in rows {
        if let Some(Value::String(a)) = sheet.v("A", r) {
            basis = a.trim().to_string();
        }
        let j = sheet.v("J", r);
        if let Some(Value::String(s)) = j
            && s.trim().to_uppercase() == "PLATFORM"
        {
            in_table = true;
            open = false;
            continue;
        }
        let Some(j) = j.filter(|_| in_table) else {
            open = false;
            continue;
        };
        if let Some(h) = sheet.v("H", r) {
            groups.push((
                basis.clone(),
                js_str(Some(h)).trim().to_string(),
                [r, r],
                Vec::new(),
            ));
            open = true;
        }
        if let (true, Some(g)) = (open, groups.last_mut()) {
            g.2[1] = r;
            g.3.push(js_str(Some(j)).trim().to_string());
        }
    }
    groups
        .into_iter()
        .map(|(basis, ntp, rows, platforms)| build(&sheet, basis, ntp, rows, platforms, catalogue))
        .collect::<Result<Vec<_>, _>>()
        .map(Value::Array)
}

fn build(
    sh: &Sheet,
    basis: String,
    ntp: String,
    [r1, r2]: [i64; 2],
    platforms: Vec<String>,
    catalogue: &Value,
) -> Result<Value, String> {
    let (mut issues, mut constants) = (Vec::<String>::new(), Vec::<Value>::new());
    let in_group = |r: &str| row_of(r).is_some_and(|r| r >= r1 && r <= r2);
    let remarks: Vec<&str> = (r1 - 1..=r2)
        .flat_map(|r| ["Y", "Z"].map(|c| sh.v(c, r).and_then(Value::as_str)))
        .flatten()
        .collect();
    let last_row = |col: &str| {
        (r1..=r2)
            .rev()
            .find(|&r| sh.v(col, r).is_some() || sh.f(col, r).is_some())
    };
    let (k_row, l_row, n_row) = (Some(r1), last_row("L"), last_row("N"));
    let m_row = last_row("M").map(|_| r1);
    let months = edate_months(sh.f("G", r1).unwrap_or_default());
    let effective = serial_iso(sh.v("D", r1))?;
    let book = json!({ "cd1": serial_iso(sh.v("K", r1))?, "cd2": match l_row { Some(r) => serial_iso(sh.v("L", r))?, None => Value::Null } });
    let stated = json!({
        "cd1": match m_row { Some(r) => serial_iso(sh.v("M", r))?, None => Value::Null },
        "cd2": match n_row { Some(r) => serial_iso(sh.v("N", r))?, None => Value::Null },
    });
    let mut parsed: Vec<(&str, Vec<(f64, Term)>)> = Vec::new();
    for (col, r) in [("K", k_row), ("L", l_row), ("M", m_row), ("N", n_row)] {
        let Some((r, fx)) = r.and_then(|r| Some((r, sh.f(col, r)?))) else {
            continue;
        };
        let Some(ts) = terms(fx) else {
            issues.push(format!("{col}{r}: formula not split ({fx})"));
            continue;
        };
        for (sign, t) in &ts {
            if let Term::N(n) = t {
                let days = sign * n;
                let name = remarks.iter().find_map(|s| {
                    if says_days(s, &num_str(*n)) {
                        named_change(s)
                    } else {
                        None
                    }
                });
                let plus = if days > 0.0 { "+" } else { "" };
                constants.push(json!({
                    "cell": format!("{col}{r}"), "days": days,
                    "id": name.clone().unwrap_or_else(|| format!("{col}{r} {plus}{}", num_str(days))),
                    "named": name.is_some(),
                }));
            } else {
                for c in cells_of(t) {
                    if !in_group(&c) {
                        issues.push(format!("{col}{r} borrows {c}"));
                    }
                }
            }
        }
        parsed.push((col, ts));
    }
    if months.is_none() {
        issues.push(format!("G{r1}: no EDATE(D, months)"));
    }
    let mut out = json!({
        "basis": basis, "ntp": ntp, "rows": [r1, r2], "platforms": platforms, "effective": effective,
        "chain": sh.f("D", r1), "interval": sh.v("E", r1).filter(|x| x.is_number()),
        "months": months.map(num_json), "book": book, "stated": stated, "engine": null, "match": null,
    });
    let finish = |mut out: Value, constants: Vec<Value>, issues: Vec<String>| {
        out["constants"] = json!(constants);
        out["issues"] = json!(issues);
        Ok(out)
    };
    let blocked = issues.iter().any(|s| s.starts_with(['K', 'L', 'G']));
    let pick = |c: &str| parsed.iter().find(|p| p.0 == c).map(|p| &p.1);
    let (Some(k), false, true) = (pick("K"), blocked, truthy(Some(&out["effective"]))) else {
        return finish(out, constants, issues);
    };
    let first = items(sh, k, &format!("G{r1}"), "CD1", catalogue, &mut issues)?;
    let further = match pick("L") {
        Some(l) => items(sh, l, &format!("K{r1}"), "CD2", catalogue, &mut issues)?,
        None => Some(Vec::new()),
    };
    let (Some(first), Some(further)) = (first, further) else {
        return finish(out, constants, issues);
    };
    let extensions: Vec<Value> = constants
        .iter()
        .filter_map(|c| {
            let cd = match c["cell"].as_str()?.chars().next()? {
                'K' => "CD1",
                'L' => "CD2",
                _ => return None,
            };
            Some(json!({ "id": c["id"], "days": c["days"], "cd": cd, "status": "approved" }))
        })
        .collect();
    let ntp = json!({ "effective": out["effective"], "months": out["months"], "first": first, "further": further, "extensions": extensions });
    let e = match cd_from_ntp(&ntp, catalogue) {
        Ok(e) => e,
        Err(m) => {
            issues.push(m);
            return finish(out, constants, issues);
        }
    };
    let has_l = pick("L").is_some();
    out["match"] =
        json!(e["cd1"] == out["book"]["cd1"] && (!has_l || e["cd2"] == out["book"]["cd2"]));
    out["engine"] = json!({ "cd1": e["cd1"], "cd2": if has_l { e["cd2"].clone() } else { Value::Null }, "terms": e["terms"] });
    finish(out, constants, issues)
}

/// The adjustment items of a K / L formula: `Ok(None)` when one is not a whole number of its column's units (an issue)
fn items(
    sh: &Sheet,
    ts: &[(f64, Term)],
    anchor: &str,
    cd: &str,
    catalogue: &Value,
    issues: &mut Vec<String>,
) -> Result<Option<Vec<Value>>, String> {
    let mut list = Vec::new();
    for (sign, t) in ts {
        for r in cells_of(t) {
            let (col, row) =
                cell_parts(&r, false).ok_or_else(|| format!("{cd} {r}: not a cell ref"))?;
            if r == anchor {
                continue;
            }
            let row: i64 = row
                .parse()
                .map_err(|_| format!("{cd} {r}: not a cell ref"))?;
            let days = sh.v(&col, row);
            if !"OPQRSTUVWX".contains(col.as_str()) {
                issues.push(format!("{cd} {r}: not an adjustment column"));
                return Ok(None);
            }
            let Some(days) = days.filter(|d| d.as_f64() != Some(0.0)) else {
                continue;
            };
            let rule = catalogue.get(&col).filter(|x| truthy(Some(x)));
            let per = rule.and_then(|x| x.get("days"));
            let qty = if truthy(per) {
                sign * js_num(days) / per.map_or(f64::NAN, js_num)
            } else {
                f64::NAN
            };
            if !(qty.is_finite() && qty.fract() == 0.0) {
                let per = if rule.is_some() {
                    js_str(per)
                } else {
                    "undefined".into()
                };
                issues.push(format!(
                    "{cd} {r}: {} d is not a whole number of {col} units ({per} d)",
                    js_str(Some(days))
                ));
                return Ok(None);
            }
            let platform = sh.v("J", row).filter(|x| truthy(Some(x)));
            list.push(json!({ "code": col, "qty": qty, "platform": platform.map_or(String::new(), |p| js_str(Some(p)).trim().to_string()) }));
        }
    }
    Ok(Some(list))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn edate_clamps_to_the_month_end() {
        let e = |iso: &str, months: i64| edate(&json!({ "iso": iso, "months": months }));
        assert_eq!(e("2024-01-31", 1), Ok(json!("2024-02-29")));
        assert_eq!(e("2025-01-31", 1), Ok(json!("2025-02-28")));
        assert_eq!(e("2024-03-31", -1), Ok(json!("2024-02-29")));
        assert!(e("2024-02-30", 1).is_err());
        assert_eq!(
            civil_from_days(days_from_civil(1899, 12, 31)),
            (1899, 12, 31)
        );
    }
}
