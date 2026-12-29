//! Primavera P6 XER / P6 XML / MSPDI version export helpers, revision provenance,
//! stable task-ID preservation, and round-trip verification (`app/src/io/xerExport.ts`).

use std::collections::{BTreeSet, HashMap, HashSet};
use std::fmt;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::p6_task_fields::{dur_xml, pct_xml};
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
    format!("{}_{}_{}{}", slug(code), slug(label), slug(data_date), ext)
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
            .map(|d| {
                format!(
                    "{} {} \u{2192} {} d",
                    d.id,
                    fmt_num(d.before),
                    fmt_num(d.after)
                )
            })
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
        root_row.get(id_idx).cloned().unwrap_or_default()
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

fn xml_esc(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            _ => out.push(ch),
        }
    }
    out
}

fn xml_tag(name: &str, v: &str) -> String {
    if v.is_empty() {
        String::new()
    } else {
        format!("<{name}>{}</{name}>", xml_esc(v))
    }
}

fn xml_tag_bool(name: &str, v: bool) -> String {
    format!("<{name}>{v}</{name}>")
}

fn xml_date(v: &str) -> String {
    let b = v.as_bytes();
    if b.len() >= 16
        && b[4] == b'-'
        && b[7] == b'-'
        && (b[10] == b' ' || b[10] == b'T')
        && b[13] == b':'
        && b[0..4].iter().all(u8::is_ascii_digit)
        && b[5..7].iter().all(u8::is_ascii_digit)
        && b[8..10].iter().all(u8::is_ascii_digit)
        && b[11..13].iter().all(u8::is_ascii_digit)
        && b[14..16].iter().all(u8::is_ascii_digit)
    {
        format!("{}T{}:00", &v[0..10], &v[11..16])
    } else {
        String::new()
    }
}

fn row_val<'a>(tbl: Option<&'a XerTable>, row: &'a [String], col: &str) -> &'a str {
    tbl.and_then(|t| t.field_index(col))
        .and_then(|i| row.get(i))
        .map(String::as_str)
        .unwrap_or("")
}

fn parse_hm_pair(seg: &str) -> Vec<(String, String)> {
    let mut out = Vec::new();
    let bytes = seg.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'('
            && let Some(close_rel) = seg[i + 1..].find(')')
        {
            let inner = &seg[i + 1..i + 1 + close_rel];
            let parts: Vec<&str> = inner.split('|').collect();
            if parts.len() == 4 {
                let norm = |hm: &str| -> Option<String> {
                    let (h, m) = hm.split_once(':')?;
                    if (h.len() == 1 || h.len() == 2)
                        && m.len() == 2
                        && h.bytes().all(|c| c.is_ascii_digit())
                        && m.bytes().all(|c| c.is_ascii_digit())
                    {
                        Some(format!("{:02}:{m}", h.parse::<u32>().ok()?))
                    } else {
                        None
                    }
                };
                if parts[0] == "s" && parts[2] == "f" {
                    if let (Some(s), Some(f)) = (norm(parts[1]), norm(parts[3])) {
                        out.push((s, f));
                        i = i + 1 + close_rel + 1;
                        continue;
                    }
                } else if parts[0] == "f"
                    && parts[2] == "s"
                    && let (Some(f), Some(s)) = (norm(parts[1]), norm(parts[3]))
                {
                    out.push((s, f));
                    i = i + 1 + close_rel + 1;
                    continue;
                }
            }
        }
        i += 1;
    }
    out
}

fn end_out(f: &str) -> String {
    if let Some((hs, ms)) = f.split_once(':')
        && let (Ok(h), Ok(m)) = (hs.parse::<u32>(), ms.parse::<u32>())
    {
        if m != 0 {
            return f.to_string();
        }
        return format!("{:02}:59", (h + 23) % 24);
    }
    f.to_string()
}

fn work_times_xml(shifts: &[(String, String)]) -> String {
    let mut out = String::new();
    for (s, f) in shifts {
        out.push_str(&format!(
            "<WorkTime><Start>{s}:00</Start><Finish>{}:00</Finish></WorkTime>",
            end_out(f)
        ));
    }
    out
}

