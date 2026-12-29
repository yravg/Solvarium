//! SchedGen batch multinomial Naive Bayes activity-name classifier
//! (`app/src/schedgen/learn/classify.ts` `classifyBatch`).
//!
//! Computes exact log-posterior scores across all work types (pre-sorted in lexicographical
//! type-ID order so tie-breaks match JS `a[0] < b[0] ? -1 : 1`), selects top-1 & top-2,
//! and returns softmax confidence rounded to 3 decimal places.

/// Classify a batch of `N` activities in a single typed-array pass.
///
/// Output layout: flat `Vec<f64>` of length `N * 3`:
/// - `out[i*3]`: `type_idx` (`-2.0` = `'MS'`, `-1.0` = `null`, `>= 0.0` = index into `types`)
/// - `out[i*3 + 1]`: `alt_idx` (`-1.0` = `null`, `>= 0.0` = index into `types`)
/// - `out[i*3 + 2]`: `conf` (`0.0..=1.0`, rounded to 3 decimals)
#[allow(clippy::too_many_arguments)]
pub fn schedgen_classify_batch_typed(
    doc_counts: &[f64],
    tot_counts: &[f64],
    vocab_size: u32,
    tok_offsets: &[u32],
    tok_types: &[u32],
    tok_counts: &[f64],
    act_durs: &[f64],
    act_tok_offsets: &[u32],
    act_tok_ids: &[u32],
) -> Vec<f64> {
    let t_len = doc_counts.len();
    let n = act_durs.len();
    if n == 0 || act_tok_offsets.len() != n + 1 {
        return Vec::new();
    }

    let mut out = vec![0.0f64; n * 3];
    if t_len == 0 {
        for i in 0..n {
            if act_durs[i] == 0.0 {
                out[i * 3] = -2.0;
                out[i * 3 + 1] = -1.0;
                out[i * 3 + 2] = 1.0;
            } else {
                out[i * 3] = -1.0;
                out[i * 3 + 1] = -1.0;
                out[i * 3 + 2] = 0.0;
            }
        }
        return out;
    }

    let total_docs: f64 = doc_counts.iter().sum();
    let alpha_v = 0.1 * f64::from(vocab_size);

    let mut log_prior = vec![0.0f64; t_len];
    let mut denom = vec![0.0f64; t_len];
    let mut base_tok_log = vec![0.0f64; t_len];
    for t in 0..t_len {
        log_prior[t] = (doc_counts[t] / total_docs).ln();
        let d = tot_counts[t] + alpha_v;
        denom[t] = d;
        base_tok_log[t] = (0.1 / d).ln();
    }

    let n_vocab_used = tok_offsets.len().saturating_sub(1);
    let mut scores = vec![0.0f64; t_len];

    for i in 0..n {
        if act_durs[i] == 0.0 {
            out[i * 3] = -2.0;
            out[i * 3 + 1] = -1.0;
            out[i * 3 + 2] = 1.0;
            continue;
        }
        let a = act_tok_offsets[i] as usize;
        let b = act_tok_offsets[i + 1] as usize;
        if a >= b {
            out[i * 3] = -1.0;
            out[i * 3 + 1] = -1.0;
            out[i * 3 + 2] = 0.0;
            continue;
        }

        let k_len = (b - a) as f64;
        for t in 0..t_len {
            scores[t] = log_prior[t] + k_len * base_tok_log[t];
        }

        for &tok_id_u32 in &act_tok_ids[a..b] {
            let tok_id = tok_id_u32 as usize;
            if tok_id < n_vocab_used {
                let ta = tok_offsets[tok_id] as usize;
                let tb = tok_offsets[tok_id + 1] as usize;
                for idx in ta..tb {
                    let t = tok_types[idx] as usize;
                    let cnt = tok_counts[idx];
                    if t < t_len && cnt > 0.0 {
                        // Replace base_tok_log[t] = ln(0.1 / denom[t]) with ln((cnt + 0.1) / denom[t])
                        scores[t] += ((cnt + 0.1) / denom[t]).ln() - base_tok_log[t];
                    }
                }
            }
        }

        // Find top-1 and top-2 (tie-break by smaller index since types are pre-sorted lexicographically)
        let mut best_i = 0usize;
        let mut best_v = scores[0];
        let mut second_i: Option<usize> = None;
        let mut second_v = f64::NEG_INFINITY;

        for (t, &s) in scores.iter().enumerate().skip(1) {
            if s > best_v {
                second_i = Some(best_i);
                second_v = best_v;
                best_i = t;
                best_v = s;
            } else if second_i.is_none() || s > second_v {
                second_i = Some(t);
                second_v = s;
            }
        }

        let mut z = 0.0f64;
        for &s in &scores {
            z += (s - best_v).exp();
        }
        let conf = ((1.0 / z) * 1000.0).round() / 1000.0;

        out[i * 3] = best_i as f64;
        out[i * 3 + 1] = second_i.map_or(-1.0, |idx| idx as f64);
        out[i * 3 + 2] = conf;
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_milestone_unknown_and_tokens() {
        // 2 types: 0="CON", 1="EXC"
        let doc_counts = [3.0, 3.0];
        let tot_counts = [6.0, 6.0];
        // 2 tokens: 0="concrete" -> type 0 (3), 1="excavate" -> type 1 (3)
        let tok_offsets = [0, 1, 2];
        let tok_types = [0, 1];
        let tok_counts = [3.0, 3.0];

        let act_durs = [0.0, 5.0, 10.0, 3.0];
        let act_tok_offsets = [0, 0, 1, 2, 2];
        let act_tok_ids = [0, 1];

        let out = schedgen_classify_batch_typed(
            &doc_counts,
            &tot_counts,
            2,
            &tok_offsets,
            &tok_types,
            &tok_counts,
            &act_durs,
            &act_tok_offsets,
            &act_tok_ids,
        );
        // act 0: MS
        assert_eq!(out[0], -2.0);
        assert_eq!(out[2], 1.0);
        // act 1: CON
        assert_eq!(out[3], 0.0);
        assert_eq!(out[4], 1.0);
        assert!(out[5] > 0.9);
        // act 2: EXC
        assert_eq!(out[6], 1.0);
        assert_eq!(out[7], 0.0);
        assert!(out[8] > 0.9);
        // act 3: unknown
        assert_eq!(out[9], -1.0);
        assert_eq!(out[11], 0.0);
    }
}
