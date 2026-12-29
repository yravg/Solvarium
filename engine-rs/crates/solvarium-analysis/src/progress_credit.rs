//! Rules-of-credit & installed-quantity progress calculation (Wave 16: `analysis/progress/credit.ts`).
//!
//! Zero-JSON typed-array kernels for batch credit % and quantity % computation.

#[inline]
fn r1(v: f64) -> f64 {
    (v * 10.0).round() / 10.0
}

/// Batch compute rule-of-credit % complete for `n` rows.
///
/// - `step_off` (`n + 1`): CSR offsets into `step_w` and `step_done`
/// - `step_w`: step weights
/// - `step_done`: step completion shares (clamped to `[0, 1]`, non-finite -> 0)
pub fn progress_credit_batch_typed(
    step_off: &[u32],
    step_w: &[f64],
    step_done: &[f64],
) -> Vec<f64> {
    let n = step_off.len().saturating_sub(1);
    let mut out = Vec::with_capacity(n);
    for i in 0..n {
        let s = step_off[i] as usize;
        let e = step_off[i + 1] as usize;
        let mut sum = 0.0;
        for j in s..e {
            let d = if step_done[j].is_finite() {
                step_done[j].clamp(0.0, 1.0)
            } else {
                0.0
            };
            sum += step_w[j] * d;
        }
        out.push(r1(sum));
    }
    out
}

/// Batch compute installed-quantity % complete (`min(100, round1(installed / total * 100))`).
///
/// Returns `NaN` when `installed` or `total` is non-finite, `total <= 0`, or `installed < 0`.
pub fn progress_qty_pct_batch_typed(installed: &[f64], total: &[f64]) -> Vec<f64> {
    let n = installed.len().min(total.len());
    let mut out = Vec::with_capacity(n);
    for i in 0..n {
        let ins = installed[i];
        let tot = total[i];
        if !ins.is_finite() || !tot.is_finite() || tot <= 0.0 || ins < 0.0 {
            out.push(f64::NAN);
        } else {
            out.push(r1((ins / tot) * 100.0).min(100.0));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn credit_and_qty_batch() {
        let c = progress_credit_batch_typed(&[0, 3], &[60.0, 30.0, 10.0], &[1.0, 0.5, 0.0]);
        assert_eq!(c, vec![75.0]);
        let q = progress_qty_pct_batch_typed(&[120.0, 350.0, -1.0], &[300.0, 300.0, 100.0]);
        assert_eq!(q[0], 40.0);
        assert_eq!(q[1], 100.0);
        assert!(q[2].is_nan());
    }
}
