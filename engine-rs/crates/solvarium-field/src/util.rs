//! Day and clock helpers = `app/src/analysis/xlg/fieldUtil.js` (`dayNo`, `isoOf`, `clock`, `span`, `moment`, `momentIso`,
//! `atMoment`, `h2`, `r1`). Days are ISO `YYYY-MM-DD` (days since 1970-01-01), clock times minutes of the day (0..1440), moments
//! minutes since 1970-01-01 00:00. Not ported: `textDate` and `dm` (the windows' text input stays JS).

use crate::FieldError;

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

/// Digits of `s[a..b]` (all ASCII digits, checked by the caller)
fn digits(s: &[u8], a: usize, b: usize) -> i64 {
    s.get(a..b)
        .unwrap_or_default()
        .iter()
        .fold(0, |n, c| n * 10 + i64::from(c - b'0'))
}

/// `YYYY-MM-DD` shape (ASCII digits and dashes)
fn iso_shape(b: &[u8]) -> bool {
    b.len() == 10
        && b.iter().enumerate().all(|(i, c)| {
            if i == 4 || i == 7 {
                *c == b'-'
            } else {
                c.is_ascii_digit()
            }
        })
}

/// `'2026-02-13'` -> days since 1970-01-01, as JS `Date.UTC` reads it (years 0-99 are 1900-1999, so they fail the round trip).
///
/// # Errors
/// [`FieldError::NotADate`] for anything that is not a real date written back the same way.
pub fn day_no(iso: &str) -> Result<i64, FieldError> {
    let b = iso.as_bytes();
    if !iso_shape(b) {
        return Err(FieldError::NotADate(iso.to_owned()));
    }
    let (y, mo, d) = (digits(b, 0, 4), digits(b, 5, 7), digits(b, 8, 10));
    let y = if (0..=99).contains(&y) { y + 1900 } else { y };
    let m0 = mo - 1;
    let n = days_from_civil(y + m0.div_euclid(12), m0.rem_euclid(12) + 1, 1) + d - 1;
    if iso_of(n) == iso {
        Ok(n)
    } else {
        Err(FieldError::NotADate(iso.to_owned()))
    }
}

/// Days since 1970-01-01 -> `new Date(n * 86400000).toISOString().slice(0, 10)` (years past 9999 in the 6-digit form)
pub fn iso_of(n: i64) -> String {
    let (y, m, d) = civil_from_days(n);
    let s = if (0..=9999).contains(&y) {
        format!("{y:04}-{m:02}-{d:02}")
    } else {
        format!(
            "{}{:06}-{m:02}-{d:02}",
            if y < 0 { '-' } else { '+' },
            y.abs()
        )
    };
    s.chars().take(10).collect()
}

/// `'hh:mm'` or `'hh.mm'` (00:00..24:00, spaces around allowed) -> minutes of the day, else None
pub fn clock(s: &str) -> Option<i64> {
    let b = s.trim().as_bytes();
    let sep = b.iter().position(|c| *c == b':' || *c == b'.')?;
    let (h, m) = (b.get(..sep)?, b.get(sep + 1..)?);
    if !(1..=2).contains(&h.len()) || m.len() != 2 || !h.iter().chain(m).all(u8::is_ascii_digit) {
        return None;
    }
    let (h, m) = (digits(h, 0, h.len()), digits(m, 0, 2));
    let v = h * 60 + m;
    (m < 60 && v <= 1440).then_some(v)
}

/// Minutes between two clock times; a `to` at or before `from` runs past midnight (21:00 - 06:00 = 9 h)
pub fn span(from: &str, to: &str) -> Option<i64> {
    let (a, b) = (clock(from)?, clock(to)?);
    Some(if b > a { b - a } else { b + 1440 - a })
}

/// Moment of a day and a minute of the day
///
/// # Errors
/// [`FieldError::NotADate`] as [`day_no`].
pub fn moment(iso: &str, min: i64) -> Result<i64, FieldError> {
    Ok(day_no(iso)? * 1440 + min)
}

/// Moment -> `'2026-02-04 06:00'`
pub fn moment_iso(t: i64) -> String {
    let d = t.div_euclid(1440);
    let m = t - d * 1440;
    format!("{} {:02}:{:02}", iso_of(d), m / 60, m % 60)
}

/// `'2026-02-04 06:00'` (or `T`, or a bare day = 00:00) -> moment in minutes, else None
pub fn at_moment(s: &str) -> Option<i64> {
    let t = s.trim();
    let b = t.as_bytes();
    let day = b.get(..10).filter(|d| iso_shape(d))?;
    let c = match b.get(10..)? {
        [] => 0,
        [sep, rest @ ..]
            if (*sep == b' ' || *sep == b'T')
                && rest.iter().all(|c| c.is_ascii_digit() || *c == b':') =>
        {
            clock(t.get(11..)?)?
        }
        _ => return None,
    };
    moment(std::str::from_utf8(day).ok()?, c).ok()
}

/// `Math.round(x)`
fn js_round(x: f64) -> f64 {
    (x + 0.5).floor()
}

/// Minutes -> hours to 2 decimals, as the books print them
pub fn h2(min: f64) -> f64 {
    js_round(min / 60.0 * 100.0) / 100.0
}

/// To 1 decimal
pub fn r1(x: f64) -> f64 {
    js_round(x * 10.0) / 10.0
}
