//! `analysis/xlg/hlvSimops.js` (canvas row 8, board 39, cards XLG-73..75, XLG-166): the HLV book's SIMOPS shifts, barges and vessel
//! pool. Moments in minutes, hours decimal. `shiftHours` / `moveCut` (the diving matrix, dives per shift, diving hours, the b-part
//! lifting window), `checkMain` (a Main task in a diving a-part, offered the next b-parts), `releaseBarge` / `transit` /
//! `bargeScenario`, `vesselPool` (one vessel on two projects at once) and `fuelPlan` (the bunkering stop). Equal to the JS on
//! `golden/xlg-hlv.json`.
//!
//! Not ported: a text, list or object where the JS adds (`start`, `aH`, `bH`, `lars`, `bottom`, `recover`, `depart`): JS would join
//! strings, Rust refuses ([`HlvSimopsError::BadInput`]). `bargeScenario` ties sort with `localeCompare` on printable ASCII ids only.

use std::cell::Cell;
use std::fmt;

use serde_json::{Value, json};

use crate::js::{self, el, g, n, num, obj};

const H: f64 = 60.0;

/// Refusals of hlvSimops (the text is the JS Error message)
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HlvSimopsError {
    /// `shiftHours`: cutsPerDive is not above 0
    CutsPerDive,
    /// `shiftHours`: a matrix cell names a shift that is not in the list (leg, cell, as JS writes them)
    UnknownShift(String, String),
    /// `transit`: nm below 0 or kn not above 0
    Transit,
    /// `fuelPlan`: capacity not above 0 or rob below 0
    Fuel,
    /// `fuelPlan`: no rate at or above 0 for a leg's mode
    NoRate(String),
    /// Rust only: a cargo barge id that is not printable ASCII text, where `localeCompare` is not ported
    Collation,
    /// Rust only: an argument is not the object or list the JS reads, or a text where the JS adds
    BadInput(&'static str),
}

impl fmt::Display for HlvSimopsError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::CutsPerDive => write!(f, "hlvSimops: cutsPerDive must be above 0"),
            Self::UnknownShift(l, c) => write!(f, "hlvSimops: {l} names an unknown shift {c}"),
            Self::Transit => write!(f, "hlvSimops: transit needs nm >= 0 and kn > 0"),
            Self::Fuel => write!(f, "hlvSimops: fuel needs capacity > 0 and rob >= 0"),
            Self::NoRate(m) => write!(f, "hlvSimops: no fuel rate for {m}"),
            Self::Collation => write!(
                f,
                "hlvSimops: barge ids must be printable ASCII text to sort"
            ),
            Self::BadInput(w) => write!(f, "hlvSimops: {w}"),
        }
    }
}

impl std::error::Error for HlvSimopsError {}

type R<T> = Result<T, HlvSimopsError>;

fn add(v: Option<&Value>) -> R<f64> {
    js::addend(v).ok_or(HlvSimopsError::BadInput(
        "a moment or hour field is text, a list or an object",
    ))
}

fn list<'a>(v: Option<&'a Value>, what: &'static str) -> R<&'a Vec<Value>> {
    js::arr(v).ok_or(HlvSimopsError::BadInput(what))
}

fn object(v: &Value) -> R<&Value> {
    if v.is_object() {
        Ok(v)
    } else {
        Err(HlvSimopsError::BadInput(
            "every list entry must be an object",
        ))
    }
}

struct Shift {
    start: f64,
    a: f64,
    b: f64,
}

fn shift_of(s: &Value) -> R<Shift> {
    let s = object(s)?;
    Ok(Shift {
        start: add(g(s, "start"))?,
        a: add(g(s, "aH"))?,
        b: add(g(s, "bH"))?,
    })
}

