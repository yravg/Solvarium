//! Wave 15: Spider Parity batch comparison kernel (`analysis/parity/spiderParity.ts`).
//!
//! Zero-JSON typed-slice kernel for:
//! - `spider_parity_score_batch_typed`: evaluates all 8 parity fields (`ES, EF, LS, LF, TF, FF, crit, drag`)
//!   across every activity against `tolH` in one pass.

/// Evaluate per-activity Spider parity checks against `tol_h`.
///
/// For each activity `i` in `0..n`, 8 fields are packed as `live[i*8 + f]` and `exp[i*8 + f]`
/// with `present[i*8 + f]` (`0` = skip, `1` = date in ms, `2` = hours, `3` = flag `0/1`).
///
/// Output layout:
/// - `[0]` = `ok_act_count`
/// - `[1]` = `total_act_count`
/// - `[2]` = `pct` (`floor(1000 * ok_act / n) / 10`)
/// - `[3]` = `exported_any` (`0.0` or `1.0`)
/// - `[4 .. 12]` = `field_ok[0..8]`
/// - `[12 .. 20]` = `field_tot[0..8]`
/// - `[20 .. 20 + n]` = `task_ok[i]` (`0.0` or `1.0`)
pub fn spider_parity_score_batch_typed(
    live: &[f64],
    exp: &[f64],
    present: &[u8],
    tol_h: f64,
) -> Vec<f64> {
    let n = (live.len() / 8).min(exp.len() / 8).min(present.len() / 8);
    let mut field_ok = [0u32; 8];
    let mut field_tot = [0u32; 8];
    let mut task_ok = vec![1.0; n];
    let mut ok_act = 0u32;
    let mut exported_any = 0.0;
    const H: f64 = 3_600_000.0;

    for (i, slot) in task_ok.iter_mut().enumerate().take(n) {
        let base = i * 8;
        let mut all_ok = true;
        for f in 0..8 {
            let kind = present[base + f];
            if kind == 0 {
                continue;
            }
            exported_any = 1.0;
            let lv = live[base + f];
            let ev = exp[base + f];
            let ok = match kind {
                1 => lv.is_finite() && ev.is_finite() && ((lv - ev).abs() / H) <= tol_h,
                2 => lv.is_finite() && ev.is_finite() && (lv - ev).abs() <= tol_h,
                3 => (lv != 0.0) == (ev != 0.0),
                _ => true,
            };
            field_tot[f] += 1;
            if ok {
                field_ok[f] += 1;
            } else {
                all_ok = false;
            }
        }
        if all_ok {
            ok_act += 1;
            *slot = 1.0;
        } else {
            *slot = 0.0;
        }
    }

    let pct = if n > 0 {
        ((1000.0 * ok_act as f64) / n as f64).floor() / 10.0
    } else {
        0.0
    };

    let mut out = Vec::with_capacity(20 + n);
    out.push(ok_act as f64);
    out.push(n as f64);
    out.push(pct);
    out.push(exported_any);
    for &v in &field_ok {
        out.push(v as f64);
    }
    for &v in &field_tot {
        out.push(v as f64);
    }
    out.extend_from_slice(&task_ok);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parity_score_batch_matches_js() {
        let mut live = [0.0; 16];
        let mut exp = [0.0; 16];
        let mut pres = [0u8; 16];
        // task 0: ES matches within 0.5h, TF matches
        live[0] = 3_600_000.0;
        exp[0] = 3_600_000.0;
        pres[0] = 1;
        live[4] = 2.0;
        exp[4] = 2.2;
        pres[4] = 2;
        // task 1: ES misses by 2h
        live[8] = 3_600_000.0 * 10.0;
        exp[8] = 3_600_000.0 * 12.0;
        pres[8] = 1;

        let out = spider_parity_score_batch_typed(&live, &exp, &pres, 0.5);
        assert_eq!(out[0], 1.0); // ok_act
        assert_eq!(out[1], 2.0); // n
        assert_eq!(out[2], 50.0); // pct
        assert_eq!(out[3], 1.0); // exported_any
        assert_eq!(out[4], 1.0); // ES ok
        assert_eq!(out[12], 2.0); // ES tot
        assert_eq!(out[20], 1.0);
        assert_eq!(out[21], 0.0);
    }
}
