//! Canonical Spider-superset + P6/OpenXER + MSPDI intermediate representation (`SlvProject`)
//! and universal format/encoding auto-detection (`SLV-01`, `SLV-12`).

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Supported project interchange formats.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SlvFormat {
    #[default]
    Slv,
    Sprj,
    Xer,
    P6Xml,
    Mspdi,
    Mpp,
    Ifc,
    Ifcx,
    Json,
    Xlsx,
    Unknown,
}

/// Auto-detection result for raw project bytes (`SLV-12`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DetectedFormat {
    pub format: SlvFormat,
    pub encoding: String,
    pub confidence: String,
}

/// Detect project format and text encoding from raw bytes (`SLV-12`).
pub fn detect_format_and_encoding(bytes: &[u8]) -> DetectedFormat {
    if bytes.len() >= 4 && &bytes[0..4] == b"\x16\x9a\x53\x2e" {
        return DetectedFormat {
            format: SlvFormat::Sprj,
            encoding: "binary-sprj".into(),
            confidence: "exact".into(),
        };
    }
    if bytes.len() >= 8 && &bytes[0..8] == b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" {
        return DetectedFormat {
            format: SlvFormat::Mpp,
            encoding: "binary-ole2".into(),
            confidence: "exact".into(),
        };
    }
    if bytes.len() >= 4 && &bytes[0..4] == b"PK\x03\x04" {
        let has_slv = bytes.windows(13).any(|w| w == b"manifest.json")
            && (bytes.windows(10).any(|w| w == b"ir/project")
                || bytes.windows(15).any(|w| w == b"domains/project"));
        if has_slv {
            return DetectedFormat {
                format: SlvFormat::Slv,
                encoding: "utf-8-zip".into(),
                confidence: "exact".into(),
            };
        }
        let has_xlsx = bytes.windows(19).any(|w| w == b"[Content_Types].xml")
            || bytes.windows(12).any(|w| w == b"xl/workbook.");
        if has_xlsx {
            return DetectedFormat {
                format: SlvFormat::Xlsx,
                encoding: "utf-8-zip".into(),
                confidence: "exact".into(),
            };
        }
    }

    let encoding = sniff_encoding(bytes);
    let prefix = &bytes[..bytes.len().min(4096)];
    let head = match encoding.as_str() {
        "utf-8-bom" => {
            String::from_utf8_lossy(prefix.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(prefix))
                .into_owned()
        }
        "utf-8" => String::from_utf8_lossy(prefix).into_owned(),
        "windows-1251" => decode_win1251(prefix),
        "windows-1252" => decode_win1252(prefix),
        _ => String::from_utf8_lossy(prefix).into_owned(),
    };
    let trimmed = head.trim_start_matches('\u{feff}').trim_start();

    if trimmed.starts_with("ERMHDR") {
        return DetectedFormat {
            format: SlvFormat::Xer,
            encoding,
            confidence: "exact".into(),
        };
    }
    if trimmed.starts_with("ISO-10303-21") {
        return DetectedFormat {
            format: SlvFormat::Ifc,
            encoding,
            confidence: "exact".into(),
        };
    }
    if trimmed.starts_with('{') || trimmed.starts_with('[') {
        if trimmed.contains("\"ifcxVersion\"")
            || trimmed.contains("ifcx.dev/")
            || trimmed.contains("\"bsi::ifc::class\"")
        {
            return DetectedFormat {
                format: SlvFormat::Ifcx,
                encoding,
                confidence: "exact".into(),
            };
        }
        return DetectedFormat {
            format: SlvFormat::Json,
            encoding,
            confidence: "high".into(),
        };
    }
    if trimmed.starts_with('<') {
        if trimmed.contains("APIBusinessObjects") {
            return DetectedFormat {
                format: SlvFormat::P6Xml,
                encoding,
                confidence: "exact".into(),
            };
        }
        if trimmed.contains("<Project") {
            return DetectedFormat {
                format: SlvFormat::Mspdi,
                encoding,
                confidence: "exact".into(),
            };
        }
    }

    DetectedFormat {
        format: SlvFormat::Unknown,
        encoding,
        confidence: "low".into(),
    }
}

