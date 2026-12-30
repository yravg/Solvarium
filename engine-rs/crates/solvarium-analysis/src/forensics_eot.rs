//! Wave 14 #9: `analysis/forensics/eot.ts` — contract calendar working-day arithmetic & EoT register totals.

/// Check if UTC epoch day `d` (0 = 1970-01-01 Thu) is a working day.
/// `week_mask`: bit `0..6` for Mon..Sun. `off_days` and `on_days` must be sorted ascending.
#[inline]
pub(crate) fn is_work_day(d: i32, week_mask: u8, off_days: &[i32], on_days: &[i32]) -> bool {
    if off_days.binary_search(&d).is_ok() {
        return false;
    }
    if on_days.binary_search(&d).is_ok() {
        return true;
    }
    let dow = (d + 3).rem_euclid(7) as u8; // 0=Mon..6=Sun
    (week_mask & (1 << dow)) != 0
}

/// Batch `addWd`: for each `(start_days[i], deltas[i])`, step `|deltas[i]|` working days.
pub fn forensics_eot_add_wd_batch_typed(
    start_days: &[i32],
    deltas: &[i32],
    week_mask: u8,
    off_days: &[i32],
    on_days: &[i32],
) -> Vec<i32> {
    let n = start_days.len().min(deltas.len());
    let mut off = off_days.to_vec();
    let mut on = on_days.to_vec();
    off.sort_unstable();
    on.sort_unstable();
    let eff_mask = if week_mask == 0 && on.is_empty() {
        0b0011111
    } else {
        week_mask
    };

    let mut out = vec![0_i32; n];
    for i in 0..n {
        let mut t = start_days[i];
        let delta = deltas[i];
        let mut k = delta.unsigned_abs();
        let step = if delta < 0 { -1_i32 } else { 1_i32 };
        while k > 0 {
            t += step;
            if is_work_day(t, eff_mask, &off, &on) {
                k -= 1;
            }
        }
        out[i] = t;
    }
    out
}

/// Batch `wdBetweenIso`: signed working days from `a_days[i]` to `b_days[i]`.
pub fn forensics_eot_wd_between_batch_typed(
    a_days: &[i32],
    b_days: &[i32],
    week_mask: u8,
    off_days: &[i32],
    on_days: &[i32],
) -> Vec<i32> {
    let n = a_days.len().min(b_days.len());
    let mut off = off_days.to_vec();
    let mut on = on_days.to_vec();
    off.sort_unstable();
    on.sort_unstable();
    let eff_mask = if week_mask == 0 && on.is_empty() {
        0b0011111
    } else {
        week_mask
    };

    let mut out = vec![0_i32; n];
    for i in 0..n {
        let a = a_days[i];
        let b = b_days[i];
        let s = if a <= b { 1_i32 } else { -1_i32 };
        let (mut t, e) = if s > 0 { (a, b) } else { (b, a) };
        let mut cnt = 0_i32;
        while t < e {
            t += 1;
            if is_work_day(t, eff_mask, &off, &on) {
                cnt += 1;
            }
        }
        out[i] = s * cnt;
    }
    out
}

/// Compute EoT register totals across all milestones and claims.
/// `status_code`: 0=default/in-time, 1=time-barred, 2=non-compliant.
/// `awarded`, `notice_days`, `limit_days`: NaN when null.
/// Output: `6 + n_milestones * 3` f64s:
///   `[0]` n_milestones, `[1]` n_claims, `[2]` total_claimed, `[3]` total_awarded, `[4]` total_pending, `[5]` total_excluded
///   for each milestone m: `[ms_awarded, ms_pending, ms_excluded]`.
pub fn forensics_eot_totals_typed(
    ms_offsets: &[u32],
    claimed: &[f64],
    awarded: &[f64],
    status_code: &[u8],
    notice_days: &[f64],
    limit_days: &[f64],
) -> Vec<f64> {
    let n_ms = ms_offsets.len().saturating_sub(1);
    let n_claims = claimed.len();
    let mut out = vec![0.0_f64; 6 + n_ms * 3];

    let mut tot_claimed = 0.0_f64;
    let mut tot_awarded = 0.0_f64;
    let mut tot_pending = 0_u32;
    let mut tot_excluded = 0_u32;

    for m in 0..n_ms {
        let s = ms_offsets[m] as usize;
        let e = (ms_offsets[m + 1] as usize).min(n_claims);
        let mut ms_aw = 0.0_f64;
        let mut ms_pend = 0_u32;
        let mut ms_excl = 0_u32;
        for (j, &cl) in claimed.iter().enumerate().take(e).skip(s) {
            if cl.is_finite() {
                tot_claimed += cl;
            }
            let st = status_code.get(j).copied().unwrap_or(0);
            let nd = notice_days.get(j).copied().unwrap_or(f64::NAN);
            let ld = limit_days.get(j).copied().unwrap_or(f64::NAN);
            let in_time = st == 0 && !(nd.is_finite() && ld.is_finite() && nd > ld);
            if !in_time {
                ms_excl += 1;
            } else {
                let aw = awarded.get(j).copied().unwrap_or(f64::NAN);
                if aw.is_nan() {
                    ms_pend += 1;
                } else if aw > 0.0 {
                    ms_aw += aw;
                }
            }
        }
        tot_awarded += ms_aw;
        tot_pending += ms_pend;
        tot_excluded += ms_excl;
        out[6 + m * 3] = ms_aw;
        out[6 + m * 3 + 1] = ms_pend as f64;
        out[6 + m * 3 + 2] = ms_excl as f64;
    }

    out[0] = n_ms as f64;
    out[1] = n_claims as f64;
    out[2] = tot_claimed;
    out[3] = tot_awarded;
    out[4] = tot_pending as f64;
    out[5] = tot_excluded as f64;
    out
}
