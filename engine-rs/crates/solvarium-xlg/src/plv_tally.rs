//! `analysis/xlg/plvTally.js` (canvas row 9, board 43, cards XLG-89..91): the PLV book's Pipe Tally and Cargo & Shipments. Moments
//! in minutes, lengths in m, KP in km. `tallyRows` (cumulative measured km and nominal KP per joint), `heatSearch`, `cargo` (shipments
//! that balance, laid of shipped), `pipeOnBoard` (the stock-out warning) and `mom`. Equal to the JS on `golden/xlg-plv.json`.
//!
//! `tallyRows` sorts lines with `localeCompare`: ported for printable ASCII line names only ([`PlvTallyError::Collation`]). Not
//! ported: a text, list or object where the JS adds (`len`, `rejected`, `returned`, `shipped`, `cutoff`, `lastJoint`, `onDeck`; JS
//! joins strings) and an `eta` that is not a list: refused ([`PlvTallyError::BadInput`]).

use std::cell::Cell;
use std::fmt;

use serde_json::{Value, json};

use crate::field_time::DAY;
use crate::js::{self, el, g, n, num, obj};

const HOUR: f64 = 60.0;

/// Refusals of plvTally (the text is the JS Error message)
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PlvTallyError {
    /// `pipeOnBoard`: a rate that is not above 0
    Rate,
    /// Rust only: a line name that is not printable ASCII text, where `localeCompare` is not ported
    Collation,
    /// Rust only: an argument is not the object or list the JS reads, or a text where the JS adds
    BadInput(&'static str),
}

impl fmt::Display for PlvTallyError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Rate => write!(f, "plvTally: lay rate must be above 0 joints per day"),
            Self::Collation => write!(
                f,
                "plvTally: line names must be printable ASCII text to sort"
            ),
            Self::BadInput(w) => write!(f, "plvTally: {w}"),
        }
    }
}

impl std::error::Error for PlvTallyError {}

type R<T> = Result<T, PlvTallyError>;

fn add(v: Option<&Value>) -> R<f64> {
    js::addend(v).ok_or(PlvTallyError::BadInput(
        "a count, length or moment is text, a list or an object",
    ))
}

fn list<'a>(v: Option<&'a Value>, what: &'static str) -> R<&'a Vec<Value>> {
    js::arr(v).ok_or(PlvTallyError::BadInput(what))
}

fn objects<'a>(v: Option<&'a Value>, what: &'static str) -> R<Vec<&'a Value>> {
    let l = list(v, what)?;
    if l.iter().any(Value::is_null) {
        return Err(PlvTallyError::BadInput("a list entry is null"));
    }
    Ok(l.iter().collect())
}

fn object(v: &Value) -> R<&Value> {
    if v.is_null() {
        Err(PlvTallyError::BadInput("an argument is null"))
    } else {
        Ok(v)
    }
}

/// `tallyRows(joints, jointLen)`: joints sorted by line and joint number, each with `cum` (measured km to date on its line) and `kp`
/// (km on the nominal joint length), 3 decimals
///
/// # Errors
/// [`PlvTallyError::Collation`], [`PlvTallyError::BadInput`].
pub fn tally_rows(joints: &Value, joint_len: Option<&Value>) -> R<Value> {
    let mut js_ = objects(Some(joints), "joints must be a list")?;
    let err = Cell::new(false);
    js::sort_by(&mut js_, &mut |a: &&Value, b: &&Value| {
        let c = js::locale_cmp(g(a, "line"), g(b, "line")).unwrap_or_else(|| {
            err.set(true);
            std::cmp::Ordering::Equal
        });
        if c == std::cmp::Ordering::Equal {
            js::ord(num(g(a, "joint")) - num(g(b, "joint")))
        } else {
            c
        }
    });
    if err.get() {
        return Err(PlvTallyError::Collation);
    }
    let mut cum: js::OMap<f64> = js::OMap::new();
    let mut out = Vec::new();
    for j in js_ {
        let k = js::key(g(j, "line"));
        let before = cum
            .get(&k)
            .copied()
            .filter(|x| *x != 0.0 && !x.is_nan())
            .unwrap_or(0.0);
        let c = before + add(g(j, "len"))?;
        cum.set(k, c);
        let mut o = js::spread(Some(j));
        o.insert("cum".into(), n(js::round(c / 1000.0, 3)));
        o.insert(
            "kp".into(),
            n(js::round(num(g(j, "joint")) * num(joint_len) / 1000.0, 3)),
        );
        out.push(Value::Object(o));
    }
    Ok(Value::Array(out))
}

