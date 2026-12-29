//! Site Progress `.xlsx` export, parser, and diff applier
//! (port of `app/src/io/progressSheetXlsx.ts`).

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use solvarium_core::safe_zip::{SafeUnzipOpts, safe_unzip, zip_write};

use crate::date::{civil_from_days, days_from_civil};

pub const PROGRESS_XLSX_MIME: &str =
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

pub const PROGRESS_SHEET_HEADERS: [&str; 11] = [
    "Activity ID",
    "Activity Name",
    "WBS",
    "Planned Start",
    "Planned Finish",
    "Status",
    "% Complete",
    "Actual Start",
    "Actual Finish",
    "Remaining Duration",
    "Site Notes",
];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProgressFieldChange {
    pub field: String,
    pub label: String,
    pub before: String,
    pub after: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProgressActivityPatch {
    pub status: String,
    pub pct: i64,
    #[serde(rename = "actualStart")]
    pub actual_start: String,
    #[serde(rename = "actualFinish")]
    pub actual_finish: String,
    #[serde(rename = "remDur")]
    pub rem_dur: i64,
    #[serde(rename = "siteNotes")]
    pub site_notes: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProgressActivityDiff {
    pub id: String,
    pub name: String,
    pub fields: Vec<ProgressFieldChange>,
    pub patch: ProgressActivityPatch,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SiteProgressParseResult {
    pub ok: bool,
    #[serde(rename = "sheetName")]
    pub sheet_name: String,
    #[serde(rename = "totalRows")]
    pub total_rows: usize,
    #[serde(rename = "matchedCount")]
    pub matched_count: usize,
    #[serde(rename = "unchangedCount")]
    pub unchanged_count: usize,
    pub changes: Vec<ProgressActivityDiff>,
    #[serde(rename = "unknownIds")]
    pub unknown_ids: Vec<String>,
    pub warnings: Vec<String>,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SiteProgressExportResult {
    pub bytes: Vec<u8>,
    pub filename: String,
    pub row_count: usize,
    pub mime: &'static str,
}

struct SiteProgressRow {
    id: String,
    name: String,
    wbs: String,
    planned_start: String,
    planned_finish: String,
    status: String,
    pct: i64,
    actual_start: String,
    actual_finish: String,
    rem_dur: i64,
    site_notes: String,
}

fn xml_esc(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            _ => out.push(c),
        }
    }
    out
}

fn xml_unesc(s: &str) -> String {
    s.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&amp;", "&")
}

fn col_letter(n: usize) -> String {
    let mut out = String::new();
    let mut idx = n + 1;
    while idx > 0 {
        let ch = char::from(b'A' + ((idx - 1) % 26) as u8);
        out.insert(0, ch);
        idx = (idx - 1) / 26;
    }
    out
}

fn col_index_from_ref(r: &str) -> usize {
    let mut n = 0usize;
    for b in r.bytes() {
        if b.is_ascii_alphabetic() {
            n = n * 26 + usize::from(b.to_ascii_uppercase() - b'A' + 1);
        }
    }
    n.saturating_sub(1)
}

fn parse_iso_days(iso: &str) -> Option<i64> {
    let s = iso.trim();
    if s.len() < 10 {
        return None;
    }
    let y: i32 = s.get(0..4)?.parse().ok()?;
    let m: u32 = s.get(5..7)?.parse().ok()?;
    let d: u32 = s.get(8..10)?.parse().ok()?;
    if s.as_bytes().get(4) != Some(&b'-') || s.as_bytes().get(7) != Some(&b'-') {
        return None;
    }
    Some(days_from_civil(y, m, d))
}

fn day_to_iso(start_iso: &str, day_offset: i64) -> String {
    let base = parse_iso_days(start_iso).unwrap_or_else(|| days_from_civil(2026, 1, 5));
    let (y, m, d) = civil_from_days(base + day_offset);
    format!("{y:04}-{m:02}-{d:02}")
}

fn iso_to_day_offset(start_iso: &str, target_iso: &str) -> Option<i64> {
    let t1 = parse_iso_days(start_iso)?;
    let t2 = parse_iso_days(target_iso)?;
    Some(t2 - t1)
}

fn normalize_status(raw: Option<&str>, pct_fallback: i64) -> String {
    let s = raw.unwrap_or("").trim().to_ascii_lowercase();
    if matches!(
        s.as_str(),
        "complete" | "completed" | "done" | "tk_complete" | "100%"
    ) {
        return "Complete".to_owned();
    }
    if matches!(
        s.as_str(),
        "in progress" | "active" | "started" | "tk_active"
    ) {
        return "In Progress".to_owned();
    }
    if matches!(
        s.as_str(),
        "not started" | "planned" | "tk_notstart" | "open"
    ) {
        return "Not Started".to_owned();
    }
    if pct_fallback >= 100 {
        "Complete".to_owned()
    } else if pct_fallback > 0 {
        "In Progress".to_owned()
    } else {
        "Not Started".to_owned()
    }
}

fn is_valid_iso_date(s: &str) -> bool {
    s.len() == 10 && parse_iso_days(s).is_some()
}

fn normalize_date_cell(raw: &str) -> String {
    let s = raw.trim();
    if s.is_empty() {
        return String::new();
    }
    if s.len() >= 10 && parse_iso_days(&s[..10]).is_some() {
        return s[..10].to_owned();
    }
    let sep = if s.contains('/') {
        '/'
    } else if s.contains('-') {
        '-'
    } else {
        '\0'
    };
    if sep != '\0' {
        let parts: Vec<&str> = s.split(sep).collect();
        if parts.len() == 3
            && parts[2].len() == 4
            && let (Ok(a), Ok(b), Ok(y)) = (
                parts[0].parse::<u32>(),
                parts[1].parse::<u32>(),
                parts[2].parse::<i32>(),
            )
        {
            let (m, d) = if a > 12 { (b, a) } else { (a, b) };
            if (1..=12).contains(&m) && (1..=31).contains(&d) {
                return format!("{y:04}-{m:02}-{d:02}");
            }
        }
    }
    if let Ok(num) = s.parse::<f64>()
        && num.is_finite()
        && num > 25_000.0
        && num < 80_000.0
    {
        let epoch = days_from_civil(1899, 12, 30);
        let (y, m, d) = civil_from_days(epoch + num.floor() as i64);
        return format!("{y:04}-{m:02}-{d:02}");
    }
    s.to_owned()
}

fn val_f64(v: Option<&Value>) -> Option<f64> {
    match v? {
        Value::Number(n) => n.as_f64().filter(|x| x.is_finite()),
        Value::String(s) => s.trim().parse::<f64>().ok().filter(|x| x.is_finite()),
        _ => None,
    }
}

fn build_rows_from_project(
    project: &Value,
    cpm: Option<&Value>,
    start_iso: &str,
) -> Vec<SiteProgressRow> {
    let acts = project
        .get("activities")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let s_map = cpm.and_then(|c| c.get("S").or_else(|| c.get("ES")));
    let f_map = cpm.and_then(|c| c.get("F").or_else(|| c.get("EF")));

    acts.iter()
        .map(|a| {
            let id = a.get("id").and_then(Value::as_str).unwrap_or("").to_owned();
            let dur = val_f64(a.get("dur")).unwrap_or(0.0).round().max(0.0) as i64;
            let s_day = s_map
                .and_then(|m| val_f64(m.get(&id)))
                .map(|x| x.round() as i64)
                .unwrap_or(0);
            let f_day = f_map
                .and_then(|m| val_f64(m.get(&id)))
                .map(|x| x.round() as i64)
                .unwrap_or(s_day + dur);
            let planned_start = day_to_iso(start_iso, s_day);
            let planned_finish = day_to_iso(
                start_iso,
                if dur > 0 { s_day.max(f_day - 1) } else { s_day },
            );
            let pct = (val_f64(a.get("pct")).unwrap_or(0.0).round() as i64).clamp(0, 100);
            let status = normalize_status(a.get("status").and_then(Value::as_str), pct);
            let rem_dur = if let Some(rd) = val_f64(a.get("remDur")) {
                (rd.round() as i64).max(0)
            } else if status == "Complete" {
                0
            } else {
                ((dur as f64 * (1.0 - pct as f64 / 100.0)).round() as i64).max(0)
            };
            let actual_start = a
                .get("actualStartISO")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
                .map(|s| s.chars().take(10).collect())
                .or_else(|| {
                    val_f64(a.get("actualStart")).map(|d| day_to_iso(start_iso, d.round() as i64))
                })
                .unwrap_or_default();
            let actual_finish = a
                .get("actualFinishISO")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
                .map(|s| s.chars().take(10).collect())
                .or_else(|| {
                    val_f64(a.get("actualFinish")).map(|d| day_to_iso(start_iso, d.round() as i64))
                })
                .unwrap_or_default();
            let site_notes = a
                .get("siteNotes")
                .or_else(|| a.get("note"))
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_owned();
            let name = a
                .get("name")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
                .unwrap_or(&id)
                .to_owned();
            let wbs = a
                .get("wbs")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_owned();

            SiteProgressRow {
                id,
                name,
                wbs,
                planned_start,
                planned_finish,
                status,
                pct,
                actual_start,
                actual_finish,
                rem_dur,
                site_notes,
            }
        })
        .collect()
}

fn sanitize_slug(raw: &str) -> String {
    let mut out = String::new();
    let mut in_bad = false;
    for ch in raw.trim().chars() {
        if ch.is_ascii_alphanumeric() || ch == '_' || ch == '.' || ch == '-' {
            out.push(ch);
            in_bad = false;
        } else if !in_bad {
            out.push('_');
            in_bad = true;
        }
    }
    if out.is_empty() {
        "schedule".to_owned()
    } else {
        out
    }
}

/// Export a site-progress `.xlsx` workbook with locked identity columns (A:E) and editable progress columns (F:K).
pub fn export_site_progress_sheet_xlsx(
    project: &Value,
    cpm: Option<&Value>,
    start_iso: &str,
) -> SiteProgressExportResult {
    let rows = build_rows_from_project(project, cpm, start_iso);
    let raw_slug = project
        .get("code")
        .or_else(|| project.get("name"))
        .and_then(Value::as_str)
        .unwrap_or("schedule");
    let slug = sanitize_slug(raw_slug);
    let dd_iso = val_f64(project.get("dataDate"))
        .map(|d| day_to_iso(start_iso, d.round() as i64))
        .unwrap_or_else(|| start_iso.to_owned());

    let col_widths = [14, 34, 16, 14, 14, 15, 13, 14, 14, 18, 32];
    let mut cols_xml = String::from("<cols>");
    for (i, w) in col_widths.iter().enumerate() {
        cols_xml.push_str(&format!(
            "<col min=\"{}\" max=\"{}\" width=\"{w}\" customWidth=\"1\"/>",
            i + 1,
            i + 1
        ));
    }
    cols_xml.push_str("</cols>");

    let mut header_xml = String::from("<row r=\"1\">");
    for (ci, h) in PROGRESS_SHEET_HEADERS.iter().enumerate() {
        header_xml.push_str(&format!(
            "<c r=\"{}1\" s=\"1\" t=\"inlineStr\"><is><t>{}</t></is></c>",
            col_letter(ci),
            xml_esc(h)
        ));
    }
    header_xml.push_str("</row>");

    let mut body_xml = String::new();
    for (ri, r) in rows.iter().enumerate() {
        let row_num = ri + 2;
        body_xml.push_str(&format!("<row r=\"{row_num}\">"));
        let str_cell = |buf: &mut String, ci: usize, val: &str, style: u8| {
            let rf = format!("{}{row_num}", col_letter(ci));
            if val.is_empty() {
                buf.push_str(&format!("<c r=\"{rf}\" s=\"{style}\"/>"));
            } else {
                buf.push_str(&format!(
                    "<c r=\"{rf}\" s=\"{style}\" t=\"inlineStr\"><is><t>{}</t></is></c>",
                    xml_esc(val)
                ));
            }
        };
        let num_cell = |buf: &mut String, ci: usize, val: i64, style: u8| {
            let rf = format!("{}{row_num}", col_letter(ci));
            buf.push_str(&format!("<c r=\"{rf}\" s=\"{style}\"><v>{val}</v></c>"));
        };
        str_cell(&mut body_xml, 0, &r.id, 2);
        str_cell(&mut body_xml, 1, &r.name, 2);
        str_cell(&mut body_xml, 2, &r.wbs, 2);
        str_cell(&mut body_xml, 3, &r.planned_start, 2);
        str_cell(&mut body_xml, 4, &r.planned_finish, 2);
        str_cell(&mut body_xml, 5, &r.status, 3);
        num_cell(&mut body_xml, 6, r.pct, 3);
        str_cell(&mut body_xml, 7, &r.actual_start, 3);
        str_cell(&mut body_xml, 8, &r.actual_finish, 3);
        num_cell(&mut body_xml, 9, r.rem_dur, 3);
        str_cell(&mut body_xml, 10, &r.site_notes, 3);
        body_xml.push_str("</row>");
    }

    let sheet1_xml = format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><sheetViews><sheetView tabSelected=\"1\" workbookViewId=\"0\"><pane ySplit=\"1\" topLeftCell=\"A2\" activePane=\"bottomLeft\" state=\"frozen\"/></sheetView></sheetViews>{cols_xml}<sheetData>{header_xml}{body_xml}</sheetData><sheetProtection sheet=\"1\" objects=\"1\" scenarios=\"1\" formatCells=\"1\" formatColumns=\"1\" formatRows=\"1\" sort=\"1\" autoFilter=\"1\"/><pageSetup paperSize=\"9\" orientation=\"landscape\"/></worksheet>"
    );

    let proj_code = project.get("code").and_then(Value::as_str).unwrap_or(&slug);
    let proj_name = project.get("name").and_then(Value::as_str).unwrap_or(&slug);
    let meta_pairs: [(&str, Option<&str>, Option<usize>); 8] = [
        ("Format", Some("SolvariumSiteProgressV1"), None),
        ("ProjectCode", Some(proj_code), None),
        ("ProjectName", Some(proj_name), None),
        ("StartISO", Some(start_iso), None),
        ("DataDateISO", Some(&dd_iso), None),
        ("ActivityCount", None, Some(rows.len())),
        (
            "LockedColumns",
            Some("A:E (Activity ID, Name, WBS, Planned Start, Planned Finish)"),
            None,
        ),
        (
            "EditableColumns",
            Some(
                "F:K (Status, % Complete, Actual Start, Actual Finish, Remaining Duration, Site Notes)",
            ),
            None,
        ),
    ];
    let mut meta_rows_xml = String::new();
    for (i, (k, sv, nv)) in meta_pairs.iter().enumerate() {
        let rnum = i + 1;
        meta_rows_xml.push_str(&format!(
            "<row r=\"{rnum}\"><c r=\"A{rnum}\" s=\"2\" t=\"inlineStr\"><is><t>{}</t></is></c>",
            xml_esc(k)
        ));
        if let Some(n) = nv {
            meta_rows_xml.push_str(&format!("<c r=\"B{rnum}\" s=\"2\"><v>{n}</v></c>"));
        } else {
            meta_rows_xml.push_str(&format!(
                "<c r=\"B{rnum}\" s=\"2\" t=\"inlineStr\"><is><t>{}</t></is></c>",
                xml_esc(sv.unwrap_or(""))
            ));
        }
        meta_rows_xml.push_str("</row>");
    }
    let sheet2_xml = format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><sheetData>{meta_rows_xml}</sheetData><sheetProtection sheet=\"1\" objects=\"1\" scenarios=\"1\"/></worksheet>"
    );

    let styles_xml = concat!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>",
        "<styleSheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\">",
        "<fonts count=\"2\"><font><sz val=\"10\"/><name val=\"Calibri\"/></font>",
        "<font><b/><sz val=\"10\"/><color rgb=\"FFFFFFFF\"/><name val=\"Calibri\"/></font></fonts>",
        "<fills count=\"4\"><fill><patternFill patternType=\"none\"/></fill>",
        "<fill><patternFill patternType=\"gray125\"/></fill>",
        "<fill><patternFill patternType=\"solid\"><fgColor rgb=\"FF1E3A5F\"/><bgColor indexed=\"64\"/></patternFill></fill>",
        "<fill><patternFill patternType=\"solid\"><fgColor rgb=\"FFF3F5F8\"/><bgColor indexed=\"64\"/></patternFill></fill></fills>",
        "<borders count=\"2\"><border><left/><right/><top/><bottom/><diagonal/></border>",
        "<border><left style=\"thin\"/><right style=\"thin\"/><top style=\"thin\"/><bottom style=\"thin\"/><diagonal/></border></borders>",
        "<cellStyleXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/></cellStyleXfs>",
        "<cellXfs count=\"4\">",
        "<xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\"/>",
        "<xf numFmtId=\"0\" fontId=\"1\" fillId=\"2\" borderId=\"1\" xfId=\"0\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\" applyProtection=\"1\"><protection locked=\"1\"/></xf>",
        "<xf numFmtId=\"0\" fontId=\"0\" fillId=\"3\" borderId=\"1\" xfId=\"0\" applyFill=\"1\" applyBorder=\"1\" applyProtection=\"1\"><protection locked=\"1\"/></xf>",
        "<xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"1\" xfId=\"0\" applyBorder=\"1\" applyProtection=\"1\"><protection locked=\"0\"/></xf>",
        "</cellXfs></styleSheet>"
    );

    let content_types = concat!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>",
        "<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\">",
        "<Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/>",
        "<Default Extension=\"xml\" ContentType=\"application/xml\"/>",
        "<Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/>",
        "<Override PartName=\"/xl/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml\"/>",
        "<Override PartName=\"/xl/worksheets/sheet1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>",
        "<Override PartName=\"/xl/worksheets/sheet2.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>",
        "</Types>"
    );
    let root_rels = concat!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>",
        "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">",
        "<Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"xl/workbook.xml\"/>",
        "</Relationships>"
    );
    let wb_rels = concat!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>",
        "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">",
        "<Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet1.xml\"/>",
        "<Relationship Id=\"rId2\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet2.xml\"/>",
        "<Relationship Id=\"rId3\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles\" Target=\"styles.xml\"/>",
        "</Relationships>"
    );
    let workbook_xml = concat!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>",
        "<workbook xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\">",
        "<sheets><sheet name=\"Site Progress\" sheetId=\"1\" r:id=\"rId1\"/><sheet name=\"Metadata\" sheetId=\"2\" r:id=\"rId2\"/></sheets>",
        "</workbook>"
    );

    let bytes = zip_write(
        &[
            ("[Content_Types].xml", content_types.as_bytes()),
            ("_rels/.rels", root_rels.as_bytes()),
            ("xl/_rels/workbook.xml.rels", wb_rels.as_bytes()),
            ("xl/workbook.xml", workbook_xml.as_bytes()),
            ("xl/styles.xml", styles_xml.as_bytes()),
            ("xl/worksheets/sheet1.xml", sheet1_xml.as_bytes()),
            ("xl/worksheets/sheet2.xml", sheet2_xml.as_bytes()),
        ],
        6,
    );

    SiteProgressExportResult {
        bytes,
        filename: format!("{slug}-site-progress.xlsx"),
        row_count: rows.len(),
        mime: PROGRESS_XLSX_MIME,
    }
}

