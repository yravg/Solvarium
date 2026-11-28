//! Lower bounds on the optimal makespan. Each is a theorem about every feasible schedule, so a schedule whose makespan
//! equals the largest of them is optimal.
//!
//! Notation: head h_i = earliest start by the precedence network alone, tail q_i = longest path from the finish of i to
//! the end of the project. In every feasible schedule of makespan T, activity i runs inside [h_i, T - q_i].

use crate::sm::{Instance, topo};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Bounds {
    /// Critical path (resources ignored).
    pub cpm: i64,
    /// Energy over head/tail windows: for a resource r and thresholds a, b, the set S = {i : h_i >= a, q_i >= b} must
    /// be processed in [a, T - b], so T >= a + ceil(sum_{i in S} d_i r_i / R) + b.
    pub energy: i64,
    /// One-machine relaxation: activities pairwise unable to overlap (by precedence or because two requests exceed a
    /// capacity) form a clique that runs one at a time; the same window argument with capacity 1.
    pub clique: i64,
    pub best: i64,
}

fn heads_tails(p: &Instance) -> (Vec<i64>, Vec<i64>) {
    let order = topo(p).unwrap_or_else(|| (0..p.n).collect());
    let mut h = vec![0i64; p.n];
    for &i in &order {
        for &s in &p.succ[i] {
            h[s] = h[s].max(h[i] + p.dur[i]);
        }
    }
    let mut q = vec![0i64; p.n];
    for &i in order.iter().rev() {
        for &s in &p.succ[i] {
            q[i] = q[i].max(p.dur[s] + q[s]);
        }
    }
    (h, q)
}

/// max over thresholds (a, b) of a + ceil(sum w / cap) + b, over the items with head >= a and tail >= b.
fn window(items: &[(i64, i64, i64)], cap: i64) -> i64 {
    let mut heads: Vec<i64> = items.iter().map(|x| x.0).collect();
    let mut tails: Vec<i64> = items.iter().map(|x| x.1).collect();
    heads.sort_unstable();
    heads.dedup();
    tails.sort_unstable();
    tails.dedup();
    let mut best = 0;
    for &a in &heads {
        for &b in &tails {
            let w: i64 = items
                .iter()
                .filter(|x| x.0 >= a && x.1 >= b)
                .map(|x| x.2)
                .sum();
            if w > 0 {
                best = best.max(a + (w + cap - 1) / cap + b);
            }
        }
    }
    best
}

fn reach(p: &Instance) -> Vec<Vec<bool>> {
    let order = topo(p).unwrap_or_else(|| (0..p.n).collect());
    let mut r = vec![vec![false; p.n]; p.n];
    for &i in order.iter().rev() {
        for &s in &p.succ[i] {
            let rs = r[s].clone();
            let ri = &mut r[i];
            ri[s] = true;
            for (x, y) in ri.iter_mut().zip(rs) {
                *x |= y;
            }
        }
    }
    r
}

pub fn bounds(p: &Instance) -> Bounds {
    let (h, q) = heads_tails(p);
    let cpm = (0..p.n).map(|i| h[i] + p.dur[i] + q[i]).max().unwrap_or(0);
    let mut energy = 0;
    for r in 0..p.k {
        let items: Vec<_> = (0..p.n)
            .filter(|&i| p.dur[i] > 0 && p.req(i, r) > 0)
            .map(|i| (h[i], q[i], p.dur[i] * p.req(i, r)))
            .collect();
        if p.cap[r] > 0 {
            energy = energy.max(window(&items, p.cap[r]));
        }
    }
    let reach = reach(p);
    let real: Vec<usize> = (0..p.n).filter(|&i| p.dur[i] > 0).collect();
    let apart = |i: usize, j: usize| {
        reach[i][j] || reach[j][i] || (0..p.k).any(|r| p.req(i, r) + p.req(j, r) > p.cap[r])
    };
    let mut clique = 0;
    // greedy cliques from every start vertex, growing by longest duration first
    let mut by_dur = real.clone();
    by_dur.sort_by_key(|&i| std::cmp::Reverse(p.dur[i]));
    for &s in &real {
        let mut c = vec![s];
        for &i in &by_dur {
            if i != s && c.iter().all(|&j| apart(i, j)) {
                c.push(i);
            }
        }
        if c.len() > 1 {
            let items: Vec<_> = c.iter().map(|&i| (h[i], q[i], p.dur[i])).collect();
            clique = clique.max(window(&items, 1));
        }
    }
    let best = cpm.max(energy).max(clique);
    Bounds {
        cpm,
        energy,
        clique,
        best,
    }
}
