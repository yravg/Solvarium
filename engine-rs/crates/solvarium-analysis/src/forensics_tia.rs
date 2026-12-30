//! Wave 15: Forensics Time Impact Analysis (TIA) kernels (`analysis/forensics/tia.js`).
//!
//! Zero-JSON typed-slice kernels for:
//! - `forensics_tia_float_paths_typed`: TIA-004 affected float-consumption path tracing & ranking (`floatPaths`)
//! - `forensics_tia_overlay_sort_typed`: impacted Gantt overlay filtering, sorting & bounds (`overlayRows`)

/// Compute `floatPaths(base, impacted)` in one typed pass.
///
/// - `tf_base`, `tf_imp`: length `n_acts` (`NaN` if missing)
/// - `pred_off`: length `n_acts + 1` offsets into `pred_idx`
///
/// Output layout:
/// - `[0]` = `n_paths`
/// - followed by `n_paths` blocks: `[before, after, used, len, id_0, id_1, ..., id_{len-1}]`
///   sorted tightest first (`after` asc, then `used` desc).
pub fn forensics_tia_float_paths_typed(
    tf_base: &[f64],
    tf_imp: &[f64],
    pred_off: &[u32],
    pred_idx: &[u32],
) -> Vec<f64> {
    let n = tf_base
        .len()
        .min(tf_imp.len())
        .min(pred_off.len().saturating_sub(1));
    let mut affected = vec![false; n];
    for i in 0..n {
        if tf_base[i].is_finite() && tf_imp[i].is_finite() && tf_imp[i] < tf_base[i] {
            affected[i] = true;
        }
    }

    let mut fed = vec![false; n];
    for i in 0..n {
        if !affected[i] {
            continue;
        }
        let st = pred_off[i] as usize;
        let en = (pred_off[i + 1] as usize).min(pred_idx.len());
        for &p_raw in &pred_idx[st..en] {
            let p = p_raw as usize;
            if p < n && affected[p] {
                fed[p] = true;
            }
        }
    }

    struct PathRow {
        ids: Vec<usize>,
        before: f64,
        after: f64,
        used: f64,
    }

    let mut paths: Vec<PathRow> = Vec::new();
    let mut in_path = vec![false; n];

    for end in 0..n {
        if !affected[end] || fed[end] {
            continue;
        }
        let mut rev_ids = vec![end];
        in_path[end] = true;
        let mut cur = end;
        loop {
            let st = pred_off[cur] as usize;
            let en = (pred_off[cur + 1] as usize).min(pred_idx.len());
            let mut best_p: Option<usize> = None;
            let mut best_after = f64::INFINITY;
            for &p_raw in &pred_idx[st..en] {
                let p = p_raw as usize;
                if p < n && affected[p] && !in_path[p] {
                    let aft = tf_imp[p];
                    if best_p.is_none() || aft < best_after {
                        best_p = Some(p);
                        best_after = aft;
                    }
                }
            }
            if let Some(p) = best_p {
                in_path[p] = true;
                rev_ids.push(p);
                cur = p;
            } else {
                break;
            }
        }
        for &id in &rev_ids {
            in_path[id] = false;
        }
        rev_ids.reverse();
        paths.push(PathRow {
            ids: rev_ids,
            before: tf_base[end],
            after: tf_imp[end],
            used: tf_base[end] - tf_imp[end],
        });
    }

    paths.sort_by(|x, y| {
        x.after
            .total_cmp(&y.after)
            .then_with(|| y.used.total_cmp(&x.used))
    });

    let mut out = Vec::with_capacity(1 + paths.len() * 8);
    out.push(paths.len() as f64);
    for p in paths {
        out.push(p.before);
        out.push(p.after);
        out.push(p.used);
        out.push(p.ids.len() as f64);
        for id in p.ids {
            out.push(id as f64);
        }
    }
    out
}

/// Filter, sort, and compute `[t0, t1]` bounds for `overlayRows(p, max)`.
///
/// Output layout: `[total_matched, kept, t0, t1, idx_0, idx_1, ..., idx_{kept-1}]`.
#[allow(clippy::too_many_arguments)]
pub fn forensics_tia_overlay_sort_typed(
    skip: &[u8],
    is_fragnet: &[u8],
    imp_s: &[f64],
    imp_f: &[f64],
    base_s: &[f64],
    base_f: &[f64],
    id_rank: &[u32],
    max_rows: u32,
) -> Vec<f64> {
    let n = skip
        .len()
        .min(is_fragnet.len())
        .min(imp_s.len())
        .min(imp_f.len())
        .min(base_s.len())
        .min(base_f.len())
        .min(id_rank.len());

    let mut matched: Vec<usize> = Vec::new();
    for i in 0..n {
        if skip[i] != 0 || !imp_s[i].is_finite() {
            continue;
        }
        let frag = is_fragnet[i] != 0;
        if !frag && (!base_f[i].is_finite() || base_f[i] == imp_f[i]) {
            continue;
        }
        matched.push(i);
    }

    matched.sort_by(|&a, &b| {
        imp_s[a]
            .total_cmp(&imp_s[b])
            .then_with(|| id_rank[a].cmp(&id_rank[b]))
    });

    let total = matched.len();
    let kept = total.min(max_rows as usize);
    let mut t0 = f64::INFINITY;
    let mut t1 = f64::NEG_INFINITY;
    for &i in &matched[..kept] {
        t0 = t0.min(imp_s[i]).min(imp_f[i]);
        t1 = t1.max(imp_s[i]).max(imp_f[i]);
        if is_fragnet[i] == 0 {
            if base_s[i].is_finite() {
                t0 = t0.min(base_s[i]);
                t1 = t1.max(base_s[i]);
            }
            if base_f[i].is_finite() {
                t0 = t0.min(base_f[i]);
                t1 = t1.max(base_f[i]);
            }
        }
    }
    if kept == 0 {
        t0 = 0.0;
        t1 = 1.0;
    }

    let mut out = Vec::with_capacity(4 + kept);
    out.push(total as f64);
    out.push(kept as f64);
    out.push(t0);
    out.push(t1);
    for &i in &matched[..kept] {
        out.push(i as f64);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn float_paths_and_overlay_work() {
        // 0 -> 1 -> 2, all affected
        let out = forensics_tia_float_paths_typed(
            &[10.0, 10.0, 10.0],
            &[5.0, 4.0, 3.0],
            &[0, 0, 1, 2],
            &[0, 1],
        );
        assert_eq!(out, vec![1.0, 10.0, 3.0, 7.0, 3.0, 0.0, 1.0, 2.0]);

        let ov = forensics_tia_overlay_sort_typed(
            &[0, 0, 0],
            &[0, 1, 0],
            &[10.0, 5.0, 0.0],
            &[20.0, 8.0, 5.0],
            &[8.0, f64::NAN, 0.0],
            &[18.0, f64::NAN, 5.0],
            &[0, 1, 2],
            14,
        );
        assert_eq!(ov, vec![2.0, 2.0, 5.0, 20.0, 1.0, 0.0]);
    }
}
