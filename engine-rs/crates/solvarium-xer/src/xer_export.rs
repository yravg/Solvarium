//! Primavera P6 XER / P6 XML / MSPDI version export helpers, revision provenance,
//! stable task-ID preservation, and round-trip verification (`app/src/io/xerExport.ts`).

use std::collections::{BTreeSet, HashMap, HashSet};
use std::fmt;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::slv_bridge::{slv_to_p6xml, xer_to_slv};
use crate::xer_plan::{PlanDiffRow, XerPlan, plan_diffs};
use crate::{XerDocument, XerTable, parse_xer, write_xer};

/// Base offset used by P6 XER task numbering (`TASK0 = 4000`, first task = `4001`).
pub const TASK0: usize = 4000;

/// Error returned by XER export helpers on malformed input.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum XerExportError {
    Parse(String),
    MissingTable(&'static str),
    EmptyTable(&'static str),
}

impl fmt::Display for XerExportError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Parse(msg) => write!(f, "{msg}"),
            Self::MissingTable(t) => write!(f, "XER missing required table {t}"),
            Self::EmptyTable(t) => write!(f, "XER table {t} has no rows"),
        }
    }
}

impl std::error::Error for XerExportError {}

/// Duration change between two project revisions.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DurationChange {
    pub id: String,
    pub before: f64,
    pub after: f64,
}

/// Link bridged across a removed activity between two project revisions.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BridgedLink {
    pub removed: String,
    pub from: String,
    pub to: String,
}

/// Summary of activity/link changes between `prev` and `cur` revisions.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ProvenanceSummary {
    pub inserted: Vec<String>,
    pub removed: Vec<String>,
    pub durations: Vec<DurationChange>,
    pub bridged: Vec<BridgedLink>,
}

/// Minimal predecessor record for provenance and round-trip checks.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ExportPred {
    pub id: String,
    #[serde(rename = "type", default = "default_fs")]
    pub link_type: String,
    #[serde(default)]
    pub lag: f64,
}

fn default_fs() -> String {
    "FS".to_string()
}

/// Minimal activity record for provenance and round-trip checks.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ExportActivity {
    pub id: String,
    #[serde(default)]
    pub dur: f64,
    #[serde(default)]
    pub status: Option<String>,
    #[serde(rename = "actStart", default)]
    pub act_start: Option<Value>,
    #[serde(rename = "actFinish", default)]
    pub act_finish: Option<Value>,
    #[serde(default)]
    pub remain: Option<Value>,
    #[serde(default)]
    pub cal: Option<String>,
    #[serde(default)]
    pub preds: Vec<ExportPred>,
}

/// Minimal calendar record for round-trip checks.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExportCalendar {
    #[serde(rename = "isWork", default)]
    pub is_work: Vec<bool>,
}

/// Minimal project record for provenance and round-trip checks.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ExportProject {
    #[serde(default)]
    pub activities: Vec<ExportActivity>,
    #[serde(default)]
    pub calendars: HashMap<String, ExportCalendar>,
    #[serde(rename = "defaultCal", default)]
    pub default_cal: Option<String>,
    #[serde(rename = "dataDate", default)]
    pub data_date: Option<f64>,
}

/// Result of `round_trip_check_plan` or `round_trip_check_projects`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RoundTripResult {
    pub state: String,
    pub checked: usize,
    pub rows: Vec<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub against: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// Result of `xer_to_p6xml`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct XerToP6XmlResult {
    pub text: String,
    #[serde(rename = "crossDates")]
    pub cross_dates: Vec<String>,
}

/// Slugify a filename component matching JS `slug(s)`:
/// `String(s || '').trim().replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '')`.
pub fn slug(s: &str) -> String {
    let trimmed = s.trim();
    let mut out = String::with_capacity(trimmed.len());
    let mut prev_dash = false;
    for ch in trimmed.chars() {
        let is_word = ch.is_ascii_alphanumeric() || ch == '_' || ch == '.' || ch == '-';
        if is_word {
            out.push(ch);
            prev_dash = false;
        } else if !prev_dash {
            out.push('-');
            prev_dash = true;
        }
    }
    out.trim_matches('-').to_string()
}

