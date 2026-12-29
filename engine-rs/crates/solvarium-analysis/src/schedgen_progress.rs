//! SchedGen multi-snapshot progress history and three-point PERT kernel
//! (`app/src/schedgen/generate/progress.ts` — `progressVersions` & `threePoint`).

#[inline]
fn wd_between(idx_before: &[i32], horizon: i32, s: i32, f: i32) -> i32 {
    let hi = (horizon + 1).min((idx_before.len() as i32) - 1).max(0);
    let si = s.clamp(0, hi) as usize;
    let fi = f.clamp(0, hi) as usize;
    idx_before[fi] - idx_before[si]
}

#[inline]
fn next_work(is_work: &[u8], horizon: i32, mut t: i32) -> i32 {
    let lim = horizon.min(is_work.len() as i32);
    if t < 0 {
        t = 0;
    }
    while t < lim && is_work[t as usize] == 0 {
        t += 1;
    }
    t
}

/// Computes `count` progress snapshots across `n` activities matching `progressVersions()`.
///
/// Output layout:
/// - First `count * 4` entries: `[dd, done, active, pct_time]` per snapshot
/// - Next `count * n * 3` entries: `[status_code, remain, pct]` per `(snapshot, activity)`
///   where `status_code`: `0 = NotStart`, `1 = Active`, `2 = Complete`.
#[allow(clippy::too_many_arguments)]
pub fn schedgen_progress_snapshots_typed(
    dur: &[i32],
    es: &[i32],
    ef: &[i32],
    idx_before: &[i32],
    is_work: &[u8],
    horizon: i32,
    span: i32,
    count: usize,
) -> Vec<i32> {
    let n = dur.len().min(es.len()).min(ef.len());
    if count == 0 || idx_before.is_empty() || span <= 0 {
        return Vec::new();
    }

    let mut out = vec![0i32; count * 4 + count * n * 3];
    let mut last = 0i32;

    for k in 0..count {
        let frac = 0.12
            + if count > 1 {
                (0.68 * k as f64) / (count - 1) as f64
            } else {
                0.4
            };
        let raw_dd = (frac * span as f64 + 0.5).floor() as i32;
        let dd = (last + 1).max(next_work(is_work, horizon, raw_dd));
        last = dd;

        let mut done = 0i32;
        let mut active = 0i32;
        let base_off = count * 4 + k * n * 3;

        for i in 0..n {
            let d = dur[i];
            let s = es[i];
            let f = ef[i];
            let o = base_off + i * 3;
            if d == 0 {
                if s < dd {
                    done += 1;
                    out[o] = 2;
                    out[o + 1] = 0;
                    out[o + 2] = 100;
                } else {
                    out[o] = 0;
                    out[o + 1] = 0;
                    out[o + 2] = 0;
                }
            } else if f <= dd {
                done += 1;
                out[o] = 2;
                out[o + 1] = 0;
                out[o + 2] = 100;
            } else if s < dd {
                active += 1;
                let rem = 1.max(wd_between(idx_before, horizon, dd, f));
                let tot = 1.max(wd_between(idx_before, horizon, s, f));
                let done_wd = wd_between(idx_before, horizon, s, dd);
                let pct = ((100.0 * done_wd as f64) / tot as f64 + 0.5).floor() as i32;
                out[o] = 1;
                out[o + 1] = rem;
                out[o + 2] = pct;
            } else {
                out[o] = 0;
                out[o + 1] = d;
                out[o + 2] = 0;
            }
        }

        let pct_time = ((100.0 * dd as f64) / span as f64 + 0.5).floor() as i32;
        out[k * 4] = dd;
        out[k * 4 + 1] = done;
        out[k * 4 + 2] = active;
        out[k * 4 + 3] = pct_time;
    }

    out
}

/// Computes three-point PERT estimates `{ o, ml, p, e }` matching `threePoint()`.
///
/// Output layout: `4 * n` entries `[o, ml, p, e]` (`o == -1` for milestones `dur <= 0`).
pub fn schedgen_three_point_typed(dur: &[i32], ro: &[f64], rp: &[f64]) -> Vec<i32> {
    let n = dur.len().min(ro.len()).min(rp.len());
    let mut out = Vec::with_capacity(n * 4);
    for i in 0..n {
        let d = dur[i];
        if d <= 0 {
            out.extend_from_slice(&[-1, 0, 0, 0]);
            continue;
        }
        let o = 1.max(d.min((d as f64 * ro[i] + 0.5).floor() as i32));
        let p = d.max((d as f64 * rp[i] + 0.5).floor() as i32);
        let e = (((o + 4 * d + p) as f64) / 6.0 + 0.5).floor() as i32;
        out.extend_from_slice(&[o, d, p, e]);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn progress_snapshots_matches_status_and_counts() {
        let dur = [0, 10, 10];
        let es = [0, 0, 10];
        let ef = [0, 10, 20];
        let idx_before: Vec<i32> = (0..=25).collect();
        let is_work = vec![1u8; 25];
        let out =
            schedgen_progress_snapshots_typed(&dur, &es, &ef, &idx_before, &is_work, 24, 20, 3);
        assert_eq!(out.len(), 3 * 4 + 3 * 3 * 3);
        // Snapshot 0: dd = round(0.12 * 20) = 2 -> M0 complete, A1 active (rem 8, pct 20), A2 not started
        assert_eq!(out[0], 2);
        assert_eq!(out[1], 1);
        assert_eq!(out[2], 1);
        assert_eq!(&out[12..21], &[2, 0, 100, 1, 8, 20, 0, 10, 0]);
    }

    #[test]
    fn three_point_computes_pert_estimates() {
        let out = schedgen_three_point_typed(&[0, 10], &[0.8, 0.8], &[1.4, 1.4]);
        assert_eq!(out, vec![-1, 0, 0, 0, 8, 10, 14, 10]);
    }
}
