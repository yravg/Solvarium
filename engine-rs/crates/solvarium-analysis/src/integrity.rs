//! F05 Logic Integrity Guards & Out-of-Sequence Progress detection.
//!
//! Ports `app/src/analysis/quality/integrity.ts` (`findLoops`, `findReverse`,
//! `findRedundant`, `findOutOfSequence`, `findOpenEnds`, `runGuards`) and
//! `app/src/analysis/forensics/oos.ts` (`outOfSequence`).

use std::collections::{HashMap, HashSet, VecDeque};

use serde::{Deserialize, Serialize};
use solvarium_core::Calendar;

use crate::cpm_fast::{advance_work, wd_at};
use crate::model::{ActivityStatus, AnalysisProject, LinkKind};

/// Input payload for Out-of-Sequence detection and Logic Integrity Guards.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IntegrityRequest {
    pub project: AnalysisProject,
    /// Optional explicit data date (`None` means undated / no data-date cutoff).
    #[serde(default)]
    pub data_date_opt: Option<i32>,
    /// Whether `data_date_opt` was explicitly supplied (distinguishes `undefined` from `0`).
    #[serde(default)]
    pub has_data_date: bool,
    /// BFS step budget for transitive FS-0 redundancy detection (default `20000`).
    #[serde(default = "default_redundant_cap")]
    pub redundant_cap: usize,
}

const fn default_redundant_cap() -> usize {
    20_000
}

/// Out-of-sequence link record matching `forensics/oos.ts`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct OosRow {
    pub from: String,
    pub to: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub lag: i32,
    pub reason: String,
    pub early: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub allowed: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub actual: Option<i32>,
}

/// Reverse-logic finding matching `integrity.ts` `findReverse`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ReverseRow {
    pub from: String,
    pub to: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub note: String,
}

/// Redundant FS-0 link finding matching `integrity.ts` `findRedundant`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RedundantRow {
    pub from: String,
    pub to: String,
    pub via: Vec<String>,
    pub note: String,
}

/// Formatted OOS finding matching `integrity.ts` `findOutOfSequence`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GuardOosRow {
    pub from: String,
    pub to: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub note: String,
}

/// Open-ends summary matching `integrity.ts` `findOpenEnds`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct OpenEndsResult {
    pub no_pred: Vec<String>,
    pub no_succ: Vec<String>,
    pub start: Option<String>,
    pub finish: Option<String>,
    pub n: usize,
}

/// Circular logic blocker matching `integrity.ts` `blockOf`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LoopBlock {
    pub reason: String,
    pub ids: Vec<String>,
    pub text: String,
}

/// Full output of `run_guards`, matching `integrity.ts` `runGuards`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GuardsResult {
    pub ok: bool,
    pub loops: Vec<Vec<String>>,
    pub reverse: Vec<ReverseRow>,
    pub redundant: Vec<RedundantRow>,
    pub oos: Vec<GuardOosRow>,
    pub open_ends: OpenEndsResult,
    pub blocked: Option<LoopBlock>,
}

/// Output of `out_of_sequence_run`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct OosResult {
    pub ok: bool,
    pub rows: Vec<OosRow>,
}

fn is_non_task(kind: Option<&str>) -> bool {
    matches!(kind, Some("LOE" | "WBS"))
}

fn build_cals(project: &AnalysisProject) -> (Vec<Calendar>, HashMap<String, usize>, usize) {
    let mut cal_map: HashMap<String, usize> = HashMap::with_capacity(project.calendars.len() + 1);
    let mut cals: Vec<Calendar> = Vec::with_capacity(project.calendars.len().max(1));
    for c in &project.calendars {
        let h = c.horizon.max(project.horizon);
        let idx = cals.len();
        cal_map.insert(c.id.clone(), idx);
        cals.push(c.build_with_horizon(h));
    }
    if cals.is_empty() {
        cal_map.insert(project.default_cal.clone(), 0);
        cals.push(Calendar::new(
            &project.default_cal,
            "Default 5d",
            [true, true, true, true, true, false, false],
            0,
            project.horizon.max(365),
        ));
    }
    let default_idx = cal_map.get(&project.default_cal).copied().unwrap_or(0);
    (cals, cal_map, default_idx)
}

