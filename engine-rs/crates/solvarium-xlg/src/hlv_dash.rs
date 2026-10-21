//! `analysis/xlg/hlvDash.js` (canvas row 8, board 40, cards XLG-76, XLG-77): the HLV book's Dashboard. `vesselTime` (hours per
//! charter class to the cut-off and in the last 24 h, utilisation), `wbsRows` / `weightedProgress` (platform weights, the jacket and
//! topside templates, weights summing to 1.000) and `hlvTiles` (the read-only KPI tiles). Equal to the JS on `golden/xlg-hlv.json`.
//!
//! Not ported: a text, list or object weight in `weightedProgress` (JS joins strings when it adds them): refused.

use std::fmt;

use serde_json::{Value, json};

use crate::field_time::DAY;
use crate::js::{self, g, jstr, n, num, obj};

/// The charter time classes, in tile order
pub const TIME_CLASSES: [&str; 7] = [
    "Productive",
    "Transit",
    "Standby Operator",
    "Standby Contractor",
    "WOW",
    "Equipment",
    "Mob / Demob",
];
/// Jacket step weights as fractions of a platform's weight
pub const JACKET_TEMPLATE: [(&str, f64); 9] = [
    ("Launch", 0.036),
    ("Upend", 0.06),
    ("Set-down", 0.04),
    ("Pile stab", 0.06),
    ("Piling", 0.352),
    ("Grouting", 0.152),
    ("Pile cut", 0.036),
    ("Boatlanding", 0.02),
    ("Jacket survey", 0.02),
];
/// Topside step weights as fractions of a platform's weight (jacket 0.776 + topside 0.224 = 1)
pub const TOPSIDE_TEMPLATE: [(&str, f64); 4] = [
    ("Lift", 0.112),
    ("Hook-up", 0.08),
    ("Post-survey", 0.016),
    ("Weigh anchors", 0.016),
];

/// Refusals of hlvDash (the text is the JS Error message)
#[derive(Debug, Clone, PartialEq)]
pub enum HlvDashError {
    /// `vesselTime`: a Logbook row names a class outside [`TIME_CLASSES`] (as JS writes it)
    UnknownClass(String),
    /// `weightedProgress`: the weights do not sum to 1.000 (the sum to 3 decimals)
    Weights(f64),
    /// Rust only: an argument is not the object or list the JS reads, or a text weight
    BadInput(&'static str),
}

impl fmt::Display for HlvDashError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::UnknownClass(c) => write!(f, "hlvDash: unknown time class {c}"),
            Self::Weights(s) => write!(f, "hlvDash: weights sum to {}, not 1.000", js::num_str(*s)),
            Self::BadInput(w) => write!(f, "hlvDash: {w}"),
        }
    }
}

impl std::error::Error for HlvDashError {}

type R<T> = Result<T, HlvDashError>;

fn not_null<'a>(v: Option<&'a Value>, what: &'static str) -> R<&'a Value> {
    v.filter(|v| !v.is_null())
        .ok_or(HlvDashError::BadInput(what))
}

/// `vesselTime({ rows, cutoff })`: per class hours (one decimal) to the cut-off and in `[cutoff - 24 h, cutoff)`, the class share
/// of the total, utilisation = productive / total
///
/// # Errors
/// [`HlvDashError::UnknownClass`], [`HlvDashError::BadInput`].
pub fn vessel_time(a: &Value) -> R<Value> {
    let a = not_null(Some(a), "vesselTime needs { rows, cutoff }")?;
    let cutoff = num(g(a, "cutoff"));
    let clip = |r: &Value, lo: f64, hi: f64| {
        js::max(
            0.0,
            js::min(num(g(r, "end")), hi) - js::max(num(g(r, "start")), lo),
        )
    };
    let mut by = [(0.0, 0.0); TIME_CLASSES.len()];
    for r in js::arr(g(a, "rows")).ok_or(HlvDashError::BadInput("rows must be a list"))? {
        let r = not_null(Some(r), "a Logbook row is null")?;
        let cls = g(r, "cls");
        let Some(b) = TIME_CLASSES
            .iter()
            .position(|&c| js::is(cls, c))
            .and_then(|i| by.get_mut(i))
        else {
            return Err(HlvDashError::UnknownClass(jstr(cls)));
        };
        b.0 += clip(r, f64::NEG_INFINITY, cutoff);
        b.1 += clip(r, cutoff - DAY, cutoff);
    }
    let total = by.iter().fold(0.0, |s, b| s + b.0);
    let t24 = by.iter().fold(0.0, |s, b| s + b.1);
    let share = |x: f64| {
        if total != 0.0 && !total.is_nan() {
            js::round(100.0 * x / total, 1)
        } else {
            0.0
        }
    };
    let rows: Vec<Value> = TIME_CLASSES
        .iter()
        .zip(by)
        .map(|(c, b)| json!({ "cls": c, "toDate": n(js::round(b.0 / 60.0, 1)), "pct": n(share(b.0)), "last24": n(js::round(b.1 / 60.0, 1)) }))
        .collect();
    let prod = by.first().map_or(0.0, |b| b.0);
    Ok(
        json!({ "rows": rows, "total": n(js::round(total / 60.0, 1)), "last24": n(js::round(t24 / 60.0, 1)), "utilisation": n(share(prod)) }),
    )
}

