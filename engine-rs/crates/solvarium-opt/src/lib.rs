//! Costs and removal-based drag of the Solvarium engine: `computeCosts`, `scoreOf` and `computeDragTable` of
//! `app/src/engine/engine.js` on plain projects, result for result.
//!
//! Plain = what `solvarium_airl::project_from_json` accepts. Per-activity values are activity indices, where JS has
//! ids. Money is `f64` with the same operations in the same order as JS, so the sums are bit for bit equal.
//! The memetic ordering search (`createFastOptimizer`) is not here: its sampler weights come from `Math.pow`, which
//! Node 24 takes from the platform C library (V8 `--use-std-math-pow`), so its search is not one function to port.

use std::cmp::Ordering;
use std::fmt;

use serde_json::Value;
use solvarium_airl::{AirlError, Rule, airl, make_order, project_from_json};
use solvarium_cpm::{Project, solve_cpm};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum OptError {
    /// The base schedule failed (`computeDragTable` throws its error).
    Solve(AirlError),
    /// The input leaves the path this port reproduces: solve it with the JS engine.
    Unsupported(String),
}

impl fmt::Display for OptError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Unsupported(why) => write!(
                f,
                "not a plain project for the Rust optimiser ({why}): solve it with the JS engine"
            ),
            Self::Solve(e) => e.fmt(f),
        }
    }
}

impl std::error::Error for OptError {}

impl From<AirlError> for OptError {
    fn from(e: AirlError) -> Self {
        match e {
            AirlError::Unsupported(why) => Self::Unsupported(why),
            e => Self::Solve(e),
        }
    }
}

impl From<solvarium_cpm::CpmError> for OptError {
    fn from(e: solvarium_cpm::CpmError) -> Self {
        AirlError::from(e).into()
    }
}

/// The money fields of the project: `dayCost`, `deadlineWd`, `penaltyPerDay` and each resource's `rate`.
#[derive(Debug, Clone, PartialEq)]
pub struct Costing {
    pub day_cost: f64,
    /// Working days; `None` = no deadline (`?? Infinity`).
    pub deadline_wd: Option<f64>,
    pub penalty_per_day: f64,
    /// Per resource, in `project.resources` order.
    pub rates: Vec<f64>,
}

/// `x || 0` for a money field: a falsy value is 0, a number is itself, anything else is refused.
fn money(v: &Value, what: &str) -> Result<f64, OptError> {
    match v {
        Value::Null | Value::Bool(false) => Ok(0.0),
        Value::String(s) if s.is_empty() => Ok(0.0),
        Value::Number(n) => n
            .as_f64()
            .ok_or_else(|| OptError::Unsupported(format!("{what} is not a number"))),
        _ => Err(OptError::Unsupported(format!("{what} is not a number"))),
    }
}

/// The project (`project_from_json`) and its money fields.
pub fn from_json(v: &Value) -> Result<(Project, Costing), OptError> {
    let p = project_from_json(v)?;
    let deadline_wd = match &v["deadlineWd"] {
        Value::Null => None,
        Value::Number(n) => n.as_f64(),
        _ => return Err(OptError::Unsupported("deadlineWd is not a number".into())),
    };
    let rates = (0..p.resources.len())
        .map(|k| money(&v["resources"][k]["rate"], "resource rate"))
        .collect::<Result<_, _>>()?;
    let costing = Costing {
        day_cost: money(&v["dayCost"], "dayCost")?,
        deadline_wd,
        penalty_per_day: money(&v["penaltyPerDay"], "penaltyPerDay")?,
        rates,
    };
    Ok((p, costing))
}

/// Idle cost of one resource (`idleByRes[r]`).
#[derive(Debug, Clone, PartialEq)]
pub struct IdleCost {
    /// Highest usage on any day 0..=makespan.
    pub peak: i16,
    /// Units below the peak on the working days between first and last use.
    pub idle_unit_days: i64,
    pub cost: f64,
}

