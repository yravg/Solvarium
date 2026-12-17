//! Unified minute-level CPM + Spider rules over canonical `SlvProject` (`SLV-30`, `SLV-31`).
//!
//! Translates Spider `Productivity`, `Hammock`, `Switch`, `Trigger`, volume lags (`VolPct`/`VolUnit`),
//! `ALAP` direction, and splits into the single `solvarium-p6-cpm` minute-level solver.

use std::collections::{BTreeMap, HashMap};

use serde::{Deserialize, Serialize};
use solvarium_core::{
    ActivityKind, ActivityStatus, ScheduleDirection, SlvConstraintType, SlvLagKind, SlvLinkType,
    SlvProject,
};

use crate::calendar::MIN_MS;
use crate::cpm::solve_p6_input;
use crate::level::level_p6_input;
use crate::model::{
    Assignment, CalendarInput, Constraint, ConstraintType, CriticalType, FloatType, LagCalMode,
    LevelInput, LevelOptions, LevelResult, LinkType, OuterDepend, P6Link, P6NetInput, P6Options,
    P6Result, P6Task, ProgressMode, ResourceDef, TaskStatus, TaskType,
};

fn map_constraint(c: SlvConstraintType) -> ConstraintType {
    match c {
        SlvConstraintType::StartOnOrAfter => ConstraintType::StartOnOrAfter,
        SlvConstraintType::StartOnOrBefore => ConstraintType::StartOnOrBefore,
        SlvConstraintType::StartOn => ConstraintType::StartOn,
        SlvConstraintType::FinishOnOrAfter => ConstraintType::FinishOnOrAfter,
        SlvConstraintType::FinishOnOrBefore => ConstraintType::FinishOnOrBefore,
        SlvConstraintType::FinishOn => ConstraintType::FinishOn,
        SlvConstraintType::AsLateAsPossible => ConstraintType::AsLateAsPossible,
        SlvConstraintType::MandatoryStart => ConstraintType::MandatoryStart,
        SlvConstraintType::MandatoryFinish => ConstraintType::MandatoryFinish,
    }
}

fn map_link_type(lt: SlvLinkType) -> LinkType {
    match lt {
        SlvLinkType::Fs => LinkType::FS,
        SlvLinkType::Ss => LinkType::SS,
        SlvLinkType::Ff => LinkType::FF,
        SlvLinkType::Sf => LinkType::SF,
    }
}

fn map_task_type(k: ActivityKind) -> TaskType {
    match k {
        ActivityKind::Milestone | ActivityKind::StartMilestone => TaskType::Start,
        ActivityKind::FinishMilestone => TaskType::Finish,
        ActivityKind::Loe | ActivityKind::Hammock => TaskType::Loe,
        ActivityKind::WbsSummary => TaskType::Wbs,
        ActivityKind::ResourceDependent => TaskType::Rsrc,
        ActivityKind::Duration
        | ActivityKind::Productivity
        | ActivityKind::Switch
        | ActivityKind::Trigger => TaskType::Task,
    }
}

fn map_status(s: ActivityStatus) -> TaskStatus {
    match s {
        ActivityStatus::NotStart => TaskStatus::NotStart,
        ActivityStatus::Active => TaskStatus::Active,
        ActivityStatus::Complete => TaskStatus::Complete,
    }
}

fn evaluate_switch_active(condition: Option<&str>) -> bool {
    let Some(c) = condition else {
        return true;
    };
    let trimmed = c.trim().to_ascii_lowercase();
    !matches!(
        trimmed.as_str(),
        "false" | "0" | "off" | "inactive" | "disabled"
    )
}

