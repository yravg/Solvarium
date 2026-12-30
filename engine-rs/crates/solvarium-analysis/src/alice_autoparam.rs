//! ALICE automatic parametrization kernel (`app/src/analysis/alice/autoParam.ts`).
//! Zero-JSON typed-array generator for variable crew modes.

/// For each activity `i`: if `act_eligible[i] != 0` and `act_dur[i] > 0.0`,
/// finds the crew-like resource (`res_is_crew[r] != 0`, `qty >= 1.0`) with the largest `qty`
/// (first on tie), then emits modes for `k` in `max(1, ceil(q/2)) ..= min(cap, 2*q)` where `k != q`.
/// Returns flat `[added_acts, act_idx, res_idx, k, new_dur, ...]`.
#[allow(clippy::too_many_arguments)]
pub fn alice_autoparam_modes_typed(
    act_eligible: &[u8],
    act_dur: &[f64],
    req_offsets: &[u32],
    req_res: &[u32],
    req_qty: &[f64],
    res_is_crew: &[u8],
    res_cap: &[f64],
) -> Vec<f64> {
    let n = act_eligible.len().min(act_dur.len());
    let mut out = Vec::with_capacity(n * 8 + 1);
    out.push(0.0);
    let mut added = 0u32;

    for i in 0..n {
        if act_eligible[i] == 0 || !act_dur[i].is_finite() || act_dur[i] <= 0.0 {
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
            if q >= 1.0 && r < res_is_crew.len() && res_is_crew[r] != 0 && q > best_q {
                best_q = q;
                best_res = Some(r);
            }
        }
        let Some(rid) = best_res else { continue };
        let raw_cap = res_cap.get(rid).copied().unwrap_or(0.0);
        let cap = if raw_cap > 0.0 { raw_cap } else { best_q };
        let lo = (best_q / 2.0).ceil().max(1.0) as i64;
        let hi = cap.min(2.0 * best_q).floor() as i64;
        let mut emitted = false;
        let dur = act_dur[i];
        let mut k = lo;
        while k <= hi {
            let kf = k as f64;
            if kf != best_q {
                let new_dur = (dur * best_q / kf).ceil().max(1.0);
                out.push(i as f64);
                out.push(rid as f64);
                out.push(kf);
                out.push(new_dur);
                emitted = true;
            }
            k += 1;
        }
        if emitted {
            added += 1;
        }
    }
    out[0] = added as f64;
    out
}
