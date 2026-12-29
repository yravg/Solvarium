//! Lossless `.xer`, P6 `.xml`, MSPDI `.xml`, `.mpp` probe, and multi-sheet `.xlsx`
//! <-> `SlvDocument` bridges (`SLV-04`, `SLV-09`).

use std::collections::{BTreeMap, HashMap};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use solvarium_core::{
    ActivityKind, ActivityStatus, EnvelopeMeta, SlvActivity, SlvAssignment, SlvCalendar,
    SlvCodeType, SlvCodeValue, SlvConstraint, SlvConstraintType, SlvCostAccount, SlvCurve21,
    SlvDocument, SlvExpense, SlvFinancialPeriod, SlvFormat, SlvLinkType, SlvNotebook, SlvProject,
    SlvRateTier, SlvRelationship, SlvResource, SlvRole, SlvShift, SlvSplitSegment, SlvUdfDef,
    SlvWbsNode, SlvWbsStructure, SourceEnvelope,
};

use crate::interchange::{InterchangeError, inspect_mpp_bytes, parse_xml, preserve_xml_roundtrip};
use crate::{XerDocument, XerError, XerTable, parse_xer, write_xer};

// ---------------------------------------------------------------------------
// Pure UTC civil-date <-> epoch-minutes helpers (zero timezone drift)
// ---------------------------------------------------------------------------

fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = y - i64::from(m <= 2);
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = if m > 2 { m - 3 } else { m + 9 };
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (y + i64::from(m <= 2), m, d)
}

fn parse_stamp_min(raw: &str) -> Option<i64> {
    let s = raw.trim();
    if s.len() < 10 {
        return None;
    }
    let y = s.get(0..4)?.parse::<i64>().ok()?;
    let m = s.get(5..7)?.parse::<i64>().ok()?;
    let d = s.get(8..10)?.parse::<i64>().ok()?;
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    let mut mins = days_from_civil(y, m, d) * 1440;
    if s.len() >= 16 && (s.as_bytes()[10] == b' ' || s.as_bytes()[10] == b'T') {
        let hh = s
            .get(11..13)
            .and_then(|v| v.parse::<i64>().ok())
            .unwrap_or(0);
        let mm = s
            .get(14..16)
            .and_then(|v| v.parse::<i64>().ok())
            .unwrap_or(0);
        mins += hh * 60 + mm;
    }
    Some(mins)
}

fn format_p6_stamp(min: i64) -> String {
    let day = min.div_euclid(1440);
    let rem = min.rem_euclid(1440);
    let (y, m, d) = civil_from_days(day);
    format!("{y:04}-{m:02}-{d:02} {:02}:{:02}", rem / 60, rem % 60)
}

fn format_iso_stamp(min: i64) -> String {
    let day = min.div_euclid(1440);
    let rem = min.rem_euclid(1440);
    let (y, m, d) = civil_from_days(day);
    format!("{y:04}-{m:02}-{d:02}T{:02}:{:02}:00", rem / 60, rem % 60)
}

fn format_iso_date(day: i64) -> String {
    let (y, m, d) = civil_from_days(day);
    format!("{y:04}-{m:02}-{d:02}")
}

fn excel_serial_to_unix_day(serial: i64) -> i64 {
    // Excel / P6 epoch 1899-12-30 is Unix day -25569
    serial - 25_569
}

fn unix_day_to_excel_serial(unix_day: i64) -> i64 {
    unix_day + 25_569
}

fn parse_hhmm(raw: &str) -> Option<u16> {
    let parts: Vec<&str> = raw.trim().split(':').collect();
    if parts.len() < 2 {
        return None;
    }
    let h = parts[0].parse::<u16>().ok()?;
    let m = parts[1].parse::<u16>().ok()?;
    h.checked_mul(60)?.checked_add(m)
}

fn format_hhmm(min: u16) -> String {
    let m = min.min(24 * 60);
    format!("{:02}:{:02}", m / 60, m % 60)
}

fn parse_shifts_in_segment(seg: &str) -> Vec<SlvShift> {
    let mut shifts = Vec::new();
    let mut rest = seg;
    while let Some(pos) = rest.find("(s|") {
        let sub = &rest[pos + 3..];
        let Some(f_pos) = sub.find("|f|") else {
            break;
        };
        let s_str = &sub[..f_pos];
        let after_f = &sub[f_pos + 3..];
        let Some(close) = after_f.find(')') else {
            break;
        };
        let f_str = &after_f[..close];
        if let (Some(sm), Some(em_raw)) = (parse_hhmm(s_str), parse_hhmm(f_str)) {
            let em = if em_raw == 0 && sm == 0 {
                24 * 60
            } else {
                em_raw
            };
            shifts.push(SlvShift {
                start_min: sm,
                end_min: em,
            });
        }
        rest = &after_f[close + 1..];
    }
    shifts
}

fn parse_xer_clndr_data(blob: &str) -> ([Vec<SlvShift>; 7], BTreeMap<i64, Vec<SlvShift>>) {
    let mut week: [Vec<SlvShift>; 7] = Default::default();
    let mut exceptions: BTreeMap<i64, Vec<SlvShift>> = BTreeMap::new();
    if let Some(dow_idx) = blob.find("DaysOfWeek") {
        let exc_idx = blob.find("Exceptions").unwrap_or(blob.len());
        let block = &blob[dow_idx..exc_idx.max(dow_idx)];
        let markers: Vec<Option<usize>> = (1..=7)
            .map(|d| block.find(&format!("(0||{d}()(")))
            .collect();
        for (i, pos_opt) in markers.iter().enumerate() {
            let Some(start) = *pos_opt else {
                continue;
            };
            let end = markers
                .iter()
                .flatten()
                .copied()
                .filter(|&p| p > start)
                .min()
                .unwrap_or(block.len());
            week[i] = parse_shifts_in_segment(&block[start..end]);
        }
    }
    if let Some(exc_idx) = blob.find("Exceptions") {
        let body = &blob[exc_idx..];
        let mut cursor = 0usize;
        let mut hits: Vec<(usize, i64, usize)> = Vec::new();
        while let Some(rel) = body[cursor..].find("(d|") {
            let abs = cursor + rel;
            let after = &body[abs + 3..];
            if let Some(close) = after.find(')')
                && let Ok(serial) = after[..close].parse::<i64>()
            {
                hits.push((abs, serial, abs + 3 + close + 1));
            }
            cursor = abs + 3;
        }
        for (idx, &(_, serial, seg_start)) in hits.iter().enumerate() {
            let seg_end = hits.get(idx + 1).map_or(body.len(), |h| h.0);
            let shifts = parse_shifts_in_segment(&body[seg_start..seg_end]);
            exceptions.insert(excel_serial_to_unix_day(serial), shifts);
        }
    }
    (week, exceptions)
}

fn format_xer_clndr_data(cal: &SlvCalendar) -> String {
    let fmt_shifts = |list: &[SlvShift]| -> String {
        list.iter()
            .enumerate()
            .map(|(i, s)| {
                let end = if s.end_min >= 24 * 60 {
                    "00:00".to_owned()
                } else {
                    format_hhmm(s.end_min)
                };
                format!("(0||{i}(s|{}|f|{end})())", format_hhmm(s.start_min))
            })
            .collect::<Vec<_>>()
            .join("")
    };
    let days: String = (0..7)
        .map(|d| format!("(0||{}()({}))", d + 1, fmt_shifts(&cal.week_shifts[d])))
        .collect();
    let excs: String = cal
        .exceptions
        .iter()
        .enumerate()
        .map(|(i, (&unix_day, shifts))| {
            format!(
                "(0||{i}(d|{})({}))",
                unix_day_to_excel_serial(unix_day),
                fmt_shifts(shifts)
            )
        })
        .collect();
    format!("(0||CalendarData()((0||DaysOfWeek()({days}))(0||Exceptions()({excs}))))")
}

// ---------------------------------------------------------------------------
// Type / Constraint / Status / Link mappings
// ---------------------------------------------------------------------------

fn map_xer_task_type(raw: &str) -> ActivityKind {
    match raw.trim() {
        "TT_Mile" | "Start Milestone" => ActivityKind::StartMilestone,
        "TT_FinMile" | "Finish Milestone" => ActivityKind::FinishMilestone,
        "TT_LOE" | "Level of Effort" => ActivityKind::Loe,
        "TT_WBS" | "WBS Summary" => ActivityKind::WbsSummary,
        "TT_Rsrc" | "Resource Dependent" => ActivityKind::ResourceDependent,
        _ => ActivityKind::Duration,
    }
}

fn kind_to_xer_task_type(kind: ActivityKind) -> &'static str {
    match kind {
        ActivityKind::StartMilestone | ActivityKind::Milestone => "TT_Mile",
        ActivityKind::FinishMilestone => "TT_FinMile",
        ActivityKind::Loe | ActivityKind::Hammock => "TT_LOE",
        ActivityKind::WbsSummary => "TT_WBS",
        ActivityKind::ResourceDependent => "TT_Rsrc",
        ActivityKind::Duration
        | ActivityKind::Productivity
        | ActivityKind::Switch
        | ActivityKind::Trigger => "TT_Task",
    }
}

fn kind_to_p6xml_type(kind: ActivityKind) -> &'static str {
    match kind {
        ActivityKind::StartMilestone | ActivityKind::Milestone => "Start Milestone",
        ActivityKind::FinishMilestone => "Finish Milestone",
        ActivityKind::Loe | ActivityKind::Hammock => "Level of Effort",
        ActivityKind::WbsSummary => "WBS Summary",
        ActivityKind::ResourceDependent => "Resource Dependent",
        _ => "Task Dependent",
    }
}

fn map_xer_status(raw: &str) -> ActivityStatus {
    match raw.trim() {
        "TK_Active" | "In Progress" | "Active" => ActivityStatus::Active,
        "TK_Complete" | "Completed" | "Complete" => ActivityStatus::Complete,
        _ => ActivityStatus::NotStart,
    }
}

fn status_to_xer(status: ActivityStatus) -> &'static str {
    match status {
        ActivityStatus::Active => "TK_Active",
        ActivityStatus::Complete => "TK_Complete",
        ActivityStatus::NotStart => "TK_NotStart",
    }
}

fn status_to_p6xml(status: ActivityStatus) -> &'static str {
    match status {
        ActivityStatus::Active => "In Progress",
        ActivityStatus::Complete => "Completed",
        ActivityStatus::NotStart => "Not Started",
    }
}

fn map_xer_link_type(raw: &str) -> SlvLinkType {
    match raw.trim() {
        "PR_SS" | "SS" | "Start to Start" | "Start-Start" => SlvLinkType::Ss,
        "PR_FF" | "FF" | "Finish to Finish" | "Finish-Finish" => SlvLinkType::Ff,
        "PR_SF" | "SF" | "Start to Finish" | "Start-Finish" => SlvLinkType::Sf,
        _ => SlvLinkType::Fs,
    }
}

fn link_type_to_xer(lt: SlvLinkType) -> &'static str {
    match lt {
        SlvLinkType::Fs => "PR_FS",
        SlvLinkType::Ss => "PR_SS",
        SlvLinkType::Ff => "PR_FF",
        SlvLinkType::Sf => "PR_SF",
    }
}

fn link_type_to_p6xml(lt: SlvLinkType) -> &'static str {
    match lt {
        SlvLinkType::Fs => "Finish to Start",
        SlvLinkType::Ss => "Start to Start",
        SlvLinkType::Ff => "Finish to Finish",
        SlvLinkType::Sf => "Start to Finish",
    }
}

fn map_cstr_type(raw: &str) -> Option<SlvConstraintType> {
    match raw.trim() {
        "CS_MSOA" | "SNET" | "Start On or After" => Some(SlvConstraintType::StartOnOrAfter),
        "CS_MSOB" | "SNLT" | "Start On or Before" => Some(SlvConstraintType::StartOnOrBefore),
        "CS_MSO" | "SO" | "Start On" => Some(SlvConstraintType::StartOn),
        "CS_MEOA" | "FNET" | "Finish On or After" => Some(SlvConstraintType::FinishOnOrAfter),
        "CS_MEOB" | "FNLT" | "Finish On or Before" => Some(SlvConstraintType::FinishOnOrBefore),
        "CS_MEO" | "FO" | "Finish On" => Some(SlvConstraintType::FinishOn),
        "CS_ALAP" | "ALAP" | "As Late As Possible" => Some(SlvConstraintType::AsLateAsPossible),
        "CS_MANDSTART" | "MSO" | "Mandatory Start" => Some(SlvConstraintType::MandatoryStart),
        "CS_MANDFIN" | "MFO" | "Mandatory Finish" => Some(SlvConstraintType::MandatoryFinish),
        _ => None,
    }
}

fn cstr_type_to_xer(ct: SlvConstraintType) -> &'static str {
    match ct {
        SlvConstraintType::StartOnOrAfter => "CS_MSOA",
        SlvConstraintType::StartOnOrBefore => "CS_MSOB",
        SlvConstraintType::StartOn => "CS_MSO",
        SlvConstraintType::FinishOnOrAfter => "CS_MEOA",
        SlvConstraintType::FinishOnOrBefore => "CS_MEOB",
        SlvConstraintType::FinishOn => "CS_MEO",
        SlvConstraintType::AsLateAsPossible => "CS_ALAP",
        SlvConstraintType::MandatoryStart => "CS_MANDSTART",
        SlvConstraintType::MandatoryFinish => "CS_MANDFIN",
    }
}

fn cstr_type_to_p6xml(ct: SlvConstraintType) -> &'static str {
    match ct {
        SlvConstraintType::StartOnOrAfter => "Start On or After",
        SlvConstraintType::StartOnOrBefore => "Start On or Before",
        SlvConstraintType::StartOn => "Start On",
        SlvConstraintType::FinishOnOrAfter => "Finish On or After",
        SlvConstraintType::FinishOnOrBefore => "Finish On or Before",
        SlvConstraintType::FinishOn => "Finish On",
        SlvConstraintType::AsLateAsPossible => "As Late As Possible",
        SlvConstraintType::MandatoryStart => "Mandatory Start",
        SlvConstraintType::MandatoryFinish => "Mandatory Finish",
    }
}

fn msp_cstr_to_slv(code: i32) -> Option<SlvConstraintType> {
    match code {
        1 => Some(SlvConstraintType::AsLateAsPossible),
        2 => Some(SlvConstraintType::MandatoryStart),
        3 => Some(SlvConstraintType::MandatoryFinish),
        4 => Some(SlvConstraintType::StartOnOrAfter),
        5 => Some(SlvConstraintType::StartOnOrBefore),
        6 => Some(SlvConstraintType::FinishOnOrAfter),
        7 => Some(SlvConstraintType::FinishOnOrBefore),
        _ => None,
    }
}

fn slv_cstr_to_msp(ct: SlvConstraintType) -> i32 {
    match ct {
        SlvConstraintType::AsLateAsPossible => 1,
        SlvConstraintType::MandatoryStart | SlvConstraintType::StartOn => 2,
        SlvConstraintType::MandatoryFinish | SlvConstraintType::FinishOn => 3,
        SlvConstraintType::StartOnOrAfter => 4,
        SlvConstraintType::StartOnOrBefore => 5,
        SlvConstraintType::FinishOnOrAfter => 6,
        SlvConstraintType::FinishOnOrBefore => 7,
    }
}

// ---------------------------------------------------------------------------
// XER <-> SlvDocument
// ---------------------------------------------------------------------------

