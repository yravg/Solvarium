//! Zero-JSON typed-buffer DCMA 14-point schedule quality evaluator
//! (Wave 8: `app/src/analysis/quality/dcma14.ts`).

const FLAG_INCOMPLETE: u8 = 1 << 0;
const FLAG_LOE: u8 = 1 << 1;
const FLAG_OPEN_END: u8 = 1 << 2;
const FLAG_HARD: u8 = 1 << 3;
const FLAG_TASK: u8 = 1 << 4;
const FLAG_HAS_RES: u8 = 1 << 5;
const FLAG_DONE: u8 = 1 << 6;
const FLAG_NOT_START: u8 = 1 << 7;

const ACT_MASK_LOGIC: i32 = 1 << 0;
const ACT_MASK_HARD: i32 = 1 << 1;
const ACT_MASK_HIGH_FLOAT: i32 = 1 << 2;
const ACT_MASK_NEG_FLOAT: i32 = 1 << 3;
const ACT_MASK_HIGH_DUR: i32 = 1 << 4;
const ACT_MASK_INVALID: i32 = 1 << 5;
const ACT_MASK_NO_RES: i32 = 1 << 6;
const ACT_MASK_MISSED: i32 = 1 << 7;

const LINK_MASK_IN_LP: i32 = 1 << 0;
const LINK_MASK_LEAD: i32 = 1 << 1;
const LINK_MASK_LAG: i32 = 1 << 2;
const LINK_MASK_NON_FS: i32 = 1 << 3;

