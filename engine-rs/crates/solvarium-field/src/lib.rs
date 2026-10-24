//! Solvarium Field cores (rows 10-11, RS-XLG.9; PRD `docs/plans/xlg-field.prd.md`), ported from the JavaScript of `app/`.
//!
//! The JavaScript modules stay the reference and the fallback; every function takes and returns the same JSON and is
//! golden-tested against it (`golden/xlg-field.json`):
//!
//! - [`util`] = `analysis/xlg/fieldUtil.js` (`dayNo`, `isoOf`, `clock`, `span`, `momentIso`, `atMoment`, `h2`, `r1`).
//! - [`downtime`] = `analysis/xlg/fieldDowntime.js` (`mapCause`, `downtimeEvents`, `downtimeSummary`).
//! - [`gates`] = `analysis/xlg/fieldGates.js` (`mwsChain`, `passagePlans`, `handover`, `gateWarnings`, `lookahead`).
//! - [`ocr`] = `io/fieldPdf.js` (`inkOf`, `ocrPlan`: what an image-only scan sends to Review).
//!
//! Not ported (stay JS): the readers (PDF / xlsx / docx, the page rendering and OCR itself), the inbox, the review queue, DPR actuals, POB and the action register;
//! they are text- and file-heavy and run next to the file pickers. [`run`] calls a function by its JS name.

pub mod downtime;
pub mod gates;
pub mod ocr;
pub mod util;

use serde_json::{Map, Value};

/// A refusal of a field core
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum FieldError {
    /// A day that is not a real `YYYY-MM-DD` date (same text as the JS: `not a date: <value>`)
    NotADate(String),
    /// [`run`] got a function name it does not know
    UnknownFunction(String),
    /// An input field of the wrong shape (the JS would throw a TypeError)
    BadInput(&'static str),
    /// Two or more dates to sort and one is not text (the JS order then depends on the engine's sort)
    Unsortable(&'static str),
}

impl std::fmt::Display for FieldError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::NotADate(s) => write!(f, "not a date: {s}"),
            Self::UnknownFunction(s) => write!(f, "unknown function: {s}"),
            Self::BadInput(k) => write!(f, "bad input: {k}"),
            Self::Unsortable(k) => write!(f, "cannot sort: {k} is not text"),
        }
    }
}

impl std::error::Error for FieldError {}

/// Runs the field core named `name` (its JS name, e.g. `downtimeEvents`) on `input`, the JSON the golden file stores.
///
/// # Errors
/// [`FieldError::UnknownFunction`] for another name, else the function's own refusal.
pub fn run(name: &str, input: &Value) -> Result<Value, FieldError> {
    let g = |k: &str| input.get(k);
    match name {
        "dayNo" => util::day_no(&js_str(g("iso"))).map(|n| num(n as f64)),
        "isoOf" => Ok(Value::String(util::iso_of(int(g("n"), "n")?))),
        "clock" => Ok(opt_num(util::clock(&text(g("s"))))),
        "span" => Ok(opt_num(util::span(&text(g("from")), &text(g("to"))))),
        "momentIso" => Ok(Value::String(util::moment_iso(int(g("t"), "t")?))),
        "atMoment" => Ok(opt_num(util::at_moment(&text(g("s"))))),
        "h2" => Ok(num(util::h2(to_number(g("min"))))),
        "r1" => Ok(num(util::r1(to_number(g("x"))))),
        "mapCause" => Ok(downtime::map_cause(g("raw"), &causes(g("causes")))),
        "downtimeEvents" => {
            downtime::downtime_events(arr(g("rows"), "rows")?, &causes(g("causes")))
        }
        "downtimeSummary" => {
            downtime::downtime_summary(arr(g("events"), "events")?, g("calendar"), g("reported"))
        }
        "mwsChain" => gates::mws_chain(input),
        "passagePlans" => gates::passage_plans(g("plans"), g("leadMin")),
        "handover" => gates::handover(g("h").unwrap_or(&Value::Null), g("firstNo")),
        "gateWarnings" => gates::gate_warnings(input),
        "lookahead" => gates::lookahead(g("activities"), g("reg").unwrap_or(&Value::Null)),
        "inkOf" => {
            let r =
                g("rect").map(|r| ["left", "top", "width", "height"].map(|k| to_number(r.get(k))));
            Ok(num(ocr::ink_of(
                arr(g("rgba"), "rgba")?,
                to_number(g("w")),
                to_number(g("h")),
                r,
            )))
        }
        "ocrPlan" => Ok(ocr::ocr_plan(input)),
        _ => Err(FieldError::UnknownFunction(name.to_owned())),
    }
}

fn causes(v: Option<&Value>) -> Value {
    v.cloned().unwrap_or_else(downtime::default_causes)
}

