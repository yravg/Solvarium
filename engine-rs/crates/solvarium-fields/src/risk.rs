//! The Risk analysis fields of Spider's "Select fields": `riskRows` of `app/src/workspace/logic/spiderFields/risk.js` over the input `riskInput`
//! gathers there, with the per-activity three-scenario rules of `app/src/analysis/risk/threeScenarios.js` (`scenarioRow` over
//! `threeScenarioFacts`) and the Monte Carlo statistics over the sampled run (probBy, inputCdf over sample.js `inverse`, the NPV / IRR share).
//! The sampling, the CPM of each version, the critical schedule and the cash flows stay in JS: they arrive as facts.
//! Curves: riskCurves.js 'spider', 'tri', 'uniform', 'pert' (incomplete beta on V8's `Math.exp` / `Math.log`, `js::exp` / `js::log`).
//! A PERT Monte Carlo input is refused: sample.js tabulates it with `Math.pow`, the platform's pow, not the same bit for bit everywhere.

use std::collections::BTreeMap;

use serde::Deserialize;
use serde_json::Value;

use crate::js::{self, InputError, present, refuse};

/// The field keys of a row, in order (`RISK_KEYS` of risk.js).
pub const KEYS: [&str; 32] = [
    "durContrD",
    "durContr",
    "durProbD",
    "durProb",
    "durCritD",
    "durCrit",
    "critStart",
    "critFin",
    "rReserv",
    "rReservFin",
    "contFin",
    "probTerm3",
    "costContr",
    "costProb",
    "rCostPlan",
    "rCostDiff",
    "wlContr",
    "wlProb",
    "wlCrit",
    "npvContr",
    "npvProb",
    "npvCrit",
    "irrContr",
    "irrProb",
    "irrCrit",
    "probTermMc",
    "durProbDMc",
    "durProbMc",
    "costProbMc",
    "wlProbMc",
    "npvProbMc",
    "irrProbMc",
];

/// The critical-schedule row of an activity.
#[derive(Debug, Clone, Deserialize)]
pub struct Crit {
    /// Late start day.
    pub ls: f64,
    /// Late finish day (exclusive).
    pub late: f64,
    /// Duration in the critical schedule.
    pub dur: f64,
    /// `wdBefore` on the activity's calendar of [ls, ML early start, late, ML early finish].
    pub wb: [f64; 4],
}

/// One activity of `threeScenarioFacts`; triples are [optimistic, most likely, pessimistic].
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScenAct {
    /// Activity id.
    pub id: String,
    /// Desired probability as set (percent).
    #[serde(default, deserialize_with = "present")]
    pub q: Option<Value>,
    /// Hours per day of the activity's calendar.
    pub hpd: f64,
    /// Durations.
    pub dur: [Option<f64>; 3],
    /// Finish in working days (idxBefore of the early finish).
    pub fin: [Option<f64>; 3],
    /// Working days of the user's target finish.
    pub given: Option<f64>,
    /// The user's target finish (exclusive day).
    pub target_day: Option<f64>,
    /// Costs.
    pub cost: [f64; 3],
    /// Demand values of each version.
    pub units: [Vec<Value>; 3],
    /// NPV of each version.
    pub npv: [Option<Value>; 3],
    /// IRR of each version.
    pub irr: [Option<Value>; 3],
    /// NPV on the critical schedule.
    #[serde(default, deserialize_with = "present")]
    pub cnpv: Option<Value>,
    /// IRR on the critical schedule.
    #[serde(default, deserialize_with = "present")]
    pub cirr: Option<Value>,
    /// Critical-schedule row.
    pub crit: Option<Crit>,
}

/// `threeScenarioFacts` (restricted to the activities asked for).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Facts {
    /// Curve model (riskCurves.js).
    #[serde(default, deserialize_with = "present")]
    pub model: Option<Value>,
    /// Version of the critical schedule: 0 optimistic, 1 most likely.
    pub cw: usize,
    /// idxBefore of the most likely version's default calendar.
    pub ml_idx: Vec<f64>,
    /// The activities.
    pub acts: Vec<ScenAct>,
}

