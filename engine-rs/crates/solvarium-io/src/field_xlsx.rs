//! Solvarium Field Excel workbook readers (port of `app/src/io/fieldXlsx.ts`).
//!
//! Covers lazy-filtered workbook opening (never inflating hidden or personal-data sheets),
//! coded named tables, POB sheet extraction with identity-column suppression, DPR template
//! anchor mapping (`PLV-1`, `HLV-1`, `DSV-1`, `DSV-0`), running totals audit, and unit normalization.

use std::collections::BTreeMap;
use std::fmt;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use solvarium_core::safe_zip::{SafeUnzipOpts, safe_unzip_filtered};

use crate::field_docx::is_identity_header;
use crate::xlsx_xml::{
    MAX_UPLOAD_BYTES, SheetInfo, col_to_idx, collect_t_text, find_elements, get_attr, idx_to_col,
    list_sheets, parse_shared_strings, split_a1, unxml, write_simple_xlsx,
};

pub const ROSTER_COLS: [&str; 11] = [
    "ID",
    "Role",
    "Company",
    "Group",
    "Vessel",
    "Arrived",
    "Days on board",
    "Bed",
    "BOSIET",
    "Medical",
    "Status",
];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FieldXlsxError(pub String);

impl fmt::Display for FieldXlsxError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

impl std::error::Error for FieldXlsxError {}