/// `heatSearch({ rows, rejected, repairs = [] }, heat)`: every pipe of one heat: laid (count, first and last row), on deck, rejected
/// and the weld repairs on its laid joints
///
/// # Errors
/// [`PlvTallyError::BadInput`].
pub fn heat_search(a: &Value, heat: Option<&Value>) -> R<Value> {
    let a = object(a)?;
    let rows = objects(g(a, "rows"), "rows must be a list")?;
    let mine: Vec<&Value> = rows
        .into_iter()
        .filter(|r| js::strict_eq(g(r, "heat"), heat))
        .collect();
    let laid: Vec<&Value> = mine
        .iter()
        .copied()
        .filter(|r| js::is(g(r, "status"), "laid"))
        .collect();
    let repairs = match g(a, "repairs") {
        None => Vec::new(),
        v => objects(v, "repairs must be a list")?,
    };
    let rep: Vec<Value> = repairs
        .into_iter()
        .filter(|x| {
            laid.iter().any(|r| {
                js::strict_eq(g(r, "line"), g(x, "line"))
                    && js::strict_eq(g(r, "joint"), g(x, "joint"))
            })
        })
        .cloned()
        .collect();
    let rejected: Vec<Value> = objects(g(a, "rejected"), "rejected must be a list")?
        .into_iter()
        .filter(|r| js::strict_eq(g(r, "heat"), heat))
        .cloned()
        .collect();
    let deck = mine
        .iter()
        .filter(|r| js::is(g(r, "status"), "deck"))
        .count();
    Ok(obj([
        ("heat", heat.cloned()),
        ("pipes", Some(json!(mine.len() + rejected.len()))),
        ("laid", Some(json!(laid.len()))),
        (
            "from",
            Some(laid.first().map_or(Value::Null, |r| (*r).clone())),
        ),
        (
            "to",
            Some(laid.last().map_or(Value::Null, |r| (*r).clone())),
        ),
        ("deck", Some(json!(deck))),
        ("rejected", Some(Value::Array(rejected))),
        ("repairs", Some(Value::Array(rep))),
    ]))
}

