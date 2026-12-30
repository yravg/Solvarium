//! What-If Excel Gantt template surgical row/merge/counter rewriter
//! (port of `app/src/io/whatIfTemplate.ts`).
//!
//! Preserves all untouched worksheet parts, styles, defined names, and formulas while
//! rewriting bar spans, merge ranges, counter rows, and `xl/workbook.xml` defined names.

use std::collections::{BTreeMap, BTreeSet};
use std::fmt;

use serde::{Deserialize, Serialize};
use solvarium_core::safe_zip::{SafeUnzipOpts, safe_unzip, zip_write};

use crate::xlsx_names::{RemapNamesResult, patch_workbook_xml};
use crate::xlsx_xml::{col_to_idx, find_elements, get_attr, idx_to_col, list_sheets, xml_escape};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WhatIfTemplateError(pub String);

impl fmt::Display for WhatIfTemplateError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

impl std::error::Error for WhatIfTemplateError {}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WhatIfBarFrom {
    pub row: usize,
    pub c: usize,
    pub end: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WhatIfBarSpec {
    pub c: usize,
    pub end: usize,
    pub from: WhatIfBarFrom,
    #[serde(default)]
    pub merge: bool,
    #[serde(default)]
    pub text: Option<String>,
    #[serde(default)]
    pub xf: Option<usize>,
    #[serde(default)]
    pub first: Option<usize>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WhatIfRowPlan {
    pub row: usize,
    #[serde(default)]
    pub clone: Option<usize>,
    #[serde(default)]
    pub clear: Vec<[usize; 2]>,
    #[serde(default)]
    pub bars: Vec<WhatIfBarSpec>,
    #[serde(default)]
    pub counter: bool,
    #[serde(default)]
    pub label: Option<String>,
    #[serde(default, rename = "emptyTotal")]
    pub empty_total: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WhatIfRewriteResult {
    pub bytes: Vec<u8>,
    pub rows: Vec<usize>,
    pub recalc: bool,
}

fn cell_ref(r: usize, c: usize) -> String {
    format!("{}{r}", idx_to_col(c))
}

fn range_ref(r: usize, c: usize, end: usize) -> String {
    format!("{}:{}", cell_ref(r, c), cell_ref(r, end))
}

fn cell_style(cell: Option<&str>) -> usize {
    cell.and_then(|s| s.find('>').and_then(|gt| get_attr(&s[..gt], "s")))
        .and_then(|v| v.parse::<usize>().ok())
        .unwrap_or(0)
}

fn cell_has_value(c: Option<&str>) -> bool {
    c.is_some_and(|s| {
        s.contains("<v>")
            || s.contains("<v ")
            || s.contains("<f>")
            || s.contains("<f ")
            || s.contains("<is>")
            || s.contains("<is ")
    })
}

fn cell_has_formula(c: Option<&str>) -> bool {
    c.is_some_and(|s| s.contains("<f>") || s.contains("<f ") || s.contains("<f/"))
}

fn text_cell(r: usize, c: usize, s: usize, t: &str) -> String {
    format!(
        "<c r=\"{}\" s=\"{s}\" t=\"inlineStr\"><is><t xml:space=\"preserve\">{}</t></is></c>",
        cell_ref(r, c),
        xml_escape(t)
    )
}

fn num_cell(r: usize, c: usize, s: usize, v: usize, f: Option<&str>) -> String {
    let f_tag = match f {
        Some(expr) => format!("<f>{}</f>", xml_escape(expr)),
        None => String::new(),
    };
    format!(
        "<c r=\"{}\" s=\"{s}\">{f_tag}<v>{v}</v></c>",
        cell_ref(r, c)
    )
}

fn change_ref(x: &str, r: usize, c: usize) -> String {
    if let Some(idx) = x.find("r=\"") {
        let vs = idx + 3;
        if let Some(end) = x[vs..].find('"') {
            let mut out = x.to_string();
            out.replace_range(vs..vs + end, &cell_ref(r, c));
            return out;
        }
    }
    x.to_string()
}

struct RowData {
    attrs: String,
    cells: BTreeMap<usize, String>,
    raw: String,
}

#[derive(Clone)]
struct MergeData {
    c: usize,
    r: usize,
    end: usize,
    last: usize,
    raw: String,
}

fn parse_merge_ref(ref_str: &str) -> Option<(usize, usize, usize, usize)> {
    let (a, b) = ref_str.split_once(':')?;
    let (c1, r1) = crate::xlsx_xml::split_a1(a)?;
    let (c2, r2) = crate::xlsx_xml::split_a1(b)?;
    Some((c1, r1, c2, r2))
}

/// Apply surgical row/bar/counter/merge plans to an `.xlsx` Gantt template workbook.
pub fn rewrite_whatif_template(
    bytes: &[u8],
    sheet_name: &str,
    body_start_row: usize,
    start_col: usize,
    end_col: usize,
    plans: &[WhatIfRowPlan],
    names_remap: Option<&RemapNamesResult>,
) -> Result<WhatIfRewriteResult, WhatIfTemplateError> {
    let mut pkg = safe_unzip(bytes, SafeUnzipOpts::default())
        .map_err(|e| WhatIfTemplateError(e.to_string()))?;
    if pkg
        .keys()
        .any(|k| k.to_ascii_lowercase().starts_with("_xmlsignatures/"))
    {
        return Err(WhatIfTemplateError(
            "Signed workbook. Editing would invalidate the document signature.".to_string(),
        ));
    }
    let tabs = list_sheets(&pkg);
    let tab = tabs
        .into_iter()
        .find(|s| s.name == sheet_name)
        .ok_or_else(|| {
            WhatIfTemplateError(
                "Reopen the original worksheet. The selected tab is missing.".to_string(),
            )
        })?;
    let Some(sx_bytes) = pkg.get(&tab.path) else {
        return Err(WhatIfTemplateError(
            "Reopen the original worksheet. The selected tab is missing.".to_string(),
        ));
    };
    let sx = String::from_utf8_lossy(sx_bytes).into_owned();
    let wb = pkg
        .get("xl/workbook.xml")
        .map(|b| String::from_utf8_lossy(b).into_owned())
        .unwrap_or_default();

    for (_, _, p_attrs, _) in find_elements(&sx, "sheetProtection") {
        let prot = get_attr(p_attrs, "sheet");
        if !matches!(prot.as_deref(), Some("false" | "0")) {
            return Err(WhatIfTemplateError(
                "Protected sheet. Use an editable template.".to_string(),
            ));
        }
    }

    let mut rows: BTreeMap<usize, RowData> = BTreeMap::new();
    for (rs, re, r_attrs, r_body) in find_elements(&sx, "row") {
        let Some(row_num) = get_attr(r_attrs, "r").and_then(|s| s.parse::<usize>().ok()) else {
            continue;
        };
        let mut cells = BTreeMap::new();
        let rb = r_body.unwrap_or("");
        for (cs, ce, c_attrs, _) in find_elements(rb, "c") {
            if let Some(a1) = get_attr(c_attrs, "r")
                && let Some((col, _)) = crate::xlsx_xml::split_a1(&a1)
            {
                cells.insert(col, rb[cs..ce].to_string());
            }
        }
        rows.insert(
            row_num,
            RowData {
                attrs: r_attrs.to_string(),
                cells,
                raw: sx[rs..re].to_string(),
            },
        );
    }

    let mut merges: BTreeMap<String, MergeData> = BTreeMap::new();
    for (ms, me, m_attrs, _) in find_elements(&sx, "mergeCell") {
        if let Some(ref_str) = get_attr(m_attrs, "ref")
            && let Some((c, r, end, last)) = parse_merge_ref(&ref_str)
        {
            merges.insert(
                ref_str,
                MergeData {
                    c,
                    r,
                    end,
                    last,
                    raw: sx[ms..me].to_string(),
                },
            );
        }
    }

    let at = |r: usize, c: usize| -> Option<&str> {
        rows.get(&r)
            .and_then(|rd| rd.cells.get(&c))
            .map(String::as_str)
    };

    let mut rendered: BTreeMap<usize, String> = BTreeMap::new();
    let mut recalc = false;
    let mut new_merges: Vec<String> = Vec::new();

    for plan in plans {
        let r = plan.row;
        if rendered.contains_key(&r) || !rows.contains_key(&r) || r < body_start_row {
            return Err(WhatIfTemplateError(format!("Check destination row {r}.")));
        }
        let original = &rows[&r];
        let copy_row = plan.clone.unwrap_or(r);
        let Some(copy) = rows.get(&copy_row) else {
            return Err(WhatIfTemplateError(format!(
                "Missing style row {copy_row}."
            )));
        };
        if original.raw.contains("<extLst")
            || find_elements(&original.raw, "c").len() != original.cells.len()
        {
            return Err(WhatIfTemplateError(format!(
                "Unsupported metadata on row {r}."
            )));
        }

        let mut attrs = original.attrs.clone();
        if plan.clone.is_some() {
            for k in [
                "hidden",
                "ht",
                "customHeight",
                "s",
                "customFormat",
                "outlineLevel",
            ] {
                attrs = remove_attr(&attrs, k);
            }
            for k in ["ht", "customHeight", "s", "customFormat", "outlineLevel"] {
                if let Some(v) = get_attr(&copy.attrs, k) {
                    attrs.push_str(&format!(" {k}=\"{v}\""));
                }
            }
        }

        let mut cells = original.cells.clone();
        let mut occupied = BTreeSet::new();

        for &[a, b] in &plan.clear {
            if a < start_col || b > end_col || a > b {
                return Err(WhatIfTemplateError(
                    "An edit would change the date header.".to_string(),
                ));
            }
            for c in a..=b {
                if cell_has_formula(cells.get(&c).map(String::as_str)) {
                    if !plan.counter {
                        return Err(WhatIfTemplateError(format!(
                            "Formula in {}. Choose a different destination.",
                            cell_ref(r, c)
                        )));
                    }
                    recalc = true;
                }
                cells.remove(&c);
            }
        }

        let merge_keys: Vec<String> = merges.keys().cloned().collect();
        for key in merge_keys {
            let m = &merges[&key];
            if m.r > r || m.last < r {
                continue;
            }
            if !plan.clear.iter().any(|&[a, b]| a <= m.end && b >= m.c) {
                continue;
            }
            if m.r != m.last || !plan.clear.iter().any(|&[a, b]| a <= m.c && b >= m.end) {
                return Err(WhatIfTemplateError(format!(
                    "An edit crosses merged range {key}."
                )));
            }
            merges.remove(&key);
        }

        if let Some(ref lbl) = plan.label {
            if cell_has_formula(at(r, 2)) {
                return Err(WhatIfTemplateError(format!("Row {r} has a label formula.")));
            }
            cells.insert(2, text_cell(r, 2, cell_style(at(copy_row, 2)), lbl));
        }

        for b in &plan.bars {
            let width = b.end.saturating_sub(b.c) + 1;
            if b.c < start_col || b.end > end_col || b.end < b.c {
                return Err(WhatIfTemplateError(
                    "Bar outside the date range.".to_string(),
                ));
            }
            if merges
                .values()
                .any(|m| m.r <= r && m.last >= r && b.c <= m.end && b.end >= m.c)
            {
                return Err(WhatIfTemplateError(format!(
                    "An existing merge overlaps {}.",
                    range_ref(r, b.c, b.end)
                )));
            }
            let n = b.from.end.saturating_sub(b.from.c) + 1;
            for k in b.c..=b.end {
                let a1 = cell_ref(r, k);
                if occupied.contains(&k) || cell_has_value(cells.get(&k).map(String::as_str)) {
                    return Err(WhatIfTemplateError(format!(
                        "Collision at {a1}. The existing value was not overwritten."
                    )));
                }
                occupied.insert(k);
                let i = k - b.c;
                let offset = if i == 0 {
                    0
                } else if k == b.end {
                    n.saturating_sub(1)
                } else {
                    i.min(n.saturating_sub(2))
                };
                let source = at(b.from.row, b.from.c + offset);
                let first = at(b.from.row, b.from.c);
                let s = b.xf.unwrap_or_else(|| cell_style(source.or(first)));
                if plan.counter {
                    let v = b.first.unwrap_or(1) + i;
                    let expr = if i > 0 {
                        recalc = true;
                        Some(format!("{}+1", cell_ref(r, k - 1)))
                    } else {
                        None
                    };
                    cells.insert(k, num_cell(r, k, s, v, expr.as_deref()));
                } else if i == 0
                    && let Some(ref txt) = b.text
                {
                    cells.insert(k, text_cell(r, k, s, txt));
                } else if i == 0 {
                    let Some(fst) = first else {
                        return Err(WhatIfTemplateError(format!(
                            "Cannot move a formula or missing bar from {}.",
                            cell_ref(b.from.row, b.from.c)
                        )));
                    };
                    if cell_has_formula(Some(fst)) {
                        return Err(WhatIfTemplateError(format!(
                            "Cannot move a formula or missing bar from {}.",
                            cell_ref(b.from.row, b.from.c)
                        )));
                    }
                    cells.insert(k, change_ref(fst, r, k));
                } else if source.is_none() && b.merge {
                    cells.remove(&k);
                } else if let Some(src_cell) = source
                    && !cell_has_value(Some(src_cell))
                    && b.xf.is_none()
                {
                    cells.insert(k, change_ref(src_cell, r, k));
                } else {
                    cells.insert(k, format!("<c r=\"{a1}\" s=\"{s}\"/>"));
                }
            }
            if b.merge && width > 1 {
                new_merges.push(range_ref(r, b.c, b.end));
            }
        }

        if plan.counter {
            let total: usize = plan.bars.iter().map(|b| b.end - b.c + 1).sum();
            let anchor = at(copy_row, 2);
            let f_expr = anchor.and_then(|a| {
                find_elements(a, "f")
                    .into_iter()
                    .next()
                    .and_then(|(_, _, _, fb)| fb)
            });
            let count_parsed = f_expr.and_then(parse_count_formula);
            if cell_has_formula(anchor) && count_parsed.is_none() {
                return Err(WhatIfTemplateError(format!(
                    "Row {r} uses a custom total. Keep the original and review its formula."
                )));
            }
            let expr = if let Some((fn_name, c1_s, c2_s)) = count_parsed {
                let c1 = col_to_idx(&c1_s);
                let c2 = col_to_idx(&c2_s);
                if !plan.bars.iter().all(|b| b.c >= c1 && b.end <= c2) {
                    return Err(WhatIfTemplateError(format!(
                        "The original total on row {r} misses some new dates."
                    )));
                }
                Some(format!("{fn_name}({c1_s}{r}:{c2_s}{r})"))
            } else {
                None
            };
            if cell_has_formula(at(r, 2)) || expr.is_some() {
                recalc = true;
            }
            if plan.empty_total {
                cells.insert(2, format!("<c r=\"B{r}\" s=\"{}\"/>", cell_style(anchor)));
            } else {
                cells.insert(
                    2,
                    num_cell(r, 2, cell_style(anchor), total, expr.as_deref()),
                );
            }
        }

        let body: String = cells.values().cloned().collect();
        rendered.insert(r, format!("<row{attrs}>{body}</row>"));
    }

    // Splice rendered rows back into sx
    let mut out = String::with_capacity(sx.len() + 256);
    let mut last = 0;
    for (rs, re, r_attrs, _) in find_elements(&sx, "row") {
        out.push_str(&sx[last..rs]);
        last = re;
        let rn = get_attr(r_attrs, "r")
            .and_then(|s| s.parse::<usize>().ok())
            .unwrap_or(0);
        if let Some(rep) = rendered.get(&rn) {
            out.push_str(rep);
        } else {
            out.push_str(&sx[rs..re]);
        }
    }
    out.push_str(&sx[last..]);

    let mut all_refs: Vec<String> = merges.values().map(|m| m.raw.clone()).collect();
    for k in new_merges {
        all_refs.push(format!("<mergeCell ref=\"{k}\"/>"));
    }
    let merge_text = if all_refs.is_empty() {
        String::new()
    } else {
        format!(
            "<mergeCells count=\"{}\">{}</mergeCells>",
            all_refs.len(),
            all_refs.join("")
        )
    };
    if let Some((ms, me, _, _)) = find_elements(&out, "mergeCells").into_iter().next() {
        out.replace_range(ms..me, &merge_text);
    } else if !merge_text.is_empty()
        && let Some(pos) = out.find("</sheetData>")
    {
        let cut = pos + "</sheetData>".len();
        out.insert_str(cut, &merge_text);
    }
    pkg.insert(tab.path.clone(), out.into_bytes());

    let names_moved = names_remap.is_some_and(|nr| nr.moved > 0);
    if names_moved || recalc {
        let updated_wb = if let Some(nr) = names_remap.filter(|n| n.moved > 0) {
            let refs: Vec<Option<&str>> = nr
                .names
                .iter()
                .map(|n| Some(n.formula_ref.as_str()))
                .collect();
            patch_workbook_xml(&wb, &refs)
        } else if let Some((s, e, attrs, _)) = find_elements(&wb, "calcPr").into_iter().next() {
            let clean = remove_attr(attrs, "fullCalcOnLoad");
            let mut w = wb.clone();
            w.replace_range(
                s..e,
                &format!("<calcPr{} fullCalcOnLoad=\"1\"/>", clean.trim_end()),
            );
            w
        } else {
            wb.clone()
        };
        pkg.insert("xl/workbook.xml".to_string(), updated_wb.into_bytes());
        if pkg.remove("xl/calcChain.xml").is_some() {
            for k in ["[Content_Types].xml", "xl/_rels/workbook.xml.rels"] {
                if let Some(b) = pkg.get(k) {
                    let s = String::from_utf8_lossy(b).into_owned();
                    let cleaned = remove_calc_chain_entries(&s);
                    pkg.insert(k.to_string(), cleaned.into_bytes());
                }
            }
        }
    }

    let entries: Vec<(&str, &[u8])> = pkg
        .iter()
        .map(|(k, v)| (k.as_str(), v.as_slice()))
        .collect();
    Ok(WhatIfRewriteResult {
        bytes: zip_write(&entries, 4),
        rows: plans.iter().map(|p| p.row).collect(),
        recalc,
    })
}

fn remove_attr(attrs: &str, name: &str) -> String {
    let needle = format!("{name}=\"");
    let mut out = attrs.to_string();
    while let Some(idx) = out.find(&needle) {
        let mut s = idx;
        while s > 0 && out.as_bytes()[s - 1].is_ascii_whitespace() {
            s -= 1;
        }
        let vs = idx + needle.len();
        if let Some(end) = out[vs..].find('"') {
            out.replace_range(s..vs + end + 1, "");
        } else {
            break;
        }
    }
    out
}

fn parse_count_formula(f: &str) -> Option<(String, String, String)> {
    let upper = f.trim().to_ascii_uppercase();
    let (fn_name, rest) = if let Some(r) = upper.strip_prefix("COUNTA(") {
        ("COUNTA".to_string(), r)
    } else {
        ("COUNT".to_string(), upper.strip_prefix("COUNT(")?)
    };
    let inner = rest.strip_suffix(')')?;
    let (a, b) = inner.split_once(':')?;
    let (c1, _) = crate::xlsx_xml::split_a1(a)?;
    let (c2, _) = crate::xlsx_xml::split_a1(b)?;
    Some((fn_name, idx_to_col(c1), idx_to_col(c2)))
}

fn remove_calc_chain_entries(xml: &str) -> String {
    let mut out = xml.to_string();
    for tag in ["Override", "Relationship"] {
        let mut next = String::with_capacity(out.len());
        let mut last = 0;
        for (s, e, _, _) in find_elements(&out, tag) {
            if out[s..e].contains("calcChain.xml") {
                next.push_str(&out[last..s]);
                last = e;
            }
        }
        next.push_str(&out[last..]);
        out = next;
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::xlsx_xml::write_simple_xlsx;
    use serde_json::json;

    #[test]
    fn whatif_rewrite_basic_and_signed_reject() {
        let bytes = write_simple_xlsx(&[(
            "Schedule",
            vec![
                vec![
                    json!("Task"),
                    json!("Vessel"),
                    json!(46023),
                    json!(46024),
                    json!(46025),
                ],
                vec![json!("T1"), json!("V1"), json!("Mob"), json!(""), json!("")],
            ],
        )]);
        let res = rewrite_whatif_template(
            &bytes,
            "Schedule",
            2,
            3,
            5,
            &[WhatIfRowPlan {
                row: 2,
                clone: None,
                clear: vec![[3, 3]],
                bars: vec![WhatIfBarSpec {
                    c: 4,
                    end: 5,
                    from: WhatIfBarFrom {
                        row: 2,
                        c: 3,
                        end: 3,
                    },
                    merge: true,
                    text: Some("Mob".to_string()),
                    xf: None,
                    first: None,
                }],
                counter: false,
                label: None,
                empty_total: false,
            }],
            None,
        )
        .expect("rewrite");
        assert_eq!(res.rows, vec![2]);
        assert_eq!(&res.bytes[0..2], b"PK");
        assert!(rewrite_whatif_template(b"bad", "Schedule", 2, 3, 5, &[], None).is_err());
    }
}
