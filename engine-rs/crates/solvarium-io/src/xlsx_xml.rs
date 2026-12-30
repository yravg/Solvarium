//! Shared OOXML / XLSX XML, column, serial-date, sheet-list, and minimal XLSX writer helpers.
//!
//! Used by `field_xlsx`, `scurve_xlsx`, `xlsx_dsv_book`, `xlsx_patch`, `what_if_template`,
//! and `xlsx_cd_book` with zero external regex/XML crate dependencies.

use std::collections::BTreeMap;

use solvarium_core::safe_zip::zip_write;

pub const MAX_UPLOAD_BYTES: usize = 50 * 1024 * 1024;

/// Decode standard XML entities and numeric character references (`&#...;`, `&#x...;`).
pub fn unxml(s: &str) -> String {
    if !s.contains('&') {
        return s.to_string();
    }
    let mut out = String::with_capacity(s.len());
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'&'
            && let Some(rel) = s[i + 1..].find(';')
        {
            let ent = &s[i + 1..i + 1 + rel];
            let decoded: Option<String> = match ent {
                "amp" => Some("&".to_string()),
                "lt" => Some("<".to_string()),
                "gt" => Some(">".to_string()),
                "quot" => Some("\"".to_string()),
                "apos" => Some("'".to_string()),
                _ if ent.starts_with("#x") || ent.starts_with("#X") => {
                    u32::from_str_radix(&ent[2..], 16)
                        .ok()
                        .and_then(char::from_u32)
                        .map(|c| c.to_string())
                }
                _ if ent.starts_with('#') => ent[1..]
                    .parse::<u32>()
                    .ok()
                    .and_then(char::from_u32)
                    .map(|c| c.to_string()),
                _ => None,
            };
            if let Some(rep) = decoded {
                out.push_str(&rep);
                i += rel + 2;
                continue;
            }
        }
        let ch = s[i..].chars().next().unwrap_or('\0');
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

/// Escape `&`, `<`, `>`, `"` and strip XML-illegal control chars (0x00..0x08, 0x0b, 0x0c, 0x0e..0x1f).
pub fn xml_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\u{0000}'..='\u{0008}' | '\u{000b}' | '\u{000c}' | '\u{000e}'..='\u{001f}' => {}
            _ => out.push(ch),
        }
    }
    out
}

/// Convert Excel column letters (`"A"` -> `1`, `"Z"` -> `26`, `"AA"` -> `27`).
pub fn col_to_idx(letters: &str) -> usize {
    let mut n = 0usize;
    for b in letters.bytes() {
        if b.is_ascii_uppercase() {
            n = n.saturating_mul(26).saturating_add((b - b'A' + 1) as usize);
        }
    }
    n
}

/// Convert 1-based Excel column index to letters (`1` -> `"A"`, `27` -> `"AA"`).
pub fn idx_to_col(mut n: usize) -> String {
    if n == 0 {
        return String::new();
    }
    let mut buf = Vec::new();
    while n > 0 {
        let r = (n - 1) % 26;
        buf.push(b'A' + r as u8);
        n = (n - 1 - r) / 26;
    }
    buf.reverse();
    String::from_utf8(buf).unwrap_or_default()
}

/// Split an A1 cell reference (`"$AB$12"` or `"AB12"`) into `(col_1based, row_1based)`.
pub fn split_a1(r: &str) -> Option<(usize, usize)> {
    let s = r.trim();
    let bytes = s.as_bytes();
    let mut i = 0;
    if bytes.get(i) == Some(&b'$') {
        i += 1;
    }
    let col_start = i;
    while i < bytes.len() && bytes[i].is_ascii_uppercase() {
        i += 1;
    }
    if i == col_start || i - col_start > 3 {
        return None;
    }
    let col = col_to_idx(&s[col_start..i]);
    if bytes.get(i) == Some(&b'$') {
        i += 1;
    }
    let row_start = i;
    while i < bytes.len() && bytes[i].is_ascii_digit() {
        i += 1;
    }
    if i == row_start || i != bytes.len() {
        return None;
    }
    let row: usize = s[row_start..i].parse().ok()?;
    if row == 0 || col == 0 {
        return None;
    }
    Some((col, row))
}

/// Convert Unix days since 1970-01-01 to `"YYYY-MM-DD"`.
pub fn days_to_iso(days: i64) -> String {
    // Howard Hinnant civil_from_days algorithm
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    format!("{y:04}-{m:02}-{d:02}")
}

