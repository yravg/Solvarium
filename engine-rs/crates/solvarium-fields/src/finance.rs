//! The investment fields of an activity (ActNPV, ActIRR, ActMIRR, NPV_Plan, IRR_Plan, PayBackMoment): the port of
//! `app/src/workspace/logic/financeCommands.js` `activityFinance` and the DCF maths it runs (`npvIrr.js` `irrSolve`, `mirrSolve`,
//! `paybackSolve`, `periodRate`; `finance.js` `periodFlows` and the part of `analyse` it reads). The readings Spider does not state
//! are marked ASSUMED in those modules.
//!
//! Input = `activityCashFlows` (JS): the options, the investment and receipts rates, the dates and per activity its dated amounts.

use serde_json::{Value, json};

use crate::js::{self, InputError, pow, refuse};

/// How a period is discounted: `simple` = 1 / (1 + r t), anything else compounds.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Discount {
    /// `method === 'simple'`.
    pub simple: bool,
    /// `at === 'start'`: period i is discounted i - 1 periods.
    pub start: bool,
}

/// `timeOf(i, at)`.
pub fn time_of(i: usize, start: bool) -> f64 {
    i as f64 - if start { 1.0 } else { 0.0 }
}

/// `factorOf(ratePct, t, method)`.
pub fn factor_of(rate_pct: f64, t: f64, simple: bool) -> f64 {
    let r = js::or0(rate_pct) / 100.0;
    if simple {
        1.0 / (1.0 + r * t)
    } else {
        pow(1.0 + r, -t)
    }
}

/// Periods per year of `month` / `quarter` / `year` (`PER_YEAR`).
pub fn per_year(period: Option<&str>) -> Option<f64> {
    match period? {
        "month" => Some(12.0),
        "quarter" => Some(4.0),
        "year" => Some(1.0),
        _ => None,
    }
}

/// `periodRate(annualPct, period, method)`; `None` where JS throws (an unknown period).
pub fn period_rate(annual_pct: f64, period: Option<&str>, simple: bool) -> Option<f64> {
    let k = per_year(period)?;
    let a = js::or0(annual_pct);
    Some(if simple {
        a / k
    } else {
        (pow(1.0 + a / 100.0, 1.0 / k) - 1.0) * 100.0
    })
}

/// `irrSolve` result: status (`ok` | `multiple` | `noRoot` | `noSignChange` | `singleFlow` | `allZero`), roots in %, sign changes.
#[derive(Debug, Clone, PartialEq)]
pub struct Irr {
    /// The status word of `npvIrr.js`.
    pub status: &'static str,
    /// The roots in % (ascending).
    pub roots: Vec<f64>,
    /// Sign changes of the non-zero flows.
    pub sign_changes: usize,
}

impl Irr {
    /// The IRR when it exists and is unique.
    pub fn rate(&self) -> Option<f64> {
        if self.status == "ok" {
            self.roots.first().copied()
        } else {
            None
        }
    }
}

fn scan_grid(lo: f64, hi: f64) -> Vec<f64> {
    let mut g = vec![lo];
    let mut k = (lo * 100.0).floor() + 1.0;
    while k < 100.0 && k / 100.0 < hi {
        if k / 100.0 > lo {
            g.push(k / 100.0);
        }
        k += 1.0;
    }
    let mut r = 1.0;
    while r < hi {
        g.push(r);
        r *= 1.1;
    }
    g.push(hi);
    g
}

