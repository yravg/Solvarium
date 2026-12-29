//! Structural day-grid project validation (port of `app/src/engine/validate.ts`
//! plus `findCycle` / `cycleMessage` from `app/src/engine/engine.js`).
//!
//! Pure, read-only, zero-panic validation over JSON project representations.

use std::collections::{BTreeMap, HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::Value;

const CAP: usize = 200;

/// One validation error or warning.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ValidationIssue {
    pub code: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    pub message: String,
}

/// Complete structural validation report.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidationResult {
    pub ok: bool,
    pub errors: Vec<ValidationIssue>,
    pub warnings: Vec<ValidationIssue>,
    pub n_errors: usize,
    pub n_warnings: usize,
}

/// Optional CPM check summary passed to [`validate_project`].
#[derive(Debug, Clone, Default, Deserialize)]
pub struct CpmCheckLike {
    pub ok: Option<bool>,
    pub makespan: Option<f64>,
}

fn js_val_str(v: &Value) -> String {
    match v {
        Value::Null => "null".to_string(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => {
            if let Some(f) = n.as_f64() {
                if f.fract() == 0.0 && f.abs() < 1e15 {
                    format!("{}", f as i64)
                } else {
                    format!("{f}")
                }
            } else {
                n.to_string()
            }
        }
        Value::String(s) => s.clone(),
        Value::Array(_) => "[object Array]".to_string(),
        Value::Object(_) => "[object Object]".to_string(),
    }
}

fn js_opt_str(v: Option<&Value>) -> String {
    match v {
        None => "undefined".to_string(),
        Some(val) => js_val_str(val),
    }
}

fn is_bad_nonneg_num(v: Option<&Value>) -> bool {
    match v.and_then(Value::as_f64) {
        Some(n) => !n.is_finite() || n < 0.0,
        None => true,
    }
}

fn as_whole_int(v: Option<&Value>) -> Option<i64> {
    let f = v?.as_f64()?;
    if f.is_finite() && f.fract() == 0.0 {
        Some(f as i64)
    } else {
        None
    }
}

/// Iterative DFS along predecessors matching `findCycle` in `app/src/engine/engine.js`.
/// Returns one precedence loop as activity IDs in link order (`A -> B -> C -> A`), or `None`.
#[must_use]
pub fn find_cycle(activities: &[Value]) -> Option<Vec<String>> {
    let mut by: HashMap<&str, &Value> = HashMap::with_capacity(activities.len());
    for a in activities {
        if let Some(id) = a.get("id").and_then(Value::as_str) {
            by.insert(id, a);
        }
    }
    let mut state: HashMap<&str, u8> = HashMap::with_capacity(activities.len());
    for a0 in activities {
        let Some(start_id) = a0.get("id").and_then(Value::as_str) else {
            continue;
        };
        if state.contains_key(start_id) {
            continue;
        }
        let mut path: Vec<&str> = vec![start_id];
        let mut next: Vec<usize> = vec![0];
        state.insert(start_id, 1);
        while let Some(&id) = path.last() {
            let preds = by
                .get(id)
                .and_then(|v| v.get("preds"))
                .and_then(Value::as_array);
            let k = {
                let top = next.last_mut()?;
                let cur = *top;
                *top += 1;
                cur
            };
            let len = preds.map_or(0, Vec::len);
            if k >= len {
                state.insert(id, 2);
                path.pop();
                next.pop();
                continue;
            }
            let Some(q) = preds
                .and_then(|arr| arr.get(k))
                .and_then(|p| p.get("id"))
                .and_then(Value::as_str)
            else {
                continue;
            };
            if !by.contains_key(q) {
                continue;
            }
            match state.get(q).copied() {
                Some(2) => continue,
                Some(1) => {
                    if let Some(pos) = path.iter().position(|&x| x == q) {
                        let mut cyc: Vec<String> =
                            path[pos..].iter().rev().map(|s| (*s).to_string()).collect();
                        if cyc.is_empty() {
                            cyc.push(q.to_string());
                        }
                        return Some(cyc);
                    }
                }
                _ => {
                    state.insert(q, 1);
                    path.push(q);
                    next.push(0);
                }
            }
        }
    }
    None
}

/// Format a cycle message matching `cycleMessage` in `app/src/engine/engine.js`.
#[must_use]
pub fn cycle_message(cyc: &[String]) -> String {
    if cyc.is_empty() {
        return "Precedence cycle detected: ".to_string();
    }
    let mut parts: Vec<&str> = cyc.iter().map(String::as_str).collect();
    parts.push(cyc[0].as_str());
    format!("Precedence cycle detected: {}", parts.join(" -> "))
}

/// Validate a day-grid project JSON value before the engine sees it.
/// Matches `validateProject` in `app/src/engine/validate.ts` exactly.
#[must_use]
pub fn validate_project(project: &Value, cpm: Option<&CpmCheckLike>) -> ValidationResult {
    let mut errors: Vec<ValidationIssue> = Vec::new();
    let mut warnings: Vec<ValidationIssue> = Vec::new();
    let mut n_errors: usize = 0;
    let mut n_warnings: usize = 0;

    let mut push_err = |code: &str, id: Option<&str>, message: String| {
        n_errors += 1;
        if errors.len() < CAP {
            errors.push(ValidationIssue {
                code: code.to_string(),
                id: id.map(str::to_string),
                message,
            });
        }
    };
    let mut push_warn = |code: &str, id: Option<&str>, message: String| {
        n_warnings += 1;
        if warnings.len() < CAP {
            warnings.push(ValidationIssue {
                code: code.to_string(),
                id: id.map(str::to_string),
                message,
            });
        }
    };

    let Some(proj_obj) = project.as_object() else {
        push_err("project", None, "The project has no activity list.".into());
        return ValidationResult {
            ok: n_errors == 0,
            errors,
            warnings,
            n_errors,
            n_warnings,
        };
    };
    let Some(activities) = proj_obj.get("activities").and_then(Value::as_array) else {
        push_err("project", None, "The project has no activity list.".into());
        return ValidationResult {
            ok: n_errors == 0,
            errors,
            warnings,
            n_errors,
            n_warnings,
        };
    };

    let h_val = proj_obj.get("horizon");
    let h_int = as_whole_int(h_val);
    if !matches!(h_int, Some(h) if h >= 1) {
        push_err(
            "horizon",
            None,
            format!(
                "The horizon must be a whole number of days of at least 1 (found {}).",
                js_opt_str(h_val)
            ),
        );
    }

    let cals = proj_obj.get("calendars").and_then(Value::as_object);
    let default_cal_raw = proj_obj.get("defaultCal");
    let default_cal = default_cal_raw.and_then(Value::as_str).unwrap_or("");
    if !cals.is_some_and(|m| m.get(default_cal).is_some_and(|v| !v.is_null())) {
        push_err(
            "calendar",
            None,
            format!(
                "The default calendar \"{}\" does not exist.",
                js_opt_str(default_cal_raw)
            ),
        );
    }
    let mut cal_used: HashSet<String> = HashSet::new();

    let mut res_cap: HashMap<String, f64> = HashMap::new();
    if let Some(resources) = proj_obj.get("resources").and_then(Value::as_array) {
        for r in resources {
            let Some(robj) = r.as_object() else {
                push_err("resource-id", None, "A resource has no id.".into());
                continue;
            };
            let rid = robj.get("id").and_then(Value::as_str).unwrap_or("");
            if rid.is_empty() {
                push_err("resource-id", None, "A resource has no id.".into());
                continue;
            }
            if res_cap.contains_key(rid) {
                push_err(
                    "resource-dup",
                    Some(rid),
                    format!("Resource {rid} appears more than once."),
                );
            }
            let cap_val = robj.get("cap");
            if is_bad_nonneg_num(cap_val) {
                push_err(
                    "capacity",
                    Some(rid),
                    format!(
                        "Resource {rid} has capacity {}: it must be a number of at least 0.",
                        js_opt_str(cap_val)
                    ),
                );
            }
            res_cap.insert(
                rid.to_string(),
                cap_val.and_then(Value::as_f64).unwrap_or(f64::NAN),
            );
        }
    }

    let mut ids: HashSet<String> = HashSet::with_capacity(activities.len());
    for a in activities {
        let aobj = a.as_object();
        let Some(aid) = aobj
            .and_then(|o| o.get("id"))
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
        else {
            let name = aobj
                .and_then(|o| o.get("name"))
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty());
            let suffix = name.map_or_else(String::new, |n| format!(" ({n})"));
            push_err("id", None, format!("An activity has no id{suffix}."));
            continue;
        };
        if ids.contains(aid) {
            push_err(
                "id-dup",
                Some(aid),
                format!("Activity id {aid} appears more than once."),
            );
        }
        ids.insert(aid.to_string());
    }

    for a in activities {
        let Some(aobj) = a.as_object() else {
            continue;
        };
        let Some(id) = aobj
            .get("id")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
        else {
            continue;
        };
        let dur_val = aobj.get("dur");
        if is_bad_nonneg_num(dur_val) {
            push_err(
                "duration",
                Some(id),
                format!(
                    "{id}: duration {} is not valid (a number of at least 0).",
                    js_opt_str(dur_val)
                ),
            );
        }

        let a_cal_raw = aobj.get("cal").filter(|v| {
            !v.is_null() && v.as_str().is_none_or(|s| !s.is_empty())
        });
        let cal_id = a_cal_raw
            .and_then(Value::as_str)
            .unwrap_or(default_cal);
        let cal_entry = cals.and_then(|m| m.get(cal_id)).filter(|v| !v.is_null());
        if cal_entry.is_none() {
            let shown = if a_cal_raw.is_some() {
                js_opt_str(a_cal_raw)
            } else {
                js_opt_str(default_cal_raw)
            };
            push_err(
                "calendar",
                Some(id),
                format!("{id}: calendar \"{shown}\" does not exist."),
            );
        } else if dur_val.and_then(Value::as_f64).is_some_and(|d| d > 0.0)
            && !cal_used.contains(cal_id)
        {
            cal_used.insert(cal_id.to_string());
            if let Some(cobj) = cal_entry.and_then(Value::as_object) {
                if cobj
                    .get("workList")
                    .and_then(Value::as_array)
                    .is_some_and(Vec::is_empty)
                {
                    push_err(
                        "calendar-empty",
                        Some(id),
                        format!(
                            "Calendar \"{cal_id}\" has no working day, so {id} can never be scheduled."
                        ),
                    );
                }
                if let (Some(h), Some(ch)) = (
                    h_int,
                    cobj.get("horizon").and_then(Value::as_f64),
                ) && ch < (h as f64)
                {
                    let ch_str = js_val_str(&Value::from(ch));
                    push_warn(
                        "calendar-short",
                        Some(id),
                        format!(
                            "Calendar \"{cal_id}\" covers {ch_str} days but the horizon is {h}: work after day {ch_str} is clipped."
                        ),
                    );
                }
            }
        }

        match aobj.get("preds").and_then(Value::as_array) {
            None => {
                push_err(
                    "preds",
                    Some(id),
                    format!("{id}: the predecessor list is missing."),
                );
            }
            Some(preds) => {
                let mut seen: HashSet<String> = HashSet::new();
                for raw_p in preds {
                    let pobj = raw_p.as_object();
                    let pid_val = pobj.and_then(|o| o.get("id")).filter(|v| !v.is_null());
                    let Some(pid_v) = pid_val else {
                        push_err(
                            "link",
                            Some(id),
                            format!("{id}: a predecessor link has no id."),
                        );
                        continue;
                    };
                    let pid = js_val_str(pid_v);
                    let t_val = pobj.and_then(|o| o.get("type")).filter(|v| !v.is_null());
                    if let Some(tv) = t_val {
                        let ts = js_val_str(tv);
                        if !matches!(ts.as_str(), "FS" | "SS" | "FF" | "SF") {
                            push_err(
                                "link-type",
                                Some(id),
                                format!(
                                    "{id}: link from {pid} has type {ts} (use FS, SS, FF or SF)."
                                ),
                            );
                        }
                    }
                    let lag_val = pobj.and_then(|o| o.get("lag")).filter(|v| !v.is_null());
                    if let Some(lv) = lag_val
                        && !lv.as_f64().is_some_and(f64::is_finite)
                    {
                        push_err(
                            "lag",
                            Some(id),
                            format!(
                                "{id}: link from {pid} has lag {} (a number of days).",
                                js_val_str(lv)
                            ),
                        );
                    }
                    if !ids.contains(&pid) {
                        push_warn(
                            "link-unknown",
                            Some(id),
                            format!(
                                "{id}: predecessor {pid} is not in the project; the link is ignored."
                            ),
                        );
                    }
                    let t_eff = t_val
                        .and_then(Value::as_str)
                        .filter(|s| !s.is_empty())
                        .unwrap_or("FS");
                    let key = format!("{pid}|{t_eff}");
                    if seen.contains(&key) {
                        push_warn(
                            "link-dup",
                            Some(id),
                            format!(
                                "{id}: the {t_eff} link from {pid} is listed more than once."
                            ),
                        );
                    }
                    seen.insert(key);
                }
            }
        }

        if let Some(req) = aobj.get("req").and_then(Value::as_object) {
            for (rid, u) in req {
                if is_bad_nonneg_num(Some(u)) {
                    push_err(
                        "demand",
                        Some(id),
                        format!(
                            "{id}: demand {} on {rid} is not valid (a number of at least 0).",
                            js_val_str(u)
                        ),
                    );
                    continue;
                }
                let demand = u.as_f64().unwrap_or(0.0);
                if let Some(&cap) = res_cap.get(rid) {
                    if demand > cap {
                        push_warn(
                            "demand-over-cap",
                            Some(id),
                            format!(
                                "{id} needs {} {rid} but only {} exist: it can never be levelled.",
                                js_val_str(u),
                                js_val_str(&Value::from(cap))
                            ),
                        );
                    }
                } else if demand > 0.0 {
                    push_warn(
                        "demand-unknown",
                        Some(id),
                        format!(
                            "{id}: needs {rid}, which is not a resource of the project; the demand is ignored."
                        ),
                    );
                }
            }
        }
    }

    let cpm_ok = cpm.and_then(|c| c.ok).unwrap_or(false);
    let _ = push_err;
    let has_struct_err = errors
        .iter()
        .any(|e| matches!(e.code.as_str(), "preds" | "id" | "id-dup"));
    if !cpm_ok
        && !has_struct_err
        && let Some(cyc) = find_cycle(activities)
    {
        let first = cyc[0].clone();
        n_errors += 1;
        if errors.len() < CAP {
            errors.push(ValidationIssue {
                code: "cycle".to_string(),
                id: Some(first),
                message: cycle_message(&cyc),
            });
        }
    }

    if cpm_ok
        && let (Some(h), Some(ms)) = (h_int, cpm.and_then(|c| c.makespan))
        && ms >= (h as f64)
    {
        let ms_str = js_val_str(&Value::from(ms));
        push_warn(
            "horizon",
            None,
            format!(
                "The plan reaches day {ms_str} of the {h}-day horizon: dates past the end of the grid are clipped. Extend the horizon."
            ),
        );
    }

    ValidationResult {
        ok: n_errors == 0,
        errors,
        warnings,
        n_errors,
        n_warnings,
    }
}

