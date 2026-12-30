//! HLV SIMOPS shift hours, main-task clash checking, vessel pool overlap detection,
//! and multi-leg fuel bunkering simulation (Wave 11: `analysis/xlg/hlvSimops.ts`).

const H_MIN: f64 = 60.0;

#[inline]
fn round_dp(x: f64, dp: i32) -> f64 {
    let f = 10_f64.powi(dp);
    (x * f + 0.5).floor() / f
}

/// Computes SIMOPS shift diving hours and summary totals.
/// Returns `[total_cuts, total_dive_h, total_lift_h, total_window_h, (cuts, dives, dive_h, fits)...]`.
#[allow(clippy::too_many_arguments)]
pub fn hlv_shift_hours_typed(
    cell_shifts: &[u32],
    a_h: &[f64],
    b_h: &[f64],
    lars: &[f64],
    bottom: &[f64],
    recover: &[f64],
    cuts_per_dive: f64,
) -> Vec<f64> {
    let ns = a_h
        .len()
        .min(b_h.len())
        .min(lars.len())
        .min(bottom.len())
        .min(recover.len());
    let mut counts = vec![0u32; ns];
    for &s in cell_shifts {
        let idx = s as usize;
        if idx < ns {
            counts[idx] += 1;
        }
    }
    let mut out = Vec::with_capacity(4 + ns * 4);
    out.resize(4, 0.0);
    let mut total_cuts = 0u32;
    let mut total_dive_h = 0.0f64;
    let mut total_lift_h = 0.0f64;
    let mut total_window_h = 0.0f64;
    for i in 0..ns {
        let c = counts[i];
        let dives = if cuts_per_dive > 0.0 {
            (c as f64 / cuts_per_dive).ceil()
        } else {
            0.0
        };
        let dh = round_dp(dives * (lars[i] + bottom[i] + recover[i]), 1);
        let fits = if dh <= a_h[i] { 1.0 } else { 0.0 };
        total_cuts += c;
        total_dive_h += dh;
        total_lift_h += b_h[i];
        total_window_h += a_h[i] + b_h[i];
        out.push(c as f64);
        out.push(dives);
        out.push(dh);
        out.push(fits);
    }
    out[0] = total_cuts as f64;
    out[1] = round_dp(total_dive_h, 1);
    out[2] = round_dp(total_lift_h, 1);
    out[3] = round_dp(total_window_h, 1);
    out
}

/// Checks Main tasks overlapping any diving a-part and packs offers into subsequent b-parts.
/// Returns `[flagged_count, (task_idx, dive_from, dive_to, offer_count_or_neg1, from0, to0, ...)...]`.
pub fn hlv_check_main_typed(
    task_is_main: &[u8],
    task_starts: &[f64],
    task_h: &[f64],
    shift_starts: &[f64],
    shift_a_h: &[f64],
    shift_b_h: &[f64],
) -> Vec<f64> {
    let ns = shift_starts.len().min(shift_a_h.len()).min(shift_b_h.len());
    let mut parts: Vec<(f64, f64, f64, f64)> = (0..ns)
        .map(|i| {
            let a0 = shift_starts[i];
            let a1 = a0 + shift_a_h[i] * H_MIN;
            let b1 = a0 + (shift_a_h[i] + shift_b_h[i]) * H_MIN;
            (a0, a1, a1, b1)
        })
        .collect();
    parts.sort_by(|x, y| x.0.total_cmp(&y.0));

    let nt = task_is_main.len().min(task_starts.len()).min(task_h.len());
    let mut out = vec![0.0f64];
    let mut flagged_count = 0usize;
    let mut offer_buf: Vec<(f64, f64)> = Vec::new();

    for i in 0..nt {
        if task_is_main[i] == 0 {
            continue;
        }
        let t_start = task_starts[i];
        let dur_min = (task_h[i] * H_MIN + 0.5).floor();
        let t_end = t_start + dur_min;
        let hit = parts.iter().find(|p| t_start < p.1 && t_end > p.0);
        let Some(&(a0, a1, _, _)) = hit else {
            continue;
        };
        let mut left = dur_min;
        offer_buf.clear();
        for &(_, _, b0, b1) in &parts {
            if left <= 0.0 {
                break;
            }
            if b1 <= t_start {
                continue;
            }
            let from = b0.max(t_start);
            let take = left.min(b1 - from);
            if take > 0.0 {
                offer_buf.push((from, from + take));
                left -= take;
            }
        }
        flagged_count += 1;
        out.push(i as f64);
        out.push(a0);
        out.push(a1);
        if left > 0.0 {
            out.push(-1.0);
        } else {
            out.push(offer_buf.len() as f64);
            for &(of0, of1) in &offer_buf {
                out.push(of0);
                out.push(of1);
            }
        }
    }
    out[0] = flagged_count as f64;
    out
}

