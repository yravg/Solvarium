//! Time-Cost Playback Curves Engine (`app/src/analysis/timecost/playback.ts`).
//!
//! Zero-JSON typed-array port of `sCurve`, `hoursCurve`, and `countCurve`:
//! - `playback_scurve_typed`: cumulative planned cost / labour-hours curve over `[t0, t1]`
//! - `playback_count_curve_typed`: cumulative finished-activity count curve over `[t0, t1]` in O(N + T)

pub fn accrued_cost_curve(daily: &[f64]) -> Vec<f64> {
    let mut sum = 0.0;
    let mut correction = 0.0;
    daily
        .iter()
        .map(|amount| {
            let remaining = amount - correction;
            let next = sum + remaining;
            correction = (next - sum) - remaining;
            sum = next;
            sum
        })
        .collect()
}

#[cfg(test)]
#[test]
fn accrued_cost_curve_preserves_fractional_charges() {
    let amounts = [100_000.0, 0.000000000001, 0.000000000001, -100_000.0];
    let curve = accrued_cost_curve(&amounts);
    assert_eq!(curve.len(), amounts.len());
    assert_eq!(curve[0], 100_000.0);
    assert!(curve[3].abs() < 1e-11);
    let amounts = [1.0e6, 0.1, 0.1, 0.1, -1.0e6];
    assert!((accrued_cost_curve(&amounts)[4] - 0.3).abs() < 5e-11);
}

/// Compute cumulative planned cost (or labour-hours) at each integer day `t` in `t0..=t1`.
///
/// Output layout: `[any_flag (1.0 or 0.0), v(t0), v(t0 + 1), ..., v(t1)]`.
/// Matches `sCurve(project, res, per, t0, t1)` in `analysis/timecost/playback.ts`.
pub fn playback_scurve_typed(
    starts: &[f64],
    finishes: &[f64],
    costs: &[f64],
    data_date: i32,
    t0: i32,
    t1: i32,
) -> Vec<f64> {
    if t1 < t0 {
        return vec![0.0];
    }
    let span_days = (t1 - t0 + 1) as usize;
    let n = starts.len().min(finishes.len()).min(costs.len());

    // First pass: find min/max relevant daily index [t0 - 1 ..= t1 - 1]
    let min_t = t0 - 1;
    let max_t = t1 - 1;
    let daily_len = (max_t - min_t + 1) as usize;
    let mut daily = vec![0.0_f64; daily_len];
    let mut any = false;
    let dd = data_date as f64;

    for i in 0..n {
        let cost = costs[i];
        if cost == 0.0 || !cost.is_finite() {
            continue;
        }
        let s_raw = starts[i];
        let f_raw = finishes[i];
        if !s_raw.is_finite() || !f_raw.is_finite() {
            continue;
        }
        any = true;
        let s = if dd > s_raw { dd } else { s_raw };
        let f = if s + 1.0 > f_raw { s + 1.0 } else { f_raw };
        let rate = cost / (f - s);

        // JS loop: `for (let t = s; t < f; t++) daily.set(t, (daily.get(t) || 0) + rate);`
        // In Solvarium schedules, s and f are integers on the day grid.
        let s_int = s as i64;
        let f_int = f.ceil() as i64;
        let lo = s_int.max(min_t as i64);
        let hi = f_int.min((max_t as i64) + 1);
        if lo < hi {
            let mut idx = (lo - (min_t as i64)) as usize;
            let end_idx = (hi - (min_t as i64)) as usize;
            while idx < end_idx {
                daily[idx] += rate;
                idx += 1;
            }
        }
    }

    let mut out = Vec::with_capacity(1 + span_days);
    out.push(if any { 1.0 } else { 0.0 });
    let mut v = 0.0_f64;
    for &d in &daily {
        v += d;
        out.push(v);
    }
    out
}

/// Compute cumulative number of activities finished (`f <= t`) at each integer day `t` in `t0..=t1`.
///
/// Output layout: `[has_any (1.0 or 0.0), count(t0), count(t0 + 1), ..., count(t1)]`.
/// Matches `countCurve(project, res, t0, t1)` in `analysis/timecost/playback.ts` in O(N + T).
pub fn playback_count_curve_typed(finishes: &[f64], t0: i32, t1: i32) -> Vec<f64> {
    if t1 < t0 {
        return vec![0.0];
    }
    let span_days = (t1 - t0 + 1) as usize;
    let mut out = Vec::with_capacity(1 + span_days);
    if finishes.is_empty() {
        out.push(0.0);
        out.resize(1 + span_days, 0.0);
        return out;
    }

    let mut base_count: u64 = 0;
    let mut buckets = vec![0_u64; span_days];
    let t0_f = t0 as f64;
    let t1_f = t1 as f64;

    for &f in finishes {
        if !f.is_finite() {
            continue;
        }
        if f <= t0_f {
            base_count += 1;
        } else if f <= t1_f {
            let idx = (f.ceil() as i64 - t0 as i64) as usize;
            if idx < span_days {
                buckets[idx] += 1;
            }
        }
    }

    out.push(1.0);
    let mut acc = base_count;
    for &b in &buckets {
        acc += b;
        out.push(acc as f64);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scurve_and_count_curve_smoke() {
        let starts = [0.0, 2.0];
        let finishes = [4.0, 6.0];
        let costs = [400.0, 800.0];
        let sc = playback_scurve_typed(&starts, &finishes, &costs, 0, 0, 6);
        assert_eq!(sc[0], 1.0);
        // t=0: 0, t=1: 100, t=2: 200, t=3: 500, t=4: 800, t=5: 1000, t=6: 1200
        assert_eq!(&sc[1..], &[0.0, 100.0, 200.0, 500.0, 800.0, 1000.0, 1200.0]);

        let cc = playback_count_curve_typed(&finishes, 0, 6);
        assert_eq!(cc[0], 1.0);
        assert_eq!(&cc[1..], &[0.0, 0.0, 0.0, 0.0, 1.0, 1.0, 2.0]);
    }
}
