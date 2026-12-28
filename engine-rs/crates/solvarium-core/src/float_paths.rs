//! Ranked Multiple Float Paths (Path 1, Path 2, Path 3, ...) for CPM schedules.
//!
//! Computes Path 1 (critical / longest driving chain), Path 2 (next most critical
//! independent chain feeding into Path 1), and Path 3+ up to `max_paths`, targeting
//! either a chosen activity/milestone or the overall project finish.

use std::collections::{BTreeMap, VecDeque};

use serde::{Deserialize, Serialize};

/// Ordering metric used when selecting successive float paths.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
pub enum FloatPathOrderBy {
    /// Order paths by ascending Total Float (default Primavera P6 / Solvarium mode).
    #[default]
    TotalFloat,
    /// Order paths by ascending Free Float / link free float.
    FreeFloat,
}

/// Predecessor relationship on an activity input.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FloatPathLinkInput {
    pub id: String,
    #[serde(rename = "type", default = "default_fs")]
    pub link_type: String,
    #[serde(default)]
    pub lag: i64,
}

fn default_fs() -> String {
    "FS".to_owned()
}

/// Optional split work segment on an activity (`start` inclusive, `finish` exclusive or inclusive day).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FloatPathSegmentInput {
    pub start: i64,
    pub finish: i64,
}

/// One activity in a `FloatPathRequest`.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FloatPathActivityInput {
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub dur: i64,
    #[serde(default)]
    pub preds: Vec<FloatPathLinkInput>,
    #[serde(default)]
    pub es: Option<i64>,
    #[serde(default)]
    pub ef: Option<i64>,
    #[serde(default)]
    pub ls: Option<i64>,
    #[serde(default)]
    pub lf: Option<i64>,
    #[serde(default)]
    pub tf: Option<i64>,
    #[serde(default)]
    pub ff: Option<i64>,
    #[serde(default)]
    pub status: Option<String>,
    #[serde(default)]
    pub segments: Vec<FloatPathSegmentInput>,
}

/// Request payload for `compute_multiple_float_paths`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FloatPathRequest {
    pub activities: Vec<FloatPathActivityInput>,
    #[serde(default = "default_max_paths")]
    pub max_paths: usize,
    #[serde(default)]
    pub order_by: FloatPathOrderBy,
    #[serde(default)]
    pub target_id: Option<String>,
    #[serde(default)]
    pub data_date: i64,
}

fn default_max_paths() -> usize {
    10
}

/// One activity node along an extracted float path.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FloatPathNode {
    pub id: String,
    pub name: String,
    pub es: i64,
    pub ef: i64,
    pub ls: i64,
    pub lf: i64,
    pub tf: i64,
    pub ff: i64,
    pub driving_pred_id: Option<String>,
    pub link_type: Option<String>,
    pub lag: i64,
}

/// One ranked float path (Path 1 = critical/longest, Path 2 = next most critical, ...).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RankedFloatPath {
    pub path_no: usize,
    pub total_float: i64,
    pub free_float: i64,
    pub start: i64,
    pub finish: i64,
    pub duration: i64,
    pub critical: bool,
    pub activity_ids: Vec<String>,
    pub nodes: Vec<FloatPathNode>,
}

/// Complete Multiple Float Paths computation output.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FloatPathResult {
    pub ok: bool,
    pub project_finish: i64,
    pub target_id: Option<String>,
    pub order_by: FloatPathOrderBy,
    pub paths: Vec<RankedFloatPath>,
    pub activity_path_map: BTreeMap<String, usize>,
    pub error: Option<String>,
}

#[derive(Debug, Clone)]
struct Edge {
    from: usize,
    to: usize,
    kind: LinkKind,
    lag: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum LinkKind {
    Fs,
    Ss,
    Ff,
    Sf,
}

impl LinkKind {
    fn parse(raw: &str) -> Self {
        match raw.trim().to_ascii_uppercase().as_str() {
            "SS" => Self::Ss,
            "FF" => Self::Ff,
            "SF" => Self::Sf,
            _ => Self::Fs,
        }
    }

