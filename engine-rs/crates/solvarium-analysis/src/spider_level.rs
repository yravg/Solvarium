//! Wave 15: Spider Levelling duration-stretch & usage-bucket kernels (`analysis/parity/spiderLevel.js`).
//!
//! Zero-JSON typed-slice kernels for:
//! - `spider_level_stretch_durations_typed`: L-11 `stretchDurations` variable-load duration extension

/// Compute `stretchDurations(net, base, res)` across all tasks in one typed pass.
///
/// - `base_dur`, `cur_dur`: length `n_tasks`
/// - `asg_off`: length `n_tasks + 1` offsets into `a_units`, `a_min`, `step_off`
/// - `step_off`: length `n_asg + 1` offsets into `step_s`, `step_f`, `step_u`
///
/// Returns length `n_tasks`: new lengthened duration (`> base_dur[i]`), or `-1.0` when unchanged.
#[allow(clippy::too_many_arguments)]
pub fn spider_level_stretch_durations_typed(
    base_dur: &[f64],
    cur_dur: &[f64],
    unit: f64,
    asg_off: &[u32],
    a_units: &[f64],
    a_min: &[f64],
    step_off: &[u32],
    step_s: &[f64],
    step_f: &[f64],
    step_u: &[f64],
) -> Vec<f64> {
    let n = base_dur
        .len()
        .min(cur_dur.len())
        .min(asg_off.len().saturating_sub(1));
    let mut out = vec![-1.0; n];

    for i in 0..n {
        let mut nd = 0.0f64;
        let a_st = asg_off[i] as usize;
        let a_en = (asg_off[i + 1] as usize)
            .min(a_units.len())
            .min(a_min.len())
            .min(step_off.len().saturating_sub(1));
        for ai in a_st..a_en {
            let s_st = step_off[ai] as usize;
            let s_en = (step_off[ai + 1] as usize)
                .min(step_s.len())
                .min(step_f.len())
                .min(step_u.len());
            if s_st >= s_en || a_min[ai] <= 0.0 || !a_min[ai].is_finite() {
                continue;
            }
            let planned = base_dur[i] * unit * a_units[ai];
            let mut worked = 0.0;
            for si in s_st..s_en {
                worked += (step_f[si] - step_s[si]) * step_u[si];
            }
            let tail = step_u[s_en - 1];
            let d = if (planned - worked).abs() < tail * unit {
                cur_dur[i]
            } else {
                (cur_dur[i] + (planned - worked) / (tail * unit)).round()
            };
            let max_d = (base_dur[i] * a_units[ai] / a_min[ai] + 1e-9).floor();
            nd = nd.max(d.min(max_d));
        }
        if nd > base_dur[i] {
            out[i] = nd;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stretch_durations_extends_underworked_task() {
        // base_dur=10, unit=1000, a_units=2.0, a_min=1.0 -> planned=20000
        // worked = 10000 * 1.0 = 10000, tail = 1.0 -> d = round(10 + 10000/1000) = 20, max_d = 20
        let out = spider_level_stretch_durations_typed(
            &[10.0, 10.0],
            &[10.0, 10.0],
            1000.0,
            &[0, 1, 1],
            &[2.0],
            &[1.0],
            &[0, 1],
            &[0.0],
            &[10000.0],
            &[1.0],
        );
        assert_eq!(out, vec![20.0, -1.0]);
    }
}
