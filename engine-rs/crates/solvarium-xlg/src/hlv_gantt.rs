//! `analysis/xlg/hlvGantt.js` (canvas row 8, board 36, cards XLG-60..64, XLG-165): the HLV book's standard hourly sheet. Moments are
//! integer minutes in the book's local time, hours decimal. `alignCutoff` (a legacy midnight file on the 06:00 report day),
//! `timescale` (6 h columns and their bands), `hoursOf` / `pairLegacyRows` (legacy Plan / Actual / Forecast rows to one activity with
//! three layers), `closePeriod` / `moveWithLock` (closed DPR periods), `splitText` / `textOf` / `transitHours` / `isInterface`,
//! `printPlan` (the 2-week look-ahead preset). Equal to the JS on `golden/xlg-hlv.json`.
//!
//! Not covered: a NaN written into a moved forecast reads back as null on a later push (JS keeps NaN; only for bars without a
//! numeric start / finish), and Rust stops a push or a print that would not end ([`HlvGanttError::Runaway`]; JS loops forever).

use std::collections::{HashMap, HashSet};
use std::fmt;

use serde_json::{Value, json};

use crate::field_time::{DAY, fmt_day, weekday};
use crate::js::{self, el, g, n, num, obj};

const MON: [&str; 12] = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];
const DOW: [&str; 7] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const RUNAWAY: usize = 1_000_000;

/// Refusals of hlvGantt (the text is the JS Error message)
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HlvGanttError {
    /// A moment or delta that is not a whole number of minutes
    Whole(&'static str),
    /// `timescale`: colMin does not divide 1440
    ColMin,
    /// `timescale`: from is off the column edge
    Edge,
    /// `timescale`: not 1 to 2000 columns
    Window,
    /// `pairLegacyRows`: rows is not a list
    Rows,
    /// `closePeriod`: to <= from
    PeriodOrder,
    /// `closePeriod`: the DPR is closed already
    Closed(String),
    /// `closePeriod`: the period does not start where the last one ends
    Start(String),
    /// `moveWithLock`: no activity with the id
    NoActivity(String),
    /// `transitHours`: nm < 0 or kn <= 0
    Transit,
    /// `printPlan`: days < 1 or rowsPerPage <= 0
    Print,
    /// Rust only: a push or a print that would not end
    Runaway,
    /// Rust only: an argument is not the object or list the JS reads (JS throws a TypeError)
    BadInput(&'static str),
}

impl fmt::Display for HlvGanttError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Whole(k) => write!(f, "hlvGantt: {k} must be whole minutes"),
            Self::ColMin => write!(f, "hlvGantt: colMin must divide 1440"),
            Self::Edge => write!(f, "hlvGantt: from is not on a column edge"),
            Self::Window => write!(f, "hlvGantt: window must hold 1 to 2000 columns"),
            Self::Rows => write!(f, "hlvGantt: rows must be a list"),
            Self::PeriodOrder => write!(f, "hlvGantt: period must end after it starts"),
            Self::Closed(d) => write!(f, "hlvGantt: {d} is already closed"),
            Self::Start(d) => write!(
                f,
                "hlvGantt: {d} must start where the last closed period ends"
            ),
            Self::NoActivity(id) => write!(f, "hlvGantt: no activity {id}"),
            Self::Transit => write!(f, "hlvGantt: transit needs nm >= 0 and kn > 0"),
            Self::Print => write!(f, "hlvGantt: print needs days >= 1 and rowsPerPage > 0"),
            Self::Runaway => write!(f, "hlvGantt: the push or the print does not end"),
            Self::BadInput(w) => write!(f, "hlvGantt: {w}"),
        }
    }
}

impl std::error::Error for HlvGanttError {}

type R<T> = Result<T, HlvGanttError>;

/// `Number.isInteger(v)`
fn is_int(v: Option<&Value>) -> Option<f64> {
    v.and_then(Value::as_f64)
        .filter(|f| f.is_finite() && f.fract() == 0.0)
}
fn int(v: Option<&Value>, k: &'static str) -> R<f64> {
    is_int(v).ok_or(HlvGanttError::Whole(k))
}
fn list<'a>(v: Option<&'a Value>, what: &'static str) -> R<&'a [Value]> {
    match v {
        None => Ok(&[]),
        x => js::arr(x)
            .map(Vec::as_slice)
            .ok_or(HlvGanttError::BadInput(what)),
    }
}