/// Detect out-of-sequence relationships matching `app/src/analysis/forensics/oos.ts`.
#[must_use]
pub fn out_of_sequence(
    project: &AnalysisProject,
    data_date: Option<i32>,
) -> Vec<OosRow> {
    let (cals, cal_map, default_cal_idx) = build_cals(project);
    let by_id: HashMap<&str, usize> = project
        .activities
        .iter()
        .enumerate()
        .map(|(i, a)| (a.id.as_str(), i))
        .collect();

    let point = |raw: Option<i32>, when_undated: bool| -> (Option<i32>, bool) {
        if let Some(v) = raw {
            let at = if data_date.is_none_or(|dd| v <= dd) {
                Some(v)
            } else {
                None
            };
            (at, at.is_some())
        } else {
            (None, when_undated)
        }
    };

    let mut out = Vec::new();
    for b in &project.activities {
        if is_non_task(b.kind.as_deref()) {
            continue;
        }
        for l in &b.preds {
            let Some(&a_idx) = by_id.get(l.id.as_str()) else {
                continue;
            };
            let a = &project.activities[a_idx];
            if is_non_task(a.kind.as_deref()) {
                continue;
            }
            let (succ_at, succ_on) = match l.kind {
                LinkKind::FS | LinkKind::SS => {
                    point(b.act_start, b.status != ActivityStatus::NotStart)
                }
                LinkKind::FF | LinkKind::SF => {
                    point(b.act_finish, b.status == ActivityStatus::Complete)
                }
            };
            if !succ_on {
                continue;
            }
            let (pred_at, pred_on) = match l.kind {
                LinkKind::FS | LinkKind::FF => {
                    point(a.act_finish, a.status == ActivityStatus::Complete)
                }
                LinkKind::SS | LinkKind::SF => {
                    point(a.act_start, a.status != ActivityStatus::NotStart)
                }
            };
            if !pred_on {
                let reason = match l.kind {
                    LinkKind::FS | LinkKind::FF => "notFinished",
                    LinkKind::SS | LinkKind::SF => "notStarted",
                };
                out.push(OosRow {
                    from: a.id.clone(),
                    to: b.id.clone(),
                    kind: l.kind.as_str().to_owned(),
                    lag: l.lag,
                    reason: reason.to_owned(),
                    early: None,
                    allowed: None,
                    actual: None,
                });
                continue;
            }
            let (Some(p_at), Some(s_at)) = (pred_at, succ_at) else {
                continue;
            };
            let ci = a
                .cal
                .as_deref()
                .and_then(|k| cal_map.get(k).copied())
                .unwrap_or(default_cal_idx);
            let cal = &cals[ci];
            let allowed = advance_work(cal, p_at, l.lag);
            if s_at < allowed {
                let early = wd_at(cal, allowed) - wd_at(cal, s_at);
                out.push(OosRow {
                    from: a.id.clone(),
                    to: b.id.clone(),
                    kind: l.kind.as_str().to_owned(),
                    lag: l.lag,
                    reason: "early".to_owned(),
                    early: Some(early),
                    allowed: Some(allowed),
                    actual: Some(s_at),
                });
            }
        }
    }
    out
}

/// Wrapper returning `OosResult`.
#[must_use]
pub fn out_of_sequence_run(req: &IntegrityRequest) -> OosResult {
    let dd = if req.has_data_date {
        req.data_date_opt
    } else {
        Some(req.project.data_date)
    };
    OosResult {
        ok: true,
        rows: out_of_sequence(&req.project, dd),
    }
}

