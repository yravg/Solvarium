//! Multiple Float Paths extraction (`FEAT-2`).
//!
//! Computes up to `max_paths` ordered float paths ending at either a chosen
//! target activity or the project finish, ordered by Total Float or Free Float.

use crate::model::{FloatPath, FloatPathOrder, P6Link, P6Task, TaskStatus, TaskType};

/// Extract multiple float paths from a solved CPM result.
#[allow(clippy::too_many_arguments)]
pub fn extract_float_paths(
    tasks: &[P6Task],
    links: &[P6Link],
    ef: &[Option<i64>],
    tf: &[Option<i64>],
    ff: &[Option<i64>],
    drv: &[Vec<usize>],
    link_ff: &[Option<i64>],
    finish: Option<i64>,
    order_by: FloatPathOrder,
    max_paths: usize,
    target: Option<usize>,
) -> Vec<FloatPath> {
    let n = tasks.len();
    if n == 0 || max_paths == 0 {
        return Vec::new();
    }

    let is_live = |i: usize| {
        tasks[i].status != TaskStatus::Complete
            && tasks[i].task_type != TaskType::Loe
            && tasks[i].task_type != TaskType::Wbs
    };

    // Build reverse adjacency (predecessors of each task) with link indices.
    let mut preds: Vec<Vec<(usize, usize)>> = vec![Vec::new(); n];
    for (li, l) in links.iter().enumerate() {
        if l.from < n && l.to < n {
            preds[l.to].push((l.from, li));
        }
    }

    // Identify target end activities.
    let mut targets: Vec<usize> = Vec::new();
    if let Some(t) = target {
        if t < n && ef[t].is_some() {
            targets.push(t);
        }
    } else if let Some(fin) = finish {
        for (i, &efi) in ef.iter().enumerate().take(n) {
            if is_live(i) && efi == Some(fin) {
                targets.push(i);
            }
        }
    }
    if targets.is_empty() {
        return Vec::new();
    }

    // Find all ancestors that can reach `targets`.
    let mut reachable = vec![false; n];
    let mut stack = targets.clone();
    while let Some(u) = stack.pop() {
        if reachable[u] {
            continue;
        }
        reachable[u] = true;
        for &(p, _) in &preds[u] {
            if !reachable[p] && tasks[p].task_type != TaskType::Wbs {
                stack.push(p);
            }
        }
    }

    let metric = |i: usize, li: Option<usize>| -> i64 {
        match order_by {
            FloatPathOrder::TotalFloat => tf[i].unwrap_or(i64::MAX / 4),
            FloatPathOrder::FreeFloat => li
                .and_then(|idx| link_ff.get(idx).copied().flatten())
                .or(ff[i])
                .unwrap_or(i64::MAX / 4),
        }
    };

    let mut assigned = vec![false; n];
    let mut paths: Vec<FloatPath> = Vec::new();

    // Path 1: trace back from targets along driving / minimum-metric predecessors.
    let trace_from = |seed: usize, assigned: &mut [bool]| -> Option<(i64, Vec<usize>)> {
        let mut chain = Vec::new();
        let mut cur = seed;
        let mut path_float = metric(cur, None);
        let mut guard = 0usize;
        while guard <= n {
            guard += 1;
            if assigned[cur] {
                break;
            }
            assigned[cur] = true;
            chain.push(cur);
            if let Some(f) = match order_by {
                FloatPathOrder::TotalFloat => tf[cur],
                FloatPathOrder::FreeFloat => ff[cur],
            } {
                path_float = path_float.min(f);
            }
            // Pick best unassigned reachable predecessor (preferring driving preds first).
            let mut best: Option<(bool, i64, usize)> = None;
            for &(p, li) in &preds[cur] {
                if !reachable[p] || assigned[p] || !is_live(p) {
                    continue;
                }
                let is_drv = drv[cur].contains(&p);
                let score = metric(p, Some(li));
                let better = match best {
                    None => true,
                    Some((b_drv, b_score, b_idx)) => {
                        (!b_drv && is_drv)
                            || (b_drv == is_drv
                                && (score < b_score || (score == b_score && p < b_idx)))
                    }
                };
                if better {
                    best = Some((is_drv, score, p));
                }
            }
            if let Some((_, _, next_p)) = best {
                cur = next_p;
            } else {
                break;
            }
        }
        if chain.is_empty() {
            None
        } else {
            chain.reverse();
            Some((path_float, chain))
        }
    };

    // Sort targets by metric ascending so the primary target comes first.
    targets.sort_by_key(|&t| (metric(t, None), t));
    for &t in &targets {
        if paths.len() >= max_paths {
            break;
        }
        if !assigned[t]
            && let Some((fl, chain)) = trace_from(t, &mut assigned)
        {
            paths.push(FloatPath {
                path_no: paths.len() + 1,
                float_units: fl,
                tasks: chain,
            });
        }
    }

    // Paths 2..=max_paths: pick the unassigned reachable live activity with lowest float
    // that feeds an already-assigned activity (merge point), and trace back from it.
    while paths.len() < max_paths {
        let mut best_seed: Option<(i64, usize)> = None;
        for u in 0..n {
            if !assigned[u] {
                continue;
            }
            for &(p, li) in &preds[u] {
                if !reachable[p] || assigned[p] || !is_live(p) {
                    continue;
                }
                let score = metric(p, Some(li));
                let better = match best_seed {
                    None => true,
                    Some((bs, bi)) => score < bs || (score == bs && p < bi),
                };
                if better {
                    best_seed = Some((score, p));
                }
            }
        }
        let Some((seed_score, seed)) = best_seed else {
            break;
        };
        if let Some((fl, chain)) = trace_from(seed, &mut assigned) {
            let eff_fl = match order_by {
                FloatPathOrder::TotalFloat => fl,
                FloatPathOrder::FreeFloat => seed_score,
            };
            paths.push(FloatPath {
                path_no: paths.len() + 1,
                float_units: eff_fl,
                tasks: chain,
            });
        } else {
            break;
        }
    }

    paths
}
