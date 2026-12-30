//! Engine projection adapters (`SLV-01`, Architecture Section 3.3).
//!
//! Projects a canonical `SlvDocument` / `SlvProject` into the exact JSON/struct payloads
//! consumed by every Solvarium Rust engine (`solvarium-cpm`, `solvarium-airl`,
//! `solvarium-rcpsp`, `solvarium-opt`, `solvarium-fuse`, `solvarium-fields`,
//! `solvarium-rule-priority`) with zero parallel crates.

use std::collections::BTreeMap;

use serde_json::{Value, json};

use crate::slv_domains::SlvDocument;
use crate::slv_ir::{
    ActivityKind, ActivityStatus, SlvConstraint, SlvConstraintType, SlvLinkType, SlvProject,
};

fn slv_cstr_to_day_grid(c: &SlvConstraint, plan_start_min: i64, day_min: f64) -> Value {
    let (typ, p6) = match c.constraint_type {
        SlvConstraintType::StartOnOrAfter => ("SNET", "CS_MSOA"),
        SlvConstraintType::StartOnOrBefore => ("SNLT", "CS_MSOB"),
        SlvConstraintType::StartOn => ("SO", "CS_MSO"),
        SlvConstraintType::FinishOnOrAfter => ("FNET", "CS_MEOA"),
        SlvConstraintType::FinishOnOrBefore => ("FNLT", "CS_MEOB"),
        SlvConstraintType::FinishOn => ("FO", "CS_MEO"),
        SlvConstraintType::AsLateAsPossible => ("ALAP", "CS_ALAP"),
        SlvConstraintType::MandatoryStart => ("MSO", "CS_MANDSTART"),
        SlvConstraintType::MandatoryFinish => ("MFO", "CS_MANDFIN"),
    };
    let day = c
        .timestamp_min
        .map(|ts| (((ts - plan_start_min) as f64) / day_min).round().max(0.0) as i64)
        .unwrap_or(0);
    json!({ "type": typ, "day": day, "p6": p6 })
}

fn kind_to_p6_type(kind: ActivityKind) -> Option<&'static str> {
    match kind {
        ActivityKind::StartMilestone | ActivityKind::Milestone => Some("TT_Mile"),
        ActivityKind::FinishMilestone => Some("TT_FinMile"),
        ActivityKind::Loe | ActivityKind::Hammock => Some("TT_LOE"),
        ActivityKind::WbsSummary => Some("TT_WBS"),
        ActivityKind::ResourceDependent => Some("TT_Rsrc"),
        _ => None,
    }
}