/// Build an export filename `<code_slug>_<label_slug>_<dataDate_slug><ext>`.
pub fn export_filename(code: &str, label: &str, data_date: &str, ext: &str) -> String {
    format!(
        "{}_{}_{}{}",
        slug(code),
        slug(label),
        slug(data_date),
        ext
    )
}

fn fmt_num(v: f64) -> String {
    if v.fract() == 0.0 && v.is_finite() {
        format!("{}", v as i64)
    } else {
        format!("{v}")
    }
}

/// Compute what changed from `prev` to `cur`: inserted, removed, duration changes,
/// and links bridged across removed activities.
pub fn provenance(prev: &ExportProject, cur: &ExportProject) -> ProvenanceSummary {
    let p_map: HashMap<&str, &ExportActivity> =
        prev.activities.iter().map(|a| (a.id.as_str(), a)).collect();
    let c_map: HashMap<&str, &ExportActivity> =
        cur.activities.iter().map(|a| (a.id.as_str(), a)).collect();

    let inserted: Vec<String> = cur
        .activities
        .iter()
        .filter(|a| !p_map.contains_key(a.id.as_str()))
        .map(|a| a.id.clone())
        .collect();

    let removed: Vec<String> = prev
        .activities
        .iter()
        .filter(|a| !c_map.contains_key(a.id.as_str()))
        .map(|a| a.id.clone())
        .collect();

    let durations: Vec<DurationChange> = cur
        .activities
        .iter()
        .filter_map(|a| {
            let pa = p_map.get(a.id.as_str())?;
            if (pa.dur - a.dur).abs() > 0.0 {
                Some(DurationChange {
                    id: a.id.clone(),
                    before: pa.dur,
                    after: a.dur,
                })
            } else {
                None
            }
        })
        .collect();

    let mut bridged = Vec::new();
    for r in &removed {
        let Some(pr_act) = p_map.get(r.as_str()) else {
            continue;
        };
        let preds: Vec<&str> = pr_act
            .preds
            .iter()
            .map(|p| p.id.as_str())
            .filter(|id| c_map.contains_key(id))
            .collect();
        for s in &prev.activities {
            if !c_map.contains_key(s.id.as_str()) {
                continue;
            }
            if !s.preds.iter().any(|p| p.id == *r) {
                continue;
            }
            let Some(cs) = c_map.get(s.id.as_str()) else {
                continue;
            };
            for &from in &preds {
                if cs.preds.iter().any(|p| p.id == from) {
                    bridged.push(BridgedLink {
                        removed: r.clone(),
                        from: from.to_string(),
                        to: s.id.clone(),
                    });
                }
            }
        }
    }

    ProvenanceSummary {
        inserted,
        removed,
        durations,
        bridged,
    }
}

/// Format a human-readable revision note matching `changeNote` in `xerExport.ts`.
pub fn change_note(prov: &ProvenanceSummary, from_label: &str, to_label: &str) -> String {
    let mut parts = vec![format!("{to_label} from {from_label}.")];
    if !prov.inserted.is_empty() {
        parts.push(format!(
            "Inserted ({}): {}.",
            prov.inserted.len(),
            prov.inserted.join(", ")
        ));
    }
    if !prov.removed.is_empty() {
        parts.push(format!(
            "Removed ({}): {}.",
            prov.removed.len(),
            prov.removed.join(", ")
        ));
    }
    if !prov.bridged.is_empty() {
        let links: Vec<String> = prov
            .bridged
            .iter()
            .map(|b| format!("{} \u{2192} {} across {}", b.from, b.to, b.removed))
            .collect();
        parts.push(format!("Bridged links: {}.", links.join("; ")));
    }
    if !prov.durations.is_empty() {
        let durs: Vec<String> = prov
            .durations
            .iter()
            .map(|d| format!("{} {} \u{2192} {} d", d.id, fmt_num(d.before), fmt_num(d.after)))
            .collect();
        parts.push(format!(
            "Durations changed ({}): {}.",
            prov.durations.len(),
            durs.join(", ")
        ));
    }
    if parts.len() == 1 {
        parts.push("No activity changes.".to_string());
    }
    parts.join(" ")
}

