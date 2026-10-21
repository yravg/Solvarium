//! `analysis/xlg/hlvHookup.js` (canvas row 8, board 38, cards XLG-69..72): the HLV book's Hook-up tracker. A platform holds items
//! (steps Fit-up, Weld, Visual, NDT, Paint, Others) and painting rows (coats B/P, 2nd, Top, Touch-up, Washdown); a step is
//! `{ target, done }` in day numbers. `counts`, `tick` (the cut-off date, a coat waits for the coat before it, a frozen platform takes
//! no tick), `delays` / `stepPlan` (open steps past target and the generated day plan), `rollup` (done / total per Gantt bar) and
//! `importRemainingWorks` (the legacy sheet). Equal to the JS on `golden/xlg-hlv.json`.
//!
//! `delays` and `stepPlan` break ties with `localeCompare`: ported for printable ASCII step refs, any other character is refused
//! ([`HlvHookupError::Collation`]).

use std::cell::Cell;
use std::cmp::Ordering;
use std::collections::{HashMap, HashSet};
use std::fmt;

use serde_json::{Value, json};

use crate::js::{self, Obj, el, g, n, num, obj};

/// Item step keys: Fit-up, Weld, Visual, NDT, Paint, Others
pub const STEPS: [&str; 6] = ["F", "W", "V", "N", "P", "O"];
/// Coat keys: B/P, 2nd, Top, Touch-up, Washdown
pub const COATS: [&str; 5] = ["BP", "C2", "TOP", "TU", "WASH"];
const COAT_NAMES: [&str; 5] = ["B/P coat", "2nd coat", "Top coat", "Touch-up", "Washdown"];
const COLS: [&str; 6] = ["C", "D", "E", "F", "G", "H"];

/// Refusals of hlvHookup (all Rust only: the JS returns `{ error }` objects or throws a TypeError)
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HlvHookupError {
    /// A step ref holds a character outside printable ASCII, where `localeCompare` is not ported
    Collation,
    /// An argument is not the object or list the JS reads
    BadInput(&'static str),
}

impl fmt::Display for HlvHookupError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Collation => write!(f, "hlvHookup: step refs must be printable ASCII to sort"),
            Self::BadInput(w) => write!(f, "hlvHookup: {w}"),
        }
    }
}

impl std::error::Error for HlvHookupError {}

type R<T> = Result<T, HlvHookupError>;

struct Row<'a> {
    row: &'a Value,
    keys: &'static [&'static str],
    cells: Option<&'a Value>,
    coat: bool,
}

fn rows_of(p: &Value) -> R<Vec<Row<'_>>> {
    let items = js::arr(g(p, "items")).ok_or(HlvHookupError::BadInput("items must be a list"))?;
    let cv = g(p, "coats");
    let coats: &[Value] = if js::truthy(cv) {
        js::arr(cv).ok_or(HlvHookupError::BadInput("coats must be a list"))?
    } else {
        &[]
    };
    let mut out: Vec<Row<'_>> = items
        .iter()
        .map(|i| Row {
            row: i,
            keys: &STEPS,
            cells: g(i, "steps"),
            coat: false,
        })
        .collect();
    out.extend(coats.iter().map(|c| Row {
        row: c,
        keys: &COATS,
        cells: g(c, "coats"),
        coat: true,
    }));
    Ok(out)
}

fn cell<'a>(r: &Row<'a>, k: &str) -> R<Option<&'a Value>> {
    if js::nullish(r.cells) {
        return Err(HlvHookupError::BadInput("every row needs its step cells"));
    }
    Ok(js::prop(r.cells, k))
}

#[derive(Clone)]
struct Step<'a> {
    rf: String,
    row: &'a Value,
    key: &'static str,
    step: &'a Value,
    coat: bool,
}

fn all_steps(p: &Value) -> R<Vec<Step<'_>>> {
    let mut out = Vec::new();
    for r in rows_of(p)? {
        for &k in r.keys {
            let c = cell(&r, k)?;
            if let Some(step) = c.filter(|c| js::truthy(Some(c))) {
                out.push(Step {
                    rf: format!("{}.{k}", js::jstr(g(r.row, "no"))),
                    row: r.row,
                    key: k,
                    step,
                    coat: r.coat,
                });
            }
        }
    }
    Ok(out)
}

