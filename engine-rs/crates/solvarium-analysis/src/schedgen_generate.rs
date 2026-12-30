//! Wave 15: Schedule Generator resource-cap & direct-cost rollup kernel (`schedgen/generate/generate.ts`).
//!
//! Zero-JSON typed-slice kernel for:
//! - `schedgen_generate_peak_caps_typed`: computes CPM resource peak histograms, 85% capacity limits,
//!   and per-activity resource + material direct cost & site indirect dayCost.

/// Compute resource capacity caps (`max(single, ceil(max_peak * 0.85))`) and activity cost rollups.
///
/// - `n_res`: number of resources
/// - `makespan`: CPM makespan (histogram length = `makespan + 2`)
/// - `act_es`, `act_ef`, `act_dur`: length `n_acts`
/// - `req_off`: length `n_acts + 1` offsets into `req_res` (0..n_res) and `req_qty`
/// - `res_rate`: length `n_res`
/// - `mat_cost_per_act`: length `n_acts` pre-summed material cost per activity
/// - `is_ms`: length `n_acts` (`1` = milestone / skipped in direct cost)
///
/// Output layout:
/// - `[0]` = `direct_total`
/// - `[1]` = `day_cost` (`round((direct * 0.12) / max(1, makespan))`)
/// - `[2 .. 2 + n_res]` = `cap[r]`
/// - `[2 + n_res .. 2 + n_res + 2 * n_acts]` = `[cost_res_i, cost_total_i, ...]`
#[allow(clippy::too_many_arguments)]
pub fn schedgen_generate_peak_caps_typed(
    n_res: u32,
    makespan: u32,
    act_es: &[i32],
    act_ef: &[i32],
    act_dur: &[f64],
    req_off: &[u32],
    req_res: &[u32],
    req_qty: &[f64],
    res_rate: &[f64],
    mat_cost_per_act: &[f64],
    is_ms: &[u8],
) -> Vec<f64> {
    let nr = n_res as usize;
    let na = act_es
        .len()
        .min(act_ef.len())
        .min(act_dur.len())
        .min(req_off.len().saturating_sub(1))
        .min(mat_cost_per_act.len())
        .min(is_ms.len());
    let hist_len = (makespan as usize) + 2;

    let mut single = vec![0.0f64; nr];
    let mut peak = vec![0.0f64; nr * hist_len];

    let mut direct = 0.0f64;
    let mut act_costs = Vec::with_capacity(na * 2);

    for i in 0..na {
        let st = req_off[i] as usize;
        let en = (req_off[i + 1] as usize)
            .min(req_res.len())
            .min(req_qty.len());
        let es = act_es[i].max(0) as usize;
        let span = (act_ef[i] - act_es[i]).max(1) as usize;
        let end_t = (es + span).min(hist_len);

        let mut res_cost = 0.0;
        for k in st..en {
            let r = req_res[k] as usize;
            let q = req_qty[k];
            if r < nr {
                if q > single[r] {
                    single[r] = q;
                }
                let base = r * hist_len;
                for t in es..end_t {
                    peak[base + t] += q;
                }
                if r < res_rate.len() {
                    res_cost += q * res_rate[r] * act_dur[i];
                }
            }
        }

        if is_ms[i] != 0 {
            act_costs.push(0.0);
            act_costs.push(0.0);
        } else {
            let total = (res_cost + mat_cost_per_act[i]).round();
            direct += total;
            act_costs.push(res_cost.round());
            act_costs.push(total);
        }
    }

    let mut caps = Vec::with_capacity(nr);
    for (r, &s_val) in single.iter().enumerate().take(nr) {
        let base = r * hist_len;
        let mut mx = 0.0f64;
        for &v in &peak[base..base + hist_len] {
            if v > mx {
                mx = v;
            }
        }
        let s = if s_val > 0.0 { s_val } else { 1.0 };
        let pk_cap = if mx > 0.0 { (mx * 0.85).ceil() } else { 1.0 };
        caps.push(s.max(pk_cap));
    }

    let day_cost = ((direct * 0.12) / (makespan.max(1) as f64)).round();

    let mut out = Vec::with_capacity(2 + nr + na * 2);
    out.push(direct);
    out.push(day_cost);
    out.extend_from_slice(&caps);
    out.extend_from_slice(&act_costs);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn peak_caps_and_costs_work() {
        // 2 overlapping acts needing 2 units each of res 0 -> peak 4, ceil(4*0.85)=4
        let out = schedgen_generate_peak_caps_typed(
            1,
            10,
            &[0, 0],
            &[5, 5],
            &[5.0, 5.0],
            &[0, 1, 2],
            &[0, 0],
            &[2.0, 2.0],
            &[100.0],
            &[50.0, 50.0],
            &[0, 0],
        );
        assert_eq!(out[0], 2100.0); // (1000+50)*2
        assert_eq!(out[1], 25.0); // round(2100 * 0.12 / 10) = 25
        assert_eq!(out[2], 4.0); // cap
    }
}
