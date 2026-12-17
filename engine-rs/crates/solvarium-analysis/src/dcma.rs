//! DCMA 14-point schedule health assessment (DCMA-EA PAM 200.1) matching
//! `app/src/analysis/quality/dcma14.js` and `app/src/analysis/quality/schedule.js`.

use std::collections::{BTreeMap, HashMap, HashSet};

use serde::{Deserialize, Serialize};

use crate::cpm_fast::{FastCpmKernel, signed_wd, wd_between};
use crate::model::{ActivityStatus, AnalysisProject, LinkKind};

/// DCMA-EA PAM 200.1 default thresholds.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DcmaThresholds {
    #[serde(default = "d_5")]
    pub logic_pct: f64,
    #[serde(default = "d_5")]
    pub lags_pct: f64,
    #[serde(default = "d_90")]
    pub fs_pct: f64,
    #[serde(default = "d_5")]
    pub hard_pct: f64,
    #[serde(default = "d_44")]
    pub float_wd: i32,
    #[serde(default = "d_5")]
    pub float_pct: f64,
    #[serde(default = "d_44")]
    pub dur_wd: i32,
    #[serde(default = "d_5")]
    pub dur_pct: f64,
    #[serde(default = "d_5")]
    pub missed_pct: f64,
    #[serde(default = "d_095")]
    pub cpli: f64,
    #[serde(default = "d_095")]
    pub bei: f64,
    #[serde(default = "d_1")]
    pub warn_pt: f64,
    #[serde(default = "d_lag_5")]
    pub lag_wd: i32,
}

const fn d_5() -> f64 {
    5.0
}
const fn d_90() -> f64 {
    90.0
}
const fn d_44() -> i32 {
    44
}
const fn d_095() -> f64 {
    0.95
}
const fn d_1() -> f64 {
    1.0
}
const fn d_lag_5() -> i32 {
    5
}

impl Default for DcmaThresholds {
    fn default() -> Self {
        Self {
            logic_pct: 5.0,
            lags_pct: 5.0,
            fs_pct: 90.0,
            hard_pct: 5.0,
            float_wd: 44,
            float_pct: 5.0,
            dur_wd: 44,
            dur_pct: 5.0,
            missed_pct: 5.0,
            cpli: 0.95,
            bei: 0.95,
            warn_pt: 1.0,
            lag_wd: 5,
        }
    }
}

/// Result status of a single DCMA check.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum CheckStatus {
    #[serde(rename = "pass")]
    Pass,
    #[serde(rename = "warn")]
    Warn,
    #[serde(rename = "fail")]
    Fail,
    #[serde(rename = "n/c")]
    Nc,
    #[serde(rename = "info")]
    Info,
}

/// Critical path test (#12) output.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CriticalPathTestResult {
    pub id: Option<String>,
    pub delay: i32,
    pub finish_shift: i32,
    pub act_shift: i32,
    pub pass: bool,
}

/// One row of the DCMA 14-point report.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DcmaRow {
    pub no: u8,
    pub key: String,
    pub name: String,
    pub num: Option<i64>,
    pub den: Option<i64>,
    pub value: Option<f64>,
    pub result: CheckStatus,
    pub ids: Vec<String>,
}

/// Summary status counts across the 14 checks.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct DcmaCounts {
    pub pass: usize,
    pub warn: usize,
    pub fail: usize,
    #[serde(rename = "n/c")]
    pub nc: usize,
    pub info: usize,
}

/// Excessive lags summary (`lag > lag_wd`).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LongLagsResult {
    pub wd: i32,
    pub n: usize,
    pub ids: Vec<String>,
}

/// Full DCMA 14-point assessment result.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DcmaResult {
    pub ok: bool,
    pub population: usize,
    pub link_population: usize,
    pub makespan: Option<i32>,
    pub rows: Vec<DcmaRow>,
    pub counts: DcmaCounts,
    pub cpt: Option<CriticalPathTestResult>,
    pub long_lags: LongLagsResult,
    pub constraint_counts: BTreeMap<String, usize>,
}

#[inline]
fn pct(n: usize, d: usize) -> f64 {
    if d == 0 {
        0.0
    } else {
        (100.0 * n as f64) / d as f64
    }
}

#[inline]
fn band_low(v: f64, lim: f64, w: f64) -> CheckStatus {
    if v <= lim {
        CheckStatus::Pass
    } else if lim > 0.0 && v <= lim + w {
        CheckStatus::Warn
    } else {
        CheckStatus::Fail
    }
}

