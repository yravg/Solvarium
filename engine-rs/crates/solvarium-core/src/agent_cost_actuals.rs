//! Cost actuals spreadsheet parser, WBS/activity mapper, and cost-fix applier
//! (port of `app/src/agent/costActuals.ts`).
//!
//! Pure, zero-panic, zero external deps.

use std::collections::{BTreeMap, HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CostSheetHeader {
    pub head: usize,
    pub actual: usize,
    pub budget: Option<usize>,
    pub committed: Option<usize>,
    pub keys: Vec<usize>,
    pub names: Vec<usize>,
    pub headers: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CostChangeItem {
    pub id: String,
    pub name: String,
    pub before: f64,
    pub after: f64,
}

const CURRENCIES: &[&str] = &[
    "usd", "eur", "gbp", "idr", "sgd", "aud", "myr", "thb", "jpy", "cny", "inr", "aed", "sar",
    "qar", "nok", "cad", "chf", "nzd", "rp",
];

const ACT_HEADERS: &[&str] = &[
    "actual",
    "actuals",
    "actual cost",
    "actual costs",
    "actual to date",
    "actuals to date",
    "actual cost to date",
    "actual costs to date",
    "acwp",
    "ac",
    "ac to date",
    "cost to date",
    "costs to date",
    "spent",
    "spent to date",
    "incurred",
    "incurred to date",
    "incurred cost",
    "actual itd",
    "itd actual",
    "itd actuals",
    "cumulative actual",
    "cumulative actual cost",
    "actual cumulative",
    "actual amount",
    "actual value",
];

const BUDGET_HEADERS: &[&str] = &[
    "budget",
    "budget cost",
    "original budget",
    "current budget",
    "approved budget",
    "revised budget",
    "bac",
    "budget at completion",
    "planned cost",
    "control budget",
];

const COMMITTED_HEADERS: &[&str] = &[
    "committed",
    "commitment",
    "commitments",
    "committed cost",
    "committed to date",
    "open commitments",
    "po committed",
];

const KEY_HEADERS: &[&str] = &[
    "cost code",
    "cost account",
    "account",
    "account code",
    "account no",
    "gl account",
    "wbs",
    "wbs code",
    "wbs id",
    "wbs element",
    "activity id",
    "activity",
    "activity code",
    "task id",
    "task code",
    "code",
    "control account",
    "ca",
    "cost centre",
    "cost center",
    "job code",
    "id",
];

const NAME_HEADERS: &[&str] = &[
    "description",
    "name",
    "activity name",
    "wbs name",
    "title",
    "cost code description",
    "account description",
    "account name",
    "task name",
];

fn value_to_string(v: &Value) -> String {
    match v {
        Value::Null => String::new(),
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        Value::Bool(b) => b.to_string(),
        _ => String::new(),
    }
}

fn strip_parens_and_brackets(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut in_paren = false;
    let mut in_brack = false;
    for ch in s.chars() {
        if !in_paren && !in_brack && ch == '(' {
            in_paren = true;
            out.push(' ');
            continue;
        }
        if in_paren {
            if ch == ')' {
                in_paren = false;
            }
            continue;
        }
        if !in_brack && ch == '[' {
            in_brack = true;
            out.push(' ');
            continue;
        }
        if in_brack {
            if ch == ']' {
                in_brack = false;
            }
            continue;
        }
        out.push(ch);
    }
    out
}

fn norm_cost_header(v: &Value) -> String {
    let s = strip_parens_and_brackets(&value_to_string(v));
    let mut out = String::with_capacity(s.len());
    let mut prev_sp = true;
    for ch in s.chars() {
        let lo = ch.to_ascii_lowercase();
        if lo.is_ascii_alphanumeric() || lo == '%' {
            out.push(lo);
            prev_sp = false;
        } else if !prev_sp {
            out.push(' ');
            prev_sp = true;
        }
    }
    let trimmed = out.trim();
    for cur in CURRENCIES {
        if let Some(prefix) = trimmed.strip_suffix(cur)
            && prefix.ends_with(' ')
        {
            return prefix[..prefix.len() - 1].to_string();
        }
    }
    trimmed.to_string()
}

fn has_other_cost_word(h: &str) -> bool {
    h.split_whitespace()
        .any(|w| matches!(w, "cost" | "acwp" | "spent" | "incurred"))
}

fn r2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

/// Parse accounting amount strings (`"12,500.00"`, `"(1,200)"`, `"1.234,50"`, `"£ 900"`, `900`).
#[must_use]
pub fn amount_of(v: &Value) -> Option<f64> {
    if let Some(n) = v.as_f64() {
        return n.is_finite().then_some(n);
    }
    let raw = value_to_string(v);
    let trimmed = raw.trim();
    if !trimmed.bytes().any(|b| b.is_ascii_digit()) {
        return None;
    }
    let stripped_for_sign: String = trimmed
        .chars()
        .filter(|c| c.is_ascii_digit() || matches!(c, '.' | ',' | '(' | ')' | '-'))
        .collect();
    let neg = (trimmed.starts_with('(') && trimmed.ends_with(')'))
        || stripped_for_sign.starts_with('-')
        || stripped_for_sign.ends_with('-');
    let mut s: String = trimmed
        .chars()
        .filter(|c| c.is_ascii_digit() || matches!(c, '.' | ','))
        .collect();

    if is_euro_thousands(&s) {
        s = s.replace('.', "").replace(',', ".");
    } else if is_euro_decimal(&s) {
        s = s.replace(',', ".");
    } else {
        s = s.replace(',', "");
    }
    if s.is_empty() {
        return None;
    }
    let n = s.parse::<f64>().ok()?;
    if !n.is_finite() {
        return None;
    }
    Some(if neg { -n } else { n })
}

fn is_euro_thousands(s: &str) -> bool {
    // /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/
    let (int_part, dec_part) = match s.split_once(',') {
        Some((i, d)) => (i, Some(d)),
        None => (s, None),
    };
    if let Some(d) = dec_part
        && (d.is_empty() || !d.bytes().all(|b| b.is_ascii_digit()))
    {
        return false;
    }
    let groups: Vec<&str> = int_part.split('.').collect();
    if groups.len() < 2 {
        return false;
    }
    (1..=3).contains(&groups[0].len())
        && groups[0].bytes().all(|b| b.is_ascii_digit())
        && groups[1..]
            .iter()
            .all(|g| g.len() == 3 && g.bytes().all(|b| b.is_ascii_digit()))
}

fn is_euro_decimal(s: &str) -> bool {
    // /^\d+,\d{1,2}$/
    let Some((i, d)) = s.split_once(',') else {
        return false;
    };
    !i.is_empty()
        && i.bytes().all(|b| b.is_ascii_digit())
        && (1..=2).contains(&d.len())
        && d.bytes().all(|b| b.is_ascii_digit())
}

/// Detect whether a 2D spreadsheet grid is a cost report header (searching first 30 rows).
#[must_use]
pub fn cost_sheet(rows: &[Vec<Value>]) -> Option<CostSheetHeader> {
    for (i, row) in rows.iter().take(30).enumerate() {
        let h: Vec<String> = row.iter().map(norm_cost_header).collect();
        let actual = h.iter().position(|c| ACT_HEADERS.contains(&c.as_str()));
        let keys: Vec<usize> = h
            .iter()
            .enumerate()
            .filter_map(|(j, c)| KEY_HEADERS.contains(&c.as_str()).then_some(j))
            .collect();
        let names: Vec<usize> = h
            .iter()
            .enumerate()
            .filter_map(|(j, c)| NAME_HEADERS.contains(&c.as_str()).then_some(j))
            .collect();
        let budget = h.iter().position(|c| BUDGET_HEADERS.contains(&c.as_str()));
        let committed = h
            .iter()
            .position(|c| COMMITTED_HEADERS.contains(&c.as_str()));
        let Some(act_idx) = actual else {
            continue;
        };
        if keys.is_empty() && names.is_empty() {
            continue;
        }
        if budget.is_none() && committed.is_none() && !has_other_cost_word(&h[act_idx]) {
            continue;
        }
        let headers = row
            .iter()
            .map(|c| value_to_string(c).trim().to_string())
            .collect();
        return Some(CostSheetHeader {
            head: i,
            actual: act_idx,
            budget,
            committed,
            keys,
            names,
            headers,
        });
    }
    None
}

/// Generic value-column sheet detector matching `valueSheet(rows, values, opts)`.
#[must_use]
pub fn value_sheet(
    rows: &[Vec<Value>],
    values: &HashSet<String>,
    extra_names: Option<&HashSet<String>>,
) -> Option<CostSheetHeader> {
    for (i, row) in rows.iter().take(30).enumerate() {
        let h: Vec<String> = row.iter().map(norm_cost_header).collect();
        let Some(val_idx) = h.iter().position(|c| values.contains(c)) else {
            continue;
        };
        let keys: Vec<usize> = h
            .iter()
            .enumerate()
            .filter_map(|(j, c)| KEY_HEADERS.contains(&c.as_str()).then_some(j))
            .collect();
        let names: Vec<usize> = h
            .iter()
            .enumerate()
            .filter_map(|(j, c)| {
                let is_name = NAME_HEADERS.contains(&c.as_str())
                    || extra_names.is_some_and(|m| m.contains(c));
                (is_name && j != val_idx).then_some(j)
            })
            .collect();
        if keys.is_empty() && names.is_empty() {
            continue;
        }
        let headers = row
            .iter()
            .map(|c| value_to_string(c).trim().to_string())
            .collect();
        return Some(CostSheetHeader {
            head: i,
            actual: val_idx,
            budget: None,
            committed: None,
            keys,
            names,
            headers,
        });
    }
    None
}

/// Diff proposed `per_act` actual costs against a project's current `actCost`.
#[must_use]
pub fn cost_changes(project: &Value, per_act: &BTreeMap<String, f64>) -> Vec<CostChangeItem> {
    let mut out = Vec::new();
    let Some(acts) = project.get("activities").and_then(Value::as_array) else {
        return out;
    };
    for a in acts {
        let Some(id) = a.get("id").and_then(Value::as_str) else {
            continue;
        };
        let Some(&after) = per_act.get(id) else {
            continue;
        };
        let raw_before = a.get("actCost").and_then(Value::as_f64).unwrap_or(0.0);
        let before = if raw_before > 0.0 { raw_before } else { 0.0 };
        if r2(before) != r2(after) {
            out.push(CostChangeItem {
                id: id.to_string(),
                name: a
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string(),
                before,
                after,
            });
        }
    }
    out
}

/// Apply a cost fix (`acts`, `durs`, `field`, `source`, `change`) without mutating input.
#[must_use]
pub fn apply_cost_fix(project: &Value, fix: &Value) -> Value {
    let set_map: HashMap<String, f64> = fix
        .get("acts")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|pair| {
                    let p = pair.as_array()?;
                    let id = p.first()?.as_str()?.to_string();
                    let val = p.get(1)?.as_f64()?;
                    Some((id, val))
                })
                .collect()
        })
        .unwrap_or_default();
    let dur_map: HashMap<String, f64> = fix
        .get("durs")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|pair| {
                    let p = pair.as_array()?;
                    let id = p.first()?.as_str()?.to_string();
                    let val = p.get(1)?.as_f64()?;
                    Some((id, val))
                })
                .collect()
        })
        .unwrap_or_default();

    if set_map.is_empty() && dur_map.is_empty() {
        return project.clone();
    }

    let field = if fix.get("field").and_then(Value::as_str) == Some("cost") {
        "cost"
    } else {
        "actCost"
    };
    let mut out = project.clone();
    if let Some(acts) = out.get_mut("activities").and_then(Value::as_array_mut) {
        for a in acts.iter_mut() {
            let Some(id) = a.get("id").and_then(Value::as_str).map(String::from) else {
                continue;
            };
            if let Some(obj) = a.as_object_mut() {
                if let Some(&val) = set_map.get(&id) {
                    obj.insert(field.into(), Value::from(val));
                }
                if let Some(&dur) = dur_map.get(&id) {
                    obj.insert("dur".into(), Value::from(dur));
                }
            }
        }
    }
    if let Some(obj) = out.as_object_mut() {
        let ext = obj
            .entry("ext")
            .or_insert_with(|| Value::Object(serde_json::Map::new()));
        if let Some(ext_obj) = ext.as_object_mut() {
            if let Some(change) = fix.get("change").filter(|v| v.is_object()) {
                let vars = ext_obj
                    .entry("variations")
                    .or_insert_with(|| Value::Array(Vec::new()));
                if let Some(arr) = vars.as_array_mut() {
                    arr.push(change.clone());
                }
            } else {
                let key = if field == "cost" {
                    "costLoad"
                } else {
                    "costReport"
                };
                ext_obj.insert(
                    key.into(),
                    fix.get("source")
                        .cloned()
                        .unwrap_or_else(|| Value::Object(serde_json::Map::new())),
                );
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn parses_amounts_and_detects_cost_sheet() {
        assert_eq!(amount_of(&json!("12,500.00")), Some(12500.0));
        assert_eq!(amount_of(&json!("(1,200)")), Some(-1200.0));
        assert_eq!(amount_of(&json!("1.234,50")), Some(1234.5));
        assert_eq!(amount_of(&json!("£ 900")), Some(900.0));
        assert_eq!(amount_of(&json!("N/A")), None);

        let rows = vec![
            vec![
                json!("Cost Code"),
                json!("Description"),
                json!("Budget (USD)"),
                json!("Actual to Date (USD)"),
            ],
            vec![
                json!("A10"),
                json!("Piling"),
                json!("10,000"),
                json!("4,500"),
            ],
        ];
        let sh = cost_sheet(&rows).unwrap();
        assert_eq!(sh.head, 0);
        assert_eq!(sh.actual, 3);
        assert_eq!(sh.budget, Some(2));
        assert_eq!(sh.keys, vec![0]);
        assert_eq!(sh.names, vec![1]);
    }
}
