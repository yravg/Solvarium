#[inline]
fn round_int(x: f64) -> f64 {
    (x + 0.5).floor()
}

#[inline]
fn r1(x: f64) -> f64 {
    (x * 10.0 + 0.5).floor() / 10.0
}

#[inline]
fn r2(x: f64) -> f64 {
    (x * 100.0 + 0.5).floor() / 100.0
}

#[inline]
fn convert_to_cal_day(val: f64, basis_code: u8, u: f64) -> f64 {
    match basis_code {
        0 => val * u * 24.0,
        1 => val * 24.0,
        2 => val,
        _ => f64::NAN,
    }
}

#[allow(clippy::too_many_arguments)]
pub fn rate_to_duration_typed(
    km: f64,
    joint_m: f64,
    rate_val: f64,
    rate_basis_code: u8,
    u: f64,
    has_cross: u8,
    cross_val: f64,
    cross_basis_code: u8,
    p10: f64,
    p90: f64,
    has_held: u8,
    held_days: f64,
) -> Vec<f64> {
    let joints = round_int((km * 1000.0) / joint_m);
    let per_cal_raw = convert_to_cal_day(rate_val, rate_basis_code, u);
    let prod_h = joints / rate_val;
    let cal_h = prod_h / u;
    let days = r1(cal_h / 24.0);
    let cross_days = if has_cross != 0 {
        let c_cal = convert_to_cal_day(cross_val, cross_basis_code, u);
        r1(joints / c_cal)
    } else {
        f64::NAN
    };
    let agrees = if has_cross != 0 {
        if (days - cross_days).abs() <= days * 0.02 {
            1.0
        } else {
            0.0
        }
    } else {
        f64::NAN
    };
    let p10_days = if p10.is_finite() && p10 != 0.0 {
        r1(joints / p10)
    } else {
        f64::NAN
    };
    let p90_days = if p90.is_finite() && p90 != 0.0 {
        r1(joints / p90)
    } else {
        f64::NAN
    };
    let held_delta = if has_held != 0 {
        r1(days - held_days)
    } else {
        f64::NAN
    };
    vec![
        joints,
        round_int(prod_h),
        round_int(cal_h),
        days,
        r1(per_cal_raw),
        cross_days,
        agrees,
        p10_days,
        p90_days,
        held_delta,
    ]
}

pub fn rate_spider_feed_typed(joints: f64, day_rate: f64) -> Vec<f64> {
    let productivity = r2(day_rate / 24.0);
    let hours = r1(joints / productivity);
    let days = r1(hours / 24.0);
    vec![productivity, joints, hours, days]
}

pub fn rate_airl_feed_typed(joints: f64, day_rate: f64, factor: f64, first_n: f64) -> Vec<f64> {
    let d = joints / day_rate;
    let steady = joints / (first_n / factor + d - first_n);
    vec![r1(steady / factor), r1(steady), r1(d)]
}

pub fn rate_risk_feed_typed(
    joints: f64,
    p10: f64,
    p50: f64,
    p90: f64,
    weather_on: u8,
    u: f64,
    u_free: f64,
) -> Vec<f64> {
    let k = if weather_on != 0 {
        let u_eff = if u != 0.0 { u } else { 1.0 };
        let uf_eff = if u_free != 0.0 { u_free } else { 1.0 };
        u_eff / uf_eff
    } else {
        1.0
    };
    vec![
        r1((joints / p90) * k),
        r1((joints / p50) * k),
        r1((joints / p10) * k),
    ]
}

#[allow(clippy::too_many_arguments)]
pub fn rate_to_duration_batch_typed(
    kms: &[f64],
    joint_ms: &[f64],
    rate_vals: &[f64],
    rate_basis_codes: &[u8],
    us: &[f64],
    cross_vals: &[f64],
    cross_basis_codes: &[u8],
    p10s: &[f64],
    p90s: &[f64],
    held_days: &[f64],
) -> Vec<f64> {
    let n = kms.len();
    let mut out = Vec::with_capacity(n * 10);
    for i in 0..n {
        let joints = round_int((kms[i] * 1000.0) / joint_ms[i]);
        let per_cal_raw = convert_to_cal_day(rate_vals[i], rate_basis_codes[i], us[i]);
        let prod_h = joints / rate_vals[i];
        let cal_h = prod_h / us[i];
        let days = r1(cal_h / 24.0);
        let has_cross = cross_vals[i].is_finite();
        let cross_days = if has_cross {
            r1(joints / convert_to_cal_day(cross_vals[i], cross_basis_codes[i], us[i]))
        } else {
            f64::NAN
        };
        let agrees = if has_cross {
            if (days - cross_days).abs() <= days * 0.02 {
                1.0
            } else {
                0.0
            }
        } else {
            f64::NAN
        };
        let p10_days = if p10s[i].is_finite() && p10s[i] != 0.0 {
            r1(joints / p10s[i])
        } else {
            f64::NAN
        };
        let p90_days = if p90s[i].is_finite() && p90s[i] != 0.0 {
            r1(joints / p90s[i])
        } else {
            f64::NAN
        };
        let held_delta = if held_days[i].is_finite() {
            r1(days - held_days[i])
        } else {
            f64::NAN
        };
        out.extend_from_slice(&[
            joints,
            round_int(prod_h),
            round_int(cal_h),
            days,
            r1(per_cal_raw),
            cross_days,
            agrees,
            p10_days,
            p90_days,
            held_delta,
        ]);
    }
    out
}
