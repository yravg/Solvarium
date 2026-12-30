//! XLG Standard DPR Core kernels (`app/src/analysis/xlg/stdCore.ts`).
//! Zero-JSON typed-array entry points for class rollups, op minutes, day check,
//! consumables ledger, and running to-date accumulations.

/// Roll up coded log minutes into the 6 charter classes (`OP, WX, SBO, SBC, BD, MD`) + total.
/// `cls_codes`: 0=OP, 1=WX, 2=SBO, 3=SBC, 4=BD, 5=MD, -1=unknown.
/// Returns 7 floats: `[OP_h, WX_h, SBO_h, SBC_h, BD_h, MD_h, total_h]` rounded to 2 decimals.
pub fn std_core_class_rollup_typed(cls_codes: &[i32], mins: &[f64]) -> Vec<f64> {
    let n = cls_codes.len().min(mins.len());
    let mut acc = [0.0_f64; 6];
    let mut total = 0.0_f64;
    for i in 0..n {
        let c = cls_codes[i];
        if (0..6).contains(&c) {
            let m = mins[i];
            acc[c as usize] += m;
            total += m;
        }
    }
    let round2 = |x: f64| ((x / 60.0) * 100.0).round() / 100.0;
    vec![
        round2(acc[0]),
        round2(acc[1]),
        round2(acc[2]),
        round2(acc[3]),
        round2(acc[4]),
        round2(acc[5]),
        round2(total),
    ]
}

/// Sum minutes of matching log rows clipped to `[win_from, win_to)` of the report day.
pub fn std_core_op_minutes_typed(
    matched: &[u8],
    from_min_day: &[f64],
    row_mins: &[f64],
    win_from: f64,
    win_to: f64,
) -> f64 {
    let n = matched.len().min(from_min_day.len()).min(row_mins.len());
    let mut total = 0.0_f64;
    for i in 0..n {
        if matched[i] == 0 {
            continue;
        }
        let a = from_min_day[i];
        let b = a + row_mins[i];
        let ov = b.min(win_to) - a.max(win_from);
        if ov > 0.0 {
            total += ov;
        }
    }
    total
}

/// 24.0 h per stream check with no gaps and no overlaps.
/// Returns `n_streams * 3` floats: `[min, gaps, overlaps]` per stream in stream_id order.
pub fn std_core_day_check_typed(
    stream_ids: &[u32],
    starts: &[f64],
    ends: &[f64],
    n_streams: u32,
) -> Vec<f64> {
    let ns = n_streams as usize;
    let n = stream_ids.len().min(starts.len()).min(ends.len());
    let mut buckets: Vec<Vec<(f64, f64)>> = vec![Vec::new(); ns];
    for i in 0..n {
        let sid = stream_ids[i] as usize;
        if sid < ns {
            buckets[sid].push((starts[i], ends[i]));
        }
    }
    let mut out = Vec::with_capacity(ns * 3);
    for iv in &mut buckets {
        iv.sort_by(|x, y| x.0.total_cmp(&y.0));
        let mut t = 0.0_f64;
        let mut gaps = 0.0_f64;
        let mut overlaps = 0.0_f64;
        let mut min = 0.0_f64;
        for &(a, b) in iv.iter() {
            if a > t {
                gaps += 1.0;
            }
            if a < t {
                overlaps += 1.0;
            }
            if b > t {
                t = b;
            }
            min += b - a;
        }
        if t < 1440.0 {
            gaps += 1.0;
        }
        out.push(min);
        out.push(gaps);
        out.push(overlaps);
    }
    out
}

/// Consumables ledger: `[rob, cover_or_nan]`.
pub fn std_core_ledger_typed(
    opening: f64,
    received: f64,
    transferred: f64,
    used: f64,
    last7: &[f64],
) -> Vec<f64> {
    let rob = opening + received - transferred - used;
    let mut sum = 0.0_f64;
    for &v in last7 {
        sum += v;
    }
    let cover = if sum > 0.0 {
        ((rob * (last7.len() as f64) / sum) * 10.0).round() / 10.0
    } else {
        f64::NAN
    };
    vec![rob, cover]
}

/// Running previous and to-date per key across days.
/// `values` is row-major `[day * n_keys + key]`.
/// Returns `n_days * n_keys * 3` floats: `[today, previous, to_date]` per cell.
pub fn std_core_to_date_typed(values: &[f64], n_days: u32, n_keys: u32) -> Vec<f64> {
    let nd = n_days as usize;
    let nk = n_keys as usize;
    let mut run = vec![0.0_f64; nk];
    let mut out = Vec::with_capacity(nd * nk * 3);
    for d in 0..nd {
        for (k, r) in run.iter_mut().enumerate().take(nk) {
            let idx = d * nk + k;
            let v = if idx < values.len() && values[idx].is_finite() {
                values[idx]
            } else {
                0.0
            };
            let prev = *r;
            let td = prev + v;
            *r = td;
            out.push(v);
            out.push(prev);
            out.push(td);
        }
    }
    out
}
