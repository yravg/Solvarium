//! Golden IO Lock Suite: locks exact canonical round-trip, parsed outputs, and zero-panic
//! malformed-input resilience across every schedule format and pure-IO module in Rust
//! (`.slv`, `.xer`, P6 XML, MSP XML, MPP14, `.sprj`, IFC 4.3, `.yrm` JSON, CSV/Excel tabular,
//! `.plf`, `.rpt`, `.scnf`/Spider Modes, EXIF, Acumen Metrics XML, PDF Gantt, Excel Name Manager,
//! P6 SchedOptions, P6 Task Fields/Assignments, and XER Export Check).

use std::collections::{BTreeMap, HashMap};

use serde_json::{Map, Value, json};
use solvarium_core::Calendar;
use solvarium_core::safe_zip::{
    SafeUnzipOpts, gunzip_limited, safe_unzip, sha256_bytes, zip_names, zip_write,
};
use solvarium_core::slv_codec::{decode_slv, encode_slv, validate_slv};
use solvarium_io::{
    ActivityListOpts, BarSpan, BriefPageSummary, BriefPlanSummary, CdSheetCell, EvalNtpInput,
    IfcCalendarDef, IfcPred, IfcScheduleInput, IfcTaskRecord, ImportDiagnosticLike, NamedRef,
    NtpMergeRect, PdfGanttRow, PdfWord, PlfDoc, PptxImagePlaceholder, PptxKpiItem, PptxReportModel,
    PptxSectionModel, RemapNamesInput, SCENARIO_VERSION, ScnfReadResult, SpiderLayoutRow,
    TabularAnalyzeOpts, UncertaintyRow, WhatIfBarFrom, WhatIfBarSpec, WhatIfRowPlan,
    WriteScnfInput, YrmReadOpts, YrmWriteInput, add_days, afw_op, analyze_tabular_grid, anchor_map,
    apply_activity_details, apply_site_progress_diff, apply_tint, bar_settings_from_plf,
    benchmark_from_workbook, benchmark_to_workbook, book_to_xlsx, brief_for,
    build_import_error_summary, build_import_log_text, build_import_template, build_register_xlsx,
    build_scurve_series, build_skipped_and_changed, builtin_templates, cell_serial, clean_text,
    col_to_idx, compare_grid, cross_check, csv_to_workbook, date_check, days_between, decode_scnf,
    despeckle, detect_format, diff_items, digest_sha256_hex, dur_text, eot_from_workbook,
    eot_to_workbook, eval_ntp, exif_date, export_earned_hours_xlsx, export_scurve_xlsx,
    export_site_progress_sheet_xlsx, find_node, fit_text, format_review_day, format_shift,
    format_signed, gantt_csv, gantt_parse_text_date, gantt_rows, gantt_slug, get_pair, grade,
    grids, hash_pack_files, header_fingerprint, idx_to_col, impact_range, import_acumen,
    import_spider_modes, ink_of, is_mspxml, is_valid_iso_date, iso_to_serial, layout_from_plf,
    layout_patch_from_plf, list_workbook_sheets, log_rows_op, map_template, measure_text,
    mom_from_docx, mpp, norm_header, norm_units, normalize_warnings, ntp_dependents,
    ntp_sheet_cells, ocr_plan, open_workbook, parse_csv_rows, parse_defined_names,
    parse_event_template, parse_ifc43_schedule, parse_mspxml_tables, parse_plf, parse_plf_bytes,
    parse_rpt_text, parse_sheet, parse_site_progress_sheet_xlsx, parse_uncertainty_template,
    patch_workbook_xml, patch_xlsx, plf_from_layout, pptx_parts, precheck, prob_range, probe_layer,
    profile_for, project_to_yrm, quantile, read_afw_metrics, read_cd_book, read_csv_activity_list,
    read_docx, read_dsv_book, read_metric_xml, read_pob_sheets, read_risk_outputs, read_scnf,
    read_signatures, rect_of, remap_names, rewrite_whatif_template, risk_score, running_totals,
    score_color, serial_of, serial_to_iso, set_pair, shape_of, shift_formula, sniff_acumen,
    stable_json, suggest_fix_for_warning, timescale_settings_from_plf, to_pptx, trace_ntp,
    uncertainty_to_workbook, unxml, validate_crash_ops, validate_project_limits,
    verify_crash_replay, verify_risk_curves, verify_saved_case_bytes, write_cached_values,
    write_ifc43_schedule, write_mspxml, write_plf, write_plf_bytes, write_roster_xlsx, write_scnf,
    xml_escape, xml_problem, yrm_to_project,
};
use solvarium_sprj::{
    EDIT_KINDS_COVERED, EDIT_KINDS_UNCOVERED, RawTag, SPRJ_MAGIC, Value as SprjValue,
    add_spider_period, build_spider_carry, carried_attributes, diff_projects, extra_keys,
    fix_cyrillic_str, format_spider_date, intersect_shifts, parse_spider_date, parse_spider_json,
    parse_sprj_layout, preserve_sprj_roundtrip, project_to_spider_tab_text,
    read_spider_calendar_model, reduce_spider_source, repair_spider_text, serialize_record,
    slv_to_sprj_bytes, spider_fingerprint, spider_from_source, spider_import_map, spider_load,
    spider_model_ext, spider_org, spider_programme, spider_resource_fingerprint,
    spider_stale_export, spider_var_min, spider_variable_load, sprj_bytes_to_slv, sprj_knowledge,
    sync_spider_source_with_base, validate_sprj,
};
use solvarium_xer::{
    AssignmentRow, ExportActivity, ExportCheckActivity, ExportCheckPred, ExportCheckProject,
    ExportCheckResource, ExportPred, ExportProject, P6ActivityTaskFields, P6AliasActivity,
    P6AliasPredecessor, P6AliasProject, P6AliasSchedOptions, P6TaskPatchValue, P6TaskRow,
    UdfActivityInput, UdfCodeTypeInput, UdfF16Ext, UdfProjectInput, XerArchiveError,
    add_user_fields, apply_p6_aliases, apply_plan, apply_w4_import_text, build_csv_from_project,
    build_rich_interchange_fixture, change_note, check_export, day_plan, derive_demand, dur_code,
    dur_xml, export_filename, fields_from_row, fixture_summary, format_msp_warning,
    inspect_mpp_bytes, p6_stamp, p6xml_to_slv, parse_p6_ms, parse_xer, parse_xml, pct_code,
    pct_xml, pick_project, plan_diffs, preserve_xml_roundtrip, project_selection, provenance,
    read_sched_options, read_xer_archive, round_trip_check_projects, run_interchange_parity_audit,
    safe_memo, short_name, slv_to_p6xml, slv_to_xer, stable_ids, task_patch, validate_xer,
    validate_xml, write_xer, xer_to_p6xml, xer_to_slv, xer_version_info,
};

const SAMPLE_XER: &str = "ERMHDR\t20.12\t2026-12-29\tProject\tadmin\tOracle\tPMDB\tProject Management\tUSD\r\n\
%T\tPROJECT\r\n\
%F\tproj_id\tproj_short_name\texport_flag\tplan_start_date\tplan_end_date\tcritical_path_type\tcritical_drtn_hr_cnt\r\n\
%R\t100\tBRIDGE\tY\t2027-01-04 08:00\t2027-02-01 17:00\tCT_TotFloat\t8\r\n\
%R\t200\tSTUB\tN\t2027-01-04 08:00\t\tCT_TotFloat\t0\r\n\
%T\tSCHEDOPTIONS\r\n\
%F\tproj_id\tsched_retained_logic\tsched_progress_override\tsched_calendar_on_relationship_lag\tsched_float_type\tsched_open_critical_flag\tsched_outer_depend_type\tsched_use_project_end_date_for_float\tenable_multiple_longest_path_calc\tsched_lag_early_start_flag\tsched_use_expect_end_flag\r\n\
%R\t100\tY\tN\trcal_Successor\tFT_Smallest\tY\tSD_Both\tY\tY\tN\tY\r\n\
%T\tCALENDAR\r\n\
%F\tclndr_id\tclndr_name\tdefault_flag\tday_hr_cnt\tclndr_data\r\n\
%R\t1\tStandard 5d\tY\t8\t\r\n\
%T\tPROJWBS\r\n\
%F\twbs_id\tproj_id\twbs_short_name\twbs_name\tparent_wbs_id\r\n\
%R\t10\t100\tBRIDGE\tBridge Package\t\r\n\
%T\tTASK\r\n\
%F\ttask_id\tproj_id\twbs_id\tclndr_id\ttask_code\ttask_name\ttask_type\tstatus_code\ttarget_drtn_hr_cnt\tremain_drtn_hr_cnt\r\n\
%R\t1001\t100\t10\t1\tA100\tMobilise\tTT_Task\tTK_NotStart\t40\t40\r\n\
%R\t1002\t100\t10\t1\tA200\tExcavate\tTT_Task\tTK_NotStart\t24\t24\r\n\
%T\tTASKPRED\r\n\
%F\ttask_pred_id\ttask_id\tpred_task_id\tproj_id\tpred_proj_id\tpred_type\tlag_hr_cnt\r\n\
%R\t1\t1002\t1001\t100\t100\tPR_FS\t8\r\n\
%E\r\n";

const SAMPLE_MSPXML: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Project xmlns="http://schemas.microsoft.com/project">
  <SaveVersion>14</SaveVersion>
  <Name>Golden MSP</Name>
  <StartDate>2027-01-04T08:00:00</StartDate>
  <CalendarUID>1</CalendarUID>
  <MinutesPerDay>480</MinutesPerDay>
  <Calendars>
    <Calendar>
      <UID>1</UID><Name>Standard</Name><IsBaseCalendar>1</IsBaseCalendar>
      <WeekDays>
        <WeekDay><DayType>1</DayType><DayWorking>0</DayWorking></WeekDay>
        <WeekDay><DayType>2</DayType><DayWorking>1</DayWorking><WorkingTimes><WorkingTime><FromTime>08:00:00</FromTime><ToTime>12:00:00</ToTime></WorkingTime><WorkingTime><FromTime>13:00:00</FromTime><ToTime>17:00:00</ToTime></WorkingTime></WorkingTimes></WeekDay>
      </WeekDays>
    </Calendar>
  </Calendars>
  <Tasks>
    <Task><UID>0</UID><ID>0</ID><Name>Golden MSP</Name><OutlineLevel>0</OutlineLevel><Summary>1</Summary></Task>
    <Task><UID>1</UID><ID>1</ID><Name>Site Prep</Name><WBS>A10</WBS><OutlineLevel>1</OutlineLevel><Summary>0</Summary><Duration>PT40H0M0S</Duration><Milestone>0</Milestone></Task>
    <Task><UID>2</UID><ID>2</ID><Name>Piling</Name><WBS>A20</WBS><OutlineLevel>1</OutlineLevel><Summary>0</Summary><Duration>PT16H0M0S</Duration><Milestone>0</Milestone><PredecessorLink><PredecessorUID>1</PredecessorUID><Type>1</Type><LinkLag>4800</LinkLag><LagFormat>5</LagFormat></PredecessorLink></Task>
  </Tasks>
