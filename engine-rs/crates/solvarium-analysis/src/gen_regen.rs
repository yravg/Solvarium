//! Intelligent Scheduling regeneration diff & link-lag diff (Wave 16: `analysis/gen/regen.ts`).
//!
//! Zero-JSON typed-array kernels for activity matching classification and generated-link diffing.

/// Round hours to whole working days (at least 1 when hours > 0, matching `units.ts` `toDays`).
#[inline]
fn to_days(hours: f64, hpd: f64) -> f64 {
    let h = if hours.is_finite() { hours } else { 0.0 };
    let d = if hpd > 0.0 && hpd.is_finite() {
        hpd
    } else {
        8.0
    };
    if h <= 0.0 {
        0.0
    } else {
        (h / d - 1e-9).ceil().max(1.0)
    }
}

/// Classify existing activities during schedule regeneration.
///
/// For each existing activity `i` in `0..n_old`:
/// - `old_has_gen[i]`: 1 if generated (`a.gen && a.gen.key`), 0 if manual
/// - `old_started[i]`: 1 if started
/// - `old_match_leaf[i]`: matched leaf index in `0..n_leaves`, or `-1` if scope removed
/// - `old_dur[i]`: current activity duration
/// - `old_has_gen_dur[i]`: 1 if `a.gen.dur != null`, 0 otherwise
/// - `old_gen_dur[i]`: `a.gen.dur` (when present)
/// - `old_gen_hours[i]`: `a.gen.hours`
/// - `old_gen_qty[i]`: `a.gen.qty`
/// - `old_gen_cost[i]`: `a.gen.cost`
/// - `leaf_hours`, `leaf_qty`, `leaf_cost`: slices of length `n_leaves`
/// - `hpd`: hours per day
/// - `remove_unstarted`: 1 to remove unstarted missing-scope activities, 0 to flag them
///
/// Returns `n_old * 4 + 6` `f64`s:
/// - Per activity `i`: `[kind, new_dur, hand_dur, change_mask]`
///   - `kind`: `0=manual, 1=flagged, 2=removed, 3=changed, 4=kept`
///   - `change_mask`: bit0=qty, bit1=cost, bit2=dur, bit3=manual_dur_kept
/// - Trailing 6 counts: `[added, removed, flagged, changed, kept, manual]`
#[allow(clippy::too_many_arguments)]
pub fn gen_regen_classify_typed(
    old_has_gen: &[u8],
    old_started: &[u8],
    old_match_leaf: &[i32],
    old_dur: &[f64],
    old_has_gen_dur: &[u8],
    old_gen_dur: &[f64],
    old_gen_hours: &[f64],
    old_gen_qty: &[f64],
    old_gen_cost: &[f64],
    leaf_hours: &[f64],
    leaf_qty: &[f64],
    leaf_cost: &[f64],
    hpd: f64,
    remove_unstarted: u8,
) -> Vec<f64> {
    let n_old = old_has_gen.len();
    let n_leaves = leaf_hours.len();
    let mut matched_leaf = vec![false; n_leaves];
    let mut out = Vec::with_capacity(n_old * 4 + 6);
    let mut c_removed = 0usize;
    let mut c_flagged = 0usize;
    let mut c_changed = 0usize;
    let mut c_kept = 0usize;
    let mut c_manual = 0usize;

    for i in 0..n_old {
        if old_has_gen[i] == 0 {
            c_manual += 1;
            out.extend_from_slice(&[0.0, old_dur[i], 0.0, 0.0]);
            continue;
        }
        let li = old_match_leaf[i];
        if li < 0 || (li as usize) >= n_leaves {
            if old_started[i] != 0 || remove_unstarted == 0 {
                c_flagged += 1;
                out.extend_from_slice(&[1.0, old_dur[i], 0.0, 0.0]);
            } else {
                c_removed += 1;
                out.extend_from_slice(&[2.0, old_dur[i], 0.0, 0.0]);
            }
            continue;
        }
        let l = li as usize;
        matched_leaf[l] = true;
        let dur = to_days(leaf_hours[l], hpd);
        let prev_gen_dur = if old_has_gen_dur[i] != 0 {
            old_gen_dur[i]
        } else {
            to_days(old_gen_hours[i], hpd)
        };
        let hand_dur = old_dur[i] != prev_gen_dur;
        let mut mask = 0u32;
        if old_gen_qty[i] != leaf_qty[l] {
            mask |= 1;
        }
        if old_gen_cost[i] != leaf_cost[l] {
            mask |= 2;
        }
        if !hand_dur && old_dur[i] != dur {
            mask |= 4;
        }
        if hand_dur && prev_gen_dur != dur {
            mask |= 8;
        }
        let new_dur = if hand_dur { old_dur[i] } else { dur };
        let kind = if mask != 0 {
            c_changed += 1;
            3.0
        } else {
            c_kept += 1;
            4.0
        };
        out.extend_from_slice(&[kind, new_dur, if hand_dur { 1.0 } else { 0.0 }, mask as f64]);
    }
    let c_added = matched_leaf.iter().filter(|&&m| !m).count();
    out.extend_from_slice(&[
        c_added as f64,
        c_removed as f64,
        c_flagged as f64,
        c_changed as f64,
        c_kept as f64,
        c_manual as f64,
    ]);
    out
}