/// Convert `"YYYY-MM-DD"` to Unix days since 1970-01-01, validating calendar bounds.
pub fn iso_to_days(iso: &str) -> Option<i64> {
    let b = iso.as_bytes();
    if b.len() < 10 || b[4] != b'-' || b[7] != b'-' {
        return None;
    }
    let y: i64 = iso[0..4].parse().ok()?;
    let m: i64 = iso[5..7].parse().ok()?;
    let d: i64 = iso[8..10].parse().ok()?;
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    let y_adj = if m <= 2 { y - 1 } else { y };
    let era = if y_adj >= 0 { y_adj } else { y_adj - 399 } / 400;
    let yoe = (y_adj - era * 400) as u64;
    let m_adj = if m > 2 { m - 3 } else { m + 9 } as u64;
    let doy = (153 * m_adj + 2) / 5 + (d as u64) - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146_097 + (doe as i64) - 719_468;
    if days_to_iso(days) != iso[0..10] {
        return None;
    }
    Some(days)
}

/// Excel 1900 serial number to ISO `"YYYY-MM-DD"`.
pub fn serial_to_iso(serial: f64) -> String {
    days_to_iso((serial.floor() as i64) - 25569)
}

/// ISO `"YYYY-MM-DD"` to Excel 1900 serial number.
pub fn iso_to_serial(iso: &str) -> Option<i64> {
    iso_to_days(iso).map(|d| d + 25569)
}

/// Add calendar days to an ISO `"YYYY-MM-DD"` date.
pub fn iso_add_days(iso: &str, delta: i64) -> Option<String> {
    iso_to_days(iso).map(|d| days_to_iso(d + delta))
}

/// Excel `EDATE(iso, months)` with month-end clamping; errors outside years 0000..=9999.
pub fn edate_iso(iso: &str, months: i64) -> Result<String, String> {
    if iso.len() != 10 || iso_to_days(iso).is_none() {
        return Err(format!("edate: not a date (YYYY-MM-DD): {iso}"));
    }
    let y: i64 = iso[0..4]
        .parse()
        .map_err(|_| format!("edate: bad year: {iso}"))?;
    let m: i64 = iso[5..7]
        .parse()
        .map_err(|_| format!("edate: bad month: {iso}"))?;
    let d: i64 = iso[8..10]
        .parse()
        .map_err(|_| format!("edate: bad day: {iso}"))?;
    let idx = y * 12 + (m - 1) + months;
    let y2 = idx.div_euclid(12);
    let m2 = idx.rem_euclid(12) as usize;
    if !(0..=9999).contains(&y2) {
        return Err(format!(
            "edate: {iso} + {months} months is outside the years 0000-9999"
        ));
    }
    let leap = (y2 % 4 == 0 && y2 % 100 != 0) || y2 % 400 == 0;
    let last = [
        31,
        if leap { 29 } else { 28 },
        31,
        30,
        31,
        30,
        31,
        31,
        30,
        31,
        30,
        31,
    ][m2];
    Ok(format!("{y2:04}-{:02}-{:02}", m2 + 1, d.min(last)))
}

/// Extract an XML attribute value `name="..."` from an opening tag attribute slice.
pub fn get_attr(attrs: &str, name: &str) -> Option<String> {
    let needle = format!("{name}=\"");
    let bytes = attrs.as_bytes();
    let mut pos = 0;
    while let Some(idx) = attrs[pos..].find(&needle) {
        let abs = pos + idx;
        let boundary_ok = abs == 0 || matches!(bytes[abs - 1], b' ' | b'\t' | b'\r' | b'\n' | b'<');
        if boundary_ok {
            let start = abs + needle.len();
            if let Some(end) = attrs[start..].find('"') {
                return Some(unxml(&attrs[start..start + end]));
            }
            return None;
        }
        pos = abs + 1;
    }
    None
}

