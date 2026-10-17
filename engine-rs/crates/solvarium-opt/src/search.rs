//! The memetic ordering search: `createOptimizer` of `app/src/engine/engine.js` on its fast path (`isFastProject`,
//! objective time), i.e. `compileFast` + `createFastOptimizer`, step for step and draw for draw.
//!
//! Regret-biased sampling seeds a population, every candidate is polished by randomized double justification, order
//! crossover and precedence-safe swaps evolve it, stalls restock it. One `Mulberry32` drives everything, the sorts go
//! through V8's sort (`solvarium_airl::timsort`) with the JS comparators, and the sampler weights use only `*` and
//! `sqrt` (RS-OPT.2), so a seed gives the JS engine's steps exactly. Orders are activity indices; the best order
//! replays through `solvarium_airl::airl` to the reported makespan (JS `buildRes` is that replay).

use std::collections::{BTreeMap, BTreeSet};
use std::rc::Rc;

use solvarium_airl::{Rule, make_order, timsort};
use solvarium_core::{Calendar, Mulberry32};
use solvarium_cpm::{LinkType, Project, pred_index, solve_cpm};

use crate::OptError;

/// `isFastProject` for a project `project_from_json` accepted: an all-week default calendar every activity uses, no
/// calendar exceptions, and only FS links without lag.
pub fn is_fast_project(p: &Project) -> bool {
    let Ok(ci) = p.cal_index(None) else {
        return false;
    };
    p.calendars[ci].week.iter().all(|&w| w)
        && !p.calendars.iter().any(Calendar::has_exceptions)
        && p.activities.iter().all(|a| {
            a.cal.as_deref().unwrap_or(&p.default_cal) == p.default_cal
                && a.preds.iter().all(|l| l.kind == LinkType::Fs && l.lag == 0)
        })
}

/// The `createOptimizer` options the fast path reads (`objective` is time).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SearchOpts {
    /// `opts.seed ?? 12`, as JavaScript's `seed >>> 0`.
    pub seed: u32,
    /// `opts.iters ?? 90000`.
    pub iters: usize,
    /// `opts.samples`; `None` = the default from the population size and `iters`.
    pub samples: Option<usize>,
    /// `opts.warmStarts`: id lists; one that is not `n` long or names an unknown id is skipped, as in JS.
    pub warm_starts: Vec<Vec<String>>,
}

