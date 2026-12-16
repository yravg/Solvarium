//! Data model for the minute-level P6 CPM solver.

use serde::{Deserialize, Serialize};

use crate::calendar::{Shift, WorkCalendar};
use std::collections::BTreeMap;

/// P6 activity type.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TaskType {
    #[default]
    Task,
    Rsrc,
    Start,
    Finish,
    Loe,
    Wbs,
}

/// P6 activity status.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
pub enum TaskStatus {
    #[default]
    NotStart,
    Active,
    Complete,
}

/// Relationship type.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
pub enum LinkType {
    #[default]
    FS,
    SS,
    FF,
    SF,
}

/// Lag calendar selection rule (`SCHEDOPTIONS.sched_calendar_on_relationship_lag`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
pub enum LagCalMode {
    #[default]
    #[serde(rename = "rcal_Predecessor")]
    Predecessor,
    #[serde(rename = "rcal_Successor")]
    Successor,
    #[serde(rename = "rcal_24hr")]
    Cal24,
    #[serde(rename = "rcal_Project")]
    Project,
}

/// Total float definition (`SCHEDOPTIONS.sched_float_type`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
pub enum FloatType {
    #[default]
    #[serde(rename = "FT_FF")]
    FinishFloat,
    #[serde(rename = "FT_SF")]
    StartFloat,
    #[serde(rename = "FT_Smallest")]
    Smallest,
}

/// Out-of-sequence progress handling mode.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
pub enum ProgressMode {
    #[default]
    #[serde(rename = "Retained logic")]
    RetainedLogic,
    #[serde(rename = "Progress override")]
    ProgressOverride,
    #[serde(rename = "Actual dates")]
    ActualDates,
}

/// Criticality rule (`PROJECT.critical_path_type`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
pub enum CriticalType {
    #[default]
    #[serde(rename = "CT_TotFloat")]
    TotalFloat,
    #[serde(rename = "CT_DrivPath")]
    LongestPath,
}

/// External link handling (`SCHEDOPTIONS.sched_outer_depend_type`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
pub enum OuterDepend {
    #[default]
    #[serde(rename = "SD_None")]
    None,
    #[serde(rename = "SD_Start")]
    Start,
    #[serde(rename = "SD_Finish")]
    Finish,
    #[serde(rename = "SD_Both")]
    Both,
}

/// Multiple float paths ordering metric.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
pub enum FloatPathOrder {
    #[default]
    TotalFloat,
    FreeFloat,
}

/// P6 constraint type (all 9 constraint types).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ConstraintType {
    #[serde(rename = "CS_MSOA")]
    StartOnOrAfter,
    #[serde(rename = "CS_MSOB")]
    StartOnOrBefore,
    #[serde(rename = "CS_MSO")]
    StartOn,
    #[serde(rename = "CS_MEOA")]
    FinishOnOrAfter,
    #[serde(rename = "CS_MEOB")]
    FinishOnOrBefore,
    #[serde(rename = "CS_MEO")]
    FinishOn,
    #[serde(rename = "CS_MANDSTART")]
    MandatoryStart,
    #[serde(rename = "CS_MANDFIN")]
    MandatoryFinish,
    #[serde(rename = "CS_ALAP")]
    AsLateAsPossible,
}

/// One primary or secondary constraint on an activity.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Constraint {
    #[serde(rename = "type")]
    pub kind: ConstraintType,
    pub t: Option<i64>,
}

/// External successor in another project (for free float).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExtSucc {
    #[serde(rename = "type")]
    pub link_type: LinkType,
    pub lag: i64,
    #[serde(rename = "ES")]
    pub es: i64,
    #[serde(rename = "EF")]
    pub ef: i64,
}

/// One activity in the P6 network.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct P6Task {
    pub code: String,
    #[serde(rename = "type", default)]
    pub task_type: TaskType,
    #[serde(default)]
    pub status: TaskStatus,
    pub cal: usize,
    #[serde(rename = "rsrcCal", default)]
    pub rsrc_cal: Option<usize>,
    #[serde(default = "default_priority")]
    pub priority: u8,
    pub dur: i64,
    #[serde(rename = "actStart", default)]
    pub act_start: Option<i64>,
    #[serde(rename = "actEnd", default)]
    pub act_end: Option<i64>,
    #[serde(rename = "expEnd", default)]
    pub exp_end: Option<i64>,
    #[serde(default)]
    pub suspend: Option<i64>,
    #[serde(default)]
    pub resume: Option<i64>,
    #[serde(default)]
    pub cstr: Vec<Constraint>,
    #[serde(rename = "extES", default)]
    pub ext_es: Option<i64>,
    #[serde(rename = "extLF", default)]
    pub ext_lf: Option<i64>,
    #[serde(rename = "extSucc", default)]
    pub ext_succ: Vec<ExtSucc>,
    #[serde(default)]
    pub members: Vec<usize>,
}

