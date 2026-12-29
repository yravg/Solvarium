//! Golden IO Lock Suite: locks exact canonical round-trip, parsed outputs, and zero-panic
//! malformed-input resilience across every schedule format and pure-IO module in Rust
//! (`.slv`, `.xer`, P6 XML, MSP XML, MPP14, `.sprj`, IFC 4.3, `.yrm` JSON, CSV/Excel tabular,
//! `.plf`, `.rpt`, `.scnf`/Spider Modes, EXIF, Acumen Metrics XML, PDF Gantt, Excel Name Manager,
//! P6 SchedOptions, P6 Task Fields/Assignments, and XER Export Check).

use std::collections::BTreeMap;

use solvarium_core::slv_codec::{decode_slv, encode_slv, validate_slv};
use solvarium_io::{
    ActivityListOpts, BarSpan, IfcCalendarDef, IfcPred, IfcScheduleInput, IfcTaskRecord, NamedRef,
    PdfGanttRow, PlfDoc, RemapNamesInput, ScnfReadResult, SpiderLayoutRow, TabularAnalyzeOpts,
    WriteScnfInput, YrmReadOpts, YrmWriteInput, analyze_tabular_grid, date_check, decode_scnf,
    detect_format, exif_date, find_node, gantt_csv, gantt_rows, get_pair, import_spider_modes,
    is_mspxml, mpp, parse_csv_rows, parse_defined_names, parse_ifc43_schedule, parse_mspxml_tables,
    parse_plf, parse_plf_bytes, parse_rpt_text, patch_workbook_xml, precheck, project_to_yrm,
    read_csv_activity_list, read_metric_xml, read_scnf, remap_names, set_pair,
    write_ifc43_schedule, write_mspxml, write_plf, write_plf_bytes, write_scnf, xml_problem,
    yrm_to_project,
};
use solvarium_sprj::{
    RawTag, SPRJ_MAGIC, Value as SprjValue, parse_sprj_layout, preserve_sprj_roundtrip,
    serialize_record, slv_to_sprj_bytes, sprj_bytes_to_slv, validate_sprj,
};
use solvarium_xer::{
    AssignmentRow, ExportCheckActivity, ExportCheckPred, ExportCheckProject, ExportCheckResource,
    P6ActivityTaskFields, P6TaskPatchValue, P6TaskRow, check_export, derive_demand, dur_code,
    dur_xml, fields_from_row, inspect_mpp_bytes, p6xml_to_slv, parse_xer, parse_xml, pct_code,
    pct_xml, pick_project, preserve_xml_roundtrip, project_selection, read_sched_options,
    slv_to_p6xml, slv_to_xer, task_patch, validate_xer, validate_xml, write_xer, xer_to_slv,
    xer_version_info,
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
    let preserved =
        preserve_sprj_roundtrip(&sprj_bytes, &sprj_bytes, "utf-8").expect("preserve_sprj_roundtrip");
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
    assert_eq!(map["columns"], serde_json::json!(["id", "name", "dur", "tf"]));

    // .scnf + spiderModes
    let scnf_src = "<Version>2</Version><ConfName>Mode 050 Resources</ConfName><Project><GantAct><Columns2>Name 180 -1 Code 90 -1 </Columns2><ScaleUnit>3600</ScaleUnit><ScaleBegin>1700000000</ScaleBegin><ScaleEnd>1705000000</ScaleEnd><Diags><Diag><ObjName>Crew Hours</ObjName><Style>64</Style><MainObjType>2181038080</MainObjType><MainObjIsMain>1</MainObjIsMain><Graph><Source>P Resource:R1,Field:WorkLoadSum,Name:Crew,Color:255</Source></Graph></Diag></Diags></GantAct></Project>";
    let ScnfReadResult::Ok {
        name,
        mode,
        ..
    } = read_scnf(scnf_src, Some("crew.scnf"))
    else {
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
    }
}
