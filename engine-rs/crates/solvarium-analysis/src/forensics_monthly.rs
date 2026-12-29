//! Wave 14 #6: `analysis/forensics/monthly.ts` — PMR monthly period metrics (MIP 3.3).

/// Compute all PMR monthly period metric counts, SPI(t), and float averages in one pass.
/// `mile_kind`: 0=normal, 1=start, 2=finish.
/// `bl_start_day` / `bl_fin_day`: `i32::MIN` when null.
/// `cur_tf`: `f64::NAN` when null (treated as 0 for critTf and F).
/// Output: 21 f64s:
///   `[0]` ps, `[1]` pss, `[2]` psn, `[3]` pf, `[4]` pff, `[5]` pfn,
///   `[6]` blDur, `[7]` curDur, `[8]` spit_or_nan,
///   `[9]` avgf_or_nan, `[10]` cps, `[11]` cpss, `[12]` cpsn,
///   `[13]` cpf, `[14]` cpff, `[15]` cpfn,
///   `[16]` avgn_or_nan, `[17]` near, `[18]` neg, `[19]` crit0, `[20]` f_len.
#[allow(clippy::too_many_arguments)]
pub fn forensics_monthly_metrics_typed(
    is_loe: &[u8],
    in_base: &[u8],
    mile_kind: &[u8],
    started: &[u8],
    done: &[u8],
    underway: &[u8],
    bl_start_day: &[i32],
    bl_fin_day: &[i32],
    cur_tf: &[f64],
    base_dur: &[f64],
    cur_span: &[f64],
    from_day: i32,
    to_day: i32,
    near_wd: f64,
) -> Vec<f64> {
    let n = is_loe.len();
    let mut ps = 0_u32;
    let mut pss = 0_u32;
    let mut psn = 0_u32;
    let mut pf = 0_u32;
    let mut pff = 0_u32;
    let mut pfn = 0_u32;
    let mut cps = 0_u32;
    let mut cpss = 0_u32;
    let mut cpsn = 0_u32;
    let mut cpf = 0_u32;
    let mut cpff = 0_u32;
    let mut cpfn = 0_u32;
    let mut bl_dur = 0.0_f64;
    let mut cur_dur = 0.0_f64;

    let mut f_len = 0_u32;
    let mut f_sum = 0.0_f64;
    let mut near = 0_u32;
    let mut near_sum = 0.0_f64;
    let mut neg = 0_u32;
    let mut crit0 = 0_u32;

    for i in 0..n {
        if is_loe[i] != 0 {
            continue;
        }
        let tf_raw = cur_tf[i];
        let tf_round = if tf_raw.is_finite() {
            tf_raw.round()
        } else {
            0.0
        };
        let is_crit = tf_round <= near_wd;

        if in_base[i] != 0 {
            let mk = mile_kind[i];
            let s_day = bl_start_day[i];
            if mk != 2 && s_day != i32::MIN && s_day >= from_day && s_day <= to_day {
                ps += 1;
                if started[i] != 0 {
                    pss += 1;
                } else {
                    psn += 1;
                }
                if is_crit {
                    cps += 1;
                    if started[i] != 0 {
                        cpss += 1;
                    } else {
                        cpsn += 1;
                    }
                }
            }
            let f_day = bl_fin_day[i];
            if mk != 1 && f_day != i32::MIN && f_day >= from_day && f_day <= to_day {
                pf += 1;
                if done[i] != 0 {
                    pff += 1;
                } else {
                    pfn += 1;
                }
                if is_crit {
                    cpf += 1;
                    if done[i] != 0 {
                        cpff += 1;
                    } else {
                        cpfn += 1;
                    }
                }
            }
        }

        if underway[i] != 0 && base_dur[i] > 0.0 {
            bl_dur += base_dur[i];
            cur_dur += cur_span[i];
        }

        if done[i] == 0 {
            f_len += 1;
            f_sum += tf_round;
            if tf_round <= near_wd {
                near += 1;
                near_sum += tf_round;
            }
            if tf_round < 0.0 {
                neg += 1;
            }
            if tf_round <= 0.0 {
                crit0 += 1;
            }
        }
    }

    let spit = if cur_dur != 0.0 {
        bl_dur / cur_dur
    } else {
        f64::NAN
    };
    let avgf = if f_len > 0 {
        f_sum / (f_len as f64)
    } else {
        f64::NAN
    };
    let avgn = if near > 0 {
        near_sum / (near as f64)
    } else {
        f64::NAN
    };

    vec![
        ps as f64,
        pss as f64,
        psn as f64,
        pf as f64,
        pff as f64,
        pfn as f64,
        bl_dur,
        cur_dur,
        spit,
        avgf,
        cps as f64,
        cpss as f64,
        cpsn as f64,
        cpf as f64,
        cpff as f64,
        cpfn as f64,
        avgn,
        near as f64,
        neg as f64,
        crit0 as f64,
        f_len as f64,
    ]
}
