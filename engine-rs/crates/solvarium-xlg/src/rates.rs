//! Vessel profiles and production rates (RS-XLG.20): the numeric cores of `app/src/analysis/xlg/rateProfile.js`, `rateImport.js`
//! (`kmFromJoints`), `rateCurves.js`, `rateFeeds.js`, `rateForecast.js` and `rateBench.js`. Same JSON in and out, same error texts;
//! golden-tested against the JS (`golden/xlg-rates.json`). [`run`] takes the JS function name and its one input object.
//!
//! Percentiles are Hyndman & Fan type 9; values round half up (`floor(x * 10^d + 0.5) / 10^d`); `ln` / `exp` are series evaluations
//! ([`ln_det`], [`exp_det`]) so every OS gives the same bits. The string helpers of the JS (template detection, one report per day, the
//! activity taxonomy, the synthetic export, the profile questions) stay in JS.

use serde_json::{Map, Value, json};

const BASES: [&str; 4] = ["direct h", "window", "production h", "calendar day"];
const FLAGS: [&str; 6] = ["full", "start-up", "laydown", "partial", "wow", "transit"];
const LN2: f64 = std::f64::consts::LN_2;

type R = Result<Value, String>;

fn r1(x: f64) -> f64 {
    (x * 10.0 + 0.5).floor() / 10.0
}
fn r2(x: f64) -> f64 {
    (x * 100.0 + 0.5).floor() / 100.0
}
fn round_int(x: f64) -> f64 {
    (x + 0.5).floor()
}

/// a JSON number, `null` for NaN / infinity (as `JSON.stringify` writes them)
fn n(x: f64) -> Value {
    if x.is_finite() { json!(x) } else { Value::Null }
}
fn opt(x: Option<f64>) -> Value {
    x.map_or(Value::Null, n)
}

/// JS `String(n)` for the numbers these cores print
fn num_str(x: f64) -> String {
    if x.is_nan() {
        "NaN".into()
    } else if x.is_infinite() {
        if x > 0.0 { "Infinity" } else { "-Infinity" }.into()
    } else if x == 0.0 {
        "0".into()
    } else {
        format!("{x}")
    }
}
/// JS `String(v)`; `None` is undefined
fn js(v: Option<&Value>) -> String {
    match v {
        None => "undefined".into(),
        Some(Value::Null) => "null".into(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(x)) => num_str(x.as_f64().unwrap_or(f64::NAN)),
        Some(Value::Bool(b)) => b.to_string(),
        Some(Value::Array(_)) => "[array]".into(),
        Some(Value::Object(_)) => "[object Object]".into(),
    }
}
fn truthy(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(x)) => x.as_f64().is_some_and(|x| x != 0.0 && !x.is_nan()),
        Some(Value::String(s)) => !s.is_empty(),
        Some(_) => true,
    }
}
/// JS arithmetic on a field: a number, else NaN (undefined / null / text in a sum)
fn f(v: &Value, k: &str) -> f64 {
    v.get(k).and_then(Value::as_f64).unwrap_or(f64::NAN)
}
/// `v.k > 0` in JS (false for undefined / null)
fn pos(v: &Value, k: &str) -> bool {
    v.get(k).and_then(Value::as_f64).is_some_and(|x| x > 0.0)
}
fn list<'a>(v: &'a Value, k: &str) -> &'a [Value] {
    v.get(k)
        .and_then(Value::as_array)
        .map_or(&[], Vec::as_slice)
}
fn nums(v: &Value, k: &str) -> Vec<f64> {
    list(v, k)
        .iter()
        .map(|x| x.as_f64().unwrap_or(f64::NAN))
        .collect()
}
fn is_int(v: Option<&Value>) -> bool {
    v.and_then(Value::as_f64)
        .is_some_and(|x| x.is_finite() && x.fract() == 0.0)
}
fn put(m: &mut Map<String, Value>, k: &str, v: Option<&Value>) {
    if let Some(v) = v {
        m.insert(k.into(), v.clone());
    }
}
fn mean(a: &[f64]) -> f64 {
    #[allow(clippy::cast_precision_loss, reason = "list lengths")]
    let len = a.len() as f64;
    a.iter().fold(0.0, |s, x| s + x) / len
}
#[allow(clippy::cast_precision_loss, reason = "list lengths")]
fn len_f(n: usize) -> f64 {
    n as f64
}

