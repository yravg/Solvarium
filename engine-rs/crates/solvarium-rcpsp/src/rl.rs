//! Option-gated Reinforcement Learning + Bottleneck Hill-Climbing RCPSP solver (`rcpsp-rl`).
//!
//! Implements Group-Relative Policy Optimization (GRPO) with DAPO asymmetric
//! Clip-Higher (`[0.80, 1.28]`) and Dynamic Sampling over an action-masked
//! 2-layer MLP + residual skip policy scoring 14-dimensional eligible-activity
//! features inside Serial SGS, paired with multi-rule + PSGS warm-start seeds,
//! selective top-rollout Forward-Backward Improvement (FBI), 1-step rollout
//! lookahead, and a dedicated post-policy bottleneck-pull & randomized
//! bidirectional justification hill-climber. Every returned schedule obeys the
//! strict `o.schedules` budget and is independently certified by [`crate::check::verify`].
//!
//! Respects Decision `0003`: strictly additive and option-gated (`engine: "rcpsp-rl"`),
//! never alters default `AIRL` or `solve_auto` outputs.

use solvarium_core::Mulberry32;

use crate::check::verify;
use crate::sm::{Instance, topo};
use crate::solve::{Solution, SolverOpts};

const FEAT_DIM: usize = 14;
const HIDDEN_DIM: usize = 24;

#[derive(Clone)]
struct PolicyParams {
    w1: [[f64; HIDDEN_DIM]; FEAT_DIM],
    b1: [f64; HIDDEN_DIM],
    w2: [f64; HIDDEN_DIM],
    b2: f64,
    w_skip: [f64; FEAT_DIM],
}

#[derive(Clone)]
struct PolicyGrads {
    w1: [[f64; HIDDEN_DIM]; FEAT_DIM],
    b1: [f64; HIDDEN_DIM],
    w2: [f64; HIDDEN_DIM],
    b2: f64,
    w_skip: [f64; FEAT_DIM],
}

impl PolicyGrads {
    fn zero() -> Self {
        Self {
            w1: [[0.0; HIDDEN_DIM]; FEAT_DIM],
            b1: [0.0; HIDDEN_DIM],
            w2: [0.0; HIDDEN_DIM],
            b2: 0.0,
            w_skip: [0.0; FEAT_DIM],
        }
    }

    fn add_scaled(&mut self, other: &Self, coeff: f64) {
        for d in 0..FEAT_DIM {
            self.w_skip[d] += coeff * other.w_skip[d];
            for h in 0..HIDDEN_DIM {
                self.w1[d][h] += coeff * other.w1[d][h];
            }
        }
        for h in 0..HIDDEN_DIM {
            self.b1[h] += coeff * other.b1[h];
            self.w2[h] += coeff * other.w2[h];
        }
        self.b2 += coeff * other.b2;
    }

    fn norm_sq(&self) -> f64 {
        let mut s = self.b2 * self.b2;
        for d in 0..FEAT_DIM {
            s += self.w_skip[d] * self.w_skip[d];
            for h in 0..HIDDEN_DIM {
                s += self.w1[d][h] * self.w1[d][h];
            }
        }
        for h in 0..HIDDEN_DIM {
            s += self.b1[h] * self.b1[h] + self.w2[h] * self.w2[h];
        }
        s
    }
}

struct Adam {
    lr: f64,
    t: i32,
    m: PolicyGrads,
    v: PolicyGrads,
}

impl Adam {
    fn new(lr: f64) -> Self {
        Self {
            lr,
            t: 0,
            m: PolicyGrads::zero(),
            v: PolicyGrads::zero(),
        }
    }

    fn step(&mut self, p: &mut PolicyParams, g: &PolicyGrads, n_steps: f64) {
        if n_steps <= 0.0 {
            return;
        }
        self.t = self.t.saturating_add(1);
        let inv_n = 1.0 / n_steps;
        let norm = (g.norm_sq() * inv_n * inv_n).sqrt();
        let clip = if norm > 1.0 { inv_n / norm } else { inv_n };
        let (b1, b2, eps) = (0.9_f64, 0.999_f64, 1e-8_f64);
        let bc1 = 1.0 - b1.powi(self.t);
        let bc2 = 1.0 - b2.powi(self.t);

        let upd = |param: &mut f64, m: &mut f64, v: &mut f64, grad_raw: f64| {
            let gc = grad_raw * clip;
            *m = b1 * (*m) + (1.0 - b1) * gc;
            *v = b2 * (*v) + (1.0 - b2) * gc * gc;
            let m_hat = (*m) / bc1.max(1e-12);
            let v_hat = (*v) / bc2.max(1e-12);
            *param += self.lr * m_hat / (v_hat.sqrt() + eps);
        };

        for d in 0..FEAT_DIM {
            upd(
                &mut p.w_skip[d],
                &mut self.m.w_skip[d],
                &mut self.v.w_skip[d],
                g.w_skip[d],
            );
            for h in 0..HIDDEN_DIM {
                upd(
                    &mut p.w1[d][h],
                    &mut self.m.w1[d][h],
                    &mut self.v.w1[d][h],
                    g.w1[d][h],
                );
            }
        }
        for h in 0..HIDDEN_DIM {
            upd(&mut p.b1[h], &mut self.m.b1[h], &mut self.v.b1[h], g.b1[h]);
            upd(&mut p.w2[h], &mut self.m.w2[h], &mut self.v.w2[h], g.w2[h]);
        }
        upd(&mut p.b2, &mut self.m.b2, &mut self.v.b2, g.b2);
    }
}

fn rand_std_normal(rnd: &mut Mulberry32) -> f64 {
    let mut s = 0.0;
    for _ in 0..12 {
        s += rnd.next_f64();
    }
    s - 6.0
}

impl PolicyParams {
    fn new(rnd: &mut Mulberry32) -> Self {
        let scale1 = (2.0 / FEAT_DIM as f64).sqrt();
        let mut w1 = [[0.0; HIDDEN_DIM]; FEAT_DIM];
        for row in &mut w1 {
            for cell in row.iter_mut() {
                *cell = rand_std_normal(rnd) * scale1;
            }
        }
        let mut w2 = [0.0; HIDDEN_DIM];
        for cell in &mut w2 {
            *cell = rand_std_normal(rnd) * 0.08;
        }
        let mut w_skip = [0.0; FEAT_DIM];
        w_skip[3] = -1.5;
        w_skip[7] = 1.0;
        w_skip[10] = -0.8;
        Self {
            w1,
            b1: [0.0; HIDDEN_DIM],
            w2,
            b2: 0.0,
            w_skip,
        }
    }

    fn forward_one(&self, feat: &[f64; FEAT_DIM]) -> (f64, [f64; HIDDEN_DIM]) {
        let mut h = [0.0; HIDDEN_DIM];
        for (j, slot) in h.iter_mut().enumerate() {
            let mut z = self.b1[j];
            for (d, &fv) in feat.iter().enumerate() {
                z += fv * self.w1[d][j];
            }
            *slot = z.tanh();
        }
        let mut logit = self.b2;
        for (j, &hv) in h.iter().enumerate() {
            logit += hv * self.w2[j];
        }
        for (d, &fv) in feat.iter().enumerate() {
            logit += fv * self.w_skip[d];
        }
        (logit, h)
    }

    fn softmax(logits: &[f64], temp: f64) -> Vec<f64> {
        let inv_t = 1.0 / temp.max(1e-3);
        let max_l = logits.iter().copied().fold(f64::NEG_INFINITY, f64::max);
        let mut exps = Vec::with_capacity(logits.len());
        let mut sum = 0.0;
        for &l in logits {
            let e = ((l - max_l) * inv_t).exp();
            exps.push(e);
            sum += e;
        }
        let denom = sum.max(1e-12);
        for e in &mut exps {
            *e /= denom;
        }
        exps
    }

