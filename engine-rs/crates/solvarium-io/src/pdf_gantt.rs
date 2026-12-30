use std::collections::HashSet;

use serde::{Deserialize, Serialize};

use crate::date::{civil_from_days, days_from_civil};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PdfGanttRow {
    pub id: String,
    pub name: String,
    pub dur: u32,
    pub start: String,
    pub finish: String,
    pub page: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PdfGanttRowsResult {
    pub rows: Vec<PdfGanttRow>,
    pub pages: usize,
}

fn month_num(s: &str) -> Option<u32> {
    match s.to_ascii_lowercase().as_str() {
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

fn valid_iso(y: i32, m: u32, d: u32) -> Option<String> {
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    let days = days_from_civil(y, m, d);
    let (cy, cm, cd) = civil_from_days(days);
    if cy == y && cm == m && cd == d {
        Some(format!("{y:04}-{m:02}-{d:02}"))
    } else {
        None
    }
}

fn parse_date_iso(raw: &str) -> Option<String> {
    let mut t = raw.trim();
    if let Some(stripped) = t.strip_suffix('*') {
        t = stripped.trim_end();
    } else if let Some(stripped) = t.strip_suffix('A')
        && stripped.ends_with(|c: char| c.is_ascii_digit() || c.is_ascii_whitespace())
    {
        t = stripped.trim_end();
    }

    // YYYY-MM-DD
    if t.len() == 10 && t.as_bytes()[4] == b'-' && t.as_bytes()[7] == b'-' {
        let y: i32 = t[0..4].parse().ok()?;
        let m: u32 = t[5..7].parse().ok()?;
        let d: u32 = t[8..10].parse().ok()?;
        return valid_iso(y, m, d);
    }

    // DD/MM/YYYY
    let slash_parts: Vec<&str> = t.split('/').collect();
    if slash_parts.len() == 3
        && slash_parts[2].len() == 4
        && let (Ok(d), Ok(m), Ok(y)) = (
            slash_parts[0].parse::<u32>(),
            slash_parts[1].parse::<u32>(),
            slash_parts[2].parse::<i32>(),
        )
    {
        return valid_iso(y, m, d);
    }

    // D-Mon-YY or DD Mon YYYY or DD/Mon/YYYY
    let parts: Vec<&str> = t.split(['-', '/', ' ']).filter(|p| !p.is_empty()).collect();
    if parts.len() == 3
        && parts[1].len() == 3
        && let (Ok(d), Some(m), Ok(mut y)) = (
            parts[0].parse::<u32>(),
            month_num(parts[1]),
            parts[2].parse::<i32>(),
        )
    {
        if parts[2].len() == 2 {
            y += 2000;
        }
        if parts[2].len() == 2 || parts[2].len() == 4 {
            return valid_iso(y, m, d);
        }
    }
    None
}

fn is_activity_id(tok: &str) -> bool {
    let b = tok.as_bytes();
    let mut i = 0;
    while i < b.len() && b[i].is_ascii_uppercase() {
        i += 1;
    }
    if i == 0 || i > 6 {
        return false;
    }
    if i < b.len() && matches!(b[i], b'-' | b'_' | b'.') {
        i += 1;
    }
    let d1_start = i;
    while i < b.len() && b[i].is_ascii_digit() {
        i += 1;
    }
    let d1 = i - d1_start;
    if d1 == 0 || d1 > 6 {
        return false;
    }
    if i < b.len() && matches!(b[i], b'-' | b'.') {
        i += 1;
        let d2_start = i;
        while i < b.len() && b[i].is_ascii_digit() {
            i += 1;
        }
        let d2 = i - d2_start;
        if d2 == 0 || d2 > 4 {
            return false;
        }
    }
    i == b.len()
}

fn is_embedded_activity_id(tok: &str) -> bool {
    let b = tok.as_bytes();
    let mut i = 0;
    while i < b.len() && b[i].is_ascii_uppercase() {
        i += 1;
    }
    if i == 0 || i > 6 {
        return false;
    }
    if i < b.len() && matches!(b[i], b'-' | b'_' | b'.') {
        i += 1;
    }
    let d_start = i;
    while i < b.len() && b[i].is_ascii_digit() {
        i += 1;
    }
    let d = i - d_start;
    (3..=6).contains(&d) && i == b.len()
}

fn parse_dur_token(tok: &str) -> Option<u32> {
    let lower = tok.to_ascii_lowercase();
    let num_part = lower
        .strip_suffix("days")
        .or_else(|| lower.strip_suffix("day"))
        .or_else(|| lower.strip_suffix("wd"))
        .or_else(|| lower.strip_suffix('d'))
        .unwrap_or(&lower);
    if num_part.is_empty() || num_part.len() > 4 || !num_part.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    num_part.parse().ok()
}

fn parse_date_at(tokens: &[&str], idx: usize) -> Option<(String, usize)> {
    if idx >= tokens.len() {
        return None;
    }
    // Single-token date (possibly followed by standalone "A" or "*")
    if let Some(iso) = parse_date_iso(tokens[idx]) {
        let mut next = idx + 1;
        if next < tokens.len() && (tokens[next] == "A" || tokens[next] == "*") {
            next += 1;
        }
        return Some((iso, next));
    }
    // Three-token space-separated date: "04 Jan 2027"
    if idx + 2 < tokens.len() {
        let joined = format!("{} {} {}", tokens[idx], tokens[idx + 1], tokens[idx + 2]);
        if let Some(iso) = parse_date_iso(&joined) {
            let mut next = idx + 3;
            if next < tokens.len() && (tokens[next] == "A" || tokens[next] == "*") {
                next += 1;
            }
            return Some((iso, next));
        }
    }
    None
}

fn parse_page_header(block: &str) -> Option<(u32, &str)> {
    let rest = block.strip_prefix("[page ")?;
    let close = rest.find(']')?;
    let pg: u32 = rest[..close].parse().ok()?;
    Some((pg, &rest[close + 1..]))
}

pub fn gantt_rows(text: &str) -> PdfGanttRowsResult {
    let mut rows = Vec::new();
    let mut seen = HashSet::new();
    let mut explicit_pages = 0usize;

    let mut split_points = vec![0usize];
    let bytes = text.as_bytes();
    let mut pos = 0usize;
    while let Some(rel) = text[pos..].find("[page ") {
        let abs = pos + rel;
        let after = abs + "[page ".len();
        let mut j = after;
        while j < bytes.len() && bytes[j].is_ascii_digit() {
            j += 1;
        }
        if j > after && j < bytes.len() && bytes[j] == b']' {
            if abs > 0 {
                split_points.push(abs);
            }
            pos = j + 1;
        } else {
            pos = after;
        }
    }
    split_points.push(text.len());

    for win in split_points.windows(2) {
        let block = &text[win[0]..win[1]];
        let (page, body) = if let Some((pg, rest)) = parse_page_header(block) {
            explicit_pages += 1;
            (pg, rest)
        } else {
            (1, block)
        };

        let tokens: Vec<&str> = body.split_whitespace().collect();
        let mut i = 0usize;
        while i < tokens.len() {
            if !is_activity_id(tokens[i]) {
                i += 1;
                continue;
            }
            let id = tokens[i];
            let mut matched = None;
            let mut j = i + 2; // need at least 1 name token before duration
            while j < tokens.len() {
                if j > i + 2 && is_embedded_activity_id(tokens[j - 1]) {
                    break;
                }
                if let Some(dur) = parse_dur_token(tokens[j]) {
                    let mut after_dur = j + 1;
                    if after_dur < tokens.len()
                        && matches!(
                            tokens[after_dur].to_ascii_lowercase().as_str(),
                            "d" | "wd" | "day" | "days"
                        )
                    {
                        after_dur += 1;
                    }
                    if let Some((start, after_start)) = parse_date_at(&tokens, after_dur)
                        && let Some((finish, after_finish)) = parse_date_at(&tokens, after_start)
                    {
                        let name = tokens[i + 1..j].join(" ");
                        if !name.is_empty() && name.len() <= 81 {
                            matched = Some((name, dur, start, finish, after_finish));
                            break;
                        }
                    }
                }
                if tokens[i + 1..=j].join(" ").len() > 85 {
                    break;
                }
                j += 1;
            }
            if let Some((name, dur, start, finish, next_i)) = matched {
                if finish >= start && seen.insert(id.to_string()) {
                    rows.push(PdfGanttRow {
                        id: id.to_string(),
                        name,
                        dur,
                        start,
                        finish,
                        page,
                    });
                }
                i = next_i;
            } else {
                i += 1;
            }
        }
    }

    let pages = if explicit_pages > 0 {
        explicit_pages
    } else if text.trim().is_empty() {
        0
    } else {
        1
    };
    PdfGanttRowsResult { rows, pages }
}

fn iso_to_days(iso: &str) -> Option<i64> {
    if iso.len() != 10 {
        return None;
    }
    let y: i32 = iso[0..4].parse().ok()?;
    let m: u32 = iso[5..7].parse().ok()?;
    let d: u32 = iso[8..10].parse().ok()?;
    Some(days_from_civil(y, m, d))
}

fn working_days(start: &str, finish: &str, work_days_per_week: i64) -> u32 {
    let (Some(a), Some(b)) = (iso_to_days(start), iso_to_days(finish)) else {
        return 0;
    };
    let mut c = 0u32;
    let mut d = a;
    while d <= b {
        // 1970-01-01 was Thursday (Mon=0..Sun=6 => Thu=3)
        let dow = (d + 3).rem_euclid(7);
        if dow < work_days_per_week {
            c += 1;
        }
        d += 1;
    }
    c
}

pub fn date_check(row: &PdfGanttRow) -> Option<String> {
    if row.dur == 0 {
        return None;
    }
    let w5 = working_days(&row.start, &row.finish, 5);
    let w6 = working_days(&row.start, &row.finish, 6);
    let w7 = working_days(&row.start, &row.finish, 7);
    if row.dur == w5 || row.dur == w6 || row.dur == w7 {
        return None;
    }
    Some(format!(
        "{} d printed, {} working days on a 5-day week ({} on 7) from {} to {}",
        row.dur, w5, w7, row.start, row.finish
    ))
}

fn csv_quote(s: &str) -> String {
    if s.contains('"') || s.contains(',') || s.contains('\n') {
        format!("\"{}\"", s.replace('"', "\"\""))
    } else {
        s.to_string()
    }
}

pub fn gantt_csv(rows: &[PdfGanttRow]) -> String {
    let mut lines = Vec::with_capacity(rows.len() + 1);
    lines.push("Activity ID,Activity Name,Original Duration,Start".to_string());
    for r in rows {
        let dur_s = r.dur.to_string();
        lines.push(
            [
                csv_quote(&r.id),
                csv_quote(&r.name),
                csv_quote(&dur_s),
                csv_quote(&r.start),
            ]
            .join(","),
        );
    }
    lines.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn skips_wbs_header_before_activity_id() {
        let gantt = "[page 1] Activity ID Activity Name Original Duration Start Finish WBS C1 Civil works A1000 Notice to proceed 0 04-Jan-27 04-Jan-27 A1010 Mobilise site 5 04-Jan-27 08-Jan-27";
        let res = gantt_rows(gantt);
        assert_eq!(res.pages, 1);
        assert_eq!(res.rows.len(), 2);
        assert_eq!(res.rows[0].id, "A1000");
        assert_eq!(res.rows[0].name, "Notice to proceed");
        assert_eq!(res.rows[0].dur, 0);
        assert_eq!(res.rows[1].id, "A1010");
        assert_eq!(res.rows[1].name, "Mobilise site");
    }
}