fn or0(v: Option<&Value>) -> Value {
    if js::truthy(v) {
        v.cloned().unwrap_or(Value::Null)
    } else {
        json!(0)
    }
}

/// `wbsRows({ platforms = [], current })`: one row per finished / open platform, then the current platform's template steps
/// (weight = platform weight x step fraction, progress from its actuals, Hook-up from the tracker's done / total)
///
/// # Errors
/// [`HlvDashError::BadInput`].
pub fn wbs_rows(a: &Value) -> R<Value> {
    let a = not_null(Some(a), "wbsRows needs { platforms, current }")?;
    let platforms = match g(a, "platforms") {
        None => &Vec::new(),
        v => js::arr(v).ok_or(HlvDashError::BadInput("platforms must be a list"))?,
    };
    let mut rows = Vec::new();
    for p in platforms {
        let p = not_null(Some(p), "a platform is null")?;
        rows.push(obj([
            (
                "id",
                Some(json!(format!("{} jacket + topside", jstr(g(p, "id"))))),
            ),
            ("weight", g(p, "weight").cloned()),
            (
                "progress",
                Some(json!(if js::truthy(g(p, "complete")) { 1 } else { 0 })),
            ),
            ("plan", Some(json!(1))),
            ("source", Some(json!("tracker"))),
        ]));
    }
    let cur = g(a, "current");
    if let Some(c) = cur.filter(|c| js::truthy(Some(c))) {
        for (part, tpl) in [
            ("jacket", &JACKET_TEMPLATE[..]),
            ("topside", &TOPSIDE_TEMPLATE[..]),
        ] {
            for &(step, f) in tpl {
                let hook = step == "Hook-up" && js::truthy(g(c, "hookup"));
                let progress = if hook {
                    let h = g(c, "hookup");
                    let total = js::prop(h, "total");
                    if js::truthy(total) {
                        n(num(js::prop(h, "done")) / num(total))
                    } else {
                        json!(0)
                    }
                } else {
                    or0(js::prop(
                        Some(not_null(
                            g(c, "actual"),
                            "current.actual must be an object",
                        )?),
                        step,
                    ))
                };
                let plan = or0(js::prop(
                    Some(not_null(g(c, "plan"), "current.plan must be an object")?),
                    step,
                ));
                let source = if hook {
                    "Hook-up Tracker"
                } else {
                    match step {
                        "Lift" => "Lift Register",
                        "Piling" => "Pile Log",
                        _ => "Gantt",
                    }
                };
                rows.push(json!({
                    "id": format!("{} {part} · {step}", jstr(g(c, "id"))), "weight": n(num(g(c, "weight")) * f), "progress": progress,
                    "plan": plan, "source": source,
                }));
            }
        }
    }
    Ok(Value::Array(rows))
}

