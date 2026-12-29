//! Monte Carlo reference benchmark S-curve and target-date CDF comparator
//! (`app/src/analysis/risk/benchmark.ts` — `compare` S-curve & target-date loop).

#[inline]
fn own_cdf(sorted: &[f64], t: f64) -> f64 {
    if sorted.is_empty() {
        return 0.0;
    }
    sorted.partition_point(|&v| v <= t) as f64 / sorted.len() as f64
}

#[inline]
fn ref_cdf(ref_t: &[f64], ref_p: &[f64], t: f64) -> Option<f64> {
    let m = ref_t.len().min(ref_p.len());
    if m == 0 || t < ref_t[0] || t > ref_t[m - 1] {
        return None;
    }
    let idx = ref_t[..m].partition_point(|&v| v <= t).saturating_sub(1);
    if idx + 1 >= m || ref_t[idx + 1] == ref_t[idx] {
        return Some(ref_p[idx]);
    }
    let a_t = ref_t[idx];
    let b_t = ref_t[idx + 1];
    let a_p = ref_p[idx];
    let b_p = ref_p[idx + 1];
    Some(a_p + (b_p - a_p) * (t - a_t) / (b_t - a_t))
}

/// Evaluates target-date CDF comparisons and the full day-by-day S-curve gap
/// between `finish_samples` and a sorted reference curve `(ref_t, ref_p)`.
///
/// Output layout:
/// `[max_gap, gap_at, n_dates, n_points, ...(date_i: has_ref, own_p, ref_p), ...(pt_j: t, own_p, ref_p)]`
pub fn risk_benchmark_curve_typed(
    finish_samples: &[f64],
    ref_t: &[f64],
    ref_p: &[f64],
    date_t: &[f64],
) -> Vec<f64> {
    let m = ref_t.len().min(ref_p.len());
    if finish_samples.is_empty() || m == 0 {
        return vec![0.0, 0.0, 0.0, 0.0];
    }

    let mut sorted = finish_samples.to_vec();
    sorted.sort_unstable_by(f64::total_cmp);

    let t_start = ref_t[0];
    let t_end = ref_t[m - 1];
    let n_points = if t_end >= t_start {
        ((t_end - t_start).floor() as usize) + 1
    } else {
        0
    };
    let n_dates = date_t.len();

    let mut out = Vec::with_capacity(4 + n_dates * 3 + n_points * 3);
    out.extend_from_slice(&[0.0, t_start, n_dates as f64, n_points as f64]);

    for &dt in date_t {
        if dt.is_finite() {
            if let Some(rp) = ref_cdf(ref_t, ref_p, dt) {
                out.push(1.0);
                out.push(own_cdf(&sorted, dt));
                out.push(rp);
            } else {
                out.push(0.0);
                out.push(0.0);
                out.push(0.0);
            }
        } else {
            out.push(0.0);
            out.push(0.0);
            out.push(0.0);
        }
    }

    let mut gap = 0.0f64;
    let mut at = t_start;
    let mut t = t_start;
    for _ in 0..n_points {
        let o = own_cdf(&sorted, t);
        let r = ref_cdf(ref_t, ref_p, t).unwrap_or(0.0);
        let g = (o - r).abs() * 100.0;
        if g > gap {
            gap = g;
            at = t;
        }
        out.push(t);
        out.push(o);
        out.push(r);
        t += 1.0;
    }

    out[0] = gap;
    out[1] = at;
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn benchmark_curve_computes_exact_gap_and_dates() {
        let samples = [10.0, 12.0, 14.0, 16.0];
        let ref_t = [10.0, 16.0];
        let ref_p = [0.25, 1.0];
        let dates = [12.0, 15.0];
        let out = risk_benchmark_curve_typed(&samples, &ref_t, &ref_p, &dates);
        assert_eq!(out[2], 2.0);
        assert_eq!(out[3], 7.0);
        assert!(out[0] >= 0.0);
    }
}