/// Evaluates all DCMA 14-point activity & link population filters in a single tight pass.
///
/// Output layout (`16 + n + m` elements):
/// - `[0]`: `pop_count` (incomplete && !loe)
/// - `[1]`: `lp_count` (links whose successor is incomplete)
/// - `[2]`: `logic_count` (#1 openEnd in pop)
/// - `[3]`: `leads_count` (#2 lag < 0 in lp)
/// - `[4]`: `lags_count` (#3 lag > 0 in lp)
/// - `[5]`: `fs_count` (#4 type == FS in lp)
/// - `[6]`: `hard_count` (#5 hard in pop)
/// - `[7]`: `high_float_count` (#6 tfWd > floatWd in pop)
/// - `[8]`: `neg_float_count` (#7 tfWd < 0 in pop)
/// - `[9]`: `high_dur_count` (#8 task && rem > durWd in pop)
/// - `[10]`: `invalid_count` (#9 invalid dates in pop)
/// - `[11]`: `no_res_count` (#10 task && !hasRes in pop, when has_resources != 0)
/// - `[12]`: `due_count` (!loe && blF <= DD)
/// - `[13]`: `missed_count` (#11 due && !done)
/// - `[14]`: `done_due_count` (#14 due && done)
/// - `[15]`: `loe_incomplete_count` (loe && incomplete)
/// - `[16..16+n]`: per-activity failure bitmask
/// - `[16+n..16+n+m]`: per-link classification bitmask
#[allow(clippy::too_many_arguments)]
pub fn dcma14_eval_typed(
    act_flags: &[u8],
    tf_wd: &[f64],
    rem_dur: &[f64],
    act_start: &[f64],
    act_finish: &[f64],
    es: &[f64],
    bl_finish: &[f64],
    link_flags: &[u8],
    link_lag: &[f64],
    has_cpm: u8,
    has_resources: u8,
    data_date: f64,
    float_wd: f64,
    dur_wd: f64,
) -> Vec<i32> {
    let n = act_flags
        .len()
        .min(tf_wd.len())
        .min(rem_dur.len())
        .min(act_start.len())
        .min(act_finish.len())
        .min(es.len())
        .min(bl_finish.len());
    let m = link_flags.len().min(link_lag.len());

    let mut out = vec![0i32; 16 + n + m];
    let cpm_ok = has_cpm != 0;
    let res_ok = has_resources != 0;

    let mut pop_count = 0i32;
    let mut logic_count = 0i32;
    let mut hard_count = 0i32;
    let mut high_float_count = 0i32;
    let mut neg_float_count = 0i32;
    let mut high_dur_count = 0i32;
    let mut invalid_count = 0i32;
    let mut no_res_count = 0i32;
    let mut due_count = 0i32;
    let mut missed_count = 0i32;
    let mut done_due_count = 0i32;
    let mut loe_incomplete_count = 0i32;

    for i in 0..n {
        let fl = act_flags[i];
        let incomplete = (fl & FLAG_INCOMPLETE) != 0;
        let loe = (fl & FLAG_LOE) != 0;
        let done = (fl & FLAG_DONE) != 0;
        let mut mask = 0i32;

        if loe && incomplete {
            loe_incomplete_count += 1;
        }

        if incomplete && !loe {
            pop_count += 1;
            if (fl & FLAG_OPEN_END) != 0 {
                logic_count += 1;
                mask |= ACT_MASK_LOGIC;
            }
            if (fl & FLAG_HARD) != 0 {
                hard_count += 1;
                mask |= ACT_MASK_HARD;
            }
            if cpm_ok {
                let tf = tf_wd[i];
                if !tf.is_nan() {
                    if tf > float_wd {
                        high_float_count += 1;
                        mask |= ACT_MASK_HIGH_FLOAT;
                    }
                    if tf < 0.0 {
                        neg_float_count += 1;
                        mask |= ACT_MASK_NEG_FLOAT;
                    }
                }
            }
            let is_task = (fl & FLAG_TASK) != 0;
            if is_task && rem_dur[i] > dur_wd {
                high_dur_count += 1;
                mask |= ACT_MASK_HIGH_DUR;
            }
            let a_s = act_start[i];
            let a_f = act_finish[i];
            let e_s = es[i];
            let is_ns = (fl & FLAG_NOT_START) != 0;
            let inv = (!a_s.is_nan() && a_s > data_date)
                || (!a_f.is_nan() && a_f > data_date)
                || (is_ns && !e_s.is_nan() && e_s < data_date);
            if inv {
                invalid_count += 1;
                mask |= ACT_MASK_INVALID;
            }
            if res_ok && is_task && (fl & FLAG_HAS_RES) == 0 {
                no_res_count += 1;
                mask |= ACT_MASK_NO_RES;
            }
        }

        if !loe {
            let bl_f = bl_finish[i];
            if !bl_f.is_nan() && bl_f <= data_date {
                due_count += 1;
                if done {
                    done_due_count += 1;
                } else {
                    missed_count += 1;
                    mask |= ACT_MASK_MISSED;
                }
            }
        }

        out[16 + i] = mask;
    }

    let mut lp_count = 0i32;
    let mut leads_count = 0i32;
    let mut lags_count = 0i32;
    let mut fs_count = 0i32;

    for j in 0..m {
        let lf = link_flags[j];
        if (lf & 1) == 0 {
            continue;
        }
        lp_count += 1;
        let mut lmask = LINK_MASK_IN_LP;
        let lag = link_lag[j];
        if lag < 0.0 {
            leads_count += 1;
            lmask |= LINK_MASK_LEAD;
        } else if lag > 0.0 {
            lags_count += 1;
            lmask |= LINK_MASK_LAG;
        }
        if ((lf >> 1) & 3) == 0 {
            fs_count += 1;
        } else {
            lmask |= LINK_MASK_NON_FS;
        }
        out[16 + n + j] = lmask;
    }

    out[0] = pop_count;
    out[1] = lp_count;
    out[2] = logic_count;
    out[3] = leads_count;
    out[4] = lags_count;
    out[5] = fs_count;
    out[6] = hard_count;
    out[7] = high_float_count;
    out[8] = neg_float_count;
    out[9] = high_dur_count;
    out[10] = invalid_count;
    out[11] = no_res_count;
    out[12] = due_count;
    out[13] = missed_count;
    out[14] = done_due_count;
    out[15] = loe_incomplete_count;
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dcma14_counts_and_masks() {
        let flags = [
            FLAG_INCOMPLETE | FLAG_TASK | FLAG_OPEN_END | FLAG_NOT_START,
            FLAG_INCOMPLETE | FLAG_TASK | FLAG_HARD | FLAG_HAS_RES,
            FLAG_DONE | FLAG_TASK | FLAG_HAS_RES,
        ];
        let tf = [50.0, -2.0, 0.0];
        let rem = [60.0, 10.0, 0.0];
        let a_s = [f64::NAN, 25.0, 0.0];
        let a_f = [f64::NAN, f64::NAN, 10.0];
        let es = [5.0, 10.0, 0.0];
        let bl_f = [15.0, 30.0, 12.0];
        let l_fl = [1u8, 2u8]; // link 0: incomplete succ + FS (0); link 1: complete succ + SS (1)
        let l_lag = [-2.0, 5.0];

        let out = dcma14_eval_typed(
            &flags, &tf, &rem, &a_s, &a_f, &es, &bl_f, &l_fl, &l_lag, 1, 1, 20.0, 44.0, 44.0,
        );
        assert_eq!(out[0], 2); // pop
        assert_eq!(out[1], 1); // lp (link 0 -> act 1 incomplete; link 1 -> act 2 complete)
        assert_eq!(out[2], 1); // logic
        assert_eq!(out[3], 1); // leads
        assert_eq!(out[4], 0); // lags
        assert_eq!(out[5], 1); // fs
        assert_eq!(out[6], 1); // hard
        assert_eq!(out[7], 1); // high float (50 > 44)
        assert_eq!(out[8], 1); // neg float (-2 < 0)
        assert_eq!(out[9], 1); // high dur (60 > 44)
        assert_eq!(out[10], 2); // invalid (act 0 es=5 < 20 not start; act 1 aS=25 > 20)
        assert_eq!(out[11], 1); // no res (act 0)
        assert_eq!(out[12], 2); // due (act 0 blF=15, act 2 blF=12)
        assert_eq!(out[13], 1); // missed (act 0)
        assert_eq!(out[14], 1); // done due (act 2)
    }
}
