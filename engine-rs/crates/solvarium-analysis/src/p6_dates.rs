//! P6 Exact Dates & Delta kernels (`app/src/analysis/p6dates/p6dates.ts`).
//! Zero-JSON typed-array entry points for `p6ProjectFinish`, `p6Day`, and `p6Delta`.

const DAY_MS: f64 = 86_400_000.0;
const MIN_MS: f64 = 60_000.0;

#[inline]
fn js_round(x: f64) -> f64 {
    (x + 0.5).floor()
}

/// Latest P6 finish across all rows: `AF ?? EF ?? RF` (in minutes after day0), converted to UTC ms.
/// Missing values are `NaN`. Returns `NaN` when no activity has a finish.
pub fn p6_dates_project_finish_typed(
    af: &[f64],
    ef: &[f64],
    rf: &[f64],
    base_ms: f64,
) -> f64 {
    if !base_ms.is_finite() {
        return f64::NAN;
    }
    let n = af.len().min(ef.len()).min(rf.len());
    let mut best: Option<f64> = None;
    for i in 0..n {
        let v = if af[i].is_finite() {
            af[i]
        } else if ef[i].is_finite() {
            ef[i]
        } else if rf[i].is_finite() {
            rf[i]
        } else {
            continue;
        };
        if best.is_none_or(|b| v > b) {
            best = Some(v);
        }
    }
    match best {
        Some(m) => base_ms + m * MIN_MS,
        None => f64::NAN,
    }
}

/// Batch `p6Day(ms, finish)`: calendar day UTC midnight ms; finish stamped 00:00 ends day before.
pub fn p6_dates_day_batch_typed(ms: &[f64], finish_flags: &[u8]) -> Vec<f64> {
    let n = ms.len().min(finish_flags.len());
    let mut out = Vec::with_capacity(n);
    for i in 0..n {
        let m = ms[i];
        if !m.is_finite() {
            out.push(f64::NAN);
            continue;
        }
        let d = (m / DAY_MS).floor() * DAY_MS;
        if finish_flags[i] != 0 && m == d {
            out.push(d - DAY_MS);
        } else {
            out.push(d);
        }
    }
    out
}

/// Batch `p6Delta` numeric values and differs flags.
/// Returns `2 * n` floats: `[v_or_nan, differs (0/1)]` per entry.
pub fn p6_dates_delta_batch_typed(
    p6_ms: &[f64],
    eng_ms: &[f64],
    is_minute: &[u8],
    finish_flags: &[u8],
) -> Vec<f64> {
    let n = p6_ms
        .len()
        .min(eng_ms.len())
        .min(is_minute.len())
        .min(finish_flags.len());
    let mut out = Vec::with_capacity(n * 2);
    for i in 0..n {
        let p = p6_ms[i];
        let e = eng_ms[i];
        if !p.is_finite() || !e.is_finite() {
            out.push(f64::NAN);
            out.push(0.0);
            continue;
        }
        if is_minute[i] == 0 {
            let d = (p / DAY_MS).floor() * DAY_MS;
            let pd = if finish_flags[i] != 0 && p == d {
                d - DAY_MS
            } else {
                d
            };
            let dd = js_round((pd - e) / DAY_MS);
            let dd = if dd == 0.0 { 0.0 } else { dd };
            out.push(dd);
            out.push(if dd != 0.0 { 1.0 } else { 0.0 });
        } else {
            let dm = p - e;
            if dm.abs() < MIN_MS {
                out.push(0.0);
                out.push(0.0);
            } else {
                out.push(dm);
                out.push(1.0);
            }
        }
    }
    out
}
