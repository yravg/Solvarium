//! Wave 14 #5: `analysis/reports/simpleBrief.ts` — Simple Mode KPIs & S-curve computation.

#[inline]
fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

#[inline]
fn to_fixed2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

/// Compute Simple Mode KPIs (BAC, EV, PV, AC, SV, CV, SPI, CPI, EAC, ETC, VAC, blFinishDay, varianceDays, critCount, avgPct).
/// `bl_starts` / `bl_finishes`: NaN when absent.
/// `makespan_finish_day`: `finishDayOf(cpm.makespan)` or NaN if `!cpm.ok`.
/// Output: 15 f64s:
///   `[0]` bac, `[1]` ev, `[2]` pv, `[3]` ac, `[4]` sv, `[5]` cv_or_nan,
///   `[6]` spi_or_nan, `[7]` cpi_or_nan, `[8]` eac_or_nan, `[9]` etc_or_nan, `[10]` vac_or_nan,
///   `[11]` blFinishDay_or_nan, `[12]` varianceDays_or_nan, `[13]` critCount, `[14]` avgPct.
#[allow(clippy::too_many_arguments)]
pub fn simple_brief_kpis_typed(
    costs: &[f64],
    pcts: &[f64],
    actual_costs: &[f64],
    bl_starts: &[f64],
    bl_finishes: &[f64],
    sched_starts: &[f64],
    sched_finishes: &[f64],
    tfs: &[f64],
    dd: f64,
    makespan_finish_day: f64,
) -> Vec<f64> {
    let n = costs.len();
    let mut bl_finish_day = f64::NAN;
    let mut bac = 0.0_f64;
    let mut ev = 0.0_f64;
    let mut pv = 0.0_f64;
    let mut ac = 0.0_f64;
    let mut crit_count = 0_u32;
    let mut sum_pct = 0.0_f64;

    for i in 0..n {
        if tfs[i] <= 0.0 {
            crit_count += 1;
        }
        let blf = bl_finishes[i];
        if blf.is_finite() {
            bl_finish_day = if bl_finish_day.is_finite() {
                bl_finish_day.max(blf)
            } else {
                blf
            };
        }
        let c = if costs[i].is_finite() { costs[i] } else { 0.0 };
        bac += c;
        let p_raw = pcts[i];
        sum_pct += p_raw;
        let pct = p_raw.clamp(0.0, 100.0) / 100.0;
        ev += c * pct;
        ac += actual_costs[i];

        let s = if bl_starts[i].is_finite() {
            bl_starts[i]
        } else {
            sched_starts[i]
        };
        let f = if blf.is_finite() {
            blf
        } else {
            sched_finishes[i]
        };
        let plan_pct = if f <= s {
            if dd >= f { 1.0 } else { 0.0 }
        } else if f <= dd {
            1.0
        } else if s >= dd {
            0.0
        } else {
            (dd - s) / (f - s).max(1.0)
        };
        pv += c * plan_pct;
    }

    let variance_days = if bl_finish_day.is_finite() && makespan_finish_day.is_finite() {
        (makespan_finish_day - bl_finish_day).round()
    } else {
        f64::NAN
    };
    let sv = round2(ev - pv);
    let cv = if ac > 0.0 { round2(ev - ac) } else { f64::NAN };
    let spi = if pv > 0.0 {
        to_fixed2(ev / pv)
    } else {
        f64::NAN
    };
    let cpi = if ac > 0.0 {
        to_fixed2(ev / ac)
    } else {
        f64::NAN
    };
    let eac = if ac > 0.0 && cpi.is_finite() && cpi > 0.0 {
        round2(ac + (bac - ev) / cpi)
    } else {
        f64::NAN
    };
    let etc = if eac.is_finite() {
        round2(eac - ac)
    } else {
        f64::NAN
    };
    let vac = if eac.is_finite() {
        round2(bac - eac)
    } else {
        f64::NAN
    };
    let avg_pct = if n > 0 {
        (sum_pct / (n as f64)).round()
    } else {
        0.0
    };

    vec![
        bac,
        ev,
        pv,
        ac,
        sv,
        cv,
        spi,
        cpi,
        eac,
        etc,
        vac,
        bl_finish_day,
        variance_days,
        crit_count as f64,
        avg_pct,
    ]
}

/// Compute S-curve points across `[0..=points_count]`.
/// Output: `(points_count + 1) * 3` f64s: `[day, planned_pct, earned_pct_or_nan]` per point.
#[allow(clippy::too_many_arguments)]
pub fn simple_brief_scurve_typed(
    costs: &[f64],
    durs: &[f64],
    pcts: &[f64],
    starts: &[f64],
    finishes: &[f64],
    dd: f64,
    span: f64,
    points_count: u32,
) -> Vec<f64> {
    let n = costs.len();
    let pts = points_count as usize;
    let mut weights = Vec::with_capacity(n);
    let mut total_weight = 0.0_f64;
    for i in 0..n {
        let c = if costs[i].is_finite() && costs[i] != 0.0 {
            costs[i]
        } else {
            let d = if durs[i].is_finite() && durs[i] != 0.0 {
                durs[i]
            } else {
                1.0
            };
            d * 1000.0
        };
        let w = c.max(1.0);
        weights.push(w);
        total_weight += w;
    }
    if total_weight == 0.0 {
        total_weight = 1.0;
    }

    let mut out = vec![0.0_f64; (pts + 1) * 3];
    for i in 0..=pts {
        let day = (span * (i as f64) / (pts as f64)).round();
        let within_dd = if dd > 0.0 { day <= dd } else { day == 0.0 };
        let dd_frac = if dd > 0.0 {
            (day / dd.max(1.0)).min(1.0)
        } else {
            1.0
        };
        let mut plan_w = 0.0_f64;
        let mut earn_w = 0.0_f64;
        for a in 0..n {
            let w = weights[a];
            let s = starts[a];
            let f = finishes[a];
            let frac = if f <= s {
                if day >= f { 1.0 } else { 0.0 }
            } else if f <= day {
                1.0
            } else if s >= day {
                0.0
            } else {
                (day - s) / (f - s).max(1.0)
            };
            plan_w += w * frac;
            if within_dd {
                let act_pct = pcts[a].clamp(0.0, 100.0) / 100.0;
                earn_w += w * act_pct * dd_frac;
            }
        }
        out[i * 3] = day;
        out[i * 3 + 1] = ((plan_w / total_weight) * 100.0).round().min(100.0);
        out[i * 3 + 2] = if within_dd {
            ((earn_w / total_weight) * 100.0).round().min(100.0)
        } else {
            f64::NAN
        };
    }
    out
}
