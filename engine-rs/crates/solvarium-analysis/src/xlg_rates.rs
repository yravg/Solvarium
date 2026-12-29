//! XLG vessel rate curve statistics and multi-line learning ramp
//! (`app/src/analysis/xlg/rateProfile.ts` — `curveStats` and `learning`).

#[inline]
fn r1(x: f64) -> f64 {
    (x * 10.0 + 0.5).floor() / 10.0
}

#[inline]
fn r2(x: f64) -> f64 {
    (x * 100.0 + 0.5).floor() / 100.0
}

#[inline]
fn quantile_sorted(sorted: &[f64], p: f64) -> f64 {
    let n = sorted.len();
    let h = (n as f64 + 0.25) * p + 0.375;
    let lo = h.floor() as isize;
    if lo < 1 {
        sorted[0]
    } else if lo >= n as isize {
        sorted[n - 1]
    } else {
        let idx = (lo - 1) as usize;
        sorted[idx] + (h - lo as f64) * (sorted[idx + 1] - sorted[idx])
    }
}

/// Computes `{ n, p10, p50, p90, mean, cv }` matching `curveStats()` in `xlg/rateProfile.ts`.
///
/// Returns `[n, p10, p50, p90, mean, has_cv, cv]`, or `[-1.0]` if any value is non-finite.
pub fn xlg_curve_stats_typed(values: &[f64]) -> Vec<f64> {
    let n = values.len();
    if n == 0 {
        return vec![0.0; 7];
    }
    let mut s = Vec::with_capacity(n);
    let mut sum = 0.0f64;
    for &v in values {
        if !v.is_finite() {
            return vec![-1.0];
        }
        s.push(v);
        sum += v;
    }
    s.sort_unstable_by(f64::total_cmp);
    let nf = n as f64;
    let mean = sum / nf;
    let mut ss = 0.0f64;
    for &v in &s {
        let d = v - mean;
        ss += d * d;
    }
    let (has_cv, cv_val) = if mean != 0.0 {
        (1.0, r2((ss / nf).sqrt() / mean))
    } else {
        (0.0, 0.0)
    };
    vec![
        nf,
        r1(quantile_sorted(&s, 0.1)),
        r1(quantile_sorted(&s, 0.5)),
        r1(quantile_sorted(&s, 0.9)),
        r1(mean),
        has_cv,
        cv_val,
    ]
}

/// Computes multi-line ramp-up learning factor matching `learning()` in `xlg/rateProfile.ts`.
///
/// `line_id[i]` is a dense 0-based line index in `0..num_lines` for each series entry `qty[i]`.
/// Entries with `qty[i] <= 0` are ignored.
/// Returns `[has_stats, first, steady, factor, steady_to, (has_day_0, day_0, ...)]`.
pub fn xlg_learning_curve_typed(
    qty: &[i32],
    line_id: &[i32],
    num_lines: usize,
    first_n: usize,
    steady_to: usize,
) -> Vec<f64> {
    let n = qty.len().min(line_id.len());
    let mut lines: Vec<Vec<i32>> = vec![Vec::new(); num_lines];
    for i in 0..n {
        let q = qty[i];
        if q <= 0 {
            continue;
        }
        let lid = line_id[i];
        if lid >= 0 && (lid as usize) < num_lines {
            lines[lid as usize].push(q);
        }
    }

    let mut by_day: Vec<Option<f64>> = Vec::with_capacity(steady_to);
    for day in 0..steady_to {
        let mut sum = 0.0f64;
        let mut cnt = 0usize;
        for l in &lines {
            if l.len() > day {
                sum += l[day] as f64;
                cnt += 1;
            }
        }
        by_day.push(if cnt > 0 {
            Some(sum / cnt as f64)
        } else {
            None
        });
    }

    let mut first_sum = 0.0f64;
    let mut first_cnt = 0usize;
    for l in &lines {
        for &v in l.iter().take(first_n) {
            first_sum += v as f64;
            first_cnt += 1;
        }
    }

    let mut plat_sum = 0.0f64;
    let mut plat_cnt = 0usize;
    for v in by_day.iter().skip(first_n).flatten() {
        plat_sum += *v;
        plat_cnt += 1;
    }

    let mut out = Vec::with_capacity(5 + steady_to * 2);
    if first_cnt == 0 || plat_cnt == 0 {
        out.extend_from_slice(&[0.0, 0.0, 0.0, 0.0, steady_to as f64]);
    } else {
        let f = first_sum / first_cnt as f64;
        let s = plat_sum / plat_cnt as f64;
        out.extend_from_slice(&[1.0, r1(f), r1(s), r1(s / f), steady_to as f64]);
    }
    for d in &by_day {
        match d {
            Some(v) => {
                out.push(1.0);
                out.push(r1(*v));
            }
            None => {
                out.push(0.0);
                out.push(0.0);
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn curve_stats_matches_hyndman_fan_quantiles() {
        let out = xlg_curve_stats_typed(&[10.0, 20.0, 30.0, 40.0, 50.0]);
        assert_eq!(out[0], 5.0);
        assert_eq!(out[2], 30.0);
        assert_eq!(out[4], 30.0);
        assert_eq!(out[5], 1.0);
    }

    #[test]
    fn learning_curve_computes_ramp_factor() {
        let qty = [10, 12, 14, 20, 22, 24, 11, 13, 15, 21, 23, 25];
        let lid = [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1];
        let out = xlg_learning_curve_typed(&qty, &lid, 2, 3, 6);
        assert_eq!(out[0], 1.0);
        assert_eq!(out[1], 12.5);
        assert_eq!(out[2], 22.5);
        assert_eq!(out[3], 1.8);
    }
}