/// A Monte Carlo input (sample.js spec).
#[derive(Debug, Clone, Deserialize)]
pub struct Spec {
    /// Optimistic.
    pub o: f64,
    /// Most likely.
    pub ml: f64,
    /// Pessimistic.
    pub p: f64,
    /// 'tri' | 'uni' | 'pert' | 'logn'.
    #[serde(default, deserialize_with = "present")]
    pub dist: Option<Value>,
}

/// The run's facts of an activity.
#[derive(Debug, Clone, Deserialize)]
pub struct Mc {
    /// Index among the tracked activities (-1: not tracked).
    pub k: f64,
    /// Finish of every iteration (exclusive day) when tracked.
    pub finish: Option<Vec<f64>>,
    /// The Monte Carlo input the run draws the duration from.
    pub spec: Option<Spec>,
    /// Cost of the activity (`actCost`).
    pub cost: f64,
    /// Demand values.
    #[serde(default)]
    pub req: Vec<Value>,
}

/// NPV / IRR of one iteration.
#[derive(Debug, Clone, Deserialize)]
pub struct Flow {
    /// NPV.
    #[serde(default, deserialize_with = "present")]
    pub npv: Option<Value>,
    /// IRR.
    #[serde(default, deserialize_with = "present")]
    pub irr: Option<Value>,
}

/// One activity of the input.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Act {
    /// Activity id.
    pub id: String,
    /// Duration.
    pub dur: Option<f64>,
    /// The user's target finish (exclusive day).
    pub target_fin: Option<f64>,
    /// Hours per day of the activity's calendar.
    pub hpd: f64,
    /// The run's facts; none without a run.
    pub mc: Option<Mc>,
    /// Per-iteration NPV / IRR; none when not asked for.
    pub flows: Option<Vec<Option<Flow>>>,
}

/// The input of `riskInput`.
#[derive(Debug, Clone, Deserialize)]
pub struct RiskInput {
    /// Day 0 (UTC ms).
    pub day0: Option<f64>,
    /// The three-scenario facts; none without scenarios.
    pub scen: Option<Facts>,
    /// The activities.
    pub acts: Vec<Act>,
}

// why the three-scenario map is not built: riskCurves.js throws (an unknown model: risk.js shows no rows), or the input is refused
enum Stop {
    Throw,
    Bad(InputError),
}

impl From<InputError> for Stop {
    fn from(e: InputError) -> Self {
        Stop::Bad(e)
    }
}

#[derive(Clone, Copy)]
struct Tp {
    o: f64,
    ml: f64,
    p: f64,
}

#[derive(Clone, Copy, PartialEq)]
enum Model {
    Spider,
    Tri,
    Uniform,
    Pert,
    Unknown,
}

// riskCurves.js
fn tri_q(t: Tp, q: f64) -> f64 {
    let fm = (t.ml - t.o) / (t.p - t.o);
    if q <= fm {
        t.o + (q * (t.p - t.o) * (t.ml - t.o)).sqrt()
    } else {
        t.p - ((1.0 - q) * (t.p - t.o) * (t.p - t.ml)).sqrt()
    }
}

fn tri_f(t: Tp, x: f64) -> f64 {
    if x <= t.o {
        return 0.0;
    }
    if x >= t.p {
        return 1.0;
    }
    if x <= t.ml {
        ((x - t.o) * (x - t.o)) / ((t.p - t.o) * (t.ml - t.o))
    } else {
        1.0 - ((t.p - x) * (t.p - x)) / ((t.p - t.o) * (t.p - t.ml))
    }
}

fn spider_k() -> f64 {
    (23.046 - 12.0)
        / (tri_q(
            Tp {
                o: 12.0,
                ml: 19.0,
                p: 35.0,
            },
            0.7,
        ) - 12.0)
}

