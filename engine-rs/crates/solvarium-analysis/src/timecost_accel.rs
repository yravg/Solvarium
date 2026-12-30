//! Wave 14 #1: `analysis/timecost/accel.ts` — crash option pricing & step-size snapping.

/// Price acceleration cuts across activities in one flat pass.
/// Output: `n * 3 + 1` f64s:
///   for each activity i: `[cost_or_nan, discrete_0_or_1, measures_taken_count]`
///   final element: `total_cost_or_nan`.
pub fn timecost_accel_price_cuts_typed(
    act_cut: &[f64],
    opt_offsets: &[u32],
    opt_cap: &[f64],
    opt_mode_step: &[u8],
    opt_total: &[f64],
    opt_slope: &[f64],
) -> Vec<f64> {
    let n = act_cut.len();
    let mut out = vec![0.0; n * 3 + 1];
    let mut grand_total = 0.0_f64;
    let mut grand_valid = true;

    for i in 0..n {
        let d = act_cut[i];
        if d <= 0.0 || d.is_nan() {
            out[i * 3] = 0.0;
            out[i * 3 + 1] = 0.0;
            out[i * 3 + 2] = 0.0;
            continue;
        }
        let s = opt_offsets.get(i).copied().unwrap_or(0) as usize;
        let e = opt_offsets.get(i + 1).copied().unwrap_or(s as u32) as usize;
        let mut k = d;
        let mut cost = 0.0_f64;
        let mut discrete = false;
        let mut taken = 0usize;
        for j in s..e.min(opt_cap.len()) {
            if k <= 0.0 {
                break;
            }
            let cap = opt_cap[j];
            let take = k.min(cap);
            k -= take;
            if opt_mode_step[j] != 0 {
                cost += opt_total[j];
                discrete = true;
            } else {
                cost += opt_slope[j] * take;
            }
            taken += 1;
        }
        if k > 0.0 || taken == 0 {
            out[i * 3] = f64::NAN;
            grand_valid = false;
        } else {
            out[i * 3] = cost;
            if grand_valid {
                grand_total += cost;
            }
        }
        out[i * 3 + 1] = if discrete { 1.0 } else { 0.0 };
        out[i * 3 + 2] = taken as f64;
    }

    out[n * 3] = if grand_valid { grand_total } else { f64::NAN };
    out
}

/// Snap ticked acceleration cuts down to the nearest allowed step size.
/// `step_mode`: 0 = '1', 1 = '2', 2 = 'discrete'.
/// Output: `n` f64s: snapped cut (`<= 0` means untick/invalid).
pub fn timecost_accel_snap_picks_typed(
    caps: &[f64],
    pick_on: &[u8],
    pick_cut: &[f64],
    opt_offsets: &[u32],
    opt_cap: &[f64],
    step_mode: u8,
) -> Vec<f64> {
    let n = caps.len();
    let mut out = vec![0.0; n];
    for i in 0..n {
        let cut = pick_cut[i];
        if pick_on[i] == 0 || !cut.is_finite() || cut.fract() != 0.0 || cut <= 0.0 {
            out[i] = -1.0; // leave pick unchanged sentinel
            continue;
        }
        let cap = caps[i];
        let mut best = 0.0_f64;
        if step_mode == 2 {
            let s = opt_offsets.get(i).copied().unwrap_or(0) as usize;
            let e = opt_offsets.get(i + 1).copied().unwrap_or(s as u32) as usize;
            let mut t = 0.0_f64;
            let mut any_opt = false;
            for &cap_j in opt_cap.iter().take(e.min(opt_cap.len())).skip(s) {
                any_opt = true;
                t += cap_j;
                if t <= cap && t <= cut && t > best {
                    best = t;
                }
            }
            if !any_opt && cap > 0.0 && cap <= cut {
                best = cap;
            }
        } else {
            let w = if step_mode == 1 { 2.0 } else { 1.0 };
            let limit = cap.min(cut);
            if limit >= w {
                best = (limit / w).floor() * w;
            }
        }
        out[i] = best;
    }
    out
}
