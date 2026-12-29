//! Pure Rust port of `app/src/agent/workflow/exploreDeep.ts` (C6).
//! Crew-allocation duration model with diminishing returns / congestion,
//! labour-gang pool injection, per-activity crew overrides, and usage histograms.

use std::collections::{HashMap, HashSet};

use serde_json::{Map, Value, json};

pub const LAB: &str = "_LAB";
pub const NOMINAL: i64 = 2;
pub const MAX_CREW: i64 = 4;
pub const CONGESTION: f64 = 0.08;
pub const MIN_DUR: i64 = 3;
pub const GANG_RATE_DAY: i64 = 750;

/// Duration of an activity of nominal duration `d` worked by `k` gangs (whole days, at least 1).
#[must_use]
pub fn crew_dur(d: f64, k: f64) -> i64 {
    if !d.is_finite() || !k.is_finite() || k <= 0.0 {
        return 1;
    }
    let eff = 1.0 - CONGESTION * (k - NOMINAL as f64).max(0.0);
    if eff <= 0.0 {
        return 1;
    }
    let raw = ((d * NOMINAL as f64) / (k * eff) - 1e-9).ceil();
    (raw as i64).max(1)
}

/// Whether an activity's duration can move with its crew count.
#[must_use]
pub fn crewable(a: &Value) -> bool {
    let dur = a.get("dur").and_then(Value::as_f64).unwrap_or(0.0);
    let kind = a.get("kind").and_then(Value::as_str).unwrap_or("");
    let status = a.get("status").and_then(Value::as_str).unwrap_or("");
    let dur_fixed = a.get("durFixed").and_then(Value::as_bool).unwrap_or(false);
    dur >= MIN_DUR as f64
        && kind != "LOE"
        && (status.is_empty() || status == "NotStart")
        && !dur_fixed
}

/// Return a new project with the labour-gang pool added and nominal crews on crewable activities.
#[must_use]
pub fn add_gangs(
    project: &Value,
    limit: Option<f64>,
    rate: f64,
    bound_resources: &HashSet<String>,
) -> Value {
    let acts = project
        .get("activities")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);
    let ids: Vec<String> = acts
        .iter()
        .filter(|a| {
            let is_bound = a
                .get("req")
                .and_then(Value::as_object)
                .is_some_and(|req| req.keys().any(|k| bound_resources.contains(k)));
            crewable(a) && !is_bound
        })
        .filter_map(|a| a.get("id").and_then(Value::as_str).map(String::from))
        .collect();

    let mut out = project.clone();
    let Some(obj) = out.as_object_mut() else {
        return out;
    };
    let mut explore = obj
        .get("explore")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();

    if ids.is_empty() {
        explore.insert("crewIds".to_string(), json!([]));
        obj.insert("explore".to_string(), Value::Object(explore));
        return out;
    }

    let cap: i64 = match limit.filter(|&v| v > 0.0 && v.is_finite()) {
        Some(lim) => (lim.floor() as i64).max(1),
        None => (ids.len() as i64) * MAX_CREW,
    };
    let nom = NOMINAL.min(cap);
    let id_set: HashSet<&str> = ids.iter().map(String::as_str).collect();
    let mut orig = Map::new();
    let next_acts: Vec<Value> = acts
        .iter()
        .map(|a| {
            let aid = a.get("id").and_then(Value::as_str).unwrap_or("");
            if !id_set.contains(aid) {
                return a.clone();
            }
            let d = a.get("dur").and_then(Value::as_f64).unwrap_or(0.0);
            orig.insert(aid.to_string(), a.get("dur").cloned().unwrap_or(json!(0)));
            let mut cloned = a.clone();
            if let Some(ao) = cloned.as_object_mut() {
                ao.insert("dur".to_string(), json!(crew_dur(d, nom as f64)));
                let mut req = ao
                    .get("req")
                    .and_then(Value::as_object)
                    .cloned()
                    .unwrap_or_default();
                req.insert(LAB.to_string(), json!(nom));
                ao.insert("req".to_string(), Value::Object(req));
            }
            cloned
        })
        .collect();

    let horizon = project.get("horizon").and_then(Value::as_f64).unwrap_or(0.0);
    let new_horizon = (horizon * 2.0).ceil() as i64;
    let mut resources = project
        .get("resources")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let rate_val = if rate.fract() == 0.0 {
        json!(rate as i64)
    } else {
        json!(rate)
    };
    resources.push(json!({
        "id": LAB,
        "name": "Labour crew",
        "cap": cap,
        "rate": rate_val,
        "kind": "crew",
    }));
    explore.insert("crewIds".to_string(), json!(ids));
    explore.insert("orig".to_string(), Value::Object(orig));
    explore.insert("gangCap".to_string(), json!(cap));

    obj.insert("activities".to_string(), Value::Array(next_acts));
    obj.insert("horizon".to_string(), json!(new_horizon));
    obj.insert("resources".to_string(), Value::Array(resources));
    obj.insert("explore".to_string(), Value::Object(explore));
    out
}

