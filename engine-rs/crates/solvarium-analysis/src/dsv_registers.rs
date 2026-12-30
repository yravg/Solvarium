#[inline]
fn js_round(x: f64) -> f64 {
    (x + 0.5).floor()
}

pub fn dsv_spool_status_typed(
    spool_kinds: &[u8],
    step_spool_ids: &[i32],
    step_weights: &[f64],
    step_prog14: &[f64],
    step_afinish: &[f64],
    step_ffinish: &[f64],
    n_spools: u32,
) -> Vec<f64> {
    let ns = n_spools as usize;
    let mut cnt = vec![0_u32; ns];
    let mut w_sum = vec![0.0_f64; ns];
    let mut wp_sum = vec![0.0_f64; ns];
    let mut max_a = vec![f64::NEG_INFINITY; ns];
    let mut max_f = vec![f64::NEG_INFINITY; ns];

    for k in 0..step_spool_ids.len() {
        let sid = step_spool_ids[k];
        if sid < 0 || (sid as usize) >= ns {
            continue;
        }
        let i = sid as usize;
        cnt[i] += 1;
        w_sum[i] += step_weights[k];
        wp_sum[i] += step_weights[k] * step_prog14[k];
        let af = step_afinish[k];
        if af.is_finite() && af > max_a[i] {
            max_a[i] = af;
        }
        let ff = step_ffinish[k];
        if ff.is_finite() && ff > max_f[i] {
            max_f[i] = ff;
        }
    }

    let mut out = Vec::with_capacity(ns * 3);
    for i in 0..ns {
        if cnt[i] == 0 {
            out.push(0.0);
            out.push(f64::NAN);
            out.push(f64::NAN);
            continue;
        }
        let pct = js_round((wp_sum[i] / w_sum[i]) * 10.0) / 10.0;
        let done = pct >= 100.0;
        let date = if done { max_a[i] } else { max_f[i] };
        let status = if spool_kinds[i] == 1 {
            if done {
                4.0
            } else if pct > 0.0 {
                5.0
            } else {
                3.0
            }
        } else if done {
            1.0
        } else if pct > 0.0 {
            2.0
        } else {
            3.0
        };
        out.push(status);
        out.push(pct);
        out.push(if date.is_finite() { date } else { f64::NAN });
    }
    out
}

pub fn dsv_tiein_counts_typed(
    spool_kinds: &[u8],
    line_ids: &[u32],
    up_gsk: &[u8],
    up_to_kind: &[u8],
    down_gsk: &[u8],
    down_to_kind: &[u8],
    n_lines: u32,
) -> Vec<u32> {
    let nl = n_lines as usize;
    let mut total = 0_u32;
    let mut new_flanges = 0_u32;
    let mut existing = 0_u32;
    let mut r70 = 0_u32;
    let mut r71 = 0_u32;
    let mut check = 0_u32;
    let mut risers = 0_u32;
    let mut plems = 0_u32;
    let mut by_line = vec![0_u32; nl];

    for i in 0..spool_kinds.len() {
        if spool_kinds[i] != 0 {
            continue;
        }
        let lid = line_ids[i] as usize;
        for (g, k) in [(up_gsk[i], up_to_kind[i]), (down_gsk[i], down_to_kind[i])] {
            if g == 0 {
                continue;
            }
            total += 1;
            match g {
                1 => r70 += 1,
                2 => r71 += 1,
                _ => check += 1,
            }
            if lid < nl {
                by_line[lid] += 1;
            }
            if k == 3 {
                existing += 1;
            } else {
                new_flanges += 1;
            }
            if k == 1 {
                risers += 1;
            }
            if k == 2 {
                plems += 1;
            }
        }
    }
    let mut out = Vec::with_capacity(8 + nl);
    out.extend_from_slice(&[total, new_flanges, existing, r70, r71, check, risers, plems]);
    out.extend_from_slice(&by_line);
    out
}

pub fn dsv_lift_check_typed(spool_kinds: &[u8], dry_weights: &[f64], swl: f64) -> Vec<f64> {
    let mut heaviest_idx: i64 = -1;
    let mut max_dry = f64::NEG_INFINITY;
    for i in 0..spool_kinds.len() {
        if spool_kinds[i] == 0
            && dry_weights[i].is_finite()
            && (heaviest_idx < 0 || dry_weights[i] > max_dry)
        {
            heaviest_idx = i as i64;
            max_dry = dry_weights[i];
        }
    }
    if heaviest_idx < 0 {
        vec![-1.0, f64::NAN, f64::NAN]
    } else {
        vec![
            heaviest_idx as f64,
            max_dry,
            js_round((max_dry / swl) * 100.0),
        ]
    }
}

pub fn dsv_punch_summary_typed(closed_flags: &[u8], due_dates: &[f64], due_by: f64) -> Vec<u32> {
    let mut open = 0_u32;
    let mut due_idx = Vec::new();
    for i in 0..closed_flags.len() {
        if closed_flags[i] == 0 {
            open += 1;
            if due_dates[i].is_finite() && due_dates[i] <= due_by {
                due_idx.push(i as u32);
            }
        }
    }
    let closed = (closed_flags.len() as u32) - open;
    let mut out = Vec::with_capacity(3 + due_idx.len());
    out.push(open);
    out.push(closed);
    out.push(due_idx.len() as u32);
    out.extend_from_slice(&due_idx);
    out
}
