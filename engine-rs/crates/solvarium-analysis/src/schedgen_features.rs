//! Zero-JSON typed-buffer SchedGen Feature Extraction & Realism Duration-Fit engine
//! (Wave 8: `app/src/schedgen/learn/features.ts` & `app/src/schedgen/eval/realism.ts`).

/// Computes SchedGen network resource-demand smoothness, critical share, and median float ratio
/// in a single tight pass.
///
/// Output: `[smooth, crit_share, float_ratio, med_tf]` (`NaN` where undefined).
pub fn schedgen_net_metrics_typed(
    durs: &[f64],
    req_totals: &[f64],
    es: &[i32],
    ef: &[i32],
    tfs: &[f64],
    crit_flags: &[u8],
    makespan: i32,
) -> Vec<f64> {
    let n = durs
        .len()
        .min(req_totals.len())
        .min(es.len())
        .min(ef.len())
        .min(tfs.len())
        .min(crit_flags.len());

    let mut real_count = 0usize;
    let mut crit_count = 0usize;
    let mut finite_tfs: Vec<f64> = Vec::with_capacity(n);

    for i in 0..n {
        if durs[i] > 0.0 {
            real_count += 1;
            if crit_flags[i] != 0 {
                crit_count += 1;
            }
            let tf = tfs[i];
            if tf.is_finite() {
                finite_tfs.push(tf);
            }
        }
    }

    let crit_share = if real_count > 0 {
        crit_count as f64 / real_count as f64
    } else {
        f64::NAN
    };

    let med_tf = if finite_tfs.is_empty() {
        f64::NAN
    } else {
        finite_tfs.sort_by(|a, b| a.total_cmp(b));
        let m = finite_tfs.len() >> 1;
        if finite_tfs.len() % 2 == 1 {
            finite_tfs[m]
        } else {
            (finite_tfs[m - 1] + finite_tfs[m]) / 2.0
        }
    };

    let float_ratio = if !med_tf.is_nan() && makespan > 0 {
        med_tf / makespan as f64
    } else {
        f64::NAN
    };

    let smooth = if makespan > 1 {
        let len = (makespan as usize) + 1;
        let mut d = vec![0.0_f64; len];
        for i in 0..n {
            if durs[i] <= 0.0 || durs[i].is_nan() {
                continue;
            }
            let req = req_totals[i];
            if req <= 0.0 || req.is_nan() {
                continue;
            }
            let s = es[i].max(0) as usize;
            let e = ef[i].min(makespan + 1).max(0) as usize;
            if e > s {
                for slot in &mut d[s..e] {
                    *slot += req;
                }
            }
        }
        let mut ch = 0.0_f64;
        let mut tot = 0.0_f64;
        for t in 1..len {
            ch += (d[t] - d[t - 1]).abs();
            tot += d[t];
        }
        if tot > 0.0 {
            ch / (tot / len as f64) / len as f64
        } else {
            f64::NAN
        }
    } else {
        f64::NAN
    };

    vec![smooth, crit_share, float_ratio, med_tf]
}

/// Computes SchedGen realism Gaussian log-normal duration fit across work types.
///
/// `type_ids[i]` indexes into `0..ref_durs.len()`.
/// Output: `[dur_fit_score, ds, dw]` (`dur_fit_score == NaN` when `dw == 0`).
pub fn schedgen_realism_dur_fit_typed(
    type_ids: &[i32],
    durs: &[f64],
    ref_durs: &[f64],
    ref_sigs: &[f64],
    ref_ns: &[i32],
) -> Vec<f64> {
    let n = type_ids.len().min(durs.len());
    let num_types = ref_durs.len().min(ref_sigs.len()).min(ref_ns.len());
    let mut groups: Vec<Vec<f64>> = vec![Vec::new(); num_types];

    for i in 0..n {
        let tid = type_ids[i];
        let d = durs[i];
        if tid >= 0 && (tid as usize) < num_types && d > 0.0 {
            groups[tid as usize].push(d);
        }
    }

    let mut ds = 0.0_f64;
    let mut dw = 0.0_f64;
    for t in 0..num_types {
        let g = &mut groups[t];
        if g.is_empty() || ref_ns[t] < 2 || ref_durs[t] <= 0.0 || ref_durs[t].is_nan() {
            continue;
        }
        g.sort_by(|a, b| a.total_cmp(b));
        let med = g[g.len() >> 1];
        let sd = if ref_sigs[t].is_finite() {
            ref_sigs[t]
        } else {
            0.0
        };
        let denom = sd.max(0.35);
        let z = (med.ln() - ref_durs[t].ln()) / denom;
        let score = (-0.5 * z * z).exp();
        let w = g.len() as f64;
        ds += score * w;
        dw += w;
    }

    let fit = if dw > 0.0 { ds / dw } else { f64::NAN };
    vec![fit, ds, dw]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn net_metrics_and_realism_fit() {
        let durs = [5.0, 5.0, 0.0];
        let reqs = [2.0, 4.0, 0.0];
        let es = [0, 5, 10];
        let ef = [5, 10, 10];
        let tfs = [0.0, 2.0, 0.0];
        let crits = [1u8, 0u8, 1u8];
        let res = schedgen_net_metrics_typed(&durs, &reqs, &es, &ef, &tfs, &crits, 10);
        assert!(res[0].is_finite());
        assert!((res[1] - 0.5).abs() < 1e-12); // crit_share = 1/2
        assert!((res[2] - 0.1).abs() < 1e-12); // med_tf = 1.0, floatRatio = 0.1

        let fit = schedgen_realism_dur_fit_typed(
            &[0, 0, 0, 1, 1],
            &[10.0, 10.0, 10.0, 20.0, 20.0],
            &[10.0, 20.0],
            &[0.5, 0.5],
            &[5, 5],
        );
        assert!((fit[0] - 1.0).abs() < 1e-12);
        assert_eq!(fit[2], 5.0);
    }
}
