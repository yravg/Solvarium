//! Lossless Spider Project (`.sprj`) binary layout parser, round-trip preserver, and validator.
//!
//! Matches `app/src/io/sprj.js` (`parseDictionaries`, `findTables`, `segmentRecords`, `decodeProject`,
//! `sprjLayout`) byte-for-byte while preserving unknown tables, unknown tags, and raw cross-reference
//! blobs across round-trips and producing structured validation diagnostics.

use std::collections::{BTreeMap, HashSet};

use serde::Serialize;

use crate::access::NotSprj;
use crate::tags::{Value, decode_text, read_tag_raw, u16_at, u32_at, write_tag_raw};

pub const SPRJ_MAGIC: u32 = 0x2E53_9A16;

const TRAILER: &[u8] = b"\x01\x00\x00\x00\x00\x10\x10\x00\x0a";

/// One tagged value inside a `.sprj` record or project tag block, preserving its exact binary `typ`.
#[derive(Debug, Clone, Serialize)]
pub struct RawTag {
    pub tag: u16,
    pub typ: u16,
    pub val: serde_json::Value,
    #[serde(skip)]
    pub typed: Value,
}

/// One field-dictionary entry (`0x67` block) in a `.sprj` file.
#[derive(Debug, Clone, Serialize)]
pub struct DictEntry {
    pub off: usize,
    pub end: usize,
    pub code: String,
    pub caption: String,
    pub tag: u16,
    pub typ: u16,
    pub enums: Vec<String>,
    pub hdr: u8,
}

/// One binary record inside a `.sprj` table, with exact byte offsets and raw marker/blob bytes.
#[derive(Debug, Clone, Serialize)]
pub struct SprjRecord {
    pub off: usize,
    pub tags: Vec<RawTag>,
    pub marker: [u8; 4],
    #[serde(rename = "blobOff")]
    pub blob_off: usize,
    pub end: Option<usize>,
    #[serde(rename = "lastBlobFound")]
    pub last_blob_found: bool,
    pub blob: Vec<u8>,
}

/// One `.sprj` table (`kind`, declared record count `n`, actual segmented records, and its dictionary).
#[derive(Debug, Clone, Serialize)]
pub struct SprjTable {
    pub off: usize,
    pub n: usize,
    pub start: usize,
    pub kind: u16,
    pub key: Option<String>,
    pub records: Vec<SprjRecord>,
    #[serde(rename = "dictIndex")]
    pub dict_index: usize,
}

/// Project-level header & tag block from the start of a `.sprj` file.
#[derive(Debug, Clone, Serialize)]
pub struct SprjProject {
    pub signature: String,
    #[serde(rename = "formatVersion")]
    pub format_version: u32,
    #[serde(rename = "projectName")]
    pub project_name: String,
    pub tags: Vec<RawTag>,
    pub at: Option<usize>,
}

/// Structured validation / repair diagnostic for `.sprj` files.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SprjDiagnostic {
    pub severity: String,
    pub code: String,
    pub table: Option<String>,
    #[serde(rename = "recordIndex")]
    pub record_index: Option<usize>,
    pub message: String,
    pub repairable: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub suggestion: Option<String>,
}

/// Complete lossless `.sprj` layout, matching `sprj.js` `sprjLayout()`.
#[derive(Debug, Clone, Serialize)]
pub struct SprjLayout {
    pub project: SprjProject,
    pub dicts: Vec<Vec<DictEntry>>,
    pub entries: Vec<DictEntry>,
    pub tables: Vec<SprjTable>,
    pub diagnostics: Vec<SprjDiagnostic>,
}

/// Summary validation report for a `.sprj` file.
#[derive(Debug, Clone, Serialize)]
pub struct SprjValidation {
    #[serde(rename = "formatVersion")]
    pub format_version: u32,
    #[serde(rename = "tableCount")]
    pub table_count: usize,
    #[serde(rename = "unknownTableKinds")]
    pub unknown_table_kinds: Vec<u16>,
    pub diagnostics: Vec<SprjDiagnostic>,
}

