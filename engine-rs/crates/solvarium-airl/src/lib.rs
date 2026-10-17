//! AIRL serial placement and the priority rules of the Solvarium engine: `airl(project, priority)` (with `opts = {}`)
//! and `makeOrder(project, rule, seed)` of `app/src/engine/engine.js` on plain projects, result for result.
//!
//! Plain = what `solvarium_cpm::Project::from_json` accepts (no progress, data date, date constraints, LOE or
//! continuous work), and no interruption option with an activity that may split (`project_from_json` refuses it).
//! Calendar exceptions are allowed. Priorities and orders are activity indices, where JS has ids.

pub mod timsort;

use std::collections::BTreeSet;
use std::fmt;

use serde_json::Value;
use solvarium_core::{Calendar, Mulberry32};
use solvarium_cpm::{
    CpmError, LinkType, Overload, Project, cycle_message, find_cycle, find_overloads,
    occupied_days, pred_index, solve_cpm,
};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AirlError {
    /// No eligible activity left and a precedence loop (ids in link order); `{ ok: false, cycle }` in JS.
    Cycle(Vec<String>),
    /// No eligible activity left and no loop: the priority list misses an activity (`cycle: null` in JS).
    Deadlock,
    /// `gridError`: the activity never fits its resources or the horizon; `{ ok: false, activity }` in JS.
    Grid { activity: String, message: String },
    /// The input leaves the plain path: solve it with the JS engine.
    Unsupported(String),
}

impl fmt::Display for AirlError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Cycle(c) => f.write_str(&cycle_message(c)),
            Self::Deadlock => f.write_str("Deadlock: unsatisfiable precedence (cycle?)"),
            Self::Grid { message, .. } => f.write_str(message),
            Self::Unsupported(why) => write!(
                f,
                "not a plain project for the Rust AIRL ({why}): solve it with the JS engine"
            ),
        }
    }
}

impl std::error::Error for AirlError {}

impl From<CpmError> for AirlError {
    fn from(e: CpmError) -> Self {
        match e {
            CpmError::Unsupported(why) => Self::Unsupported(why),
            CpmError::Cycle(c) => Self::Cycle(c),
        }
    }
}

/// JavaScript truthiness of a JSON value.
fn truthy(v: &Value) -> bool {
    match v {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64().is_some_and(|x| x != 0.0),
        Value::String(s) => !s.is_empty(),
        Value::Array(_) | Value::Object(_) => true,
    }
}

/// `Project::from_json`, plus the one airl branch it does not see: an interruption option (`ext.F69.options`, else the
/// Spider source's `schedmate.interruptions`, mode allow / restrict) with an activity flagged `intr.split`.
pub fn project_from_json(v: &Value) -> Result<Project, AirlError> {
    let f69 = &v["ext"]["F69"]["options"];
    let opt = if truthy(f69) {
        f69
    } else {
        &v["spiderSource"]["schedmate"]["interruptions"]
    };
    let splits = matches!(opt["mode"].as_str(), Some("allow" | "restrict"))
        && v["activities"]
            .as_array()
            .is_some_and(|a| a.iter().any(|a| truthy(&a["intr"]["split"])));
    if splits {
        return Err(AirlError::Unsupported(
            "interruptible activities (F69)".into(),
        ));
    }
    Ok(Project::from_json(v)?)
}

/// `makeOrder` rules.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Rule {
    /// Latest start.
    Lst,
    /// Latest finish.
    Lft,
    /// Total float.
    Slk,
    /// Earliest start.
    Es,
    /// Most total successors, ties by latest start.
    Mts,
    /// Random key per comparison (seeded).
    Rnd,
}

impl Rule {
    /// The JS rule name; an unknown name is LST, as in JS.
    pub fn parse(name: &str) -> Self {
        match name {
            "LFT" => Self::Lft,
            "SLK" => Self::Slk,
            "ES" => Self::Es,
            "MTS" => Self::Mts,
            "RND" => Self::Rnd,
            _ => Self::Lst,
        }
    }
}

/// `a.id > b.id` on UTF-16 code units, as JavaScript compares strings.
fn id_gt(a: &str, b: &str) -> bool {
    a.encode_utf16().cmp(b.encode_utf16()).is_gt()
}

