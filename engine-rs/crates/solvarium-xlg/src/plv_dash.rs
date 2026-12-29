//! `analysis/xlg/plvDash.js` (canvas row 9, board 45, cards XLG-96..99): the PLV book's Dashboard. Moments in minutes, hours
//! decimal. `kmWeights` / `progressAt` / `sCurve` (line weight = km share, inside a line start-up 5, lay 75 by joints, crossings 5,
//! lay-down 5, survey 10), `forecastHistory`, `vesselTimePlv` (hours by class, downtime by cause and party, in tenths), `plvTiles`
//! and `signOff`. Equal to the JS on `golden/xlg-plv.json`.
//!
//! Not ported: a sort comparator that is not consistent (a NaN `at` in `forecastHistory`) is not V8-exact; a log or list that is not
//! an array, a time-log code that is not text where the JS calls `startsWith`, a `km` that is not a number (JS `toFixed`), a missing
//! Lay row and null arguments or entries (JS TypeError) are refused ([`PlvDashError::BadInput`]).

use std::fmt;

use serde_json::{Value, json};

use crate::js::{self, g, jstr, n, num, num_str, obj};

/// The weights of a line's steps in percent
pub const LINE_STEPS: [(&str, f64); 5] = [
    ("startup", 5.0),
    ("lay", 75.0),
    ("crossing", 5.0),
    ("laydown", 5.0),
    ("survey", 10.0),
];

/// The vessel time classes in report order
pub const VESSEL_CLASSES: [&str; 5] = ["Lay", "Other ops", "Mob", "Demob", "Downtime"];

/// Refusals of plvDash (all Rust only: the JS throws a TypeError there)
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PlvDashError {
    /// An argument is not the object, list, text or number the JS reads
    BadInput(&'static str),
}

impl fmt::Display for PlvDashError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::BadInput(w) => write!(f, "plvDash: {w}"),
        }
    }
}

impl std::error::Error for PlvDashError {}

type R<T> = Result<T, PlvDashError>;

fn objects<'a>(v: Option<&'a Value>, what: &'static str) -> R<&'a Vec<Value>> {
    let l = js::arr(v).ok_or(PlvDashError::BadInput(what))?;
    if l.iter().any(Value::is_null) {
        return Err(PlvDashError::BadInput("a list entry is null"));
    }
    Ok(l)
}

fn object(v: &Value) -> R<&Value> {
    if v.is_null() {
        Err(PlvDashError::BadInput("an argument is null"))
    } else {
        Ok(v)
    }
}

fn span(l: &Value) -> f64 {
    num(g(l, "kpTo")) - num(g(l, "kpFrom"))
}

/// `kmWeights(lines)`: total km (3 decimals) and per line its km, weight (km share) and percent (1 decimal)
///
/// # Errors
/// [`PlvDashError::BadInput`].
pub fn km_weights(lines: &Value) -> R<Value> {
    let ls = objects(Some(lines), "lines must be a list")?;
    let km = ls.iter().fold(0.0, |a, l| a + span(l));
    let rows: Vec<Value> = ls
        .iter()
        .map(|l| {
            let d = span(l);
            obj([
                ("line", g(l, "line").cloned()),
                ("km", Some(n(js::round(d, 3)))),
                ("w", Some(n(d / km))),
                ("pct", Some(n(js::round(100.0 * d / km, 1)))),
            ])
        })
        .collect();
    Ok(json!({ "km": n(js::round(km, 3)), "rows": rows }))
}

fn step(kind: &str) -> f64 {
    LINE_STEPS
        .iter()
        .find(|(k, _)| *k == kind)
        .map_or(f64::NAN, |(_, w)| *w)
}

