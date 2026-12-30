//! Multi-baseline export (`SLV-10`, `PXO-09`).
//!
//! Exports Project + Primary/Secondary/Tertiary baselines natively in `.slv` and as
//! linked `PROJECT` rows in P6 `.xer`, P6 `.xml` (`APIBusinessObjects`), and JSON.

use serde_json::{Value, json};
use solvarium_core::SlvDocument;

use crate::slv_bridge::{slv_to_p6xml, slv_to_xer};
use crate::{XerTable, parse_xer, write_xer};

/// Export `doc` to P6 `.xer` including linked `PROJECT` rows for every baseline snapshot.
pub fn slv_to_multi_baseline_xer(doc: &SlvDocument) -> String {
    let base_xer_text = slv_to_xer(doc);
    if doc.baselines.snapshots.is_empty() {
        return base_xer_text;
    }
    let Ok(mut xer) = parse_xer(&base_xer_text) else {
        return base_xer_text;
    };
    let orig_proj_id = if doc.project.header.id.is_empty() {
        "1".to_owned()
    } else {
        doc.project.header.id.clone()
    };

    if let Some(proj_tbl) = xer.table_mut("PROJECT") {
        if proj_tbl.field_index("orig_proj_id").is_none() {
            proj_tbl.fields.push("orig_proj_id".into());
            for row in &mut proj_tbl.rows {
                row.push(String::new());
            }
        }
        let id_col = proj_tbl.field_index("proj_id").unwrap_or(0);
        let name_col = proj_tbl.field_index("proj_short_name").unwrap_or(1);
        let orig_col = proj_tbl
            .field_index("orig_proj_id")
            .unwrap_or(proj_tbl.fields.len() - 1);
        let width = proj_tbl.fields.len();

        for (idx, snap) in doc.baselines.snapshots.iter().enumerate() {
            let mut row = vec![String::new(); width];
            let bl_proj_id = format!("BL_{}_{}", idx + 1, snap.id);
            if let Some(c) = row.get_mut(id_col) {
                *c = bl_proj_id;
            }
            if let Some(c) = row.get_mut(name_col) {
                *c = snap.name.clone();
            }
            if let Some(c) = row.get_mut(orig_col) {
                *c = orig_proj_id.clone();
            }
            proj_tbl.rows.push(row);
        }
    } else {
        let mut rows = vec![vec![
            orig_proj_id.clone(),
            doc.project.header.code.clone(),
            String::new(),
        ]];
        for (idx, snap) in doc.baselines.snapshots.iter().enumerate() {
            rows.push(vec![
                format!("BL_{}_{}", idx + 1, snap.id),
                snap.name.clone(),
                orig_proj_id.clone(),
            ]);
        }
        xer.tables.insert(
            0,
            XerTable {
                name: "PROJECT".into(),
                fields: vec![
                    "proj_id".into(),
                    "proj_short_name".into(),
                    "orig_proj_id".into(),
                ],
                rows,
            },
        );
    }

    write_xer(&xer)
}

fn escape_xml_text(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            _ => out.push(ch),
        }
    }
    out
}

/// Export `doc` to P6 XML (`APIBusinessObjects`) including `<BaselineProject>` entries.
pub fn slv_to_multi_baseline_p6xml(doc: &SlvDocument) -> String {
    let base = slv_to_p6xml(doc);
    if doc.baselines.snapshots.is_empty() {
        return base;
    }
    let mut bl_block = String::new();
    for snap in &doc.baselines.snapshots {
        bl_block.push_str(&format!(
            "  <BaselineProject>\n    <ObjectId>{}</ObjectId>\n    <Name>{}</Name>\n    <Slot>{}</Slot>\n  </BaselineProject>\n",
            escape_xml_text(&snap.id),
            escape_xml_text(&snap.name),
            escape_xml_text(snap.slot.as_deref().unwrap_or("snapshot")),
        ));
    }
    if let Some(pos) = base.rfind("</APIBusinessObjects>") {
        let mut out = String::with_capacity(base.len() + bl_block.len());
        out.push_str(&base[..pos]);
        out.push_str(&bl_block);
        out.push_str(&base[pos..]);
        out
    } else {
        format!("{base}{bl_block}")
    }
}