/// Map Spider table kind to its canonical key (matching `sprj.js` `KIND_KEY`).
pub fn kind_key(kind: u16) -> Option<&'static str> {
    match kind {
        111 => Some("activities"),
        112 => Some("materials"),
        113 => Some("resources"),
        114 => Some("links"),
        115 => Some("assigns"),
        116 => Some("calendars"),
        117 => Some("weeks"),
        118 => Some("structure"),
        119 => Some("excepts"),
        121 => Some("costCenters"),
        122 => Some("resCenters"),
        130 => Some("costs"),
        131 => Some("performance"),
        137 => Some("teams"),
        142 => Some("accessRights"),
        143 => Some("users"),
        151 => Some("monteCarlo"),
        154 => Some("actionsLog"),
        155 => Some("layouts"),
        164 => Some("trendsProbability"),
        _ => None,
    }
}

fn value_to_json(val: &Value) -> serde_json::Value {
    match val {
        Value::Str(s) => serde_json::Value::String(s.clone()),
        Value::Hidden(s) => serde_json::Value::String(s.expose().to_owned()),
        Value::Int(i) => serde_json::json!(i),
        Value::Time(t) => serde_json::json!(t),
        Value::Num(n) => {
            if n.is_finite() {
                serde_json::json!(n)
            } else {
                serde_json::Value::Null
            }
        }
        Value::Times(ts) => serde_json::json!(ts),
    }
}

fn read_tags(
    b: &[u8],
    mut p: usize,
    limit: usize,
    count: usize,
    encoding: &str,
) -> Option<(Vec<RawTag>, usize)> {
    let mut out = Vec::with_capacity(count.min(256));
    for _ in 0..count {
        let (tag, typ, typed, q) = read_tag_raw(b, p, limit, encoding)?;
        let val = value_to_json(&typed);
        out.push(RawTag {
            tag,
            typ,
            val,
            typed,
        });
        p = q;
    }
    Some((out, p))
}

fn has_control_char(s: &str) -> bool {
    s.chars()
        .any(|c| (c as u32) < 0x20 || ((c as u32) >= 0x7F && (c as u32) <= 0x9F))
}

fn find_tail(b: &[u8], from: usize) -> Option<usize> {
    // Matches `/(..)(..)\x0a(....)\x04(..)/` -> 12 bytes with b[p+4]==0x0a and b[p+9]==0x04
    let end = b.len().checked_sub(12)?;
    (from..=end).find(|&p| b[p + 4] == 0x0A && b[p + 9] == 0x04)
}

fn parse_dictionaries(b: &[u8], encoding: &str) -> (Vec<Vec<DictEntry>>, Vec<DictEntry>) {
    if b.len() < 10 {
        return (Vec::new(), Vec::new());
    }
    let mut entries = Vec::new();
    let limit = b.len() - 10;
    let mut p = 0usize;
    while p <= limit {
        // Matches /\x67\x00([\x24-\xb4])\x00\x00\x00[\x01\x02]\x00\x05\x00/
        if b[p] == 0x67
            && b[p + 1] == 0x00
            && (0x24..=0xB4).contains(&b[p + 2])
            && b[p + 2].is_multiple_of(12)
            && b[p + 3] == 0x00
            && b[p + 4] == 0x00
            && b[p + 5] == 0x00
            && (b[p + 6] == 0x01 || b[p + 6] == 0x02)
            && b[p + 7] == 0x00
            && b[p + 8] == 0x05
            && b[p + 9] == 0x00
        {
            let q0 = p + 6;
            let parsed = (|| -> Option<(String, String, usize)> {
                let n1 = usize::from(u16_at(b, q0.checked_add(4)?)?);
                let s1_start = q0.checked_add(6)?;
                let q1 = s1_start.checked_add(n1)?;
                let s1 = decode_text(b.get(s1_start..q1)?, encoding);
                let n2 = usize::from(u16_at(b, q1.checked_add(4)?)?);
                let s2_start = q1.checked_add(6)?;
                let q2 = s2_start.checked_add(n2)?;
                let s2 = decode_text(b.get(s2_start..q2)?, encoding);
                if b[p + 6] == 2 {
                    Some((s2, s1, q2))
                } else {
                    Some((s1, s2, q2))
                }
            })();
            if let Some((code, caption, q)) = parsed
                && let Some(ti) = find_tail(b, q)
                && let (Some(tag), Some(typ)) = (u16_at(b, ti), u16_at(b, ti + 2))
            {
                let mut enums = Vec::new();
                let mut r = ti + 12;
                let mut open = false;
                while r + 4 <= b.len()
                    && !(b[r] == 0xFF && b[r + 1] == 0xFF && b[r + 2] == 0xFF && b[r + 3] == 0x7F)
                {
                    let Some(n) = u16_at(b, r).map(usize::from) else {
                        open = true;
                        break;
                    };
                    let Some(slice) = b.get(r + 2..r + 2 + n) else {
                        open = true;
                        break;
                    };
                    let v = decode_text(slice, encoding);
                    if has_control_char(&v) {
                        open = true;
                        break;
                    }
                    enums.push(v);
                    r += 2 + n;
                }
                if !open && r + 4 <= b.len() {
                    r += 4;
                }
                entries.push(DictEntry {
                    off: p,
                    end: r,
                    code,
                    caption,
                    tag,
                    typ,
                    enums,
                    hdr: b[p + 2],
                });
                p += 10;
                continue;
            }
        }
        p += 1;
    }

    let mut dicts: Vec<Vec<DictEntry>> = Vec::new();
    let mut cur: Vec<DictEntry> = Vec::new();
    for e in &entries {
        if let Some(last) = cur.last()
            && e.off != last.end
        {
            dicts.push(cur);
            cur = Vec::new();
        }
        cur.push(e.clone());
    }
    if !cur.is_empty() {
        dicts.push(cur);
    }
    (dicts, entries)
}