/// Parse a Primavera P6 `.xer` string into a lossless `SlvDocument` preserving all `%T` tables.
pub fn xer_to_slv(text: &str, filename: Option<&str>) -> Result<SlvDocument, XerError> {
    let xer = parse_xer(text)?;
    let mut project = SlvProject::default();

    if let Some(proj_tbl) = xer.table("PROJECT")
        && !proj_tbl.rows.is_empty()
    {
        project.header.id = proj_tbl.get(0, "proj_id").unwrap_or("1").to_owned();
        project.header.code = proj_tbl
            .get(0, "proj_short_name")
            .unwrap_or("PROJ")
            .to_owned();
        project.header.name = project.header.code.clone();
        if let Some(ps) = proj_tbl.get(0, "plan_start_date").and_then(parse_stamp_min) {
            project.header.plan_start_min = ps;
            project.header.access_meta.insert(
                "start_date_iso".into(),
                json!(format_iso_date(ps.div_euclid(1440))),
            );
        }
        if let Some(dd) = proj_tbl
            .get(0, "last_recalc_date")
            .and_then(parse_stamp_min)
        {
            project.header.data_date_min = dd;
        }
    }

    if let Some(cal_tbl) = xer.table("CALENDAR") {
        for r in 0..cal_tbl.rows.len() {
            let id = cal_tbl.get(r, "clndr_id").unwrap_or("").to_owned();
            if id.is_empty() {
                continue;
            }
            let name = cal_tbl.get(r, "clndr_name").unwrap_or(&id).to_owned();
            let is_default = cal_tbl.get(r, "default_flag").unwrap_or("N") == "Y";
            let hpd = cal_tbl
                .get(r, "day_hr_cnt")
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(8.0);
            let mut cal = SlvCalendar {
                id,
                name,
                is_default,
                hours_per_day: hpd,
                ..SlvCalendar::default()
            };
            if let Some(blob) = cal_tbl.get(r, "clndr_data")
                && !blob.is_empty()
            {
                let (week_shifts, exceptions) = parse_xer_clndr_data(blob);
                if week_shifts.iter().any(|d| !d.is_empty()) {
                    cal.week_shifts = week_shifts;
                }
                cal.exceptions = exceptions;
            }
            project.calendars.push(cal);
        }
    }
    if project.calendars.is_empty() {
        project.calendars.push(SlvCalendar::default());
    }

    if let Some(wbs_tbl) = xer.table("PROJWBS") {
        let mut nodes = Vec::new();
        for r in 0..wbs_tbl.rows.len() {
            let id = wbs_tbl.get(r, "wbs_id").unwrap_or("").to_owned();
            if id.is_empty() {
                continue;
            }
            if wbs_tbl.get(r, "proj_node_flag").unwrap_or("N") == "Y" {
                let wname = wbs_tbl.get(r, "wbs_name").unwrap_or("");
                if !wname.is_empty() {
                    project.header.name = wname.to_owned();
                }
            }
            nodes.push(SlvWbsNode {
                id: id.clone(),
                code: wbs_tbl.get(r, "wbs_short_name").unwrap_or(&id).to_owned(),
                name: wbs_tbl.get(r, "wbs_name").unwrap_or(&id).to_owned(),
                parent_id: wbs_tbl
                    .get(r, "parent_wbs_id")
                    .filter(|s| !s.is_empty())
                    .map(str::to_owned),
                structure_id: "primary".into(),
                sort_order: wbs_tbl
                    .get(r, "seq_num")
                    .and_then(|s| s.parse::<i32>().ok())
                    .unwrap_or(r as i32),
                obs_id: wbs_tbl
                    .get(r, "obs_id")
                    .filter(|s| !s.is_empty())
                    .map(str::to_owned),
            });
        }
        if !nodes.is_empty() {
            project.wbs_structures.push(SlvWbsStructure {
                id: "primary".into(),
                name: "Primary WBS".into(),
                is_primary: true,
                nodes,
            });
        }
    }

    // Activity codes lookup
    let mut actv_type_name: HashMap<String, String> = HashMap::new();
    let mut code_types_map: BTreeMap<String, SlvCodeType> = BTreeMap::new();
    if let Some(t) = xer.table("ACTVTYPE") {
        for r in 0..t.rows.len() {
            if let (Some(id), Some(name)) =
                (t.get(r, "actv_code_type_id"), t.get(r, "actv_code_type"))
            {
                actv_type_name.insert(id.to_owned(), name.to_owned());
                code_types_map.insert(
                    id.to_owned(),
                    SlvCodeType {
                        id: id.to_owned(),
                        scope: t
                            .get(r, "actv_code_type_scope")
                            .unwrap_or("AS_Global")
                            .to_owned(),
                        name: name.to_owned(),
                        values: Vec::new(),
                    },
                );
            }
        }
    }
    let mut actv_code_val: HashMap<String, (String, String)> = HashMap::new();
    if let Some(t) = xer.table("ACTVCODE") {
        for r in 0..t.rows.len() {
            if let Some(id) = t.get(r, "actv_code_id") {
                let tid = t.get(r, "actv_code_type_id").unwrap_or("").to_owned();
                let short = t
                    .get(r, "short_name")
                    .filter(|s| !s.is_empty())
                    .or_else(|| t.get(r, "actv_code_name"))
                    .unwrap_or("")
                    .to_owned();
                let cname = t
                    .get(r, "actv_code_name")
                    .filter(|s| !s.is_empty())
                    .unwrap_or(&short)
                    .to_owned();
                if let Some(ct) = code_types_map.get_mut(&tid) {
                    ct.values.push(SlvCodeValue {
                        id: id.to_owned(),
                        code: short.clone(),
                        name: cname,
                        parent_id: t
                            .get(r, "parent_actv_code_id")
                            .filter(|s| !s.is_empty())
                            .map(str::to_owned),
                        color: t
                            .get(r, "color")
                            .filter(|s| !s.is_empty())
                            .map(str::to_owned),
                    });
                }
                actv_code_val.insert(id.to_owned(), (tid, short));
            }
        }
    }
    project.code_types = code_types_map.into_values().collect();

    let mut udf_type_name: HashMap<String, (String, String)> = HashMap::new();
    if let Some(t) = xer.table("UDFTYPE") {
        for r in 0..t.rows.len() {
            let id = t.get(r, "udf_type_id").unwrap_or("").to_owned();
            if id.is_empty() {
                continue;
            }
            let name = t
                .get(r, "udf_type_label")
                .filter(|s| !s.is_empty())
                .or_else(|| t.get(r, "udf_type_name"))
                .unwrap_or(&id)
                .to_owned();
            let scope = t.get(r, "table_name").unwrap_or("TASK").to_owned();
            let data_type = t
                .get(r, "logical_data_type")
                .unwrap_or("FT_TEXT")
                .to_owned();
            udf_type_name.insert(id.clone(), (name.clone(), data_type.clone()));
            project.udf_defs.push(SlvUdfDef {
                id,
                scope,
                name,
                data_type,
                formula: None,
            });
        }
    }
    let mut udfs_by_task: HashMap<String, BTreeMap<String, Value>> = HashMap::new();
    if let Some(t) = xer.table("UDFVALUE") {
        for r in 0..t.rows.len() {
            let tid = t.get(r, "udf_type_id").unwrap_or("");
            let fk = t.get(r, "fk_id").unwrap_or("");
            if tid.is_empty() || fk.is_empty() {
                continue;
            }
            let (label, _dtype) = udf_type_name
                .get(tid)
                .cloned()
                .unwrap_or_else(|| (tid.to_owned(), "FT_TEXT".to_owned()));
            let val = if let Some(s) = t.get(r, "udf_text").filter(|s| !s.is_empty()) {
                Value::String(s.to_owned())
            } else if let Some(n) = t
                .get(r, "udf_number")
                .filter(|s| !s.is_empty())
                .and_then(|s| s.parse::<f64>().ok())
            {
                json!(n)
            } else if let Some(d) = t.get(r, "udf_date").filter(|s| !s.is_empty()) {
                Value::String(d.to_owned())
            } else if let Some(c) = t.get(r, "udf_code_id").filter(|s| !s.is_empty()) {
                Value::String(c.to_owned())
            } else {
                continue;
            };
            udfs_by_task
                .entry(fk.to_owned())
                .or_default()
                .insert(label, val);
        }
    }
    if let Some(t) = xer.table("SCHEDOPTIONS")
        && !t.rows.is_empty()
    {
        if let Some(v) = t.get(0, "sched_retained_logic")
            && v == "Y"
        {
            project.header.sched_options.progress_mode = "Retained logic".into();
        } else if let Some(v) = t.get(0, "sched_progress_override")
            && v == "Y"
        {
            project.header.sched_options.progress_mode = "Progress override".into();
        }
        if let Some(v) = t
            .get(0, "sched_calendar_on_relationship_lag")
            .filter(|s| !s.is_empty())
        {
            project.header.sched_options.lag_cal_mode = v.to_owned();
        }
        if let Some(v) = t.get(0, "sched_float_type").filter(|s| !s.is_empty()) {
            project.header.sched_options.float_type = v.to_owned();
        }
        if let Some(v) = t
            .get(0, "sched_open_critical_flag")
            .filter(|s| !s.is_empty())
        {
            project.header.sched_options.open_ends_critical = v == "Y";
        }
        if let Some(v) = t
            .get(0, "sched_use_expect_end_flag")
            .filter(|s| !s.is_empty())
        {
            project.header.sched_options.use_expected_finish = v == "Y";
        }
        if let Some(v) = t
            .get(0, "sched_outer_depend_type")
            .filter(|s| !s.is_empty())
        {
            project.header.sched_options.outer_depend = v.to_owned();
        }
        if let Some(v) = t
            .get(0, "sched_lag_early_start_flag")
            .filter(|s| !s.is_empty())
        {
            project.header.sched_options.ignore_other_projects = v == "Y";
        }
        if let Some(v) = t
            .get(0, "level_float_thrs_cnt")
            .and_then(|s| s.parse::<f64>().ok())
        {
            project.header.sched_options.critical_threshold_min = (v * 60.0).round() as i64;
        }
    }
    if let Some(t) = xer.table("ACCOUNT") {
        for r in 0..t.rows.len() {
            let id = t.get(r, "acct_id").unwrap_or("").to_owned();
            if id.is_empty() {
                continue;
            }
            let code = t.get(r, "acct_short_name").unwrap_or(&id).to_owned();
            let name = t.get(r, "acct_name").unwrap_or(&code).to_owned();
            project.cost_accounts.push(SlvCostAccount {
                id,
                code,
                name,
                parent_id: t
                    .get(r, "parent_acct_id")
                    .filter(|s| !s.is_empty())
                    .map(str::to_owned),
                description: t.get(r, "acct_descr").unwrap_or("").to_owned(),
            });
        }
    }
    let mut role_rates: HashMap<String, Vec<SlvRateTier>> = HashMap::new();
    if let Some(t) = xer.table("ROLERATE") {
        for r in 0..t.rows.len() {
            let rid = t.get(r, "role_id").unwrap_or("");
            if rid.is_empty() {
                continue;
            }
            let p0 = t
                .get(r, "cost_per_qty")
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(0.0);
            let p1 = t
                .get(r, "cost_per_qty2")
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(0.0);
            let p2 = t
                .get(r, "cost_per_qty3")
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(0.0);
            let p3 = t
                .get(r, "cost_per_qty4")
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(0.0);
            let p4 = t
                .get(r, "cost_per_qty5")
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(0.0);
            let eff = t
                .get(r, "start_date")
                .and_then(parse_stamp_min)
                .unwrap_or(0);
            let max_u = t
                .get(r, "max_qty_per_hr")
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(1.0);
            role_rates
                .entry(rid.to_owned())
                .or_default()
                .push(SlvRateTier {
                    effective_from_min: eff,
                    prices: [p0, p1, p2, p3, p4],
                    overtime_factor: 1.0,
                    cost_per_use: 0.0,
                    max_units_per_hr: max_u,
                });
        }
    }
    if let Some(t) = xer.table("ROLE") {
        for r in 0..t.rows.len() {
            let id = t.get(r, "role_id").unwrap_or("").to_owned();
            if id.is_empty() {
                continue;
            }
            let code = t.get(r, "role_short_name").unwrap_or(&id).to_owned();
            let name = t.get(r, "role_name").unwrap_or(&code).to_owned();
            let rate_tiers = role_rates.remove(&id).unwrap_or_default();
            project.roles.push(SlvRole {
                id,
                code,
                name,
                parent_id: t
                    .get(r, "parent_role_id")
                    .filter(|s| !s.is_empty())
                    .map(str::to_owned),
                rate_tiers,
            });
        }
    }
    if let Some(t) = xer.table("RSRCCURVDATA") {
        for r in 0..t.rows.len() {
            let id = t.get(r, "curv_id").unwrap_or("").to_owned();
            if id.is_empty() {
                continue;
            }
            let name = t.get(r, "curv_name").unwrap_or(&id).to_owned();
            let mut points = [0.0f64; 21];
            for (idx, pt) in points.iter_mut().enumerate() {
                let col = format!("pct_usage_{idx}");
                *pt = t
                    .get(r, &col)
                    .and_then(|s| s.parse::<f64>().ok())
                    .unwrap_or(0.0);
            }
            project.curves.push(SlvCurve21 { id, name, points });
        }
    }
    if let Some(t) = xer.table("FINDATES") {
        for r in 0..t.rows.len() {
            let id = t.get(r, "fin_dates_id").unwrap_or("").to_owned();
            if id.is_empty() {
                continue;
            }
            let name = t.get(r, "fin_dates_name").unwrap_or(&id).to_owned();
            let start_min = t
                .get(r, "start_date")
                .and_then(parse_stamp_min)
                .unwrap_or(0);
            let end_min = t.get(r, "end_date").and_then(parse_stamp_min).unwrap_or(0);
            project.financial_periods.push(SlvFinancialPeriod {
                id,
                name,
                start_min,
                end_min,
                locked: false,
            });
        }
    }
    let mut codes_by_task: HashMap<String, BTreeMap<String, String>> = HashMap::new();
    if let Some(t) = xer.table("TASKACTV") {
        for r in 0..t.rows.len() {
            let tid = t.get(r, "task_id").unwrap_or("");
            let cid = t.get(r, "actv_code_id").unwrap_or("");
            if let Some((type_id, val)) = actv_code_val.get(cid) {
                let type_name = actv_type_name
                    .get(type_id)
                    .cloned()
                    .unwrap_or_else(|| type_id.clone());
                if !tid.is_empty() && !type_name.is_empty() && !val.is_empty() {
                    codes_by_task
                        .entry(tid.to_owned())
                        .or_default()
                        .insert(type_name, val.clone());
                }
            }
        }
    }

    // Notebooks lookup
    let mut memo_topic: HashMap<String, String> = HashMap::new();
    if let Some(t) = xer.table("MEMOTYPE") {
        for r in 0..t.rows.len() {
            if let (Some(id), Some(name)) = (t.get(r, "memo_type_id"), t.get(r, "memo_type")) {
                memo_topic.insert(id.to_owned(), name.to_owned());
            }
        }
    }
    let mut memos_by_task: HashMap<String, Vec<SlvNotebook>> = HashMap::new();
    if let Some(t) = xer.table("TASKMEMO") {
        for r in 0..t.rows.len() {
            let tid = t.get(r, "task_id").unwrap_or("");
            let text = t.get(r, "task_memo").unwrap_or("").trim();
            if tid.is_empty() || text.is_empty() {
                continue;
            }
            let mtid = t.get(r, "memo_type_id").unwrap_or("").to_owned();
            let topic_name = memo_topic.get(&mtid).cloned().unwrap_or_default();
            memos_by_task
                .entry(tid.to_owned())
                .or_default()
                .push(SlvNotebook {
                    topic_id: mtid,
                    topic_name,
                    text: text.to_owned(),
                });
        }
    }

    if let Some(task_tbl) = xer.table("TASK") {
        for r in 0..task_tbl.rows.len() {
            let id = task_tbl.get(r, "task_id").unwrap_or("").to_owned();
            if id.is_empty() {
                continue;
            }
            let code = task_tbl.get(r, "task_code").unwrap_or(&id).to_owned();
            let name = task_tbl.get(r, "task_name").unwrap_or(&code).to_owned();
            let orig_h = task_tbl
                .get(r, "target_drtn_hr_cnt")
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(0.0);
            let rem_h = task_tbl
                .get(r, "remain_drtn_hr_cnt")
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(orig_h);
            let phys_pct = task_tbl
                .get(r, "phys_complete_pct")
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(0.0);
            let primary_constraint =
                task_tbl
                    .get(r, "cstr_type")
                    .and_then(map_cstr_type)
                    .map(|ct| SlvConstraint {
                        constraint_type: ct,
                        timestamp_min: task_tbl.get(r, "cstr_date").and_then(parse_stamp_min),
                    });
            let secondary_constraint =
                task_tbl
                    .get(r, "cstr_type2")
                    .and_then(map_cstr_type)
                    .map(|ct| SlvConstraint {
                        constraint_type: ct,
                        timestamp_min: task_tbl.get(r, "cstr_date2").and_then(parse_stamp_min),
                    });
            let codes = codes_by_task.remove(&id).unwrap_or_default();
            let notebooks = memos_by_task.remove(&id).unwrap_or_default();
            let udfs = udfs_by_task.remove(&id).unwrap_or_default();
            let tf_min = task_tbl
                .get(r, "total_float_hr_cnt")
                .and_then(|s| s.parse::<f64>().ok())
                .map(|h| (h * 60.0).round() as i64);
            let ff_min = task_tbl
                .get(r, "free_float_hr_cnt")
                .and_then(|s| s.parse::<f64>().ok())
                .map(|h| (h * 60.0).round() as i64);
            project.activities.push(SlvActivity {
                id,
                code,
                name,
                kind: map_xer_task_type(task_tbl.get(r, "task_type").unwrap_or("TT_Task")),
                status: map_xer_status(task_tbl.get(r, "status_code").unwrap_or("TK_NotStart")),
                wbs_id: task_tbl
                    .get(r, "wbs_id")
                    .filter(|s| !s.is_empty())
                    .map(str::to_owned),
                calendar_id: task_tbl
                    .get(r, "clndr_id")
                    .filter(|s| !s.is_empty())
                    .unwrap_or("cal_default")
                    .to_owned(),
                orig_dur_min: (orig_h * 60.0).round() as i64,
                rem_dur_min: (rem_h * 60.0).round() as i64,
                phys_pct,
                act_start_min: task_tbl.get(r, "act_start_date").and_then(parse_stamp_min),
                act_finish_min: task_tbl.get(r, "act_end_date").and_then(parse_stamp_min),
                exp_finish_min: task_tbl.get(r, "expect_end_date").and_then(parse_stamp_min),
                suspend_min: task_tbl.get(r, "suspend_date").and_then(parse_stamp_min),
                resume_min: task_tbl.get(r, "resume_date").and_then(parse_stamp_min),
                primary_constraint,
                secondary_constraint,
                es_min: task_tbl
                    .get(r, "early_start_date")
                    .and_then(parse_stamp_min),
                ef_min: task_tbl.get(r, "early_end_date").and_then(parse_stamp_min),
                ls_min: task_tbl.get(r, "late_start_date").and_then(parse_stamp_min),
                lf_min: task_tbl.get(r, "late_end_date").and_then(parse_stamp_min),
                tf_min,
                ff_min,
                codes,
                udfs,
                notebooks,
                driving: task_tbl.get(r, "driving_path_flag").unwrap_or("N") == "Y",
                ..SlvActivity::default()
            });
        }
    }

    if let Some(pred_tbl) = xer.table("TASKPRED") {
        for r in 0..pred_tbl.rows.len() {
            let pred_id = pred_tbl.get(r, "pred_task_id").unwrap_or("").to_owned();
            let succ_id = pred_tbl.get(r, "task_id").unwrap_or("").to_owned();
            if pred_id.is_empty() || succ_id.is_empty() {
                continue;
            }
            let id = pred_tbl
                .get(r, "task_pred_id")
                .filter(|s| !s.is_empty())
                .map_or_else(|| format!("TP_{}", r + 1), str::to_owned);
            let lag_h = pred_tbl
                .get(r, "lag_hr_cnt")
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(0.0);
            project.relationships.push(SlvRelationship {
                id,
                pred_id,
                succ_id,
                link_type: map_xer_link_type(pred_tbl.get(r, "pred_type").unwrap_or("PR_FS")),
                lag_value: lag_h,
                lag_min: (lag_h * 60.0).round() as i64,
                ..SlvRelationship::default()
            });
        }
    }

    let mut rsrc_rates: HashMap<String, f64> = HashMap::new();
    if let Some(rr_tbl) = xer.table("RSRCRATE") {
        for r in 0..rr_tbl.rows.len() {
            if let Some(rid) = rr_tbl.get(r, "rsrc_id")
                && let Some(c) = rr_tbl
                    .get(r, "cost_per_qty")
                    .and_then(|s| s.parse::<f64>().ok())
            {
                rsrc_rates.entry(rid.to_owned()).or_insert(c);
            }
        }
    }

    if let Some(rsrc_tbl) = xer.table("RSRC") {
        for r in 0..rsrc_tbl.rows.len() {
            let id = rsrc_tbl.get(r, "rsrc_id").unwrap_or("").to_owned();
            if id.is_empty() {
                continue;
            }
            let code = rsrc_tbl.get(r, "rsrc_short_name").unwrap_or(&id).to_owned();
            let name = rsrc_tbl.get(r, "rsrc_name").unwrap_or(&code).to_owned();
            let max_units = rsrc_tbl
                .get(r, "def_qty_per_hr")
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(1.0);
            let rate_tiers = rsrc_rates
                .get(&id)
                .map(|&price| {
                    vec![SlvRateTier {
                        effective_from_min: 0,
                        prices: [price, 0.0, 0.0, 0.0, 0.0],
                        overtime_factor: 1.0,
                        cost_per_use: 0.0,
                        max_units_per_hr: max_units,
                    }]
                })
                .unwrap_or_default();
            project.resources.push(SlvResource {
                id,
                code,
                name,
                kind: rsrc_tbl
                    .get(r, "rsrc_type")
                    .unwrap_or("RT_Labor")
                    .to_owned(),
                calendar_id: rsrc_tbl
                    .get(r, "clndr_id")
                    .filter(|s| !s.is_empty())
                    .map(str::to_owned),
                max_units,
                rate_tiers,
                ..SlvResource::default()
            });
        }
    }

    if let Some(tr_tbl) = xer.table("TASKRSRC") {
        for r in 0..tr_tbl.rows.len() {
            let id = tr_tbl
                .get(r, "taskrsrc_id")
                .filter(|s| !s.is_empty())
                .map_or_else(|| format!("TR_{}", r + 1), str::to_owned);
            let activity_id = tr_tbl.get(r, "task_id").unwrap_or("").to_owned();
            let resource_id = tr_tbl.get(r, "rsrc_id").unwrap_or("").to_owned();
            if activity_id.is_empty() || resource_id.is_empty() {
                continue;
            }
            let target_units = tr_tbl
                .get(r, "target_qty")
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(0.0);
            let actual_units = tr_tbl
                .get(r, "act_reg_qty")
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(0.0);
            let remaining_units = tr_tbl
                .get(r, "remain_qty")
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(target_units);
            let target_cost = tr_tbl
                .get(r, "target_cost")
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(0.0);
            let actual_cost = tr_tbl
                .get(r, "act_reg_cost")
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(0.0);
            let remaining_cost = tr_tbl
                .get(r, "remain_cost")
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(0.0);
            project.assignments.push(SlvAssignment {
                id,
                activity_id,
                resource_id,
                role_id: tr_tbl
                    .get(r, "role_id")
                    .filter(|s| !s.is_empty())
                    .map(str::to_owned),
                curve_id: tr_tbl
                    .get(r, "curv_id")
                    .filter(|s| !s.is_empty())
                    .map(str::to_owned),
                target_units,
                actual_units,
                remaining_units,
                target_cost,
                actual_cost,
                remaining_cost,
                ..SlvAssignment::default()
            });
        }
    }

    if let Some(exp_tbl) = xer.table("PROJCOST") {
        for r in 0..exp_tbl.rows.len() {
            let id = exp_tbl
                .get(r, "cost_item_id")
                .filter(|s| !s.is_empty())
                .map_or_else(|| format!("EXP_{}", r + 1), str::to_owned);
            let activity_id = exp_tbl.get(r, "task_id").unwrap_or("").to_owned();
            if activity_id.is_empty() {
                continue;
            }
            project.expenses.push(SlvExpense {
                id,
                activity_id,
                cost_account_id: exp_tbl
                    .get(r, "acct_id")
                    .filter(|s| !s.is_empty())
                    .map(str::to_owned),
                name: exp_tbl.get(r, "cost_name").unwrap_or("Expense").to_owned(),
                accrual_type: exp_tbl
                    .get(r, "cost_load_type")
                    .unwrap_or("Uniform")
                    .to_owned(),
                budgeted_cost: exp_tbl
                    .get(r, "target_cost")
                    .and_then(|s| s.parse::<f64>().ok())
                    .unwrap_or(0.0),
                actual_cost: exp_tbl
                    .get(r, "act_cost")
                    .and_then(|s| s.parse::<f64>().ok())
                    .unwrap_or(0.0),
                remaining_cost: exp_tbl
                    .get(r, "remain_cost")
                    .and_then(|s| s.parse::<f64>().ok())
                    .unwrap_or(0.0),
                auto_compute: exp_tbl.get(r, "auto_compute_act_flag").unwrap_or("N") == "Y",
            });
        }
    }

    let mut doc = SlvDocument::from_project(project, SlvFormat::Xer);
    doc.envelope = Some(SourceEnvelope {
        meta: EnvelopeMeta {
            source_format: SlvFormat::Xer,
            encoding: "utf-8".into(),
            origin_version: xer.header.clone(),
            original_filename: filename.map(str::to_owned),
        },
        xer_tables: serde_json::to_value(&xer).ok(),
        ..SourceEnvelope::default()
    });
    Ok(doc)
}

