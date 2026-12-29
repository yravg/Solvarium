//! Wave 15: Risk Register scoring, heat-map & resource-conflict kernels (`analysis/risk/register.js`).
//!
//! Zero-JSON typed-slice kernels for:
//! - `risk_register_scores_and_heat_typed`: batch `probBand`, `impactBand`, `score` (pre/post),
//!   `heatCode`, and `sortRegister` index permutation
//! - `risk_register_conflict_days_typed`: first over-allocated day per resource (`proposeRisks` step 4)

#[inline]
fn prob_band(p: f64) -> u8 {
    if p <= 10.0 {
        0
    } else if p < 30.0 {
        1
    } else if p < 45.0 {
        2
    } else if p < 70.0 {
        3
    } else {
        4
    }
}

#[inline]
fn impact_band(ml: f64) -> u8 {
    let v = ml.abs();
    if v < 2.0 {
        0
    } else if v < 5.0 {
        1
    } else if v < 10.0 {
        2
    } else if v < 20.0 {
        3
    } else {
        4
    }
}

#[inline]
fn heat_code(pb: u8, ib: u8) -> u8 {
    let s = (pb + 1) * (ib + 1);
    if s <= 4 {
        0
    } else if s < 10 {
        1
    } else if s < 15 {
        2
    } else {
        3
    }
}

/// Batch compute `probBand`, `impactBand`, `score`, `heatCode`, and `sortRegister` order.
///
/// - `prob`, `post_prob` (`NaN` if unset), `ml` (`NaN` if unset), `post_ml` (`NaN` if unset)
/// - `is_weather`: `0` or `1`
/// - `id_num`: numeric ID rank for tie-breaking
/// - `use_post`: `0` = pre-mitigation, `1` = post-mitigation
///
/// Output layout:
/// - `[0 .. 4*n]`: per-risk `[pb, ib, score, heat_code]`
/// - `[4*n .. 5*n]`: sorted risk indices (`sortRegister` order: score desc, then `id_num` asc)
#[allow(clippy::too_many_arguments)]
pub fn risk_register_scores_and_heat_typed(
    prob: &[f64],
    post_prob: &[f64],
    ml: &[f64],
    post_ml: &[f64],
    is_weather: &[u8],
    id_num: &[f64],
    use_post: u8,
) -> Vec<f64> {
    let n = prob
        .len()
        .min(post_prob.len())
        .min(ml.len())
        .min(post_ml.len())
        .min(is_weather.len())
        .min(id_num.len());
    let post = use_post != 0;

    let mut scores = Vec::with_capacity(n);
    let mut out = Vec::with_capacity(n * 5);

    for i in 0..n {
        let p = if post && post_prob[i].is_finite() {
            post_prob[i]
        } else {
            prob[i]
        };
        let pb = prob_band(p);
        let ib = if is_weather[i] != 0 || !ml[i].is_finite() {
            1
        } else {
            let m = if post && post_ml[i].is_finite() {
                post_ml[i]
            } else {
                ml[i]
            };
            impact_band(m)
        };
        let sc = ((pb + 1) * (ib + 1)) as f64;
        let hc = heat_code(pb, ib) as f64;
        scores.push(sc);
        out.push(pb as f64);
        out.push(ib as f64);
        out.push(sc);
        out.push(hc);
    }

    let mut order: Vec<usize> = (0..n).collect();
    order.sort_by(|&a, &b| {
        scores[b]
            .total_cmp(&scores[a])
            .then_with(|| id_num[a].total_cmp(&id_num[b]))
    });
    for idx in order {
        out.push(idx as f64);
    }
    out
}

/// Find the first over-allocated day per resource (`proposeRisks` step 4).
///
/// - `res_cap`: length `n_res`
/// - `res_off`: length `n_res + 1` offsets into `span_es`, `span_ef`, `span_qty`
///
/// Output layout: `3 * n_res` values `[found (0/1), first_day, peak_at_first_day]`.
pub fn risk_register_conflict_days_typed(
    res_cap: &[f64],
    res_off: &[u32],
    span_es: &[i32],
    span_ef: &[i32],
    span_qty: &[f64],
) -> Vec<f64> {
    let nr = res_cap.len().min(res_off.len().saturating_sub(1));
    let mut out = Vec::with_capacity(nr * 3);
    let mut events: Vec<(i32, f64)> = Vec::new();

    for r in 0..nr {
        let cap = res_cap[r];
        let st = res_off[r] as usize;
        let en = (res_off[r + 1] as usize)
            .min(span_es.len())
            .min(span_ef.len())
            .min(span_qty.len());
        if cap <= 0.0 || !cap.is_finite() || st >= en {
            out.extend_from_slice(&[0.0, 0.0, 0.0]);
            continue;
        }
        events.clear();
        for k in st..en {
            let es = span_es[k];
            let ef = span_ef[k];
            let q = span_qty[k];
            if ef > es && q > 0.0 {
                events.push((es, q));
                events.push((ef, -q));
            }
        }
        if events.is_empty() {
            out.extend_from_slice(&[0.0, 0.0, 0.0]);
            continue;
        }
        events.sort_by_key(|e| e.0);
        let mut cur = 0.0;
        let mut idx = 0usize;
        let mut found = false;
        let mut first_day = 0.0;
        let mut first_load = 0.0;
        while idx < events.len() {
            let day = events[idx].0;
            while idx < events.len() && events[idx].0 == day {
                cur += events[idx].1;
                idx += 1;
            }
            if cur > cap {
                found = true;
                first_day = day as f64;
                first_load = cur;
                break;
            }
        }
        if found {
            out.extend_from_slice(&[1.0, first_day, first_load]);
        } else {
            out.extend_from_slice(&[0.0, 0.0, 0.0]);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scores_and_conflict_days_work() {
        let sc = risk_register_scores_and_heat_typed(
            &[10.0, 75.0],
            &[f64::NAN, f64::NAN],
            &[1.0, 12.0],
            &[f64::NAN, f64::NAN],
            &[0, 0],
            &[1.0, 2.0],
            0,
        );
        // risk 0: pb=0, ib=0, score=1, heat=0; risk 1: pb=4, ib=3, score=20, heat=3
        assert_eq!(&sc[0..4], &[0.0, 0.0, 1.0, 0.0]);
        assert_eq!(&sc[4..8], &[4.0, 3.0, 20.0, 3.0]);
        assert_eq!(&sc[8..10], &[1.0, 0.0]); // sorted desc

        let cf = risk_register_conflict_days_typed(&[2.0], &[0, 2], &[0, 3], &[5, 8], &[2.0, 1.0]);
        assert_eq!(cf, vec![1.0, 3.0, 3.0]);
    }
}
