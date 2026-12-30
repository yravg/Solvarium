//! PLV Lay Log, Close-Out summary, and Day-Rate calculator
//! (Wave 11: `analysis/xlg/plvLayLog.ts`).

use std::collections::HashMap;

#[inline]
fn round_dp(x: f64, dp: i32) -> f64 {
    let f = 10_f64.powi(dp);
    (x * f + 0.5).floor() / f
}

/// Computes brought-forward, per-shift KP/metres/NDT/dayTotals, and to-date totals for one line.
/// Returns `[bf_joints, bf_kp, td_joints, td_kp, n_rows, (orig_idx, kp_from, kp_to, metres, ndt, day_joints_or_nan, vs_plan_or_nan)...]`.
#[allow(clippy::too_many_arguments)]
pub fn plv_lay_log_typed(
    days: &[i32],
    shifts: &[u8],
    joints: &[f64],
    rep_counts: &[u32],
    joint_len: f64,
    from_day: f64,
    to_day: f64,
    plan: f64,
) -> Vec<f64> {
    let n = days
        .len()
        .min(shifts.len())
        .min(joints.len())
        .min(rep_counts.len());
    let mut order: Vec<usize> = (0..n).collect();
    order.sort_by(|&a, &b| {
        days[a]
            .cmp(&days[b])
            .then_with(|| shifts[a].cmp(&shifts[b]))
    });

    let mut day_totals: HashMap<i32, f64> = HashMap::new();
    let mut jt = 0.0f64;
    for &i in &order {
        *day_totals.entry(days[i]).or_insert(0.0) += joints[i];
        if (days[i] as f64) < from_day {
            jt += joints[i];
        }
    }
    let bf_joints = jt;
    let bf_kp = round_dp(jt * joint_len / 1000.0, 3);

    let mut out = vec![bf_joints, bf_kp, 0.0, 0.0, 0.0];
    let mut n_rows = 0usize;
    for &i in &order {
        let d = days[i] as f64;
        if d < from_day || d > to_day {
            continue;
        }
        let j = joints[i];
        let kp_from = round_dp(jt * joint_len / 1000.0, 3);
        let kp_to = round_dp((jt + j) * joint_len / 1000.0, 3);
        let metres = round_dp(j * joint_len, 1);
        let ndt = j + rep_counts[i] as f64;
        jt += j;
        let (day_j, vs_p) = if shifts[i] == 1 {
            let dj = *day_totals.get(&days[i]).unwrap_or(&0.0);
            (dj, round_dp(100.0 * dj / plan, 0))
        } else {
            (f64::NAN, f64::NAN)
        };
        out.push(i as f64);
        out.push(kp_from);
        out.push(kp_to);
        out.push(metres);
        out.push(ndt);
        out.push(day_j);
        out.push(vs_p);
        n_rows += 1;
    }
    out[2] = jt;
    out[3] = round_dp(jt * joint_len / 1000.0, 3);
    out[4] = n_rows as f64;
    out
}

