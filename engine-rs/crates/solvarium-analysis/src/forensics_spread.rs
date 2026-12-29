//! Marine spread active-day interval union (Wave 16: `analysis/forensics/spread.ts`).
//!
//! Zero-JSON typed-array O(S log S) interval-union kernel replacing per-day Set expansion.

/// Compute distinct active calendar days, span count, first day, and last day per vessel.
///
/// - `n_vessels`: number of vessels (`0..n_vessels`)
/// - `span_vessel[k]`: vessel index for span `k`
/// - `span_start[k]`, `span_end[k]`: inclusive integer UTC day numbers (`Math.round(Date.parse(iso)/86400000)`)
///
/// Returns `n_vessels * 4 + 1` `i32`s:
/// - Per vessel `v`: `[active_days, spans, first_day, last_day]` (`active_days == 0` when vessel has no spans)
/// - Trailing value: `total_vessel_days`.
pub fn forensics_spread_union_typed(
    n_vessels: u32,
    span_vessel: &[u32],
    span_start: &[i32],
    span_end: &[i32],
) -> Vec<i32> {
    let nv = n_vessels as usize;
    let mut by_v: Vec<Vec<(i32, i32)>> = vec![Vec::new(); nv];
    for k in 0..span_vessel.len() {
        let v = span_vessel[k] as usize;
        if v < nv {
            by_v[v].push((span_start[k], span_end[k]));
        }
    }

    let mut out = Vec::with_capacity(nv * 4 + 1);
    let mut total_days = 0i32;

    for spans in &mut by_v {
        if spans.is_empty() {
            out.extend_from_slice(&[0, 0, 0, 0]);
            continue;
        }
        let n_spans = spans.len() as i32;
        // Filter valid inclusive ranges (start <= end) matching `for (let d = start; d <= end; d++)`
        let mut valid: Vec<(i32, i32)> = spans
            .iter()
            .copied()
            .filter(|&(s, e)| s <= e)
            .collect();
        if valid.is_empty() {
            out.extend_from_slice(&[0, n_spans, 0, 0]);
            continue;
        }
        valid.sort_unstable_by_key(|&(s, e)| (s, e));
        let mut cur_s = valid[0].0;
        let mut cur_e = valid[0].1;
        let first = cur_s;
        let mut active = 0i32;
        for &(s, e) in &valid[1..] {
            if s <= cur_e + 1 {
                if e > cur_e {
                    cur_e = e;
                }
            } else {
                active += cur_e - cur_s + 1;
                cur_s = s;
                cur_e = e;
            }
        }
        active += cur_e - cur_s + 1;
        let last = cur_e;
        total_days += active;
        out.extend_from_slice(&[active, n_spans, first, last]);
    }
    out.push(total_days);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unions_overlapping_and_adjacent_spans() {
        let out = forensics_spread_union_typed(2, &[0, 0, 1], &[10, 15, 20], &[16, 20, 22]);
        // vessel 0: [10..20] = 11 days, 2 spans; vessel 1: [20..22] = 3 days, 1 span; total = 14
        assert_eq!(out, vec![11, 2, 10, 20, 3, 1, 20, 22, 14]);
    }
}