/// `irrSolve(flows, { at, method })`.
pub fn irr_solve(flows: &[f64], d: Discount) -> Irr {
    let res = |status, sign_changes, roots| Irr {
        status,
        roots,
        sign_changes,
    };
    let idx: Vec<usize> = (0..flows.len())
        .filter(|&i| js::or0(flows[i]) != 0.0)
        .collect();
    if idx.is_empty() {
        return res("allZero", 0, vec![]);
    }
    if idx.len() == 1 {
        return res("singleFlow", 0, vec![]);
    }
    let sc = idx
        .windows(2)
        .filter(|w| (flows[w[1]] > 0.0) != (flows[w[0]] > 0.0))
        .count();
    if sc == 0 {
        return res("noSignChange", 0, vec![]);
    }
    let f = |r: f64| {
        idx.iter().fold(0.0, |s, &i| {
            s + flows[i] * factor_of(r * 100.0, time_of(i, d.start), d.simple)
        })
    };
    let (mut lo, mut hi) = (-0.99_f64, 100.0_f64);
    if d.simple {
        // 1 / (1 + r t) has a pole at r = -1 / t: stay between the poles
        let (tmin, tmax) = (
            time_of(idx[0], d.start),
            time_of(idx[idx.len() - 1], d.start),
        );
        if tmax > 0.0 {
            lo = lo.max(-1.0 / tmax + 1e-9);
        }
        if tmin < 0.0 {
            hi = hi.min(-1.0 / tmin - 1e-9);
        }
    }
    let scan = |pts: &[f64]| {
        let mut out = Vec::new();
        let (mut pr, mut pv): (Option<f64>, Option<f64>) = (None, None);
        for &r in pts {
            let v = f(r);
            if !v.is_finite() {
                (pr, pv) = (None, None);
                continue;
            }
            if v == 0.0 {
                out.push(r);
            } else if let (Some(p0), Some(v0)) = (pr, pv)
                && v0 != 0.0
                && v0 * v < 0.0
            {
                let (mut a, mut b, mut fa) = (p0, r, v0);
                for _ in 0..200 {
                    let m = (a + b) / 2.0;
                    let fm = f(m);
                    if fm == 0.0 {
                        (a, b) = (m, m);
                        break;
                    }
                    if fa * fm < 0.0 {
                        b = m;
                    } else {
                        (a, fa) = (m, fm);
                    }
                }
                out.push((a + b) / 2.0);
            }
            (pr, pv) = (Some(r), Some(v));
        }
        out
    };
    let grid = scan_grid(lo, hi);
    let vals: Vec<f64> = grid.iter().map(|&r| f(r)).collect();
    let mut found = scan(&grid);
    // NPV turns around inside a cell: two roots may sit in it (or one on a grid point), so scan that stretch 400 times finer
    for k in 1..grid.len().saturating_sub(1) {
        let (d1, d2) = (vals[k] - vals[k - 1], vals[k + 1] - vals[k]);
        if d1.is_finite() && d2.is_finite() && d1 * d2 < 0.0 {
            let fine: Vec<f64> = (0..=400)
                .map(|j| grid[k - 1] + (grid[k + 1] - grid[k - 1]) * f64::from(j) / 400.0)
                .collect();
            found.extend(scan(&fine));
        }
    }
    found.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal)); // JS (a, b) => a - b, stable
    let roots: Vec<f64> = (0..found.len())
        .filter(|&k| k == 0 || found[k] - found[k - 1] > 1e-9 * found[k].abs().max(1.0))
        .map(|k| found[k] * 100.0)
        .collect();
    let status = match roots.len() {
        0 => "noRoot",
        1 => "ok",
        _ => "multiple",
    };
    res(status, sc, roots)
}

/// `mirrSolve(flows, financePct, reinvestPct).rate`.
pub fn mirr_solve(flows: &[f64], finance_pct: f64, reinvest_pct: f64) -> Option<f64> {
    let n = flows.len().checked_sub(1).filter(|&n| n >= 1)?;
    let (mut pv_neg, mut fv_pos) = (0.0, 0.0);
    for (i, &x) in flows.iter().enumerate() {
        if x < 0.0 {
            pv_neg += x / pow(1.0 + finance_pct / 100.0, i as f64);
        } else if x > 0.0 {
            fv_pos += x * pow(1.0 + reinvest_pct / 100.0, (n - i) as f64);
        }
    }
    (pv_neg < 0.0 && fv_pos > 0.0).then(|| (pow(fv_pos / -pv_neg, 1.0 / n as f64) - 1.0) * 100.0)
}

/// `paybackSolve(flows, { which }).at`: elapsed periods to the first (or, `last`, the last held) zero crossing of the cumulative flow.
pub fn payback_solve(flows: &[f64], first: bool) -> Option<f64> {
    if flows.iter().all(|&x| js::or0(x) == 0.0) {
        return None;
    }
    let (mut cum, mut started, mut ups) = (0.0, false, Vec::new());
    for (i, &x) in flows.iter().enumerate() {
        let prev = cum;
        cum += x;
        if !started && js::or0(x) != 0.0 {
            started = true;
            if x > 0.0 {
                ups.push(i as f64);
            }
            continue;
        }
        if prev < 0.0 && cum >= 0.0 {
            ups.push(i as f64 - 1.0 + (-prev) / x);
        }
    }
    if first {
        ups.first().copied()
    } else if cum >= 0.0 {
        ups.last().copied()
    } else {
        None
    }
}