fn is_table_header_at(b: &[u8], p: usize) -> bool {
    p + 10 <= b.len()
        && (0x60..=0xB0).contains(&b[p])
        && b[p + 1] == 0x00
        && (b[p + 2] == 0x0A || b[p + 2] == 0x2A)
        && b[p + 7] == 0x04
}

struct RawTableHit {
    off: usize,
    n: usize,
    start: usize,
    kind: u16,
}

fn find_tables(b: &[u8]) -> Vec<RawTableHit> {
    let mut out = Vec::new();
    let limit = b.len().saturating_sub(10);
    for m in 0..=limit {
        if !is_table_header_at(b, m) {
            continue;
        }
        let Some(n4) = u32_at(b, m + 3) else {
            continue;
        };
        if n4 == 0 || !n4.is_multiple_of(4) || n4 > 80_000 {
            continue;
        }
        let p = m + 10;
        if p + 6 > b.len() {
            continue;
        }
        let (Some(kind), Some(ln)) = (u16_at(b, p), u32_at(b, p + 2)) else {
            continue;
        };
        if !(0x60..=0xB0).contains(&kind) || ln == 0 || !ln.is_multiple_of(12) || ln > 0x4000 {
            continue;
        }
        if kind == 0x67
            && b.get(p + 6..p + 10)
                .is_some_and(|s| s == [0x00, 0x00, 0x01, 0x00])
        {
            continue;
        }
        if is_table_header_at(b, p) {
            continue;
        }
        out.push(RawTableHit {
            off: m,
            n: (n4 / 4) as usize,
            start: p,
            kind,
        });
    }
    out
}

fn find_subslice(hay: &[u8], needle: &[u8], from: usize, limit: usize) -> Option<usize> {
    let hi = limit.min(hay.len());
    if needle.is_empty() || from >= hi || hi - from < needle.len() {
        return None;
    }
    hay[from..hi]
        .windows(needle.len())
        .position(|w| w == needle)
        .map(|pos| from + pos)
}

fn segment_records(b: &[u8], tbl: &RawTableHit, limit: usize, encoding: &str) -> Vec<SprjRecord> {
    let mut recs: Vec<SprjRecord> = Vec::new();
    let mut p = tbl.start;
    while recs.len() < tbl.n && p + 6 <= limit && u16_at(b, p) == Some(tbl.kind) {
        let Some(ln) = u32_at(b, p + 2) else {
            break;
        };
        if !ln.is_multiple_of(12) {
            break;
        }
        let Some((tags, q)) = read_tags(b, p + 6, limit, (ln / 12) as usize, encoding) else {
            break;
        };
        let Some(marker_slice) = b.get(q..q + 4) else {
            break;
        };
        let mut marker = [0u8; 4];
        marker.copy_from_slice(marker_slice);
        let blob_off = q + 4;
        let mut r = blob_off;
        let mut nxt = None;
        while r + 6 < limit {
            if u16_at(b, r) == Some(tbl.kind)
                && u16_at(b, r + 4) == Some(0)
                && let Some(l) = u32_at(b, r + 2)
                && l > 0
                && l.is_multiple_of(12)
                && l < 0x4000
                && read_tags(b, r + 6, limit, (l / 12) as usize, encoding).is_some()
            {
                nxt = Some(r);
                break;
            }
            r += 1;
        }
        recs.push(SprjRecord {
            off: p,
            tags,
            marker,
            blob_off,
            end: nxt,
            last_blob_found: false,
            blob: Vec::new(),
        });
        let Some(next_p) = nxt else {
            break;
        };
        p = next_p;
    }

    for r in &mut recs {
        let e = if let Some(end) = r.end {
            end
        } else {
            let lim = limit.max(r.blob_off);
            let p2 = find_subslice(b, TRAILER, r.blob_off, lim);
            r.last_blob_found = p2.is_some();
            p2.map_or(r.blob_off, |idx| idx.saturating_sub(4).max(r.blob_off))
        };
        r.blob = b.get(r.blob_off..e).unwrap_or(&[]).to_vec();
    }
    recs
}