/// `alignCutoff({ dataEnd, dayStart = 360, logbook = [] })`: the report-day cut-off at or after the last moment a legacy file
/// reports, and how its gap is covered by Logbook rows
///
/// # Errors
/// [`HlvGanttError::Whole`] for a moment that is not whole minutes.
pub fn align_cutoff(a: &Value) -> R<Value> {
    let data_end = int(g(a, "dataEnd"), "dataEnd")?;
    let day_start = match g(a, "dayStart") {
        None => 360.0,
        v => int(v, "dayStart")?,
    };
    let logbook = list(g(a, "logbook"), "logbook must be a list")?;
    let off = ((data_end - day_start) % DAY + DAY) % DAY;
    let cutoff = if off != 0.0 {
        data_end + DAY - off
    } else {
        data_end
    };
    let mut parts = Vec::new();
    for r in logbook {
        let s = int(g(r, "start"), "logbook start")?;
        let e = int(g(r, "end"), "logbook end")?;
        parts.push((js::max(s, data_end), js::min(e, cutoff)));
    }
    parts.retain(|(a, b)| b > a);
    js::sort_by(&mut parts, &mut |x, y| js::ord(x.0 - y.0));
    let (mut covered, mut at) = (0.0, data_end);
    for (a, b) in parts {
        let s = js::max(a, at);
        if b > s {
            covered += b - s;
            at = b;
        }
    }
    let gap = cutoff - data_end;
    let status = if gap == 0.0 {
        "none"
    } else if covered == gap {
        "filled"
    } else {
        "flagged"
    };
    Ok(json!({
        "cutoff": n(cutoff), "gap": { "from": n(data_end), "to": n(cutoff), "hours": n(js::round(gap / 60.0, 2)) },
        "coveredHours": n(js::round(covered / 60.0, 2)), "missingHours": n(js::round((gap - covered) / 60.0, 2)), "status": status,
    }))
}

fn d2(v: Option<i64>) -> String {
    v.map_or_else(|| "NaN".into(), |x| js::pad2(&x.to_string()))
}

/// `timescale({ from, to, colMin = 360, dayStart = 360, cal = CAL_247 })`: columns of colMin minutes with their bands and shading
///
/// # Errors
/// [`HlvGanttError::Whole`], [`HlvGanttError::ColMin`], [`HlvGanttError::Edge`], [`HlvGanttError::Window`];
/// [`HlvGanttError::BadInput`] for a null calendar or a non-list `week` on a non-continuous one.
pub fn timescale(a: &Value) -> R<Value> {
    let from = int(g(a, "from"), "from")?;
    let to = int(g(a, "to"), "to")?;
    let col_min = match g(a, "colMin") {
        None => 360.0,
        v => int(v, "colMin")?,
    };
    let dsv = g(a, "dayStart").cloned().unwrap_or(json!(360));
    let ds = num(Some(&dsv));
    if col_min <= 0.0 || DAY % col_min != 0.0 {
        return Err(HlvGanttError::ColMin);
    }
    if js::truthy(Some(&n((((from - ds) % col_min) + col_min) % col_min))) {
        return Err(HlvGanttError::Edge);
    }
    if to <= from || (to - from) / col_min > 2000.0 {
        return Err(HlvGanttError::Window);
    }
    let default_cal = json!({ "name": "24/7", "week": [1, 1, 1, 1, 1, 1, 1], "holidays": [], "continuous": true });
    let cal = match g(a, "cal") {
        None => &default_cal,
        Some(Value::Null) => return Err(HlvGanttError::BadInput("cal must be a calendar")),
        Some(c) => c,
    };
    let hv = g(cal, "holidays");
    let hol: HashSet<String> = if js::truthy(hv) {
        js::iter_of(hv)
            .ok_or(HlvGanttError::BadInput("cal.holidays must be a list"))?
            .iter()
            .map(|x| js::key(Some(x)))
            .collect()
    } else {
        HashSet::new()
    };
    let continuous = js::truthy(g(cal, "continuous"));
    let week = g(cal, "week");
    if !continuous && !matches!(week, Some(Value::Array(_) | Value::Object(_))) {
        return Err(HlvGanttError::BadInput("cal.week must be a list"));
    }
    let (mut cols, mut rds) = (Vec::new(), Vec::new());
    let mut t = from;
    while t < to {
        let day = (t / DAY).floor();
        let u = js::utc_min(t);
        let wd = weekday(day);
        let modv = ((t % DAY) + DAY) % DAY;
        #[allow(
            clippy::cast_possible_truncation,
            clippy::cast_sign_loss,
            reason = "weekday of a whole day: 0..=6"
        )]
        let wdi = wd as usize;
        let shaded = !continuous
            && (!js::truthy(js::prop(week, &js::num_str(wd)))
                || hol.contains(&js::key(Some(&n(day)))));
        let month = format!(
            "{} {}",
            u.and_then(|u| MON.get(u.mon).copied())
                .unwrap_or("undefined"),
            u.map_or_else(|| "NaN".into(), |u| u.y.to_string())
        );
        cols.push(json!({
            "start": n(t), "hour": d2(u.map(|u| u.h)), "date": d2(u.map(|u| u.d)), "dow": DOW.get(wdi).copied().unwrap_or("undefined"),
            "month": month, "reportDay": n(((t - ds) / DAY).floor()), "midnight": modv == 0.0,
            "reportStart": dsv.as_f64() == Some(modv), "shaded": shaded,
        }));
        rds.push(((t - ds) / DAY).floor());
        t += col_min;
    }
    let mut days: Vec<(f64, String, u32)> = Vec::new();
    for rd in rds {
        match days.last_mut() {
            Some(last) if last.0 == rd => last.2 += 1,
            _ => days.push((rd, fmt_day(rd * DAY + ds), 1)),
        }
    }
    let days: Vec<Value> = days
        .into_iter()
        .map(|(rd, label, cells)| json!({ "reportDay": n(rd), "label": label, "cells": cells }))
        .collect();
    Ok(json!({ "cols": cols, "days": days, "perDay": n(DAY / col_min) }))
}

