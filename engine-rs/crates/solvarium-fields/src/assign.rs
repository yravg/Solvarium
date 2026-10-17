//! The assignment and team fields of Spider's "Select fields": `assignRows` of `app/src/workspace/logic/spiderFields/assign.js` over the input
//! `assignInput` gathers there (the assignment list of resModel.js, the Gantt assignment rows of asgTree.js, the F51 / F104 team props, the remaining
//! duration). Per activity: Duration of teams total in hours and days, then one row of `CODES` values per assignment row.

use std::collections::BTreeMap;

use serde::Deserialize;
use serde_json::Value;

use crate::js::{self, InputError, present, refuse};

/// The codes of an assignment row's values, in order (`ASSIGN_CODES` of assign.js).
pub const CODES: [&str; 13] = [
    "Load",
    "LoadMin",
    "LoadPlan",
    "Number",
    "NumberMin",
    "NumPlan",
    "Variable",
    "Prod",
    "ProdCur",
    "f_UseCalen",
    "UnitPercent",
    "Fixed",
    "FixPercent",
];
const TEAM: [&str; 4] = ["f_UseCalen", "UnitPercent", "Fixed", "FixPercent"];

/// The F51 team and F104 team props of a team row, as read.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TeamFact {
    /// F51 `fixed`.
    #[serde(default, deserialize_with = "present")]
    pub fixed: Option<Value>,
    /// F51 `unitPercent`.
    #[serde(default, deserialize_with = "present")]
    pub unit_percent: Option<Value>,
    /// F51 `calendar`.
    #[serde(default, deserialize_with = "present")]
    pub calendar: Option<Value>,
    /// F104 `fixedMode`.
    #[serde(default, deserialize_with = "present")]
    pub fixed_mode: Option<Value>,
    /// F104 `fixedValue`.
    #[serde(default, deserialize_with = "present")]
    pub fixed_value: Option<Value>,
}

/// One Gantt assignment row q (asgTree.js).
#[derive(Debug, Clone, Deserialize)]
pub struct Row {
    /// Row key `act|...`.
    pub key: String,
    /// 'crew' | 'pool' | 'res' | 'team'.
    pub kind: String,
    /// Crew, skill, resource or team code.
    pub code: String,
    /// Units of the row.
    #[serde(default, deserialize_with = "present")]
    pub number: Option<Value>,
    /// Productivity of the row.
    #[serde(default, deserialize_with = "present")]
    pub prod: Option<Value>,
    /// A crew row: NumberMin / LoadMin of its `assignsResourcesMults` source row.
    pub src: Option<BTreeMap<String, Value>>,
    /// A team row: its team facts.
    pub team: Option<TeamFact>,
}

/// A crew member or skill-pool member of an assignment.
#[derive(Debug, Clone, Deserialize)]
pub struct Member {
    /// 'R' (resource) | 'P' (skill pool).
    pub kind: String,
    /// Resource or skill code.
    pub code: String,
    /// Workload percent.
    #[serde(default, deserialize_with = "present")]
    pub load: Option<Value>,
}

/// One assignment of the activity (resModel.js readAssignments).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Asg {
    /// 'res' | 'crew' | 'skill'.
    pub kind: String,
    /// Resource, crew or skill code.
    pub code: String,
    /// Units assigned.
    #[serde(default, deserialize_with = "present")]
    pub number: Option<Value>,
    /// Workload percent.
    #[serde(default, deserialize_with = "present")]
    pub load: Option<Value>,
    /// Minimal units.
    #[serde(default, deserialize_with = "present")]
    pub number_min: Option<Value>,
    /// Minimal workload.
    #[serde(default, deserialize_with = "present")]
    pub load_min: Option<Value>,
    /// Variable workload and number.
    #[serde(default, deserialize_with = "present")]
    pub variable: Option<Value>,
    /// Productivity.
    #[serde(default, deserialize_with = "present")]
    pub prod: Option<Value>,
    /// Crew / pool members; none on a plain resource assignment.
    pub members: Option<Vec<Member>>,
}