/// `progressAt({ lines, events }, t)`: weighted percent complete at moment t (1 decimal); a lay segment counts in proportion to
/// the time passed, a milestone once `at <= t`
///
/// # Errors
/// [`PlvDashError::BadInput`].
pub fn progress_at(a: &Value, t: Option<&Value>) -> R<Value> {
    let a = object(a)?;
    let lines = g(a, "lines");
    let ls = objects(lines, "lines must be a list")?;
    let km = ls.iter().fold(0.0, |s, l| s + span(l));
    let mut w: js::OMap<f64> = js::OMap::new();
    for l in ls {
        w.set(js::key(g(l, "line")), span(l) / km);
    }
    let events = if ls.is_empty() {
        &[][..]
    } else {
        objects(g(a, "events"), "events must be a list")?.as_slice()
    };
    let tn = num(t);
    let mut p = 0.0;
    for l in ls {
        let ev: Vec<&Value> = events
            .iter()
            .filter(|e| js::strict_eq(g(e, "line"), g(l, "line")))
            .collect();
        let cx = js::uf(
            ev.iter()
                .filter(|e| js::is(g(e, "kind"), "crossing"))
                .count(),
        );
        let wl = w.get(&js::key(g(l, "line"))).copied().unwrap_or(f64::NAN);
        for e in ev {
            if js::is(g(e, "kind"), "lay") {
                let (t0, t1) = (num(g(e, "t0")), num(g(e, "t1")));
                p += wl
                    * step("lay")
                    * (num(g(e, "joints")) / num(g(l, "joints")))
                    * js::min(1.0, js::max(0.0, (tn - t0) / (t1 - t0)));
            } else if js::le(g(e, "at"), t) {
                let s = if js::is(g(e, "kind"), "crossing") {
                    step("crossing") / cx
                } else {
                    step(&jstr(g(e, "kind")))
                };
                p += wl * s;
            }
        }
    }
    Ok(n(js::round(p, 1)))
}

/// `sCurve({ lines, actual, baseline, points })`: per point moment the actual and planned percent complete
///
/// # Errors
/// [`PlvDashError::BadInput`].
pub fn s_curve(a: &Value) -> R<Value> {
    let a = object(a)?;
    let at = |ev: Option<&Value>, t: &Value| {
        let mut o = js::Obj::new();
        js::put(&mut o, "lines", g(a, "lines"));
        js::put(&mut o, "events", ev);
        progress_at(&Value::Object(o), Some(t))
    };
    let mut out = Vec::new();
    for t in js::arr(g(a, "points")).ok_or(PlvDashError::BadInput("points must be a list"))? {
        out.push(json!({ "t": t, "actual": at(g(a, "actual"), t)?, "planned": at(g(a, "baseline"), t)? }));
    }
    Ok(Value::Array(out))
}

/// `forecastHistory({ kept, current, baselineEnd, actualEnd })`: the kept forecasts (one per cut-off, the current one replacing its
/// cut-off) sorted by cut-off, rate to 1 decimal, variance to the baseline end in days, and the actual variance once finished
///
/// # Errors
/// [`PlvDashError::BadInput`].
pub fn forecast_history(a: &Value) -> R<Value> {
    let a = object(a)?;
    let current = g(a, "current")
        .filter(|c| !c.is_null())
        .ok_or(PlvDashError::BadInput("current must be an object"))?;
    let mut rows: Vec<&Value> = objects(g(a, "kept"), "kept must be a list")?
        .iter()
        .filter(|k| !js::strict_eq(g(k, "at"), g(current, "at")))
        .collect();
    rows.push(current);
    js::sort_by(&mut rows, &mut |x: &&Value, y: &&Value| {
        js::ord(num(g(x, "at")) - num(g(y, "at")))
    });
    let (base, actual) = (g(a, "baselineEnd"), g(a, "actualEnd"));
    let rows: Vec<Value> = rows
        .into_iter()
        .map(|k| {
            let mut o = js::spread(Some(k));
            o.insert("rate".into(), n(js::round(num(g(k, "rate")), 1)));
            o.insert("vsBaseline".into(), n(num(g(k, "end")) - num(base)));
            Value::Object(o)
        })
        .collect();
    let vs = if js::nullish(actual) {
        Value::Null
    } else {
        n(num(actual) - num(base))
    };
    Ok(obj([
        ("rows", Some(Value::Array(rows))),
        ("baselineEnd", base.cloned()),
        ("actualEnd", actual.cloned()),
        ("actualVs", Some(vs)),
    ]))
}

