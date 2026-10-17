//! The attribute fields of Spider's "Other" / "Primary" groups: `attrsRows` of `app/src/workspace/logic/spiderFields/attrs.js`
//! over the input `attrsInput` gathers there (file cells, the schedule on screen, what the app's helpers computed). One row per
//! activity, the values in the order of `ATTR_KEYS`; strings, numbers and nulls exactly as the JavaScript writes them.

use std::collections::BTreeMap;

use serde::Deserialize;
use serde_json::Value;

use crate::input::WorkCal;
use crate::js::{self, InputError, present, refuse};

/// The field keys of a row, in order (`ATTR_KEYS` of attrs.js).
pub const KEYS: [&str; 31] = [
    "spType",
    "uniId",
    "objCode",
    "codeIdent",
    "folder",
    "fontColor",
    "rowColor",
    "error",
    "specType",
    "autoMs",
    "takeInSched",
    "useFormula",
    "aggregated",
    "usePercProd",
    "percProd",
    "intrCode",
    "intrDur",
    "splitDates",
    "locStart",
    "locFin",
    "portBeg",
    "portEnd",
    "brokenLink",
    "brokenLink2",
    "notedStart",
    "compStatus",
    "compStatus2",
    "calcDif",
    "finSuperAlap",
    "resCentQuan",
    "resCentHour",
];

/// A day-grid calendar (engine.js `makeCalendar`) as the arrays `addWork` reads.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DayCal {
    /// Working days, ascending.
    pub work_list: Vec<i64>,
    /// `firstIdxAtOrAfter`: index into `work_list` of the first working day at or after t, t in 0..=horizon+1.
    pub first: Vec<i64>,
    /// Last day of the grid.
    pub horizon: i64,
}

impl DayCal {
    /// engine.js `addWork(cal, s, d)`: finish (exclusive) of d working days starting at or after s.
    fn add_work(&self, s: i64, d: i64) -> Result<i64, InputError> {
        if d <= 0 {
            return Ok(s);
        }
        let Some(&i) = usize::try_from(s.clamp(0, self.horizon))
            .ok()
            .and_then(|t| self.first.get(t))
        else {
            return refuse("a day-grid calendar shorter than its horizon");
        };
        let k = i.saturating_add(d - 1);
        Ok(
            match usize::try_from(k).ok().and_then(|k| self.work_list.get(k)) {
                Some(w) => w + 1,
                None => self.horizon + 1,
            },
        )
    }
}

/// The Spider minute-CPM (or day-grid float) row of an activity, as Finish \[Latest\] reads it.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpRow {
    /// Early finish (UTC ms; day-grid rows have none).
    #[serde(rename = "EF")]
    pub ef: Option<f64>,
    /// Super reserve in working units of the plain calendar.
    #[serde(rename = "super")]
    pub sup: Option<f64>,
    /// Super reserve in working days.
    pub super_d: Option<f64>,
    /// Key of the activity's plain minute calendar in `cals`.
    pub cal: Option<String>,
    /// Lagged FS successors: [late start of the successor, lag in units, lag calendar key].
    pub lags: Option<Vec<(f64, f64, String)>>,
}

