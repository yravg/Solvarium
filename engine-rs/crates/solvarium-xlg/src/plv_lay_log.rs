//! `analysis/xlg/plvLayLog.js` (canvas row 9, board 42, cards XLG-85..88): the PLV book's Lay Log and the Logbook in PLV mode. A shift
//! row is `{ line, day, shift: 0 (00-12) | 1 (12-24), joints, repairs: [joint no], anchors, dpr }`. `layLog` (KP from / to per shift,
//! brought forward, day total against plan), `closeOut` (laid, balance, lay days, repair rate, peak day per line and in total),
//! `repairList`, `dayRate` (the lay rate panel of a day), `postShift` (a 0-joint shift needs a standby code) and `lineQty`. Equal to
//! the JS on `golden/xlg-plv.json`.
//!
//! Not ported: a text, list or object where the JS adds (`joints`, `anchors`, lay hours, cycle minutes; JS joins strings) and
//! `repairs` that is not a list (or text): refused ([`PlvLayLogError::BadInput`]).

use std::fmt;

use serde_json::{Value, json};

use crate::js::{self, g, n, num, obj};

/// The standby codes of a 0-joint shift
pub const STANDBY: [(&str, &str); 4] = [
    ("W", "weather"),
    ("CS", "client standby"),
    ("CTS", "contractor standby"),
    ("MDT", "mechanical downtime"),
];
/// The repair rate (%) above which a line shows red, unless the book sets its own
pub const REPAIR_LIMIT: f64 = 2.5;

/// Refusals of plvLayLog (all Rust only: the JS throws a TypeError)
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PlvLayLogError {
    /// An argument is not the object or list the JS reads, or a text where the JS adds
    BadInput(&'static str),
}

impl fmt::Display for PlvLayLogError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::BadInput(w) => write!(f, "plvLayLog: {w}"),
        }
    }
}

impl std::error::Error for PlvLayLogError {}

type R<T> = Result<T, PlvLayLogError>;

fn add(v: Option<&Value>) -> R<f64> {
    js::addend(v).ok_or(PlvLayLogError::BadInput(
        "joints, anchors, hours and minutes must be numbers",
    ))
}

fn list<'a>(v: Option<&'a Value>, what: &'static str) -> R<&'a Vec<Value>> {
    js::arr(v).ok_or(PlvLayLogError::BadInput(what))
}

fn object(v: &Value) -> R<&Value> {
    if v.is_null() {
        Err(PlvLayLogError::BadInput(
            "an argument or list entry is null",
        ))
    } else {
        Ok(v)
    }
}

fn reps(s: &Value) -> R<f64> {
    match g(s, "repairs") {
        Some(Value::Array(a)) => Ok(js::uf(a.len())),
        Some(Value::String(t)) => Ok(js::uf(t.encode_utf16().count())),
        _ => Err(PlvLayLogError::BadInput(
            "every shift needs its repairs list",
        )),
    }
}

fn line_shifts<'a>(shifts: &'a [Value], line: Option<&Value>) -> R<Vec<&'a Value>> {
    let mut all = Vec::new();
    for s in shifts {
        if js::strict_eq(g(object(s)?, "line"), line) {
            all.push(s);
        }
    }
    js::sort_by(&mut all, &mut |a: &&Value, b: &&Value| {
        let d = num(g(a, "day")) - num(g(b, "day"));
        js::ord(if d != 0.0 && !d.is_nan() {
            d
        } else {
            num(g(a, "shift")) - num(g(b, "shift"))
        })
    });
    Ok(all)
}

fn bound(
    day: Option<&Value>,
    b: Option<&Value>,
    default: f64,
    op: fn(Option<&Value>, Option<&Value>) -> bool,
    fop: fn(f64, f64) -> bool,
) -> bool {
    match b {
        Some(_) => op(day, b),
        None => fop(num(day), default),
    }
}