fn done_of(s: &Step<'_>) -> bool {
    !js::nullish(g(s.step, "done"))
}

/// `counts(p)` -> `{ done, total, pct }` of a platform's steps
///
/// # Errors
/// [`HlvHookupError::BadInput`] for a platform without an items list or a row without its cells.
pub fn counts(p: &Value) -> R<Value> {
    let st = all_steps(p)?;
    let done = st.iter().filter(|s| done_of(s)).count();
    let total = st.len();
    let pct = if total > 0 {
        js::round(100.0 * js::uf(done) / js::uf(total), 0)
    } else {
        0.0
    };
    Ok(json!({ "done": done, "total": total, "pct": n(pct) }))
}

/// `tick(p, { no, key }, cutoffDay)`: `{ platform }` with the step done on the cut-off day, or `{ error }`
///
/// # Errors
/// [`HlvHookupError::BadInput`] for a platform without an items list, a null step argument or a row without its cells.
pub fn tick(p: &Value, at: &Value, cutoff_day: Option<&Value>) -> R<Value> {
    if at.is_null() {
        return Err(HlvHookupError::BadInput("tick needs { no, key }"));
    }
    if js::truthy(g(p, "frozen")) {
        return Ok(
            json!({ "error": format!("{} is frozen at {}", js::jstr(g(p, "id")), js::jstr(g(p, "rev"))) }),
        );
    }
    let (no, key) = (g(at, "no"), g(at, "key"));
    let (nos, ks) = (js::jstr(no), js::jstr(key));
    let rows = rows_of(p)?;
    let r = rows.iter().find(|x| js::jstr(g(x.row, "no")) == nos);
    let s = match r {
        Some(r) => cell(r, &ks)?.filter(|c| js::truthy(Some(c))),
        None => None,
    };
    let (Some(r), Some(s)) = (r, s) else {
        return Ok(json!({ "error": format!("{nos} has no step {ks}") }));
    };
    if !js::nullish(g(s, "done")) {
        return Ok(json!({ "error": format!("{nos}.{ks} is already done") }));
    }
    if r.coat {
        let idx = r.keys.iter().position(|&k| js::is(key, k));
        let end = idx.unwrap_or(r.keys.len().saturating_sub(1));
        for &k in r.keys.iter().take(end) {
            let c = cell(r, k)?;
            if js::truthy(c) && js::nullish(c.and_then(|c| g(c, "done"))) {
                let name = |k: &str| {
                    COATS
                        .iter()
                        .position(|&x| x == k)
                        .and_then(|i| COAT_NAMES.get(i))
                        .copied()
                        .unwrap_or("undefined")
                };
                return Ok(
                    json!({ "error": format!("{nos}: {} must be done before {}", name(k), name(&ks)) }),
                );
            }
        }
    }
    let mut ns = js::spread(Some(s));
    js::put(&mut ns, "done", cutoff_day);
    let field = if r.coat { "coats" } else { "steps" };
    let upd = |row: &Value| -> Value {
        if js::jstr(g(row, "no")) != nos {
            return row.clone();
        }
        let mut o = js::spread(Some(row));
        let mut inner = js::spread(g(row, field));
        inner.insert(ks.clone(), Value::Object(ns.clone()));
        o.insert(field.into(), Value::Object(inner));
        Value::Object(o)
    };
    let items: Vec<Value> = js::arr(g(p, "items"))
        .map(|a| a.iter().map(upd).collect())
        .unwrap_or_default();
    let cv = g(p, "coats");
    let coats: Vec<Value> = if js::truthy(cv) {
        js::arr(cv)
            .map(|a| a.iter().map(upd).collect())
            .unwrap_or_default()
    } else {
        Vec::new()
    };
    let mut o = js::spread(Some(p));
    o.insert("items".into(), Value::Array(items));
    o.insert("coats".into(), Value::Array(coats));
    Ok(json!({ "platform": o }))
}

