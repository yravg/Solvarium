//! Critical path method of the Solvarium engine: `solveCPM` of
//! `app/src/engine/engine.js` on plain projects, result for result.
//!
//! Plain = the path `cpmSolve` takes without progress, a data date, date
//! constraints, LOE, continuous work or solver options (`Project::from_json`
//! refuses the rest; those projects stay with the JS engine). Calendar
//! exceptions are allowed: they change no branch of `cpmSolve`. Per-activity
//! values are vectors in activity order, where JS has objects keyed by id.

mod project;

use std::fmt;

use solvarium_core::Calendar;

pub use project::{Activity, Link, LinkType, Project, Resource};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CpmError {
    /// A precedence loop, as ids in link order (`findCycle`); `{ ok: false }` in JS.
    Cycle(Vec<String>),
    /// The input leaves the plain path: solve it with the JS engine.
    Unsupported(String),
}

impl fmt::Display for CpmError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Cycle(c) if c.is_empty() => f.write_str("Precedence cycle detected"),
            Self::Cycle(c) => f.write_str(&cycle_message(c)),
            Self::Unsupported(why) => write!(
                f,
                "not a plain project for the Rust CPM ({why}): solve it with the JS engine"
            ),
        }
    }
}

impl std::error::Error for CpmError {}

/// `cycleMessage`.
pub fn cycle_message(cycle: &[String]) -> String {
    let mut ids: Vec<&str> = cycle.iter().map(String::as_str).collect();
    if let Some(first) = cycle.first() {
        ids.push(first);
    }
    format!("Precedence cycle detected: {}", ids.join(" -> "))
}

/// A run of days where a resource's usage is above its capacity (`findOverloads`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Overload {
    pub res: String,
    pub from: i64,
    /// Exclusive.
    pub to: i64,
    pub peak: i16,
}

/// `solveCPM` result. Per-activity vectors are indexed like `project.activities`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Cpm {
    /// Topological order (activity indices).
    pub order: Vec<usize>,
    pub es: Vec<i64>,
    pub ef: Vec<i64>,
    /// Start snapped to a working day.
    pub s: Vec<i64>,
    pub f: Vec<i64>,
    pub ls: Vec<i64>,
    pub lf: Vec<i64>,
    /// Total float in working days of the activity's calendar.
    pub tf: Vec<i64>,
    pub rs: Vec<i64>,
    pub rem: Vec<i64>,
    pub critical: Vec<bool>,
    pub makespan: i64,
    /// `makespan` in working days of the default calendar.
    pub makespan_wd: i64,
    /// Units per day 0..=horizon+1, per resource (`Int16Array`: wraps like it).
    pub usage: Vec<Vec<i16>>,
    pub overloads: Vec<Overload>,
}

/// Predecessor index per link (`None` = unknown id, skipped), per activity.
pub fn pred_index(acts: &[Activity]) -> Vec<Vec<Option<usize>>> {
    let ids: std::collections::BTreeMap<&str, usize> = acts
        .iter()
        .enumerate()
        .map(|(i, a)| (a.id.as_str(), i))
        .collect();
    acts.iter()
        .map(|a| {
            a.preds
                .iter()
                .map(|p| ids.get(p.id.as_str()).copied())
                .collect()
        })
        .collect()
}

/// `topoOrder`: Kahn's algorithm, queue seeded in activity order; `None` on a cycle.
pub fn topo_order(acts: &[Activity]) -> Option<Vec<usize>> {
    let preds = pred_index(acts);
    let mut indeg = vec![0usize; acts.len()];
    let mut succs = vec![Vec::new(); acts.len()];
    for (i, ps) in preds.iter().enumerate() {
        for &p in ps.iter().flatten() {
            succs[p].push(i);
            indeg[i] += 1;
        }
    }
    let mut q: Vec<usize> = (0..acts.len()).filter(|&i| indeg[i] == 0).collect();
    let mut h = 0;
    while h < q.len() {
        let id = q[h];
        h += 1;
        for &s in &succs[id] {
            indeg[s] -= 1;
            if indeg[s] == 0 {
                q.push(s);
            }
        }
    }
    (q.len() == acts.len()).then_some(q)
}

