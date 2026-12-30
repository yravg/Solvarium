use crate::cd_rules::edate_days;

#[allow(clippy::too_many_arguments)]
pub fn cd_register_batch_typed(
    ntp_eff_days: &[i32],
    ntp_stated_days: &[i32],
    ntp_months: &[i32],
    first_sum: &[i32],
    further_sum: &[i32],
    actual_cd1: &[i32],
    fc_cd1: &[i32],
    actual_cd2: &[i32],
    fc_cd2: &[i32],
) -> Vec<i32> {
    let n = ntp_eff_days.len();
    let mut out = Vec::with_capacity(n * 10);
    for i in 0..n {
        let base_eff = edate_days(ntp_eff_days[i], ntp_months[i]);
        let req1 = base_eff + first_sum[i];
        let req2 = req1 + further_sum[i];
        let base_st = edate_days(ntp_stated_days[i], ntp_months[i]);
        let st1 = base_st + first_sum[i];
        let st2 = st1 + further_sum[i];

        for (req, st, act, fc) in [
            (req1, st1, actual_cd1[i], fc_cd1[i]),
            (req2, st2, actual_cd2[i], fc_cd2[i]),
        ] {
            let delta = req - st;
            let (status, days) = if act != i32::MIN {
                (0, req - act)
            } else if fc != i32::MIN {
                let d = req - fc;
                (if d < 0 { 1 } else { 2 }, d)
            } else {
                (3, i32::MIN)
            };
            out.push(req);
            out.push(st);
            out.push(delta);
            out.push(status);
            out.push(days);
        }
    }
    out
}

pub fn cd_key_dates_typed(
    chain_days: &[i32],
    months: &[i32],
    actual_days: &[i32],
    fc_days: &[i32],
) -> Vec<i32> {
    let n = chain_days.len();
    let mut out = Vec::with_capacity(n * 3);
    for i in 0..n {
        let due = edate_days(chain_days[i], months[i]);
        let act = actual_days[i];
        let fc = fc_days[i];
        let (status, days) = if act != i32::MIN {
            (0, due - act)
        } else if fc != i32::MIN {
            let d = due - fc;
            (if d < 0 { 1 } else { 2 }, d)
        } else {
            (3, i32::MIN)
        };
        out.push(due);
        out.push(status);
        out.push(days);
    }
    out
}