/// Parse `^=?\s*(\d+(?:\.\d+)?)\s*\/\s*24\s*$`
fn per24(s: &str) -> Option<f64> {
    let s = s
        .strip_prefix('=')
        .unwrap_or(s)
        .trim_start_matches(js::is_ws);
    let end = s.find(|c: char| !c.is_ascii_digit()).unwrap_or(s.len());
    let (int, mut rest) = s.split_at(end);
    if int.is_empty() {
        return None;
    }
    let mut numtxt = int.to_string();
    if let Some(r) = rest.strip_prefix('.') {
        let e = r.find(|c: char| !c.is_ascii_digit()).unwrap_or(r.len());
        if e > 0 {
            numtxt.push('.');
            numtxt.push_str(r.get(..e)?);
            rest = r.get(e..)?;
        }
    }
    let rest = rest
        .trim_start_matches(js::is_ws)
        .strip_prefix('/')?
        .trim_start_matches(js::is_ws)
        .strip_prefix("24")?;
    if !rest.chars().all(js::is_ws) {
        return None;
    }
    numtxt.parse().ok()
}

/// `hoursOf(v)`: hours of a legacy duration cell `'=6/24'`, `'6/24'` or a day fraction (0.25); null when it is none of these
#[must_use]
pub fn hours_of(v: Option<&Value>) -> Value {
    if let Some(f) = v.and_then(Value::as_f64).filter(|f| f.is_finite()) {
        return n(js::round(f * 24.0, 2));
    }
    let s = if js::nullish(v) {
        String::new()
    } else {
        js::jstr(v)
    };
    per24(&s).map_or(Value::Null, |h| n(js::round(h, 2)))
}

/// A layer field: the raw input value or a merged number (NaN kept until it is written out)
#[derive(Clone)]
enum Lv {
    V(Value),
    F(f64),
}
impl Lv {
    fn num(&self) -> f64 {
        match self {
            Self::V(v) => num(Some(v)),
            Self::F(f) => *f,
        }
    }
    fn nullish(&self) -> bool {
        matches!(self, Self::V(Value::Null))
    }
    fn truthy(&self) -> bool {
        match self {
            Self::V(v) => js::truthy(Some(v)),
            Self::F(f) => *f != 0.0 && !f.is_nan(),
        }
    }
    fn json(&self) -> Value {
        match self {
            Self::V(v) => v.clone(),
            Self::F(f) => n(*f),
        }
    }
    fn or<'a>(&'a self, b: &'a Self) -> &'a Self {
        if self.nullish() { b } else { self }
    }
}
#[derive(Clone)]
struct Layer {
    start: Lv,
    finish: Lv,
    hours: Lv,
}
struct Group {
    id: String,
    text: String,
    layers: [Option<Layer>; 3],
    rows: Vec<Value>,
    preds: Vec<String>,
    refs: Vec<f64>,
}

