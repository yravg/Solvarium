//! Project-level Spider quantities kernels (`app/src/analysis/parity/spiderProject.ts`).

/// Computes Spider project duration in hours as the union of working intervals across all tasks.
/// `es[i]` / `ef[i]` may be `NaN` when absent.
/// `cal_off[c]..cal_off[c+1]` slices `cal_starts` and `cal_ends` for calendar `c`.
pub fn parity_spider_project_duration_typed(
    task_cal: &[u32],
    es: &[f64],
    ef: &[f64],
    cal_off: &[u32],
    cal_starts: &[f64],
    cal_ends: &[f64],
) -> f64 {
    let n = task_cal.len().min(es.len()).min(ef.len());
    let mut segs: Vec<(f64, f64)> = Vec::with_capacity(n * 2);

    for i in 0..n {
        let s = es[i];
        let f = ef[i];
        if !s.is_finite() || !f.is_finite() || f <= s {
            continue;
        }
        let cid = task_cal[i] as usize;
        if cid + 1 >= cal_off.len() {
            continue;
        }
        let c0 = cal_off[cid] as usize;
        let c1 = (cal_off[cid + 1] as usize)
            .min(cal_starts.len())
            .min(cal_ends.len());
        if c1 <= c0 {
            continue;
        }
        let starts = &cal_starts[c0..c1];
        let ends = &cal_ends[c0..c1];
        // bisectRight(starts, s)
        let mut lo = 0usize;
        let mut hi = starts.len();
        while lo < hi {
            let m = (lo + hi) >> 1;
            if starts[m] <= s {
                lo = m + 1;
            } else {
                hi = m;
            }
        }
        let mut k = lo.saturating_sub(1);
        while k < starts.len() && starts[k] < f {
            let a = starts[k].max(s);
            let b = ends[k].min(f);
            if b > a {
                segs.push((a, b));
            }
            k += 1;
        }
    }

    if segs.is_empty() {
        return 0.0;
    }
    segs.sort_unstable_by(|p, q| p.0.total_cmp(&q.0));
    let mut tot = 0.0f64;
    let mut cur_a = segs[0].0;
    let mut cur_b = segs[0].1;
    for &(a, b) in &segs[1..] {
        if a <= cur_b {
            if b > cur_b {
                cur_b = b;
            }
        } else {
            tot += cur_b - cur_a;
            cur_a = a;
            cur_b = b;
        }
    }
    tot += cur_b - cur_a;
    tot / 3_600_000.0
}

/// Computes finish float `lf_idx[i] - ef_idx[i]` (`NaN` when either is `NaN`).
pub fn parity_spider_finish_float_typed(ef_idx: &[f64], lf_idx: &[f64]) -> Vec<f64> {
    let n = ef_idx.len().min(lf_idx.len());
    let mut out = Vec::with_capacity(n);
    for i in 0..n {
        let e = ef_idx[i];
        let l = lf_idx[i];
        if e.is_finite() && l.is_finite() {
            out.push(l - e);
        } else {
            out.push(f64::NAN);
        }
    }
    out
}

/// Sums finite cost plans and compares against `exported` (`NaN` when absent).
/// Returns `[sum, match_flag (1.0 or 0.0)]`.
pub fn parity_spider_cost_rollup_typed(plans: &[f64], exported: f64) -> Vec<f64> {
    let mut sum = 0.0f64;
    for &v in plans {
        if v.is_finite() {
            sum += v;
        }
    }
    let matched =
        if exported.is_finite() && (sum - exported).abs() <= (exported.abs() * 1e-9).max(0.005) {
            1.0
        } else {
            0.0
        };
    vec![sum, matched]
}
