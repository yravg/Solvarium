//! Spider RSC Monte Carlo sampler duration scaling & day mapping (`app/src/analysis/risk/spiderSampler.ts`).

const DAY_MS: f64 = 86_400_000.0;

/// Scales base Spider task durations: `round(base_dur[i] * sampled_wd[i] / planned_wd[i])`.
/// When `planned_wd[i] <= 0` or `sampled_wd[i]` is `NaN`, returns `NaN`.
pub fn risk_spider_scale_durs_typed(
    base_dur: &[f64],
    planned_wd: &[f64],
    sampled_wd: &[f64],
) -> Vec<f64> {
    let n = base_dur.len().min(planned_wd.len()).min(sampled_wd.len());
    let mut out = Vec::with_capacity(n);
    for i in 0..n {
        let b = planned_wd[i];
        let w = sampled_wd[i];
        if b > 0.0 && w.is_finite() {
            out.push((base_dur[i] * w / b).round());
        } else {
            out.push(f64::NAN);
        }
    }
    out
}

/// Maps Spider millisecond start/finish & float to day-grid `[S_day, F_day, is_crit]` per task.
/// `S = floor((s - day0) / 86400000)`, `F = max(S, ceil((f - day0) / 86400000))`,
/// `is_crit = (tf <= 0 && !is_complete) ? 1.0 : 0.0`.
pub fn risk_spider_map_days_typed(
    day0_ms: f64,
    res_s: &[f64],
    res_f: &[f64],
    tf: &[f64],
    is_complete: &[u8],
) -> Vec<f64> {
    let n = res_s.len().min(res_f.len()).min(is_complete.len());
    let mut out = Vec::with_capacity(n * 3);
    for i in 0..n {
        let s = ((res_s[i] - day0_ms) / DAY_MS).floor();
        let f = (((res_f[i] - day0_ms) / DAY_MS).ceil()).max(s);
        let t = tf.get(i).copied().unwrap_or(f64::NAN);
        let crit = if t.is_finite() && t <= 0.0 && is_complete[i] == 0 {
            1.0
        } else {
            0.0
        };
        out.push(s);
        out.push(f);
        out.push(crit);
    }
    out
}
