//! PLV book Crossings, A&R Log & Head Box checks (Wave 16: `analysis/xlg/plvCross.ts`).
//!
//! Zero-JSON typed-array kernels for crossing NCRs, A&R downtime hours, and head target-box checks.

#[inline]
fn round_n(v: f64, d: i32) -> f64 {
    let k = 10f64.powi(d);
    (v * k).round() / k
}

/// Evaluate pipeline crossings (`[kp_laid, kp_off_m, is_ncr (0|1)]` per crossing).
pub fn xlg_plv_crossings_typed(
    joints: &[f64],
    joint_lens: &[f64],
    kp_design: &[f64],
    sep_design: &[f64],
    sep_laid: &[f64],
) -> Vec<f64> {
    let n = joints.len();
    let mut out = Vec::with_capacity(n * 3);
    for i in 0..n {
        let kp_laid = round_n(joints[i] * joint_lens[i] / 1000.0, 3);
        let kp_off = ((kp_laid - kp_design[i]) * 1000.0).round();
        let is_ncr = if sep_laid[i] < sep_design[i] {
            1.0
        } else {
            0.0
        };
        out.extend_from_slice(&[kp_laid, kp_off, is_ncr]);
    }
    out
}

/// Evaluate A&R log event hours and class totals.
///
/// - `cls_code[i]`: `0=weather, 1=client, 2=own`
///
/// Returns `n + 4` `f64`s: `[hours_0, ..., hours_{n-1}, total_h, weather_h, client_h, own_h]`.
pub fn xlg_plv_ar_log_typed(abandon: &[f64], recover: &[f64], cls_code: &[u8]) -> Vec<f64> {
    let n = abandon.len();
    let mut out = Vec::with_capacity(n + 4);
    let mut tot = 0.0;
    let mut w = 0.0;
    let mut c = 0.0;
    let mut o = 0.0;
    for i in 0..n {
        let h = round_n((recover[i] - abandon[i]) / 60.0, 1);
        out.push(h);
        tot += h;
        match cls_code[i] {
            0 => w += h,
            1 => c += h,
            _ => o += h,
        }
    }
    out.extend_from_slice(&[round_n(tot, 1), round_n(w, 1), round_n(c, 1), round_n(o, 1)]);
    out
}

/// Evaluate pipeline head target boxes (`[in_box (0|1), outside_m]` per head + trailing `in_box_count`).
pub fn xlg_plv_head_box_typed(
    along: &[f64],
    across: &[f64],
    lim_along: f64,
    lim_across: f64,
) -> Vec<f64> {
    let n = along.len().min(across.len());
    let mut out = Vec::with_capacity(n * 2 + 1);
    let mut in_box_count = 0usize;
    for i in 0..n {
        if along[i].is_nan() || across[i].is_nan() {
            in_box_count += 1;
            out.push(1.0);
            out.push(f64::NAN);
            continue;
        }
        let out_a = (along[i].abs() - lim_along).max(0.0);
        let out_c = (across[i].abs() - lim_across).max(0.0);
        let in_box = out_a == 0.0 && out_c == 0.0;
        if in_box {
            in_box_count += 1;
        }
        out.push(if in_box { 1.0 } else { 0.0 });
        out.push(round_n(out_a.max(out_c), 1));
    }
    out.push(in_box_count as f64);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn crossings_ar_and_head_box() {
        let cr = xlg_plv_crossings_typed(&[100.0], &[12.2], &[1.2], &[300.0], &[250.0]);
        assert_eq!(cr, vec![1.22, 20.0, 1.0]);
        let ar = xlg_plv_ar_log_typed(&[0.0, 100.0], &[180.0, 220.0], &[0, 2]);
        assert_eq!(ar, vec![3.0, 2.0, 5.0, 3.0, 0.0, 2.0]);
        let hb = xlg_plv_head_box_typed(&[5.0, 12.5], &[2.0, 1.0], 10.0, 5.0);
        assert_eq!(hb, vec![1.0, 0.0, 0.0, 2.5, 1.0]);
    }
}
