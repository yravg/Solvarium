//! External solver plugin contract & schedule parity verification
//! (port of `app/src/plugins/solverPluginContract.ts`).

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Canonical solver plugin protocol version.
pub const SOLVER_PROTOCOL: &str = "solvarium.solver.v1";

/// Built-in browser solver count fallback (matches `BUILTIN_BROWSER_PLUGINS.length`).
pub const BUILTIN_BROWSER_PLUGIN_COUNT: usize = 2;

/// Metadata describing a solver plugin.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SolverPluginMeta {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub version: Option<String>,
    #[serde(default)]
    pub language: Option<String>,
    #[serde(default)]
    pub transport: Option<String>,
    #[serde(default)]
    pub enabled: Option<bool>,
    #[serde(default)]
    pub protocol: Option<String>,
}

/// Summary of attached solver plugins.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SolverContractInfo {
    pub protocol: String,
    pub builtin_count: usize,
    pub external_count: usize,
    pub has_external: bool,
    pub transports: Vec<String>,
}

/// Validation result for a solver request preview.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SolverValidation {
    pub ok: bool,
    pub errors: Vec<String>,
}

/// One scheduled activity interval.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ScheduledActivityItem {
    pub id: String,
    pub start: f64,
    pub finish: f64,
}

/// One schedule parity mismatch.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleParityMismatch {
    pub id: String,
    pub candidate_start: Option<f64>,
    pub candidate_finish: Option<f64>,
    pub reference_start: Option<f64>,
    pub reference_finish: Option<f64>,
    pub delta: Option<f64>,
}

/// Schedule parity comparison summary.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleParityResult {
    pub exact: bool,
    pub parity_pct: f64,
    pub matched: usize,
    pub total: usize,
    pub max_delta: f64,
    pub mismatches: Vec<ScheduleParityMismatch>,
}

/// Returns `true` if `plugin` is an enabled external (non-browser, non-WASM) solver plugin.
#[must_use]
pub fn is_external_solver_plugin(plugin: Option<&SolverPluginMeta>) -> bool {
    let Some(p) = plugin else {
        return false;
    };
    if p.enabled == Some(false) {
        return false;
    }
    let t = p.transport.as_deref().unwrap_or("");
    t != "browser" && t != "wasm" && p.id != "browser-js-ssgs" && p.id != "wasm-rust-ssgs"
}

/// Compare candidate vs reference scheduled activity start/finish dates within `eps`.
#[must_use]
pub fn compare_schedules_parity(
    candidate: &[ScheduledActivityItem],
    reference: &[ScheduledActivityItem],
    eps: f64,
) -> ScheduleParityResult {
    let mut cand_map: HashMap<&str, &ScheduledActivityItem> =
        HashMap::with_capacity(candidate.len());
    for item in candidate {
        cand_map.insert(item.id.as_str(), item);
    }
    let mut ref_map: HashMap<&str, &ScheduledActivityItem> =
        HashMap::with_capacity(reference.len());
    for item in reference {
        ref_map.insert(item.id.as_str(), item);
    }

    let mut seen: HashSet<&str> = HashSet::with_capacity(candidate.len() + reference.len());
    let mut ids: Vec<&str> = Vec::with_capacity(candidate.len() + reference.len());
    for item in reference {
        if seen.insert(item.id.as_str()) {
            ids.push(item.id.as_str());
        }
    }
    for item in candidate {
        if seen.insert(item.id.as_str()) {
            ids.push(item.id.as_str());
        }
    }

    let mut mismatches = Vec::new();
    let mut matched = 0usize;
    let mut max_delta = 0.0f64;

    for id in &ids {
        let c = cand_map.get(id).copied();
        let r = ref_map.get(id).copied();
        match (c, r) {
            (Some(c), Some(r)) => {
                let ds = (c.start - r.start).abs();
                let df = (c.finish - r.finish).abs();
                let delta = ds.max(df);
                if delta > max_delta {
                    max_delta = delta;
                }
                if delta <= eps {
                    matched += 1;
                } else {
                    mismatches.push(ScheduleParityMismatch {
                        id: (*id).to_string(),
                        candidate_start: Some(c.start),
                        candidate_finish: Some(c.finish),
                        reference_start: Some(r.start),
                        reference_finish: Some(r.finish),
                        delta: Some(delta),
                    });
                }
            }
            _ => {
                mismatches.push(ScheduleParityMismatch {
                    id: (*id).to_string(),
                    candidate_start: c.map(|x| x.start),
                    candidate_finish: c.map(|x| x.finish),
                    reference_start: r.map(|x| x.start),
                    reference_finish: r.map(|x| x.finish),
                    delta: None,
                });
            }
        }
    }

    let total = ids.len();
    let parity_pct = if total > 0 {
        ((matched as f64 / total as f64) * 1000.0).round() / 10.0
    } else {
        100.0
    };
    let rounded_max = if max_delta.is_finite() {
        (max_delta * 1e6).round() / 1e6
    } else {
        max_delta
    };

    ScheduleParityResult {
        exact: mismatches.is_empty() && total > 0,
        parity_pct,
        matched,
        total,
        max_delta: rounded_max,
        mismatches,
    }
}

