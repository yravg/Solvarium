//! XLG Standard DSV Profile kernels (`app/src/analysis/xlg/stdDsv.ts`).
//! Zero-JSON typed-array entry points for `diveLog`, `spoolProgress`, and `simopsConflicts`.

#[inline]
fn js_round(x: f64) -> f64 {
    (x + 0.5).floor()
}

/// DSV Dive Log validation, per-diver aggregation, and totals.
/// Invalid dives have `NaN` in any of `ls/rb/lb/rs` or violate `ls <= rb <= lb <= rs`.
/// Returns:
/// - `n_dives * 4`: `[valid (0/1), bottom, inWater, surd]` per input dive
/// - `n_divers * 6`: `[dives, inWater, surd, standby, interval_or_nan, intervalOk (0/1)]` per diver id
/// - `7` totals: `[valid_dives, maxDepth, bottom, inWater, inWaterH, surdRuns, surd]`.
#[allow(clippy::too_many_arguments)]
pub fn std_dsv_dive_log_typed(
    ls: &[f64],
    rb: &[f64],
    lb: &[f64],
    rs: &[f64],
    depth: &[f64],
    is_surd: &[u8],
    diver_ids: &[u32],
    standby_ids: &[u32],
    n_divers: u32,
    surd_min: f64,
    min_interval_min: f64,
) -> Vec<f64> {
    let n = ls
        .len()
        .min(rb.len())
        .min(lb.len())
        .min(rs.len())
        .min(depth.len())
        .min(is_surd.len())
        .min(diver_ids.len())
        .min(standby_ids.len());
    let nd = n_divers as usize;

    let mut out = Vec::with_capacity(n * 4 + nd * 6 + 7);
    let mut valid_rows: Vec<(usize, f64, f64, f64, f64)> = Vec::with_capacity(n);

    let mut tot_dives = 0.0_f64;
    let mut max_depth = 0.0_f64;
    let mut tot_bottom = 0.0_f64;
    let mut tot_in_water = 0.0_f64;
    let mut tot_surd_runs = 0.0_f64;
    let mut tot_surd = 0.0_f64;

    for i in 0..n {
        let (a, b, c, d) = (ls[i], rb[i], lb[i], rs[i]);
        let ok = a.is_finite()
            && b.is_finite()
            && c.is_finite()
            && d.is_finite()
            && a <= b
            && b <= c
            && c <= d;
        if !ok {
            out.push(0.0);
            out.push(0.0);
            out.push(0.0);
            out.push(0.0);
            continue;
        }
        let bottom = c - b;
        let in_water = d - a;
        let surd = if is_surd[i] != 0 { surd_min } else { 0.0 };
        out.push(1.0);
        out.push(bottom);
        out.push(in_water);
        out.push(surd);

        valid_rows.push((i, a, d, in_water, surd));
        tot_dives += 1.0;
        if depth[i] > max_depth {
            max_depth = depth[i];
        }
        tot_bottom += bottom;
        tot_in_water += in_water;
        if surd != 0.0 {
            tot_surd_runs += 1.0;
        }
        tot_surd += surd;
    }

    // Sort valid rows by ls ascending (stable) to compute surface intervals
    valid_rows.sort_by(|x, y| x.1.total_cmp(&y.1));

    let mut d_dives = vec![0.0_f64; nd];
    let mut d_in_water = vec![0.0_f64; nd];
    let mut d_surd = vec![0.0_f64; nd];
    let mut d_standby = vec![0.0_f64; nd];
    let mut d_interval = vec![f64::NAN; nd];
    let mut d_last = vec![f64::NAN; nd];

    for &(idx, ls_v, rs_v, in_water, surd) in &valid_rows {
        let did = diver_ids[idx] as usize;
        if did < nd {
            if d_last[did].is_finite() {
                let gap = ls_v - d_last[did];
                d_interval[did] = if d_interval[did].is_finite() {
                    d_interval[did].min(gap)
                } else {
                    gap
                };
            }
            d_dives[did] += 1.0;
            d_in_water[did] += in_water;
            d_surd[did] += surd;
            d_last[did] = rs_v;
        }
        let sid = standby_ids[idx] as usize;
        if sid < nd {
            d_standby[sid] += 1.0;
        }
    }

    for k in 0..nd {
        let iv = d_interval[k];
        let iv_ok = if !iv.is_finite() || iv >= min_interval_min {
            1.0
        } else {
            0.0
        };
        out.push(d_dives[k]);
        out.push(d_in_water[k]);
        out.push(d_surd[k]);
        out.push(d_standby[k]);
        out.push(iv);
        out.push(iv_ok);
    }

    let in_water_h = js_round(tot_in_water / 6.0) / 10.0;
    out.push(tot_dives);
    out.push(max_depth);
    out.push(tot_bottom);
    out.push(tot_in_water);
    out.push(in_water_h);
    out.push(tot_surd_runs);
    out.push(tot_surd);
    out
}

