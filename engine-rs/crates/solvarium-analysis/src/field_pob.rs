//! Offshore POB capacity, daily POB forecast, and certificate/duplicate compliance checks
//! (Wave 11: `analysis/xlg/fieldPob.ts`).

use std::collections::HashMap;

const HOURS_PER_DAY: f64 = 12.0;

/// Aggregates POB capacity per vessel and company group.
/// `beds[v]`: NaN if beds not specified for vessel `v`.
/// Returns:
/// - `[total_pob, total_beds, total_free, total_manhours, vessel_count]`
/// - followed by `n_vessels * (4 + n_groups)` f64s: `[pob, free_or_nan, over, manhours, group_counts...]`
pub fn field_pob_capacity_typed(
    vessel_ids: &[u32],
    group_ids: &[u32],
    beds: &[f64],
    n_vessels: u32,
    n_groups: u32,
) -> Vec<f64> {
    let nv = n_vessels as usize;
    let ng = n_groups as usize;
    let n = vessel_ids.len().min(group_ids.len());

    let mut pob = vec![0u32; nv];
    let mut gcounts = vec![0u32; nv * ng];
    for i in 0..n {
        let v = vessel_ids[i] as usize;
        let g = group_ids[i] as usize;
        if v < nv {
            pob[v] += 1;
            if g < ng {
                gcounts[v * ng + g] += 1;
            }
        }
    }

    let mut tot_pob = 0.0f64;
    let mut tot_beds = 0.0f64;
    let mut tot_free = 0.0f64;
    let mut tot_mh = 0.0f64;
    let mut v_cnt = 0u32;

    let mut out = Vec::with_capacity(5 + nv * (4 + ng));
    out.resize(5, 0.0);

    for v in 0..nv {
        let p = pob[v] as f64;
        let b = if v < beds.len() { beds[v] } else { f64::NAN };
        let free = if b.is_nan() { f64::NAN } else { b - p };
        let over = if !b.is_nan() && p > b { 1.0 } else { 0.0 };
        let mh = p * HOURS_PER_DAY;
        tot_pob += p;
        if !b.is_nan() {
            tot_beds += b;
        }
        if !free.is_nan() {
            tot_free += free;
        }
        tot_mh += mh;
        if pob[v] > 0 {
            v_cnt += 1;
        }
        out.push(p);
        out.push(free);
        out.push(over);
        out.push(mh);
        for g in 0..ng {
            out.push(gcounts[v * ng + g] as f64);
        }
    }

    out[0] = tot_pob;
    out[1] = tot_beds;
    out[2] = tot_free;
    out[3] = tot_mh;
    out[4] = v_cnt as f64;
    out
}

/// Walks daily POB moves per vessel (stable-sorted by `move_day`).
/// Returns per vessel: `[n_moves, (orig_move_idx, start_pob, end_pob, over)...]`.
pub fn field_pob_forecast_typed(
    start_pob: &[f64],
    beds: &[f64],
    move_vessel: &[u32],
    move_day: &[i32],
    move_in: &[f64],
    move_out: &[f64],
    n_vessels: u32,
) -> Vec<f64> {
    let nv = n_vessels as usize;
    let nm = move_vessel
        .len()
        .min(move_day.len())
        .min(move_in.len())
        .min(move_out.len());
    let mut by_v: Vec<Vec<usize>> = vec![Vec::new(); nv];
    for (i, &mv) in move_vessel.iter().enumerate().take(nm) {
        let v = mv as usize;
        if v < nv {
            by_v[v].push(i);
        }
    }
    let mut out = Vec::with_capacity(nv + nm * 4);
    for (v, idxs) in by_v.iter_mut().enumerate() {
        idxs.sort_by_key(|&i| move_day[i]);
        let mut cur = if v < start_pob.len() {
            start_pob[v]
        } else {
            0.0
        };
        let b = if v < beds.len() { beds[v] } else { f64::NAN };
        out.push(idxs.len() as f64);
        for &i in idxs.iter() {
            let s = cur;
            cur = s + move_in[i] - move_out[i];
            let over = if !b.is_nan() && cur > b { cur - b } else { 0.0 };
            out.push(i as f64);
            out.push(s);
            out.push(cur);
            out.push(over);
        }
    }
    out
}

