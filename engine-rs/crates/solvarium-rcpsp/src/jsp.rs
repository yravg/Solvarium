//! Dedicated Job-Shop (disjunctive RCPSP) solver using Critical-Block Tabu Search
//! (all-critical-path blocks, Balas-Vazacopoulos N6/N7 with exact acyclicity filter and
//! O(L) block estimator, i-TSAB elite stack, and Path Relinking).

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
}

#[derive(Clone, Copy, PartialEq, Eq)]
struct ReinsertMove {
    m: usize,
    from: usize,
    to: usize,
}

#[derive(Clone, Copy)]
struct Cand {
    est: i64,
    tie: u32,
    mv: ReinsertMove,
    is_tabu: bool,
}

struct EliteSol {
    mk: i64,
    seq: Vec<Vec<usize>>,
    tried: Vec<ReinsertMove>,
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

        while let Some(u) = stack.pop() {
            order.push(u);
            let fin = start[u] + p.dur[u];
            for &v in &p.succ[u] {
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
        for i in 0..n {
            let f = start[i] + p.dur[i];
            if f > mk {
                mk = f;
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

        Some(EvalResult { mk, start, tail })
    }

    fn all_critical_blocks(
        &self,
        seq: &[Vec<usize>],
        ev: &EvalResult,
        jp: &[i64],
        js: &[i64],
    ) -> Vec<(usize, usize, usize, bool, bool)> {
        let p = self.p;
        let mk = ev.mk;
        let mut blocks = Vec::new();
        for (m, m_seq) in seq.iter().enumerate() {
            let len = m_seq.len();
            let mut i = 0;
            while i < len {
                let u = m_seq[i];
                if ev.start[u] + p.dur[u] + ev.tail[u] != mk {
                    i += 1;
                    continue;
                }
                let mut j = i;
                while j + 1 < len {
                    let cur_u = m_seq[j];
                    let nxt_u = m_seq[j + 1];
                    if ev.start[nxt_u] + p.dur[nxt_u] + ev.tail[nxt_u] == mk
                        && ev.start[cur_u] + p.dur[cur_u] == ev.start[nxt_u]
                    {
                        j += 1;
                    } else {
                        break;
                    }
                }
                if j > i {
                    let a_op = m_seq[i];
                    let b_op = m_seq[j];
                    let has_crit_jp = ev.start[a_op] > 0 && jp[a_op] == ev.start[a_op];
                    let has_crit_js = ev.tail[b_op] > 0 && js[b_op] == ev.tail[b_op];
                    blocks.push((m, i, j, has_crit_jp, has_crit_js));
                }
                i = j + 1;
            }
        }
        blocks
    }

    fn job_heads_tails(
        &self,
        ev: &EvalResult,
        jp: &mut [i64],
        js: &mut [i64],
        jp_start: &mut [i64],
        js_tail: &mut [i64],
    ) {
        let p = self.p;
        for i in 0..p.n {
            let mut max_jp = 0i64;
            let mut max_jp_s = -1i64;
            for &x in &p.pred[i] {
                if p.dur[x] > 0 {
                    max_jp = max_jp.max(ev.start[x] + p.dur[x]);
                    max_jp_s = max_jp_s.max(ev.start[x]);
                }
            }
            jp[i] = max_jp;
            jp_start[i] = max_jp_s;

            let mut max_js = 0i64;
            let mut max_js_t = -1i64;
            for &x in &p.succ[i] {
                if p.dur[x] > 0 {
                    max_js = max_js.max(p.dur[x] + ev.tail[x]);
                    max_js_t = max_js_t.max(ev.tail[x]);
                }
            }
            js[i] = max_js;
            js_tail[i] = max_js_t;
        }
    }

    fn is_acyclic_bv(
        &self,
        seq: &[Vec<usize>],
        ev: &EvalResult,
        jp_start: &[i64],
        js_tail: &[i64],
        mv: ReinsertMove,
    ) -> bool {
        let p = self.p;
        let m_seq = &seq[mv.m];
        if mv.from > mv.to {
            let v = m_seq[mv.from];
            let a = m_seq[mv.to];
            jp_start[v] < ev.start[a] + p.dur[a]
        } else {
            let u = m_seq[mv.from];
            let b = m_seq[mv.to];
            js_tail[u] < ev.tail[b] + p.dur[b]
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn estimate_reinsert(
        &self,
        seq: &[Vec<usize>],
        ev: &EvalResult,
        jp: &[i64],
        js: &[i64],
        mv: ReinsertMove,
        buf: &mut Vec<usize>,
        r_buf: &mut Vec<i64>,
    ) -> i64 {
        let p = self.p;
        let m_seq = &seq[mv.m];
        let lo = mv.from.min(mv.to);
        let hi = mv.from.max(mv.to);
        buf.clear();
        if mv.from > mv.to {
            buf.push(m_seq[mv.from]);
            buf.extend_from_slice(&m_seq[mv.to..mv.from]);
        } else {
            buf.extend_from_slice(&m_seq[mv.from + 1..=mv.to]);
            buf.push(m_seq[mv.from]);
        }
        let len = buf.len();
        let r_prev = if lo > 0 {
            let x = m_seq[lo - 1];
            ev.start[x] + p.dur[x]
        } else {
            0
        };
        let q_next = if hi + 1 < m_seq.len() {
            let x = m_seq[hi + 1];
            p.dur[x] + ev.tail[x]
        } else {
            0
        };

        r_buf.clear();
        let mut r_cur = jp[buf[0]].max(r_prev);
        r_buf.push(r_cur);
        for t in 1..len {
            r_cur = jp[buf[t]].max(r_cur + p.dur[buf[t - 1]]);
            r_buf.push(r_cur);
        }

        let mut q_cur = js[buf[len - 1]].max(q_next);
        let mut best = r_buf[len - 1] + p.dur[buf[len - 1]] + q_cur;
        for t in (0..len - 1).rev() {
            q_cur = js[buf[t]].max(p.dur[buf[t + 1]] + q_cur);
            best = best.max(r_buf[t] + p.dur[buf[t]] + q_cur);
        }
        best
    }

    fn apply_reinsert(seq: &mut [Vec<usize>], mv: ReinsertMove) {
        let u = seq[mv.m].remove(mv.from);
        seq[mv.m].insert(mv.to, u);
    }

    fn is_move_tabu(
        seq: &[Vec<usize>],
        mv: ReinsertMove,
        tabu: &HashMap<(usize, usize), u64>,
        iter: u64,
    ) -> bool {
        let m_seq = &seq[mv.m];
        let u = m_seq[mv.from];
        if mv.from > mv.to {
            let w1 = m_seq[mv.to];
            let w2 = m_seq[mv.from - 1];
            tabu.get(&(u, w1)).is_some_and(|&until| iter < until)
                && tabu.get(&(u, w2)).is_some_and(|&until| iter < until)
        } else {
            let w1 = m_seq[mv.to];
            let w2 = m_seq[mv.from + 1];
            tabu.get(&(w1, u)).is_some_and(|&until| iter < until)
                && tabu.get(&(w2, u)).is_some_and(|&until| iter < until)
        }
    }

    fn record_tabu(
        seq_before: &[Vec<usize>],
        mv: ReinsertMove,
        tabu: &mut HashMap<(usize, usize), u64>,
        until: u64,
    ) {
        let m_seq = &seq_before[mv.m];
        let u = m_seq[mv.from];
        if mv.from > mv.to {
            tabu.insert((m_seq[mv.to], u), until);
            tabu.insert((m_seq[mv.from - 1], u), until);
        } else {
            tabu.insert((u, m_seq[mv.to]), until);
            tabu.insert((u, m_seq[mv.from + 1]), until);
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn gen_candidates(
        &self,
        seq: &[Vec<usize>],
        ev: &EvalResult,
        blocks: &[(usize, usize, usize, bool, bool)],
        jp: &[i64],
        js: &[i64],
        jp_start: &[i64],
        js_tail: &[i64],
        tabu: &HashMap<(usize, usize), u64>,
        iter: u64,
        rnd: &mut Mulberry32,
        buf: &mut Vec<usize>,
        r_buf: &mut Vec<i64>,
    ) -> Vec<Cand> {
        let mut cands = Vec::new();
        let nb = blocks.len();
        let mut push_mv = |mv: ReinsertMove| {
            if !self.is_acyclic_bv(seq, ev, jp_start, js_tail, mv) {
                return;
            }
            let est = self.estimate_reinsert(seq, ev, jp, js, mv, buf, r_buf);
            let is_tabu = Self::is_move_tabu(seq, mv, tabu, iter);
            cands.push(Cand {
                est,
                tie: rnd.next_u32(),
                mv,
                is_tabu,
            });
        };

        for &(m, a, b, has_jp, has_js) in blocks {
            if b <= a {
                continue;
            }
            let allow_l = has_jp || nb == 1;
            let allow_r = has_js || nb == 1;
            if b == a + 1 {
                if allow_l || allow_r {
                    push_mv(ReinsertMove {
                        m,
                        from: a + 1,
                        to: a,
                    });
                }
                continue;
            }
            if allow_l {
                for i in (a + 1)..=b {
                    push_mv(ReinsertMove { m, from: i, to: a });
                }
            }
            if allow_r {
                for i in a..b {
                    push_mv(ReinsertMove { m, from: i, to: b });
                }
            }
            for i in (a + 1)..b {
                if allow_l {
                    push_mv(ReinsertMove { m, from: a, to: i });
                }
                if allow_r {
                    push_mv(ReinsertMove { m, from: b, to: i });
                }
            }
        }
        cands.sort_by_key(|c| (c.est, c.tie));
        cands
    }

    fn seq_distance(a: &[Vec<usize>], b: &[Vec<usize>]) -> usize {
        let mut dist = 0usize;
        for (ma, mb) in a.iter().zip(b.iter()) {
            let mut pos_b = HashMap::with_capacity(mb.len());
            for (ix, &u) in mb.iter().enumerate() {
                pos_b.insert(u, ix);
            }
            for i in 0..ma.len() {
                for j in (i + 1)..ma.len() {
                    if pos_b[&ma[i]] > pos_b[&ma[j]] {
                        dist += 1;
                    }
                }
            }
        }
        dist
    }

    #[allow(clippy::too_many_arguments)]
    fn path_relink(
        &self,
        init_seq: &[Vec<usize>],
        guide_seq: &[Vec<usize>],
        evals: &mut u64,
        budget: u64,
        jp: &mut [i64],
        js: &mut [i64],
        jp_start: &mut [i64],
        js_tail: &mut [i64],
        buf: &mut Vec<usize>,
        r_buf: &mut Vec<i64>,
    ) -> Option<(Vec<Vec<usize>>, EvalResult)> {
        if *evals + 2 >= budget {
            return None;
        }
        let mut cur_seq = init_seq.to_vec();
        let mut cur_ev = self.eval(&cur_seq)?;
        *evals += 1;

        let mut pos_g = vec![0usize; self.p.n];
        for m_seq in guide_seq {
            for (ix, &u) in m_seq.iter().enumerate() {
                pos_g[u] = ix;
            }
        }

        let mut best_mid: Option<(Vec<Vec<usize>>, EvalResult)> = None;
        let max_steps = 24usize;
        for step in 0..max_steps {
            if *evals >= budget {
                break;
            }
            self.job_heads_tails(&cur_ev, jp, js, jp_start, js_tail);
            let blocks = self.all_critical_blocks(&cur_seq, &cur_ev, jp, js);
            if blocks.is_empty() {
                break;
            }
            let mut best_mv: Option<(i64, ReinsertMove)> = None;
            for &(m, a, b, has_jp, has_js) in &blocks {
                let m_seq = &cur_seq[m];
                for i in (a + 1)..=b {
                    if !has_jp && blocks.len() > 1 {
                        continue;
                    }
                    if pos_g[m_seq[i]] < pos_g[m_seq[a]] {
                        let mv = ReinsertMove { m, from: i, to: a };
                        if self.is_acyclic_bv(&cur_seq, &cur_ev, jp_start, js_tail, mv) {
                            let est =
                                self.estimate_reinsert(&cur_seq, &cur_ev, jp, js, mv, buf, r_buf);
                            if best_mv.is_none_or(|(be, _)| est < be) {
                                best_mv = Some((est, mv));
                            }
                        }
                    }
                }
                for i in a..b {
                    if !has_js && blocks.len() > 1 {
                        continue;
                    }
                    if pos_g[m_seq[i]] > pos_g[m_seq[b]] {
                        let mv = ReinsertMove { m, from: i, to: b };
                        if self.is_acyclic_bv(&cur_seq, &cur_ev, jp_start, js_tail, mv) {
                            let est =
                                self.estimate_reinsert(&cur_seq, &cur_ev, jp, js, mv, buf, r_buf);
                            if best_mv.is_none_or(|(be, _)| est < be) {
                                best_mv = Some((est, mv));
                            }
                        }
                    }
                }
            }
            let Some((_, mv)) = best_mv else {
                break;
            };
            Self::apply_reinsert(&mut cur_seq, mv);
            let Some(nev) = self.eval(&cur_seq) else {
                break;
            };
            *evals += 1;
            cur_ev = nev;
            if step >= 2 && best_mid.as_ref().is_none_or(|(_, bev)| cur_ev.mk < bev.mk) {
                best_mid = Some((
                    cur_seq.clone(),
                    EvalResult {
                        mk: cur_ev.mk,
                        start: cur_ev.start.clone(),
                        tail: cur_ev.tail.clone(),
                    },
                ));
            }
        }
        best_mid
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

    let init_starts = if budget >= 2000 { 10 } else { 4 };
    for _ in 0..init_starts {
        if evals >= budget || cur.mk <= o.target {
            break;
        }
        let cseq = g.initial_seq(&mut rnd, 0.25);
        if let Some(cev) = g.eval(&cseq) {
            evals += 1;
            if cev.mk < cur.mk {
                seq = cseq;
                cur = cev;
            }
        }
    }

    let mut best_mk = cur.mk;
    let mut best_start = cur.start.clone();
    let mut best_seq = seq.clone();
    let mut best_at = evals;

    let base_tenure = 10usize;
    let mut tabu: HashMap<(usize, usize), u64> = HashMap::new();
    let mut iter = 0u64;
    let mut since_traj = 0u64;
    let stall_kick = (p.n as u64 * 8).clamp(400, 2200);
    let mut kicks = 0u64;

    let mut elite_pool: Vec<EliteSol> = vec![EliteSol {
        mk: best_mk,
        seq: best_seq.clone(),
        tried: Vec::new(),
    }];
    let max_elite = 8usize;

    let mut jp = vec![0i64; p.n];
    let mut js = vec![0i64; p.n];
    let mut jp_start = vec![0i64; p.n];
    let mut js_tail = vec![0i64; p.n];
    let mut buf = Vec::with_capacity(p.n);
    let mut r_buf = Vec::with_capacity(p.n);

    let record_elite = |pool: &mut Vec<EliteSol>, mk: i64, s: &[Vec<usize>]| {
        if pool.iter().any(|e| e.mk == mk && e.seq == s) {
            return;
        }
        if pool.len() < max_elite {
            pool.push(EliteSol {
                mk,
                seq: s.to_vec(),
                tried: Vec::new(),
            });
            pool.sort_by_key(|e| e.mk);
        } else if mk <= pool[pool.len() - 1].mk {
            let mut best_rep = pool.len() - 1;
            let mut min_d = usize::MAX;
            for (ix, e) in pool.iter().enumerate() {
                if e.mk >= mk {
                    let d = JspGraph::seq_distance(&e.seq, s);
                    if d < min_d {
                        min_d = d;
                        best_rep = ix;
                    }
                }
            }
            if min_d > 0 {
                pool[best_rep] = EliteSol {
                    mk,
                    seq: s.to_vec(),
                    tried: Vec::new(),
                };
                pool.sort_by_key(|e| e.mk);
            }
        }
    };

    while evals < budget && best_mk > o.target {
        iter += 1;
        since_traj += 1;

        if since_traj >= stall_kick {
            kicks += 1;
            since_traj = 0;
            tabu.clear();

            if elite_pool.len() >= 2 && kicks.is_multiple_of(2) {
                let a = (rnd.next_f64() * elite_pool.len() as f64) as usize;
                let mut b = (rnd.next_f64() * elite_pool.len() as f64) as usize;
                if b == a {
                    b = (a + 1) % elite_pool.len();
                }
                let sa = elite_pool[a].seq.clone();
                let sb = elite_pool[b].seq.clone();
                if let Some((pr_seq, pr_ev)) = g.path_relink(
                    &sa,
                    &sb,
                    &mut evals,
                    budget,
                    &mut jp,
                    &mut js,
                    &mut jp_start,
                    &mut js_tail,
                    &mut buf,
                    &mut r_buf,
                ) {
                    seq = pr_seq;
                    cur = pr_ev;
                    if cur.mk < best_mk {
                        best_mk = cur.mk;
                        best_start = cur.start.clone();
                        best_seq = seq.clone();
                        best_at = evals;
                        record_elite(&mut elite_pool, best_mk, &best_seq);
                    }
                    continue;
                }
            }

            let mut backtracked = false;
            if !kicks.is_multiple_of(5) {
                let ei = (rnd.next_f64() * (elite_pool.len().min(3)) as f64) as usize;
                if let Some(entry) = elite_pool.get_mut(ei)
                    && entry.tried.len() < 10
                    && evals + 2 < budget
                    && let Some(eev) = g.eval(&entry.seq)
                {
                    evals += 1;
                    g.job_heads_tails(&eev, &mut jp, &mut js, &mut jp_start, &mut js_tail);
                    let blocks = g.all_critical_blocks(&entry.seq, &eev, &jp, &js);
                    let cands = g.gen_candidates(
                        &entry.seq, &eev, &blocks, &jp, &js, &jp_start, &js_tail, &tabu, iter,
                        &mut rnd, &mut buf, &mut r_buf,
                    );
                    for c in cands {
                        if evals >= budget {
                            break;
                        }
                        if entry.tried.contains(&c.mv) {
                            continue;
                        }
                        entry.tried.push(c.mv);
                        let mut next_seq = entry.seq.clone();
                        JspGraph::apply_reinsert(&mut next_seq, c.mv);
                        if let Some(nev) = g.eval(&next_seq) {
                            evals += 1;
                            let tenure = base_tenure as u64 + u64::from(rnd.next_u32() % 5);
                            JspGraph::record_tabu(&entry.seq, c.mv, &mut tabu, iter + tenure);
                            seq = next_seq;
                            cur = nev;
                            if cur.mk < best_mk {
                                best_mk = cur.mk;
                                best_start = cur.start.clone();
                                best_seq = seq.clone();
                                best_at = evals;
                                record_elite(&mut elite_pool, best_mk, &best_seq);
                            }
                            backtracked = true;
                            break;
                        }
                    }
                }
            }
            if backtracked {
                continue;
            }

            if kicks.is_multiple_of(10) {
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
                        record_elite(&mut elite_pool, best_mk, &best_seq);
                    }
                    continue;
                }
            } else {
                let mut kseq = best_seq.clone();
                if let Some(mut kev) = g.eval(&kseq) {
                    evals += 1;
                    let n_moves = 3 + (rnd.next_f64() * 4.0) as usize;
                    for _ in 0..n_moves {
                        if evals >= budget {
                            break;
                        }
                        g.job_heads_tails(&kev, &mut jp, &mut js, &mut jp_start, &mut js_tail);
                        let blks = g.all_critical_blocks(&kseq, &kev, &jp, &js);
                        if blks.is_empty() {
                            break;
                        }
                        let (m, a, b, _, _) = blks[(rnd.next_f64() * blks.len() as f64) as usize];
                        if b <= a {
                            continue;
                        }
                        let mv = if rnd.next_f64() < 0.5 {
                            let from = a + 1 + (rnd.next_f64() * (b - a) as f64) as usize;
                            ReinsertMove {
                                m,
                                from: from.min(b),
                                to: a,
                            }
                        } else {
                            let from = a + (rnd.next_f64() * (b - a) as f64) as usize;
                            ReinsertMove {
                                m,
                                from: from.min(b - 1),
                                to: b,
                            }
                        };
                        JspGraph::apply_reinsert(&mut kseq, mv);
                        if let Some(nev) = g.eval(&kseq) {
                            evals += 1;
                            kev = nev;
                        } else {
                            JspGraph::apply_reinsert(
                                &mut kseq,
                                ReinsertMove {
                                    m: mv.m,
                                    from: mv.to,
                                    to: mv.from,
                                },
                            );
                        }
                    }
                    seq = kseq;
                    cur = kev;
                    if cur.mk < best_mk {
                        best_mk = cur.mk;
                        best_start = cur.start.clone();
                        best_seq = seq.clone();
                        best_at = evals;
                        record_elite(&mut elite_pool, best_mk, &best_seq);
                    }
                    continue;
                }
            }
        }

        g.job_heads_tails(&cur, &mut jp, &mut js, &mut jp_start, &mut js_tail);
        let blocks = g.all_critical_blocks(&seq, &cur, &jp, &js);
        if blocks.is_empty() {
            break;
        }
        let cands = g.gen_candidates(
            &seq, &cur, &blocks, &jp, &js, &jp_start, &js_tail, &tabu, iter, &mut rnd, &mut buf,
            &mut r_buf,
        );
        if cands.is_empty() {
            since_traj = stall_kick;
            continue;
        }

        let mut chosen: Option<(ReinsertMove, EvalResult)> = None;
        for &c in &cands {
            if evals >= budget {
                break;
            }
            if c.is_tabu && c.est >= best_mk {
                continue;
            }
            JspGraph::apply_reinsert(&mut seq, c.mv);
            let res = g.eval(&seq);
            JspGraph::apply_reinsert(
                &mut seq,
                ReinsertMove {
                    m: c.mv.m,
                    from: c.mv.to,
                    to: c.mv.from,
                },
            );
            evals += 1;
            if let Some(ev) = res
                && (!c.is_tabu || ev.mk < best_mk)
            {
                chosen = Some((c.mv, ev));
                break;
            }
        }
        if chosen.is_none() && evals < budget {
            for &c in &cands {
                if evals >= budget {
                    break;
                }
                JspGraph::apply_reinsert(&mut seq, c.mv);
                let res = g.eval(&seq);
                JspGraph::apply_reinsert(
                    &mut seq,
                    ReinsertMove {
                        m: c.mv.m,
                        from: c.mv.to,
                        to: c.mv.from,
                    },
                );
                evals += 1;
                if let Some(ev) = res {
                    chosen = Some((c.mv, ev));
                    break;
                }
            }
        }

        if let Some((mv, ev)) = chosen {
            let tenure = base_tenure as u64 + u64::from(rnd.next_u32() % 5);
            JspGraph::record_tabu(&seq, mv, &mut tabu, iter + tenure);
            JspGraph::apply_reinsert(&mut seq, mv);
            cur = ev;
            if cur.mk < best_mk {
                best_mk = cur.mk;
                best_start = cur.start.clone();
                best_seq = seq.clone();
                best_at = evals;
                since_traj = 0;
                record_elite(&mut elite_pool, best_mk, &best_seq);
            } else if since_traj > 40 && cur.mk <= best_mk + (best_mk / 50).max(5) {
                record_elite(&mut elite_pool, cur.mk, &seq);
            }
        } else {
            since_traj = stall_kick;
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
