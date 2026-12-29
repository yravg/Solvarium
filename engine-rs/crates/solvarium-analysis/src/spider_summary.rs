//! Zero-JSON typed-buffer Spider Calendar Working-Days, Interval Union Summary & Topological Order
//! (Wave 8: `app/src/analysis/parity/spiderFloats.ts`).

const DAY_MS: f64 = 86_400_000.0;

/// Merges `[seg_starts[i], seg_ends[i]]` millisecond intervals and counts total merged duration (ms)
/// plus the exact count of distinct UTC calendar days touched by merged intervals or `extra_days`.
///
/// Output: `[total_ms, unique_days_count]`.
pub fn spider_summary_union_typed(
    seg_starts: &[f64],
    seg_ends: &[f64],
    extra_days: &[i32],
) -> Vec<f64> {
    let n = seg_starts.len().min(seg_ends.len());
    let mut segs: Vec<(f64, f64)> = Vec::with_capacity(n);
    for i in 0..n {
        let s = seg_starts[i];
        let e = seg_ends[i];
        if e > s {
            segs.push((s, e));
        }
    }
    segs.sort_by(|a, b| a.0.total_cmp(&b.0));

    let mut total_ms = 0.0_f64;
    let mut day_ranges: Vec<(i64, i64)> = Vec::with_capacity(segs.len() + extra_days.len());

    let mut cs: Option<f64> = None;
    let mut ce: f64 = 0.0;

    for (s, e) in segs {
        match cs {
            None => {
                cs = Some(s);
                ce = e;
            }
            Some(_) if s <= ce => {
                if e > ce {
                    ce = e;
                }
            }
            Some(cur_s) => {
                total_ms += ce - cur_s;
                let d1 = (cur_s / DAY_MS).floor() as i64;
                let d2 = ((ce - 1.0) / DAY_MS).floor() as i64;
                if d2 >= d1 {
                    day_ranges.push((d1, d2));
                }
                cs = Some(s);
                ce = e;
            }
        }
    }
    if let Some(cur_s) = cs {
        total_ms += ce - cur_s;
        let d1 = (cur_s / DAY_MS).floor() as i64;
        let d2 = ((ce - 1.0) / DAY_MS).floor() as i64;
        if d2 >= d1 {
            day_ranges.push((d1, d2));
        }
    }

    for &d in extra_days {
        let dd = d as i64;
        day_ranges.push((dd, dd));
    }

    if day_ranges.is_empty() {
        return vec![total_ms, 0.0];
    }

    day_ranges.sort_unstable_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
    let mut unique_days: i64 = 0;
    let mut cur_lo = day_ranges[0].0;
    let mut cur_hi = day_ranges[0].1;
    for &(lo, hi) in &day_ranges[1..] {
        if lo <= cur_hi + 1 {
            if hi > cur_hi {
                cur_hi = hi;
            }
        } else {
            unique_days += cur_hi - cur_lo + 1;
            cur_lo = lo;
            cur_hi = hi;
        }
    }
    unique_days += cur_hi - cur_lo + 1;

    vec![total_ms, unique_days as f64]
}

/// Kahn's topological sort over `n` nodes and directed edges `(from_idx[k] -> to_idx[k])`.
/// Matches JS `orderOf` queue ordering identically. Returns empty `Vec` if cyclic.
pub fn spider_topo_order_typed(n: usize, from_idx: &[u32], to_idx: &[u32]) -> Vec<i32> {
    let m = from_idx.len().min(to_idx.len());
    let mut indeg = vec![0u32; n];
    let mut counts = vec![0u32; n];
    for k in 0..m {
        let u = from_idx[k] as usize;
        let v = to_idx[k] as usize;
        if u < n && v < n {
            counts[u] += 1;
            indeg[v] += 1;
        }
    }
    let mut off = vec![0usize; n + 1];
    for i in 0..n {
        off[i + 1] = off[i] + counts[i] as usize;
    }
    let mut cur = off[..n].to_vec();
    let mut dst = vec![0u32; off[n]];
    for k in 0..m {
        let u = from_idx[k] as usize;
        let v = to_idx[k] as usize;
        if u < n && v < n {
            dst[cur[u]] = v as u32;
            cur[u] += 1;
        }
    }

    let mut q: Vec<usize> = Vec::with_capacity(n);
    for (i, &deg) in indeg.iter().enumerate() {
        if deg == 0 {
            q.push(i);
        }
    }
    let mut out: Vec<i32> = Vec::with_capacity(n);
    let mut h = 0usize;
    while h < q.len() {
        let x = q[h];
        h += 1;
        out.push(x as i32);
        for &s_u32 in &dst[off[x]..off[x + 1]] {
            let s = s_u32 as usize;
            indeg[s] -= 1;
            if indeg[s] == 0 {
                q.push(s);
            }
        }
    }

    if out.len() == n {
        out
    } else {
        Vec::new()
    }
}

