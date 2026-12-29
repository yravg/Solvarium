//! Phillips–Dessouky Minimum-Cut & Iterative Dinic Max-Flow Time–Cost Crashing Engine (F20).
//!
//! Ports `app/src/analysis/timecost/crash.js` (`minCut`, `drivingNet`, `crashModel` auto-stepping)
//! using iterative Dinic max-flow (zero recursion stack overflow on large schedules) and
//! [`FastCpmKernel`] for fast in-place CPM solves.

use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};

use serde::{Deserialize, Serialize};

use crate::cpm_fast::{FastCpmKernel, advance_work, wd_between};
use crate::model::{ActivityStatus, AnalysisProject, LinkKind};

/// Input payload for standalone Phillips–Dessouky `min_cut`.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MinCutRequest {
    pub end: String,
    pub events: Vec<String>,
    pub acts: Vec<String>,
    pub dur_on: Vec<String>,
    pub in_links: BTreeMap<String, Vec<MinCutInLink>>,
    pub up: BTreeMap<String, f64>,
    pub low: BTreeMap<String, f64>,
}

/// Incoming tight link into an event (`id|S` or `id|F`).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MinCutInLink {
    pub from: String,
    #[serde(rename = "type", default)]
    pub kind: String,
}

/// Output of `min_cut`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MinCutResult {
    pub ok: bool,
    pub feasible: bool,
    pub cost: f64,
    pub shorten: Vec<String>,
    pub lengthen: Vec<String>,
}

/// Per-activity crash option segment.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrashOptionSeg {
    pub cap: i32,
    pub slope: f64,
    #[serde(default = "default_linear")]
    pub mode: String,
    #[serde(default)]
    pub total: f64,
    #[serde(default = "default_min_rem")]
    pub min_rem: i32,
}

fn default_linear() -> String {
    "LINEAR".to_owned()
}

const fn default_min_rem() -> i32 {
    1
}

/// Input payload for full automated `crash_curve` run.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrashCurveRequest {
    pub project: AnalysisProject,
    pub end_id: String,
    pub options_by: BTreeMap<String, Vec<CrashOptionSeg>>,
    #[serde(default)]
    pub rate_week: f64,
    #[serde(default)]
    pub normal_direct: Option<f64>,
    #[serde(default)]
    pub deadline_end: Option<i32>,
    #[serde(default)]
    pub exclude: Vec<String>,
    #[serde(default)]
    pub include: Vec<String>,
    #[serde(default = "default_max_len")]
    pub max_len_wd: i32,
    #[serde(default)]
    pub soften: bool,
    #[serde(default = "default_max_steps")]
    pub max_steps: usize,
}

const fn default_max_len() -> i32 {
    100
}

const fn default_max_steps() -> usize {
    60
}

/// Single step in the crash curve log.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CrashStepRow {
    pub step: usize,
    #[serde(rename = "type")]
    pub row_type: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub kind: Option<String>,
    pub acts: Vec<String>,
    pub lengthen: Vec<String>,
    pub cut: i32,
    pub cost: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub slope: Option<f64>,
    pub added: f64,
    pub gained: i32,
    pub end: i32,
    pub wd: i32,
    pub cal_days: i32,
    pub indirect: Option<f64>,
    pub direct: Option<f64>,
    pub total: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub deadline_met: Option<bool>,
}

/// Output of `crash_curve`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CrashCurveResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    pub cuts: BTreeMap<String, i32>,
    pub added: f64,
    pub stop: Option<String>,
    pub log: Vec<CrashStepRow>,
}

