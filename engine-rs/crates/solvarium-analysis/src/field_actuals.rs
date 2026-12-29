#[inline]
fn js_round(x: f64) -> f64 {
    (x + 0.5).floor()
}

pub fn field_actuals_from_log_typed(
    row_act_ids: &[i32],
    row_starts: &[f64],
    row_ends: &[f64],
    row_is_op: &[u8],
    plan_hours: &[f64],
    has_cutoff: u8,
    cutoff: f64,
) -> Vec<f64> {
    let na = plan_hours.len();
    let mut has_any = vec![false; na];
    let mut min_start = vec![f64::INFINITY; na];
    let mut max_end = vec![f64::NEG_INFINITY; na];
    let mut op_mins = vec![0.0_f64; na];

    for i in 0..row_act_ids.len() {
        let aid = row_act_ids[i];
        if aid < 0 || (aid as usize) >= na {
            continue;
        }
        let s = row_starts[i];
        if has_cutoff != 0 && s >= cutoff {
            continue;
        }
        let a = aid as usize;
        let e = row_ends[i];
        has_any[a] = true;
        if s < min_start[a] {
            min_start[a] = s;
        }
        if e > max_end[a] {
            max_end[a] = e;
        }
        if row_is_op[i] != 0 {
            op_mins[a] += e - s;
        }
    }

    let mut out = Vec::with_capacity(na * 5);
    for a in 0..na {
        if !has_any[a] {
            out.push(f64::NAN);
            out.push(f64::NAN);
            out.push(0.0);
            out.push(plan_hours[a]);
            out.push(0.0);
            continue;
        }
        let done = op_mins[a] / 60.0;
        let prog = (js_round((done / plan_hours[a]) * 100.0) / 100.0).min(1.0);
        let fin = if prog >= 1.0 { max_end[a] } else { f64::NAN };
        let rem = (js_round((plan_hours[a] - done) * 100.0) / 100.0).max(0.0);
        let st = if prog >= 1.0 { 2.0 } else { 1.0 };
        out.push(min_start[a]);
        out.push(fin);
        out.push(prog);
        out.push(rem);
        out.push(st);
    }
    out
}

#[allow(clippy::too_many_arguments)]
pub fn field_forecast_rerun_typed(
    finish_min: f64,
    row_confirmed: &[u8],
    row_is_op: &[u8],
    row_rework: &[u8],
    row_starts: &[f64],
    row_ends: &[f64],
    row_until_min: &[f64],
    has_buffer: u8,
    buffer_rem_h: f64,
    open_off_path: &[u8],
) -> Vec<f64> {
    let mut lines: Vec<(f64, f64)> = Vec::new();
    let mut sum_h = 0.0_f64;

    for i in 0..row_starts.len() {
        if row_confirmed[i] == 0 {
            continue;
        }
        if row_is_op[i] != 0 && row_rework[i] == 0 {
            continue;
        }
        let mut mins = row_ends[i] - row_starts[i];
        let u = row_until_min[i];
        if u.is_finite() {
            let mut t = (row_ends[i] / 1440.0).floor() * 1440.0 + u;
            if t < row_ends[i] {
                t += 1440.0;
            }
            mins += t - row_ends[i];
        }
        let h = js_round(mins / 6.0) / 10.0;
        sum_h += h;
        lines.push((i as f64, h));
    }

    let buf_h = if has_buffer != 0 {
        -buffer_rem_h.min(sum_h)
    } else {
        0.0
    };
    let delta_h = js_round((sum_h + buf_h) * 10.0) / 10.0;
    let after_min = finish_min + js_round(delta_h * 60.0);

    let mut shifted = 0.0_f64;
    let mut stay = 0.0_f64;
    for &op in open_off_path {
        if op != 0 {
            stay += 1.0;
        } else {
            shifted += 1.0;
        }
    }

    let mut out = Vec::with_capacity(6 + lines.len() * 2);
    out.push(after_min);
    out.push(delta_h);
    out.push(buf_h);
    out.push(shifted);
    out.push(stay);
    out.push(lines.len() as f64);
    for (idx, h) in lines {
        out.push(idx);
        out.push(h);
    }
    out
}

pub fn field_in_window_typed(
    confirmed: &[u8],
    day_nos: &[i32],
    from_day: i32,
    to_day: i32,
) -> Vec<u8> {
    let mut out = Vec::with_capacity(day_nos.len());
    for i in 0..day_nos.len() {
        let d = day_nos[i];
        if d >= from_day && d < to_day {
            out.push(if confirmed[i] != 0 { 1 } else { 2 });
        } else {
            out.push(0);
        }
    }
    out
}
