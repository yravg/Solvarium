//! Critical Path Drag analysis (`computeDragTable` / `computeForensicDrag`).
//!
//! Ports `app/src/engine/engine.js` (`computeDragTable`, CPM mode) and
//! `app/src/analysis/forensics/dragAnalysis.ts` (`computeForensicDrag`).
//! Uses [`FastCpmKernel`] so the schedule graph and calendars are compiled once
//! and each activity duration-zero probe runs in-place with zero heap allocations.

use serde::{Deserialize, Serialize};

use crate::cpm_fast::{FastCpmKernel, wd_at};
use crate::model::AnalysisProject;

/// Input payload for Critical Path Drag analysis.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DragRequest {
    pub project: AnalysisProject,
}

/// Per-activity drag result matching `computeDragTable` rows.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DragRow {
    pub id: String,
    pub name: String,
    pub dur: i32,
    pub with_dur: i32,
    pub without_dur: i32,
    pub with_wd: i32,
    pub without_wd: i32,
    pub drag: i32,
    pub drag_wd: i32,
    pub drag_cost: f64,
    pub critical: bool,
    pub float: i32,
}

/// Output payload for Critical Path Drag analysis.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DragResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    pub mode: String,
    pub base_makespan: i32,
    pub base_makespan_wd: i32,
    pub rows: Vec<DragRow>,
}

/// Compute Critical Path Drag for every positive-duration activity in `req.project`.
#[must_use]
pub fn compute_drag(req: &DragRequest) -> DragResult {
    let mut kernel = match FastCpmKernel::build(&req.project, None) {
        Ok(k) => k,
        Err(e) => {
            return DragResult {
                ok: false,
                error: Some(e),
                mode: "cpm".to_owned(),
                base_makespan: 0,
                base_makespan_wd: 0,
                rows: Vec::new(),
            };
        }
    };

    let n = kernel.n;
    let mut dur_vec = kernel.base_dur.clone();
    let rem_vec = kernel.base_rem.clone();

    kernel.solve(&dur_vec, &rem_vec);
    let base_makespan = kernel.makespan;
    let base_makespan_wd = kernel.makespan_wd;
    let base_tf: Vec<i32> = (0..n)
        .map(|i| {
            let c = &kernel.cals[kernel.cal_of[i]];
            match kernel.status[i] {
                2 => 0,
                1 => wd_at(c, kernel.lf[i]) - wd_at(c, kernel.ef[i]),
                _ => wd_at(c, kernel.ls[i]) - wd_at(c, kernel.es[i]),
            }
        })
        .collect();
    let base_crit = kernel.crit.clone();
    let day_cost = req.project.day_cost;

    let mut rows = Vec::with_capacity(n);
    for (i, a) in req.project.activities.iter().enumerate() {
        if a.dur <= 0 {
            continue;
        }
        let saved_dur = dur_vec[i];
        dur_vec[i] = 0;
        kernel.solve(&dur_vec, &rem_vec);
        let without_dur = kernel.makespan;
        let without_wd = kernel.makespan_wd;
        dur_vec[i] = saved_dur;

        let drag = base_makespan - without_dur;
        let drag_wd = base_makespan_wd - without_wd;
        let drag_cost = f64::from(drag_wd) * day_cost;

        rows.push(DragRow {
            id: a.id.clone(),
            name: a.name.clone(),
            dur: a.dur,
            with_dur: base_makespan,
            without_dur,
            with_wd: base_makespan_wd,
            without_wd,
            drag,
            drag_wd,
            drag_cost,
            critical: base_crit[i] != 0,
            float: base_tf[i],
        });
    }

    rows.sort_by(|x, y| y.drag.cmp(&x.drag).then_with(|| x.id.cmp(&y.id)));

    DragResult {
        ok: true,
        error: None,
        mode: "cpm".to_owned(),
        base_makespan,
        base_makespan_wd,
        rows,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{AnalysisActivity, AnalysisCalendar, AnalysisLink, LinkKind};
    use std::collections::BTreeMap;

    fn diamond_project() -> AnalysisProject {
        AnalysisProject {
            horizon: 120,
            default_cal: "wd5".to_owned(),
            data_date: 0,
            start_date: Some("2024-07-15".to_owned()),
            deadline_wd: None,
            day_cost: 500.0,
            penalty_per_day: 0.0,
            out_of_sequence: Default::default(),
            calendars: vec![AnalysisCalendar {
                id: "wd5".to_owned(),
                name: "5d".to_owned(),
                week: [1, 1, 1, 1, 1, 0, 0],
                day0: 0,
                horizon: 120,
                hours_per_day: 8.0,
                exceptions: vec![],
                work_exceptions: vec![],
            }],
            resources: vec![],
            activities: vec![
                AnalysisActivity {
                    id: "A1".to_owned(),
                    name: "Start".to_owned(),
                    wbs: "W1".to_owned(),
                    dur: 4,
                    remain: None,
                    cal: None,
                    kind: None,
                    status: Default::default(),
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
                    name: "Long Branch".to_owned(),
                    wbs: "W1".to_owned(),
                    dur: 10,
                    remain: None,
                    cal: None,
                    kind: None,
                    status: Default::default(),
                    preds: vec![AnalysisLink {
                        id: "A1".to_owned(),
                        kind: LinkKind::FS,
                        lag: 0,
                    }],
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
                    id: "A3".to_owned(),
                    name: "Short Branch".to_owned(),
                    wbs: "W1".to_owned(),
                    dur: 6,
                    remain: None,
                    cal: None,
                    kind: None,
                    status: Default::default(),
                    preds: vec![AnalysisLink {
                        id: "A1".to_owned(),
                        kind: LinkKind::FS,
                        lag: 0,
                    }],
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
                    id: "A4".to_owned(),
                    name: "Finish".to_owned(),
                    wbs: "W1".to_owned(),
                    dur: 3,
                    remain: None,
                    cal: None,
                    kind: None,
                    status: Default::default(),
                    preds: vec![
                        AnalysisLink {
                            id: "A2".to_owned(),
                            kind: LinkKind::FS,
                            lag: 0,
                        },
                        AnalysisLink {
                            id: "A3".to_owned(),
                            kind: LinkKind::FS,
                            lag: 0,
                        },
                    ],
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
            ],
        }
    }

    #[test]
    fn drag_respects_parallel_float_cap() {
        let res = compute_drag(&DragRequest {
            project: diamond_project(),
        });
        assert!(res.ok);
        assert_eq!(res.base_makespan_wd, 17);
        let a2 = res.rows.iter().find(|r| r.id == "A2").expect("A2");
        assert!(a2.critical);
        assert_eq!(a2.drag_wd, 4);
        assert!((a2.drag_cost - 2000.0).abs() < 1e-6);
        let a3 = res.rows.iter().find(|r| r.id == "A3").expect("A3");
        assert!(!a3.critical);
        assert_eq!(a3.drag_wd, 0);
        let a1 = res.rows.iter().find(|r| r.id == "A1").expect("A1");
        assert_eq!(a1.drag_wd, 4);
    }
}
