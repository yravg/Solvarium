//! Earned Schedule S-curve & DCMA/Trend float-band histogram engine (Wave 5).
//!
//! Zero-JSON typed-array entry points matching `app/src/analysis/forensics/trend.ts`
//! (`cumulativePlan`, `earnedScheduleAt`, `FLOAT_BANDS`).

/// Build a sorted cumulative baseline plan curve from unsorted activity finish offsets `ts`
/// and costs `cs` (`cost > 0 ? cost : 0`). Uses stable sort matching JS `Array.prototype.sort`.
///
/// Output packed `Vec<f64>` of length `5 * N`:
/// `[order_idx[0..N], sorted_t[0..N], cum_n[0..N], cum_c[0..N], cum_w[0..N]]`
#[must_use]
pub fn cumulative_plan_typed(ts: &[f64], cs: &[f64], is_cost: u8) -> Vec<f64> {
    let n = ts.len().min(cs.len());
    if n == 0 {
        return Vec::new();
    }
    let mut order: Vec<usize> = (0..n).collect();
    order.sort_by(|&a, &b| ts[a].total_cmp(&ts[b]));

    let mut out = vec![0.0f64; n * 5];
    let mut cum_c = 0.0f64;
    let cost_basis = is_cost != 0;

    for (i, &orig) in order.iter().enumerate() {
        let c = if cs[orig] > 0.0 { cs[orig] } else { 0.0 };
        let cum_n = (i + 1) as f64;
        cum_c += c;
        let w = if cost_basis { cum_c } else { cum_n };
        out[i] = orig as f64;
        out[n + i] = ts[orig];
        out[2 * n + i] = cum_n;
        out[3 * n + i] = cum_c;
        out[4 * n + i] = w;
    }
    out
}

/// Evaluate Earned Schedule `ES` for a batch of earned values `queries` against a
/// monotonically non-decreasing cumulative plan curve `(curve_t, curve_w)`.
///
/// Uses O(log N) binary search on cost curves and O(1) indexing on count curves.
#[must_use]
pub fn earned_schedule_batch_typed(
    curve_t: &[f64],
    curve_w: &[f64],
    is_cost: u8,
    queries: &[f64],
) -> Vec<f64> {
    let n = curve_t.len().min(curve_w.len());
    let mut out = Vec::with_capacity(queries.len());
    if n == 0 {
        out.resize(queries.len(), 0.0);
        return out;
    }

    let last_w = curve_w[n - 1];
    let last_t = curve_t[n - 1];
    let cost_basis = is_cost != 0;

    for &value in queries {
        if value.is_nan() || value <= 0.0 {
            out.push(0.0);
            continue;
        }
        if value >= last_w {
            out.push(last_t);
            continue;
        }
        if !cost_basis {
            let idx = (value.ceil() as usize).min(n).saturating_sub(1);
            out.push(curve_t[idx]);
            continue;
        }
        // First index k where curve_w[k] >= value
        let k = curve_w[..n].partition_point(|&w| w < value);
        if k >= n {
            out.push(last_t);
            continue;
        }
        let (pt, pw) = if k == 0 {
            (0.0, 0.0)
        } else {
            (curve_t[k - 1], curve_w[k - 1])
        };
        let xw = curve_w[k];
        let xt = curve_t[k];
        if xw == pw {
            out.push(xt);
        } else {
            out.push(pt + ((value - pw) / (xw - pw)) * (xt - pt));
        }
    }

    out
}

/// Bin open activity total float values into the 6 standard Trend/DCMA float bands:
/// `0: <= -1`, `1: <= 0`, `2: <= 10`, `3: <= 20`, `4: <= 44`, `5: > 44`.
#[must_use]
pub fn float_bands_typed(tfs: &[f64]) -> Vec<u32> {
    let mut bands = vec![0u32; 6];
    for &tf in tfs {
        let idx = if tf <= -1.0 {
            0
        } else if tf <= 0.0 {
            1
        } else if tf <= 10.0 {
            2
        } else if tf <= 20.0 {
            3
        } else if tf <= 44.0 {
            4
        } else {
            5
        };
        bands[idx] += 1;
    }
    bands
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn earned_schedule_count_and_cost_match_js() {
        let cp = cumulative_plan_typed(&[20.0, 10.0, 30.0], &[200.0, 100.0, 300.0], 1);
        let n = 3;
        let t = &cp[n..2 * n];
        let w = &cp[4 * n..5 * n];
        assert_eq!(t, &[10.0, 20.0, 30.0]);
        assert_eq!(w, &[100.0, 300.0, 600.0]);

        let es_cost = earned_schedule_batch_typed(t, w, 1, &[0.0, 50.0, 200.0, 600.0, 999.0]);
        assert!((es_cost[0] - 0.0).abs() < 1e-12);
        assert!((es_cost[1] - 5.0).abs() < 1e-12);
        assert!((es_cost[2] - 15.0).abs() < 1e-12);
        assert!((es_cost[3] - 30.0).abs() < 1e-12);
        assert!((es_cost[4] - 30.0).abs() < 1e-12);

        let es_cnt = earned_schedule_batch_typed(t, &[1.0, 2.0, 3.0], 0, &[0.0, 1.0, 2.0, 3.0]);
        assert_eq!(es_cnt, vec![0.0, 10.0, 20.0, 30.0]);
    }

    #[test]
    fn float_bands_bins_six_buckets() {
        let b = float_bands_typed(&[-5.0, -1.0, -0.5, 0.0, 5.0, 10.0, 15.0, 44.0, 45.0, 100.0]);
        assert_eq!(b, vec![2, 2, 2, 1, 1, 2]);
    }
}
