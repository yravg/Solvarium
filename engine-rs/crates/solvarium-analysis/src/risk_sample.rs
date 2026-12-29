//! Monte Carlo distribution inverse-CDF & normal probability batch kernels
//! (`app/src/analysis/risk/sample.ts` `inverseBatch`, `normInvBatch`, `normCdfBatch`).
//!
//! Matches `sample.ts` formula-for-formula:
//! - `norm_cdf_batch_typed`: Abramowitz–Stegun 7.1.26 (`|error| < 1.5e-7`)
//! - `norm_inv_batch_typed`: Acklam rational approximation (`rel error < 1.2e-9`)
//! - `risk_inverse_batch_typed`: `0=tri`, `1=uni`, `2=pert` (257-point beta λ=4 CDF table + binary
//!   search cached per shape within the batch), `3=logn` (median=ML, P=90th pct, floor O).

use std::collections::HashMap;

#[inline]
pub fn norm_cdf_scalar(x: f64) -> f64 {
    let z = x.abs() / std::f64::consts::SQRT_2;
    let t = 1.0 / (1.0 + 0.3275911 * z);
    let poly = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t
        + 0.254829592)
        * t;
    let y = 1.0 - poly * (-z * z).exp();
    if x >= 0.0 {
        (1.0 + y) * 0.5
    } else {
        (1.0 - y) * 0.5
    }
}

#[inline]
pub fn norm_inv_scalar(p_in: f64) -> f64 {
    const A: [f64; 6] = [
        -39.69683028665376,
        220.9460984245205,
        -275.9285104469687,
        138.357751867269,
        -30.66479806614716,
        2.506628277459239,
    ];
    const B: [f64; 5] = [
        -54.47609879822406,
        161.5858368580409,
        -155.6989798598866,
        66.80131188771972,
        -13.28068155288572,
    ];
    const C: [f64; 6] = [
        -0.007784894002430293,
        -0.3223964580411365,
        -2.400758277161838,
        -2.549732539343734,
        4.374664141464968,
        2.938163982698783,
    ];
    const D: [f64; 4] = [
        0.007784695709041462,
        0.3224671290700398,
        2.445134137142996,
        3.754408661907416,
    ];
    const PL: f64 = 0.02425;

    let p = p_in.clamp(1e-12, 1.0 - 1e-12);
    if p < PL {
        let q = (-2.0 * p.ln()).sqrt();
        (((((C[0] * q + C[1]) * q + C[2]) * q + C[3]) * q + C[4]) * q + C[5])
            / ((((D[0] * q + D[1]) * q + D[2]) * q + D[3]) * q + 1.0)
    } else if p > 1.0 - PL {
        let q = (-2.0 * (1.0 - p).ln()).sqrt();
        -(((((C[0] * q + C[1]) * q + C[2]) * q + C[3]) * q + C[4]) * q + C[5])
            / ((((D[0] * q + D[1]) * q + D[2]) * q + D[3]) * q + 1.0)
    } else {
        let q = p - 0.5;
        let r = q * q;
        (((((A[0] * r + A[1]) * r + A[2]) * r + A[3]) * r + A[4]) * r + A[5]) * q
            / (((((B[0] * r + B[1]) * r + B[2]) * r + B[3]) * r + B[4]) * r + 1.0)
    }
}

fn build_pert_table(al: f64, be: f64) -> [f64; 257] {
    const N: usize = 256;
    let mut cdf = [0.0f64; 257];
    let pdf = |x: f64| -> f64 { x.max(1e-9).powf(al - 1.0) * (1.0 - x).max(1e-9).powf(be - 1.0) };
    let mut prev = pdf(0.0);
    for i in 1..=N {
        let cur = pdf((i as f64) / (N as f64));
        cdf[i] = cdf[i - 1] + (prev + cur) * 0.5;
        prev = cur;
    }
    let total = cdf[N];
    for item in cdf.iter_mut().skip(1) {
        *item /= total;
    }
    cdf
}

