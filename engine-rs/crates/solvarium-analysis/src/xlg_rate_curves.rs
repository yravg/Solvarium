//! XLG Production-Rate Dashboard Curves & Statistics (`app/src/analysis/xlg/rateCurves.ts`).
//!
//! Zero-JSON typed-array port of `lineTable`, `sCurve`, `pearson`, `downtimeSplit`,
//! `repairRates`, `histogram`, and `matrix`.

#[inline]
fn r1(x: f64) -> f64 {
    (x * 10.0 + 0.5).floor() / 10.0
}

#[inline]
fn r2(x: f64) -> f64 {
    (x * 100.0 + 0.5).floor() / 100.0
}

#[inline]
fn r3(x: f64) -> f64 {
    (x * 1000.0 + 0.5).floor() / 1000.0
}

/// Port of `sCurve(series, planRate)` in `analysis/xlg/rateCurves.ts`.
///
/// Output layout: `[total, planDone, actualDone_or_neg1, count[0..n], hours[0..n]]`.
pub fn xlg_rate_scurve_typed(qty: &[f64], prod_min: &[f64], plan_rate: f64) -> Vec<f64> {
    let n = qty.len().min(prod_min.len());
    let mut total = 0.0_f64;
    let mut total_min = 0.0_f64;
    for i in 0..n {
        total += qty[i];
        total_min += prod_min[i];
    }
    let plan_done = (total / plan_rate).ceil();
    let mut c = 0.0_f64;
    let mut m = 0.0_f64;
    let mut actual_done = -1.0_f64;

    let mut out = vec![0.0_f64; 3 + 2 * n];
    for i in 0..n {
        c += qty[i];
        m += prod_min[i];
        out[3 + i] = if total != 0.0 {
            r1(c / total * 100.0)
        } else {
            0.0
        };
        out[3 + n + i] = if total_min != 0.0 {
            r1(m / total_min * 100.0)
        } else {
            0.0
        };
        if actual_done < 0.0 && c >= total {
            actual_done = (i + 1) as f64;
        }
    }
    out[0] = total;
    out[1] = plan_done;
    out[2] = actual_done;
    out
}

/// Port of `pearson(xs, ys)` in `analysis/xlg/rateCurves.ts`.
///
/// Returns `r2(r)` or `f64::NAN` when either side has zero spread.
pub fn xlg_rate_pearson_typed(xs: &[f64], ys: &[f64]) -> f64 {
    let n = xs.len();
    if n != ys.len() || n < 2 {
        return f64::NAN;
    }
    let nf = n as f64;
    let mut sx = 0.0_f64;
    let mut sy = 0.0_f64;
    for i in 0..n {
        sx += xs[i];
        sy += ys[i];
    }
    let mx = sx / nf;
    let my = sy / nf;
    let mut sxy = 0.0_f64;
    let mut sxx = 0.0_f64;
    let mut syy = 0.0_f64;
    for i in 0..n {
        let dx = xs[i] - mx;
        let dy = ys[i] - my;
        sxy += dx * dy;
        sxx += dx * dx;
        syy += dy * dy;
    }
    if sxx != 0.0 && syy != 0.0 {
        r2(sxy / (sxx * syy).sqrt())
    } else {
        f64::NAN
    }
}

/// Port of `histogram(events, bounds)` in `analysis/xlg/rateCurves.ts`.
///
/// Returns bin counts of length `bounds.len() + 1`.
pub fn xlg_rate_histogram_typed(mins: &[f64], bounds: &[f64]) -> Vec<u32> {
    let nb = bounds.len();
    let mut counts = vec![0_u32; nb + 1];
    for &m in mins {
        let mut b = 0;
        while b < nb && m > bounds[b] {
            b += 1;
        }
        counts[b] += 1;
    }
    counts
}

/// Port of `lineTable(lines)` in `analysis/xlg/rateCurves.ts`.
///
/// Output layout: for each line `[avg, perProdH, u]` (3 * n), followed by 7 total fields
/// `[km, layDays, joints, prodH, avg, perProdH, u]`.
pub fn xlg_rate_line_table_typed(
    km: &[f64],
    lay_days: &[f64],
    joints: &[f64],
    prod_h: &[f64],
) -> Vec<f64> {
    let n = km
        .len()
        .min(lay_days.len())
        .min(joints.len())
        .min(prod_h.len());
    let mut out = Vec::with_capacity(n * 3 + 7);
    let mut t_km = 0.0_f64;
    let mut t_lay = 0.0_f64;
    let mut t_jts = 0.0_f64;
    let mut t_ph = 0.0_f64;
    for i in 0..n {
        let l_km = km[i];
        let l_lay = lay_days[i];
        let l_jts = joints[i];
        let l_ph = prod_h[i];
        t_km += l_km;
        t_lay += l_lay;
        t_jts += l_jts;
        t_ph += l_ph;
        out.push(r1(l_jts / l_lay));
        out.push(r2(l_jts / l_ph));
        out.push(r2(l_ph / 24.0 / l_lay));
    }
    out.push(r3(t_km));
    out.push(t_lay);
    out.push(t_jts);
    out.push(t_ph);
    out.push(r1(t_jts / t_lay));
    out.push(r2(t_jts / t_ph));
    out.push(r2(t_ph / 24.0 / t_lay));
    out
}

