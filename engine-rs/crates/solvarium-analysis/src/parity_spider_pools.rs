//! Spider skill pool ordering & resource rate kernels (`app/src/analysis/parity/spiderPools.ts`).

/// Aggregates hourly rates per resource (`NaN` for resources with no valid `Hour`).
pub fn parity_spider_res_rates_typed(
    n_res: u32,
    row_res: &[u32],
    row_hour: &[f64],
) -> Vec<f64> {
    let nr = n_res as usize;
    let mut out = vec![f64::NAN; nr];
    let m = row_res.len().min(row_hour.len());
    for i in 0..m {
        let r = row_res[i] as usize;
        let h = row_hour[i];
        if r < nr && h.is_finite() {
            if out[r].is_nan() {
                out[r] = h;
            } else {
                out[r] += h;
            }
        }
    }
    out
}

/// Orders pool member indices `0..n` by:
/// 1. `prior` ascending (`NaN` / blank last -> `+inf`)
/// 2. `rate` ascending when `prior` is finite and `rate` is finite (else `+inf`)
/// 3. original file order `i` ascending.
pub fn parity_spider_pool_order_typed(priors: &[f64], rates: &[f64]) -> Vec<u32> {
    let n = priors.len().min(rates.len());
    let mut keys: Vec<(f64, f64, u32)> = Vec::with_capacity(n);
    for i in 0..n {
        let p = priors[i];
        let at = if p.is_finite() { p } else { f64::INFINITY };
        let r = rates[i];
        let rt = if p.is_finite() && r.is_finite() {
            r
        } else {
            f64::INFINITY
        };
        keys.push((at, rt, i as u32));
    }
    keys.sort_by(|a, b| {
        a.0.total_cmp(&b.0)
            .then_with(|| a.1.total_cmp(&b.1))
            .then_with(|| a.2.cmp(&b.2))
    });
    keys.into_iter().map(|k| k.2).collect()
}
