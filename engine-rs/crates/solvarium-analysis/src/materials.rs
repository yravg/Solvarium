//! ALICE reusable stock sweep and consumable cash-flow sweep (Wave 5).
//!
//! Zero-JSON typed-array entry points matching `app/src/analysis/alice/materials.ts`
//! (`stockCheck` reusable daily overlap violation scan and `walkCash` daily/weekly balance sweep).

/// Scan reusable material holds over `0..=makespan` and return the first violation per material.
///
/// Inputs:
/// - `mat_indices`, `froms`, `tos`, `units`: parallel arrays of length `H` describing holds.
///   A hold is active on day `t` iff `from <= t && t < to`.
/// - `qtys`: capacity limit per reusable material `m in 0..M`.
/// - `makespan`: inclusive upper day bound (`t = 0..=makespan`).
///
/// Output: flat `Vec<f64>` of quads `[mat_idx, day, use, qty, ...]` in ascending `mat_idx` order.
#[must_use]
pub fn stock_check_typed(
    mat_indices: &[u32],
    froms: &[i32],
    tos: &[i32],
    units: &[f64],
    qtys: &[f64],
    makespan: i32,
) -> Vec<f64> {
    let m_count = qtys.len();
    if m_count == 0 || makespan < 0 {
        return Vec::new();
    }
    let h_count = mat_indices
        .len()
        .min(froms.len())
        .min(tos.len())
        .min(units.len());
    let span = (makespan as usize) + 1;

    // Group hold indices per material in O(H)
    let mut counts = vec![0usize; m_count];
    for &mi in &mat_indices[..h_count] {
        let idx = mi as usize;
        if idx < m_count {
            counts[idx] += 1;
        }
    }
    let mut offsets = vec![0usize; m_count + 1];
    for m in 0..m_count {
        offsets[m + 1] = offsets[m] + counts[m];
    }
    let total_valid = offsets[m_count];
    let mut cursor = offsets[..m_count].to_vec();
    let mut hold_by_mat = vec![0usize; total_valid];
    for (h, &mi) in mat_indices[..h_count].iter().enumerate() {
        let idx = mi as usize;
        if idx < m_count {
            hold_by_mat[cursor[idx]] = h;
            cursor[idx] += 1;
        }
    }

    let mut diff = vec![0.0f64; span + 1];
    let mut out = Vec::new();

    for m in 0..m_count {
        let start = offsets[m];
        let end = offsets[m + 1];
        if start == end {
            continue;
        }
        let qty = qtys[m];
        let slice = &hold_by_mat[start..end];

        // Clear diff only over touched span
        diff.fill(0.0);
        for &h in slice {
            let f = froms[h];
            let to = tos[h];
            if f >= to {
                continue;
            }
            let a = f.max(0) as usize;
            let b = to.min(makespan + 1);
            if b <= 0 {
                continue;
            }
            let b_idx = b as usize;
            if a < b_idx && a < span {
                let u = units[h];
                diff[a] += u;
                diff[b_idx] -= u;
            }
        }

        let mut acc = 0.0f64;
        for (t, &delta) in diff.iter().enumerate().take(span) {
            acc += delta;
            if acc > qty - 1e-9 {
                // Verify exact IEEE-754 sum in hold order to guarantee 100% parity with JS reduce
                let td = t as i32;
                let mut exact = 0.0f64;
                for &h in slice {
                    if froms[h] <= td && td < tos[h] {
                        exact += units[h];
                    }
                }
                if exact > qty {
                    out.push(m as f64);
                    out.push(t as f64);
                    out.push(exact);
                    out.push(qty);
                    break;
                }
            }
        }
    }

    out
}

