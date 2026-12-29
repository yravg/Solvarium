//! XLG-2 standard installation sequence check (Wave 16: `analysis/xlg/sequence.ts`).
//!
//! Zero-JSON typed-array kernel checking phase-order rules and platform exceptions.

/// Check installation sequence rules across platforms and phases.
///
/// Activities must be pre-indexed with `act_id_rank[i]` giving lexicographical ID rank for deterministic tie-breaking.
/// - `n_platforms`: number of platforms (in platform order `0..n_platforms`)
/// - `act_pf[i]`: platform index (`0..n_platforms`), or `-1` if skipped
/// - `act_phase[i]`: phase index (`0..8`), or `-1` if skipped
/// - `act_start[i]`, `act_end[i]`: integer start/end dates
/// - `act_id_rank[i]`: tie-break rank (smaller wins on equal end/start)
/// - `rule_before`, `rule_after`, `rule_gap`: rule specs (`n_rules`)
/// - `exc_pf`, `exc_before`, `exc_after`, `exc_skip`, `exc_gap`: exception specs (`n_exc`, `exc_gap = -1` means inherit rule gap)
///
/// Returns packed `i32`s:
/// - `[checked_acts, skipped_acts]`
/// - Followed by 6-tuples per violation: `[pf_idx, rule_idx, before_act_idx, after_act_idx, overlap, gap]`.
#[allow(clippy::too_many_arguments)]
pub fn xlg_sequence_check_typed(
    n_platforms: u32,
    act_pf: &[i32],
    act_phase: &[i32],
    act_start: &[i32],
    act_end: &[i32],
    act_id_rank: &[u32],
    rule_before: &[u8],
    rule_after: &[u8],
    rule_gap: &[i32],
    exc_pf: &[i32],
    exc_before: &[u8],
    exc_after: &[u8],
    exc_skip: &[u8],
    exc_gap: &[i32],
) -> Vec<i32> {
    let np = n_platforms as usize;
    let n_acts = act_pf.len();
    let n_rules = rule_before.len();
    let n_exc = exc_pf.len();

    // Per (pf, phase): store best max-end act (for `before`) and best min-start act (for `after`).
    let slots = np * 8;
    let mut best_before = vec![-1i32; slots];
    let mut best_after = vec![-1i32; slots];
    let mut skipped = 0i32;

    for i in 0..n_acts {
        let pf = act_pf[i];
        let ph = act_phase[i];
        if pf < 0 || (pf as usize) >= np || !(0..8).contains(&ph) {
            skipped += 1;
            continue;
        }
        let slot = (pf as usize) * 8 + (ph as usize);
        let cur_b = best_before[slot];
        if cur_b < 0
            || act_end[i] > act_end[cur_b as usize]
            || (act_end[i] == act_end[cur_b as usize]
                && act_id_rank[i] < act_id_rank[cur_b as usize])
        {
            best_before[slot] = i as i32;
        }
        let cur_a = best_after[slot];
        if cur_a < 0
            || act_start[i] < act_start[cur_a as usize]
            || (act_start[i] == act_start[cur_a as usize]
                && act_id_rank[i] < act_id_rank[cur_a as usize])
        {
            best_after[slot] = i as i32;
        }
    }

    let mut out = vec![n_acts as i32 - skipped, skipped];
    for pf in 0..np {
        for r in 0..n_rules {
            let rb = rule_before[r];
            let ra = rule_after[r];
            let bi = best_before[pf * 8 + rb as usize];
            let ai = best_after[pf * 8 + ra as usize];
            if bi < 0 || ai < 0 {
                continue;
            }
            let mut skip = false;
            let mut gap = rule_gap[r];
            for e in 0..n_exc {
                if exc_pf[e] == pf as i32 && exc_before[e] == rb && exc_after[e] == ra {
                    if exc_skip[e] != 0 {
                        skip = true;
                    } else if exc_gap[e] >= 0 {
                        gap = exc_gap[e];
                    }
                    break;
                }
            }
            if skip {
                continue;
            }
            let b_end = act_end[bi as usize];
            let a_start = act_start[ai as usize];
            if a_start < b_end + gap {
                out.extend_from_slice(&[
                    pf as i32,
                    r as i32,
                    bi,
                    ai,
                    b_end + gap - a_start,
                    gap,
                ]);
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_sequence_violation_and_exception() {
        let out = xlg_sequence_check_typed(
            1,
            &[0, 0, -1],
            &[6, 7, -1], // JKT=6, TS=7
            &[0, 5, 0],
            &[10, 15, 5],
            &[0, 1, 2],
            &[6],
            &[7],
            &[0],
            &[],
            &[],
            &[],
            &[],
            &[],
        );
        assert_eq!(out, vec![2, 1, 0, 0, 0, 1, 5, 0]);
    }
}
