//! Wave 15: Intelligent Scheduling generator kernels (`analysis/gen/generate.ts`).
//!
//! Zero-JSON typed-slice kernels for:
//! - `gen_generate_tarjan_scc_typed`: iterative Tarjan SCC cycle detection matching `generate()`
//! - `gen_generate_hours_batch_typed`: batch leaf quantity, cost & hours rollup

/// Iterative Tarjan strongly-connected-components cycle detector matching `generate.ts`.
///
/// Output layout:
/// - `[0]` = `n_cycles`
/// - followed by `n_cycles` blocks of `[len, node_0, node_1, ..., node_{len-1}]`
///   where each cycle's nodes are in the exact reversed-pop order of `generate.ts`.
pub fn gen_generate_tarjan_scc_typed(
    n_nodes: u32,
    link_from: &[u32],
    link_to: &[u32],
) -> Vec<u32> {
    let n = n_nodes as usize;
    let m = link_from.len().min(link_to.len());
    let mut adj: Vec<Vec<usize>> = vec![Vec::new(); n];
    for i in 0..m {
        let u = link_from[i] as usize;
        let v = link_to[i] as usize;
        if u < n && v < n {
            adj[u].push(v);
        }
    }

    let mut index = vec![u32::MAX; n];
    let mut low = vec![0u32; n];
    let mut on_stack = vec![false; n];
    let mut stack: Vec<usize> = Vec::new();
    let mut work: Vec<(usize, usize)> = Vec::new();
    let mut cur_idx = 0u32;
    let mut cycles: Vec<Vec<u32>> = Vec::new();

    for start in 0..n {
        if index[start] != u32::MAX {
            continue;
        }
        index[start] = cur_idx;
        low[start] = cur_idx;
        cur_idx += 1;
        stack.push(start);
        on_stack[start] = true;
        work.push((start, 0));

        while let Some((u, k)) = work.last_mut() {
            let u_val = *u;
            if *k < adj[u_val].len() {
                let w = adj[u_val][*k];
                *k += 1;
                if index[w] == u32::MAX {
                    index[w] = cur_idx;
                    low[w] = cur_idx;
                    cur_idx += 1;
                    stack.push(w);
                    on_stack[w] = true;
                    work.push((w, 0));
                } else if on_stack[w] {
                    low[u_val] = low[u_val].min(index[w]);
                }
                continue;
            }
            work.pop();
            if let Some(&(p, _)) = work.last() {
                low[p] = low[p].min(low[u_val]);
            }
            if low[u_val] == index[u_val] {
                let mut comp: Vec<u32> = Vec::new();
                while let Some(w) = stack.pop() {
                    on_stack[w] = false;
                    comp.push(w as u32);
                    if w == u_val {
                        break;
                    }
                }
                let has_self = adj[u_val].contains(&u_val);
                if comp.len() > 1 || has_self {
                    comp.reverse();
                    cycles.push(comp);
                }
            }
        }
    }

    let mut out = Vec::with_capacity(1 + cycles.len() * 4);
    out.push(cycles.len() as u32);
    for c in cycles {
        out.push(c.len() as u32);
        out.extend_from_slice(&c);
    }
    out
}

/// Batch compute leaf `qty`, `cost`, and `hours` from grouped scope-item slices.
///
/// Output layout: `3 * n_leaves` values `[qty_0, cost_0, hours_0, ...]`.
#[allow(clippy::too_many_arguments)]
pub fn gen_generate_hours_batch_typed(
    leaf_off: &[u32],
    scope_qty: &[f64],
    scope_unit_cost: &[f64],
    daily_output: &[f64],
    crew: &[f64],
    meth_hours: &[f64],
    hpd: f64,
    def_h: f64,
) -> Vec<f64> {
    let n = leaf_off
        .len()
        .saturating_sub(1)
        .min(daily_output.len())
        .min(crew.len())
        .min(meth_hours.len());
    let mut out = Vec::with_capacity(n * 3);
    for i in 0..n {
        let st = leaf_off[i] as usize;
        let en = (leaf_off[i + 1] as usize)
            .min(scope_qty.len())
            .min(scope_unit_cost.len());
        let mut qty = 0.0;
        let mut cost = 0.0;
        for k in st..en {
            let q = scope_qty[k];
            qty += q;
            cost += q * scope_unit_cost[k];
        }
        let d_out = daily_output[i];
        let c = if crew[i] > 0.0 { crew[i] } else { 1.0 };
        let hours = if d_out > 0.0 {
            (qty / d_out / c) * hpd
        } else if meth_hours[i].is_finite() {
            meth_hours[i]
        } else {
            def_h
        };
        out.push(qty);
        out.push(cost);
        out.push(hours);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tarjan_scc_and_hours_work() {
        // 0 -> 1 -> 2 -> 0 (cycle), 2 -> 3 (acyclic)
        let scc = gen_generate_tarjan_scc_typed(4, &[0, 1, 2, 2], &[1, 2, 0, 3]);
        assert_eq!(scc, vec![1, 3, 0, 1, 2]);

        let hrs = gen_generate_hours_batch_typed(
            &[0, 2, 2],
            &[10.0, 20.0],
            &[5.0, 10.0],
            &[15.0, 0.0],
            &[2.0, 1.0],
            &[f64::NAN, 24.0],
            8.0,
            40.0,
        );
        assert_eq!(hrs, vec![30.0, 250.0, 8.0, 0.0, 0.0, 24.0]);
    }
}