fn holds_of(p: &Value) -> R<HashMap<String, Vec<Value>>> {
    let mut holds: HashMap<String, Vec<Value>> = HashMap::new();
    let mut add = |a: String, b: Value| {
        let l = holds.entry(a).or_default();
        if !l.iter().any(|x| js::key(Some(x)) == js::key(Some(&b))) {
            l.push(b);
        }
    };
    for r in rows_of(p)? {
        let mut ks = Vec::new();
        for &k in r.keys {
            if js::truthy(cell(&r, k)?) {
                ks.push(k);
            }
        }
        let no = js::jstr(g(r.row, "no"));
        for w in ks.windows(2) {
            if let [a, b] = w {
                add(format!("s{no}.{a}"), json!(format!("{no}.{b}")));
            }
        }
    }
    let lv = g(p, "links");
    if js::truthy(lv) {
        for l in js::iter_of(lv).ok_or(HlvHookupError::BadInput("links must be a list"))? {
            add(js::key(g(&l, "from")), el(g(&l, "to")));
        }
    }
    Ok(holds)
}

fn collate(err: &Cell<bool>, a: &str, b: &str) -> Ordering {
    js::locale_cmp(Some(&json!(a)), Some(&json!(b))).unwrap_or_else(|| {
        err.set(true);
        Ordering::Equal
    })
}

#[derive(Clone)]
struct Late<'a> {
    s: Step<'a>,
    delay: f64,
}

fn late_steps<'a>(p: &'a Value, cut: Option<&Value>) -> R<Vec<Late<'a>>> {
    let mut out = Vec::new();
    for s in all_steps(p)? {
        let t = g(s.step, "target");
        if !done_of(&s) && !js::nullish(t) && js::lt(t, cut) {
            let delay = num(cut) - num(t);
            out.push(Late { s, delay });
        }
    }
    let err = Cell::new(false);
    js::sort_by(&mut out, &mut |a: &Late<'_>, b: &Late<'_>| {
        let d = b.delay - a.delay;
        if d != 0.0 && !d.is_nan() {
            js::ord(d)
        } else {
            collate(&err, &a.s.rf, &b.s.rf)
        }
    });
    if err.get() {
        return Err(HlvHookupError::Collation);
    }
    Ok(out)
}

/// `delays(p, cutoffDay)`: open steps whose target is before the cut-off day, latest first, with the steps they hold up (the next
/// step of the item and the links)
///
/// # Errors
/// [`HlvHookupError::Collation`], [`HlvHookupError::BadInput`].
pub fn delays(p: &Value, cut: Option<&Value>) -> R<Value> {
    let holds = holds_of(p)?;
    let out: Vec<Value> = late_steps(p, cut)?
        .iter()
        .map(|l| {
            obj([
                ("ref", Some(json!(l.s.rf))),
                ("no", g(l.s.row, "no").cloned()),
                ("key", Some(json!(l.s.key))),
                ("target", g(l.s.step, "target").cloned()),
                ("delay", Some(n(l.delay))),
                (
                    "holds",
                    Some(Value::Array(
                        holds
                            .get(&format!("s{}", l.s.rf))
                            .cloned()
                            .unwrap_or_default(),
                    )),
                ),
            ])
        })
        .collect();
    Ok(Value::Array(out))
}

/// `stepPlan(p, cutoffDay, days = 6)`: open steps on day 1..days (day 1 = the cut-off day), late steps first on day 1
///
/// # Errors
/// [`HlvHookupError::Collation`], [`HlvHookupError::BadInput`].
pub fn step_plan(p: &Value, cut: Option<&Value>, days: Option<&Value>) -> R<Value> {
    holds_of(p)?;
    let late: HashSet<String> = late_steps(p, cut)?.into_iter().map(|l| l.s.rf).collect();
    let days = days.map_or(6.0, |d| num(Some(d)));
    #[derive(Clone)]
    struct P<'a> {
        s: Step<'a>,
        day: f64,
        late: bool,
        delay: f64,
    }
    let mut out = Vec::new();
    for s in all_steps(p)? {
        let t = g(s.step, "target");
        if done_of(&s) || js::nullish(t) {
            continue;
        }
        let day = js::max(num(t), num(cut)) - num(cut) + 1.0;
        if day <= days {
            let is_late = late.contains(&s.rf);
            let delay = if is_late { num(cut) - num(t) } else { 0.0 };
            out.push(P {
                s,
                day,
                late: is_late,
                delay,
            });
        }
    }
    let err = Cell::new(false);
    js::sort_by(&mut out, &mut |a: &P<'_>, b: &P<'_>| {
        for d in [
            f64::from(u8::from(b.late)) - f64::from(u8::from(a.late)),
            b.delay - a.delay,
            a.day - b.day,
        ] {
            if d != 0.0 && !d.is_nan() {
                return js::ord(d);
            }
        }
        collate(&err, &a.s.rf, &b.s.rf)
    });
    if err.get() {
        return Err(HlvHookupError::Collation);
    }
    let rows: Vec<Value> = out
        .iter()
        .map(|x| {
            obj([
                ("ref", Some(json!(x.s.rf))),
                ("no", g(x.s.row, "no").cloned()),
                ("key", Some(json!(x.s.key))),
                ("day", Some(n(x.day))),
                ("late", Some(json!(x.late))),
                ("delay", Some(n(x.delay))),
            ])
        })
        .collect();
    Ok(Value::Array(rows))
}

