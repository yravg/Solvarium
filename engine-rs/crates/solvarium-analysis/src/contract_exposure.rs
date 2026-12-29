//! Contract Liquidated Damages (LD) Exposure Calculator (`app/src/analysis/contract/exposure.ts`).
//!
//! Zero-JSON typed-array port of `exposureFor` + `exposureSummary` + O(log E) contract working-day
//! gap calculation matching `wdBetweenIso` in `analysis/forensics/eot.ts`.

const WD_PER_WEEK: f64 = 5.0;

#[inline]
fn r2_js(x: f64) -> f64 {
    // JS Math.round(x * 100) / 100 == Math.floor(x * 100 + 0.5) / 100 for finite values
    (x * 100.0 + 0.5).floor() / 100.0
}

#[inline]
fn r1_js(x: f64) -> f64 {
    (x * 10.0 + 0.5).floor() / 10.0
}

/// Mon=0..Sun=6 day-of-week index for a Unix epoch day (1970-01-01 is Thursday = 3).
#[inline]
fn mon0_dow(epoch_day: i32) -> usize {
    (epoch_day + 3).rem_euclid(7) as usize
}

/// Count working days in `(lo, hi]` (exclusive `lo`, inclusive `hi`) in O(log E) time.
/// Matches `wdBetweenIso(a, b, cal)` where `off` overrides `on`, and `on` overrides `week[mon0_dow]`.
fn count_work_days_range(
    lo: i32,
    hi: i32,
    week_mask: &[u8; 7],
    off_days: &[i32],
    on_days: &[i32],
) -> i32 {
    if lo >= hi {
        return 0;
    }
    let total_days = (hi - lo) as i64;
    let full_weeks = total_days / 7;
    let mut work_per_week: i64 = 0;
    for &w in week_mask {
        if w != 0 {
            work_per_week += 1;
        }
    }
    let mut count = full_weeks * work_per_week;
    let start_rem = lo + 1 + (full_weeks * 7) as i32;
    for d in start_rem..=hi {
        if week_mask[mon0_dow(d)] != 0 {
            count += 1;
        }
    }

    // Apply `off_days` in (lo, hi]: if base week says working, subtract 1.
    // `off_days` is sorted & deduplicated.
    if !off_days.is_empty() {
        let idx = off_days.partition_point(|&d| d <= lo);
        for &d in &off_days[idx..] {
            if d > hi {
                break;
            }
            if week_mask[mon0_dow(d)] != 0 {
                count -= 1;
            }
        }
    }

    // Apply `on_days` in (lo, hi]: if NOT in `off_days` and base week says non-working, add 1.
    if !on_days.is_empty() {
        let idx = on_days.partition_point(|&d| d <= lo);
        for &d in &on_days[idx..] {
            if d > hi {
                break;
            }
            if week_mask[mon0_dow(d)] == 0 && off_days.binary_search(&d).is_err() {
                count += 1;
            }
        }
    }

    count as i32
}

#[inline]
fn wd_between_epoch(
    a: i32,
    b: i32,
    week_mask: &[u8; 7],
    off_days: &[i32],
    on_days: &[i32],
) -> i32 {
    if a <= b {
        count_work_days_range(a, b, week_mask, off_days, on_days)
    } else {
        -count_work_days_range(b, a, week_mask, off_days, on_days)
    }
}

