//! RCPSP integration & regression invariants: synthetic clean-room `.sm` instances,
//! resource over-allocation resolution, bound soundness, deterministic tie-breaking,
//! and auto-engine selection.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use solvarium_rcpsp::{Instance, Solver, SolverOpts, bounds, parse_sm, solve_auto, verify};

fn build_synthetic_bottleneck_instance() -> Instance {
    // 6-job clean-room synthetic RCPSP (0 = source, 5 = sink, 1..=4 = real jobs)
    // All 4 parallel jobs need 3 units of R1 (cap 4), so at most 1 can run at a time!
    // CPM makespan = max(4, 3, 5, 2) = 5; resource-leveled optimal makespan = 4 + 3 + 5 + 2 = 14.
    let sm = "\
************************************************************************
projects                      :  1
jobs (incl. supersource/sink ):  6
horizon                       :  40
RESOURCES
  - renewable                 :  2   R
  - nonrenewable              :  0   N
  - doubly constrained        :  0   D
************************************************************************
PRECEDENCE RELATIONS:
jobnr.    #modes  #successors   successors
   1        1          4           2   3   4   5
   2        1          1           6
   3        1          1           6
   4        1          1           6
   5        1          1           6
   6        1          0
************************************************************************
REQUESTS/DURATIONS:
jobnr. mode duration  R 1  R 2
------------------------------------------------------------------------
  1      1     0       0    0
  2      1     4       3    1
  3      1     3       3    2
  4      1     5       3    1
  5      1     2       3    2
  6      1     0       0    0
************************************************************************
RESOURCEAVAILABILITIES:
  R 1  R 2
    4    3
************************************************************************
";
    parse_sm(sm).expect("parse synthetic .sm")
}

#[test]
fn bottleneck_over_allocation_resolves_to_exact_optimum_with_zero_violations() {
    let inst = build_synthetic_bottleneck_instance();
    let b = bounds(&inst);
    assert_eq!(b.cpm, 5);
    assert!(b.best <= 14);

    let sol = Solver::new(&inst).solve(&SolverOpts {
        seed: 42,
        schedules: 200,
        target: 0,
    });
    assert_eq!(sol.makespan, 14);
    let cert = verify(&inst, &sol.start);
    assert!(cert.is_ok(), "expected valid RCPSP schedule, got {cert:?}");
}

#[test]
fn deterministic_tie_breaking_across_identical_seeds() {
    let inst = build_synthetic_bottleneck_instance();
    let opts = SolverOpts {
        seed: 777,
        schedules: 100,
        target: 0,
    };
    let s1 = Solver::new(&inst).solve(&opts);
    let s2 = Solver::new(&inst).solve(&opts);
    assert_eq!(s1.makespan, s2.makespan);
    assert_eq!(s1.start, s2.start);
    assert_eq!(s1.schedules, s2.schedules);
}

#[test]
fn solve_auto_produces_valid_certified_schedule() {
    let inst = build_synthetic_bottleneck_instance();
    let auto = solve_auto(
        &inst,
        &SolverOpts {
            seed: 123,
            schedules: 200,
            target: 0,
        },
    );
    assert_eq!(auto.solution.makespan, 14);
    assert!(verify(&inst, &auto.solution.start).is_ok());
}