    fn as_str(self) -> &'static str {
        match self {
            Self::Fs => "FS",
            Self::Ss => "SS",
            Self::Ff => "FF",
            Self::Sf => "SF",
        }
    }
}

fn effective_dur(a: &FloatPathActivityInput) -> i64 {
    if a.segments.len() >= 2 {
        let min_s = a.segments.iter().map(|s| s.start).min().unwrap_or(0);
        let max_f = a.segments.iter().map(|s| s.finish).max().unwrap_or(min_s);
        let span = max_f - min_s;
        if span > 0 {
            return span.max(a.dur.max(0));
        }
    }
    a.dur.max(0)
}

fn is_complete(a: &FloatPathActivityInput) -> bool {
    matches!(
        a.status.as_deref().map(str::to_ascii_lowercase).as_deref(),
        Some("complete" | "completed" | "done" | "tk_complete")
    )
}

/// Compute ranked Multiple Float Paths (Path 1, 2, 3, ...) for a schedule network.
pub fn compute_multiple_float_paths(req: &FloatPathRequest) -> FloatPathResult {
    let n = req.activities.len();
    if n == 0 || req.max_paths == 0 {
        return FloatPathResult {
            ok: true,
            project_finish: req.data_date,
            target_id: req.target_id.clone(),
            order_by: req.order_by,
            paths: Vec::new(),
            activity_path_map: BTreeMap::new(),
            error: None,
        };
    }

    let mut id_to_idx: BTreeMap<&str, usize> = BTreeMap::new();
    for (i, a) in req.activities.iter().enumerate() {
        id_to_idx.insert(a.id.as_str(), i);
    }

    let mut edges: Vec<Edge> = Vec::new();
    let mut preds: Vec<Vec<(usize, usize)>> = vec![Vec::new(); n];
    let mut succs: Vec<Vec<(usize, usize)>> = vec![Vec::new(); n];
    let mut indeg = vec![0usize; n];

    for (to, a) in req.activities.iter().enumerate() {
        for p in &a.preds {
            if let Some(&from) = id_to_idx.get(p.id.as_str())
                && from != to
            {
                let ei = edges.len();
                edges.push(Edge {
                    from,
                    to,
                    kind: LinkKind::parse(&p.link_type),
                    lag: p.lag,
                });
                preds[to].push((from, ei));
                succs[from].push((to, ei));
                indeg[to] += 1;
            }
        }
    }

    let mut q: VecDeque<usize> = VecDeque::new();
    for (i, &d) in indeg.iter().enumerate() {
        if d == 0 {
            q.push_back(i);
        }
    }
    let mut topo = Vec::with_capacity(n);
    while let Some(u) = q.pop_front() {
        topo.push(u);
        for &(v, _) in &succs[u] {
            indeg[v] -= 1;
            if indeg[v] == 0 {
                q.push_back(v);
            }
        }
    }
    if topo.len() != n {
        return FloatPathResult {
            ok: false,
            project_finish: req.data_date,
            target_id: req.target_id.clone(),
            order_by: req.order_by,
            paths: Vec::new(),
            activity_path_map: BTreeMap::new(),
            error: Some("Cycle detected in schedule network".to_owned()),
        };
    }

    let durs: Vec<i64> = req.activities.iter().map(effective_dur).collect();
    let has_presolved = req
        .activities
        .iter()
        .all(|a| a.es.is_some() && a.ef.is_some() && a.ls.is_some() && a.lf.is_some());

    let (es, ef, ls, lf, tf) = if has_presolved {
        let es: Vec<i64> = req.activities.iter().map(|a| a.es.unwrap_or(0)).collect();
        let ef: Vec<i64> = req.activities.iter().map(|a| a.ef.unwrap_or(0)).collect();
        let ls: Vec<i64> = req.activities.iter().map(|a| a.ls.unwrap_or(0)).collect();
        let lf: Vec<i64> = req.activities.iter().map(|a| a.lf.unwrap_or(0)).collect();
        let tf: Vec<i64> = req
            .activities
            .iter()
            .enumerate()
            .map(|(i, a)| a.tf.unwrap_or(ls[i] - es[i]))
            .collect();
        (es, ef, ls, lf, tf)
    } else {
        let mut es = vec![req.data_date; n];
        let mut ef = vec![req.data_date; n];
        for &u in &topo {
            let mut s = req.data_date;
            for &(p, ei) in &preds[u] {
                let e = &edges[ei];
                let req_s = match e.kind {
                    LinkKind::Fs => ef[p] + e.lag,
                    LinkKind::Ss => es[p] + e.lag,
                    LinkKind::Ff => ef[p] + e.lag - durs[u],
                    LinkKind::Sf => es[p] + e.lag - durs[u],
                };
                if req_s > s {
                    s = req_s;
                }
            }
            es[u] = s;
            ef[u] = s + durs[u];
        }
        let proj_fin = ef.iter().copied().max().unwrap_or(req.data_date);
        let mut lf = vec![proj_fin; n];
        let mut ls = vec![proj_fin; n];
        for &u in topo.iter().rev() {
            let mut f = proj_fin;
            for &(v, ei) in &succs[u] {
                let e = &edges[ei];
                let req_f = match e.kind {
                    LinkKind::Fs => ls[v] - e.lag,
                    LinkKind::Ss => ls[v] - e.lag + durs[u],
                    LinkKind::Ff => lf[v] - e.lag,
                    LinkKind::Sf => lf[v] - e.lag + durs[u],
                };
                if req_f < f {
                    f = req_f;
                }
            }
            lf[u] = f;
            ls[u] = f - durs[u];
        }
        let tf: Vec<i64> = (0..n).map(|i| ls[i] - es[i]).collect();
        (es, ef, ls, lf, tf)
    };

    let project_finish = ef.iter().copied().max().unwrap_or(req.data_date);

    let mut link_ff = vec![0i64; edges.len()];
    let mut drv: Vec<Vec<(usize, usize)>> = vec![Vec::new(); n];
    for (ei, e) in edges.iter().enumerate() {
        let slack = match e.kind {
            LinkKind::Fs => es[e.to] - (ef[e.from] + e.lag),
            LinkKind::Ss => es[e.to] - (es[e.from] + e.lag),
            LinkKind::Ff => ef[e.to] - (ef[e.from] + e.lag),
            LinkKind::Sf => ef[e.to] - (es[e.from] + e.lag),
        };
        link_ff[ei] = slack;
        if slack <= 0 {
            drv[e.to].push((e.from, ei));
        }
    }

    let mut ff = vec![0i64; n];
    for i in 0..n {
        if let Some(explicit_ff) = req.activities[i].ff {
            ff[i] = explicit_ff;
        } else if succs[i].is_empty() {
            ff[i] = (project_finish - ef[i]).max(0);
        } else {
            let min_slack = succs[i]
                .iter()
                .map(|&(_, ei)| link_ff[ei])
                .min()
                .unwrap_or(0);
            ff[i] = min_slack.max(0);
        }
    }

    let live: Vec<bool> = req.activities.iter().map(|a| !is_complete(a)).collect();

    let mut targets: Vec<usize> = Vec::new();
    if let Some(ref tid) = req.target_id {
        if let Some(&idx) = id_to_idx.get(tid.as_str()) {
            targets.push(idx);
        } else {
            return FloatPathResult {
                ok: false,
                project_finish,
                target_id: req.target_id.clone(),
                order_by: req.order_by,
                paths: Vec::new(),
                activity_path_map: BTreeMap::new(),
                error: Some(format!("Target activity '{tid}' not found")),
            };
        }
    } else {
        for i in 0..n {
            if live[i] && ef[i] == project_finish {
                targets.push(i);
            }
        }
        if targets.is_empty() {
            for (i, &efi) in ef.iter().enumerate() {
                if efi == project_finish {
                    targets.push(i);
                }
            }
        }
    }

    if targets.is_empty() {
        return FloatPathResult {
            ok: true,
            project_finish,
            target_id: req.target_id.clone(),
            order_by: req.order_by,
            paths: Vec::new(),
            activity_path_map: BTreeMap::new(),
            error: None,
        };
    }

    let mut reachable = vec![false; n];
    let mut stack = targets.clone();
    while let Some(u) = stack.pop() {
        if reachable[u] {
            continue;
        }
        reachable[u] = true;
        for &(p, _) in &preds[u] {
            if !reachable[p] {
                stack.push(p);
            }
        }
    }

    let metric = |i: usize, ei: Option<usize>| -> i64 {
        match req.order_by {
            FloatPathOrderBy::TotalFloat => tf[i],
            FloatPathOrderBy::FreeFloat => ei.map_or(ff[i], |idx| link_ff[idx]),
        }
    };

    type ChainStep = (usize, Option<usize>);
    type RawPath = (i64, Vec<ChainStep>);

    let mut assigned = vec![false; n];
    let mut raw_paths: Vec<RawPath> = Vec::new();

    let trace_from = |seed: usize, assigned: &mut [bool]| -> Option<RawPath> {
        let mut chain: Vec<(usize, Option<usize>)> = Vec::new();
        let mut cur = seed;
        let mut best_float = metric(cur, None);
        let mut guard = 0usize;
        while guard <= n {
            guard += 1;
            if assigned[cur] {
                break;
            }
            assigned[cur] = true;
            let cur_f = match req.order_by {
                FloatPathOrderBy::TotalFloat => tf[cur],
                FloatPathOrderBy::FreeFloat => ff[cur],
            };
            if cur_f < best_float {
                best_float = cur_f;
            }
            let mut best: Option<(bool, i64, usize, usize)> = None;
            for &(p, ei) in &preds[cur] {
                if !reachable[p] || assigned[p] || !live[p] {
                    continue;
                }
                let is_drv = drv[cur].iter().any(|&(dp, _)| dp == p);
                let sc = metric(p, Some(ei));
                let better = match best {
                    None => true,
                    Some((b_drv, b_sc, b_p, _)) => {
                        (!b_drv && is_drv)
                            || (b_drv == is_drv && (sc < b_sc || (sc == b_sc && p < b_p)))
                    }
                };
                if better {
                    best = Some((is_drv, sc, p, ei));
                }
            }
            match best {
                Some((_, _, next_p, ei)) => {
                    chain.push((cur, Some(ei)));
                    cur = next_p;
                }
                None => {
                    chain.push((cur, None));
                    break;
                }
            }
        }
        if chain.is_empty() {
            None
        } else {
            chain.reverse();
            Some((best_float, chain))
        }
    };

    targets.sort_by_key(|&i| (metric(i, None), i));
    for &t in &targets {
        if raw_paths.len() >= req.max_paths {
            break;
        }
        if !assigned[t]
            && let Some(r) = trace_from(t, &mut assigned)
        {
            raw_paths.push(r);
        }
    }

    while raw_paths.len() < req.max_paths {
        let mut best: Option<(i64, usize)> = None;
        for u in 0..n {
            if !assigned[u] {
                continue;
            }
            for &(p, ei) in &preds[u] {
                if !reachable[p] || assigned[p] || !live[p] {
                    continue;
                }
                let sc = metric(p, Some(ei));
                let better = match best {
                    None => true,
                    Some((b_sc, b_p)) => sc < b_sc || (sc == b_sc && p < b_p),
                };
                if better {
                    best = Some((sc, p));
                }
            }
        }
        let Some((seed_score, seed_p)) = best else {
            break;
        };
        if let Some((path_f, chain)) = trace_from(seed_p, &mut assigned) {
            let final_f = match req.order_by {
                FloatPathOrderBy::TotalFloat => path_f,
                FloatPathOrderBy::FreeFloat => seed_score,
            };
            raw_paths.push((final_f, chain));
        } else {
            break;
        }
    }

    if raw_paths.len() < req.max_paths {
        let mut leftovers: Vec<usize> = (0..n)
            .filter(|&i| reachable[i] && !assigned[i] && live[i])
            .collect();
        leftovers.sort_by_key(|&i| (metric(i, None), i));
        for seed in leftovers {
            if raw_paths.len() >= req.max_paths {
                break;
            }
            if !assigned[seed]
                && let Some(r) = trace_from(seed, &mut assigned)
            {
                raw_paths.push(r);
            }
        }
    }

    let mut paths = Vec::with_capacity(raw_paths.len());
    let mut activity_path_map = BTreeMap::new();

    for (idx, (path_metric, chain)) in raw_paths.into_iter().enumerate() {
        let path_no = idx + 1;
        let mut nodes = Vec::with_capacity(chain.len());
        let mut activity_ids = Vec::with_capacity(chain.len());
        let mut p_start = i64::MAX;
        let mut p_finish = i64::MIN;
        let mut min_tf = i64::MAX;
        let mut min_ff = i64::MAX;

        for (i, pred_edge_opt) in chain {
            let a = &req.activities[i];
            activity_path_map.insert(a.id.clone(), path_no);
            activity_ids.push(a.id.clone());
            p_start = p_start.min(es[i]);
            p_finish = p_finish.max(ef[i]);
            min_tf = min_tf.min(tf[i]);
            min_ff = min_ff.min(ff[i]);
            let (driving_pred_id, link_type, lag) = match pred_edge_opt {
                Some(ei) => {
                    let e = &edges[ei];
                    (
                        Some(req.activities[e.from].id.clone()),
                        Some(e.kind.as_str().to_owned()),
                        e.lag,
                    )
                }
                None => (None, None, 0),
            };
            nodes.push(FloatPathNode {
                id: a.id.clone(),
                name: a.name.clone(),
                es: es[i],
                ef: ef[i],
                ls: ls[i],
                lf: lf[i],
                tf: tf[i],
                ff: ff[i],
                driving_pred_id,
                link_type,
                lag,
            });
        }

        let total_float = if min_tf == i64::MAX { 0 } else { min_tf };
        let free_float = match req.order_by {
            FloatPathOrderBy::FreeFloat => path_metric,
            FloatPathOrderBy::TotalFloat => {
                if min_ff == i64::MAX {
                    0
                } else {
                    min_ff
                }
            }
        };
        let start = if p_start == i64::MAX { 0 } else { p_start };
        let finish = if p_finish == i64::MIN { 0 } else { p_finish };
        let critical = path_no == 1 || total_float <= 0;

        paths.push(RankedFloatPath {
            path_no,
            total_float,
            free_float,
            start,
            finish,
            duration: (finish - start).max(0),
            critical,
            activity_ids,
            nodes,
        });
    }

    FloatPathResult {
        ok: true,
        project_finish,
        target_id: req.target_id.clone(),
        order_by: req.order_by,
        paths,
        activity_path_map,
        error: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn act(id: &str, dur: i64, preds: &[(&str, &str, i64)]) -> FloatPathActivityInput {
        FloatPathActivityInput {
            id: id.to_owned(),
            name: format!("Task {id}"),
            dur,
            preds: preds
                .iter()
                .map(|(p, t, l)| FloatPathLinkInput {
                    id: (*p).to_owned(),
                    link_type: (*t).to_owned(),
                    lag: *l,
                })
                .collect(),
            ..Default::default()
        }
    }

    #[test]
    fn ranks_three_parallel_branches_into_paths_1_2_3() {
        let req = FloatPathRequest {
            activities: vec![
                act("START", 2, &[]),
                act("A", 10, &[("START", "FS", 0)]),
                act("B", 7, &[("START", "FS", 0)]),
                act("C", 4, &[("START", "FS", 0)]),
                act("END", 2, &[("A", "FS", 0), ("B", "FS", 0), ("C", "FS", 0)]),
            ],
            max_paths: 5,
            order_by: FloatPathOrderBy::TotalFloat,
            target_id: None,
            data_date: 0,
        };
        let res = compute_multiple_float_paths(&req);
        assert!(res.ok);
        assert_eq!(res.project_finish, 14);
        assert_eq!(res.paths.len(), 3);
        assert_eq!(res.paths[0].path_no, 1);
        assert_eq!(res.paths[0].activity_ids, vec!["START", "A", "END"]);
        assert_eq!(res.paths[0].total_float, 0);
        assert!(res.paths[0].critical);
        assert_eq!(res.paths[1].path_no, 2);
        assert_eq!(res.paths[1].activity_ids, vec!["B"]);
        assert_eq!(res.paths[1].total_float, 3);
        assert_eq!(res.paths[2].path_no, 3);
        assert_eq!(res.paths[2].activity_ids, vec!["C"]);
        assert_eq!(res.paths[2].total_float, 6);
        assert_eq!(res.activity_path_map.get("A"), Some(&1));
        assert_eq!(res.activity_path_map.get("B"), Some(&2));
        assert_eq!(res.activity_path_map.get("C"), Some(&3));
    }

    #[test]
    fn respects_target_activity_and_max_paths() {
        let req = FloatPathRequest {
            activities: vec![
                act("S", 1, &[]),
                act("P1", 8, &[("S", "FS", 0)]),
                act("P2", 5, &[("S", "FS", 0)]),
                act("M1", 0, &[("P1", "FS", 0), ("P2", "FS", 0)]),
                act("POST", 12, &[("M1", "FS", 0)]),
            ],
            max_paths: 2,
            order_by: FloatPathOrderBy::TotalFloat,
            target_id: Some("M1".to_owned()),
            data_date: 0,
        };
        let res = compute_multiple_float_paths(&req);
        assert!(res.ok);
        assert_eq!(res.paths.len(), 2);
        assert_eq!(res.paths[0].activity_ids, vec!["S", "P1", "M1"]);
        assert_eq!(res.paths[1].activity_ids, vec!["P2"]);
        assert!(!res.activity_path_map.contains_key("POST"));
    }

    #[test]
    fn supports_ss_ff_lags_and_free_float_ordering() {
        let req = FloatPathRequest {
            activities: vec![
                act("A", 10, &[]),
                act("B", 6, &[("A", "SS", 2)]),
                act("C", 4, &[("A", "FS", 0), ("B", "FF", 1)]),
            ],
            max_paths: 4,
            order_by: FloatPathOrderBy::FreeFloat,
            target_id: None,
            data_date: 0,
        };
        let res = compute_multiple_float_paths(&req);
        assert!(res.ok);
        assert_eq!(res.project_finish, 14);
        assert_eq!(res.paths[0].activity_ids, vec!["A", "C"]);
        assert_eq!(res.paths[1].activity_ids, vec!["B"]);
        assert!(res.paths[1].free_float > 0);
    }

    #[test]
    fn detects_cycles_cleanly() {
        let req = FloatPathRequest {
            activities: vec![
                act("A", 4, &[("B", "FS", 0)]),
                act("B", 4, &[("A", "FS", 0)]),
            ],
            max_paths: 3,
            order_by: FloatPathOrderBy::TotalFloat,
            target_id: None,
            data_date: 0,
        };
        let res = compute_multiple_float_paths(&req);
        assert!(!res.ok);
        assert!(res.error.as_deref().unwrap_or("").contains("Cycle"));
    }

    #[test]
    fn honours_split_segment_span_in_float_paths() {
        let mut split_task = act("B", 4, &[("S", "FS", 0)]);
        split_task.segments = vec![
            FloatPathSegmentInput {
                start: 2,
                finish: 4,
            },
            FloatPathSegmentInput {
                start: 8,
                finish: 10,
            },
        ];
        let req = FloatPathRequest {
            activities: vec![
                act("S", 2, &[]),
                act("A", 6, &[("S", "FS", 0)]),
                split_task,
                act("END", 2, &[("A", "FS", 0), ("B", "FS", 0)]),
            ],
            max_paths: 3,
            order_by: FloatPathOrderBy::TotalFloat,
            target_id: None,
            data_date: 0,
        };
        let res = compute_multiple_float_paths(&req);
        assert!(res.ok);
        assert_eq!(res.paths[0].activity_ids, vec!["S", "B", "END"]);
        assert_eq!(res.paths[1].activity_ids, vec!["A"]);
    }
}
