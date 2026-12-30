//! Wave 14 #2: `analysis/quality/cleanse.ts` — open-end candidate graph reachability & ranking.

/// Batch rank candidate successors or predecessors for open-end cleansing.
/// For each query activity `q` in `query_idx`:
/// - runs iterative DFS on `reach_off`/`reach_to` (preds for succCands, succs for predCands)
/// - excludes self, non-live, reachable ancestors/descendants, already-linked neighbors, and `excl_id`
/// - scores valid candidates by `max(0, date_gap) + wbsPenalty`
/// - returns up to `cand_n` candidate indices per query (padded with `-1`), appending `excl_id` at the end if valid.
///
/// Output: `query_idx.len() * cand_n` i32s.
#[allow(clippy::too_many_arguments)]
pub fn quality_cleanse_rank_cands_typed(
    n: usize,
    live: &[u8],
    es: &[f64],
    ef: &[f64],
    wbs_id: &[u32],
    wbs1_id: &[u32],
    reach_off: &[u32],
    reach_to: &[u32],
    have_off: &[u32],
    have_to: &[u32],
    query_idx: &[u32],
    is_succ_mode: u8,
    excl_id: i32,
    cand_n: u32,
) -> Vec<i32> {
    let k_max = cand_n as usize;
    let q_len = query_idx.len();
    let mut out = vec![-1_i32; q_len * k_max];
    if n == 0 || k_max == 0 || q_len == 0 {
        return out;
    }

    let mut seen = vec![0_u32; n];
    let mut have = vec![0_u32; n];
    let mut stack: Vec<usize> = Vec::with_capacity(64);
    let mut cands: Vec<(f64, usize)> = Vec::with_capacity(64);
    let mut epoch = 0_u32;

    for (qi, &q_u32) in query_idx.iter().enumerate() {
        let a = q_u32 as usize;
        if a >= n {
            continue;
        }
        epoch = epoch.wrapping_add(1);
        if epoch == 0 {
            seen.fill(0);
            have.fill(0);
            epoch = 1;
        }

        // Reachability DFS from `a`
        stack.clear();
        stack.push(a);
        while let Some(cur) = stack.pop() {
            let s = reach_off.get(cur).copied().unwrap_or(0) as usize;
            let e = reach_off.get(cur + 1).copied().unwrap_or(s as u32) as usize;
            for &nxt_u32 in &reach_to[s..e.min(reach_to.len())] {
                let nxt = nxt_u32 as usize;
                if nxt < n && seen[nxt] != epoch {
                    seen[nxt] = epoch;
                    stack.push(nxt);
                }
            }
        }

        // Mark already-linked neighbors
        let hs = have_off.get(a).copied().unwrap_or(0) as usize;
        let he = have_off.get(a + 1).copied().unwrap_or(hs as u32) as usize;
        for &nb_u32 in &have_to[hs..he.min(have_to.len())] {
            let nb = nb_u32 as usize;
            if nb < n {
                have[nb] = epoch;
            }
        }

        let a_es = es[a];
        let a_ef = ef[a];
        let a_wbs = wbs_id[a];
        let a_wbs1 = wbs1_id[a];
        let excl_valid = excl_id >= 0
            && (excl_id as usize) < n
            && (excl_id as usize) != a
            && live[excl_id as usize] != 0
            && seen[excl_id as usize] != epoch
            && have[excl_id as usize] != epoch;

        cands.clear();
        for c in 0..n {
            if c == a || live[c] == 0 || seen[c] == epoch || have[c] == epoch {
                continue;
            }
            if excl_id >= 0 && c == excl_id as usize {
                continue;
            }
            let gap_val = if is_succ_mode != 0 {
                if !es[c].is_finite() || !a_ef.is_finite() || es[c] < a_ef {
                    continue;
                }
                (es[c] - a_ef).max(0.0)
            } else {
                if !ef[c].is_finite() || !a_es.is_finite() || ef[c] > a_es {
                    continue;
                }
                (a_es - ef[c]).max(0.0)
            };
            let pen = if a_wbs != 0 && a_wbs == wbs_id[c] {
                0.0
            } else if a_wbs1 != 0 && a_wbs1 == wbs1_id[c] {
                3.0
            } else {
                10.0
            };
            cands.push((gap_val + pen, c));
        }

        cands.sort_by(|x, y| {
            x.0.partial_cmp(&y.0)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| x.1.cmp(&y.1))
        });

        let limit = if excl_valid {
            k_max.saturating_sub(1)
        } else {
            k_max
        };
        let base = qi * k_max;
        let take = cands.len().min(limit);
        for j in 0..take {
            out[base + j] = cands[j].1 as i32;
        }
        if excl_valid && take < k_max {
            out[base + take] = excl_id;
        }
    }

    out
}