// riskCurves.js regularised incomplete beta (Lentz continued fraction), operation for operation
fn lgamma(z: f64) -> f64 {
    const C: [f64; 6] = [
        76.18009172947146,
        -86.50532032941677,
        24.01409824083091,
        -1.231739572450155,
        0.1208650973866179e-2,
        -0.5395239384953e-5,
    ];
    let (mut y, x, mut s) = (z, z, 1.000000000190015);
    let tmp = x + 5.5 - (x + 0.5) * js::log(x + 5.5);
    for c in C {
        y += 1.0;
        s += c / y;
    }
    -tmp + js::log((2.5066282746310005 * s) / x)
}

fn betacf(a: f64, b: f64, x: f64) -> f64 {
    const TINY: f64 = 1e-300;
    let tiny = |v: f64| if v.abs() < TINY { TINY } else { v };
    let mut c = 1.0;
    let mut d = 1.0 / tiny(1.0 - ((a + b) * x) / (a + 1.0));
    let mut h = d;
    for m in 1..=300 {
        let m = f64::from(m);
        let m2 = 2.0 * m;
        let aa = (m * (b - m) * x) / ((a + m2 - 1.0) * (a + m2));
        d = 1.0 / tiny(1.0 + aa * d);
        c = tiny(1.0 + aa / c);
        h *= d * c;
        let aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1.0));
        d = 1.0 / tiny(1.0 + aa * d);
        c = tiny(1.0 + aa / c);
        let del = d * c;
        h *= del;
        if (del - 1.0).abs() < 3e-14 {
            break;
        }
    }
    h
}

fn beta_i(a: f64, b: f64, x: f64) -> f64 {
    if x <= 0.0 {
        return 0.0;
    }
    if x >= 1.0 {
        return 1.0;
    }
    let bt = js::exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * js::log(x) + b * js::log(1.0 - x));
    if x < (a + 1.0) / (a + b + 2.0) {
        (bt * betacf(a, b, x)) / a
    } else {
        1.0 - (bt * betacf(b, a, 1.0 - x)) / b
    }
}

fn pert_cdf(t: Tp, x: f64) -> f64 {
    let a = 1.0 + (4.0 * (t.ml - t.o)) / (t.p - t.o);
    let b = 1.0 + (4.0 * (t.p - t.ml)) / (t.p - t.o);
    beta_i(a, b, (x - t.o) / (t.p - t.o))
}

// riskCurves.js flat: !(p > o)
fn flat(t: Tp) -> bool {
    t.p.is_nan() || t.o.is_nan() || t.p <= t.o
}

fn cdf(m: Model, t: Tp, x: f64) -> Result<f64, Stop> {
    if flat(t) {
        return Ok(if x >= t.o { 1.0 } else { 0.0 });
    }
    match m {
        Model::Tri => Ok(tri_f(t, x)),
        Model::Uniform => Ok(if x <= t.o {
            0.0
        } else if x >= t.p {
            1.0
        } else {
            (x - t.o) / (t.p - t.o)
        }),
        Model::Spider => Ok(if x <= t.o {
            0.0
        } else {
            tri_f(t, t.o + (x - t.o) / spider_k())
        }),
        Model::Pert => Ok(pert_cdf(t, x)),
        Model::Unknown => Err(Stop::Throw),
    }
}

fn quantile(m: Model, t: Tp, q: f64) -> Result<f64, Stop> {
    if flat(t) {
        return Ok(t.o);
    }
    match m {
        Model::Tri => Ok(tri_q(t, q)),
        Model::Uniform => Ok(t.o + q * (t.p - t.o)),
        Model::Spider => Ok(t.o + spider_k() * (tri_q(t, q) - t.o)),
        Model::Pert => {
            let (mut lo, mut hi) = (t.o, t.p);
            for _ in 0..100 {
                let mid = (lo + hi) / 2.0;
                if pert_cdf(t, mid) < q {
                    lo = mid;
                } else {
                    hi = mid;
                }
            }
            Ok((lo + hi) / 2.0)
        }
        Model::Unknown => Err(Stop::Throw),
    }
}