#[inline]
fn band_high(v: f64, lim: f64, w: f64) -> CheckStatus {
    if v >= lim {
        CheckStatus::Pass
    } else if v >= lim - w {
        CheckStatus::Warn
    } else {
        CheckStatus::Fail
    }
}

fn unique_targets(
    links: &[(usize, usize, LinkKind, i32)],
    project: &AnalysisProject,
) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for &(_, to, _, _) in links {
        if seen.insert(to) {
            out.push(project.activities[to].id.clone());
        }
    }
    out
}

/// Run the full DCMA 14-point schedule health assessment.
#[must_use]
pub fn run_dcma14(project: &AnalysisProject, thresholds: Option<&DcmaThresholds>) -> DcmaResult {
    let t = thresholds.cloned().unwrap_or_default();
    let n = project.activities.len();
    let dd = project.data_date;

    let mut id_to_idx: HashMap<&str, usize> = HashMap::with_capacity(n);
    for (i, a) in project.activities.iter().enumerate() {
        id_to_idx.insert(a.id.as_str(), i);
    }

    // Solve CPM (if acyclic)
    let mut kernel_opt = FastCpmKernel::build(project, None).ok();
    if let Some(ref mut k) = kernel_opt {
        k.solve_base();
    }
    let has_cpm = kernel_opt.is_some();

    // Collect valid links and predecessor/successor counts
    let mut n_pred = vec![0usize; n];
    let mut n_succ = vec![0usize; n];
    let mut all_links: Vec<(usize, usize, LinkKind, i32)> = Vec::new();
    for (to_idx, a) in project.activities.iter().enumerate() {
        for p in &a.preds {
            if let Some(&from_idx) = id_to_idx.get(p.id.as_str()) {
                all_links.push((from_idx, to_idx, p.kind, p.lag));
                n_pred[to_idx] += 1;
                n_succ[from_idx] += 1;
            }
        }
    }

    // Open start (lowest id among n_pred == 0) and sink (latest ef, tie highest id among n_succ == 0)
    let start_idx: Option<usize> = (0..n)
        .filter(|&i| n_pred[i] == 0)
        .min_by(|&a, &b| project.activities[a].id.cmp(&project.activities[b].id));

    let sink_idx: Option<usize> = (0..n).filter(|&i| n_succ[i] == 0).fold(None, |best, i| {
        let ef_i = kernel_opt.as_ref().map_or(0, |k| k.ef[i]);
        match best {
            None => Some(i),
            Some(b) => {
                let ef_b = kernel_opt.as_ref().map_or(0, |k| k.ef[b]);
                if ef_i > ef_b
                    || (ef_i == ef_b && project.activities[i].id > project.activities[b].id)
                {
                    Some(i)
                } else {
                    Some(b)
                }
            }
        }
    });

    // Compute per-activity tf_wd on own calendar
    let mut tf_wd: Vec<Option<i32>> = vec![None; n];
    if let Some(ref k) = kernel_opt {
        for (i, slot) in tf_wd.iter_mut().enumerate().take(n) {
            let cal = &k.cals[k.cal_of[i]];
            *slot = Some(signed_wd(cal, k.es[i], k.ls[i]));
        }
    }

    // DCMA population: incomplete normal + milestones (LOE/WBS excluded)
    let pop: Vec<usize> = (0..n)
        .filter(|&i| {
            let a = &project.activities[i];
            !a.is_complete() && !a.is_loe()
        })
        .collect();
    let p_len = pop.len();

    // Link population: successor incomplete
    let lp: Vec<(usize, usize, LinkKind, i32)> = all_links
        .iter()
        .copied()
        .filter(|&(_, to, _, _)| !project.activities[to].is_complete())
        .collect();
    let l_len = lp.len();

    let mut rows: Vec<DcmaRow> = Vec::with_capacity(14);
    let w = t.warn_pt;

    let push_act =
        |rows: &mut Vec<DcmaRow>, no: u8, key: &str, name: &str, ids: Vec<String>, lim: f64| {
            let num = ids.len();
            let v = pct(num, p_len);
            let result = if p_len == 0 {
                CheckStatus::Nc
            } else if lim == 0.0 {
                if num > 0 {
                    CheckStatus::Fail
                } else {
                    CheckStatus::Pass
                }
            } else {
                band_low(v, lim, w)
            };
            rows.push(DcmaRow {
                no,
                key: key.to_owned(),
                name: name.to_owned(),
                num: Some(num as i64),
                den: Some(p_len as i64),
                value: Some(v),
                result,
                ids,
            });
        };

    // #1 Logic (open ends)
    let open_end_ids: Vec<String> = pop
        .iter()
        .copied()
        .filter(|&i| {
            (n_pred[i] == 0 && Some(i) != start_idx) || (n_succ[i] == 0 && Some(i) != sink_idx)
        })
        .map(|i| project.activities[i].id.clone())
        .collect();
    push_act(
        &mut rows,
        1,
        "logic",
        "Logic · missing predecessor or successor",
        open_end_ids,
        t.logic_pct,
    );

    // #2 Leads, #3 Lags, #4 FS share
    let leads: Vec<_> = lp.iter().copied().filter(|l| l.3 < 0).collect();
    let lags: Vec<_> = lp.iter().copied().filter(|l| l.3 > 0).collect();
    let fs_count = lp.iter().filter(|l| l.2 == LinkKind::FS).count();
    let non_fs: Vec<_> = lp.iter().copied().filter(|l| l.2 != LinkKind::FS).collect();

    rows.push(DcmaRow {
        no: 2,
        key: "leads".to_owned(),
        name: "Leads".to_owned(),
        num: Some(leads.len() as i64),
        den: Some(l_len as i64),
        value: Some(pct(leads.len(), l_len)),
        result: if leads.is_empty() {
            CheckStatus::Pass
        } else {
            CheckStatus::Fail
        },
        ids: unique_targets(&leads, project),
    });

    let lags_v = pct(lags.len(), l_len);
    rows.push(DcmaRow {
        no: 3,
        key: "lags".to_owned(),
        name: "Lags".to_owned(),
        num: Some(lags.len() as i64),
        den: Some(l_len as i64),
        value: Some(lags_v),
        result: if l_len == 0 {
            CheckStatus::Nc
        } else {
            band_low(lags_v, t.lags_pct, w)
        },
        ids: unique_targets(&lags, project),
    });

    let fs_v = pct(fs_count, l_len);
    rows.push(DcmaRow {
        no: 4,
        key: "fs".to_owned(),
        name: "Relationship types · FS share".to_owned(),
        num: Some(fs_count as i64),
        den: Some(l_len as i64),
        value: Some(fs_v),
        result: if l_len == 0 {
            CheckStatus::Nc
        } else {
            band_high(fs_v, t.fs_pct, w)
        },
        ids: unique_targets(&non_fs, project),
    });

    // #5 Hard constraints
    let hard_ids: Vec<String> = pop
        .iter()
        .copied()
        .filter(|&i| project.activities[i].has_hard_constraint())
        .map(|i| project.activities[i].id.clone())
        .collect();
    push_act(
        &mut rows,
        5,
        "hard",
        "Hard constraints · primary + secondary",
        hard_ids,
        t.hard_pct,
    );

    // #6 High float
    let high_float_ids: Vec<String> = if has_cpm {
        pop.iter()
            .copied()
            .filter(|&i| tf_wd[i].is_some_and(|v| v > t.float_wd))
            .map(|i| project.activities[i].id.clone())
            .collect()
    } else {
        Vec::new()
    };
    push_act(
        &mut rows,
        6,
        "float",
        &format!("High float · TF > {} wd on own calendar", t.float_wd),
        high_float_ids,
        t.float_pct,
    );

    // #7 Negative float
    let neg_float_ids: Vec<String> = if has_cpm {
        pop.iter()
            .copied()
            .filter(|&i| tf_wd[i].is_some_and(|v| v < 0))
            .map(|i| project.activities[i].id.clone())
            .collect()
    } else {
        Vec::new()
    };
    push_act(&mut rows, 7, "neg", "Negative float", neg_float_ids, 0.0);

    // #8 High duration
    let high_dur_ids: Vec<String> = pop
        .iter()
        .copied()
        .filter(|&i| {
            let a = &project.activities[i];
            !a.is_loe() && a.dur > 0 && a.remaining_dur() > t.dur_wd
        })
        .map(|i| project.activities[i].id.clone())
        .collect();
    push_act(
        &mut rows,
        8,
        "dur",
        &format!("High duration · > {} wd on own calendar", t.dur_wd),
        high_dur_ids,
        t.dur_pct,
    );

    // #9 Invalid dates
    let invalid_ids: Vec<String> = pop
        .iter()
        .copied()
        .filter(|&i| {
            let a = &project.activities[i];
            let bad_as = a.act_start.is_some_and(|s| s > dd);
            let bad_af = a.act_finish.is_some_and(|f| f > dd);
            let bad_es = a.status == ActivityStatus::NotStart
                && kernel_opt.as_ref().is_some_and(|k| k.es[i] < dd);
            bad_as || bad_af || bad_es
        })
        .map(|i| project.activities[i].id.clone())
        .collect();
    push_act(&mut rows, 9, "invalid", "Invalid dates", invalid_ids, 0.0);

    // #10 Resources (informational)
    if !project.resources.is_empty() {
        let res_ids: Vec<String> = pop
            .iter()
            .copied()
            .filter(|&i| {
                let a = &project.activities[i];
                !a.is_loe() && a.dur > 0 && !a.has_resources()
            })
            .map(|i| project.activities[i].id.clone())
            .collect();
        let v = pct(res_ids.len(), p_len);
        rows.push(DcmaRow {
            no: 10,
            key: "res".to_owned(),
            name: "Resources · work without resources".to_owned(),
            num: Some(res_ids.len() as i64),
            den: Some(p_len as i64),
            value: Some(v),
            result: CheckStatus::Info,
            ids: res_ids,
        });
    } else {
        rows.push(DcmaRow {
            no: 10,
            key: "res".to_owned(),
            name: "Resources · work without resources".to_owned(),
            num: None,
            den: Some(p_len as i64),
            value: None,
            result: CheckStatus::Nc,
            ids: Vec::new(),
        });
    }

    // #11 Missed tasks & #14 BEI
    let due: Vec<usize> = (0..n)
        .filter(|&i| {
            let a = &project.activities[i];
            !a.is_loe() && a.bl_finish.is_some_and(|bf| bf <= dd)
        })
        .collect();

    if !due.is_empty() {
        let missed_ids: Vec<String> = due
            .iter()
            .copied()
            .filter(|&i| !project.activities[i].is_complete())
            .map(|i| project.activities[i].id.clone())
            .collect();
        let done_count = due.len() - missed_ids.len();
        let missed_v = pct(missed_ids.len(), due.len());
        rows.push(DcmaRow {
            no: 11,
            key: "missed".to_owned(),
            name: "Missed tasks".to_owned(),
            num: Some(missed_ids.len() as i64),
            den: Some(due.len() as i64),
            value: Some(missed_v),
            result: band_low(missed_v, t.missed_pct, w),
            ids: missed_ids.clone(),
        });

        let bei = done_count as f64 / due.len() as f64;
        rows.push(DcmaRow {
            no: 14,
            key: "bei".to_owned(),
            name: "BEI · baseline execution index".to_owned(),
            num: Some(done_count as i64),
            den: Some(due.len() as i64),
            value: Some(bei),
            result: band_high(bei, t.bei, w / 100.0),
            ids: missed_ids,
        });
    } else {
        rows.push(DcmaRow {
            no: 11,
            key: "missed".to_owned(),
            name: "Missed tasks".to_owned(),
            num: None,
            den: None,
            value: None,
            result: CheckStatus::Nc,
            ids: Vec::new(),
        });
        rows.push(DcmaRow {
            no: 14,
            key: "bei".to_owned(),
            name: "BEI · baseline execution index".to_owned(),
            num: None,
            den: None,
            value: None,
            result: CheckStatus::Nc,
            ids: Vec::new(),
        });
    }

    // #12 Critical path test (delay earliest not-started critical task by 10 wd and re-solve)
    let cpt = run_critical_path_test(project, kernel_opt.as_ref(), &all_links, 10);
    rows.push(match &cpt {
        Some(c) => DcmaRow {
            no: 12,
            key: "cpt".to_owned(),
            name: "Critical path test · delay inserted, CPM re-run".to_owned(),
            num: Some(i64::from(c.finish_shift)),
            den: None,
            value: Some(f64::from(c.finish_shift)),
            result: if c.pass {
                CheckStatus::Pass
            } else {
                CheckStatus::Fail
            },
            ids: match &c.id {
                Some(id) if !c.pass => vec![id.clone()],
                _ => Vec::new(),
            },
        },
        None => DcmaRow {
            no: 12,
            key: "cpt".to_owned(),
            name: "Critical path test · delay inserted, CPM re-run".to_owned(),
            num: None,
            den: None,
            value: None,
            result: CheckStatus::Nc,
            ids: Vec::new(),
        },
    });

    // #13 Strict CPLI vs latest baseline finish
    let max_bl_f = project.activities.iter().filter_map(|a| a.bl_finish).max();
    let cpli_row = if let (Some(k), Some(bl_f)) = (kernel_opt.as_ref(), max_bl_f) {
        let def_cal = &k.cals[k.default_cal_idx];
        let remain_wd = wd_between(def_cal, dd, k.makespan);
        let finish_wd = wd_between(def_cal, 0, k.makespan);
        let target_wd = wd_between(def_cal, 0, bl_f);
        if remain_wd > 0 {
            let ff = target_wd - finish_wd;
            let val = f64::from(remain_wd + ff) / f64::from(remain_wd);
            DcmaRow {
                no: 13,
                key: "cpli".to_owned(),
                name: "CPLI · vs baseline completion".to_owned(),
                num: Some(i64::from(remain_wd + ff)),
                den: Some(i64::from(remain_wd)),
                value: Some(val),
                result: band_high(val, t.cpli, w / 100.0),
                ids: Vec::new(),
            }
        } else {
            DcmaRow {
                no: 13,
                key: "cpli".to_owned(),
                name: "CPLI · vs baseline completion".to_owned(),
                num: None,
                den: None,
                value: None,
                result: CheckStatus::Nc,
                ids: Vec::new(),
            }
        }
    } else {
        DcmaRow {
            no: 13,
            key: "cpli".to_owned(),
            name: "CPLI · vs baseline completion".to_owned(),
            num: None,
            den: None,
            value: None,
            result: CheckStatus::Nc,
            ids: Vec::new(),
        }
    };
    rows.push(cpli_row);

    rows.sort_by_key(|r| r.no);

    let mut counts = DcmaCounts::default();
    for r in &rows {
        match r.result {
            CheckStatus::Pass => counts.pass += 1,
            CheckStatus::Warn => counts.warn += 1,
            CheckStatus::Fail => counts.fail += 1,
            CheckStatus::Nc => counts.nc += 1,
            CheckStatus::Info => counts.info += 1,
        }
    }

    // Long lags (> lag_wd)
    let long: Vec<_> = lp.iter().copied().filter(|l| l.3 > t.lag_wd).collect();
    let long_lags = LongLagsResult {
        wd: t.lag_wd,
        n: long.len(),
        ids: unique_targets(&long, project),
    };

    // Constraint counts over population
    let mut constraint_counts: BTreeMap<String, usize> = BTreeMap::new();
    for &i in &pop {
        let a = &project.activities[i];
        let mut seen_c = HashSet::new();
        for c in [a.cstr.as_ref(), a.cstr2.as_ref()].into_iter().flatten() {
            if seen_c.insert(c.kind.as_str()) {
                *constraint_counts.entry(c.kind.clone()).or_insert(0) += 1;
            }
        }
    }

    DcmaResult {
        ok: true,
        population: p_len,
        link_population: l_len,
        makespan: kernel_opt.as_ref().map(|k| k.makespan),
        rows,
        counts,
        cpt,
        long_lags,
        constraint_counts,
    }
}