/// One relationship in the P6 network.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct P6Link {
    pub from: usize,
    pub to: usize,
    #[serde(rename = "type", default)]
    pub link_type: LinkType,
    #[serde(default)]
    pub lag: i64,
}

/// Scheduling options for `solve_p6_cpm`.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct P6Options {
    #[serde(default)]
    pub progress_mode: ProgressMode,
    #[serde(rename = "lagCal", default)]
    pub lag_cal: LagCalMode,
    #[serde(rename = "projCal", default)]
    pub proj_cal: Option<usize>,
    #[serde(default)]
    pub cal24: Option<usize>,
    #[serde(rename = "floatType", default)]
    pub float_type: FloatType,
    #[serde(rename = "useProjectEnd", default)]
    pub use_project_end: bool,
    #[serde(rename = "projectEnd", default)]
    pub project_end: Option<i64>,
    #[serde(rename = "planStart", default)]
    pub plan_start: Option<i64>,
    #[serde(rename = "openCritical", default)]
    pub open_critical: bool,
    #[serde(default)]
    pub outer: OuterDepend,
    #[serde(rename = "criticalType", default)]
    pub critical_type: CriticalType,
    #[serde(rename = "criticalUnits", default)]
    pub critical_units: i64,
    #[serde(rename = "useExpectEnd", default)]
    pub use_expect_end: bool,
    #[serde(rename = "multiPath", default)]
    pub multi_float_paths: bool,
    #[serde(rename = "floatPathOrder", default)]
    pub float_path_order: FloatPathOrder,
    #[serde(rename = "floatPathCount", default)]
    pub float_path_count: Option<usize>,
    #[serde(rename = "floatPathTarget", default)]
    pub float_path_target: Option<usize>,
}

/// Serializable calendar descriptor for JSON / WASM interop.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum CalendarInput {
    Pattern {
        week: [Vec<(u16, u16)>; 7],
        #[serde(default)]
        exceptions: BTreeMap<i64, Vec<(u16, u16)>>,
    },
    Segments {
        starts: Vec<i64>,
        ends: Vec<i64>,
    },
}

impl CalendarInput {
    pub fn into_calendar(self, unit_ms: i64) -> WorkCalendar {
        match self {
            CalendarInput::Pattern { week, exceptions } => {
                let w = std::array::from_fn(|i| {
                    week[i]
                        .iter()
                        .map(|&(s, e)| Shift::new(s, e))
                        .collect::<Vec<_>>()
                });
                let exc = exceptions
                    .into_iter()
                    .map(|(d, v)| (d, v.into_iter().map(|(s, e)| Shift::new(s, e)).collect()))
                    .collect();
                WorkCalendar::from_pattern(w, exc, unit_ms)
            }
            CalendarInput::Segments { starts, ends } => {
                WorkCalendar::from_segments(starts, ends, unit_ms)
            }
        }
    }
}

/// Full JSON input for `solve_p6_cpm`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct P6NetInput {
    pub unit: i64,
    #[serde(rename = "dataDate")]
    pub data_date: i64,
    pub cals: Vec<CalendarInput>,
    pub tasks: Vec<P6Task>,
    pub links: Vec<P6Link>,
    #[serde(default)]
    pub options: P6Options,
}

/// One extracted float path from `multiple_float_paths`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FloatPath {
    /// 1-based path index (1 = most critical / driving path to target).
    pub path_no: usize,
    /// Minimum float (TF or FF in working units) along this path.
    pub float_units: i64,
    /// Task indices along this path ordered from start to target/merge point.
    pub tasks: Vec<usize>,
}

/// Result of `solve_p6_cpm`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct P6Result {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub loops: Vec<usize>,
    #[serde(rename = "ES")]
    pub es: Vec<Option<i64>>,
    #[serde(rename = "EF")]
    pub ef: Vec<Option<i64>>,
    #[serde(rename = "LS")]
    pub ls: Vec<Option<i64>>,
    #[serde(rename = "LF")]
    pub lf: Vec<Option<i64>>,
    #[serde(rename = "TF")]
    pub tf: Vec<Option<i64>>,
    #[serde(rename = "FF")]
    pub ff: Vec<Option<i64>>,
    #[serde(rename = "RS")]
    pub rs: Vec<Option<i64>>,
    pub critical: Vec<bool>,
    #[serde(rename = "longestPath")]
    pub longest_path: Vec<bool>,
    #[serde(rename = "startDriven")]
    pub start_driven: Vec<bool>,
    pub drv: Vec<Vec<usize>>,
    #[serde(rename = "linkDriving")]
    pub link_driving: Vec<bool>,
    #[serde(rename = "linkFF")]
    pub link_ff: Vec<Option<i64>>,
    #[serde(rename = "effectiveDur")]
    pub effective_dur: Vec<i64>,
    #[serde(rename = "floatPaths")]
    pub float_paths: Vec<FloatPath>,
    pub order: Vec<usize>,
    pub finish: Option<i64>,
    #[serde(rename = "lateFrom")]
    pub late_from: Option<i64>,
}

