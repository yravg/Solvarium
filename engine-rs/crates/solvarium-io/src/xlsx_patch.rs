//! Surgical OOXML `.xlsx`/`.xlsm` workbook patcher, synthetic book serializer, and
//! logbook row-op builder (port of `app/src/io/xlsxPatch.ts`).

use std::collections::BTreeMap;
use std::fmt;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use solvarium_core::safe_zip::{SafeUnzipOpts, safe_unzip, zip_write};

use crate::xlsx_xml::{
    MAX_UPLOAD_BYTES, find_elements, get_attr, idx_to_col, list_sheets, split_a1, xml_escape,
};

const NS: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const SHEET_CT: &str = "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct XlsxPatchError(pub String);

impl fmt::Display for XlsxPatchError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

impl std::error::Error for XlsxPatchError {}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
pub struct XlsxPatchReport {
    pub cells: usize,
    pub formulas: usize,
    pub kept: Vec<String>,
    pub rows: usize,
    pub sheets: Vec<String>,
    pub hidden: Vec<String>,
    pub renamed: Vec<[String; 2]>,
    pub charts: usize,
    pub names: usize,
    pub links: usize,
    pub validations: usize,
    pub cf: usize,
    pub notes: Vec<[String; 2]>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct XlsxPatchResult {
    pub bytes: Vec<u8>,
    pub report: XlsxPatchReport,
}

/// Convert minutes since 1970-01-01 to Excel 1900 serial number.
pub fn serial_of(min: f64) -> f64 {
    min / 1440.0 + 25569.0
}

fn quote_sheet_name(n: &str) -> String {
    let bytes = n.as_bytes();
    let simple = !bytes.is_empty()
        && (bytes[0].is_ascii_alphabetic() || bytes[0] == b'_')
        && bytes[1..]
            .iter()
            .all(|b| b.is_ascii_alphanumeric() || matches!(*b, b'_' | b'.'));
    if simple {
        n.to_string()
    } else {
        format!("'{}'", n.replace('\'', "''"))
    }
}

struct ParsedRow {
    attrs: String,
    cells: BTreeMap<usize, String>,
}

struct ParsedSheet {
    pre: String,
    post: String,
    rows: BTreeMap<usize, ParsedRow>,
}

fn strip_spans_attr(attrs: &str) -> String {
    if let Some(idx) = attrs.find("spans=\"") {
        let mut s = idx;
        while s > 0 && attrs.as_bytes()[s - 1].is_ascii_whitespace() {
            s -= 1;
        }
        let val_start = idx + 7;
        if let Some(end) = attrs[val_start..].find('"') {
            let mut out = attrs.to_string();
            out.replace_range(s..val_start + end + 1, "");
            return out;
        }
    }
    attrs.to_string()
}

fn parse_sheet(x: &str) -> Result<ParsedSheet, XlsxPatchError> {
    let Some(a) = x.find("<sheetData") else {
        return Err(XlsxPatchError("a worksheet without sheetData".to_string()));
    };
    let Some(gt_rel) = x[a..].find('>') else {
        return Err(XlsxPatchError("malformed sheetData tag".to_string()));
    };
    let gt = a + gt_rel;
    let self_close = x.as_bytes()[gt - 1] == b'/';
    let (b, body) = if self_close {
        (gt + 1, "")
    } else {
        let Some(end_rel) = x[gt + 1..].find("</sheetData>") else {
            return Err(XlsxPatchError("unclosed sheetData".to_string()));
        };
        let end_tag = gt + 1 + end_rel;
        (end_tag + "</sheetData>".len(), &x[gt + 1..end_tag])
    };

    let mut rows = BTreeMap::new();
    for (_, _, r_attrs, r_body) in find_elements(body, "row") {
        let r = get_attr(r_attrs, "r")
            .and_then(|s| s.parse::<usize>().ok())
            .unwrap_or(0);
        if r == 0 {
            continue;
        }
        let mut cells = BTreeMap::new();
        let rb = r_body.unwrap_or("");
        for (cs, ce, c_attrs, _) in find_elements(rb, "c") {
            if let Some(a1) = get_attr(c_attrs, "r")
                && let Some((col, _)) = split_a1(&a1)
            {
                cells.insert(col, rb[cs..ce].to_string());
            }
        }
        rows.insert(
            r,
            ParsedRow {
                attrs: strip_spans_attr(r_attrs),
                cells,
            },
        );
    }

    Ok(ParsedSheet {
        pre: x[..a].to_string(),
        post: x[b..].to_string(),
        rows,
    })
}

fn write_sheet(s: &ParsedSheet) -> String {
    let mut out = String::with_capacity(s.pre.len() + s.post.len() + 256);
    out.push_str(&s.pre);
    out.push_str("<sheetData>");
    for row in s.rows.values() {
        if row.cells.is_empty() {
            out.push_str(&format!("<row{}/>", row.attrs));
        } else {
            out.push_str(&format!("<row{}>", row.attrs));
            for c in row.cells.values() {
                out.push_str(c);
            }
            out.push_str("</row>");
        }
    }
    out.push_str("</sheetData>");
    out.push_str(&s.post);
    out
}

fn style_of(c: Option<&str>) -> Option<String> {
    let s = c?;
    let gt = s.find('>')?;
    get_attr(&s[..gt], "s")
}

fn has_formula(c: Option<&str>) -> bool {
    c.is_some_and(|s| s.contains("<f ") || s.contains("<f>") || s.contains("<f/"))
}

fn is_error_cell(c: Option<&str>) -> bool {
    c.is_some_and(|s| {
        s.find('>')
            .and_then(|gt| get_attr(&s[..gt], "t"))
            .as_deref()
            == Some("e")
    })
}

fn is_err_str(s: &str) -> bool {
    matches!(
        s,
        "#N/A" | "#REF!" | "#VALUE!" | "#DIV/0!" | "#NAME?" | "#NUM!" | "#NULL!"
    )
}

fn format_num(n: f64) -> String {
    if n.fract() == 0.0 && n.abs() < 1e15 {
        format!("{}", n as i64)
    } else {
        format!("{n}")
    }
}

fn cell_xml(a1: &str, v: &Value, style: Option<&str>) -> String {
    let st = match style {
        Some(s) if !s.is_empty() => format!(" s=\"{s}\""),
        _ => String::new(),
    };
    match v {
        Value::Null => format!("<c r=\"{a1}\"{st}/>"),
        Value::String(s) if s.is_empty() => format!("<c r=\"{a1}\"{st}/>"),
        Value::Object(m) if m.contains_key("d") => {
            let d = m.get("d").and_then(Value::as_f64).unwrap_or(0.0);
            format!("<c r=\"{a1}\"{st}><v>{}</v></c>", serial_of(d))
        }
        Value::Object(m) if m.contains_key("f") => {
            let f = m
                .get("f")
                .and_then(Value::as_str)
                .unwrap_or("")
                .trim_start_matches('=');
            format!("<c r=\"{a1}\"{st}><f>{}</f></c>", xml_escape(f))
        }
        Value::Number(n) => {
            if let Some(f) = n.as_f64().filter(|x| x.is_finite()) {
                format!("<c r=\"{a1}\"{st}><v>{}</v></c>", format_num(f))
            } else {
                format!("<c r=\"{a1}\"{st}/>")
            }
        }
        Value::Bool(b) => format!(
            "<c r=\"{a1}\"{st} t=\"b\"><v>{}</v></c>",
            if *b { 1 } else { 0 }
        ),
        Value::String(s) => format!(
            "<c r=\"{a1}\"{st} t=\"inlineStr\"><is><t xml:space=\"preserve\">{}</t></is></c>",
            xml_escape(s)
        ),
        other => format!(
            "<c r=\"{a1}\"{st} t=\"inlineStr\"><is><t xml:space=\"preserve\">{}</t></is></c>",
            xml_escape(&other.to_string())
        ),
    }
}

fn put_cell(s: &mut ParsedSheet, a1: &str, v: &Value, force: bool) -> Result<bool, XlsxPatchError> {
    let Some((col, row)) = split_a1(a1) else {
        return Err(XlsxPatchError(format!("not a cell reference: {a1}")));
    };
    let r_entry = s.rows.entry(row).or_insert_with(|| ParsedRow {
        attrs: format!(" r=\"{row}\""),
        cells: BTreeMap::new(),
    });
    let old = r_entry.cells.get(&col).map(String::as_str);
    if has_formula(old) && !force && !is_error_cell(old) {
        return Ok(false);
    }
    let st = style_of(old);
    let cell = cell_xml(&format!("{}{row}", idx_to_col(col)), v, st.as_deref());
    r_entry.cells.insert(col, cell);
    Ok(true)
}

fn row_styles(row: Option<&ParsedRow>) -> BTreeMap<usize, String> {
    let mut out = BTreeMap::new();
    if let Some(r) = row {
        for (&c, x) in &r.cells {
            if let Some(st) = style_of(Some(x.as_str())) {
                out.insert(c, st);
            }
        }
    }
    out
}

fn put_row(s: &mut ParsedSheet, r: usize, values: &[Value], styles: &BTreeMap<usize, String>) {
    let mut cells = BTreeMap::new();
    for (i, v) in values.iter().enumerate() {
        let is_blank = matches!(v, Value::Null) || matches!(v, Value::String(st) if st.is_empty());
        if !is_blank {
            let col = i + 1;
            let a1 = format!("{}{r}", idx_to_col(col));
            cells.insert(col, cell_xml(&a1, v, styles.get(&col).map(String::as_str)));
        }
    }
    s.rows.insert(
        r,
        ParsedRow {
            attrs: format!(" r=\"{r}\""),
            cells,
        },
    );
}

fn move_row(row: ParsedRow, delta: isize) -> ParsedRow {
    let old_r = get_attr(&row.attrs, "r")
        .and_then(|s| s.parse::<isize>().ok())
        .unwrap_or(1);
    let new_r = (old_r + delta).max(1) as usize;
    let new_attrs = row
        .attrs
        .replacen(&format!("r=\"{old_r}\""), &format!("r=\"{new_r}\""), 1);
    let mut cells = BTreeMap::new();
    for (c, x) in row.cells {
        let old_ref = format!("r=\"{}{old_r}\"", idx_to_col(c));
        let new_ref = format!("r=\"{}{new_r}\"", idx_to_col(c));
        cells.insert(c, x.replacen(&old_ref, &new_ref, 1));
    }
    ParsedRow {
        attrs: new_attrs,
        cells,
    }
}

const AFTER_CF: [&str; 22] = [
    "<dataValidations",
    "<hyperlinks",
    "<printOptions",
    "<pageMargins",
    "<pageSetup",
    "<headerFooter",
    "<rowBreaks",
    "<colBreaks",
    "<customProperties",
    "<cellWatches",
    "<ignoredErrors",
    "<smartTags",
    "<drawing",
    "<legacyDrawing",
    "<legacyDrawingHF",
    "<picture",
    "<oleObjects",
    "<controls",
    "<webPublishItems",
    "<tableParts",
    "<extLst",
    "</worksheet>",
];

fn insert_before(x: &str, tags: &[&str], frag: &str) -> String {
    let at = tags
        .iter()
        .filter_map(|t| x.find(t))
        .min()
        .unwrap_or(x.len());
    format!("{}{}{}", &x[..at], frag, &x[at..])
}

/// Apply surgical patch operations (`set`, `formula`, `note`, `hide`, `rename`, `sheet`,
/// `rows`, `append`, `deleteName`, `validation`, `deleteCf`, etc.) to an `.xlsx`/`.xlsm` archive.
pub fn patch_xlsx(
    bytes: &[u8],
    ops: &[Value],
    default_sheet: Option<&str>,
) -> Result<XlsxPatchResult, XlsxPatchError> {
    if bytes.len() > MAX_UPLOAD_BYTES {
        return Err(XlsxPatchError(format!(
            "the workbook is larger than {} MB",
            MAX_UPLOAD_BYTES / 1_048_576
        )));
    }
    if bytes.len() < 2 || bytes[0] != 0x50 || bytes[1] != 0x4b {
        return Err(XlsxPatchError(
            "not an Excel workbook (.xlsx / .xlsm)".to_string(),
        ));
    }
    let mut pkg =
        safe_unzip(bytes, SafeUnzipOpts::default()).map_err(|e| XlsxPatchError(e.to_string()))?;
    if !pkg.contains_key("xl/workbook.xml") || !pkg.contains_key("xl/_rels/workbook.xml.rels") {
        return Err(XlsxPatchError(
            "not an Excel workbook (no xl/workbook.xml)".to_string(),
        ));
    }

    let mut text: BTreeMap<String, String> = BTreeMap::new();
    let mut sheets: BTreeMap<String, ParsedSheet> = BTreeMap::new();
    let mut report = XlsxPatchReport::default();

    let get_text =
        |p: &str, pkg: &BTreeMap<String, Vec<u8>>, text: &mut BTreeMap<String, String>| -> String {
            if let Some(s) = text.get(p) {
                return s.clone();
            }
            let s = pkg
                .get(p)
                .map(|b| String::from_utf8_lossy(b).into_owned())
                .unwrap_or_default();
            text.insert(p.to_string(), s.clone());
            s
        };

    let current_list = |pkg: &BTreeMap<String, Vec<u8>>, text: &mut BTreeMap<String, String>| {
        let mut mini = BTreeMap::new();
        mini.insert(
            "xl/workbook.xml".to_string(),
            get_text("xl/workbook.xml", pkg, text).into_bytes(),
        );
        mini.insert(
            "xl/_rels/workbook.xml.rels".to_string(),
            get_text("xl/_rels/workbook.xml.rels", pkg, text).into_bytes(),
        );
        list_sheets(&mini)
    };

    let path_of = |name: &str,
                   pkg: &BTreeMap<String, Vec<u8>>,
                   text: &mut BTreeMap<String, String>|
     -> Result<String, XlsxPatchError> {
        current_list(pkg, text)
            .into_iter()
            .find(|s| s.name == name)
            .map(|s| s.path)
            .ok_or_else(|| XlsxPatchError(format!("the book has no sheet '{name}'")))
    };

    let ensure_sheet = |name_opt: Option<&str>,
                        pkg: &BTreeMap<String, Vec<u8>>,
                        text: &mut BTreeMap<String, String>,
                        sheets: &mut BTreeMap<String, ParsedSheet>|
     -> Result<String, XlsxPatchError> {
        let n = name_opt
            .or(default_sheet)
            .ok_or_else(|| XlsxPatchError("an op names no sheet".to_string()))?;
        let p = path_of(n, pkg, text)?;
        if !sheets.contains_key(&p) {
            let xml_s = get_text(&p, pkg, text);
            sheets.insert(p.clone(), parse_sheet(&xml_s)?);
        }
        Ok(p)
    };

    let next_sheet_no =
        |pkg: &BTreeMap<String, Vec<u8>>, text: &BTreeMap<String, String>| -> usize {
            let mut max_n = 0usize;
            for k in pkg.keys().chain(text.keys()) {
                if let Some(rest) = k.strip_prefix("xl/worksheets/sheet")
                    && let Some(num) = rest.strip_suffix(".xml")
                    && let Ok(n) = num.parse::<usize>()
                {
                    max_n = max_n.max(n);
                }
            }
            max_n + 1
        };

    let create_sheet = |name: &str,
                        pkg: &BTreeMap<String, Vec<u8>>,
                        text: &mut BTreeMap<String, String>,
                        sheets: &mut BTreeMap<String, ParsedSheet>,
                        report: &mut XlsxPatchReport|
     -> Result<String, XlsxPatchError> {
        if name.len() > 31
            || name
                .chars()
                .any(|c| matches!(c, '[' | ']' | ':' | '*' | '?' | '/' | '\\'))
        {
            return Err(XlsxPatchError(format!(
                "'{name}' is not a valid sheet name"
            )));
        }
        let n = next_sheet_no(pkg, text);
        let part = format!("xl/worksheets/sheet{n}.xml");
        let empty_ws = format!(
            "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" xmlns:r=\"{NS}\"><sheetData/></worksheet>"
        );
        text.insert(part.clone(), empty_ws.clone());
        let ct = get_text("[Content_Types].xml", pkg, text);
        text.insert(
            "[Content_Types].xml".to_string(),
            ct.replacen(
                "</Types>",
                &format!("<Override PartName=\"/{part}\" ContentType=\"{SHEET_CT}\"/></Types>"),
                1,
            ),
        );
        let rels = get_text("xl/_rels/workbook.xml.rels", pkg, text);
        let max_rid = find_elements(&rels, "Relationship")
            .into_iter()
            .filter_map(|(_, _, a, _)| {
                get_attr(a, "Id")
                    .and_then(|id| id.strip_prefix("rId").and_then(|d| d.parse::<usize>().ok()))
            })
            .max()
            .unwrap_or(0);
        let rid = format!("rId{}", max_rid + 1);
        text.insert(
            "xl/_rels/workbook.xml.rels".to_string(),
            rels.replacen(
                "</Relationships>",
                &format!("<Relationship Id=\"{rid}\" Type=\"{NS}/worksheet\" Target=\"worksheets/sheet{n}.xml\"/></Relationships>"),
                1,
            ),
        );
        let wb = get_text("xl/workbook.xml", pkg, text);
        let max_sid = find_elements(&wb, "sheet")
            .into_iter()
            .filter_map(|(_, _, a, _)| get_attr(a, "sheetId").and_then(|d| d.parse::<usize>().ok()))
            .max()
            .unwrap_or(0);
        text.insert(
            "xl/workbook.xml".to_string(),
            wb.replacen(
                "</sheets>",
                &format!(
                    "<sheet name=\"{}\" sheetId=\"{}\" r:id=\"{rid}\"/></sheets>",
                    xml_escape(name),
                    max_sid + 1
                ),
                1,
            ),
        );
        report.sheets.push(name.to_string());
        sheets.insert(part.clone(), parse_sheet(&empty_ws)?);
        Ok(part)
    };

    for o in ops {
        let op = o.get("op").and_then(Value::as_str).unwrap_or("");
        match op {
            "set" => {
                let p = ensure_sheet(
                    o.get("sheet").and_then(Value::as_str),
                    &pkg,
                    &mut text,
                    &mut sheets,
                )?;
                let a1 = o.get("ref").and_then(Value::as_str).unwrap_or("");
                let v = o.get("v").unwrap_or(&Value::Null);
                let Some(sh) = sheets.get_mut(&p) else {
                    return Err(XlsxPatchError(format!("missing sheet {p}")));
                };
                if put_cell(sh, a1, v, false)? {
                    report.cells += 1;
                } else {
                    report.kept.push(a1.to_string());
                }
                if let Some(note) = o.get("note").and_then(Value::as_str)
                    && !note.is_empty()
                {
                    report.notes.push([a1.to_string(), note.to_string()]);
                }
            }
            "formula" => {
                let p = ensure_sheet(
                    o.get("sheet").and_then(Value::as_str),
                    &pkg,
                    &mut text,
                    &mut sheets,
                )?;
                let a1 = o.get("ref").and_then(Value::as_str).unwrap_or("");
                let f = o.get("f").and_then(Value::as_str).unwrap_or("");
                let Some(sh) = sheets.get_mut(&p) else {
                    return Err(XlsxPatchError(format!("missing sheet {p}")));
                };
                put_cell(sh, a1, &json!({ "f": f }), true)?;
                report.formulas += 1;
            }
            "note" => {
                let a1 = o.get("ref").and_then(Value::as_str).unwrap_or("");
                let note = o.get("note").and_then(Value::as_str).unwrap_or("");
                report.notes.push([a1.to_string(), note.to_string()]);
            }
            "hide" => {
                let sname = o.get("sheet").and_then(Value::as_str).unwrap_or("");
                ensure_sheet(Some(sname), &pkg, &mut text, &mut sheets)?;
                let wb = get_text("xl/workbook.xml", &pkg, &mut text);
                let target_attr = format!("name=\"{}\"", xml_escape(sname));
                let mut new_wb = String::with_capacity(wb.len() + 16);
                let mut last = 0;
                for (s, e, _, _) in find_elements(&wb, "sheet") {
                    new_wb.push_str(&wb[last..s]);
                    last = e;
                    let elem = &wb[s..e];
                    if elem.contains(&target_attr) {
                        let cleaned = strip_state_attr(elem);
                        if let Some(stripped) = cleaned.strip_suffix("/>") {
                            new_wb.push_str(stripped.trim_end());
                            new_wb.push_str(" state=\"hidden\"/>");
                        } else {
                            new_wb.push_str(&cleaned);
                        }
                    } else {
                        new_wb.push_str(elem);
                    }
                }
                new_wb.push_str(&wb[last..]);
                text.insert("xl/workbook.xml".to_string(), new_wb);
                report.hidden.push(sname.to_string());
            }
            "rename" => {
                let from = o.get("from").and_then(Value::as_str).unwrap_or("");
                let to = o.get("to").and_then(Value::as_str).unwrap_or("");
                if current_list(&pkg, &mut text).iter().any(|s| s.name == to) {
                    return Err(XlsxPatchError(format!("the book already holds '{to}'")));
                }
                ensure_sheet(Some(from), &pkg, &mut text, &mut sheets)?;
                let q_from = format!("{}!", xml_escape(&quote_sheet_name(from)));
                let q_to = format!("{}!", xml_escape(&quote_sheet_name(to)));
                let wb = get_text("xl/workbook.xml", &pkg, &mut text)
                    .replacen(
                        &format!("name=\"{}\"", xml_escape(from)),
                        &format!("name=\"{}\"", xml_escape(to)),
                        1,
                    )
                    .replace(&q_from, &q_to);
                text.insert("xl/workbook.xml".to_string(), wb);
                for sh in sheets.values_mut() {
                    for row in sh.rows.values_mut() {
                        for cell in row.cells.values_mut() {
                            if has_formula(Some(cell.as_str())) {
                                *cell = cell.replace(&q_from, &q_to);
                            }
                        }
                    }
                }
                for info in current_list(&pkg, &mut text) {
                    if !sheets.contains_key(&info.path) {
                        let x = get_text(&info.path, &pkg, &mut text);
                        if x.contains(&q_from) {
                            text.insert(info.path, x.replace(&q_from, &q_to));
                        }
                    }
                }
                report.renamed.push([from.to_string(), to.to_string()]);
            }
            "sheet" => {
                let name = o.get("name").and_then(Value::as_str).unwrap_or("");
                let p = if current_list(&pkg, &mut text).iter().any(|s| s.name == name) {
                    ensure_sheet(Some(name), &pkg, &mut text, &mut sheets)?
                } else {
                    create_sheet(name, &pkg, &mut text, &mut sheets, &mut report)?
                };
                let Some(sh) = sheets.get_mut(&p) else {
                    return Err(XlsxPatchError(format!("missing sheet {p}")));
                };
                let styles: BTreeMap<usize, BTreeMap<usize, String>> = sh
                    .rows
                    .iter()
                    .map(|(&r, row)| (r, row_styles(Some(row))))
                    .collect();
                sh.rows.clear();
                if let Some(vals) = o.get("values").and_then(Value::as_array) {
                    for (i, row_v) in vals.iter().enumerate() {
                        let empty = BTreeMap::new();
                        let st = styles.get(&(i + 1)).unwrap_or(&empty);
                        let slice = row_v.as_array().map(Vec::as_slice).unwrap_or(&[]);
                        put_row(sh, i + 1, slice, st);
                    }
                }
                report.cells += sh.rows.values().map(|r| r.cells.len()).sum::<usize>();
            }
            "rows" | "append" => {
                let sname = o.get("sheet").and_then(Value::as_str);
                let p = ensure_sheet(sname, &pkg, &mut text, &mut sheets)?;
                let new_rows = o
                    .get("rows")
                    .and_then(Value::as_array)
                    .cloned()
                    .unwrap_or_default();
                let Some(sh) = sheets.get_mut(&p) else {
                    return Err(XlsxPatchError(format!("missing sheet {p}")));
                };
                let last = sh.rows.keys().copied().max().unwrap_or(0);
                let mut from = if op == "rows" {
                    o.get("from").and_then(Value::as_u64).unwrap_or(1) as usize
                } else {
                    last + 1
                };
                if op == "append"
                    && let Some(before) = o.get("before").and_then(Value::as_str)
                {
                    let needle = format!(">{}<", xml_escape(before));
                    let found = sh.rows.iter().find_map(|(&r, row)| {
                        row.cells
                            .get(&1)
                            .is_some_and(|c| c.contains(&needle))
                            .then_some(r)
                    });
                    let Some(at_r) = found else {
                        return Err(XlsxPatchError(format!(
                            "no row reads '{before}' on {}",
                            sname.unwrap_or("")
                        )));
                    };
                    from = at_r;
                    let tail_keys: Vec<usize> = sh
                        .rows
                        .keys()
                        .copied()
                        .filter(|&r| r >= from)
                        .rev()
                        .collect();
                    let shift = new_rows.len() as isize;
                    for r in tail_keys {
                        if let Some(row) = sh.rows.remove(&r) {
                            sh.rows.insert(r + new_rows.len(), move_row(row, shift));
                        }
                    }
                }
                let proto = row_styles(
                    sh.rows
                        .get(&from)
                        .or_else(|| from.checked_sub(1).and_then(|pr| sh.rows.get(&pr))),
                );
                if op == "rows" {
                    let to = o
                        .get("to")
                        .and_then(Value::as_u64)
                        .map(|n| n as usize)
                        .unwrap_or(last);
                    let span = to.saturating_sub(from) + 1;
                    let k = new_rows.len() as isize - span as isize;
                    let del_keys: Vec<usize> = sh
                        .rows
                        .keys()
                        .copied()
                        .filter(|&r| r >= from && r <= to)
                        .collect();
                    for r in del_keys {
                        sh.rows.remove(&r);
                    }
                    let mut tail: Vec<usize> =
                        sh.rows.keys().copied().filter(|&r| r > to).collect();
                    if k > 0 {
                        tail.reverse();
                    }
                    for r in tail {
                        if let Some(row) = sh.rows.remove(&r) {
                            let nr = (r as isize + k).max(1) as usize;
                            sh.rows.insert(nr, move_row(row, k));
                        }
                    }
                }
                for (i, rv) in new_rows.iter().enumerate() {
                    let slice = rv.as_array().map(Vec::as_slice).unwrap_or(&[]);
                    put_row(sh, from + i, slice, &proto);
                }
                report.rows += new_rows.len();
            }
            "deleteName" => {
                let name = o.get("name").and_then(Value::as_str).unwrap_or("");
                let wb = get_text("xl/workbook.xml", &pkg, &mut text);
                let target_attr = format!("name=\"{}\"", xml_escape(name));
                let mut next = String::with_capacity(wb.len());
                let mut last = 0;
                let mut removed = false;
                for (s, e, _, _) in find_elements(&wb, "definedName") {
                    if !removed && wb[s..e].contains(&target_attr) {
                        next.push_str(&wb[last..s]);
                        last = e;
                        removed = true;
                    }
                }
                next.push_str(&wb[last..]);
                if removed {
                    let cleaned = next.replace("<definedNames></definedNames>", "");
                    text.insert("xl/workbook.xml".to_string(), cleaned);
                    report.names += 1;
                }
            }
            "validation" => {
                let p = ensure_sheet(
                    o.get("sheet").and_then(Value::as_str),
                    &pkg,
                    &mut text,
                    &mut sheets,
                )?;
                let range = o.get("range").and_then(Value::as_str).unwrap_or("");
                let list_f = o
                    .get("list")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .trim_start_matches('=');
                let dv = format!(
                    "<dataValidation type=\"list\" allowBlank=\"1\" showErrorMessage=\"1\" sqref=\"{}\"><formula1>{}</formula1></dataValidation>",
                    xml_escape(range),
                    xml_escape(list_f)
                );
                let Some(sh) = sheets.get_mut(&p) else {
                    return Err(XlsxPatchError(format!("missing sheet {p}")));
                };
                let sq_attr = format!("sqref=\"{}\"", xml_escape(range));
                let mut cleaned = String::with_capacity(sh.post.len());
                let mut last = 0;
                for (s, e, _, _) in find_elements(&sh.post, "dataValidation") {
                    if sh.post[s..e].contains(&sq_attr) {
                        cleaned.push_str(&sh.post[last..s]);
                        last = e;
                    }
                }
                cleaned.push_str(&sh.post[last..]);
                sh.post = if let Some(idx) = cleaned.find("<dataValidations") {
                    if let Some(gt) = cleaned[idx..].find('>') {
                        let pos = idx + gt + 1;
                        format!("{}{dv}{}", &cleaned[..pos], &cleaned[pos..])
                    } else {
                        cleaned
                    }
                } else {
                    insert_before(
                        &cleaned,
                        &AFTER_CF[1..],
                        &format!("<dataValidations>{dv}</dataValidations>"),
                    )
                };
                // Update count attribute on <dataValidations>
                if let Some((s, e, _, body)) = find_elements(&sh.post, "dataValidations")
                    .into_iter()
                    .next()
                {
                    let b = body.unwrap_or("");
                    let cnt = find_elements(b, "dataValidation").len();
                    let rep = format!("<dataValidations count=\"{cnt}\">{b}</dataValidations>");
                    sh.post.replace_range(s..e, &rep);
                }
                report.validations += 1;
            }
            "deleteCf" => {
                let p = ensure_sheet(
                    o.get("sheet").and_then(Value::as_str),
                    &pkg,
                    &mut text,
                    &mut sheets,
                )?;
                let range = o.get("range").and_then(Value::as_str).unwrap_or("");
                let want = xml_escape(
                    o.get("formula")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .trim_start_matches('='),
                );
                let Some(sh) = sheets.get_mut(&p) else {
                    return Err(XlsxPatchError(format!("missing sheet {p}")));
                };
                let sq_attr = format!("sqref=\"{}\"", xml_escape(range));
                let mut next = String::with_capacity(sh.post.len());
                let mut last = 0;
                let mut changed = false;
                for (s, e, attrs, body) in find_elements(&sh.post, "conditionalFormatting") {
                    next.push_str(&sh.post[last..s]);
                    last = e;
                    if attrs.contains(&sq_attr) {
                        let b = body.unwrap_or("");
                        let mut kept_rules = String::new();
                        let mut r_last = 0;
                        for (rs, re, _, rb) in find_elements(b, "cfRule") {
                            let drop_rule = find_elements(rb.unwrap_or(""), "formula")
                                .into_iter()
                                .any(|(_, _, _, fb)| fb == Some(want.as_str()));
                            if drop_rule {
                                kept_rules.push_str(&b[r_last..rs]);
                                r_last = re;
                                changed = true;
                            }
                        }
                        kept_rules.push_str(&b[r_last..]);
                        if kept_rules.contains("<cfRule") {
                            next.push_str(&format!(
                                "<conditionalFormatting{attrs}>{kept_rules}</conditionalFormatting>"
                            ));
                        }
                    } else {
                        next.push_str(&sh.post[s..e]);
                    }
                }
                next.push_str(&sh.post[last..]);
                if changed {
                    sh.post = next;
                    report.cf += 1;
                }
            }
            _ => return Err(XlsxPatchError(format!("unknown write: {op}"))),
        }
    }

    if !report.notes.is_empty() {
        let name = "Solvarium notes";
        let p = if current_list(&pkg, &mut text).iter().any(|s| s.name == name) {
            ensure_sheet(Some(name), &pkg, &mut text, &mut sheets)?
        } else {
            create_sheet(name, &pkg, &mut text, &mut sheets, &mut report)?
        };
        if let Some(sh) = sheets.get_mut(&p) {
            sh.rows.clear();
            let empty = BTreeMap::new();
            put_row(sh, 1, &[json!("Cell"), json!("Note")], &empty);
            for (i, [r, n]) in report.notes.iter().enumerate() {
                put_row(sh, i + 2, &[json!(r), json!(n)], &empty);
            }
        }
    }

    for (p, s) in &sheets {
        text.insert(p.clone(), write_sheet(s));
    }

    if pkg.remove("xl/calcChain.xml").is_some() {
        let ct = get_text("[Content_Types].xml", &pkg, &mut text);
        text.insert(
            "[Content_Types].xml".to_string(),
            remove_tag_containing(&ct, "Override", "PartName=\"/xl/calcChain.xml\""),
        );
        let rels = get_text("xl/_rels/workbook.xml.rels", &pkg, &mut text);
        text.insert(
            "xl/_rels/workbook.xml.rels".to_string(),
            remove_tag_containing(&rels, "Relationship", "calcChain"),
        );
    }

    let wb = get_text("xl/workbook.xml", &pkg, &mut text);
    let new_wb = if let Some((s, e, attrs, _)) = find_elements(&wb, "calcPr").into_iter().next() {
        let clean = strip_full_calc(attrs);
        let self_close = wb[s..e].ends_with("/>");
        let rep = format!(
            "<calcPr{} fullCalcOnLoad=\"1\"{}>",
            clean.trim_end(),
            if self_close { "/" } else { "" }
        );
        format!("{}{rep}{}", &wb[..s], &wb[e..])
    } else {
        insert_before(
            &wb,
            &[
                "<oleSize",
                "<customWorkbookViews",
                "<pivotCaches",
                "<smartTagPr",
                "<smartTagTypes",
                "<webPublishing",
                "<fileRecoveryPr",
                "<webPublishObjects",
                "<extLst",
                "</workbook>",
            ],
            "<calcPr fullCalcOnLoad=\"1\"/>",
        )
    };
    text.insert("xl/workbook.xml".to_string(), new_wb);

    let mut out_entries: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    for (p, raw) in pkg {
        if let Some(t) = text.get(&p) {
            out_entries.insert(p, t.as_bytes().to_vec());
        } else {
            out_entries.insert(p, raw);
        }
    }
    for (p, t) in text {
        if !out_entries.contains_key(&p) && !t.is_empty() {
            out_entries.insert(p, t.into_bytes());
        }
    }
    let refs: Vec<(&str, &[u8])> = out_entries
        .iter()
        .map(|(k, v)| (k.as_str(), v.as_slice()))
        .collect();
    Ok(XlsxPatchResult {
        bytes: zip_write(&refs, 6),
        report,
    })
}

fn strip_state_attr(elem: &str) -> String {
    if let Some(idx) = elem.find("state=\"") {
        let mut s = idx;
        while s > 0 && elem.as_bytes()[s - 1].is_ascii_whitespace() {
            s -= 1;
        }
        let vs = idx + 7;
        if let Some(end) = elem[vs..].find('"') {
            let mut out = elem.to_string();
            out.replace_range(s..vs + end + 1, "");
            return out;
        }
    }
    elem.to_string()
}

fn strip_full_calc(attrs: &str) -> String {
    if let Some(idx) = attrs.find("fullCalcOnLoad=\"") {
        let mut s = idx;
        while s > 0 && attrs.as_bytes()[s - 1].is_ascii_whitespace() {
            s -= 1;
        }
        let vs = idx + 16;
        if let Some(end) = attrs[vs..].find('"') {
            let mut out = attrs.to_string();
            out.replace_range(s..vs + end + 1, "");
            return out;
        }
    }
    attrs.to_string()
}

fn remove_tag_containing(xml: &str, tag: &str, needle: &str) -> String {
    let mut out = String::with_capacity(xml.len());
    let mut last = 0;
    for (s, e, _, _) in find_elements(xml, tag) {
        if xml[s..e].contains(needle) {
            out.push_str(&xml[last..s]);
            last = e;
        }
    }
    out.push_str(&xml[last..]);
    out
}

/// Serialize a `readDsvBook`-shaped JSON book model to `.xlsx` bytes (`bookToXlsx`).
pub fn book_to_xlsx(book: &Value) -> Vec<u8> {
    const DATE_MIN: f64 = 20_000_000.0;
    let sheets_arr = book
        .get("sheets")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let mut files: BTreeMap<String, String> = BTreeMap::new();
    let mut ct = Vec::new();
    let mut wb_rels = Vec::new();

    for (i, sh) in sheets_arr.iter().enumerate() {
        let mut parsed = ParsedSheet {
            pre: format!(
                "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" xmlns:r=\"{NS}\">"
            ),
            post: String::new(),
            rows: BTreeMap::new(),
        };
        if let Some(rows_arr) = sh.get("rows").and_then(Value::as_array) {
            for (r, row_v) in rows_arr.iter().enumerate() {
                let Some(row_cells) = row_v.as_array() else {
                    continue;
                };
                let mut cells = BTreeMap::new();
                for (c, v) in row_cells.iter().enumerate() {
                    if v.is_null() {
                        continue;
                    }
                    let a1 = format!("{}{}", idx_to_col(c + 1), r + 1);
                    let cell_s = if let Some(obj) = v.as_object() {
                        let fv = obj
                            .get("f")
                            .and_then(Value::as_str)
                            .unwrap_or("")
                            .trim_start_matches('=');
                        let inner_v = obj.get("v").unwrap_or(&Value::Null);
                        let is_num_date = inner_v.as_f64().is_some_and(|n| n >= DATE_MIN);
                        let attr = if is_num_date {
                            " s=\"1\""
                        } else if inner_v.as_str().is_some_and(is_err_str) {
                            " t=\"e\""
                        } else if inner_v.is_string() {
                            " t=\"str\""
                        } else {
                            ""
                        };
                        let v_tag = if inner_v.is_null() {
                            String::new()
                        } else if let Some(d_min) = inner_v.as_f64().filter(|&n| n >= DATE_MIN) {
                            format!("<v>{}</v>", serial_of(d_min))
                        } else if let Some(s) = inner_v.as_str() {
                            format!("<v>{}</v>", xml_escape(s))
                        } else if let Some(n) = inner_v.as_f64() {
                            format!("<v>{}</v>", format_num(n))
                        } else {
                            format!("<v>{}</v>", xml_escape(&inner_v.to_string()))
                        };
                        format!("<c r=\"{a1}\"{attr}><f>{}</f>{v_tag}</c>", xml_escape(fv))
                    } else if let Some(n) = v.as_f64().filter(|&x| x >= DATE_MIN) {
                        format!("<c r=\"{a1}\" s=\"1\"><v>{}</v></c>", serial_of(n))
                    } else {
                        cell_xml(&a1, v, None)
                    };
                    cells.insert(c + 1, cell_s);
                }
                if !cells.is_empty() {
                    parsed.rows.insert(
                        r + 1,
                        ParsedRow {
                            attrs: format!(" r=\"{}\"", r + 1),
                            cells,
                        },
                    );
                }
            }
        }
        let cf_xml: String = sh
            .get("cf")
            .and_then(Value::as_array)
            .map(|arr| {
                arr.iter()
                    .enumerate()
                    .map(|(k, c)| {
                        format!(
                            "<conditionalFormatting sqref=\"{}\"><cfRule type=\"expression\" priority=\"{}\"><formula>{}</formula></cfRule></conditionalFormatting>",
                            xml_escape(c.get("range").and_then(Value::as_str).unwrap_or("")),
                            k + 1,
                            xml_escape(
                                c.get("formula")
                                    .and_then(Value::as_str)
                                    .unwrap_or("")
                                    .trim_start_matches('=')
                            )
                        )
                    })
                    .collect()
            })
            .unwrap_or_default();
        let dv_arr = sh
            .get("validations")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        let dv_xml = if dv_arr.is_empty() {
            String::new()
        } else {
            let inner: String = dv_arr
                .iter()
                .map(|v| {
                    format!(
                        "<dataValidation type=\"list\" allowBlank=\"1\" sqref=\"{}\"><formula1>{}</formula1></dataValidation>",
                        xml_escape(v.get("range").and_then(Value::as_str).unwrap_or("")),
                        xml_escape(
                            v.get("list")
                                .and_then(Value::as_str)
                                .unwrap_or("")
                                .trim_start_matches('=')
                        )
                    )
                })
                .collect();
            format!(
                "<dataValidations count=\"{}\">{inner}</dataValidations>",
                dv_arr.len()
            )
        };
        parsed.post = format!("{cf_xml}{dv_xml}</worksheet>");
        files.insert(
            format!("xl/worksheets/sheet{}.xml", i + 1),
            write_sheet(&parsed),
        );
        ct.push(format!(
            "<Override PartName=\"/xl/worksheets/sheet{}.xml\" ContentType=\"{SHEET_CT}\"/>",
            i + 1
        ));
        wb_rels.push(format!(
            "<Relationship Id=\"rId{}\" Type=\"{NS}/worksheet\" Target=\"worksheets/sheet{}.xml\"/>",
            i + 1,
            i + 1
        ));
    }

    let n = sheets_arr.len();
    let mut link_refs = Vec::new();
    if let Some(links) = book.get("links").and_then(Value::as_array) {
        for (k, l) in links.iter().enumerate() {
            files.insert(
                format!("xl/externalLinks/externalLink{}.xml", k + 1),
                format!("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><externalLink xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" xmlns:r=\"{NS}\"><externalBook r:id=\"rId1\"/></externalLink>"),
            );
            files.insert(
                format!("xl/externalLinks/_rels/externalLink{}.xml.rels", k + 1),
                format!(
                    "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"{NS}/externalLinkPath\" Target=\"{}\" TargetMode=\"External\"/></Relationships>",
                    xml_escape(l.get("target").and_then(Value::as_str).unwrap_or(""))
                ),
            );
            ct.push(format!(
                "<Override PartName=\"/xl/externalLinks/externalLink{}.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.externalLink+xml\"/>",
                k + 1
            ));
            wb_rels.push(format!(
                "<Relationship Id=\"rId{}\" Type=\"{NS}/externalLink\" Target=\"externalLinks/externalLink{}.xml\"/>",
                n + 2 + k,
                k + 1
            ));
            link_refs.push(format!("<externalReference r:id=\"rId{}\"/>", n + 2 + k));
        }
    }

    files.insert(
        "[Content_Types].xml".to_string(),
        format!(
            "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/><Override PartName=\"/xl/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml\"/>{}</Types>",
            ct.join("")
        ),
    );
    files.insert(
        "_rels/.rels".to_string(),
        format!("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"{NS}/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>"),
    );
    files.insert(
        "xl/_rels/workbook.xml.rels".to_string(),
        format!(
            "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">{}<Relationship Id=\"rId{}\" Type=\"{NS}/styles\" Target=\"styles.xml\"/></Relationships>",
            wb_rels.join(""),
            n + 1
        ),
    );
    files.insert(
        "xl/styles.xml".to_string(),
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><styleSheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><fonts count=\"1\"><font><sz val=\"11\"/><name val=\"Calibri\"/></font></fonts><fills count=\"2\"><fill><patternFill patternType=\"none\"/></fill><fill><patternFill patternType=\"gray125\"/></fill></fills><borders count=\"1\"><border/></borders><cellStyleXfs count=\"1\"><xf/></cellStyleXfs><cellXfs count=\"2\"><xf/><xf numFmtId=\"22\" applyNumberFormat=\"1\"/></cellXfs></styleSheet>".to_string(),
    );

    let names_xml: String = book
        .get("names")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .map(|d| {
                    format!(
                        "<definedName name=\"{}\">{}</definedName>",
                        xml_escape(d.get("name").and_then(Value::as_str).unwrap_or("")),
                        xml_escape(
                            d.get("ref")
                                .and_then(Value::as_str)
                                .unwrap_or("")
                                .trim_start_matches('=')
                        )
                    )
                })
                .collect()
        })
        .unwrap_or_default();

