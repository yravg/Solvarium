//! Canonical Progress Model kernels (`app/src/analysis/progress/progressModel.ts`).
//! Zero-JSON typed-array entry points for `effectivePct`, `effectiveRemainingDur`, and `applyActivityProgress`.

#[inline]
fn clamp_pct(v: f64) -> f64 {
    v.clamp(0.0, 100.0)
}

#[inline]
fn js_round(x: f64) -> f64 {
    (x + 0.5).floor()
}

/// Compute `effectivePct` for a single activity from its numeric fields.
/// `status`: `0 = NotStart, 1 = Active, 2 = Complete`.
/// `pct_type`: `0 = CP_Drtn, 1 = CP_Phys, 2 = CP_Units`.
/// Optional fields use `NaN` when absent.
#[allow(clippy::too_many_arguments)]
#[inline]
pub fn calc_effective_pct(
    status: u8,
    pct_type: u8,
    orig_dur: f64,
    rem_dur: f64,
    phys: f64,
    explicit_pct: f64,
    budgeted_units: f64,
    actual_units: f64,
) -> f64 {
    if status == 2 {
        return 100.0;
    }
    if pct_type == 2 && budgeted_units > 0.0 && actual_units.is_finite() {
        return js_round(clamp_pct((actual_units / budgeted_units) * 100.0) * 100.0) / 100.0;
    }
    if pct_type == 1 && phys.is_finite() {
        return clamp_pct(phys);
    }
    let orig = if orig_dur.is_finite() && orig_dur > 0.0 {
        orig_dur
    } else {
        0.0
    };
    if pct_type == 0 {
        if orig > 0.0 && rem_dur.is_finite() && status == 1 {
            return js_round(clamp_pct(((orig - rem_dur) / orig) * 100.0) * 100.0) / 100.0;
        }
        if explicit_pct.is_finite() {
            return clamp_pct(explicit_pct);
        }
    }
    if phys.is_finite() {
        return clamp_pct(phys);
    }
    if explicit_pct.is_finite() {
        return clamp_pct(explicit_pct);
    }
    if orig > 0.0 && rem_dur.is_finite() && status == 1 {
        return js_round(clamp_pct(((orig - rem_dur) / orig) * 100.0) * 100.0) / 100.0;
    }
    0.0
}

/// Batch `effectivePct` and `effectiveRemainingDur`.
/// Returns `2 * n` floats: `[pct_0, rem_0, pct_1, rem_1, ...]`.
#[allow(clippy::too_many_arguments)]
pub fn progress_effective_batch_typed(
    status: &[u8],
    pct_type: &[u8],
    orig_dur: &[f64],
    dur_for_rem: &[f64],
    rem_dur: &[f64],
    phys: &[f64],
    explicit_pct: &[f64],
    budgeted_units: &[f64],
    actual_units: &[f64],
) -> Vec<f64> {
    let n = status
        .len()
        .min(pct_type.len())
        .min(orig_dur.len())
        .min(dur_for_rem.len())
        .min(rem_dur.len())
        .min(phys.len())
        .min(explicit_pct.len())
        .min(budgeted_units.len())
        .min(actual_units.len());
    let mut out = Vec::with_capacity(n * 2);
    for i in 0..n {
        let pct = calc_effective_pct(
            status[i],
            pct_type[i],
            orig_dur[i],
            rem_dur[i],
            phys[i],
            explicit_pct[i],
            budgeted_units[i],
            actual_units[i],
        );
        let rem = if status[i] == 2 {
            0.0
        } else if rem_dur[i].is_finite() {
            rem_dur[i].max(0.0)
        } else {
            let d = if dur_for_rem[i].is_finite() && dur_for_rem[i] > 0.0 {
                dur_for_rem[i]
            } else {
                0.0
            };
            js_round(d * (1.0 - pct / 100.0)).max(0.0)
        };
        out.push(pct);
        out.push(rem);
    }
    out
}

