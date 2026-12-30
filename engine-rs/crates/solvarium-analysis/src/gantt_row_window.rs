//! Gantt variable-height row window kernels (`app/src/analysis/gantt/rowWindow.ts`).

/// Prefix sum of row heights: `tops[0] = 0`, `tops[i+1] = tops[i] + heights[i]`.
pub fn gantt_row_tops_typed(heights: &[f64]) -> Vec<f64> {
    let mut tops = Vec::with_capacity(heights.len() + 1);
    let mut acc = 0.0f64;
    tops.push(0.0);
    for &h in heights {
        acc += h;
        tops.push(acc);
    }
    tops
}

/// Batch viewport row-window binary search on `tops`.
/// Output: 4 floats per query `[from, to, padTop, padBottom]`.
pub fn gantt_row_window_batch_typed(
    tops: &[f64],
    scroll_tops: &[f64],
    view_hs: &[f64],
    over: u32,
) -> Vec<f64> {
    let n = tops.len().saturating_sub(1);
    let q = scroll_tops.len().min(view_hs.len());
    let mut out = Vec::with_capacity(q * 4);
    let total = if tops.is_empty() { 0.0 } else { tops[n] };
    let ov = over as usize;

    let at = |y: f64| -> usize {
        let mut lo = 0usize;
        let mut hi = n;
        while lo < hi {
            let m = (lo + hi) >> 1;
            if tops[m + 1] <= y {
                lo = m + 1;
            } else {
                hi = m;
            }
        }
        lo
    };

    for i in 0..q {
        let st = scroll_tops[i];
        let vh = view_hs[i];
        let from = at(st).saturating_sub(ov);
        let to = (at(st + vh - 1.0) + 1 + ov).min(n).max(from);
        let pad_top = if tops.is_empty() { 0.0 } else { tops[from] };
        let pad_bot = if tops.is_empty() {
            0.0
        } else {
            total - tops[to]
        };
        out.push(from as f64);
        out.push(to as f64);
        out.push(pad_top);
        out.push(pad_bot);
    }
    out
}