    fn logp_and_grad(&self, feats: &[[f64; FEAT_DIM]], action: usize) -> (f64, PolicyGrads) {
        let k = feats.len();
        let mut logits = Vec::with_capacity(k);
        let mut hiddens = Vec::with_capacity(k);
        for f in feats {
            let (l, h) = self.forward_one(f);
            logits.push(l);
            hiddens.push(h);
        }
        let probs = Self::softmax(&logits, 1.0);
        let p_a = probs.get(action).copied().unwrap_or(1e-12);
        let logp = (p_a + 1e-12).ln();

        let mut g = PolicyGrads::zero();
        for idx in 0..k {
            let dl = if idx == action { 1.0 } else { 0.0 } - probs[idx];
            g.b2 += dl;
            for d in 0..FEAT_DIM {
                g.w_skip[d] += feats[idx][d] * dl;
            }
            for j in 0..HIDDEN_DIM {
                let hj = hiddens[idx][j];
                g.w2[j] += hj * dl;
                let dh_pre = dl * self.w2[j] * (1.0 - hj * hj);
                g.b1[j] += dh_pre;
                for d in 0..FEAT_DIM {
                    g.w1[d][j] += feats[idx][d] * dh_pre;
                }
            }
        }
        (logp, g)
    }
}

struct StaticModel<'a> {
    p: &'a Instance,
    cp_lb: f64,
    es: Vec<i64>,
    ls: Vec<i64>,
    lf: Vec<i64>,
    total_succ: Vec<i64>,
    rpw: Vec<i64>,
    cp_tail: Vec<i64>,
    static_feats: Vec<[f64; 10]>,
    horizon: usize,
}

impl<'a> StaticModel<'a> {
    fn build(p: &'a Instance) -> Self {
        let order = topo(p).unwrap_or_else(|| (0..p.n).collect());
        let mut es = vec![0i64; p.n];
        for &u in &order {
            for &v in &p.succ[u] {
                let cand = es[u] + p.dur[u];
                if cand > es[v] {
                    es[v] = cand;
                }
            }
        }
        let cp = (0..p.n).map(|i| es[i] + p.dur[i]).max().unwrap_or(0);
        let mut lf = vec![cp; p.n];
        let mut cp_tail = vec![0i64; p.n];
        for &u in order.iter().rev() {
            let mut rem = 0i64;
            for &v in &p.succ[u] {
                let cand = lf[v] - p.dur[v];
                if cand < lf[u] {
                    lf[u] = cand;
                }
                rem = rem.max(p.dur[v] + cp_tail[v]);
            }
            cp_tail[u] = rem;
        }
        let ls: Vec<i64> = (0..p.n).map(|i| lf[i] - p.dur[i]).collect();

        let words = p.n.div_ceil(64);
        let mut reach = vec![0u64; p.n * words];
        for &u in order.iter().rev() {
            for &v in &p.succ[u] {
                reach[u * words + (v / 64)] |= 1u64 << (v % 64);
                for w in 0..words {
                    let rw = reach[v * words + w];
                    reach[u * words + w] |= rw;
                }
            }
        }
        let mut total_succ = vec![0i64; p.n];
        let mut rpw = vec![0i64; p.n];
        for i in 0..p.n {
            let mut cnt = 0i64;
            let mut pw = p.dur[i];
            for j in 0..p.n {
                if (reach[i * words + (j / 64)] >> (j % 64)) & 1 != 0 {
                    cnt += 1;
                    pw += p.dur[j];
                }
            }
            total_succ[i] = cnt;
            rpw[i] = pw;
        }

        let max_dur = p.dur.iter().copied().max().unwrap_or(1).max(1) as f64;
        let cp_f = (cp.max(1)) as f64;
        let max_succ = total_succ.iter().copied().max().unwrap_or(1).max(1) as f64;
        let max_rpw = rpw.iter().copied().max().unwrap_or(1).max(1) as f64;
        let max_dsucc = p.succ.iter().map(Vec::len).max().unwrap_or(1).max(1) as f64;

        let mut scarcity = vec![0.0_f64; p.k];
        let mut max_sc = 0.0_f64;
        for (r, slot) in scarcity.iter_mut().enumerate() {
            if p.cap[r] > 0 {
                let work: f64 = (0..p.n).map(|i| (p.dur[i] * p.req(i, r)) as f64).sum();
                *slot = work / (p.cap[r] as f64 * cp_f);
                if *slot > max_sc {
                    max_sc = *slot;
                }
            }
        }
        if max_sc > 1e-9 {
            for sc in &mut scarcity {
                *sc /= max_sc;
            }
        }

        let mut static_feats = vec![[0.0; 10]; p.n];
        for (i, slot) in static_feats.iter_mut().enumerate() {
            let mut mean_req = 0.0;
            let mut weighted_req = 0.0;
            if p.k > 0 {
                for (r, &sc) in scarcity.iter().enumerate() {
                    let ratio = if p.cap[r] > 0 {
                        p.req(i, r) as f64 / p.cap[r] as f64
                    } else {
                        0.0
                    };
                    mean_req += ratio;
                    weighted_req += ratio * sc;
                }
                mean_req /= p.k as f64;
            }
            let tf = (ls[i] - es[i]).max(0) as f64;
            *slot = [
                p.dur[i] as f64 / max_dur,
                es[i] as f64 / cp_f,
                ls[i] as f64 / cp_f,
                lf[i] as f64 / cp_f,
                (tf / cp_f).min(1.0),
                total_succ[i] as f64 / max_succ,
                p.succ[i].len() as f64 / max_dsucc,
                rpw[i] as f64 / max_rpw,
                mean_req,
                weighted_req,
            ];
        }

        let horizon = usize::try_from(p.dur.iter().sum::<i64>()).unwrap_or(0) + 2;
        Self {
            p,
            cp_lb: cp_f,
            es,
            ls,
            lf,
            total_succ,
            rpw,
            cp_tail,
            static_feats,
            horizon,
        }
    }