/// Export a `SlvDocument` to Primavera P6 `.xer` text.
///
/// Preserves untouched `%T` tables/columns/rows from `envelope.xer_tables` when present,
/// updating modified `TASK` names/durations while retaining unknown tables verbatim.
pub fn slv_to_xer(doc: &SlvDocument) -> String {
    if let Some(env) = &doc.envelope
        && let Some(raw) = &env.xer_tables
        && let Ok(mut xer) = serde_json::from_value::<XerDocument>(raw.clone())
    {
        let by_id: HashMap<&str, &SlvActivity> = doc
            .project
            .activities
            .iter()
            .map(|a| (a.id.as_str(), a))
            .collect();
        if let Some(task_tbl) = xer.table_mut("TASK") {
            let id_idx = task_tbl.field_index("task_id");
            let name_idx = task_tbl.field_index("task_name");
            let dur_idx = task_tbl.field_index("target_drtn_hr_cnt");
            let rem_idx = task_tbl.field_index("remain_drtn_hr_cnt");
            if let Some(ii) = id_idx {
                for row in &mut task_tbl.rows {
                    let Some(tid) = row.get(ii).cloned() else {
                        continue;
                    };
                    if let Some(act) = by_id.get(tid.as_str()) {
                        if let Some(ni) = name_idx
                            && let Some(cell) = row.get_mut(ni)
                        {
                            *cell = act.name.clone();
                        }
                        if let Some(di) = dur_idx
                            && let Some(cell) = row.get_mut(di)
                        {
                            *cell = format!("{:.2}", act.orig_dur_min as f64 / 60.0);
                        }
                        if let Some(ri) = rem_idx
                            && let Some(cell) = row.get_mut(ri)
                        {
                            *cell = format!("{:.2}", act.rem_dur_min as f64 / 60.0);
                        }
                    }
                }
            }
        }
        return write_xer(&xer);
    }

    let proj_id = if doc.project.header.id.is_empty() {
        "1".to_owned()
    } else {
        doc.project.header.id.clone()
    };
    let mut tables = Vec::new();
    let plan_start_str = if doc.project.header.plan_start_min != 0 {
        format_p6_stamp(doc.project.header.plan_start_min)
    } else {
        String::new()
    };
    let data_date_str = if doc.project.header.data_date_min != 0 {
        format_p6_stamp(doc.project.header.data_date_min)
    } else {
        plan_start_str.clone()
    };
    tables.push(XerTable {
        name: "PROJECT".into(),
        fields: vec![
            "proj_id".into(),
            "proj_short_name".into(),
            "plan_start_date".into(),
            "last_recalc_date".into(),
            "export_flag".into(),
        ],
        rows: vec![vec![
            proj_id.clone(),
            doc.project.header.code.clone(),
            plan_start_str,
            data_date_str,
            "Y".into(),
        ]],
    });
    tables.push(XerTable {
        name: "CALENDAR".into(),
        fields: vec![
            "clndr_id".into(),
            "clndr_name".into(),
            "default_flag".into(),
            "day_hr_cnt".into(),
            "clndr_data".into(),
        ],
        rows: doc
            .project
            .calendars
            .iter()
            .map(|c| {
                vec![
                    c.id.clone(),
                    c.name.clone(),
                    if c.is_default { "Y" } else { "N" }.into(),
                    format!("{:.2}", c.hours_per_day),
                    format_xer_clndr_data(c),
                ]
            })
            .collect(),
    });
    if let Some(primary_wbs) = doc
        .project
        .wbs_structures
        .iter()
        .find(|s| s.is_primary)
        .or_else(|| doc.project.wbs_structures.first())
        && !primary_wbs.nodes.is_empty()
    {
        tables.push(XerTable {
            name: "PROJWBS".into(),
            fields: vec![
                "wbs_id".into(),
                "proj_id".into(),
                "proj_node_flag".into(),
                "wbs_short_name".into(),
                "wbs_name".into(),
                "parent_wbs_id".into(),
                "seq_num".into(),
            ],
            rows: primary_wbs
                .nodes
                .iter()
                .map(|w| {
                    vec![
                        w.id.clone(),
                        proj_id.clone(),
                        if w.parent_id.is_none() { "Y" } else { "N" }.into(),
                        w.code.clone(),
                        w.name.clone(),
                        w.parent_id.clone().unwrap_or_default(),
                        w.sort_order.to_string(),
                    ]
                })
                .collect(),
        });
    }
    tables.push(XerTable {
        name: "TASK".into(),
        fields: vec![
            "task_id".into(),
            "proj_id".into(),
            "wbs_id".into(),
            "clndr_id".into(),
            "task_code".into(),
            "task_name".into(),
            "task_type".into(),
            "status_code".into(),
            "target_drtn_hr_cnt".into(),
            "remain_drtn_hr_cnt".into(),
            "phys_complete_pct".into(),
            "act_start_date".into(),
            "act_end_date".into(),
            "expect_end_date".into(),
            "suspend_date".into(),
            "resume_date".into(),
            "cstr_type".into(),
            "cstr_date".into(),
            "cstr_type2".into(),
            "cstr_date2".into(),
        ],
        rows: doc
            .project
            .activities
            .iter()
            .map(|a| {
                let (c1t, c1d) = a
                    .primary_constraint
                    .as_ref()
                    .map(|c| {
                        (
                            cstr_type_to_xer(c.constraint_type).to_owned(),
                            c.timestamp_min.map(format_p6_stamp).unwrap_or_default(),
                        )
                    })
                    .unwrap_or_default();
                let (c2t, c2d) = a
                    .secondary_constraint
                    .as_ref()
                    .map(|c| {
                        (
                            cstr_type_to_xer(c.constraint_type).to_owned(),
                            c.timestamp_min.map(format_p6_stamp).unwrap_or_default(),
                        )
                    })
                    .unwrap_or_default();
                vec![
                    a.id.clone(),
                    proj_id.clone(),
                    a.wbs_id.clone().unwrap_or_default(),
                    a.calendar_id.clone(),
                    a.code.clone(),
                    a.name.clone(),
                    kind_to_xer_task_type(a.kind).into(),
                    status_to_xer(a.status).into(),
                    format!("{:.2}", a.orig_dur_min as f64 / 60.0),
                    format!("{:.2}", a.rem_dur_min as f64 / 60.0),
                    format!("{:.2}", a.phys_pct),
                    a.act_start_min.map(format_p6_stamp).unwrap_or_default(),
                    a.act_finish_min.map(format_p6_stamp).unwrap_or_default(),
                    a.exp_finish_min.map(format_p6_stamp).unwrap_or_default(),
                    a.suspend_min.map(format_p6_stamp).unwrap_or_default(),
                    a.resume_min.map(format_p6_stamp).unwrap_or_default(),
                    c1t,
                    c1d,
                    c2t,
                    c2d,
                ]
            })
            .collect(),
    });
    tables.push(XerTable {
        name: "TASKPRED".into(),
        fields: vec![
            "task_pred_id".into(),
            "task_id".into(),
            "pred_task_id".into(),
            "proj_id".into(),
            "pred_proj_id".into(),
            "pred_type".into(),
            "lag_hr_cnt".into(),
        ],
        rows: doc
            .project
            .relationships
            .iter()
            .map(|r| {
                vec![
                    r.id.clone(),
                    r.succ_id.clone(),
                    r.pred_id.clone(),
                    proj_id.clone(),
                    r.external_project_id
                        .clone()
                        .unwrap_or_else(|| proj_id.clone()),
                    link_type_to_xer(r.link_type).into(),
                    format!("{:.2}", r.lag_min as f64 / 60.0),
                ]
            })
            .collect(),
    });
    if !doc.project.resources.is_empty() {
        tables.push(XerTable {
            name: "RSRC".into(),
            fields: vec![
                "rsrc_id".into(),
                "rsrc_short_name".into(),
                "rsrc_name".into(),
                "rsrc_type".into(),
                "clndr_id".into(),
                "def_qty_per_hr".into(),
            ],
            rows: doc
                .project
                .resources
                .iter()
                .map(|r| {
                    vec![
                        r.id.clone(),
                        r.code.clone(),
                        r.name.clone(),
                        if r.kind.is_empty() {
                            "RT_Labor".into()
                        } else {
                            r.kind.clone()
                        },
                        r.calendar_id.clone().unwrap_or_default(),
                        format!("{:.4}", r.max_units),
                    ]
                })
                .collect(),
        });
        let rate_rows: Vec<Vec<String>> = doc
            .project
            .resources
            .iter()
            .enumerate()
            .filter_map(|(i, r)| {
                let tier = r.rate_tiers.first()?;
                if tier.prices[0] <= 0.0 {
                    return None;
                }
                Some(vec![
                    (i + 1).to_string(),
                    r.id.clone(),
                    format!("{:.4}", tier.prices[0]),
                    format!("{:.4}", tier.max_units_per_hr),
                ])
            })
            .collect();
        if !rate_rows.is_empty() {
            tables.push(XerTable {
                name: "RSRCRATE".into(),
                fields: vec![
                    "rsrc_rate_id".into(),
                    "rsrc_id".into(),
                    "cost_per_qty".into(),
                    "max_qty_per_hr".into(),
                ],
                rows: rate_rows,
            });
        }
    }
    if !doc.project.assignments.is_empty() {
        tables.push(XerTable {
            name: "TASKRSRC".into(),
            fields: vec![
                "taskrsrc_id".into(),
                "task_id".into(),
                "proj_id".into(),
                "rsrc_id".into(),
                "role_id".into(),
                "curv_id".into(),
                "target_qty".into(),
                "act_reg_qty".into(),
                "remain_qty".into(),
                "target_cost".into(),
                "act_reg_cost".into(),
                "remain_cost".into(),
            ],
            rows: doc
                .project
                .assignments
                .iter()
                .map(|a| {
                    vec![
                        a.id.clone(),
                        a.activity_id.clone(),
                        proj_id.clone(),
                        a.resource_id.clone(),
                        a.role_id.clone().unwrap_or_default(),
                        a.curve_id.clone().unwrap_or_default(),
                        format!("{:.2}", a.target_units),
                        format!("{:.2}", a.actual_units),
                        format!("{:.2}", a.remaining_units),
                        format!("{:.2}", a.target_cost),
                        format!("{:.2}", a.actual_cost),
                        format!("{:.2}", a.remaining_cost),
                    ]
                })
                .collect(),
        });
    }
    if !doc.project.expenses.is_empty() {
        tables.push(XerTable {
            name: "PROJCOST".into(),
            fields: vec![
                "cost_item_id".into(),
                "proj_id".into(),
                "task_id".into(),
                "acct_id".into(),
                "cost_name".into(),
                "cost_load_type".into(),
                "target_cost".into(),
                "act_cost".into(),
                "remain_cost".into(),
                "auto_compute_act_flag".into(),
            ],
            rows: doc
                .project
                .expenses
                .iter()
                .map(|e| {
                    vec![
                        e.id.clone(),
                        proj_id.clone(),
                        e.activity_id.clone(),
                        e.cost_account_id.clone().unwrap_or_default(),
                        e.name.clone(),
                        e.accrual_type.clone(),
                        format!("{:.2}", e.budgeted_cost),
                        format!("{:.2}", e.actual_cost),
                        format!("{:.2}", e.remaining_cost),
                        if e.auto_compute { "Y" } else { "N" }.into(),
                    ]
                })
                .collect(),
        });
    }
    // Activity codes
    let mut actv_types: BTreeMap<String, usize> = BTreeMap::new();
    let mut actv_codes: BTreeMap<(usize, String), usize> = BTreeMap::new();
    let mut task_actvs: Vec<(String, usize, usize)> = Vec::new();
    for a in &doc.project.activities {
        for (tname, val) in &a.codes {
            if tname.is_empty() || val.is_empty() {
                continue;
            }
            let next_t = actv_types.len() + 1;
            let tid = *actv_types.entry(tname.clone()).or_insert(next_t);
            let next_c = actv_codes.len() + 1;
            let cid = *actv_codes.entry((tid, val.clone())).or_insert(next_c);
            task_actvs.push((a.id.clone(), tid, cid));
        }
    }
    if !task_actvs.is_empty() {
        tables.push(XerTable {
            name: "ACTVTYPE".into(),
            fields: vec![
                "actv_code_type_id".into(),
                "actv_code_type".into(),
                "actv_short_len".into(),
            ],
            rows: actv_types
                .iter()
                .map(|(name, id)| vec![id.to_string(), name.clone(), "20".into()])
                .collect(),
        });
        tables.push(XerTable {
            name: "ACTVCODE".into(),
            fields: vec![
                "actv_code_id".into(),
                "actv_code_type_id".into(),
                "short_name".into(),
                "actv_code_name".into(),
            ],
            rows: actv_codes
                .iter()
                .map(|((tid, val), cid)| {
                    vec![cid.to_string(), tid.to_string(), val.clone(), val.clone()]
                })
                .collect(),
        });
        tables.push(XerTable {
            name: "TASKACTV".into(),
            fields: vec![
                "task_id".into(),
                "actv_code_type_id".into(),
                "actv_code_id".into(),
                "proj_id".into(),
            ],
            rows: task_actvs
                .into_iter()
                .map(|(task_id, tid, cid)| {
                    vec![task_id, tid.to_string(), cid.to_string(), proj_id.clone()]
                })
                .collect(),
        });
    }
    // Notebooks / memos
    let mut memo_types: BTreeMap<String, usize> = BTreeMap::new();
    let mut memo_rows: Vec<Vec<String>> = Vec::new();
    for a in &doc.project.activities {
        for nb in &a.notebooks {
            if nb.text.trim().is_empty() {
                continue;
            }
            let topic = if nb.topic_name.is_empty() {
                "Note".to_owned()
            } else {
                nb.topic_name.clone()
            };
            let next_m = memo_types.len() + 1;
            let mtid = *memo_types.entry(topic).or_insert(next_m);
            let mid = memo_rows.len() + 1;
            memo_rows.push(vec![
                mid.to_string(),
                mtid.to_string(),
                proj_id.clone(),
                a.id.clone(),
                nb.text.replace(['\r', '\n', '\t'], " "),
            ]);
        }
    }
    if !memo_rows.is_empty() {
        tables.push(XerTable {
            name: "MEMOTYPE".into(),
            fields: vec!["memo_type_id".into(), "memo_type".into()],
            rows: memo_types
                .into_iter()
                .map(|(name, id)| vec![id.to_string(), name])
                .collect(),
        });
        tables.push(XerTable {
            name: "TASKMEMO".into(),
            fields: vec![
                "memo_id".into(),
                "memo_type_id".into(),
                "proj_id".into(),
                "task_id".into(),
                "task_memo".into(),
            ],
            rows: memo_rows,
        });
    }
    let so = &doc.project.header.sched_options;
    tables.push(XerTable {
        name: "SCHEDOPTIONS".into(),
        fields: vec![
            "schedoptions_id".into(),
            "proj_id".into(),
            "sched_retained_logic".into(),
            "sched_progress_override".into(),
            "sched_calendar_on_relationship_lag".into(),
            "sched_float_type".into(),
            "sched_open_critical_flag".into(),
            "sched_use_expect_end_flag".into(),
            "sched_outer_depend_type".into(),
            "sched_lag_early_start_flag".into(),
            "level_float_thrs_cnt".into(),
        ],
        rows: vec![vec![
            "1".into(),
            proj_id.clone(),
            if so.progress_mode.eq_ignore_ascii_case("Progress override") {
                "N"
            } else {
                "Y"
            }
            .into(),
            if so.progress_mode.eq_ignore_ascii_case("Progress override") {
                "Y"
            } else {
                "N"
            }
            .into(),
            so.lag_cal_mode.clone(),
            so.float_type.clone(),
            if so.open_ends_critical { "Y" } else { "N" }.into(),
            if so.use_expected_finish { "Y" } else { "N" }.into(),
            so.outer_depend.clone(),
            if so.ignore_other_projects { "Y" } else { "N" }.into(),
            format!("{:.2}", so.critical_threshold_min as f64 / 60.0),
        ]],
    });
    if !doc.project.cost_accounts.is_empty() {
        tables.push(XerTable {
            name: "ACCOUNT".into(),
            fields: vec![
                "acct_id".into(),
                "acct_short_name".into(),
                "acct_name".into(),
                "parent_acct_id".into(),
                "acct_descr".into(),
            ],
            rows: doc
                .project
                .cost_accounts
                .iter()
                .map(|a| {
                    vec![
                        a.id.clone(),
                        a.code.clone(),
                        a.name.clone(),
                        a.parent_id.clone().unwrap_or_default(),
                        a.description.clone(),
                    ]
                })
                .collect(),
        });
    }
    if !doc.project.roles.is_empty() {
        tables.push(XerTable {
            name: "ROLE".into(),
            fields: vec![
                "role_id".into(),
                "role_short_name".into(),
                "role_name".into(),
                "parent_role_id".into(),
            ],
            rows: doc
                .project
                .roles
                .iter()
                .map(|r| {
                    vec![
                        r.id.clone(),
                        r.code.clone(),
                        r.name.clone(),
                        r.parent_id.clone().unwrap_or_default(),
                    ]
                })
                .collect(),
        });
        let mut rrate_rows = Vec::new();
        for role in &doc.project.roles {
            for tier in &role.rate_tiers {
                rrate_rows.push(vec![
                    (rrate_rows.len() + 1).to_string(),
                    role.id.clone(),
                    format!("{:.4}", tier.prices[0]),
                    format!("{:.4}", tier.prices[1]),
                    format!("{:.4}", tier.prices[2]),
                    format!("{:.4}", tier.prices[3]),
                    format!("{:.4}", tier.prices[4]),
                    format!("{:.4}", tier.max_units_per_hr),
                    if tier.effective_from_min != 0 {
                        format_p6_stamp(tier.effective_from_min)
                    } else {
                        String::new()
                    },
                ]);
            }
        }
        if !rrate_rows.is_empty() {
            tables.push(XerTable {
                name: "ROLERATE".into(),
                fields: vec![
                    "role_rate_id".into(),
                    "role_id".into(),
                    "cost_per_qty".into(),
                    "cost_per_qty2".into(),
                    "cost_per_qty3".into(),
                    "cost_per_qty4".into(),
                    "cost_per_qty5".into(),
                    "max_qty_per_hr".into(),
                    "start_date".into(),
                ],
                rows: rrate_rows,
            });
        }
    }
    if !doc.project.curves.is_empty() {
        let mut fields = vec!["curv_id".into(), "curv_name".into()];
        for idx in 0..21 {
            fields.push(format!("pct_usage_{idx}"));
        }
        tables.push(XerTable {
            name: "RSRCCURVDATA".into(),
            fields,
            rows: doc
                .project
                .curves
                .iter()
                .map(|c| {
                    let mut row = vec![c.id.clone(), c.name.clone()];
                    for p in c.points {
                        row.push(format!("{p:.2}"));
                    }
                    row
                })
                .collect(),
        });
    }
    if !doc.project.financial_periods.is_empty() {
        tables.push(XerTable {
            name: "FINDATES".into(),
            fields: vec![
                "fin_dates_id".into(),
                "fin_dates_name".into(),
                "start_date".into(),
                "end_date".into(),
            ],
            rows: doc
                .project
                .financial_periods
                .iter()
                .map(|fp| {
                    vec![
                        fp.id.clone(),
                        fp.name.clone(),
                        format_p6_stamp(fp.start_min),
                        format_p6_stamp(fp.end_min),
                    ]
                })
                .collect(),
        });
    }
    let mut udf_type_ids: BTreeMap<String, (String, String, String)> = BTreeMap::new();
    for def in &doc.project.udf_defs {
        udf_type_ids.insert(
            def.name.clone(),
            (def.id.clone(), def.scope.clone(), def.data_type.clone()),
        );
    }
    let mut udf_val_rows: Vec<Vec<String>> = Vec::new();
    for a in &doc.project.activities {
        for (label, val) in &a.udfs {
            let next_id = format!("UDF_{}", udf_type_ids.len() + 1);
            let (tid, _, _) = udf_type_ids
                .entry(label.clone())
                .or_insert_with(|| {
                    let dt = if val.is_number() {
                        "FT_FLOAT"
                    } else {
                        "FT_TEXT"
                    };
                    (next_id, "TASK".into(), dt.into())
                })
                .clone();
            let (num_s, text_s) = match val {
                Value::Number(n) => (n.to_string(), String::new()),
                Value::String(s) => (String::new(), s.replace(['\r', '\n', '\t'], " ")),
                Value::Bool(b) => (String::new(), b.to_string()),
                other => (
                    String::new(),
                    other.to_string().replace(['\r', '\n', '\t'], " "),
                ),
            };
            udf_val_rows.push(vec![tid, a.id.clone(), proj_id.clone(), num_s, text_s]);
        }
    }
    if !udf_type_ids.is_empty() {
        tables.push(XerTable {
            name: "UDFTYPE".into(),
            fields: vec![
                "udf_type_id".into(),
                "table_name".into(),
                "udf_type_name".into(),
                "udf_type_label".into(),
                "logical_data_type".into(),
            ],
            rows: udf_type_ids
                .into_iter()
                .map(|(label, (tid, scope, dt))| vec![tid, scope, label.clone(), label, dt])
                .collect(),
        });
        if !udf_val_rows.is_empty() {
            tables.push(XerTable {
                name: "UDFVALUE".into(),
                fields: vec![
                    "udf_type_id".into(),
                    "fk_id".into(),
                    "proj_id".into(),
                    "udf_number".into(),
                    "udf_text".into(),
                ],
                rows: udf_val_rows,
            });
        }
    }

    let xer = XerDocument {
        header: "ERMHDR\t20.12\t2026-12-17\tProject\tadmin\tSolvarium\tdbxDatabaseNoName\tProject Management\tUSD".into(),
        tables,
        eol: "\n".into(),
        has_end_marker: true,
    };
    write_xer(&xer)
}

