//! Dedicated Job-Shop (disjunctive RCPSP) solver using Balas-Vazacopoulos N6 Critical-Block Tabu Search
//! with exact block-chain longest-path estimation, top-k N6 neighborhood evaluation,
//! multi-rule Giffler-Thompson warm start, and an i-TSAB elite backtracking stack.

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
    anc_words: usize,
    job_anc: Vec<u64>,
}

struct EvalResult {
    mk: i64,
    start: Vec<i64>,
    tail: Vec<i64>,
    jp: Vec<i64>,
    js: Vec<i64>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum JspMove {
    ToFront { m: usize, from: usize, to: usize },
    ToBack { m: usize, from: usize, to: usize },
}

#[derive(Clone, Copy)]
struct Cand {
    est: i64,
    tie: u32,
    mv: JspMove,
    tabu_a: (usize, usize),
    tabu_b: (usize, usize),
    is_tabu: bool,
}

#[derive(Clone)]
struct EliteEntry {
    seq: Vec<Vec<usize>>,
    alt_moves: Vec<JspMove>,
}

struct Block {
    m: usize,
    a: usize,
    b: usize,
    is_first: bool,
    is_last: bool,
}

impl<'a> JspGraph<'a> {
    fn new(p: &'a Instance) -> Self {
        let mut mach = vec![None; p.n];
        for (i, slot) in mach.iter_mut().enumerate() {
            if p.dur[i] > 0 {
                for r in 0..p.k {
                    if p.req(i, r) == 1 {
                        *slot = Some(r);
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

        let anc_words = p.n.div_ceil(64).max(1);
        let mut job_anc = vec![0u64; p.n * anc_words];
        for &u in &order {
            for &v in &p.succ[u] {
                job_anc[v * anc_words + (u / 64)] |= 1u64 << (u % 64);
                for w in 0..anc_words {
                    let au = job_anc[u * anc_words + w];
                    job_anc[v * anc_words + w] |= au;
                }
            }
        }

        JspGraph {
            p,
            mach,
            rem_work,
            anc_words,
            job_anc,
        }
    }

    #[inline]
    fn is_job_anc(&self, anc: usize, desc: usize) -> bool {
        (self.job_anc[desc * self.anc_words + (anc / 64)] >> (anc % 64)) & 1 != 0
    }

    fn initial_seq(&self, rnd: &mut Mulberry32, rule: usize, noise: f64) -> Vec<Vec<usize>> {
        let p = self.p;
        let mut pred_left: Vec<usize> = p.pred.iter().map(Vec::len).collect();
        let mut ready: Vec<usize> = (0..p.n).filter(|&i| pred_left[i] == 0).collect();
        let mut es = vec![0i64; p.n];
        let mut mach_free = vec![0i64; p.k];
        let mut seq = vec![Vec::new(); p.k];

        while !ready.is_empty() {
            let mut min_ec = i64::MAX;
            let mut min_es = i64::MAX;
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
                if s < min_es {
                    min_es = s;
                }
            }

            let non_delay = rule == 2;
            let mut best_ix = 0;
            let mut best_score = f64::NEG_INFINITY;
            for (ix, &u) in ready.iter().enumerate() {
                if !non_delay && self.mach[u] != pivot_m {
                    continue;
                }
                let s = match self.mach[u] {
                    Some(m) => es[u].max(mach_free[m]),
                    None => es[u],
                };
                if non_delay {
                    if s > min_es {
                        continue;
                    }
                } else if pivot_m.is_some() && s >= min_ec {
                    continue;
                }

                let rw = self.rem_work[u] as f64;
                let d = p.dur[u] as f64;
                let base = match rule % 3 {
                    0 => rw - (s as f64) * 0.06,
                    1 => rw - 0.35 * d - (s as f64) * 0.12,
                    _ => rw * 1.10 - (s as f64) * 0.25,
                };
                let jitter = if noise > 0.0 {
                    (rnd.next_f64() - 0.5) * noise * (self.rem_work[u].max(1) as f64)
                } else {
                    0.0
                };
                let sc = base + jitter;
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
        let mut ms = vec![None; n];
        let mut in_deg: Vec<usize> = p.pred.iter().map(Vec::len).collect();
        for m_seq in seq {
            for w in m_seq.windows(2) {
                let (u, v) = (w[0], w[1]);
                ms[u] = Some(v);
                in_deg[v] += 1;
            }
        }
        let mut stack: Vec<usize> = (0..n).filter(|&i| in_deg[i] == 0).collect();
        let mut order = Vec::with_capacity(n);
        let mut start = vec![0i64; n];
        let mut jp = vec![0i64; n];

        while let Some(u) = stack.pop() {
            order.push(u);
            let fin = start[u] + p.dur[u];
            for &v in &p.succ[u] {
                if fin > jp[v] {
                    jp[v] = fin;
                }
                if fin > start[v] {
                    start[v] = fin;
                }
                in_deg[v] -= 1;
                if in_deg[v] == 0 {
                    stack.push(v);
                }
            }
            if let Some(v) = ms[u] {
                if fin > start[v] {
                    start[v] = fin;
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
        for (i, &s) in start.iter().enumerate() {
            let f = s + p.dur[i];
            if f > mk {
                mk = f;
            }
        }

        let mut tail = vec![0i64; n];
        let mut js = vec![0i64; n];
        for &u in order.iter().rev() {
            let mut j_u = 0i64;
            for &v in &p.succ[u] {
                j_u = j_u.max(p.dur[v] + tail[v]);
            }
            js[u] = j_u;
            let mut t_u = j_u;
            if let Some(v) = ms[u] {
                t_u = t_u.max(p.dur[v] + tail[v]);
            }
            tail[u] = t_u;
        }

        Some(EvalResult {
            mk,
            start,
            tail,
            jp,
            js,
        })
    }

    fn critical_blocks(&self, seq: &[Vec<usize>], ev: &EvalResult) -> Vec<Block> {
        let p = self.p;
        let mut blocks = Vec::new();
        for (m, m_seq) in seq.iter().enumerate() {
            let len = m_seq.len();
            let mut i = 0;
            while i < len {
                let u = m_seq[i];
                if p.dur[u] <= 0 || ev.start[u] + p.dur[u] + ev.tail[u] != ev.mk {
                    i += 1;
                    continue;
                }
                let mut j = i;
                while j + 1 < len {
                    let cur = m_seq[j];
                    let nxt = m_seq[j + 1];
                    if p.dur[nxt] > 0
                        && ev.start[cur] + p.dur[cur] == ev.start[nxt]
                        && ev.start[nxt] + p.dur[nxt] + ev.tail[nxt] == ev.mk
                    {
                        j += 1;
                    } else {
                        break;
                    }
                }
                if j > i {
                    let first_op = m_seq[i];
                    let last_op = m_seq[j];
                    let is_first = ev.start[first_op] == 0 || ev.jp[first_op] < ev.start[first_op];
                    let is_last = ev.tail[last_op] == 0 || ev.js[last_op] < ev.tail[last_op];
                    blocks.push(Block {
                        m,
                        a: i,
                        b: j,
                        is_first,
                        is_last,
                    });
                }
                i = j + 1;
            }
        }
        blocks
    }

    fn estimate_to_front(
        &self,
        seq: &[Vec<usize>],
        ev: &EvalResult,
        m: usize,
        a: usize,
        k: usize,
        buf_r: &mut Vec<i64>,
    ) -> Option<i64> {
        let p = self.p;
        let m_seq = &seq[m];
        let u = m_seq[k];
        for &w in &m_seq[a..k] {
            if self.is_job_anc(w, u) {
                return None;
            }
        }
        let seg_len = k - a + 1;
        buf_r.clear();
        buf_r.reserve(seg_len);

        let mut prev_end = if a > 0 {
            let pr = m_seq[a - 1];
            ev.start[pr] + p.dur[pr]
        } else {
            0
        };

        let r_u = prev_end.max(ev.jp[u]);
        buf_r.push(r_u);
        prev_end = r_u + p.dur[u];
        for &w in &m_seq[a..k] {
            let rw = prev_end.max(ev.jp[w]);
            buf_r.push(rw);
            prev_end = rw + p.dur[w];
        }

        let mut next_tail = if k + 1 < m_seq.len() {
            let sc = m_seq[k + 1];
            p.dur[sc] + ev.tail[sc]
        } else {
            0
        };

        let mut peak = 0i64;
        for (offset, &w) in m_seq[a..k].iter().enumerate().rev() {
            let qw = next_tail.max(ev.js[w]);
            let path_len = buf_r[1 + offset] + p.dur[w] + qw;
            if path_len > peak {
                peak = path_len;
            }
            next_tail = p.dur[w] + qw;
        }
        let qu = next_tail.max(ev.js[u]);
        let u_len = buf_r[0] + p.dur[u] + qu;
        if u_len > peak {
            peak = u_len;
        }
        Some(peak)
    }

    fn estimate_to_back(
        &self,
        seq: &[Vec<usize>],
        ev: &EvalResult,
        m: usize,
        k: usize,
        b: usize,
        buf_r: &mut Vec<i64>,
    ) -> Option<i64> {
        let p = self.p;
        let m_seq = &seq[m];
        let u = m_seq[k];
        for &w in &m_seq[(k + 1)..=b] {
            if self.is_job_anc(u, w) {
                return None;
            }
        }
        let seg_len = b - k + 1;
        buf_r.clear();
        buf_r.reserve(seg_len);

        let mut prev_end = if k > 0 {
            let pr = m_seq[k - 1];
            ev.start[pr] + p.dur[pr]
        } else {
            0
        };

        for &w in &m_seq[(k + 1)..=b] {
            let rw = prev_end.max(ev.jp[w]);
            buf_r.push(rw);
            prev_end = rw + p.dur[w];
        }
        let r_u = prev_end.max(ev.jp[u]);
        buf_r.push(r_u);

        let mut next_tail = if b + 1 < m_seq.len() {
            let sc = m_seq[b + 1];
            p.dur[sc] + ev.tail[sc]
        } else {
            0
        };

        let qu = next_tail.max(ev.js[u]);
        let mut peak = buf_r[seg_len - 1] + p.dur[u] + qu;
        next_tail = p.dur[u] + qu;

        for (offset, &w) in m_seq[(k + 1)..=b].iter().enumerate().rev() {
            let qw = next_tail.max(ev.js[w]);
            let path_len = buf_r[offset] + p.dur[w] + qw;
            if path_len > peak {
                peak = path_len;
            }
            next_tail = p.dur[w] + qw;
        }
        Some(peak)
    }

    fn apply_move(seq: &mut [Vec<usize>], mv: JspMove) {
        match mv {
            JspMove::ToFront { m, from, to } => {
                seq[m][to..=from].rotate_right(1);
            }
            JspMove::ToBack { m, from, to } => {
                seq[m][from..=to].rotate_left(1);
            }
        }
    }

    fn undo_move(seq: &mut [Vec<usize>], mv: JspMove) {
        match mv {
            JspMove::ToFront { m, from, to } => {
                seq[m][to..=from].rotate_left(1);
            }
            JspMove::ToBack { m, from, to } => {
                seq[m][from..=to].rotate_right(1);
            }
        }
    }
}

pub fn solve_jsp(p: &Instance, o: &SolverOpts) -> Solution {
    let g = JspGraph::new(p);
    let budget = o.schedules.max(1);
    let mut rnd = Mulberry32::new(o.seed);
    let mut evals = 0u64;

    let mut seq = g.initial_seq(&mut rnd, 0, 0.0);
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

    let warm_trials: &[(usize, f64)] = &[(1, 0.0), (2, 0.0), (0, 0.16), (1, 0.22), (2, 0.20)];
    if budget >= 24 && best_mk > o.target {
        for &(rule, noise) in warm_trials {
            if evals >= budget || best_mk <= o.target {
                break;
            }
            let wseq = g.initial_seq(&mut rnd, rule, noise);
            if let Some(wev) = g.eval(&wseq) {
                evals += 1;
                if wev.mk < cur.mk {
                    seq = wseq.clone();
                    cur = wev;
                }
                if cur.mk < best_mk {
                    best_mk = cur.mk;
                    best_start.clone_from(&cur.start);
                    best_seq = wseq;
                    best_at = evals;
                }
            }
        }
    }

    let base_tenure = (9 + (p.n / 22)).clamp(8, 22);
    let mut tabu: HashMap<(usize, usize), u64> = HashMap::new();
    let mut elite_stack: Vec<EliteEntry> = Vec::with_capacity(20);
    let mut buf_r: Vec<i64> = Vec::with_capacity(32);

    let mut iter = 0u64;
    let mut since_best = 0u64;
    let stall_limit = (p.n as u64 * 3).clamp(180, 580);
    let mut restarts = 0u64;

    while evals < budget && best_mk > o.target {
        iter += 1;
        since_best += 1;

        if since_best >= stall_limit {
            since_best = 0;
            let mut resumed = false;
            while let Some(mut top) = elite_stack.pop() {
                let mut picked_ev = None;
                while let Some(alt_mv) = top.alt_moves.pop() {
                    if evals >= budget {
                        break;
                    }
                    let mut cand_seq = top.seq.clone();
                    JspGraph::apply_move(&mut cand_seq, alt_mv);
                    evals += 1;
                    if let Some(ev) = g.eval(&cand_seq) {
                        picked_ev = Some((cand_seq, ev));
                        break;
                    }
                }
                if !top.alt_moves.is_empty() {
                    elite_stack.push(top);
                }
                if let Some((cseq, cev)) = picked_ev {
                    tabu.clear();
                    seq = cseq;
                    cur = cev;
                    if cur.mk < best_mk {
                        best_mk = cur.mk;
                        best_start.clone_from(&cur.start);
                        best_seq.clone_from(&seq);
                        best_at = evals;
                    }
                    resumed = true;
                    break;
                }
                if evals >= budget {
                    break;
                }
            }
            if resumed {
                continue;
            }

            restarts += 1;
            tabu.clear();
            if restarts.is_multiple_of(4) {
                let noise = 0.28 + 0.14 * rnd.next_f64();
                let cand_seq = g.initial_seq(&mut rnd, (restarts as usize) % 3, noise);
                if evals < budget {
                    evals += 1;
                    if let Some(ev) = g.eval(&cand_seq) {
                        seq = cand_seq;
                        cur = ev;
                        if cur.mk < best_mk {
                            best_mk = cur.mk;
                            best_start.clone_from(&cur.start);
                            best_seq.clone_from(&seq);
                            best_at = evals;
                        }
                        continue;
                    }
                }
            } else if evals < budget {
                let mut kseq = best_seq.clone();
                evals += 1;
                if let Some(mut kev) = g.eval(&kseq) {
                    let n_pert = 2 + (rnd.next_u32() % 3) as usize;
                    for _ in 0..n_pert {
                        if evals >= budget {
                            break;
                        }
                        let blks = g.critical_blocks(&kseq, &kev);
                        if blks.is_empty() {
                            break;
                        }
                        let blk = &blks[(rnd.next_u32() as usize) % blks.len()];
                        let mv = if rnd.next_f64() < 0.5 {
                            let k = blk.a + 1 + ((rnd.next_u32() as usize) % (blk.b - blk.a));
                            JspMove::ToFront {
                                m: blk.m,
                                from: k,
                                to: blk.a,
                            }
                        } else {
                            let k = blk.a + ((rnd.next_u32() as usize) % (blk.b - blk.a));
                            JspMove::ToBack {
                                m: blk.m,
                                from: k,
                                to: blk.b,
                            }
                        };
                        JspGraph::apply_move(&mut kseq, mv);
                        evals += 1;
                        if let Some(nev) = g.eval(&kseq) {
                            kev = nev;
                        } else {
                            JspGraph::undo_move(&mut kseq, mv);
                        }
                    }
                    seq = kseq;
                    cur = kev;
                    if cur.mk < best_mk {
                        best_mk = cur.mk;
                        best_start.clone_from(&cur.start);
                        best_seq.clone_from(&seq);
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

        let mut cands: Vec<Cand> = Vec::with_capacity(blocks.len() * 4);
        for blk in &blocks {
            let m = blk.m;
            let a = blk.a;
            let b = blk.b;
            let allow_front = !blk.is_first || blk.is_last || b == a + 1;
            let allow_back = !blk.is_last || blk.is_first || b == a + 1;

            if allow_front {
                for k in (a + 1)..=b {
                    if let Some(est) = g.estimate_to_front(&seq, &cur, m, a, k, &mut buf_r) {
                        let u = seq[m][k];
                        let first = seq[m][a];
                        let prev = seq[m][k - 1];
                        let is_tabu = tabu.get(&(u, first)).is_some_and(|&until| iter < until)
                            || tabu.get(&(u, prev)).is_some_and(|&until| iter < until);
                        cands.push(Cand {
                            est,
                            tie: rnd.next_u32(),
                            mv: JspMove::ToFront { m, from: k, to: a },
                            tabu_a: (first, u),
                            tabu_b: (prev, u),
                            is_tabu,
                        });
                    }
                }
            }
            if allow_back {
                for k in a..b {
                    if allow_front && b == a + 1 && k == a {
                        continue;
                    }
                    if let Some(est) = g.estimate_to_back(&seq, &cur, m, k, b, &mut buf_r) {
                        let u = seq[m][k];
                        let last = seq[m][b];
                        let next = seq[m][k + 1];
                        let is_tabu = tabu.get(&(last, u)).is_some_and(|&until| iter < until)
                            || tabu.get(&(next, u)).is_some_and(|&until| iter < until);
                        cands.push(Cand {
                            est,
                            tie: rnd.next_u32(),
                            mv: JspMove::ToBack { m, from: k, to: b },
                            tabu_a: (u, last),
                            tabu_b: (u, next),
                            is_tabu,
                        });
                    }
                }
            }
        }

        if cands.is_empty() {
            since_best = stall_limit;
            continue;
        }

        cands.sort_unstable_by_key(|c| (c.est, c.tie));

        let mut chosen: Option<(usize, Cand, EvalResult)> = None;
        for (idx, &c) in cands.iter().enumerate() {
            if evals >= budget {
                break;
            }
            if c.is_tabu && c.est >= best_mk {
                continue;
            }
            JspGraph::apply_move(&mut seq, c.mv);
            evals += 1;
            let res = g.eval(&seq);
            JspGraph::undo_move(&mut seq, c.mv);
            if let Some(ev) = res
                && (!c.is_tabu || ev.mk < best_mk)
            {
                chosen = Some((idx, c, ev));
                break;
            }
        }
        if chosen.is_none() && evals < budget {
            for (idx, &c) in cands.iter().enumerate() {
                if evals >= budget {
                    break;
                }
                JspGraph::apply_move(&mut seq, c.mv);
                evals += 1;
                let res = g.eval(&seq);
                JspGraph::undo_move(&mut seq, c.mv);
                if let Some(ev) = res {
                    chosen = Some((idx, c, ev));
                    break;
                }
            }
        }

        if let Some((chosen_idx, c, ev)) = chosen {
            let prev_seq_for_elite = if ev.mk < best_mk {
                Some(seq.clone())
            } else {
                None
            };
            JspGraph::apply_move(&mut seq, c.mv);
            let tenure = base_tenure as u64 + u64::from(rnd.next_u32() % 7);
            tabu.insert(c.tabu_a, iter + tenure);
            tabu.insert(c.tabu_b, iter + tenure);
            cur = ev;
            if cur.mk < best_mk {
                best_mk = cur.mk;
                best_start.clone_from(&cur.start);
                best_seq.clone_from(&seq);
                best_at = evals;
                since_best = 0;

                if let Some(pseq) = prev_seq_for_elite {
                    let mut alts: Vec<JspMove> = cands
                        .iter()
                        .enumerate()
                        .filter(|&(ix, x)| ix != chosen_idx && !x.is_tabu)
                        .take(3)
                        .map(|(_, x)| x.mv)
                        .collect();
                    alts.reverse();
                    if !alts.is_empty() {
                        if elite_stack.len() >= 20 {
                            elite_stack.remove(0);
                        }
                        elite_stack.push(EliteEntry {
                            seq: pseq,
                            alt_moves: alts,
                        });
                    }
                }
            }
        } else {
            since_best = stall_limit;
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