/// Scans POB roster for expired / expiring certificates (deduped by `(person_id, cert)`)
/// and duplicate personnel across the roster.
/// `bosiet_days` / `medical_days`: `i32::MIN` when missing.
/// Returns `[n_exp, (row_idx, cert_kind: 0=bosiet/1=medical)..., n_exping, (row_idx, cert_kind)..., n_dup, (person_id, is_two_vessels)...]`.
pub fn field_pob_cert_checks_typed(
    person_ids: &[u32],
    vessel_ids: &[u32],
    bosiet_days: &[i32],
    medical_days: &[i32],
    ref_day: i32,
    lim_day: i32,
) -> Vec<i32> {
    let n = person_ids
        .len()
        .min(vessel_ids.len())
        .min(bosiet_days.len())
        .min(medical_days.len());

    let mut exp_map: HashMap<(u32, u8), usize> = HashMap::new();
    let mut exp_order: Vec<(u32, u8)> = Vec::new();
    let mut exping_map: HashMap<(u32, u8), usize> = HashMap::new();
    let mut exping_order: Vec<(u32, u8)> = Vec::new();
    let mut seen_order: Vec<u32> = Vec::new();
    let mut seen_vessels: HashMap<u32, Vec<u32>> = HashMap::new();

    for i in 0..n {
        let pid = person_ids[i];
        let vid = vessel_ids[i];
        for &(cert, d) in &[(0u8, bosiet_days[i]), (1u8, medical_days[i])] {
            if d == i32::MIN {
                continue;
            }
            let key = (pid, cert);
            if d < ref_day {
                if let std::collections::hash_map::Entry::Vacant(e) = exp_map.entry(key) {
                    exp_order.push(key);
                    e.insert(i);
                } else {
                    exp_map.insert(key, i);
                }
            } else if d <= lim_day {
                if let std::collections::hash_map::Entry::Vacant(e) = exping_map.entry(key) {
                    exping_order.push(key);
                    e.insert(i);
                } else {
                    exping_map.insert(key, i);
                }
            }
        }
        match seen_vessels.entry(pid) {
            std::collections::hash_map::Entry::Vacant(e) => {
                seen_order.push(pid);
                e.insert(vec![vid]);
            }
            std::collections::hash_map::Entry::Occupied(mut e) => {
                e.get_mut().push(vid);
            }
        }
    }

    let mut out = Vec::new();
    out.push(exp_order.len() as i32);
    for key in &exp_order {
        out.push(exp_map[key] as i32);
        out.push(key.1 as i32);
    }
    out.push(exping_order.len() as i32);
    for key in &exping_order {
        out.push(exping_map[key] as i32);
        out.push(key.1 as i32);
    }
    let dups: Vec<(u32, i32)> = seen_order
        .into_iter()
        .filter_map(|pid| {
            let vs = &seen_vessels[&pid];
            if vs.len() <= 1 {
                return None;
            }
            let first = vs[0];
            let two = if vs.iter().any(|&v| v != first) { 1 } else { 0 };
            Some((pid, two))
        })
        .collect();
    out.push(dups.len() as i32);
    for (pid, two) in dups {
        out.push(pid as i32);
        out.push(two);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_pob_capacity_and_forecast() {
        let cap = field_pob_capacity_typed(&[0, 0, 1], &[0, 1, 0], &[10.0, 20.0], 2, 2);
        assert_eq!(cap[0], 3.0);
        assert_eq!(cap[3], 36.0);
        assert_eq!(cap[4], 2.0);
        let fc = field_pob_forecast_typed(
            &[5.0],
            &[8.0],
            &[0, 0],
            &[2, 1],
            &[4.0, 2.0],
            &[1.0, 0.0],
            1,
        );
        assert_eq!(fc[0], 2.0);
        assert_eq!(fc[1], 1.0);
        assert_eq!(fc[3], 7.0);
        assert_eq!(fc[7], 10.0);
        assert_eq!(fc[8], 2.0);
    }
}
