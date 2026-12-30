//! Lag calendar elapsed-time batch kernels (`app/src/analysis/parity/lagCalendar.ts`).

/// Batch elapsed index: `floor(t / unit)`.
pub fn parity_elapsed_idx_batch_typed(ts: &[f64], unit: f64) -> Vec<f64> {
    let inv = 1.0 / unit;
    let mut out = Vec::with_capacity(ts.len());
    for &t in ts {
        out.push((t * inv).floor());
    }
    out
}

/// Batch elapsed add: `(floor(t / unit) + n) * unit`.
pub fn parity_elapsed_add_batch_typed(ts: &[f64], ns: &[f64], unit: f64) -> Vec<f64> {
    let m = ts.len().min(ns.len());
    let inv = 1.0 / unit;
    let mut out = Vec::with_capacity(m);
    for i in 0..m {
        out.push(((ts[i] * inv).floor() + ns[i]) * unit);
    }
    out
}
