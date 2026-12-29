//! Wave 14 #13: `analysis/gantt/interrupt.ts` — activity interruption stage checks, lag gaps & merge detection.

/// Batch evaluate interruption stage checks, work durations, lag gaps, and pixel-merge flags across activities.
/// Output: `n * 5` f64s:
///   for each activity i: `[stage_count, pct_sum, stage_ok (0/1), merged (0/1), active_lag_count]`
///   followed by `total_stages` f64s of `workD = work_dur[i] * stage_pct[k] / 100.0`.
#[allow(clippy::too_many_arguments)]
pub fn gantt_interrupt_batch_typed(
    stage_off: &[u32],
    stage_pct: &[f64],
    piece_s: &[f64],
    piece_f: &[f64],
    pause_off: &[u32],
    pause_x0: &[f64],
    pause_x1: &[f64],
    work_dur: &[f64],
    ppd: f64,
    merge_px: f64,
) -> Vec<f64> {
    let n = stage_off.len().saturating_sub(1);
    let total_stages = stage_pct.len();
    let mut out = vec![0.0_f64; n * 5 + total_stages];

    for i in 0..n {
        let ss = stage_off[i] as usize;
        let se = (stage_off[i + 1] as usize).min(total_stages);
        let cnt = se.saturating_sub(ss);
        let mut sum = 0.0_f64;
        for k in ss..se {
            let p = if stage_pct[k].is_finite() {
                stage_pct[k]
            } else {
                0.0
            };
            sum += p;
            out[n * 5 + k] = work_dur[i] * p / 100.0;
        }
        let sum_r = (sum * 1000.0).round() / 1000.0;
        let ok = cnt >= 2 && (sum_r - 100.0).abs() < 1e-6;

        let mut merged = false;
        let mut lag_cnt = 0_u32;
        if ok && cnt >= 2 && se <= piece_s.len() && se <= piece_f.len() {
            for k in (ss + 1)..se {
                let x0 = piece_f[k - 1];
                let x1 = piece_s[k];
                if x1 > x0 {
                    lag_cnt += 1;
                    if (x1 - x0) * ppd < merge_px {
                        merged = true;
                    }
                }
            }
        }

        let ps = pause_off.get(i).copied().unwrap_or(0) as usize;
        let pe = pause_off.get(i + 1).copied().unwrap_or(ps as u32) as usize;
        for q in ps..pe.min(pause_x0.len()).min(pause_x1.len()) {
            if (pause_x1[q] - pause_x0[q]) * ppd < merge_px {
                merged = true;
            }
        }

        out[i * 5] = cnt as f64;
        out[i * 5 + 1] = sum_r;
        out[i * 5 + 2] = if ok { 1.0 } else { 0.0 };
        out[i * 5 + 3] = if merged { 1.0 } else { 0.0 };
        out[i * 5 + 4] = lag_cnt as f64;
    }

    out
}