/// Iterative Dinic max-flow returning `(flow, source_side_mask)`.
fn dinic_maxflow(n: usize, edges: &[(usize, usize, f64)], s: usize, t: usize) -> (f64, Vec<bool>) {
    let mut g: Vec<Vec<usize>> = vec![Vec::new(); n];
    let mut to: Vec<usize> = Vec::with_capacity(edges.len() * 2);
    let mut cap: Vec<f64> = Vec::with_capacity(edges.len() * 2);

    for &(u, v, c) in edges {
        if c <= 0.0 || c.is_nan() {
            continue;
        }
        let fwd = to.len();
        g[u].push(fwd);
        to.push(v);
        cap.push(c);
        let rev = to.len();
        g[v].push(rev);
        to.push(u);
        cap.push(0.0);
    }

    let mut flow = 0.0f64;
    let mut lvl = vec![-1i32; n];
    let mut q = VecDeque::with_capacity(n);
    let mut it = vec![0usize; n];

    loop {
        lvl.fill(-1);
        lvl[s] = 0;
        q.clear();
        q.push_back(s);
        while let Some(u) = q.pop_front() {
            for &e in &g[u] {
                if cap[e] > 1e-9 && lvl[to[e]] < 0 {
                    lvl[to[e]] = lvl[u] + 1;
                    q.push_back(to[e]);
                }
            }
        }
        if lvl[t] < 0 {
            let side = lvl.iter().map(|&l| l >= 0).collect();
            return (flow, side);
        }

        it.fill(0);
        // Iterative DFS to find augmenting paths in the level graph.
        loop {
            let mut path_nodes: Vec<usize> = vec![s];
            let mut path_edges: Vec<usize> = Vec::new();
            let mut found = false;
            while let Some(&u) = path_nodes.last() {
                if u == t {
                    found = true;
                    break;
                }
                let mut pushed = false;
                while it[u] < g[u].len() {
                    let e = g[u][it[u]];
                    let v = to[e];
                    if cap[e] > 1e-9 && lvl[v] == lvl[u] + 1 {
                        path_edges.push(e);
                        path_nodes.push(v);
                        pushed = true;
                        break;
                    }
                    it[u] += 1;
                }
                if !pushed {
                    path_nodes.pop();
                    if path_edges.pop().is_some()
                        && let Some(&prev_u) = path_nodes.last()
                    {
                        it[prev_u] += 1;
                    }
                }
            }
            if !found {
                break;
            }
            let mut bottleneck = f64::INFINITY;
            for &e in &path_edges {
                if cap[e] < bottleneck {
                    bottleneck = cap[e];
                }
            }
            if bottleneck.is_infinite() {
                return (f64::INFINITY, Vec::new());
            }
            for &e in &path_edges {
                cap[e] -= bottleneck;
                cap[e ^ 1] += bottleneck;
            }
            flow += bottleneck;
        }
    }
}

/// Run Phillips–Dessouky minimum-cost cut on an explicit driving event network.
#[must_use]
pub fn min_cut(req: &MinCutRequest) -> MinCutResult {
    let mut idx_map: HashMap<String, usize> = HashMap::new();
    let mut get_id = |k: &str| -> usize {
        if let Some(&id) = idx_map.get(k) {
            id
        } else {
            let id = idx_map.len();
            idx_map.insert(k.to_owned(), id);
            id
        }
    };

    let s_node = get_id("_s");
    let t_node = get_id("_t");
    let events: HashSet<&str> = req.events.iter().map(String::as_str).collect();
    let dur_on: HashSet<&str> = req.dur_on.iter().map(String::as_str).collect();

    let mut edges: Vec<(usize, usize, f64)> = Vec::new();
    let mut has_in: HashSet<String> = HashSet::new();

    for (k, ls) in &req.in_links {
        if !events.contains(k.as_str()) {
            continue;
        }
        for l in ls {
            if events.contains(l.from.as_str()) {
                let u = get_id(&l.from);
                let v = get_id(k);
                edges.push((u, v, f64::INFINITY));
                has_in.insert(k.clone());
            }
        }
    }

    let mut arcs: Vec<(&str, f64)> = Vec::new();
    for a in &req.acts {
        let s_key = format!("{a}|S");
        let f_key = format!("{a}|F");
        let s_id = get_id(&s_key);
        let f_id = get_id(&f_key);
        if dur_on.contains(a.as_str()) {
            let u = req.up.get(a).copied().unwrap_or(f64::INFINITY);
            let l = req.low.get(a).copied().unwrap_or(0.0);
            arcs.push((a.as_str(), l));
            let cap_sf = if u.is_infinite() {
                f64::INFINITY
            } else {
                u - l
            };
            edges.push((s_id, f_id, cap_sf));
            edges.push((s_id, t_node, l));
            edges.push((s_node, f_id, l));
            has_in.insert(f_key);
        } else {
            edges.push((s_id, f_id, f64::INFINITY));
            edges.push((f_id, s_id, f64::INFINITY));
            if has_in.contains(&s_key) || has_in.contains(&f_key) {
                has_in.insert(s_key);
                has_in.insert(f_key);
            }
        }
    }

    for a in &req.acts {
        let s_key = format!("{a}|S");
        if !has_in.contains(&s_key) {
            let s_id = get_id(&s_key);
            edges.push((s_node, s_id, f64::INFINITY));
        }
    }
    let end_f = get_id(&format!("{}|F", req.end));
    edges.push((end_f, t_node, f64::INFINITY));

    let (flow, side) = dinic_maxflow(idx_map.len(), &edges, s_node, t_node);
    if flow.is_infinite() || side.is_empty() {
        return MinCutResult {
            ok: true,
            feasible: false,
            cost: 0.0,
            shorten: Vec::new(),
            lengthen: Vec::new(),
        };
    }

    let in_s = |k: &str| -> bool { idx_map.get(k).is_some_and(|&i| side[i]) };
    let low_sum: f64 = arcs.iter().map(|&(_, l)| l).sum();
    let mut shorten = Vec::new();
    let mut lengthen = Vec::new();
    for &(a, _) in &arcs {
        let s_in = in_s(&format!("{a}|S"));
        let f_in = in_s(&format!("{a}|F"));
        if s_in && !f_in {
            shorten.push(a.to_owned());
        } else if f_in && !s_in {
            lengthen.push(a.to_owned());
        }
    }

    MinCutResult {
        ok: true,
        feasible: true,
        cost: flow - low_sum,
        shorten,
        lengthen,
    }
}

