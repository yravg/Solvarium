//! Quality score trend sparkline geometry kernel (`app/src/analysis/quality/trend.ts`).

/// Computes sparkline coordinates on a 0..100 axis.
/// Returns empty vec when `scores.len() < 2`.
/// Otherwise returns `[first, last, delta, x0, y0, x1, y1, ...]`.
pub fn quality_trend_sparkline_typed(scores: &[f64], w: f64, h: f64, pad: f64) -> Vec<f64> {
    let n = scores.len();
    if n < 2 {
        return Vec::new();
    }
    let first = scores[0];
    let last = scores[n - 1];
    let delta = ((last - first) * 10.0).round() / 10.0;
    let mut out = Vec::with_capacity(3 + n * 2);
    out.push(first);
    out.push(last);
    out.push(delta);

    let span_x = w - 2.0 * pad;
    let span_y = h - 2.0 * pad;
    let denom = (n - 1) as f64;
    for (i, &sc) in scores.iter().enumerate() {
        let x = pad + (span_x * (i as f64)) / denom;
        let clamped = sc.clamp(0.0, 100.0);
        let y = h - pad - (span_y * clamped) / 100.0;
        out.push(x);
        out.push(y);
    }
    out
}
