//! Dedicated Job-Shop (disjunctive RCPSP) solver using Critical-Block Tabu Search (Nowicki & Smutnicki 1996 N5 +

use std::collections::HashMap;

use solvarium_core::Mulberry32;

use crate::check::verify;
use crate::sm::Instance;
use crate::solve::{Solution, SolverOpts};

pub fn is_disjunctive(p: &Instance) -> bool {
    if p.k == 0 || p.n < 3 {
        return false;
    }
    if p.cap.iter().any(|&c| c != 1) {
        return false;
    }
    let mut per_m = vec![0usize; p.k];
    for i in 0..p.n {
        if p.dur[i] == 0 {
            if (0..p.k).any(|r| p.req(i, r) > 0) {
                return false;
            }
            continue;
        }
        let mut used = None;
        for r in 0..p.k {
            let q = p.req(i, r);
            if q > 1 {
                return false;
            }
            if q == 1 {
                if used.is_some() {
                    return false;
                }
                used = Some(r);
            }
        }
        if let Some(r) = used {
            per_m[r] += 1;
        }
    }
    per_m.iter().any(|&c| c >= 2)
}

struct JspGraph<'a> {
    p: &'a Instance,
    mach: Vec<Option<usize>>,
    rem_work: Vec<i64>,
}

struct EvalResult {
    mk: i64,
    start: Vec<i64>,
    tail: Vec<i64>,
    crit_pred: Vec<Option<usize>>,
    crit_end: usize,
}

#[derive(Clone, Copy)]
struct SwapMove {
    m: usize,
    pos: usize,
}

#[derive(Clone, Copy)]
struct Cand {
    est: i64,
    tie: u32,
    mv: SwapMove,
    key: (usize, usize),
    is_tabu: bool,
}

impl<'a> JspGraph<'a> {
    fn new(p: &'a Instance) -> Self {
        let mut mach = vec![None; p.n];
        for i in 0..p.n {
            if p.dur[i] > 0 {
                for r in 0..p.k {
                    if p.req(i, r) == 1 {
                        mach[i] = Some(r);
                        break;
                    }
                }
            }
        }
        let mut in_deg: Vec<usize> = p.pred.iter().map(Vec::len).collect();
        let mut q: Vec<usize> = (0..p.n).filter(|&i| in_deg[i] == 0).collect();
        let mut order = Vec::with_capacity(p.n);
        while let Some(u) = q.pop() {
            order.push(u);
            for &v in &p.succ[u] {
                in_deg[v] -= 1;
                if in_deg[v] == 0 {
                    q.push(v);
                }
            }
        }
        let mut rem_work = vec![0i64; p.n];
        for &u in order.iter().rev() {
            let best_s = p.succ[u].iter().map(|&v| rem_work[v]).max().unwrap_or(0);
            rem_work[u] = p.dur[u] + best_s;
        }
        JspGraph { p, mach, rem_work }
    }

    fn initial_seq(&self, rnd: &mut Mulberry32, noise: f64) -> Vec<Vec<usize>> {
        let p = self.p;
        let mut pred_left: Vec<usize> = p.pred.iter().map(Vec::len).collect();
        let mut ready: Vec<usize> = (0..p.n).filter(|&i| pred_left[i] == 0).collect();
        let mut es = vec![0i64; p.n];
        let mut mach_free = vec![0i64; p.k];
        let mut seq = vec![Vec::new(); p.k];

        while !ready.is_empty() {
            let mut min_ec = i64::MAX;
            let mut pivot_m = None;
            for &u in &ready {
                let s = match self.mach[u] {
                    Some(m) => es[u].max(mach_free[m]),
                    None => es[u],
                };
                let ec = s + p.dur[u];
                if ec < min_ec {
                    min_ec = ec;
                    pivot_m = self.mach[u];
                }
            }

            let mut best_ix = 0;
            let mut best_score = f64::NEG_INFINITY;
            for (ix, &u) in ready.iter().enumerate() {
                if self.mach[u] != pivot_m {
                    continue;
                }
                let s = match pivot_m {
                    Some(m) => es[u].max(mach_free[m]),
                    None => es[u],
                };
                if pivot_m.is_some() && s >= min_ec {
                    continue;
                }
                let jitter = if noise > 0.0 {
                    (rnd.next_f64() - 0.5) * noise * (self.rem_work[u].max(1) as f64)
                } else {
                    0.0
                };
                let sc = self.rem_work[u] as f64 + jitter - (s as f64) * 0.05;
                if sc > best_score {
                    best_score = sc;
                    best_ix = ix;
                }
            }
            let u = ready.swap_remove(best_ix);
            let s = match self.mach[u] {
                Some(m) => {
                    let t = es[u].max(mach_free[m]);
                    mach_free[m] = t + p.dur[u];
                    seq[m].push(u);
                    t
                }
                None => es[u],
            };
            let fin = s + p.dur[u];
            for &v in &p.succ[u] {
                es[v] = es[v].max(fin);
                pred_left[v] -= 1;
                if pred_left[v] == 0 {
                    ready.push(v);
                }
            }
        }
        seq
    }

