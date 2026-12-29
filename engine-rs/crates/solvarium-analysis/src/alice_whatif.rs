//! ALICE What-If scenario comparison & cap validation (Wave 16: `analysis/alice/whatIf.ts`).
//!
//! Zero-JSON typed-array kernels for batch scenario delta comparison and lever cap validation.

#[inline]
fn r2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

/// Batch compute What-If scenario deltas against a base plan (`[days_delta, cost_delta]` per scenario).
pub fn alice_whatif_compare_batch_typed(
    base_finish: f64,
    base_cost: f64,
    scen_finish: &[f64],
    scen_cost: &[f64],
) -> Vec<f64> {
    let n = scen_finish.len().min(scen_cost.len());
    let mut out = Vec::with_capacity(n * 2);
    for i in 0..n {
        out.push(scen_finish[i] - base_finish);
        out.push(r2(scen_cost[i] - base_cost));
    }
    out
}

/// Validate What-If resource cap overrides.
///
/// - `res_exists[i]`: 1 if resource id exists in project, 0 otherwise
/// - `cap_val[i]`: requested numeric cap
///
/// Returns `n` `i32` status codes: `0 = valid`, `1 = missing resource`, `2 = invalid count (<1 or non-integer)`.
pub fn alice_whatif_cap_validate_typed(res_exists: &[u8], cap_val: &[f64]) -> Vec<i32> {
    let n = res_exists.len().min(cap_val.len());
    let mut out = Vec::with_capacity(n);
    for i in 0..n {
        if res_exists[i] == 0 {
            out.push(1);
        } else {
            let v = cap_val[i];
            if v.is_finite() && v >= 1.0 && v.fract() == 0.0 {
                out.push(0);
            } else {
                out.push(2);
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_scenarios_and_validates_caps() {
        let cmp =
            alice_whatif_compare_batch_typed(100.0, 50000.0, &[92.0, 105.0], &[52345.678, 49000.0]);
        assert_eq!(cmp, vec![-8.0, 2345.68, 5.0, -1000.0]);
        let val = alice_whatif_cap_validate_typed(&[1, 0, 1, 1], &[3.0, 2.0, 0.0, 1.5]);
        assert_eq!(val, vec![0, 1, 2, 2]);
    }
}