/// Sniff text encoding across UTF-8, Windows-1251 (Cyrillic), GB18030, and Windows-1252.
pub fn sniff_encoding(bytes: &[u8]) -> String {
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        return "utf-8-bom".into();
    }
    if std::str::from_utf8(bytes).is_ok() {
        return "utf-8".into();
    }
    let mut high_total = 0usize;
    let mut cyrillic_like = 0usize;
    for &b in bytes {
        if b >= 0x80 {
            high_total += 1;
            if b >= 0xC0 {
                cyrillic_like += 1;
            }
        }
    }
    let mut gb_pairs = 0usize;
    let mut gb_non_cyrillic = 0usize;
    let mut i = 0usize;
    while i + 1 < bytes.len() {
        let b = bytes[i];
        let b2 = bytes[i + 1];
        if (0xB0..=0xF7).contains(&b) && (0xA1..=0xFE).contains(&b2) {
            gb_pairs += 1;
            if b < 0xC0 || b2 < 0xC0 {
                gb_non_cyrillic += 1;
            }
            i += 2;
            continue;
        }
        i += 1;
    }
    if high_total > 0 && gb_non_cyrillic > 0 && gb_pairs * 2 >= high_total / 2 {
        return "gb18030".into();
    }
    if high_total >= 4 && cyrillic_like * 10 >= high_total * 7 {
        return "windows-1251".into();
    }
    if high_total > 0 && gb_pairs * 2 >= high_total / 2 && gb_pairs >= 2 {
        return "gb18030".into();
    }
    "windows-1252".into()
}

/// Decode text bytes into UTF-8 along with the detected encoding name (`SLV-12`).
pub fn decode_text_bytes(bytes: &[u8]) -> (String, String) {
    let enc = sniff_encoding(bytes);
    match enc.as_str() {
        "utf-8-bom" => {
            let s = String::from_utf8_lossy(&bytes[3..]).into_owned();
            (s, enc)
        }
        "utf-8" => (String::from_utf8_lossy(bytes).into_owned(), enc),
        "windows-1251" => (decode_win1251(bytes), enc),
        "windows-1252" => (decode_win1252(bytes), enc),
        _ => (String::from_utf8_lossy(bytes).into_owned(), enc),
    }
}

fn decode_win1252(bytes: &[u8]) -> String {
    const TABLE: [char; 32] = [
        '\u{20AC}', '\u{0081}', '\u{201A}', '\u{0192}', '\u{201E}', '\u{2026}', '\u{2020}',
        '\u{2021}', '\u{02C6}', '\u{2030}', '\u{0160}', '\u{2039}', '\u{0152}', '\u{008D}',
        '\u{017D}', '\u{008F}', '\u{0090}', '\u{2018}', '\u{2019}', '\u{201C}', '\u{201D}',
        '\u{2022}', '\u{2013}', '\u{2014}', '\u{02DC}', '\u{2122}', '\u{0161}', '\u{203A}',
        '\u{0153}', '\u{009D}', '\u{017E}', '\u{0178}',
    ];
    let mut out = String::with_capacity(bytes.len());
    for &b in bytes {
        if (0x80..=0x9F).contains(&b) {
            out.push(TABLE[(b - 0x80) as usize]);
        } else {
            out.push(char::from(b));
        }
    }
    out
}

fn decode_win1251(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len());
    for &b in bytes {
        let ch = match b {
            0x00..=0x7F => char::from(b),
            0xA8 => '\u{0401}',
            0xB8 => '\u{0451}',
            0xC0..=0xFF => char::from_u32(0x0410 + u32::from(b - 0xC0)).unwrap_or('\u{FFFD}'),
            _ => char::from(b),
        };
        out.push(ch);
    }
    out
}

/// Unified activity kind covering Spider Project, Primavera P6, and MS Project.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ActivityKind {
    #[default]
    Duration,
    Productivity,
    Milestone,
    StartMilestone,
    FinishMilestone,
    Hammock,
    Switch,
    Trigger,
    Loe,
    WbsSummary,
    ResourceDependent,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