fn layer_of(r: &Value) -> Layer {
    let raw = |k: &str| Lv::V(js::coalesce(g(r, k), None).cloned().unwrap_or(Value::Null));
    let h = hours_of(g(r, "dur"));
    Layer {
        start: raw("start"),
        finish: raw("finish"),
        hours: h.as_f64().map_or(Lv::V(Value::Null), Lv::F),
    }
}

fn s_or_empty(v: Option<&Value>) -> String {
    if js::truthy(v) {
        js::jstr(v)
    } else {
        String::new()
    }
}

fn norm(v: Option<&Value>) -> String {
    let low = js::trim(&s_or_empty(v)).to_lowercase();
    let mut out = String::new();
    let mut ws = false;
    for c in low.chars() {
        if js::is_ws(c) {
            if !ws {
                out.push(' ');
            }
            ws = true;
        } else {
            out.push(c);
            ws = false;
        }
    }
    out
}

/// The row numbers of `$?Q$?(\d+)` matches in a formula
fn refs(f: &str) -> Vec<f64> {
    let c: Vec<char> = f.chars().collect();
    let mut out = Vec::new();
    let mut i = 0;
    while i < c.len() {
        let q = if c.get(i) == Some(&'Q') {
            Some(i)
        } else if c.get(i) == Some(&'$') && c.get(i + 1) == Some(&'Q') {
            Some(i + 1)
        } else {
            None
        };
        if let Some(q) = q {
            let mut j = q + 1;
            if c.get(j) == Some(&'$') {
                j += 1;
            }
            let k = c.iter().skip(j).take_while(|d| d.is_ascii_digit()).count();
            if k > 0 {
                let digits: String = c.iter().skip(j).take(k).collect();
                out.push(digits.parse().unwrap_or(f64::NAN));
                i = j + k;
                continue;
            }
        }
        i += 1;
    }
    out
}

const KINDS: [&str; 3] = ["Plan", "Actual", "Forecast"];

fn kind_of(r: &Value) -> Option<usize> {
    let k = g(r, "kind")?.as_str()?;
    KINDS.iter().position(|&x| x == k)
}

fn join(groups: &mut [Group], gi: usize, r: &Value, k: usize, of_row: &mut HashMap<String, usize>) {
    let l = layer_of(r);
    let Some(gr) = groups.get_mut(gi) else { return };
    let Some(slot) = gr.layers.get_mut(k) else {
        return;
    };
    *slot = Some(match slot.take() {
        Some(o) => Layer {
            start: Lv::F(js::min(
                o.start.or(&l.start).num(),
                l.start.or(&o.start).num(),
            )),
            finish: Lv::F(js::max(
                o.finish.or(&l.finish).num(),
                l.finish.or(&o.finish).num(),
            )),
            hours: Lv::F(js::round(
                (if o.hours.truthy() { o.hours.num() } else { 0.0 })
                    + (if l.hours.truthy() { l.hours.num() } else { 0.0 }),
                2,
            )),
        },
        None => l,
    });
    gr.rows.push(el(g(r, "row")));
    of_row.insert(js::key(g(r, "row")), gi);
}

fn open(
    groups: &mut Vec<Group>,
    by_id: &mut HashMap<String, usize>,
    r: &Value,
    id: String,
) -> usize {
    groups.push(Group {
        id: id.clone(),
        text: s_or_empty(g(r, "text")),
        layers: [None, None, None],
        rows: Vec::new(),
        preds: Vec::new(),
        refs: Vec::new(),
    });
    by_id.insert(id, groups.len() - 1);
    groups.len() - 1
}