    let sheets_xml: String = sheets_arr
        .iter()
        .enumerate()
        .map(|(i, s)| {
            let hidden = if s.get("hidden").and_then(Value::as_bool).unwrap_or(false) {
                " state=\"hidden\""
            } else {
                ""
            };
            format!(
                "<sheet name=\"{}\" sheetId=\"{}\"{hidden} r:id=\"rId{}\"/>",
                xml_escape(s.get("name").and_then(Value::as_str).unwrap_or("")),
                i + 1,
                i + 1
            )
        })
        .collect();
    let ext_refs = if link_refs.is_empty() {
        String::new()
    } else {
        format!(
            "<externalReferences>{}</externalReferences>",
            link_refs.join("")
        )
    };
    let def_names = if names_xml.is_empty() {
        String::new()
    } else {
        format!("<definedNames>{names_xml}</definedNames>")
    };
    files.insert(
        "xl/workbook.xml".to_string(),
        format!(
            "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><workbook xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" xmlns:r=\"{NS}\"><sheets>{sheets_xml}</sheets>{ext_refs}{def_names}</workbook>"
        ),
    );

    let refs: Vec<(&str, &[u8])> = files
        .iter()
        .map(|(k, v)| (k.as_str(), v.as_bytes()))
        .collect();
    zip_write(&refs, 6)
}

