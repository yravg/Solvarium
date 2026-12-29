//! Pure P6 analysis cores folded into `solvarium-p6-cpm`:
//! - Baseline Comparison / Schedule Diff & EVM (`app/src/analysis/baselines/baselines.js`)
//! - Global Change AST evaluator & dry-run patch generator (`app/src/analysis/globalChange/globalChange.js`)
//! - Standalone 21-point resource curve weights, proration & spreading (`app/src/workspace/logic/curves.js`)

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

// ---------------------------------------------------------------------------
// 1. 21-Point Resource Curve Weights & Proration (curves.js)
// ---------------------------------------------------------------------------

pub fn preset_curve_points(name: &str) -> Option<[f64; 21]> {
    match name {
        "uniform" => Some([1.0; 21]),
        "front" => {
            let mut a = [0.0; 21];
            for (i, slot) in a.iter_mut().enumerate() {
                *slot = 2.0 - 1.8 * (i as f64) / 20.0;
            }
            Some(a)
        }
        "back" => {
            let mut a = [0.0; 21];
            for (i, slot) in a.iter_mut().enumerate() {
                *slot = 0.2 + 1.8 * (i as f64) / 20.0;
            }
            Some(a)
        }
        "bell" => {
            let mut a = [0.0; 21];
            for (i, slot) in a.iter_mut().enumerate() {
                *slot = 0.1 + (std::f64::consts::PI * (i as f64) / 20.0).sin();
            }
            Some(a)
        }
        _ => None,
    }
}

/// Exact port of `curves.js` `curveWeights(curve, n)`.
pub fn curve_weights(curve: &Value, n: usize) -> Vec<f64> {
    if n == 0 {
        return Vec::new();
    }
    let pts: Option<[f64; 21]> = if let Some(s) = curve.as_str() {
        if s == "uniform" {
            return vec![1.0; n];
        }
        preset_curve_points(s)
    } else if let Some(arr) = curve.as_array() {
        if arr.len() == 21 {
            let mut p = [0.0; 21];
            let mut valid = true;
            let mut any_pos = false;
            for (i, v) in arr.iter().enumerate() {
                if let Some(f) = v.as_f64()
                    && f.is_finite()
                    && f >= 0.0
                {
                    p[i] = f;
                    if f > 0.0 {
                        any_pos = true;
                    }
                } else {
                    valid = false;
                    break;
                }
            }
            if valid && any_pos { Some(p) } else { None }
        } else {
            None
        }
    } else {
        None
    };

    let Some(pts) = pts else {
        return vec![1.0; n];
    };

    let nf = n as f64;
    let mut w = Vec::with_capacity(n);
    let mut sum = 0.0;
    for k in 0..n {
        let x = ((k as f64) + 0.5) / nf;
        let f = x * 20.0;
        let i = (f.floor() as usize).min(19);
        let val = pts[i] + (pts[i + 1] - pts[i]) * (f - (i as f64));
        sum += val;
        w.push(val);
    }
    if sum > 0.0 {
        for v in &mut w {
            *v = *v * nf / sum;
        }
        w
    } else {
        vec![1.0; n]
    }
}

/// Exact port of `curves.js` `prorateCurve21(points)`.
pub fn prorate_curve_21(points: &[f64]) -> Vec<f64> {
    let mut arr = [0.0; 21];
    let mut sum = 0.0;
    for (i, slot) in arr.iter_mut().enumerate() {
        let v = points.get(i).copied().unwrap_or(0.0);
        let clamped = if v.is_finite() && v > 0.0 { v } else { 0.0 };
        *slot = clamped;
        sum += clamped;
    }
    if sum <= 0.0 || !sum.is_finite() {
        let mut lin = vec![4.76; 21];
        lin[20] = 4.8;
        return lin;
    }
    let round2 = |x: f64| (x * 100.0).round() / 100.0;
    let mut scaled: Vec<f64> = arr.iter().map(|&v| round2((v / sum) * 100.0)).collect();
    let scaled_sum: f64 = scaled.iter().sum();
    let diff = round2(100.0 - scaled_sum);
    let mut max_idx = 0usize;
    for i in 1..21 {
        if scaled[i] > scaled[max_idx] {
            max_idx = i;
        }
    }
    scaled[max_idx] = round2(scaled[max_idx] + diff);
    scaled
}

