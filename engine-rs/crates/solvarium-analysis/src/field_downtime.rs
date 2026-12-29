//! Offshore vessel downtime campaign, claimable standby, balance check, and per-day aggregation
//! (Wave 11: `analysis/xlg/fieldDowntime.ts`).

use std::collections::BTreeMap;

#[inline]
fn round_dp(x: f64, dp: i32) -> f64 {
    let f = 10_f64.powi(dp);
    (x * f + 0.5).floor() / f
}

#[inline]
fn h2(min: f64) -> f64 {
    round_dp(min / 60.0, 2)
}

/// Aggregates vessel downtime summary across campaigns, claims, balance, and sorted per-day buckets.
/// `group_codes`: 0 = Weather, 1 = Operator, 2 = Contractor, 3 = Equipment.
/// `weather_codes`: 0 = none/null, 1 = agreed, 2 = not agreed, 3 = open.
/// `vessel_rep`: NaN when not reported.
/// Returns:
/// - `n_vessels * 20` f64s: per vessel `[events, calendarH, downH, pctCal, weatherH, pctWeather, wxAgreed, wxOpen, operator, contractor, equipment, criticalH, nonCriticalH, claimable, days, notAgreed, open, toResolve, sum, balanceOk]`
/// - followed by for each vessel: `[n_days, (day_id, critical_h, non_critical_h)...]`
#[allow(clippy::too_many_arguments)]
pub fn field_downtime_summary_typed(
    vessel_ids: &[u32],
    day_ids: &[i32],
    mins: &[f64],
    group_codes: &[u8],
    weather_codes: &[u8],
    critical_flags: &[u8],
    vessel_cal: &[f64],
    vessel_rep: &[f64],
    n_vessels: u32,
) -> Vec<f64> {
    let nv = n_vessels as usize;
    let n = vessel_ids
        .len()
        .min(day_ids.len())
        .min(mins.len())
        .min(group_codes.len())
        .min(weather_codes.len())
        .min(critical_flags.len());

    let mut ev_count = vec![0u32; nv];
    let mut down_min = vec![0.0f64; nv];
    let mut wx_min = vec![0.0f64; nv];
    let mut wx_agreed_min = vec![0.0f64; nv];
    let mut wx_open_min = vec![0.0f64; nv];
    let mut op_min = vec![0.0f64; nv];
    let mut ctr_min = vec![0.0f64; nv];
    let mut eq_min = vec![0.0f64; nv];
    let mut crit_min = vec![0.0f64; nv];
    let mut non_crit_min = vec![0.0f64; nv];
    let mut claim_min = vec![0.0f64; nv];
    let mut not_agreed_min = vec![0.0f64; nv];
    let mut open_min = vec![0.0f64; nv];
    let mut per_day: Vec<BTreeMap<i32, (f64, f64)>> = vec![BTreeMap::new(); nv];

    for i in 0..n {
        let v = vessel_ids[i] as usize;
        if v >= nv {
            continue;
        }
        let m = mins[i];
        let g = group_codes[i];
        let w = weather_codes[i];
        let c = critical_flags[i] != 0;

        ev_count[v] += 1;
        down_min[v] += m;
        match g {
            0 => {
                wx_min[v] += m;
                if w == 1 {
                    wx_agreed_min[v] += m;
                    claim_min[v] += m;
                } else {
                    wx_open_min[v] += m;
                }
            }
            1 => {
                op_min[v] += m;
                claim_min[v] += m;
            }
            2 => ctr_min[v] += m,
            3 => eq_min[v] += m,
            _ => {}
        }
        if w == 2 {
            not_agreed_min[v] += m;
        } else if w == 3 {
            open_min[v] += m;
        }
        if c {
            crit_min[v] += m;
        } else {
            non_crit_min[v] += m;
        }
        let entry = per_day[v].entry(day_ids[i]).or_insert((0.0, 0.0));
        if c {
            entry.0 += m;
        } else {
            entry.1 += m;
        }
    }

    let mut out = Vec::with_capacity(nv * 21);
    for v in 0..nv {
        let cal = if v < vessel_cal.len() {
            vessel_cal[v]
        } else {
            0.0
        };
        let down = down_min[v];
        let down_h = h2(down);
        let pct_cal = if cal != 0.0 {
            round_dp(down / 60.0 / cal * 100.0, 1)
        } else {
            f64::NAN
        };
        let wx = wx_min[v];
        let pct_wx = if down != 0.0 {
            round_dp(wx / down * 100.0, 1)
        } else {
            f64::NAN
        };
        let claimable = h2(claim_min[v]);
        let days = round_dp(claim_min[v] / 60.0 / 24.0, 1);
        let na_h = h2(not_agreed_min[v]);
        let op_h = h2(open_min[v]);
        let to_res = h2(not_agreed_min[v] + open_min[v]);
        let rep = if v < vessel_rep.len() {
            vessel_rep[v]
        } else {
            f64::NAN
        };
        let bal_ok = if rep.is_nan() || (rep - down_h).abs() < 0.005 {
            1.0
        } else {
            0.0
        };
        out.push(ev_count[v] as f64);
        out.push(cal);
        out.push(down_h);
        out.push(pct_cal);
        out.push(h2(wx));
        out.push(pct_wx);
        out.push(h2(wx_agreed_min[v]));
        out.push(h2(wx_open_min[v]));
        out.push(h2(op_min[v]));
        out.push(h2(ctr_min[v]));
        out.push(h2(eq_min[v]));
        out.push(h2(crit_min[v]));
        out.push(h2(non_crit_min[v]));
        out.push(claimable);
        out.push(days);
        out.push(na_h);
        out.push(op_h);
        out.push(to_res);
        out.push(down_h);
        out.push(bal_ok);
    }
    for pd in &per_day {
        out.push(pd.len() as f64);
        for (&d, &(cm, ncm)) in pd {
            out.push(d as f64);
            out.push(h2(cm));
            out.push(h2(ncm));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_downtime_summary() {
        let out = field_downtime_summary_typed(
            &[0, 0],
            &[100, 100],
            &[120.0, 60.0],
            &[0, 1],
            &[1, 0],
            &[1, 0],
            &[24.0],
            &[3.0],
            1,
        );
        assert_eq!(out[0], 2.0);
        assert_eq!(out[2], 3.0);
        assert_eq!(out[13], 3.0);
        assert_eq!(out[19], 1.0);
        assert_eq!(out[20], 1.0);
    }
}