fn excel_serial_to_iso(serial: i64) -> String {
    // Days since 1899-12-30 -> civil date (Howard Hinnant algorithm)
    let z = serial - 25569 + 719468; // 25569 = 1970-01-01
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = (z - era * 146097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let yr = y + i64::from(m <= 2);
    format!("{yr:04}-{m:02}-{d:02}")
}

fn calendar_xml(tbl: &XerTable, row: &[String]) -> String {
    const DAY_NAMES: [&str; 7] = [
        "Sunday",
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
    ];
    let s = row_val(Some(tbl), row, "clndr_data");
    let dow = s.find("DaysOfWeek");
    let exc = s.find("Exceptions");
    let block = match (dow, exc) {
        (Some(d), Some(e)) if e > d => &s[d..e],
        (Some(d), _) => &s[d..],
        _ => "",
    };
    let at: [Option<usize>; 7] = std::array::from_fn(|idx| {
        let marker = format!("(0||{}()(", idx + 1);
        block.find(&marker)
    });
    let mut days = String::new();
    for idx in 0..7 {
        let shifts = if let Some(start) = at[idx] {
            let next = at
                .iter()
                .filter_map(|&p| p.filter(|&x| x > start))
                .min()
                .unwrap_or(block.len());
            parse_hm_pair(&block[start..next])
        } else {
            Vec::new()
        };
        days.push_str(&format!(
            "<StandardWorkHours><DayOfWeek>{}</DayOfWeek>{}</StandardWorkHours>",
            DAY_NAMES[idx],
            work_times_xml(&shifts)
        ));
    }

    let body = exc.map(|e| &s[e..]).unwrap_or("");
    let mut hits: Vec<(usize, usize, i64)> = Vec::new();
    let mut pos = 0;
    while let Some(rel) = body[pos..].find("(d|") {
        let start = pos + rel;
        let num_start = start + 3;
        if let Some(close_rel) = body[num_start..].find(')') {
            let num_str = &body[num_start..num_start + close_rel];
            if !num_str.is_empty()
                && num_str.bytes().all(|c| c.is_ascii_digit())
                && let Ok(ser) = num_str.parse::<i64>()
            {
                hits.push((start, num_start + close_rel + 1, ser));
            }
            pos = num_start + close_rel + 1;
        } else {
            break;
        }
    }
    let mut holidays = String::new();
    for (i, &(_, end, ser)) in hits.iter().enumerate() {
        let seg_end = if i + 1 < hits.len() {
            hits[i + 1].0
        } else {
            body.len()
        };
        let date = excel_serial_to_iso(ser);
        holidays.push_str(&format!(
            "<HolidayException><Date>{date}T00:00:00</Date>{}</HolidayException>",
            work_times_xml(&parse_hm_pair(&body[end..seg_end]))
        ));
    }

    let cal_type = match row_val(Some(tbl), row, "clndr_type") {
        "CA_Rsrc" => "Resource",
        "CA_Project" => "Project",
        _ => "Global",
    };
    let is_default = if row_val(Some(tbl), row, "default_flag") == "Y" {
        "1"
    } else {
        "0"
    };
    format!(
        "<Calendar>{}{}{}{}{}<StandardWorkWeek>{days}</StandardWorkWeek><HolidayExceptions>{holidays}</HolidayExceptions></Calendar>",
        xml_tag("ObjectId", row_val(Some(tbl), row, "clndr_id")),
        xml_tag("Name", row_val(Some(tbl), row, "clndr_name")),
        xml_tag("Type", cal_type),
        xml_tag("IsDefault", is_default),
        xml_tag("HoursPerDay", row_val(Some(tbl), row, "day_hr_cnt")),
    )
}

fn x_type(code: &str) -> &'static str {
    match code {
        "TT_Task" => "Task Dependent",
        "TT_Rsrc" => "Resource Dependent",
        "TT_LOE" => "Level of Effort",
        "TT_Mile" => "Start Milestone",
        "TT_FinMile" => "Finish Milestone",
        "TT_WBS" => "WBS Summary",
        _ => "Task Dependent",
    }
}

fn x_status(code: &str) -> &'static str {
    match code {
        "TK_NotStart" => "Not Started",
        "TK_Active" => "In Progress",
        "TK_Complete" => "Completed",
        _ => "Not Started",
    }
}

fn x_rel(code: &str) -> &'static str {
    match code {
        "PR_FS" => "Finish to Start",
        "PR_SS" => "Start to Start",
        "PR_FF" => "Finish to Finish",
        "PR_SF" => "Start to Finish",
        _ => "Finish to Start",
    }
}

