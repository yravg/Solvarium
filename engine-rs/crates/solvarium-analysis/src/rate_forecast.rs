//! XLG Earned-vs-Planned curve, 3-day rolling rate alarm, and weekly production report
//! (Wave 11: `analysis/xlg/rateForecast.ts`).

#[inline]
fn round_dp(x: f64, dp: i32) -> f64 {
    let f = 10_f64.powi(dp);
    (x * f + 0.5).floor() / f
}

/// Computes earned-vs-planned cumulative curve and summary metrics.
/// `day_offsets[i] = daysBetween(planStart, days[i].date)`.
/// Returns `[earned, planned, earned_pct, complete_pct, rolling7, (cum, plan_cum, earned_pct, avg3)...]`.
pub fn xlg_earned_vs_planned_typed(
    day_offsets: &[f64],
    qtys: &[f64],
    plan_rate: f64,
    total: f64,
) -> Vec<f64> {
    let n = day_offsets.len().min(qtys.len());
    if n == 0 {
        return vec![0.0; 5];
    }
    let mut out = Vec::with_capacity(5 + n * 4);
    out.resize(5, 0.0);
    let mut cum = 0.0f64;
    let mut last_plan = 0.0f64;
    let mut last_ep = 0.0f64;
    for i in 0..n {
        cum += qtys[i];
        let plan_cum = plan_rate * (day_offsets[i] + 1.0);
        let ep = (cum / plan_cum * 100.0 + 0.5).floor();
        let avg3 = if i >= 2 {
            round_dp((qtys[i - 2] + qtys[i - 1] + qtys[i]) / 3.0, 1)
        } else {
            f64::NAN
        };
        out.push(cum);
        out.push(plan_cum);
        out.push(ep);
        out.push(avg3);
        last_plan = plan_cum;
        last_ep = ep;
    }
    let r7_start = n.saturating_sub(7);
    let r7_sum: f64 = qtys[r7_start..n].iter().sum();
    let r7 = round_dp(r7_sum / ((n - r7_start) as f64), 1);
    out[0] = cum;
    out[1] = last_plan;
    out[2] = last_ep;
    out[3] = round_dp(cum / total * 100.0, 1);
    out[4] = r7;
    out
}

/// Evaluates the 3-day rolling rate alarm state machine.
/// Returns per-row state codes: 0 = "", 1 = "raised", 2 = "on", 3 = "cleared".
pub fn xlg_rate_alarm_typed(avg3: &[f64], p10: f64) -> Vec<u8> {
    let mut out = Vec::with_capacity(avg3.len());
    let mut on = false;
    for &v in avg3 {
        if v.is_nan() {
            out.push(0);
        } else if !on && v < p10 {
            on = true;
            out.push(1);
        } else if on && v >= p10 {
            on = false;
            out.push(3);
        } else if on {
            out.push(2);
        } else {
            out.push(0);
        }
    }
    out
}

/// Aggregates weekly production report over `[from_day, to_day]`.
/// Returns `[joints, per_day, prod_min, per_prod_h (NaN if 0), u]`.
pub fn xlg_weekly_report_typed(
    day_nums: &[i32],
    qtys: &[f64],
    prod_mins: &[f64],
    from_day: i32,
    to_day: i32,
) -> Vec<f64> {
    let n = day_nums.len().min(qtys.len()).min(prod_mins.len());
    let mut joints = 0.0f64;
    let mut prod_min = 0.0f64;
    for i in 0..n {
        if day_nums[i] >= from_day && day_nums[i] <= to_day {
            joints += qtys[i];
            prod_min += prod_mins[i];
        }
    }
    let span = ((to_day - from_day) + 1) as f64;
    let per_day = round_dp(joints / span, 1);
    let per_prod_h = if prod_min != 0.0 {
        round_dp(joints / (prod_min / 60.0), 2)
    } else {
        f64::NAN
    };
    let u = round_dp(prod_min / 60.0 / (24.0 * span), 2);
    vec![joints, per_day, prod_min, per_prod_h, u]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_earned_alarm_weekly() {
        let ep = xlg_earned_vs_planned_typed(
            &[0.0, 1.0, 2.0, 3.0],
            &[50.0, 40.0, 30.0, 70.0],
            50.0,
            500.0,
        );
        assert_eq!(ep[0], 190.0);
        assert_eq!(ep[1], 200.0);
        assert_eq!(ep[2], 95.0);
        assert_eq!(ep[3], 38.0);
        let alarm = xlg_rate_alarm_typed(&[f64::NAN, f64::NAN, 40.0, 38.0, 52.0], 45.0);
        assert_eq!(alarm, vec![0, 0, 1, 2, 3]);
        let wk = xlg_weekly_report_typed(
            &[10, 11, 12],
            &[50.0, 60.0, 70.0],
            &[720.0, 720.0, 720.0],
            10,
            12,
        );
        assert_eq!(wk[0], 180.0);
        assert_eq!(wk[1], 60.0);
        assert_eq!(wk[3], 5.0);
    }
}