/// `pairLegacyRows(rows)`: legacy rows `{ row, id, text, kind, start, finish, dur, pred }` -> activities with base / actual /
/// forecast layers, the Logbook (actual-only rows), notes (rows without a kind), unpaired and to-confirm rows, links from the Q
/// formulas and the row counts
///
/// # Errors
/// [`HlvGanttError::Rows`] when rows is not a list.
pub fn pair_legacy_rows(rows: Option<&Value>) -> R<Value> {
    let rows = js::arr(rows).ok_or(HlvGanttError::Rows)?;
    let (mut groups, mut by_id, mut of_row) = (Vec::<Group>::new(), HashMap::new(), HashMap::new());
    let mut by_text: HashMap<String, Vec<(usize, Option<Value>)>> = HashMap::new();
    let (mut notes, mut logbook, mut unpaired, mut confirm) =
        (Vec::new(), Vec::new(), Vec::new(), Vec::new());
    let mut sorted: Vec<&Value> = rows.iter().collect();
    js::sort_by(&mut sorted, &mut |a, b| {
        js::ord(num(g(a, "row")) - num(g(b, "row")))
    });
    for r in &sorted {
        let Some(k) = kind_of(r) else {
            if !js::trim(&s_or_empty(g(r, "text"))).is_empty() {
                notes.push(obj([
                    ("row", g(r, "row").cloned()),
                    ("text", Some(json!(js::trim(&js::jstr(g(r, "text")))))),
                ]));
            }
            continue;
        };
        if k != 0 {
            continue;
        }
        let mut id = js::trim(&s_or_empty(g(r, "id"))).to_string();
        if id.is_empty() {
            id = format!("ROW{}", js::jstr(g(r, "row")));
        }
        let gi = match by_id.get(&id) {
            Some(&i) => i,
            None => open(&mut groups, &mut by_id, r, id),
        };
        join(&mut groups, gi, r, 0, &mut of_row);
        by_text
            .entry(norm(g(r, "text")))
            .or_default()
            .push((gi, g(r, "row").cloned()));
    }
    for r in &sorted {
        let Some(k) = kind_of(r).filter(|&k| k > 0) else {
            continue;
        };
        let id = js::trim(&s_or_empty(g(r, "id"))).to_string();
        let mut gi = if id.is_empty() {
            None
        } else {
            by_id.get(&id).copied()
        };
        if gi.is_none() && id.is_empty() {
            let c = by_text
                .get(&norm(g(r, "text")))
                .cloned()
                .unwrap_or_default();
            if c.len() == 1 {
                gi = c.first().map(|x| x.0);
            } else if c.len() > 1 {
                let above: Vec<&(usize, Option<Value>)> = c
                    .iter()
                    .filter(|x| js::lt(x.1.as_ref(), g(r, "row")))
                    .collect();
                let pick = above.last().copied().or(c.first()).map(|x| x.0);
                gi = pick;
                let gid = pick
                    .and_then(|i| groups.get(i))
                    .map(|x| x.id.clone())
                    .unwrap_or_default();
                confirm.push(obj([
                    ("row", g(r, "row").cloned()),
                    ("kind", g(r, "kind").cloned()),
                    ("text", Some(json!(s_or_empty(g(r, "text"))))),
                    ("id", Some(json!(gid))),
                    ("candidates", Some(json!(c.len()))),
                ]));
            }
        }
        if let Some(gi) = gi {
            join(&mut groups, gi, r, k, &mut of_row);
            continue;
        }
        let idv = if id.is_empty() {
            Value::Null
        } else {
            json!(id)
        };
        if k == 1 {
            let raw = |key: &str| {
                Some(
                    js::coalesce(g(r, key), None)
                        .cloned()
                        .unwrap_or(Value::Null),
                )
            };
            logbook.push(obj([
                ("row", g(r, "row").cloned()),
                ("id", Some(idv.clone())),
                ("text", Some(json!(s_or_empty(g(r, "text"))))),
                ("start", raw("start")),
                ("finish", raw("finish")),
            ]));
            unpaired.push(obj([
                ("row", g(r, "row").cloned()),
                ("id", Some(idv)),
                ("kind", Some(json!("Actual"))),
                ("reason", Some(json!("actual-only"))),
            ]));
        } else {
            let nid = if id.is_empty() {
                format!("ROW{}", js::jstr(g(r, "row")))
            } else {
                id
            };
            let gi = open(&mut groups, &mut by_id, r, nid);
            join(&mut groups, gi, r, k, &mut of_row);
            unpaired.push(obj([
                ("row", g(r, "row").cloned()),
                ("id", Some(idv)),
                ("kind", Some(json!("Forecast"))),
                ("reason", Some(json!("forecast-only"))),
            ]));
        }
    }
    for r in &sorted {
        if kind_of(r).is_none() {
            continue;
        }
        let Some(&gi) = of_row.get(&js::key(g(r, "row"))) else {
            continue;
        };
        let qs = refs(&s_or_empty(g(r, "pred")));
        if let Some(gr) = groups.get_mut(gi) {
            gr.refs.extend(qs);
        }
    }
    let mut links = 0_u32;
    for gi in 0..groups.len() {
        let qs = groups.get(gi).map(|x| x.refs.clone()).unwrap_or_default();
        let mut seen = HashSet::new();
        for q in qs {
            let Some(&p) = of_row.get(&format!("n{}", js::num_str(q))) else {
                continue;
            };
            let pid = groups.get(p).map(|x| x.id.clone()).unwrap_or_default();
            if p != gi && seen.insert(pid.clone()) {
                if let Some(gr) = groups.get_mut(gi) {
                    gr.preds.push(pid);
                }
                links += 1;
            }
        }
    }
    let lay = |l: &Option<Layer>| {
        l.as_ref().map_or(Value::Null, |l| json!({ "start": l.start.json(), "finish": l.finish.json(), "hours": l.hours.json() }))
    };
    let activities: Vec<Value> = groups
        .iter()
        .map(|x| {
            let [b, a, f] = &x.layers;
            json!({ "id": x.id, "text": x.text, "base": lay(b), "actual": lay(a), "forecast": lay(f), "rows": x.rows, "preds": x.preds })
        })
        .collect();
    let count = |k: &str| rows.iter().filter(|r| js::is(g(r, "kind"), k)).count();
    Ok(json!({
        "activities": activities, "logbook": logbook, "notes": notes, "unpaired": unpaired, "confirm": confirm, "links": links,
        "counts": { "plan": count("Plan"), "actual": count("Actual"), "forecast": count("Forecast") },
    }))
}

