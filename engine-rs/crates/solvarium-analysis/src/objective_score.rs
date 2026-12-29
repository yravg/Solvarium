//! Multi-objective schedule scoring & mobilisation counter (Wave 11: `analysis/optimize/objective.ts`).

/// Counts per-resource mobilisation events across `0..stride` (where `stride = makespan + 1`).
/// A resource idle for more than `gap` consecutive days that resumes usage counts as one mobilisation.
/// Returns `[total_events, by_res[0], ..., by_res[n_res - 1]]`.
pub fn objective_mobilisation_typed(
    usage_flat: &[f64],
    stride: u32,
    n_res: u32,
    gap: u32,
) -> Vec<u32> {
    let s = stride as usize;
    let nr = n_res as usize;
    let mut out = vec![0u32; nr + 1];
    if s == 0 || nr == 0 {
        return out;
    }
    let mut total = 0u32;
    for r in 0..nr {
        let base = r * s;
        if base >= usage_flat.len() {
            break;
        }
        let end = (base + s).min(usage_flat.len());
        let mut count = 0u32;
        let mut idle = gap.saturating_add(1);
        for &u in &usage_flat[base..end] {
            if u > 0.0 {
                if idle > gap {
                    count += 1;
                }
                idle = 0;
            } else {
                idle = idle.saturating_add(1);
            }
        }
        out[r + 1] = count;
        total += count;
    }
    out[0] = total;
    out
}

/// Evaluates ALICE ranked objective metrics (`crews`, `compact`) and milestone penalty curves.
/// Returns `[crews, compact, ms_total, ms_val[0], ..., ms_val[n_ms - 1]]`.
#[allow(clippy::too_many_arguments)]
pub fn objective_rank_metrics_typed(
    usage_flat: &[f64],
    stride: u32,
    n_res: u32,
    act_wbs: &[i32],
    act_s: &[f64],
    act_f: &[f64],
    n_wbs: u32,
    ms_f: &[f64],
    ms_target: &[f64],
    ms_early: &[f64],
    ms_late: &[f64],
) -> Vec<f64> {
    let s = stride as usize;
    let nr = n_res as usize;
    let mut crews = 0.0f64;
    if s > 0 {
        for r in 0..nr {
            let base = r * s;
            if base >= usage_flat.len() {
                break;
            }
            let end = (base + s).min(usage_flat.len());
            let mut peak = 0.0f64;
            for &u in &usage_flat[base..end] {
                if u > peak {
                    peak = u;
                }
            }
            crews += peak;
        }
    }

    let nw = n_wbs as usize;
    let mut compact = 0.0f64;
    if nw > 0 {
        let mut w_min = vec![f64::INFINITY; nw];
        let mut w_max = vec![f64::NEG_INFINITY; nw];
        let mut w_seen = vec![false; nw];
        let n_act = act_wbs.len().min(act_s.len()).min(act_f.len());
        for i in 0..n_act {
            let w = act_wbs[i];
            if w < 0 || (w as usize) >= nw {
                continue;
            }
            let si = act_s[i];
            let fi = act_f[i];
            if si.is_nan() || fi.is_nan() {
                continue;
            }
            let idx = w as usize;
            if si < w_min[idx] {
                w_min[idx] = si;
            }
            if fi > w_max[idx] {
                w_max[idx] = fi;
            }
            w_seen[idx] = true;
        }
        for i in 0..nw {
            if w_seen[i] {
                compact += w_max[i] - w_min[i];
            }
        }
    }

    let n_ms = ms_f
        .len()
        .min(ms_target.len())
        .min(ms_early.len())
        .min(ms_late.len());
    let mut out = Vec::with_capacity(3 + n_ms);
    out.push(crews);
    out.push(compact);
    out.push(0.0);
    let mut ms_total = 0.0f64;
    for i in 0..n_ms {
        let f = ms_f[i];
        let t = ms_target[i];
        let val = if f.is_nan() {
            f64::NAN
        } else if f > t {
            (f - t) * ms_late[i]
        } else {
            (t - f) * ms_early[i]
        };
        if !val.is_nan() {
            ms_total += val;
        }
        out.push(val);
    }
    out[2] = ms_total;
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_mobilisation_counts_gaps() {
        let usage = [
            1.0, 1.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 2.0, 2.0, 0.0, 0.0, 0.0, 0.0,
            0.0, 0.0, 0.0,
        ];
        let res = objective_mobilisation_typed(&usage, 10, 2, 2);
        assert_eq!(res, vec![3, 2, 1]);
    }

    #[test]
    fn test_rank_metrics() {
        let usage = [0.0, 3.0, 2.0, 1.0, 5.0, 0.0];
        let res = objective_rank_metrics_typed(
            &usage,
            3,
            2,
            &[0, 0, 1],
            &[2.0, 5.0, 1.0],
            &[6.0, 10.0, 4.0],
            2,
            &[12.0, 8.0],
            &[10.0, 10.0],
            &[-1.0, -2.0],
            &[5.0, 4.0],
        );
        assert_eq!(res[0], 8.0);
        assert_eq!(res[1], 11.0);
        assert_eq!(res[2], 6.0);
        assert_eq!(res[3], 10.0);
        assert_eq!(res[4], -4.0);
    }
}
