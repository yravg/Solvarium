//! SchedGen enrichment calculation & missing-link lookup (Wave 16: `schedgen/enrich/enrich.ts`).
//!
//! Zero-JSON typed-array kernels for batch qty/cost/three-point derivation and learned predecessor search.

#[inline]
fn r2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

/// Batch compute enrichment quantities, resource/material costs, and three-point estimates.
///
/// For each classified activity `i` in `0..n`:
/// - `act_dur[i]`: duration (days)
/// - `act_has_vol[i]`: 1 if volume already known, 0 to derive from `prod * dur`
/// - `act_vol[i]`: existing volume (when `act_has_vol[i] == 1`)
/// - `prod[i]`: productivity (`units/day`), `0` if none
/// - `ro[i]`, `rp[i]`: optimistic / pessimistic duration multipliers
/// - `crew_off` (`n + 1`), `crew_units`, `crew_rate`: CSR of resource assignments
/// - `mat_off` (`n + 1`), `mat_per`, `mat_price`: CSR of material BOM entries
///
/// Returns `n * 8` `f64`s per activity:
/// `[qty (NaN if none), cost_res, cost_mat, cost_total, tp_o, tp_ml, tp_p, tp_e]`.
#[allow(clippy::too_many_arguments)]
pub fn schedgen_enrich_calc_typed(
    act_dur: &[f64],
    act_has_vol: &[u8],
    act_vol: &[f64],
    prod: &[f64],
    ro: &[f64],
    rp: &[f64],
    crew_off: &[u32],
    crew_units: &[f64],
    crew_rate: &[f64],
    mat_off: &[u32],
    mat_per: &[f64],
    mat_price: &[f64],
) -> Vec<f64> {
    let n = act_dur.len();
    let mut out = Vec::with_capacity(n * 8);
    for i in 0..n {
        let dur = act_dur[i];
        let qty = if act_has_vol[i] != 0 {
            act_vol[i]
        } else if prod[i] > 0.0 {
            r2(prod[i] * dur)
        } else {
            f64::NAN
        };

        let cs = crew_off[i] as usize;
        let ce = crew_off[i + 1] as usize;
        let mut cost_res = 0.0;
        for j in cs..ce {
            cost_res += crew_units[j] * crew_rate[j] * dur;
        }

        let ms = mat_off[i] as usize;
        let me = mat_off[i + 1] as usize;
        let mut cost_mat = 0.0;
        if qty.is_finite() {
            for j in ms..me {
                let m_qty = r2(mat_per[j] * qty);
                cost_mat += m_qty * mat_price[j];
            }
        }

        let cost_total = (cost_res + cost_mat).round();
        let cost_res_r = cost_res.round();
        let cost_mat_r = cost_mat.round();

        let o = (dur * ro[i]).round().min(dur).max(1.0);
        let p = (dur * rp[i]).round().max(dur);
        let e = ((o + 4.0 * dur + p) / 6.0).round();

        out.extend_from_slice(&[qty, cost_res_r, cost_mat_r, cost_total, o, dur, p, e]);
    }
    out
}

/// Find the best learned predecessor for each activity lacking predecessors (`i > 0 && has_pred == 0`).
///
/// - `act_has_pred[i]`: 1 if activity already has predecessors
/// - `act_type[i]`: integer type index in `0..n_types`, or `-1` if unclassified
/// - `n_types`: number of work types
/// - `succ_matrix`: row-major `n_types * n_types` learned transition counts (`tb * n_types + ta`)
///
/// Returns `n * 2` `i32`s: `[best_pred_idx (-1 if none), best_count]` for each activity `i`.
pub fn schedgen_enrich_missing_links_typed(
    act_has_pred: &[u8],
    act_type: &[i32],
    n_types: u32,
    succ_matrix: &[u32],
) -> Vec<i32> {
    let n = act_has_pred.len();
    let nt = n_types as usize;
    let mut out = Vec::with_capacity(n * 2);
    for i in 0..n {
        if i == 0 || act_has_pred[i] != 0 || act_type[i] < 0 {
            out.push(-1);
            out.push(0);
            continue;
        }
        let ta = act_type[i] as usize;
        if ta >= nt {
            out.push(-1);
            out.push(0);
            continue;
        }
        let mut best_j: i32 = -1;
        let mut best_n: u32 = 0;
        for (j, &tb_i) in act_type.iter().enumerate().take(i) {
            if tb_i < 0 {
                continue;
            }
            let tb = tb_i as usize;
            if tb >= nt {
                continue;
            }
            let cnt = succ_matrix[tb * nt + ta];
            if cnt > best_n {
                best_n = cnt;
                best_j = j as i32;
            }
        }
        out.push(best_j);
        out.push(best_n as i32);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enrich_calc_and_missing_links() {
        let out = schedgen_enrich_calc_typed(
            &[10.0],
            &[0],
            &[0.0],
            &[12.5],
            &[0.8],
            &[1.3],
            &[0, 1],
            &[2.0],
            &[400.0],
            &[0, 1],
            &[1.5],
            &[20.0],
        );
        assert_eq!(out[0], 125.0);
        assert_eq!(out[1], 8000.0);
        assert_eq!(out[2], 3750.0);
        assert_eq!(out[3], 11750.0);
        assert_eq!(&out[4..8], &[8.0, 10.0, 13.0, 10.0]);

        let lk = schedgen_enrich_missing_links_typed(
            &[0, 0, 1],
            &[0, 1, 1],
            2,
            &[0, 7, 2, 0],
        );
        assert_eq!(lk, vec![-1, 0, 0, 7, -1, 0]);
    }
}