/// `layLog({ shifts, line, jointLen, from = -Infinity, to = Infinity, plan = 60 })`: brought forward before day `from`, one row per
/// shift of days [from, to] with KP from / to (km, 3 decimals), metres, NDT shots, the day total on the 12-24 shift, and to date
///
/// # Errors
/// [`PlvLayLogError::BadInput`].
pub fn lay_log(a: &Value) -> R<Value> {
    let a = object(a)?;
    let all = line_shifts(list(g(a, "shifts"), "shifts must be a list")?, g(a, "line"))?;
    let jl = num(g(a, "jointLen"));
    let kp = |j: f64| n(js::round(j * jl / 1000.0, 3));
    let (from, to) = (g(a, "from"), g(a, "to"));
    let plan = g(a, "plan").map_or(60.0, |p| num(Some(p)));
    let mut jt = 0.0;
    for s in &all {
        if bound(g(s, "day"), from, f64::NEG_INFINITY, js::lt, |x, y| x < y) {
            jt += add(g(s, "joints"))?;
        }
    }
    let bf = json!({ "joints": n(jt), "kp": kp(jt) });
    let mut rows = Vec::new();
    for s in &all {
        let d = g(s, "day");
        if !(bound(d, from, f64::NEG_INFINITY, js::ge, |x, y| x >= y)
            && bound(d, to, f64::INFINITY, js::le, |x, y| x <= y))
        {
            continue;
        }
        let joints = add(g(s, "joints"))?;
        let rep = reps(s)?;
        let label = match js::jstr(g(s, "shift")).as_str() {
            "0" => Some(json!("00-12")),
            "1" => Some(json!("12-24")),
            _ => None,
        };
        let mut r = js::spread(Some(s));
        js::put(&mut r, "shiftLabel", label.as_ref());
        r.insert("kpFrom".into(), kp(jt));
        r.insert("kpTo".into(), kp(jt + joints));
        for k in ["welded", "laid"] {
            js::put(&mut r, k, g(s, "joints"));
        }
        r.insert("metres".into(), n(js::round(num(g(s, "joints")) * jl, 1)));
        r.insert("rep".into(), n(rep));
        r.insert("ndt".into(), n(joints + rep));
        js::put(&mut r, "fjc", g(s, "joints"));
        jt += joints;
        if js::strict_eq(g(s, "shift"), Some(&json!(1))) {
            let mut day = 0.0;
            for x in &all {
                if js::strict_eq(g(x, "day"), d) {
                    day += add(g(x, "joints"))?;
                }
            }
            r.insert("dayJoints".into(), n(day));
            r.insert("vsPlan".into(), n(js::round(100.0 * day / plan, 0)));
        }
        rows.push(Value::Object(r));
    }
    Ok(json!({ "bf": bf, "rows": rows, "toDate": { "joints": n(jt), "kp": kp(jt) } }))
}

fn close_row(
    id: Option<&Value>,
    ls: &[&Value],
    sh: &[&Value],
    hours: f64,
    threshold: &Value,
) -> R<Value> {
    let (mut joints, mut laid, mut rep, mut anchors, mut metres) = (0.0, 0.0, 0.0, 0.0, 0.0);
    for l in ls {
        joints += add(g(l, "joints"))?;
    }
    for s in sh {
        laid += add(g(s, "joints"))?;
    }
    for s in sh {
        rep += reps(s)?;
    }
    let mut days: js::OMap<f64> = js::OMap::new();
    for s in sh {
        let k = format!("{}:{}", js::jstr(g(s, "line")), js::jstr(g(s, "day")));
        let v = days
            .get(&k)
            .copied()
            .filter(|x| *x != 0.0 && !x.is_nan())
            .unwrap_or(0.0)
            + add(g(s, "joints"))?;
        days.set(k, v);
    }
    let lay_d = hours / 24.0;
    let rate = if joints != 0.0 && !joints.is_nan() {
        100.0 * rep / joints
    } else {
        0.0
    };
    for l in ls {
        metres += num(g(l, "joints")) * num(g(l, "jointLen"));
    }
    for s in sh {
        anchors += add(g(s, "anchors"))?;
    }
    let peak = days.vals.iter().fold(0.0, |m, &x| js::max(m, x));
    let per_day = if lay_d != 0.0 && !lay_d.is_nan() {
        js::round(laid / lay_d, 0)
    } else {
        0.0
    };
    Ok(obj([
        ("line", id.cloned()),
        ("joints", Some(n(joints))),
        ("metres", Some(n(js::round(metres, 0)))),
        ("laid", Some(n(laid))),
        ("balance", Some(n(joints - laid))),
        ("layDays", Some(n(js::round(lay_d, 1)))),
        ("perDay", Some(n(per_day))),
        ("repairs", Some(n(rep))),
        ("repairRate", Some(n(js::round(rate, 1)))),
        ("red", Some(json!(rate > num(Some(threshold))))),
        ("ndt", Some(n(laid + rep))),
        ("fjc", Some(n(laid))),
        ("anchors", Some(n(anchors))),
        ("peak", Some(n(peak))),
    ]))
}

