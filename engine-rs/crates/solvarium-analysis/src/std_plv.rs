//! XLG Standard PLV Profile kernels (`app/src/analysis/xlg/stdPlv.ts`).
//! Zero-JSON typed-array entry points with exact half-up integer rounding matching JS.

#[inline]
fn rdiv(a: f64, b: f64) -> f64 {
    ((2.0 * a + b) / (2.0 * b)).floor()
}

#[inline]
fn m10(dm: f64) -> f64 {
    rdiv(dm, 10.0)
}

#[inline]
fn js_round(x: f64) -> f64 {
    (x + 0.5).floor()
}

/// PLV production shifts & day totals.
/// Returns `n_shifts * 5 + 10` floats:
/// Per shift (5): `[metres, kpFrom, kpTo, prodH, jph]`
/// Day summary (10): `[joints, metres, kpFrom_or_nan, kpTo_or_nan, prodH, jph, fjc, ndt, accepted, repairs]`.
#[allow(clippy::too_many_arguments)]
pub fn std_plv_production_typed(
    laid_before: f64,
    joint_dm: f64,
    shift_joints: &[f64],
    shift_mins: &[f64],
    shift_fjc: &[f64],
    shift_ndt: &[f64],
    shift_acc: &[f64],
    shift_rep: &[f64],
) -> Vec<f64> {
    let n = shift_joints
        .len()
        .min(shift_mins.len())
        .min(shift_fjc.len())
        .min(shift_ndt.len())
        .min(shift_acc.len())
        .min(shift_rep.len());
    let mut out = Vec::with_capacity(n * 5 + 10);
    let mut laid = laid_before;
    let mut sum_j = 0.0_f64;
    let mut sum_min_rounded = 0.0_f64;
    let mut sum_fjc = 0.0_f64;
    let mut sum_ndt = 0.0_f64;
    let mut sum_acc = 0.0_f64;
    let mut sum_rep = 0.0_f64;
    let mut first_kp = f64::NAN;
    let mut last_kp = f64::NAN;

    for i in 0..n {
        let j = shift_joints[i];
        let min = shift_mins[i];
        let from_m = m10(laid * joint_dm);
        laid += j;
        let to_m = m10(laid * joint_dm);
        let kp_from = from_m / 1000.0;
        let kp_to = to_m / 1000.0;
        if i == 0 {
            first_kp = kp_from;
        }
        last_kp = kp_to;
        let metres = j * joint_dm / 10.0;
        let prod_h = js_round(min / 6.0) / 10.0;
        let jph = if min != 0.0 {
            rdiv(j * 600.0, min) / 10.0
        } else {
            0.0
        };
        out.push(metres);
        out.push(kp_from);
        out.push(kp_to);
        out.push(prod_h);
        out.push(jph);

        sum_j += j;
        sum_min_rounded += js_round(prod_h * 60.0);
        sum_fjc += shift_fjc[i];
        sum_ndt += shift_ndt[i];
        sum_acc += shift_acc[i];
        sum_rep += shift_rep[i];
    }

    let day_prod_h = js_round(sum_min_rounded / 6.0) / 10.0;
    let day_jph = if sum_min_rounded != 0.0 {
        rdiv(sum_j * 600.0, sum_min_rounded) / 10.0
    } else {
        0.0
    };
    out.push(sum_j);
    out.push(sum_j * joint_dm / 10.0);
    out.push(first_kp);
    out.push(last_kp);
    out.push(day_prod_h);
    out.push(day_jph);
    out.push(sum_fjc);
    out.push(sum_ndt);
    out.push(sum_acc);
    out.push(sum_rep);
    out
}

/// PLV line quantities & totals.
/// Returns `n * 6 + 8` floats:
/// Per line (6): `[km, laidKm, balance, rate_or_nan, layDays, perDay_or_nan]`
/// Total (8): `[joints, km, laid, laidKm, balance, repairs, rate, laidPct]`.
pub fn std_plv_line_quantity_typed(
    joint_dm: f64,
    joints: &[f64],
    laid_j: &[f64],
    repairs: &[f64],
    lay_min: &[f64],
) -> Vec<f64> {
    let n = joints
        .len()
        .min(laid_j.len())
        .min(repairs.len())
        .min(lay_min.len());
    let mut out = Vec::with_capacity(n * 6 + 8);
    let mut tot_j = 0.0_f64;
    let mut tot_l = 0.0_f64;
    let mut tot_b = 0.0_f64;
    let mut tot_r = 0.0_f64;

    for i in 0..n {
        let j = joints[i];
        let l = laid_j[i];
        let r = repairs[i];
        let lm = lay_min[i];
        let km = m10(j * joint_dm) / 1000.0;
        let laid_km = m10(l * joint_dm) / 1000.0;
        let bal = j - l;
        let rate = if l != 0.0 {
            rdiv(r * 1000.0, l) / 10.0
        } else {
            f64::NAN
        };
        let lay_days = js_round(lm / 144.0) / 10.0;
        let per_day = if lm != 0.0 {
            rdiv(l * 1440.0, lm)
        } else {
            f64::NAN
        };
        out.push(km);
        out.push(laid_km);
        out.push(bal);
        out.push(rate);
        out.push(lay_days);
        out.push(per_day);

        tot_j += j;
        tot_l += l;
        tot_b += bal;
        tot_r += r;
    }

    let tot_km = m10(tot_j * joint_dm) / 1000.0;
    let tot_laid_km = m10(tot_l * joint_dm) / 1000.0;
    let tot_rate = if tot_l != 0.0 {
        rdiv(tot_r * 1000.0, tot_l) / 10.0
    } else {
        0.0
    };
    let laid_pct = if tot_j != 0.0 {
        rdiv(tot_l * 100.0, tot_j)
    } else {
        0.0
    };
    out.push(tot_j);
    out.push(tot_km);
    out.push(tot_l);
    out.push(tot_laid_km);
    out.push(tot_b);
    out.push(tot_r);
    out.push(tot_rate);
    out.push(laid_pct);
    out
}

/// Balance days & forecast day number from cutoff minute.
/// Returns `[days_or_nan, forecast_day_or_nan]`.
pub fn std_plv_balance_days_typed(balance: f64, avg7: f64, cutoff_min: f64) -> Vec<f64> {
    if !avg7.is_finite() || avg7 <= 0.0 {
        return vec![f64::NAN, f64::NAN];
    }
    let t = cutoff_min + js_round((balance / avg7) * 1440.0);
    let days = js_round((balance / avg7) * 10.0) / 10.0;
    let fc_day = (t / 1440.0).floor();
    vec![days, fc_day]
}

/// Special ops A&R hours computation.
/// Returns `n` floats: hours rounded to 0.1 for A&R ops with finite abandon/recover, else `NaN`.
pub fn std_plv_special_ops_typed(
    is_ar: &[u8],
    abandon_min: &[f64],
    recover_min: &[f64],
) -> Vec<f64> {
    let n = is_ar.len().min(abandon_min.len()).min(recover_min.len());
    let mut out = Vec::with_capacity(n);
    for i in 0..n {
        if is_ar[i] != 0 && abandon_min[i].is_finite() && recover_min[i].is_finite() {
            out.push(js_round((recover_min[i] - abandon_min[i]) / 6.0) / 10.0);
        } else {
            out.push(f64::NAN);
        }
    }
    out
}
