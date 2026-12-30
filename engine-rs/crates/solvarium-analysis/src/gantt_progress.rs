//! Gantt progress fill & BAC kernels (`app/src/analysis/gantt/progress.ts`).

#[inline]
fn clamp100(v: f64) -> f64 {
    v.clamp(0.0, 100.0)
}

/// Batch progress % evaluator (`field_code`: 0=phys, 1=dur, 2=eva).
/// `NaN` in input represents missing/null; `NaN` in output represents `null`.
#[allow(clippy::too_many_arguments)]
pub fn gantt_progress_pct_batch_typed(
    dur: &[f64],
    done: &[u8],
    target: &[f64],
    remain: &[f64],
    own_phys: &[f64],
    p6_phys: &[f64],
    bac: &[f64],
    field_code: u8,
) -> Vec<f64> {
    let n = dur.len().min(done.len());
    let mut out = Vec::with_capacity(n);
    for i in 0..n {
        let is_done = done[i] != 0;
        if dur[i] == 0.0 {
            out.push(if is_done { 100.0 } else { 0.0 });
            continue;
        }
        if field_code == 1 {
            let t = target.get(i).copied().unwrap_or(f64::NAN);
            if !t.is_finite() || t <= 0.0 {
                out.push(if is_done { 100.0 } else { f64::NAN });
            } else {
                let r = remain.get(i).copied().unwrap_or(f64::NAN);
                let rem = if r.is_finite() { r } else { t };
                out.push(clamp100((((t - rem) / t) * 100.0).round()));
            }
            continue;
        }
        let own = own_phys.get(i).copied().unwrap_or(f64::NAN);
        let phys = if own.is_finite() {
            clamp100(own)
        } else {
            let p6p = p6_phys.get(i).copied().unwrap_or(f64::NAN);
            if p6p.is_finite() {
                clamp100(p6p)
            } else if is_done {
                100.0
            } else {
                f64::NAN
            }
        };
        if field_code == 2 {
            let b = bac.get(i).copied().unwrap_or(0.0);
            out.push(if b > 0.0 { phys } else { f64::NAN });
        } else {
            out.push(phys);
        }
    }
    out
}

/// Weighted steps % per activity (`NaN` when total positive weight == 0).
pub fn gantt_steps_pct_batch_typed(
    step_offsets: &[u32],
    step_weights: &[f64],
    step_pcts: &[f64],
) -> Vec<f64> {
    if step_offsets.len() < 2 {
        return Vec::new();
    }
    let n = step_offsets.len() - 1;
    let m = step_weights.len().min(step_pcts.len());
    let mut out = Vec::with_capacity(n);
    for i in 0..n {
        let s0 = (step_offsets[i] as usize).min(m);
        let s1 = (step_offsets[i + 1] as usize).min(m);
        let mut w_sum = 0.0f64;
        let mut wp_sum = 0.0f64;
        for k in s0..s1 {
            let w = step_weights[k];
            if w > 0.0 {
                let p = step_pcts[k];
                let pc = if p.is_finite() { clamp100(p) } else { 0.0 };
                w_sum += w;
                wp_sum += w * pc;
            }
        }
        if w_sum > 0.0 {
            out.push((wp_sum / w_sum).round());
        } else {
            out.push(f64::NAN);
        }
    }
    out
}

/// Batch activity BAC evaluator matching `activityBac` + `unitsOf`.
pub fn gantt_activity_bac_batch_typed(
    act_cost: &[f64],
    act_dur: &[f64],
    req_offsets: &[u32],
    req_units: &[f64],
    req_raw: &[f64],
    req_rates: &[f64],
) -> Vec<f64> {
    let n = act_cost.len().min(act_dur.len());
    let m = req_units.len().min(req_raw.len()).min(req_rates.len());
    let mut out = Vec::with_capacity(n);
    for i in 0..n {
        if act_cost[i] > 0.0 {
            out.push(act_cost[i]);
            continue;
        }
        let r0 = (req_offsets.get(i).copied().unwrap_or(0) as usize).min(m);
        let r1 = (req_offsets.get(i + 1).copied().unwrap_or(r0 as u32) as usize).min(m);
        let d = if act_dur[i].is_finite() {
            act_dur[i]
        } else {
            0.0
        };
        let mut sum = 0.0f64;
        for k in r0..r1 {
            let u = if req_units[k].is_finite() {
                req_units[k]
            } else {
                0.0
            };
            let r = req_raw[k];
            let units = if r.is_finite() && r > 0.0 && r.round().max(1.0) == u {
                r
            } else {
                u
            };
            let rate = if req_rates[k].is_finite() {
                req_rates[k]
            } else {
                0.0
            };
            sum += units * rate * d;
        }
        out.push(sum);
    }
    out
}
