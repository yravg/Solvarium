//! Spider Switch/Trigger branching & cancellation fixed-point solver (Wave 16: `analysis/parity/branches.ts`).
//!
//! Zero-JSON typed-array fixed-point solver for branch states, link taken/live flags, and cancelled activities.

/// Evaluate Switch/Trigger branch states and propagate activity cancellations.
///
/// - `dph_kind[i]`: `0=normal, 1=Switch, 2=Trigger`
/// - `switch_no[i]`: 1 if Switch state is `'No'`, 0 for `'Yes'`
/// - `trigger_prob[i]`: trigger probability (%)
/// - `forced_state[i]`: `0=unforced, 1=forced false, 2=forced true`
/// - `ml_on`: 1 if `mostLikely.on`
/// - `ml_threshold_mode`: 1 if `rule === 'threshold'`, 0 for `'most_likely'`
/// - `ml_threshold`: threshold value (default 50)
/// - `link_from`, `link_to`: endpoint activity indices (`0..n_acts`)
/// - `link_cond`: `0=empty/other, 1=Always, 2=Yes, 3=No`
///
/// Returns `n_acts * 2 + n_links * 2` `u8`s:
/// - `[0..n_acts]`: state (`0=none, 1=Yes, 2=No, 3=occurs, 4=not`)
/// - `[n_acts..2*n_acts]`: cancelled (`0|1`)
/// - `[2*n_acts..2*n_acts+n_links]`: taken (`0|1`)
/// - `[2*n_acts+n_links..2*n_acts+2*n_links]`: live (`0|1`)
#[allow(clippy::too_many_arguments)]
pub fn parity_branch_state_typed(
    dph_kind: &[u8],
    switch_no: &[u8],
    trigger_prob: &[f64],
    forced_state: &[u8],
    ml_on: u8,
    ml_threshold_mode: u8,
    ml_threshold: f64,
    link_from: &[u32],
    link_to: &[u32],
    link_cond: &[u8],
) -> Vec<u8> {
    let n = dph_kind.len();
    let m = link_from.len();
    let mut states = vec![0u8; n];
    for i in 0..n {
        if dph_kind[i] == 1 {
            states[i] = if switch_no[i] != 0 { 2 } else { 1 };
        } else if dph_kind[i] == 2 {
            let occurs = match forced_state[i] {
                1 => false,
                2 => true,
                _ => {
                    let p = if trigger_prob[i].is_finite() {
                        trigger_prob[i]
                    } else {
                        0.0
                    };
                    if p >= 100.0 {
                        true
                    } else if ml_on == 0 {
                        false
                    } else if ml_threshold_mode != 0 {
                        let thr = if ml_threshold.is_finite() && ml_threshold != 0.0 {
                            ml_threshold
                        } else {
                            50.0
                        };
                        p >= thr
                    } else {
                        p > 50.0
                    }
                }
            };
            states[i] = if occurs { 3 } else { 4 };
        }
    }

    let mut taken = vec![0u8; m];
    let mut into: Vec<Vec<usize>> = vec![Vec::new(); n];
    for k in 0..m {
        let from = link_from[k] as usize;
        let to = link_to[k] as usize;
        if from >= n || to >= n {
            continue;
        }
        let st = states[from];
        let cond = link_cond[k];
        let tk = if st == 0 || cond == 1 {
            true
        } else if dph_kind[from] == 2 {
            if cond == 3 {
                st == 4
            } else {
                st == 3
            }
        } else if cond == 2 {
            st == 1
        } else if cond == 3 {
            st == 2
        } else {
            true
        };
        taken[k] = if tk { 1 } else { 0 };
        into[to].push(k);
    }

    let mut cancelled = vec![0u8; n];
    let mut changed = true;
    while changed {
        changed = false;
        for code in 0..n {
            if cancelled[code] != 0 || into[code].is_empty() {
                continue;
            }
            if into[code]
                .iter()
                .all(|&k| taken[k] == 0 || cancelled[link_from[k] as usize] != 0)
            {
                cancelled[code] = 1;
                changed = true;
            }
        }
    }

    let mut live = vec![0u8; m];
    for k in 0..m {
        let from = link_from[k] as usize;
        let to = link_to[k] as usize;
        if from < n && to < n && taken[k] != 0 && cancelled[from] == 0 && cancelled[to] == 0 {
            live[k] = 1;
        }
    }

    let mut out = Vec::with_capacity(n * 2 + m * 2);
    out.extend_from_slice(&states);
    out.extend_from_slice(&cancelled);
    out.extend_from_slice(&taken);
    out.extend_from_slice(&live);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cancels_untaken_switch_branch_and_keeps_join() {
        // 0: Switch(Yes), 1: Yes-branch, 2: No-branch, 3: Join(1->3, 2->3)
        let out = parity_branch_state_typed(
            &[1, 0, 0, 0],
            &[0, 0, 0, 0],
            &[0.0; 4],
            &[0; 4],
            0,
            0,
            50.0,
            &[0, 0, 1, 2],
            &[1, 2, 3, 3],
            &[2, 3, 0, 0],
        );
        // cancelled: [0, 0, 1, 0]
        assert_eq!(&out[4..8], &[0, 0, 1, 0]);
        // live: [1, 0, 1, 0]
        assert_eq!(&out[12..16], &[1, 0, 1, 0]);
    }
}
