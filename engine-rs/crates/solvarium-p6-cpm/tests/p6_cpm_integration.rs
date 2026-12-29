//! Integration & regression tests for `solvarium-p6-cpm`: P6 minute-level CPM semantics,
//! calendars, SS/FF/SF lags, negative float constraints, milestones, retained logic vs
//! progress override, multiple float paths, resource leveling, and 1,000-activity ScaleArena.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::BTreeMap;

use solvarium_p6_cpm::{
    Assignment, Constraint, ConstraintType, DAY_MS, DEFAULT_UNIT_MS, FloatPathOrder, LevelOptions,
    LinkType, MIN_MS, P6Link, P6Options, P6Task, ProgressMode, ResourceDef, ScaleArena, Shift,
    TaskStatus, TaskType, WorkCalendar, generate_scale_fixture, level_p6_resources, solve_p6_cpm,
};

const H: i64 = 60;
const MON_DAY: i64 = 20_458; // 2026-01-05 (Monday)

fn at(day_offset: i64, hour: i64, min: i64) -> i64 {
    (MON_DAY + day_offset) * DAY_MS + (hour * 60 + min) * MIN_MS
}

fn std_5day_cal() -> WorkCalendar {
    let work = vec![Shift::new(8 * 60, 16 * 60)];
    WorkCalendar::from_pattern(
        [
            vec![],
            work.clone(),
            work.clone(),
            work.clone(),
            work.clone(),
            work,
            vec![],
        ],
        BTreeMap::new(),
        DEFAULT_UNIT_MS,
    )
}

fn make_task(code: &str, dur_h: i64) -> P6Task {
    P6Task {
        code: code.into(),
        task_type: TaskType::Task,
        status: TaskStatus::NotStart,
        cal: 0,
        rsrc_cal: None,
        priority: 3,
        dur: dur_h * H,
        act_start: None,
        act_end: None,
        exp_end: None,
        suspend: None,
        resume: None,
        cstr: Vec::new(),
        ext_es: None,
        ext_lf: None,
        ext_succ: Vec::new(),
        members: Vec::new(),
    }
}

#[test]
fn p6_ss_ff_lags_and_milestones_compute_exact_dates() {
    let cals = vec![std_5day_cal()];
    let mut ms_start = make_task("MS0", 0);
    ms_start.task_type = TaskType::Start;
    let t1 = make_task("T1", 16); // 2 days
    let t2 = make_task("T2", 16); // 2 days
    let mut ms_fin = make_task("MSF", 0);
    ms_fin.task_type = TaskType::Finish;

    let links = vec![
        P6Link {
            from: 0,
            to: 1,
            link_type: LinkType::FS,
            lag: 0,
        },
        P6Link {
            from: 1,
            to: 2,
            link_type: LinkType::SS,
            lag: 8 * H, // +1 day SS lag
        },
        P6Link {
            from: 2,
            to: 3,
            link_type: LinkType::FF,
            lag: 0,
        },
    ];
    let res = solve_p6_cpm(
        &cals,
        &[ms_start, t1, t2, ms_fin],
        &links,
        at(0, 8, 0),
        &P6Options::default(),
    );
    assert!(res.ok);
    assert_eq!(res.es[1], Some(at(0, 8, 0)));
    assert_eq!(res.ef[1], Some(at(1, 16, 0)));
    assert_eq!(res.es[2], Some(at(1, 8, 0)));
    assert_eq!(res.ef[2], Some(at(2, 16, 0)));
    assert_eq!(res.ef[3], Some(at(2, 16, 0)));
    assert!(res.critical[2]);
}

#[test]
fn finish_on_or_before_constraint_creates_negative_float() {
    let cals = vec![std_5day_cal()];
    let t1 = make_task("A", 24); // 3 days (Mon-Wed)
    let mut t2 = make_task("B", 16); // 2 days (Thu-Fri)
    t2.cstr.push(Constraint {
        kind: ConstraintType::FinishOnOrBefore,
        t: Some(at(2, 16, 0)),
    });
    let links = vec![P6Link {
        from: 0,
        to: 1,
        link_type: LinkType::FS,
        lag: 0,
    }];
    let res = solve_p6_cpm(&cals, &[t1, t2], &links, at(0, 8, 0), &P6Options::default());
    assert!(res.ok);
    assert_eq!(res.tf[1], Some(-16 * H));
    assert_eq!(res.tf[0], Some(-16 * H));
}

