//! ALICE operation continuity & overtime calculation (Wave 16: `analysis/alice/operations.ts`).
//!
//! Zero-JSON typed-array kernel checking operation continuity fit and overtime premium hours.

#[inline]
fn hours_to_days(h: f64, hpd: f64) -> f64 {
    (h / hpd - 1e-6).ceil().max(0.0)
}

/// Evaluate continuity warnings and overtime calendar premium hours in batch.
///
/// - `is_continuous[i]`: 1 if `a.intr?.continuous`
/// - `hours[i]`: `a.alice?.hours` (`NaN` if absent)
/// - `cal_hpd[i]`: operation calendar hours-per-day
/// - `base_hpd`: project default hours-per-day
/// - `ot_hpd`: overtime calendar hours-per-day (10.0)
/// - `req_units[i]`: demand for target overtime resource (`0` if not using target resource)
///
/// Returns `n * 3 + 1` `f64`s:
/// - Per activity: `[continuity_warn (0|1), ot_days (NaN if untouched), premium_hours]`
/// - Trailing value: `total_premium_hours`.
pub fn alice_operations_batch_typed(
    is_continuous: &[u8],
    hours: &[f64],
    cal_hpd: &[f64],
    base_hpd: f64,
    ot_hpd: f64,
    req_units: &[f64],
) -> Vec<f64> {
    let n = is_continuous.len();
    let mut out = Vec::with_capacity(n * 3 + 1);
    let mut total_prem = 0.0;
    for i in 0..n {
        let h = hours[i];
        let valid_h = h.is_finite();
        let warn = if is_continuous[i] != 0 && valid_h && h > cal_hpd[i] {
            1.0
        } else {
            0.0
        };
        let (ot_days, prem) = if req_units[i] != 0.0 && valid_h {
            let d = hours_to_days(h, ot_hpd);
            let p = (h - d * base_hpd).max(0.0) * req_units[i];
            total_prem += p;
            (d, p)
        } else {
            (f64::NAN, 0.0)
        };
        out.extend_from_slice(&[warn, ot_days, prem]);
    }
    out.push(total_prem);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checks_continuity_and_overtime_premium() {
        let out = alice_operations_batch_typed(
            &[1, 1],
            &[10.0, 6.0],
            &[8.0, 8.0],
            8.0,
            10.0,
            &[2.0, 0.0],
        );
        // act 0: warn=1, ot_days=1, prem=(10-8)*2=4; act 1: warn=0, ot_days=NaN, prem=0; total=4
        assert_eq!(out[0], 1.0);
        assert_eq!(out[1], 1.0);
        assert_eq!(out[2], 4.0);
        assert_eq!(out[3], 0.0);
        assert_eq!(out[6], 4.0);
    }
}
