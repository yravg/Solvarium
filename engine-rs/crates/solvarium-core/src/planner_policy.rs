//! Pure Rust port of `app/src/agent/plannerPolicy.ts` with embedded weights
//! from `app/src/agent/plannerWeights.json`.
//! Recommends the planner's next review action from schedule health, resource
//! peak excess, finish confidence, and cost completeness.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

const ACTIONS: [&str; 6] = [
    "Check logic",
    "Reconcile progress",
    "Resolve overloads",
    "Review recovery",
    "Review cost exposure",
    "Prepare status brief",
];

const WEIGHTS: [[f64; 7]; 6] = [
    [
        13.664987531232663,
        -1.4744739400621207,
        -0.8329293746264137,
        -0.8123902883232865,
        -1.4258250860864565,
        0.46953924586179907,
        0.040530767095567924,
    ],
    [
        -3.3860821168316932,
        10.871992613503163,
        -2.933845308072071,
        -0.6855059663766825,
        -1.660084823186902,
        0.40653573122902226,
        0.0827606778102686,
    ],
    [
        -4.842394498268816,
        -2.3504127888903716,
        8.259609608019229,
        -1.2404671198520787,
        -2.212328071028833,
        0.3191960352534641,
        0.30062417796250707,
    ],
    [
        -1.5990855591014028,
        -1.9111179856444012,
        -1.2935368950406196,
        4.5897395350455055,
        -1.581186629949794,
        0.5138080827781583,
        1.0754637396466908,
    ],
    [
        -3.2177065613590337,
        -4.559436232127616,
        -2.36130653605902,
        -1.185045212071159,
        7.440617351136262,
        0.1087296766831383,
        0.2017992299626816,
    ],
    [
        -0.6197187956717349,
        -0.5765516667786773,
        -0.8379914942210797,
        -0.6663309484222932,
        -0.5611927408842393,
        -1.8178087718055485,
        -1.701178592477699,
    ],
];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct NextReviewRecommendation {
    pub action: String,
    pub reason: String,
}

