//! Wave 15: Spider Removal Drag & Duration Adjustment kernels (`analysis/parity/spiderDrag.ts`).
//!
//! Zero-JSON typed-slice kernels for:
//! - `spider_drag_compute_hours_typed`: batch drag hours & days conversion (`computeSpiderDrag`)
//! - `spider_drag_adjust_bounds_typed`: duration-adjustment start/finish bound evaluation (`makeSpiderSolver`)

/// Batch compute drag hours and drag days from finish/start pairs and calendar indices.
///
/// - `is_24h`: `1` = use `(a - b) / 3_600_000.0`, `0` = use `(idx_a - idx_b) / u_per_hour`
/// - `is_backward`: `1` = clamp hours at `>= 0.0`
/// - `valid`: `0` = output `NaN`, `1` = compute
///
/// Output layout: `2 * n` values `[hours_0, days_0, hours_1, days_1, ...]`.
#[allow(clippy::too_many_arguments)]
pub fn spider_drag_compute_hours_typed(
    a_val: &[f64],
    b_val: &[f64],
    mean_day: &[f64],
    valid: &[u8],
    u_per_hour: f64,
    is_24h: u8,
    is_backward: u8,
) -> Vec<f64> {
    let n = a_val
        .len()
        .min(b_val.len())
        .min(mean_day.len())
        .min(valid.len());
    let mut out = Vec::with_capacity(n * 2);
    let denom = if is_24h != 0 { 3_600_000.0 } else { u_per_hour };
    let back = is_backward != 0;

    for i in 0..n {
        if valid[i] == 0 {
            out.push(f64::NAN);
            out.push(f64::NAN);
            continue;
        }
        let raw = (a_val[i] - b_val[i]) / denom;
        let h = if back { raw.max(0.0) } else { raw };
        let d = h / mean_day[i];
        out.push(h);
        out.push(d);
    }
    out
}

/// Evaluate adjusted duration targets for `adjList` tasks in one typed pass (`makeSpiderSolver`).
///
/// - `adj_off`: length `n_adj + 1` offsets into `pred_is_start` (`1` = FS/SS, `0` = FF/SF) and `pred_w` (calendar index)
/// - `sb_init`: initial start-bound index (`max(c.idx(dataDate), c.idx(sDir))`)
/// - `floor_dur`, `cur_dur`: floor and current duration in units
///
/// Output layout: `[any_changed (0/1), want_0, want_1, ...]`.
pub fn spider_drag_adjust_bounds_typed(
    adj_off: &[u32],
    pred_is_start: &[u8],
    pred_w: &[f64],
    sb_init: &[f64],
    floor_dur: &[f64],
    cur_dur: &[f64],
) -> Vec<f64> {
    let n = sb_init
        .len()
        .min(floor_dur.len())
        .min(cur_dur.len())
        .min(adj_off.len().saturating_sub(1));
    let mut out = Vec::with_capacity(1 + n);
    out.push(0.0);
    let mut changed = false;

    for i in 0..n {
        let st = adj_off[i] as usize;
        let en = (adj_off[i + 1] as usize)
            .min(pred_is_start.len())
            .min(pred_w.len());
        let mut sb = sb_init[i];
        let mut fb = f64::NAN;
        for k in st..en {
            let w = pred_w[k];
            if !w.is_finite() {
                continue;
            }
            if pred_is_start[k] != 0 {
                sb = sb.max(w);
            } else {
                fb = if fb.is_nan() { w } else { fb.max(w) };
            }
        }
        let span = if fb.is_nan() { 0.0 } else { fb - sb };
        let want = floor_dur[i].max(span);
        if want != cur_dur[i] {
            changed = true;
        }
        out.push(want);
    }
    if changed {
        out[0] = 1.0;
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn drag_hours_and_adjust_bounds_work() {
        let hrs = spider_drag_compute_hours_typed(
            &[100.0, 80.0],
            &[82.0, 100.0],
            &[8.0, 8.0],
            &[1, 1],
            1.0,
            0,
            0,
        );
        assert_eq!(hrs, vec![18.0, 2.25, -20.0, -2.5]);

        let adj = spider_drag_adjust_bounds_typed(
            &[0, 2],
            &[1, 0],
            &[10.0, 74.0],
            &[0.0],
            &[16.0],
            &[32.0],
        );
        assert_eq!(adj, vec![1.0, 64.0]);
    }
}
