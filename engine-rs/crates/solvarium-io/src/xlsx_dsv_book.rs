//! DSV tie-in `.xlsx`/`.xlsm` workbook reader and shared-formula shifter
//! (port of `app/src/io/xlsxDsvBook.ts`).

use std::collections::{BTreeMap, HashSet};
use std::fmt;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use solvarium_core::safe_zip::{SafeUnzipOpts, safe_unzip_filtered};

use crate::field_xlsx::is_personal_sheet;
use crate::xlsx_names::{NamedRef, parse_defined_names};
use crate::xlsx_xml::{
    MAX_UPLOAD_BYTES, col_to_idx, collect_t_text, find_elements, get_attr, idx_to_col,
    is_date_1904, list_sheets, parse_shared_strings, split_a1, unxml,
};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DsvBookError(pub String);

impl fmt::Display for DsvBookError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

impl std::error::Error for DsvBookError {}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DsvConditionalFormat {
    pub range: String,
    pub formula: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DsvValidation {
    pub range: String,
    pub list: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DsvSheet {
    pub name: String,
    pub hidden: bool,
    pub rows: Vec<Vec<Value>>,
    pub shapes: Vec<String>,
    pub cf: Vec<DsvConditionalFormat>,
    pub validations: Vec<DsvValidation>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DsvExternalLink {
    pub target: String,
    pub found: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DsvPivot {
    pub sheet: String,
    pub name: String,
    #[serde(rename = "cacheRows")]
    pub cache_rows: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DsvChart {
    pub sheet: String,
    pub title: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DsvBook {
    pub sheets: Vec<DsvSheet>,
    pub names: Vec<NamedRef>,
    pub links: Vec<DsvExternalLink>,
    pub pivots: Vec<DsvPivot>,
    pub charts: Vec<DsvChart>,
    pub active: Option<String>,
    pub saved: Option<i64>,
    pub excluded: Vec<String>,
}

const DATE_IDS: [usize; 31] = [
    14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51,
    52, 53, 54, 55, 56, 57, 58,
];

fn is_date_code(code: &str) -> bool {
    let lower = code.to_ascii_lowercase();
    let has_bracket_h = lower.contains("[h");
    let mut cleaned = String::with_capacity(code.len());
    let bytes = code.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'"' => {
                i += 1;
                while i < bytes.len() && bytes[i] != b'"' {
                    i += 1;
                }
                i += 1;
            }
            b'\\' => {
                i += 2;
            }
            b'[' => {
                i += 1;
                while i < bytes.len() && bytes[i] != b']' {
                    i += 1;
                }
                i += 1;
            }
            b => {
                cleaned.push((b as char).to_ascii_lowercase());
                i += 1;
            }
        }
    }
    cleaned.contains('d') || cleaned.contains('y') || (cleaned.contains('h') && !has_bracket_h)
}

fn collect_a_texts(x: &str) -> String {
    let mut out = String::new();
    for (_, _, _, body) in find_elements(x, "a:t") {
        if let Some(b) = body {
            out.push_str(&unxml(b));
        }
    }
    out.trim().to_string()
}

fn resolve_path(base: &str, target: &str) -> String {
    if let Some(stripped) = target.strip_prefix('/') {
        return stripped.to_string();
    }
    let mut parts: Vec<&str> = base.split('/').collect();
    parts.pop();
    for seg in target.split('/') {
        if seg == ".." {
            parts.pop();
        } else if seg != "." && !seg.is_empty() {
            parts.push(seg);
        }
    }
    parts.join("/")
}

fn rels_of(path: &str) -> String {
    match path.rfind('/') {
        Some(idx) => format!("{}/_rels/{}.rels", &path[..idx], &path[idx + 1..]),
        None => format!("_rels/{path}.rels"),
    }
}

struct RelTarget {
    target: String,
    path: String,
}

fn rel_targets(xml: &str, base: &str, type_filter: Option<&str>) -> Vec<RelTarget> {
    let mut out = Vec::new();
    for (_, _, attrs, _) in find_elements(xml, "Relationship") {
        if let Some(tf) = type_filter {
            let needle = format!("/{tf}\"");
            if !attrs.contains(&needle) {
                continue;
            }
        }
        let target = get_attr(attrs, "Target").unwrap_or_default();
        let external = get_attr(attrs, "TargetMode").as_deref() == Some("External");
        let path = if external {
            target.clone()
        } else {
            resolve_path(base, &target)
        };
        out.push(RelTarget { target, path });
    }
    out
}

/// Shift relative A1 references inside a shared formula by `(dr, dc)` rows/columns.
pub fn shift_formula(f: &str, dr: isize, dc: isize) -> String {
    if dr == 0 && dc == 0 {
        return f.to_string();
    }
    let bytes = f.as_bytes();
    let mut out = String::with_capacity(f.len());
    let mut i = 0;
    while i < bytes.len() {
        let b = bytes[i];
        if b == b'"' {
            out.push('"');
            i += 1;
            while i < bytes.len() {
                let c = bytes[i];
                out.push(c as char);
                i += 1;
                if c == b'"' {
                    break;
                }
            }
            continue;
        }
        let prev_ok = i == 0
            || !(bytes[i - 1].is_ascii_alphanumeric() || matches!(bytes[i - 1], b'_' | b'.'));
        if prev_ok && (b == b'$' || b.is_ascii_uppercase()) {
            let mut k = i;
            let c_abs = bytes.get(k) == Some(&b'$');
            if c_abs {
                k += 1;
            }
            let cs = k;
            while k < bytes.len() && bytes[k].is_ascii_uppercase() {
                k += 1;
            }
            let col_len = k - cs;
            if (1..=3).contains(&col_len) {
                let r_abs = bytes.get(k) == Some(&b'$');
                if r_abs {
                    k += 1;
                }
                let rs = k;
                while k < bytes.len() && bytes[k].is_ascii_digit() {
                    k += 1;
                }
                let next_ok = k >= bytes.len()
                    || !(bytes[k].is_ascii_alphanumeric() || matches!(bytes[k], b'_' | b'('));
                if k > rs && next_ok {
                    let col_str = &f[cs..cs + col_len];
                    let row_str = &f[rs..k];
                    if let Ok(rn) = row_str.parse::<isize>() {
                        if c_abs {
                            out.push('$');
                            out.push_str(col_str);
                        } else {
                            let nc = (col_to_idx(col_str) as isize + dc).max(1) as usize;
                            out.push_str(&idx_to_col(nc));
                        }
                        if r_abs {
                            out.push('$');
                            out.push_str(row_str);
                        } else {
                            out.push_str(&(rn + dr).to_string());
                        }
                        i = k;
                        continue;
                    }
                }
            }
        }
        let ch = f[i..].chars().next().unwrap_or('\0');
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

fn read_styles(x: &str) -> Vec<bool> {
    let mut fmts: BTreeMap<usize, String> = BTreeMap::new();
    for (_, _, attrs, _) in find_elements(x, "numFmt") {
        let id = get_attr(attrs, "numFmtId")
            .and_then(|s| s.parse::<usize>().ok())
            .unwrap_or(0);
        let code = get_attr(attrs, "formatCode").unwrap_or_default();
        fmts.insert(id, code);
    }
    let xfs_section = match (x.find("<cellXfs"), x.find("</cellXfs>")) {
        (Some(a), Some(b)) if a < b => &x[a..b],
        _ => return Vec::new(),
    };
    find_elements(xfs_section, "xf")
        .into_iter()
        .map(|(_, _, attrs, _)| {
            let id = get_attr(attrs, "numFmtId")
                .and_then(|s| s.parse::<usize>().ok())
                .unwrap_or(0);
            DATE_IDS.contains(&id) || fmts.get(&id).is_some_and(|c| is_date_code(c))
        })
        .collect()
}

fn read_dsv_cells(x: &str, sst: &[String], is_date: &[bool], epoch: f64) -> Vec<Vec<Value>> {
    let mut rows: Vec<Vec<Value>> = Vec::new();
    let mut shared: BTreeMap<String, (String, usize, usize)> = BTreeMap::new();

    for (_, _, r_attrs, r_body) in find_elements(x, "row") {
        let r1 = get_attr(r_attrs, "r")
            .and_then(|s| s.parse::<usize>().ok())
            .unwrap_or(0);
        if r1 == 0 {
            continue;
        }
        let r = r1 - 1;
        if rows.len() <= r {
            rows.resize(r + 1, Vec::new());
        }
        for (_, _, c_attrs, c_body) in find_elements(r_body.unwrap_or(""), "c") {
            let Some(a1) = get_attr(c_attrs, "r") else {
                continue;
            };
            let Some((col1, _)) = split_a1(&a1) else {
                continue;
            };
            let c = col1 - 1;
            let t = get_attr(c_attrs, "t");
            let s = get_attr(c_attrs, "s")
                .and_then(|v| v.parse::<usize>().ok())
                .unwrap_or(0);
            let inner = c_body.unwrap_or("");
            let vm = find_elements(inner, "v")
                .into_iter()
                .next()
                .and_then(|(_, _, _, vb)| vb);
            let fm = find_elements(inner, "f").into_iter().next();

            let mut v = if t.as_deref() == Some("inlineStr") {
                Value::String(unxml(&collect_t_text(inner)))
            } else if let Some(raw) = vm {
                match t.as_deref() {
                    Some("s") => raw
                        .parse::<usize>()
                        .ok()
                        .and_then(|idx| sst.get(idx))
                        .map(|s| Value::String(s.clone()))
                        .unwrap_or(Value::Null),
                    Some("str") | Some("e") => Value::String(unxml(raw)),
                    Some("b") => Value::Bool(raw == "1"),
                    _ => raw
                        .parse::<f64>()
                        .ok()
                        .filter(|n| n.is_finite())
                        .map(|n| {
                            if is_date.get(s).copied().unwrap_or(false) {
                                let mins = ((n - epoch) * 1440.0).round() as i64;
                                json!(mins)
                            } else if n.fract() == 0.0 && n.abs() < 1e15 {
                                json!(n as i64)
                            } else {
                                json!(n)
                            }
                        })
                        .unwrap_or(Value::Null),
                }
            } else {
                Value::Null
            };

            if let Value::String(ref st) = v {
                let tr = st.trim();
                if tr.is_empty() {
                    v = Value::Null;
                } else if tr.len() != st.len() {
                    v = Value::String(tr.to_string());
                }
            }

            let mut f_opt: Option<String> = None;
            if let Some((_, _, fa, fb)) = fm {
                let si = get_attr(fa, "si");
                let body = fb.map(unxml).unwrap_or_default();
                if !body.is_empty() {
                    f_opt = Some(body.clone());
                    if get_attr(fa, "t").as_deref() == Some("shared")
                        && let Some(si_k) = si
                    {
                        shared.insert(si_k, (body, r, c));
                    }
                } else if let Some(si_k) = si
                    && let Some((bf, br, bc)) = shared.get(&si_k)
                {
                    f_opt = Some(shift_formula(
                        bf,
                        r as isize - *br as isize,
                        c as isize - *bc as isize,
                    ));
                }
            }

            if rows[r].len() <= c {
                rows[r].resize(c + 1, Value::Null);
            }
            rows[r][c] = match f_opt {
                Some(fx) => json!({ "v": v, "f": format!("={fx}") }),
                None => v,
            };
        }
    }
    rows
}

fn parse_iso_minutes(s: &str) -> Option<i64> {
    // Parse ISO 8601 UTC timestamp "YYYY-MM-DDTHH:MM:SSZ" -> minutes since epoch
    let t = s.trim();
    if t.len() < 16 {
        return None;
    }
    let days = crate::xlsx_xml::iso_to_days(&t[0..10])?;
    let hh: i64 = t[11..13].parse().ok()?;
    let mm: i64 = t[14..16].parse().ok()?;
    let ss: i64 = t.get(17..19).and_then(|x| x.parse().ok()).unwrap_or(0);
    let total_secs = days * 86_400 + hh * 3600 + mm * 60 + ss;
    Some(((total_secs as f64) / 60.0).round() as i64)
}

/// Read a DSV tie-in `.xlsx`/`.xlsm` workbook into the pure-Rust [`DsvBook`] model.
pub fn read_dsv_book(bytes: &[u8]) -> Result<DsvBook, DsvBookError> {
    if bytes.len() > MAX_UPLOAD_BYTES {
        return Err(DsvBookError(format!(
            "the workbook is larger than {} MB",
            MAX_UPLOAD_BYTES / 1_048_576
        )));
    }
    if bytes.len() < 2 || bytes[0] != 0x50 || bytes[1] != 0x4b {
        return Err(DsvBookError(
            "not an Excel workbook (.xlsx / .xlsm)".to_string(),
        ));
    }
    let meta = safe_unzip_filtered(bytes, SafeUnzipOpts::default(), |e| {
        matches!(
            e.name.as_str(),
            "xl/workbook.xml"
                | "xl/_rels/workbook.xml.rels"
                | "xl/sharedStrings.xml"
                | "xl/styles.xml"
                | "docProps/core.xml"
        )
    })
    .map_err(|e| DsvBookError(e.to_string()))?;

    if !meta.contains_key("xl/workbook.xml") || !meta.contains_key("xl/_rels/workbook.xml.rels") {
        return Err(DsvBookError(
            "not an Excel workbook (no xl/workbook.xml)".to_string(),
        ));
    }
    let wb_xml = String::from_utf8_lossy(&meta["xl/workbook.xml"]).into_owned();
    let list = list_sheets(&meta);
    let excluded: Vec<String> = list
        .iter()
        .filter(|s| is_personal_sheet(&s.name))
        .map(|s| s.name.clone())
        .collect();
    let excluded_set: HashSet<&str> = excluded.iter().map(String::as_str).collect();
    let excluded_paths: HashSet<&str> = list
        .iter()
        .filter(|s| excluded_set.contains(s.name.as_str()))
        .map(|s| s.path.as_str())
        .collect();

    let sst = meta
        .get("xl/sharedStrings.xml")
        .map(|b| parse_shared_strings(&String::from_utf8_lossy(b)))
        .unwrap_or_default();
    let is_date = meta
        .get("xl/styles.xml")
        .map(|b| read_styles(&String::from_utf8_lossy(b)))
        .unwrap_or_default();
    let epoch = if is_date_1904(&meta) {
        24107.0
    } else {
        25569.0
    };

    let parts = safe_unzip_filtered(bytes, SafeUnzipOpts::default(), |e| {
        let wanted_dir = e.name.starts_with("xl/worksheets/")
            || e.name.starts_with("xl/drawings/")
            || e.name.starts_with("xl/charts/")
            || e.name.starts_with("xl/pivotTables/")
            || e.name.starts_with("xl/pivotCache/")
            || e.name.starts_with("xl/externalLinks/");
        wanted_dir && !excluded_paths.contains(e.name.as_str())
    })
    .map_err(|e| DsvBookError(e.to_string()))?;

    let part_str = |p: &str| -> String {
        parts
            .get(p)
            .map(|b| String::from_utf8_lossy(b).into_owned())
            .unwrap_or_default()
    };

    let mut charts = Vec::new();
    let mut pivots = Vec::new();
    let mut sheets = Vec::new();

    for s in list
        .iter()
        .filter(|s| !excluded_set.contains(s.name.as_str()))
    {
        let x = part_str(&s.path);
        let rels = part_str(&rels_of(&s.path));

        let mut cf = Vec::new();
        for (_, _, attrs, body) in find_elements(&x, "conditionalFormatting") {
            let range = get_attr(attrs, "sqref").unwrap_or_default();
            for (_, _, _, fb) in find_elements(body.unwrap_or(""), "formula") {
                if let Some(f) = fb {
                    cf.push(DsvConditionalFormat {
                        range: range.clone(),
                        formula: format!("={}", unxml(f)),
                    });
                }
            }
        }

        let mut validations = Vec::new();
        for (_, _, attrs, body) in find_elements(&x, "dataValidation") {
            if get_attr(attrs, "type").as_deref() == Some("list") {
                let range = get_attr(attrs, "sqref").unwrap_or_default();
                let list_f = find_elements(body.unwrap_or(""), "formula1")
                    .into_iter()
                    .next()
                    .and_then(|(_, _, _, fb)| fb.map(unxml))
                    .unwrap_or_default();
                validations.push(DsvValidation {
                    range,
                    list: list_f,
                });
            }
        }
        for (_, _, attrs, body) in find_elements(&x, "x14:dataValidation") {
            if get_attr(attrs, "type").as_deref() == Some("list") {
                let b = body.unwrap_or("");
                let range = find_elements(b, "xm:sqref")
                    .into_iter()
                    .next()
                    .and_then(|(_, _, _, fb)| fb.map(unxml))
                    .unwrap_or_default();
                let list_f = find_elements(b, "xm:f")
                    .into_iter()
                    .next()
                    .and_then(|(_, _, _, fb)| fb.map(unxml))
                    .unwrap_or_default();
                validations.push(DsvValidation {
                    range,
                    list: list_f,
                });
            }
        }

        let mut shapes = Vec::new();
        for d in rel_targets(&rels, &s.path, Some("drawing")) {
            let dx = part_str(&d.path);
            let drels = part_str(&rels_of(&d.path));
            for (sp_s, sp_e, _, _) in find_elements(&dx, "xdr:sp") {
                let t = collect_a_texts(&dx[sp_s..sp_e]);
                if !t.is_empty() {
                    shapes.push(t);
                }
            }
            for c in rel_targets(&drels, &d.path, Some("chart")) {
                let cx = part_str(&c.path);
                let title = find_elements(&cx, "c:title")
                    .into_iter()
                    .next()
                    .and_then(|(_, _, _, tb)| tb.map(collect_a_texts))
                    .unwrap_or_default();
                charts.push(DsvChart {
                    sheet: s.name.clone(),
                    title,
                });
            }
        }
        for p in rel_targets(&rels, &s.path, Some("pivotTable")) {
            let px = part_str(&p.path);
            let pname = find_elements(&px, "pivotTableDefinition")
                .into_iter()
                .next()
                .and_then(|(_, _, a, _)| get_attr(a, "name"))
                .unwrap_or_default();
            let cache_rows = rel_targets(
                &part_str(&rels_of(&p.path)),
                &p.path,
                Some("pivotCacheDefinition"),
            )
            .into_iter()
            .next()
            .and_then(|c| {
                let cx = part_str(&c.path);
                find_elements(&cx, "pivotCacheDefinition")
                    .into_iter()
                    .next()
                    .and_then(|(_, _, a, _)| get_attr(a, "recordCount"))
                    .and_then(|n| n.parse::<usize>().ok())
            })
            .unwrap_or(0);
            pivots.push(DsvPivot {
                sheet: s.name.clone(),
                name: pname,
                cache_rows,
            });
        }

        sheets.push(DsvSheet {
            name: s.name.clone(),
            hidden: s.hidden,
            rows: read_dsv_cells(&x, &sst, &is_date, epoch),
            shapes,
            cf,
            validations,
        });
    }

    let mut links = Vec::new();
    for p in parts.keys() {
        if let Some(rest) = p.strip_prefix("xl/externalLinks/externalLink")
            && let Some(num) = rest.strip_suffix(".xml")
            && !num.is_empty()
            && num.bytes().all(|b| b.is_ascii_digit())
        {
            let target = rel_targets(&part_str(&rels_of(p)), p, None)
                .into_iter()
                .next()
                .map(|r| r.target)
                .unwrap_or_default();
            links.push(DsvExternalLink {
                target,
                found: None,
            });
        }
    }

    let tab_idx = find_elements(&wb_xml, "workbookView")
        .into_iter()
        .next()
        .and_then(|(_, _, a, _)| get_attr(a, "activeTab"))
        .and_then(|s| s.parse::<usize>().ok())
        .unwrap_or(0);
    let active = list.get(tab_idx).map(|s| s.name.clone());

    let saved = meta.get("docProps/core.xml").and_then(|b| {
        let core = String::from_utf8_lossy(b);
        find_elements(&core, "dcterms:modified")
            .into_iter()
            .next()
            .and_then(|(_, _, _, body)| body)
            .and_then(parse_iso_minutes)
    });

    let names: Vec<NamedRef> = parse_defined_names(&wb_xml)
        .into_iter()
        .map(|d| NamedRef {
            name: d.name,
            formula_ref: d.formula_ref,
        })
        .collect();

    Ok(DsvBook {
        sheets,
        names,
        links,
        pivots,
        charts,
        active,
        saved,
        excluded,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shift_formula_preserves_abs_and_strings() {
        assert_eq!(shift_formula("A1+$B$2+\"A1\"", 2, 1), "B3+$B$2+\"A1\"");
        assert_eq!(shift_formula("SUM(C$4:D5)", 1, 0), "SUM(C$4:D6)");
        assert!(read_dsv_book(b"not a zip").is_err());
    }
}
