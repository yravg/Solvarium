//! Pre-formatted Excel import templates (`schedule`, `eot`, `benchmarks`, `estimates`)
//! and their round-trip readers/validators (`app/src/io/importTemplates.ts`).

use std::collections::{HashMap, HashSet};
use std::fmt;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use solvarium_core::safe_zip::{SafeUnzipOpts, safe_unzip, zip_write};

use crate::xlsx_gantt::{
    SimpleXlsxSheet, idx_to_col, iso_to_serial, list_sheets, parse_shared_strings, parse_sheet,
    parse_text_date, serial_to_iso, write_simple_xlsx, xml_escape,
};

/// Canonical EoT register header row matching `EOT_HEAD` in `importTemplates.ts`.
pub const EOT_HEAD: &[&str] = &[
    "Milestone ID",
    "Milestone",
    "Activity ID",
    "Contract date",
    "Event",
    "EoT claimed (wd)",
    "EoT awarded (wd)",
    "Notice ref",
    "Notice served (days after event)",
    "Notice limit (days)",
    "Status",
];

pub const SECTORS: &[&str] = &["Commercial", "Industrial", "Civils"];
pub const CONTRACTORS: &[&str] = &["Main contractor", "D&B", "Specialist"];

/// Benchmark metric descriptor matching `BENCH` in `analysis/quality/benchmark.ts`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BenchMetricSpec {
    pub key: &'static str,
    pub name: &'static str,
    pub unit: &'static str,
}

pub const BENCH_METRICS: &[BenchMetricSpec] = &[
    BenchMetricSpec {
        key: "logic",
        name: "Missing logic",
        unit: "pct",
    },
    BenchMetricSpec {
        key: "hard",
        name: "Hard constraints",
        unit: "pct",
    },
    BenchMetricSpec {
        key: "neg",
        name: "Negative float",
        unit: "pct",
    },
    BenchMetricSpec {
        key: "float",
        name: "High float",
        unit: "pct",
    },
    BenchMetricSpec {
        key: "lags",
        name: "Lags",
        unit: "pct",
    },
    BenchMetricSpec {
        key: "nonfs",
        name: "Non-FS links",
        unit: "pct",
    },
    BenchMetricSpec {
        key: "dur",
        name: "High duration",
        unit: "pct",
    },
    BenchMetricSpec {
        key: "density",
        name: "Logic density",
        unit: "ratio",
    },
    BenchMetricSpec {
        key: "score",
        name: "Overall score",
        unit: "score",
    },
];

const STYLES_XML: &str = concat!(
    r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">"#,
    r#"<numFmts count="1"><numFmt numFmtId="164" formatCode="dd\-mmm\-yy"/></numFmts>"#,
    r#"<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF3E4B41"/><name val="Calibri"/></font></fonts>"#,
    r#"<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1E3A31"/><bgColor indexed="64"/></patternFill></fill></fills>"#,
    r#"<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD8CDB8"/></left><right style="thin"><color rgb="FFD8CDB8"/></right><top style="thin"><color rgb="FFD8CDB8"/></top><bottom style="thin"><color rgb="FFD8CDB8"/></bottom><diagonal/></border></borders>"#,
    r#"<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>"#,
    r#"<cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>"#,
    r#"<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>"#,
    r#"<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>"#,
    r#"<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>"#,
    r#"<xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>"#,
    r#"<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>"#,
);

/// Typed error for template workbook operations.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ImportTemplateError {
    NotXlsx(String),
    UnknownTemplate(String),
}

impl fmt::Display for ImportTemplateError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NotXlsx(m) => write!(f, "{m}"),
            Self::UnknownTemplate(id) => write!(f, "unknown import template: {id}"),
        }
    }
}

impl std::error::Error for ImportTemplateError {}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SheetGrid {
    pub name: String,
    pub grid: Vec<Vec<Value>>,
}

