//! Zero-JSON typed-buffer XLG DSV S-Curve & Progress Curves engine
//! (Wave 8: `app/src/analysis/xlg/dsvDash.ts`).

#[inline]
fn frac(t: f64, a: f64, b: f64) -> f64 {
    if t <= a {
        0.0
    } else if t >= b || b <= a {
        1.0
    } else {
        (t - a) / (b - a)
    }
}

/// Computes planned cumulative S-curve across `end_ats` weighted by `weights`.
pub fn dsv_planned_curve_typed(
    weights: &[f64],
    p_starts: &[f64],
    p_finishes: &[f64],
    end_ats: &[f64],
) -> Vec<f64> {
    let n = weights.len().min(p_starts.len()).min(p_finishes.len());
    let k = end_ats.len();
    let mut total_w = 0.0_f64;
    for &w in &weights[..n] {
        total_w += w;
    }
    let mut out = vec![0.0_f64; k];
    if total_w == 0.0 {
        return out;
    }
    for (ei, &at) in end_ats.iter().enumerate() {
        let mut num = 0.0_f64;
        for i in 0..n {
            num += weights[i] * (100.0 * frac(at, p_starts[i], p_finishes[i]));
        }
        out[ei] = num / total_w;
    }
    out
}

/// Computes forecast cumulative S-curve across `end_ats` (`NaN` before `data_date`).
pub fn dsv_forecast_curve_typed(
    weights: &[f64],
    prog14: &[f64],
    f_starts: &[f64],
    f_finishes: &[f64],
    end_ats: &[f64],
    data_date: f64,
) -> Vec<f64> {
    let n = weights
        .len()
        .min(prog14.len())
        .min(f_starts.len())
        .min(f_finishes.len());
    let k = end_ats.len();
    let mut total_w = 0.0_f64;
    for &w in &weights[..n] {
        total_w += w;
    }
    let mut out = vec![0.0_f64; k];
    for (ei, &at) in end_ats.iter().enumerate() {
        if at < data_date {
            out[ei] = f64::NAN;
            continue;
        }
        if total_w == 0.0 {
            out[ei] = 0.0;
            continue;
        }
        let mut num = 0.0_f64;
        for i in 0..n {
            let p = prog14[i];
            let fs = if f_starts[i].is_nan() {
                data_date
            } else {
                f_starts[i].max(data_date)
            };
            let ff = if f_finishes[i].is_nan() {
                data_date
            } else {
                f_finishes[i]
            };
            let rem_frac = if p >= 100.0 {
                0.0
            } else {
                frac(at, fs, ff)
            };
            num += weights[i] * (p + (100.0 - p) * rem_frac);
        }
        out[ei] = num / total_w;
    }
    out
}

/// Computes actual cumulative S-curve via sorted piecewise linear interpolation (`NaN` after `data_date`).
pub fn dsv_actual_curve_typed(
    pt_ats: &[f64],
    pt_pcts: &[f64],
    end_ats: &[f64],
    data_date: f64,
) -> Vec<f64> {
    let m = pt_ats.len().min(pt_pcts.len());
    let k = end_ats.len();
    if m == 0 {
        return vec![f64::NAN; k];
    }
    let mut pts: Vec<(f64, f64)> = Vec::with_capacity(m);
    for i in 0..m {
        pts.push((pt_ats[i], pt_pcts[i]));
    }
    pts.sort_by(|a, b| a.0.total_cmp(&b.0));

    let mut out = Vec::with_capacity(k);
    for &at in end_ats {
        if at > data_date {
            out.push(f64::NAN);
            continue;
        }
        // First index where pts[idx].0 >= at
        let idx = pts.partition_point(|p| p.0 < at);
        let k_idx = if idx < m { idx } else { m - 1 };
        let b = pts[k_idx];
        if k_idx == 0 || b.0 <= at {
            out.push(b.1);
        } else {
            let a = pts[k_idx - 1];
            out.push(a.1 + (b.1 - a.1) * frac(at, a.0, b.0));
        }
    }
    out
}

/// Computes spool completion per period and cumulative counts.
///
/// `statuses[i] == 1` indicates installed/recovered; `0` indicates forecast.
/// Output layout (`1 + 2 * K`): `[forecast, done[0..K], cum[0..K]]` (`done[i] == -1` when `end_ats[i] > data_date`).
pub fn dsv_spool_curve_typed(
    statuses: &[u8],
    dates: &[f64],
    end_ats: &[f64],
    data_date: f64,
) -> Vec<i32> {
    let n = statuses.len().min(dates.len());
    let k = end_ats.len();
    let mut done = vec![0i32; k];
    let mut forecast = 0i32;

    for i in 0..n {
        if statuses[i] == 0 {
            forecast += 1;
            continue;
        }
        if k == 0 {
            continue;
        }
        let d = dates[i];
        let mut idx = k - 1;
        for (j, &e) in end_ats.iter().enumerate() {
            if d <= e {
                idx = j;
                break;
            }
        }
        done[idx] += 1;
    }

    let mut out = Vec::with_capacity(1 + 2 * k);
    out.push(forecast);
    for j in 0..k {
        out.push(if end_ats[j] > data_date { -1 } else { done[j] });
    }
    let mut c = 0i32;
    for j in 0..k {
        if end_ats[j] > data_date {
            c += forecast;
        } else {
            c += done[j];
        }
        out.push(c);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dsv_curves_basic() {
        let weights = [10.0, 20.0];
        let p_starts = [0.0, 100.0];
        let p_finishes = [100.0, 200.0];
        let ends = [50.0, 150.0, 200.0];
        let planned = dsv_planned_curve_typed(&weights, &p_starts, &p_finishes, &ends);
        assert!((planned[0] - (10.0 * 50.0 / 30.0)).abs() < 1e-9);
        assert!((planned[1] - ((10.0 * 100.0 + 20.0 * 50.0) / 30.0)).abs() < 1e-9);
        assert!((planned[2] - 100.0).abs() < 1e-9);

        let actual = dsv_actual_curve_typed(&[0.0, 100.0, 200.0], &[0.0, 40.0, 100.0], &ends, 150.0);
        assert!((actual[0] - 20.0).abs() < 1e-9);
        assert!((actual[1] - 70.0).abs() < 1e-9);
        assert!(actual[2].is_nan());
    }
}
