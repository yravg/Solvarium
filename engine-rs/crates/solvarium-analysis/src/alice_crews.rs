//! ALICE trickle-down crew bounds kernel (`app/src/analysis/alice/crews.ts`).

/// Computes per-resource `[floor, cap]` pairs across all activity demands.
/// `floor[r] = max_a req[a][r]`, `cap[r] = max(floor[r], sum_a req[a][r])`.
/// Output length is `2 * n_res`: `[floor_0, cap_0, floor_1, cap_1, ...]`.
pub fn alice_crews_bounds_typed(
    n_res: u32,
    req_res: &[u32],
    req_qty: &[f64],
) -> Vec<f64> {
    let nr = n_res as usize;
    let mut out = vec![0.0f64; nr * 2];
    let m = req_res.len().min(req_qty.len());
    for i in 0..m {
        let r = req_res[i] as usize;
        if r >= nr {
            continue;
        }
        let u = req_qty[i];
        if !u.is_finite() {
            continue;
        }
        let base = r * 2;
        if u > out[base] {
            out[base] = u;
        }
        out[base + 1] += u;
    }
    for r in 0..nr {
        let base = r * 2;
        if out[base] > out[base + 1] {
            out[base + 1] = out[base];
        }
    }
    out
}