fn run_critical_path_test(
    project: &AnalysisProject,
    kernel_opt: Option<&FastCpmKernel>,
    all_links: &[(usize, usize, LinkKind, i32)],
    delay: i32,
) -> Option<CriticalPathTestResult> {
    let k = kernel_opt?;
    let mut pool: Vec<usize> = (0..project.activities.len())
        .filter(|&i| {
            let a = &project.activities[i];
            k.crit[i] != 0 && a.dur > 0 && a.status == ActivityStatus::NotStart && !a.is_loe()
        })
        .collect();
    pool.sort_by(|&x, &y| {
        k.es[x]
            .cmp(&k.es[y])
            .then_with(|| k.tf[x].cmp(&k.tf[y]))
            .then_with(|| project.activities[x].id.cmp(&project.activities[y].id))
    });

    if pool.is_empty() {
        return Some(CriticalPathTestResult {
            id: None,
            delay,
            finish_shift: 0,
            act_shift: 0,
            pass: false,
        });
    }

    // Prefer earliest candidate whose critical successors are not all SS/SF
    let start_driven = |idx: usize| -> bool {
        let mut count = 0usize;
        let mut all_start = true;
        for &(from, to, kind, _) in all_links {
            if from == idx && k.crit[to] != 0 {
                count += 1;
                if kind != LinkKind::SS && kind != LinkKind::SF {
                    all_start = false;
                }
            }
        }
        count > 0 && all_start
    };

    let cand = pool
        .iter()
        .copied()
        .find(|&i| !start_driven(i))
        .unwrap_or(pool[0]);

    let mut re = k.clone();
    let mut d = re.base_dur.clone();
    let rem = re.base_rem.clone();
    d[cand] += delay;
    re.solve(&d, &rem);

    let cal = &k.cals[k.cal_of[cand]];
    let finish_shift = signed_wd(cal, k.makespan, re.makespan);
    let act_shift = signed_wd(cal, k.ef[cand], re.ef[cand]);

    Some(CriticalPathTestResult {
        id: Some(project.activities[cand].id.clone()),
        delay,
        finish_shift,
        act_shift,
        pass: finish_shift > 0 && finish_shift == act_shift,
    })
}
