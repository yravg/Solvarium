//! Wave 15: Time-Location Chart band derivation & geometry kernels (`analysis/tlchart/derive.ts`).
//!
//! Zero-JSON typed-slice kernels for:
//! - `tlchart_derive_bands_typed`: deduplicates, normalizes `[min(xs,xf), max(xs,xf)]`, filters
//!   `hi > lo`, sorts `(xs, xf)`, caps at 200 bands, and computes `[xMin, xMax]`
//! - `tlchart_derive_geometry_bands_typed`: generates uniform geometry bands from `(from, to, count)`

/// Derive sorted, deduplicated location bands (capped at 200) from mapped `(xs, xf)` positions.
///
/// Output layout:
/// - `[0]` = `n_bands`
/// - `[1]` = `x_min` (`NaN` if `n_bands == 0`)
/// - `[2]` = `x_max` (`NaN` if `n_bands == 0`)
/// - followed by `2 * n_bands` values: `[xs_0, xf_0, xs_1, xf_1, ...]`.
pub fn tlchart_derive_bands_typed(xs: &[f64], xf: &[f64]) -> Vec<f64> {
    let n = xs.len().min(xf.len());
    let mut pairs: Vec<(f64, f64)> = Vec::with_capacity(n);
    for i in 0..n {
        let a = xs[i];
        let b = xf[i];
        if !a.is_finite() || !b.is_finite() {
            continue;
        }
        let lo = a.min(b);
        let hi = a.max(b);
        if hi > lo {
            pairs.push((lo, hi));
        }
    }
    pairs.sort_by(|p, q| p.0.total_cmp(&q.0).then_with(|| p.1.total_cmp(&q.1)));
    pairs.dedup_by(|a, b| a.0 == b.0 && a.1 == b.1);
    if pairs.len() > 200 {
        pairs.truncate(200);
    }

    let nb = pairs.len();
    let (x_min, x_max) = if nb > 0 {
        let mut mn = f64::INFINITY;
        let mut mx = f64::NEG_INFINITY;
        for &(a, b) in &pairs {
            mn = mn.min(a);
            mx = mx.max(b);
        }
        (mn, mx)
    } else {
        (f64::NAN, f64::NAN)
    };

    let mut out = Vec::with_capacity(3 + nb * 2);
    out.push(nb as f64);
    out.push(x_min);
    out.push(x_max);
    for (a, b) in pairs {
        out.push(a);
        out.push(b);
    }
    out
}

/// Generate `count` uniform geometry bands over `[from, to]` matching `parseGeometry`.
///
/// Output layout: `2 * count` values `[xs_0, xf_0, ...]`.
pub fn tlchart_derive_geometry_bands_typed(from: f64, to: f64, count: u32) -> Vec<f64> {
    if to <= from || !to.is_finite() || !from.is_finite() || count == 0 || count > 500 {
        return Vec::new();
    }
    let w = (to - from) / (count as f64);
    let mut out = Vec::with_capacity((count as usize) * 2);
    for i in 0..count {
        let fi = i as f64;
        out.push(from + fi * w);
        out.push(from + (fi + 1.0) * w);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bands_and_geometry_work() {
        let out =
            tlchart_derive_bands_typed(&[200.0, 0.0, 100.0, 50.0], &[100.0, 100.0, 200.0, 50.0]);
        assert_eq!(out, vec![2.0, 0.0, 200.0, 0.0, 100.0, 100.0, 200.0]);

        let g = tlchart_derive_geometry_bands_typed(0.0, 300.0, 3);
        assert_eq!(g, vec![0.0, 100.0, 100.0, 200.0, 200.0, 300.0]);
    }
}
