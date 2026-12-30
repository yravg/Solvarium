//! Forensics As-Planned vs As-Built batch kernel (Wave 16: `analysis/forensics/asBuilt.ts`).
//!
//! Zero-JSON typed-array kernel computing working-day durations, variances, and slipped activity ordering.

#[inline]
fn wd_between_cal(cal_off: &[u32], idx_before: &[i32], cal_idx: usize, s: i32, f: i32) -> i32 {
    let cs = cal_off[cal_idx] as usize;
    let ce = cal_off[cal_idx + 1] as usize;
    let len = ce - cs;
    if len == 0 {
        return f - s;
    }
    let clamp = |d: i32| -> i32 {
        if d <= 0 {
            0
        } else if (d as usize) < len {
            idx_before[cs + (d as usize)]
        } else {
            idx_before[ce - 1]
        }
    };
    clamp(f) - clamp(s)
}

/// Batch compute planned/built working-day durations and slipped activity ranking.
///
/// - `base_s`, `base_f`, `base_dur_fb`: baseline CPM start/finish (`NaN` if absent) and fallback duration
/// - `cur_s`, `cur_f`, `cur_dur_fb`: current CPM start/finish (`NaN` if absent) and fallback duration
/// - `base_cal`, `cur_cal`: calendar index into CSR `cal_off` / `cal_idx_before`
/// - `finish_var_wd`: signed finish variance (working days) per row (pre-sorted by activity ID for tie-breaking)
///
/// Returns `n * 2 + 1 + n_slipped` `f64`s:
/// - First `n * 2`: `[planned_dur, built_dur]` per activity
/// - Next 1 value: `n_slipped`
/// - Trailing `n_slipped` values: indices of rows with `finish_var_wd > 0`, sorted by `finish_var_wd` desc then index asc.
#[allow(clippy::too_many_arguments)]
pub fn forensics_asbuilt_batch_typed(
    base_s: &[f64],
    base_f: &[f64],
    base_dur_fb: &[f64],
    cur_s: &[f64],
    cur_f: &[f64],
    cur_dur_fb: &[f64],
    base_cal: &[u32],
    cur_cal: &[u32],
    cal_off: &[u32],
    cal_idx_before: &[i32],
    finish_var_wd: &[f64],
) -> Vec<f64> {
    let n = base_s.len();
    let n_cals = cal_off.len().saturating_sub(1);
    let mut out = Vec::with_capacity(n * 2 + 1 + n);
    let mut slipped: Vec<usize> = Vec::new();

    for i in 0..n {
        let p_dur =
            if base_s[i].is_finite() && base_f[i].is_finite() && (base_cal[i] as usize) < n_cals {
                wd_between_cal(
                    cal_off,
                    cal_idx_before,
                    base_cal[i] as usize,
                    base_s[i] as i32,
                    base_f[i] as i32,
                ) as f64
            } else {
                base_dur_fb[i].max(0.0)
            };
        let b_dur =
            if cur_s[i].is_finite() && cur_f[i].is_finite() && (cur_cal[i] as usize) < n_cals {
                wd_between_cal(
                    cal_off,
                    cal_idx_before,
                    cur_cal[i] as usize,
                    cur_s[i] as i32,
                    cur_f[i] as i32,
                ) as f64
            } else {
                cur_dur_fb[i].max(0.0)
            };
        out.push(p_dur);
        out.push(b_dur);
        if finish_var_wd[i] > 0.0 {
            slipped.push(i);
        }
    }

    slipped.sort_by(|&a, &b| {
        finish_var_wd[b]
            .total_cmp(&finish_var_wd[a])
            .then_with(|| a.cmp(&b))
    });

    out.push(slipped.len() as f64);
    for idx in slipped {
        out.push(idx as f64);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_durs_and_slipped_order() {
        let idx_before: Vec<i32> = (0..30).collect();
        let out = forensics_asbuilt_batch_typed(
            &[0.0, 5.0],
            &[5.0, 12.0],
            &[5.0, 7.0],
            &[0.0, 6.0],
            &[8.0, 15.0],
            &[8.0, 9.0],
            &[0, 0],
            &[0, 0],
            &[0, 30],
            &idx_before,
            &[3.0, 5.0],
        );
        assert_eq!(out, vec![5.0, 8.0, 7.0, 9.0, 2.0, 1.0, 0.0]);
    }
}