/// One activity of the input.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Act {
    /// Activity id.
    pub id: Value,
    /// Non-blank Spider file cells by code.
    #[serde(default)]
    pub cells: BTreeMap<String, String>,
    /// P6 task_id.
    pub p6: Option<String>,
    /// References: [kind, target].
    #[serde(default)]
    pub refs: Vec<(Value, Value)>,
    /// Switch mode (`a.sw.mode`).
    pub sw: Option<Value>,
    /// Minimum continuous performance (`a.intr.minChunk`).
    pub chunk: Option<f64>,
    /// Work stages on the schedule on screen: [start day, finish day (exclusive)].
    pub stages: Option<Vec<(f64, f64)>>,
    /// Time-location chart start / finish location.
    pub loc: Option<(String, String)>,
    /// Has predecessors and progress.
    #[serde(default)]
    pub started: bool,
    /// Start on screen (`cpm.S[id]`).
    #[serde(rename = "S", default, deserialize_with = "present")]
    pub s: Option<Value>,
    /// Finish on screen (`cpm.F[id]`).
    #[serde(rename = "F", default, deserialize_with = "present")]
    pub f: Option<Value>,
    /// Duration in days.
    pub dur: Option<f64>,
    /// Baseline start.
    #[serde(rename = "bS", default, deserialize_with = "present")]
    pub b_s: Option<Value>,
    /// Baseline finish.
    #[serde(rename = "bF", default, deserialize_with = "present")]
    pub b_f: Option<Value>,
    /// Compared start.
    #[serde(rename = "cS", default, deserialize_with = "present")]
    pub c_s: Option<Value>,
    /// Compared finish.
    #[serde(rename = "cF", default, deserialize_with = "present")]
    pub c_f: Option<Value>,
    /// Demand by resource (with a resource centre).
    pub req: Option<BTreeMap<String, Value>>,
    /// Load percent by resource (with a resource centre).
    pub load: Option<BTreeMap<String, Value>>,
    /// Done + remaining days (with a resource centre).
    pub work: Option<f64>,
    /// Hours per day of the activity's calendar (with a resource centre).
    pub hpd: Option<f64>,
    /// The minute-CPM / float row (not for a milestone).
    pub sp: Option<SpRow>,
    /// Key of the day-grid calendar in `dcals`.
    pub cal: Option<String>,
}

/// `attrsInput(project, ctx, h)` of attrs.js.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttrsInput {
    /// UTC ms of day 0.
    pub day0: f64,
    /// The project has a Spider source.
    pub spider: bool,
    /// Some activity has a baseline date.
    pub baseline: bool,
    /// A compared schedule is on.
    pub compared: bool,
    /// The schedule on screen has starts.
    pub has_s: bool,
    /// Members of every resource centre (none: no centre).
    pub members: Option<Vec<String>>,
    /// Links of the Spider file: [successor code, f_BrokenLink].
    pub broken: Option<Vec<(String, Value)>>,
    /// Out-of-sequence successors (integrity.js), without a Spider link table.
    pub out_of_seq: Option<Vec<Value>>,
    /// Calculation report: [activity id, msg, type].
    #[serde(default)]
    pub viol: Vec<(Value, Value, Value)>,
    /// Payment schedule milestones: [activity id, kind].
    #[serde(default)]
    pub pay: Vec<(Value, Value)>,
    /// Notices: [activity id, status].
    #[serde(default)]
    pub notices: Vec<(Value, Value)>,
    /// Minute calendars by key.
    #[serde(default)]
    pub cals: BTreeMap<String, WorkCal>,
    /// Day-grid calendars by key.
    #[serde(default)]
    pub dcals: BTreeMap<String, DayCal>,
    /// The activities.
    pub acts: Vec<Act>,
}

fn text(s: String) -> Value {
    Value::String(s)
}

fn number(x: f64) -> Result<Value, InputError> {
    match serde_json::Number::from_f64(x) {
        Some(n) => Ok(Value::Number(n)),
        None => refuse("a field value that is not finite"),
    }
}

/// `x || y` of two strings.
fn or(x: String, y: impl FnOnce() -> String) -> String {
    if x.is_empty() { y() } else { x }
}

fn yn(b: bool) -> String {
    if b { "Yes" } else { "No" }.into()
}

/// A number or a blank of a demand / load map (`+x` / `num(x)` agree on these); any other type is refused.
fn amount(m: &BTreeMap<String, Value>, k: &str) -> Result<Option<f64>, InputError> {
    match m.get(k) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::Number(n)) => Ok(n.as_f64()),
        Some(_) => refuse("a demand or load that is not a number"),
    }
}

