//! Wave 14 #16: `analysis/optimize/solutionMetrics.ts` — batch solution resource cost/utilization & critical ratio aggregation.

/// Aggregate resource cost, idle cost, utilization, and critical ratio across `m` solutions.
/// `res_off`: length `m + 1` offsets into `is_lab`, `direct`, `idle`, `util`, `busy_ud`.
/// Output: `m * 4` f64s: `[direct_sum, idle_sum, utilization, critical_ratio]` per solution.
#[allow(clippy::too_many_arguments)]
pub fn solution_metrics_batch_typed(
    res_off: &[u32],
    is_lab: &[u8],
    direct: &[f64],
    idle: &[f64],
    util: &[f64],
    busy_ud: &[f64],
    n_acts: &[u32],
    n_crit: &[u32],
    cpm_ok: &[u8],
) -> Vec<f64> {
    let m = res_off.len().saturating_sub(1);
    let mut out = vec![0.0_f64; m * 4];

    for i in 0..m {
        let s = res_off[i] as usize;
        let e = (res_off[i + 1] as usize).min(direct.len());
        let mut busy = 0.0_f64;
        let mut held = 0.0_f64;
        let mut dir_sum = 0.0_f64;
        let mut idle_sum = 0.0_f64;
        for j in s..e {
            if is_lab[j] != 0 {
                continue;
            }
            dir_sum += direct[j];
            idle_sum += idle[j];
            let u = util[j];
            if u > 0.0 {
                let b = busy_ud[j];
                busy += b;
                held += b / u;
            }
        }
        let util_out = if held != 0.0 { busy / held } else { 0.0 };
        let acts = n_acts.get(i).copied().unwrap_or(0);
        let crit_ratio = if acts > 0 && cpm_ok.get(i).copied().unwrap_or(0) != 0 {
            (n_crit.get(i).copied().unwrap_or(0) as f64) / (acts as f64)
        } else {
            0.0
        };
        out[i * 4] = dir_sum;
        out[i * 4 + 1] = idle_sum;
        out[i * 4 + 2] = util_out;
        out[i * 4 + 3] = crit_ratio;
    }

    out
}