/// Iterate over `<tag ...>body</tag>` or `<tag .../>` occurrences in `xml`.
/// Returns `(full_start, full_end, attrs, Option<body>)` for each match.
pub fn find_elements<'a>(xml: &'a str, tag: &str) -> Vec<(usize, usize, &'a str, Option<&'a str>)> {
    let mut out = Vec::new();
    let open = format!("<{tag}");
    let close = format!("</{tag}>");
    let bytes = xml.as_bytes();
    let mut pos = 0;
    while let Some(rel) = xml[pos..].find(&open) {
        let start = pos + rel;
        let after_tag = start + open.len();
        if after_tag < bytes.len()
            && !matches!(bytes[after_tag], b' ' | b'\t' | b'\r' | b'\n' | b'>' | b'/')
        {
            pos = after_tag;
            continue;
        }
        let Some(gt_rel) = xml[after_tag..].find('>') else {
            break;
        };
        let gt = after_tag + gt_rel;
        if gt > after_tag && bytes[gt - 1] == b'/' {
            let attrs = &xml[after_tag..gt - 1];
            out.push((start, gt + 1, attrs, None));
            pos = gt + 1;
        } else {
            let attrs = &xml[after_tag..gt];
            let body_start = gt + 1;
            let Some(end_rel) = xml[body_start..].find(&close) else {
                break;
            };
            let body_end = body_start + end_rel;
            let full_end = body_end + close.len();
            out.push((start, full_end, attrs, Some(&xml[body_start..body_end])));
            pos = full_end;
        }
    }
    out
}

/// Extract concatenated `<t ...>...</t>` text inside a `<si>` or `<is>` element.
pub fn collect_t_text(inner: &str) -> String {
    let mut out = String::new();
    for (_, _, _, body) in find_elements(inner, "t") {
        if let Some(b) = body {
            out.push_str(b);
        }
    }
    out
}

/// Parse `xl/sharedStrings.xml` into a `Vec<String>`.
pub fn parse_shared_strings(xml_text: &str) -> Vec<String> {
    if xml_text.is_empty() {
        return Vec::new();
    }
    find_elements(xml_text, "si")
        .into_iter()
        .map(|(_, _, _, body)| unxml(&collect_t_text(body.unwrap_or(""))))
        .collect()
}

/// Metadata for a worksheet listed in `xl/workbook.xml`.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct SheetInfo {
    pub name: String,
    #[serde(rename = "rId")]
    pub r_id: String,
    pub hidden: bool,
    pub path: String,
}

/// List worksheets from an unzipped OOXML package (`xl/workbook.xml` + `xl/_rels/workbook.xml.rels`).
pub fn list_sheets(pkg: &BTreeMap<String, Vec<u8>>) -> Vec<SheetInfo> {
    let wb = pkg
        .get("xl/workbook.xml")
        .map(|b| String::from_utf8_lossy(b).into_owned())
        .unwrap_or_default();
    let rels = pkg
        .get("xl/_rels/workbook.xml.rels")
        .map(|b| String::from_utf8_lossy(b).into_owned())
        .unwrap_or_default();
    let mut rel_map = BTreeMap::new();
    for (_, _, attrs, _) in find_elements(&rels, "Relationship") {
        if let (Some(id), Some(target)) = (get_attr(attrs, "Id"), get_attr(attrs, "Target")) {
            let path = if let Some(stripped) = target.strip_prefix('/') {
                stripped.to_string()
            } else {
                format!("xl/{}", target.trim_start_matches("./"))
            };
            rel_map.insert(id, path);
        }
    }
    find_elements(&wb, "sheet")
        .into_iter()
        .map(|(_, _, attrs, _)| {
            let name = get_attr(attrs, "name").unwrap_or_default();
            let r_id = get_attr(attrs, "r:id").unwrap_or_default();
            let hidden = get_attr(attrs, "state").as_deref() == Some("hidden");
            let path = rel_map.get(&r_id).cloned().unwrap_or_default();
            SheetInfo {
                name,
                r_id,
                hidden,
                path,
            }
        })
        .collect()
}

/// Detect whether `xl/workbook.xml` uses the 1904 date system.
pub fn is_date_1904(pkg: &BTreeMap<String, Vec<u8>>) -> bool {
    let wb = pkg
        .get("xl/workbook.xml")
        .map(|b| String::from_utf8_lossy(b).into_owned())
        .unwrap_or_default();
    find_elements(&wb, "workbookPr")
        .into_iter()
        .any(|(_, _, attrs, _)| {
            matches!(get_attr(attrs, "date1904").as_deref(), Some("1" | "true"))
        })
}

/// Sanitize a sheet name to Excel's 31-char rule (matches `analysis/quality/xlsx.ts`).
pub fn sanitize_sheet_name(s: &str) -> String {
    let cleaned: String = s
        .chars()
        .map(|c| match c {
            '[' | ']' | ':' | '*' | '?' | '/' | '\\' => ' ',
            _ => c,
        })
        .take(31)
        .collect();
    if cleaned.is_empty() {
        "Sheet".to_string()
    } else {
        cleaned
    }
}

