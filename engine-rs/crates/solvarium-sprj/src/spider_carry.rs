//! Lossless carry of Spider JSON exports (port of `app/src/io/spiderCarry.ts`).
//!
//! Keeps extra per-row columns and unkept tables so a project edited in Solvarium
//! can be written back to Spider JSON without losing columns or tables.

use std::collections::{BTreeMap, BTreeSet, HashMap};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

pub const CARRY_MAX_CHARS: usize = 600_000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SpiderCarryCounts {
    #[serde(rename = "rowsWithExtra")]
    pub rows_with_extra: usize,
    #[serde(rename = "extraColumns")]
    pub extra_columns: Vec<String>,
    pub tables: Vec<String>,
}

pub type SpiderExtraMap = BTreeMap<String, BTreeMap<String, Map<String, Value>>>;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SpiderCarry {
    pub v: u32,
    pub dropped: bool,
    pub chars: usize,
    pub counts: SpiderCarryCounts,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub extras: Option<SpiderExtraMap>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub whole: Option<BTreeMap<String, Value>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CarriedAttribute {
    pub label: String,
    pub count: usize,
}

fn key_cols(table: &str) -> Option<&'static [&'static str]> {
    match table {
        "activities" => Some(&["Code"]),
        "links" => Some(&["PredCode", "SuccCode", "TypeSF"]),
        "resources" => Some(&["Code"]),
        "assigns" => Some(&["OperCode", "ResCode"]),
        "assignsResourcesMults" => Some(&["OperCode", "Code"]),
        "assignsResourcesSkills" => Some(&["OperCode", "Code", "ResMultCode"]),
        "resourcesSkills" => Some(&["Code"]),
        "resourcesMults" => Some(&["Code"]),
        "wbsCont" => Some(&["StructCode", "Code"]),
        "wbsObjects" => Some(&["StructCode", "ObjCode"]),
        "wbs" => Some(&["Code"]),
        "obsCont" => Some(&["Code"]),
        _ => None,
    }
}

fn is_sliced(key: &str) -> bool {
    matches!(key, "project" | "obsCont")
}

fn has_val(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) => false,
        Some(Value::String(s)) => !s.is_empty(),
        _ => true,
    }
}