// ---- dates: ISO calendar days, as fieldUtil.js dayNo / addDays and cdRules.js daysBetween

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
fn iso_of(z: i64) -> String {
    let (y, m, d) = civil_from_days(z);
    format!("{y:04}-{m:02}-{d:02}")
}
fn day_no(v: Option<&Value>) -> Result<i64, String> {
    let bad = || format!("not a date: {}", js(v));
    let s = v.and_then(Value::as_str).ok_or_else(bad)?;
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return Err(bad());
    }
    let part = |r: std::ops::Range<usize>| -> Option<i64> {
        let t = s.get(r)?;
        if t.bytes().all(|c| c.is_ascii_digit()) {
            t.parse().ok()
        } else {
            None
        }
    };
    let (y, m, d) = match (part(0..4), part(5..7), part(8..10)) {
        (Some(y), Some(m), Some(d)) => (y, m, d),
        _ => return Err(bad()),
    };
    let z = days_from_civil(y, m, d);
    if iso_of(z) != s {
        return Err(bad());
    }
    Ok(z)
}
fn add_days(iso: Option<&Value>, k: f64) -> Result<String, String> {
    #[allow(clippy::cast_possible_truncation, reason = "whole day counts")]
    Ok(iso_of(day_no(iso)? + k as i64))
}
fn days_between(a: Option<&Value>, b: Option<&Value>) -> Result<i64, String> {
    Ok(day_no(b)? - day_no(a)?)
}

// ---- rateProfile.js

/// `lnDet`: ln by range reduction to [0.75, 1.5) and the atanh series
pub fn ln_det(x: f64) -> Result<f64, String> {
    if x.is_nan() || x <= 0.0 || !x.is_finite() {
        return Err(format!(
            "ln of a value that is not positive: {}",
            num_str(x)
        ));
    }
    let (mut x, mut k) = (x, 0.0);
    while x >= 1.5 {
        x /= 2.0;
        k += 1.0;
    }
    while x < 0.75 {
        x *= 2.0;
        k -= 1.0;
    }
    let s = (x - 1.0) / (x + 1.0);
    let s2 = s * s;
    let (mut term, mut sum) = (s, 0.0);
    let mut i = 1.0;
    while i < 60.0 {
        sum += term / i;
        term *= s2;
        i += 2.0;
    }
    Ok(2.0 * sum + k * LN2)
}

/// `expDet`: exp by k ln 2 + r and the Taylor series of r
pub fn exp_det(x: f64) -> f64 {
    let k = (x / LN2 + 0.5).floor();
    let r = x - k * LN2;
    let (mut term, mut sum) = (1.0, 1.0);
    let mut i = 1.0;
    while i < 30.0 {
        term = term * r / i;
        sum += term;
        i += 1.0;
    }
    let mut i = 0.0;
    while i < k {
        sum *= 2.0;
        i += 1.0;
    }
    let mut i = 0.0;
    while i > k {
        sum /= 2.0;
        i -= 1.0;
    }
    sum
}

fn quantile(sorted: &[f64], p: f64) -> Option<f64> {
    let len = sorted.len();
    if len == 0 {
        return None;
    }
    let h = (len_f(len) + 0.25) * p + 0.375;
    let lo = h.floor();
    if lo < 1.0 {
        return Some(sorted[0]);
    }
    if lo >= len_f(len) {
        return Some(sorted[len - 1]);
    }
    #[allow(
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "1 <= lo < len"
    )]
    let i = lo as usize;
    Some(sorted[i - 1] + (h - lo) * (sorted[i] - sorted[i - 1]))
}

fn stats(values: &[f64]) -> Map<String, Value> {
    let mut s = values.to_vec();
    s.sort_by(f64::total_cmp);
    let len = s.len();
    let mut m = Map::new();
    m.insert("n".into(), json!(len));
    if len == 0 {
        for k in ["p10", "p50", "p90", "mean", "cv"] {
            m.insert(k.into(), Value::Null);
        }
        return m;
    }
    let mean = s.iter().fold(0.0, |a, v| a + v) / len_f(len);
    let ss = s.iter().fold(0.0, |a, v| a + (v - mean) * (v - mean));
    let cv = (mean != 0.0 && !mean.is_nan()).then(|| (ss / len_f(len)).sqrt() / mean);
    for (k, p) in [("p10", 0.1), ("p50", 0.5), ("p90", 0.9)] {
        m.insert(k.into(), opt(quantile(&s, p).map(r1)));
    }
    m.insert("mean".into(), n(r1(mean)));
    m.insert("cv".into(), opt(cv.map(r2)));
    m
}

/// `curveStats({ values })`
pub fn curve_stats(input: &Value) -> R {
    let mut vals = Vec::new();
    for v in list(input, "values") {
        match v.as_f64() {
            Some(x) => vals.push(x),
            None => return Err(format!("rate value is not a number: {}", js(Some(v)))),
        }
    }
    Ok(Value::Object(stats(&vals)))
}

fn check_series(series: &[Value]) -> Result<(), String> {
    for d in series {
        let id = if truthy(d.get("dpr")) {
            js(d.get("dpr"))
        } else {
            js(d.get("date"))
        };
        let q = d.get("qty");
        if !is_int(q) || f(d, "qty") < 0.0 {
            return Err(format!("{id}: quantity is not a whole number: {}", js(q)));
        }
        if !d
            .get("flag")
            .and_then(Value::as_str)
            .is_some_and(|x| FLAGS.contains(&x))
        {
            return Err(format!("{id}: unknown day flag: {}", js(d.get("flag"))));
        }
    }
    Ok(())
}

