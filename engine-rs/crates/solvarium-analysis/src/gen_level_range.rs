//! Intelligent Scheduling resource usage & peak scanner (Wave 16: `analysis/gen/levelRange.ts`).
//!
//! Zero-JSON typed-array kernel computing per-resource peak usage and first overload in `[from, to)`.

/// Compute peak usage for each resource in `[from, to)` and find the first non-skipped overload.
///
/// - `from`, `to`: integer day range `[from, to)`
/// - `act_s[i]`, `act_f[i]`: activity start/finish days (`n_acts`)
/// - `act_cal[i]`: calendar index (`0..n_cals`), or `u32::MAX` for always-working
/// - `cal_off` (`n_cals + 1`), `cal_is_work`: CSR of calendar working-day flags (indexed by day `t`)
/// - `n_res`: number of tracked resources
/// - `req_flat`: row-major `n_acts * n_res` resource demand
/// - `limits`: length `n_res` capacity limits
/// - `skip_grid`: optional row-major `(to - from) * n_res` skip flags (empty if none)
///
/// Returns `n_res + 4` `f64`s:
/// - `[peak_0, ..., peak_{n_res-1}, hit_found (0|1), hit_t, hit_rid, hit_excess]`.
#[allow(clippy::too_many_arguments)]
pub fn gen_level_range_peaks_typed(
    from: i32,
    to: i32,
    act_s: &[i32],
    act_f: &[i32],
    act_cal: &[u32],
    cal_off: &[u32],
    cal_is_work: &[u8],
    n_res: u32,
    req_flat: &[f64],
    limits: &[f64],
    skip_grid: &[u8],
) -> Vec<f64> {
    let nr = n_res as usize;
    let na = act_s.len();
    let n_cals = cal_off.len().saturating_sub(1);
    let mut peaks = vec![0.0f64; nr];
    let mut hit_found = 0.0f64;
    let mut hit_t = -1.0f64;
    let mut hit_rid = -1.0f64;
    let mut hit_excess = 0.0f64;

    if to > from && nr > 0 {
        let mut day_u = vec![0.0f64; nr];
        let has_skip = skip_grid.len() >= ((to - from) as usize) * nr;
        for t in from..to {
            day_u.fill(0.0);
            for a in 0..na {
                if act_s[a] <= t && t < act_f[a] {
                    let ci = act_cal[a] as usize;
                    let works = if ci < n_cals {
                        let cs = cal_off[ci] as usize;
                        let ce = cal_off[ci + 1] as usize;
                        if t >= 0 && cs + (t as usize) < ce {
                            cal_is_work[cs + (t as usize)] != 0
                        } else {
                            false
                        }
                    } else {
                        true
                    };
                    if works {
                        let base = a * nr;
                        for r in 0..nr {
                            day_u[r] += req_flat[base + r];
                        }
                    }
                }
            }
            let day_idx = (t - from) as usize;
            for r in 0..nr {
                let u = day_u[r];
                if u > peaks[r] {
                    peaks[r] = u;
                }
                if hit_found == 0.0 && u > limits[r] {
                    let skipped = has_skip && skip_grid[day_idx * nr + r] != 0;
                    if !skipped {
                        hit_found = 1.0;
                        hit_t = t as f64;
                        hit_rid = r as f64;
                        hit_excess = u - limits[r];
                    }
                }
            }
        }
    }

    let mut out = Vec::with_capacity(nr + 4);
    out.extend_from_slice(&peaks);
    out.push(hit_found);
    out.push(hit_t);
    out.push(hit_rid);
    out.push(hit_excess);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn peaks_and_first_overload() {
        let out = gen_level_range_peaks_typed(
            0,
            5,
            &[0, 1],
            &[4, 3],
            &[u32::MAX, u32::MAX],
            &[0],
            &[],
            1,
            &[2.0, 3.0],
            &[4.0],
            &[],
        );
        assert_eq!(out, vec![5.0, 1.0, 1.0, 0.0, 1.0]);
    }
}
