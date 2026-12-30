//! Declarative import templates for Excel task tables (port of `app/src/io/xlsxTemplates.ts`).

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::date::days_from_civil;

const DATE1904_OFFSET: f64 = 1462.0;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HeaderFingerprint {
    pub row: usize,
    pub headers: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ImportTemplateSpec {
    pub id: String,
    pub name: String,
    pub version: u32,
    pub builtin: bool,
    pub required: Vec<String>,
    #[serde(rename = "indentWbs")]
    pub indent_wbs: bool,
}

/// Normalize a spreadsheet header string (lowercase alphanumeric words).
pub fn norm_header(h: &str) -> String {
    let mut out = String::new();
    let mut last_sp = true;
    for ch in h.chars() {
        let low = ch.to_ascii_lowercase();
        if low.is_ascii_alphanumeric() {
            out.push(low);
            last_sp = false;
        } else if !last_sp {
            out.push(' ');
            last_sp = true;
        }
    }
    out.trim().to_owned()
}

/// Built-in P6 activity table export template metadata.
pub fn builtin_templates() -> Vec<ImportTemplateSpec> {
    vec![ImportTemplateSpec {
        id: "p6-activity-table".into(),
        name: "P6 activity table export".into(),
        version: 1,
        builtin: true,
        required: vec!["id".into(), "start".into(), "finish".into()],
        indent_wbs: true,
    }]
}

fn month_index(m: &str) -> Option<u32> {
    if m.len() < 3 {
        return None;
    }
    match m[..3].to_ascii_lowercase().as_str() {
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

fn iso_to_serial(y: i32, m: u32, d: u32) -> f64 {
    (days_from_civil(y, m, d) + 25_569) as f64
}

/// Parse text date (`1-Jan-27`, `01 Jan 2027`, `2027-01-01`) into 1900-system Excel serial.
pub fn parse_text_date(s: &str) -> Option<f64> {
    let t = s.trim();
    if t.len() >= 10
        && t.as_bytes()[4] == b'-'
        && t.as_bytes()[7] == b'-'
        && let (Ok(y), Ok(m), Ok(d)) = (
            t[0..4].parse::<i32>(),
            t[5..7].parse::<u32>(),
            t[8..10].parse::<u32>(),
        )
    {
        return Some(iso_to_serial(y, m, d));
    }
    // DD-MMM-YY or DD MMM YYYY
    let parts: Vec<&str> = t
        .split(['-', '/', ' ', '.', ','])
        .filter(|p| !p.is_empty())
        .collect();
    if parts.len() == 3
        && let (Ok(d), Some(mi), Ok(y_raw)) = (
            parts[0].parse::<u32>(),
            month_index(parts[1]),
            parts[2].parse::<i32>(),
        )
    {
        let y = if parts[2].len() == 2 {
            2000 + y_raw
        } else {
            y_raw
        };
        return Some(iso_to_serial(y, mi, d));
    }
    None
}

/// Convert a cell value (number or P6 date text like `28-Oct-25 01:00*` / `28-Oct-25 A`) into an Excel serial.
pub fn cell_serial(v: &Value, date1904: bool) -> Option<f64> {
    if let Some(n) = v.as_f64() {
        let s = n + if date1904 { DATE1904_OFFSET } else { 0.0 };
        return (s > 20_000.0).then_some(s);
    }
    let raw = v.as_str()?;
    let trimmed = raw
        .trim()
        .trim_end_matches(|c: char| c == '*' || c == 'A' || c.is_ascii_whitespace());
    // Check optional HH:MM time suffix
    if let Some((date_part, time_part)) = trimmed.rsplit_once([' ', 'T'])
        && let Some((hh, mm)) = time_part.split_once(':')
        && let (Ok(h), Ok(m)) = (hh.parse::<u32>(), mm.parse::<u32>())
        && let Some(date) = parse_text_date(date_part)
    {
        return Some(date + (f64::from(h * 60 + m)) / 1440.0);
    }
    parse_text_date(trimmed)
}

/// Fingerprint of the first header-looking row: sorted normalized header texts.
pub fn header_fingerprint(
    rows: &BTreeMap<usize, BTreeMap<usize, Value>>,
    max_row: usize,
) -> Option<HeaderFingerprint> {
    for r in 1..=max_row {
        let Some(cells) = rows.get(&r) else {
            continue;
        };
        let mut strs: Vec<String> = cells
            .values()
            .filter_map(Value::as_str)
            .map(norm_header)
            .filter(|s| !s.is_empty())
            .collect();
        if strs.len() >= 3 && strs.len() + 1 >= cells.len() {
            strs.sort();
            return Some(HeaderFingerprint {
                row: r,
                headers: strs.join("|"),
            });
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn parses_p6_dates_and_header_fingerprints() {
        assert_eq!(norm_header("Activity % Complete!"), "activity complete");
        let s = cell_serial(&json!("28-Oct-25 06:00*"), false).expect("serial");
        assert!((s - (iso_to_serial(2025, 10, 28) + 0.25)).abs() < 1e-9);
        assert_eq!(cell_serial(&json!(46000.0), true), Some(47462.0));

        let mut rows = BTreeMap::new();
        let mut r1 = BTreeMap::new();
        r1.insert(1, json!("Activity ID"));
        r1.insert(2, json!("Activity Name"));
        r1.insert(3, json!("Start"));
        r1.insert(4, json!("Finish"));
        rows.insert(1, r1);
        let fp = header_fingerprint(&rows, 60).expect("fp");
        assert_eq!(fp.row, 1);
        assert_eq!(fp.headers, "activity id|activity name|finish|start");
    }
}
