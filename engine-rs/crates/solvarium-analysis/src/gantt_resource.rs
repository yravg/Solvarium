use crate::cd_rules::{civil_from_days, days_from_civil};

const DAY_MS: f64 = 86_400_000.0;

pub fn gantt_daily_sum_series_typed(
    usage_flat: &[f64],
    n_res: u32,
    win: u32,
    is_hours: u8,
) -> Vec<f64> {
    let w = win as usize;
    let nr = n_res as usize;
    let scale = if is_hours != 0 { 8.0 } else { 1.0 };
    let mut out = vec![0.0_f64; w];
    for r in 0..nr {
        let base = r * w;
        if base + w > usage_flat.len() {
            break;
        }
        for t in 0..w {
            out[t] += usage_flat[base + t] * scale;
        }
    }
    out
}

pub fn gantt_bucketize_typed(
    series: &[f64],
    cap: f64,
    bucket_mode: u8,
    day0_ms: f64,
    is_hours: u8,
) -> Vec<f64> {
    let n = series.len();
    let mut out = Vec::new();
    let mut t = 0_usize;
    while t < n {
        let mut t1 = match bucket_mode {
            1 => (t + 7).min(n),
            2 => {
                let day_num = ((day0_ms + (t as f64) * DAY_MS) / DAY_MS).floor() as i32;
                let (y, m, _) = civil_from_days(day_num);
                let (ny, nm) = if m == 12 { (y + 1, 1) } else { (y, m + 1) };
                let next_ms = (days_from_civil(ny, nm, 1) as f64) * DAY_MS;
                let next_t = ((next_ms - day0_ms) / DAY_MS + 0.5).floor() as isize;
                (next_t.max(0) as usize).min(n)
            }
            _ => (t + 1).min(n),
        };
        if t1 <= t {
            t1 = t + 1;
        }
        let mut v = 0.0_f64;
        if is_hours != 0 {
            for &val in &series[t..t1] {
                v += val;
            }
        } else {
            for &val in &series[t..t1] {
                if val > v {
                    v = val;
                }
            }
        }
        let c = if is_hours != 0 {
            cap * ((t1 - t) as f64) * 8.0
        } else {
            cap
        };
        out.push(t as f64);
        out.push(t1 as f64);
        out.push(v);
        out.push(c);
        out.push(if v > c { 1.0 } else { 0.0 });
        t = t1;
    }
    out
}

#[allow(clippy::too_many_arguments)]
pub fn gantt_departments_typed(
    res_dept_ids: &[u32],
    res_rates: &[f64],
    n_depts: u32,
    act_durs: &[f64],
    act_hpds: &[f64],
    act_starts: &[f64],
    act_finishes: &[f64],
    req_act_ids: &[u32],
    req_res_ids: &[u32],
    req_units: &[f64],
) -> Vec<f64> {
    let nd = n_depts as usize;
    let mut qty = vec![0.0_f64; nd];
    let mut dur = vec![0.0_f64; nd];
    let mut cost = vec![0.0_f64; nd];
    let mut first = vec![f64::INFINITY; nd];
    let mut last = vec![f64::NEG_INFINITY; nd];
    let mut total_hours = 0.0_f64;

    for k in 0..req_act_ids.len() {
        let ai = req_act_ids[k] as usize;
        let ri = req_res_ids[k] as usize;
        let u = req_units[k];
        if ai >= act_durs.len() || ri >= res_dept_ids.len() {
            continue;
        }
        let adur = act_durs[ai];
        let s = act_starts[ai];
        if adur <= 0.0 || !adur.is_finite() || !s.is_finite() {
            continue;
        }
        let hpd = act_hpds[ai];
        total_hours += u * adur * hpd;
        if u <= 0.0 || !u.is_finite() {
            continue;
        }
        let di = res_dept_ids[ri] as usize;
        if di >= nd {
            continue;
        }
        let q = u * adur * hpd;
        qty[di] += q;
        dur[di] += adur;
        cost[di] += q * (res_rates[ri] / hpd);
        if s < first[di] {
            first[di] = s;
        }
        let f = act_finishes[ai];
        if f > last[di] {
            last[di] = f;
        }
    }

    let mut out = Vec::with_capacity(nd * 5 + 1);
    for d in 0..nd {
        out.push(qty[d]);
        out.push(dur[d]);
        out.push(cost[d]);
        out.push(if first[d].is_finite() {
            first[d]
        } else {
            f64::NAN
        });
        out.push(if last[d].is_finite() {
            last[d]
        } else {
            f64::NAN
        });
    }
    out.push(total_hours);
    out
}

pub fn gantt_eva_panel_typed(
    act_starts: &[f64],
    act_finishes: &[f64],
    act_bacs: &[f64],
    act_pcts: &[f64],
    data_date: i32,
    makespan: f64,
) -> Vec<f64> {
    let n = (makespan.ceil() as usize) + 1;
    let m = act_starts.len();
    let mut out = Vec::with_capacity((n + 1) + 2);
    let mut ev = 0.0_f64;
    for i in 0..m {
        ev += act_bacs[i] * (act_pcts[i] / 100.0);
    }
    let mut pv_dd = 0.0_f64;
    let dd_clamped = (data_date.max(0) as usize).min(n);

    for t in 0..=n {
        let tf = t as f64;
        let mut v = 0.0_f64;
        for i in 0..m {
            let s = act_starts[i];
            let f = act_finishes[i];
            let frac = if tf <= s {
                0.0
            } else if tf >= f || f <= s {
                1.0
            } else {
                (tf - s) / (f - s)
            };
            v += act_bacs[i] * frac;
        }
        if t == dd_clamped {
            pv_dd = v;
        }
        out.push(v);
    }
    let spi = if pv_dd > 0.0 && data_date > 0 {
        ((ev / pv_dd) * 100.0 + 0.5).floor() / 100.0
    } else {
        f64::NAN
    };
    out.push(ev);
    out.push(spi);
    out
}
