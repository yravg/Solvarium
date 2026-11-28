//! Schedule-counted search. Every call of the serial schedule generation scheme (forward or backward) adds one to
//! `schedules`, and the run stops when the budget is spent: the convention of Kolisch and Hartmann's benchmark,
//! where one forward-backward improvement pass costs two schedules.
//!
//! Method (a hybrid genetic algorithm in the line of Hartmann 1998 and Valls, Ballestín and Quintanilla 2005/2008):
//! activity-list individuals decoded by the serial SGS, every decoded schedule improved by double justification,
//! regret-biased sampling on latest finish for the first population, two-point crossover, precedence-safe mutation,
//! steady-state replacement without duplicate makespan-and-list pairs.

use solvarium_core::Mulberry32;

use crate::check::verify;
use crate::sm::{Instance, topo};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SolverOpts {
    pub seed: u32,
    /// Schedules the run may generate (forward and backward SGS calls together).
    pub schedules: u64,
    /// Stop as soon as the makespan reaches this value (a proven lower bound); 0 = never.
    pub target: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Solution {
    pub makespan: i64,
    pub start: Vec<i64>,
    /// Schedules generated until the best was found.
    pub schedules_to_best: u64,
    /// Schedules generated in the run.
    pub schedules: u64,
}

/// Children without a better population best before a restart, per population member.
const STALL: usize = 4;
/// Share of children made by the peak crossover.
const PEAK: f64 = 0.5;

pub struct Solver<'a> {
    p: &'a Instance,
    rank: Vec<usize>,
    horizon: usize,
    avail: Vec<i32>,
    count: u64,
    budget: u64,
    dirty: usize,
}