fn upsert_table(doc: &mut XerDocument, table: XerTable) {
    if let Some(existing) = doc.table_mut(&table.name) {
        *existing = table;
    } else {
        doc.tables.push(table);
    }
}

/// Renumber `task_id` in `xer_text` so surviving activities keep their previous `TASK0 + 1 + i`
/// IDs, update `TASKPRED`/`TASKRSRC` references, and attach `note` as a `Revision note`
/// (`MEMOTYPE` + `WBSMEMO`) on the root project WBS node.
pub fn stable_ids(
    xer_text: &str,
    prev_activity_ids: &[String],
    note: &str,
) -> Result<String, XerExportError> {
    let mut doc = parse_xer(xer_text).map_err(|e| XerExportError::Parse(e.to_string()))?;
    let id_of: HashMap<&str, usize> = prev_activity_ids
        .iter()
        .enumerate()
        .map(|(i, id)| (id.as_str(), TASK0 + 1 + i))
        .collect();
    let mut next = TASK0 + prev_activity_ids.len();

    let main_pid = doc
        .table("PROJECT")
        .ok_or(XerExportError::MissingTable("PROJECT"))?
        .get(0, "proj_id")
        .ok_or(XerExportError::EmptyTable("PROJECT"))?
        .to_string();

    let root_wbs_id = {
        let wbs_tbl = doc
            .table("PROJWBS")
            .ok_or(XerExportError::MissingTable("PROJWBS"))?;
        let flag_idx = wbs_tbl.field_index("proj_node_flag");
        let id_idx = wbs_tbl
            .field_index("wbs_id")
            .ok_or(XerExportError::EmptyTable("PROJWBS"))?;
        let root_row = flag_idx
            .and_then(|fi| {
                wbs_tbl
                    .rows
                    .iter()
                    .find(|r| r.get(fi).map(String::as_str) == Some("Y"))
            })
            .or_else(|| wbs_tbl.rows.first())
            .ok_or(XerExportError::EmptyTable("PROJWBS"))?;
        root_row
            .get(id_idx)
            .cloned()
            .unwrap_or_default()
    };

    let mut map: HashMap<String, String> = HashMap::new();
    {
        let task_tbl = doc
            .table_mut("TASK")
            .ok_or(XerExportError::MissingTable("TASK"))?;
        let tid_idx = task_tbl
            .field_index("task_id")
            .ok_or(XerExportError::EmptyTable("TASK"))?;
        let pid_idx = task_tbl.field_index("proj_id");
        let code_idx = task_tbl.field_index("task_code");
        for row in &task_tbl.rows {
            let old_tid = row.get(tid_idx).cloned().unwrap_or_default();
            let row_pid = pid_idx
                .and_then(|i| row.get(i))
                .map(String::as_str)
                .unwrap_or("");
            let code = code_idx
                .and_then(|i| row.get(i))
                .map(String::as_str)
                .unwrap_or("");
            let new_id = if row_pid == main_pid {
                if let Some(&kept) = id_of.get(code) {
                    kept
                } else {
                    next += 1;
                    next
                }
            } else {
                next += 1;
                next
            };
            map.insert(old_tid, new_id.to_string());
        }
        for row in &mut task_tbl.rows {
            if let Some(cell) = row.get_mut(tid_idx)
                && let Some(mapped) = map.get(cell.as_str())
            {
                *cell = mapped.clone();
            }
        }
    }

    if let Some(pred_tbl) = doc.table_mut("TASKPRED") {
        let tid_idx = pred_tbl.field_index("task_id");
        let ptid_idx = pred_tbl.field_index("pred_task_id");
        for row in &mut pred_tbl.rows {
            if let Some(ti) = tid_idx
                && let Some(cell) = row.get_mut(ti)
                && let Some(mapped) = map.get(cell.as_str())
            {
                *cell = mapped.clone();
            }
            if let Some(pi) = ptid_idx
                && let Some(cell) = row.get_mut(pi)
                && let Some(mapped) = map.get(cell.as_str())
            {
                *cell = mapped.clone();
            }
        }
    }

    if let Some(rsrc_tbl) = doc.table_mut("TASKRSRC")
        && let Some(tid_idx) = rsrc_tbl.field_index("task_id")
    {
        for row in &mut rsrc_tbl.rows {
            if let Some(cell) = row.get_mut(tid_idx)
                && let Some(mapped) = map.get(cell.as_str())
            {
                *cell = mapped.clone();
            }
        }
    }

    upsert_table(
        &mut doc,
        XerTable {
            name: "MEMOTYPE".to_string(),
            fields: vec![
                "memo_type_id".into(),
                "seq_num".into(),
                "eps_flag".into(),
                "proj_flag".into(),
                "wbs_flag".into(),
                "task_flag".into(),
                "memo_type".into(),
            ],
            rows: vec![vec![
                "9001".into(),
                "1".into(),
                "N".into(),
                "Y".into(),
                "Y".into(),
                "N".into(),
                "Revision note".into(),
            ]],
        },
    );

    upsert_table(
        &mut doc,
        XerTable {
            name: "WBSMEMO".to_string(),
            fields: vec![
                "wbs_memo_id".into(),
                "proj_id".into(),
                "wbs_id".into(),
                "memo_type_id".into(),
                "wbs_memo".into(),
            ],
            rows: vec![vec![
                "9101".into(),
                main_pid,
                root_wbs_id,
                "9001".into(),
                note.to_string(),
            ]],
        },
    );

    Ok(write_xer(&doc))
}

