//! Monte Carlo sensitivity read-outs: event cost-tornado Pearson correlations and finish histograms.
//!
//! Ports `app/src/analysis/risk/sensitivity.ts` (`costTornado` event pass, `histogram`)
//! using flat typed arrays for zero-JSON WASM execution.

/// Compute point-biserial Pearson correlation `r` of each risk event's firing bits against
/// total iteration cost. Returns a `Vec<f64>` of length `n_events`.
#[must_use]
pub fn cost_tornado_events_typed(costs: &[f64], fired_bits: &[u8], n_events: usize) -> Vec<f64> {
    let n = costs.len();
    if n == 0 || n_events == 0 {
        return vec![0.0; n_events];
    }
    let nf = n as f64;
    let inv_n = 1.0 / nf;
    let cm = costs.iter().sum::<f64>() * inv_n;
    let cs = (costs.iter().map(|&c| (c - cm).powi(2)).sum::<f64>() * inv_n).sqrt();
    if cs <= 0.0 {
        return vec![0.0; n_events];
    }

    let mut fired_cnt = vec![0_u64; n_events];
    let mut fired_cost = vec![0.0_f64; n_events];

    // Row-major scan over `fired_bits` for cache locality!
    for (i, &c) in costs.iter().enumerate() {
        let base = i * n_events;
        let end = (base + n_events).min(fired_bits.len());
        let row = &fired_bits[base..end];
        for (k, &bit) in row.iter().enumerate() {
            if bit != 0 {
                fired_cnt[k] += 1;
                fired_cost[k] += c;
            }
        }
    }

    let mut out = Vec::with_capacity(n_events);
    for k in 0..n_events {
        let p = (fired_cnt[k] as f64) * inv_n;
        let sd = (p * (1.0 - p)).sqrt();
        if sd > 0.0 {
            out.push((fired_cost[k] * inv_n - p * cm) / (sd * cs));
        } else {
            out.push(0.0);
        }
    }
    out
}

/// Compute finish-day histogram bins matching `sensitivity.ts` `histogram(r, k, bins)`.
///
/// Returns flat `[from0, to0, n0, from1, to1, n1, ...]`.
#[must_use]
pub fn histogram_typed(finishes: &[f64], bins: usize) -> Vec<f64> {
    if finishes.is_empty() || bins == 0 {
        return Vec::new();
    }
    let mut lo = f64::INFINITY;
    let mut hi = f64::NEG_INFINITY;
    for &x in finishes {
        if x < lo {
            lo = x;
        }
        if x > hi {
            hi = x;
        }
    }
    let span = (hi - lo + 1.0).max(1.0);
    let w = (span / (bins as f64)).ceil().max(1.0);

    let mut n_bins = 0_usize;
    let mut b = lo;
    while b <= hi {
        n_bins += 1;
        b += w;
    }

    let mut counts = vec![0_u64; n_bins];
    for &x in finishes {
        let idx = (((x - lo) / w).floor() as usize).min(n_bins - 1);
        counts[idx] += 1;
    }

    let mut out = Vec::with_capacity(n_bins * 3);
    for (idx, &cnt) in counts.iter().enumerate() {
        let from = lo + (idx as f64) * w;
        out.push(from);
        out.push(from + w - 1.0);
        out.push(cnt as f64);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_cost_tornado_and_histogram() {
        let costs = [100.0, 200.0, 100.0, 200.0];
        let bits = [0, 1, 1, 0, 0, 1, 1, 0]; // 2 events: e0 = [0,1,0,1] (+1.0), e1 = [1,0,1,0] (-1.0)
        let rs = cost_tornado_events_typed(&costs, &bits, 2);
        assert!((rs[0] - 1.0).abs() < 1e-12);
        assert!((rs[1] + 1.0).abs() < 1e-12);

        let hist = histogram_typed(&[10.0, 12.0, 15.0, 15.0, 20.0], 5);
        assert!(!hist.is_empty());
        let total: f64 = hist.as_chunks::<3>().0.iter().map(|c| c[2]).sum();
        assert_eq!(total, 5.0);
    }
}
