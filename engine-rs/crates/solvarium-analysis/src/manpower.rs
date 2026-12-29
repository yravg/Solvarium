//! Project Controls manpower peak & combined histogram scanner (Wave 5).
//!
//! Zero-JSON typed-array entry point matching `app/src/analysis/reports/controlKpis.ts` (`manpowerPeak`).

/// Scan per-resource daily usage series and compute global peaks, look-ahead window peaks,
/// over-capacity flags, and combined daily manpower peaks in a single cache-friendly pass.
///
/// Inputs:
/// - `usage_flat`: concatenated daily usage values for `R` active resources
/// - `offsets`, `lens`: slice boundaries in `usage_flat` for each resource `r in 0..R`
/// - `caps`: resource capacity (`f64::NAN` if no cap)
/// - `from_day`: inclusive start of look-ahead window
/// - `days`: length of look-ahead window (`[from_day, from_day + days)`)
///
/// Output packed `Vec<f64>`:
/// - Header (4 floats): `[combined_peak, combined_peak_day_or_neg1, combined_win_peak, combined_win_day_or_neg1]`
/// - Per resource `r in 0..R` (5 floats): `[peak, peak_day_or_neg1, win_peak, win_day_or_neg1, over_flag]`
#[must_use]
pub fn manpower_peak_typed(
    usage_flat: &[f64],
    offsets: &[u32],
    lens: &[u32],
    caps: &[f64],
    from_day: i32,
    days: i32,
) -> Vec<f64> {
    let r_count = offsets.len().min(lens.len()).min(caps.len());
    if r_count == 0 {
        return Vec::new();
    }

    let mut max_len = 0usize;
    for &l in &lens[..r_count] {
        let lu = l as usize;
        if lu > max_len {
            max_len = lu;
        }
    }

    let win_start = from_day.max(0) as usize;
    let win_end = (from_day.saturating_add(days)).max(0) as usize;

    let mut combined = vec![0.0f64; max_len];
    let mut out = vec![0.0f64; 4 + r_count * 5];

    for r in 0..r_count {
        let off = offsets[r] as usize;
        let len = lens[r] as usize;
        let end = off.saturating_add(len).min(usage_flat.len());
        let slice = if off <= end {
            &usage_flat[off..end]
        } else {
            &[]
        };

        let mut peak = 0.0f64;
        let mut peak_day: f64 = -1.0;
        let mut win_peak = 0.0f64;
        let mut win_day: f64 = -1.0;

        let w_end_r = win_end.min(slice.len());
        for (d, &raw_v) in slice.iter().enumerate() {
            let v = if raw_v.is_finite() { raw_v } else { 0.0 };
            combined[d] += v;
            if v > peak {
                peak = v;
                peak_day = d as f64;
            }
            if d >= win_start && d < w_end_r && v > win_peak {
                win_peak = v;
                win_day = d as f64;
            }
        }

        let cap = caps[r];
        let over = if !cap.is_nan() && peak > cap {
            1.0
        } else {
            0.0
        };
        let base = 4 + r * 5;
        out[base] = peak;
        out[base + 1] = peak_day;
        out[base + 2] = win_peak;
        out[base + 3] = win_day;
        out[base + 4] = over;
    }

    let mut c_peak = 0.0f64;
    let mut c_day: f64 = -1.0;
    let mut cw_peak = 0.0f64;
    let mut cw_day: f64 = -1.0;
    let cw_end = win_end.min(max_len);

    for (d, &v) in combined.iter().enumerate() {
        if v > c_peak {
            c_peak = v;
            c_day = d as f64;
        }
        if d >= win_start && d < cw_end && v > cw_peak {
            cw_peak = v;
            cw_day = d as f64;
        }
    }

    out[0] = c_peak;
    out[1] = c_day;
    out[2] = cw_peak;
    out[3] = cw_day;
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn manpower_peak_computes_per_resource_and_combined() {
        // R0: [2, 5, 3, 1], cap 4 -> peak 5 @ 1 (over=1), win[2..4) peak 3 @ 2
        // R1: [1, 4, 6, 2], cap NaN -> peak 6 @ 2 (over=0), win[2..4) peak 6 @ 2
        // Combined: [3, 9, 9, 3] -> peak 9 @ 1 (earliest tie), win[2..4) peak 9 @ 2
        let flat = [2.0, 5.0, 3.0, 1.0, 1.0, 4.0, 6.0, 2.0];
        let out = manpower_peak_typed(&flat, &[0, 4], &[4, 4], &[4.0, f64::NAN], 2, 2);
        assert_eq!(&out[0..4], &[9.0, 1.0, 9.0, 2.0]);
        assert_eq!(&out[4..9], &[5.0, 1.0, 3.0, 2.0, 1.0]);
        assert_eq!(&out[9..14], &[6.0, 2.0, 6.0, 2.0, 0.0]);
    }
}