/// Check whether a sheet name holds personal/PII data (matches `PERSONAL_SHEET` regex).
pub fn is_personal_sheet(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    if lower.contains("emb")
        || lower.contains("embark")
        || lower.contains("passport")
        || lower.contains("personal")
        || lower.contains("crew detail")
        || lower.contains("identity")
    {
        return true;
    }
    lower
        .split(|c: char| !c.is_ascii_alphanumeric())
        .any(|w| w == "pii")
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FieldSheetMeta {
    pub name: String,
    #[serde(rename = "rId")]
    pub r_id: String,
    pub hidden: bool,
    pub path: String,
    pub excluded: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct RawCell {
    t: Option<String>,
    raw: Option<String>,
    f: Option<String>,
}

#[derive(Debug, Clone)]
pub struct ParsedFieldSheet {
    rows: BTreeMap<usize, BTreeMap<usize, RawCell>>,
    pub missing_cache: Vec<String>,
    sst: Vec<String>,
}

impl ParsedFieldSheet {
    pub fn row_numbers(&self) -> Vec<usize> {
        self.rows.keys().copied().collect()
    }

    pub fn row_cols(&self, r: usize) -> Vec<usize> {
        self.rows
            .get(&r)
            .map(|m| m.keys().copied().collect())
            .unwrap_or_default()
    }

    /// Decoded value of cell `(r, c)` (1-based).
    pub fn value(&self, r: usize, c: usize) -> Value {
        let Some(cell) = self.rows.get(&r).and_then(|row| row.get(&c)) else {
            return Value::Null;
        };
        let Some(ref raw) = cell.raw else {
            return Value::Null;
        };
        match cell.t.as_deref() {
            Some("s") => {
                let idx = raw.parse::<usize>().ok();
                match idx.and_then(|i| self.sst.get(i)) {
                    Some(s) if !s.trim().is_empty() => Value::String(s.clone()),
                    _ => Value::Null,
                }
            }
            Some("str" | "inlineStr") => {
                let s = unxml(raw);
                if s.trim().is_empty() {
                    Value::Null
                } else {
                    Value::String(s)
                }
            }
            Some("b") => Value::Bool(raw == "1"),
            Some("e") => Value::Null,
            _ => raw
                .parse::<f64>()
                .ok()
                .filter(|n| n.is_finite())
                .and_then(serde_json::Number::from_f64)
                .map(Value::Number)
                .unwrap_or(Value::Null),
        }
    }

    pub fn text(&self, r: usize, c: usize) -> String {
        match self.value(r, c) {
            Value::Null => String::new(),
            Value::String(s) => s.trim().to_string(),
            Value::Bool(b) => b.to_string(),
            Value::Number(n) => n.to_string(),
            other => other.to_string(),
        }
    }

    pub fn formula(&self, r: usize, c: usize) -> Option<String> {
        self.rows
            .get(&r)
            .and_then(|row| row.get(&c))
            .and_then(|cell| cell.f.clone())
    }
}

pub fn cell_ref(r: usize, c: usize) -> String {
    format!("{}{r}", idx_to_col(c))
}

fn parse_sheet_cells(x: &str, sst: &[String]) -> ParsedFieldSheet {
    let mut rows = BTreeMap::new();
    let mut missing_cache = Vec::new();
    for (_, _, r_attrs, r_body) in find_elements(x, "row") {
        let Some(r) = get_attr(r_attrs, "r").and_then(|s| s.parse::<usize>().ok()) else {
            continue;
        };
        if r == 0 {
            continue;
        }
        let mut cells = BTreeMap::new();
        for (_, _, c_attrs, c_body) in find_elements(r_body.unwrap_or(""), "c") {
            let Some(a1) = get_attr(c_attrs, "r") else {
                continue;
            };
            let Some((col, _)) = split_a1(&a1) else {
                continue;
            };
            let t = get_attr(c_attrs, "t");
            let inner = c_body.unwrap_or("");
            let f = find_elements(inner, "f")
                .into_iter()
                .next()
                .map(|(_, _, _, fb)| {
                    let text = unxml(fb.unwrap_or(""));
                    if text.is_empty() {
                        "(shared)".to_string()
                    } else {
                        text
                    }
                });
            let vm = find_elements(inner, "v")
                .into_iter()
                .next()
                .and_then(|(_, _, _, vb)| vb.map(ToString::to_string));
            let is = if t.as_deref() == Some("inlineStr") {
                Some(collect_t_text(inner))
            } else {
                None
            };
            let raw = vm.or(is);
            if f.is_some() && raw.is_none() {
                missing_cache.push(a1);
            }
            cells.insert(col, RawCell { t, raw, f });
        }
        rows.insert(r, cells);
    }
    ParsedFieldSheet {
        rows,
        missing_cache,
        sst: sst.to_vec(),
    }
}

pub struct FieldWorkbook {
    bytes: Vec<u8>,
    head: BTreeMap<String, Vec<u8>>,
    pub sheets: Vec<FieldSheetMeta>,
    pub excluded: Vec<String>,
    sst: Vec<String>,
    cache: BTreeMap<String, ParsedFieldSheet>,
}

fn is_head_part(name: &str) -> bool {
    if matches!(
        name,
        "xl/workbook.xml" | "xl/_rels/workbook.xml.rels" | "xl/sharedStrings.xml"
    ) {
        return true;
    }
    if let Some(rest) = name.strip_prefix("xl/tables/table")
        && let Some(num) = rest.strip_suffix(".xml")
    {
        return !num.is_empty() && num.bytes().all(|b| b.is_ascii_digit());
    }
    if let Some(rest) = name.strip_prefix("xl/worksheets/_rels/") {
        return !rest.contains('/') && rest.ends_with(".rels");
    }
    false
}

/// Open an `.xlsx`/`.xlsm` workbook without inflating hidden or personal sheets.
pub fn open_workbook(bytes: &[u8]) -> Result<FieldWorkbook, FieldXlsxError> {
    if bytes.len() > MAX_UPLOAD_BYTES {
        return Err(FieldXlsxError(format!(
            "the workbook is larger than {} MB",
            MAX_UPLOAD_BYTES / 1_048_576
        )));
    }
    if bytes.len() < 2 || bytes[0] != 0x50 || bytes[1] != 0x4b {
        return Err(FieldXlsxError(
            "not an Excel workbook (.xlsx / .xlsm)".to_string(),
        ));
    }
    let head = safe_unzip_filtered(bytes, SafeUnzipOpts::default(), |e| is_head_part(&e.name))
        .map_err(|e| FieldXlsxError(e.to_string()))?;
    if !head.contains_key("xl/workbook.xml") {
        return Err(FieldXlsxError(
            "not an Excel workbook (no xl/workbook.xml)".to_string(),
        ));
    }
    let raw_sheets: Vec<SheetInfo> = list_sheets(&head);
    let sheets: Vec<FieldSheetMeta> = raw_sheets
        .into_iter()
        .map(|s| {
            let excluded = s.hidden || is_personal_sheet(&s.name);
            FieldSheetMeta {
                name: s.name,
                r_id: s.r_id,
                hidden: s.hidden,
                path: s.path,
                excluded,
            }
        })
        .collect();
    let excluded: Vec<String> = sheets
        .iter()
        .filter(|s| s.excluded)
        .map(|s| s.name.clone())
        .collect();
    let sst = head
        .get("xl/sharedStrings.xml")
        .map(|b| parse_shared_strings(&String::from_utf8_lossy(b)))
        .unwrap_or_default();
    Ok(FieldWorkbook {
        bytes: bytes.to_vec(),
        head,
        sheets,
        excluded,
        sst,
        cache: BTreeMap::new(),
    })
}

impl FieldWorkbook {
    pub fn read(&mut self, name: &str) -> Result<&ParsedFieldSheet, FieldXlsxError> {
        let Some(meta) = self.sheets.iter().find(|s| s.name == name).cloned() else {
            return Err(FieldXlsxError(format!("no sheet {name}")));
        };
        if meta.excluded {
            return Err(FieldXlsxError(format!(
                "sheet {name} is excluded (hidden or personal data) and is never read"
            )));
        }
        if !self.cache.contains_key(name) {
            let target_path = meta.path.clone();
            let parts = safe_unzip_filtered(&self.bytes, SafeUnzipOpts::default(), |e| {
                e.name == target_path
            })
            .map_err(|e| FieldXlsxError(e.to_string()))?;
            let parsed = if let Some(b) = parts.get(&target_path) {
                parse_sheet_cells(&String::from_utf8_lossy(b), &self.sst)
            } else {
                ParsedFieldSheet {
                    rows: BTreeMap::new(),
                    missing_cache: Vec::new(),
                    sst: self.sst.clone(),
                }
            };
            self.cache.insert(name.to_string(), parsed);
        }
        self.cache
            .get(name)
            .ok_or_else(|| FieldXlsxError(format!("no sheet {name}")))
    }

    pub fn tables(&mut self) -> Result<Vec<Value>, FieldXlsxError> {
        let mut out = Vec::new();
        let sheets = self.sheets.clone();
        for s in sheets {
            if s.excluded || s.path.is_empty() {
                continue;
            }
            let rel_path = format!(
                "{}.rels",
                s.path.replacen("worksheets/", "worksheets/_rels/", 1)
            );
            let rels = self
                .head
                .get(&rel_path)
                .map(|b| String::from_utf8_lossy(b).into_owned())
                .unwrap_or_default();
            for (_, _, attrs, _) in find_elements(&rels, "Relationship") {
                let Some(target) = get_attr(attrs, "Target") else {
                    continue;
                };
                let Some(idx) = target.find("tables/table") else {
                    continue;
                };
                let tbl_file = &target[idx + "tables/".len()..];
                let tx = self
                    .head
                    .get(&format!("xl/tables/{tbl_file}"))
                    .map(|b| String::from_utf8_lossy(b).into_owned())
                    .unwrap_or_default();
                let Some((_, _, t_attrs, _)) = find_elements(&tx, "table").into_iter().next()
                else {
                    continue;
                };
                let name = get_attr(t_attrs, "name").unwrap_or_default();
                let ref_str = get_attr(t_attrs, "ref").unwrap_or_default();
                if name.is_empty() || ref_str.is_empty() {
                    continue;
                }
                let Some((a, b)) = ref_str.split_once(':') else {
                    continue;
                };
                let (Some((c1, r1)), Some((c2, r2))) = (split_a1(a), split_a1(b)) else {
                    continue;
                };
                let sh = self.read(&s.name)?;
                let cols: Vec<usize> = (c1..=c2).collect();
                let header: Vec<String> = cols.iter().map(|&c| sh.text(r1, c)).collect();
                let mut rows = Vec::new();
                for r in (r1 + 1)..=r2 {
                    let mut obj = Map::new();
                    let mut any = false;
                    for (i, &c) in cols.iter().enumerate() {
                        let v = sh.value(r, c);
                        if !v.is_null() {
                            any = true;
                        }
                        obj.insert(header[i].clone(), v);
                    }
                    if any {
                        rows.push(Value::Object(obj));
                    }
                }
                out.push(json!({
                    "name": name,
                    "sheet": s.name,
                    "header": header,
                    "rows": rows,
                }));
            }
        }
        Ok(out)
    }
}

fn is_pob_id_header(h: &str) -> bool {
    let lower = h.trim().to_ascii_lowercase();
    let prefixes = ["id", "person ref", "p-ref", "pref", "badge"];
    prefixes.iter().any(|p| {
        lower == *p
            || lower.starts_with(p)
                && lower
                    .as_bytes()
                    .get(p.len())
                    .is_none_or(|b| !b.is_ascii_alphanumeric())
    })
}

/// Read all visible, non-personal POB sheets while suppressing PII identity cell decoding.
pub fn read_pob_sheets(bytes: &[u8], vessel: &str) -> Result<Value, FieldXlsxError> {
    let mut wb = open_workbook(bytes)?;
    let sheets = wb.sheets.clone();
    let mut out = Vec::new();
    for s in sheets {
        if s.excluded {
            continue;
        }
        let sh = wb.read(&s.name)?;
        let row_nos = sh.row_numbers();
        let Some(hr) = row_nos.iter().copied().find(|&r| {
            sh.row_cols(r)
                .into_iter()
                .any(|c| is_pob_id_header(&sh.text(r, c)))
        }) else {
            continue;
        };
        let cols = sh.row_cols(hr);
        let header: Vec<String> = cols.iter().map(|&c| sh.text(hr, c)).collect();
        let keep: Vec<bool> = header.iter().map(|h| !is_identity_header(h)).collect();
        let mut rows = Vec::new();
        for &r in row_nos.iter().filter(|&&r| r > hr) {
            let row_vals: Vec<Value> = cols
                .iter()
                .enumerate()
                .map(|(i, &c)| if keep[i] { sh.value(r, c) } else { Value::Null })
                .collect();
            if row_vals.iter().any(|v| !v.is_null()) {
                rows.push(Value::Array(row_vals));
            }
        }
        out.push(json!({
            "vessel": vessel,
            "sheet": s.name,
            "header": header,
            "rows": rows,
        }));
    }
    Ok(json!({
        "sources": out,
        "excludedSheets": wb.excluded,
    }))
}

/// Write a Solvarium POB roster `.xlsx` (kept columns only).
pub fn write_roster_xlsx(rows: &[Value], date: &str) -> Vec<u8> {
    let mut sheet_rows: Vec<Vec<Value>> = Vec::with_capacity(rows.len() + 1);
    sheet_rows.push(
        ROSTER_COLS
            .iter()
            .map(|s| Value::String((*s).to_string()))
            .collect(),
    );
    for r in rows {
        sheet_rows.push(vec![
            r.get("id").cloned().unwrap_or(Value::Null),
            r.get("role").cloned().unwrap_or(Value::Null),
            r.get("company").cloned().unwrap_or(Value::Null),
            r.get("group").cloned().unwrap_or(Value::Null),
            r.get("vessel").cloned().unwrap_or(Value::Null),
            r.get("arrived").cloned().unwrap_or_else(|| json!("")),
            r.get("days").cloned().unwrap_or_else(|| json!("")),
            r.get("bed").cloned().unwrap_or(Value::Null),
            r.get("bosiet").cloned().unwrap_or_else(|| json!("")),
            r.get("medical").cloned().unwrap_or_else(|| json!("")),
            r.get("status").cloned().unwrap_or_else(|| json!("OK")),
        ]);
    }
    let title = format!("Roster {date}");
    write_simple_xlsx(&[(title.as_str(), sheet_rows)])
}

/// Detect DPR template profile ID from filename (`coded`, `PLV-1`, `HLV-1`, `DSV-0`, `DSV-1`).
pub fn profile_for(name: &str) -> Option<&'static str> {
    let upper = name.to_ascii_uppercase();
    // /C-\d{4}-.*-DPR-/i
    if let Some(pos) = upper.find("C-") {
        let rest = &upper[pos + 2..];
        if rest.len() >= 5
            && rest.as_bytes()[..4].iter().all(|b| b.is_ascii_digit())
            && rest.as_bytes()[4] == b'-'
            && rest[5..].contains("-DPR-")
        {
            return Some("coded");
        }
    }
    if upper.contains("-PL-DPR-") {
        return Some("PLV-1");
    }
    if upper.contains("-HLV-DPR-") {
        return Some("HLV-1");
    }
    if let Some(pos) = upper.find("-DSV-DPR-") {
        let rest = &upper[pos + "-DSV-DPR-".len()..];
        let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
        if !digits.is_empty() {
            let n: u64 = digits.parse().unwrap_or(0);
            return Some(if n == 1 { "DSV-0" } else { "DSV-1" });
        }
    }
    None
}

fn nrm_upper(s: &str) -> String {
    s.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_ascii_uppercase()
}

/// Map a GridCraft DPR workbook using a profile JSON descriptor.
pub fn map_template(wb: &mut FieldWorkbook, profile: &Value) -> Result<Value, FieldXlsxError> {
    let sheet_name = if let Some(req) = profile.get("sheet").and_then(Value::as_str) {
        wb.sheets
            .iter()
            .find(|s| s.name == req)
            .map(|s| s.name.clone())
    } else {
        wb.sheets
            .iter()
            .find(|s| !s.excluded)
            .map(|s| s.name.clone())
    }
    .ok_or_else(|| FieldXlsxError("no readable sheet".to_string()))?;

    let sh = wb.read(&sheet_name)?;
    let row_nos = sh.row_numbers();
    let acols: Vec<usize> = profile
        .get("anchorCols")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(Value::as_str).map(col_to_idx).collect())
        .unwrap_or_else(|| vec![2, 3]);

    let label_at = |r: usize| -> String {
        for &c in &acols {
            let t = nrm_upper(&sh.text(r, c));
            if !t.is_empty() {
                return t;
            }
        }
        String::new()
    };

    let mut anchor_row: BTreeMap<String, Option<usize>> = BTreeMap::new();
    let mut unmatched: Vec<String> = Vec::new();
    let mut find_anchor = |a: &str| -> Option<usize> {
        if let Some(&cached) = anchor_row.get(a) {
            return cached;
        }
        let target = nrm_upper(a);
        let found = row_nos
            .iter()
            .copied()
            .find(|&r| label_at(r).starts_with(&target));
        anchor_row.insert(a.to_string(), found);
        found
    };

    let mut fields = Map::new();
    if let Some(farr) = profile.get("fields").and_then(Value::as_array) {
        for f in farr {
            let fname = f.get("field").and_then(Value::as_str).unwrap_or("");
            let anchor = f.get("anchor").and_then(Value::as_str).unwrap_or("");
            let col = col_to_idx(f.get("col").and_then(Value::as_str).unwrap_or("A"));
            let label = f.get("label").and_then(Value::as_str);
            let dr = f.get("dr").and_then(Value::as_i64).unwrap_or(0);
            let mut r = find_anchor(anchor);
            if let (Some(ar), Some(lbl)) = (r, label) {
                let target = nrm_upper(lbl);
                r = row_nos
                    .iter()
                    .copied()
                    .find(|&x| x > ar && label_at(x) == target);
            }
            if let Some(rr) = r {
                let target_r = (rr as i64 + dr).max(1) as usize;
                fields.insert(fname.to_string(), sh.value(target_r, col));
            } else {
                let key = label.unwrap_or(anchor).to_string();
                if !unmatched.contains(&key) {
                    unmatched.push(key);
                }
                fields.insert(fname.to_string(), Value::Null);
            }
        }
    }

    let mut tot = Value::Null;
    if let Some(t) = profile.get("totals").and_then(Value::as_object) {
        let anchor = t.get("anchor").and_then(Value::as_str).unwrap_or("");
        let end_lbl = t.get("end").and_then(Value::as_str).unwrap_or("");
        let cause_col = col_to_idx(t.get("causeCol").and_then(Value::as_str).unwrap_or("C"));
        let a = find_anchor(anchor);
        let end_norm = nrm_upper(end_lbl);
        let e = a.and_then(|ar| {
            row_nos
                .iter()
                .copied()
                .find(|&r| r > ar && label_at(r).starts_with(&end_norm))
        });
        if let (Some(ar), Some(er)) = (a, e) {
            let today_col = t.get("today").and_then(Value::as_str);
            let prev_col = t.get("prev").and_then(Value::as_str);
            let accum_col = t.get("accum").and_then(Value::as_str);
            let t_idx = today_col.map(col_to_idx).unwrap_or(1);
            let causes: Vec<Value> = row_nos
                .iter()
                .copied()
                .filter(|&r| r > ar + 1 && r < er)
                .filter_map(|r| {
                    let cause = sh.text(r, cause_col);
                    if cause.is_empty() {
                        None
                    } else {
                        Some(json!({ "cause": cause, "today": sh.value(r, t_idx) }))
                    }
                })
                .collect();
            let at = |col_opt: Option<&str>| -> Value {
                match col_opt {
                    Some(c_str) => {
                        let ci = col_to_idx(c_str);
                        json!({
                            "value": sh.value(er, ci),
                            "ref": cell_ref(er, ci),
                            "f": sh.formula(er, ci),
                        })
                    }
                    None => Value::Null,
                }
            };
            tot = json!({
                "causes": causes,
                "today": at(today_col),
                "prev": at(prev_col),
                "accum": at(accum_col),
            });
        } else {
            unmatched.push(if a.is_none() { anchor } else { end_lbl }.to_string());
        }
    }

    Ok(json!({
        "profile": profile.get("id").cloned().unwrap_or(Value::Null),
        "sheet": sheet_name,
        "fields": fields,
        "unmatched": unmatched,
        "missingCache": sh.missing_cache,
        "totals": tot,
    }))
}