/// `seriesCurve(series, { filter })`
pub fn series_curve(input: &Value) -> R {
    let series = list(input, "series");
    check_series(series)?;
    let full = input.get("filter").and_then(Value::as_str) == Some("full");
    let used: Vec<&Value> = series
        .iter()
        .filter(|d| !full || d.get("flag").and_then(Value::as_str) == Some("full"))
        .collect();
    let mut m = stats(&used.iter().map(|d| f(d, "qty")).collect::<Vec<_>>());
    m.insert("flagged".into(), json!(series.len() - used.len()));
    let trace = used
        .iter()
        .map(|d| d.get("dpr").cloned().unwrap_or(Value::Null))
        .collect();
    m.insert("trace".into(), Value::Array(trace));
    Ok(Value::Object(m))
}

fn count_opt(input: &Value, k: &str, dflt: usize) -> usize {
    #[allow(
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "small day counts"
    )]
    input
        .get(k)
        .and_then(Value::as_f64)
        .map_or(dflt, |x| x.max(0.0) as usize)
}

/// `learning(series, { firstN, steadyTo })`
pub fn learning(input: &Value) -> R {
    let series = list(input, "series");
    check_series(series)?;
    let (first_n, steady_to) = (
        count_opt(input, "firstN", 3),
        count_opt(input, "steadyTo", 8),
    );
    let mut lines: Vec<(Value, Vec<f64>)> = Vec::new();
    for d in series {
        let q = f(d, "qty");
        if q <= 0.0 {
            continue;
        }
        let id = d.get("line").cloned().unwrap_or(Value::Null);
        match lines.iter_mut().find(|l| l.0 == id) {
            Some(l) => l.1.push(q),
            None => lines.push((id, vec![q])),
        }
    }
    let by_day: Vec<Option<f64>> = (0..steady_to)
        .map(|i| {
            let c: Vec<f64> = lines
                .iter()
                .filter(|l| l.1.len() > i)
                .map(|l| l.1[i])
                .collect();
            (!c.is_empty()).then(|| mean(&c))
        })
        .collect();
    let by_day_json: Vec<Value> = by_day.iter().map(|v| opt(v.map(r1))).collect();
    let first: Vec<f64> = lines
        .iter()
        .flat_map(|l| l.1.iter().take(first_n).copied())
        .collect();
    let plateau: Vec<f64> = by_day.iter().skip(first_n).filter_map(|v| *v).collect();
    if first.is_empty() || plateau.is_empty() {
        return Ok(json!({ "first": null, "steady": null, "factor": null, "byDay": by_day_json }));
    }
    let (fm, sm) = (mean(&first), mean(&plateau));
    Ok(
        json!({ "first": n(r1(fm)), "steady": n(r1(sm)), "factor": n(r1(sm / fm)), "byDay": by_day_json }),
    )
}

/// `powerFit(xs, ys)`: y = a x^b through the first and the last point
pub fn power_fit(input: &Value) -> R {
    let (xs, ys) = (nums(input, "xs"), nums(input, "ys"));
    let len = xs.len();
    if len != ys.len() || len < 2 {
        return Err("a power fit needs two or more points".into());
    }
    if xs[0] == xs[len - 1] {
        return Err("a power fit needs two different x values".into());
    }
    let b = ln_det(ys[len - 1] / ys[0])? / ln_det(xs[len - 1] / xs[0])?;
    Ok(json!({ "a": n(r2(ys[0] / exp_det(b * ln_det(xs[0])?))), "b": n(r2(b)) }))
}

fn convert(rate: &Value, to: &str, u: Option<f64>, factor: Option<f64>) -> R {
    let from = rate
        .get("basis")
        .and_then(Value::as_str)
        .filter(|b| BASES.contains(b));
    let Some(from) = from else {
        return Err("rate has no basis: shown, never fed or compared".into());
    };
    if !BASES.contains(&to) {
        return Err(format!("unknown basis: {to}"));
    }
    let value = f(rate, "value");
    if from == to {
        return Ok(
            json!({ "value": rate.get("value").cloned().unwrap_or(Value::Null), "basis": to, "factor": 1, "how": "same basis" }),
        );
    }
    let pc = |a: &str, b: &str| from == a && to == b;
    if pc("production h", "calendar day") || pc("calendar day", "production h") {
        let Some(u) = u.filter(|u| *u > 0.0) else {
            return Err(format!(
                "basis mix refused: {from} to {to} needs the utilisation u = production h / 24"
            ));
        };
        let k = 24.0 * u;
        let v = if from == "production h" {
            value * k
        } else {
            value / k
        };
        return Ok(
            json!({ "value": n(v), "basis": to, "factor": n(k), "how": format!("u {} = production h / 24", num_str(u)) }),
        );
    }
    if let Some(fa) = factor.filter(|x| *x > 0.0) {
        return Ok(
            json!({ "value": n(value * fa), "basis": to, "factor": n(fa), "how": "stored factor" }),
        );
    }
    Err(format!(
        "basis mix refused: {from} to {to} without a stored factor"
    ))
}

