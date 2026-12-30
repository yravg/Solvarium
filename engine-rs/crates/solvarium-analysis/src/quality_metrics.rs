//! Wave 15: Schedule Quality Metrics hot kernels (`analysis/quality/metrics.js`).
//!
//! Zero-JSON typed-slice kernels for:
//! - `quality_metrics_composite_typed`: weighted composite score with severity & gating (`composite`)
//! - `quality_metrics_alice_chain_typed`: critical-path continuity DFS (`aliceChain`)
//! - `quality_metrics_start_peak_and_cost_var_typed`: start-day concurrency peak & EV cost variance

/// Compute `composite(rows)`.
///
/// `result_codes`: `0 = fail`, `1 = warn`, `2 = pass`, `3 = n/c`, `4 = info`.
/// Returns `[composite_or_nan, weights_base, gated_flag (0 or 1)]`.
pub fn quality_metrics_composite_typed(
    result_codes: &[u8],
    weights: &[f64],
    severities: &[f64],
    gates: &[u8],
) -> Vec<f64> {
    let n = result_codes
        .len()
        .min(weights.len())
        .min(severities.len())
        .min(gates.len());
    let mut base = 0.0;
    let mut den = 0.0;
    let mut got = 0.0;
    let mut gated = false;

    for i in 0..n {
        let rc = result_codes[i];
        if rc > 2 {
            continue;
        }
        if gates[i] != 0 && rc == 0 {
            gated = true;
        }
        let sev = if rc == 0 && severities[i] > 1.0 {
            severities[i]
        } else {
            1.0
        };
        let w = weights[i];
        base += w;
        den += w * sev;
        got += w * match rc {
            2 => 1.0,
            1 => 0.5,
            _ => 0.0,
        };
    }

    if gated {
        vec![0.0, base, 1.0]
    } else {
        vec![
            if den > 0.0 {
                (100.0 * got) / den
            } else {
                f64::NAN
            },
            base,
            0.0,
        ]
    }
}

/// Compute `aliceChain` critical-path continuity DFS.
///
/// Returns `[ok_flag (0 or 1), visited_0, visited_1, ..., visited_{n-1}]`.
pub fn quality_metrics_alice_chain_typed(
    n_acts: u32,
    is_crit: &[u8],
    start_idx: i32,
    sink_idx: i32,
    link_from: &[u32],
    link_to: &[u32],
) -> Vec<u8> {
    let n = (n_acts as usize).min(is_crit.len());
    let mut adj: Vec<Vec<usize>> = vec![Vec::new(); n];
    let m = link_from.len().min(link_to.len());
    for i in 0..m {
        let u = link_from[i] as usize;
        let v = link_to[i] as usize;
        if u < n && v < n && is_crit[u] != 0 && is_crit[v] != 0 {
            adj[u].push(v);
        }
    }

    let mut seen = vec![0u8; n];
    let mut stack: Vec<usize> = Vec::new();
    let valid_start =
        start_idx >= 0 && (start_idx as usize) < n && is_crit[start_idx as usize] != 0;
    let valid_sink = sink_idx >= 0 && (sink_idx as usize) < n && is_crit[sink_idx as usize] != 0;
    if valid_start {
        let s = start_idx as usize;
        seen[s] = 1;
        stack.push(s);
    }
    while let Some(u) = stack.pop() {
        for &v in &adj[u] {
            if seen[v] == 0 {
                seen[v] = 1;
                stack.push(v);
            }
        }
    }

    let ok = valid_start && valid_sink && seen[sink_idx as usize] != 0;
    let mut out = Vec::with_capacity(n + 1);
    out.push(if ok { 1 } else { 0 });
    out.extend_from_slice(&seen);
    out
}

/// Compute `start_peak` and `cost_var` metrics in one typed pass.
///
/// Returns `[peak, work_count, start_peak_ratio, bcwp, acwp, cost_var_or_nan]`.
#[allow(clippy::too_many_arguments)]
pub fn quality_metrics_start_peak_and_cost_var_typed(
    es: &[f64],
    dur: &[f64],
    incomplete: &[u8],
    is_loe: &[u8],
    open_only: u8,
    bac: &[f64],
    pct: &[f64],
    act_cost: &[f64],
) -> Vec<f64> {
    let n = es
        .len()
        .min(dur.len())
        .min(incomplete.len())
        .min(is_loe.len())
        .min(bac.len())
        .min(pct.len())
        .min(act_cost.len());

    let mut start_days: Vec<i64> = Vec::with_capacity(n);
    let mut work_count = 0usize;
    let mut bcwp = 0.0;
    let mut acwp = 0.0;

    for i in 0..n {
        if dur[i] > 0.0 && (open_only == 0 || incomplete[i] != 0) {
            work_count += 1;
            if es[i].is_finite() {
                start_days.push(es[i] as i64);
            }
        }
        if is_loe[i] == 0 {
            let p = pct[i].clamp(0.0, 100.0);
            bcwp += bac[i] * p / 100.0;
            acwp += act_cost[i];
        }
    }

    start_days.sort_unstable();
    let mut peak = 0usize;
    let mut cur = 0usize;
    let mut prev = i64::MIN;
    for d in start_days {
        if d == prev {
            cur += 1;
        } else {
            prev = d;
            cur = 1;
        }
        if cur > peak {
            peak = cur;
        }
    }

    let denom = if work_count > 0 {
        work_count as f64
    } else {
        1.0
    };
    let ratio = peak as f64 / denom;
    let cv = if bcwp > 0.0 {
        (bcwp - acwp) / bcwp
    } else {
        f64::NAN
    };
    vec![peak as f64, work_count as f64, ratio, bcwp, acwp, cv]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn composite_chain_and_peak_work() {
        let comp = quality_metrics_composite_typed(
            &[2, 1, 0, 3],
            &[10.0, 10.0, 10.0, 5.0],
            &[1.0, 1.0, 2.0, 1.0],
            &[0, 0, 0, 0],
        );
        assert!((comp[0] - (100.0 * 15.0 / 40.0)).abs() < 1e-12);
        assert_eq!(comp[1], 30.0);
        assert_eq!(comp[2], 0.0);

        let chain = quality_metrics_alice_chain_typed(3, &[1, 1, 1], 0, 2, &[0, 1], &[1, 2]);
        assert_eq!(chain, vec![1, 1, 1, 1]);

        let sp = quality_metrics_start_peak_and_cost_var_typed(
            &[0.0, 0.0, 5.0],
            &[4.0, 3.0, 2.0],
            &[1, 1, 1],
            &[0, 0, 0],
            1,
            &[100.0, 200.0, 100.0],
            &[50.0, 50.0, 0.0],
            &[60.0, 90.0, 0.0],
        );
        assert_eq!(sp[0], 2.0);
        assert_eq!(sp[1], 3.0);
        assert!((sp[3] - 150.0).abs() < 1e-12);
        assert!((sp[4] - 150.0).abs() < 1e-12);
        assert!((sp[5] - 0.0).abs() < 1e-12);
    }
}