/// Recommend the next planner review action (`nextReview`).
#[must_use]
pub fn next_review(
    project: &Value,
    plan: &Value,
    probability: Option<f64>,
    cost_missing: bool,
) -> NextReviewRecommendation {
    let acts = project
        .get("activities")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);
    let n = acts.len().max(1) as f64;
    if !acts.is_empty()
        && acts.iter().all(|a| {
            a.get("status").and_then(Value::as_str) == Some("Complete")
                || a.get("actFinish").is_some_and(|v| !v.is_null())
        })
    {
        return NextReviewRecommendation {
            action: "Review closeout".to_string(),
            reason:
                "Reconcile final actual costs, milestone acceptance and remaining handover records"
                    .to_string(),
        };
    }
    let Some(prob) = probability.filter(|p| p.is_finite()) else {
        return NextReviewRecommendation {
            action: "Review inputs".to_string(),
            reason: "No finish simulation available. Check remaining durations and the risk setup"
                .to_string(),
        };
    };

    let data_date = project
        .get("dataDate")
        .and_then(Value::as_f64)
        .unwrap_or(0.0);
    let plan_s = plan.get("S").and_then(Value::as_object);
    let plan_f = plan.get("F").and_then(Value::as_object);

    let no_pred_count = acts
        .iter()
        .filter(|a| {
            a.get("preds")
                .and_then(Value::as_array)
                .is_none_or(Vec::is_empty)
        })
        .count();
    let open = no_pred_count.saturating_sub(1);

    let stale = acts
        .iter()
        .filter(|a| {
            let st = a.get("status").and_then(Value::as_str).unwrap_or("");
            if st == "Complete" || st == "Active" {
                return false;
            }
            let aid = a.get("id").and_then(Value::as_str).unwrap_or("");
            plan_s
                .and_then(|m| m.get(aid))
                .and_then(Value::as_f64)
                .is_some_and(|s| s < data_date)
        })
        .count();

    let mut pressure: HashMap<String, Vec<(f64, f64)>> = HashMap::new();
    for a in acts {
        if a.get("status").and_then(Value::as_str) == Some("Complete") {
            continue;
        }
        let aid = a.get("id").and_then(Value::as_str).unwrap_or("");
        let s_val = plan_s
            .and_then(|m| m.get(aid))
            .and_then(Value::as_f64)
            .unwrap_or(0.0);
        let f_val = plan_f
            .and_then(|m| m.get(aid))
            .and_then(Value::as_f64)
            .unwrap_or(0.0);
        if let Some(req) = a.get("req").and_then(Value::as_object) {
            for (rid, qty_v) in req {
                let qty = qty_v.as_f64().unwrap_or(0.0);
                let ev = pressure.entry(rid.clone()).or_default();
                ev.push((s_val, qty));
                ev.push((f_val, -qty));
            }
        }
    }

    let mut excess = 0.0_f64;
    if let Some(resources) = project.get("resources").and_then(Value::as_array) {
        for r in resources {
            let rid = r.get("id").and_then(Value::as_str).unwrap_or("");
            let cap = r.get("cap").and_then(Value::as_f64).unwrap_or(0.0);
            if let Some(ev) = pressure.get_mut(rid) {
                ev.sort_by(|a, b| a.0.total_cmp(&b.0).then_with(|| a.1.total_cmp(&b.1)));
                let mut sum = 0.0_f64;
                for &(_, qty) in ev.iter() {
                    sum += qty;
                    excess = excess.max((sum - cap) / cap.max(1.0));
                }
            }
        }
    }

    let x0 = ((open as f64) * 10.0 / n).min(1.0);
    let x1 = ((stale as f64) * 10.0 / n).min(1.0);
    let x2 = excess.min(1.0);
    let x3 = (1.0 - prob).min(1.0);
    let x4 = if cost_missing { 0.8 } else { 0.0 };
    let x5 = 1.0;
    let x6 = x0.max(x1).max(x2).max(x3).max(x4);
    let x = [x0, x1, x2, x3, x4, x5, x6];

    let mut best_i = 0usize;
    let mut best_score = f64::NEG_INFINITY;
    for (i, w) in WEIGHTS.iter().enumerate() {
        let s: f64 = w.iter().zip(x.iter()).map(|(wi, xi)| wi * xi).sum();
        if s > best_score {
            best_score = s;
            best_i = i;
        }
    }
    let reason = match best_i {
        0 => format!("{open} extra open starts"),
        1 => format!("{stale} unstarted activities before cutoff"),
        2 => format!(
            "{}% peak excess on CPM spans",
            (excess * 100.0).round() as i64
        ),
        3 => "Check low finish confidence against the target".to_string(),
        4 => "Progress recorded without archived cost".to_string(),
        _ => "Summarise risks, owners and next decisions".to_string(),
    };
    NextReviewRecommendation {
        action: ACTIONS[best_i].to_string(),
        reason,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn recommends_closeout_inputs_and_overloads() {
        let done = json!({"dataDate": 10, "activities": [{"id": "A1", "status": "Complete"}]});
        assert_eq!(
            next_review(&done, &json!({"S": {}, "F": {}}), Some(0.9), false).action,
            "Review closeout"
        );
        let open_proj = json!({"dataDate": 0, "activities": [{"id": "A1"}]});
        assert_eq!(
            next_review(
                &open_proj,
                &json!({"S": {"A1": 0}, "F": {"A1": 5}}),
                None,
                false
            )
            .action,
            "Review inputs"
        );
        let overloaded = json!({
            "dataDate": 0,
            "resources": [{"id": "R1", "cap": 1}],
            "activities": [
                {"id": "A1", "preds": [], "req": {"R1": 2}},
                {"id": "A2", "preds": [{"id": "A1"}], "req": {"R1": 2}}
            ]
        });
        let rec = next_review(
            &overloaded,
            &json!({"S": {"A1": 0, "A2": 0}, "F": {"A1": 5, "A2": 5}}),
            Some(0.9),
            false,
        );
        assert_eq!(rec.action, "Resolve overloads");
    }
}
