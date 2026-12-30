//! Gantt resource overload indicator kernels (`app/src/analysis/gantt/overloadBar.ts`).

/// Merges inclusive `[from, to]` overload windows into contiguous segments `[s0, e0, s1, e1, ...]`.
pub fn gantt_overload_segments_typed(span: u32, win_from: &[i32], win_to: &[i32]) -> Vec<i32> {
    let cap = (span as usize).saturating_add(2);
    let mut flags = vec![0u8; cap];
    let m = win_from.len().min(win_to.len());
    for i in 0..m {
        let a = win_from[i].max(0) as usize;
        let b = (win_to[i].max(-1) as isize).min((cap as isize) - 1);
        if b < a as isize {
            continue;
        }
        let end = b as usize;
        for f in &mut flags[a..=end] {
            *f = 1;
        }
    }
    let mut segs = Vec::new();
    let mut s: i32 = -1;
    for (d, &f) in flags.iter().enumerate() {
        if f != 0 && s < 0 {
            s = d as i32;
        } else if f == 0 && s >= 0 {
            segs.push(s);
            segs.push((d as i32) - 1);
            s = -1;
        }
    }
    segs
}

/// Computes pixel boxes `[from, to, x, w, ...]` for overload indicator bars.
pub fn gantt_overload_rects_typed(
    span: u32,
    win_from: &[i32],
    win_to: &[i32],
    ppd: f64,
) -> Vec<f64> {
    let segs = gantt_overload_segments_typed(span, win_from, win_to);
    let mut out = Vec::with_capacity(segs.len() * 2);
    let mut i = 0;
    while i + 1 < segs.len() {
        let a = segs[i] as f64;
        let b = segs[i + 1] as f64;
        let x = (a * ppd * 10.0).round() / 10.0;
        let w = (((b - a + 1.0) * ppd * 10.0).round() / 10.0).max(2.0);
        out.push(a);
        out.push(b);
        out.push(x);
        out.push(w);
        i += 2;
    }
    out
}

/// Returns indices of windows overlapping `[from, to]`.
pub fn gantt_overload_windows_at_typed(
    win_from: &[i32],
    win_to: &[i32],
    from: i32,
    to: i32,
) -> Vec<u32> {
    let m = win_from.len().min(win_to.len());
    let mut out = Vec::new();
    for i in 0..m {
        if win_to[i] >= from && win_from[i] <= to {
            out.push(i as u32);
        }
    }
    out
}

/// Computes rounded overload deficits `round((peak - cap) * 1e6) / 1e6`.
pub fn gantt_overload_deficits_typed(win_peak: &[f64], win_cap: &[f64]) -> Vec<f64> {
    let m = win_peak.len().min(win_cap.len());
    let mut out = Vec::with_capacity(m);
    for i in 0..m {
        out.push(((win_peak[i] - win_cap[i]) * 1e6).round() / 1e6);
    }
    out
}
