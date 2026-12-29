//! ALICE production-rate duration batch kernel (`app/src/analysis/alice/rateDur.ts`).

use crate::alice_roundup::alice_round_up_one;

/// Computes updated durations for all activities given production rates and rounding interval.
/// Output length is `n`: new duration for each activity (`act_dur[i]` if unchanged).
#[allow(clippy::too_many_arguments)]
pub fn alice_ratedur_batch_typed(
    act_eligible: &[u8],
    act_dur: &[f64],
    act_qty: &[f64],
    req_offsets: &[u32],
    req_res: &[u32],
    req_qty: &[f64],
    res_rate: &[f64],
    res_is_crew: &[u8],
    interval: f64,
) -> Vec<f64> {
    let n = act_eligible.len().min(act_dur.len()).min(act_qty.len());
    let mut out = Vec::with_capacity(n);
    for i in 0..n {
        let cur = act_dur[i];
        if act_eligible[i] == 0 || !cur.is_finite() || cur <= 0.0 {
            out.push(cur);
            continue;
        }
        let r0 = req_offsets.get(i).copied().unwrap_or(0) as usize;
        let r1 = req_offsets.get(i + 1).copied().unwrap_or(r0 as u32) as usize;
        let end = r1.min(req_res.len()).min(req_qty.len());
        let mut best_res: Option<usize> = None;
        let mut best_q = 0.0f64;
        for k in r0..end {
            let r = req_res[k] as usize;
            let q = req_qty[k];
            if q >= 1.0
                && r < res_is_crew.len()
                && res_is_crew[r] != 0
                && r < res_rate.len()
                && res_rate[r] > 0.0
                && q > best_q
            {
                best_q = q;
                best_res = Some(r);
            }
        }
        let qty = act_qty[i];
        if let Some(rid) = best_res
            && qty > 0.0
        {
            let d = alice_round_up_one(qty / (res_rate[rid] * best_q), interval);
            out.push(d);
            continue;
        }
        out.push(cur);
    }
    out
}