/// riskTargets.js `clampProb`: the percent as set, clamped to 0..100, else 75.
fn clamp_prob(v: Option<&Value>) -> Result<f64, InputError> {
    let x = js::to_number(v)?;
    let blank =
        matches!(v, Some(Value::Null)) || matches!(v, Some(Value::String(s)) if s.is_empty());
    Ok(if x.is_finite() && !blank {
        js::min(100.0, js::max(0.0, x))
    } else {
        75.0
    })
}

/// `Number.isFinite(x) ? x : null` of a JSON value (no coercion).
fn finite(v: Option<&Value>) -> Option<f64> {
    match v {
        Some(Value::Number(n)) => n.as_f64().filter(|x| x.is_finite()),
        _ => None,
    }
}

fn units(req: &[Value]) -> Result<f64, InputError> {
    let mut s = 0.0;
    for n in req {
        s += js::or0(js::to_number(Some(n))?);
    }
    Ok(s)
}

#[derive(Clone, Copy)]
struct Low {
    target: f64,
    prob: f64,
}

#[derive(Clone, Copy)]
struct High {
    target: f64,
    prob: f64,
    crit: Option<f64>,
}

struct CritRow {
    start: f64,
    finish: f64,
    dur: f64,
    cost: f64,
    wh: f64,
}

struct Row {
    dur: Low,
    finish: Low,
    target_day: Option<f64>,
    cost: Low,
    wh: Low,
    npv: Option<High>,
    irr: Option<High>,
    crit: Option<CritRow>,
    buffer: Option<(f64, f64, f64)>,
}

// threeScenarios.js scenarioRow
fn scenario_row(f: &Facts, m: Model, x: &ScenAct) -> Result<Row, Stop> {
    let q = clamp_prob(x.q.as_ref())?;
    let hpd = x.hpd;
    let low = |tp: Tp, given: Option<f64>| -> Result<Low, Stop> {
        let target = match given {
            Some(g) => g,
            None => quantile(m, tp, q / 100.0)?,
        };
        Ok(Low {
            target,
            prob: cdf(m, tp, target)? * 100.0,
        })
    };
    let high = |raw: &[Option<Value>; 3], crit: Option<&Value>| -> Result<Option<High>, Stop> {
        let (Some(o), Some(ml), Some(p)) = (
            finite(raw[0].as_ref()),
            finite(raw[1].as_ref()),
            finite(raw[2].as_ref()),
        ) else {
            return Ok(None);
        };
        let (lo, hi) = (js::min(o, p), js::max(o, p));
        let tp = Tp {
            o: lo,
            ml: js::min(hi, js::max(lo, ml)),
            p: hi,
        };
        let target = quantile(m, tp, 1.0 - q / 100.0)?;
        Ok(Some(High {
            target,
            prob: (1.0 - cdf(m, tp, target)?) * 100.0,
            crit: finite(crit),
        }))
    };
    let trip = |v: [f64; 3]| Tp {
        o: v[0],
        ml: v[1],
        p: v[2],
    };
    let mut fins = [0.0; 3];
    for (i, v) in x.fin.iter().enumerate() {
        fins[i] = match v {
            Some(v) => *v,
            None => return Err(InputError("a finish outside the calendar".into()).into()),
        };
    }
    let given = x.given;
    let fl = low(trip(fins), given)?;
    let need = (fl.target - 1e-9).ceil();
    let mut day = 0usize;
    while day + 1 < f.ml_idx.len() && f.ml_idx[day] < need {
        day += 1;
    }
    let dur = x.dur.map(|d| js::or0(d.unwrap_or(0.0)));
    let wh_of = |i: usize| -> Result<f64, InputError> { Ok(dur[i] * units(&x.units[i])? * hpd) };
    let wh = [wh_of(0)?, wh_of(1)?, wh_of(2)?];
    let cw = if f.cw == 0 { 0 } else { 1 };
    let crit = x.crit.as_ref().map(|c| CritRow {
        start: c.ls,
        finish: c.late,
        dur: c.dur,
        cost: x.cost[cw],
        wh: wh[cw],
    });
    let buffer = match (&x.crit, &crit) {
        (Some(c), Some(r)) => Some((
            (c.wb[0] - c.wb[1]) * hpd,
            (c.wb[2] - c.wb[3]) * hpd,
            r.cost - x.cost[1],
        )),
        _ => None,
    };
    Ok(Row {
        dur: low(trip(dur), None)?,
        finish: fl,
        target_day: if given.is_some() {
            x.target_day
        } else {
            Some(day as f64)
        },
        cost: low(trip(x.cost), None)?,
        wh: low(trip(wh), None)?,
        npv: high(&x.npv, x.cnpv.as_ref())?,
        irr: high(&x.irr, x.cirr.as_ref())?,
        crit,
        buffer,
    })
}

