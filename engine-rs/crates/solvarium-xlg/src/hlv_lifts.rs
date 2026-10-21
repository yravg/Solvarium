//! `analysis/xlg/hlvLifts.js` (canvas row 8, board 37, cards XLG-65..68): the HLV book's Lift Register and Pile Log. Weights in
//! tonnes, moments in minutes. `liftRow` (hook load = (dry + rigging) x DAF x (1 + contingency), utilisation at the radius, the 90 %
//! flag), `liftRegister` (done time from the bar's actual finish, a lift without an MWS CoA keeps its bar out of Ready), `closePile`
//! / `pileSteps` (a refusal needs a sign-off reference), `liftKpis` (a DPR period's lifts and dry tonnes, piles and hours per pile).
//! Equal to the JS on `golden/xlg-hlv.json`.

use std::fmt;

use serde_json::{Value, json};

use crate::js::{self, el, g, n, num};

/// Utilisation above which a lift is flagged
pub const UTIL_FLAG: f64 = 0.9;
/// The pile steps of the default template
pub const PILE_TEMPLATE: [&str; 4] = ["Stab", "Drive", "Re-strike if refused", "Grout"];

/// Refusals of hlvLifts (the text is the JS Error message)
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HlvLiftsError {
    /// A weight, factor or capacity that is not a finite number at or above its minimum (0, DAF 1)
    Number(&'static str, u8),
    /// The crane capacity is 0
    Cap,
    /// Rust only: an argument is not the object or list the JS reads (JS throws a TypeError)
    BadInput(&'static str),
}

impl fmt::Display for HlvLiftsError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Number(k, m) => write!(f, "hlvLifts: {k} must be a number >= {m}"),
            Self::Cap => write!(f, "hlvLifts: cap must be above 0"),
            Self::BadInput(w) => write!(f, "hlvLifts: {w}"),
        }
    }
}

impl std::error::Error for HlvLiftsError {}

type R<T> = Result<T, HlvLiftsError>;

fn number(v: Option<&Value>, k: &'static str, min: u8) -> R<f64> {
    v.and_then(Value::as_f64)
        .filter(|f| f.is_finite() && *f >= f64::from(min))
        .ok_or(HlvLiftsError::Number(k, min))
}

/// `liftRow(l)` -> `{ hook, util, flag, signOffNeeded }` (hook t one decimal, util % one decimal)
///
/// # Errors
/// [`HlvLiftsError::Number`] for dry, rig, cont, cap below 0 or daf below 1, [`HlvLiftsError::Cap`] for cap 0.
pub fn lift_row(l: &Value) -> R<Value> {
    let dry = number(g(l, "dry"), "dry", 0)?;
    let rig = number(g(l, "rig"), "rig", 0)?;
    let daf = number(g(l, "daf"), "daf", 1)?;
    let cont = number(g(l, "cont"), "cont", 0)?;
    let cap = number(g(l, "cap"), "cap", 0)?;
    if cap <= 0.0 {
        return Err(HlvLiftsError::Cap);
    }
    let hook = (dry + rig) * daf * (1.0 + cont);
    let util = hook / cap;
    let flag = util > UTIL_FLAG;
    Ok(
        json!({ "hook": n(js::round(hook, 1)), "util": n(js::round(util * 100.0, 1)), "flag": flag, "signOffNeeded": flag && !js::truthy(g(l, "signOff")) }),
    )
}

fn bars_of(v: Option<&Value>) -> R<Option<&Value>> {
    match v {
        Some(Value::Null) => Err(HlvLiftsError::BadInput("bars must be an object")),
        x => Ok(x),
    }
}

fn rows_of(lifts: Option<&Value>, bars: Option<&Value>) -> R<Vec<Value>> {
    let lifts = js::arr(lifts).ok_or(HlvLiftsError::BadInput("lifts must be a list"))?;
    let bars = bars_of(bars)?;
    let mut rows = Vec::new();
    for l in lifts {
        let c = lift_row(l)?;
        let b = js::prop(bars, &js::jstr(g(l, "bar")));
        let af = b.and_then(|b| g(b, "actualFinish"));
        let done = if js::truthy(b) && !js::nullish(af) {
            af.cloned().unwrap_or(Value::Null)
        } else {
            Value::Null
        };
        let coa = g(l, "coa");
        let has_coa = js::truthy(coa) && !js::is(coa, "none");
        let status = g(l, "status");
        let st = if !done.is_null() {
            Some(json!(if js::is(status, "Closed") {
                "Closed"
            } else {
                "Set"
            }))
        } else if !has_coa && js::is(status, "Ready") {
            Some(json!("Planned"))
        } else {
            status.cloned()
        };
        let mut o = js::spread(Some(l));
        o.extend(js::spread(Some(&c)));
        o.insert("done".into(), done);
        js::put(&mut o, "status", st.as_ref());
        o.insert("barReady".into(), json!(has_coa));
        let gate = if has_coa {
            Value::Null
        } else {
            js::obj([
                ("bar", g(l, "bar").cloned()),
                ("reason", Some(json!("no MWS CoA"))),
            ])
        };
        o.insert("gate".into(), gate);
        rows.push(Value::Object(o));
    }
    Ok(rows)
}

