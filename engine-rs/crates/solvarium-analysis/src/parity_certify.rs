//! Wave 14 #11: `analysis/parity/certify.ts` — P6 self-contradiction certificate solver (all 4 passes + fixed-point).

/// Certificate class codes:
/// 0=none, 1=early, 2=late, 3=link, 4=chain, 5=calendar, 6=derived.
/// Field indices per task: 0=ES, 1=EF, 2=LS, 3=LF, 4=TF, 5=FF.
/// `status`: 0=NotStart, 1=Active, 2=Complete.
/// `succ_type`: 0=FS, 1=SS, 2=FF, 3=SF.
/// Output: `n * 6 + 6` u8/u32 packed as `Vec<u32>`:
///   first `n * 6`: certificate class code (0..6) for `(task i, field f)`
///   last `6`: counts for classes 1..=6 (`early, late, link, chain, calendar, derived`).
#[allow(clippy::too_many_arguments)]
pub fn parity_certify_fixedpoint_typed(
    n: usize,
    live: &[u8],
    late_carrier: &[u8],
    status: &[u8],
    has_exp_end: &[u8],
    not_start_ok: &[u8],
    not_late_ok: &[u8],
    has_mand: &[u8],
    stale_cal: &[u8],
    dd_idx: &[f64],
    es_idx: &[f64],
    ls_idx: &[f64],
    lf_idx: &[f64],
    dur: &[f64],
    max_in_idx: &[f64],
    fin_lim_idx: &[f64],
    has_scd_end: u8,
    retained_logic: u8,
    pred_off: &[u32],
    pred_from: &[u32],
    pred_aref_idx: &[f64],
    succ_off: &[u32],
    succ_to: &[u32],
    succ_type: &[u8],
    succ_arls_idx: &[f64],
    succ_same_cal: &[u8],
    succ_lag: &[f64],
    lag_cal_blocked: u8,
    has_ext_ref_eq_es: &[u8],
    has_ext_rls_eq_lf: &[u8],
    has_fin_eq_lf: &[u8],
    ext_rls_all_have_arls: &[u8],
    ext_rls_all_lt: &[u8],
) -> Vec<u32> {
    let mut cert = vec![0_u32; n * 6];
    let mut counts = [0_u32; 7];

    let mark =
        |cert: &mut [u32], counts: &mut [u32; 7], i: usize, cls: u32, fields: &[usize]| -> bool {
            let mut added = false;
            let base = i * 6;
            for &f in fields {
                if cert[base + f] == 0 {
                    cert[base + f] = cls;
                    added = true;
                }
            }
            if added {
                counts[cls as usize] += 1;
            }
            added
        };

    const F_EARLY: [usize; 4] = [0, 1, 4, 5];
    const F_LATE: [usize; 3] = [2, 3, 4];
    const F_CAL: [usize; 6] = [0, 1, 2, 3, 4, 5];

    let late_vs = |i: usize, l_type: u8, arls_i: f64| -> Option<(f64, f64)> {
        if !arls_i.is_finite() {
            return None;
        }
        if l_type == 0 || l_type == 2 {
            // FS / FF
            let lf = lf_idx[i];
            if lf.is_finite() {
                Some((lf, arls_i))
            } else {
                None
            }
        } else {
            let d = if status[i] == 2 { 0.0 } else { dur[i] };
            if status[i] == 1 {
                let lf = lf_idx[i];
                if lf.is_finite() {
                    Some((lf, arls_i + 2.0 * d))
                } else {
                    None
                }
            } else {
                let ls = ls_idx[i];
                if ls.is_finite() {
                    Some((ls, arls_i + d))
                } else {
                    None
                }
            }
        }
    };

    // Pass 1: direct certificates (calendar, early, link, late)
    for i in 0..n {
        if late_carrier[i] == 0 {
            continue;
        }
        let ss = succ_off[i] as usize;
        let se = succ_off[i + 1] as usize;
        let ps = pred_off[i] as usize;
        let pe = pred_off[i + 1] as usize;

        if live[i] == 0 {
            let mut has_link = false;
            for q in ss..se {
                if let Some((a, b)) = late_vs(i, succ_type[q], succ_arls_idx[q])
                    && a > b
                {
                    has_link = true;
                    break;
                }
            }
            if has_link {
                mark(&mut cert, &mut counts, i, 3, &F_LATE);
            }
            continue;
        }

        if stale_cal[i] != 0 {
            mark(&mut cert, &mut counts, i, 5, &F_CAL);
            continue;
        }

        // early
        if status[i] == 0
            && ps == pe
            && es_idx[i].is_finite()
            && has_exp_end[i] == 0
            && not_start_ok[i] != 0
            && es_idx[i] > max_in_idx[i]
        {
            mark(&mut cert, &mut counts, i, 1, &F_EARLY);
        }

        // link
        if retained_logic != 0 && has_mand[i] == 0 {
            let mut has_link = false;
            for q in ss..se {
                if let Some((a, b)) = late_vs(i, succ_type[q], succ_arls_idx[q])
                    && a > b
                {
                    has_link = true;
                    break;
                }
            }
            if has_link {
                mark(&mut cert, &mut counts, i, 3, &F_LATE);
                continue;
            }
        }

        if has_exp_end[i] != 0 {
            continue;
        }

        // late
        if not_late_ok[i] != 0
            && has_scd_end != 0
            && ext_rls_all_have_arls[i] != 0
            && ext_rls_all_lt[i] != 0
            && lf_idx[i].is_finite()
            && fin_lim_idx[i].is_finite()
            && lf_idx[i] < fin_lim_idx[i]
        {
            let mut all_ok = true;
            for q in ss..se {
                if let Some((a, b)) = late_vs(i, succ_type[q], succ_arls_idx[q]) {
                    if a >= b || a.is_nan() || b.is_nan() {
                        all_ok = false;
                        break;
                    }
                } else {
                    all_ok = false;
                    break;
                }
            }
            if all_ok {
                mark(&mut cert, &mut counts, i, 2, &F_LATE);
            }
        }
    }

    // Pass 2: chain
    for i in 0..n {
        if late_carrier[i] == 0 || cert[i * 6 + 3] != 0 || retained_logic == 0 || has_mand[i] != 0 {
            continue;
        }
        let d = if status[i] == 2 { 0.0 } else { dur[i] };
        let ss = succ_off[i] as usize;
        let se = succ_off[i + 1] as usize;
        for q in ss..se {
            let j = succ_to[q] as usize;
            if cert[j * 6 + 2] != 3 || succ_same_cal[q] == 0 {
                continue;
            }
            if succ_lag[q] != 0.0 && lag_cal_blocked != 0 {
                continue;
            }
            let dj = if status[j] == 2 { 0.0 } else { dur[j] };
            let jss = succ_off[j] as usize;
            let jse = succ_off[j + 1] as usize;
            let mut ls_min = f64::INFINITY;
            let mut any_lim = false;
            for m in jss..jse {
                let arls_m = succ_arls_idx[m];
                if !arls_m.is_finite() {
                    continue;
                }
                let mt = succ_type[m];
                let lim = if mt == 0 || mt == 2 {
                    arls_m - dj
                } else {
                    arls_m + dj
                };
                if lim < ls_min {
                    ls_min = lim;
                }
                any_lim = true;
            }
            if !any_lim {
                continue;
            }
            let lf_j = ls_min + dj;
            let lt = succ_type[q];
            let bound = (if lt == 0 || lt == 1 { ls_min } else { lf_j }) - succ_lag[q];
            let to_fin = lt == 0 || lt == 2;
            let violated = if status[i] == 1 {
                lf_idx[i].is_finite() && lf_idx[i] > (if to_fin { bound } else { bound + d })
            } else {
                ls_idx[i].is_finite() && ls_idx[i] > (if to_fin { bound - d } else { bound })
            };
            if violated {
                mark(&mut cert, &mut counts, i, 4, &F_LATE);
                break;
            }
        }
    }

    // Pass 3: derived fixed point
    loop {
        let mut changed = false;
        for i in 0..n {
            if late_carrier[i] == 0 {
                continue;
            }
            // early derived
            if cert[i * 6] == 0
                && has_exp_end[i] == 0
                && status[i] == 0
                && es_idx[i].is_finite()
                && not_start_ok[i] != 0
                && es_idx[i] > dd_idx[i]
                && has_ext_ref_eq_es[i] == 0
            {
                let ps = pred_off[i] as usize;
                let pe = pred_off[i + 1] as usize;
                let mut at_cnt = 0_u32;
                let mut all_cert = true;
                for q in ps..pe {
                    let aref = pred_aref_idx[q];
                    if aref.is_finite() && aref == es_idx[i] {
                        at_cnt += 1;
                        let from = pred_from[q] as usize;
                        if cert[from * 6 + 1] == 0 && cert[from * 6] == 0 {
                            all_cert = false;
                            break;
                        }
                    }
                }
                if at_cnt > 0 && all_cert && mark(&mut cert, &mut counts, i, 6, &F_EARLY) {
                    changed = true;
                }
            }
            // late derived
            if cert[i * 6 + 3] == 0
                && not_late_ok[i] != 0
                && has_ext_rls_eq_lf[i] == 0
                && has_fin_eq_lf[i] == 0
            {
                let ss = succ_off[i] as usize;
                let se = succ_off[i + 1] as usize;
                let mut at_cnt = 0_u32;
                let mut all_cert = true;
                for q in ss..se {
                    if let Some((a, b)) = late_vs(i, succ_type[q], succ_arls_idx[q])
                        && a == b
                    {
                        at_cnt += 1;
                        let to = succ_to[q] as usize;
                        if cert[to * 6 + 2] == 0 && cert[to * 6 + 3] == 0 {
                            all_cert = false;
                            break;
                        }
                    }
                }
                if at_cnt > 0 && all_cert && mark(&mut cert, &mut counts, i, 6, &F_LATE) {
                    changed = true;
                }
            }
        }
        if !changed {
            break;
        }
    }

    let mut out = Vec::with_capacity(n * 6 + 6);
    out.extend_from_slice(&cert);
    out.extend_from_slice(&counts[1..=6]);
    out
}
