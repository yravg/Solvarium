//! Contract-Date Risk P-Dates, LD Exposure against cap, and EoT Notice Time-Bar tracker
//! (Wave 11: `analysis/xlg/cdRisk.ts`).

use crate::acumen_stats::acumen_p_value_sorted;

/// Computes Acumen P-value finish days (rounded to whole day) and probability of meeting `required_day`.
/// Returns `[n, meet, p_day[0], ..., p_day[p_values.len() - 1]]`.
pub fn cd_risk_pdates_typed(samples: &[f64], required_day: f64, p_values: &[f64]) -> Vec<f64> {
    if samples.is_empty() {
        return vec![0.0, 0.0];
    }
    let mut sorted = samples.to_vec();
    sorted.sort_by(|a, b| a.total_cmp(b));
    let n = sorted.len() as f64;
    let meet = sorted.iter().filter(|&&d| d <= required_day).count() as f64 / n;
    let mut out = Vec::with_capacity(2 + p_values.len());
    out.push(n);
    out.push(meet);
    for &p in p_values {
        let v = acumen_p_value_sorted(&sorted, p);
        out.push((v + 0.5).floor());
    }
    out
}

/// Computes per-CD LD days/USD, P80 days/USD, totals, cap, and P80-of-cap ratio.
/// Missing dates are encoded as `f64::NAN`.
/// Returns `[total, p80_total, cap_or_nan, p80_of_cap_or_nan, (days, usd, p80_days, p80_usd)...]`.
pub fn cd_risk_ld_exposure_typed(
    req_days: &[f64],
    fc_days: &[f64],
    p80_days: &[f64],
    rate: f64,
    has_cap: u8,
    cap_pct: f64,
    cap_of: f64,
) -> Vec<f64> {
    let n = req_days.len().min(fc_days.len()).min(p80_days.len());
    let mut out = Vec::with_capacity(4 + n * 4);
    out.resize(4, 0.0);
    let mut total = 0.0f64;
    let mut p80_total = 0.0f64;
    for i in 0..n {
        let req = req_days[i];
        let fc = fc_days[i];
        let p80 = p80_days[i];
        let (d, usd) = if fc.is_nan() {
            (f64::NAN, f64::NAN)
        } else {
            let dd = (fc - req).max(0.0);
            let u = dd * rate;
            total += u;
            (dd, u)
        };
        let (p80_d, p80_u) = if p80.is_nan() {
            (f64::NAN, f64::NAN)
        } else {
            let dd = (p80 - req).max(0.0);
            let u = dd * rate;
            p80_total += u;
            (dd, u)
        };
        out.push(d);
        out.push(usd);
        out.push(p80_d);
        out.push(p80_u);
    }
    let cap = if has_cap != 0 {
        ((cap_pct / 100.0) * cap_of + 0.5).floor()
    } else {
        f64::NAN
    };
    let p80_of_cap = if !cap.is_nan() && cap != 0.0 {
        p80_total / cap
    } else {
        f64::NAN
    };
    out[0] = total;
    out[1] = p80_total;
    out[2] = cap;
    out[3] = p80_of_cap;
    out
}

/// Evaluates EoT notification and notice time-bars.
/// Missing dates are encoded as `i32::MIN`.
/// Status codes: 0 = "in time", 1 = "late", 2 = "barred", 3 = "open".
/// Returns `n * 4` i32s: `[notify_due, notice_due, status_code, late_days]`.
pub fn cd_risk_eot_tracker_typed(
    first_days: &[i32],
    notified_days: &[i32],
    noticed_days: &[i32],
    notify_days: i32,
    notice_days: i32,
    data_date: i32,
) -> Vec<i32> {
    let n = first_days
        .len()
        .min(notified_days.len())
        .min(noticed_days.len());
    let mut out = Vec::with_capacity(n * 4);
    for i in 0..n {
        let first = first_days[i];
        let notify_due = first + notify_days;
        let notice_due = first + notice_days;
        let notified = notified_days[i];
        let noticed = noticed_days[i];
        let (status, late) = if noticed != i32::MIN {
            if noticed > notice_due {
                (2, noticed - notice_due)
            } else if notified != i32::MIN && notified > notify_due {
                (1, notified - notify_due)
            } else {
                (0, 0)
            }
        } else if data_date > notice_due {
            (2, data_date - notice_due)
        } else {
            (3, 0)
        };
        out.push(notify_due);
        out.push(notice_due);
        out.push(status);
        out.push(late);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_cd_risk() {
        let pd = cd_risk_pdates_typed(&[100.0, 102.0, 104.0, 106.0, 110.0], 104.0, &[50.0, 80.0]);
        assert_eq!(pd[0], 5.0);
        assert!((pd[1] - 0.6).abs() < 1e-12);
        let ld = cd_risk_ld_exposure_typed(
            &[100.0, 110.0],
            &[105.0, 108.0],
            &[110.0, 115.0],
            1000.0,
            1,
            10.0,
            500_000.0,
        );
        assert_eq!(ld[0], 5000.0);
        assert_eq!(ld[1], 15000.0);
        assert_eq!(ld[2], 50000.0);
        assert!((ld[3] - 0.3).abs() < 1e-12);
        let eot =
            cd_risk_eot_tracker_typed(&[100, 100], &[110, i32::MIN], &[120, i32::MIN], 7, 28, 135);
        assert_eq!(eot, vec![107, 128, 1, 3, 107, 128, 2, 7]);
    }
}
