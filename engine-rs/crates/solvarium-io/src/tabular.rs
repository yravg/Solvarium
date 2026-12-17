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