fn x_cstr(code: &str) -> Option<&'static str> {
    match code {
        "CS_MSO" => Some("Start On"),
        "CS_MSOA" => Some("Start On or After"),
        "CS_MSOB" => Some("Start On or Before"),
        "CS_MEO" => Some("Finish On"),
        "CS_MEOA" => Some("Finish On or After"),
        "CS_MEOB" => Some("Finish On or Before"),
        "CS_ALAP" => Some("As Late As Possible"),
        "CS_MANDSTART" => Some("Mandatory Start"),
        "CS_MANDFIN" => Some("Mandatory Finish"),
        _ => None,
    }
}

fn x_lagcal(code: &str) -> &'static str {
    match code {
        "rcal_Predecessor" => "Predecessor",
        "rcal_Successor" => "Successor",
        "rcal_24hr" => "24 Hour",
        "rcal_Project" => "Project Default",
        _ => "",
    }
}

fn x_float(code: &str) -> &'static str {
    match code {
        "FT_FF" => "Finish Float = Late Finish - Early Finish",
        "FT_SF" => "Start Float = Late Start - Early Start",
        "FT_Smallest" => "Smallest of Start Float and Finish Float",
        _ => "",
    }
}

fn options_xml(tbl: &XerTable, row: &[String]) -> String {
    let yes = |col: &str| row_val(Some(tbl), row, col) == "Y";
    let po = yes("sched_progress_override");
    format!(
        "<ScheduleOptions>{}{}{}{}{}{}{}{}{}</ScheduleOptions>",
        xml_tag(
            "OutOfSequenceScheduleType",
            if po {
                "Progress Override"
            } else {
                "Retained Logic"
            }
        ),
        xml_tag_bool("UseProgressOverride", po),
        xml_tag(
            "RelationshipLagCalendar",
            x_lagcal(row_val(
                Some(tbl),
                row,
                "sched_calendar_on_relationship_lag"
            ))
        ),
        xml_tag(
            "ComputeTotalFloatType",
            x_float(row_val(Some(tbl), row, "sched_float_type"))
        ),
        xml_tag_bool(
            "MakeOpenEndedActivitiesCritical",
            yes("sched_open_critical_flag")
        ),
        xml_tag_bool(
            "CalculateFloatBasedOnFinishDate",
            yes("sched_use_project_end_date_for_float")
        ),
        xml_tag_bool(
            "MultipleFloatPathsEnabled",
            yes("enable_multiple_longest_path_calc")
        ),
        xml_tag_bool(
            "IncludeExternalLinks",
            row_val(Some(tbl), row, "sched_outer_depend_type") == "SD_Both"
        ),
        xml_tag_bool("UseExpectedFinishDates", yes("sched_use_expect_end_flag")),
    )
}

fn activity_xml(tbl: &XerTable, row: &[String], root_wbs_id: Option<&str>) -> String {
    let g = |col: &str| row_val(Some(tbl), row, col);
    let wbs_id = g("wbs_id");
    let wbs_tag = if root_wbs_id.is_some() && root_wbs_id == Some(wbs_id) {
        String::new()
    } else {
        xml_tag("WBSObjectId", wbs_id)
    };
    let cstr1 = if let Some(lbl) = x_cstr(g("cstr_type")) {
        format!(
            "{}{}",
            xml_tag("PrimaryConstraintType", lbl),
            xml_tag("PrimaryConstraintDate", &xml_date(g("cstr_date")))
        )
    } else {
        String::new()
    };
    let cstr2 = if let Some(lbl) = x_cstr(g("cstr_type2")) {
        format!(
            "{}{}",
            xml_tag("SecondaryConstraintType", lbl),
            xml_tag("SecondaryConstraintDate", &xml_date(g("cstr_date2")))
        )
    } else {
        String::new()
    };
    format!(
        "<Activity>{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}</Activity>",
        xml_tag("ObjectId", g("task_id")),
        xml_tag("Id", g("task_code")),
        xml_tag("Name", g("task_name")),
        xml_tag("Type", x_type(g("task_type"))),
        xml_tag("Status", x_status(g("status_code"))),
        xml_tag("CalendarObjectId", g("clndr_id")),
        wbs_tag,
        xml_tag("PlannedDuration", g("target_drtn_hr_cnt")),
        xml_tag("RemainingDuration", g("remain_drtn_hr_cnt")),
        xml_tag("PhysicalPercentComplete", g("phys_complete_pct")),
        xml_tag("ActualStartDate", &xml_date(g("act_start_date"))),
        xml_tag("ActualFinishDate", &xml_date(g("act_end_date"))),
        xml_tag("PlannedStartDate", &xml_date(g("target_start_date"))),
        xml_tag("PlannedFinishDate", &xml_date(g("target_end_date"))),
        xml_tag("EarlyStartDate", &xml_date(g("early_start_date"))),
        xml_tag("EarlyFinishDate", &xml_date(g("early_end_date"))),
        xml_tag("RemainingEarlyStartDate", &xml_date(g("restart_date"))),
        xml_tag("RemainingEarlyFinishDate", &xml_date(g("reend_date"))),
        xml_tag("LateStartDate", &xml_date(g("late_start_date"))),
        xml_tag("LateFinishDate", &xml_date(g("late_end_date"))),
        xml_tag("TotalFloat", g("total_float_hr_cnt")),
        xml_tag("ExpectedFinishDate", &xml_date(g("expect_end_date"))),
        xml_tag("DurationType", dur_xml(g("duration_type"))),
        xml_tag("PercentCompleteType", pct_xml(g("complete_pct_type"))),
        xml_tag("SuspendDate", &xml_date(g("suspend_date"))),
        xml_tag("ResumeDate", &xml_date(g("resume_date"))),
        cstr1,
        cstr2,
        xml_tag(
            "ExternalEarlyStartDate",
            &xml_date(g("external_early_start_date"))
        ),
        xml_tag(
            "ExternalLateFinishDate",
            &xml_date(g("external_late_end_date"))
        ),
    )
}

