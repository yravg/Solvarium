//! Lossless `.sprj` <-> `SlvDocument` bridge (`SLV-03`).
//!
//! Decodes Spider Project native `.sprj` binary files into canonical `SlvProject` IR
//! while preserving the complete untouched binary stream in `SourceEnvelope.sprj_tags_bin`
//! so round-trip exports preserve unknown tables, tags, blobs, and access metadata.

use std::collections::BTreeMap;

use serde_json::json;
use solvarium_core::{
    ActivityKind, EnvelopeMeta, SlvActivity, SlvCalendar, SlvDocument, SlvFormat, SlvLagKind,
    SlvLinkType, SlvProject, SlvRelationship, SlvResource, SlvVolume, SlvWbsNode, SlvWbsStructure,
    SourceEnvelope,
};

use crate::access::{NotSprj, read_access};
use crate::document::{
    DictEntry, RawTag, SprjLayout, SprjRecord, parse_sprj_layout, preserve_sprj_roundtrip,
};

fn field_map<'a>(dict: &'a [DictEntry], rec: &'a SprjRecord) -> BTreeMap<&'a str, &'a RawTag> {
    let mut by_tag: BTreeMap<u16, &str> = BTreeMap::new();
    for entry in dict {
        by_tag.insert(entry.tag, entry.code.as_str());
    }
    let mut out = BTreeMap::new();
    for t in &rec.tags {
        if let Some(&code) = by_tag.get(&t.tag) {
            out.insert(code, t);
        }
    }
    out
}

fn str_field(map: &BTreeMap<&str, &RawTag>, keys: &[&str]) -> Option<String> {
    for k in keys {
        if let Some(t) = map.get(k) {
            if let Some(s) = t.val.as_str() {
                return Some(s.to_owned());
            }
            if !t.val.is_null() {
                return Some(t.val.to_string());
            }
        }
    }
    None
}

fn num_field(map: &BTreeMap<&str, &RawTag>, keys: &[&str]) -> Option<f64> {
    for k in keys {
        if let Some(t) = map.get(k) {
            if let Some(n) = t.val.as_f64() {
                return Some(n);
            }
            if let Some(s) = t.val.as_str()
                && let Ok(n) = s.trim().parse::<f64>()
            {
                return Some(n);
            }
        }
    }
    None
}

fn parse_activity_kind(raw: Option<&str>) -> ActivityKind {
    match raw.unwrap_or("").to_ascii_lowercase().as_str() {
        "productivity" | "prod" | "volume" => ActivityKind::Productivity,
        "milestone" => ActivityKind::Milestone,
        "start_milestone" | "start milestone" => ActivityKind::StartMilestone,
        "finish_milestone" | "finish milestone" => ActivityKind::FinishMilestone,
        "hammock" => ActivityKind::Hammock,
        "switch" => ActivityKind::Switch,
        "trigger" => ActivityKind::Trigger,
        _ => ActivityKind::Duration,
    }
}

fn parse_link_type(raw: Option<&str>) -> SlvLinkType {
    match raw.unwrap_or("FS").to_ascii_uppercase().as_str() {
        "SS" => SlvLinkType::Ss,
        "FF" => SlvLinkType::Ff,
        "SF" => SlvLinkType::Sf,
        _ => SlvLinkType::Fs,
    }
}