/// Extract cross-project link activity codes (`aref`/`arls` on `TASKPRED`) and convert XER to P6 XML.
pub fn xer_to_p6xml(xer_text: &str) -> Result<XerToP6XmlResult, XerExportError> {
    let doc = parse_xer(xer_text).map_err(|e| XerExportError::Parse(e.to_string()))?;
    let task_tbl = doc
        .table("TASK")
        .ok_or(XerExportError::MissingTable("TASK"))?;
    let tid_idx = task_tbl.field_index("task_id");
    let code_idx = task_tbl.field_index("task_code");
    let mut code_map: HashMap<&str, &str> = HashMap::new();
    if let (Some(ti), Some(ci)) = (tid_idx, code_idx) {
        for r in &task_tbl.rows {
            if let (Some(tid), Some(code)) = (r.get(ti), r.get(ci)) {
                code_map.insert(tid.as_str(), code.as_str());
            }
        }
    }

    let mut seen: HashSet<String> = HashSet::new();
    let mut cross_dates: Vec<String> = Vec::new();
    if let Some(pred_tbl) = doc.table("TASKPRED") {
        let tid_idx = pred_tbl.field_index("task_id");
        let aref_idx = pred_tbl.field_index("aref");
        let arls_idx = pred_tbl.field_index("arls");
        for r in &pred_tbl.rows {
            let has_aref = aref_idx
                .and_then(|i| r.get(i))
                .map(|s| !s.is_empty())
                .unwrap_or(false);
            let has_arls = arls_idx
                .and_then(|i| r.get(i))
                .map(|s| !s.is_empty())
                .unwrap_or(false);
            if has_aref || has_arls {
                let tid = tid_idx
                    .and_then(|i| r.get(i))
                    .map(String::as_str)
                    .unwrap_or("");
                let label = code_map.get(tid).copied().unwrap_or(tid).to_string();
                if seen.insert(label.clone()) {
                    cross_dates.push(label);
                }
            }
        }
    }

    let slv = xer_to_slv(xer_text, None).map_err(|e| XerExportError::Parse(e.to_string()))?;
    let text = slv_to_p6xml(&slv);
    Ok(XerToP6XmlResult { text, cross_dates })
}

