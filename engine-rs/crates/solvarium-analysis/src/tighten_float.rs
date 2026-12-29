//! SchedGen float-tightening network pass (`app/src/schedgen/generate/network.ts` `tightenFloat`).
//!
//! Iteratively solves calendar-aware integer CPM, selects the highest-float non-skipped activity
//! exceeding `limit_days`, checks ancestor/descendant reachability to guarantee acyclicity, and
//! adds FS (lag 0) links up to 400 iterations without moving project finish.

struct FlatCal<'a> {
    wl_off: &'a [u32],
    wl: &'a [i32],
    fi_off: &'a [u32],
    fi: &'a [i32],
    ib_off: &'a [u32],
    ib: &'a [i32],
    hz: &'a [i32],
}

impl<'a> FlatCal<'a> {
    #[inline]
    fn wl_slice(&self, c: usize) -> &[i32] {
        let a = self.wl_off[c] as usize;
        let b = self.wl_off[c + 1] as usize;
        &self.wl[a..b]
    }

    #[inline]
    fn fi_slice(&self, c: usize) -> &[i32] {
        let a = self.fi_off[c] as usize;
        let b = self.fi_off[c + 1] as usize;
        &self.fi[a..b]
    }

    #[inline]
    fn ib_slice(&self, c: usize) -> &[i32] {
        let a = self.ib_off[c] as usize;
        let b = self.ib_off[c + 1] as usize;
        &self.ib[a..b]
    }

    #[inline]
    fn add_work(&self, c: usize, s: i32, d: i32) -> i32 {
        if d <= 0 {
            return s;
        }
        let h = self.hz[c];
        let cl = s.clamp(0, h) as usize;
        let i = self.fi_slice(c)[cl];
        let k = i + d - 1;
        let wl = self.wl_slice(c);
        if k < 0 || (k as usize) >= wl.len() {
            h + 1
        } else {
            wl[k as usize] + 1
        }
    }

    #[inline]
    fn min_start_for_finish(&self, c: usize, x: i32, d: i32) -> i32 {
        if d <= 0 {
            return x;
        }
        let wl = self.wl_slice(c);
        if wl.is_empty() {
            return self.hz[c] + 1;
        }
        let mut lo: i32 = 0;
        let mut hi: i32 = (wl.len() as i32) - 1;
        let mut j: i32 = -1;
        while lo <= hi {
            let m = (lo + hi) >> 1;
            if wl[m as usize] + 1 >= x {
                j = m;
                hi = m - 1;
            } else {
                lo = m + 1;
            }
        }
        if j < 0 {
            return self.hz[c] + 1;
        }
        let idx = (j - d + 1).max(0) as usize;
        wl[idx]
    }

    #[inline]
    fn max_start_for_finish(&self, c: usize, f: i32, d: i32) -> i32 {
        if d <= 0 {
            return f;
        }
        let wl = self.wl_slice(c);
        if wl.is_empty() {
            return -1;
        }
        let mut lo: i32 = 0;
        let mut hi: i32 = (wl.len() as i32) - 1;
        let mut j: i32 = -1;
        while lo <= hi {
            let m = (lo + hi) >> 1;
            if wl[m as usize] < f {
                j = m;
                lo = m + 1;
            } else {
                hi = m - 1;
            }
        }
        if j < 0 || j - d + 1 < 0 {
            return -1;
        }
        wl[(j - d + 1) as usize]
    }

    #[inline]
    fn advance_work(&self, c: usize, t: i32, lag: i32) -> i32 {
        if lag == 0 {
            return t;
        }
        let h = self.hz[c];
        let wl = self.wl_slice(c);
        if lag > 0 {
            let cl = t.clamp(0, h) as usize;
            let i = self.fi_slice(c)[cl];
            let k = i + lag - 1;
            if k < 0 || (k as usize) >= wl.len() {
                h + 1
            } else {
                wl[k as usize] + 1
            }
        } else {
            let cl = t.clamp(0, h + 1) as usize;
            let i = self.ib_slice(c)[cl];
            let k = i + lag;
            if k < 0 {
                0
            } else {
                wl[k as usize]
            }
        }
    }

