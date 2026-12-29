//! AON greedy first-fit lane packing and iterative DFS cycle detection
//! (`app/src/analysis/timecost/network.ts` — `aon` and `findLoop`).

/// Greedy first-fit interval lane packing matching `aon()` in `timecost/network.ts`.
///
/// Nodes are passed in their already-sorted order `(x0, x1, id)`.
/// Returns:
/// - `by_wbs == 0`: `[total_lanes, lane_of_0, ..., lane_of_{n-1}]`
/// - `by_wbs == 1`: `[total_lanes, lane_of_0, ..., lane_of_{n-1}, band0_lane0, band0_lanes, ...]`
pub fn aon_pack_lanes_typed(
    x0: &[i32],
    x1: &[i32],
    crit: &[u8],
    group: &[i32],
    num_groups: usize,
    min_span: i32,
    by_wbs: u8,
) -> Vec<i32> {
    let n = x0.len().min(x1.len()).min(crit.len());
    if n == 0 {
        return vec![0];
    }

    let mut lane_of = vec![0i32; n];
    let mut lanes: Vec<Vec<(i32, i32)>> = Vec::new();
    let mut total_lanes: usize = 0;

    let place = |idx: usize,
                 start_lane: usize,
                 lanes: &mut Vec<Vec<(i32, i32)>>,
                 total_lanes: &mut usize,
                 lane_of: &mut [i32]| {
        let s = x0[idx];
        let e = x1[idx].max(s.saturating_add(min_span));
        let mut l = start_lane;
        loop {
            if l >= lanes.len() {
                lanes.resize_with(l + 1, Vec::new);
            }
            let fits = lanes[l].iter().all(|&(ms, me)| s >= me || e <= ms);
            if fits {
                lanes[l].push((s, e));
                lane_of[idx] = l as i32;
                if l + 1 > *total_lanes {
                    *total_lanes = l + 1;
                }
                return;
            }
            l += 1;
        }
    };

    let mut bands: Vec<i32> = Vec::new();
    if by_wbs != 0 {
        let ng = num_groups.max(1);
        let mut buckets: Vec<Vec<usize>> = vec![Vec::new(); ng];
        for (i, &g) in group.iter().enumerate().take(n) {
            if g >= 0 && (g as usize) < ng {
                buckets[g as usize].push(i);
            }
        }
        bands.reserve(ng * 2);
        for bucket in &buckets {
            let lane0 = total_lanes;
            for &i in bucket {
                if crit[i] != 0 {
                    place(i, lane0, &mut lanes, &mut total_lanes, &mut lane_of);
                }
            }
            for &i in bucket {
                if crit[i] == 0 {
                    place(i, lane0, &mut lanes, &mut total_lanes, &mut lane_of);
                }
            }
            bands.push(lane0 as i32);
            bands.push((total_lanes - lane0) as i32);
        }
    } else {
        for (i, &c) in crit.iter().enumerate().take(n) {
            if c != 0 {
                place(i, 0, &mut lanes, &mut total_lanes, &mut lane_of);
            }
        }
        for (i, &c) in crit.iter().enumerate().take(n) {
            if c == 0 {
                place(i, 1, &mut lanes, &mut total_lanes, &mut lane_of);
            }
        }
    }

    let mut out = Vec::with_capacity(1 + n + bands.len());
    out.push(total_lanes as i32);
    out.extend_from_slice(&lane_of);
    out.extend_from_slice(&bands);
    out
}

/// Iterative DFS cycle detection matching `findLoop()` in `timecost/network.ts`.
///
/// Adjacency list is passed in CSR format (`adj_off` of length `n + 1`, `adj_dst` of length `m`).
/// Returns the node indices along the first detected cycle, or an empty vector if acyclic.
pub fn find_loop_typed(n: usize, adj_off: &[u32], adj_dst: &[u32]) -> Vec<i32> {
    if n == 0 || adj_off.len() < n + 1 {
        return Vec::new();
    }
    let mut state = vec![0u8; n];
    let mut path: Vec<usize> = Vec::new();
    let mut stack: Vec<(usize, usize)> = Vec::new();

    for root in 0..n {
        if state[root] != 0 {
            continue;
        }
        state[root] = 1;
        path.push(root);
        stack.push((root, adj_off[root] as usize));

        while let Some(top) = stack.last_mut() {
            let u = top.0;
            let end = (adj_off[u + 1] as usize).min(adj_dst.len());
            if top.1 >= end {
                state[u] = 2;
                path.pop();
                stack.pop();
                continue;
            }
            let next = adj_dst[top.1] as usize;
            top.1 += 1;
            if next >= n {
                continue;
            }
            if state[next] == 1 {
                if let Some(pos) = path.iter().position(|&v| v == next) {
                    return path[pos..].iter().map(|&v| v as i32).collect();
                }
            } else if state[next] == 0 {
                state[next] = 1;
                path.push(next);
                stack.push((next, adj_off[next] as usize));
            }
        }
    }
    Vec::new()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn aon_packs_crit_on_lane_zero_and_non_crit_from_lane_one() {
        let x0 = [0, 5, 2, 6];
        let x1 = [5, 10, 8, 12];
        let crit = [1, 1, 0, 0];
        let group = [0, 0, 0, 0];
        let out = aon_pack_lanes_typed(&x0, &x1, &crit, &group, 1, 0, 0);
        assert_eq!(out[0], 3);
        assert_eq!(&out[1..5], &[0, 0, 1, 2]);
    }

    #[test]
    fn find_loop_detects_exact_cycle_order() {
        // 0 -> 1 -> 2 -> 1
        let adj_off = [0, 1, 2, 3];
        let adj_dst = [1, 2, 1];
        assert_eq!(find_loop_typed(3, &adj_off, &adj_dst), vec![1, 2]);
    }

    #[test]
    fn find_loop_returns_empty_for_dag() {
        let adj_off = [0, 1, 2, 2];
        let adj_dst = [1, 2];
        assert!(find_loop_typed(3, &adj_off, &adj_dst).is_empty());
    }
}