/// `closePeriod({ periods = [], dpr, from, to, at, acts = [] })`: close the DPR period [from, to); nothing is written as values
///
/// # Errors
/// [`HlvGanttError::Whole`], [`HlvGanttError::PeriodOrder`], [`HlvGanttError::Closed`], [`HlvGanttError::Start`].
pub fn close_period(a: &Value) -> R<Value> {
    let from = int(g(a, "from"), "from")?;
    let to = int(g(a, "to"), "to")?;
    let at = int(g(a, "at"), "at")?;
    let periods = list(g(a, "periods"), "periods must be a list")?;
    let acts = list(g(a, "acts"), "acts must be a list")?;
    let dpr = g(a, "dpr");
    if to <= from {
        return Err(HlvGanttError::PeriodOrder);
    }
    if periods.iter().any(|p| js::strict_eq(g(p, "dpr"), dpr)) {
        return Err(HlvGanttError::Closed(js::jstr(dpr)));
    }
    let last = periods
        .iter()
        .fold(f64::NEG_INFINITY, |m, p| js::max(m, num(g(p, "to"))));
    if !periods.is_empty() && from != last {
        return Err(HlvGanttError::Start(js::jstr(dpr)));
    }
    let (fv, tv) = (n(from), n(to));
    let inside: Vec<&Value> = acts
        .iter()
        .filter(|x| {
            let ac = g(x, "actual");
            let (s, f) = (
                ac.and_then(|v| g(v, "start")),
                ac.and_then(|v| g(v, "finish")),
            );
            js::truthy(ac)
                && !js::nullish(s)
                && js::lt(s, Some(&tv))
                && (js::nullish(f) || js::gt(f, Some(&fv)))
        })
        .collect();
    let finishes = inside
        .iter()
        .filter(|x| {
            let f = g(x, "actual").and_then(|v| g(v, "finish"));
            !js::nullish(f) && js::gt(f, Some(&fv)) && js::le(f, Some(&tv))
        })
        .count();
    let mut out = periods.to_vec();
    out.push(obj([
        ("dpr", dpr.cloned()),
        ("from", Some(fv)),
        ("to", Some(tv.clone())),
        ("closedAt", Some(n(at))),
    ]));
    Ok(
        json!({ "periods": out, "closedUntil": tv, "activities": inside.len(), "finishes": finishes, "writes": [] }),
    )
}

fn span(a: &js::Obj) -> Option<&Value> {
    let f = a.get("forecast");
    if js::truthy(f) { f } else { a.get("base") }
}