/// Export `doc` + all assigned baseline slots to JSON.
pub fn slv_to_multi_baseline_json(doc: &SlvDocument) -> Value {
    json!({
        "project": doc.project,
        "baselines": doc.baselines,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::merge_policy::{
        DictConflictAction, ImportConflictPolicy, ImportMode, apply_import_merge,
    };
    use crate::slv_bridge::{
        diff_xlsx_workbooks, mspdi_to_slv, p6xml_to_slv, slv_to_mspdi, slv_to_xlsx_workbook,
        xer_to_slv, xlsx_workbook_to_slv,
    };
    use solvarium_core::{SlvActivity, SlvBaselineSnapshot, SlvCalendar};

    #[test]
    fn xer_p6xml_mspdi_xlsx_roundtrip_and_merge_and_multi_baseline() {
        let xer_text = "ERMHDR\t20.12\t2026-12-17\tProject\tadmin\tSolvarium\tdb\tPM\tUSD\n\
%T\tPROJECT\n%F\tproj_id\tproj_short_name\n%R\t10\tDEMO\n\
%T\tCALENDAR\n%F\tclndr_id\tclndr_name\tdefault_flag\tday_hr_cnt\n%R\tC1\tStd\tY\t8\n\
%T\tTASK\n%F\ttask_id\tproj_id\tclndr_id\ttask_code\ttask_name\ttask_type\tstatus_code\ttarget_drtn_hr_cnt\tremain_drtn_hr_cnt\n\
%R\t100\t10\tC1\tA100\tMobilize\tTT_Task\tTK_NotStart\t16\t16\n\
%T\tCUSTOM_UNKNOWN\n%F\tk\tv\n%R\tfoo\tbar\n%E\n";

        let mut doc = xer_to_slv(xer_text, Some("demo.xer")).expect("xer_to_slv");
        assert_eq!(doc.project.activities.len(), 1);
        let back_xer = slv_to_xer(&doc);
        assert!(
            back_xer.contains("%T\tCUSTOM_UNKNOWN"),
            "unknown table preserved"
        );

        doc.baselines.primary_slot = Some("BL1".into());
        doc.baselines.snapshots.push(SlvBaselineSnapshot {
            id: "BL1".into(),
            name: "Baseline Rev 0".into(),
            slot: Some("primary".into()),
            data_date_min: 0,
            created_at_iso: "2026-12-17T00:00:00Z".into(),
            ..SlvBaselineSnapshot::default()
        });
        let mb_xer = slv_to_multi_baseline_xer(&doc);
        assert!(mb_xer.contains("Baseline Rev 0"));

        let p6xml = slv_to_multi_baseline_p6xml(&doc);
        assert!(p6xml.contains("<BaselineProject>"));
        let p6_doc = p6xml_to_slv(&p6xml, Some("demo.xml")).expect("p6xml_to_slv");
        assert_eq!(p6_doc.project.activities.len(), 1);

        let mspdi = slv_to_mspdi(&doc);
        let msp_doc = mspdi_to_slv(&mspdi, Some("demo_msp.xml")).expect("mspdi_to_slv");
        assert_eq!(msp_doc.project.activities.len(), 1);

        let wb1 = slv_to_xlsx_workbook(&doc);
        let mut wb2 = wb1.clone();
        if let Some(t) = wb2.sheets.get_mut("TASK") {
            t.rows[0][2] = "Mobilize Updated".into();
        }
        let diffs = diff_xlsx_workbooks(&wb1, &wb2);
        assert_eq!(diffs.len(), 1);
        assert_eq!(diffs[0].field.as_deref(), Some("task_name"));
        let wb_doc = xlsx_workbook_to_slv(&wb2);
        assert_eq!(wb_doc.project.activities[0].name, "Mobilize Updated");

        let mut incoming = doc.clone();
        incoming.project.calendars[0].name = "Incoming Cal".into();
        incoming.project.activities.push(SlvActivity {
            id: "200".into(),
            code: "A200".into(),
            name: "Install".into(),
            calendar_id: "C1".into(),
            ..SlvActivity::default()
        });
        let mut policy = ImportConflictPolicy {
            mode: ImportMode::MergeUpdate,
            default_action: DictConflictAction::Keep,
            ..ImportConflictPolicy::default()
        };
        policy
            .per_dict
            .insert("calendar".into(), DictConflictAction::Copy);
        let res = apply_import_merge(&doc, &incoming, &policy);
        assert_eq!(res.merged.project.calendars.len(), 2);
        assert_eq!(res.merged.project.activities.len(), 2);
        assert_eq!(res.rollback_snapshot.project.activities.len(), 1);
        let _ = SlvCalendar::default();
        let _ = wb1.sheets.len();
    }
}