</Project>"#;

#[test]
fn golden_xer_and_slv_roundtrip() {
    let doc = parse_xer(SAMPLE_XER).expect("parse SAMPLE_XER");
    assert_eq!(write_xer(&doc), SAMPLE_XER, "verbatim XER roundtrip");
    let diags = validate_xer(&doc);
    assert!(diags.iter().all(|d| d.severity != "error"));

    let slv = xer_to_slv(SAMPLE_XER, Some("golden.xer")).expect("xer_to_slv");
    let bytes = encode_slv(&slv).expect("encode_slv");
    let val = validate_slv(&bytes);
    assert!(val.valid);
    let decoded = decode_slv(&bytes).expect("decode_slv");
    assert_eq!(decoded.project.activities.len(), 2);
    assert_eq!(decoded.project.relationships.len(), 1);

    let re_xer = slv_to_xer(&decoded);
    let reparsed = parse_xer(&re_xer).expect("reparse xer");
    assert_eq!(reparsed.table("TASK").expect("TASK").rows.len(), 2);
}

#[test]
fn golden_p6xml_roundtrip() {
    let slv = xer_to_slv(SAMPLE_XER, Some("golden.xer")).expect("xer_to_slv");
    let xml = slv_to_p6xml(&slv);
    let node = parse_xml(&xml);
    assert!(node.kids.iter().any(|k| k.name == "APIBusinessObjects"));
    let v = validate_xml(&xml).expect("validate_xml");
    assert!(v.diagnostics.iter().all(|d| d.severity != "error"));
    let preserved = preserve_xml_roundtrip(&xml, &xml).expect("preserve_xml_roundtrip");
    assert!(preserved.contains("APIBusinessObjects"));
    let back = p6xml_to_slv(&xml, Some("golden.xml")).expect("p6xml_to_slv");
    assert_eq!(back.project.activities.len(), 2);
    assert_eq!(back.project.relationships.len(), 1);
}

#[test]
fn golden_mspxml_and_mpp_probe() {
    assert!(is_mspxml(SAMPLE_MSPXML));
    let parsed = parse_mspxml_tables(SAMPLE_MSPXML).expect("parse_mspxml_tables");
    assert_eq!(parsed.px.tables["TASK"].rows.len(), 2);
    assert_eq!(parsed.px.tables["TASKPRED"].rows.len(), 1);
    let written = write_mspxml(&parsed.px, &Default::default()).expect("write_mspxml");
    let reparsed = parse_mspxml_tables(&written.xml).expect("reparse mspxml");
    assert_eq!(reparsed.px.tables["TASK"].rows.len(), 2);

    // MPP14 OLE magic probe + malformed decode_progress zero-panic check
    let mut ole = vec![0u8; 64];
    ole[..8].copy_from_slice(&[0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]);
    let probe = inspect_mpp_bytes(&ole);
    assert!(probe.is_ole);
    assert!(mpp::decode_progress(&ole).is_err());
    assert!(mpp::decode_progress(b"not-an-mpp").is_err());
}

#[test]
fn golden_sprj_roundtrip() {
    let mut sprj_bytes = Vec::new();
    sprj_bytes.extend_from_slice(&SPRJ_MAGIC.to_le_bytes());
    let sig = b"Spider Project";
    sprj_bytes.extend_from_slice(&(sig.len() as u32).to_le_bytes());
    sprj_bytes.extend_from_slice(sig);
    sprj_bytes.extend_from_slice(&14u32.to_le_bytes());
    let name = b"Golden";
    sprj_bytes.extend_from_slice(&(name.len() as u32).to_le_bytes());
    sprj_bytes.extend_from_slice(name);
    sprj_bytes.extend_from_slice(&0u32.to_le_bytes());
    sprj_bytes.push(111);
    sprj_bytes.push(0x00);
    sprj_bytes.push(0x0A);
    sprj_bytes.extend_from_slice(&4u32.to_le_bytes());
    sprj_bytes.push(0x04);
    sprj_bytes.extend_from_slice(&0u16.to_le_bytes());
    let tags = vec![
        RawTag {
            tag: 1,
            typ: 5,
            val: serde_json::Value::String("A1".to_owned()),
            typed: SprjValue::Str("A1".to_owned()),
        },
        RawTag {
            tag: 2,
            typ: 5,
            val: serde_json::Value::String("Excavation".to_owned()),
            typed: SprjValue::Str("Excavation".to_owned()),
        },
    ];
    sprj_bytes.extend_from_slice(&serialize_record(111, &tags, [0, 0, 0, 0], &[1, 2, 3, 4]));
    sprj_bytes.extend_from_slice(&[0, 0, 0, 0]);
    sprj_bytes.extend_from_slice(b"\x01\x00\x00\x00\x00\x10\x10\x00\x0a");

    let layout = parse_sprj_layout(&sprj_bytes, "utf-8").expect("parse_sprj_layout");
    assert_eq!(layout.project.format_version, 14);
    let preserved = preserve_sprj_roundtrip(&sprj_bytes, &sprj_bytes, "utf-8")
        .expect("preserve_sprj_roundtrip");
    assert_eq!(preserved, sprj_bytes);
    let v = validate_sprj(&sprj_bytes, "utf-8").expect("validate_sprj");
    assert!(v.diagnostics.iter().all(|d| d.severity != "error"));
    let slv = sprj_bytes_to_slv(&sprj_bytes, Some("golden.sprj")).expect("sprj_bytes_to_slv");
    let slv_bytes = encode_slv(&slv).expect("encode_slv");
    let decoded = decode_slv(&slv_bytes).expect("decode_slv");
    let back = slv_to_sprj_bytes(&decoded).expect("slv_to_sprj_bytes");
    assert_eq!(back, sprj_bytes);
}

#[test]
fn golden_ifc43_roundtrip() {
    let input = IfcScheduleInput {
        project_name: "Golden Bridge".to_string(),
        project_code: "GB1".to_string(),
        start_iso: "2027-01-04".to_string(),
        data_date_iso: None,
        hours_per_day: 8.0,
        default_cal: Some("Standard".to_string()),
        activities: vec![
            IfcTaskRecord {
                id: "A10".to_string(),
                name: "Foundation".to_string(),
                dur: 5,
                start_iso: Some("2027-01-04".to_string()),
                finish_iso: Some("2027-01-08".to_string()),
                wbs: "Civil".to_string(),
                cal: Some("Standard".to_string()),
                pct: Some(0.0),
                is_milestone: false,
                ..Default::default()
            },
            IfcTaskRecord {
                id: "A20".to_string(),
                name: "Pier".to_string(),
                dur: 4,
                start_iso: Some("2027-01-11".to_string()),
                finish_iso: Some("2027-01-14".to_string()),
                wbs: "Civil".to_string(),
                cal: Some("Standard".to_string()),
                pct: Some(0.0),
                is_milestone: false,
                preds: vec![IfcPred {
                    id: "A10".to_string(),
                    link_type: "FS".to_string(),
                    lag: 1,
                }],
                ..Default::default()
            },
        ],
        calendars: vec![IfcCalendarDef {
            id: "Standard".to_string(),
            name: "Standard".to_string(),
            work_days: [false, true, true, true, true, true, false],
            hours_per_day: 8.0,
            holidays: Vec::new(),
        }],
    };
    let written = write_ifc43_schedule(&input);
    assert!(written.ok);
    assert!(written.ifc.contains("IFC4X3"));
    let parsed = parse_ifc43_schedule(&written.ifc);
    assert!(parsed.ok);
    assert_eq!(parsed.activities.len(), 2);
    assert_eq!(parsed.activities[1].preds.len(), 1);
    assert_eq!(parsed.activities[1].preds[0].link_type, "FS");
}

#[test]
fn golden_yrm_and_tabular_csv() {
    let yrm_json = r##"{"id":"g1","name":"Golden YRM","today":"2027-01-04","lanes":[{"id":"l1","name":"Civil","color":"#212C5F"}],"items":[{"id":"A1","type":"task","lane":"l1","name":"Dig","start":"2027-01-04","end":"2027-01-08"},{"id":"A2","type":"task","lane":"l1","name":"Pour","start":"2027-01-11","end":"2027-01-15","deps":[{"id":"A1","type":"FS","lag":0}]}]}"##;
    let r = yrm_to_project(yrm_json, &YrmReadOpts::default()).expect("yrm_to_project");
    assert_eq!(r.project.activities.len(), 2);
    let out = project_to_yrm(&YrmWriteInput {
        project: r.project,
        start_map: [("A1".to_string(), 0), ("A2".to_string(), 7)]
            .into_iter()
            .collect(),
        finish_map: [("A1".to_string(), 5), ("A2".to_string(), 12)]
            .into_iter()
            .collect(),
        start_iso: Some("2027-01-04".to_string()),
        today_iso: Some("2027-01-04".to_string()),
        id: Some("g1".to_string()),
        pretty: false,
    })
    .expect("project_to_yrm");
    let r2 = yrm_to_project(&out, &YrmReadOpts::default()).expect("yrm reparse");
    assert_eq!(r2.project.activities.len(), 2);

    let csv = "Activity ID,Activity Name,Duration,Predecessors\nA1,Prep,3,\nA2,Build,5,A1FS+1\n";
    let list = read_csv_activity_list(
        csv,
        &ActivityListOpts {
            start: Some("2027-01-04".to_string()),
            today: Some("2027-01-04".to_string()),
            name: Some("golden.csv".to_string()),
            sheet_name: None,
        },
    );
    assert!(list.ok);
    assert_eq!(list.activities.len(), 2);
    let grid = parse_csv_rows(csv);
    let analyzed = analyze_tabular_grid(&grid, &TabularAnalyzeOpts::default());
    assert!(analyzed.ok);
    assert_eq!(analyzed.activities.len(), 2);
}

