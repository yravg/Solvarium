#[inline]
pub fn civil_from_days(z: i32) -> (i32, i32, i32) {
    let z = (z as i64) + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as i32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as i32;
    let y = (y + if m <= 2 { 1 } else { 0 }) as i32;
    (y, m, d)
}

#[inline]
pub fn days_from_civil(y: i32, m: i32, d: i32) -> i32 {
    let y = (y as i64) - if m <= 2 { 1 } else { 0 };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = (y - era * 400) as u64;
    let mp = if m > 2 {
        (m - 3) as u64
    } else {
        (m + 9) as u64
    };
    let doy = (153 * mp + 2) / 5 + (d as u64) - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    (era * 146_097 + (doe as i64) - 719_468) as i32
}

#[inline]
pub fn edate_days(epoch_days: i32, months: i32) -> i32 {
    let (y, m, d) = civil_from_days(epoch_days);
    let idx = y * 12 + (m - 1) + months;
    let y2 = idx.div_euclid(12);
    let m2 = idx.rem_euclid(12);
    if !(0..=9999).contains(&y2) {
        return i32::MIN;
    }
    let leap = (y2 % 4 == 0 && y2 % 100 != 0) || y2 % 400 == 0;
    let last = match m2 {
        0 | 2 | 4 | 6 | 7 | 9 | 11 => 31,
        3 | 5 | 8 | 10 => 30,
        _ => {
            if leap {
                29
            } else {
                28
            }
        }
    };
    days_from_civil(y2, m2 + 1, d.min(last))
}

pub fn cd_edate_batch_typed(epoch_days: &[i32], months: &[i32]) -> Vec<i32> {
    let n = epoch_days.len().min(months.len());
    let mut out = Vec::with_capacity(n);
    for i in 0..n {
        out.push(edate_days(epoch_days[i], months[i]));
    }
    out
}

pub fn cd_ntp_chain_typed(stated_days: &[i32], has_stated: &[u8], intervals: &[i32]) -> Vec<i32> {
    let n = intervals.len();
    let mut out = Vec::with_capacity(n * 2);
    let mut has_next = false;
    let mut next_day = 0_i32;
    for i in 0..n {
        let computed = if has_next {
            next_day
        } else if has_stated[i] != 0 {
            stated_days[i]
        } else {
            return vec![i32::MIN, i as i32];
        };
        let delta = if has_stated[i] != 0 {
            stated_days[i] - computed
        } else {
            i32::MIN
        };
        out.push(computed);
        out.push(delta);
        next_day = computed + intervals[i];
        has_next = true;
    }
    out
}

#[allow(clippy::too_many_arguments)]
pub fn cd_from_ntp_typed(
    effective_day: i32,
    months: i32,
    first_qty: &[i32],
    first_rule_days: &[i32],
    first_struck: &[u8],
    further_qty: &[i32],
    further_rule_days: &[i32],
    further_struck: &[u8],
    ext_days: &[i32],
    ext_cd: &[u8],
    ext_approved: &[u8],
) -> Vec<i32> {
    let base = edate_days(effective_day, months);
    if base == i32::MIN {
        return vec![i32::MIN];
    }
    let mut s1 = 0_i32;
    let mut s2 = 0_i32;
    let mut term_days = Vec::with_capacity(first_qty.len() + further_qty.len() + ext_days.len());

    for i in 0..first_qty.len() {
        let d = if first_struck[i] != 0 {
            0
        } else {
            first_qty[i] * first_rule_days[i]
        };
        s1 += d;
        term_days.push(d);
    }
    for i in 0..ext_days.len() {
        if ext_cd[i] == 1 {
            let d = if ext_approved[i] != 0 { ext_days[i] } else { 0 };
            s1 += d;
            term_days.push(d);
        }
    }
    for i in 0..further_qty.len() {
        let d = if further_struck[i] != 0 {
            0
        } else {
            further_qty[i] * further_rule_days[i]
        };
        s2 += d;
        term_days.push(d);
    }
    for i in 0..ext_days.len() {
        if ext_cd[i] == 2 {
            let d = if ext_approved[i] != 0 { ext_days[i] } else { 0 };
            s2 += d;
            term_days.push(d);
        }
    }
    let cd1 = base + s1;
    let cd2 = cd1 + s2;
    let mut out = Vec::with_capacity(3 + term_days.len());
    out.push(base);
    out.push(cd1);
    out.push(cd2);
    out.extend_from_slice(&term_days);
    out
}

pub fn cd_time_to_cd_typed(
    start_days: &[i32],
    req_days: &[i32],
    data_dates: &[i32],
    has_actual: &[u8],
    fc_offsets: &[u32],
    fc_finish_days: &[i32],
) -> Vec<f64> {
    let n = start_days.len();
    let mut out = Vec::with_capacity(n * 3 + fc_finish_days.len());
    for i in 0..n {
        let span = req_days[i] - start_days[i];
        if span <= 0 {
            return vec![f64::NAN, i as f64];
        }
        let left = req_days[i] - data_dates[i];
        let used = ((data_dates[i] - start_days[i]) as f64) / (span as f64);
        let band = if has_actual[i] != 0 {
            0.0
        } else if left < 0 {
            1.0
        } else if left <= 30 {
            2.0
        } else if left <= 90 {
            3.0
        } else {
            4.0
        };
        out.push(left as f64);
        out.push(used);
        out.push(band);
    }
    for i in 0..n {
        let lo = fc_offsets[i] as usize;
        let hi = fc_offsets[i + 1] as usize;
        for &fd in &fc_finish_days[lo..hi] {
            out.push((req_days[i] - fd) as f64);
        }
    }
    out
}
