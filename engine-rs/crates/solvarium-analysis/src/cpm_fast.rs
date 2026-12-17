//! Allocation-free CSR day-grid CPM kernel matching `app/src/analysis/risk/cpmKernel.js`
//! and `app/src/engine/engine.js` `solveCPM`.
//!
//! Precomputes topological order, CSR predecessor/successor lists, calendar working-day
//! tables, status, and constraints once; `solve()` mutates preallocated `Vec` buffers in
//! place with zero heap allocations per call.

use std::collections::{HashMap, VecDeque};

use solvarium_core::Calendar;

use crate::model::{ActivityStatus, AnalysisProject};

/// Compiled day-grid CPM kernel.
#[derive(Debug, Clone)]
pub struct FastCpmKernel {
    pub n: usize,
    pub data_date: i32,
    pub default_cal_idx: usize,
    pub cals: Vec<Calendar>,
    pub order: Vec<usize>,
    pub cal_of: Vec<usize>,
    pub status: Vec<u8>,
    pub s0: Vec<i32>,
    pub has_fin: Vec<u8>,
    pub act_fin: Vec<i32>,
    pub base_dur: Vec<i32>,
    pub base_rem: Vec<i32>,
    pub c_off: Vec<usize>,
    pub c_type: Vec<i8>,
    pub c_day: Vec<i32>,
    pub allow_neg: bool,
    // Predecessor CSR
    pub p_s: Vec<usize>,
    pub p_a: Vec<usize>,
    pub p_t: Vec<u8>,
    pub p_l: Vec<i32>,
    // Successor CSR (unfinished successors only, matching cpmKernel.js)
    pub s_s: Vec<usize>,
    pub s_a: Vec<usize>,
    pub s_t: Vec<u8>,
    pub s_l: Vec<i32>,
    // Reusable solve buffers
    pub es: Vec<i32>,
    pub ef: Vec<i32>,
    pub s: Vec<i32>,
    pub f: Vec<i32>,
    pub ls: Vec<i32>,
    pub lf: Vec<i32>,
    pub rls: Vec<i32>,
    pub rs: Vec<i32>,
    pub rem_d: Vec<i32>,
    pub tf: Vec<i32>,
    pub crit: Vec<u8>,
    pub makespan: i32,
    pub makespan_wd: i32,
}

/// Working days of `cal` strictly before `t` (extrapolating 1:1 outside `[0, horizon + 1]`).
#[inline]
#[must_use]
pub fn wd_at(cal: &Calendar, t: i32) -> i32 {
    if t < 0 {
        return t;
    }
    let h = cal.horizon + 1;
    if t > h {
        cal.idx_before.last().copied().unwrap_or(0) + (t - h)
    } else {
        cal.idx_before.get(t as usize).copied().unwrap_or(0)
    }
}

/// Working days between `a` and `b` (`a <= b`), matching `engine.js` `wdBetween`.
#[inline]
#[must_use]
pub fn wd_between(cal: &Calendar, a: i32, b: i32) -> i32 {
    if b <= a {
        return 0;
    }
    (wd_at(cal, b) - wd_at(cal, a)).max(0)
}

/// Signed working days from `a` to `b`, matching `quality/schedule.js` `signedWd`.
#[inline]
#[must_use]
pub fn signed_wd(cal: &Calendar, a: i32, b: i32) -> i32 {
    if b >= a {
        wd_between(cal, a, b)
    } else {
        -wd_between(cal, b, a)
    }
}

#[inline]
pub fn add_work(cal: &Calendar, s: i32, d: i32) -> i32 {
    if d <= 0 {
        return s;
    }
    let h = cal.horizon;
    let clamped = s.clamp(0, h) as usize;
    let i = cal.first_idx_at_or_after.get(clamped).copied().unwrap_or(0) as isize;
    let k = i + d as isize - 1;
    if k < 0 || (k as usize) >= cal.work_list.len() {
        h + 1
    } else {
        cal.work_list[k as usize] + 1
    }
}

