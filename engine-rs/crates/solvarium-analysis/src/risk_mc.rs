//! Wave 15: Monte Carlo aggregation & streaming fingerprint kernels (`analysis/risk/mc.js`).
//!
//! Zero-JSON typed-slice kernels for:
//! - `risk_mc_stats_batch_typed`: convergence P80 series, finish/cost mean & SD, Pearson
//!   duration-cost & duration-time correlations, and swing working days (`Aggregator.result()`)
//! - `risk_mc_fnv_i32_typed`: streaming FNV-1a hash over integer arrays (`fnvNumbers`)

fn clamp_idx(idx_before: &[i32], t: i32) -> i32 {
    if idx_before.is_empty() {
        return t;
    }
    let idx = if t < 0 {
        0
    } else if (t as usize) >= idx_before.len() {
        idx_before.len() - 1
    } else {
        t as usize
    };
    idx_before[idx]
}

fn pct_sorted_i32(sorted: &[i32], p: f64) -> i32 {
    if sorted.is_empty() {
        return 0;
    }
    let k = ((p * sorted.len() as f64).ceil() as isize - 1).clamp(0, sorted.len() as isize - 1)
        as usize;
    sorted[k]
}

/// Compute `Aggregator.result()` statistics in one typed pass.
///
/// Output layout:
/// - `[0]` = `tMean`
/// - `[1]` = `tSd`
/// - `[2]` = `cMean`
/// - `[3]` = `cSd`
/// - `[4]` = `n_conv`
/// - `[5 .. 5 + 2*n_conv]` = `[at_0, p80_0, at_1, p80_1, ...]`
/// - followed by `5 * n_modelled` values: `[mean, sd, costCorr, timeCorr, swingWd]` per modelled activity.
#[allow(clippy::too_many_arguments)]
pub fn risk_mc_stats_batch_typed(
    finish0: &[i32],
    idx_before: &[i32],
    cost: &[f64],
    d_sum: &[f64],
    d_sq: &[f64],
    dx_c: &[f64],
    dx_t: &[f64],
    spans: &[f64],
    every: u32,
) -> Vec<f64> {
    let n = finish0.len().min(cost.len());
    let m = d_sum.len().min(d_sq.len()).min(dx_c.len()).min(dx_t.len());
    if n == 0 {
        return vec![0.0, 0.0, 0.0, 0.0, 0.0];
    }
    let nf = n as f64;
    let step = every.max(1) as usize;

    let mut conv: Vec<(f64, f64)> = Vec::new();
    let mut scratch: Vec<i32> = Vec::with_capacity(n);
    let mut at = step;
    while at <= n {
        scratch.clear();
        scratch.extend_from_slice(&finish0[..at]);
        scratch.sort_unstable();
        let p80 = clamp_idx(idx_before, pct_sorted_i32(&scratch, 0.8)) as f64;
        conv.push((at as f64, p80));
        at += step;
    }
    if conv.is_empty() || conv.last().map(|x| x.0 as usize) != Some(n) {
        scratch.clear();
        scratch.extend_from_slice(&finish0[..n]);
        scratch.sort_unstable();
        let p80 = clamp_idx(idx_before, pct_sorted_i32(&scratch, 0.8)) as f64;
        conv.push((nf, p80));
    }

    let mut t_sum = 0.0;
    for &f in &finish0[..n] {
        t_sum += clamp_idx(idx_before, f) as f64;
    }
    let t_mean = t_sum / nf;
    let mut t_var = 0.0;
    for &f in &finish0[..n] {
        let d = clamp_idx(idx_before, f) as f64 - t_mean;
        t_var += d * d;
    }
    let t_sd = (t_var / nf).sqrt();

    let mut c_sum = 0.0;
    for &c in &cost[..n] {
        c_sum += c;
    }
    let c_mean = c_sum / nf;
    let mut c_var = 0.0;
    for &c in &cost[..n] {
        let d = c - c_mean;
        c_var += d * d;
    }
    let c_sd = (c_var / nf).sqrt();

    let mut out = Vec::with_capacity(5 + conv.len() * 2 + m * 5);
    out.push(t_mean);
    out.push(t_sd);
    out.push(c_mean);
    out.push(c_sd);
    out.push(conv.len() as f64);
    for (k, p) in conv {
        out.push(k);
        out.push(p);
    }

    for i in 0..m {
        let mean = d_sum[i] / nf;
        let sd = (d_sq[i] / nf - mean * mean).max(0.0).sqrt();
        let cost_corr = if sd > 0.0 && c_sd > 0.0 {
            (dx_c[i] / nf - mean * c_mean) / (sd * c_sd)
        } else {
            0.0
        };
        let time_corr = if sd > 0.0 && t_sd > 0.0 {
            ((dx_t[i] / nf - mean * t_mean) / (sd * t_sd)).clamp(-1.0, 1.0)
        } else {
            0.0
        };
        let span = if i < spans.len() { spans[i] } else { 0.0 };
        let swing = if sd > 1e-9 && span > 0.0 {
            (time_corr * t_sd / sd) * span
        } else {
            time_corr * t_sd * 2.5631
        };
        out.push(mean);
        out.push(sd);
        out.push(cost_corr);
        out.push(time_corr);
        out.push(swing);
    }

    out
}

#[inline]
fn fnv_bytes(mut h: u32, bytes: &[u8]) -> u32 {
    for &b in bytes {
        h ^= b as u32;
        h = h.wrapping_mul(0x0100_0193);
    }
    h
}

/// Streaming FNV-1a over an `Int32Array` formatted identically to JS `fnvNumbers(h, a)`.
pub fn risk_mc_fnv_i32_typed(init_h: u32, vals: &[i32]) -> u32 {
    let mut h = fnv_bytes(init_h, b"[");
    let mut buf = [0u8; 16];
    for (i, &v) in vals.iter().enumerate() {
        if i > 0 {
            h = fnv_bytes(h, b",");
        }
        let s = format_i32_buf(v, &mut buf);
        h = fnv_bytes(h, s);
    }
    fnv_bytes(h, b"]")
}

#[inline]
fn format_i32_buf(v: i32, buf: &mut [u8; 16]) -> &[u8] {
    if v == 0 {
        buf[15] = b'0';
        return &buf[15..];
    }
    let neg = v < 0;
    let mut x = v.unsigned_abs();
    let mut pos = 16usize;
    while x > 0 {
        pos -= 1;
        buf[pos] = b'0' + (x % 10) as u8;
        x /= 10;
    }
    if neg {
        pos -= 1;
        buf[pos] = b'-';
    }
    &buf[pos..]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stats_and_fnv_match_js() {
        let idx = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
        let st = risk_mc_stats_batch_typed(
            &[10, 8, 6, 10],
            &idx,
            &[100.0, 90.0, 80.0, 110.0],
            &[20.0],
            &[104.0],
            &[1920.0],
            &[174.0],
            &[4.0],
            2,
        );
        assert_eq!(st[0], 8.5);
        assert_eq!(st[2], 95.0);
        assert_eq!(st[4], 2.0);
        assert_eq!(st[5], 2.0);
        assert_eq!(st[6], 10.0);

        let h = risk_mc_fnv_i32_typed(0x811c_9dc5, &[10, 8, 6]);
        let mut ref_h = 0x811c_9dc5u32;
        for &b in b"[10,8,6]" {
            ref_h ^= b as u32;
            ref_h = ref_h.wrapping_mul(0x0100_0193);
        }
        assert_eq!(h, ref_h);
    }
}