fn val_to_key_str(v: Option<&Value>) -> String {
    match v {
        None | Some(Value::Null) => String::new(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(Value::Number(n)) => n.to_string(),
        Some(other) => other.to_string(),
    }
}

fn row_keys(table: &str, rows: &[Value]) -> Vec<String> {
    let cols = key_cols(table).unwrap_or(&[]);
    let mut seen: HashMap<String, usize> = HashMap::new();
    let mut out = Vec::with_capacity(rows.len());
    for row in rows {
        let mut k = String::new();
        for (idx, c) in cols.iter().enumerate() {
            if idx > 0 {
                k.push('\u{0001}');
            }
            if let Some(obj) = row.as_object() {
                k.push_str(&val_to_key_str(obj.get(*c)));
            }
        }
        let n = *seen.get(&k).unwrap_or(&0);
        seen.insert(k.clone(), n + 1);
        out.push(format!("{k}#{n}"));
    }
    out
}

/// Build a lossless carry object from a parsed Spider JSON export (`sp`).
pub fn build_spider_carry(
    sp: &Map<String, Value>,
    keep: &BTreeMap<String, Vec<String>>,
    keep_whole: &[String],
) -> Option<SpiderCarry> {
    let mut extras: BTreeMap<String, BTreeMap<String, Map<String, Value>>> = BTreeMap::new();
    let mut whole: BTreeMap<String, Value> = BTreeMap::new();
    let mut rows_with_extra = 0usize;
    let mut columns: BTreeSet<String> = BTreeSet::new();
    let mut tables: Vec<String> = Vec::new();

    for (key, v) in sp {
        if key == "project" || is_sliced(key) {
            if v.is_object() || v.is_array() {
                whole.insert(key.clone(), v.clone());
            }
            continue;
        }
        if keep_whole.iter().any(|w| w == key) {
            continue;
        }
        let keep_cols = keep.get(key);
        if keep_cols.is_none() || key_cols(key).is_none() {
            let is_empty_arr = v.as_array().is_some_and(Vec::is_empty);
            if !v.is_null() && !is_empty_arr {
                whole.insert(key.clone(), v.clone());
                tables.push(key.clone());
            }
            continue;
        }
        let Some(rows) = v.as_array() else {
            continue;
        };
        let kept = keep_cols.map(Vec::as_slice).unwrap_or(&[]);
        let keys = row_keys(key, rows);
        for (i, row) in rows.iter().enumerate() {
            let Some(obj) = row.as_object() else {
                continue;
            };
            let mut ex = Map::new();
            for (c, cell) in obj {
                if !kept.iter().any(|kc| kc == c) && has_val(Some(cell)) {
                    ex.insert(c.clone(), cell.clone());
                    columns.insert(format!("{key}.{c}"));
                }
            }
            if !ex.is_empty() {
                extras
                    .entry(key.clone())
                    .or_default()
                    .insert(keys[i].clone(), ex);
                rows_with_extra += 1;
            }
        }
    }

    let payload = serde_json::json!({ "extras": &extras, "whole": &whole });
    let chars = serde_json::to_string(&payload).map_or(0, |s| s.len());
    tables.sort();
    let counts = SpiderCarryCounts {
        rows_with_extra,
        extra_columns: columns.into_iter().collect(),
        tables,
    };
    if rows_with_extra == 0 && counts.tables.is_empty() && whole.is_empty() {
        return None;
    }
    if chars > CARRY_MAX_CHARS {
        return Some(SpiderCarry {
            v: 1,
            dropped: true,
            chars,
            counts,
            extras: None,
            whole: None,
        });
    }
    Some(SpiderCarry {
        v: 1,
        dropped: false,
        chars,
        counts,
        extras: Some(extras),
        whole: Some(whole),
    })
}

/// Reconstruct the full Spider JSON object by merging a reduced `source` with its `carry`.
pub fn spider_from_source(
    source: &Map<String, Value>,
    carry: Option<&SpiderCarry>,
) -> Map<String, Value> {
    let mut out = Map::new();
    let active_carry = carry.filter(|c| !c.dropped);
    let whole = active_carry.and_then(|c| c.whole.as_ref());
    let extras = active_carry.and_then(|c| c.extras.as_ref());

    for (key, v) in source {
        if matches!(key.as_str(), "v" | "kept" | "fileRows") {
            continue;
        }
        if key == "project" {
            let mut merged = whole
                .and_then(|w| w.get("project"))
                .and_then(Value::as_object)
                .cloned()
                .unwrap_or_default();
            if let Some(src_obj) = v.as_object() {
                for (pk, pv) in src_obj {
                    merged.insert(pk.clone(), pv.clone());
                }
            }
            out.insert(key.clone(), Value::Object(merged));
            continue;
        }
        if is_sliced(key) {
            let rest = whole
                .and_then(|w| w.get(key))
                .and_then(Value::as_array)
                .map(Vec::as_slice)
                .unwrap_or(&[]);
            let list = v.as_array().map(Vec::as_slice).unwrap_or(&[]);
            let mut merged_rows = Vec::with_capacity(list.len().max(rest.len()));
            for (i, r) in list.iter().enumerate() {
                let mut row_map = rest
                    .get(i)
                    .and_then(Value::as_object)
                    .cloned()
                    .unwrap_or_default();
                if let Some(ro) = r.as_object() {
                    for (rk, rv) in ro {
                        row_map.insert(rk.clone(), rv.clone());
                    }
                }
                merged_rows.push(Value::Object(row_map));
            }
            if rest.len() > list.len() {
                merged_rows.extend(rest[list.len()..].iter().cloned());
            }
            out.insert(key.clone(), Value::Array(merged_rows));
            continue;
        }
        let Some(rows) = v.as_array() else {
            out.insert(key.clone(), v.clone());
            continue;
        };
        let Some(ex_map) = extras.and_then(|e| e.get(key)) else {
            out.insert(key.clone(), v.clone());
            continue;
        };
        if key_cols(key).is_none() {
            out.insert(key.clone(), v.clone());
            continue;
        }
        let keys = row_keys(key, rows);
        let merged: Vec<Value> = rows
            .iter()
            .enumerate()
            .map(|(i, r)| {
                if let Some(extra_cols) = ex_map.get(&keys[i]) {
                    let mut m = r.as_object().cloned().unwrap_or_default();
                    for (ek, ev) in extra_cols {
                        m.insert(ek.clone(), ev.clone());
                    }
                    Value::Object(m)
                } else {
                    r.clone()
                }
            })
            .collect();
        out.insert(key.clone(), Value::Array(merged));
    }

    if let Some(w) = whole {
        for (key, val) in w {
            if !out.contains_key(key) {
                out.insert(key.clone(), val.clone());
            }
        }
    }
    out
}

/// Summarize Spider-specific attributes carried beyond the day grid, with counts.
pub fn carried_attributes(
    source: &Map<String, Value>,
    carry: Option<&SpiderCarry>,
) -> Vec<CarriedAttribute> {
    let mut out = Vec::new();
    let acts = source
        .get("activities")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let links = source
        .get("links")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let assigns = source
        .get("assigns")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);

    let mut add = |label: &str, count: usize| {
        if count > 0 {
            out.push(CarriedAttribute {
                label: label.to_owned(),
                count,
            });
        }
    };
    let count_acts = |pred: fn(&Map<String, Value>) -> bool| -> usize {
        acts.iter()
            .filter_map(Value::as_object)
            .filter(|a| pred(a))
            .count()
    };

    add(
        "Volume (VolPlan)",
        count_acts(|a| has_val(a.get("VolPlan"))),
    );
    add("Priority (Prior)", count_acts(|a| has_val(a.get("Prior"))));
    add(
        "ALAP / ASAP direction (Alap)",
        count_acts(|a| has_val(a.get("Alap")) && val_to_key_str(a.get("Alap")) != "ASAP"),
    );
    add(
        "Hammock activities",
        count_acts(|a| a.get("DPH").and_then(Value::as_str) == Some("Hammock")),
    );
    add(
        "Switch / Trigger activities",
        count_acts(|a| {
            matches!(
                a.get("DPH").and_then(Value::as_str),
                Some("Switch" | "Trigger")
            )
        }),
    );
    add(
        "Imposed start (StartDir)",
        count_acts(|a| has_val(a.get("StartDir"))),
    );
    add(
        "Imposed finish (FinDir)",
        count_acts(|a| has_val(a.get("FinDir"))),
    );
    add(
        "Links not used in scheduling",
        links
            .iter()
            .filter_map(Value::as_object)
            .filter(|l| {
                has_val(l.get("f_UseInSched")) && val_to_key_str(l.get("f_UseInSched")) != "Yes"
            })
            .count(),
    );
    add(
        "Links with a lag in volume",
        links
            .iter()
            .filter_map(Value::as_object)
            .filter(|l| l.get("LagType").and_then(Value::as_str) == Some("Volume"))
            .count(),
    );
    let pools = source
        .get("resourcesSkills")
        .and_then(Value::as_array)
        .map_or(0, Vec::len)
        + source
            .get("resourcesMults")
            .and_then(Value::as_array)
            .map_or(0, Vec::len);
    add("Resource pools and crews", pools);
    add(
        "Assignments with a variable load",
        assigns
            .iter()
            .filter_map(Value::as_object)
            .filter(|a| val_to_key_str(a.get("Variable")) == "Yes")
            .count(),
    );
    if let Some(c) = carry {
        add(
            "Rows with columns beyond the kept ones",
            c.counts.rows_with_extra,
        );
        add("Whole tables carried", c.counts.tables.len());
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn carry_and_reconstruct_roundtrip() {
        let sp: Map<String, Value> = serde_json::from_value(json!({
            "project": { "Code": "P1", "ExtraMeta": "keep" },
            "activities": [
                { "Code": "A1", "Name": "Dig", "VolPlan": 100, "Alap": "ALAP", "CustomCol": "X" }
            ],
            "customTable": [{ "k": 1 }]
        }))
        .expect("json");
        let mut keep = BTreeMap::new();
        keep.insert("activities".into(), vec!["Code".into(), "Name".into()]);
        let carry = build_spider_carry(&sp, &keep, &[]).expect("carry");
        assert!(!carry.dropped);
        assert_eq!(carry.counts.rows_with_extra, 1);
        assert_eq!(carry.counts.tables, vec!["customTable"]);

        let reduced: Map<String, Value> = serde_json::from_value(json!({
            "project": { "Code": "P1" },
            "activities": [{ "Code": "A1", "Name": "Dig Edited" }]
        }))
        .expect("reduced");
        let rebuilt = spider_from_source(&reduced, Some(&carry));
        assert_eq!(rebuilt["activities"][0]["Name"], "Dig Edited");
        assert_eq!(rebuilt["activities"][0]["CustomCol"], "X");
        assert_eq!(rebuilt["project"]["ExtraMeta"], "keep");
        assert!(rebuilt.contains_key("customTable"));

        let attrs = carried_attributes(&rebuilt, Some(&carry));
        assert!(
            attrs
                .iter()
                .any(|a| a.label == "Volume (VolPlan)" && a.count == 1)
        );
    }
}