// ---------------------------------------------------------------------------
// P6 XML <-> SlvDocument
// ---------------------------------------------------------------------------

const P6_DOW_NAMES: [&str; 7] = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
];

fn dow_index(name: &str) -> Option<usize> {
    P6_DOW_NAMES
        .iter()
        .position(|&d| d.eq_ignore_ascii_case(name.trim()))
}

/// Parse Primavera P6 XML (`APIBusinessObjects`) into a lossless `SlvDocument`.
pub fn p6xml_to_slv(xml: &str, filename: Option<&str>) -> Result<SlvDocument, InterchangeError> {
    if xml.trim().is_empty() {
        return Err(InterchangeError::EmptyDocument);
    }
    let parsed = parse_xml(xml);
    let root = if parsed.name == "APIBusinessObjects" {
        &parsed
    } else if let Some(k) = parsed.kid("APIBusinessObjects") {
        k
    } else {
        return Err(InterchangeError::UnknownXmlFormat);
    };
    let mut project = SlvProject::default();
    if let Some(p) = root.kid("Project") {
        project.header.id = p.txt("ObjectId").to_owned();
        project.header.code = p.txt("Id").to_owned();
        project.header.name = p.txt("Name").to_owned();
        if let Some(ps) = parse_stamp_min(p.txt("PlannedStartDate")) {
            project.header.plan_start_min = ps;
            project.header.access_meta.insert(
                "start_date_iso".into(),
                json!(format_iso_date(ps.div_euclid(1440))),
            );
        }
        if let Some(dd) = parse_stamp_min(p.txt("DataDate")) {
            project.header.data_date_min = dd;
        }
    }

    // Calendars
    let mut cal_nodes = Vec::new();
    root.find_all("Calendar", &mut cal_nodes);
    for c in cal_nodes {
        let id = c.txt("ObjectId").to_owned();
        if id.is_empty() {
            continue;
        }
        let name = if c.txt("Name").is_empty() {
            id.clone()
        } else {
            c.txt("Name").to_owned()
        };
        let is_default = matches!(c.txt("IsDefault"), "1" | "true");
        let hpd = c.txt("HoursPerDay").parse::<f64>().unwrap_or(8.0);
        let mut week_shifts: [Vec<SlvShift>; 7] = Default::default();
        let mut has_week = false;
        let mut swh_nodes = Vec::new();
        c.find_all("StandardWorkHours", &mut swh_nodes);
        for swh in swh_nodes {
            if let Some(di) = dow_index(swh.txt("DayOfWeek")) {
                has_week = true;
                for wt in swh.kids.iter().filter(|k| k.name == "WorkTime") {
                    if let (Some(sm), Some(mut em)) =
                        (parse_hhmm(wt.txt("Start")), parse_hhmm(wt.txt("Finish")))
                    {
                        if em % 60 == 59 {
                            em += 1;
                        }
                        week_shifts[di].push(SlvShift {
                            start_min: sm,
                            end_min: em,
                        });
                    }
                }
            }
        }
        let mut exceptions = BTreeMap::new();
        let mut hol_nodes = Vec::new();
        c.find_all("HolidayException", &mut hol_nodes);
        for h in hol_nodes {
            if let Some(ts) = parse_stamp_min(h.txt("Date")) {
                let mut shifts = Vec::new();
                for wt in h.kids.iter().filter(|k| k.name == "WorkTime") {
                    if let (Some(sm), Some(mut em)) =
                        (parse_hhmm(wt.txt("Start")), parse_hhmm(wt.txt("Finish")))
                    {
                        if em % 60 == 59 {
                            em += 1;
                        }
                        shifts.push(SlvShift {
                            start_min: sm,
                            end_min: em,
                        });
                    }
                }
                exceptions.insert(ts.div_euclid(1440), shifts);
            }
        }
        let mut cal = SlvCalendar {
            id,
            name,
            is_default,
            hours_per_day: hpd,
            exceptions,
            ..SlvCalendar::default()
        };
        if has_week {
            cal.week_shifts = week_shifts;
        }
        project.calendars.push(cal);
    }

    // WBS
    let mut wbs_nodes_xml = Vec::new();
    root.find_all("WBS", &mut wbs_nodes_xml);
    if !wbs_nodes_xml.is_empty() {
        let nodes: Vec<SlvWbsNode> = wbs_nodes_xml
            .into_iter()
            .enumerate()
            .filter_map(|(i, w)| {
                let id = w.txt("ObjectId").to_owned();
                if id.is_empty() {
                    return None;
                }
                Some(SlvWbsNode {
                    id: id.clone(),
                    code: if w.txt("Code").is_empty() {
                        id.clone()
                    } else {
                        w.txt("Code").to_owned()
                    },
                    name: if w.txt("Name").is_empty() {
                        id
                    } else {
                        w.txt("Name").to_owned()
                    },
                    parent_id: (!w.txt("ParentObjectId").is_empty())
                        .then(|| w.txt("ParentObjectId").to_owned()),
                    structure_id: "primary".into(),
                    sort_order: w.txt("SequenceNumber").parse::<i32>().unwrap_or(i as i32),
                    obs_id: None,
                })
            })
            .collect();
        if !nodes.is_empty() {
            project.wbs_structures.push(SlvWbsStructure {
                id: "primary".into(),
                name: "Primary WBS".into(),
                is_primary: true,
                nodes,
            });
        }
    }

    // Activity codes & notes lookup
    let mut code_types: HashMap<String, String> = HashMap::new();
    let mut ct_nodes = Vec::new();
    root.find_all("ActivityCodeType", &mut ct_nodes);
    for ct in ct_nodes {
        let id = ct.txt("ObjectId");
        let name = ct.txt("Name");
        if !id.is_empty() && !name.is_empty() {
            code_types.insert(id.to_owned(), name.to_owned());
        }
    }
    let mut code_vals: HashMap<String, (String, String)> = HashMap::new();
    let mut cv_nodes = Vec::new();
    root.find_all("ActivityCode", &mut cv_nodes);
    for cv in cv_nodes {
        let id = cv.txt("ObjectId");
        let tid = cv.txt("CodeTypeObjectId").to_owned();
        let val = if !cv.txt("CodeValue").is_empty() {
            cv.txt("CodeValue").to_owned()
        } else {
            cv.txt("Description").to_owned()
        };
        if !id.is_empty() && !val.is_empty() {
            code_vals.insert(id.to_owned(), (tid, val));
        }
    }
    let mut codes_by_act: HashMap<String, BTreeMap<String, String>> = HashMap::new();
    let mut ca_nodes = Vec::new();
    root.find_all("ActivityCodeAssignment", &mut ca_nodes);
    for ca in ca_nodes {
        let aid = ca.txt("ActivityObjectId");
        let cid = ca.txt("ActivityCodeObjectId");
        if let Some((tid, val)) = code_vals.get(cid) {
            let tname = code_types.get(tid).cloned().unwrap_or_else(|| tid.clone());
            if !aid.is_empty() && !tname.is_empty() {
                codes_by_act
                    .entry(aid.to_owned())
                    .or_default()
                    .insert(tname, val.clone());
            }
        }
    }
    let mut topics: HashMap<String, String> = HashMap::new();
    let mut nt_nodes = Vec::new();
    root.find_all("NotebookTopic", &mut nt_nodes);
    for nt in nt_nodes {
        let id = nt.txt("ObjectId");
        let name = nt.txt("Name");
        if !id.is_empty() && !name.is_empty() {
            topics.insert(id.to_owned(), name.to_owned());
        }
    }
    let mut notes_by_act: HashMap<String, Vec<SlvNotebook>> = HashMap::new();
    let mut an_nodes = Vec::new();
    root.find_all("ActivityNote", &mut an_nodes);
    for an in an_nodes {
        let aid = an.txt("ActivityObjectId");
        let body = if !an.txt("Note").is_empty() {
            an.txt("Note")
        } else {
            an.txt("RawTextNote")
        };
        if aid.is_empty() || body.is_empty() {
            continue;
        }
        let tid = an.txt("NotebookTopicObjectId").to_owned();
        let tname = if !an.txt("NotebookTopicName").is_empty() {
            an.txt("NotebookTopicName").to_owned()
        } else {
            topics.get(&tid).cloned().unwrap_or_default()
        };
        notes_by_act
            .entry(aid.to_owned())
            .or_default()
            .push(SlvNotebook {
                topic_id: tid,
                topic_name: tname,
                text: body.to_owned(),
            });
    }

    // Activities
    let mut acts = Vec::new();
    root.find_all("Activity", &mut acts);
    for a in acts {
        let id = a.txt("ObjectId").to_owned();
        let code = a.txt("Id").to_owned();
        let key_id = if id.is_empty() { code.clone() } else { id };
        let name = a.txt("Name").to_owned();
        let dur_h = a.txt("PlannedDuration").parse::<f64>().unwrap_or(0.0);
        let rem_h = a.txt("RemainingDuration").parse::<f64>().unwrap_or(dur_h);
        let phys_pct = a
            .txt("PhysicalPercentComplete")
            .parse::<f64>()
            .unwrap_or(0.0);
        let primary_constraint =
            map_cstr_type(a.txt("PrimaryConstraintType")).map(|ct| SlvConstraint {
                constraint_type: ct,
                timestamp_min: parse_stamp_min(a.txt("PrimaryConstraintDate")),
            });
        let secondary_constraint =
            map_cstr_type(a.txt("SecondaryConstraintType")).map(|ct| SlvConstraint {
                constraint_type: ct,
                timestamp_min: parse_stamp_min(a.txt("SecondaryConstraintDate")),
            });
        let codes = codes_by_act.remove(&key_id).unwrap_or_default();
        let notebooks = notes_by_act.remove(&key_id).unwrap_or_default();
        project.activities.push(SlvActivity {
            id: key_id,
            code,
            name,
            kind: map_xer_task_type(a.txt("Type")),
            status: map_xer_status(a.txt("Status")),
            wbs_id: (!a.txt("WBSObjectId").is_empty()).then(|| a.txt("WBSObjectId").to_owned()),
            orig_dur_min: (dur_h * 60.0).round() as i64,
            rem_dur_min: (rem_h * 60.0).round() as i64,
            phys_pct,
            act_start_min: parse_stamp_min(a.txt("ActualStartDate")),
            act_finish_min: parse_stamp_min(a.txt("ActualFinishDate")),
            suspend_min: parse_stamp_min(a.txt("SuspendDate")),
            resume_min: parse_stamp_min(a.txt("ResumeDate")),
            primary_constraint,
            secondary_constraint,
            calendar_id: if a.txt("CalendarObjectId").is_empty() {
                "cal_default".into()
            } else {
                a.txt("CalendarObjectId").to_owned()
            },
            codes,
            notebooks,
            ..SlvActivity::default()
        });
    }

    // Relationships
    let mut rels = Vec::new();
    root.find_all("Relationship", &mut rels);
    for (idx, r) in rels.iter().enumerate() {
        let pred = r.txt("PredecessorActivityObjectId").to_owned();
        let succ = r.txt("SuccessorActivityObjectId").to_owned();
        if pred.is_empty() || succ.is_empty() {
            continue;
        }
        let lag_h = r.txt("Lag").parse::<f64>().unwrap_or(0.0);
        project.relationships.push(SlvRelationship {
            id: if r.txt("ObjectId").is_empty() {
                format!("REL_{}", idx + 1)
            } else {
                r.txt("ObjectId").to_owned()
            },
            pred_id: pred,
            succ_id: succ,
            link_type: map_xer_link_type(r.txt("Type")),
            lag_value: lag_h,
            lag_min: (lag_h * 60.0).round() as i64,
            ..SlvRelationship::default()
        });
    }

    // Resources & Assignments
    let mut r_nodes = Vec::new();
    root.find_all("Resource", &mut r_nodes);
    for r in r_nodes {
        let id = r.txt("ObjectId").to_owned();
        if id.is_empty() {
            continue;
        }
        let kind = match r.txt("ResourceType") {
            "Nonlabor" => "RT_Equip",
            "Material" => "RT_Mat",
            _ => "RT_Labor",
        }
        .to_owned();
        let max_units = r.txt("DefaultUnitsPerTime").parse::<f64>().unwrap_or(1.0);
        let rate_tiers = r
            .txt("DefaultPricePerUnit")
            .parse::<f64>()
            .ok()
            .filter(|&p| p > 0.0)
            .map(|price| {
                vec![SlvRateTier {
                    effective_from_min: 0,
                    prices: [price, 0.0, 0.0, 0.0, 0.0],
                    overtime_factor: 1.0,
                    cost_per_use: 0.0,
                    max_units_per_hr: max_units,
                }]
            })
            .unwrap_or_default();
        project.resources.push(SlvResource {
            id: id.clone(),
            code: if r.txt("Id").is_empty() {
                id.clone()
            } else {
                r.txt("Id").to_owned()
            },
            name: if r.txt("Name").is_empty() {
                id
            } else {
                r.txt("Name").to_owned()
            },
            kind,
            calendar_id: (!r.txt("CalendarObjectId").is_empty())
                .then(|| r.txt("CalendarObjectId").to_owned()),
            max_units,
            rate_tiers,
            ..SlvResource::default()
        });
    }
    let mut ra_nodes = Vec::new();
    root.find_all("ResourceAssignment", &mut ra_nodes);
    for (idx, ra) in ra_nodes.iter().enumerate() {
        let aid = ra.txt("ActivityObjectId").to_owned();
        let rid = ra.txt("ResourceObjectId").to_owned();
        if aid.is_empty() || rid.is_empty() {
            continue;
        }
        let target_units = ra.txt("PlannedUnits").parse::<f64>().unwrap_or(0.0);
        let actual_units = ra.txt("ActualUnits").parse::<f64>().unwrap_or(0.0);
        let remaining_units = ra
            .txt("RemainingUnits")
            .parse::<f64>()
            .unwrap_or(target_units);
        let target_cost = ra.txt("PlannedCost").parse::<f64>().unwrap_or(0.0);
        let actual_cost = ra.txt("ActualCost").parse::<f64>().unwrap_or(0.0);
        project.assignments.push(SlvAssignment {
            id: if ra.txt("ObjectId").is_empty() {
                format!("RA_{}", idx + 1)
            } else {
                ra.txt("ObjectId").to_owned()
            },
            activity_id: aid,
            resource_id: rid,
            target_units,
            actual_units,
            remaining_units,
            target_cost,
            actual_cost,
            ..SlvAssignment::default()
        });
    }

    if project.calendars.is_empty() {
        project.calendars.push(SlvCalendar::default());
    }
    let mut doc = SlvDocument::from_project(project, SlvFormat::P6Xml);
    doc.envelope = Some(SourceEnvelope {
        meta: EnvelopeMeta {
            source_format: SlvFormat::P6Xml,
            encoding: "utf-8".into(),
            origin_version: "P6XML".into(),
            original_filename: filename.map(str::to_owned),
        },
        source_xml: Some(xml.to_owned()),
        ..SourceEnvelope::default()
    });
    Ok(doc)
}