/// Recompute running totals across daily DPR snapshots and report any typed/formula mismatches.
pub fn running_totals(days: &[Value]) -> Value {
    let mut sorted = days.to_vec();
    sorted.sort_by(|a, b| {
        let da = a.get("day").and_then(Value::as_f64).unwrap_or(0.0);
        let db = b.get("day").and_then(Value::as_f64).unwrap_or(0.0);
        da.total_cmp(&db)
    });
    let mut out = Vec::new();
    let mut mismatches = Vec::new();
    let mut acc = 0.0f64;

    for d in sorted {
        let day = d.get("day").cloned().unwrap_or(json!(0));
        let t = d.get("totals").unwrap_or(&Value::Null);
        let sum_causes: f64 = t
            .get("causes")
            .and_then(Value::as_array)
            .map(|arr| {
                arr.iter()
                    .map(|c| c.get("today").and_then(Value::as_f64).unwrap_or(0.0))
                    .sum()
            })
            .unwrap_or(0.0);
        let today = (sum_causes * 100.0).round() / 100.0;
        let prev = acc;
        acc = ((prev + today) * 100.0).round() / 100.0;

        for (cell_key, computed, what) in [
            ("prev", prev, "previous"),
            ("today", today, "today"),
            ("accum", acc, "accumulated"),
        ] {
            if let Some(cell) = t.get(cell_key).and_then(Value::as_object)
                && let Some(typed) = cell.get("value").and_then(Value::as_f64)
                && (typed - computed).abs() > 0.001
            {
                mismatches.push(json!({
                    "day": day,
                    "ref": cell.get("ref").cloned().unwrap_or(Value::Null),
                    "typed": typed,
                    "computed": computed,
                    "what": what,
                    "formula": cell.get("f").is_some_and(|v| !v.is_null() && v != &Value::String(String::new())),
                }));
            }
        }
        out.push(json!({
            "day": day,
            "today": today,
            "prev": prev,
            "accum": acc,
        }));
    }
    json!({ "days": out, "mismatches": mismatches })
}