/// `computeCosts` result.
#[derive(Debug, Clone, PartialEq)]
pub struct Costs {
    pub time_cost: f64,
    pub idle_cost: f64,
    pub penalty: f64,
    pub total: f64,
    /// Per resource, in `project.resources` order.
    pub idle_by_res: Vec<IdleCost>,
    pub late_wd: f64,
}

/// `computeCosts(project, res)` on the makespan and usage of a `solve_cpm` or `airl` result.
pub fn compute_costs(
    p: &Project,
    c: &Costing,
    makespan: i64,
    makespan_wd: i64,
    usage: &[Vec<i16>],
) -> Result<Costs, OptError> {
    let cal = &p.calendars[p.cal_index(None)?];
    let at = |u: &[i16], t: i64| usize::try_from(t).ok().and_then(|t| u.get(t).copied());
    let time_cost = makespan_wd as f64 * c.day_cost;
    let (mut idle_cost, mut idle_by_res) = (0.0, Vec::with_capacity(p.resources.len()));
    for r in 0..p.resources.len() {
        let u = usage.get(r).map_or(&[][..], Vec::as_slice);
        let (mut first, mut last, mut peak) = (-1, -1, 0i16);
        for t in 0..makespan + 1 {
            if let Some(x) = at(u, t).filter(|&x| x > 0) {
                if first < 0 {
                    first = t;
                }
                last = t;
                peak = peak.max(x);
            }
        }
        let mut idle = 0i64;
        if first >= 0 {
            for t in first..=last {
                let work = usize::try_from(t)
                    .ok()
                    .and_then(|t| cal.is_work.get(t).copied())
                    .unwrap_or(false);
                if let (true, Some(x)) = (work, at(u, t)) {
                    idle += (i64::from(peak) - i64::from(x)).max(0);
                }
            }
        }
        let rate = c.rates.get(r).copied().unwrap_or(0.0);
        idle_by_res.push(IdleCost {
            peak,
            idle_unit_days: idle,
            cost: idle as f64 * rate,
        });
        idle_cost += idle as f64 * rate;
    }
    // Math.max(0, wd - (deadlineWd ?? Infinity)); a missing deadline is 0 days late, so the penalty is 0 * rate
    let late_wd = match c.deadline_wd {
        Some(d) if makespan_wd as f64 - d > 0.0 => makespan_wd as f64 - d,
        _ => 0.0,
    };
    let penalty = late_wd * c.penalty_per_day;
    Ok(Costs {
        time_cost,
        idle_cost,
        penalty,
        total: time_cost + idle_cost + penalty,
        idle_by_res,
        late_wd,
    })
}

/// `scoreOf` objectives.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Objective {
    /// Makespan, ties broken by total cost.
    Time,
    /// Total cost.
    Cost,
}

/// `scoreOf(project, res, objective)` of a successful result (a failed one scores `Infinity` in JS).
pub fn score_of(makespan: i64, costs: &Costs, objective: Objective) -> f64 {
    match objective {
        Objective::Cost => costs.total,
        Objective::Time => makespan as f64 + costs.total / 1e12,
    }
}

/// `computeDragTable` modes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DragMode {
    /// Pure logic: `solveCPM`.
    Cpm,
    /// Resource-constrained: `airl` with one priority list.
    Airl,
}

/// One row of `computeDragTable`.
#[derive(Debug, Clone, PartialEq)]
pub struct DragRow {
    /// Activity index.
    pub act: usize,
    pub dur: i64,
    pub with_dur: i64,
    pub without_dur: i64,
    pub with_wd: i64,
    pub without_wd: i64,
    /// `with_dur - without_dur`: days the activity adds to the project (negative on a reverse path).
    pub drag: i64,
    pub drag_wd: i64,
    pub drag_cost: f64,
    /// CPM mode: on the critical path; AIRL mode: positive drag.
    pub critical: bool,
    /// CPM total float.
    pub float: i64,
}

