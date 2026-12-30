use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ParsedRptSuccess {
    pub ok: bool,
    pub name: String,
    pub area: String,
    pub columns: Vec<String>,
    #[serde(rename = "groupBy")]
    pub group_by: String,
    #[serde(rename = "sortBy")]
    pub sort_by: String,
    #[serde(rename = "filterSummary")]
    pub filter_summary: String,
    #[serde(rename = "rawFields")]
    pub raw_fields: Vec<String>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ParsedRptError {
    pub ok: bool,
    pub error: String,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum ParsedRptResult {
    Ok(ParsedRptSuccess),
    Err(ParsedRptError),
}

fn map_field(lower: &str) -> Option<&'static str> {
    match lower {
        "task_code" => Some("id"),
        "task_name" => Some("name"),
        "target_drtn_hr_cnt" => Some("dur"),
        "remain_drtn_hr_cnt" => Some("remain"),
        "target_start_date" => Some("start"),
        "target_end_date" => Some("finish"),
        "early_start_date" => Some("es"),
        "early_end_date" => Some("ef"),
        "late_start_date" => Some("ls"),
        "late_end_date" => Some("lf"),
        "total_float_hr_cnt" => Some("tf"),
        "free_float_hr_cnt" => Some("ff"),
        "status_code" => Some("status"),
        "wbs_id" | "wbs_name" => Some("wbs"),
        "rsrc_short_name" => Some("resource"),
        "target_qty" => Some("budgetedUnits"),
        "act_reg_qty" => Some("actualUnits"),
        "remain_qty" => Some("remainingUnits"),
        _ => None,
    }
}

fn strip_quotes(s: &str) -> String {
    let t = s.trim();
    if t.len() >= 2
        && ((t.starts_with('"') && t.ends_with('"')) || (t.starts_with('\'') && t.ends_with('\'')))
    {
        t[1..t.len() - 1].to_string()
    } else {
        t.to_string()
    }
}

fn match_key_val<'a>(line: &'a str, keys: &[&str]) -> Option<&'a str> {
    let upper = line.to_ascii_uppercase();
    for &k in keys {
        if let Some(rest_upper) = upper.strip_prefix(k) {
            let rest = &line[k.len()..];
            if rest_upper.is_empty() {
                continue;
            }
            let trimmed_start = rest.trim_start();
            if let Some(after_sep) = trimmed_start
                .strip_prefix('=')
                .or_else(|| trimmed_start.strip_prefix(':'))
            {
                let v = after_sep.trim();
                if !v.is_empty() {
                    return Some(v);
                }
            } else if rest.as_bytes()[0].is_ascii_whitespace() {
                let v = trimmed_start.trim();
                if !v.is_empty() {
                    return Some(v);
                }
            }
        }
    }
    None
}

fn extract_paren_attr<'a>(line: &'a str, tag: &str, attr: &str) -> Option<&'a str> {
    let lower = line.to_ascii_lowercase();
    let needle = format!("(0||{}(", tag.to_ascii_lowercase());
    let start = lower.find(&needle)? + needle.len();
    let close = lower[start..].find(')')?;
    let inner = &line[start..start + close];
    let inner_lower = &lower[start..start + close];
    let attr_needle = format!("{}|", attr.to_ascii_lowercase());
    let a_pos = inner_lower.find(&attr_needle)? + attr_needle.len();
    let rest = &inner[a_pos..];
    let end = rest.find('|').unwrap_or(rest.len());
    let val = &rest[..end];
    if val.is_empty() { None } else { Some(val) }
}

const DIRECTIVE_KEYS: &[&str] = &[
    "REPORT_NAME",
    "TITLE",
    "NAME",
    "SUBJECT_AREA",
    "AREA",
    "TABLE",
    "GROUP_BY",
    "GROUP",
    "SORT_BY",
    "ORDER_BY",
    "SORT",
    "FILTER",
    "WHERE",
    "COLUMNS",
    "FIELDS",
    "FIELD",
    "COLUMN",
];

fn split_rpt_lines(raw: &str) -> Vec<String> {
    let mut out = Vec::new();
    for line in raw.lines() {
        let mut cur = line;
        loop {
            let mut split_at = None;
            let bytes = cur.as_bytes();
            let mut i = 0;
            while i < bytes.len() {
                if bytes[i] == b';' {
                    let mut j = i + 1;
                    while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                        j += 1;
                    }
                    let tail_upper = cur[j..].to_ascii_uppercase();
                    if DIRECTIVE_KEYS.iter().any(|k| {
                        tail_upper.starts_with(k)
                            && tail_upper
                                .as_bytes()
                                .get(k.len())
                                .map(|b| !b.is_ascii_alphanumeric() && *b != b'_')
                                .unwrap_or(true)
                    }) {
                        split_at = Some((i, j));
                        break;
                    }
                }
                i += 1;
            }
            if let Some((semi, next)) = split_at {
                out.push(cur[..semi].to_string());
                cur = &cur[next..];
            } else {
                out.push(cur.to_string());
                break;
            }
        }
    }
    out
}

