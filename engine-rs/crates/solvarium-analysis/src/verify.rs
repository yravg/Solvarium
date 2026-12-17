//! Deterministic schedule & resource feasibility verifier and research benchmark KPI scorer.
//!
//! Verifies:
//! 1. Precedence satisfaction across all `FS` / `SS` / `FF` / `SF` links with working-day lags.
//! 2. Duration and calendar working-day date consistency (`start`, `finish`, `dur`).
//! 3. Resource capacity envelope across the full schedule horizon using `O(N + H)` difference arrays.
//! 4. Makespan, working-day makespan, overload metrics, utilization, time/penalty cost, and weighted KPI score.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};

use crate::cpm_fast::{
    FastCpmKernel, add_work, advance_work, min_start_for_finish, snap_start, wd_between,
};
use crate::model::{AnalysisProject, LinkKind};

/// Objective weights for the benchmark KPI scorer.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifyWeights {
    #[serde(default = "w_one")]
    pub makespan: f64,
    #[serde(default = "w_overload")]
    pub overload: f64,
    #[serde(default = "w_violation")]
    pub violation: f64,
    #[serde(default)]
    pub cost: f64,
}

const fn w_one() -> f64 {
    1.0
}
const fn w_overload() -> f64 {
    100.0
}
const fn w_violation() -> f64 {
    1000.0
}

impl Default for VerifyWeights {
    fn default() -> Self {
        Self {
            makespan: 1.0,
            overload: 100.0,
            violation: 1000.0,
            cost: 0.0,
        }
    }
}

/// Request for `verify_schedule`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifyRequest {
    pub project: AnalysisProject,
    /// Optional explicit start days keyed by activity id (overrides CPM early starts).
    #[serde(default)]
    pub starts: HashMap<String, i32>,
    /// Optional explicit finish days keyed by activity id (overrides CPM early finishes).
    #[serde(default)]
    pub finishes: HashMap<String, i32>,
    #[serde(default)]
    pub weights: VerifyWeights,
}

/// A single precedence violation.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrecedenceViolation {
    pub from: String,
    pub to: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub lag: i32,
    pub required: i32,
    pub actual: i32,
    pub deficit: i32,
}

/// A single duration/date consistency violation.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DurationViolation {
    pub id: String,
    pub start: i32,
    pub finish: i32,
    pub expected_finish: i32,
    pub reason: String,
}

/// Contiguous resource overload span.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverloadSpan {
    pub res: String,
    pub from: i32,
    pub to: i32,
    pub peak: f64,
    pub cap: f64,
}

/// Per-resource capacity envelope summary.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResourceEnvelope {
    pub id: String,
    pub cap: f64,
    pub peak: f64,
    pub overload_days: usize,
    pub total_overload_units: f64,
    pub utilization: f64,
}

/// Full schedule verification & benchmark KPI score.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifyResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    pub feasible: bool,
    pub activities: usize,
    pub resources: usize,
    pub makespan: i32,
    pub makespan_wd: i32,
    pub critical_count: usize,
    pub precedence_violation_count: usize,
    pub duration_violation_count: usize,
    pub resource_overload_spans: usize,
    pub peak_overload: f64,
    pub total_overload_units: f64,
    pub mean_utilization: f64,
    pub late_wd: i32,
    pub time_cost: f64,
    pub penalty: f64,
    pub weighted_score: f64,
    pub precedence_violations: Vec<PrecedenceViolation>,
    pub duration_violations: Vec<DurationViolation>,
    pub overloads: Vec<OverloadSpan>,
    pub resource_envelopes: Vec<ResourceEnvelope>,
}