    fn decode_sgs(&self, order: &[usize], back: bool, avail: &mut [i32]) -> (Vec<i64>, i64) {
        let (p, k) = (self.p, self.p.k);
        for t in 0..self.horizon {
            for r in 0..k {
                avail[t * k + r] = p.cap[r] as i32;
            }
        }
        let mut st = vec![0i64; p.n];
        let mut mk = 0i64;
        for &u in order {
            let before = if back { &p.succ[u] } else { &p.pred[u] };
            let mut t = before.iter().map(|&j| st[j] + p.dur[j]).max().unwrap_or(0);
            let d = p.dur[u];
            let rq = &p.req[u * k..u * k + k];
            if d > 0 && rq.iter().any(|&x| x > 0) {
                'scan: loop {
                    let end = usize::try_from(t + d).unwrap_or(self.horizon);
                    if end > self.horizon {
                        break;
                    }
                    for tau in (t..t + d).rev() {
                        let row = &avail[tau as usize * k..tau as usize * k + k];
                        if row.iter().zip(rq).any(|(&a, &x)| i64::from(a) < x) {
                            t = tau + 1;
                            continue 'scan;
                        }
                    }
                    break;
                }
                let end = usize::try_from(t + d).unwrap_or(0).min(self.horizon);
                for tau in (t as usize)..end {
                    let row = &mut avail[tau * k..tau * k + k];
                    for (a, &x) in row.iter_mut().zip(rq) {
                        *a -= x as i32;
                    }
                }
            }
            st[u] = t;
            if t + d > mk {
                mk = t + d;
            }
        }
        (st, mk)
    }

    fn decode_psgs(&self, list: &[usize], avail: &mut [i32]) -> (Vec<i64>, i64) {
        let (p, k) = (self.p, self.p.k);
        for t in 0..self.horizon {
            for r in 0..k {
                avail[t * k + r] = p.cap[r] as i32;
            }
        }
        let mut pos = vec![0usize; p.n];
        for (ix, &u) in list.iter().enumerate() {
            pos[u] = ix;
        }
        let mut st = vec![0i64; p.n];
        let mut pred_left: Vec<usize> = p.pred.iter().map(Vec::len).collect();
        let mut ready: Vec<usize> = (0..p.n).filter(|&i| pred_left[i] == 0).collect();
        let mut scheduled = 0usize;
        let mut t = 0i64;
        let mut mk = 0i64;
        let mut finish_events: Vec<(i64, usize)> = Vec::with_capacity(p.n);

        while scheduled < p.n {
            let mut idx = 0;
            while idx < finish_events.len() {
                if finish_events[idx].0 <= t {
                    let u = finish_events.swap_remove(idx).1;
                    for &s in &p.succ[u] {
                        pred_left[s] -= 1;
                        if pred_left[s] == 0 {
                            ready.push(s);
                        }
                    }
                } else {
                    idx += 1;
                }
            }
            ready.sort_unstable_by_key(|&i| pos[i]);
            let mut started_any = false;
            let mut i_idx = 0;
            while i_idx < ready.len() {
                let i = ready[i_idx];
                let d = p.dur[i];
                let rq = &p.req[i * k..i * k + k];
                let fits = if d == 0 || k == 0 || rq.iter().all(|&x| x == 0) {
                    true
                } else {
                    let end = usize::try_from(t + d).unwrap_or(self.horizon);
                    end <= self.horizon
                        && ((t as usize)..end).all(|tau| {
                            let row = &avail[tau * k..tau * k + k];
                            row.iter().zip(rq).all(|(&a, &x)| i64::from(a) >= x)
                        })
                };
                if fits {
                    ready.remove(i_idx);
                    st[i] = t;
                    scheduled += 1;
                    started_any = true;
                    let fin = t + d;
                    if fin > mk {
                        mk = fin;
                    }
                    if d > 0 && k > 0 && rq.iter().any(|&x| x > 0) {
                        let end = usize::try_from(fin).unwrap_or(0).min(self.horizon);
                        for tau in (t as usize)..end {
                            let row = &mut avail[tau * k..tau * k + k];
                            for (a, &x) in row.iter_mut().zip(rq) {
                                *a -= x as i32;
                            }
                        }
                    }
                    if d == 0 {
                        for &s in &p.succ[i] {
                            pred_left[s] -= 1;
                            if pred_left[s] == 0 {
                                ready.push(s);
                            }
                        }
                        ready.sort_unstable_by_key(|&x| pos[x]);
                        i_idx = 0;
                    } else {
                        finish_events.push((fin, i));
                    }
                } else {
                    i_idx += 1;
                }
            }
            if scheduled < p.n {
                if let Some(next_t) = finish_events
                    .iter()
                    .map(|&(f, _)| f)
                    .filter(|&f| f > t)
                    .min()
                {
                    t = next_t;
                } else if !started_any {
                    t += 1;
                }
            }
        }
        (st, mk)
    }

    fn rule_order(&self, rule: usize) -> Vec<usize> {
        let p = self.p;
        let mut in_rem: Vec<usize> = p.pred.iter().map(Vec::len).collect();
        let mut placed = vec![false; p.n];
        let mut order = Vec::with_capacity(p.n);
        for _ in 0..p.n {
            let mut pick = None;
            let mut best_key = (i64::MAX, i64::MAX, usize::MAX);
            for u in 0..p.n {
                if !placed[u] && in_rem[u] == 0 {
                    let primary = match rule {
                        0 => self.lf[u],
                        1 => self.ls[u],
                        2 => -self.rpw[u],
                        _ => -self.total_succ[u],
                    };
                    let key = (primary, self.es[u], u);
                    if key < best_key {
                        best_key = key;
                        pick = Some(u);
                    }
                }
            }
            let Some(u) = pick else {
                break;
            };
            placed[u] = true;
            order.push(u);
            for &sc in &p.succ[u] {
                in_rem[sc] = in_rem[sc].saturating_sub(1);
            }
        }
        order
    }

    fn lft_greedy_sgs(&self, avail: &mut [i32]) -> (Vec<i64>, i64) {
        let order = self.rule_order(0);
        self.decode_sgs(&order, false, avail)
    }

    fn topo_from_rank(&self, rank: &[usize], back: bool) -> Vec<usize> {
        let p = self.p;
        let mut deg: Vec<usize> = if back {
            p.succ.iter().map(Vec::len).collect()
        } else {
            p.pred.iter().map(Vec::len).collect()
        };
        let mut placed = vec![false; p.n];
        let mut valid = Vec::with_capacity(p.n);
        for _ in 0..p.n {
            let mut pick = None;
            let mut best_r = usize::MAX;
            for u in 0..p.n {
                if !placed[u] && deg[u] == 0 && rank[u] < best_r {
                    best_r = rank[u];
                    pick = Some(u);
                }
            }
            let Some(u) = pick else {
                break;
            };
            placed[u] = true;
            valid.push(u);
            let adj = if back { &p.pred[u] } else { &p.succ[u] };
            for &nx in adj {
                deg[nx] = deg[nx].saturating_sub(1);
            }
        }
        valid
    }

    fn apply_fbi(&self, starts: &[i64], raw_mk: i64, avail: &mut [i32]) -> (Vec<i64>, i64, u64) {
        self.apply_fbi_bounded(starts, raw_mk, avail, 2, u64::MAX, None)
    }

    fn apply_fbi_bounded(
        &self,
        starts: &[i64],
        raw_mk: i64,
        avail: &mut [i32],
        max_passes: usize,
        rem_budget: u64,
        mut rnd: Option<&mut Mulberry32>,
    ) -> (Vec<i64>, i64, u64) {
        let p = self.p;
        let mut best_s = starts.to_vec();
        let mut best_mk = raw_mk;
        let mut extra_scheds = 0u64;
        let mut rank_buf = vec![0usize; p.n];

        for _ in 0..max_passes {
            if extra_scheds + 2 > rem_budget {
                break;
            }
            let mut back_order: Vec<usize> = (0..p.n).collect();
            if let Some(r) = rnd.as_deref_mut() {
                let ties: Vec<u32> = (0..p.n).map(|_| r.next_u32()).collect();
                back_order.sort_by_key(|&i| (std::cmp::Reverse(best_s[i] + p.dur[i]), ties[i]));
            } else {
                back_order.sort_by_key(|&i| std::cmp::Reverse(best_s[i] + p.dur[i]));
            }
            for (pos, &u) in back_order.iter().enumerate() {
                rank_buf[u] = pos;
            }
            let valid_back = self.topo_from_rank(&rank_buf, true);
            let (rs, rmk) = self.decode_sgs(&valid_back, true, avail);
            extra_scheds += 1;
            let rstart: Vec<i64> = (0..p.n).map(|i| rmk - rs[i] - p.dur[i]).collect();

            let mut fwd_order: Vec<usize> = (0..p.n).collect();
            if let Some(r) = rnd.as_deref_mut() {
                let ties: Vec<u32> = (0..p.n).map(|_| r.next_u32()).collect();
                fwd_order.sort_by_key(|&i| (rstart[i], ties[i]));
            } else {
                fwd_order.sort_by_key(|&i| rstart[i]);
            }
            for (pos, &u) in fwd_order.iter().enumerate() {
                rank_buf[u] = pos;
            }
            let valid_fwd = self.topo_from_rank(&rank_buf, false);
            let (fs, fmk) = self.decode_sgs(&valid_fwd, false, avail);
            extra_scheds += 1;
            if fmk < best_mk {
                best_mk = fmk;
                best_s = fs;
            } else if rnd.is_some() && fmk == best_mk {
                best_s = fs;
                break;
            } else {
                break;
            }
        }
        (best_s, best_mk, extra_scheds)
    }

    fn order_from_starts(&self, starts: &[i64]) -> Vec<usize> {
        let p = self.p;
        let mut ord: Vec<usize> = (0..p.n).collect();
        ord.sort_by_key(|&i| (starts[i], self.lf[i], i));
        let mut rank = vec![0usize; p.n];
        for (pos, &u) in ord.iter().enumerate() {
            rank[u] = pos;
        }
        self.topo_from_rank(&rank, false)
    }
}