/// `closeOut({ lines, shifts, layHours: { line: h }, threshold = 2.5 })`: the close-out row per line and the total (with km)
///
/// # Errors
/// [`PlvLayLogError::BadInput`].
pub fn close_out(a: &Value) -> R<Value> {
    let a = object(a)?;
    let lines = list(g(a, "lines"), "lines must be a list")?;
    let shifts = list(g(a, "shifts"), "shifts must be a list")?;
    let lh = g(a, "layHours");
    if js::nullish(lh) && !lines.is_empty() {
        return Err(PlvLayLogError::BadInput("layHours must be an object"));
    }
    let threshold = g(a, "threshold").cloned().unwrap_or(json!(REPAIR_LIMIT));
    let all: Vec<&Value> = shifts.iter().map(object).collect::<R<_>>()?;
    let mut rows = Vec::new();
    for l in lines {
        let l = object(l)?;
        let sh: Vec<&Value> = all
            .iter()
            .copied()
            .filter(|s| js::strict_eq(g(s, "line"), g(l, "line")))
            .collect();
        let hours = num(js::prop(lh, &js::jstr(g(l, "line"))));
        rows.push(close_row(g(l, "line"), &[l], &sh, hours, &threshold)?);
    }
    let mut hours = 0.0;
    let mut km = 0.0;
    for l in lines {
        hours += add(js::prop(lh, &js::jstr(g(l, "line"))))?;
        km += num(g(l, "joints")) * num(g(l, "jointLen"));
    }
    let ls: Vec<&Value> = lines.iter().collect();
    let mut total = close_row(Some(&json!("Total")), &ls, &all, hours, &threshold)?;
    if let Some(o) = total.as_object_mut() {
        o.insert("km".into(), n(js::round(km / 1000.0, 2)));
    }
    Ok(json!({ "rows": rows, "total": total, "threshold": threshold }))
}

/// `repairList(shifts, line, cause)`: one `{ joint, cause, dpr }` per repair of the line, in shift order
///
/// # Errors
/// [`PlvLayLogError::BadInput`].
pub fn repair_list(shifts: &Value, line: Option<&Value>, cause: Option<&Value>) -> R<Value> {
    let mut out = Vec::new();
    for s in line_shifts(list(Some(shifts), "shifts must be a list")?, line)? {
        for j in list(g(s, "repairs"), "every shift needs its repairs list")? {
            out.push(obj([
                ("joint", Some(j.clone())),
                ("cause", cause.cloned()),
                ("dpr", g(s, "dpr").cloned()),
            ]));
        }
    }
    Ok(Value::Array(out))
}

/// The median of the cycle minutes; `Array.prototype.sort` puts undefined last without comparing it (None = undefined)
fn median(xs: &[Option<&Value>]) -> R<Option<Value>> {
    let mut a: Vec<&Value> = xs.iter().copied().flatten().collect();
    js::sort_by(&mut a, &mut |p: &&Value, q: &&Value| {
        js::ord(num(Some(p)) - num(Some(q)))
    });
    let mut a: Vec<Option<&Value>> = a.into_iter().map(Some).collect();
    a.resize(xs.len(), None);
    let len = a.len();
    if len == 0 {
        return Ok(Some(Value::Null));
    }
    if len % 2 == 1 {
        return Ok(a.get((len - 1) / 2).copied().flatten().cloned());
    }
    let x = add(a.get(len / 2 - 1).copied().flatten())?;
    let y = add(a.get(len / 2).copied().flatten())?;
    Ok(Some(n((x + y) / 2.0)))
}

