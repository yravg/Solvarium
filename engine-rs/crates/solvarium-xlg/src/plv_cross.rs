//! `analysis/xlg/plvCross.js` (canvas row 9, board 44, cards XLG-92..95): the PLV book's Crossings, A&R Log, heads, deliverables and
//! punch list. Moments in minutes. `crossingRegister` (as-laid KP, separation short of design opens the next NCR and an A punch item),
//! `arLog` (hours abandon to recover by class W / CS / MDT / CTS), `headBox` (offsets against the target box, proposals for the DSV
//! book that never edit it) and `handover`. Equal to the JS on `golden/xlg-plv.json`.
//!
//! Not ported: an A&R code that names an `Object.prototype` key (`constructor` and the like) is an unknown code here, where the JS
//! reads the inherited function. A null argument, list entry or option object (JS TypeError) is refused ([`PlvCrossError::BadInput`]).

use std::fmt;

use serde_json::{Value, json};

use crate::field_time::DAY;
use crate::js::{self, g, jstr, n, num, obj};

/// Refusals of plvCross (the text is the JS Error message)
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PlvCrossError {
    /// `arLog`: a code that is not W, CS, MDT or CTS (the code as the JS writes it)
    UnknownCode(String),
    /// Rust only: an argument is not the object or list the JS reads
    BadInput(&'static str),
}

impl fmt::Display for PlvCrossError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::UnknownCode(c) => write!(f, "plvCross: unknown A&R code {c}"),
            Self::BadInput(w) => write!(f, "plvCross: {w}"),
        }
    }
}

impl std::error::Error for PlvCrossError {}

type R<T> = Result<T, PlvCrossError>;

fn objects<'a>(v: Option<&'a Value>, what: &'static str) -> R<&'a Vec<Value>> {
    let l = js::arr(v).ok_or(PlvCrossError::BadInput(what))?;
    if l.iter().any(Value::is_null) {
        return Err(PlvCrossError::BadInput("a list entry is null"));
    }
    Ok(l)
}

fn object(v: &Value) -> R<&Value> {
    if v.is_null() {
        Err(PlvCrossError::BadInput("an argument is null"))
    } else {
        Ok(v)
    }
}

/// An option object: undefined reads as `{}`, null is refused
fn options(v: Option<&Value>) -> R<Option<&Value>> {
    match v {
        Some(Value::Null) => Err(PlvCrossError::BadInput("the options are null")),
        o => Ok(o),
    }
}

fn opt<'a>(o: Option<&'a Value>, k: &str, d: &'a Value) -> &'a Value {
    o.and_then(|o| g(o, k)).unwrap_or(d)
}

/// `crossingRegister({ crossings, lines, nextNcr = 1 })`: rows with `kpLaid` (joint x the line's joint length, km, 3 decimals),
/// `kpOff` (m) and `status` (`NCR-nn` when the laid separation is less than design, else `closed`), the new NCRs and A punch items
///
/// # Errors
/// [`PlvCrossError::BadInput`].
pub fn crossing_register(a: &Value) -> R<Value> {
    let a = object(a)?;
    let mut len: js::OMap<Option<Value>> = js::OMap::new();
    for l in objects(g(a, "lines"), "lines must be a list")? {
        len.set(js::key(g(l, "line")), g(l, "jointLen").cloned());
    }
    let (mut ncrs, mut punch, mut rows) = (Vec::new(), Vec::new(), Vec::new());
    let start = g(a, "nextNcr").map_or(Value::from(1), Clone::clone);
    let (mut label, mut nv) = (jstr(Some(&start)), num(Some(&start)));
    for c in objects(g(a, "crossings"), "crossings must be a list")? {
        let jl = len.get(&js::key(g(c, "line"))).and_then(Option::as_ref);
        let kp_laid = js::round(num(g(c, "joint")) * num(jl) / 1000.0, 3);
        let short = js::lt(g(c, "sepLaid"), g(c, "sepDesign"));
        let status = if short {
            format!("NCR-{}", js::pad2(&label))
        } else {
            "closed".into()
        };
        let mut r = js::spread(Some(c));
        r.insert("kpLaid".into(), n(kp_laid));
        r.insert(
            "kpOff".into(),
            n(js::round((kp_laid - num(g(c, "kpDesign"))) * 1000.0, 0)),
        );
        r.insert("status".into(), json!(status));
        if short {
            let (sl, sd) = (jstr(g(c, "sepLaid")), jstr(g(c, "sepDesign")));
            ncrs.push(obj([
                ("id", Some(json!(status))),
                ("crossing", g(c, "id").cloned()),
                ("why", Some(json!(format!("separation {sl} < {sd} mm")))),
            ]));
            punch.push(json!({ "cls": "A", "text": format!("{} separation {sl} mm, {status} concession", jstr(g(c, "id"))), "open": true }));
            nv += 1.0;
            label = js::num_str(nv);
        }
        rows.push(Value::Object(r));
    }
    Ok(json!({ "rows": rows, "ncrs": ncrs, "punch": punch }))
}

fn class_of(code: &str) -> Option<&'static str> {
    match code {
        "W" => Some("weather"),
        "CS" => Some("client"),
        "MDT" | "CTS" => Some("own"),
        _ => None,
    }
}