/// `rollup(p, { paintBar, summary })`: done / total / percent per Gantt bar (Paint steps and every coat to the paint bar) and for
/// the summary bar
///
/// # Errors
/// [`HlvHookupError::BadInput`] for a platform without an items list, a row without its cells or a null bar argument.
pub fn rollup(p: &Value, bars: &Value) -> R<Value> {
    if bars.is_null() {
        return Err(HlvHookupError::BadInput(
            "rollup needs { paintBar, summary }",
        ));
    }
    let mut by: js::OMap<(Option<Value>, u32, u32)> = js::OMap::new();
    for s in all_steps(p)? {
        let bar = if s.coat || s.key == "P" {
            g(bars, "paintBar")
        } else {
            g(s.row, "bar")
        };
        let k = js::key(bar);
        if !by.has(&k) {
            by.set(k.clone(), (bar.cloned(), 0, 0));
        }
        if let Some(b) = by.get_mut(&k) {
            b.2 += 1;
            if done_of(&s) {
                b.1 += 1;
            }
        }
    }
    let list: Vec<Value> = by
        .vals
        .iter()
        .map(|(bar, d, t)| {
            obj([
                ("bar", bar.clone()),
                ("done", Some(json!(d))),
                ("total", Some(json!(t))),
                (
                    "pct",
                    Some(n(js::round(100.0 * f64::from(*d) / f64::from(*t), 0))),
                ),
            ])
        })
        .collect();
    let c = counts(p)?;
    let mut summary = js::spread(Some(&c));
    js::put(&mut summary, "bar", g(bars, "summary"));
    Ok(json!({ "bars": list, "summary": summary }))
}

/// Parse `^=\s*([C-H])(\d+)\s*([+-]\s*\d+)?\s*$` -> (column + row as written, lag)
fn formula(f: &str) -> Option<(String, f64)> {
    let s = f.strip_prefix('=')?.trim_start_matches(js::is_ws);
    let col = s.chars().next().filter(|c| ('C'..='H').contains(c))?;
    let s = s.get(1..)?;
    let d = s.find(|c: char| !c.is_ascii_digit()).unwrap_or(s.len());
    if d == 0 {
        return None;
    }
    let (row, rest) = s.split_at(d);
    let rest = rest.trim_start_matches(js::is_ws);
    let (lag, rest) = match rest.chars().next() {
        Some(sign @ ('+' | '-')) => {
            let r = rest.get(1..)?.trim_start_matches(js::is_ws);
            let e = r.find(|c: char| !c.is_ascii_digit()).unwrap_or(r.len());
            if e == 0 {
                return None;
            }
            let digits = r.get(..e)?;
            (format!("{sign}{digits}").parse::<f64>().ok()?, r.get(e..)?)
        }
        _ => (0.0, rest),
    };
    if !rest.chars().all(js::is_ws) {
        return None;
    }
    Some((format!("{col}{row}"), lag))
}