/// Normalize offshore weather/distance units (`'NE/ 14-18KNOT'` -> `'NE 14-18 kn'`).
pub fn norm_units(v: &str) -> String {
    let mut s = v.trim().replace('/', " ");
    s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    // Token-level unit normalization matching JS regexes
    let tokens: Vec<String> = s.split(' ').map(normalize_unit_token).collect();
    let mut out = tokens.join(" ");
    // Collapse `14-18 KNOTS` -> `14-18 kn`, `64 M` -> `64 m`, `5 NM` -> `5 NM`
    let words: Vec<&str> = out.split(' ').collect();
    let mut merged: Vec<String> = Vec::with_capacity(words.len());
    let mut i = 0;
    while i < words.len() {
        if i + 1 < words.len() && words[i].bytes().last().is_some_and(|b| b.is_ascii_digit()) {
            let next_u = words[i + 1].to_ascii_uppercase();
            if matches!(next_u.as_str(), "KNOT" | "KNOTS" | "KT" | "KTS" | "KN") {
                merged.push(format!("{} kn", words[i]));
                i += 2;
                continue;
            }
            if next_u == "M" {
                merged.push(format!("{} m", words[i]));
                i += 2;
                continue;
            }
            if next_u == "NM" {
                merged.push(format!("{} NM", words[i]));
                i += 2;
                continue;
            }
        }
        merged.push(words[i].to_string());
        i += 1;
    }
    out = merged.join(" ");
    // Title-case leading sea/weather word
    let sea_words = [
        "MODERATE", "SLIGHT", "ROUGH", "CALM", "SMOOTH", "FINE", "CLOUDY",
    ];
    if let Some(first_space) = out.find(' ').or(Some(out.len())) {
        let first = &out[..first_space];
        let upper = first.to_ascii_uppercase();
        if sea_words.contains(&upper.as_str()) {
            let mut title = String::with_capacity(first.len());
            let mut chars = upper.chars();
            if let Some(c0) = chars.next() {
                title.push(c0);
                title.push_str(&chars.as_str().to_ascii_lowercase());
            }
            out = format!("{title}{}", &out[first_space..]);
        }
    }
    out
}