fn seg_cost(opts: &[CrashOptionSeg], mut k: i32) -> Option<f64> {
    for o in opts {
        if k < o.cap {
            return Some(if o.mode == "STEP" {
                if k == 0 { o.total } else { 0.0 }
            } else {
                o.slope
            });
        }
        k -= o.cap;
    }
    None
}

fn is_pinned_cstr(kind: &str) -> bool {
    matches!(kind, "SO" | "FO" | "MSO" | "MFO" | "ALAP")
}

fn is_hard_cstr(kind: &str) -> bool {
    matches!(kind, "SO" | "FO" | "MSO" | "MFO" | "SNLT" | "FNLT")
}

fn has_mfo_like(a: &crate::model::AnalysisActivity) -> bool {
    [a.cstr.as_ref(), a.cstr2.as_ref()]
        .into_iter()
        .flatten()
        .any(|c| matches!(c.kind.as_str(), "MFO" | "FO" | "FNET"))
}

/// Run the full automated Phillips–Dessouky time–cost crash curve in Rust.
#[must_use]
pub fn crash_curve(req: &CrashCurveRequest) -> CrashCurveResult {
    let mut project = req.project.clone();
    let n = project.activities.len();
    let by_id: HashMap<String, usize> = project
        .activities
        .iter()
        .enumerate()
        .map(|(i, a)| (a.id.clone(), i))
        .collect();

    let Some(&end_idx) = by_id.get(&req.end_id) else {
        return CrashCurveResult {
            ok: false,
            error: Some("endId not found in project".to_owned()),
            cuts: BTreeMap::new(),
            added: 0.0,
            stop: Some("endId not found".to_owned()),
            log: Vec::new(),
        };
    };

    let excluded: HashSet<&str> = req.exclude.iter().map(String::as_str).collect();
    let included: HashSet<&str> = req.include.iter().map(String::as_str).collect();

    // Optionally soften hard constraints on the driving path before stepping.
    if req.soften {
        for a in &mut project.activities {
            if included.contains(a.id.as_str()) {
                continue;
            }
            if a.cstr.as_ref().is_some_and(|c| is_hard_cstr(&c.kind)) {
                a.cstr = None;
            }
            if a.cstr2.as_ref().is_some_and(|c| is_hard_cstr(&c.kind)) {
                a.cstr2 = None;
            }
        }
    }

    let mut kernel = match FastCpmKernel::build(&project, None) {
        Ok(k) => k,
        Err(e) => {
            return CrashCurveResult {
                ok: false,
                error: Some(e),
                cuts: BTreeMap::new(),
                added: 0.0,
                stop: Some("CPM failed".to_owned()),
                log: Vec::new(),
            };
        }
    };

    let mut dur_vec = kernel.base_dur.clone();
    let mut rem_vec = kernel.base_rem.clone();
    let orig_rem: Vec<i32> = project
        .activities
        .iter()
        .map(|a| {
            if a.status == ActivityStatus::Active {
                a.remain.unwrap_or(a.dur)
            } else {
                a.dur
            }
        })
        .collect();

    let dd = project.data_date;
    let rate_day = if req.rate_week > 0.0 {
        req.rate_week / 7.0
    } else {
        0.0
    };

    let measure = |k: &mut FastCpmKernel, d: &[i32], r: &[i32]| -> (i32, i32, i32) {
        k.solve(d, r);
        let end = k.ef[end_idx];
        let wd = wd_between(&k.cals[k.default_cal_idx], dd, end);
        let cal_days = end - dd;
        (end, wd, cal_days)
    };

    let (mut cur_end, mut cur_wd, cur_cal) = measure(&mut kernel, &dur_vec, &rem_vec);
    let mut deadline_met_seen = false;
    let mut first_deadline_met = None;
    if let Some(dl) = req.deadline_end
        && cur_end <= dl
    {
        deadline_met_seen = true;
        first_deadline_met = Some(true);
    }
    let indirect0 = if req.rate_week > 0.0 {
        Some(rate_day * f64::from(cur_cal))
    } else {
        None
    };
    let direct0 = req.normal_direct;
    let total0 = match (direct0, indirect0) {
        (Some(d), Some(ind)) => Some(d + ind),
        _ => None,
    };

    let mut log = vec![CrashStepRow {
        step: 0,
        row_type: "normal".to_owned(),
        kind: None,
        acts: Vec::new(),
        lengthen: Vec::new(),
        cut: 0,
        cost: 0.0,
        slope: None,
        added: 0.0,
        gained: 0,
        end: cur_end,
        wd: cur_wd,
        cal_days: cur_cal,
        indirect: indirect0,
        direct: direct0,
        total: total0,
        deadline_met: first_deadline_met,
    }];

    let mut cuts: BTreeMap<String, i32> = BTreeMap::new();
    let mut added = 0.0f64;
    let mut stop: Option<String> = None;

    for _step_i in 0..req.max_steps {
        // Trace driving event network backwards from end_idx|F
        let live = |i: usize| -> bool {
            let a = &project.activities[i];
            a.status != ActivityStatus::Complete && a.kind.as_deref() != Some("LOE")
        };
        if !live(end_idx) {
            stop = Some(
                "fully crashed: every driving path has an activity that cannot be crashed further"
                    .to_owned(),
            );
            break;
        }
        let start_t = |i: usize, k: &FastCpmKernel| -> i32 {
            if project.activities[i].status == ActivityStatus::Active {
                k.rs[i]
            } else {
                k.es[i]
            }
        };

        let mut in_links: BTreeMap<String, Vec<MinCutInLink>> = BTreeMap::new();
        let mut fin_driven: HashSet<usize> = HashSet::new();
        for (s_i, s_act) in project.activities.iter().enumerate() {
            if !live(s_i) {
                continue;
            }
            for l in &s_act.preds {
                let Some(&p_i) = by_id.get(&l.id) else {
                    continue;
                };
                if !live(p_i) {
                    continue;
                }
                let (pe, se) = match l.kind {
                    LinkKind::FS => ('F', 'S'),
                    LinkKind::SS => ('S', 'S'),
                    LinkKind::FF => ('F', 'F'),
                    LinkKind::SF => ('S', 'F'),
                };
                if pe == 'S' && project.activities[p_i].status == ActivityStatus::Active {
                    continue;
                }
                let p_cal = &kernel.cals[kernel.cal_of[p_i]];
                let base_t = if pe == 'S' {
                    start_t(p_i, &kernel)
                } else {
                    kernel.ef[p_i]
                };
                let t = advance_work(p_cal, base_t, l.lag);
                let target = if se == 'S' {
                    start_t(s_i, &kernel)
                } else {
                    kernel.ef[s_i]
                };
                if t < target {
                    continue;
                }
                let key = format!("{}|{se}", s_act.id);
                in_links.entry(key).or_default().push(MinCutInLink {
                    from: format!("{}|{pe}", project.activities[p_i].id),
                    kind: l.kind.as_str().to_owned(),
                });
                if se == 'F' {
                    fin_driven.insert(s_i);
                }
            }
        }

        let rem_cur = |i: usize| -> i32 {
            let cut = cuts.get(&project.activities[i].id).copied().unwrap_or(0);
            orig_rem[i] - cut
        };
        let dur_on_fn = |i: usize| -> bool {
            rem_cur(i) > 0 && !fin_driven.contains(&i) && !has_mfo_like(&project.activities[i])
        };

        let mut seen_ev: HashSet<String> = HashSet::new();
        let mut stack = vec![format!("{}|F", req.end_id)];
        while let Some(k) = stack.pop() {
            if !seen_ev.insert(k.clone()) {
                continue;
            }
            if let Some((aid, ev)) = k.rsplit_once('|')
                && let Some(&ai) = by_id.get(aid)
            {
                if ev == "F" {
                    stack.push(format!("{aid}|S"));
                } else if !dur_on_fn(ai) {
                    stack.push(format!("{aid}|F"));
                }
            }
            if let Some(ls) = in_links.get(&k) {
                for l in ls {
                    stack.push(l.from.clone());
                }
            }
        }

        let mut acts_set: Vec<String> = Vec::new();
        let mut seen_acts: HashSet<String> = HashSet::new();
        for ev in &seen_ev {
            if let Some((aid, _)) = ev.rsplit_once('|')
                && seen_acts.insert(aid.to_owned())
            {
                acts_set.push(aid.to_owned());
            }
        }
        acts_set.sort();

        let mut dur_on_list: Vec<String> = Vec::new();
        let mut up: BTreeMap<String, f64> = BTreeMap::new();
        let mut low: BTreeMap<String, f64> = BTreeMap::new();

        for aid in &acts_set {
            let Some(&ai) = by_id.get(aid) else {
                continue;
            };
            if !dur_on_fn(ai) {
                continue;
            }
            dur_on_list.push(aid.clone());
            let a = &project.activities[ai];
            let eligible = if !live(ai) {
                false
            } else if included.contains(aid.as_str()) {
                true
            } else if [a.cstr.as_ref(), a.cstr2.as_ref()]
                .into_iter()
                .flatten()
                .any(|c| is_pinned_cstr(&c.kind))
                || excluded.contains(aid.as_str())
            {
                false
            } else {
                orig_rem[ai] <= req.max_len_wd
            };
            if !eligible {
                continue;
            }
            let Some(opts) = req.options_by.get(aid) else {
                continue;
            };
            let used = cuts.get(aid).copied().unwrap_or(0);
            let min_rem = opts.iter().map(|x| x.min_rem).max().unwrap_or(1).max(1);
            if let Some(c) = seg_cost(opts, used)
                && orig_rem[ai] - used > min_rem
            {
                up.insert(aid.clone(), c);
            }
            if used >= 1
                && let Some(c) = seg_cost(opts, used - 1)
            {
                low.insert(aid.clone(), c);
            }
        }

        let mc = min_cut(&MinCutRequest {
            end: req.end_id.clone(),
            events: seen_ev.iter().cloned().collect(),
            acts: acts_set.clone(),
            dur_on: dur_on_list,
            in_links: in_links.clone(),
            up,
            low,
        });

        if !mc.feasible || (mc.shorten.is_empty() && mc.lengthen.is_empty()) {
            stop = Some(
                "fully crashed: every driving path has an activity that cannot be crashed further"
                    .to_owned(),
            );
            break;
        }

        // Apply cut to dur_vec / rem_vec
        let mut next_cuts = cuts.clone();
        for aid in &mc.shorten {
            *next_cuts.entry(aid.clone()).or_insert(0) += 1;
        }
        for aid in &mc.lengthen {
            if let Some(v) = next_cuts.get_mut(aid) {
                *v -= 1;
                if *v <= 0 {
                    next_cuts.remove(aid);
                }
            }
        }

        let mut next_dur = kernel.base_dur.clone();
        let mut next_rem = kernel.base_rem.clone();
        for (aid, &c) in &next_cuts {
            if let Some(&ai) = by_id.get(aid) {
                if project.activities[ai].status == ActivityStatus::Active {
                    next_rem[ai] = orig_rem[ai] - c;
                } else {
                    next_dur[ai] = project.activities[ai].dur - c;
                }
            }
        }

        let (new_end, new_wd, new_cal) = measure(&mut kernel, &next_dur, &next_rem);
        if new_end >= cur_end {
            // Re-solve with previous cuts so kernel stays consistent
            kernel.solve(&dur_vec, &rem_vec);
            stop = Some("cut bought no time (non-working gap on the path)".to_owned());
            break;
        }

        dur_vec = next_dur;
        rem_vec = next_rem;
        cuts = next_cuts;
        added += mc.cost;

        let path_count = acts_set
            .iter()
            .filter(|a| {
                let key = format!("{a}|S");
                !in_links
                    .get(&key)
                    .is_some_and(|ls| ls.iter().any(|l| seen_ev.contains(&l.from)))
            })
            .count();

        let kind = if !mc.lengthen.is_empty() {
            "cut"
        } else if mc.shorten.len() == 1 {
            if !acts_set.is_empty() && path_count > 1 {
                "shared"
            } else {
                "single"
            }
        } else if mc.shorten.len() == 2 {
            "pair"
        } else {
            "cut"
        };

        let ind = if req.rate_week > 0.0 {
            Some(rate_day * f64::from(new_cal))
        } else {
            None
        };
        let dir = req.normal_direct.map(|d| d + added);
        let tot = match (dir, ind) {
            (Some(d), Some(i)) => Some(d + i),
            _ => None,
        };
        let mut dl_met = None;
        if let Some(dl) = req.deadline_end
            && new_end <= dl
            && !deadline_met_seen
        {
            deadline_met_seen = true;
            dl_met = Some(true);
        }

        log.push(CrashStepRow {
            step: log.len(),
            row_type: "auto".to_owned(),
            kind: Some(kind.to_owned()),
            acts: mc.shorten,
            lengthen: mc.lengthen,
            cut: 1,
            cost: mc.cost,
            slope: Some(mc.cost),
            added,
            gained: cur_wd - new_wd,
            end: new_end,
            wd: new_wd,
            cal_days: new_cal,
            indirect: ind,
            direct: dir,
            total: tot,
            deadline_met: dl_met,
        });

        cur_end = new_end;
        cur_wd = new_wd;
    }

    if stop.is_none() {
        stop = Some(format!("step limit ({})", req.max_steps));
    }

    let _ = n;
    CrashCurveResult {
        ok: true,
        error: None,
        cuts,
        added,
        stop,
        log,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn min_cut_selects_cheapest_single_and_parallel_pair() {
        // Two parallel paths A1->A2 and A1->A3 into A4; A1 slope=100, A2=40, A3=50, A4=200
        // Cheapest cut should be pair {A2, A3} at cost 90 < A1 (100) < A4 (200)
        let mut in_links = BTreeMap::new();
        in_links.insert(
            "A2|S".to_owned(),
            vec![MinCutInLink {
                from: "A1|F".to_owned(),
                kind: "FS".to_owned(),
            }],
        );
        in_links.insert(
            "A3|S".to_owned(),
            vec![MinCutInLink {
                from: "A1|F".to_owned(),
                kind: "FS".to_owned(),
            }],
        );
        in_links.insert(
            "A4|S".to_owned(),
            vec![
                MinCutInLink {
                    from: "A2|F".to_owned(),
                    kind: "FS".to_owned(),
                },
                MinCutInLink {
                    from: "A3|F".to_owned(),
                    kind: "FS".to_owned(),
                },
            ],
        );
        let mut up = BTreeMap::new();
        up.insert("A1".to_owned(), 100.0);
        up.insert("A2".to_owned(), 40.0);
        up.insert("A3".to_owned(), 50.0);
        up.insert("A4".to_owned(), 200.0);

        let res = min_cut(&MinCutRequest {
            end: "A4".to_owned(),
            events: vec![
                "A1|S", "A1|F", "A2|S", "A2|F", "A3|S", "A3|F", "A4|S", "A4|F",
            ]
            .into_iter()
            .map(str::to_owned)
            .collect(),
            acts: vec!["A1", "A2", "A3", "A4"]
                .into_iter()
                .map(str::to_owned)
                .collect(),
            dur_on: vec!["A1", "A2", "A3", "A4"]
                .into_iter()
                .map(str::to_owned)
                .collect(),
            in_links,
            up,
            low: BTreeMap::new(),
        });
        assert!(res.feasible);
        assert!((res.cost - 90.0).abs() < 1e-6);
        let mut shorten = res.shorten;
        shorten.sort();
        assert_eq!(shorten, vec!["A2", "A3"]);
    }
}
