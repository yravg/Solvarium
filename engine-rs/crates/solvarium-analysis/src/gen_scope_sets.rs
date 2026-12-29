//! Wave 15: Scope-Set & Zone-Range batch matching kernel (`analysis/gen/scopeSets.ts`).
//!
//! Zero-JSON typed-slice kernels for:
//! - `gen_scope_sets_range_match_typed`: batch numeric range matching (`from <= v < to`) across
//!   scope items × zone ranges and aggregate `[n, qty, cost]` totals (`matchSet` / `zonesOf`)

/// Batch evaluate range-based zone membership and compute per-zone `[n, qty, cost]` totals.
///
/// - `scope_val`: numeric chainage / tag value per scope item (`NaN` if missing/non-numeric)
/// - `scope_qty`: quantity per scope item
/// - `scope_unit_cost`: unit cost per scope item
/// - `zone_from`, `zone_to`: `[from, to)` bounds per zone item
///
/// Output layout:
/// - `[0 .. 3 * n_zones]`: `[count_z, qty_z, cost_z, ...]`
/// - `[3 * n_zones .. 3 * n_zones + n_scope]`: matched zone count per scope item (for `locationCheck`: `0 = none`, `1 = fine`, `>1 = many`)
pub fn gen_scope_sets_range_match_typed(
    scope_val: &[f64],
    scope_qty: &[f64],
    scope_unit_cost: &[f64],
    zone_from: &[f64],
    zone_to: &[f64],
) -> Vec<f64> {
    let ns = scope_val
        .len()
        .min(scope_qty.len())
        .min(scope_unit_cost.len());
    let nz = zone_from.len().min(zone_to.len());

    let mut z_cnt = vec![0.0f64; nz];
    let mut z_qty = vec![0.0f64; nz];
    let mut z_cost = vec![0.0f64; nz];
    let mut s_hits = vec![0.0f64; ns];

    for si in 0..ns {
        let v = scope_val[si];
        if !v.is_finite() {
            continue;
        }
        let q = scope_qty[si];
        let c = q * scope_unit_cost[si];
        let mut hits = 0u32;
        for zi in 0..nz {
            if v >= zone_from[zi] && v < zone_to[zi] {
                z_cnt[zi] += 1.0;
                z_qty[zi] += q;
                z_cost[zi] += c;
                hits += 1;
            }
        }
        s_hits[si] = hits as f64;
    }

    let mut out = Vec::with_capacity(nz * 3 + ns);
    for zi in 0..nz {
        out.push(z_cnt[zi]);
        out.push(z_qty[zi]);
        out.push(z_cost[zi]);
    }
    out.extend_from_slice(&s_hits);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn range_match_computes_counts_and_totals() {
        let out = gen_scope_sets_range_match_typed(
            &[50.0, 150.0, f64::NAN],
            &[10.0, 20.0, 5.0],
            &[2.0, 3.0, 1.0],
            &[0.0, 100.0],
            &[100.0, 200.0],
        );
        assert_eq!(out, vec![1.0, 10.0, 20.0, 1.0, 20.0, 60.0, 1.0, 1.0, 0.0]);
    }
}