fn model_of(v: Option<&Value>) -> Model {
    match v {
        Some(Value::String(s)) => match s.as_str() {
            "spider" => Model::Spider,
            "tri" => Model::Tri,
            "uniform" => Model::Uniform,
            "pert" => Model::Pert,
            _ => Model::Unknown,
        },
        _ => Model::Unknown,
    }
}

// risk.js riskRows: `scenarioMap` in a try (a throw: no rows)
fn scenario_map(f: Option<&Facts>) -> Result<Option<BTreeMap<String, Row>>, InputError> {
    let Some(f) = f else { return Ok(None) };
    let m = model_of(f.model.as_ref());
    let mut map = BTreeMap::new();
    for x in &f.acts {
        match scenario_row(f, m, x) {
            Ok(r) => {
                map.insert(x.id.clone(), r);
            }
            Err(Stop::Throw) => return Ok(None),
            Err(Stop::Bad(e)) => return Err(e),
        }
    }
    Ok(Some(map))
}

// sample.js normInv: Acklam's rational approximation
fn norm_inv(p: f64) -> f64 {
    const A: [f64; 6] = [
        -39.69683028665376,
        220.9460984245205,
        -275.9285104469687,
        138.357751867269,
        -30.66479806614716,
        2.506628277459239,
    ];
    const B: [f64; 5] = [
        -54.47609879822406,
        161.5858368580409,
        -155.6989798598866,
        66.80131188771972,
        -13.28068155288572,
    ];
    const C: [f64; 6] = [
        -0.007784894002430293,
        -0.3223964580411365,
        -2.400758277161838,
        -2.549732539343734,
        4.374664141464968,
        2.938163982698783,
    ];
    const D: [f64; 4] = [
        0.007784695709041462,
        0.3224671290700398,
        2.445134137142996,
        3.754408661907416,
    ];
    const PL: f64 = 0.02425;
    let p = js::min(1.0 - 1e-12, js::max(1e-12, p));
    let tail = |q: f64| {
        (((((C[0] * q + C[1]) * q + C[2]) * q + C[3]) * q + C[4]) * q + C[5])
            / ((((D[0] * q + D[1]) * q + D[2]) * q + D[3]) * q + 1.0)
    };
    if p < PL {
        return tail((-2.0 * js::log(p)).sqrt());
    }
    if p > 1.0 - PL {
        return -tail((-2.0 * js::log(1.0 - p)).sqrt());
    }
    let q = p - 0.5;
    let r = q * q;
    (((((A[0] * r + A[1]) * r + A[2]) * r + A[3]) * r + A[4]) * r + A[5]) * q
        / (((((B[0] * r + B[1]) * r + B[2]) * r + B[3]) * r + B[4]) * r + 1.0)
}