#[test]
fn golden_plf_roundtrip_and_cp1252() {
    let raw = "(0||Layout(Name|Classic\\7CGantt|Version|1)((1||Columns(Width|120)())))\0\r\n";
    let doc = parse_plf(raw).expect("parse_plf");
    assert_eq!(write_plf(&doc), raw);
    let PlfDoc::Paren { mut root, .. } = doc else {
        panic!("expected paren");
    };
    let cols = find_node(&root, "Layout/Columns").expect("find_node");
    assert_eq!(get_pair(cols, "Width"), Some(Some("120")));
    assert_eq!(get_pair(&root, "Name"), Some(Some("Classic|Gantt")));
    set_pair(&mut root, "Name", Some("New(Name)".to_string()));
    let modified = PlfDoc::Paren {
        root,
        nul: false,
        crlf: true,
        encoding: "utf-8".to_string(),
    };
    assert!(write_plf(&modified).contains("New\\28Name\\29"));

    // cp1252 byte roundtrip (€ = 0x80)
    let mut cp_bytes = b"(0||R(Sym|".to_vec();
    cp_bytes.push(0x80);
    cp_bytes.extend_from_slice(b")())\r\n");
    let cp_doc = parse_plf_bytes(&cp_bytes).expect("cp1252 parse");
    assert_eq!(write_plf_bytes(&cp_doc), cp_bytes);
}

#[test]
fn golden_rpt_scnf_exif_acumen_pdfgantt_xlsxnames() {
    // .rpt
    let rpt = "REPORT_NAME = Weekly Lookahead\nSUBJECT_AREA = TASK\nCOLUMNS = task_code, task_name, target_drtn_hr_cnt, total_float_hr_cnt\nGROUP_BY = wbs\nSORT_BY = es\nFILTER = tf <= 10\n";
    let parsed_rpt = parse_rpt_text(rpt, "Fallback");
    let serde_json::Value::Object(map) = serde_json::to_value(&parsed_rpt).unwrap() else {
        panic!("rpt json");
    };
    assert_eq!(map["ok"], true);
    assert_eq!(map["name"], "Weekly Lookahead");
    assert_eq!(
        map["columns"],
        serde_json::json!(["id", "name", "dur", "tf"])
    );

    // .scnf + spiderModes
    let scnf_src = "<Version>2</Version><ConfName>Mode 050 Resources</ConfName><Project><GantAct><Columns2>Name 180 -1 Code 90 -1 </Columns2><ScaleUnit>3600</ScaleUnit><ScaleBegin>1700000000</ScaleBegin><ScaleEnd>1705000000</ScaleEnd><Diags><Diag><ObjName>Crew Hours</ObjName><Style>64</Style><MainObjType>2181038080</MainObjType><MainObjIsMain>1</MainObjIsMain><Graph><Source>P Resource:R1,Field:WorkLoadSum,Name:Crew,Color:255</Source></Graph></Diag></Diags></GantAct></Project>";
    let ScnfReadResult::Ok { name, mode, .. } = read_scnf(scnf_src, Some("crew.scnf")) else {
        panic!("read_scnf ok");
    };
    assert_eq!(name, "Mode 050 Resources");
    assert_eq!(mode.mode.code, "050");
    assert_eq!(mode.mode.panes.len(), 1);
    assert_eq!(mode.mode.panes[0].query.source, "resource");
    assert_eq!(mode.mode.panes[0].query.measure.as_deref(), Some("hours"));
    assert_eq!(mode.mode.panes[0].query.cumulative, Some(true));
    let rewritten = write_scnf(&WriteScnfInput {
        name: Some("Renamed".to_string()),
        gantt: None,
        source: Some(scnf_src.to_string()),
    });
    assert!(rewritten.contains("<ConfName>Renamed</ConfName>"));
    // UTF-16LE decode_scnf
    let mut u16_bytes = vec![0xFF, 0xFE];
    for cu in "<GantAct/>".encode_utf16() {
        u16_bytes.extend_from_slice(&cu.to_le_bytes());
    }
    assert_eq!(decode_scnf(&u16_bytes), "<GantAct/>");
    let modes_res = import_spider_modes(&[SpiderLayoutRow {
        code: Some("M1".to_string()),
        name: Some("Mode 050 Resources".to_string()),
        source: Some(scnf_src.to_string()),
    }]);
    assert_eq!(modes_res.modes.len(), 1);

    // EXIF date (minimal valid JPEG + APP1 Exif + little-endian TIFF IFD0 DateTime)
    let mut tiff = Vec::new();
    tiff.extend_from_slice(b"II");
    tiff.extend_from_slice(&42u16.to_le_bytes());
    tiff.extend_from_slice(&8u32.to_le_bytes()); // IFD0 offset = 8
    tiff.extend_from_slice(&1u16.to_le_bytes()); // 1 entry
    tiff.extend_from_slice(&0x0132u16.to_le_bytes()); // DateTime tag
    tiff.extend_from_slice(&2u16.to_le_bytes()); // ASCII
    tiff.extend_from_slice(&20u32.to_le_bytes()); // count
    tiff.extend_from_slice(&26u32.to_le_bytes()); // offset (8 + 2 + 12 + 4 = 26)
    tiff.extend_from_slice(&0u32.to_le_bytes()); // next IFD
    tiff.extend_from_slice(b"2026:12:29 10:15:00\0");
    let mut jpeg = vec![0xFF, 0xD8, 0xFF, 0xE1];
    let seg_len = (2 + 6 + tiff.len()) as u16;
    jpeg.extend_from_slice(&seg_len.to_be_bytes());
    jpeg.extend_from_slice(b"Exif\0\0");
    jpeg.extend_from_slice(&tiff);
    assert_eq!(exif_date(&jpeg).as_deref(), Some("2026-12-29"));

    // Acumen Metrics XML
    let mxml = r##"<?xml version="1.0" encoding="UTF-8"?>
<MetricLibrary version="1">
  <Group name="Schedule Quality" remarks="DCMA">
    <Metric name="Missing Logic" weight="10" formula="COUNT" highlight="true">
      <PrimaryFilter complete="false">
        <Expression left="NumberOfPredecessors" op="=" right="0"/>
      </PrimaryFilter>
      <Threshold min="0" name="Pass" color="#FF00AA00" fail="false"/>
      <Threshold min="5" name="Fail" color="#FFCC0000" fail="true"/>
    </Metric>
  </Group>
</MetricLibrary>"##;
    let lib = read_metric_xml(mxml).expect("read_metric_xml");
    assert_eq!(lib.groups.len(), 1);
    assert_eq!(lib.groups[0].metrics[0].thresholds.len(), 2);

    // PDF Gantt
    let pdf_txt = "[page 1]\nA100 Site Mobilisation 5d 04-Jan-2027 08-Jan-2027\nA200 Foundation Pour 10d 11-Jan-2027 15-Jan-2027\n";
    let pg = gantt_rows(pdf_txt);
    assert_eq!(pg.pages, 1);
    assert_eq!(pg.rows.len(), 2);
    assert_eq!(date_check(&pg.rows[0]), None);
    assert!(date_check(&pg.rows[1]).is_some());
    let csv = gantt_csv(&pg.rows);
    assert!(csv.starts_with("Activity ID,Activity Name,Original Duration,Start\nA100,"));

    // Excel Name Manager remap + XML patch
    let remap = remap_names(&RemapNamesInput {
        names: vec![
            NamedRef {
                name: "Start_A10".to_string(),
                formula_ref: "'Master Gantt'!$E$10".to_string(),
            },
            NamedRef {
                name: "Missing_Bar".to_string(),
                formula_ref: "'Master Gantt'!$G$12".to_string(),
            },
        ],
        sheet: "Master Gantt".to_string(),
        old_spans: vec![
            BarSpan {
                key: "A10".to_string(),
                row: 10,
                col: 5,
                col_end: 8,
            },
            BarSpan {
                key: "A99".to_string(),
                row: 12,
                col: 7,
                col_end: 9,
            },
        ],
        new_spans: vec![BarSpan {
            key: "A10".to_string(),
            row: 11,
            col: 6,
            col_end: 9,
        }],
    });
    assert_eq!(remap.moved, 1);
    assert_eq!(remap.orphans.len(), 1);
    assert_eq!(remap.names[0].formula_ref, "'Master Gantt'!$F$11");
    let wb = "<workbook><sheets/><definedNames><definedName name=\"Start_A10\" localSheetId=\"0\">'Master Gantt'!$E$10</definedName></definedNames></workbook>";
    let defs = parse_defined_names(wb);
    assert_eq!(defs.len(), 1);
    assert_eq!(defs[0].local_sheet_id, Some(0));
    let patched = patch_workbook_xml(wb, &[Some("'Master Gantt'!$F$11")]);
    assert!(patched.contains("fullCalcOnLoad=\"1\""));
    assert!(patched.contains("'Master Gantt'!$F$11"));
}

#[test]
fn golden_xer_sched_options_task_fields_and_export_check() {
    let doc = parse_xer(SAMPLE_XER).expect("parse_xer");
    let sel = project_selection(&doc, None);
    assert_eq!(sel.subjects.len(), 1);
    assert_eq!(sel.stubs.len(), 1);
    let proj = pick_project(&doc).expect("pick_project");
    assert_eq!(proj["proj_id"], "100");
    let so = read_sched_options(&doc, None).expect("read_sched_options");
    assert!(so.present);
    assert_eq!(so.opts.lag_cal, "rcal_Successor");
    assert_eq!(so.opts.float_type, "FT_Smallest");
    assert!(so.opts.use_project_end);
    let vi = xer_version_info(&doc.header);
    assert_eq!(vi.major, Some(20));
    assert_eq!(vi.minor, Some(12));
    assert_eq!(vi.supported, Some(true));

    assert_eq!(dur_code("Fixed Duration & Units"), "DT_FixedDrtn");
    assert_eq!(dur_xml("DT_FixedDrtn"), "Fixed Duration & Units");
    assert_eq!(pct_code("Physical"), "CP_Phys");
    assert_eq!(pct_xml("CP_Phys"), "Physical");
    let row = P6TaskRow {
        task_type: Some("TT_Task".to_string()),
        duration_type: Some("DT_FixedDrtn".to_string()),
        complete_pct_type: Some("CP_Phys".to_string()),
        phys_complete_pct: Some("37.5".to_string()),
        expect_end_date: Some("2027-01-20".to_string()),
        ..Default::default()
    };
    let fields = fields_from_row(&row, |_| Some(12));
    assert_eq!(fields.phys, Some(37.5));
    assert_eq!(fields.exp_finish, Some(12));
    let patch = task_patch(
        &P6ActivityTaskFields {
            p6_type: Some("TT_Task".to_string()),
            phys: Some(37.5),
            exp_finish: Some(15),
            ..Default::default()
        },
        Some(&row),
    );
    assert_eq!(
        patch.get("expect_end_date"),
        Some(&P6TaskPatchValue::Day { day: 15 })
    );

    let dem = derive_demand(&[
        AssignmentRow {
            rsrc: Some("CRANE".to_string()),
            units_per_day: Some(1.5),
            actual: Some(4.0),
        },
        AssignmentRow {
            rsrc: Some("CRANE".to_string()),
            units_per_day: Some(0.25),
            actual: Some(2.5),
        },
    ]);
    assert_eq!(dem.req["CRANE"], 2);
    assert_eq!(dem.frac, 1);
    assert_eq!(dem.act_qty.as_ref().unwrap()["CRANE"], 6.5);

    let check = check_export(
        &ExportCheckProject {
            activities: vec![
                ExportCheckActivity {
                    id: "A1".to_string(),
                    name: Some("Start".to_string()),
                    dur: 5.0,
                    cal: Some("STD".to_string()),
                    preds: vec![ExportCheckPred {
                        id: "A2".to_string(),
                        link_type: Some("FS".to_string()),
                        lag: Some(0.0),
                    }],
                    req: BTreeMap::new(),
                },
                ExportCheckActivity {
                    id: "A2".to_string(),
                    name: Some("Loop\tBack".to_string()),
                    dur: 3.0,
                    cal: Some("MISSING_CAL".to_string()),
                    preds: vec![ExportCheckPred {
                        id: "A1".to_string(),
                        link_type: Some("FS".to_string()),
                        lag: Some(0.0),
                    }],
                    req: BTreeMap::new(),
                },
            ],
            calendars: [("STD".to_string(), serde_json::json!({}))]
                .into_iter()
                .collect(),
            resources: vec![ExportCheckResource {
                id: "R1".to_string(),
            }],
        },
        8.0,
    );
    assert!(!check.ok);
    assert!(check.errors.iter().any(|e| e.code == "loop"));
    assert!(check.warnings.iter().any(|w| w.code == "missing-calendar"));
    assert!(check.warnings.iter().any(|w| w.code == "text-cleaned"));
}