struct RawTrajectory {
    steps_feats: Vec<Vec<[f64; FEAT_DIM]>>,
    actions: Vec<usize>,
    old_logps: Vec<f64>,
    raw_mk: i64,
    raw_starts: Vec<i64>,
}

fn earliest_feasible_start(
    p: &Instance,
    horizon: usize,
    u: usize,
    starts: &[i64],
    avail: &[i32],
) -> (i64, i64) {
    let k = p.k;
    let est = p.pred[u]
        .iter()
        .map(|&pr| starts[pr] + p.dur[pr])
        .max()
        .unwrap_or(0);
    let d = p.dur[u];
    let rq = &p.req[u * k..u * k + k];
    if d == 0 || k == 0 || rq.iter().all(|&x| x == 0) {
        return (est, 0);
    }
    let mut t = est;
    'scan: loop {
        let end = usize::try_from(t + d).unwrap_or(horizon);
        if end > horizon {
            break;
        }
        for tau in (t..t + d).rev() {
            let row = &avail[tau as usize * k..tau as usize * k + k];
            if row.iter().zip(rq).any(|(&a, &x)| i64::from(a) < x) {
                t = tau + 1;
                continue 'scan;
            }
        }
        break;
    }
    (t, t - est)
}

fn rollout_raw_episode(
    sm: &StaticModel<'_>,
    policy: &PolicyParams,
    rnd: &mut Mulberry32,
    temp: f64,
    greedy: bool,
    avail: &mut [i32],
) -> RawTrajectory {
    let (p, k) = (sm.p, sm.p.k);
    for t in 0..sm.horizon {
        for r in 0..k {
            avail[t * k + r] = p.cap[r] as i32;
        }
    }
    let mut starts = vec![0i64; p.n];
    let mut scheduled = vec![false; p.n];
    let mut in_rem: Vec<usize> = p.pred.iter().map(Vec::len).collect();
    let mut cur_mk = 0i64;

    let mut steps_feats = Vec::new();
    let mut actions = Vec::new();
    let mut old_logps = Vec::new();
    let mut elig = Vec::with_capacity(p.n);
    let mut cand_starts = Vec::with_capacity(p.n);

    for step in 0..p.n {
        elig.clear();
        for u in 0..p.n {
            if !scheduled[u] && in_rem[u] == 0 {
                elig.push(u);
            }
        }
        if elig.is_empty() {
            break;
        }
        cand_starts.clear();
        let prog = step as f64 / (p.n.max(1) as f64);
        let mut feats = Vec::with_capacity(elig.len());
        for &u in &elig {
            let (t_s, delay) = earliest_feasible_start(p, sm.horizon, u, &starts, avail);
            cand_starts.push(t_s);
            let sf = &sm.static_feats[u];
            let delta_mk = ((t_s + p.dur[u] - cur_mk).max(0) as f64) / sm.cp_lb;
            feats.push([
                sf[0],
                sf[1],
                sf[2],
                sf[3],
                sf[4],
                sf[5],
                sf[6],
                sf[7],
                sf[8],
                sf[9],
                t_s as f64 / sm.cp_lb,
                (delay as f64 / sm.cp_lb).min(1.0),
                delta_mk,
                prog,
            ]);
        }

        let (chosen_ix, logp) = if elig.len() == 1 {
            (0, 0.0)
        } else {
            let mut logits = Vec::with_capacity(elig.len());
            for f in &feats {
                logits.push(policy.forward_one(f).0);
            }
            if greedy {
                let mut best_i = 0;
                let mut best_v = f64::NEG_INFINITY;
                for (ix, &lv) in logits.iter().enumerate() {
                    if lv > best_v {
                        best_v = lv;
                        best_i = ix;
                    }
                }
                (best_i, 0.0)
            } else {
                let probs = PolicyParams::softmax(&logits, temp);
                let probs_1 = PolicyParams::softmax(&logits, 1.0);
                let mut draw = rnd.next_f64();
                let mut pick = probs.len() - 1;
                for (ix, &pr) in probs.iter().enumerate() {
                    if draw < pr {
                        pick = ix;
                        break;
                    }
                    draw -= pr;
                }
                let lp = (probs_1[pick] + 1e-12).ln();
                (pick, lp)
            }
        };

        let u = elig[chosen_ix];
        let t_s = cand_starts[chosen_ix];
        let d = p.dur[u];
        if elig.len() > 1 && !greedy {
            steps_feats.push(feats);
            actions.push(chosen_ix);
            old_logps.push(logp);
        }

        if d > 0 && k > 0 {
            let rq = &p.req[u * k..u * k + k];
            if rq.iter().any(|&x| x > 0) {
                let end = usize::try_from(t_s + d).unwrap_or(0).min(sm.horizon);
                for tau in (t_s as usize)..end {
                    let row = &mut avail[tau * k..tau * k + k];
                    for (a, &x) in row.iter_mut().zip(rq) {
                        *a -= x as i32;
                    }
                }
            }
        }
        starts[u] = t_s;
        scheduled[u] = true;
        if t_s + d > cur_mk {
            cur_mk = t_s + d;
        }
        for &sc in &p.succ[u] {
            in_rem[sc] = in_rem[sc].saturating_sub(1);
        }
    }

    RawTrajectory {
        steps_feats,
        actions,
        old_logps,
        raw_mk: cur_mk,
        raw_starts: starts,
    }
}