// sample.js inverse (a PERT input is refused)
fn inverse(s: &Spec, u: f64) -> Result<f64, InputError> {
    let dist = match &s.dist {
        Some(Value::String(d)) if !d.is_empty() => d.as_str(),
        Some(v) if js::truthy(Some(v)) => "",
        _ => "tri",
    };
    match dist {
        "uni" => Ok(s.o + (s.p - s.o) * u),
        "pert" => refuse(
            "a PERT Monte Carlo input (sample.js tabulates it with Math.pow, the platform's pow)",
        ),
        "logn" => {
            if s.ml <= 0.0 || s.p <= s.ml {
                return Ok(js::max(s.o, s.ml));
            }
            let sd = js::log(s.p / s.ml) / 1.2815515655;
            Ok(js::max(s.o, s.ml * js::exp(sd * norm_inv(u))))
        }
        _ => {
            let r = s.p - s.o;
            if r <= 0.0 {
                return Ok(s.ml);
            }
            let fc = (s.ml - s.o) / r;
            Ok(if u < fc {
                s.o + (u * r * (s.ml - s.o)).sqrt()
            } else {
                s.p - ((1.0 - u) * r * (s.p - s.ml)).sqrt()
            })
        }
    }
}

/// risk.js `inputCdf`: P(X <= x) of a Monte Carlo input, by bisection on sample.js `inverse`.
fn input_cdf(s: &Spec, x: f64) -> Result<f64, InputError> {
    if x < inverse(s, 0.0)? {
        return Ok(0.0);
    }
    if x >= inverse(s, 1.0)? {
        return Ok(1.0);
    }
    let (mut lo, mut hi) = (0.0, 1.0);
    for _ in 0..60 {
        let m = (lo + hi) / 2.0;
        if inverse(s, m)? <= x {
            lo = m;
        } else {
            hi = m;
        }
    }
    Ok(lo)
}

fn number(x: Option<f64>) -> Value {
    x.filter(|v| v.is_finite())
        .and_then(serde_json::Number::from_f64)
        .map_or(Value::Null, Value::Number)
}

