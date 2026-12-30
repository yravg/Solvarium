//! Wave 14 #15: `analysis/risk/threeScenarios.ts` — Spider 3-scenario probability curves, targets & buffers.

#[inline]
fn tri_q(o: f64, ml: f64, p: f64, q: f64) -> f64 {
    let fm = (ml - o) / (p - o);
    if q <= fm {
        o + (q * (p - o) * (ml - o)).sqrt()
    } else {
        p - ((1.0 - q) * (p - o) * (p - ml)).sqrt()
    }
}

#[inline]
fn tri_f(o: f64, ml: f64, p: f64, x: f64) -> f64 {
    if x <= o {
        return 0.0;
    }
    if x >= p {
        return 1.0;
    }
    if x <= ml {
        ((x - o) * (x - o)) / ((p - o) * (ml - o))
    } else {
        1.0 - ((p - x) * (p - x)) / ((p - o) * (p - ml))
    }
}

#[inline]
fn spider_k() -> f64 {
    (23.046 - 12.0) / (tri_q(12.0, 19.0, 35.0, 0.7) - 12.0)
}

fn lgamma_approx(z: f64) -> f64 {
    const C: [f64; 6] = [
        76.18009172947146,
        -86.50532032941677,
        24.01409824083091,
        -1.231739572450155,
        0.1208650973866179e-2,
        -0.5395239384953e-5,
    ];
    let mut y = z;
    let x = z;
    let mut s = 1.000000000190015;
    let tmp = x + 5.5 - (x + 0.5) * (x + 5.5).ln();
    for c_j in C {
        y += 1.0;
        s += c_j / y;
    }
    -tmp + ((2.5066282746310005 * s) / x).ln()
}

fn betacf(a: f64, b: f64, x: f64) -> f64 {
    const TINY: f64 = 1e-300;
    let mut c = 1.0_f64;
    let mut d = 1.0 - ((a + b) * x) / (a + 1.0);
    if d.abs() < TINY {
        d = TINY;
    }
    d = 1.0 / d;
    let mut h = d;
    for m in 1..=300 {
        let mf = m as f64;
        let m2 = 2.0 * mf;
        let aa1 = (mf * (b - mf) * x) / ((a + m2 - 1.0) * (a + m2));
        d = 1.0 + aa1 * d;
        if d.abs() < TINY {
            d = TINY;
        }
        c = 1.0 + aa1 / c;
        if c.abs() < TINY {
            c = TINY;
        }
        d = 1.0 / d;
        h *= d * c;

        let aa2 = (-(a + mf) * (a + b + mf) * x) / ((a + m2) * (a + m2 + 1.0));
        d = 1.0 + aa2 * d;
        if d.abs() < TINY {
            d = TINY;
        }
        c = 1.0 + aa2 / c;
        if c.abs() < TINY {
            c = TINY;
        }
        d = 1.0 / d;
        let del = d * c;
        h *= del;
        if (del - 1.0).abs() < 3e-14 {
            break;
        }
    }
    h
}

fn beta_i(a: f64, b: f64, x: f64) -> f64 {
    if x <= 0.0 {
        return 0.0;
    }
    if x >= 1.0 {
        return 1.0;
    }
    let bt = (lgamma_approx(a + b) - lgamma_approx(a) - lgamma_approx(b)
        + a * x.ln()
        + b * (1.0 - x).ln())
    .exp();
    if x < (a + 1.0) / (a + b + 2.0) {
        (bt * betacf(a, b, x)) / a
    } else {
        1.0 - (bt * betacf(b, a, 1.0 - x)) / b
    }
}

