//! Wave 14 #8: `analysis/quality/ribbon.ts` — ribbon column scoring & deterministic row ordering.

/// Score a flat `n_rows x n_cols` matrix of cell result codes (row-major).
/// Result codes: 0=pass, 1=warn, 2=fail, 3=n/c, 4=empty/info.
/// Output: `n_cols * 6` i32s: `[pass, warn, fail, nc, scored, score_or_neg1]` per column.
pub fn quality_ribbon_scores_typed(results: &[u8], n_rows: u32, n_cols: u32) -> Vec<i32> {
    let nr = n_rows as usize;
    let nc = n_cols as usize;
    let mut out = vec![0_i32; nc * 6];
    if nr == 0 || nc == 0 {
        for c in 0..nc {
            out[c * 6 + 5] = -1;
        }
        return out;
    }
    for r in 0..nr {
        let base = r * nc;
        for c in 0..nc {
            let code = results.get(base + c).copied().unwrap_or(4);
            let o = c * 6;
            match code {
                0 => out[o] += 1,
                1 => out[o + 1] += 1,
                2 => out[o + 2] += 1,
                3 => out[o + 3] += 1,
                _ => {}
            }
        }
    }
    for c in 0..nc {
        let o = c * 6;
        let scored = out[o] + out[o + 1] + out[o + 2];
        out[o + 4] = scored;
        out[o + 5] = if scored > 0 {
            ((100.0 * (out[o] as f64)) / (scored as f64)).round() as i32
        } else {
            -1
        };
    }
    out
}

/// Deterministic row sort order for `ribbonOrder`:
/// Sort by ascending `ranks` (0=fail, 1=warn, 2=pass, 3=other), then descending `nums` (`-1` when absent), then ascending original index.
pub fn quality_ribbon_order_typed(ranks: &[u8], nums: &[f64]) -> Vec<u32> {
    let n = ranks.len().min(nums.len());
    let mut idx: Vec<u32> = (0..n as u32).collect();
    idx.sort_by(|&a, &b| {
        let ai = a as usize;
        let bi = b as usize;
        ranks[ai]
            .cmp(&ranks[bi])
            .then_with(|| {
                let na = if nums[ai].is_finite() { nums[ai] } else { -1.0 };
                let nb = if nums[bi].is_finite() { nums[bi] } else { -1.0 };
                nb.partial_cmp(&na).unwrap_or(std::cmp::Ordering::Equal)
            })
            .then_with(|| a.cmp(&b))
    });
    idx
}
