//! Wave 15: Spider Resource-Constrained (RSC) hot kernels (`analysis/parity/spiderRsc.ts`).
//!
//! Zero-JSON typed-slice kernels for:
//! - `spider_rsc_segments_batch_typed`: binary-search working-segment slicing (`segmentsOf`)
//! - `spider_rsc_first_conflict_typed`: sweep-line occupancy conflict check (`firstConflict`)
//! - `spider_rsc_team_weights_batch_typed`: team share / productivity weights (`teamWeights`)

/// Compute `segmentsOf(c, q_starts[q], q_counts[q])` for a batch of queries against one calendar.
///
/// Output layout:
/// - `[0 .. m]` (`m + 1` elements): cumulative segment-pair offsets (`seg_off[q]`)
/// - followed by `total_segs * 2` elements: `[seg_start, seg_end, ...]`
pub fn spider_rsc_segments_batch_typed(
    cal_starts: &[f64],
    cal_ends: &[f64],
    unit: f64,
    q_starts: &[f64],
    q_counts: &[f64],
) -> Vec<f64> {
    let m = q_starts.len().min(q_counts.len());
    let n_cal = cal_starts.len().min(cal_ends.len());
    let mut offsets: Vec<f64> = Vec::with_capacity(m + 1);
    let mut segs: Vec<f64> = Vec::with_capacity(m * 4);
    offsets.push(0.0);

    for q in 0..m {
        let s = q_starts[q];
        let n = q_counts[q];
        if n > 0.0 && n_cal > 0 && unit > 0.0 {
            let mut lo = 0usize;
            let mut hi = n_cal;
            while lo < hi {
                let mid = (lo + hi) >> 1;
                if cal_starts[mid] <= s {
                    lo = mid + 1;
                } else {
                    hi = mid;
                }
            }
            let mut i = lo.saturating_sub(1);
            let mut t = s.max(cal_starts[i]);
            let mut rem = n;
            while rem > 0.0 && i < n_cal {
                if t >= cal_ends[i] {
                    i += 1;
                    if i < n_cal {
                        t = cal_starts[i];
                    }
                    continue;
                }
                let avail_units = ((cal_ends[i] - t) / unit).floor();
                let use_u = avail_units.min(rem);
                if use_u > 0.0 {
                    segs.push(t);
                    segs.push(t + use_u * unit);
                    rem -= use_u;
                }
                i += 1;
                if i < n_cal {
                    t = cal_starts[i];
                }
            }
        }
        offsets.push((segs.len() / 2) as f64);
    }

    let mut out = Vec::with_capacity(offsets.len() + segs.len());
    out.extend_from_slice(&offsets);
    out.extend_from_slice(&segs);
    out
}

