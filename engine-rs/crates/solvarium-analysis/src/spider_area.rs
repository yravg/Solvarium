//! Spider Risk scatter-diagram area filter (Wave 5).
//!
//! Zero-JSON typed-array entry point matching `app/src/analysis/risk/spiderRisk.ts` (`areaResult`).

#[inline]
fn wd_at(wd_idx: &[i32], t: f64) -> f64 {
    if wd_idx.is_empty() {
        return t;
    }
    let max_i = (wd_idx.len() - 1) as i64;
    let ti = (t as i64).clamp(0, max_i) as usize;
    wd_idx[ti] as f64
}

#[inline]
fn holds(v: f64, cond: u8, target: f64) -> bool {
    match cond {
        2 => v < target,
        3 => v > target,
        1 => v >= target,
        _ => v <= target,
    }
}

/// Evaluate Spider Monte Carlo scatter-area conditions across `N` iterations.
///
/// Inputs:
/// - `finish0`: per-iteration finish day (`res.finish[0]`)
/// - `wd_idx`: working-day lookup table (`res.wdIdx`)
/// - `cost`: per-iteration cost (`res.cost`)
/// - `field_codes`: per-parameter field (`0 = finish` via `wdAt`, `1 = cost`)
/// - `cond_codes`: per-parameter operator (`0 = <=`, `1 = >=`, `2 = <`, `3 = >`)
/// - `targets`: per-parameter numeric target value
/// - `invert`: `1` to invert match, `0` otherwise
///
/// Output `Vec<u8>` of length `4 + N`:
/// - bytes `0..4`: little-endian `u32` total hit count
/// - bytes `4..4+N`: `1` if iteration `i` is inside the area, `0` otherwise
#[must_use]
pub fn spider_area_typed(
    finish0: &[f64],
    wd_idx: &[i32],
    cost: &[f64],
    field_codes: &[u8],
    cond_codes: &[u8],
    targets: &[f64],
    invert: u8,
) -> Vec<u8> {
    let n = finish0.len().min(cost.len());
    let p_count = field_codes.len().min(cond_codes.len()).min(targets.len());
    let mut out = vec![0u8; 4 + n];
    let inv = invert != 0;

    if p_count == 0 {
        if inv {
            for b in &mut out[4..] {
                *b = 1;
            }
            out[0..4].copy_from_slice(&(n as u32).to_le_bytes());
        }
        return out;
    }

    let mut hit: u32 = 0;
    for i in 0..n {
        let mut ok = true;
        let mut wd_cached: Option<f64> = None;
        for k in 0..p_count {
            let val = if field_codes[k] == 1 {
                cost[i]
            } else {
                *wd_cached.get_or_insert_with(|| wd_at(wd_idx, finish0[i]))
            };
            if !holds(val, cond_codes[k], targets[k]) {
                ok = false;
                break;
            }
        }
        if inv {
            ok = !ok;
        }
        if ok {
            hit += 1;
            out[4 + i] = 1;
        }
    }

    out[0..4].copy_from_slice(&hit.to_le_bytes());
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spider_area_filters_and_inverts_accurately() {
        let finish0 = [10.0, 12.0, 15.0, 20.0];
        let wd_idx: Vec<i32> = (0..25).collect();
        let cost = [100.0, 150.0, 120.0, 90.0];
        // finish <= 15 AND cost <= 130 -> indices 0 (10,100) and 2 (15,120)
        let out = spider_area_typed(
            &finish0,
            &wd_idx,
            &cost,
            &[0, 1],
            &[0, 0],
            &[15.0, 130.0],
            0,
        );
        let hit = u32::from_le_bytes([out[0], out[1], out[2], out[3]]);
        assert_eq!(hit, 2);
        assert_eq!(&out[4..], &[1, 0, 1, 0]);

        let inv = spider_area_typed(
            &finish0,
            &wd_idx,
            &cost,
            &[0, 1],
            &[0, 0],
            &[15.0, 130.0],
            1,
        );
        let inv_hit = u32::from_le_bytes([inv[0], inv[1], inv[2], inv[3]]);
        assert_eq!(inv_hit, 2);
        assert_eq!(&inv[4..], &[0, 1, 0, 1]);
    }
}