/// Canonical P6 XML (`APIBusinessObjects`) writer matching `app/src/io/p6xmlWrite.ts::writeP6XML`.
pub fn write_p6xml(doc: &XerDocument) -> String {
    let raw_ver = doc.header.split('\t').nth(1).unwrap_or("").trim();
    let stripped_ver = raw_ver
        .strip_prefix("P6 XML")
        .map(str::trim_start)
        .unwrap_or(raw_ver);
    let ver = if stripped_ver.is_empty() {
        "19.12"
    } else {
        stripped_ver
    };

    let mut out: Vec<String> = vec![
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>".to_string(),
        format!(
            "<APIBusinessObjects xmlns=\"http://xmlns.oracle.com/Primavera/P6/V{ver}/API/BusinessObjects\" version=\"{ver}\">"
        ),
    ];

    let mut rate_by_rsrc: HashMap<&str, &str> = HashMap::new();
    if let Some(rr_tbl) = doc.table("RSRCRATE") {
        for r in &rr_tbl.rows {
            let rid = row_val(Some(rr_tbl), r, "rsrc_id");
            let cpq = row_val(Some(rr_tbl), r, "cost_per_qty");
            if !rid.is_empty()
                && cpq.parse::<f64>().is_ok_and(|n| n > 0.0)
                && !rate_by_rsrc.contains_key(rid)
            {
                rate_by_rsrc.insert(rid, cpq);
            }
        }
    }

    if let Some(cal_tbl) = doc.table("CALENDAR") {
        for r in &cal_tbl.rows {
            out.push(calendar_xml(cal_tbl, r));
        }
    }

    if let Some(rsrc_tbl) = doc.table("RSRC") {
        for r in &rsrc_tbl.rows {
            let rid = row_val(Some(rsrc_tbl), r, "rsrc_id");
            let rtype = match row_val(Some(rsrc_tbl), r, "rsrc_type") {
                "RT_Equip" => "Nonlabor",
                "RT_Mat" => "Material",
                _ => "Labor",
            };
            let rate = rate_by_rsrc.get(rid).copied().unwrap_or("");
            out.push(format!(
                "<Resource>{}{}{}{}{}{}{}</Resource>",
                xml_tag("ObjectId", rid),
                xml_tag("Id", row_val(Some(rsrc_tbl), r, "rsrc_short_name")),
                xml_tag("Name", row_val(Some(rsrc_tbl), r, "rsrc_name")),
                xml_tag("ResourceType", rtype),
                xml_tag("CalendarObjectId", row_val(Some(rsrc_tbl), r, "clndr_id")),
                xml_tag(
                    "DefaultUnitsPerTime",
                    row_val(Some(rsrc_tbl), r, "def_qty_per_hr")
                ),
                xml_tag("DefaultPricePerUnit", rate),
            ));
        }
    }

    if let Some(ct_tbl) = doc.table("ACTVTYPE") {
        for r in &ct_tbl.rows {
            let len = row_val(Some(ct_tbl), r, "actv_short_len");
            out.push(format!(
                "<ActivityCodeType>{}{}{}</ActivityCodeType>",
                xml_tag("ObjectId", row_val(Some(ct_tbl), r, "actv_code_type_id")),
                xml_tag("Name", row_val(Some(ct_tbl), r, "actv_code_type")),
                xml_tag("Length", if len.is_empty() { "20" } else { len }),
            ));
        }
    }

    if let Some(cv_tbl) = doc.table("ACTVCODE") {
        for r in &cv_tbl.rows {
            let sn = row_val(Some(cv_tbl), r, "short_name");
            let nm = row_val(Some(cv_tbl), r, "actv_code_name");
            out.push(format!(
                "<ActivityCode>{}{}{}{}</ActivityCode>",
                xml_tag("ObjectId", row_val(Some(cv_tbl), r, "actv_code_id")),
                xml_tag(
                    "CodeTypeObjectId",
                    row_val(Some(cv_tbl), r, "actv_code_type_id")
                ),
                xml_tag("CodeValue", if sn.is_empty() { nm } else { sn }),
                xml_tag("Description", if nm.is_empty() { sn } else { nm }),
            ));
        }
    }

    if let Some(ut_tbl) = doc.table("UDFTYPE") {
        for r in &ut_tbl.rows {
            let lbl = row_val(Some(ut_tbl), r, "udf_type_label");
            let nm = row_val(Some(ut_tbl), r, "udf_type_name");
            let dt = row_val(Some(ut_tbl), r, "logical_data_type");
            out.push(format!(
                "<UDFType>{}{}{}{}</UDFType>",
                xml_tag("ObjectId", row_val(Some(ut_tbl), r, "udf_type_id")),
                xml_tag("SubjectArea", "Activity"),
                xml_tag("Title", if lbl.is_empty() { nm } else { lbl }),
                xml_tag("DataType", if dt.is_empty() { "Text" } else { dt }),
            ));
        }
    }

    let mut topic_by_id: HashMap<&str, &str> = HashMap::new();
    if let Some(mt_tbl) = doc.table("MEMOTYPE") {
        for r in &mt_tbl.rows {
            let tid = row_val(Some(mt_tbl), r, "memo_type_id");
            let tname = row_val(Some(mt_tbl), r, "memo_type");
            let eff = if tname.is_empty() { "Note" } else { tname };
            if !tid.is_empty() {
                topic_by_id.insert(tid, eff);
            }
            out.push(format!(
                "<NotebookTopic>{}{}</NotebookTopic>",
                xml_tag("ObjectId", tid),
                xml_tag("Name", eff),
            ));
        }
    }

    let so_tbl = doc.table("SCHEDOPTIONS");
    let mut so_by_pid: HashMap<&str, &[String]> = HashMap::new();
    if let Some(tbl) = so_tbl {
        for r in &tbl.rows {
            so_by_pid.insert(row_val(Some(tbl), r, "proj_id"), r.as_slice());
        }
    }

    let wbs_tbl = doc.table("PROJWBS");
    let task_tbl = doc.table("TASK");
    let pred_tbl = doc.table("TASKPRED");
    let tr_tbl = doc.table("TASKRSRC");
    let ta_tbl = doc.table("TASKACTV");
    let uv_tbl = doc.table("UDFVALUE");
    let tm_tbl = doc.table("TASKMEMO");

    if let Some(proj_tbl) = doc.table("PROJECT") {
        for p in &proj_tbl.rows {
            let pid = row_val(Some(proj_tbl), p, "proj_id");
            let short = row_val(Some(proj_tbl), p, "proj_short_name");
            let wbs_rows: Vec<&[String]> = wbs_tbl
                .map(|t| {
                    t.rows
                        .iter()
                        .filter(|w| row_val(Some(t), w, "proj_id") == pid)
                        .map(Vec::as_slice)
                        .collect()
                })
                .unwrap_or_default();
            let root = wbs_rows
                .iter()
                .copied()
                .find(|w| row_val(wbs_tbl, w, "proj_node_flag") == "Y");
            let root_id = root.map(|w| row_val(wbs_tbl, w, "wbs_id"));
            let root_name = root
                .map(|w| row_val(wbs_tbl, w, "wbs_name"))
                .filter(|s| !s.is_empty())
                .unwrap_or(short);

            let tasks: Vec<&[String]> = task_tbl
                .map(|t| {
                    t.rows
                        .iter()
                        .filter(|a| row_val(Some(t), a, "proj_id") == pid)
                        .map(Vec::as_slice)
                        .collect()
                })
                .unwrap_or_default();
            let mine: HashSet<&str> = tasks
                .iter()
                .map(|a| row_val(task_tbl, a, "task_id"))
                .collect();

            let mut line = String::new();
            line.push_str("<Project>");
            line.push_str(&xml_tag("ObjectId", pid));
            line.push_str(&xml_tag("Id", short));
            line.push_str(&xml_tag("Name", root_name));
            line.push_str(&xml_tag(
                "ActivityDefaultCalendarObjectId",
                row_val(Some(proj_tbl), p, "clndr_id"),
            ));
            line.push_str(&xml_tag(
                "PlannedStartDate",
                &xml_date(row_val(Some(proj_tbl), p, "plan_start_date")),
            ));
            line.push_str(&xml_tag(
                "MustFinishByDate",
                &xml_date(row_val(Some(proj_tbl), p, "plan_end_date")),
            ));
            line.push_str(&xml_tag(
                "DataDate",
                &xml_date(row_val(Some(proj_tbl), p, "last_recalc_date")),
            ));
            line.push_str(&xml_tag(
                "ScheduledFinishDate",
                &xml_date(row_val(Some(proj_tbl), p, "scd_end_date")),
            ));
            line.push_str(&xml_tag(
                "CriticalActivityPathType",
                if row_val(Some(proj_tbl), p, "critical_path_type") == "CT_DrivPath" {
                    "Longest Path"
                } else {
                    "Total Float"
                },
            ));
            line.push_str(&xml_tag(
                "CriticalActivityFloatThreshold",
                row_val(Some(proj_tbl), p, "critical_drtn_hr_cnt"),
            ));

            if let (Some(tbl), Some(srow)) = (so_tbl, so_by_pid.get(pid)) {
                line.push_str(&options_xml(tbl, srow));
            }

            for w in &wbs_rows {
                if row_val(wbs_tbl, w, "proj_node_flag") == "Y" {
                    continue;
                }
                let parent = row_val(wbs_tbl, w, "parent_wbs_id");
                let parent_tag = if !parent.is_empty() && root_id.is_none_or(|rid| parent != rid) {
                    xml_tag("ParentObjectId", parent)
                } else {
                    String::new()
                };
                line.push_str(&format!(
                    "<WBS>{}{}{}{}{}</WBS>",
                    xml_tag("ObjectId", row_val(wbs_tbl, w, "wbs_id")),
                    xml_tag("Code", row_val(wbs_tbl, w, "wbs_short_name")),
                    xml_tag("Name", row_val(wbs_tbl, w, "wbs_name")),
                    parent_tag,
                    xml_tag("SequenceNumber", row_val(wbs_tbl, w, "seq_num")),
                ));
            }

            if let Some(tbl) = task_tbl {
                for a in &tasks {
                    line.push_str(&activity_xml(tbl, a, root_id));
                }
            }

            if let Some(tbl) = pred_tbl {
                for r in &tbl.rows {
                    let tid = row_val(Some(tbl), r, "task_id");
                    if !mine.contains(tid) {
                        continue;
                    }
                    let lag = row_val(Some(tbl), r, "lag_hr_cnt");
                    line.push_str(&format!(
                        "<Relationship>{}{}{}{}{}{}{}</Relationship>",
                        xml_tag("ObjectId", row_val(Some(tbl), r, "task_pred_id")),
                        xml_tag(
                            "PredecessorActivityObjectId",
                            row_val(Some(tbl), r, "pred_task_id")
                        ),
                        xml_tag("SuccessorActivityObjectId", tid),
                        xml_tag(
                            "PredecessorProjectObjectId",
                            row_val(Some(tbl), r, "pred_proj_id")
                        ),
                        xml_tag("SuccessorProjectObjectId", row_val(Some(tbl), r, "proj_id")),
                        xml_tag("Type", x_rel(row_val(Some(tbl), r, "pred_type"))),
                        xml_tag("Lag", if lag.is_empty() { "0" } else { lag }),
                    ));
                }
            }

            if let Some(tbl) = tr_tbl {
                for x in &tbl.rows {
                    let tid = row_val(Some(tbl), x, "task_id");
                    if !mine.contains(tid) {
                        continue;
                    }
                    line.push_str(&format!(
                        "<ResourceAssignment>{}{}{}{}{}{}{}{}{}{}</ResourceAssignment>",
                        xml_tag("ObjectId", row_val(Some(tbl), x, "taskrsrc_id")),
                        xml_tag("ActivityObjectId", tid),
                        xml_tag("ResourceObjectId", row_val(Some(tbl), x, "rsrc_id")),
                        xml_tag("PlannedUnits", row_val(Some(tbl), x, "target_qty")),
                        xml_tag(
                            "PlannedUnitsPerTime",
                            row_val(Some(tbl), x, "target_qty_per_hr")
                        ),
                        xml_tag("ActualUnits", row_val(Some(tbl), x, "act_reg_qty")),
                        xml_tag("RemainingUnits", row_val(Some(tbl), x, "remain_qty")),
                        xml_tag("PlannedCost", row_val(Some(tbl), x, "target_cost")),
                        xml_tag("ActualCost", row_val(Some(tbl), x, "act_reg_cost")),
                        xml_tag("RemainingCost", row_val(Some(tbl), x, "remain_cost")),
                    ));
                }
            }

            if let Some(tbl) = ta_tbl {
                for a in &tbl.rows {
                    let tid = row_val(Some(tbl), a, "task_id");
                    if !mine.contains(tid) {
                        continue;
                    }
                    line.push_str(&format!(
                        "<ActivityCodeAssignment>{}{}{}{}</ActivityCodeAssignment>",
                        xml_tag("ActivityObjectId", tid),
                        xml_tag(
                            "ActivityCodeTypeObjectId",
                            row_val(Some(tbl), a, "actv_code_type_id")
                        ),
                        xml_tag(
                            "ActivityCodeObjectId",
                            row_val(Some(tbl), a, "actv_code_id")
                        ),
                        xml_tag("ProjectObjectId", pid),
                    ));
                }
            }

            if let Some(tbl) = uv_tbl {
                for v in &tbl.rows {
                    let fk = row_val(Some(tbl), v, "fk_id");
                    if !mine.contains(fk) {
                        continue;
                    }
                    line.push_str(&format!(
                        "<UDFValue>{}{}{}{}{}</UDFValue>",
                        xml_tag("UDFTypeObjectId", row_val(Some(tbl), v, "udf_type_id")),
                        xml_tag("ForeignObjectId", fk),
                        xml_tag("Text", row_val(Some(tbl), v, "udf_text")),
                        xml_tag("Double", row_val(Some(tbl), v, "udf_number")),
                        xml_tag("StartDate", &xml_date(row_val(Some(tbl), v, "udf_date"))),
                    ));
                }
            }

            if let Some(tbl) = tm_tbl {
                for m in &tbl.rows {
                    let tid = row_val(Some(tbl), m, "task_id");
                    if !mine.contains(tid) {
                        continue;
                    }
                    let mtid = row_val(Some(tbl), m, "memo_type_id");
                    let tname = topic_by_id.get(mtid).copied().unwrap_or("");
                    line.push_str(&format!(
                        "<ActivityNote>{}{}{}{}{}</ActivityNote>",
                        xml_tag("ObjectId", row_val(Some(tbl), m, "memo_id")),
                        xml_tag("ActivityObjectId", tid),
                        xml_tag("NotebookTopicObjectId", mtid),
                        xml_tag("NotebookTopicName", tname),
                        xml_tag("Note", row_val(Some(tbl), m, "task_memo")),
                    ));
                }
            }

            line.push_str("</Project>");
            out.push(line);
        }
    }

    out.push("</APIBusinessObjects>".to_string());
    out.join("\n")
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

    let text = write_p6xml(&doc);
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
        "status" => a.status.clone().unwrap_or_else(|| "NotStart".to_string()),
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
        assert_eq!(
            doc.table("WBSMEMO").unwrap().get(0, "wbs_memo"),
            Some("Rev 2 from Rev 1.")
        );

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

    #[test]
    fn parse_hm_pair_handles_nested_calendar_parens() {
        let seg = "(0||2()((0||0(s|08:00|f|16:00)())))";
        assert_eq!(
            parse_hm_pair(seg),
            vec![("08:00".to_string(), "16:00".to_string())]
        );
    }
}
