//! ALICE formula RPN batch evaluator & hours-to-days conversion (Wave 16: `analysis/alice/formula.ts`).
//!
//! Zero-JSON typed-array kernels for evaluating compiled arithmetic RPN over N variable sets.

/// Evaluate a compiled RPN formula over `n_sets` variable vectors.
///
/// Opcodes (`ops[k]`):
/// - `0`: push `consts[arg[k]]`
/// - `1`: push `var_matrix[s * n_vars + arg[k]]`
/// - `2`: add (`a + b`)
/// - `3`: sub (`a - b`)
/// - `4`: mul (`a * b`)
/// - `5`: div (`a / b`)
/// - `6`: neg (`-a`)
/// - `7`: `min` of top `arg[k]` values (JS `Math.min` NaN propagation)
/// - `8`: `max` of top `arg[k]` values (JS `Math.max` NaN propagation)
/// - `9`: `ceil(a)`
/// - `10`: `floor(a)`
/// - `11`: `round(a)` (JS `Math.round`: floor(x + 0.5))
/// - `12`: `abs(a)`
///
/// Returns `n_sets` `f64`s (non-finite results become `NaN`).
pub fn alice_formula_eval_rpn_typed(
    ops: &[u8],
    args: &[u32],
    consts: &[f64],
    n_sets: u32,
    n_vars: u32,
    var_matrix: &[f64],
) -> Vec<f64> {
    let ns = n_sets as usize;
    let nv = n_vars as usize;
    let mut out = Vec::with_capacity(ns);
    let mut stack: Vec<f64> = Vec::with_capacity(32);

    for s in 0..ns {
        stack.clear();
        let row_off = s * nv;
        for k in 0..ops.len() {
            match ops[k] {
                0 => stack.push(consts[args[k] as usize]),
                1 => {
                    let vi = args[k] as usize;
                    stack.push(if row_off + vi < var_matrix.len() {
                        var_matrix[row_off + vi]
                    } else {
                        f64::NAN
                    });
                }
                2 => {
                    let b = stack.pop().unwrap_or(f64::NAN);
                    let a = stack.pop().unwrap_or(f64::NAN);
                    stack.push(a + b);
                }
                3 => {
                    let b = stack.pop().unwrap_or(f64::NAN);
                    let a = stack.pop().unwrap_or(f64::NAN);
                    stack.push(a - b);
                }
                4 => {
                    let b = stack.pop().unwrap_or(f64::NAN);
                    let a = stack.pop().unwrap_or(f64::NAN);
                    stack.push(a * b);
                }
                5 => {
                    let b = stack.pop().unwrap_or(f64::NAN);
                    let a = stack.pop().unwrap_or(f64::NAN);
                    stack.push(a / b);
                }
                6 => {
                    let a = stack.pop().unwrap_or(f64::NAN);
                    stack.push(-a);
                }
                7 => {
                    let argc = args[k] as usize;
                    if argc == 0 {
                        stack.push(f64::INFINITY);
                    } else {
                        let start = stack.len().saturating_sub(argc);
                        let mut acc = f64::INFINITY;
                        for &v in &stack[start..] {
                            if v.is_nan() {
                                acc = f64::NAN;
                                break;
                            }
                            if v < acc {
                                acc = v;
                            }
                        }
                        stack.truncate(start);
                        stack.push(acc);
                    }
                }
                8 => {
                    let argc = args[k] as usize;
                    if argc == 0 {
                        stack.push(f64::NEG_INFINITY);
                    } else {
                        let start = stack.len().saturating_sub(argc);
                        let mut acc = f64::NEG_INFINITY;
                        for &v in &stack[start..] {
                            if v.is_nan() {
                                acc = f64::NAN;
                                break;
                            }
                            if v > acc {
                                acc = v;
                            }
                        }
                        stack.truncate(start);
                        stack.push(acc);
                    }
                }
                9 => {
                    let a = stack.pop().unwrap_or(f64::NAN);
                    stack.push(a.ceil());
                }
                10 => {
                    let a = stack.pop().unwrap_or(f64::NAN);
                    stack.push(a.floor());
                }
                11 => {
                    let a = stack.pop().unwrap_or(f64::NAN);
                    stack.push((a + 0.5).floor());
                }
                12 => {
                    let a = stack.pop().unwrap_or(f64::NAN);
                    stack.push(a.abs());
                }
                _ => stack.push(f64::NAN),
            }
        }
        let val = stack.last().copied().unwrap_or(f64::NAN);
        out.push(if val.is_finite() { val } else { f64::NAN });
    }
    out
}

/// Evaluate an RPN formula over `n_sets` and return `[min, max]` (or `[NaN, NaN]` if any set fails).
pub fn alice_formula_range_typed(
    ops: &[u8],
    args: &[u32],
    consts: &[f64],
    n_sets: u32,
    n_vars: u32,
    var_matrix: &[f64],
) -> Vec<f64> {
    let vals = alice_formula_eval_rpn_typed(ops, args, consts, n_sets, n_vars, var_matrix);
    if vals.is_empty() {
        return vec![f64::INFINITY, f64::NEG_INFINITY];
    }
    let mut mn = f64::INFINITY;
    let mut mx = f64::NEG_INFINITY;
    for v in vals {
        if v.is_nan() {
            return vec![f64::NAN, f64::NAN];
        }
        if v < mn {
            mn = v;
        }
        if v > mx {
            mx = v;
        }
    }
    vec![mn, mx]
}

/// Batch convert hours to whole working days (`max(0, ceil(h / hpd - 1e-6))`).
pub fn alice_hours_to_days_batch_typed(hours: &[f64], hpd: f64) -> Vec<i32> {
    hours
        .iter()
        .map(|&h| ((h / hpd - 1e-6).ceil().max(0.0)) as i32)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn eval_rpn_and_range() {
        // var0 / var1
        let ops = [1u8, 1, 5];
        let args = [0u32, 1, 0];
        let range = alice_formula_range_typed(&ops, &args, &[], 2, 2, &[16.0, 2.0, 24.0, 3.0]);
        assert_eq!(range, vec![8.0, 8.0]);
        assert_eq!(
            alice_hours_to_days_batch_typed(&[8.0, 8.5, 0.0], 8.0),
            vec![1, 2, 0]
        );
    }
}