#[inline]
pub fn snap_start(cal: &Calendar, s: i32, d: i32) -> i32 {
    if d <= 0 {
        return s;
    }
    let h = cal.horizon;
    let clamped = s.clamp(0, h) as usize;
    let i = cal.first_idx_at_or_after.get(clamped).copied().unwrap_or(0) as usize;
    if i < cal.work_list.len() {
        cal.work_list[i]
    } else {
        h + 1
    }
}

#[inline]
pub fn min_start_for_finish(cal: &Calendar, target: i32, d: i32) -> i32 {
    if d <= 0 {
        return target;
    }
    let wl = &cal.work_list;
    if wl.is_empty() {
        return cal.horizon + 1;
    }
    let j = wl.partition_point(|&w| w + 1 < target);
    if j >= wl.len() {
        return cal.horizon + 1;
    }
    let i = (j as isize - d as isize + 1).max(0) as usize;
    wl[i]
}

#[inline]
pub fn max_start_for_finish(cal: &Calendar, target: i32, d: i32) -> i32 {
    if d <= 0 {
        return target;
    }
    let wl = &cal.work_list;
    if wl.is_empty() {
        return -1;
    }
    let upper = wl.partition_point(|&w| w < target);
    if upper == 0 {
        return -1;
    }
    let j = upper - 1;
    let i = j as isize - d as isize + 1;
    if i < 0 { -1 } else { wl[i as usize] }
}

#[inline]
pub fn advance_work(cal: &Calendar, t: i32, lag: i32) -> i32 {
    if lag == 0 {
        return t;
    }
    let h = cal.horizon;
    if lag > 0 {
        let clamped = t.clamp(0, h) as usize;
        let i = cal.first_idx_at_or_after.get(clamped).copied().unwrap_or(0) as isize;
        let k = i + lag as isize - 1;
        if k < 0 || (k as usize) >= cal.work_list.len() {
            h + 1
        } else {
            cal.work_list[k as usize] + 1
        }
    } else {
        let clamped = t.clamp(0, h + 1) as usize;
        let i = cal.idx_before.get(clamped).copied().unwrap_or(0) as isize;
        let k = i + lag as isize;
        if k < 0 {
            0
        } else {
            cal.work_list.get(k as usize).copied().unwrap_or(0)
        }
    }
}

#[inline]
fn advance_work_neg(cal: &Calendar, t: i32, lag: i32) -> i32 {
    if lag == 0 {
        return t;
    }
    if t >= 0 && lag > 0 {
        return advance_work(cal, t, lag);
    }
    let h = cal.horizon;
    let i = if t < 0 {
        t as isize
    } else {
        let clamped = t.min(h + 1) as usize;
        cal.idx_before.get(clamped).copied().unwrap_or(0) as isize
    };
    if lag > 0 {
        let k = i + lag as isize - 1;
        if k < 0 {
            (k + 1) as i32
        } else if (k as usize) >= cal.work_list.len() {
            h + 1
        } else {
            cal.work_list[k as usize] + 1
        }
    } else {
        let k = i + lag as isize;
        if k < 0 {
            k as i32
        } else {
            cal.work_list.get(k as usize).copied().unwrap_or(h + 1)
        }
    }
}

#[inline]
fn add_work_neg(cal: &Calendar, s: i32, d: i32) -> i32 {
    if d <= 0 || s >= 0 {
        return add_work(cal, s, d);
    }
    let k = s as isize + d as isize - 1;
    if k < 0 {
        (k + 1) as i32
    } else if (k as usize) >= cal.work_list.len() {
        cal.horizon + 1
    } else {
        cal.work_list[k as usize] + 1
    }
}

#[inline]
fn ls_from_lf(cal: &Calendar, lf: i32, d: i32) -> i32 {
    if d <= 0 {
        return lf;
    }
    let r = max_start_for_finish(cal, lf, d);
    if r < 0 { lf - d } else { r }
}

