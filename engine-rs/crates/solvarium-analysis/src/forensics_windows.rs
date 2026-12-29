//! Wave 15: Forensics Update-Window Longest-Path kernel (`analysis/forensics/windows.ts`).
//!
//! Zero-JSON typed-slice kernel for:
//! - `forensics_windows_longest_path_typed`: traces `drivingPreds` + `longestPath` from `end_idx`
//!   backwards through driving remaining-work predecessors (breaking ties by latest `EF`, then order).

/// Trace `longestPath` using precomputed per-edge implied-start values.
///
/// - `skip`: length `n_acts` (`1` = Done or LOE)
/// - `st_arr`: length `n_acts` (`RS` if Active else `ES`)
/// - `ef_arr`: length `n_acts` (`EF`)
/// - `pred_off`: length `n_acts + 1` offsets into `pred_idx` and `pred_implied`
/// - `end_idx`: starting sink activity index
///
/// Returns activity indices along the longest path, earliest first (matching `longestPath().reverse()`).
pub fn forensics_windows_longest_path_typed(
    skip: &[u8],
    st_arr: &[f64],
    ef_arr: &[f64],
    pred_off: &[u32],
    pred_idx: &[u32],
    pred_implied: &[f64],
    end_idx: i32,
) -> Vec<u32> {
    let n = skip
        .len()
        .min(st_arr.len())
        .min(ef_arr.len())
        .min(pred_off.len().saturating_sub(1));
    if end_idx < 0 || (end_idx as usize) >= n {
        return Vec::new();
    }

    let mut seen = vec![false; n];
    let mut path: Vec<u32> = Vec::new();
    let mut cur = Some(end_idx as usize);

    while let Some(u) = cur {
        if seen[u] {
            break;
        }
        seen[u] = true;
        path.push(u as u32);
        if skip[u] != 0 {
            break;
        }
        let st_u = st_arr[u];
        let p_st = pred_off[u] as usize;
        let p_en = (pred_off[u + 1] as usize)
            .min(pred_idx.len())
            .min(pred_implied.len());

        let mut best_p: Option<usize> = None;
        let mut best_ef = f64::NEG_INFINITY;
        for k in p_st..p_en {
            let p = pred_idx[k] as usize;
            if p >= n || skip[p] != 0 {
                continue;
            }
            if pred_implied[k] >= st_u {
                let ef_p = ef_arr[p];
                if best_p.is_none() || ef_p > best_ef {
                    best_p = Some(p);
                    best_ef = ef_p;
                }
            }
        }
        cur = best_p;
    }

    path.reverse();
    path
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn longest_path_picks_latest_driving_pred() {
        // 0 (EF=5) -> 2 (st=10, implied=5), 1 (EF=10) -> 2 (st=10, implied=10)
        let out = forensics_windows_longest_path_typed(
            &[0, 0, 0],
            &[0.0, 0.0, 10.0],
            &[5.0, 10.0, 15.0],
            &[0, 0, 0, 2],
            &[0, 1],
            &[5.0, 10.0],
            2,
        );
        assert_eq!(out, vec![1, 2]);
    }
}
