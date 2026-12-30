use std::collections::BTreeMap;
use std::time::Instant;

use solvarium_p6_cpm::calendar::{DAY_MS, DEFAULT_UNIT_MS, Shift, WorkCalendar};
use solvarium_p6_cpm::cpm::solve_p6_cpm;
use solvarium_p6_cpm::model::{
    Constraint, ConstraintType, LinkType, P6Link, P6Options, P6Task, ProgressMode, TaskStatus,
    TaskType,
};
use solvarium_p6_cpm::scale_arena::{ScaleArena, generate_scale_fixture};

const BASE_DD: i64 = 1_767_571_200_000; // 2026-01-05T00:00:00Z (Monday)

fn make_task(code: String, dur: i64) -> P6Task {
    P6Task {
        code,
        task_type: TaskType::Task,
        status: TaskStatus::NotStart,
        cal: 0,
        rsrc_cal: None,
        priority: 3,
        dur,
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

fn build_multi_calendars() -> Vec<WorkCalendar> {
    let shift_8h = vec![Shift::new(8 * 60, 16 * 60)];
    let shift_10h = vec![Shift::new(7 * 60, 17 * 60)];
    let shift_night = vec![Shift::new(22 * 60, 6 * 60)];
    let shift_24h = vec![Shift::new(0, 1440)];

    let mut ex_5d = BTreeMap::new();
    let base_day = BASE_DD / DAY_MS;
    for k in 1..=12 {
        ex_5d.insert(base_day + k * 30, Vec::new());
    }
    let cal_5d = WorkCalendar::from_pattern(
        [
            Vec::new(),
            shift_8h.clone(),
            shift_8h.clone(),
            shift_8h.clone(),
            shift_8h.clone(),
            shift_8h,
            Vec::new(),
        ],
        ex_5d,
        DEFAULT_UNIT_MS,
    );
    let cal_6d = WorkCalendar::from_pattern(
        [
            Vec::new(),
            shift_10h.clone(),
            shift_10h.clone(),
            shift_10h.clone(),
            shift_10h.clone(),
            shift_10h.clone(),
            shift_10h,
        ],
        BTreeMap::new(),
        DEFAULT_UNIT_MS,
    );
    let cal_7d_night = WorkCalendar::from_pattern(
        [
            shift_night.clone(),
            shift_night.clone(),
            shift_night.clone(),
            shift_night.clone(),
            shift_night.clone(),
            shift_night.clone(),
            shift_night,
        ],
        BTreeMap::new(),
        DEFAULT_UNIT_MS,
    );
    let cal_24h = WorkCalendar::from_pattern(
        [
            shift_24h.clone(),
            shift_24h.clone(),
            shift_24h.clone(),
            shift_24h.clone(),
            shift_24h.clone(),
            shift_24h.clone(),
            shift_24h,
        ],
        BTreeMap::new(),
        DEFAULT_UNIT_MS,
    );
    vec![cal_5d, cal_6d, cal_7d_night, cal_24h]
}

fn build_complex_p6_network(n_tasks: usize) -> (Vec<WorkCalendar>, Vec<P6Task>, Vec<P6Link>) {
    let cals = build_multi_calendars();
    let mut tasks = Vec::with_capacity(n_tasks);
    let mut links = Vec::with_capacity(n_tasks * 2);

    let loe_count = (n_tasks / 500).max(2);
    let wbs_count = (n_tasks / 1000).max(2);
    let regular_count = n_tasks - loe_count - wbs_count;

    let mut state: u64 = 0x5EED_CAFE_1234_5678 ^ (n_tasks as u64);
    let mut next_u64 = || -> u64 {
        state = state
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        state >> 16
    };

    for i in 0..regular_count {
        let mut t = make_task(format!("A{i:05}"), 480);
        t.cal = i % cals.len();
        t.dur = if i % 40 == 0 {
            0
        } else {
            ((next_u64() % 10 + 1) as i64) * 480
        };
        if i % 40 == 0 {
            t.task_type = if i % 80 == 0 {
                TaskType::Start
            } else {
                TaskType::Finish
            };
        }

        if i < regular_count / 10 {
            if i % 5 == 0 {
                t.status = TaskStatus::Active;
                t.act_start = Some(BASE_DD - 3 * DAY_MS);
                t.dur = 2 * 480;
            } else if i % 7 == 0 {
                t.status = TaskStatus::Complete;
                t.act_start = Some(BASE_DD - 10 * DAY_MS);
                t.act_end = Some(BASE_DD - 2 * DAY_MS);
                t.dur = 0;
            }
        }

        match i % 97 {
            11 => t.cstr.push(Constraint {
                kind: ConstraintType::StartOnOrAfter,
                t: Some(BASE_DD + 14 * DAY_MS),
            }),
            23 => t.cstr.push(Constraint {
                kind: ConstraintType::FinishOnOrBefore,
                t: Some(BASE_DD + 180 * DAY_MS),
            }),
            37 => t.cstr.push(Constraint {
                kind: ConstraintType::MandatoryStart,
                t: Some(BASE_DD + 7 * DAY_MS),
            }),
            53 => t.cstr.push(Constraint {
                kind: ConstraintType::MandatoryFinish,
                t: Some(BASE_DD + 60 * DAY_MS),
            }),
            71 => t.cstr.push(Constraint {
                kind: ConstraintType::AsLateAsPossible,
                t: None,
            }),
            _ => {}
        }

        tasks.push(t);

        if i > 0 {
            let span = i.min(24);
            let p1 = i - 1 - ((next_u64() as usize) % span);
            let lt = match i % 10 {
                0..=5 => LinkType::FS,
                6..=7 => LinkType::SS,
                8 => LinkType::FF,
                _ => LinkType::SF,
            };
            let lag = match i % 9 {
                0 => 480,
                1 => -240,
                2 => 960,
                _ => 0,
            };
            links.push(P6Link {
                from: p1,
                to: i,
                link_type: lt,
                lag,
            });

            if i > 4 && (next_u64() % 3 != 0) {
                let p2 = i - 1 - ((next_u64() as usize) % i.min(64));
                if p2 != p1 {
                    links.push(P6Link {
                        from: p2,
                        to: i,
                        link_type: LinkType::FS,
                        lag: 0,
                    });
                }
            }
        }
    }

    for k in 0..loe_count {
        let idx = tasks.len();
        let mut loe = make_task(format!("LOE{k:03}"), 480);
        loe.task_type = TaskType::Loe;
        loe.cal = 0;
        loe.dur = 480;
        tasks.push(loe);
        let anchor_a = (k * 200).min(regular_count - 1);
        let anchor_b = (anchor_a + 150).min(regular_count - 1);
        links.push(P6Link {
            from: anchor_a,
            to: idx,
            link_type: LinkType::SS,
            lag: 0,
        });
        links.push(P6Link {
            from: anchor_b,
            to: idx,
            link_type: LinkType::FF,
            lag: 0,
        });
    }

    for k in 0..wbs_count {
        let mut wbs = make_task(format!("WBS{k:03}"), 0);
        wbs.task_type = TaskType::Wbs;
        wbs.cal = 0;
        let start = (k * 500).min(regular_count);
        let end = (start + 250).min(regular_count);
        wbs.members = (start..end).collect();
        tasks.push(wbs);
    }

    (cals, tasks, links)
}

#[test]
fn stress_p6_cpm_10k_and_25k_multi_calendar_constraints_oos_loe_determinism() {
    for n in [10_000usize, 25_000usize] {
        let (cals, tasks, links) = build_complex_p6_network(n);

        let opts_retained = P6Options {
            progress_mode: ProgressMode::RetainedLogic,
            ..P6Options::default()
        };

        let t0 = Instant::now();
        let res_a = solve_p6_cpm(&cals, &tasks, &links, BASE_DD, &opts_retained);
        let ms_retained = t0.elapsed().as_secs_f64() * 1000.0;

        let res_b = solve_p6_cpm(&cals, &tasks, &links, BASE_DD, &opts_retained);

        assert!(
            res_a.ok,
            "RetainedLogic solve failed for {n}: {:?}",
            res_a.error
        );
        assert!(res_a.finish.is_some(), "expected finish for {n}");
        assert_eq!(res_a.es, res_b.es, "ES must be deterministic for {n}");
        assert_eq!(res_a.ef, res_b.ef, "EF must be deterministic for {n}");
        assert_eq!(res_a.ls, res_b.ls, "LS must be deterministic for {n}");
        assert_eq!(res_a.lf, res_b.lf, "LF must be deterministic for {n}");
        assert_eq!(res_a.tf, res_b.tf, "TF must be deterministic for {n}");
        assert_eq!(res_a.ff, res_b.ff, "FF must be deterministic for {n}");
        assert_eq!(
            res_a.finish, res_b.finish,
            "finish must be deterministic for {n}"
        );

        let opts_override = P6Options {
            progress_mode: ProgressMode::ProgressOverride,
            ..P6Options::default()
        };
        let t1 = Instant::now();
        let res_ov = solve_p6_cpm(&cals, &tasks, &links, BASE_DD, &opts_override);
        let ms_override = t1.elapsed().as_secs_f64() * 1000.0;
        assert!(
            res_ov.ok,
            "ProgressOverride solve failed for {n}: {:?}",
            res_ov.error
        );
        assert!(res_ov.finish.is_some());

        eprintln!(
            "[stress_p6_cpm] n={n} links={} retained={ms_retained:.2}ms override={ms_override:.2}ms",
            links.len()
        );
    }
}

#[test]
fn stress_p6_cpm_deep_chain_10k_no_stack_overflow() {
    let n = 10_000usize;
    let cals = build_multi_calendars();
    let mut tasks = Vec::with_capacity(n);
    let mut links = Vec::with_capacity(n - 1);
    for i in 0..n {
        let t = make_task(format!("C{i:05}"), 60);
        tasks.push(t);
        if i > 0 {
            links.push(P6Link {
                from: i - 1,
                to: i,
                link_type: LinkType::FS,
                lag: 0,
            });
        }
    }
    let t0 = Instant::now();
    let res = solve_p6_cpm(&cals, &tasks, &links, BASE_DD, &P6Options::default());
    let ms = t0.elapsed().as_secs_f64() * 1000.0;
    assert!(res.ok);
    assert!(res.finish.is_some());
    assert!(res.critical.iter().all(|&c| c));
    eprintln!("[stress_deep_chain] n={n} elapsed={ms:.2}ms");
}

#[test]
fn stress_p6_cpm_cycles_and_extreme_dates_no_panic() {
    let cals = build_multi_calendars();

    // 1. Cycle embedded in 10k-node graph must return ok=false with exact loop members.
    let n = 10_000usize;
    let mut tasks: Vec<P6Task> = (0..n).map(|i| make_task(format!("L{i:05}"), 480)).collect();
    let mut links = Vec::with_capacity(n);
    for i in 1..n {
        links.push(P6Link {
            from: i - 1,
            to: i,
            link_type: LinkType::FS,
            lag: 0,
        });
    }
    links.push(P6Link {
        from: 5005,
        to: 5000,
        link_type: LinkType::FS,
        lag: 0,
    });
    let cyc = solve_p6_cpm(&cals, &tasks, &links, BASE_DD, &P6Options::default());
    assert!(!cyc.ok);
    assert_eq!(cyc.loops, vec![5000, 5001, 5002, 5003, 5004, 5005]);

    // 2. Completed task with skipped completed pred must not overflow i64::MIN.
    tasks.truncate(2);
    tasks[0].status = TaskStatus::Complete;
    tasks[0].act_start = Some(BASE_DD - 5 * DAY_MS);
    tasks[0].act_end = Some(BASE_DD - 3 * DAY_MS);
    tasks[1].status = TaskStatus::Complete;
    tasks[1].act_start = Some(BASE_DD - 2 * DAY_MS);
    tasks[1].act_end = Some(BASE_DD - DAY_MS);
    let done_links = vec![P6Link {
        from: 0,
        to: 1,
        link_type: LinkType::FS,
        lag: 0,
    }];
    let done_res = solve_p6_cpm(&cals, &tasks, &done_links, BASE_DD, &P6Options::default());
    assert!(done_res.ok);
    assert_eq!(done_res.es[1], Some(BASE_DD - 2 * DAY_MS));
}

#[test]
fn stress_scale_arena_10k_and_25k_deterministic() {
    for n in [10_000usize, 25_000usize] {
        let proj = generate_scale_fixture(n, 42);
        let t0 = Instant::now();
        let arena = ScaleArena::from_slv(&proj);
        let res_a = arena.solve_fast();
        let ms = t0.elapsed().as_secs_f64() * 1000.0;
        let res_b = arena.solve_fast();
        assert!(res_a.summary.ok);
        assert_eq!(res_a.summary.activity_count, n);
        assert_eq!(res_a.summary.checksum, res_b.summary.checksum);
        eprintln!(
            "[stress_scale_arena] n={n} links={} elapsed={ms:.2}ms makespan_min={} critical={}",
            res_a.summary.link_count, res_a.summary.makespan_min, res_a.summary.critical_count
        );
    }
}
