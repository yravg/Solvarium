use std::collections::{BTreeMap, HashMap};

const MIN_DAY: f64 = 1440.0;

#[inline]
fn day_of(t: f64) -> f64 {
    (t / MIN_DAY).floor() * MIN_DAY
}

#[inline]
fn js_round(x: f64) -> f64 {
    (x + 0.5).floor()
}

#[inline]
fn ym_from_days(z: i64) -> i32 {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as i64;
    let y = y + if m <= 2 { 1 } else { 0 };
    (y as i32) * 12 + (m as i32)
}

pub fn dsv_derive_log_typed(starts: &[f64], end: f64) -> Vec<f64> {
    let n = starts.len();
    let mut out = Vec::with_capacity(n * 5);
    let mut band = 0.0_f64;
    let mut has_prev = false;
    let mut prev_day = 0.0_f64;
    for i in 0..n {
        let s = starts[i];
        let e = if i + 1 < n { starts[i + 1] } else { end };
        if e < s {
            return vec![-(i as f64) - 1.0];
        }
        let day = day_of(s);
        if has_prev && day != prev_day {
            band = if band == 0.0 { 1.0 } else { 0.0 };
        }
        has_prev = true;
        prev_day = day;
        let next_day = if day_of(e) > day { 1.0 } else { 0.0 };
        out.push(e);
        out.push(e - s);
        out.push(next_day);
        out.push(day);
        out.push(band);
    }
    out
}

pub fn dsv_day_check_typed(starts: &[f64], end_refs: &[i32], end: f64) -> Vec<f64> {
    let n = starts.len();
    let mut by: BTreeMap<i64, f64> = BTreeMap::new();
    let mut cause: HashMap<i64, u8> = HashMap::new();
    for i in 0..n {
        let s = starts[i];
        let er = if i < end_refs.len() && end_refs[i] != 0 {
            end_refs[i] as isize
        } else {
            1
        };
        let k = (i as isize) + er;
        let te = if k >= 0 && (k as usize) < n {
            starts[k as usize]
        } else {
            end
        };
        let d = day_of(s) as i64;
        *by.entry(d).or_insert(0.0) += te - s;
        let true_end = if i + 1 < n { starts[i + 1] } else { end };
        if te != true_end {
            cause.insert(d, 1);
        } else {
            let td = day_of(true_end - 1.0) as i64;
            if td > d {
                cause.entry(d).or_insert(2);
                cause.entry(td).or_insert(2);
            }
        }
    }
    let mut out = Vec::with_capacity(by.len() * 3);
    for (day, typed_min) in by {
        let c = if typed_min == MIN_DAY {
            0.0
        } else {
            match cause.get(&day).copied() {
                Some(v) => v as f64,
                None => 3.0,
            }
        };
        out.push(day as f64);
        out.push(typed_min);
        out.push(c);
    }
    out
}

pub fn dsv_breakdowns_typed(
    starts: &[f64],
    ends: &[f64],
    cat_codes: &[u8],
    platform_ids: &[u32],
) -> Vec<f64> {
    let n = starts.len();
    let mut out = Vec::new();
    for i in 0..n {
        if cat_codes[i] != 1 {
            continue;
        }
        let mut close: i64 = -1;
        for j in (i + 1)..n {
            if cat_codes[j] == 2 && platform_ids[j] == platform_ids[i] {
                close = j as i64;
                break;
            }
        }
        let min = if close < 0 {
            ends[n - 1] - starts[i]
        } else {
            starts[close as usize] - starts[i]
        };
        out.push(i as f64);
        out.push(close as f64);
        out.push(min);
    }
    out
}

