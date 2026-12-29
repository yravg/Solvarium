//! ALICE Resource Tagging Maturity Classifier (`app/src/analysis/alice/resourceLevel.ts`).
//!
//! Zero-JSON typed-array port of `resourceLevel(project)` (ALICE R-12, G38):
//! classifies each positive-duration activity into L1 (`1`), L2 (`2`), L3 (`3`), or L4 (`4`)
//! and rolls up the schedule-level maturity and per-level counts.

/// Classify all activities into ALICE resource-tagging levels L1..L4.
///
/// Inputs:
/// - `durs`: activity durations (length `n`; activities with `!(dur > 0.0)` are skipped -> level `0`)
/// - `asg_offsets`: CSR offsets into `asg_rsrc_idx` and `asg_budgeted` (length `n + 1`)
/// - `asg_rsrc_idx`: resource index (`>= 0`, or `-1` if unknown/missing resource)
/// - `asg_budgeted`: budgeted labour units (`> 0.0` counts as budgeted)
/// - `rsrc_is_trade`: `1` if resource is a valid trade (non-placeholder), `0` otherwise
///
/// Output layout (length `5 + n`):
/// `[overall_level (1..=4), count_L1, count_L2, count_L3, count_L4, act_level_0, ..., act_level_{n-1}]`
/// where `act_level_i` is `0` for skipped (`dur <= 0`) activities and `1..=4` for L1..L4.
pub fn alice_resource_level_typed(
    durs: &[f64],
    asg_offsets: &[u32],
    asg_rsrc_idx: &[i32],
    asg_budgeted: &[f64],
    rsrc_is_trade: &[u8],
) -> Vec<u32> {
    let n = durs.len();
    let mut out = vec![0_u32; 5 + n];
    if asg_offsets.len() < n + 1 {
        out[0] = 1;
        return out;
    }

    let mut counts = [0_u32; 4];
    let mut min_level: u32 = 4;
    let mut counted: u32 = 0;
    let r_len = rsrc_is_trade.len();

    for i in 0..n {
        if durs[i].is_nan() || durs[i] <= 0.0 {
            continue;
        }
        let s = asg_offsets[i] as usize;
        let e = (asg_offsets[i + 1] as usize)
            .min(asg_rsrc_idx.len())
            .min(asg_budgeted.len());
        let len = e.saturating_sub(s);

        let level: u32 = if len == 0 {
            1
        } else {
            let mut has_trade = false;
            let mut all_budgeted = true;
            for k in s..e {
                let ridx = asg_rsrc_idx[k];
                if ridx >= 0 && (ridx as usize) < r_len && rsrc_is_trade[ridx as usize] != 0 {
                    has_trade = true;
                }
                if asg_budgeted[k].is_nan() || asg_budgeted[k] <= 0.0 {
                    all_budgeted = false;
                }
            }
            if all_budgeted && has_trade {
                4
            } else if len == 1
                && !has_trade
                && (asg_budgeted[s].is_nan() || asg_budgeted[s] <= 0.0)
            {
                2
            } else {
                3
            }
        };

        out[5 + i] = level;
        counts[(level - 1) as usize] += 1;
        if level < min_level {
            min_level = level;
        }
        counted += 1;
    }

    out[0] = if counted > 0 { min_level } else { 1 };
    out[1] = counts[0];
    out[2] = counts[1];
    out[3] = counts[2];
    out[4] = counts[3];
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resource_level_smoke() {
        // 4 activities: L1 (no asg), L2 (1 non-trade unbudgeted), L3 (trade unbudgeted), L4 (trade budgeted), plus 1 milestone (dur=0)
        let durs = [5.0, 5.0, 5.0, 5.0, 0.0];
        let asg_offsets = [0_u32, 0, 1, 2, 3, 3];
        let asg_rsrc_idx = [0_i32, 1, 1];
        let asg_budgeted = [0.0, 0.0, 40.0];
        let rsrc_is_trade = [0_u8, 1];

        let res = alice_resource_level_typed(
            &durs,
            &asg_offsets,
            &asg_rsrc_idx,
            &asg_budgeted,
            &rsrc_is_trade,
        );
        assert_eq!(res[0], 1); // weakest is L1
        assert_eq!(&res[1..5], &[1, 1, 1, 1]);
        assert_eq!(&res[5..10], &[1, 2, 3, 4, 0]);
    }
}
