//! P6 Edit Operations kernels (`app/src/analysis/p6edit/p6EditOps.ts`).
//! Zero-JSON typed-array entry points for activity critical path BFS tracing and dissolve bridging.

use std::collections::{HashSet, VecDeque};

/// Trace driving/near-driving predecessor/successor paths for `computeActivityCriticalPath`.
/// `mode`: `0 = backward`, `1 = forward`, `2 = both`, `3 = resource_backward`.
/// Returns `n_acts` bytes: `1` if activity is in the union set, `0` otherwise.
#[allow(clippy::too_many_arguments)]
pub fn p6_edit_critical_path_typed(
    n_acts: u32,
    target_idx: u32,
    mode: u8,
    max_paths: u32,
    dur: &[f64],
    es: &[f64],
    ef: &[f64],
    tf: &[f64],
    pred_offsets: &[u32],
    pred_ids: &[u32],
    pred_lags: &[f64],
    succ_offsets: &[u32],
    succ_ids: &[u32],
    succ_lags: &[f64],
    res_offsets: &[u32],
    res_ids: &[u32],
) -> Vec<u8> {
    let n = n_acts as usize;
    let tgt = target_idx as usize;
    if n == 0 || tgt >= n {
        return Vec::new();
    }
    let mp = (max_paths as usize).clamp(1, 10);
    let mut in_union = vec![0u8; n];

    // Backward or Both or Resource-Backward
    if mode == 0 || mode == 2 || mode == 3 {
        let mut visited = vec![false; n];
        let mut queue = VecDeque::new();
        visited[tgt] = true;
        queue.push_back(tgt);
        let mut scored: Vec<(usize, f64, f64)> = Vec::new();
        while let Some(cur) = queue.pop_front() {
            in_union[cur] = 1;
            let p0 = pred_offsets.get(cur).copied().unwrap_or(0) as usize;
            let p1 = pred_offsets.get(cur + 1).copied().unwrap_or(p0 as u32) as usize;
            scored.clear();
            let es_cur_opt = es.get(cur).copied().filter(|x| x.is_finite());
            for k in p0..p1.min(pred_ids.len()).min(pred_lags.len()) {
                let pid = pred_ids[k] as usize;
                if pid >= n {
                    continue;
                }
                let ef_p = ef
                    .get(pid)
                    .copied()
                    .filter(|x| x.is_finite())
                    .unwrap_or_else(|| dur.get(pid).copied().unwrap_or(0.0));
                let es_cur = es_cur_opt.unwrap_or(ef_p);
                let slack = (es_cur - (ef_p + pred_lags[k])).max(0.0);
                let tf_p = tf
                    .get(pid)
                    .copied()
                    .filter(|x| x.is_finite())
                    .unwrap_or(0.0);
                scored.push((pid, slack, tf_p));
            }
            scored.sort_by(|a, b| a.1.total_cmp(&b.1).then_with(|| a.2.total_cmp(&b.2)));
            for &(pid, _, _) in scored.iter().take(mp) {
                if !visited[pid] {
                    visited[pid] = true;
                    queue.push_back(pid);
                }
            }
            if mode == 3 && cur + 1 < res_offsets.len() {
                let r0 = res_offsets[cur] as usize;
                let r1 = res_offsets[cur + 1] as usize;
                if r1 > r0 {
                    let cur_es = es_cur_opt.unwrap_or(0.0);
                    let cur_res = &res_ids[r0..r1.min(res_ids.len())];
                    for other in 0..n {
                        if visited[other] || other + 1 >= res_offsets.len() {
                            continue;
                        }
                        let or0 = res_offsets[other] as usize;
                        let or1 = res_offsets[other + 1] as usize;
                        if or1 <= or0 {
                            continue;
                        }
                        let other_ef = ef
                            .get(other)
                            .copied()
                            .filter(|x| x.is_finite())
                            .unwrap_or(0.0);
                        if other_ef > cur_es || (cur_es - other_ef) > 5.0 {
                            continue;
                        }
                        let other_res = &res_ids[or0..or1.min(res_ids.len())];
                        let shared = cur_res.iter().any(|r| other_res.contains(r));
                        if shared {
                            visited[other] = true;
                            queue.push_back(other);
                        }
                    }
                }
            }
        }
    }

    // Forward or Both
    if mode == 1 || mode == 2 {
        let mut visited = vec![false; n];
        let mut queue = VecDeque::new();
        visited[tgt] = true;
        queue.push_back(tgt);
        let mut scored: Vec<(usize, f64, f64)> = Vec::new();
        while let Some(cur) = queue.pop_front() {
            in_union[cur] = 1;
            let s0 = succ_offsets.get(cur).copied().unwrap_or(0) as usize;
            let s1 = succ_offsets.get(cur + 1).copied().unwrap_or(s0 as u32) as usize;
            scored.clear();
            let cur_ef = ef
                .get(cur)
                .copied()
                .filter(|x| x.is_finite())
                .unwrap_or(0.0);
            for k in s0..s1.min(succ_ids.len()).min(succ_lags.len()) {
                let sid = succ_ids[k] as usize;
                if sid >= n {
                    continue;
                }
                let s_es = es
                    .get(sid)
                    .copied()
                    .filter(|x| x.is_finite())
                    .unwrap_or(cur_ef);
                let slack = (s_es - (cur_ef + succ_lags[k])).max(0.0);
                let tf_s = tf
                    .get(sid)
                    .copied()
                    .filter(|x| x.is_finite())
                    .unwrap_or(0.0);
                scored.push((sid, slack, tf_s));
            }
            scored.sort_by(|a, b| a.1.total_cmp(&b.1).then_with(|| a.2.total_cmp(&b.2)));
            for &(sid, _, _) in scored.iter().take(mp) {
                if !visited[sid] {
                    visited[sid] = true;
                    queue.push_back(sid);
                }
            }
        }
    }

    in_union
}

/// Compute deduplicated bridged links when dissolving an activity.
/// Returns 4 floats per bridged link: `[from_id, to_id, type_code, lag]`.
pub fn p6_edit_dissolve_bridge_typed(
    pred_ids: &[u32],
    pred_types: &[u8],
    pred_lags: &[f64],
    succ_ids: &[u32],
    succ_types: &[u8],
    succ_lags: &[f64],
    retain_lag: u8,
) -> Vec<f64> {
    let np = pred_ids.len().min(pred_types.len()).min(pred_lags.len());
    let ns = succ_ids.len().min(succ_types.len()).min(succ_lags.len());
    let mut seen: HashSet<(u32, u32, u8)> = HashSet::with_capacity(np * ns);
    let mut out = Vec::with_capacity(np * ns * 4);
    for i in 0..np {
        let pid = pred_ids[i];
        let pt = pred_types[i];
        let pl = pred_lags[i];
        for j in 0..ns {
            let sid = succ_ids[j];
            if pid == sid {
                continue;
            }
            let st = succ_types[j];
            if !seen.insert((pid, sid, st)) {
                continue;
            }
            let t = if st != 255 {
                st
            } else if pt != 255 {
                pt
            } else {
                0
            };
            let lag = if retain_lag != 0 {
                pl + succ_lags[j]
            } else {
                0.0
            };
            out.push(pid as f64);
            out.push(sid as f64);
            out.push(t as f64);
            out.push(lag);
        }
    }
    out
}