/// Find strongly connected components of size > 1 (or self-loops) via iterative Tarjan.
#[must_use]
pub fn find_loops(project: &AnalysisProject) -> Vec<Vec<String>> {
    let n = project.activities.len();
    let mut by_id: HashMap<&str, usize> = HashMap::with_capacity(n);
    for (i, a) in project.activities.iter().enumerate() {
        by_id.insert(a.id.as_str(), i);
    }

    let mut succ: Vec<Vec<usize>> = vec![Vec::new(); n];
    for (i, a) in project.activities.iter().enumerate() {
        for p in &a.preds {
            if let Some(&u) = by_id.get(p.id.as_str()) {
                succ[u].push(i);
            }
        }
    }

    let mut idx = vec![usize::MAX; n];
    let mut low = vec![0usize; n];
    let mut on = vec![false; n];
    let mut stack: Vec<usize> = Vec::new();
    let mut loops: Vec<Vec<String>> = Vec::new();
    let mut next_idx = 0usize;

    for root in 0..n {
        if idx[root] != usize::MAX {
            continue;
        }
        let mut work: Vec<(usize, usize)> = vec![(root, 0)];
        idx[root] = next_idx;
        low[root] = next_idx;
        next_idx += 1;
        stack.push(root);
        on[root] = true;

        while let Some(top) = work.last_mut() {
            let v = top.0;
            let i = top.1;
            if i < succ[v].len() {
                top.1 += 1;
                let w = succ[v][i];
                if idx[w] == usize::MAX {
                    idx[w] = next_idx;
                    low[w] = next_idx;
                    next_idx += 1;
                    stack.push(w);
                    on[w] = true;
                    work.push((w, 0));
                } else if on[w] && idx[w] < low[v] {
                    low[v] = idx[w];
                }
                continue;
            }
            work.pop();
            if let Some(&(u, _)) = work.last()
                && low[v] < low[u]
            {
                low[u] = low[v];
            }
            if low[v] == idx[v] {
                let mut comp: Vec<usize> = Vec::new();
                while let Some(w) = stack.pop() {
                    on[w] = false;
                    comp.push(w);
                    if w == v {
                        break;
                    }
                }
                if comp.len() > 1 || succ[v].contains(&v) {
                    loops.push(order_loop(&comp, &succ, project));
                }
            }
        }
    }
    loops
}

fn order_loop(comp: &[usize], succ: &[Vec<usize>], project: &AnalysisProject) -> Vec<String> {
    let in_c: HashSet<usize> = comp.iter().copied().collect();
    let mut sorted_comp = comp.to_vec();
    sorted_comp.sort_by(|&a, &b| project.activities[a].id.cmp(&project.activities[b].id));
    let start = sorted_comp[0];
    let mut path = vec![project.activities[start].id.clone()];
    let mut seen: HashSet<usize> = HashSet::new();
    seen.insert(start);
    let mut cur = start;
    loop {
        let next = succ[cur]
            .iter()
            .copied()
            .find(|t| in_c.contains(t) && !seen.contains(t));
        let Some(nx) = next else {
            break;
        };
        path.push(project.activities[nx].id.clone());
        seen.insert(nx);
        cur = nx;
    }
    path
}

/// Find reverse actual-date logic matching `integrity.ts` `findReverse`.
#[must_use]
pub fn find_reverse(project: &AnalysisProject) -> Vec<ReverseRow> {
    let by_id: HashMap<&str, usize> = project
        .activities
        .iter()
        .enumerate()
        .map(|(i, a)| (a.id.as_str(), i))
        .collect();
    let mut out = Vec::new();
    for b in &project.activities {
        for p in &b.preds {
            let Some(&a_idx) = by_id.get(p.id.as_str()) else {
                continue;
            };
            let a = &project.activities[a_idx];
            let (pa, pb, lbl_a, lbl_b) = match p.kind {
                LinkKind::FS => (a.act_finish, b.act_start, "AF", "AS"),
                LinkKind::SS => (a.act_start, b.act_start, "AS", "AS"),
                LinkKind::FF => (a.act_finish, b.act_finish, "AF", "AF"),
                LinkKind::SF => (a.act_start, b.act_finish, "AS", "AF"),
            };
            if let (Some(va), Some(vb)) = (pa, pb)
                && vb < va
            {
                let t = p.kind.as_str();
                out.push(ReverseRow {
                    from: a.id.clone(),
                    to: b.id.clone(),
                    kind: t.to_owned(),
                    note: format!("{} {lbl_a} after {} {lbl_b} · {t}", a.id, b.id),
                });
            }
        }
    }
    out
}