/// `convertRate(rate, to, { u, factor })`
pub fn convert_rate(input: &Value) -> R {
    let to = js(input.get("to"));
    let rate = input.get("rate").cloned().unwrap_or(Value::Null);
    convert(
        &rate,
        &to,
        input.get("u").and_then(Value::as_f64),
        input.get("factor").and_then(Value::as_f64),
    )
}

// ---- rateImport.js

/// `kmFromJoints(joints, jointM, dprKm)`
pub fn km_from_joints(input: &Value) -> R {
    let j = input.get("joints");
    if !is_int(j) || f(input, "joints") < 0.0 {
        return Err(format!("joints is not a whole number: {}", js(j)));
    }
    if !pos(input, "jointM") {
        return Err("the vessel has no joint length".into());
    }
    let m = f(input, "joints") * f(input, "jointM");
    let dpr = input.get("dprKm").filter(|v| !v.is_null());
    let delta = dpr.map(|_| n((f(input, "dprKm") * 1000.0 - m + 0.5).floor()));
    Ok(
        json!({ "km": n((m + 0.5).floor() / 1000.0), "dprKm": dpr.cloned().unwrap_or(Value::Null), "deltaM": delta.unwrap_or(Value::Null) }),
    )
}

// ---- rateCurves.js

/// `lineTable(lines)`
pub fn line_table(input: &Value) -> R {
    let lines = list(input, "lines");
    let mut rows = Vec::new();
    let (mut km, mut lay, mut jo, mut ph) = (0.0, 0.0, 0.0, 0.0);
    for l in lines {
        let mut o = l.as_object().cloned().unwrap_or_default();
        let (j, d, p) = (f(l, "joints"), f(l, "layDays"), f(l, "prodH"));
        o.insert("avg".into(), n(r1(j / d)));
        o.insert("perProdH".into(), n(r2(j / p)));
        o.insert("u".into(), n(r2(p / 24.0 / d)));
        rows.push(Value::Object(o));
        km += f(l, "km");
        lay += d;
        jo += j;
        ph += p;
    }
    Ok(
        json!({ "rows": rows, "total": { "km": n((km * 1000.0 + 0.5).floor() / 1000.0), "layDays": n(lay), "joints": n(jo), "prodH": n(ph),
        "avg": n(r1(jo / lay)), "perProdH": n(r2(jo / ph)), "u": n(r2(ph / 24.0 / lay)) } }),
    )
}

/// `prodMin || 0`
fn min_or0(d: &Value) -> f64 {
    let x = f(d, "prodMin");
    if x.is_nan() { 0.0 } else { x }
}

/// `sCurve(series, planRate)`
pub fn s_curve(input: &Value) -> R {
    if !pos(input, "planRate") {
        return Err("the plan needs a rate".into());
    }
    let series = list(input, "series");
    let total = series.iter().fold(0.0, |s, d| s + f(d, "qty"));
    let total_min = series.iter().fold(0.0, |s, d| s + min_or0(d));
    let (mut c, mut m) = (0.0, 0.0);
    let mut done = Value::Null;
    let (mut count, mut hours) = (Vec::new(), Vec::new());
    for (i, d) in series.iter().enumerate() {
        c += f(d, "qty");
        m += min_or0(d);
        count.push(n(if total != 0.0 {
            r1(c / total * 100.0)
        } else {
            0.0
        }));
        hours.push(n(if total_min != 0.0 {
            r1(m / total_min * 100.0)
        } else {
            0.0
        }));
        if done.is_null() && c >= total {
            done = json!(i + 1);
        }
    }
    Ok(
        json!({ "total": n(total), "planDone": n((total / f(input, "planRate")).ceil()), "actualDone": done, "count": count, "hours": hours }),
    )
}

/// `pearson(xs, ys)`
pub fn pearson(input: &Value) -> R {
    let (xs, ys) = (nums(input, "xs"), nums(input, "ys"));
    let len = xs.len();
    if len != ys.len() || len < 2 {
        return Err("a correlation needs two or more pairs".into());
    }
    let (mx, my) = (mean(&xs), mean(&ys));
    let (mut sxy, mut sxx, mut syy) = (0.0, 0.0, 0.0);
    for i in 0..len {
        sxy += (xs[i] - mx) * (ys[i] - my);
        sxx += (xs[i] - mx) * (xs[i] - mx);
        syy += (ys[i] - my) * (ys[i] - my);
    }
    let t = |x: f64| x != 0.0 && !x.is_nan();
    Ok(if t(sxx) && t(syy) {
        n(r2(sxy / (sxx * syy).sqrt()))
    } else {
        Value::Null
    })
}

