//! One Fuse metric over the activity rows of a ribbon (fuse.js `passes` / `bandOf` / `evalMetric`).

use std::cmp::Ordering;
use std::collections::BTreeSet;

use serde_json::{Map, Value, json};
use solvarium_fields::js::{
    InputError, parse_float_str, refuse, to_number, to_str, trim, truthy, utf16,
};

use crate::formula::{Env, eval_formula};
use crate::value::{Row, V, field_key};

/// One field expression of a filter: `left op right` (right = a value, a field or a project field).
#[derive(Clone, Debug)]
pub struct Expr {
    pub left: String,
    pub op: Option<String>,
    pub right: String,
}

/// A metric filter: the include flags switched off (`complete`, `milestone` ...) and the field expressions, all must pass.
#[derive(Clone, Debug, Default)]
pub struct Filter {
    pub off: BTreeSet<String>,
    pub expressions: Vec<Expr>,
}

impl Filter {
    /// A filter as `readAfwMetrics` writes it; `null` / missing = no filter.
    pub fn from_json(v: &Value) -> Result<Option<Filter>, InputError> {
        let Some(m) = v.as_object() else {
            return if v.is_null() {
                Ok(None)
            } else {
                refuse("filter: not an object")
            };
        };
        let off = match m.get("include") {
            Some(Value::Object(inc)) => inc
                .iter()
                .filter(|(_, x)| **x == Value::Bool(false))
                .map(|(k, _)| k.clone())
                .collect(),
            None | Some(Value::Null) => BTreeSet::new(),
            _ => return refuse("filter include: not an object"),
        };
        let mut expressions = Vec::new();
        for e in m
            .get("expressions")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            let text = |k: &str| match e.get(k) {
                None | Some(Value::Null) => Ok(None),
                Some(Value::Array(_) | Value::Object(_)) => {
                    refuse("filter expression: a list or an object")
                }
                Some(x) => Ok(Some(to_str(x))),
            };
            if !truthy(e.get("left")) {
                continue;
            }
            let left = text("left")?.unwrap_or_default();
            expressions.push(Expr {
                left,
                op: text("op")?,
                right: text("right")?.unwrap_or_default(),
            });
        }
        Ok(Some(Filter { off, expressions }))
    }
}

fn kind(r: &Row) -> &'static str {
    let t = match r.get("activitytypeex") {
        Some(V::Str(s)) => s.clone(),
        Some(v @ V::Num(x)) if *x != 0.0 && !x.is_nan() => v.js_string(),
        Some(V::Bool(true)) => "true".into(),
        _ => String::new(),
    };
    if t.contains("Milestone") {
        "milestone"
    } else if t == "Level of Effort" {
        "hammock"
    } else if t == "WBS Summary" {
        "summary"
    } else {
        "normal"
    }
}

fn stat(r: &Row) -> &'static str {
    match r.get("activitystatus") {
        Some(V::Str(s)) if s == "Complete" => "complete",
        Some(V::Str(s)) if s == "In Progress" => "inProgress",
        _ => "planned",
    }
}

// operand(): a blank, a boolean, a number, a field of the row / project / vars, else the text; .1 = written as a boolean
fn operand(text: &str, row: &Row, project: &Row, vars: &Row) -> (V, bool) {
    let s = trim(text);
    if s.is_empty() || s.eq_ignore_ascii_case("null") {
        return (V::Null, false);
    }
    if s.eq_ignore_ascii_case("true") || s.eq_ignore_ascii_case("false") {
        return (V::Bool(s.eq_ignore_ascii_case("true")), true);
    }
    if is_decimal(s) {
        return (V::Num(parse_float_str(s)), false);
    }
    let k = field_key(s);
    let v = row
        .get(&k)
        .or_else(|| project.get(&k))
        .or_else(|| vars.get(&k));
    (v.cloned().unwrap_or_else(|| V::Str(s.to_string())), false)
}

// /^[-+]?(\d+\.?\d*|\.\d+)$/
fn is_decimal(s: &str) -> bool {
    let b = s.strip_prefix(['-', '+']).unwrap_or(s);
    let (int, frac) = b.split_once('.').map_or((b, None), |(i, f)| (i, Some(f)));
    let digits = |x: &str| x.bytes().all(|c| c.is_ascii_digit());
    digits(int)
        && frac.is_none_or(digits)
        && (!int.is_empty() || frac.is_some_and(|f| !f.is_empty()))
}

// ToNumber of a value in JavaScript's abstract relational comparison (a text may be 0x / 0o / 0b)
fn rel_num(v: &V) -> f64 {
    let V::Str(s) = v else { return v.to_num() };
    let t = s.trim_matches(|c: char| solvarium_fields::js::is_ws(c));
    let radix = match t.get(..2).map(str::to_ascii_lowercase).as_deref() {
        Some("0x") => 16,
        Some("0o") => 8,
        Some("0b") => 2,
        _ => return to_number(Some(&Value::String(s.clone()))).unwrap_or(f64::NAN),
    };
    let d = &t[2..];
    if d.is_empty() || !d.chars().all(|c| c.is_digit(radix)) {
        return f64::NAN;
    }
    d.chars().fold(0.0, |n, c| {
        n * f64::from(radix) + f64::from(c.to_digit(radix).unwrap_or(0))
    })
}