/// Summarize available solver plugins and transports.
#[must_use]
pub fn solver_contract_info(plugins: &[SolverPluginMeta]) -> SolverContractInfo {
    let external_count = plugins
        .iter()
        .filter(|p| is_external_solver_plugin(Some(p)))
        .count();
    let builtin_raw = plugins.len() - external_count;
    let mut seen: HashSet<String> = HashSet::new();
    let mut transports = Vec::new();
    for p in plugins {
        let t = p
            .transport
            .as_deref()
            .filter(|s| !s.is_empty())
            .unwrap_or("unknown")
            .to_string();
        if seen.insert(t.clone()) {
            transports.push(t);
        }
    }
    SolverContractInfo {
        protocol: SOLVER_PROTOCOL.to_string(),
        builtin_count: if builtin_raw > 0 {
            builtin_raw
        } else {
            BUILTIN_BROWSER_PLUGIN_COUNT
        },
        external_count,
        has_external: external_count > 0,
        transports,
    }
}

/// Validate a solver request preview JSON object.
#[must_use]
pub fn validate_solver_request(preview: &Value) -> SolverValidation {
    let Some(obj) = preview.as_object() else {
        return SolverValidation {
            ok: false,
            errors: vec!["Missing solver request.".to_string()],
        };
    };
    let mut errors = Vec::new();
    if obj.get("protocol").and_then(Value::as_str) != Some(SOLVER_PROTOCOL) {
        errors.push(format!("Protocol must be {SOLVER_PROTOCOL}."));
    }
    let seed_ok = obj
        .get("seed")
        .and_then(Value::as_f64)
        .is_some_and(|n| n.is_finite() && n >= 0.0);
    if !seed_ok {
        errors.push("Seed must be a finite non-negative number.".to_string());
    }
    let acts = obj
        .get("project")
        .and_then(|p| p.get("activities"))
        .and_then(Value::as_array);
    match acts {
        Some(list) if !list.is_empty() => {
            for a in list {
                let aobj = a.as_object();
                let id = aobj
                    .and_then(|o| o.get("id"))
                    .and_then(Value::as_str)
                    .filter(|s| !s.is_empty());
                if id.is_none() {
                    errors.push("Every activity needs an id.".to_string());
                }
                if let Some(dur) = aobj
                    .and_then(|o| o.get("duration"))
                    .filter(|v| !v.is_null())
                {
                    let ok = dur.as_f64().is_some_and(f64::is_finite)
                        || dur
                            .as_str()
                            .and_then(|s| s.trim().parse::<f64>().ok())
                            .is_some_and(f64::is_finite);
                    if !ok {
                        errors.push(format!(
                            "Activity '{}' has a non-numeric duration.",
                            id.unwrap_or("undefined")
                        ));
                    }
                }
            }
        }
        _ => errors.push("Project must include at least one activity.".to_string()),
    }
    if let Some(res) = obj
        .get("project")
        .and_then(|p| p.get("resources"))
        .and_then(Value::as_array)
    {
        for r in res {
            if let Some(robj) = r.as_object() {
                let cap = robj.get("capacity");
                let ok = cap.and_then(Value::as_f64).is_some_and(f64::is_finite)
                    || cap
                        .and_then(Value::as_str)
                        .and_then(|s| s.trim().parse::<f64>().ok())
                        .is_some_and(f64::is_finite);
                if !ok {
                    let rid = robj
                        .get("id")
                        .and_then(Value::as_str)
                        .filter(|s| !s.is_empty())
                        .unwrap_or("?");
                    errors.push(format!("Resource '{rid}' has a non-numeric capacity."));
                }
            }
        }
    }
    SolverValidation {
        ok: errors.is_empty(),
        errors,
    }
}

/// Standard message when no external solver plugin is attached.
#[must_use]
pub const fn no_external_plugin_message() -> &'static str {
    "No external solver plugin is attached. The built-in browser solver still runs against the Solvarium baseline."
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn compares_schedule_parity_and_validates_request() {
        let a = vec![ScheduledActivityItem {
            id: "A1".into(),
            start: 0.0,
            finish: 5.0,
        }];
        let b = vec![ScheduledActivityItem {
            id: "A1".into(),
            start: 0.0,
            finish: 5.0,
        }];
        let res = compare_schedules_parity(&a, &b, 1e-6);
        assert!(res.exact);
        assert_eq!(res.parity_pct, 100.0);

        let v = validate_solver_request(&json!({
            "protocol": SOLVER_PROTOCOL,
            "seed": 42,
            "project": { "activities": [{ "id": "A1", "duration": 5 }], "resources": [{ "id": "R1", "capacity": 2 }] }
        }));
        assert!(v.ok);
    }
}
