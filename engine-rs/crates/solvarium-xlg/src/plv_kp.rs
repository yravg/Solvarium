//! `analysis/xlg/plvKp.js` (canvas row 9, board 41, cards XLG-80..84): the PLV book's KP Gantt. KP in km, joint length in m, moments
//! in minutes. `plvBook` (the 13 sheets and the file name), `kpRows` / `setKp` / `labelOf` / `jointsOf` (rows with km, joints and a
//! generated label), `layDays` / `rollingRate` / `layForecast` / `scenarios` (end of lay with the no-pipe hold), `startGates` /
//! `arTicks` and `kpStrip` (actual against baseline KP per line). Equal to the JS on `golden/xlg-plv.json`.
//!
//! Not ported: a text, list or object where the JS adds (`cutoff`, `joints`, `kpFrom` in `kpStrip`; JS joins strings) and a label KP
//! that is not a number (JS `toFixed` throws a TypeError): refused ([`PlvKpError::BadInput`]).

use std::fmt;

use serde_json::{Value, json};

use crate::field_issue;
use crate::field_time::DAY;
use crate::js::{self, Obj, g, jstr, n, num, obj};

/// The 13 sheets of the standard PLV book; the second (None) is the `<code>-Sch. DD-MMM` sheet of the cut-off
pub const PLV_SHEETS: [Option<&str>; 13] = [
    Some("Settings"),
    None,
    Some("KES Dashboard"),
    Some("S-Curve"),
    Some("Logbook"),
    Some("Lay Log"),
    Some("Pipe Tally"),
    Some("Cargo & Shipments"),
    Some("Crossings"),
    Some("A&R Log"),
    Some("Punch List"),
    Some("Final Deliverables"),
    Some("Change Log"),
];

/// Refusals of plvKp (the text is the JS Error message)
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PlvKpError {
    /// `layForecast` / `scenarios`: a rate that is not above 0
    Rate,
    /// Rust only: an argument is not the object or list the JS reads, a KP that is not a number in a label, or a text where JS adds
    BadInput(&'static str),
}

impl fmt::Display for PlvKpError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Rate => write!(f, "plvKp: lay rate must be above 0 joints per day"),
            Self::BadInput(w) => write!(f, "plvKp: {w}"),
        }
    }
}

impl std::error::Error for PlvKpError {}

type R<T> = Result<T, PlvKpError>;

fn add(v: Option<&Value>) -> R<f64> {
    js::addend(v).ok_or(PlvKpError::BadInput(
        "a moment, joint count or KP is text, a list or an object",
    ))
}

fn list<'a>(v: Option<&'a Value>, what: &'static str) -> R<&'a Vec<Value>> {
    js::arr(v).ok_or(PlvKpError::BadInput(what))
}

fn object(v: &Value) -> R<&Value> {
    if v.is_null() {
        Err(PlvKpError::BadInput("an argument or list entry is null"))
    } else {
        Ok(v)
    }
}

/// `plvBook({ project = 'P1', vessel = 'Kestrel', code = 'KES', cutoff, rev = 0 })` -> `{ name, sheets }`
///
/// # Errors
/// [`PlvKpError::BadInput`] for a null argument.
pub fn plv_book(a: &Value) -> R<Value> {
    let a = object(a)?;
    let or = |k: &str, d: Value| g(a, k).cloned().unwrap_or(d);
    let fname = obj([
        ("project", Some(or("project", json!("P1")))),
        ("type", Some(json!("PLB"))),
        ("vessel", Some(or("vessel", json!("Kestrel")))),
        ("kind", Some(json!("Pipelay"))),
        ("cutoff", g(a, "cutoff").cloned()),
        ("rev", Some(or("rev", json!(0)))),
    ]);
    let code = or("code", json!("KES"));
    let cutoff = num(g(a, "cutoff"));
    let sheets: Vec<Value> = PLV_SHEETS
        .iter()
        .map(|s| {
            json!(s.map_or_else(
                || field_issue::sheet_name(Some(&code), cutoff),
                String::from
            ))
        })
        .collect();
    Ok(json!({ "name": field_issue::file_name(&fname), "sheets": sheets }))
}

