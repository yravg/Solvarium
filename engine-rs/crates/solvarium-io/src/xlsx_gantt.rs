//! Excel daily-grid vessel Gantt OOXML reader/writer, CSV-to-workbook converter,
//! and 3-point uncertainty workbook round-trip (`app/src/io/xlsxGantt.js`).

use std::collections::{BTreeMap, HashMap};
use std::fmt;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use solvarium_core::safe_zip::{SafeUnzipOpts, safe_unzip, zip_write};

const MONTHS: [&str; 12] = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];
const DATE1904_OFFSET: i64 = 1462;
const THEME_SLOTS: [&str; 12] = [
    "lt1", "dk1", "lt2", "dk2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6",
    "hlink", "folHlink",
];

/// Typed error for malformed XLSX / Gantt workbook inputs.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum XlsxGanttError {
    Zip(String),
    MissingPart(&'static str),
    NoDateHeader,
    NoSheets,
    InvalidInput(String),
}

impl fmt::Display for XlsxGanttError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Zip(e) => write!(f, "invalid xlsx archive: {e}"),
            Self::MissingPart(p) => write!(f, "missing workbook part: {p}"),
            Self::NoDateHeader => write!(f, "no daily date header row found"),
            Self::NoSheets => write!(f, "workbook has no worksheets"),
            Self::InvalidInput(m) => write!(f, "{m}"),
        }
    }
}

impl std::error::Error for XlsxGanttError {}

// --- XML & coordinate helpers ---

/// Unescape XML entities (`&amp;`, `&lt;`, `&gt;`, `&quot;`, `&apos;`, `&#...;`, `&#x...;`).
pub fn unxml(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'&'
            && let Some(rel_semi) = s[i..].find(';')
            && rel_semi <= 12
        {
            let ent = &s[i + 1..i + rel_semi];
            let decoded =
                if let Some(hex) = ent.strip_prefix("#x").or_else(|| ent.strip_prefix("#X")) {
                    u32::from_str_radix(hex, 16).ok().and_then(char::from_u32)
                } else if let Some(dec) = ent.strip_prefix('#') {
                    dec.parse::<u32>().ok().and_then(char::from_u32)
                } else {
                    match ent {
                        "amp" => Some('&'),
                        "lt" => Some('<'),
                        "gt" => Some('>'),
                        "quot" => Some('"'),
                        "apos" => Some('\''),
                        _ => None,
                    }
                };
            if let Some(ch) = decoded {
                out.push(ch);
                i += rel_semi + 1;
                continue;
            }
        }
        let Some(ch) = s[i..].chars().next() else {
            break;
        };
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

/// Escape XML special characters and strip illegal XML 1.0 control characters.
pub fn xml_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        let cp = ch as u32;
        if cp <= 0x08 || cp == 0x0B || cp == 0x0C || (0x0E..=0x1F).contains(&cp) {
            continue;
        }
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            _ => out.push(ch),
        }
    }
    out
}

/// Excel column letters (`"A"` -> `1`, `"AA"` -> `27`).
pub fn col_to_idx(letters: &str) -> usize {
    let mut n = 0usize;
    for ch in letters.bytes() {
        if ch.is_ascii_uppercase() {
            n = n * 26 + usize::from(ch - b'A' + 1);
        } else if ch.is_ascii_lowercase() {
            n = n * 26 + usize::from(ch - b'a' + 1);
        }
    }
    n
}

/// 1-based column index to Excel column letters (`1` -> `"A"`, `27` -> `"AA"`).
pub fn idx_to_col(mut n: usize) -> String {
    let mut chars = Vec::new();
    while n > 0 {
        let r = (n - 1) % 26;
        chars.push((b'A' + r as u8) as char);
        n = (n - 1 - r) / 26;
    }
    chars.into_iter().rev().collect()
}

// --- Excel date serials (1900 system, epoch 1899-12-30, 25569 = 1970-01-01) ---

fn days_from_civil(y: i32, m: u32, d: u32) -> i64 {
    let y = i64::from(y) - if m <= 2 { 1 } else { 0 };
    let era = y.div_euclid(400);
    let yoe = (y - era * 400) as u64;
    let m = u64::from(m);
    let d = u64::from(d);
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + (doe as i64) - 719_468
}

fn civil_from_days(z: i64) -> (i32, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = y + if m <= 2 { 1 } else { 0 };
    (y as i32, m as u32, d as u32)
}

/// Excel 1900 serial -> `"YYYY-MM-DD"`.
pub fn serial_to_iso(serial: f64) -> String {
    let days = (serial.floor() as i64) - 25_569;
    let (y, m, d) = civil_from_days(days);
    format!("{y:04}-{m:02}-{d:02}")
}