fn normalize_unit_token(tok: &str) -> String {
    let upper = tok.to_ascii_uppercase();
    for (suf, rep) in [
        ("KNOTS", " kn"),
        ("KNOT", " kn"),
        ("KTS", " kn"),
        ("KT", " kn"),
        ("KN", " kn"),
        ("NM", " NM"),
        ("M", " m"),
    ] {
        if upper.ends_with(suf) && tok.len() > suf.len() {
            let stem = &tok[..tok.len() - suf.len()];
            if stem.bytes().last().is_some_and(|b| b.is_ascii_digit()) {
                return format!("{stem}{rep}");
            }
        }
    }
    tok.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn units_and_profile_for() {
        assert_eq!(norm_units("NE/ 14-18KNOT"), "NE 14-18 kn");
        assert_eq!(norm_units("MODERATE /1.2m"), "Moderate 1.2 m");
        assert_eq!(norm_units("64 M"), "64 m");
        assert_eq!(profile_for("C-1024-X-DPR-01.xlsx"), Some("coded"));
        assert_eq!(profile_for("P1-PL-DPR-05.xlsx"), Some("PLV-1"));
        assert_eq!(profile_for("P1-DSV-DPR-01.xlsx"), Some("DSV-0"));
        assert_eq!(profile_for("P1-DSV-DPR-02.xlsx"), Some("DSV-1"));
        assert!(open_workbook(b"bad").is_err());
    }
}
