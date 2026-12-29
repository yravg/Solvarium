//! ALICE duration rounding kernel (`app/src/analysis/alice/roundUp.ts`).

#[inline]
pub fn alice_round_interval_typed(n: f64) -> u32 {
    if n == 5.0 {
        5
    } else if n == 10.0 {
        10
    } else {
        1
    }
}

#[inline]
pub fn alice_round_up_one(days: f64, interval: f64) -> f64 {
    let step = alice_round_interval_typed(interval) as f64;
    if !days.is_finite() || days <= 0.0 {
        return 0.0;
    }
    ((days / step - 1e-9).ceil() * step).max(step)
}

/// Batch round-up of positive day counts to `interval` (1, 5, or 10) working days.
pub fn alice_round_up_days_batch_typed(days: &[f64], interval: f64) -> Vec<f64> {
    let step = alice_round_interval_typed(interval) as f64;
    let inv = 1.0 / step;
    let mut out = Vec::with_capacity(days.len());
    for &d in days {
        if !d.is_finite() || d <= 0.0 {
            out.push(0.0);
        } else {
            out.push(((d * inv - 1e-9).ceil() * step).max(step));
        }
    }
    out
}