/// Spread total units across `n` buckets using `curveWeights(curve, n)`.
pub fn spread_resource_curve(curve: &Value, total_units: f64, n: usize) -> Vec<f64> {
    if n == 0 {
        return Vec::new();
    }
    let weights = curve_weights(curve, n);
    let per_bucket = total_units / (n as f64);
    weights.into_iter().map(|w| w * per_bucket).collect()
}

// ---------------------------------------------------------------------------
// 2. Baseline Comparison / Schedule Diff & EVM (baselines.js)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BaselineSnapAct {
    pub id: String,
    pub name: String,
    pub wbs: String,
    pub dur: f64,
    #[serde(rename = "remDur")]
    pub rem_dur: f64,
    pub start: f64,
    pub finish: f64,
    pub cost: f64,
    #[serde(default)]
    pub asg: Vec<Value>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct BaselineDiffOpts {
    #[serde(rename = "addNew", default = "b_true")]
    pub add_new: bool,
    #[serde(rename = "deleteRemoved", default)]
    pub delete_removed: bool,
    #[serde(rename = "updateDates", default = "b_true")]
    pub update_dates: bool,
    #[serde(rename = "updateAssignments", default = "b_true")]
    pub update_assignments: bool,
}

fn b_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize)]
pub struct BaselineDiffRow {
    pub id: String,
    pub action: String,
    pub field: String,
    pub before: String,
    pub after: String,
    pub selected: bool,
    pub snap: Option<BaselineSnapAct>,
}