impl Default for SearchOpts {
    fn default() -> Self {
        Self {
            seed: 12,
            iters: 90_000,
            samples: None,
            warm_starts: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Move {
    Sample,
    Restock,
    Cross,
    Elite,
}

impl Move {
    /// The JS `moveType`.
    pub fn name(self) -> &'static str {
        match self {
            Self::Sample => "sample",
            Self::Restock => "restock",
            Self::Cross => "cross",
            Self::Elite => "elite",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Phase {
    Sampling,
    Restocking,
    Evolving,
}

impl Phase {
    pub fn name(self) -> &'static str {
        match self {
            Self::Sampling => "sampling",
            Self::Restocking => "restocking",
            Self::Evolving => "evolving",
        }
    }
}

/// What `step()` returns (the fields the fast path fills; `b`, `i`, `j`, scores and `curOrder` follow from these).
#[derive(Debug, Clone, PartialEq)]
pub struct Step {
    /// Evaluations so far (`iter`).
    pub iter: usize,
    /// Generations without a better population head (`T`).
    pub stall: usize,
    pub move_type: Move,
    /// A random activity of the candidate's order (`a`).
    pub a: usize,
    pub makespan: i64,
    pub accepted: bool,
    pub is_best: bool,
    pub best_makespan: i64,
    pub accept_rate: f64,
}

/// An evaluated candidate: makespan, sum of finishes (tie-break) and its effective placement order.
#[derive(Debug)]
struct Cand {
    mk: i64,
    sf: i64,
    order: Vec<usize>,
}

/// `cmp(a, b) < 0`.
fn better(a: &Cand, b: &Cand) -> bool {
    a.mk < b.mk || (a.mk == b.mk && a.sf < b.sf)
}

/// A forward schedule: finishes, makespan, placement order.
struct Sched {
    f: Vec<i64>,
    mk: i64,
    order: Vec<usize>,
}

/// `compileFast`: the unit-grid network.
struct Net {
    n: usize,
    dur: Vec<i64>,
    preds: Vec<Vec<usize>>,
    succs: Vec<Vec<usize>>,
    caps: Vec<f64>,
    /// Non-zero demands (resource, units) in resource order.
    req: Vec<Vec<(usize, i64)>>,
    /// Usage days per resource (`horizon + 2`, an `Int16Array`: reads past it never conflict, writes are dropped).
    h: usize,
}

impl Net {
    /// Some `usage[k][t] + u > caps[k]` on day `t`; past the array JS reads `undefined` and the sum is NaN (no clash).
    fn clash(&self, usage: &[Vec<i16>], rq: &[(usize, i64)], t: i64) -> bool {
        let Ok(t) = usize::try_from(t) else {
            return false;
        };
        rq.iter().any(|&(k, u)| {
            usage[k]
                .get(t)
                .is_some_and(|&x| (i64::from(x) + u) as f64 > self.caps[k])
        })
    }

    fn book(usage: &mut [Vec<i16>], rq: &[(usize, i64)], s: i64, d: i64) {
        for &(k, u) in rq {
            for t in s..s + d {
                if let Some(x) = usize::try_from(t).ok().and_then(|t| usage[k].get_mut(t)) {
                    *x = (i64::from(*x) + u) as i16; // Int16Array store: modulo 2^16
                }
            }
        }
    }

    fn usage(&self) -> Vec<Vec<i16>> {
        vec![vec![0; self.h]; self.caps.len()]
    }

    /// `sgsF`: forward serial placement at the earliest resource-feasible start; an activity whose predecessors are not
    /// placed yet is deferred to the next round.
    fn sgs_f(&self, list: &[usize]) -> Sched {
        let n = self.n;
        let (mut s0, mut f) = (vec![-1i64; n], vec![0i64; n]);
        let mut usage = self.usage();
        let mut eff = Vec::with_capacity(n);
        let mut pending = list.to_vec();
        while eff.len() < n {
            let mut defer = Vec::new();
            for &i in &pending {
                if s0[i] >= 0 {
                    continue;
                }
                let (mut es, mut ready) = (0, true);
                for &q in &self.preds[i] {
                    if s0[q] < 0 {
                        ready = false;
                        break;
                    }
                    es = es.max(f[q]);
                }
                if !ready {
                    defer.push(i);
                    continue;
                }
                let (d, rq) = (self.dur[i], &self.req[i]);
                let mut s = es;
                if d > 0 && !rq.is_empty() {
                    // end-anchored scan: jump past the latest blocking day
                    while let Some(t) = (s..s + d).rev().find(|&t| self.clash(&usage, rq, t)) {
                        s = t + 1;
                    }
                    Self::book(&mut usage, rq, s, d);
                }
                s0[i] = s;
                f[i] = s + d;
                eff.push(i);
            }
            if defer.len() == pending.len() {
                break;
            }
            pending = defer;
        }
        let mk = f.iter().copied().fold(0, i64::max);
        Sched { f, mk, order: eff }
    }

    /// `justify`: right-justify (latest fit, successors first), rebuild forward from the right-justified start order,
    /// repeat while it improves; fresh random tie-breaks per pass.
    fn justify(&self, rnd: &mut Mulberry32, jit: &mut [f64], r0: Sched) -> Sched {
        let n = self.n;
        let flag = |i: usize| i64::from(self.dur[i] != 0);
        let mut best = r0;
        for _pass in 0..14 {
            for j in jit.iter_mut() {
                *j = rnd.next_f64();
            }
            let (t_end, f0) = (best.mk, &best.f);
            let mut ord_r: Vec<usize> = (0..n).collect();
            timsort::sort_by(&mut ord_r, |&a, &b| {
                if f0[b] != f0[a] {
                    f0[b] < f0[a]
                } else if flag(a) != flag(b) {
                    flag(a) < flag(b)
                } else {
                    jit[b] < jit[a]
                }
            });
            let mut s2 = vec![-1i64; n];
            let mut usage = self.usage();
            let (mut pending, mut placed) = (ord_r, 0);
            while placed < n {
                let mut defer = Vec::new();
                for &i in &pending {
                    if s2[i] >= 0 {
                        continue;
                    }
                    let (mut lf, mut ready) = (t_end, true);
                    for &x in &self.succs[i] {
                        if s2[x] < 0 {
                            ready = false;
                            break;
                        }
                        lf = lf.min(s2[x]);
                    }
                    if !ready {
                        defer.push(i);
                        continue;
                    }
                    let (d, rq) = (self.dur[i], &self.req[i]);
                    let mut s = lf - d;
                    if d > 0 && !rq.is_empty() {
                        // latest fit: move left past the earliest blocking day, never before day 0
                        loop {
                            if s < 0 {
                                s = 0;
                                break;
                            }
                            match (s..s + d).find(|&t| self.clash(&usage, rq, t)) {
                                Some(t) => s = t - d,
                                None => break,
                            }
                        }
                        Self::book(&mut usage, rq, s, d);
                    } else if s < 0 {
                        s = 0;
                    }
                    s2[i] = s;
                    placed += 1;
                }
                if defer.len() == pending.len() {
                    break;
                }
                pending = defer;
            }
            for j in jit.iter_mut() {
                *j = rnd.next_f64();
            }
            let mut ord_l: Vec<usize> = (0..n).collect();
            timsort::sort_by(&mut ord_l, |&a, &b| {
                if s2[a] != s2[b] {
                    s2[a] < s2[b]
                } else if flag(a) != flag(b) {
                    flag(a) < flag(b)
                } else {
                    jit[a] < jit[b]
                }
            });
            let f = self.sgs_f(&ord_l);
            if f.mk < best.mk {
                best = f;
                continue;
            }
            if f.mk == best.mk {
                best = f;
            }
            break;
        }
        best
    }

    /// `sampleOrder`: regret-biased random topological order; weight regret^alpha with alpha in quarter steps.
    fn sample_order(&self, rnd: &mut Mulberry32, alpha: f64, key: &[f64]) -> Vec<usize> {
        let n = self.n;
        let a4 = (alpha * 4.0).round() as i64;
        let (ip, half, quarter) = (a4 >> 2, a4 & 2 != 0, a4 & 1 != 0);
        let mut npred: Vec<usize> = self.preds.iter().map(Vec::len).collect();
        let mut elig: Vec<usize> = (0..n).filter(|&i| npred[i] == 0).collect();
        let mut order = Vec::with_capacity(n);
        while order.len() < n && !elig.is_empty() {
            let mx = elig.iter().fold(f64::NEG_INFINITY, |m, &i| m.max(key[i]));
            let mut tot = 0.0;
            let w: Vec<f64> = elig
                .iter()
                .map(|&i| {
                    let x = mx - key[i] + 1.0;
                    let mut v = 1.0;
                    for _ in 0..ip {
                        v *= x;
                    }
                    if half {
                        v *= x.sqrt();
                    }
                    if quarter {
                        v *= x.sqrt().sqrt();
                    }
                    tot += v;
                    v
                })
                .collect();
            let mut r = rnd.next_f64() * tot;
            let mut pick = elig.len() - 1;
            for (q, &wq) in w.iter().enumerate() {
                r -= wq;
                if r <= 0.0 {
                    pick = q;
                    break;
                }
            }
            let act = elig.remove(pick);
            order.push(act);
            for &s in &self.succs[act] {
                npred[s] -= 1;
                if npred[s] == 0 {
                    elig.push(s);
                }
            }
        }
        order
    }

    /// Two-point order crossover (precedence-preserving).
    fn crossover(&self, rnd: &mut Mulberry32, mom: &[usize], dad: &[usize]) -> Vec<usize> {
        let n = self.n;
        let mut q1 = floor_mul(rnd, n);
        let mut q2 = floor_mul(rnd, n);
        if q1 > q2 {
            std::mem::swap(&mut q1, &mut q2);
        }
        let mut child = mom[..q1].to_vec();
        let mut in_c = vec![false; n];
        for &g in &child {
            in_c[g] = true;
        }
        for &g in dad {
            if child.len() >= q2 {
                break;
            }
            if !in_c[g] {
                child.push(g);
                in_c[g] = true;
            }
        }
        for &g in mom {
            if !in_c[g] {
                child.push(g);
                in_c[g] = true;
            }
        }
        child
    }

    /// Adjacent swaps that never invert a precedence.
    fn mutate(&self, rnd: &mut Mulberry32, ord: &[usize], pm: f64) -> Vec<usize> {
        let mut o = ord.to_vec();
        for i in 0..self.n - 1 {
            if rnd.next_f64() < pm && !self.preds[o[i + 1]].contains(&o[i]) {
                o.swap(i, i + 1);
            }
        }
        o
    }
}

/// `Math.floor(rnd() * n)`.
fn floor_mul(rnd: &mut Mulberry32, n: usize) -> usize {
    (rnd.next_f64() * n as f64).floor() as usize
}

/// A running search (`createOptimizer(project, { objective: 'time', ... })` with `fast: true`). Call `step` while
/// `iter() < total()`.
pub struct Search {
    net: Net,
    keys: [Vec<f64>; 3],
    rnd: Mulberry32,
    jit: Vec<f64>,
    rule_seeds: Vec<Vec<usize>>,
    pop_n: usize,
    keep: usize,
    samples: usize,
    total: usize,
    evals: usize,
    pop: Vec<Rc<Cand>>,
    best: Rc<Cand>,
    last: Rc<Cand>,
    gen_: usize,
    stall: usize,
    restock: usize,
    gen_best_mk: i64,
    kids: Vec<Rc<Cand>>,
    kids_total: usize,
    kids_accepted: usize,
}

impl Search {
    /// The optimiser after its construction evaluations (the LST order, then each usable warm start). A project off the
    /// fast path, an empty one, one whose days could leave the `Int32Array` range, and a usable warm start that repeats an
    /// id are `OptError::Unsupported`; a cycle is the CPM error JS throws.
    pub fn new(p: &Project, opts: &SearchOpts) -> Result<Self, OptError> {
        let unsupported = |why: &str| Err(OptError::Unsupported(why.into()));
        if !is_fast_project(p) {
            return unsupported(
                "not the fast search path (a link other than FS without lag, a calendar exception, a non-working weekday or a second calendar)",
            );
        }
        let n = p.activities.len();
        if n == 0 {
            return unsupported("no activities");
        }
        let span = p
            .activities
            .iter()
            .map(|a| a.dur.unsigned_abs())
            .sum::<u64>();
        if u64::try_from(p.horizon)
            .ok()
            .and_then(|h| span.checked_mul(2).and_then(|s| s.checked_add(h + 2)))
            .is_none_or(|x| x > i32::MAX as u64)
        {
            return unsupported("durations beyond the Int32Array range");
        }
        let cpm = solve_cpm(p)?;
        let preds: Vec<Vec<usize>> = pred_index(&p.activities)
            .into_iter()
            .map(|ps| ps.into_iter().flatten().collect())
            .collect();
        let mut succs = vec![Vec::new(); n];
        for (i, ps) in preds.iter().enumerate() {
            for &q in ps {
                succs[q].push(i);
            }
        }
        let req = p
            .activities
            .iter()
            .map(|a| {
                p.resources
                    .iter()
                    .enumerate()
                    .filter_map(|(k, r)| {
                        let u = a.req.iter().find(|(id, _)| *id == r.id).map_or(0, |x| x.1);
                        (u != 0).then_some((k, u))
                    })
                    .collect()
            })
            .collect();
        let net = Net {
            n,
            dur: p.activities.iter().map(|a| a.dur).collect(),
            preds,
            succs,
            caps: p.resources.iter().map(|r| r.cap).collect(),
            req,
            h: usize::try_from(p.horizon).unwrap_or(0) + 2,
        };
        let as_f = |v: &[i64]| v.iter().map(|&x| x as f64).collect::<Vec<_>>();
        let keys = [as_f(&cpm.ls), as_f(&cpm.lf), as_f(&cpm.tf)];
        let pop_n = n.clamp(40, 140);
        let keep = (pop_n >> 3).clamp(4, 12);
        let iters = opts.iters;
        let samples = opts
            .samples
            .unwrap_or_else(|| (pop_n * 2).max(1500.min((iters as f64 * 0.05).round() as usize)))
            .min(iters)
            .max(3);
        let rule_seeds = [Rule::Lst, Rule::Lft, Rule::Slk]
            .into_iter()
            .map(|r| make_order(p, r, 1))
            .collect::<Result<Vec<_>, _>>()?;
        let ids: BTreeMap<&str, usize> = p
            .activities
            .iter()
            .enumerate()
            .map(|(i, a)| (a.id.as_str(), i))
            .collect();
        let mut warm = Vec::new();
        for w in &opts.warm_starts {
            if w.len() != n {
                continue;
            }
            let Some(ix) = w
                .iter()
                .map(|id| ids.get(id.as_str()).copied())
                .collect::<Option<Vec<_>>>()
            else {
                continue;
            };
            if ix.iter().collect::<BTreeSet<_>>().len() != n {
                return unsupported("a warm start repeats an activity");
            }
            warm.push(ix);
        }
        // best = null in JS: any candidate beats it, strictly
        let none = Rc::new(Cand {
            mk: i64::MAX,
            sf: i64::MAX,
            order: Vec::new(),
        });
        let mut s = Self {
            net,
            keys,
            rnd: Mulberry32::new(opts.seed),
            jit: vec![0.0; n],
            rule_seeds,
            pop_n,
            keep,
            samples,
            total: samples + iters,
            evals: 0,
            pop: Vec::new(),
            best: Rc::clone(&none),
            last: none,
            gen_: 0,
            stall: 0,
            restock: 0,
            gen_best_mk: i64::MAX,
            kids: Vec::new(),
            kids_total: 0,
            kids_accepted: 0,
        };
        // eval #1 (the LST order) at construction, then the warm starts
        let lst = s.rule_seeds[0].clone();
        for ix in std::iter::once(&lst).chain(&warm) {
            let e = s.eval(ix);
            s.pop.push(Rc::clone(&e));
            s.take_best(&e);
            s.last = e;
        }
        Ok(s)
    }

    /// `takeBest`: true when `e` is the new best with a strictly shorter makespan.
    fn take_best(&mut self, e: &Rc<Cand>) -> bool {
        if !better(e, &self.best) {
            return false;
        }
        let strict = e.mk < self.best.mk;
        self.best = Rc::clone(e);
        strict
    }

    fn eval(&mut self, list: &[usize]) -> Rc<Cand> {
        self.evals += 1;
        let j = self
            .net
            .justify(&mut self.rnd, &mut self.jit, self.net.sgs_f(list));
        Rc::new(Cand {
            mk: j.mk,
            sf: j.f.iter().sum(),
            order: j.order,
        })
    }

    /// `pop.sort(cmp)` through V8's sort.
    fn sort_pop(&mut self) {
        let mut ix: Vec<usize> = (0..self.pop.len()).collect();
        let pop = &self.pop;
        timsort::sort_by(&mut ix, |&a, &b| better(&pop[a], &pop[b]));
        self.pop = ix.into_iter().map(|i| Rc::clone(&self.pop[i])).collect();
    }

    /// `mergePop`: sort, drop repeated (makespan, sum of finishes), keep the first `POP`.
    fn merge_pop(&mut self, extra: Vec<Rc<Cand>>) {
        self.pop.extend(extra);
        self.sort_pop();
        let mut seen = BTreeSet::new();
        let mut np = Vec::new();
        for c in &self.pop {
            if seen.insert((c.mk, c.sf)) {
                np.push(Rc::clone(c));
            }
            if np.len() >= self.pop_n {
                break;
            }
        }
        self.pop = np;
    }

    fn sampled(&mut self, spread: f64) -> Rc<Cand> {
        let alpha = 1.0 + self.rnd.next_f64() * spread;
        let k = floor_mul(&mut self.rnd, 3);
        let order = self.net.sample_order(&mut self.rnd, alpha, &self.keys[k]);
        self.eval(&order)
    }

    /// One evaluation (`step()`).
    pub fn step(&mut self) -> Step {
        let (e, move_type);
        let mut accepted = true;
        if self.evals < self.samples {
            move_type = Move::Sample;
            e = if self.evals < self.rule_seeds.len() {
                let seed = self.rule_seeds[self.evals].clone();
                self.eval(&seed)
            } else {
                self.sampled(3.0)
            };
            self.pop.push(Rc::clone(&e));
            if self.evals >= self.samples {
                self.merge_pop(Vec::new());
                self.gen_best_mk = self.pop[0].mk;
            }
        } else if self.restock > 0 {
            move_type = Move::Restock;
            e = self.sampled(2.5);
            let len = self.pop.len();
            let slot = self.keep + (self.restock - 1) % len.saturating_sub(self.keep).max(1);
            if len > self.keep {
                self.pop[slot] = Rc::clone(&e);
            } else {
                self.pop.push(Rc::clone(&e));
            }
            self.restock -= 1;
            if self.restock == 0 {
                self.sort_pop();
                self.gen_best_mk = self.pop[0].mk;
            }
        } else {
            self.kids_total += 1;
            let len = self.pop.len();
            if self.kids.len() < self.pop_n >> 1 {
                move_type = Move::Cross;
                let half = len.min(self.pop_n.div_ceil(2)).max(1);
                let mom = Rc::clone(&self.pop[floor_mul(&mut self.rnd, half)]);
                let dad = Rc::clone(&self.pop[floor_mul(&mut self.rnd, len)]);
                let child = self.net.crossover(&mut self.rnd, &mom.order, &dad.order);
                let child = self.net.mutate(&mut self.rnd, &child, 0.06);
                e = self.eval(&child);
            } else {
                move_type = Move::Elite;
                let elite = Rc::clone(&self.pop[floor_mul(&mut self.rnd, self.keep.min(len))]);
                let child = self.net.mutate(&mut self.rnd, &elite.order, 0.02);
                e = self.eval(&child);
            }
            accepted = len < self.pop_n || self.pop.last().is_some_and(|w| better(&e, w));
            if accepted {
                self.kids_accepted += 1;
            }
            self.kids.push(Rc::clone(&e));
            if self.kids.len() >= (self.pop_n >> 1) + 8 {
                let kids = std::mem::take(&mut self.kids);
                self.merge_pop(kids);
                self.gen_ += 1;
                if self.pop[0].mk < self.gen_best_mk {
                    self.gen_best_mk = self.pop[0].mk;
                    self.stall = 0;
                } else {
                    self.stall += 1;
                }
                if self.stall > 60 {
                    self.restock = self.pop.len().saturating_sub(self.keep);
                    self.stall = 0;
                }
            }
        }
        let is_best = self.take_best(&e);
        let a = e.order[floor_mul(&mut self.rnd, self.net.n)];
        let step = Step {
            iter: self.evals,
            stall: self.stall,
            move_type,
            a,
            makespan: e.mk,
            accepted,
            is_best,
            best_makespan: self.best.mk,
            accept_rate: if self.kids_total > 0 {
                self.kids_accepted as f64 / self.kids_total as f64
            } else {
                1.0
            },
        };
        self.last = e;
        step
    }

    /// Steps the full run takes the evaluation count to (`total`).
    pub fn total(&self) -> usize {
        self.total
    }

    /// Evaluations so far (`iter`).
    pub fn iter(&self) -> usize {
        self.evals
    }

    pub fn generation(&self) -> usize {
        self.gen_
    }

    /// `T`.
    pub fn stall(&self) -> usize {
        self.stall
    }

    pub fn phase(&self) -> Phase {
        if self.evals < self.samples {
            Phase::Sampling
        } else if self.restock > 0 {
            Phase::Restocking
        } else {
            Phase::Evolving
        }
    }

    /// The best candidate's makespan (`best.score`) and placement order (`best.order`).
    pub fn best(&self) -> (i64, &[usize]) {
        (self.best.mk, &self.best.order)
    }

    /// The last evaluated candidate's placement order (`cur.order`).
    pub fn cur_order(&self) -> &[usize] {
        &self.last.order
    }
}
