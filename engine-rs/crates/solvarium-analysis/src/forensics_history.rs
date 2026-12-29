//! Forensics milestone history, finish movements & snapshot matrix (Wave 16: `analysis/forensics/history.ts`).
//!
//! Zero-JSON typed-array kernels for snapshot matrix transitions/counts and top-K finish movement ranking.

/// Compute snapshot matrix transitions, active rows, and per-revision counts.
///
/// - `n_acts`, `n_revs`: grid dimensions
/// - `states`: row-major `n_acts * n_revs` cell states (`0=not in file, 1=absent, 2=present`)
///
/// Returns packed `i32`:
/// - `[n_active]`
/// - `n_revs` per-revision present counts
/// - For each active row `k` in `0..n_active`: `[act_idx, move_0, ..., move_{n_revs-1}]`
///   where `move` is `0=none, 1=entered, 2=left`.
pub fn forensics_snapshot_matrix_typed(n_acts: u32, n_revs: u32, states: &[u8]) -> Vec<i32> {
    let na = n_acts as usize;
    let nr = n_revs as usize;
    let mut counts = vec![0i32; nr];
    let mut active_rows: Vec<(i32, Vec<i32>)> = Vec::new();

    for a in 0..na {
        let base = a * nr;
        let mut any_present = false;
        for r in 0..nr {
            if states[base + r] == 2 {
                any_present = true;
                break;
            }
        }
        if !any_present {
            continue;
        }
        let mut moves = Vec::with_capacity(nr);
        for r in 0..nr {
            let cur = states[base + r];
            if cur == 2 {
                counts[r] += 1;
            }
            if r == 0 {
                moves.push(0);
            } else {
                let prev = states[base + r - 1];
                if cur == 2 && prev != 2 {
                    moves.push(1);
                } else if cur != 2 && prev == 2 {
                    moves.push(2);
                } else {
                    moves.push(0);
                }
            }
        }
        active_rows.push((a as i32, moves));
    }

    let mut out = Vec::with_capacity(1 + nr + active_rows.len() * (1 + nr));
    out.push(active_rows.len() as i32);
    out.extend_from_slice(&counts);
    for (idx, moves) in active_rows {
        out.push(idx);
        out.extend_from_slice(&moves);
    }
    out
}

/// Rank non-zero finish movements by `|dF|` descending, then original pre-sorted ID index ascending, taking `top_k`.
pub fn forensics_top_movements_typed(df: &[f64], top_k: u32) -> Vec<u32> {
    let mut idxs: Vec<u32> = (0..df.len() as u32)
        .filter(|&i| df[i as usize] != 0.0 && df[i as usize].is_finite())
        .collect();
    idxs.sort_by(|&a, &b| {
        df[b as usize]
            .abs()
            .total_cmp(&df[a as usize].abs())
            .then_with(|| a.cmp(&b))
    });
    idxs.truncate(top_k as usize);
    idxs
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn snapshot_matrix_and_movements() {
        let out = forensics_snapshot_matrix_typed(2, 3, &[1, 2, 1, 1, 1, 1]);
        assert_eq!(out[0], 1); // 1 active row
        assert_eq!(&out[1..4], &[0, 1, 0]); // counts
        assert_eq!(&out[4..8], &[0, 0, 1, 2]); // act 0: none, entered, left

        let top = forensics_top_movements_typed(&[0.0, -5.0, 10.0, 5.0], 2);
        assert_eq!(top, vec![2, 1]);
    }
}
