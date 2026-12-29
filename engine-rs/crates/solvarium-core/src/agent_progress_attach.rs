//! Progress attachment spreadsheet reader & parser
//! (port of `app/src/agent/progressAttach.ts`).
//!
//! Pure, zero-panic, zero external deps.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ProgressRow {
    pub id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pct: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub start: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub finish: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub remain: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub qty: Option<f64>,
    #[serde(rename = "qtyTotal", skip_serializing_if = "Option::is_none")]
    pub qty_total: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub steps: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ProgressGridResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rows: Option<Vec<ProgressRow>>,
    #[serde(rename = "statusDate", skip_serializing_if = "Option::is_none")]
    pub status_date: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub request: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub columns: Option<BTreeMap<String, String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

const SCHEDULE_COLS: &[&str] = &[
    "duration",
    "original duration",
    "predecessors",
    "predecessor",
    "successors",
    "baseline start",
];

const COL_GROUPS: &[(&str, &[&str])] = &[
    (
        "id",
        &[
            "id",
            "activity id",
            "task id",
            "activity",
            "task",
            "task code",
        ],
    ),
    (
        "pct",
        &[
            "proposed %",
            "pct",
            "percent",
            "%",
            "percent complete",
            "% complete",
            "physical %",
            "physical % complete",
            "progress",
            "progress %",
        ],
    ),
    (
        "start",
        &["actual start", "act start", "actstart", "start", "started"],
    ),
    (
        "finish",
        &[
            "actual finish",
            "act finish",
            "actfinish",
            "finish",
            "finished",
        ],
    ),
    (
        "remain",
        &[
            "remaining",
            "remain",
            "remaining duration",
            "remaining days",
            "rem dur",
        ],
    ),
    (
        "qty",
        &[
            "installed",
            "installed qty",
            "qty installed",
            "installed quantity",
            "quantity installed",
            "qty done",
            "done qty",
            "cumulative qty",
            "cum qty",
            "qty to date",
        ],
    ),
    (
        "qtyTotal",
        &[
            "total qty",
            "total quantity",
            "planned qty",
            "budget qty",
            "scope qty",
        ],
    ),
    (
        "steps",
        &[
            "steps done",
            "steps complete",
            "completed steps",
            "step done",
        ],
    ),
];

fn norm_header(v: &Value) -> String {
    let raw = value_to_string(v);
    let mut out = String::with_capacity(raw.len());
    let mut prev_space = true;
    for ch in raw.chars() {
        let lo = ch.to_ascii_lowercase();
        if lo.is_ascii_alphanumeric() || lo == '%' {
            out.push(lo);
            prev_space = false;
        } else if !prev_space {
            out.push(' ');
            prev_space = true;
        }
    }
    out.trim().to_string()
}

fn value_to_string(v: &Value) -> String {
    match v {
        Value::Null => String::new(),
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        Value::Bool(b) => b.to_string(),
        _ => String::new(),
    }
}

/// Convert Excel 1900-system serial date to `YYYY-MM-DD` (matching `serialToIso` in `xlsxGantt.ts`).
#[must_use]
pub fn serial_to_iso(serial: f64) -> String {
    // 1899-12-30 UTC in Unix days is -25569
    let days = serial.floor() as i64 - 25569;
    civil_from_days(days)
}

fn civil_from_days(z: i64) -> String {
    // Howard Hinnant's civil-from-days algorithm (UTC, proleptic Gregorian)
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = y + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}")
}

fn is_dmy(s: &str) -> bool {
    let parts: Vec<&str> = s.split(['/', '.', '-']).collect();
    if parts.len() != 3 {
        return false;
    }
    (1..=2).contains(&parts[0].len())
        && parts[0].bytes().all(|b| b.is_ascii_digit())
        && (1..=2).contains(&parts[1].len())
        && parts[1].bytes().all(|b| b.is_ascii_digit())
        && (2..=4).contains(&parts[2].len())
        && parts[2].bytes().all(|b| b.is_ascii_digit())
}

