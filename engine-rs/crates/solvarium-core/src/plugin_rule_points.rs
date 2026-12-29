//! Pure Rust port of `app/src/plugins/rulePoints.ts` (PLG-031 / PLG-032).
//! The ten engine extension points: JSON input shaping, strict output validation,
//! and host-side result transforms (order, check rows, field values, duration
//! proposals, Monte Carlo risk config/summary, cost rollup, strategy ranking,
//! and export file descriptors).

use std::collections::{BTreeMap, HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

pub const POINTS: &[&str] = &[
    "priority.rule",
    "check.pack",
    "field.calc",
    "calendar.pack",
    "duration.model",
    "risk.model",
    "cost.rule",
    "objective",
    "import.format",
    "export.format",
];

const LINK_TYPES: &[&str] = &["FS", "SS", "FF", "SF"];
const STATUS_TYPES: &[&str] = &["pass", "warn", "fail", "n/c"];
const DIST_TYPES: &[&str] = &["tri", "pert", "uni", "logn"];
const MAX_TEXT: usize = 8 * 1_048_576;

fn is_fin(v: &Value) -> bool {
    v.as_f64().is_some_and(f64::is_finite)
}

fn as_int_range(v: &Value, lo: i64, hi: i64) -> Option<i64> {
    if let Some(n) = v.as_i64() {
        return (lo..=hi).contains(&n).then_some(n);
    }
    if let Some(f) = v.as_f64()
        && f.is_finite()
        && f.fract() == 0.0
        && f >= lo as f64
        && f <= hi as f64
    {
        return Some(f as i64);
    }
    None
}

fn is_iso_date(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 10
        && b[0..4].iter().all(u8::is_ascii_digit)
        && b[4] == b'-'
        && b[5..7].iter().all(u8::is_ascii_digit)
        && b[7] == b'-'
        && b[8..10].iter().all(u8::is_ascii_digit)
}

fn is_cal_id(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 40
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'.' | b'-'))
}

fn is_export_name(s: &str) -> bool {
    let Some(dot) = s.rfind('.') else {
        return false;
    };
    let stem = &s[..dot];
    let ext = &s[dot + 1..];
    if stem.is_empty() || stem.len() > 101 || ext.is_empty() || ext.len() > 8 {
        return false;
    }
    let sb = stem.as_bytes();
    let first_ok = sb[0].is_ascii_alphanumeric() || sb[0] == b'_';
    let rest_ok = sb[1..]
        .iter()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b' ' | b'.' | b'(' | b')' | b'-'));
    let ext_ok = ext.bytes().all(|b| b.is_ascii_alphanumeric());
    first_ok && rest_ok && ext_ok
}

fn is_mime(s: &str) -> bool {
    let Some(slash) = s.find('/') else {
        return false;
    };
    if s[slash + 1..].contains('/') {
        return false;
    }
    let a = &s[..slash];
    let b = &s[slash + 1..];
    let ok = |part: &str| {
        !part.is_empty()
            && part
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'.' | b'+' | b'-'))
    };
    ok(a) && ok(b)
}

fn ids_of(input: &Value) -> HashSet<String> {
    input
        .get("activities")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|a| a.get("id").and_then(Value::as_str).map(String::from))
                .collect()
        })
        .unwrap_or_default()
}

fn map_over<F>(m: Option<&Value>, ids: &HashSet<String>, ok: F, what: &str) -> String
where
    F: Fn(&Value) -> String,
{
    let Some(obj) = m.and_then(Value::as_object) else {
        return format!("{what} must be an object {{ activityId: value }}");
    };
    for (k, v) in obj {
        if !ids.contains(k) {
            return format!("{what}: \"{k}\" is not an activity of this project");
        }
        let e = ok(v);
        if !e.is_empty() {
            return format!("{what}.{k} {e}");
        }
    }
    String::new()
}

