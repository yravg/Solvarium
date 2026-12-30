//! Saturate cap rule kernel (`app/src/analysis/saturateLock.ts`).

/// Computes saturated resource caps in a single O(NNZ + R) pass.
/// `prior_cap[r]` is `NaN` when no prior cap is specified (falls back to `res_cap[r]`).
/// Returns `n_res` floats: `NaN` for locked resources, else `max(prior_or_cap, sum_demand)`.
pub fn saturate_caps_typed(
    n_res: u32,
    res_cap: &[f64],
    prior_cap: &[f64],
    is_locked: &[u8],
    req_res: &[u32],
    req_qty: &[f64],
) -> Vec<f64> {
    let nr = n_res as usize;
    let mut demand = vec![0.0f64; nr];
    let m = req_res.len().min(req_qty.len());
    for i in 0..m {
        let r = req_res[i] as usize;
        if r < nr {
            let q = req_qty[i];
            if q.is_finite() {
                demand[r] += q;
            }
        }
    }
    let mut out = Vec::with_capacity(nr);
    for r in 0..nr {
        if r < is_locked.len() && is_locked[r] != 0 {
            out.push(f64::NAN);
        } else {
            let pr = prior_cap.get(r).copied().unwrap_or(f64::NAN);
            let base = if pr.is_finite() {
                pr
            } else {
                res_cap.get(r).copied().unwrap_or(0.0)
            };
            out.push(base.max(demand[r]));
        }
    }
    out
}