/// Export a `SlvDocument` to Primavera P6 XML (`APIBusinessObjects`).
pub fn slv_to_p6xml(doc: &SlvDocument) -> String {
    let mut xml =
        String::from("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<APIBusinessObjects>\n");
    for c in &doc.project.calendars {
        xml.push_str(&format!(
            "  <Calendar>\n    <ObjectId>{}</ObjectId>\n    <Name>{}</Name>\n    <IsDefault>{}</IsDefault>\n    <HoursPerDay>{:.2}</HoursPerDay>\n    <StandardWorkWeek>\n",
            escape_xml(&c.id),
            escape_xml(&c.name),
            if c.is_default { 1 } else { 0 },
            c.hours_per_day,
        ));
        for (di, day_name) in P6_DOW_NAMES.iter().enumerate() {
            xml.push_str(&format!(
                "      <StandardWorkHours><DayOfWeek>{day_name}</DayOfWeek>"
            ));
            for s in &c.week_shifts[di] {
                let end_m = if s.end_min >= 24 * 60 {
                    23 * 60 + 59
                } else if s.end_min > 0 && s.end_min % 60 == 0 {
                    s.end_min - 1
                } else {
                    s.end_min
                };
                xml.push_str(&format!(
                    "<WorkTime><Start>{}:00</Start><Finish>{}:00</Finish></WorkTime>",
                    format_hhmm(s.start_min),
                    format_hhmm(end_m)
                ));
            }
            xml.push_str("</StandardWorkHours>\n");
        }
        xml.push_str("    </StandardWorkWeek>\n    <HolidayExceptions>");
        for (&unix_day, shifts) in &c.exceptions {
            xml.push_str(&format!(
                "<HolidayException><Date>{}T00:00:00</Date>",
                format_iso_date(unix_day)
            ));
            for s in shifts {
                let end_m = if s.end_min > 0 && s.end_min % 60 == 0 {
                    s.end_min - 1
                } else {
                    s.end_min
                };
                xml.push_str(&format!(
                    "<WorkTime><Start>{}:00</Start><Finish>{}:00</Finish></WorkTime>",
                    format_hhmm(s.start_min),
                    format_hhmm(end_m)
                ));
            }
            xml.push_str("</HolidayException>");
        }
        xml.push_str("</HolidayExceptions>\n  </Calendar>\n");
    }
    for r in &doc.project.resources {
        let rt = match r.kind.as_str() {
            "RT_Equip" | "Nonlabor" => "Nonlabor",
            "RT_Mat" | "Material" => "Material",
            _ => "Labor",
        };
        xml.push_str(&format!(
            "  <Resource><ObjectId>{}</ObjectId><Id>{}</Id><Name>{}</Name><ResourceType>{rt}</ResourceType><DefaultUnitsPerTime>{:.4}</DefaultUnitsPerTime>",
            escape_xml(&r.id),
            escape_xml(&r.code),
            escape_xml(&r.name),
            r.max_units,
        ));
        if let Some(t) = r.rate_tiers.first()
            && t.prices[0] > 0.0
        {
            xml.push_str(&format!(
                "<DefaultPricePerUnit>{:.4}</DefaultPricePerUnit>",
                t.prices[0]
            ));
        }
        xml.push_str("</Resource>\n");
    }

    // Collect activity codes and notebook topics
    let mut actv_types: BTreeMap<String, usize> = BTreeMap::new();
    let mut actv_codes: BTreeMap<(usize, String), usize> = BTreeMap::new();
    let mut actv_asgs: Vec<(String, usize, usize)> = Vec::new();
    let mut nb_topics: BTreeMap<String, usize> = BTreeMap::new();
    let mut nb_notes: Vec<(String, usize, String, String)> = Vec::new();
    for a in &doc.project.activities {
        for (tn, val) in &a.codes {
            if tn.is_empty() || val.is_empty() {
                continue;
            }
            let nt = actv_types.len() + 1;
            let tid = *actv_types.entry(tn.clone()).or_insert(nt);
            let nc = actv_codes.len() + 1;
            let cid = *actv_codes.entry((tid, val.clone())).or_insert(nc);
            actv_asgs.push((a.id.clone(), tid, cid));
        }
        for nb in &a.notebooks {
            if nb.text.trim().is_empty() {
                continue;
            }
            let topic = if nb.topic_name.is_empty() {
                "Note".to_owned()
            } else {
                nb.topic_name.clone()
            };
            let nt = nb_topics.len() + 1;
            let tid = *nb_topics.entry(topic.clone()).or_insert(nt);
            nb_notes.push((a.id.clone(), tid, topic, nb.text.clone()));
        }
    }
    for (name, tid) in &actv_types {
        xml.push_str(&format!(
            "  <ActivityCodeType><ObjectId>{tid}</ObjectId><Name>{}</Name><Length>20</Length></ActivityCodeType>\n",
            escape_xml(name)
        ));
    }
    for ((tid, val), cid) in &actv_codes {
        xml.push_str(&format!(
            "  <ActivityCode><ObjectId>{cid}</ObjectId><CodeTypeObjectId>{tid}</CodeTypeObjectId><CodeValue>{}</CodeValue><Description>{}</Description></ActivityCode>\n",
            escape_xml(val),
            escape_xml(val)
        ));
    }
    for (name, tid) in &nb_topics {
        xml.push_str(&format!(
            "  <NotebookTopic><ObjectId>{tid}</ObjectId><Name>{}</Name></NotebookTopic>\n",
            escape_xml(name)
        ));
    }

    xml.push_str("  <Project>\n");
    xml.push_str(&format!(
        "    <ObjectId>{}</ObjectId>\n    <Id>{}</Id>\n    <Name>{}</Name>\n",
        escape_xml(&doc.project.header.id),
        escape_xml(&doc.project.header.code),
        escape_xml(&doc.project.header.name),
    ));
    if doc.project.header.plan_start_min != 0 {
        xml.push_str(&format!(
            "    <PlannedStartDate>{}</PlannedStartDate>\n",
            format_iso_stamp(doc.project.header.plan_start_min)
        ));
    }
    if doc.project.header.data_date_min != 0 {
        xml.push_str(&format!(
            "    <DataDate>{}</DataDate>\n",
            format_iso_stamp(doc.project.header.data_date_min)
        ));
    }
    if let Some(primary_wbs) = doc
        .project
        .wbs_structures
        .iter()
        .find(|s| s.is_primary)
        .or_else(|| doc.project.wbs_structures.first())
    {
        for w in &primary_wbs.nodes {
            xml.push_str(&format!(
                "    <WBS><ObjectId>{}</ObjectId><Code>{}</Code><Name>{}</Name>",
                escape_xml(&w.id),
                escape_xml(&w.code),
                escape_xml(&w.name),
            ));
            if let Some(pid) = &w.parent_id {
                xml.push_str(&format!(
                    "<ParentObjectId>{}</ParentObjectId>",
                    escape_xml(pid)
                ));
            }
            xml.push_str(&format!(
                "<SequenceNumber>{}</SequenceNumber></WBS>\n",
                w.sort_order
            ));
        }
    }
    for a in &doc.project.activities {
        xml.push_str(&format!(
            "    <Activity>\n      <ObjectId>{}</ObjectId>\n      <Id>{}</Id>\n      <Name>{}</Name>\n      <Type>{}</Type>\n      <Status>{}</Status>\n      <CalendarObjectId>{}</CalendarObjectId>\n      <PlannedDuration>{:.2}</PlannedDuration>\n      <RemainingDuration>{:.2}</RemainingDuration>\n      <PhysicalPercentComplete>{:.2}</PhysicalPercentComplete>\n",
            escape_xml(&a.id),
            escape_xml(&a.code),
            escape_xml(&a.name),
            kind_to_p6xml_type(a.kind),
            status_to_p6xml(a.status),
            escape_xml(&a.calendar_id),
            a.orig_dur_min as f64 / 60.0,
            a.rem_dur_min as f64 / 60.0,
            a.phys_pct,
        ));
        if let Some(wid) = &a.wbs_id {
            xml.push_str(&format!(
                "      <WBSObjectId>{}</WBSObjectId>\n",
                escape_xml(wid)
            ));
        }
        if let Some(as_m) = a.act_start_min {
            xml.push_str(&format!(
                "      <ActualStartDate>{}</ActualStartDate>\n",
                format_iso_stamp(as_m)
            ));
        }
        if let Some(af_m) = a.act_finish_min {
            xml.push_str(&format!(
                "      <ActualFinishDate>{}</ActualFinishDate>\n",
                format_iso_stamp(af_m)
            ));
        }
        if let Some(sus) = a.suspend_min {
            xml.push_str(&format!(
                "      <SuspendDate>{}</SuspendDate>\n",
                format_iso_stamp(sus)
            ));
        }
        if let Some(res) = a.resume_min {
            xml.push_str(&format!(
                "      <ResumeDate>{}</ResumeDate>\n",
                format_iso_stamp(res)
            ));
        }
        if let Some(c) = &a.primary_constraint {
            xml.push_str(&format!(
                "      <PrimaryConstraintType>{}</PrimaryConstraintType>\n",
                cstr_type_to_p6xml(c.constraint_type)
            ));
            if let Some(ts) = c.timestamp_min {
                xml.push_str(&format!(
                    "      <PrimaryConstraintDate>{}</PrimaryConstraintDate>\n",
                    format_iso_stamp(ts)
                ));
            }
        }
        if let Some(c2) = &a.secondary_constraint {
            xml.push_str(&format!(
                "      <SecondaryConstraintType>{}</SecondaryConstraintType>\n",
                cstr_type_to_p6xml(c2.constraint_type)
            ));
            if let Some(ts) = c2.timestamp_min {
                xml.push_str(&format!(
                    "      <SecondaryConstraintDate>{}</SecondaryConstraintDate>\n",
                    format_iso_stamp(ts)
                ));
            }
        }
        xml.push_str("    </Activity>\n");
    }
    for r in &doc.project.relationships {
        xml.push_str(&format!(
            "    <Relationship>\n      <ObjectId>{}</ObjectId>\n      <PredecessorActivityObjectId>{}</PredecessorActivityObjectId>\n      <SuccessorActivityObjectId>{}</SuccessorActivityObjectId>\n      <Type>{}</Type>\n      <Lag>{:.2}</Lag>\n    </Relationship>\n",
            escape_xml(&r.id),
            escape_xml(&r.pred_id),
            escape_xml(&r.succ_id),
            link_type_to_p6xml(r.link_type),
            r.lag_min as f64 / 60.0,
        ));
    }
    for ra in &doc.project.assignments {
        xml.push_str(&format!(
            "    <ResourceAssignment><ObjectId>{}</ObjectId><ActivityObjectId>{}</ActivityObjectId><ResourceObjectId>{}</ResourceObjectId><PlannedUnits>{:.2}</PlannedUnits><ActualUnits>{:.2}</ActualUnits><RemainingUnits>{:.2}</RemainingUnits><PlannedCost>{:.2}</PlannedCost><ActualCost>{:.2}</ActualCost></ResourceAssignment>\n",
            escape_xml(&ra.id),
            escape_xml(&ra.activity_id),
            escape_xml(&ra.resource_id),
            ra.target_units,
            ra.actual_units,
            ra.remaining_units,
            ra.target_cost,
            ra.actual_cost,
        ));
    }
    for (aid, tid, cid) in actv_asgs {
        xml.push_str(&format!(
            "    <ActivityCodeAssignment><ActivityObjectId>{}</ActivityObjectId><ActivityCodeTypeObjectId>{tid}</ActivityCodeTypeObjectId><ActivityCodeObjectId>{cid}</ActivityCodeObjectId></ActivityCodeAssignment>\n",
            escape_xml(&aid)
        ));
    }
    for (aid, tid, topic, body) in nb_notes {
        xml.push_str(&format!(
            "    <ActivityNote><ActivityObjectId>{}</ActivityObjectId><NotebookTopicObjectId>{tid}</NotebookTopicObjectId><NotebookTopicName>{}</NotebookTopicName><Note>{}</Note></ActivityNote>\n",
            escape_xml(&aid),
            escape_xml(&topic),
            escape_xml(&body),
        ));
    }
    xml.push_str("  </Project>\n</APIBusinessObjects>\n");

    if let Some(env) = &doc.envelope
        && env.meta.source_format == SlvFormat::P6Xml
        && let Some(orig) = &env.source_xml
        && let Ok(merged) = preserve_xml_roundtrip(orig, &xml)
    {
        return merged;
    }
    xml
}

// ---------------------------------------------------------------------------
// MSPDI XML <-> SlvDocument
// ---------------------------------------------------------------------------

/// Parse Microsoft Project XML (MSPDI) into a lossless `SlvDocument`.
pub fn mspdi_to_slv(xml: &str, filename: Option<&str>) -> Result<SlvDocument, InterchangeError> {
    if xml.trim().is_empty() {
        return Err(InterchangeError::EmptyDocument);
    }
    let parsed = parse_xml(xml);
    let root = if parsed.name == "Project" {
        &parsed
    } else if let Some(k) = parsed.kid("Project") {
        k
    } else {
        return Err(InterchangeError::UnknownXmlFormat);
    };
    let mut project = SlvProject::default();
    let name = root.txt("Name");
    if !name.is_empty() {
        project.header.name = name.to_owned();
        project.header.code = name.to_owned();
    }
    if let Some(ps) = parse_stamp_min(root.txt("StartDate")) {
        project.header.plan_start_min = ps;
        project.header.access_meta.insert(
            "start_date_iso".into(),
            json!(format_iso_date(ps.div_euclid(1440))),
        );
    }
    if let Some(dd) =
        parse_stamp_min(root.txt("StatusDate")).or_else(|| parse_stamp_min(root.txt("CurrentDate")))
    {
        project.header.data_date_min = dd;
    }

    // Calendars
    let proj_cal_uid = root.txt("CalendarUID");
    let mut cal_nodes = Vec::new();
    root.find_all("Calendar", &mut cal_nodes);
    for c in cal_nodes {
        let uid = c.txt("UID").to_owned();
        if uid.is_empty() {
            continue;
        }
        let cname = if c.txt("Name").is_empty() {
            format!("Calendar {uid}")
        } else {
            c.txt("Name").to_owned()
        };
        let mut week_shifts: [Vec<SlvShift>; 7] = Default::default();
        let mut has_wd = false;
        let mut wd_nodes = Vec::new();
        c.find_all("WeekDay", &mut wd_nodes);
        for wd in wd_nodes {
            let dt = wd.txt("DayType").parse::<usize>().unwrap_or(0);
            if (1..=7).contains(&dt) {
                has_wd = true;
                let working = wd.txt("DayWorking") == "1";
                if working {
                    let mut shifts = Vec::new();
                    let mut wts = Vec::new();
                    wd.find_all("WorkingTime", &mut wts);
                    for wt in wts {
                        if let (Some(sm), Some(em_raw)) =
                            (parse_hhmm(wt.txt("FromTime")), parse_hhmm(wt.txt("ToTime")))
                        {
                            let em = if em_raw == 0 { 24 * 60 } else { em_raw };
                            shifts.push(SlvShift {
                                start_min: sm,
                                end_min: em,
                            });
                        }
                    }
                    if shifts.is_empty() {
                        shifts.push(SlvShift {
                            start_min: 8 * 60,
                            end_min: 16 * 60,
                        });
                    }
                    week_shifts[dt - 1] = shifts;
                } else {
                    week_shifts[dt - 1] = Vec::new();
                }
            }
        }
        let mut exceptions = BTreeMap::new();
        let mut ex_nodes = Vec::new();
        c.find_all("Exception", &mut ex_nodes);
        for ex in ex_nodes {
            if let Some(tp) = ex.kid("TimePeriod")
                && let Some(from_m) = parse_stamp_min(tp.txt("FromDate"))
            {
                let to_m = parse_stamp_min(tp.txt("ToDate")).unwrap_or(from_m);
                let mut shifts = Vec::new();
                if ex.txt("DayWorking") == "1" {
                    let mut wts = Vec::new();
                    ex.find_all("WorkingTime", &mut wts);
                    for wt in wts {
                        if let (Some(sm), Some(em_raw)) =
                            (parse_hhmm(wt.txt("FromTime")), parse_hhmm(wt.txt("ToTime")))
                        {
                            shifts.push(SlvShift {
                                start_min: sm,
                                end_min: if em_raw == 0 { 24 * 60 } else { em_raw },
                            });
                        }
                    }
                }
                let d0 = from_m.div_euclid(1440);
                let d1 = to_m.div_euclid(1440).min(d0 + 365);
                for d in d0..=d1 {
                    exceptions.insert(d, shifts.clone());
                }
            }
        }
        let mut cal = SlvCalendar {
            id: uid.clone(),
            name: cname,
            is_default: uid == proj_cal_uid || project.calendars.is_empty(),
            exceptions,
            ..SlvCalendar::default()
        };
        if has_wd {
            cal.week_shifts = week_shifts;
        }
        project.calendars.push(cal);
    }

    // Tasks & WBS
    let mut tasks = Vec::new();
    root.find_all("Task", &mut tasks);
    let mut wbs_nodes = Vec::new();
    let mut parent_at: Vec<Option<String>> = Vec::new();
    for t in tasks {
        let uid = t.txt("UID").to_owned();
        if uid.is_empty() || uid == "0" {
            continue;
        }
        let lvl = t.txt("OutlineLevel").parse::<usize>().unwrap_or(1);
        let is_summary = t.txt("Summary") == "1";
        let parent_wbs = if lvl > 1 {
            parent_at.get(lvl - 1).cloned().flatten()
        } else {
            None
        };
        if is_summary {
            let wid = format!("W{uid}");
            wbs_nodes.push(SlvWbsNode {
                id: wid.clone(),
                code: if !t.txt("WBS").is_empty() {
                    t.txt("WBS").to_owned()
                } else {
                    uid.clone()
                },
                name: t.txt("Name").to_owned(),
                parent_id: parent_wbs,
                structure_id: "primary".into(),
                sort_order: wbs_nodes.len() as i32,
                obs_id: None,
            });
            if parent_at.len() <= lvl {
                parent_at.resize(lvl + 1, None);
            }
            parent_at[lvl] = Some(wid);
            continue;
        }
        let name = t.txt("Name").to_owned();
        let dur_min = parse_iso_duration_min(t.txt("Duration"));
        let rem_min = if t.txt("RemainingDuration").is_empty() {
            dur_min
        } else {
            parse_iso_duration_min(t.txt("RemainingDuration"))
        };
        let pct = t.txt("PercentComplete").parse::<f64>().unwrap_or(0.0);
        let act_start_min = parse_stamp_min(t.txt("ActualStart"));
        let act_finish_min = parse_stamp_min(t.txt("ActualFinish"));
        let status = if act_finish_min.is_some() || pct >= 100.0 {
            ActivityStatus::Complete
        } else if act_start_min.is_some() || pct > 0.0 {
            ActivityStatus::Active
        } else {
            ActivityStatus::NotStart
        };
        let is_mile = t.txt("Milestone") == "1";
        let kind = if is_mile {
            ActivityKind::Milestone
        } else {
            ActivityKind::Duration
        };
        let primary_constraint = t
            .txt("ConstraintType")
            .parse::<i32>()
            .ok()
            .and_then(msp_cstr_to_slv)
            .map(|ct| SlvConstraint {
                constraint_type: ct,
                timestamp_min: parse_stamp_min(t.txt("ConstraintDate")),
            });
        let mut notebooks = Vec::new();
        let note_txt = t.txt("Notes");
        if !note_txt.is_empty() {
            notebooks.push(SlvNotebook {
                topic_id: "1".into(),
                topic_name: "Notes".into(),
                text: note_txt.to_owned(),
            });
        }
        let cal_uid = t.txt("CalendarUID");
        let calendar_id = if !cal_uid.is_empty() && cal_uid != "-1" {
            cal_uid.to_owned()
        } else if !proj_cal_uid.is_empty() {
            proj_cal_uid.to_owned()
        } else {
            "cal_default".into()
        };
        project.activities.push(SlvActivity {
            id: uid.clone(),
            code: if !t.txt("WBS").is_empty() {
                t.txt("WBS").to_owned()
            } else if !t.txt("ID").is_empty() {
                t.txt("ID").to_owned()
            } else {
                uid.clone()
            },
            name,
            kind,
            status,
            wbs_id: parent_wbs,
            orig_dur_min: dur_min,
            rem_dur_min: rem_min,
            phys_pct: pct,
            act_start_min,
            act_finish_min,
            primary_constraint,
            notebooks,
            calendar_id,
            ..SlvActivity::default()
        });
        for pred in t.kids.iter().filter(|k| k.name == "PredecessorLink") {
            let pred_uid = pred.txt("PredecessorUID").to_owned();
            if pred_uid.is_empty() {
                continue;
            }
            let lt = match pred.txt("Type") {
                "0" => SlvLinkType::Ff,
                "2" => SlvLinkType::Sf,
                "3" => SlvLinkType::Ss,
                _ => SlvLinkType::Fs,
            };
            let lag_tenths = pred.txt("LinkLag").parse::<i64>().unwrap_or(0);
            project.relationships.push(SlvRelationship {
                id: format!("MSP_{pred_uid}_{uid}"),
                pred_id: pred_uid,
                succ_id: uid.clone(),
                link_type: lt,
                lag_min: lag_tenths / 10,
                lag_value: (lag_tenths as f64) / 600.0,
                ..SlvRelationship::default()
            });
        }
    }
    if !wbs_nodes.is_empty() {
        project.wbs_structures.push(SlvWbsStructure {
            id: "primary".into(),
            name: "Primary WBS".into(),
            is_primary: true,
            nodes: wbs_nodes,
        });
    }

    // Resources & Assignments
    let mut r_nodes = Vec::new();
    root.find_all("Resource", &mut r_nodes);
    for r in r_nodes {
        let uid = r.txt("UID").to_owned();
        let rname = r.txt("Name").to_owned();
        if uid.is_empty() || rname.is_empty() {
            continue;
        }
        let kind = match r.txt("Type") {
            "0" => "RT_Mat",
            "2" => "RT_Equip",
            _ => "RT_Labor",
        }
        .to_owned();
        let max_units = r.txt("MaxUnits").parse::<f64>().unwrap_or(1.0);
        let rate_tiers = r
            .txt("StandardRate")
            .parse::<f64>()
            .ok()
            .filter(|&p| p > 0.0)
            .map(|price| {
                vec![SlvRateTier {
                    effective_from_min: 0,
                    prices: [price, 0.0, 0.0, 0.0, 0.0],
                    overtime_factor: 1.0,
                    cost_per_use: 0.0,
                    max_units_per_hr: max_units,
                }]
            })
            .unwrap_or_default();
        project.resources.push(SlvResource {
            id: uid.clone(),
            code: if r.txt("Initials").is_empty() {
                rname.clone()
            } else {
                r.txt("Initials").to_owned()
            },
            name: rname,
            kind,
            max_units,
            rate_tiers,
            ..SlvResource::default()
        });
    }
    let mut a_nodes = Vec::new();
    root.find_all("Assignment", &mut a_nodes);
    for (idx, a) in a_nodes.iter().enumerate() {
        let tid = a.txt("TaskUID").to_owned();
        let rid = a.txt("ResourceUID").to_owned();
        if tid.is_empty() || rid.is_empty() {
            continue;
        }
        let units = a.txt("Units").parse::<f64>().unwrap_or(1.0);
        project.assignments.push(SlvAssignment {
            id: if a.txt("UID").is_empty() {
                format!("A_{}", idx + 1)
            } else {
                a.txt("UID").to_owned()
            },
            activity_id: tid,
            resource_id: rid,
            target_units: units,
            remaining_units: units,
            ..SlvAssignment::default()
        });
    }

    if project.calendars.is_empty() {
        project.calendars.push(SlvCalendar::default());
    }
    let mut doc = SlvDocument::from_project(project, SlvFormat::Mspdi);
    doc.envelope = Some(SourceEnvelope {
        meta: EnvelopeMeta {
            source_format: SlvFormat::Mspdi,
            encoding: "utf-8".into(),
            origin_version: "MSPDI".into(),
            original_filename: filename.map(str::to_owned),
        },
        source_xml: Some(xml.to_owned()),
        ..SourceEnvelope::default()
    });
    Ok(doc)
}

