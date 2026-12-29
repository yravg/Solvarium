//! Shared schedule input model for `solvarium-analysis`.
//!
//! Accepts the day-grid JSON shape produced by Solvarium JS projects (with calendars
//! specified by `week`, `day0`, `horizon`, `exceptions`/`nonWorkDays`, `workExceptions`/`workDays`,
//! activities with durations, calendars, predecessors, constraints, progress, baselines, costs,
//! and resources with capacities and rates).

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use solvarium_core::Calendar;

/// Precedence relationship type.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Default)]
pub enum LinkKind {
    #[default]
    #[serde(alias = "fs")]
    FS,
    #[serde(alias = "ss")]
    SS,
    #[serde(alias = "ff")]
    FF,
    #[serde(alias = "sf")]
    SF,
}

impl LinkKind {
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::FS => "FS",
            Self::SS => "SS",
            Self::FF => "FF",
            Self::SF => "SF",
        }
    }

    #[must_use]
    pub const fn to_u8(self) -> u8 {
        match self {
            Self::FS => 0,
            Self::SS => 1,
            Self::FF => 2,
            Self::SF => 3,
        }
    }
}

/// Activity execution status.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Default)]
pub enum ActivityStatus {
    #[default]
    #[serde(alias = "Not Started", alias = "TK_NotStart")]
    NotStart,
    #[serde(alias = "In Progress", alias = "TK_Active")]
    Active,
    #[serde(alias = "Completed", alias = "TK_Complete")]
    Complete,
}

/// Out-of-sequence scheduling rule.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Default)]
pub enum OutOfSequenceMode {
    #[default]
    #[serde(
        rename = "retained",
        alias = "Retained",
        alias = "Retained logic",
        alias = "RetainedLogic"
    )]
    Retained,
    #[serde(
        rename = "progressOverride",
        alias = "ProgressOverride",
        alias = "Progress override",
        alias = "progress_override"
    )]
    ProgressOverride,
}

impl ActivityStatus {
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::NotStart => "NotStart",
            Self::Active => "Active",
            Self::Complete => "Complete",
        }
    }

    #[must_use]
    pub const fn to_u8(self) -> u8 {
        match self {
            Self::NotStart => 0,
            Self::Active => 1,
            Self::Complete => 2,
        }
    }
}

/// Date constraint attached to an activity.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AnalysisConstraint {
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub day: Option<i32>,
}

impl AnalysisConstraint {
    #[must_use]
    pub fn is_hard(&self) -> bool {
        matches!(
            self.kind.as_str(),
            "SO" | "FO" | "SNLT" | "FNLT" | "MSO" | "MFO"
        )
    }

    #[must_use]
    pub fn code(&self) -> i8 {
        match self.kind.as_str() {
            "SNET" => 1,
            "SO" => 2,
            "FNET" => 3,
            "FO" => 4,
            "MSO" => 5,
            "MFO" => 6,
            "SNLT" => 7,
            "FNLT" => 8,
            _ => 0,
        }
    }
}

/// Precedence link on an activity.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AnalysisLink {
    pub id: String,
    #[serde(rename = "type", default)]
    pub kind: LinkKind,
    #[serde(default)]
    pub lag: i32,
}

/// Calendar specification (rebuildable into `solvarium_core::Calendar`).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisCalendar {
    pub id: String,
    #[serde(default)]
    pub name: String,
    pub week: [u8; 7],
    pub day0: usize,
    pub horizon: i32,
    #[serde(default = "default_hpd")]
    pub hours_per_day: f64,
    #[serde(default, alias = "nonWorkDays")]
    pub exceptions: Vec<i32>,
    #[serde(default, alias = "workDays")]
    pub work_exceptions: Vec<i32>,
}

const fn default_hpd() -> f64 {
    8.0
}

impl AnalysisCalendar {
    /// Build a `solvarium_core::Calendar` with precomputed working-day tables.
    #[must_use]
    pub fn build(&self) -> Calendar {
        self.build_with_horizon(self.horizon)
    }

    /// Build a `solvarium_core::Calendar` at an expanded horizon (e.g. for Monte Carlo).
    #[must_use]
    pub fn build_with_horizon(&self, horizon: i32) -> Calendar {
        let mut week = [false; 7];
        for (dst, &src) in week.iter_mut().zip(self.week.iter()) {
            *dst = src != 0;
        }
        Calendar::with_exceptions(
            &self.id,
            &self.name,
            week,
            self.day0 % 7,
            horizon.max(0),
            &self.exceptions,
            &self.work_exceptions,
        )
    }
}

/// Resource definition.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisResource {
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub cap: f64,
    #[serde(default)]
    pub rate: f64,
}

/// Activity record for schedule analysis modules.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisActivity {
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub wbs: String,
    #[serde(default)]
    pub dur: i32,
    #[serde(default)]
    pub remain: Option<i32>,
    #[serde(default)]
    pub cal: Option<String>,
    #[serde(default)]
    pub kind: Option<String>,
    #[serde(default)]
    pub status: ActivityStatus,
    #[serde(default)]
    pub preds: Vec<AnalysisLink>,
    #[serde(default)]
    pub req: BTreeMap<String, f64>,
    #[serde(default)]
    pub cstr: Option<AnalysisConstraint>,
    #[serde(default)]
    pub cstr2: Option<AnalysisConstraint>,
    #[serde(default)]
    pub act_start: Option<i32>,
    #[serde(default)]
    pub act_finish: Option<i32>,
    #[serde(default)]
    pub bl_start: Option<i32>,
    #[serde(default)]
    pub bl_finish: Option<i32>,
    #[serde(default)]
    pub cost: f64,
    #[serde(default)]
    pub act_cost: f64,
    /// Physical % complete in `[0, 100]`.
    #[serde(default)]
    pub pct_complete: f64,
    /// Optional scheduled start/finish overrides (used by `verify`).
    #[serde(default)]
    pub start: Option<i32>,
    #[serde(default)]
    pub finish: Option<i32>,
}