    fn eval(&self, seq: &[Vec<usize>]) -> Option<EvalResult> {
        let p = self.p;
        let n = p.n;
        let mut mp = vec![None; n];
        let mut ms = vec![None; n];
        let mut in_deg: Vec<usize> = p.pred.iter().map(Vec::len).collect();
        for m_seq in seq {
            for w in m_seq.windows(2) {
                let (u, v) = (w[0], w[1]);
                ms[u] = Some(v);
                mp[v] = Some(u);
                in_deg[v] += 1;
            }
        }
        let mut stack: Vec<usize> = (0..n).filter(|&i| in_deg[i] == 0).collect();
        let mut order = Vec::with_capacity(n);
        let mut start = vec![0i64; n];
        let mut crit_pred = vec![None; n];

        while let Some(u) = stack.pop() {
            order.push(u);
            let fin = start[u] + p.dur[u];
            for &v in &p.succ[u] {
                if fin > start[v] {
                    start[v] = fin;
                    crit_pred[v] = Some(u);
                }
                in_deg[v] -= 1;
                if in_deg[v] == 0 {
                    stack.push(v);
                }
            }
            if let Some(v) = ms[u] {
                if fin > start[v] {
                    start[v] = fin;
                    crit_pred[v] = Some(u);
                }
                in_deg[v] -= 1;
                if in_deg[v] == 0 {
                    stack.push(v);
                }
            }
        }
        if order.len() != n {
            return None;
        }

        let mut mk = 0i64;
        let mut crit_end = 0usize;
        for i in 0..n {
            let f = start[i] + p.dur[i];
            if f > mk {
                mk = f;
                crit_end = i;
            }
        }

        let mut tail = vec![0i64; n];
        for &u in order.iter().rev() {
            let mut t_u = 0i64;
            for &v in &p.succ[u] {
                t_u = t_u.max(p.dur[v] + tail[v]);
            }
            if let Some(v) = ms[u] {
                t_u = t_u.max(p.dur[v] + tail[v]);
            }
            tail[u] = t_u;
        }

        Some(EvalResult {
            mk,
            start,
            tail,
            crit_pred,
            crit_end,
        })
    }

    fn critical_blocks(&self, seq: &[Vec<usize>], ev: &EvalResult) -> Vec<(usize, usize, usize)> {
        let mut path = Vec::new();
        let mut cur = Some(ev.crit_end);
        while let Some(u) = cur {
            path.push(u);
            cur = ev.crit_pred[u];
        }
        path.reverse();

        let mut mpos = vec![0usize; self.p.n];
        for m_seq in seq {
            for (ix, &u) in m_seq.iter().enumerate() {
                mpos[u] = ix;
            }
        }

        let mut blocks = Vec::new();
        let mut i = 0;
        while i < path.len() {
            let Some(m) = self.mach[path[i]] else {
                i += 1;
                continue;
            };
            let mut j = i;
            while j + 1 < path.len()
                && self.mach[path[j + 1]] == Some(m)
                && mpos[path[j + 1]] == mpos[path[j]] + 1
            {
                j += 1;
            }
            if j > i {
                blocks.push((m, mpos[path[i]], mpos[path[j]]));
            }
            i = j + 1;
        }
        blocks
    }