/// Project `SlvProject` to the day-grid JSON input accepted by `solvarium-cpm`, `solvarium-airl`, and `solvarium-opt`.
pub fn project_to_day_grid_json(project: &SlvProject) -> Value {
    let hpd = if project.header.hours_per_day > 0.0 {
        project.header.hours_per_day
    } else {
        8.0
    };
    let min_per_day = hpd * 60.0;
    let cal_day_min = 1440.0;
    let plan_start_min = project.header.plan_start_min;

    let mut preds_by_succ: BTreeMap<&str, Vec<Value>> = BTreeMap::new();
    for r in &project.relationships {
        if !r.use_in_sched {
            continue;
        }
        let ltype = match r.link_type {
            SlvLinkType::Fs => "FS",
            SlvLinkType::Ss => "SS",
            SlvLinkType::Ff => "FF",
            SlvLinkType::Sf => "SF",
        };
        let lag_d = (r.lag_min as f64 / min_per_day).round() as i64;
        preds_by_succ
            .entry(r.succ_id.as_str())
            .or_default()
            .push(json!({
                "id": r.pred_id,
                "type": ltype,
                "lag": lag_d,
            }));
    }

    let dur_hours_by_act: BTreeMap<&str, f64> = project
        .activities
        .iter()
        .map(|a| (a.id.as_str(), (a.orig_dur_min as f64 / 60.0).max(1.0)))
        .collect();
    let mut res_req_by_act: BTreeMap<&str, serde_json::Map<String, Value>> = BTreeMap::new();
    for a in &project.assignments {
        let entry = res_req_by_act.entry(a.activity_id.as_str()).or_default();
        let dur_h = dur_hours_by_act
            .get(a.activity_id.as_str())
            .copied()
            .unwrap_or(hpd.max(1.0));
        let units = (a.target_units / dur_h).ceil().max(1.0) as i64;
        entry.insert(a.resource_id.clone(), json!(units));
    }

    let mut wbs_paths: BTreeMap<&str, String> = BTreeMap::new();
    if let Some(primary) = project
        .wbs_structures
        .iter()
        .find(|s| s.is_primary)
        .or_else(|| project.wbs_structures.first())
    {
        let by_id: BTreeMap<&str, &crate::slv_ir::SlvWbsNode> =
            primary.nodes.iter().map(|n| (n.id.as_str(), n)).collect();
        for node in &primary.nodes {
            let mut segs = Vec::new();
            let mut cur = Some(node);
            let mut guard = 0usize;
            while let Some(n) = cur {
                guard += 1;
                if guard > 64 {
                    break;
                }
                let seg = if !n.code.is_empty() {
                    n.code.as_str()
                } else {
                    n.name.as_str()
                };
                if !seg.is_empty() {
                    segs.push(seg);
                }
                cur = n
                    .parent_id
                    .as_deref()
                    .and_then(|pid| by_id.get(pid).copied());
            }
            segs.reverse();
            wbs_paths.insert(node.id.as_str(), segs.join(" / "));
        }
    }

    let default_cal_id = project
        .calendars
        .iter()
        .find(|c| c.is_default)
        .or_else(|| project.calendars.first())
        .map(|c| c.id.as_str())
        .unwrap_or("cal_default");
    let cal_ids: std::collections::BTreeSet<&str> =
        project.calendars.iter().map(|c| c.id.as_str()).collect();

    let mut total_days = 0i64;
    let mut act_codes_map = serde_json::Map::new();
    let mut notes_map = serde_json::Map::new();

    let activities: Vec<Value> = project
        .activities
        .iter()
        .map(|a| {
            let dur_d = ((a.orig_dur_min as f64) / min_per_day).round().max(0.0) as i64;
            let rem_d = ((a.rem_dur_min as f64) / min_per_day).round().max(0.0) as i64;
            total_days += dur_d.max(1);
            let preds = preds_by_succ
                .get(a.id.as_str())
                .cloned()
                .unwrap_or_default();
            let req = res_req_by_act
                .get(a.id.as_str())
                .cloned()
                .unwrap_or_default();
            let segments: Vec<Value> = a
                .splits
                .iter()
                .map(|seg| {
                    let s = (seg.start_min as f64 / min_per_day).round() as i64;
                    let f = (seg.end_min as f64 / min_per_day).round() as i64;
                    json!({ "start": s, "finish": f })
                })
                .collect();
            let cal = if !a.calendar_id.is_empty() && cal_ids.contains(a.calendar_id.as_str()) {
                a.calendar_id.as_str()
            } else {
                default_cal_id
            };
            let mut row = json!({
                "id": a.id,
                "name": a.name,
                "dur": dur_d,
                "cal": cal,
                "preds": preds,
                "req": Value::Object(req),
            });
            if let Some(obj) = row.as_object_mut() {
                if let Some(wid) = a.wbs_id.as_deref() {
                    let path = wbs_paths
                        .get(wid)
                        .cloned()
                        .unwrap_or_else(|| wid.to_owned());
                    if !path.is_empty() {
                        obj.insert("wbs".into(), json!(path));
                    }
                }
                if let Some(pt) = kind_to_p6_type(a.kind) {
                    obj.insert("p6Type".into(), json!(pt));
                    if matches!(a.kind, ActivityKind::Loe | ActivityKind::WbsSummary) {
                        obj.insert("kind".into(), json!("LOE"));
                    }
                }
                match a.status {
                    ActivityStatus::Active => {
                        obj.insert("status".into(), json!("Active"));
                        obj.insert("remain".into(), json!(rem_d));
                    }
                    ActivityStatus::Complete => {
                        obj.insert("status".into(), json!("Complete"));
                        obj.insert("remain".into(), json!(0));
                    }
                    ActivityStatus::NotStart => {}
                }
                if a.phys_pct > 0.0 || matches!(a.status, ActivityStatus::Complete) {
                    obj.insert("pct".into(), json!(a.phys_pct));
                    obj.insert("phys".into(), json!(a.phys_pct));
                }
                if let Some(as_min) = a.act_start_min {
                    let d = (((as_min - plan_start_min) as f64) / cal_day_min)
                        .round()
                        .max(0.0) as i64;
                    obj.insert("actStart".into(), json!(d));
                }
                if let Some(af_min) = a.act_finish_min {
                    let d = (((af_min - plan_start_min) as f64) / cal_day_min)
                        .round()
                        .max(0.0) as i64;
                    obj.insert("actFinish".into(), json!(d));
                }
                if let Some(sus_min) = a.suspend_min {
                    let d = (((sus_min - plan_start_min) as f64) / cal_day_min)
                        .round()
                        .max(0.0) as i64;
                    obj.insert("suspendDay".into(), json!(d));
                }
                if let Some(res_min) = a.resume_min {
                    let d = (((res_min - plan_start_min) as f64) / cal_day_min)
                        .round()
                        .max(0.0) as i64;
                    obj.insert("resumeDay".into(), json!(d));
                }
                if let Some(c) = &a.primary_constraint {
                    obj.insert(
                        "cstr".into(),
                        slv_cstr_to_day_grid(c, plan_start_min, cal_day_min),
                    );
                }
                if let Some(c2) = &a.secondary_constraint {
                    obj.insert(
                        "cstr2".into(),
                        slv_cstr_to_day_grid(c2, plan_start_min, cal_day_min),
                    );
                }
                if !segments.is_empty() {
                    obj.insert("segments".into(), Value::Array(segments));
                }
            }
            if !a.codes.is_empty() {
                let mut cm = serde_json::Map::new();
                for (k, v) in &a.codes {
                    cm.insert(k.clone(), json!(v));
                }
                act_codes_map.insert(a.id.clone(), Value::Object(cm));
            }
            if !a.notebooks.is_empty() {
                let items: Vec<Value> = a
                    .notebooks
                    .iter()
                    .enumerate()
                    .map(|(ni, nb)| {
                        let txt = if nb.topic_name.is_empty() {
                            nb.text.clone()
                        } else if nb.text.is_empty() {
                            nb.topic_name.clone()
                        } else {
                            format!("{}\n{}", nb.topic_name, nb.text)
                        };
                        json!({
                            "id": format!("slv_{}_{}", a.id, ni + 1),
                            "text": txt,
                            "topic": nb.topic_name,
                            "src": "SLV",
                        })
                    })
                    .collect();
                notes_map.insert(a.id.clone(), Value::Array(items));
            }
            row
        })
        .collect();

    let resources: Vec<Value> = project
        .resources
        .iter()
        .map(|r| {
            let rate = r
                .rate_tiers
                .first()
                .map(|t| (t.prices[0] * hpd).round())
                .unwrap_or(0.0);
            json!({
                "id": r.id,
                "name": r.name,
                "cap": r.max_units.ceil().max(1.0) as i64,
                "type": if r.kind.is_empty() { "RT_Labor" } else { r.kind.as_str() },
                "rate": rate,
            })
        })
        .collect();

    let horizon = (total_days + 30).max(60);
    let calendars: Vec<Value> = if project.calendars.is_empty() {
        vec![json!({
            "id": "cal_default",
            "name": "Standard",
            "week": [0, 1, 1, 1, 1, 1, 0],
            "day0": 0,
            "horizon": horizon,
            "nonWorkDays": [],
            "workDays": [],
        })]
    } else {
        project
            .calendars
            .iter()
            .map(|c| {
                let week: Vec<i32> = c
                    .week_shifts
                    .iter()
                    .map(|s| if s.is_empty() { 0 } else { 1 })
                    .collect();
                let mut non_work: Vec<i64> = Vec::new();
                let mut work_exc: Vec<i64> = Vec::new();
                for (&day_idx, shifts) in &c.exceptions {
                    let rel = if day_idx > 10000 {
                        day_idx - (plan_start_min / 1440)
                    } else {
                        day_idx
                    };
                    if rel >= 0 {
                        if shifts.is_empty() {
                            non_work.push(rel);
                        } else {
                            work_exc.push(rel);
                        }
                    }
                }
                json!({
                    "id": c.id,
                    "name": c.name,
                    "hoursPerDay": c.hours_per_day,
                    "week": week,
                    "day0": 0,
                    "horizon": horizon,
                    "nonWorkDays": non_work,
                    "workDays": work_exc,
                })
            })
            .collect()
    };

    let data_date_day = if project.header.data_date_min > plan_start_min {
        (((project.header.data_date_min - plan_start_min) as f64) / cal_day_min).round() as i64
    } else {
        0
    };

    let mut out = json!({
        "name": project.header.name,
        "code": project.header.code,
        "dataDate": data_date_day,
        "currency": project.header.currency,
        "horizon": horizon,
        "defaultCal": default_cal_id,
        "activities": activities,
        "resources": resources,
        "calendars": calendars,
    });
    if let Some(obj) = out.as_object_mut() {
        if let Some(start_iso) = project
            .header
            .access_meta
            .get("start_date_iso")
            .and_then(Value::as_str)
        {
            obj.insert("startDate".into(), json!(start_iso));
        }
        if !act_codes_map.is_empty() || !notes_map.is_empty() {
            let mut ext = serde_json::Map::new();
            if !act_codes_map.is_empty() {
                ext.insert(
                    "F16".into(),
                    json!({ "codes": Value::Object(act_codes_map) }),
                );
            }
            if !notes_map.is_empty() {
                ext.insert("U04".into(), json!({ "notes": Value::Object(notes_map) }));
            }
            obj.insert("ext".into(), Value::Object(ext));
        }
    }
    out
}