/// Round-trip check against a computed `XerPlan` using `xer_plan::plan_diffs`.
pub fn round_trip_check_plan(
    src_project: &Value,
    xer_text: &str,
    plan: &XerPlan,
) -> RoundTripResult {
    if !xer_text.starts_with("ERMHDR") {
        return RoundTripResult {
            state: "unreadable".to_string(),
            checked: 0,
            rows: Vec::new(),
            against: None,
            error: Some("XER document is missing ERMHDR header line".to_string()),
        };
    }
    match plan_diffs(xer_text, src_project, plan) {
        Ok(diff_rows) => {
            let rows: Vec<Value> = diff_rows
                .into_iter()
                .filter_map(|r: PlanDiffRow| serde_json::to_value(r).ok())
                .collect();
            RoundTripResult {
                state: if rows.is_empty() { "ok" } else { "diff" }.to_string(),
                checked: plan.rows.len(),
                rows,
                against: Some("plan".to_string()),
                error: None,
            }
        }
        Err(e) => RoundTripResult {
            state: "unreadable".to_string(),
            checked: 0,
            rows: Vec::new(),
            against: None,
            error: Some(e.to_string()),
        },
    }
}

fn field_str(a: &ExportActivity, field: &str) -> String {
    match field {
        "status" => a
            .status
            .clone()
            .unwrap_or_else(|| "NotStart".to_string()),
        "actStart" => val_to_str(&a.act_start),
        "actFinish" => val_to_str(&a.act_finish),
        "remain" => val_to_str(&a.remain),
        "dur" => fmt_num(a.dur),
        _ => "\u{2014}".to_string(),
    }
}

fn val_to_str(v: &Option<Value>) -> String {
    match v {
        None | Some(Value::Null) => "\u{2014}".to_string(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::String(s)) => s.clone(),
        Some(other) => other.to_string(),
    }
}

