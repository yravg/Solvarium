//! LD & Standby Exposure Analytics (`app/src/analysis/risk/exposure.ts`, F29 / F30 / F51).
//!
//! Zero-JSON typed-array kernels for:
//! - `ld_summary_typed`: P50 / P80 / P90 LD days, P(LD > 0), P(LD == 0), cap utilization & cap hits
//! - `ld_histogram_typed`: 8 standard LD-day buckets (`0`, `1–2`, `3–4`, `5–6`, `7–8`, `9–10`, `11–12`, `13+`)
//! - `ld_money_histogram_typed`: equal-width money bins + separate "at the cap" bar
//! - `ld_delay_curve_typed`: per-delay-day frequency, cumulative CDF, capped money curve & cap kink
//! - `ld_tradeoff_typed`: expected LD & P80 LD across a crash sequence (sorts finish distribution once)

#[inline]
fn pct_sorted(sorted: &[f64], q: f64) -> f64 {
    if sorted.is_empty() {
        return f64::NAN;
    }
    let raw = (q * sorted.len() as f64).ceil() as isize - 1;
    let idx = raw.clamp(0, sorted.len() as isize - 1) as usize;
    sorted[idx]
}

#[inline]
fn nice_step(x: f64) -> f64 {
    if !x.is_finite() || x <= 0.0 {
        return 1.0;
    }
    let e = 10.0_f64.powf(x.log10().floor());
    let f = x / e;
    let m = if f <= 1.0 {
        1.0
    } else if f <= 2.0 {
        2.0
    } else if f <= 2.5 {
        2.5
    } else if f <= 5.0 {
        5.0
    } else {
        10.0
    };
    m * e
}

/// Compute LD summary scalars from per-iteration LD-day array.
/// Returns `[p50, p80, p90, pLd, none, cap, capUse, capHits, n]` (`NaN` for null fields).
pub fn ld_summary_typed(days: &[f64], cap_days: f64) -> Vec<f64> {
    let n = days.len();
    if n == 0 {
        return vec![
            f64::NAN,
            f64::NAN,
            f64::NAN,
            f64::NAN,
            f64::NAN,
            f64::NAN,
            f64::NAN,
            0.0,
            0.0,
        ];
    }
    let mut s = days.to_vec();
    s.sort_unstable_by(|a, b| a.total_cmp(b));
    let p50 = pct_sorted(&s, 0.5);
    let p80 = pct_sorted(&s, 0.8);
    let p90 = pct_sorted(&s, 0.9);

    let has_cap = cap_days.is_finite() && cap_days > 0.0;
    let mut pos_count: usize = 0;
    let mut zero_count: usize = 0;
    let mut cap_hits: usize = 0;
    for &d in days {
        if d > 0.0 {
            pos_count += 1;
        }
        if d == 0.0 {
            zero_count += 1;
        }
        if has_cap && d >= cap_days {
            cap_hits += 1;
        }
    }
    let nf = n as f64;
    let p_ld = pos_count as f64 / nf;
    let none = zero_count as f64 / nf;
    let cap_val = if has_cap { cap_days } else { f64::NAN };
    let cap_use = if has_cap {
        (p90 / cap_days).min(1.0)
    } else {
        f64::NAN
    };
    vec![
        p50,
        p80,
        p90,
        p_ld,
        none,
        cap_val,
        cap_use,
        cap_hits as f64,
        nf,
    ]
}

/// Histogram of LD-days in the 8 board buckets: `0`, `1–2`, `3–4`, `5–6`, `7–8`, `9–10`, `11–12`, `13+`.
pub fn ld_histogram_typed(days: &[f64]) -> Vec<u32> {
    let mut h = vec![0u32; 8];
    for &d in days {
        let idx = if d == 0.0 {
            0usize
        } else {
            ((d / 2.0).ceil() as isize).clamp(0, 7) as usize
        };
        h[idx] += 1;
    }
    h
}

/// Histogram of per-iteration LD money.
/// Returns `[nb, step, atCap, counts[0..nb+2]...]`, or empty if `ld` is empty.
pub fn ld_money_histogram_typed(ld: &[f64], cap: f64, bins: usize) -> Vec<f64> {
    if ld.is_empty() {
        return Vec::new();
    }
    let mut max_val = 0.0_f64;
    for &v in ld {
        if v > max_val {
            max_val = v;
        }
    }
    let cap_ok = cap.is_finite();
    let top = if cap_ok { cap.min(max_val) } else { max_val };
    let step = nice_step(top / bins.max(1) as f64);
    let nb = ((top / step - 1e-9).ceil() as isize).max(1) as usize;

    let mut counts = vec![0.0_f64; nb + 2];
    let mut at_cap = 0.0_f64;
    for &v in ld {
        if v <= 0.0 {
            counts[0] += 1.0;
        } else if cap_ok && v >= cap - 1e-9 {
            counts[nb + 1] += 1.0;
            at_cap += 1.0;
        } else {
            let b = (((v / step - 1e-9).ceil() as isize).max(1) as usize).min(nb);
            counts[b] += 1.0;
        }
    }

    let mut out = Vec::with_capacity(3 + nb + 2);
    out.push(nb as f64);
    out.push(step);
    out.push(at_cap);
    out.extend_from_slice(&counts);
    out
}