/// Project `SlvDocument` to `solvarium-fuse` (DCMA-14 / Schedule Fuse) input payload.
pub fn document_to_fuse_json(doc: &SlvDocument) -> Value {
    let hpd = if doc.project.header.hours_per_day > 0.0 {
        doc.project.header.hours_per_day
    } else {
        8.0
    };
    let min_per_day = hpd * 60.0;
    let mut preds_by_succ: BTreeMap<&str, Vec<Value>> = BTreeMap::new();
    for r in &doc.project.relationships {
        let ltype = match r.link_type {
            SlvLinkType::Fs => "FS",
            SlvLinkType::Ss => "SS",
            SlvLinkType::Ff => "FF",
            SlvLinkType::Sf => "SF",
        };
        preds_by_succ
            .entry(r.succ_id.as_str())
            .or_default()
            .push(json!({
                "id": r.pred_id,
                "type": ltype,
                "lag": (r.lag_min as f64 / min_per_day).round() as i64,
            }));
    }
    let activities: Vec<Value> = doc
        .project
        .activities
        .iter()
        .map(|a| {
            json!({
                "id": a.id,
                "code": a.code,
                "name": a.name,
                "dur": (a.orig_dur_min as f64 / min_per_day).round() as i64,
                "remDur": (a.rem_dur_min as f64 / min_per_day).round() as i64,
                "pct": a.phys_pct,
                "tf": a.tf_min.map(|m| (m as f64 / min_per_day).round() as i64).unwrap_or(0),
                "hasConstraint": a.primary_constraint.is_some(),
                "preds": preds_by_succ.get(a.id.as_str()).cloned().unwrap_or_default(),
            })
        })
        .collect();
    json!({
        "projectName": doc.project.header.name,
        "thresholds": doc.quality_and_field.dcma_thresholds,
        "activities": activities,
    })
}

