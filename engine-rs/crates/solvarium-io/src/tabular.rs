//! Fast CSV/tabular activity-list & universal XLSX table normalizer matching
//! `app/src/io/activityList.js` and `app/src/io/xlsxUniversal.js`.

use std::collections::{BTreeMap, HashMap, HashSet};

use serde::{Deserialize, Serialize};
use solvarium_core::Calendar;
use solvarium_cpm::{Activity as CpmActivity, Link as CpmLink, LinkType, Project as CpmProject};

use crate::date::{
    add_civil_days, civil_diff, days_from_civil, days_to_iso, is_valid_iso, parse_iso_days,
    weekday_mon0,
};

const ID_HEADERS: &[&str] = &[
    "id",
    "activity id",
    "act id",
    "activity no",
    "activity number",
    "task id",
    "task no",
    "activity code",
    "task code",
    "code",
    "ref",
    "reference",
    "no",
    "item no",
];
const NAME_HEADERS: &[&str] = &[
    "name",
    "activity name",
    "task name",
    "description",
    "activity description",
    "task description",
    "task",
    "title",
    "activity title",
    "scope",
];
const DUR_HEADERS: &[&str] = &[
    "duration",
    "dur",
    "original duration",
    "orig dur",
    "od",
    "planned duration",
    "working days",
    "days",
    "wd",
    "weeks",
    "hours",
];
const PRED_HEADERS: &[&str] = &[
    "predecessors",
    "predecessor",
    "preds",
    "pred",
    "depends on",
    "dependencies",
    "dependency",
    "logic",
    "predecessor id",
    "predecessor ids",
    "pred id",
    "pred ids",
];
const WBS_HEADERS: &[&str] = &["wbs", "wbs code", "wbs name", "wbs path", "phase"];
const START_HEADERS: &[&str] = &[
    "start",
    "start date",
    "planned start",
    "early start",
    "target start",
    "begin",
    "snet",
    "not before",
    "start no earlier than",
];
const CAL_HEADERS: &[&str] = &[
    "calendar",
    "cal",
    "calendar name",
    "calendar id",
    "work week",
];

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityListOpts {
    #[serde(default)]
    pub start: Option<String>,
    #[serde(default)]
    pub today: Option<String>,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub sheet_name: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HeaderCols {
    pub id: i32,
    pub name: i32,
    pub dur: i32,
    pub preds: i32,
    pub wbs: i32,
    pub start: i32,
    pub cal: i32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HeaderMapping {
    pub cols: HeaderCols,
    pub unit: String,
    pub header_row: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RefusedRow {
    pub row: usize,
    pub id: String,
    pub reason: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DroppedLink {
    pub row: usize,
    pub id: String,
    pub link: String,
    pub reason: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TabularPred {
    pub id: String,
    #[serde(rename = "type")]
    pub link_type: String,
    pub lag: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TabularCstr {
    #[serde(rename = "type")]
    pub ctype: String,
    pub day: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TabularActivity {
    pub id: String,
    pub name: String,
    pub dur: i64,
    pub preds: Vec<TabularPred>,
    pub cal: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub wbs: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cstr: Option<TabularCstr>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ColumnMapItem {
    pub field: String,
    pub header: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListSummary {
    pub header_row: usize,
    pub mapping: Vec<ColumnMapItem>,
    pub unit: String,
    pub rows: usize,
    pub activities: usize,
    pub links: usize,
    pub refused: Vec<RefusedRow>,
    pub dropped_links: Vec<DroppedLink>,
    pub start: String,
    pub start_from: String,
    pub makespan: Option<i64>,
    pub finish: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityListResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub code: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub day0: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub horizon: Option<usize>,
    #[serde(default)]
    pub activities: Vec<TabularActivity>,
    #[serde(default)]
    pub warnings: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub list: Option<ListSummary>,
}

/// Fast RFC-4180 CSV parser supporting quoted fields, escaped quotes, `\r\n` and `\n`.
pub fn parse_csv_rows(text: &str) -> Vec<Vec<String>> {
    let s = text.strip_prefix('\u{FEFF}').unwrap_or(text);
    let b = s.as_bytes();
    let len = b.len();
    let mut rows: Vec<Vec<String>> = Vec::new();
    let mut row: Vec<String> = Vec::new();
    let mut i = 0;

    while i < len {
        let mut cell = String::new();
        if b[i] == b'"' {
            i += 1;
            let mut seg_start = i;
            while i < len {
                if b[i] == b'"' {
                    cell.push_str(&s[seg_start..i]);
                    if i + 1 < len && b[i + 1] == b'"' {
                        cell.push('"');
                        i += 2;
                        seg_start = i;
                    } else {
                        i += 1;
                        break;
                    }
                } else {
                    i += 1;
                }
            }
            while i < len && b[i] != b',' && b[i] != b'\n' && b[i] != b'\r' {
                i += 1;
            }
        } else {
            let start = i;
            while i < len && b[i] != b',' && b[i] != b'\n' && b[i] != b'\r' {
                i += 1;
            }
            cell.push_str(&s[start..i]);
        }
        row.push(cell);

        if i < len && b[i] == b',' {
            i += 1;
            if i == len {
                row.push(String::new());
                rows.push(std::mem::take(&mut row));
            }
        } else {
            if i < len && b[i] == b'\r' {
                i += 1;
            }
            if i < len && b[i] == b'\n' {
                i += 1;
            }
            rows.push(std::mem::take(&mut row));
        }
    }
    if !row.is_empty() {
        rows.push(row);
    }
    rows
}

fn norm_header(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut prev_space = true;
    for ch in s.chars() {
        if ch.is_ascii_alphanumeric() || ch == '/' {
            out.push(ch.to_ascii_lowercase());
            prev_space = false;
        } else if !prev_space {
            out.push(' ');
            prev_space = true;
        }
    }
    if out.ends_with(' ') {
        out.pop();
    }
    out
}

fn unit_of(w: &str) -> &'static str {
    match w {
        "w" | "wk" | "wks" | "week" | "weeks" => "w",
        "h" | "hr" | "hrs" | "hour" | "hours" => "h",
        _ => "d",
    }
}

fn split_trailing_unit(c: &str) -> (&str, Option<&'static str>) {
    if let Some((base, suffix)) = c.rsplit_once(' ') {
        let is_unit = matches!(
            suffix,
            "day"
                | "days"
                | "d"
                | "wd"
                | "week"
                | "weeks"
                | "wk"
                | "wks"
                | "w"
                | "hour"
                | "hours"
                | "hr"
                | "hrs"
                | "h"
        );
        if is_unit {
            return (base, Some(unit_of(suffix)));
        }
    }
    (c, None)
}

/// Map a header row to column indices (matches `activityList.js:mapListHeader`).
pub fn map_list_header(row: &[String]) -> Option<HeaderMapping> {
    let h: Vec<String> = row.iter().map(|s| norm_header(s)).collect();
    let mut cols = HeaderCols {
        id: -1,
        name: -1,
        dur: -1,
        preds: -1,
        wbs: -1,
        start: -1,
        cal: -1,
    };
    let mut unit = "d".to_string();

    for (i, c) in h.iter().enumerate() {
        let idx = i as i32;
        if c.is_empty() {
            continue;
        }
        let (base, suf_unit) = split_trailing_unit(c);
        if cols.dur < 0
            && (DUR_HEADERS.contains(&c.as_str())
                || (suf_unit.is_some() && DUR_HEADERS.contains(&base)))
        {
            cols.dur = idx;
            unit = match suf_unit {
                Some(u) => u.to_string(),
                None if c == "weeks" => "w".to_string(),
                None if c == "hours" => "h".to_string(),
                None => "d".to_string(),
            };
            continue;
        }
        if ID_HEADERS.contains(&c.as_str()) {
            if cols.id < 0 {
                cols.id = idx;
            }
        } else if NAME_HEADERS.contains(&c.as_str()) {
            if cols.name < 0 {
                cols.name = idx;
            }
        } else if PRED_HEADERS.contains(&c.as_str()) {
            if cols.preds < 0 {
                cols.preds = idx;
            }
        } else if WBS_HEADERS.contains(&c.as_str()) {
            if cols.wbs < 0 {
                cols.wbs = idx;
            }
        } else if START_HEADERS.contains(&c.as_str()) {
            if cols.start < 0 {
                cols.start = idx;
            }
        } else if CAL_HEADERS.contains(&c.as_str()) && cols.cal < 0 {
            cols.cal = idx;
        }
    }

    if let Some(act_idx) = h.iter().position(|c| c == "activity") {
        let a = act_idx as i32;
        if cols.name >= 0 {
            if cols.id < 0 {
                cols.id = a;
            }
        } else if cols.name < 0 {
            cols.name = a;
        }
    }

    if cols.dur < 0
        || (cols.id < 0 && cols.name < 0)
        || !((cols.id >= 0 && cols.name >= 0) || cols.preds >= 0)
    {
        return None;
    }

    Some(HeaderMapping {
        cols,
        unit,
        header_row: 0,
    })
}

fn cal_of(raw: &str) -> (&'static str, Option<String>) {
    let c = norm_header(raw);
    if c.is_empty() {
        return ("wd5", None);
    }
    if c.contains("24/7")
        || c.contains("24 / 7")
        || has_word(&c, "7")
        || c.contains("seven")
        || c.contains("continuous")
        || c.contains("calendar day")
    {
        return ("all7", None);
    }
    if has_word(&c, "6") || c.contains("six") {
        return ("wd6", None);
    }
    if has_word(&c, "5")
        || c.contains("five")
        || c.contains("standard")
        || (c.contains("mon") && c.contains("fri"))
        || c.contains("weekday")
    {
        return ("wd5", None);
    }
    (
        "wd5",
        Some(format!(
            "calendar \"{}\" is not known: the 5-day week is used",
            raw.trim()
        )),
    )
}

fn has_word(hay: &str, word: &str) -> bool {
    hay.split_whitespace().any(|w| w == word)
}

fn parse_dur_cell(raw: &str, head_unit: &str, cal: &str) -> Result<i64, String> {
    let t = raw.trim();
    if t.is_empty() {
        return Err("has no duration".to_string());
    }
    let t_clean = t.strip_suffix('.').unwrap_or(t);
    let b = t_clean.as_bytes();
    let mut i = 0;
    if b.first() == Some(&b'-') {
        i += 1;
    }
    let num_start = i;
    while i < b.len() && b[i].is_ascii_digit() {
        i += 1;
    }
    if i == num_start {
        return Err(format!(
            "duration \"{t}\" is not a whole number of working days"
        ));
    }
    if i < b.len() && (b[i] == b'.' || b[i] == b',') {
        i += 1;
        let frac_start = i;
        while i < b.len() && b[i].is_ascii_digit() {
            i += 1;
        }
        if i == frac_start {
            return Err(format!(
                "duration \"{t}\" is not a whole number of working days"
            ));
        }
    }
    let num_str = t_clean[..i].replace(',', ".");
    let unit_str = t_clean[i..].trim().to_ascii_lowercase();
    let unit = if unit_str.is_empty() {
        head_unit
    } else if matches!(
        unit_str.as_str(),
        "day"
            | "days"
            | "d"
            | "wd"
            | "week"
            | "weeks"
            | "wk"
            | "wks"
            | "w"
            | "hour"
            | "hours"
            | "hr"
            | "hrs"
            | "h"
    ) {
        unit_of(&unit_str)
    } else {
        return Err(format!(
            "duration \"{t}\" is not a whole number of working days"
        ));
    };

    let n: f64 = num_str
        .parse()
        .map_err(|_| format!("duration \"{t}\" is not a whole number of working days"))?;
    let per_week = match cal {
        "wd6" => 6.0,
        "all7" => 7.0,
        _ => 5.0,
    };
    let d = match unit {
        "w" => n * per_week,
        "h" => n / 8.0,
        _ => n,
    };
    if !d.is_finite() || d < 0.0 || d.fract() != 0.0 {
        return Err(format!(
            "duration \"{t}\" is not a whole number of {}days",
            if unit == "h" { "8-hour " } else { "working " }
        ));
    }
    Ok(d as i64)
}

fn parse_date_cell(raw: &str) -> Option<String> {
    let t = raw.trim();
    if t.is_empty() {
        return None;
    }
    if is_valid_iso(t) {
        return Some(t.to_string());
    }
    if t.len() >= 10
        && let Some(prefix) = t.get(0..10)
        && is_valid_iso(prefix)
    {
        return Some(prefix.to_string());
    }
    // Try DD/MM/YYYY or DD-MM-YYYY
    let parts: Vec<&str> = t.split(['/', '-', '.']).collect();
    if parts.len() == 3
        && let (Ok(a), Ok(b), Ok(c)) = (
            parts[0].parse::<i32>(),
            parts[1].parse::<u32>(),
            parts[2].parse::<i32>(),
        )
    {
        let (y, m, d) = if a >= 1900 {
            (a, b, c as u32)
        } else {
            let yr = if c < 100 { c + 2000 } else { c };
            (yr, b, a as u32)
        };
        if (1900..=2200).contains(&y) && (1..=12).contains(&m) && (1..=31).contains(&d) {
            let days = days_from_civil(y, m, d);
            let iso = days_to_iso(days);
            if parse_iso_days(&iso) == Some(days) {
                return Some(iso);
            }
        }
    }
    None
}

fn strip_lag_unit(tok: &str) -> &str {
    let lower = tok.to_ascii_lowercase();
    for suf in ["days", "day", "wd", "d"] {
        if let Some(stem) = lower.strip_suffix(suf) {
            let trimmed = stem.trim_end();
            if trimmed.as_bytes().last().is_some_and(u8::is_ascii_digit) {
                // Verify there is a '+' or '-' before the digits
                let mut j = trimmed.len();
                while j > 0 && trimmed.as_bytes()[j - 1].is_ascii_digit() {
                    j -= 1;
                }
                while j > 0 && trimmed.as_bytes()[j - 1].is_ascii_whitespace() {
                    j -= 1;
                }
                if j > 0 && matches!(trimmed.as_bytes()[j - 1], b'+' | b'-') {
                    return &tok[..trimmed.len()];
                }
            }
        }
    }
    tok
}

fn parse_one_pred(
    raw: &str,
    self_id: &str,
    ids: &HashSet<String>,
    lower_ids: &HashMap<String, String>,
) -> Result<TabularPred, &'static str> {
    let tok = strip_lag_unit(raw.trim()).trim();
    if tok.is_empty() {
        return Err("empty");
    }
    // 1. Exact or case-insensitive full match
    if ids.contains(tok) {
        return if tok == self_id {
            Err("to itself")
        } else {
            Ok(TabularPred {
                id: tok.to_string(),
                link_type: "FS".to_string(),
                lag: 0,
            })
        };
    }
    if let Some(found) = lower_ids.get(&tok.to_ascii_lowercase()) {
        return if found == self_id {
            Err("to itself")
        } else {
            Ok(TabularPred {
                id: found.clone(),
                link_type: "FS".to_string(),
                lag: 0,
            })
        };
    }

    // 2. Parse optional trailing lag (+/- N) and optional type (FS|SS|FF|SF)
    let mut rest = tok;
    let mut lag: i64 = 0;
    let b = rest.as_bytes();
    let mut k = b.len();
    while k > 0 && b[k - 1].is_ascii_digit() {
        k -= 1;
    }
    if k < b.len() {
        let mut s = k;
        while s > 0 && b[s - 1].is_ascii_whitespace() {
            s -= 1;
        }
        if s > 0 && (b[s - 1] == b'+' || b[s - 1] == b'-') {
            let sign = if b[s - 1] == b'-' { -1 } else { 1 };
            if let Ok(n) = rest[k..].parse::<i64>() {
                lag = sign * n;
                rest = rest[..s - 1].trim_end();
            }
        }
    }
    let mut ltype = "FS";
    if rest.len() >= 2 {
        let tail = &rest[rest.len() - 2..];
        if tail.eq_ignore_ascii_case("FS")
            || tail.eq_ignore_ascii_case("SS")
            || tail.eq_ignore_ascii_case("FF")
            || tail.eq_ignore_ascii_case("SF")
        {
            let cand_base = rest[..rest.len() - 2].trim_end();
            if ids.contains(cand_base) || lower_ids.contains_key(&cand_base.to_ascii_lowercase()) {
                ltype = match tail.to_ascii_uppercase().as_str() {
                    "SS" => "SS",
                    "FF" => "FF",
                    "SF" => "SF",
                    _ => "FS",
                };
                rest = cand_base;
            }
        }
    }
    let resolved = if ids.contains(rest) {
        Some(rest.to_string())
    } else {
        lower_ids.get(&rest.to_ascii_lowercase()).cloned()
    };
    match resolved {
        Some(pid) if pid == self_id => Err("to itself"),
        Some(pid) => Ok(TabularPred {
            id: pid,
            link_type: ltype.to_string(),
            lag,
        }),
        None => Err("not in the list"),
    }
}

fn find_cycle(acts: &[TabularActivity]) -> Option<Vec<String>> {
    let idx: HashMap<&str, usize> = acts
        .iter()
        .enumerate()
        .map(|(i, a)| (a.id.as_str(), i))
        .collect();
    let n = acts.len();
    let mut state = vec![0u8; n]; // 0=unvisited, 1=visiting, 2=done
    let mut parent = vec![usize::MAX; n];

    for start in 0..n {
        if state[start] != 0 {
            continue;
        }
        let mut stack: Vec<(usize, usize)> = vec![(start, 0)];
        state[start] = 1;
        while let Some((u, pi)) = stack.last_mut() {
            let u_idx = *u;
            if *pi < acts[u_idx].preds.len() {
                let p_id = acts[u_idx].preds[*pi].id.as_str();
                *pi += 1;
                if let Some(&v) = idx.get(p_id) {
                    if state[v] == 1 {
                        // Found cycle
                        let mut cyc = vec![acts[v].id.clone()];
                        let mut cur = u_idx;
                        while cur != v && cur != usize::MAX {
                            cyc.push(acts[cur].id.clone());
                            cur = parent[cur];
                        }
                        cyc.reverse();
                        return Some(cyc);
                    } else if state[v] == 0 {
                        state[v] = 1;
                        parent[v] = u_idx;
                        stack.push((v, 0));
                    }
                }
            } else {
                state[u_idx] = 2;
                stack.pop();
            }
        }
    }
    None
}

/// Read and normalize a tabular activity list (matches `activityList.js:readActivityList`).
pub fn read_activity_list(grid: &[Vec<String>], opts: &ActivityListOpts) -> ActivityListResult {
    let mut header_opt = None;
    for (i, row) in grid.iter().take(30).enumerate() {
        if let Some(mut hm) = map_list_header(row) {
            hm.header_row = i;
            header_opt = Some(hm);
            break;
        }
    }
    let Some(h) = header_opt else {
        return ActivityListResult {
            ok: false,
            code: Some("NO_HEADER".to_string()),
            error: Some(
                "No activity list header (an ID or name column and a duration column)".to_string(),
            ),
            title: None,
            day0: None,
            horizon: None,
            activities: Vec::new(),
            warnings: Vec::new(),
            list: None,
        };
    };

    let cols = &h.cols;
    fn at(cells: &[String], col: i32) -> &str {
        if col < 0 {
            ""
        } else {
            cells.get(col as usize).map_or("", String::as_str)
        }
    }

    struct KeptRow {
        row: usize,
        id: String,
        name: String,
        dur: i64,
        cal: String,
        wbs: Option<String>,
        start: Option<String>,
        preds_raw: String,
    }

    let mut refused: Vec<RefusedRow> = Vec::new();
    let mut warnings: Vec<String> = Vec::new();
    let mut kept: Vec<KeptRow> = Vec::new();
    let mut seen: HashMap<String, usize> = HashMap::new();
    let mut n_rows = 0usize;

    for (j, cells) in grid.iter().skip(h.header_row + 1).enumerate() {
        let row_no = h.header_row + 2 + j;
        if !cells.iter().any(|c| !c.trim().is_empty()) {
            continue;
        }
        n_rows += 1;
        let id = if cols.id >= 0 {
            at(cells, cols.id).trim().to_string()
        } else {
            n_rows.to_string()
        };
        let name_raw = at(cells, cols.name).trim();
        let name = if !name_raw.is_empty() {
            name_raw.to_string()
        } else if cols.name < 0 {
            id.clone()
        } else {
            String::new()
        };

        if id.is_empty() {
            refused.push(RefusedRow {
                row: row_no,
                id,
                reason: "has no ID".to_string(),
            });
            continue;
        }
        if let Some(&prev_row) = seen.get(&id) {
            refused.push(RefusedRow {
                row: row_no,
                id: id.clone(),
                reason: format!("ID {id} repeats row {prev_row}"),
            });
            continue;
        }
        if name.is_empty() {
            refused.push(RefusedRow {
                row: row_no,
                id,
                reason: "has no name".to_string(),
            });
            continue;
        }
        let (cal, cal_warn) = cal_of(at(cells, cols.cal));
        let dur = match parse_dur_cell(at(cells, cols.dur), &h.unit, cal) {
            Ok(d) => d,
            Err(reason) => {
                refused.push(RefusedRow {
                    row: row_no,
                    id,
                    reason,
                });
                continue;
            }
        };
        seen.insert(id.clone(), row_no);
        if let Some(w) = cal_warn {
            warnings.push(format!("Row {row_no} ({id}): {w}"));
        }
        let start_cell = at(cells, cols.start).trim();
        let start = parse_date_cell(start_cell);
        if !start_cell.is_empty() && start.is_none() {
            warnings.push(format!(
                "Row {row_no} ({id}): start \"{start_cell}\" is not a date, not used"
            ));
        }
        let wbs_cell = at(cells, cols.wbs).trim();
        kept.push(KeptRow {
            row: row_no,
            id,
            name,
            dur,
            cal: cal.to_string(),
            wbs: if wbs_cell.is_empty() {
                None
            } else {
                Some(wbs_cell.to_string())
            },
            start,
            preds_raw: at(cells, cols.preds).trim().to_string(),
        });
    }

    if kept.is_empty() {
        let preview: Vec<String> = refused
            .iter()
            .take(5)
            .map(|r| format!("row {} {}", r.row, r.reason))
            .collect();
        let more = if refused.len() > 5 {
            format!("; +{} more", refused.len() - 5)
        } else {
            String::new()
        };
        let detail = if preview.is_empty() {
            "no rows under the header".to_string()
        } else {
            format!("{}{more}", preview.join("; "))
        };
        return ActivityListResult {
            ok: false,
            code: Some("NO_ROWS".to_string()),
            error: Some(format!("Activity list: no row could be read ({detail})")),
            title: None,
            day0: None,
            horizon: None,
            activities: Vec::new(),
            warnings,
            list: None,
        };
    }

    let ids: HashSet<String> = kept.iter().map(|k| k.id.clone()).collect();
    let lower_ids: HashMap<String, String> = ids
        .iter()
        .map(|id| (id.to_ascii_lowercase(), id.clone()))
        .collect();
    let gone_ids: HashSet<String> = refused
        .iter()
        .filter(|r| !r.id.is_empty())
        .map(|r| r.id.clone())
        .collect();
    let lower_gone: HashMap<String, String> = gone_ids
        .iter()
        .map(|id| (id.to_ascii_lowercase(), id.clone()))
        .collect();

    let mut dropped_links: Vec<DroppedLink> = Vec::new();
    let mut kept_links: Vec<Vec<TabularPred>> = Vec::with_capacity(kept.len());

    for k in &kept {
        let mut links: Vec<TabularPred> = Vec::new();
        for raw in k.preds_raw.split([',', ';', '\n']) {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                continue;
            }
            match parse_one_pred(trimmed, &k.id, &ids, &lower_ids) {
                Ok(p) => {
                    if !links.iter().any(|l| l.id == p.id) {
                        links.push(p);
                    }
                }
                Err(reason) => {
                    let final_reason = if reason == "to itself" {
                        "to itself"
                    } else if parse_one_pred(trimmed, &k.id, &gone_ids, &lower_gone).is_ok() {
                        "a refused row"
                    } else {
                        "not in the list"
                    };
                    dropped_links.push(DroppedLink {
                        row: k.row,
                        id: k.id.clone(),
                        link: trimmed.to_string(),
                        reason: final_reason.to_string(),
                    });
                }
            }
        }
        kept_links.push(links);
    }

    let file_start = kept
        .iter()
        .filter_map(|k| k.start.as_deref())
        .min()
        .map(str::to_string);
    let (day0, start_from) = if let Some(ref s) = opts.start {
        (s.clone(), "given".to_string())
    } else if let Some(fs) = file_start {
        (fs, "file".to_string())
    } else if let Some(ref t) = opts.today {
        (t.clone(), "today".to_string())
    } else {
        (String::new(), "today".to_string())
    };
    if !is_valid_iso(&day0) {
        return ActivityListResult {
            ok: false,
            code: Some("NO_START".to_string()),
            error: Some("Activity list: no start date (pass start or today)".to_string()),
            title: None,
            day0: None,
            horizon: None,
            activities: Vec::new(),
            warnings,
            list: None,
        };
    }

    let mut activities: Vec<TabularActivity> = kept
        .iter()
        .zip(kept_links)
        .map(|(k, links)| {
            let cstr = k.start.as_deref().and_then(|s| {
                let d = civil_diff(&day0, s);
                if d > 0 {
                    Some(TabularCstr {
                        ctype: "SNET".to_string(),
                        day: d,
                    })
                } else {
                    None
                }
            });
            TabularActivity {
                id: k.id.clone(),
                name: k.name.clone(),
                dur: k.dur,
                preds: links,
                cal: k.cal.clone(),
                wbs: k.wbs.clone(),
                cstr,
            }
        })
        .collect();

    // Break cycles
    let row_by_id: HashMap<&str, usize> = kept.iter().map(|k| (k.id.as_str(), k.row)).collect();
    for _ in 0..activities.len() {
        let Some(cyc) = find_cycle(&activities) else {
            break;
        };
        let first_id = cyc[0].clone();
        let last_id = cyc[cyc.len() - 1].clone();
        if let Some(a) = activities.iter_mut().find(|x| x.id == first_id) {
            a.preds.retain(|l| l.id != last_id);
        }
        let mut loop_str = cyc.join(" -> ");
        loop_str.push_str(" -> ");
        loop_str.push_str(&first_id);
        dropped_links.push(DroppedLink {
            row: row_by_id.get(first_id.as_str()).copied().unwrap_or(0),
            id: first_id,
            link: last_id,
            reason: format!("it closes a loop {loop_str}"),
        });
    }

    // Horizon & CPM makespan
    let sum: i64 = activities
        .iter()
        .map(|a| a.dur + a.preds.iter().map(|l| l.lag.max(0)).sum::<i64>())
        .sum();
    let max_cstr = activities
        .iter()
        .filter_map(|a| a.cstr.as_ref().map(|c| c.day))
        .max()
        .unwrap_or(0);
    let horizon = (max_cstr as f64 + ((sum as f64) * 7.0 / 5.0).ceil() + 30.0) as usize;
    let wd0 = weekday_mon0(parse_iso_days(&day0).unwrap_or(0));

    let has_cstr = activities.iter().any(|a| a.cstr.is_some());
    let makespan = if !has_cstr {
        let mut cals = vec![
            Calendar::new(
                "wd5",
                "5-day week",
                [true, true, true, true, true, false, false],
                wd0,
                horizon as i32,
            ),
            Calendar::new(
                "all7",
                "24/7",
                [true, true, true, true, true, true, true],
                wd0,
                horizon as i32,
            ),
        ];
        if activities.iter().any(|a| a.cal == "wd6") {
            cals.push(Calendar::new(
                "wd6",
                "6-day week",
                [true, true, true, true, true, true, false],
                wd0,
                horizon as i32,
            ));
        }
        let cpm_acts: Vec<CpmActivity> = activities
            .iter()
            .map(|a| CpmActivity {
                id: a.id.clone(),
                dur: a.dur,
                cal: Some(a.cal.clone()),
                preds: a
                    .preds
                    .iter()
                    .map(|l| {
                        let lt = match l.link_type.as_str() {
                            "SS" => LinkType::Ss,
                            "FF" => LinkType::Ff,
                            "SF" => LinkType::Sf,
                            _ => LinkType::Fs,
                        };
                        CpmLink {
                            id: l.id.clone(),
                            kind: lt,
                            lag: l.lag,
                        }
                    })
                    .collect(),
                req: Vec::new(),
            })
            .collect();
        let proj = CpmProject {
            horizon: horizon as i32,
            default_cal: "wd5".to_string(),
            calendars: cals,
            resources: Vec::new(),
            activities: cpm_acts,
        };
        solvarium_cpm::solve_cpm(&proj).ok().map(|r| r.makespan)
    } else {
        None
    };

    let finish = makespan.map(|ms| add_civil_days(&day0, (ms - 1).max(0)));

    for r in &refused {
        if r.id.is_empty() {
            warnings.push(format!("Row {} refused: {}", r.row, r.reason));
        } else {
            warnings.push(format!("Row {} ({}) refused: {}", r.row, r.id, r.reason));
        }
    }
    for d in &dropped_links {
        warnings.push(format!(
            "Row {} ({}): link to {} left out ({})",
            d.row, d.id, d.link, d.reason
        ));
    }

    let header_cells = &grid[h.header_row];
    let field_list = [
        ("id", cols.id),
        ("name", cols.name),
        ("dur", cols.dur),
        ("preds", cols.preds),
        ("wbs", cols.wbs),
        ("start", cols.start),
        ("cal", cols.cal),
    ];
    let mapping: Vec<ColumnMapItem> = field_list
        .into_iter()
        .filter(|&(_, idx)| idx >= 0)
        .map(|(f, idx)| ColumnMapItem {
            field: f.to_string(),
            header: header_cells
                .get(idx as usize)
                .map_or("", String::as_str)
                .trim()
                .to_string(),
        })
        .collect();

    let raw_title = opts
        .name
        .as_deref()
        .or(opts.sheet_name.as_deref())
        .unwrap_or("Activity list");
    let title = match raw_title.rsplit_once('.') {
        Some((stem, _)) if !stem.is_empty() => stem.to_string(),
        _ => raw_title.to_string(),
    };

    let link_count = activities.iter().map(|a| a.preds.len()).sum();
    let act_count = activities.len();

    ActivityListResult {
        ok: true,
        code: None,
        error: None,
        title: Some(title),
        day0: Some(day0.clone()),
        horizon: Some(horizon),
        activities,
        warnings,
        list: Some(ListSummary {
            header_row: h.header_row + 1,
            mapping,
            unit: h.unit,
            rows: n_rows,
            activities: act_count,
            links: link_count,
            refused,
            dropped_links,
            start: day0,
            start_from,
            makespan,
            finish,
        }),
    }
}

/// Parse CSV text directly into a normalized activity list.
pub fn read_csv_activity_list(csv_text: &str, opts: &ActivityListOpts) -> ActivityListResult {
    let grid = parse_csv_rows(csv_text);
    read_activity_list(&grid, opts)
}

// ---------------------------------------------------------------------------
// Universal XLSX sheet normalization (TASK / TASKPRED / TASKRSRC / SLV)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct UniversalSheets {
    #[serde(default, rename = "TASK")]
    pub task: Vec<BTreeMap<String, serde_json::Value>>,
    #[serde(default, rename = "TASKPRED")]
    pub taskpred: Vec<BTreeMap<String, serde_json::Value>>,
    #[serde(default, rename = "TASKRSRC")]
    pub taskrsrc: Vec<BTreeMap<String, serde_json::Value>>,
    #[serde(default, rename = "SLV")]
    pub slv: Vec<BTreeMap<String, serde_json::Value>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UniversalActivity {
    pub id: String,
    pub name: String,
    pub dur: i64,
    pub wbs: String,
    pub cal: String,
    pub status: String,
    pub pct: f64,
    pub preds: Vec<TabularPred>,
    pub req: BTreeMap<String, f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UniversalProject {
    pub name: String,
    pub default_cal: String,
    pub data_date: i64,
    pub currency: String,
    pub resources: Vec<crate::yrm::SolvResource>,
    pub activities: Vec<UniversalActivity>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UniversalResult {
    pub ok: bool,
    pub project: UniversalProject,
}

fn val_str(row: &BTreeMap<String, serde_json::Value>, key: &str) -> String {
    match row.get(key) {
        Some(serde_json::Value::String(s)) => s.clone(),
        Some(serde_json::Value::Number(n)) => n.to_string(),
        Some(serde_json::Value::Bool(b)) => b.to_string(),
        _ => String::new(),
    }
}

fn val_num(row: &BTreeMap<String, serde_json::Value>, key: &str) -> Option<f64> {
    match row.get(key) {
        Some(serde_json::Value::Number(n)) => n.as_f64().filter(|v| v.is_finite()),
        Some(serde_json::Value::String(s)) if !s.trim().is_empty() => {
            s.trim().parse::<f64>().ok().filter(|v| v.is_finite())
        }
        _ => None,
    }
}

/// Normalize Universal XLSX sheets into a Solvarium project (matches `xlsxUniversal.js`).
pub fn normalize_universal_sheets(sheets: &UniversalSheets) -> UniversalResult {
    let mut meta: HashMap<String, String> = HashMap::new();
    for r in &sheets.slv {
        let k = val_str(r, "key");
        if !k.is_empty() {
            meta.insert(k, val_str(r, "value"));
        }
    }

    let mut pred_by_task: HashMap<String, Vec<TabularPred>> = HashMap::new();
    for pr in &sheets.taskpred {
        let tid = val_str(pr, "task_code");
        let pid = val_str(pr, "pred_task_code");
        if tid.is_empty() || pid.is_empty() {
            continue;
        }
        let ptype = {
            let s = val_str(pr, "pred_type");
            if s.is_empty() { "FS".to_string() } else { s }
        };
        let lag = val_num(pr, "lag_days").unwrap_or(0.0).round() as i64;
        pred_by_task.entry(tid).or_default().push(TabularPred {
            id: pid,
            link_type: ptype,
            lag,
        });
    }

    let mut req_by_task: HashMap<String, BTreeMap<String, f64>> = HashMap::new();
    let mut rsrc_order: Vec<String> = Vec::new();
    let mut rsrc_seen: HashSet<String> = HashSet::new();
    for rr in &sheets.taskrsrc {
        let tid = val_str(rr, "task_code");
        let rid = val_str(rr, "rsrc_id");
        let qty = val_num(rr, "target_qty").unwrap_or(0.0);
        if tid.is_empty() || rid.is_empty() || qty <= 0.0 {
            continue;
        }
        if rsrc_seen.insert(rid.clone()) {
            rsrc_order.push(rid.clone());
        }
        req_by_task.entry(tid).or_default().insert(rid, qty);
    }

    let default_cal = meta
        .get("default_cal")
        .filter(|s| !s.is_empty())
        .cloned()
        .unwrap_or_else(|| "std".to_string());
    let mut activities = Vec::with_capacity(sheets.task.len());
    for t in &sheets.task {
        let id = val_str(t, "task_code");
        if id.is_empty() {
            continue;
        }
        let dur = match val_num(t, "dur_days") {
            Some(d) => d.round() as i64,
            None => (val_num(t, "target_drtn_hr_cnt").unwrap_or(0.0) / 8.0).round() as i64,
        };
        let name = {
            let s = val_str(t, "task_name");
            if s.is_empty() { id.clone() } else { s }
        };
        let cal = {
            let s = val_str(t, "clndr_id");
            if s.is_empty() {
                meta.get("default_cal").cloned().unwrap_or_default()
            } else {
                s
            }
        };
        let status = {
            let s = val_str(t, "status_code");
            if s.is_empty() {
                "Not Started".to_string()
            } else {
                s
            }
        };
        let preds = pred_by_task.remove(&id).unwrap_or_default();
        let req = req_by_task.remove(&id).unwrap_or_default();
        activities.push(UniversalActivity {
            id,
            name,
            dur,
            wbs: val_str(t, "wbs_code"),
            cal,
            status,
            pct: val_num(t, "phys_complete_pct").unwrap_or(0.0),
            preds,
            req,
        });
    }

    let ok = !activities.is_empty();
    let project = UniversalProject {
        name: meta
            .get("project_name")
            .filter(|s| !s.is_empty())
            .cloned()
            .unwrap_or_else(|| "Imported XLSX".to_string()),
        default_cal,
        data_date: meta
            .get("data_date")
            .and_then(|s| s.parse::<i64>().ok())
            .unwrap_or(0),
        currency: meta
            .get("currency")
            .filter(|s| !s.is_empty())
            .cloned()
            .unwrap_or_else(|| "USD".to_string()),
        resources: rsrc_order
            .into_iter()
            .map(|id| crate::yrm::SolvResource {
                name: id.clone(),
                id,
                cap: 8,
            })
            .collect(),
        activities,
    };

    UniversalResult { ok, project }
}

// ---------------------------------------------------------------------------
// Extended Tabular / Excel / CSV Column-Mapping Preview & Diagnostics
// ---------------------------------------------------------------------------

const FINISH_HEADERS: &[&str] = &[
    "finish",
    "finish date",
    "planned finish",
    "early finish",
    "target finish",
    "baseline finish",
    "bl finish",
    "end",
    "end date",
    "due date",
];

const PCT_HEADERS: &[&str] = &[
    "complete",
    "percent complete",
    "pct complete",
    "activity complete",
    "physical complete",
    "duration complete",
    "units complete",
    "progress",
    "done",
    "pct",
    "percent",
];

const EXT_DUR_HEADERS: &[&str] = &[
    "remaining duration",
    "rem dur",
    "at completion duration",
    "at comp dur",
    "actual duration",
];

const EXT_WBS_HEADERS: &[&str] = &["outline", "group", "area", "discipline", "section"];

const EXT_START_HEADERS: &[&str] = &["baseline start", "bl start", "actual start"];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabularDiagnostic {
    pub severity: String,
    pub code: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub row: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub column: Option<String>,
    pub message: String,
    pub suggestion: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabularMapping {
    pub id: i32,
    pub name: i32,
    pub dur: i32,
    pub start: i32,
    pub finish: i32,
    pub preds: i32,
    pub wbs: i32,
    pub pct: i32,
    pub cal: i32,
}

impl Default for TabularMapping {
    fn default() -> Self {
        Self {
            id: -1,
            name: -1,
            dur: -1,
            start: -1,
            finish: -1,
            preds: -1,
            wbs: -1,
            pct: -1,
            cal: -1,
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabularAnalyzeOpts {
    #[serde(default)]
    pub header_row: Option<usize>,
    #[serde(default)]
    pub mapping: Option<TabularMapping>,
    #[serde(default)]
    pub start: Option<String>,
    #[serde(default)]
    pub today: Option<String>,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub sheet_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabularActivityExt {
    pub id: String,
    pub name: String,
    pub dur: i64,
    pub preds: Vec<TabularPred>,
    pub cal: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub wbs: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cstr: Option<TabularCstr>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pct: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub start: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub finish: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabularAnalyzeResult {
    pub ok: bool,
    pub needs_mapping: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    pub header_row: usize,
    pub headers: Vec<String>,
    pub sample_rows: Vec<Vec<String>>,
    pub mapping: TabularMapping,
    pub unit: String,
    pub unknown_columns: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detected_date_format: Option<String>,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub day0: Option<String>,
    pub horizon: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub makespan: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub finish: Option<String>,
    pub row_count: usize,
    pub activities: Vec<TabularActivityExt>,
    pub skipped_rows: Vec<RefusedRow>,
    pub dropped_links: Vec<DroppedLink>,
    pub diagnostics: Vec<TabularDiagnostic>,
    pub warnings: Vec<String>,
}

/// Auto-match common P6 / MS Project / Spider / Excel column headers.
pub fn auto_map_tabular_header(row: &[String]) -> (TabularMapping, String, usize) {
    let mut m = TabularMapping::default();
    let mut unit = "d".to_string();
    let h: Vec<String> = row.iter().map(|c| norm_header(c)).collect();

    for (i, c) in h.iter().enumerate() {
        if c.is_empty() {
            continue;
        }
        let idx = i as i32;
        let raw_low = row[i].to_ascii_lowercase();
        let (base, suf_unit) = split_trailing_unit(c);
        if m.dur < 0
            && (DUR_HEADERS.contains(&c.as_str())
                || EXT_DUR_HEADERS.contains(&c.as_str())
                || (suf_unit.is_some()
                    && (DUR_HEADERS.contains(&base) || EXT_DUR_HEADERS.contains(&base))))
        {
            m.dur = idx;
            unit = match suf_unit {
                Some(u) => u.to_string(),
                None if c == "weeks" => "w".to_string(),
                None if c == "hours" => "h".to_string(),
                None => "d".to_string(),
            };
            continue;
        }
        if m.pct < 0
            && (PCT_HEADERS.contains(&c.as_str())
                || raw_low.contains("% complete")
                || raw_low.contains("% done"))
        {
            m.pct = idx;
        } else if m.id < 0 && ID_HEADERS.contains(&c.as_str()) {
            m.id = idx;
        } else if m.name < 0 && NAME_HEADERS.contains(&c.as_str()) {
            m.name = idx;
        } else if m.start < 0
            && (START_HEADERS.contains(&c.as_str()) || EXT_START_HEADERS.contains(&c.as_str()))
        {
            m.start = idx;
        } else if m.finish < 0 && FINISH_HEADERS.contains(&c.as_str()) {
            m.finish = idx;
        } else if m.preds < 0 && PRED_HEADERS.contains(&c.as_str()) {
            m.preds = idx;
        } else if m.wbs < 0
            && (WBS_HEADERS.contains(&c.as_str()) || EXT_WBS_HEADERS.contains(&c.as_str()))
        {
            m.wbs = idx;
        } else if m.cal < 0 && CAL_HEADERS.contains(&c.as_str()) {
            m.cal = idx;
        }
    }

    if let Some(act_idx) = h.iter().position(|c| c == "activity") {
        let a = act_idx as i32;
        if m.name >= 0 {
            if m.id < 0 {
                m.id = a;
            }
        } else {
            m.name = a;
        }
    }

    let score = [
        m.id, m.name, m.dur, m.start, m.finish, m.preds, m.wbs, m.pct, m.cal,
    ]
    .into_iter()
    .filter(|&v| v >= 0)
    .count();
    (m, unit, score)
}

fn find_tabular_header(
    grid: &[Vec<String>],
    override_row: Option<usize>,
) -> Option<(usize, TabularMapping, String)> {
    if let Some(r) = override_row
        && r < grid.len()
    {
        let (m, u, _) = auto_map_tabular_header(&grid[r]);
        return Some((r, m, u));
    }
    let limit = grid.len().min(30);
    let mut best: Option<(usize, usize, TabularMapping, String)> = None;
    for (i, row) in grid.iter().enumerate().take(limit) {
        let non_empty = row.iter().filter(|c| !c.trim().is_empty()).count();
        if non_empty < 2 {
            continue;
        }
        let (m, u, score) = auto_map_tabular_header(row);
        if score >= 2 && best.as_ref().is_none_or(|b| score > b.1) {
            best = Some((i, score, m, u));
        }
    }
    if let Some((i, _, m, u)) = best {
        return Some((i, m, u));
    }
    // Fallback: first non-empty row with at least 2 text cells so the user can manually map columns
    for (i, row) in grid.iter().enumerate().take(limit) {
        let non_empty = row.iter().filter(|c| !c.trim().is_empty()).count();
        if non_empty >= 2 {
            let (m, u, _) = auto_map_tabular_header(row);
            return Some((i, m, u));
        }
    }
    None
}

fn month_num_3(s: &str) -> Option<u32> {
    let low = s.to_ascii_lowercase();
    let p = if low.len() >= 3 {
        &low[..3]
    } else {
        return None;
    };
    match p {
        "jan" => Some(1),
        "feb" => Some(2),
        "mar" => Some(3),
        "apr" => Some(4),
        "may" => Some(5),
        "jun" => Some(6),
        "jul" => Some(7),
        "aug" => Some(8),
        "sep" => Some(9),
        "oct" => Some(10),
        "nov" => Some(11),
        "dec" => Some(12),
        _ => None,
    }
}

fn clean_date_token(raw: &str) -> String {
    let t = raw.trim();
    let t = t.trim_end_matches(['*', 'A', 'a', ' ']).trim();
    // Strip trailing time like " 08:00" or "T08:00:00"
    if let Some((head, _)) = t.split_once('T')
        && head.len() == 10
        && head.as_bytes()[4] == b'-'
    {
        return head.to_string();
    }
    if let Some(sp) = t.find(' ') {
        let tail = t[sp + 1..].trim();
        if tail.contains(':') {
            return t[..sp].trim().to_string();
        }
    }
    t.to_string()
}

fn excel_serial_to_iso(serial: f64) -> Option<String> {
    if !(20000.0..=80000.0).contains(&serial) {
        return None;
    }
    let days = serial.floor() as i64 - 25569;
    Some(days_to_iso(days))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum DateOrder {
    Dmy,
    Mdy,
}

fn detect_date_format(samples: &[&str]) -> (Option<String>, DateOrder) {
    let mut iso_cnt = 0usize;
    let mut dmy_mon_cnt = 0usize;
    let mut slash_dmy = 0usize;
    let mut slash_mdy = 0usize;
    let mut slash_ambig = 0usize;
    let mut serial_cnt = 0usize;

    for raw in samples {
        let t = clean_date_token(raw);
        if t.is_empty() {
            continue;
        }
        if let Ok(num) = t.parse::<f64>()
            && (20000.0..=80000.0).contains(&num)
        {
            serial_cnt += 1;
            continue;
        }
        if is_valid_iso(&t) {
            iso_cnt += 1;
            continue;
        }
        let parts: Vec<&str> = t
            .split(['/', '-', '.', ' '])
            .filter(|p| !p.is_empty())
            .collect();
        if parts.len() == 3 {
            if month_num_3(parts[1]).is_some() || month_num_3(parts[0]).is_some() {
                dmy_mon_cnt += 1;
                continue;
            }
            if let (Ok(a), Ok(b), Ok(c)) = (
                parts[0].parse::<i32>(),
                parts[1].parse::<i32>(),
                parts[2].parse::<i32>(),
            ) {
                if a >= 1900 {
                    iso_cnt += 1;
                } else if c >= 0 {
                    if a > 12 && (1..=12).contains(&b) {
                        slash_dmy += 1;
                    } else if b > 12 && (1..=12).contains(&a) {
                        slash_mdy += 1;
                    } else if (1..=12).contains(&a) && (1..=12).contains(&b) {
                        slash_ambig += 1;
                    }
                }
            }
        }
    }

    let order = if slash_mdy > slash_dmy {
        DateOrder::Mdy
    } else {
        DateOrder::Dmy
    };
    let slash_total = slash_dmy + slash_mdy + slash_ambig;
    let max_cnt = iso_cnt.max(dmy_mon_cnt).max(slash_total).max(serial_cnt);
    if max_cnt == 0 {
        return (None, order);
    }
    let label = if iso_cnt == max_cnt {
        "YYYY-MM-DD"
    } else if dmy_mon_cnt == max_cnt {
        "DD-MMM-YY"
    } else if slash_total == max_cnt {
        if order == DateOrder::Mdy {
            "MM/DD/YYYY"
        } else {
            "DD/MM/YYYY"
        }
    } else {
        "Excel serial date"
    };
    (Some(label.to_string()), order)
}

fn parse_tabular_date(raw: &str, order: DateOrder) -> Option<String> {
    let t = clean_date_token(raw);
    if t.is_empty() {
        return None;
    }
    if let Ok(num) = t.parse::<f64>()
        && let Some(iso) = excel_serial_to_iso(num)
    {
        return Some(iso);
    }
    if is_valid_iso(&t) {
        return Some(t);
    }
    let parts: Vec<&str> = t
        .split(['/', '-', '.', ' '])
        .filter(|p| !p.is_empty())
        .collect();
    if parts.len() == 3 {
        // DD-MMM-YY or DD-MMM-YYYY
        if let (Ok(d), Some(m), Ok(y_raw)) = (
            parts[0].parse::<u32>(),
            month_num_3(parts[1]),
            parts[2].trim_end_matches(',').parse::<i32>(),
        ) {
            let y = if y_raw < 100 { y_raw + 2000 } else { y_raw };
            return make_valid_iso(y, m, d);
        }
        // MMM DD, YYYY
        if let (Some(m), Ok(d), Ok(y_raw)) = (
            month_num_3(parts[0]),
            parts[1].trim_end_matches(',').parse::<u32>(),
            parts[2].parse::<i32>(),
        ) {
            let y = if y_raw < 100 { y_raw + 2000 } else { y_raw };
            return make_valid_iso(y, m, d);
        }
        // Numeric 3-part
        if let (Ok(a), Ok(b), Ok(c)) = (
            parts[0].parse::<i32>(),
            parts[1].parse::<i32>(),
            parts[2].parse::<i32>(),
        ) {
            let (y, m, d) = if a >= 1900 {
                (a, b, c)
            } else {
                let yr = if c < 100 { c + 2000 } else { c };
                match order {
                    DateOrder::Mdy => (yr, a, b),
                    DateOrder::Dmy => (yr, b, a),
                }
            };
            if m >= 1 && d >= 1 {
                return make_valid_iso(y, m as u32, d as u32);
            }
        }
    }
    None
}

fn make_valid_iso(y: i32, m: u32, d: u32) -> Option<String> {
    if !(1900..=2200).contains(&y) || !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    let days = days_from_civil(y, m, d);
    let iso = days_to_iso(days);
    let expected = format!("{y:04}-{m:02}-{d:02}");
    if iso == expected { Some(iso) } else { None }
}

fn parse_pct_cell(raw: &str) -> Result<Option<f64>, String> {
    let t = raw.trim();
    if t.is_empty() {
        return Ok(None);
    }
    let had_pct = t.ends_with('%');
    let num_s = t.trim_end_matches('%').trim().replace(',', ".");
    let Ok(mut v) = num_s.parse::<f64>() else {
        return Err(format!("\"{t}\" is not a valid percentage"));
    };
    if !v.is_finite() {
        return Err(format!("\"{t}\" is not a valid percentage"));
    }
    if !had_pct && v > 0.0 && v <= 1.0 {
        v *= 100.0;
    }
    if !(0.0..=100.0).contains(&v) {
        return Err(format!("\"{t}\" is outside 0-100%"));
    }
    Ok(Some((v * 100.0).round() / 100.0))
}

fn working_days_between(start_iso: &str, finish_iso: &str, cal: &str) -> Option<i64> {
    let diff = civil_diff(start_iso, finish_iso);
    if diff < 0 {
        return None;
    }
    if diff == 0 {
        return Some(0);
    }
    if cal == "all7" {
        return Some(diff + 1);
    }
    let wd0 = weekday_mon0(parse_iso_days(start_iso).unwrap_or(0));
    let work_limit = if cal == "wd6" { 6 } else { 5 };
    let mut cnt = 0i64;
    for off in 0..=diff {
        let wd = ((wd0 as i64 + off) % 7) as usize;
        if wd < work_limit {
            cnt += 1;
        }
    }
    Some(cnt.max(1))
}

/// Analyze a spreadsheet / CSV grid with auto-matched or user-overridden column mapping,
/// producing structured diagnostics (unknown columns, unparseable dates with detected format,
/// missing/duplicate IDs, bad predecessor strings, circular links) and normalized activities.
pub fn analyze_tabular_grid(
    grid: &[Vec<String>],
    opts: &TabularAnalyzeOpts,
) -> TabularAnalyzeResult {
    let raw_title = opts
        .name
        .as_deref()
        .or(opts.sheet_name.as_deref())
        .unwrap_or("Imported schedule");
    let title = match raw_title.rsplit_once('.') {
        Some((stem, _)) if !stem.is_empty() => stem.to_string(),
        _ => raw_title.to_string(),
    };

    let Some((hdr_idx, auto_map, auto_unit)) = find_tabular_header(grid, opts.header_row) else {
        return TabularAnalyzeResult {
            ok: false,
            needs_mapping: false,
            error: Some("No readable header row found in this spreadsheet.".to_string()),
            header_row: 0,
            headers: Vec::new(),
            sample_rows: Vec::new(),
            mapping: TabularMapping::default(),
            unit: "d".to_string(),
            unknown_columns: Vec::new(),
            detected_date_format: None,
            title,
            day0: None,
            horizon: 0,
            makespan: None,
            finish: None,
            row_count: 0,
            activities: Vec::new(),
            skipped_rows: Vec::new(),
            dropped_links: Vec::new(),
            diagnostics: Vec::new(),
            warnings: Vec::new(),
        };
    };

    let headers: Vec<String> = grid[hdr_idx]
        .iter()
        .enumerate()
        .map(|(i, h)| {
            let t = h.trim();
            if t.is_empty() {
                format!("Column {}", i + 1)
            } else {
                t.to_string()
            }
        })
        .collect();

    let mapping = opts.mapping.clone().unwrap_or(auto_map);
    let unit = if mapping.dur >= 0 && (mapping.dur as usize) < grid[hdr_idx].len() {
        let c = norm_header(&grid[hdr_idx][mapping.dur as usize]);
        let (_, suf) = split_trailing_unit(&c);
        match suf {
            Some(u) => u.to_string(),
            None if c == "weeks" => "w".to_string(),
            None if c == "hours" => "h".to_string(),
            None => auto_unit,
        }
    } else {
        auto_unit
    };

    let sample_rows: Vec<Vec<String>> = grid[hdr_idx + 1..]
        .iter()
        .filter(|r| r.iter().any(|c| !c.trim().is_empty()))
        .take(3)
        .map(|r| {
            (0..headers.len())
                .map(|i| r.get(i).map_or("", String::as_str).trim().to_string())
                .collect()
        })
        .collect();

    let mapped_indices: HashSet<i32> = [
        mapping.id,
        mapping.name,
        mapping.dur,
        mapping.start,
        mapping.finish,
        mapping.preds,
        mapping.wbs,
        mapping.pct,
        mapping.cal,
    ]
    .into_iter()
    .filter(|&i| i >= 0)
    .collect();

    let unknown_columns: Vec<String> = grid[hdr_idx]
        .iter()
        .enumerate()
        .filter(|(i, h)| !h.trim().is_empty() && !mapped_indices.contains(&(*i as i32)))
        .map(|(_, h)| h.trim().to_string())
        .collect();

    let mut diagnostics: Vec<TabularDiagnostic> = Vec::new();
    let mut warnings: Vec<String> = Vec::new();

    if !unknown_columns.is_empty() {
        let preview_cols = if unknown_columns.len() <= 5 {
            unknown_columns.join(", ")
        } else {
            format!(
                "{}, +{} more",
                unknown_columns[..5].join(", "),
                unknown_columns.len() - 5
            )
        };
        let msg = format!(
            "{} unmapped column(s) will be ignored: {}",
            unknown_columns.len(),
            preview_cols
        );
        diagnostics.push(TabularDiagnostic {
            severity: "info".to_string(),
            code: "TABULAR_UNKNOWN_COLUMNS".to_string(),
            row: Some(hdr_idx + 1),
            column: None,
            message: msg.clone(),
            suggestion: "Use the column mapping dropdowns to assign any needed column, or leave unmapped to ignore."
                .to_string(),
        });
        warnings.push(msg);
    }

    let has_identity = mapping.id >= 0 || mapping.name >= 0;
    let has_timing = mapping.dur >= 0 || (mapping.start >= 0 && mapping.finish >= 0);

    // Collect date samples for format detection
    let mut date_samples: Vec<&str> = Vec::new();
    for row in &grid[hdr_idx + 1..] {
        if mapping.start >= 0
            && let Some(s) = row.get(mapping.start as usize)
            && !s.trim().is_empty()
        {
            date_samples.push(s.as_str());
        }
        if mapping.finish >= 0
            && let Some(s) = row.get(mapping.finish as usize)
            && !s.trim().is_empty()
        {
            date_samples.push(s.as_str());
        }
    }
    let (detected_date_format, date_order) = detect_date_format(&date_samples);

    if !has_identity || !has_timing {
        let mut missing_parts = Vec::new();
        if !has_identity {
            missing_parts.push("Activity ID or Name");
        }
        if !has_timing {
            missing_parts.push("Duration (or both Start and Finish)");
        }
        let err = format!(
            "Map {} column(s) to import this spreadsheet.",
            missing_parts.join(" and ")
        );
        return TabularAnalyzeResult {
            ok: false,
            needs_mapping: !sample_rows.is_empty(),
            error: Some(err),
            header_row: hdr_idx + 1,
            headers,
            sample_rows,
            mapping,
            unit,
            unknown_columns,
            detected_date_format,
            title,
            day0: None,
            horizon: 0,
            makespan: None,
            finish: None,
            row_count: 0,
            activities: Vec::new(),
            skipped_rows: Vec::new(),
            dropped_links: Vec::new(),
            diagnostics,
            warnings,
        };
    }

    fn cell_at(cells: &[String], col: i32) -> &str {
        if col < 0 {
            ""
        } else {
            cells.get(col as usize).map_or("", String::as_str).trim()
        }
    }

    struct KeptExt {
        row: usize,
        id: String,
        name: String,
        dur: i64,
        cal: String,
        wbs: Option<String>,
        start: Option<String>,
        finish: Option<String>,
        pct: Option<f64>,
        preds_raw: String,
        links: Vec<TabularPred>,
    }

    let mut refused: Vec<RefusedRow> = Vec::new();
    let mut kept: Vec<KeptExt> = Vec::new();
    let mut seen: HashMap<String, usize> = HashMap::new();
    let mut n_rows = 0usize;
    let fmt_note = detected_date_format
        .as_deref()
        .unwrap_or("YYYY-MM-DD or DD-MMM-YY");

    for (j, cells) in grid[hdr_idx + 1..].iter().enumerate() {
        let row_num = hdr_idx + 2 + j;
        if !cells.iter().any(|c| !c.trim().is_empty()) {
            continue;
        }
        n_rows += 1;

        let id = if mapping.id >= 0 {
            cell_at(cells, mapping.id).to_string()
        } else {
            format!("A{n_rows}")
        };
        if id.is_empty() {
            let msg = format!("Row {row_num}: missing Activity ID; row skipped.");
            refused.push(RefusedRow {
                row: row_num,
                id: String::new(),
                reason: "missing Activity ID".to_string(),
            });
            diagnostics.push(TabularDiagnostic {
                severity: "warning".to_string(),
                code: "TABULAR_MISSING_ID".to_string(),
                row: Some(row_num),
                column: Some("Activity ID".to_string()),
                message: msg.clone(),
                suggestion: "Fill in a unique Activity ID in Excel/CSV, or map Activity ID to a different column."
                    .to_string(),
            });
            warnings.push(msg);
            continue;
        }
        if let Some(&prev_row) = seen.get(&id) {
            let msg = format!(
                "Row {row_num} ({id}): duplicate Activity ID (first seen on row {prev_row}); row skipped."
            );
            refused.push(RefusedRow {
                row: row_num,
                id: id.clone(),
                reason: format!("duplicate Activity ID (repeats row {prev_row})"),
            });
            diagnostics.push(TabularDiagnostic {
                severity: "warning".to_string(),
                code: "TABULAR_DUPLICATE_ID".to_string(),
                row: Some(row_num),
                column: Some("Activity ID".to_string()),
                message: msg.clone(),
                suggestion: "Make every Activity ID unique in Excel/CSV or remove duplicate rows before importing."
                    .to_string(),
            });
            warnings.push(msg);
            continue;
        }

        let raw_name = cell_at(cells, mapping.name);
        let name = if !raw_name.is_empty() {
            raw_name.to_string()
        } else if mapping.name < 0 {
            id.clone()
        } else {
            let msg =
                format!("Row {row_num} ({id}): missing Activity Name; defaulted to \"{id}\".");
            diagnostics.push(TabularDiagnostic {
                severity: "warning".to_string(),
                code: "TABULAR_MISSING_NAME".to_string(),
                row: Some(row_num),
                column: Some("Name".to_string()),
                message: msg.clone(),
                suggestion: "Add an Activity Name in Excel/CSV or verify the Name column mapping."
                    .to_string(),
            });
            warnings.push(msg);
            id.clone()
        };

        let (cal, cal_warn) = cal_of(cell_at(cells, mapping.cal));
        if let Some(w) = cal_warn {
            let msg = format!("Row {row_num} ({id}): {w}");
            warnings.push(msg);
        }

        let start_raw = cell_at(cells, mapping.start);
        let start_iso = if start_raw.is_empty() {
            None
        } else {
            match parse_tabular_date(start_raw, date_order) {
                Some(iso) => Some(iso),
                None => {
                    let msg = format!(
                        "Row {row_num} ({id}): Start date \"{start_raw}\" could not be parsed (detected date format: {fmt_note})."
                    );
                    diagnostics.push(TabularDiagnostic {
                        severity: "warning".to_string(),
                        code: "TABULAR_UNPARSEABLE_DATE".to_string(),
                        row: Some(row_num),
                        column: Some("Start".to_string()),
                        message: msg.clone(),
                        suggestion: format!(
                            "Format dates consistently as {fmt_note} in Excel/CSV and re-import."
                        ),
                    });
                    warnings.push(msg);
                    None
                }
            }
        };

        let finish_raw = cell_at(cells, mapping.finish);
        let finish_iso = if finish_raw.is_empty() {
            None
        } else {
            match parse_tabular_date(finish_raw, date_order) {
                Some(iso) => Some(iso),
                None => {
                    let msg = format!(
                        "Row {row_num} ({id}): Finish date \"{finish_raw}\" could not be parsed (detected date format: {fmt_note})."
                    );
                    diagnostics.push(TabularDiagnostic {
                        severity: "warning".to_string(),
                        code: "TABULAR_UNPARSEABLE_DATE".to_string(),
                        row: Some(row_num),
                        column: Some("Finish".to_string()),
                        message: msg.clone(),
                        suggestion: format!(
                            "Format dates consistently as {fmt_note} in Excel/CSV and re-import."
                        ),
                    });
                    warnings.push(msg);
                    None
                }
            }
        };

        let dur_raw = cell_at(cells, mapping.dur);
        let dur_val: Option<i64> = if !dur_raw.is_empty() {
            match parse_dur_cell(dur_raw, &unit, cal) {
                Ok(d) => Some(d),
                Err(e) => {
                    // Try deriving from start & finish if available
                    if let (Some(s), Some(f)) = (start_iso.as_deref(), finish_iso.as_deref())
                        && let Some(wd) = working_days_between(s, f, cal)
                    {
                        let msg = format!(
                            "Row {row_num} ({id}): {e}; derived {wd} working day(s) from Start and Finish."
                        );
                        diagnostics.push(TabularDiagnostic {
                            severity: "warning".to_string(),
                            code: "TABULAR_INVALID_DURATION".to_string(),
                            row: Some(row_num),
                            column: Some("Duration".to_string()),
                            message: msg.clone(),
                            suggestion: "Enter whole working days (for example 5 or 5d) in the Duration column."
                                .to_string(),
                        });
                        warnings.push(msg);
                        Some(wd)
                    } else {
                        let msg = format!("Row {row_num} ({id}): {e}; row skipped.");
                        refused.push(RefusedRow {
                            row: row_num,
                            id: id.clone(),
                            reason: e,
                        });
                        diagnostics.push(TabularDiagnostic {
                            severity: "warning".to_string(),
                            code: "TABULAR_INVALID_DURATION".to_string(),
                            row: Some(row_num),
                            column: Some("Duration".to_string()),
                            message: msg.clone(),
                            suggestion: "Enter whole working days (for example 5 or 5d) or provide both valid Start and Finish dates."
                                .to_string(),
                        });
                        warnings.push(msg);
                        None
                    }
                }
            }
        } else if let (Some(s), Some(f)) = (start_iso.as_deref(), finish_iso.as_deref()) {
            match working_days_between(s, f, cal) {
                Some(wd) => Some(wd),
                None => {
                    let msg = format!(
                        "Row {row_num} ({id}): Finish ({f}) is earlier than Start ({s}); row skipped."
                    );
                    refused.push(RefusedRow {
                        row: row_num,
                        id: id.clone(),
                        reason: "Finish date is earlier than Start date".to_string(),
                    });
                    diagnostics.push(TabularDiagnostic {
                        severity: "warning".to_string(),
                        code: "TABULAR_UNPARSEABLE_DATE".to_string(),
                        row: Some(row_num),
                        column: Some("Finish".to_string()),
                        message: msg.clone(),
                        suggestion: "Ensure Finish date is on or after Start date in Excel/CSV."
                            .to_string(),
                    });
                    warnings.push(msg);
                    None
                }
            }
        } else if start_iso.is_some() || finish_iso.is_some() {
            // Single date milestone
            Some(0)
        } else {
            let msg = format!(
                "Row {row_num} ({id}): missing Duration and Start/Finish dates; row skipped."
            );
            refused.push(RefusedRow {
                row: row_num,
                id: id.clone(),
                reason: "missing duration and dates".to_string(),
            });
            diagnostics.push(TabularDiagnostic {
                severity: "warning".to_string(),
                code: "TABULAR_MISSING_DURATION_AND_DATES".to_string(),
                row: Some(row_num),
                column: Some("Duration".to_string()),
                message: msg.clone(),
                suggestion: "Provide a Duration or Start/Finish dates for every activity row."
                    .to_string(),
            });
            warnings.push(msg);
            None
        };

        let Some(dur) = dur_val else {
            continue;
        };

        let pct = match parse_pct_cell(cell_at(cells, mapping.pct)) {
            Ok(p) => p,
            Err(e) => {
                let msg = format!("Row {row_num} ({id}): % Complete {e}; ignored.");
                diagnostics.push(TabularDiagnostic {
                    severity: "warning".to_string(),
                    code: "TABULAR_INVALID_PCT".to_string(),
                    row: Some(row_num),
                    column: Some("% Complete".to_string()),
                    message: msg.clone(),
                    suggestion:
                        "Use a number from 0 to 100 (or 0% to 100%) in the % Complete column."
                            .to_string(),
                });
                warnings.push(msg);
                None
            }
        };

        seen.insert(id.clone(), row_num);
        let wbs_raw = cell_at(cells, mapping.wbs);
        kept.push(KeptExt {
            row: row_num,
            id,
            name,
            dur,
            cal: cal.to_string(),
            wbs: if wbs_raw.is_empty() {
                None
            } else {
                Some(wbs_raw.to_string())
            },
            start: start_iso.or(finish_iso.clone()),
            finish: finish_iso,
            pct,
            preds_raw: cell_at(cells, mapping.preds).to_string(),
            links: Vec::new(),
        });
    }

    if kept.is_empty() {
        return TabularAnalyzeResult {
            ok: false,
            needs_mapping: true,
            error: Some(format!(
                "No readable activity rows found ({} row(s) skipped).",
                refused.len()
            )),
            header_row: hdr_idx + 1,
            headers,
            sample_rows,
            mapping,
            unit,
            unknown_columns,
            detected_date_format,
            title,
            day0: None,
            horizon: 0,
            makespan: None,
            finish: None,
            row_count: n_rows,
            activities: Vec::new(),
            skipped_rows: refused,
            dropped_links: Vec::new(),
            diagnostics,
            warnings,
        };
    }

    let ids: HashSet<String> = kept.iter().map(|k| k.id.clone()).collect();
    let lower_ids: HashMap<String, String> = kept
        .iter()
        .map(|k| (k.id.to_ascii_lowercase(), k.id.clone()))
        .collect();
    let gone: HashSet<String> = refused
        .iter()
        .filter(|r| !r.id.is_empty())
        .map(|r| r.id.clone())
        .collect();
    let lower_gone: HashMap<String, String> = gone
        .iter()
        .map(|id| (id.to_ascii_lowercase(), id.clone()))
        .collect();

    let mut dropped_links: Vec<DroppedLink> = Vec::new();
    for k in &mut kept {
        let mut links: Vec<TabularPred> = Vec::new();
        for raw in k.preds_raw.split([',', ';', '\n']) {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                continue;
            }
            match parse_one_pred(trimmed, &k.id, &ids, &lower_ids) {
                Ok(p) => {
                    if !links.iter().any(|l| l.id == p.id) {
                        links.push(p);
                    }
                }
                Err(reason) => {
                    let final_reason = if reason == "to itself" {
                        "self-link (cannot depend on itself)"
                    } else if parse_one_pred(trimmed, &k.id, &gone, &lower_gone).is_ok() {
                        "references a skipped row"
                    } else {
                        "unknown activity ID or invalid predecessor syntax"
                    };
                    let msg = format!(
                        "Row {} ({}): bad predecessor \"{trimmed}\" ignored ({final_reason}).",
                        k.row, k.id
                    );
                    dropped_links.push(DroppedLink {
                        row: k.row,
                        id: k.id.clone(),
                        link: trimmed.to_string(),
                        reason: final_reason.to_string(),
                    });
                    diagnostics.push(TabularDiagnostic {
                        severity: "warning".to_string(),
                        code: "TABULAR_BAD_PREDECESSOR".to_string(),
                        row: Some(k.row),
                        column: Some("Predecessors".to_string()),
                        message: msg.clone(),
                        suggestion: "Use P6/MSP predecessor syntax like A10, A10FS+2, or A10SS-1 referencing an existing Activity ID."
                            .to_string(),
                    });
                    warnings.push(msg);
                }
            }
        }
        k.links = links;
    }

    let file_start: Option<String> = kept
        .iter()
        .filter_map(|k| k.start.as_deref())
        .min()
        .map(ToOwned::to_owned);
    let day0 = opts
        .start
        .as_deref()
        .or(file_start.as_deref())
        .or(opts.today.as_deref())
        .unwrap_or("2026-01-05")
        .to_string();

    let mut activities: Vec<TabularActivityExt> = kept
        .iter()
        .map(|k| {
            let cstr = k.start.as_deref().and_then(|s| {
                let d = civil_diff(&day0, s);
                if d > 0 {
                    Some(TabularCstr {
                        ctype: "SNET".to_string(),
                        day: d,
                    })
                } else {
                    None
                }
            });
            TabularActivityExt {
                id: k.id.clone(),
                name: k.name.clone(),
                dur: k.dur,
                preds: k.links.clone(),
                cal: k.cal.clone(),
                wbs: k.wbs.clone(),
                cstr,
                pct: k.pct,
                start: k.start.clone(),
                finish: k.finish.clone(),
            }
        })
        .collect();

    // Detect and break circular links so CPM can run cleanly
    for _ in 0..activities.len() {
        let plain: Vec<TabularActivity> = activities
            .iter()
            .map(|a| TabularActivity {
                id: a.id.clone(),
                name: a.name.clone(),
                dur: a.dur,
                preds: a.preds.clone(),
                cal: a.cal.clone(),
                wbs: a.wbs.clone(),
                cstr: a.cstr.clone(),
            })
            .collect();
        let Some(cyc) = find_cycle(&plain) else {
            break;
        };
        let target_id = cyc[0].clone();
        let pred_id = cyc[cyc.len() - 1].clone();
        if let Some(a) = activities.iter_mut().find(|x| x.id == target_id) {
            a.preds.retain(|l| l.id != pred_id);
        }
        let mut loop_chain = cyc.clone();
        loop_chain.push(target_id.clone());
        let chain_str = loop_chain.join(" -> ");
        let row_num = kept.iter().find(|k| k.id == target_id).map_or(0, |k| k.row);
        let msg = format!(
            "Row {row_num} ({target_id}): circular link to {pred_id} removed to break loop {chain_str}."
        );
        dropped_links.push(DroppedLink {
            row: row_num,
            id: target_id.clone(),
            link: pred_id,
            reason: format!("closes circular loop {chain_str}"),
        });
        diagnostics.push(TabularDiagnostic {
            severity: "warning".to_string(),
            code: "TABULAR_CIRCULAR_LINK".to_string(),
            row: Some(row_num),
            column: Some("Predecessors".to_string()),
            message: msg.clone(),
            suggestion: "Break the circular logic loop in Excel/CSV or open Logic Check (F21) to review predecessor links."
                .to_string(),
        });
        warnings.push(msg);
    }

    let sum_dur: i64 = activities
        .iter()
        .map(|a| a.dur + a.preds.iter().map(|l| l.lag.max(0)).sum::<i64>())
        .sum();
    let max_cstr: i64 = activities
        .iter()
        .filter_map(|a| a.cstr.as_ref().map(|c| c.day))
        .max()
        .unwrap_or(0);
    let horizon = max_cstr + ((sum_dur as f64) * 7.0 / 5.0).ceil() as i64 + 30;
    let wd0 = weekday_mon0(parse_iso_days(&day0).unwrap_or(0));
    let makespan = if !activities.is_empty() {
        let mut cals = vec![
            Calendar::new(
                "wd5",
                "5-day week",
                [true, true, true, true, true, false, false],
                wd0,
                horizon as i32,
            ),
            Calendar::new(
                "all7",
                "24/7",
                [true, true, true, true, true, true, true],
                wd0,
                horizon as i32,
            ),
        ];
        if activities.iter().any(|a| a.cal == "wd6") {
            cals.push(Calendar::new(
                "wd6",
                "6-day week",
                [true, true, true, true, true, true, false],
                wd0,
                horizon as i32,
            ));
        }
        let cpm_acts: Vec<CpmActivity> = activities
            .iter()
            .map(|a| CpmActivity {
                id: a.id.clone(),
                dur: a.dur,
                cal: Some(a.cal.clone()),
                preds: a
                    .preds
                    .iter()
                    .map(|l| {
                        let lt = match l.link_type.as_str() {
                            "SS" => LinkType::Ss,
                            "FF" => LinkType::Ff,
                            "SF" => LinkType::Sf,
                            _ => LinkType::Fs,
                        };
                        CpmLink {
                            id: l.id.clone(),
                            kind: lt,
                            lag: l.lag,
                        }
                    })
                    .collect(),
                req: Vec::new(),
            })
            .collect();
        let proj = CpmProject {
            horizon: horizon as i32,
            default_cal: "wd5".to_string(),
            calendars: cals,
            resources: Vec::new(),
            activities: cpm_acts,
        };
        solvarium_cpm::solve_cpm(&proj).ok().map(|r| r.makespan)
    } else {
        None
    };
    let finish = makespan.map(|ms| add_civil_days(&day0, (ms - 1).max(0)));

    TabularAnalyzeResult {
        ok: true,
        needs_mapping: false,
        error: None,
        header_row: hdr_idx + 1,
        headers,
        sample_rows,
        mapping,
        unit,
        unknown_columns,
        detected_date_format,
        title,
        day0: Some(day0),
        horizon,
        makespan,
        finish,
        row_count: n_rows,
        activities,
        skipped_rows: refused,
        dropped_links,
        diagnostics,
        warnings,
    }
}