fn rollout_lookahead_search(
    sm: &StaticModel<'_>,
    policy: &PolicyParams,
    top_k: usize,
    rem_budget: u64,
    avail: &mut [i32],
    work: &mut [i32],
) -> Option<(Vec<i64>, i64, u64)> {
    if rem_budget < 2 {
        return None;
    }
    let (p, k) = (sm.p, sm.p.k);
    for t in 0..sm.horizon {
        for r in 0..k {
            avail[t * k + r] = p.cap[r] as i32;
        }
    }
    let mut starts = vec![0i64; p.n];
    let mut scheduled = vec![false; p.n];
    let mut in_rem: Vec<usize> = p.pred.iter().map(Vec::len).collect();
    let mut cur_mk = 0i64;
    let mut prefix: Vec<usize> = Vec::with_capacity(p.n);
    let mut scheds_used = 1u64;

    let max_lf = sm.lf.iter().copied().max().unwrap_or(1).max(1) as f64;
    let base_scores: Vec<f64> = sm.lf.iter().map(|&v| v as f64 / max_lf).collect();

    for step in 0..p.n {
        let elig: Vec<usize> = (0..p.n)
            .filter(|&u| !scheduled[u] && in_rem[u] == 0)
            .collect();
        if elig.is_empty() {
            break;
        }
        let chosen_u = if elig.len() == 1 {
            elig[0]
        } else {
            let prog = step as f64 / (p.n.max(1) as f64);
            let mut scored: Vec<(f64, usize)> = Vec::with_capacity(elig.len());
            for &u in &elig {
                let (t_s, delay) = earliest_feasible_start(p, sm.horizon, u, &starts, avail);
                let sf = &sm.static_feats[u];
                let delta_mk = ((t_s + p.dur[u] - cur_mk).max(0) as f64) / sm.cp_lb;
                let feat = [
                    sf[0],
                    sf[1],
                    sf[2],
                    sf[3],
                    sf[4],
                    sf[5],
                    sf[6],
                    sf[7],
                    sf[8],
                    sf[9],
                    t_s as f64 / sm.cp_lb,
                    (delay as f64 / sm.cp_lb).min(1.0),
                    delta_mk,
                    prog,
                ];
                scored.push((policy.forward_one(&feat).0, u));
            }
            scored.sort_by(|a, b| b.0.total_cmp(&a.0));
            if scheds_used >= rem_budget {
                scored[0].1
            } else {
                let k_eval = top_k.min(scored.len());
                let mut best_u = scored[0].1;
                let mut best_cand_mk = i64::MAX;

                for &(_, cand_u) in scored.iter().take(k_eval) {
                    if scheds_used >= rem_budget {
                        break;
                    }
                    let mut rank_score = base_scores.clone();
                    for (pos, &pu) in prefix.iter().enumerate() {
                        rank_score[pu] = -1e6 + pos as f64;
                    }
                    rank_score[cand_u] = -1e5;
                    let mut deg: Vec<usize> = p.pred.iter().map(Vec::len).collect();
                    let mut done_c = vec![false; p.n];
                    let mut order_c = Vec::with_capacity(p.n);
                    for _ in 0..p.n {
                        let mut pk = None;
                        let mut best_rs = f64::INFINITY;
                        for node in 0..p.n {
                            if !done_c[node] && deg[node] == 0 && rank_score[node] < best_rs {
                                best_rs = rank_score[node];
                                pk = Some(node);
                            }
                        }
                        let Some(node) = pk else {
                            break;
                        };
                        done_c[node] = true;
                        order_c.push(node);
                        for &sc in &p.succ[node] {
                            deg[sc] = deg[sc].saturating_sub(1);
                        }
                    }
                    let (_, mk_c) = sm.decode_sgs(&order_c, false, work);
                    scheds_used += 1;
                    if mk_c < best_cand_mk {
                        best_cand_mk = mk_c;
                        best_u = cand_u;
                    }
                }
                best_u
            }
        };

        let (t_s, _) = earliest_feasible_start(p, sm.horizon, chosen_u, &starts, avail);
        let d = p.dur[chosen_u];
        if d > 0 && k > 0 {
            let rq = &p.req[chosen_u * k..chosen_u * k + k];
            if rq.iter().any(|&x| x > 0) {
                let end = usize::try_from(t_s + d).unwrap_or(0).min(sm.horizon);
                for tau in (t_s as usize)..end {
                    let row = &mut avail[tau * k..tau * k + k];
                    for (a, &x) in row.iter_mut().zip(rq) {
                        *a -= x as i32;
                    }
                }
            }
        }
        starts[chosen_u] = t_s;
        scheduled[chosen_u] = true;
        prefix.push(chosen_u);
        if t_s + d > cur_mk {
            cur_mk = t_s + d;
        }
        for &sc in &p.succ[chosen_u] {
            in_rem[sc] = in_rem[sc].saturating_sub(1);
        }
    }

    let left = rem_budget.saturating_sub(scheds_used);
    let (fbi_s, fbi_mk, extra) = sm.apply_fbi_bounded(&starts, cur_mk, work, 2, left, None);
    Some((fbi_s, fbi_mk, scheds_used + extra))
}

struct ClimbBuffers<'b> {
    avail: &'b mut [i32],
    work: &'b mut [i32],
}

fn hill_climb_bottleneck(
    sm: &StaticModel<'_>,
    rnd: &mut Mulberry32,
    init: (&[i64], i64),
    target: i64,
    rem_budget: u64,
    bufs: ClimbBuffers<'_>,
) -> (Vec<i64>, i64, u64, u64) {
    let p = sm.p;
    let (init_start, init_mk) = init;
    let ClimbBuffers { avail, work } = bufs;
    let mut best_s = init_start.to_vec();
    let mut best_mk = init_mk;
    let mut cur_s = best_s.clone();
    let mut cur_mk = best_mk;
    let mut cur_list = sm.order_from_starts(&cur_s);
    let mut used = 0u64;
    let mut best_delta_at = 0u64;
    let mut stale = 0usize;
    let mut step = 0usize;
    let mut pos = vec![0usize; p.n];

    while used < rem_budget && best_mk > target {
        step += 1;
        stale += 1;
        if stale >= 16 {
            cur_s.clone_from(&best_s);
            cur_mk = best_mk;
            cur_list = sm.order_from_starts(&cur_s);
            stale = 0;
        }

        if step.is_multiple_of(5) && used + 2 <= rem_budget {
            let left = rem_budget - used;
            let (sh_s, sh_mk, sh_u) =
                sm.apply_fbi_bounded(&cur_s, cur_mk, work, 1, left, Some(rnd));
            used += sh_u;
            if sh_mk < best_mk {
                best_mk = sh_mk;
                best_s.clone_from(&sh_s);
                best_delta_at = used;
                cur_mk = sh_mk;
                cur_s = sh_s;
                cur_list = sm.order_from_starts(&cur_s);
                stale = 0;
            } else if sh_mk <= cur_mk && sh_s != cur_s && rnd.next_f64() < 0.55 {
                cur_mk = sh_mk;
                cur_s = sh_s;
                cur_list = sm.order_from_starts(&cur_s);
            }
            continue;
        }

        let mut delayed: Vec<(i64, usize)> = Vec::new();
        for (idx, &u) in cur_list.iter().enumerate() {
            if p.dur[u] <= 0 {
                continue;
            }
            let es_u = p.pred[u]
                .iter()
                .map(|&pr| cur_s[pr] + p.dur[pr])
                .max()
                .unwrap_or(0);
            let delay = cur_s[u] - es_u;
            if delay > 0 {
                let crit_len = cur_s[u] + p.dur[u] + sm.cp_tail[u];
                delayed.push((crit_len * 4 + delay, idx));
            }
        }

        let mut cand_list = cur_list.clone();
        for (ix, &u) in cand_list.iter().enumerate() {
            pos[u] = ix;
        }

        if !delayed.is_empty() {
            delayed.sort_unstable_by_key(|a| std::cmp::Reverse(a.0));
            let moves = 1 + (rnd.next_u32() as usize % 2);
            for _ in 0..moves {
                let c1 = (rnd.next_u32() as usize) % delayed.len();
                let c2 = (rnd.next_u32() as usize) % delayed.len();
                let idx = delayed[c1.min(c2)].1;
                let u = cand_list[idx];
                let cur_idx = pos[u];
                let lo = p.pred[u].iter().map(|&pr| pos[pr] + 1).max().unwrap_or(0);
                if cur_idx <= lo {
                    continue;
                }
                let tgt = if rnd.next_f64() < 0.55 {
                    lo + ((rnd.next_u32() as usize) % (cur_idx - lo).clamp(1, 4))
                } else {
                    lo + ((rnd.next_u32() as usize) % (cur_idx - lo))
                };
                for q in (tgt..cur_idx).rev() {
                    cand_list[q + 1] = cand_list[q];
                    pos[cand_list[q + 1]] = q + 1;
                }
                cand_list[tgt] = u;
                pos[u] = tgt;
            }
        } else if p.n >= 4 {
            for _ in 0..2 {
                let idx = (rnd.next_u32() as usize) % p.n;
                let u = cand_list[idx];
                let lo = p.pred[u].iter().map(|&pr| pos[pr] + 1).max().unwrap_or(0);
                let hi = p.succ[u].iter().map(|&sc| pos[sc]).min().unwrap_or(p.n);
                if hi <= lo + 1 {
                    continue;
                }
                let tgt = lo + ((rnd.next_u32() as usize) % (hi - lo));
                if tgt < idx {
                    for q in (tgt..idx).rev() {
                        cand_list[q + 1] = cand_list[q];
                        pos[cand_list[q + 1]] = q + 1;
                    }
                    cand_list[tgt] = u;
                    pos[u] = tgt;
                } else if tgt > idx + 1 {
                    let ti = tgt - 1;
                    for q in idx..ti {
                        cand_list[q] = cand_list[q + 1];
                        pos[cand_list[q]] = q;
                    }
                    cand_list[ti] = u;
                    pos[u] = ti;
                }
            }
        }

        let use_par = step.is_multiple_of(6);
        let (mut cs, mut cmk) = if use_par {
            sm.decode_psgs(&cand_list, avail)
        } else {
            sm.decode_sgs(&cand_list, false, avail)
        };
        used += 1;

        if cmk <= cur_mk + 3 && used + 2 <= rem_budget {
            let left = rem_budget - used;
            let (fs, fmk, fu) = sm.apply_fbi_bounded(&cs, cmk, work, 2, left, None);
            used += fu;
            if fmk <= cmk {
                cs = fs;
                cmk = fmk;
            }
        }

        if cmk < best_mk {
            best_mk = cmk;
            best_s.clone_from(&cs);
            best_delta_at = used;
            cur_mk = cmk;
            cur_s = cs;
            cur_list = sm.order_from_starts(&cur_s);
            stale = 0;
        } else if cmk < cur_mk || (cmk == cur_mk && cs != cur_s && rnd.next_f64() < 0.45) {
            cur_mk = cmk;
            cur_s = cs;
            cur_list = cand_list;
        }
    }

    (best_s, best_mk, used, best_delta_at)
}