/// `shiftHours({ matrix, shifts, cutsPerDive = 10 })`: cuts, dives and diving hours per shift (a dive covers cutsPerDive cuts and
/// takes LARS launch + bottom + recover hours), the a-part (diving) and b-part (lifting) windows in minutes, totals and the shifts
/// whose diving hours overflow their a-part
///
/// # Errors
/// [`HlvSimopsError::CutsPerDive`], [`HlvSimopsError::UnknownShift`], [`HlvSimopsError::BadInput`].
pub fn shift_hours(a: &Value) -> R<Value> {
    let a = object(a)?;
    let cpd = g(a, "cutsPerDive").map_or(10.0, |v| num(Some(v)));
    if cpd.is_nan() || cpd <= 0.0 {
        return Err(HlvSimopsError::CutsPerDive);
    }
    let shifts = list(g(a, "shifts"), "shifts must be a list")?;
    let mut cuts: js::OMap<f64> = js::OMap::new();
    for s in shifts {
        cuts.set(js::key(g(object(s)?, "id")), 0.0);
    }
    let legs = g(a, "matrix")
        .map(object)
        .transpose()?
        .and_then(|m| g(m, "legs"));
    for l in list(legs, "matrix.legs must be a list")? {
        let l = object(l)?;
        for c in list(g(l, "cells"), "every leg needs its cells list")? {
            let k = js::key(Some(c));
            let Some(x) = cuts.get_mut(&k) else {
                return Err(HlvSimopsError::UnknownShift(
                    js::jstr(g(l, "leg")),
                    js::jstr(Some(c)),
                ));
            };
            *x += 1.0;
        }
    }
    let mut rows = Vec::new();
    let (mut total_cuts, mut total_dive, mut lift, mut window) = (0.0, 0.0, 0.0, 0.0);
    let mut overflow = Vec::new();
    for s in shifts {
        let sh = shift_of(s)?;
        let cn = cuts.get(&js::key(g(s, "id"))).copied().unwrap_or(f64::NAN);
        let dives = (cn / cpd).ceil();
        let dive_h = js::round(
            dives * (add(g(s, "lars"))? + add(g(s, "bottom"))? + add(g(s, "recover"))?),
            1,
        );
        let fits = dive_h <= sh.a;
        rows.push(obj([
            ("id", g(s, "id").cloned()),
            ("start", g(s, "start").cloned()),
            ("aFrom", g(s, "start").cloned()),
            ("aTo", Some(n(sh.start + sh.a * H))),
            ("bFrom", Some(n(sh.start + sh.a * H))),
            ("bTo", Some(n(sh.start + (sh.a + sh.b) * H))),
            ("cuts", Some(n(cn))),
            ("dives", Some(n(dives))),
            ("diveH", Some(n(dive_h))),
            ("fits", Some(json!(fits))),
        ]));
        total_cuts += cn;
        total_dive += dive_h;
        if !fits {
            overflow.push(el(g(s, "id")));
        }
    }
    for s in shifts {
        let sh = shift_of(s)?;
        lift += sh.b;
        window = window + sh.a + sh.b;
    }
    Ok(json!({
        "rows": rows, "cuts": n(total_cuts), "diveH": n(js::round(total_dive, 1)), "liftH": n(js::round(lift, 1)),
        "windowH": n(js::round(window, 1)), "overflow": overflow,
    }))
}

/// `moveCut(matrix, leg, depth, shift)`: the matrix with the cell of `leg` at index `depth` set to `shift`
///
/// # Errors
/// [`HlvSimopsError::BadInput`] for a matrix without a legs list or a matching leg without a cells list.
pub fn move_cut(
    matrix: &Value,
    leg: Option<&Value>,
    depth: Option<&Value>,
    shift: Option<&Value>,
) -> R<Value> {
    let legs = list(g(object(matrix)?, "legs"), "matrix.legs must be a list")?;
    let mut out = Vec::new();
    for l in legs {
        if !js::strict_eq(g(object(l)?, "leg"), leg) {
            out.push(l.clone());
            continue;
        }
        let cells = list(g(l, "cells"), "every leg needs its cells list")?;
        let cells: Vec<Value> = cells
            .iter()
            .enumerate()
            .map(|(i, c)| {
                if js::strict_eq(Some(&n(js::uf(i))), depth) {
                    el(shift)
                } else {
                    c.clone()
                }
            })
            .collect();
        let mut o = js::spread(Some(l));
        o.insert("cells".into(), Value::Array(cells));
        out.push(Value::Object(o));
    }
    let mut m = js::spread(Some(matrix));
    m.insert("legs".into(), Value::Array(out));
    Ok(Value::Object(m))
}

