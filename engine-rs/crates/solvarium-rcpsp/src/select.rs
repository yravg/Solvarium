//! Automatic engine selector ("one brain") for single-mode RCPSP and disjunctive job-shop instances.

use crate::jsp::{is_disjunctive, solve_jsp};
use crate::sm::Instance;
use crate::solve::{Solution, Solver, SolverOpts};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EngineKind {
    RcpspDbga,
    RcpspRl,
    JspTabu,
}

impl EngineKind {
    pub fn as_str(self) -> &'static str {
        match self {
            EngineKind::RcpspDbga => "rcpsp-dbga",
            EngineKind::RcpspRl => "rcpsp-rl",
            EngineKind::JspTabu => "jsp-tabu",
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Features {
    pub n: usize,
    pub k: usize,
    pub network_complexity: f64,
    pub resource_factor: f64,
    pub unit_cap_share: f64,
    pub disjunctive: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub struct AutoSolution {
    pub engine: EngineKind,
    pub reason: &'static str,
    pub features: Features,
    pub solution: Solution,
}

pub fn extract_features(p: &Instance) -> Features {
    let edges: usize = p.succ.iter().map(Vec::len).sum();
    let network_complexity = if p.n > 0 {
        edges as f64 / p.n as f64
    } else {
        0.0
    };
    let active: Vec<usize> = (0..p.n).filter(|&i| p.dur[i] > 0).collect();
    let resource_factor = if !active.is_empty() && p.k > 0 {
        let used: usize = active
            .iter()
            .map(|&i| (0..p.k).filter(|&r| p.req(i, r) > 0).count())
            .sum();
        used as f64 / (active.len() * p.k) as f64
    } else {
        0.0
    };
    let unit_cap_share = if p.k > 0 {
        p.cap.iter().filter(|&&c| c == 1).count() as f64 / p.k as f64
    } else {
        0.0
    };
    let disjunctive = is_disjunctive(p);
    Features {
        n: p.n,
        k: p.k,
        network_complexity,
        resource_factor,
        unit_cap_share,
        disjunctive,
    }
}

/// True when at least one positive-duration activity demands positive units of any resource.
pub fn has_resource_demand(p: &Instance) -> bool {
    p.k > 0
        && (0..p.n)
            .filter(|&i| p.dur[i] > 0)
            .any(|i| (0..p.k).any(|r| p.req(i, r) > 0))
}

/// Exact O(V + E) earliest-start schedule when resource demands are zero (1 schedule, proven optimal).
pub fn solve_zero_demand(p: &Instance) -> Solution {
    let mut in_deg: Vec<usize> = p.pred.iter().map(Vec::len).collect();
    let mut q = std::collections::VecDeque::with_capacity(p.n);
    for (i, &d) in in_deg.iter().enumerate() {
        if d == 0 {
            q.push_back(i);
        }
    }
    let mut start = vec![0i64; p.n];
    while let Some(u) = q.pop_front() {
        let fu = start[u] + p.dur[u];
        for &v in &p.succ[u] {
            if fu > start[v] {
                start[v] = fu;
            }
            in_deg[v] -= 1;
            if in_deg[v] == 0 {
                q.push_back(v);
            }
        }
    }
    let makespan = (0..p.n).map(|i| start[i] + p.dur[i]).max().unwrap_or(0);
    Solution {
        makespan,
        start,
        schedules_to_best: 1,
        schedules: 1,
    }
}

pub fn select_engine(p: &Instance) -> (EngineKind, &'static str, Features) {
    let f = extract_features(p);
    if !has_resource_demand(p) {
        (
            EngineKind::RcpspDbga,
            "zero resource demand (CPM earliest-start schedule is proven optimal)",
            f,
        )
    } else if f.disjunctive {
        (
            EngineKind::JspTabu,
            "disjunctive machine structure (all capacities = 1, <= 1 resource per activity)",
            f,
        )
    } else {
        (
            EngineKind::RcpspDbga,
            "general cumulative RCPSP structure",
            f,
        )
    }
}

pub fn solve_auto(p: &Instance, o: &SolverOpts) -> AutoSolution {
    if !has_resource_demand(p) {
        return AutoSolution {
            engine: EngineKind::RcpspDbga,
            reason: "zero resource demand (CPM earliest-start schedule is proven optimal)",
            features: extract_features(p),
            solution: solve_zero_demand(p),
        };
    }
    let (engine, reason, features) = select_engine(p);
    let solution = match engine {
        EngineKind::JspTabu => solve_jsp(p, o),
        EngineKind::RcpspDbga => Solver::new(p).solve(o),
        EngineKind::RcpspRl => crate::rl::solve_rl(p, o),
    };
    AutoSolution {
        engine,
        reason,
        features,
        solution,
    }
}

#[cfg(test)]
mod tests {
    use super::{EngineKind, has_resource_demand, solve_auto};
    use crate::{Instance, SolverOpts, bounds, verify};

    #[test]
    fn zero_demand_short_circuits_in_one_schedule() {
        let inst = Instance {
            n: 5,
            k: 2,
            dur: vec![0, 4, 6, 3, 0],
            req: vec![0; 10],
            cap: vec![4, 2],
            succ: vec![vec![1, 2], vec![3], vec![3], vec![4], vec![]],
            pred: vec![vec![], vec![0], vec![0], vec![1, 2], vec![3]],
        };
        assert!(!has_resource_demand(&inst));
        let b = bounds(&inst);
        let out = solve_auto(
            &inst,
            &SolverOpts {
                seed: 12,
                schedules: 50_000,
                target: b.best,
            },
        );
        assert_eq!(out.engine, EngineKind::RcpspDbga);
        assert_eq!(out.solution.makespan, 9);
        assert_eq!(out.solution.makespan, b.cpm);
        assert_eq!(out.solution.schedules, 1);
        assert_eq!(out.solution.schedules_to_best, 1);
        assert_eq!(verify(&inst, &out.solution.start), Ok(9));
    }
}
