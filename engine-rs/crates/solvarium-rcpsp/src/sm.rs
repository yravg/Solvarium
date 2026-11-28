//! PSPLIB single-mode `.sm` parser.

use std::fmt;

/// One RCPSP instance; job 0 is the source and job `n - 1` the sink (PSPLIB's dummies).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Instance {
    pub n: usize,
    pub k: usize,
    pub dur: Vec<i64>,
    /// `req[i * k + r]`.
    pub req: Vec<i64>,
    pub cap: Vec<i64>,
    pub succ: Vec<Vec<usize>>,
    pub pred: Vec<Vec<usize>>,
}

impl Instance {
    pub fn req(&self, i: usize, r: usize) -> i64 {
        self.req[i * self.k + r]
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SmError(pub String);

impl fmt::Display for SmError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "PSPLIB .sm: {}", self.0)
    }
}

impl std::error::Error for SmError {}

fn nums(line: &str) -> Result<Vec<i64>, SmError> {
    line.split_whitespace()
        .map(|t| {
            t.parse::<i64>()
                .map_err(|_| SmError(format!("not a number: {t:?} in {line:?}")))
        })
        .collect()
}

fn err(s: &str) -> SmError {
    SmError(s.to_owned())
}

/// Parses one PSPLIB single-mode file. Rejects multi-mode jobs, cycles, negative data and requests above capacity.
pub fn parse_sm(text: &str) -> Result<Instance, SmError> {
    let lines: Vec<&str> = text.lines().collect();
    let find = |key: &str| lines.iter().position(|l| l.trim_start().starts_with(key));
    let jobs_line = lines
        .iter()
        .find(|l| l.contains("jobs (incl. supersource/sink"))
        .ok_or_else(|| err("no jobs line"))?;
    let n: usize = jobs_line
        .rsplit(':')
        .next()
        .and_then(|t| t.trim().parse().ok())
        .ok_or_else(|| err("bad jobs count"))?;
    if n < 2 {
        return Err(err("fewer than 2 jobs"));
    }
    let pr = find("PRECEDENCE RELATIONS:").ok_or_else(|| err("no PRECEDENCE RELATIONS"))?;
    let rq = find("REQUESTS/DURATIONS:").ok_or_else(|| err("no REQUESTS/DURATIONS"))?;
    let ra = find("RESOURCEAVAILABILITIES:").ok_or_else(|| err("no RESOURCEAVAILABILITIES"))?;
    let mut succ = vec![Vec::new(); n];
    for line in lines.iter().skip(pr + 2).take(n) {
        let v = nums(line)?;
        if v.len() < 3 {
            return Err(SmError(format!("short precedence line {line:?}")));
        }
        let j = usize::try_from(v[0] - 1).map_err(|_| err("job number"))?;
        if j >= n || v[1] != 1 {
            return Err(SmError(format!(
                "job {} out of range or not single-mode",
                v[0]
            )));
        }
        let cnt = usize::try_from(v[2]).map_err(|_| err("successor count"))?;
        if v.len() != 3 + cnt {
            return Err(SmError(format!("job {}: successor count mismatch", v[0])));
        }
        for &s in &v[3..] {
            let s = usize::try_from(s - 1).map_err(|_| err("successor"))?;
            if s >= n {
                return Err(SmError(format!("job {}: successor out of range", v[0])));
            }
            succ[j].push(s);
        }
    }
    let caps = nums(lines.get(ra + 2).ok_or_else(|| err("no capacities"))?)?;
    let k = caps.len();
    let mut dur = vec![0; n];
    let mut req = vec![0; n * k];
    let mut seen = vec![false; n];
    for line in lines.iter().skip(rq + 3).take(n) {
        let v = nums(line)?;
        if v.len() != 3 + k {
            return Err(SmError(format!(
                "request line {line:?}: expected {} numbers",
                3 + k
            )));
        }
        let j = usize::try_from(v[0] - 1).map_err(|_| err("job number"))?;
        if j >= n || v[1] != 1 || v[2] < 0 {
            return Err(SmError(format!("job {}: bad request line", v[0])));
        }
        seen[j] = true;
        dur[j] = v[2];
        for r in 0..k {
            if v[3 + r] < 0 || v[3 + r] > caps[r] {
                return Err(SmError(format!(
                    "job {}: request on R{} outside 0..=capacity",
                    v[0],
                    r + 1
                )));
            }
            req[j * k + r] = v[3 + r];
        }
    }
    if seen.iter().any(|s| !s) {
        return Err(err("a job has no request line"));
    }
    let mut pred = vec![Vec::new(); n];
    for (i, ss) in succ.iter().enumerate() {
        for &s in ss {
            pred[s].push(i);
        }
    }
    let inst = Instance {
        n,
        k,
        dur,
        req,
        cap: caps,
        succ,
        pred,
    };
    if topo(&inst).is_none() {
        return Err(err("precedence cycle"));
    }
    Ok(inst)
}

