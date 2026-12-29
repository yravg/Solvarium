//! WBS hierarchy rollup aggregation engine (Wave 5).
//!
//! Zero-JSON typed-array entry point matching `app/src/analysis/wbs/wbsRollups.ts`
//! (`computeWbsRollup` and `computeWbsTreeRollups`).

/// JS-compatible `Math.round` (rounds half toward +infinity).
#[inline]
fn js_round(x: f64) -> f64 {
    (x + 0.5).floor()
}

/// Aggregate WBS rollup metrics across `B` WBS buckets in a single flat CSR pass.
///
/// Per-activity inputs (length `N`):
/// - `starts`: early/scheduled start day (`f64::NAN` if unavailable)
/// - `finishes`: early/scheduled finish day (`f64::NAN` if unavailable)
/// - `tfs`: total float (`f64::NAN` if unavailable)
/// - `crits`: `1` if critical, `0` otherwise
/// - `durs`: non-negative activity duration
/// - `pcts`: activity percent complete (`0..=100`)
/// - `costs`: pre-computed activity total cost
///
/// CSR bucket inputs (`B` buckets):
/// - `bucket_offsets`: length `B + 1`
/// - `bucket_acts`: activity indices belonging to each bucket
/// - `idx_before`: optional default-calendar working-day prefix table (empty if no calendar)
/// - `cal_horizon`: default calendar horizon (ignored when `idx_before` is empty)
/// - `phase_costs`: length `B` phase cost per bucket
///
/// Output packed `Vec<f64>` of `11 * B` floats (11 per bucket):
/// `[count, critical_count, start_day_or_nan, finish_day_or_nan, duration_or_nan,
///   pct_complete, act_cost, phase_cost, total_cost, min_tf_or_nan, finish_inclusive_or_nan]`
#[must_use]
#[allow(clippy::too_many_arguments)]
pub fn wbs_rollups_typed(
    starts: &[f64],
    finishes: &[f64],
    tfs: &[f64],
    crits: &[u8],
    durs: &[f64],
    pcts: &[f64],
    costs: &[f64],
    bucket_offsets: &[u32],
    bucket_acts: &[u32],
    idx_before: &[i32],
    cal_horizon: i32,
    phase_costs: &[f64],
) -> Vec<f64> {
    if bucket_offsets.len() < 2 {
        return Vec::new();
    }
    let b_count = bucket_offsets.len() - 1;
    let n_acts = starts
        .len()
        .min(finishes.len())
        .min(tfs.len())
        .min(crits.len())
        .min(durs.len())
        .min(pcts.len())
        .min(costs.len());

    let mut out = vec![0.0f64; b_count * 11];
    let has_cal = !idx_before.is_empty() && cal_horizon >= 0;

    for b in 0..b_count {
        let lo = bucket_offsets[b] as usize;
        let hi = (bucket_offsets[b + 1] as usize).min(bucket_acts.len());
        let count = hi.saturating_sub(lo);

        let mut start_day = f64::NAN;
        let mut finish_day = f64::NAN;
        let mut min_tf = f64::NAN;
        let mut critical_count: u32 = 0;
        let mut act_cost = 0.0f64;
        let mut weight_sum = 0.0f64;
        let mut weighted_pct = 0.0f64;
        let mut unweighted_pct = 0.0f64;

        for &raw_idx in &bucket_acts[lo..hi] {
            let idx = raw_idx as usize;
            if idx >= n_acts {
                continue;
            }
            let s = starts[idx];
            let f = finishes[idx];
            if !s.is_nan() && (start_day.is_nan() || s < start_day) {
                start_day = s;
            }
            if !f.is_nan() && (finish_day.is_nan() || f > finish_day) {
                finish_day = f;
            }
            let tf = tfs[idx];
            if !tf.is_nan() && (min_tf.is_nan() || tf < min_tf) {
                min_tf = tf;
            }
            if crits[idx] != 0 {
                critical_count += 1;
            }
            act_cost += costs[idx];
            let dur = durs[idx];
            let pct = pcts[idx];
            unweighted_pct += pct;
            if dur > 0.0 {
                weight_sum += dur;
                weighted_pct += dur * pct;
            }
        }

        let duration = if !start_day.is_nan() && !finish_day.is_nan() {
            if has_cal {
                let max_idx = (cal_horizon + 1).max(0) as usize;
                let s_idx = (js_round(start_day) as i64).clamp(0, max_idx as i64) as usize;
                let f_idx = (js_round(finish_day) as i64).clamp(0, max_idx as i64) as usize;
                let f_val = idx_before.get(f_idx).copied().unwrap_or(0);
                let s_val = idx_before.get(s_idx).copied().unwrap_or(0);
                (f_val - s_val).max(0) as f64
            } else {
                js_round(finish_day - start_day).max(0.0)
            }
        } else {
            f64::NAN
        };

        let pct_complete = if count == 0 {
            0.0
        } else if weight_sum > 0.0 {
            js_round((weighted_pct / weight_sum) * 10.0) / 10.0
        } else {
            js_round((unweighted_pct / (count as f64)) * 10.0) / 10.0
        };

        let phase_cost = phase_costs.get(b).copied().unwrap_or(0.0);
        let phase_cost = if phase_cost.is_finite() {
            phase_cost
        } else {
            0.0
        };
        let finish_inclusive =
            if !finish_day.is_nan() && !start_day.is_nan() && finish_day > start_day {
                finish_day - 1.0
            } else {
                finish_day
            };

        let act_cost_r = js_round(act_cost * 100.0) / 100.0;
        let phase_cost_r = js_round(phase_cost * 100.0) / 100.0;
        let total_cost_r = js_round((act_cost + phase_cost) * 100.0) / 100.0;
        let min_tf_r = if min_tf.is_nan() {
            f64::NAN
        } else {
            js_round(min_tf * 10.0) / 10.0
        };

        let base = b * 11;
        out[base] = count as f64;
        out[base + 1] = critical_count as f64;
        out[base + 2] = start_day;
        out[base + 3] = finish_day;
        out[base + 4] = duration;
        out[base + 5] = pct_complete;
        out[base + 6] = act_cost_r;
        out[base + 7] = phase_cost_r;
        out[base + 8] = total_cost_r;
        out[base + 9] = min_tf_r;
        out[base + 10] = finish_inclusive;
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wbs_rollups_aggregates_buckets_accurately() {
        let starts = [0.0, 5.0, 10.0];
        let finishes = [5.0, 15.0, 18.0];
        let tfs = [0.0, 3.0, -2.0];
        let crits = [1, 0, 1];
        let durs = [5.0, 10.0, 8.0];
        let pcts = [100.0, 50.0, 0.0];
        let costs = [1000.0, 2000.0, 500.0];
        // Bucket 0: all 3 acts; Bucket 1: act 1 & 2
        let out = wbs_rollups_typed(
            &starts,
            &finishes,
            &tfs,
            &crits,
            &durs,
            &pcts,
            &costs,
            &[0, 3, 5],
            &[0, 1, 2, 1, 2],
            &[],
            0,
            &[250.0, 0.0],
        );
        assert_eq!(out[0], 3.0); // count
        assert_eq!(out[1], 2.0); // criticalCount
        assert_eq!(out[2], 0.0); // startDay
        assert_eq!(out[3], 18.0); // finishDay
        assert_eq!(out[4], 18.0); // duration
        // weighted pct: (5*100 + 10*50 + 8*0) / 23 = 1000/23 = 43.478 -> 43.5
        assert_eq!(out[5], 43.5);
        assert_eq!(out[6], 3500.0);
        assert_eq!(out[7], 250.0);
        assert_eq!(out[8], 3750.0);
        assert_eq!(out[9], -2.0);
        assert_eq!(out[10], 17.0);
    }
}