/// Read every worksheet of an `.xlsx` buffer into dense 2D JSON grids (`grids(input)`).
pub fn grids(bytes: &[u8]) -> Result<Vec<SheetGrid>, ImportTemplateError> {
    let pkg = safe_unzip(bytes, SafeUnzipOpts::default())
        .map_err(|e| ImportTemplateError::NotXlsx(e.to_string()))?;
    if !pkg.contains_key("xl/workbook.xml") {
        return Err(ImportTemplateError::NotXlsx(
            "not an .xlsx workbook".to_string(),
        ));
    }
    let sst = pkg
        .get("xl/sharedStrings.xml")
        .map(|b| parse_shared_strings(&String::from_utf8_lossy(b)))
        .unwrap_or_default();
    let sheets = list_sheets(&pkg).map_err(|e| ImportTemplateError::NotXlsx(e.to_string()))?;
    let mut out = Vec::new();
    for s in sheets {
        let Some(ref path) = s.path else { continue };
        let Some(xml_bytes) = pkg.get(path) else {
            continue;
        };
        let parsed = parse_sheet(&String::from_utf8_lossy(xml_bytes), &sst);
        let max_row = parsed.rows.keys().copied().max().unwrap_or(0);
        let mut grid: Vec<Vec<Value>> = vec![Vec::new(); max_row];
        for (r, cells) in parsed.rows {
            let max_col = cells.keys().copied().max().unwrap_or(0);
            let mut row = vec![json!(""); max_col];
            for (c, cell) in cells {
                row[c - 1] = if cell.v.is_null() { json!("") } else { cell.v };
            }
            grid[r - 1] = row;
        }
        out.push(SheetGrid { name: s.name, grid });
    }
    Ok(out)
}

fn norm_col(h: &Value) -> String {
    let s = match h {
        Value::String(s) => s.as_str(),
        Value::Null => "",
        _ => "",
    };
    let mut out = String::new();
    let mut prev_space = true;
    for ch in s.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
            prev_space = false;
        } else if !prev_space {
            out.push(' ');
            prev_space = true;
        }
    }
    out.trim().to_string()
}

fn norm_str(s: &str) -> String {
    norm_col(&Value::String(s.to_string()))
}

struct FoundTable<'a> {
    head: usize,
    header: &'a [Value],
    col: HashMap<String, usize>,
    rows: &'a [Vec<Value>],
}

fn find_table<'a>(sheets: &'a [SheetGrid], wanted: &[&str]) -> Option<FoundTable<'a>> {
    for sh in sheets {
        let limit = sh.grid.len().min(30);
        for i in 0..limit {
            let header = &sh.grid[i];
            let h_norm: Vec<String> = header.iter().map(norm_col).collect();
            let mut col = HashMap::new();
            let mut all_found = true;
            for &w in wanted {
                let nw = norm_str(w);
                if let Some(pos) = h_norm.iter().position(|x| x == &nw) {
                    col.insert(w.to_string(), pos);
                } else {
                    all_found = false;
                    break;
                }
            }
            if all_found {
                return Some(FoundTable {
                    head: i,
                    header,
                    col,
                    rows: &sh.grid[i + 1..],
                });
            }
        }
    }
    None
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum ParsedIso {
    Empty,
    Valid(String),
    Invalid,
}

