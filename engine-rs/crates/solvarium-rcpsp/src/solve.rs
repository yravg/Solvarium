//! Schedule-counted search. Every activity placement in any schedule generation scheme (serial forward, serial
//! backward, parallel forward, or window subproblem evaluation) increments `evals`.

use solvarium_core::Mulberry32;

use crate::check::verify;
use crate::sm::{Instance, topo};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SolverOpts {
    pub seed: u32,
    pub schedules: u64,
    pub target: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Solution {
    pub makespan: i64,
    pub start: Vec<i64>,
    pub schedules_to_best: u64,
    pub schedules: u64,
}

pub struct Solver<'a> {
    p: &'a Instance,
    order: Vec<usize>,
    rank: Vec<usize>,
    res_w: Vec<f64>,
    horizon: usize,
    avail: Vec<i32>,
    evals: u64,
    budget_evals: u64,
    dirty: usize,
}

#[derive(Clone)]
struct Ind {
    mk: i64,
    list: Vec<usize>,
    start: Vec<i64>,
}

#[derive(Clone, Copy)]
enum Rule {
    Lft,
    Lst,
    Mts,
    Grpw,
}

struct Priority {
    cp: i64,
    es: Vec<i64>,
    lft: Vec<i64>,
    lst: Vec<i64>,
    mts: Vec<i64>,
    grpw: Vec<i64>,
}

impl Priority {
    fn compute(p: &Instance, order: &[usize]) -> Self {
        let mut es = vec![0i64; p.n];
        for &i in order {
            for &s in &p.succ[i] {
                es[s] = es[s].max(es[i] + p.dur[i]);
            }
        }
        let cp = (0..p.n).map(|i| es[i] + p.dur[i]).max().unwrap_or(0);
        let mut lft = vec![cp; p.n];
        for &i in order.iter().rev() {
            for &s in &p.succ[i] {
                lft[i] = lft[i].min(lft[s] - p.dur[s]);
            }
        }
        let lst: Vec<i64> = (0..p.n).map(|i| lft[i] - p.dur[i]).collect();

        let words = p.n.div_ceil(64);
        let mut reach = vec![0u64; p.n * words];
        for &i in order.iter().rev() {
            for &s in &p.succ[i] {
                reach[i * words + (s / 64)] |= 1u64 << (s % 64);
                for w in 0..words {
                    let rw = reach[s * words + w];
                    reach[i * words + w] |= rw;
                }
            }
        }
        let mut mts = vec![0i64; p.n];
        let mut grpw = vec![0i64; p.n];
        for i in 0..p.n {
            let mut cnt = 0i64;
            let mut pw = p.dur[i];
            for j in 0..p.n {
                if (reach[i * words + (j / 64)] >> (j % 64)) & 1 != 0 {
                    cnt += 1;
                    pw += p.dur[j];
                }
            }
            mts[i] = -cnt;
            grpw[i] = -pw;
        }
        Priority {
            cp,
            es,
            lft,
            lst,
            mts,
            grpw,
        }
    }

    fn values(&self, rule: Rule) -> &[i64] {
        match rule {
            Rule::Lft => &self.lft,
            Rule::Lst => &self.lst,
            Rule::Mts => &self.mts,
            Rule::Grpw => &self.grpw,
        }
    }
}

impl<'a> Solver<'a> {
    pub fn new(p: &'a Instance) -> Self {
        let order = topo(p).unwrap_or_else(|| (0..p.n).collect());
        let mut rank = vec![0; p.n];
        for (r, &i) in order.iter().enumerate() {
            rank[i] = r;
        }
        let horizon = usize::try_from(p.dur.iter().sum::<i64>()).unwrap_or(0) + 1;
        let avail = vec![0; horizon * p.k];
        let raw_w: Vec<f64> = (0..p.k)
            .map(|r| {
                if p.cap[r] <= 0 {
                    0.0
                } else {
                    let work: f64 = (0..p.n).map(|i| p.dur[i] as f64 * p.req(i, r) as f64).sum();
                    (work / p.cap[r] as f64).powi(2)
                }
            })
            .collect();
        let wsum: f64 = raw_w.iter().sum();
        let res_w: Vec<f64> = if wsum > 0.0 {
            raw_w.into_iter().map(|w| w / wsum).collect()
        } else {
            vec![1.0 / (p.k.max(1) as f64); p.k]
        };
        Solver {
            p,
            order,
            rank,
            res_w,
            horizon,
            avail,
            evals: 0,
            budget_evals: 0,
            dirty: horizon,
        }
    }

    #[inline]
    fn schedules_used(&self) -> u64 {
        let n = (self.p.n as u64).max(1);
        self.evals.div_ceil(n)
    }

    #[inline]
    fn can_spend(&self, act_evals: u64) -> bool {
        self.evals + act_evals <= self.budget_evals
    }

    fn reset_avail(&mut self) {
        let (p, k) = (self.p, self.p.k);
        for t in 0..self.dirty.min(self.horizon) {
            self.avail[t * k..t * k + k]
                .iter_mut()
                .zip(&p.cap)
                .for_each(|(a, &c)| *a = c as i32);
        }
    }

