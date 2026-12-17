//! Core CPM integration & regression invariants: forward/backward pass, float, open ends,
//! FS/SS/FF/SF lags, cycles, calendar exceptions, resource overloads, and large DAG determinism.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use solvarium_core::Calendar;
use solvarium_cpm::{Activity, CpmError, Link, LinkType, Project, Resource, solve_cpm};

fn std_cal(horizon: i32, holidays: &[i32]) -> Calendar {
    if holidays.is_empty() {
        Calendar::new(
            "wd5",
            "Standard 5d",
            [true, true, true, true, true, false, false],
            0,
            horizon,
        )
    } else {
        Calendar::with_exceptions(
            "wd5",
            "Standard 5d",
            [true, true, true, true, true, false, false],
            0,
            horizon,
            holidays,
            &[],
        )
    }
}

fn plain_project(activities: Vec<Activity>, resources: Vec<Resource>, horizon: i32) -> Project {
    Project {
        horizon,
        default_cal: "wd5".to_string(),
        calendars: vec![std_cal(horizon, &[])],
        resources,
        activities,
    }
}

#[test]
fn forward_backward_pass_float_and_critical_path_invariants() {
    // Diamond: A(4d) -> B(6d) and A(4d) -> C(2d); B & C -> D(3d)
    // Critical path: A -> B -> D (13 wd). C has 4 wd total float.
    let acts = vec![
        Activity {
            id: "A".into(),
            dur: 4,
            cal: Some("wd5".into()),
            preds: vec![],
            req: vec![],
        },
        Activity {
            id: "B".into(),
            dur: 6,
            cal: Some("wd5".into()),
            preds: vec![Link {
                id: "A".into(),
                kind: LinkType::Fs,
                lag: 0,
            }],
            req: vec![],
        },
        Activity {
            id: "C".into(),
            dur: 2,
            cal: Some("wd5".into()),
            preds: vec![Link {
                id: "A".into(),
                kind: LinkType::Fs,
                lag: 0,
            }],
            req: vec![],
        },
        Activity {
            id: "D".into(),
            dur: 3,
            cal: Some("wd5".into()),
            preds: vec![
                Link {
                    id: "B".into(),
                    kind: LinkType::Fs,
                    lag: 0,
                },
                Link {
                    id: "C".into(),
                    kind: LinkType::Fs,
                    lag: 0,
                },
            ],
            req: vec![],
        },
    ];
    let p = plain_project(acts, vec![], 60);
    let r = solve_cpm(&p).expect("solve_cpm");
    assert_eq!(r.makespan_wd, 13);
    assert_eq!(r.tf, vec![0, 0, 4, 0]);
    assert_eq!(r.critical, vec![true, true, false, true]);
    for i in 0..p.activities.len() {
        assert!(r.s[i] <= r.ls[i], "S <= LS for {}", p.activities[i].id);
        assert!(r.f[i] <= r.lf[i], "F <= LF for {}", p.activities[i].id);
    }
}

#[test]
fn open_ends_multiple_starts_and_finishes_compute_exact_float() {
    // Two independent chains: X1(5d)->X2(5d) (10wd) and Y1(3d)->Y2(3d) (6wd)
    let acts = vec![
        Activity {
            id: "X1".into(),
            dur: 5,
            cal: Some("wd5".into()),
            preds: vec![],
            req: vec![],
        },
        Activity {
            id: "X2".into(),
            dur: 5,
            cal: Some("wd5".into()),
            preds: vec![Link {
                id: "X1".into(),
                kind: LinkType::Fs,
                lag: 0,
            }],
            req: vec![],
        },
        Activity {
            id: "Y1".into(),
            dur: 3,
            cal: Some("wd5".into()),
            preds: vec![],
            req: vec![],
        },
        Activity {
            id: "Y2".into(),
            dur: 3,
            cal: Some("wd5".into()),
            preds: vec![Link {
                id: "Y1".into(),
                kind: LinkType::Fs,
                lag: 0,
            }],
            req: vec![],
        },
    ];
    let p = plain_project(acts, vec![], 60);
    let r = solve_cpm(&p).expect("solve_cpm");
    assert_eq!(r.makespan_wd, 10);
    assert_eq!(r.tf[0], 0);
    assert_eq!(r.tf[1], 0);
    assert_eq!(r.tf[2], 4);
    assert_eq!(r.tf[3], 4);
}