/// `makeOrder(project, rule, seed)`: activity indices by the rule's key, then the tie key (LS for MTS, else ES), then id.
/// RND draws its key on every comparison, through V8's sort (`timsort.rs`), so its order is part of the seed.
pub fn make_order(p: &Project, rule: Rule, seed: u32) -> Result<Vec<usize>, CpmError> {
    let cpm = solve_cpm(p)?;
    let acts = &p.activities;
    let mut idx: Vec<usize> = (0..acts.len()).collect();
    let tie = if rule == Rule::Mts { &cpm.ls } else { &cpm.es };
    if rule == Rule::Rnd {
        let mut rnd = Mulberry32::new(seed);
        timsort::sort_by(&mut idx, |&a, &b| {
            let (ka, kb) = (rnd.next_f64(), rnd.next_f64());
            if ka != kb {
                ka < kb
            } else if tie[a] != tie[b] {
                tie[a] < tie[b]
            } else {
                !id_gt(&acts[a].id, &acts[b].id)
            }
        });
        return Ok(idx);
    }
    let key: Vec<i64> = match rule {
        Rule::Lft => cpm.lf.clone(),
        Rule::Slk => cpm.tf.clone(),
        Rule::Es => cpm.es.clone(),
        Rule::Mts => transitive_successors(p)
            .into_iter()
            .map(|n| -(n as i64))
            .collect(),
        Rule::Lst | Rule::Rnd => cpm.ls.clone(),
    };
    idx.sort_by(|&a, &b| {
        key[a]
            .cmp(&key[b])
            .then(tie[a].cmp(&tie[b]))
            .then_with(|| acts[a].id.encode_utf16().cmp(acts[b].id.encode_utf16()))
    });
    Ok(idx)
}

/// Number of activities reachable along successor links, per activity (MTS key).
fn transitive_successors(p: &Project) -> Vec<usize> {
    let mut succs = vec![Vec::new(); p.activities.len()];
    for (i, ps) in pred_index(&p.activities).iter().enumerate() {
        for &q in ps.iter().flatten() {
            succs[q].push(i);
        }
    }
    (0..succs.len())
        .map(|a| {
            let (mut seen, mut st) = (BTreeSet::new(), vec![a]);
            while let Some(x) = st.pop() {
                for &s in &succs[x] {
                    if seen.insert(s) {
                        st.push(s);
                    }
                }
            }
            seen.len()
        })
        .collect()
}

/// One placement, in placement order (`events` of airl).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Event {
    /// Activity index.
    pub act: usize,
    /// Position in the priority list.
    pub order_idx: usize,
    /// Start precedence alone allows (snapped).
    pub prec_start: i64,
    pub start: i64,
    pub finish: i64,
    /// `start - prec_start`: days lost to resources.
    pub delayed: i64,
}

/// `airl` result. Per-activity vectors are indexed like `project.activities`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Airl {
    pub s: Vec<i64>,
    pub f: Vec<i64>,
    pub makespan: i64,
    /// `makespan` in working days of the default calendar.
    pub makespan_wd: i64,
    /// Units per day 0..=horizon+1, per resource (`Int16Array`: wraps like it).
    pub usage: Vec<Vec<i16>>,
    pub overloads: Vec<Overload>,
    pub events: Vec<Event>,
    /// The priority list as given.
    pub order: Vec<usize>,
}

/// `runsOffGrid`: `d` working days from `s` do not fit the day grid of horizon `h`.
fn runs_off_grid(cal: &Calendar, h: i64, s: i64, d: i64) -> bool {
    if s > i64::from(cal.horizon) {
        return true;
    }
    let k = i64::from(cal.first_idx_at_or_after[s.max(0) as usize]).saturating_add(d - 1);
    usize::try_from(k)
        .ok()
        .and_then(|k| cal.work_list.get(k))
        .is_none_or(|&t| i64::from(t) > h + 1)
}

/// `gridError`: a demand above what a resource holds (first in `req` order), else the horizon is too short.
fn grid_error(p: &Project, a: usize) -> AirlError {
    let act = &p.activities[a];
    let cap = |rid: &str| p.resources.iter().find(|r| r.id == rid).map(|r| r.cap);
    let message = match act
        .req
        .iter()
        .find(|(rid, u)| *u as f64 > cap(rid).unwrap_or(f64::INFINITY))
    {
        Some((rid, u)) => format!(
            "{} needs {u} {rid} but only {} exist: it never fits (raise the capacity or lower the demand)",
            act.id,
            cap(rid).unwrap_or(f64::INFINITY)
        ),
        None => format!(
            "{} does not fit the {}-day horizon: extend the horizon or free its resources",
            act.id, p.horizon
        ),
    };
    AirlError::Grid {
        activity: act.id.clone(),
        message,
    }
}

