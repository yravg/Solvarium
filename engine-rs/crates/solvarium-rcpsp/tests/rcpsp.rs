//! Proof obligations of the RCPSP crate: parsing, the certificate, bound soundness on proven optima, budget and determinism.
#![allow(
    clippy::expect_used,
    clippy::panic,
    clippy::unwrap_used,
    reason = "test helpers fail the test"
)]

use std::path::PathBuf;

use solvarium_rcpsp::{
    EngineKind, Solver, SolverOpts, Violation, bounds, is_disjunctive, parse_rcp, parse_sm,
    select_engine, solve_auto, solve_jsp, verify,
};

fn uploads() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../app/public/uploads")
}

fn j30(name: &str) -> solvarium_rcpsp::Instance {
    let text = std::fs::read_to_string(uploads().join("j30.sm").join(name))
        .expect("PSPLIB j30 file in app/public/uploads");
    parse_sm(&text).expect("parse")
}

/// Proven optima of every j30 instance, from docs/references/psplib-bounds.json (lb == ub there).
fn j30_optima() -> Vec<(String, i64)> {
    let text = std::fs::read_to_string(
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../../docs/references/psplib-bounds.json"),
    )
    .expect("bounds");
    text.split("},")
        .filter_map(|part| {
            let id = part.split('"').nth(1)?.to_owned();
            let num = |k: &str| {
                part.split(&format!("\"{k}\":"))
                    .nth(1)?
                    .chars()
                    .take_while(char::is_ascii_digit)
                    .collect::<String>()
                    .parse::<i64>()
                    .ok()
            };
            let (ub, lb) = (num("ub")?, num("lb")?);
            (id.starts_with("j30") && ub == lb).then_some((id, ub))
        })
        .collect()
}

#[test]
fn j301_1_reaches_its_optimum_43_and_the_bound_proves_it() {
    let p = j30("j301_1.sm");
    let b = bounds(&p);
    assert_eq!(b.cpm, 38, "critical path of j301_1");
    assert!(b.best <= 43);
    let s = Solver::new(&p).solve(&SolverOpts {
        seed: 12,
        schedules: 5000,
        target: 0,
    });
    assert_eq!(s.makespan, 43);
    assert_eq!(verify(&p, &s.start), Ok(43));
}

#[test]
fn lower_bounds_never_exceed_a_proven_optimum_and_the_search_never_beats_one() {
    let opt = j30_optima();
    assert_eq!(opt.len(), 480, "all 480 j30 optima are proven");
    for (id, o) in opt {
        let p = j30(&format!("{id}.sm"));
        let b = bounds(&p);
        assert!(
            b.best <= o,
            "{id}: bound {b:?} above the proven optimum {o}"
        );
        let s = Solver::new(&p).solve(&SolverOpts {
            seed: 12,
            schedules: 300,
            target: b.best,
        });
        assert!(
            s.makespan >= o,
            "{id}: makespan {} below the proven optimum {o}",
            s.makespan
        );
        assert_eq!(verify(&p, &s.start), Ok(s.makespan), "{id}");
    }
}

#[test]
fn the_budget_is_never_exceeded_and_a_seed_repeats_exactly() {
    let p = j30("j3010_1.sm");
    for budget in [1, 2, 3, 7, 100, 1000] {
        let a = Solver::new(&p).solve(&SolverOpts {
            seed: 5,
            schedules: budget,
            target: 0,
        });
        assert!(
            a.schedules <= budget,
            "{} schedules on budget {budget}",
            a.schedules
        );
        let b = Solver::new(&p).solve(&SolverOpts {
            seed: 5,
            schedules: budget,
            target: 0,
        });
        assert_eq!(a, b);
    }
}

