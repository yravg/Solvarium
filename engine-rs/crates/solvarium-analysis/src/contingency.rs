//! Schedule Contingency Analytics (`app/src/analysis/risk/contingency.ts`).
//!
//! Zero-JSON typed-array kernel for `schedule_contingency_typed`: computes pre-mitigation and
//! optional post-mitigation percentile target days, working-day buffers, and mitigation savings.

#[inline]
fn pct_sorted(sorted: &[f64], q: f64) -> f64 {
    if sorted.is_empty() {
        return f64::NAN;
    }
    let raw = (q * sorted.len() as f64).ceil() as isize - 1;
    let idx = raw.clamp(0, sorted.len() as isize - 1) as usize;
    sorted[idx]
}

#[inline]
fn wd_at(wd_idx: &[i32], day: f64) -> f64 {
    if wd_idx.is_empty() {
        return 0.0;
    }
    let idx = (day as isize).clamp(0, wd_idx.len() as isize - 1) as usize;
    wd_idx[idx] as f64
}

/// Compute schedule contingency summary for pre-mitigation (and optional post-mitigation) runs.
/// Returns 12 floats:
/// `[hasResult, detDay, targetDay, detWd, targetWd, bufferWd, signedBufferWd,
///   hasPost, postTargetDay, postTargetWd, postBufferWd, mitigationSavedWd]`
pub fn schedule_contingency_typed(
    finish0: &[f64],
    wd_idx: &[i32],
    det_day: f64,
    p_level: f64,
    post_finish0: &[f64],
    post_wd_idx: &[i32],
) -> Vec<f64> {
    if finish0.is_empty() || wd_idx.is_empty() || !det_day.is_finite() {
        return vec![0.0; 12];
    }
    let mut s = finish0.to_vec();
    s.sort_unstable_by(|a, b| a.total_cmp(b));
    let q = (p_level / 100.0).clamp(0.01, 0.99);
    let target_day = pct_sorted(&s, q);
    if !target_day.is_finite() {
        return vec![0.0; 12];
    }
    let det_wd = wd_at(wd_idx, det_day);
    let target_wd = wd_at(wd_idx, target_day);
    let signed_buffer_wd = target_wd - det_wd;
    let buffer_wd = signed_buffer_wd.max(0.0);

    let mut has_post = 0.0;
    let mut post_target_day = f64::NAN;
    let mut post_target_wd = f64::NAN;
    let mut post_buffer_wd = f64::NAN;
    let mut mitigation_saved_wd = f64::NAN;

    if !post_finish0.is_empty() && !post_wd_idx.is_empty() {
        let mut sp = post_finish0.to_vec();
        sp.sort_unstable_by(|a, b| a.total_cmp(b));
        let p_day = pct_sorted(&sp, q);
        if p_day.is_finite() {
            let p_wd = wd_at(post_wd_idx, p_day);
            has_post = 1.0;
            post_target_day = p_day;
            post_target_wd = p_wd;
            post_buffer_wd = (p_wd - det_wd).max(0.0);
            mitigation_saved_wd = target_wd - p_wd;
        }
    }

    vec![
        1.0,
        det_day,
        target_day,
        det_wd,
        target_wd,
        buffer_wd,
        signed_buffer_wd,
        has_post,
        post_target_day,
        post_target_wd,
        post_buffer_wd,
        mitigation_saved_wd,
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn contingency_pre_and_post() {
        let wd: Vec<i32> = (0..300).map(|i| (i * 5) / 7).collect();
        let pre: Vec<f64> = (100..200).map(|i| i as f64).collect();
        let post: Vec<f64> = (90..190).map(|i| i as f64).collect();
        let r = schedule_contingency_typed(&pre, &wd, 120.0, 80.0, &post, &wd);
        assert_eq!(r[0], 1.0);
        assert_eq!(r[2], 179.0);
        assert_eq!(r[7], 1.0);
        assert_eq!(r[8], 169.0);
        assert!(r[11] > 0.0);
    }
}