/// DSV spool progress roll-up with exact 0.1 weight & earned rounding.
/// Returns `n * 2 + 8` floats:
/// Per line (2): `[weight_r1, earned_r1]`
/// Totals (8): `[new, installed, removal, removed, weight, earned, pct, punch]`.
pub fn std_dsv_spool_progress_typed(
    new_c: &[f64],
    inst_c: &[f64],
    rem_c: &[f64],
    remd_c: &[f64],
    weight: &[f64],
    pct: &[f64],
    punch: &[f64],
) -> Vec<f64> {
    let n = new_c
        .len()
        .min(inst_c.len())
        .min(rem_c.len())
        .min(remd_c.len())
        .min(weight.len())
        .min(pct.len())
        .min(punch.len());
    let mut out = Vec::with_capacity(n * 2 + 8);
    let mut sum_new = 0.0_f64;
    let mut sum_inst = 0.0_f64;
    let mut sum_rem = 0.0_f64;
    let mut sum_remd = 0.0_f64;
    let mut sum_w = 0.0_f64;
    let mut sum_e = 0.0_f64;
    let mut sum_p = 0.0_f64;

    for i in 0..n {
        let w10 = js_round(weight[i] * 10.0);
        let e10 = ((w10 * pct[i] + 50.0) / 100.0).floor();
        let wr = w10 / 10.0;
        let er = e10 / 10.0;
        out.push(wr);
        out.push(er);

        sum_new += new_c[i];
        sum_inst += inst_c[i];
        sum_rem += rem_c[i];
        sum_remd += remd_c[i];
        sum_w += wr;
        sum_e += er;
        sum_p += punch[i];
    }

    let tw = js_round(sum_w * 10.0);
    let te = js_round(sum_e * 10.0);
    let tot_pct = if tw != 0.0 {
        ((te * 1000.0 * 2.0 + tw) / (2.0 * tw)).floor() / 10.0
    } else {
        0.0
    };
    out.push(sum_new);
    out.push(sum_inst);
    out.push(sum_rem);
    out.push(sum_remd);
    out.push(tw / 10.0);
    out.push(te / 10.0);
    out.push(tot_pct);
    out.push(sum_p);
    out
}

/// DSV SIMOPS interval conflict detector between dives and excluded other units in matching zones.
/// `excl_rule_idx` maps each `(zone, unit)` exclusion pair to its rule index.
/// Returns flattened `[dive_idx, other_idx, rule_idx]` triples.
#[allow(clippy::too_many_arguments)]
pub fn std_dsv_simops_conflicts_typed(
    dive_zone: &[u32],
    dive_from: &[f64],
    dive_to: &[f64],
    other_zone: &[u32],
    other_unit: &[u32],
    other_from: &[f64],
    other_to: &[f64],
    rule_zone: &[u32],
    excl_offsets: &[u32],
    excl_units: &[u32],
) -> Vec<u32> {
    let nd = dive_zone.len().min(dive_from.len()).min(dive_to.len());
    let no = other_zone
        .len()
        .min(other_unit.len())
        .min(other_from.len())
        .min(other_to.len());
    let mut out = Vec::new();

    for d in 0..nd {
        let dz = dive_zone[d];
        let r_hit = rule_zone.iter().position(|&z| z == dz);
        let Some(r) = r_hit else {
            continue;
        };
        if r + 1 >= excl_offsets.len() {
            continue;
        }
        let e0 = excl_offsets[r] as usize;
        let e1 = (excl_offsets[r + 1] as usize).min(excl_units.len());
        let ex = &excl_units[e0..e1];
        let df = dive_from[d];
        let dt = dive_to[d];
        for o in 0..no {
            if other_zone[o] == dz
                && ex.contains(&other_unit[o])
                && other_from[o] < dt
                && df < other_to[o]
            {
                out.push(d as u32);
                out.push(o as u32);
                out.push(r as u32);
            }
        }
    }
    out
}