/// Dual-axis LD delay curve: per delay day `x = 0..=maxDays`, returns frequency, cumulative CDF,
/// and capped LD money.
/// Packed output:
/// `[maxDays, hasKink (0/1), kinkX, kinkMoney, maxMoney, freq[0..=maxDays]..., cum[0..=maxDays]..., money[0..=maxDays]...]`
pub fn ld_delay_curve_typed(days: &[f64], ld_rate: f64, cap_days: f64, ld_cap: f64) -> Vec<f64> {
    if days.is_empty() {
        return Vec::new();
    }
    let n = days.len() as f64;
    let has_rate = ld_rate.is_finite();
    let cap_d = if cap_days.is_finite() && cap_days > 0.0 {
        cap_days
    } else {
        f64::INFINITY
    };
    let cap_m = if ld_cap.is_finite() {
        ld_cap
    } else {
        f64::INFINITY
    };

    let mut hi = 0.0_f64;
    for &d in days {
        if d > hi {
            hi = d;
        }
    }
    let kink_x = if has_rate && ld_rate > 0.0 {
        let v = cap_d.min(cap_m / ld_rate);
        if v.is_finite() { Some(v) } else { None }
    } else if cap_d.is_finite() {
        Some(cap_d)
    } else {
        None
    };

    let max_days_f = hi.max(kink_x.map_or(0.0, |kx| kx * 1.25)).ceil().max(4.0);
    let max_days = max_days_f as usize;

    let mut counts = vec![0u64; max_days + 1];
    for &d in days {
        let idx = (d.max(0.0) as usize).min(max_days);
        counts[idx] += 1;
    }

    let money_at = |x: f64| -> f64 {
        if !has_rate {
            f64::NAN
        } else {
            (x.min(cap_d) * ld_rate).min(cap_m)
        }
    };

    let (has_kink, out_kink_x, out_kink_m) = match kink_x {
        Some(kx) if has_rate && ld_rate > 0.0 && kx.is_finite() && kx <= max_days as f64 => {
            (1.0, kx, money_at(kx))
        }
        _ => (0.0, f64::NAN, f64::NAN),
    };
    let max_money = money_at(max_days as f64);

    let len = max_days + 1;
    let mut out = Vec::with_capacity(5 + len * 3);
    out.push(max_days as f64);
    out.push(has_kink);
    out.push(out_kink_x);
    out.push(out_kink_m);
    out.push(max_money);

    for &c in &counts {
        out.push(c as f64 / n);
    }
    let mut acc = 0u64;
    for &c in &counts {
        acc += c;
        out.push(acc as f64 / n);
    }
    for x in 0..=max_days {
        out.push(money_at(x as f64));
    }
    out
}

/// Evaluate expected LD and P80 LD across `gains.len()` crash steps against `finishes`.
/// Sorts `finishes` once (since `max(0, x - c)` is monotonic in `x`, P80 of shifted LD-days
/// equals `max(0, sorted_finishes[p80_idx] - gain - 1 - ld_day)`).
/// Returns `[p80Days, eld, p80Ld]` repeated for each step (`3 * gains.len()` floats).
pub fn ld_tradeoff_typed(
    finishes: &[f64],
    gains: &[f64],
    ld_day: f64,
    ld_rate: f64,
    cap_days: f64,
    ld_cap: f64,
) -> Vec<f64> {
    let n = finishes.len();
    if n == 0 || gains.is_empty() || !ld_day.is_finite() {
        return Vec::new();
    }
    let has_rate = ld_rate.is_finite();
    let cap_d = if cap_days.is_finite() && cap_days > 0.0 {
        cap_days
    } else {
        f64::INFINITY
    };
    let cap_m = if ld_cap.is_finite() {
        ld_cap
    } else {
        f64::INFINITY
    };

    let mut sorted_fin = finishes.to_vec();
    sorted_fin.sort_unstable_by(|a, b| a.total_cmp(b));
    let p80_fin = pct_sorted(&sorted_fin, 0.8);

    let nf = n as f64;
    let mut out = Vec::with_capacity(gains.len() * 3);
    for &gain in gains {
        let shift = gain + 1.0 + ld_day;
        let p80_days = (p80_fin - shift).max(0.0);
        let (eld, p80_ld) = if has_rate {
            let mut sum = 0.0_f64;
            for &f in finishes {
                let d = (f - shift).max(0.0);
                sum += (d.min(cap_d) * ld_rate).min(cap_m);
            }
            (sum / nf, (p80_days.min(cap_d) * ld_rate).min(cap_m))
        } else {
            (f64::NAN, f64::NAN)
        };
        out.push(p80_days);
        out.push(eld);
        out.push(p80_ld);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ld_summary_and_histogram_match_spec() {
        let days = [0.0, 0.0, 1.0, 2.0, 5.0, 8.0, 10.0, 12.0, 15.0, 20.0];
        let s = ld_summary_typed(&days, 12.0);
        assert_eq!(s[0], 5.0);
        assert_eq!(s[1], 12.0);
        assert_eq!(s[2], 15.0);
        assert!((s[3] - 0.8).abs() < 1e-12);
        assert!((s[4] - 0.2).abs() < 1e-12);
        assert_eq!(s[5], 12.0);
        assert_eq!(s[6], 1.0);
        assert_eq!(s[7], 3.0);
        assert_eq!(s[8], 10.0);

        let h = ld_histogram_typed(&days);
        assert_eq!(h, vec![2, 2, 0, 1, 1, 1, 1, 2]);
    }

    #[test]
    fn ld_tradeoff_matches_step_shift() {
        let fin = [105.0, 110.0, 115.0, 120.0, 125.0];
        let gains = [0.0, 5.0, 10.0];
        let out = ld_tradeoff_typed(&fin, &gains, 109.0, 1000.0, 10.0, 8000.0);
        assert_eq!(out.len(), 9);
        assert_eq!(out[0], 10.0); // step 0 p80Days: 120 - 110 = 10
        assert_eq!(out[2], 8000.0); // capped at 8000
        assert_eq!(out[3], 5.0); // step 1 p80Days: 120 - 115 = 5
        assert_eq!(out[5], 5000.0);
    }
}
