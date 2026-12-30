//! Pure-Rust implementation of `POST /api/orgs/:org/engine/run` (ENG-012).
//! Validates org membership, serialized project structure, precedence/rule/order constraints,
//! and executes `solvarium_cpm::solve_cpm` / `solvarium_airl::airl` natively in-process
//! (zero Node/JS subprocesses) with byte-for-byte JSON key order parity.

use crate::account::{E, R};
use crate::auth::{self, Auth};
use crate::jsvalue::JsValue;
use crate::pipeline::{App, Ctx, Fail, Reply};
use serde_json::Value;
use solvarium_airl::{Rule, airl, make_order, project_from_json};
use solvarium_cpm::{CpmError, Overload, Project, solve_cpm};
use std::collections::{HashMap, HashSet};

const MAX_ACTIVITIES: usize = 20_000;
const RULES: &[&str] = &["LST", "LFT", "SLK", "ES", "MTS"];

fn http(status: u16, msg: impl Into<String>) -> Fail {
    Fail::Http {
        status,
        message: msg.into(),
    }
}

/// Normalize a serialized JS project JSON (`serializeProject`) into the shape
/// `solvarium_cpm::Project::from_json` expects: `calendars` as an array with
/// `nonWorkDays` / `workDays` (converted from `exceptions` / `workExceptions`).
pub(crate) fn normalize_project_for_cpm(v: &Value) -> Value {
    let mut out = v.clone();
    if let Some(obj) = out.as_object_mut()
        && let Some(cals) = obj.get("calendars").and_then(Value::as_object)
    {
        let arr: Vec<Value> = cals
            .iter()
            .map(|(k, cv)| {
                let mut m = cv.as_object().cloned().unwrap_or_default();
                m.entry("id".to_string())
                    .or_insert_with(|| Value::String(k.clone()));
                if !m.contains_key("nonWorkDays") {
                    let ex = m
                        .get("exceptions")
                        .cloned()
                        .unwrap_or_else(|| Value::Array(vec![]));
                    m.insert("nonWorkDays".to_string(), ex);
                }
                if !m.contains_key("workDays") {
                    let wex = m
                        .get("workExceptions")
                        .cloned()
                        .unwrap_or_else(|| Value::Array(vec![]));
                    m.insert("workDays".to_string(), wex);
                }
                Value::Object(m)
            })
            .collect();
        obj.insert("calendars".to_string(), Value::Array(arr));
    }
    out
}

fn validate_project_json(v: &Value) -> Result<(), String> {
    let acts = v
        .get("activities")
        .and_then(Value::as_array)
        .ok_or_else(|| "activities must be an array".to_string())?;
    let mut seen = HashSet::with_capacity(acts.len());
    let mut errors = Vec::new();
    for a in acts {
        let Some(id) = a
            .get("id")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
        else {
            errors.push("An activity is missing an id.".to_string());
            continue;
        };
        if !seen.insert(id) {
            errors.push(format!("Duplicate activity id {id}."));
        }
        if let Some(d) = a.get("dur").and_then(Value::as_f64)
            && (!d.is_finite() || d < 0.0)
        {
            errors.push(format!("Activity {id} has a negative or invalid duration."));
        }
    }
    if !errors.is_empty() {
        let shown: Vec<&str> = errors.iter().take(3).map(String::as_str).collect();
        let tail = if errors.len() > 3 {
            format!(" (+{} more)", errors.len() - 3)
        } else {
            String::new()
        };
        return Err(format!("{}{tail}", shown.join("; ")));
    }
    Ok(())
}

fn map_i64_by_order(p: &Project, order: &[usize], vals: &[i64]) -> JsValue {
    JsValue::Obj(
        order
            .iter()
            .map(|&i| (p.activities[i].id.clone(), JsValue::Num(vals[i] as f64)))
            .collect(),
    )
}

fn map_i64_by_order_rev(p: &Project, order: &[usize], vals: &[i64]) -> JsValue {
    JsValue::Obj(
        order
            .iter()
            .rev()
            .map(|&i| (p.activities[i].id.clone(), JsValue::Num(vals[i] as f64)))
            .collect(),
    )
}

fn usage_by_res(p: &Project, usage: &[Vec<i16>]) -> JsValue {
    JsValue::Obj(
        p.resources
            .iter()
            .zip(usage.iter())
            .map(|(r, row)| {
                let arr = row.iter().map(|&u| JsValue::Num(u as f64)).collect();
                (r.id.clone(), JsValue::Arr(arr))
            })
            .collect(),
    )
}

