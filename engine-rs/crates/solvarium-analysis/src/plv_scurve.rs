//! XLG PLV Dashboard S-Curve & Vessel Time kernel (Wave 9).
//!
//! Mirrors `app/src/analysis/xlg/plvDash.ts` (`sCurve`, `progressAt`, `vesselTimePlv`)
//! with exact JS `Math.round` parity via zero-JSON typed arrays.

#[inline]
fn js_round(x: f64, dp: i32) -> f64 {
    let f = 10f64.powi(dp);
    (x * f + 0.5).floor() / f
}

/// Evaluate PLV S-curve progress (%) across `points` for a set of lines & progress events.
///
/// Event kind codes:
/// - `0` = `lay` (weight 75, linear over `[t0, t1]` scaled by `ev_joints / line_joints`)
/// - `1` = `startup` (weight 5, step at `t0 <= t`)
/// - `2` = `crossing` (weight `5 / crossings_on_line`, step at `t0 <= t`)
/// - `3` = `laydown` (weight 5, step at `t0 <= t`)
/// - `4` = `survey` (weight 10, step at `t0 <= t`)
#[allow(clippy::too_many_arguments)]
pub fn plv_scurve_typed(
    line_weights: &[f64],
    line_joints: &[f64],
    ev_line: &[u32],
    ev_kind: &[u8],
    ev_t0: &[f64],
    ev_t1: &[f64],
    ev_joints: &[f64],
    points: &[f64],
) -> Vec<f64> {
    let n_lines = line_weights.len().min(line_joints.len());
    let n_events = ev_line
        .len()
        .min(ev_kind.len())
        .min(ev_t0.len())
        .min(ev_t1.len())
        .min(ev_joints.len());

    if n_lines == 0 || points.is_empty() {
        return vec![0.0; points.len()];
    }

    // Count crossings per line once.
    let mut cx_counts = vec![0u32; n_lines];
    for i in 0..n_events {
        let li = ev_line[i] as usize;
        if li < n_lines && ev_kind[i] == 2 {
            cx_counts[li] += 1;
        }
    }

    // Group events by line index in original line order so floating-point summation
    // order matches `for (const L of lines) for (const e of ev)` in `plvDash.ts`.
    let mut by_line: Vec<Vec<usize>> = vec![Vec::new(); n_lines];
    for (idx, &li_u32) in ev_line.iter().take(n_events).enumerate() {
        let li = li_u32 as usize;
        if li < n_lines {
            by_line[li].push(idx);
        }
    }

    // Compact representation preserving exact per-line summation order.
    struct PreEvent {
        is_lay: bool,
        factor: f64,
        t0: f64,
        t1: f64,
    }
    let mut ordered: Vec<PreEvent> = Vec::with_capacity(n_events);
    for (li, indices) in by_line.iter().enumerate() {
        let w = line_weights[li];
        let lj = line_joints[li];
        let cx = cx_counts[li];
        for &ei in indices {
            match ev_kind[ei] {
                0 => {
                    ordered.push(PreEvent {
                        is_lay: true,
                        factor: w * 75.0 * (ev_joints[ei] / lj),
                        t0: ev_t0[ei],
                        t1: ev_t1[ei],
                    });
                }
                1 => {
                    ordered.push(PreEvent {
                        is_lay: false,
                        factor: w * 5.0,
                        t0: ev_t0[ei],
                        t1: 0.0,
                    });
                }
                2 => {
                    ordered.push(PreEvent {
                        is_lay: false,
                        factor: w * (5.0 / cx as f64),
                        t0: ev_t0[ei],
                        t1: 0.0,
                    });
                }
                3 => {
                    ordered.push(PreEvent {
                        is_lay: false,
                        factor: w * 5.0,
                        t0: ev_t0[ei],
                        t1: 0.0,
                    });
                }
                4 => {
                    ordered.push(PreEvent {
                        is_lay: false,
                        factor: w * 10.0,
                        t0: ev_t0[ei],
                        t1: 0.0,
                    });
                }
                _ => {}
            }
        }
    }

    let mut out = Vec::with_capacity(points.len());
    for &t in points {
        let mut p = 0.0f64;
        for ev in &ordered {
            if ev.is_lay {
                let frac = ((t - ev.t0) / (ev.t1 - ev.t0)).clamp(0.0, 1.0);
                p += ev.factor * frac;
            } else if ev.t0 <= t {
                p += ev.factor;
            }
        }
        out.push(js_round(p, 1));
    }
    out
}

/// Aggregate PLV vessel time log into the 5 classes (`Lay`, `Other ops`, `Mob`, `Demob`, `Downtime`).
///
/// Returns 11 `f64`s: `[total_h, h0, pct0, h1, pct1, h2, pct2, h3, pct3, h4, pct4]`.
pub fn plv_vessel_time_typed(cls_codes: &[u8], hours: &[f64]) -> Vec<f64> {
    let n = cls_codes.len().min(hours.len());
    let mut sums = [0i64; 5];
    for i in 0..n {
        let c = cls_codes[i] as usize;
        if c < 5 {
            sums[c] += (hours[i] * 10.0 + 0.5).floor() as i64;
        }
    }
    let total: i64 = sums.iter().sum();
    let mut out = Vec::with_capacity(11);
    out.push(total as f64 / 10.0);
    for &s in &sums {
        out.push(s as f64 / 10.0);
        let pct = if total != 0 {
            js_round(100.0 * s as f64 / total as f64, 1)
        } else {
            0.0
        };
        out.push(pct);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plv_scurve_and_vessel_time_match() {
        let weights = [0.6, 0.4];
        let joints = [100.0, 50.0];
        let ev_line = [0u32, 0, 0, 1, 1];
        let ev_kind = [1u8, 0, 4, 2, 0];
        let ev_t0 = [0.0, 10.0, 100.0, 20.0, 30.0];
        let ev_t1 = [0.0, 110.0, 100.0, 20.0, 80.0];
        let ev_joints = [0.0, 100.0, 0.0, 0.0, 50.0];
        let pts = [0.0, 55.0, 110.0];
        let res = plv_scurve_typed(
            &weights, &joints, &ev_line, &ev_kind, &ev_t0, &ev_t1, &ev_joints, &pts,
        );
        // t=0: line0 startup = 0.6*5 = 3.0
        assert_eq!(res[0], 3.0);
        // t=55: line0 startup(3) + lay(0.6*75*0.45=20.25) + line1 crossing(0.4*5=2) + lay(0.4*75*0.5=15) = 40.25 -> 40.3
        assert_eq!(res[1], 40.3);
        // t=110: 3 + 45 + 6 + 2 + 30 = 86.0
        assert_eq!(res[2], 86.0);

        let vt = plv_vessel_time_typed(&[0, 4, 1, 2, 3], &[12.5, 2.5, 5.0, 3.0, 2.0]);
        assert_eq!(vt[0], 25.0);
        assert_eq!(vt[1], 12.5);
        assert_eq!(vt[2], 50.0);
    }
}