/// Convert a canonical `SlvProject` (including Spider rules) into `P6NetInput`.
pub fn slv_to_p6_input(project: &SlvProject) -> P6NetInput {
    let mut cal_idx: HashMap<&str, usize> = HashMap::new();
    let mut cals: Vec<CalendarInput> = Vec::new();
    for c in &project.calendars {
        let idx = cals.len();
        cal_idx.insert(c.id.as_str(), idx);
        let week = std::array::from_fn(|d| {
            c.week_shifts[d]
                .iter()
                .map(|s| (s.start_min, s.end_min))
                .collect::<Vec<_>>()
        });
        let exceptions: BTreeMap<i64, Vec<(u16, u16)>> = c
            .exceptions
            .iter()
            .map(|(&day, shifts)| {
                (
                    day,
                    shifts.iter().map(|s| (s.start_min, s.end_min)).collect(),
                )
            })
            .collect();
        cals.push(CalendarInput::Pattern { week, exceptions });
    }
    if cals.is_empty() {
        let work = vec![(8 * 60, 16 * 60)];
        cals.push(CalendarInput::Pattern {
            week: [
                Vec::new(),
                work.clone(),
                work.clone(),
                work.clone(),
                work.clone(),
                work,
                Vec::new(),
            ],
            exceptions: BTreeMap::new(),
        });
    }

    let mut act_idx: HashMap<&str, usize> = HashMap::with_capacity(project.activities.len());
    for (i, a) in project.activities.iter().enumerate() {
        act_idx.insert(a.id.as_str(), i);
    }

    let mut effective_dur_min: Vec<i64> = Vec::with_capacity(project.activities.len());
    let mut switch_inactive: Vec<bool> = vec![false; project.activities.len()];
    let mut tasks: Vec<P6Task> = Vec::with_capacity(project.activities.len());

    for (i, a) in project.activities.iter().enumerate() {
        let cal = cal_idx.get(a.calendar_id.as_str()).copied().unwrap_or(0);
        let rsrc_cal = a
            .resource_calendar_id
            .as_deref()
            .and_then(|id| cal_idx.get(id).copied());

        let mut dur_min = if a.rem_dur_min > 0 || a.status != ActivityStatus::NotStart {
            a.rem_dur_min
        } else {
            a.orig_dur_min
        };

        // Spider Productivity activity: derive remaining duration from (VolPlan - VolFact) / Prod.
        if a.kind == ActivityKind::Productivity
            && let Some(vol) = &a.volume
            && let Some(prod) = vol.prod_per_hr
            && prod > 0.0
        {
            let rem_vol = (vol.plan - vol.fact).max(0.0);
            dur_min = ((rem_vol / prod) * 60.0).round() as i64;
        }

        // Spider Switch / Trigger activity: 0-duration control gate; inactive switches suppress outgoing links.
        if matches!(a.kind, ActivityKind::Switch | ActivityKind::Trigger) {
            dur_min = 0;
            if !evaluate_switch_active(a.switch_condition.as_deref()) {
                switch_inactive[i] = true;
            }
        }

        // Spider splits: add explicit split gap duration if activity is not completed.
        if a.splittable && a.splits.len() >= 2 && a.status != ActivityStatus::Complete {
            let work_sum: i64 = a
                .splits
                .iter()
                .map(|s| (s.end_min - s.start_min).max(0))
                .sum();
            if work_sum > 0 {
                dur_min = work_sum;
            }
        }

        effective_dur_min.push(dur_min.max(0));

        let mut cstr = Vec::new();
        if let Some(c) = &a.primary_constraint {
            cstr.push(Constraint {
                kind: map_constraint(c.constraint_type),
                t: c.timestamp_min.map(|m| m * MIN_MS),
            });
        }
        if let Some(c) = &a.secondary_constraint {
            cstr.push(Constraint {
                kind: map_constraint(c.constraint_type),
                t: c.timestamp_min.map(|m| m * MIN_MS),
            });
        }
        if (a.direction == ScheduleDirection::Alap
            || project.header.sched_options.direction == ScheduleDirection::Alap)
            && !cstr
                .iter()
                .any(|c| c.kind == ConstraintType::AsLateAsPossible)
        {
            cstr.push(Constraint {
                kind: ConstraintType::AsLateAsPossible,
                t: None,
            });
        }

        let members: Vec<usize> = a
            .hammock_members
            .iter()
            .filter_map(|mid| act_idx.get(mid.as_str()).copied())
            .collect();

        tasks.push(P6Task {
            code: a.code.clone(),
            task_type: map_task_type(a.kind),
            status: map_status(a.status),
            cal,
            rsrc_cal,
            priority: a.priority.clamp(1, 5) as u8,
            dur: dur_min.max(0),
            act_start: a.act_start_min.map(|m| m * MIN_MS),
            act_end: a.act_finish_min.map(|m| m * MIN_MS),
            exp_end: a.exp_finish_min.map(|m| m * MIN_MS),
            suspend: a.suspend_min.map(|m| m * MIN_MS),
            resume: a.resume_min.map(|m| m * MIN_MS),
            cstr,
            ext_es: None,
            ext_lf: None,
            ext_succ: Vec::new(),
            members,
        });
    }

    let mut links = Vec::with_capacity(project.relationships.len());
    for r in &project.relationships {
        if !r.use_in_sched {
            continue;
        }
        let (Some(&from), Some(&to)) = (
            act_idx.get(r.pred_id.as_str()),
            act_idx.get(r.succ_id.as_str()),
        ) else {
            continue;
        };
        if switch_inactive[from] {
            continue;
        }
        // Resolve Spider volume lags (VolPct or VolUnit) into exact minutes on predecessor's duration.
        let lag = match r.lag_kind {
            SlvLagKind::TimeMin => r.lag_min,
            SlvLagKind::VolPct => {
                let pred_dur = effective_dur_min[from] as f64;
                ((pred_dur * r.lag_value) / 100.0).round() as i64
            }
            SlvLagKind::VolUnit => {
                let pred = &project.activities[from];
                if let Some(vol) = &pred.volume
                    && vol.plan > 0.0
                {
                    let frac = (r.lag_value / vol.plan).clamp(0.0, 1.0);
                    (effective_dur_min[from] as f64 * frac).round() as i64
                } else {
                    r.lag_min
                }
            }
        };
        links.push(P6Link {
            from,
            to,
            link_type: map_link_type(r.link_type),
            lag,
        });
    }

    let so = &project.header.sched_options;
    let progress_mode = match so.progress_mode.as_str() {
        "Progress override" => ProgressMode::ProgressOverride,
        "Actual dates" => ProgressMode::ActualDates,
        _ => ProgressMode::RetainedLogic,
    };
    let lag_cal = match so.lag_cal_mode.as_str() {
        "rcal_Successor" => LagCalMode::Successor,
        "rcal_24hr" => LagCalMode::Cal24,
        "rcal_Project" => LagCalMode::Project,
        _ => LagCalMode::Predecessor,
    };
    let float_type = match so.float_type.as_str() {
        "FT_SF" => FloatType::StartFloat,
        "FT_Smallest" => FloatType::Smallest,
        _ => FloatType::FinishFloat,
    };
    let critical_type = match so.critical_type.as_str() {
        "CT_DrivPath" => CriticalType::LongestPath,
        _ => CriticalType::TotalFloat,
    };
    let outer = match so.outer_depend.as_str() {
        "SD_Start" => OuterDepend::Start,
        "SD_Finish" => OuterDepend::Finish,
        "SD_Both" => OuterDepend::Both,
        _ => OuterDepend::None,
    };

    P6NetInput {
        unit: MIN_MS,
        data_date: project.header.data_date_min * MIN_MS,
        cals,
        tasks,
        links,
        options: P6Options {
            progress_mode,
            lag_cal,
            proj_cal: Some(0),
            cal24: None,
            float_type,
            use_project_end: so.use_must_finish_by,
            project_end: project.header.must_finish_by_min.map(|m| m * MIN_MS),
            plan_start: Some(project.header.plan_start_min * MIN_MS),
            open_critical: so.open_ends_critical,
            outer,
            critical_type,
            critical_units: so.critical_threshold_min,
            use_expect_end: so.use_expected_finish,
            multi_float_paths: false,
            float_path_order: crate::model::FloatPathOrder::TotalFloat,
            float_path_count: None,
            float_path_target: None,
        },
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SlvCpmResult {
    pub p6: P6Result,
    pub makespan_min: i64,
    pub critical_count: usize,
}

/// Solve universal minute-level CPM (P6 + Spider rules) directly on a `SlvProject`.
pub fn solve_slv_cpm(project: &SlvProject) -> SlvCpmResult {
    let input = slv_to_p6_input(project);
    let p6 = solve_p6_input(input);
    let mut min_es = i64::MAX;
    let mut max_ef = i64::MIN;
    for (&es, &ef) in p6.es.iter().zip(p6.ef.iter()) {
        if let (Some(s), Some(f)) = (es, ef) {
            min_es = min_es.min(s);
            max_ef = max_ef.max(f);
        }
    }
    let makespan_min = if min_es <= max_ef {
        (max_ef - min_es) / MIN_MS
    } else {
        0
    };
    let critical_count = p6.critical.iter().filter(|&&c| c).count();
    SlvCpmResult {
        p6,
        makespan_min,
        critical_count,
    }
}

/// Unified resource leveling over canonical `SlvProject` (`SLV-31`).
pub fn level_slv_project(project: &SlvProject, opts: LevelOptions) -> LevelResult {
    let net = slv_to_p6_input(project);
    let mut act_idx: HashMap<&str, usize> = HashMap::with_capacity(project.activities.len());
    for (i, a) in project.activities.iter().enumerate() {
        act_idx.insert(a.id.as_str(), i);
    }
    let mut res_idx: HashMap<&str, usize> = HashMap::with_capacity(project.resources.len());
    let mut resources = Vec::with_capacity(project.resources.len());
    for (i, r) in project.resources.iter().enumerate() {
        res_idx.insert(r.id.as_str(), i);
        resources.push(ResourceDef {
            id: r.id.clone(),
            name: r.name.clone(),
            max_units_per_hour: r.max_units.max(1.0),
            cal: 0,
        });
    }
    let mut assignments = Vec::with_capacity(project.assignments.len());
    for a in &project.assignments {
        let (Some(&ti), Some(&ri)) = (
            act_idx.get(a.activity_id.as_str()),
            res_idx.get(a.resource_id.as_str()),
        ) else {
            continue;
        };
        let dur_h = (project.activities[ti].orig_dur_min as f64 / 60.0).max(1.0);
        assignments.push(Assignment {
            task: ti,
            resource: ri,
            units_per_hour: (a.target_units / dur_h).max(0.0),
            budgeted_units: a.target_units,
            remaining_units: a.remaining_units,
            lag: a.lag_min,
            curve: None,
        });
    }
    level_p6_input(LevelInput {
        net,
        resources,
        assignments,
        curves: Vec::new(),
        level_options: opts,
    })
}
