//! Wave 15: Parity Network graph & WBS membership kernels (`analysis/parity/network.js`).
//!
//! Zero-JSON typed-slice kernels for:
//! - `parity_network_open_ends_and_wbs_typed`: O(N + E) open-end counting and WBS summary
//!   subtree membership resolution (`networkFromXer` / `networkFromProject` / `networkFromSpider`)

/// Compute open-end count and WBS summary subtree membership pairs in one typed pass.
///
/// - `task_type`: `0 = task`, `1 = start`, `2 = finish`, `3 = loe`, `4 = wbs`
/// - `task_status`: `0 = NotStart`, `1 = Active`, `2 = Complete`
/// - `task_wbs_idx`: dense WBS node index (`-1` if none)
/// - `wbs_parent_idx`: parent WBS index per dense WBS node (`-1` if root)
///
/// Output layout:
/// - `[0]` = `open_ends`
/// - `[1]` = `n_wbs_tasks`
/// - followed by `n_wbs_tasks` blocks of `[wbs_task_idx, member_count, m0, m1, ...]`
#[allow(clippy::too_many_arguments)]
pub fn parity_network_open_ends_and_wbs_typed(
    task_type: &[u8],
    task_status: &[u8],
    task_wbs_idx: &[i32],
    wbs_parent_idx: &[i32],
    link_from: &[u32],
    link_to: &[u32],
) -> Vec<u32> {
    let n = task_type
        .len()
        .min(task_status.len())
        .min(task_wbs_idx.len());
    let m = link_from.len().min(link_to.len());
    let mut has_succ = vec![0u8; n];
    let mut has_pred = vec![0u8; n];
    for i in 0..m {
        let u = link_from[i] as usize;
        let v = link_to[i] as usize;
        if u < n {
            has_succ[u] = 1;
        }
        if v < n {
            has_pred[v] = 1;
        }
    }

    let mut open_ends = 0u32;
    let mut wbs_tasks: Vec<(usize, i32)> = Vec::new();
    for i in 0..n {
        let tt = task_type[i];
        if tt == 4 {
            wbs_tasks.push((i, task_wbs_idx[i]));
        }
        if tt != 3 && tt != 4 && task_status[i] != 2 && (has_succ[i] == 0 || has_pred[i] == 0) {
            open_ends += 1;
        }
    }

    // Group non-wbs/non-loe tasks by their WBS node and ancestor chain (max depth 64, matching JS)
    let n_wbs = wbs_parent_idx.len();
    let mut members_by_wbs: Vec<Vec<u32>> = vec![Vec::new(); n_wbs];
    if !wbs_tasks.is_empty() && n_wbs > 0 {
        for j in 0..n {
            if task_type[j] == 3 || task_type[j] == 4 {
                continue;
            }
            let mut w = task_wbs_idx[j];
            for _ in 0..64 {
                if w < 0 || (w as usize) >= n_wbs {
                    break;
                }
                let wi = w as usize;
                members_by_wbs[wi].push(j as u32);
                let next_w = wbs_parent_idx[wi];
                if next_w == w {
                    break;
                }
                w = next_w;
            }
        }
    }

    let mut out = Vec::with_capacity(2 + wbs_tasks.len() * 4);
    out.push(open_ends);
    out.push(wbs_tasks.len() as u32);
    for (ti, wi) in wbs_tasks {
        out.push(ti as u32);
        if wi >= 0 && (wi as usize) < n_wbs {
            let ms = &members_by_wbs[wi as usize];
            out.push(ms.len() as u32);
            out.extend_from_slice(ms);
        } else {
            out.push(0);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn open_ends_and_wbs_members() {
        // WBS 0 (root), WBS 1 (child of 0)
        // tasks: 0=wbs(0), 1=task(1), 2=task(1), 3=loe(1)
        let out = parity_network_open_ends_and_wbs_typed(
            &[4, 0, 0, 3],
            &[0, 0, 0, 0],
            &[0, 1, 1, 1],
            &[-1, 0],
            &[1],
            &[2],
        );
        // Task 1 has no pred, task 2 has no succ -> 2 open ends
        assert_eq!(out[0], 2);
        assert_eq!(out[1], 1);
        assert_eq!(out[2], 0); // wbs task idx 0
        assert_eq!(out[3], 2); // 2 members: tasks 1 and 2
        assert_eq!(&out[4..6], &[1, 2]);
    }
}