#[test]
fn golden_malformed_inputs_never_panic() {
    let bad_bytes: &[&[u8]] = &[
        b"",
        b"\xFF\xFE\x00\x01\x02\x80\x81",
        b"PK\x03\x04truncated",
        b"\xD0\xCF\x11\xE0truncated",
        b"ERMHDR\t20.12\n%T\tTASK\n%F\ttask_id\n%R",
        b"(((unclosed",
        b"<MetricLibrary version=\"1\"><Group",
        b"<GantAct><Diags><Diag><Style>-999</Style></Diag>",
        b"\xFF\xD8\xFF\xE1\x00\x10Exif\0\0II*\0\xFF\xFF\xFF\xFF",
    ];
    for &b in bad_bytes {
        let _ = detect_format(b, "bad.bin");
        let _ = precheck(b, "bad.bin");
        let _ = parse_plf_bytes(b);
        let _ = exif_date(b);
        let _ = decode_scnf(b);
        let _ = decode_slv(b);
        let _ = validate_slv(b);
        let _ = parse_sprj_layout(b, "utf-8");
        let _ = validate_sprj(b, "utf-8");
        let _ = inspect_mpp_bytes(b);
        let _ = mpp::decode_progress(b);
        let s = String::from_utf8_lossy(b);
        let _ = xml_problem(&s);
        let _ = parse_xer(&s);
        let _ = parse_xml(&s);
        let _ = parse_mspxml_tables(&s);
        let _ = parse_ifc43_schedule(&s);
        let _ = yrm_to_project(&s, &YrmReadOpts::default());
        let _ = parse_rpt_text(&s, "fallback");
        let _ = read_scnf(&s, Some("bad.scnf"));
        let _ = read_metric_xml(&s);
        let _ = gantt_rows(&s);
        let _ = parse_defined_names(&s);
        let _ = date_check(&PdfGanttRow {
            id: "X".to_string(),
            name: "Y".to_string(),
            dur: 3,
            start: "bad".to_string(),
            finish: "bad".to_string(),
            page: 1,
        });
        // Wave 2 malformed-input zero-panic sweeps
        let _ = zip_names(b);
        let _ = safe_unzip(b, SafeUnzipOpts::default());
        let _ = read_xer_archive(b);
        let _ = read_afw_metrics(b);
        let _ = read_risk_outputs(b, false);
        let _ = parse_site_progress_sheet_xlsx(b, &json!({}), "2026-01-05");
        let _ = sniff_acumen(b);
        let _ = parse_uncertainty_template(&s);
        let _ = parse_event_template(&s);
        let _ = safe_memo(&s);
        let _ = build_import_error_summary("bad.bin", &s, b.len());
    }
}

#[test]
fn golden_safe_zip_and_xer_archive() {
    let z = zip_write(
        &[
            ("__MACOSX/._skip.xer", b"mac"),
            ("folder/a.xer", SAMPLE_XER.as_bytes()),
            ("notes.txt", b"ignored"),
        ],
        6,
    );
    let names = zip_names(&z).expect("zip_names");
    assert_eq!(
        names,
        vec!["__MACOSX/._skip.xer", "folder/a.xer", "notes.txt"]
    );
    let unpacked = safe_unzip(&z, SafeUnzipOpts::default()).expect("safe_unzip");
    assert_eq!(unpacked["folder/a.xer"], SAMPLE_XER.as_bytes());

    let entries = read_xer_archive(&z)
        .expect("read_xer_archive")
        .expect("some");
    assert_eq!(entries.len(), 1);
    assert_eq!(entries[0].name, "folder/a.xer");

    let pack_zip = zip_write(&[("case.json", b"{}"), ("a.xer", SAMPLE_XER.as_bytes())], 6);
    assert_eq!(read_xer_archive(&pack_zip).expect("pack"), None);

    let bad_path = zip_write(&[("../escape.xer", b"ERMHDR")], 6);
    assert_eq!(
        read_xer_archive(&bad_path),
        Err(XerArchiveError::InvalidPath)
    );
}

#[test]
fn golden_plf_layout_and_roundtrip() {
    let raw = "(0||ViewSettings(view_name|Golden WBS)(\
        (0||TaskView()(\
            (0||Columns()(\
                (0||task_code(width|110|column_title|Activity ID)())\
                (0||task_name(width|250|column_title|Activity Name)())\
                (0||custom_col(width|90|column_title|Custom)())\
            ))\
            (0||GroupSortBy(show_group_totals|Y)(\
                (0||GroupBys()((0||Item1(join_path|PROJWBS|show_code_value|B)())))\
                (0||SortBys()((0||Item1(source_field|start_date|sort_type|ASC)())))\
            ))\
        ))\
        (0||DateRange(major_date_unit|M|minor_date_unit|W)())\
        (0||Settings(active_tab|tbsTaskPred|show_bottom|Y)())\
        (0||TaskTabs()((0||tbsGeneral(width|80)())(0||tbsTaskPred(width|90)())))\
        (0||TaskPredColumns()((0||task_code(width|95|column_title|Pred ID)())))\
    ))\r\n";
    let doc = parse_plf(raw).expect("parse_plf");
    let lay = layout_from_plf(&doc);
    assert_eq!(lay.name, "Golden WBS");
    assert_eq!(lay.columns.len(), 3);
    assert_eq!(lay.unknown_columns.len(), 1);
    assert_eq!(lay.group.structure, "wbs");
    assert_eq!(
        timescale_settings_from_plf(&lay)
            .and_then(|t| t.major)
            .as_deref(),
        Some("month")
    );
    assert_eq!(bar_settings_from_plf(&lay).bar_colors, None);
    let patch = layout_patch_from_plf(&lay);
    assert_eq!(patch["bottom"]["tab"], "preds");
    let prefs = apply_activity_details(&lay.details);
    assert_eq!(prefs["predecessors"], json!(["actId"]));
    let out_bytes = plf_from_layout(Some(&lay), Some(&json!({ "name": "Renamed" })));
    let reparsed = parse_plf_bytes(&out_bytes).expect("reparse");
    assert_eq!(layout_from_plf(&reparsed).name, "Renamed");
}

#[test]
fn golden_afw_metrics_and_risk_outputs() {
    assert_eq!(afw_op(13), Some("="));
    assert_eq!(afw_op(35), Some("<>"));
    let mut buf = Vec::new();
    let push_m = |b: &mut Vec<u8>, name: &str| {
        let l = (name.len() * 2) as u32;
        b.extend_from_slice(&[l as u8, (l >> 8) as u8, (l >> 16) as u8]);
        for c in name.bytes() {
            b.push(c);
            b.push(0);
        }
    };
    let push_s = |b: &mut Vec<u8>, id: u32, s: &str| {
        b.push(2);
        b.extend_from_slice(&id.to_le_bytes());
        let l = (s.len() * 2) as u32;
        b.extend_from_slice(&[l as u8, (l >> 8) as u8, (l >> 16) as u8]);
        for u in s.encode_utf16() {
            b.extend_from_slice(&u.to_le_bytes());
        }
    };
    push_m(&mut buf, "AdvancedPrimaryFormula");
    buf.push(1);
    push_m(&mut buf, "Name");
    push_s(&mut buf, 1, "High Float");
    push_m(&mut buf, "Weight");
    buf.extend_from_slice(&5i32.to_le_bytes());
    push_m(&mut buf, "Name");
    push_s(&mut buf, 2, "Quality");
    let metrics = read_afw_metrics(&buf);
    assert_eq!(metrics.groups.len(), 1);
    assert_eq!(metrics.groups[0].metrics[0].weight, 5);

    // Minimal valid .riskoutputs (1 iter, 1 act, 0 driving)
    let s1: u64 = 44;
    let s2: u64 = 44 + 4 + 9;
    let s3: u64 = s2 + 4 + 4;
    let mut ro = Vec::new();
    ro.extend_from_slice(&3u32.to_le_bytes());
    ro.extend_from_slice(&0u64.to_le_bytes());
    ro.extend_from_slice(&s1.to_le_bytes());
    ro.extend_from_slice(&0u32.to_le_bytes());
    ro.extend_from_slice(&s2.to_le_bytes());
    ro.extend_from_slice(&0u32.to_le_bytes());
    ro.extend_from_slice(&s3.to_le_bytes());
    ro.extend_from_slice(&1u32.to_le_bytes());
    ro.extend_from_slice(&0u32.to_le_bytes());
    ro.extend_from_slice(&0u32.to_le_bytes());
    ro.push(1);
    ro.extend_from_slice(&1u32.to_le_bytes());
    ro.extend_from_slice(&0u32.to_le_bytes());
    ro.extend_from_slice(&1u32.to_le_bytes());
    ro.extend_from_slice(&0u32.to_le_bytes());
    let parsed_ro = read_risk_outputs(&ro, false).expect("riskoutputs");
    assert_eq!(parsed_ro.critical, vec![1]);
}

