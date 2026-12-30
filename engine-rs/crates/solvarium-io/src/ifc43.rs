//! Schema-valid IFC 4.3 (`IFC4X3_ADD2`) STEP Part 21 schedule export and import adapter.
//!
//! Emits and parses:
//! - `IFCPROJECT` + `IFCUNITASSIGNMENT` + `IFCSIUNIT`
//! - `IFCWORKPLAN` + `IFCWORKSCHEDULE` (`IFCRELDECLARES` / `IFCRELAGGREGATES`)
//! - `IFCWORKCALENDAR` + `IFCWORKTIME` + `IFCRECURRENCEPATTERN` + `IFCTIMEPERIOD`
//! - `IFCTASK` + `IFCTASKTIME` (durations, dates, milestones, actuals, completion, remaining)
//! - `IFCRELNESTS` (multi-level WBS summary hierarchy)
//! - `IFCRELSEQUENCE` + `IFCLAGTIME` (`FS`/`SS`/`FF`/`SF` + positive/negative lags)
//! - `IFCRELASSIGNSTOCONTROL` (schedule root tasks & calendar assignment)

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};

use crate::date::{add_civil_days, civil_diff, parse_iso_prefix_days};

const IFC_GUID_CHARS: &[u8; 64] =
    b"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$";

fn default_hours_per_day() -> f64 {
    8.0
}

fn default_start_iso() -> String {
    "2026-01-05".to_string()
}