pub fn parse_rpt_text(text: &str, fallback_name: &str) -> ParsedRptResult {
    let raw = text.trim();
    if raw.is_empty() {
        return ParsedRptResult::Err(ParsedRptError {
            ok: false,
            error: "Empty report definition".to_string(),
            warnings: Vec::new(),
        });
    }

    if raw.starts_with('{') {
        match serde_json::from_str::<serde_json::Value>(raw) {
            Ok(v) => {
                let name = v
                    .get("name")
                    .or_else(|| v.get("title"))
                    .and_then(|x| x.as_str())
                    .filter(|s| !s.is_empty())
                    .unwrap_or(fallback_name)
                    .to_string();
                let area = v
                    .get("area")
                    .or_else(|| v.get("subject"))
                    .and_then(|x| x.as_str())
                    .filter(|s| !s.is_empty())
                    .unwrap_or("TASK")
                    .to_string();
                let cols_arr = v.get("columns").and_then(|x| x.as_array());
                let raw_fields: Vec<String> = cols_arr
                    .map(|a| {
                        a.iter()
                            .map(|x| {
                                x.as_str()
                                    .map(String::from)
                                    .unwrap_or_else(|| x.to_string())
                            })
                            .collect()
                    })
                    .unwrap_or_default();
                let columns = if cols_arr.is_some() {
                    raw_fields.clone()
                } else {
                    vec!["id", "name", "dur", "es", "ef", "tf"]
                        .into_iter()
                        .map(String::from)
                        .collect()
                };
                let group_by = v
                    .get("groupBy")
                    .and_then(|x| x.as_str())
                    .filter(|s| !s.is_empty())
                    .unwrap_or("wbs")
                    .to_string();
                let sort_by = v
                    .get("sortBy")
                    .and_then(|x| x.as_str())
                    .filter(|s| !s.is_empty())
                    .unwrap_or("es")
                    .to_string();
                let filter_summary = v
                    .get("filter")
                    .and_then(|x| x.as_str())
                    .unwrap_or("")
                    .to_string();
                return ParsedRptResult::Ok(ParsedRptSuccess {
                    ok: true,
                    name,
                    area,
                    columns,
                    group_by,
                    sort_by,
                    filter_summary,
                    raw_fields,
                    warnings: Vec::new(),
                });
            }
            Err(e) => {
                return ParsedRptResult::Err(ParsedRptError {
                    ok: false,
                    error: format!("Invalid JSON report: {e}"),
                    warnings: Vec::new(),
                });
            }
        }
    }

    let mut name = fallback_name.to_string();
    let mut area = "TASK".to_string();
    let mut group_by = "wbs".to_string();
    let mut sort_by = "es".to_string();
    let mut raw_fields: Vec<String> = Vec::new();
    let mut filters: Vec<String> = Vec::new();
    let mut warnings: Vec<String> = Vec::new();

    for line in split_rpt_lines(raw) {
        let t = line.trim();
        if t.is_empty() || t.starts_with('#') || t.starts_with(';') {
            continue;
        }
        if let Some(v) = match_key_val(t, &["REPORT_NAME", "TITLE", "NAME"])
            .or_else(|| extract_paren_attr(t, "Report", "name"))
        {
            name = strip_quotes(v);
            continue;
        }
        if let Some(v) = match_key_val(t, &["SUBJECT_AREA", "AREA", "TABLE"])
            .or_else(|| extract_paren_attr(t, "Section", "table"))
        {
            area = strip_quotes(v).to_ascii_uppercase();
            continue;
        }
        if let Some(v) = match_key_val(t, &["GROUP_BY", "GROUP"]) {
            group_by = strip_quotes(v);
            continue;
        }
        if let Some(v) = match_key_val(t, &["SORT_BY", "ORDER_BY", "SORT"]) {
            sort_by = strip_quotes(v);
            continue;
        }
        if let Some(v) = match_key_val(t, &["FILTER", "WHERE"]) {
            filters.push(v.trim().to_string());
            continue;
        }
        if let Some(v) = match_key_val(t, &["COLUMNS", "FIELDS"]) {
            for c in v.split([',', ';', '|', '\t']) {
                let c = c.trim();
                if !c.is_empty() {
                    raw_fields.push(c.to_string());
                }
            }
            continue;
        }
        if let Some(v) = match_key_val(t, &["FIELD", "COLUMN"]) {
            let tok = v
                .split(|c: char| c.is_ascii_whitespace() || c == ',' || c == ';')
                .next()
                .unwrap_or("")
                .trim();
            if !tok.is_empty() {
                raw_fields.push(tok.to_string());
            }
            continue;
        }
        if let Some(v) = extract_paren_attr(t, "Field", "col") {
            let tok = v.trim();
            if !tok.is_empty() {
                raw_fields.push(tok.to_string());
            }
        }
    }

    let mut mapped: Vec<String> = Vec::new();
    for f in &raw_fields {
        let k = map_field(&f.to_ascii_lowercase())
            .map(String::from)
            .unwrap_or_else(|| f.clone());
        if !mapped.contains(&k) {
            mapped.push(k);
        }
    }
    if mapped.is_empty() {
        mapped.extend(
            ["id", "name", "dur", "es", "ef", "tf"]
                .into_iter()
                .map(String::from),
        );
        warnings.push("No explicit columns found; applied default schedule columns.".to_string());
    }

    ParsedRptResult::Ok(ParsedRptSuccess {
        ok: true,
        name,
        area,
        columns: mapped,
        group_by,
        sort_by,
        filter_summary: filters.join(" AND "),
        raw_fields,
        warnings,
    })
}