/// Minimal inline-string/number `.xlsx` writer matching `app/src/analysis/quality/xlsx.ts`.
pub fn write_simple_xlsx(sheets: &[(&str, Vec<Vec<serde_json::Value>>)]) -> Vec<u8> {
    let mut names: Vec<String> = Vec::with_capacity(sheets.len());
    let mut files: Vec<(String, Vec<u8>)> = Vec::new();

    let mut overrides = String::new();
    let mut wb_rels = String::new();
    for i in 0..sheets.len() {
        overrides.push_str(&format!(
            "<Override PartName=\"/xl/worksheets/sheet{}.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>",
            i + 1
        ));
        wb_rels.push_str(&format!(
            "<Relationship Id=\"rId{}\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet{}.xml\"/>",
            i + 1,
            i + 1
        ));
    }

    let ct = format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/>{overrides}</Types>"
    );
    let root_rels = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>".to_string();
    let wb_rels_xml = format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">{wb_rels}</Relationships>"
    );

    files.push(("[Content_Types].xml".to_string(), ct.into_bytes()));
    files.push(("_rels/.rels".to_string(), root_rels.into_bytes()));
    files.push((
        "xl/_rels/workbook.xml.rels".to_string(),
        wb_rels_xml.into_bytes(),
    ));

    for (i, (raw_name, rows)) in sheets.iter().enumerate() {
        let mut n = sanitize_sheet_name(raw_name);
        while names.contains(&n) {
            let prefix: String = n.chars().take(28).collect();
            n = sanitize_sheet_name(&format!("{prefix} {i}"));
        }
        names.push(n);
        let mut rows_xml = String::new();
        for (ri, row) in rows.iter().enumerate() {
            rows_xml.push_str(&format!("<row r=\"{}\">", ri + 1));
            for (ci, v) in row.iter().enumerate() {
                let col_ref = format!("{}{}", idx_to_col(ci + 1), ri + 1);
                match v {
                    serde_json::Value::Null => {}
                    serde_json::Value::String(s) if s.is_empty() => {}
                    serde_json::Value::Number(num) => {
                        if let Some(f) = num.as_f64().filter(|x| x.is_finite()) {
                            let s = if f.fract() == 0.0 && f.abs() < 1e15 {
                                format!("{}", f as i64)
                            } else {
                                format!("{f}")
                            };
                            rows_xml.push_str(&format!("<c r=\"{col_ref}\"><v>{s}</v></c>"));
                        }
                    }
                    serde_json::Value::Bool(b) => {
                        rows_xml.push_str(&format!(
                            "<c r=\"{col_ref}\" t=\"inlineStr\"><is><t>{}</t></is></c>",
                            if *b { "true" } else { "false" }
                        ));
                    }
                    serde_json::Value::String(s) => {
                        rows_xml.push_str(&format!(
                            "<c r=\"{col_ref}\" t=\"inlineStr\"><is><t>{}</t></is></c>",
                            xml_escape(s)
                        ));
                    }
                    other => {
                        rows_xml.push_str(&format!(
                            "<c r=\"{col_ref}\" t=\"inlineStr\"><is><t>{}</t></is></c>",
                            xml_escape(&other.to_string())
                        ));
                    }
                }
            }
            rows_xml.push_str("</row>");
        }
        let sheet_xml = format!(
            "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><sheetData>{rows_xml}</sheetData></worksheet>"
        );
        files.push((
            format!("xl/worksheets/sheet{}.xml", i + 1),
            sheet_xml.into_bytes(),
        ));
    }

    let sheets_xml: String = names
        .iter()
        .enumerate()
        .map(|(i, n)| {
            format!(
                "<sheet name=\"{}\" sheetId=\"{}\" r:id=\"rId{}\"/>",
                xml_escape(n),
                i + 1,
                i + 1
            )
        })
        .collect();
    let wb_xml = format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><workbook xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\"><sheets>{sheets_xml}</sheets></workbook>"
    );
    files.push(("xl/workbook.xml".to_string(), wb_xml.into_bytes()));

    let refs: Vec<(&str, &[u8])> = files
        .iter()
        .map(|(k, v)| (k.as_str(), v.as_slice()))
        .collect();
    zip_write(&refs, 6)
}