fn default_work_days() -> [bool; 7] {
    [false, true, true, true, true, true, false]
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IfcCalendarDef {
    pub id: String,
    pub name: String,
    /// Sun = 0 .. Sat = 6.
    #[serde(default = "default_work_days")]
    pub work_days: [bool; 7],
    #[serde(default = "default_hours_per_day")]
    pub hours_per_day: f64,
    #[serde(default)]
    pub holidays: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IfcPred {
    pub id: String,
    #[serde(rename = "type", default = "default_fs")]
    pub link_type: String,
    #[serde(default)]
    pub lag: i64,
}

fn default_fs() -> String {
    "FS".to_string()
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IfcTaskRecord {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub wbs: String,
    #[serde(default)]
    pub dur: i64,
    #[serde(default)]
    pub is_milestone: bool,
    #[serde(default)]
    pub pct: Option<f64>,
    #[serde(default)]
    pub status: Option<String>,
    #[serde(default)]
    pub cal: Option<String>,
    #[serde(default)]
    pub start_iso: Option<String>,
    #[serde(default)]
    pub finish_iso: Option<String>,
    #[serde(default)]
    pub recorded_start: Option<String>,
    #[serde(default)]
    pub recorded_finish: Option<String>,
    #[serde(default)]
    pub actual_start: Option<String>,
    #[serde(default)]
    pub actual_finish: Option<String>,
    #[serde(default)]
    pub rem_dur: Option<i64>,
    #[serde(default)]
    pub critical: Option<bool>,
    #[serde(default)]
    pub total_float: Option<i64>,
    #[serde(default)]
    pub free_float: Option<i64>,
    #[serde(default)]
    pub cstr_type: Option<String>,
    #[serde(default)]
    pub cstr_date: Option<String>,
    #[serde(default)]
    pub baseline_start: Option<String>,
    #[serde(default)]
    pub baseline_finish: Option<String>,
    #[serde(default)]
    pub suspend_iso: Option<String>,
    #[serde(default)]
    pub resume_iso: Option<String>,
    #[serde(default)]
    pub note: Option<String>,
    #[serde(default)]
    pub codes: BTreeMap<String, String>,
    #[serde(default)]
    pub preds: Vec<IfcPred>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IfcScheduleInput {
    #[serde(default)]
    pub project_name: String,
    #[serde(default)]
    pub project_code: String,
    #[serde(default = "default_start_iso")]
    pub start_iso: String,
    #[serde(default)]
    pub data_date_iso: Option<String>,
    #[serde(default = "default_hours_per_day")]
    pub hours_per_day: f64,
    #[serde(default)]
    pub default_cal: Option<String>,
    #[serde(default)]
    pub calendars: Vec<IfcCalendarDef>,
    #[serde(default)]
    pub activities: Vec<IfcTaskRecord>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IfcWriteResult {
    pub ok: bool,
    pub schema: String,
    pub ifc: String,
    pub entity_count: usize,
    pub task_count: usize,
    pub wbs_count: usize,
    pub rel_count: usize,
    pub calendar_count: usize,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IfcReadResult {
    pub ok: bool,
    pub schema: String,
    pub project_name: String,
    pub project_code: String,
    pub start_iso: String,
    pub data_date_iso: Option<String>,
    pub hours_per_day: f64,
    pub calendars: Vec<IfcCalendarDef>,
    pub activities: Vec<IfcTaskRecord>,
    pub wbs_nodes: Vec<String>,
    pub warnings: Vec<String>,
    pub errors: Vec<String>,
}

/// Deterministic 22-character IFC base64 GlobalId from a stable key (FNV-1a 128-bit).
pub(crate) fn deterministic_ifc_guid(tag: &str) -> String {
    let mut h1: u64 = 0xcbf2_9ce4_8422_2325;
    let mut h2: u64 = 0x8422_2325_cbf2_9ce4;
    for (i, b) in tag.bytes().enumerate() {
        h1 ^= u64::from(b);
        h1 = h1.wrapping_mul(0x0000_0100_0000_01b3);
        h2 ^= u64::from(b).wrapping_add(i as u64);
        h2 = h2.wrapping_mul(0x0000_0100_0000_01b3);
    }
    let val: u128 = (u128::from(h1) << 64) | u128::from(h2);
    let mut out = [b'0'; 22];
    out[0] = IFC_GUID_CHARS[((val >> 126) & 0x03) as usize];
    for (idx, slot) in out.iter_mut().enumerate().skip(1) {
        let shift = 126 - idx * 6;
        *slot = IFC_GUID_CHARS[((val >> shift) & 0x3f) as usize];
    }
    String::from_utf8_lossy(&out).into_owned()
}

pub(crate) fn step_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    out.push('\'');
    for ch in s.chars() {
        match ch {
            '\'' => out.push_str("''"),
            '\\' => out.push_str("\\\\"),
            '\n' | '\r' | '\t' => out.push(' '),
            c if c.is_ascii() && (c as u32) >= 0x20 => out.push(c),
            c => {
                let code = c as u32;
                if code <= 0xFFFF {
                    out.push_str(&format!("\\X2\\{:04X}\\X0\\", code));
                } else {
                    out.push_str(&format!("\\X4\\{:08X}\\X0\\", code));
                }
            }
        }
    }
    out.push('\'');
    out
}

fn step_opt_str(s: Option<&str>) -> String {
    match s {
        Some(v) if !v.trim().is_empty() => step_escape(v.trim()),
        _ => "$".to_string(),
    }
}

fn step_iso_datetime(iso: Option<&str>, end_of_day: bool) -> String {
    let Some(raw) = iso.map(str::trim).filter(|v| !v.is_empty()) else {
        return "$".to_string();
    };
    if raw.len() >= 19 && raw.as_bytes().get(10) == Some(&b'T') {
        return step_escape(&raw[..19]);
    }
    if parse_iso_prefix_days(raw).is_some()
        && let Some(date_part) = raw.get(0..10)
    {
        let suffix = if end_of_day { "T17:00:00" } else { "T08:00:00" };
        return step_escape(&format!("{date_part}{suffix}"));
    }
    "$".to_string()
}

fn format_ifc_duration_days(days: i64, hours_per_day: f64) -> String {
    let hpd = if hours_per_day.is_finite() && hours_per_day > 0.0 {
        hours_per_day
    } else {
        8.0
    };
    if days == 0 {
        return "PT0H".to_string();
    }
    let sign = if days < 0 { "-" } else { "" };
    let abs_d = days.unsigned_abs();
    let total_h = (abs_d as f64) * hpd;
    let rounded = total_h.round();
    if (total_h - rounded).abs() < 1e-6 {
        format!("{sign}PT{}H", rounded as u64)
    } else {
        format!("{sign}P{abs_d}D")
    }
}

fn step_seq_enum(link_type: &str) -> &'static str {
    match link_type.trim().to_ascii_uppercase().as_str() {
        "SS" | "START_START" => ".START_START.",
        "FF" | "FINISH_FINISH" => ".FINISH_FINISH.",
        "SF" | "START_FINISH" => ".START_FINISH.",
        _ => ".FINISH_START.",
    }
}

fn seq_enum_to_short(token: &str) -> &'static str {
    match token.trim().trim_matches('.').to_ascii_uppercase().as_str() {
        "START_START" | "SS" => "SS",
        "FINISH_FINISH" | "FF" => "FF",
        "START_FINISH" | "SF" => "SF",
        _ => "FS",
    }
}

struct StepWriter {
    next_id: usize,
    lines: Vec<String>,
}

impl StepWriter {
    fn new() -> Self {
        Self {
            next_id: 1,
            lines: Vec::with_capacity(256),
        }
    }

    fn emit(&mut self, body: String) -> usize {
        let id = self.next_id;
        self.next_id += 1;
        self.lines.push(format!("#{id}={body};"));
        id
    }
}

/// Export a Solvarium schedule into a schema-valid IFC 4.3 (`IFC4X3_ADD2`) STEP `.ifc` file.
pub fn write_ifc43_schedule(input: &IfcScheduleInput) -> IfcWriteResult {
    let mut warnings = Vec::new();
    let mut w = StepWriter::new();

    let proj_name = if input.project_name.trim().is_empty() {
        "Solvarium Schedule"
    } else {
        input.project_name.trim()
    };
    let proj_code = if input.project_code.trim().is_empty() {
        "SOLV-4D"
    } else {
        input.project_code.trim()
    };
    let start_iso = if parse_iso_prefix_days(&input.start_iso).is_some() {
        input.start_iso.get(0..10).unwrap_or("2026-01-05")
    } else {
        "2026-01-05"
    };
    let hpd = if input.hours_per_day.is_finite() && input.hours_per_day > 0.0 {
        input.hours_per_day
    } else {
        8.0
    };

    let person_id = w.emit("IFCPERSON($,'Solvarium','Planner',$,$,$,$,$)".to_string());
    let org_id =
        w.emit("IFCORGANIZATION($,'Solvarium','Solvarium Scheduling Engine',$,$)".to_string());
    let po_id = w.emit(format!(
        "IFCPERSONANDORGANIZATION(#{person_id},#{org_id},$)"
    ));
    let app_id = w.emit(format!(
        "IFCAPPLICATION(#{org_id},'1.4','Solvarium','SOLVARIUM')"
    ));
    let owner_id = w.emit(format!(
        "IFCOWNERHISTORY(#{po_id},#{app_id},$,.NOCHANGE.,$,$,$,0)"
    ));

    let time_unit_id = w.emit("IFCSIUNIT(*,.TIMEUNIT.,$,.SECOND.)".to_string());
    let unit_assign_id = w.emit(format!("IFCUNITASSIGNMENT((#{time_unit_id}))"));

    let proj_guid = deterministic_ifc_guid(&format!("PROJECT:{proj_code}:{proj_name}"));
    let proj_desc = format!("HPD:{hpd}");
    let proj_id = w.emit(format!(
        "IFCPROJECT({},#{owner_id},{name},{desc},$,$,$,$,#{unit_assign_id})",
        step_escape(&proj_guid),
        name = step_escape(proj_name),
        desc = step_escape(&proj_desc),
    ));

    let wp_guid = deterministic_ifc_guid(&format!("WORKPLAN:{proj_code}"));
    let creation_dt = format!("{start_iso}T08:00:00");
    let wp_id = w.emit(format!(
        "IFCWORKPLAN({},#{owner_id},{name},$,$,{ident},{cdate},$,'4D Schedule',$,$,{start},$,.PLANNED.)",
        step_escape(&wp_guid),
        name = step_escape(&format!("{proj_name} Work Plan")),
        ident = step_escape(proj_code),
        cdate = step_escape(&creation_dt),
        start = step_escape(&creation_dt),
    ));

    let mut min_start: Option<String> = None;
    let mut max_finish: Option<String> = None;
    for a in &input.activities {
        let s = a.start_iso.as_deref().or(a.recorded_start.as_deref());
        let f = a.finish_iso.as_deref().or(a.recorded_finish.as_deref());
        if let Some(sv) = s
            && parse_iso_prefix_days(sv).is_some()
        {
            let d = sv.get(0..10).unwrap_or(start_iso).to_string();
            if min_start.as_deref().is_none_or(|cur| d.as_str() < cur) {
                min_start = Some(d);
            }
        }
        if let Some(fv) = f
            && parse_iso_prefix_days(fv).is_some()
        {
            let d = fv.get(0..10).unwrap_or(start_iso).to_string();
            if max_finish.as_deref().is_none_or(|cur| d.as_str() > cur) {
                max_finish = Some(d);
            }
        }
    }
    let sched_start = min_start.as_deref().unwrap_or(start_iso);
    let sched_finish_step = step_iso_datetime(max_finish.as_deref(), true);
    let dd_purpose = match input.data_date_iso.as_deref() {
        Some(dd) if parse_iso_prefix_days(dd).is_some() => {
            format!("DATA_DATE:{}", dd.get(0..10).unwrap_or(start_iso))
        }
        _ => "PLANNED_SCHEDULE".to_string(),
    };

    let ws_guid = deterministic_ifc_guid(&format!("WORKSCHEDULE:{proj_code}"));
    let ws_id = w.emit(format!(
        "IFCWORKSCHEDULE({},#{owner_id},{name},$,$,{ident},{cdate},$,{purpose},$,$,{start},{finish},.PLANNED.)",
        step_escape(&ws_guid),
        name = step_escape(proj_name),
        ident = step_escape(proj_code),
        cdate = step_escape(&creation_dt),
        purpose = step_escape(&dd_purpose),
        start = step_escape(&format!("{sched_start}T08:00:00")),
        finish = sched_finish_step,
    ));

    let decl_wp_guid = deterministic_ifc_guid(&format!("RELDECL:WP:{proj_code}"));
    w.emit(format!(
        "IFCRELDECLARES({},#{owner_id},'ProjectWorkPlan',$,#{proj_id},(#{wp_id}))",
        step_escape(&decl_wp_guid)
    ));
    let agg_ws_guid = deterministic_ifc_guid(&format!("RELAGG:WS:{proj_code}"));
    w.emit(format!(
        "IFCRELAGGREGATES({},#{owner_id},'WorkPlanSchedule',$,#{wp_id},(#{ws_id}))",
        step_escape(&agg_ws_guid)
    ));

    // Calendars (IFCWORKCALENDAR + IFCWORKTIME + IFCRECURRENCEPATTERN + IFCTIMEPERIOD)
    let cals: Vec<IfcCalendarDef> = if input.calendars.is_empty() {
        vec![IfcCalendarDef {
            id: input
                .default_cal
                .clone()
                .unwrap_or_else(|| "wd5".to_string()),
            name: "Standard 5-Day".to_string(),
            work_days: default_work_days(),
            hours_per_day: hpd,
            holidays: Vec::new(),
        }]
    } else {
        input.calendars.clone()
    };

    let mut cal_entity_by_id: BTreeMap<String, usize> = BTreeMap::new();
    for cal in &cals {
        let cal_hpd = if cal.hours_per_day.is_finite() && cal.hours_per_day > 0.0 {
            cal.hours_per_day
        } else {
            hpd
        };
        let end_hour = (8 + cal_hpd.round() as u32).min(23);
        let tp_id = w.emit(format!("IFCTIMEPERIOD('08:00:00','{:02}:00:00')", end_hour));
        // IFC WeekdayComponent: 1=Mon..7=Sun. Our work_days: 0=Sun, 1=Mon..6=Sat.
        let mut wd_nums: Vec<String> = Vec::new();
        for mon_idx in 1..=7 {
            let sun0 = if mon_idx == 7 { 0 } else { mon_idx };
            if cal.work_days[sun0] {
                wd_nums.push(mon_idx.to_string());
            }
        }
        if wd_nums.is_empty() {
            wd_nums.push("1".to_string());
        }
        let rec_id = w.emit(format!(
            "IFCRECURRENCEPATTERN(.WEEKLY.,$,({}),$,$,1,$,(#{tp_id}))",
            wd_nums.join(",")
        ));
        let wt_id = w.emit(format!(
            "IFCWORKTIME({},.USERDEFINED.,'WORKWEEK',#{rec_id},$,$)",
            step_escape(&format!("{} Working", cal.name))
        ));

        let mut exc_ids: Vec<String> = Vec::new();
        for hol in &cal.holidays {
            if let Some(d_str) = hol.get(0..10)
                && parse_iso_prefix_days(d_str).is_some()
            {
                let e_id = w.emit(format!(
                    "IFCWORKTIME('Holiday',.USERDEFINED.,'HOLIDAY',$,{d},{d})",
                    d = step_escape(d_str)
                ));
                exc_ids.push(format!("#{e_id}"));
            }
        }
        let exc_part = if exc_ids.is_empty() {
            "$".to_string()
        } else {
            format!("({})", exc_ids.join(","))
        };
        let cal_guid = deterministic_ifc_guid(&format!("CAL:{}", cal.id));
        let cal_ent = w.emit(format!(
            "IFCWORKCALENDAR({},#{owner_id},{name},{desc},$,{ident},(#{wt_id}),{exc_part},.FIRSTSHIFT.)",
            step_escape(&cal_guid),
            name = step_escape(&cal.name),
            desc = step_escape(&format!("HPD:{cal_hpd}")),
            ident = step_escape(&cal.id),
        ));
        cal_entity_by_id.insert(cal.id.clone(), cal_ent);
    }
    if !cal_entity_by_id.is_empty() {
        let cal_refs: Vec<String> = cal_entity_by_id
            .values()
            .map(|id| format!("#{id}"))
            .collect();
        let decl_cal_guid = deterministic_ifc_guid(&format!("RELDECL:CALS:{proj_code}"));
        w.emit(format!(
            "IFCRELDECLARES({},#{owner_id},'ProjectCalendars',$,#{proj_id},({}))",
            step_escape(&decl_cal_guid),
            cal_refs.join(",")
        ));
    }

    // Collect WBS hierarchy prefixes (supports `.` or `/` delimited paths).
    let mut wbs_paths: BTreeSet<String> = BTreeSet::new();
    for a in &input.activities {
        let clean = normalize_wbs_path(&a.wbs);
        if !clean.is_empty() {
            let parts: Vec<&str> = clean.split('/').collect();
            for depth in 1..=parts.len() {
                wbs_paths.insert(parts[..depth].join("/"));
            }
        }
    }

    let mut wbs_entity_by_path: BTreeMap<String, usize> = BTreeMap::new();
    let mut wbs_children: BTreeMap<String, Vec<usize>> = BTreeMap::new();
    let mut root_tasks: Vec<usize> = Vec::new();

    for path in &wbs_paths {
        let leaf_label = path.rsplit('/').next().unwrap_or(path.as_str());
        let wbs_guid = deterministic_ifc_guid(&format!("WBS:{path}"));
        let ent = w.emit(format!(
            "IFCTASK({},#{owner_id},{name},'WBS_SUMMARY','WBS',{ident},$,$,$,.F.,$,$,.NOTDEFINED.)",
            step_escape(&wbs_guid),
            name = step_escape(leaf_label),
            ident = step_escape(path),
        ));
        wbs_entity_by_path.insert(path.clone(), ent);
        if let Some((parent, _)) = path.rsplit_once('/') {
            wbs_children
                .entry(parent.to_string())
                .or_default()
                .push(ent);
        } else {
            root_tasks.push(ent);
        }
    }

    // Leaf tasks + IfcTaskTime
    let mut task_entity_by_id: BTreeMap<String, usize> = BTreeMap::new();
    let mut cal_to_tasks: BTreeMap<usize, Vec<usize>> = BTreeMap::new();

    for a in &input.activities {
        let is_ms = a.is_milestone || a.dur == 0;
        let dur_days = if is_ms { 0 } else { a.dur.max(0) };
        let dur_str = format_ifc_duration_days(dur_days, hpd);
        let sched_s = a.start_iso.as_deref().or(a.recorded_start.as_deref());
        let sched_f = a.finish_iso.as_deref().or(a.recorded_finish.as_deref());
        let rem_str = match a.rem_dur {
            Some(rd) => step_escape(&format_ifc_duration_days(rd.max(0), hpd)),
            None => "$".to_string(),
        };
        let tf_str = match a.total_float {
            Some(tf) => step_escape(&format_ifc_duration_days(tf, hpd)),
            None => "$".to_string(),
        };
        let ff_str = match a.free_float {
            Some(ff) => step_escape(&format_ifc_duration_days(ff, hpd)),
            None => "$".to_string(),
        };
        let crit_str = match a.critical {
            Some(true) => ".T.",
            Some(false) => ".F.",
            None => "$",
        };
        let comp_str = match a.pct {
            Some(p) if p.is_finite() => {
                let ratio = (p / 100.0).clamp(0.0, 1.0);
                format!("{ratio:.4}")
            }
            _ => "$".to_string(),
        };
        let tt_id = w.emit(format!(
            "IFCTASKTIME($,.USERDEFINED.,$,.WORKTIME.,{dur},{ss},{sf},{ss},{sf},$,$,{ff},{tf},{crit},$,$,{as_dt},{af_dt},{rem},{comp})",
            dur = step_escape(&dur_str),
            ss = step_iso_datetime(sched_s, false),
            sf = step_iso_datetime(sched_f, !is_ms),
            ff = ff_str,
            tf = tf_str,
            crit = crit_str,
            as_dt = step_iso_datetime(a.actual_start.as_deref(), false),
            af_dt = step_iso_datetime(a.actual_finish.as_deref(), true),
            rem = rem_str,
            comp = comp_str,
        ));

        let clean_wbs = normalize_wbs_path(&a.wbs);
        let task_guid = deterministic_ifc_guid(&format!("TASK:{}", a.id));
        let status_step = step_opt_str(a.status.as_deref());
        let ms_step = if is_ms { ".T." } else { ".F." };
        let desc_step = if clean_wbs.is_empty() {
            "$".to_string()
        } else {
            step_escape(&format!("WBS:{clean_wbs}"))
        };
        let t_id = w.emit(format!(
            "IFCTASK({},#{owner_id},{name},{desc},$,{ident},$,{status},$,{ms},$,#{tt_id},.CONSTRUCTION.)",
            step_escape(&task_guid),
            name = step_escape(&a.name),
            desc = desc_step,
            ident = step_escape(&a.id),
            status = status_step,
            ms = ms_step,
        ));
        task_entity_by_id.insert(a.id.clone(), t_id);

        if !clean_wbs.is_empty() && wbs_entity_by_path.contains_key(&clean_wbs) {
            wbs_children.entry(clean_wbs).or_default().push(t_id);
        } else {
            root_tasks.push(t_id);
        }

        if let Some(cal_key) = a.cal.as_deref().or(input.default_cal.as_deref())
            && let Some(&cal_ent) = cal_entity_by_id.get(cal_key)
        {
            cal_to_tasks.entry(cal_ent).or_default().push(t_id);
        }

        // Emit schema-valid IFCPROPERTYSET for task constraints, baseline dates, splits, notes, and codes
        let mut prop_ids: Vec<String> = Vec::new();
        let mut add_prop = |pname: &str, pval: &str| {
            let pid = w.emit(format!(
                "IFCPROPERTYSINGLEVALUE({},$,IFCTEXT({}),$)",
                step_escape(pname),
                step_escape(pval),
            ));
            prop_ids.push(format!("#{pid}"));
        };
        if let Some(ct) = a.cstr_type.as_deref().filter(|s| !s.trim().is_empty()) {
            add_prop("ConstraintType", ct.trim());
        }
        if let Some(cd) = a.cstr_date.as_deref().filter(|s| !s.trim().is_empty()) {
            add_prop("ConstraintDate", cd.trim());
        }
        if let Some(bs) = a.baseline_start.as_deref().filter(|s| !s.trim().is_empty()) {
            add_prop("BaselineStart", bs.trim());
        }
        if let Some(bf) = a
            .baseline_finish
            .as_deref()
            .filter(|s| !s.trim().is_empty())
        {
            add_prop("BaselineFinish", bf.trim());
        }
        if let Some(sus) = a.suspend_iso.as_deref().filter(|s| !s.trim().is_empty()) {
            add_prop("SuspendDate", sus.trim());
        }
        if let Some(res) = a.resume_iso.as_deref().filter(|s| !s.trim().is_empty()) {
            add_prop("ResumeDate", res.trim());
        }
        if let Some(note) = a.note.as_deref().filter(|s| !s.trim().is_empty()) {
            add_prop("Note", note.trim());
        }
        for (ck, cv) in &a.codes {
            if !ck.trim().is_empty() && !cv.trim().is_empty() {
                add_prop(&format!("Code:{ck}"), cv.trim());
            }
        }
        if !prop_ids.is_empty() {
            let pset_guid = deterministic_ifc_guid(&format!("PSET:META:{}", a.id));
            let pset_id = w.emit(format!(
                "IFCPROPERTYSET({},#{owner_id},'Pset_SolvariumTaskMeta',$,({}))",
                step_escape(&pset_guid),
                prop_ids.join(",")
            ));
            let rel_guid = deterministic_ifc_guid(&format!("RELPROP:META:{}", a.id));
            w.emit(format!(
                "IFCRELDEFINESBYPROPERTIES({},#{owner_id},'TaskMetaProperties',$,(#{t_id}),#{pset_id})",
                step_escape(&rel_guid),
            ));
        }
    }

    // Emit IFCRELNESTS for each WBS summary task
    for (path, children) in &wbs_children {
        if let Some(&parent_ent) = wbs_entity_by_path.get(path)
            && !children.is_empty()
        {
            let refs: Vec<String> = children.iter().map(|c| format!("#{c}")).collect();
            let nest_guid = deterministic_ifc_guid(&format!("NEST:{path}"));
            w.emit(format!(
                "IFCRELNESTS({},#{owner_id},'WBS',$,#{parent_ent},({}))",
                step_escape(&nest_guid),
                refs.join(",")
            ));
        }
    }

    // Assign root tasks (top-level WBS summaries + ungrouped leaf tasks) to IFCWORKSCHEDULE
    if !root_tasks.is_empty() {
        let refs: Vec<String> = root_tasks.iter().map(|r| format!("#{r}")).collect();
        let ctrl_guid = deterministic_ifc_guid(&format!("CTRL:WS:{proj_code}"));
        w.emit(format!(
            "IFCRELASSIGNSTOCONTROL({},#{owner_id},'WorkScheduleTasks',$,({}),$,#{ws_id})",
            step_escape(&ctrl_guid),
            refs.join(",")
        ));
    }

    // Assign tasks to their IFCWORKCALENDAR via IFCRELASSIGNSTOCONTROL
    for (cal_ent, tasks) in &cal_to_tasks {
        if !tasks.is_empty() {
            let refs: Vec<String> = tasks.iter().map(|t| format!("#{t}")).collect();
            let cal_ctrl_guid = deterministic_ifc_guid(&format!("CTRL:CAL:{cal_ent}"));
            w.emit(format!(
                "IFCRELASSIGNSTOCONTROL({},#{owner_id},'CalendarAssignment',$,({}),$,#{cal_ent})",
                step_escape(&cal_ctrl_guid),
                refs.join(",")
            ));
        }
    }

    // Emit IFCRELSEQUENCE + IFCLAGTIME for every predecessor relationship
    let mut rel_count = 0usize;
    for a in &input.activities {
        let Some(&succ_ent) = task_entity_by_id.get(&a.id) else {
            continue;
        };
        for pred in &a.preds {
            let Some(&pred_ent) = task_entity_by_id.get(&pred.id) else {
                warnings.push(format!(
                    "Predecessor '{}' of task '{}' not found; relationship omitted.",
                    pred.id, a.id
                ));
                continue;
            };
            let lag_step = if pred.lag != 0 {
                let lag_dur = format_ifc_duration_days(pred.lag, hpd);
                let lag_id = w.emit(format!(
                    "IFCLAGTIME($,.USERDEFINED.,$,IFCDURATION({}),.WORKTIME.)",
                    step_escape(&lag_dur)
                ));
                format!("#{lag_id}")
            } else {
                "$".to_string()
            };
            let seq_enum = step_seq_enum(&pred.link_type);
            let seq_guid = deterministic_ifc_guid(&format!(
                "SEQ:{}:{}:{}:{}",
                pred.id, a.id, pred.link_type, pred.lag
            ));
            w.emit(format!(
                "IFCRELSEQUENCE({},#{owner_id},$,$,#{pred_ent},#{succ_ent},{lag_step},{seq_enum},$)",
                step_escape(&seq_guid)
            ));
            rel_count += 1;
        }
    }

    let mut out = String::with_capacity(w.lines.len() * 96 + 512);
    out.push_str("ISO-10303-21;\nHEADER;\n");
    out.push_str(
        "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]','Solvarium 4D Schedule'),'2;1');\n",
    );
    out.push_str(&format!(
        "FILE_NAME({},{},('Solvarium'),('Solvarium Scheduling Engine'),'Solvarium Rust IFC4X3_ADD2','Solvarium','');\n",
        step_escape(&format!("{proj_code}.ifc")),
        step_escape(&creation_dt),
    ));
    out.push_str("FILE_SCHEMA(('IFC4X3_ADD2'));\n");
    out.push_str("ENDSEC;\nDATA;\n");
    for line in &w.lines {
        out.push_str(line);
        out.push('\n');
    }
    out.push_str("ENDSEC;\nEND-ISO-10303-21;\n");

    IfcWriteResult {
        ok: true,
        schema: "IFC4X3_ADD2".to_string(),
        ifc: out,
        entity_count: w.lines.len(),
        task_count: input.activities.len(),
        wbs_count: wbs_paths.len(),
        rel_count,
        calendar_count: cal_entity_by_id.len(),
        warnings,
    }
}

fn normalize_wbs_path(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    trimmed
        .split(['/', '\\'])
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("/")
}

// ============================================================================
// STEP Part 21 Parser for IFC 4.3 Schedules
// ============================================================================

#[derive(Debug, Clone)]
enum StepVal {
    Null,
    Derived,
    Ref(usize),
    Str(String),
    Enum(String),
    Number(f64),
    Typed(Box<StepVal>),
    List(Vec<StepVal>),
}

impl StepVal {
    fn as_str(&self) -> Option<&str> {
        match self {
            Self::Str(s) => Some(s.as_str()),
            Self::Typed(inner) => inner.as_str(),
            _ => None,
        }
    }

    fn as_ref(&self) -> Option<usize> {
        match self {
            Self::Ref(id) => Some(*id),
            _ => None,
        }
    }

    fn as_enum(&self) -> Option<&str> {
        match self {
            Self::Enum(s) => Some(s.as_str()),
            _ => None,
        }
    }

    fn as_f64(&self) -> Option<f64> {
        match self {
            Self::Number(n) => Some(*n),
            Self::Typed(inner) => inner.as_f64(),
            _ => None,
        }
    }

    fn as_bool(&self) -> Option<bool> {
        match self {
            Self::Enum(s) if s.eq_ignore_ascii_case("T") || s.eq_ignore_ascii_case("TRUE") => {
                Some(true)
            }
            Self::Enum(s) if s.eq_ignore_ascii_case("F") || s.eq_ignore_ascii_case("FALSE") => {
                Some(false)
            }
            _ => None,
        }
    }

    fn as_refs(&self) -> Vec<usize> {
        match self {
            Self::List(items) => items.iter().filter_map(Self::as_ref).collect(),
            _ => Vec::new(),
        }
    }
}

#[derive(Debug, Clone)]
struct StepEntity {
    kind: String,
    args: Vec<StepVal>,
}

pub(crate) fn strip_step_comments(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = String::with_capacity(input.len());
    let mut i = 0;
    let mut in_str = false;
    while i < bytes.len() {
        if in_str {
            let b = bytes[i];
            if b == b'\'' {
                out.push('\'');
                i += 1;
                if i < bytes.len() && bytes[i] == b'\'' {
                    out.push('\'');
                    i += 1;
                } else {
                    in_str = false;
                }
            } else {
                let ch = input[i..].chars().next().unwrap_or(' ');
                out.push(ch);
                i += ch.len_utf8();
            }
            continue;
        }
        if bytes[i] == b'\'' {
            in_str = true;
            out.push('\'');
            i += 1;
        } else if bytes.get(i..i + 2) == Some(b"/*") {
            i += 2;
            while i + 1 < bytes.len() && &bytes[i..i + 2] != b"*/" {
                i += 1;
            }
            i = (i + 2).min(bytes.len());
        } else {
            let ch = input[i..].chars().next().unwrap_or(' ');
            out.push(ch);
            i += ch.len_utf8();
        }
    }
    out
}

pub(crate) fn decode_step_string(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let bytes = raw.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes.get(i..i + 4) == Some(b"\\X2\\")
            && let Some(end_rel) = raw[i + 4..].find("\\X0\\")
        {
            let hex = &raw[i + 4..i + 4 + end_rel];
            let mut k = 0;
            while k + 4 <= hex.len() {
                if let Some(seg) = hex.get(k..k + 4)
                    && let Ok(code) = u32::from_str_radix(seg, 16)
                    && let Some(ch) = char::from_u32(code)
                {
                    out.push(ch);
                }
                k += 4;
            }
            i = i + 4 + end_rel + 4;
            continue;
        }
        if bytes.get(i..i + 4) == Some(b"\\X4\\")
            && let Some(end_rel) = raw[i + 4..].find("\\X0\\")
        {
            let hex = &raw[i + 4..i + 4 + end_rel];
            let mut k = 0;
            while k + 8 <= hex.len() {
                if let Some(seg) = hex.get(k..k + 8)
                    && let Ok(code) = u32::from_str_radix(seg, 16)
                    && let Some(ch) = char::from_u32(code)
                {
                    out.push(ch);
                }
                k += 8;
            }
            i = i + 4 + end_rel + 4;
            continue;
        }
        if bytes.get(i..i + 2) == Some(b"\\\\") {
            out.push('\\');
            i += 2;
            continue;
        }
        let ch = raw[i..].chars().next().unwrap_or(' ');
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

struct ArgParser<'a> {
    s: &'a str,
    b: &'a [u8],
    i: usize,
}

impl<'a> ArgParser<'a> {
    fn new(s: &'a str) -> Self {
        Self {
            s,
            b: s.as_bytes(),
            i: 0,
        }
    }

    fn skip_ws(&mut self) {
        while self.i < self.b.len() && self.b[self.i].is_ascii_whitespace() {
            self.i += 1;
        }
    }

    fn parse_list(&mut self) -> Vec<StepVal> {
        let mut items = Vec::new();
        self.skip_ws();
        if self.b.get(self.i) == Some(&b'(') {
            self.i += 1;
        }
        loop {
            self.skip_ws();
            if self.i >= self.b.len() {
                break;
            }
            if self.b[self.i] == b')' {
                self.i += 1;
                break;
            }
            items.push(self.parse_val());
            self.skip_ws();
            if self.b.get(self.i) == Some(&b',') {
                self.i += 1;
            } else if self.b.get(self.i) == Some(&b')') {
                self.i += 1;
                break;
            } else {
                break;
            }
        }
        items
    }

    fn parse_val(&mut self) -> StepVal {
        self.skip_ws();
        let Some(&c) = self.b.get(self.i) else {
            return StepVal::Null;
        };
        match c {
            b'$' => {
                self.i += 1;
                StepVal::Null
            }
            b'*' => {
                self.i += 1;
                StepVal::Derived
            }
            b'(' => StepVal::List(self.parse_list()),
            b'#' => {
                self.i += 1;
                let start = self.i;
                while self.i < self.b.len() && self.b[self.i].is_ascii_digit() {
                    self.i += 1;
                }
                let id = self.s[start..self.i].parse::<usize>().unwrap_or(0);
                StepVal::Ref(id)
            }
            b'\'' => {
                self.i += 1;
                let mut raw = String::new();
                while self.i < self.b.len() {
                    if self.b[self.i] == b'\'' {
                        self.i += 1;
                        if self.b.get(self.i) == Some(&b'\'') {
                            raw.push('\'');
                            self.i += 1;
                        } else {
                            break;
                        }
                    } else {
                        let ch = self.s[self.i..].chars().next().unwrap_or(' ');
                        raw.push(ch);
                        self.i += ch.len_utf8();
                    }
                }
                StepVal::Str(decode_step_string(&raw))
            }
            b'.' => {
                self.i += 1;
                let start = self.i;
                while self.i < self.b.len() && self.b[self.i] != b'.' {
                    self.i += 1;
                }
                let name = self.s[start..self.i].to_string();
                if self.b.get(self.i) == Some(&b'.') {
                    self.i += 1;
                }
                StepVal::Enum(name)
            }
            b'-' | b'+' | b'0'..=b'9' => {
                let start = self.i;
                while self.i < self.b.len() {
                    let ch = self.b[self.i];
                    if ch.is_ascii_digit() || matches!(ch, b'.' | b'+' | b'-' | b'e' | b'E') {
                        self.i += 1;
                    } else {
                        break;
                    }
                }
                let num = self.s[start..self.i].parse::<f64>().unwrap_or(0.0);
                StepVal::Number(num)
            }
            _ => {
                let start = self.i;
                while self.i < self.b.len()
                    && (self.b[self.i].is_ascii_alphanumeric() || self.b[self.i] == b'_')
                {
                    self.i += 1;
                }
                let ident = self.s[start..self.i].to_ascii_uppercase();
                self.skip_ws();
                if self.b.get(self.i) == Some(&b'(') {
                    let mut inner = self.parse_list();
                    let val = if inner.len() == 1 {
                        inner.remove(0)
                    } else {
                        StepVal::List(inner)
                    };
                    StepVal::Typed(Box::new(val))
                } else {
                    StepVal::Enum(ident)
                }
            }
        }
    }
}

pub(crate) fn split_step_statements(data_section: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let bytes = data_section.as_bytes();
    let mut i = 0;
    let mut in_str = false;
    while i < bytes.len() {
        let b = bytes[i];
        if in_str {
            if b == b'\'' {
                cur.push('\'');
                i += 1;
                if bytes.get(i) == Some(&b'\'') {
                    cur.push('\'');
                    i += 1;
                } else {
                    in_str = false;
                }
            } else {
                let ch = data_section[i..].chars().next().unwrap_or(' ');
                cur.push(ch);
                i += ch.len_utf8();
            }
            continue;
        }
        if b == b'\'' {
            in_str = true;
            cur.push('\'');
            i += 1;
        } else if b == b';' {
            let trimmed = cur.trim();
            if !trimmed.is_empty() {
                out.push(trimmed.to_string());
            }
            cur.clear();
            i += 1;
        } else {
            let ch = data_section[i..].chars().next().unwrap_or(' ');
            cur.push(ch);
            i += ch.len_utf8();
        }
    }
    out
}

fn parse_ifc_duration_to_days(raw: &str, hpd: f64) -> Option<i64> {
    let s = raw.trim();
    if s.is_empty() {
        return None;
    }
    let (neg, rest) = if let Some(r) = s.strip_prefix('-') {
        (true, r)
    } else if let Some(r) = s.strip_prefix('+') {
        (false, r)
    } else {
        (false, s)
    };
    let body = rest.strip_prefix('P')?;
    let (date_part, time_part) = match body.split_once('T') {
        Some((d, t)) => (d, t),
        None => (body, ""),
    };
    let mut total_days = 0.0f64;
    let mut num_buf = String::new();
    for ch in date_part.chars() {
        if ch.is_ascii_digit() || ch == '.' {
            num_buf.push(ch);
        } else {
            let v = num_buf.parse::<f64>().unwrap_or(0.0);
            num_buf.clear();
            match ch {
                'W' => total_days += v * 7.0,
                'D' => total_days += v,
                'M' => total_days += v * 30.0,
                'Y' => total_days += v * 365.0,
                _ => {}
            }
        }
    }
    let mut total_hours = 0.0f64;
    num_buf.clear();
    for ch in time_part.chars() {
        if ch.is_ascii_digit() || ch == '.' {
            num_buf.push(ch);
        } else {
            let v = num_buf.parse::<f64>().unwrap_or(0.0);
            num_buf.clear();
            match ch {
                'H' => total_hours += v,
                'M' => total_hours += v / 60.0,
                'S' => total_hours += v / 3600.0,
                _ => {}
            }
        }
    }
    let denom = if hpd.is_finite() && hpd > 0.0 {
        hpd
    } else {
        8.0
    };
    let days = (total_days + total_hours / denom).round() as i64;
    Some(if neg { -days } else { days })
}

pub(crate) fn extract_schema(clean: &str) -> String {
    if let Some(pos) = clean.find("FILE_SCHEMA")
        && let Some(open) = clean[pos..].find('(')
    {
        let mut p = ArgParser::new(&clean[pos + open..]);
        let vals = p.parse_list();
        if let Some(StepVal::List(inner)) = vals.first()
            && let Some(s) = inner.first().and_then(StepVal::as_str)
        {
            return s.to_string();
        }
    }
    String::new()
}

fn iso_date_only(s: Option<&str>) -> Option<String> {
    let raw = s?.trim();
    if parse_iso_prefix_days(raw).is_some() {
        raw.get(0..10).map(str::to_string)
    } else {
        None
    }
}

fn parse_hpd_hint(s: Option<&str>) -> Option<f64> {
    let raw = s?;
    let pos = raw.find("HPD:")?;
    let rest = &raw[pos + 4..];
    let tok: String = rest
        .chars()
        .take_while(|c| c.is_ascii_digit() || *c == '.')
        .collect();
    let val = tok.parse::<f64>().ok()?;
    (val.is_finite() && val > 0.0 && val <= 24.0).then_some(val)
}

/// Parse an IFC 4.3 (or IFC 4) STEP `.ifc` file into a Solvarium schedule structure.
pub fn parse_ifc43_schedule(ifc_text: &str) -> IfcReadResult {
    let mut warnings = Vec::new();
    let mut errors = Vec::new();

    let clean = strip_step_comments(ifc_text.trim_start_matches('\u{FEFF}'));
    if !clean.contains("ISO-10303-21") {
        errors.push("Not a valid STEP Part 21 IFC file (missing ISO-10303-21 header).".to_string());
        return IfcReadResult {
            ok: false,
            schema: String::new(),
            project_name: String::new(),
            project_code: String::new(),
            start_iso: default_start_iso(),
            data_date_iso: None,
            hours_per_day: 8.0,
            calendars: Vec::new(),
            activities: Vec::new(),
            wbs_nodes: Vec::new(),
            warnings,
            errors,
        };
    }

    let schema = extract_schema(&clean);
    if schema.is_empty() {
        warnings.push("FILE_SCHEMA missing; assuming IFC4X3_ADD2.".to_string());
    } else if !schema.to_ascii_uppercase().starts_with("IFC4") {
        warnings.push(format!(
            "Schema '{schema}' is older than IFC4X3_ADD2; schedule entities parsed on best-effort basis."
        ));
    }

    let data_start = match clean.find("DATA;") {
        Some(pos) => pos + 5,
        None => {
            errors.push("IFC file has no DATA; section.".to_string());
            return IfcReadResult {
                ok: false,
                schema,
                project_name: String::new(),
                project_code: String::new(),
                start_iso: default_start_iso(),
                data_date_iso: None,
                hours_per_day: 8.0,
                calendars: Vec::new(),
                activities: Vec::new(),
                wbs_nodes: Vec::new(),
                warnings,
                errors,
            };
        }
    };
    let data_end = clean[data_start..]
        .find("ENDSEC;")
        .map_or(clean.len(), |r| data_start + r);
    let data_slice = &clean[data_start..data_end];

    let mut entities: BTreeMap<usize, StepEntity> = BTreeMap::new();
    let mut entity_order: Vec<usize> = Vec::new();
    for stmt in split_step_statements(data_slice) {
        let Some(rest) = stmt.strip_prefix('#') else {
            continue;
        };
        let Some((id_str, rhs)) = rest.split_once('=') else {
            continue;
        };
        let Ok(id) = id_str.trim().parse::<usize>() else {
            continue;
        };
        let rhs = rhs.trim();
        let Some(open) = rhs.find('(') else {
            continue;
        };
        let kind = rhs[..open].trim().to_ascii_uppercase();
        let mut parser = ArgParser::new(&rhs[open..]);
        let args = parser.parse_list();
        entities.insert(id, StepEntity { kind, args });
        entity_order.push(id);
    }

    let mut project_name = String::new();
    let mut project_code = String::new();
    let mut start_iso: Option<String> = None;
    let mut data_date_iso: Option<String> = None;
    let mut hours_per_day = 8.0f64;

    for &id in &entity_order {
        let Some(ent) = entities.get(&id) else {
            continue;
        };
        match ent.kind.as_str() {
            "IFCPROJECT" => {
                if project_name.is_empty()
                    && let Some(n) = ent.args.get(2).and_then(StepVal::as_str)
                {
                    project_name = n.to_string();
                }
                if let Some(h) = parse_hpd_hint(ent.args.get(3).and_then(StepVal::as_str)) {
                    hours_per_day = h;
                }
            }
            "IFCWORKSCHEDULE" => {
                if let Some(n) = ent.args.get(2).and_then(StepVal::as_str)
                    && !n.trim().is_empty()
                {
                    project_name = n.to_string();
                }
                if let Some(code) = ent.args.get(5).and_then(StepVal::as_str)
                    && !code.trim().is_empty()
                {
                    project_code = code.to_string();
                }
                if let Some(purpose) = ent.args.get(8).and_then(StepVal::as_str)
                    && let Some(dd) = purpose.strip_prefix("DATA_DATE:")
                    && let Some(iso) = iso_date_only(Some(dd))
                {
                    data_date_iso = Some(iso);
                }
                if let Some(st) = iso_date_only(ent.args.get(11).and_then(StepVal::as_str)) {
                    start_iso = Some(st);
                }
            }
            _ => {}
        }
    }

    // Parse IFCWORKCALENDAR entities
    let mut calendars: Vec<IfcCalendarDef> = Vec::new();
    let mut cal_id_by_ent: BTreeMap<usize, String> = BTreeMap::new();
    for &id in &entity_order {
        let Some(ent) = entities.get(&id) else {
            continue;
        };
        if ent.kind != "IFCWORKCALENDAR" {
            continue;
        }
        let name = ent
            .args
            .get(2)
            .and_then(StepVal::as_str)
            .unwrap_or("Standard")
            .to_string();
        let cal_hpd =
            parse_hpd_hint(ent.args.get(3).and_then(StepVal::as_str)).unwrap_or(hours_per_day);
        let cal_key = ent
            .args
            .get(5)
            .and_then(StepVal::as_str)
            .filter(|s| !s.trim().is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| format!("cal_{id}"));

        let mut work_days = [false; 7];
        let mut saw_work_pattern = false;
        if let Some(wt_refs) = ent.args.get(6).map(StepVal::as_refs) {
            for wt_id in wt_refs {
                if let Some(wt) = entities.get(&wt_id)
                    && let Some(rec_id) = wt.args.get(3).and_then(StepVal::as_ref)
                    && let Some(rec) = entities.get(&rec_id)
                    && let Some(StepVal::List(wds)) = rec.args.get(2)
                {
                    for v in wds {
                        if let Some(n) = v.as_f64() {
                            let ni = n.round() as i64;
                            if (1..=7).contains(&ni) {
                                let sun0 = if ni == 7 { 0 } else { ni as usize };
                                work_days[sun0] = true;
                                saw_work_pattern = true;
                            }
                        }
                    }
                }
            }
        }
        if !saw_work_pattern {
            work_days = default_work_days();
        }

        let mut holidays = Vec::new();
        if let Some(ex_refs) = ent.args.get(7).map(StepVal::as_refs) {
            for ex_id in ex_refs {
                if let Some(ex) = entities.get(&ex_id)
                    && let Some(iso) = iso_date_only(ex.args.get(4).and_then(StepVal::as_str))
                {
                    holidays.push(iso);
                }
            }
        }

        cal_id_by_ent.insert(id, cal_key.clone());
        calendars.push(IfcCalendarDef {
            id: cal_key,
            name,
            work_days,
            hours_per_day: cal_hpd,
            holidays,
        });
    }

    // Build parent map from IFCRELNESTS and calendar assignment map from IFCRELASSIGNSTOCONTROL
    let mut parent_of: BTreeMap<usize, usize> = BTreeMap::new();
    let mut parent_task_set: BTreeSet<usize> = BTreeSet::new();
    let mut cal_of_task: BTreeMap<usize, String> = BTreeMap::new();

    for &id in &entity_order {
        let Some(ent) = entities.get(&id) else {
            continue;
        };
        if ent.kind == "IFCRELNESTS"
            && let Some(parent_id) = ent.args.get(4).and_then(StepVal::as_ref)
            && let Some(children) = ent.args.get(5).map(StepVal::as_refs)
        {
            if entities
                .get(&parent_id)
                .is_some_and(|e| e.kind == "IFCTASK")
            {
                parent_task_set.insert(parent_id);
            }
            for child in children {
                parent_of.insert(child, parent_id);
            }
        } else if ent.kind == "IFCRELASSIGNSTOCONTROL"
            && let Some(ctrl_id) = ent.args.get(6).and_then(StepVal::as_ref)
            && let Some(cal_key) = cal_id_by_ent.get(&ctrl_id)
            && let Some(objs) = ent.args.get(4).map(StepVal::as_refs)
        {
            for obj_id in objs {
                cal_of_task.insert(obj_id, cal_key.clone());
            }
        }
    }

    // Collect IFCTASK entities; separate summary WBS nodes from leaf tasks
    let mut task_ent_to_code: BTreeMap<usize, String> = BTreeMap::new();
    let mut wbs_nodes: Vec<String> = Vec::new();
    let mut leaf_task_ents: Vec<usize> = Vec::new();

    for &id in &entity_order {
        let Some(ent) = entities.get(&id) else {
            continue;
        };
        if ent.kind != "IFCTASK" {
            continue;
        }
        let obj_type = ent.args.get(4).and_then(StepVal::as_str).unwrap_or("");
        let desc = ent.args.get(3).and_then(StepVal::as_str).unwrap_or("");
        let is_summary = parent_task_set.contains(&id)
            || obj_type.eq_ignore_ascii_case("WBS")
            || desc == "WBS_SUMMARY";
        if is_summary {
            let label = ent
                .args
                .get(5)
                .and_then(StepVal::as_str)
                .or_else(|| ent.args.get(2).and_then(StepVal::as_str))
                .unwrap_or("")
                .to_string();
            if !label.is_empty() {
                wbs_nodes.push(label);
            }
        } else {
            let code = ent
                .args
                .get(5)
                .and_then(StepVal::as_str)
                .filter(|s| !s.trim().is_empty())
                .map(str::to_string)
                .unwrap_or_else(|| format!("T{id}"));
            task_ent_to_code.insert(id, code);
            leaf_task_ents.push(id);
        }
    }

    // Reconstruct predecessor map from IFCRELSEQUENCE
    let mut preds_by_succ_ent: BTreeMap<usize, Vec<IfcPred>> = BTreeMap::new();
    for &id in &entity_order {
        let Some(ent) = entities.get(&id) else {
            continue;
        };
        if ent.kind != "IFCRELSEQUENCE" {
            continue;
        }
        let Some(pred_ent) = ent.args.get(4).and_then(StepVal::as_ref) else {
            continue;
        };
        let Some(succ_ent) = ent.args.get(5).and_then(StepVal::as_ref) else {
            continue;
        };
        let Some(pred_code) = task_ent_to_code.get(&pred_ent) else {
            continue;
        };
        let link_type = ent
            .args
            .get(7)
            .and_then(StepVal::as_enum)
            .map(seq_enum_to_short)
            .unwrap_or("FS")
            .to_string();
        let mut lag = 0i64;
        if let Some(lag_ent) = ent.args.get(6).and_then(StepVal::as_ref)
            && let Some(le) = entities.get(&lag_ent)
            && le.kind == "IFCLAGTIME"
            && let Some(dur_raw) = le.args.get(3).and_then(StepVal::as_str)
            && let Some(d) = parse_ifc_duration_to_days(dur_raw, hours_per_day)
        {
            lag = d;
        }
        preds_by_succ_ent
            .entry(succ_ent)
            .or_default()
            .push(IfcPred {
                id: pred_code.clone(),
                link_type,
                lag,
            });
    }

    // Reconstruct task property sets (constraints, baseline dates, splits, notes, activity codes)
    let mut task_props: BTreeMap<usize, BTreeMap<String, String>> = BTreeMap::new();
    for &id in &entity_order {
        let Some(ent) = entities.get(&id) else {
            continue;
        };
        if ent.kind != "IFCRELDEFINESBYPROPERTIES" {
            continue;
        }
        let Some(pset_id) = ent.args.get(5).and_then(StepVal::as_ref) else {
            continue;
        };
        let Some(pset) = entities.get(&pset_id) else {
            continue;
        };
        if pset.kind != "IFCPROPERTYSET" {
            continue;
        }
        let mut kv: BTreeMap<String, String> = BTreeMap::new();
        if let Some(prop_refs) = pset.args.get(4) {
            for pid in prop_refs.as_refs() {
                if let Some(pe) = entities.get(&pid)
                    && pe.kind == "IFCPROPERTYSINGLEVALUE"
                    && let Some(pname) = pe.args.first().and_then(StepVal::as_str)
                    && let Some(pval) = pe.args.get(2).and_then(StepVal::as_str)
                {
                    kv.insert(pname.to_string(), pval.to_string());
                }
            }
        }
        if kv.is_empty() {
            continue;
        }
        if let Some(rel_objs) = ent.args.get(4) {
            for oid in rel_objs.as_refs() {
                task_props.entry(oid).or_default().extend(kv.clone());
            }
        }
    }

    // Build leaf activities
    let mut activities: Vec<IfcTaskRecord> = Vec::with_capacity(leaf_task_ents.len());
    let mut earliest_task_start: Option<String> = None;

    for t_ent in leaf_task_ents {
        let Some(ent) = entities.get(&t_ent) else {
            continue;
        };
        let code = task_ent_to_code
            .get(&t_ent)
            .cloned()
            .unwrap_or_else(|| format!("T{t_ent}"));
        let name = ent
            .args
            .get(2)
            .and_then(StepVal::as_str)
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(&code)
            .to_string();
        let status = ent
            .args
            .get(7)
            .and_then(StepVal::as_str)
            .filter(|s| !s.trim().is_empty())
            .map(str::to_string);
        let is_milestone = ent.args.get(9).and_then(StepVal::as_bool).unwrap_or(false);

        // Derive WBS path from ancestor IFCTASK chain via IFCRELNESTS (fallback to Description "WBS:...")
        let mut wbs_chain: Vec<String> = Vec::new();
        let mut cur = t_ent;
        let mut guard = 0usize;
        while let Some(&p_ent) = parent_of.get(&cur) {
            guard += 1;
            if guard > 32 {
                break;
            }
            if let Some(pe) = entities.get(&p_ent)
                && pe.kind == "IFCTASK"
            {
                let lbl = pe
                    .args
                    .get(2)
                    .and_then(StepVal::as_str)
                    .or_else(|| pe.args.get(5).and_then(StepVal::as_str))
                    .unwrap_or("")
                    .trim();
                if !lbl.is_empty() {
                    wbs_chain.push(lbl.to_string());
                }
                cur = p_ent;
            } else {
                break;
            }
        }
        wbs_chain.reverse();
        let wbs = if !wbs_chain.is_empty() {
            wbs_chain.join("/")
        } else if let Some(desc) = ent.args.get(3).and_then(StepVal::as_str)
            && let Some(stripped) = desc.strip_prefix("WBS:")
        {
            normalize_wbs_path(stripped)
        } else {
            String::new()
        };

        // Read IFCTASKTIME
        let mut dur: i64 = if is_milestone { 0 } else { 1 };
        let mut rec_start: Option<String> = None;
        let mut rec_finish: Option<String> = None;
        let mut act_start: Option<String> = None;
        let mut act_finish: Option<String> = None;
        let mut rem_dur: Option<i64> = None;
        let mut pct: Option<f64> = None;
        let mut total_float: Option<i64> = None;
        let mut free_float: Option<i64> = None;
        let mut critical: Option<bool> = None;

        if let Some(tt_id) = ent.args.get(11).and_then(StepVal::as_ref)
            && let Some(tt) = entities.get(&tt_id)
            && tt.kind == "IFCTASKTIME"
        {
            if let Some(d_str) = tt.args.get(4).and_then(StepVal::as_str)
                && let Some(d) = parse_ifc_duration_to_days(d_str, hours_per_day)
            {
                dur = if is_milestone { 0 } else { d.max(0) };
            }
            rec_start = iso_date_only(tt.args.get(5).and_then(StepVal::as_str))
                .or_else(|| iso_date_only(tt.args.get(7).and_then(StepVal::as_str)));
            rec_finish = iso_date_only(tt.args.get(6).and_then(StepVal::as_str))
                .or_else(|| iso_date_only(tt.args.get(8).and_then(StepVal::as_str)));
            if let Some(ff_str) = tt.args.get(11).and_then(StepVal::as_str) {
                free_float = parse_ifc_duration_to_days(ff_str, hours_per_day);
            }
            if let Some(tf_str) = tt.args.get(12).and_then(StepVal::as_str) {
                total_float = parse_ifc_duration_to_days(tf_str, hours_per_day);
            }
            critical = tt.args.get(13).and_then(StepVal::as_bool);
            act_start = iso_date_only(tt.args.get(16).and_then(StepVal::as_str));
            act_finish = iso_date_only(tt.args.get(17).and_then(StepVal::as_str));
            if let Some(rem_str) = tt.args.get(18).and_then(StepVal::as_str) {
                rem_dur = parse_ifc_duration_to_days(rem_str, hours_per_day).map(|d| d.max(0));
            }
            if let Some(comp) = tt.args.get(19).and_then(StepVal::as_f64) {
                let normalized = if comp <= 1.0 { comp * 100.0 } else { comp };
                pct = Some((normalized * 100.0).round() / 100.0);
            }
            if !is_milestone
                && tt.args.get(4).and_then(StepVal::as_str).is_none()
                && let (Some(rs), Some(rf)) = (rec_start.as_deref(), rec_finish.as_deref())
            {
                dur = (civil_diff(rs, rf) + 1).max(1);
            }
        }

        if let Some(ref rs) = rec_start
            && earliest_task_start
                .as_deref()
                .is_none_or(|cur| rs.as_str() < cur)
        {
            earliest_task_start = Some(rs.clone());
        }

        let props_map = task_props.remove(&t_ent).unwrap_or_default();
        let mut codes = BTreeMap::new();
        for (pk, pv) in &props_map {
            if let Some(ck) = pk.strip_prefix("Code:") {
                codes.insert(ck.to_string(), pv.clone());
            }
        }

        activities.push(IfcTaskRecord {
            id: code,
            name,
            wbs,
            dur,
            is_milestone: is_milestone || dur == 0,
            pct,
            status,
            cal: cal_of_task.get(&t_ent).cloned(),
            start_iso: rec_start.clone(),
            finish_iso: rec_finish.clone(),
            recorded_start: rec_start,
            recorded_finish: rec_finish,
            actual_start: act_start,
            actual_finish: act_finish,
            rem_dur,
            critical,
            total_float,
            free_float,
            cstr_type: props_map.get("ConstraintType").cloned(),
            cstr_date: props_map.get("ConstraintDate").cloned(),
            baseline_start: props_map.get("BaselineStart").cloned(),
            baseline_finish: props_map.get("BaselineFinish").cloned(),
            suspend_iso: props_map.get("SuspendDate").cloned(),
            resume_iso: props_map.get("ResumeDate").cloned(),
            note: props_map.get("Note").cloned(),
            codes,
            preds: preds_by_succ_ent.remove(&t_ent).unwrap_or_default(),
        });
    }

    if activities.is_empty() {
        errors.push("No IfcTask schedule activities found in IFC file.".to_string());
    }

    let resolved_start = start_iso
        .or(earliest_task_start)
        .unwrap_or_else(default_start_iso);

    // Ensure every activity without explicit start/finish still has deterministic bounds if needed
    for a in &mut activities {
        if let (Some(rs), None) = (a.recorded_start.as_deref(), a.recorded_finish.as_deref()) {
            let fin = if a.is_milestone || a.dur <= 0 {
                rs.to_string()
            } else {
                add_civil_days(rs, a.dur - 1)
            };
            a.recorded_finish = Some(fin.clone());
            a.finish_iso = Some(fin);
        }
    }

    IfcReadResult {
        ok: errors.is_empty(),
        schema: if schema.is_empty() {
            "IFC4X3_ADD2".to_string()
        } else {
            schema
        },
        project_name: if project_name.is_empty() {
            "Imported IFC Schedule".to_string()
        } else {
            project_name
        },
        project_code,
        start_iso: resolved_start,
        data_date_iso,
        hours_per_day,
        calendars,
        activities,
        wbs_nodes,
        warnings,
        errors,
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::*;

    fn sample_schedule() -> IfcScheduleInput {
        IfcScheduleInput {
            project_name: "Offshore Jacket 4D".to_string(),
            project_code: "JKT-4D".to_string(),
            start_iso: "2026-06-01".to_string(),
            data_date_iso: Some("2026-06-08".to_string()),
            hours_per_day: 8.0,
            default_cal: Some("wd5".to_string()),
            calendars: vec![
                IfcCalendarDef {
                    id: "wd5".to_string(),
                    name: "Standard 5-Day".to_string(),
                    work_days: [false, true, true, true, true, true, false],
                    hours_per_day: 8.0,
                    holidays: vec!["2026-06-15".to_string()],
                },
                IfcCalendarDef {
                    id: "all7".to_string(),
                    name: "Offshore 7-Day".to_string(),
                    work_days: [true, true, true, true, true, true, true],
                    hours_per_day: 12.0,
                    holidays: vec![],
                },
            ],
            activities: vec![
                IfcTaskRecord {
                    id: "M01".to_string(),
                    name: "Contract Award".to_string(),
                    wbs: "1/1.1".to_string(),
                    dur: 0,
                    is_milestone: true,
                    pct: Some(100.0),
                    status: Some("Complete".to_string()),
                    cal: Some("wd5".to_string()),
                    start_iso: Some("2026-06-01".to_string()),
                    finish_iso: Some("2026-06-01".to_string()),
                    recorded_start: Some("2026-06-01".to_string()),
                    recorded_finish: Some("2026-06-01".to_string()),
                    actual_start: Some("2026-06-01".to_string()),
                    actual_finish: Some("2026-06-01".to_string()),
                    rem_dur: Some(0),
                    critical: Some(true),
                    total_float: Some(0),
                    free_float: Some(0),
                    preds: vec![],
                    ..Default::default()
                },
                IfcTaskRecord {
                    id: "A10".to_string(),
                    name: "Steel Cut & Roll's Shop".to_string(),
                    wbs: "1/1.1".to_string(),
                    dur: 5,
                    is_milestone: false,
                    pct: Some(60.0),
                    status: Some("In Progress".to_string()),
                    cal: Some("wd5".to_string()),
                    start_iso: Some("2026-06-01".to_string()),
                    finish_iso: Some("2026-06-05".to_string()),
                    recorded_start: Some("2026-06-01".to_string()),
                    recorded_finish: Some("2026-06-05".to_string()),
                    actual_start: Some("2026-06-01".to_string()),
                    actual_finish: None,
                    rem_dur: Some(2),
                    critical: Some(true),
                    total_float: Some(0),
                    free_float: Some(0),
                    cstr_type: Some("SNET".to_string()),
                    cstr_date: Some("2026-06-01".to_string()),
                    baseline_start: Some("2026-06-01".to_string()),
                    baseline_finish: Some("2026-06-05".to_string()),
                    note: Some("Shop drawing approved".to_string()),
                    codes: BTreeMap::from([("Discipline".to_string(), "Structural".to_string())]),
                    preds: vec![IfcPred {
                        id: "M01".to_string(),
                        link_type: "FS".to_string(),
                        lag: 0,
                    }],
                    ..Default::default()
                },
                IfcTaskRecord {
                    id: "A20".to_string(),
                    name: "Jacket Welding".to_string(),
                    wbs: "1/1.2".to_string(),
                    dur: 8,
                    is_milestone: false,
                    pct: Some(0.0),
                    status: Some("Not Started".to_string()),
                    cal: Some("all7".to_string()),
                    start_iso: Some("2026-06-03".to_string()),
                    finish_iso: Some("2026-06-10".to_string()),
                    recorded_start: Some("2026-06-03".to_string()),
                    recorded_finish: Some("2026-06-10".to_string()),
                    actual_start: None,
                    actual_finish: None,
                    rem_dur: Some(8),
                    critical: Some(false),
                    total_float: Some(3),
                    free_float: Some(1),
                    suspend_iso: Some("2026-06-05".to_string()),
                    resume_iso: Some("2026-06-07".to_string()),
                    preds: vec![
                        IfcPred {
                            id: "A10".to_string(),
                            link_type: "SS".to_string(),
                            lag: 2,
                        },
                        IfcPred {
                            id: "A10".to_string(),
                            link_type: "FF".to_string(),
                            lag: -1,
                        },
                    ],
                    ..Default::default()
                },
                IfcTaskRecord {
                    id: "A30".to_string(),
                    name: "Loadout & Sailaway".to_string(),
                    wbs: "2".to_string(),
                    dur: 3,
                    is_milestone: false,
                    pct: Some(0.0),
                    status: Some("Not Started".to_string()),
                    cal: Some("all7".to_string()),
                    start_iso: Some("2026-06-11".to_string()),
                    finish_iso: Some("2026-06-13".to_string()),
                    recorded_start: Some("2026-06-11".to_string()),
                    recorded_finish: Some("2026-06-13".to_string()),
                    actual_start: None,
                    actual_finish: None,
                    rem_dur: Some(3),
                    critical: Some(true),
                    total_float: Some(0),
                    free_float: Some(0),
                    preds: vec![IfcPred {
                        id: "A20".to_string(),
                        link_type: "SF".to_string(),
                        lag: 4,
                    }],
                    ..Default::default()
                },
            ],
        }
    }

    #[test]
    fn ifc43_export_schema_entities_and_lossless_roundtrip() {
        let input = sample_schedule();
        let written = write_ifc43_schedule(&input);
        assert!(written.ok);
        assert_eq!(written.schema, "IFC4X3_ADD2");
        assert_eq!(written.task_count, 4);
        assert_eq!(written.wbs_count, 4); // 1, 1/1.1, 1/1.2, 2
        assert_eq!(written.rel_count, 4);
        assert_eq!(written.calendar_count, 2);
        assert!(written.warnings.is_empty());

        assert!(written.ifc.contains("FILE_SCHEMA(('IFC4X3_ADD2'));"));
        assert!(written.ifc.contains("IFCPROJECT("));
        assert!(written.ifc.contains("IFCWORKPLAN("));
        assert!(written.ifc.contains("IFCWORKSCHEDULE("));
        assert!(written.ifc.contains("IFCWORKCALENDAR("));
        assert!(written.ifc.contains("IFCTASK("));
        assert!(written.ifc.contains("IFCTASKTIME("));
        assert!(written.ifc.contains("IFCRELSEQUENCE("));
        assert!(written.ifc.contains("IFCRELNESTS("));
        assert!(written.ifc.contains(".FINISH_START."));
        assert!(written.ifc.contains(".START_START."));
        assert!(written.ifc.contains(".FINISH_FINISH."));
        assert!(written.ifc.contains(".START_FINISH."));

        let parsed = parse_ifc43_schedule(&written.ifc);
        assert!(parsed.ok, "errors: {:?}", parsed.errors);
        assert_eq!(parsed.schema, "IFC4X3_ADD2");
        assert_eq!(parsed.project_name, "Offshore Jacket 4D");
        assert_eq!(parsed.project_code, "JKT-4D");
        assert_eq!(parsed.start_iso, "2026-06-01");
        assert_eq!(parsed.data_date_iso.as_deref(), Some("2026-06-08"));
        assert_eq!(parsed.calendars.len(), 2);
        assert_eq!(parsed.calendars[0].id, "wd5");
        assert_eq!(parsed.calendars[0].holidays, vec!["2026-06-15".to_string()]);
        assert_eq!(parsed.calendars[1].work_days, [true; 7]);

        assert_eq!(parsed.activities.len(), 4);

        let m01 = &parsed.activities[0];
        assert_eq!(m01.id, "M01");
        assert!(m01.is_milestone);
        assert_eq!(m01.dur, 0);
        assert_eq!(m01.wbs, "1/1.1");
        assert_eq!(m01.pct, Some(100.0));
        assert_eq!(m01.actual_start.as_deref(), Some("2026-06-01"));
        assert_eq!(m01.actual_finish.as_deref(), Some("2026-06-01"));

        let a10 = &parsed.activities[1];
        assert_eq!(a10.id, "A10");
        assert_eq!(a10.name, "Steel Cut & Roll's Shop");
        assert_eq!(a10.dur, 5);
        assert_eq!(a10.wbs, "1/1.1");
        assert_eq!(a10.pct, Some(60.0));
        assert_eq!(a10.rem_dur, Some(2));
        assert_eq!(a10.cal.as_deref(), Some("wd5"));
        assert_eq!(a10.recorded_start.as_deref(), Some("2026-06-01"));
        assert_eq!(a10.recorded_finish.as_deref(), Some("2026-06-05"));
        assert_eq!(a10.preds.len(), 1);
        assert_eq!(a10.preds[0].id, "M01");
        assert_eq!(a10.preds[0].link_type, "FS");
        assert_eq!(a10.preds[0].lag, 0);
        assert_eq!(a10.cstr_type.as_deref(), Some("SNET"));
        assert_eq!(a10.cstr_date.as_deref(), Some("2026-06-01"));
        assert_eq!(a10.baseline_start.as_deref(), Some("2026-06-01"));
        assert_eq!(a10.baseline_finish.as_deref(), Some("2026-06-05"));
        assert_eq!(a10.note.as_deref(), Some("Shop drawing approved"));
        assert_eq!(
            a10.codes.get("Discipline").map(String::as_str),
            Some("Structural")
        );

        let a20 = &parsed.activities[2];
        assert_eq!(a20.suspend_iso.as_deref(), Some("2026-06-05"));
        assert_eq!(a20.resume_iso.as_deref(), Some("2026-06-07"));
        assert_eq!(a20.id, "A20");
        assert_eq!(a20.dur, 8);
        assert_eq!(a20.wbs, "1/1.2");
        assert_eq!(a20.cal.as_deref(), Some("all7"));
        assert_eq!(a20.total_float, Some(3));
        assert_eq!(a20.free_float, Some(1));
        assert_eq!(a20.critical, Some(false));
        assert_eq!(a20.preds.len(), 2);
        assert_eq!(a20.preds[0].link_type, "SS");
        assert_eq!(a20.preds[0].lag, 2);
        assert_eq!(a20.preds[1].link_type, "FF");
        assert_eq!(a20.preds[1].lag, -1);

        let a30 = &parsed.activities[3];
        assert_eq!(a30.id, "A30");
        assert_eq!(a30.wbs, "2");
        assert_eq!(a30.preds.len(), 1);
        assert_eq!(a30.preds[0].link_type, "SF");
        assert_eq!(a30.preds[0].lag, 4);
    }

    #[test]
    fn ifc43_rejects_non_step_and_empty_tasks() {
        let bad = parse_ifc43_schedule("not an ifc file");
        assert!(!bad.ok);
        assert!(!bad.errors.is_empty());

        let empty = parse_ifc43_schedule(
            "ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4X3_ADD2'));\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n",
        );
        assert!(!empty.ok);
        assert!(empty.activities.is_empty());
    }
}