fn extract_tag_bodies<'a>(xml: &'a str, tag: &str) -> Vec<&'a str> {
    let mut out = Vec::new();
    let open = format!("<{tag}");
    let close = format!("</{tag}>");
    let mut pos = 0;
    while let Some(rel) = xml[pos..].find(&open) {
        let start = pos + rel;
        let after = start + open.len();
        let next_b = xml.as_bytes().get(after).copied();
        if next_b.is_some_and(|b| b != b'>' && !b.is_ascii_whitespace() && b != b'/') {
            pos = after;
            continue;
        }
        let Some(gt_rel) = xml[after..].find('>') else {
            break;
        };
        let body_start = after + gt_rel + 1;
        if xml.as_bytes().get(body_start - 2) == Some(&b'/') {
            pos = body_start;
            continue;
        }
        let Some(close_rel) = xml[body_start..].find(&close) else {
            break;
        };
        out.push(&xml[body_start..body_start + close_rel]);
        pos = body_start + close_rel + close.len();
    }
    out
}

fn parse_shared_strings(xml: &str) -> Vec<String> {
    extract_tag_bodies(xml, "si")
        .into_iter()
        .map(|si| {
            extract_tag_bodies(si, "t")
                .into_iter()
                .map(xml_unesc)
                .collect::<String>()
        })
        .collect()
}