/// `moveWithLock({ acts, closedUntil, id, delta })`: move activity id by delta minutes and push its finish-to-start successors; an
/// activity with an actual finish at or before closedUntil is locked (refused, never pushed)
///
/// # Errors
/// [`HlvGanttError::Whole`] for delta, [`HlvGanttError::NoActivity`]; [`HlvGanttError::BadInput`] for a non-list `acts` /
/// `preds` or a moved bar without base and forecast; [`HlvGanttError::Runaway`] for a push that does not end.
pub fn move_with_lock(a: &Value) -> R<Value> {
    let delta = int(g(a, "delta"), "delta")?;
    let acts = js::arr(g(a, "acts")).ok_or(HlvGanttError::BadInput("acts must be a list"))?;
    let closed = g(a, "closedUntil");
    let id = g(a, "id");
    let mut by: js::OMap<js::Obj> = js::OMap::new();
    for x in acts {
        by.set(js::key(g(x, "id")), js::spread(Some(x)));
    }
    let locked = |o: &js::Obj| {
        let ac = o.get("actual");
        let f = ac.and_then(|v| g(v, "finish"));
        js::truthy(ac) && !js::nullish(f) && js::le(f, closed)
    };
    let a0 = by
        .get(&js::key(id))
        .ok_or_else(|| HlvGanttError::NoActivity(js::jstr(id)))?;
    let all =
        |by: &js::OMap<js::Obj>| Value::Array(by.vals.iter().cloned().map(Value::Object).collect());
    if locked(a0) {
        return Ok(json!({ "acts": all(&by), "moved": [], "refused": [el(id)] }));
    }
    let mut succ: HashMap<String, Vec<Option<Value>>> = HashMap::new();
    for o in &by.vals {
        let p = o.get("preds");
        if !js::truthy(p) {
            continue;
        }
        for x in js::iter_of(p).ok_or(HlvGanttError::BadInput("preds must be a list"))? {
            succ.entry(js::key(Some(&x)))
                .or_default()
                .push(o.get("id").cloned());
        }
    }
    let (mut moved, mut refused): (Vec<Value>, Vec<Value>) = (Vec::new(), Vec::new());
    let shift = |by: &mut js::OMap<js::Obj>, k: &str, d: f64, moved: &mut Vec<Value>| -> R<()> {
        let o = by
            .get_mut(k)
            .ok_or(HlvGanttError::BadInput("unknown successor"))?;
        let s = span(o)
            .filter(|s| !s.is_null())
            .cloned()
            .ok_or(HlvGanttError::BadInput(
                "a moved bar needs a base or forecast",
            ))?;
        let ac = o.get("actual");
        let st = ac.and_then(|v| g(v, "start"));
        let keep = js::truthy(ac) && !js::nullish(st) && js::lt(st, closed);
        let mut f = js::spread(Some(&s));
        if keep {
            js::put(&mut f, "start", g(&s, "start"));
        } else {
            f.insert("start".into(), n(num(g(&s, "start")) + d));
        }
        f.insert("finish".into(), n(num(g(&s, "finish")) + d));
        o.insert("forecast".into(), Value::Object(f));
        moved.push(el(o.get("id")));
        Ok(())
    };
    shift(&mut by, &js::key(id), delta, &mut moved)?;
    let mut queue = std::collections::VecDeque::from([id.cloned()]);
    while let Some(q) = queue.pop_front() {
        let pk = js::key(q.as_ref());
        let Some(p) = by.get(&pk) else { continue };
        let sids = succ.get(&js::key(p.get("id"))).cloned().unwrap_or_default();
        for sid in sids {
            let pfin = num(by.get(&pk).and_then(span).and_then(|s| g(s, "finish")));
            let sk = js::key(sid.as_ref());
            let Some(s) = by.get(&sk) else { continue };
            let ss = span(s)
                .filter(|v| !v.is_null())
                .ok_or(HlvGanttError::BadInput(
                    "a successor needs a base or forecast",
                ))?;
            let need = pfin - num(g(ss, "start"));
            if need <= 0.0 {
                continue;
            }
            if locked(s) {
                if !refused.iter().any(|r| js::key(Some(r)) == sk) {
                    refused.push(el(sid.as_ref()));
                }
                continue;
            }
            shift(&mut by, &sk, need, &mut moved)?;
            if moved.len() > RUNAWAY {
                return Err(HlvGanttError::Runaway);
            }
            queue.push_back(sid);
        }
    }
    Ok(json!({ "acts": all(&by), "moved": moved, "refused": refused }))
}

/// `splitText(s)` -> `{ en, local }`: the local text starts at the first character above U+2E7F (CJK, Thai ...)
#[must_use]
pub fn split_text(s: Option<&Value>) -> Value {
    let (en, local) = split(&s_or_empty(s));
    json!({ "en": en, "local": local })
}
fn split(t: &str) -> (String, String) {
    match t.char_indices().find(|(_, c)| u32::from(*c) > 0x2e7f) {
        None => (js::trim(t).into(), String::new()),
        Some((i, _)) => (
            js::trim(t.get(..i).unwrap_or("")).into(),
            js::trim(t.get(i..).unwrap_or("")).into(),
        ),
    }
}

