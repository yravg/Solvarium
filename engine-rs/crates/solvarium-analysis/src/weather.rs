//! Offshore weather windows: monthly workability and seeded waiting-time simulation.
//!
//! Ports `app/src/analysis/risk/weather.ts` (`monthlyWorkability`, `waitingTime`) with
//! exact Mulberry32 PRNG and Howard Hinnant UTC civil-calendar parity.

/// Exact Mulberry32 PRNG matching `app/src/engine/engine.js` `mulberry32((seed | 0) || 1)`.
struct Mulberry32 {
    a: u32,
}

impl Mulberry32 {
    #[inline]
    fn new(seed: i32) -> Self {
        let s = if seed == 0 { 1 } else { seed } as u32;
        Self { a: s }
    }

    #[inline]
    fn next_f64(&mut self) -> f64 {
        self.a = self.a.wrapping_add(0x6D2B_79F5);
        let a = self.a;
        let mut t = (a ^ (a >> 15)).wrapping_mul(1 | a);
        t = (t.wrapping_add((t ^ (t >> 7)).wrapping_mul(61 | t))) ^ t;
        f64::from(t ^ (t >> 14)) / 4_294_967_296.0
    }
}

/// Convert epoch milliseconds to UTC month `0..=11` (Howard Hinnant civil-from-days),
/// matching `new Date(t).getUTCMonth()` identically for all dates.
#[inline]
fn utc_month(ms: f64) -> usize {
    let days = (ms / 86_400_000.0).floor() as i64;
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64; // [0, 146096]
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365; // [0, 399]
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100); // [0, 365]
    let mp = (5 * doy + 2) / 153; // [0, 11]
    let m = if mp < 10 { mp + 3 } else { mp - 9 }; // [1, 12]
    (m - 1) as usize
}

#[inline]
fn is_workable(hs: f64, tp: f64, limit_hs: f64, tp_min: f64, tp_max: f64) -> bool {
    if hs > limit_hs {
        return false;
    }
    if tp.is_nan() {
        return true;
    }
    (tp_min.is_nan() || tp >= tp_min) && (tp_max.is_nan() || tp <= tp_max)
}

#[inline]
fn pct_sorted(sorted: &[f64], q: f64) -> f64 {
    if sorted.is_empty() {
        return f64::NAN;
    }
    let idx = ((q * (sorted.len() as f64)).ceil() as isize - 1)
        .clamp(0, (sorted.len() as isize) - 1) as usize;
    sorted[idx]
}

/// Share of time workable per calendar month (length 12; `f64::NAN` if no data in that month).
///
/// `tp` entries set to `f64::NAN` indicate missing `Tp` (matches `r.tp == null`).
/// `tp_min` / `tp_max` set to `f64::NAN` indicate unbounded.
#[must_use]
pub fn monthly_workability_typed(
    ts: &[f64],
    hs: &[f64],
    tp: &[f64],
    hs_limit: f64,
    alpha: f64,
    tp_min: f64,
    tp_max: f64,
) -> Vec<f64> {
    let n = ts.len().min(hs.len());
    let has_tp = tp.len() >= n;
    let limit_hs = alpha * hs_limit;
    let mut counts = [0_u64; 12];
    let mut workable = [0_u64; 12];

    for i in 0..n {
        let m = utc_month(ts[i]);
        counts[m] += 1;
        let tp_val = if has_tp { tp[i] } else { f64::NAN };
        if is_workable(hs[i], tp_val, limit_hs, tp_min, tp_max) {
            workable[m] += 1;
        }
    }

    let mut out = Vec::with_capacity(12);
    for m in 0..12 {
        if counts[m] > 0 {
            out.push((workable[m] as f64) / (counts[m] as f64));
        } else {
            out.push(f64::NAN);
        }
    }
    out
}