/// Parses the Patterson format (RCPLIB `.rcp`): `n K`, the K capacities, then per activity its duration, K requests,
/// successor count and successors (1-based), whitespace-separated across any line breaks.
pub fn parse_rcp(text: &str) -> Result<Instance, SmError> {
    let mut it = text.split_whitespace().map(|t| {
        t.parse::<i64>()
            .map_err(|_| SmError(format!("not a number: {t:?}")))
    });
    let mut next = || it.next().unwrap_or_else(|| Err(err("file ends early")));
    let n = usize::try_from(next()?).map_err(|_| err("activity count"))?;
    let k = usize::try_from(next()?).map_err(|_| err("resource count"))?;
    if n < 2 {
        return Err(err("fewer than 2 activities"));
    }
    let mut cap = Vec::with_capacity(k);
    for _ in 0..k {
        cap.push(next()?);
    }
    let (mut dur, mut req, mut succ) = (vec![0; n], vec![0; n * k], vec![Vec::new(); n]);
    for j in 0..n {
        dur[j] = next()?;
        if dur[j] < 0 {
            return Err(SmError(format!("activity {}: negative duration", j + 1)));
        }
        for r in 0..k {
            let q = next()?;
            if q < 0 || q > cap[r] {
                return Err(SmError(format!(
                    "activity {}: request on R{} outside 0..=capacity",
                    j + 1,
                    r + 1
                )));
            }
            req[j * k + r] = q;
        }
        let cnt = usize::try_from(next()?).map_err(|_| err("successor count"))?;
        for _ in 0..cnt {
            let s = usize::try_from(next()? - 1).map_err(|_| err("successor"))?;
            if s >= n {
                return Err(SmError(format!(
                    "activity {}: successor out of range",
                    j + 1
                )));
            }
            succ[j].push(s);
        }
    }
    let mut pred = vec![Vec::new(); n];
    for (i, ss) in succ.iter().enumerate() {
        for &s in ss {
            pred[s].push(i);
        }
    }
    let inst = Instance {
        n,
        k,
        dur,
        req,
        cap,
        succ,
        pred,
    };
    if topo(&inst).is_none() {
        return Err(err("precedence cycle"));
    }
    Ok(inst)
}

/// A topological order (Kahn), or `None` on a cycle.
pub(crate) fn topo(p: &Instance) -> Option<Vec<usize>> {
    let mut indeg: Vec<usize> = p.pred.iter().map(Vec::len).collect();
    let mut q: Vec<usize> = (0..p.n).filter(|&i| indeg[i] == 0).collect();
    let mut out = Vec::with_capacity(p.n);
    while let Some(i) = q.pop() {
        out.push(i);
        for &s in &p.succ[i] {
            indeg[s] -= 1;
            if indeg[s] == 0 {
                q.push(s);
            }
        }
    }
    (out.len() == p.n).then_some(out)
}