/// Deterministic LFT greedy Serial SGS baseline returning `(starts, makespan)`.
pub fn solve_lft_greedy(p: &Instance) -> (Vec<i64>, i64) {
    let sm = StaticModel::build(p);
    let mut avail = vec![0i32; sm.horizon.saturating_mul(p.k.max(1))];
    sm.lft_greedy_sgs(&mut avail)
}

/// Decodes an arbitrary activity priority ranking via Serial SGS (resolving
/// non-topological priority lists by lowest-rank eligible selection) with
/// optional 2-pass Forward-Backward Improvement (`use_fbi`).
pub fn decode_priority_order(
    p: &Instance,
    priority_order: &[usize],
    use_fbi: bool,
) -> (Vec<i64>, i64) {
    let sm = StaticModel::build(p);
    let buf_len = sm.horizon.saturating_mul(p.k.max(1));
    let mut avail = vec![0i32; buf_len];
    let mut rank = vec![usize::MAX; p.n];
    for (pos, &u) in priority_order.iter().enumerate() {
        if u < p.n && rank[u] == usize::MAX {
            rank[u] = pos;
        }
    }
    for (u, r) in rank.iter_mut().enumerate() {
        if *r == usize::MAX {
            *r = priority_order.len().saturating_add(u);
        }
    }
    let topo_ord = sm.topo_from_rank(&rank, false);
    let (starts, mk) = sm.decode_sgs(&topo_ord, false, &mut avail);
    if use_fbi {
        let mut work = vec![0i32; buf_len];
        let (fbi_s, fbi_mk, _) = sm.apply_fbi(&starts, mk, &mut work);
        (fbi_s, fbi_mk)
    } else {
        (starts, mk)
    }
}