/// Seeded waiting-time simulation returning `[has_result, p50, p90, samples, no_window]`.
///
/// - `has_result == 0.0` means no starts in `month` (matches JS `null`).
/// - When `samples == 0.0`, `p50` and `p90` are `f64::NAN` (matches JS `null`).
#[must_use]
#[allow(clippy::too_many_arguments)]
pub fn waiting_time_typed(
    ts: &[f64],
    hs: &[f64],
    tp: &[f64],
    step_h: f64,
    hs_limit: f64,
    alpha: f64,
    tp_min: f64,
    tp_max: f64,
    hours: f64,
    month: i32,
    samples: usize,
    seed: i32,
) -> Vec<f64> {
    let n = ts.len().min(hs.len());
    if n == 0 || !(0..12).contains(&month) {
        return vec![0.0, f64::NAN, f64::NAN, 0.0, 0.0];
    }
    let has_tp = tp.len() >= n;
    let limit_hs = alpha * hs_limit;
    let need = (hours / step_h).ceil().max(1.0) as usize;
    let max_gap_ms = 1.5 * step_h * 3_600_000.0;

    let mut next_win = vec![-1_i32; n + 1];
    let mut run = 0_usize;
    for i in (0..n).rev() {
        let tp_val = if has_tp { tp[i] } else { f64::NAN };
        let ok = is_workable(hs[i], tp_val, limit_hs, tp_min, tp_max);
        if ok {
            if i + 1 >= n || ts[i + 1] - ts[i] <= max_gap_ms {
                run += 1;
            } else {
                run = 1;
            }
        } else {
            run = 0;
        }
        next_win[i] = if run >= need {
            i as i32
        } else {
            next_win[i + 1]
        };
    }

    let target_m = month as usize;
    let mut starts = Vec::new();
    for (i, &t) in ts[..n].iter().enumerate() {
        if utc_month(t) == target_m {
            starts.push(i);
        }
    }
    if starts.is_empty() {
        return vec![0.0, f64::NAN, f64::NAN, 0.0, 0.0];
    }

    let mut rng = Mulberry32::new(seed);
    let mut waits = Vec::with_capacity(samples);
    let mut no_window = 0_usize;
    let n_starts = starts.len() as f64;
    for _ in 0..samples {
        let pick = (rng.next_f64() * n_starts).floor() as usize;
        let i = starts[pick.min(starts.len() - 1)];
        let j = next_win[i];
        if j < 0 {
            no_window += 1;
        } else {
            waits.push((ts[j as usize] - ts[i]) / 3_600_000.0);
        }
    }
    waits.sort_by(f64::total_cmp);
    if waits.is_empty() {
        vec![1.0, f64::NAN, f64::NAN, 0.0, no_window as f64]
    } else {
        vec![
            1.0,
            pct_sorted(&waits, 0.5),
            pct_sorted(&waits, 0.9),
            waits.len() as f64,
            no_window as f64,
        ]
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_utc_month_boundaries() {
        // 2024-01-01T00:00:00Z = 1704067200000
        assert_eq!(utc_month(1_704_067_200_000.0), 0);
        // 2024-02-29T12:00:00Z = 1709208000000
        assert_eq!(utc_month(1_709_208_000_000.0), 1);
        // 2024-12-31T23:00:00Z = 1735686000000
        assert_eq!(utc_month(1_735_686_000_000.0), 11);
    }

    #[test]
    fn test_workability_and_waiting_time() {
        let base = 1_704_067_200_000.0; // Jan 1 2024
        let mut ts = Vec::new();
        let mut hs = Vec::new();
        let mut tp = Vec::new();
        for i in 0..240 {
            ts.push(base + (i as f64) * 3_600_000.0);
            hs.push(if i % 24 < 12 { 1.2 } else { 2.8 });
            tp.push(7.0);
        }
        let m = monthly_workability_typed(&ts, &hs, &tp, 2.0, 1.0, f64::NAN, f64::NAN);
        assert!((m[0] - 0.5).abs() < 1e-12);
        assert!(m[1].is_nan());
        let w = waiting_time_typed(
            &ts,
            &hs,
            &tp,
            1.0,
            2.0,
            1.0,
            f64::NAN,
            f64::NAN,
            6.0,
            0,
            200,
            7,
        );
        assert_eq!(w[0], 1.0);
        assert!(w[1] >= 0.0 && w[2] >= w[1]);
    }
}
