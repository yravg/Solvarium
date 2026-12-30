//! MS Project progress presentation & finish-day kernels (`app/src/analysis/parity/mspProgress.ts`).

const DAY_MS: f64 = 86_400_000.0;

/// Batch presentation of MSP progress fields.
/// `task_status`: 0 = NotStart, 1 = Active, 2 = Complete.
/// `act_start_ms` / `act_end_ms`: `NaN` when absent.
/// Output: 3 floats per task `[rem_dur, act_start_day_or_NaN, act_finish_day_or_NaN]`.
pub fn parity_msp_present_batch_typed(
    zero_ms: f64,
    task_status: &[u8],
    task_dur: &[f64],
    cal_hpd: &[f64],
    act_start_ms: &[f64],
    act_end_ms: &[f64],
) -> Vec<f64> {
    let n = task_status
        .len()
        .min(task_dur.len())
        .min(cal_hpd.len())
        .min(act_start_ms.len())
        .min(act_end_ms.len());
    let mut out = Vec::with_capacity(n * 3);
    for i in 0..n {
        if task_status[i] == 0 {
            out.push(f64::NAN);
            out.push(f64::NAN);
            out.push(f64::NAN);
            continue;
        }
        let rem_dur = task_dur[i] / (60.0 * cal_hpd[i]);
        let s_ms = act_start_ms[i];
        let e_ms = act_end_ms[i];
        let act_start = if s_ms.is_finite() {
            ((s_ms - zero_ms) / DAY_MS).floor().max(0.0)
        } else {
            f64::NAN
        };
        let act_finish = if e_ms.is_finite() {
            let ceil_day = ((e_ms - zero_ms) / DAY_MS).ceil();
            if act_start.is_finite() {
                ceil_day.max(act_start)
            } else {
                ceil_day
            }
        } else {
            f64::NAN
        };
        out.push(rem_dur);
        out.push(act_start);
        out.push(act_finish);
    }
    out
}

/// Computes MSP finish day: returns `makespan` if `!msp_progress`, `makespan == 0`, or any
/// activity ends with a milestone at `makespan` (`S == makespan && F == makespan`); else `makespan - 1`.
pub fn parity_msp_finish_day_typed(
    makespan: f64,
    msp_progress: u8,
    act_s: &[f64],
    act_f: &[f64],
) -> f64 {
    if msp_progress == 0 || makespan == 0.0 || !makespan.is_finite() {
        return makespan;
    }
    let n = act_s.len().min(act_f.len());
    for i in 0..n {
        if act_f[i] == makespan && act_s[i] == makespan {
            return makespan;
        }
    }
    makespan - 1.0
}