/// A JS number as JSON: whole numbers as integers, NaN / Infinity as null (JSON.stringify)
pub(crate) fn num(x: f64) -> Value {
    if x.fract() == 0.0 && x.abs() < 9_007_199_254_740_992.0 {
        #[allow(clippy::cast_possible_truncation, reason = "whole and below 2^53")]
        return Value::from(x as i64);
    }
    serde_json::Number::from_f64(x).map_or(Value::Null, Value::Number)
}

fn opt_num(x: Option<i64>) -> Value {
    x.map_or(Value::Null, Value::from)
}

/// A whole number input, else [`FieldError::BadInput`]
pub(crate) fn int(v: Option<&Value>, key: &'static str) -> Result<i64, FieldError> {
    let x = to_number(v);
    if x.fract() == 0.0 && x.abs() < 9_007_199_254_740_992.0 {
        #[allow(clippy::cast_possible_truncation, reason = "whole and below 2^53")]
        return Ok(x as i64);
    }
    Err(FieldError::BadInput(key))
}

/// An array input; a missing one is empty (the JS defaults), anything else is [`FieldError::BadInput`]
pub(crate) fn arr<'a>(v: Option<&'a Value>, key: &'static str) -> Result<&'a [Value], FieldError> {
    match v {
        None => Ok(&[]),
        Some(Value::Array(a)) => Ok(a),
        Some(_) => Err(FieldError::BadInput(key)),
    }
}

/// JS truthiness (`undefined`, null, false, 0, NaN and '' are false)
pub(crate) fn truthy(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_f64().is_some_and(|x| x != 0.0 && !x.is_nan()),
        Some(Value::String(s)) => !s.is_empty(),
        Some(_) => true,
    }
}

/// `String(v)`
pub(crate) fn js_str(v: Option<&Value>) -> String {
    match v {
        None => "undefined".into(),
        Some(Value::Null) => "null".into(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(Value::Number(n)) => num_str(n.as_f64().unwrap_or(f64::NAN)),
        Some(Value::String(s)) => s.clone(),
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

/// `String(v == null ? '' : v)`
pub(crate) fn text(v: Option<&Value>) -> String {
    match v {
        None | Some(Value::Null) => String::new(),
        x => js_str(x),
    }
}

/// `String(x)` of a number (JS `Number.prototype.toString`)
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
    if x.fract() == 0.0 && x.abs() < 9_007_199_254_740_992.0 {
        #[allow(clippy::cast_possible_truncation, reason = "whole and below 2^53")]
        return (x as i64).to_string();
    }
    if x.abs() >= 1e21 || x.abs() < 1e-6 {
        let s = format!("{x:e}");
        return match s.split_once('e') {
            Some((m, e)) if !e.starts_with('-') => format!("{m}e+{e}"),
            _ => s,
        };
    }
    x.to_string()
}

/// `Number(v)`
pub(crate) fn to_number(v: Option<&Value>) -> f64 {
    match v {
        None => f64::NAN,
        Some(Value::Null) => 0.0,
        Some(Value::Bool(b)) => f64::from(u8::from(*b)),
        Some(Value::Number(n)) => n.as_f64().unwrap_or(f64::NAN),
        Some(Value::String(s)) => {
            let t = s.trim();
            match t {
                "" => 0.0,
                "Infinity" | "+Infinity" => f64::INFINITY,
                "-Infinity" => f64::NEG_INFINITY,
                _ if t
                    .bytes()
                    .all(|b| b.is_ascii_digit() || b"+-.eE".contains(&b)) =>
                {
                    t.parse().unwrap_or(f64::NAN)
                }
                _ => f64::NAN,
            }
        }
        Some(_) => f64::NAN,
    }
}

/// `a === b` on JSON values (`undefined === undefined`; objects and arrays are never equal)
pub(crate) fn js_eq(a: Option<&Value>, b: Option<&Value>) -> bool {
    match (a, b) {
        (None, None) | (Some(Value::Null), Some(Value::Null)) => true,
        (Some(Value::Bool(x)), Some(Value::Bool(y))) => x == y,
        (Some(Value::Number(x)), Some(Value::Number(y))) => x.as_f64() == y.as_f64(),
        (Some(Value::String(x)), Some(Value::String(y))) => x == y,
        _ => false,
    }
}

/// JS string order (UTF-16 code units)
pub(crate) fn cmp_js(a: &str, b: &str) -> std::cmp::Ordering {
    a.encode_utf16().cmp(b.encode_utf16())
}

/// Sets `key` to `v` when `v` is defined (JSON.stringify drops undefined)
pub(crate) fn put(m: &mut Map<String, Value>, key: &str, v: Option<&Value>) {
    if let Some(v) = v {
        m.insert(key.to_owned(), v.clone());
    }
}

/// `v || fallback`
pub(crate) fn or_str(v: Option<&Value>, fallback: &str) -> Value {
    match v {
        Some(x) if truthy(Some(x)) => x.clone(),
        _ => Value::String(fallback.to_owned()),
    }
}
