use std::collections::HashMap;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct NamedRef {
    pub name: String,
    #[serde(rename = "ref")]
    pub formula_ref: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DefinedNameEntry {
    pub name: String,
    #[serde(rename = "ref")]
    pub formula_ref: String,
    #[serde(rename = "localSheetId")]
    pub local_sheet_id: Option<usize>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BarSpan {
    pub key: String,
    pub row: usize,
    pub col: usize,
    #[serde(rename = "colEnd")]
    pub col_end: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct OrphanNamedRef {
    pub name: String,
    #[serde(rename = "ref")]
    pub formula_ref: String,
    pub reason: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RemapNamesInput {
    pub names: Vec<NamedRef>,
    pub sheet: String,
    #[serde(rename = "oldSpans")]
    pub old_spans: Vec<BarSpan>,
    #[serde(rename = "newSpans")]
    pub new_spans: Vec<BarSpan>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RemapNamesResult {
    pub names: Vec<NamedRef>,
    pub moved: usize,
    pub kept: usize,
    pub orphans: Vec<OrphanNamedRef>,
}

fn col_idx(s: &str) -> Option<usize> {
    if s.is_empty() || s.len() > 3 || !s.bytes().all(|b| b.is_ascii_uppercase()) {
        return None;
    }
    let mut n = 0usize;
    for b in s.bytes() {
        n = n * 26 + usize::from(b - b'A') + 1;
    }
    Some(n)
}

fn col_name(mut n: usize) -> String {
    let mut chars = Vec::new();
    while n > 0 {
        let rem = (n - 1) % 26;
        chars.push((b'A' + rem as u8) as char);
        n = (n - 1) / 26;
    }
    chars.into_iter().rev().collect()
}

struct ParsedCellRef<'a> {
    sheet: String,
    prefix: &'a str,
    col_abs: &'a str,
    col: usize,
    row_abs: &'a str,
    row: usize,
}

fn parse_cell_ref(r: &str) -> Option<ParsedCellRef<'_>> {
    let bang = r.rfind('!')?;
    let sheet_part = &r[..bang];
    let cell_part = &r[bang + 1..];
    let sheet =
        if sheet_part.starts_with('\'') && sheet_part.ends_with('\'') && sheet_part.len() >= 2 {
            let inner = &sheet_part[1..sheet_part.len() - 1];
            if inner.is_empty() {
                return None;
            }
            let mut s = String::with_capacity(inner.len());
            let mut chars = inner.chars().peekable();
            while let Some(c) = chars.next() {
                if c == '\'' {
                    if chars.peek() == Some(&'\'') {
                        chars.next();
                        s.push('\'');
                    } else {
                        return None;
                    }
                } else {
                    s.push(c);
                }
            }
            s
        } else {
            if sheet_part.is_empty() || sheet_part.contains('\'') || sheet_part.contains('!') {
                return None;
            }
            sheet_part.to_string()
        };

    let mut rest = cell_part;
    let col_abs = if let Some(after) = rest.strip_prefix('$') {
        rest = after;
        "$"
    } else {
        ""
    };
    let col_len = rest.bytes().take_while(|b| b.is_ascii_uppercase()).count();
    if col_len == 0 || col_len > 3 {
        return None;
    }
    let col = col_idx(&rest[..col_len])?;
    rest = &rest[col_len..];

    let row_abs = if let Some(after) = rest.strip_prefix('$') {
        rest = after;
        "$"
    } else {
        ""
    };
    if rest.is_empty() || rest.starts_with('0') || !rest.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let row: usize = rest.parse().ok()?;
    Some(ParsedCellRef {
        sheet,
        prefix: &r[..=bang],
        col_abs,
        col,
        row_abs,
        row,
    })
}

pub fn remap_names(input: &RemapNamesInput) -> RemapNamesResult {
    let target = input.sheet.to_ascii_lowercase();
    let fresh: HashMap<&str, &BarSpan> = input
        .new_spans
        .iter()
        .map(|s| (s.key.as_str(), s))
        .collect();
    let mut out = Vec::with_capacity(input.names.len());
    let mut orphans = Vec::new();
    let mut moved = 0usize;

    for n in &input.names {
        let parsed = parse_cell_ref(&n.formula_ref);
        let old = parsed.as_ref().and_then(|p| {
            if p.sheet.to_ascii_lowercase() == target {
                input
                    .old_spans
                    .iter()
                    .find(|s| s.row == p.row && s.col <= p.col && p.col <= s.col_end)
            } else {
                None
            }
        });
        let (Some(p), Some(old_span)) = (parsed, old) else {
            out.push(n.clone());
            continue;
        };
        let Some(now) = fresh.get(old_span.key.as_str()) else {
            orphans.push(OrphanNamedRef {
                name: n.name.clone(),
                formula_ref: n.formula_ref.clone(),
                reason: "bar not written".to_string(),
            });
            out.push(n.clone());
            continue;
        };
        let new_ref = format!(
            "{}{}{}{}{}",
            p.prefix,
            p.col_abs,
            col_name(now.col),
            p.row_abs,
            now.row
        );
        if new_ref != n.formula_ref {
            moved += 1;
        }
        out.push(NamedRef {
            name: n.name.clone(),
            formula_ref: new_ref,
        });
    }

    let kept = input
        .names
        .len()
        .saturating_sub(moved)
        .saturating_sub(orphans.len());
    RemapNamesResult {
        names: out,
        moved,
        kept,
        orphans,
    }
}

fn unxml(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(pos) = rest.find('&') {
        out.push_str(&rest[..pos]);
        let after = &rest[pos + 1..];
        if let Some(semi) = after.find(';') {
            let ent = &after[..semi];
            match ent {
                "lt" => out.push('<'),
                "gt" => out.push('>'),
                "quot" => out.push('"'),
                "apos" => out.push('\''),
                "amp" => out.push('&'),
                _ => {
                    out.push('&');
                    out.push_str(ent);
                    out.push(';');
                }
            }
            rest = &after[semi + 1..];
        } else {
            out.push('&');
            rest = after;
        }
    }
    out.push_str(rest);
    out
}

fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

fn extract_attr<'a>(attrs: &'a str, key: &str) -> Option<&'a str> {
    let needle = format!("{key}=\"");
    let mut start = 0usize;
    while let Some(pos) = attrs[start..].find(&needle) {
        let abs = start + pos;
        let boundary_ok = abs == 0
            || !attrs.as_bytes()[abs - 1].is_ascii_alphanumeric()
                && attrs.as_bytes()[abs - 1] != b'_';
        if boundary_ok {
            let val_start = abs + needle.len();
            let val_end = attrs[val_start..].find('"')?;
            return Some(&attrs[val_start..val_start + val_end]);
        }
        start = abs + 1;
    }
    None
}

pub fn parse_defined_names(wb: &str) -> Vec<DefinedNameEntry> {
    let mut out = Vec::new();
    let mut pos = 0usize;
    while let Some(rel) = wb[pos..].find("<definedName") {
        let start = pos + rel;
        let after_tag = start + "<definedName".len();
        if let Some(&b) = wb.as_bytes().get(after_tag)
            && (b.is_ascii_alphanumeric() || b == b'_')
        {
            pos = after_tag;
            continue;
        }
        let Some(gt_rel) = wb[after_tag..].find('>') else {
            break;
        };
        let gt = after_tag + gt_rel;
        let self_closing = gt > after_tag && wb.as_bytes()[gt - 1] == b'/';
        let attrs = if self_closing {
            &wb[after_tag..gt - 1]
        } else {
            &wb[after_tag..gt]
        };
        let (body, next_pos) = if self_closing {
            ("", gt + 1)
        } else if let Some(end_rel) = wb[gt + 1..].find("</definedName>") {
            let end = gt + 1 + end_rel;
            (&wb[gt + 1..end], end + "</definedName>".len())
        } else {
            break;
        };
        let name = extract_attr(attrs, "name").map(unxml).unwrap_or_default();
        let local_sheet_id = extract_attr(attrs, "localSheetId").and_then(|v| v.parse().ok());
        out.push(DefinedNameEntry {
            name,
            formula_ref: unxml(body),
            local_sheet_id,
        });
        pos = next_pos;
    }
    out
}

pub fn patch_workbook_xml(wb: &str, refs: &[Option<&str>]) -> String {
    let mut out = String::with_capacity(wb.len() + 64);
    let mut pos = 0usize;
    let mut k = 0usize;

    while let Some(rel) = wb[pos..].find("<definedName") {
        let start = pos + rel;
        let after_tag = start + "<definedName".len();
        if let Some(&b) = wb.as_bytes().get(after_tag)
            && (b.is_ascii_alphanumeric() || b == b'_')
        {
            out.push_str(&wb[pos..after_tag]);
            pos = after_tag;
            continue;
        }
        let Some(gt_rel) = wb[after_tag..].find('>') else {
            break;
        };
        let gt = after_tag + gt_rel;
        let self_closing = gt > after_tag && wb.as_bytes()[gt - 1] == b'/';
        let (attrs, next_pos) = if self_closing {
            (&wb[after_tag..gt - 1], gt + 1)
        } else if let Some(end_rel) = wb[gt + 1..].find("</definedName>") {
            let end = gt + 1 + end_rel;
            (&wb[after_tag..gt], end + "</definedName>".len())
        } else {
            break;
        };
        out.push_str(&wb[pos..start]);
        let repl = refs.get(k).copied().flatten();
        k += 1;
        if let Some(r) = repl {
            out.push_str("<definedName");
            out.push_str(attrs);
            out.push('>');
            out.push_str(&xml_escape(r));
            out.push_str("</definedName>");
        } else {
            out.push_str(&wb[start..next_pos]);
        }
        pos = next_pos;
    }
    out.push_str(&wb[pos..]);

    if let Some(cp_pos) = out.find("<calcPr") {
        let after = cp_pos + "<calcPr".len();
        let boundary = out
            .as_bytes()
            .get(after)
            .map(|b| !b.is_ascii_alphanumeric() && *b != b'_')
            .unwrap_or(true);
        if boundary && let Some(gt_rel) = out[after..].find('>') {
            let gt = after + gt_rel;
            let self_close = gt > after && out.as_bytes()[gt - 1] == b'/';
            let attr_slice = if self_close {
                &out[after..gt - 1]
            } else {
                &out[after..gt]
            };
            let cleaned = strip_attr(attr_slice, "fullCalcOnLoad");
            let sl = if self_close { "/" } else { "" };
            let replacement = format!("<calcPr{cleaned} fullCalcOnLoad=\"1\"{sl}>");
            out.replace_range(cp_pos..=gt, &replacement);
            return out;
        }
    }
    if let Some(idx) = out.find("</definedNames>") {
        let end = idx + "</definedNames>".len();
        out.insert_str(end, "<calcPr fullCalcOnLoad=\"1\"/>");
    } else if let Some(idx) = out.find("</sheets>") {
        let end = idx + "</sheets>".len();
        out.insert_str(end, "<calcPr fullCalcOnLoad=\"1\"/>");
    }
    out
}

fn strip_attr(attrs: &str, key: &str) -> String {
    let needle = format!("{key}=\"");
    if let Some(pos) = attrs.find(&needle) {
        let val_start = pos + needle.len();
        if let Some(val_end) = attrs[val_start..].find('"') {
            let cut_start = attrs[..pos].trim_end_matches([' ', '\t']).len();
            let cut_end = val_start + val_end + 1;
            return format!("{}{}", &attrs[..cut_start], &attrs[cut_end..]);
        }
    }
    attrs.to_string()
}