fn overloads_js(overloads: &[Overload]) -> JsValue {
    JsValue::Arr(
        overloads
            .iter()
            .map(|o| {
                JsValue::Obj(vec![
                    ("res".into(), JsValue::Str(o.res.clone())),
                    ("from".into(), JsValue::Num(o.from as f64)),
                    ("to".into(), JsValue::Num(o.to as f64)),
                    ("peak".into(), JsValue::Num(o.peak as f64)),
                ])
            })
            .collect(),
    )
}

/// `POST /api/orgs/:org/engine/run`.
pub(crate) async fn answer(app: &App, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let user = ctx
        .user
        .clone()
        .ok_or_else(|| http(401, "Sign in first."))?;
    let org = auth::num(m.get(1).map_or("", String::as_str));
    app.db
        .call(move |t| -> R<()> {
            if Auth::role_in(t, &user.id, &org)?.is_none() {
                return Err(E::Http(404, "Not found.".into()));
            }
            Ok(())
        })
        .await?;

    let op = ctx.body.get("op").and_then(Value::as_str).unwrap_or("");
    if op != "cpm" && op != "level" {
        return Err(http(400, "op must be cpm or level."));
    }

    let proj_text = ctx
        .body
        .get("project")
        .and_then(Value::as_str)
        .ok_or_else(|| http(400, "project must be the text of a serialized project."))?;
    let proj_val: Value = serde_json::from_str(proj_text)
        .map_err(|_| http(400, "project must be the text of a serialized project."))?;
    let acts = proj_val
        .get("activities")
        .and_then(Value::as_array)
        .ok_or_else(|| http(400, "project must be the text of a serialized project."))?;
    if !proj_val.get("resources").is_some_and(Value::is_array) {
        return Err(http(
            400,
            "project must be the text of a serialized project.",
        ));
    }
    if acts.len() > MAX_ACTIVITIES {
        return Err(http(413, format!("At most {MAX_ACTIVITIES} activities.")));
    }
    if let Err(why) = validate_project_json(&proj_val) {
        return Err(http(400, format!("The project is not valid: {why}")));
    }

    let rule_opt = ctx.body.get("rule").filter(|v| !v.is_null());
    if let Some(rv) = rule_opt
        && !rv.as_str().is_some_and(|r| RULES.contains(&r))
    {
        return Err(http(
            400,
            format!("rule must be one of {}.", RULES.join(", ")),
        ));
    }
    let rule_name = rule_opt.and_then(Value::as_str).unwrap_or("LST");

    let mut id_to_idx: HashMap<&str, usize> = HashMap::with_capacity(acts.len());
    for (i, a) in acts.iter().enumerate() {
        if let Some(id) = a.get("id").and_then(Value::as_str) {
            id_to_idx.insert(id, i);
        }
    }

    let explicit_order: Option<Vec<usize>> =
        if let Some(ov) = ctx.body.get("order").filter(|v| !v.is_null()) {
            let Some(arr) = ov.as_array() else {
                return Err(http(400, "order must list every activity id once."));
            };
            if arr.len() != id_to_idx.len() {
                return Err(http(400, "order must list every activity id once."));
            }
            let mut seen = HashSet::with_capacity(arr.len());
            let mut idxs = Vec::with_capacity(arr.len());
            for item in arr {
                let Some(s) = item.as_str() else {
                    return Err(http(400, "order must list every activity id once."));
                };
                let Some(&idx) = id_to_idx.get(s) else {
                    return Err(http(400, "order must list every activity id once."));
                };
                if !seen.insert(idx) {
                    return Err(http(400, "order must list every activity id once."));
                }
                idxs.push(idx);
            }
            Some(idxs)
        } else {
            None
        };

    let norm_proj = normalize_project_for_cpm(&proj_val);

    let result_js = if op == "cpm" {
        let p = Project::from_json(&norm_proj)
            .map_err(|_| http(400, "The engine could not run this project."))?;
        match solve_cpm(&p) {
            Ok(r) => {
                let crit = (0..p.activities.len())
                    .filter(|&i| r.critical[i])
                    .map(|i| JsValue::Str(p.activities[i].id.clone()))
                    .collect();
                let ord = r
                    .order
                    .iter()
                    .map(|&i| JsValue::Str(p.activities[i].id.clone()))
                    .collect();
                let data_date = proj_val
                    .get("dataDate")
                    .and_then(Value::as_f64)
                    .unwrap_or(0.0);
                JsValue::Obj(vec![
                    ("ok".into(), JsValue::Bool(true)),
                    ("mode".into(), JsValue::Str("cpm".into())),
                    ("S".into(), map_i64_by_order(&p, &r.order, &r.s)),
                    ("F".into(), map_i64_by_order(&p, &r.order, &r.f)),
                    ("ES".into(), map_i64_by_order(&p, &r.order, &r.es)),
                    ("EF".into(), map_i64_by_order(&p, &r.order, &r.ef)),
                    ("LS".into(), map_i64_by_order_rev(&p, &r.order, &r.ls)),
                    ("LF".into(), map_i64_by_order_rev(&p, &r.order, &r.lf)),
                    ("TF".into(), map_i64_by_order_rev(&p, &r.order, &r.tf)),
                    ("critical".into(), JsValue::Arr(crit)),
                    ("makespan".into(), JsValue::Num(r.makespan as f64)),
                    ("makespanWd".into(), JsValue::Num(r.makespan_wd as f64)),
                    ("usage".into(), usage_by_res(&p, &r.usage)),
                    ("overloads".into(), overloads_js(&r.overloads)),
                    ("order".into(), JsValue::Arr(ord)),
                    ("dataDate".into(), JsValue::Num(data_date)),
                    ("RS".into(), map_i64_by_order(&p, &r.order, &r.rs)),
                    ("REM".into(), map_i64_by_order(&p, &r.order, &r.rem)),
                    ("loeDur".into(), JsValue::Obj(vec![])),
                    ("violations".into(), JsValue::Arr(vec![])),
                ])
            }
            Err(CpmError::Cycle(cycle)) => {
                let msg = CpmError::Cycle(cycle.clone()).to_string();
                JsValue::Obj(vec![
                    ("ok".into(), JsValue::Bool(false)),
                    ("error".into(), JsValue::Str(msg)),
                    (
                        "cycle".into(),
                        JsValue::Arr(cycle.into_iter().map(JsValue::Str).collect()),
                    ),
                ])
            }
            Err(_) => return Err(http(400, "The engine could not run this project.")),
        }
    } else {
        let p = project_from_json(&norm_proj)
            .map_err(|_| http(400, "The engine could not run this project."))?;
        let order = match explicit_order {
            Some(o) => o,
            None => make_order(&p, Rule::parse(rule_name), 0)
                .map_err(|_| http(400, "The engine could not run this project."))?,
        };
        let r =
            airl(&p, &order).map_err(|_| http(400, "The engine could not run this project."))?;
        let evs = r
            .events
            .iter()
            .map(|e| {
                JsValue::Obj(vec![
                    ("id".into(), JsValue::Str(p.activities[e.act].id.clone())),
                    ("orderIdx".into(), JsValue::Num(e.order_idx as f64)),
                    ("precStart".into(), JsValue::Num(e.prec_start as f64)),
                    ("start".into(), JsValue::Num(e.start as f64)),
                    ("finish".into(), JsValue::Num(e.finish as f64)),
                    ("delayed".into(), JsValue::Num(e.delayed as f64)),
                ])
            })
            .collect();
        let ord = r
            .order
            .iter()
            .map(|&i| JsValue::Str(p.activities[i].id.clone()))
            .collect();
        JsValue::Obj(vec![
            ("ok".into(), JsValue::Bool(true)),
            ("mode".into(), JsValue::Str("airl".into())),
            ("S".into(), map_i64_by_order(&p, &r.order, &r.s)),
            ("F".into(), map_i64_by_order(&p, &r.order, &r.f)),
            ("makespan".into(), JsValue::Num(r.makespan as f64)),
            ("makespanWd".into(), JsValue::Num(r.makespan_wd as f64)),
            ("usage".into(), usage_by_res(&p, &r.usage)),
            ("overloads".into(), overloads_js(&r.overloads)),
            ("events".into(), JsValue::Arr(evs)),
            ("order".into(), JsValue::Arr(ord)),
        ])
    };

    let body_text = JsValue::Obj(vec![
        ("op".into(), JsValue::Str(op.to_string())),
        ("result".into(), result_js),
    ])
    .stringify();
    Ok(Reply {
        status: 200,
        body: Some(body_text),
        headers: vec![],
    })
}
