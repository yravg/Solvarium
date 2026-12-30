//! Gantt Schedule Layers kernels (`app/src/analysis/gantt/layers.ts`).
//! Zero-JSON typed-array entry points for free floats, split gaps, and resource dependencies.

/// Compute free floats for all `n_acts` activities across all 4 link types (`0=FS, 1=SS, 2=FF, 3=SF`).
/// Each link `k` connects `link_pred[k] -> link_succ[k]` with `link_type[k]` and `link_lag[k]`.
/// `wd_a[k]` and `wd_b[k]` are pre-looked-up `wdBefore` values (or calendar-day indices) on the successor's calendar,
/// or pass `cal_wd_before` + `cal_offsets` + `act_cal_idx` for full calendar lookup inside Rust.
/// Returns `n_acts` floats (`NaN` where undefined).
#[allow(clippy::too_many_arguments)]
pub fn gantt_free_floats_typed(
    n_acts: u32,
    es: &[f64],
    ef: &[f64],
    tf: &[f64],
    act_cal: &[u32],
    cal_offsets: &[u32],
    cal_wd_before: &[i32],
    link_succ: &[u32],
    link_pred: &[u32],
    link_type: &[u8],
    link_lag: &[f64],
) -> Vec<f64> {
    let n = n_acts as usize;
    let mut ff = vec![f64::NAN; n];
    let nl = link_succ
        .len()
        .min(link_pred.len())
        .min(link_type.len())
        .min(link_lag.len());

    // Fast path: single calendar (most projects) avoids per-link calendar slice lookup.
    if cal_offsets.len() == 2 {
        let c0 = cal_offsets[0] as usize;
        let c1 = (cal_offsets[1] as usize).min(cal_wd_before.len());
        if c1 > c0 {
            let cal = &cal_wd_before[c0..c1];
            let max_idx = cal.len() - 1;
            let wd_at = |day: i32| -> i32 {
                if day <= 0 {
                    cal[0]
                } else {
                    cal[(day as usize).min(max_idx)]
                }
            };
            for k in 0..nl {
                let a = link_succ[k] as usize;
                let p = link_pred[k] as usize;
                if a >= n || p >= n {
                    continue;
                }
                let ss = es[a];
                let ps = es[p];
                if !ss.is_finite() || !ps.is_finite() {
                    continue;
                }
                let (da, db) = match link_type[k] {
                    1 => (ps, ss),
                    2 => (ef[p], ef[a]),
                    3 => (ps, ef[a]),
                    _ => (ef[p], ss),
                };
                let d_raw = if db >= da {
                    (wd_at(db as i32) - wd_at(da as i32)) as f64
                } else {
                    -((wd_at(da as i32) - wd_at(db as i32)) as f64)
                };
                let d = d_raw - link_lag[k];
                let cur = ff[p];
                if cur.is_nan() || d < cur {
                    ff[p] = d;
                }
            }
            for i in 0..n {
                if ff[i].is_nan() && i < tf.len() && tf[i].is_finite() {
                    ff[i] = tf[i];
                }
            }
            return ff;
        }
    }

    let wd_before = |cal_id: usize, day: i32| -> f64 {
        if cal_id + 1 >= cal_offsets.len() {
            return day as f64;
        }
        let c0 = cal_offsets[cal_id] as usize;
        let c1 = cal_offsets[cal_id + 1] as usize;
        let len = c1.saturating_sub(c0);
        if len == 0 {
            return day as f64;
        }
        if day <= 0 {
            return cal_wd_before[c0] as f64;
        }
        let idx = (day as usize).min(len - 1);
        cal_wd_before[c0 + idx] as f64
    };

    for k in 0..nl {
        let a = link_succ[k] as usize;
        let p = link_pred[k] as usize;
        if a >= n || p >= n {
            continue;
        }
        let ss = es[a];
        let ps = es[p];
        if !ss.is_finite() || !ps.is_finite() {
            continue;
        }
        let sf = ef[a];
        let pf = ef[p];
        let cal_id = act_cal.get(a).copied().unwrap_or(0) as usize;
        let (da, db) = match link_type[k] {
            1 => (ps, ss), // SS
            2 => (pf, sf), // FF
            3 => (ps, sf), // SF
            _ => (pf, ss), // FS
        };
        let d_raw = if db >= da {
            wd_before(cal_id, db as i32) - wd_before(cal_id, da as i32)
        } else {
            -(wd_before(cal_id, da as i32) - wd_before(cal_id, db as i32))
        };
        let d = d_raw - link_lag[k];
        if ff[p].is_nan() || d < ff[p] {
            ff[p] = d;
        }
    }

    for i in 0..n {
        if ff[i].is_nan() && i < tf.len() && tf[i].is_finite() {
            ff[i] = tf[i];
        }
    }
    ff
}