/// The rows of every activity (`attrsRows`).
pub fn attrs_rows(inp: &AttrsInput) -> Result<Vec<Vec<Value>>, InputError> {
    let broken: Vec<Value> = match (&inp.broken, &inp.out_of_seq) {
        (Some(links), _) => links
            .iter()
            .filter(|(_, b)| matches!(b, Value::String(s) if s == "Yes"))
            .map(|(c, _)| Value::String(c.clone()))
            .collect(),
        (None, Some(o)) => o.clone(),
        (None, None) => Vec::new(),
    };
    let mut pay: Vec<(&Value, &str)> = Vec::new(); // a Map: a later milestone of the same activity wins
    for (id, k) in &inp.pay {
        let kind = if matches!(k, Value::String(s) if s == "advance") {
            "Advance"
        } else {
            "Payment"
        };
        match pay
            .iter_mut()
            .find(|(x, _)| js::strict_eq(Some(x), Some(id)))
        {
            Some(p) => p.1 = kind,
            None => pay.push((id, kind)),
        }
    }
    let noted: Vec<&Value> = inp
        .notices
        .iter()
        .filter(|(_, s)| matches!(s, Value::String(s) if s == "sent"))
        .map(|(id, _)| id)
        .collect();
    let cals: BTreeMap<&String, WorkCal> = inp
        .cals
        .iter()
        .map(|(k, c)| c.clone().checked().map(|c| (k, c)))
        .collect::<Result<_, _>>()?;
    let wc = |k: &String| {
        cals.get(k)
            .ok_or_else(|| InputError(format!("minute calendar {k} is not in the input")))
    };
    let iso = |d: f64| js::iso_of_day(inp.day0, d);

    inp.acts
        .iter()
        .map(|a| {
            let cell = |code: &str| a.cells.get(code).cloned().unwrap_or_default();
            // ASSUMED (attrs.js): a flag the file does not write takes the value every export writes
            let flag = |code: &str, def: &str, model: Option<String>| {
                model.unwrap_or_else(|| or(cell(code), || def.into()))
            };
            let status = |has: bool,
                          s: &Option<Value>,
                          f: &Option<Value>,
                          kind: &str,
                          code: &str|
             -> String {
                if !has {
                    return cell(code);
                }
                if js::nullish(s.as_ref()) && js::nullish(f.as_ref()) {
                    return format!("Absent in {kind}");
                }
                if inp.has_s
                    && (!js::strict_eq(a.s.as_ref(), s.as_ref())
                        || !js::strict_eq(a.f.as_ref(), f.as_ref()))
                {
                    format!("Differs in {kind}")
                } else {
                    String::new()
                }
            };
            let id_str = js::string_of(&a.id)?;
            let joined = |parts: Vec<Option<&Value>>| -> Result<String, InputError> {
                Ok(parts
                    .into_iter()
                    .map(js::join_part)
                    .collect::<Result<Vec<_>, _>>()?
                    .join("; "))
            };
            let folder = joined(
                a.refs
                    .iter()
                    .filter(|(k, _)| matches!(k, Value::String(s) if s == "document"))
                    .map(|(_, t)| Some(t))
                    .collect(),
            )?;
            let error = joined(
                inp.viol
                    .iter()
                    .filter(|(id, _, _)| js::strict_eq(Some(id), Some(&a.id)))
                    .map(|(_, msg, ty)| {
                        if js::truthy(Some(msg)) {
                            Some(msg)
                        } else {
                            Some(ty)
                        }
                    })
                    .collect(),
            )?;
            let spec = pay
                .iter()
                .find(|(id, _)| js::strict_eq(Some(id), Some(&a.id)))
                .map_or_else(String::new, |p| p.1.to_owned());
            let use_formula = js::truthy(a.sw.as_ref())
                .then(|| yn(matches!(&a.sw, Some(Value::String(s)) if s == "formula")));
            let intr = match a.chunk {
                Some(c) if c > 0.0 => js::num_string(c),
                _ => String::new(),
            };
            let split = match &a.stages {
                Some(st) => st
                    .iter()
                    .map(|&(s, f)| Ok(format!("{} - {}", iso(s)?, iso(f - 1.0)?)))
                    .collect::<Result<Vec<_>, InputError>>()?
                    .join("; "),
                None => String::new(),
            };
            let (loc_s, loc_f) = a.loc.clone().unwrap_or_default();
            let me = Value::String(id_str);
            let broken_link = if !inp.spider && !a.started {
                "No".into()
            } else {
                yn(broken.iter().any(|b| js::strict_eq(Some(b), Some(&me))))
            };
            let noted_start = noted
                .iter()
                .any(|id| js::strict_eq(Some(id), Some(&a.id)))
                .then(|| "Yes".to_owned());
            let fin_latest = super_fin(inp, a, &wc, &iso)?;
            let (quan, hour) = match &inp.members {
                None => (Value::Null, Value::Null),
                Some(m) => {
                    let (req, load) = (
                        a.req.clone().unwrap_or_default(),
                        a.load.clone().unwrap_or_default(),
                    );
                    let (mut q, mut w) = (0.0, 0.0);
                    for r in m {
                        let (n, l) = (amount(&req, r)?, amount(&load, r)?.unwrap_or(100.0));
                        let v = n.unwrap_or(0.0) * l / 100.0;
                        if v > 0.0 {
                            q += v; // resMaster.js centreQuantity without windows: the members assigned
                        }
                        w += n.unwrap_or(0.0) * l / 100.0;
                    }
                    let (work, hpd) = (a.work.unwrap_or(f64::NAN), a.hpd.unwrap_or(f64::NAN));
                    (number(q)?, number(work * hpd * w)?)
                }
            };
            Ok(vec![
                text(cell("Type")),
                text(or(cell("f_UniId"), || a.p6.clone().unwrap_or_default())),
                text(cell("ObjCode")),
                text(cell("f_CodeIdent")),
                text(or(folder, || cell("Folder"))),
                text(cell("f_FontColor")),
                text(cell("f_RowColor")),
                text(or(error, || cell("f_Error"))),
                text(or(spec, || cell("f_SpecType"))),
                text(flag("f_AutoMileStone", "No", None)),
                text(flag("f_TakeInSched", "Yes", None)),
                text(flag("f_UseFormula", "Yes", use_formula)),
                text(flag("f_Aggregated", "No", None)),
                text(flag("f_UsePercProdAssign", "No", None)),
                text(cell("f_PercProdAssign")),
                text(cell("f_InterruptCode")),
                text(or(cell("f_InterruptNotLongDur"), || intr)),
                text(or(split, || cell("f_SplitDatesText"))),
                text(or(loc_s, || cell("LocStart"))),
                text(or(loc_f, || cell("LocFin"))),
                text(cell("f_PortBoundBeg")),
                text(cell("f_PortBoundEnd")),
                text(broken_link),
                text(flag("f_BrokenLink2", "No", None)),
                text(flag("f_NotedStart", "No", noted_start)),
                text(status(
                    inp.baseline,
                    &a.b_s,
                    &a.b_f,
                    "baseline",
                    "f_CompStatus",
                )),
                text(status(
                    inp.compared,
                    &a.c_s,
                    &a.c_f,
                    "compared",
                    "f_CompStatusCompared",
                )),
                text(flag("CalcDif", "No", None)),
                text(fin_latest),
                quan,
                hour,
            ])
        })
        .collect()
}