/// Daily balance sweep and weekly end/min summary for one consumable material.
///
/// Inputs:
/// - `days`: event day (`i32`)
/// - `kinds`: `0` = Provide (+amt), `1` = Require (-amt)
/// - `amts`: event amount (`f64`)
/// - `ranks`: lexicographic tie-break rank of activity ID (`u32`)
/// - `makespan`: schedule makespan (`i32`)
///
/// Output packed `Vec<f64>`:
/// `[culprit_orig_idx_or_neg1, short_len, weeks_len, ...short_days, ...weeks(week, end, min)]`
#[must_use]
pub fn walk_cash_typed(
    days: &[i32],
    kinds: &[u8],
    amts: &[f64],
    ranks: &[u32],
    makespan: i32,
) -> Vec<f64> {
    let n = days.len().min(kinds.len()).min(amts.len()).min(ranks.len());
    let mut order: Vec<usize> = (0..n).collect();
    order.sort_by(|&a, &b| {
        days[a]
            .cmp(&days[b])
            .then_with(|| kinds[a].cmp(&kinds[b]))
            .then_with(|| ranks[a].cmp(&ranks[b]))
    });

    let mut last = makespan.max(0);
    for &idx in &order {
        if days[idx] > last {
            last = days[idx];
        }
    }
    let total_days = (last as usize) + 1;
    let mut daily = Vec::with_capacity(total_days);

    let mut bal = 0.0f64;
    let mut i = 0usize;
    let mut culprit: i64 = -1;

    for t in 0..=last {
        while i < order.len() && days[order[i]] < t {
            i += 1;
        }
        while i < order.len() && days[order[i]] == t {
            let idx = order[i];
            i += 1;
            let k = kinds[idx];
            if k == 0 {
                bal += amts[idx];
            } else {
                bal -= amts[idx];
            }
            if culprit < 0 && k != 0 && bal < -1e-9 {
                culprit = idx as i64;
            }
        }
        daily.push(bal);
    }

    let mut short = Vec::new();
    for (t, &v) in daily.iter().enumerate() {
        if v < -1e-9 {
            short.push(t as f64);
        }
    }

    let weeks_len = daily.len().div_ceil(7);
    let mut out = Vec::with_capacity(3 + short.len() + weeks_len * 3);
    out.push(culprit as f64);
    out.push(short.len() as f64);
    out.push(weeks_len as f64);
    out.extend_from_slice(&short);

    for w in 0..weeks_len {
        let a = w * 7;
        let b = (daily.len() - 1).min(a + 6);
        let mut min_v = daily[a];
        for &v in &daily[(a + 1)..=b] {
            if v < min_v {
                min_v = v;
            }
        }
        out.push(w as f64);
        out.push(daily[b]);
        out.push(min_v);
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stock_check_finds_first_violation_per_material() {
        // Material 0 (qty 2): holds [0,5) u=1, [2,6) u=2 -> violation at day 2 with use 3
        // Material 1 (qty 5): hold [1,4) u=3 -> no violation
        let out = stock_check_typed(
            &[0, 0, 1],
            &[0, 2, 1],
            &[5, 6, 4],
            &[1.0, 2.0, 3.0],
            &[2.0, 5.0],
            10,
        );
        assert_eq!(out, vec![0.0, 2.0, 3.0, 2.0]);
    }

    #[test]
    fn walk_cash_tracks_culprit_short_and_weeks() {
        // Day 0: provide 100; Day 3: require 120 -> bal -20 (short days 3..=7, culprit idx 1)
        // Day 8: provide 50 -> bal +30
        let out = walk_cash_typed(
            &[0, 3, 8],
            &[0, 1, 0],
            &[100.0, 120.0, 50.0],
            &[0, 1, 2],
            10,
        );
        assert_eq!(out[0], 1.0); // culprit index
        assert_eq!(out[1], 5.0); // short days: 3,4,5,6,7
        assert_eq!(out[2], 2.0); // 2 weeks: days 0..6, 7..10
        assert_eq!(&out[3..8], &[3.0, 4.0, 5.0, 6.0, 7.0]);
        // Week 0: end=-20, min=-20; Week 1: end=30, min=-20
        assert_eq!(&out[8..], &[0.0, -20.0, -20.0, 1.0, 30.0, -20.0]);
    }
}
