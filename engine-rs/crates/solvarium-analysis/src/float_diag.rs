//! Float Diagnostics: Negative Float Magnitude Groups & Hard-Constraint Float Impact.
//!
//! Ports `app/src/analysis/quality/floatDiag.ts` (`negativeFloatGroups` and `constraintFloat`).
//! Reuses [`FastCpmKernel`] and relaxes each hard-constrained activity's constraints
//! in-place with zero heap allocations per probe.

use serde::{Deserialize, Serialize};

use crate::cpm_fast::FastCpmKernel;
use crate::model::{ActivityStatus, AnalysisProject};

/// Input payload for Float Diagnostics.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FloatDiagRequest {
    pub project: AnalysisProject,
    #[serde(default = "default_cap")]
    pub cap: usize,
}

const fn default_cap() -> usize {
    40
}

/// One negative-float activity entry.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NegFloatRow {
    pub id: String,
    pub name: String,
    pub wbs: String,
    pub tf_wd: i32,
}

/// One negative-float severity bucket (`-1..-5`, `-6..-20`, `< -20`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NegFloatGroup {
    pub key: String,
    pub lbl: String,
    pub n: usize,
    pub ids: Vec<String>,
    pub rows: Vec<NegFloatRow>,
}

/// Output of `negativeFloatGroups`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NegativeFloatGroupsResult {
    pub total: usize,
    pub groups: Vec<NegFloatGroup>,
    pub worst: Option<i32>,
}

/// One hard-constraint float impact row.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ConstraintFloatRow {
    pub id: String,
    pub name: String,
    pub wbs: String,
    pub types: String,
    pub tf_wd: Option<i32>,
    pub relaxed_wd: Option<i32>,
    pub gain_wd: Option<i32>,
}

/// Output of `constraintFloat`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ConstraintFloatResult {
    pub total: usize,
    pub cap: usize,
    pub capped: bool,
    pub rows: Vec<ConstraintFloatRow>,
}

/// Combined Float Diagnostics output.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FloatDiagResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    pub negative_float: NegativeFloatGroupsResult,
    pub constraint_float: ConstraintFloatResult,
}

fn is_population(a: &crate::model::AnalysisActivity) -> bool {
    a.status != ActivityStatus::Complete && !matches!(a.kind.as_deref(), Some("LOE" | "WBS"))
}

fn is_hard_code(code: i8) -> bool {
    // 2=SO, 4=FO, 5=MSO, 6=MFO, 7=SNLT, 8=FNLT
    matches!(code, 2 | 4 | 5 | 6 | 7 | 8)
}

fn wd_before_clamped(cal: &solvarium_core::Calendar, t: i32) -> i32 {
    let clamped = t.clamp(0, cal.horizon + 1) as usize;
    cal.idx_before.get(clamped).copied().unwrap_or(0)
}

fn kernel_tf_wd(k: &FastCpmKernel, i: usize) -> i32 {
    let c = &k.cals[k.cal_of[i]];
    wd_before_clamped(c, k.ls[i]) - wd_before_clamped(c, k.es[i])
}

