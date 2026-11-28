//! The certificate: a schedule is accepted only if it passes this check, which shares no code with the search.

use crate::sm::Instance;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Violation {
    Length,
    NegativeStart(usize),
    Precedence {
        from: usize,
        to: usize,
    },
    Resource {
        r: usize,
        t: i64,
        used: i64,
        cap: i64,
    },
}

/// Checks start times against every precedence arc and every resource at every event, by a sweep over start and
/// finish events (finishes before starts at equal times). Returns the makespan.
pub fn verify(p: &Instance, start: &[i64]) -> Result<i64, Violation> {
    if start.len() != p.n {
        return Err(Violation::Length);
    }
    if let Some(i) = start.iter().position(|&s| s < 0) {
        return Err(Violation::NegativeStart(i));
    }
    for (i, &s) in start.iter().enumerate() {
        for &j in &p.succ[i] {
            if start[j] < s + p.dur[i] {
                return Err(Violation::Precedence { from: i, to: j });
            }
        }
    }
    for r in 0..p.k {
        // (time, delta): a finish (negative delta) sorts before a start at the same time
        let mut ev: Vec<(i64, i64)> = Vec::new();
        for i in 0..p.n {
            let q = p.req(i, r);
            if q > 0 && p.dur[i] > 0 {
                ev.push((start[i], q));
                ev.push((start[i] + p.dur[i], -q));
            }
        }
        ev.sort_unstable();
        let mut used = 0;
        for (t, d) in ev {
            used += d;
            if used > p.cap[r] {
                return Err(Violation::Resource {
                    r,
                    t,
                    used,
                    cap: p.cap[r],
                });
            }
        }
    }
    Ok((0..p.n).map(|i| start[i] + p.dur[i]).max().unwrap_or(0))
}
