//! XLG Rules Standard kernels (`app/src/analysis/xlg/rulesStd.ts`).
//! Zero-JSON typed-array entry points for semver comparison, section counts, rule validation, and kmQty.

/// Batch semver comparison on pre-parsed `(maj, min, pat, is_release)` tuples.
/// Returns `-1`, `0`, or `1` per pair.
#[allow(clippy::too_many_arguments)]
pub fn rules_std_semver_cmp_batch_typed(
    a_maj: &[i32],
    a_min: &[i32],
    a_pat: &[i32],
    a_rel: &[u8],
    b_maj: &[i32],
    b_min: &[i32],
    b_pat: &[i32],
    b_rel: &[u8],
) -> Vec<i32> {
    let n = a_maj
        .len()
        .min(a_min.len())
        .min(a_pat.len())
        .min(a_rel.len())
        .min(b_maj.len())
        .min(b_min.len())
        .min(b_pat.len())
        .min(b_rel.len());
    let mut out = Vec::with_capacity(n);
    for i in 0..n {
        let a = (a_maj[i], a_min[i], a_pat[i], a_rel[i]);
        let b = (b_maj[i], b_min[i], b_pat[i], b_rel[i]);
        out.push(if a < b {
            -1
        } else if a > b {
            1
        } else {
            0
        });
    }
    out
}

/// Count rules per section index `[0..n_secs)`.
pub fn rules_std_section_counts_typed(sec_ids: &[u8], n_secs: u32) -> Vec<u32> {
    let ns = n_secs as usize;
    let mut counts = vec![0u32; ns];
    for &s in sec_ids {
        let idx = s as usize;
        if idx < ns {
            counts[idx] += 1;
        }
    }
    counts
}

/// Batch validate rule states:
/// `has_num_range[i] != 0` checks numeric range `[range_lo[i], range_hi[i]]` against `val_nums[i]` (NaN = not number).
/// Otherwise `enum_ok[i] == 0` -> out.
/// Returns per rule: `0 = confirmed`, `1 = draft (explicit)`, `2 = draft (no clause)`, `3 = out (num range)`, `4 = out (enum)`.
pub fn rules_std_validate_batch_typed(
    val_nums: &[f64],
    has_num_range: &[u8],
    range_lo: &[f64],
    range_hi: &[f64],
    enum_ok: &[u8],
    has_draft: &[u8],
    has_clause: &[u8],
) -> Vec<u8> {
    let n = val_nums
        .len()
        .min(has_num_range.len())
        .min(range_lo.len())
        .min(range_hi.len())
        .min(enum_ok.len())
        .min(has_draft.len())
        .min(has_clause.len());
    let mut out = Vec::with_capacity(n);
    for i in 0..n {
        if has_num_range[i] != 0 {
            let v = val_nums[i];
            if !v.is_finite() || v < range_lo[i] || v > range_hi[i] {
                out.push(3);
                continue;
            }
        } else if enum_ok[i] == 0 {
            out.push(4);
            continue;
        }
        if has_draft[i] != 0 {
            out.push(1);
        } else if has_clause[i] == 0 {
            out.push(2);
        } else {
            out.push(0);
        }
    }
    out
}

/// Batch `kmQty` over pipeline lengths: `over = max(0, km - 7)`, rounded up (`ceil(over - 1e-9)`) or nearest.
pub fn rules_std_km_qty_batch_typed(kms: &[f64], round_up: u8) -> Vec<f64> {
    let mut out = Vec::with_capacity(kms.len());
    for &km in kms {
        let over = (km - 7.0).max(0.0);
        let q = if round_up != 0 {
            (over - 1e-9).ceil()
        } else {
            // JS Math.round rounds half toward +inf; over >= 0 so (over + 0.5).floor() matches JS Math.round
            (over + 0.5).floor()
        };
        out.push(if q == 0.0 { 0.0 } else { q });
    }
    out
}