#[test]
fn golden_import_summary_and_errors() {
    let diags = vec![ImportDiagnosticLike {
        code: Some("XER_MISSING_END_MARKER".into()),
        severity: Some("warning".into()),
        message: Some("XER file is missing the trailing %E end marker".into()),
        suggestion: None,
    }];
    let fix = suggest_fix_for_warning("XER file is missing the trailing %E end marker", &diags);
    assert!(fix.contains("Primavera PM XER"));
    let norm = normalize_warnings(
        &[json!("XER file is missing the trailing %E end marker")],
        &diags,
    );
    assert_eq!(norm.len(), 1);
    let skipped = build_skipped_and_changed("XER", None, &json!({ "diagnostics": diags }));
    assert_eq!(skipped.len(), 1);
    let err = build_import_error_summary("sched.mpp", "Native .mpp binary", 512);
    assert_eq!(err.headline, "Convert Microsoft Project .mpp to XML");
    assert!(
        build_import_log_text(&serde_json::to_value(&err).expect("val")).contains("Status: FAILED")
    );
}

#[test]
fn golden_pptx_and_progress_sheet_xlsx() {
    let deck = PptxReportModel {
        title: "Golden Deck".into(),
        subtitle: Some("Rev 1".into()),
        sections: vec![PptxSectionModel {
            heading: Some("KPIs".into()),
            kpis: vec![PptxKpiItem {
                label: "CPI".into(),
                value: json!(1.05),
            }],
            cols: vec!["ID".into(), "Task".into()],
            rows: vec![vec![json!("A1"), json!("Excavate")]],
            bullets: vec!["Critical path steady".into()],
            image: Some(PptxImagePlaceholder {
                alt: "Gantt".into(),
            }),
            ..Default::default()
        }],
    };
    let parts = pptx_parts(&deck);
    assert!(parts.contains_key("ppt/slides/slide2.xml"));
    let pptx_bytes = to_pptx(&deck);
    assert_eq!(pptx_bytes, to_pptx(&deck));

    let proj = json!({
        "code": "BRG",
        "name": "Bridge",
        "dataDate": 0,
        "activities": [
            { "id": "A10", "name": "Excavate", "wbs": "1.1", "dur": 5, "pct": 0, "status": "Not Started" }
        ]
    });
    let exp = export_site_progress_sheet_xlsx(&proj, None, "2026-01-05");
    let parsed = parse_site_progress_sheet_xlsx(&exp.bytes, &proj, "2026-01-05");
    assert!(parsed.ok);
    assert_eq!(parsed.unchanged_count, 1);
    let updated = apply_site_progress_diff(&proj, &parsed, "2026-01-05");
    assert_eq!(updated["activities"][0]["id"], "A10");
}

#[test]
fn golden_xlsx_templates_and_acumen_risk() {
    assert_eq!(builtin_templates()[0].id, "p6-activity-table");
    assert_eq!(norm_header("Activity ID"), "activity id");
    assert!(cell_serial(&json!("28-Oct-25 06:00*"), false).is_some());
    let mut rows = BTreeMap::new();
    let mut r1 = BTreeMap::new();
    r1.insert(1, json!("Activity ID"));
    r1.insert(2, json!("Start"));
    r1.insert(3, json!("Finish"));
    rows.insert(1, r1);
    assert_eq!(
        header_fingerprint(&rows, 60).expect("fp").headers,
        "activity id|finish|start"
    );

    assert_eq!(shape_of(Some("Beta Pert")), Some("pert"));
    assert_eq!(dur_text(&json!("12h")).unit, "h");
    let uxml = "<RiskDistributionTemplate><Size>1</Size><TemplatedRiskDistribution><Index>0</Index><Name>Low</Name><Type>Triangle</Type><Min>95</Min><Mode>100</Mode><Max>110</Max></TemplatedRiskDistribution></RiskDistributionTemplate>";
    assert_eq!(parse_uncertainty_template(uxml).expect("u").items.len(), 1);
    let exml = "<RiskEventTemplate><RiskImpact><Name>Schedule</Name><Type>Schedule</Type><IsRelative>false</IsRelative><ImpactCell><Index>0</Index><ImpactName>Low</ImpactName><Value>10</Value></ImpactCell></RiskImpact><ImpactRanges><string>Low</string></ImpactRanges><RiskProbabilityImpact><Name>High</Name><MinValue>0.6</MinValue><MaxValue>0.9</MaxValue><ProbabilityImpactCell><ImpactName>Low</ImpactName><Value>12</Value></ProbabilityImpactCell></RiskProbabilityImpact></RiskEventTemplate>";
    let ev = parse_event_template(exml).expect("e");
    assert_eq!(impact_range(&ev, "Schedule", "Low").expect("ir").hi, 10.0);
    assert_eq!(prob_range(&ev, "High").expect("pr").min, Some(0.6));
    assert_eq!(risk_score(&ev, "High", &["Low"]), Some(12.0));
    assert_eq!(
        score_color(Some(&ev.thresholds), Some(12.0)).as_deref(),
        Some("#FFFF00")
    );
}

#[test]
fn golden_spider_carry_knowledge_and_xer_p6_helpers() {
    assert!(sprj_knowledge().keys.len() > 100);
    let sp: Map<String, Value> = serde_json::from_value(json!({
        "project": { "Code": "P1" },
        "activities": [{ "Code": "A1", "Name": "Dig", "VolPlan": 50, "Extra": "V" }],
        "extraTbl": [{ "a": 1 }]
    }))
    .expect("sp");
    let mut keep = BTreeMap::new();
    keep.insert("activities".into(), vec!["Code".into(), "Name".into()]);
    let carry = build_spider_carry(&sp, &keep, &[]).expect("carry");
    let rebuilt = spider_from_source(&sp, Some(&carry));
    assert_eq!(rebuilt["activities"][0]["Extra"], "V");
    assert!(!carried_attributes(&rebuilt, Some(&carry)).is_empty());

    let udf_xer = add_user_fields(
        SAMPLE_XER,
        &UdfProjectInput {
            activities: vec![UdfActivityInput {
                id: "A100".into(),
                uf: [("KP".into(), json!(42))].into_iter().collect(),
            }],
            f16: Some(UdfF16Ext {
                code_types: vec![UdfCodeTypeInput {
                    name: "Area".into(),
                    values: vec!["North".into()],
                }],
                ..Default::default()
            }),
        },
    );
    assert!(
        parse_xer(&udf_xer)
            .expect("udf xer")
            .table("UDFTYPE")
            .is_some()
    );

    assert_eq!(
        safe_memo("<p>Hello<script>x</script></p><br/>World"),
        "Hello\nWorld"
    );
    let w4 = apply_w4_import_text(
        "ERMHDR\t20.12\r\n%T\tMEMOTYPE\r\n%F\tmemo_type_id\tmemo_type\r\n%R\t1\tNote\r\n%T\tTASKMEMO\r\n%F\tmemo_id\ttask_id\tmemo_type_id\ttask_memo\r\n%R\t7\t1001\t1\t<p>Hi</p>\r\n%E\r\n",
        &HashMap::from([("1001".into(), "A100".into())]),
        &HashMap::from([("A100".into(), 0usize)]),
    )
    .expect("w4");
    assert_eq!(w4.memo_count, 1);

    let cal = Calendar::new(
        "STD",
        "Standard",
        [true, true, true, true, true, false, false],
        0,
        100,
    );
    let cals = HashMap::from([("STD".into(), cal)]);
    let aliased = apply_p6_aliases(
        &P6AliasProject {
            activities: vec![
                P6AliasActivity {
                    id: "A1".into(),
                    dur: 5,
                    ..Default::default()
                },
                P6AliasActivity {
                    id: "A2".into(),
                    dur: 5,
                    preds: vec![P6AliasPredecessor {
                        id: "A1".into(),
                        r#type: Some("FS".into()),
                        lag: Some(0),
                    }],
                    exp_finish: Some(9),
                    ..Default::default()
                },
            ],
            default_cal: "STD".into(),
            data_date: 0,
            sched_options: Some(P6AliasSchedOptions {
                use_expect_end: true,
                progress: None,
            }),
        },
        &cals,
    );
    assert_eq!(aliased.activities[1].dur, 3);
}

// =========================================================================
// Wave 3 Golden IO Lock Suites (14 newly ported pure-IO modules)
// =========================================================================

#[test]
fn golden_w3_acumen_import_and_gunzip() {
    assert_eq!(
        quantile(&[(10.0, 2.0), (20.0, 3.0), (30.0, 5.0)], 0.5),
        Some(20.0)
    );
    assert_eq!(
        quantile(&[(10.0, 2.0), (20.0, 3.0), (30.0, 5.0)], 0.8),
        Some(30.0)
    );
    assert_eq!(gunzip_limited(b"plain", 1024).unwrap(), b"plain");
    assert_eq!(sha256_bytes(b"abc").len(), 32);

    let utpl = "<RiskDistributionTemplate><Size>1</Size><TemplatedRiskDistribution><Index>0</Index><Name>Mod</Name><Type>Triangle</Type><Min>90</Min><Mode>100</Mode><Max>115</Max></TemplatedRiskDistribution></RiskDistributionTemplate>";
    let imported = import_acumen("std.uncertaintytemplate", utpl.as_bytes(), "risk").expect("utpl");
    assert_eq!(
        imported["files"]["utpl"]["items"].as_array().unwrap().len(),
        1
    );

    let zip_bytes = zip_write(&[("a.uncertaintytemplate", utpl.as_bytes())], 6);
    let from_zip = import_acumen("pack.zip", &zip_bytes, "risk").expect("zip");
    assert_eq!(from_zip["files"]["utpl"]["name"], "a.uncertaintytemplate");
}