/// `"YYYY-MM-DD"` -> Excel 1900 serial.
pub fn iso_to_serial(iso: &str) -> i64 {
    if iso.len() < 10 {
        return 25_569;
    }
    let y: i32 = iso[0..4].parse().unwrap_or(1970);
    let m: u32 = iso[5..7].parse().unwrap_or(1);
    let d: u32 = iso[8..10].parse().unwrap_or(1);
    days_from_civil(y, m, d) + 25_569
}

/// Add `n` days to an ISO date `"YYYY-MM-DD"`.
pub fn add_days(iso: &str, n: i64) -> String {
    serial_to_iso((iso_to_serial(iso) + n) as f64)
}

/// Signed day difference `b - a` between two ISO dates.
pub fn days_between(a: &str, b: &str) -> i64 {
    iso_to_serial(b) - iso_to_serial(a)
}

/// Parse text date (`"1-Jan-27"`, `"01 Jan 2027"`, `"2027-01-01"`) -> 1900 serial.
pub fn parse_text_date(s: &str) -> Option<i64> {
    let t = s.trim();
    if t.is_empty() {
        return None;
    }
    // YYYY-MM-DD...
    if t.len() >= 10
        && t.as_bytes()[4] == b'-'
        && t.as_bytes()[7] == b'-'
        && t[0..4].bytes().all(|b| b.is_ascii_digit())
        && t[5..7].bytes().all(|b| b.is_ascii_digit())
        && t[8..10].bytes().all(|b| b.is_ascii_digit())
    {
        return Some(iso_to_serial(&t[0..10]));
    }
    // d-Mon-yy / dd Mon yyyy
    let parts: Vec<&str> = t
        .split(['-', '/', ' ', '.', ','])
        .filter(|p| !p.is_empty())
        .collect();
    if parts.len() == 3
        && (1..=2).contains(&parts[0].len())
        && parts[0].bytes().all(|b| b.is_ascii_digit())
        && parts[1].len() >= 3
        && parts[1].bytes().all(|b| b.is_ascii_alphabetic())
        && (parts[2].len() == 2 || parts[2].len() == 4)
        && parts[2].bytes().all(|b| b.is_ascii_digit())
    {
        let mon_prefix = &parts[1][..3];
        let mi = MONTHS
            .iter()
            .position(|m| m.eq_ignore_ascii_case(mon_prefix))?;
        let d: u32 = parts[0].parse().ok()?;
        let y_raw: i32 = parts[2].parse().ok()?;
        let y = if parts[2].len() == 2 {
            2000 + y_raw
        } else {
            y_raw
        };
        return Some(days_from_civil(y, (mi + 1) as u32, d) + 25_569);
    }
    None
}

/// Uppercase slug matching `slug(s, max = 24)` in `xlsxGantt.js`.
pub fn slug(s: &str, max: usize) -> String {
    let upper = s.to_ascii_uppercase();
    // Strip (...) parenthetical groups
    let mut no_paren = String::with_capacity(upper.len());
    let mut depth = 0usize;
    for ch in upper.chars() {
        if ch == '(' {
            depth += 1;
            no_paren.push(' ');
        } else if ch == ')' && depth > 0 {
            depth -= 1;
        } else if depth == 0 {
            no_paren.push(ch);
        }
    }
    let mut out = String::new();
    let mut prev_dash = false;
    for ch in no_paren.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch);
            prev_dash = false;
        } else if !prev_dash {
            out.push('-');
            prev_dash = true;
        }
    }
    let trimmed = out.trim_matches('-');
    let sliced: String = trimmed.chars().take(max).collect();
    let final_s = sliced.trim_end_matches('-');
    if final_s.is_empty() {
        "ROW".to_string()
    } else {
        final_s.to_string()
    }
}