/// Export a `SlvDocument` to Microsoft Project XML (MSPDI).
pub fn slv_to_mspdi(doc: &SlvDocument) -> String {
    let mut xml = String::from(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<Project xmlns=\"http://schemas.microsoft.com/project\">\n",
    );
    xml.push_str(&format!(
        "  <Name>{}</Name>\n",
        escape_xml(&doc.project.header.name)
    ));
    if doc.project.header.plan_start_min != 0 {
        xml.push_str(&format!(
            "  <StartDate>{}</StartDate>\n",
            format_iso_stamp(doc.project.header.plan_start_min)
        ));
    }
    if doc.project.header.data_date_min != 0 {
        xml.push_str(&format!(
            "  <StatusDate>{}</StatusDate>\n",
            format_iso_stamp(doc.project.header.data_date_min)
        ));
    }
    if let Some(def_cal) = doc
        .project
        .calendars
        .iter()
        .find(|c| c.is_default)
        .or_else(|| doc.project.calendars.first())
    {
        xml.push_str(&format!(
            "  <CalendarUID>{}</CalendarUID>\n",
            escape_xml(&def_cal.id)
        ));
    }
    // Calendars
    xml.push_str("  <Calendars>\n");
    for c in &doc.project.calendars {
        xml.push_str(&format!(
            "    <Calendar><UID>{}</UID><Name>{}</Name><IsBaseCalendar>1</IsBaseCalendar><WeekDays>",
            escape_xml(&c.id),
            escape_xml(&c.name)
        ));
        for d in 0..7 {
            let working = !c.week_shifts[d].is_empty();
            xml.push_str(&format!(
                "<WeekDay><DayType>{}</DayType><DayWorking>{}</DayWorking>",
                d + 1,
                if working { 1 } else { 0 }
            ));
            if working {
                xml.push_str("<WorkingTimes>");
                for s in &c.week_shifts[d] {
                    let end = if s.end_min >= 24 * 60 {
                        "00:00".to_owned()
                    } else {
                        format_hhmm(s.end_min)
                    };
                    xml.push_str(&format!(
                        "<WorkingTime><FromTime>{}:00</FromTime><ToTime>{end}:00</ToTime></WorkingTime>",
                        format_hhmm(s.start_min)
                    ));
                }
                xml.push_str("</WorkingTimes>");
            }
            xml.push_str("</WeekDay>");
        }
        xml.push_str("</WeekDays>");
        if !c.exceptions.is_empty() {
            xml.push_str("<Exceptions>");
            for (&unix_day, shifts) in &c.exceptions {
                let d_iso = format_iso_date(unix_day);
                xml.push_str(&format!(
                    "<Exception><EnteredByOccurrences>0</EnteredByOccurrences><TimePeriod><FromDate>{d_iso}T00:00:00</FromDate><ToDate>{d_iso}T23:59:00</ToDate></TimePeriod><Type>1</Type><DayWorking>{}</DayWorking></Exception>",
                    if shifts.is_empty() { 0 } else { 1 }
                ));
            }
            xml.push_str("</Exceptions>");
        }
        xml.push_str("</Calendar>\n");
    }
    xml.push_str("  </Calendars>\n  <Tasks>\n");
    for (idx, a) in doc.project.activities.iter().enumerate() {
        let h = a.orig_dur_min.max(0) / 60;
        let m = a.orig_dur_min.max(0) % 60;
        let rh = a.rem_dur_min.max(0) / 60;
        let rm = a.rem_dur_min.max(0) % 60;
        let is_mile = matches!(
            a.kind,
            ActivityKind::Milestone | ActivityKind::StartMilestone | ActivityKind::FinishMilestone
        );
        xml.push_str(&format!(
            "    <Task>\n      <UID>{}</UID>\n      <ID>{}</ID>\n      <Name>{}</Name>\n      <WBS>{}</WBS>\n      <OutlineLevel>1</OutlineLevel>\n      <Duration>PT{h}H{m}M0S</Duration>\n      <RemainingDuration>PT{rh}H{rm}M0S</RemainingDuration>\n      <PercentComplete>{:.0}</PercentComplete>\n      <Milestone>{}</Milestone>\n      <Summary>0</Summary>\n",
            escape_xml(&a.id),
            idx + 1,
            escape_xml(&a.name),
            escape_xml(&a.code),
            a.phys_pct,
            if is_mile { "1" } else { "0" },
        ));
        if !a.calendar_id.is_empty() {
            xml.push_str(&format!(
                "      <CalendarUID>{}</CalendarUID>\n",
                escape_xml(&a.calendar_id)
            ));
        }
        if let Some(as_m) = a.act_start_min {
            xml.push_str(&format!(
                "      <ActualStart>{}</ActualStart>\n",
                format_iso_stamp(as_m)
            ));
        }
        if let Some(af_m) = a.act_finish_min {
            xml.push_str(&format!(
                "      <ActualFinish>{}</ActualFinish>\n",
                format_iso_stamp(af_m)
            ));
        }
        if let Some(c) = &a.primary_constraint {
            let ct_num = slv_cstr_to_msp(c.constraint_type);
            xml.push_str(&format!(
                "      <ConstraintType>{ct_num}</ConstraintType>\n"
            ));
            if ct_num != 1
                && let Some(ts) = c.timestamp_min
            {
                xml.push_str(&format!(
                    "      <ConstraintDate>{}</ConstraintDate>\n",
                    format_iso_stamp(ts)
                ));
            }
        }
        if !a.notebooks.is_empty() {
            let joined = a
                .notebooks
                .iter()
                .map(|nb| nb.text.as_str())
                .collect::<Vec<_>>()
                .join("\n");
            xml.push_str(&format!("      <Notes>{}</Notes>\n", escape_xml(&joined)));
        }
        for r in doc
            .project
            .relationships
            .iter()
            .filter(|r| r.succ_id == a.id)
        {
            let msp_type = match r.link_type {
                SlvLinkType::Ff => "0",
                SlvLinkType::Fs => "1",
                SlvLinkType::Sf => "2",
                SlvLinkType::Ss => "3",
            };
            xml.push_str(&format!(
                "      <PredecessorLink>\n        <PredecessorUID>{}</PredecessorUID>\n        <Type>{msp_type}</Type>\n        <LinkLag>{}</LinkLag>\n      </PredecessorLink>\n",
                escape_xml(&r.pred_id),
                r.lag_min * 10,
            ));
        }
        xml.push_str("    </Task>\n");
    }
    xml.push_str("  </Tasks>\n");
    if !doc.project.resources.is_empty() {
        xml.push_str("  <Resources>\n");
        for (i, r) in doc.project.resources.iter().enumerate() {
            let rtype = match r.kind.as_str() {
                "RT_Mat" | "Material" => 0,
                "RT_Equip" | "Nonlabor" => 2,
                _ => 1,
            };
            xml.push_str(&format!(
                "    <Resource><UID>{}</UID><ID>{}</ID><Name>{}</Name><Initials>{}</Initials><Type>{rtype}</Type><MaxUnits>{:.4}</MaxUnits>",
                escape_xml(&r.id),
                i + 1,
                escape_xml(&r.name),
                escape_xml(&r.code),
                r.max_units,
            ));
            if let Some(t) = r.rate_tiers.first()
                && t.prices[0] > 0.0
            {
                xml.push_str(&format!("<StandardRate>{:.4}</StandardRate>", t.prices[0]));
            }
            xml.push_str("</Resource>\n");
        }
        xml.push_str("  </Resources>\n");
    }
    if !doc.project.assignments.is_empty() {
        xml.push_str("  <Assignments>\n");
        for a in &doc.project.assignments {
            xml.push_str(&format!(
                "    <Assignment><UID>{}</UID><TaskUID>{}</TaskUID><ResourceUID>{}</ResourceUID><Units>{:.4}</Units></Assignment>\n",
                escape_xml(&a.id),
                escape_xml(&a.activity_id),
                escape_xml(&a.resource_id),
                a.target_units,
            ));
        }
        xml.push_str("  </Assignments>\n");
    }
    xml.push_str("</Project>\n");

    if let Some(env) = &doc.envelope
        && env.meta.source_format == SlvFormat::Mspdi
        && let Some(orig) = &env.source_xml
        && let Ok(merged) = preserve_xml_roundtrip(orig, &xml)
    {
        return merged;
    }
    xml
}

/// Probe a binary `.mpp` file into a metadata-bearing `SlvDocument` with `envelope.mpp_probe`.
pub fn mpp_probe_to_slv(bytes: &[u8], filename: Option<&str>) -> SlvDocument {
    let probe = inspect_mpp_bytes(bytes);
    let mut project = SlvProject::default();
    project.header.name = filename.unwrap_or("MS Project MPP").to_owned();
    project
        .header
        .access_meta
        .insert("mpp_kind".into(), json!(probe.kind));
    project
        .header
        .access_meta
        .insert("mpp_is_ole".into(), json!(probe.is_ole));
    let mut doc = SlvDocument::from_project(project, SlvFormat::Mpp);
    doc.envelope = Some(SourceEnvelope {
        meta: EnvelopeMeta {
            source_format: SlvFormat::Mpp,
            encoding: "binary-ole2".into(),
            origin_version: probe.kind.clone(),
            original_filename: filename.map(str::to_owned),
        },
        mpp_probe: serde_json::to_value(&probe).ok(),
        ..SourceEnvelope::default()
    });
    doc
}

