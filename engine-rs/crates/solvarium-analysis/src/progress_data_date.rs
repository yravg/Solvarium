//! Data date check kernel (`app/src/analysis/progress/dataDate.ts`).

/// Checks `status_ms` (`NaN` when missing) against `actual_ms` array (`NaN` entries ignored).
/// Returns `[dataDate_or_NaN, latestActual_or_NaN, issue_code]` where:
/// `0.0 = null`, `1.0 = missing`, `2.0 = early`.
pub fn progress_check_data_date_typed(status_ms: f64, actual_ms: &[f64]) -> Vec<f64> {
    let mut has_actual = false;
    let mut latest = f64::NEG_INFINITY;
    for &v in actual_ms {
        if v.is_finite() && (!has_actual || v > latest) {
            latest = v;
            has_actual = true;
        }
    }
    let data_date = if status_ms.is_finite() {
        status_ms
    } else {
        f64::NAN
    };
    let latest_out = if has_actual { latest } else { f64::NAN };
    let issue = if !has_actual {
        0.0
    } else if !data_date.is_finite() {
        1.0
    } else if data_date < latest {
        2.0
    } else {
        0.0
    };
    vec![data_date, latest_out, issue]
}