/// `jointsOf(km, jointLen)`: `Math.round(km x 1000 / jointLen)`
#[must_use]
pub fn joints_of(km: f64, joint_len: f64) -> f64 {
    js::math_round(km * 1000.0 / joint_len)
}

fn kp3(v: Option<&Value>) -> R<String> {
    v.and_then(Value::as_f64)
        .map(|x| js::to_fixed(x, 3))
        .ok_or(PlvKpError::BadInput("a label KP must be a number"))
}

/// `labelOf(r)`: `Lay KP 1.234 to 5.678`, `Crossing X1 at KP 1.234`, else the row's text or id (None = undefined)
///
/// # Errors
/// [`PlvKpError::BadInput`] for a lay or crossing row whose KP is not a number.
pub fn label_of(r: &Value) -> R<Option<Value>> {
    let kind = g(r, "kind");
    if js::is(kind, "lay") {
        return Ok(Some(json!(format!(
            "Lay KP {} to {}",
            kp3(g(r, "kpFrom"))?,
            kp3(g(r, "kpTo"))?
        ))));
    }
    if js::is(kind, "crossing") {
        return Ok(Some(json!(format!(
            "Crossing {} at KP {}",
            jstr(g(r, "id")),
            kp3(g(r, "kpFrom"))?
        ))));
    }
    Ok(if js::truthy(g(r, "text")) {
        g(r, "text")
    } else {
        g(r, "id")
    }
    .cloned())
}

/// `kpRows(rows, lines)`: a line header row where the line changes, then each row with km (lay rows, 3 decimals), joints and label
///
/// # Errors
/// [`PlvKpError::BadInput`] for non-list arguments, a lay row whose line is unknown or a label KP that is not a number.
pub fn kp_rows(rows: &Value, lines: &Value) -> R<Value> {
    let mut by: js::OMap<&Value> = js::OMap::new();
    for l in list(Some(lines), "lines must be a list")? {
        by.set(js::key(g(object(l)?, "line")), l);
    }
    let mut out = Vec::new();
    let mut last = Some(Value::Null);
    for r in list(Some(rows), "rows must be a list")? {
        let r = object(r)?;
        let line = g(r, "line");
        let found = if js::truthy(line) {
            by.get(&js::key(line)).copied()
        } else {
            None
        };
        let changed = !js::strict_eq(line, last.as_ref());
        if changed && let Some(l) = found {
            out.push(obj([
                ("id", Some(Value::Null)),
                ("line", g(l, "line").cloned()),
                ("kind", Some(json!("line"))),
                (
                    "label",
                    Some(json!(format!(
                        "{} {} {}-{} {}",
                        jstr(g(l, "line")),
                        jstr(g(l, "sealine")),
                        jstr(g(l, "from")),
                        jstr(g(l, "to")),
                        jstr(g(l, "size"))
                    ))),
                ),
                ("kpFrom", g(l, "kpFrom").cloned()),
                ("kpTo", g(l, "kpTo").cloned()),
                (
                    "km",
                    Some(n(js::round(num(g(l, "kpTo")) - num(g(l, "kpFrom")), 3))),
                ),
                ("joints", g(l, "joints").cloned()),
            ]));
        }
        last = line.cloned();
        let km = if js::is(g(r, "kind"), "lay") {
            Some(js::round(num(g(r, "kpTo")) - num(g(r, "kpFrom")), 3))
        } else {
            None
        };
        let joints = match km {
            None => Value::Null,
            Some(km) => {
                let len = match found {
                    Some(l) => g(l, "jointLen"),
                    None if js::nullish(line) || js::truthy(line) => {
                        return Err(PlvKpError::BadInput("a lay row names no known line"));
                    }
                    None => None,
                };
                n(joints_of(km, num(len)))
            }
        };
        let label = label_of(r)?;
        let mut o = js::spread(Some(r));
        o.insert("km".into(), km.map_or(Value::Null, n));
        o.insert("joints".into(), joints);
        js::put(&mut o, "label", label.as_ref());
        out.push(Value::Object(o));
    }
    Ok(Value::Array(out))
}