/// `findCycle`: one precedence loop as ids in link order, by an iterative DFS
/// along the predecessors; `None` on an acyclic network.
pub fn find_cycle(acts: &[Activity]) -> Option<Vec<String>> {
    let preds = pred_index(acts);
    let mut state = vec![0u8; acts.len()]; // 0 unseen, 1 on the path, 2 done
    for a0 in 0..acts.len() {
        if state[a0] != 0 {
            continue;
        }
        let mut path = vec![a0];
        let mut next = vec![0usize];
        state[a0] = 1;
        while let (Some(&id), Some(k)) = (path.last(), next.last_mut()) {
            let kk = *k;
            *k += 1;
            let Some(&p) = preds[id].get(kk) else {
                state[id] = 2;
                path.pop();
                next.pop();
                continue;
            };
            let Some(q) = p else { continue };
            match state[q] {
                2 => {}
                1 => {
                    let at = path.iter().position(|&x| x == q).unwrap_or(0);
                    return Some(
                        path[at..]
                            .iter()
                            .rev()
                            .map(|&i| acts[i].id.clone())
                            .collect(),
                    );
                }
                _ => {
                    state[q] = 1;
                    path.push(q);
                    next.push(0);
                }
            }
        }
    }
    None
}

/// `wdAt`: working days before t, one per day outside the grid.
fn wd_at(cal: &Calendar, t: i64) -> i64 {
    let h = i64::from(cal.horizon) + 1;
    if t < 0 {
        t
    } else if t > h {
        cal.wd_before(h) + (t - h)
    } else {
        cal.wd_before(t)
    }
}

/// `lsFromLf`: latest start for finish `lf`, extrapolated when the grid is too short.
fn ls_from_lf(cal: &Calendar, lf: i64, d: i64) -> i64 {
    if d <= 0 {
        return lf;
    }
    let r = cal.max_start_for_finish(lf, d);
    if r < 0 { lf - d } else { r }
}

/// `occupiedDays`: the working days of `d` days of work from `s`.
pub fn occupied_days(cal: &Calendar, s: i64, d: i64) -> impl Iterator<Item = i64> + '_ {
    let i = cal.first_idx_at_or_after[s.clamp(0, i64::from(cal.horizon)) as usize] as usize;
    let n = usize::try_from(d.max(0)).unwrap_or(usize::MAX);
    cal.work_list.iter().skip(i).take(n).map(|&t| i64::from(t))
}