/// Batch calendar working-day counter using binary search + prefix sums over `(cal_starts, cal_ends)`.
pub fn spider_work_days_batch_typed(
    cal_starts: &[f64],
    cal_ends: &[f64],
    req_a: &[f64],
    req_b: &[f64],
) -> Vec<i32> {
    let s_len = cal_starts.len().min(cal_ends.len());
    let q_len = req_a.len().min(req_b.len());
    let mut out = vec![0i32; q_len];
    if s_len == 0 || q_len == 0 {
        return out;
    }

    let mut pref = vec![0i32; s_len];
    let mut c = 0i32;
    let mut ld: Option<i64> = None;
    for k in 0..s_len {
        let d1 = (cal_starts[k] / DAY_MS).floor() as i64;
        let d2 = ((cal_ends[k] - 1.0) / DAY_MS).floor() as i64;
        if d2 >= d1 {
            let dup = if ld == Some(d1) { 1 } else { 0 };
            c += (d2 - d1 + 1 - dup) as i32;
            ld = Some(d2);
        }
        pref[k] = c;
    }

    for q in 0..q_len {
        let a = req_a[q];
        let b = req_b[q];
        if b <= a || a.is_nan() || b.is_nan() {
            out[q] = 0;
            continue;
        }
        let lo = cal_ends[..s_len].partition_point(|&e| e <= a);
        let kk = lo + cal_starts[lo..s_len].partition_point(|&s| s < b);

        let mut n = 0i32;
        let mut last: Option<i64> = None;
        let add_seg = |k: usize, n: &mut i32, last: &mut Option<i64>| {
            let sa = a.max(cal_starts[k]);
            let eb = b.min(cal_ends[k]);
            if eb <= sa || sa.is_nan() || eb.is_nan() {
                return;
            }
            let d1 = (sa / DAY_MS).floor() as i64;
            let d2 = ((eb - 1.0) / DAY_MS).floor() as i64;
            if d2 < d1 {
                return;
            }
            let dup = if *last == Some(d1) { 1 } else { 0 };
            *n += (d2 - d1 + 1 - dup) as i32;
            *last = Some(d2);
        };

        if kk <= lo + 2 {
            for k in lo..kk {
                add_seg(k, &mut n, &mut last);
            }
        } else {
            add_seg(lo, &mut n, &mut last);
            let m1 = lo + 1;
            let m2 = kk - 2;
            let f1 = (cal_starts[m1] / DAY_MS).floor() as i64;
            let l1 = ((cal_ends[m1 - 1] - 1.0) / DAY_MS).floor() as i64;
            let shared = if f1 == l1 { 1 } else { 0 };
            let dup_last = if last == Some(f1) { 1 } else { 0 };
            n += pref[m2] - pref[m1 - 1] + shared - dup_last;
            last = Some(((cal_ends[m2] - 1.0) / DAY_MS).floor() as i64);
            add_seg(kk - 1, &mut n, &mut last);
        }
        out[q] = n;
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn summary_union_and_topo() {
        let res = spider_summary_union_typed(
            &[0.0, 43_200_000.0, 2.0 * DAY_MS],
            &[86_400_000.0, 129_600_000.0, 2.5 * DAY_MS],
            &[5],
        );
        assert_eq!(res[0], 129_600_000.0 + 0.5 * DAY_MS);
        // Days 0, 1, 2, and extra day 5 => 4 unique days
        assert_eq!(res[1], 4.0);

        let ord = spider_topo_order_typed(4, &[0, 0, 1, 2], &[1, 2, 3, 3]);
        assert_eq!(ord, vec![0, 1, 2, 3]);

        let cyc = spider_topo_order_typed(2, &[0, 1], &[1, 0]);
        assert!(cyc.is_empty());
    }
}
