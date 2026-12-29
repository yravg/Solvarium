//! Wave 15: Spider Schedule Optimization & Feasibility Verifier kernels (`analysis/parity/spiderOptimize.ts`).
//!
//! Zero-JSON typed-slice kernels for:
//! - `spider_optimize_verify_occ_typed`: sweep-line capacity overload verification across all resources
//! - `spider_optimize_score_typed`: exact schedule score (`units + (sum_fin / n_real) / (units + 1) * 1e-3`)

/// Sweep-line resource capacity verifier matching `verifySpiderSchedule` in `spiderOptimize.ts`.
///
/// - `res_seg_off`: length `n_res + 1` offsets into `seg_s`, `seg_e`, `seg_u`, `seg_task`
/// - `res_av_off`: length `n_res + 1` offsets into `av_s`, `av_f`, `av_cap`
/// - `res_cap`: length `n_res` base capacity per resource
/// - `res_use`: length `n_res` (`0` = skip, `1` = check)
///
/// Output layout: `[n_violations, res_idx_0, load_0, cap_0, at_t_0, ...]`.
#[allow(clippy::too_many_arguments)]
pub fn spider_optimize_verify_occ_typed(
    res_seg_off: &[u32],
    seg_s: &[f64],
    seg_e: &[f64],
    seg_u: &[f64],
    res_av_off: &[u32],
    av_s: &[f64],
    av_f: &[f64],
    av_cap: &[f64],
    res_cap: &[f64],
    res_use: &[u8],
) -> Vec<f64> {
    let n_res = res_cap
        .len()
        .min(res_use.len())
        .min(res_seg_off.len().saturating_sub(1))
        .min(res_av_off.len().saturating_sub(1));

    let mut violations: Vec<[f64; 4]> = Vec::new();
    let mut pts: Vec<f64> = Vec::new();

    for ri in 0..n_res {
        if res_use[ri] == 0 {
            continue;
        }
        let s_st = res_seg_off[ri] as usize;
        let s_en = (res_seg_off[ri + 1] as usize)
            .min(seg_s.len())
            .min(seg_e.len())
            .min(seg_u.len());
        let a_st = res_av_off[ri] as usize;
        let a_en = (res_av_off[ri + 1] as usize)
            .min(av_s.len())
            .min(av_f.len())
            .min(av_cap.len());
        if s_st >= s_en {
            continue;
        }

        pts.clear();
        for k in s_st..s_en {
            pts.push(seg_s[k]);
            pts.push(seg_e[k]);
        }
        for k in a_st..a_en {
            pts.push(av_s[k]);
            pts.push(av_f[k]);
        }
        pts.sort_by(|a, b| a.total_cmp(b));
        pts.dedup();

        let base_cap = res_cap[ri];
        for k in 0..pts.len().saturating_sub(1) {
            let l = pts[k];
            let r = pts[k + 1];
            if l >= r {
                continue;
            }
            let mut load = 0.0;
            for si in s_st..s_en {
                if seg_s[si] < r && seg_e[si] > l {
                    load += seg_u[si];
                }
            }
            let mut cap = base_cap;
            for ai in a_st..a_en {
                if av_s[ai] <= l && l < av_f[ai] {
                    cap = av_cap[ai];
                }
            }
            if load > cap + 1e-9 {
                violations.push([ri as f64, load, cap, l]);
                break;
            }
        }
    }

    let mut out = Vec::with_capacity(1 + violations.len() * 4);
    out.push(violations.len() as f64);
    for v in violations {
        out.extend_from_slice(&v);
    }
    out
}

/// Compute `spiderOptimize` objective score for a batch of candidate schedules.
pub fn spider_optimize_score_typed(units: &[f64], sum_fin: &[f64], n_real: u32) -> Vec<f64> {
    let n = units.len().min(sum_fin.len());
    let nr = (n_real.max(1)) as f64;
    let mut out = Vec::with_capacity(n);
    for i in 0..n {
        let u = units[i];
        out.push(u + (sum_fin[i] / nr) / (u + 1.0) * 1e-3);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn verify_occ_detects_overload() {
        let out = spider_optimize_verify_occ_typed(
            &[0, 2],
            &[0.0, 5.0],
            &[10.0, 15.0],
            &[2.0, 2.0],
            &[0, 0],
            &[],
            &[],
            &[],
            &[3.0],
            &[1],
        );
        assert_eq!(out, vec![1.0, 0.0, 4.0, 3.0, 5.0]);
    }
}
