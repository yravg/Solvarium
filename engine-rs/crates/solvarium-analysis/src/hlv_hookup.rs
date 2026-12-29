#[inline]
fn round0(x: f64) -> f64 {
    (x + 0.5).floor()
}

pub fn hlv_hookup_counts_typed(done_flags: &[u8]) -> Vec<f64> {
    let total = done_flags.len();
    let mut done = 0_usize;
    for &f in done_flags {
        if f != 0 {
            done += 1;
        }
    }
    let pct = if total > 0 {
        round0((100.0 * (done as f64)) / (total as f64))
    } else {
        0.0
    };
    vec![done as f64, total as f64, pct]
}

pub fn hlv_hookup_delays_typed(targets: &[f64], done_flags: &[u8], cutoff_day: f64) -> Vec<f64> {
    let mut out = Vec::new();
    for i in 0..targets.len() {
        if done_flags[i] == 0 && targets[i].is_finite() && targets[i] < cutoff_day {
            out.push(i as f64);
            out.push(cutoff_day - targets[i]);
        }
    }
    out
}

pub fn hlv_hookup_step_plan_typed(
    targets: &[f64],
    done_flags: &[u8],
    cutoff_day: f64,
    days: f64,
) -> Vec<f64> {
    let mut out = Vec::new();
    for i in 0..targets.len() {
        if done_flags[i] != 0 || !targets[i].is_finite() {
            continue;
        }
        let t = targets[i];
        let day = t.max(cutoff_day) - cutoff_day + 1.0;
        if day <= days {
            let late = if t < cutoff_day { 1.0 } else { 0.0 };
            let delay = if t < cutoff_day { cutoff_day - t } else { 0.0 };
            out.push(i as f64);
            out.push(day);
            out.push(late);
            out.push(delay);
        }
    }
    out
}

pub fn hlv_hookup_rollup_typed(bar_ids: &[u32], done_flags: &[u8], n_bars: u32) -> Vec<f64> {
    let nb = n_bars as usize;
    let mut bar_done = vec![0_u32; nb];
    let mut bar_tot = vec![0_u32; nb];
    let mut tot_done = 0_u32;
    let tot_cnt = bar_ids.len() as u32;

    for i in 0..bar_ids.len() {
        let b = bar_ids[i] as usize;
        let d = done_flags[i] != 0;
        if d {
            tot_done += 1;
        }
        if b < nb {
            bar_tot[b] += 1;
            if d {
                bar_done[b] += 1;
            }
        }
    }
    let tot_pct = if tot_cnt > 0 {
        round0((100.0 * (tot_done as f64)) / (tot_cnt as f64))
    } else {
        0.0
    };
    let mut out = Vec::with_capacity(3 + nb * 3);
    out.push(tot_done as f64);
    out.push(tot_cnt as f64);
    out.push(tot_pct);
    for b in 0..nb {
        let pct = if bar_tot[b] > 0 {
            round0((100.0 * (bar_done[b] as f64)) / (bar_tot[b] as f64))
        } else {
            0.0
        };
        out.push(bar_done[b] as f64);
        out.push(bar_tot[b] as f64);
        out.push(pct);
    }
    out
}
