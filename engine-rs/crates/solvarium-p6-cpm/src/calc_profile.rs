//! Calculation Profiles (*Solvarium*, *Primavera P6*, *MS Project*) and
//! "Dates as Recorded" vs "Recalculated (F9)" engine configuration.

use serde::{Deserialize, Serialize};

use crate::cpm::solve_p6_input;
use crate::model::{
    CriticalType, FloatType, LagCalMode, P6NetInput, P6Options, P6Result, ProgressMode,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CalcProfileId {
    #[default]
    Solvarium,
    #[serde(rename = "p6")]
    PrimaveraP6,
    #[serde(rename = "msp")]
    MsProject,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DateDisplayMode {
    Recorded,
    #[default]
    Recalculated,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalcProfileConfig {
    pub profile: CalcProfileId,
    #[serde(default)]
    pub date_mode: DateDisplayMode,
    pub progress_mode: ProgressMode,
    pub lag_cal: LagCalMode,
    pub critical_type: CriticalType,
    pub float_type: FloatType,
    pub milestone_follows_predecessor: bool,
    pub lag_on_elapsed_days: bool,
    pub label: String,
    pub summary: String,
}

pub fn parse_profile_id(raw: &str) -> CalcProfileId {
    match raw.trim().to_ascii_lowercase().as_str() {
        "p6" | "primavera" | "primaverap6" | "primavera_p6" => CalcProfileId::PrimaveraP6,
        "msp" | "msproject" | "ms_project" => CalcProfileId::MsProject,
        _ => CalcProfileId::Solvarium,
    }
}

pub fn profile_defaults(id: CalcProfileId) -> CalcProfileConfig {
    match id {
        CalcProfileId::Solvarium => CalcProfileConfig {
            profile: CalcProfileId::Solvarium,
            date_mode: DateDisplayMode::Recalculated,
            progress_mode: ProgressMode::RetainedLogic,
            lag_cal: LagCalMode::Predecessor,
            critical_type: CriticalType::TotalFloat,
            float_type: FloatType::FinishFloat,
            milestone_follows_predecessor: true,
            lag_on_elapsed_days: false,
            label: "Solvarium".to_string(),
            summary: "Retained logic · Predecessor lag cal · Total float <= 0".to_string(),
        },
        CalcProfileId::PrimaveraP6 => CalcProfileConfig {
            profile: CalcProfileId::PrimaveraP6,
            date_mode: DateDisplayMode::Recalculated,
            progress_mode: ProgressMode::RetainedLogic,
            lag_cal: LagCalMode::Predecessor,
            critical_type: CriticalType::LongestPath,
            float_type: FloatType::FinishFloat,
            milestone_follows_predecessor: true,
            lag_on_elapsed_days: false,
            label: "Primavera P6".to_string(),
            summary: "Retained logic · Predecessor lag cal · Longest path critical".to_string(),
        },
        CalcProfileId::MsProject => CalcProfileConfig {
            profile: CalcProfileId::MsProject,
            date_mode: DateDisplayMode::Recalculated,
            progress_mode: ProgressMode::ProgressOverride,
            lag_cal: LagCalMode::Successor,
            critical_type: CriticalType::TotalFloat,
            float_type: FloatType::FinishFloat,
            milestone_follows_predecessor: false,
            lag_on_elapsed_days: false,
            label: "MS Project".to_string(),
            summary: "Progress override · Successor lag cal · Total float <= 0".to_string(),
        },
    }
}

pub fn apply_profile_to_options(base: &P6Options, cfg: &CalcProfileConfig) -> P6Options {
    let mut opts = base.clone();
    opts.progress_mode = cfg.progress_mode;
    opts.lag_cal = if cfg.lag_on_elapsed_days {
        LagCalMode::Cal24
    } else {
        cfg.lag_cal
    };
    opts.critical_type = cfg.critical_type;
    opts.float_type = cfg.float_type;
    opts
}

pub fn solve_with_profile(input: &P6NetInput, cfg: &CalcProfileConfig) -> P6Result {
    let mut patched = input.clone();
    patched.options = apply_profile_to_options(&input.options, cfg);
    solve_p6_input(patched)
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::*;
    use crate::calendar::{DAY_MS, DEFAULT_UNIT_MS, MIN_MS};
    use crate::model::{CalendarInput, LinkType, P6Link, P6Task, TaskStatus, TaskType};
    use std::collections::BTreeMap;

    const H: i64 = 60;
    const MON_DAY: i64 = 20_458; // 2026-01-05 (Mon)

    fn at(day_offset: i64, hour: i64) -> i64 {
        (MON_DAY + day_offset) * DAY_MS + hour * 60 * MIN_MS
    }

    fn cal_5day() -> CalendarInput {
        let s = vec![(8 * 60, 16 * 60)];
        CalendarInput::Pattern {
            week: [
                vec![],
                s.clone(),
                s.clone(),
                s.clone(),
                s.clone(),
                s,
                vec![],
            ],
            exceptions: BTreeMap::new(),
        }
    }

    fn cal_7day() -> CalendarInput {
        let s = vec![(8 * 60, 16 * 60)];
        CalendarInput::Pattern {
            week: [
                s.clone(),
                s.clone(),
                s.clone(),
                s.clone(),
                s.clone(),
                s.clone(),
                s,
            ],
            exceptions: BTreeMap::new(),
        }
    }

    #[test]
    fn p6_vs_msp_profile_diverges_on_out_of_sequence_and_lag_calendar() {
        let net = P6NetInput {
            data_date: at(2, 8), // Wed 08:00
            unit: DEFAULT_UNIT_MS,
            options: P6Options::default(),
            cals: vec![cal_5day(), cal_7day()],
            tasks: vec![
                P6Task {
                    code: "A".into(),
                    task_type: TaskType::Task,
                    status: TaskStatus::Active,
                    cal: 0,
                    rsrc_cal: None,
                    priority: 3,
                    dur: 16 * H,
                    act_start: Some(at(0, 8)),
                    act_end: None,
                    exp_end: None,
                    suspend: None,
                    resume: None,
                    cstr: Vec::new(),
                    ext_es: None,
                    ext_lf: None,
                    ext_succ: Vec::new(),
                    members: Vec::new(),
                },
                P6Task {
                    code: "B".into(),
                    task_type: TaskType::Task,
                    status: TaskStatus::Active,
                    cal: 1,
                    rsrc_cal: None,
                    priority: 3,
                    dur: 8 * H,
                    act_start: Some(at(1, 8)),
                    act_end: None,
                    exp_end: None,
                    suspend: None,
                    resume: None,
                    cstr: Vec::new(),
                    ext_es: None,
                    ext_lf: None,
                    ext_succ: Vec::new(),
                    members: Vec::new(),
                },
                P6Task {
                    code: "C".into(),
                    task_type: TaskType::Task,
                    status: TaskStatus::NotStart,
                    cal: 1,
                    rsrc_cal: None,
                    priority: 3,
                    dur: 8 * H,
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
                },
            ],
            links: vec![
                P6Link {
                    from: 0,
                    to: 1,
                    link_type: LinkType::FS,
                    lag: 0,
                },
                P6Link {
                    from: 0,
                    to: 2,
                    link_type: LinkType::FS,
                    lag: 16 * H, // 2 days lag: 5-day cal skips weekend vs 7-day cal works Sat/Sun
                },
            ],
        };

        let p6_cfg = profile_defaults(CalcProfileId::PrimaveraP6);
        let msp_cfg = profile_defaults(CalcProfileId::MsProject);
        let solv_cfg = profile_defaults(CalcProfileId::Solvarium);

        let r_p6 = solve_with_profile(&net, &p6_cfg);
        let r_msp = solve_with_profile(&net, &msp_cfg);
        let r_solv = solve_with_profile(&net, &solv_cfg);

        // Under P6 (Retained Logic), active B waits for A to finish (Thu 16:00 -> Fri 08:00).
        // Under MS Project (Progress Override), active B runs immediately on data date (Wed 08:00).
        assert!(
            r_p6.rs[1] > r_msp.rs[1],
            "P6 retained logic should push B remaining start later than MSP override"
        );
        assert_eq!(r_p6.rs[1], Some(at(4, 8))); // Fri 08:00
        assert_eq!(r_msp.rs[1], Some(at(2, 8))); // Wed 08:00

        // Under P6 (Predecessor 5-day cal), 2d lag after Thu 16:00 uses Fri + Mon -> C starts Tue 08:00.
        // Under MS Project (Successor 7-day cal), 2d lag after Thu 16:00 uses Fri + Sat -> C starts Sun 08:00.
        assert!(
            r_p6.es[2] > r_msp.es[2],
            "Predecessor 5d lag cal should push C later than Successor 7d lag cal"
        );
        assert_eq!(r_solv.rs[1], r_p6.rs[1]);
    }
}