/// Sweep-line resource conflict detector matching `firstConflict` in `spiderRsc.ts` (non-chunked fast path).
///
/// Returns `[found (0 or 1), next_t, blocker_idx (-1.0 if none), at_t]`.
#[allow(clippy::too_many_arguments)]
pub fn spider_rsc_first_conflict_typed(
    seg_s: &[f64],
    seg_e: &[f64],
    occ_s: &[f64],
    occ_e: &[f64],
    occ_u: &[f64],
    occ_seg_off: &[u32],
    occ_seg_s: &[f64],
    occ_seg_e: &[f64],
    av_s: &[f64],
    av_f: &[f64],
    av_cap: &[f64],
    req: f64,
    cap: f64,
    span_occ: u8,
) -> Vec<f64> {
    let n_segs = seg_s.len().min(seg_e.len());
    let n_occ = occ_s.len().min(occ_e.len()).min(occ_u.len());
    let n_av = av_s.len().min(av_f.len()).min(av_cap.len());
    let use_span = span_occ != 0;

    let mut ov: Vec<usize> = Vec::new();
    let mut pts: Vec<f64> = Vec::new();

    for si in 0..n_segs {
        let a = seg_s[si];
        let b = seg_e[si];
        ov.clear();
        for oi in 0..n_occ {
            if occ_s[oi] < b && occ_e[oi] > a {
                ov.push(oi);
            }
        }
        if ov.is_empty() && n_av == 0 {
            continue;
        }
        pts.clear();
        pts.push(a);
        pts.push(b);
        for &oi in &ov {
            if use_span {
                pts.push(a.max(occ_s[oi]));
                pts.push(b.min(occ_e[oi]));
            } else if oi + 1 < occ_seg_off.len() {
                let st = occ_seg_off[oi] as usize;
                let en = (occ_seg_off[oi + 1] as usize)
                    .min(occ_seg_s.len())
                    .min(occ_seg_e.len());
                for k in st..en {
                    let x = occ_seg_s[k];
                    let y = occ_seg_e[k];
                    if x < b && y > a {
                        pts.push(a.max(x));
                        pts.push(b.min(y));
                    }
                }
            }
        }
        for ai in 0..n_av {
            if av_s[ai] > a && av_s[ai] < b {
                pts.push(av_s[ai]);
            }
            if av_f[ai] > a && av_f[ai] < b {
                pts.push(av_f[ai]);
            }
        }
        pts.sort_by(|x, y| x.total_cmp(y));
        pts.dedup();

        for k in 0..pts.len().saturating_sub(1) {
            let l = pts[k];
            let r = pts[k + 1];
            if l >= r {
                continue;
            }
            let mut cur_cap = cap;
            let mut av_end = f64::NAN;
            for ai in 0..n_av {
                if av_s[ai] <= l && l < av_f[ai] {
                    cur_cap = av_cap[ai];
                    av_end = av_f[ai];
                }
            }
            if !av_end.is_nan() && req > cur_cap + 1e-9 {
                return vec![1.0, av_end, -1.0, l];
            }
            let mut sum_u = 0.0;
            let mut min_f = f64::INFINITY;
            let mut blocker = -1.0;
            let mut any_act = false;
            for &oi in &ov {
                let active = if use_span {
                    occ_s[oi] < r && occ_e[oi] > l
                } else if oi + 1 < occ_seg_off.len() {
                    let st = occ_seg_off[oi] as usize;
                    let en = (occ_seg_off[oi + 1] as usize)
                        .min(occ_seg_s.len())
                        .min(occ_seg_e.len());
                    let mut hit = false;
                    for m in st..en {
                        if occ_seg_s[m] < r && occ_seg_e[m] > l {
                            hit = true;
                            break;
                        }
                    }
                    hit
                } else {
                    false
                };
                if active {
                    any_act = true;
                    sum_u += occ_u[oi];
                    if occ_e[oi] < min_f {
                        min_f = occ_e[oi];
                        blocker = oi as f64;
                    }
                }
            }
            if any_act && sum_u + req > cur_cap + 1e-9 {
                return vec![1.0, min_f, blocker, l];
            }
        }
    }
    vec![0.0, 0.0, -1.0, 0.0]
}

/// Compute `teamWeights(ordered, dd)` for one or more team groups.
///
/// `share` uses `NaN` (or `< 0.0`) to indicate unset manual share.
pub fn spider_rsc_team_weights_batch_typed(
    share: &[f64],
    lag: &[f64],
    member_prod_sum: &[f64],
    dd: f64,
) -> Vec<f64> {
    let n = share.len().min(lag.len()).min(member_prod_sum.len());
    let mut all_non_neg = true;
    let mut any_pos = false;
    for &sh in &share[..n] {
        if sh.is_nan() || sh < 0.0 {
            all_non_neg = false;
        } else if sh > 0.0 {
            any_pos = true;
        }
    }
    let man = all_non_neg && any_pos;
    let mut out = Vec::with_capacity(n);
    for i in 0..n {
        let l = if lag[i] > 0.0 { lag[i] } else { 0.0 };
        let win = (dd - l).max(0.0);
        if win > 0.0 {
            out.push(if man { share[i] } else { member_prod_sum[i] });
        } else {
            out.push(0.0);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn segments_and_conflict_work() {
        let out = spider_rsc_segments_batch_typed(
            &[0.0, 100.0, 200.0],
            &[40.0, 140.0, 240.0],
            10.0,
            &[10.0],
            &[5.0],
        );
        assert_eq!(out, vec![0.0, 2.0, 10.0, 40.0, 100.0, 120.0]);

        let cf = spider_rsc_first_conflict_typed(
            &[10.0],
            &[40.0],
            &[0.0],
            &[30.0],
            &[2.0],
            &[0, 1],
            &[0.0],
            &[30.0],
            &[],
            &[],
            &[],
            1.0,
            2.0,
            1,
        );
        assert_eq!(cf, vec![1.0, 30.0, 0.0, 10.0]);

        let tw = spider_rsc_team_weights_batch_typed(
            &[f64::NAN, f64::NAN],
            &[0.0, 5.0],
            &[3.0, 2.0],
            4.0,
        );
        assert_eq!(tw, vec![3.0, 0.0]);
    }
}