/// `airl(project, priority)`: go down the priority list to the first unplaced activity whose predecessors are all placed,
/// take the earliest start precedence allows, push it later until every resource it needs is free for its whole run,
/// book it, and start again from the top of the list.
pub fn airl(p: &Project, priority: &[usize]) -> Result<Airl, AirlError> {
    p.check()?;
    let acts = &p.activities;
    let n = acts.len();
    if let Some(&bad) = priority.iter().find(|&&i| i >= n) {
        // JS throws a TypeError when it reaches an unknown id
        return Err(AirlError::Unsupported(format!(
            "priority index {bad} is not an activity"
        )));
    }
    let cal_ix = acts
        .iter()
        .map(|a| p.cal_index(a.cal.as_deref()))
        .collect::<Result<Vec<_>, _>>()?;
    let cal = |i: usize| &p.calendars[cal_ix[i]];
    let preds = pred_index(acts);
    // demands that book: units != 0 on a known resource
    let req: Vec<Vec<(usize, i64)>> = acts
        .iter()
        .map(|a| {
            a.req
                .iter()
                .filter(|(_, u)| *u != 0)
                .filter_map(|(rid, u)| {
                    p.resources
                        .iter()
                        .position(|r| r.id == *rid)
                        .map(|r| (r, *u))
                })
                .collect()
        })
        .collect();
    let h = i64::from(p.horizon);
    let len = usize::try_from(p.horizon).unwrap_or(0) + 2;
    let mut usage = vec![vec![0i16; len]; p.resources.len()];
    let (mut s_out, mut f_out) = (vec![0i64; n], vec![0i64; n]);
    let mut placed = vec![false; n];
    let mut events = Vec::with_capacity(n);

    while events.len() < n {
        let mut progressed = false;
        for (li, &i) in priority.iter().enumerate() {
            if placed[i] || !preds[i].iter().flatten().all(|&q| placed[q]) {
                continue; // step 1
            }
            let (c, d) = (cal(i), acts[i].dur);
            let mut es = 0; // step 2
            for (link, &pi) in acts[i].preds.iter().zip(&preds[i]) {
                let Some(pi) = pi else { continue };
                let cp = cal(pi);
                let implied = match link.kind {
                    LinkType::Fs => cp.advance_work(f_out[pi], link.lag),
                    LinkType::Ss => cp.advance_work(s_out[pi], link.lag),
                    LinkType::Ff => c.min_start_for_finish(cp.advance_work(f_out[pi], link.lag), d),
                    LinkType::Sf => c.min_start_for_finish(cp.advance_work(s_out[pi], link.lag), d),
                };
                es = es.max(implied);
            }
            let (mut s, mut fits) = (es, false);
            while !fits && s <= h {
                // step 3; a day past the usage arrays reads NaN in JS (fits), runs_off_grid refuses it below
                fits = d <= 0
                    || req[i].iter().all(|&(r, units)| {
                        occupied_days(c, s, d).all(|t| {
                            usize::try_from(t)
                                .ok()
                                .and_then(|t| usage[r].get(t))
                                .is_none_or(|&u| {
                                    (i64::from(u) + units) as f64 <= p.resources[r].cap
                                })
                        })
                    });
                if !fits {
                    s += 1;
                }
            }
            if d > 0 && (!fits || runs_off_grid(c, h, s, d)) {
                return Err(grid_error(p, i));
            }
            let (start, fin) = (if d > 0 { c.snap_start(s, d) } else { s }, c.add_work(s, d));
            s_out[i] = start;
            f_out[i] = fin;
            if d > 0 {
                for &(r, units) in &req[i] {
                    for t in occupied_days(c, s, d) {
                        if let Some(u) = usize::try_from(t).ok().and_then(|t| usage[r].get_mut(t)) {
                            *u = (i64::from(*u) + units) as i16; // Int16Array store: modulo 2^16
                        }
                    }
                }
            }
            placed[i] = true;
            let ps = if d > 0 { c.snap_start(es, d) } else { es };
            events.push(Event {
                act: i,
                order_idx: li,
                prec_start: ps,
                start,
                finish: fin,
                delayed: start - ps,
            });
            progressed = true;
            break; // back to step 1
        }
        if !progressed {
            return Err(find_cycle(acts).map_or(AirlError::Deadlock, AirlError::Cycle));
        }
    }

    let makespan = f_out.iter().copied().fold(0, i64::max);
    let default_cal = &p.calendars[p.cal_index(None)?];
    Ok(Airl {
        makespan_wd: default_cal.wd_before(makespan),
        overloads: find_overloads(&p.resources, &usage, makespan),
        s: s_out,
        f: f_out,
        makespan,
        usage,
        events,
        order: priority.to_vec(),
    })
}