/// Find redundant FS-0 links via BFS with step cap, matching `integrity.ts` `findRedundant`.
#[must_use]
pub fn find_redundant(project: &AnalysisProject, cap: usize) -> Vec<RedundantRow> {
    let n = project.activities.len();
    let by_id: HashMap<&str, usize> = project
        .activities
        .iter()
        .enumerate()
        .map(|(i, a)| (a.id.as_str(), i))
        .collect();
    let mut fs0: Vec<Vec<usize>> = vec![Vec::new(); n];
    for (i, a) in project.activities.iter().enumerate() {
        for p in &a.preds {
            if p.kind == LinkKind::FS
                && p.lag == 0
                && let Some(&u) = by_id.get(p.id.as_str())
            {
                fs0[u].push(i);
            }
        }
    }

    let mut out = Vec::new();
    let mut budget = cap as isize;
    let mut parent = vec![usize::MAX; n];
    let mut touched: Vec<usize> = Vec::new();
    let mut q: VecDeque<usize> = VecDeque::new();

    for from in 0..n {
        let outs = &fs0[from];
        for &to in outs {
            for &t in &touched {
                parent[t] = usize::MAX;
            }
            touched.clear();
            q.clear();
            for &s in outs {
                if s != to && parent[s] == usize::MAX {
                    parent[s] = from;
                    touched.push(s);
                    q.push_back(s);
                }
            }
            let mut hit = false;
            while !q.is_empty() && budget > 0 {
                budget -= 1;
                let Some(v) = q.pop_front() else {
                    break;
                };
                if v == to {
                    hit = true;
                    break;
                }
                for &w in &fs0[v] {
                    if parent[w] == usize::MAX && w != from {
                        parent[w] = v;
                        touched.push(w);
                        q.push_back(w);
                    }
                }
            }
            if hit {
                let mut rev_path: Vec<usize> = vec![to];
                let mut v = to;
                while parent[v] != from && parent[v] != usize::MAX {
                    v = parent[v];
                    rev_path.push(v);
                }
                rev_path.reverse();
                let via: Vec<String> = rev_path[..rev_path.len().saturating_sub(1)]
                    .iter()
                    .map(|&idx| project.activities[idx].id.clone())
                    .collect();
                let from_id = project.activities[from].id.clone();
                let to_id = project.activities[to].id.clone();
                let note = format!("{from_id}→{to_id} via {}", via.join(" → "));
                out.push(RedundantRow {
                    from: from_id,
                    to: to_id,
                    via,
                    note,
                });
            }
        }
    }
    out
}

/// Find open ends (exempting project start and finish), matching `integrity.ts` `findOpenEnds`.
#[must_use]
pub fn find_open_ends(project: &AnalysisProject) -> OpenEndsResult {
    let mut has_succ: HashSet<&str> = HashSet::with_capacity(project.activities.len());
    for a in &project.activities {
        for p in &a.preds {
            has_succ.insert(p.id.as_str());
        }
    }
    let starts: Vec<&crate::model::AnalysisActivity> = project
        .activities
        .iter()
        .filter(|a| a.preds.is_empty())
        .collect();
    let ends: Vec<&crate::model::AnalysisActivity> = project
        .activities
        .iter()
        .filter(|a| !has_succ.contains(a.id.as_str()))
        .collect();

    let start = starts
        .iter()
        .find(|a| a.dur == 0)
        .or_else(|| starts.first())
        .map(|a| a.id.clone());
    let finish = ends
        .iter()
        .find(|a| a.dur == 0)
        .or_else(|| ends.last())
        .map(|a| a.id.clone());

    let no_pred: Vec<String> = starts
        .iter()
        .filter(|a| start.as_deref() != Some(a.id.as_str()))
        .map(|a| a.id.clone())
        .collect();
    let no_succ: Vec<String> = ends
        .iter()
        .filter(|a| finish.as_deref() != Some(a.id.as_str()))
        .map(|a| a.id.clone())
        .collect();
    let n = no_pred.len() + no_succ.len();

    OpenEndsResult {
        no_pred,
        no_succ,
        start,
        finish,
        n,
    }
}