/// Compute both negative-float magnitude groups and hard-constraint relaxation float gains.
#[must_use]
pub fn compute_float_diag(req: &FloatDiagRequest) -> FloatDiagResult {
    let mut kernel = match FastCpmKernel::build(&req.project, None) {
        Ok(k) => k,
        Err(e) => {
            return FloatDiagResult {
                ok: false,
                error: Some(e),
                negative_float: NegativeFloatGroupsResult {
                    total: 0,
                    groups: empty_neg_groups(),
                    worst: None,
                },
                constraint_float: ConstraintFloatResult {
                    total: 0,
                    cap: req.cap,
                    capped: false,
                    rows: Vec::new(),
                },
            };
        }
    };

    kernel.solve_base();
    let base_tf: Vec<i32> = (0..kernel.n).map(|i| kernel_tf_wd(&kernel, i)).collect();
    let base_es = kernel.es.clone();

    // 1. Negative float groups
    let mut neg: Vec<(usize, i32)> = Vec::new();
    for (i, a) in req.project.activities.iter().enumerate() {
        if !is_population(a) {
            continue;
        }
        let tf = base_tf[i];
        if tf < 0 {
            neg.push((i, tf));
        }
    }
    neg.sort_by(|&(ia, ta), &(ib, tb)| {
        ta.cmp(&tb).then_with(|| {
            req.project.activities[ia]
                .id
                .cmp(&req.project.activities[ib].id)
        })
    });

    let mut groups = empty_neg_groups();
    for &(i, tf) in &neg {
        let a = &req.project.activities[i];
        let bucket = if tf >= -5 {
            0
        } else if tf >= -20 {
            1
        } else {
            2
        };
        groups[bucket].ids.push(a.id.clone());
        groups[bucket].rows.push(NegFloatRow {
            id: a.id.clone(),
            name: a.name.clone(),
            wbs: a.wbs.clone(),
            tf_wd: tf,
        });
    }
    for g in &mut groups {
        g.n = g.rows.len();
    }
    let worst = neg.first().map(|&(_, tf)| tf);
    let negative_float = NegativeFloatGroupsResult {
        total: neg.len(),
        groups,
        worst,
    };

    // 2. Hard-constraint float impact
    let mut hard_indices: Vec<usize> = Vec::new();
    for (i, a) in req.project.activities.iter().enumerate() {
        if !is_population(a) {
            continue;
        }
        let has_hard = [a.cstr.as_ref(), a.cstr2.as_ref()]
            .into_iter()
            .flatten()
            .any(crate::model::AnalysisConstraint::is_hard);
        if has_hard {
            hard_indices.push(i);
        }
    }
    hard_indices.sort_by(|&ia, &ib| {
        base_es[ia].cmp(&base_es[ib]).then_with(|| {
            req.project.activities[ia]
                .id
                .cmp(&req.project.activities[ib].id)
        })
    });

    let cap = req.cap;
    let total = hard_indices.len();
    let capped = total > cap;
    let dur_vec = kernel.base_dur.clone();
    let rem_vec = kernel.base_rem.clone();
    let mut rows = Vec::with_capacity(total);

    for (rank, &idx) in hard_indices.iter().enumerate() {
        let a = &req.project.activities[idx];
        let types = [a.cstr.as_ref(), a.cstr2.as_ref()]
            .into_iter()
            .flatten()
            .filter(|c| c.is_hard())
            .map(|c| c.kind.as_str())
            .collect::<Vec<_>>()
            .join(" ");
        let tf_wd = base_tf[idx];

        if rank >= cap {
            rows.push(ConstraintFloatRow {
                id: a.id.clone(),
                name: a.name.clone(),
                wbs: a.wbs.clone(),
                types,
                tf_wd: Some(tf_wd),
                relaxed_wd: None,
                gain_wd: None,
            });
            continue;
        }

        // Relax only activity `idx`'s hard constraints in-place, re-solve, then restore.
        let c_start = kernel.c_off[idx];
        let c_end = kernel.c_off[idx + 1];
        let saved_codes: Vec<i8> = kernel.c_type[c_start..c_end].to_vec();
        for code in &mut kernel.c_type[c_start..c_end] {
            if is_hard_code(*code) {
                *code = 0;
            }
        }
        // Recompute allow_neg based on whether any non-zero constraint remains
        let saved_allow_neg = kernel.allow_neg;
        kernel.allow_neg = kernel.c_type.iter().any(|&c| c != 0);

        kernel.solve(&dur_vec, &rem_vec);
        let relaxed_wd = kernel_tf_wd(&kernel, idx);

        // Restore original constraint codes and allow_neg
        kernel.c_type[c_start..c_end].copy_from_slice(&saved_codes);
        kernel.allow_neg = saved_allow_neg;

        rows.push(ConstraintFloatRow {
            id: a.id.clone(),
            name: a.name.clone(),
            wbs: a.wbs.clone(),
            types,
            tf_wd: Some(tf_wd),
            relaxed_wd: Some(relaxed_wd),
            gain_wd: Some(relaxed_wd - tf_wd),
        });
    }

    FloatDiagResult {
        ok: true,
        error: None,
        negative_float,
        constraint_float: ConstraintFloatResult {
            total,
            cap,
            capped,
            rows,
        },
    }
}