impl FastCpmKernel {
    /// Compile an `AnalysisProject` into a reusable `FastCpmKernel`.
    /// If `override_horizon` is `Some(h)`, calendars are built at horizon `h`.
    pub fn build(project: &AnalysisProject, override_horizon: Option<i32>) -> Result<Self, String> {
        let n = project.activities.len();
        let mut cal_map: HashMap<&str, usize> = HashMap::with_capacity(project.calendars.len() + 1);
        let mut cals: Vec<Calendar> = Vec::with_capacity(project.calendars.len().max(1));
        for c in &project.calendars {
            let h = override_horizon.unwrap_or(c.horizon.max(project.horizon));
            let idx = cals.len();
            cal_map.insert(c.id.as_str(), idx);
            cals.push(c.build_with_horizon(h));
        }
        if cals.is_empty() {
            let h = override_horizon.unwrap_or(project.horizon.max(365));
            cal_map.insert(project.default_cal.as_str(), 0);
            cals.push(Calendar::new(
                &project.default_cal,
                "Default 5d",
                [true, true, true, true, true, false, false],
                0,
                h,
            ));
        }
        let default_cal_idx = cal_map
            .get(project.default_cal.as_str())
            .copied()
            .unwrap_or(0);

        let mut id_to_idx: HashMap<&str, usize> = HashMap::with_capacity(n);
        for (i, a) in project.activities.iter().enumerate() {
            id_to_idx.insert(a.id.as_str(), i);
        }

        // Build predecessor CSR + indegree for Kahn topological sort
        let mut p_s = Vec::with_capacity(n + 1);
        let mut p_a = Vec::new();
        let mut p_t = Vec::new();
        let mut p_l = Vec::new();
        let mut indeg = vec![0usize; n];
        let mut succ_all: Vec<Vec<usize>> = vec![Vec::new(); n];

        for (i, a) in project.activities.iter().enumerate() {
            p_s.push(p_a.len());
            for link in &a.preds {
                if let Some(&pred_idx) = id_to_idx.get(link.id.as_str()) {
                    p_a.push(pred_idx);
                    p_t.push(link.kind.to_u8());
                    p_l.push(link.lag);
                    indeg[i] += 1;
                    succ_all[pred_idx].push(i);
                }
            }
        }
        p_s.push(p_a.len());

        // Kahn's topological order (preserving activity index order among ready nodes)
        let mut q = VecDeque::with_capacity(n);
        for (i, &deg) in indeg.iter().enumerate() {
            if deg == 0 {
                q.push_back(i);
            }
        }
        let mut order = Vec::with_capacity(n);
        while let Some(u) = q.pop_front() {
            order.push(u);
            for &v in &succ_all[u] {
                indeg[v] -= 1;
                if indeg[v] == 0 {
                    q.push_back(v);
                }
            }
        }
        if order.len() != n {
            return Err("precedence loop detected".to_owned());
        }

        let dd = project.data_date;
        let mut cal_of = Vec::with_capacity(n);
        let mut status = Vec::with_capacity(n);
        let mut s0 = Vec::with_capacity(n);
        let mut has_fin = Vec::with_capacity(n);
        let mut act_fin = Vec::with_capacity(n);
        let mut base_dur = Vec::with_capacity(n);
        let mut base_rem = Vec::with_capacity(n);
        let mut c_off = Vec::with_capacity(n + 1);
        let mut c_type = Vec::new();
        let mut c_day = Vec::new();
        let mut allow_neg = false;

        for a in &project.activities {
            let ci = a
                .cal
                .as_deref()
                .and_then(|k| cal_map.get(k).copied())
                .unwrap_or(default_cal_idx);
            cal_of.push(ci);
            status.push(a.status.to_u8());
            s0.push(a.act_start.unwrap_or(dd));
            if let Some(af) = a.act_finish {
                has_fin.push(1);
                act_fin.push(af);
            } else {
                has_fin.push(0);
                act_fin.push(0);
            }
            base_dur.push(a.dur);
            base_rem.push(match a.status {
                ActivityStatus::Active => a.remain.unwrap_or(-1),
                _ => -1,
            });
            c_off.push(c_type.len());
            for c in [a.cstr.as_ref(), a.cstr2.as_ref()].into_iter().flatten() {
                let code = c.code();
                if code != 0 {
                    c_type.push(code);
                    c_day.push(c.day.unwrap_or(0));
                    allow_neg = true;
                }
            }
        }
        c_off.push(c_type.len());

        // Successor CSR (unfinished successors only, matching cpmKernel.js skipLate)
        let mut s_s = vec![0usize; n + 1];
        for i in 0..n {
            if status[i] != 2 {
                for k in p_s[i]..p_s[i + 1] {
                    s_s[p_a[k] + 1] += 1;
                }
            }
        }
        for i in 0..n {
            s_s[i + 1] += s_s[i];
        }
        let m_s = s_s[n];
        let mut s_a = vec![0usize; m_s];
        let mut s_t = vec![0u8; m_s];
        let mut s_l = vec![0i32; m_s];
        let mut fill = s_s[..n].to_vec();
        for i in 0..n {
            if status[i] != 2 {
                for k in p_s[i]..p_s[i + 1] {
                    let pred = p_a[k];
                    let pos = fill[pred];
                    fill[pred] += 1;
                    s_a[pos] = i;
                    s_t[pos] = p_t[k];
                    s_l[pos] = p_l[k];
                }
            }
        }

        Ok(Self {
            n,
            data_date: dd,
            default_cal_idx,
            cals,
            order,
            cal_of,
            status,
            s0,
            has_fin,
            act_fin,
            base_dur,
            base_rem,
            c_off,
            c_type,
            c_day,
            allow_neg,
            p_s,
            p_a,
            p_t,
            p_l,
            s_s,
            s_a,
            s_t,
            s_l,
            es: vec![0; n],
            ef: vec![0; n],
            s: vec![0; n],
            f: vec![0; n],
            ls: vec![0; n],
            lf: vec![0; n],
            rls: vec![0; n],
            rs: vec![0; n],
            rem_d: vec![0; n],
            tf: vec![0; n],
            crit: vec![0; n],
            makespan: 0,
            makespan_wd: 0,
        })
    }