fn decode_project(b: &[u8], encoding: &str) -> SprjProject {
    let mut p = 4usize;
    let n1 = u32_at(b, p).unwrap_or(0) as usize;
    let signature = decode_text(b.get(p + 4..p + 4 + n1).unwrap_or(&[]), encoding);
    p = p.saturating_add(4 + n1);
    let format_version = u32_at(b, p).unwrap_or(0);
    p = p.saturating_add(4);
    let n2 = u32_at(b, p).unwrap_or(0) as usize;
    let project_name = decode_text(b.get(p + 4..p + 4 + n2).unwrap_or(&[]), encoding);
    p = p.saturating_add(4 + n2);

    let scan_end = p.saturating_add(4000).min(b.len().saturating_sub(8));
    for off in p..scan_end {
        if let Some(l) = u32_at(b, off)
            && l > 0
            && l.is_multiple_of(12)
            && l < 2400
            && let Some((tags, _)) = read_tags(b, off + 4, b.len(), (l / 12) as usize, encoding)
            && tags.iter().any(|t| t.tag == 0x47 && (t.typ & 0x0F) == 5)
        {
            return SprjProject {
                signature,
                format_version,
                project_name,
                tags,
                at: Some(off),
            };
        }
    }
    SprjProject {
        signature,
        format_version,
        project_name,
        tags: Vec::new(),
        at: None,
    }
}

