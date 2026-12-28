//! Engine projection adapters (`SLV-01`, Architecture Section 3.3).
//!
//! Projects a canonical `SlvDocument` / `SlvProject` into the exact JSON/struct payloads
//! consumed by every Solvarium Rust engine (`solvarium-cpm`, `solvarium-airl`,
//! `solvarium-rcpsp`, `solvarium-opt`, `solvarium-fuse`, `solvarium-fields`,
//! `solvarium-rule-priority`) with zero parallel crates.

use std::collections::BTreeMap;

use serde_json::{Value, json};

use crate::slv_domains::SlvDocument;
use crate::slv_ir::{SlvLinkType, SlvProject};

/// Project `SlvProject` to the day-grid JSON input accepted by `solvarium-cpm`, `solvarium-airl`, and `solvarium-opt`.
pub fn project_to_day_grid_json(project: &SlvProject) -> Value {
    let hpd = if project.header.hours_per_day > 0.0 {
        project.header.hours_per_day
    } else {
        8.0
    };
    let min_per_day = hpd * 60.0;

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

    let mut total_days = 0i64;
    let activities: Vec<Value> = project
        .activities
        .iter()
        .map(|a| {
            let dur_d = ((a.orig_dur_min as f64) / min_per_day).round().max(0.0) as i64;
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
            let mut row = json!({
                "id": a.id,
                "name": a.name,
                "dur": dur_d,
                "cal": "cal_default",
                "preds": preds,
                "req": Value::Object(req),
            });
            if !segments.is_empty()
                && let Some(obj) = row.as_object_mut()
            {
                obj.insert("segments".into(), Value::Array(segments));
            }
            row
        })
        .collect();

    let resources: Vec<Value> = project
        .resources
        .iter()
        .map(|r| {
            json!({
                "id": r.id,
                "name": r.name,
                "cap": r.max_units.ceil().max(1.0) as i64,
            })
        })
        .collect();

    let horizon = (total_days + 30).max(60);
    json!({
        "name": project.header.name,
        "horizon": horizon,
        "defaultCal": "cal_default",
        "activities": activities,
        "resources": resources,
        "calendars": [{
            "id": "cal_default",
            "name": "Standard",
            "week": [0, 1, 1, 1, 1, 1, 0],
            "day0": 0,
            "horizon": horizon,
            "nonWorkDays": [],
            "workDays": [],
        }],
    })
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
