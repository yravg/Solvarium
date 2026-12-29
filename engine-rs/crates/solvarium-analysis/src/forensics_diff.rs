//! Wave 14 #7: `analysis/forensics/diff.ts` — O(N) activity matching/renumbering & numeric diff flags.

use std::collections::HashMap;

/// Match activities between revision A and B by integer ID key, then renumber unmatched
/// `onlyA` -> `onlyB` using `(name, wbs)` key (first unused match, preserving JS `onlyB.find` order).
/// Output: `n_a` i32s: for each activity `i` in A:
///   `>= 0`: matched index `j` in B (same-ID or renumbered; caller distinguishes via `a_id[i] == b_id[j]`)
///   `-1`: deleted (not in B and not renumbered).
pub fn forensics_diff_match_typed(
    a_id: &[u32],
    b_id: &[u32],
    a_nw: &[u32],
    b_nw: &[u32],
) -> Vec<i32> {
    let na = a_id.len();
    let nb = b_id.len();
    let mut b_by_id: HashMap<u32, usize> = HashMap::with_capacity(nb);
    for (j, &id) in b_id.iter().enumerate() {
        b_by_id.entry(id).or_insert(j);
    }

    let mut out = vec![-1_i32; na];
    let mut b_matched = vec![false; nb];
    let mut only_a: Vec<usize> = Vec::new();

    for i in 0..na {
        if let Some(&j) = b_by_id.get(&a_id[i]) {
            out[i] = j as i32;
            b_matched[j] = true;
        } else {
            only_a.push(i);
        }
    }

    if !only_a.is_empty() {
        // Bucket unmatched B indices by (name, wbs) key in ascending order for O(1) first-match lookup
        let mut buckets: HashMap<u32, Vec<usize>> = HashMap::new();
        for j in 0..nb {
            if !b_matched[j] {
                buckets.entry(b_nw[j]).or_default().push(j);
            }
        }
        let mut cursors: HashMap<u32, usize> = HashMap::with_capacity(buckets.len());
        for i in only_a {
            let nw = a_nw[i];
            if let Some(list) = buckets.get(&nw) {
                let cur = cursors.entry(nw).or_insert(0);
                if *cur < list.len() {
                    let j = list[*cur];
                    *cur += 1;
                    out[i] = j as i32;
                }
            }
        }
    }

    out
}

/// Batch compute numeric/criticality diff bitmask for matched activity pairs.
/// Bit 0: dur changed
/// Bit 1: remain changed (when active_a or active_b)
/// Bit 2: TF changed (when not both LOE)
/// Bit 3: critical changed (tf <= 0) (when not both LOE)
#[allow(clippy::too_many_arguments)]
pub fn forensics_diff_numeric_typed(
    dur_a: &[f64],
    dur_b: &[f64],
    rem_a: &[f64],
    rem_b: &[f64],
    tf_a: &[f64],
    tf_b: &[f64],
    active_a: &[u8],
    active_b: &[u8],
    is_loe_both: &[u8],
) -> Vec<u8> {
    let n = dur_a.len();
    let mut out = vec![0_u8; n];
    for i in 0..n {
        let mut mask = 0_u8;
        if dur_a[i] != dur_b[i] {
            mask |= 1;
        }
        if active_a[i] != 0 || active_b[i] != 0 {
            let ra = rem_a[i];
            let rb = rem_b[i];
            let same = (ra.is_nan() && rb.is_nan()) || (ra == rb);
            if !same {
                mask |= 2;
            }
        }
        if is_loe_both[i] == 0 {
            let ta = tf_a[i];
            let tb = tf_b[i];
            let same_tf = (ta.is_nan() && tb.is_nan()) || (ta == tb);
            if !same_tf {
                mask |= 4;
            }
            let ca = ta.is_finite() && ta <= 0.0;
            let cb = tb.is_finite() && tb <= 0.0;
            if ca != cb {
                mask |= 8;
            }
        }
        out[i] = mask;
    }
    out
}