#[inline]
fn pert_inv_with_cache(
    cache: &mut HashMap<(i64, i64), [f64; 257]>,
    u: f64,
    o: f64,
    ml: f64,
    p: f64,
) -> f64 {
    let r = p - o;
    if r <= 0.0 {
        return ml;
    }
    let al = 1.0 + 4.0 * (ml - o) / r;
    let be = 1.0 + 4.0 * (p - ml) / r;
    let key = ((al * 10000.0).round() as i64, (be * 10000.0).round() as i64);
    let cdf = cache.entry(key).or_insert_with(|| build_pert_table(al, be));
    let mut lo: usize = 0;
    let mut hi: usize = 256;
    while hi - lo > 1 {
        let m = (lo + hi) >> 1;
        if cdf[m] < u {
            lo = m;
        } else {
            hi = m;
        }
    }
    let span = cdf[hi] - cdf[lo];
    let f = if span > 0.0 {
        (u - cdf[lo]) / span
    } else {
        0.0
    };
    o + r * ((lo as f64) + f) / 256.0
}

/// Evaluate `normCdf` across a batch of `x` values.
pub fn norm_cdf_batch_typed(xs: &[f64]) -> Vec<f64> {
    xs.iter().map(|&x| norm_cdf_scalar(x)).collect()
}

/// Evaluate `normInv` across a batch of probabilities `p`.
pub fn norm_inv_batch_typed(ps: &[f64]) -> Vec<f64> {
    ps.iter().map(|&p| norm_inv_scalar(p)).collect()
}

/// Evaluate `inverse(spec, u)` across a batch of `N` draws.
///
/// `dist_codes`: `0` = Triangular, `1` = Uniform, `2` = PERT, `3` = Lognormal.
pub fn risk_inverse_batch_typed(
    dist_codes: &[u8],
    o: &[f64],
    ml: &[f64],
    p: &[f64],
    u: &[f64],
) -> Vec<f64> {
    let n = u.len();
    if n == 0 || dist_codes.len() != n || o.len() != n || ml.len() != n || p.len() != n {
        return Vec::new();
    }
    let mut out = Vec::with_capacity(n);
    let mut pert_cache: HashMap<(i64, i64), [f64; 257]> = HashMap::new();

    for i in 0..n {
        let oi = o[i];
        let mli = ml[i];
        let pi = p[i];
        let ui = u[i];
        let val = match dist_codes[i] {
            1 => oi + (pi - oi) * ui,
            2 => pert_inv_with_cache(&mut pert_cache, ui, oi, mli, pi),
            3 => {
                if mli <= 0.0 || pi <= mli {
                    oi.max(mli)
                } else {
                    let s = (pi / mli).ln() / 1.2815515655;
                    oi.max(mli * (s * norm_inv_scalar(ui)).exp())
                }
            }
            _ => {
                let r = pi - oi;
                if r <= 0.0 {
                    mli
                } else {
                    let fc = (mli - oi) / r;
                    if ui < fc {
                        oi + (ui * r * (mli - oi)).sqrt()
                    } else {
                        pi - ((1.0 - ui) * r * (pi - mli)).sqrt()
                    }
                }
            }
        };
        out.push(val);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn norm_cdf_and_inv_roundtrip() {
        let xs = [-2.5, -1.0, 0.0, 1.0, 2.5];
        let ps = norm_cdf_batch_typed(&xs);
        let back = norm_inv_batch_typed(&ps);
        for (x, b) in xs.iter().zip(back.iter()) {
            assert!((x - b).abs() < 1e-6, "x={x} back={b}");
        }
    }

    #[test]
    fn inverse_batch_covers_all_four_distributions() {
        let codes = [0u8, 1, 2, 3];
        let o = [10.0, 10.0, 10.0, 10.0];
        let ml = [15.0, 15.0, 15.0, 15.0];
        let p = [25.0, 25.0, 25.0, 25.0];
        let u = [0.5, 0.5, 0.5, 0.5];
        let out = risk_inverse_batch_typed(&codes, &o, &ml, &p, &u);
        assert_eq!(out.len(), 4);
        assert!((out[1] - 17.5).abs() < 1e-12);
        assert!((out[3] - 15.0).abs() < 1e-9);
        assert!(out[0] > 15.0 && out[0] < 20.0);
        assert!(out[2] > 15.0 && out[2] < 17.0);
    }
}
