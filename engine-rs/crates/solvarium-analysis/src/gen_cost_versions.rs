//! Intelligent Scheduling cost version rollup & comparison (Wave 16: `analysis/gen/costVersions.ts`).
//!
//! Zero-JSON typed-array kernels for BoQ cost-version aggregation and A-vs-B version diffing.

#[inline]
fn r2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

/// Aggregate BoQ scope quantities per cost item code and compute rounded total cost.
///
/// - `n_codes`: number of distinct cost item codes
/// - `scope_code[i]`: code index in `0..n_codes`
/// - `scope_qty[i]`: row quantity
/// - `code_unit_cost[c]`: unit cost for code `c`
///
/// Returns `n_codes + 1` `f64`s: `[qty_0, ..., qty_{n_codes-1}, total_cost]`.
pub fn gen_cost_version_rollup_typed(
    n_codes: u32,
    scope_code: &[u32],
    scope_qty: &[f64],
    code_unit_cost: &[f64],
) -> Vec<f64> {
    let nc = n_codes as usize;
    let mut qtys = vec![0.0f64; nc];
    for i in 0..scope_code.len() {
        let c = scope_code[i] as usize;
        if c < nc && scope_qty[i].is_finite() {
            qtys[c] += scope_qty[i];
        }
    }
    let mut total = 0.0;
    for c in 0..nc {
        let uc = if c < code_unit_cost.len() && code_unit_cost[c].is_finite() {
            code_unit_cost[c]
        } else {
            0.0
        };
        total += qtys[c] * uc;
    }
    qtys.push(r2(total));
    qtys
}

/// Compare two cost versions across aligned sorted codes.
///
/// - `a_present[c]`, `b_present[c]`: 1 if code present in version A / B
/// - `a_qty`, `a_unit`, `b_qty`, `b_unit`: quantities and unit costs
/// - `a_total`, `b_total`: version totals
///
/// Returns `n_codes * 4 + 1` `f64`s:
/// - Per code: `[val_a (NaN if absent), val_b (NaN if absent), change, state_code]`
///   where `state_code`: `0=same, 1=changed, 2=new, 3=gone`
/// - Trailing value: `round2(b_total - a_total)`.
#[allow(clippy::too_many_arguments)]
pub fn gen_cost_compare_typed(
    a_present: &[u8],
    a_qty: &[f64],
    a_unit: &[f64],
    b_present: &[u8],
    b_qty: &[f64],
    b_unit: &[f64],
    a_total: f64,
    b_total: f64,
) -> Vec<f64> {
    let nc = a_present.len();
    let mut out = Vec::with_capacity(nc * 4 + 1);
    for c in 0..nc {
        let has_a = a_present[c] != 0;
        let has_b = b_present[c] != 0;
        let x = if has_a {
            r2(a_qty[c] * a_unit[c])
        } else {
            f64::NAN
        };
        let y = if has_b {
            r2(b_qty[c] * b_unit[c])
        } else {
            f64::NAN
        };
        let change = r2((if has_b { y } else { 0.0 }) - (if has_a { x } else { 0.0 }));
        let state = if !has_a {
            2.0
        } else if !has_b {
            3.0
        } else if x == y {
            0.0
        } else {
            1.0
        };
        out.extend_from_slice(&[x, y, change, state]);
    }
    out.push(r2(b_total - a_total));
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cost_rollup_and_compare() {
        let r = gen_cost_version_rollup_typed(2, &[0, 0, 1], &[10.0, 5.0, 2.0], &[100.0, 50.0]);
        assert_eq!(r, vec![15.0, 2.0, 1600.0]);
        let cmp = gen_cost_compare_typed(
            &[1, 1, 0],
            &[10.0, 5.0, 0.0],
            &[10.0, 10.0, 0.0],
            &[1, 0, 1],
            &[12.0, 0.0, 3.0],
            &[10.0, 0.0, 20.0],
            150.0,
            180.0,
        );
        assert_eq!(cmp[3], 1.0); // changed
        assert_eq!(cmp[7], 3.0); // gone
        assert_eq!(cmp[11], 2.0); // new
        assert_eq!(cmp[12], 30.0); // delta
    }
}
