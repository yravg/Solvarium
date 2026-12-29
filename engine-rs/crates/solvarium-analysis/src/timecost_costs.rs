//! Wave 15: Time-Cost pricing & Liquidated Damages kernels (`analysis/timecost/costs.js`).
//!
//! Zero-JSON typed-slice kernels for:
//! - `timecost_costs_ld_batch_typed`: `ldExposure`, `ldAvoided`, and `delayCost` batch evaluation
//! - `timecost_costs_spread_union_typed`: interval union span & proportional activity allocation (`priceProject` spreads)

/// Compute `delayCost` / `ldExposure` rows in one typed pass.
///
/// Pass `ld_rate = NaN` or `ld_cap = NaN` when unset.
/// Output layout: `[cap_days_or_nan, late_0, ld_0, late_1, ld_1, ...]`.
pub fn timecost_costs_ld_batch_typed(
    ld_rate: f64,
    ld_cap: f64,
    ld_wd: f64,
    steps_wd: &[f64],
) -> Vec<f64> {
    let has_rate = ld_rate.is_finite();
    let has_cap = ld_cap.is_finite();
    let cap_days = if has_rate && ld_rate > 0.0 && has_cap {
        ld_cap / ld_rate
    } else {
        f64::NAN
    };
    let mut out = Vec::with_capacity(1 + steps_wd.len() * 2);
    out.push(cap_days);
    for &wd in steps_wd {
        let late = wd - ld_wd;
        let ld = if has_rate {
            let raw = late.max(0.0) * ld_rate;
            if has_cap { raw.min(ld_cap) } else { raw }
        } else {
            f64::NAN
        };
        out.push(late);
        out.push(ld);
    }
    out
}

/// Compute union span and proportional spread cost allocation for a batch of spreads (`priceProject` step 3).
///
/// - `spread_off`: length `n_spreads + 1` offsets into `act_idx`, `iv_start`, `iv_finish`
/// - `day_rates`: length `n_spreads` (`NaN` if unset)
/// - `n_acts`: total number of open activities
///
/// Output layout:
/// - `[0 .. n_spreads]`: union calendar-day span per spread
/// - `[n_spreads .. n_spreads + n_acts]`: accumulated spread `td` cost per activity
pub fn timecost_costs_spread_union_typed(
    n_acts: u32,
    spread_off: &[u32],
    day_rates: &[f64],
    act_idx: &[u32],
    iv_start: &[f64],
    iv_finish: &[f64],
) -> Vec<f64> {
    let n_spreads = day_rates.len().min(spread_off.len().saturating_sub(1));
    let na = n_acts as usize;
    let mut spans = vec![0.0; n_spreads];
    let mut td_out = vec![0.0; na];
    let mut ivs: Vec<(f64, f64)> = Vec::new();

    for sp in 0..n_spreads {
        let rate = day_rates[sp];
        if !rate.is_finite() {
            continue;
        }
        let st = spread_off[sp] as usize;
        let en = (spread_off[sp + 1] as usize)
            .min(act_idx.len())
            .min(iv_start.len())
            .min(iv_finish.len());
        if st >= en {
            continue;
        }
        ivs.clear();
        let mut w = 0.0;
        for k in st..en {
            let s = iv_start[k];
            let f = iv_finish[k];
            if f > s {
                ivs.push((s, f));
                w += f - s;
            }
        }
        if w <= 0.0 || !w.is_finite() || ivs.is_empty() {
            continue;
        }
        ivs.sort_by(|a, b| a.0.total_cmp(&b.0));
        let mut span = 0.0;
        let mut cs = ivs[0].0;
        let mut ce = ivs[0].1;
        for &(s, f) in &ivs[1..] {
            if s > ce {
                span += ce - cs;
                cs = s;
                ce = f;
            } else if f > ce {
                ce = f;
            }
        }
        span += ce - cs;
        spans[sp] = span;

        let total_cost = rate * span;
        for k in st..en {
            let ai = act_idx[k] as usize;
            let rem = (iv_finish[k] - iv_start[k]).max(0.0);
            if ai < na && rem > 0.0 {
                td_out[ai] += total_cost * rem / w;
            }
        }
    }

    let mut out = Vec::with_capacity(n_spreads + na);
    out.extend_from_slice(&spans);
    out.extend_from_slice(&td_out);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ld_and_spread_union_work() {
        let ld = timecost_costs_ld_batch_typed(1000.0, 5000.0, 10.0, &[8.0, 12.0, 20.0]);
        assert_eq!(ld[0], 5.0);
        assert_eq!(ld[1], -2.0);
        assert_eq!(ld[2], 0.0);
        assert_eq!(ld[3], 2.0);
        assert_eq!(ld[4], 2000.0);
        assert_eq!(ld[5], 10.0);
        assert_eq!(ld[6], 5000.0);

        let sp = timecost_costs_spread_union_typed(
            2,
            &[0, 2],
            &[100.0],
            &[0, 1],
            &[0.0, 5.0],
            &[10.0, 15.0],
        );
        assert_eq!(sp[0], 15.0); // union [0,15] = 15 days
        assert!((sp[1] - 750.0).abs() < 1e-12);
        assert!((sp[2] - 750.0).abs() < 1e-12);
    }
}
