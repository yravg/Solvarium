//! Spider material & funding limits aggregation kernels (`app/src/analysis/parity/spiderLimits.ts`).

/// Evaluates material amounts per row: `has_fix ? fix : (has_hour ? hour * task_hrs[task] : plan)`.
pub fn parity_spider_mat_amounts_typed(
    row_task: &[u32],
    row_has_fix: &[u8],
    row_fix: &[f64],
    row_has_hour: &[u8],
    row_hour: &[f64],
    row_plan: &[f64],
    task_hrs: &[f64],
) -> Vec<f64> {
    let m = row_task
        .len()
        .min(row_has_fix.len())
        .min(row_fix.len())
        .min(row_has_hour.len())
        .min(row_hour.len())
        .min(row_plan.len());
    let mut out = Vec::with_capacity(m);
    for i in 0..m {
        if row_has_fix[i] != 0 {
            out.push(row_fix[i]);
        } else if row_has_hour[i] != 0 {
            let t = row_task[i] as usize;
            let hrs = task_hrs.get(t).copied().unwrap_or(0.0);
            out.push(row_hour[i] * hrs);
        } else {
            let p = row_plan[i];
            out.push(if p.is_finite() { p } else { 0.0 });
        }
    }
    out
}

/// Aggregates cost components `(comp, task) -> amount` plus total cost per task.
/// Uses an indexed resource->assignment table so resource-cost join is O(RC * deg(res)) instead of O(RC * ASG).
/// Output layout: `[comp_0_task_0..comp_0_task_{T-1}, ..., comp_{C-1}_task_{T-1}, total_task_0..total_task_{T-1}]`
/// of length `(n_comps + 1) * n_tasks`.
#[allow(clippy::too_many_arguments)]
pub fn parity_spider_cost_limits_agg_typed(
    n_tasks: u32,
    n_comps: u32,
    n_res: u32,
    task_hrs: &[f64],
    ac_comp: &[u32],
    ac_task: &[u32],
    ac_fix: &[f64],
    ac_hour: &[f64],
    rc_comp: &[u32],
    rc_res: &[u32],
    rc_hour: &[f64],
    asg_res: &[u32],
    asg_task: &[u32],
    asg_num: &[f64],
) -> Vec<f64> {
    let nt = n_tasks as usize;
    let nc = n_comps as usize;
    let nr = n_res as usize;
    let total_offset = nc * nt;
    let mut out = vec![0.0f64; (nc + 1) * nt];

    // 1. Direct activity costs
    let n_ac = ac_comp
        .len()
        .min(ac_task.len())
        .min(ac_fix.len())
        .min(ac_hour.len());
    for i in 0..n_ac {
        let c = ac_comp[i] as usize;
        let t = ac_task[i] as usize;
        if c >= nc || t >= nt {
            continue;
        }
        let hrs = task_hrs.get(t).copied().unwrap_or(0.0);
        let v = ac_fix[i] + ac_hour[i] * hrs;
        out[c * nt + t] += v;
    }

    // 2. Build CSR of assignments grouped by resource
    let n_asg = asg_res.len().min(asg_task.len()).min(asg_num.len());
    if nr > 0 && n_asg > 0 && !rc_comp.is_empty() {
        let mut counts = vec![0u32; nr + 1];
        for &res_id in asg_res.iter().take(n_asg) {
            let r = res_id as usize;
            if r < nr {
                counts[r + 1] += 1;
            }
        }
        for r in 0..nr {
            counts[r + 1] += counts[r];
        }
        let total_indexed = counts[nr] as usize;
        let mut cursor = counts[..nr].to_vec();
        let mut csr_task = vec![0u32; total_indexed];
        let mut csr_num = vec![0.0f64; total_indexed];
        for i in 0..n_asg {
            let r = asg_res[i] as usize;
            if r < nr {
                let pos = cursor[r] as usize;
                cursor[r] += 1;
                csr_task[pos] = asg_task[i];
                csr_num[pos] = asg_num[i];
            }
        }

        let n_rc = rc_comp.len().min(rc_res.len()).min(rc_hour.len());
        for i in 0..n_rc {
            let c = rc_comp[i] as usize;
            let r = rc_res[i] as usize;
            let rate = rc_hour[i];
            if c >= nc || r >= nr || rate == 0.0 || !rate.is_finite() {
                continue;
            }
            let a0 = counts[r] as usize;
            let a1 = counts[r + 1] as usize;
            let c_base = c * nt;
            for k in a0..a1 {
                let t = csr_task[k] as usize;
                if t >= nt {
                    continue;
                }
                let hrs = task_hrs.get(t).copied().unwrap_or(0.0);
                out[c_base + t] += rate * hrs * csr_num[k];
            }
        }
    }

    // 3. Roll up total across components
    for c in 0..nc {
        let c_base = c * nt;
        for t in 0..nt {
            out[total_offset + t] += out[c_base + t];
        }
    }
    out
}
