//! Fast in-memory entity & dictionary CRUD engine and all-or-nothing transactional
//! `solvarium-changes/1` batch processor matching `p6CrudTools.mjs`, `slvCrudEntities.mjs`,
//! `slvCrudDicts.mjs`, and `changesApply.mjs`.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::catalog::CatalogRegistry;
use crate::envelope::{detect_schedule_format, restore_slv_modules, snapshot_slv_modules};
use crate::{BridgeError, BridgeResult, CHANGES_SCHEMA};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FieldDiff {
    pub field: String,
    pub before: Value,
    pub after: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OpOutcome {
    pub target: String,
    pub changes: Vec<FieldDiff>,
    pub summary: String,
    pub result: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BatchOp {
    pub op: String,
    #[serde(default)]
    pub params: Value,
    #[serde(default)]
    pub meta: Option<Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BatchOpDiff {
    pub index: usize,
    pub op: String,
    pub target: String,
    pub summary: String,
    pub changes: Vec<FieldDiff>,
    pub meta: Value,
    pub result: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChangesetRequest {
    pub project: String,
    #[serde(default)]
    pub format: Option<String>,
    pub operations: Vec<BatchOp>,
    #[serde(default, rename = "dryRun")]
    pub dry_run: bool,
    #[serde(default = "default_true")]
    pub recalculate: bool,
    #[serde(default)]
    pub note: Option<String>,
    #[serde(default)]
    pub batch_id: Option<String>,
    #[serde(default)]
    pub timestamp: Option<String>,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChangesetResponse {
    pub project: String,
    pub schema: String,
    pub format: String,
    #[serde(rename = "batchId")]
    pub batch_id: String,
    #[serde(rename = "dryRun")]
    pub dry_run: bool,
    pub committed: bool,
    #[serde(rename = "rolledBack")]
    pub rolled_back: bool,
    pub recalculated: bool,
    #[serde(rename = "envelopePreserved")]
    pub envelope_preserved: bool,
    #[serde(rename = "slvModulesPreserved")]
    pub slv_modules_preserved: Vec<String>,
    #[serde(rename = "operationCount")]
    pub operation_count: usize,
    pub diffs: Vec<BatchOpDiff>,
    pub provenance: Value,
}

fn fmt_diff(field: impl Into<String>, before: Option<Value>, after: Option<Value>) -> FieldDiff {
    FieldDiff {
        field: field.into(),
        before: before.unwrap_or(Value::Null),
        after: after.unwrap_or(Value::Null),
    }
}

pub fn normalize_op(op: &str) -> &str {
    let trimmed = op.trim();
    trimmed.strip_prefix("solv.").unwrap_or(trimmed)
}

/// Fast indexed view over a mutable JSON project object.
pub struct IndexedProject {
    pub project: Value,
    act_index: HashMap<String, usize>,
    res_index: HashMap<String, usize>,
}

impl IndexedProject {
    pub fn new(project: Value) -> Self {
        let mut me = Self {
            project,
            act_index: HashMap::new(),
            res_index: HashMap::new(),
        };
        me.rebuild_act_index();
        me.rebuild_res_index();
        me
    }

    fn rebuild_act_index(&mut self) {
        self.act_index.clear();
        if let Some(acts) = self.project.get("activities").and_then(Value::as_array) {
            self.act_index.reserve(acts.len());
            for (i, a) in acts.iter().enumerate() {
                if let Some(id) = a.get("id").and_then(Value::as_str) {
                    self.act_index.insert(id.to_string(), i);
                }
            }
        }
    }

    fn rebuild_res_index(&mut self) {
        self.res_index.clear();
        if let Some(res) = self.project.get("resources").and_then(Value::as_array) {
            self.res_index.reserve(res.len());
            for (i, r) in res.iter().enumerate() {
                if let Some(id) = r.get("id").and_then(Value::as_str) {
                    self.res_index.insert(id.to_string(), i);
                }
            }
        }
    }

    fn act_idx(&self, id: &str) -> BridgeResult<usize> {
        self.act_index
            .get(id)
            .copied()
            .ok_or_else(|| BridgeError::not_found(format!("no activity {id}")))
    }

    fn res_idx(&self, id: &str) -> BridgeResult<usize> {
        self.res_index
            .get(id)
            .copied()
            .ok_or_else(|| BridgeError::not_found(format!("no resource {id}")))
    }

    fn activities_mut(&mut self) -> &mut Vec<Value> {
        let obj = ensure_object_mut(&mut self.project);
        let entry = obj
            .entry("activities".to_string())
            .or_insert_with(|| Value::Array(Vec::new()));
        if !entry.is_array() {
            *entry = Value::Array(Vec::new());
        }
        match entry {
            Value::Array(v) => v,
            _ => unreachable!(),
        }
    }

    fn resources_mut(&mut self) -> &mut Vec<Value> {
        let obj = ensure_object_mut(&mut self.project);
        let entry = obj
            .entry("resources".to_string())
            .or_insert_with(|| Value::Array(Vec::new()));
        if !entry.is_array() {
            *entry = Value::Array(Vec::new());
        }
        match entry {
            Value::Array(v) => v,
            _ => unreachable!(),
        }
    }

    fn ext_mut(&mut self) -> &mut Map<String, Value> {
        let obj = ensure_object_mut(&mut self.project);
        let entry = obj
            .entry("ext".to_string())
            .or_insert_with(|| Value::Object(Map::new()));
        if !entry.is_object() {
            *entry = Value::Object(Map::new());
        }
        match entry {
            Value::Object(m) => m,
            _ => unreachable!(),
        }
    }

    fn ext_list_mut(&mut self, key: &str) -> &mut Vec<Value> {
        let ext = self.ext_mut();
        let entry = ext
            .entry(key.to_string())
            .or_insert_with(|| Value::Array(Vec::new()));
        if !entry.is_array() {
            *entry = Value::Array(Vec::new());
        }
        match entry {
            Value::Array(v) => v,
            _ => unreachable!(),
        }
    }

    fn ensure_wbs_nodes(&mut self) -> &mut Vec<Value> {
        let already = self
            .project
            .get("ext")
            .and_then(|e| e.get("wbsNodes"))
            .is_some_and(Value::is_array);
        if !already {
            let mut seen = HashSet::new();
            let mut nodes = Vec::new();
            if let Some(acts) = self.project.get("activities").and_then(Value::as_array) {
                for a in acts {
                    if let Some(w) = a.get("wbs").and_then(Value::as_str)
                        && !w.is_empty()
                        && seen.insert(w.to_string())
                    {
                        nodes.push(json!({
                            "id": w,
                            "code": w,
                            "name": w,
                            "parentId": null,
                            "sortOrder": nodes.len(),
                        }));
                    }
                }
            }
            let ext = self.ext_mut();
            ext.insert("wbsNodes".to_string(), Value::Array(nodes));
        }
        self.ext_list_mut("wbsNodes")
    }

    fn ensure_dict_list(&mut self, key: &str) -> &mut Vec<Value> {
        let ext = self.ext_mut();
        let dicts = ext
            .entry("dictionaries".to_string())
            .or_insert_with(|| Value::Object(Map::new()));
        if !dicts.is_object() {
            *dicts = Value::Object(Map::new());
        }
        let dmap = match dicts {
            Value::Object(m) => m,
            _ => unreachable!(),
        };
        let list = dmap
            .entry(key.to_string())
            .or_insert_with(|| Value::Array(Vec::new()));
        if !list.is_array() {
            *list = Value::Array(Vec::new());
        }
        match list {
            Value::Array(v) => v,
            _ => unreachable!(),
        }
    }

    fn ensure_baselines_mut(&mut self) -> &mut Map<String, Value> {
        let ext = self.ext_mut();
        let bl = ext.entry("baselines".to_string()).or_insert_with(|| {
            json!({
                "slots": { "project": null, "primary": null, "secondary": null, "tertiary": null },
                "items": []
            })
        });
        if !bl.is_object() {
            *bl = json!({
                "slots": { "project": null, "primary": null, "secondary": null, "tertiary": null },
                "items": []
            });
        }
        let map = match bl {
            Value::Object(m) => m,
            _ => unreachable!(),
        };
        if !map.get("slots").is_some_and(Value::is_object) {
            map.insert(
                "slots".to_string(),
                json!({ "project": null, "primary": null, "secondary": null, "tertiary": null }),
            );
        }
        if !map.get("items").is_some_and(Value::is_array) {
            map.insert("items".to_string(), Value::Array(Vec::new()));
        }
        map
    }
}

fn ensure_object_mut(val: &mut Value) -> &mut Map<String, Value> {
    if !val.is_object() {
        *val = Value::Object(Map::new());
    }
    match val {
        Value::Object(m) => m,
        _ => unreachable!(),
    }
}

fn req_str<'a>(a: &'a Value, key: &str) -> BridgeResult<&'a str> {
    a.get(key)
        .and_then(Value::as_str)
        .ok_or_else(|| BridgeError::invalid_input(format!("{key} is required")))
}

fn parse_iso_days(s: &str) -> Option<i64> {
    if s.len() < 10 {
        return None;
    }
    let y: i64 = s.get(0..4)?.parse().ok()?;
    let m: i64 = s.get(5..7)?.parse().ok()?;
    let d: i64 = s.get(8..10)?.parse().ok()?;
    // Howard Hinnant civil-from-days inverse
    let y_adj = if m <= 2 { y - 1 } else { y };
    let era = if y_adj >= 0 { y_adj } else { y_adj - 399 } / 400;
    let yoe = y_adj - era * 400;
    let mp = m + if m > 2 { -3 } else { 9 };
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    Some(era * 146097 + doe - 719468)
}

pub fn days_between(start_iso: &str, end_iso: &str) -> i64 {
    match (parse_iso_days(start_iso), parse_iso_days(end_iso)) {
        (Some(a), Some(b)) => b - a,
        _ => 0,
    }
}

fn js_round(v: f64) -> i64 {
    (v + 0.5).floor() as i64
}

fn has_calendar(project: &Value, cal_id: &str) -> bool {
    project
        .get("calendars")
        .and_then(Value::as_object)
        .is_some_and(|c| c.contains_key(cal_id))
}

/// Apply a single CRUD operation to an `IndexedProject`.
pub fn apply_crud_op(
    ip: &mut IndexedProject,
    rec: &mut Value,
    op_raw: &str,
    params: &Value,
    timestamp: &str,
) -> BridgeResult<OpOutcome> {
    let op = normalize_op(op_raw);
    match op {
        "activity.set" => op_activity_set(ip, rec, params),
        "activity.add" => op_activity_add(ip, params),
        "activity.delete" => op_activity_delete(ip, params),
        "activity.dissolve" => op_activity_dissolve(ip, params),
        "relationship.add" => op_relationship_add(ip, params),
        "relationship.set" => op_relationship_set(ip, params),
        "relationship.delete" => op_relationship_delete(ip, params),
        "assignment.add" => op_assignment_add(ip, params),
        "assignment.set" => op_assignment_set(ip, params),
        "assignment.remove" => op_assignment_remove(ip, params),
        "code.set" => op_code_set(ip, params),
        "notebook.set" => op_notebook_set(ip, params),
        "udf.set" => op_udf_set(ip, params),
        "feedback.set" => op_feedback_set(ip, params, timestamp),
        "expense.add" => op_expense_add(ip, params),
        "expense.set" => op_expense_set(ip, params),
        "expense.delete" => op_expense_delete(ip, params),
        "risk.add" => op_risk_add(ip, params),
        "risk.set" => op_risk_set(ip, params),
        "risk.delete" => op_risk_delete(ip, params),
        "risk.assign" => op_risk_assign(ip, params),
        "risk.unassign" => op_risk_unassign(ip, params),
        "document.add" => op_document_add(ip, params),
        "document.set" => op_document_set(ip, params),
        "document.delete" => op_document_delete(ip, params),
        "document.link" => op_document_link(ip, params),
        "document.unlink" => op_document_unlink(ip, params),
        "wbs.add" => op_wbs_add(ip, params),
        "wbs.set" => op_wbs_set(ip, params),
        "wbs.rename" => op_wbs_rename(ip, params),
        "project.set" => op_project_set(ip, rec, params),
        "calendar.add" => op_calendar_add(ip, params),
        "calendar.copy" => op_calendar_copy(ip, params),
        "calendar.rename" => op_calendar_rename(ip, params),
        "calendar.convert" => op_calendar_convert(ip, params),
        "calendar.delete" => op_calendar_delete(ip, params),
        "calendar.set" => op_calendar_set(ip, params),
        "resource.add" => op_resource_add(ip, params),
        "resource.set" => op_resource_set(ip, params),
        "resource.delete" => op_resource_delete(ip, params),
        "resource.merge" => op_resource_merge(ip, params),
        "resource.limit" => op_resource_limit(ip, params),
        "rate.set" => op_rate_set(ip, rec, params),
        "account.add" => op_account_add(ip, params),
        "account.set" => op_account_set(ip, params),
        "account.delete" => op_account_delete(ip, params),
        "baseline.add" => op_baseline_add(ip, params, timestamp),
        "baseline.copy" => op_baseline_copy(ip, params, timestamp),
        "baseline.delete" => op_baseline_delete(ip, params),
        "baseline.revert" => op_baseline_revert(ip, params),
        "progress.update" => op_progress_update(ip, params),
        _ => Err(BridgeError::invalid_input(format!(
            "unsupported operation: {op}"
        ))),
    }
}

fn op_activity_set(ip: &mut IndexedProject, rec: &Value, a: &Value) -> BridgeResult<OpOutcome> {
    let act_id = req_str(a, "activity")?;
    let idx = ip.act_idx(act_id)?;
    if let Some(cal) = a.get("cal").and_then(Value::as_str)
        && !has_calendar(&ip.project, cal)
    {
        return Err(BridgeError::not_found(format!("no calendar {cal}")));
    }
    let start_date = rec.get("startDate").and_then(Value::as_str).unwrap_or("");
    let acts = ip.activities_mut();
    let act = acts
        .get_mut(idx)
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no activity {act_id}")))?;
    let mut changes = Vec::new();

    let mut set_field = |k: &str, v: Value| {
        let before = act.get(k).cloned();
        let changed = match &before {
            Some(b) => b != &v,
            None => true,
        };
        if changed {
            act.insert(k.to_string(), v.clone());
            changes.push(fmt_diff(k, before, Some(v)));
        }
    };

    if let Some(v) = a.get("name") {
        set_field("name", v.clone());
    }
    if let Some(d) = a.get("dur").and_then(Value::as_f64) {
        set_field("dur", json!(js_round(d).max(0)));
    }
    for key in [
        "wbs",
        "cal",
        "taskType",
        "durationType",
        "pctType",
        "notes",
        "priority",
        "actStart",
        "actFinish",
    ] {
        if let Some(v) = a.get(key) {
            set_field(key, v.clone());
        }
    }
    if let Some(rd) = a.get("remDur").and_then(Value::as_f64) {
        set_field("remDur", json!(js_round(rd).max(0)));
    }
    if let Some(pct) = a.get("pctComplete").and_then(Value::as_f64) {
        set_field("pctComplete", json!(pct.clamp(0.0, 100.0)));
    }
    if let Some(udf_in) = a.get("udf").and_then(Value::as_object) {
        let before = act
            .get("udf")
            .cloned()
            .unwrap_or_else(|| Value::Object(Map::new()));
        let mut merged = before.as_object().cloned().unwrap_or_default();
        for (k, v) in udf_in {
            merged.insert(k.clone(), v.clone());
        }
        let after = Value::Object(merged);
        act.insert("udf".to_string(), after.clone());
        changes.push(fmt_diff("udf", Some(before), Some(after)));
    }
    if let Some(cstr) = a.get("constraint").and_then(Value::as_str) {
        let before = act.get("cstr").cloned().unwrap_or(Value::Null);
        let after = if cstr == "none" {
            Value::Null
        } else {
            let cdate = a
                .get("constraintDate")
                .and_then(Value::as_str)
                .ok_or_else(|| {
                    BridgeError::invalid_input(
                        "constraintDate is required when constraint is not none",
                    )
                })?;
            json!({ "type": cstr, "day": days_between(start_date, cdate) })
        };
        act.insert("cstr".to_string(), after.clone());
        changes.push(fmt_diff("cstr", Some(before), Some(after)));
    }

    let summary = if changes.is_empty() {
        "no change".to_string()
    } else {
        changes
            .iter()
            .map(|c| format!("{}: {} -> {}", c.field, c.before, c.after))
            .collect::<Vec<_>>()
            .join(", ")
    };
    Ok(OpOutcome {
        target: act_id.to_string(),
        summary,
        result: json!({ "activity": act_id, "changes": changes }),
        changes,
    })
}

fn op_activity_add(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let name = req_str(a, "name")?;
    if ip.act_index.contains_key(id) {
        return Err(BridgeError::invalid_input(format!(
            "activity {id} already exists"
        )));
    }
    let cal = a
        .get("cal")
        .and_then(Value::as_str)
        .or_else(|| ip.project.get("defaultCal").and_then(Value::as_str))
        .or_else(|| {
            ip.project
                .get("calendars")
                .and_then(Value::as_object)
                .and_then(|m| m.keys().next().map(String::as_str))
        })
        .unwrap_or("wd5")
        .to_string();
    if ip.project.get("calendars").is_some() && !has_calendar(&ip.project, &cal) {
        return Err(BridgeError::not_found(format!("no calendar {cal}")));
    }

    let mut preds = Vec::new();
    if let Some(arr) = a.get("preds").and_then(Value::as_array) {
        for pr in arr {
            let pid = req_str(pr, "id")?;
            if !ip.act_index.contains_key(pid) {
                return Err(BridgeError::not_found(format!("no predecessor {pid}")));
            }
            let ptype = pr.get("type").and_then(Value::as_str).unwrap_or("FS");
            let lag = js_round(pr.get("lag").and_then(Value::as_f64).unwrap_or(0.0));
            preds.push(json!({ "id": pid, "type": ptype, "lag": lag }));
        }
    }

    let mut req_map = Map::new();
    if let Some(rmap) = a.get("req").and_then(Value::as_object) {
        for (rk, rv) in rmap {
            if !ip.res_index.contains_key(rk) {
                return Err(BridgeError::not_found(format!("no resource {rk}")));
            }
            if let Some(v) = rv.as_f64()
                && v > 0.0
            {
                req_map.insert(rk.clone(), rv.clone());
            }
        }
    }

    let dur = js_round(a.get("dur").and_then(Value::as_f64).unwrap_or(1.0)).max(0);
    let mut act = Map::new();
    act.insert("id".to_string(), json!(id));
    act.insert("name".to_string(), json!(name));
    act.insert("dur".to_string(), json!(dur));
    act.insert("preds".to_string(), Value::Array(preds));
    act.insert("req".to_string(), Value::Object(req_map));
    act.insert("crash".to_string(), Value::Null);
    act.insert("cal".to_string(), json!(cal));
    if let Some(wbs) = a.get("wbs").and_then(Value::as_str)
        && !wbs.is_empty()
    {
        act.insert("wbs".to_string(), json!(wbs));
    }
    if let Some(tt) = a.get("taskType").and_then(Value::as_str)
        && !tt.is_empty()
    {
        act.insert("taskType".to_string(), json!(tt));
    }
    if let Some(notes) = a.get("notes").and_then(Value::as_str)
        && !notes.is_empty()
    {
        act.insert("notes".to_string(), json!(notes));
    }

    let acts = ip.activities_mut();
    let new_idx = acts.len();
    acts.push(Value::Object(act));
    let total = acts.len();
    ip.act_index.insert(id.to_string(), new_idx);

    Ok(OpOutcome {
        target: id.to_string(),
        changes: vec![fmt_diff(
            "activity",
            None,
            Some(json!({ "id": id, "name": name, "dur": dur })),
        )],
        summary: format!("added {id} ({name}, {dur}d)"),
        result: json!({ "activity": id, "activities": total }),
    })
}

fn op_activity_delete(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let act_id = req_str(a, "activity")?;
    let idx = ip.act_idx(act_id)?;
    let acts = ip.activities_mut();
    if acts.len() <= 1 {
        return Err(BridgeError::invalid_input(
            "cannot delete the last remaining activity",
        ));
    }
    let removed = acts.remove(idx);
    let rem_name = removed
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let mut removed_links = 0_usize;
    for act in acts.iter_mut() {
        if let Some(preds) = act.get_mut("preds").and_then(Value::as_array_mut) {
            let before = preds.len();
            preds.retain(|l| l.get("id").and_then(Value::as_str) != Some(act_id));
            removed_links += before - preds.len();
        }
    }
    let remaining = acts.len();
    ip.rebuild_act_index();

    Ok(OpOutcome {
        target: act_id.to_string(),
        changes: vec![fmt_diff(
            "activity",
            Some(json!({ "id": act_id, "name": rem_name })),
            None,
        )],
        summary: format!("deleted {act_id} ({removed_links} links removed)"),
        result: json!({
            "deleted": act_id,
            "removedLinks": removed_links,
            "activities": remaining,
        }),
    })
}

fn op_activity_dissolve(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let act_id = req_str(a, "activity")?;
    let idx = ip.act_idx(act_id)?;
    let acts = ip.activities_mut();
    if acts.len() <= 1 {
        return Err(BridgeError::invalid_input(
            "cannot dissolve the last remaining activity",
        ));
    }
    let removed = acts.remove(idx);
    let incoming: Vec<Value> = removed
        .get("preds")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let mut added_links = 0_usize;
    let mut removed_links = 0_usize;

    for act in acts.iter_mut() {
        let cur_id = act
            .get("id")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        if let Some(preds) = act.get_mut("preds").and_then(Value::as_array_mut) {
            let matched: Vec<Value> = preds
                .iter()
                .filter(|l| l.get("id").and_then(Value::as_str) == Some(act_id))
                .cloned()
                .collect();
            if matched.is_empty() {
                continue;
            }
            preds.retain(|l| l.get("id").and_then(Value::as_str) != Some(act_id));
            removed_links += matched.len();
            for out_l in &matched {
                for in_l in &incoming {
                    let in_id = in_l.get("id").and_then(Value::as_str).unwrap_or("");
                    if in_id == cur_id {
                        continue;
                    }
                    let in_type = in_l.get("type").and_then(Value::as_str).unwrap_or("FS");
                    let dup = preds.iter().any(|x| {
                        x.get("id").and_then(Value::as_str) == Some(in_id)
                            && x.get("type").and_then(Value::as_str).unwrap_or("FS") == in_type
                    });
                    if dup {
                        continue;
                    }
                    let out_type = out_l.get("type").and_then(Value::as_str).unwrap_or("FS");
                    let link_type = in_l.get("type").and_then(Value::as_str).unwrap_or(out_type);
                    let lag = in_l.get("lag").and_then(Value::as_i64).unwrap_or(0)
                        + out_l.get("lag").and_then(Value::as_i64).unwrap_or(0);
                    preds.push(json!({ "id": in_id, "type": link_type, "lag": lag }));
                    added_links += 1;
                }
            }
        }
    }
    let remaining = acts.len();
    ip.rebuild_act_index();

    Ok(OpOutcome {
        target: act_id.to_string(),
        changes: vec![fmt_diff("activity.dissolve", Some(json!(act_id)), None)],
        summary: format!("dissolved {act_id} (+{added_links}/-{removed_links} links)"),
        result: json!({
            "dissolved": act_id,
            "addedLinks": added_links,
            "removedLinks": removed_links,
            "activities": remaining,
        }),
    })
}

fn op_relationship_add(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let pred_id = req_str(a, "predecessor")?;
    let succ_id = req_str(a, "successor")?;
    let _ = ip.act_idx(pred_id)?;
    let succ_idx = ip.act_idx(succ_id)?;
    if pred_id == succ_id {
        return Err(BridgeError::invalid_input("cannot link activity to itself"));
    }
    let rtype = a.get("type").and_then(Value::as_str).unwrap_or("FS");
    let lag = js_round(a.get("lag").and_then(Value::as_f64).unwrap_or(0.0));

    let acts = ip.activities_mut();
    let succ = acts
        .get_mut(succ_idx)
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no activity {succ_id}")))?;
    let preds = succ
        .entry("preds".to_string())
        .or_insert_with(|| Value::Array(Vec::new()));
    if !preds.is_array() {
        *preds = Value::Array(Vec::new());
    }
    let arr = match preds {
        Value::Array(v) => v,
        _ => unreachable!(),
    };
    if arr.iter().any(|l| {
        l.get("id").and_then(Value::as_str) == Some(pred_id)
            && l.get("type").and_then(Value::as_str).unwrap_or("FS") == rtype
    }) {
        return Err(BridgeError::invalid_input(format!(
            "relationship {pred_id} -> {succ_id} ({rtype}) already exists"
        )));
    }
    let mut link = Map::new();
    link.insert("id".to_string(), json!(pred_id));
    link.insert("type".to_string(), json!(rtype));
    link.insert("lag".to_string(), json!(lag));
    if let Some(comments) = a.get("comments") {
        link.insert("comments".to_string(), comments.clone());
    }
    let link_val = Value::Object(link);
    arr.push(link_val.clone());

    Ok(OpOutcome {
        target: format!("{pred_id}->{succ_id}"),
        changes: vec![fmt_diff("relationship", None, Some(link_val.clone()))],
        summary: format!("added {rtype} link {pred_id} -> {succ_id} (lag {lag}d)"),
        result: json!({
            "predecessor": pred_id,
            "successor": succ_id,
            "relationship": link_val,
        }),
    })
}

fn op_relationship_set(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let pred_id = req_str(a, "predecessor")?;
    let succ_id = req_str(a, "successor")?;
    let succ_idx = ip.act_idx(succ_id)?;
    let match_type = a
        .get("matchType")
        .or_else(|| a.get("type"))
        .and_then(Value::as_str);

    let acts = ip.activities_mut();
    let succ = acts
        .get_mut(succ_idx)
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no activity {succ_id}")))?;
    let link = succ
        .get_mut("preds")
        .and_then(Value::as_array_mut)
        .and_then(|arr| {
            arr.iter_mut().find(|l| {
                l.get("id").and_then(Value::as_str) == Some(pred_id)
                    && match_type.is_none_or(|mt| {
                        l.get("type").and_then(Value::as_str).unwrap_or("FS") == mt
                    })
            })
        })
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no relationship {pred_id} -> {succ_id}")))?;

    let mut changes = Vec::new();
    if let Some(new_type) = a.get("newType").and_then(Value::as_str) {
        let cur = link
            .get("type")
            .and_then(Value::as_str)
            .unwrap_or("FS")
            .to_string();
        if cur != new_type {
            changes.push(fmt_diff("type", Some(json!(cur)), Some(json!(new_type))));
            link.insert("type".to_string(), json!(new_type));
        }
    }
    if let Some(lag_f) = a.get("lag").and_then(Value::as_f64) {
        let next_lag = js_round(lag_f);
        let cur_lag = link.get("lag").and_then(Value::as_i64).unwrap_or(0);
        if cur_lag != next_lag {
            changes.push(fmt_diff("lag", Some(json!(cur_lag)), Some(json!(next_lag))));
            link.insert("lag".to_string(), json!(next_lag));
        }
    }
    if let Some(comments) = a.get("comments") {
        let cur = link.get("comments").cloned();
        if cur.as_ref() != Some(comments) {
            changes.push(fmt_diff("comments", cur, Some(comments.clone())));
            link.insert("comments".to_string(), comments.clone());
        }
    }
    let link_val = Value::Object(link.clone());
    let summary = if changes.is_empty() {
        "no change".to_string()
    } else {
        changes
            .iter()
            .map(|c| format!("{}: {}", c.field, display_plain(&c.after)))
            .collect::<Vec<_>>()
            .join(", ")
    };
    Ok(OpOutcome {
        target: format!("{pred_id}->{succ_id}"),
        summary,
        result: json!({
            "predecessor": pred_id,
            "successor": succ_id,
            "relationship": link_val,
            "changes": changes,
        }),
        changes,
    })
}

fn op_relationship_delete(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let pred_id = req_str(a, "predecessor")?;
    let succ_id = req_str(a, "successor")?;
    let succ_idx = ip.act_idx(succ_id)?;
    let filter_type = a.get("type").and_then(Value::as_str);

    let acts = ip.activities_mut();
    let succ = acts
        .get_mut(succ_idx)
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no activity {succ_id}")))?;
    let arr = succ
        .get_mut("preds")
        .and_then(Value::as_array_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no relationship {pred_id} -> {succ_id}")))?;
    let idx = arr
        .iter()
        .position(|l| {
            l.get("id").and_then(Value::as_str) == Some(pred_id)
                && filter_type
                    .is_none_or(|ft| l.get("type").and_then(Value::as_str).unwrap_or("FS") == ft)
        })
        .ok_or_else(|| BridgeError::not_found(format!("no relationship {pred_id} -> {succ_id}")))?;
    let removed = arr.remove(idx);

    Ok(OpOutcome {
        target: format!("{pred_id}->{succ_id}"),
        changes: vec![fmt_diff("relationship", Some(removed.clone()), None)],
        summary: format!("deleted link {pred_id} -> {succ_id}"),
        result: json!({
            "predecessor": pred_id,
            "successor": succ_id,
            "deleted": removed,
        }),
    })
}

fn op_assignment_add(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let act_id = req_str(a, "activity")?;
    let res_id = req_str(a, "resource")?;
    let act_idx = ip.act_idx(act_id)?;
    let _ = ip.res_idx(res_id)?;
    let units = a.get("units").and_then(Value::as_f64).unwrap_or(1.0);
    let acts = ip.activities_mut();
    let act = acts
        .get_mut(act_idx)
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no activity {act_id}")))?;
    let req = act
        .entry("req".to_string())
        .or_insert_with(|| Value::Object(Map::new()));
    let rmap = ensure_object_mut(req);
    let before = rmap.get(res_id).cloned();
    rmap.insert(res_id.to_string(), json!(units));
    Ok(OpOutcome {
        target: format!("{act_id}/{res_id}"),
        changes: vec![fmt_diff(
            format!("req.{res_id}"),
            before,
            Some(json!(units)),
        )],
        summary: format!("assigned {res_id} ({units}) to {act_id}"),
        result: json!({ "activity": act_id, "resource": res_id, "units": units }),
    })
}

fn op_assignment_set(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    op_assignment_add(ip, a)
}

fn op_assignment_remove(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let act_id = req_str(a, "activity")?;
    let res_id = req_str(a, "resource")?;
    let act_idx = ip.act_idx(act_id)?;
    let acts = ip.activities_mut();
    let act = acts
        .get_mut(act_idx)
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no activity {act_id}")))?;
    let before = act
        .get_mut("req")
        .and_then(Value::as_object_mut)
        .and_then(|m| m.remove(res_id));
    if before.is_none() {
        return Err(BridgeError::not_found(format!(
            "no assignment {res_id} on {act_id}"
        )));
    }
    Ok(OpOutcome {
        target: format!("{act_id}/{res_id}"),
        changes: vec![fmt_diff(format!("req.{res_id}"), before, None)],
        summary: format!("removed {res_id} from {act_id}"),
        result: json!({ "activity": act_id, "resource": res_id, "removed": true }),
    })
}

fn op_code_set(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let scope = a.get("scope").and_then(Value::as_str).unwrap_or("activity");
    let code_type = req_str(a, "codeType")?;
    let value = a.get("value").cloned().unwrap_or(Value::Null);
    let target_id = a.get("targetId").and_then(Value::as_str);

    let target_label: String;
    let codes_obj: &mut Map<String, Value> = match scope {
        "activity" => {
            let tid = target_id.ok_or_else(|| {
                BridgeError::invalid_input("targetId is required for activity code")
            })?;
            let idx = ip.act_idx(tid)?;
            target_label = format!("activity:{tid}");
            let act = ip
                .activities_mut()
                .get_mut(idx)
                .and_then(Value::as_object_mut)
                .ok_or_else(|| BridgeError::not_found(format!("no activity {tid}")))?;
            ensure_object_mut(
                act.entry("codes".to_string())
                    .or_insert_with(|| Value::Object(Map::new())),
            )
        }
        "resource" => {
            let tid = target_id.ok_or_else(|| {
                BridgeError::invalid_input("targetId is required for resource code")
            })?;
            let idx = ip.res_idx(tid)?;
            target_label = format!("resource:{tid}");
            let res = ip
                .resources_mut()
                .get_mut(idx)
                .and_then(Value::as_object_mut)
                .ok_or_else(|| BridgeError::not_found(format!("no resource {tid}")))?;
            ensure_object_mut(
                res.entry("codes".to_string())
                    .or_insert_with(|| Value::Object(Map::new())),
            )
        }
        "project" => {
            target_label = "project".to_string();
            let ext = ip.ext_mut();
            ensure_object_mut(
                ext.entry("codes".to_string())
                    .or_insert_with(|| Value::Object(Map::new())),
            )
        }
        _ => {
            let tid = target_id
                .ok_or_else(|| BridgeError::invalid_input("targetId is required for role code"))?;
            target_label = format!("role:{tid}");
            let ext = ip.ext_mut();
            let rc = ensure_object_mut(
                ext.entry("roleCodes".to_string())
                    .or_insert_with(|| Value::Object(Map::new())),
            );
            let role_entry = ensure_object_mut(
                rc.entry(tid.to_string())
                    .or_insert_with(|| json!({ "codes": {} })),
            );
            ensure_object_mut(
                role_entry
                    .entry("codes".to_string())
                    .or_insert_with(|| Value::Object(Map::new())),
            )
        }
    };

    let before = codes_obj.get(code_type).cloned();
    if value.is_null() {
        codes_obj.remove(code_type);
    } else {
        codes_obj.insert(code_type.to_string(), value.clone());
    }
    let codes_snapshot = Value::Object(codes_obj.clone());
    let before_disp = before.clone().unwrap_or(Value::Null);

    Ok(OpOutcome {
        target: format!("{target_label}/{code_type}"),
        changes: vec![fmt_diff(
            format!("codes.{code_type}"),
            before,
            Some(value.clone()),
        )],
        summary: format!("{code_type}: {before_disp} -> {value}"),
        result: json!({
            "scope": scope,
            "targetId": target_id,
            "codeType": code_type,
            "value": value,
            "codes": codes_snapshot,
        }),
    })
}

fn op_notebook_set(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let act_id = req_str(a, "activity")?;
    let topic = req_str(a, "topic")?;
    let text = a.get("text").cloned().unwrap_or(Value::Null);
    let idx = ip.act_idx(act_id)?;
    let act = ip
        .activities_mut()
        .get_mut(idx)
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no activity {act_id}")))?;
    let nb = ensure_object_mut(
        act.entry("notebooks".to_string())
            .or_insert_with(|| Value::Object(Map::new())),
    );
    let before = nb.get(topic).cloned();
    if text.is_null() {
        nb.remove(topic);
    } else {
        nb.insert(topic.to_string(), text.clone());
    }
    let topics: Vec<String> = nb.keys().cloned().collect();
    Ok(OpOutcome {
        target: format!("{act_id}/{topic}"),
        changes: vec![fmt_diff(
            format!("notebooks.{topic}"),
            before,
            Some(text.clone()),
        )],
        summary: format!(
            "notebook {topic}{}",
            if text.is_null() {
                " cleared"
            } else {
                " updated"
            }
        ),
        result: json!({
            "activity": act_id,
            "topic": topic,
            "text": text,
            "topics": topics,
        }),
    })
}

fn op_udf_set(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let scope = a.get("scope").and_then(Value::as_str).unwrap_or("activity");
    let field = req_str(a, "field")?;
    let value = a.get("value").cloned().unwrap_or(Value::Null);
    let target_id = a.get("targetId").and_then(Value::as_str);

    let udf_obj: &mut Map<String, Value> = match scope {
        "activity" => {
            let tid = target_id.ok_or_else(|| {
                BridgeError::invalid_input("targetId is required for activity UDF")
            })?;
            let idx = ip.act_idx(tid)?;
            let act = ip
                .activities_mut()
                .get_mut(idx)
                .and_then(Value::as_object_mut)
                .ok_or_else(|| BridgeError::not_found(format!("no activity {tid}")))?;
            ensure_object_mut(
                act.entry("udf".to_string())
                    .or_insert_with(|| Value::Object(Map::new())),
            )
        }
        "resource" => {
            let tid = target_id.ok_or_else(|| {
                BridgeError::invalid_input("targetId is required for resource UDF")
            })?;
            let idx = ip.res_idx(tid)?;
            let res = ip
                .resources_mut()
                .get_mut(idx)
                .and_then(Value::as_object_mut)
                .ok_or_else(|| BridgeError::not_found(format!("no resource {tid}")))?;
            ensure_object_mut(
                res.entry("udf".to_string())
                    .or_insert_with(|| Value::Object(Map::new())),
            )
        }
        "wbs" => {
            let tid = target_id
                .ok_or_else(|| BridgeError::invalid_input("targetId is required for wbs UDF"))?;
            let nodes = ip.ensure_wbs_nodes();
            let wnode = nodes
                .iter_mut()
                .find(|w| {
                    w.get("id").and_then(Value::as_str) == Some(tid)
                        || w.get("code").and_then(Value::as_str) == Some(tid)
                })
                .and_then(Value::as_object_mut)
                .ok_or_else(|| BridgeError::not_found(format!("no WBS {tid}")))?;
            ensure_object_mut(
                wnode
                    .entry("udf".to_string())
                    .or_insert_with(|| Value::Object(Map::new())),
            )
        }
        _ => {
            let ext = ip.ext_mut();
            ensure_object_mut(
                ext.entry("udf".to_string())
                    .or_insert_with(|| Value::Object(Map::new())),
            )
        }
    };

    let before = udf_obj.get(field).cloned();
    if value.is_null() {
        udf_obj.remove(field);
    } else {
        udf_obj.insert(field.to_string(), value.clone());
    }
    let udf_snap = Value::Object(udf_obj.clone());

    Ok(OpOutcome {
        target: format!("{scope}:{}/{field}", target_id.unwrap_or("project")),
        changes: vec![fmt_diff(
            format!("udf.{field}"),
            before,
            Some(value.clone()),
        )],
        summary: format!("udf {field} -> {value}"),
        result: json!({
            "scope": scope,
            "targetId": target_id,
            "field": field,
            "value": value,
            "udf": udf_snap,
        }),
    })
}

fn op_feedback_set(ip: &mut IndexedProject, a: &Value, timestamp: &str) -> BridgeResult<OpOutcome> {
    let act_id = req_str(a, "activity")?;
    let idx = ip.act_idx(act_id)?;
    let text = a.get("text").cloned().unwrap_or(Value::Null);
    let author = a.get("author").and_then(Value::as_str).unwrap_or("planner");
    let act = ip
        .activities_mut()
        .get_mut(idx)
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no activity {act_id}")))?;
    let before = act.get("feedback").cloned().unwrap_or(Value::Null);
    let after = if text.is_null() {
        Value::Null
    } else {
        json!({ "text": text, "author": author, "updatedAt": timestamp })
    };
    act.insert("feedback".to_string(), after.clone());
    Ok(OpOutcome {
        target: format!("{act_id}/feedback"),
        changes: vec![fmt_diff("feedback", Some(before), Some(after.clone()))],
        summary: if text.is_null() {
            format!("cleared feedback on {act_id}")
        } else {
            format!("set feedback on {act_id}")
        },
        result: json!({ "activity": act_id, "feedback": after }),
    })
}

fn op_expense_add(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let act_id = req_str(a, "activity")?;
    let name = req_str(a, "name")?;
    let _ = ip.act_idx(act_id)?;
    let list = ip.ext_list_mut("expenses");
    let id = match a.get("id").and_then(Value::as_str) {
        Some(s) if !s.is_empty() => s.to_string(),
        _ => format!("EXP-{:03}", list.len() + 1),
    };
    if list
        .iter()
        .any(|x| x.get("id").and_then(Value::as_str) == Some(id.as_str()))
    {
        return Err(BridgeError::invalid_input(format!(
            "expense {id} already exists"
        )));
    }
    let budget = a.get("budgetCost").cloned().unwrap_or_else(|| json!(0));
    let actual = a.get("actualCost").cloned().unwrap_or_else(|| json!(0));
    let rem = a
        .get("remainingCost")
        .cloned()
        .unwrap_or_else(|| budget.clone());
    let exp = json!({
        "id": id,
        "activity": act_id,
        "name": name,
        "category": a.get("category").and_then(Value::as_str).unwrap_or("General"),
        "accountId": a.get("accountId").cloned().unwrap_or(Value::Null),
        "accrualType": a.get("accrualType").and_then(Value::as_str).unwrap_or("uniform"),
        "budgetCost": budget,
        "actualCost": actual,
        "remainingCost": rem,
        "vendor": a.get("vendor").cloned().unwrap_or(Value::Null),
    });
    list.push(exp.clone());
    let count = list.len();
    Ok(OpOutcome {
        target: id.clone(),
        changes: vec![fmt_diff("expense", None, Some(exp.clone()))],
        summary: format!("added expense {id} on {act_id}"),
        result: json!({ "expense": exp, "count": count }),
    })
}

fn op_expense_set(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let list = ip.ext_list_mut("expenses");
    let exp = list
        .iter_mut()
        .find(|x| x.get("id").and_then(Value::as_str) == Some(id))
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no expense {id}")))?;
    let mut changes = Vec::new();
    for k in [
        "name",
        "category",
        "accountId",
        "accrualType",
        "budgetCost",
        "actualCost",
        "remainingCost",
        "vendor",
    ] {
        if let Some(v) = a.get(k) {
            let before = exp.get(k).cloned();
            if before.as_ref() != Some(v) {
                changes.push(fmt_diff(k, before, Some(v.clone())));
                exp.insert(k.to_string(), v.clone());
            }
        }
    }
    let exp_val = Value::Object(exp.clone());
    let summary = summarize_field_after(&changes);
    Ok(OpOutcome {
        target: id.to_string(),
        summary,
        result: json!({ "expense": exp_val, "changes": changes }),
        changes,
    })
}

fn op_expense_delete(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let list = ip.ext_list_mut("expenses");
    let idx = list
        .iter()
        .position(|x| x.get("id").and_then(Value::as_str) == Some(id))
        .ok_or_else(|| BridgeError::not_found(format!("no expense {id}")))?;
    let removed = list.remove(idx);
    let count = list.len();
    Ok(OpOutcome {
        target: id.to_string(),
        changes: vec![fmt_diff("expense", Some(removed), None)],
        summary: format!("deleted expense {id}"),
        result: json!({ "deleted": id, "count": count }),
    })
}

fn op_risk_add(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let name = req_str(a, "name")?;
    let list = ip.ext_list_mut("riskRegister");
    let id = match a.get("id").and_then(Value::as_str) {
        Some(s) if !s.is_empty() => s.to_string(),
        _ => format!("RSK-{:03}", list.len() + 1),
    };
    if list
        .iter()
        .any(|x| x.get("id").and_then(Value::as_str) == Some(id.as_str()))
    {
        return Err(BridgeError::invalid_input(format!(
            "risk {id} already exists"
        )));
    }
    let item = json!({
        "id": id,
        "name": name,
        "category": a.get("category").and_then(Value::as_str).unwrap_or("Schedule"),
        "status": a.get("status").and_then(Value::as_str).unwrap_or("open"),
        "probability": a.get("probability").cloned().unwrap_or_else(|| json!(0.3)),
        "impactDays": a.get("impactDays").cloned().unwrap_or_else(|| json!(0)),
        "impactCost": a.get("impactCost").cloned().unwrap_or_else(|| json!(0)),
        "owner": a.get("owner").cloned().unwrap_or(Value::Null),
        "mitigation": a.get("mitigation").cloned().unwrap_or(Value::Null),
        "activities": [],
    });
    list.push(item.clone());
    let count = list.len();
    Ok(OpOutcome {
        target: id.clone(),
        changes: vec![fmt_diff("risk", None, Some(item.clone()))],
        summary: format!("added risk {id} ({name})"),
        result: json!({ "risk": item, "count": count }),
    })
}

fn op_risk_set(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let list = ip.ext_list_mut("riskRegister");
    let item = list
        .iter_mut()
        .find(|x| x.get("id").and_then(Value::as_str) == Some(id))
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no risk {id}")))?;
    let mut changes = Vec::new();
    for k in [
        "name",
        "category",
        "status",
        "probability",
        "impactDays",
        "impactCost",
        "owner",
        "mitigation",
    ] {
        if let Some(v) = a.get(k) {
            let before = item.get(k).cloned();
            if before.as_ref() != Some(v) {
                changes.push(fmt_diff(k, before, Some(v.clone())));
                item.insert(k.to_string(), v.clone());
            }
        }
    }
    let val = Value::Object(item.clone());
    let summary = summarize_field_after(&changes);
    Ok(OpOutcome {
        target: id.to_string(),
        summary,
        result: json!({ "risk": val, "changes": changes }),
        changes,
    })
}

fn op_risk_delete(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let list = ip.ext_list_mut("riskRegister");
    let idx = list
        .iter()
        .position(|x| x.get("id").and_then(Value::as_str) == Some(id))
        .ok_or_else(|| BridgeError::not_found(format!("no risk {id}")))?;
    let removed = list.remove(idx);
    let count = list.len();
    Ok(OpOutcome {
        target: id.to_string(),
        changes: vec![fmt_diff("risk", Some(removed), None)],
        summary: format!("deleted risk {id}"),
        result: json!({ "deleted": id, "count": count }),
    })
}

fn op_risk_assign(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let act_id = req_str(a, "activity")?;
    let _ = ip.act_idx(act_id)?;
    let list = ip.ext_list_mut("riskRegister");
    let item = list
        .iter_mut()
        .find(|x| x.get("id").and_then(Value::as_str) == Some(id))
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no risk {id}")))?;
    let acts = item
        .entry("activities".to_string())
        .or_insert_with(|| Value::Array(Vec::new()));
    if !acts.is_array() {
        *acts = Value::Array(Vec::new());
    }
    let arr = match acts {
        Value::Array(v) => v,
        _ => unreachable!(),
    };
    if !arr.iter().any(|x| x.as_str() == Some(act_id)) {
        arr.push(json!(act_id));
    }
    let snap = arr.clone();
    Ok(OpOutcome {
        target: format!("{id}/{act_id}"),
        changes: vec![fmt_diff("activities", None, Some(json!(act_id)))],
        summary: format!("assigned risk {id} to {act_id}"),
        result: json!({ "id": id, "activity": act_id, "activities": snap }),
    })
}

fn op_risk_unassign(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let act_id = req_str(a, "activity")?;
    let list = ip.ext_list_mut("riskRegister");
    let item = list
        .iter_mut()
        .find(|x| x.get("id").and_then(Value::as_str) == Some(id))
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no risk {id}")))?;
    let arr = item
        .get_mut("activities")
        .and_then(Value::as_array_mut)
        .ok_or_else(|| BridgeError::not_found(format!("risk {id} is not assigned to {act_id}")))?;
    let idx = arr
        .iter()
        .position(|x| x.as_str() == Some(act_id))
        .ok_or_else(|| BridgeError::not_found(format!("risk {id} is not assigned to {act_id}")))?;
    arr.remove(idx);
    let snap = arr.clone();
    Ok(OpOutcome {
        target: format!("{id}/{act_id}"),
        changes: vec![fmt_diff("activities", Some(json!(act_id)), None)],
        summary: format!("unassigned risk {id} from {act_id}"),
        result: json!({ "id": id, "activity": act_id, "activities": snap }),
    })
}

fn op_document_add(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let title = req_str(a, "title")?;
    let list = ip.ext_list_mut("documents");
    let id = match a.get("id").and_then(Value::as_str) {
        Some(s) if !s.is_empty() => s.to_string(),
        _ => format!("DOC-{:03}", list.len() + 1),
    };
    if list
        .iter()
        .any(|x| x.get("id").and_then(Value::as_str) == Some(id.as_str()))
    {
        return Err(BridgeError::invalid_input(format!(
            "document {id} already exists"
        )));
    }
    let doc = json!({
        "id": id,
        "title": title,
        "refNo": a.get("refNo").and_then(Value::as_str).unwrap_or(&id),
        "status": a.get("status").and_then(Value::as_str).unwrap_or("draft"),
        "version": a.get("version").and_then(Value::as_str).unwrap_or("R0"),
        "location": a.get("location").cloned().unwrap_or(Value::Null),
        "activities": [],
    });
    list.push(doc.clone());
    let count = list.len();
    Ok(OpOutcome {
        target: id.clone(),
        changes: vec![fmt_diff("document", None, Some(doc.clone()))],
        summary: format!("added document {id} ({title})"),
        result: json!({ "document": doc, "count": count }),
    })
}

fn op_document_set(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let list = ip.ext_list_mut("documents");
    let doc = list
        .iter_mut()
        .find(|x| x.get("id").and_then(Value::as_str) == Some(id))
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no document {id}")))?;
    let mut changes = Vec::new();
    for k in ["title", "refNo", "status", "version", "location"] {
        if let Some(v) = a.get(k) {
            let before = doc.get(k).cloned();
            if before.as_ref() != Some(v) {
                changes.push(fmt_diff(k, before, Some(v.clone())));
                doc.insert(k.to_string(), v.clone());
            }
        }
    }
    let val = Value::Object(doc.clone());
    let summary = summarize_field_after(&changes);
    Ok(OpOutcome {
        target: id.to_string(),
        summary,
        result: json!({ "document": val, "changes": changes }),
        changes,
    })
}

fn op_document_delete(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let list = ip.ext_list_mut("documents");
    let idx = list
        .iter()
        .position(|x| x.get("id").and_then(Value::as_str) == Some(id))
        .ok_or_else(|| BridgeError::not_found(format!("no document {id}")))?;
    let removed = list.remove(idx);
    let count = list.len();
    Ok(OpOutcome {
        target: id.to_string(),
        changes: vec![fmt_diff("document", Some(removed), None)],
        summary: format!("deleted document {id}"),
        result: json!({ "deleted": id, "count": count }),
    })
}

fn op_document_link(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let act_id = req_str(a, "activity")?;
    let _ = ip.act_idx(act_id)?;
    let list = ip.ext_list_mut("documents");
    let doc = list
        .iter_mut()
        .find(|x| x.get("id").and_then(Value::as_str) == Some(id))
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no document {id}")))?;
    let acts = doc
        .entry("activities".to_string())
        .or_insert_with(|| Value::Array(Vec::new()));
    if !acts.is_array() {
        *acts = Value::Array(Vec::new());
    }
    let arr = match acts {
        Value::Array(v) => v,
        _ => unreachable!(),
    };
    if !arr.iter().any(|x| x.as_str() == Some(act_id)) {
        arr.push(json!(act_id));
    }
    let snap = arr.clone();
    Ok(OpOutcome {
        target: format!("{id}/{act_id}"),
        changes: vec![fmt_diff("activities", None, Some(json!(act_id)))],
        summary: format!("linked document {id} to {act_id}"),
        result: json!({ "id": id, "activity": act_id, "activities": snap }),
    })
}

fn op_document_unlink(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let act_id = req_str(a, "activity")?;
    let list = ip.ext_list_mut("documents");
    let doc = list
        .iter_mut()
        .find(|x| x.get("id").and_then(Value::as_str) == Some(id))
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no document {id}")))?;
    let arr = doc
        .get_mut("activities")
        .and_then(Value::as_array_mut)
        .ok_or_else(|| {
            BridgeError::not_found(format!("document {id} is not linked to {act_id}"))
        })?;
    let idx = arr
        .iter()
        .position(|x| x.as_str() == Some(act_id))
        .ok_or_else(|| {
            BridgeError::not_found(format!("document {id} is not linked to {act_id}"))
        })?;
    arr.remove(idx);
    let snap = arr.clone();
    Ok(OpOutcome {
        target: format!("{id}/{act_id}"),
        changes: vec![fmt_diff("activities", Some(json!(act_id)), None)],
        summary: format!("unlinked document {id} from {act_id}"),
        result: json!({ "id": id, "activity": act_id, "activities": snap }),
    })
}

fn op_wbs_add(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let name = req_str(a, "name")?;
    let list = ip.ensure_wbs_nodes();
    if list
        .iter()
        .any(|w| w.get("id").and_then(Value::as_str) == Some(id))
    {
        return Err(BridgeError::invalid_input(format!(
            "WBS {id} already exists"
        )));
    }
    if let Some(pid) = a.get("parentId").and_then(Value::as_str)
        && !pid.is_empty()
        && !list
            .iter()
            .any(|w| w.get("id").and_then(Value::as_str) == Some(pid))
    {
        return Err(BridgeError::not_found(format!("no parent WBS {pid}")));
    }
    let sort_order = a
        .get("sortOrder")
        .cloned()
        .unwrap_or_else(|| json!(list.len()));
    let node = json!({
        "id": id,
        "code": a.get("code").and_then(Value::as_str).unwrap_or(id),
        "name": name,
        "parentId": a.get("parentId").cloned().unwrap_or(Value::Null),
        "manager": a.get("manager").cloned().unwrap_or(Value::Null),
        "sortOrder": sort_order,
    });
    list.push(node.clone());
    let count = list.len();
    Ok(OpOutcome {
        target: id.to_string(),
        changes: vec![fmt_diff("wbs", None, Some(node.clone()))],
        summary: format!("added WBS {id} ({name})"),
        result: json!({ "wbs": node, "count": count }),
    })
}

fn op_wbs_set(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let list = ip.ensure_wbs_nodes();
    if let Some(pid) = a.get("parentId").and_then(Value::as_str) {
        if pid == id {
            return Err(BridgeError::invalid_input("WBS cannot be its own parent"));
        }
        if !pid.is_empty()
            && !list
                .iter()
                .any(|w| w.get("id").and_then(Value::as_str) == Some(pid))
        {
            return Err(BridgeError::not_found(format!("no parent WBS {pid}")));
        }
    }
    let node = list
        .iter_mut()
        .find(|w| w.get("id").and_then(Value::as_str) == Some(id))
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no WBS {id}")))?;
    let mut changes = Vec::new();
    for k in ["code", "name", "parentId", "manager", "sortOrder"] {
        if let Some(v) = a.get(k) {
            let before = node.get(k).cloned();
            if before.as_ref() != Some(v) {
                changes.push(fmt_diff(k, before, Some(v.clone())));
                node.insert(k.to_string(), v.clone());
            }
        }
    }
    let val = Value::Object(node.clone());
    let summary = summarize_field_after(&changes);
    Ok(OpOutcome {
        target: id.to_string(),
        summary,
        result: json!({ "wbs": val, "changes": changes }),
        changes,
    })
}

fn op_wbs_rename(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let name = req_str(a, "name")?;
    let list = ip.ensure_wbs_nodes();
    let node = list
        .iter_mut()
        .find(|w| w.get("id").and_then(Value::as_str) == Some(id))
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no WBS {id}")))?;
    let before = node
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    node.insert("name".to_string(), json!(name));
    Ok(OpOutcome {
        target: id.to_string(),
        changes: vec![fmt_diff("name", Some(json!(before)), Some(json!(name)))],
        summary: format!("renamed WBS {id}: {before} -> {name}"),
        result: json!({ "id": id, "name": name }),
    })
}

fn op_project_set(ip: &mut IndexedProject, rec: &mut Value, a: &Value) -> BridgeResult<OpOutcome> {
    let mut changes = Vec::new();
    if let Some(name) = a.get("name").and_then(Value::as_str) {
        let before = ip.project.get("name").cloned();
        if before.as_ref().and_then(Value::as_str) != Some(name) {
            ensure_object_mut(&mut ip.project).insert("name".to_string(), json!(name));
            ensure_object_mut(rec).insert("name".to_string(), json!(name));
            changes.push(fmt_diff("name", before, Some(json!(name))));
        }
    }
    if let Some(dd) = a.get("dataDate") {
        let before = rec.get("dataDate").cloned();
        if before.as_ref() != Some(dd) {
            ensure_object_mut(rec).insert("dataDate".to_string(), dd.clone());
            changes.push(fmt_diff("dataDate", before, Some(dd.clone())));
        }
    }
    let summary = summarize_field_after(&changes);
    Ok(OpOutcome {
        target: "project".to_string(),
        summary,
        result: json!({ "changes": changes }),
        changes,
    })
}

fn op_calendar_add(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let name = req_str(a, "name")?;
    let week: Vec<i64> = a
        .get("week")
        .and_then(Value::as_array)
        .filter(|arr| arr.len() == 7)
        .map(|arr| {
            arr.iter()
                .map(|v| if v.as_i64().unwrap_or(0) != 0 { 1 } else { 0 })
                .collect()
        })
        .unwrap_or_else(|| vec![1, 1, 1, 1, 1, 0, 0]);
    let obj = ensure_object_mut(&mut ip.project);
    let cals = ensure_object_mut(
        obj.entry("calendars".to_string())
            .or_insert_with(|| Value::Object(Map::new())),
    );
    if cals.contains_key(id) {
        return Err(BridgeError::invalid_input(format!(
            "calendar {id} already exists"
        )));
    }
    let mut cal = json!({
        "id": id,
        "name": name,
        "week": week,
        "exceptions": a.get("exceptions").cloned().unwrap_or_else(|| json!([])),
        "workExceptions": a.get("workExceptions").cloned().unwrap_or_else(|| json!([])),
    });
    if let Some(scope) = a.get("scope") {
        ensure_object_mut(&mut cal).insert("scope".to_string(), scope.clone());
    }
    if let Some(hpd) = a.get("hoursPerDay") {
        ensure_object_mut(&mut cal).insert("hoursPerDay".to_string(), hpd.clone());
    }
    cals.insert(id.to_string(), cal);
    let scope_out = a.get("scope").and_then(Value::as_str).unwrap_or("project");
    Ok(OpOutcome {
        target: id.to_string(),
        changes: vec![fmt_diff(
            "calendar",
            None,
            Some(json!({ "id": id, "name": name, "week": week })),
        )],
        summary: format!("added calendar {id} ({name})"),
        result: json!({ "id": id, "name": name, "week": week, "scope": scope_out }),
    })
}

fn op_calendar_copy(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let src_id = req_str(a, "sourceId")?;
    let target_id = req_str(a, "targetId")?;
    let obj = ensure_object_mut(&mut ip.project);
    let cals = obj
        .get_mut("calendars")
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no calendar {src_id}")))?;
    let src = cals
        .get(src_id)
        .cloned()
        .ok_or_else(|| BridgeError::not_found(format!("no calendar {src_id}")))?;
    if cals.contains_key(target_id) {
        return Err(BridgeError::invalid_input(format!(
            "calendar {target_id} already exists"
        )));
    }
    let src_name = src.get("name").and_then(Value::as_str).unwrap_or(src_id);
    let name = a
        .get("name")
        .and_then(Value::as_str)
        .map(String::from)
        .unwrap_or_else(|| format!("{src_name} (Copy)"));
    let mut copy = src;
    let cmap = ensure_object_mut(&mut copy);
    cmap.insert("id".to_string(), json!(target_id));
    cmap.insert("name".to_string(), json!(name));
    cals.insert(target_id.to_string(), copy);
    Ok(OpOutcome {
        target: target_id.to_string(),
        changes: vec![fmt_diff(
            "calendar.copy",
            Some(json!(src_id)),
            Some(json!(target_id)),
        )],
        summary: format!("copied calendar {src_id} -> {target_id}"),
        result: json!({ "sourceId": src_id, "id": target_id, "name": name }),
    })
}

fn op_calendar_rename(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let name = req_str(a, "name")?;
    let cal = ip
        .project
        .get_mut("calendars")
        .and_then(Value::as_object_mut)
        .and_then(|c| c.get_mut(id))
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no calendar {id}")))?;
    let before = cal
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    cal.insert("name".to_string(), json!(name));
    Ok(OpOutcome {
        target: id.to_string(),
        changes: vec![fmt_diff("name", Some(json!(before)), Some(json!(name)))],
        summary: format!("renamed calendar {id}: {before} -> {name}"),
        result: json!({ "id": id, "name": name }),
    })
}

fn op_calendar_convert(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let scope = req_str(a, "scope")?;
    let cal = ip
        .project
        .get_mut("calendars")
        .and_then(Value::as_object_mut)
        .and_then(|c| c.get_mut(id))
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no calendar {id}")))?;
    let before = cal
        .get("scope")
        .and_then(Value::as_str)
        .unwrap_or("project")
        .to_string();
    cal.insert("scope".to_string(), json!(scope));
    Ok(OpOutcome {
        target: id.to_string(),
        changes: vec![fmt_diff("scope", Some(json!(before)), Some(json!(scope)))],
        summary: format!("converted calendar {id} scope: {before} -> {scope}"),
        result: json!({ "id": id, "scope": scope }),
    })
}

fn op_calendar_delete(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let cal_count = ip
        .project
        .get("calendars")
        .and_then(Value::as_object)
        .map_or(0, Map::len);
    if !has_calendar(&ip.project, id) {
        return Err(BridgeError::not_found(format!("no calendar {id}")));
    }
    if cal_count <= 1 {
        return Err(BridgeError::invalid_input(
            "cannot delete the last calendar",
        ));
    }
    let used_count = ip
        .project
        .get("activities")
        .and_then(Value::as_array)
        .map_or(0, |acts| {
            acts.iter()
                .filter(|x| x.get("cal").and_then(Value::as_str) == Some(id))
                .count()
        });
    let reassign = a.get("reassignTo").and_then(Value::as_str);
    if used_count > 0 && reassign.is_none() {
        return Err(BridgeError::invalid_input(format!(
            "calendar {id} is used by {used_count} activity(s); provide reassignTo"
        )));
    }
    if let Some(rep) = reassign {
        if rep == id || !has_calendar(&ip.project, rep) {
            return Err(BridgeError::not_found(format!(
                "no replacement calendar {rep}"
            )));
        }
        for act in ip.activities_mut().iter_mut() {
            if act.get("cal").and_then(Value::as_str) == Some(id) {
                ensure_object_mut(act).insert("cal".to_string(), json!(rep));
            }
        }
        if ip.project.get("defaultCal").and_then(Value::as_str) == Some(id) {
            ensure_object_mut(&mut ip.project).insert("defaultCal".to_string(), json!(rep));
        }
    }
    if let Some(cals) = ip
        .project
        .get_mut("calendars")
        .and_then(Value::as_object_mut)
    {
        cals.remove(id);
    }
    Ok(OpOutcome {
        target: id.to_string(),
        changes: vec![fmt_diff("calendar", Some(json!(id)), None)],
        summary: if used_count > 0 {
            format!("deleted calendar {id} (reassigned {used_count})")
        } else {
            format!("deleted calendar {id}")
        },
        result: json!({ "deleted": id, "reassigned": used_count }),
    })
}

fn op_calendar_set(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let cal = ip
        .project
        .get_mut("calendars")
        .and_then(Value::as_object_mut)
        .and_then(|c| c.get_mut(id))
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no calendar {id}")))?;
    let mut changes = Vec::new();
    if let Some(name) = a.get("name").and_then(Value::as_str) {
        let before = cal.get("name").cloned();
        if before.as_ref().and_then(Value::as_str) != Some(name) {
            changes.push(fmt_diff("name", before, Some(json!(name))));
            cal.insert("name".to_string(), json!(name));
        }
    }
    if let Some(week) = a.get("week") {
        let before = cal.get("week").cloned();
        changes.push(fmt_diff("week", before, Some(week.clone())));
        cal.insert("week".to_string(), week.clone());
    }
    for k in ["exceptions", "workExceptions", "hoursPerDay", "scope"] {
        if let Some(v) = a.get(k) {
            let before = cal.get(k).cloned();
            changes.push(fmt_diff(k, before, Some(v.clone())));
            cal.insert(k.to_string(), v.clone());
        }
    }
    let out_name = cal.get("name").cloned().unwrap_or(Value::Null);
    let out_week = cal.get("week").cloned().unwrap_or(Value::Null);
    let summary = if changes.is_empty() {
        "no change".to_string()
    } else {
        changes
            .iter()
            .map(|c| c.field.as_str())
            .collect::<Vec<_>>()
            .join(", ")
    };
    Ok(OpOutcome {
        target: id.to_string(),
        summary,
        result: json!({ "id": id, "name": out_name, "week": out_week, "changes": changes }),
        changes,
    })
}

fn op_resource_add(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let name = req_str(a, "name")?;
    if ip.res_index.contains_key(id) {
        return Err(BridgeError::invalid_input(format!(
            "resource {id} already exists"
        )));
    }
    let cap = a.get("cap").cloned().unwrap_or_else(|| json!(1));
    let res = json!({
        "id": id,
        "name": name,
        "cap": cap,
        "type": a.get("type").and_then(Value::as_str).unwrap_or("labor"),
        "unit": a.get("unit").and_then(Value::as_str).unwrap_or("u/d"),
        "cal": a.get("cal").cloned().unwrap_or(Value::Null),
        "costPerUnit": a.get("costPerUnit").cloned().unwrap_or_else(|| json!(0)),
        "role": a.get("role").cloned().unwrap_or(Value::Null),
    });
    let list = ip.resources_mut();
    let idx = list.len();
    list.push(res.clone());
    let count = list.len();
    ip.res_index.insert(id.to_string(), idx);
    Ok(OpOutcome {
        target: id.to_string(),
        changes: vec![fmt_diff("resource", None, Some(res.clone()))],
        summary: format!("added resource {id} ({name}, cap {})", display_plain(&cap)),
        result: json!({ "resource": res, "count": count }),
    })
}

fn op_resource_set(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let idx = ip.res_idx(id)?;
    let res = ip
        .resources_mut()
        .get_mut(idx)
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no resource {id}")))?;
    let mut changes = Vec::new();
    for k in ["name", "cap", "type", "unit", "cal", "costPerUnit", "role"] {
        if let Some(v) = a.get(k) {
            let before = res.get(k).cloned();
            if before.as_ref() != Some(v) {
                changes.push(fmt_diff(k, before, Some(v.clone())));
                res.insert(k.to_string(), v.clone());
            }
        }
    }
    let val = Value::Object(res.clone());
    let summary = summarize_field_after(&changes);
    Ok(OpOutcome {
        target: id.to_string(),
        summary,
        result: json!({ "resource": val, "changes": changes }),
        changes,
    })
}

fn op_resource_delete(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let idx = ip.res_idx(id)?;
    let used_count = ip
        .project
        .get("activities")
        .and_then(Value::as_array)
        .map_or(0, |acts| {
            acts.iter()
                .filter(|act| {
                    act.get("req")
                        .and_then(|r| r.get(id))
                        .and_then(Value::as_f64)
                        .is_some_and(|v| v > 0.0)
                })
                .count()
        });
    let force = a.get("force").and_then(Value::as_bool).unwrap_or(false);
    if used_count > 0 && !force {
        return Err(BridgeError::invalid_input(format!(
            "resource {id} is assigned to {used_count} activity(s); pass force: true or merge first"
        )));
    }
    if force {
        for act in ip.activities_mut().iter_mut() {
            if let Some(req) = act.get_mut("req").and_then(Value::as_object_mut) {
                req.remove(id);
            }
            if let Some(asg) = act.get_mut("assignments").and_then(Value::as_object_mut) {
                asg.remove(id);
            }
        }
    }
    let list = ip.resources_mut();
    let removed = list.remove(idx);
    let count = list.len();
    ip.rebuild_res_index();
    Ok(OpOutcome {
        target: id.to_string(),
        changes: vec![fmt_diff("resource", Some(removed), None)],
        summary: format!("deleted resource {id}"),
        result: json!({ "deleted": id, "clearedAssignments": used_count, "count": count }),
    })
}

fn op_resource_merge(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let src_id = req_str(a, "sourceId")?;
    let target_id = req_str(a, "targetId")?;
    if src_id == target_id {
        return Err(BridgeError::invalid_input(
            "sourceId and targetId must differ",
        ));
    }
    let src_idx = ip
        .res_index
        .get(src_id)
        .copied()
        .ok_or_else(|| BridgeError::not_found(format!("no source resource {src_id}")))?;
    if !ip.res_index.contains_key(target_id) {
        return Err(BridgeError::not_found(format!(
            "no target resource {target_id}"
        )));
    }
    let mut moved = 0_usize;
    for act in ip.activities_mut().iter_mut() {
        if let Some(req) = act.get_mut("req").and_then(Value::as_object_mut)
            && let Some(sv) = req.remove(src_id).and_then(|v| v.as_f64())
        {
            let tv = req.get(target_id).and_then(Value::as_f64).unwrap_or(0.0);
            req.insert(target_id.to_string(), json!(tv + sv));
            moved += 1;
        }
    }
    let list = ip.resources_mut();
    list.remove(src_idx);
    let count = list.len();
    ip.rebuild_res_index();
    Ok(OpOutcome {
        target: format!("{src_id}->{target_id}"),
        changes: vec![fmt_diff(
            "resource.merge",
            Some(json!(src_id)),
            Some(json!(target_id)),
        )],
        summary: format!("merged resource {src_id} into {target_id} ({moved} assignments)"),
        result: json!({
            "sourceId": src_id,
            "targetId": target_id,
            "movedAssignments": moved,
            "count": count,
        }),
    })
}

fn op_resource_limit(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let eff = req_str(a, "effectiveDate")?;
    let max_u = a
        .get("maxUnitsPerDay")
        .cloned()
        .ok_or_else(|| BridgeError::invalid_input("maxUnitsPerDay is required"))?;
    let idx = ip.res_idx(id)?;
    let res = ip
        .resources_mut()
        .get_mut(idx)
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no resource {id}")))?;
    let limits = res
        .entry("limits".to_string())
        .or_insert_with(|| Value::Array(Vec::new()));
    if !limits.is_array() {
        *limits = Value::Array(Vec::new());
    }
    let arr = match limits {
        Value::Array(v) => v,
        _ => unreachable!(),
    };
    let entry = json!({ "effectiveDate": eff, "maxUnitsPerDay": max_u });
    if let Some(pos) = arr
        .iter()
        .position(|l| l.get("effectiveDate").and_then(Value::as_str) == Some(eff))
    {
        arr[pos] = entry.clone();
    } else {
        arr.push(entry.clone());
    }
    arr.sort_by(|x, y| {
        let a_d = x.get("effectiveDate").and_then(Value::as_str).unwrap_or("");
        let b_d = y.get("effectiveDate").and_then(Value::as_str).unwrap_or("");
        a_d.cmp(b_d)
    });
    let snap = arr.clone();
    if a.get("updateCap").and_then(Value::as_bool).unwrap_or(false) {
        res.insert("cap".to_string(), max_u.clone());
    }
    Ok(OpOutcome {
        target: format!("{id}@{eff}"),
        changes: vec![fmt_diff("limits", None, Some(entry))],
        summary: format!(
            "set resource limit {id} @ {eff} = {}",
            display_plain(&max_u)
        ),
        result: json!({ "id": id, "limits": snap }),
    })
}

fn op_rate_set(ip: &mut IndexedProject, rec: &Value, a: &Value) -> BridgeResult<OpOutcome> {
    let res_id = req_str(a, "resource")?;
    let price = a
        .get("pricePerUnit")
        .cloned()
        .ok_or_else(|| BridgeError::invalid_input("pricePerUnit is required"))?;
    let idx = ip.res_idx(res_id)?;
    let tier = a.get("tier").and_then(Value::as_i64).unwrap_or(1);
    let eff = a
        .get("effectiveDate")
        .and_then(Value::as_str)
        .or_else(|| rec.get("startDate").and_then(Value::as_str))
        .unwrap_or("2026-01-01")
        .to_string();
    let ot = a
        .get("overtimeFactor")
        .cloned()
        .unwrap_or_else(|| json!(1.5));
    let entry = json!({
        "effectiveDate": eff,
        "tier": tier,
        "pricePerUnit": price,
        "overtimeFactor": ot,
    });
    let res = ip
        .resources_mut()
        .get_mut(idx)
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no resource {res_id}")))?;
    let rates = res
        .entry("rates".to_string())
        .or_insert_with(|| Value::Array(Vec::new()));
    if !rates.is_array() {
        *rates = Value::Array(Vec::new());
    }
    let arr = match rates {
        Value::Array(v) => v,
        _ => unreachable!(),
    };
    if let Some(pos) = arr.iter().position(|r| {
        r.get("effectiveDate").and_then(Value::as_str) == Some(eff.as_str())
            && r.get("tier").and_then(Value::as_i64) == Some(tier)
    }) {
        arr[pos] = entry.clone();
    } else {
        arr.push(entry.clone());
    }
    let snap = arr.clone();
    Ok(OpOutcome {
        target: format!("{res_id}/tier{tier}@{eff}"),
        changes: vec![fmt_diff("rates", None, Some(entry))],
        summary: format!(
            "set rate {res_id} tier {tier} @ {eff} = {}",
            display_plain(&price)
        ),
        result: json!({ "resource": res_id, "rates": snap }),
    })
}

fn op_account_add(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let name = req_str(a, "name")?;
    let list = ip.ensure_dict_list("costAccounts");
    if list
        .iter()
        .any(|x| x.get("id").and_then(Value::as_str) == Some(id))
    {
        return Err(BridgeError::invalid_input(format!(
            "cost account {id} already exists"
        )));
    }
    let acct = json!({
        "id": id,
        "name": name,
        "parentId": a.get("parentId").cloned().unwrap_or(Value::Null),
        "description": a.get("description").cloned().unwrap_or(Value::Null),
    });
    list.push(acct.clone());
    let count = list.len();
    Ok(OpOutcome {
        target: id.to_string(),
        changes: vec![fmt_diff("account", None, Some(acct.clone()))],
        summary: format!("added cost account {id} ({name})"),
        result: json!({ "account": acct, "count": count }),
    })
}

fn op_account_set(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let list = ip.ensure_dict_list("costAccounts");
    let acct = list
        .iter_mut()
        .find(|x| x.get("id").and_then(Value::as_str) == Some(id))
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no cost account {id}")))?;
    let mut changes = Vec::new();
    for k in ["name", "parentId", "description"] {
        if let Some(v) = a.get(k) {
            let before = acct.get(k).cloned();
            if before.as_ref() != Some(v) {
                changes.push(fmt_diff(k, before, Some(v.clone())));
                acct.insert(k.to_string(), v.clone());
            }
        }
    }
    let val = Value::Object(acct.clone());
    let summary = summarize_field_after(&changes);
    Ok(OpOutcome {
        target: id.to_string(),
        summary,
        result: json!({ "account": val, "changes": changes }),
        changes,
    })
}

fn op_account_delete(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let id = req_str(a, "id")?;
    let list = ip.ensure_dict_list("costAccounts");
    let idx = list
        .iter()
        .position(|x| x.get("id").and_then(Value::as_str) == Some(id))
        .ok_or_else(|| BridgeError::not_found(format!("no cost account {id}")))?;
    let removed = list.remove(idx);
    let count = list.len();
    Ok(OpOutcome {
        target: id.to_string(),
        changes: vec![fmt_diff("account", Some(removed), None)],
        summary: format!("deleted cost account {id}"),
        result: json!({ "deleted": id, "count": count }),
    })
}

fn op_baseline_add(ip: &mut IndexedProject, a: &Value, timestamp: &str) -> BridgeResult<OpOutcome> {
    let default_cal = ip
        .project
        .get("defaultCal")
        .and_then(Value::as_str)
        .unwrap_or("wd5")
        .to_string();
    let snaps: Vec<Value> = ip
        .project
        .get("activities")
        .and_then(Value::as_array)
        .map(|acts| {
            acts.iter()
                .map(|act| {
                    let dur = act.get("dur").cloned().unwrap_or_else(|| json!(0));
                    json!({
                        "id": act.get("id").cloned().unwrap_or(Value::Null),
                        "name": act.get("name").cloned().unwrap_or(Value::Null),
                        "dur": dur,
                        "wbs": act.get("wbs").and_then(Value::as_str).unwrap_or(""),
                        "cal": act.get("cal").and_then(Value::as_str).unwrap_or(&default_cal),
                        "es": 0,
                        "ef": dur,
                        "req": act.get("req").cloned().unwrap_or_else(|| json!({})),
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    let bl = ip.ensure_baselines_mut();
    let cur_len = bl
        .get("items")
        .and_then(Value::as_array)
        .map_or(0, Vec::len);
    let id = match a.get("baselineId").and_then(Value::as_str) {
        Some(s) if !s.is_empty() => s.to_string(),
        _ => format!("BL-{:02}", cur_len + 1),
    };
    if bl
        .get("items")
        .and_then(Value::as_array)
        .is_some_and(|arr| {
            arr.iter()
                .any(|b| b.get("id").and_then(Value::as_str) == Some(id.as_str()))
        })
    {
        return Err(BridgeError::invalid_input(format!(
            "baseline {id} already exists"
        )));
    }
    let bname = a
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or(&id)
        .to_string();
    let btype = a
        .get("type")
        .and_then(Value::as_str)
        .unwrap_or("Initial Planning")
        .to_string();
    let act_count = snaps.len();
    let item = json!({
        "id": id,
        "name": bname,
        "type": btype,
        "createdAt": timestamp,
        "activities": snaps,
    });
    if let Some(items) = bl.get_mut("items").and_then(Value::as_array_mut) {
        items.push(item);
    }
    if let Some(slot) = a.get("slot").and_then(Value::as_str)
        && let Some(slots) = bl.get_mut("slots").and_then(Value::as_object_mut)
    {
        slots.insert(slot.to_string(), json!(id));
    }
    let slots_snap = bl.get("slots").cloned().unwrap_or_else(|| json!({}));
    Ok(OpOutcome {
        target: id.clone(),
        changes: vec![fmt_diff(
            "baseline",
            None,
            Some(json!({ "id": id, "name": bname, "activities": act_count })),
        )],
        summary: format!("added baseline {id} ({act_count} activities)"),
        result: json!({
            "baselineId": id,
            "name": bname,
            "type": btype,
            "activities": act_count,
            "slots": slots_snap,
        }),
    })
}

fn op_baseline_copy(
    ip: &mut IndexedProject,
    a: &Value,
    timestamp: &str,
) -> BridgeResult<OpOutcome> {
    let src_id = req_str(a, "sourceId")?;
    let bl = ip.ensure_baselines_mut();
    let items = bl
        .get_mut("items")
        .and_then(Value::as_array_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no baseline {src_id}")))?;
    let src = items
        .iter()
        .find(|b| b.get("id").and_then(Value::as_str) == Some(src_id))
        .cloned()
        .ok_or_else(|| BridgeError::not_found(format!("no baseline {src_id}")))?;
    let target_id = a
        .get("targetId")
        .and_then(Value::as_str)
        .map(String::from)
        .unwrap_or_else(|| format!("{src_id}-COPY"));
    if items
        .iter()
        .any(|b| b.get("id").and_then(Value::as_str) == Some(target_id.as_str()))
    {
        return Err(BridgeError::invalid_input(format!(
            "baseline {target_id} already exists"
        )));
    }
    let src_name = src.get("name").and_then(Value::as_str).unwrap_or(src_id);
    let name = a
        .get("name")
        .and_then(Value::as_str)
        .map(String::from)
        .unwrap_or_else(|| format!("{src_name} (Copy)"));
    let mut copy = src;
    let cmap = ensure_object_mut(&mut copy);
    cmap.insert("id".to_string(), json!(target_id));
    cmap.insert("name".to_string(), json!(name));
    cmap.insert("createdAt".to_string(), json!(timestamp));
    let act_count = cmap
        .get("activities")
        .and_then(Value::as_array)
        .map_or(0, Vec::len);
    items.push(copy);
    Ok(OpOutcome {
        target: target_id.clone(),
        changes: vec![fmt_diff(
            "baseline.copy",
            Some(json!(src_id)),
            Some(json!(target_id)),
        )],
        summary: format!("copied baseline {src_id} -> {target_id}"),
        result: json!({
            "sourceId": src_id,
            "baselineId": target_id,
            "name": name,
            "activities": act_count,
        }),
    })
}

fn op_baseline_delete(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let bid = req_str(a, "baselineId")?;
    let bl = ip.ensure_baselines_mut();
    let items = bl
        .get_mut("items")
        .and_then(Value::as_array_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no baseline {bid}")))?;
    let idx = items
        .iter()
        .position(|b| b.get("id").and_then(Value::as_str) == Some(bid))
        .ok_or_else(|| BridgeError::not_found(format!("no baseline {bid}")))?;
    items.remove(idx);
    let count = items.len();
    let mut cleared = Vec::new();
    if let Some(slots) = bl.get_mut("slots").and_then(Value::as_object_mut) {
        for (slot, val) in slots.iter_mut() {
            if val.as_str() == Some(bid) {
                *val = Value::Null;
                cleared.push(slot.clone());
            }
        }
    }
    Ok(OpOutcome {
        target: bid.to_string(),
        changes: vec![fmt_diff("baseline", Some(json!(bid)), None)],
        summary: format!("deleted baseline {bid}"),
        result: json!({ "deleted": bid, "clearedSlots": cleared, "count": count }),
    })
}

fn op_baseline_revert(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let bid = req_str(a, "baselineId")?;
    let item = ip
        .ensure_baselines_mut()
        .get("items")
        .and_then(Value::as_array)
        .and_then(|arr| {
            arr.iter()
                .find(|b| b.get("id").and_then(Value::as_str) == Some(bid))
                .cloned()
        })
        .ok_or_else(|| BridgeError::not_found(format!("no baseline {bid}")))?;
    let mut snap_by_id: HashMap<String, Value> = HashMap::new();
    if let Some(arr) = item.get("activities").and_then(Value::as_array) {
        for s in arr {
            if let Some(id) = s.get("id").and_then(Value::as_str) {
                snap_by_id.insert(id.to_string(), s.clone());
            }
        }
    }
    let cal_keys: HashSet<String> = ip
        .project
        .get("calendars")
        .and_then(Value::as_object)
        .map(|m| m.keys().cloned().collect())
        .unwrap_or_default();
    let mut reverted = 0_usize;
    for act in ip.activities_mut().iter_mut() {
        let aid = match act.get("id").and_then(Value::as_str) {
            Some(s) => s.to_string(),
            None => continue,
        };
        let Some(s) = snap_by_id.get(&aid) else {
            continue;
        };
        let amap = ensure_object_mut(act);
        if let Some(dur) = s.get("dur") {
            amap.insert("dur".to_string(), dur.clone());
        }
        if let Some(name) = s.get("name").and_then(Value::as_str)
            && !name.is_empty()
        {
            amap.insert("name".to_string(), json!(name));
        }
        if let Some(wbs) = s.get("wbs") {
            amap.insert("wbs".to_string(), wbs.clone());
        }
        if let Some(cal) = s.get("cal").and_then(Value::as_str)
            && cal_keys.contains(cal)
        {
            amap.insert("cal".to_string(), json!(cal));
        }
        if let Some(req) = s.get("req") {
            amap.insert("req".to_string(), req.clone());
        }
        reverted += 1;
    }
    Ok(OpOutcome {
        target: bid.to_string(),
        changes: vec![fmt_diff(
            "schedule",
            Some(json!("current")),
            Some(json!(format!("reverted:{bid}"))),
        )],
        summary: format!("reverted {reverted} activities from baseline {bid}"),
        result: json!({ "baselineId": bid, "reverted": reverted }),
    })
}

fn op_progress_update(ip: &mut IndexedProject, a: &Value) -> BridgeResult<OpOutcome> {
    let act_id = req_str(a, "activity")?;
    let idx = ip.act_idx(act_id)?;
    let act = ip
        .activities_mut()
        .get_mut(idx)
        .and_then(Value::as_object_mut)
        .ok_or_else(|| BridgeError::not_found(format!("no activity {act_id}")))?;
    let mut changes = Vec::new();
    if let Some(pct) = a.get("pctComplete").and_then(Value::as_f64) {
        let clamped = pct.clamp(0.0, 100.0);
        let before = act.get("pctComplete").cloned();
        act.insert("pctComplete".to_string(), json!(clamped));
        changes.push(fmt_diff("pctComplete", before, Some(json!(clamped))));
    }
    if let Some(rem) = a.get("remDur").and_then(Value::as_f64) {
        let v = js_round(rem).max(0);
        let before = act.get("remDur").cloned();
        act.insert("remDur".to_string(), json!(v));
        changes.push(fmt_diff("remDur", before, Some(json!(v))));
    }
    for k in ["status", "actStart", "actFinish"] {
        if let Some(v) = a.get(k) {
            let before = act.get(k).cloned();
            act.insert(k.to_string(), v.clone());
            changes.push(fmt_diff(k, before, Some(v.clone())));
        }
    }
    let summary = summarize_field_after(&changes);
    Ok(OpOutcome {
        target: act_id.to_string(),
        summary,
        result: json!({ "activity": act_id, "changes": changes }),
        changes,
    })
}

fn display_plain(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        other => other.to_string(),
    }
}

fn summarize_field_after(changes: &[FieldDiff]) -> String {
    if changes.is_empty() {
        return "no change".to_string();
    }
    changes
        .iter()
        .map(|c| format!("{}: {}", c.field, display_plain(&c.after)))
        .collect::<Vec<_>>()
        .join(", ")
}

/// Apply an ordered `solvarium-changes/1` batch atomically with rollback on any error,
/// matching `server/bridge/changesApply.mjs::applyChangesetBatch`.
pub fn apply_changeset_batch(
    project: &Value,
    rec: &Value,
    req: &ChangesetRequest,
    catalog: Option<&CatalogRegistry>,
) -> BridgeResult<(ChangesetResponse, Value, Value)> {
    let resolved_format = detect_schedule_format(rec, req.format.as_deref()).to_string();
    let mut working_rec = rec.clone();
    let mut indexed = IndexedProject::new(project.clone());
    let slv_snap = snapshot_slv_modules(&indexed.project, &working_rec);
    let batch_id = req
        .batch_id
        .clone()
        .unwrap_or_else(|| "chg-00000000".to_string());
    let timestamp = req
        .timestamp
        .clone()
        .unwrap_or_else(|| "2026-01-01T00:00:00.000Z".to_string());
    let mut diffs = Vec::with_capacity(req.operations.len());

    for (i, entry) in req.operations.iter().enumerate() {
        let op_key = normalize_op(&entry.op);
        let validated_params = if let Some(cat) = catalog {
            let tool_name = format!("solv.{op_key}");
            if cat.get(&tool_name).is_some() {
                let mut merged = match entry.params.as_object() {
                    Some(m) => m.clone(),
                    None => Map::new(),
                };
                merged.insert("project".to_string(), json!(req.project));
                cat.validate_call(&tool_name, &Value::Object(merged))
                    .map_err(|e| {
                        BridgeError::new(
                            &e.code,
                            format!("rolled back at operations[{i}] ({op_key}): {}", e.message),
                        )
                    })?
            } else {
                entry.params.clone()
            }
        } else {
            entry.params.clone()
        };

        let outcome = apply_crud_op(
            &mut indexed,
            &mut working_rec,
            op_key,
            &validated_params,
            &timestamp,
        )
        .map_err(|e| {
            BridgeError::new(
                &e.code,
                format!("rolled back at operations[{i}] ({op_key}): {}", e.message),
            )
        })?;
        diffs.push(BatchOpDiff {
            index: i,
            op: op_key.to_string(),
            target: outcome.target,
            summary: outcome.summary,
            changes: outcome.changes,
            meta: entry.meta.clone().unwrap_or(Value::Null),
            result: outcome.result,
        });
    }

    let touched = HashSet::new();
    let slv_modules_preserved =
        restore_slv_modules(&mut indexed.project, &mut working_rec, &slv_snap, &touched);
    let envelope_preserved = indexed.project.get("envelope").is_some()
        || working_rec.get("envelope").is_some()
        || indexed
            .project
            .get("ext")
            .and_then(|e| e.get("envelope"))
            .is_some();

    let prov_ops: Vec<Value> = diffs
        .iter()
        .map(|d| {
            json!({
                "index": d.index,
                "op": d.op,
                "target": d.target,
                "meta": d.meta,
                "summary": d.summary,
            })
        })
        .collect();
    let provenance = json!({
        "batchId": batch_id,
        "schema": CHANGES_SCHEMA,
        "format": resolved_format,
        "appliedAt": timestamp,
        "note": req.note,
        "recalculated": req.recalculate,
        "envelopePreserved": envelope_preserved,
        "operations": prov_ops,
    });

    let response = ChangesetResponse {
        project: req.project.clone(),
        schema: CHANGES_SCHEMA.to_string(),
        format: resolved_format,
        batch_id,
        dry_run: req.dry_run,
        committed: !req.dry_run,
        rolled_back: false,
        recalculated: req.recalculate,
        envelope_preserved,
        slv_modules_preserved,
        operation_count: diffs.len(),
        diffs,
        provenance: provenance.clone(),
    };

    if req.dry_run {
        Ok((response, project.clone(), rec.clone()))
    } else {
        let rec_obj = ensure_object_mut(&mut working_rec);
        let hist = rec_obj
            .entry("provenance".to_string())
            .or_insert_with(|| Value::Array(Vec::new()));
        if let Some(arr) = hist.as_array_mut() {
            arr.push(provenance);
        }
        Ok((response, indexed.project, working_rec))
    }
}