pub enum ActivityStatus {
    #[default]
    NotStart,
    Active,
    Complete,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DurationType {
    #[default]
    FixedDurUnits,
    FixedDurUnitsPerTime,
    FixedUnits,
    FixedUnitsPerTime,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PercentType {
    #[default]
    Duration,
    Physical,
    Units,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum ScheduleDirection {
    #[default]
    Asap,
    Alap,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum SlvConstraintType {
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
    #[serde(rename = "CS_ALAP")]
    AsLateAsPossible,
    #[serde(rename = "CS_MANDSTART")]
    MandatoryStart,
    #[serde(rename = "CS_MANDFIN")]
    MandatoryFinish,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SlvConstraint {
    pub constraint_type: SlvConstraintType,
    pub timestamp_min: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvVolume {
    pub plan: f64,
    pub fact: f64,
    pub unit: String,
    pub prod_per_hr: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvUncertainty3Pt {
    pub opt_min: f64,
    pub ml_min: f64,
    pub pess_min: f64,
    pub distribution: String,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvCrashMode {
    pub mode_id: String,
    pub dur_min: i64,
    pub direct_cost: f64,
    #[serde(default)]
    pub resource_reqs: BTreeMap<String, f64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct SlvSplitSegment {
    pub start_min: i64,
    pub end_min: i64,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvStep {
    pub id: String,
    pub name: String,
    pub weight: f64,
    pub complete: bool,
    pub pct_complete: f64,
    pub order: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct SlvNotebook {
    pub topic_id: String,
    pub topic_name: String,
    pub text: String,
}

/// Canonical Spider-superset + P6 + MSPDI activity.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvActivity {
    pub id: String,
    pub code: String,
    pub name: String,
    #[serde(default)]
    pub kind: ActivityKind,
    #[serde(default)]
    pub status: ActivityStatus,
    #[serde(default)]
    pub duration_type: DurationType,
    #[serde(default)]
    pub pct_type: PercentType,
    #[serde(default)]
    pub direction: ScheduleDirection,
    #[serde(default)]
    pub wbs_id: Option<String>,
    #[serde(default)]
    pub extra_wbs_ids: BTreeMap<String, String>,
    #[serde(default)]
    pub calendar_id: String,
    #[serde(default)]
    pub resource_calendar_id: Option<String>,
    #[serde(default)]
    pub orig_dur_min: i64,
    #[serde(default)]
    pub rem_dur_min: i64,
    #[serde(default)]
    pub act_dur_min: i64,
    #[serde(default)]
    pub phys_pct: f64,
    #[serde(default)]
    pub act_start_min: Option<i64>,
    #[serde(default)]
    pub act_finish_min: Option<i64>,
    #[serde(default)]
    pub exp_finish_min: Option<i64>,
    #[serde(default)]
    pub suspend_min: Option<i64>,
    #[serde(default)]
    pub resume_min: Option<i64>,
    #[serde(default)]
    pub primary_constraint: Option<SlvConstraint>,
    #[serde(default)]
    pub secondary_constraint: Option<SlvConstraint>,
    #[serde(default)]
    pub priority: i32,
    #[serde(default)]
    pub splittable: bool,
    #[serde(default)]
    pub splits: Vec<SlvSplitSegment>,
    #[serde(default)]
    pub volume: Option<SlvVolume>,
    #[serde(default)]
    pub location_from: Option<f64>,
    #[serde(default)]
    pub location_to: Option<f64>,
    #[serde(default)]
    pub chainage_unit: Option<String>,
    #[serde(default)]
    pub bim_zone_refs: Vec<String>,
    #[serde(default)]
    pub uncertainty: Option<SlvUncertainty3Pt>,
    #[serde(default)]
    pub crash_modes: Vec<SlvCrashMode>,
    #[serde(default)]
    pub hammock_members: Vec<String>,
    #[serde(default)]
    pub switch_condition: Option<String>,
    #[serde(default)]
    pub trigger_rule: Option<String>,
    #[serde(default)]
    pub steps: Vec<SlvStep>,
    #[serde(default)]
    pub notebooks: Vec<SlvNotebook>,
    #[serde(default)]
    pub codes: BTreeMap<String, String>,
    #[serde(default)]
    pub udfs: BTreeMap<String, Value>,
    #[serde(default)]
    pub formulas: BTreeMap<String, String>,
    #[serde(default)]
    pub es_min: Option<i64>,
    #[serde(default)]
    pub ef_min: Option<i64>,
    #[serde(default)]
    pub ls_min: Option<i64>,
    #[serde(default)]
    pub lf_min: Option<i64>,
    #[serde(default)]
    pub tf_min: Option<i64>,
    #[serde(default)]
    pub ff_min: Option<i64>,
    #[serde(default)]
    pub driving: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum SlvLinkType {
    #[default]
    Fs,
    Ss,
    Ff,
    Sf,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SlvLagKind {
    #[default]
    TimeMin,
    VolPct,
    VolUnit,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SlvRelationship {
    pub id: String,
    pub pred_id: String,
    pub succ_id: String,
    #[serde(default)]
    pub link_type: SlvLinkType,
    #[serde(default)]
    pub lag_kind: SlvLagKind,
    #[serde(default)]
    pub lag_value: f64,
    #[serde(default)]
    pub lag_min: i64,
    #[serde(default)]
    pub link_calendar_id: Option<String>,
    #[serde(default = "default_true")]
    pub use_in_sched: bool,
    #[serde(default)]
    pub driving: bool,
    #[serde(default)]
    pub rel_free_float_min: Option<i64>,
    #[serde(default)]
    pub external_project_id: Option<String>,
}

impl Default for SlvRelationship {
    fn default() -> Self {
        Self {
            id: String::new(),
            pred_id: String::new(),
            succ_id: String::new(),
            link_type: SlvLinkType::Fs,
            lag_kind: SlvLagKind::TimeMin,
            lag_value: 0.0,
            lag_min: 0,
            link_calendar_id: None,
            use_in_sched: true,
            driving: false,
            rel_free_float_min: None,
            external_project_id: None,
        }
    }
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct SlvShift {
    pub start_min: u16,
    pub end_min: u16,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SlvCalendar {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub base_id: Option<String>,
    #[serde(default)]
    pub is_default: bool,
    #[serde(default = "default_hours_per_day")]
    pub hours_per_day: f64,
    #[serde(default)]
    pub week_shifts: [Vec<SlvShift>; 7],
    #[serde(default)]
    pub exceptions: BTreeMap<i64, Vec<SlvShift>>,
}

fn default_hours_per_day() -> f64 {
    8.0
}

impl Default for SlvCalendar {
    fn default() -> Self {
        let day = vec![SlvShift {
            start_min: 8 * 60,
            end_min: 16 * 60,
        }];
        Self {
            id: "cal_default".into(),
            name: "Standard 5-Day 8h".into(),
            base_id: None,
            is_default: true,
            hours_per_day: 8.0,
            week_shifts: [
                Vec::new(),
                day.clone(),
                day.clone(),
                day.clone(),
                day.clone(),
                day,
                Vec::new(),
            ],
            exceptions: BTreeMap::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvRateTier {
    pub effective_from_min: i64,
    pub prices: [f64; 5],
    #[serde(default = "default_one")]
    pub overtime_factor: f64,
    #[serde(default)]
    pub cost_per_use: f64,
    #[serde(default = "default_one")]
    pub max_units_per_hr: f64,
}

fn default_one() -> f64 {
    1.0
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvCostComponent {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub unit_cost: f64,
    pub fixed_cost: f64,
    pub currency: String,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvResource {
    pub id: String,
    pub code: String,
    pub name: String,
    #[serde(default)]
    pub kind: String,
    #[serde(default)]
    pub parent_id: Option<String>,
    #[serde(default)]
    pub calendar_id: Option<String>,
    #[serde(default = "default_one")]
    pub max_units: f64,
    #[serde(default)]
    pub role_ids: Vec<String>,
    #[serde(default)]
    pub crew_members: Vec<String>,
    #[serde(default)]
    pub skill_tags: Vec<String>,
    #[serde(default)]
    pub rate_tiers: Vec<SlvRateTier>,
    #[serde(default)]
    pub cost_components: Vec<SlvCostComponent>,
    #[serde(default)]
    pub codes: BTreeMap<String, String>,
    #[serde(default)]
    pub udfs: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvRole {
    pub id: String,
    pub code: String,
    pub name: String,
    #[serde(default)]
    pub parent_id: Option<String>,
    #[serde(default)]
    pub rate_tiers: Vec<SlvRateTier>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SlvAssignment {
    pub id: String,
    pub activity_id: String,
    pub resource_id: String,
    #[serde(default)]
    pub role_id: Option<String>,
    #[serde(default)]
    pub crew_id: Option<String>,
    #[serde(default)]
    pub target_units: f64,
    #[serde(default)]
    pub actual_units: f64,
    #[serde(default)]
    pub remaining_units: f64,
    #[serde(default)]
    pub target_cost: f64,
    #[serde(default)]
    pub actual_cost: f64,
    #[serde(default)]
    pub remaining_cost: f64,
    #[serde(default)]
    pub rate_tier: u8,
    #[serde(default)]
    pub rate_source: String,
    #[serde(default)]
    pub lag_min: i64,
    #[serde(default = "default_one")]
    pub overtime_factor: f64,
    #[serde(default)]
    pub curve_id: Option<String>,
    #[serde(default)]
    pub manual_period_units: BTreeMap<String, f64>,
}

impl Default for SlvAssignment {
    fn default() -> Self {
        Self {
            id: String::new(),
            activity_id: String::new(),
            resource_id: String::new(),
            role_id: None,
            crew_id: None,
            target_units: 0.0,
            actual_units: 0.0,
            remaining_units: 0.0,
            target_cost: 0.0,
            actual_cost: 0.0,
            remaining_cost: 0.0,
            rate_tier: 0,
            rate_source: String::new(),
            lag_min: 0,
            overtime_factor: 1.0,
            curve_id: None,
            manual_period_units: BTreeMap::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvExpense {
    pub id: String,
    pub activity_id: String,
    #[serde(default)]
    pub cost_account_id: Option<String>,
    pub name: String,
    #[serde(default)]
    pub accrual_type: String,
    #[serde(default)]
    pub budgeted_cost: f64,
    #[serde(default)]
    pub actual_cost: f64,
    #[serde(default)]
    pub remaining_cost: f64,
    #[serde(default)]
    pub auto_compute: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct SlvWbsNode {
    pub id: String,
    pub code: String,
    pub name: String,
    #[serde(default)]
    pub parent_id: Option<String>,
    #[serde(default)]
    pub structure_id: String,
    #[serde(default)]
    pub sort_order: i32,
    #[serde(default)]
    pub obs_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct SlvWbsStructure {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub is_primary: bool,
    #[serde(default)]
    pub nodes: Vec<SlvWbsNode>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SlvCurve21 {
    pub id: String,
    pub name: String,
    pub points: [f64; 21],
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct SlvFinancialPeriod {
    pub id: String,
    pub name: String,
    pub start_min: i64,
    pub end_min: i64,
    #[serde(default)]
    pub locked: bool,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvStepTemplate {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub steps: Vec<SlvStep>,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct SlvCostAccount {
    pub id: String,
    pub code: String,
    pub name: String,
    #[serde(default)]
    pub parent_id: Option<String>,
    #[serde(default)]
    pub description: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct SlvCodeValue {
    pub id: String,
    pub code: String,
    pub name: String,
    #[serde(default)]
    pub parent_id: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct SlvCodeType {
    pub id: String,
    pub scope: String,
    pub name: String,
    #[serde(default)]
    pub values: Vec<SlvCodeValue>,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct SlvUdfDef {
    pub id: String,
    pub scope: String,
    pub name: String,
    pub data_type: String,
    #[serde(default)]
    pub formula: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SlvSchedOptions {
    #[serde(default = "default_retained")]
    pub progress_mode: String,
    #[serde(default = "default_lag_cal")]
    pub lag_cal_mode: String,
    #[serde(default = "default_float_type")]
    pub float_type: String,
    #[serde(default = "default_critical_type")]
    pub critical_type: String,
    #[serde(default)]
    pub critical_threshold_min: i64,
    #[serde(default)]
    pub use_expected_finish: bool,
    #[serde(default)]
    pub use_must_finish_by: bool,
    #[serde(default)]
    pub open_ends_critical: bool,
    #[serde(default = "default_outer")]
    pub outer_depend: String,
    #[serde(default)]
    pub ignore_other_projects: bool,
    #[serde(default)]
    pub level_within_float: bool,
    #[serde(default)]
    pub direction: ScheduleDirection,
}

fn default_retained() -> String {
    "Retained logic".into()
}
fn default_lag_cal() -> String {
    "rcal_Predecessor".into()
}
fn default_float_type() -> String {
    "FT_FF".into()
}
fn default_critical_type() -> String {
    "CT_TotFloat".into()
}
fn default_outer() -> String {
    "SD_None".into()
}

impl Default for SlvSchedOptions {
    fn default() -> Self {
        Self {
            progress_mode: default_retained(),
            lag_cal_mode: default_lag_cal(),
            float_type: default_float_type(),
            critical_type: default_critical_type(),
            critical_threshold_min: 0,
            use_expected_finish: false,
            use_must_finish_by: false,
            open_ends_critical: false,
            outer_depend: default_outer(),
            ignore_other_projects: false,
            level_within_float: false,
            direction: ScheduleDirection::Asap,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SlvProjectHeader {
    pub id: String,
    pub code: String,
    pub name: String,
    #[serde(default)]
    pub eps_node_id: Option<String>,
    #[serde(default)]
    pub data_date_min: i64,
    #[serde(default)]
    pub plan_start_min: i64,
    #[serde(default)]
    pub must_finish_by_min: Option<i64>,
    #[serde(default = "default_currency")]
    pub currency: String,
    #[serde(default = "default_hours_per_day")]
    pub hours_per_day: f64,
    #[serde(default)]
    pub sched_options: SlvSchedOptions,
    #[serde(default)]
    pub access_meta: BTreeMap<String, Value>,
}

fn default_currency() -> String {
    "USD".into()
}

impl Default for SlvProjectHeader {
    fn default() -> Self {
        Self {
            id: "proj_1".into(),
            code: "PROJ-1".into(),
            name: "Untitled Project".into(),
            eps_node_id: None,
            data_date_min: 0,
            plan_start_min: 0,
            must_finish_by_min: None,
            currency: default_currency(),
            hours_per_day: 8.0,
            sched_options: SlvSchedOptions::default(),
            access_meta: BTreeMap::new(),
        }
    }
}

/// Complete canonical Spider-superset + P6/OpenXER + MSPDI scheduling model.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvProject {
    pub header: SlvProjectHeader,
    #[serde(default)]
    pub wbs_structures: Vec<SlvWbsStructure>,
    #[serde(default)]
    pub calendars: Vec<SlvCalendar>,
    #[serde(default)]
    pub activities: Vec<SlvActivity>,
    #[serde(default)]
    pub relationships: Vec<SlvRelationship>,
    #[serde(default)]
    pub resources: Vec<SlvResource>,
    #[serde(default)]
    pub roles: Vec<SlvRole>,
    #[serde(default)]
    pub assignments: Vec<SlvAssignment>,
    #[serde(default)]
    pub expenses: Vec<SlvExpense>,
    #[serde(default)]
    pub curves: Vec<SlvCurve21>,
    #[serde(default)]
    pub financial_periods: Vec<SlvFinancialPeriod>,
    #[serde(default)]
    pub step_templates: Vec<SlvStepTemplate>,
    #[serde(default)]
    pub cost_accounts: Vec<SlvCostAccount>,
    #[serde(default)]
    pub code_types: Vec<SlvCodeType>,
    #[serde(default)]
    pub udf_defs: Vec<SlvUdfDef>,
    #[serde(default)]
    pub formulas: BTreeMap<String, String>,
    #[serde(default)]
    pub registers: BTreeMap<String, Vec<Value>>,
    #[serde(default)]
    pub global_change_rules: Vec<Value>,
}
