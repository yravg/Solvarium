//! Gantt Timescale kernels (`app/src/analysis/gantt/timescale.ts`).
//! Zero-JSON typed-array entry points for non-work shading bands, project months, and day alignment.

#[inline]
fn days_to_ymd(z: i64) -> (i32, i32, i32) {
    // Howard Hinnant civil_from_days (1970-01-01 = 0)
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u32;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    (y as i32, m as i32, d as i32)
}

#[inline]
fn ymd_to_days(y: i32, m: i32, d: i32) -> i64 {
    let y = if m <= 2 { y - 1 } else { y } as i64;
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = (y - era * 400) as u32;
    let mp = if m > 2 {
        (m - 3) as u32
    } else {
        (m + 9) as u32
    };
    let doy = (153 * mp + 2) / 5 + (d as u32) - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + (doe as i64) - 719_468
}

/// Maximal runs of non-working days in `[0, win)` at `ppd` pixels/day.
/// Returns flattened `[start_day, x_px, w_px]` triples (x and w rounded to 1 decimal place).
pub fn gantt_non_work_bands_typed(
    is_work: &[u8],
    week: &[u8],
    horizon: u32,
    day0: u32,
    win: u32,
    ppd: f64,
) -> Vec<f64> {
    if ppd < 3.0 || week.len() < 7 {
        return Vec::new();
    }
    let mut out = Vec::new();
    let mut start: i64 = -1;
    let hor = horizon as i64;
    let d0 = day0 as i64;
    let w = win as i64;
    for t in 0..=w {
        let is_off = if t < w {
            if t <= hor && (t as usize) < is_work.len() {
                is_work[t as usize] == 0
            } else {
                week[((d0 + t).rem_euclid(7)) as usize] == 0
            }
        } else {
            false
        };
        if is_off && start < 0 {
            start = t;
        }
        if !is_off && start >= 0 {
            let x = ((start as f64) * ppd * 10.0).round() / 10.0;
            let width = (((t - start) as f64) * ppd * 10.0).round() / 10.0;
            out.push(start as f64);
            out.push(x);
            out.push(width);
            start = -1;
        }
    }
    out
}

/// Batch `projectMonth(day0_utc_day, t)`: calendar months elapsed since start's month, +1.
pub fn gantt_project_months_typed(day0_utc_day: i32, ts: &[i32]) -> Vec<i32> {
    let (y0, m0, _) = days_to_ymd(day0_utc_day as i64);
    let mut out = Vec::with_capacity(ts.len());
    for &t in ts {
        let (y1, m1, _) = days_to_ymd((day0_utc_day as i64) + (t as i64));
        out.push((y1 - y0) * 12 + (m1 - m0) + 1);
    }
    out
}

/// Batch `alignDay(day0_utc_day, t, mode, hi)`:
/// `mode`: `0 = none/day`, `1 = week`, `2 = month`.
pub fn gantt_align_days_typed(day0_utc_day: i32, ts: &[i32], mode: u8, hi: u8) -> Vec<i32> {
    let mut out = Vec::with_capacity(ts.len());
    for &t in ts {
        if mode == 0 {
            out.push(t);
        } else if mode == 1 {
            // 1970-01-01 was Thursday (dow=4 in Sun=0..Sat=6). (dow + 6) % 7 = Mon=0..Sun=6.
            let abs_d = (day0_utc_day as i64) + (t as i64);
            let dow = (abs_d + 4).rem_euclid(7);
            let back = (dow + 6) % 7;
            let aligned = if hi != 0 {
                (t as i64) + (6 - back) + 1
            } else {
                (t as i64) - back
            };
            out.push(aligned as i32);
        } else {
            let abs_d = (day0_utc_day as i64) + (t as i64);
            let (y, m, _) = days_to_ymd(abs_d);
            let target_d = if hi != 0 {
                if m == 12 {
                    ymd_to_days(y + 1, 1, 1)
                } else {
                    ymd_to_days(y, m + 1, 1)
                }
            } else {
                ymd_to_days(y, m, 1)
            };
            out.push((target_d - (day0_utc_day as i64)) as i32);
        }
    }
    out
}