/// `weightedProgress(rows)`: earned and planned per row (3 decimals), overall and plan percent, SPI (null without plan)
///
/// # Errors
/// [`HlvDashError::Weights`] when the weights do not sum to 1.000; [`HlvDashError::BadInput`].
pub fn weighted_progress(rows: &Value) -> R<Value> {
    let rows = js::arr(Some(rows)).ok_or(HlvDashError::BadInput("rows must be a list"))?;
    let mut sum = 0.0;
    for r in rows {
        let r = not_null(Some(r), "a progress row is null")?;
        sum +=
            js::addend(g(r, "weight")).ok_or(HlvDashError::BadInput("weights must be numbers"))?;
    }
    let s3 = js::round(sum, 3);
    if s3 != 1.0 {
        return Err(HlvDashError::Weights(s3));
    }
    let w = |r: &Value| num(g(r, "weight"));
    let earned = rows
        .iter()
        .fold(0.0, |s, r| s + w(r) * num(g(r, "progress")));
    let planned = rows.iter().fold(0.0, |s, r| s + w(r) * num(g(r, "plan")));
    let out: Vec<Value> = rows
        .iter()
        .map(|r| {
            let mut o = js::spread(Some(r));
            o.insert("weight".into(), n(js::round(w(r), 3)));
            o.insert(
                "earned".into(),
                n(js::round(w(r) * num(g(r, "progress")), 3)),
            );
            o.insert("planned".into(), n(js::round(w(r) * num(g(r, "plan")), 3)));
            o.insert("pct".into(), n(js::round(100.0 * num(g(r, "progress")), 0)));
            Value::Object(o)
        })
        .collect();
    let spi = if planned != 0.0 && !planned.is_nan() {
        n(js::round(earned / planned, 3))
    } else {
        Value::Null
    };
    Ok(json!({
        "rows": out, "weights": n(s3), "overall": n(js::round(100.0 * earned, 1)), "plan": n(js::round(100.0 * planned, 1)), "spi": spi,
    }))
}

/// `hlvTiles({ wbs, hookup, lifts, piles, time, finish, punch })`: the seven read-only KPI tiles, each naming its sheet and rows
///
/// # Errors
/// [`HlvDashError::BadInput`] when one of the seven results is missing or null.
pub fn hlv_tiles(a: &Value) -> R<Value> {
    let a = not_null(Some(a), "hlvTiles needs its seven results")?;
    let part = |k: &'static str| {
        not_null(
            g(a, k),
            "hlvTiles needs wbs, hookup, lifts, piles, time, finish and punch",
        )
    };
    let (wbs, hookup, lifts, piles, time, finish, punch) = (
        part("wbs")?,
        part("hookup")?,
        part("lifts")?,
        part("piles")?,
        part("time")?,
        part("finish")?,
        part("punch")?,
    );
    let s = |v: &Value, k: &str| jstr(g(v, k));
    let t = |id: &str, value: String, sub: String, sheet: &str, rows: Option<Value>| json!({ "id": id, "value": value, "sub": sub, "source": obj([("sheet", Some(json!(sheet))), ("rows", rows)]), "readOnly": true });
    let sign = if js::ge(g(finish, "varDays"), Some(&json!(0))) {
        "+"
    } else {
        ""
    };
    Ok(json!([
        t(
            "structures",
            format!("{} / {}", s(piles, "platformsDone"), s(piles, "platforms")),
            format!("piles {} / {}", s(piles, "driven"), s(piles, "total")),
            "Pile Log",
            Some(json!("all"))
        ),
        t(
            "overall",
            format!("{} %", s(wbs, "overall")),
            format!("plan {} % · SPI {}", s(wbs, "plan"), s(wbs, "spi")),
            "Dashboard",
            Some(json!("weighted progress"))
        ),
        t(
            "finish",
            format!("{sign}{} d", s(finish, "varDays")),
            format!(
                "forecast {} · base {}",
                s(finish, "forecast"),
                s(finish, "base")
            ),
            "Aurora-Sch.",
            Some(json!("forecast finish"))
        ),
        t(
            "hookup",
            format!("{} %", s(hookup, "pct")),
            format!(
                "{} / {} steps · {} past target",
                s(hookup, "done"),
                s(hookup, "total"),
                s(hookup, "late")
            ),
            "Hook-up Tracker",
            g(hookup, "platform").cloned()
        ),
        t(
            "lifts",
            format!("{} · {} t", s(lifts, "lifts"), s(lifts, "dryT")),
            format!(
                "{} of {} lifts · {} h per pile",
                s(lifts, "lifted"),
                s(lifts, "total"),
                s(lifts, "hPerPile")
            ),
            "Lift Register",
            Some(json!("DPR period"))
        ),
        t(
            "punch",
            format!("{} open", s(punch, "open")),
            format!("A {} · B {}", s(punch, "a"), s(punch, "b")),
            "Punch List",
            Some(json!("open"))
        ),
        t(
            "time",
            format!("{} %", s(time, "utilisation")),
            format!("{} h to date", s(time, "total")),
            "Logbook",
            Some(json!("all"))
        ),
    ]))
}