/// `arLog(events, { client = 'Operator B', contractor = 'Contractor A' } = {})`: rows with hours (abandon to recover, 1 decimal),
/// class, party and agreed (all but own equipment), and the totals by class
///
/// # Errors
/// [`PlvCrossError::UnknownCode`]; [`PlvCrossError::BadInput`].
pub fn ar_log(events: &Value, o: Option<&Value>) -> R<Value> {
    let o = options(o)?;
    let (dc, dk) = (json!("Operator B"), json!("Contractor A"));
    let (client, contractor) = (opt(o, "client", &dc), opt(o, "contractor", &dk));
    let mut rows = Vec::new();
    let mut tot: Vec<(&str, f64)> = Vec::new();
    for e in objects(Some(events), "events must be a list")? {
        let code = jstr(g(e, "code"));
        let cls = class_of(&code).ok_or(PlvCrossError::UnknownCode(code))?;
        let hours = js::round((num(g(e, "recover")) - num(g(e, "abandon"))) / 60.0, 1);
        let party = match cls {
            "client" => client.clone(),
            "weather" => json!("weather"),
            _ => contractor.clone(),
        };
        let mut r = js::spread(Some(e));
        r.insert("hours".into(), n(hours));
        r.insert("cls".into(), json!(cls));
        r.insert("party".into(), party);
        r.insert("agreed".into(), json!(cls != "own"));
        tot.push((cls, hours));
        rows.push(Value::Object(r));
    }
    let by = |c: Option<&str>| {
        n(js::round(
            tot.iter()
                .filter(|(k, _)| c.is_none_or(|c| *k == c))
                .fold(0.0, |a, (_, h)| a + h),
            1,
        ))
    };
    let count = rows.len();
    Ok(
        json!({ "rows": rows, "events": count, "hours": by(None), "weather": by(Some("weather")), "client": by(Some("client")), "own": by(Some("own")) }),
    )
}

/// `headBox(heads, { along = 10, across = 5, dsvBook = 'DSV Petrel' } = {})`: per head in the box or the distance outside (m, 1
/// decimal), and a metrology proposal to the DSV book for every head out of the box
///
/// # Errors
/// [`PlvCrossError::BadInput`].
pub fn head_box(heads: &Value, o: Option<&Value>) -> R<Value> {
    let o = options(o)?;
    let (d_al, d_ac, d_bk) = (json!(10), json!(5), json!("DSV Petrel"));
    let (along, across, book) = (
        num(Some(opt(o, "along", &d_al))),
        num(Some(opt(o, "across", &d_ac))),
        opt(o, "dsvBook", &d_bk),
    );
    let mut rows = Vec::new();
    let mut proposals = Vec::new();
    let mut inside = 0;
    for h in objects(Some(heads), "heads must be a list")? {
        let out_along = js::max(0.0, num(g(h, "along")).abs() - along);
        let out_across = js::max(0.0, num(g(h, "across")).abs() - across);
        let falsy = |x: f64| x == 0.0 || x.is_nan();
        let in_box = falsy(out_along) && falsy(out_across);
        let outside = js::round(js::max(out_along, out_across), 1);
        let mut r = js::spread(Some(h));
        r.insert("inBox".into(), json!(in_box));
        r.insert("outside".into(), n(outside));
        let r = Value::Object(r);
        if in_box {
            inside += 1;
        } else {
            let bk = jstr(Some(book));
            let sign = if js::gt(g(&r, "along"), Some(&json!(0))) {
                "+"
            } else {
                ""
            };
            let why = format!(
                "{} {} head {sign}{} m along, {} m outside the box",
                jstr(g(&r, "line")),
                jstr(g(&r, "end")),
                jstr(g(&r, "along")),
                js::num_str(outside)
            );
            proposals.push(json!({ "kind": "proposal", "to": book, "text": format!("{} metrology to {bk} book", jstr(g(&r, "spool"))), "why": why, "edits": [] }));
        }
        rows.push(r);
    }
    let total = rows.len();
    Ok(json!({ "rows": rows, "inBox": inside, "total": total, "proposals": proposals }))
}

/// `handover({ deliverables, punch, effective })`: deliverables issued / due, punch open A / B and closed, and the certificate
/// (effective day, its moment in minutes, the open items it carries by id or text)
///
/// # Errors
/// [`PlvCrossError::BadInput`].
pub fn handover(a: &Value) -> R<Value> {
    let a = object(a)?;
    let punch = objects(g(a, "punch"), "punch must be a list")?;
    let open: Vec<&Value> = punch.iter().filter(|p| js::truthy(g(p, "open"))).collect();
    let del = objects(g(a, "deliverables"), "deliverables must be a list")?;
    let issued = del
        .iter()
        .filter(|d| js::is(g(d, "status"), "issued"))
        .count();
    let cls = |c: &str| open.iter().filter(|p| js::is(g(p, "cls"), c)).count();
    let effective = g(a, "effective");
    let carries: Vec<Value> = open
        .iter()
        .map(|p| {
            js::el(if js::truthy(g(p, "id")) {
                g(p, "id")
            } else {
                g(p, "text")
            })
        })
        .collect();
    Ok(json!({
        "issued": issued, "due": del.len() - issued, "openA": cls("A"), "openB": cls("B"), "closed": punch.len() - open.len(), "items": punch.len(),
        "certificate": obj([("effective", effective.cloned()), ("at", Some(n(num(effective) * DAY))), ("carries", Some(Value::Array(carries)))]),
    }))
}