fn class(code: Option<&Value>) -> R<&'static str> {
    Ok(if js::is(code, "O>PL>PL") {
        "Lay"
    } else if js::is(code, "MOB") {
        "Mob"
    } else if js::is(code, "DEMOB") {
        "Demob"
    } else if code
        .and_then(Value::as_str)
        .ok_or(PlvDashError::BadInput("every time log code must be text"))?
        .starts_with("S>")
    {
        "Downtime"
    } else {
        "Other ops"
    })
}

/// A Map of tenths keyed by cause or party, holding the key as given
type Tenths = js::OMap<(Option<Value>, f64)>;

fn tally(m: &Tenths) -> Value {
    let mut l: Vec<(Option<Value>, f64)> =
        m.vals.iter().map(|(k, v)| (k.clone(), v / 10.0)).collect();
    js::sort_by(
        &mut l,
        &mut |a: &(Option<Value>, f64), b: &(Option<Value>, f64)| {
            let d = b.1 - a.1;
            if d != 0.0 && !d.is_nan() {
                js::ord(d)
            } else if js::lt(a.0.as_ref(), b.0.as_ref()) {
                std::cmp::Ordering::Less
            } else {
                std::cmp::Ordering::Greater
            }
        },
    );
    Value::Array(
        l.into_iter()
            .map(|(k, h)| obj([("k", k), ("h", Some(n(h)))]))
            .collect(),
    )
}

/// `vesselTimePlv(log)`: hours per class (tenths of an hour summed as integers), percent of the total, downtime by cause and by
/// party (most hours first, then by name)
///
/// # Errors
/// [`PlvDashError::BadInput`].
pub fn vessel_time_plv(log: &Value) -> R<Value> {
    let tenths = |h: Option<&Value>| js::math_round(num(h) * 10.0);
    let mut sum = [0.0; 5];
    let (mut cause, mut party): (Tenths, Tenths) = (js::OMap::new(), js::OMap::new());
    for r in objects(Some(log), "the time log must be a list")? {
        let c = class(g(r, "code"))?;
        let i = VESSEL_CLASSES.iter().position(|x| *x == c).unwrap_or(0);
        if let Some(s) = sum.get_mut(i) {
            *s += tenths(g(r, "h"));
        }
        if c == "Downtime" {
            for (m, f) in [(&mut cause, "cause"), (&mut party, "party")] {
                let blank = json!("");
                let value = g(r, f).filter(|v| js::truthy(Some(v))).unwrap_or(&blank);
                let k = js::key(Some(value));
                let before = m.get(&k).map_or(0.0, |x| x.1);
                let before = if before != 0.0 && !before.is_nan() {
                    before
                } else {
                    0.0
                };
                m.set(k, (Some(value.clone()), before + tenths(g(r, "h"))));
            }
        }
    }
    let total = sum.iter().fold(0.0, |a, b| a + b);
    let rows: Vec<Value> = VESSEL_CLASSES
        .iter()
        .zip(sum)
        .map(|(c, s)| json!({ "cls": c, "h": n(s / 10.0), "pct": if total != 0.0 && !total.is_nan() { n(js::round(100.0 * s / total, 1)) } else { json!(0) } }))
        .collect();
    Ok(
        json!({ "total": n(total / 10.0), "rows": rows, "causes": tally(&cause), "parties": tally(&party), "downtime": n(sum[4] / 10.0) }),
    )
}

