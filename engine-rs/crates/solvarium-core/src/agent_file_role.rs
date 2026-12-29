//! Chat attachment file-role classifier, text-table parser & refusal copy
//! (port of `app/src/agent/fileRole.js`).
//!
//! Pure, zero-panic, zero external deps. Uses [`crate::agent_cost_actuals`] and
//! [`crate::agent_progress_attach`].

use serde_json::Value;

use crate::agent_cost_actuals::cost_sheet;
use crate::agent_progress_attach::progress_from_grid;

pub const SCHEDULE_EXTS: &[&str] = &["xer", "xml", "p6xml", "sprj", "sm", "json", "mpp"];
pub const SHEET_EXTS: &[&str] = &["xlsx", "xlsm", "csv"];

const ID_COLS: &[&str] = &[
    "id",
    "activity id",
    "task id",
    "activity code",
    "task code",
    "wbs code",
    "code",
    "ref",
    "no",
];
const NAME_COLS: &[&str] = &[
    "name",
    "activity name",
    "task name",
    "description",
    "activity description",
    "task",
    "activity",
    "title",
];
const DUR_COLS: &[&str] = &[
    "duration",
    "original duration",
    "dur",
    "duration days",
    "duration d",
    "od",
    "planned duration",
];
const PRED_COLS: &[&str] = &[
    "predecessors",
    "predecessor",
    "preds",
    "pred",
    "depends on",
    "logic",
];
const START_COLS: &[&str] = &[
    "start",
    "start date",
    "planned start",
    "early start",
    "begin",
];
const END_COLS: &[&str] = &[
    "finish",
    "finish date",
    "end",
    "end date",
    "planned finish",
    "early finish",
];

#[derive(Debug, Default, Clone)]
pub struct FileSniff<'a> {
    pub bytes: Option<&'a [u8]>,
    pub text: Option<&'a str>,
    pub sheets: Option<&'a [Vec<Vec<Value>>]>,
}

#[must_use]
pub fn ext_of(name: &str) -> String {
    let base = name.rsplit(['/', '\\']).next().unwrap_or(name);
    match base.rfind('.') {
        Some(pos) if pos + 1 < base.len() => base[pos + 1..].to_ascii_lowercase(),
        _ => String::new(),
    }
}

fn is_ole(bytes: Option<&[u8]>) -> bool {
    matches!(bytes, Some(b) if b.len() >= 4 && b[0] == 0xD0 && b[1] == 0xCF && b[2] == 0x11 && b[3] == 0xE0)
}

fn norm_cell(v: &Value) -> String {
    let raw = match v {
        Value::Null => String::new(),
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        Value::Bool(b) => b.to_string(),
        _ => String::new(),
    };
    let mut out = String::with_capacity(raw.len());
    let mut prev_sp = true;
    for ch in raw.chars() {
        let lo = ch.to_ascii_lowercase();
        if lo.is_ascii_alphanumeric() || lo == '%' {
            out.push(lo);
            prev_sp = false;
        } else if !prev_sp {
            out.push(' ');
            prev_sp = true;
        }
    }
    out.trim().to_string()
}

fn has_any(h: &[String], list: &[&str]) -> bool {
    h.iter().any(|c| list.contains(&c.as_str()))
}

fn is_progress_only_header(c: &str) -> bool {
    c.contains('%')
        || c.contains("percent")
        || c.contains("progress")
        || c.contains("remain")
        || c.contains("actual")
        || c.starts_with("act ")
        || c.contains("installed")
        || c.contains("qty done")
        || c.contains("step done")
        || c.contains("steps done")
}

/// Classify a 2D sheet grid into `'task-table' | 'activity-list' | 'cost' | 'progress' | 'other'`.
#[must_use]
pub fn sheet_kind(rows: &[Vec<Value>]) -> &'static str {
    for row in rows.iter().take(30) {
        let h: Vec<String> = row
            .iter()
            .map(norm_cell)
            .filter(|s| !s.is_empty())
            .collect();
        if h.len() < 2 {
            continue;
        }
        if has_any(&h, NAME_COLS) && has_any(&h, START_COLS) && has_any(&h, END_COLS) {
            return "task-table";
        }
        if (has_any(&h, ID_COLS) || has_any(&h, NAME_COLS))
            && (has_any(&h, DUR_COLS) || has_any(&h, PRED_COLS))
        {
            return "activity-list";
        }
    }
    if cost_sheet(rows).is_some() {
        return "cost";
    }
    let pr = progress_from_grid(rows, "sheet");
    if pr.ok {
        for row in rows.iter().take(30) {
            if row
                .iter()
                .map(norm_cell)
                .any(|c| is_progress_only_header(&c))
            {
                return "progress";
            }
        }
    }
    "other"
}

