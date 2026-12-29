//! Zero-JSON typed-buffer Baseline EVM, WBS Rollup & S-Curve engine
//! (Wave 8: `app/src/analysis/baselines/baselineSync.ts`).

#[inline]
fn js_round(x: f64) -> f64 {
    (x + 0.5).floor()
}

#[inline]
fn r2(v: f64) -> f64 {
    js_round(v * 100.0) / 100.0
}

#[inline]
fn safe_div(a: f64, b: f64) -> f64 {
    if !a.is_finite() || !b.is_finite() || b == 0.0 {
        return f64::NAN;
    }
    let q = a / b;
    if q.is_finite() {
        r2(q)
    } else {
        f64::NAN
    }
}

/// Computes project-level Baseline EVM KPIs, per-WBS rollups, and time-phased S-Curve buckets
/// in a single zero-JSON pass.
///
/// Output layout (`14 + num_wbs * 8 + (buckets + 1) * 7` elements):
/// - `[0..14]`: `[bac, bcws, bcwp, acwp, has_ac, sv, cv, spi, cpi, eac, etc, vac, tcpi, finish_var_days]`
/// - `[14..14 + num_wbs*8]`: per WBS `[bac, bcws, bcwp, acwp, sv, cv, spi, cpi]`
/// - `[14 + num_wbs*8..]`: per bucket `0..=buckets` `[day, cum_pv, cum_ev, cum_ac, per_pv, per_ev, per_ac]`
#[allow(clippy::too_many_arguments)]
pub fn baseline_evm_typed(
    starts: &[f64],
    finishes: &[f64],
    live_finishes: &[f64],
    bacs: &[f64],
    pcts: &[f64],
    acs: &[f64],
    wbs_indices: &[u32],
    num_wbs: usize,
    data_date: f64,
    bl_finish_day: f64,
    buckets: usize,
) -> Vec<f64> {
    let n = starts
        .len()
        .min(finishes.len())
        .min(live_finishes.len())
        .min(bacs.len())
        .min(pcts.len())
        .min(acs.len())
        .min(wbs_indices.len());
    let b_cnt = buckets.max(1);

    let mut bac = 0.0_f64;
    let mut bcws = 0.0_f64;
    let mut bcwp = 0.0_f64;
    let mut acwp = 0.0_f64;
    let mut cur_max_finish = 0.0_f64;
    let mut max_span = data_date.max(if bl_finish_day.is_nan() {
        0.0
    } else {
        bl_finish_day
    });

    let mut w_bac = vec![0.0_f64; num_wbs];
    let mut w_bcws = vec![0.0_f64; num_wbs];
    let mut w_bcwp = vec![0.0_f64; num_wbs];
    let mut w_acwp = vec![0.0_f64; num_wbs];

    for i in 0..n {
        let s = starts[i];
        let f = finishes[i];
        let lf = live_finishes[i];
        let a_bac = bacs[i];
        let pct = pcts[i];
        let ac = acs[i];

        if lf > cur_max_finish {
            cur_max_finish = lf;
        }
        if f > max_span {
            max_span = f;
        }
        if lf > max_span {
            max_span = lf;
        }

        let planned_ratio = if f <= s {
            if data_date >= f {
                1.0
            } else {
                0.0
            }
        } else {
            ((data_date - s) / (f - s)).clamp(0.0, 1.0)
        };
        let pv = a_bac * planned_ratio;
        let ev = a_bac * (pct / 100.0);

        bac += a_bac;
        bcws += pv;
        bcwp += ev;
        acwp += ac;

        let wi = wbs_indices[i] as usize;
        if wi < num_wbs {
            w_bac[wi] += a_bac;
            w_bcws[wi] += pv;
            w_bcwp[wi] += ev;
            w_acwp[wi] += ac;
        }
    }

    let has_ac = acwp > 0.0;
    let sv = r2(bcwp - bcws);
    let cv = if has_ac { r2(bcwp - acwp) } else { f64::NAN };
    let spi = safe_div(bcwp, bcws);
    let cpi = if has_ac {
        safe_div(bcwp, acwp)
    } else {
        f64::NAN
    };
    let eac = if has_ac && !cpi.is_nan() && cpi > 0.0 {
        r2(acwp + (bac - bcwp) / cpi)
    } else {
        f64::NAN
    };
    let etc = if !eac.is_nan() {
        r2(eac - acwp)
    } else {
        f64::NAN
    };
    let vac = if !eac.is_nan() {
        r2(bac - eac)
    } else {
        f64::NAN
    };
    let tcpi = if !eac.is_nan() && (eac - acwp) != 0.0 {
        safe_div(bac - bcwp, eac - acwp)
    } else {
        f64::NAN
    };
    let bl_finish = if !bl_finish_day.is_nan() {
        bl_finish_day
    } else {
        cur_max_finish
    };
    let finish_var_days = js_round(bl_finish - cur_max_finish);

    let out_len = 14 + num_wbs * 8 + (b_cnt + 1) * 7;
    let mut out = Vec::with_capacity(out_len);
    out.extend_from_slice(&[
        js_round(bac),
        js_round(bcws),
        js_round(bcwp),
        js_round(acwp),
        if has_ac { 1.0 } else { 0.0 },
        sv,
        cv,
        spi,
        cpi,
        eac,
        etc,
        vac,
        tcpi,
        finish_var_days,
    ]);

    for w in 0..num_wbs {
        let w_has_ac = w_acwp[w] > 0.0;
        let w_sv = r2(w_bcwp[w] - w_bcws[w]);
        let w_cv = if w_has_ac {
            r2(w_bcwp[w] - w_acwp[w])
        } else {
            f64::NAN
        };
        let w_spi = safe_div(w_bcwp[w], w_bcws[w]);
        let w_cpi = if w_has_ac {
            safe_div(w_bcwp[w], w_acwp[w])
        } else {
            f64::NAN
        };
        out.extend_from_slice(&[
            js_round(w_bac[w]),
            js_round(w_bcws[w]),
            js_round(w_bcwp[w]),
            js_round(w_acwp[w]),
            w_sv,
            w_cv,
            w_spi,
            w_cpi,
        ]);
    }

    let span = max_span.ceil().max(1.0);
    let mut prev_pv = 0.0_f64;
    let mut prev_ev = 0.0_f64;
    let mut prev_ac = 0.0_f64;

    for i in 0..=b_cnt {
        let day = js_round((span * i as f64) / b_cnt as f64);
        let mut raw_pv = 0.0_f64;
        for j in 0..n {
            let s = starts[j];
            let f = finishes[j];
            let ratio = if f <= s {
                if day >= f {
                    1.0
                } else {
                    0.0
                }
            } else {
                ((day - s) / (f - s)).clamp(0.0, 1.0)
            };
            raw_pv += bacs[j] * ratio;
        }
        let cum_pv = r2(raw_pv);
        let past_dd = if data_date > 0.0 {
            day > data_date && i > 0
        } else {
            day > 0.0
        };
        let progress_scale = if data_date > 0.0 {
            (day / data_date).clamp(0.0, 1.0)
        } else if day == 0.0 {
            1.0
        } else {
            0.0
        };
        let cum_ev = if past_dd {
            f64::NAN
        } else {
            r2(bcwp * progress_scale)
        };
        let cum_ac = if past_dd || !has_ac {
            f64::NAN
        } else {
            r2(acwp * progress_scale)
        };
        let per_pv = if i == 0 {
            cum_pv
        } else {
            r2((cum_pv - prev_pv).max(0.0))
        };
        let per_ev = if cum_ev.is_nan() {
            f64::NAN
        } else if i == 0 {
            cum_ev
        } else {
            r2((cum_ev - prev_ev).max(0.0))
        };
        let per_ac = if cum_ac.is_nan() {
            f64::NAN
        } else if i == 0 {
            cum_ac
        } else {
            r2((cum_ac - prev_ac).max(0.0))
        };

        prev_pv = cum_pv;
        if !cum_ev.is_nan() {
            prev_ev = cum_ev;
        }
        if !cum_ac.is_nan() {
            prev_ac = cum_ac;
        }

        out.extend_from_slice(&[day, cum_pv, cum_ev, cum_ac, per_pv, per_ev, per_ac]);
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn baseline_evm_basic_kpis_and_scurve() {
        let starts = [0.0, 10.0, 20.0];
        let finishes = [10.0, 20.0, 40.0];
        let live_finishes = [10.0, 22.0, 45.0];
        let bacs = [1000.0, 2000.0, 4000.0];
        let pcts = [100.0, 50.0, 0.0];
        let acs = [1100.0, 1200.0, 0.0];
        let wbs = [0u32, 0u32, 1u32];

        let res = baseline_evm_typed(
            &starts,
            &finishes,
            &live_finishes,
            &bacs,
            &pcts,
            &acs,
            &wbs,
            2,
            15.0,
            40.0,
            8,
        );
        assert_eq!(res.len(), 14 + 16 + 9 * 7);
        assert_eq!(res[0], 7000.0); // bac
        assert_eq!(res[1], 2000.0); // bcws: 1000 + 2000*0.5
        assert_eq!(res[2], 2000.0); // bcwp: 1000 + 2000*0.5
        assert_eq!(res[3], 2300.0); // acwp
        assert_eq!(res[4], 1.0); // has_ac
        assert_eq!(res[5], 0.0); // sv
        assert_eq!(res[6], -300.0); // cv
        assert_eq!(res[7], 1.0); // spi
        assert_eq!(res[8], 0.87); // cpi
        assert_eq!(res[13], -5.0); // finish_var_days: 40 - 45
    }
}