#[test]
fn ss_ff_sf_relationships_with_lags_and_leads() {
    let acts = vec![
        Activity {
            id: "A".into(),
            dur: 5,
            cal: Some("wd5".into()),
            preds: vec![],
            req: vec![],
        },
        Activity {
            id: "B".into(),
            dur: 4,
            cal: Some("wd5".into()),
            preds: vec![Link {
                id: "A".into(),
                kind: LinkType::Ss,
                lag: 2,
            }],
            req: vec![],
        },
        Activity {
            id: "C".into(),
            dur: 3,
            cal: Some("wd5".into()),
            preds: vec![Link {
                id: "B".into(),
                kind: LinkType::Ff,
                lag: 1,
            }],
            req: vec![],
        },
        Activity {
            id: "D".into(),
            dur: 2,
            cal: Some("wd5".into()),
            preds: vec![Link {
                id: "C".into(),
                kind: LinkType::Fs,
                lag: -1,
            }],
            req: vec![],
        },
    ];
    let p = plain_project(acts, vec![], 60);
    let r = solve_cpm(&p).expect("solve_cpm");
    assert_eq!(r.s[0], 0);
    assert_eq!(r.s[1], 2);
    assert!(r.f[2] > r.f[1]);
    assert!(r.s[3] < r.f[2]);
}

#[test]
fn cycle_detection_returns_cpm_error_cycle() {
    let acts = vec![
        Activity {
            id: "A".into(),
            dur: 3,
            cal: Some("wd5".into()),
            preds: vec![Link {
                id: "B".into(),
                kind: LinkType::Fs,
                lag: 0,
            }],
            req: vec![],
        },
        Activity {
            id: "B".into(),
            dur: 3,
            cal: Some("wd5".into()),
            preds: vec![Link {
                id: "A".into(),
                kind: LinkType::Fs,
                lag: 0,
            }],
            req: vec![],
        },
    ];
    let p = plain_project(acts, vec![], 40);
    let err = solve_cpm(&p).unwrap_err();
    match err {
        CpmError::Cycle(c) => assert!(c.len() >= 2),
        other => panic!("expected cycle error, got {other:?}"),
    }
}

#[test]
fn resource_overload_detection_and_synthetic_500_act_dag() {
    let acts = vec![
        Activity {
            id: "P1".into(),
            dur: 4,
            cal: Some("wd5".into()),
            preds: vec![],
            req: vec![("R1".into(), 3)],
        },
        Activity {
            id: "P2".into(),
            dur: 4,
            cal: Some("wd5".into()),
            preds: vec![],
            req: vec![("R1".into(), 3)],
        },
    ];
    let res = vec![Resource {
        id: "R1".into(),
        cap: 4.0,
    }];
    let p = plain_project(acts, res, 40);
    let r = solve_cpm(&p).expect("solve_cpm");
    assert_eq!(r.overloads.len(), 1);
    assert_eq!(r.overloads[0].res, "R1");
    assert_eq!(r.overloads[0].peak, 6);

    // 500-activity deterministic synthetic DAG with calendar exceptions
    let big = Project {
        horizon: 1200,
        default_cal: "wd5".to_string(),
        calendars: vec![std_cal(1200, &[10, 20, 30])],
        resources: vec![Resource {
            id: "R1".into(),
            cap: 6.0,
        }],
        activities: (0..500_usize)
            .map(|i| {
                let mut preds = Vec::new();
                if i >= 5 {
                    preds.push(Link {
                        id: format!("A{:04}", i - 5),
                        kind: LinkType::Fs,
                        lag: 0,
                    });
                }
                if i >= 1 && i % 7 == 0 {
                    preds.push(Link {
                        id: format!("A{:04}", i - 1),
                        kind: LinkType::Ss,
                        lag: 1,
                    });
                }
                Activity {
                    id: format!("A{:04}", i),
                    dur: (2 + (i % 5)) as i64,
                    cal: Some("wd5".into()),
                    preds,
                    req: vec![("R1".into(), (1 + (i % 2)) as i64)],
                }
            })
            .collect(),
    };
    let r1 = solve_cpm(&big).expect("big cpm 1");
    let r2 = solve_cpm(&big).expect("big cpm 2");
    assert_eq!(r1.makespan, r2.makespan);
    assert_eq!(r1.tf, r2.tf);
    assert!(r1.critical.iter().any(|&c| c));
}