/// Multi-sheet universal/P6 XLSX table model (`TASK`, `TASKPRED`, `TASKRSRC`, `SLV`, `SLV-09`).
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct XlsxSheet {
    pub columns: Vec<String>,
    pub rows: Vec<Vec<String>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct XlsxWorkbook {
    pub sheets: BTreeMap<String, XlsxSheet>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct XlsxFieldDiff {
    pub sheet: String,
    pub row_key: String,
    pub change_kind: String,
    pub field: Option<String>,
    pub before: Option<String>,
    pub after: Option<String>,
}

/// Convert `SlvDocument` to multi-sheet `XlsxWorkbook` (`TASK`, `TASKPRED`, `TASKRSRC`, `RSRC`, `CALENDAR`, `SLV`).
pub fn slv_to_xlsx_workbook(doc: &SlvDocument) -> XlsxWorkbook {
    let mut sheets = BTreeMap::new();
    sheets.insert(
        "TASK".into(),
        XlsxSheet {
            columns: vec![
                "task_id".into(),
                "task_code".into(),
                "task_name".into(),
                "wbs_id".into(),
                "clndr_id".into(),
                "task_type".into(),
                "status_code".into(),
                "orig_dur_hr".into(),
                "rem_dur_hr".into(),
                "phys_pct".into(),
                "cstr_type".into(),
                "cstr_date".into(),
                "act_start".into(),
                "act_finish".into(),
                "suspend_date".into(),
                "resume_date".into(),
                "notes".into(),
            ],
            rows: doc
                .project
                .activities
                .iter()
                .map(|a| {
                    let (ct, cd) = a
                        .primary_constraint
                        .as_ref()
                        .map(|c| {
                            (
                                cstr_type_to_xer(c.constraint_type).to_owned(),
                                c.timestamp_min.map(format_p6_stamp).unwrap_or_default(),
                            )
                        })
                        .unwrap_or_default();
                    let notes = a
                        .notebooks
                        .iter()
                        .map(|n| n.text.as_str())
                        .collect::<Vec<_>>()
                        .join(" | ");
                    vec![
                        a.id.clone(),
                        a.code.clone(),
                        a.name.clone(),
                        a.wbs_id.clone().unwrap_or_default(),
                        a.calendar_id.clone(),
                        kind_to_xer_task_type(a.kind).into(),
                        status_to_xer(a.status).into(),
                        format!("{:.2}", a.orig_dur_min as f64 / 60.0),
                        format!("{:.2}", a.rem_dur_min as f64 / 60.0),
                        format!("{:.2}", a.phys_pct),
                        ct,
                        cd,
                        a.act_start_min.map(format_p6_stamp).unwrap_or_default(),
                        a.act_finish_min.map(format_p6_stamp).unwrap_or_default(),
                        a.suspend_min.map(format_p6_stamp).unwrap_or_default(),
                        a.resume_min.map(format_p6_stamp).unwrap_or_default(),
                        notes,
                    ]
                })
                .collect(),
        },
    );
    sheets.insert(
        "TASKPRED".into(),
        XlsxSheet {
            columns: vec![
                "id".into(),
                "pred_id".into(),
                "succ_id".into(),
                "type".into(),
                "lag_hr".into(),
            ],
            rows: doc
                .project
                .relationships
                .iter()
                .map(|r| {
                    vec![
                        r.id.clone(),
                        r.pred_id.clone(),
                        r.succ_id.clone(),
                        link_type_to_xer(r.link_type)
                            .trim_start_matches("PR_")
                            .into(),
                        format!("{:.2}", r.lag_min as f64 / 60.0),
                    ]
                })
                .collect(),
        },
    );
    sheets.insert(
        "TASKRSRC".into(),
        XlsxSheet {
            columns: vec![
                "id".into(),
                "activity_id".into(),
                "resource_id".into(),
                "target_units".into(),
                "actual_units".into(),
                "remaining_units".into(),
                "target_cost".into(),
                "actual_cost".into(),
            ],
            rows: doc
                .project
                .assignments
                .iter()
                .map(|a| {
                    vec![
                        a.id.clone(),
                        a.activity_id.clone(),
                        a.resource_id.clone(),
                        format!("{:.2}", a.target_units),
                        format!("{:.2}", a.actual_units),
                        format!("{:.2}", a.remaining_units),
                        format!("{:.2}", a.target_cost),
                        format!("{:.2}", a.actual_cost),
                    ]
                })
                .collect(),
        },
    );
    sheets.insert(
        "RSRC".into(),
        XlsxSheet {
            columns: vec![
                "rsrc_id".into(),
                "rsrc_code".into(),
                "rsrc_name".into(),
                "rsrc_type".into(),
                "max_units".into(),
                "rate".into(),
            ],
            rows: doc
                .project
                .resources
                .iter()
                .map(|r| {
                    let rate = r.rate_tiers.first().map(|t| t.prices[0]).unwrap_or(0.0);
                    vec![
                        r.id.clone(),
                        r.code.clone(),
                        r.name.clone(),
                        r.kind.clone(),
                        format!("{:.4}", r.max_units),
                        format!("{:.4}", rate),
                    ]
                })
                .collect(),
        },
    );
    sheets.insert(
        "SLV".into(),
        XlsxSheet {
            columns: vec!["key".into(), "value".into()],
            rows: vec![
                vec!["project_id".into(), doc.project.header.id.clone()],
                vec!["project_code".into(), doc.project.header.code.clone()],
                vec!["project_name".into(), doc.project.header.name.clone()],
                vec!["currency".into(), doc.project.header.currency.clone()],
                vec![
                    "plan_start".into(),
                    if doc.project.header.plan_start_min != 0 {
                        format_p6_stamp(doc.project.header.plan_start_min)
                    } else {
                        String::new()
                    },
                ],
                vec![
                    "data_date".into(),
                    if doc.project.header.data_date_min != 0 {
                        format_p6_stamp(doc.project.header.data_date_min)
                    } else {
                        String::new()
                    },
                ],
            ],
        },
    );
    XlsxWorkbook { sheets }
}

/// Convert a multi-sheet `XlsxWorkbook` back into a `SlvDocument`.
pub fn xlsx_workbook_to_slv(wb: &XlsxWorkbook) -> SlvDocument {
    let mut project = SlvProject::default();
    if let Some(slv) = wb.sheets.get("SLV") {
        for r in &slv.rows {
            if let (Some(k), Some(v)) = (r.first(), r.get(1)) {
                match k.as_str() {
                    "project_id" => project.header.id = v.clone(),
                    "project_code" => project.header.code = v.clone(),
                    "project_name" => project.header.name = v.clone(),
                    "currency" => project.header.currency = v.clone(),
                    "plan_start" => {
                        if let Some(m) = parse_stamp_min(v) {
                            project.header.plan_start_min = m;
                        }
                    }
                    "data_date" => {
                        if let Some(m) = parse_stamp_min(v) {
                            project.header.data_date_min = m;
                        }
                    }
                    _ => {}
                }
            }
        }
    }
    if let Some(tasks) = wb.sheets.get("TASK") {
        let col = |name: &str| tasks.columns.iter().position(|c| c == name);
        for (idx, r) in tasks.rows.iter().enumerate() {
            let get = |name: &str| {
                col(name)
                    .and_then(|i| r.get(i))
                    .map(String::as_str)
                    .unwrap_or("")
            };
            let id = get("task_id");
            let id = if id.is_empty() {
                format!("T_{}", idx + 1)
            } else {
                id.to_owned()
            };
            let code = get("task_code");
            let code = if code.is_empty() {
                id.clone()
            } else {
                code.to_owned()
            };
            let orig_h = get("orig_dur_hr").parse::<f64>().unwrap_or(0.0);
            let rem_h = get("rem_dur_hr").parse::<f64>().unwrap_or(orig_h);
            let primary_constraint = map_cstr_type(get("cstr_type")).map(|ct| SlvConstraint {
                constraint_type: ct,
                timestamp_min: parse_stamp_min(get("cstr_date")),
            });
            let notes = get("notes");
            let notebooks = if notes.is_empty() {
                Vec::new()
            } else {
                vec![SlvNotebook {
                    topic_id: "1".into(),
                    topic_name: "Notes".into(),
                    text: notes.to_owned(),
                }]
            };
            project.activities.push(SlvActivity {
                id,
                code,
                name: get("task_name").to_owned(),
                kind: map_xer_task_type(get("task_type")),
                status: map_xer_status(get("status_code")),
                wbs_id: (!get("wbs_id").is_empty()).then(|| get("wbs_id").to_owned()),
                calendar_id: if get("clndr_id").is_empty() {
                    "cal_default".into()
                } else {
                    get("clndr_id").to_owned()
                },
                orig_dur_min: (orig_h * 60.0).round() as i64,
                rem_dur_min: (rem_h * 60.0).round() as i64,
                phys_pct: get("phys_pct").parse::<f64>().unwrap_or(0.0),
                act_start_min: parse_stamp_min(get("act_start")),
                act_finish_min: parse_stamp_min(get("act_finish")),
                suspend_min: parse_stamp_min(get("suspend_date")),
                resume_min: parse_stamp_min(get("resume_date")),
                primary_constraint,
                notebooks,
                ..SlvActivity::default()
            });
        }
    }
    if let Some(preds) = wb.sheets.get("TASKPRED") {
        let col = |name: &str| preds.columns.iter().position(|c| c == name);
        for (idx, r) in preds.rows.iter().enumerate() {
            let get = |name: &str| {
                col(name)
                    .and_then(|i| r.get(i))
                    .map(String::as_str)
                    .unwrap_or("")
            };
            let pred_id = get("pred_id").to_owned();
            let succ_id = get("succ_id").to_owned();
            if pred_id.is_empty() || succ_id.is_empty() {
                continue;
            }
            let lag_h = get("lag_hr").parse::<f64>().unwrap_or(0.0);
            project.relationships.push(SlvRelationship {
                id: if get("id").is_empty() {
                    format!("L_{}", idx + 1)
                } else {
                    get("id").to_owned()
                },
                pred_id,
                succ_id,
                link_type: map_xer_link_type(get("type")),
                lag_value: lag_h,
                lag_min: (lag_h * 60.0).round() as i64,
                ..SlvRelationship::default()
            });
        }
    }
    if let Some(rsrcs) = wb.sheets.get("RSRC") {
        let col = |name: &str| rsrcs.columns.iter().position(|c| c == name);
        for (idx, r) in rsrcs.rows.iter().enumerate() {
            let get = |name: &str| {
                col(name)
                    .and_then(|i| r.get(i))
                    .map(String::as_str)
                    .unwrap_or("")
            };
            let id = if get("rsrc_id").is_empty() {
                format!("R_{}", idx + 1)
            } else {
                get("rsrc_id").to_owned()
            };
            let max_units = get("max_units").parse::<f64>().unwrap_or(1.0);
            let rate_tiers = get("rate")
                .parse::<f64>()
                .ok()
                .filter(|&p| p > 0.0)
                .map(|price| {
                    vec![SlvRateTier {
                        effective_from_min: 0,
                        prices: [price, 0.0, 0.0, 0.0, 0.0],
                        overtime_factor: 1.0,
                        cost_per_use: 0.0,
                        max_units_per_hr: max_units,
                    }]
                })
                .unwrap_or_default();
            project.resources.push(SlvResource {
                id: id.clone(),
                code: if get("rsrc_code").is_empty() {
                    id.clone()
                } else {
                    get("rsrc_code").to_owned()
                },
                name: if get("rsrc_name").is_empty() {
                    id
                } else {
                    get("rsrc_name").to_owned()
                },
                kind: if get("rsrc_type").is_empty() {
                    "RT_Labor".into()
                } else {
                    get("rsrc_type").to_owned()
                },
                max_units,
                rate_tiers,
                ..SlvResource::default()
            });
        }
    }
    if let Some(asgns) = wb.sheets.get("TASKRSRC") {
        let col = |name: &str| asgns.columns.iter().position(|c| c == name);
        for (idx, r) in asgns.rows.iter().enumerate() {
            let get = |name: &str| {
                col(name)
                    .and_then(|i| r.get(i))
                    .map(String::as_str)
                    .unwrap_or("")
            };
            let activity_id = get("activity_id").to_owned();
            let resource_id = get("resource_id").to_owned();
            if activity_id.is_empty() || resource_id.is_empty() {
                continue;
            }
            project.assignments.push(SlvAssignment {
                id: if get("id").is_empty() {
                    format!("TR_{}", idx + 1)
                } else {
                    get("id").to_owned()
                },
                activity_id,
                resource_id,
                target_units: get("target_units").parse::<f64>().unwrap_or(0.0),
                actual_units: get("actual_units").parse::<f64>().unwrap_or(0.0),
                remaining_units: get("remaining_units").parse::<f64>().unwrap_or(0.0),
                target_cost: get("target_cost").parse::<f64>().unwrap_or(0.0),
                actual_cost: get("actual_cost").parse::<f64>().unwrap_or(0.0),
                ..SlvAssignment::default()
            });
        }
    }
    if project.calendars.is_empty() {
        project.calendars.push(SlvCalendar::default());
    }
    SlvDocument::from_project(project, SlvFormat::Xlsx)
}

/// Compute field-by-field added/modified/deleted diffs between two `XlsxWorkbook`s (`SLV-09`).
pub fn diff_xlsx_workbooks(before: &XlsxWorkbook, after: &XlsxWorkbook) -> Vec<XlsxFieldDiff> {
    let mut diffs = Vec::new();
    for (sheet_name, after_sheet) in &after.sheets {
        let before_sheet = before.sheets.get(sheet_name);
        let mut before_by_key: HashMap<&str, &[String]> = HashMap::new();
        if let Some(bs) = before_sheet {
            for row in &bs.rows {
                if let Some(k) = row.first() {
                    before_by_key.insert(k.as_str(), row.as_slice());
                }
            }
        }
        let mut seen = HashMap::new();
        for row in &after_sheet.rows {
            let Some(key) = row.first() else {
                continue;
            };
            seen.insert(key.as_str(), true);
            match before_by_key.get(key.as_str()) {
                None => diffs.push(XlsxFieldDiff {
                    sheet: sheet_name.clone(),
                    row_key: key.clone(),
                    change_kind: "added".into(),
                    field: None,
                    before: None,
                    after: Some(row.join("\t")),
                }),
                Some(old_row) => {
                    for (ci, col_name) in after_sheet.columns.iter().enumerate() {
                        let old_v = old_row.get(ci).map(String::as_str).unwrap_or("");
                        let new_v = row.get(ci).map(String::as_str).unwrap_or("");
                        if old_v != new_v {
                            diffs.push(XlsxFieldDiff {
                                sheet: sheet_name.clone(),
                                row_key: key.clone(),
                                change_kind: "modified".into(),
                                field: Some(col_name.clone()),
                                before: Some(old_v.to_owned()),
                                after: Some(new_v.to_owned()),
                            });
                        }
                    }
                }
            }
        }
        if let Some(bs) = before_sheet {
            for row in &bs.rows {
                if let Some(key) = row.first()
                    && !seen.contains_key(key.as_str())
                {
                    diffs.push(XlsxFieldDiff {
                        sheet: sheet_name.clone(),
                        row_key: key.clone(),
                        change_kind: "deleted".into(),
                        field: None,
                        before: Some(row.join("\t")),
                        after: None,
                    });
                }
            }
        }
    }
    diffs
}

fn parse_iso_duration_min(s: &str) -> i64 {
    let trimmed = s.trim();
    let neg = trimmed.starts_with('-');
    let mut num = 0i64;
    let mut total_min = 0i64;
    for ch in trimmed.chars() {
        if let Some(d) = ch.to_digit(10) {
            num = num * 10 + i64::from(d);
        } else {
            match ch {
                'D' => total_min += num * 8 * 60,
                'H' => total_min += num * 60,
                'M' => total_min += num,
                _ => {}
            }
            num = 0;
        }
    }
    if neg { -total_min } else { total_min }
}

fn escape_xml(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            _ => out.push(ch),
        }
    }
    out
}

/// Convert `SlvDocument` to/from generic Solvarium JSON representation (`SLV-05`).
pub fn slv_from_json_value(v: &Value) -> Result<SlvDocument, String> {
    if v.get("manifest").is_some() && v.get("project").is_some() {
        return serde_json::from_value(v.clone()).map_err(|e| e.to_string());
    }
    let mut project = SlvProject::default();
    let hpd = v
        .get("hoursPerDay")
        .and_then(Value::as_f64)
        .filter(|&x| x > 0.0)
        .unwrap_or(8.0);
    project.header.hours_per_day = hpd;
    let min_per_day = hpd * 60.0;

    if let Some(name) = v.get("name").and_then(Value::as_str) {
        project.header.name = name.to_owned();
        project.header.code = v
            .get("code")
            .and_then(Value::as_str)
            .unwrap_or(name)
            .to_owned();
    }
    if let Some(cur) = v.get("currency").and_then(Value::as_str) {
        project.header.currency = cur.to_owned();
    }
    if let Some(sd) = v.get("startDate").and_then(Value::as_str)
        && let Some(ps) = parse_stamp_min(sd)
    {
        project.header.plan_start_min = ps;
        let iso10: String = sd.chars().take(10).collect();
        project
            .header
            .access_meta
            .insert("start_date_iso".into(), json!(iso10));
    }
    let plan_start_min = project.header.plan_start_min;
    if let Some(dd) = v.get("dataDate").and_then(Value::as_i64) {
        project.header.data_date_min = plan_start_min + dd * 1440;
    }

    let def_cal = v
        .get("defaultCal")
        .and_then(Value::as_str)
        .unwrap_or("cal_default");
    let parse_cal_entry = |cid: String, cv: &Value, sun_first: bool| -> SlvCalendar {
        let chpd = cv
            .get("hoursPerDay")
            .and_then(Value::as_f64)
            .filter(|&x| x > 0.0)
            .unwrap_or(hpd);
        let mut week_shifts: [Vec<SlvShift>; 7] = Default::default();
        if let Some(warr) = cv.get("week").and_then(Value::as_array)
            && warr.len() == 7
        {
            let shift = vec![SlvShift {
                start_min: 8 * 60,
                end_min: (8 * 60 + (chpd * 60.0).round() as u16).min(24 * 60),
            }];
            for (i, item) in warr.iter().enumerate().take(7) {
                let is_on = item
                    .as_bool()
                    .unwrap_or_else(|| item.as_i64().unwrap_or(0) != 0);
                let sun_i = if sun_first { i } else { (i + 1) % 7 };
                if is_on {
                    week_shifts[sun_i] = shift.clone();
                }
            }
        }
        let mut exceptions = BTreeMap::new();
        if let Some(nw) = cv.get("nonWorkDays").and_then(Value::as_array) {
            for item in nw {
                if let Some(d) = item.as_i64() {
                    exceptions.insert((plan_start_min / 1440) + d, Vec::new());
                }
            }
        }
        if let Some(wd) = cv.get("workDays").and_then(Value::as_array) {
            let shift = vec![SlvShift {
                start_min: 8 * 60,
                end_min: (8 * 60 + (chpd * 60.0).round() as u16).min(24 * 60),
            }];
            for item in wd {
                if let Some(d) = item.as_i64() {
                    exceptions.insert((plan_start_min / 1440) + d, shift.clone());
                }
            }
        }
        if let Some(hols) = cv.get("holidays").and_then(Value::as_array) {
            for item in hols {
                if let Some(iso) = item.as_str()
                    && let Some(m) = parse_stamp_min(iso)
                {
                    exceptions.insert(m.div_euclid(1440), Vec::new());
                }
            }
        }
        let is_default = cid == def_cal;
        let name = cv
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or(&cid)
            .to_owned();
        SlvCalendar {
            id: cid,
            name,
            is_default,
            hours_per_day: chpd,
            week_shifts,
            exceptions,
            base_id: None,
        }
    };
    if let Some(cal_map) = v.get("calendars").and_then(Value::as_object) {
        for (cid, cv) in cal_map {
            project
                .calendars
                .push(parse_cal_entry(cid.clone(), cv, false));
        }
    } else if let Some(cal_arr) = v.get("calendars").and_then(Value::as_array) {
        for (idx, cv) in cal_arr.iter().enumerate() {
            let cid = cv
                .get("id")
                .and_then(Value::as_str)
                .map_or_else(|| format!("cal_{}", idx + 1), str::to_owned);
            project.calendars.push(parse_cal_entry(cid, cv, true));
        }
    }

    // Resources
    if let Some(res_arr) = v.get("resources").and_then(Value::as_array) {
        for r in res_arr {
            let id = r.get("id").and_then(Value::as_str).unwrap_or("").to_owned();
            if id.is_empty() {
                continue;
            }
            let cap = r.get("cap").and_then(Value::as_f64).unwrap_or(1.0);
            let rate_day = r.get("rate").and_then(Value::as_f64).unwrap_or(0.0);
            let rate_tiers = if rate_day > 0.0 {
                vec![SlvRateTier {
                    effective_from_min: 0,
                    prices: [rate_day / hpd, 0.0, 0.0, 0.0, 0.0],
                    overtime_factor: 1.0,
                    cost_per_use: 0.0,
                    max_units_per_hr: cap,
                }]
            } else {
                Vec::new()
            };
            project.resources.push(SlvResource {
                id: id.clone(),
                code: id.clone(),
                name: r
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or(&id)
                    .to_owned(),
                kind: r
                    .get("type")
                    .and_then(Value::as_str)
                    .filter(|s| !s.is_empty())
                    .unwrap_or("RT_Labor")
                    .to_owned(),
                max_units: cap,
                rate_tiers,
                ..SlvResource::default()
            });
        }
    }

    // Ext codes & notes lookup
    let f16_codes = v
        .get("ext")
        .and_then(|e| e.get("F16"))
        .and_then(|f| f.get("codes"))
        .and_then(Value::as_object);
    let u04_notes = v
        .get("ext")
        .and_then(|e| e.get("U04"))
        .and_then(|u| u.get("notes").or(Some(u)))
        .and_then(Value::as_object);

    if let Some(acts) = v.get("activities").and_then(Value::as_array) {
        let mut wbs_seen: BTreeMap<String, String> = BTreeMap::new();
        for (idx, a) in acts.iter().enumerate() {
            let id = a
                .get("id")
                .and_then(Value::as_str)
                .map_or_else(|| format!("A{}", idx + 1), str::to_owned);
            let name = a
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or(&id)
                .to_owned();
            let dur_d = a.get("dur").and_then(Value::as_f64).unwrap_or(0.0);
            let rem_d = a
                .get("remain")
                .or_else(|| a.get("remDur"))
                .and_then(Value::as_f64)
                .unwrap_or(dur_d);
            let status = a
                .get("status")
                .and_then(Value::as_str)
                .map(map_xer_status)
                .unwrap_or(ActivityStatus::NotStart);
            let kind = a
                .get("p6Type")
                .and_then(Value::as_str)
                .map(map_xer_task_type)
                .unwrap_or_else(|| {
                    if dur_d == 0.0 {
                        ActivityKind::Milestone
                    } else {
                        ActivityKind::Duration
                    }
                });
            let wbs_str = a
                .get("wbs")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_owned);
            if let Some(ref w) = wbs_str {
                wbs_seen.entry(w.clone()).or_insert_with(|| w.clone());
            }
            let parse_cstr = |obj: &Value| -> Option<SlvConstraint> {
                let ct_raw = obj
                    .get("p6")
                    .or_else(|| obj.get("type"))
                    .and_then(Value::as_str)?;
                let ct = map_cstr_type(ct_raw)?;
                let day = obj.get("day").and_then(Value::as_i64);
                Some(SlvConstraint {
                    constraint_type: ct,
                    timestamp_min: day.map(|d| plan_start_min + d * 1440),
                })
            };
            let primary_constraint = a.get("cstr").and_then(parse_cstr);
            let secondary_constraint = a.get("cstr2").and_then(parse_cstr);
            let splits: Vec<SlvSplitSegment> = a
                .get("segments")
                .and_then(Value::as_array)
                .map(|arr| {
                    arr.iter()
                        .filter_map(|seg| {
                            let s = seg.get("start").and_then(Value::as_f64)?;
                            let f = seg.get("finish").and_then(Value::as_f64)?;
                            Some(SlvSplitSegment {
                                start_min: (s * min_per_day).round() as i64,
                                end_min: (f * min_per_day).round() as i64,
                            })
                        })
                        .collect()
                })
                .unwrap_or_default();
            let mut codes = BTreeMap::new();
            if let Some(cm) = f16_codes
                .and_then(|m| m.get(&id))
                .and_then(Value::as_object)
            {
                for (ck, cv) in cm {
                    if let Some(s) = cv.as_str() {
                        codes.insert(ck.clone(), s.to_owned());
                    }
                }
            }
            let mut notebooks = Vec::new();
            if let Some(narr) = u04_notes.and_then(|m| m.get(&id)).and_then(Value::as_array) {
                for (ni, n) in narr.iter().enumerate() {
                    if let Some(txt) = n.get("text").and_then(Value::as_str)
                        && !txt.trim().is_empty()
                    {
                        notebooks.push(SlvNotebook {
                            topic_id: format!("{}", ni + 1),
                            topic_name: n
                                .get("topic")
                                .and_then(Value::as_str)
                                .unwrap_or("Note")
                                .to_owned(),
                            text: txt.to_owned(),
                        });
                    }
                }
            }
            let phys_pct = a
                .get("phys")
                .or_else(|| a.get("pct"))
                .and_then(Value::as_f64)
                .unwrap_or(if matches!(status, ActivityStatus::Complete) {
                    100.0
                } else {
                    0.0
                });
            project.activities.push(SlvActivity {
                id: id.clone(),
                code: id.clone(),
                name,
                kind,
                status,
                wbs_id: wbs_str,
                orig_dur_min: (dur_d * min_per_day).round() as i64,
                rem_dur_min: (rem_d * min_per_day).round() as i64,
                phys_pct,
                act_start_min: a
                    .get("actStart")
                    .and_then(Value::as_i64)
                    .map(|d| plan_start_min + d * 1440),
                act_finish_min: a
                    .get("actFinish")
                    .and_then(Value::as_i64)
                    .map(|d| plan_start_min + d * 1440),
                suspend_min: a
                    .get("suspendDay")
                    .and_then(Value::as_i64)
                    .map(|d| plan_start_min + d * 1440),
                resume_min: a
                    .get("resumeDay")
                    .and_then(Value::as_i64)
                    .map(|d| plan_start_min + d * 1440),
                primary_constraint,
                secondary_constraint,
                splittable: !splits.is_empty(),
                splits,
                codes,
                notebooks,
                calendar_id: a
                    .get("cal")
                    .and_then(Value::as_str)
                    .unwrap_or(def_cal)
                    .to_owned(),
                ..SlvActivity::default()
            });
            if let Some(req) = a.get("req").and_then(Value::as_object) {
                for (rid, qv) in req {
                    let qty = qv.as_f64().unwrap_or(0.0);
                    if qty > 0.0 {
                        let hours = dur_d.max(1.0) * hpd;
                        project.assignments.push(SlvAssignment {
                            id: format!("TR_{id}_{rid}"),
                            activity_id: id.clone(),
                            resource_id: rid.clone(),
                            target_units: qty * hours,
                            remaining_units: qty * rem_d.max(0.0) * hpd,
                            ..SlvAssignment::default()
                        });
                    }
                }
            }
            if let Some(preds) = a.get("preds").and_then(Value::as_array) {
                for (pi, p) in preds.iter().enumerate() {
                    let pred_id = p
                        .as_str()
                        .or_else(|| p.get("id").and_then(Value::as_str))
                        .unwrap_or("");
                    if !pred_id.is_empty() {
                        let lag_d = p.get("lag").and_then(Value::as_f64).unwrap_or(0.0);
                        project.relationships.push(SlvRelationship {
                            id: format!("L_{idx}_{pi}"),
                            pred_id: pred_id.to_owned(),
                            succ_id: id.clone(),
                            link_type: map_xer_link_type(
                                p.get("type").and_then(Value::as_str).unwrap_or("FS"),
                            ),
                            lag_min: (lag_d * min_per_day).round() as i64,
                            lag_value: lag_d * hpd,
                            ..SlvRelationship::default()
                        });
                    }
                }
            }
        }
        if !wbs_seen.is_empty() {
            let nodes = wbs_seen
                .into_keys()
                .enumerate()
                .map(|(i, path)| SlvWbsNode {
                    id: path.clone(),
                    code: path.clone(),
                    name: path,
                    parent_id: None,
                    structure_id: "primary".into(),
                    sort_order: i as i32,
                    obs_id: None,
                })
                .collect();
            project.wbs_structures.push(SlvWbsStructure {
                id: "primary".into(),
                name: "Primary WBS".into(),
                is_primary: true,
                nodes,
            });
        }
    }
    if project.calendars.is_empty() {
        project.calendars.push(SlvCalendar::default());
    }
    let mut doc = SlvDocument::from_project(project, SlvFormat::Json);
    if let Some(ext) = v.get("ext").and_then(Value::as_object) {
        for (k, val) in ext {
            doc.extensions.namespaces.insert(
                k.clone(),
                solvarium_core::SlvExtensionNamespace {
                    schema_version: 1,
                    payload: val.clone(),
                },
            );
        }
    }
    doc.envelope = Some(SourceEnvelope {
        meta: EnvelopeMeta {
            source_format: SlvFormat::Json,
            encoding: "utf-8".into(),
            origin_version: "solvarium-json".into(),
            original_filename: None,
        },
        raw_json: Some(v.clone()),
        ..SourceEnvelope::default()
    });
    Ok(doc)
}