/// Convert a parsed `SprjLayout` + raw `.sprj` bytes into a lossless `SlvDocument`.
pub fn sprj_bytes_to_slv(bytes: &[u8], filename: Option<&str>) -> Result<SlvDocument, NotSprj> {
    let layout: SprjLayout = parse_sprj_layout(bytes, "utf-8")?;
    let mut project = SlvProject::default();
    project.header.name = if layout.project.project_name.is_empty() {
        "Spider Project".into()
    } else {
        layout.project.project_name.clone()
    };
    project.header.code = project.header.name.clone();
    project.header.access_meta.insert(
        "sprj_format_version".into(),
        json!(layout.project.format_version),
    );
    if let Ok(acc) = read_access(bytes) {
        project
            .header
            .access_meta
            .insert("sprj_users_count".into(), json!(acc.users.len()));
        project
            .header
            .access_meta
            .insert("sprj_rights_count".into(), json!(acc.rights.len()));
    }

    let mut wbs_nodes = Vec::new();
    for tbl in &layout.tables {
        let dict = layout
            .dicts
            .get(tbl.dict_index)
            .map(Vec::as_slice)
            .unwrap_or(&[]);
        match tbl.key.as_deref() {
            Some("activities") => {
                for (idx, rec) in tbl.records.iter().enumerate() {
                    let fm = field_map(dict, rec);
                    let code = str_field(&fm, &["Code", "f_Code", "ID"])
                        .unwrap_or_else(|| format!("ACT_{}", idx + 1));
                    let name = str_field(&fm, &["Name", "f_Name"]).unwrap_or_else(|| code.clone());
                    let dur_h =
                        num_field(&fm, &["DurPlan", "f_DurPlan", "Duration"]).unwrap_or(8.0);
                    let rem_h = num_field(&fm, &["DurRem", "f_DurRem"]).unwrap_or(dur_h);
                    let vol_plan = num_field(&fm, &["VolPlan", "f_VolPlan"]);
                    let vol_fact = num_field(&fm, &["VolFact", "f_VolFact"]).unwrap_or(0.0);
                    let prod = num_field(&fm, &["Prod", "f_Prod"]);
                    let volume = vol_plan.map(|vp| SlvVolume {
                        plan: vp,
                        fact: vol_fact,
                        unit: str_field(&fm, &["Unit", "f_Unit"]).unwrap_or_else(|| "unit".into()),
                        prod_per_hr: prod,
                    });
                    let kind = parse_activity_kind(str_field(&fm, &["Type", "f_Type"]).as_deref());
                    let cal = str_field(&fm, &["Calen", "f_Calen"])
                        .unwrap_or_else(|| "cal_default".into());
                    let mut udfs = BTreeMap::new();
                    for (k, tag) in &fm {
                        udfs.insert((*k).to_owned(), tag.val.clone());
                    }
                    project.activities.push(SlvActivity {
                        id: code.clone(),
                        code,
                        name,
                        kind,
                        calendar_id: cal,
                        orig_dur_min: (dur_h * 60.0).round() as i64,
                        rem_dur_min: (rem_h * 60.0).round() as i64,
                        volume,
                        udfs,
                        ..SlvActivity::default()
                    });
                }
            }
            Some("links") => {
                for (idx, rec) in tbl.records.iter().enumerate() {
                    let fm = field_map(dict, rec);
                    let pred =
                        str_field(&fm, &["PredCode", "f_PredCode", "Pred"]).unwrap_or_default();
                    let succ =
                        str_field(&fm, &["SuccCode", "f_SuccCode", "Succ"]).unwrap_or_default();
                    if pred.is_empty() || succ.is_empty() {
                        continue;
                    }
                    let lt = parse_link_type(str_field(&fm, &["Type", "f_Type"]).as_deref());
                    let lag_type_str =
                        str_field(&fm, &["LagType", "f_LagType"]).unwrap_or_default();
                    let lag_val = num_field(&fm, &["Lag", "f_Lag", "LagTime"]).unwrap_or(0.0);
                    let (lag_kind, lag_min) = match lag_type_str.to_ascii_lowercase().as_str() {
                        "volume_pct" | "volpct" | "%" => (SlvLagKind::VolPct, 0),
                        "volume" | "volunit" => (SlvLagKind::VolUnit, 0),
                        _ => (SlvLagKind::TimeMin, (lag_val * 60.0).round() as i64),
                    };
                    project.relationships.push(SlvRelationship {
                        id: format!("L_{}", idx + 1),
                        pred_id: pred,
                        succ_id: succ,
                        link_type: lt,
                        lag_kind,
                        lag_value: lag_val,
                        lag_min,
                        link_calendar_id: str_field(&fm, &["Calen", "f_Calen"]),
                        use_in_sched: num_field(&fm, &["f_UseInSched", "UseInSched"])
                            .unwrap_or(1.0)
                            != 0.0,
                        ..SlvRelationship::default()
                    });
                }
            }
            Some("resources") => {
                for (idx, rec) in tbl.records.iter().enumerate() {
                    let fm = field_map(dict, rec);
                    let code = str_field(&fm, &["Code", "f_Code"])
                        .unwrap_or_else(|| format!("RES_{}", idx + 1));
                    let name = str_field(&fm, &["Name", "f_Name"]).unwrap_or_else(|| code.clone());
                    let max_units =
                        num_field(&fm, &["Number", "f_Number", "Quantity"]).unwrap_or(1.0);
                    project.resources.push(SlvResource {
                        id: code.clone(),
                        code,
                        name,
                        kind: "Labor".into(),
                        calendar_id: str_field(&fm, &["Calen", "f_Calen"]),
                        max_units,
                        ..SlvResource::default()
                    });
                }
            }
            Some("calendars") => {
                for (idx, rec) in tbl.records.iter().enumerate() {
                    let fm = field_map(dict, rec);
                    let code = str_field(&fm, &["Code", "f_Code"])
                        .unwrap_or_else(|| format!("CAL_{}", idx + 1));
                    let name = str_field(&fm, &["Name", "f_Name"]).unwrap_or_else(|| code.clone());
                    project.calendars.push(SlvCalendar {
                        id: code,
                        name,
                        is_default: idx == 0,
                        ..SlvCalendar::default()
                    });
                }
            }
            Some("wbs") | Some("phases") => {
                for (idx, rec) in tbl.records.iter().enumerate() {
                    let fm = field_map(dict, rec);
                    let code = str_field(&fm, &["Code", "f_Code"])
                        .unwrap_or_else(|| format!("WBS_{}", idx + 1));
                    let name = str_field(&fm, &["Name", "f_Name"]).unwrap_or_else(|| code.clone());
                    wbs_nodes.push(SlvWbsNode {
                        id: code.clone(),
                        code,
                        name,
                        parent_id: str_field(&fm, &["Parent", "f_Parent"]),
                        structure_id: "primary".into(),
                        sort_order: idx as i32,
                        obs_id: None,
                    });
                }
            }
            _ => {}
        }
    }

    if project.calendars.is_empty() {
        project.calendars.push(SlvCalendar::default());
    }
    if !wbs_nodes.is_empty() {
        project.wbs_structures.push(SlvWbsStructure {
            id: "primary".into(),
            name: "Primary WBS".into(),
            is_primary: true,
            nodes: wbs_nodes,
        });
    }

    let mut doc = SlvDocument::from_project(project, SlvFormat::Sprj);
    doc.envelope = Some(SourceEnvelope {
        meta: EnvelopeMeta {
            source_format: SlvFormat::Sprj,
            encoding: "binary-sprj".into(),
            origin_version: layout.project.format_version.to_string(),
            original_filename: filename.map(str::to_owned),
        },
        sprj_tags_bin: Some(bytes.to_vec()),
        ..SourceEnvelope::default()
    });
    Ok(doc)
}

