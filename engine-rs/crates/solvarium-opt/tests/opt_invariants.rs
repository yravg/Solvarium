//! Optimization integration & regression invariants: time/idle/penalty cost modeling,
//! drag table properties, memetic `Search` determinism, monotone best improvement, and
//! AIRL feasibility certification.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use serde_json::json;
use solvarium_airl::{Rule, airl, make_order};
use solvarium_cpm::solve_cpm;
use solvarium_opt::{
    DragMode, Objective, Search, SearchOpts, compute_costs, drag_table, from_json, is_fast_project,
    score_of,
};

fn synthetic_opt_project_json() -> serde_json::Value {
    // 10-activity clean-room synthetic project on a 7-day calendar (fast-path eligible)
    // with tight resource cap (cap=3) so priority ordering meaningfully impacts makespan and cost.
    json!({
        "horizon": 120,
        "defaultCal": "wd7",
        "dayCost": 1000,
        "deadlineWd": 14,
        "penaltyPerDay": 2500,
        "calendars": [
            {
                "id": "wd7",
                "name": "Continuous 7d",
                "week": [1, 1, 1, 1, 1, 1, 1],
                "day0": 0,
                "horizon": 120
            }
        ],
        "resources": [
            { "id": "R1", "name": "Crew", "cap": 3, "rate": 400 },
            { "id": "R2", "name": "Crane", "cap": 2, "rate": 900 }
        ],
        "activities": [
            { "id": "A1", "dur": 2, "cal": "wd7", "preds": [], "req": { "R1": 1 } },
            { "id": "A2", "dur": 4, "cal": "wd7", "preds": [{ "id": "A1", "type": "FS", "lag": 0 }], "req": { "R1": 2, "R2": 1 } },
            { "id": "A3", "dur": 3, "cal": "wd7", "preds": [{ "id": "A1", "type": "FS", "lag": 0 }], "req": { "R1": 2, "R2": 1 } },
            { "id": "A4", "dur": 5, "cal": "wd7", "preds": [{ "id": "A1", "type": "FS", "lag": 0 }], "req": { "R1": 2 } },
            { "id": "A5", "dur": 3, "cal": "wd7", "preds": [{ "id": "A2", "type": "FS", "lag": 0 }], "req": { "R1": 1, "R2": 2 } },
            { "id": "A6", "dur": 4, "cal": "wd7", "preds": [{ "id": "A3", "type": "FS", "lag": 0 }], "req": { "R1": 2, "R2": 1 } },
            { "id": "A7", "dur": 2, "cal": "wd7", "preds": [{ "id": "A4", "type": "FS", "lag": 0 }], "req": { "R1": 2 } },
            { "id": "A8", "dur": 3, "cal": "wd7", "preds": [{ "id": "A5", "type": "FS", "lag": 0 }, { "id": "A6", "type": "FS", "lag": 0 }], "req": { "R1": 2, "R2": 1 } },
            { "id": "A9", "dur": 2, "cal": "wd7", "preds": [{ "id": "A7", "type": "FS", "lag": 0 }], "req": { "R1": 1 } },
            { "id": "A10", "dur": 1, "cal": "wd7", "preds": [{ "id": "A8", "type": "FS", "lag": 0 }, { "id": "A9", "type": "FS", "lag": 0 }], "req": { "R1": 1 } }
        ]
    })
}

#[test]
fn compute_costs_score_and_drag_table_invariants() {
    let raw = synthetic_opt_project_json();
    let (p, costing) = from_json(&raw).expect("from_json");
    assert!(is_fast_project(&p));

    let cpm = solve_cpm(&p).expect("cpm");
    let order = make_order(&p, Rule::Lst, 1).expect("order");
    let lev = airl(&p, &order).expect("airl");
    assert!(lev.makespan >= cpm.makespan);

    let costs = compute_costs(&p, &costing, lev.makespan, lev.makespan_wd, &lev.usage)
        .expect("compute_costs");
    assert!(costs.time_cost > 0.0);
    assert!(costs.total >= costs.time_cost);
    assert_eq!(
        costs.total,
        costs.time_cost + costs.idle_cost + costs.penalty
    );
    assert_eq!(score_of(lev.makespan, &costs, Objective::Cost), costs.total);
    assert!(score_of(lev.makespan, &costs, Objective::Time) >= lev.makespan as f64);

    let drag = drag_table(&p, costing.day_cost, DragMode::Airl, Some(&order)).expect("drag_table");
    assert_eq!(drag.len(), p.activities.len());
    assert!(drag.iter().any(|row| row.drag > 0));
}

#[test]
fn memetic_search_is_deterministic_monotone_and_feasible() {
    let raw = synthetic_opt_project_json();
    let (p, _) = from_json(&raw).expect("from_json");
    let opts = SearchOpts {
        seed: 2026,
        iters: 120,
        samples: None,
        warm_starts: Vec::new(),
    };

    let mut s1 = Search::new(&p, &opts).expect("search 1");
    let mut s2 = Search::new(&p, &opts).expect("search 2");
    let mut prev_best = i64::MAX;

    for _ in 0..120 {
        let st1 = s1.step();
        let st2 = s2.step();
        assert_eq!(st1.best_makespan, st2.best_makespan);
        assert!(
            st1.best_makespan <= prev_best,
            "best_makespan must be monotonically non-increasing"
        );
        prev_best = st1.best_makespan;
    }

    let (b1, o1) = s1.best();
    let (b2, o2) = s2.best();
    assert_eq!(b1, b2);
    assert_eq!(o1, o2);
    let replay = airl(&p, o1).expect("replay airl");
    assert_eq!(replay.makespan, prev_best);
    assert!(replay.overloads.is_empty());
}