/// The remaining duration Duration of teams total reads.
#[derive(Debug, Clone, Deserialize)]
pub struct TeamDur {
    /// From the Spider network (`dur` x `unit` ms) rather than the day grid (`rem` days x `hpd`).
    pub sp: bool,
    /// Spider remaining duration in engine units.
    #[serde(default, deserialize_with = "present")]
    pub dur: Option<Value>,
    /// Engine unit in ms.
    #[serde(default, deserialize_with = "present")]
    pub unit: Option<Value>,
    /// Day-grid remaining days.
    #[serde(default, deserialize_with = "present")]
    pub rem: Option<Value>,
    /// Hours per day of the activity's own calendar.
    #[serde(default, deserialize_with = "present")]
    pub hpd: Option<Value>,
}

/// One activity of the input.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Act {
    /// Activity id.
    pub id: String,
    /// `a.status`.
    #[serde(default, deserialize_with = "present")]
    pub status: Option<Value>,
    /// `a.spider.factFin`.
    #[serde(default, deserialize_with = "present")]
    pub fact_fin: Option<Value>,
    /// The Gantt assignment rows to value.
    #[serde(default)]
    pub rows: Vec<Row>,
    /// The activity's assignments.
    #[serde(default)]
    pub list: Vec<Asg>,
    /// Facts of Duration of teams total; none when not asked for.
    pub td: Option<TeamDur>,
}

/// The input of `assignInput`.
#[derive(Debug, Clone, Deserialize)]
pub struct AssignInput {
    /// The activities.
    pub acts: Vec<Act>,
}

fn number(x: f64) -> Result<Value, InputError> {
    match serde_json::Number::from_f64(x) {
        Some(n) => Ok(Value::Number(n)),
        None => refuse("a field value that is not finite"),
    }
}

fn yn(b: bool) -> Value {
    Value::String(if b { "Yes" } else { "No" }.into())
}

/// `v ?? null`
fn val(v: Option<&Value>) -> Value {
    v.cloned().unwrap_or(Value::Null)
}

fn team_cell(t: &TeamFact, code: &str) -> Result<Value, InputError> {
    let fm = match &t.fixed_mode {
        Some(Value::String(s)) if ["units", "percent", "duration"].contains(&s.as_str()) => {
            Some(s.as_str())
        }
        _ => None,
    };
    let mode = if js::to_number(t.fixed_value.as_ref())? > 0.0 {
        fm
    } else {
        None
    };
    Ok(match code {
        "Fixed" => yn(mode.is_some() || js::truthy(t.fixed.as_ref())),
        "UnitPercent" if mode == Some("percent") => Value::String("Percent of volume".into()),
        "UnitPercent" if js::truthy(t.unit_percent.as_ref()) => val(t.unit_percent.as_ref()),
        "UnitPercent" => Value::String("Unit of volume".into()),
        "FixPercent" if matches!(mode, Some("units" | "percent")) => {
            number(js::to_number(t.fixed_value.as_ref())?)?
        }
        "f_UseCalen" if js::truthy(t.calendar.as_ref()) => Value::String("By code".into()),
        "f_UseCalen" => Value::String("By default".into()),
        _ => Value::Null,
    })
}

