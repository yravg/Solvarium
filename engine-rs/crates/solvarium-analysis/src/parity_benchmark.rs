//! Benchmark table parity scorer (Wave 16: `analysis/parity/benchmarkTable.ts`).
//!
//! Zero-JSON typed-array kernel scoring Spider/P6 start, finish, total float, and cost cells.

/// Batch score benchmark table rows.
///
/// For each row `i` in `0..n`:
/// - `stored_s[i]`, `app_s[i]`: stored/app start (`NaN` if absent)
/// - `stored_f[i]`, `app_f[i]`: stored/app finish (`NaN` if absent)
/// - `stored_tf[i]`, `app_tf[i]`: stored/app total float (`NaN` if absent/skipped)
/// - `stored_cost[i]`, `app_cost[i]`: stored/app cost (`NaN` if absent/skipped)
/// - `is_p6_day[i]`: 1 if P6 day-grid mode (exact `diff == 0`), 0 if ms tolerance
/// - `tol_date_ms`, `tol_float_h`, `tol_cost`: tolerances
///
/// Returns `n * 9 + 2` `f64`s:
/// - Per row: `[diff_s, ok_s, diff_f, ok_f, diff_tf, ok_tf, diff_cost, ok_cost, row_ok]`
///   where `ok_*` is `1.0` (pass), `0.0` (fail), `-1.0` (skipped/null), and `row_ok` is `1.0` (pass), `0.0` (fail), `-1.0` (no comparable cells)
/// - Trailing 2 values: `[pass_count, fail_count]`.
#[allow(clippy::too_many_arguments)]
pub fn parity_benchmark_score_typed(
    stored_s: &[f64],
    app_s: &[f64],
    stored_f: &[f64],
    app_f: &[f64],
    stored_tf: &[f64],
    app_tf: &[f64],
    stored_cost: &[f64],
    app_cost: &[f64],
    is_p6_day: &[u8],
    tol_date_ms: f64,
    tol_float_h: f64,
    tol_cost: f64,
) -> Vec<f64> {
    let n = stored_s.len();
    let mut out = Vec::with_capacity(n * 9 + 2);
    let mut pass = 0usize;
    let mut fail = 0usize;

    for i in 0..n {
        let day_mode = is_p6_day[i] != 0;
        let eval_cell = |st: f64, ap: f64, tol: f64, exact_zero: bool| -> (f64, f64) {
            if !st.is_finite() {
                return (f64::NAN, -1.0);
            }
            if !ap.is_finite() {
                return (f64::NAN, 0.0);
            }
            let diff = ap - st;
            let ok = if exact_zero {
                diff == 0.0
            } else {
                diff.abs() <= tol
            };
            (diff, if ok { 1.0 } else { 0.0 })
        };

        let (ds, os) = eval_cell(stored_s[i], app_s[i], tol_date_ms, day_mode);
        let (df, of) = eval_cell(stored_f[i], app_f[i], tol_date_ms, day_mode);
        let (dtf, otf) = if stored_tf[i].is_finite() && app_tf[i].is_finite() {
            let d = app_tf[i] - stored_tf[i];
            (d, if d.abs() <= tol_float_h { 1.0 } else { 0.0 })
        } else {
            (f64::NAN, -1.0)
        };
        let (dc, oc) = if stored_cost[i].is_finite() && app_cost[i].is_finite() {
            let d = app_cost[i] - stored_cost[i];
            (d, if d.abs() <= tol_cost { 1.0 } else { 0.0 })
        } else {
            (f64::NAN, -1.0)
        };

        let oks = [os, of, otf, oc];
        let mut has_any = false;
        let mut all_ok = true;
        for &o in &oks {
            if o >= 0.0 {
                has_any = true;
                if o == 0.0 {
                    all_ok = false;
                }
            }
        }
        let row_ok = if !has_any {
            -1.0
        } else if all_ok {
            pass += 1;
            1.0
        } else {
            fail += 1;
            0.0
        };
        out.extend_from_slice(&[ds, os, df, of, dtf, otf, dc, oc, row_ok]);
    }
    out.push(pass as f64);
    out.push(fail as f64);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn benchmark_score_counts_pass_and_fail() {
        let out = parity_benchmark_score_typed(
            &[1000.0, 1000.0],
            &[1000.0, 200000.0],
            &[5000.0, 5000.0],
            &[5000.0, 5000.0],
            &[0.0, 0.0],
            &[0.0, 0.0],
            &[100.0, 100.0],
            &[100.005, 100.0],
            &[0, 0],
            60000.0,
            0.01,
            0.01,
        );
        assert_eq!(out[8], 1.0);
        assert_eq!(out[17], 0.0);
        assert_eq!(out[18], 1.0);
        assert_eq!(out[19], 1.0);
    }
}