#[test]
fn retained_logic_vs_progress_override_out_of_sequence() {
    let cals = vec![std_5day_cal()];
    let a = make_task("A", 16);
    let mut b = make_task("B", 8);
    b.status = TaskStatus::Active;
    b.act_start = Some(at(0, 8, 0));
    let links = vec![P6Link {
        from: 0,
        to: 1,
        link_type: LinkType::FS,
        lag: 0,
    }];
    let dd = at(1, 8, 0);

    let opts_ret = P6Options {
        progress_mode: ProgressMode::RetainedLogic,
        ..Default::default()
    };
    let res_ret = solve_p6_cpm(&cals, &[a.clone(), b.clone()], &links, dd, &opts_ret);

    let opts_ovr = P6Options {
        progress_mode: ProgressMode::ProgressOverride,
        ..Default::default()
    };
    let res_ovr = solve_p6_cpm(&cals, &[a, b], &links, dd, &opts_ovr);

    assert!(res_ret.ef[1] > res_ovr.ef[1]);
    assert_eq!(res_ovr.ef[1], Some(at(1, 16, 0)));
}

#[test]
fn multiple_float_paths_and_resource_leveling_resolve_overloads() {
    let cals = vec![std_5day_cal()];
    let mut t0 = make_task("T0", 16);
    t0.priority = 1;
    let mut t1 = make_task("T1", 16);
    t1.priority = 5;
    let t2 = make_task("T2", 8);
    let links = vec![
        P6Link {
            from: 0,
            to: 2,
            link_type: LinkType::FS,
            lag: 0,
        },
        P6Link {
            from: 1,
            to: 2,
            link_type: LinkType::FS,
            lag: 0,
        },
    ];
    let tasks = vec![t0, t1, t2];
    let dd = at(0, 8, 0);
    let opts = P6Options {
        multi_float_paths: true,
        float_path_order: FloatPathOrder::TotalFloat,
        float_path_count: Some(5),
        float_path_target: Some(2),
        ..Default::default()
    };
    let cpm = solve_p6_cpm(&cals, &tasks, &links, dd, &opts);
    assert!(cpm.ok);
    assert!(!cpm.float_paths.is_empty());

    let resources = vec![ResourceDef {
        id: "CRANE".into(),
        name: "Tower Crane".into(),
        cal: 0,
        max_units_per_hour: 1.0,
    }];
    let assignments = vec![
        Assignment {
            task: 0,
            resource: 0,
            units_per_hour: 1.0,
            budgeted_units: 16.0,
            remaining_units: 16.0,
            curve: None,
            lag: 0,
        },
        Assignment {
            task: 1,
            resource: 0,
            units_per_hour: 1.0,
            budgeted_units: 16.0,
            remaining_units: 16.0,
            curve: None,
            lag: 0,
        },
    ];
    let lev = level_p6_resources(
        &cals,
        &tasks,
        &links,
        dd,
        &P6Options::default(),
        &resources,
        &[],
        &assignments,
        &LevelOptions::default(),
    );
    assert!(lev.ok);
    assert_ne!(lev.leveled_es[0], lev.leveled_es[1]);
    assert!(lev.leveled_ef[2] > cpm.ef[2]);
}

#[test]
fn scale_arena_1000_activities_is_deterministic() {
    let slv = generate_scale_fixture(1000, 2026);
    let arena = ScaleArena::from_slv(&slv);
    let r1 = arena.solve_fast();
    let r2 = arena.solve_fast();
    assert!(r1.summary.ok);
    assert_eq!(r1.summary.makespan_min, r2.summary.makespan_min);
    assert_eq!(r1.summary.critical_count, r2.summary.critical_count);
    assert_eq!(r1.summary.checksum, r2.summary.checksum);
    assert_eq!(r1.es_min, r2.es_min);
    assert!(r1.summary.makespan_min > 0);
}

#[test]
fn out_of_sequence_retained_vs_override_backward_float() {
    let cals = vec![std_5day_cal()];
    let mut a = make_task("A", 40); // 5d remaining
    a.status = TaskStatus::Active;
    a.act_start = Some(at(0, 8, 0));
    let mut b = make_task("B", 16); // 2d remaining, started out-of-sequence
    b.status = TaskStatus::Active;
    b.act_start = Some(at(1, 8, 0));
    let c = make_task("C", 16); // 2d not started
    let tasks = vec![a, b, c];
    let links = vec![
        P6Link {
            from: 0,
            to: 1,
            link_type: LinkType::FS,
            lag: 0,
        },
        P6Link {
            from: 1,
            to: 2,
            link_type: LinkType::FS,
            lag: 0,
        },
    ];
    let dd = at(2, 8, 0);

    let retained = solve_p6_cpm(
        &cals,
        &tasks,
        &links,
        dd,
        &P6Options {
            progress_mode: ProgressMode::RetainedLogic,
            ..Default::default()
        },
    );
    let over = solve_p6_cpm(
        &cals,
        &tasks,
        &links,
        dd,
        &P6Options {
            progress_mode: ProgressMode::ProgressOverride,
            ..Default::default()
        },
    );
    assert!(retained.ok && over.ok);
    assert!(retained.ef[1].unwrap() > over.ef[1].unwrap());
    assert!(retained.finish.unwrap() > over.finish.unwrap());
    assert_eq!(over.rs[1].unwrap(), dd);
    assert_eq!(over.tf[0].unwrap(), 0);
    assert!(over.tf[1].unwrap() > 0);
}