/// `downtimeSplit(rows, causes)`
pub fn downtime_split(input: &Value) -> R {
    let rows = list(input, "rows");
    let row_sum = |r: &Value| nums(r, "h").iter().fold(0.0, |a, b| a + b);
    let total = rows.iter().fold(0.0, |s, r| s + row_sum(r));
    let by_cause: Vec<Value> = list(input, "causes")
        .iter()
        .enumerate()
        .map(|(k, cause)| {
            let h = rows.iter().fold(0.0, |s, r| {
                s + list(r, "h")
                    .get(k)
                    .and_then(Value::as_f64)
                    .unwrap_or(f64::NAN)
            });
            let pct = if total != 0.0 && !total.is_nan() {
                r1(h / total * 100.0)
            } else {
                0.0
            };
            json!({ "cause": cause, "h": n(h), "pct": n(pct) })
        })
        .collect();
    let by_line: Vec<Value> = rows
        .iter()
        .map(|r| json!({ "line": r.get("line").cloned().unwrap_or(Value::Null), "h": n(row_sum(r)), "split": r.get("h").cloned().unwrap_or(Value::Null) }))
        .collect();
    Ok(json!({ "total": n(total), "byCause": by_cause, "byLine": by_line }))
}

/// `repairRates(lines)`
pub fn repair_rates(input: &Value) -> R {
    let lines = list(input, "lines");
    let rows: Vec<Value> = lines
        .iter()
        .map(|l| {
            let mut o = Map::new();
            put(&mut o, "line", l.get("line"));
            put(&mut o, "repairs", l.get("repairs"));
            put(&mut o, "joints", l.get("joints"));
            o.insert(
                "pct".into(),
                n(r1(f(l, "repairs") / f(l, "joints") * 100.0)),
            );
            Value::Object(o)
        })
        .collect();
    let rep = lines.iter().fold(0.0, |s, l| s + f(l, "repairs"));
    let j = lines.iter().fold(0.0, |s, l| s + f(l, "joints"));
    Ok(
        json!({ "rows": rows, "total": { "repairs": n(rep), "joints": n(j), "pct": n(r1(rep / j * 100.0)) } }),
    )
}

/// `histogram(events, bounds)`: an event on a bound falls in the lower bin
pub fn histogram(input: &Value) -> R {
    let bounds = nums(input, "bounds");
    let mut counts = vec![0_u64; bounds.len() + 1];
    for e in list(input, "events") {
        let m = e.get("min");
        if !is_int(m) || f(e, "min") < 0.0 {
            return Err(format!("event duration is not whole minutes: {}", js(m)));
        }
        let x = f(e, "min");
        let b = bounds.iter().take_while(|&&bd| x > bd).count();
        counts[b] += 1;
    }
    Ok(json!(counts))
}

