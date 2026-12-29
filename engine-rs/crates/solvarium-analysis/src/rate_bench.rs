#[inline]
fn r1(x: f64) -> f64 {
    (x * 10.0 + 0.5).floor() / 10.0
}

#[inline]
fn r2_floor(x: f64) -> f64 {
    (x * 100.0 + 0.5).floor() / 100.0
}

pub fn rate_benchmark_typed(
    a_vals: &[f64],
    b_vals: &[f64],
    same_basis: &[u8],
    factor_vals: &[f64],
) -> Vec<f64> {
    let n = a_vals.len();
    let mut out = Vec::with_capacity(n * 3);
    for i in 0..n {
        if same_basis[i] != 0 {
            out.push(0.0);
            out.push(a_vals[i]);
            out.push(r2_floor(b_vals[i] / a_vals[i]));
        } else if factor_vals[i].is_finite() {
            let conv = r2_floor(a_vals[i] * factor_vals[i]);
            out.push(1.0);
            out.push(conv);
            out.push(r2_floor(b_vals[i] / conv));
        } else {
            out.push(2.0);
            out.push(f64::NAN);
            out.push(f64::NAN);
        }
    }
    out
}

#[allow(clippy::too_many_arguments)]
pub fn rate_tender_estimate_typed(
    joint_m: f64,
    per_prod_h: f64,
    learn: f64,
    first_n: f64,
    start_end_d: f64,
    day_rate_k: f64,
    p50: f64,
    line_avgs: &[f64],
    line_kms: &[f64],
    line_prod_hd: &[f64],
) -> Vec<f64> {
    let n = line_kms.len();
    let learn_d = first_n - first_n / learn;
    let mut lay_sum = 0.0_f64;
    let mut tot_sum = 0.0_f64;
    let mut joints_sum = 0.0_f64;
    let mut per_line = Vec::with_capacity(n * 6);

    for i in 0..n {
        let prod_hd = line_prod_hd[i];
        let joints = ((line_kms[i] * 1000.0) / joint_m + 0.5).floor();
        let rate = per_prod_h * prod_hd;
        let lay_d = joints / rate;
        let total_d = lay_d + learn_d + start_end_d;
        lay_sum += lay_d;
        tot_sum += total_d;
        joints_sum += joints;
        per_line.push(joints);
        per_line.push(r1(rate));
        per_line.push(r1(lay_d));
        per_line.push(r1(learn_d));
        per_line.push(r1(total_d));
        per_line.push((total_d * day_rate_k + 0.5).floor());
    }

    let extra = (n as f64) * (learn_d + start_end_d);
    let mut fast = f64::NEG_INFINITY;
    let mut slow = f64::INFINITY;
    for &v in line_avgs {
        if v > fast {
            fast = v;
        }
        if v < slow {
            slow = v;
        }
    }
    let lo = r1((lay_sum * p50) / fast + extra);
    let hi = r1((lay_sum * p50) / slow + extra);

    let mut out = Vec::with_capacity(6 + per_line.len());
    out.push(joints_sum);
    out.push(r1(tot_sum));
    out.push((tot_sum * day_rate_k + 0.5).floor());
    out.push(r1((tot_sum * day_rate_k) / 1000.0));
    out.push(lo);
    out.push(hi);
    out.extend_from_slice(&per_line);
    out
}