    fn sgs(&mut self, list: &[usize], back: bool) -> (Vec<i64>, i64) {
        self.evals += self.p.n as u64;
        self.reset_avail();
        let (p, k) = (self.p, self.p.k);
        let mut st = vec![0i64; p.n];
        let mut mk = 0;
        for &i in list {
            let before = if back { &p.succ[i] } else { &p.pred[i] };
            let mut t = before.iter().map(|&j| st[j] + p.dur[j]).max().unwrap_or(0);
            let d = p.dur[i];
            let rq = &p.req[i * k..i * k + k];
            if d > 0 && rq.iter().any(|&x| x > 0) {
                'scan: loop {
                    for tau in (t..t + d).rev() {
                        let row = &self.avail[tau as usize * k..tau as usize * k + k];
                        if row.iter().zip(rq).any(|(&a, &x)| i64::from(a) < x) {
                            t = tau + 1;
                            continue 'scan;
                        }
                    }
                    break;
                }
                for tau in t..t + d {
                    let row = &mut self.avail[tau as usize * k..tau as usize * k + k];
                    row.iter_mut().zip(rq).for_each(|(a, &x)| *a -= x as i32);
                }
            }
            st[i] = t;
            mk = mk.max(t + d);
        }
        self.dirty = usize::try_from(mk).unwrap_or(self.horizon) + 1;
        (st, mk)
    }

    fn psgs(&mut self, list: &[usize]) -> (Vec<i64>, i64) {
        self.evals += self.p.n as u64;
        self.reset_avail();
        let (p, k) = (self.p, self.p.k);
        let mut pos = vec![0usize; p.n];
        for (ix, &i) in list.iter().enumerate() {
            pos[i] = ix;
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
                let fits = if d == 0 || rq.iter().all(|&x| x == 0) {
                    true
                } else {
                    (t..t + d).all(|tau| {
                        let row = &self.avail[tau as usize * k..tau as usize * k + k];
                        row.iter().zip(rq).all(|(&a, &x)| i64::from(a) >= x)
                    })
                };
                if fits {
                    ready.remove(i_idx);
                    st[i] = t;
                    scheduled += 1;
                    started_any = true;
                    let fin = t + d;
                    mk = mk.max(fin);
                    if d > 0 && rq.iter().any(|&x| x > 0) {
                        for tau in t..fin {
                            let row = &mut self.avail[tau as usize * k..tau as usize * k + k];
                            row.iter_mut().zip(rq).for_each(|(a, &x)| *a -= x as i32);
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
        self.dirty = usize::try_from(mk).unwrap_or(self.horizon) + 1;
        (st, mk)
    }

    fn ties(&self, rnd: &mut Mulberry32, back: bool) -> Vec<u64> {
        (0..self.p.n)
            .map(|i| {
                if self.p.dur[i] > 0 {
                    u64::from(rnd.next_u32())
                } else if back {
                    (self.p.n - self.rank[i]) as u64
                } else {
                    self.rank[i] as u64
                }
            })
            .collect()
    }

    fn forward_list(&self, start: &[i64], rnd: &mut Mulberry32) -> Vec<usize> {
        let p = self.p;
        let tie = self.ties(rnd, false);
        let mut l: Vec<usize> = (0..p.n).collect();
        l.sort_by_key(|&i| (start[i], p.dur[i] > 0, tie[i]));
        l
    }

    fn backward_list(&self, start: &[i64], rnd: &mut Mulberry32) -> Vec<usize> {
        let p = self.p;
        let tie = self.ties(rnd, true);
        let mut rl: Vec<usize> = (0..p.n).collect();
        rl.sort_by_key(|&i| (std::cmp::Reverse(start[i] + p.dur[i]), p.dur[i] > 0, tie[i]));
        rl
    }

    fn decode_to_right(&mut self, rnd: &mut Mulberry32, flist: &[usize], use_par: bool) -> Ind {
        let p = self.p;
        let (start, mk) = if use_par {
            self.psgs(flist)
        } else {
            self.sgs(flist, false)
        };
        if !self.can_spend(p.n as u64) {
            let rlist = self.backward_list(&start, rnd);
            return Ind {
                mk,
                list: rlist,
                start,
            };
        }
        let rl = self.backward_list(&start, rnd);
        let (rs, rmk) = self.sgs(&rl, true);
        let rstart: Vec<i64> = (0..p.n).map(|i| rmk - rs[i] - p.dur[i]).collect();
        let rlist = self.backward_list(&rstart, rnd);
        Ind {
            mk: rmk,
            list: rlist,
            start: rstart,
        }
    }

    fn decode_to_left(&mut self, rnd: &mut Mulberry32, rlist: &[usize]) -> Ind {
        let p = self.p;
        let (rs, rmk) = self.sgs(rlist, true);
        let rstart: Vec<i64> = (0..p.n).map(|i| rmk - rs[i] - p.dur[i]).collect();
        if !self.can_spend(p.n as u64) {
            let flist = self.forward_list(&rstart, rnd);
            return Ind {
                mk: rmk,
                list: flist,
                start: rstart,
            };
        }
        let fl = self.forward_list(&rstart, rnd);
        let (fs, fmk) = self.sgs(&fl, false);
        let flist = self.forward_list(&fs, rnd);
        Ind {
            mk: fmk,
            list: flist,
            start: fs,
        }
    }

    fn greedy_rule(&self, key: &[i64], es: &[i64]) -> Vec<usize> {
        let p = self.p;
        let mut left: Vec<usize> = p.pred.iter().map(Vec::len).collect();
        let mut elig: Vec<usize> = (0..p.n).filter(|&i| left[i] == 0).collect();
        let mut out = Vec::with_capacity(p.n);
        while !elig.is_empty() {
            let mut best_ix = 0;
            let mut best_k = (i64::MAX, i64::MAX, usize::MAX);
            for (ix, &u) in elig.iter().enumerate() {
                let k = (key[u], es[u], self.rank[u]);
                if k < best_k {
                    best_k = k;
                    best_ix = ix;
                }
            }
            let u = elig.swap_remove(best_ix);
            out.push(u);
            for &s in &p.succ[u] {
                left[s] -= 1;
                if left[s] == 0 {
                    elig.push(s);
                }
            }
        }
        out
    }

    fn sample(&self, rnd: &mut Mulberry32, key: &[i64]) -> Vec<usize> {
        let p = self.p;
        let mut left: Vec<usize> = p.pred.iter().map(Vec::len).collect();
        let mut elig: Vec<usize> = (0..p.n).filter(|&i| left[i] == 0).collect();
        let mut out = Vec::with_capacity(p.n);
        while !elig.is_empty() {
            let worst = elig.iter().map(|&i| key[i]).max().unwrap_or(0);
            let w: Vec<f64> = elig
                .iter()
                .map(|&i| ((worst - key[i]) as f64 + 1.0).powi(2))
                .collect();
            let mut x = rnd.next_f64() * w.iter().sum::<f64>();
            let mut pick = elig.len() - 1;
            for (ix, wi) in w.iter().enumerate() {
                if x < *wi {
                    pick = ix;
                    break;
                }
                x -= wi;
            }
            let i = elig.swap_remove(pick);
            out.push(i);
            for &s in &p.succ[i] {
                left[s] -= 1;
                if left[s] == 0 {
                    elig.push(s);
                }
            }
        }
        out
    }

    fn path_relink(&self, a: &Ind, b: &Ind, w_a: i64, back: bool) -> Vec<usize> {
        let p = self.p;
        let w_b = 4 - w_a;
        let mut ord: Vec<usize> = (0..p.n).collect();
        if back {
            ord.sort_by_key(|&i| {
                let fa = a.start[i] + p.dur[i];
                let fb = b.start[i] + p.dur[i];
                (
                    std::cmp::Reverse(w_a * fa + w_b * fb),
                    p.dur[i] > 0,
                    std::cmp::Reverse(self.rank[i]),
                )
            });
        } else {
            ord.sort_by_key(|&i| {
                (
                    w_a * a.start[i] + w_b * b.start[i],
                    p.dur[i] > 0,
                    self.rank[i],
                )
            });
        }
        ord
    }

    fn cross(&self, rnd: &mut Mulberry32, m: &[usize], f: &[usize]) -> Vec<usize> {
        let n = m.len();
        let mut a = (rnd.next_f64() * n as f64) as usize;
        let mut b = (rnd.next_f64() * n as f64) as usize;
        if a > b {
            std::mem::swap(&mut a, &mut b);
        }
        let mut used = vec![false; n];
        let mut out = Vec::with_capacity(n);
        for &i in &m[..a] {
            used[i] = true;
            out.push(i);
        }
        for &i in f {
            if out.len() >= b {
                break;
            }
            if !used[i] {
                used[i] = true;
                out.push(i);
            }
        }
        for &i in m {
            if !used[i] {
                used[i] = true;
                out.push(i);
            }
        }
        out
    }

    fn util_profile(&self, ind: &Ind, back: bool) -> Vec<f64> {
        let p = self.p;
        let t = usize::try_from(ind.mk).unwrap_or(0);
        let mut util = vec![0f64; t];
        for i in 0..p.n {
            let d = p.dur[i] as usize;
            if d == 0 {
                continue;
            }
            let w: f64 = (0..p.k)
                .filter(|&r| p.cap[r] > 0)
                .map(|r| self.res_w[r] * (p.req(i, r) as f64 / p.cap[r] as f64))
                .sum();
            let s = if back {
                (ind.mk - ind.start[i] - p.dur[i]) as usize
            } else {
                ind.start[i] as usize
            };
            for u in util.iter_mut().skip(s).take(d) {
                *u += w;
            }
        }
        util
    }

    fn peak_cross(&self, rnd: &mut Mulberry32, m: &Ind, f: &Ind, back: bool) -> Vec<usize> {
        let p = self.p;
        let tm = usize::try_from(m.mk).unwrap_or(0);
        let tf = usize::try_from(f.mk).unwrap_or(0);
        if tm < 6 || tf < 6 {
            return self.cross(rnd, &m.list, &f.list);
        }
        let um = self.util_profile(m, back);
        let uf = self.util_profile(f, back);

        let mode = rnd.next_f64();
        if mode < 0.35 {
            let tmin = tm.min(tf);
            let cut = ((tmin as f64) * (0.20 + 0.60 * rnd.next_f64())) as usize;
            let cut = cut.clamp(1, tmin - 1);
            let dm: f64 = um[..cut].iter().sum();
            let df: f64 = uf[..cut].iter().sum();
            let (first, second) = if dm >= df { (m, f) } else { (f, m) };
            let mut used = vec![false; p.n];
            let mut out = Vec::with_capacity(p.n);
            for &i in &first.list {
                let s = if back {
                    (first.mk - first.start[i] - p.dur[i]) as usize
                } else {
                    first.start[i] as usize
                };
                if s < cut {
                    used[i] = true;
                    out.push(i);
                }
            }
            for &i in &second.list {
                if !used[i] {
                    used[i] = true;
                    out.push(i);
                }
            }
            return out;
        } else if mode < 0.70 {
            let tmin = tm.min(tf);
            let len = ((tmin as f64) * (0.20 + 0.35 * rnd.next_f64())) as usize;
            let len = len.clamp(2, tmin - 1);
            let t1 = ((rnd.next_f64() * (tmin - len + 1) as f64) as usize).min(tmin - len);
            let t2 = t1 + len;
            let dm: f64 = um[t1..t2].iter().sum();
            let df: f64 = uf[t1..t2].iter().sum();
            let (mid_p, out_p) = if dm >= df { (m, f) } else { (f, m) };
            let mut bucket = vec![0u8; p.n];
            let mut phase = 0u8;
            for &i in &mid_p.list {
                let s = if back {
                    (mid_p.mk - mid_p.start[i] - p.dur[i]) as usize
                } else {
                    mid_p.start[i] as usize
                };
                let g = if s < t1 {
                    0
                } else if s < t2 {
                    1
                } else {
                    2
                };
                let g = g.max(phase);
                phase = g;
                bucket[i] = g;
            }
            let mut out = Vec::with_capacity(p.n);
            out.extend(out_p.list.iter().copied().filter(|&i| bucket[i] == 0));
            out.extend(mid_p.list.iter().copied().filter(|&i| bucket[i] == 1));
            out.extend(out_p.list.iter().copied().filter(|&i| bucket[i] == 2));
            return out;
        }

        let mean_u = um.iter().sum::<f64>() / tm as f64;
        let thresh = mean_u * (0.95 + 0.30 * rnd.next_f64());
        let mut peaks: Vec<(usize, usize)> = Vec::new();
        let mut a = 0;
        while a < tm {
            if um[a] >= thresh {
                let sa = a;
                while a < tm && um[a] >= thresh {
                    a += 1;
                }
                if a - sa >= 2 {
                    peaks.push((sa, a));
                }
            } else {
                a += 1;
            }
        }
        if peaks.is_empty() {
            let len = ((tm as f64) * (0.15 + 0.25 * rnd.next_f64())) as usize;
            let len = len.clamp(1, tm);
            let mut sum: f64 = um[..len].iter().sum();
            let (mut best, mut at) = (sum, 0);
            for s in 1..=tm - len {
                sum += um[s + len - 1] - um[s - 1];
                if sum > best {
                    best = sum;
                    at = s;
                }
            }
            peaks.push((at, at + len));
        } else if peaks.len() > 3 {
            peaks.sort_by(|&(a1, b1), &(a2, b2)| {
                let u1: f64 = um[a1..b1].iter().sum();
                let u2: f64 = um[a2..b2].iter().sum();
                u2.total_cmp(&u1)
            });
            peaks.truncate(3);
            peaks.sort_by_key(|&(a1, _)| a1);
        }

        let mut bucket = vec![0usize; p.n];
        let mut cur_max = 0usize;
        for &i in &m.list {
            let s = if back {
                (m.mk - m.start[i] - p.dur[i]) as usize
            } else {
                m.start[i] as usize
            };
            let mut b = 0usize;
            for &(pa, pb) in &peaks {
                if s < pa {
                    break;
                }
                if s < pb {
                    b += 1;
                    break;
                }
                b += 2;
            }
            if b < cur_max {
                b = cur_max;
            } else {
                cur_max = b;
            }
            bucket[i] = b;
        }
        let nb = 2 * peaks.len() + 1;
        let mut out = Vec::with_capacity(p.n);
        for b in 0..nb {
            if b % 2 == 1 {
                out.extend(m.list.iter().copied().filter(|&i| bucket[i] == b));
            } else {
                out.extend(f.list.iter().copied().filter(|&i| bucket[i] == b));
            }
        }
        out
    }

    fn bottleneck_pull(
        &self,
        rnd: &mut Mulberry32,
        base: &Ind,
        prio: &Priority,
        back: bool,
    ) -> Vec<usize> {
        let p = self.p;
        let mut l = base.list.clone();
        let n = l.len();
        if n < 4 {
            return l;
        }
        let mut delayed: Vec<(i64, usize)> = Vec::new();
        for &u in &l {
            if p.dur[u] == 0 {
                continue;
            }
            let (s_u, es_u, tail_est) = if back {
                let su = base.mk - base.start[u] - p.dur[u];
                let esu = p.succ[u]
                    .iter()
                    .map(|&v| base.mk - base.start[v])
                    .max()
                    .unwrap_or(0);
                (su, esu, prio.es[u])
            } else {
                let su = base.start[u];
                let esu = p.pred[u]
                    .iter()
                    .map(|&v| base.start[v] + p.dur[v])
                    .max()
                    .unwrap_or(0);
                (su, esu, prio.cp - prio.lft[u])
            };
            if s_u > es_u {
                let crit_w = (s_u + p.dur[u] + tail_est) * 4 + (s_u - es_u);
                delayed.push((crit_w, u));
            }
        }
        if delayed.is_empty() {
            self.mutate_insert(rnd, &mut l, 2, back);
            return l;
        }
        delayed.sort_unstable_by_key(|a| std::cmp::Reverse(a.0));
        let mut pos = vec![0usize; n];
        for (ix, &i) in l.iter().enumerate() {
            pos[i] = ix;
        }
        let moves = 1 + (rnd.next_f64() * 2.0) as usize;
        for _ in 0..moves {
            let p1 = (rnd.next_f64() * delayed.len() as f64) as usize;
            let p2 = (rnd.next_f64() * delayed.len() as f64) as usize;
            let u = delayed[p1.min(p2)].1;
            let idx = pos[u];
            let before = if back { &p.succ[u] } else { &p.pred[u] };
            let lo = before.iter().map(|&x| pos[x] + 1).max().unwrap_or(0);
            if idx <= lo {
                continue;
            }
            let span = idx - lo;
            let target = if rnd.next_f64() < 0.55 {
                lo + ((rnd.next_f64() * rnd.next_f64() * span as f64) as usize)
            } else {
                lo + ((rnd.next_f64() * span as f64) as usize)
            };
            for k in (target..idx).rev() {
                l[k + 1] = l[k];
                pos[l[k + 1]] = k + 1;
            }
            l[target] = u;
            pos[u] = target;
        }
        l
    }

    fn mutate_insert(&self, rnd: &mut Mulberry32, l: &mut [usize], moves: usize, back: bool) {
        let p = self.p;
        let n = l.len();
        if n < 3 {
            return;
        }
        let mut pos = vec![0usize; n];
        for (ix, &i) in l.iter().enumerate() {
            pos[i] = ix;
        }
        for _ in 0..moves {
            let idx = (rnd.next_f64() * n as f64) as usize;
            let u = l[idx];
            let (before, after) = if back {
                (&p.succ[u], &p.pred[u])
            } else {
                (&p.pred[u], &p.succ[u])
            };
            let lo = before.iter().map(|&x| pos[x] + 1).max().unwrap_or(0);
            let hi = after.iter().map(|&x| pos[x]).min().unwrap_or(n);
            if hi <= lo + 1 {
                continue;
            }
            let target = lo + (rnd.next_f64() * (hi - lo) as f64) as usize;
            if target == idx {
                continue;
            }
            if target < idx {
                for k in (target..idx).rev() {
                    l[k + 1] = l[k];
                    pos[l[k + 1]] = k + 1;
                }
                l[target] = u;
                pos[u] = target;
            } else {
                let t_ins = target - 1;
                if t_ins == idx {
                    continue;
                }
                for k in idx..t_ins {
                    l[k] = l[k + 1];
                    pos[l[k]] = k;
                }
                l[t_ins] = u;
                pos[u] = t_ins;
            }
        }
    }

    fn decompose_window(
        &mut self,
        rnd: &mut Mulberry32,
        base: &Ind,
        prio: &Priority,
        trials: usize,
        back: bool,
    ) -> Option<Ind> {
        let p = self.p;
        let k = p.k;
        let t_mk = usize::try_from(base.mk).unwrap_or(0);
        if t_mk < 8 || !self.can_spend((p.n * 3) as u64) {
            return None;
        }
        let util = self.util_profile(base, back);
        let len = ((t_mk as f64) * (0.18 + 0.27 * rnd.next_f64())) as usize;
        let len = len.clamp(3, t_mk - 2);
        let at = if rnd.next_f64() < 0.72 {
            let mut best_a = 0;
            let mut best_u = f64::MAX;
            for _ in 0..4 {
                let c = ((rnd.next_f64() * (t_mk - len + 1) as f64) as usize).min(t_mk - len);
                let u: f64 = util[c..c + len].iter().sum();
                if u < best_u {
                    best_u = u;
                    best_a = c;
                }
            }
            best_a
        } else {
            ((rnd.next_f64() * (t_mk - len + 1) as f64) as usize).min(t_mk - len)
        };
        let (t1, t2) = (at as i64, (at + len) as i64);

        let dir_start: Vec<i64> = (0..p.n)
            .map(|i| {
                if back {
                    base.mk - base.start[i] - p.dur[i]
                } else {
                    base.start[i]
                }
            })
            .collect();

        let mut prefix = Vec::new();
        let mut window = Vec::new();
        let mut suffix = Vec::new();
        let mut group = vec![0u8; p.n];
        let mut phase = 0u8;
        for &i in &base.list {
            let s = dir_start[i];
            let g = if s < t1 {
                0
            } else if s < t2 {
                1
            } else {
                2
            };
            let g = g.max(phase);
            phase = g;
            group[i] = g;
            match g {
                0 => prefix.push(i),
                1 => window.push(i),
                _ => suffix.push(i),
            }
        }
        let m = window.len();
        if m < 4 || m >= p.n - 2 {
            return None;
        }

        let mut tail = vec![0i64; p.n];
        for &i in window.iter().rev() {
            let mut ti = 0i64;
            let after = if back { &p.pred[i] } else { &p.succ[i] };
            for &s in after {
                if group[s] == 2 {
                    ti = ti.max(base.mk - dir_start[s]);
                } else if group[s] == 1 {
                    ti = ti.max(p.dur[s] + tail[s]);
                }
            }
            tail[i] = ti;
        }

        let mut es_pref = vec![0i64; p.n];
        for &i in &window {
            let mut e = 0i64;
            let before = if back { &p.succ[i] } else { &p.pred[i] };
            for &pr in before {
                if group[pr] == 0 {
                    e = e.max(dir_start[pr] + p.dur[pr]);
                }
            }
            es_pref[i] = e;
        }

        let win_cap_t =
            (t_mk + window.iter().map(|&i| p.dur[i] as usize).sum::<usize>() + 2).min(self.horizon);
        let mut base_avail = vec![0i32; win_cap_t * k];
        for t in 0..win_cap_t {
            for r in 0..k {
                base_avail[t * k + r] = p.cap[r] as i32;
            }
        }
        for &i in &prefix {
            let d = p.dur[i];
            if d == 0 {
                continue;
            }
            let rq = &p.req[i * k..i * k + k];
            for tau in dir_start[i]..dir_start[i] + d {
                let row = &mut base_avail[tau as usize * k..tau as usize * k + k];
                row.iter_mut().zip(rq).for_each(|(a, &x)| *a -= x as i32);
            }
        }

        let mut in_deg0 = vec![0usize; p.n];
        for &i in &window {
            let before = if back { &p.succ[i] } else { &p.pred[i] };
            in_deg0[i] = before.iter().filter(|&&pr| group[pr] == 1).count();
        }

        let eval_win = |ord: &[usize], work: &mut [i32], evals: &mut u64| -> (i64, i64) {
            *evals += m as u64;
            work.copy_from_slice(&base_avail);
            let mut st = vec![0i64; p.n];
            let mut score = 0i64;
            let mut max_fin = 0i64;
            for &i in ord {
                let mut t = es_pref[i];
                let before = if back { &p.succ[i] } else { &p.pred[i] };
                for &pr in before {
                    if group[pr] == 1 {
                        t = t.max(st[pr] + p.dur[pr]);
                    }
                }
                let d = p.dur[i];
                let rq = &p.req[i * k..i * k + k];
                if d > 0 && rq.iter().any(|&x| x > 0) {
                    'scan: loop {
                        if (t + d) as usize > win_cap_t {
                            return (i64::MAX, i64::MAX);
                        }
                        for tau in (t..t + d).rev() {
                            let row = &work[tau as usize * k..tau as usize * k + k];
                            if row.iter().zip(rq).any(|(&a, &x)| i64::from(a) < x) {
                                t = tau + 1;
                                continue 'scan;
                            }
                        }
                        break;
                    }
                    for tau in t..t + d {
                        let row = &mut work[tau as usize * k..tau as usize * k + k];
                        row.iter_mut().zip(rq).for_each(|(a, &x)| *a -= x as i32);
                    }
                }
                st[i] = t;
                let fin = t + d;
                score = score.max(fin + tail[i]);
                max_fin = max_fin.max(fin);
            }
            (score, max_fin)
        };

        let mut work = vec![0i32; win_cap_t * k];
        let mut best_win = window.clone();
        let base_score = eval_win(&best_win, &mut work, &mut self.evals);
        let mut best_score = base_score;
        let mut improved_win = false;

        let mut deg = vec![0usize; p.n];
        let mut win_stale = 0usize;
        for tr in 0..trials {
            if win_stale >= 12 || !self.can_spend((m + p.n * 2) as u64) {
                break;
            }
            let cand: Vec<usize> = if tr % 2 == 0 {
                let mut c = best_win.clone();
                let mut pos = vec![0usize; p.n];
                for (ix, &u) in c.iter().enumerate() {
                    pos[u] = ix;
                }
                let mv = 1 + (rnd.next_f64() * 3.0) as usize;
                for _ in 0..mv {
                    let idx = (rnd.next_f64() * m as f64) as usize;
                    let u = c[idx];
                    let (before, after) = if back {
                        (&p.succ[u], &p.pred[u])
                    } else {
                        (&p.pred[u], &p.succ[u])
                    };
                    let lo = before
                        .iter()
                        .filter(|&&pr| group[pr] == 1)
                        .map(|&pr| pos[pr] + 1)
                        .max()
                        .unwrap_or(0);
                    let hi = after
                        .iter()
                        .filter(|&&sc| group[sc] == 1)
                        .map(|&sc| pos[sc])
                        .min()
                        .unwrap_or(m);
                    if hi <= lo + 1 {
                        continue;
                    }
                    let tgt = lo + (rnd.next_f64() * (hi - lo) as f64) as usize;
                    if tgt == idx {
                        continue;
                    }
                    if tgt < idx {
                        for q in (tgt..idx).rev() {
                            c[q + 1] = c[q];
                            pos[c[q + 1]] = q + 1;
                        }
                        c[tgt] = u;
                        pos[u] = tgt;
                    } else {
                        let ti = tgt - 1;
                        if ti == idx {
                            continue;
                        }
                        for q in idx..ti {
                            c[q] = c[q + 1];
                            pos[c[q]] = q;
                        }
                        c[ti] = u;
                        pos[u] = ti;
                    }
                }
                c
            } else {
                for &i in &window {
                    deg[i] = in_deg0[i];
                }
                let mut elig: Vec<usize> =
                    window.iter().copied().filter(|&i| deg[i] == 0).collect();
                let mut out = Vec::with_capacity(m);
                let use_tail = tr % 4 == 1;
                while !elig.is_empty() {
                    let key_of = |i: usize| {
                        if use_tail {
                            -(tail[i] + p.dur[i])
                        } else if back {
                            -(prio.es[i] + p.dur[i])
                        } else {
                            prio.lft[i]
                        }
                    };
                    let worst = elig.iter().map(|&i| key_of(i)).max().unwrap_or(0);
                    let w: Vec<f64> = elig
                        .iter()
                        .map(|&i| ((worst - key_of(i)) as f64 + 1.0).powi(2))
                        .collect();
                    let mut x = rnd.next_f64() * w.iter().sum::<f64>();
                    let mut pk = elig.len() - 1;
                    for (ix, wi) in w.iter().enumerate() {
                        if x < *wi {
                            pk = ix;
                            break;
                        }
                        x -= wi;
                    }
                    let u = elig.swap_remove(pk);
                    out.push(u);
                    let after = if back { &p.pred[u] } else { &p.succ[u] };
                    for &v in after {
                        if group[v] == 1 {
                            deg[v] -= 1;
                            if deg[v] == 0 {
                                elig.push(v);
                            }
                        }
                    }
                }
                out
            };
            let sc = eval_win(&cand, &mut work, &mut self.evals);
            if sc < best_score {
                best_score = sc;
                best_win = cand;
                improved_win = true;
                win_stale = 0;
            } else if sc == best_score && cand != best_win && rnd.next_f64() < 0.25 {
                best_win = cand;
                improved_win = true;
                win_stale += 1;
            } else {
                win_stale += 1;
            }
        }

        if !improved_win {
            return None;
        }
        let mut full = Vec::with_capacity(p.n);
        full.extend(prefix);
        full.extend(best_win);
        full.extend(suffix);
        if back {
            Some(self.decode_to_left(rnd, &full))
        } else {
            Some(self.decode_to_right(rnd, &full, false))
        }
    }

    fn insert_crowding(pop: &mut Vec<Ind>, ind: Ind, cap: usize) -> bool {
        if pop.iter().any(|x| x.mk == ind.mk && x.start == ind.start) {
            return false;
        }
        if pop.len() < cap {
            pop.push(ind);
            pop.sort_by_key(|x| x.mk);
            return true;
        }
        let worst_mk = pop[pop.len() - 1].mk;
        if ind.mk > worst_mk {
            return false;
        }
        let mut best_ix = pop.len() - 1;
        let mut best_dist = u64::MAX;
        for (ix, x) in pop.iter().enumerate().skip(1) {
            if x.mk >= ind.mk {
                let d: u64 = x
                    .start
                    .iter()
                    .zip(&ind.start)
                    .map(|(&a, &b)| a.abs_diff(b))
                    .sum();
                if d < best_dist {
                    best_dist = d;
                    best_ix = ix;
                }
            }
        }
        pop[best_ix] = ind;
        pop.sort_by_key(|x| x.mk);
        true
    }

    pub fn solve(&mut self, o: &SolverOpts) -> Solution {
        let p = self.p;
        self.evals = 0;
        let n_u64 = (p.n as u64).max(1);
        self.budget_evals = o.schedules.max(1).saturating_mul(n_u64);
        let mut rnd = Mulberry32::new(o.seed);
        let prio = Priority::compute(p, &self.order);
        let rules = [Rule::Lft, Rule::Lst, Rule::Mts, Rule::Grpw];

        let pop_n = match o.schedules {
            0..=2_000 => 20,
            2_001..=10_000 => 40,
            _ => {
                if p.n >= 90 {
                    80
                } else {
                    60
                }
            }
        };
        let mut best: Option<Ind> = None;
        let mut best_at = 0u64;
        let mut pop_l: Vec<Ind> = Vec::with_capacity(pop_n);
        let mut pop_r: Vec<Ind> = Vec::with_capacity(pop_n);

        let done = |s: &Self, b: &Option<Ind>| {
            !s.can_spend(n_u64) || b.as_ref().is_some_and(|b| b.mk <= o.target)
        };
        let mut note = |s: &Self, ind: &Ind, best: &mut Option<Ind>| {
            if best.as_ref().is_none_or(|b| ind.mk < b.mk) {
                *best = Some(ind.clone());
                best_at = s.schedules_used();
            }
        };

        let mut init_i = 0usize;
        while pop_r.len() < pop_n && !done(self, &best) && init_i < pop_n * 3 {
            let (l, use_par) = if init_i < 2 {
                let rule = if init_i == 0 { Rule::Lft } else { Rule::Lst };
                (self.greedy_rule(prio.values(rule), &prio.es), false)
            } else {
                let rule = if init_i.is_multiple_of(2) {
                    Rule::Lft
                } else {
                    rules[(init_i / 2) % rules.len()]
                };
                (self.sample(&mut rnd, prio.values(rule)), init_i % 10 < 3)
            };
            let ind_r = self.decode_to_right(&mut rnd, &l, use_par);
            note(self, &ind_r, &mut best);
            let rlist_clone = ind_r.list.clone();
            Self::insert_crowding(&mut pop_r, ind_r, pop_n);
            if pop_l.len() < pop_n && !done(self, &best) && init_i.is_multiple_of(2) {
                let ind_l = self.decode_to_left(&mut rnd, &rlist_clone);
                note(self, &ind_l, &mut best);
                Self::insert_crowding(&mut pop_l, ind_l, pop_n);
            }
            init_i += 1;
        }
        let mut fill_i = 0;
        while pop_l.len() < (pop_n / 2).max(2) && fill_i < pop_r.len() && !done(self, &best) {
            let rl = pop_r[fill_i].list.clone();
            let ind_l = self.decode_to_left(&mut rnd, &rl);
            note(self, &ind_l, &mut best);
            Self::insert_crowding(&mut pop_l, ind_l, pop_n);
            fill_i += 1;
        }

        let pick = |rnd: &mut Mulberry32, n: usize| {
            let a = (rnd.next_f64() * n as f64) as usize;
            let b = (rnd.next_f64() * n as f64) as usize;
            a.min(b)
        };

        let mut step = 0usize;
        let mut since = 0usize;
        let mut pop_best = best.as_ref().map_or(i64::MAX, |b| b.mk);
        let stall_limit = (pop_n * 12).max(300);

        while !done(self, &best) && pop_l.len() > 1 && pop_r.len() > 1 {
            step += 1;
            since += 1;

            if step % 20 == 10 && self.can_spend(n_u64 * 8) {
                let elite_n = (pop_l.len() / 5).max(1);
                let ei = (rnd.next_f64() * elite_n as f64) as usize;
                let base = pop_l[ei].clone();
                if let Some(ind_r) = self.decompose_window(&mut rnd, &base, &prio, 24, false) {
                    note(self, &ind_r, &mut best);
                    let improved = ind_r.mk < pop_best;
                    let rl = ind_r.list.clone();
                    Self::insert_crowding(&mut pop_r, ind_r, pop_n);
                    if improved && !done(self, &best) {
                        let ind_l = self.decode_to_left(&mut rnd, &rl);
                        note(self, &ind_l, &mut best);
                        Self::insert_crowding(&mut pop_l, ind_l, pop_n);
                        pop_best = best.as_ref().map_or(pop_best, |b| b.mk);
                        since = 0;
                    }
                }
                continue;
            }

            if step.is_multiple_of(20) && self.can_spend(n_u64 * 8) {
                let elite_n = (pop_r.len() / 5).max(1);
                let ei = (rnd.next_f64() * elite_n as f64) as usize;
                let base = pop_r[ei].clone();
                if let Some(ind_l) = self.decompose_window(&mut rnd, &base, &prio, 24, true) {
                    note(self, &ind_l, &mut best);
                    let improved = ind_l.mk < pop_best;
                    let fl = ind_l.list.clone();
                    Self::insert_crowding(&mut pop_l, ind_l, pop_n);
                    if improved && !done(self, &best) {
                        let ind_r = self.decode_to_right(&mut rnd, &fl, false);
                        note(self, &ind_r, &mut best);
                        Self::insert_crowding(&mut pop_r, ind_r, pop_n);
                        pop_best = best.as_ref().map_or(pop_best, |b| b.mk);
                        since = 0;
                    }
                }
                continue;
            }

            if since > stall_limit {
                let keep = (pop_n / 5).max(3);
                pop_l.truncate(keep.min(pop_l.len()));
                pop_r.truncate(keep.min(pop_r.len()));
                let mut tries = 0usize;
                while pop_r.len() < pop_n && !done(self, &best) && tries < pop_n * 2 {
                    tries += 1;
                    let rule = rules[tries % rules.len()];
                    let l = self.sample(&mut rnd, prio.values(rule));
                    let ind_r = self.decode_to_right(&mut rnd, &l, tries.is_multiple_of(4));
                    note(self, &ind_r, &mut best);
                    let rl = ind_r.list.clone();
                    Self::insert_crowding(&mut pop_r, ind_r, pop_n);
                    if pop_l.len() < pop_n && !done(self, &best) && tries.is_multiple_of(2) {
                        let ind_l = self.decode_to_left(&mut rnd, &rl);
                        note(self, &ind_l, &mut best);
                        Self::insert_crowding(&mut pop_l, ind_l, pop_n);
                    }
                }
                since = 0;
                pop_best = best.as_ref().map_or(pop_best, |b| b.mk);
                continue;
            }

            if step % 2 == 1 {
                let mut child = if step.is_multiple_of(13) && pop_l.len() >= 4 {
                    let elite_n = (pop_l.len() / 3).max(2);
                    let ai = (rnd.next_f64() * (elite_n.min(2) as f64)) as usize;
                    let mut bi = (rnd.next_f64() * elite_n as f64) as usize;
                    if bi == ai {
                        bi = (ai + 1) % elite_n;
                    }
                    let w_a = 1 + (rnd.next_u32() % 3) as i64;
                    let mut c = self.path_relink(&pop_l[ai], &pop_l[bi], w_a, false);
                    if rnd.next_f64() < 0.25 {
                        self.mutate_insert(&mut rnd, &mut c, 1, false);
                    }
                    c
                } else if rnd.next_f64() < 0.18 {
                    let elite_n = (pop_l.len() / 5).max(1);
                    let ei = (rnd.next_f64() * elite_n as f64) as usize;
                    self.bottleneck_pull(&mut rnd, &pop_l[ei], &prio, false)
                } else {
                    let mi = pick(&mut rnd, pop_l.len());
                    let mut fi = pick(&mut rnd, pop_l.len());
                    if fi == mi {
                        fi = (mi + 1) % pop_l.len();
                    }
                    let mut c = if rnd.next_f64() < 0.75 {
                        self.peak_cross(&mut rnd, &pop_l[mi], &pop_l[fi], false)
                    } else {
                        self.cross(&mut rnd, &pop_l[mi].list, &pop_l[fi].list)
                    };
                    if rnd.next_f64() < 0.35 {
                        let mv = 1 + (rnd.next_f64() * 2.0) as usize;
                        self.mutate_insert(&mut rnd, &mut c, mv, false);
                    }
                    c
                };
                if child.len() != p.n {
                    child = pop_l[0].list.clone();
                }
                let use_par = step.is_multiple_of(19);
                let ind_r = self.decode_to_right(&mut rnd, &child, use_par);
                note(self, &ind_r, &mut best);
                if ind_r.mk < pop_best {
                    pop_best = ind_r.mk;
                    since = 0;
                }
                Self::insert_crowding(&mut pop_r, ind_r, pop_n);
            } else {
                let child = if step.is_multiple_of(14) && pop_r.len() >= 4 {
                    let elite_n = (pop_r.len() / 3).max(2);
                    let ai = (rnd.next_f64() * (elite_n.min(2) as f64)) as usize;
                    let mut bi = (rnd.next_f64() * elite_n as f64) as usize;
                    if bi == ai {
                        bi = (ai + 1) % elite_n;
                    }
                    let w_a = 1 + (rnd.next_u32() % 3) as i64;
                    let mut c = self.path_relink(&pop_r[ai], &pop_r[bi], w_a, true);
                    if rnd.next_f64() < 0.25 {
                        self.mutate_insert(&mut rnd, &mut c, 1, true);
                    }
                    c
                } else if rnd.next_f64() < 0.18 {
                    let elite_n = (pop_r.len() / 5).max(1);
                    let ei = (rnd.next_f64() * elite_n as f64) as usize;
                    self.bottleneck_pull(&mut rnd, &pop_r[ei], &prio, true)
                } else {
                    let mi = pick(&mut rnd, pop_r.len());
                    let mut fi = pick(&mut rnd, pop_r.len());
                    if fi == mi {
                        fi = (mi + 1) % pop_r.len();
                    }
                    let mut c = if rnd.next_f64() < 0.75 {
                        self.peak_cross(&mut rnd, &pop_r[mi], &pop_r[fi], true)
                    } else {
                        self.cross(&mut rnd, &pop_r[mi].list, &pop_r[fi].list)
                    };
                    if rnd.next_f64() < 0.35 {
                        let mv = 1 + (rnd.next_f64() * 2.0) as usize;
                        self.mutate_insert(&mut rnd, &mut c, mv, true);
                    }
                    c
                };
                let ind_l = self.decode_to_left(&mut rnd, &child);
                note(self, &ind_l, &mut best);
                if ind_l.mk < pop_best {
                    pop_best = ind_l.mk;
                    since = 0;
                }
                Self::insert_crowding(&mut pop_l, ind_l, pop_n);
            }
        }

        let b = best.unwrap_or_else(|| Ind {
            mk: i64::MAX,
            list: Vec::new(),
            start: vec![0; p.n],
        });
        Solution {
            makespan: b.mk,
            start: b.start,
            schedules_to_best: best_at,
            schedules: self.schedules_used(),
        }
        .checked(p)
    }
}

impl Solution {
    fn checked(mut self, p: &Instance) -> Self {
        if verify(p, &self.start) != Ok(self.makespan) {
            self.makespan = i64::MAX;
        }
        self
    }
}