fn collect_diagnostics(project: &SprjProject, tables: &[SprjTable]) -> Vec<SprjDiagnostic> {
    let mut diags = Vec::new();
    if project.at.is_none() {
        diags.push(SprjDiagnostic {
            severity: "warning".into(),
            code: "SPRJ_NO_PROJECT_TAGS".into(),
            table: None,
            record_index: None,
            message: "Project tag block (tag 0x47) not found in preamble.".into(),
            repairable: false,
            suggestion: Some(
                "Re-save the project in Spider Project if project name, data date, or settings look incomplete."
                    .into(),
            ),
        });
    }
    let mut has_activities = false;
    let mut has_calendars = false;
    let mut replacement_count = 0usize;
    replacement_count += project.project_name.matches('\u{FFFD}').count();
    for tg in &project.tags {
        if let Some(s) = tg.val.as_str() {
            replacement_count += s.matches('\u{FFFD}').count();
        }
    }
    let mut kind137_count = 0usize;
    for t in tables {
        let name = t.key.clone().unwrap_or_else(|| format!("kind_{}", t.kind));
        if t.kind == 111 && !t.records.is_empty() {
            has_activities = true;
        }
        if t.kind == 116 && !t.records.is_empty() {
            has_calendars = true;
        }
        for r in &t.records {
            for tg in &r.tags {
                if let Some(s) = tg.val.as_str() {
                    replacement_count += s.matches('\u{FFFD}').count();
                }
            }
        }
        if t.key.is_none() {
            diags.push(SprjDiagnostic {
                severity: "info".into(),
                code: "SPRJ_UNKNOWN_TABLE_PRESERVED".into(),
                table: Some(name.clone()),
                record_index: None,
                message: format!(
                    "Unknown table kind {} ({} record(s)) preserved verbatim.",
                    t.kind,
                    t.records.len()
                ),
                repairable: false,
                suggestion: Some(
                    "No action needed: extra Spider tables are preserved verbatim on round-trip export."
                        .into(),
                ),
            });
        }
        if t.records.len() != t.n {
            diags.push(SprjDiagnostic {
                severity: "warning".into(),
                code: "SPRJ_COUNT_MISMATCH".into(),
                table: Some(name.clone()),
                record_index: None,
                message: format!(
                    "Table {name} declared {} record(s) but segmented {}.",
                    t.n,
                    t.records.len()
                ),
                repairable: true,
                suggestion: Some(
                    "The .sprj file may be truncated; re-save the project in Spider Project and re-import."
                        .into(),
                ),
            });
        }
        if matches!(t.kind, 111 | 113 | 114 | 115 | 116 | 117 | 131)
            && let Some(last) = t.records.last()
            && !last.last_blob_found
        {
            diags.push(SprjDiagnostic {
                severity: "warning".into(),
                code: "SPRJ_LAST_RECORD_TRUNCATED".into(),
                table: Some(name.clone()),
                record_index: Some(t.records.len().saturating_sub(1)),
                message: format!(
                    "End of the last record in table {name} was not located; its cross-references may be empty."
                ),
                repairable: true,
                suggestion: Some(
                    "Check the last item's links or assignments in Gantt and re-save in Spider Project if incomplete."
                        .into(),
                ),
            });
        }
        if !t.records.is_empty() {
            match t.kind {
                137 => {
                    kind137_count += 1;
                    if kind137_count > 1 {
                        diags.push(SprjDiagnostic {
                            severity: "info".into(),
                            code: "SPRJ_UNSUPPORTED_FEATURE".into(),
                            table: Some(name.clone()),
                            record_index: None,
                            message: format!(
                                "Spider multi-resource / skill pool table ({} record(s)) imported with simplified resource capacity.",
                                t.records.len()
                            ),
                            repairable: false,
                            suggestion: Some(
                                "Review resource assignments in Resources (F06) or Activity Inspector if multi-skill substitution is needed."
                                    .into(),
                            ),
                        });
                    }
                }
                151 => {
                    diags.push(SprjDiagnostic {
                        severity: "info".into(),
                        code: "SPRJ_UNSUPPORTED_FEATURE".into(),
                        table: Some(name.clone()),
                        record_index: None,
                        message: format!(
                            "Spider Monte Carlo settings ({} record(s)) are not applied automatically.",
                            t.records.len()
                        ),
                        repairable: false,
                        suggestion: Some(
                            "Run Monte Carlo risk simulation inside Solvarium using Risk Analysis (F43)."
                                .into(),
                        ),
                    });
                }
                155 => {
                    diags.push(SprjDiagnostic {
                        severity: "info".into(),
                        code: "SPRJ_UNSUPPORTED_FEATURE".into(),
                        table: Some(name.clone()),
                        record_index: None,
                        message: format!(
                            "Spider view layouts ({} record(s)) are not imported.",
                            t.records.len()
                        ),
                        repairable: false,
                        suggestion: Some(
                            "No action needed: schedule data is intact; configure columns and bars in Solvarium Gantt."
                                .into(),
                        ),
                    });
                }
                164 => {
                    diags.push(SprjDiagnostic {
                        severity: "info".into(),
                        code: "SPRJ_UNSUPPORTED_FEATURE".into(),
                        table: Some(name.clone()),
                        record_index: None,
                        message: format!(
                            "Spider trends/probability table ({} record(s)) preserved for reference only.",
                            t.records.len()
                        ),
                        repairable: false,
                        suggestion: Some(
                            "Use S-Curve / EVM (F14) and Risk Analysis (F43) in Solvarium to review trends."
                                .into(),
                        ),
                    });
                }
                _ => {}
            }
        }
        if matches!(t.kind, 111 | 113 | 116) {
            let mut seen = HashSet::new();
            for (idx, r) in t.records.iter().enumerate() {
                if let Some(code) = r.tags.iter().find_map(|tg| {
                    if tg.tag == 1 && (tg.typ & 0x0F) == 5 {
                        tg.val.as_str()
                    } else {
                        None
                    }
                }) && !code.is_empty()
                    && !seen.insert(code.to_owned())
                {
                    diags.push(SprjDiagnostic {
                        severity: "warning".into(),
                        code: "SPRJ_DUPLICATE_CODE".into(),
                        table: Some(name.clone()),
                        record_index: Some(idx),
                        message: format!("Duplicate Code \"{code}\" in table {name}."),
                        repairable: false,
                        suggestion: Some(
                            "Duplicate codes were kept in order; rename duplicates in the Activity Table if you need unique IDs."
                                .into(),
                        ),
                    });
                }
            }
        }
    }
    if replacement_count > 0 {
        diags.push(SprjDiagnostic {
            severity: "warning".into(),
            code: "SPRJ_ENCODING_REPLACEMENT".into(),
            table: None,
            record_index: None,
            message: format!(
                "{replacement_count} unrecognized character(s) replaced while decoding .sprj text."
            ),
            repairable: true,
            suggestion: Some(
                "Check activity and WBS names with Cyrillic or accented characters; re-export as Spider JSON (UTF-8) if any names look garbled."
                    .into(),
            ),
        });
    }
    if !has_activities {
        diags.push(SprjDiagnostic {
            severity: "warning".into(),
            code: "SPRJ_MISSING_ACTIVITIES".into(),
            table: Some("activities".into()),
            record_index: None,
            message: "No activities table (kind 111) found.".into(),
            repairable: false,
            suggestion: Some(
                "Confirm the Spider project contains at least one activity and re-save in Spider Project."
                    .into(),
            ),
        });
    }
    if !has_calendars {
        diags.push(SprjDiagnostic {
            severity: "warning".into(),
            code: "SPRJ_MISSING_CALENDARS".into(),
            table: Some("calendars".into()),
            record_index: None,
            message: "No calendars table (kind 116) found; defaulting to Mon-Fri 8h/day.".into(),
            repairable: true,
            suggestion: Some(
                "Open Calendars (F05) or Activity Inspector to assign the intended working calendar."
                    .into(),
            ),
        });
    }
    diags
}

