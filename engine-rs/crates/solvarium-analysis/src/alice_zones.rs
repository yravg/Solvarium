//! ALICE placeholder zoning grid & support topology (Wave 16: `analysis/alice/zones.ts`).
//!
//! Zero-JSON typed-array kernel generating element `(level, sec, rec, support_idx)` topology and divided quantities.

/// Generate placeholder element topology and per-section divided quantities.
///
/// - `levels`, `n_sections`, `n_recipes`: positive grid counts
/// - `level_totals`: per-level total quantities (`n_props`)
///
/// Returns `(levels * n_sections * n_recipes) * 4 + n_props` `f64`s:
/// - First `n_props` values: `level_totals[q] / n_sections`
/// - Then per element `idx` in `(k=1..=levels, s=0..n_sections, r=0..n_recipes)`:
///   `[level, sec_idx, rec_idx, support_elem_idx (-1 if none)]`.
pub fn alice_zones_grid_typed(
    levels: u32,
    n_sections: u32,
    n_recipes: u32,
    level_totals: &[f64],
) -> Vec<f64> {
    let lv = levels as usize;
    let ns = n_sections as usize;
    let nr = n_recipes as usize;
    let np = level_totals.len();
    if lv == 0 || ns == 0 || nr == 0 {
        return Vec::new();
    }
    let total_elems = lv * ns * nr;
    let mut out = Vec::with_capacity(np + total_elems * 4);
    let div = ns as f64;
    for &t in level_totals {
        out.push(if t.is_finite() { t / div } else { 0.0 });
    }
    for k in 0..lv {
        for s in 0..ns {
            for r in 0..nr {
                let sup: i32 = if r > 0 {
                    (k * ns * nr + s * nr + (r - 1)) as i32
                } else if k > 0 {
                    ((k - 1) * ns * nr + s * nr + (nr - 1)) as i32
                } else {
                    -1
                };
                out.extend_from_slice(&[(k + 1) as f64, s as f64, r as f64, sup as f64]);
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generates_placeholder_grid_and_supports() {
        let out = alice_zones_grid_typed(2, 2, 2, &[100.0]);
        assert_eq!(out[0], 50.0); // 100 / 2 sections
        // elem 0 (L1, S0, R0): sup = -1
        assert_eq!(&out[1..5], &[1.0, 0.0, 0.0, -1.0]);
        // elem 1 (L1, S0, R1): sup = 0
        assert_eq!(&out[5..9], &[1.0, 0.0, 1.0, 0.0]);
        // elem 4 (L2, S0, R0): sup = 1 (L1, S0, R1)
        assert_eq!(&out[17..21], &[2.0, 0.0, 0.0, 1.0]);
    }
}