fn cell(x: &Act, left: bool, q: &Row, code: &str) -> Result<Value, InputError> {
    if q.kind == "team" {
        if !TEAM.contains(&code) {
            return Ok(Value::Null);
        }
        return match &q.team {
            Some(t) => team_cell(t, code),
            None => refuse("a team row without its team facts"),
        };
    }
    let list = &x.list;
    if q.kind == "crew" {
        let Some(c) = list.iter().find(|y| y.kind == "crew" && y.code == q.code) else {
            return Ok(Value::Null);
        };
        let Some(src) = &q.src else {
            return refuse("a crew row without its source facts");
        };
        let n = |k: &str| -> Result<Value, InputError> {
            match src.get(k) {
                None | Some(Value::Null) => Ok(Value::Null),
                Some(Value::String(s)) if s.is_empty() => Ok(Value::Null),
                v => number(js::to_number(v)?),
            }
        };
        return Ok(match code {
            "Number" => val(c.number.as_ref()),
            "NumPlan" if left => val(c.number.as_ref()),
            "NumberMin" => n("NumberMin")?,
            "Load" => val(c.load.as_ref()),
            "LoadMin" => n("LoadMin")?,
            "Variable" => yn(js::truthy(c.variable.as_ref())),
            _ => Value::Null,
        });
    }
    let parent = if q.kind == "res" {
        let rest = js::slice16(&js::utf16(&q.key), js::utf16(&x.id).len() as i64 + 1, None);
        let end = rest.len() as i64 - js::utf16(&q.code).len() as i64 - 2;
        js::slice16(&rest, 0, Some(end))
    } else {
        Vec::new()
    };
    if q.kind == "pool" {
        let m = list
            .iter()
            .flat_map(|y| y.members.iter().flatten())
            .find(|m| m.kind == "P" && m.code == q.code);
        return Ok(match code {
            "Number" => val(q.number.as_ref()),
            "Load" => match m {
                Some(m) => val(m.load.as_ref()),
                None => number(100.0)?,
            },
            _ => Value::Null,
        });
    }
    let own = list
        .iter()
        .find(|y| y.members.is_none() && y.code == q.code);
    let crew = if parent.starts_with(&js::utf16("c:")) {
        list.iter()
            .find(|y| y.kind == "crew" && js::utf16(&format!("c:{}/", y.code)) == parent)
    } else {
        None
    };
    let m = match crew {
        Some(c) => match &c.members {
            Some(ms) => ms.iter().find(|y| y.kind == "R" && y.code == q.code),
            None => return refuse("a crew without members"),
        },
        None => None,
    };
    let hundred = number(100.0)?;
    let load = match (m, own) {
        (Some(m), _) => val(m.load.as_ref()),
        (None, Some(o)) => val(o.load.as_ref()),
        (None, None) => hundred.clone(),
    };
    // `load` came from `m.load` / `own.load` / 100 as given: undefined there is NaN in the product, null 0
    let load_in = match (m, own) {
        (Some(m), _) => m.load.as_ref(),
        (None, Some(o)) => o.load.as_ref(),
        (None, None) => Some(&hundred),
    };
    let prod = if !js::nullish(q.prod.as_ref()) {
        val(q.prod.as_ref())
    } else {
        match own {
            Some(o) if js::to_number(o.prod.as_ref())? > 0.0 => val(o.prod.as_ref()),
            _ => Value::Null,
        }
    };
    Ok(match code {
        "Number" => val(q.number.as_ref()),
        "NumberMin" => own.map_or(Value::Null, |o| val(o.number_min.as_ref())),
        "NumPlan" if left => val(q.number.as_ref()),
        "Load" => load,
        "LoadMin" => own.map_or(Value::Null, |o| val(o.load_min.as_ref())),
        "LoadPlan" => {
            let by = match crew {
                Some(c) => js::to_number(c.load.as_ref())?,
                None => 100.0,
            };
            number(js::to_number(load_in)? * by / 100.0)?
        }
        "Variable" => yn(match (own, crew) {
            (Some(o), _) => js::truthy(o.variable.as_ref()),
            (None, Some(c)) => js::truthy(c.variable.as_ref()),
            (None, None) => false,
        }),
        "Prod" | "ProdCur" => prod,
        _ => Value::Null,
    })
}

/// Per activity: `[TeamDur, TeamDurD, [one CODES row per assignment row]]` (`assignRows`).
pub fn assign_rows(inp: &AssignInput) -> Result<Vec<Value>, InputError> {
    let mut out = Vec::with_capacity(inp.acts.len());
    for x in &inp.acts {
        let left = !js::strict_eq(x.status.as_ref(), Some(&Value::String("Complete".into())))
            && !js::truthy(x.fact_fin.as_ref());
        let mut rows = Vec::with_capacity(x.rows.len());
        for q in &x.rows {
            let mut r = Vec::with_capacity(CODES.len());
            for c in CODES {
                r.push(cell(x, left, q, c)?);
            }
            rows.push(Value::Array(r));
        }
        let (th, d) = match &x.td {
            None => (0.0, f64::NAN),
            Some(t) if t.sp => {
                let h = js::to_number(t.hpd.as_ref())?;
                let d = if js::truthy(t.hpd.as_ref()) { h } else { 8.0 };
                (
                    js::to_number(t.dur.as_ref())? * js::to_number(t.unit.as_ref())? / 3_600_000.0,
                    d,
                )
            }
            Some(t) => (
                js::to_number(t.rem.as_ref())? * js::to_number(t.hpd.as_ref())?,
                js::to_number(t.hpd.as_ref())?,
            ),
        };
        let (h, dd) = if th > 0.0 {
            (number(th)?, number(th / d)?)
        } else {
            (Value::Null, Value::Null)
        };
        out.push(Value::Array(vec![h, dd, Value::Array(rows)]));
    }
    Ok(out)
}
