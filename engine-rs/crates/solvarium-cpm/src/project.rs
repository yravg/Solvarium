//! The project as `solveCPM` reads it, restricted to plain projects: activities with
//! a duration, a calendar and precedence links; calendars; resources for the usage
//! histogram. Built from the JS project object (`Project::from_json`), which refuses
//! every field that would take `cpmSolve` off its plain path.

use std::collections::BTreeSet;

use serde_json::Value;
use solvarium_core::Calendar;

use crate::CpmError;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LinkType {
    Fs,
    Ss,
    Ff,
    Sf,
}

/// One entry of `activity.preds`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Link {
    /// Predecessor id; an id no activity has is ignored, as in JavaScript.
    pub id: String,
    pub kind: LinkType,
    /// Working days of the predecessor's calendar.
    pub lag: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Activity {
    pub id: String,
    /// Working days of its calendar; 0 or less = milestone.
    pub dur: i64,
    /// Calendar id; `None` = the project's default calendar.
    pub cal: Option<String>,
    pub preds: Vec<Link>,
    /// Resource demand per working day, in `req` key order.
    pub req: Vec<(String, i64)>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Resource {
    pub id: String,
    pub cap: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Project {
    pub horizon: i32,
    pub default_cal: String,
    pub calendars: Vec<Calendar>,
    pub resources: Vec<Resource>,
    pub activities: Vec<Activity>,
}

fn bad(why: impl Into<String>) -> CpmError {
    CpmError::Unsupported(why.into())
}

fn int(v: &Value, what: &str) -> Result<i64, CpmError> {
    v.as_i64()
        .ok_or_else(|| bad(format!("{what} is not an integer")))
}

fn text(v: &Value, what: &str) -> Result<String, CpmError> {
    v.as_str()
        .map(str::to_owned)
        .ok_or_else(|| bad(format!("{what} is not a string")))
}

fn list<'a>(v: &'a Value, what: &str) -> Result<&'a [Value], CpmError> {
    match v {
        Value::Null => Ok(&[]),
        Value::Array(a) => Ok(a),
        _ => Err(bad(format!("{what} is not an array"))),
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

fn calendar(c: &Value) -> Result<Calendar, CpmError> {
    let id = text(&c["id"], "calendar id")?;
    let days = |k: &str| -> Result<Vec<i32>, CpmError> {
        list(&c[k], k)?
            .iter()
            .map(|d| {
                int(d, k)
                    .and_then(|d| i32::try_from(d).map_err(|_| bad(format!("{k} out of range"))))
            })
            .collect()
    };
    let w = list(&c["week"], "week")?;
    if w.len() != 7 {
        return Err(bad(format!("calendar {id}: week needs 7 days")));
    }
    let mut week = [false; 7];
    for (slot, v) in week.iter_mut().zip(w) {
        *slot = truthy(v);
    }
    let day0 = usize::try_from(int(&c["day0"], "day0")?)
        .ok()
        .filter(|&d| d < 7)
        .ok_or_else(|| bad(format!("calendar {id}: day0 must be 0..6")))?;
    let horizon = i32::try_from(int(&c["horizon"], "calendar horizon")?)
        .ok()
        .filter(|&h| h >= 0)
        .ok_or_else(|| bad(format!("calendar {id}: horizon out of range")))?;
    let name = c["name"].as_str().unwrap_or_default();
    Ok(Calendar::with_exceptions(
        &id,
        name,
        week,
        day0,
        horizon,
        &days("nonWorkDays")?,
        &days("workDays")?,
    ))
}

fn link(l: &Value) -> Result<Link, CpmError> {
    let kind = match l["type"].as_str() {
        None if !truthy(&l["type"]) => LinkType::Fs,
        Some("FS") => LinkType::Fs,
        Some("SS") => LinkType::Ss,
        Some("FF") => LinkType::Ff,
        Some("SF") => LinkType::Sf,
        _ => return Err(bad(format!("link type {}", l["type"]))),
    };
    let lag = if truthy(&l["lag"]) {
        int(&l["lag"], "lag")?
    } else {
        0
    };
    Ok(Link {
        id: text(&l["id"], "link id")?,
        kind,
        lag,
    })
}

fn activity(a: &Value) -> Result<Activity, CpmError> {
    let id = text(&a["id"], "activity id")?;
    let off = |why: &str| Err(bad(format!("activity {id}: {why}")));
    if truthy(&a["status"]) && a["status"] != "NotStart" {
        return off("progress (status)");
    }
    if ["cstr", "cstr2"].iter().any(|k| truthy(&a[*k]["type"])) {
        return off("date constraint");
    }
    if a["kind"] == "LOE" {
        return off("level of effort");
    }
    if truthy(&a["intr"]["continuous"]) {
        return off("continuous work (intr.continuous)");
    }
    let req = match &a["req"] {
        Value::Null => Vec::new(),
        Value::Object(m) => m
            .iter()
            .map(|(k, v)| Ok((k.clone(), if v.is_null() { 0 } else { int(v, "req")? })))
            .collect::<Result<_, CpmError>>()?,
        _ => return off("req is not an object"),
    };
    Ok(Activity {
        dur: int(&a["dur"], &format!("activity {id}: dur"))?,
        cal: if truthy(&a["cal"]) {
            Some(text(&a["cal"], "cal")?)
        } else {
            None
        },
        preds: list(&a["preds"], "preds")?
            .iter()
            .map(link)
            .collect::<Result<_, _>>()?,
        req,
        id,
    })
}

impl Project {
    /// The JS project object, with each calendar as its constructor arguments
    /// `{ id, name, week, day0, horizon, nonWorkDays, workDays }` in an array. Anything `solve_cpm` cannot reproduce exactly
    /// (progress, a data date, constraints, LOE, continuous work, fractional days,
    /// duplicate ids, a missing calendar) is `CpmError::Unsupported`.
    pub fn from_json(p: &Value) -> Result<Self, CpmError> {
        if truthy(&p["dataDate"]) {
            return Err(bad("data date"));
        }
        let calendars = list(&p["calendars"], "calendars")?
            .iter()
            .map(calendar)
            .collect::<Result<_, _>>()?;
        let resources = list(&p["resources"], "resources")?
            .iter()
            .map(|r| {
                Ok(Resource {
                    id: text(&r["id"], "resource id")?,
                    cap: r["cap"]
                        .as_f64()
                        .ok_or_else(|| bad("resource cap is not a number"))?,
                })
            })
            .collect::<Result<_, CpmError>>()?;
        let activities = list(&p["activities"], "activities")?
            .iter()
            .map(activity)
            .collect::<Result<_, _>>()?;
        let project = Self {
            horizon: i32::try_from(int(&p["horizon"], "horizon")?)
                .ok()
                .filter(|&h| h >= 0)
                .ok_or_else(|| bad("horizon out of range"))?,
            default_cal: text(&p["defaultCal"], "defaultCal")?,
            calendars,
            resources,
            activities,
        };
        project.check()?;
        Ok(project)
    }

    /// Ids unique, every calendar reference resolves.
    pub(crate) fn check(&self) -> Result<(), CpmError> {
        let unique = |ids: Vec<&str>, what: &str| {
            let n = ids.len();
            if ids.into_iter().collect::<BTreeSet<_>>().len() == n {
                Ok(())
            } else {
                Err(bad(format!("duplicate {what} id")))
            }
        };
        unique(
            self.activities.iter().map(|a| a.id.as_str()).collect(),
            "activity",
        )?;
        unique(
            self.resources.iter().map(|r| r.id.as_str()).collect(),
            "resource",
        )?;
        unique(
            self.calendars.iter().map(|c| c.id.as_str()).collect(),
            "calendar",
        )?;
        self.cal_index(None)?;
        for a in &self.activities {
            self.cal_index(a.cal.as_deref())?;
        }
        Ok(())
    }

    /// Index into `calendars` of `cal`, else of the default calendar.
    pub(crate) fn cal_index(&self, cal: Option<&str>) -> Result<usize, CpmError> {
        let id = cal.unwrap_or(&self.default_cal);
        self.calendars
            .iter()
            .position(|c| c.id == id)
            .ok_or_else(|| bad(format!("no calendar {id}")))
    }
}