/// Computes per-line and total PLV close-out metrics.
/// Returns `(n_lines + 1) * 13 + 1` f64s:
/// per row (0..n_lines, then Total): `[joints, metres, laid, balance, lay_days, per_day, repairs, repair_rate, red, ndt, fjc, anchors, peak]`,
/// followed by `total_km`.
#[allow(clippy::too_many_arguments)]
pub fn plv_close_out_typed(
    line_joints: &[f64],
    line_joint_len: &[f64],
    line_lay_hours: &[f64],
    shift_line: &[u32],
    shift_day: &[i32],
    shift_joints: &[f64],
    shift_reps: &[u32],
    shift_anchors: &[f64],
    threshold: f64,
) -> Vec<f64> {
    let nl = line_joints
        .len()
        .min(line_joint_len.len())
        .min(line_lay_hours.len());
    let ns = shift_line
        .len()
        .min(shift_day.len())
        .min(shift_joints.len())
        .min(shift_reps.len())
        .min(shift_anchors.len());

    let mut per_laid = vec![0.0f64; nl];
    let mut per_rep = vec![0.0f64; nl];
    let mut per_anc = vec![0.0f64; nl];
    let mut per_days: Vec<HashMap<i32, f64>> = vec![HashMap::new(); nl];
    let mut tot_days: HashMap<(u32, i32), f64> = HashMap::new();

    for i in 0..ns {
        let lid = shift_line[i];
        let l = lid as usize;
        let j = shift_joints[i];
        let r = shift_reps[i] as f64;
        let a = shift_anchors[i];
        *tot_days.entry((lid, shift_day[i])).or_insert(0.0) += j;
        if l < nl {
            per_laid[l] += j;
            per_rep[l] += r;
            per_anc[l] += a;
            *per_days[l].entry(shift_day[i]).or_insert(0.0) += j;
        }
    }

    let mut out = Vec::with_capacity((nl + 1) * 13 + 1);
    let mut tot_joints = 0.0f64;
    let mut tot_metres_raw = 0.0f64;
    let mut tot_hours = 0.0f64;
    let mut tot_laid = 0.0f64;
    let mut tot_rep = 0.0f64;
    let mut tot_anc = 0.0f64;

    for i in 0..ns {
        tot_laid += shift_joints[i];
        tot_rep += shift_reps[i] as f64;
        tot_anc += shift_anchors[i];
    }

    for l in 0..nl {
        let j = line_joints[l];
        let m_raw = j * line_joint_len[l];
        let h = line_lay_hours[l];
        tot_joints += j;
        tot_metres_raw += m_raw;
        tot_hours += h;

        let laid = per_laid[l];
        let rep = per_rep[l];
        let anc = per_anc[l];
        let lay_d = h / 24.0;
        let rate = if j != 0.0 { 100.0 * rep / j } else { 0.0 };
        let peak = per_days[l].values().copied().fold(0.0f64, f64::max);
        out.push(j);
        out.push(round_dp(m_raw, 0));
        out.push(laid);
        out.push(j - laid);
        out.push(round_dp(lay_d, 1));
        out.push(if lay_d != 0.0 {
            round_dp(laid / lay_d, 0)
        } else {
            0.0
        });
        out.push(rep);
        out.push(round_dp(rate, 1));
        out.push(if rate > threshold { 1.0 } else { 0.0 });
        out.push(laid + rep);
        out.push(laid);
        out.push(anc);
        out.push(peak);
    }

    let tot_lay_d = tot_hours / 24.0;
    let tot_rate = if tot_joints != 0.0 {
        100.0 * tot_rep / tot_joints
    } else {
        0.0
    };
    let tot_peak = tot_days.values().copied().fold(0.0f64, f64::max);
    out.push(tot_joints);
    out.push(round_dp(tot_metres_raw, 0));
    out.push(tot_laid);
    out.push(tot_joints - tot_laid);
    out.push(round_dp(tot_lay_d, 1));
    out.push(if tot_lay_d != 0.0 {
        round_dp(tot_laid / tot_lay_d, 0)
    } else {
        0.0
    });
    out.push(tot_rep);
    out.push(round_dp(tot_rate, 1));
    out.push(if tot_rate > threshold { 1.0 } else { 0.0 });
    out.push(tot_laid + tot_rep);
    out.push(tot_laid);
    out.push(tot_anc);
    out.push(tot_peak);
    out.push(round_dp(tot_metres_raw / 1000.0, 2));
    out
}

/// Computes single-day PLV lay rate metrics and exact median joint cycle time.
/// Returns `[joints, of_plan, of_target, prod_h, per_hour (NaN if 0), cycle_median (NaN if empty), cycle_rows]`.
#[allow(clippy::too_many_arguments)]
pub fn plv_day_rate_typed(
    shift_days: &[i32],
    shift_joints: &[f64],
    log_days: &[i32],
    log_is_pl: &[u8],
    log_h: &[f64],
    cycle_days: &[i32],
    cycle_mins: &[f64],
    target_day: i32,
    plan: f64,
    target: f64,
) -> Vec<f64> {
    let mut joints = 0.0f64;
    for i in 0..shift_days.len().min(shift_joints.len()) {
        if shift_days[i] == target_day {
            joints += shift_joints[i];
        }
    }
    let mut prod_h_raw = 0.0f64;
    for i in 0..log_days.len().min(log_is_pl.len()).min(log_h.len()) {
        if log_days[i] == target_day && log_is_pl[i] != 0 {
            prod_h_raw += log_h[i];
        }
    }
    let prod_h = round_dp(prod_h_raw, 1);
    let mut cyc: Vec<f64> = Vec::new();
    for i in 0..cycle_days.len().min(cycle_mins.len()) {
        if cycle_days[i] == target_day {
            cyc.push(cycle_mins[i]);
        }
    }
    cyc.sort_by(|a, b| a.total_cmp(b));
    let n = cyc.len();
    let med = if n == 0 {
        f64::NAN
    } else if n % 2 == 1 {
        cyc[(n - 1) / 2]
    } else {
        (cyc[n / 2 - 1] + cyc[n / 2]) / 2.0
    };
    let per_hour = if prod_h != 0.0 {
        round_dp(joints / prod_h, 2)
    } else {
        f64::NAN
    };
    vec![
        joints,
        round_dp(100.0 * joints / plan, 0),
        round_dp(100.0 * joints / target, 0),
        prod_h,
        per_hour,
        med,
        n as f64,
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_plv_lay_log_and_day_rate() {
        let ll = plv_lay_log_typed(
            &[1, 1, 2],
            &[0, 1, 0],
            &[30.0, 35.0, 25.0],
            &[1, 0, 2],
            12.2,
            1.0,
            2.0,
            60.0,
        );
        assert_eq!(ll[0], 0.0);
        assert_eq!(ll[2], 90.0);
        assert_eq!(ll[4], 3.0);
        let dr = plv_day_rate_typed(
            &[1, 1],
            &[30.0, 35.0],
            &[1, 1],
            &[1, 0],
            &[12.0, 4.0],
            &[1, 1, 1],
            &[18.0, 14.0, 16.0],
            1,
            60.0,
            80.0,
        );
        assert_eq!(dr[0], 65.0);
        assert_eq!(dr[5], 16.0);
    }
}