/// `importRemainingWorks({ rows = [], coatRows = [] })`: the legacy "Remaining Hook-up Works" sheet (item columns C..H = F W V N P O,
/// coat columns C..G = BP C2 TOP TU WASH; a cell `{ v: day, f: '=E6+1', checked, red }`) -> `{ items, coats, links, confirm }`.
/// One pass over the formulas: a chain of uncached formulas fills only its first link (as the JS).
///
/// # Errors
/// [`HlvHookupError::BadInput`] for a non-list `rows` / `coatRows`.
pub fn import_remaining_works(a: &Value) -> R<Value> {
    if a.is_null() {
        return Err(HlvHookupError::BadInput(
            "importRemainingWorks needs { rows, coatRows }",
        ));
    }
    let lst = |k: &str| match g(a, k) {
        None => Ok(Vec::new()),
        v => js::arr(v)
            .cloned()
            .ok_or(HlvHookupError::BadInput("rows and coatRows must be lists")),
    };
    let (rows, coat_rows) = (lst("rows")?, lst("coatRows")?);
    struct At {
        rf: String,
        cell: Value,
        loc: (usize, usize, &'static str),
    }
    let mut at: js::OMap<At> = js::OMap::new();
    let mut confirm = Vec::new();
    let mut lists: [Vec<Obj>; 2] = [Vec::new(), Vec::new()];
    for (li, (src, keys, field)) in [
        (&rows, &STEPS[..], "steps"),
        (&coat_rows, &COATS[..], "coats"),
    ]
    .into_iter()
    .enumerate()
    {
        for (ri, r) in src.iter().enumerate() {
            if r.is_null() {
                return Err(HlvHookupError::BadInput("a sheet row is null"));
            }
            let mut out = Obj::new();
            let cells = g(r, "cells");
            for (i, &k) in keys.iter().enumerate() {
                let col = COLS.get(i).copied().unwrap_or("");
                let c = if js::truthy(cells) {
                    js::prop(cells, col)
                } else {
                    None
                };
                let Some(c) = c.filter(|c| js::truthy(Some(c))) else {
                    continue;
                };
                if js::nullish(g(c, "v")) && !js::truthy(g(c, "f")) {
                    continue;
                }
                let v = js::coalesce(g(c, "v"), None)
                    .cloned()
                    .unwrap_or(Value::Null);
                let done = if js::truthy(g(c, "checked")) {
                    v.clone()
                } else {
                    Value::Null
                };
                out.insert(k.into(), json!({ "target": v, "done": done }));
                let rf = format!("{}.{k}", js::jstr(g(r, "no")));
                at.set(
                    format!("{col}{}", js::jstr(g(r, "row"))),
                    At {
                        rf: rf.clone(),
                        cell: c.clone(),
                        loc: (li, ri, k),
                    },
                );
                if js::truthy(g(c, "red")) {
                    confirm.push(json!({ "ref": rf, "why": "red font" }));
                }
            }
            let mut o = Obj::new();
            js::put(&mut o, "no", g(r, "no"));
            js::put(&mut o, "text", g(r, "text"));
            js::put(&mut o, "bar", g(r, "bar"));
            o.insert(field.into(), Value::Object(out));
            if let Some(l) = lists.get_mut(li) {
                l.push(o);
            }
        }
    }
    let field = |li: usize| if li == 0 { "steps" } else { "coats" };
    let target = |lists: &[Vec<Obj>; 2], (li, ri, k): (usize, usize, &str)| -> Option<Value> {
        lists
            .get(li)?
            .get(ri)?
            .get(field(li))?
            .get(k)?
            .get("target")
            .cloned()
    };
    let mut links = Vec::new();
    for e in &at.vals {
        let f = g(&e.cell, "f");
        let ftxt = if js::truthy(f) {
            js::jstr(f)
        } else {
            String::new()
        };
        let Some((src_key, lag)) = formula(&ftxt) else {
            continue;
        };
        let Some(src) = at.get(&src_key) else {
            continue;
        };
        links.push(json!({ "from": src.rf, "to": e.rf, "lag": n(lag) }));
        let mine = target(&lists, e.loc);
        let theirs = target(&lists, src.loc);
        if js::nullish(mine.as_ref()) && !js::nullish(theirs.as_ref()) {
            if !matches!(theirs, Some(Value::Number(_) | Value::Bool(_))) {
                return Err(HlvHookupError::BadInput(
                    "a chained source target must be a number",
                ));
            }
            let (li, ri, k) = e.loc;
            let fld = field(li);
            if let Some(step) = lists
                .get_mut(li)
                .and_then(|l| l.get_mut(ri))
                .and_then(|o| o.get_mut(fld))
                .and_then(|s| s.get_mut(k))
                .and_then(Value::as_object_mut)
            {
                step.insert("target".into(), n(num(theirs.as_ref()) + lag));
            }
        }
    }
    let [items, coats] = lists;
    Ok(json!({ "items": items, "coats": coats, "links": links, "confirm": confirm }))
}