/// Project `SlvProject` to `solvarium-rcpsp` (RCPSP/MRCPSP) input payload.
pub fn project_to_rcpsp_json(doc: &SlvDocument) -> Value {
    let mut base = project_to_day_grid_json(&doc.project);
    if let Some(obj) = base.as_object_mut() {
        obj.insert("rcpspConfig".into(), doc.optimization.rcpsp_config.clone());
        obj.insert(
            "crashingCurves".into(),
            serde_json::to_value(&doc.optimization.crashing_curves).unwrap_or(Value::Null),
        );
    }
    base
}

/// Project `SlvProject` to `solvarium-fields` / `solvarium-rule-priority` descriptor payload.
pub fn project_to_fields_and_rules_json(doc: &SlvDocument) -> Value {
    json!({
        "projectId": doc.project.header.id,
        "activityCount": doc.project.activities.len(),
        "priorityRules": doc.optimization.priority_rules,
        "formulas": doc.project.formulas,
        "xlgGraph": doc.generative.xlg_graph,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::slv_codec::{decode_slv, encode_slv};
    use crate::slv_ir::{SlvActivity, SlvSplitSegment};

    #[test]
    fn slv_preserves_split_segments_and_projects_day_grid() {
        let mut doc = SlvDocument::default();
        doc.project.header.id = "split-test".into();
        doc.project.header.name = "Split Test".into();
        doc.project.header.hours_per_day = 8.0;
        let mut act = SlvActivity {
            id: "A1".into(),
            code: "A1".into(),
            name: "Pile Driving".into(),
            orig_dur_min: 6 * 480,
            splittable: true,
            splits: vec![
                SlvSplitSegment {
                    start_min: 0,
                    end_min: 3 * 480,
                },
                SlvSplitSegment {
                    start_min: 5 * 480,
                    end_min: 8 * 480,
                },
            ],
            ..Default::default()
        };
        act.rem_dur_min = act.orig_dur_min;
        doc.project.activities.push(act);

        let bytes = encode_slv(&doc).expect("encode slv");
        let decoded = decode_slv(&bytes).expect("decode slv");
        assert_eq!(decoded.project.activities[0].splits.len(), 2);
        assert_eq!(decoded.project.activities[0].splits[1].start_min, 5 * 480);

        let dg = project_to_day_grid_json(&decoded.project);
        let segs = dg["activities"][0]["segments"]
            .as_array()
            .expect("segments array");
        assert_eq!(segs.len(), 2);
        assert_eq!(segs[0]["start"], 0);
        assert_eq!(segs[0]["finish"], 3);
        assert_eq!(segs[1]["start"], 5);
        assert_eq!(segs[1]["finish"], 8);
    }
}