    fn estimate_swap(&self, seq: &[Vec<usize>], ev: &EvalResult, m: usize, pos: usize) -> i64 {
        let p = self.p;
        let u = seq[m][pos];
        let v = seq[m][pos + 1];
        let mp_u = if pos > 0 { Some(seq[m][pos - 1]) } else { None };
        let ms_v = if pos + 2 < seq[m].len() {
            Some(seq[m][pos + 2])
        } else {
            None
        };
        let jp_v = p.pred[v]
            .iter()
            .map(|&x| ev.start[x] + p.dur[x])
            .max()
            .unwrap_or(0);
        let jp_u = p.pred[u]
            .iter()
            .map(|&x| ev.start[x] + p.dur[x])
            .max()
            .unwrap_or(0);
        let js_u = p.succ[u]
            .iter()
            .map(|&x| p.dur[x] + ev.tail[x])
            .max()
            .unwrap_or(0);
        let js_v = p.succ[v]
            .iter()
            .map(|&x| p.dur[x] + ev.tail[x])
            .max()
            .unwrap_or(0);

        let r_mp = mp_u.map_or(0, |x| ev.start[x] + p.dur[x]);
        let q_ms = ms_v.map_or(0, |x| p.dur[x] + ev.tail[x]);

        let new_r_v = jp_v.max(r_mp);
        let new_r_u = jp_u.max(new_r_v + p.dur[v]);
        let new_q_u = js_u.max(q_ms);
        let new_q_v = js_v.max(p.dur[u] + new_q_u);

        (new_r_v + p.dur[v] + new_q_v).max(new_r_u + p.dur[u] + new_q_u)
    }

    fn apply_swap(seq: &mut [Vec<usize>], mv: SwapMove) {
        seq[mv.m].swap(mv.pos, mv.pos + 1);
    }
}