/// Solves a cumulative RCPSP instance using Group-Relative Policy Optimization
/// (GRPO + DAPO Clip-Higher) warm-started with classical SSGS/PSGS priority
/// rules and intensified by rollout lookahead and bottleneck-pull hill-climbing.
///
/// The schedule budget (`o.schedules`) strictly caps total SGS evaluations; every
/// returned solution is verified by [`crate::check::verify`].
pub fn solve_rl(p: &Instance, o: &SolverOpts) -> Solution {
    let mut rnd = Mulberry32::new(o.seed);
    let sm = StaticModel::build(p);
    let mut policy = PolicyParams::new(&mut rnd);
    let ref_policy = policy.clone();
    let mut opt = Adam::new(0.0055);

    let buf_len = sm.horizon.saturating_mul(p.k.max(1));
    let mut avail = vec![0i32; buf_len];
    let mut work = vec![0i32; buf_len];

    let budget = o.schedules.max(1);
    let (mut best_start, mut best_mk) = sm.lft_greedy_sgs(&mut avail);
    let mut total_scheds = 1u64;
    let mut best_at = 1u64;

    // 1. Multi-rule + PSGS warm-start basin (strictly bounded by budget)
    if total_scheds + 2 <= budget && best_mk > o.target {
        let (fs, fmk, fu) = sm.apply_fbi_bounded(
            &best_start,
            best_mk,
            &mut work,
            2,
            budget - total_scheds,
            None,
        );
        total_scheds += fu;
        if fmk < best_mk {
            best_mk = fmk;
            best_start = fs;
            best_at = total_scheds;
        }
    }
    if budget >= 16 && best_mk > o.target {
        let seeds: &[(usize, bool)] = &[(0, true), (1, false), (2, false), (2, true), (3, false)];
        for &(rule, use_par) in seeds {
            if total_scheds >= budget || best_mk <= o.target {
                break;
            }
            let ord = sm.rule_order(rule);
            let (mut ss, mut smk) = if use_par {
                sm.decode_psgs(&ord, &mut avail)
            } else {
                sm.decode_sgs(&ord, false, &mut avail)
            };
            total_scheds += 1;
            if smk <= best_mk + 4 && total_scheds + 2 <= budget {
                let (fs, fmk, fu) =
                    sm.apply_fbi_bounded(&ss, smk, &mut work, 2, budget - total_scheds, None);
                total_scheds += fu;
                if fmk <= smk {
                    ss = fs;
                    smk = fmk;
                }
            }
            if smk < best_mk {
                best_mk = smk;
                best_start = ss;
                best_at = total_scheds;
            }
        }
    }

    // 2. Sample-efficient GRPO + DAPO policy search (60% of budget, selective top-2 FBI)
    let rl_cap = if budget >= 40 {
        ((budget as f64) * 0.60) as u64
    } else {
        budget
    };
    let group_size: usize = if p.n <= 80 { 8 } else { 6 };
    let max_updates: usize = if p.n <= 80 { 26 } else { 18 };

    if total_scheds < rl_cap && best_mk > o.target {
        let init_tr = rollout_raw_episode(&sm, &policy, &mut rnd, 1.0, true, &mut avail);
        total_scheds += 1;
        let (fs, fmk, fu) = sm.apply_fbi_bounded(
            &init_tr.raw_starts,
            init_tr.raw_mk,
            &mut work,
            2,
            rl_cap.saturating_sub(total_scheds),
            None,
        );
        total_scheds += fu;
        if fmk < best_mk {
            best_mk = fmk;
            best_start = fs;
            best_at = total_scheds;
        }
    }

    let clip_low = 0.20_f64;
    let clip_high = 0.28_f64;
    let kl_beta = 0.015_f64;

    for upd in 0..max_updates {
        if total_scheds >= rl_cap || best_mk <= o.target {
            break;
        }
        let frac = upd as f64 / (max_updates.saturating_sub(1).max(1) as f64);
        let temp = (1.20 - 0.80 * frac).max(0.35);

        let mut group = Vec::with_capacity(group_size);
        for _ in 0..group_size {
            if total_scheds >= rl_cap {
                break;
            }
            let tr = rollout_raw_episode(&sm, &policy, &mut rnd, temp, false, &mut avail);
            total_scheds += 1;
            if tr.raw_mk < best_mk {
                best_mk = tr.raw_mk;
                best_start.clone_from(&tr.raw_starts);
                best_at = total_scheds;
            }
            group.push(tr);
        }

        // Apply FBI selectively to the top-2 raw rollouts in the group
        let mut order_ix: Vec<usize> = (0..group.len()).collect();
        order_ix.sort_by_key(|&i| group[i].raw_mk);
        let mut eff_mks: Vec<i64> = group.iter().map(|t| t.raw_mk).collect();
        for &idx in order_ix.iter().take(2) {
            if total_scheds + 2 > rl_cap || best_mk <= o.target {
                break;
            }
            let (fs, fmk, fu) = sm.apply_fbi_bounded(
                &group[idx].raw_starts,
                group[idx].raw_mk,
                &mut work,
                2,
                rl_cap - total_scheds,
                None,
            );
            total_scheds += fu;
            eff_mks[idx] = fmk;
            if fmk < best_mk {
                best_mk = fmk;
                best_start = fs;
                best_at = total_scheds;
            }
        }

        let rewards: Vec<f64> = group
            .iter()
            .zip(eff_mks.iter())
            .map(|(t, &emk)| -(emk as f64) - 0.10 * (t.raw_mk as f64))
            .collect();

        if rewards.len() >= 2 {
            let mean_r = rewards.iter().sum::<f64>() / (rewards.len() as f64);
            let var_r = rewards
                .iter()
                .map(|&r| (r - mean_r) * (r - mean_r))
                .sum::<f64>()
                / (rewards.len() as f64);
            let std_r = var_r.sqrt();

            if std_r > 1e-6 {
                let mut grads = PolicyGrads::zero();
                let mut n_dec = 0.0_f64;
                for (tr, &r_i) in group.iter().zip(rewards.iter()) {
                    let adv = (r_i - mean_r) / (std_r + 1e-8);
                    for ((feats, &act), &old_lp) in tr
                        .steps_feats
                        .iter()
                        .zip(tr.actions.iter())
                        .zip(tr.old_logps.iter())
                    {
                        let (new_lp, g_lp) = policy.logp_and_grad(feats, act);
                        let (ref_lp, _) = ref_policy.logp_and_grad(feats, act);
                        let ratio = (new_lp - old_lp).clamp(-5.0, 5.0).exp();
                        if (adv >= 0.0 && ratio <= 1.0 + clip_high)
                            || (adv < 0.0 && ratio >= 1.0 - clip_low)
                        {
                            let coeff = ratio * adv - kl_beta * (new_lp - ref_lp);
                            grads.add_scaled(&g_lp, coeff);
                        }
                        n_dec += 1.0;
                    }
                }
                opt.step(&mut policy, &grads, n_dec);
            }
        }

        if total_scheds < rl_cap && best_mk > o.target {
            let gtr = rollout_raw_episode(&sm, &policy, &mut rnd, 1.0, true, &mut avail);
            total_scheds += 1;
            if gtr.raw_mk < best_mk {
                best_mk = gtr.raw_mk;
                best_start.clone_from(&gtr.raw_starts);
                best_at = total_scheds;
            }
            if gtr.raw_mk <= best_mk + 4 && total_scheds + 2 <= rl_cap {
                let (fs, fmk, fu) = sm.apply_fbi_bounded(
                    &gtr.raw_starts,
                    gtr.raw_mk,
                    &mut work,
                    2,
                    rl_cap - total_scheds,
                    None,
                );
                total_scheds += fu;
                if fmk < best_mk {
                    best_mk = fmk;
                    best_start = fs;
                    best_at = total_scheds;
                }
            }
        }
    }

    // 3. Test-time 1-step rollout lookahead when compact enough to leave room for hill-climbing
    let rem_after_rl = budget.saturating_sub(total_scheds);
    if best_mk > o.target && p.n <= 45 && rem_after_rl >= (p.n as u64) * 2 {
        let look_cap = (rem_after_rl / 2).max(2);
        if let Some((rs, rmk, r_used)) =
            rollout_lookahead_search(&sm, &policy, 2, look_cap, &mut avail, &mut work)
        {
            total_scheds += r_used;
            if rmk < best_mk {
                best_mk = rmk;
                best_start = rs;
                best_at = total_scheds;
            }
        }
    }

    // 4. Post-policy Bottleneck-Pull & Bidirectional Justification Hill-Climber
    if best_mk > o.target && total_scheds < budget {
        let base_used = total_scheds;
        let (hs, hmk, h_used, h_best_delta) = hill_climb_bottleneck(
            &sm,
            &mut rnd,
            (&best_start, best_mk),
            o.target,
            budget - total_scheds,
            ClimbBuffers {
                avail: &mut avail,
                work: &mut work,
            },
        );
        total_scheds += h_used;
        if hmk < best_mk {
            best_mk = hmk;
            best_start = hs;
            best_at = base_used + h_best_delta;
        }
    }

    let valid_mk = if verify(p, &best_start) == Ok(best_mk) {
        best_mk
    } else {
        i64::MAX
    };

    Solution {
        makespan: valid_mk,
        start: best_start,
        schedules_to_best: best_at,
        schedules: total_scheds,
    }
}