/// `setKp(rows, id, { kpFrom, kpTo })`: the row `id` with the new KP from / to (an absent one keeps its value); no other row changes
///
/// # Errors
/// [`PlvKpError::BadInput`] for a non-list `rows` or a null KP argument.
pub fn set_kp(rows: &Value, id: Option<&Value>, kp: &Value) -> R<Value> {
    let kp = object(kp)?;
    let mut out = Vec::new();
    for r in list(Some(rows), "rows must be a list")? {
        if !js::strict_eq(g(object(r)?, "id"), id) {
            out.push(r.clone());
            continue;
        }
        let mut o = js::spread(Some(r));
        for k in ["kpFrom", "kpTo"] {
            let v = js::coalesce(g(kp, k), g(r, k));
            js::put(&mut o, k, v);
        }
        out.push(Value::Object(o));
    }
    Ok(Value::Array(out))
}

/// `layDays(km, jointLen, rate)`: km x 1000 / joint length / rate
#[must_use]
pub fn lay_days(km: f64, joint_len: f64, rate: f64) -> f64 {
    km * 1000.0 / joint_len / rate
}

/// `rollingRate(shifts, cutoff, n = 7)`: joints laid on the n days before the cut-off day and their mean
///
/// # Errors
/// [`PlvKpError::BadInput`].
pub fn rolling_rate(shifts: &Value, cutoff: Option<&Value>, days: Option<&Value>) -> R<Value> {
    let d1 = num(cutoff) / DAY;
    let nd = days.cloned().unwrap_or(json!(7));
    let lo = d1 - num(Some(&nd));
    let mut sum = 0.0;
    for s in list(Some(shifts), "shifts must be a list")? {
        let s = object(s)?;
        let day = num(g(s, "day"));
        if day >= lo && day < d1 {
            sum += add(g(s, "joints"))?;
        }
    }
    let rate = sum / num(Some(&nd));
    Ok(json!({ "joints": n(sum), "days": nd, "rate": n(rate) }))
}

/// `layForecast({ cutoff, remaining, rate, onDeck, lineLeft, nextArrival, fixedH })` -> `{ end, hold, stockOut }` in minutes
///
/// # Errors
/// [`PlvKpError::Rate`] for a rate not above 0; [`PlvKpError::BadInput`].
pub fn lay_forecast(a: &Value) -> R<Value> {
    let a = object(a)?;
    let rate = num(g(a, "rate"));
    if rate.is_nan() || rate <= 0.0 {
        return Err(PlvKpError::Rate);
    }
    let cutoff = add(g(a, "cutoff"))?;
    let stock_out = cutoff + num(g(a, "onDeck")) / rate * DAY;
    let hold = if js::gt(g(a, "lineLeft"), g(a, "onDeck")) && !js::nullish(g(a, "nextArrival")) {
        js::max(0.0, num(g(a, "nextArrival")) - stock_out)
    } else {
        0.0
    };
    let end = cutoff + num(g(a, "remaining")) / rate * DAY + hold + num(g(a, "fixedH")) * 60.0;
    Ok(json!({ "end": n(end), "hold": n(hold), "stockOut": n(stock_out) }))
}

/// `scenarios({ plan, target, allowance, rolling, ...f })`: the plan, rolling 7-day and target-less-allowance forecasts
///
/// # Errors
/// The [`lay_forecast`] refusals.
pub fn scenarios(a: &Value) -> R<Value> {
    let a = object(a)?;
    let target = n(js::round(
        num(g(a, "target")) * (1.0 - num(g(a, "allowance"))),
        1,
    ));
    let mut out = Vec::new();
    for (id, rate) in [
        ("plan", g(a, "plan").cloned()),
        ("rolling", g(a, "rolling").cloned()),
        ("target", Some(target)),
    ] {
        let mut f: Obj = js::spread(Some(a));
        for k in ["plan", "target", "allowance", "rolling"] {
            f.remove(k);
        }
        js::put(&mut f, "rate", rate.as_ref());
        let lf = lay_forecast(&Value::Object(f))?;
        let mut o = Obj::new();
        o.insert("id".into(), json!(id));
        js::put(&mut o, "rate", rate.as_ref());
        o.extend(js::spread(Some(&lf)));
        out.push(Value::Object(o));
    }
    Ok(Value::Array(out))
}

