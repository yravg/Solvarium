//! Schedule Logic Generator & Open-End Graph Engine (`app/src/analysis/logic/generate.ts`).
//!
//! Zero-JSON typed-array port of `openCounts` and `generateLogic` core graph algorithms:
//! - Resource chaining (FS or SS with lag)
//! - WBS group chaining (depth >= 2)
//! - Date-based predecessor sequencing (depth >= 2)
//! - Open-end closure (SS from project start, FF to project finish)
//! - Incremental cycle-prevention reachability using an O(1)-reset timestamp vector

use std::cmp::Ordering;
use std::collections::{HashMap, HashSet};

/// Bit flags packed in `flags[i]`.
pub const FLAG_LOE: u8 = 1 << 0;
pub const FLAG_COMPLETE: u8 = 1 << 1;
pub const FLAG_HAS_ANY_ORIG_PRED: u8 = 1 << 2;

/// Link type codes returned in the flat output buffer.
pub const LINK_FS: f64 = 0.0;
pub const LINK_SS: f64 = 1.0;
pub const LINK_FF: f64 = 2.0;

/// Rule codes returned in the flat output buffer.
pub const RULE_RESOURCE: f64 = 0.0;
pub const RULE_WBS: f64 = 1.0;
pub const RULE_DATE: f64 = 2.0;
pub const RULE_CLOSURE: f64 = 3.0;

#[inline]
fn is_skip(flag: u8) -> bool {
    (flag & (FLAG_LOE | FLAG_COMPLETE)) != 0
}

#[inline]
fn is_loe(flag: u8) -> bool {
    (flag & FLAG_LOE) != 0
}

/// Compute `[openStarts, openEnds, total]` matching `openCounts(project)` in `logic/generate.ts`.
pub fn logic_open_counts_typed(
    flags: &[u8],
    pred_offsets: &[u32],
    pred_from: &[u32],
) -> [u32; 3] {
    let n = flags.len();
    if pred_offsets.len() < n + 1 {
        return [0, 0, 0];
    }
    let mut has_succ = vec![false; n];
    for i in 0..n {
        if is_loe(flags[i]) {
            continue;
        }
        let s = pred_offsets[i] as usize;
        let e = (pred_offsets[i + 1] as usize).min(pred_from.len());
        for &p_u32 in &pred_from[s..e] {
            let p = p_u32 as usize;
            if p < n && !is_loe(flags[p]) {
                has_succ[p] = true;
            }
        }
    }

    let mut no_pred: u32 = 0;
    let mut no_succ: u32 = 0;
    let mut total: u32 = 0;
    for i in 0..n {
        if is_skip(flags[i]) {
            continue;
        }
        total += 1;
        let s = pred_offsets[i] as usize;
        let e = (pred_offsets[i + 1] as usize).min(pred_from.len());
        let mut has_p = false;
        for &p_u32 in &pred_from[s..e] {
            let p = p_u32 as usize;
            if p < n && !is_loe(flags[p]) {
                has_p = true;
                break;
            }
        }
        if !has_p {
            no_pred += 1;
        }
        if !has_succ[i] {
            no_succ += 1;
        }
    }

    [
        no_pred.saturating_sub(1),
        no_succ.saturating_sub(1),
        total,
    ]
}

#[inline]
fn next_rng(s: &mut u32) -> f64 {
    *s = (*s ^ (*s >> 15)).wrapping_mul(2246822519);
    (*s as f64) / 4294967296.0
}

#[inline]
fn f64_cmp_zero(diff: f64) -> Ordering {
    if diff < 0.0 {
        Ordering::Less
    } else if diff > 0.0 {
        Ordering::Greater
    } else {
        Ordering::Equal
    }
}

