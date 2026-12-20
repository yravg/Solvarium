//! Option-gated Reinforcement Learning RCPSP solver (`rcpsp-rl`).
//!
//! Implements Group-Relative Policy Optimization (GRPO) with DAPO asymmetric
//! Clip-Higher (`[0.80, 1.28]`) and Dynamic Sampling over an action-masked
//! 2-layer MLP + residual skip policy scoring 14-dimensional eligible-activity
//! features inside Serial SGS, followed by 1-step rollout lookahead and double
//! justification (Forward-Backward Improvement). Every returned schedule is
//! independently certified by [`crate::check::verify`].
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
    // Marsaglia polar or Box-Muller avoiding powf across OSes; sum of 12 uniforms - 6.0 (Irwin-Hall)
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
        // Warm-start residual prior: lower LFT, higher RPW, lower earliest feasible start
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
        for j in 0..HIDDEN_DIM {
            let mut z = self.b1[j];
            for d in 0..FEAT_DIM {
                z += feat[d] * self.w1[d][j];
            }
            h[j] = z.tanh();
        }
        let mut logit = self.b2;
        for j in 0..HIDDEN_DIM {
            logit += h[j] * self.w2[j];
        }
        for d in 0..FEAT_DIM {
            logit += feat[d] * self.w_skip[d];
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
    lf: Vec<i64>,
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
        for &u in order.iter().rev() {
            for &v in &p.succ[u] {
                let cand = lf[v] - p.dur[v];
                if cand < lf[u] {
                    lf[u] = cand;
                }
            }
        }
        let ls: Vec<i64> = (0..p.n).map(|i| lf[i] - p.dur[i]).collect();

        // Transitive descendants & RPW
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
        for r in 0..p.k {
            if p.cap[r] > 0 {
                let work: f64 = (0..p.n).map(|i| (p.dur[i] * p.req(i, r)) as f64).sum();
                scarcity[r] = work / (p.cap[r] as f64 * cp_f);
                if scarcity[r] > max_sc {
                    max_sc = scarcity[r];
                }
            }
        }
        if max_sc > 1e-9 {
            for sc in &mut scarcity {
                *sc /= max_sc;
            }
        }

        let mut static_feats = vec![[0.0; 10]; p.n];
        for i in 0..p.n {
            let mut mean_req = 0.0;
            let mut weighted_req = 0.0;
            if p.k > 0 {
                for r in 0..p.k {
                    let ratio = if p.cap[r] > 0 {
                        p.req(i, r) as f64 / p.cap[r] as f64
                    } else {
                        0.0
                    };
                    mean_req += ratio;
                    weighted_req += ratio * scarcity[r];
                }
                mean_req /= p.k as f64;
            }
            let tf = (ls[i] - es[i]).max(0) as f64;
            static_feats[i] = [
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
            lf,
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

    fn lft_greedy_sgs(&self, avail: &mut [i32]) -> (Vec<i64>, i64) {
        let p = self.p;
        let mut in_rem: Vec<usize> = p.pred.iter().map(Vec::len).collect();
        let mut placed = vec![false; p.n];
        let mut order = Vec::with_capacity(p.n);
        for _ in 0..p.n {
            let mut pick = None;
            let mut best_key = (i64::MAX, i64::MAX, usize::MAX);
            for u in 0..p.n {
                if !placed[u] && in_rem[u] == 0 {
                    let key = (self.lf[u], self.es[u], u);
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
        self.decode_sgs(&order, false, avail)
    }

    fn apply_fbi(&self, starts: &[i64], raw_mk: i64, avail: &mut [i32]) -> (Vec<i64>, i64, u64) {
        let p = self.p;
        let mut best_s = starts.to_vec();
        let mut best_mk = raw_mk;
        let mut extra_scheds = 0u64;

        for _ in 0..2 {
            // Right-justify in reverse finish order
            let mut back_order: Vec<usize> = (0..p.n).collect();
            back_order.sort_by_key(|&i| std::cmp::Reverse(best_s[i] + p.dur[i]));
            // Ensure reverse topological validity: schedule via Kahn from sinks ordered by back_order rank
            let mut rank_b = vec![0usize; p.n];
            for (pos, &u) in back_order.iter().enumerate() {
                rank_b[u] = pos;
            }
            let mut out_rem: Vec<usize> = p.succ.iter().map(Vec::len).collect();
            let mut placed = vec![false; p.n];
            let mut valid_back = Vec::with_capacity(p.n);
            for _ in 0..p.n {
                let mut pick = None;
                let mut best_r = usize::MAX;
                for u in 0..p.n {
                    if !placed[u] && out_rem[u] == 0 && rank_b[u] < best_r {
                        best_r = rank_b[u];
                        pick = Some(u);
                    }
                }
                let Some(u) = pick else {
                    break;
                };
                placed[u] = true;
                valid_back.push(u);
                for &pr in &p.pred[u] {
                    out_rem[pr] = out_rem[pr].saturating_sub(1);
                }
            }
            let (rs, rmk) = self.decode_sgs(&valid_back, true, avail);
            extra_scheds += 1;
            let rstart: Vec<i64> = (0..p.n).map(|i| rmk - rs[i] - p.dur[i]).collect();

            // Left-justify in forward start order
            let mut fwd_order: Vec<usize> = (0..p.n).collect();
            fwd_order.sort_by_key(|&i| rstart[i]);
            let mut rank_f = vec![0usize; p.n];
            for (pos, &u) in fwd_order.iter().enumerate() {
                rank_f[u] = pos;
            }
            let mut in_rem: Vec<usize> = p.pred.iter().map(Vec::len).collect();
            let mut placed_f = vec![false; p.n];
            let mut valid_fwd = Vec::with_capacity(p.n);
            for _ in 0..p.n {
                let mut pick = None;
                let mut best_r = usize::MAX;
                for u in 0..p.n {
                    if !placed_f[u] && in_rem[u] == 0 && rank_f[u] < best_r {
                        best_r = rank_f[u];
                        pick = Some(u);
                    }
                }
                let Some(u) = pick else {
                    break;
                };
                placed_f[u] = true;
                valid_fwd.push(u);
                for &sc in &p.succ[u] {
                    in_rem[sc] = in_rem[sc].saturating_sub(1);
                }
            }
            let (fs, fmk) = self.decode_sgs(&valid_fwd, false, avail);
            extra_scheds += 1;
            if fmk < best_mk {
                best_mk = fmk;
                best_s = fs;
            } else {
                break;
            }
        }
        (best_s, best_mk, extra_scheds)
    }
}

struct Trajectory {
    steps_feats: Vec<Vec<[f64; FEAT_DIM]>>,
    actions: Vec<usize>,
    old_logps: Vec<f64>,
    raw_mk: i64,
    fbi_mk: i64,
    fbi_starts: Vec<i64>,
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

fn rollout_episode(
    sm: &StaticModel<'_>,
    policy: &PolicyParams,
    rnd: &mut Mulberry32,
    temp: f64,
    greedy: bool,
    avail: &mut [i32],
    fbi_work: &mut [i32],
) -> (Trajectory, u64) {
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

    let (fbi_starts, fbi_mk, extra) = sm.apply_fbi(&starts, cur_mk, fbi_work);
    (
        Trajectory {
            steps_feats,
            actions,
            old_logps,
            raw_mk: cur_mk,
            fbi_mk,
            fbi_starts,
        },
        1 + extra,
    )
}

fn rollout_lookahead_search(
    sm: &StaticModel<'_>,
    policy: &PolicyParams,
    top_k: usize,
    avail: &mut [i32],
    work: &mut [i32],
) -> (Vec<i64>, i64, u64) {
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
            let k_eval = top_k.min(scored.len());
            let mut best_u = scored[0].1;
            let mut best_cand_mk = i64::MAX;

            for &(_, cand_u) in scored.iter().take(k_eval) {
                let mut rank_score = base_scores.clone();
                for (pos, &pu) in prefix.iter().enumerate() {
                    rank_score[pu] = -1e6 + pos as f64;
                }
                rank_score[cand_u] = -1e5;
                // Build topological priority completion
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

    let (fbi_s, fbi_mk, extra) = sm.apply_fbi(&starts, cur_mk, work);
    (fbi_s, fbi_mk, scheds_used + extra)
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
    let mut in_rem: Vec<usize> = p.pred.iter().map(Vec::len).collect();
    let mut placed = vec![false; p.n];
    let mut topo_ord = Vec::with_capacity(p.n);
    for _ in 0..p.n {
        let mut pick = None;
        let mut best_key = (usize::MAX, usize::MAX);
        for u in 0..p.n {
            if !placed[u] && in_rem[u] == 0 {
                let key = (rank[u], u);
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
        topo_ord.push(u);
        for &sc in &p.succ[u] {
            in_rem[sc] = in_rem[sc].saturating_sub(1);
        }
    }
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
/// (GRPO + DAPO Clip-Higher) followed by 1-step rollout lookahead and FBI.
///
/// The schedule budget (`o.schedules`) caps total SGS evaluations; every
/// returned solution is verified by [`crate::check::verify`].
pub fn solve_rl(p: &Instance, o: &SolverOpts) -> Solution {
    let mut rnd = Mulberry32::new(o.seed);
    let sm = StaticModel::build(p);
    let mut policy = PolicyParams::new(&mut rnd);
    let ref_policy = policy.clone();
    let mut opt = Adam::new(0.005);

    let buf_len = sm.horizon.saturating_mul(p.k.max(1));
    let mut avail = vec![0i32; buf_len];
    let mut work = vec![0i32; buf_len];

    let group_size: usize = if p.n <= 80 { 8 } else { 6 };
    let budget = o.schedules.max(4);
    let max_updates: usize = if p.n <= 80 { 22 } else { 14 };

    let (mut best_start, mut best_mk) = sm.lft_greedy_sgs(&mut avail);
    let mut total_scheds = 1u64;
    let mut best_at = 1u64;

    if total_scheds < budget && best_mk > o.target {
        let (init_tr, s_used) =
            rollout_episode(&sm, &policy, &mut rnd, 1.0, true, &mut avail, &mut work);
        total_scheds += s_used;
        if init_tr.fbi_mk < best_mk {
            best_mk = init_tr.fbi_mk;
            best_start = init_tr.fbi_starts;
            best_at = total_scheds;
        }
    }

    let clip_low = 0.20_f64;
    let clip_high = 0.28_f64;
    let kl_beta = 0.015_f64;

    for upd in 0..max_updates {
        if total_scheds >= budget || best_mk <= o.target {
            break;
        }
        let frac = upd as f64 / (max_updates.saturating_sub(1).max(1) as f64);
        let temp = (1.20 - 0.80 * frac).max(0.35);

        let mut group = Vec::with_capacity(group_size);
        let mut rewards = Vec::with_capacity(group_size);

        for _ in 0..group_size {
            if total_scheds >= budget {
                break;
            }
            let (tr, used) =
                rollout_episode(&sm, &policy, &mut rnd, temp, false, &mut avail, &mut work);
            total_scheds += used;
            let r = -(tr.fbi_mk as f64) - 0.10 * (tr.raw_mk as f64);
            if tr.fbi_mk < best_mk {
                best_mk = tr.fbi_mk;
                best_start = tr.fbi_starts.clone();
                best_at = total_scheds;
            }
            rewards.push(r);
            group.push(tr);
        }

        if rewards.len() >= 2 {
            let mean_r = rewards.iter().sum::<f64>() / (rewards.len() as f64);
            let var_r = rewards
                .iter()
                .map(|&r| (r - mean_r) * (r - mean_r))
                .sum::<f64>()
                / (rewards.len() as f64);
            let std_r = var_r.sqrt();

            // DAPO Dynamic Sampling: skip zero-variance groups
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

        if total_scheds < budget && best_mk > o.target {
            let (gtr, used) =
                rollout_episode(&sm, &policy, &mut rnd, 1.0, true, &mut avail, &mut work);
            total_scheds += used;
            if gtr.fbi_mk < best_mk {
                best_mk = gtr.fbi_mk;
                best_start = gtr.fbi_starts;
                best_at = total_scheds;
            }
        }
    }

    // Final test-time 1-step rollout lookahead if budget permits
    if best_mk > o.target && total_scheds < budget && p.n <= 140 {
        let top_k = if p.n <= 70 { 3 } else { 2 };
        let (rs, rmk, r_used) =
            rollout_lookahead_search(&sm, &policy, top_k, &mut avail, &mut work);
        total_scheds += r_used;
        if rmk < best_mk {
            best_mk = rmk;
            best_start = rs;
            best_at = total_scheds;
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
    fn rl_solver_produces_certified_feasible_schedule() {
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
        let sol = solve_rl(
            &inst,
            &SolverOpts {
                seed: 42,
                schedules: 120,
                target: b.best,
            },
        );
        assert_eq!(verify(&inst, &sol.start), Ok(sol.makespan));
        assert!(sol.makespan >= b.best && sol.makespan <= lft_mk);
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
            "J30_ALL480|count={}|lft_gap={:.3}%|rl_400_gap={:.3}% (opt={rl_opt_hits}/{}, total_ms={t_rl_total:.1}, verified_all={rl_verified_all}, le_lft_all={rl_le_lft_all})|dbga_400_gap={:.3}% (opt={dbga_opt_hits}/{}, total_ms={t_dbga_total:.1})",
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