fn empty_neg_groups() -> Vec<NegFloatGroup> {
    vec![
        NegFloatGroup {
            key: "g1".to_owned(),
            lbl: "−1 … −5".to_owned(),
            n: 0,
            ids: Vec::new(),
            rows: Vec::new(),
        },
        NegFloatGroup {
            key: "g2".to_owned(),
            lbl: "−6 … −20".to_owned(),
            n: 0,
            ids: Vec::new(),
            rows: Vec::new(),
        },
        NegFloatGroup {
            key: "g3".to_owned(),
            lbl: "< −20".to_owned(),
            n: 0,
            ids: Vec::new(),
            rows: Vec::new(),
        },
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{
        AnalysisActivity, AnalysisCalendar, AnalysisConstraint, AnalysisLink, LinkKind,
    };
    use std::collections::BTreeMap;

    #[test]
    fn float_diag_groups_negative_float_and_computes_relaxation_gain() {
        let p = AnalysisProject {
            horizon: 60,
            default_cal: "wd5".to_owned(),
            data_date: 0,
            start_date: None,
            deadline_wd: None,
            day_cost: 0.0,
            penalty_per_day: 0.0,
            out_of_sequence: Default::default(),
            calendars: vec![AnalysisCalendar {
                id: "wd5".to_owned(),
                name: "5d".to_owned(),
                week: [1, 1, 1, 1, 1, 0, 0],
                day0: 0,
                horizon: 60,
                hours_per_day: 8.0,
                exceptions: vec![],
                work_exceptions: vec![],
            }],
            resources: vec![],
            activities: vec![
                AnalysisActivity {
                    id: "A1".to_owned(),
                    name: "First".to_owned(),
                    wbs: "W1".to_owned(),
                    dur: 10,
                    remain: None,
                    cal: None,
                    kind: None,
                    status: ActivityStatus::NotStart,
                    preds: vec![],
                    req: BTreeMap::new(),
                    cstr: None,
                    cstr2: None,
                    act_start: None,
                    act_finish: None,
                    bl_start: None,
                    bl_finish: None,
                    cost: 0.0,
                    act_cost: 0.0,
                    pct_complete: 0.0,
                    start: None,
                    finish: None,
                },
                AnalysisActivity {
                    id: "A2".to_owned(),
                    name: "Tight".to_owned(),
                    wbs: "W1".to_owned(),
                    dur: 5,
                    remain: None,
                    cal: None,
                    kind: None,
                    status: ActivityStatus::NotStart,
                    preds: vec![AnalysisLink {
                        id: "A1".to_owned(),
                        kind: LinkKind::FS,
                        lag: 0,
                    }],
                    req: BTreeMap::new(),
                    cstr: Some(AnalysisConstraint {
                        kind: "FNLT".to_owned(),
                        day: Some(14),
                    }),
                    cstr2: None,
                    act_start: None,
                    act_finish: None,
                    bl_start: None,
                    bl_finish: None,
                    cost: 0.0,
                    act_cost: 0.0,
                    pct_complete: 0.0,
                    start: None,
                    finish: None,
                },
            ],
        };
        let res = compute_float_diag(&FloatDiagRequest {
            project: p,
            cap: 40,
        });
        assert!(res.ok);
        assert_eq!(res.negative_float.total, 1);
        assert!(res.negative_float.worst.unwrap() < 0);
        assert_eq!(res.constraint_float.total, 1);
        let row = &res.constraint_float.rows[0];
        assert_eq!(row.id, "A2");
        assert_eq!(row.relaxed_wd, Some(0));
        assert!(row.gain_wd.unwrap() > 0);
    }
}
