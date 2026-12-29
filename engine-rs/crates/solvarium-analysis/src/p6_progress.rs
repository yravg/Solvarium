//! P6 Progress Operations kernels (`app/src/analysis/progress/p6Progress.ts`).
//! Zero-JSON typed-array entry points for `progressLinePoints`, `spotlightActivities`,
//! `previewUpdateProgress`, and `recalculateAssignmentCosts`.

#[inline]
fn js_round(x: f64) -> f64 {
    (x + 0.5).floor()
}

/// Compute jagged progress-line points `[xDay, aheadBehindDays]` per activity.
pub fn p6_progress_line_points_typed(
    es: &[f64],
    ef: &[f64],
    is_complete: &[u8],
    pct_complete: &[f64],
    data_date: f64,
) -> Vec<f64> {
    let n = es
        .len()
        .min(ef.len())
        .min(is_complete.len())
        .min(pct_complete.len());
    let mut out = Vec::with_capacity(n * 2);
    for i in 0..n {
        let span = (ef[i] - es[i]).max(1.0);
        let pct = if is_complete[i] != 0 {
            100.0
        } else {
            pct_complete[i]
        };
        let progress_day = es[i] + span * (pct / 100.0);
        let ahead_behind = ((progress_day - data_date) * 10.0).round() / 10.0;
        let x_day = if is_complete[i] != 0 || (es[i] > data_date && pct == 0.0) {
            data_date
        } else {
            progress_day
        };
        out.push(x_day);
        out.push(ahead_behind);
    }
    out
}

/// Return indices of activities overlapping `[start_day, end_day]`.
pub fn p6_spotlight_activities_typed(
    es: &[f64],
    ef: &[f64],
    start_day: f64,
    end_day: f64,
) -> Vec<u32> {
    let n = es.len().min(ef.len());
    let mut out = Vec::new();
    for i in 0..n {
        if ef[i] >= start_day && es[i] <= end_day {
            out.push(i as u32);
        }
    }
    out
}

/// Evaluate `previewUpdateProgress` for all activities.
/// `status`: `0 = NotStart, 1 = Active, 2 = Complete`.
/// `expected_finish`: `NaN` when absent. `existing_start`: `NaN` when absent.
/// Returns 6 floats per changed activity:
/// `[act_idx, new_status (1=Active,2=Complete), actual_start, actual_finish_or_nan, new_rem, new_pct]`.
#[allow(clippy::too_many_arguments)]
pub fn p6_preview_update_progress_typed(
    in_scope: &[u8],
    dur: &[f64],
    es: &[f64],
    ef: &[f64],
    status: &[u8],
    expected_finish: &[f64],
    existing_start: &[f64],
    target_dd: f64,
    honour_expected_finish: u8,
) -> Vec<f64> {
    let n = in_scope
        .len()
        .min(dur.len())
        .min(es.len())
        .min(ef.len())
        .min(status.len())
        .min(expected_finish.len())
        .min(existing_start.len());
    let mut out = Vec::new();
    for i in 0..n {
        if in_scope[i] == 0 || status[i] == 2 {
            continue;
        }
        if es[i] >= target_dd && status[i] != 1 {
            continue;
        }
        let d = dur[i].max(0.0);
        let mut next_status = 1.0_f64;
        let mut next_rem = (ef[i] - target_dd).max(0.0);
        let mut next_pct = if d > 0.0 {
            js_round(((d - next_rem) / d) * 100.0).clamp(0.0, 100.0)
        } else {
            100.0
        };
        if honour_expected_finish != 0 && expected_finish[i].is_finite() {
            next_rem = (expected_finish[i] - target_dd).max(0.0);
            next_pct = if d > 0.0 {
                js_round(((d - next_rem) / d) * 100.0).clamp(0.0, 100.0)
            } else {
                100.0
            };
        }
        if target_dd >= ef[i] || next_rem == 0.0 {
            next_status = 2.0;
            next_rem = 0.0;
            next_pct = 100.0;
        }
        let act_start = if existing_start[i].is_finite() {
            existing_start[i]
        } else {
            es[i]
        };
        let act_finish = if next_status == 2.0 {
            target_dd.min(ef[i])
        } else {
            f64::NAN
        };
        out.push(i as f64);
        out.push(next_status);
        out.push(act_start);
        out.push(act_finish);
        out.push(next_rem);
        out.push(next_pct);
    }
    out
}

/// Recalculate assignment costs (`budgetedCost`, `actualCost`, `remainingCost`) for a flat list of assignments.
/// Returns `3 * n` floats: `[budgetedCost, actualCost, remainingCost]` per assignment.
pub fn p6_recalc_asg_costs_typed(
    bud: &[f64],
    act: &[f64],
    rem: &[f64],
    eff_rate: &[f64],
) -> Vec<f64> {
    let n = bud.len().min(act.len()).min(rem.len()).min(eff_rate.len());
    let mut out = Vec::with_capacity(n * 3);
    for i in 0..n {
        let r = eff_rate[i];
        out.push(js_round(bud[i] * r));
        out.push(js_round(act[i] * r));
        out.push(js_round(rem[i] * r));
    }
    out
}
