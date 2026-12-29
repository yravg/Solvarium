//! Pure Rust port of `app/src/agent/progressFiles.ts`.
//!
//! Extracts progress-bearing lines from daily site reports (`progress_lines`),
//! prefixes unambiguous activity IDs (`with_ids`), extracts status dates from chat
//! messages (`msg_date`), and formats tab-separated progress requests (`request_of`).

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::agent_context_read::date_of;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProgressLineEntry {
    pub line: String,
    pub page: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProgressRequestRow {
    pub id: String,
    pub pct: String,
    pub start: String,
    pub finish: String,
    pub remain: String,
}

/// Convert `YYYY-MM-DD` to `DD/MM/YYYY`.
#[must_use]
pub fn dmy(iso: &str) -> String {
    if iso.is_ascii() && iso.len() >= 10 && iso.as_bytes()[4] == b'-' && iso.as_bytes()[7] == b'-' {
        format!("{}/{}/{}", &iso[8..10], &iso[5..7], &iso[0..4])
    } else {
        iso.to_string()
    }
}

fn words_padded(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    out.push(' ');
    let mut prev_space = true;
    for ch in s.chars() {
        let lo = ch.to_ascii_lowercase();
        if lo.is_ascii_alphanumeric() {
            out.push(lo);
            prev_space = false;
        } else if !prev_space {
            out.push(' ');
            prev_space = true;
        }
    }
    if !prev_space {
        out.push(' ');
    }
    out
}

/// Prefix a progress line with the activity ID if the line does not already contain
/// an activity ID and unambiguously matches one activity name (longest unique match, len > 3).
#[must_use]
pub fn with_ids(line: &str, project: Option<&Value>) -> String {
    let Some(acts) = project.and_then(|p| p.get("activities")).and_then(Value::as_array) else {
        return line.to_string();
    };
    let w = words_padded(line);
    for a in acts {
        let id = match a.get("id") {
            Some(Value::String(s)) => s.clone(),
            Some(Value::Number(n)) => n.to_string(),
            _ => continue,
        };
        if !id.is_empty() && w.contains(&format!(" {} ", id.to_lowercase())) {
            return line.to_string();
        }
    }
    let mut hits: Vec<(usize, String)> = Vec::new();
    for a in acts {
        let Some(name) = a.get("name").and_then(Value::as_str) else {
            continue;
        };
        if name.chars().count() <= 3 {
            continue;
        }
        let nw = words_padded(name);
        if nw.len() > 2 && w.contains(&nw) {
            let id = match a.get("id") {
                Some(Value::String(s)) => s.clone(),
                Some(Value::Number(n)) => n.to_string(),
                _ => continue,
            };
            hits.push((nw.len(), id));
        }
    }
    hits.sort_by_key(|a| std::cmp::Reverse(a.0));
    if !hits.is_empty() && (hits.len() == 1 || hits[0].0 > hits[1].0) {
        format!("{} {line}", hits[0].1)
    } else {
        line.to_string()
    }
}

fn is_unit(w: &str) -> bool {
    matches!(
        w,
        "m3" | "m2"
            | "m"
            | "lm"
            | "km"
            | "t"
            | "ton"
            | "tons"
            | "tonne"
            | "tonnes"
            | "kg"
            | "no"
            | "nos"
            | "pcs"
            | "unit"
            | "units"
            | "joint"
            | "joints"
            | "ea"
    )
}

fn has_progress_cue(line: &str) -> bool {
    let lo = line.to_ascii_lowercase();
    let tokens: Vec<&str> = lo
        .split(|c: char| !c.is_ascii_alphanumeric() && c != '%' && c != '.' && c != '/')
        .filter(|s| !s.is_empty())
        .collect();
    for tok in &tokens {
        if matches!(
            *tok,
            "start"
                | "started"
                | "starts"
                | "finish"
                | "finished"
                | "finishes"
                | "complete"
                | "completed"
                | "completes"
                | "remain"
                | "remaining"
        ) {
            return true;
        }
        if tok.ends_with('%') && tok.len() > 1 && tok[..tok.len() - 1].parse::<f64>().is_ok() {
            return true;
        }
    }
    if line.contains('%') {
        let bytes = line.as_bytes();
        for (i, &b) in bytes.iter().enumerate() {
            if b == b'%' {
                let mut j = i;
                while j > 0 && bytes[j - 1].is_ascii_whitespace() {
                    j -= 1;
                }
                if j > 0 && bytes[j - 1].is_ascii_digit() {
                    return true;
                }
            }
        }
    }
    // Quantity cue: "<num> of <num> <unit>" or "<num>/<num> <unit>"
    find_qty_ratio(&lo).is_some()
}

fn find_qty_ratio(s: &str) -> Option<(usize, usize, f64, f64, String, String, String)> {
    let bytes = s.as_bytes();
    let n = bytes.len();
    let mut i = 0;
    while i < n {
        if bytes[i].is_ascii_digit() && (i == 0 || !bytes[i - 1].is_ascii_alphanumeric()) {
            let start = i;
            while i < n && (bytes[i].is_ascii_digit() || bytes[i] == b'.') {
                i += 1;
            }
            let num1_str = &s[start..i];
            let mut j = i;
            while j < n && bytes[j].is_ascii_whitespace() {
                j += 1;
            }
            let sep_ok = if s[j..].to_ascii_lowercase().starts_with("of")
                && s.as_bytes().get(j + 2).is_none_or(|b| !b.is_ascii_alphanumeric())
            {
                j += 2;
                true
            } else if bytes.get(j) == Some(&b'/') {
                j += 1;
                true
            } else {
                false
            };
            if sep_ok {
                while j < n && bytes[j].is_ascii_whitespace() {
                    j += 1;
                }
                let n2_start = j;
                while j < n && (bytes[j].is_ascii_digit() || bytes[j] == b'.') {
                    j += 1;
                }
                let num2_str = &s[n2_start..j];
                if !num2_str.is_empty() {
                    while j < n && bytes[j].is_ascii_whitespace() {
                        j += 1;
                    }
                    let u_start = j;
                    while j < n && bytes[j].is_ascii_alphanumeric() {
                        j += 1;
                    }
                    let unit = &s[u_start..j];
                    if is_unit(&unit.to_ascii_lowercase())
                        && let (Ok(v1), Ok(v2)) = (num1_str.parse::<f64>(), num2_str.parse::<f64>()) {
                            return Some((
                                start,
                                j,
                                v1,
                                v2,
                                num1_str.to_string(),
                                num2_str.to_string(),
                                unit.to_string(),
                            ));
                        }
                }
            }
        } else {
            i += 1;
        }
    }
    None
}

fn has_dmy_date(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() < 10 {
        return false;
    }
    for i in 0..=b.len() - 10 {
        if b[i].is_ascii_digit()
            && b[i + 1].is_ascii_digit()
            && b[i + 2] == b'/'
            && b[i + 3].is_ascii_digit()
            && b[i + 4].is_ascii_digit()
            && b[i + 5] == b'/'
            && b[i + 6].is_ascii_digit()
            && b[i + 7].is_ascii_digit()
            && b[i + 8].is_ascii_digit()
            && b[i + 9].is_ascii_digit()
        {
            return true;
        }
    }
    false
}

fn replace_dates_with_dmy(line: &str) -> String {
    let mut out = String::with_capacity(line.len() + 8);
    let bytes = line.as_bytes();
    let n = bytes.len();
    let mut i = 0;
    while i < n {
        // Try ISO YYYY-MM-DD or numeric DD/MM/YYYY or DD.MM.YYYY
        if bytes[i].is_ascii_digit() && (i == 0 || !bytes[i - 1].is_ascii_alphanumeric()) {
            let mut j = i;
            while j < n && (bytes[j].is_ascii_digit() || matches!(bytes[j], b'-' | b'/' | b'.')) {
                j += 1;
            }
            let cand = &line[i..j];
            if cand.len() >= 8 && (cand.contains('-') || cand.contains('/') || cand.contains('.'))
                && let Some(iso) = date_of(cand) {
                    out.push_str(&dmy(&iso));
                    i = j;
                    continue;
                }
        }
        let ch = line[i..].chars().next().unwrap_or('\0');
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

/// Extract progress-reporting lines from a daily report text (supporting `[page N]` markers).
#[must_use]
pub fn progress_lines(text: &str) -> Vec<ProgressLineEntry> {
    let mut out = Vec::new();
    let mut page: Option<u32> = None;

    for raw_line in text.split('\n') {
        let trimmed = raw_line.trim();
        if let Some(inner) = trimmed.strip_prefix("[page ").and_then(|s| s.strip_suffix(']'))
            && let Ok(p) = inner.parse::<u32>() {
                page = Some(p);
                continue;
            }
        for sub in trimmed.split(';') {
            let t = sub.trim();
            if t.is_empty() || !has_progress_cue(t) {
                continue;
            }
            let mut line = replace_dates_with_dmy(t);
            if !line.contains('%')
                && let Some((a, b, v1, v2, s1, s2, u)) = find_qty_ratio(&line)
                    && v2 > 0.0 && v1 >= 0.0 {
                        let pc = ((v1 / v2) * 100.0).clamp(0.0, 100.0);
                        let pc_round = (pc * 10.0).round() / 10.0;
                        let pc_str = if pc_round.fract().abs() < f64::EPSILON {
                            format!("{}", pc_round as i64)
                        } else {
                            format!("{pc_round}")
                        };
                        let repl = format!("{pc_str}% ({s1} of {s2} {u})");
                        line = format!("{}{}{}", &line[..a], repl, &line[b..]);
                    }
            if has_dmy_date(&line) || line.contains('%') || line.to_ascii_lowercase().contains("remain") {
                out.push(ProgressLineEntry { line, page });
            }
        }
    }
    out
}

/// Format a tab-separated `Record progress` request body.
#[must_use]
pub fn request_of(status_date: &str, msg: &str, rows: &[ProgressRequestRow]) -> String {
    let full = msg
        .to_ascii_lowercase()
        .split(|c: char| !c.is_ascii_alphanumeric())
        .any(|w| w == "full");
    let mut lines = Vec::with_capacity(rows.len() + 2);
    lines.push(format!(
        "Record progress{}{}",
        if status_date.is_empty() {
            String::new()
        } else {
            format!(" as of {status_date}")
        },
        if full { " full" } else { "" }
    ));
    lines.push("id\tpct\tstart\tfinish\tremain".to_string());
    for r in rows {
        lines.push(format!(
            "{}\t{}\t{}\t{}\t{}",
            r.id, r.pct, r.start, r.finish, r.remain
        ));
    }
    lines.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn extracts_progress_lines_and_prefixes_ids() {
        let report = "[page 2]\nFoundation concrete 120 of 300 m3\nSteel erection started 2025-02-10";
        let lines = progress_lines(report);
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[0].page, Some(2));
        assert!(lines[0].line.contains("40% (120 of 300 m3)"));
        assert!(lines[1].line.contains("10/02/2025"));

        let proj = json!({
            "activities": [
                { "id": "A10", "name": "Foundation concrete" },
                { "id": "A20", "name": "Steel erection" }
            ]
        });
        assert_eq!(
            with_ids("Foundation concrete 40%", Some(&proj)),
            "A10 Foundation concrete 40%"
        );
        assert_eq!(
            with_ids("A10 Foundation concrete 40%", Some(&proj)),
            "A10 Foundation concrete 40%"
        );
    }
}