/// Round-trip comparison between a source `ExportProject` and an imported-back `ExportProject`.
pub fn round_trip_check_projects(src: &ExportProject, back: &ExportProject) -> RoundTripResult {
    let mut rows: Vec<Value> = Vec::new();
    let b_map: HashMap<&str, &ExportActivity> =
        back.activities.iter().map(|a| (a.id.as_str(), a)).collect();
    let s_set: HashSet<&str> = src.activities.iter().map(|a| a.id.as_str()).collect();
    let mut cal_pairs: Vec<(String, String, String)> = Vec::new();
    let mut seen_src_cals: HashSet<String> = HashSet::new();

    for a in &src.activities {
        let Some(b) = b_map.get(a.id.as_str()) else {
            rows.push(json!({
                "id": a.id,
                "field": "activity",
                "source": "present",
                "file": "missing"
            }));
            continue;
        };
        for f in ["status", "actStart", "actFinish", "remain", "dur"] {
            let sv = field_str(a, f);
            let bv = field_str(b, f);
            if sv != bv {
                rows.push(json!({
                    "id": a.id,
                    "field": f,
                    "source": sv,
                    "file": bv
                }));
            }
        }
        let ca_key = a
            .cal
            .as_deref()
            .or(src.default_cal.as_deref())
            .unwrap_or("");
        let cb_key = b
            .cal
            .as_deref()
            .or(back.default_cal.as_deref())
            .unwrap_or("");
        if !ca_key.is_empty()
            && !cb_key.is_empty()
            && src.calendars.contains_key(ca_key)
            && back.calendars.contains_key(cb_key)
            && seen_src_cals.insert(ca_key.to_string())
        {
            cal_pairs.push((ca_key.to_string(), cb_key.to_string(), a.id.clone()));
        }
    }

    for b in &back.activities {
        if !s_set.contains(b.id.as_str()) {
            rows.push(json!({
                "id": b.id,
                "field": "activity",
                "source": "missing",
                "file": "present"
            }));
        }
    }

    // Link & lag diff
    let link_map = |p: &ExportProject| -> HashMap<String, f64> {
        let mut m = HashMap::new();
        for a in &p.activities {
            for pr in &a.preds {
                let k = format!("{}->{}({})", pr.id, a.id, pr.link_type);
                m.insert(k, pr.lag);
            }
        }
        m
    };
    let sm = link_map(src);
    let bm = link_map(back);
    let all_keys: BTreeSet<&String> = sm.keys().chain(bm.keys()).collect();
    for k in all_keys {
        match (sm.get(k), bm.get(k)) {
            (Some(_), None) => rows.push(json!({
                "id": k,
                "field": "link",
                "source": "present",
                "file": "missing"
            })),
            (None, Some(_)) => rows.push(json!({
                "id": k,
                "field": "link",
                "source": "missing",
                "file": "present"
            })),
            (Some(&sl), Some(&bl)) if (sl - bl).abs() > 1e-9 => rows.push(json!({
                "id": k,
                "field": "lag",
                "source": fmt_num(sl),
                "file": fmt_num(bl)
            })),
            _ => {}
        }
    }

    for (ca_key, cb_key, id) in cal_pairs {
        if let (Some(ca), Some(cb)) = (src.calendars.get(&ca_key), back.calendars.get(&cb_key)) {
            let n = ca.is_work.len().min(cb.is_work.len());
            for t in 0..n {
                if ca.is_work[t] != cb.is_work[t] {
                    rows.push(json!({
                        "id": id,
                        "field": format!("calendar day {t}"),
                        "source": if ca.is_work[t] { "work" } else { "off" },
                        "file": if cb.is_work[t] { "work" } else { "off" }
                    }));
                    break;
                }
            }
        }
    }

    let s_dd = src.data_date.unwrap_or(0.0);
    let b_dd = back.data_date.unwrap_or(0.0);
    if (s_dd - b_dd).abs() > 1e-9 {
        rows.push(json!({
            "id": "\u{2014}",
            "field": "dataDate",
            "source": fmt_num(s_dd),
            "file": fmt_num(b_dd)
        }));
    }

    RoundTripResult {
        state: if rows.is_empty() { "ok" } else { "diff" }.to_string(),
        checked: src.activities.len(),
        rows,
        against: None,
        error: None,
    }
}

