//! WordCraft MOM `.docx` extractor (port of `app/src/io/fieldDocx.ts`).
//!
//! Pure-Rust OOXML Word reader using `safe_zip`, with tracked-change extraction,
//! comment anchors, PII-safe attendee filtering, 9-item MOM mapping, and revision diffing.

use std::collections::BTreeMap;
use std::fmt;

use serde::{Deserialize, Serialize};
use solvarium_core::safe_zip::{SafeUnzipOpts, safe_unzip_filtered};

use crate::xlsx_xml::{MAX_UPLOAD_BYTES, find_elements, get_attr, iso_to_days, unxml};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FieldDocxError(pub String);

impl fmt::Display for FieldDocxError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

impl std::error::Error for FieldDocxError {}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DocxChange {
    pub from: String,
    pub to: String,
    pub label: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind")]
pub enum DocxBlock {
    #[serde(rename = "p")]
    Paragraph {
        text: String,
        before: String,
        changes: Vec<DocxChange>,
        comments: Vec<String>,
    },
    #[serde(rename = "table")]
    Table { rows: Vec<Vec<String>> },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DocxDocument {
    pub blocks: Vec<DocxBlock>,
    pub comments: BTreeMap<String, String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MomAttendee {
    pub company: String,
    pub role: String,
    pub function: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MomItemSection {
    pub heading: Option<String>,
    pub text: String,
    pub tables: Vec<Vec<BTreeMap<String, String>>>,
    pub changes: Vec<DocxChange>,
    pub comments: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum MomItemValue {
    Section(MomItemSection),
    Missing(String),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MomAction {
    pub no: String,
    pub text: String,
    pub owner: String,
    pub due: String,
    pub status: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MomChange {
    pub item: String,
    pub from: String,
    pub to: String,
    pub label: String,
    pub reason: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MomDocument {
    pub no: Option<String>,
    #[serde(rename = "docNo")]
    pub doc_no: String,
    pub rev: Option<String>,
    pub date: Option<String>,
    pub from: Option<String>,
    pub to: Option<String>,
    pub venue: Option<String>,
    pub attendees: Vec<MomAttendee>,
    pub parties: BTreeMap<String, usize>,
    pub items: BTreeMap<String, MomItemValue>,
    pub actions: Vec<MomAction>,
    pub changes: Vec<MomChange>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MomItemDiff {
    pub item: String,
    pub before: Option<String>,
    pub after: Option<String>,
}

pub const STANDARD_ITEM_NAMES: [&str; 9] = [
    "HSE",
    "Weather",
    "Marine",
    "Progress",
    "QA/QC",
    "PTW",
    "Personnel",
    "Subcontractors",
    "AOB",
];

/// Matches `isIdentity` from `analysis/xlg/fieldPob.ts` (PII column header filter).
pub fn is_identity_header(h: &str) -> bool {
    let lower = h.to_ascii_lowercase();
    let words: Vec<&str> = lower
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|s| !s.is_empty())
        .collect();
    let has_word = |w: &str| words.contains(&w);
    if has_word("name")
        || has_word("names")
        || has_word("nama")
        || has_word("surname")
        || has_word("given")
        || has_word("passport")
        || has_word("paspor")
        || has_word("birth")
        || has_word("dob")
        || has_word("lahir")
        || has_word("nric")
        || has_word("phone")
        || has_word("mobile")
        || has_word("email")
        || has_word("address")
    {
        return true;
    }
    let norm = words.join(" ");
    let phrases = [
        "first name",
        "last name",
        "ic no",
        "icno",
        "id no",
        "idno",
        "id number",
        "idnumber",
        "id card",
        "idcard",
        "id expiry",
        "idexpiry",
        "id exp",
        "idexp",
        "national id",
        "personnel id",
        "employee id",
        "staff no",
        "medical detail",
        "medical condition",
        "medical history",
        "e mail",
    ];
    phrases.iter().any(|p| {
        norm == *p
            || norm.starts_with(&format!("{p} "))
            || norm.ends_with(&format!(" {p}"))
            || norm.contains(&format!(" {p} "))
    })
}

/// Parse `'hh:mm'` or `'hh.mm'` (00:00..24:00) into minutes, else `None`.
pub fn parse_clock(s: &str) -> Option<u32> {
    let t = s.trim();
    let sep = t.find(':').or_else(|| t.find('.'))?;
    let hh = &t[..sep];
    let mm = &t[sep + 1..];
    if !(1..=2).contains(&hh.len()) || mm.len() != 2 {
        return None;
    }
    if !hh.bytes().all(|b| b.is_ascii_digit()) || !mm.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let h: u32 = hh.parse().ok()?;
    let m: u32 = mm.parse().ok()?;
    let v = h * 60 + m;
    if m < 60 && v <= 1440 { Some(v) } else { None }
}

const MON: [&str; 12] = [
    "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec",
];

fn valid_iso(y: i64, mo: i64, d: i64) -> Option<String> {
    if !(1..=12).contains(&mo) || !(1..=31).contains(&d) {
        return None;
    }
    let iso = format!("{y:04}-{mo:02}-{d:02}");
    iso_to_days(&iso).map(|_| iso)
}

fn with_year(d: i64, mo: i64, y_str: Option<&str>, ref_iso: Option<&str>) -> Option<String> {
    if let Some(ys) = y_str {
        let mut y: i64 = ys.parse().ok()?;
        if ys.len() == 2 {
            y += 2000;
        }
        return valid_iso(y, mo, d);
    }
    let ref_s = ref_iso?;
    let r = iso_to_days(ref_s)?;
    let ry: i64 = ref_s.get(0..4)?.parse().ok()?;
    let mut best: Option<(i64, String)> = None;
    for yy in [ry - 1, ry, ry + 1] {
        if let Some(iso) = valid_iso(yy, mo, d)
            && let Some(dn) = iso_to_days(&iso)
        {
            let dist = (dn - r).abs();
            if best.as_ref().is_none_or(|(bd, _)| dist < *bd) {
                best = Some((dist, iso));
            }
        }
    }
    best.map(|(_, iso)| iso)
}

/// Parse field text dates (`'2025-12-10'`, `'12/02/25'`, `'23 NOV 25'`, `'11 December 2025'`) -> ISO day.
pub fn parse_text_date_field(s: Option<&str>, ref_iso: Option<&str>) -> Option<String> {
    let t = s?.trim().to_ascii_lowercase();
    if t.is_empty() {
        return None;
    }
    // YYYY-MM-DD
    if t.len() == 10
        && t.as_bytes()[4] == b'-'
        && t.as_bytes()[7] == b'-'
        && let (Ok(y), Ok(m), Ok(d)) = (
            t[0..4].parse::<i64>(),
            t[5..7].parse::<i64>(),
            t[8..10].parse::<i64>(),
        )
    {
        return valid_iso(y, m, d);
    }
    // DD/MM[/YY|YYYY] or DD.MM[.YY|YYYY]
    let parts: Vec<&str> = t.split(['/', '.']).collect();
    if (parts.len() == 2 || parts.len() == 3)
        && (1..=2).contains(&parts[0].len())
        && (1..=2).contains(&parts[1].len())
        && parts[0].bytes().all(|b| b.is_ascii_digit())
        && parts[1].bytes().all(|b| b.is_ascii_digit())
    {
        let y_opt = if parts.len() == 3 {
            if (parts[2].len() == 2 || parts[2].len() == 4)
                && parts[2].bytes().all(|b| b.is_ascii_digit())
            {
                Some(parts[2])
            } else {
                return None;
            }
        } else {
            None
        };
        let d: i64 = parts[0].parse().ok()?;
        let mo: i64 = parts[1].parse().ok()?;
        return with_year(d, mo, y_opt, ref_iso);
    }
    // DD [sep] MON... [sep] [YY|YYYY]
    let bytes = t.as_bytes();
    let mut i = 0;
    while i < bytes.len() && bytes[i].is_ascii_digit() {
        i += 1;
    }
    if i == 0 || i > 2 {
        return None;
    }
    let d: i64 = t[..i].parse().ok()?;
    while i < bytes.len() && matches!(bytes[i], b' ' | b'\t' | b'_' | b'-') {
        i += 1;
    }
    let mon_start = i;
    while i < bytes.len() && bytes[i].is_ascii_alphabetic() {
        i += 1;
    }
    if i - mon_start < 3 {
        return None;
    }
    let mon3 = &t[mon_start..mon_start + 3];
    let mo = MON.iter().position(|&m| m == mon3)? as i64 + 1;
    while i < bytes.len() && matches!(bytes[i], b' ' | b'\t' | b'_' | b'.' | b'-') {
        i += 1;
    }
    let y_opt = if i == bytes.len() {
        None
    } else {
        let ys = &t[i..];
        if (ys.len() == 2 || ys.len() == 4) && ys.bytes().all(|b| b.is_ascii_digit()) {
            Some(ys)
        } else {
            return None;
        }
    };
    with_year(d, mo, y_opt, ref_iso)
}

fn runs_text(x: &str, tag: &str) -> String {
    let full = format!("w:{tag}");
    let mut out = String::new();
    for (_, _, _, body) in find_elements(x, &full) {
        if let Some(b) = body {
            out.push_str(&unxml(b));
        }
    }
    out
}

fn parse_paragraph(px: &str) -> DocxBlock {
    let mut text = String::new();
    let mut before = String::new();
    let mut changes: Vec<DocxChange> = Vec::new();
    let mut comments: Vec<String> = Vec::new();

    for (_, _, attrs, _) in find_elements(px, "w:commentRangeStart") {
        if let Some(id) = get_attr(attrs, "w:id")
            && !id.is_empty()
            && id.bytes().all(|b| b.is_ascii_digit())
        {
            comments.push(id);
        }
    }

    // Collect top-level w:del, w:ins, w:r in document order (skipping w:r nested inside w:del / w:ins)
    let mut events: Vec<(usize, usize, u8, &str)> = Vec::new();
    for (s, e, _, body) in find_elements(px, "w:del") {
        events.push((s, e, 1, body.unwrap_or("")));
    }
    for (s, e, _, body) in find_elements(px, "w:ins") {
        events.push((s, e, 2, body.unwrap_or("")));
    }
    for (s, e, _, body) in find_elements(px, "w:r") {
        events.push((s, e, 3, body.unwrap_or("")));
    }
    events.sort_by_key(|x| x.0);

    let mut pending_del: Option<(String, usize)> = None;
    let mut cursor = 0usize;
    for (s, e, kind, body) in events {
        if s < cursor {
            continue; // nested inside a previous w:del or w:ins
        }
        cursor = e;
        match kind {
            1 => {
                let t = runs_text(body, "delText");
                before.push_str(&t);
                pending_del = Some((t, text.len()));
            }
            2 => {
                let t = runs_text(body, "t");
                if let Some((from, at)) = pending_del.take() {
                    let prefix = &text[..at.min(text.len())];
                    let seg = prefix
                        .rsplit([';', '(', ','])
                        .next()
                        .unwrap_or("")
                        .trim();
                    let label = seg.split_whitespace().next().unwrap_or("").to_string();
                    changes.push(DocxChange {
                        from,
                        to: t.clone(),
                        label,
                    });
                }
                text.push_str(&t);
            }
            _ => {
                let t = runs_text(body, "t");
                text.push_str(&t);
                before.push_str(&t);
                pending_del = None;
            }
        }
    }

    DocxBlock::Paragraph {
        text,
        before,
        changes,
        comments,
    }
}

/// Read a `.docx` file's paragraphs, tables, tracked changes, and comments.
pub fn read_docx(bytes: &[u8]) -> Result<DocxDocument, FieldDocxError> {
    if bytes.len() > MAX_UPLOAD_BYTES {
        return Err(FieldDocxError(format!(
            "the document is larger than {} MB",
            MAX_UPLOAD_BYTES / 1_048_576
        )));
    }
    if bytes.len() < 2 || bytes[0] != 0x50 || bytes[1] != 0x4b {
        return Err(FieldDocxError("not a Word document (.docx)".to_string()));
    }
    let parts = safe_unzip_filtered(bytes, SafeUnzipOpts::default(), |e| {
        e.name == "word/document.xml" || e.name == "word/comments.xml"
    })
    .map_err(|e| FieldDocxError(e.to_string()))?;
    let Some(doc_bytes) = parts.get("word/document.xml") else {
        return Err(FieldDocxError(
            "not a Word document (no word/document.xml)".to_string(),
        ));
    };
    let x = String::from_utf8_lossy(doc_bytes);
    let body = find_elements(&x, "w:body")
        .into_iter()
        .next()
        .and_then(|(_, _, _, b)| b)
        .unwrap_or(&x);

    let mut items: Vec<(usize, usize, bool, &str)> = Vec::new();
    for (s, e, _, b) in find_elements(body, "w:tbl") {
        items.push((s, e, true, b.unwrap_or("")));
    }
    for (s, e, _, b) in find_elements(body, "w:p") {
        items.push((s, e, false, b.unwrap_or("")));
    }
    items.sort_by_key(|v| v.0);

    let mut blocks = Vec::new();
    let mut cursor = 0usize;
    for (s, e, is_tbl, content) in items {
        if s < cursor {
            continue;
        }
        cursor = e;
        if is_tbl {
            let mut rows = Vec::new();
            for (_, _, _, tr_body) in find_elements(content, "w:tr") {
                let mut cells = Vec::new();
                for (_, _, _, tc_body) in find_elements(tr_body.unwrap_or(""), "w:tc") {
                    if let DocxBlock::Paragraph { text, .. } =
                        parse_paragraph(tc_body.unwrap_or(""))
                    {
                        cells.push(text.trim().to_string());
                    }
                }
                rows.push(cells);
            }
            blocks.push(DocxBlock::Table { rows });
        } else {
            blocks.push(parse_paragraph(content));
        }
    }

    let mut comments = BTreeMap::new();
    if let Some(c_bytes) = parts.get("word/comments.xml") {
        let cx = String::from_utf8_lossy(c_bytes);
        for (_, _, attrs, body) in find_elements(&cx, "w:comment") {
            if let Some(id) = get_attr(attrs, "w:id")
                && !id.is_empty()
                && id.bytes().all(|b| b.is_ascii_digit())
            {
                comments.insert(id, runs_text(body.unwrap_or(""), "t").trim().to_string());
            }
        }
    }

    Ok(DocxDocument { blocks, comments })
}

fn match_standard_item(text: &str) -> Option<&'static str> {
    let lower = text.to_ascii_lowercase();
    let words: Vec<&str> = lower
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|s| !s.is_empty())
        .collect();
    let has_word = |w: &str| words.contains(&w);
    if lower.contains("safety") || has_word("hse") {
        return Some("HSE");
    }
    if lower.contains("weather") {
        return Some("Weather");
    }
    if lower.contains("marine")
        || has_word("dp")
        || lower.contains("anchor")
        || lower.contains("vessel movement")
    {
        return Some("Marine");
    }
    if lower.contains("progress") || lower.contains("lookahead") || lower.contains("look-ahead") {
        return Some("Progress");
    }
    if lower.contains("quality")
        || lower.contains("qa/qc")
        || lower.contains("qa / qc")
        || lower.contains("qaqc")
        || lower.contains("qa qc")
    {
        return Some("QA/QC");
    }
    if lower.contains("permit") || has_word("ptw") {
        return Some("PTW");
    }
    if has_word("pob") || lower.contains("personnel") || lower.contains("manpower") {
        return Some("Personnel");
    }
    if lower.contains("subcon") {
        return Some("Subcontractors");
    }
    if lower.contains("other business") || has_word("aob") {
        return Some("AOB");
    }
    None
}

fn is_heading(t: &str) -> bool {
    let b = t.as_bytes();
    // /^\d{1,2}\.\s+\S/
    if let Some(dot) = t.find('.')
        && (1..=2).contains(&dot)
        && b[..dot].iter().all(|c| c.is_ascii_digit())
        && b.get(dot + 1).is_some_and(|c| c.is_ascii_whitespace())
        && !t[dot + 1..].trim().is_empty()
    {
        return true;
    }
    // /^[A-Z][A-Z &/-]{2,}$/
    b.len() >= 3
        && b[0].is_ascii_uppercase()
        && b[1..]
            .iter()
            .all(|c| c.is_ascii_uppercase() || matches!(c, b' ' | b'&' | b'/' | b'-'))
}

fn strip_heading_num(t: &str) -> String {
    if let Some(dot) = t.find('.')
        && (1..=2).contains(&dot)
        && t.as_bytes()[..dot].iter().all(|c| c.is_ascii_digit())
        && t.as_bytes()
            .get(dot + 1)
            .is_some_and(|c| c.is_ascii_whitespace())
    {
        return t[dot + 1..].trim_start().to_string();
    }
    t.to_string()
}

fn cell_after(rows: &[Vec<String>], label: &str) -> Option<String> {
    for r in rows {
        if let Some(i) = r.iter().position(|c| c.to_ascii_uppercase() == label)
            && i + 1 < r.len()
        {
            return Some(r[i + 1].clone());
        }
    }
    None
}

fn by_header(rows: &[Vec<String>]) -> Vec<BTreeMap<String, String>> {
    let Some((h, body)) = rows.split_first() else {
        return Vec::new();
    };
    body.iter()
        .map(|r| {
            let mut m = BTreeMap::new();
            for (i, k) in h.iter().enumerate() {
                m.insert(
                    k.to_ascii_uppercase(),
                    r.get(i).cloned().unwrap_or_default(),
                );
            }
            m
        })
        .collect()
}

/// Extract structured Minutes of Meeting from a parsed [`DocxDocument`].
pub fn mom_from_docx(doc: &DocxDocument) -> MomDocument {
    let blocks = &doc.blocks;
    let head_idx = blocks.iter().position(|b| match b {
        DocxBlock::Table { rows } => cell_after(rows, "DOC NO.").is_some(),
        _ => false,
    });
    let head_rows: &[Vec<String>] = match head_idx.and_then(|i| blocks.get(i)) {
        Some(DocxBlock::Table { rows }) => rows,
        _ => &[],
    };
    let doc_no = cell_after(head_rows, "DOC NO.").unwrap_or_default();
    let time_raw = cell_after(head_rows, "TIME").unwrap_or_default();
    let time_parts: Vec<&str> = time_raw
        .split(['-', '\u{2013}'])
        .map(str::trim)
        .collect();
    let from = time_parts
        .first()
        .copied()
        .filter(|s| parse_clock(s).is_some())
        .map(ToString::to_string);
    let to = time_parts
        .get(1)
        .copied()
        .filter(|s| parse_clock(s).is_some())
        .map(ToString::to_string);

    let tables: Vec<&Vec<Vec<String>>> = blocks
        .iter()
        .filter_map(|b| match b {
            DocxBlock::Table { rows } => Some(rows),
            _ => None,
        })
        .collect();

    let att_tbl = tables.iter().copied().find(|rows| {
        rows.first().is_some_and(|h| {
            h.iter().any(|c| c.eq_ignore_ascii_case("company"))
                && h.iter().any(|c| c.eq_ignore_ascii_case("role"))
        })
    });
    let mut attendees = Vec::new();
    let mut parties = BTreeMap::new();
    if let Some(att) = att_tbl
        && let Some(hdr) = att.first()
    {
        let keep: Vec<bool> = hdr.iter().map(|c| !is_identity_header(c)).collect();
        let filtered: Vec<Vec<String>> = att
            .iter()
            .map(|r| {
                r.iter()
                    .enumerate()
                    .filter(|(i, _)| keep.get(*i).copied().unwrap_or(true))
                    .map(|(_, v)| v.clone())
                    .collect()
            })
            .collect();
        for row in by_header(&filtered) {
            let company = row.get("COMPANY").cloned().unwrap_or_default();
            let role = row.get("ROLE").cloned().unwrap_or_default();
            let function = row.get("FUNCTION").cloned().unwrap_or_default();
            *parties.entry(company.clone()).or_insert(0) += 1;
            attendees.push(MomAttendee {
                company,
                role,
                function,
            });
        }
    }

    let mut sections: BTreeMap<String, MomItemSection> = STANDARD_ITEM_NAMES
        .iter()
        .map(|&k| {
            (
                k.to_string(),
                MomItemSection {
                    heading: None,
                    text: String::new(),
                    tables: Vec::new(),
                    changes: Vec::new(),
                    comments: Vec::new(),
                },
            )
        })
        .collect();

    let start_after = head_idx.map_or(0, |i| i + 1);
    let mut cur_key: Option<String> = None;
    for b in &blocks[start_after..] {
        match b {
            DocxBlock::Paragraph {
                text,
                changes,
                comments,
                ..
            } => {
                let trimmed = text.trim();
                if is_heading(trimmed) {
                    if let Some(hit) = match_standard_item(trimmed) {
                        if sections.get(hit).is_some_and(|s| s.heading.is_none()) {
                            if let Some(sec) = sections.get_mut(hit) {
                                sec.heading = Some(strip_heading_num(trimmed));
                            }
                            cur_key = Some(hit.to_string());
                        } else {
                            cur_key = None;
                        }
                    } else {
                        cur_key = None;
                    }
                    continue;
                }
                if let Some(ref k) = cur_key
                    && let Some(sec) = sections.get_mut(k)
                {
                    if !trimmed.is_empty() {
                        if !sec.text.is_empty() {
                            sec.text.push(' ');
                        }
                        sec.text.push_str(trimmed);
                    }
                    sec.changes.extend(changes.iter().cloned());
                    sec.comments.extend(comments.iter().cloned());
                }
            }
            DocxBlock::Table { rows } => {
                if let Some(ref k) = cur_key
                    && let Some(sec) = sections.get_mut(k)
                {
                    sec.tables.push(by_header(rows));
                }
            }
        }
    }

    let act_tbl = tables.iter().copied().find(|rows| {
        rows.first().is_some_and(|h| {
            h.iter()
                .any(|c| c.eq_ignore_ascii_case("no.") || c.eq_ignore_ascii_case("no"))
                && h.iter().any(|c| c.eq_ignore_ascii_case("action"))
        })
    });
    let actions = if let Some(act) = act_tbl {
        by_header(act)
            .into_iter()
            .map(|r| MomAction {
                no: r
                    .get("NO.")
                    .filter(|s| !s.is_empty())
                    .or_else(|| r.get("NO"))
                    .cloned()
                    .unwrap_or_default(),
                text: r.get("ACTION").cloned().unwrap_or_default(),
                owner: r
                    .get("BY")
                    .filter(|s| !s.is_empty())
                    .or_else(|| r.get("OWNER"))
                    .cloned()
                    .unwrap_or_default(),
                due: r.get("DUE").cloned().unwrap_or_default(),
                status: r
                    .get("STATUS")
                    .filter(|s| !s.is_empty())
                    .cloned()
                    .unwrap_or_else(|| "Open".to_string()),
            })
            .collect()
    } else {
        Vec::new()
    };

    let mut mom_changes = Vec::new();
    for &k in &STANDARD_ITEM_NAMES {
        if let Some(sec) = sections.get(k) {
            let reason = sec
                .comments
                .iter()
                .filter_map(|id| doc.comments.get(id))
                .filter(|s| !s.is_empty())
                .cloned()
                .collect::<Vec<_>>()
                .join("; ");
            for c in &sec.changes {
                mom_changes.push(MomChange {
                    item: k.to_string(),
                    from: c.from.clone(),
                    to: c.to.clone(),
                    label: c.label.clone(),
                    reason: reason.clone(),
                });
            }
        }
    }

    let trailing_digits = {
        let trimmed = doc_no.trim_end();
        let dig: String = trimmed
            .chars()
            .rev()
            .take_while(|c| c.is_ascii_digit())
            .collect::<String>()
            .chars()
            .rev()
            .collect();
        if (2..=4).contains(&dig.len()) {
            Some(dig)
        } else {
            None
        }
    };

    let items: BTreeMap<String, MomItemValue> = STANDARD_ITEM_NAMES
        .iter()
        .map(|&k| {
            let val = match sections.remove(k) {
                Some(sec) if sec.heading.is_some() => MomItemValue::Section(sec),
                _ => MomItemValue::Missing("missing".to_string()),
            };
            (k.to_string(), val)
        })
        .collect();

    MomDocument {
        no: trailing_digits,
        doc_no,
        rev: cell_after(head_rows, "REV"),
        date: parse_text_date_field(cell_after(head_rows, "DATE").as_deref(), None),
        from,
        to,
        venue: cell_after(head_rows, "VENUE"),
        attendees,
        parties,
        items,
        actions,
        changes: mom_changes,
    }
}

/// Compare two MOM revisions across the 9 standard items.
pub fn diff_items(a: &MomDocument, b: &MomDocument) -> Vec<MomItemDiff> {
    let mut out = Vec::new();
    for &k in &STANDARD_ITEM_NAMES {
        let ta = match a.items.get(k) {
            Some(MomItemValue::Section(s)) => Some(s.text.as_str()),
            _ => None,
        };
        let tb = match b.items.get(k) {
            Some(MomItemValue::Section(s)) => Some(s.text.as_str()),
            _ => None,
        };
        if ta.unwrap_or("") != tb.unwrap_or("") {
            out.push(MomItemDiff {
                item: k.to_string(),
                before: ta.map(ToString::to_string),
                after: tb.map(ToString::to_string),
            });
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use solvarium_core::safe_zip::zip_write;

    #[test]
    fn docx_roundtrip_and_malformed() {
        let doc_xml = r#"<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
<w:tbl>
  <w:tr><w:tc><w:p><w:r><w:t>DOC NO.</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>MOM-042</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>REV</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>R01</w:t></w:r></w:p></w:tc></w:tr>
  <w:tr><w:tc><w:p><w:r><w:t>DATE</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>23 NOV 25</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>TIME</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>08:00 - 09:30</w:t></w:r></w:p></w:tc></w:tr>
</w:tbl>
<w:p><w:r><w:t>1. HSE Safety</w:t></w:r></w:p>
<w:p><w:commentRangeStart w:id="1"/><w:r><w:t>Zero incidents; wind </w:t></w:r><w:del><w:r><w:delText>12 kn</w:delText></w:r></w:del><w:ins><w:r><w:t>15 kn</w:t></w:r></w:ins></w:p>
</w:body></w:document>"#;
        let comments_xml = r#"<w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:comment w:id="1"><w:p><w:r><w:t>Updated after noon check</w:t></w:r></w:p></w:comment></w:comments>"#;
        let bytes = zip_write(
            &[
                ("word/document.xml", doc_xml.as_bytes()),
                ("word/comments.xml", comments_xml.as_bytes()),
            ],
            6,
        );
        let parsed = read_docx(&bytes).expect("read_docx");
        let mom = mom_from_docx(&parsed);
        assert_eq!(mom.no.as_deref(), Some("042"));
        assert_eq!(mom.date.as_deref(), Some("2025-11-23"));
        assert_eq!(mom.from.as_deref(), Some("08:00"));
        assert_eq!(mom.to.as_deref(), Some("09:30"));
        assert_eq!(mom.changes.len(), 1);
        assert_eq!(mom.changes[0].from, "12 kn");
        assert_eq!(mom.changes[0].to, "15 kn");
        assert_eq!(mom.changes[0].reason, "Updated after noon check");

        assert!(read_docx(b"not a zip").is_err());
        assert!(read_docx(&[]).is_err());
    }
}
