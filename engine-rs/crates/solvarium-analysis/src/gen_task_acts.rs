//! Intelligent Scheduling task-activities duration & cost batch (Wave 16: `analysis/gen/taskActs.ts`).
//!
//! Zero-JSON typed-array kernel computing task duration (`max`/`sum`/`off`) and `qtyCost`/`timeCost`/`total`.

/// Batch compute duration and cost for `n` tasks, each with CSR sub-activity rows.
///
/// - `task_off` (`n + 1`): CSR offsets into row slices
/// - `row_time_based`: 1 if time-based, 0 if quantity-based
/// - `row_qty`, `row_daily_output`, `row_crew`, `row_unit_cost`: per-row fields
/// - `task_mode`: `0=max, 1=sum, 2=off`
/// - `task_days`: fallback/given duration in days for cost calculation (when `use_computed_days == 0`)
/// - `use_computed_days`: 1 to use computed `days` (when valid) for `timeCost`, 0 to use `task_days[t]`
///
/// Returns `n * 5` `f64`s per task: `[raw (NaN if null), days (NaN if null), qty_cost, time_cost, total]`.
#[allow(clippy::too_many_arguments)]
pub fn gen_task_acts_batch_typed(
    task_off: &[u32],
    row_time_based: &[u8],
    row_qty: &[f64],
    row_daily_output: &[f64],
    row_crew: &[f64],
    row_unit_cost: &[f64],
    task_mode: &[u8],
    task_days: &[f64],
    use_computed_days: u8,
) -> Vec<f64> {
    let nt = task_off.len().saturating_sub(1);
    let mut out = Vec::with_capacity(nt * 5);
    for t in 0..nt {
        let s = task_off[t] as usize;
        let e = task_off[t + 1] as usize;
        let mode = task_mode[t];
        let mut has_dur = false;
        let mut raw = 0.0f64;

        if mode != 2 {
            for r in s..e {
                if row_time_based[r] != 0 {
                    continue;
                }
                let q = row_qty[r];
                let d_out = row_daily_output[r];
                if q > 0.0 && d_out > 0.0 {
                    let crew = if row_crew[r] > 0.0 {
                        row_crew[r].max(1.0)
                    } else {
                        1.0
                    };
                    let d = q / d_out / crew;
                    if !has_dur {
                        has_dur = true;
                        raw = d;
                    } else if mode == 1 {
                        raw += d;
                    } else if d > raw {
                        raw = d;
                    }
                }
            }
        }

        let (raw_out, days_out) = if has_dur {
            (raw, (raw - 1e-9).ceil().max(1.0))
        } else {
            (f64::NAN, f64::NAN)
        };

        let cost_days = if use_computed_days != 0 && days_out.is_finite() {
            days_out
        } else {
            task_days[t]
        };

        let mut qty_cost = 0.0;
        let mut time_cost = 0.0;
        for r in s..e {
            let uc = if row_unit_cost[r].is_finite() {
                row_unit_cost[r]
            } else {
                0.0
            };
            if row_time_based[r] != 0 {
                time_cost += uc * cost_days;
            } else {
                let q = if row_qty[r].is_finite() {
                    row_qty[r]
                } else {
                    0.0
                };
                qty_cost += q * uc;
            }
        }
        out.extend_from_slice(&[raw_out, days_out, qty_cost, time_cost, qty_cost + time_cost]);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn task_acts_duration_and_cost() {
        let out = gen_task_acts_batch_typed(
            &[0, 3],
            &[0, 0, 1],
            &[100.0, 60.0, 0.0],
            &[25.0, 30.0, 0.0],
            &[1.0, 1.0, 1.0],
            &[10.0, 20.0, 500.0],
            &[1], // sum
            &[6.0],
            1,
        );
        // raw = 4 + 2 = 6, days = 6, qtyCost = 1000 + 1200 = 2200, timeCost = 3000, total = 5200
        assert_eq!(out, vec![6.0, 6.0, 2200.0, 3000.0, 5200.0]);
    }
}