fn strict_eq(a: &V, b: &V) -> bool {
    match (a, b) {
        (V::Num(x), V::Num(y)) => x == y,
        (V::Str(x), V::Str(y)) => x == y,
        (V::Bool(x), V::Bool(y)) => x == y,
        _ => false,
    }
}

// fuse.js `test(lv, op, r)`
fn test(lv: &V, op: Option<&str>, rv: &V, rbool: bool) -> bool {
    if rbool && !matches!(lv, V::Bool(_)) {
        return true; // golden: "Actual Start <> False" on a date field filters nothing
    }
    if *rv == V::Null {
        return match op {
            Some("=") => lv.blank(),
            Some("<>") => !lv.blank(),
            _ => false,
        };
    }
    if lv.blank() {
        return op == Some("<>");
    }
    let (a, b) = match (lv, rv) {
        (V::Str(x), V::Str(y)) => (V::Str(x.to_lowercase()), V::Str(y.to_lowercase())),
        _ => (lv.clone(), rv.clone()),
    };
    let ord = || match (&a, &b) {
        (V::Str(x), V::Str(y)) => Some(utf16(x).cmp(&utf16(y))),
        _ => rel_num(&a).partial_cmp(&rel_num(&b)),
    };
    match op {
        Some("=") => strict_eq(&a, &b),
        Some("<>") => !strict_eq(&a, &b),
        Some(">") => ord() == Some(Ordering::Greater),
        Some(">=") => matches!(ord(), Some(Ordering::Greater | Ordering::Equal)),
        Some("<") => ord() == Some(Ordering::Less),
        Some("<=") => matches!(ord(), Some(Ordering::Less | Ordering::Equal)),
        _ => true,
    }
}

/// `passes`: does `row` pass a metric filter (include flags AND every field expression)?
pub fn passes(row: &Row, filter: Option<&Filter>, project: &Row, vars: &Row) -> bool {
    let Some(f) = filter else { return true };
    if f.off.contains(stat(row)) || f.off.contains(kind(row)) {
        return false;
    }
    f.expressions.iter().all(|e| {
        let lk = field_key(&e.left);
        let lv = row
            .get(&lk)
            .or_else(|| project.get(&lk))
            .unwrap_or(&V::Null);
        let (rv, rbool) = operand(&e.right, row, project, vars);
        test(lv, e.op.as_deref(), &rv, rbool)
    })
}

/// `bandOf`: the threshold with the largest `min` <= value (below every band: the lowest one), as given.
pub fn band_of(thresholds: Option<&Value>, value: &V) -> Result<Option<Value>, InputError> {
    let V::Num(x) = value else { return Ok(None) };
    let list = match thresholds {
        None | Some(Value::Null) => return Ok(None),
        Some(Value::Array(a)) => a,
        _ => return refuse("thresholds: not a list"),
    };
    let mut t = list
        .iter()
        .map(|b| {
            b.get("min")
                .and_then(Value::as_f64)
                .map_or_else(|| refuse("threshold min: not a number"), |m| Ok((m, b)))
        })
        .collect::<Result<Vec<_>, _>>()?;
    t.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(Ordering::Equal)); // stable, as Array.prototype.sort
    let Some(first) = t.first() else {
        return Ok(None);
    };
    Ok(Some(
        t.iter()
            .rfind(|(m, _)| *m <= x + 1e-12)
            .unwrap_or(first)
            .1
            .clone(),
    ))
}

/// The result of one metric: primary, secondary, value (secondary with UsePercentFormula, else primary), band, tripwire ids
/// and the formula error (both values blank).
#[derive(Clone, Debug, PartialEq)]
pub struct MetricResult {
    pub primary: V,
    pub secondary: V,
    pub value: V,
    pub band: Option<Value>,
    pub ids: Vec<V>,
    pub error: Option<String>,
}

impl MetricResult {
    /// The JSON the JavaScript returns (a non-finite number is null).
    pub fn to_json(&self) -> Value {
        json!({
            "primary": self.primary.to_json(), "secondary": self.secondary.to_json(), "value": self.value.to_json(),
            "band": self.band.clone().unwrap_or(Value::Null), "ids": self.ids.iter().map(V::to_json).collect::<Vec<_>>(),
            "error": self.error,
        })
    }
}

// `has(s)`: a formula that is not blank; anything but a text or blank is refused
fn formula<'a>(m: &'a Map<String, Value>, k: &str) -> Result<Option<&'a str>, InputError> {
    match m.get(k) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(s)) => Ok((!trim(s).is_empty()).then_some(s.as_str())),
        _ => refuse(format!("metric {k}: not a text")),
    }
}