pub fn solve_jsp(p: &Instance, o: &SolverOpts) -> Solution {
    let g = JspGraph::new(p);
    let budget = o.schedules.max(1);
    let mut rnd = Mulberry32::new(o.seed);
    let mut evals = 0u64;

    let mut seq = g.initial_seq(&mut rnd, 0.0);
    let Some(mut cur) = g.eval(&seq) else {
        return Solution {
            makespan: i64::MAX,
            start: vec![0; p.n],
            schedules_to_best: 0,
            schedules: 0,
        };
    };
    evals += 1;

    let mut best_mk = cur.mk;
    let mut best_start = cur.start.clone();
    let mut best_seq = seq.clone();
    let mut best_at = evals;

    let base_tenure = (10 + (p.n / 20)).clamp(8, 20);
    let mut tabu: HashMap<(usize, usize), u64> = HashMap::new();
    let mut iter = 0u64;
    let mut since_best = 0u64;
    let stall_kick = (p.n as u64 * 6).clamp(300, 1500);
    let mut kicks = 0u64;

    while evals < budget && best_mk > o.target {
        iter += 1;
        since_best += 1;

        if since_best >= stall_kick {
            kicks += 1;
            since_best = 0;
            tabu.clear();
            if kicks.is_multiple_of(5) {
                let cand_seq = g.initial_seq(&mut rnd, 0.35);
                if let Some(ev) = g.eval(&cand_seq) {
                    evals += 1;
                    seq = cand_seq;
                    cur = ev;
                    if cur.mk < best_mk {
                        best_mk = cur.mk;
                        best_start = cur.start.clone();
                        best_seq = seq.clone();
                        best_at = evals;
                    }
                    continue;
                }
            } else {
                let mut kseq = best_seq.clone();
                if let Some(mut kev) = g.eval(&kseq) {
                    evals += 1;
                    let n_swaps = 3 + (rnd.next_f64() * 3.0) as usize;
                    for _ in 0..n_swaps {
                        if evals >= budget {
                            break;
                        }
                        let blks = g.critical_blocks(&kseq, &kev);
                        if blks.is_empty() {
                            break;
                        }
                        let (m, a, b) = blks[(rnd.next_f64() * blks.len() as f64) as usize];
                        let pos = if rnd.next_f64() < 0.5 { a } else { b - 1 };
                        kseq[m].swap(pos, pos + 1);
                        if let Some(nev) = g.eval(&kseq) {
                            evals += 1;
                            kev = nev;
                        } else {
                            kseq[m].swap(pos, pos + 1);
                        }
                    }
                    seq = kseq;
                    cur = kev;
                    if cur.mk < best_mk {
                        best_mk = cur.mk;
                        best_start = cur.start.clone();
                        best_seq = seq.clone();
                        best_at = evals;
                    }
                    continue;
                }
            }
        }

        let blocks = g.critical_blocks(&seq, &cur);
        if blocks.is_empty() {
            break;
        }

        let mut cands: Vec<Cand> = Vec::new();
        let nb = blocks.len();
        for (bi, &(m, a, b)) in blocks.iter().enumerate() {
            if bi > 0 || nb == 1 || b == a + 1 {
                let u = seq[m][a];
                let v = seq[m][a + 1];
                let est = g.estimate_swap(&seq, &cur, m, a);
                let is_tabu = tabu.get(&(v, u)).is_some_and(|&until| iter < until);
                cands.push(Cand {
                    est,
                    tie: rnd.next_u32(),
                    mv: SwapMove { m, pos: a },
                    key: (u, v),
                    is_tabu,
                });
            }
            if b > a + 1 && (bi + 1 < nb || nb == 1) {
                let u = seq[m][b - 1];
                let v = seq[m][b];
                let est = g.estimate_swap(&seq, &cur, m, b - 1);
                let is_tabu = tabu.get(&(v, u)).is_some_and(|&until| iter < until);
                cands.push(Cand {
                    est,
                    tie: rnd.next_u32(),
                    mv: SwapMove { m, pos: b - 1 },
                    key: (u, v),
                    is_tabu,
                });
            }
        }

        if cands.is_empty() {
            since_best = stall_kick;
            continue;
        }

        cands.sort_by_key(|c| (c.est, c.tie));

        let mut chosen: Option<(SwapMove, (usize, usize), EvalResult)> = None;
        for &c in &cands {
            if evals >= budget {
                break;
            }
            if c.is_tabu && c.est >= best_mk {
                continue;
            }
            JspGraph::apply_swap(&mut seq, c.mv);
            let res = g.eval(&seq);
            JspGraph::apply_swap(&mut seq, c.mv);
            evals += 1;
            if let Some(ev) = res
                && (!c.is_tabu || ev.mk < best_mk)
            {
                chosen = Some((c.mv, c.key, ev));
                break;
            }
        }
        if chosen.is_none() && evals < budget {
            for &c in &cands {
                if evals >= budget {
                    break;
                }
                JspGraph::apply_swap(&mut seq, c.mv);
                let res = g.eval(&seq);
                JspGraph::apply_swap(&mut seq, c.mv);
                evals += 1;
                if let Some(ev) = res {
                    chosen = Some((c.mv, c.key, ev));
                    break;
                }
            }
        }

        if let Some((mv, key, ev)) = chosen {
            JspGraph::apply_swap(&mut seq, mv);
            let tenure = base_tenure as u64 + u64::from(rnd.next_u32() % 7);
            tabu.insert(key, iter + tenure);
            cur = ev;
            if cur.mk < best_mk {
                best_mk = cur.mk;
                best_start = cur.start.clone();
                best_seq = seq.clone();
                best_at = evals;
                since_best = 0;
            }
        } else {
            since_best = stall_kick;
        }
    }

    let ok = verify(p, &best_start) == Ok(best_mk);
    Solution {
        makespan: if ok { best_mk } else { i64::MAX },
        start: best_start,
        schedules_to_best: best_at,
        schedules: evals,
    }
}