/// `model_code`: 0=spider, 1=tri, 2=pert, 3=uniform.
fn cdf_val(model_code: u8, o: f64, ml: f64, p: f64, x: f64) -> f64 {
    if p <= o || p.is_nan() || o.is_nan() {
        return if x >= o { 1.0 } else { 0.0 };
    }
    match model_code {
        1 => tri_f(o, ml, p, x),
        3 => {
            if x <= o {
                0.0
            } else if x >= p {
                1.0
            } else {
                (x - o) / (p - o)
            }
        }
        2 => {
            let a = 1.0 + (4.0 * (ml - o)) / (p - o);
            let b = 1.0 + (4.0 * (p - ml)) / (p - o);
            beta_i(a, b, (x - o) / (p - o))
        }
        _ => {
            if x <= o {
                0.0
            } else {
                tri_f(o, ml, p, o + (x - o) / spider_k())
            }
        }
    }
}

fn quantile_val(model_code: u8, o: f64, ml: f64, p: f64, q: f64) -> f64 {
    if p <= o || p.is_nan() || o.is_nan() {
        return o;
    }
    match model_code {
        1 => tri_q(o, ml, p, q),
        3 => o + q * (p - o),
        2 => {
            let mut lo = o;
            let mut hi = p;
            for _ in 0..100 {
                let mid = (lo + hi) * 0.5;
                if cdf_val(2, o, ml, p, mid) < q {
                    lo = mid;
                } else {
                    hi = mid;
                }
            }
            (lo + hi) * 0.5
        }
        _ => o + spider_k() * (tri_q(o, ml, p, q) - o),
    }
}