/// Apply per-activity crew counts to a gang-pool project.
#[must_use]
pub fn with_crews(project: &Value, crews: &HashMap<String, f64>) -> Value {
    let Some(ex) = project.get("explore").and_then(Value::as_object) else {
        return project.clone();
    };
    let Some(orig) = ex.get("orig").and_then(Value::as_object) else {
        return project.clone();
    };
    if crews.is_empty() {
        return project.clone();
    }
    let gang_cap = ex.get("gangCap").and_then(Value::as_i64).unwrap_or(MAX_CREW);
    let acts = project
        .get("activities")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);
    let next_acts: Vec<Value> = acts
        .iter()
        .map(|a| {
            let aid = a.get("id").and_then(Value::as_str).unwrap_or("");
            let Some(&k) = crews.get(aid) else {
                return a.clone();
            };
            let Some(orig_d) = orig.get(aid).and_then(Value::as_f64) else {
                return a.clone();
            };
            let kk = (k.round() as i64).clamp(1, MAX_CREW.min(gang_cap));
            let mut cloned = a.clone();
            if let Some(ao) = cloned.as_object_mut() {
                ao.insert("dur".to_string(), json!(crew_dur(orig_d, kk as f64)));
                let mut req = ao
                    .get("req")
                    .and_then(Value::as_object)
                    .cloned()
                    .unwrap_or_default();
                req.insert(LAB.to_string(), json!(kk));
                ao.insert("req".to_string(), Value::Object(req));
            }
            cloned
        })
        .collect();
    let mut out = project.clone();
    if let Some(obj) = out.as_object_mut() {
        obj.insert("activities".to_string(), Value::Array(next_acts));
    }
    out
}

#[must_use]
pub fn crew_usage(res: &Value) -> Vec<i64> {
    res.get("usage")
        .and_then(|u| u.get(LAB))
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .map(|v| v.as_i64().unwrap_or(0))
                .collect()
        })
        .unwrap_or_default()
}

#[must_use]
pub fn peak_crews(res: &Value) -> i64 {
    crew_usage(res).into_iter().fold(0, i64::max)
}

#[must_use]
pub fn crew_hist(res: &Value, n: usize, span: Option<usize>) -> Vec<i64> {
    if n == 0 {
        return Vec::new();
    }
    let u = crew_usage(res);
    let makespan = res.get("makespan").and_then(Value::as_u64).unwrap_or(0) as usize;
    let sp = span.unwrap_or(makespan);
    let w = (((sp + 1) as f64) / (n as f64)).ceil().max(1.0) as usize;
    let mut out = Vec::with_capacity(n);
    for b in 0..n {
        let mut m = 0;
        let start = b * w;
        let end = ((b + 1) * w).min(makespan + 1);
        for t in start..end {
            let v = u.get(t).copied().unwrap_or(0);
            if v > m {
                m = v;
            }
        }
        out.push(m);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_crew_durations_and_histogram() {
        assert_eq!(crew_dur(10.0, 2.0), 10);
        assert_eq!(crew_dur(10.0, 4.0), 6);
        assert_eq!(crew_dur(10.0, 1.0), 20);
        let proj = json!({
            "horizon": 30,
            "resources": [],
            "activities": [
                {"id": "A1", "dur": 10, "req": {}},
                {"id": "M1", "dur": 0, "req": {}}
            ]
        });
        let g = add_gangs(&proj, Some(6.0), 750.0, &HashSet::new());
        assert_eq!(g["explore"]["crewIds"], json!(["A1"]));
        let res = json!({"makespan": 5, "usage": {"_LAB": [2, 4, 4, 2, 1, 0]}});
        assert_eq!(peak_crews(&res), 4);
        assert_eq!(crew_hist(&res, 3, None), vec![4, 4, 1]);
    }
}
