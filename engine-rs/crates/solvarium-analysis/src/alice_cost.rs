//! ALICE resource cost & utilization report kernel (Wave 9).
//!
//! Mirrors `app/src/analysis/alice/costReport.ts` (`costReport`) and
//! `app/src/engine/engine.js` (`computeCosts` idle calculation) using zero-JSON
//! typed arrays for exact parity and fast batch evaluation.

/// Compute per-resource `[busyUnitDays, direct, idle, utilization]` over `0..=makespan`.
///
/// Layout:
/// - `usage_flat`: `num_res * (makespan + 1)` daily usage values (row-major by resource)
/// - `is_work`: `>= makespan + 1` working-day flags (`0` non-work, non-zero working)
/// - `rates`: per-resource daily rate (`num_res`)
/// - `caps`: per-resource capacity (`num_res`)
/// - Returns `Vec<f64>` of length `num_res * 4`:
///   `[busy_unit_days, direct_cost, idle_cost, utilization]` per resource.
pub fn alice_cost_report_typed(
    usage_flat: &[f64],
    is_work: &[u8],
    rates: &[f64],
    caps: &[f64],
    makespan: u32,
) -> Vec<f64> {
    let num_res = rates.len().min(caps.len());
    let stride = makespan as usize + 1;
    let mut out = Vec::with_capacity(num_res * 4);

    for r in 0..num_res {
        let base = r * stride;
        let row_end = (base + stride).min(usage_flat.len());
        let row = if base < row_end {
            &usage_flat[base..row_end]
        } else {
            &[]
        };

        let mut busy = 0.0f64;
        let mut first: isize = -1;
        let mut last: usize = 0;
        let mut peak = 0.0f64;

        for (t, &u) in row.iter().enumerate() {
            if u > 0.0 {
                busy += u;
                if first < 0 {
                    first = t as isize;
                }
                last = t;
                if u > peak {
                    peak = u;
                }
            }
        }

        let mut span: usize = 0;
        let mut idle_ud = 0.0f64;
        if first >= 0 {
            let start = first as usize;
            let end = last.min(row.len().saturating_sub(1));
            for (t, &u) in row.iter().enumerate().take(end + 1).skip(start) {
                if t < is_work.len() && is_work[t] != 0 {
                    span += 1;
                    let diff = peak - u;
                    if diff > 0.0 {
                        idle_ud += diff;
                    }
                }
            }
        }

        let rate = rates[r];
        let cap = caps[r];
        let direct = busy * rate;
        let idle = idle_ud * rate;
        let utilization = if span > 0 && cap > 0.0 {
            (busy / (cap * span as f64)).min(1.0)
        } else {
            0.0
        };

        out.push(busy);
        out.push(direct);
        out.push(idle);
        out.push(utilization);
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn alice_cost_report_matches_reference() {
        // 2 resources, makespan = 5 (6 days: t=0..5), day 5 non-work
        let is_work = [1u8, 1, 1, 1, 1, 0];
        let usage = [
            // R0: active t=1..=4, peak=4, busy=2+4+1+3=10, span=4, idle=(2+0+3+1)=6
            0.0, 2.0, 4.0, 1.0, 3.0, 0.0,
            // R1: unused
            0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
        ];
        let rates = [100.0, 250.0];
        let caps = [5.0, 2.0];
        let out = alice_cost_report_typed(&usage, &is_work, &rates, &caps, 5);
        assert_eq!(out.len(), 8);
        assert_eq!(out[0], 10.0);
        assert_eq!(out[1], 1000.0);
        assert_eq!(out[2], 600.0);
        assert!((out[3] - 0.5).abs() < 1e-12);
        assert_eq!(&out[4..8], &[0.0, 0.0, 0.0, 0.0]);
    }
}