/// Batch `applyActivityProgress` numeric state transition.
/// `patch_status`: `255 = null/none, 0 = NotStart, 1 = Active, 2 = Complete`.
/// Optional patch/act fields use `NaN`.
/// Returns 9 floats per activity:
/// `[next_status, next_pct, next_rem, next_dur, next_act_start, next_act_finish, next_act_units, next_rem_units, next_act_cost]`.
#[allow(clippy::too_many_arguments)]
pub fn progress_apply_batch_typed(
    cur_status: &[u8],
    pct_type: &[u8],
    act_dur: &[f64],
    cur_pct: &[f64],
    cur_rem: &[f64],
    budgeted_units: &[f64],
    act_start: &[f64],
    act_finish: &[f64],
    fallback_start: &[f64],
    patch_status: &[u8],
    patch_pct: &[f64],
    patch_rem: &[f64],
    patch_units: &[f64],
    patch_act_start: &[f64],
    patch_act_finish: &[f64],
    patch_act_cost: &[f64],
    data_date: f64,
) -> Vec<f64> {
    let n = cur_status
        .len()
        .min(pct_type.len())
        .min(act_dur.len())
        .min(cur_pct.len())
        .min(cur_rem.len())
        .min(budgeted_units.len())
        .min(act_start.len())
        .min(act_finish.len())
        .min(fallback_start.len())
        .min(patch_status.len())
        .min(patch_pct.len())
        .min(patch_rem.len())
        .min(patch_units.len())
        .min(patch_act_start.len())
        .min(patch_act_finish.len())
        .min(patch_act_cost.len());
    let dd = if data_date.is_finite() {
        js_round(data_date).max(0.0)
    } else {
        0.0
    };
    let mut out = Vec::with_capacity(n * 9);
    for i in 0..n {
        let orig_dur = if act_dur[i].is_finite() {
            js_round(act_dur[i]).max(0.0)
        } else {
            0.0
        };
        let pt = pct_type[i];
        let p_pct = if patch_pct[i].is_finite() {
            Some(js_round(clamp_pct(patch_pct[i])))
        } else {
            None
        };
        let p_rem = if patch_rem[i].is_finite() {
            Some(js_round(patch_rem[i]).max(0.0))
        } else {
            None
        };
        let p_units = if patch_units[i].is_finite() {
            Some(patch_units[i].max(0.0))
        } else {
            None
        };
        let bud = budgeted_units[i];
        let mut pct = p_pct.unwrap_or_else(|| js_round(cur_pct[i]));
        let mut rem_dur = p_rem.unwrap_or(cur_rem[i]);
        let mut next_act_units = f64::NAN;
        let mut next_rem_units = f64::NAN;

        if pt == 0 {
            if let Some(pr) = p_rem {
                if p_pct.is_none() && orig_dur > 0.0 {
                    pct = if pr == 0.0 {
                        100.0
                    } else {
                        js_round((1.0 - pr / orig_dur.max(pr)) * 100.0).clamp(1.0, 99.0)
                    };
                }
            } else if let Some(pp) = p_pct
                && p_rem.is_none()
                && orig_dur > 0.0
            {
                rem_dur = if pp >= 100.0 {
                    0.0
                } else {
                    js_round(orig_dur * (1.0 - pp / 100.0)).max(1.0)
                };
            }
        } else if pt == 2 {
            if let Some(pu) = p_units {
                if bud > 0.0 {
                    pct = js_round(clamp_pct((pu / bud) * 100.0));
                    next_act_units = pu;
                    next_rem_units = (js_round((bud - pu) * 100.0) / 100.0).max(0.0);
                }
            } else if let Some(pp) = p_pct
                && bud > 0.0
            {
                let u = ((bud * (pp / 100.0)) * 100.0).round() / 100.0;
                next_act_units = u;
                next_rem_units = (((bud - u) * 100.0).round() / 100.0).max(0.0);
            }
            if p_rem.is_none()
                && let Some(pp) = p_pct
                && orig_dur > 0.0
            {
                rem_dur = if pp >= 100.0 {
                    0.0
                } else {
                    js_round(orig_dur * (1.0 - pct / 100.0)).max(1.0)
                };
            }
        } else if let Some(pp) = p_pct {
            if pp >= 100.0 {
                rem_dur = 0.0;
            } else if p_rem.is_none() && cur_status[i] == 0 && pp > 0.0 && orig_dur > 0.0 {
                rem_dur = js_round(orig_dur * (1.0 - pp / 100.0)).max(1.0);
            }
        }

        let exp_st = patch_status[i];
        let completes = exp_st == 2
            || patch_act_finish[i].is_finite()
            || pct >= 100.0
            || (p_rem == Some(0.0) && orig_dur > 0.0);
        let starts = !completes
            && (exp_st == 1
                || patch_act_start[i].is_finite()
                || pct > 0.0
                || p_rem.is_some_and(|pr| pr != orig_dur));

        let mut next_dur = f64::NAN;
        let next_status: f64;
        let out_pct: f64;
        let out_rem: f64;
        let out_as: f64;
        let out_af: f64;

        if completes {
            let a_start = if patch_act_start[i].is_finite() {
                patch_act_start[i]
            } else if act_start[i].is_finite() {
                act_start[i]
            } else if fallback_start[i].is_finite() {
                fallback_start[i]
            } else {
                (dd - orig_dur).max(0.0)
            };
            let af_raw = if patch_act_finish[i].is_finite() {
                patch_act_finish[i]
            } else if act_finish[i].is_finite() {
                act_finish[i]
            } else {
                dd
            };
            next_status = 2.0;
            out_pct = 100.0;
            out_rem = 0.0;
            out_as = a_start;
            out_af = a_start.max(af_raw);
            if bud > 0.0 && pt == 2 {
                next_act_units = bud;
                next_rem_units = 0.0;
            }
        } else if starts {
            let r_val = if orig_dur > 0.0 {
                rem_dur.max(1.0)
            } else {
                0.0
            };
            if r_val > orig_dur && pt == 0 {
                next_dur = r_val;
            }
            let a_start = if patch_act_start[i].is_finite() {
                patch_act_start[i]
            } else if act_start[i].is_finite() {
                act_start[i]
            } else if fallback_start[i].is_finite() {
                fallback_start[i]
            } else {
                (dd - (orig_dur - r_val).max(1.0)).max(0.0)
            };
            next_status = 1.0;
            out_pct = pct;
            out_rem = r_val;
            out_as = a_start;
            out_af = f64::NAN;
        } else {
            next_status = 0.0;
            out_pct = 0.0;
            out_rem = orig_dur;
            out_as = f64::NAN;
            out_af = f64::NAN;
            if pt == 2 {
                next_act_units = 0.0;
                next_rem_units = bud;
            }
        }

        let out_cost = if patch_act_cost[i].is_finite() {
            (js_round(patch_act_cost[i] * 100.0) / 100.0).max(0.0)
        } else {
            f64::NAN
        };

        out.push(next_status);
        out.push(out_pct);
        out.push(out_rem);
        out.push(next_dur);
        out.push(out_as);
        out.push(out_af);
        out.push(next_act_units);
        out.push(next_rem_units);
        out.push(out_cost);
    }
    out
}
