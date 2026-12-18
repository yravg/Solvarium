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

pub fn select_engine(p: &Instance) -> (EngineKind, &'static str, Features) {
    let f = extract_features(p);
    if f.disjunctive {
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