/// Build the `rows` patch op for `dsvLog.fixDays` (`logRowsOp`).
pub fn log_rows_op(
    book: &Value,
    read: &Value,
    fixed: &[Value],
    end: f64,
) -> Result<Value, XlsxPatchError> {
    let sheet_name = read
        .get("log")
        .and_then(|l| l.get("sheet"))
        .and_then(Value::as_str)
        .ok_or_else(|| XlsxPatchError("missing read.log.sheet".to_string()))?;
    let header_row = read
        .get("log")
        .and_then(|l| l.get("headerRow"))
        .and_then(Value::as_u64)
        .ok_or_else(|| XlsxPatchError("missing read.log.headerRow".to_string()))?
        as usize;
    let sh = book
        .get("sheets")
        .and_then(Value::as_array)
        .and_then(|arr| {
            arr.iter()
                .find(|s| s.get("name").and_then(Value::as_str) == Some(sheet_name))
        })
        .ok_or_else(|| XlsxPatchError(format!("missing sheet {sheet_name}")))?;
    let sh_rows = sh
        .get("rows")
        .and_then(Value::as_array)
        .ok_or_else(|| XlsxPatchError("sheet has no rows".to_string()))?;
    let cell_txt = |x: &Value| -> String {
        let inner = if let Some(obj) = x.as_object() {
            obj.get("v").unwrap_or(&Value::Null)
        } else {
            x
        };
        match inner {
            Value::String(s) => s.trim().to_string(),
            Value::Number(n) => n.to_string(),
            Value::Bool(b) => b.to_string(),
            _ => String::new(),
        }
    };
    let head: Vec<String> = sh_rows
        .get(header_row)
        .and_then(Value::as_array)
        .map(|arr| arr.iter().map(cell_txt).collect())
        .unwrap_or_default();
    let col_idx = |n: &str| -> Option<usize> { head.iter().position(|h| h == n) };
    let last_idx = sh_rows
        .iter()
        .position(|r| {
            r.as_array()
                .is_some_and(|arr| arr.iter().any(|x| cell_txt(x) == "Last Row"))
        })
        .unwrap_or(sh_rows.len());
    let first = header_row + 2;
    let col_letter =
        |n: &str| -> String { col_idx(n).map(|i| idx_to_col(i + 1)).unwrap_or_default() };

    let mut rows: Vec<Value> = Vec::with_capacity(fixed.len() + 1);
    for (i, r) in fixed.iter().enumerate() {
        let row_no = first + i;
        let start = r.get("start").and_then(Value::as_f64).unwrap_or(0.0);
        let end_ref = r.get("endRef").and_then(Value::as_i64).unwrap_or(1);
        let mut out_row = Vec::with_capacity(head.len());
        for h in &head {
            let val = match h.as_str() {
                "Date" => json!({ "d": (start / 1440.0).floor() * 1440.0 }),
                "Start" => json!({ "d": start }),
                "End" => {
                    json!({ "f": format!("={}{}", col_letter("Start"), (row_no as i64 + end_ref)) })
                }
                "Dur h" if col_idx("End").is_some() => json!({
                    "f": format!("=({}{}-{}{})*24", col_letter("End"), row_no, col_letter("Start"), row_no)
                }),
                "Activity type" => r.get("type").cloned().unwrap_or(Value::Null),
                "Work description" => r.get("desc").cloned().unwrap_or(Value::Null),
                "Sealine" => r.get("sealine").cloned().unwrap_or(Value::Null),
                "Platform" => r.get("platform").cloned().unwrap_or(Value::Null),
                "Spool No." => r.get("spool").cloned().unwrap_or(Value::Null),
                "Note" => r.get("note").cloned().unwrap_or(Value::Null),
                _ => Value::Null,
            };
            out_row.push(val);
        }
        rows.push(Value::Array(out_row));
    }

    let date_c = col_idx("Date").unwrap_or(0);
    let start_c = col_idx("Start").unwrap_or(1);
    let mut sentinel = vec![Value::Null; date_c.max(start_c) + 1];
    sentinel[date_c] = json!("Last Row");
    sentinel[start_c] = json!({ "d": end });
    rows.push(Value::Array(sentinel));

    Ok(json!({
        "op": "rows",
        "sheet": sheet_name,
        "from": first,
        "to": last_idx + 1,
        "rows": rows,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::xlsx_dsv_book::read_dsv_book;

    #[test]
    fn book_to_xlsx_and_patch_roundtrip() {
        let book = json!({
            "sheets": [
                {
                    "name": "Log",
                    "hidden": false,
                    "rows": [
                        ["Date", "Start", "End", "Note"],
                        [29_500_000, 29_500_060, { "f": "=B2+0.5", "v": 29_500_780 }, "Initial"]
                    ]
                }
            ],
            "names": [{ "name": "OLD_NAME", "ref": "Log!$A$1" }]
        });
        let bytes = book_to_xlsx(&book);
        let patched = patch_xlsx(
            &bytes,
            &[
                json!({ "op": "set", "sheet": "Log", "ref": "D2", "v": "Updated", "note": "Check" }),
                json!({ "op": "set", "sheet": "Log", "ref": "C2", "v": 999 }),
                json!({ "op": "deleteName", "name": "OLD_NAME" }),
            ],
            None,
        )
        .expect("patch_xlsx");
        assert_eq!(patched.report.cells, 1);
        assert_eq!(patched.report.kept, vec!["C2"]);
        assert_eq!(patched.report.names, 1);
        assert_eq!(patched.report.notes.len(), 1);
        let reread = read_dsv_book(&patched.bytes).expect("read_dsv_book");
        assert_eq!(reread.sheets.len(), 2);
        assert_eq!(reread.sheets[0].rows[1][3], json!("Updated"));
        assert!(patch_xlsx(b"bad", &[], None).is_err());
    }
}
