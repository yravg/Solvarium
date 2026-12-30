//! Forensics TIA recovery candidate ranking & optimiser gain ranking (Wave 16: `analysis/forensics/recovery.ts`).
//!
//! Zero-JSON typed-array kernels for critical candidate ordering and optimiser finish-gain extraction.

/// Rank open zero-float critical activities by duration descending, then pre-sorted ID index ascending.
///
/// - `is_open[i]`: 1 if open (`status != Complete/Active`, not LOE/WBS, not TIA, `dur > minDur`)
/// - `tf[i]`: total float
/// - `dur[i]`: duration
///
/// Returns matching indices sorted by `dur` desc, index asc.
pub fn forensics_recovery_crit_rank_typed(is_open: &[u8], tf: &[f64], dur: &[f64]) -> Vec<u32> {
    let n = is_open.len();
    let mut idxs: Vec<u32> = (0..n as u32)
        .filter(|&i| is_open[i as usize] != 0 && tf[i as usize] == 0.0)
        .collect();
    idxs.sort_by(|&a, &b| {
        dur[b as usize]
            .total_cmp(&dur[a as usize])
            .then_with(|| a.cmp(&b))
    });
    idxs
}

/// Extract activities that finish earlier after optimisation, sorted by `days` saved desc then `after` asc.
///
/// Returns `[total_improved_count]` followed by `min(total, max_rows) * 4` `f64`s:
/// `[act_idx, before_f, after_f, days_saved]`.
pub fn forensics_recovery_opt_gains_typed(
    is_tia: &[u8],
    dur: &[f64],
    before_f: &[f64],
    after_f: &[f64],
    max_rows: u32,
) -> Vec<f64> {
    let n = is_tia.len();
    let mut rows: Vec<(usize, f64, f64, f64)> = Vec::new();
    for i in 0..n {
        if is_tia[i] == 0 && dur[i] > 0.0 && after_f[i] < before_f[i] {
            rows.push((i, before_f[i], after_f[i], before_f[i] - after_f[i]));
        }
    }
    rows.sort_by(|a, b| b.3.total_cmp(&a.3).then_with(|| a.2.total_cmp(&b.2)));
    let total = rows.len();
    let take = total.min(max_rows as usize);
    let mut out = Vec::with_capacity(1 + take * 4);
    out.push(total as f64);
    for r in rows.into_iter().take(take) {
        out.extend_from_slice(&[r.0 as f64, r.1, r.2, r.3]);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ranks_critical_and_opt_gains() {
        let crit = forensics_recovery_crit_rank_typed(
            &[1, 1, 0, 1],
            &[0.0, 0.0, 0.0, 5.0],
            &[4.0, 10.0, 20.0, 15.0],
        );
        assert_eq!(crit, vec![1, 0]);
        let gains = forensics_recovery_opt_gains_typed(
            &[0, 0, 1],
            &[5.0, 5.0, 5.0],
            &[20.0, 30.0, 25.0],
            &[18.0, 22.0, 10.0],
            8,
        );
        assert_eq!(gains, vec![2.0, 1.0, 30.0, 22.0, 8.0, 0.0, 20.0, 18.0, 2.0]);
    }
}