#[cfg(test)]
mod tests {
    #![allow(
        clippy::expect_used,
        clippy::panic,
        reason = "unit test helpers fail the test"
    )]

    use std::path::PathBuf;

    use super::{StaticModel, solve_rl};
    use crate::bounds::bounds;
    use crate::check::verify;
    use crate::sm::{Instance, parse_sm};
    use crate::solve::SolverOpts;

    fn load_j30(name: &str) -> Instance {
        let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../../app/public/uploads/j30.sm")
            .join(name);
        let text = std::fs::read_to_string(&path)
            .unwrap_or_else(|e| panic!("failed reading {}: {e}", path.display()));
        parse_sm(&text).expect("valid PSPLIB .sm")
    }

    fn lft_baseline_makespan(inst: &Instance) -> i64 {
        let sm = StaticModel::build(inst);
        let mut avail = vec![0i32; sm.horizon.saturating_mul(inst.k.max(1))];
        let (starts, mk) = sm.lft_greedy_sgs(&mut avail);
        assert_eq!(verify(inst, &starts), Ok(mk));
        mk
    }

    #[test]
    fn rl_solver_produces_certified_feasible_schedule_and_obeys_budget() {
        let inst = Instance {
            n: 7,
            k: 1,
            dur: vec![0, 4, 5, 3, 4, 2, 0],
            req: vec![0, 2, 2, 1, 2, 2, 0],
            cap: vec![3],
            succ: vec![
                vec![1, 2, 3],
                vec![4],
                vec![4, 5],
                vec![5],
                vec![6],
                vec![6],
                vec![],
            ],
            pred: vec![
                vec![],
                vec![0],
                vec![0],
                vec![0],
                vec![1, 2],
                vec![2, 3],
                vec![4, 5],
            ],
        };
        let lft_mk = lft_baseline_makespan(&inst);
        let b = bounds(&inst);
        for budget in [1_u64, 8, 120] {
            let sol = solve_rl(
                &inst,
                &SolverOpts {
                    seed: 42,
                    schedules: budget,
                    target: b.best,
                },
            );
            assert_eq!(verify(&inst, &sol.start), Ok(sol.makespan));
            assert!(sol.makespan >= b.best && sol.makespan <= lft_mk);
            assert!(
                sol.schedules <= budget,
                "used {} > budget {}",
                sol.schedules,
                budget
            );
        }
    }

    #[test]
    fn rl_solver_verified_and_beats_or_matches_lft_on_committed_j30_fixtures() {
        for name in [
            "j301_1.sm",
            "j301_2.sm",
            "j305_1.sm",
            "j3010_1.sm",
            "j3021_1.sm",
        ] {
            let inst = load_j30(name);
            let lft_mk = lft_baseline_makespan(&inst);
            let b = bounds(&inst);
            let sol = solve_rl(
                &inst,
                &SolverOpts {
                    seed: 12,
                    schedules: 250,
                    target: b.best,
                },
            );
            assert_eq!(verify(&inst, &sol.start), Ok(sol.makespan), "{name}");
            assert!(sol.makespan >= b.best, "{name}: below lower bound");
            assert!(sol.schedules <= 250, "{name}: budget exceeded");
            assert!(
                sol.makespan <= lft_mk,
                "{name}: rl makespan {} > LFT baseline {lft_mk}",
                sol.makespan
            );
            if name == "j301_1.sm" {
                assert_eq!(sol.makespan, 43, "j301_1 reaches proven optimal 43");
            }
        }
    }

    #[test]
    fn rl_solver_is_deterministic_for_fixed_seed() {
        for name in ["j301_1.sm", "j3010_1.sm"] {
            let inst = load_j30(name);
            let b = bounds(&inst);
            for seed in [12_u32, 99_u32] {
                let opts = SolverOpts {
                    seed,
                    schedules: 150,
                    target: b.best,
                };
                let s1 = solve_rl(&inst, &opts);
                let s2 = solve_rl(&inst, &opts);
                assert_eq!(s1, s2, "{name} seed {seed} must be deterministic");
                assert_eq!(verify(&inst, &s1.start), Ok(s1.makespan));
            }
        }
    }

    #[test]
    #[ignore = "benchmark measurement; run with cargo test --release -p solvarium-rcpsp -- --ignored --nocapture"]
    fn measure_rcpsp_rl_on_committed_j30() {
        use crate::solve::Solver;
        use std::time::Instant;

        for name in [
            "j301_1.sm",
            "j301_2.sm",
            "j305_1.sm",
            "j3010_1.sm",
            "j3021_1.sm",
        ] {
            let inst = load_j30(name);
            let b = bounds(&inst);
            let t0 = Instant::now();
            let lft_mk = lft_baseline_makespan(&inst);
            let dt_lft = t0.elapsed().as_secs_f64() * 1000.0;

            let t1 = Instant::now();
            let rl = solve_rl(
                &inst,
                &SolverOpts {
                    seed: 12,
                    schedules: 400,
                    target: b.best,
                },
            );
            let dt_rl = t1.elapsed().as_secs_f64() * 1000.0;
            let ok_rl = verify(&inst, &rl.start) == Ok(rl.makespan);

            let t2 = Instant::now();
            let dbga = Solver::new(&inst).solve(&SolverOpts {
                seed: 12,
                schedules: 400,
                target: b.best,
            });
            let dt_dbga = t2.elapsed().as_secs_f64() * 1000.0;
            let ok_dbga = verify(&inst, &dbga.start) == Ok(dbga.makespan);

            println!(
                "J30_SINGLE|{name}|cpm={}|lb={}|lft={lft_mk} ({dt_lft:.3}ms)|rl={} ({dt_rl:.3}ms, scheds={}, ok={ok_rl})|dbga={} ({dt_dbga:.3}ms, scheds={}, ok={ok_dbga})",
                b.cpm, b.best, rl.makespan, rl.schedules, dbga.makespan, dbga.schedules
            );
        }

        let bounds_text = std::fs::read_to_string(
            PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .join("../../../docs/references/psplib-bounds.json"),
        )
        .expect("psplib-bounds.json");
        let optima: Vec<(String, i64)> = bounds_text
            .split("},")
            .filter_map(|part| {
                let id = part.split('"').nth(1)?.to_owned();
                let num = |k: &str| {
                    part.split(&format!("\"{k}\":"))
                        .nth(1)?
                        .chars()
                        .take_while(char::is_ascii_digit)
                        .collect::<String>()
                        .parse::<i64>()
                        .ok()
                };
                let (ub, lb) = (num("ub")?, num("lb")?);
                (id.starts_with("j30") && ub == lb).then_some((id, ub))
            })
            .collect();

        let mut lft_gap_sum = 0.0_f64;
        let mut rl_gap_sum = 0.0_f64;
        let mut dbga_gap_sum = 0.0_f64;
        let mut rl_opt_hits = 0usize;
        let mut dbga_opt_hits = 0usize;
        let mut rl_verified_all = true;
        let mut rl_le_lft_all = true;
        let mut rl_budget_ok_all = true;
        let mut t_rl_total = 0.0_f64;
        let mut t_dbga_total = 0.0_f64;

        for (id, opt) in &optima {
            let inst = load_j30(&format!("{id}.sm"));
            let b = bounds(&inst);
            let lft_mk = lft_baseline_makespan(&inst);
            lft_gap_sum += ((lft_mk - *opt) as f64 / (*opt as f64)) * 100.0;

            let t1 = Instant::now();
            let rl = solve_rl(
                &inst,
                &SolverOpts {
                    seed: 12,
                    schedules: 400,
                    target: b.best,
                },
            );
            t_rl_total += t1.elapsed().as_secs_f64() * 1000.0;
            if verify(&inst, &rl.start) != Ok(rl.makespan) {
                rl_verified_all = false;
            }
            if rl.makespan > lft_mk {
                rl_le_lft_all = false;
            }
            if rl.schedules > 400 {
                rl_budget_ok_all = false;
            }
            if rl.makespan == *opt {
                rl_opt_hits += 1;
            }
            rl_gap_sum += ((rl.makespan - *opt) as f64 / (*opt as f64)) * 100.0;

            let t2 = Instant::now();
            let dbga = Solver::new(&inst).solve(&SolverOpts {
                seed: 12,
                schedules: 400,
                target: b.best,
            });
            t_dbga_total += t2.elapsed().as_secs_f64() * 1000.0;
            if dbga.makespan == *opt {
                dbga_opt_hits += 1;
            }
            dbga_gap_sum += ((dbga.makespan - *opt) as f64 / (*opt as f64)) * 100.0;
        }
        let n = optima.len() as f64;
        println!(
            "J30_ALL480|count={}|lft_gap={:.3}%|rl_400_gap={:.3}% (opt={rl_opt_hits}/{}, total_ms={t_rl_total:.1}, verified_all={rl_verified_all}, le_lft_all={rl_le_lft_all}, budget_ok={rl_budget_ok_all})|dbga_400_gap={:.3}% (opt={dbga_opt_hits}/{}, total_ms={t_dbga_total:.1})",
            optima.len(),
            lft_gap_sum / n,
            rl_gap_sum / n,
            optima.len(),
            dbga_gap_sum / n,
            optima.len()
        );
    }

    #[test]
    fn decode_priority_order_handles_non_topological_rankings_and_fbi() {
        let inst = load_j30("j301_1.sm");
        let rev: Vec<usize> = (0..inst.n).rev().collect();
        let (s_raw, mk_raw) = super::decode_priority_order(&inst, &rev, false);
        assert_eq!(verify(&inst, &s_raw), Ok(mk_raw));
        let (s_fbi, mk_fbi) = super::decode_priority_order(&inst, &rev, true);
        assert_eq!(verify(&inst, &s_fbi), Ok(mk_fbi));
        assert!(mk_fbi <= mk_raw);
    }
}