/// Apply Excel OOXML theme tint `[-1.0, 1.0]` to a 6-hex RGB color string.
pub fn apply_tint(hex: &str, tint: f64) -> String {
    let h = hex.trim_start_matches('#');
    if h.len() < 6 {
        return h.to_ascii_uppercase();
    }
    if tint == 0.0 {
        return h[..6].to_ascii_uppercase();
    }
    let r = u8::from_str_radix(&h[0..2], 16).unwrap_or(0) as f64 / 255.0;
    let g = u8::from_str_radix(&h[2..4], 16).unwrap_or(0) as f64 / 255.0;
    let b = u8::from_str_radix(&h[4..6], 16).unwrap_or(0) as f64 / 255.0;
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    let l = (max + min) / 2.0;
    let (mut hue, sat) = if (max - min).abs() < 1e-12 {
        (0.0, 0.0)
    } else {
        let d = max - min;
        let s = if l > 0.5 {
            d / (2.0 - max - min)
        } else {
            d / (max + min)
        };
        let hh = if (max - r).abs() < 1e-12 {
            (g - b) / d + if g < b { 6.0 } else { 0.0 }
        } else if (max - g).abs() < 1e-12 {
            (b - r) / d + 2.0
        } else {
            (r - g) / d + 4.0
        };
        (hh / 6.0, s)
    };
    let l2 = if tint < 0.0 {
        l * (1.0 + tint)
    } else {
        l * (1.0 - tint) + tint
    };
    let h2r = |p: f64, q: f64, mut t: f64| -> f64 {
        if t < 0.0 {
            t += 1.0;
        }
        if t > 1.0 {
            t -= 1.0;
        }
        if t < 1.0 / 6.0 {
            p + (q - p) * 6.0 * t
        } else if t < 0.5 {
            q
        } else if t < 2.0 / 3.0 {
            p + (q - p) * (2.0 / 3.0 - t) * 6.0
        } else {
            p
        }
    };
    let (rr, gg, bb) = if sat == 0.0 {
        (l2, l2, l2)
    } else {
        let q = if l2 < 0.5 {
            l2 * (1.0 + sat)
        } else {
            l2 + sat - l2 * sat
        };
        let p = 2.0 * l2 - q;
        if hue < 0.0 {
            hue += 1.0;
        }
        (
            h2r(p, q, hue + 1.0 / 3.0),
            h2r(p, q, hue),
            h2r(p, q, hue - 1.0 / 3.0),
        )
    };
    let to_u8 = |v: f64| (v.clamp(0.0, 1.0) * 255.0).round() as u8;
    format!("{:02X}{:02X}{:02X}", to_u8(rr), to_u8(gg), to_u8(bb))
}

// --- Minimal OOXML parser helpers ---

fn get_attr(tag: &str, name: &str) -> Option<String> {
    let needle = format!("{name}=\"");
    let start = tag.find(&needle)? + needle.len();
    let end = tag[start..].find('"')? + start;
    Some(tag[start..end].to_string())
}