/// A checked `YYYY-MM-DD` (year 1000..9999 so `Date.UTC` reads it as written).
fn ymd(iso: &str) -> Result<(i64, i64, i64), InputError> {
    let b = iso.as_bytes();
    let digits = |r: std::ops::Range<usize>| b[r].iter().all(u8::is_ascii_digit);
    if b.len() != 10
        || b[4] != b'-'
        || b[7] != b'-'
        || !digits(0..4)
        || !digits(5..7)
        || !digits(8..10)
        || b[0] == b'0'
    {
        return refuse(format!("date {iso:?} is not YYYY-MM-DD"));
    }
    let p = |r: std::ops::Range<usize>| iso[r].parse::<i64>().unwrap_or(0);
    Ok((p(0..4), p(5..7), p(8..10)))
}

/// Days since 1970-01-01 of a proleptic Gregorian date (month 1..12).
fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// `isoToMs` / `DAY`: `Date.UTC(y, m - 1, d)` in days, a month or day past its range rolling over as JS does.
fn iso_day(iso: &str) -> Result<i64, InputError> {
    let (y, m, d) = ymd(iso)?;
    let m0 = m - 1;
    Ok(days_from_civil(y + m0.div_euclid(12), m0.rem_euclid(12) + 1, 1) + d - 1)
}

/// `msToIso(day x DAY)`.
fn day_iso(z: i64) -> Result<String, InputError> {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    if !(0..=9999).contains(&y) {
        return refuse(format!("a date in the year {y}"));
    }
    Ok(format!("{y:04}-{m:02}-{d:02}"))
}

/// `periodFlows(items, period, fromIso)` (from set): the amounts summed per month / quarter / year from the period of `from`.
pub fn period_flows(
    items: &[(&str, f64)],
    period: Option<&str>,
    from: &str,
) -> Result<Vec<f64>, InputError> {
    let idx = |iso: &str| -> Result<i64, InputError> {
        let (y, m, _) = ymd(iso)?;
        let m = m - 1;
        Ok(match period {
            Some("year") => y,
            Some("quarter") => y * 4 + m.div_euclid(3),
            _ => y * 12 + m,
        })
    };
    let last = items.iter().map(|x| x.0).max().unwrap_or(from);
    let i0 = idx(from)?;
    let n = idx(last)? - i0 + 1;
    let mut out = vec![0.0; usize::try_from(n.max(1)).unwrap_or(1)];
    for &(date, amount) in items {
        let k = idx(date)? - i0;
        if let Some(slot) = usize::try_from(k).ok().and_then(|k| out.get_mut(k)) {
            *slot += js::or0(amount);
        }
    }
    Ok(out)
}

/// One line of the activity analysis (`inv` or `rec` of the input): rate in %, capitalisation flag and rate.
#[derive(Debug, Clone, Copy)]
struct Line {
    rate: f64,
    capitalise: bool,
    cap_rate: Option<f64>,
}

fn line(v: &Value, annual: bool, period: Option<&str>, simple: bool) -> Result<Line, InputError> {
    let per = |r: f64| {
        if annual {
            period_rate(r, period, simple)
        } else {
            Some(r)
        }
    };
    let Some(rate) = v.get("rate").and_then(Value::as_f64) else {
        return refuse("a cash-flow line without a rate");
    };
    let cap_rate = match v.get("capRate") {
        None | Some(Value::Null) => None,
        Some(x) => Some(
            x.as_f64()
                .ok_or_else(|| InputError("capRate is not a number".into()))?,
        ),
    };
    let unknown = || InputError("an annual rate with an unknown period (JS throws)".into());
    Ok(Line {
        rate: per(js::or0(rate)).ok_or_else(unknown)?,
        capitalise: v
            .get("capitalise")
            .and_then(Value::as_bool)
            .unwrap_or(false),
        cap_rate: match cap_rate {
            Some(c) => Some(per(c).ok_or_else(unknown)?),
            None => None,
        },
    })
}