/// `startGates(gates, line)`: the gates of `line` that are not closed; ready when none is open
///
/// # Errors
/// [`PlvKpError::BadInput`].
pub fn start_gates(gates: &Value, line: Option<&Value>) -> R<Value> {
    let mut open = Vec::new();
    for x in list(Some(gates), "gates must be a list")? {
        let x = object(x)?;
        if js::strict_eq(g(x, "line"), line) && !js::is(g(x, "state"), "closed") {
            open.push(x.clone());
        }
    }
    Ok(obj([
        ("line", line.cloned()),
        ("ready", Some(json!(open.is_empty()))),
        ("open", Some(Value::Array(open))),
    ]))
}

/// `arTicks(events, rows, lines)`: each A&R event's KP (joint x joint length) and the lay row whose KP range holds it
///
/// # Errors
/// [`PlvKpError::BadInput`].
pub fn ar_ticks(events: &Value, rows: &Value, lines: &Value) -> R<Value> {
    let mut len: js::OMap<Option<Value>> = js::OMap::new();
    for l in list(Some(lines), "lines must be a list")? {
        let l = object(l)?;
        len.set(js::key(g(l, "line")), g(l, "jointLen").cloned());
    }
    let rows = list(Some(rows), "rows must be a list")?;
    let mut out = Vec::new();
    for e in list(Some(events), "events must be a list")? {
        let e = object(e)?;
        let jl = len.get(&js::key(g(e, "line"))).and_then(Option::as_ref);
        let kp = js::round(num(g(e, "joint")) * num(jl) / 1000.0, 3);
        let mut row = None;
        for r in rows {
            let r = object(r)?;
            if js::is(g(r, "kind"), "lay")
                && js::strict_eq(g(r, "line"), g(e, "line"))
                && kp >= num(g(r, "kpFrom"))
                && kp <= num(g(r, "kpTo"))
            {
                row = Some(r);
                break;
            }
        }
        out.push(obj([
            ("id", g(e, "id").cloned()),
            ("line", g(e, "line").cloned()),
            ("kp", Some(n(kp))),
            (
                "row",
                match row {
                    Some(r) => g(r, "id").cloned(),
                    None => Some(Value::Null),
                },
            ),
            ("critical", g(e, "critical").cloned()),
        ]));
    }
    Ok(Value::Array(out))
}

/// `kpStrip({ lines, shifts, baseline, cutoff })`: joints laid per line before the cut-off and the KP they reach, against the
/// baseline lay segments (a segment counts in proportion to the time passed)
///
/// # Errors
/// [`PlvKpError::BadInput`].
pub fn kp_strip(a: &Value) -> R<Value> {
    let a = object(a)?;
    let cutoff = g(a, "cutoff");
    let shifts = list(g(a, "shifts"), "shifts must be a list")?;
    let baseline = list(g(a, "baseline"), "baseline must be a list")?;
    let mut out = Vec::new();
    for l in list(g(a, "lines"), "lines must be a list")? {
        let l = object(l)?;
        let mut laid = 0.0;
        for s in shifts {
            let s = object(s)?;
            if js::strict_eq(g(s, "line"), g(l, "line")) && num(g(s, "day")) * DAY < num(cutoff) {
                laid += add(g(s, "joints"))?;
            }
        }
        let mut plan = 0.0;
        for x in baseline {
            let x = object(x)?;
            if js::strict_eq(g(x, "line"), g(l, "line")) && js::is(g(x, "kind"), "lay") {
                let (t0, t1) = (num(g(x, "t0")), num(g(x, "t1")));
                plan += num(g(x, "joints"))
                    * js::min(1.0, js::max(0.0, (num(cutoff) - t0) / (t1 - t0)));
            }
        }
        let from = add(g(l, "kpFrom"))?;
        let kp = |j: f64| {
            n(js::round(
                js::min(num(g(l, "kpTo")), from + j * num(g(l, "jointLen")) / 1000.0),
                3,
            ))
        };
        out.push(obj([
            ("line", g(l, "line").cloned()),
            ("laid", Some(n(laid))),
            ("kp", Some(kp(laid))),
            ("kpTo", g(l, "kpTo").cloned()),
            ("baselineKp", Some(kp(plan))),
        ]));
    }
    Ok(Value::Array(out))
}