/// `dayRate({ shifts, line, day, plan = 60, target = 80, timeLog = [], cycles = [] })`: joints of the day against plan and target,
/// production hours (`O>PL>PL` rows), joints per hour, the median joint cycle
///
/// # Errors
/// [`PlvLayLogError::BadInput`].
pub fn day_rate(a: &Value) -> R<Value> {
    let a = object(a)?;
    let day = g(a, "day");
    let opt = |k: &str| match g(a, k) {
        None => Ok(&[][..]),
        v => list(v, "timeLog and cycles must be lists").map(Vec::as_slice),
    };
    let mut joints = 0.0;
    for s in list(g(a, "shifts"), "shifts must be a list")? {
        let s = object(s)?;
        if js::strict_eq(g(s, "line"), g(a, "line")) && js::strict_eq(g(s, "day"), day) {
            joints += add(g(s, "joints"))?;
        }
    }
    let mut h = 0.0;
    for r in opt("timeLog")? {
        let r = object(r)?;
        let l = g(r, "line");
        if js::strict_eq(g(r, "day"), day)
            && js::is(g(r, "code"), "O>PL>PL")
            && (!js::truthy(l) || js::strict_eq(l, g(a, "line")))
        {
            h += add(g(r, "h"))?;
        }
    }
    let prod_h = js::round(h, 1);
    let mut c = Vec::new();
    for x in opt("cycles")? {
        let x = object(x)?;
        if js::strict_eq(g(x, "day"), day) {
            c.push(g(x, "min"));
        }
    }
    let plan = g(a, "plan").map_or(60.0, |p| num(Some(p)));
    let target = g(a, "target").map_or(80.0, |p| num(Some(p)));
    let per_hour = if prod_h != 0.0 && !prod_h.is_nan() {
        n(js::round(joints / prod_h, 2))
    } else {
        Value::Null
    };
    Ok(obj([
        ("day", day.cloned()),
        ("joints", Some(n(joints))),
        ("ofPlan", Some(n(js::round(100.0 * joints / plan, 0)))),
        ("ofTarget", Some(n(js::round(100.0 * joints / target, 0)))),
        ("prodH", Some(n(prod_h))),
        ("perHour", Some(per_hour)),
        ("cycleMedian", median(&c)?),
        ("cycleRows", Some(json!(c.len()))),
    ]))
}

/// `postShift(row, code)`: a shift with joints posts; a 0-joint shift posts only with a standby code (W, CS, CTS, MDT)
///
/// # Errors
/// [`PlvLayLogError::BadInput`] for a null row.
pub fn post_shift(row: &Value, code: Option<&Value>) -> R<Value> {
    let row = object(row)?;
    if js::gt(g(row, "joints"), Some(&json!(0))) {
        return Ok(json!({ "posted": true, "row": row }));
    }
    let known = js::truthy(code) && STANDBY.iter().any(|(k, _)| js::jstr(code) == *k);
    if !known {
        let options: Vec<&str> = STANDBY.iter().map(|(k, _)| *k).collect();
        return Ok(
            json!({ "posted": false, "why": "0 joints: pick a standby code", "options": options }),
        );
    }
    let mut o = js::spread(Some(row));
    js::put(&mut o, "standby", code);
    Ok(json!({ "posted": true, "row": o }))
}

/// `lineQty(L, day)`: the joints of the latest quantity version in force on `day` (`qty [{ from, joints }]`), else the line's joints
/// (None = undefined)
///
/// # Errors
/// [`PlvLayLogError::BadInput`] for a null line, a non-list `qty` or a null version.
pub fn line_qty(l: &Value, day: Option<&Value>) -> R<Option<Value>> {
    let l = object(l)?;
    let q = g(l, "qty");
    let qs: &[Value] = if js::truthy(q) {
        list(q, "qty must be a list")?
    } else {
        &[]
    };
    let mut keep = Vec::new();
    for x in qs {
        if js::le(g(object(x)?, "from"), day) {
            keep.push(x);
        }
    }
    js::sort_by(&mut keep, &mut |a: &&Value, b: &&Value| {
        js::ord(num(g(a, "from")) - num(g(b, "from")))
    });
    Ok(match keep.last() {
        Some(x) => g(x, "joints").cloned(),
        None => g(l, "joints").cloned(),
    })
}