/// The schedule as a rule sees it: plain JSON, CPM dates on the day grid.
#[must_use]
pub fn schedule_input(project: &Value, cpm: Option<&Value>) -> Value {
    let ok = cpm
        .and_then(|c| c.get("ok"))
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let at = |field: &str, id: &str| -> Value {
        if !ok {
            return Value::Null;
        }
        cpm.and_then(|c| c.get(field))
            .and_then(|m| m.get(id))
            .filter(|v| !v.is_null())
            .cloned()
            .unwrap_or(Value::Null)
    };
    let default_cal = project
        .get("defaultCal")
        .and_then(Value::as_str)
        .unwrap_or("");
    let data_date = project
        .get("dataDate")
        .and_then(Value::as_f64)
        .map(|v| v as i64)
        .unwrap_or(0);
    let activities: Vec<Value> = project
        .get("activities")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .map(|a| {
                    let id = a.get("id").and_then(Value::as_str).unwrap_or("");
                    let preds: Vec<Value> = a
                        .get("preds")
                        .and_then(Value::as_array)
                        .map(|ps| {
                            ps.iter()
                                .map(|p| {
                                    json!({
                                        "id": p.get("id").cloned().unwrap_or(Value::Null),
                                        "type": p.get("type").and_then(Value::as_str).unwrap_or("FS"),
                                        "lag": p.get("lag").cloned().filter(|v| !v.is_null()).unwrap_or(json!(0)),
                                    })
                                })
                                .collect()
                        })
                        .unwrap_or_default();
                    let req = a
                        .get("req")
                        .and_then(Value::as_object)
                        .cloned()
                        .map(Value::Object)
                        .unwrap_or_else(|| json!({}));
                    json!({
                        "id": a.get("id").cloned().unwrap_or(Value::Null),
                        "name": a.get("name").and_then(Value::as_str).unwrap_or(""),
                        "wbs": a.get("wbs").and_then(Value::as_str).unwrap_or(""),
                        "dur": a.get("dur").cloned().unwrap_or(Value::Null),
                        "cal": a.get("cal").and_then(Value::as_str).filter(|s| !s.is_empty()).unwrap_or(default_cal),
                        "preds": preds,
                        "req": req,
                        "cost": a.get("cost").cloned().unwrap_or(Value::Null),
                        "ES": at("ES", id),
                        "EF": at("EF", id),
                        "LS": at("LS", id),
                        "LF": at("LF", id),
                        "TF": at("TF", id),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    let resources: Vec<Value> = project
        .get("resources")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .map(|r| {
                    let id = r.get("id").and_then(Value::as_str).unwrap_or("");
                    let name = r
                        .get("name")
                        .and_then(Value::as_str)
                        .filter(|s| !s.is_empty())
                        .unwrap_or(id);
                    json!({
                        "id": r.get("id").cloned().unwrap_or(Value::Null),
                        "name": name,
                        "cap": r.get("cap").cloned().unwrap_or(Value::Null),
                        "rate": r.get("rate").cloned().unwrap_or(Value::Null),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    let makespan = if ok {
        cpm.and_then(|c| {
            c.get("makespanWd")
                .filter(|v| !v.is_null())
                .or_else(|| c.get("makespan"))
        })
        .cloned()
        .unwrap_or(Value::Null)
    } else {
        Value::Null
    };
    json!({
        "name": project.get("name").and_then(Value::as_str).unwrap_or(""),
        "dataDate": data_date,
        "defaultCal": default_cal,
        "activities": activities,
        "resources": resources,
        "makespan": makespan,
    })
}

/// Shape the input object for a specific engine rule extension point.
#[must_use]
pub fn input_of(point: &str, project: &Value, ctx: &Value) -> Value {
    if point == "import.format" {
        return json!({
            "name": ctx.get("name").and_then(Value::as_str).unwrap_or(""),
            "text": ctx.get("text").and_then(Value::as_str).unwrap_or(""),
        });
    }
    let mut base = schedule_input(project, ctx.get("cpm"));
    if let Some(obj) = base.as_object_mut() {
        if point == "objective" {
            let strategies: Vec<Value> = ctx
                .get("strategies")
                .and_then(Value::as_array)
                .map(|arr| {
                    arr.iter()
                        .map(|s| {
                            json!({
                                "id": s.get("id").cloned().unwrap_or(Value::Null),
                                "label": s.get("label").and_then(Value::as_str).unwrap_or(""),
                                "finish": s.get("finish").cloned().unwrap_or(Value::Null),
                                "cost": s.get("cost").cloned().unwrap_or(Value::Null),
                                "peakSum": s.get("peakSum").cloned().filter(|v| !v.is_null()).unwrap_or(json!(0)),
                            })
                        })
                        .collect()
                })
                .unwrap_or_default();
            obj.insert("strategies".to_string(), Value::Array(strategies));
        } else if point == "calendar.pack" {
            obj.insert(
                "day0".to_string(),
                Value::String(
                    ctx.get("day0")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string(),
                ),
            );
        }
    }
    base
}

/// Validate a rule's output against the contract of `point`. Returns `""` when valid.
#[must_use]
pub fn check_output(point: &str, out: &Value, input: &Value) -> String {
    if !POINTS.contains(&point) {
        return format!("unknown engine point {point}");
    }
    let Some(obj) = out.as_object() else {
        return "the rule returned no object".to_string();
    };
    match point {
        "priority.rule" => {
            let ids = ids_of(input);
            if let Some(order) = obj.get("order").and_then(Value::as_array) {
                if order.len() != ids.len() {
                    return format!(
                        "order must list every activity once ({}), it lists {}",
                        ids.len(),
                        order.len()
                    );
                }
                let mut seen = HashSet::new();
                for item in order {
                    let id = item.as_str().unwrap_or("");
                    if !ids.contains(id) {
                        return format!("order: \"{id}\" is not an activity");
                    }
                    if !seen.insert(id.to_string()) {
                        return format!("order: \"{id}\" twice");
                    }
                }
                return String::new();
            }
            if let Some(keys) = obj.get("keys").filter(|v| v.is_object()) {
                let e = map_over(
                    Some(keys),
                    &ids,
                    |v| {
                        if is_fin(v) {
                            String::new()
                        } else {
                            "must be a finite number".to_string()
                        }
                    },
                    "keys",
                );
                if !e.is_empty() {
                    return e;
                }
                let count = keys.as_object().map_or(0, Map::len);
                return if count == ids.len() {
                    String::new()
                } else {
                    "keys must give every activity a number".to_string()
                };
            }
            "a priority rule returns { order: [id] } or { keys: { id: number } }".to_string()
        }
        "check.pack" => {
            let Some(checks) = obj.get("checks").and_then(Value::as_array) else {
                return "checks must be a list of 1..64 checks".to_string();
            };
            if checks.is_empty() || checks.len() > 64 {
                return "checks must be a list of 1..64 checks".to_string();
            }
            let ids = ids_of(input);
            let mut seen = HashSet::new();
            for (i, c) in checks.iter().enumerate() {
                let Some(co) = c.as_object() else {
                    return format!("checks[{i}].id must be a unique text");
                };
                let Some(cid) = co
                    .get("id")
                    .and_then(Value::as_str)
                    .filter(|s| !s.is_empty())
                else {
                    return format!("checks[{i}].id must be a unique text");
                };
                if !seen.insert(cid.to_string()) {
                    return format!("checks[{i}].id must be a unique text");
                }
                let name_ok = co
                    .get("name")
                    .and_then(Value::as_str)
                    .is_some_and(|s| !s.trim().is_empty() && s.len() <= 120);
                if !name_ok {
                    return format!("checks[{i}].name must be a short text");
                }
                let status_ok = co
                    .get("status")
                    .and_then(Value::as_str)
                    .is_some_and(|s| STATUS_TYPES.contains(&s));
                if !status_ok {
                    return format!(
                        "checks[{i}].status must be one of {}",
                        STATUS_TYPES.join(", ")
                    );
                }
                if let Some(cids) = co.get("ids").filter(|v| !v.is_null()) {
                    let ok = cids.as_array().is_some_and(|arr| {
                        arr.iter()
                            .all(|x| x.as_str().is_some_and(|id| ids.contains(id)))
                    });
                    if !ok {
                        return format!("checks[{i}].ids must list activities of this project");
                    }
                }
                for k in ["metric", "threshold"] {
                    if let Some(val) = co.get(k).filter(|v| !v.is_null())
                        && !is_fin(val)
                        && !val.is_string()
                    {
                        return format!("checks[{i}].{k} must be a number or a text");
                    }
                }
                if let Some(msg) = co.get("message").filter(|v| !v.is_null())
                    && !msg.as_str().is_some_and(|s| s.chars().count() <= 400)
                {
                    return format!("checks[{i}].message must be a text of at most 400 characters");
                }
            }
            String::new()
        }
        "field.calc" => {
            if let Some(ty) = obj.get("type").filter(|v| !v.is_null())
                && !ty.as_str().is_some_and(|s| s == "number" || s == "text")
            {
                return "type must be number or text".to_string();
            }
            if let Some(nm) = obj.get("name").filter(|v| !v.is_null())
                && !nm.as_str().is_some_and(|s| s.chars().count() <= 60)
            {
                return "name must be a short text".to_string();
            }
            let num = obj.get("type").and_then(Value::as_str) != Some("text");
            map_over(
                obj.get("values"),
                &ids_of(input),
                |v| {
                    if v.is_null() {
                        return String::new();
                    }
                    if num {
                        if is_fin(v) {
                            String::new()
                        } else {
                            "must be a number".to_string()
                        }
                    } else if v.as_str().is_some_and(|s| s.chars().count() <= 200) {
                        String::new()
                    } else {
                        "must be a text of at most 200 characters".to_string()
                    }
                },
                "values",
            )
        }
        "calendar.pack" => {
            let Some(cals) = obj.get("calendars").and_then(Value::as_array) else {
                return "calendars must be a list of 1..32 calendars".to_string();
            };
            if cals.is_empty() || cals.len() > 32 {
                return "calendars must be a list of 1..32 calendars".to_string();
            }
            for (i, c) in cals.iter().enumerate() {
                let at = format!("calendars[{i}]");
                let Some(co) = c.as_object() else {
                    return format!("{at}.id must be a short id");
                };
                if !co.get("id").and_then(Value::as_str).is_some_and(is_cal_id) {
                    return format!("{at}.id must be a short id");
                }
                if !co
                    .get("name")
                    .and_then(Value::as_str)
                    .is_some_and(|s| !s.trim().is_empty())
                {
                    return format!("{at}.name is required");
                }
                if !co
                    .get("week")
                    .and_then(Value::as_array)
                    .is_some_and(|w| w.len() == 7)
                {
                    return format!("{at}.week must be 7 working flags, Monday first");
                }
                for k in ["holidays", "workdays"] {
                    if let Some(arr) = co.get(k).filter(|v| !v.is_null()) {
                        let ok = arr.as_array().is_some_and(|list| {
                            list.len() <= 2000
                                && list.iter().all(|d| d.as_str().is_some_and(is_iso_date))
                        });
                        if !ok {
                            return format!("{at}.{k} must be dates like 2026-12-25");
                        }
                    }
                }
            }
            String::new()
        }
        "duration.model" => map_over(
            obj.get("durations"),
            &ids_of(input),
            |v| {
                if as_int_range(v, 0, 1_000_000).is_some() {
                    String::new()
                } else {
                    "must be a whole number of working days".to_string()
                }
            },
            "durations",
        ),
        "risk.model" => {
            let e = map_over(
                obj.get("inputs"),
                &ids_of(input),
                |v| {
                    let Some(vo) = v.as_object() else {
                        return "must be { o, ml, p } of numbers".to_string();
                    };
                    let o = vo.get("o").and_then(Value::as_f64);
                    let ml = vo.get("ml").and_then(Value::as_f64);
                    let p = vo.get("p").and_then(Value::as_f64);
                    let (Some(o), Some(ml), Some(p)) = (o, ml, p) else {
                        return "must be { o, ml, p } of numbers".to_string();
                    };
                    if !(o.is_finite()
                        && ml.is_finite()
                        && p.is_finite()
                        && o >= 0.0
                        && ml >= 0.0
                        && p >= 0.0)
                    {
                        return "must be { o, ml, p } of numbers".to_string();
                    }
                    if !(o <= ml && ml <= p) {
                        return "must have o <= ml <= p".to_string();
                    }
                    if let Some(d) = vo.get("dist").filter(|x| !x.is_null())
                        && !d.as_str().is_some_and(|s| DIST_TYPES.contains(&s))
                    {
                        return format!("dist must be one of {}", DIST_TYPES.join(", "));
                    }
                    String::new()
                },
                "inputs",
            );
            if !e.is_empty() {
                return e;
            }
            let nonempty = obj
                .get("inputs")
                .and_then(Value::as_object)
                .is_some_and(|m| !m.is_empty());
            if nonempty {
                String::new()
            } else {
                "inputs must give at least one activity a range".to_string()
            }
        }
        "cost.rule" => map_over(
            obj.get("costs"),
            &ids_of(input),
            |v| {
                if v.as_f64().is_some_and(|f| f.is_finite() && f >= 0.0) {
                    String::new()
                } else {
                    "must be a cost of 0 or more".to_string()
                }
            },
            "costs",
        ),
        "objective" => {
            let ids: HashSet<String> = input
                .get("strategies")
                .and_then(Value::as_array)
                .map(|arr| {
                    arr.iter()
                        .filter_map(|s| s.get("id").and_then(Value::as_str).map(String::from))
                        .collect()
                })
                .unwrap_or_default();
            let Some(scores) = obj.get("scores").and_then(Value::as_object) else {
                return "an objective returns { scores: { strategyId: number } }".to_string();
            };
            for (k, v) in scores {
                if !ids.contains(k) {
                    return format!("scores: \"{k}\" is not a strategy");
                }
                if !is_fin(v) {
                    return format!("scores.{k} must be a finite number");
                }
            }
            if scores.len() == ids.len() {
                String::new()
            } else {
                "scores must score every strategy".to_string()
            }
        }
        "import.format" => {
            let Some(p) = obj.get("project").and_then(Value::as_object) else {
                return "an import returns { project: { name, activities: [...] } } with 1..100000 activities".to_string();
            };
            let Some(acts) = p.get("activities").and_then(Value::as_array) else {
                return "an import returns { project: { name, activities: [...] } } with 1..100000 activities".to_string();
            };
            if acts.is_empty() || acts.len() > 100_000 {
                return "an import returns { project: { name, activities: [...] } } with 1..100000 activities".to_string();
            }
            let mut ids = HashSet::new();
            for (i, a) in acts.iter().enumerate() {
                let Some(ao) = a.as_object() else {
                    return format!("activities[{i}].id must be a unique text");
                };
                let Some(aid) = ao
                    .get("id")
                    .and_then(Value::as_str)
                    .filter(|s| !s.is_empty())
                else {
                    return format!("activities[{i}].id must be a unique text");
                };
                if !ids.insert(aid.to_string()) {
                    return format!("activities[{i}].id must be a unique text");
                }
                if ao
                    .get("dur")
                    .and_then(|v| as_int_range(v, 0, 1_000_000))
                    .is_none()
                {
                    return format!("activities[{i}].dur must be a whole number of working days");
                }
            }
            let mut rids = HashSet::new();
            if let Some(res) = p.get("resources").and_then(Value::as_array) {
                for (i, r) in res.iter().enumerate() {
                    let Some(ro) = r.as_object() else {
                        return format!("resources[{i}].id must be a unique text");
                    };
                    let Some(rid) = ro
                        .get("id")
                        .and_then(Value::as_str)
                        .filter(|s| !s.is_empty())
                    else {
                        return format!("resources[{i}].id must be a unique text");
                    };
                    if !rids.insert(rid.to_string()) {
                        return format!("resources[{i}].id must be a unique text");
                    }
                    if ro
                        .get("cap")
                        .and_then(|v| as_int_range(v, 0, i64::MAX))
                        .is_none()
                    {
                        return format!("resources[{i}].cap must be a whole number");
                    }
                }
            }
            for a in acts {
                let aid = a.get("id").and_then(Value::as_str).unwrap_or("");
                if let Some(preds) = a.get("preds").and_then(Value::as_array) {
                    for l in preds {
                        let Some(lo) = l.as_object() else {
                            return format!(
                                "{aid}: every link needs an activity id of the file, a type {} and a whole lag",
                                LINK_TYPES.join(" / ")
                            );
                        };
                        let lid = lo.get("id").and_then(Value::as_str).unwrap_or("");
                        let type_ok = lo
                            .get("type")
                            .filter(|v| !v.is_null())
                            .is_none_or(|t| t.as_str().is_some_and(|s| LINK_TYPES.contains(&s)));
                        let lag_ok = lo
                            .get("lag")
                            .filter(|v| !v.is_null())
                            .is_none_or(|v| as_int_range(v, i64::MIN, i64::MAX).is_some());
                        if !ids.contains(lid) || lid == aid || !type_ok || !lag_ok {
                            return format!(
                                "{aid}: every link needs an activity id of the file, a type {} and a whole lag",
                                LINK_TYPES.join(" / ")
                            );
                        }
                    }
                }
                if let Some(req) = a.get("req").and_then(Value::as_object) {
                    for (rid, n) in req {
                        if !rids.contains(rid) || as_int_range(n, 0, i64::MAX).is_none() {
                            return format!(
                                "{aid}: demand on \"{rid}\" must name a resource of the file with a whole number"
                            );
                        }
                    }
                }
            }
            String::new()
        }
        "export.format" => {
            if !obj
                .get("name")
                .and_then(Value::as_str)
                .is_some_and(is_export_name)
            {
                return "name must be a file name like plan.txt".to_string();
            }
            if !obj
                .get("text")
                .and_then(Value::as_str)
                .is_some_and(|s| s.len() <= MAX_TEXT)
            {
                return "text must be the file content, at most 8 MB".to_string();
            }
            if let Some(m) = obj.get("mime").filter(|v| !v.is_null())
                && !m.as_str().is_some_and(is_mime)
            {
                return "mime must look like text/plain".to_string();
            }
            String::new()
        }
        _ => format!("unknown engine point {point}"),
    }
}

/// `priority.rule`: resolve an activity order from `{ order }` or `{ keys }`.
#[must_use]
pub fn order_of(input: &Value, out: &Value) -> Vec<String> {
    if let Some(arr) = out.get("order").and_then(Value::as_array) {
        return arr
            .iter()
            .filter_map(|v| v.as_str().map(String::from))
            .collect();
    }
    let Some(acts) = input.get("activities").and_then(Value::as_array) else {
        return Vec::new();
    };
    let keys = out.get("keys").and_then(Value::as_object);
    let by: HashMap<&str, (f64, f64)> = acts
        .iter()
        .filter_map(|a| {
            let id = a.get("id").and_then(Value::as_str)?;
            let ls = a.get("LS").and_then(Value::as_f64).unwrap_or(0.0);
            let es = a.get("ES").and_then(Value::as_f64).unwrap_or(0.0);
            Some((id, (ls, es)))
        })
        .collect();
    let mut ids: Vec<String> = acts
        .iter()
        .filter_map(|a| a.get("id").and_then(Value::as_str).map(String::from))
        .collect();
    ids.sort_by(|x, y| {
        let kx = keys
            .and_then(|m| m.get(x))
            .and_then(Value::as_f64)
            .unwrap_or(0.0);
        let ky = keys
            .and_then(|m| m.get(y))
            .and_then(Value::as_f64)
            .unwrap_or(0.0);
        kx.total_cmp(&ky)
            .then_with(|| {
                let (lsx, _) = by.get(x.as_str()).copied().unwrap_or((0.0, 0.0));
                let (lsy, _) = by.get(y.as_str()).copied().unwrap_or((0.0, 0.0));
                lsx.total_cmp(&lsy)
            })
            .then_with(|| {
                let (_, esx) = by.get(x.as_str()).copied().unwrap_or((0.0, 0.0));
                let (_, esy) = by.get(y.as_str()).copied().unwrap_or((0.0, 0.0));
                esx.total_cmp(&esy)
            })
            .then_with(|| x.cmp(y))
    });
    ids
}

#[must_use]
pub fn check_rows(out: &Value) -> Vec<Value> {
    out.get("checks")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .map(|c| {
                    let ids: Vec<Value> = c
                        .get("ids")
                        .and_then(Value::as_array)
                        .cloned()
                        .unwrap_or_default();
                    json!({
                        "id": c.get("id").cloned().unwrap_or(Value::Null),
                        "name": c.get("name").cloned().unwrap_or(Value::Null),
                        "status": c.get("status").cloned().unwrap_or(Value::Null),
                        "metric": c.get("metric").cloned().unwrap_or(Value::Null),
                        "threshold": c.get("threshold").cloned().unwrap_or(Value::Null),
                        "message": c.get("message").and_then(Value::as_str).unwrap_or(""),
                        "ids": ids,
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

#[must_use]
pub fn field_values(out: &Value) -> Value {
    let ty = if out.get("type").and_then(Value::as_str) == Some("text") {
        "text"
    } else {
        "number"
    };
    let values = out
        .get("values")
        .and_then(Value::as_object)
        .cloned()
        .map(Value::Object)
        .unwrap_or_else(|| json!({}));
    json!({
        "name": out.get("name").and_then(Value::as_str).unwrap_or(""),
        "type": ty,
        "values": values,
    })
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DurationProposalRow {
    pub id: String,
    pub name: String,
    pub before: Value,
    pub after: Value,
}

#[must_use]
pub fn duration_proposal(project: &Value, out: &Value) -> Value {
    let durs = out.get("durations").and_then(Value::as_object);
    let Some(acts) = project.get("activities").and_then(Value::as_array) else {
        return json!({ "project": project, "rows": [] });
    };
    let mut rows = Vec::new();
    let mut next_acts = Vec::with_capacity(acts.len());
    for a in acts {
        let id = a.get("id").and_then(Value::as_str).unwrap_or("");
        let cur_dur = a.get("dur");
        let proposed = durs.and_then(|m| m.get(id)).filter(|v| !v.is_null());
        if let Some(d) = proposed
            && Some(d) != cur_dur
        {
            rows.push(json!({
                "id": id,
                "name": a.get("name").and_then(Value::as_str).unwrap_or(""),
                "before": cur_dur.cloned().unwrap_or(Value::Null),
                "after": d.clone(),
            }));
            let mut cloned = a.clone();
            if let Some(obj) = cloned.as_object_mut() {
                obj.insert("dur".to_string(), d.clone());
            }
            next_acts.push(cloned);
        } else {
            next_acts.push(a.clone());
        }
    }
    if rows.is_empty() {
        json!({ "project": project, "rows": rows })
    } else {
        let mut next_proj = project.clone();
        if let Some(obj) = next_proj.as_object_mut() {
            obj.insert("activities".to_string(), Value::Array(next_acts));
        }
        json!({ "project": next_proj, "rows": rows })
    }
}

#[must_use]
pub fn risk_summary(r: &Value) -> Option<Value> {
    if !r.get("ok").and_then(Value::as_bool).unwrap_or(false) {
        return None;
    }
    let finish = r.get("finish").and_then(Value::as_array)?;
    if finish.is_empty() {
        return None;
    }
    let n = finish[0].as_array()?.len();
    if n == 0 {
        return None;
    }
    let mut fin_arr = Vec::with_capacity(n);
    for i in 0..n {
        let mut m = f64::NEG_INFINITY;
        for f in finish {
            if let Some(v) = f
                .as_array()
                .and_then(|arr| arr.get(i))
                .and_then(Value::as_f64)
                && v > m
            {
                m = v;
            }
        }
        fin_arr.push(m);
    }
    fin_arr.sort_by(f64::total_cmp);
    let q = |x: f64| -> f64 {
        let idx = ((x * n as f64).ceil() as isize - 1).clamp(0, n as isize - 1) as usize;
        fin_arr[idx]
    };
    let p50 = q(0.5);
    let p80 = q(0.8);
    let wd_idx = r.get("wdIdx").and_then(Value::as_array);
    let wd = |t: f64| -> Value {
        if let Some(arr) = wd_idx
            && !arr.is_empty()
        {
            let i = (t as isize).clamp(0, arr.len() as isize - 1) as usize;
            return arr[i].clone();
        }
        json!(t)
    };
    Some(json!({
        "iterations": n,
        "seed": r.get("seed").cloned().unwrap_or(Value::Null),
        "p50": p50,
        "p80": p80,
        "p50Wd": wd(p50),
        "p80Wd": wd(p80),
        "fingerprint": r.get("fingerprint").and_then(Value::as_str).unwrap_or(""),
    }))
}

#[must_use]
pub fn risk_config(out: &Value) -> Value {
    let mut map = Map::new();
    if let Some(inputs) = out.get("inputs").and_then(Value::as_object) {
        for (id, r) in inputs {
            map.insert(
                id.clone(),
                json!({
                    "o": r.get("o").cloned().unwrap_or(Value::Null),
                    "ml": r.get("ml").cloned().unwrap_or(Value::Null),
                    "p": r.get("p").cloned().unwrap_or(Value::Null),
                    "dist": r.get("dist").and_then(Value::as_str).unwrap_or("tri"),
                }),
            );
        }
    }
    json!({ "inputs": Value::Object(map) })
}

#[must_use]
pub fn cost_rollup(project: &Value, out: &Value) -> Value {
    let costs = out.get("costs").and_then(Value::as_object);
    let mut by: BTreeMap<String, f64> = BTreeMap::new();
    let mut total = 0.0;
    if let Some(acts) = project.get("activities").and_then(Value::as_array) {
        for a in acts {
            let id = a.get("id").and_then(Value::as_str).unwrap_or("");
            if let Some(c) = costs.and_then(|m| m.get(id)).and_then(Value::as_f64) {
                total += c;
                let w = a
                    .get("wbs")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string();
                *by.entry(w).or_insert(0.0) += c;
            }
        }
    }
    let by_wbs: Vec<Value> = by
        .into_iter()
        .map(|(wbs, t)| json!({ "wbs": wbs, "total": t }))
        .collect();
    json!({ "total": total, "byWbs": by_wbs })
}

#[must_use]
pub fn rank_strategies(strategies: &[Value], out: &Value) -> Vec<Value> {
    let scores = out.get("scores").and_then(Value::as_object);
    let mut list: Vec<Value> = strategies.to_vec();
    list.sort_by(|a, b| {
        let aid = a.get("id").and_then(Value::as_str).unwrap_or("");
        let bid = b.get("id").and_then(Value::as_str).unwrap_or("");
        let sa = scores
            .and_then(|m| m.get(aid))
            .and_then(Value::as_f64)
            .unwrap_or(0.0);
        let sb = scores
            .and_then(|m| m.get(bid))
            .and_then(Value::as_f64)
            .unwrap_or(0.0);
        sa.total_cmp(&sb).then_with(|| aid.cmp(bid))
    });
    list.into_iter()
        .enumerate()
        .map(|(i, mut s)| {
            let sid = s
                .get("id")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let score = scores
                .and_then(|m| m.get(&sid))
                .cloned()
                .unwrap_or(Value::Null);
            if let Some(obj) = s.as_object_mut() {
                obj.insert("score".to_string(), score);
                obj.insert("rank".to_string(), json!(i + 1));
            }
            s
        })
        .collect()
}

#[must_use]
pub fn export_file_of(out: &Value) -> Value {
    json!({
        "name": out.get("name").cloned().unwrap_or(Value::Null),
        "mime": out.get("mime").and_then(Value::as_str).unwrap_or("text/plain"),
        "text": out.get("text").cloned().unwrap_or(Value::Null),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_priority_and_cost_rules() {
        let proj = json!({
            "name": "Demo",
            "defaultCal": "5d",
            "activities": [
                {"id": "A1", "name": "Start", "wbs": "W1", "dur": 5, "preds": [], "req": {}},
                {"id": "A2", "name": "End", "wbs": "W2", "dur": 3, "preds": [{"id": "A1"}], "req": {}}
            ],
            "resources": []
        });
        let inp = input_of("priority.rule", &proj, &json!({}));
        assert_eq!(
            check_output("priority.rule", &json!({"order": ["A1", "A2"]}), &inp),
            ""
        );
        assert!(!check_output("priority.rule", &json!({"order": ["A1"]}), &inp).is_empty());
        assert_eq!(
            order_of(&inp, &json!({"keys": {"A1": 2, "A2": 1}})),
            vec!["A2", "A1"]
        );
        let roll = cost_rollup(&proj, &json!({"costs": {"A1": 100.0, "A2": 250.0}}));
        assert_eq!(roll["total"], json!(350.0));
    }

    #[test]
    fn malformed_inputs_never_panic() {
        assert_eq!(
            check_output("bogus", &Value::Null, &Value::Null),
            "unknown engine point bogus"
        );
        assert_eq!(
            check_output("priority.rule", &Value::Null, &Value::Null),
            "the rule returned no object"
        );
        assert!(risk_summary(&Value::Null).is_none());
    }
}