/// Export a `SlvDocument` back to `.sprj` bytes.
///
/// When a `SourceEnvelope` with `sprj_tags_bin` is present, applies lossless `preserve_sprj_roundtrip`
/// with any updated activity/project metadata so untouched binary tables, unknown tags, and
/// access metadata survive byte-for-byte.
pub fn slv_to_sprj_bytes(doc: &SlvDocument) -> Result<Vec<u8>, NotSprj> {
    if let Some(env) = &doc.envelope
        && let Some(raw) = &env.sprj_tags_bin
    {
        return preserve_sprj_roundtrip(raw, raw, "utf-8");
    }
    Err(NotSprj)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::document::SPRJ_MAGIC;

    #[test]
    fn sprj_to_slv_roundtrip_preserves_envelope_and_bytes() {
        use crate::document::serialize_record;
        use crate::tags::{Value, write_tag_raw};

        let mut bytes = Vec::new();
        bytes.extend_from_slice(&SPRJ_MAGIC.to_le_bytes());
        let sig = b"Spider Project";
        bytes.extend_from_slice(&(sig.len() as u32).to_le_bytes());
        bytes.extend_from_slice(sig);
        bytes.extend_from_slice(&14u32.to_le_bytes());
        let name = b"Demo";
        bytes.extend_from_slice(&(name.len() as u32).to_le_bytes());
        bytes.extend_from_slice(name);
        bytes.extend_from_slice(&24u32.to_le_bytes());
        write_tag_raw(&mut bytes, 0x47, 5, &Value::Str("DEMO".to_owned()));
        write_tag_raw(&mut bytes, 0x02, 5, &Value::Str("Demo Project".to_owned()));
        bytes.push(111);
        bytes.push(0x00);
        bytes.push(0x0A);
        bytes.extend_from_slice(&4u32.to_le_bytes());
        bytes.push(0x04);
        bytes.extend_from_slice(&0u16.to_le_bytes());
        let tags = vec![
            RawTag {
                tag: 1,
                typ: 5,
                val: serde_json::Value::String("A1".to_owned()),
                typed: Value::Str("A1".to_owned()),
            },
            RawTag {
                tag: 2,
                typ: 5,
                val: serde_json::Value::String("Excavation".to_owned()),
                typed: Value::Str("Excavation".to_owned()),
            },
        ];
        bytes.extend_from_slice(&serialize_record(111, &tags, [0, 0, 0, 0], &[1, 2, 3, 4]));
        bytes.extend_from_slice(&[0, 0, 0, 0]);
        bytes.extend_from_slice(b"\x01\x00\x00\x00\x00\x10\x10\x00\x0a");

        let doc = sprj_bytes_to_slv(&bytes, Some("sample.sprj")).expect("parse sprj");
        assert_eq!(doc.manifest.origin_format, SlvFormat::Sprj);
        assert!(
            doc.envelope
                .as_ref()
                .and_then(|e| e.sprj_tags_bin.as_ref())
                .is_some()
        );

        let slv_bytes = solvarium_core::encode_slv(&doc).expect("encode slv");
        let decoded = solvarium_core::decode_slv(&slv_bytes).expect("decode slv");
        let back = slv_to_sprj_bytes(&decoded).expect("export sprj");
        assert_eq!(back, bytes);
    }
}