/// `plvTiles({ close, time, weatherH, plan = 60, target = 80, jointLen })`: the six dashboard tiles (laid, per day, per hour, km per
/// day, repair rate, downtime), each with its source sheet and readOnly
///
/// # Errors
/// [`PlvDashError::BadInput`] when `close.km` is not a number, the time rows hold no Lay row, or an argument is null.
pub fn plv_tiles(a: &Value) -> R<Value> {
    let a = object(a)?;
    let close = g(a, "close")
        .filter(|c| !c.is_null())
        .ok_or(PlvDashError::BadInput("close must be an object"))?;
    let time = g(a, "time")
        .filter(|c| !c.is_null())
        .ok_or(PlvDashError::BadInput("time must be an object"))?;
    let lay = objects(g(time, "rows"), "time.rows must be a list")?
        .iter()
        .find(|r| js::is(g(r, "cls"), "Lay"))
        .ok_or(PlvDashError::BadInput("the time rows need a Lay row"))?;
    let lay = g(lay, "h");
    let km = g(close, "km")
        .and_then(Value::as_f64)
        .ok_or(PlvDashError::BadInput("close.km must be a number"))?;
    let (d_plan, d_target) = (json!(60), json!(80));
    let plan = g(a, "plan").unwrap_or(&d_plan);
    let target = g(a, "target").unwrap_or(&d_target);
    let s = |k: &str| jstr(g(close, k));
    let r = |x: f64, dp: usize| num_str(js::round(x, dp));
    let (laid, ln, tot, down) = (
        s("laid"),
        num(lay),
        num(g(time, "total")),
        num(g(time, "downtime")),
    );
    let tile = |id: &str, value: String, sub: String, sheet: &str| json!({ "id": id, "value": value, "sub": sub, "source": { "sheet": sheet }, "readOnly": true });
    Ok(json!([
        tile(
            "laid",
            format!("{} km", js::to_fixed(km, 2)),
            format!("{laid} joints"),
            "Lay Log"
        ),
        tile(
            "perDay",
            format!("{} j/d", s("perDay")),
            format!(
                "plan {} · target {} · peak {}",
                jstr(Some(plan)),
                jstr(Some(target)),
                s("peak")
            ),
            "Lay Log"
        ),
        tile(
            "perHour",
            format!("{} j/h", r(num(g(close, "laid")) / ln, 2)),
            format!("{laid} jts / {} h lay", jstr(lay)),
            "Logbook"
        ),
        tile(
            "kmDay",
            format!("{} km/d", r(km / (ln / 24.0), 2)),
            format!(
                "{} lay days · peak {}",
                s("layDays"),
                r(num(g(close, "peak")) * num(g(a, "jointLen")) / 1000.0, 2)
            ),
            "Lay Log"
        ),
        tile(
            "repair",
            format!("{} %", s("repairRate")),
            format!("{} of {laid}", s("repairs")),
            "Lay Log"
        ),
        tile(
            "downtime",
            format!("{} %", r(100.0 * down / tot, 1)),
            format!(
                "{} of {} h · weather {} %",
                jstr(g(time, "downtime")),
                jstr(g(time, "total")),
                r(100.0 * num(g(a, "weatherH")) / tot, 1)
            ),
            "Logbook"
        ),
    ]))
}

/// `signOff(signatures, roles = ['Planner', 'OCM', 'CSR'])`: per required role its signature (or `{ role, at: null }`), how many
/// signed (`at` set) and of how many
///
/// # Errors
/// [`PlvDashError::BadInput`].
pub fn sign_off(signatures: &Value, roles: Option<&Value>) -> R<Value> {
    let mut by: js::OMap<&Value> = js::OMap::new();
    for s in objects(Some(signatures), "signatures must be a list")? {
        by.set(js::key(g(s, "role")), s);
    }
    let dflt = json!(["Planner", "OCM", "CSR"]);
    let roles = js::arr(Some(roles.unwrap_or(&dflt)))
        .ok_or(PlvDashError::BadInput("roles must be a list"))?;
    let find = |r: &Value| by.get(&js::key(Some(r))).copied();
    let rows: Vec<Value> = roles
        .iter()
        .map(|r| {
            find(r)
                .cloned()
                .unwrap_or_else(|| json!({ "role": r, "at": null }))
        })
        .collect();
    let signed = roles
        .iter()
        .filter(|r| !js::nullish(find(r).and_then(|s| g(s, "at"))))
        .count();
    Ok(json!({ "rows": rows, "signed": signed, "of": roles.len() }))
}
