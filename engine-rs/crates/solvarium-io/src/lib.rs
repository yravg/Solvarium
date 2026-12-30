//! Pure-Rust schedule interchange crate (`solvarium-io`):
//! - MS Project XML (MSPDI) zero-DOM streaming parser & writer (`mspxml`)
//! - Milestonium `.yrm` bidirectional parser & writer with SHA-256 checksum (`yrm`)
//! - CSV / tabular activity list & universal XLSX sheet normalizer (`tabular`)
//! - Format detection & import precheck/XML validation (`import_check`)

pub mod acumen_import;
pub mod acumen_metrics;
pub mod acumen_risk;
pub mod afw;
pub mod date;
pub mod exif;
pub mod field_docx;
pub mod field_pdf;
pub mod field_xlsx;
pub mod ifc43;
pub mod ifc_model;
pub mod import_check;
pub mod import_summary;
pub mod import_templates;
pub mod mpp;
pub mod mspxml;
pub mod pdf_gantt;
pub mod plf;
pub mod plf_layout;
pub mod pptx_write;
pub mod progress_sheet_xlsx;
pub mod rpt;
pub mod scenario_delivery;
pub mod scnf;
pub mod scurve_xlsx;
pub mod tabular;
pub mod what_if_template;
pub mod xlsx_cd_book;
pub mod xlsx_dsv_book;
pub mod xlsx_gantt;
pub mod xlsx_names;
pub mod xlsx_ntp;
pub mod xlsx_patch;
pub mod xlsx_templates;
pub mod xlsx_xml;
pub mod yrm;

pub use solvarium_core::safe_zip;