impl AnalysisActivity {
    #[must_use]
    pub fn is_loe(&self) -> bool {
        matches!(self.kind.as_deref(), Some("LOE" | "WBS"))
    }

    #[must_use]
    pub fn is_complete(&self) -> bool {
        self.status == ActivityStatus::Complete
    }

    #[must_use]
    pub fn remaining_dur(&self) -> i32 {
        match self.status {
            ActivityStatus::Complete => 0,
            ActivityStatus::Active => self.remain.unwrap_or(self.dur).max(0),
            ActivityStatus::NotStart => self.dur.max(0),
        }
    }

    #[must_use]
    pub fn has_hard_constraint(&self) -> bool {
        self.cstr.as_ref().is_some_and(AnalysisConstraint::is_hard)
            || self.cstr2.as_ref().is_some_and(AnalysisConstraint::is_hard)
    }

    #[must_use]
    pub fn has_resources(&self) -> bool {
        self.req.values().any(|&v| v > 0.0)
    }

    /// Activity BAC matching `analysis/gantt/progress.js` `activityBac`.
    #[must_use]
    pub fn bac(&self, rates: &BTreeMap<String, f64>) -> f64 {
        if self.cost > 0.0 {
            return self.cost;
        }
        let dur = f64::from(self.dur.max(0));
        self.req
            .iter()
            .map(|(rid, &u)| u.max(0.0) * rates.get(rid).copied().unwrap_or(0.0) * dur)
            .sum()
    }
}

/// Complete day-grid schedule project.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisProject {
    #[serde(default = "default_horizon")]
    pub horizon: i32,
    #[serde(default = "default_cal_id")]
    pub default_cal: String,
    #[serde(default)]
    pub data_date: i32,
    #[serde(default)]
    pub start_date: Option<String>,
    #[serde(default)]
    pub deadline_wd: Option<i32>,
    #[serde(default)]
    pub day_cost: f64,
    #[serde(default)]
    pub penalty_per_day: f64,
    #[serde(default)]
    pub out_of_sequence: OutOfSequenceMode,
    #[serde(default)]
    pub calendars: Vec<AnalysisCalendar>,
    #[serde(default)]
    pub resources: Vec<AnalysisResource>,
    #[serde(default)]
    pub activities: Vec<AnalysisActivity>,
}

const fn default_horizon() -> i32 {
    365
}

fn default_cal_id() -> String {
    "wd5".to_owned()
}

impl AnalysisProject {
    /// Build a map of resource id -> rate.
    #[must_use]
    pub fn rates_map(&self) -> BTreeMap<String, f64> {
        self.resources
            .iter()
            .map(|r| (r.id.clone(), r.rate))
            .collect()
    }
}

/// Parse an ISO date `YYYY-MM-DD` to days since 1970-01-01 (Howard Hinnant civil-from-days).
#[must_use]
pub fn parse_iso_days(iso: &str) -> Option<i64> {
    let bytes = iso.as_bytes();
    if bytes.len() < 10 || bytes[4] != b'-' || bytes[7] != b'-' {
        return None;
    }
    let y: i64 = iso.get(0..4)?.parse().ok()?;
    let m: i64 = iso.get(5..7)?.parse().ok()?;
    let d: i64 = iso.get(8..10)?.parse().ok()?;
    let y_adj = y - i64::from(m <= 2);
    let era = if y_adj >= 0 { y_adj } else { y_adj - 399 } / 400;
    let yoe = y_adj - era * 400;
    let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    Some(era * 146_097 + doe - 719_468)
}

/// Format days since 1970-01-01 as `YYYY-MM-DD`.
#[must_use]
pub fn format_iso_days(days: i64) -> String {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = mp + if mp < 10 { 3 } else { -9 };
    let y_out = y + i64::from(m <= 2);
    format!("{y_out:04}-{m:02}-{d:02}")
}

/// Add `delta` calendar days to an ISO date string.
#[must_use]
pub fn add_days_iso(base_iso: &str, delta: i32) -> String {
    match parse_iso_days(base_iso) {
        Some(d) => format_iso_days(d + i64::from(delta)),
        None => format!("{delta}"),
    }
}

/// Signed calendar days between ISO date `a` and ISO date `b` (`b - a`).
#[must_use]
pub fn days_between_iso(a: &str, b: &str) -> Option<i32> {
    let da = parse_iso_days(a)?;
    let db = parse_iso_days(b)?;
    i32::try_from(db - da).ok()
}

/// Day-of-week (`0 = Sun .. 6 = Sat`) for days since 1970-01-01 (1970-01-01 was Thursday = 4).
#[must_use]
pub const fn weekday_from_epoch_days(days: i64) -> u8 {
    ((days + 4).rem_euclid(7)) as u8
}
