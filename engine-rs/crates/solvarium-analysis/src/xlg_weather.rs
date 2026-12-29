//! F155 Offshore/Marine Weather Windows & Downtime simulation
//! (`app/src/analysis/xlg/weather.ts` `weatherDowntime`).
//!
//! Sorts activities by `(start, input_index)`, counts planned workable days against metocean
//! `(Hs, wind)` limits, propagates per-vessel FS carry-over delay, and walks daily metocean
//! time series up to `MAX_LOST = 3650` lost days per activity.

const MAX_LOST: i32 = 3650;

/// Run F155 weather downtime simulation in a single zero-JSON typed-array pass.
///
/// Encoding:
/// - `vessel_ids[i]`: `-1` if no vessel, else `0..num_vessels`
/// - `op_ids[i]`: `-1` if no limit row, else `0..limit_hs.len()`
/// - `limit_hs[op]`, `limit_wind[op]`: `NaN` = no limit
/// - `series_hs[d - series_min_day]`, `series_wind[d - series_min_day]`: `NaN` = no data (workable)
///
/// Output layout: `Vec<i32>` of length `1 + n * 5 + num_vessels * 2`:
/// - `out[0]`: `-1` on success, or `>= 0` = index of the activity that exceeded `MAX_LOST`
/// - `out[1 + i*5 .. 1 + i*5 + 5]`: `[workable, start2, end2, lost, delay]` in original input order
/// - `out[1 + n*5 + v*2 .. +2]`: `[vessel_lost, vessel_delay]` per vessel in first-appearance order
#[allow(clippy::too_many_arguments)]
pub fn xlg_weather_downtime_typed(
    starts: &[i32],
    ends: &[i32],
    vessel_ids: &[i32],
    op_ids: &[i32],
    limit_hs: &[f64],
    limit_wind: &[f64],
    series_min_day: i32,
    series_hs: &[f64],
    series_wind: &[f64],
    num_vessels: u32,
) -> Vec<i32> {
    let n = starts.len();
    let nv = num_vessels as usize;
    if ends.len() != n || vessel_ids.len() != n || op_ids.len() != n {
        return Vec::new();
    }

    let n_ops = limit_hs.len().min(limit_wind.len());
    let s_len = series_hs.len().min(series_wind.len());

    let ok_day = |op: i32, d: i32| -> bool {
        if op < 0 {
            return true;
        }
        let op_u = op as usize;
        if op_u >= n_ops || s_len == 0 {
            return true;
        }
        let off = d - series_min_day;
        if off < 0 || (off as usize) >= s_len {
            return true;
        }
        let idx = off as usize;
        let lhs = limit_hs[op_u];
        let shs = series_hs[idx];
        if !lhs.is_nan() && !shs.is_nan() && shs > lhs {
            return false;
        }
        let lw = limit_wind[op_u];
        let sw = series_wind[idx];
        if !lw.is_nan() && !sw.is_nan() && sw > lw {
            return false;
        }
        true
    };

    let mut order: Vec<usize> = (0..n).collect();
    order.sort_unstable_by(|&a, &b| starts[a].cmp(&starts[b]).then_with(|| a.cmp(&b)));

    let mut out = vec![0i32; 1 + n * 5 + nv * 2];
    out[0] = -1;

    let mut carry = vec![0i32; nv];

    for &i in &order {
        let start = starts[i];
        let end = ends[i];
        let op = op_ids[i];
        let v_id = vessel_ids[i];

        let mut workable = 0i32;
        for d in start..end {
            if ok_day(op, d) {
                workable += 1;
            }
        }

        let c_val = if v_id >= 0 && (v_id as usize) < nv {
            carry[v_id as usize]
        } else {
            0
        };
        let start2 = start + c_val;
        let mut d = start2;
        let mut need = end - start;
        let mut lost = 0i32;
        while need > 0 {
            if ok_day(op, d) {
                need -= 1;
            } else {
                lost += 1;
                if lost > MAX_LOST {
                    out[0] = i as i32;
                    return out;
                }
            }
            d += 1;
        }
        let end2 = d;
        let delay = end2 - end;
        if v_id >= 0 && (v_id as usize) < nv {
            let vu = v_id as usize;
            if delay > carry[vu] {
                carry[vu] = delay;
            }
        }

        let base = 1 + i * 5;
        out[base] = workable;
        out[base + 1] = start2;
        out[base + 2] = end2;
        out[base + 3] = lost;
        out[base + 4] = delay;
    }

    let v_base = 1 + n * 5;
    for (i, &v_id) in vessel_ids.iter().enumerate().take(n) {
        if v_id >= 0 && (v_id as usize) < nv {
            let vu = v_id as usize;
            let a_base = 1 + i * 5;
            out[v_base + vu * 2] += out[a_base + 3];
            if out[a_base + 4] > out[v_base + vu * 2 + 1] {
                out[v_base + vu * 2 + 1] = out[a_base + 4];
            }
        }
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn simulates_downtime_and_vessel_carry() {
        // Two acts on vessel 0: [0, 3) and [3, 5). Storm on days 1 and 2 (Hs = 3.0 > 2.0).
        let starts = [0, 3];
        let ends = [3, 5];
        let vessels = [0, 0];
        let ops = [0, 0];
        let limit_hs = [2.0];
        let limit_wind = [f64::NAN];
        let series_hs = [1.0, 3.0, 3.0, 1.0, 1.0, 1.0, 1.0, 1.0];
        let series_wind = [f64::NAN; 8];

        let out = xlg_weather_downtime_typed(
            &starts,
            &ends,
            &vessels,
            &ops,
            &limit_hs,
            &limit_wind,
            0,
            &series_hs,
            &series_wind,
            1,
        );
        assert_eq!(out[0], -1);
        // act 0: workable=1, start2=0, end2=5, lost=2, delay=2
        assert_eq!(&out[1..6], &[1, 0, 5, 2, 2]);
        // act 1: workable=2, start2=5, end2=7, lost=0, delay=2
        assert_eq!(&out[6..11], &[2, 5, 7, 0, 2]);
        // vessel 0: lost=2, delay=2
        assert_eq!(&out[11..13], &[2, 2]);
    }
}
