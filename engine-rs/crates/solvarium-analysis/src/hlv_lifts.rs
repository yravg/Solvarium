//! HLV Lift Register hook-load / crane-utilisation evaluator & DPR period KPI aggregator
//! (Wave 11: `analysis/xlg/hlvLifts.ts`).

const UTIL_FLAG: f64 = 0.9;

#[inline]
fn round_dp(x: f64, dp: i32) -> f64 {
    let f = 10_f64.powi(dp);
    (x * f + 0.5).floor() / f
}

/// Evaluates hook load, crane utilisation, 90% flag, and sign-off requirement per lift.
/// Returns `n * 4` f64s: `[hook, util_pct, flag (0/1), signoff_needed (0/1)]`.
pub fn hlv_lift_register_typed(
    dry: &[f64],
    rig: &[f64],
    daf: &[f64],
    cont: &[f64],
    cap: &[f64],
    has_signoff: &[u8],
) -> Vec<f64> {
    let n = dry
        .len()
        .min(rig.len())
        .min(daf.len())
        .min(cont.len())
        .min(cap.len())
        .min(has_signoff.len());
    let mut out = Vec::with_capacity(n * 4);
    for i in 0..n {
        let hook = (dry[i] + rig[i]) * daf[i] * (1.0 + cont[i]);
        let util = hook / cap[i];
        let flag = util > UTIL_FLAG;
        let sign_off_needed = flag && has_signoff[i] == 0;
        out.push(round_dp(hook, 1));
        out.push(round_dp(util * 100.0, 1));
        out.push(if flag { 1.0 } else { 0.0 });
        out.push(if sign_off_needed { 1.0 } else { 0.0 });
    }
    out
}

/// Aggregates HLV lift and pile KPIs for a DPR period `[from, to)`.
/// `done_times[i]` = NaN when not yet lifted.
/// Returns `[lifts_in_period, dry_t, lifted_total, total_lifts, piles_driven, piles_total, h_per_pile (NaN if 0)]`.
pub fn hlv_lift_kpis_typed(
    dry: &[f64],
    done_times: &[f64],
    pile_pen: &[f64],
    pile_hours: &[f64],
    from: f64,
    to: f64,
) -> Vec<f64> {
    let nl = dry.len().min(done_times.len());
    let mut lifts_day = 0u32;
    let mut dry_t = 0.0f64;
    let mut lifted = 0u32;
    for i in 0..nl {
        let d = done_times[i];
        if !d.is_nan() {
            lifted += 1;
            if d >= from && d < to {
                lifts_day += 1;
                dry_t += dry[i];
            }
        }
    }
    let np = pile_pen.len().min(pile_hours.len());
    let mut driven = 0u32;
    let mut hours = 0.0f64;
    for i in 0..np {
        if pile_pen[i] > 0.0 {
            driven += 1;
            hours += pile_hours[i];
        }
    }
    let h_per_pile = if driven > 0 {
        round_dp(hours / driven as f64, 1)
    } else {
        f64::NAN
    };
    vec![
        lifts_day as f64,
        round_dp(dry_t, 1),
        lifted as f64,
        nl as f64,
        driven as f64,
        np as f64,
        h_per_pile,
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_lift_register_and_kpis() {
        let r = hlv_lift_register_typed(
            &[400.0, 500.0],
            &[40.0, 50.0],
            &[1.1, 1.1],
            &[0.05, 0.1],
            &[600.0, 600.0],
            &[0, 0],
        );
        assert_eq!(r[2], 0.0);
        assert_eq!(r[6], 1.0);
        assert_eq!(r[7], 1.0);
        let k = hlv_lift_kpis_typed(
            &[400.0, 500.0],
            &[100.0, f64::NAN],
            &[25.0, 0.0],
            &[12.0, 0.0],
            0.0,
            200.0,
        );
        assert_eq!(k[0], 1.0);
        assert_eq!(k[1], 400.0);
        assert_eq!(k[4], 1.0);
        assert_eq!(k[6], 12.0);
    }
}
