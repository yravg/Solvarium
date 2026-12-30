//! Pure Rust port of `app/src/agent/skedyCompare.ts`.
//!
//! Provides the learned RCPSP priority ordering (`learned_order`), quick-comparison input
//! validation (`validate_compare_inputs`), candidate ranking, and summary formatting.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::Value;

pub const LEARNED_WEIGHTS: [f64; 8] = [
    -0.7988825730223476,
    -0.05401001012401314,
    0.2169475274969566,
    -0.026788738858670842,
    0.23297537215471256,
    -0.07748602461457035,
    0.4442939211268086,
    0.2310995255717447,
];

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RankedScheduleCandidate {
    pub label: String,
    pub days: f64,
    pub moved: usize,
    pub sources: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CompareSchedulesOutcome {
    pub ok: bool,
    pub ranked: Vec<RankedScheduleCandidate>,
    pub sources: Vec<String>,
    pub summary: String,
}

fn id_str(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        _ => String::new(),
    }
}

/// Validate project eligibility for quick schedule comparison (1..=150 activities,
/// <= 60 resources, unique IDs, valid preds, positive resource capacities, valid resource reqs).
///
/// Returns `Ok(())` if valid, or `Err(summary)` with the exact user-facing refusal message.
pub fn validate_compare_inputs(project: &Value) -> Result<(), String> {
    let acts = project
        .get("activities")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let resources = project
        .get("resources")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);

    if acts.is_empty() || acts.len() > 150 || resources.len() > 60 {
        return Err("Quick comparison supports 1–150 activities and up to 60 resources. Use the full leveling workspace for larger projects.".to_string());
    }

    let mut ids = HashSet::with_capacity(acts.len());
    for a in acts {
        ids.insert(id_str(a.get("id").unwrap_or(&Value::Null)));
    }
    if ids.len() != acts.len()
        || acts.iter().any(|a| {
            a.get("preds").and_then(Value::as_array).is_some_and(|ps| {
                ps.iter()
                    .any(|pr| !ids.contains(&id_str(pr.get("id").unwrap_or(&Value::Null))))
            })
        })
    {
        return Err(
            "Resolve missing links or duplicate activity IDs before comparing.".to_string(),
        );
    }

    let mut res_ids = HashSet::with_capacity(resources.len());
    for r in resources {
        let cap = r.get("cap").and_then(Value::as_f64).unwrap_or(0.0);
        if cap <= 0.0 || !cap.is_finite() {
            return Err("Check resource assignments and capacities before comparing.".to_string());
        }
        res_ids.insert(id_str(r.get("id").unwrap_or(&Value::Null)));
    }
    if acts.iter().any(|a| {
        a.get("req")
            .and_then(Value::as_object)
            .is_some_and(|req| req.keys().any(|k| !res_ids.contains(k)))
    }) {
        return Err("Check resource assignments and capacities before comparing.".to_string());
    }

    Ok(())
}