/// Run all 5 F05 Logic Integrity Guards matching `integrity.ts` `runGuards`.
#[must_use]
pub fn run_guards(req: &IntegrityRequest) -> GuardsResult {
    let dd = if req.has_data_date {
        req.data_date_opt
    } else {
        Some(req.project.data_date)
    };
    let loops = find_loops(&req.project);
    let reverse = find_reverse(&req.project);
    let redundant = find_redundant(&req.project, req.redundant_cap);
    let oos_raw = out_of_sequence(&req.project, dd);
    let oos: Vec<GuardOosRow> = oos_raw
        .into_iter()
        .map(|r| {
            let verb = if r.kind == "FF" || r.kind == "SF" {
                "finished"
            } else {
                "began"
            };
            let note = match r.reason.as_str() {
                "notFinished" => format!("{} {verb} before {} done", r.to, r.from),
                "notStarted" => format!("{} {verb} before {} started", r.to, r.from),
                _ => {
                    let early_txt = r.early.map_or_else(String::new, |e| format!("{e} wd "));
                    format!("{} is {early_txt}early on {} from {}", r.to, r.kind, r.from)
                }
            };
            GuardOosRow {
                from: r.from,
                to: r.to,
                kind: r.kind,
                note,
            }
        })
        .collect();
    let open_ends = find_open_ends(&req.project);
    let blocked = loops.first().map(|first| {
        let mut ring = first.clone();
        if let Some(f0) = first.first() {
            ring.push(f0.clone());
        }
        LoopBlock {
            reason: "circular logic".to_owned(),
            ids: first.clone(),
            text: format!("Circular logic {}", ring.join(" → ")),
        }
    });

    GuardsResult {
        ok: true,
        loops,
        reverse,
        redundant,
        oos,
        open_ends,
        blocked,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{AnalysisActivity, AnalysisCalendar, AnalysisLink};
    use std::collections::BTreeMap;

    fn act(id: &str, dur: i32, preds: Vec<(&str, LinkKind, i32)>) -> AnalysisActivity {
        AnalysisActivity {
            id: id.to_owned(),
            name: id.to_owned(),
            wbs: String::new(),
            dur,
            remain: None,
            cal: None,
            kind: None,
            status: ActivityStatus::NotStart,
            preds: preds
                .into_iter()
                .map(|(p, k, l)| AnalysisLink {
                    id: p.to_owned(),
                    kind: k,
                    lag: l,
                })
                .collect(),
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
        }
    }

    #[test]
    fn guards_detect_redundant_loop_and_open_ends() {
        let p = AnalysisProject {
            horizon: 60,
            default_cal: "wd5".to_owned(),
            data_date: 10,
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
                act("A", 5, vec![]),
                act("B", 5, vec![("A", LinkKind::FS, 0)]),
                act("C", 5, vec![("A", LinkKind::FS, 0), ("B", LinkKind::FS, 0)]),
                act("D", 3, vec![]),
            ],
        };
        let g = run_guards(&IntegrityRequest {
            project: p,
            data_date_opt: Some(10),
            has_data_date: true,
            redundant_cap: 20_000,
        });
        assert!(g.ok);
        assert!(g.loops.is_empty());
        assert_eq!(g.redundant.len(), 1);
        assert_eq!(g.redundant[0].from, "A");
        assert_eq!(g.redundant[0].to, "C");
        assert_eq!(g.redundant[0].via, vec!["B"]);
        assert_eq!(g.open_ends.no_pred, vec!["D"]);
    }
}