fn iso_of(v: &Value) -> ParsedIso {
    match v {
        Value::Null => ParsedIso::Empty,
        Value::String(s) => {
            let t = s.trim();
            if t.is_empty() {
                return ParsedIso::Empty;
            }
            if t.len() == 10
                && t.as_bytes()[4] == b'-'
                && t.as_bytes()[7] == b'-'
                && t[0..4].bytes().all(|b| b.is_ascii_digit())
                && t[5..7].bytes().all(|b| b.is_ascii_digit())
                && t[8..10].bytes().all(|b| b.is_ascii_digit())
            {
                return ParsedIso::Valid(t.to_string());
            }
            match parse_text_date(t) {
                Some(ser) => ParsedIso::Valid(serial_to_iso(ser as f64)),
                None => ParsedIso::Invalid,
            }
        }
        Value::Number(n) => {
            if let Some(f) = n.as_f64()
                && f.is_finite()
                && f > 20_000.0
            {
                ParsedIso::Valid(serial_to_iso(f))
            } else {
                ParsedIso::Invalid
            }
        }
        _ => ParsedIso::Invalid,
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum ParsedNum {
    Empty,
    Valid(f64),
    Invalid,
}

fn num_of(v: &Value) -> ParsedNum {
    match v {
        Value::Null => ParsedNum::Empty,
        Value::Number(n) => n
            .as_f64()
            .filter(|x| x.is_finite())
            .map_or(ParsedNum::Invalid, ParsedNum::Valid),
        Value::String(s) => {
            let t = s.trim();
            if t.is_empty() {
                ParsedNum::Empty
            } else {
                t.parse::<f64>()
                    .ok()
                    .filter(|x| x.is_finite())
                    .map_or(ParsedNum::Invalid, ParsedNum::Valid)
            }
        }
        _ => ParsedNum::Invalid,
    }
}

fn cell_str(v: &Value) -> String {
    match v {
        Value::Null => String::new(),
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        Value::Bool(b) => b.to_string(),
        other => other.to_string(),
    }
}

struct SheetStyleSpec {
    widths: Vec<u32>,
    date_cols: Vec<usize>,
    percent_cols: Vec<usize>,
}

fn finish_template(bytes: &[u8], specs: &[SheetStyleSpec], readme: &[&str]) -> Vec<u8> {
    let Ok(mut files) = safe_unzip(bytes, SafeUnzipOpts::default()) else {
        return bytes.to_vec();
    };
    let mut sheet_paths: Vec<String> = files
        .keys()
        .filter(|k| k.starts_with("xl/worksheets/sheet") && k.ends_with(".xml"))
        .cloned()
        .collect();
    sheet_paths.sort_by_key(|p| {
        p.trim_start_matches("xl/worksheets/sheet")
            .trim_end_matches(".xml")
            .parse::<usize>()
            .unwrap_or(0)
    });

    for (i, p) in sheet_paths.iter().enumerate() {
        let Some(raw) = files.get(p) else { continue };
        let mut x = String::from_utf8_lossy(raw).into_owned();
        if let Some(sp) = specs.get(i) {
            let mut cols = String::new();
            for (k, &w) in sp.widths.iter().enumerate() {
                let st = if sp.date_cols.contains(&k) {
                    " style=\"2\""
                } else if sp.percent_cols.contains(&k) {
                    " style=\"4\""
                } else {
                    ""
                };
                cols.push_str(&format!(
                    r#"<col min="{}" max="{}" width="{w}" customWidth="1"{st}/>"#,
                    k + 1,
                    k + 1
                ));
            }
            let prefix = format!(
                r#"<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>{}"#,
                if cols.is_empty() {
                    String::new()
                } else {
                    format!("<cols>{cols}</cols>")
                }
            );
            x = x.replacen("<sheetData", &format!("{prefix}<sheetData"), 1);
            // Style header row 1
            if let Some(r1_start) = x.find("<row r=\"1\">")
                && let Some(r1_end_rel) = x[r1_start..].find("</row>")
            {
                let inner = &x[r1_start + 11..r1_start + r1_end_rel];
                let styled_inner = inner.replace("<c r=\"", "<c s=\"1\" r=\"");
                let replacement =
                    format!("<row r=\"1\" ht=\"32\" customHeight=\"1\">{styled_inner}</row>");
                x.replace_range(r1_start..r1_start + r1_end_rel + 6, &replacement);
            }
            // Apply date/percent styles to data cells
            for &k in sp.date_cols.iter().chain(sp.percent_cols.iter()) {
                let col_l = idx_to_col(k + 1);
                let st = if sp.date_cols.contains(&k) { 2 } else { 4 };
                let marker = format!("<c r=\"{col_l}");
                let mut rebuilt = String::with_capacity(x.len());
                let mut rest = x.as_str();
                while let Some(pos) = rest.find(&marker) {
                    rebuilt.push_str(&rest[..pos]);
                    let after = &rest[pos..];
                    if let Some(gt) = after.find("><v>") {
                        let tag = &after[..gt];
                        let row_part = tag.trim_start_matches(&marker).trim_end_matches('"');
                        let r_num: usize = row_part.parse().unwrap_or(0);
                        if r_num >= 2 && !tag.contains(" s=\"") {
                            rebuilt.push_str(tag);
                            rebuilt.push_str(&format!(" s=\"{st}\"><v>"));
                            rest = &after[gt + 4..];
                            continue;
                        }
                    }
                    rebuilt.push_str(&marker);
                    rest = &after[marker.len()..];
                }
                rebuilt.push_str(rest);
                x = rebuilt;
            }
        }
        files.insert(p.clone(), x.into_bytes());
    }

    files.insert("xl/styles.xml".into(), STYLES_XML.as_bytes().to_vec());
    let mut ct = String::from_utf8_lossy(files.get("[Content_Types].xml").map_or(&[], Vec::as_slice))
        .replace(
            "</Types>",
            r#"<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>"#,
        );
    let mut rels = String::from_utf8_lossy(
        files
            .get("xl/_rels/workbook.xml.rels")
            .map_or(&[], Vec::as_slice),
    )
    .replace(
        "</Relationships>",
        r#"<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>"#,
    );

    if !readme.is_empty() {
        let n = sheet_paths.len() + 1;
        let mut r_xml = String::new();
        for (i, line) in readme.iter().enumerate() {
            let rn = i + 1;
            let st = if i == 0 { 1 } else { 3 };
            r_xml.push_str(&format!(
                r#"<row r="{rn}"><c r="A{rn}" s="{st}" t="inlineStr"><is><t xml:space="preserve">{}</t></is></c></row>"#,
                xml_escape(line)
            ));
        }
        let rm_sheet = format!(
            r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="110" customWidth="1"/></cols><sheetData>{r_xml}</sheetData></worksheet>"#
        );
        files.insert(format!("xl/worksheets/sheet{n}.xml"), rm_sheet.into_bytes());
        ct = ct.replace(
            "</Types>",
            &format!(
                r#"<Override PartName="/xl/worksheets/sheet{n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>"#
            ),
        );
        rels = rels.replace(
            "</Relationships>",
            &format!(
                r#"<Relationship Id="rIdReadme" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{n}.xml"/></Relationships>"#
            ),
        );
        let wb = String::from_utf8_lossy(files.get("xl/workbook.xml").map_or(&[], Vec::as_slice))
            .replace(
                "</sheets>",
                &format!(r#"<sheet name="Read me" sheetId="{n}" r:id="rIdReadme"/></sheets>"#),
            );
        files.insert("xl/workbook.xml".into(), wb.into_bytes());
    }

    files.insert("[Content_Types].xml".into(), ct.into_bytes());
    files.insert("xl/_rels/workbook.xml.rels".into(), rels.into_bytes());
    let entries: Vec<(&str, &[u8])> = files
        .iter()
        .map(|(k, v)| (k.as_str(), v.as_slice()))
        .collect();
    zip_write(&entries, 6)
}

/// Build an EoT register `.xlsx` workbook matching `eotToWorkbook(reg)`.
pub fn eot_to_workbook(reg: &Value) -> Vec<u8> {
    let mut rows: Vec<Vec<Value>> = vec![EOT_HEAD.iter().map(|s| json!(s)).collect()];
    let empty: Vec<Value> = Vec::new();
    for m in reg["milestones"].as_array().unwrap_or(&empty) {
        let contract = m["contract"]
            .as_str()
            .filter(|s| !s.is_empty())
            .map(|s| json!(iso_to_serial(s)))
            .unwrap_or_else(|| json!(""));
        let base = vec![
            m["id"].clone(),
            json!(m["name"].as_str().unwrap_or("")),
            json!(m["act"].as_str().unwrap_or("")),
            contract,
        ];
        let claims = m["claims"].as_array().unwrap_or(&empty);
        if claims.is_empty() {
            let mut r = base;
            r.extend(std::iter::repeat_n(json!(""), 7));
            rows.push(r);
        } else {
            for c in claims {
                let mut r = base.clone();
                r.push(json!(c["ev"].as_str().unwrap_or("")));
                r.push(if c["claimed"].is_null() {
                    json!("")
                } else {
                    c["claimed"].clone()
                });
                r.push(if c["awarded"].is_null() {
                    json!("")
                } else {
                    c["awarded"].clone()
                });
                r.push(json!(c["notice"].as_str().unwrap_or("")));
                r.push(if c["noticeDays"].is_null() {
                    json!("")
                } else {
                    c["noticeDays"].clone()
                });
                r.push(if c["limitDays"].is_null() {
                    json!("")
                } else {
                    c["limitDays"].clone()
                });
                r.push(json!(c["status"].as_str().unwrap_or("")));
                rows.push(r);
            }
        }
    }
    let raw = write_simple_xlsx(&[SimpleXlsxSheet {
        name: "EoT register".to_string(),
        rows,
    }]);
    finish_template(
        &raw,
        &[SheetStyleSpec {
            widths: vec![14, 30, 14, 14, 18, 14, 14, 18, 18, 14, 16],
            date_cols: vec![3],
            percent_cols: vec![],
        }],
        &[
            "EoT register",
            "One row per claim. Repeat the milestone ID, name, activity and contract date on every claim of the same milestone; a milestone with no claims is a single row with the Event cell empty.",
            "Contract date: a date cell (or YYYY-MM-DD text). EoT claimed / awarded: contract working days; leave EoT awarded empty while the claim is pending.",
            "Notice served: working days after the event the notice went out; Notice limit: the contract time bar in working days. Status: leave empty, or time-barred / non-compliant to exclude a claim from the LD date.",
            "Import it on Forensics > EoT register. The register is checked before it is accepted: duplicate IDs, a missing contract date, a negative number or an award above the claim is refused with the row named.",
        ],
    )
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct EotParseResult {
    pub ok: bool,
    pub register: Option<Value>,
    pub errors: Vec<String>,
    pub warnings: Vec<String>,
    pub milestones: usize,
    pub claims: usize,
}

/// Parse and validate an EoT register `.xlsx` workbook matching `eotFromWorkbook`.
pub fn eot_from_workbook(bytes: &[u8]) -> EotParseResult {
    let mut errors = Vec::new();
    let mut warnings = Vec::new();
    let sheets = match grids(bytes) {
        Ok(s) => s,
        Err(e) => {
            return EotParseResult {
                ok: false,
                register: None,
                errors: vec![e.to_string()],
                warnings,
                milestones: 0,
                claims: 0,
            };
        }
    };
    let Some(t) = find_table(&sheets, &["Milestone ID", "Event", "Contract date"]) else {
        return EotParseResult {
            ok: false,
            register: None,
            errors: vec!["no sheet with Milestone ID, Contract date and Event columns".into()],
            warnings,
            milestones: 0,
            claims: 0,
        };
    };
    let h_norm: Vec<String> = t.header.iter().map(norm_col).collect();
    let opt = |w: &str| h_norm.iter().position(|x| x == &norm_str(w));
    let get = |r: &[Value], k: Option<usize>| -> Value {
        k.and_then(|idx| r.get(idx)).cloned().unwrap_or(json!(""))
    };

    let mut ms_idx: HashMap<String, usize> = HashMap::new();
    let mut milestones: Vec<Value> = Vec::new();
    let mut claims_cnt = 0usize;

    for (j, r) in t.rows.iter().enumerate() {
        if !r.iter().any(|v| !v.is_null() && v.as_str() != Some("")) {
            continue;
        }
        let row_num = t.head + 2 + j;
        let id = cell_str(&get(r, t.col.get("Milestone ID").copied()))
            .trim()
            .to_string();
        if id.is_empty() {
            errors.push(format!("row {row_num}: Milestone ID is empty"));
            continue;
        }
        let raw_date = get(r, t.col.get("Contract date").copied());
        let date = match iso_of(&raw_date) {
            ParsedIso::Valid(s) => Some(s),
            ParsedIso::Empty => None,
            ParsedIso::Invalid => {
                errors.push(format!(
                    "row {row_num}: Contract date \"{}\" is not a date",
                    cell_str(&raw_date)
                ));
                None
            }
        };
        let m_i = if let Some(&idx) = ms_idx.get(&id) {
            if let Some(ref d) = date {
                let existing = milestones[idx]["contract"].as_str().unwrap_or("");
                if !existing.is_empty() && existing != d {
                    warnings.push(format!(
                        "row {row_num}: milestone {id} has two contract dates, the first ({existing}) is kept"
                    ));
                }
            }
            idx
        } else {
            let idx = milestones.len();
            ms_idx.insert(id.clone(), idx);
            milestones.push(json!({
                "id": id,
                "name": cell_str(&get(r, opt("Milestone"))).trim(),
                "act": cell_str(&get(r, opt("Activity ID"))).trim(),
                "contract": date.unwrap_or_default(),
                "claims": []
            }));
            idx
        };

        let ev = cell_str(&get(r, t.col.get("Event").copied()))
            .trim()
            .to_string();
        if ev.is_empty() {
            continue;
        }
        let mut c = Map::new();
        c.insert("ev".into(), json!(ev));
        for (f, h) in [
            ("claimed", "EoT claimed (wd)"),
            ("awarded", "EoT awarded (wd)"),
            ("noticeDays", "Notice served (days after event)"),
            ("limitDays", "Notice limit (days)"),
        ] {
            let rv = get(r, opt(h));
            match num_of(&rv) {
                ParsedNum::Invalid => errors.push(format!(
                    "row {row_num}: {h} \"{}\" is not a number",
                    cell_str(&rv)
                )),
                ParsedNum::Valid(v) => {
                    if v.fract() == 0.0 && v.abs() < 9e15 {
                        c.insert(f.into(), json!(v as i64));
                    } else {
                        c.insert(f.into(), json!(v));
                    }
                }
                ParsedNum::Empty => {}
            }
        }
        let notice = cell_str(&get(r, opt("Notice ref"))).trim().to_string();
        if !notice.is_empty() {
            c.insert("notice".into(), json!(notice));
        }
        let st = cell_str(&get(r, opt("Status"))).trim().to_ascii_lowercase();
        if !st.is_empty() && st != "in time" {
            if st == "time-barred" || st == "non-compliant" {
                c.insert("status".into(), json!(st));
            } else {
                errors.push(format!(
                    "row {row_num}: Status \"{st}\" is not time-barred or non-compliant"
                ));
            }
        }
        if let Some(arr) = milestones[m_i]["claims"].as_array_mut() {
            arr.push(Value::Object(c));
        }
        claims_cnt += 1;
    }

    // Validate register rules (missing contract date, negative numbers, award > claim)
    let mut seen_ids = HashSet::new();
    for m in &milestones {
        let mid = m["id"].as_str().unwrap_or("");
        if !seen_ids.insert(mid.to_string()) {
            errors.push(format!("milestone {mid}: id duplicate"));
        }
        if m["contract"].as_str().unwrap_or("").is_empty() {
            errors.push(format!("milestone {mid}: contract missing"));
        }
        if let Some(claims) = m["claims"].as_array() {
            for c in claims {
                let ev = c["ev"].as_str().unwrap_or("");
                let claimed = c["claimed"].as_f64();
                let awarded = c["awarded"].as_f64();
                if let Some(cl) = claimed
                    && cl < 0.0
                {
                    errors.push(format!("milestone {mid} claim {ev}: claimed negative"));
                }
                if let Some(aw) = awarded {
                    if aw < 0.0 {
                        errors.push(format!("milestone {mid} claim {ev}: awarded negative"));
                    }
                    if let Some(cl) = claimed
                        && aw > cl
                    {
                        errors.push(format!(
                            "milestone {mid} claim {ev}: awarded exceeds claimed"
                        ));
                    }
                }
            }
        }
    }

    let m_count = milestones.len();
    EotParseResult {
        ok: errors.is_empty(),
        register: Some(json!({ "milestones": milestones })),
        errors,
        warnings,
        milestones: m_count,
        claims: claims_cnt,
    }
}

/// Build a Benchmark library `.xlsx` workbook matching `benchmarkToWorkbook(entries)`.
pub fn benchmark_to_workbook(entries: &[Value]) -> Vec<u8> {
    let mut head: Vec<Value> = vec![
        json!("Label"),
        json!("Revision"),
        json!("Sector"),
        json!("Contractor"),
        json!("Added"),
    ];
    head.extend(BENCH_METRICS.iter().map(|m| json!(m.name)));
    let mut rows = vec![head];
    for e in entries {
        let mut r = vec![
            json!(e["label"].as_str().unwrap_or("")),
            json!(e["rev"].as_str().unwrap_or("")),
            json!(e["sector"].as_str().unwrap_or("")),
            json!(e["contractor"].as_str().unwrap_or("")),
            e["added"]
                .as_str()
                .filter(|s| !s.is_empty())
                .map(|s| json!(iso_to_serial(s)))
                .unwrap_or_else(|| json!("")),
        ];
        for m in BENCH_METRICS {
            let v = &e["values"][m.key];
            r.push(if v.is_null() { json!("") } else { v.clone() });
        }
        rows.push(r);
    }
    let pct_cols: Vec<usize> = BENCH_METRICS
        .iter()
        .enumerate()
        .filter(|(_, m)| m.unit == "pct")
        .map(|(i, _)| 5 + i)
        .collect();
    let mut widths = vec![26, 14, 14, 18, 12];
    widths.extend(std::iter::repeat_n(14, BENCH_METRICS.len()));
    let raw = write_simple_xlsx(&[SimpleXlsxSheet {
        name: "Benchmark library".to_string(),
        rows,
    }]);
    finish_template(
        &raw,
        &[SheetStyleSpec {
            widths,
            date_cols: vec![4],
            percent_cols: pct_cols,
        }],
        &[
            "Benchmark library",
            "One row per schedule revision. Only derived values belong here: no activity names, IDs, WBS, resources, durations or dates other than the Added date.",
            "Label and Revision identify the row. Sector: Commercial / Industrial / Civils. Contractor: Main contractor / D&B / Specialist (both optional).",
            "Import it on Quality > Benchmark (Import library). A column that is not a metric, or a non-numeric value, is refused with the row named.",
        ],
    )
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BenchmarkParseResult {
    pub ok: bool,
    pub entries: Vec<Value>,
    pub errors: Vec<String>,
    pub warnings: Vec<String>,
    pub count: usize,
}

/// Parse and validate a Benchmark library `.xlsx` workbook matching `benchmarkFromWorkbook`.
pub fn benchmark_from_workbook(bytes: &[u8]) -> BenchmarkParseResult {
    let mut errors = Vec::new();
    let mut warnings = Vec::new();
    let sheets = match grids(bytes) {
        Ok(s) => s,
        Err(e) => {
            return BenchmarkParseResult {
                ok: false,
                entries: Vec::new(),
                errors: vec![e.to_string()],
                warnings,
                count: 0,
            };
        }
    };
    let mut wanted: Vec<&str> = vec!["Label"];
    wanted.extend(BENCH_METRICS.iter().map(|m| m.name));
    let Some(t) = find_table(&sheets, &wanted) else {
        return BenchmarkParseResult {
            ok: false,
            entries: Vec::new(),
            errors: vec!["no sheet with a Label column and the nine metric columns".into()],
            warnings,
            count: 0,
        };
    };
    let h_norm: Vec<String> = t.header.iter().map(norm_col).collect();
    let at = |r: &[Value], h: &str| -> Value {
        h_norm
            .iter()
            .position(|x| x == &norm_str(h))
            .and_then(|k| r.get(k))
            .cloned()
            .unwrap_or(json!(""))
    };

    let mut entries = Vec::new();
    for (j, r) in t.rows.iter().enumerate() {
        if !r.iter().any(|v| !v.is_null() && v.as_str() != Some("")) {
            continue;
        }
        let row_num = t.head + 2 + j;
        let label = cell_str(&at(r, "Label")).trim().to_string();
        if label.is_empty() {
            errors.push(format!("row {row_num}: Label is empty"));
            continue;
        }
        let rev = {
            let s = cell_str(&at(r, "Revision")).trim().to_string();
            if s.is_empty() { Value::Null } else { json!(s) }
        };
        let sector = {
            let s = cell_str(&at(r, "Sector")).trim().to_string();
            if !s.is_empty() && !SECTORS.contains(&s.as_str()) {
                warnings.push(format!(
                    "row {row_num}: Sector \"{s}\" is not one of {}",
                    SECTORS.join(", ")
                ));
            }
            if s.is_empty() { Value::Null } else { json!(s) }
        };
        let contractor = {
            let s = cell_str(&at(r, "Contractor")).trim().to_string();
            if !s.is_empty() && !CONTRACTORS.contains(&s.as_str()) {
                warnings.push(format!(
                    "row {row_num}: Contractor \"{s}\" is not one of {}",
                    CONTRACTORS.join(", ")
                ));
            }
            if s.is_empty() { Value::Null } else { json!(s) }
        };
        let added = match iso_of(&at(r, "Added")) {
            ParsedIso::Invalid => {
                errors.push(format!("row {row_num}: Added is not a date"));
                None
            }
            ParsedIso::Valid(s) => Some(s),
            ParsedIso::Empty => None,
        };
        let mut vals = Map::new();
        for m in BENCH_METRICS {
            let raw = at(r, m.name);
            match num_of(&raw) {
                ParsedNum::Invalid => errors.push(format!(
                    "row {row_num}: {} \"{}\" is not a number",
                    m.name,
                    cell_str(&raw)
                )),
                ParsedNum::Valid(v) => {
                    vals.insert(m.key.to_string(), json!(v));
                }
                ParsedNum::Empty => {}
            }
        }
        let mut entry = Map::new();
        entry.insert("label".into(), json!(label));
        entry.insert("rev".into(), rev);
        entry.insert("sector".into(), sector);
        entry.insert("contractor".into(), contractor);
        if let Some(a) = added {
            entry.insert("added".into(), json!(a));
        }
        entry.insert("values".into(), Value::Object(vals));
        entries.push(Value::Object(entry));
    }

    let count = entries.len();
    BenchmarkParseResult {
        ok: errors.is_empty(),
        entries,
        errors,
        warnings,
        count,
    }
}

/// Build a named import template (`"eot"`, `"benchmarks"`, `"schedule"`).
pub fn build_import_template(id: &str) -> Result<Vec<u8>, ImportTemplateError> {
    match id {
        "eot" => Ok(eot_to_workbook(&json!({ "milestones": [] }))),
        "benchmarks" => Ok(benchmark_to_workbook(&[])),
        "schedule" => {
            let s0 = iso_to_serial("2026-01-05");
            let raw = write_simple_xlsx(&[SimpleXlsxSheet {
                name: "Schedule".to_string(),
                rows: vec![
                    vec![
                        json!("WBS"),
                        json!("Task"),
                        json!("Start"),
                        json!("End"),
                        json!("Progress"),
                    ],
                    vec![
                        json!("Phase 1"),
                        json!("Example activity"),
                        json!(s0),
                        json!(s0 + 9),
                        json!(0),
                    ],
                ],
            }]);
            Ok(finish_template(
                &raw,
                &[SheetStyleSpec {
                    widths: vec![16, 36, 14, 14, 12],
                    date_cols: vec![2, 3],
                    percent_cols: vec![4],
                }],
                &[
                    "Schedule import template",
                    "Fill one row per activity. Start and End are Excel dates (or YYYY-MM-DD).",
                ],
            ))
        }
        other => Err(ImportTemplateError::UnknownTemplate(other.to_string())),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn eot_and_benchmark_roundtrips() {
        let reg = json!({
            "milestones": [{
                "id": "MS-1",
                "name": "Handover",
                "act": "M99",
                "contract": "2026-06-30",
                "claims": [{
                    "ev": "Weather delay",
                    "claimed": 10,
                    "awarded": 6,
                    "notice": "N-001",
                    "noticeDays": 5,
                    "limitDays": 14
                }]
            }]
        });
        let bytes = eot_to_workbook(&reg);
        let parsed = eot_from_workbook(&bytes);
        assert!(parsed.ok, "errors: {:?}", parsed.errors);
        assert_eq!(parsed.milestones, 1);
        assert_eq!(parsed.claims, 1);

        let entries = vec![json!({
            "label": "Project Alpha",
            "rev": "R01",
            "sector": "Industrial",
            "contractor": "Main contractor",
            "added": "2026-03-01",
            "values": {
                "logic": 0.02, "hard": 0.05, "neg": 0.0, "float": 0.1,
                "lags": 0.03, "nonfs": 0.08, "dur": 0.04, "density": 1.6, "score": 88
            }
        })];
        let b_bytes = benchmark_to_workbook(&entries);
        let b_parsed = benchmark_from_workbook(&b_bytes);
        assert!(b_parsed.ok, "errors: {:?}", b_parsed.errors);
        assert_eq!(b_parsed.count, 1);
        assert_eq!(b_parsed.entries[0]["label"], json!("Project Alpha"));
    }

    #[test]
    fn malformed_template_inputs_return_err_without_panic() {
        assert!(grids(b"not-a-zip").is_err());
        assert!(!eot_from_workbook(b"not-a-zip").ok);
        assert!(!benchmark_from_workbook(b"not-a-zip").ok);
        assert!(build_import_template("nonexistent").is_err());
    }
}