/// Compute the learned priority order of activities given `project` and CPM result `cpm`
/// (`makespan`, `ES`, `LF`, `TF`).
#[must_use]
pub fn learned_order(project: &Value, cpm: &Value) -> Vec<String> {
    let acts = project
        .get("activities")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let resources = project
        .get("resources")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if acts.is_empty() {
        return Vec::new();
    }

    let mut children: HashMap<String, Vec<String>> = HashMap::with_capacity(acts.len());
    for a in acts {
        children.insert(id_str(a.get("id").unwrap_or(&Value::Null)), Vec::new());
    }
    for a in acts {
        let aid = id_str(a.get("id").unwrap_or(&Value::Null));
        if let Some(preds) = a.get("preds").and_then(Value::as_array) {
            for pr in preds {
                let pid = id_str(pr.get("id").unwrap_or(&Value::Null));
                if let Some(ch) = children.get_mut(&pid) {
                    ch.push(aid.clone());
                }
            }
        }
    }

    let makespan = cpm
        .get("makespan")
        .and_then(Value::as_f64)
        .unwrap_or(1.0)
        .max(1.0);
    let mut pressure = Vec::with_capacity(resources.len());
    for r in resources {
        let rid = id_str(r.get("id").unwrap_or(&Value::Null));
        let cap = r
            .get("cap")
            .and_then(Value::as_f64)
            .unwrap_or(1.0)
            .max(1e-9);
        let sum: f64 = acts
            .iter()
            .map(|a| {
                let req = a
                    .get("req")
                    .and_then(|q| q.get(&rid))
                    .and_then(Value::as_f64)
                    .unwrap_or(0.0);
                let dur = a.get("dur").and_then(Value::as_f64).unwrap_or(0.0);
                req * dur / cap
            })
            .sum();
        pressure.push(sum / makespan);
    }

    struct Row {
        id: String,
        x: [f64; 8],
        score: f64,
        es: f64,
    }

    let mut rows = Vec::with_capacity(acts.len());
    for a in acts {
        let aid = id_str(a.get("id").unwrap_or(&Value::Null));
        let direct = children.get(&aid).cloned().unwrap_or_default();
        let mut queue = direct.clone();
        let mut seen: HashSet<String> = HashSet::new();
        while let Some(id) = queue.pop() {
            if seen.insert(id.clone())
                && let Some(ch) = children.get(&id)
            {
                queue.extend(ch.iter().cloned());
            }
        }
        let mut max_d = 0.0_f64;
        let mut sum_d = 0.0_f64;
        let mut weighted_d = 0.0_f64;
        for (i, r) in resources.iter().enumerate() {
            let rid = id_str(r.get("id").unwrap_or(&Value::Null));
            let cap = r
                .get("cap")
                .and_then(Value::as_f64)
                .unwrap_or(1.0)
                .max(1e-9);
            let req = a
                .get("req")
                .and_then(|q| q.get(&rid))
                .and_then(Value::as_f64)
                .unwrap_or(0.0);
            let d = req / cap;
            if d > max_d {
                max_d = d;
            }
            sum_d += d;
            weighted_d += d * pressure[i];
        }
        let lf = cpm
            .get("LF")
            .and_then(|m| m.get(&aid))
            .and_then(Value::as_f64)
            .unwrap_or(0.0);
        let tf = cpm
            .get("TF")
            .and_then(|m| m.get(&aid))
            .and_then(Value::as_f64)
            .unwrap_or(0.0);
        let es = cpm
            .get("ES")
            .and_then(|m| m.get(&aid))
            .and_then(Value::as_f64)
            .unwrap_or(0.0);
        let dur = a.get("dur").and_then(Value::as_f64).unwrap_or(0.0);
        rows.push(Row {
            id: aid,
            x: [
                lf,
                tf,
                dur,
                direct.len() as f64,
                max_d,
                sum_d,
                seen.len() as f64,
                weighted_d,
            ],
            score: 0.0,
            es,
        });
    }

    let mut scale = [1e-6_f64; 8];
    for row in &rows {
        for (s, &x) in scale.iter_mut().zip(row.x.iter()) {
            if x > *s {
                *s = x;
            }
        }
    }
    for row in &mut rows {
        row.score = (0..8)
            .map(|i| row.x[i] / scale[i] * LEARNED_WEIGHTS[i])
            .sum();
    }

    rows.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.es.partial_cmp(&b.es).unwrap_or(std::cmp::Ordering::Equal))
            .then_with(|| a.id.cmp(&b.id))
    });

    rows.into_iter().map(|r| r.id).collect()
}

/// Rank verified schedule candidates by `(days, moved)` and build the summary response.
#[must_use]
pub fn rank_schedule_candidates(
    mut ranked: Vec<RankedScheduleCandidate>,
) -> CompareSchedulesOutcome {
    if ranked.is_empty() {
        return CompareSchedulesOutcome {
            ok: false,
            ranked: Vec::new(),
            sources: Vec::new(),
            summary: "No candidate passed the schedule checks. Review actual dates, constraints and resource limits. Nothing changed.".to_string(),
        };
    }
    ranked.sort_by(|a, b| {
        a.days
            .partial_cmp(&b.days)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.moved.cmp(&b.moved))
    });
    let best = &ranked[0];
    let fmt_num = |v: f64| {
        if v.fract().abs() < f64::EPSILON {
            format!("{}", v as i64)
        } else {
            format!("{v}")
        }
    };
    let lines: Vec<String> = ranked
        .iter()
        .map(|x| format!("{}: day {}", x.label, fmt_num(x.days)))
        .collect();
    let summary = format!(
        "Best checked: {}, finish day {}. {} starts differ from CPM. {}. No changes applied.",
        best.label,
        fmt_num(best.days),
        best.moved,
        lines.join(" · ")
    );
    let sources = best.sources.clone();
    CompareSchedulesOutcome {
        ok: true,
        ranked,
        sources,
        summary,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn validates_and_computes_learned_order() {
        let proj = json!({
            "resources": [{ "id": "R1", "cap": 2 }],
            "activities": [
                { "id": "A1", "dur": 4, "preds": [], "req": { "R1": 1 } },
                { "id": "A2", "dur": 6, "preds": [{ "id": "A1" }], "req": { "R1": 2 } }
            ]
        });
        assert!(validate_compare_inputs(&proj).is_ok());
        let cpm = json!({
            "makespan": 10,
            "ES": { "A1": 0, "A2": 4 },
            "LF": { "A1": 4, "A2": 10 },
            "TF": { "A1": 0, "A2": 0 }
        });
        let ord = learned_order(&proj, &cpm);
        assert_eq!(ord.len(), 2);
        assert_eq!(ord[0], "A1");
    }

    #[test]
    fn rejects_empty_or_oversized_projects() {
        assert!(validate_compare_inputs(&json!({ "activities": [], "resources": [] })).is_err());
    }
}