/// Format the first `n` issues with a `(+k more)` suffix when `total > shown`.
#[must_use]
pub fn issue_text(list: &[ValidationIssue], n: usize, total: usize) -> String {
    let shown: Vec<&str> = list.iter().take(n).map(|i| i.message.as_str()).collect();
    let mut out = shown.join(" ");
    if total > shown.len() {
        out.push_str(&format!(" (+{} more)", total - shown.len()));
    }
    out
}

/// Group errors and warnings by code in insertion order with `(+k more)` counts.
#[must_use]
pub fn issue_lines(v: &ValidationResult) -> Vec<String> {
    fn group_lines(list: &[ValidationIssue], prefix: &str) -> Vec<String> {
        let mut order: Vec<&str> = Vec::new();
        let mut by: BTreeMap<&str, Vec<&ValidationIssue>> = BTreeMap::new();
        for i in list {
            let entry = by.entry(i.code.as_str()).or_insert_with(|| {
                order.push(i.code.as_str());
                Vec::new()
            });
            entry.push(i);
        }
        order
            .into_iter()
            .filter_map(|code| by.get(code))
            .map(|g| {
                let extra = if g.len() > 1 {
                    format!(" (+{} more)", g.len() - 1)
                } else {
                    String::new()
                };
                format!("{prefix}{}{extra}", g[0].message)
            })
            .collect()
    }
    let mut out = group_lines(&v.errors, "Error: ");
    out.extend(group_lines(&v.warnings, ""));
    out
}

