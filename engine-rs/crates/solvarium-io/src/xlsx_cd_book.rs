//! Completion-Date (CD) workbook reader & rule-engine verifier (port of `app/src/io/xlsxCdBook.ts`).
//!
//! Splits K/L/M/N formulas into top-level `+/-` terms, resolves remarks for inline constants,
//! flags cross-group borrows, and recomputes CD1/CD2 using the calendar-day CD rule engine.

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::xlsx_xml::{col_to_idx, edate_iso, idx_to_col, iso_add_days, serial_to_iso, split_a1};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CdSheetCell {
    #[serde(rename = "ref")]
    pub ref_: String,
    #[serde(default)]
    pub f: Option<String>,
    #[serde(default)]
    pub v: Value,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CdAdjRule {
    pub label: String,
    pub days: i64,
    pub unit: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CdConstant {
    pub cell: String,
    pub days: f64,
    pub id: String,
    pub named: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CdPair {
    pub cd1: Option<String>,
    pub cd2: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CdEngineOutput {
    pub cd1: Option<String>,
    pub cd2: Option<String>,
    pub terms: Vec<Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CdBookGroupResult {
    pub basis: String,
    pub ntp: String,
    pub rows: [usize; 2],
    pub platforms: Vec<String>,
    pub effective: Option<String>,
    pub chain: Option<String>,
    pub interval: Option<f64>,
    pub months: Option<i64>,
    pub book: CdPair,
    pub stated: CdPair,
    pub engine: Option<CdEngineOutput>,
    #[serde(rename = "match")]
    pub matched: Option<bool>,
    pub constants: Vec<CdConstant>,
    pub issues: Vec<String>,
}

/// Default adjustment catalogue matching `DEFAULT_ADJ` in `analysis/xlg/cdRules.ts`.
pub fn default_cd_catalogue() -> BTreeMap<String, CdAdjRule> {
    let entries = [
        ("O", "Further platform", 15, "platform"),
        ("P", "Pipeline longer than 7 km", 1, "km over 7"),
        ("Q", "Topside reuse", 7, "each"),
        ("R", "Total reuse", 14, "each"),
        ("S", "WYE / PLEM", 7, "each"),
        ("T", "Post-installed riser", 4, "each"),
        ("U", "Tie-in spool", 1, "each"),
        ("V", "Cold cut and mechanical flange", 3, "location"),
        ("W", "Stand-alone pipeline and tie-in", 1, "km"),
        ("X", "Pipeline and tie-in testing", 6, "each"),
    ];
    entries
        .into_iter()
        .map(|(k, label, days, unit)| {
            (
                k.to_string(),
                CdAdjRule {
                    label: label.to_string(),
                    days,
                    unit: unit.to_string(),
                },
            )
        })
        .collect()
}

#[derive(Debug, Clone)]
enum FormulaTerm {
    Num(i8, f64),
    Ref(i8, String),
    Range(i8, String, usize, String, usize),
}

impl FormulaTerm {
    fn sign(&self) -> i8 {
        match self {
            Self::Num(s, _) | Self::Ref(s, _) | Self::Range(s, ..) => *s,
        }
    }

    fn cells(&self) -> Vec<String> {
        match self {
            Self::Ref(_, r) => vec![r.clone()],
            Self::Range(_, c1, r1, c2, r2) => {
                let mut out = Vec::new();
                for r in *r1..=*r2 {
                    for c in col_to_idx(c1)..=col_to_idx(c2) {
                        out.push(format!("{}{r}", idx_to_col(c)));
                    }
                }
                out
            }
            Self::Num(..) => Vec::new(),
        }
    }
}

fn parse_terms(f: &str) -> Option<Vec<FormulaTerm>> {
    let src: String = f
        .strip_prefix('=')
        .unwrap_or(f)
        .chars()
        .filter(|c| !c.is_whitespace())
        .collect();
    let bytes = src.as_bytes();
    let mut out = Vec::new();
    let mut depth = 0isize;
    let mut start = 0usize;
    let mut sign: i8 = 1;

    let push_term = |t: &str, s: i8, out: &mut Vec<FormulaTerm>| -> bool {
        if !t.is_empty()
            && t.bytes().all(|b| b.is_ascii_digit() || b == b'.')
            && t.bytes().filter(|&b| b == b'.').count() <= 1
            && !t.starts_with('.')
            && !t.ends_with('.')
            && let Ok(n) = t.parse::<f64>()
        {
            out.push(FormulaTerm::Num(s, n));
            return true;
        }
        if let Some((col, row)) = split_a1(t) {
            out.push(FormulaTerm::Ref(s, format!("{}{row}", idx_to_col(col))));
            return true;
        }
        let upper = t.to_ascii_uppercase();
        if let Some(inner) = upper
            .strip_prefix("SUM(")
            .and_then(|x| x.strip_suffix(')'))
            && let Some((a, b)) = inner.split_once(':')
            && let (Some((c1, r1)), Some((c2, r2))) = (split_a1(a), split_a1(b))
        {
            out.push(FormulaTerm::Range(
                s,
                idx_to_col(c1),
                r1,
                idx_to_col(c2),
                r2,
            ));
            return true;
        }
        false
    };

    for i in 0..=bytes.len() {
        let ch = bytes.get(i).copied();
        if ch == Some(b'(') {
            depth += 1;
        } else if ch == Some(b')') {
            depth -= 1;
        }
        if i == bytes.len() || (depth == 0 && matches!(ch, Some(b'+' | b'-')) && i > 0) {
            if !push_term(&src[start..i], sign, &mut out) {
                return None;
            }
            sign = if ch == Some(b'-') { -1 } else { 1 };
            start = i + 1;
        } else if i == 0 && ch == Some(b'-') {
            sign = -1;
            start = 1;
        }
    }
    Some(out)
}

fn parse_edate_months(formula: Option<&str>) -> Option<i64> {
    let f = formula?.to_ascii_uppercase();
    let idx = f.find("EDATE(")?;
    let rest = &f[idx + 6..];
    let close = rest.find(')')?;
    let inside = &rest[..close];
    let (lhs, rhs) = inside.split_once(',')?;
    let lhs_t = lhs.trim().trim_start_matches('$');
    if !lhs_t.starts_with('D') {
        return None;
    }
    let after_d = lhs_t[1..].trim_start_matches('$');
    if after_d.is_empty() || !after_d.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    rhs.trim().parse::<i64>().ok()
}

fn find_remark_code(remarks: &[String], n_val: f64) -> Option<String> {
    let n_str = if n_val.fract() == 0.0 {
        format!("{}", n_val as i64)
    } else {
        format!("{n_val}")
    };
    for s in remarks {
        let lower = s.to_ascii_lowercase();
        let mut matched_days = false;
        let mut pos = 0;
        while let Some(rel) = lower[pos..].find(&n_str) {
            let abs = pos + rel;
            let before_ok = abs == 0
                || !(lower.as_bytes()[abs - 1].is_ascii_digit()
                    || lower.as_bytes()[abs - 1] == b'.');
            let after = &lower[abs + n_str.len()..];
            let trimmed = after.trim_start();
            let days_ok = trimmed.starts_with("day")
                && trimmed
                    .as_bytes()
                    .get(3)
                    .is_none_or(|b| *b == b's' || !b.is_ascii_alphanumeric());
            if before_ok && days_ok {
                matched_days = true;
                break;
            }
            pos = abs + 1;
        }
        if !matched_days {
            continue;
        }
        // Look for CO-N / COP-N / VO-N / INS-N / EOT-N
        for prefix in ["COP-", "EOT-", "INS-", "CO-", "VO-"] {
            if let Some(pidx) = s.find(prefix) {
                let before_ok = pidx == 0
                    || !(s.as_bytes()[pidx - 1].is_ascii_alphanumeric()
                        || s.as_bytes()[pidx - 1] == b'_');
                let rest = &s[pidx + prefix.len()..];
                let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
                if before_ok && !digits.is_empty() {
                    return Some(format!("{prefix}{digits}"));
                }
            }
        }
    }
    None
}

fn val_iso(v: Option<&Value>) -> Option<String> {
    let n = v?.as_f64()?;
    if n > 0.0 { Some(serial_to_iso(n)) } else { None }
}

fn val_nonempty(v: Option<&Value>) -> Option<&Value> {
    let val = v?;
    match val {
        Value::Null => None,
        Value::String(s) if s.is_empty() => None,
        other => Some(other),
    }
}

fn val_str(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        Value::Bool(b) => b.to_string(),
        Value::Null => String::new(),
        other => other.to_string(),
    }
}

/// Read completion-date NTP groups from sheet cells and verify against the CD rule engine.
pub fn read_cd_book(
    cells: &[CdSheetCell],
    catalogue: Option<&BTreeMap<String, CdAdjRule>>,
) -> Vec<CdBookGroupResult> {
    let default_cat = default_cd_catalogue();
    let cat = catalogue.unwrap_or(&default_cat);
    let at: BTreeMap<&str, &CdSheetCell> = cells.iter().map(|c| (c.ref_.as_str(), c)).collect();
    let get_v = |col: &str, r: usize| -> Option<&Value> {
        let key = format!("{col}{r}");
        val_nonempty(at.get(key.as_str()).map(|c| &c.v))
    };
    let get_f = |col: &str, r: usize| -> Option<String> {
        let key = format!("{col}{r}");
        at.get(key.as_str())
            .and_then(|c| c.f.clone())
            .filter(|s| !s.is_empty())
    };

    let mut row_set = BTreeSet::new();
    for c in cells {
        if let Some((_, r)) = split_a1(&c.ref_) {
            row_set.insert(r);
        }
    }

    struct RawGroup {
        basis: String,
        ntp: String,
        rows: [usize; 2],
        platforms: Vec<String>,
    }
    let mut groups: Vec<RawGroup> = Vec::new();
    let mut basis = String::new();
    let mut in_table = false;
    let mut cur_open = false;

    for r in row_set {
        if let Some(Value::String(av)) = get_v("A", r) {
            basis = av.trim().to_string();
        }
        let j = get_v("J", r);
        if let Some(Value::String(js)) = j
            && js.trim().eq_ignore_ascii_case("PLATFORM")
        {
            in_table = true;
            cur_open = false;
            continue;
        }
        if !in_table {
            cur_open = false;
            continue;
        }
        let Some(j_val) = j else {
            cur_open = false;
            continue;
        };
        if let Some(hv) = get_v("H", r) {
            groups.push(RawGroup {
                basis: basis.clone(),
                ntp: val_str(hv).trim().to_string(),
                rows: [r, r],
                platforms: Vec::new(),
            });
            cur_open = true;
        }
        if !cur_open {
            continue;
        }
        if let Some(g) = groups.last_mut() {
            g.rows[1] = r;
            g.platforms.push(val_str(j_val).trim().to_string());
        }
    }

    groups
        .into_iter()
        .map(|grp| {
            let [r1, r2] = grp.rows;
            let mut issues: Vec<String> = Vec::new();
            let mut constants: Vec<CdConstant> = Vec::new();
            let mut remarks: Vec<String> = Vec::new();
            for r in r1.saturating_sub(1)..=r2 {
                for c in ["Y", "Z"] {
                    if let Some(Value::String(rv)) = get_v(c, r) {
                        remarks.push(rv.clone());
                    }
                }
            }
            let last_row = |col: &str| -> Option<usize> {
                (r1..=r2)
                    .rev()
                    .find(|&r| get_v(col, r).is_some() || get_f(col, r).is_some())
            };
            let k_row = r1;
            let l_row = last_row("L");
            let m_row = last_row("M").map(|_| r1);
            let n_row = last_row("N");
            let months = parse_edate_months(get_f("G", r1).as_deref());
            let interval = get_v("E", r1).and_then(Value::as_f64);

            let mut out = CdBookGroupResult {
                basis: grp.basis,
                ntp: grp.ntp,
                rows: grp.rows,
                platforms: grp.platforms,
                effective: val_iso(get_v("D", r1)),
                chain: get_f("D", r1),
                interval,
                months,
                book: CdPair {
                    cd1: val_iso(get_v("K", k_row)),
                    cd2: l_row.and_then(|r| val_iso(get_v("L", r))),
                },
                stated: CdPair {
                    cd1: m_row.and_then(|r| val_iso(get_v("M", r))),
                    cd2: n_row.and_then(|r| val_iso(get_v("N", r))),
                },
                engine: None,
                matched: None,
                constants: Vec::new(),
                issues: Vec::new(),
            };

            let mut parsed: BTreeMap<&str, Vec<FormulaTerm>> = BTreeMap::new();
            for (col, r_opt) in [
                ("K", Some(k_row)),
                ("L", l_row),
                ("M", m_row),
                ("N", n_row),
            ] {
                let Some(r) = r_opt else { continue };
                let Some(fx) = get_f(col, r) else { continue };
                let Some(ts) = parse_terms(&fx) else {
                    issues.push(format!("{col}{r}: formula not split ({fx})"));
                    continue;
                };
                for t in &ts {
                    match t {
                        FormulaTerm::Num(s, n) => {
                            let days = (*s as f64) * (*n);
                            let named_code = find_remark_code(&remarks, *n);
                            let id = match &named_code {
                                Some(code) => code.clone(),
                                None => {
                                    let d_str = if days.fract() == 0.0 {
                                        format!("{}", days as i64)
                                    } else {
                                        format!("{days}")
                                    };
                                    format!(
                                        "{col}{r} {}{d_str}",
                                        if days > 0.0 { "+" } else { "" }
                                    )
                                }
                            };
                            constants.push(CdConstant {
                                cell: format!("{col}{r}"),
                                days,
                                id,
                                named: named_code.is_some(),
                            });
                        }
                        _ => {
                            for cref in t.cells() {
                                if let Some((_, cr)) = split_a1(&cref)
                                    && (cr < r1 || cr > r2)
                                {
                                    issues.push(format!("{col}{r} borrows {cref}"));
                                }
                            }
                        }
                    }
                }
                parsed.insert(col, ts);
            }

            if out.months.is_none() {
                issues.push(format!("G{r1}: no EDATE(D, months)"));
            }
            let blocked = issues
                .iter()
                .any(|s| s.starts_with('K') || s.starts_with('L') || s.starts_with('G'));
            if blocked || !parsed.contains_key("K") || out.effective.is_none() {
                out.constants = constants;
                out.issues = issues;
                return out;
            }

            let adj_cols = "OPQRSTUVWX";
            let mut collect_items =
                |ts: &[FormulaTerm], anchor: &str, cd: &str| -> Option<Vec<(String, i64, String)>> {
                    let mut list = Vec::new();
                    for t in ts {
                        if matches!(t, FormulaTerm::Num(..)) {
                            continue;
                        }
                        for cref in t.cells() {
                            if cref == anchor {
                                continue;
                            }
                            let (ci, row) = split_a1(&cref)?;
                            let col_s = idx_to_col(ci);
                            if !adj_cols.contains(&col_s) || col_s.len() != 1 {
                                issues.push(format!("{cd} {cref}: not an adjustment column"));
                                return None;
                            }
                            let Some(dv) = get_v(&col_s, row) else {
                                continue;
                            };
                            let days = dv.as_f64().unwrap_or(0.0);
                            if days == 0.0 {
                                continue;
                            }
                            let per = cat.get(&col_s).map(|r| r.days as f64);
                            let qty = per
                                .filter(|&p| p != 0.0)
                                .map(|p| ((t.sign() as f64) * days) / p)
                                .unwrap_or(f64::NAN);
                            if !qty.is_finite() || qty.fract() != 0.0 {
                                let per_str = per
                                    .map(|p| format!("{}", p as i64))
                                    .unwrap_or_else(|| "undefined".to_string());
                                issues.push(format!(
                                    "{cd} {cref}: {} d is not a whole number of {col_s} units ({per_str} d)",
                                    if days.fract() == 0.0 {
                                        format!("{}", days as i64)
                                    } else {
                                        format!("{days}")
                                    }
                                ));
                                return None;
                            }
                            let plat = get_v("J", row)
                                .map(|x| val_str(x).trim().to_string())
                                .unwrap_or_default();
                            list.push((col_s, qty as i64, plat));
                        }
                    }
                    Some(list)
                };

            let first = collect_items(&parsed["K"], &format!("G{r1}"), "CD1");
            let further = match parsed.get("L") {
                Some(ts) => collect_items(ts, &format!("K{k_row}"), "CD2"),
                None => Some(Vec::new()),
            };
            let (Some(first_items), Some(further_items)) = (first, further) else {
                out.constants = constants;
                out.issues = issues;
                return out;
            };

            let (Some(eff), Some(eff_months)) = (out.effective.as_deref(), out.months) else {
                out.constants = constants;
                out.issues = issues;
                return out;
            };
            let base = match edate_iso(eff, eff_months) {
                Ok(b) => b,
                Err(err) => {
                    issues.push(err);
                    out.constants = constants;
                    out.issues = issues;
                    return out;
                }
            };

            let mut terms = Vec::new();
            let mut sum1 = 0i64;
            for (code, qty, platform) in first_items {
                let Some(rule) = cat.get(&code) else {
                    issues.push(format!("unknown adjustment code: {code}"));
                    out.constants = constants;
                    out.issues = issues;
                    return out;
                };
                let days = qty * rule.days;
                sum1 += days;
                terms.push(json!({
                    "cd": "CD1",
                    "label": rule.label,
                    "platform": platform,
                    "code": code,
                    "qty": qty,
                    "days": days,
                    "counted": true,
                }));
            }
            for c in constants.iter().filter(|c| c.cell.starts_with('K')) {
                if c.days.fract() != 0.0 {
                    issues.push(format!("{} days: not a whole number: {}", c.id, c.days));
                    out.constants = constants;
                    out.issues = issues;
                    return out;
                }
                let d = c.days as i64;
                sum1 += d;
                terms.push(json!({
                    "cd": "CD1",
                    "label": c.id,
                    "platform": "",
                    "code": "EXT",
                    "qty": 1,
                    "days": d,
                    "status": "approved",
                    "counted": true,
                }));
            }

            let mut sum2 = 0i64;
            for (code, qty, platform) in further_items {
                let Some(rule) = cat.get(&code) else {
                    issues.push(format!("unknown adjustment code: {code}"));
                    out.constants = constants;
                    out.issues = issues;
                    return out;
                };
                let days = qty * rule.days;
                sum2 += days;
                terms.push(json!({
                    "cd": "CD2",
                    "label": rule.label,
                    "platform": platform,
                    "code": code,
                    "qty": qty,
                    "days": days,
                    "counted": true,
                }));
            }
            for c in constants.iter().filter(|c| c.cell.starts_with('L')) {
                if c.days.fract() != 0.0 {
                    issues.push(format!("{} days: not a whole number: {}", c.id, c.days));
                    out.constants = constants;
                    out.issues = issues;
                    return out;
                }
                let d = c.days as i64;
                sum2 += d;
                terms.push(json!({
                    "cd": "CD2",
                    "label": c.id,
                    "platform": "",
                    "code": "EXT",
                    "qty": 1,
                    "days": d,
                    "status": "approved",
                    "counted": true,
                }));
            }

            let cd1 = iso_add_days(&base, sum1).unwrap_or_default();
            let cd2_val = iso_add_days(&cd1, sum2).unwrap_or_default();
            let has_l = parsed.contains_key("L");
            let matched =
                Some(cd1.as_str()) == out.book.cd1.as_deref() && (!has_l || Some(cd2_val.as_str()) == out.book.cd2.as_deref());

            out.engine = Some(CdEngineOutput {
                cd1: Some(cd1),
                cd2: if has_l { Some(cd2_val) } else { None },
                terms,
            });
            out.matched = Some(matched);
            out.constants = constants;
            out.issues = issues;
            out
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cd_book_basic_group() {
        let cells: Vec<CdSheetCell> = serde_json::from_value(json!([
            { "ref": "A1", "v": "Option 2 Base" },
            { "ref": "J2", "v": "PLATFORM" },
            { "ref": "D3", "v": 46023 },
            { "ref": "G3", "f": "EDATE(D3, 12)", "v": 46388 },
            { "ref": "H3", "v": "NTP-01" },
            { "ref": "J3", "v": "PLAT-A" },
            { "ref": "K3", "f": "G3+Q3+5", "v": 46400 },
            { "ref": "Q3", "v": 7 },
            { "ref": "Y3", "v": "CO-04 grants 5 days" }
        ]))
        .unwrap();
        let groups = read_cd_book(&cells, None);
        assert_eq!(groups.len(), 1);
        assert_eq!(groups[0].ntp, "NTP-01");
        assert_eq!(groups[0].matched, Some(true));
        assert_eq!(groups[0].constants.len(), 1);
        assert_eq!(groups[0].constants[0].id, "CO-04");
        assert!(groups[0].constants[0].named);
    }
}
