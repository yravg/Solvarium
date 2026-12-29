//! XLG Book Sync & Revision Compare kernels (`app/src/analysis/xlg/xlgBook.ts`).
//! Zero-JSON typed-array entry points for `ripplePreview` and `revisionCompare`.

/// Compute moved bars and per-vessel finish deltas for `ripplePreview`.
/// `after_idx[i]` is the matching index in `after_*` for `before[i]`, or `-1` if missing.
/// Returns `[n_moved, moved_before_idx_0.., vessel_moved_0.., vessel_was_0.., vessel_finish_0..]`.
#[allow(clippy::too_many_arguments)]
pub fn xlg_book_ripple_typed(
    before_v: &[u32],
    before_s: &[i32],
    before_e: &[i32],
    after_idx: &[i32],
    after_v: &[u32],
    after_s: &[i32],
    after_e: &[i32],
    n_vessels: u32,
) -> Vec<i32> {
    let nb = before_v
        .len()
        .min(before_s.len())
        .min(before_e.len())
        .min(after_idx.len());
    let na = after_v.len().min(after_s.len()).min(after_e.len());
    let nv = n_vessels as usize;

    let mut moved_indices: Vec<i32> = Vec::new();
    let mut v_moved = vec![0i32; nv];
    let mut v_was = vec![i32::MIN; nv];
    let mut v_fin = vec![i32::MIN; nv];

    for i in 0..nb {
        let vid = before_v[i] as usize;
        if vid < nv && before_e[i] > v_was[vid] {
            v_was[vid] = before_e[i];
        }
        let ai = after_idx[i];
        if ai < 0 || (ai as usize) >= na {
            continue;
        }
        let a = ai as usize;
        if after_s[a] == before_s[i] && after_e[a] == before_e[i] {
            continue;
        }
        moved_indices.push(i as i32);
        if vid < nv {
            v_moved[vid] += 1;
        }
    }

    for i in 0..na {
        let vid = after_v[i] as usize;
        if vid < nv && after_e[i] > v_fin[vid] {
            v_fin[vid] = after_e[i];
        }
    }

    let mut out = Vec::with_capacity(1 + moved_indices.len() + nv * 3);
    out.push(moved_indices.len() as i32);
    out.extend_from_slice(&moved_indices);
    out.extend_from_slice(&v_moved);
    out.extend_from_slice(&v_was);
    out.extend_from_slice(&v_fin);
    out
}

/// Group & sort bars by `(start, end)` per `(vessel, label)` key and compute moved, duration, added, removed lists.
/// `cmp_key_order` gives the first-seen key order of `compare` (after sorting compare by `(start, end)`).
/// Returns packed sections:
/// `[n_moved, (cmp_idx, delta)*, n_dur, (cmp_idx, days, was, delta)*, n_added, cmp_idx*, n_removed, base_idx*]`.
pub fn xlg_book_revision_compare_typed(
    base_keys: &[u32],
    base_s: &[i32],
    base_e: &[i32],
    cmp_keys: &[u32],
    cmp_s: &[i32],
    cmp_e: &[i32],
    n_keys: u32,
) -> Vec<i32> {
    let nb = base_keys.len().min(base_s.len()).min(base_e.len());
    let nc = cmp_keys.len().min(cmp_s.len()).min(cmp_e.len());
    let nk = n_keys as usize;

    let mut b_idx: Vec<usize> = (0..nb).collect();
    b_idx.sort_by(|&a, &b| {
        base_s[a]
            .cmp(&base_s[b])
            .then_with(|| base_e[a].cmp(&base_e[b]))
    });

    let mut c_idx: Vec<usize> = (0..nc).collect();
    c_idx.sort_by(|&a, &b| {
        cmp_s[a]
            .cmp(&cmp_s[b])
            .then_with(|| cmp_e[a].cmp(&cmp_e[b]))
    });

    let mut gb: Vec<Vec<usize>> = vec![Vec::new(); nk];
    let mut b_order: Vec<usize> = Vec::new();
    let mut b_seen = vec![false; nk];
    for &i in &b_idx {
        let k = base_keys[i] as usize;
        if k < nk {
            if !b_seen[k] {
                b_seen[k] = true;
                b_order.push(k);
            }
            gb[k].push(i);
        }
    }

    let mut gc: Vec<Vec<usize>> = vec![Vec::new(); nk];
    let mut c_order: Vec<usize> = Vec::new();
    let mut c_seen = vec![false; nk];
    for &i in &c_idx {
        let k = cmp_keys[i] as usize;
        if k < nk {
            if !c_seen[k] {
                c_seen[k] = true;
                c_order.push(k);
            }
            gc[k].push(i);
        }
    }

    let mut moved: Vec<i32> = Vec::new();
    let mut duration: Vec<i32> = Vec::new();
    let mut added: Vec<i32> = Vec::new();
    let mut removed: Vec<i32> = Vec::new();

    for &k in &c_order {
        let was = &gb[k];
        for (i, &ci) in gc[k].iter().enumerate() {
            if i >= was.len() {
                added.push(ci as i32);
                continue;
            }
            let bi = was[i];
            if cmp_s[ci] != base_s[bi] {
                moved.push(ci as i32);
                moved.push(cmp_s[ci] - base_s[bi]);
            }
            let cd = cmp_e[ci] - cmp_s[ci] + 1;
            let bd = base_e[bi] - base_s[bi] + 1;
            if cd != bd {
                duration.push(ci as i32);
                duration.push(cd);
                duration.push(bd);
                duration.push(cd - bd);
            }
        }
    }

    for &k in &b_order {
        let c_len = gc[k].len();
        if gb[k].len() > c_len {
            for &bi in &gb[k][c_len..] {
                removed.push(bi as i32);
            }
        }
    }

    let mut out =
        Vec::with_capacity(4 + moved.len() + duration.len() + added.len() + removed.len());
    out.push((moved.len() / 2) as i32);
    out.extend_from_slice(&moved);
    out.push((duration.len() / 4) as i32);
    out.extend_from_slice(&duration);
    out.push(added.len() as i32);
    out.extend_from_slice(&added);
    out.push(removed.len() as i32);
    out.extend_from_slice(&removed);
    out
}