#[test]
fn golden_w3_field_docx_and_pdf() {
    let doc_xml = r#"<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
<w:tbl>
  <w:tr><w:tc><w:p><w:r><w:t>DOC NO.</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>MOM-105</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>REV</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>R00</w:t></w:r></w:p></w:tc></w:tr>
  <w:tr><w:tc><w:p><w:r><w:t>DATE</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>10-Dec-25</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>TIME</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>07:30 - 08:30</w:t></w:r></w:p></w:tc></w:tr>
</w:tbl>
<w:tbl>
  <w:tr><w:tc><w:p><w:r><w:t>Name</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Company</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Role</w:t></w:r></w:p></w:tc></w:tr>
  <w:tr><w:tc><w:p><w:r><w:t>Hidden Person</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Contractor A</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Planner</w:t></w:r></w:p></w:tc></w:tr>
</w:tbl>
<w:p><w:r><w:t>1. Weather</w:t></w:r></w:p>
<w:p><w:r><w:t>Sea state 1.2 m.</w:t></w:r></w:p>
</w:body></w:document>"#;
    let bytes = zip_write(&[("word/document.xml", doc_xml.as_bytes())], 6);
    let doc = read_docx(&bytes).expect("read_docx");
    let mom = mom_from_docx(&doc);
    assert_eq!(mom.no.as_deref(), Some("105"));
    assert_eq!(mom.attendees.len(), 1);
    assert_eq!(mom.attendees[0].company, "Contractor A");
    let mut mom2 = mom.clone();
    mom2.items.insert(
        "Weather".into(),
        solvarium_io::MomItemValue::Missing("missing".into()),
    );
    assert_eq!(diff_items(&mom, &mom2).len(), 1);

    assert_eq!(probe_layer(b"%PDF-1.7 /Font /F1").unwrap(), "text");
    assert_eq!(read_signatures(b"%PDF-1.7").unwrap().signatures.len(), 0);
    let words = vec![
        PdfWord {
            str: "VESSEL".into(),
            x: 10.0,
            y: 100.0,
        },
        PdfWord {
            str: "DSV-1".into(),
            x: 80.0,
            y: 100.0,
        },
    ];
    let mapped = anchor_map(
        &words,
        &json!({ "anchors": ["VESSEL"], "right": { "vessel": "VESSEL" } }),
    );
    assert_eq!(mapped["values"]["vessel"], "DSV-1");
    let cc = cross_check(
        &BTreeMap::from([("x".into(), json!("10.5"))]),
        &BTreeMap::from([("x".into(), json!(10.52))]),
    );
    assert_eq!(cc.rounding, 1);
    assert_eq!(grade(Some("text"), false, true), "B");
    let plan =
        ocr_plan(&json!({ "name": "CoA-C12345.pdf", "pages": [{ "ink": 0.05 }], "zones": [] }));
    assert_eq!(plan["review"][0]["value"], "C12345");
    assert_eq!(ink_of(&[0, 0, 0, 255], 1, 1, None, 128.0), 1.0);
    assert_eq!(rect_of([0.5, 0.5, 0.25, 0.25], 100, 200).left, 50);
    assert_eq!(despeckle(&[0, 0, 0, 255], 1, 1)[0], 255);
}

#[test]
fn golden_w3_field_xlsx_and_scurve() {
    let roster_bytes = write_roster_xlsx(
        &[
            json!({ "id": "P01", "role": "Welder", "company": "Contractor A", "group": "Construction", "vessel": "HLV", "bed": "B1" }),
        ],
        "2026-01-10",
    );
    let pob = read_pob_sheets(&roster_bytes, "HLV").expect("pob");
    assert_eq!(pob["sources"][0]["rows"].as_array().unwrap().len(), 1);
    let mut wb = open_workbook(&roster_bytes).expect("open_workbook");
    assert_eq!(wb.sheets.len(), 1);
    let mapped = map_template(&mut wb, &json!({ "id": "TEST", "anchorCols": ["A"], "fields": [{ "field": "first", "anchor": "ID", "col": "B" }] })).expect("map");
    assert_eq!(mapped["fields"]["first"], "Role");
    assert_eq!(profile_for("P1-HLV-DPR-03.xlsm"), Some("HLV-1"));
    assert_eq!(norm_units("NE/ 14-18KNOT"), "NE 14-18 kn");
    let rt = running_totals(&[json!({
        "day": 1,
        "totals": {
            "causes": [{ "cause": "WOW", "today": 2.5 }],
            "today": { "value": 2.5, "ref": "F10", "f": "SUM(F5:F9)" },
            "prev": { "value": 0.0, "ref": "G10", "f": null },
            "accum": { "value": 3.0, "ref": "H10", "f": null }
        }
    })]);
    assert_eq!(rt["mismatches"].as_array().unwrap().len(), 1);

    let proj = json!({
        "name": "Pipeline Phase 2",
        "dataDate": 7,
        "resources": [{ "id": "CR1", "rate": 50 }],
        "activities": [
            { "id": "A1", "wbs": "W1", "dur": 10, "status": "Active", "phys": 40, "req": { "CR1": 2 } }
        ]
    });
    let cpm = json!({ "ES": { "A1": 0 }, "EF": { "A1": 10 }, "makespan": 10 });
    let sc = build_scurve_series(&proj, &cpm, &json!({}));
    assert_eq!(sc.totals.pv_units, 160.0);
    assert_eq!(
        export_scurve_xlsx(&proj, &cpm, &json!({})).name,
        "Pipeline_Phase_2-scurve.xlsx"
    );
    assert_eq!(
        export_earned_hours_xlsx(&proj, &cpm, &json!({})).wbs[0].pct_earned,
        40.0
    );
}

#[test]
fn golden_w3_xlsx_ntp_and_cd_book() {
    let sheet_xml = r#"<worksheet><sheetData><row r="1"><c r="A1"><f>10+5</f><v>0</v></c><c r="B1"><f t="shared" si="0">A1*2</f><v>0</v></c><c r="B2"><f t="shared" si="0"/><v>0</v></c></row></sheetData></worksheet>"#;
    let cells = ntp_sheet_cells(sheet_xml, &[]);
    assert_eq!(cells.len(), 3);
    assert_eq!(cells[2].f.as_deref(), Some("A2*2"));
    let input = EvalNtpInput {
        sheet: "NTP".into(),
        cells,
        names: vec![],
        gantt: Default::default(),
    };
    let eval = eval_ntp(&input);
    assert_eq!(eval.recomputed, 3);
    let written = write_cached_values(sheet_xml, &eval.cells);
    assert!(written.contains("<v>15</v>"));
    assert_eq!(trace_ntp(&input, "B1").how, "computed");
    assert_eq!(ntp_dependents(&input, Some("A1"), None).dependents.len(), 1);
    let _ = NtpMergeRect {
        r1: 1,
        c1: 1,
        r2: 1,
        c2: 2,
    };

    let cd_cells: Vec<CdSheetCell> = serde_json::from_value(json!([
        { "ref": "A1", "v": "Option 1" },
        { "ref": "J2", "v": "PLATFORM" },
        { "ref": "D3", "v": 46023 },
        { "ref": "G3", "f": "EDATE(D3, 6)", "v": 46204 },
        { "ref": "H3", "v": "NTP-02" },
        { "ref": "J3", "v": "PL-B" },
        { "ref": "K3", "f": "G3+Q3", "v": 46211 },
        { "ref": "Q3", "v": 7 }
    ]))
    .unwrap();
    let cd = read_cd_book(&cd_cells, None);
    assert_eq!(cd.len(), 1);
    assert_eq!(cd[0].matched, Some(true));
}

#[test]
fn golden_w3_dsv_book_patch_and_whatif_template() {
    assert_eq!(shift_formula("A1+$B$2", 2, 1), "B3+$B$2");
    assert!((serial_of(0.0) - 25569.0).abs() < 1e-9);
    let book = json!({
        "sheets": [{
            "name": "Log",
            "hidden": false,
            "rows": [
                ["Date", "Start", "End", "Dur h", "Note"],
                [29_500_000, 29_500_060, { "f": "=B2+0.5", "v": 29_500_780 }, { "f": "=(C2-B2)*24", "v": 12 }, "Init"],
                ["Last Row", 29_500_780]
            ]
        }]
    });
    let bytes = book_to_xlsx(&book);
    let dsv = read_dsv_book(&bytes).expect("read_dsv_book");
    assert_eq!(dsv.sheets[0].name, "Log");
    let op = log_rows_op(
        &book,
        &json!({ "log": { "sheet": "Log", "headerRow": 0 } }),
        &[json!({ "start": 29_500_060, "note": "Fixed" })],
        29_500_780.0,
    )
    .expect("log_rows_op");
    let patched = patch_xlsx(&bytes, &[op], None).expect("patch_xlsx");
    assert_eq!(patched.report.rows, 2);

    let wf = rewrite_whatif_template(
        &bytes,
        "Log",
        2,
        2,
        5,
        &[WhatIfRowPlan {
            row: 2,
            clone: None,
            clear: vec![[5, 5]],
            bars: vec![WhatIfBarSpec {
                c: 5,
                end: 5,
                from: WhatIfBarFrom {
                    row: 2,
                    c: 5,
                    end: 5,
                },
                merge: false,
                text: Some("Moved".into()),
                xf: None,
                first: None,
            }],
            counter: false,
            label: None,
            empty_total: false,
        }],
        None,
    )
    .expect("whatif");
    assert_eq!(wf.rows, vec![2]);
}