/// `pareto(events, kind)`: hours by category of that kind, largest first
pub fn pareto(input: &Value) -> R {
    let kind = input.get("kind");
    let mut by: Vec<(String, f64)> = Vec::new();
    for e in list(input, "events") {
        if e.get("kind") != kind {
            continue;
        }
        let cat = js(e.get("cat"));
        let m = f(e, "min");
        match by.iter_mut().find(|x| x.0 == cat) {
            Some(x) => x.1 += m,
            None => by.push((cat, m)),
        }
    }
    by.sort_by(|a, b| b.1.total_cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    let tot = by.iter().fold(0.0, |s, x| s + x.1);
    let mut cum = 0.0;
    let rows: Vec<Value> = by
        .iter()
        .map(|(cat, min)| {
            cum += min;
            json!({ "cat": cat, "h": n(r1(min / 60.0)), "cumPct": n(r1(cum / tot * 100.0)) })
        })
        .collect();
    Ok(json!({ "total": n(r1(tot / 60.0)), "rows": rows }))
}

// ---- rateFeeds.js

/// `rateToDuration(...)`: quantity, rate, basis conversion, duration
pub fn rate_to_duration(input: &Value) -> R {
    if !pos(input, "km") || !pos(input, "jointM") {
        return Err("quantity needs km and the joint length".into());
    }
    let (km, joint_m) = (f(input, "km"), f(input, "jointM"));
    let joints = round_int(km * 1000.0 / joint_m);
    let rate = input.get("rate").cloned().unwrap_or(Value::Null);
    let u = input.get("u").and_then(Value::as_f64);
    let per_cal = convert(&rate, "calendar day", u, None)?;
    let (rv, uf) = (f(&rate, "value"), u.unwrap_or(f64::NAN));
    let (prod_h, cal_h) = (joints / rv, joints / rv / uf);
    let days = r1(cal_h / 24.0);
    let cross = input.get("cross").filter(|c| truthy(Some(c)));
    let cross_days = match cross {
        Some(c) => Some(r1(
            joints / f(&convert(c, "calendar day", u, None)?, "value")
        )),
        None => None,
    };
    let mut rate_step = Map::new();
    rate_step.insert("step".into(), json!("Rate P50"));
    put(&mut rate_step, "rate", rate.get("value"));
    put(&mut rate_step, "basis", rate.get("basis"));
    put(&mut rate_step, "unit", rate.get("unit"));
    let steps = json!([
        { "step": "Quantity", "qty": format!("{} km", num_str(km)), "factor": format!("÷ {} m", num_str(joint_m)), "result": n(joints), "unit": "joints" },
        rate_step,
        { "step": "Production hours", "basis": "production h", "factor": format!("÷ {}", js(rate.get("value"))), "result": n(round_int(prod_h)), "unit": "prod h" },
        { "step": "Convert basis", "basis": "calendar h", "factor": format!("÷ u {}", js(input.get("u"))), "result": n(round_int(cal_h)), "unit": "calendar h" },
        { "step": "Duration P50", "basis": "calendar day", "factor": "÷ 24", "result": n(days), "unit": "d" },
    ]);
    let p = |k: &str| truthy(input.get(k)).then(|| r1(joints / f(input, k)));
    let held = input.get("held").filter(|h| truthy(Some(h))).map(|h| {
        let mut o = Map::new();
        put(&mut o, "value", h.get("value"));
        let b = h.get("basis").filter(|b| truthy(Some(b))).cloned();
        o.insert("basis".into(), b.unwrap_or(Value::Null));
        put(&mut o, "days", h.get("days"));
        o.insert("delta".into(), n(r1(days - f(h, "days"))));
        o.insert("fed".into(), json!(false));
        Value::Object(o)
    });
    Ok(
        json!({ "joints": n(joints), "prodH": n(round_int(prod_h)), "calH": n(round_int(cal_h)), "days": n(days), "perCalDay": n(r1(f(&per_cal, "value"))),
        "crossDays": opt(cross_days), "agrees": cross_days.map_or(Value::Null, |c| json!((days - c).abs() <= days * 0.02)), "steps": steps,
        "p10Days": opt(p("p10")), "p90Days": opt(p("p90")), "held": held.unwrap_or(Value::Null) }),
    )
}

/// `spiderFeed({ joints, dayRate })`
pub fn spider_feed(input: &Value) -> R {
    let productivity = r2(f(input, "dayRate") / 24.0);
    let hours = r1(f(input, "joints") / productivity);
    Ok(
        json!({ "productivity": n(productivity), "volume": input.get("joints").cloned().unwrap_or(Value::Null), "hours": n(hours), "days": n(r1(hours / 24.0)) }),
    )
}

/// `airlFeed({ joints, dayRate, factor, firstN, u })`: the learning ramp inside the same total duration
pub fn airl_feed(input: &Value) -> R {
    let factor = f(input, "factor");
    if factor.is_nan() || factor < 1.0 {
        return Err("a learning factor is 1 or more".into());
    }
    let (joints, first_n) = (f(input, "joints"), f(input, "firstN"));
    let d = joints / f(input, "dayRate");
    let steady = joints / (first_n / factor + d - first_n);
    let mut o = Map::new();
    o.insert("units".into(), json!(1));
    o.insert("calendarH".into(), json!(24));
    put(&mut o, "u", input.get("u"));
    put(&mut o, "firstN", input.get("firstN"));
    o.insert("ramp".into(), n(r1(steady / factor)));
    o.insert("steady".into(), n(r1(steady)));
    o.insert("days".into(), n(r1(d)));
    Ok(Value::Object(o))
}

/// `riskFeed(...)`: triangle from the P90 / P50 / P10 rates, weather counted once
pub fn risk_feed(input: &Value) -> R {
    let w = input
        .get("weather")
        .cloned()
        .unwrap_or_else(|| json!({ "on": false }));
    let on = truthy(w.get("on"));
    let k = if on { f(&w, "u") / f(&w, "uFree") } else { 1.0 };
    let j = f(input, "joints");
    let rho = input.get("rho").cloned().unwrap_or(Value::Null);
    let acts = list(input, "activities");
    let mut pairs = Vec::new();
    for i in 0..acts.len() {
        for b in &acts[i + 1..] {
            pairs.push(json!([acts[i], b, rho]));
        }
    }
    let event = if on {
        let mut e = Map::new();
        e.insert("name".into(), json!("Hs > 2.5 m spell >= 2 d"));
        e.insert("p".into(), json!(0.3));
        e.insert("impact".into(), json!([2, 4]));
        put(&mut e, "uUsed", w.get("uFree"));
        Value::Object(e)
    } else {
        Value::Null
    };
    Ok(
        json!({ "min": n(r1(j / f(input, "p90") * k)), "ml": n(r1(j / f(input, "p50") * k)), "max": n(r1(j / f(input, "p10") * k)),
        "shape": "triangular", "rho": rho, "pairs": pairs, "event": event }),
    )
}

// ---- rateForecast.js

/// `earnedVsPlanned(days, { planRate, planStart, total })`
pub fn earned_vs_planned(input: &Value) -> R {
    let days = list(input, "days");
    if days.is_empty() {
        return Err("no report days".into());
    }
    let plan_rate = f(input, "planRate");
    let qty: Vec<f64> = days.iter().map(|d| f(d, "qty")).collect();
    let mut cum = 0.0;
    let mut rows = Vec::new();
    let mut plan_cum = 0.0;
    let mut pct = 0.0;
    for (i, d) in days.iter().enumerate() {
        cum += qty[i];
        #[allow(clippy::cast_precision_loss, reason = "day counts")]
        let elapsed = days_between(input.get("planStart"), d.get("date"))? as f64;
        plan_cum = plan_rate * (elapsed + 1.0);
        pct = (cum / plan_cum * 100.0 + 0.5).floor();
        let mut o = Map::new();
        put(&mut o, "date", d.get("date"));
        put(&mut o, "dpr", d.get("dpr"));
        put(&mut o, "qty", d.get("qty"));
        o.insert("cum".into(), n(cum));
        o.insert("planCum".into(), n(plan_cum));
        o.insert("earnedPct".into(), n(pct));
        put(&mut o, "prodMin", d.get("prodMin"));
        let avg3 = (i >= 2).then(|| r1(mean(&qty[i - 2..=i])));
        o.insert("avg3".into(), opt(avg3));
        put(&mut o, "flag", d.get("flag"));
        rows.push(Value::Object(o));
    }
    let last7 = &qty[qty.len().saturating_sub(7)..];
    Ok(
        json!({ "rows": rows, "earned": n(cum), "planned": n(plan_cum), "earnedPct": n(pct), "completePct": n(r1(cum / f(input, "total") * 100.0)), "rolling7": n(r1(mean(last7))) }),
    )
}

/// `rateAlarm(rows, p10)`: raised under the profile P10, cleared when the 3-day average is back
pub fn rate_alarm(input: &Value) -> R {
    let p10 = f(input, "p10");
    let mut on = false;
    let (mut states, mut events) = (Vec::new(), Vec::new());
    for r in list(input, "rows") {
        let a = r.get("avg3").and_then(Value::as_f64);
        let st = match a {
            None => "",
            Some(a) if !on && a < p10 => {
                on = true;
                events.push(json!({ "date": r.get("date"), "kind": "raised", "avg3": n(a) }));
                "raised"
            }
            Some(a) if on && a >= p10 => {
                on = false;
                events.push(json!({ "date": r.get("date"), "kind": "cleared", "avg3": n(a) }));
                "cleared"
            }
            Some(_) if on => "on",
            Some(_) => "",
        };
        states.push(json!(st));
    }
    Ok(json!({ "states": states, "events": events }))
}

/// `forecastFinish({ remaining, dataDate, methods, plan, milestone })`; the margin is `cd::time_to_cd`'s float
pub fn forecast_finish(input: &Value) -> R {
    let methods = list(input, "methods");
    for m in methods {
        if !pos(m, "rate") {
            return Err(format!(
                "{}: a forecast needs a rate above 0",
                js(m.get("id"))
            ));
        }
    }
    let (remaining, data) = (f(input, "remaining"), input.get("dataDate"));
    let fin = |m: &Value| -> Result<(f64, String), String> {
        let days = (remaining / f(m, "rate")).ceil();
        Ok((days, add_days(data, days)?))
    };
    let plan = input.get("plan");
    let p = methods
        .iter()
        .find(|m| m.get("id") == plan)
        .ok_or_else(|| format!("no plan method: {}", js(plan)))?;
    let plan_finish = json!(fin(p)?.1);
    let ms = input.get("milestone").cloned().unwrap_or(Value::Null);
    let mut rows = Vec::new();
    for m in methods {
        let (days, finish) = fin(m)?;
        let fv = json!(finish);
        let vs = days_between(Some(&plan_finish), Some(&fv))?;
        #[allow(clippy::cast_precision_loss, reason = "day counts")]
        let milestone = add_days(ms.get("r14"), vs as f64)?;
        let mut o = Map::new();
        put(&mut o, "id", m.get("id"));
        put(&mut o, "rate", m.get("rate"));
        let basis = m.get("basis").filter(|b| truthy(Some(b))).cloned();
        o.insert("basis".into(), basis.unwrap_or(Value::Null));
        o.insert("days".into(), n(days));
        o.insert("finish".into(), fv);
        o.insert("vsPlan".into(), json!(vs));
        o.insert("milestone".into(), json!(milestone));
        put(&mut o, "source", m.get("source"));
        rows.push(o);
    }
    let forecasts: Vec<Value> = rows
        .iter()
        .map(|r| json!({ "source": r.get("id"), "finish": r["milestone"] }))
        .collect();
    let cd = crate::cd::time_to_cd(
        &json!({ "start": ms.get("start"), "required": ms.get("required"), "dataDate": data, "forecasts": forecasts }),
    )?;
    for (r, c) in rows.iter_mut().zip(list(&cd, "forecasts")) {
        r.insert(
            "margin".into(),
            c.get("float").cloned().unwrap_or(Value::Null),
        );
    }
    let at = |id: &str| {
        rows.iter()
            .find(|r| r.get("id").and_then(Value::as_str) == Some(id))
    };
    let band = match (at("p90"), at("p10")) {
        (Some(a), Some(b)) => json!({ "from": a["finish"], "to": b["finish"] }),
        _ => Value::Null,
    };
    Ok(json!({ "rows": rows, "band": band }))
}

/// `weeklyReport(days, { from, to })`
pub fn weekly_report(input: &Value) -> R {
    let (from, to) = (js(input.get("from")), js(input.get("to")));
    #[allow(clippy::cast_precision_loss, reason = "day counts")]
    let len = (days_between(input.get("from"), input.get("to"))? + 1) as f64;
    let w: Vec<&Value> = list(input, "days")
        .iter()
        .filter(|d| {
            d.get("date")
                .and_then(Value::as_str)
                .is_some_and(|x| x >= from.as_str() && x <= to.as_str())
        })
        .collect();
    let joints = w.iter().fold(0.0, |s, d| s + f(d, "qty"));
    let pm = w.iter().fold(0.0, |s, d| s + f(d, "prodMin"));
    let per = (pm != 0.0 && !pm.is_nan()).then(|| r2(joints / (pm / 60.0)));
    Ok(
        json!({ "joints": n(joints), "perDay": n(r1(joints / len)), "prodMin": n(pm), "perProdH": opt(per), "u": n(r2(pm / 60.0 / (24.0 * len))) }),
    )
}

// ---- rateBench.js

/// `monthRate(perProdH, prodHPerDay)`
pub fn month_rate(input: &Value) -> R {
    Ok(n(r1(f(input, "perProdH") * f(input, "prodHPerDay"))))
}

/// `tenderEstimate(t, months)`
pub fn tender_estimate(input: &Value) -> R {
    let t = input.get("t").cloned().unwrap_or(Value::Null);
    let months = input.get("months").cloned().unwrap_or(Value::Null);
    let (first_n, start_end, day_k) = (f(&t, "firstN"), f(&t, "startEndD"), f(&t, "dayRateK"));
    let learn_d = first_n - first_n / f(&t, "learn");
    let mut rows = Vec::new();
    let (mut lay, mut tot, mut joints_sum) = (0.0, 0.0, 0.0);
    for l in list(&t, "lines") {
        let month = js(l.get("month"));
        let prod_hd = months
            .get(&month)
            .and_then(Value::as_f64)
            .filter(|x| *x > 0.0);
        let Some(prod_hd) = prod_hd else {
            return Err(format!(
                "{}: no production hours for {month}",
                js(l.get("id"))
            ));
        };
        let joints = round_int(f(l, "km") * 1000.0 / f(&t, "jointM"));
        let rate = f(&t, "perProdH") * prod_hd;
        let lay_d = joints / rate;
        let total_d = lay_d + learn_d + start_end;
        let mut o = Map::new();
        put(&mut o, "id", l.get("id"));
        put(&mut o, "km", l.get("km"));
        o.insert("joints".into(), n(joints));
        put(&mut o, "month", l.get("month"));
        o.insert("prodHd".into(), n(prod_hd));
        o.insert("rate".into(), n(r1(rate)));
        o.insert("layD".into(), n(r1(lay_d)));
        o.insert("learnD".into(), n(r1(learn_d)));
        put(&mut o, "startEnd", t.get("startEndD"));
        o.insert("totalD".into(), n(r1(total_d)));
        o.insert("usdK".into(), n(round_int(total_d * day_k)));
        rows.push(Value::Object(o));
        lay += lay_d;
        tot += total_d;
        joints_sum += joints;
    }
    let extra = len_f(rows.len()) * (learn_d + start_end);
    let avgs = nums(&t, "lineAverages");
    let fast = avgs.iter().copied().fold(f64::NEG_INFINITY, f64::max);
    let slow = avgs.iter().copied().fold(f64::INFINITY, f64::min);
    let p50 = f(&t, "p50");
    Ok(
        json!({ "rows": rows, "joints": n(joints_sum), "totalD": n(r1(tot)), "usdK": n(round_int(tot * day_k)), "usdM": n(r1(tot * day_k / 1000.0)),
        "range": { "lo": n(r1(lay * p50 / fast + extra)), "hi": n(r1(lay * p50 / slow + extra)) } }),
    )
}

/// The JS function `name` on its one input object (the golden cases' `fn` / `input`)
pub fn run(name: &str, input: &Value) -> R {
    match name {
        "curveStats" => curve_stats(input),
        "seriesCurve" => series_curve(input),
        "learning" => learning(input),
        "powerFit" => power_fit(input),
        "convertRate" => convert_rate(input),
        "kmFromJoints" => km_from_joints(input),
        "lineTable" => line_table(input),
        "sCurve" => s_curve(input),
        "pearson" => pearson(input),
        "downtimeSplit" => downtime_split(input),
        "repairRates" => repair_rates(input),
        "histogram" => histogram(input),
        "pareto" => pareto(input),
        "rateToDuration" => rate_to_duration(input),
        "spiderFeed" => spider_feed(input),
        "airlFeed" => airl_feed(input),
        "riskFeed" => risk_feed(input),
        "earnedVsPlanned" => earned_vs_planned(input),
        "rateAlarm" => rate_alarm(input),
        "forecastFinish" => forecast_finish(input),
        "weeklyReport" => weekly_report(input),
        "monthRate" => month_rate(input),
        "tenderEstimate" => tender_estimate(input),
        _ => Err(format!("unknown rate function: {name}")),
    }
}
