pub fn field_passage_plans_typed(
    step_counts: &[u32],
    done_counts: &[u32],
    cancelled_flags: &[u8],
    transit_mins: &[f64],
    lead_min: f64,
) -> Vec<f64> {
    let n = step_counts.len();
    let mut approved_cnt = 0_u32;
    let mut cancelled_cnt = 0_u32;
    let mut pending_cnt = 0_u32;
    let mut per = Vec::with_capacity(n * 2);

    for i in 0..n {
        let canc = cancelled_flags[i] != 0;
        let appr = !canc && step_counts[i] > 0 && done_counts[i] == step_counts[i];
        if canc {
            cancelled_cnt += 1;
        } else if appr {
            approved_cnt += 1;
        } else {
            pending_cnt += 1;
        }
        let t = transit_mins[i];
        let needed = if t.is_finite() {
            t - lead_min
        } else {
            f64::NAN
        };
        per.push(if appr { 1.0 } else { 0.0 });
        per.push(needed);
    }
    let mut out = Vec::with_capacity(4 + per.len());
    out.push(n as f64);
    out.push(approved_cnt as f64);
    out.push(cancelled_cnt as f64);
    out.push(pending_cnt as f64);
    out.extend_from_slice(&per);
    out
}

pub fn field_handover_lags_typed(
    effective_day: i32,
    site_memo_day: i32,
    qc_memo_day: i32,
) -> Vec<i32> {
    let site_lag = if effective_day != i32::MIN && site_memo_day != i32::MIN {
        site_memo_day - effective_day
    } else {
        i32::MIN
    };
    let qc_lag = if effective_day != i32::MIN && qc_memo_day != i32::MIN {
        qc_memo_day - effective_day
    } else {
        i32::MIN
    };
    let qc_pending = if qc_memo_day == i32::MIN { 1 } else { 0 };
    vec![site_lag, qc_lag, qc_pending]
}

pub fn field_mws_chain_typed(
    has_coa: &[u8],
    has_rfi: &[u8],
    has_install: &[u8],
    has_planned: &[u8],
) -> Vec<u8> {
    let n = has_coa.len();
    let mut out = Vec::with_capacity(n * 2);
    for i in 0..n {
        let complete = if has_coa[i] != 0 && has_rfi[i] != 0 && has_install[i] != 0 {
            1
        } else {
            0
        };
        let held = if has_planned[i] != 0 && has_coa[i] == 0 {
            1
        } else {
            0
        };
        out.push(complete);
        out.push(held);
    }
    out
}