fn split_delimited_line(line: &str, sep: char) -> Vec<String> {
    let mut cells = Vec::new();
    let mut cur = String::new();
    let mut in_quotes = false;
    let chars: Vec<char> = line.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        let ch = chars[i];
        if in_quotes {
            if ch == '"' {
                if i + 1 < chars.len() && chars[i + 1] == '"' {
                    cur.push('"');
                    i += 2;
                    continue;
                }
                in_quotes = false;
            } else {
                cur.push(ch);
            }
        } else if ch == '"' && cur.is_empty() {
            in_quotes = true;
        } else if ch == sep {
            cells.push(cur.trim().to_string());
            cur.clear();
        } else {
            cur.push(ch);
        }
        i += 1;
    }
    cells.push(cur.trim().to_string());
    cells
}

fn delimiter_of(lines: &[&str]) -> Option<char> {
    let mut best: Option<char> = None;
    let mut best_n = 0usize;
    let sample_len = lines.len().min(20);
    let min_same = 2.max((sample_len * 6).div_ceil(10));
    for sep in ['\t', ';', ',', '|'] {
        let counts: Vec<usize> = lines[..sample_len]
            .iter()
            .map(|l| l.matches(sep).count())
            .collect();
        let first = counts[0];
        let same = counts.iter().filter(|&&c| c > 0 && c == first).count();
        if first > 0 && same >= min_same && same > best_n {
            best = Some(sep);
            best_n = same;
        }
    }
    best
}

/// Parse delimited text into rows when a consistent delimiter is detected; `None` otherwise.
#[must_use]
pub fn text_table(text: &str) -> Option<Vec<Vec<String>>> {
    let clean = text.strip_prefix('\u{FEFF}').unwrap_or(text);
    let lines: Vec<&str> = clean.lines().filter(|l| !l.trim().is_empty()).collect();
    if lines.len() < 2 {
        return None;
    }
    let sep = delimiter_of(&lines)?;
    Some(lines.iter().map(|l| split_delimited_line(l, sep)).collect())
}

fn to_value_grid(rows: Vec<Vec<String>>) -> Vec<Vec<Value>> {
    rows.into_iter()
        .map(|r| r.into_iter().map(Value::String).collect())
        .collect()
}

fn resolve_sheets(name: &str, sniff: &FileSniff<'_>) -> Option<Vec<Vec<Vec<Value>>>> {
    if let Some(sh) = sniff.sheets {
        return Some(sh.to_vec());
    }
    if let Some(txt) = sniff.text {
        return Some(match text_table(txt) {
            Some(rows) => vec![to_value_grid(rows)],
            None => Vec::new(),
        });
    }
    if let Some(bytes) = sniff.bytes {
        let ext = ext_of(name);
        if ext == "csv" || ext == "txt" {
            let txt = String::from_utf8_lossy(bytes);
            return Some(match text_table(&txt) {
                Some(rows) => vec![to_value_grid(rows)],
                None => Vec::new(),
            });
        }
        return Some(Vec::new());
    }
    None
}