/// Evaluate contract LD exposure and summary KPIs for a batch of milestones.
///
/// Inputs (all length `n` unless noted):
/// - `status_code`: `0` = referenced/active, `1` = draft, `2` = empty
/// - `mode_code`: `0` = no forecast / no due, `1` = numeric working-day (`due_wd` / `fc_wd`), `2` = ISO epoch days
/// - `due_val`, `fc_val`: numeric day or Unix epoch day
/// - `rate`: `f64` (`NaN` if null)
/// - `is_week`: `1` if `unit === 'week'`, `0` otherwise
/// - `cap`: `f64` (`NaN` if null / uncapped)
/// - `grace`: `f64` (`start` grace working days, `<= 0` means 0)
/// - `week_mask`: 7-byte Mon..Sun working mask (`1` = working, `0` = non-working)
/// - `off_days`: sorted deduplicated Unix epoch days of holidays (`cal.off`)
/// - `on_days`: sorted deduplicated Unix epoch days of working exceptions (`cal.on`)
///
/// Output layout:
/// - Header (7 `f64` values): `[total, cap_total, pct_cap_used_or_nan, late_count, capped_count, draft_count, active_row_count]`
/// - Per-milestone (5 `f64` values for each `i` in `0..n`, zero/NaN for draft/empty):
///   `[days_late_or_nan, rate_per_wd_or_nan, exposure_or_nan, pct_cap_or_nan, row_status_code]`
///   where `row_status_code`: `0` = 'no forecast', `1` = 'on time', `2` = 'late', `3` = 'capped', `-1` = skipped (draft/empty).
#[allow(clippy::too_many_arguments)]
pub fn contract_exposure_typed(
    status_code: &[u8],
    mode_code: &[u8],
    due_val: &[f64],
    fc_val: &[f64],
    rate: &[f64],
    is_week: &[u8],
    cap: &[f64],
    grace: &[f64],
    week_mask: &[u8],
    off_days: &[i32],
    on_days: &[i32],
) -> Vec<f64> {
    let n = status_code
        .len()
        .min(mode_code.len())
        .min(due_val.len())
        .min(fc_val.len())
        .min(rate.len())
        .min(is_week.len())
        .min(cap.len())
        .min(grace.len());

    let mut wm = [1_u8, 1, 1, 1, 1, 0, 0];
    if week_mask.len() >= 7 {
        let any_week = week_mask[..7].iter().any(|&w| w != 0);
        if any_week || !on_days.is_empty() {
            wm.copy_from_slice(&week_mask[..7]);
        }
    }

    let mut out = vec![0.0_f64; 7 + n * 5];
    let mut total_exposure = 0.0_f64;
    let mut cap_total = 0.0_f64;
    let mut capped_exposure_sum = 0.0_f64;
    let mut late_count: u32 = 0;
    let mut capped_count: u32 = 0;
    let mut draft_count: u32 = 0;
    let mut active_rows: u32 = 0;

    for i in 0..n {
        let off = 7 + i * 5;
        let sc = status_code[i];
        if sc == 1 {
            draft_count += 1;
            out[off] = f64::NAN;
            out[off + 1] = f64::NAN;
            out[off + 2] = f64::NAN;
            out[off + 3] = f64::NAN;
            out[off + 4] = -1.0;
            continue;
        }
        if sc == 2 {
            out[off] = f64::NAN;
            out[off + 1] = f64::NAN;
            out[off + 2] = f64::NAN;
            out[off + 3] = f64::NAN;
            out[off + 4] = -1.0;
            continue;
        }

        active_rows += 1;
        let rate_v = rate[i];
        let rate_per_wd = if rate_v.is_nan() {
            f64::NAN
        } else if is_week[i] != 0 {
            rate_v / WD_PER_WEEK
        } else {
            rate_v
        };

        let mode = mode_code[i];
        let days_late = if mode == 0 {
            f64::NAN
        } else {
            let gap = if mode == 1 {
                fc_val[i] - due_val[i]
            } else {
                wd_between_epoch(due_val[i] as i32, fc_val[i] as i32, &wm, off_days, on_days) as f64
            };
            let g = if grace[i] > 0.0 { grace[i] } else { 0.0 };
            let l = gap - g;
            if l > 0.0 { l } else { 0.0 }
        };

        let cap_v = cap[i];
        let has_cap = !cap_v.is_nan();
        let raw = if days_late.is_nan() || rate_per_wd.is_nan() {
            f64::NAN
        } else {
            days_late * rate_per_wd
        };
        let exposure = if raw.is_nan() {
            f64::NAN
        } else if has_cap {
            r2_js(raw.min(cap_v))
        } else {
            r2_js(raw)
        };

        let pct_cap = if !exposure.is_nan() && has_cap && cap_v > 0.0 {
            r2_js(exposure / cap_v * 100.0)
        } else {
            f64::NAN
        };

        let row_status = if days_late.is_nan() {
            0.0 // 'no forecast'
        } else if days_late == 0.0 {
            1.0 // 'on time'
        } else if has_cap && raw >= cap_v {
            3.0 // 'capped'
        } else {
            2.0 // 'late'
        };

        if !exposure.is_nan() {
            total_exposure += exposure;
        }
        if has_cap {
            cap_total += cap_v;
            if !exposure.is_nan() {
                capped_exposure_sum += exposure;
            }
        }
        if !days_late.is_nan() && days_late > 0.0 {
            late_count += 1;
        }
        if row_status == 3.0 {
            capped_count += 1;
        }

        out[off] = days_late;
        out[off + 1] = rate_per_wd;
        out[off + 2] = exposure;
        out[off + 3] = pct_cap;
        out[off + 4] = row_status;
    }

    out[0] = r2_js(total_exposure);
    out[1] = cap_total;
    out[2] = if cap_total > 0.0 {
        r1_js(capped_exposure_sum / cap_total * 100.0)
    } else {
        f64::NAN
    };
    out[3] = late_count as f64;
    out[4] = capped_count as f64;
    out[5] = draft_count as f64;
    out[6] = active_rows as f64;
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn contract_exposure_smoke() {
        // 2026-01-05 (Mon) = epoch day 20458, 2026-01-12 (Mon) = epoch day 20465 => 5 working days
        let res = contract_exposure_typed(
            &[0, 0, 1],
            &[2, 1, 0],
            &[20458.0, 100.0, 0.0],
            &[20465.0, 120.0, 0.0],
            &[10_000.0, 50_000.0, 1_000.0],
            &[0, 1, 0],
            &[40_000.0, f64::NAN, f64::NAN],
            &[0.0, 5.0, 0.0],
            &[1, 1, 1, 1, 1, 0, 0],
            &[],
            &[],
        );
        // Row 0: 5 wd * 10k = 50k capped at 40k (status=3, pctCap=100)
        // Row 1: (120-100-5)=15 wd * (50k/5=10k) = 150k uncapped (status=2)
        // Row 2: draft
        assert_eq!(res[0], 190_000.0);
        assert_eq!(res[1], 40_000.0);
        assert_eq!(res[2], 100.0);
        assert_eq!(res[3], 2.0);
        assert_eq!(res[4], 1.0);
        assert_eq!(res[5], 1.0);
        assert_eq!(res[6], 2.0);
        assert_eq!(res[7], 5.0);
        assert_eq!(res[7 + 2], 40_000.0);
        assert_eq!(res[7 + 4], 3.0);
    }
}