/// `cargo({ shipments, rows, lineJoints })`: per shipment laid and on deck from the tally, balanced (shipped = laid + rejected +
/// returned + on deck once arrived) and its state; totals, laid of arrived and planned (line joints of shipped), in percent
///
/// # Errors
/// [`PlvTallyError::BadInput`].
pub fn cargo(a: &Value) -> R<Value> {
    let a = object(a)?;
    let shipments = objects(g(a, "shipments"), "shipments must be a list")?;
    let rows = if shipments.is_empty() {
        Vec::new()
    } else {
        objects(g(a, "rows"), "rows must be a list")?
    };
    let by = |id: Option<&Value>, st: &str| {
        rows.iter()
            .filter(|r| js::strict_eq(g(r, "ship"), id) && js::is(g(r, "status"), st))
            .count()
    };
    let mut out = Vec::new();
    let (mut arrived, mut shipped, mut laid_t, mut rejected, mut returned, mut deck_t) =
        (0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
    let mut unbalanced = Vec::new();
    for s in shipments {
        let (laid, deck) = (by(g(s, "id"), "laid"), by(g(s, "id"), "deck"));
        let bal = js::uf(laid) + add(g(s, "rejected"))? + add(g(s, "returned"))? + js::uf(deck);
        let eta = list(g(s, "eta"), "every shipment needs its eta list")?;
        let late = eta.len() > 1 && js::gt(eta.last(), eta.first());
        let not_in = js::nullish(g(s, "arrived"));
        let state = if not_in {
            if late { "late" } else { "due" }
        } else if deck > 0 {
            "in use"
        } else if js::truthy(g(s, "returned")) {
            "closed"
        } else {
            "used"
        };
        let balanced =
            not_in || (!bal.is_nan() && g(s, "shipped").and_then(Value::as_f64) == Some(bal));
        let mut o = js::spread(Some(s));
        o.insert("laid".into(), json!(laid));
        o.insert("deck".into(), json!(deck));
        o.insert("balanced".into(), json!(balanced));
        o.insert("state".into(), json!(state));
        o.insert("eta".into(), eta.last().cloned().unwrap_or(Value::Null));
        o.insert(
            "etaWas".into(),
            if eta.len() > 1 {
                eta.first().cloned().unwrap_or(Value::Null)
            } else {
                Value::Null
            },
        );
        let sh = add(g(s, "shipped"))?;
        if !not_in {
            arrived += sh;
        }
        shipped += sh;
        laid_t += js::uf(laid);
        rejected += add(g(s, "rejected"))?;
        returned += add(g(s, "returned"))?;
        deck_t += js::uf(deck);
        if !balanced {
            unbalanced.push(el(g(s, "id")));
        }
        out.push(Value::Object(o));
    }
    Ok(json!({
        "rows": out, "shipped": n(shipped), "arrived": n(arrived), "laid": n(laid_t), "rejected": n(rejected), "returned": n(returned),
        "deck": n(deck_t), "toDate": n(js::round(100.0 * laid_t / arrived, 1)), "planned": n(js::round(100.0 * num(g(a, "lineJoints")) / shipped, 1)),
        "unbalanced": unbalanced,
    }))
}

/// `pipeOnBoard({ cutoff, onDeck, rate, lastJoint, jointLen, next: { id, eta }, owner, code })`: the shortfall warning when the
/// on-deck pipe runs out (to the hour) before the next shipment arrives, else null
///
/// # Errors
/// [`PlvTallyError::Rate`] for a rate not above 0; [`PlvTallyError::BadInput`].
pub fn pipe_on_board(a: &Value) -> R<Value> {
    let a = object(a)?;
    let rate = num(g(a, "rate"));
    if rate.is_nan() || rate <= 0.0 {
        return Err(PlvTallyError::Rate);
    }
    let on_deck = add(g(a, "onDeck"))?;
    let out = js::math_round((add(g(a, "cutoff"))? + on_deck / rate * DAY) / HOUR) * HOUR;
    let joint = add(g(a, "lastJoint"))? + on_deck;
    let next = g(a, "next");
    let eta = next.and_then(|x| g(x, "eta"));
    if !js::truthy(next) || num(eta) <= out {
        return Ok(Value::Null);
    }
    Ok(obj([
        ("stockOut", Some(n(out))),
        ("joint", Some(n(joint))),
        (
            "kp",
            Some(n(js::round(joint * num(g(a, "jointLen")) / 1000.0, 3))),
        ),
        ("days", Some(n(js::round(on_deck / rate, 1)))),
        ("next", next.and_then(|x| g(x, "id")).cloned()),
        ("arrives", eta.cloned()),
        ("gapH", Some(n(js::round((num(eta) - out) / HOUR, 1)))),
        ("owner", g(a, "owner").cloned()),
        ("code", g(a, "code").cloned()),
    ]))
}

/// `mom({ lineJoints, laid, onDeck, toArrive, rejected, returned })`: the MOM material summary
///
/// # Errors
/// [`PlvTallyError::BadInput`] for a null argument.
pub fn mom(a: &Value) -> R<Value> {
    let a = object(a)?;
    Ok(obj([
        ("welds", g(a, "laid").cloned()),
        (
            "remaining",
            Some(n(num(g(a, "lineJoints")) - num(g(a, "laid")))),
        ),
        ("onBoard", g(a, "onDeck").cloned()),
        ("toArrive", g(a, "toArrive").cloned()),
        ("rejected", g(a, "rejected").cloned()),
        ("returned", g(a, "returned").cloned()),
    ]))
}