/// `checkMain({ tasks, shifts })`: Main tasks (no diving at the same time) overlapping a diving a-part, each offered the b-parts from
/// the first one ending after its start, filled minute by minute (`offer: null` when the b-parts cannot hold it)
///
/// # Errors
/// [`HlvSimopsError::BadInput`].
pub fn check_main(a: &Value) -> R<Value> {
    let a = object(a)?;
    let mut parts = Vec::new();
    for s in list(g(a, "shifts"), "shifts must be a list")? {
        let sh = shift_of(s)?;
        parts.push((
            [sh.start, sh.start + sh.a * H],
            [sh.start + sh.a * H, sh.start + (sh.a + sh.b) * H],
        ));
    }
    js::sort_by(
        &mut parts,
        &mut |x: &([f64; 2], [f64; 2]), y: &([f64; 2], [f64; 2])| js::ord(x.0[0] - y.0[0]),
    );
    let mut flagged = Vec::new();
    for t in list(g(a, "tasks"), "tasks must be a list")? {
        let t = object(t)?;
        if !js::is(g(t, "cls"), "Main") {
            continue;
        }
        let start = add(g(t, "start"))?;
        let dur = js::math_round(num(g(t, "h")) * H);
        let end = start + dur;
        let Some(hit) = parts.iter().find(|p| start < p.0[1] && end > p.0[0]) else {
            continue;
        };
        let mut left = dur;
        let mut offer = Vec::new();
        for p in &parts {
            if left <= 0.0 {
                break;
            }
            if p.1[1] <= start {
                continue;
            }
            let from = js::max(p.1[0], start);
            let take = js::min(left, p.1[1] - from);
            if take > 0.0 {
                offer.push(json!({ "from": n(from), "to": n(from + take) }));
                left -= take;
            }
        }
        flagged.push(obj([
            ("id", g(t, "id").cloned()),
            ("start", g(t, "start").cloned()),
            (
                "dive",
                Some(json!({ "from": n(hit.0[0]), "to": n(hit.0[1]) })),
            ),
            (
                "offer",
                Some(if left > 0.0 {
                    Value::Null
                } else {
                    Value::Array(offer)
                }),
            ),
        ]));
    }
    let ok = flagged.is_empty();
    Ok(json!({ "flagged": flagged, "ok": ok }))
}

/// `releaseBarge(b)`: `{ barge }` released, or `{ error }` while sea-fastening points are still welded
///
/// # Errors
/// [`HlvSimopsError::BadInput`] for a barge that is not an object.
pub fn release_barge(b: &Value) -> R<Value> {
    let b = object(b)?;
    let left = num(g(b, "sfTotal")) - num(g(b, "sfCut"));
    if left > 0.0 {
        let s = if left > 1.0 { "s" } else { "" };
        return Ok(
            json!({ "error": format!("{}: {} sea-fastening point{s} still welded", js::jstr(g(b, "id")), js::num_str(left)) }),
        );
    }
    let mut o = js::spread(Some(b));
    o.insert("released".into(), json!(true));
    Ok(json!({ "barge": o }))
}

/// `transit({ nm, kn, depart })`: `{ hours, arrive }` (hours one decimal, arrival minute = depart + nm / kn hours)
///
/// # Errors
/// [`HlvSimopsError::Transit`], [`HlvSimopsError::BadInput`].
pub fn transit(a: &Value) -> R<Value> {
    let a = object(a)?;
    let (nm, kn) = (num(g(a, "nm")), num(g(a, "kn")));
    if nm.is_nan() || nm < 0.0 || kn.is_nan() || kn <= 0.0 {
        return Err(HlvSimopsError::Transit);
    }
    let depart = add(g(a, "depart"))?;
    Ok(
        json!({ "hours": n(js::round(nm / kn, 1)), "arrive": n(depart + js::math_round(nm / kn * H)) }),
    )
}

/// `bargeScenario({ barges, campaignEnd })`: one cargo barge fewer: the one idle longest before the campaign end goes off hire at its
/// last use, barge-days saved one decimal
///
/// # Errors
/// [`HlvSimopsError::Collation`], [`HlvSimopsError::BadInput`].
pub fn barge_scenario(a: &Value) -> R<Value> {
    let a = object(a)?;
    let end = g(a, "campaignEnd");
    let barges = list(g(a, "barges"), "barges must be a list")?;
    let mut cargo = Vec::new();
    for b in barges {
        if js::is(g(object(b)?, "kind"), "cargo") {
            cargo.push(b);
        }
    }
    let mut idle: Vec<&Value> = cargo
        .iter()
        .copied()
        .filter(|b| !js::nullish(g(b, "lastUse")) && js::lt(g(b, "lastUse"), end))
        .collect();
    let err = Cell::new(false);
    js::sort_by(&mut idle, &mut |x: &&Value, y: &&Value| {
        let d = num(g(x, "lastUse")) - num(g(y, "lastUse"));
        if d != 0.0 && !d.is_nan() {
            return js::ord(d);
        }
        js::locale_cmp(g(x, "id"), g(y, "id")).unwrap_or_else(|| {
            err.set(true);
            std::cmp::Ordering::Equal
        })
    });
    if err.get() {
        return Err(HlvSimopsError::Collation);
    }
    let from = cargo.len();
    let Some(idle) = idle.first() else {
        return Ok(obj([
            ("from", Some(json!(from))),
            ("to", Some(json!(from))),
            ("offHire", Some(Value::Null)),
            ("bargeDays", Some(json!(0))),
            ("finish", end.cloned()),
        ]));
    };
    Ok(obj([
        ("from", Some(json!(from))),
        ("to", Some(n(js::uf(from) - 1.0))),
        ("offHire", g(idle, "id").cloned()),
        ("at", g(idle, "lastUse").cloned()),
        (
            "bargeDays",
            Some(n(js::round(
                (num(end) - num(g(idle, "lastUse"))) / 1440.0,
                1,
            ))),
        ),
        ("finish", end.cloned()),
    ]))
}

