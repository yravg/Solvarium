//! The earned-value fields of an activity (BCWS, BCWP, ACWP, BAC, CPI / SPI, EAC, f_ES, f_SPI, f_DeviationD / H ...): the port of
//! `app/src/workspace/logic/eva.js` `evaActivities` and `indicators` (definitions in that module's header).
//!
//! Input = `{ dd, pf, hpd, acts }`, built by `evaCompute` from the baseline CPM: per activity its budget, earned share, actual cost,
//! status flags, baseline early start / finish and the working-day indices of its calendar at day 0, es, ef, dd and min(dd, ef).

use std::cell::Cell;

use serde_json::{Map, Value, json};

use crate::js::{self, InputError, refuse};

/// The totals `indicators` takes.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Totals {
    /// Budget at completion.
    pub bac: f64,
    /// Planned value at the data date.
    pub bcws: f64,
    /// Earned value.
    pub bcwp: f64,
    /// Actual cost (`None` = this parameter has no actuals).
    pub acwp: Option<f64>,
    /// Performance factor on the remaining work (`None` = 1 / CPI).
    pub pf: Option<f64>,
    /// Actual time in working days.
    pub at_wd: Option<f64>,
    /// Earned schedule in working days.
    pub es_wd: Option<f64>,
    /// Hours per working day.
    pub hpd: f64,
}

fn r6(v: f64) -> f64 {
    js::round(v * 1e6) / 1e6
}

/// JS `b ? a / b : null`.
fn div(a: f64, b: f64) -> Option<f64> {
    (js::or0(b) != 0.0).then(|| a / b)
}

/// `indicators(totals)` as the JS object; refused when a value is not finite (JSON cannot carry it).
pub fn indicators(t: Totals) -> Result<Map<String, Value>, InputError> {
    let Totals {
        bac,
        bcws,
        bcwp,
        acwp,
        pf,
        at_wd,
        es_wd,
        hpd,
    } = t;
    let bad = Cell::new(false);
    let n = |x: Option<f64>| match x {
        Some(v) if !v.is_finite() => {
            bad.set(true);
            Value::Null
        }
        Some(v) => json!(v),
        None => Value::Null,
    };
    let r = |v: f64| n(Some(r6(v)));
    let actual = acwp.filter(|&a| a > 0.0);
    let cpi = actual.and_then(|a| div(bcwp, a));
    let spi = div(bcwp, bcws);
    let pf_default = cpi.filter(|&c| js::or0(c) != 0.0).map(|c| 1.0 / c);
    let pf_used = pf.or(pf_default);
    let eac = actual
        .and(pf_used)
        .and_then(|p| acwp.map(|a| a + (bac - bcwp) * p));
    let etc = eac.zip(actual).map(|(e, a)| r6(e - a));
    let svt = es_wd.zip(at_wd).map(|(e, a)| e - a);
    let v = json!({
        "bac": r(bac), "bcws": r(bcws), "bcwp": r(bcwp), "acwp": n(acwp.map(r6)),
        "cv": n(actual.map(|a| r6(bcwp - a))), "cvPct": n(actual.and_then(|a| div(bcwp - a, bcwp))),
        "sv": r(bcwp - bcws), "svPct": n(div(bcwp - bcws, bcws)),
        "cpi": n(cpi), "spi": n(spi), "pf": n(pf_used), "pfDefault": n(pf_default), "noActual": actual.is_none(),
        "eac": n(eac.map(r6)), "etc": n(etc), "vac": n(eac.map(|e| r6(bac - e))), "vacPct": n(eac.and_then(|e| div(bac - e, e))),
        "tcpi": n(eac.zip(acwp).and_then(|(e, a)| (js::or0(e - a) != 0.0).then(|| (bac - bcwp) / (e - a)))),
        "psc": n(div(bcws, bac)), "psp": n(div(bcwp, bac)),
        "esWd": n(es_wd), "atWd": n(at_wd), "svtWd": n(svt), "svtHours": n(svt.map(|s| s * hpd)),
        "spit": n(es_wd.zip(at_wd.filter(|&a| js::or0(a) != 0.0)).map(|(e, a)| e / a)),
    });
    match v {
        Value::Object(m) if !bad.get() => Ok(m),
        _ => refuse("an earned-value field that is not a finite number"),
    }
}

/// `shareOf(es, ef, t, wEs, wEf, wMin)`: the planned share at day t, linear in working time between es and ef, clamped 0..1.
pub fn share_of(es: f64, ef: f64, t: f64, w_es: f64, w_ef: f64, w_min: f64) -> f64 {
    if ef <= es {
        return if t >= es { 1.0 } else { 0.0 };
    }
    let total = w_ef - w_es;
    if total <= 0.0 {
        return if t >= ef { 1.0 } else { 0.0 };
    }
    ((w_min - w_es) / total).clamp(0.0, 1.0)
}

/// `evaActivities({ dd, pf, hpd, acts })`: one row per activity, `{ id, name, phase, ...indicators }`.
pub fn eva_activities(input: &Value) -> Result<Vec<Value>, InputError> {
    let fin = |v: &Value, k: &str| -> Result<f64, InputError> {
        v.get(k)
            .and_then(Value::as_f64)
            .filter(|x| x.is_finite())
            .ok_or_else(|| InputError(format!("{k} is not a finite number")))
    };
    let opt = |v: &Value, k: &str| -> Result<Option<f64>, InputError> {
        match v.get(k) {
            None | Some(Value::Null) => Ok(None),
            Some(_) => fin(v, k).map(Some),
        }
    };
    let (dd, pf, hpd) = (fin(input, "dd")?, opt(input, "pf")?, fin(input, "hpd")?);
    let Some(acts) = input.get("acts").and_then(Value::as_array) else {
        return refuse("acts is not a list");
    };
    let mut out = Vec::with_capacity(acts.len());
    for a in acts {
        let f = |k: &str| fin(a, k);
        let (bac, earned, es, ef) = (f("bac")?, f("earned")?, f("es")?, f("ef")?);
        let (w0, w_es, w_ef, w_dd, w_min, a_hpd) = (
            f("w0")?,
            f("wEs")?,
            f("wEf")?,
            f("wDd")?,
            f("wMin")?,
            f("hpd")?,
        );
        let flag = |k: &str| a.get(k).and_then(Value::as_bool).unwrap_or(false);
        let started = !flag("complete") && earned < 1.0 && (earned > 0.0 || flag("active"));
        let mut t = Totals {
            bac,
            bcws: bac * share_of(es, ef, dd, w_es, w_ef, w_min),
            bcwp: bac * earned,
            acwp: opt(a, "acwp")?,
            pf,
            at_wd: None,
            es_wd: None,
            hpd,
        };
        if started {
            (t.es_wd, t.at_wd, t.hpd) = (
                Some(w_es - w0 + earned * (w_ef - w_es)),
                Some(w_dd - w0),
                a_hpd,
            );
        }
        let ind = indicators(t)?;
        let mut row = Map::new();
        for k in ["id", "name", "phase"] {
            row.insert(k.into(), a.get(k).cloned().unwrap_or(Value::Null));
        }
        row.extend(ind);
        out.push(Value::Object(row));
    }
    Ok(out)
}