/// Detects overlapping vessel bookings across distinct projects.
/// Preserves vessel-id order `0..n_vessels`.
/// Returns `[clash_count, (vessel_id, proj_a, proj_b, from, to)...]`.
pub fn hlv_vessel_pool_typed(
    vessel_ids: &[u32],
    project_ids: &[u32],
    starts: &[f64],
    ends: &[f64],
    n_vessels: u32,
) -> Vec<f64> {
    let n = vessel_ids
        .len()
        .min(project_ids.len())
        .min(starts.len())
        .min(ends.len());
    let nv = n_vessels as usize;
    let mut buckets: Vec<Vec<(u32, f64, f64)>> = vec![Vec::new(); nv];
    for i in 0..n {
        let v = vessel_ids[i] as usize;
        if v < nv {
            buckets[v].push((project_ids[i], starts[i], ends[i]));
        }
    }
    let mut out = vec![0.0f64];
    let mut count = 0usize;
    for (v, list) in buckets.iter_mut().enumerate() {
        list.sort_by(|a, b| a.1.total_cmp(&b.1));
        for i in 0..list.len() {
            let (pa, _, ea) = list[i];
            for &(pb, sb, eb) in &list[i + 1..] {
                if sb >= ea {
                    break;
                }
                if pb != pa {
                    count += 1;
                    out.push(v as f64);
                    out.push(pa as f64);
                    out.push(pb as f64);
                    out.push(sb);
                    out.push(ea.min(eb));
                }
            }
        }
    }
    out[0] = count as f64;
    out
}

/// Simulates fuel remaining-on-board across legs and computes exact bunkering trigger.
/// Returns `[has_bunker, bunker_at, bunker_rob, bunker_pct, bunker_leg_idx, n_rows, (burn, rob)...]`.
pub fn hlv_fuel_plan_typed(
    capacity: f64,
    rob: f64,
    min_frac: f64,
    leg_starts: &[f64],
    leg_hours: &[f64],
    leg_rates: &[f64],
) -> Vec<f64> {
    let n = leg_starts.len().min(leg_hours.len()).min(leg_rates.len());
    let floor = capacity * min_frac;
    let mut left = rob;
    let mut out = vec![0.0f64; 6];
    let mut n_rows = 0usize;
    for i in 0..n {
        let rate = leg_rates[i];
        let burn = rate * leg_hours[i] / 24.0;
        if left - burn < floor && rate > 0.0 {
            let h = (left - floor) / rate * 24.0;
            let at = leg_starts[i] + (h.max(0.0) * H_MIN + 0.5).floor();
            out.push(round_dp(burn, 1));
            out.push(round_dp(floor.max(left - burn), 1));
            n_rows += 1;
            out[0] = 1.0;
            out[1] = at;
            out[2] = round_dp(floor, 1);
            out[3] = round_dp(100.0 * floor / capacity, 0);
            out[4] = i as f64;
            out[5] = n_rows as f64;
            return out;
        }
        left -= burn;
        out.push(round_dp(burn, 1));
        out.push(round_dp(left, 1));
        n_rows += 1;
    }
    out[5] = n_rows as f64;
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_vessel_pool_and_fuel() {
        let vp = hlv_vessel_pool_typed(
            &[0, 0, 0],
            &[0, 1, 0],
            &[10.0, 15.0, 25.0],
            &[20.0, 30.0, 35.0],
            1,
        );
        assert_eq!(vp[0], 2.0);
        let fp = hlv_fuel_plan_typed(
            1000.0,
            300.0,
            0.2,
            &[0.0, 1440.0],
            &[24.0, 24.0],
            &[80.0, 80.0],
        );
        assert_eq!(fp[0], 1.0);
        assert_eq!(fp[4], 1.0);
        assert_eq!(fp[5], 2.0);
    }
}
