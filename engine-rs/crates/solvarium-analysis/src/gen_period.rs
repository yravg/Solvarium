//! Wave 15: Intelligent Scheduling Period Map & Task Report kernels (`analysis/gen/period.ts`).
//!
//! Zero-JSON typed-slice kernels for:
//! - `gen_period_map_typed`: zone × period-column status matrix + baseline late flags & counts (`periodMap`)
//! - `gen_period_task_report_typed`: proportional working-day `cost`, `labour`, `qty` per period (`taskReport`)

/// Compute `periodMap` status codes and summary counts across `n_zones × n_cols`.
///
/// - `zone_act_off`: length `n_zones + 1` offsets into `act_s`, `act_f`, `base_s`, `base_f`
///   (`NaN` in `base_s`/`base_f` means the activity is absent from baseline)
/// - `col_to`: length `n_cols` period end day indices
/// - `has_base`: `0` or `1`
///
/// Status code per cell:
/// - `0` = `''` (no acts)
/// - `1` = `'not'`, `2` = `'progress'`, `3` = `'done'`
/// - `+4` bit if late vs baseline (e.g., `5` = `'not late'`, `6` = `'progress late'`)
///
/// Output layout: `[done_cnt, progress_cnt, not_cnt, late_cnt, cell_{0,0}, cell_{0,1}, ...]`.
#[allow(clippy::too_many_arguments)]
pub fn gen_period_map_typed(
    zone_act_off: &[u32],
    act_s: &[f64],
    act_f: &[f64],
    base_s: &[f64],
    base_f: &[f64],
    col_to: &[f64],
    has_base: u8,
) -> Vec<u32> {
    let nz = zone_act_off.len().saturating_sub(1);
    let nc = col_to.len();
    let check_base = has_base != 0;

    let mut done_cnt = 0u32;
    let mut prog_cnt = 0u32;
    let mut not_cnt = 0u32;
    let mut late_cnt = 0u32;
    let mut cells = Vec::with_capacity(nz * nc);

    for zi in 0..nz {
        let st = zone_act_off[zi] as usize;
        let en = (zone_act_off[zi + 1] as usize)
            .min(act_s.len())
            .min(act_f.len());
        for &end in col_to {
            if st >= en {
                cells.push(0);
                continue;
            }
            let mut all_done = true;
            let mut any_started = false;
            for k in st..en {
                let f = if act_f[k].is_finite() {
                    act_f[k]
                } else {
                    f64::INFINITY
                };
                let s = if act_s[k].is_finite() {
                    act_s[k]
                } else {
                    f64::INFINITY
                };
                if f > end {
                    all_done = false;
                }
                if s < end {
                    any_started = true;
                }
            }
            let code: u32 = if all_done {
                done_cnt += 1;
                3
            } else if any_started {
                prog_cnt += 1;
                2
            } else {
                not_cnt += 1;
                1
            };

            let mut final_code = code;
            if check_base {
                let mut b_count = 0usize;
                let mut b_all_done = true;
                let mut b_any_started = false;
                for k in st..en {
                    if k < base_s.len() && k < base_f.len() && base_s[k].is_finite() {
                        b_count += 1;
                        let bf = if base_f[k].is_finite() {
                            base_f[k]
                        } else {
                            f64::INFINITY
                        };
                        if bf > end {
                            b_all_done = false;
                        }
                        if base_s[k] < end {
                            b_any_started = true;
                        }
                    }
                }
                if b_count > 0 {
                    let b_code: u32 = if b_all_done {
                        3
                    } else if b_any_started {
                        2
                    } else {
                        1
                    };
                    if code < b_code {
                        late_cnt += 1;
                        final_code = code + 4;
                    }
                }
            }
            cells.push(final_code);
        }
    }

    let mut out = Vec::with_capacity(4 + cells.len());
    out.push(done_cnt);
    out.push(prog_cnt);
    out.push(not_cnt);
    out.push(late_cnt);
    out.extend_from_slice(&cells);
    out
}

/// Compute `taskReport` per-period `[cost, labour, qty]` using per-activity working-day counts.
///
/// - `col_from`, `col_to`: length `n_cols`
/// - `act_s`, `act_f`, `act_cost`, `act_qty`, `act_labour_rate`: length `n_acts`
/// - `act_cal`: length `n_acts` index into `cal_wd_off`
/// - `cal_wd_off`: length `n_cals + 1` offsets into `cal_idx_before`
///
/// Output layout: `3 * n_cols` values `[cost_0, labour_0, qty_0, ...]`.
#[allow(clippy::too_many_arguments)]
pub fn gen_period_task_report_typed(
    col_from: &[i32],
    col_to: &[i32],
    act_s: &[i32],
    act_f: &[i32],
    act_cost: &[f64],
    act_qty: &[f64],
    act_labour_rate: &[f64],
    act_cal: &[u32],
    cal_wd_off: &[u32],
    cal_idx_before: &[i32],
) -> Vec<f64> {
    let nc = col_from.len().min(col_to.len());
    let na = act_s
        .len()
        .min(act_f.len())
        .min(act_cost.len())
        .min(act_qty.len())
        .min(act_labour_rate.len())
        .min(act_cal.len());

    let wd_at = |cal_i: usize, t: i32| -> i32 {
        if cal_i + 1 >= cal_wd_off.len() {
            return t;
        }
        let st = cal_wd_off[cal_i] as usize;
        let en = (cal_wd_off[cal_i + 1] as usize).min(cal_idx_before.len());
        if st >= en {
            return t;
        }
        let len = en - st;
        let idx = if t < 0 {
            0
        } else if (t as usize) >= len {
            len - 1
        } else {
            t as usize
        };
        cal_idx_before[st + idx]
    };

    let mut out = Vec::with_capacity(nc * 3);
    for ci in 0..nc {
        let cf = col_from[ci];
        let ct = col_to[ci];
        let mut cost = 0.0;
        let mut labour = 0.0;
        let mut qty = 0.0;
        for ai in 0..na {
            let s = act_s[ai];
            let f = act_f[ai];
            let c_idx = act_cal[ai] as usize;
            let days = (wd_at(c_idx, f.min(ct)) - wd_at(c_idx, s.max(cf))) as f64;
            let dur = (wd_at(c_idx, f) - wd_at(c_idx, s)) as f64;
            if days <= 0.0 || !days.is_finite() || dur <= 0.0 || !dur.is_finite() {
                continue;
            }
            cost += act_cost[ai] * days / dur;
            qty += act_qty[ai] * days / dur;
            labour += act_labour_rate[ai] * days;
        }
        out.push(cost);
        out.push(labour);
        out.push(qty);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn period_map_and_task_report_work() {
        let pm = gen_period_map_typed(&[0, 1], &[5.0], &[15.0], &[0.0], &[10.0], &[10.0, 20.0], 1);
        // At end=10: cur=progress(2), base=done(3) -> progress late (6). At end=20: done(3), base=done(3) -> 3.
        assert_eq!(pm, vec![1, 1, 0, 1, 6, 3]);

        let idx: Vec<i32> = (0..30).collect();
        let tr = gen_period_task_report_typed(
            &[0, 10],
            &[10, 20],
            &[5],
            &[15],
            &[1000.0],
            &[200.0],
            &[4.0],
            &[0],
            &[0, 30],
            &idx,
        );
        assert_eq!(tr, vec![500.0, 20.0, 100.0, 500.0, 20.0, 100.0]);
    }
}