/// Format MSPDI export warning messages matching `exportVersionMSP` in `xerExport.ts`.
pub fn format_msp_warning(code: &str, ids: &[String]) -> String {
    let label = match code {
        "msp-loe" => "Level-of-effort / WBS-summary activities, written as plain tasks",
        "msp-constraint" => {
            "Start On / Finish On or secondary constraints, written as Must Start / Must Finish or left out"
        }
        "msp-ext-links" => "Inter-project links, not carried by MS Project XML",
        "msp-udf" => {
            "User fields and activity codes past the slots MS Project XML has (10 text, 5 number, 10 start, 10 finish, 10 outline codes)"
        }
        _ => code,
    };
    let head: Vec<&str> = ids.iter().take(10).map(String::as_str).collect();
    let tail = if ids.len() > 10 { ", \u{2026}" } else { "" };
    format!("{label} ({}): {}{tail}", ids.len(), head.join(", "))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn act(id: &str, dur: f64, preds: Vec<(&str, &str, f64)>) -> ExportActivity {
        ExportActivity {
            id: id.to_string(),
            dur,
            status: Some("NotStart".to_string()),
            act_start: None,
            act_finish: None,
            remain: None,
            cal: None,
            preds: preds
                .into_iter()
                .map(|(pid, ty, lag)| ExportPred {
                    id: pid.to_string(),
                    link_type: ty.to_string(),
                    lag,
                })
                .collect(),
        }
    }

    #[test]
    fn provenance_and_change_note_match_js() {
        let prev = ExportProject {
            activities: vec![
                act("A10", 5.0, vec![]),
                act("A20", 4.0, vec![("A10", "FS", 0.0)]),
                act("A30", 6.0, vec![("A20", "FS", 0.0)]),
            ],
            calendars: HashMap::new(),
            default_cal: None,
            data_date: Some(0.0),
        };
        let cur = ExportProject {
            activities: vec![
                act("A10", 7.0, vec![]),
                act("A30", 6.0, vec![("A10", "FS", 0.0)]),
                act("A40", 3.0, vec![("A30", "FS", 0.0)]),
            ],
            calendars: HashMap::new(),
            default_cal: None,
            data_date: Some(0.0),
        };
        let prov = provenance(&prev, &cur);
        assert_eq!(prov.inserted, vec!["A40"]);
        assert_eq!(prov.removed, vec!["A20"]);
        assert_eq!(prov.durations.len(), 1);
        assert_eq!(prov.durations[0].id, "A10");
        assert_eq!(prov.bridged.len(), 1);
        assert_eq!(prov.bridged[0].from, "A10");
        assert_eq!(prov.bridged[0].to, "A30");
        assert_eq!(prov.bridged[0].removed, "A20");

        let note = change_note(&prov, "Rev 1", "Rev 2");
        assert_eq!(
            note,
            "Rev 2 from Rev 1. Inserted (1): A40. Removed (1): A20. Bridged links: A10 \u{2192} A30 across A20. Durations changed (1): A10 5 \u{2192} 7 d."
        );
    }

    #[test]
    fn stable_ids_and_cross_dates() {
        let xer = "ERMHDR\t20.12\t2026-12-29\r\n\
%T\tPROJECT\r\n%F\tproj_id\tproj_short_name\r\n%R\t10\tP1\r\n\
%T\tPROJWBS\r\n%F\twbs_id\tproj_id\tproj_node_flag\twbs_short_name\r\n%R\t20\t10\tY\tP1\r\n\
%T\tTASK\r\n%F\ttask_id\tproj_id\twbs_id\ttask_code\ttask_name\r\n\
%R\t1\t10\t20\tA10\tFirst\r\n\
%R\t2\t10\t20\tA30\tThird\r\n\
%R\t3\t10\t20\tA40\tFourth\r\n\
%T\tTASKPRED\r\n%F\ttask_pred_id\ttask_id\tpred_task_id\tpred_type\tlag_hr_cnt\taref\tarls\r\n\
%R\t1\t2\t1\tPR_FS\t0\t2026-01-01 08:00\t\r\n\
%E\r\n";
        let prev = vec!["A10".to_string(), "A20".to_string(), "A30".to_string()];
        let out = stable_ids(xer, &prev, "Rev 2 from Rev 1.").expect("stable_ids");
        let doc = parse_xer(&out).expect("reparse");
        let tasks = doc.table("TASK").unwrap();
        assert_eq!(tasks.get(0, "task_id"), Some("4001"));
        assert_eq!(tasks.get(1, "task_id"), Some("4003"));
        assert_eq!(tasks.get(2, "task_id"), Some("4004"));
        assert_eq!(doc.table("WBSMEMO").unwrap().get(0, "wbs_memo"), Some("Rev 2 from Rev 1."));

        let p6 = xer_to_p6xml(&out).expect("xer_to_p6xml");
        assert_eq!(p6.cross_dates, vec!["A30"]);
        assert!(p6.text.contains("APIBusinessObjects"));
    }

    #[test]
    fn malformed_inputs_return_err_without_panic() {
        assert!(stable_ids("", &[], "note").is_err());
        assert!(stable_ids("ERMHDR\t20.12\r\n%E\r\n", &[], "note").is_err());
        assert!(xer_to_p6xml("").is_err());
        let empty_plan = XerPlan {
            kind: "day".to_string(),
            by_day: true,
            data_date: 0,
            finish: None,
            rows: std::collections::BTreeMap::new(),
            lags: std::collections::BTreeMap::new(),
        };
        let rt = round_trip_check_plan(&json!({}), "not-xer", &empty_plan);
        assert_eq!(rt.state, "unreadable");
    }
}