/// Parse `xl/sharedStrings.xml` into its string table.
pub fn parse_shared_strings(xml_text: &str) -> Vec<String> {
    if xml_text.is_empty() {
        return Vec::new();
    }
    let mut out = Vec::new();
    let mut rest = xml_text;
    while let Some(si_start) = rest.find("<si>") {
        let after = &rest[si_start + 4..];
        let Some(si_end) = after.find("</si>") else {
            break;
        };
        let inner = &after[..si_end];
        let mut text = String::new();
        let mut t_rest = inner;
        while let Some(t_start) = t_rest.find("<t") {
            let after_t = &t_rest[t_start + 2..];
            let Some(gt) = after_t.find('>') else {
                break;
            };
            if after_t.as_bytes().get(gt.saturating_sub(1)) == Some(&b'/') {
                t_rest = &after_t[gt + 1..];
                continue;
            }
            let body = &after_t[gt + 1..];
            let Some(t_end) = body.find("</t>") else {
                break;
            };
            text.push_str(&body[..t_end]);
            t_rest = &body[t_end + 4..];
        }
        out.push(unxml(&text));
        rest = &after[si_end + 5..];
    }
    out
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SheetInfo {
    pub name: String,
    #[serde(rename = "rId")]
    pub r_id: String,
    pub hidden: bool,
    pub path: Option<String>,
}

/// List worksheets from an unzipped OOXML package map.
pub fn list_sheets(pkg: &BTreeMap<String, Vec<u8>>) -> Result<Vec<SheetInfo>, XlsxGanttError> {
    let wb_bytes = pkg
        .get("xl/workbook.xml")
        .ok_or(XlsxGanttError::MissingPart("xl/workbook.xml"))?;
    let rels_bytes = pkg
        .get("xl/_rels/workbook.xml.rels")
        .ok_or(XlsxGanttError::MissingPart("xl/_rels/workbook.xml.rels"))?;
    let wb = String::from_utf8_lossy(wb_bytes);
    let rels = String::from_utf8_lossy(rels_bytes);

    let mut rel_map: HashMap<String, String> = HashMap::new();
    let mut r_rest = rels.as_ref();
    while let Some(pos) = r_rest.find("<Relationship") {
        let after = &r_rest[pos..];
        let Some(end) = after.find("/>") else {
            break;
        };
        let tag = &after[..end];
        if let (Some(id), Some(target)) = (get_attr(tag, "Id"), get_attr(tag, "Target")) {
            let norm_target = if let Some(stripped) = target.strip_prefix('/') {
                stripped.to_string()
            } else {
                format!("xl/{}", target.trim_start_matches("./"))
            };
            rel_map.insert(id, norm_target);
        }
        r_rest = &after[end + 2..];
    }

    let mut sheets = Vec::new();
    let mut s_rest = wb.as_ref();
    while let Some(pos) = s_rest.find("<sheet ") {
        let after = &s_rest[pos..];
        let Some(end) = after.find("/>") else {
            break;
        };
        let tag = &after[..end];
        let name = get_attr(tag, "name").map(|s| unxml(&s)).unwrap_or_default();
        let r_id = get_attr(tag, "r:id").unwrap_or_default();
        let hidden = tag.contains("state=\"hidden\"");
        let path = rel_map.get(&r_id).cloned();
        sheets.push(SheetInfo {
            name,
            r_id,
            hidden,
            path,
        });
        s_rest = &after[end + 2..];
    }
    Ok(sheets)
}

/// List `{ name, hidden }` for every sheet in an `.xlsx` byte buffer.
pub fn list_workbook_sheets(bytes: &[u8]) -> Result<Vec<SheetInfo>, XlsxGanttError> {
    let pkg = safe_unzip(bytes, SafeUnzipOpts::default())
        .map_err(|e| XlsxGanttError::Zip(e.to_string()))?;
    list_sheets(&pkg)
}

/// Return true if `xl/workbook.xml` declares `date1904="1"` or `"true"`.
pub fn is_date_1904(pkg: &BTreeMap<String, Vec<u8>>) -> bool {
    let Some(wb_bytes) = pkg.get("xl/workbook.xml") else {
        return false;
    };
    let wb = String::from_utf8_lossy(wb_bytes);
    wb.contains("date1904=\"1\"") || wb.contains("date1904=\"true\"")
}

/// Sheet candidate priority: visible `REV*` sheets, other visible sheets, hidden sheets.
pub fn sheet_candidates(sheets: &[SheetInfo]) -> Vec<SheetInfo> {
    let is_rev = |s: &SheetInfo| s.name.len() >= 3 && s.name[..3].eq_ignore_ascii_case("rev");
    let mut out = Vec::with_capacity(sheets.len());
    out.extend(sheets.iter().filter(|s| !s.hidden && is_rev(s)).cloned());
    out.extend(sheets.iter().filter(|s| !s.hidden && !is_rev(s)).cloned());
    out.extend(sheets.iter().filter(|s| s.hidden).cloned());
    out
}

/// Pick a sheet by exact or substring name, else the top candidate.
pub fn pick_sheet(sheets: &[SheetInfo], want: Option<&str>) -> Option<SheetInfo> {
    if let Some(w) = want
        && !w.is_empty()
    {
        if let Some(s) = sheets.iter().find(|s| s.name == w) {
            return Some(s.clone());
        }
        let wl = w.to_ascii_lowercase();
        if let Some(s) = sheets
            .iter()
            .find(|s| s.name.to_ascii_lowercase().contains(&wl))
        {
            return Some(s.clone());
        }
    }
    sheet_candidates(sheets).into_iter().next()
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ParsedCell {
    pub col: usize,
    pub row: usize,
    pub s: usize,
    pub v: Value,
    #[serde(rename = "hasFormula")]
    pub has_formula: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MergeRect {
    pub r#ref: String,
    pub r1: usize,
    pub c1: usize,
    pub r2: usize,
    pub c2: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ParsedSheet {
    pub rows: BTreeMap<usize, BTreeMap<usize, ParsedCell>>,
    pub merges: Vec<MergeRect>,
}

fn split_cell_ref(r: &str) -> Option<(usize, usize)> {
    let idx = r.find(|c: char| c.is_ascii_digit())?;
    let col = col_to_idx(&r[..idx]);
    let row: usize = r[idx..].parse().ok()?;
    if col == 0 || row == 0 {
        None
    } else {
        Some((col, row))
    }
}

/// Parse a worksheet XML string into row/cell maps and merge rectangles.
pub fn parse_sheet(xml_text: &str, sst: &[String]) -> ParsedSheet {
    let mut rows: BTreeMap<usize, BTreeMap<usize, ParsedCell>> = BTreeMap::new();
    let mut rest = xml_text;
    while let Some(r_pos) = rest.find("<row") {
        let after_row = &rest[r_pos + 4..];
        if !after_row.starts_with(' ') && !after_row.starts_with('>') {
            rest = after_row;
            continue;
        }
        let Some(gt) = after_row.find('>') else {
            break;
        };
        let self_closing = after_row.as_bytes().get(gt.saturating_sub(1)) == Some(&b'/');
        let attrs = &after_row[..gt];
        let r_num: usize = get_attr(attrs, "r")
            .and_then(|v| v.parse().ok())
            .unwrap_or(0);
        let (inner, next_rest) = if self_closing {
            ("", &after_row[gt + 1..])
        } else if let Some(close) = after_row[gt + 1..].find("</row>") {
            let body = &after_row[gt + 1..gt + 1 + close];
            (body, &after_row[gt + 1 + close + 6..])
        } else {
            break;
        };
        if r_num > 0 {
            let mut cells: BTreeMap<usize, ParsedCell> = BTreeMap::new();
            let mut c_rest = inner;
            while let Some(c_pos) = c_rest.find("<c ") {
                let after_c = &c_rest[c_pos + 3..];
                let Some(c_gt) = after_c.find('>') else {
                    break;
                };
                let c_self = after_c.as_bytes().get(c_gt.saturating_sub(1)) == Some(&b'/');
                let c_attrs = &after_c[..c_gt];
                let (c_inner, c_next) = if c_self {
                    ("", &after_c[c_gt + 1..])
                } else if let Some(c_close) = after_c[c_gt + 1..].find("</c>") {
                    (
                        &after_c[c_gt + 1..c_gt + 1 + c_close],
                        &after_c[c_gt + 1 + c_close + 4..],
                    )
                } else {
                    break;
                };
                if let Some(cref) = get_attr(c_attrs, "r")
                    && let Some((col, _)) = split_cell_ref(&cref)
                {
                    let s: usize = get_attr(c_attrs, "s")
                        .and_then(|v| v.parse().ok())
                        .unwrap_or(0);
                    let t = get_attr(c_attrs, "t").unwrap_or_default();
                    let has_formula = c_inner.contains("<f")
                        && (c_inner.contains("<f>")
                            || c_inner.contains("<f ")
                            || c_inner.contains("<f/"));
                    let mut v = Value::Null;
                    if t == "inlineStr" {
                        let mut txt = String::new();
                        let mut tr = c_inner;
                        while let Some(tp) = tr.find("<t") {
                            let at = &tr[tp + 2..];
                            let Some(tg) = at.find('>') else { break };
                            let tb = &at[tg + 1..];
                            let Some(te) = tb.find("</t>") else { break };
                            txt.push_str(&tb[..te]);
                            tr = &tb[te + 4..];
                        }
                        let dec = unxml(&txt);
                        if !dec.trim().is_empty() {
                            v = Value::String(dec);
                        }
                    } else if let Some(vs) = c_inner.find("<v>")
                        && let Some(ve) = c_inner[vs + 3..].find("</v>")
                    {
                        let raw = &c_inner[vs + 3..vs + 3 + ve];
                        match t.as_str() {
                            "s" => {
                                let idx: usize = raw.parse().unwrap_or(usize::MAX);
                                let str_v = sst.get(idx).cloned().unwrap_or_default();
                                if !str_v.trim().is_empty() {
                                    v = Value::String(str_v);
                                }
                            }
                            "str" => {
                                let dec = unxml(raw);
                                if !dec.trim().is_empty() {
                                    v = Value::String(dec);
                                }
                            }
                            "b" => v = Value::Bool(raw == "1"),
                            "e" => v = Value::Null,
                            _ => {
                                if let Ok(n) = raw.parse::<f64>()
                                    && n.is_finite()
                                {
                                    if n.fract() == 0.0 && n.abs() < 9e15 {
                                        v = json!(n as i64);
                                    } else {
                                        v = json!(n);
                                    }
                                }
                            }
                        }
                    }
                    cells.insert(
                        col,
                        ParsedCell {
                            col,
                            row: r_num,
                            s,
                            v,
                            has_formula,
                        },
                    );
                }
                c_rest = c_next;
            }
            rows.insert(r_num, cells);
        }
        rest = next_rest;
    }

    let mut merges = Vec::new();
    let mut m_rest = xml_text;
    while let Some(pos) = m_rest.find("<mergeCell ") {
        let after = &m_rest[pos..];
        let Some(end) = after.find("/>") else { break };
        if let Some(mref) = get_attr(&after[..end], "ref")
            && let Some((a, b)) = mref.split_once(':')
            && let (Some((c1, r1)), Some((c2, r2))) = (split_cell_ref(a), split_cell_ref(b))
        {
            merges.push(MergeRect {
                r#ref: mref,
                r1,
                c1,
                r2,
                c2,
            });
        }
        m_rest = &after[end + 2..];
    }

    ParsedSheet { rows, merges }
}

/// Simple OOXML `.xlsx` sheet input for `write_simple_xlsx`.
#[derive(Debug, Clone)]
pub struct SimpleXlsxSheet {
    pub name: String,
    pub rows: Vec<Vec<Value>>,
}

/// Build a deterministic OOXML `.xlsx` workbook from sheets of JSON cell values.
pub fn write_simple_xlsx(sheets: &[SimpleXlsxSheet]) -> Vec<u8> {
    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    files.insert(
        "_rels/.rels".into(),
        br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>"#.to_vec(),
    );

    let mut ct_overrides = String::from(
        r#"<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>"#,
    );
    let mut wb_sheets = String::new();
    let mut wb_rels = String::new();

    for (idx, sh) in sheets.iter().enumerate() {
        let n = idx + 1;
        ct_overrides.push_str(&format!(
            r#"<Override PartName="/xl/worksheets/sheet{n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>"#
        ));
        wb_sheets.push_str(&format!(
            r#"<sheet name="{}" sheetId="{n}" r:id="rId{n}"/>"#,
            xml_escape(&sh.name)
        ));
        wb_rels.push_str(&format!(
            r#"<Relationship Id="rId{n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{n}.xml"/>"#
        ));

        let mut rows_xml = String::new();
        for (ri, row) in sh.rows.iter().enumerate() {
            let r_num = ri + 1;
            rows_xml.push_str(&format!(r#"<row r="{r_num}">"#));
            for (ci, val) in row.iter().enumerate() {
                if val.is_null() {
                    continue;
                }
                let col_ref = format!("{}{r_num}", idx_to_col(ci + 1));
                match val {
                    Value::Number(num) => {
                        rows_xml.push_str(&format!(r#"<c r="{col_ref}"><v>{num}</v></c>"#));
                    }
                    Value::Bool(b) => {
                        rows_xml.push_str(&format!(
                            r#"<c r="{col_ref}" t="b"><v>{}</v></c>"#,
                            if *b { 1 } else { 0 }
                        ));
                    }
                    Value::String(s) => {
                        if !s.is_empty() {
                            rows_xml.push_str(&format!(
                                r#"<c r="{col_ref}" t="inlineStr"><is><t xml:space="preserve">{}</t></is></c>"#,
                                xml_escape(s)
                            ));
                        }
                    }
                    other => {
                        rows_xml.push_str(&format!(
                            r#"<c r="{col_ref}" t="inlineStr"><is><t xml:space="preserve">{}</t></is></c>"#,
                            xml_escape(&other.to_string())
                        ));
                    }
                }
            }
            rows_xml.push_str("</row>");
        }
        let sheet_xml = format!(
            r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>{rows_xml}</sheetData></worksheet>"#
        );
        files.insert(
            format!("xl/worksheets/sheet{n}.xml"),
            sheet_xml.into_bytes(),
        );
    }

    files.insert(
        "[Content_Types].xml".into(),
        format!(
            r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>{ct_overrides}</Types>"#
        )
        .into_bytes(),
    );
    files.insert(
        "xl/workbook.xml".into(),
        format!(
            r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>{wb_sheets}</sheets></workbook>"#
        )
        .into_bytes(),
    );
    files.insert(
        "xl/_rels/workbook.xml.rels".into(),
        format!(
            r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">{wb_rels}</Relationships>"#
        )
        .into_bytes(),
    );
    let entries: Vec<(&str, &[u8])> = files
        .iter()
        .map(|(k, v)| (k.as_str(), v.as_slice()))
        .collect();
    zip_write(&entries, 6)
}

/// Convert CSV/TSV/semicolon-separated bytes into a single-sheet `.xlsx` workbook
/// matching `csvToWorkbook` in `xlsxGantt.js`.
pub fn csv_to_workbook(bytes: &[u8]) -> Vec<u8> {
    let text = String::from_utf8_lossy(bytes);
    let clean = text.strip_prefix('\u{FEFF}').unwrap_or(&text);
    let lines: Vec<&str> = clean
        .lines()
        .map(|l| l.strip_suffix('\r').unwrap_or(l))
        .filter(|l| !l.trim().is_empty())
        .collect();
    let sep = if let Some(&first) = lines.first() {
        let mut best = ',';
        let mut best_cnt = first.split(',').count();
        for cand in ['\t', ';'] {
            let cnt = first.split(cand).count();
            if cnt > best_cnt {
                best = cand;
                best_cnt = cnt;
            }
        }
        best
    } else {
        ','
    };

    let mut rows = Vec::with_capacity(lines.len());
    for line in lines {
        let mut out = Vec::new();
        let mut cur = String::new();
        let mut q = false;
        let chars: Vec<char> = line.chars().collect();
        let mut i = 0;
        while i < chars.len() {
            let ch = chars[i];
            if ch == '"' {
                if q && i + 1 < chars.len() && chars[i + 1] == '"' {
                    cur.push('"');
                    i += 2;
                    continue;
                }
                q = !q;
            } else if ch == sep && !q {
                out.push(std::mem::take(&mut cur));
            } else {
                cur.push(ch);
            }
            i += 1;
        }
        out.push(cur);
        let row_vals: Vec<Value> = out
            .into_iter()
            .map(|c| {
                let t = c.trim();
                if !t.is_empty()
                    && let Ok(n) = t.parse::<f64>()
                    && n.is_finite()
                {
                    if n.fract() == 0.0 && n.abs() < 9e15 {
                        return json!(n as i64);
                    }
                    return json!(n);
                }
                if let Some(ser) = parse_text_date(&c) {
                    return json!(ser);
                }
                Value::String(c)
            })
            .collect();
        rows.push(row_vals);
    }

    write_simple_xlsx(&[SimpleXlsxSheet {
        name: "CSV".to_string(),
        rows,
    }])
}

/// Parse `xl/theme/theme1.xml` slots to 6-hex RGB strings.
pub fn parse_theme(xml_text: &str) -> HashMap<String, String> {
    let mut out = HashMap::new();
    if xml_text.is_empty() {
        return out;
    }
    for &slot in &THEME_SLOTS {
        let open = format!("<a:{slot}>");
        let close = format!("</a:{slot}>");
        if let Some(s) = xml_text.find(&open)
            && let Some(e) = xml_text[s + open.len()..].find(&close)
        {
            let inner = &xml_text[s + open.len()..s + open.len() + e];
            if let Some(val) = get_attr(inner, "val")
                .filter(|v| v.len() == 6 && v.bytes().all(|b| b.is_ascii_hexdigit()))
                .or_else(|| {
                    get_attr(inner, "lastClr")
                        .filter(|v| v.len() == 6 && v.bytes().all(|b| b.is_ascii_hexdigit()))
                })
            {
                out.insert(slot.to_string(), val.to_ascii_uppercase());
            }
        }
    }
    out
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GanttDateHeader {
    pub row: usize,
    #[serde(rename = "startCol")]
    pub start_col: usize,
    #[serde(rename = "endCol")]
    pub end_col: usize,
    #[serde(rename = "startSerial")]
    pub start_serial: i64,
    #[serde(rename = "startIso")]
    pub start_iso: String,
    #[serde(rename = "endIso")]
    pub end_iso: String,
    #[serde(rename = "textHeader")]
    pub text_header: bool,
}

/// Locate the first row (1..=12) holding a >=30-column run of consecutive daily dates.
pub fn find_date_header(parsed: &ParsedSheet, date_1904: bool) -> Option<GanttDateHeader> {
    let ser_of = |v: &Value| -> Option<i64> {
        if let Some(n) = v.as_f64() {
            let s = (n.floor() as i64) + if date_1904 { DATE1904_OFFSET } else { 0 };
            if (20_001..80_000).contains(&s) {
                return Some(s);
            }
            return None;
        }
        v.as_str().and_then(parse_text_date)
    };
    for r in 1..=12 {
        let Some(cells) = parsed.rows.get(&r) else {
            continue;
        };
        let mut best: Option<(usize, usize, i64, bool)> = None;
        let mut run_start: Option<(usize, i64, bool)> = None;
        let mut prev: Option<(usize, i64)> = None;

        let flush = |best: &mut Option<(usize, usize, i64, bool)>,
                     run_start: Option<(usize, i64, bool)>,
                     prev: Option<(usize, i64)>| {
            if let (Some((rs, rser, rtxt)), Some((pc, _))) = (run_start, prev)
                && pc - rs + 1 >= 30
                && best.is_none_or(|(bs, be, _, _)| pc - rs > be - bs)
            {
                *best = Some((rs, pc, rser, rtxt));
            }
        };

        for (&c, cell) in cells {
            let sv = ser_of(&cell.v);
            if let Some(v) = sv
                && prev.is_none_or(|(pc, pv)| c == pc + 1 && v == pv + 1)
            {
                if run_start.is_none() {
                    run_start = Some((c, v, cell.v.is_string()));
                }
                prev = Some((c, v));
            } else {
                flush(&mut best, run_start, prev);
                run_start = None;
                prev = None;
                if let Some(v) = sv {
                    run_start = Some((c, v, cell.v.is_string()));
                    prev = Some((c, v));
                }
            }
        }
        flush(&mut best, run_start, prev);
        if let Some((start_col, end_col, start_serial, text_header)) = best {
            let span = (end_col - start_col) as i64;
            return Some(GanttDateHeader {
                row: r,
                start_col,
                end_col,
                start_serial,
                start_iso: serial_to_iso(start_serial as f64),
                end_iso: serial_to_iso((start_serial + span) as f64),
                text_header,
            });
        }
    }
    None
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct UncertaintyRow {
    pub id: String,
    pub name: String,
    pub dur: f64,
    pub dist: String,
    pub o: Option<f64>,
    pub ml: Option<f64>,
    pub p: Option<f64>,
}

/// Export 3-point estimates (O / ML / P) workbook matching `uncertaintyToWorkbook`.
pub fn uncertainty_to_workbook(rows: &[UncertaintyRow]) -> Vec<u8> {
    let mut sheet_rows: Vec<Vec<Value>> = vec![vec![
        json!("Activity ID"),
        json!("Activity Name"),
        json!("Base Dur"),
        json!("Distribution"),
        json!("Optimistic"),
        json!("Most Likely"),
        json!("Pessimistic"),
    ]];
    for r in rows {
        sheet_rows.push(vec![
            json!(r.id),
            json!(r.name),
            json!(r.dur),
            json!(r.dist),
            r.o.map_or(json!(""), |v| json!(v)),
            r.ml.map_or(json!(""), |v| json!(v)),
            r.p.map_or(json!(""), |v| json!(v)),
        ]);
    }
    write_simple_xlsx(&[SimpleXlsxSheet {
        name: "Uncertainty".to_string(),
        rows: sheet_rows,
    }])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn helpers_and_dates_match_js() {
        assert_eq!(unxml("A &amp; B &lt;3&#x21;"), "A & B <3!");
        assert_eq!(
            xml_escape("A & <B> \"c\"\x01"),
            "A &amp; &lt;B&gt; &quot;c&quot;"
        );
        assert_eq!(col_to_idx("A"), 1);
        assert_eq!(col_to_idx("AA"), 27);
        assert_eq!(idx_to_col(27), "AA");
        assert_eq!(iso_to_serial("2026-01-05"), 46_027);
        assert_eq!(serial_to_iso(46_027.0), "2026-01-05");
        assert_eq!(add_days("2026-01-05", 10), "2026-01-15");
        assert_eq!(days_between("2026-01-05", "2026-01-15"), 10);
        assert_eq!(parse_text_date("5-Jan-26"), Some(46_027));
        assert_eq!(parse_text_date("2026-01-05"), Some(46_027));
        assert_eq!(slug("Jack-up Barge (Main)", 24), "JACK-UP-BARGE");
        assert_eq!(apply_tint("4472C4", 0.4), "8FAADC");
    }

    #[test]
    fn csv_to_workbook_and_sheet_parse_roundtrip() {
        let csv = b"\xEF\xBB\xBFActivity ID,Start,Duration\nA10,2026-01-05,5\nA20,10-Jan-26,3\n";
        let bytes = csv_to_workbook(csv);
        let sheets = list_workbook_sheets(&bytes).expect("list sheets");
        assert_eq!(sheets.len(), 1);
        assert_eq!(sheets[0].name, "CSV");

        let pkg = safe_unzip(&bytes, SafeUnzipOpts::default()).expect("unzip");
        let parsed = parse_sheet(
            std::str::from_utf8(&pkg["xl/worksheets/sheet1.xml"]).unwrap(),
            &[],
        );
        assert_eq!(parsed.rows[&2][&1].v, json!("A10"));
        assert_eq!(parsed.rows[&2][&2].v, json!(46_027));
        assert_eq!(parsed.rows[&2][&3].v, json!(5));
    }

    #[test]
    fn malformed_inputs_return_err_without_panic() {
        assert!(list_workbook_sheets(b"not-a-zip").is_err());
        assert!(list_workbook_sheets(&[]).is_err());
        assert_eq!(parse_text_date("not-a-date"), None);
    }
}