#[test]
fn golden_w3_spider_org_model_edit_and_xer_plan() {
    let sp = json!({
        "project": [{ "DefTeamName": "Alpha" }],
        "users": [{ "Code": "U1", "Name": "Admin", "RightCode": "Admin" }],
        "pbs": [{ "Code": "P1", "Name": "Prog" }],
        "pbsCont": [{ "StructCode": "P1", "Code": "N1", "Name": "Node 1", "Level": 1 }],
        "costs": [{ "Code": "C1", "Name": "Direct", "Cost": 10 }],
        "activitiesCosts": [{ "OperCode": "A1", "CostCode": "C1", "Fix": 250 }],
        "calendars": [{ "Code": "C1", "MeanWorkDay": "8", "Main": "Main" }],
        "activities": [{ "Code": "A1", "Name": "Dig", "Calen": "C1", "DPH": "Duration", "DurPlan": "40", "DurPlanD": "5" }],
        "resources": [{ "Code": "R1", "Number": "2", "NumPlan": "2" }],
        "links": [],
        "assigns": []
    });
    assert!(spider_org(&sp, Some("Demo")).is_some());
    assert!(spider_programme(&sp, Some("Demo")).is_some());
    assert!(spider_import_map().contains_key("costs"));
    assert!(extra_keys().contains(&"costs"));
    let base_proj = json!({
        "name": "Demo",
        "startDate": "2027-01-04",
        "defaultCal": "C1",
        "activities": [{ "id": "A1", "name": "Dig", "cal": "C1", "dur": 5, "preds": [], "req": {} }],
        "resources": [{ "id": "R1", "cap": 2 }]
    });
    let model = spider_model_ext(&sp, &base_proj);
    assert_eq!(model.ext["F23"]["defaultTeam"], "Alpha");
    assert_eq!(EDIT_KINDS_COVERED.len(), 11);
    assert_eq!(EDIT_KINDS_UNCOVERED.len(), 3);
    let mut edited = base_proj.clone();
    edited["spiderSource"] = sp;
    edited["activities"][0]["dur"] = json!(8);
    let synced = sync_spider_source_with_base(&edited, &base_proj);
    assert!(synced.changed);
    assert_eq!(
        synced.project["spiderSource"]["activities"][0]["DurPlan"],
        "64"
    );

    assert_eq!(short_name(Some("PRJ-99"), None), "PRJ-99");
    assert_eq!(
        p6_stamp(parse_p6_ms("2027-01-04 08:00").unwrap()),
        "2027-01-04 08:00"
    );
    let xer_proj = json!({
        "name": "Bridge",
        "defaultCal": "1",
        "dataDate": 0,
        "calendars": { "1": { "hoursPerDay": 8 } },
        "resources": [],
        "activities": [
            { "id": "A100", "dur": 5, "cal": "1", "status": "NotStart", "preds": [] },
            { "id": "A200", "dur": 3, "cal": "1", "status": "NotStart", "preds": [{ "id": "A100", "type": "FS", "lag": 1 }] }
        ]
    });
    let cpm = json!({
        "ok": true,
        "S": { "A100": 0, "A200": 6 },
        "F": { "A100": 5, "A200": 9 },
        "LS": { "A100": 0, "A200": 6 },
        "LF": { "A100": 5, "A200": 9 },
        "TF": { "A100": 0, "A200": 0 }
    });
    let plan = day_plan(&xer_proj, Some(&cpm), Some(&cpm), Some("2027-01-04"), false);
    let plan_xer = "ERMHDR\t20.12\r\n%T\tPROJECT\r\n%F\tproj_id\tproj_short_name\texport_flag\r\n%R\t100\tBRIDGE\tY\r\n%T\tTASK\r\n%F\ttask_id\tproj_id\ttask_code\ttask_type\tstatus_code\ttarget_drtn_hr_cnt\tremain_drtn_hr_cnt\tearly_start_date\tearly_end_date\r\n%R\t1001\t100\tA100\tTT_Task\tTK_NotStart\t40\t40\t2027-01-04 08:00\t2027-01-08 16:00\r\n%R\t1002\t100\tA200\tTT_Task\tTK_NotStart\t24\t24\t2027-01-10 08:00\t2027-01-12 16:00\r\n%T\tTASKPRED\r\n%F\ttask_pred_id\ttask_id\tpred_task_id\tpred_type\tlag_hr_cnt\r\n%R\t1\t1002\t1001\tPR_FS\t8\r\n%E\r\n";
    let stamped =
        apply_plan(plan_xer, Some("Bridge"), &plan, Some("BRIDGE"), None).expect("apply_plan");
    let diffs = plan_diffs(&stamped, &xer_proj, &plan).expect("plan_diffs");
    assert!(diffs.is_empty(), "expected 0 diffs, got {diffs:?}");
}

#[test]
fn golden_w3_malformed_zero_panic_sweep() {
    let garbage: &[&[u8]] = &[
        b"",
        b"\x00\x01\x02\xff\xfe",
        b"PK\x03\x04truncated",
        b"%PDF-1.7\x00/ByteRange[0 999999 0 999999]",
        b"\x1f\x8b\x08\x00truncated_gzip",
    ];
    for g in garbage {
        let _ = gunzip_limited(g, 1024);
        let _ = import_acumen("x.afw", g, "risk");
        let _ = import_acumen("x.zip", g, "risk");
        let _ = read_docx(g);
        let _ = probe_layer(g);
        let _ = read_signatures(g);
        let _ = open_workbook(g);
        let _ = read_pob_sheets(g, "V1");
        let _ = read_dsv_book(g);
        let _ = patch_xlsx(g, &[], None);
        let _ = rewrite_whatif_template(g, "S", 2, 1, 5, &[], None);
    }
    assert!(
        apply_plan(
            "not xer",
            None,
            &day_plan(&json!({}), None, None, None, false),
            None,
            None
        )
        .is_err()
    );
    assert!(
        plan_diffs(
            "not xer",
            &json!({}),
            &day_plan(&json!({}), None, None, None, false)
        )
        .is_err()
    );
}

#[test]
fn golden_w4_xlsx_gantt_and_templates() {
    assert_eq!(unxml("A &amp; B &#x21;"), "A & B !");
    assert_eq!(xml_escape("A <B> \"C\""), "A &lt;B&gt; &quot;C&quot;");
    assert_eq!(col_to_idx("AA"), 27);
    assert_eq!(idx_to_col(27), "AA");
    assert_eq!(iso_to_serial("2026-01-05"), 46_027);
    assert_eq!(serial_to_iso(46_027.0), "2026-01-05");
    assert_eq!(add_days("2026-01-05", 10), "2026-01-15");
    assert_eq!(days_between("2026-01-05", "2026-01-15"), 10);
    assert_eq!(gantt_parse_text_date("5-Jan-26"), Some(46_027));
    assert_eq!(gantt_slug("Jack-up Barge (Main)", 24), "JACK-UP-BARGE");
    assert_eq!(apply_tint("4472C4", 0.4), "8FAADC");

    let wb_bytes = csv_to_workbook(b"\xEF\xBB\xBFID,Start,Dur\nA10,2026-01-05,5\n");
    let sheets = list_workbook_sheets(&wb_bytes).expect("list sheets");
    assert_eq!(sheets.len(), 1);
    let g = grids(&wb_bytes).expect("grids");
    assert_eq!(g[0].grid[1][0], json!("A10"));
    assert_eq!(g[0].grid[1][1], json!(46_027));

    let unc = uncertainty_to_workbook(&[UncertaintyRow {
        id: "A10".into(),
        name: "Task".into(),
        dur: 5.0,
        dist: "pert".into(),
        o: Some(4.0),
        ml: Some(5.0),
        p: Some(8.0),
    }]);
    assert!(unc.starts_with(b"PK"));

    let eot = eot_to_workbook(&json!({
        "milestones": [{
            "id": "MS1", "name": "Handover", "act": "M99", "contract": "2026-06-30",
            "claims": [{ "ev": "Weather", "claimed": 10, "awarded": 6, "notice": "N1", "noticeDays": 3, "limitDays": 14 }]
        }]
    }));
    let eot_res = eot_from_workbook(&eot);
    assert!(eot_res.ok, "eot errors: {:?}", eot_res.errors);
    assert_eq!(eot_res.milestones, 1);
    assert_eq!(eot_res.claims, 1);

    let bench = benchmark_to_workbook(&[json!({
        "label": "Alpha", "rev": "R1", "sector": "Industrial", "contractor": "Main contractor",
        "added": "2026-03-01",
        "values": { "logic": 0.02, "hard": 0.05, "neg": 0.0, "float": 0.1, "lags": 0.03, "nonfs": 0.08, "dur": 0.04, "density": 1.6, "score": 88 }
    })]);
    let bench_res = benchmark_from_workbook(&bench);
    assert!(bench_res.ok, "bench errors: {:?}", bench_res.errors);
    assert_eq!(bench_res.count, 1);

    assert!(
        build_import_template("schedule")
            .unwrap()
            .starts_with(b"PK")
    );
    let _ = parse_sheet("<worksheet><sheetData/></worksheet>", &[]);
}

#[test]
fn golden_w4_spider_json() {
    let raw = "\u{FEFF}{\"project\":{\"Code\":\"PRJ1\",\"Name\":\"Êðàí\",\"CurTime\":\"1704412800\"},\
        \"weeks\":[{\"Code\":\"W1\",\"Name\":\"5d\",\"Mon\":\"8\",\"Tue\":\"8\",\"Wed\":\"8\",\"Thu\":\"8\",\"Fri\":\"8\"}],\
        \"days\":[{\"WeekCode\":\"W1\",\"DayNumber\":\"2\",\"Start\":\"08:00\",\"Fin\":\"16:00\"}],\
        \"calendars\":[{\"Code\":\"C1\",\"Name\":\"Main\",\"WeekCode\":\"W1\",\"Main\":\"Main\"}],\
        \"activities\":[{\"Code\":\"A10\",\"Name\":\"Êðàí\",\"Calen\":\"C1\",\"DPH\":\"Duration\",\"DurPlan\":\"40\",\"AsapStart\":\"01/01/24  08:00:00\"}],\
        \"assigns\":[{\"OperCode\":\"A10\",\"ResCode\":\"R1\",\"Number\":\"2\",\"NumberMin\":\"1\",\"Load\":\"100\",\"LoadMin\":\"50\",\"Variable\":\"Yes\"}]}";
    let sp = parse_spider_json(raw).expect("parse_spider_json");
    let fixed = repair_spider_text(&sp).expect("repair_spider_text");
    assert_eq!(fixed["project"]["Name"], json!("Кран"));
    assert_eq!(fix_cyrillic_str("Caf\u{00e9}"), "Caf\u{00e9}");

    let ms = parse_spider_date("02/29/24  08:00:00").expect("leap");
    assert_eq!(
        format_spider_date(add_spider_period(ms, 1, 1, "Year").unwrap()),
        "02/28/25  08:00:00"
    );
    assert_eq!(
        intersect_shifts(&[(480, 720)], &[(600, 900)]),
        vec![(600, 720)]
    );

    let (cal_model, _warns) = read_spider_calendar_model(&fixed).expect("cal model");
    assert_eq!(cal_model.default_cal.as_deref(), Some("C1"));
    let reduced = reduce_spider_source(&fixed, 600_000, 1_200_000)
        .expect("reduce")
        .unwrap();
    assert_eq!(reduced["kept"], json!("full"));

    assert_eq!(spider_load(&json!({ "Load": "", "LoadPlan": "0" })), 0.0);
    assert_eq!(
        spider_var_min(&fixed["assigns"][0], &fixed["activities"][0]),
        Some(0.5)
    );
    let vl = spider_variable_load(&fixed, "off").expect("vl");
    assert_eq!(vl.n, 1);
    assert!(vl.items[0].covered);
    let stale = spider_stale_export(&fixed).expect("stale").unwrap();
    assert_eq!(stale.n, 1);

    let proj = json!({
        "defaultCal": "C1",
        "resources": [{ "id": "R1", "cap": 2 }],
        "activities": [{ "id": "A10", "name": "Task", "dur": 5, "cal": "C1", "preds": [], "req": { "R1": 1 } }]
    });
    assert!(spider_fingerprint(&proj).ends_with(":1"));
    assert_eq!(spider_resource_fingerprint(&proj).len(), 8);
    assert!(project_to_spider_tab_text(&proj, 8.0).contains("A10\tTask\t40\t5\tC1\tDuration"));
    assert!(diff_projects(&proj, &proj).ok);
}