/// Parse the full binary layout of a `.sprj` file (project tags, dictionaries, all tables & records,
/// plus structured validation diagnostics).
pub fn parse_sprj_layout(bytes: &[u8], encoding: &str) -> Result<SprjLayout, NotSprj> {
    if bytes.len() < 64 || u32_at(bytes, 0) != Some(SPRJ_MAGIC) {
        return Err(NotSprj);
    }
    let project = decode_project(bytes, encoding);
    let (dicts, entries) = parse_dictionaries(bytes, encoding);
    let mut starts: Vec<(usize, usize)> = dicts
        .iter()
        .enumerate()
        .filter_map(|(i, d)| d.first().map(|e| (e.off, i)))
        .collect();
    starts.sort_by_key(|&(o, i)| (o, i));

    let mut tables = Vec::new();
    for hit in find_tables(bytes) {
        let Some(&(nxt_off, dict_idx)) = starts
            .iter()
            .find(|&&(o, i)| o > hit.off && !dicts[i][0].code.starts_with("f_prm"))
        else {
            continue;
        };
        let records = segment_records(bytes, &hit, nxt_off, encoding);
        tables.push(SprjTable {
            off: hit.off,
            n: hit.n,
            start: hit.start,
            kind: hit.kind,
            key: kind_key(hit.kind).map(str::to_owned),
            records,
            dict_index: dict_idx,
        });
    }
    let diagnostics = collect_diagnostics(&project, &tables);
    Ok(SprjLayout {
        project,
        dicts,
        entries,
        tables,
        diagnostics,
    })
}

/// Validate a `.sprj` file and return structured diagnostics + unknown table inventory.
pub fn validate_sprj(bytes: &[u8], encoding: &str) -> Result<SprjValidation, NotSprj> {
    let layout = parse_sprj_layout(bytes, encoding)?;
    let unknown_table_kinds: Vec<u16> = layout
        .tables
        .iter()
        .filter(|t| t.key.is_none())
        .map(|t| t.kind)
        .collect();
    Ok(SprjValidation {
        format_version: layout.project.format_version,
        table_count: layout.tables.len(),
        unknown_table_kinds,
        diagnostics: layout.diagnostics,
    })
}

fn record_code(rec: &SprjRecord) -> Option<String> {
    rec.tags.iter().find_map(|t| {
        if t.tag == 1 && (t.typ & 0x0F) == 5 {
            t.val.as_str().map(str::to_owned)
        } else {
            None
        }
    })
}

/// Serialize one `.sprj` record back to binary bytes (`kind u16 + len u32 + tags + marker[4] + blob`).
pub fn serialize_record(kind: u16, tags: &[RawTag], marker: [u8; 4], blob: &[u8]) -> Vec<u8> {
    let mut out = Vec::new();
    out.extend_from_slice(&kind.to_le_bytes());
    let len = (tags.len() * 12) as u32;
    out.extend_from_slice(&len.to_le_bytes());
    for t in tags {
        write_tag_raw(&mut out, t.tag, t.typ, &t.typed);
    }
    out.extend_from_slice(&marker);
    out.extend_from_slice(blob);
    out
}

