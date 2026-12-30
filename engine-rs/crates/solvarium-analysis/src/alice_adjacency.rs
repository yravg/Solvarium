//! ALICE Spatial Adjacency reachability validator and spanning-forest generator
//! (Wave 11: `analysis/alice/adjacency.ts`).

#[inline]
fn mulberry32_next(state: &mut u32) -> f64 {
    *state = state.wrapping_add(0x6D2B_79F5);
    let a = *state;
    let mut t = (a ^ (a >> 15)).wrapping_mul(1 | a);
    t = t.wrapping_add((t ^ (t >> 7)).wrapping_mul(61 | t)) ^ t;
    ((t ^ (t >> 14)) as f64) / 4_294_967_296.0
}

/// Checks undirected reachability from `start_nodes` over edges `(edge_u, edge_v)`.
/// Returns sorted list of unreachable node indices in `0..n_nodes`.
pub fn alice_check_group_typed(
    n_nodes: u32,
    start_nodes: &[u32],
    edge_u: &[u32],
    edge_v: &[u32],
) -> Vec<u32> {
    let n = n_nodes as usize;
    let mut adj: Vec<Vec<usize>> = vec![Vec::new(); n];
    for i in 0..edge_u.len().min(edge_v.len()) {
        let u = edge_u[i] as usize;
        let v = edge_v[i] as usize;
        if u < n && v < n {
            adj[u].push(v);
            adj[v].push(u);
        }
    }
    let mut seen = vec![false; n];
    let mut stack: Vec<usize> = Vec::with_capacity(n);
    for &s in start_nodes {
        let idx = s as usize;
        if idx < n && !seen[idx] {
            seen[idx] = true;
            stack.push(idx);
        }
    }
    while let Some(u) = stack.pop() {
        for &v in &adj[u] {
            if !seen[v] {
                seen[v] = true;
                stack.push(v);
            }
        }
    }
    let mut cut = Vec::new();
    for (i, &ok) in seen.iter().enumerate() {
        if !ok {
            cut.push(i as u32);
        }
    }
    cut
}

/// Builds either the balanced BFS spanning forest (`use_random == 0`) or a seeded random spanning
/// forest (`use_random != 0`) using exact `mulberry32` PRNG state transitions.
/// Returns `n_nodes + 1` i32s: `parent[0..n_nodes]` (`-1` for roots/unreached), followed by `next_seed as i32`.
pub fn alice_spanning_forest_typed(
    n_nodes: u32,
    start_nodes: &[u32],
    edge_u: &[u32],
    edge_v: &[u32],
    use_random: u8,
    seed: u32,
) -> Vec<i32> {
    let n = n_nodes as usize;
    let mut adj: Vec<Vec<usize>> = vec![Vec::new(); n];
    for i in 0..edge_u.len().min(edge_v.len()) {
        let u = edge_u[i] as usize;
        let v = edge_v[i] as usize;
        if u < n && v < n {
            adj[u].push(v);
            adj[v].push(u);
        }
    }

    let mut parent = vec![-1i32; n + 1];
    let mut done = vec![false; n];
    let mut done_order: Vec<usize> = Vec::with_capacity(n);
    let mut front: Vec<usize> = Vec::new();
    for &s in start_nodes {
        let idx = s as usize;
        if idx < n {
            front.push(idx);
            if !done[idx] {
                done[idx] = true;
                done_order.push(idx);
            }
        }
    }

    let mut prng = seed;
    if use_random == 0 {
        while !front.is_empty() {
            let mut next = Vec::new();
            for u in front {
                for &v in &adj[u] {
                    if !done[v] {
                        done[v] = true;
                        parent[v] = u as i32;
                        next.push(v);
                    }
                }
            }
            front = next;
        }
    } else {
        let mut es: Vec<(usize, usize)> = Vec::new();
        loop {
            es.clear();
            for &u in &done_order {
                for &v in &adj[u] {
                    if !done[v] {
                        es.push((u, v));
                    }
                }
            }
            if es.is_empty() {
                break;
            }
            let r = mulberry32_next(&mut prng);
            let pick = (r * es.len() as f64).floor() as usize;
            let (u, v) = es[pick.min(es.len() - 1)];
            done[v] = true;
            done_order.push(v);
            parent[v] = u as i32;
        }
    }
    parent[n] = prng as i32;
    parent
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_adjacency_check_and_forest() {
        let cut = alice_check_group_typed(4, &[0], &[0, 1], &[1, 2]);
        assert_eq!(cut, vec![3]);
        let bfs = alice_spanning_forest_typed(3, &[0], &[0, 1], &[1, 2], 0, 1);
        assert_eq!(&bfs[..3], &[-1, 0, 1]);
        let rnd = alice_spanning_forest_typed(3, &[0], &[0, 1, 0], &[1, 2, 2], 1, 1);
        assert_eq!(rnd[0], -1);
        assert!(rnd[1] >= 0 && rnd[2] >= 0);
    }
}
