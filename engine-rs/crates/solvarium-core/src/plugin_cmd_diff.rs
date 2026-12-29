//! Pure Rust port of `app/src/plugins/cmdRun.ts` (`diffProject`).
//! Computes deterministic before/after activity diff rows for extension dry-runs.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ProjectDiffRow {
    pub id: String,
    pub name: String,
    pub what: String,
    pub from: String,
    pub to: String,
}

const ACT_FIELDS: &[(&str, &str)] = &[
    ("dur", "duration"),
    ("name", "name"),
    ("wbs", "wbs"),
    ("cal", "calendar"),
    ("constraint", "constraint"),
    ("pct", "progress"),
];

fn txt(v: Option<&Value>) -> String {
    match v {
        None | Some(Value::Null) => String::new(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(Value::Number(n)) => n.to_string(),
        Some(other) => serde_json::to_string(other).unwrap_or_default(),
    }
}

fn format_preds(act: &Value) -> String {
    let Some(arr) = act.get("preds").and_then(Value::as_array) else {
        return String::new();
    };
    arr.iter()
        .map(|p| {
            let id = p.get("id").and_then(Value::as_str).unwrap_or("");
            let ty = p
                .get("type")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
                .unwrap_or("FS");
            let lag = p.get("lag").and_then(Value::as_i64).unwrap_or(0);
            if lag != 0 {
                let sign = if lag > 0 { "+" } else { "" };
                format!("{id} {ty} {sign}{lag}")
            } else {
                format!("{id} {ty}")
            }
        })
        .collect::<Vec<_>>()
        .join(", ")
}

fn dur_str(act: &Value) -> String {
    match act.get("dur") {
        Some(Value::Number(n)) => format!("{n} d"),
        _ => "0 d".to_string(),
    }
}

/// Diff two projects activity-by-activity into proposal rows.
#[must_use]
pub fn diff_project(before: &Value, after: &Value) -> Vec<ProjectDiffRow> {
    let before_acts = before
        .get("activities")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);
    let after_acts = after
        .get("activities")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);

    let was: HashMap<&str, &Value> = before_acts
        .iter()
        .filter_map(|a| a.get("id").and_then(Value::as_str).map(|id| (id, a)))
        .collect();
    let now: HashSet<&str> = after_acts
        .iter()
        .filter_map(|a| a.get("id").and_then(Value::as_str))
        .collect();

    let mut rows = Vec::new();
    for a in after_acts {
        let id = a.get("id").and_then(Value::as_str).unwrap_or("");
        let name = a
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let Some(b) = was.get(id).copied() else {
            rows.push(ProjectDiffRow {
                id: id.to_string(),
                name,
                what: "added".to_string(),
                from: String::new(),
                to: dur_str(a),
            });
            continue;
        };
        for &(k, label) in ACT_FIELDS {
            let av = txt(a.get(k));
            let bv = txt(b.get(k));
            if av != bv {
                rows.push(ProjectDiffRow {
                    id: id.to_string(),
                    name: name.clone(),
                    what: label.to_string(),
                    from: bv,
                    to: av,
                });
            }
        }
        let bp = format_preds(b);
        let ap = format_preds(a);
        if bp != ap {
            rows.push(ProjectDiffRow {
                id: id.to_string(),
                name: name.clone(),
                what: "predecessors".to_string(),
                from: bp,
                to: ap,
            });
        }
        let br = txt(b.get("req"));
        let ar = txt(a.get("req"));
        if ar != br {
            rows.push(ProjectDiffRow {
                id: id.to_string(),
                name: name.clone(),
                what: "resources".to_string(),
                from: br,
                to: ar,
            });
        }
    }
    for b in before_acts {
        let id = b.get("id").and_then(Value::as_str).unwrap_or("");
        if !now.contains(id) {
            rows.push(ProjectDiffRow {
                id: id.to_string(),
                name: b
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string(),
                what: "removed".to_string(),
                from: dur_str(b),
                to: String::new(),
            });
        }
    }
    rows
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn detects_added_changed_and_removed_activities() {
        let before = json!({
            "activities": [
                {"id": "A1", "name": "Excavate", "dur": 5, "preds": []},
                {"id": "A2", "name": "Old", "dur": 2, "preds": [{"id": "A1", "type": "FS", "lag": 0}]}
            ]
        });
        let after = json!({
            "activities": [
                {"id": "A1", "name": "Excavate", "dur": 7, "preds": []},
                {"id": "A3", "name": "Pour", "dur": 4, "preds": [{"id": "A1", "type": "SS", "lag": 2}]}
            ]
        });
        let rows = diff_project(&before, &after);
        assert_eq!(rows.len(), 3);
        assert_eq!(rows[0].what, "duration");
        assert_eq!(rows[1].what, "added");
        assert_eq!(rows[2].what, "removed");
    }

    #[test]
    fn malformed_empty_inputs_never_panic() {
        assert!(diff_project(&Value::Null, &Value::Null).is_empty());
    }
}
