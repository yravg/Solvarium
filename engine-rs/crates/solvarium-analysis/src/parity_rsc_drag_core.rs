//! Spider resource-drag working-units to hours/days converter (`app/src/analysis/parity/rscDragCore.ts`).

/// Converts working units per task into `[h, d]` pairs (`[NaN, NaN]` when input is `NaN`).
pub fn parity_rsc_drag_map_typed(
    unit: f64,
    units_by_task: &[f64],
    cal_hpd: &[f64],
) -> Vec<f64> {
    let n = units_by_task.len().min(cal_hpd.len());
    let u = 3_600_000.0 / unit;
    let inv_u = 1.0 / u;
    let mut out = Vec::with_capacity(n * 2);
    for i in 0..n {
        let val = units_by_task[i];
        if !val.is_finite() {
            out.push(f64::NAN);
            out.push(f64::NAN);
            continue;
        }
        let h = val * inv_u;
        let hpd = if cal_hpd[i].is_finite() && cal_hpd[i] > 0.0 {
            cal_hpd[i]
        } else {
            8.0
        };
        out.push(h);
        out.push(h / hpd);
    }
    out
}