fn period(
    rows: &[Row],
    key: &str,
    better: fn(f64, f64) -> bool,
) -> Result<Option<f64>, InputError> {
    let mut best = None;
    for r in rows {
        match r.get(key) {
            None | Some(V::Null) => {}
            Some(V::Num(x)) => {
                if best.is_none_or(|b| better(*x, b)) {
                    best = Some(*x);
                }
            }
            _ => return refuse(format!("{key}: not a day number")),
        }
    }
    Ok(best.filter(|x| x.is_finite()))
}

/// `evalMetric`: the Fuse result of one metric (the shape `readAfwMetrics` returns) over the activity rows of one ribbon.
pub fn eval_metric(
    metric: &Value,
    rows: &[Row],
    project: &Row,
    vars: &Row,
) -> Result<MetricResult, InputError> {
    let Some(m) = metric.as_object() else {
        return refuse("metric: not an object");
    };
    let (period_start, period_finish) = (
        period(rows, "start", |x, b| x < b)?,
        period(rows, "finish", |x, b| x > b)?,
    );
    let fields: BTreeSet<String> = rows
        .first()
        .map(|r| r.keys().cloned().collect())
        .unwrap_or_default();
    let filters = m.get("filters").and_then(Value::as_object);
    let filter = |k: &str| {
        filters
            .and_then(|f| f.get(k))
            .map_or(Ok(None), Filter::from_json)
    };
    let (fp, fs) = (filter("primary")?, filter("secondary")?);
    let pick = |f: &Option<Filter>| {
        rows.iter()
            .filter(|r| passes(r, f.as_ref(), project, vars))
            .cloned()
            .collect::<Vec<_>>()
    };
    let (pop_p, pop_s) = (pick(&fp), pick(&fs));
    let base = Env {
        rows: &[],
        row: None,
        fields: &fields,
        project,
        vars,
        period_start,
        period_finish,
    };
    let off = |k: &str| m.get(k) == Some(&Value::Bool(false));
    let use_percent = truthy(m.get("usePercentFormula"));
    let (f1, f2, fh) = (
        formula(m, "formula")?,
        formula(m, "percentFormula")?,
        formula(m, "highlightFormula")?,
    );
    let run = || -> Result<(V, V), String> {
        let primary = match f1.filter(|_| !off("advancedPrimary")) {
            // a formula over no records is N/A, a count 0
            Some(_) if pop_p.is_empty() => V::Null,
            Some(f) => eval_formula(
                f,
                &Env {
                    rows: &pop_p,
                    ..base
                },
            )?,
            None => V::Num(pop_p.len() as f64),
        };
        let secondary = match (
            use_percent,
            f2.filter(|_| !off("advancedSecondary")),
            &primary,
        ) {
            (false, ..) => V::Null,
            (true, Some(f), _) => eval_formula(
                f,
                &Env {
                    rows: &pop_s,
                    ..base
                },
            )?,
            (true, None, V::Num(x)) if !pop_s.is_empty() => V::Num(x / pop_s.len() as f64),
            _ => V::Null,
        };
        Ok((primary, secondary))
    };
    let (primary, secondary, error) = match run() {
        Ok((p, s)) => (p, s, None),
        Err(e) => (V::Null, V::Null, Some(e)),
    };
    let value = if use_percent {
        secondary.clone()
    } else {
        primary.clone()
    };
    // tripwire: tab off = none; Auto Calculated by Primary Formula = the primary population; Advanced = the tripwire
    // population where the tripwire formula is true (a metric without the flag is Advanced when it has a formula)
    let advanced = match m.get("advancedTripwire") {
        None | Some(Value::Null) => fh.is_some(),
        v => truthy(v),
    };
    let ft = filter("tripwire")?;
    let pop_t = match (&ft, advanced) {
        (Some(_), true) => pick(&ft),
        _ => pop_p.clone(),
    };
    let mut ids: Vec<&Row> = Vec::new();
    if truthy(m.get("useHighlightFormula")) {
        ids = pop_t.iter().collect();
        if let (true, Some(h)) = (advanced, fh) {
            let hit = pop_t
                .iter()
                .map(|r| {
                    eval_formula(
                        h,
                        &Env {
                            rows: &pop_t,
                            row: Some(r),
                            ..base
                        },
                    )
                    .map(|v| v.truthy_num())
                })
                .collect::<Result<Vec<_>, _>>();
            if let Ok(hit) = hit {
                ids = pop_t
                    .iter()
                    .zip(hit)
                    .filter(|(_, h)| *h)
                    .map(|(r, _)| r)
                    .collect();
            }
        }
    }
    Ok(MetricResult {
        band: band_of(m.get("thresholds"), &value)?,
        primary,
        secondary,
        value,
        ids: ids
            .iter()
            .map(|r| r.get("id").cloned().unwrap_or(V::Null))
            .collect(),
        error,
    })
}
