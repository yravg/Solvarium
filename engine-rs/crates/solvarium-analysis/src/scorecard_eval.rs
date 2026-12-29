//! DCMA Scorecard weighted composite, category sub-scores, and maturity classifier
//! (Wave 11: `analysis/quality/scorecard.ts`).

const HEADLINE_NOS: [u32; 12] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 13, 14];
const HEADLINE_WEIGHTS: [f64; 12] = [
    12.0, 6.0, 6.0, 6.0, 4.0, 6.0, 6.0, 6.0, 4.0, 14.0, 14.0, 16.0,
];

#[inline]
fn result_score(code: u8) -> Option<f64> {
    match code {
        0 => Some(1.0),
        1 => Some(0.5),
        2 => Some(0.0),
        _ => None,
    }
}

/// Computes weighted DCMA headline composite score (0..100, or NaN when no scored rows).
/// `results`: 0 = pass, 1 = warn, 2 = fail, 3 = n/c or info.
/// `weights`: NaN means use default headline weight.
pub fn scorecard_composite_typed(nos: &[u32], results: &[u8], weights: &[f64]) -> f64 {
    let n = nos.len().min(results.len());
    let mut w_sum = 0.0f64;
    let mut got = 0.0f64;
    for (hi, &hno) in HEADLINE_NOS.iter().enumerate() {
        let found = nos.iter().take(n).position(|&x| x == hno);
        let Some(idx) = found else { continue };
        let Some(sc) = result_score(results[idx]) else {
            continue;
        };
        let wt = if idx < weights.len() && !weights[idx].is_nan() {
            weights[idx]
        } else {
            HEADLINE_WEIGHTS[hi]
        };
        w_sum += wt;
        got += wt * sc;
    }
    if w_sum > 0.0 {
        (100.0 * got) / w_sum
    } else {
        f64::NAN
    }
}

/// Groups scorecard cards into `n_cats` categories.
/// `results`: 0 = pass, 1 = warn, 2 = fail, 3 = n/c, 4 = other.
/// `weights`: NaN means default weight 1.0.
/// Returns `n_cats * 6` f64s: per category `[score (NaN if w==0), pass, warn, fail, nc, count]`.
pub fn scorecard_group_cards_typed(
    cat_ids: &[u32],
    results: &[u8],
    weights: &[f64],
    n_cats: u32,
) -> Vec<f64> {
    let nc = n_cats as usize;
    let mut w_sum = vec![0.0f64; nc];
    let mut got = vec![0.0f64; nc];
    let mut pass = vec![0u32; nc];
    let mut warn = vec![0u32; nc];
    let mut fail = vec![0u32; nc];
    let mut n_nc = vec![0u32; nc];
    let mut total = vec![0u32; nc];

    let n = cat_ids.len().min(results.len());
    for i in 0..n {
        let c = cat_ids[i] as usize;
        if c >= nc {
            continue;
        }
        total[c] += 1;
        let code = results[i];
        match code {
            0 => pass[c] += 1,
            1 => warn[c] += 1,
            2 => fail[c] += 1,
            3 => n_nc[c] += 1,
            _ => {}
        }
        if let Some(sc) = result_score(code) {
            let wt = if i < weights.len() && !weights[i].is_nan() {
                weights[i]
            } else {
                1.0
            };
            w_sum[c] += wt;
            got[c] += wt * sc;
        }
    }

    let mut out = Vec::with_capacity(nc * 6);
    for c in 0..nc {
        let score = if w_sum[c] > 0.0 {
            (100.0 * got[c]) / w_sum[c]
        } else {
            f64::NAN
        };
        out.push(score);
        out.push(pass[c] as f64);
        out.push(warn[c] as f64);
        out.push(fail[c] as f64);
        out.push(n_nc[c] as f64);
        out.push(total[c] as f64);
    }
    out
}

/// Maps a composite score to maturity level 1..=5, or 0 for NaN.
pub fn scorecard_maturity_typed(score: f64) -> i32 {
    if score.is_nan() {
        return 0;
    }
    if score >= 90.0 {
        5
    } else if score >= 80.0 {
        4
    } else if score >= 65.0 {
        3
    } else if score >= 40.0 {
        2
    } else {
        1
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_composite_and_maturity() {
        let nos = [1, 2, 3, 4];
        let res = [0u8, 1, 2, 3];
        let wts = [12.0, 6.0, 6.0, 6.0];
        let c = scorecard_composite_typed(&nos, &res, &wts);
        assert!((c - 62.5).abs() < 1e-12);
        assert_eq!(scorecard_maturity_typed(c), 2);
        assert_eq!(scorecard_maturity_typed(90.0), 5);
    }

    #[test]
    fn test_group_cards() {
        let out = scorecard_group_cards_typed(&[0, 0, 1], &[0, 1, 2], &[2.0, 2.0, 1.0], 2);
        assert!((out[0] - 75.0).abs() < 1e-12);
        assert_eq!(out[1], 1.0);
        assert_eq!(out[2], 1.0);
        assert_eq!(out[5], 2.0);
        assert_eq!(out[6], 0.0);
        assert_eq!(out[9], 1.0);
    }
}
