//! Minute-level P6 work calendars, full CPM solver, and multiple float paths.

pub mod analysis;
pub mod calc_profile;
pub mod calendar;
pub mod cost_rates;
pub mod cpm;
pub mod float_paths;
pub mod level;
pub mod model;
pub mod scale_arena;
pub mod spider_rules;

pub use analysis::{
    BaselineDiffOpts, BaselineDiffResult, BaselineSnapAct, GcEvalInput, GcEvalResult,
    curve_weights, evaluate_global_change, preview_update_baseline, prorate_curve_21,
    resolve_relative_day, spread_resource_curve,
};
pub use calc_profile::{
    CalcProfileConfig, CalcProfileId, DateDisplayMode, apply_profile_to_options, parse_profile_id,
    profile_defaults, solve_with_profile,
};

pub use calendar::{DAY_MS, DEFAULT_UNIT_MS, MIN_MS, Shift, WorkCalendar};
pub use cost_rates::{SlvCostRollup, compute_slv_cost_rollup, resolve_effective_rate};
pub use cpm::{solve_p6_cpm, solve_p6_input};
pub use float_paths::extract_float_paths;
pub use level::{EVEN_CURVE, level_p6_input, level_p6_resources, spread_assignment};
pub use model::{
    Assignment, CalendarInput, Constraint, ConstraintType, CriticalType, CurveSpreadBucket,
    ExtSucc, FloatPath, FloatPathOrder, FloatType, LagCalMode, LevelInput, LevelLogEntry,
    LevelOptions, LevelResult, LevelSortField, LinkType, OuterDepend, OverloadInterval, P6Link,
    P6NetInput, P6Options, P6Result, P6Task, ProgressMode, ResourceCurve, ResourceDef, SortDir,
    TaskStatus, TaskType,
};
pub use scale_arena::{
    CsrEdge, ScaleArena, ScaleCpmResult, ScaleCpmSummary, generate_scale_fixture,
};
pub use spider_rules::{SlvCpmResult, level_slv_project, slv_to_p6_input, solve_slv_cpm};

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;

    const H: i64 = 60;
    // 2026-01-05 is Monday (UTC day 20458).
    const MON_DAY: i64 = 20_458;
    const MON_00: i64 = MON_DAY * DAY_MS;

    fn at(day_offset: i64, hour: i64, min: i64) -> i64 {
        (MON_DAY + day_offset) * DAY_MS + (hour * 60 + min) * MIN_MS
    }

    fn std_5day_cal() -> WorkCalendar {
        let work = vec![Shift::new(8 * 60, 16 * 60)];
        WorkCalendar::from_pattern(
            [
                vec![],       // Sun
                work.clone(), // Mon
                work.clone(), // Tue
                work.clone(), // Wed
                work.clone(), // Thu
                work,         // Fri
                vec![],       // Sat
            ],
            BTreeMap::new(),
            DEFAULT_UNIT_MS,
        )
    }

    fn task(code: &str, dur_h: i64) -> P6Task {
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
    fn calendar_overnight_shift_spans_midnight_and_survives_next_day_exception() {
        // Mon–Fri overnight shift 22:00–06:00 (8h = 480 min per shift).
        let night = vec![Shift::new(22 * 60, 6 * 60)];
        let mut exc = BTreeMap::new();
        // Tuesday is a holiday (no shifts starting Tuesday), but Monday night's 00:00–06:00 still works!
        exc.insert(MON_DAY + 1, vec![]);
        let cal = WorkCalendar::from_pattern(
            [
                vec![],
                night.clone(),
                night.clone(),
                night.clone(),
                night.clone(),
                night,
                vec![],
            ],
            exc,
            DEFAULT_UNIT_MS,
        );
        // Monday 22:00 + 8h finishes Tuesday 06:00 despite Tuesday exception.
        assert_eq!(cal.add(at(0, 22, 0), 8 * H, false), at(1, 6, 0));
        // Monday 22:00 + 9h finishes Wednesday 23:00 (Tuesday night 22:00 was cancelled by exception).
        assert_eq!(cal.add(at(0, 22, 0), 9 * H, false), at(2, 23, 0));
    }

    #[test]
    fn calendar_o1_far_future_dates_and_out_of_order_overlapping_shifts() {
        let messy = vec![Shift::new(10 * 60, 16 * 60), Shift::new(8 * 60, 12 * 60)];
        let cal = WorkCalendar::from_pattern(
            [
                vec![],
                messy.clone(),
                messy.clone(),
                messy.clone(),
                messy.clone(),
                messy,
                vec![],
            ],
            BTreeMap::new(),
            DEFAULT_UNIT_MS,
        );
        // Union of [08:00, 12:00] and [10:00, 16:00] is [08:00, 16:00] = 480 min.
        assert_eq!(cal.add(at(0, 8, 0), 8 * H, false), at(0, 16, 0));
        // Far future date (year 2200) answers promptly in O(log E).
        let y2200 = 84_006 * DAY_MS + 8 * 60 * MIN_MS;
        let fin = cal.add(y2200, 40 * H, false);
        assert!(fin > y2200);
        assert_eq!(cal.idx(fin) - cal.idx(y2200), 40 * H);
    }

    #[test]
    fn out_of_sequence_retained_vs_override_vs_actual_dates() {
        let cals = vec![std_5day_cal()];
        // A (Active, act_start Mon 08:00, rem 16h) -> FS -> B (Active, act_start Tue 08:00, rem 8h)
        // Data date = Wed 08:00.
        let mut a = task("A", 16);
        a.status = TaskStatus::Active;
        a.act_start = Some(at(0, 8, 0));
        let mut b = task("B", 8);
        b.status = TaskStatus::Active;
        b.act_start = Some(at(1, 8, 0));
        let links = vec![P6Link {
            from: 0,
            to: 1,
            link_type: LinkType::FS,
            lag: 0,
        }];
        let dd = at(2, 8, 0);

        // Retained Logic: B waits for A's remaining finish (Thu 16:00) -> B rem starts Fri 08:00.
        let r_ret = solve_p6_cpm(
            &cals,
            &[a.clone(), b.clone()],
            &links,
            dd,
            &P6Options::default(),
        );
        assert_eq!(r_ret.rs[1], Some(at(4, 8, 0)));

        // Progress Override: B ignores FS into started work -> B rem starts at DD (Wed 08:00).
        let o_ov = P6Options {
            progress_mode: ProgressMode::ProgressOverride,
            ..Default::default()
        };
        let r_ov = solve_p6_cpm(&cals, &[a.clone(), b.clone()], &links, dd, &o_ov);
        assert_eq!(r_ov.rs[1], Some(at(2, 8, 0)));

        // Actual Dates: completed predecessor C (act_end Mon 16:00) -> FS + 8h lag -> D (NotStart) at DD Thu 08:00.
        // Under Actual Dates, lag runs from C's act_end (Mon 16:00 + 8h = Tue 16:00), so D starts at DD (Thu 08:00),
        // whereas if C finished Wed 16:00 with 16h lag, D starts next Mon 08:00.
        let mut c_done = task("C", 8);
        c_done.status = TaskStatus::Complete;
        c_done.act_start = Some(at(0, 8, 0));
        c_done.act_end = Some(at(2, 16, 0)); // Wed 16:00
        let d_ns = task("D", 8);
        let l_cd = vec![P6Link {
            from: 0,
            to: 1,
            link_type: LinkType::FS,
            lag: 16 * H,
        }];
        let o_ad = P6Options {
            progress_mode: ProgressMode::ActualDates,
            ..Default::default()
        };
        let r_ad = solve_p6_cpm(&cals, &[c_done, d_ns], &l_cd, at(2, 8, 0), &o_ad);
        // Wed 16:00 + 16h lag = Fri 16:00 -> D starts next Mon 08:00 (day 7).
        assert_eq!(r_ad.es[1], Some(at(7, 8, 0)));
    }

    #[test]
    fn native_expected_finish_recomputes_duration_and_discards_ff_ties() {
        let cals = vec![std_5day_cal()];
        // A (8h) -> FS -> B (dur 8h, exp_end = Thu 16:00 = 3 days from Tue 08:00 -> 24h) -> FS -> C (8h).
        // Also X (40h) -> FF -> B should be discarded by REL-10 when use_expect_end is on.
        let a = task("A", 8);
        let mut b = task("B", 8);
        b.exp_end = Some(at(3, 16, 0)); // Thu 16:00
        let c = task("C", 8);
        let x = task("X", 40);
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
            P6Link {
                from: 3,
                to: 1,
                link_type: LinkType::FF,
                lag: 0,
            },
        ];
        let o = P6Options {
            use_expect_end: true,
            ..Default::default()
        };
        let r = solve_p6_cpm(&cals, &[a, b, c, x], &links, at(0, 8, 0), &o);
        assert_eq!(r.effective_dur[1], 24 * H);
        assert_eq!(r.ef[1], Some(at(3, 16, 0)));
        assert_eq!(r.es[2], Some(at(4, 8, 0)));
        assert_eq!(r.ff[1], Some(0));
    }

    #[test]
    fn suspend_resume_holds_remaining_start() {
        let cals = vec![std_5day_cal()];
        let mut a = task("A", 8);
        a.status = TaskStatus::Active;
        a.act_start = Some(at(0, 8, 0));
        a.suspend = Some(at(0, 12, 0));
        a.resume = Some(at(3, 8, 0)); // Thu 08:00
        let r = solve_p6_cpm(&cals, &[a], &[], at(1, 8, 0), &P6Options::default());
        assert_eq!(r.rs[0], Some(at(3, 8, 0)));
        assert_eq!(r.ef[0], Some(at(3, 16, 0)));
    }

    #[test]
    fn link_driving_and_multiple_float_paths() {
        let cals = vec![std_5day_cal()];
        // Two parallel paths into Finish (D, 8h):
        // Path 1 (critical): A (24h) -> D (8h)
        // Path 2 (float 8h): B (16h) -> D (8h)
        // Path 3 (float 16h): C (8h) -> D (8h)
        let tasks = vec![task("A", 24), task("B", 16), task("C", 8), task("D", 8)];
        let links = vec![
            P6Link {
                from: 0,
                to: 3,
                link_type: LinkType::FS,
                lag: 0,
            },
            P6Link {
                from: 1,
                to: 3,
                link_type: LinkType::FS,
                lag: 0,
            },
            P6Link {
                from: 2,
                to: 3,
                link_type: LinkType::FS,
                lag: 0,
            },
        ];
        let o = P6Options {
            multi_float_paths: true,
            float_path_count: Some(5),
            ..Default::default()
        };
        let r = solve_p6_cpm(&cals, &tasks, &links, MON_00, &o);
        assert!(r.ok);
        assert_eq!(r.link_driving, vec![true, false, false]);
        assert_eq!(r.link_ff, vec![Some(0), Some(8 * H), Some(16 * H)]);
        assert_eq!(r.float_paths.len(), 3);
        assert_eq!(r.float_paths[0].tasks, vec![0, 3]);
        assert_eq!(r.float_paths[0].float_units, 0);
        assert_eq!(r.float_paths[1].tasks, vec![1]);
        assert_eq!(r.float_paths[1].float_units, 8 * H);
        assert_eq!(r.float_paths[2].tasks, vec![2]);
        assert_eq!(r.float_paths[2].float_units, 16 * H);
    }

    #[test]
    fn constraints_secondary_and_must_finish_by() {
        let cals = vec![std_5day_cal()];
        // A (8h) with SNET Tue 08:00 + FNLT Tue 16:00, Must Finish By Wed 16:00.
        let mut a = task("A", 8);
        a.cstr.push(Constraint {
            kind: ConstraintType::StartOnOrAfter,
            t: Some(at(1, 8, 0)),
        });
        a.cstr.push(Constraint {
            kind: ConstraintType::FinishOnOrBefore,
            t: Some(at(1, 16, 0)),
        });
        // B (24h) -> finishes Wed 16:00, Must Finish By Tue 16:00 -> negative float -8h.
        let b = task("B", 24);
        let o = P6Options {
            use_project_end: true,
            project_end: Some(at(1, 16, 0)),
            ..Default::default()
        };
        let r = solve_p6_cpm(&cals, &[a, b], &[], at(0, 8, 0), &o);
        assert_eq!(r.es[0], Some(at(1, 8, 0)));
        assert_eq!(r.ef[0], Some(at(1, 16, 0)));
        assert_eq!(r.tf[0], Some(0));
        assert_eq!(r.tf[1], Some(-8 * H));
        assert!(r.critical[1]);
    }

    #[test]
    fn loe_and_wbs_summary_span_members() {
        let cals = vec![std_5day_cal()];
        let a = task("A", 8);
        let b = task("B", 16);
        let mut loe = task("LOE", 8);
        loe.task_type = TaskType::Loe;
        let mut wbs = task("WBS", 0);
        wbs.task_type = TaskType::Wbs;
        wbs.members = vec![0, 1];
        let links = vec![
            P6Link {
                from: 0,
                to: 1,
                link_type: LinkType::FS,
                lag: 0,
            },
            P6Link {
                from: 0,
                to: 2,
                link_type: LinkType::SS,
                lag: 0,
            },
            P6Link {
                from: 1,
                to: 2,
                link_type: LinkType::FF,
                lag: 0,
            },
        ];
        let r = solve_p6_cpm(
            &cals,
            &[a, b, loe, wbs],
            &links,
            at(0, 8, 0),
            &P6Options::default(),
        );
        assert_eq!(r.es[2], Some(at(0, 8, 0)));
        assert_eq!(r.ef[2], Some(at(2, 16, 0)));
        assert_eq!(r.es[3], Some(at(0, 8, 0)));
        assert_eq!(r.ef[3], Some(at(2, 16, 0)));
    }

    #[test]
    fn alap_slides_within_free_float() {
        let cals = vec![std_5day_cal()];
        // A (8h, ALAP) -> FS -> C (8h); B (24h) -> FS -> C (8h).
        // A should slide to start Wed 08:00 (finishing Wed 16:00 right before C Thu 08:00).
        let mut a = task("A", 8);
        a.cstr.push(Constraint {
            kind: ConstraintType::AsLateAsPossible,
            t: None,
        });
        let b = task("B", 24);
        let c = task("C", 8);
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
        let r = solve_p6_cpm(
            &cals,
            &[a, b, c],
            &links,
            at(0, 8, 0),
            &P6Options::default(),
        );
        assert_eq!(r.es[0], Some(at(2, 8, 0)));
        assert_eq!(r.ef[0], Some(at(2, 16, 0)));
        assert_eq!(r.ff[0], Some(0));
    }

    #[test]
    fn json_roundtrip_and_target_float_paths() {
        let work = vec![(8 * 60, 16 * 60)];
        let input = P6NetInput {
            unit: DEFAULT_UNIT_MS,
            data_date: at(0, 8, 0),
            cals: vec![CalendarInput::Pattern {
                week: [
                    vec![],
                    work.clone(),
                    work.clone(),
                    work.clone(),
                    work.clone(),
                    work,
                    vec![],
                ],
                exceptions: BTreeMap::new(),
            }],
            tasks: vec![task("A", 16), task("B", 8), task("C", 8), task("Z", 40)],
            links: vec![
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
            ],
            options: P6Options {
                multi_float_paths: true,
                float_path_order: FloatPathOrder::FreeFloat,
                float_path_count: Some(5),
                float_path_target: Some(2),
                ..Default::default()
            },
        };
        let raw = serde_json::to_string(&input).expect("serialize");
        let parsed: P6NetInput = serde_json::from_str(&raw).expect("deserialize");
        let r = solve_p6_input(parsed);
        assert!(r.ok);
        assert_eq!(r.float_paths.len(), 2);
        assert_eq!(r.float_paths[0].tasks, vec![0, 2]);
        assert_eq!(r.float_paths[1].tasks, vec![1]);
        assert_eq!(r.float_paths[1].float_units, 8 * H);
    }

    #[test]
    fn leveling_resolves_overload_by_priority_and_logs_delay() {
        let cals = vec![std_5day_cal()];
        // Two parallel 8h tasks competing for 1-unit crew; A has Priority 1 (Top), B has Priority 5 (Lowest).
        let mut a = task("A", 8);
        a.priority = 1;
        let mut b = task("B", 8);
        b.priority = 5;
        let resources = vec![ResourceDef {
            id: "CREW".into(),
            name: "Pipefitters".into(),
            cal: 0,
            max_units_per_hour: 1.0,
        }];
        let assignments = vec![
            Assignment {
                task: 0,
                resource: 0,
                units_per_hour: 1.0,
                budgeted_units: 8.0,
                remaining_units: 8.0,
                curve: None,
                lag: 0,
            },
            Assignment {
                task: 1,
                resource: 0,
                units_per_hour: 1.0,
                budgeted_units: 8.0,
                remaining_units: 8.0,
                curve: None,
                lag: 0,
            },
        ];
        let res = level_p6_resources(
            &cals,
            &[a, b],
            &[],
            at(0, 8, 0),
            &P6Options::default(),
            &resources,
            &[],
            &assignments,
            &LevelOptions::default(),
        );
        assert!(res.ok);
        assert!(res.overloads.is_empty());
        assert_eq!(res.leveled_es[0], Some(at(0, 8, 0)));
        assert_eq!(res.leveled_es[1], Some(at(1, 8, 0)));
        assert_eq!(res.log.len(), 1);
        assert_eq!(res.log[0].code, "B");
        assert_eq!(res.log[0].delay_units, 8 * H);
        assert_eq!(res.log[0].blocking_resources, vec![0]);
    }

    #[test]
    fn leveling_within_total_float_caps_delay_and_reports_overload() {
        let cals = vec![std_5day_cal()];
        let a = task("A", 8);
        let b = task("B", 8);
        let resources = vec![ResourceDef {
            id: "CRANE".into(),
            name: "Crane".into(),
            cal: 0,
            max_units_per_hour: 1.0,
        }];
        let assignments = vec![
            Assignment {
                task: 0,
                resource: 0,
                units_per_hour: 1.0,
                budgeted_units: 8.0,
                remaining_units: 8.0,
                curve: None,
                lag: 0,
            },
            Assignment {
                task: 1,
                resource: 0,
                units_per_hour: 1.0,
                budgeted_units: 8.0,
                remaining_units: 8.0,
                curve: None,
                lag: 0,
            },
        ];
        let opts = LevelOptions {
            within_total_float: true,
            ..Default::default()
        };
        let res = level_p6_resources(
            &cals,
            &[a, b],
            &[],
            at(0, 8, 0),
            &P6Options::default(),
            &resources,
            &[],
            &assignments,
            &opts,
        );
        assert!(res.ok);
        // Both have TF = 0, so B cannot delay past Mon 08:00 -> overload reported!
        assert_eq!(res.leveled_es[1], Some(at(0, 8, 0)));
        assert_eq!(res.overloads.len(), 1);
        assert!((res.overloads[0].required - 2.0).abs() < 1e-6);
    }

    #[test]
    fn tt_rsrc_uses_assigned_resource_calendar_and_21pt_curve_conserves_units() {
        // Cal 0: 5-day Mon-Fri 08:00-16:00; Cal 1: 7-day 08:00-16:00.
        let work = vec![Shift::new(8 * 60, 16 * 60)];
        let cal_7day = WorkCalendar::from_pattern(
            [
                work.clone(),
                work.clone(),
                work.clone(),
                work.clone(),
                work.clone(),
                work.clone(),
                work,
            ],
            BTreeMap::new(),
            DEFAULT_UNIT_MS,
        );
        let cals = vec![std_5day_cal(), cal_7day];
        // A is TT_Rsrc (6 days = 48h) starting Mon 08:00; on 7-day resource calendar it finishes Sat 16:00 (day 5), not Mon day 7!
        let mut a = task("A", 48);
        a.task_type = TaskType::Rsrc;
        let resources = vec![ResourceDef {
            id: "R7".into(),
            name: "7-day crew".into(),
            cal: 1,
            max_units_per_hour: 2.0,
        }];
        let mut front_pts = [0.0; 21];
        for (k, p) in front_pts.iter_mut().enumerate().skip(1) {
            *p = if k <= 10 { 8.0 } else { 2.0 };
        }
        let curves = vec![ResourceCurve {
            id: "FRONT".into(),
            name: "Front Loaded".into(),
            points: front_pts,
        }];
        let assignments = vec![Assignment {
            task: 0,
            resource: 0,
            units_per_hour: 1.0,
            budgeted_units: 100.0,
            remaining_units: 100.0,
            curve: Some(0),
            lag: 0,
        }];
        let res = level_p6_resources(
            &cals,
            &[a],
            &[],
            at(0, 8, 0),
            &P6Options::default(),
            &resources,
            &curves,
            &assignments,
            &LevelOptions::default(),
        );
        assert!(res.ok);
        assert_eq!(res.leveled_ef[0], Some(at(5, 16, 0))); // Saturday 16:00 on 7-day resource calendar!
        assert_eq!(res.spreads.len(), 1);
        let total: f64 = res.spreads[0].iter().map(|b| b.units).sum();
        assert!((total - 100.0).abs() < 1e-9);
        let first_half: f64 = res.spreads[0].iter().take(10).map(|b| b.units).sum();
        assert!((first_half - 80.0).abs() < 1e-9);
    }
}