/// Verify schedule precedence, duration/calendar consistency, and resource capacity envelope,
/// returning deterministic feasibility flags and benchmark KPI scores.
#[must_use]
pub fn verify_schedule(req: &VerifyRequest) -> VerifyResult {
    let p = &req.project;
    let n = p.activities.len();
    let mut kernel = match FastCpmKernel::build(p, None) {
        Ok(k) => k,
        Err(e) => {
            return VerifyResult {
                ok: false,
                error: Some(e),
                feasible: false,
                activities: n,
                resources: p.resources.len(),
                makespan: 0,
                makespan_wd: 0,
                critical_count: 0,
                precedence_violation_count: 0,
                duration_violation_count: 0,
                resource_overload_spans: 0,
                peak_overload: 0.0,
                total_overload_units: 0.0,
                mean_utilization: 0.0,
                late_wd: 0,
                time_cost: 0.0,
                penalty: 0.0,
                weighted_score: f64::INFINITY,
                precedence_violations: Vec::new(),
                duration_violations: Vec::new(),
                overloads: Vec::new(),
                resource_envelopes: Vec::new(),
            };
        }
    };
    kernel.solve_base();

    let mut id_to_idx: HashMap<&str, usize> = HashMap::with_capacity(n);
    for (i, a) in p.activities.iter().enumerate() {
        id_to_idx.insert(a.id.as_str(), i);
    }

    // Resolve scheduled start / finish per activity (explicit override > activity field > CPM)
    let mut s = Vec::with_capacity(n);
    let mut f = Vec::with_capacity(n);
    let mut makespan = 0i32;
    for (i, a) in p.activities.iter().enumerate() {
        let si = req
            .starts
            .get(&a.id)
            .copied()
            .or(a.start)
            .unwrap_or(kernel.s[i]);
        let fi = req
            .finishes
            .get(&a.id)
            .copied()
            .or(a.finish)
            .unwrap_or_else(|| {
                if req.starts.contains_key(&a.id) || a.start.is_some() {
                    let cal = &kernel.cals[kernel.cal_of[i]];
                    add_work(cal, si, a.dur.max(0))
                } else {
                    kernel.f[i]
                }
            });
        s.push(si);
        f.push(fi);
        if fi > makespan {
            makespan = fi;
        }
    }

    // 1. Duration & date consistency check
    let mut duration_violations = Vec::new();
    for (i, a) in p.activities.iter().enumerate() {
        let cal = &kernel.cals[kernel.cal_of[i]];
        let d = a.dur.max(0);
        let expected_f = match a.status {
            crate::model::ActivityStatus::Complete => f[i],
            crate::model::ActivityStatus::Active => {
                let rem = a.remaining_dur();
                if rem == 0 {
                    kernel.rs[i]
                } else {
                    add_work(cal, kernel.rs[i], rem)
                }
            }
            crate::model::ActivityStatus::NotStart => {
                if d == 0 {
                    s[i]
                } else {
                    add_work(cal, s[i], d)
                }
            }
        };
        if s[i] < 0 {
            duration_violations.push(DurationViolation {
                id: a.id.clone(),
                start: s[i],
                finish: f[i],
                expected_finish: expected_f,
                reason: "negative-start".to_owned(),
            });
        } else if f[i] < s[i] {
            duration_violations.push(DurationViolation {
                id: a.id.clone(),
                start: s[i],
                finish: f[i],
                expected_finish: expected_f,
                reason: "finish-before-start".to_owned(),
            });
        } else if !a.is_complete() && !a.is_loe() && f[i] != expected_f {
            duration_violations.push(DurationViolation {
                id: a.id.clone(),
                start: s[i],
                finish: f[i],
                expected_finish: expected_f,
                reason: "duration-mismatch".to_owned(),
            });
        } else if d > 0
            && a.status == crate::model::ActivityStatus::NotStart
            && !a.is_loe()
            && snap_start(cal, s[i], d) != s[i]
        {
            duration_violations.push(DurationViolation {
                id: a.id.clone(),
                start: s[i],
                finish: f[i],
                expected_finish: expected_f,
                reason: "non-working-start".to_owned(),
            });
        }
    }

    // 2. Precedence satisfaction check across all links
    let mut precedence_violations = Vec::new();
    for (to_idx, a) in p.activities.iter().enumerate() {
        let cal_to = &kernel.cals[kernel.cal_of[to_idx]];
        let d_to = a.dur.max(0);
        for link in &a.preds {
            let Some(&from_idx) = id_to_idx.get(link.id.as_str()) else {
                continue;
            };
            let cal_from = &kernel.cals[kernel.cal_of[from_idx]];
            let required = match link.kind {
                LinkKind::FS => advance_work(cal_from, f[from_idx], link.lag),
                LinkKind::SS => advance_work(cal_from, s[from_idx], link.lag),
                LinkKind::FF => min_start_for_finish(
                    cal_to,
                    advance_work(cal_from, f[from_idx], link.lag),
                    d_to,
                ),
                LinkKind::SF => min_start_for_finish(
                    cal_to,
                    advance_work(cal_from, s[from_idx], link.lag),
                    d_to,
                ),
            };
            let actual = s[to_idx];
            if actual < required {
                precedence_violations.push(PrecedenceViolation {
                    from: p.activities[from_idx].id.clone(),
                    to: a.id.clone(),
                    kind: link.kind.as_str().to_owned(),
                    lag: link.lag,
                    required,
                    actual,
                    deficit: required - actual,
                });
            }
        }
    }

    // 3. Resource capacity envelope across 0..makespan
    let span_len = makespan.max(0) as usize;
    let mut res_idx: HashMap<&str, usize> = HashMap::with_capacity(p.resources.len());
    for (ri, r) in p.resources.iter().enumerate() {
        res_idx.insert(r.id.as_str(), ri);
    }

    let mut usage: Vec<Vec<f64>> = vec![vec![0.0; span_len]; p.resources.len()];
    if span_len > 0 && !p.resources.is_empty() {
        for (i, a) in p.activities.iter().enumerate() {
            if a.dur <= 0 || a.req.is_empty() {
                continue;
            }
            let cal = &kernel.cals[kernel.cal_of[i]];
            let t0 = s[i].max(0) as usize;
            let t1 = (f[i].max(0) as usize).min(span_len);
            if t0 >= t1 {
                continue;
            }
            for (rid, &units) in &a.req {
                if !units.is_finite() || units <= 0.0 {
                    continue;
                }
                if let Some(&ri) = res_idx.get(rid.as_str()) {
                    let row = &mut usage[ri];
                    for (t, cell) in row.iter_mut().enumerate().take(t1).skip(t0) {
                        if cal.is_work.get(t).copied().unwrap_or(true) {
                            *cell += units;
                        }
                    }
                }
            }
        }
    }

    let mut overloads = Vec::new();
    let mut resource_envelopes = Vec::with_capacity(p.resources.len());
    let mut peak_overload = 0.0f64;
    let mut total_overload_units = 0.0f64;
    let mut util_sum = 0.0f64;
    let mut util_count = 0usize;

    let def_cal = &kernel.cals[kernel.default_cal_idx];
    let makespan_wd = wd_between(def_cal, 0, makespan);

    for (ri, r) in p.resources.iter().enumerate() {
        let cap = r.cap;
        let row = &usage[ri];
        let mut peak = 0.0f64;
        let mut overload_days = 0usize;
        let mut res_overload_units = 0.0f64;
        let mut used_units = 0.0f64;
        let mut span_start: Option<i32> = None;
        let mut span_peak = 0.0f64;

        for (t, &u) in row.iter().enumerate() {
            if u > peak {
                peak = u;
            }
            used_units += u;
            if u > cap + 1e-9 {
                let over = u - cap;
                overload_days += 1;
                res_overload_units += over;
                if over > peak_overload {
                    peak_overload = over;
                }
                if span_start.is_none() {
                    span_start = Some(t as i32);
                    span_peak = u;
                } else if u > span_peak {
                    span_peak = u;
                }
            } else if let Some(from) = span_start.take() {
                overloads.push(OverloadSpan {
                    res: r.id.clone(),
                    from,
                    to: t as i32,
                    peak: span_peak,
                    cap,
                });
            }
        }
        if let Some(from) = span_start {
            overloads.push(OverloadSpan {
                res: r.id.clone(),
                from,
                to: span_len as i32,
                peak: span_peak,
                cap,
            });
        }

        total_overload_units += res_overload_units;
        let avail_units = cap * f64::from(makespan_wd.max(1));
        let utilization = if avail_units > 0.0 {
            used_units / avail_units
        } else {
            0.0
        };
        if cap > 0.0 {
            util_sum += utilization;
            util_count += 1;
        }
        resource_envelopes.push(ResourceEnvelope {
            id: r.id.clone(),
            cap,
            peak,
            overload_days,
            total_overload_units: res_overload_units,
            utilization,
        });
    }

    let mean_utilization = if util_count > 0 {
        util_sum / util_count as f64
    } else {
        0.0
    };
    let critical_count = kernel.crit.iter().filter(|&&c| c != 0).count();
    let late_wd = p.deadline_wd.map_or(0, |dl| (makespan_wd - dl).max(0));
    let time_cost = f64::from(makespan_wd) * p.day_cost;
    let penalty = f64::from(late_wd) * p.penalty_per_day;

    let prec_cnt = precedence_violations.len();
    let dur_cnt = duration_violations.len();
    let ov_cnt = overloads.len();
    let feasible = prec_cnt == 0 && dur_cnt == 0 && ov_cnt == 0;

    let w = req.weights;
    let weighted_score = w.makespan * f64::from(makespan_wd)
        + w.overload * total_overload_units
        + w.violation * (prec_cnt + dur_cnt) as f64
        + w.cost * (time_cost + penalty);

    VerifyResult {
        ok: true,
        error: None,
        feasible,
        activities: n,
        resources: p.resources.len(),
        makespan,
        makespan_wd,
        critical_count,
        precedence_violation_count: prec_cnt,
        duration_violation_count: dur_cnt,
        resource_overload_spans: ov_cnt,
        peak_overload,
        total_overload_units,
        mean_utilization,
        late_wd,
        time_cost,
        penalty,
        weighted_score,
        precedence_violations,
        duration_violations,
        overloads,
        resource_envelopes,
    }
}