#[cfg(test)]
mod roundtrip_parity_tests {
    use super::*;
    use solvarium_core::{decode_slv, encode_slv, project_to_day_grid_json};

    fn rich_multi_wbs_doc() -> SlvDocument {
        let mut proj = SlvProject::default();
        let d0 = days_from_civil(2026, 3, 2) * 1440;
        proj.header.id = "100".into();
        proj.header.code = "PARITY-RT".into();
        proj.header.name = "Parity Round-Trip Showcase — Café & Стройка".into();
        proj.header.plan_start_min = d0;
        proj.header.data_date_min = d0 + 10 * 1440;
        proj.header.hours_per_day = 8.0;
        proj.header
            .access_meta
            .insert("start_date_iso".into(), json!("2026-03-02"));

        let mut cal = SlvCalendar {
            id: "1".into(),
            name: "Standard 5x8 + Holidays".into(),
            is_default: true,
            ..Default::default()
        };
        cal.exceptions
            .insert(days_from_civil(2026, 3, 17), Vec::new());
        proj.calendars = vec![cal];

        proj.wbs_structures.push(SlvWbsStructure {
            id: "primary".into(),
            name: "Primary WBS".into(),
            is_primary: true,
            nodes: vec![
                SlvWbsNode {
                    id: "W1".into(),
                    code: "ENG".into(),
                    name: "Engineering".into(),
                    parent_id: None,
                    structure_id: "primary".into(),
                    sort_order: 1,
                    obs_id: None,
                },
                SlvWbsNode {
                    id: "W2".into(),
                    code: "CON".into(),
                    name: "Construction".into(),
                    parent_id: Some("W1".into()),
                    structure_id: "primary".into(),
                    sort_order: 2,
                    obs_id: None,
                },
            ],
        });

        let cstrs = [
            None,
            Some(SlvConstraintType::AsLateAsPossible),
            Some(SlvConstraintType::StartOnOrAfter),
            Some(SlvConstraintType::StartOnOrBefore),
            Some(SlvConstraintType::FinishOnOrAfter),
            Some(SlvConstraintType::FinishOnOrBefore),
            Some(SlvConstraintType::MandatoryStart),
            Some(SlvConstraintType::MandatoryFinish),
        ];

        for (i, ct) in cstrs.iter().enumerate() {
            let id = format!("T{}", i + 1);
            let mut codes = BTreeMap::new();
            codes.insert(
                "Discipline".into(),
                if i < 4 { "Civil".into() } else { "MEP".into() },
            );
            let mut act = SlvActivity {
                id: id.clone(),
                code: format!("A{:02}", i + 1),
                name: format!("Activity {} — Café", i + 1),
                kind: if i == 0 {
                    ActivityKind::StartMilestone
                } else if i == 7 {
                    ActivityKind::FinishMilestone
                } else {
                    ActivityKind::Duration
                },
                status: if i == 0 {
                    ActivityStatus::Complete
                } else if i == 1 {
                    ActivityStatus::Active
                } else {
                    ActivityStatus::NotStart
                },
                wbs_id: Some(if i < 4 { "W1".into() } else { "W2".into() }),
                calendar_id: "1".into(),
                orig_dur_min: if i == 0 || i == 7 { 0 } else { 5 * 480 },
                rem_dur_min: if i == 0 || i == 7 {
                    0
                } else if i == 1 {
                    2 * 480
                } else {
                    5 * 480
                },
                phys_pct: if i == 0 {
                    100.0
                } else if i == 1 {
                    60.0
                } else {
                    0.0
                },
                act_start_min: if i <= 1 { Some(d0 + 8 * 60) } else { None },
                act_finish_min: if i == 0 { Some(d0 + 8 * 60) } else { None },
                suspend_min: if i == 2 {
                    Some(d0 + 3 * 1440 + 8 * 60)
                } else {
                    None
                },
                resume_min: if i == 2 {
                    Some(d0 + 5 * 1440 + 8 * 60)
                } else {
                    None
                },
                primary_constraint: ct.map(|c| SlvConstraint {
                    constraint_type: c,
                    timestamp_min: if matches!(c, SlvConstraintType::AsLateAsPossible) {
                        None
                    } else {
                        Some(d0 + (i as i64 + 5) * 1440 + 8 * 60)
                    },
                }),
                codes,
                notebooks: vec![SlvNotebook {
                    topic_id: "1".into(),
                    topic_name: "Scope".into(),
                    text: format!("Detailed note for {id}"),
                }],
                ..SlvActivity::default()
            };
            if i == 2 {
                act.splittable = true;
                act.splits = vec![
                    SlvSplitSegment {
                        start_min: 0,
                        end_min: 2 * 480,
                    },
                    SlvSplitSegment {
                        start_min: 4 * 480,
                        end_min: 7 * 480,
                    },
                ];
            }
            proj.activities.push(act);
        }

        // All 4 link types with positive and negative lags
        proj.relationships = vec![
            SlvRelationship {
                id: "R1".into(),
                pred_id: "T1".into(),
                succ_id: "T2".into(),
                link_type: SlvLinkType::Fs,
                lag_min: 2 * 480,
                lag_value: 16.0,
                ..SlvRelationship::default()
            },
            SlvRelationship {
                id: "R2".into(),
                pred_id: "T2".into(),
                succ_id: "T3".into(),
                link_type: SlvLinkType::Ss,
                lag_min: 480,
                lag_value: 8.0,
                ..SlvRelationship::default()
            },
            SlvRelationship {
                id: "R3".into(),
                pred_id: "T3".into(),
                succ_id: "T4".into(),
                link_type: SlvLinkType::Ff,
                lag_min: -480,
                lag_value: -8.0,
                ..SlvRelationship::default()
            },
            SlvRelationship {
                id: "R4".into(),
                pred_id: "T4".into(),
                succ_id: "T5".into(),
                link_type: SlvLinkType::Sf,
                lag_min: 2 * 480,
                lag_value: 16.0,
                ..SlvRelationship::default()
            },
            SlvRelationship {
                id: "R5".into(),
                pred_id: "T5".into(),
                succ_id: "T6".into(),
                link_type: SlvLinkType::Fs,
                lag_min: -2 * 480,
                lag_value: -16.0,
                ..SlvRelationship::default()
            },
        ];

        proj.resources = vec![
            SlvResource {
                id: "R_CREW".into(),
                code: "CREW".into(),
                name: "Civil Crew".into(),
                kind: "RT_Labor".into(),
                max_units: 4.0,
                rate_tiers: vec![SlvRateTier {
                    effective_from_min: 0,
                    prices: [85.0, 0.0, 0.0, 0.0, 0.0],
                    overtime_factor: 1.5,
                    cost_per_use: 0.0,
                    max_units_per_hr: 4.0,
                }],
                ..SlvResource::default()
            },
            SlvResource {
                id: "R_CRANE".into(),
                code: "CRANE".into(),
                name: "Tower Crane".into(),
                kind: "RT_Equip".into(),
                max_units: 1.0,
                rate_tiers: vec![SlvRateTier {
                    effective_from_min: 0,
                    prices: [250.0, 0.0, 0.0, 0.0, 0.0],
                    overtime_factor: 1.0,
                    cost_per_use: 0.0,
                    max_units_per_hr: 1.0,
                }],
                ..SlvResource::default()
            },
        ];
        proj.assignments = vec![SlvAssignment {
            id: "TR1".into(),
            activity_id: "T2".into(),
            resource_id: "R_CREW".into(),
            target_units: 40.0,
            actual_units: 24.0,
            remaining_units: 16.0,
            target_cost: 3400.0,
            actual_cost: 2040.0,
            remaining_cost: 1360.0,
            ..SlvAssignment::default()
        }];
        proj.expenses = vec![SlvExpense {
            id: "E1".into(),
            activity_id: "T3".into(),
            cost_account_id: Some("CA-01".into()),
            name: "Concrete Supply".into(),
            accrual_type: "CL_Uniform".into(),
            budgeted_cost: 12000.0,
            actual_cost: 4000.0,
            remaining_cost: 8000.0,
            auto_compute: false,
        }];
        SlvDocument::from_project(proj, SlvFormat::Slv)
    }

    #[test]
    fn lossless_slv_roundtrip_preserves_100_percent_fields() {
        let doc = rich_multi_wbs_doc();
        let bytes = encode_slv(&doc).expect("encode slv");
        let back = decode_slv(&bytes).expect("decode slv");
        assert_eq!(back.project, doc.project);
        let dg = project_to_day_grid_json(&back.project);
        assert_eq!(dg["activities"].as_array().unwrap().len(), 8);
        assert_eq!(
            dg["calendars"][0]["nonWorkDays"].as_array().unwrap().len(),
            1
        );
        assert_eq!(dg["ext"]["F16"]["codes"]["T1"]["Discipline"], "Civil");
        assert_eq!(
            dg["ext"]["U04"]["notes"]["T1"][0]["text"],
            "Scope\nDetailed note for T1"
        );
    }

    #[test]
    fn xer_roundtrip_preserves_all_links_constraints_holidays_codes_notes_and_costs() {
        let doc = rich_multi_wbs_doc();
        let xer_text = slv_to_xer(&doc);
        let back = xer_to_slv(&xer_text, Some("rich.xer")).expect("xer_to_slv");
        assert_eq!(back.project.activities.len(), 8);
        assert_eq!(back.project.relationships.len(), 5);
        assert_eq!(back.project.relationships[2].link_type, SlvLinkType::Ff);
        assert_eq!(back.project.relationships[2].lag_min, -480);
        assert_eq!(back.project.relationships[3].link_type, SlvLinkType::Sf);
        assert_eq!(back.project.relationships[4].lag_min, -960);
        assert_eq!(
            back.project.activities[1]
                .primary_constraint
                .as_ref()
                .unwrap()
                .constraint_type,
            SlvConstraintType::AsLateAsPossible
        );
        assert_eq!(
            back.project.activities[7]
                .primary_constraint
                .as_ref()
                .unwrap()
                .constraint_type,
            SlvConstraintType::MandatoryFinish
        );
        assert_eq!(back.project.activities[1].phys_pct, 60.0);
        assert!(back.project.activities[2].suspend_min.is_some());
        assert!(back.project.activities[2].resume_min.is_some());
        assert_eq!(
            back.project.activities[0]
                .codes
                .get("Discipline")
                .map(String::as_str),
            Some("Civil")
        );
        assert_eq!(back.project.activities[0].notebooks.len(), 1);
        assert_eq!(back.project.calendars[0].exceptions.len(), 1);
        assert_eq!(back.project.resources.len(), 2);
        assert_eq!(back.project.resources[0].rate_tiers[0].prices[0], 85.0);
        assert_eq!(back.project.assignments[0].actual_cost, 2040.0);
        assert_eq!(back.project.expenses[0].budgeted_cost, 12000.0);
    }

    #[test]
    fn p6xml_roundtrip_preserves_all_link_types_negative_lags_constraints_codes_and_notes() {
        let doc = rich_multi_wbs_doc();
        let xml = slv_to_p6xml(&doc);
        assert!(xml.contains("<Type>Start to Start</Type>"));
        assert!(xml.contains("<Type>Finish to Finish</Type>"));
        assert!(xml.contains("<Type>Start to Finish</Type>"));
        let back = p6xml_to_slv(&xml, Some("rich.xml")).expect("p6xml_to_slv");
        assert_eq!(back.project.activities.len(), 8);
        assert_eq!(back.project.relationships.len(), 5);
        assert_eq!(back.project.relationships[1].link_type, SlvLinkType::Ss);
        assert_eq!(back.project.relationships[2].link_type, SlvLinkType::Ff);
        assert_eq!(back.project.relationships[2].lag_min, -480);
        assert_eq!(back.project.relationships[3].link_type, SlvLinkType::Sf);
        assert_eq!(back.project.activities[1].phys_pct, 60.0);
        assert_eq!(
            back.project.activities[6]
                .primary_constraint
                .as_ref()
                .unwrap()
                .constraint_type,
            SlvConstraintType::MandatoryStart
        );
        assert_eq!(
            back.project.activities[0]
                .codes
                .get("Discipline")
                .map(String::as_str),
            Some("Civil")
        );
        assert_eq!(
            back.project.activities[0].notebooks[0].text,
            "Detailed note for T1"
        );
        assert_eq!(back.project.calendars[0].exceptions.len(), 1);
        assert_eq!(back.project.resources.len(), 2);
        assert_eq!(back.project.assignments.len(), 1);
    }

    #[test]
    fn mspdi_roundtrip_preserves_links_negative_lags_constraints_holidays_notes_and_resources() {
        let doc = rich_multi_wbs_doc();
        let xml = slv_to_mspdi(&doc);
        let back = mspdi_to_slv(&xml, Some("rich_msp.xml")).expect("mspdi_to_slv");
        assert_eq!(back.project.activities.len(), 8);
        assert_eq!(back.project.relationships.len(), 5);
        assert_eq!(back.project.relationships[2].link_type, SlvLinkType::Ff);
        assert_eq!(back.project.relationships[2].lag_min, -480);
        assert_eq!(back.project.relationships[3].link_type, SlvLinkType::Sf);
        assert_eq!(back.project.relationships[4].lag_min, -960);
        assert_eq!(
            back.project.activities[2]
                .primary_constraint
                .as_ref()
                .unwrap()
                .constraint_type,
            SlvConstraintType::StartOnOrAfter
        );
        assert_eq!(back.project.activities[1].phys_pct, 60.0);
        assert_eq!(
            back.project.activities[0].notebooks[0].text,
            "Detailed note for T1"
        );
        assert_eq!(back.project.calendars[0].exceptions.len(), 1);
        assert_eq!(back.project.resources.len(), 2);
        assert_eq!(back.project.resources[1].kind, "RT_Equip");
        assert_eq!(back.project.resources[0].rate_tiers[0].prices[0], 85.0);
        assert_eq!(back.project.assignments.len(), 1);
    }

    #[test]
    fn xlsx_workbook_roundtrip_preserves_tasks_constraints_lags_notes_and_resources() {
        let doc = rich_multi_wbs_doc();
        let wb = slv_to_xlsx_workbook(&doc);
        let back = xlsx_workbook_to_slv(&wb);
        assert_eq!(back.project.activities.len(), 8);
        assert_eq!(back.project.relationships.len(), 5);
        assert_eq!(back.project.relationships[2].lag_min, -480);
        assert_eq!(back.project.activities[1].phys_pct, 60.0);
        assert_eq!(
            back.project.activities[4]
                .primary_constraint
                .as_ref()
                .unwrap()
                .constraint_type,
            SlvConstraintType::FinishOnOrAfter
        );
        assert_eq!(
            back.project.activities[0].notebooks[0].text,
            "Detailed note for T1"
        );
        assert_eq!(back.project.resources.len(), 2);
        assert_eq!(back.project.assignments.len(), 1);
    }
}
