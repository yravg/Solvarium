//! SchedGen automation rules column ranking & float-signal evaluation (Wave 16: `schedgen/generate/rules.ts`).
//!
//! Zero-JSON typed-array kernels for learned layout column ranking and formula-table evaluation.

/// Rank candidate learned layout columns by frequency descending, then original pre-sorted key index ascending.
///
/// - `counts[i]`: occurrence count for candidate `i` (candidates must already be sorted lexicographically by key)
/// - `valid[i]`: 1 if column passes `/^[A-Za-z][\w]*$/` and not `/^c_|^UF_/`, 0 otherwise
/// - `max_take`: maximum columns to return (e.g. 14)
///
/// Returns the selected original indices in ranked order.
pub fn schedgen_rules_rank_cols_typed(counts: &[u32], valid: &[u8], max_take: u32) -> Vec<u32> {
    let n = counts.len().min(valid.len());
    let mut idxs: Vec<u32> = (0..n as u32)
        .filter(|&i| valid[i as usize] != 0)
        .collect();
    idxs.sort_by(|&a, &b| {
        counts[b as usize]
            .cmp(&counts[a as usize])
            .then_with(|| a.cmp(&b))
    });
    idxs.truncate(max_take as usize);
    idxs
}

/// Evaluate SchedGen F49/F108 automation metrics per activity.
///
/// - `tf[i]`: total float (days)
/// - `cost[i]`: activity total cost
///
/// Returns `n * 3` `f64`s per activity: `[float_signal (1|2|3), contingency (cost*0.1), risk_band (0=High,1=Medium,2=Low)]`.
pub fn schedgen_rules_signals_typed(tf: &[f64], cost: &[f64]) -> Vec<f64> {
    let n = tf.len().min(cost.len());
    let mut out = Vec::with_capacity(n * 3);
    for i in 0..n {
        let f = tf[i];
        let sig = if f <= 0.0 {
            3.0
        } else if f <= 10.0 {
            2.0
        } else {
            1.0
        };
        let cont = cost[i] * 0.1;
        let band = if f <= 5.0 {
            0.0
        } else if f <= 20.0 {
            1.0
        } else {
            2.0
        };
        out.extend_from_slice(&[sig, cont, band]);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rank_cols_and_signals() {
        let ranked = schedgen_rules_rank_cols_typed(&[5, 10, 10, 2], &[1, 1, 1, 0], 2);
        assert_eq!(ranked, vec![1, 2]);
        let sigs = schedgen_rules_signals_typed(&[0.0, 8.0, 25.0], &[100.0, 200.0, 300.0]);
        assert_eq!(sigs, vec![3.0, 10.0, 0.0, 2.0, 20.0, 1.0, 1.0, 30.0, 2.0]);
    }
}