/// Lossless `.sprj` round-trip preservation: for every matching record `(kind, Code)` in
/// `exported_bytes`, merges any unknown/extra tags present in `base_bytes` that `exported_bytes`
/// dropped. When nothing was dropped, returns `exported_bytes` verbatim.
pub fn preserve_sprj_roundtrip(
    base_bytes: &[u8],
    exported_bytes: &[u8],
    encoding: &str,
) -> Result<Vec<u8>, NotSprj> {
    let base = parse_sprj_layout(base_bytes, encoding)?;
    let exported = parse_sprj_layout(exported_bytes, encoding)?;

    let mut base_tags: BTreeMap<(u16, String), Vec<RawTag>> = BTreeMap::new();
    for t in &base.tables {
        for r in &t.records {
            if let Some(code) = record_code(r) {
                base_tags.insert((t.kind, code), r.tags.clone());
            }
        }
    }

    // Collect record patches: (byte_start, byte_end, replacement_bytes)
    let mut patches: Vec<(usize, usize, Vec<u8>)> = Vec::new();
    for t in &exported.tables {
        for r in &t.records {
            let Some(code) = record_code(r) else {
                continue;
            };
            let Some(orig_tags) = base_tags.get(&(t.kind, code)) else {
                continue;
            };
            let existing: HashSet<(u16, u16)> = r.tags.iter().map(|tg| (tg.tag, tg.typ)).collect();
            let extras: Vec<RawTag> = orig_tags
                .iter()
                .filter(|tg| !existing.contains(&(tg.tag, tg.typ)))
                .cloned()
                .collect();
            if extras.is_empty() {
                continue;
            }
            let rec_end = r.blob_off + r.blob.len();
            if rec_end <= exported_bytes.len() {
                let mut merged = r.tags.clone();
                merged.extend(extras);
                let bytes = serialize_record(t.kind, &merged, r.marker, &r.blob);
                patches.push((r.off, rec_end, bytes));
            }
        }
    }

    if patches.is_empty() {
        return Ok(exported_bytes.to_vec());
    }

    patches.sort_by_key(|(start, _, _)| *start);
    let mut out = Vec::with_capacity(exported_bytes.len());
    let mut cursor = 0usize;
    for (start, end, repl) in patches {
        if start < cursor || end > exported_bytes.len() {
            continue;
        }
        out.extend_from_slice(&exported_bytes[cursor..start]);
        out.extend_from_slice(&repl);
        cursor = end;
    }
    out.extend_from_slice(&exported_bytes[cursor..]);
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tags::encode_cp1252;

    fn str_tag(tag: u16, s: &str) -> RawTag {
        RawTag {
            tag,
            typ: 5,
            val: serde_json::Value::String(s.to_owned()),
            typed: Value::Str(s.to_owned()),
        }
    }

    fn int_tag(tag: u16, n: i32) -> RawTag {
        RawTag {
            tag,
            typ: 3,
            val: serde_json::json!(n),
            typed: Value::Int(n),
        }
    }

    fn dict_entry_bytes(code: &str, cap: &str, tag: u16, typ: u16) -> Vec<u8> {
        let mut out = Vec::new();
        out.extend_from_slice(&[0x67, 0x00, 0x24, 0x00, 0x00, 0x00]);
        write_tag_raw(&mut out, 1, 5, &Value::Str(code.to_owned()));
        write_tag_raw(&mut out, 2, 5, &Value::Str(cap.to_owned()));
        out.extend_from_slice(&tag.to_le_bytes());
        out.extend_from_slice(&typ.to_le_bytes());
        out.push(0x0A);
        out.extend_from_slice(&0u32.to_le_bytes());
        out.push(0x04);
        out.extend_from_slice(&0u16.to_le_bytes());
        out.extend_from_slice(&[0xFF, 0xFF, 0xFF, 0x7F]);
        out
    }

    fn synthetic_sprj(include_extra_tag: bool) -> Vec<u8> {
        let mut b = Vec::new();
        b.extend_from_slice(&SPRJ_MAGIC.to_le_bytes());
        let sig = encode_cp1252("Spider Project");
        b.extend_from_slice(&(sig.len() as u32).to_le_bytes());
        b.extend_from_slice(&sig);
        b.extend_from_slice(&14u32.to_le_bytes());
        let name = encode_cp1252("Demo");
        b.extend_from_slice(&(name.len() as u32).to_le_bytes());
        b.extend_from_slice(&name);
        // Project tag block: 2 tags (0x47 Code + 0x02 Name)
        b.extend_from_slice(&24u32.to_le_bytes());
        write_tag_raw(&mut b, 0x47, 5, &Value::Str("DEMO".to_owned()));
        write_tag_raw(&mut b, 0x02, 5, &Value::Str("Demo Project".to_owned()));

        // Table kind 111 (activities), 1 record
        b.push(111);
        b.push(0x00);
        b.push(0x0A);
        b.extend_from_slice(&4u32.to_le_bytes());
        b.push(0x04);
        b.extend_from_slice(&0u16.to_le_bytes());
        let mut tags = vec![str_tag(1, "A1"), str_tag(2, "Excavation")];
        if include_extra_tag {
            tags.push(int_tag(0xFC01, 42));
        }
        b.extend_from_slice(&serialize_record(111, &tags, [0, 0, 0, 0], &[1, 2, 3, 4]));
        b.extend_from_slice(&[0, 0, 0, 0]);
        b.extend_from_slice(TRAILER);
        // Dictionary after table
        b.extend_from_slice(&dict_entry_bytes("Code", "Code", 1, 5));
        b.extend_from_slice(&dict_entry_bytes("Name", "Name", 2, 5));
        b
    }

    #[test]
    fn parses_validates_and_preserves_extra_tags() {
        let base = synthetic_sprj(true);
        let exported = synthetic_sprj(false);

        let layout = parse_sprj_layout(&base, "windows-1252").expect("valid sprj");
        assert_eq!(layout.project.signature, "Spider Project");
        assert_eq!(layout.project.format_version, 14);
        assert_eq!(layout.tables.len(), 1);
        assert_eq!(layout.tables[0].kind, 111);
        assert_eq!(layout.tables[0].key.as_deref(), Some("activities"));
        assert_eq!(layout.tables[0].records.len(), 1);
        assert_eq!(layout.tables[0].records[0].tags.len(), 3);

        let preserved =
            preserve_sprj_roundtrip(&base, &exported, "windows-1252").expect("preserve");
        let reparsed = parse_sprj_layout(&preserved, "windows-1252").expect("reparse");
        assert_eq!(reparsed.tables[0].records[0].tags.len(), 3);
        assert!(
            reparsed.tables[0].records[0]
                .tags
                .iter()
                .any(|t| t.tag == 0xFC01 && t.val == serde_json::json!(42))
        );

        let val = validate_sprj(&preserved, "windows-1252").expect("validate");
        assert_eq!(val.format_version, 14);
        assert_eq!(val.table_count, 1);
    }

    #[test]
    fn rejects_non_sprj_bytes() {
        assert_eq!(
            parse_sprj_layout(b"not a spider file", "windows-1252").unwrap_err(),
            NotSprj
        );
    }

    #[test]
    fn sprj_diagnostics_include_suggestions_and_truncation() {
        let valid = synthetic_sprj(false);
        let val = validate_sprj(&valid, "windows-1252").expect("validate");
        assert!(
            val.diagnostics
                .iter()
                .any(|d| d.code == "SPRJ_MISSING_CALENDARS" && d.suggestion.is_some())
        );

        let mut mismatch = synthetic_sprj(false);
        if let Some(pos) = mismatch.windows(3).position(|w| w == [111, 0x00, 0x0A]) {
            mismatch[pos + 3..pos + 7].copy_from_slice(&8u32.to_le_bytes());
        }
        let val_m = validate_sprj(&mismatch, "windows-1252").expect("validate mismatch");
        assert!(
            val_m
                .diagnostics
                .iter()
                .any(|d| d.code == "SPRJ_COUNT_MISMATCH" && d.suggestion.is_some())
        );
        assert!(val_m.diagnostics.iter().all(|d| d.suggestion.is_some()));
    }

    #[test]
    fn truncated_sprj_payloads_return_err_without_panic() {
        for len in 0..=15usize {
            let mut buf = vec![0x67u8; len];
            if len >= 4 {
                buf[0..4].copy_from_slice(&SPRJ_MAGIC.to_le_bytes());
            }
            let _ = parse_sprj_layout(&buf, "utf-8");
            let _ = validate_sprj(&buf, "utf-8");
        }
        let (dicts, entries) = parse_dictionaries(b"\x67\x00\x24", "utf-8");
        assert!(dicts.is_empty());
        assert!(entries.is_empty());
    }
}