fn attr_val<'a>(attrs: &'a str, key: &str) -> Option<&'a str> {
    let pat = format!("{key}=\"");
    let start = attrs.find(&pat)? + pat.len();
    let end = attrs[start..].find('"')? + start;
    Some(&attrs[start..end])
}

fn parse_worksheet_rows(xml: &str, shared: &[String]) -> Vec<Vec<String>> {
    let mut rows = Vec::new();
    for row_body in extract_tag_bodies(xml, "row") {
        let mut row_vals: Vec<String> = Vec::new();
        let mut fallback_col = 0usize;
        let mut pos = 0;
        while let Some(rel) = row_body[pos..].find("<c") {
            let start = pos + rel;
            let after = start + 2;
            let next_b = row_body.as_bytes().get(after).copied();
            if next_b.is_some_and(|b| b != b'>' && !b.is_ascii_whitespace() && b != b'/') {
                pos = after;
                continue;
            }
            let Some(gt_rel) = row_body[after..].find('>') else {
                break;
            };
            let gt = after + gt_rel;
            let self_closing = row_body.as_bytes().get(gt - 1) == Some(&b'/');
            let attrs = if self_closing {
                &row_body[after..gt - 1]
            } else {
                &row_body[after..gt]
            };
            let inner = if self_closing {
                pos = gt + 1;
                ""
            } else if let Some(c_rel) = row_body[gt + 1..].find("</c>") {
                let b = &row_body[gt + 1..gt + 1 + c_rel];
                pos = gt + 1 + c_rel + 4;
                b
            } else {
                break;
            };

            let col = attr_val(attrs, "r")
                .map(col_index_from_ref)
                .unwrap_or(fallback_col);
            fallback_col = col + 1;
            let kind = attr_val(attrs, "t").unwrap_or("");
            let val = if kind == "inlineStr" {
                extract_tag_bodies(inner, "t")
                    .into_iter()
                    .map(xml_unesc)
                    .collect::<String>()
            } else if kind == "s" {
                extract_tag_bodies(inner, "v")
                    .first()
                    .and_then(|v| v.trim().parse::<usize>().ok())
                    .and_then(|idx| shared.get(idx))
                    .cloned()
                    .unwrap_or_default()
            } else {
                extract_tag_bodies(inner, "v")
                    .first()
                    .map(|v| xml_unesc(v))
                    .unwrap_or_default()
            };
            while row_vals.len() <= col {
                row_vals.push(String::new());
            }
            row_vals[col] = val;
        }
        if row_vals.iter().any(|x| !x.trim().is_empty()) {
            rows.push(row_vals);
        }
    }
    rows
}

