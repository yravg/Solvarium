//! Intelligent Scheduling unit conversion kernels (`app/src/analysis/gen/units.ts`).

/// Batch conversion of working hours to whole working days (`h > 0 ? max(1, ceil(h/hpd - 1e-9)) : 0`).
pub fn gen_units_to_days_batch_typed(hours: &[f64], hpd: f64) -> Vec<f64> {
    let inv = 1.0 / hpd;
    let mut out = Vec::with_capacity(hours.len());
    for &h in hours {
        if h > 0.0 {
            out.push((h * inv - 1e-9).ceil().max(1.0));
        } else {
            out.push(0.0);
        }
    }
    out
}

/// Batch conversion of lag hours to signed working days (`0` stays `0`, lead keeps sign).
pub fn gen_units_lag_to_days_batch_typed(hours: &[f64], hpd: f64) -> Vec<f64> {
    let inv = 1.0 / hpd;
    let mut out = Vec::with_capacity(hours.len());
    for &h in hours {
        if h == 0.0 {
            out.push(0.0);
        } else {
            let s = if h > 0.0 { 1.0 } else { -1.0 };
            out.push(s * (h.abs() * inv - 1e-9).ceil().max(1.0));
        }
    }
    out
}

/// Batch conversion of hours to rounded minutes (`round(h * 60 * 1e6) / 1e6`).
pub fn gen_units_to_minutes_batch_typed(hours: &[f64]) -> Vec<f64> {
    let mut out = Vec::with_capacity(hours.len());
    for &h in hours {
        out.push((h * 60.0 * 1e6).round() / 1e6);
    }
    out
}
