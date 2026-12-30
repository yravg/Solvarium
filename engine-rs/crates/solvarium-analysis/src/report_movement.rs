pub fn report_movement(
    prior_finish: &[f64],
    finish: &[f64],
    prior_float: &[f64],
    total_float: &[f64],
) -> Vec<f64> {
    let n = prior_finish.len();
    if finish.len() != n || prior_float.len() != n || total_float.len() != n {
        return Vec::new();
    }
    let mut values = Vec::with_capacity(n * 2);
    for i in 0..n {
        values.extend([
            finite_delta(prior_finish[i], finish[i]),
            finite_delta(prior_float[i], total_float[i]),
        ]);
    }
    values
}

fn finite_delta(prior: f64, current: f64) -> f64 {
    if prior.is_finite() && current.is_finite() {
        current - prior
    } else {
        f64::NAN
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preserves_missing_fields_and_signed_deltas() {
        let missing = f64::NAN;
        let values = report_movement(
            &[12., missing, 5.],
            &[14., 3., 5.],
            &[4., 0., missing],
            &[-2., 4., 1.],
        );
        assert_eq!(&values[..2], &[2., -6.]);
        assert!(values[2].is_nan());
        assert_eq!(&values[3..5], &[4., 0.]);
        assert!(values[5].is_nan());
        assert!(report_movement(&[12.], &[], &[], &[]).is_empty());
    }
}
