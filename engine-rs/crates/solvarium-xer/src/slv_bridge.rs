//! Lossless `.xer`, P6 `.xml`, MSPDI `.xml`, `.mpp` probe, and multi-sheet `.xlsx`
//! <-> `SlvDocument` bridges (`SLV-04`, `SLV-09`).

use std::collections::{BTreeMap, HashMap};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use solvarium_core::{
    ActivityKind, ActivityStatus, EnvelopeMeta, SlvActivity, SlvAssignment, SlvCalendar,
    SlvDocument, SlvExpense, SlvFormat, SlvLinkType, SlvProject, SlvRelationship, SlvResource,
    SlvWbsNode, SlvWbsStructure, SourceEnvelope,
};

use crate::interchange::{InterchangeError, inspect_mpp_bytes, parse_xml, preserve_xml_roundtrip};
use crate::{XerDocument, XerError, XerTable, parse_xer, write_xer};

fn map_xer_task_type(raw: &str) -> ActivityKind {
    match raw {
        "TT_Mile" => ActivityKind::StartMilestone,
        "TT_FinMile" => ActivityKind::FinishMilestone,
        "TT_LOE" => ActivityKind::Loe,
        "TT_WBS" => ActivityKind::WbsSummary,
        "TT_Rsrc" => ActivityKind::ResourceDependent,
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

fn map_xer_status(raw: &str) -> ActivityStatus {
    match raw {
        "TK_Active" => ActivityStatus::Active,
        "TK_Complete" => ActivityStatus::Complete,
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

fn map_xer_link_type(raw: &str) -> SlvLinkType {
    match raw {
        "PR_SS" | "SS" => SlvLinkType::Ss,
        "PR_FF" | "FF" => SlvLinkType::Ff,
        "PR_SF" | "SF" => SlvLinkType::Sf,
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
            project.calendars.push(SlvCalendar {
                id,
                name,
                is_default,
                hours_per_day: hpd,
                ..SlvCalendar::default()
            });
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

    if let Some(rsrc_tbl) = xer.table("RSRC") {
        for r in 0..rsrc_tbl.rows.len() {
            let id = rsrc_tbl.get(r, "rsrc_id").unwrap_or("").to_owned();
            if id.is_empty() {
                continue;
            }
            let code = rsrc_tbl.get(r, "rsrc_short_name").unwrap_or(&id).to_owned();
            let name = rsrc_tbl.get(r, "rsrc_name").unwrap_or(&code).to_owned();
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
            project.assignments.push(SlvAssignment {
                id,
                activity_id,
                resource_id,
                target_units,
                actual_units,
                remaining_units,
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
    tables.push(XerTable {
        name: "PROJECT".into(),
        fields: vec!["proj_id".into(), "proj_short_name".into()],
        rows: vec![vec![proj_id.clone(), doc.project.header.code.clone()]],
    });
    tables.push(XerTable {
        name: "CALENDAR".into(),
        fields: vec![
            "clndr_id".into(),
            "clndr_name".into(),
            "default_flag".into(),
            "day_hr_cnt".into(),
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
                ]
            })
            .collect(),
    });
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
        ],
        rows: doc
            .project
            .activities
            .iter()
            .map(|a| {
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

    let xer = XerDocument {
        header: "ERMHDR\t20.12\t2026-12-17\tProject\tadmin\tSolvarium\tdbxDatabaseNoName\tProject Management\tUSD".into(),
        tables,
        eol: "\n".into(),
        has_end_marker: true,
    };
    write_xer(&xer)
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
    }
    let mut acts = Vec::new();
    root.find_all("Activity", &mut acts);
    for a in acts {
        let id = a.txt("ObjectId").to_owned();
        let code = a.txt("Id").to_owned();
        let name = a.txt("Name").to_owned();
        let dur_h = a.txt("PlannedDuration").parse::<f64>().unwrap_or(0.0);
        let rem_h = a.txt("RemainingDuration").parse::<f64>().unwrap_or(dur_h);
        project.activities.push(SlvActivity {
            id: if id.is_empty() { code.clone() } else { id },
            code,
            name,
            orig_dur_min: (dur_h * 60.0).round() as i64,
            rem_dur_min: (rem_h * 60.0).round() as i64,
            calendar_id: a.txt("CalendarObjectId").to_owned(),
            ..SlvActivity::default()
        });
    }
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
            id: format!("REL_{}", idx + 1),
            pred_id: pred,
            succ_id: succ,
            link_type: map_xer_link_type(r.txt("Type")),
            lag_value: lag_h,
            lag_min: (lag_h * 60.0).round() as i64,
            ..SlvRelationship::default()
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
    let mut xml = String::from(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<APIBusinessObjects>\n  <Project>\n",
    );
    xml.push_str(&format!(
        "    <ObjectId>{}</ObjectId>\n    <Id>{}</Id>\n    <Name>{}</Name>\n",
        escape_xml(&doc.project.header.id),
        escape_xml(&doc.project.header.code),
        escape_xml(&doc.project.header.name),
    ));
    for a in &doc.project.activities {
        xml.push_str(&format!(
            "    <Activity>\n      <ObjectId>{}</ObjectId>\n      <Id>{}</Id>\n      <Name>{}</Name>\n      <PlannedDuration>{:.2}</PlannedDuration>\n      <RemainingDuration>{:.2}</RemainingDuration>\n    </Activity>\n",
            escape_xml(&a.id),
            escape_xml(&a.code),
            escape_xml(&a.name),
            a.orig_dur_min as f64 / 60.0,
            a.rem_dur_min as f64 / 60.0,
        ));
    }
    for r in &doc.project.relationships {
        xml.push_str(&format!(
            "    <Relationship>\n      <PredecessorActivityObjectId>{}</PredecessorActivityObjectId>\n      <SuccessorActivityObjectId>{}</SuccessorActivityObjectId>\n      <Type>{}</Type>\n      <Lag>{:.2}</Lag>\n    </Relationship>\n",
            escape_xml(&r.pred_id),
            escape_xml(&r.succ_id),
            link_type_to_xer(r.link_type).trim_start_matches("PR_"),
            r.lag_min as f64 / 60.0,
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
    let mut tasks = Vec::new();
    root.find_all("Task", &mut tasks);
    for t in tasks {
        let uid = t.txt("UID").to_owned();
        if uid.is_empty() || uid == "0" {
            continue;
        }
        let name = t.txt("Name").to_owned();
        let dur_min = parse_iso_duration_min(t.txt("Duration"));
        let rem_min = if t.txt("RemainingDuration").is_empty() {
            dur_min
        } else {
            parse_iso_duration_min(t.txt("RemainingDuration"))
        };
        let is_mile = t.txt("Milestone") == "1";
        let is_summary = t.txt("Summary") == "1";
        let kind = if is_summary {
            ActivityKind::WbsSummary
        } else if is_mile {
            ActivityKind::Milestone
        } else {
            ActivityKind::Duration
        };
        project.activities.push(SlvActivity {
            id: uid.clone(),
            code: if t.txt("ID").is_empty() {
                uid.clone()
            } else {
                t.txt("ID").to_owned()
            },
            name,
            kind,
            orig_dur_min: dur_min,
            rem_dur_min: rem_min,
            calendar_id: "cal_default".into(),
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
        "  <Name>{}</Name>\n  <Tasks>\n",
        escape_xml(&doc.project.header.name)
    ));
    for (idx, a) in doc.project.activities.iter().enumerate() {
        let h = a.orig_dur_min / 60;
        let m = a.orig_dur_min % 60;
        xml.push_str(&format!(
            "    <Task>\n      <UID>{}</UID>\n      <ID>{}</ID>\n      <Name>{}</Name>\n      <Duration>PT{}H{}M0S</Duration>\n      <Milestone>{}</Milestone>\n",
            escape_xml(&a.id),
            idx + 1,
            escape_xml(&a.name),
            h,
            m,
            if matches!(
                a.kind,
                ActivityKind::Milestone
                    | ActivityKind::StartMilestone
                    | ActivityKind::FinishMilestone
            ) {
                "1"
            } else {
                "0"
            },
        ));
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
    xml.push_str("  </Tasks>\n</Project>\n");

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

/// Convert `SlvDocument` to multi-sheet `XlsxWorkbook` (`TASK`, `TASKPRED`, `TASKRSRC`, `SLV`).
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
                "orig_dur_hr".into(),
                "rem_dur_hr".into(),
                "phys_pct".into(),
            ],
            rows: doc
                .project
                .activities
                .iter()
                .map(|a| {
                    vec![
                        a.id.clone(),
                        a.code.clone(),
                        a.name.clone(),
                        a.wbs_id.clone().unwrap_or_default(),
                        format!("{:.2}", a.orig_dur_min as f64 / 60.0),
                        format!("{:.2}", a.rem_dur_min as f64 / 60.0),
                        format!("{:.2}", a.phys_pct),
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
            project.activities.push(SlvActivity {
                id,
                code,
                name: get("task_name").to_owned(),
                wbs_id: (!get("wbs_id").is_empty()).then(|| get("wbs_id").to_owned()),
                calendar_id: "cal_default".into(),
                orig_dur_min: (orig_h * 60.0).round() as i64,
                rem_dur_min: (rem_h * 60.0).round() as i64,
                phys_pct: get("phys_pct").parse::<f64>().unwrap_or(0.0),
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
    let mut num = 0i64;
    let mut total_min = 0i64;
    for ch in s.chars() {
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
    total_min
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
    if let Some(name) = v.get("name").and_then(Value::as_str) {
        project.header.name = name.to_owned();
        project.header.code = name.to_owned();
    }
    if let Some(acts) = v.get("activities").and_then(Value::as_array) {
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
            project.activities.push(SlvActivity {
                id: id.clone(),
                code: id,
                name,
                orig_dur_min: (dur_d * 480.0).round() as i64,
                rem_dur_min: (dur_d * 480.0).round() as i64,
                calendar_id: a
                    .get("cal")
                    .and_then(Value::as_str)
                    .unwrap_or("cal_default")
                    .to_owned(),
                ..SlvActivity::default()
            });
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
                            succ_id: a
                                .get("id")
                                .and_then(Value::as_str)
                                .map_or_else(|| format!("A{}", idx + 1), str::to_owned),
                            link_type: map_xer_link_type(
                                p.get("type").and_then(Value::as_str).unwrap_or("FS"),
                            ),
                            lag_min: (lag_d * 480.0).round() as i64,
                            lag_value: lag_d * 8.0,
                            ..SlvRelationship::default()
                        });
                    }
                }
            }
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