/// Finish [Latest]: the early finish moved by the super reserve in the activity's own calendar (Spider minute CPM; day grid: whole working days).
fn super_fin<'c>(
    inp: &AttrsInput,
    a: &Act,
    wc: &impl Fn(&String) -> Result<&'c WorkCal, InputError>,
    iso: &impl Fn(f64) -> Result<String, InputError>,
) -> Result<String, InputError> {
    let Some(r) = &a.sp else {
        return Ok(String::new());
    };
    if let (Some(ef), Some(sup), true) = (r.ef, r.sup, inp.spider) {
        let Some(ck) = &r.cal else {
            return Ok(String::new());
        };
        let c = wc(ck)?;
        // no super float and a lagged FS successor sets the finish: Spider writes LS(succ) - lag as the next working start (ASSUMED, attrs.js)
        if sup == 0.0 {
            for (ls, lag, lc) in r.lags.as_deref().unwrap_or_default() {
                let m = wc(lc)?.add(*ls, -lag);
                if c.snap_finish(m) == ef {
                    return js::minute(c.snap_start(m));
                }
            }
        }
        return js::minute(c.add(ef, sup));
    }
    let f = match a.f.as_ref() {
        None | Some(Value::Null) => return Ok(String::new()),
        Some(Value::Number(n)) => n
            .as_i64()
            .ok_or_else(|| InputError("a day-grid finish that is not a whole day".into()))?,
        Some(_) => return refuse("a day-grid finish that is not a number"),
    };
    let (Some(sd), Some(cal)) = (r.super_d, a.cal.as_ref().and_then(|k| inp.dcals.get(k))) else {
        return Ok(String::new());
    };
    let g = cal.add_work(f, js::round(sd) as i64)?;
    iso((if a.dur.is_some_and(|d| d > 0.0) {
        g - 1
    } else {
        g
    }) as f64)
}
