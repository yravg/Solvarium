//! XLG Rules Apply kernels (`app/src/analysis/xlg/rulesApply.ts`).
//! Zero-JSON typed-array entry points for Monte Carlo riskRun, LD totals, and CD checks.

use crate::acumen_stats::acumen_p_value_sorted;
use crate::risk::DotnetRandom;

#[inline]
fn tri_inv(o: f64, ml: f64, p: f64, u: f64) -> f64 {
    if p <= o {
        return o;
    }
    let u = u.clamp(0.0, 1.0);
    let f = (ml - o) / (p - o);
    if u < f {
        o + (u * (p - o) * (ml - o)).sqrt()
    } else {
        p - ((1.0 - u) * (p - o) * (p - ml)).sqrt()
    }
}

/// Monte Carlo riskRun over CDs using exact .NET `Random` PRNG, triangular spread, and Acumen P-values.
/// Returns `n_cds * (p_vals.len() + 1)` floats: for each CD, `[p0_day, p1_day, ..., meet_prob]`.
#[allow(clippy::too_many_arguments)]
pub fn rules_apply_risk_run_typed(
    rem_days: &[f64],
    req_days: &[f64],
    d0: f64,
    iterations: u32,
    seed: i32,
    spread_min: f64,
    spread_max: f64,
    p_vals: &[f64],
) -> Vec<f64> {
    let n = rem_days.len().min(req_days.len());
    let iters = iterations as usize;
    let np = p_vals.len();
    if n == 0 || iters == 0 {
        return Vec::new();
    }
    let o = spread_min / 100.0;
    let p_hi = spread_max / 100.0;
    let mut rnd = DotnetRandom::new(seed);
    let mut samples: Vec<Vec<f64>> = (0..n).map(|_| Vec::with_capacity(iters)).collect();
    for _ in 0..iters {
        for i in 0..n {
            let u = rnd.next_f64();
            let v = d0 + rem_days[i] * (1.0 + tri_inv(o, 0.0, p_hi, u));
            samples[i].push(v);
        }
    }
    let mut out = Vec::with_capacity(n * (np + 1));
    for (i, s) in samples.iter_mut().enumerate() {
        s.sort_by(f64::total_cmp);
        for &q in p_vals {
            out.push(acumen_p_value_sorted(s, q).round());
        }
        let req = req_days[i] + 1.0;
        let met = s.iter().filter(|&&x| x < req).count();
        out.push((met as f64) / (s.len() as f64));
    }
    out
}

/// LD total with optional confirmed cap.
/// Returns `[total, cap_applied (0/1), line_amt_0, ..., line_amt_{n-1}]`.
pub fn rules_apply_ld_total_typed(
    days: &[f64],
    rate: f64,
    has_cap: u8,
    cap_val: f64,
) -> Vec<f64> {
    let mut out = Vec::with_capacity(2 + days.len());
    out.push(0.0);
    out.push(0.0);
    let mut sum = 0.0_f64;
    for &d in days {
        let amt = d.max(0.0) * rate;
        sum += amt;
        out.push(amt);
    }
    if has_cap != 0 {
        out[0] = sum.min(cap_val);
        out[1] = if sum > cap_val { 1.0 } else { 0.0 };
    } else {
        out[0] = sum;
        out[1] = 0.0;
    }
    out
}

/// Evaluate numeric CD check rules:
/// - `kind == 0`: `cd-stated`: flags indices where `has_other[i] != 0 && |req - other| > limit`
/// - `kind == 1`: `cd-float`: flags open indices (`has_other[i] != 0`) where `req - other < limit`; returns `[idx, float]` pairs
/// - `kind == 2`: `cd-met`: returns `[idx, early]` pairs where `has_other[i] != 0 && other > dd - limit && other <= dd`
pub fn rules_apply_eval_cd_checks_typed(
    kind: u8,
    req_days: &[i32],
    other_days: &[i32],
    has_other: &[u8],
    limit: f64,
    data_date: i32,
) -> Vec<i32> {
    let n = req_days.len().min(other_days.len()).min(has_other.len());
    let mut out = Vec::new();
    match kind {
        0 => {
            for i in 0..n {
                if has_other[i] != 0 && ((req_days[i] - other_days[i]).abs() as f64) > limit {
                    out.push(i as i32);
                }
            }
        }
        1 => {
            for i in 0..n {
                if has_other[i] != 0 {
                    let fl = req_days[i] - other_days[i];
                    if (fl as f64) < limit {
                        out.push(i as i32);
                        out.push(fl);
                    }
                }
            }
        }
        2 => {
            let lo = (data_date as f64) - limit;
            for i in 0..n {
                if has_other[i] != 0 {
                    let act = other_days[i] as f64;
                    if act > lo && other_days[i] <= data_date {
                        out.push(i as i32);
                        out.push(req_days[i] - other_days[i]);
                    }
                }
            }
        }
        _ => {}
    }
    out
}
