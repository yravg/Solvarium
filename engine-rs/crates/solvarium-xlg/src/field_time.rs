//! `analysis/xlg/fieldTime.js` (canvas rows 8-9): the time and number helpers of the HLV / PLV field books. A moment is an integer
//! of minutes since 1970-01-01 00:00 in the book's local time (no zone, no DST); a day number is `floor(minute / 1440)`.
//!
//! Every function equals its JS twin (`golden/xlg-hlv.json`). `round` / `fixed` take dp 0..=22 (JS takes any; above 22 is refused).

use std::fmt;

use serde_json::Value;

use crate::js;

/// Minutes in a day
pub const DAY: f64 = 1440.0;
const MON: [&str; 12] = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/// Refusals of fieldTime (the text is the JS Error message)
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum FieldTimeError {
    /// `toMin`: the text is not `YYYY-MM-DD[ HH:MM]`
    Format(String),
    /// `toMin`: the fields name no real date or time
    NotADate(String),
    /// Rust only: `round` / `fixed` with dp outside 0..=22
    Dp,
}

impl fmt::Display for FieldTimeError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Format(s) => write!(f, "fieldTime: '{s}' is not YYYY-MM-DD[ HH:MM]"),
            Self::NotADate(s) => write!(f, "fieldTime: '{s}' is not a date"),
            Self::Dp => write!(f, "fieldTime: dp must be a whole number from 0 to 22"),
        }
    }
}

impl std::error::Error for FieldTimeError {}

fn digits(b: &[u8]) -> Option<i64> {
    if b.is_empty() || !b.iter().all(u8::is_ascii_digit) {
        return None;
    }
    std::str::from_utf8(b).ok()?.parse().ok()
}

/// `toMin(s)`: `'YYYY-MM-DD'` or `'YYYY-MM-DD HH:MM'` (or `T`) to minutes. Years 0-99 read as 1900-1999 and a month past 12 rolls
/// into the next year, as `Date.UTC` does.
///
/// # Errors
/// [`FieldTimeError::Format`] off the pattern, [`FieldTimeError::NotADate`] for a day past the month's end or a time past 23:59.
pub fn to_min(s: Option<&Value>) -> Result<f64, FieldTimeError> {
    let text = js::jstr(s);
    let b = text.as_bytes();
    let bad = || FieldTimeError::Format(text.clone());
    if !(b.len() == 10 || b.len() == 16) || b.get(4) != Some(&b'-') || b.get(7) != Some(&b'-') {
        return Err(bad());
    }
    let part = |i: usize, j: usize| b.get(i..j).and_then(digits);
    let (y, mo, d) = (
        part(0, 4).ok_or_else(bad)?,
        part(5, 7).ok_or_else(bad)?,
        part(8, 10).ok_or_else(bad)?,
    );
    let hm = if b.len() == 16 {
        if !matches!(b.get(10), Some(b' ' | b'T')) || b.get(13) != Some(&b':') {
            return Err(bad());
        }
        Some((part(11, 13).ok_or_else(bad)?, part(14, 16).ok_or_else(bad)?))
    } else {
        None
    };
    let y = if (0..=99).contains(&y) { 1900 + y } else { y };
    let day = js::make_day(y, mo - 1, d);
    #[allow(
        clippy::cast_precision_loss,
        reason = "4-digit years: day numbers below 2^53"
    )]
    let t = day as f64 * DAY
        + hm.map_or(0.0, |(h, m)| {
            #[allow(clippy::cast_precision_loss, reason = "two digits")]
            let v = (h * 60 + m) as f64;
            v
        });
    let same_day = js::utc_min(t).is_some_and(|u| u.d == d);
    if !same_day || hm.is_some_and(|(h, m)| h > 23 || m > 59) {
        return Err(FieldTimeError::NotADate(text));
    }
    Ok(t)
}

fn d2o(v: Option<i64>) -> String {
    v.map_or_else(|| "NaN".into(), |x| js::pad2(&x.to_string()))
}

/// `isoOf(min)`: `'YYYY-MM-DD HH:MM'` (NaN fields for an invalid date)
#[must_use]
pub fn iso_of(min: f64) -> String {
    let u = js::utc_min(min);
    let y = u.map_or_else(|| "NaN".into(), |u| u.y.to_string());
    format!(
        "{y}-{}-{} {}:{}",
        d2o(u.map(|u| i64::try_from(u.mon).unwrap_or(0) + 1)),
        d2o(u.map(|u| u.d)),
        d2o(u.map(|u| u.h)),
        d2o(u.map(|u| u.mi))
    )
}

/// `fmtDay(min)`: `'01 Feb'`
#[must_use]
pub fn fmt_day(min: f64) -> String {
    let u = js::utc_min(min);
    let m = u
        .and_then(|u| MON.get(u.mon).copied())
        .unwrap_or("undefined");
    format!("{} {m}", d2o(u.map(|u| u.d)))
}

/// `fmt(min)`: `'01 Feb 06:00'`
#[must_use]
pub fn fmt(min: f64) -> String {
    let iso = iso_of(min);
    let tail: String = iso.chars().skip(11).collect();
    format!("{} {tail}", fmt_day(min))
}

/// `weekday(day)`: 0 = Monday
#[must_use]
pub fn weekday(day: f64) -> f64 {
    ((day % 7.0) + 10.0) % 7.0
}

fn dp_of(dp: Option<&Value>) -> Result<usize, FieldTimeError> {
    let Some(v) = dp else { return Ok(0) };
    let f = js::num(Some(v));
    if f.fract() != 0.0 || !(0.0..=22.0).contains(&f) {
        return Err(FieldTimeError::Dp);
    }
    #[allow(
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "checked 0..=22 above"
    )]
    Ok(f as usize)
}

/// `round(x, dp = 0)`: `Math.round(x * 10 ** dp) / 10 ** dp`
///
/// # Errors
/// [`FieldTimeError::Dp`] for dp outside 0..=22.
pub fn round(x: f64, dp: Option<&Value>) -> Result<f64, FieldTimeError> {
    Ok(js::round(x, dp_of(dp)?))
}

/// `fixed(x, dp)`: x rounded to dp decimals and written with exactly dp decimals
///
/// # Errors
/// [`FieldTimeError::Dp`] for dp outside 0..=22 (JS `toFixed` takes up to 100).
pub fn fixed(x: f64, dp: Option<&Value>) -> Result<String, FieldTimeError> {
    let d = dp_of(dp.or(Some(&Value::Null)))?;
    Ok(js::to_fixed(js::round(x, d), d))
}