/// `solveCPM(project)` on a plain project: forward pass in topological order,
/// backward pass in reverse, total float in working days, the usage histogram
/// and its overloads.
pub fn solve_cpm(p: &Project) -> Result<Cpm, CpmError> {
    p.check()?;
    let acts = &p.activities;
    let Some(order) = topo_order(acts) else {
        return Err(CpmError::Cycle(find_cycle(acts).unwrap_or_default()));
    };
    let n = acts.len();
    let cal_ix = acts
        .iter()
        .map(|a| p.cal_index(a.cal.as_deref()))
        .collect::<Result<Vec<_>, _>>()?;
    let cal = |i: usize| &p.calendars[cal_ix[i]];
    let preds = pred_index(acts);

    // forward pass (data date 0, no constraints: es = max(0, logic))
    let (mut es, mut ef, mut s) = (vec![0; n], vec![0; n], vec![0; n]);
    for &i in &order {
        let (c, d) = (cal(i), acts[i].dur);
        let mut logic = 0;
        for (link, &pi) in acts[i].preds.iter().zip(&preds[i]) {
            let Some(pi) = pi else { continue };
            let cp = cal(pi);
            let implied = match link.kind {
                LinkType::Fs => cp.advance_work(ef[pi], link.lag),
                LinkType::Ss => cp.advance_work(es[pi], link.lag),
                LinkType::Ff => c.min_start_for_finish(cp.advance_work(ef[pi], link.lag), d),
                LinkType::Sf => c.min_start_for_finish(cp.advance_work(es[pi], link.lag), d),
            };
            logic = logic.max(implied);
        }
        es[i] = logic;
        ef[i] = c.add_work(logic, d);
        s[i] = if d > 0 { c.snap_start(logic, d) } else { logic };
    }
    let makespan = ef.iter().copied().fold(0, i64::max);

    // backward pass: latestFinishFromSuccs on the predecessor's calendar, legacy clamp at day 0
    let mut succ_links = vec![Vec::new(); n];
    for i in 0..n {
        for (link, &pi) in acts[i].preds.iter().zip(&preds[i]) {
            if let Some(pi) = pi {
                succ_links[pi].push((i, link));
            }
        }
    }
    let (mut ls, mut lf, mut tf) = (vec![0; n], vec![0; n], vec![0; n]);
    for &i in order.iter().rev() {
        let (c, d) = (cal(i), acts[i].dur);
        let mut f = makespan;
        for &(si, link) in &succ_links[i] {
            let bound = match link.kind {
                LinkType::Fs => c.advance_work(ls[si], link.lag.saturating_neg()),
                LinkType::Ss => c.add_work(c.advance_work(ls[si], link.lag.saturating_neg()), d),
                LinkType::Ff => c.advance_work(lf[si], link.lag.saturating_neg()),
                LinkType::Sf => c.add_work(c.advance_work(lf[si], link.lag.saturating_neg()), d),
            };
            f = f.min(bound);
        }
        lf[i] = f;
        ls[i] = ls_from_lf(c, f, d).max(0);
        tf[i] = wd_at(c, ls[i]) - wd_at(c, es[i]);
    }

    // usage on the snapped starts (computeUsage / bookUsage), then findOverloads
    let len = usize::try_from(p.horizon).unwrap_or(0) + 2;
    let res_of = index_of_res(&p.resources);
    let mut usage = vec![vec![0i16; len]; p.resources.len()];
    for (i, a) in acts.iter().enumerate() {
        if a.dur <= 0 {
            continue;
        }
        for (rid, units) in &a.req {
            let Some(r) = (*units != 0).then(|| res_of(rid)).flatten() else {
                continue;
            };
            for t in occupied_days(cal(i), s[i], a.dur) {
                if let Some(u) = usize::try_from(t).ok().and_then(|t| usage[r].get_mut(t)) {
                    *u = (i64::from(*u) + units) as i16; // Int16Array store: modulo 2^16
                }
            }
        }
    }
    let overloads = find_overloads(&p.resources, &usage, makespan);

    let default_cal = &p.calendars[p.cal_index(None)?];
    Ok(Cpm {
        critical: tf.iter().map(|&t| t <= 0).collect(),
        makespan_wd: default_cal.wd_before(makespan),
        rs: s.clone(),
        rem: acts.iter().map(|a| a.dur).collect(),
        f: ef.clone(),
        order,
        es,
        ef,
        s,
        ls,
        lf,
        tf,
        makespan,
        usage,
        overloads,
    })
}

fn index_of_res(res: &[Resource]) -> impl Fn(&str) -> Option<usize> + '_ {
    move |id| res.iter().position(|r| r.id == id)
}

/// `findOverloads`: the runs of days 0..=makespan+1 where a resource's usage is above its capacity.
pub fn find_overloads(resources: &[Resource], usage: &[Vec<i16>], makespan: i64) -> Vec<Overload> {
    let mut overloads = Vec::new();
    for (r, res) in resources.iter().enumerate() {
        let mut run: Option<(i64, i16)> = None;
        for t in 0..=makespan + 1 {
            let u = usize::try_from(t)
                .ok()
                .and_then(|t| usage[r].get(t).copied());
            match (u.filter(|&u| f64::from(u) > res.cap), &mut run) {
                (Some(u), None) => run = Some((t, u)),
                (Some(u), Some((_, peak))) => *peak = (*peak).max(u),
                (None, Some((from, peak))) => {
                    overloads.push(Overload {
                        res: res.id.clone(),
                        from: *from,
                        to: t,
                        peak: *peak,
                    });
                    run = None;
                }
                (None, None) => {}
            }
        }
    }
    overloads
}