/// Return issues present in `after` that were not present in `before`.
#[must_use]
pub fn new_issues(
    before: Option<&ValidationResult>,
    after: &ValidationResult,
    warnings: bool,
) -> Vec<ValidationIssue> {
    let key_of = |i: &ValidationIssue| {
        format!(
            "{}|{}",
            i.code,
            i.id.as_deref().unwrap_or("undefined")
        )
    };
    let had: HashSet<String> = before
        .map(|b| {
            let list = if warnings { &b.warnings } else { &b.errors };
            list.iter().map(key_of).collect()
        })
        .unwrap_or_default();
    let after_list = if warnings {
        &after.warnings
    } else {
        &after.errors
    };
    after_list
        .iter()
        .filter(|i| !had.contains(&key_of(i)))
        .cloned()
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn valid_project_passes() {
        let p = json!({
            "horizon": 100,
            "defaultCal": "5d",
            "calendars": { "5d": { "workList": [0, 1, 2], "horizon": 100 } },
            "resources": [{ "id": "R1", "cap": 4 }],
            "activities": [
                { "id": "A1", "dur": 5, "preds": [], "req": { "R1": 2 } },
                { "id": "A2", "dur": 3, "preds": [{ "id": "A1", "type": "FS", "lag": 0 }], "req": { "R1": 2 } }
            ]
        });
        let r = validate_project(&p, None);
        assert!(r.ok);
        assert_eq!(r.n_errors, 0);
        assert_eq!(r.n_warnings, 0);
    }

    #[test]
    fn detects_cycle_and_malformed_inputs() {
        let r_null = validate_project(&Value::Null, None);
        assert!(!r_null.ok);
        assert_eq!(r_null.errors[0].code, "project");

        let p = json!({
            "horizon": 10,
            "defaultCal": "5d",
            "calendars": { "5d": { "workList": [0, 1], "horizon": 10 } },
            "activities": [
                { "id": "A", "dur": 2, "preds": [{ "id": "B", "type": "FS" }] },
                { "id": "B", "dur": 2, "preds": [{ "id": "A", "type": "FS" }] }
            ]
        });
        let r = validate_project(&p, None);
        assert!(!r.ok);
        assert!(r.errors.iter().any(|e| e.code == "cycle"));
    }
}