pub fn dsv_charter_table_typed(
    starts: &[f64],
    ends: &[f64],
    cat_ids: &[u32],
    cat_shares: &[f64],
    claim_flags: &[u8],
    n_cats: u32,
    rate_day: f64,
) -> Vec<f64> {
    let nc = n_cats as usize;
    let mut months: Vec<i32> = Vec::new();
    let mut month_map: HashMap<i32, usize> = HashMap::new();
    let mut cat_by_month: Vec<Vec<f64>> = vec![Vec::new(); nc];
    let mut cat_min: Vec<f64> = vec![0.0; nc];
    let mut cat_seen: Vec<bool> = vec![false; nc];
    let mut per_day: BTreeMap<i64, Vec<f64>> = BTreeMap::new();

    for i in 0..starts.len() {
        let cid = cat_ids[i] as usize;
        if cid >= nc {
            continue;
        }
        let mut s = starts[i];
        let r_end = ends[i];
        while s < r_end {
            cat_seen[cid] = true;
            let d_start = day_of(s);
            let e = r_end.min(d_start + MIN_DAY);
            let dt = e - s;
            let day_num = (d_start / MIN_DAY) as i64;
            let ym = ym_from_days(day_num);
            let mi = match month_map.get(&ym) {
                Some(&idx) => idx,
                None => {
                    let idx = months.len();
                    months.push(ym);
                    month_map.insert(ym, idx);
                    idx
                }
            };
            if cat_by_month[cid].len() <= mi {
                cat_by_month[cid].resize(mi + 1, 0.0);
            }
            cat_by_month[cid][mi] += dt;
            cat_min[cid] += dt;
            let pd = per_day
                .entry(d_start as i64)
                .or_insert_with(|| vec![0.0; nc]);
            pd[cid] += dt;
            s = e;
        }
    }

    let nm = months.len();
    let mut total_min = 0.0_f64;
    let mut usd_by_month = vec![0.0_f64; nm];
    let mut unpaid_by_month = vec![0.0_f64; nm];
    let mut unpaid_usd = 0.0_f64;
    let mut unpaid_min = 0.0_f64;
    let mut cat_usd = vec![0.0_f64; nc];

    for c in 0..nc {
        if !cat_seen[c] {
            continue;
        }
        cat_by_month[c].resize(nm, 0.0);
        let share = cat_shares.get(c).copied().unwrap_or(0.0);
        let u = js_round((cat_min[c] * rate_day * share) / MIN_DAY);
        cat_usd[c] = u;
        total_min += cat_min[c];
        for m in 0..nm {
            let bm = cat_by_month[c][m];
            usd_by_month[m] += js_round((bm * rate_day * share) / MIN_DAY);
            if share == 0.0 {
                unpaid_by_month[m] += js_round((bm * rate_day) / MIN_DAY);
            }
        }
        if share == 0.0 {
            unpaid_usd += js_round((cat_min[c] * rate_day) / MIN_DAY);
            unpaid_min += cat_min[c];
        }
    }

    let mut claim_by_month = vec![0.0_f64; nm];
    let mut claim_usd_by_month = vec![0.0_f64; nm];
    for m in 0..nm {
        for c in 0..nc {
            if !cat_seen[c] || claim_flags.get(c).copied().unwrap_or(0) == 0 {
                continue;
            }
            let bm = cat_by_month[c][m];
            let share = cat_shares.get(c).copied().unwrap_or(0.0);
            claim_by_month[m] += bm;
            claim_usd_by_month[m] += js_round((bm * rate_day * share) / MIN_DAY);
        }
    }
    let total_usd: f64 = usd_by_month.iter().sum();
    let claim_min: f64 = claim_by_month.iter().sum();
    let claim_usd: f64 = claim_usd_by_month.iter().sum();

    let mut out = Vec::new();
    out.push(nm as f64);
    for &ym in &months {
        out.push(ym as f64);
    }
    out.push(total_min);
    out.push(total_usd);
    out.extend_from_slice(&usd_by_month);
    out.push(unpaid_min);
    out.push(unpaid_usd);
    out.extend_from_slice(&unpaid_by_month);
    out.push(claim_min);
    out.push(claim_usd);
    out.extend_from_slice(&claim_by_month);
    out.extend_from_slice(&claim_usd_by_month);
    for c in 0..nc {
        out.push(if cat_seen[c] { 1.0 } else { 0.0 });
        out.push(cat_min[c]);
        out.push(cat_usd[c]);
        if cat_seen[c] {
            out.extend_from_slice(&cat_by_month[c]);
        } else {
            out.resize(out.len() + nm, 0.0);
        }
    }
    out.push(per_day.len() as f64);
    for (day, vec_c) in per_day {
        out.push(day as f64);
        out.extend_from_slice(&vec_c);
    }
    out
}

pub fn dsv_charter_period_typed(
    starts: &[f64],
    ends: &[f64],
    on_hire: f64,
    has_off_hire: u8,
    off_hire: f64,
) -> f64 {
    let mut outside = 0.0_f64;
    for i in 0..starts.len() {
        let s = starts[i];
        let e = ends[i];
        if s < on_hire {
            outside += e.min(on_hire) - s;
        }
        if has_off_hire != 0 && e > off_hire {
            outside += e - s.max(off_hire);
        }
    }
    outside
}