/// `a.localeCompare(b)` (ICU root / en collation) on ids of ASCII letters, digits, space, `_`, `-` and `.`: case-blind
/// first (space < `_` < `-` < `.` < digits < letters, a prefix first), then the first case difference, lower case first.
fn locale_cmp(a: &str, b: &str) -> Ordering {
    let primary = |c: u8| {
        b" _-.0123456789abcdefghijklmnopqrstuvwxyz"
            .iter()
            .position(|&x| x == c.to_ascii_lowercase())
    };
    let (a, b) = (a.as_bytes(), b.as_bytes());
    a.iter()
        .map(|&c| primary(c))
        .cmp(b.iter().map(|&c| primary(c)))
        .then_with(|| {
            a.iter()
                .map(u8::is_ascii_uppercase)
                .cmp(b.iter().map(u8::is_ascii_uppercase))
        })
}

fn locale_safe(id: &str) -> bool {
    id.bytes()
        .all(|c| c.is_ascii_alphanumeric() || b" _-.".contains(&c))
}

/// `computeDragTable(project, { mode, order })`: for each activity with a duration, set it to 0, solve again and
/// take the change in project duration. `order` = the AIRL priority list (default `makeOrder(project, 'LST')`,
/// computed in both modes as JS does). Rows by drag, highest first, then id (`localeCompare`).
///
/// Refused (JS engine): an activity id outside `locale_cmp`'s characters, and an AIRL re-solve that fails (JS
/// writes NaN into that row).
pub fn drag_table(
    p: &Project,
    day_cost: f64,
    mode: DragMode,
    order: Option<&[usize]>,
) -> Result<Vec<DragRow>, OptError> {
    let order = match order {
        Some(o) => o.to_vec(),
        None => make_order(p, Rule::Lst, 1)?,
    };
    let solve = |q: &Project| -> Result<(i64, i64), AirlError> {
        Ok(match mode {
            DragMode::Cpm => {
                let r = solve_cpm(q)?;
                (r.makespan, r.makespan_wd)
            }
            DragMode::Airl => {
                let r = airl(q, &order)?;
                (r.makespan, r.makespan_wd)
            }
        })
    };
    let (with_dur, with_wd) = solve(p)?;
    let cpm = solve_cpm(p)?;
    let mut q = p.clone();
    let mut rows = Vec::new();
    for (i, a) in p.activities.iter().enumerate() {
        if a.dur <= 0 {
            continue;
        }
        if !locale_safe(&a.id) {
            return Err(OptError::Unsupported(format!(
                "activity id {:?} needs the JS localeCompare",
                a.id
            )));
        }
        q.activities[i].dur = 0;
        let zero = solve(&q);
        q.activities[i].dur = a.dur;
        let (without_dur, without_wd) = zero
            .map_err(|e| OptError::Unsupported(format!("the plan without {} fails: {e}", a.id)))?;
        let drag = with_dur - without_dur;
        let drag_wd = with_wd - without_wd;
        rows.push(DragRow {
            act: i,
            dur: a.dur,
            with_dur,
            without_dur,
            with_wd,
            without_wd,
            drag,
            drag_wd,
            drag_cost: drag_wd as f64 * day_cost,
            critical: match mode {
                DragMode::Cpm => cpm.critical[i],
                DragMode::Airl => drag > 0,
            },
            float: cpm.tf[i],
        });
    }
    rows.sort_by(|x, y| {
        y.drag
            .cmp(&x.drag)
            .then_with(|| locale_cmp(&p.activities[x.act].id, &p.activities[y.act].id))
    });
    Ok(rows)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn locale_order() {
        let mut ids = vec![
            "b", "A", "a", "a-b", "ab", "a_b", "a b", "a.b", "10", "2", "aB", "Ab", "a",
        ];
        ids.sort_by(|a, b| locale_cmp(a, b));
        assert_eq!(
            ids,
            [
                "10", "2", "a", "a", "A", "a b", "a_b", "a-b", "a.b", "ab", "aB", "Ab", "b"
            ]
        );
    }
}
