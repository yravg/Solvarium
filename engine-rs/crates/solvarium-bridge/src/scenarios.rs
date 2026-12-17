//! Deterministic multi-scenario option matrix expansion, direct spread cost, activity delta
//! extraction, and weighted min-max ranking matching `server/bridge/scenarios.mjs` and
//! `app/src/workspace/logic/scenarioRank.js`.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{BridgeError, BridgeResult};

pub const MAX_SCENARIOS: usize = 64;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScenarioInput {
    pub name: String,
    pub makespan: i64,
    #[serde(default)]
    pub ld_exposure: f64,
    pub project: Value,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct RankWeights {
    pub finish: Option<f64>,
    pub cost: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ActivityDelta {
    pub id: String,
    pub kind: String,
    pub dur_before: Option<i64>,
    pub dur_after: Option<i64>,
    pub name_changed: bool,
    pub wbs_changed: bool,
    pub cal_changed: bool,
    pub req_changed: bool,
    pub preds_changed: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ScenarioDiffRow {
    pub name: String,
    pub makespan: i64,
    pub delta_days: i64,
    pub spread_cost: i64,
    pub ld_exposure: f64,
    pub total_cost: f64,
    pub cost_delta: f64,
    pub added_count: usize,
    pub removed_count: usize,
    pub modified_count: usize,
    pub deltas: Vec<ActivityDelta>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RankedScenario {
    pub rank: usize,
    pub name: String,
    pub makespan: i64,
    #[serde(rename = "deltaDays")]
    pub delta_days: i64,
    #[serde(rename = "totalCost")]
    pub total_cost: f64,
    #[serde(rename = "costDelta")]
    pub cost_delta: f64,
    pub score: f64,
    pub best: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScenarioCompareResult {
    pub rows: Vec<ScenarioDiffRow>,
    pub ranking: Vec<RankedScenario>,
}

/// Expand factor option counts into Cartesian combinations, or validate explicit `combos`.
pub fn combos_of(
    factor_option_counts: &[usize],
    explicit: Option<&[Vec<usize>]>,
) -> BridgeResult<Vec<Vec<usize>>> {
    if let Some(combos) = explicit
        && !combos.is_empty()
    {
        for c in combos {
            if c.len() != factor_option_counts.len()
                || c.iter()
                    .enumerate()
                    .any(|(i, &k)| k >= factor_option_counts[i])
            {
                return Err(BridgeError::invalid_input(format!(
                    "combo {c:?} needs one option index per factor, inside its options"
                )));
            }
        }
        return Ok(combos.to_vec());
    }
    let mut all: Vec<Vec<usize>> = vec![Vec::new()];
    for &opt_count in factor_option_counts {
        let mut next = Vec::with_capacity(all.len().saturating_mul(opt_count));
        for prefix in &all {
            for k in 0..opt_count {
                let mut item = prefix.clone();
                item.push(k);
                next.push(item);
            }
        }
        all = next;
    }
    Ok(all)
}

/// Direct spread cost matching `scenarios.mjs::costOf`:
/// `Math.round(sum(act.dur * qty * rate))`.
pub fn cost_of(project: &Value) -> i64 {
    let mut rates: HashMap<&str, f64> = HashMap::new();
    if let Some(res) = project.get("resources").and_then(Value::as_array) {
        for r in res {
            if let Some(id) = r.get("id").and_then(Value::as_str) {
                let rate = r.get("rate").and_then(Value::as_f64).unwrap_or(0.0);
                rates.insert(id, rate);
            }
        }
    }
    let mut total = 0.0_f64;
    if let Some(acts) = project.get("activities").and_then(Value::as_array) {
        for a in acts {
            let dur = a.get("dur").and_then(Value::as_f64).unwrap_or(0.0);
            if let Some(req) = a.get("req").and_then(Value::as_object) {
                for (r_id, q_val) in req {
                    let q = q_val.as_f64().unwrap_or(0.0);
                    let rate = rates.get(r_id.as_str()).copied().unwrap_or(0.0);
                    total += dur * q * rate;
                }
            }
        }
    }
    (total + 0.5).floor() as i64
}

/// Extract deterministic activity-level deltas between a base project and a scenario project.
pub fn diff_project_activities(
    base: &Value,
    scen: &Value,
) -> (usize, usize, usize, Vec<ActivityDelta>) {
    let base_acts = base
        .get("activities")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let mut base_map: HashMap<&str, (usize, &Value)> = HashMap::with_capacity(base_acts.len());
    for (idx, a) in base_acts.iter().enumerate() {
        if let Some(id) = a.get("id").and_then(Value::as_str) {
            base_map.insert(id, (idx, a));
        }
    }
    diff_project_activities_indexed(base_acts, &base_map, scen)
}

fn diff_project_activities_indexed(
    base_acts: &[Value],
    base_map: &HashMap<&str, (usize, &Value)>,
    scen: &Value,
) -> (usize, usize, usize, Vec<ActivityDelta>) {
    let scen_acts = scen
        .get("activities")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);

    let mut seen = vec![false; base_acts.len()];
    let mut deltas = Vec::new();
    let mut added = 0_usize;
    let mut modified = 0_usize;

    for s in scen_acts {
        let Some(id) = s.get("id").and_then(Value::as_str) else {
            continue;
        };
        match base_map.get(id) {
            None => {
                added += 1;
                deltas.push(ActivityDelta {
                    id: id.to_string(),
                    kind: "added".to_string(),
                    dur_before: None,
                    dur_after: s.get("dur").and_then(Value::as_i64),
                    name_changed: false,
                    wbs_changed: false,
                    cal_changed: false,
                    req_changed: false,
                    preds_changed: false,
                });
            }
            Some(&(b_idx, b)) => {
                seen[b_idx] = true;
                let dur_b = b.get("dur").and_then(Value::as_i64);
                let dur_s = s.get("dur").and_then(Value::as_i64);
                let name_c = b.get("name") != s.get("name");
                let wbs_c = b.get("wbs") != s.get("wbs");
                let cal_c = b.get("cal") != s.get("cal");
                let req_c = b.get("req") != s.get("req");
                let preds_c = b.get("preds") != s.get("preds");
                if dur_b != dur_s || name_c || wbs_c || cal_c || req_c || preds_c {
                    modified += 1;
                    deltas.push(ActivityDelta {
                        id: id.to_string(),
                        kind: "modified".to_string(),
                        dur_before: dur_b,
                        dur_after: dur_s,
                        name_changed: name_c,
                        wbs_changed: wbs_c,
                        cal_changed: cal_c,
                        req_changed: req_c,
                        preds_changed: preds_c,
                    });
                }
            }
        }
    }

    let mut removed = 0_usize;
    for (idx, b) in base_acts.iter().enumerate() {
        if !seen[idx]
            && let Some(id) = b.get("id").and_then(Value::as_str)
        {
            removed += 1;
            deltas.push(ActivityDelta {
                id: id.to_string(),
                kind: "removed".to_string(),
                dur_before: b.get("dur").and_then(Value::as_i64),
                dur_after: None,
                name_changed: false,
                wbs_changed: false,
                cal_changed: false,
                req_changed: false,
                preds_changed: false,
            });
        }
    }

    (added, removed, modified, deltas)
}

fn norm_weight(v: Option<f64>, default: f64) -> f64 {
    match v {
        None => default,
        Some(x) if x.is_finite() => x.max(0.0),
        Some(_) => default,
    }
}

fn unit_scale(x: f64, lo: f64, hi: f64) -> f64 {
    if hi > lo { (x - lo) / (hi - lo) } else { 0.0 }
}

/// Compare and rank scenarios against `base_project`, matching `scenarios.mjs` + `scenarioRank.js`.
pub fn compare_and_rank(
    base_project: &Value,
    scenarios: &[ScenarioInput],
    weights: &RankWeights,
) -> ScenarioCompareResult {
    if scenarios.is_empty() {
        return ScenarioCompareResult {
            rows: Vec::new(),
            ranking: Vec::new(),
        };
    }
    let base_acts = base_project
        .get("activities")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let mut base_map: HashMap<&str, (usize, &Value)> = HashMap::with_capacity(base_acts.len());
    for (idx, a) in base_acts.iter().enumerate() {
        if let Some(id) = a.get("id").and_then(Value::as_str) {
            base_map.insert(id, (idx, a));
        }
    }

    let ref_makespan = scenarios[0].makespan;
    let mut rows = Vec::with_capacity(scenarios.len());
    let mut ref_total_cost = 0.0_f64;

    for (i, s) in scenarios.iter().enumerate() {
        let spread = cost_of(&s.project);
        let total = (spread as f64) + s.ld_exposure;
        if i == 0 {
            ref_total_cost = total;
        }
        let (added_count, removed_count, modified_count, deltas) =
            diff_project_activities_indexed(base_acts, &base_map, &s.project);
        rows.push(ScenarioDiffRow {
            name: s.name.clone(),
            makespan: s.makespan,
            delta_days: s.makespan - ref_makespan,
            spread_cost: spread,
            ld_exposure: s.ld_exposure,
            total_cost: total,
            cost_delta: total - ref_total_cost,
            added_count,
            removed_count,
            modified_count,
            deltas,
        });
    }

    let wf = norm_weight(weights.finish, 1.0);
    let wc = norm_weight(weights.cost, 1.0);
    let f0 = rows
        .iter()
        .map(|r| r.makespan as f64)
        .fold(f64::INFINITY, f64::min);
    let f1 = rows
        .iter()
        .map(|r| r.makespan as f64)
        .fold(f64::NEG_INFINITY, f64::max);
    let c0 = rows
        .iter()
        .map(|r| r.total_cost)
        .fold(f64::INFINITY, f64::min);
    let c1 = rows
        .iter()
        .map(|r| r.total_cost)
        .fold(f64::NEG_INFINITY, f64::max);

    let mut scored: Vec<(usize, f64, i64)> = rows
        .iter()
        .enumerate()
        .map(|(i, r)| {
            let s =
                wf * unit_scale(r.makespan as f64, f0, f1) + wc * unit_scale(r.total_cost, c0, c1);
            (i, s, r.makespan)
        })
        .collect();

    scored.sort_by(|a, b| {
        a.1.total_cmp(&b.1)
            .then_with(|| a.2.cmp(&b.2))
            .then_with(|| a.0.cmp(&b.0))
    });

    let ranking = scored
        .into_iter()
        .enumerate()
        .map(|(k, (orig_idx, raw_score, _))| {
            let r = &rows[orig_idx];
            let rounded_score = (raw_score * 1000.0).round() / 1000.0;
            RankedScenario {
                rank: k + 1,
                name: r.name.clone(),
                makespan: r.makespan,
                delta_days: r.delta_days,
                total_cost: r.total_cost,
                cost_delta: r.cost_delta,
                score: rounded_score,
                best: k == 0,
            }
        })
        .collect();

    ScenarioCompareResult { rows, ranking }
}