#[derive(Debug, Clone, Serialize)]
pub struct BaselineDiffCounts {
    pub added: usize,
    pub modified: usize,
    pub deleted: usize,
    pub selected: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct BaselineDiffResult {
    pub ok: bool,
    pub rows: Vec<BaselineDiffRow>,
    pub counts: BaselineDiffCounts,
}

fn fmt_num_js(x: f64) -> String {
    if (x - x.trunc()).abs() < 1e-12 {
        format!("{}", x as i64)
    } else {
        format!("{x}")
    }
}

/// Pure baseline update diff matching `baselines.js` `previewUpdateBaseline`.
pub fn preview_update_baseline(
    baseline_acts: &[BaselineSnapAct],
    current_acts: &[BaselineSnapAct],
    opts: &BaselineDiffOpts,
) -> BaselineDiffResult {
    let bl_map: HashMap<&str, &BaselineSnapAct> =
        baseline_acts.iter().map(|a| (a.id.as_str(), a)).collect();
    let cur_map: HashMap<&str, &BaselineSnapAct> =
        current_acts.iter().map(|a| (a.id.as_str(), a)).collect();
    let mut rows = Vec::new();
    for a in current_acts {
        let Some(old) = bl_map.get(a.id.as_str()) else {
            rows.push(BaselineDiffRow {
                id: a.id.clone(),
                action: "Added".into(),
                field: "New Activity".into(),
                before: "—".into(),
                after: format!("{} ({}d)", a.name, fmt_num_js(a.dur)),
                selected: opts.add_new,
                snap: Some(a.clone()),
            });
            continue;
        };
        if (old.dur - a.dur).abs() > 1e-12 || (old.rem_dur - a.rem_dur).abs() > 1e-12 {
            rows.push(BaselineDiffRow {
                id: a.id.clone(),
                action: "Modified".into(),
                field: "Duration / Remaining".into(),
                before: format!("{}d / {}d", fmt_num_js(old.dur), fmt_num_js(old.rem_dur)),
                after: format!("{}d / {}d", fmt_num_js(a.dur), fmt_num_js(a.rem_dur)),
                selected: opts.update_dates,
                snap: Some(a.clone()),
            });
        } else if (old.start - a.start).abs() > 1e-12 || (old.finish - a.finish).abs() > 1e-12 {
            rows.push(BaselineDiffRow {
                id: a.id.clone(),
                action: "Modified".into(),
                field: "Dates (Start / Finish)".into(),
                before: format!("D{}..D{}", fmt_num_js(old.start), fmt_num_js(old.finish)),
                after: format!("D{}..D{}", fmt_num_js(a.start), fmt_num_js(a.finish)),
                selected: opts.update_dates,
                snap: Some(a.clone()),
            });
        } else if (old.cost - a.cost).abs() > 1e-12 {
            rows.push(BaselineDiffRow {
                id: a.id.clone(),
                action: "Modified".into(),
                field: "Budgeted Cost".into(),
                before: format!("${}", fmt_num_js(old.cost)),
                after: format!("${}", fmt_num_js(a.cost)),
                selected: opts.update_assignments,
                snap: Some(a.clone()),
            });
        }
    }
    for old in baseline_acts {
        if !cur_map.contains_key(old.id.as_str()) {
            rows.push(BaselineDiffRow {
                id: old.id.clone(),
                action: "Deleted".into(),
                field: "Removed Scope".into(),
                before: old.name.clone(),
                after: "Removed".into(),
                selected: opts.delete_removed,
                snap: None,
            });
        }
    }
    let counts = BaselineDiffCounts {
        added: rows.iter().filter(|r| r.action == "Added").count(),
        modified: rows.iter().filter(|r| r.action == "Modified").count(),
        deleted: rows.iter().filter(|r| r.action == "Deleted").count(),
        selected: rows.iter().filter(|r| r.selected).count(),
    };
    BaselineDiffResult {
        ok: true,
        rows,
        counts,
    }
}

// ---------------------------------------------------------------------------
// 3. Global Change AST Evaluator & Dry-Run Patch Generator (globalChange.js)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Deserialize)]
pub struct GcCond {
    pub field: String,
    #[serde(default = "gc_eq")]
    pub op: String,
    #[serde(default)]
    pub value: Value,
}

fn gc_eq() -> String {
    "eq".into()
}

#[derive(Debug, Clone, Deserialize)]
pub struct GcAssign {
    pub field: String,
    #[serde(default = "gc_set")]
    pub op: String,
    #[serde(default)]
    pub value: Value,
}

fn gc_set() -> String {
    "=".into()
}

#[derive(Debug, Clone, Deserialize)]
pub struct GcSpec {
    #[serde(default = "gc_acts")]
    pub subject: String,
    #[serde(rename = "matchMode", default = "gc_all")]
    pub match_mode: String,
    #[serde(rename = "ifRows", default)]
    pub if_rows: Vec<GcCond>,
    #[serde(rename = "thenRows", default)]
    pub then_rows: Vec<GcAssign>,
    #[serde(rename = "elseRows", default)]
    pub else_rows: Vec<GcAssign>,
}

fn gc_acts() -> String {
    "activities".into()
}
fn gc_all() -> String {
    "all".into()
}

#[derive(Debug, Clone, Deserialize)]
pub struct GcItem {
    #[serde(rename = "itemId")]
    pub item_id: String,
    #[serde(rename = "itemLabel")]
    pub item_label: String,
    #[serde(rename = "actId")]
    pub act_id: Option<String>,
    #[serde(rename = "resId")]
    pub res_id: Option<String>,
    #[serde(rename = "expIdx")]
    pub exp_idx: Option<usize>,
    #[serde(default)]
    pub milestone: bool,
    #[serde(default)]
    pub status: String,
    pub fields: HashMap<String, Value>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct GcEvalInput {
    pub spec: GcSpec,
    pub items: Vec<GcItem>,
    #[serde(rename = "dataDate", default)]
    pub data_date: f64,
    #[serde(rename = "projectStart", default)]
    pub project_start: f64,
    #[serde(rename = "projectFinish", default)]
    pub project_finish: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct GcDiffRow {
    #[serde(rename = "itemId")]
    pub item_id: String,
    #[serde(rename = "itemLabel")]
    pub item_label: String,
    #[serde(rename = "actId", skip_serializing_if = "Option::is_none")]
    pub act_id: Option<String>,
    #[serde(rename = "resId", skip_serializing_if = "Option::is_none")]
    pub res_id: Option<String>,
    #[serde(rename = "expIdx", skip_serializing_if = "Option::is_none")]
    pub exp_idx: Option<usize>,
    pub field: String,
    #[serde(rename = "fieldLabel")]
    pub field_label: String,
    #[serde(rename = "oldVal")]
    pub old_val: Value,
    #[serde(rename = "newVal")]
    pub new_val: Value,
    pub status: String,
    pub reason: String,
    pub branch: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct GcEvalResult {
    pub ok: bool,
    pub subject: String,
    pub evaluated: usize,
    pub diffs: Vec<GcDiffRow>,
    #[serde(rename = "okCount")]
    pub ok_count: usize,
    #[serde(rename = "warnCount")]
    pub warn_count: usize,
    #[serde(rename = "errCount")]
    pub err_count: usize,
}

fn gc_field_meta(subject: &str, field: &str) -> (&'static str, String) {
    match (subject, field) {
        ("activities", "status") => ("text", "Activity Status".into()),
        ("activities", "dur") => ("num", "Original Duration".into()),
        ("activities", "remDur") => ("num", "Remaining Duration".into()),
        ("activities", "tf") => ("num", "Total Float".into()),
        ("activities", "ff") => ("num", "Free Float".into()),
        ("activities", "start") => ("day", "Start".into()),
        ("activities", "finish") => ("day", "Finish".into()),
        ("activities", "calendar") => ("text", "Calendar".into()),
        ("activities", "wbs") => ("text", "WBS".into()),
        ("activities", "name") => ("text", "Activity Name".into()),
        ("activities", "pct") => ("num", "% Complete".into()),
        ("activities", "responsible") => ("text", "Responsible / Contractor".into()),
        ("activities", "type") => ("text", "Activity Type".into()),
        ("activities", "udf:Risk Flag") => ("text", "UDF: Risk Flag".into()),
        ("activities", "udf:Notes") => ("text", "UDF: Notes".into()),
        ("activities", "code:Phase") => ("text", "Code: Phase".into()),
        ("activities", f) if f.starts_with("code:") => ("text", format!("Code: {}", &f[5..])),
        ("activities", f) if f.starts_with("udf:") => ("text", format!("UDF: {}", &f[4..])),
        ("assignments", "resource") => ("text", "Resource ID".into()),
        ("assignments", "units") => ("num", "Units / Day".into()),
        ("assignments", "budgetUnits") => ("num", "Budgeted Units".into()),
        ("assignments", "remUnits") => ("num", "Remaining Units".into()),
        ("assignments", "actualUnits") => ("num", "Actual Units".into()),
        ("assignments", "rate") => ("num", "Price / Unit".into()),
        ("expenses", "name") => ("text", "Expense Item".into()),
        ("expenses", "category") => ("text", "Category".into()),
        ("expenses", "budgetCost") => ("num", "Budgeted Cost".into()),
        ("expenses", "actualCost") => ("num", "Actual Cost".into()),
        ("expenses", "remCost") => ("num", "Remaining Cost".into()),
        _ => ("text", field.to_owned()),
    }
}

/// Exact port of `globalChange.js` `resolveRelativeDay`.
pub fn resolve_relative_day(raw: &Value, dd: f64, ps: f64, pf: f64) -> Option<f64> {
    if let Some(n) = raw.as_f64() {
        return n.is_finite().then_some(n);
    }
    let s = raw.as_str()?.trim().to_ascii_uppercase();
    if s.is_empty() {
        return None;
    }
    for (tok, base) in [("DD", dd), ("PS", ps), ("PF", pf)] {
        if let Some(rest) = s.strip_prefix(tok) {
            let r = rest.trim();
            if r.is_empty() {
                return Some(base);
            }
            let (sign, after_sign) = if let Some(x) = r.strip_prefix('+') {
                (1.0, x.trim())
            } else if let Some(x) = r.strip_prefix('-') {
                (-1.0, x.trim())
            } else {
                continue;
            };
            let (num_str, mult) = if let Some(x) = after_sign.strip_suffix('W') {
                (x.trim(), 7.0)
            } else if let Some(x) = after_sign.strip_suffix('M') {
                (x.trim(), 30.0)
            } else if let Some(x) = after_sign.strip_suffix('D') {
                (x.trim(), 1.0)
            } else {
                (after_sign, 1.0)
            };
            let n: f64 = num_str.parse().ok()?;
            return Some(base + sign * n * mult);
        }
    }
    let stripped = s.strip_suffix('D').unwrap_or(&s).trim();
    stripped.parse::<f64>().ok().filter(|n| n.is_finite())
}

fn val_to_f64(v: &Value) -> Option<f64> {
    if let Some(n) = v.as_f64() {
        return n.is_finite().then_some(n);
    }
    v.as_str()
        .and_then(|s| s.trim().parse::<f64>().ok())
        .filter(|n| n.is_finite())
}

fn val_to_str(v: &Value) -> String {
    match v {
        Value::Null => String::new(),
        Value::String(s) => s.clone(),
        Value::Number(n) => {
            if let Some(f) = n.as_f64() {
                fmt_num_js(f)
            } else {
                n.to_string()
            }
        }
        Value::Bool(b) => b.to_string(),
        other => other.to_string(),
    }
}

fn compare_val(
    actual: &Value,
    op: &str,
    target: &Value,
    kind: &str,
    dd: f64,
    ps: f64,
    pf: f64,
) -> bool {
    if kind == "day" || kind == "num" {
        let (Some(a), Some(b)) = (val_to_f64(actual), resolve_relative_day(target, dd, ps, pf))
        else {
            return false;
        };
        return match op {
            "eq" => (a - b).abs() < 1e-6,
            "neq" => (a - b).abs() >= 1e-6,
            "lt" => a < b,
            "lte" => a <= b,
            "gt" => a > b,
            "gte" => a >= b,
            _ => false,
        };
    }
    let a = val_to_str(actual).trim().to_lowercase();
    let b = val_to_str(target).trim().to_lowercase();
    match op {
        "eq" => a == b,
        "neq" => a != b,
        "contains" => a.contains(&b),
        "startsWith" => a.starts_with(&b),
        "lt" => a < b,
        "lte" => a <= b,
        "gt" => a > b,
        "gte" => a >= b,
        _ => false,
    }
}

fn round2_num(x: f64) -> Value {
    let r = (x * 100.0).round() / 100.0;
    if (r - r.trunc()).abs() < 1e-12 {
        json!(r as i64)
    } else {
        json!(r)
    }
}

fn compute_next_val(
    cur_val: &Value,
    asg: &GcAssign,
    kind: &str,
    dd: f64,
    ps: f64,
    pf: f64,
) -> Result<Value, &'static str> {
    if kind == "num" || kind == "day" {
        let cur = val_to_f64(cur_val).unwrap_or(0.0);
        let Some(rhs) = resolve_relative_day(&asg.value, dd, ps, pf) else {
            return Err("Invalid numeric value");
        };
        return match asg.op.as_str() {
            "=" => Ok(round2_num(rhs)),
            "+" => Ok(round2_num(cur + rhs)),
            "-" => Ok(round2_num((cur - rhs).max(0.0))),
            "*" => Ok(round2_num(cur * rhs)),
            "/" => {
                if rhs.abs() < 1e-9 {
                    Err("Division by zero")
                } else {
                    Ok(round2_num(cur / rhs))
                }
            }
            _ => Ok(Value::String(val_to_str(&asg.value))),
        };
    }
    Ok(Value::String(val_to_str(&asg.value)))
}

/// Pure deterministic Global Change evaluator matching `app/src/analysis/globalChange/globalChange.js`.
pub fn evaluate_global_change(input: &GcEvalInput) -> GcEvalResult {
    let subject = input.spec.subject.as_str();
    let if_rows: Vec<&GcCond> = input
        .spec
        .if_rows
        .iter()
        .filter(|r| !r.field.is_empty())
        .collect();
    let then_rows: Vec<&GcAssign> = input
        .spec
        .then_rows
        .iter()
        .filter(|r| !r.field.is_empty())
        .collect();
    let else_rows: Vec<&GcAssign> = input
        .spec
        .else_rows
        .iter()
        .filter(|r| !r.field.is_empty())
        .collect();
    let match_all = input.spec.match_mode != "any";
    let mut diffs = Vec::new();

    for item in &input.items {
        let eval_cond = |c: &&GcCond| {
            let (kind, _) = gc_field_meta(subject, &c.field);
            let actual = item.fields.get(&c.field).unwrap_or(&Value::Null);
            compare_val(
                actual,
                &c.op,
                &c.value,
                kind,
                input.data_date,
                input.project_start,
                input.project_finish,
            )
        };
        let matched = if if_rows.is_empty() {
            true
        } else if match_all {
            if_rows.iter().all(eval_cond)
        } else {
            if_rows.iter().any(eval_cond)
        };
        let branch = if matched { "then" } else { "else" };
        let assigns = if matched { &then_rows } else { &else_rows };

        for asg in assigns {
            let (kind, field_label) = gc_field_meta(subject, &asg.field);
            let old_val = item.fields.get(&asg.field).cloned().unwrap_or(Value::Null);
            if subject == "activities"
                && item.milestone
                && matches!(asg.field.as_str(), "calendar" | "dur" | "remDur")
            {
                diffs.push(GcDiffRow {
                    item_id: item.item_id.clone(),
                    item_label: item.item_label.clone(),
                    act_id: None,
                    res_id: None,
                    exp_idx: None,
                    field: asg.field.clone(),
                    field_label,
                    old_val,
                    new_val: Value::String("Skipped (Milestone)".into()),
                    status: "warning".into(),
                    reason: "Milestone activity cannot change duration or calendar".into(),
                    branch: branch.into(),
                });
                continue;
            }
            if subject == "activities"
                && item.status == "Complete"
                && matches!(asg.field.as_str(), "dur" | "remDur" | "start")
            {
                diffs.push(GcDiffRow {
                    item_id: item.item_id.clone(),
                    item_label: item.item_label.clone(),
                    act_id: None,
                    res_id: None,
                    exp_idx: None,
                    field: asg.field.clone(),
                    field_label,
                    old_val,
                    new_val: Value::String("Skipped (Complete)".into()),
                    status: "warning".into(),
                    reason: "Completed activity is read-only for remaining schedule fields".into(),
                    branch: branch.into(),
                });
                continue;
            }
            match compute_next_val(
                &old_val,
                asg,
                kind,
                input.data_date,
                input.project_start,
                input.project_finish,
            ) {
                Err(err) => {
                    diffs.push(GcDiffRow {
                        item_id: item.item_id.clone(),
                        item_label: item.item_label.clone(),
                        act_id: None,
                        res_id: None,
                        exp_idx: None,
                        field: asg.field.clone(),
                        field_label,
                        old_val,
                        new_val: Value::String(err.into()),
                        status: "error".into(),
                        reason: err.into(),
                        branch: branch.into(),
                    });
                }
                Ok(new_val) => {
                    if val_to_str(&old_val) == val_to_str(&new_val) {
                        continue;
                    }
                    diffs.push(GcDiffRow {
                        item_id: item.item_id.clone(),
                        item_label: item.item_label.clone(),
                        act_id: item.act_id.clone(),
                        res_id: item.res_id.clone(),
                        exp_idx: item.exp_idx,
                        field: asg.field.clone(),
                        field_label,
                        old_val,
                        new_val,
                        status: "ok".into(),
                        reason: String::new(),
                        branch: branch.into(),
                    });
                }
            }
        }
    }

    let ok_count = diffs.iter().filter(|d| d.status == "ok").count();
    let warn_count = diffs.iter().filter(|d| d.status == "warning").count();
    let err_count = diffs.iter().filter(|d| d.status == "error").count();
    GcEvalResult {
        ok: true,
        subject: subject.to_owned(),
        evaluated: input.items.len(),
        diffs,
        ok_count,
        warn_count,
        err_count,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn curve_weights_and_prorate_match_js() {
        let w = curve_weights(&json!("front"), 5);
        assert_eq!(w.len(), 5);
        let sum: f64 = w.iter().sum();
        assert!((sum - 5.0).abs() < 1e-12);
        assert!(w[0] > w[4]);

        let p = prorate_curve_21(&[10.0; 21]);
        let ps: f64 = p.iter().sum();
        assert!((ps - 100.0).abs() < 1e-9);
    }

    #[test]
    fn baseline_diff_and_global_change_work() {
        let bl = vec![BaselineSnapAct {
            id: "A1".into(),
            name: "One".into(),
            wbs: "1.0".into(),
            dur: 5.0,
            rem_dur: 5.0,
            start: 0.0,
            finish: 5.0,
            cost: 500.0,
            asg: vec![],
        }];
        let cur = vec![
            BaselineSnapAct {
                id: "A1".into(),
                name: "One".into(),
                wbs: "1.0".into(),
                dur: 8.0,
                rem_dur: 8.0,
                start: 0.0,
                finish: 8.0,
                cost: 500.0,
                asg: vec![],
            },
            BaselineSnapAct {
                id: "A2".into(),
                name: "Two".into(),
                wbs: "1.0".into(),
                dur: 3.0,
                rem_dur: 3.0,
                start: 8.0,
                finish: 11.0,
                cost: 300.0,
                asg: vec![],
            },
        ];
        let diff = preview_update_baseline(
            &bl,
            &cur,
            &BaselineDiffOpts {
                add_new: true,
                delete_removed: false,
                update_dates: true,
                update_assignments: true,
            },
        );
        assert_eq!(diff.counts.modified, 1);
        assert_eq!(diff.counts.added, 1);
        assert_eq!(diff.counts.selected, 2);

        assert_eq!(
            resolve_relative_day(&json!("DD+3W"), 10.0, 0.0, 50.0),
            Some(31.0)
        );
        let gc = evaluate_global_change(&GcEvalInput {
            spec: GcSpec {
                subject: "activities".into(),
                match_mode: "all".into(),
                if_rows: vec![GcCond {
                    field: "start".into(),
                    op: "lte".into(),
                    value: json!("DD+3W"),
                }],
                then_rows: vec![GcAssign {
                    field: "dur".into(),
                    op: "*".into(),
                    value: json!("1.1"),
                }],
                else_rows: vec![],
            },
            items: vec![GcItem {
                item_id: "A1".into(),
                item_label: "One".into(),
                act_id: None,
                res_id: None,
                exp_idx: None,
                milestone: false,
                status: "Not Started".into(),
                fields: HashMap::from([("start".into(), json!(12)), ("dur".into(), json!(10))]),
            }],
            data_date: 10.0,
            project_start: 0.0,
            project_finish: 50.0,
        });
        assert_eq!(gc.ok_count, 1);
        assert_eq!(gc.diffs[0].new_val, json!(11));
    }
}