/// `textOf(act, mode = 'en')`: 'en', 'local' (falls back to en) or 'both' (`en / local`)
#[must_use]
pub fn text_of(act: &Value, mode: Option<&Value>) -> String {
    let (en, local) = split(&s_or_empty(g(act, "text")));
    if js::is(mode, "local") {
        if local.is_empty() { en } else { local }
    } else if js::is(mode, "both") {
        if local.is_empty() {
            en
        } else {
            format!("{en} / {local}")
        }
    } else {
        en
    }
}

/// `transitHours(nm, kn)`: sailing hours, one decimal
///
/// # Errors
/// [`HlvGanttError::Transit`] unless nm >= 0 and kn > 0.
pub fn transit_hours(nm: Option<&Value>, kn: Option<&Value>) -> R<f64> {
    let (a, b) = (num(nm), num(kn));
    if a.is_nan() || a < 0.0 || b.is_nan() || b <= 0.0 {
        return Err(HlvGanttError::Transit);
    }
    Ok(js::round(a / b, 1))
}

/// `isInterface(act, ownVessel)`: the row belongs to another vessel's party
#[must_use]
pub fn is_interface(act: &Value, own: Option<&Value>) -> bool {
    let p = g(act, "party");
    js::truthy(p) && !js::strict_eq(p, own)
}

/// `printPlan({ acts, windowFrom, days = 16, colMin = 360, rowsPerPage = 40, headerRows = 3, paper = 'A3 landscape' })`: rows done
/// before the window collapse to one line, the rest page by rowsPerPage, every page repeats the header rows and the sign-off
///
/// # Errors
/// [`HlvGanttError::Whole`] for windowFrom, [`HlvGanttError::Print`]; [`HlvGanttError::BadInput`] for a non-list `acts`;
/// [`HlvGanttError::Runaway`] above a million pages.
pub fn print_plan(a: &Value) -> R<Value> {
    let wf = int(g(a, "windowFrom"), "windowFrom")?;
    let dv = |k: &str, d: Value| g(a, k).cloned().unwrap_or(d);
    let (days, col_min, rpp, header, paper) = (
        dv("days", json!(16)),
        dv("colMin", json!(360)),
        dv("rowsPerPage", json!(40)),
        dv("headerRows", json!(3)),
        dv("paper", json!("A3 landscape")),
    );
    if !js::gt(Some(&rpp), Some(&json!(0))) || is_int(Some(&days)).is_none_or(|d| d < 1.0) {
        return Err(HlvGanttError::Print);
    }
    let acts = js::arr(g(a, "acts")).ok_or(HlvGanttError::BadInput("acts must be a list"))?;
    let to = wf + num(Some(&days)) * DAY;
    let (wfv, tov) = (n(wf), n(to));
    fn span(x: &Value) -> Option<&Value> {
        let f = g(x, "forecast");
        if js::truthy(f) {
            return f;
        }
        let ac = g(x, "actual");
        if js::truthy(ac) { ac } else { g(x, "base") }
    }
    let done: Vec<bool> = acts
        .iter()
        .map(|x| {
            let ac = g(x, "actual");
            let f = ac.and_then(|v| g(v, "finish"));
            js::truthy(ac) && !js::nullish(f) && js::le(f, Some(&wfv))
        })
        .collect();
    let collapsed = done.iter().filter(|d| **d).count();
    let rows: Vec<Value> = acts
        .iter()
        .zip(&done)
        .filter(|(x, d)| {
            !**d && js::truthy(span(x)) && js::lt(span(x).and_then(|s| g(s, "start")), Some(&tov))
        })
        .map(|(x, _)| el(g(x, "id")))
        .collect();
    let lines = js::uf(rows.len() + usize::from(collapsed > 0));
    let step = num(Some(&rpp));
    let (mut pages, mut i, mut p) = (Vec::new(), 0.0, 1_u32);
    while i < lines {
        pages.push(json!({ "page": p, "first": n(i + 1.0), "last": n(js::min(lines, i + step)) }));
        if pages.len() > RUNAWAY {
            return Err(HlvGanttError::Runaway);
        }
        i += step;
        p += 1;
    }
    Ok(json!({
        "paper": paper, "cols": n(num(Some(&days)) * DAY / num(Some(&col_min))), "windowFrom": wfv, "windowTo": tov, "collapsed": collapsed,
        "rows": rows, "headerRows": header, "repeatRows": format!("1:{}", js::jstr(Some(&header))),
        "signOff": ["Prepared", "Checked", "Acknowledged"], "pages": pages,
    }))
}