/// Compute link diff counts during regeneration.
///
/// - `old_act`: activity index for each old predecessor link
/// - `old_is_gen`: 1 if generated link, 0 if manual
/// - `old_pred_alive`: 1 if predecessor activity is still alive
/// - `old_keep_old`: 1 if owning activity is flagged removed (`keepOld`)
/// - `old_key`: integer key ID for generated links (`-1` for manual)
/// - `old_lag`, `old_lag_h`: old lag (days) and lagH (hours)
/// - `fresh_act`, `fresh_key`, `fresh_lag`, `fresh_lag_h`: newly generated links
///
/// Returns `[links_added, links_removed, lag_changed]` followed by `fresh_act.len()` status codes:
/// `0 = unchanged, 1 = added, 2 = lag_changed`.
#[allow(clippy::too_many_arguments)]
pub fn gen_regen_links_diff_typed(
    old_act: &[u32],
    old_is_gen: &[u8],
    old_pred_alive: &[u8],
    old_keep_old: &[u8],
    old_key: &[i32],
    old_lag: &[f64],
    old_lag_h: &[f64],
    fresh_act: &[u32],
    fresh_key: &[i32],
    fresh_lag: &[f64],
    fresh_lag_h: &[f64],
) -> Vec<u32> {
    let n_old = old_act.len();
    let n_fresh = fresh_act.len();
    let mut links_added = 0u32;
    let mut links_removed = 0u32;
    let mut lag_changed = 0u32;

    // Map (act_idx, key_id) -> (lag, lag_h) for old generated links on non-keepOld activities.
    let mut old_gen_map: std::collections::HashMap<(u32, i32), (f64, f64)> =
        std::collections::HashMap::with_capacity(n_old);
    for i in 0..n_old {
        let keep_old = old_keep_old[i] != 0;
        let is_gen = old_is_gen[i] != 0;
        if !is_gen || keep_old {
            if old_pred_alive[i] == 0 {
                links_removed += 1;
            }
        } else {
            old_gen_map.insert((old_act[i], old_key[i]), (old_lag[i], old_lag_h[i]));
        }
    }

    let mut fresh_keys_seen: std::collections::HashSet<(u32, i32)> =
        std::collections::HashSet::with_capacity(n_fresh);
    let mut statuses = vec![0u32; n_fresh];

    for i in 0..n_fresh {
        let k = (fresh_act[i], fresh_key[i]);
        fresh_keys_seen.insert(k);
        match old_gen_map.get(&k) {
            None => {
                links_added += 1;
                statuses[i] = 1;
            }
            Some(&(ol, olh)) => {
                if ol != fresh_lag[i] || olh != fresh_lag_h[i] {
                    lag_changed += 1;
                    statuses[i] = 2;
                }
            }
        }
    }

    for k in old_gen_map.keys() {
        if !fresh_keys_seen.contains(k) {
            links_removed += 1;
        }
    }

    let mut out = Vec::with_capacity(3 + n_fresh);
    out.push(links_added);
    out.push(links_removed);
    out.push(lag_changed);
    out.extend_from_slice(&statuses);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn regen_classify_and_links_work() {
        let res = gen_regen_classify_typed(
            &[0, 1, 1, 1],
            &[0, 1, 0, 0],
            &[-1, -1, -1, 0],
            &[5.0, 4.0, 3.0, 2.0],
            &[0, 1, 1, 1],
            &[0.0, 4.0, 3.0, 2.0],
            &[0.0, 32.0, 24.0, 16.0],
            &[0.0, 10.0, 10.0, 10.0],
            &[0.0, 100.0, 100.0, 100.0],
            &[24.0, 16.0],
            &[15.0, 20.0],
            &[150.0, 200.0],
            8.0,
            1,
        );
        // act0 manual(0), act1 flagged(1), act2 removed(2), act3 changed(3)
        assert_eq!(res[0], 0.0);
        assert_eq!(res[4], 1.0);
        assert_eq!(res[8], 2.0);
        assert_eq!(res[12], 3.0);
        assert_eq!(res[13], 3.0); // 24h / 8 = 3d
        // counts: added=1, removed=1, flagged=1, changed=1, kept=0, manual=1
        assert_eq!(&res[16..22], &[1.0, 1.0, 1.0, 1.0, 0.0, 1.0]);

        let lk = gen_regen_links_diff_typed(
            &[0, 1],
            &[1, 1],
            &[1, 1],
            &[0, 0],
            &[10, 20],
            &[1.0, 0.0],
            &[8.0, 0.0],
            &[0, 2],
            &[10, 30],
            &[2.0, 0.0],
            &[16.0, 0.0],
        );
        assert_eq!(&lk[0..3], &[1, 1, 1]);
        assert_eq!(&lk[3..5], &[2, 1]);
    }
}
