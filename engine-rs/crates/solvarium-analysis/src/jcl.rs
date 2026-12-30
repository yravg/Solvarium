//! Joint Confidence Level (JCL) & Cost Risk Analytics (`app/src/analysis/risk/jcl.ts`, F45).
//!
//! Zero-JSON typed-array kernels for:
//! - `cost_summary_typed`: P50 / P80 / P90 cost, contingency vs budget, P(cost <= budget)
//! - `cost_histogram_typed`: equal-width cost bins
//! - `jcl_typed`: joint probability `finish <= day + 1 && cost <= budget + 1e-9`
//! - `late_buckets_typed`: working-day buckets past LD date (`0`, `1–2`, `3–5`, `6–8`, `9+`)

#[inline]
fn pct_sorted(sorted: &[f64], q: f64) -> f64 {
    if sorted.is_empty() {
        return f64::NAN;
    }
    let raw = (q * sorted.len() as f64).ceil() as isize - 1;
    let idx = raw.clamp(0, sorted.len() as isize - 1) as usize;
    sorted[idx]
}

/// Cost summary percentiles and budget metrics.
/// Returns `[p50, p80, p90, contingency, pBudget]` (`NaN` for null when `budget` is `NaN`).
pub fn cost_summary_typed(costs: &[f64], budget: f64) -> Vec<f64> {
    if costs.is_empty() {
        return Vec::new();
    }
    let mut s = costs.to_vec();
    s.sort_unstable_by(|a, b| a.total_cmp(b));
    let p50 = pct_sorted(&s, 0.5);
    let p80 = pct_sorted(&s, 0.8);
    let p90 = pct_sorted(&s, 0.9);
    if budget.is_finite() {
        let mut within = 0usize;
        let limit = budget + 1e-9;
        for &c in costs {
            if c <= limit {
                within += 1;
            }
        }
        vec![p50, p80, p90, p80 - budget, within as f64 / s.len() as f64]
    } else {
        vec![p50, p80, p90, f64::NAN, f64::NAN]
    }
}

/// Equal-width cost histogram across `bins` buckets.
/// Returns `[lo, hi, w, counts[0..bins]...]`, or empty if `costs` is empty.
pub fn cost_histogram_typed(costs: &[f64], bins: usize) -> Vec<f64> {
    if costs.is_empty() {
        return Vec::new();
    }
    let bins = bins.max(1);
    let mut lo = f64::INFINITY;
    let mut hi = f64::NEG_INFINITY;
    for &c in costs {
        if c < lo {
            lo = c;
        }
        if c > hi {
            hi = c;
        }
    }
    let span = hi - lo;
    let w = if span != 0.0 { span / bins as f64 } else { 1.0 };
    let mut counts = vec![0.0_f64; bins];
    for &c in costs {
        let idx = (((c - lo) / w).floor() as isize).clamp(0, bins as isize - 1) as usize;
        counts[idx] += 1.0;
    }
    let mut out = Vec::with_capacity(3 + bins);
    out.push(lo);
    out.push(hi);
    out.push(w);
    out.extend_from_slice(&counts);
    out
}

/// Share of iterations finishing on or before `day` (exclusive finish <= `day + 1`)
/// and within `budget` (`cost <= budget + 1e-9`).
pub fn jcl_typed(finishes: &[f64], costs: &[f64], day: f64, budget: f64) -> f64 {
    let n = finishes.len().min(costs.len());
    if n == 0 || !day.is_finite() || !budget.is_finite() {
        return f64::NAN;
    }
    let day_lim = day + 1.0;
    let bud_lim = budget + 1e-9;
    let mut hit = 0usize;
    for i in 0..n {
        if finishes[i] <= day_lim && costs[i] <= bud_lim {
            hit += 1;
        }
    }
    hit as f64 / n as f64
}

/// Working days past `ld_day` in 5 buckets: on time (0), 1–2, 3–5, 6–8, 9+.
pub fn late_buckets_typed(finishes: &[f64], wd_idx: &[i32], ld_day: f64) -> Vec<f64> {
    let n = finishes.len();
    if n == 0 || wd_idx.is_empty() {
        return vec![0.0; 5];
    }
    let max_idx = wd_idx.len() as isize - 1;
    let wd = |t: f64| -> i32 {
        let idx = (t as isize).clamp(0, max_idx) as usize;
        wd_idx[idx]
    };
    let ld = wd(ld_day + 1.0);
    let mut b = [0u64; 5];
    for &t in finishes {
        let d = (wd(t) - ld).max(0);
        let k = if d == 0 {
            0
        } else if d <= 2 {
            1
        } else if d <= 5 {
            2
        } else if d <= 8 {
            3
        } else {
            4
        };
        b[k] += 1;
    }
    let nf = n as f64;
    b.iter().map(|&x| x as f64 / nf).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn jcl_and_cost_summary_match() {
        let costs = [100.0, 120.0, 140.0, 160.0, 200.0];
        let s = cost_summary_typed(&costs, 150.0);
        assert_eq!(s[0], 140.0);
        assert_eq!(s[1], 160.0);
        assert_eq!(s[2], 200.0);
        assert_eq!(s[3], 10.0);
        assert!((s[4] - 0.6).abs() < 1e-12);

        let finishes = [10.0, 11.0, 12.0, 15.0, 18.0];
        let p = jcl_typed(&finishes, &costs, 11.0, 150.0);
        assert!((p - 0.6).abs() < 1e-12);
    }
}