/// `liftRegister({ lifts, bars = {} })`: every lift computed, its done time = the actual finish of its Gantt bar
///
/// # Errors
/// The [`lift_row`] refusals; [`HlvLiftsError::BadInput`] for a non-list `lifts` or null `bars`.
pub fn lift_register(a: &Value) -> R<Value> {
    let rows = rows_of(g(a, "lifts"), g(a, "bars"))?;
    let ids = |f: &dyn Fn(&Value) -> bool| {
        rows.iter()
            .filter(|r| f(r))
            .map(|r| el(g(r, "id")))
            .collect::<Vec<_>>()
    };
    let flagged = ids(&|r| js::truthy(g(r, "flag")));
    let unsigned = ids(&|r| js::truthy(g(r, "signOffNeeded")));
    let no_coa = ids(&|r| !js::truthy(g(r, "barReady")));
    Ok(json!({ "rows": rows, "flagged": flagged, "unsigned": unsigned, "noCoa": no_coa }))
}

/// `closePile(p)`: the closed pile, or `{ error }` when a refusal carries no sign-off reference
#[must_use]
pub fn close_pile(p: &Value) -> Value {
    let so = g(p, "signOff");
    let so = if js::truthy(so) {
        js::jstr(so)
    } else {
        String::new()
    };
    if js::truthy(g(p, "refusal")) && js::trim(&so).is_empty() {
        let msg = format!(
            "pile {} refused at {} m: a sign-off reference is needed before it closes",
            js::jstr(g(p, "pile")),
            js::jstr(g(p, "pen"))
        );
        return json!({ "error": msg });
    }
    let mut o = js::spread(Some(p));
    o.insert("closed".into(), json!(true));
    Value::Object(o)
}

/// `pileSteps(piles, template = PILE_TEMPLATE)`: one step row per pile and template step; the re-strike step only for a refused pile
///
/// # Errors
/// [`HlvLiftsError::BadInput`] for a non-list `piles` / `template` or a step that is not text.
pub fn pile_steps(piles: Option<&Value>, template: Option<&Value>) -> R<Value> {
    let piles = js::iter_of(piles).ok_or(HlvLiftsError::BadInput("piles must be a list"))?;
    let tpl: Vec<Value> = match template {
        None => PILE_TEMPLATE.iter().map(|s| json!(s)).collect(),
        t => js::iter_of(t).ok_or(HlvLiftsError::BadInput("template must be a list"))?,
    };
    let mut out = Vec::new();
    for p in &piles {
        for s in &tpl {
            let st = s
                .as_str()
                .ok_or(HlvLiftsError::BadInput("template steps must be text"))?;
            if st.starts_with("Re-strike") && !js::truthy(g(p, "refusal")) {
                continue;
            }
            out.push(js::obj([
                ("pile", g(p, "pile").cloned()),
                ("leg", g(p, "leg").cloned()),
                ("step", Some(s.clone())),
            ]));
        }
    }
    Ok(Value::Array(out))
}

/// `liftKpis({ lifts, bars = {}, piles = [], from, to, ops = [] })`: a DPR period's lifts and dry tonnes, lifted of total, piles
/// driven and hours per pile, plan against actual per operation
///
/// # Errors
/// The [`lift_register`] refusals; [`HlvLiftsError::BadInput`] for a non-list `piles` / `ops`.
pub fn lift_kpis(a: &Value) -> R<Value> {
    let reg = rows_of(g(a, "lifts"), g(a, "bars"))?;
    let lst = |k: &str| match g(a, k) {
        None => Ok(Vec::new()),
        v => js::arr(v)
            .cloned()
            .ok_or(HlvLiftsError::BadInput("piles and ops must be lists")),
    };
    let (piles, ops) = (lst("piles")?, lst("ops")?);
    let (from, to) = (g(a, "from"), g(a, "to"));
    let day: Vec<&Value> = reg
        .iter()
        .filter(|r| {
            let d = g(r, "done");
            !js::nullish(d) && js::ge(d, from) && js::lt(d, to)
        })
        .collect();
    let driven: Vec<&Value> = piles
        .iter()
        .filter(|p| js::gt(g(p, "pen"), Some(&json!(0))))
        .collect();
    let hours = driven.iter().fold(0.0, |s, p| {
        s + if js::truthy(g(p, "hours")) {
            num(g(p, "hours"))
        } else {
            0.0
        }
    });
    let dry = day.iter().fold(0.0, |s, r| s + num(g(r, "dry")));
    let ops: Vec<Value> = ops
        .iter()
        .map(|o| {
            js::obj([
                ("op", g(o, "op").cloned()),
                ("plan", g(o, "plan").cloned()),
                ("actual", g(o, "actual").cloned()),
                (
                    "var",
                    Some(n(js::round(num(g(o, "actual")) - num(g(o, "plan")), 1))),
                ),
            ])
        })
        .collect();
    let hpp = if driven.is_empty() {
        Value::Null
    } else {
        n(js::round(hours / js::uf(driven.len()), 1))
    };
    Ok(json!({
        "lifts": day.len(), "dryT": n(js::round(dry, 1)), "lifted": reg.iter().filter(|r| !js::nullish(g(r, "done"))).count(), "total": reg.len(),
        "piles": driven.len(), "pilesTotal": piles.len(), "hPerPile": hpp, "ops": ops,
    }))
}