fn norm_header(h: &str) -> String {
    let mut out = String::new();
    let mut last_sp = true;
    for ch in h.chars() {
        let low = ch.to_ascii_lowercase();
        if low.is_ascii_alphanumeric() || low == '%' {
            out.push(low);
            last_sp = false;
        } else if !last_sp {
            out.push(' ');
            last_sp = true;
        }
    }
    out.trim().to_owned()
}

/// Parse a returned site-progress `.xlsx` workbook and compute the per-activity diff against `project`.
pub fn parse_site_progress_sheet_xlsx(
    bytes: &[u8],
    project: &Value,
    start_iso: &str,
) -> SiteProgressParseResult {
    let mut warnings = Vec::new();
    let errors = Vec::new();

    let entries = match safe_unzip(bytes, SafeUnzipOpts::default()) {
        Ok(e) => e,
        Err(e) => {
            return SiteProgressParseResult {
                ok: false,
                sheet_name: String::new(),
                total_rows: 0,
                matched_count: 0,
                unchanged_count: 0,
                changes: Vec::new(),
                unknown_ids: Vec::new(),
                warnings,
                errors: vec![format!("Invalid .xlsx archive: {e}")],
            };
        }
    };

    let shared = entries
        .get("xl/sharedStrings.xml")
        .map(|b| parse_shared_strings(&String::from_utf8_lossy(b)))
        .unwrap_or_default();

    let mut sheet_keys: Vec<&String> = entries
        .keys()
        .filter(|k| {
            let low = k.to_ascii_lowercase();
            low.starts_with("xl/worksheets/sheet")
                && low.ends_with(".xml")
                && low[19..low.len() - 4].bytes().all(|b| b.is_ascii_digit())
        })
        .collect();
    sheet_keys.sort();
    let Some(sheet_key) = sheet_keys.first() else {
        return SiteProgressParseResult {
            ok: false,
            sheet_name: String::new(),
            total_rows: 0,
            matched_count: 0,
            unchanged_count: 0,
            changes: Vec::new(),
            unknown_ids: Vec::new(),
            warnings,
            errors: vec!["No worksheet found inside the .xlsx workbook.".into()],
        };
    };

    let sheet_xml = String::from_utf8_lossy(&entries[*sheet_key]);
    let grid = parse_worksheet_rows(&sheet_xml, &shared);
    if grid.len() < 2 {
        return SiteProgressParseResult {
            ok: false,
            sheet_name: "Site Progress".into(),
            total_rows: 0,
            matched_count: 0,
            unchanged_count: 0,
            changes: Vec::new(),
            unknown_ids: Vec::new(),
            warnings,
            errors: vec!["Progress sheet has no activity rows below the header.".into()],
        };
    }

    let hdr: Vec<String> = grid[0].iter().map(|h| norm_header(h)).collect();
    let find_col = |aliases: &[&str]| hdr.iter().position(|h| aliases.contains(&h.as_str()));
    let c_id = find_col(&["activity id", "id", "task id", "code"]);
    let c_status = find_col(&["status", "activity status"]);
    let c_pct = find_col(&[
        "% complete",
        "percent complete",
        "pct complete",
        "progress",
        "pct",
    ]);
    let c_act_start = find_col(&["actual start", "act start"]);
    let c_act_finish = find_col(&["actual finish", "act finish"]);
    let c_rem = find_col(&[
        "remaining duration",
        "rem dur",
        "remaining",
        "remaining days",
    ]);
    let c_notes = find_col(&["site notes", "notes", "note", "comments", "comment"]);

    let Some(c_id) = c_id else {
        return SiteProgressParseResult {
            ok: false,
            sheet_name: "Site Progress".into(),
            total_rows: grid.len() - 1,
            matched_count: 0,
            unchanged_count: 0,
            changes: Vec::new(),
            unknown_ids: Vec::new(),
            warnings,
            errors: vec!["Required column \"Activity ID\" was not found in row 1.".into()],
        };
    };

    let current_rows = build_rows_from_project(project, None, start_iso);
    let current_by_id: HashMap<&str, &SiteProgressRow> =
        current_rows.iter().map(|r| (r.id.as_str(), r)).collect();
    let acts = project
        .get("activities")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let act_by_id: HashMap<&str, &Value> = acts
        .iter()
        .filter_map(|a| a.get("id").and_then(Value::as_str).map(|id| (id, a)))
        .collect();

    let mut changes = Vec::new();
    let mut unknown_ids = Vec::new();
    let mut matched_count = 0usize;
    let mut unchanged_count = 0usize;

    for row in &grid[1..] {
        let cell = |idx: Option<usize>| {
            idx.and_then(|i| row.get(i))
                .map(String::as_str)
                .unwrap_or("")
        };
        let id = cell(Some(c_id)).trim();
        if id.is_empty() {
            continue;
        }
        let (Some(&cur), Some(&act)) = (current_by_id.get(id), act_by_id.get(id)) else {
            unknown_ids.push(id.to_owned());
            continue;
        };
        matched_count += 1;

        let raw_pct_full = cell(c_pct).trim();
        let raw_pct = raw_pct_full.strip_suffix('%').unwrap_or(raw_pct_full);
        let mut next_pct = cur.pct;
        if !raw_pct.is_empty() {
            match raw_pct.parse::<f64>() {
                Ok(n) if n.is_finite() && (0.0..=100.0).contains(&n) => next_pct = n.round() as i64,
                _ => warnings.push(format!(
                    "{id}: invalid % Complete \"{raw_pct_full}\" (expected 0-100); kept {}%.",
                    cur.pct
                )),
            }
        }

        let raw_status = cell(c_status).trim();
        let mut next_status = if !raw_status.is_empty() {
            normalize_status(Some(raw_status), next_pct)
        } else {
            cur.status.clone()
        };
        if !raw_pct.is_empty() && raw_status.is_empty() {
            next_status = if next_pct >= 100 {
                "Complete".into()
            } else if next_pct > 0 {
                "In Progress".into()
            } else {
                "Not Started".into()
            };
        }
        if next_status == "Complete" && raw_pct.is_empty() {
            next_pct = 100;
        }
        if next_status == "Not Started" && raw_pct.is_empty() {
            next_pct = 0;
        }

        let next_act_start = if c_act_start.is_some() {
            normalize_date_cell(cell(c_act_start))
        } else {
            cur.actual_start.clone()
        };
        if !next_act_start.is_empty() && !is_valid_iso_date(&next_act_start) {
            warnings.push(format!(
                "{id}: unrecognized Actual Start \"{next_act_start}\"; expected YYYY-MM-DD."
            ));
        }
        let next_act_finish = if c_act_finish.is_some() {
            normalize_date_cell(cell(c_act_finish))
        } else {
            cur.actual_finish.clone()
        };
        if !next_act_finish.is_empty() && !is_valid_iso_date(&next_act_finish) {
            warnings.push(format!(
                "{id}: unrecognized Actual Finish \"{next_act_finish}\"; expected YYYY-MM-DD."
            ));
        }

        let orig_dur = val_f64(act.get("dur")).unwrap_or(0.0).round().max(0.0) as i64;
        let raw_rem = cell(c_rem).trim();
        let mut next_rem = cur.rem_dur;
        if !raw_rem.is_empty() {
            match raw_rem.parse::<f64>() {
                Ok(n) if n.is_finite() && n >= 0.0 => next_rem = n.round() as i64,
                _ => warnings.push(format!(
                    "{id}: invalid Remaining Duration \"{raw_rem}\"; kept {}d.",
                    cur.rem_dur
                )),
            }
        } else if next_pct != cur.pct || next_status != cur.status {
            next_rem = if next_status == "Complete" {
                0
            } else {
                ((orig_dur as f64 * (1.0 - next_pct as f64 / 100.0)).round() as i64).max(0)
            };
        }

        let next_notes = if c_notes.is_some() {
            cell(c_notes).trim().to_owned()
        } else {
            cur.site_notes.clone()
        };

        let mut fields = Vec::new();
        if next_status != cur.status {
            fields.push(ProgressFieldChange {
                field: "status".into(),
                label: "Status".into(),
                before: cur.status.clone(),
                after: next_status.clone(),
            });
        }
        if next_pct != cur.pct {
            fields.push(ProgressFieldChange {
                field: "pct".into(),
                label: "% Complete".into(),
                before: format!("{}%", cur.pct),
                after: format!("{next_pct}%"),
            });
        }
        if next_act_start != cur.actual_start {
            fields.push(ProgressFieldChange {
                field: "actualStart".into(),
                label: "Actual Start".into(),
                before: if cur.actual_start.is_empty() {
                    "—".into()
                } else {
                    cur.actual_start.clone()
                },
                after: if next_act_start.is_empty() {
                    "—".into()
                } else {
                    next_act_start.clone()
                },
            });
        }
        if next_act_finish != cur.actual_finish {
            fields.push(ProgressFieldChange {
                field: "actualFinish".into(),
                label: "Actual Finish".into(),
                before: if cur.actual_finish.is_empty() {
                    "—".into()
                } else {
                    cur.actual_finish.clone()
                },
                after: if next_act_finish.is_empty() {
                    "—".into()
                } else {
                    next_act_finish.clone()
                },
            });
        }
        if next_rem != cur.rem_dur {
            fields.push(ProgressFieldChange {
                field: "remDur".into(),
                label: "Rem Dur".into(),
                before: format!("{}d", cur.rem_dur),
                after: format!("{next_rem}d"),
            });
        }
        if next_notes != cur.site_notes {
            fields.push(ProgressFieldChange {
                field: "siteNotes".into(),
                label: "Site Notes".into(),
                before: if cur.site_notes.is_empty() {
                    "—".into()
                } else {
                    cur.site_notes.clone()
                },
                after: if next_notes.is_empty() {
                    "—".into()
                } else {
                    next_notes.clone()
                },
            });
        }

        if !fields.is_empty() {
            changes.push(ProgressActivityDiff {
                id: id.to_owned(),
                name: cur.name.clone(),
                fields,
                patch: ProgressActivityPatch {
                    status: next_status,
                    pct: next_pct,
                    actual_start: next_act_start,
                    actual_finish: next_act_finish,
                    rem_dur: next_rem,
                    site_notes: next_notes,
                },
            });
        } else {
            unchanged_count += 1;
        }
    }

    if !unknown_ids.is_empty() {
        let preview = unknown_ids
            .iter()
            .take(6)
            .cloned()
            .collect::<Vec<_>>()
            .join(", ");
        warnings.push(format!(
            "{} unknown Activity ID(s) ignored: {preview}",
            unknown_ids.len()
        ));
    }

    SiteProgressParseResult {
        ok: errors.is_empty(),
        sheet_name: "Site Progress".into(),
        total_rows: grid.len() - 1,
        matched_count,
        unchanged_count,
        changes,
        unknown_ids,
        warnings,
        errors,
    }
}

