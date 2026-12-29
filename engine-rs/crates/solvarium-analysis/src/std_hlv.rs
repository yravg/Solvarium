//! XLG Standard HLV Profile kernels (`app/src/analysis/xlg/stdHlv.ts`).
//! Zero-JSON typed-array entry points with exact half-up integer arithmetic matching JS.

#[inline]
fn rdiv(a: f64, b: f64) -> f64 {
    ((2.0 * a + b) / (2.0 * b)).floor()
}

#[inline]
fn js_round(x: f64) -> f64 {
    (x + 0.5).floor()
}

/// HLV lift register calculations + today summary.
/// Returns `n * 4 + 3` floats:
/// Per lift (4): `[hookLoad, util, flag (0/1), blocked (0/1)]`
/// Today summary (3): `[lifts_count, dry_sum, hook_sum]`.
#[allow(clippy::too_many_arguments)]
pub fn std_hlv_lift_register_typed(
    dry: &[f64],
    rig: &[f64],
    daf: &[f64],
    cont: &[f64],
    cap: &[f64],
    status_set: &[u8],
    has_coa: &[u8],
    set_min: &[f64],
    flag_at: f64,
    from_min: f64,
    to_min: f64,
) -> Vec<f64> {
    let n = dry
        .len()
        .min(rig.len())
        .min(daf.len())
        .min(cont.len())
        .min(cap.len())
        .min(status_set.len())
        .min(has_coa.len())
        .min(set_min.len());
    let mut out = Vec::with_capacity(n * 4 + 3);
    let mut day_lifts = 0.0_f64;
    let mut day_dry = 0.0_f64;
    let mut day_hook = 0.0_f64;
    let has_window = from_min.is_finite() && to_min.is_finite();

    for i in 0..n {
        let hund_daf = js_round(daf[i] * 100.0);
        let hook = rdiv((dry[i] + rig[i]) * hund_daf * (100.0 + cont[i]), 10000.0);
        let util = rdiv(hook * 1000.0, cap[i]) / 10.0;
        let flag = if util > flag_at { 1.0 } else { 0.0 };
        let blocked = if status_set[i] == 0 && has_coa[i] == 0 {
            1.0
        } else {
            0.0
        };
        out.push(hook);
        out.push(util);
        out.push(flag);
        out.push(blocked);

        if status_set[i] != 0
            && has_window
            && set_min[i].is_finite()
            && set_min[i] >= from_min
            && set_min[i] < to_min
        {
            day_lifts += 1.0;
            day_dry += dry[i];
            day_hook += hook;
        }
    }
    out.push(day_lifts);
    out.push(day_dry);
    out.push(day_hook);
    out
}

/// HLV pile register step counts across 6 steps (`upend, stab, drive, restrike, grip, grout`).
/// `step_codes` has `n_piles * 6` entries: `0 = C, 1 = P, 2 = L`.
/// Returns 18 counts: `[step0_C, step0_P, step0_L, ..., step5_C, step5_P, step5_L]`.
pub fn std_hlv_pile_register_typed(step_codes: &[u8], n_piles: u32) -> Vec<u32> {
    let mut counts = vec![0u32; 18];
    let np = n_piles as usize;
    for p in 0..np {
        let base = p * 6;
        if base + 6 > step_codes.len() {
            break;
        }
        for s in 0..6 {
            let v = step_codes[base + s] as usize;
            let idx = if v < 3 { v } else { 2 };
            counts[s * 3 + idx] += 1;
        }
    }
    counts
}

/// HLV hookup table computation.
/// Returns `n * 4` floats: `[done, applicable, pct, openItems]` per row.
#[allow(clippy::too_many_arguments)]
pub fn std_hlv_hookup_typed(
    items: &[f64],
    fitup: &[f64],
    weld: &[f64],
    visual: &[f64],
    ndt: &[f64],
    paint: &[f64],
    other_done: &[f64],
    other_appl: &[f64],
) -> Vec<f64> {
    let n = items
        .len()
        .min(fitup.len())
        .min(weld.len())
        .min(visual.len())
        .min(ndt.len())
        .min(paint.len())
        .min(other_done.len())
        .min(other_appl.len());
    let mut out = Vec::with_capacity(n * 4);
    for i in 0..n {
        let done = fitup[i] + weld[i] + visual[i] + ndt[i] + paint[i] + other_done[i];
        let appl = items[i] * 5.0 + other_appl[i];
        let pct = rdiv(done * 1000.0, appl) / 10.0;
        let min_per = fitup[i]
            .min(weld[i])
            .min(visual[i])
            .min(ndt[i])
            .min(paint[i]);
        let open = items[i] - min_per;
        out.push(done);
        out.push(appl);
        out.push(pct);
        out.push(open);
    }
    out
}

