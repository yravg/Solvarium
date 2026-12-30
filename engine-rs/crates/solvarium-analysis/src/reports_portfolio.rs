//! Wave 14 #3: `analysis/reports/portfolio.ts` — submittal gate scoring & top-risk counting.

/// Score submittal findings across 4 categories (0=logic, 1=float, 2=durations, 3=resources).
/// `find_status`: 0=pass, 1=warn, 2=fail.
/// `find_cat_mask`: bitmask of categories (bit 0..3) the finding belongs to.
/// `find_is_hard`: 1 if finding is a hard stop and failed.
/// `cat_mins`: 4 f64s (NaN = no minimum for that category).
/// Output: 8 f64s: `[cat0_or_nan, cat1_or_nan, cat2_or_nan, cat3_or_nan, hard_count, low_cat_mask, disposition_code, def_count]`
///   where `disposition_code`: 0=Pass, 1=Conditional, 2=Return (hard-stop), 3=Return (minScore).
pub fn reports_portfolio_score_sub_typed(
    find_status: &[u8],
    find_cat_mask: &[u8],
    find_is_hard: &[u8],
    cat_mins: &[f64],
    min_score: f64,
    score: f64,
) -> Vec<f64> {
    let mut cat_pts = [0.0_f64; 4];
    let mut cat_cnt = [0_u32; 4];
    let mut hard_count = 0_u32;
    let mut def_count = 0_u32;

    for (i, &st) in find_status.iter().enumerate() {
        let pt = match st {
            0 => 1.0,
            1 => 0.5,
            _ => 0.0,
        };
        if st != 0 {
            def_count += 1;
        }
        if find_is_hard.get(i).copied().unwrap_or(0) != 0 && st == 2 {
            hard_count += 1;
        }
        let mask = find_cat_mask.get(i).copied().unwrap_or(0);
        for c in 0..4 {
            if (mask & (1 << c)) != 0 {
                cat_pts[c] += pt;
                cat_cnt[c] += 1;
            }
        }
    }

    let mut out = vec![0.0_f64; 8];
    let mut low_mask = 0_u32;
    for c in 0..4 {
        if cat_cnt[c] > 0 {
            let v = (cat_pts[c] / (cat_cnt[c] as f64) * 100.0).round();
            out[c] = v;
            let min_v = cat_mins.get(c).copied().unwrap_or(f64::NAN);
            if min_v.is_finite() && v < min_v {
                low_mask |= 1 << c;
            }
        } else {
            out[c] = f64::NAN;
        }
    }

    let disp = if hard_count > 0 {
        2.0
    } else if score < min_score {
        3.0
    } else if low_mask != 0 {
        1.0
    } else {
        0.0
    };

    out[4] = hard_count as f64;
    out[5] = low_mask as f64;
    out[6] = disp;
    out[7] = def_count as f64;
    out
}

/// Count open risks and top risks (`prob_band * imp_band >= threshold`).
/// Output: `[top_count, open_count]`.
pub fn reports_portfolio_top_risks_typed(
    is_closed: &[u8],
    scores: &[f64],
    threshold: f64,
) -> Vec<u32> {
    let mut open = 0_u32;
    let mut top = 0_u32;
    for i in 0..is_closed.len().min(scores.len()) {
        if is_closed[i] == 0 {
            open += 1;
            if scores[i] >= threshold {
                top += 1;
            }
        }
    }
    vec![top, open]
}