    /// Solve with the project's base durations and remaining durations.
    pub fn solve_base(&mut self) {
        let d = self.base_dur.clone();
        let r = self.base_rem.clone();
        self.solve(&d, &r);
    }

    /// Solve in-place with custom durations `d` and remaining durations `rem` (`-1` = use `d[i]`).
    /// Performs ZERO heap allocations.
    pub fn solve(&mut self, d_in: &[i32], rem_in: &[i32]) {
        let n = self.n;
        let dd = self.data_date;
        let mut makespan = 0i32;

        // Forward pass
        for q in 0..n {
            let i = self.order[q];
            let st = self.status[i];
            let c = &self.cals[self.cal_of[i]];
            let d = d_in[i];

            if st == 2 {
                let s = self.s0[i];
                let mut f = if self.has_fin[i] != 0 {
                    self.act_fin[i]
                } else {
                    add_work(c, s, d)
                };
                if f < s {
                    f = s;
                }
                self.es[i] = s;
                self.ef[i] = f;
                self.s[i] = s;
                self.f[i] = f;
                self.rs[i] = s;
                self.rem_d[i] = 0;
                if f > makespan {
                    makespan = f;
                }
                continue;
            }

            let mut rem = d;
            if st == 1 {
                let r = rem_in[i];
                rem = if r >= 0 { r } else { d }.max(0);
            }

            let mut logic = 0i32;
            for k in self.p_s[i]..self.p_s[i + 1] {
                let p = self.p_a[k];
                let t = self.p_t[k];
                let lag = self.p_l[k];
                let cp = &self.cals[self.cal_of[p]];
                let v = match t {
                    0 => advance_work(cp, self.ef[p], lag),
                    1 => advance_work(cp, self.es[p], lag),
                    2 => min_start_for_finish(c, advance_work(cp, self.ef[p], lag), rem),
                    _ => min_start_for_finish(c, advance_work(cp, self.es[p], lag), rem),
                };
                if v > logic {
                    logic = v;
                }
            }

            if st == 1 {
                let s = self.s0[i];
                let mut rs = dd.max(logic);
                if s > rs {
                    rs = s;
                }
                let ef = if rem > 0 { add_work(c, rs, rem) } else { rs };
                self.es[i] = s;
                self.s[i] = s;
                self.rs[i] = rs;
                self.rem_d[i] = rem;
                self.ef[i] = ef;
                self.f[i] = ef;
                if ef > makespan {
                    makespan = ef;
                }
                continue;
            }

            let mut es = dd.max(logic);
            let mut fixed = false;
            let mut ef_fixed = 0i32;
            for k in self.c_off[i]..self.c_off[i + 1] {
                let day = self.c_day[k];
                match self.c_type[k] {
                    1 | 2 => {
                        if day > es {
                            es = day;
                        }
                    }
                    3 | 4 => {
                        let v = if d > 0 {
                            min_start_for_finish(c, day, d)
                        } else {
                            day
                        };
                        if v > es {
                            es = v;
                        }
                    }
                    5 => {
                        es = day;
                    }
                    6 => {
                        es = if d > 0 {
                            min_start_for_finish(c, day, d)
                        } else {
                            day
                        };
                        fixed = true;
                        ef_fixed = day;
                    }
                    _ => {}
                }
            }
            let ef = if fixed { ef_fixed } else { add_work(c, es, d) };
            self.es[i] = es;
            self.ef[i] = ef;
            self.s[i] = if d > 0 { snap_start(c, es, d) } else { es };
            self.f[i] = ef;
            self.rs[i] = self.s[i];
            self.rem_d[i] = d;
            if ef > makespan {
                makespan = ef;
            }
        }

        self.makespan = makespan;
        self.makespan_wd = wd_between(&self.cals[self.default_cal_idx], 0, makespan);

        // Backward pass
        let allow_neg = self.allow_neg;
        for q in (0..n).rev() {
            let i = self.order[q];
            let st = self.status[i];
            if st == 2 {
                self.ls[i] = self.es[i];
                self.lf[i] = self.ef[i];
                self.rls[i] = self.es[i];
                self.tf[i] = 0;
                self.crit[i] = 0;
                continue;
            }
            let c = &self.cals[self.cal_of[i]];
            let d = if st == 1 { self.rem_d[i] } else { d_in[i] };
            let mut lf = makespan;

            for k in self.s_s[i]..self.s_s[i + 1] {
                let s = self.s_a[k];
                let t = self.s_t[k];
                let lag = -self.s_l[k];
                let s_ls = if self.status[s] == 1 {
                    self.rls[s]
                } else {
                    self.ls[s]
                };
                let adv = |t_val: i32, lg: i32| {
                    if allow_neg {
                        advance_work_neg(c, t_val, lg)
                    } else {
                        advance_work(c, t_val, lg)
                    }
                };
                let add = |s_val: i32, dur: i32| {
                    if allow_neg {
                        add_work_neg(c, s_val, dur)
                    } else {
                        add_work(c, s_val, dur)
                    }
                };
                let v = match t {
                    0 => adv(s_ls, lag),
                    1 => add(adv(s_ls, lag), d),
                    2 => adv(self.lf[s], lag),
                    _ => add(adv(self.lf[s], lag), d),
                };
                if v < lf {
                    lf = v;
                }
            }

            if st == 1 {
                self.lf[i] = lf;
                self.rls[i] = ls_from_lf(c, lf, d);
                self.ls[i] = self.s[i];
                let tf_wd = wd_at(c, lf) - wd_at(c, self.ef[i]);
                self.tf[i] = lf - self.ef[i];
                self.crit[i] = u8::from(tf_wd <= 0);
                continue;
            }

            let mut ls = ls_from_lf(c, lf, d);
            for k in self.c_off[i]..self.c_off[i + 1] {
                let day = self.c_day[k];
                match self.c_type[k] {
                    7 | 2 => {
                        if day < ls {
                            ls = day;
                            lf = if d > 0 { add_work(c, ls, d) } else { ls };
                        }
                    }
                    8 | 4 => {
                        if day < lf {
                            lf = day;
                            ls = ls_from_lf(c, lf, d);
                        }
                    }
                    5 => {
                        ls = day;
                        lf = if d > 0 { add_work(c, day, d) } else { day };
                    }
                    6 => {
                        lf = day;
                        ls = ls_from_lf(c, day, d);
                    }
                    _ => {}
                }
            }
            if ls < 0 && !allow_neg {
                ls = 0;
            }
            self.lf[i] = lf;
            self.ls[i] = ls;
            self.rls[i] = ls;
            self.tf[i] = ls - self.es[i];
            let tf_wd = wd_at(c, ls) - wd_at(c, self.es[i]);
            self.crit[i] = u8::from(tf_wd <= 0);
        }
    }
}
