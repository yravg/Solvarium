//! Multi-Objective Pareto Frontier Solver (`app/src/analysis/optimize/solutionSet.ts`).
//!
//! `O(N log N)` exact 2D skyline sweep replacing the `O(N^2)` JS dominance loop while
//! preserving identical tie-breaking and final sort order:
//! `(a.x - b.x) || (dy * (b.y - a.y)) || (a.n - b.n)`.

use std::cmp::Ordering;

/// Compute the Pareto-optimal subset of 2D points `(xs[i], ys[i])` with optimization directions
/// `dx, dy` (`+1.0` = maximize, `-1.0` = minimize) and tie-breaker `ns[i]`.
/// Returns surviving indices in the exact sorted order expected by `paretoOptimal()`.
pub fn pareto_optimal_typed(xs: &[f64], ys: &[f64], ns: &[f64], dx: f64, dy: f64) -> Vec<u32> {
    let n = xs.len().min(ys.len()).min(ns.len());
    if n == 0 {
        return Vec::new();
    }

    // Sort indices by best `dx * x` descending, then best `dy * y` descending.
    let mut order: Vec<usize> = (0..n).collect();
    order.sort_unstable_by(|&a, &b| {
        let xa = dx * xs[a];
        let xb = dx * xs[b];
        match xb.total_cmp(&xa) {
            Ordering::Equal => {
                let ya = dy * ys[a];
                let yb = dy * ys[b];
                yb.total_cmp(&ya)
            }
            ord => ord,
        }
    });

    let mut front: Vec<usize> = Vec::new();
    let mut best_y_before = f64::NEG_INFINITY;
    let mut idx = 0;

    while idx < n {
        let group_x = dx * xs[order[idx]];
        let group_max_y = dy * ys[order[idx]];
        let mut end = idx + 1;
        while end < n && (dx * xs[order[end]]) == group_x {
            end += 1;
        }

        // Within an equal-x group, a point is non-dominated iff:
        //   1) `dy * y > best_y_before` (not dominated by any strictly better-x point), AND
        //   2) `dy * y == group_max_y` (not dominated by a better-y point in the same x group).
        if group_max_y > best_y_before {
            for &p in &order[idx..end] {
                if dy * ys[p] == group_max_y {
                    front.push(p);
                } else {
                    break;
                }
            }
        }
        if group_max_y > best_y_before {
            best_y_before = group_max_y;
        }
        idx = end;
    }

    // Final output order matching JS:
    // `(a.x - b.x) || (dy * (b.y - a.y)) || ((a.r.n || 0) - (b.r.n || 0))`
    front.sort_by(|&a, &b| {
        let c1 = xs[a].total_cmp(&xs[b]);
        if c1 != Ordering::Equal {
            return c1;
        }
        let c2 = (dy * (ys[b] - ys[a])).total_cmp(&0.0);
        if c2 != Ordering::Equal {
            return c2;
        }
        ns[a].total_cmp(&ns[b])
    });

    front.into_iter().map(|i| i as u32).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pareto_min_min_and_ties() {
        let xs = [10.0, 10.0, 12.0, 8.0, 8.0, 15.0];
        let ys = [100.0, 100.0, 90.0, 120.0, 130.0, 80.0];
        let ns = [2.0, 1.0, 3.0, 4.0, 5.0, 6.0];
        // Minimize both x and y (dx = -1, dy = -1)
        let front = pareto_optimal_typed(&xs, &ys, &ns, -1.0, -1.0);
        // Non-dominated: (8,120)[3], (10,100)[1,0], (12,90)[2], (15,80)[5]
        assert_eq!(front, vec![3, 1, 0, 2, 5]);
    }
}