/// One row of `KEYS` values per activity (`riskRows`).
pub fn risk_rows(inp: &RiskInput) -> Result<Vec<Vec<Value>>, InputError> {
    let map = scenario_map(inp.scen.as_ref())?;
    let day0 = js::or0(inp.day0.unwrap_or(0.0));
    let iso = |d: f64| -> Result<Value, InputError> { Ok(Value::String(js::iso_of_day(day0, d)?)) };
    let mut out = Vec::with_capacity(inp.acts.len());
    for x in &inp.acts {
        let r = map.as_ref().and_then(|m| m.get(&x.id));
        let hpd = x.hpd;
        let adur = x.dur.unwrap_or(f64::NAN);
        let last = |d: f64| if adur > 0.0 { d - 1.0 } else { d };
        let n = |pick: &dyn Fn(&Row) -> Option<f64>| number(r.and_then(pick));
        let date = |pick: &dyn Fn(&Row) -> Option<f64>, end: bool| -> Result<Value, InputError> {
            match r.and_then(pick) {
                None => Ok(Value::String(String::new())),
                Some(v) => iso(if end { last(v) } else { v }),
            }
        };
        let mc = x.mc.as_ref();
        let mc_dur = |target: Option<f64>,
                      scale: &dyn Fn(&Mc) -> Result<f64, InputError>|
         -> Result<Option<f64>, InputError> {
            let (Some(mc), Some(t)) = (mc, target) else {
                return Ok(None);
            };
            let k = scale(mc)?;
            if k.is_nan() || k <= 0.0 {
                return Ok(Some(if t >= 0.0 { 100.0 } else { 0.0 }));
            }
            Ok(Some(
                100.0
                    * match &mc.spec {
                        Some(s) => input_cdf(s, t / k)?,
                        None => {
                            if js::or0(adur) <= t / k + 1e-9 {
                                1.0
                            } else {
                                0.0
                            }
                        }
                    },
            ))
        };
        let mc_high = |t: Option<f64>, npv: bool| -> Result<Option<f64>, InputError> {
            let Some(t) = t else { return Ok(None) };
            let Some(xs) = x.flows.as_ref().filter(|xs| !xs.is_empty()) else {
                return Ok(None);
            };
            let mut c = 0usize;
            for v in xs.iter().flatten() {
                let y = if npv { v.npv.as_ref() } else { v.irr.as_ref() };
                if !js::nullish(y) && js::to_number(y)? >= t - 1e-9 {
                    c += 1;
                }
            }
            Ok(Some(100.0 * c as f64 / xs.len() as f64))
        };
        let target = match r {
            Some(r) => r.target_day,
            None => x.target_fin,
        };
        let mut row = vec![
            n(&|r| Some(r.dur.target)),
            n(&|r| Some(r.dur.target * hpd)),
            n(&|r| Some(r.dur.prob)),
            n(&|r| Some(r.dur.prob)),
            n(&|r| r.crit.as_ref().map(|c| c.dur)),
            n(&|r| r.crit.as_ref().map(|c| c.dur * hpd)),
            date(&|r| r.crit.as_ref().map(|c| c.start), false)?,
            date(&|r| r.crit.as_ref().map(|c| c.finish), true)?,
            n(&|r| r.buffer.map(|b| b.0)),
            n(&|r| r.buffer.map(|b| b.1)),
            match target {
                None => Value::String(String::new()),
                Some(t) => iso(last(t))?,
            },
            n(&|r| Some(r.finish.prob)),
            n(&|r| Some(r.cost.target)),
            n(&|r| Some(r.cost.prob)),
            n(&|r| r.crit.as_ref().map(|c| c.cost)),
            n(&|r| r.buffer.map(|b| b.2)),
            n(&|r| Some(r.wh.target)),
            n(&|r| Some(r.wh.prob)),
            n(&|r| r.crit.as_ref().map(|c| c.wh)),
        ];
        for h in [|r: &Row| r.npv, |r: &Row| r.irr] {
            row.push(n(&|r| h(r).map(|v| v.target)));
            row.push(n(&|r| h(r).map(|v| v.prob)));
            row.push(n(&|r| h(r).and_then(|v| v.crit)));
        }
        // probBy over the run's finishes of the tracked activity, day = target - 1 (on or before: finish <= day + 1)
        row.push(number(match (mc, target) {
            (Some(mc), Some(t)) if mc.k >= 0.0 => {
                let Some(a) = &mc.finish else {
                    return refuse("a tracked activity without its finishes");
                };
                let day = t - 1.0;
                let c = a.iter().filter(|f| **f <= day + 1.0).count();
                Some(100.0 * (c as f64 / a.len() as f64))
            }
            _ => None,
        }));
        let dur_t = r.map(|r| r.dur.target);
        row.push(number(mc_dur(dur_t, &|_| Ok(1.0))?));
        row.push(number(mc_dur(dur_t.map(|t| t * hpd), &|_| Ok(hpd))?));
        row.push(number(mc_dur(r.map(|r| r.cost.target), &|m| {
            Ok(if adur > 0.0 { m.cost / adur } else { 0.0 })
        })?));
        row.push(number(mc_dur(r.map(|r| r.wh.target), &|m| {
            Ok(units(&m.req)? * hpd)
        })?));
        row.push(number(mc_high(
            r.and_then(|r| r.npv).map(|v| v.target),
            true,
        )?));
        row.push(number(mc_high(
            r.and_then(|r| r.irr).map(|v| v.target),
            false,
        )?));
        out.push(row);
    }
    Ok(out)
}