#[test]
fn the_certificate_rejects_broken_schedules() {
    let p = j30("j301_1.sm");
    let s = Solver::new(&p).solve(&SolverOpts {
        seed: 1,
        schedules: 200,
        target: 0,
    });
    assert_eq!(verify(&p, &s.start[..3]), Err(Violation::Length));
    let mut neg = s.start.clone();
    neg[1] = -1;
    assert_eq!(verify(&p, &neg), Err(Violation::NegativeStart(1)));
    // pull a successor before its predecessor ends
    let (i, j) = (0..p.n)
        .flat_map(|i| p.succ[i].iter().map(move |&j| (i, j)))
        .find(|&(i, _)| p.dur[i] > 0)
        .unwrap();
    let mut early = s.start.clone();
    early[j] = s.start[i];
    assert!(matches!(
        verify(&p, &early),
        Err(Violation::Precedence { .. })
    ));
    // start every activity at 0 with no precedences checked: a resource is overloaded
    let tiny = parse_rcp("4 1\n2\n0 0 2 2 3\n3 2 1 4\n3 2 1 4\n0 0 0\n").unwrap();
    assert_eq!(
        verify(&tiny, &[0, 0, 0, 3]),
        Err(Violation::Resource {
            r: 0,
            t: 0,
            used: 4,
            cap: 2
        })
    );
    assert_eq!(verify(&tiny, &[0, 0, 3, 6]), Ok(6));
    assert_eq!(bounds(&tiny).best, 6, "energy 12 on capacity 2");
}

#[test]
fn parsers_refuse_bad_input() {
    assert!(
        parse_rcp("3 1\n1\n0 0 1 2\n1 2 1 3\n0 0 0\n").is_err(),
        "request above capacity"
    );
    assert!(
        parse_rcp("4 1\n1\n0 0 1 2\n1 1 1 3\n1 1 1 2\n0 0 0\n").is_err(),
        "cycle"
    );
    assert!(parse_rcp("3 1\n1\n0 0 1").is_err(), "truncated");
    assert!(parse_sm("not a psplib file").is_err());
}

#[test]
fn jsp_solver_and_selector_handle_disjunctive_and_cumulative_instances() {
    // 2-job, 2-machine job shop:
    // Job 1: op1 (dur 3, M0) -> op2 (dur 2, M1)
    // Job 2: op3 (dur 2, M1) -> op4 (dur 3, M0)
    // Optimal makespan is 6 (M0: op1[0..3], op4[3..6]; M1: op3[0..2], op2[3..5]).
    let jsp = parse_rcp(
        "6 2\n\
         1 1\n\
         0 0 0 2 2 4\n\
         3 1 0 1 3\n\
         2 0 1 1 6\n\
         2 0 1 1 5\n\
         3 1 0 1 6\n\
         0 0 0 0\n",
    )
    .expect("parse jsp");
    assert!(is_disjunctive(&jsp));
    let (engine, _, feats) = select_engine(&jsp);
    assert_eq!(engine, EngineKind::JspTabu);
    assert!(feats.disjunctive);
    assert!((feats.unit_cap_share - 1.0).abs() < 1e-9);

    let sol = solve_jsp(
        &jsp,
        &SolverOpts {
            seed: 12,
            schedules: 200,
            target: 0,
        },
    );
    assert_eq!(sol.makespan, 6);
    assert!(sol.schedules <= 200);
    assert_eq!(verify(&jsp, &sol.start), Ok(6));

    // Cumulative PSPLIB instance routes to RcpspDbga
    let p = j30("j301_1.sm");
    assert!(!is_disjunctive(&p));
    let (eng2, _, feats2) = select_engine(&p);
    assert_eq!(eng2, EngineKind::RcpspDbga);
    assert!(!feats2.disjunctive);

    // solve_auto is deterministic and verified on both
    let a1 = solve_auto(
        &jsp,
        &SolverOpts {
            seed: 7,
            schedules: 50,
            target: 0,
        },
    );
    let a2 = solve_auto(
        &jsp,
        &SolverOpts {
            seed: 7,
            schedules: 50,
            target: 0,
        },
    );
    assert_eq!(a1.engine, EngineKind::JspTabu);
    assert_eq!(a1.solution, a2.solution);
    assert_eq!(verify(&jsp, &a1.solution.start), Ok(a1.solution.makespan));
}