/// Non-work runs of a calendar inside `[s, f]` that are at least `min_gap_h` hours long.
/// Returns flattened `[x0, x1]` pairs in days.
pub fn gantt_split_gaps_typed(
    is_work: &[u8],
    week: &[u8],
    horizon: u32,
    day0: u32,
    s: f64,
    f: f64,
    min_gap_h: f64,
) -> Vec<i32> {
    if min_gap_h <= 0.0 || !min_gap_h.is_finite() || (f - s) < 2.0 || week.len() < 7 {
        return Vec::new();
    }
    let mut out = Vec::new();
    let mut start: i32 = -1;
    let t_start = s.ceil() as i32;
    let t_end = f as i32;
    let hor = horizon as i32;
    let d0 = day0 as i32;

    for t in t_start..=t_end {
        let is_off = if (t as f64) < f {
            if t >= 0 && t <= hor && (t as usize) < is_work.len() {
                is_work[t as usize] == 0
            } else {
                let w = ((d0 + t).rem_euclid(7)) as usize;
                week[w] == 0
            }
        } else {
            false
        };
        if is_off && start < 0 {
            start = t;
        }
        if !is_off && start >= 0 {
            if (start as f64) > s && ((t - start) as f64) * 24.0 >= min_gap_h {
                out.push(start);
                out.push(t);
            }
            start = -1;
        }
    }
    out
}

/// Resource dependencies after levelling (`from -> to` pairs).
/// Returns flattened `[from_act_idx, to_act_idx]` pairs.
#[allow(clippy::too_many_arguments)]
pub fn gantt_resource_deps_typed(
    n_acts: u32,
    n_res: u32,
    usage_stride: u32,
    ev_act: &[u32],
    ev_start: &[i32],
    ev_prec_start: &[i32],
    ev_delayed: &[f64],
    res_s: &[f64],
    res_f: &[f64],
    act_req_offsets: &[u32],
    act_req_res: &[u32],
    act_req_qty: &[f64],
    res_caps: &[f64],
    usage_flat: &[f64],
    act_cal: &[u32],
    cal_offsets: &[u32],
    cal_is_work: &[u8],
) -> Vec<u32> {
    let n = n_acts as usize;
    let nr = n_res as usize;
    let stride = usage_stride as usize;
    let ne = ev_act
        .len()
        .min(ev_start.len())
        .min(ev_prec_start.len())
        .min(ev_delayed.len());
    let mut out = Vec::new();

    for e in 0..ne {
        if ev_delayed[e] <= 0.0 || !ev_delayed[e].is_finite() {
            continue;
        }
        let a = ev_act[e] as usize;
        if a >= n {
            continue;
        }
        let es_ev = ev_start[e];
        let ps_ev = ev_prec_start[e];
        let cal_id = act_cal.get(a).copied().unwrap_or(0) as usize;
        let (c0, c1) = if cal_id + 1 < cal_offsets.len() {
            (
                cal_offsets[cal_id] as usize,
                cal_offsets[cal_id + 1] as usize,
            )
        } else {
            (0, 0)
        };
        let mut t = es_ev - 1;
        while t > ps_ev
            && c1 > c0
            && t >= 0
            && (t as usize) < (c1 - c0)
            && cal_is_work[c0 + t as usize] == 0
        {
            t -= 1;
        }
        let a0 = act_req_offsets.get(a).copied().unwrap_or(0) as usize;
        let a1 = act_req_offsets.get(a + 1).copied().unwrap_or(a0 as u32) as usize;
        if a1 <= a0 {
            continue;
        }

        let mut best: Option<(usize, f64)> = None;
        for b in 0..n {
            if b == a || b >= res_s.len() || !res_s[b].is_finite() {
                continue;
            }
            let bs = res_s[b];
            let bf = res_f[b];
            if !(bs < es_ev as f64 && bf > ps_ev as f64 && bf <= es_ev as f64) {
                continue;
            }
            if !(bs <= t as f64 && bf > t as f64) {
                continue;
            }
            let b0 = act_req_offsets.get(b).copied().unwrap_or(0) as usize;
            let b1 = act_req_offsets.get(b + 1).copied().unwrap_or(b0 as u32) as usize;
            if b1 <= b0 {
                continue;
            }
            let mut blocked = false;
            for ai in a0..a1.min(act_req_res.len()).min(act_req_qty.len()) {
                let rk = act_req_res[ai] as usize;
                let aqty = act_req_qty[ai];
                if rk >= nr || aqty <= 0.0 || !aqty.is_finite() {
                    continue;
                }
                let mut b_has = false;
                for bi in b0..b1.min(act_req_res.len()).min(act_req_qty.len()) {
                    if act_req_res[bi] as usize == rk && act_req_qty[bi] > 0.0 {
                        b_has = true;
                        break;
                    }
                }
                if !b_has {
                    continue;
                }
                let u = if t >= 0 && (t as usize) < stride {
                    usage_flat
                        .get(rk * stride + t as usize)
                        .copied()
                        .unwrap_or(0.0)
                } else {
                    0.0
                };
                let cap = res_caps.get(rk).copied().unwrap_or(0.0);
                if u + aqty > cap {
                    blocked = true;
                    break;
                }
            }
            if !blocked {
                continue;
            }
            if best.is_none_or(|(_, best_f)| bf > best_f) {
                best = Some((b, bf));
            }
        }
        if let Some((best_b, _)) = best {
            out.push(best_b as u32);
            out.push(a as u32);
        }
    }
    out
}