/// NPV, IRR and MIRR of one activity's amounts (`run` of `activityFinance`).
fn run(
    items: &[(&str, f64, bool)],
    lines: [Line; 2],
    period: Option<&str>,
    d: Discount,
) -> Result<(f64, Option<f64>, Option<f64>), InputError> {
    let from = items.iter().map(|x| x.0).min().unwrap_or("");
    let flows = |rec: bool| {
        let own: Vec<(&str, f64)> = items
            .iter()
            .filter(|x| x.2 == rec)
            .map(|x| (x.0, x.1))
            .collect();
        period_flows(&own, period, from)
    };
    let fl = [flows(false)?, flows(true)?];
    let len = fl[0].len().max(fl[1].len());
    let at = |c: usize, i: usize| js::or0(fl[c].get(i).copied().unwrap_or(0.0));
    let net: Vec<f64> = (0..len).map(|i| 0.0 + at(0, i) + at(1, i)).collect();
    let mut npv = 0.0;
    for i in 0..len {
        let t = time_of(i, d.start);
        npv += (0..2).fold(0.0, |s, c| {
            s + at(c, i) * factor_of(lines[c].rate, t, d.simple)
        });
    }
    let first_neg = (0..2)
        .find(|&c| !lines[c].capitalise && fl[c].iter().any(|&x| x < 0.0))
        .unwrap_or(0);
    let finance = js::or0(lines[first_neg].rate);
    let reinvest = lines
        .iter()
        .find(|l| l.capitalise)
        .map_or(finance, |l| l.cap_rate.unwrap_or(l.rate));
    Ok((
        npv,
        irr_solve(&net, d).rate(),
        mirr_solve(&net, finance, reinvest),
    ))
}

fn opt_num(x: Option<f64>) -> Value {
    x.map_or(Value::Null, |v| json!(v))
}

/// `activityFinance(input)`: per activity of `input.acts` (in order) `{ npv, irr, mirr, npvPlan, irrPlan, payback }`.
pub fn activity_finance(input: &Value) -> Result<Vec<Value>, InputError> {
    let s = |k: &str| input.get(k).and_then(Value::as_str);
    let (period, d) = (
        s("period"),
        Discount {
            simple: s("method") == Some("simple"),
            start: s("at") == Some("start"),
        },
    );
    let first = matches!(s("payback"), None | Some("first"));
    let annual = s("rateBasis") == Some("annual");
    let lines = [
        line(&input["inv"], annual, period, d.simple)?,
        line(&input["rec"], annual, period, d.simple)?,
    ];
    let (Some(start), Some(dd)) = (s("startIso"), s("ddIso")) else {
        return refuse("startIso / ddIso missing");
    };
    let (start_day, _) = (iso_day(start)?, ymd(dd)?);
    let Some(acts) = input.get("acts").and_then(Value::as_array) else {
        return refuse("acts is not a list");
    };
    let mut out = Vec::with_capacity(acts.len());
    for a in acts {
        let Some(list) = a.get(1).and_then(Value::as_array).filter(|l| !l.is_empty()) else {
            return refuse("an activity without its amounts");
        };
        let mut items = Vec::with_capacity(list.len());
        for i in list {
            let (Some(date), Some(amount)) = (
                i.get("date").and_then(Value::as_str),
                i.get("amount").and_then(Value::as_f64),
            ) else {
                return refuse("an amount without a date or a number");
            };
            ymd(date)?;
            items.push((
                date,
                amount,
                i.get("rec").and_then(Value::as_bool).unwrap_or(false),
            ));
        }
        let (npv, irr, mirr) = run(&items, lines, period, d)?;
        let rest: Vec<_> = items.iter().filter(|x| x.0 >= dd).copied().collect();
        let q = if rest.is_empty() {
            None
        } else {
            Some(run(&rest, lines, period, d)?)
        };
        let days = items
            .iter()
            .map(|x| iso_day(x.0).map(|v| v - start_day))
            .collect::<Result<Vec<_>, _>>()?;
        let d0 = days.iter().copied().min().unwrap_or(0);
        let mut daily: Vec<f64> = Vec::new();
        for (x, &day) in items.iter().zip(&days) {
            let k = usize::try_from(day - d0).unwrap_or(0);
            if daily.len() <= k {
                daily.resize(k + 1, 0.0);
            }
            daily[k] += x.1;
        }
        let payback = match payback_solve(&daily, first) {
            Some(pb) => Value::String(day_iso(start_day + d0 + (pb - 1e-9).ceil() as i64)?),
            None => Value::Null,
        };
        let nums = [Some(npv), irr, mirr, q.map(|q| q.0), q.and_then(|q| q.1)];
        if nums.iter().flatten().any(|x| !x.is_finite()) {
            return refuse("an investment field that is not a finite number");
        }
        out.push(json!({
            "npv": npv, "irr": opt_num(irr), "mirr": opt_num(mirr),
            "npvPlan": q.map_or(0.0, |q| q.0), "irrPlan": opt_num(q.and_then(|q| q.1)), "payback": payback,
        }));
    }
    Ok(out)
}