/// Generate candidate schedule logic links matching `generateLogic(project, { depth, dates, pass })`.
///
/// Output layout: 6 `f64` values per generated link:
/// `[from_idx, to_idx, type_code, lag, rule_code, confidence]`
#[allow(clippy::too_many_arguments)]
pub fn logic_generate_typed(
    flags: &[u8],
    id_rank: &[u32],
    starts: &[f64],
    finishes: &[f64],
    req_counts: &[u32],
    wbs_groups: &[i32],
    pred_offsets: &[u32],
    pred_from: &[u32],
    res_offsets: &[u32],
    res_acts: &[u32],
    depth: u32,
    pass: u32,
) -> Vec<f64> {
    let n = flags.len();
    if n == 0 || pred_offsets.len() < n + 1 {
        return Vec::new();
    }

    let mut acts: Vec<usize> = Vec::with_capacity(n);
    for (i, &fl) in flags.iter().enumerate() {
        if !is_skip(fl) {
            acts.push(i);
        }
    }

    let strat = pass % 3;
    let mut jitter = vec![0.0_f64; n];
    if pass >= 3 {
        let mut s = pass.wrapping_add(1).wrapping_mul(2654435761);
        for &idx in &acts {
            jitter[idx] = next_rng(&mut s);
        }
    }

    let cmp_act = |&x: &usize, &y: &usize| -> Ordering {
        let (p0, p1) = if strat == 1 {
            (finishes[x] - finishes[y], starts[x] - starts[y])
        } else if strat == 2 {
            (
                starts[x] - starts[y],
                (req_counts[y] as f64) - (req_counts[x] as f64),
            )
        } else {
            (starts[x] - starts[y], finishes[x] - finishes[y])
        };
        f64_cmp_zero(p0)
            .then_with(|| f64_cmp_zero(p1))
            .then_with(|| f64_cmp_zero(jitter[x] - jitter[y]))
            .then_with(|| id_rank[x].cmp(&id_rank[y]))
    };

    // Build adjacency list (`succ`) from existing predecessors
    let mut succ: Vec<Vec<usize>> = vec![Vec::new(); n];
    let mut preds_all: Vec<Vec<usize>> = vec![Vec::new(); n];
    for i in 0..n {
        let s = pred_offsets[i] as usize;
        let e = (pred_offsets[i + 1] as usize).min(pred_from.len());
        for &p_u32 in &pred_from[s..e] {
            let p = p_u32 as usize;
            if p < n {
                succ[p].push(i);
                preds_all[i].push(p);
            }
        }
    }

    struct GraphState {
        succ: Vec<Vec<usize>>,
        preds_all: Vec<Vec<usize>>,
        have: HashSet<u64>,
        added_to: Vec<bool>,
        visited: Vec<u32>,
        visit_gen: u32,
        stack: Vec<usize>,
        out: Vec<f64>,
    }

    impl GraphState {
        fn reaches(&mut self, from: usize, to: usize) -> bool {
            if from == to {
                return true;
            }
            self.visit_gen = self.visit_gen.wrapping_add(1);
            if self.visit_gen == 0 {
                self.visited.fill(0);
                self.visit_gen = 1;
            }
            let g = self.visit_gen;
            self.visited[from] = g;
            self.stack.clear();
            self.stack.push(from);
            while let Some(u) = self.stack.pop() {
                for &v in &self.succ[u] {
                    if v == to {
                        return true;
                    }
                    if self.visited[v] != g {
                        self.visited[v] = g;
                        self.stack.push(v);
                    }
                }
            }
            false
        }

        fn add_link(
            &mut self,
            from: usize,
            to: usize,
            link_type: f64,
            lag: f64,
            rule: f64,
            conf: f64,
        ) -> bool {
            if from == to {
                return false;
            }
            let key = ((from as u64) << 32) | (to as u64);
            if self.have.contains(&key) {
                return false;
            }
            if link_type == LINK_FS && self.reaches(from, to) {
                return false;
            }
            if self.reaches(to, from) {
                return false;
            }
            self.succ[from].push(to);
            self.preds_all[to].push(from);
            self.added_to[to] = true;
            self.have.insert(key);
            self.out.push(from as f64);
            self.out.push(to as f64);
            self.out.push(link_type);
            self.out.push(lag);
            self.out.push(rule);
            self.out.push(conf);
            true
        }
    }

    let mut gs = GraphState {
        succ,
        preds_all,
        have: HashSet::new(),
        added_to: vec![false; n],
        visited: vec![0_u32; n],
        visit_gen: 0,
        stack: Vec::with_capacity(64),
        out: Vec::new(),
    };

    // 1. Resource chains
    if res_offsets.len() >= 2 {
        let num_res = res_offsets.len() - 1;
        let use_ss = strat == 1;
        let mut buf: Vec<usize> = Vec::new();
        for r in 0..num_res {
            let s = res_offsets[r] as usize;
            let e = (res_offsets[r + 1] as usize).min(res_acts.len());
            if e <= s + 1 {
                continue;
            }
            buf.clear();
            for &a_u32 in &res_acts[s..e] {
                let a = a_u32 as usize;
                if a < n && !is_skip(flags[a]) {
                    buf.push(a);
                }
            }
            buf.sort_by(cmp_act);
            for i in 1..buf.len() {
                let p = buf[i - 1];
                let q = buf[i];
                if use_ss && finishes[p] > starts[q] {
                    let lag = (starts[q] - starts[p]).max(0.0);
                    gs.add_link(p, q, LINK_SS, lag, RULE_RESOURCE, 0.7 * 0.8);
                } else {
                    gs.add_link(p, q, LINK_FS, 0.0, RULE_RESOURCE, 0.7);
                }
            }
        }
    }

    // 2. Depth >= 2: WBS chains + date sequencing
    if depth >= 2 {
        let mut group_order: Vec<i32> = Vec::new();
        let mut groups: HashMap<i32, Vec<usize>> = HashMap::new();
        for &a in &acts {
            let g = wbs_groups[a];
            if g >= 0 {
                groups
                    .entry(g)
                    .or_insert_with(|| {
                        group_order.push(g);
                        Vec::new()
                    })
                    .push(a);
            }
        }
        for g in group_order {
            if let Some(mut list) = groups.remove(&g) {
                list.sort_by(cmp_act);
                for i in 1..list.len() {
                    let p = list[i - 1];
                    let q = list[i];
                    if finishes[p] <= starts[q] {
                        gs.add_link(p, q, LINK_FS, 0.0, RULE_WBS, 0.5);
                    }
                }
            }
        }

        let mut sorted = acts.clone();
        sorted.sort_by(cmp_act);

        // Pre-sort a copy by (finishes desc, id_rank asc) so finding `best` is a fast scan
        let mut by_finish_desc = sorted.clone();
        by_finish_desc.sort_by(|&x, &y| {
            f64_cmp_zero(finishes[y] - finishes[x]).then_with(|| id_rank[x].cmp(&id_rank[y]))
        });

        for &a in &sorted {
            let has_pred = (flags[a] & FLAG_HAS_ANY_ORIG_PRED) != 0 || gs.added_to[a];
            if has_pred {
                continue;
            }
            let sa = starts[a];
            if let Some(&best) = by_finish_desc
                .iter()
                .find(|&&p| p != a && finishes[p] <= sa)
            {
                gs.add_link(best, a, LINK_FS, 0.0, RULE_DATE, 0.4);
            }
        }
    }

    // 3. Open-end closure: SS from project start, FF to project finish
    let mut in_live = vec![false; n];
    for &a in &acts {
        in_live[a] = true;
    }

    // 3a. Open starts
    {
        let mut open_starts: Vec<usize> = Vec::new();
        for &a in &acts {
            let has_live_pred = gs.preds_all[a].iter().any(|&p| in_live[p]);
            if !has_live_pred {
                open_starts.push(a);
            }
        }
        open_starts.sort_by(cmp_act);
        if open_starts.len() > 1 {
            let first = open_starts[0];
            for &a in &open_starts[1..] {
                gs.add_link(first, a, LINK_SS, 0.0, RULE_CLOSURE, 0.6);
            }
        }
    }

    // 3b. Open finishes
    {
        let mut has_live_succ = vec![false; n];
        for &a in &acts {
            for &p in &gs.preds_all[a] {
                if p < n {
                    has_live_succ[p] = true;
                }
            }
        }
        let mut ends: Vec<usize> = Vec::new();
        for &a in &acts {
            if !has_live_succ[a] {
                ends.push(a);
            }
        }
        ends.sort_by(|&x, &y| {
            f64_cmp_zero(finishes[y] - finishes[x]).then_with(|| id_rank[y].cmp(&id_rank[x]))
        });
        if ends.len() > 1 {
            let last = ends[0];
            for &a in &ends[1..] {
                gs.add_link(a, last, LINK_FF, 0.0, RULE_CLOSURE, 0.6);
            }
        }
    }

    gs.out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn open_counts_and_generate_smoke() {
        let flags = [0_u8, 0, 0, 0];
        let id_rank = [0_u32, 1, 2, 3];
        let starts = [0.0, 5.0, 10.0, 15.0];
        let finishes = [5.0, 10.0, 15.0, 20.0];
        let req_counts = [1_u32, 1, 1, 1];
        let wbs_groups = [0_i32, 0, 1, 1];
        let pred_offsets = [0_u32, 0, 0, 0, 0];
        let pred_from: [u32; 0] = [];
        let res_offsets = [0_u32, 4];
        let res_acts = [0_u32, 1, 2, 3];

        let oc = logic_open_counts_typed(&flags, &pred_offsets, &pred_from);
        assert_eq!(oc, [3, 3, 4]);

        let links = logic_generate_typed(
            &flags,
            &id_rank,
            &starts,
            &finishes,
            &req_counts,
            &wbs_groups,
            &pred_offsets,
            &pred_from,
            &res_offsets,
            &res_acts,
            2,
            0,
        );
        // Should chain 0->1->2->3 via resource FS links
        assert_eq!(links.len(), 3 * 6);
        assert_eq!(links[0], 0.0);
        assert_eq!(links[1], 1.0);
        assert_eq!(links[2], LINK_FS);
    }
}
