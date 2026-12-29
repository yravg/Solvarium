//! Value-Based Planning Monte Carlo distribution & joint-value aggregator
//! (`app/src/analysis/value/valueFunction.js` — `evaluateValueDistribution`).

/// Exact JS `Math.round(n * 100) / 100` semantics (round half toward +infinity).
#[inline]
fn round2(n: f64) -> f64 {
    if !n.is_finite() {
        return 0.0;
    }
    (n * 100.0 + 0.5).floor() / 100.0
}

#[inline]
fn pct_at(sorted: &[f64], q: f64) -> f64 {
    if sorted.is_empty() {
        return 0.0;
    }
    let idx = ((sorted.len() as f64 * q).floor() as isize)
        .max(0)
        .min((sorted.len() - 1) as isize) as usize;
    sorted[idx]
}

/// Evaluates the joint value distribution, percentiles, target hit count, and
/// histogram bins across all simulated finish working-day samples.
///
/// `params` (12 elements):
/// `[base_revenue_npv, daily_indirect_cost, extra_direct_cost, idle_cost,
///   early_bonus_per_day, ld_per_day, has_ld_cap, ld_cap,
///   value_per_day, risk_lambda, baseline_wd, target_wd]`
///
/// Output layout:
/// `[expected_v, p50_v, p80_v, p20_v, p50_wd, p80_wd, hit_target, min_v, max_v, bin_count, ...bin_counts]`
pub fn value_dist_samples_typed(finishes: &[f64], params: &[f64], bin_count: usize) -> Vec<f64> {
    let bins_n = bin_count.max(1);
    if finishes.is_empty() || params.len() < 12 {
        let mut out = vec![0.0; 10 + bins_n];
        out[9] = bins_n as f64;
        return out;
    }

    let base_revenue_npv = params[0];
    let daily_indirect_cost = params[1];
    let extra_direct_cost = params[2];
    let idle_cost = params[3];
    let early_bonus_per_day = params[4];
    let ld_per_day = params[5];
    let has_ld_cap = params[6] != 0.0;
    let ld_cap = params[7];
    let value_per_day = params[8];
    let risk_lambda = params[9];
    let baseline_wd = params[10];
    let target_wd = params[11];

    let n = finishes.len();
    let mut sv = Vec::with_capacity(n);
    let mut sf = Vec::with_capacity(n);
    let mut hit_target = 0usize;
    let mut sum_v = 0.0f64;

    for &sim_fin in finishes {
        if sim_fin <= target_wd + 1e-9 {
            hit_target += 1;
        }
        let late_wd = (sim_fin - target_wd).max(0.0);
        let early_wd = (target_wd - sim_fin).max(0.0);
        let cod_delta_wd = baseline_wd - sim_fin;
        let indirect_cost = sim_fin * daily_indirect_cost;
        let raw_ld = late_wd * ld_per_day;
        let ld_exposure = if has_ld_cap && ld_cap.is_finite() {
            ld_cap.min(raw_ld)
        } else {
            raw_ld
        };
        let early_bonus = early_wd * early_bonus_per_day;
        let tail_var_days =
            round2((target_wd - baseline_wd) * 0.45 + (sim_fin - baseline_wd).max(0.0) * 0.35)
                .max(0.0);
        let risk_penalty = risk_lambda * tail_var_days;
        let joint_val = round2(
            base_revenue_npv - extra_direct_cost - indirect_cost - idle_cost + early_bonus
                - ld_exposure
                + cod_delta_wd * value_per_day
                - risk_penalty,
        );
        sv.push(joint_val);
        sf.push(sim_fin);
        sum_v += joint_val;
    }

    sv.sort_unstable_by(f64::total_cmp);
    sf.sort_unstable_by(f64::total_cmp);

    let expected_v = round2(sum_v / n as f64);
    let p50_v = round2(pct_at(&sv, 0.5));
    let p80_v = round2(pct_at(&sv, 0.2));
    let p20_v = round2(pct_at(&sv, 0.8));
    let p50_wd = round2(pct_at(&sf, 0.5));
    let p80_wd = round2(pct_at(&sf, 0.8));

    let min_v = sv[0];
    let max_v = sv[n - 1];
    let span = (max_v - min_v).max(1.0);
    let mut counts = vec![0usize; bins_n];
    for &v in &sv {
        let idx = if max_v == min_v {
            0
        } else {
            ((((v - min_v) / span) * bins_n as f64).floor() as usize).min(bins_n - 1)
        };
        counts[idx] += 1;
    }

    let mut out = Vec::with_capacity(10 + bins_n);
    out.extend_from_slice(&[
        expected_v,
        p50_v,
        p80_v,
        p20_v,
        p50_wd,
        p80_wd,
        hit_target as f64,
        min_v,
        max_v,
        bins_n as f64,
    ]);
    for c in counts {
        out.push(c as f64);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn value_dist_computes_joint_value_and_histogram() {
        let finishes = [95.0, 100.0, 105.0, 110.0];
        let params = [
            1_000_000.0, // baseRevenueNpv
            1_000.0,     // dailyIndirectCost
            0.0,         // extraDirectCost
            0.0,         // idleCost
            500.0,       // earlyBonusPerDay
            2_000.0,     // ldPerDay
            0.0,         // hasLdCap
            0.0,         // ldCap
            5_000.0,     // valuePerDay
            100.0,       // riskLambda
            100.0,       // baselineWd
            102.0,       // targetWd
        ];
        let out = value_dist_samples_typed(&finishes, &params, 12);
        assert_eq!(out.len(), 22);
        assert_eq!(out[6], 2.0); // 95 and 100 <= 102
        let bin_sum: f64 = out[10..].iter().sum();
        assert_eq!(bin_sum, 4.0);
    }
}