/// HLV weighted WBS across platforms.
/// `jacket_pts[i]` is sum of completed jacket step weights (in 1/10,000 units), excluding piles.
/// Returns `n * 3 + 3` floats:
/// Per platform (3): `[jacket_frac, topside_frac, pct]`
/// Summary (3): `[jacket_sum, topside_sum, total_pct]`.
pub fn std_hlv_weighted_wbs_typed(
    jacket_pts: &[f64],
    piles: &[f64],
    topside: &[f64],
    platform_pts: f64,
    pile_pts: f64,
    max_piles: f64,
) -> Vec<f64> {
    let n = jacket_pts.len().min(piles.len()).min(topside.len());
    let mut out = Vec::with_capacity(n * 3 + 3);
    let mut tot_earned = 0.0_f64;
    let mut tot_jacket_int = 0.0_f64;
    let mut tot_top_int = 0.0_f64;

    for i in 0..n {
        let j_pts = jacket_pts[i] + piles[i].min(max_piles) * pile_pts;
        let t_pts = js_round(topside[i] * 10000.0);
        let j_frac = j_pts / 10000.0;
        let t_frac = t_pts / 10000.0;
        let earned = j_pts + t_pts;
        let pct = rdiv(earned * 1000.0, platform_pts) / 10.0;
        out.push(j_frac);
        out.push(t_frac);
        out.push(pct);

        tot_earned += earned;
        tot_jacket_int += js_round(j_frac * 10000.0);
        tot_top_int += js_round(t_frac * 10000.0);
    }

    let whole = platform_pts * (n as f64);
    let tot_pct = if whole > 0.0 {
        rdiv(tot_earned * 1000.0, whole) / 10.0
    } else {
        0.0
    };
    out.push(tot_jacket_int / 10000.0);
    out.push(tot_top_int / 10000.0);
    out.push(tot_pct);
    out
}

/// HLV weather limit windows from forecast points.
/// `lim_curr` or `curr[i]` is `NaN` when not applicable.
/// Returns flattened `[start_idx, end_idx]` pairs.
pub fn std_hlv_limit_windows_typed(
    hs: &[f64],
    wind: &[f64],
    curr: &[f64],
    lim_hs: f64,
    lim_wind: f64,
    lim_curr: f64,
) -> Vec<u32> {
    let n = hs.len().min(wind.len()).min(curr.len());
    let mut out = Vec::new();
    let mut open: Option<u32> = None;
    for i in 0..n {
        let inside = hs[i] <= lim_hs
            && wind[i] <= lim_wind
            && (!lim_curr.is_finite() || !curr[i].is_finite() || curr[i] <= lim_curr);
        if inside {
            if open.is_none() {
                open = Some(i as u32);
            }
        } else if let Some(s) = open.take() {
            out.push(s);
            out.push(i as u32);
        }
        if i + 1 == n
            && let Some(s) = open.take()
        {
            out.push(s);
            out.push(i as u32);
        }
    }
    out
}

/// HLV downtime flags rollup.
/// `wx_agreed`: `0 = none, 1 = agreed, 2 = not agreed`.
/// Returns 7 floats: `[total, weather, weatherPct, critical, nonCritical, agreed, notAgreed]`.
pub fn std_hlv_downtime_flags_typed(
    is_downtime: &[u8],
    is_wx: &[u8],
    is_critical: &[u8],
    wx_agreed: &[u8],
    mins: &[f64],
) -> Vec<f64> {
    let n = is_downtime
        .len()
        .min(is_wx.len())
        .min(is_critical.len())
        .min(wx_agreed.len())
        .min(mins.len());
    let mut total = 0.0_f64;
    let mut weather = 0.0_f64;
    let mut critical = 0.0_f64;
    let mut non_critical = 0.0_f64;
    let mut agreed = 0.0_f64;
    let mut not_agreed = 0.0_f64;

    for i in 0..n {
        if is_downtime[i] == 0 {
            continue;
        }
        let m = mins[i];
        total += m;
        if is_critical[i] != 0 {
            critical += m;
        } else {
            non_critical += m;
        }
        if is_wx[i] != 0 {
            weather += m;
            if wx_agreed[i] == 1 {
                agreed += m;
            } else if wx_agreed[i] == 2 {
                not_agreed += m;
            }
        }
    }

    let h = |m: f64| ((m / 60.0) * 100.0).round() / 100.0;
    let wx_pct = if total != 0.0 {
        rdiv(weather * 1000.0, total) / 10.0
    } else {
        0.0
    };
    vec![
        h(total),
        h(weather),
        wx_pct,
        h(critical),
        h(non_critical),
        h(agreed),
        h(not_agreed),
    ]
}