/// `vesselPool(bookings)`: the vessels in booking order and the clashes of one vessel on two projects at the same time
///
/// # Errors
/// [`HlvSimopsError::BadInput`].
pub fn vessel_pool(bookings: &Value) -> R<Value> {
    let mut by: js::OMap<(Value, Vec<&Value>)> = js::OMap::new();
    for b in list(Some(bookings), "bookings must be a list")? {
        let b = object(b)?;
        let v = g(b, "vessel");
        let k = js::key(v);
        if !by.has(&k) {
            by.set(k.clone(), (el(v), Vec::new()));
        }
        if let Some(e) = by.get_mut(&k) {
            e.1.push(b);
        }
    }
    let mut clashes = Vec::new();
    for (vessel, l) in &by.vals {
        let mut s = l.clone();
        js::sort_by(&mut s, &mut |x: &&Value, y: &&Value| {
            js::ord(num(g(x, "start")) - num(g(y, "start")))
        });
        for (i, si) in s.iter().enumerate() {
            for sj in s.iter().skip(i + 1) {
                if !js::lt(g(sj, "start"), g(si, "end")) {
                    break;
                }
                if !js::strict_eq(g(sj, "project"), g(si, "project")) {
                    clashes.push(obj([
                        ("vessel", Some(vessel.clone())),
                        ("a", g(si, "project").cloned()),
                        ("b", g(sj, "project").cloned()),
                        ("from", g(sj, "start").cloned()),
                        ("to", Some(n(js::min(num(g(si, "end")), num(g(sj, "end")))))),
                    ]));
                }
            }
        }
    }
    let vessels: Vec<Value> = by.vals.iter().map(|(v, _)| v.clone()).collect();
    Ok(json!({ "vessels": vessels, "clashes": clashes }))
}

/// `fuelPlan({ capacity, rob, rates, legs, minFrac = 0.2 })`: fuel remaining on board (t, one decimal) after each leg (rates t/day
/// per mode, leg hours); the leg where it would fall below minFrac x capacity gets the bunkering stop at the minute it reaches it
///
/// # Errors
/// [`HlvSimopsError::Fuel`], [`HlvSimopsError::NoRate`], [`HlvSimopsError::BadInput`].
pub fn fuel_plan(a: &Value) -> R<Value> {
    let a = object(a)?;
    let (cap, rob) = (num(g(a, "capacity")), num(g(a, "rob")));
    if cap.is_nan() || cap <= 0.0 || rob.is_nan() || rob < 0.0 {
        return Err(HlvSimopsError::Fuel);
    }
    let floor = cap * g(a, "minFrac").map_or(0.2, |v| num(Some(v)));
    let mut left = rob;
    let mut rows = Vec::new();
    let rates = g(a, "rates");
    for l in list(g(a, "legs"), "legs must be a list")? {
        let l = object(l)?;
        if js::nullish(rates) {
            return Err(HlvSimopsError::BadInput("rates must be an object"));
        }
        let rate = num(js::prop(rates, &js::jstr(g(l, "mode"))));
        if rate.is_nan() || rate < 0.0 {
            return Err(HlvSimopsError::NoRate(js::jstr(g(l, "mode"))));
        }
        let burn = rate * num(g(l, "hours")) / 24.0;
        let row = |rob: f64| {
            let mut o = js::spread(Some(l));
            o.insert("burn".into(), n(js::round(burn, 1)));
            o.insert("rob".into(), n(js::round(rob, 1)));
            Value::Object(o)
        };
        if left - burn < floor && rate > 0.0 {
            let h = (left - floor) / rate * 24.0;
            let at = add(g(l, "start"))? + js::math_round(js::max(0.0, h) * H);
            rows.push(row(js::max(floor, left - burn)));
            let bunker = obj([
                ("at", Some(n(at))),
                ("rob", Some(n(js::round(floor, 1)))),
                ("pct", Some(n(js::round(100.0 * floor / cap, 0)))),
                ("leg", g(l, "mode").cloned()),
                (
                    "activity",
                    Some(json!({ "id": "BUNKER", "name": "Bunkering", "start": n(at) })),
                ),
            ]);
            return Ok(json!({ "rows": rows, "bunker": bunker }));
        }
        left -= burn;
        rows.push(row(left));
    }
    Ok(json!({ "rows": rows, "bunker": null }))
}
