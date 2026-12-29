//! PLV book KP strip, lay forecast & A&R ticks (Wave 16: `analysis/xlg/plvKp.ts`).
//!
//! Zero-JSON typed-array kernels for KP progress strip, lay forecast scenarios, and A&R KP mapping.

const DAY_MIN: f64 = 1440.0;

#[inline]
fn round_n(v: f64, d: i32) -> f64 {
    let k = 10f64.powi(d);
    (v * k).round() / k
}

/// Compute KP strip progress per pipeline (`[laid, kp, kpTo, baselineKp]` per line).
#[allow(clippy::too_many_arguments)]
pub fn xlg_plv_kp_strip_typed(
    line_kp_from: &[f64],
    line_kp_to: &[f64],
    line_joint_len: &[f64],
    shift_line: &[u32],
    shift_day: &[f64],
    shift_joints: &[f64],
    base_line: &[u32],
    base_t0: &[f64],
    base_t1: &[f64],
    base_joints: &[f64],
    cutoff: f64,
) -> Vec<f64> {
    let nl = line_kp_from.len();
    let mut laid = vec![0.0f64; nl];
    let mut plan = vec![0.0f64; nl];

    for i in 0..shift_line.len() {
        let li = shift_line[i] as usize;
        if li < nl && shift_day[i] * DAY_MIN < cutoff {
            laid[li] += shift_joints[i];
        }
    }
    for i in 0..base_line.len() {
        let li = base_line[i] as usize;
        if li < nl {
            let denom = base_t1[i] - base_t0[i];
            let frac = if denom != 0.0 {
                ((cutoff - base_t0[i]) / denom).clamp(0.0, 1.0)
            } else {
                0.0
            };
            plan[li] += base_joints[i] * frac;
        }
    }

    let mut out = Vec::with_capacity(nl * 4);
    for l in 0..nl {
        let kp_laid = round_n(
            (line_kp_from[l] + laid[l] * line_joint_len[l] / 1000.0).min(line_kp_to[l]),
            3,
        );
        let kp_base = round_n(
            (line_kp_from[l] + plan[l] * line_joint_len[l] / 1000.0).min(line_kp_to[l]),
            3,
        );
        out.extend_from_slice(&[laid[l], kp_laid, line_kp_to[l], kp_base]);
    }
    out
}

/// Batch lay forecast over multiple rates (`[end, hold, stockOut]` per rate).
#[allow(clippy::too_many_arguments)]
pub fn xlg_plv_lay_forecast_batch_typed(
    cutoff: f64,
    remaining: f64,
    rates: &[f64],
    on_deck: f64,
    line_left: f64,
    has_next: u8,
    next_arrival: f64,
    fixed_h: f64,
) -> Vec<f64> {
    let mut out = Vec::with_capacity(rates.len() * 3);
    for &rate in rates {
        if !rate.is_finite() || rate <= 0.0 {
            out.extend_from_slice(&[f64::NAN, f64::NAN, f64::NAN]);
            continue;
        }
        let stock_out = cutoff + on_deck / rate * DAY_MIN;
        let hold = if line_left > on_deck && has_next != 0 {
            (next_arrival - stock_out).max(0.0)
        } else {
            0.0
        };
        let end = cutoff + remaining / rate * DAY_MIN + hold + fixed_h * 60.0;
        out.extend_from_slice(&[end, hold, stock_out]);
    }
    out
}

/// Map A&R events to KP and matching lay row index (`[kp, row_idx (-1 if none)]` per event).
pub fn xlg_plv_ar_ticks_typed(
    ev_line: &[u32],
    ev_joint: &[f64],
    line_joint_len: &[f64],
    row_line: &[u32],
    row_is_lay: &[u8],
    row_kp_from: &[f64],
    row_kp_to: &[f64],
) -> Vec<f64> {
    let ne = ev_line.len();
    let nr = row_line.len();
    let mut out = Vec::with_capacity(ne * 2);
    for i in 0..ne {
        let li = ev_line[i] as usize;
        if li >= line_joint_len.len() {
            out.push(f64::NAN);
            out.push(-1.0);
            continue;
        }
        let kp = round_n(ev_joint[i] * line_joint_len[li] / 1000.0, 3);
        let mut found = -1.0f64;
        for r in 0..nr {
            if row_is_lay[r] != 0
                && row_line[r] as usize == li
                && kp >= row_kp_from[r]
                && kp <= row_kp_to[r]
            {
                found = r as f64;
                break;
            }
        }
        out.push(kp);
        out.push(found);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plv_kp_strip_and_forecast() {
        let strip = xlg_plv_kp_strip_typed(
            &[0.0],
            &[10.0],
            &[12.2],
            &[0],
            &[1.0],
            &[100.0],
            &[0],
            &[0.0],
            &[2880.0],
            &[200.0],
            2880.0,
        );
        assert_eq!(strip, vec![100.0, 1.22, 10.0, 2.44]);
        let fc =
            xlg_plv_lay_forecast_batch_typed(0.0, 200.0, &[100.0], 50.0, 200.0, 1, 1440.0, 12.0);
        assert_eq!(fc, vec![4320.0, 720.0, 720.0]);
    }
}
