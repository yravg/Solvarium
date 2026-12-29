//! Risk Register Mapping numeric validation kernel (`app/src/analysis/risk/registerMap.ts`).
//! Zero-JSON typed-array entry point for probability fraction/percent scaling and impact validation.

/// Validate and normalize parsed probability and impact rows for `mapRegister`.
///
/// Inputs per row `i` (`0..n`):
/// - `prob_val[i]`: parsed numeric probability, or `NaN` if unparseable/missing
/// - `prob_is_pct[i]`: `1` if cell had `%` suffix, else `0`
/// - `has_title[i]`: `1` if non-empty title
/// - `has_prob_text[i]`: `1` if raw probability cell was non-empty
/// - `o_val[i]`, `ml_val[i]`, `p_val[i]`: parsed working days (or `NaN`). When `ranged == 0`, `ml_val[i]` holds the single impact column.
/// - `has_ml_text[i]`: `1` if raw ml/impact cell was non-empty
/// - `has_acts[i]`: `1` if at least one activity matched
///
/// Returns `[scale_code, row_0..., row_{n-1}...]` where:
/// - `scale_code`: `0 = null`, `1 = percent`, `2 = fraction`
/// - Per row (6 floats): `[prob_or_nan, o_or_nan, ml_or_nan, p_or_nan, fixed_impact (0/1), problem_bits]`
///   Problem bits:
///   - bit 0 (1): no title
///   - bit 1 (2): prob not a number (when text present)
///   - bit 2 (4): no probability (when text empty)
///   - bit 3 (8): probability outside 0-100%
///   - bit 4 (16): no most likely impact (ranged & o/p present & ml missing)
///   - bit 5 (32): impact not a number of days (when text present)
///   - bit 6 (64): no impact in days (when text empty)
///   - bit 7 (128): impact needs min <= most likely <= max
///   - bit 8 (256): no affected activity
#[allow(clippy::too_many_arguments)]
pub fn register_map_eval_rows_typed(
    prob_val: &[f64],
    prob_is_pct: &[u8],
    has_title: &[u8],
    has_prob_text: &[u8],
    o_val: &[f64],
    ml_val: &[f64],
    p_val: &[f64],
    has_ml_text: &[u8],
    has_acts: &[u8],
    ranged: u8,
) -> Vec<f64> {
    let n = prob_val
        .len()
        .min(prob_is_pct.len())
        .min(has_title.len())
        .min(has_prob_text.len())
        .min(o_val.len())
        .min(ml_val.len())
        .min(p_val.len())
        .min(has_ml_text.len())
        .min(has_acts.len());

    let mut valid_probs = 0usize;
    let mut all_unit_no_pct = true;
    let mut any_lt_one = false;
    for i in 0..n {
        let pv = prob_val[i];
        if pv.is_finite() {
            valid_probs += 1;
            if prob_is_pct[i] != 0 || !(0.0..=1.0).contains(&pv) {
                all_unit_no_pct = false;
            }
            if pv < 1.0 {
                any_lt_one = true;
            }
        }
    }
    let fraction = valid_probs > 0 && all_unit_no_pct && any_lt_one;
    let scale_code = if valid_probs == 0 {
        0.0
    } else if fraction {
        2.0
    } else {
        1.0
    };

    let mut out = Vec::with_capacity(1 + n * 6);
    out.push(scale_code);
    for i in 0..n {
        let mut bits: u32 = 0;
        if has_title[i] == 0 {
            bits |= 1;
        }
        let pv = prob_val[i];
        let prob = if pv.is_finite() {
            let scaled = if fraction { pv * 100.0 } else { pv };
            (scaled * 100.0).round() / 100.0
        } else {
            f64::NAN
        };
        if !prob.is_finite() {
            if has_prob_text[i] != 0 {
                bits |= 2;
            } else {
                bits |= 4;
            }
        } else if !(0.0..=100.0).contains(&prob) {
            bits |= 8;
        }

        let (o, ml, p, fixed) = if ranged != 0 {
            let oo = o_val[i];
            let mm = ml_val[i];
            let pp = p_val[i];
            if !mm.is_finite() && oo.is_finite() && pp.is_finite() {
                bits |= 16;
            }
            (oo, mm, pp, 0.0)
        } else {
            let imp = ml_val[i];
            (imp, imp, imp, if imp.is_finite() { 1.0 } else { 0.0 })
        };

        if !ml.is_finite() && (bits & 16) == 0 {
            if has_ml_text[i] != 0 {
                bits |= 32;
            } else {
                bits |= 64;
            }
        } else if ml.is_finite() && !(o.is_finite() && p.is_finite() && o <= ml && ml <= p) {
            bits |= 128;
        }

        if has_acts[i] == 0 {
            bits |= 256;
        }

        out.push(prob);
        out.push(o);
        out.push(ml);
        out.push(p);
        out.push(fixed);
        out.push(bits as f64);
    }
    out
}
