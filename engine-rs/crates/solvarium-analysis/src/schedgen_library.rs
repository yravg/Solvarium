//! Wave 15: Schedule Generator Pattern Library Welford stat-merge kernel (`schedgen/learn/library.ts`).
//!
//! Zero-JSON typed-slice kernels for:
//! - `schedgen_library_merge_stats_typed`: parallel Chan/Welford running-stat merge (`mergeStat`)
//!   and `meanOf` / `sdOf` / `exp(mean)` batch view projection (`typeView` / `netView` / `progressView`)

/// Batch merge pairs of Welford running stats `(n_a, m_a, s_a)` + `(n_b, m_b, s_b)`.
///
/// Matches `mergeStat` in `schedgen/rng.ts` / `schedgen/learn/library.ts` (Chan's parallel formula).
/// Output layout: `6 * k` values per stat slot: `[n, mean, m2, mean_or_nan, sd_or_nan, exp_mean_or_nan]`.
pub fn schedgen_library_merge_stats_typed(
    na: &[f64],
    ma: &[f64],
    sa: &[f64],
    nb: &[f64],
    mb: &[f64],
    sb: &[f64],
) -> Vec<f64> {
    let k = na
        .len()
        .min(ma.len())
        .min(sa.len())
        .min(nb.len())
        .min(mb.len())
        .min(sb.len());
    let mut out = Vec::with_capacity(k * 6);

    for i in 0..k {
        let a_n = na[i];
        let b_n = nb[i];
        let (n, m, s) = if a_n <= 0.0 && b_n <= 0.0 {
            (0.0, 0.0, 0.0)
        } else if a_n <= 0.0 {
            (b_n, mb[i], sb[i])
        } else if b_n <= 0.0 {
            (a_n, ma[i], sa[i])
        } else {
            let tot = a_n + b_n;
            let d = mb[i] - ma[i];
            let m_new = ma[i] + (d * b_n) / tot;
            let s_new = sa[i] + sb[i] + (d * d * a_n * b_n) / tot;
            (tot, m_new, s_new)
        };
        let mean_opt = if n > 0.0 { m } else { f64::NAN };
        let sd_opt = if n > 1.0 {
            (s / (n - 1.0)).max(0.0).sqrt()
        } else {
            f64::NAN
        };
        let exp_opt = if n > 0.0 { m.exp() } else { f64::NAN };
        out.push(n);
        out.push(m);
        out.push(s);
        out.push(mean_opt);
        out.push(sd_opt);
        out.push(exp_opt);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn merge_stats_matches_chan_formula() {
        // {2, 4}: n=2, m=3, s=2; {6, 8}: n=2, m=7, s=2 -> combined {2,4,6,8}: n=4, m=5, s=20, sd=sqrt(20/3)
        let out =
            schedgen_library_merge_stats_typed(&[2.0], &[3.0], &[2.0], &[2.0], &[7.0], &[2.0]);
        assert_eq!(out[0], 4.0);
        assert_eq!(out[1], 5.0);
        assert!((out[2] - 20.0).abs() < 1e-12);
        assert!((out[4] - (20.0f64 / 3.0).sqrt()).abs() < 1e-12);
    }
}
