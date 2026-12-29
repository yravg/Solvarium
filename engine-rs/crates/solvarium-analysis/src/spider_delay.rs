//! Spider delay-reason driver finder (Wave 16: `analysis/parity/spiderDelay.ts`).
//!
//! Zero-JSON typed-array kernel finding the exact binding predecessor link (or ALAP slide) for every task.

/// Find the delay-driver link index for each task.
///
/// Link type codes: `0=FS, 1=SS, 2=FF, 3=SF`.
/// - `task_is_ham[i]`: 1 if hammock
/// - `task_is_complete[i]`: 1 if `status === 'Complete'`
/// - `task_is_active_started[i]`: 1 if `status === 'Active' && actStart != null`
/// - `task_is_not_start[i]`: 1 if `status === 'NotStart'`
/// - `task_has_es[i]`: 1 if `ES[i] != null`
/// - `task_dur[i]`: `max(0, t.dur)` (working minutes)
/// - `task_es_w[i]`: `cals[t.cal].idx(ES[i])`
/// - `task_dd_w[i]`: `cals[t.cal].idx(dataDate)`
/// - `task_es_ms[i]`, `task_es0_ms[i]`: ES and ASAP ES in ms (`NaN` if absent)
/// - `task_is_alap[i]`: 1 if `String(t.spider?.alap).toUpperCase() === 'ALAP'`
/// - `to_off` (`n + 1`): CSR offsets of incoming links per task
/// - `link_orig_idx`: original index in `net.links`
/// - `link_from`: predecessor task index
/// - `link_type`: `0=FS, 1=SS, 2=FF, 3=SF`
/// - `link_shifted_w`: `cals[t.cal].idx(shift(anchor, l))`
/// - `link_shifted_ms`: `shift(anchor, l)` in ms (used for hammock finish-side max)
/// - `restore_in_progress`: 1 if `options.restoreBroken === 'inProgress'`
///
/// Returns `n` `i32`s:
/// - `>= 0`: original link index in `net.links`
/// - `-1`: no delay reason
/// - `-2`: ALAP slide (`esI > es0[i]`)
#[allow(clippy::too_many_arguments)]
pub fn spider_delay_find_drivers_typed(
    task_is_ham: &[u8],
    task_is_complete: &[u8],
    task_is_active_started: &[u8],
    task_is_not_start: &[u8],
    task_has_es: &[u8],
    task_dur: &[f64],
    task_es_w: &[f64],
    task_dd_w: &[f64],
    task_es_ms: &[f64],
    task_es0_ms: &[f64],
    task_is_alap: &[u8],
    to_off: &[u32],
    link_orig_idx: &[i32],
    link_from: &[u32],
    link_type: &[u8],
    link_shifted_w: &[f64],
    link_shifted_ms: &[f64],
    restore_in_progress: u8,
) -> Vec<i32> {
    let n = task_is_ham.len();
    let mut out = vec![-1i32; n];
    for i in 0..n {
        if task_has_es[i] == 0 || task_is_complete[i] != 0 {
            continue;
        }
        let s = to_off[i] as usize;
        let e = to_off[i + 1] as usize;
        let mut best: i32 = -1;
        if task_is_ham[i] != 0 {
            let mut best_f = f64::NEG_INFINITY;
            let mut has_f = false;
            for k in s..e {
                let lt = link_type[k];
                let from = link_from[k] as usize;
                if (lt != 2 && lt != 3) || task_is_ham[from] != 0 || task_has_es[from] == 0 {
                    continue;
                }
                let v = link_shifted_ms[k];
                if !has_f || v >= best_f {
                    has_f = true;
                    best_f = v;
                    best = link_orig_idx[k];
                }
            }
        } else {
            let w0 = task_es_w[i];
            let d = task_dur[i];
            let started = task_is_active_started[i] != 0;
            for k in s..e {
                let from = link_from[k] as usize;
                if task_is_ham[from] != 0 || task_has_es[from] == 0 {
                    continue;
                }
                let lt = link_type[k];
                let start_side = lt == 0 || lt == 1;
                if started && start_side && restore_in_progress == 0 {
                    continue;
                }
                let x = link_shifted_w[k];
                let req = if start_side { x } else { x - d };
                if req == w0 {
                    best = link_orig_idx[k];
                }
            }
            if best < 0 && task_is_not_start[i] != 0 && w0 == task_dd_w[i] {
                for k in s..e {
                    let from = link_from[k] as usize;
                    if task_is_not_start[from] == 0 {
                        best = link_orig_idx[k];
                        break;
                    }
                }
            }
        }
        if best >= 0 {
            out[i] = best;
        }
        if task_is_alap[i] != 0
            && task_es0_ms[i].is_finite()
            && task_es_ms[i] > task_es0_ms[i]
        {
            out[i] = -2;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_binding_link_and_alap() {
        let out = spider_delay_find_drivers_typed(
            &[0, 0, 0],
            &[0, 0, 0],
            &[0, 0, 0],
            &[1, 1, 1],
            &[1, 1, 1],
            &[480.0, 480.0, 480.0],
            &[0.0, 480.0, 960.0],
            &[0.0, 0.0, 0.0],
            &[0.0, 86400000.0, 172800000.0],
            &[0.0, 86400000.0, 86400000.0],
            &[0, 0, 1],
            &[0, 0, 1, 2],
            &[0, 1],
            &[0, 1],
            &[0, 0],
            &[480.0, 960.0],
            &[86400000.0, 172800000.0],
            0,
        );
        assert_eq!(out, vec![-1, 0, -2]);
    }
}