#[test]
fn golden_w4_xer_export_and_parity_audit() {
    let prev = ExportProject {
        activities: vec![
            ExportActivity {
                id: "A10".into(),
                dur: 5.0,
                status: None,
                act_start: None,
                act_finish: None,
                remain: None,
                cal: None,
                preds: vec![],
            },
            ExportActivity {
                id: "A20".into(),
                dur: 4.0,
                status: None,
                act_start: None,
                act_finish: None,
                remain: None,
                cal: None,
                preds: vec![ExportPred {
                    id: "A10".into(),
                    link_type: "FS".into(),
                    lag: 0.0,
                }],
            },
            ExportActivity {
                id: "A30".into(),
                dur: 6.0,
                status: None,
                act_start: None,
                act_finish: None,
                remain: None,
                cal: None,
                preds: vec![ExportPred {
                    id: "A20".into(),
                    link_type: "FS".into(),
                    lag: 0.0,
                }],
            },
        ],
        calendars: HashMap::new(),
        default_cal: None,
        data_date: Some(0.0),
    };
    let cur = ExportProject {
        activities: vec![
            ExportActivity {
                id: "A10".into(),
                dur: 7.0,
                status: None,
                act_start: None,
                act_finish: None,
                remain: None,
                cal: None,
                preds: vec![],
            },
            ExportActivity {
                id: "A30".into(),
                dur: 6.0,
                status: None,
                act_start: None,
                act_finish: None,
                remain: None,
                cal: None,
                preds: vec![ExportPred {
                    id: "A10".into(),
                    link_type: "FS".into(),
                    lag: 0.0,
                }],
            },
        ],
        calendars: HashMap::new(),
        default_cal: None,
        data_date: Some(0.0),
    };
    let prov = provenance(&prev, &cur);
    assert_eq!(prov.removed, vec!["A20"]);
    assert_eq!(prov.bridged.len(), 1);
    let note = change_note(&prov, "R1", "R2");
    assert!(note.contains("Bridged links: A10 \u{2192} A30 across A20."));
    assert_eq!(
        export_filename("PRJ 1", "Rev 2", "2026-03-02", ".xer"),
        "PRJ-1_Rev-2_2026-03-02.xer"
    );
    assert!(format_msp_warning("msp-loe", &["A1".into()]).contains("(1): A1"));
    assert_eq!(round_trip_check_projects(&cur, &cur).state, "ok");

    let xer_with_memo =
        stable_ids(SAMPLE_XER, &["A100".into(), "A200".into()], &note).expect("stable_ids");
    let p6 = xer_to_p6xml(&xer_with_memo).expect("xer_to_p6xml");
    assert!(p6.text.contains("APIBusinessObjects"));

    let fix = build_rich_interchange_fixture();
    let sum = fixture_summary(&fix);
    assert_eq!(sum.activities, 10);
    assert_eq!(sum.links, 11);
    assert!(build_csv_from_project(&fix).contains("A30FF-1; A20FS-2"));
    let audit = run_interchange_parity_audit();
    assert_eq!(audit.rows.len(), 5);
    assert!(audit.malformed_cases.iter().all(|m| m.handled_safely));
}

#[test]
fn golden_w4_scenario_delivery_suite() {
    assert_eq!(
        stable_json(&json!({ "b": 2, "a": 1 })).unwrap(),
        r#"{"a":1,"b":2}"#
    );
    assert!(is_valid_iso_date("2026-03-02"));
    assert!(!is_valid_iso_date("2026-02-30"));
    validate_project_limits(&json!({
        "horizon": 100,
        "calendars": { "std": {} },
        "resources": [{ "id": "R1" }],
        "activities": [{ "id": "A1" }]
    }))
    .expect("limits ok");
    compare_grid(
        &json!({ "activities": [{ "id": "A1" }] }),
        &json!({ "makespan": 5, "S": { "A1": 0 }, "F": { "A1": 5 } }),
        &json!({ "name": "Base", "span": 5, "shown": [["A1", 0, 5]] }),
    )
    .expect("compare_grid ok");
    validate_crash_ops(&[json!({ "type": "manual" })], 10).expect("ops ok");
    verify_crash_replay(true, 2, 1, &json!({ "cost": 100 }), &json!({ "cost": 100 }))
        .expect("crash ok");

    let samples: Vec<f64> = (1..=100).map(|i| i as f64).collect();
    let curve: Vec<f64> = (0..21)
        .map(|i| {
            let p = (i as f64 / 20.0).max(0.001);
            samples[((100.0 * p).ceil() as usize).saturating_sub(1)]
        })
        .collect();
    let vr = verify_risk_curves(
        10,
        "2026-01-05",
        "2026-01-05",
        100,
        7,
        "M99",
        Some("cpm".into()),
        &curve,
        None,
        &samples,
        None,
    )
    .expect("risk ok");
    assert_eq!(vr.p10, add_days("2026-01-05", 9));

    let payload = json!({ "input": { "version": SCENARIO_VERSION, "title": "Review" } });
    let csum = digest_sha256_hex(stable_json(&payload).unwrap().as_bytes());
    let saved =
        json!({ "input": { "version": SCENARIO_VERSION, "title": "Review" }, "checksum": csum });
    assert!(verify_saved_case_bytes(stable_json(&saved).unwrap().as_bytes()).is_ok());

    let mut fm = BTreeMap::new();
    fm.insert("a.txt".into(), b"hello".to_vec());
    let hashes = hash_pack_files(&fm);
    assert_eq!(hashes["a.txt"].bytes, 5);
    assert!(
        build_register_xlsx(
            vec![vec![json!("Plan")]],
            vec![vec![json!("ID")]],
            vec![vec![json!("Check")]]
        )
        .starts_with(b"PK")
    );

    assert_eq!(format_review_day(Some("2026-01-05")), "5 Jan 2026");
    assert_eq!(format_shift(2), "2 days later");
    assert_eq!(format_signed(-3), "-3 d");
    assert_eq!(clean_text("A  \u{2192}  B"), "A to B");
    assert!(measure_text("Hello", false) > 0.0);
    assert!(
        fit_text("A very long title that needs truncation", 20.0, 80.0, false).ends_with("...")
    );
    let brief = brief_for(
        "Demo",
        "2026-01-05",
        "Base",
        "2026-02-01",
        "CPM",
        false,
        None,
        &[BriefPlanSummary {
            name: "Option A".into(),
            engine: "CPM".into(),
            finish: "2026-01-28".into(),
            delta: -4,
            changed_count: 2,
            changes: vec!["A1 · Dur".into()],
            findings: vec![],
        }],
        &[BriefPageSummary {
            section: "01".into(),
            title: "Cover".into(),
            caption: "Cap".into(),
            lines: vec!["Line 1".into()],
            note: "Note".into(),
        }],
        "abcdef123456",
    );
    assert!(brief.contains("SOLVARIUM  /  SCENARIO REVIEW"));
    assert!(brief.contains("01/  Option A | CPM | 2026-01-28 | -4 d | 2 moved"));
}

#[test]
fn golden_w4_malformed_zero_panic_sweep() {
    let garbage: &[&[u8]] = &[
        b"",
        b"\x00\x01\x02\xff\xfe",
        b"PK\x03\x04truncated",
        b"{\"broken\":",
        b"not-xer-at-all",
    ];
    for g in garbage {
        let _ = list_workbook_sheets(g);
        let _ = grids(g);
        let _ = eot_from_workbook(g);
        let _ = benchmark_from_workbook(g);
        let _ = verify_saved_case_bytes(g);
        if let Ok(s) = std::str::from_utf8(g) {
            let _ = parse_spider_json(s);
            let _ = stable_ids(s, &[], "n");
            let _ = xer_to_p6xml(s);
        }
    }
    assert!(stable_json(&json!({ "__proto__": 1 })).is_err());
    assert!(build_import_template("invalid").is_err());
}

#[test]
fn golden_w4_xer_to_p6xml_canonical_activity_format_lock() {
    let xer = [
        "ERMHDR\t19.12\t2024-07-15\tProject\tadmin\tadmin\tAIRL\tProject Management\tUSD",
        "%T\tCALENDAR",
        "%F\tclndr_id\tdefault_flag\tclndr_name\tclndr_type\tday_hr_cnt\tclndr_data",
        "%R\t1\tY\tStd\tCA_Base\t8\t(0||CalendarData()((0||DaysOfWeek()((0||2()((0||0(s|08:00|f|17:00)()))))) (0||Exceptions()())))",
        "%T\tPROJECT",
        "%F\tproj_id\tproj_short_name\tclndr_id\tplan_start_date\tlast_recalc_date\tscd_end_date",
        "%R\t10\tDEMO\t1\t2024-07-15 08:00\t2024-07-15 08:00\t2024-07-26 17:00",
        "%T\tPROJWBS",
        "%F\twbs_id\tproj_id\tproj_node_flag\twbs_short_name\twbs_name\tparent_wbs_id",
        "%R\t100\t10\tY\tDEMO\tDemo\t",
        "%T\tTASK",
        "%F\ttask_id\tproj_id\twbs_id\tclndr_id\ttask_code\ttask_name\ttask_type\tstatus_code\ttarget_drtn_hr_cnt\tremain_drtn_hr_cnt\tearly_start_date\tearly_end_date\tcstr_type\tcstr_date",
        "%R\t4001\t10\t100\t1\tON\tOn Time\tTT_Task\tTK_NotStart\t16\t16\t2024-07-15 08:00\t2024-07-16 17:00\t\t",
        "%R\t4002\t10\t100\t1\tLATE\tLevelled Late\tTT_Task\tTK_NotStart\t32\t32\t2024-07-23 08:00\t2024-07-26 17:00\tCS_MSOA\t2024-07-23 08:00",
        "%T\tTASKPRED",
        "%F\ttask_pred_id\ttask_id\tpred_task_id\tproj_id\tpred_proj_id\tpred_type\tlag_hr_cnt\taref\tarls",
        "%R\t1\t4002\t4001\t10\t10\tPR_FS\t0\t2024-07-16 17:00\t",
        "%E",
    ]
    .join("\r\n");

    let out = xer_to_p6xml(&xer).expect("xer_to_p6xml");
    assert_eq!(out.cross_dates, vec!["LATE"]);
    assert!(
        out.text
            .contains("<EarlyStartDate>2024-07-23T08:00:00</EarlyStartDate>")
    );
    assert!(
        out.text
            .contains("<EarlyFinishDate>2024-07-26T17:00:00</EarlyFinishDate>")
    );
    assert!(
        out.text
            .contains("<PrimaryConstraintType>Start On or After</PrimaryConstraintType>")
    );
    assert!(
        out.text
            .contains("<PrimaryConstraintDate>2024-07-23T08:00:00</PrimaryConstraintDate>")
    );
    // Canonical single-line <Activity>...</Activity> format
    assert!(
        out.text
            .contains("<Activity><ObjectId>4002</ObjectId><Id>LATE</Id>")
    );
    assert!(!out.text.contains("<Activity>\n"));
}