    #[inline]
    fn wd_at(&self, c: usize, t: i32) -> i32 {
        if t < 0 {
            return t;
        }
        let h = self.hz[c] + 1;
        let ib = self.ib_slice(c);
        if t > h {
            ib[h as usize] + (t - h)
        } else {
            ib[t as usize]
        }
    }

    #[inline]
    fn ls_from_lf(&self, c: usize, lf: i32, d: i32) -> i32 {
        if d <= 0 {
            return lf;
        }
        let r = self.max_start_for_finish(c, lf, d);
        if r < 0 { lf - d } else { r }
    }
}

#[derive(Clone, Copy)]
struct PredLink {
    from: usize,
    kind: u8,
    lag: i32,
}

#[derive(Clone, Copy)]
struct SuccLink {
    to: usize,
    kind: u8,
    lag: i32,
}

/// Run the full `tightenFloat` loop (up to 400 added FS lag-0 links) and return flat pairs
/// `[from_0, to_0, from_1, to_1, ...]` of activity indices in exact addition order.
#[allow(clippy::too_many_arguments)]
pub fn tighten_float_typed(
    durs: &[i32],
    cal_ids: &[u32],
    item_order: &[i32],
    zone_ids: &[i32],
    id_ranks: &[u32],
    pred_offsets: &[u32],
    pred_from: &[u32],
    pred_types: &[u8],
    pred_lags: &[i32],
    wl_offsets: &[u32],
    wl_data: &[i32],
    fi_offsets: &[u32],
    fi_data: &[i32],
    ib_offsets: &[u32],
    ib_data: &[i32],
    horizons: &[i32],
    data_date: i32,
    limit_days: i32,
) -> Vec<i32> {
    let n = durs.len();
    if n == 0
        || cal_ids.len() != n
        || item_order.len() != n
        || zone_ids.len() != n
        || id_ranks.len() != n
        || pred_offsets.len() != n + 1
    {
        return Vec::new();
    }

    let cals = FlatCal {
        wl_off: wl_offsets,
        wl: wl_data,
        fi_off: fi_offsets,
        fi: fi_data,
        ib_off: ib_offsets,
        ib: ib_data,
        hz: horizons,
    };

    let mut preds: Vec<Vec<PredLink>> = vec![Vec::new(); n];
    let mut succs: Vec<Vec<SuccLink>> = vec![Vec::new(); n];
    for i in 0..n {
        let a = pred_offsets[i] as usize;
        let b = pred_offsets[i + 1] as usize;
        for k in a..b {
            let from = pred_from[k] as usize;
            if from < n {
                let kind = pred_types[k];
                let lag = pred_lags[k];
                preds[i].push(PredLink { from, kind, lag });
                succs[from].push(SuccLink { to: i, kind, lag });
            }
        }
    }

    let mut skip = vec![false; n];
    let mut indeg = vec![0usize; n];
    let mut topo = Vec::with_capacity(n);
    let mut queue = Vec::with_capacity(n);
    let mut es = vec![0i32; n];
    let mut ef = vec![0i32; n];
    let mut ls = vec![0i32; n];
    let mut lf = vec![0i32; n];
    let mut tf = vec![0i32; n];

    let mut up_mark = vec![0u32; n];
    let mut down_mark = vec![0u32; n];
    let mut mark_gen: u32 = 0;
    let mut stack = Vec::with_capacity(n);
    let mut added_links: Vec<i32> = Vec::new();
    let mut added: usize = 0;

    while added < 400 {
        // Kahn's topological sort
        topo.clear();
        queue.clear();
        for i in 0..n {
            indeg[i] = preds[i].len();
            if indeg[i] == 0 {
                queue.push(i);
            }
        }
        let mut qh = 0;
        while qh < queue.len() {
            let u = queue[qh];
            qh += 1;
            topo.push(u);
            for s in &succs[u] {
                indeg[s.to] -= 1;
                if indeg[s.to] == 0 {
                    queue.push(s.to);
                }
            }
        }
        if topo.len() != n {
            break;
        }

        // Forward pass
        let mut makespan = 0i32;
        for &i in &topo {
            let c = cal_ids[i] as usize;
            let d = durs[i];
            let mut logic = 0i32;
            for p in &preds[i] {
                let cp = cal_ids[p.from] as usize;
                let v = match p.kind {
                    0 => cals.advance_work(cp, ef[p.from], p.lag),
                    1 => cals.advance_work(cp, es[p.from], p.lag),
                    2 => cals.min_start_for_finish(c, cals.advance_work(cp, ef[p.from], p.lag), d),
                    _ => cals.min_start_for_finish(c, cals.advance_work(cp, es[p.from], p.lag), d),
                };
                if v > logic {
                    logic = v;
                }
            }
            let es_i = data_date.max(logic);
            let ef_i = cals.add_work(c, es_i, d);
            es[i] = es_i;
            ef[i] = ef_i;
            if ef_i > makespan {
                makespan = ef_i;
            }
        }

        // Backward pass
        for &i in topo.iter().rev() {
            let c = cal_ids[i] as usize;
            let d = durs[i];
            let mut lf_i = makespan;
            for s in &succs[i] {
                let neg_lag = -s.lag;
                let v = match s.kind {
                    0 => cals.advance_work(c, ls[s.to], neg_lag),
                    1 => cals.add_work(c, cals.advance_work(c, ls[s.to], neg_lag), d),
                    2 => cals.advance_work(c, lf[s.to], neg_lag),
                    _ => cals.add_work(c, cals.advance_work(c, lf[s.to], neg_lag), d),
                };
                if v < lf_i {
                    lf_i = v;
                }
            }
            let mut ls_i = cals.ls_from_lf(c, lf_i, d);
            if ls_i < 0 {
                ls_i = 0;
            }
            lf[i] = lf_i;
            ls[i] = ls_i;
            tf[i] = cals.wd_at(c, ls_i) - cals.wd_at(c, es[i]);
        }

        // Pick x: !skip[i] && tf[i] > limit_days && !preds[i].is_empty()
        // max tf[i], tie-break by smallest id_ranks[i]
        let mut best_x: Option<usize> = None;
        for i in 0..n {
            if skip[i] || tf[i] <= limit_days || preds[i].is_empty() {
                continue;
            }
            match best_x {
                None => best_x = Some(i),
                Some(bx) => {
                    if tf[i] > tf[bx] || (tf[i] == tf[bx] && id_ranks[i] < id_ranks[bx]) {
                        best_x = Some(i);
                    }
                }
            }
        }
        let Some(x) = best_x else {
            break;
        };

        // Ancestors of x
        mark_gen += 1;
        let stamp = mark_gen;
        stack.clear();
        stack.push(x);
        while let Some(k) = stack.pop() {
            for p in &preds[k] {
                if up_mark[p.from] != stamp {
                    up_mark[p.from] = stamp;
                    stack.push(p.from);
                }
            }
        }

        let ef_x = ef[x];
        let ord_x = item_order[x];
        let zone_x = zone_ids[x];

        // Find best successor y for x -> y
        let mut best_y: Option<usize> = None;
        let mut best_sc = i64::MAX;
        for y in 0..n {
            if y == x || durs[y] <= 0 || up_mark[y] == stamp || item_order[y] < ord_x {
                continue;
            }
            if preds[y].iter().any(|p| p.from == x) {
                continue;
            }
            let ls_y = es[y] + tf[y];
            if ls_y < ef_x || ls_y - ef_x > limit_days {
                continue;
            }
            let same_zone = zone_x != -2 && zone_ids[y] == zone_x;
            let sc = i64::from(ls_y - ef_x) + if same_zone { -5 } else { 0 };
            if sc < best_sc {
                best_sc = sc;
                best_y = Some(y);
            }
        }

        if let Some(y) = best_y {
            preds[y].push(PredLink {
                from: x,
                kind: 0,
                lag: 0,
            });
            succs[x].push(SuccLink {
                to: y,
                kind: 0,
                lag: 0,
            });
            added_links.push(x as i32);
            added_links.push(y as i32);
            added += 1;
            continue;
        }

        // Else hold x back: descendants of x (including x) via DFS on succs
        down_mark[x] = stamp;
        stack.clear();
        stack.push(x);
        while let Some(k) = stack.pop() {
            for s in &succs[k] {
                if down_mark[s.to] != stamp {
                    down_mark[s.to] = stamp;
                    stack.push(s.to);
                }
            }
        }

        let ls_x = es[x] + tf[x];
        let es_x = es[x];
        let mut best_w: Option<usize> = None;
        let mut best_ws = i64::MAX;
        for a in 0..n {
            if down_mark[a] == stamp || durs[a] <= 0 {
                continue;
            }
            if preds[x].iter().any(|p| p.from == a) {
                continue;
            }
            let ef_a = ef[a];
            if ef_a > ls_x || ls_x - ef_a > limit_days || ef_a <= es_x {
                continue;
            }
            let same_zone = zone_x != -2 && zone_ids[a] == zone_x;
            let sc = i64::from(ls_x - ef_a) + if same_zone { -5 } else { 0 };
            if sc < best_ws {
                best_ws = sc;
                best_w = Some(a);
            }
        }

        if let Some(w) = best_w {
            preds[x].push(PredLink {
                from: w,
                kind: 0,
                lag: 0,
            });
            succs[w].push(SuccLink {
                to: x,
                kind: 0,
                lag: 0,
            });
            added_links.push(w as i32);
            added_links.push(x as i32);
            added += 1;
        } else {
            skip[x] = true;
        }
    }

    added_links
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tightens_parallel_branch_without_moving_finish() {
        // 5-day calendar, horizon 40, every day working
        let wl: Vec<i32> = (0..=40).collect();
        let fi: Vec<i32> = (0..=40).collect();
        let ib: Vec<i32> = (0..=41).collect();
        // 0 (MS, dur 0) -> 1 (dur 20), 0 -> 2 (dur 2), 1 -> 3 (dur 10), 2 -> 3 (dur 10)
        // Activity 2 has TF = 18 > limit 5; 2 -> 1 or 2 -> 3? 1 has LS=0 < EF(2)=2; 3 has LS=20 > EF(2)+5=7
        // Add activity 4 (dur 10) with 0->4->3, TF=10; wait: let 1 (dur 5) -> 2 (dur 15) -> 3 (dur 5), and 0 -> 4 (dur 2) -> 3
        // 4 has ES=0, EF=2, LS=18, TF=18. 2 has ES=5, LS=5, ls_2 - ef_4 = 3 <= 5 -> adds 4 -> 2!
        let durs = [0, 5, 15, 5, 2];
        let cal_ids = [0, 0, 0, 0, 0];
        let item_order = [-1, 0, 1, 2, 0];
        let zone_ids = [-1, 0, 0, 0, 0];
        let id_ranks = [0, 1, 2, 3, 4];
        // preds: 0:[], 1:[0], 2:[1], 3:[2,4], 4:[0]
        let pred_offsets = [0, 0, 1, 2, 4, 5];
        let pred_from = [0, 1, 2, 4, 0];
        let pred_types = [0, 0, 0, 0, 0];
        let pred_lags = [0, 0, 0, 0, 0];

        let out = tighten_float_typed(
            &durs,
            &cal_ids,
            &item_order,
            &zone_ids,
            &id_ranks,
            &pred_offsets,
            &pred_from,
            &pred_types,
            &pred_lags,
            &[0, wl.len() as u32],
            &wl,
            &[0, fi.len() as u32],
            &fi,
            &[0, ib.len() as u32],
            &ib,
            &[40],
            0,
            5,
        );
        assert_eq!(out, vec![4, 2]);
    }
}
