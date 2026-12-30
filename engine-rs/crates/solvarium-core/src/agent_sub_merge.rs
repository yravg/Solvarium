//! Subcontractor schedule merge planner (`planSubMerge` & `mergeImpact`)
//! (port of `app/src/agent/subMerge.ts`).
//!
//! Pure, zero-panic, zero external deps.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SubMergeTie {
    pub from: String,
    pub to: String,
    pub why: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RenamedId {
    pub from: String,
    pub to: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct UpdatedActivity {
    pub id: String,
    pub changes: Map<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SubMergePlan {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mode: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub phase: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub prefix: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub added: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub renamed: Option<Vec<RenamedId>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub updated: Option<Vec<UpdatedActivity>>,
    #[serde(rename = "notInSub", skip_serializing_if = "Option::is_none")]
    pub not_in_sub: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ties: Option<Vec<SubMergeTie>>,
    #[serde(rename = "skippedTies", skip_serializing_if = "Option::is_none")]
    pub skipped_ties: Option<Vec<SubMergeTie>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub warnings: Option<Vec<String>>,
}

fn is_work(a: &Value) -> bool {
    a.get("kind").and_then(Value::as_str) != Some("WBS")
}

fn norm(s: &str) -> String {
    s.chars()
        .filter(char::is_ascii_alphanumeric)
        .map(|c| c.to_ascii_lowercase())
        .collect()
}

fn min_day(a: &Value) -> Option<i64> {
    let mut vals = Vec::new();
    for k in ["actStart", "actFinish"] {
        if let Some(v) = a.get(k).and_then(Value::as_i64) {
            vals.push(v);
        }
    }
    for k in ["cstr", "cstr2"] {
        if let Some(v) = a.get(k).and_then(|c| c.get("day")).and_then(Value::as_i64) {
            vals.push(v);
        }
    }
    vals.into_iter().min()
}

fn prefix_of(name: &str, taken: &HashSet<String>) -> String {
    let b = name.as_bytes();
    let mut base = String::new();
    let mut i = 0;
    while i < b.len() {
        if b[i].is_ascii_alphabetic() {
            let start = i;
            while i < b.len() && b[i].is_ascii_alphanumeric() {
                i += 1;
            }
            base = name[start..i]
                .chars()
                .take(6)
                .collect::<String>()
                .to_ascii_uppercase();
            break;
        }
        i += 1;
    }
    if base.is_empty() {
        base = "SUB".into();
    }
    let mut k = 1usize;
    loop {
        let p = if k > 1 {
            format!("{base}{k}-")
        } else {
            format!("{base}-")
        };
        if !taken.iter().any(|id| id.starts_with(&p)) {
            return p;
        }
        k += 1;
    }
}

fn closes_loop(acts: &[(String, Vec<String>)], from: &str, to: &str) -> bool {
    let mut succ: HashMap<&str, Vec<&str>> = HashMap::new();
    for (id, preds) in acts {
        for p in preds {
            succ.entry(p.as_str()).or_default().push(id.as_str());
        }
    }
    let mut seen: HashSet<&str> = HashSet::from([to]);
    let mut stack = vec![to];
    while let Some(x) = stack.pop() {
        if x == from {
            return true;
        }
        if let Some(nexts) = succ.get(x) {
            for &y in nexts {
                if seen.insert(y) {
                    stack.push(y);
                }
            }
        }
    }
    false
}

fn strip_ext(name: &str) -> String {
    match name.rfind('.') {
        Some(pos) if pos > 0 => name[..pos].to_string(),
        _ => name.to_string(),
    }
}

fn shift_field_val(a: &Value, f: &str, off: i64) -> Value {
    let v = a.get(f).cloned().unwrap_or(Value::Null);
    if matches!(f, "actStart" | "actFinish")
        && let Some(n) = v.as_i64()
    {
        return json!(n + off);
    }
    v
}

/// Plan a subcontractor schedule merge into `master` (`update` or `insert` mode, loop-safe ties).
#[must_use]
pub fn plan_sub_merge(
    master: &Value,
    sub: &Value,
    offset: i64,
    name_opt: Option<&str>,
    phase_opt: Option<&str>,
) -> SubMergePlan {
    let fail = |error: String| SubMergePlan {
        ok: false,
        error: Some(error),
        mode: None,
        phase: None,
        prefix: None,
        added: None,
        renamed: None,
        updated: None,
        not_in_sub: None,
        ties: None,
        skipped_ties: None,
        warnings: None,
    };

    let sub_acts: Vec<&Value> = sub
        .get("activities")
        .and_then(Value::as_array)
        .map(|arr| arr.iter().filter(|a| is_work(a)).collect())
        .unwrap_or_default();
    if sub_acts.is_empty() {
        return fail("the file has no activities".into());
    }
    let master_acts: Vec<&Value> = master
        .get("activities")
        .and_then(Value::as_array)
        .map(|arr| arr.iter().collect())
        .unwrap_or_default();
    if master_acts.is_empty() {
        return fail("no master schedule is open".into());
    }

    let raw_name = name_opt
        .filter(|s| !s.is_empty())
        .or_else(|| sub.get("name").and_then(Value::as_str))
        .unwrap_or("Subcontract");
    let name = strip_ext(raw_name);

    for a in &sub_acts {
        if let Some(md) = min_day(a)
            && md + offset < 0
        {
            let id = a.get("id").and_then(Value::as_str).unwrap_or("");
            return fail(format!(
                "{id} has a date before the master's start (day 0); open the file on its own, or move the master's start first"
            ));
        }
    }

    let m_map: HashMap<&str, &Value> = master_acts
        .iter()
        .filter_map(|&a| a.get("id").and_then(Value::as_str).map(|id| (id, a)))
        .collect();

    let matched: Vec<&Value> = sub_acts
        .iter()
        .copied()
        .filter(|a| {
            let id = a.get("id").and_then(Value::as_str).unwrap_or("");
            let aname = a.get("name").and_then(Value::as_str).unwrap_or("");
            m_map.get(id).is_some_and(|ma| {
                norm(ma.get("name").and_then(Value::as_str).unwrap_or("")) == norm(aname)
            })
        })
        .collect();

    let is_update = !matched.is_empty() && matched.len() * 2 >= sub_acts.len();

    if is_update {
        let mut counts: HashMap<String, usize> = HashMap::new();
        for a in &matched {
            let id = a.get("id").and_then(Value::as_str).unwrap_or("");
            let w = m_map[id]
                .get("wbs")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            *counts.entry(w).or_insert(0) += 1;
        }
        let mut count_vec: Vec<(String, usize)> = counts.into_iter().collect();
        count_vec.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
        let phase = count_vec
            .first()
            .map(|(w, _)| w.clone())
            .unwrap_or_default();
        let top = phase.split(" / ").next().unwrap_or("");
        let in_sub: HashSet<&str> = sub_acts
            .iter()
            .filter_map(|a| a.get("id").and_then(Value::as_str))
            .collect();
        let sub_by_id: HashMap<&str, &Value> = sub_acts
            .iter()
            .filter_map(|&a| a.get("id").and_then(Value::as_str).map(|id| (id, a)))
            .collect();

        let fields = ["status", "actStart", "actFinish", "remain", "dur", "name"];
        let mut updated = Vec::new();
        for &m in &master_acts {
            let mid = m.get("id").and_then(Value::as_str).unwrap_or("");
            let Some(&s0) = sub_by_id.get(mid) else {
                continue;
            };
            let mut changes = Map::new();
            for f in fields {
                let b = m.get(f).cloned().unwrap_or(Value::Null);
                let v = shift_field_val(s0, f, offset);
                let diff = if f == "status" {
                    let bs = b.as_str().unwrap_or("NotStart");
                    let vs = v.as_str().unwrap_or("NotStart");
                    bs != vs
                } else {
                    b != v
                };
                if diff {
                    changes.insert(f.into(), json!([b, v]));
                }
            }
            if !changes.is_empty() {
                updated.push(UpdatedActivity {
                    id: mid.to_string(),
                    changes,
                });
            }
        }
        let added: Vec<String> = sub_acts
            .iter()
            .filter_map(|a| a.get("id").and_then(Value::as_str))
            .filter(|id| !m_map.contains_key(id))
            .map(String::from)
            .collect();
        let not_in_sub: Vec<String> = master_acts
            .iter()
            .filter(|&&a| {
                if !is_work(a) || top.is_empty() {
                    return false;
                }
                let id = a.get("id").and_then(Value::as_str).unwrap_or("");
                let w = a.get("wbs").and_then(Value::as_str).unwrap_or("");
                !in_sub.contains(id)
                    && (w == phase || w == top || w.starts_with(&format!("{top} / ")))
            })
            .filter_map(|a| a.get("id").and_then(Value::as_str).map(String::from))
            .collect();

        if updated.is_empty() && added.is_empty() {
            return fail(format!(
                "every activity of {name} already matches the master ({} ids); nothing to merge",
                matched.len()
            ));
        }

        return SubMergePlan {
            ok: true,
            error: None,
            mode: Some("update".into()),
            phase: Some(if phase.is_empty() {
                "(no WBS)".into()
            } else {
                phase
            }),
            prefix: None,
            added: Some(added),
            renamed: Some(Vec::new()),
            updated: Some(updated),
            not_in_sub: Some(not_in_sub),
            ties: Some(Vec::new()),
            skipped_ties: Some(Vec::new()),
            warnings: Some(Vec::new()),
        };
    }

    // Insert mode
    let phase_raw = phase_opt.filter(|s| !s.trim().is_empty()).unwrap_or(&name);
    let phase = if phase_raw.trim().is_empty() {
        "Subcontract".to_string()
    } else {
        phase_raw.trim().to_string()
    };
    let taken: HashSet<String> = m_map.keys().map(|k| (*k).to_string()).collect();
    let clash = sub_acts
        .iter()
        .any(|a| taken.contains(a.get("id").and_then(Value::as_str).unwrap_or("")));
    let sub_name_for_prefix = sub
        .get("name")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .unwrap_or(&name);
    let pre = if clash {
        prefix_of(sub_name_for_prefix, &taken)
    } else {
        String::new()
    };

    let mut id_of: HashMap<String, String> = HashMap::new();
    let mut renamed = Vec::new();
    let mut added = Vec::new();
    for &a in &sub_acts {
        let orig = a
            .get("id")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let cand = format!("{pre}{orig}");
        let mapped = if taken.contains(&cand) {
            format!("{cand}-2")
        } else {
            cand
        };
        if clash {
            renamed.push(RenamedId {
                from: orig.clone(),
                to: mapped.clone(),
            });
        }
        added.push(mapped.clone());
        id_of.insert(orig, mapped);
    }

    let in_s: HashSet<&str> = sub_acts
        .iter()
        .filter_map(|a| a.get("id").and_then(Value::as_str))
        .collect();

    // Build graph for loop detection
    let mut graph: Vec<(String, Vec<String>)> = master_acts
        .iter()
        .map(|a| {
            let id = a
                .get("id")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let preds = a
                .get("preds")
                .and_then(Value::as_array)
                .map(|arr| {
                    arr.iter()
                        .filter_map(|p| p.get("id").and_then(Value::as_str).map(String::from))
                        .collect()
                })
                .unwrap_or_default();
            (id, preds)
        })
        .collect();
    for &a in &sub_acts {
        let orig = a.get("id").and_then(Value::as_str).unwrap_or("");
        let mapped = id_of[orig].clone();
        let preds = a
            .get("preds")
            .and_then(Value::as_array)
            .map(|arr| {
                arr.iter()
                    .filter_map(|p| p.get("id").and_then(Value::as_str))
                    .filter(|pid| in_s.contains(pid))
                    .filter_map(|pid| id_of.get(pid).cloned())
                    .collect()
            })
            .unwrap_or_default();
        graph.push((mapped, preds));
    }

    // Unique master activity by normalized name
    let mut by_name: HashMap<String, Option<&Value>> = HashMap::new();
    for &m in &master_acts {
        if !is_work(m) {
            continue;
        }
        let k = norm(m.get("name").and_then(Value::as_str).unwrap_or(""));
        if k.is_empty() {
            continue;
        }
        by_name
            .entry(k)
            .and_modify(|v| *v = None)
            .or_insert(Some(m));
    }

    let mut ties = Vec::new();
    let mut skipped_ties = Vec::new();
    for &a in &sub_acts {
        let dur = a.get("dur").and_then(Value::as_f64).unwrap_or(0.0);
        if dur > 0.0 {
            continue;
        }
        let aid = a.get("id").and_then(Value::as_str).unwrap_or("");
        let aname = a.get("name").and_then(Value::as_str).unwrap_or("");
        let by_id_ms = m_map
            .get(aid)
            .copied()
            .filter(|m| m.get("dur").and_then(Value::as_f64).unwrap_or(0.0) <= 0.0);
        let target_m = by_id_ms.or_else(|| by_name.get(&norm(aname)).and_then(|opt| *opt));
        let Some(m) = target_m else {
            continue;
        };
        let mid = m.get("id").and_then(Value::as_str).unwrap_or("");
        let mname = m.get("name").and_then(Value::as_str).unwrap_or("");
        let why = if by_id_ms.is_some() {
            format!("same milestone id {aid}")
        } else {
            format!("same name \"{mname}\"")
        };
        let has_in_s_pred = a.get("preds").and_then(Value::as_array).is_some_and(|arr| {
            arr.iter()
                .filter_map(|p| p.get("id").and_then(Value::as_str))
                .any(|pid| in_s.contains(pid))
        });
        let mapped = id_of[aid].clone();
        let (from, to) = if !has_in_s_pred {
            (mid.to_string(), mapped)
        } else {
            (mapped, mid.to_string())
        };
        if closes_loop(&graph, &from, &to) {
            skipped_ties.push(SubMergeTie {
                from,
                to,
                why: format!("{why} (would close a loop)"),
            });
            continue;
        }
        if let Some((_, preds)) = graph.iter_mut().find(|(id, _)| id == &to) {
            preds.push(from.clone());
        }
        ties.push(SubMergeTie { from, to, why });
    }

    SubMergePlan {
        ok: true,
        error: None,
        mode: Some("insert".into()),
        phase: Some(phase),
        prefix: Some(pre),
        added: Some(added),
        renamed: Some(renamed),
        updated: Some(Vec::new()),
        not_in_sub: Some(Vec::new()),
        ties: Some(ties),
        skipped_ties: Some(skipped_ties),
        warnings: Some(Vec::new()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plans_insert_with_prefix_and_milestone_tie() {
        let master = json!({
            "activities": [
                { "id": "A1", "name": "Site Handover", "dur": 0, "preds": [], "wbs": "Main" },
                { "id": "A2", "name": "Structure", "dur": 10, "preds": [{ "id": "A1" }], "wbs": "Main" }
            ]
        });
        let sub = json!({
            "name": "MEP_Sub",
            "activities": [
                { "id": "A1", "name": "Site Handover", "dur": 0, "preds": [] },
                { "id": "M2", "name": "Ductwork", "dur": 5, "preds": [{ "id": "A1" }] },
                { "id": "M3", "name": "Testing", "dur": 3, "preds": [{ "id": "M2" }] }
            ]
        });
        let plan = plan_sub_merge(&master, &sub, 0, Some("MEP.xer"), None);
        assert!(plan.ok, "err: {:?}", plan.error);
        assert_eq!(plan.mode.as_deref(), Some("insert"));
        assert_eq!(plan.prefix.as_deref(), Some("MEP-"));
        assert_eq!(plan.ties.as_ref().unwrap().len(), 1);
        assert_eq!(plan.ties.as_ref().unwrap()[0].from, "A1");
        assert_eq!(plan.ties.as_ref().unwrap()[0].to, "MEP-A1");
    }
}