/// Apply a [`SiteProgressParseResult`] diff back onto a project JSON object.
pub fn apply_site_progress_diff(
    project: &Value,
    diff: &SiteProgressParseResult,
    start_iso: &str,
) -> Value {
    let by_id: HashMap<&str, &ProgressActivityPatch> = diff
        .changes
        .iter()
        .map(|c| (c.id.as_str(), &c.patch))
        .collect();
    let mut out = project.as_object().cloned().unwrap_or_else(Map::new);
    let acts = project
        .get("activities")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let next_acts: Vec<Value> = acts
        .iter()
        .map(|a| {
            let id = a.get("id").and_then(Value::as_str).unwrap_or("");
            let Some(&patch) = by_id.get(id) else {
                return a.clone();
            };
            let mut next = a.as_object().cloned().unwrap_or_else(Map::new);
            next.insert("status".into(), json!(patch.status));
            next.insert("pct".into(), json!(patch.pct));
            next.insert("remDur".into(), json!(patch.rem_dur));
            next.insert("siteNotes".into(), json!(patch.site_notes));
            if !patch.actual_start.is_empty() {
                next.insert("actualStartISO".into(), json!(patch.actual_start));
                if let Some(off) = iso_to_day_offset(start_iso, &patch.actual_start) {
                    next.insert("actualStart".into(), json!(off));
                }
            } else {
                next.remove("actualStart");
                next.remove("actualStartISO");
            }
            if !patch.actual_finish.is_empty() {
                next.insert("actualFinishISO".into(), json!(patch.actual_finish));
                if let Some(off) = iso_to_day_offset(start_iso, &patch.actual_finish) {
                    next.insert("actualFinish".into(), json!(off));
                }
            } else {
                next.remove("actualFinish");
                next.remove("actualFinishISO");
            }
            Value::Object(next)
        })
        .collect();
    out.insert("activities".into(), Value::Array(next_acts));
    Value::Object(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_site_progress_sheet() {
        let proj = json!({
            "code": "P1",
            "name": "Bridge",
            "dataDate": 0,
            "activities": [
                { "id": "A10", "name": "Mobilise", "wbs": "1.1", "dur": 5, "pct": 0, "status": "Not Started" },
                { "id": "A20", "name": "Pour", "wbs": "1.2", "dur": 4, "pct": 50, "status": "In Progress", "remDur": 2 }
            ]
        });
        let exp = export_site_progress_sheet_xlsx(&proj, None, "2026-01-05");
        assert_eq!(exp.row_count, 2);
        assert_eq!(exp.filename, "P1-site-progress.xlsx");
        let parsed = parse_site_progress_sheet_xlsx(&exp.bytes, &proj, "2026-01-05");
        assert!(parsed.ok);
        assert_eq!(parsed.matched_count, 2);
        assert_eq!(parsed.unchanged_count, 2);
        assert!(parsed.changes.is_empty());
    }
}
