//! Structural metrics and schedule quality evaluator matching
//! `app/src/schedgen/learn/features.js` and `app/src/schedgen/eval/realism.js`.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use solvarium_core::Calendar;
use solvarium_cpm::{Activity as CpmActivity, Link as CpmLink, LinkType, Project as CpmProject};

use crate::generate::GenProject;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkMetrics {
    pub n: usize,
    pub links: usize,
    pub links_per_act: f64,
    pub fs_share: f64,
    pub lag_share: f64,
    pub crit_share: Option<f64>,
    pub float_ratio: Option<f64>,
    pub smooth: Option<f64>,
    pub wbs_depth: usize,
    pub makespan: Option<i64>,
    pub open_ends: usize,
    pub high_float_count: usize,
    pub negative_lags: usize,
    pub progress_consistent: bool,
}

fn median(xs: &mut [f64]) -> Option<f64> {
    if xs.is_empty() {
        return None;
    }
    xs.sort_by(f64::total_cmp);
    let m = xs.len() >> 1;
    if xs.len() % 2 == 1 {
        Some(xs[m])
    } else {
        Some((xs[m - 1] + xs[m]) / 2.0)
    }
}

/// Extract structural network metrics and resource smoothness matching `features.js:extractFeatures`.
pub fn evaluate_project(project: &GenProject) -> NetworkMetrics {
    let acts = &project.activities;
    let n = acts.len();
    let ids: HashSet<&str> = acts.iter().map(|a| a.id.as_str()).collect();
    let mut has_succ: HashSet<&str> = HashSet::with_capacity(n);

    let mut links = 0usize;
    let mut fs = 0usize;
    let mut lag = 0usize;
    let mut negative_lags = 0usize;
    for a in acts {
        for l in &a.preds {
            if !ids.contains(l.id.as_str()) {
                continue;
            }
            has_succ.insert(l.id.as_str());
            links += 1;
            if l.link_type.is_empty() || l.link_type == "FS" {
                fs += 1;
            }
            if l.lag != 0 {
                lag += 1;
            }
            if l.lag < 0 {
                negative_lags += 1;
            }
        }
    }

    let open_ends = acts
        .iter()
        .filter(|a| a.preds.is_empty() || !has_succ.contains(a.id.as_str()))
        .count()
        .saturating_sub(2); // start + finish milestones are expected

    let cal = Calendar::with_exceptions(
        &project.calendar.id,
        &project.calendar.name,
        project.calendar.week.map(|v| v != 0),
        project.calendar.day0,
        project.calendar.horizon,
        &project.calendar.exceptions,
        &[],
    );
    let cpm_acts: Vec<CpmActivity> = acts
        .iter()
        .map(|a| CpmActivity {
            id: a.id.clone(),
            dur: a.dur,
            cal: Some(project.calendar.id.clone()),
            preds: a
                .preds
                .iter()
                .map(|p| CpmLink {
                    id: p.id.clone(),
                    kind: match p.link_type.as_str() {
                        "SS" => LinkType::Ss,
                        "FF" => LinkType::Ff,
                        "SF" => LinkType::Sf,
                        _ => LinkType::Fs,
                    },
                    lag: p.lag,
                })
                .collect(),
            req: Vec::new(),
        })
        .collect();
    let cpm_proj = CpmProject {
        horizon: project.horizon,
        default_cal: project.calendar.id.clone(),
        calendars: vec![cal],
        resources: Vec::new(),
        activities: cpm_acts,
    };
    let cpm = solvarium_cpm::solve_cpm(&cpm_proj).ok();

    let mut real_count = 0usize;
    let mut crit_real = 0usize;
    let mut high_float_count = 0usize;
    let mut tf_vals: Vec<f64> = Vec::with_capacity(n);

    if let Some(ref c) = cpm {
        for (i, a) in acts.iter().enumerate() {
            if a.dur > 0 {
                real_count += 1;
                if c.critical[i] {
                    crit_real += 1;
                }
                let tf = c.tf[i];
                tf_vals.push(tf as f64);
                if tf > 44 {
                    high_float_count += 1;
                }
            }
        }
    }

    let makespan = cpm.as_ref().map(|c| c.makespan);
    let crit_share = if real_count > 0 && cpm.is_some() {
        Some(crit_real as f64 / real_count as f64)
    } else {
        None
    };
    let float_ratio = match (median(&mut tf_vals), makespan) {
        (Some(med), Some(span)) if span > 0 => Some(med / span as f64),
        _ => None,
    };

    // Resource smoothness: mean absolute day-to-day change of total CPM demand / mean demand
    let mut smooth = None;
    if let Some(ref c) = cpm
        && c.makespan > 1
    {
        let len = c.makespan as usize + 1;
        let mut d = vec![0.0_f64; len];
        for (i, a) in acts.iter().enumerate() {
            if a.dur <= 0 {
                continue;
            }
            let demand: f64 = a.req.values().filter(|&&v| v > 0).map(|&v| v as f64).sum();
            if demand == 0.0 {
                continue;
            }
            let es = c.es[i].max(0) as usize;
            let ef = (c.ef[i].max(0) as usize).min(len);
            for slot in &mut d[es..ef] {
                *slot += demand;
            }
        }
        let mut ch = 0.0;
        let mut tot = 0.0;
        for t in 1..len {
            ch += (d[t] - d[t - 1]).abs();
            tot += d[t];
        }
        if tot > 0.0 {
            smooth = Some(ch / (tot / len as f64) / len as f64);
        }
    }

    let wbs_depth = acts
        .iter()
        .map(|a| {
            a.wbs
                .split(['/', '.'])
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .count()
        })
        .max()
        .unwrap_or(0);

    let _unused: HashMap<String, usize> = HashMap::new();

    NetworkMetrics {
        n,
        links,
        links_per_act: if n > 0 { links as f64 / n as f64 } else { 0.0 },
        fs_share: if links > 0 {
            fs as f64 / links as f64
        } else {
            1.0
        },
        lag_share: if links > 0 {
            lag as f64 / links as f64
        } else {
            0.0
        },
        crit_share,
        float_ratio,
        smooth,
        wbs_depth,
        makespan,
        open_ends,
        high_float_count,
        negative_lags,
        progress_consistent: true,
    }
}
