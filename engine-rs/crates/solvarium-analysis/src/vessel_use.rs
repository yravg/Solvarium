//! XLG Vessel Utilisation (`vesselUse.ts`) & HLV Vessel Time (`hlvDash.ts`) kernels (Wave 9).
//!
//! Zero-JSON typed-array ports matching exact JS `Math.round` semantics.

#[inline]
fn js_round1(x: f64) -> f64 {
    (x * 10.0 + 0.5).floor() / 10.0
}

/// Compute per-vessel period and total utilisation statistics.
///
/// Inputs:
/// - `states_flat`: concatenated day states across all vessels (`0=work, 1=transit, 2=standby, 3=idle`)
/// - `vessel_lens`: number of days for each vessel
/// - `rates`: daily on-hire rate for each vessel
/// - `period`: days per reporting period (`>= 1`)
///
/// Output layout (`Vec<f64>`):
/// - First element: `n_periods as f64`
/// - For each vessel (`0..vessel_lens.len()`):
///   - `n_periods` blocks of 9 `f64`s: `[work, transit, standby, idle, days, pct_w, pct_t, pct_sb, pct_id]`
///   - 1 total block of 12 `f64`s: `[work, transit, standby, idle, days, pct_w, pct_t, pct_sb, pct_id, on_hire, work_pct, cost]`
pub fn vessel_utilisation_typed(
    states_flat: &[u8],
    vessel_lens: &[u32],
    rates: &[f64],
    period: u32,
) -> Vec<f64> {
    let p = period.max(1) as usize;
    let max_days = vessel_lens.iter().copied().max().unwrap_or(0) as usize;
    let n_periods = if max_days == 0 {
        0
    } else {
        max_days.div_ceil(p)
    };
    let n_vessels = vessel_lens.len().min(rates.len());

    let mut out = Vec::with_capacity(1 + n_vessels * (n_periods * 9 + 12));
    out.push(n_periods as f64);

    let mut offset = 0usize;
    for v in 0..n_vessels {
        let len = vessel_lens[v] as usize;
        let end = (offset + len).min(states_flat.len());
        let days = if offset < end {
            &states_flat[offset..end]
        } else {
            &[]
        };
        offset += len;

        let mut first_work: isize = -1;
        let mut last_work: isize = -1;
        for (i, &s) in days.iter().enumerate() {
            if s == 0 {
                if first_work < 0 {
                    first_work = i as isize;
                }
                last_work = i as isize;
            }
        }

        let eff_state = |i: usize, raw: u8| -> usize {
            if raw != 3 {
                (raw as usize).min(3)
            } else if first_work >= 0 && (i as isize) > first_work && (i as isize) < last_work {
                2 // standby between first and last work day
            } else {
                3 // idle
            }
        };

        // Per-period buckets
        for pi in 0..n_periods {
            let lo = pi * p;
            let hi = (lo + p).min(days.len());
            let mut c = [0u32; 4];
            if lo < hi {
                for (i, &raw) in days.iter().enumerate().take(hi).skip(lo) {
                    c[eff_state(i, raw)] += 1;
                }
            }
            let d = c[0] + c[1] + c[2] + c[3];
            let df = d as f64;
            out.push(c[0] as f64);
            out.push(c[1] as f64);
            out.push(c[2] as f64);
            out.push(c[3] as f64);
            out.push(df);
            for &cnt in &c {
                out.push(if d > 0 {
                    js_round1(100.0 * cnt as f64 / df)
                } else {
                    0.0
                });
            }
        }

        // Totals across full track
        let mut tot = [0u32; 4];
        for (i, &raw) in days.iter().enumerate() {
            tot[eff_state(i, raw)] += 1;
        }
        let td = days.len() as u32;
        let tdf = td as f64;
        let on_hire = tot[0] + tot[1] + tot[2];
        let work_pct = if on_hire > 0 {
            js_round1(100.0 * tot[0] as f64 / on_hire as f64)
        } else {
            0.0
        };
        let cost = on_hire as f64 * rates[v];

        out.push(tot[0] as f64);
        out.push(tot[1] as f64);
        out.push(tot[2] as f64);
        out.push(tot[3] as f64);
        out.push(tdf);
        for &cnt in &tot {
            out.push(if td > 0 {
                js_round1(100.0 * cnt as f64 / tdf)
            } else {
                0.0
            });
        }
        out.push(on_hire as f64);
        out.push(work_pct);
        out.push(cost);
    }

    out
}

