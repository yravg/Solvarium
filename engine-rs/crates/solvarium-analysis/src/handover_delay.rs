//! Wave 14 #4: `analysis/value/handoverDelay.ts` — forensic delay attribution & entitlement reconciliation.

#[inline]
fn round2(n: f64) -> f64 {
    if !n.is_finite() {
        return 0.0;
    }
    (n * 100.0).round() / 100.0
}

/// Classify TIA events and compute full forensic delay split + LD / prolongation entitlement.
/// `ev_party`: 0=employer, 1=contractor, 2=neutral.
/// `ev_concurrent`: 0 or 1.
/// `ev_impact`: non-negative impact working days per event.
/// `ld_cap`: NaN if uncapped.
/// Output: 15 f64s:
///   `[0]` grossDelayWd
///   `[1]` excusableWd
///   `[2]` excusableCompensableWd
///   `[3]` excusableNonCompensableWd
///   `[4]` concurrentWd
///   `[5]` nonExcusableWd
///   `[6]` reconciled (1.0 or 0.0)
///   `[7]` contractorTaggedWd
///   `[8]` effectiveTargetWd
///   `[9]` adjustedLateWd
///   `[10]` grossLdExposure
///   `[11]` adjustedLdExposure
///   `[12]` ldReliefUsd
///   `[13]` prolongationRecoveryUsd
///   `[14]` totalEntitlementUsd
#[allow(clippy::too_many_arguments)]
pub fn handover_delay_split_typed(
    ev_party: &[u8],
    ev_concurrent: &[u8],
    ev_impact: &[f64],
    eval_finish_wd: f64,
    baseline_wd: f64,
    ab_completion_wd: f64,
    eot_awarded: f64,
    base_target_wd: f64,
    ld_per_day: f64,
    ld_cap: f64,
    gross_ld_exposure: f64,
    daily_indirect_cost: f64,
) -> Vec<f64> {
    let n = ev_party.len().min(ev_concurrent.len()).min(ev_impact.len());
    let mut raw_emp = 0.0_f64;
    let mut raw_neu = 0.0_f64;
    let mut raw_ctr = 0.0_f64;
    let mut raw_conc = 0.0_f64;

    for i in 0..n {
        let imp = round2(ev_impact[i].max(0.0));
        let party = ev_party[i];
        let is_conc = ev_concurrent[i] != 0;
        if party == 0 && !is_conc {
            raw_emp += imp;
        } else if party == 0 && is_conc {
            raw_conc += imp;
        } else if party == 2 {
            raw_neu += imp;
        } else {
            raw_ctr += imp;
        }
    }

    let cpm_slip = round2(eval_finish_wd - baseline_wd).max(0.0);
    let ab_slip = if ab_completion_wd > 0.0 {
        ab_completion_wd
    } else {
        0.0
    };
    let tia_total_exc = round2(raw_emp + raw_neu + raw_conc);
    let gross_delay = round2(
        cpm_slip
            .max(ab_slip)
            .max(tia_total_exc + raw_ctr)
            .max(eot_awarded),
    );

    let exc_comp = round2(gross_delay.min(raw_emp));
    let rem_after_comp = round2((gross_delay - exc_comp).max(0.0));
    let conc_wd = round2(rem_after_comp.min(raw_conc));
    let rem_after_conc = round2((rem_after_comp - conc_wd).max(0.0));
    let mut exc_weather = round2(rem_after_conc.min(raw_neu));

    let tia_exc_sum = round2(exc_comp + conc_wd + exc_weather);
    if eot_awarded > tia_exc_sum {
        let extra = round2((gross_delay - tia_exc_sum).min(eot_awarded - tia_exc_sum));
        exc_weather = round2(exc_weather + extra);
    }

    let exc_non_comp = round2(conc_wd + exc_weather);
    let exc_wd = round2(exc_comp + exc_non_comp);
    let non_exc_wd = round2((gross_delay - exc_wd).max(0.0));
    let reconciled = if ((exc_wd + non_exc_wd) - gross_delay).abs() <= 1e-6 {
        1.0
    } else {
        0.0
    };

    let eff_target = round2(base_target_wd + exc_wd);
    let adj_late = round2((eval_finish_wd - eff_target).max(0.0));
    let raw_adj_ld = adj_late * ld_per_day;
    let adj_ld = round2(if ld_cap.is_finite() {
        ld_cap.min(raw_adj_ld)
    } else {
        raw_adj_ld
    });
    let gross_ld = round2(gross_ld_exposure);
    let ld_relief = round2((gross_ld - adj_ld).max(0.0));
    let prol_rec = round2(exc_comp * daily_indirect_cost);
    let total_ent = round2(ld_relief + prol_rec);

    vec![
        gross_delay,
        exc_wd,
        exc_comp,
        exc_non_comp,
        conc_wd,
        non_exc_wd,
        reconciled,
        round2(raw_ctr),
        eff_target,
        adj_late,
        gross_ld,
        adj_ld,
        ld_relief,
        prol_rec,
        total_ent,
    ]
}