/// Classify a dropped/attached file into `'schedule' | 'progress' | 'table-context' | 'document' | 'photo' | 'unsupported'`.
#[must_use]
pub fn file_role(name: &str, sniff: &FileSniff<'_>) -> &'static str {
    let ext = ext_of(name);
    if ext != "mpp" && (matches!(ext.as_str(), "msg" | "xls" | "doc") || is_ole(sniff.bytes)) {
        return "unsupported";
    }
    if SCHEDULE_EXTS.contains(&ext.as_str()) {
        return "schedule";
    }
    if matches!(ext.as_str(), "pdf" | "docx" | "eml" | "md") {
        return "document";
    }
    if matches!(ext.as_str(), "jpg" | "jpeg" | "png") {
        return "photo";
    }
    if ext == "txt" {
        let owned;
        let text = if let Some(t) = sniff.text {
            t
        } else if let Some(b) = sniff.bytes {
            owned = String::from_utf8_lossy(b);
            owned.as_ref()
        } else {
            ""
        };
        if text.starts_with("ERMHDR") {
            return "schedule";
        }
        let Some(rows) = text_table(text) else {
            return "document";
        };
        let k = sheet_kind(&to_value_grid(rows));
        return if k == "progress" {
            "progress"
        } else if k == "other" {
            "table-context"
        } else {
            "schedule"
        };
    }
    if SHEET_EXTS.contains(&ext.as_str()) {
        let Some(sheets) = resolve_sheets(name, sniff) else {
            return "schedule";
        };
        let kinds: Vec<&str> = sheets.iter().map(|s| sheet_kind(s)).collect();
        if kinds.contains(&"task-table") || kinds.contains(&"activity-list") {
            return "schedule";
        }
        if kinds.contains(&"progress") {
            return "progress";
        }
        return "table-context";
    }
    "unsupported"
}

const LIST_PATH: &str = "File > Import wizard maps its columns (ID, Name, Duration, Predecessors) into a new schedule; File > Import from text adds the rows to the open project.";

/// Return plain-English refusal & next-step guidance, or `""` when the file imports directly as a schedule.
#[must_use]
pub fn refusal(name: &str, sniff: &FileSniff<'_>) -> String {
    let ext = ext_of(name);
    let n = if name.is_empty() { "This file" } else { name };
    if ext != "mpp" && is_ole(sniff.bytes) && !matches!(ext.as_str(), "msg" | "xls" | "doc") {
        return format!(
            "{n} looks like a binary MS Project file under another name. Rename it to .mpp (Project 2010 or later) and drop it alone to import it, or in MS Project use File > Save As > XML Format (.xml)."
        );
    }
    if ext == "msg" {
        return format!(
            "{n} is an Outlook message file. In Outlook use File > Save As > Text only or PDF and attach that file: Skedy reads it as context."
        );
    }
    if ext == "xls" || ext == "doc" {
        let modern = if ext == "xls" { "xlsx" } else { "docx" };
        return format!(
            "{n} is an old binary Office file. Save it as .{modern} and attach that file."
        );
    }
    let role = file_role(name, sniff);
    if role == "document" {
        return format!(
            "{n} is a document, not a schedule. Attach it with your question on Home: Skedy reads it as context (dates, notice periods, clauses, the activities it names)."
        );
    }
    if role == "progress" {
        return format!(
            "{n} is a progress return, not a schedule. Attach it with your question on Home: Skedy previews the update and Accept applies it."
        );
    }
    if role == "table-context" {
        if let Some(sheets) = resolve_sheets(name, sniff)
            && sheets.iter().any(|s| sheet_kind(s) == "cost")
        {
            return format!(
                "{n} is a cost report, not a schedule. Attach it with your question on Home and say \"bring in actual cost\": Skedy maps its rows to activities or WBS and Accept loads the actual cost (ACWP)."
            );
        }
        return format!(
            "{n} has no task table (a name, start and finish column, or an ID with a duration or predecessors). Attach it with your question on Home to read it as context, or map its columns in File > Import wizard."
        );
    }
    if role == "schedule" && (SHEET_EXTS.contains(&ext.as_str()) || ext == "txt") {
        if let Some(sheets) = resolve_sheets(name, sniff)
            && sheets.iter().any(|s| sheet_kind(s) == "activity-list")
        {
            return format!("{n} is an activity list without dates. {LIST_PATH}");
        }
        return String::new();
    }
    if role == "unsupported" {
        let shown = if ext.is_empty() { "?" } else { ext.as_str() };
        return format!(
            "Solvarium cannot open .{shown} files. Schedules: P6 .xer or .xml, MS Project .mpp or .xml, an .xlsx Gantt, Spider .json or .sprj, .sm. Letters, minutes and reports (.pdf, .docx, .eml, .txt) are read as context in the chat on Home."
        );
    }
    String::new()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_extensions_and_tables() {
        assert_eq!(ext_of("path/to/Plan.XER"), "xer");
        assert_eq!(file_role("plan.xer", &FileSniff::default()), "schedule");
        assert_eq!(file_role("notice.pdf", &FileSniff::default()), "document");
        assert_eq!(file_role("site.jpg", &FileSniff::default()), "photo");
        assert_eq!(file_role("mail.msg", &FileSniff::default()), "unsupported");
        assert!(refusal("mail.msg", &FileSniff::default()).contains("Outlook message file"));

        let csv = "Activity ID,Proposed %,Remaining\nA1,50,3\nA2,100,0\n";
        let sniff = FileSniff {
            text: Some(csv),
            ..Default::default()
        };
        assert_eq!(file_role("update.csv", &sniff), "progress");
        assert!(refusal("update.csv", &sniff).contains("progress return"));
    }
}