/// Batch evaluate `scenarioRow` across `n` activities.
/// Per-activity triples (`dur`, `fin`, `cost`, `units_sum`, `npv`, `irr`) are flat `n * 3` slices (`[o, ml, p]`).
/// `crit_wb` is flat `n * 4` (`[wb0, wb1, wb2, wb3]`).
/// Output: `n * 21` f64s per activity:
///   `[0]` prob (clamped)
///   `[1]` dur.target, `[2]` dur.prob
///   `[3]` fin.target, `[4]` fin.prob, `[5]` fin.targetDay
///   `[6]` cost.target, `[7]` cost.prob
///   `[8]` wh.target, `[9]` wh.prob
///   `[10]` npv.target (NaN if null), `[11]` npv.prob (NaN if null)
///   `[12]` irr.target (NaN if null), `[13]` irr.prob (NaN if null)
///   `[14]` crit_cost (NaN if !has_crit), `[15]` crit_wh
///   `[16]` buf_startH, `[17]` buf_finishH, `[18]` buf_cost
///   `[19]` wh_ml, `[20]` wh_o.
#[allow(clippy::too_many_arguments)]
pub fn three_scenarios_batch_typed(
    model_code: u8,
    cw: u8,
    q_pct: &[f64],
    hpd: &[f64],
    dur: &[f64],
    fin: &[f64],
    given: &[f64],
    target_day: &[f64],
    cost: &[f64],
    units_sum: &[f64],
    npv: &[f64],
    irr: &[f64],
    has_crit: &[u8],
    crit_wb: &[f64],
    ml_idx: &[f64],
) -> Vec<f64> {
    let n = q_pct.len();
    let mut out = vec![f64::NAN; n * 21];
    let cw_i = if cw == 0 { 0usize } else { 1usize };

    for i in 0..n {
        let q = if q_pct[i].is_finite() {
            q_pct[i].clamp(0.0, 100.0)
        } else {
            75.0
        };
        let qf = q / 100.0;
        let h = hpd[i];
        let b3 = i * 3;
        let b21 = i * 21;

        let d0 = if dur[b3].is_finite() { dur[b3] } else { 0.0 };
        let d1 = if dur[b3 + 1].is_finite() {
            dur[b3 + 1]
        } else {
            0.0
        };
        let d2 = if dur[b3 + 2].is_finite() {
            dur[b3 + 2]
        } else {
            0.0
        };
        let dur_t = quantile_val(model_code, d0, d1, d2, qf);
        let dur_p = cdf_val(model_code, d0, d1, d2, dur_t) * 100.0;

        let f0 = fin[b3];
        let f1 = fin[b3 + 1];
        let f2 = fin[b3 + 2];
        let g = given[i];
        let fin_t = if g.is_finite() {
            g
        } else {
            quantile_val(model_code, f0, f1, f2, qf)
        };
        let fin_p = cdf_val(model_code, f0, f1, f2, fin_t) * 100.0;
        let fin_day = if g.is_finite() {
            target_day[i]
        } else if ml_idx.is_empty() {
            0.0
        } else {
            let need = (fin_t - 1e-9).ceil();
            // Binary search first index `day` with `ml_idx[day] >= need` (ml_idx is non-decreasing)
            let mut lo = 0usize;
            let mut hi = ml_idx.len() - 1;
            while lo < hi {
                let mid = (lo + hi) >> 1;
                if ml_idx[mid] < need {
                    lo = mid + 1;
                } else {
                    hi = mid;
                }
            }
            lo as f64
        };

        let c0 = cost[b3];
        let c1 = cost[b3 + 1];
        let c2 = cost[b3 + 2];
        let cost_t = quantile_val(model_code, c0, c1, c2, qf);
        let cost_p = cdf_val(model_code, c0, c1, c2, cost_t) * 100.0;

        let w0 = d0 * units_sum[b3] * h;
        let w1 = d1 * units_sum[b3 + 1] * h;
        let w2 = d2 * units_sum[b3 + 2] * h;
        let wh_t = quantile_val(model_code, w0, w1, w2, qf);
        let wh_p = cdf_val(model_code, w0, w1, w2, wh_t) * 100.0;

        let (npv_t, npv_p) =
            if npv[b3].is_finite() && npv[b3 + 1].is_finite() && npv[b3 + 2].is_finite() {
                let lo = npv[b3].min(npv[b3 + 2]);
                let hi = npv[b3].max(npv[b3 + 2]);
                let ml = npv[b3 + 1].clamp(lo, hi);
                let t = quantile_val(model_code, lo, ml, hi, 1.0 - qf);
                (t, (1.0 - cdf_val(model_code, lo, ml, hi, t)) * 100.0)
            } else {
                (f64::NAN, f64::NAN)
            };

        let (irr_t, irr_p) =
            if irr[b3].is_finite() && irr[b3 + 1].is_finite() && irr[b3 + 2].is_finite() {
                let lo = irr[b3].min(irr[b3 + 2]);
                let hi = irr[b3].max(irr[b3 + 2]);
                let ml = irr[b3 + 1].clamp(lo, hi);
                let t = quantile_val(model_code, lo, ml, hi, 1.0 - qf);
                (t, (1.0 - cdf_val(model_code, lo, ml, hi, t)) * 100.0)
            } else {
                (f64::NAN, f64::NAN)
            };

        out[b21] = q;
        out[b21 + 1] = dur_t;
        out[b21 + 2] = dur_p;
        out[b21 + 3] = fin_t;
        out[b21 + 4] = fin_p;
        out[b21 + 5] = fin_day;
        out[b21 + 6] = cost_t;
        out[b21 + 7] = cost_p;
        out[b21 + 8] = wh_t;
        out[b21 + 9] = wh_p;
        out[b21 + 10] = npv_t;
        out[b21 + 11] = npv_p;
        out[b21 + 12] = irr_t;
        out[b21 + 13] = irr_p;

        if has_crit[i] != 0 {
            let cc = if cw_i == 0 { c0 } else { c1 };
            let cw_wh = if cw_i == 0 { w0 } else { w1 };
            let b4 = i * 4;
            out[b21 + 14] = cc;
            out[b21 + 15] = cw_wh;
            out[b21 + 16] = (crit_wb[b4] - crit_wb[b4 + 1]) * h;
            out[b21 + 17] = (crit_wb[b4 + 2] - crit_wb[b4 + 3]) * h;
            out[b21 + 18] = cc - c1;
        }
        out[b21 + 19] = w1;
        out[b21 + 20] = w0;
    }

    out
}