/// Convert a spreadsheet cell (`ISO`, `DD/MM/YYYY`, or Excel serial) to `dd/mm/yyyy` or `""`.
#[must_use]
pub fn cell_date(v: &Value) -> String {
    if v.is_null() {
        return String::new();
    }
    if let Some(n) = v.as_f64()
        && n.is_finite()
        && n > 20000.0
        && n < 80000.0
    {
        let iso = serial_to_iso(n);
        return format!("{}/{}/{}", &iso[8..10], &iso[5..7], &iso[0..4]);
    }
    let s = value_to_string(v);
    let s = s.trim();
    if s.is_empty() {
        return String::new();
    }
    let b = s.as_bytes();
    if b.len() >= 10
        && b[0..4].iter().all(u8::is_ascii_digit)
        && b[4] == b'-'
        && b[5..7].iter().all(u8::is_ascii_digit)
        && b[7] == b'-'
        && b[8..10].iter().all(u8::is_ascii_digit)
    {
        return format!("{}/{}/{}", &s[8..10], &s[5..7], &s[0..4]);
    }
    if is_dmy(s) {
        s.to_string()
    } else {
        String::new()
    }
}

fn parse_num(v: &Value) -> Option<f64> {
    if let Some(n) = v.as_f64() {
        return n.is_finite().then_some(n);
    }
    let raw = value_to_string(v);
    let s = raw.trim().strip_suffix('%').unwrap_or(raw.trim());
    if s.is_empty() {
        return None;
    }
    s.parse::<f64>().ok().filter(|n| n.is_finite())
}

fn find_header(grid: &[Vec<Value>]) -> Option<(usize, BTreeMap<&'static str, usize>)> {
    for (i, row) in grid.iter().take(30).enumerate() {
        let h: Vec<String> = row.iter().map(norm_header).collect();
        if h.iter().any(|c| SCHEDULE_COLS.contains(&c.as_str())) {
            return None;
        }
        let mut col = BTreeMap::new();
        for &(k, names) in COL_GROUPS {
            if let Some(at) = names
                .iter()
                .find_map(|name| h.iter().position(|c| c == name))
            {
                col.insert(k, at);
            }
        }
        if col.contains_key("id")
            && ["pct", "start", "finish", "remain", "qty", "steps"]
                .iter()
                .any(|k| col.contains_key(k))
        {
            return Some((i, col));
        }
    }
    None
}

fn extract_status_date(grid: &[Vec<Value>]) -> String {
    for row in grid {
        for (j, cell) in row.iter().enumerate() {
            let c = value_to_string(cell);
            let t = c.trim();
            let lo = t.to_ascii_lowercase();
            if let Some(rest) = lo.strip_prefix('#') {
                let rest = rest.trim_start();
                if let Some(after_round) = rest.strip_prefix("round:") {
                    let date_part = after_round.trim_start();
                    if date_part.len() >= 10 {
                        let d = cell_date(&Value::String(date_part[..10].to_string()));
                        if !d.is_empty() {
                            return d;
                        }
                    }
                }
            }
            let stripped = lo.trim_end_matches(':').trim_end();
            if matches!(stripped, "status date" | "data date" | "as of" | "as at")
                && let Some(next_cell) = row.get(j + 1)
            {
                let d = cell_date(next_cell);
                if !d.is_empty() {
                    return d;
                }
            }
        }
    }
    String::new()
}

fn sanitize_name(name: &str) -> String {
    let mut s = String::with_capacity(name.len());
    let mut in_bad = false;
    for ch in name.chars() {
        if ch.is_ascii_alphanumeric() || matches!(ch, '_' | ' ' | '.' | '(' | ')' | '-') {
            s.push(ch);
            in_bad = false;
        } else if !in_bad {
            s.push(' ');
            in_bad = true;
        }
    }
    // Case-insensitive replace "progress" -> "return"
    let mut out = String::with_capacity(s.len());
    let lower = s.to_ascii_lowercase();
    let mut i = 0;
    while i < s.len() {
        if lower[i..].starts_with("progress") {
            out.push_str("return");
            i += 8;
        } else {
            let cl = s[i..].chars().next().map_or(1, char::len_utf8);
            out.push_str(&s[i..i + cl]);
            i += cl;
        }
    }
    out.trim().to_string()
}

fn fmt_opt_f64(v: Option<f64>) -> String {
    match v {
        None => String::new(),
        Some(x) if x.fract() == 0.0 => format!("{}", x as i64),
        Some(x) => format!("{x}"),
    }
}

