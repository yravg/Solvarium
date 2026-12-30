//! Reports LD share per activity & capped total (Wave 16: `analysis/reports/ldShare.ts`).
//!
//! Zero-JSON typed-array kernel computing per-activity LD shares and capped aggregate total.

/// Compute per-activity LD shares (`max(0, contrib) * rate`) and capped total.
///
/// - `contrib_wd[i]`: working days added to slip (`NaN` if null)
/// - `rate`: daily LD rate (`NaN` if no rate)
/// - `has_cap`: 1 if cap is set, 0 otherwise
/// - `cap`: LD cap amount
///
/// Returns `n + 1` `f64`s: `[share_0, ..., share_{n-1}, total (NaN if no valid shares or no rate)]`.
pub fn reports_ld_share_batch_typed(
    contrib_wd: &[f64],
    rate: f64,
    has_cap: u8,
    cap: f64,
) -> Vec<f64> {
    let n = contrib_wd.len();
    let mut out = Vec::with_capacity(n + 1);
    if !rate.is_finite() {
        out.resize(n + 1, f64::NAN);
        return out;
    }
    let mut sum = 0.0;
    let mut count = 0usize;
    for &c in contrib_wd {
        if c.is_finite() {
            let s = c.max(0.0) * rate;
            out.push(s);
            sum += s;
            count += 1;
        } else {
            out.push(f64::NAN);
        }
    }
    let total = if count == 0 {
        f64::NAN
    } else if has_cap != 0 && cap.is_finite() {
        sum.min(cap)
    } else {
        sum
    };
    out.push(total);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_shares_and_cap() {
        let out = reports_ld_share_batch_typed(&[5.0, -2.0, f64::NAN, 10.0], 1000.0, 1, 12000.0);
        assert_eq!(out[0], 5000.0);
        assert_eq!(out[1], 0.0);
        assert!(out[2].is_nan());
        assert_eq!(out[3], 10000.0);
        assert_eq!(out[4], 12000.0);
    }
}