/// Compute HLV vessel time breakdown across the 7 standard classes (`hlvDash.ts`).
///
/// Class indices `0..7`:
/// `0=Productive, 1=Transit, 2=Standby Operator, 3=Standby Contractor, 4=WOW, 5=Equipment, 6=Mob / Demob`.
///
/// Returns 24 `f64`s:
/// - For each class `0..7`: `[to_date_h, pct, last24_h]` (21 values)
/// - `[total_h, last24_total_h, utilisation_pct]` (3 values)
pub fn hlv_vessel_time_typed(
    cls_ids: &[u8],
    starts: &[f64],
    ends: &[f64],
    cutoff: f64,
) -> Vec<f64> {
    let n = cls_ids.len().min(starts.len()).min(ends.len());
    let mut to_date = [0.0f64; 7];
    let mut last24 = [0.0f64; 7];
    let day_start = cutoff - 1440.0;

    for i in 0..n {
        let c = cls_ids[i] as usize;
        if c >= 7 {
            continue;
        }
        let s = starts[i];
        let e = ends[i];
        let clip_td = (e.min(cutoff) - s).max(0.0);
        let clip_24 = (e.min(cutoff) - s.max(day_start)).max(0.0);
        to_date[c] += clip_td;
        last24[c] += clip_24;
    }

    let total: f64 = to_date.iter().sum();
    let t24: f64 = last24.iter().sum();

    let mut out = Vec::with_capacity(24);
    for c in 0..7 {
        out.push(js_round1(to_date[c] / 60.0));
        out.push(if total != 0.0 {
            js_round1(100.0 * to_date[c] / total)
        } else {
            0.0
        });
        out.push(js_round1(last24[c] / 60.0));
    }
    out.push(js_round1(total / 60.0));
    out.push(js_round1(t24 / 60.0));
    out.push(if total != 0.0 {
        js_round1(100.0 * to_date[0] / total)
    } else {
        0.0
    });
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vessel_utilisation_reclassifies_middle_idle_as_standby() {
        // 1 vessel, 5 days: idle, work, idle (-> standby), work, idle
        let states = [3u8, 0, 3, 0, 3];
        let lens = [5u32];
        let rates = [1000.0];
        let out = vessel_utilisation_typed(&states, &lens, &rates, 5);
        assert_eq!(out[0], 1.0); // 1 period
        // Period 0: work=2, transit=0, standby=1, idle=2, days=5
        assert_eq!(&out[1..6], &[2.0, 0.0, 1.0, 2.0, 5.0]);
        // Total block starts at 1 + 9 = 10
        assert_eq!(out[19], 3.0); // onHire = 2 + 0 + 1
        assert_eq!(out[20], 66.7); // workPct = round(200/3, 1)
        assert_eq!(out[21], 3000.0); // cost
    }

    #[test]
    fn hlv_vessel_time_clips_to_cutoff_and_last24() {
        let cls = [0u8, 4];
        let starts = [0.0, 1200.0];
        let ends = [1200.0, 1800.0];
        let out = hlv_vessel_time_typed(&cls, &starts, &ends, 1440.0);
        assert_eq!(out.len(), 24);
        assert_eq!(out[0], 20.0); // Productive toDate = 1200/60
        assert_eq!(out[21], 24.0); // total = 1440/60
        assert_eq!(out[22], 24.0); // last24 = 1440/60
        assert_eq!(out[23], 83.3); // utilisation = 1200/1440 * 100
    }
}