/// Extract progress update rows and chat request from a 2D spreadsheet grid.
#[must_use]
pub fn progress_from_grid(grid: &[Vec<Value>], name: &str) -> ProgressGridResult {
    let Some((head_idx, col)) = find_header(grid) else {
        return ProgressGridResult {
            ok: false,
            rows: None,
            status_date: None,
            request: None,
            columns: None,
            reason: Some(
                "no progress table (an id column and a %, start, finish or remaining column)"
                    .into(),
            ),
        };
    };

    let mut rows = Vec::new();
    let id_col = col["id"];
    for r in grid.iter().skip(head_idx + 1) {
        let id = r
            .get(id_col)
            .map(value_to_string)
            .unwrap_or_default()
            .trim()
            .to_string();
        if id.is_empty() || id.starts_with('#') {
            continue;
        }
        let mut row = ProgressRow {
            id,
            pct: None,
            start: None,
            finish: None,
            remain: None,
            qty: None,
            qty_total: None,
            steps: None,
        };
        let mut has_data = false;
        if let Some(&c) = col.get("pct")
            && let Some(v) = r.get(c).and_then(parse_num)
        {
            row.pct = Some(v);
            has_data = true;
        }
        if let Some(&c) = col.get("start") {
            let d = r.get(c).map(cell_date).unwrap_or_default();
            if !d.is_empty() {
                row.start = Some(d);
                has_data = true;
            }
        }
        if let Some(&c) = col.get("finish") {
            let d = r.get(c).map(cell_date).unwrap_or_default();
            if !d.is_empty() {
                row.finish = Some(d);
                has_data = true;
            }
        }
        if let Some(&c) = col.get("remain")
            && let Some(v) = r.get(c).and_then(parse_num)
        {
            row.remain = Some(v);
            has_data = true;
        }
        if let Some(&c) = col.get("qty")
            && let Some(v) = r.get(c).and_then(parse_num)
        {
            row.qty = Some(v);
            has_data = true;
        }
        if row.qty.is_some()
            && let Some(&c) = col.get("qtyTotal")
            && let Some(v) = r.get(c).and_then(parse_num)
        {
            row.qty_total = Some(v);
        }
        if let Some(&c) = col.get("steps") {
            let v = r
                .get(c)
                .map(value_to_string)
                .unwrap_or_default()
                .trim()
                .to_string();
            if !v.is_empty() {
                row.steps = Some(v);
                has_data = true;
            }
        }
        if has_data {
            rows.push(row);
        }
    }

    if rows.is_empty() {
        return ProgressGridResult {
            ok: false,
            rows: None,
            status_date: None,
            request: None,
            columns: None,
            reason: Some("the return reports no progress (every progress cell is empty)".into()),
        };
    }

    let sd = extract_status_date(grid);
    let safe = sanitize_name(name);
    let mut lines = Vec::with_capacity(rows.len() + 2);
    lines.push(format!(
        "Record progress{} from {safe}",
        if sd.is_empty() {
            String::new()
        } else {
            format!(" as of {sd}")
        }
    ));
    lines.push("id\tpct\tstart\tfinish\tremain".into());
    for r in &rows {
        lines.push(format!(
            "{}\t{}\t{}\t{}\t{}",
            r.id,
            fmt_opt_f64(r.pct),
            r.start.as_deref().unwrap_or(""),
            r.finish.as_deref().unwrap_or(""),
            fmt_opt_f64(r.remain),
        ));
    }
    let columns: BTreeMap<String, String> = col
        .iter()
        .map(|(&k, &idx)| {
            let txt = grid[head_idx]
                .get(idx)
                .map(value_to_string)
                .unwrap_or_default();
            (k.to_string(), txt)
        })
        .collect();

    ProgressGridResult {
        ok: true,
        rows: Some(rows),
        status_date: Some(sd),
        request: Some(lines.join("\n")),
        columns: Some(columns),
        reason: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn parses_progress_grid_and_dates() {
        assert_eq!(cell_date(&json!("2026-07-15")), "15/07/2026");
        assert_eq!(cell_date(&json!("15/07/2026")), "15/07/2026");
        let grid = vec![
            vec![json!("Status date"), json!("2026-07-20")],
            vec![
                json!("Activity ID"),
                json!("Proposed %"),
                json!("Actual Start"),
                json!("Remaining"),
            ],
            vec![json!("A10"), json!("65%"), json!("2026-07-01"), json!(4)],
            vec![json!("A20"), json!(""), json!(""), json!("")],
        ];
        let r = progress_from_grid(&grid, "weekly_progress.xlsx");
        assert!(r.ok);
        assert_eq!(r.status_date.as_deref(), Some("20/07/2026"));
        assert_eq!(r.rows.as_ref().unwrap().len(), 1);
        assert_eq!(r.rows.as_ref().unwrap()[0].pct, Some(65.0));
        assert!(r.request.unwrap().contains("from weekly_return.xlsx"));
    }
}
