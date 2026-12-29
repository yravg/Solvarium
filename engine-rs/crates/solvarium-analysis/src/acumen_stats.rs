//! Acumen Risk Statistical Summary & Exposure Histogram (`app/src/analysis/risk/acumen.ts`).
//!
//! Zero-JSON typed-array kernels for:
//! - `acumen_summary_typed`: sorted sample mean, sample SD, `detP`, `meanP`, Acumen 1%-centered
//!   P-values (`p0`, requested `pValues`, `p100`), `rangeDays`, and Finish Risk Range Factor (`rrf`).
//! - `acumen_histogram_typed`: `O(N)` exposure histogram (`x0`, `width`, `hits`, cumulative `cum`).

const DAY_MS: f64 = 86_400_000.0;

/// Match JavaScript `Math.round(x)` (half toward +Infinity).
#[inline]
fn js_round(x: f64) -> f64 {
    (x + 0.5).floor()
}

/// Acumen 1%-centered P-value on an already-sorted sample slice.
#[inline]
pub fn acumen_p_value_sorted(sorted: &[f64], p: f64) -> f64 {
    let n = sorted.len();
    if n == 0 {
        return f64::NAN;
    }
    if p <= 0.0 {
        return sorted[0];
    }
    if p >= 100.0 {
        return sorted[n - 1];
    }
    let w = (js_round(n as f64 / 100.0) as isize).max(1) as usize;
    let k = (p / 100.0) * (n - 1) as f64;
    let a = (js_round(k - (w - 1) as f64 / 2.0) as isize).clamp(0, (n - w) as isize) as usize;
    let mut sum = 0.0_f64;
    for &v in &sorted[a..a + w] {
        sum += v;
    }
    sum / w as f64
}

/// Compute Acumen per-activity summary from an unsorted timestamp sample (ms).
/// Returns `[detP, mean, sd, meanP, p0, p100, rangeDays, rrf, pVal_0, pVal_1, ...]`.
pub fn acumen_summary_typed(
    sample: &[f64],
    det: f64,
    det_start: f64,
    p_values: &[f64],
) -> Vec<f64> {
    let n = sample.len();
    if n == 0 {
        return Vec::new();
    }
    let mut s = sample.to_vec();
    s.sort_unstable_by(|a, b| a.total_cmp(b));

    let mut sum = 0.0_f64;
    for &v in &s {
        sum += v;
    }
    let mean = sum / n as f64;

    let mut sq = 0.0_f64;
    for &v in &s {
        let d = v - mean;
        sq += d * d;
    }
    let sd = (sq / (n.saturating_sub(1).max(1) as f64)).sqrt();

    let le = s.partition_point(|&v| v <= mean);
    let ld = s.partition_point(|&v| v <= det);
    let det_p = js_round(100.0 * ld as f64 / n as f64);
    let mean_p = js_round(100.0 * le as f64 / n as f64);

    let p0 = s[0];
    let p100 = s[n - 1];
    let range_days = (p100 / DAY_MS).floor() - (p0 / DAY_MS).floor();
    let rrf = if det > det_start {
        (p100 - p0) / (det - det_start)
    } else {
        0.0
    };

    let mut out = Vec::with_capacity(8 + p_values.len());
    out.push(det_p);
    out.push(mean);
    out.push(sd);
    out.push(mean_p);
    out.push(p0);
    out.push(p100);
    out.push(range_days);
    out.push(rrf);
    for &q in p_values {
        out.push(acumen_p_value_sorted(&s, q));
    }
    out
}

/// Compute Acumen Risk Exposure histogram in a single `O(N)` pass (no sorting required).
/// Returns `[x0, width, nBins, hits[0..nBins]..., cum[0..nBins]...]`, or empty if `sample` is empty.
pub fn acumen_histogram_typed(sample: &[f64], width: f64) -> Vec<f64> {
    let n = sample.len();
    if n == 0 || !width.is_finite() || width <= 0.0 {
        return Vec::new();
    }
    let mut min_v = f64::INFINITY;
    let mut max_v = f64::NEG_INFINITY;
    for &v in sample {
        if v < min_v {
            min_v = v;
        }
        if v > max_v {
            max_v = v;
        }
    }
    let x0 = (min_v / width).floor() * width;
    let n_bins = (((max_v - x0) / width).floor() as isize + 1).max(1) as usize;
    let mut hits = vec![0u64; n_bins];
    for &v in sample {
        let idx = (((v - x0) / width).floor() as isize).clamp(0, n_bins as isize - 1) as usize;
        hits[idx] += 1;
    }

    let nf = n as f64;
    let mut out = Vec::with_capacity(3 + n_bins * 2);
    out.push(x0);
    out.push(width);
    out.push(n_bins as f64);
    for &h in &hits {
        out.push(h as f64);
    }
    let mut acc = 0u64;
    for &h in &hits {
        acc += h;
        out.push(acc as f64 / nf);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn acumen_summary_and_histogram_match() {
        let base = 1_700_000_000_000.0;
        let sample: Vec<f64> = (0..100).map(|i| base + i as f64 * DAY_MS).collect();
        let res = acumen_summary_typed(&sample, base + 40.0 * DAY_MS, base, &[50.0, 80.0]);
        assert_eq!(res.len(), 10);
        assert_eq!(res[0], 41.0); // detP
        assert_eq!(res[4], base); // p0
        assert_eq!(res[5], base + 99.0 * DAY_MS); // p100
        assert_eq!(res[6], 99.0); // rangeDays

        let hist = acumen_histogram_typed(&sample, DAY_MS);
        assert_eq!(hist[2], 100.0);
        assert_eq!(hist[3], 1.0);
        assert!((hist[hist.len() - 1] - 1.0).abs() < 1e-12);
    }
}