/// Port of `downtimeSplit(rows, causes)` in `analysis/xlg/rateCurves.ts`.
///
/// `h_flat` is row-major `n_rows x n_causes`.
/// Output layout: `[total, by_cause_h[0..C], by_cause_pct[0..C], by_line_h[0..R]]`.
pub fn xlg_rate_downtime_split_typed(h_flat: &[f64], n_rows: usize, n_causes: usize) -> Vec<f64> {
    let mut by_cause_h = vec![0.0_f64; n_causes];
    let mut by_line_h = vec![0.0_f64; n_rows];
    let mut total = 0.0_f64;
    for (r, line_h) in by_line_h.iter_mut().enumerate().take(n_rows) {
        let row_off = r * n_causes;
        let mut rh = 0.0_f64;
        for (c, cause_h) in by_cause_h.iter_mut().enumerate().take(n_causes) {
            let v = *h_flat.get(row_off + c).unwrap_or(&0.0);
            rh += v;
            *cause_h += v;
        }
        *line_h = rh;
        total += rh;
    }
    let mut out = Vec::with_capacity(1 + 2 * n_causes + n_rows);
    out.push(total);
    out.extend_from_slice(&by_cause_h);
    for &h in &by_cause_h {
        out.push(if total != 0.0 {
            r1(h / total * 100.0)
        } else {
            0.0
        });
    }
    out.extend_from_slice(&by_line_h);
    out
}

/// Port of `repairRates(lines)` in `analysis/xlg/rateCurves.ts`.
///
/// Output layout: `[pct_0..pct_{n-1}, total_repairs, total_joints, total_pct]`.
pub fn xlg_rate_repair_rates_typed(repairs: &[f64], joints: &[f64]) -> Vec<f64> {
    let n = repairs.len().min(joints.len());
    let mut out = Vec::with_capacity(n + 3);
    let mut t_rep = 0.0_f64;
    let mut t_j = 0.0_f64;
    for i in 0..n {
        t_rep += repairs[i];
        t_j += joints[i];
        out.push(r1(repairs[i] / joints[i] * 100.0));
    }
    out.push(t_rep);
    out.push(t_j);
    out.push(r1(t_rep / t_j * 100.0));
    out
}

/// Port of `matrix(m)` in `analysis/xlg/rateCurves.ts`.
///
/// `h_flat` is row-major `n_rows x n_locs`.
/// Output layout: `[lo[0..R], hi[0..R], spread[0..R], col_totals[0..L], grand_total]`.
pub fn xlg_rate_matrix_typed(h_flat: &[f64], n_rows: usize, n_locs: usize) -> Vec<f64> {
    let mut lo = vec![f64::INFINITY; n_rows];
    let mut hi = vec![f64::NEG_INFINITY; n_rows];
    let mut spread = vec![0.0_f64; n_rows];
    let mut col_totals = vec![0.0_f64; n_locs];

    for r in 0..n_rows {
        let row_off = r * n_locs;
        for (c, col_tot) in col_totals.iter_mut().enumerate().take(n_locs) {
            let v = *h_flat.get(row_off + c).unwrap_or(&0.0);
            if v < lo[r] {
                lo[r] = v;
            }
            if v > hi[r] {
                hi[r] = v;
            }
            *col_tot += v;
        }
        spread[r] = hi[r] - lo[r];
    }
    let grand_total: f64 = col_totals.iter().sum();

    let mut out = Vec::with_capacity(3 * n_rows + n_locs + 1);
    out.extend_from_slice(&lo);
    out.extend_from_slice(&hi);
    out.extend_from_slice(&spread);
    out.extend_from_slice(&col_totals);
    out.push(grand_total);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rate_curves_smoke() {
        let sc = xlg_rate_scurve_typed(&[10.0, 20.0, 20.0], &[600.0, 1200.0, 1200.0], 25.0);
        assert_eq!(sc[0], 50.0);
        assert_eq!(sc[1], 2.0);
        assert_eq!(sc[2], 3.0);
        assert_eq!(&sc[3..6], &[20.0, 60.0, 100.0]);
        assert_eq!(
            xlg_rate_pearson_typed(&[1.0, 2.0, 3.0], &[2.0, 4.0, 6.0]),
            1.0
        );
        assert_eq!(
            xlg_rate_histogram_typed(&[5.0, 15.0, 25.0, 35.0], &[10.0, 20.0, 30.0]),
            vec![1, 1, 1, 1]
        );
    }
}
