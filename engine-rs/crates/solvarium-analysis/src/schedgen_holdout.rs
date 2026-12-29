//! SchedGen holdout split & duration-prediction evaluator (`app/src/schedgen/eval/holdout.ts`).

/// Frozen holdout bit-mix over FNV-1a 32-bit hashes: returns `1` if holdout (`mixed % 4 == 0`), else `0`.
pub fn schedgen_is_holdout_batch_typed(hashes: &[u32]) -> Vec<u8> {
    let mut out = Vec::with_capacity(hashes.len());
    for &raw in hashes {
        let mut h = raw;
        h ^= h >> 16;
        h = h.wrapping_mul(0x045d_9f3b);
        h ^= h >> 16;
        out.push(if h % 4 == 0 { 1 } else { 0 });
    }
    out
}

/// Evaluates holdout duration predictions per work type `0..n_types`:
/// groups `act_dur` by `act_type`, computes median `ds[len >> 1]`, checks
/// `lib_dur[t] > 0 && |ln(lib_dur[t] / med)| <= LN_2`.
/// Returns `n_types` values: `-1` = no activities of that type, `0` = fail, `1` = pass.
pub fn schedgen_holdout_dur_eval_typed(
    act_type: &[u32],
    act_dur: &[f64],
    n_types: u32,
    lib_dur: &[f64],
) -> Vec<i32> {
    let nt = n_types as usize;
    let mut buckets: Vec<Vec<f64>> = vec![Vec::new(); nt];
    let m = act_type.len().min(act_dur.len());
    for i in 0..m {
        let t = act_type[i] as usize;
        let d = act_dur[i];
        if t < nt && d > 0.0 && d.is_finite() {
            buckets[t].push(d);
        }
    }
    let ln2 = std::f64::consts::LN_2;
    let mut out = Vec::with_capacity(nt);
    for (t, ds) in buckets.iter_mut().enumerate() {
        if ds.is_empty() {
            out.push(-1);
            continue;
        }
        ds.sort_unstable_by(|a, b| a.total_cmp(b));
        let med = ds[ds.len() >> 1];
        let v = lib_dur.get(t).copied().unwrap_or(f64::NAN);
        let pass = v.is_finite() && v > 0.0 && (v / med).ln().abs() <= ln2;
        out.push(if pass { 1 } else { 0 });
    }
    out
}
