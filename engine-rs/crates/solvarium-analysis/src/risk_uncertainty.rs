//! Three-point uncertainty coverage & template expansion kernels (`app/src/analysis/risk/uncertainty.ts`).

#[inline]
fn most_likely_one(is_active: u8, dur: f64, remain: f64) -> f64 {
    let v = if is_active != 0 && remain.is_finite() {
        remain
    } else {
        dur
    };
    if v.is_finite() { v } else { 0.0 }
}

/// Computes uncertainty coverage over activities and returns ES-sorted critical activity indices.
/// Output: `[total, ranged, det, crit_idx_0, crit_ranged_0, crit_idx_1, crit_ranged_1, ...]`.
/// Pass `has_es = 1` to sort critical items by `es[i]` ascending (preserving order on tie).
#[allow(clippy::too_many_arguments)]
pub fn risk_uncertainty_coverage_typed(
    is_complete: &[u8],
    is_loe: &[u8],
    is_active: &[u8],
    dur: &[f64],
    remain: &[f64],
    has_input: &[u8],
    is_crit: &[u8],
    es: &[f64],
    has_es: u8,
) -> Vec<i32> {
    let n = is_complete
        .len()
        .min(is_loe.len())
        .min(is_active.len())
        .min(dur.len())
        .min(remain.len())
        .min(has_input.len());
    let mut total = 0i32;
    let mut ranged = 0i32;
    let mut crit_items: Vec<(usize, u8, f64)> = Vec::new();

    for i in 0..n {
        if is_complete[i] != 0 || is_loe[i] != 0 {
            continue;
        }
        let ml = most_likely_one(is_active[i], dur[i], remain[i]);
        if !ml.is_finite() || ml <= 0.0 {
            continue;
        }
        total += 1;
        let r = if has_input[i] != 0 { 1u8 } else { 0u8 };
        if r != 0 {
            ranged += 1;
        }
        if i < is_crit.len() && is_crit[i] != 0 {
            let e = es.get(i).copied().unwrap_or(0.0);
            let e_val = if e.is_finite() { e } else { 0.0 };
            crit_items.push((i, r, e_val));
        }
    }

    if has_es != 0 && crit_items.len() > 1 {
        crit_items.sort_by(|a, b| a.2.total_cmp(&b.2));
    }

    let mut out = Vec::with_capacity(3 + crit_items.len() * 2);
    out.push(total);
    out.push(ranged);
    out.push(total - ranged);
    for (idx, r, _) in crit_items {
        out.push(idx as i32);
        out.push(r as i32);
    }
    out
}

/// Expands percent template `(lo, hi)` into `[o, ml, p]` triples per activity (`[NaN, NaN, NaN]` if skipped).
#[allow(clippy::too_many_arguments)]
pub fn risk_uncertainty_expand_typed(
    is_complete: &[u8],
    is_loe: &[u8],
    is_active: &[u8],
    dur: &[f64],
    remain: &[f64],
    filter_pass: &[u8],
    lo: f64,
    hi: f64,
    min_dur: f64,
) -> Vec<f64> {
    let n = is_complete
        .len()
        .min(is_loe.len())
        .min(is_active.len())
        .min(dur.len())
        .min(remain.len())
        .min(filter_pass.len());
    let mut out = Vec::with_capacity(n * 3);
    for i in 0..n {
        let d = if dur[i].is_finite() { dur[i] } else { 0.0 };
        if is_complete[i] != 0 || is_loe[i] != 0 || d < min_dur || filter_pass[i] == 0 {
            out.push(f64::NAN);
            out.push(f64::NAN);
            out.push(f64::NAN);
            continue;
        }
        let ml = most_likely_one(is_active[i], d, remain[i]);
        let o = (ml * lo * 10.0).round() / 10.0;
        let p = (ml * hi * 10.0).round() / 10.0;
        out.push(o);
        out.push(ml);
        out.push(p);
    }
    out
}