pub use acumen_import::{ACUMEN_MAX_BYTES, AcumenImportError, import_acumen, quantile};
pub use acumen_metrics::{
    MetricDefinition, MetricExpression, MetricFilter, MetricFilters, MetricGroup, MetricLibrary,
    MetricThreshold, MetricXmlError, read_metric_xml,
};
pub use acumen_risk::{
    AcumenRiskError, DurTextResult, EventTemplate, ImpactCell, ImpactRangeResult, ProbRangeResult,
    RiskImpact, RiskProbRow, RiskThresholdBand, UncertaintyItem, UncertaintyTemplate,
    default_thresholds, dur_text, impact_range, parse_event_template, parse_uncertainty_template,
    prob_range, risk_score, score_color, shape_of, sniff_acumen,
};
pub use afw::{
    AfwError, AfwFilter, AfwFilterExpression, AfwMetric, AfwMetricGroup, AfwMetricsResult,
    AfwThreshold, RiskOutputsResult, afw_op, read_afw_metrics, read_risk_outputs,
};
pub use exif::exif_date;
pub use field_docx::{
    DocxBlock, DocxChange, DocxDocument, FieldDocxError, MomAction, MomAttendee, MomChange,
    MomDocument, MomItemDiff, MomItemSection, MomItemValue, STANDARD_ITEM_NAMES, diff_items,
    is_identity_header, mom_from_docx, parse_clock, parse_text_date_field, read_docx,
};
pub use field_pdf::{
    BLANK_INK, CrossCheckResult, FieldPdfError, OCR_LOW, PdfSignatureInfo, PdfSignaturesResult,
    PdfWord, PixelRect, SIG_INK, anchor_map, cross_check, despeckle, grade, ink_of, ocr_plan,
    probe_layer, read_signatures, rect_of,
};
pub use field_xlsx::{
    FieldSheetMeta, FieldWorkbook, FieldXlsxError, ParsedFieldSheet, ROSTER_COLS, cell_ref,
    is_personal_sheet, map_template, norm_units, open_workbook, profile_for, read_pob_sheets,
    running_totals, write_roster_xlsx,
};
pub use ifc_model::{
    BimBoundingBox, BimElement, BimMesh, BimModelSnapshot, BimSpatialNode, BimUnits,
    IFCX_CORE_IMPORT_URI, IFCX_PINNED_VERSION, IfcModelParseResult, IfcModelWriteInput,
    IfcModelWriteResult, IfcValidationReport, MAX_IFC_MODEL_BYTES, mesh_from_box, parse_ifc_model,
    parse_ifcx_model, validate_ifc_step, validate_ifcx, write_ifc_model, write_ifcx_model,
};
pub use ifc43::{
    IfcCalendarDef, IfcPred, IfcReadResult, IfcScheduleInput, IfcTaskRecord, IfcWriteResult,
    parse_ifc43_schedule, write_ifc43_schedule,
};
pub use import_check::{
    FormatDetection, ImportCheckDiagnostic, detect_format, no_activities, precheck, xml_problem,
};
pub use import_summary::{
    ImportDiagnosticLike, ImportErrorSummary, NormalizedImportWarning, SkippedOrChangedItem,
    build_import_error_summary, build_import_log_text, build_skipped_and_changed,
    normalize_warnings, suggest_fix_for_warning,
};
pub use import_templates::{
    BENCH_METRICS, BenchMetricSpec, BenchmarkParseResult, CONTRACTORS, EOT_HEAD, EotParseResult,
    ImportTemplateError, SECTORS, SheetGrid, benchmark_from_workbook, benchmark_to_workbook,
    build_import_template, eot_from_workbook, eot_to_workbook, grids,
};
pub use mspxml::{
    MspHeader, MspPx, MspTable, MspTablesResult, MspWriteOpts, MspWriteResult, MspWriteWarning,
    is_mspxml, parse_mspxml_tables, write_mspxml,
};
pub use pdf_gantt::{PdfGanttRow, PdfGanttRowsResult, date_check, gantt_csv, gantt_rows};
pub use plf::{
    PlfDoc, PlfError, PlfNode, find_node, get_pair, parse_plf, parse_plf_bytes, set_pair,
    write_plf, write_plf_bytes,
};
pub use plf_layout::{
    PlfBar, PlfBarFilter, PlfBarLabel, PlfBarSettings, PlfColumn, PlfDetailTab, PlfDetails,
    PlfFilter, PlfFilterCriterion, PlfGridColumn, PlfGroup, PlfGroupField, PlfLayout, PlfPosition,
    PlfSortField, PlfSummaryDetails, PlfTableStyle, PlfTimescale, PlfTimescaleSettings,
    PlfUdfDetails, PlfUnmappedPair, apply_activity_details, bar_settings_from_plf, layout_from_plf,
    layout_patch_from_plf, plf_from_layout, timescale_settings_from_plf,
};
pub use pptx_write::{
    PPTX_MIME, PptxImagePlaceholder, PptxKpiItem, PptxReportModel, PptxSectionModel, pptx_parts,
    to_pptx,
};
pub use progress_sheet_xlsx::{
    PROGRESS_SHEET_HEADERS, PROGRESS_XLSX_MIME, ProgressActivityDiff, ProgressActivityPatch,
    ProgressFieldChange, SiteProgressExportResult, SiteProgressParseResult,
    apply_site_progress_diff, export_site_progress_sheet_xlsx, parse_site_progress_sheet_xlsx,
};
pub use rpt::{ParsedRptError, ParsedRptResult, ParsedRptSuccess, parse_rpt_text};
pub use scenario_delivery::{
    BriefPageSummary, BriefPlanSummary, FileHashEntry, MAX_PACK_BYTES, SCENARIO_VERSION,
    ScenarioDeliveryError, VerifiedRiskSummary, brief_for, build_register_xlsx, clean_text,
    compare_grid, digest_sha256_hex, fit_text, format_review_day, format_shift, format_signed,
    hash_pack_files, is_valid_iso_date, measure_text, stable_json, validate_crash_ops,
    validate_project_limits, verify_crash_replay, verify_risk_curves, verify_saved_case_bytes,
};
pub use scnf::{
    ImportedSpiderModes, MAX_SCNF_BYTES, ScnfMode, ScnfReadResult, SpiderGanttColumn,
    SpiderGanttConfig, SpiderGanttScale, SpiderLayoutRow, SpiderMode, SpiderModeReport,
    SpiderPaneDescription, SpiderPaneOptions, SpiderPaneOwner, SpiderPaneQuery, SpiderPaneRaw,
    SpiderRawSeries, SpiderUnknownBit, WriteScnfInput, decode_scnf, import_spider_modes, read_scnf,
    write_scnf,
};
pub use scurve_xlsx::{
    EarnedHoursExportResult, SCurveExportResult, SCurvePeriodRow, SCurveSeries, SCurveTotals,
    SCurveWbsRow, build_scurve_series, export_earned_hours_xlsx, export_scurve_xlsx,
};
pub use tabular::{
    ActivityListOpts, ActivityListResult, DroppedLink, HeaderCols, HeaderMapping, ListSummary,
    RefusedRow, TabularActivity, TabularActivityExt, TabularAnalyzeOpts, TabularAnalyzeResult,
    TabularCstr, TabularDiagnostic, TabularMapping, TabularPred, UniversalActivity,
    UniversalProject, UniversalResult, UniversalSheets, analyze_tabular_grid,
    auto_map_tabular_header, map_list_header, normalize_universal_sheets, parse_csv_rows,
    read_activity_list, read_csv_activity_list,
};
pub use what_if_template::{
    WhatIfBarFrom, WhatIfBarSpec, WhatIfRewriteResult, WhatIfRowPlan, WhatIfTemplateError,
    rewrite_whatif_template,
};
pub use xlsx_cd_book::{
    CdAdjRule, CdBookGroupResult, CdConstant, CdEngineOutput, CdPair, CdSheetCell,
    default_cd_catalogue, read_cd_book,
};
pub use xlsx_dsv_book::{
    DsvBook, DsvBookError, DsvChart, DsvConditionalFormat, DsvExternalLink, DsvPivot, DsvSheet,
    DsvValidation, read_dsv_book, shift_formula,
};
pub use xlsx_gantt::{
    GanttDateHeader, MergeRect, ParsedCell, ParsedSheet, SheetInfo, SimpleXlsxSheet,
    UncertaintyRow, XlsxGanttError, add_days, apply_tint, col_to_idx, csv_to_workbook,
    days_between, find_date_header, idx_to_col, is_date_1904, iso_to_serial, list_sheets,
    list_workbook_sheets, parse_shared_strings, parse_sheet,
    parse_text_date as gantt_parse_text_date, parse_theme, pick_sheet, serial_to_iso,
    sheet_candidates, slug as gantt_slug, uncertainty_to_workbook, unxml, write_simple_xlsx,
    xml_escape,
};
pub use xlsx_names::{
    BarSpan, DefinedNameEntry, NamedRef, OrphanNamedRef, RemapNamesInput, RemapNamesResult,
    parse_defined_names, patch_workbook_xml, remap_names,
};
pub use xlsx_ntp::{
    EvalNtpCellResult, EvalNtpInput, EvalNtpResult, NtpCellInputWire, NtpCellValue, NtpDefinedName,
    NtpDependentRow, NtpDependentsResult, NtpGanttCell, NtpGanttInput, NtpMergeRect,
    TraceNtpResult, TraceNtpStep, eval_ntp, eval_ntp_json, ntp_dependents, ntp_sheet_cells,
    shift_ntp_formula, trace_ntp, write_cached_values,
};
pub use xlsx_patch::{
    XlsxPatchError, XlsxPatchReport, XlsxPatchResult, book_to_xlsx, log_rows_op, patch_xlsx,
    serial_of,
};
pub use xlsx_templates::{
    HeaderFingerprint, ImportTemplateSpec, builtin_templates, cell_serial, header_fingerprint,
    norm_header, parse_text_date,
};
pub use yrm::{
    SolvActivity, SolvCalSpec, SolvCstr, SolvPred, SolvProject, SolvResource, YrmDoc, YrmMeta,
    YrmReadOpts, YrmReadResult, YrmWriteInput, project_to_yrm, yrm_to_project,
};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mspxml_roundtrip_basic() {
        let sample = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Project xmlns="http://schemas.microsoft.com/project">
  <SaveVersion>14</SaveVersion>
  <Name>Demo</Name>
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
    <Task><UID>0</UID><ID>0</ID><Name>Demo</Name><OutlineLevel>0</OutlineLevel><Summary>1</Summary></Task>
    <Task><UID>1</UID><ID>1</ID><Name>Phase 1</Name><WBS>P1</WBS><OutlineLevel>1</OutlineLevel><Summary>1</Summary></Task>
    <Task><UID>2</UID><ID>2</ID><Name>Excavate</Name><WBS>A10</WBS><OutlineLevel>2</OutlineLevel><Summary>0</Summary><Duration>PT40H0M0S</Duration><Milestone>0</Milestone></Task>
    <Task><UID>3</UID><ID>3</ID><Name>Pour</Name><WBS>A20</WBS><OutlineLevel>2</OutlineLevel><Summary>0</Summary><Duration>PT24H0M0S</Duration><Milestone>0</Milestone><PredecessorLink><PredecessorUID>2</PredecessorUID><Type>1</Type><LinkLag>4800</LinkLag><LagFormat>5</LagFormat></PredecessorLink></Task>
  </Tasks>
</Project>"#;
        assert!(is_mspxml(sample));
        let parsed = parse_mspxml_tables(sample).expect("parse ok");
        assert_eq!(parsed.px.tables["TASK"].rows.len(), 2);
        assert_eq!(parsed.px.tables["TASKPRED"].rows.len(), 1);
        assert_eq!(parsed.px.tables["TASKPRED"].rows[0]["lag_hr_cnt"], "8");

        let written = write_mspxml(&parsed.px, &MspWriteOpts::default()).expect("write ok");
        let reparsed = parse_mspxml_tables(&written.xml).expect("reparse ok");
        assert_eq!(reparsed.px.tables["TASK"].rows.len(), 2);
        assert_eq!(reparsed.px.tables["TASKPRED"].rows.len(), 1);
        assert_eq!(reparsed.px.tables["TASK"].rows[0]["task_code"], "A10");
        assert_eq!(reparsed.px.tables["TASK"].rows[1]["task_code"], "A20");
    }

    #[test]
    fn yrm_roundtrip_basic() {
        let sample = r##"{
          "id": "p-demo",
          "name": "Bridge Demo",
          "today": "2027-01-04",
          "lanes": [{ "id": "l1", "name": "Civil", "color": "#212C5F" }],
          "items": [
            { "id": "A10", "type": "task", "lane": "l1", "name": "Foundations", "start": "2027-01-04", "end": "2027-01-08" },
            { "id": "A20", "type": "task", "lane": "l1", "name": "Deck", "start": "2027-01-11", "end": "2027-01-15", "deps": [{ "id": "A10", "type": "FS", "lag": 0 }] }
          ]
        }"##;
        let r = yrm_to_project(sample, &YrmReadOpts::default()).expect("yrm parse");
        assert_eq!(r.project.activities.len(), 2);
        assert_eq!(r.project.activities[0].dur, 5);
        assert_eq!(r.project.activities[1].preds.len(), 1);
        assert_eq!(r.meta.checksum.len(), 8);

        let out = project_to_yrm(&YrmWriteInput {
            project: r.project,
            start_map: [("A10".to_string(), 0), ("A20".to_string(), 7)]
                .into_iter()
                .collect(),
            finish_map: [("A10".to_string(), 5), ("A20".to_string(), 12)]
                .into_iter()
                .collect(),
            start_iso: Some("2027-01-04".to_string()),
            today_iso: Some("2027-01-04".to_string()),
            id: Some("p-demo".to_string()),
            pretty: false,
        })
        .expect("yrm write");
        let r2 = yrm_to_project(&out, &YrmReadOpts::default()).expect("yrm reparse");
        assert_eq!(r2.project.activities.len(), 2);
        assert_eq!(r2.project.activities[0].dur, 5);
    }

    #[test]
    fn csv_activity_list_basic() {
        let csv = "Activity ID,Activity Name,Duration (days),Predecessors\nA10,Mobilise,5,\nA20,Excavate,10,A10\nA30,Pour,4,A20SS+2\n";
        let res = read_csv_activity_list(
            csv,
            &ActivityListOpts {
                start: Some("2027-01-04".to_string()),
                today: Some("2027-01-04".to_string()),
                name: Some("Test.csv".to_string()),
                sheet_name: None,
            },
        );
        assert!(res.ok);
        assert_eq!(res.activities.len(), 3);
        assert_eq!(res.activities[2].preds[0].link_type, "SS");
        assert_eq!(res.activities[2].preds[0].lag, 2);
        assert!(res.list.as_ref().and_then(|l| l.makespan).is_some());
    }

    #[test]
    fn detect_format_and_precheck() {
        assert_eq!(detect_format(b"ERMHDR\t20.12", "x.xer").kind, "XER");
        assert_eq!(
            detect_format(
                b"<Project xmlns=\"http://schemas.microsoft.com/project\"></Project>",
                "a.xml"
            )
            .kind,
            "MSPXML"
        );
        assert!(!precheck(b"", "empty.xml").ok);
        assert!(xml_problem("<Project><Task></Project>").ok);
        assert!(!xml_problem("<Project><Task>").ok);
    }

    #[test]
    fn tabular_auto_map_and_all_diagnostics() {
        let csv = [
            "Activity ID,Activity Name,Original Duration,Start,Finish,Predecessors,WBS,% Complete,Vendor Tag",
            "A10,Mobilise,5,2026-01-05,2026-01-09,,1.1,100%,North",
            ",Missing ID Row,3,2026-01-12,2026-01-14,A10,1.1,0%,North",
            "A10,Duplicate ID Row,4,2026-01-12,2026-01-15,A10,1.1,0%,North",
            "A20,Excavate,5,bad-date,2026-01-16,A10;UNKNOWN_99,1.2,50%,South",
            "A30,Pour,4,2026-01-19,2026-01-22,A20;A40,1.2,25%,South",
            "A40,Cure,2,2026-01-23,2026-01-26,A30,1.2,0%,South",
        ]
        .join("\n");
        let grid = parse_csv_rows(&csv);
        let res = analyze_tabular_grid(
            &grid,
            &TabularAnalyzeOpts {
                today: Some("2026-01-05".to_string()),
                name: Some("Broken.csv".to_string()),
                ..Default::default()
            },
        );
        assert!(res.ok);
        assert_eq!(res.mapping.id, 0);
        assert_eq!(res.mapping.name, 1);
        assert_eq!(res.mapping.dur, 2);
        assert_eq!(res.mapping.start, 3);
        assert_eq!(res.mapping.finish, 4);
        assert_eq!(res.mapping.preds, 5);
        assert_eq!(res.mapping.wbs, 6);
        assert_eq!(res.mapping.pct, 7);
        assert_eq!(res.unknown_columns, vec!["Vendor Tag".to_string()]);
        assert_eq!(res.detected_date_format.as_deref(), Some("YYYY-MM-DD"));
        assert_eq!(res.activities.len(), 4);
        assert_eq!(res.activities[0].pct, Some(100.0));
        assert_eq!(res.activities[1].pct, Some(50.0));
        let codes: Vec<&str> = res.diagnostics.iter().map(|d| d.code.as_str()).collect();
        assert!(codes.contains(&"TABULAR_UNKNOWN_COLUMNS"));
        assert!(codes.contains(&"TABULAR_MISSING_ID"));
        assert!(codes.contains(&"TABULAR_DUPLICATE_ID"));
        assert!(codes.contains(&"TABULAR_UNPARSEABLE_DATE"));
        assert!(codes.contains(&"TABULAR_BAD_PREDECESSOR"));
        assert!(codes.contains(&"TABULAR_CIRCULAR_LINK"));
        assert!(
            res.diagnostics
                .iter()
                .all(|d| !d.suggestion.trim().is_empty())
        );
    }

    #[test]
    fn tabular_custom_headers_and_manual_remap() {
        let csv = "ItemRef,Work Scope,DaysCount,Links\nX1,Site Prep,3,\nX2,Piling,6,X1\n";
        let grid = parse_csv_rows(csv);
        let first = analyze_tabular_grid(
            &grid,
            &TabularAnalyzeOpts {
                today: Some("2026-01-05".to_string()),
                ..Default::default()
            },
        );
        assert!(!first.ok);
        assert!(first.needs_mapping);
        assert_eq!(first.headers.len(), 4);

        let mapped = analyze_tabular_grid(
            &grid,
            &TabularAnalyzeOpts {
                today: Some("2026-01-05".to_string()),
                mapping: Some(TabularMapping {
                    id: 0,
                    name: 1,
                    dur: 2,
                    preds: 3,
                    ..Default::default()
                }),
                ..Default::default()
            },
        );
        assert!(mapped.ok);
        assert_eq!(mapped.activities.len(), 2);
        assert_eq!(mapped.activities[1].preds.len(), 1);
        assert_eq!(mapped.activities[1].preds[0].id, "X1");
    }
}