fn default_priority() -> u8 {
    3
}

/// Leveling sort field.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum LevelSortField {
    TotalFloat,
    EarlyStart,
    LateStart,
    Priority,
    ActivityId,
    FreeFloat,
    OriginalDuration,
}

/// Sort direction for leveling priorities.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
pub enum SortDir {
    #[default]
    Asc,
    Desc,
}

/// Resource definition for minute-level P6 leveling.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResourceDef {
    pub id: String,
    #[serde(default)]
    pub name: String,
    pub cal: usize,
    #[serde(rename = "maxUnitsPerHour", default = "default_max_units")]
    pub max_units_per_hour: f64,
}

fn default_max_units() -> f64 {
    1.0
}

/// 21-point `RSRCCURVDATA` resource curve (`pct_usage_0..=20`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResourceCurve {
    pub id: String,
    #[serde(default)]
    pub name: String,
    pub points: [f64; 21],
}

/// Resource assignment on an activity.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Assignment {
    pub task: usize,
    pub resource: usize,
    #[serde(rename = "unitsPerHour", default = "default_max_units")]
    pub units_per_hour: f64,
    #[serde(rename = "budgetedUnits", default)]
    pub budgeted_units: f64,
    #[serde(rename = "remainingUnits", default)]
    pub remaining_units: f64,
    #[serde(default)]
    pub curve: Option<usize>,
    #[serde(default)]
    pub lag: i64,
}

/// P6 Resource Leveling options (`LVL-1..6`).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct LevelOptions {
    #[serde(rename = "resourcesToLevel", default)]
    pub resources_to_level: Vec<usize>,
    #[serde(rename = "withinTotalFloat", default)]
    pub within_total_float: bool,
    #[serde(rename = "preserveEarlyLate", default)]
    pub preserve_early_late: bool,
    #[serde(rename = "sortCriteria", default)]
    pub sort_criteria: Vec<(LevelSortField, SortDir)>,
    #[serde(rename = "maxOverAllocPct", default)]
    pub max_over_alloc_pct: f64,
}

/// Full JSON input for `level_p6_resources`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LevelInput {
    pub net: P6NetInput,
    #[serde(default)]
    pub resources: Vec<ResourceDef>,
    #[serde(default)]
    pub curves: Vec<ResourceCurve>,
    #[serde(default)]
    pub assignments: Vec<Assignment>,
    #[serde(rename = "levelOptions", default)]
    pub level_options: LevelOptions,
}

/// One time-phased bucket from 21-point curve spreading.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CurveSpreadBucket {
    pub from: i64,
    pub to: i64,
    pub units: f64,
}

/// One entry in the structured Leveling Log.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LevelLogEntry {
    pub task: usize,
    pub code: String,
    #[serde(rename = "earlyStart")]
    pub early_start: i64,
    #[serde(rename = "leveledStart")]
    pub leveled_start: i64,
    #[serde(rename = "earlyFinish")]
    pub early_finish: i64,
    #[serde(rename = "leveledFinish")]
    pub leveled_finish: i64,
    #[serde(rename = "delayUnits")]
    pub delay_units: i64,
    pub reason: String,
    #[serde(rename = "blockingResources")]
    pub blocking_resources: Vec<usize>,
}

/// One unresolved resource overload interval.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct OverloadInterval {
    pub resource: usize,
    pub from: i64,
    pub to: i64,
    pub required: f64,
    pub limit: f64,
}

/// Output of `level_p6_resources`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LevelResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    pub cpm: P6Result,
    #[serde(rename = "leveledES")]
    pub leveled_es: Vec<Option<i64>>,
    #[serde(rename = "leveledEF")]
    pub leveled_ef: Vec<Option<i64>>,
    #[serde(rename = "leveledFinish")]
    pub leveled_finish: Option<i64>,
    pub log: Vec<LevelLogEntry>,
    pub overloads: Vec<OverloadInterval>,
    pub spreads: Vec<Vec<CurveSpreadBucket>>,
}