#[derive(Clone)]
struct Ind {
    mk: i64,
    list: Vec<usize>,
    start: Vec<i64>,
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
        Solver {
            p,
            rank,
            horizon,
            avail,
            count: 0,
            budget: 0,
            dirty: horizon,
        }
    }

    /// Serial SGS. `back = false`: forward on the precedence network, `list` must put predecessors first; returns start
    /// times. `back = true`: the same on the reversed network (successors first); returns start times in reversed time.
    fn sgs(&mut self, list: &[usize], back: bool) -> (Vec<i64>, i64) {
        self.count += 1;
        let (p, k) = (self.p, self.p.k);
        // reset only the slots the previous schedule used (`dirty`); the rest still hold full capacity
        for t in 0..self.dirty.min(self.horizon) {
            self.avail[t * k..t * k + k]
                .iter_mut()
                .zip(&p.cap)
                .for_each(|(a, &c)| *a = c as i32);
        }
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

    /// Forward SGS, then double justification passes while the makespan falls (each pass two schedules).
    /// Tie-break keys at equal times: random among activities with a duration, topological rank (reversed for the
    /// backward list) among zero-duration ones, which sort first; so a list sorted on (time, duration > 0, key) keeps
    /// every predecessor (forward) or successor (backward) ahead.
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

    fn decode(&mut self, rnd: &mut Mulberry32, list: &[usize]) -> Ind {
        let (mut start, mut mk) = self.sgs(list, false);
        loop {
            if self.count + 2 > self.budget {
                break;
            }
            let p = self.p;
            let fin: Vec<i64> = (0..p.n).map(|i| start[i] + p.dur[i]).collect();
            let mut rl: Vec<usize> = (0..p.n).collect();
            let tie = self.ties(rnd, true);
            rl.sort_by_key(|&i| (std::cmp::Reverse(fin[i]), p.dur[i] > 0, tie[i]));
            let (rs, rmk) = self.sgs(&rl, true);
            // reversed start tau -> forward start rmk - tau - d
            let ls: Vec<i64> = (0..p.n).map(|i| rmk - rs[i] - p.dur[i]).collect();
            let mut fl: Vec<usize> = (0..p.n).collect();
            let tie = self.ties(rnd, false);
            fl.sort_by_key(|&i| (ls[i], p.dur[i] > 0, tie[i]));
            let (fs, fmk) = self.sgs(&fl, false);
            let better = fmk < mk;
            if fmk <= mk {
                start = fs;
                mk = fmk;
            }
            if !better {
                break;
            }
        }
        let mut list: Vec<usize> = (0..self.p.n).collect();
        list.sort_by(|&a, &b| {
            start[a]
                .cmp(&start[b])
                .then(self.rank[a].cmp(&self.rank[b]))
        });
        Ind { mk, list, start }
    }

    /// Regret-biased random sampling on latest finish (LFT from the critical path).
    fn sample(&self, rnd: &mut Mulberry32, lft: &[i64]) -> Vec<usize> {
        let p = self.p;
        let mut left: Vec<usize> = p.pred.iter().map(Vec::len).collect();
        let mut elig: Vec<usize> = (0..p.n).filter(|&i| left[i] == 0).collect();
        let mut out = Vec::with_capacity(p.n);
        while !elig.is_empty() {
            let worst = elig.iter().map(|&i| lft[i]).max().unwrap_or(0);
            let w: Vec<f64> = elig
                .iter()
                .map(|&i| ((worst - lft[i]) as f64 + 1.0).powi(2))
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

    /// Two-point crossover (Hartmann 1998): mother's head, father's middle, mother's tail in relative order; the child
    /// stays precedence feasible because each part keeps a feasible relative order.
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

    /// Peak crossover in the line of Valls, Ballestín and Quintanilla 2008: the mother's start times split the activities
    /// into before, inside and after her highest-utilization window; the child takes the window's activities in the
    /// mother's order and the rest in the father's. Precedence holds because the mother's schedule orders the three
    /// groups and both parents' lists are feasible inside each group.
    fn peak(&self, rnd: &mut Mulberry32, m: &Ind, f: &[usize]) -> Vec<usize> {
        let p = self.p;
        let t = usize::try_from(m.mk).unwrap_or(0);
        if t < 4 {
            return f.to_vec();
        }
        let mut util = vec![0f64; t];
        for i in 0..p.n {
            let w: f64 = (0..p.k)
                .filter(|&r| p.cap[r] > 0)
                .map(|r| p.req(i, r) as f64 / p.cap[r] as f64)
                .sum();
            for u in util
                .iter_mut()
                .skip(m.start[i] as usize)
                .take(p.dur[i] as usize)
            {
                *u += w;
            }
        }
        let len = ((t as f64) * (0.1 + 0.3 * rnd.next_f64())) as usize;
        let len = len.clamp(1, t);
        let mut sum: f64 = util[..len].iter().sum();
        let (mut best, mut at) = (sum, 0);
        for a in 1..=t - len {
            sum += util[a + len - 1] - util[a - 1];
            if sum > best {
                best = sum;
                at = a;
            }
        }
        let (t1, t2) = (at as i64, (at + len) as i64);
        let group = |i: usize| {
            if m.start[i] < t1 {
                0
            } else if m.start[i] < t2 {
                1
            } else {
                2
            }
        };
        let mut out = Vec::with_capacity(p.n);
        out.extend(f.iter().copied().filter(|&i| group(i) == 0));
        out.extend(m.list.iter().copied().filter(|&i| group(i) == 1));
        out.extend(f.iter().copied().filter(|&i| group(i) == 2));
        out
    }

    fn mutate(&self, rnd: &mut Mulberry32, l: &mut [usize], rate: f64) {
        for x in 0..l.len().saturating_sub(1) {
            if rnd.next_f64() < rate && !self.p.succ[l[x]].contains(&l[x + 1]) {
                l.swap(x, x + 1);
            }
        }
    }

    pub fn solve(&mut self, o: &SolverOpts) -> Solution {
        let p = self.p;
        self.count = 0;
        self.budget = o.schedules.max(1);
        let mut rnd = Mulberry32::new(o.seed);
        // latest finish from the critical path
        let order = topo(p).unwrap_or_else(|| (0..p.n).collect());
        let mut es = vec![0i64; p.n];
        for &i in &order {
            for &s in &p.succ[i] {
                es[s] = es[s].max(es[i] + p.dur[i]);
            }
        }
        let t = (0..p.n).map(|i| es[i] + p.dur[i]).max().unwrap_or(0);
        let mut lft = vec![t; p.n];
        for &i in order.iter().rev() {
            for &s in &p.succ[i] {
                lft[i] = lft[i].min(lft[s] - p.dur[s]);
            }
        }
        let pop_n = match self.budget {
            0..=2_000 => 30,
            2_001..=10_000 => 60,
            _ => 100,
        };
        let mut best: Option<Ind> = None;
        let mut best_at = 0;
        let mut pop: Vec<Ind> = Vec::new();
        let done = |s: &Self, b: &Option<Ind>| {
            s.count >= s.budget || b.as_ref().is_some_and(|b| b.mk <= o.target)
        };
        let mut note = |s: &Self, ind: &Ind, best: &mut Option<Ind>| {
            if best.as_ref().is_none_or(|b| ind.mk < b.mk) {
                *best = Some(ind.clone());
                best_at = s.count;
            }
        };
        while pop.len() < pop_n && !done(self, &best) {
            let l = self.sample(&mut rnd, &lft);
            let ind = self.decode(&mut rnd, &l);
            note(self, &ind, &mut best);
            pop.push(ind);
        }
        pop.sort_by_key(|x| x.mk);
        let (mut since, mut pop_best) = (0usize, pop[0].mk);
        let keep = (pop_n / 10).max(2);
        while !done(self, &best) && pop.len() > 1 {
            // restart: a stalled population keeps its best tenth and samples the rest again
            if since > STALL * pop_n {
                pop.truncate(keep);
                while pop.len() < pop_n && !done(self, &best) {
                    let l = self.sample(&mut rnd, &lft);
                    let ind = self.decode(&mut rnd, &l);
                    note(self, &ind, &mut best);
                    pop.push(ind);
                }
                pop.sort_by_key(|x| x.mk);
                since = 0;
                pop_best = pop[0].mk;
                continue;
            }
            since += 1;
            let pick = |rnd: &mut Mulberry32, n: usize| {
                let a = (rnd.next_f64() * n as f64) as usize;
                let b = (rnd.next_f64() * n as f64) as usize;
                a.min(b) // population is sorted: the lower index wins the tournament
            };
            let (mi, fi) = (pick(&mut rnd, pop.len()), pick(&mut rnd, pop.len()));
            let mut child = if rnd.next_f64() < PEAK {
                self.peak(&mut rnd, &pop[mi], &pop[fi].list)
            } else {
                self.cross(&mut rnd, &pop[mi].list, &pop[fi].list)
            };
            self.mutate(&mut rnd, &mut child, 0.05);
            let ind = self.decode(&mut rnd, &child);
            note(self, &ind, &mut best);
            let worst = pop.len() - 1;
            if ind.mk <= pop[worst].mk && !pop.iter().any(|x| x.mk == ind.mk && x.list == ind.list)
            {
                pop[worst] = ind;
                pop.sort_by_key(|x| x.mk);
                if pop[0].mk < pop_best {
                    pop_best = pop[0].mk;
                    since = 0;
                }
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
            schedules: self.count,
        }
        .checked(p)
    }
}

impl Solution {
    /// A solution leaves the solver only after the independent certificate agrees with its makespan.
    fn checked(mut self, p: &Instance) -> Self {
        if verify(p, &self.start) != Ok(self.makespan) {
            self.makespan = i64::MAX;
        }
        self
    }
}
