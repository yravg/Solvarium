//! SchedGen enrichment apply merge planner (Wave 16: `schedgen/enrich/apply.ts`).
//!
//! Zero-JSON typed-array kernel deciding which enrichment rows apply without overwriting existing data.

/// Plan which enrichment proposal rows apply to activities.
///
/// - `act_has_req[a]`: 1 if activity `a` already has positive resource demand
/// - `row_act[r]`: target activity index (`0..n_acts`) or `-1` if not found
/// - `row_kind[r]`: `0=other, 1=crew, 2=link`
/// - `row_apply[r]`: 1 if `row.apply` is truthy
/// - `row_link_ticked[r]`: 1 if link row's activity is in `tick` set and `row.after != null`
/// - `row_link_pred_exists[r]`: 1 if predecessor already exists on activity
///
/// Returns `n_rows` `u8` action codes: `0 = skip, 1 = apply_crew, 2 = apply_link`.
pub fn schedgen_apply_plan_typed(
    act_has_req: &[u8],
    row_act: &[i32],
    row_kind: &[u8],
    row_apply: &[u8],
    row_link_ticked: &[u8],
    row_link_pred_exists: &[u8],
) -> Vec<u8> {
    let na = act_has_req.len();
    let nr = row_act.len();
    let mut out = vec![0u8; nr];
    for r in 0..nr {
        let ai = row_act[r];
        if ai < 0 || (ai as usize) >= na {
            continue;
        }
        let a = ai as usize;
        if row_kind[r] == 1 {
            if row_apply[r] != 0 && act_has_req[a] == 0 {
                out[r] = 1;
            }
        } else if row_kind[r] == 2
            && row_link_ticked[r] != 0
            && row_link_pred_exists[r] == 0
        {
            out[r] = 2;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plans_non_overwriting_enrichment() {
        let out = schedgen_apply_plan_typed(
            &[0, 1],
            &[0, 1, 0, 1],
            &[1, 1, 2, 2],
            &[1, 1, 0, 0],
            &[0, 0, 1, 1],
            &[0, 0, 0, 1],
        );
        assert_eq!(out, vec![1, 0, 2, 0]);
    }
}
