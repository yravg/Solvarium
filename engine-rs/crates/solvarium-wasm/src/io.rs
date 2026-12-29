//! WASM bindings for Wave 1–4 pure-IO modules across `solvarium-core::safe_zip`,
//! `solvarium-io`, `solvarium-xer`, and `solvarium-sprj`.
//!
//! All entrypoints are zero-panic on malformed or truncated inputs and return either:
//! - JSON strings (`{"ok":true,...}` or `{"ok":false,"error":...}`), or
//! - direct `Vec<u8>` buffers (`Uint8Array` in JS) for binary writers.

use std::collections::{BTreeMap, HashMap};

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as B64;
use serde::Deserialize;
use serde_json::{Map, Value, json};
use solvarium_core::Calendar;
use solvarium_core::safe_zip::{
    SafeUnzipOpts, gunzip_limited, safe_unzip, sha256_bytes, zip_entries, zip_names, zip_write,
};
use solvarium_io::{
    CdSheetCell, EvalNtpInput, ImportDiagnosticLike, PdfGanttRow, PdfWord, PlfDoc, PptxReportModel,
    RemapNamesInput, SpiderLayoutRow, UncertaintyRow, WhatIfRowPlan, WriteScnfInput, add_days,
    anchor_map, apply_activity_details, apply_site_progress_diff, apply_tint,
    bar_settings_from_plf, benchmark_from_workbook, benchmark_to_workbook, book_to_xlsx, brief_for,
    build_import_error_summary, build_import_log_text, build_import_template, build_scurve_series,
    build_skipped_and_changed, cell_serial, clean_text, col_to_idx, cross_check, csv_to_workbook,
    date_check, days_between, decode_scnf, despeckle, diff_items, digest_sha256_hex, dur_text,
    eot_from_workbook, eot_to_workbook, eval_ntp, exif_date, export_earned_hours_xlsx,
    export_scurve_xlsx, export_site_progress_sheet_xlsx, fit_text, format_review_day, format_shift,
    format_signed, gantt_csv, gantt_parse_text_date, gantt_rows, gantt_slug, grade, grids,
    header_fingerprint, idx_to_col, impact_range, import_acumen, import_spider_modes, ink_of,
    iso_to_serial, layout_from_plf, layout_patch_from_plf, list_workbook_sheets, log_rows_op,
    map_template, measure_text, mom_from_docx, norm_header, norm_units, normalize_warnings,
    ntp_dependents, ntp_sheet_cells, ocr_plan, open_workbook, parse_defined_names,
    parse_event_template, parse_plf, parse_plf_bytes, parse_rpt_text,
    parse_site_progress_sheet_xlsx, parse_uncertainty_template, patch_workbook_xml, patch_xlsx,
    plf_from_layout, pptx_parts, prob_range, probe_layer, profile_for, quantile, read_afw_metrics,
    read_cd_book, read_docx, read_dsv_book, read_metric_xml, read_pob_sheets, read_risk_outputs,
    read_scnf, read_signatures, rect_of, remap_names, rewrite_whatif_template, risk_score,
    running_totals, score_color, serial_of, serial_to_iso, shape_of, shift_formula, sniff_acumen,
    stable_json, suggest_fix_for_warning, timescale_settings_from_plf, to_pptx, trace_ntp,
    uncertainty_to_workbook, unxml, verify_risk_curves, verify_saved_case_bytes,
    write_cached_values, write_plf, write_plf_bytes, write_roster_xlsx, write_scnf, xml_escape,
};
use solvarium_sprj::{
    SpiderCarry, add_spider_period, build_spider_carry, carried_attributes, diff_projects,
    fix_cyrillic_str, format_spider_date, intersect_shifts, parse_spider_date, parse_spider_json,
    project_to_spider_tab_text, read_spider_calendar_model, reduce_spider_source,
    repair_spider_text, spider_fingerprint, spider_from_source, spider_import_map, spider_load,
    spider_model_ext, spider_org, spider_programme, spider_resource_fingerprint,
    spider_stale_export, spider_var_min, spider_variable_load, sprj_knowledge,
    sync_spider_source_with_base,
};
use solvarium_xer::{
    AssignmentRow, ExportCheckProject, ExportProject, P6ActivityTaskFields, P6AliasProject,
    P6TaskRow, UdfProjectInput, add_user_fields, apply_p6_aliases, apply_plan,
    apply_w4_import_text, build_csv_from_project, build_rich_interchange_fixture, change_note,
    check_export, day_plan, derive_demand, dur_code, dur_xml, export_filename, fields_from_row,
    fixture_summary, format_msp_warning, parse_xer, pct_code, pct_xml, plan_diffs,
    project_selection, provenance, read_sched_options, read_xer_archive, round_trip_check_projects,
    run_interchange_parity_audit, safe_memo, short_name, stable_ids, task_patch, xer_to_p6xml,
    xer_version_info,
};
use wasm_bindgen::prelude::wasm_bindgen;

fn ok_json(value: Value) -> String {
    json!({ "ok": true, "value": value }).to_string()
}

fn err_json(msg: impl Into<String>) -> String {
    json!({ "ok": false, "error": msg.into() }).to_string()
}

fn to_json_string<T: serde::Serialize>(val: &T) -> String {
    serde_json::to_string(val).unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

// ============================================================================
// Wave 1: PLF, RPT, SCNF, Spider Modes, EXIF, Acumen Metrics XML, PDF Gantt,
//         XLSX Names, XER Sched Options, P6 Task Fields, Assignments, XER Check
// ============================================================================

/// Parse a Primavera P6 `.plf` layout string.
#[wasm_bindgen]
pub fn io_plf_parse(text: &str) -> String {
    match parse_plf(text) {
        Ok(doc) => json!({ "ok": true, "doc": doc }).to_string(),
        Err(e) => json!({ "ok": false, "error": e.error, "offset": e.offset }).to_string(),
    }
}

/// Parse a Primavera P6 `.plf` layout from raw bytes.
#[wasm_bindgen]
pub fn io_plf_parse_bytes(bytes: &[u8]) -> String {
    match parse_plf_bytes(bytes) {
        Ok(doc) => json!({ "ok": true, "doc": doc }).to_string(),
        Err(e) => json!({ "ok": false, "error": e.error, "offset": e.offset }).to_string(),
    }
}

/// Serialize a parsed `PlfDoc` JSON back to `.plf` text.
#[wasm_bindgen]
pub fn io_plf_write(doc_json: &str) -> String {
    let doc: PlfDoc = match serde_json::from_str(doc_json) {
        Ok(d) => d,
        Err(e) => return err_json(format!("bad PlfDoc JSON ({e})")),
    };
    ok_json(Value::String(write_plf(&doc)))
}

/// Serialize a parsed `PlfDoc` JSON back to raw `.plf` bytes.
#[wasm_bindgen]
pub fn io_plf_write_bytes(doc_json: &str) -> Vec<u8> {
    let Ok(doc) = serde_json::from_str::<PlfDoc>(doc_json) else {
        return Vec::new();
    };
    write_plf_bytes(&doc)
}

/// Parse a Primavera P6 `.rpt` text report.
#[wasm_bindgen]
pub fn io_rpt_parse(text: &str, fallback_name: &str) -> String {
    let fb = if fallback_name.is_empty() {
        "Imported Report"
    } else {
        fallback_name
    };
    to_json_string(&parse_rpt_text(text, fb))
}

/// Decode Spider `.scnf` raw bytes to UTF-8 text.
#[wasm_bindgen]
pub fn io_scnf_decode(bytes: &[u8]) -> String {
    decode_scnf(bytes)
}

/// Parse Spider `.scnf` text into structured mode/configuration data.
#[wasm_bindgen]
pub fn io_scnf_read(text: &str, file_name: &str) -> String {
    let name = if file_name.is_empty() {
        None
    } else {
        Some(file_name)
    };
    to_json_string(&read_scnf(text, name))
}

/// Serialize a `WriteScnfInput` JSON into `.scnf` text.
#[wasm_bindgen]
pub fn io_scnf_write(input_json: &str) -> String {
    let input: WriteScnfInput = match serde_json::from_str(input_json) {
        Ok(i) => i,
        Err(e) => return err_json(format!("bad WriteScnfInput JSON ({e})")),
    };
    ok_json(Value::String(write_scnf(&input)))
}

/// Import Spider layout mode rows JSON into normalized Solvarium modes.
#[wasm_bindgen]
pub fn io_spider_modes_import(rows_json: &str) -> String {
    let rows: Vec<SpiderLayoutRow> = match serde_json::from_str(rows_json) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad SpiderLayoutRow[] JSON ({e})")),
    };
    to_json_string(&import_spider_modes(&rows))
}

/// Extract EXIF capture date from raw JPEG/image bytes (empty string if none).
#[wasm_bindgen]
pub fn io_exif_date(bytes: &[u8]) -> String {
    exif_date(bytes).unwrap_or_default()
}

/// Parse an Acumen Fuse metric library XML string.
#[wasm_bindgen]
pub fn io_acumen_metrics_xml_read(text: &str) -> String {
    match read_metric_xml(text) {
        Ok(lib) => json!({ "ok": true, "library": lib }).to_string(),
        Err(e) => err_json(e.to_string()),
    }
}

/// Extract Gantt rows, pages, date checks, and CSV from PDF text.
#[wasm_bindgen]
pub fn io_pdf_gantt_extract(text: &str) -> String {
    let res = gantt_rows(text);
    let checks: Vec<Option<String>> = res.rows.iter().map(date_check).collect();
    let csv = gantt_csv(&res.rows);
    json!({ "ok": true, "rows": res.rows, "pages": res.pages, "checks": checks, "csv": csv })
        .to_string()
}

/// Run date sanity check on a single `PdfGanttRow` JSON.
#[wasm_bindgen]
pub fn io_pdf_gantt_date_check(row_json: &str) -> String {
    let row: PdfGanttRow = match serde_json::from_str(row_json) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad PdfGanttRow JSON ({e})")),
    };
    json!({ "ok": true, "issue": date_check(&row) }).to_string()
}

/// Format an array of `PdfGanttRow` JSON into CSV text.
#[wasm_bindgen]
pub fn io_pdf_gantt_csv(rows_json: &str) -> String {
    let rows: Vec<PdfGanttRow> = match serde_json::from_str(rows_json) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad PdfGanttRow[] JSON ({e})")),
    };
    ok_json(Value::String(gantt_csv(&rows)))
}

/// Remap XLSX defined names across row/column shifts.
#[wasm_bindgen]
pub fn io_xlsx_names_remap(input_json: &str) -> String {
    let input: RemapNamesInput = match serde_json::from_str(input_json) {
        Ok(i) => i,
        Err(e) => return err_json(format!("bad RemapNamesInput JSON ({e})")),
    };
    to_json_string(&remap_names(&input))
}

/// Parse `<definedNames>` from workbook.xml text.
#[wasm_bindgen]
pub fn io_xlsx_names_parse(wb_xml: &str) -> String {
    to_json_string(&parse_defined_names(wb_xml))
}

/// Patch `<definedNames>` refs in workbook.xml text.
#[wasm_bindgen]
pub fn io_xlsx_names_patch(wb_xml: &str, refs_json: &str) -> String {
    let refs_owned: Vec<Option<String>> = match serde_json::from_str(refs_json) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad refs JSON ({e})")),
    };
    let refs_slice: Vec<Option<&str>> = refs_owned.iter().map(|o| o.as_deref()).collect();
    ok_json(Value::String(patch_workbook_xml(wb_xml, &refs_slice)))
}

/// Extract project selection, scheduling options, and version info from XER text.
#[wasm_bindgen]
pub fn io_xer_sched_options(xer_text: &str, proj_id: &str) -> String {
    let pid = if proj_id.is_empty() {
        None
    } else {
        Some(proj_id)
    };
    match parse_xer(xer_text) {
        Ok(doc) => {
            let sel = project_selection(&doc, pid);
            let so = read_sched_options(&doc, None).ok();
            let vi = xer_version_info(&doc.header);
            json!({ "ok": true, "selection": sel, "schedOptions": so, "versionInfo": vi })
                .to_string()
        }
        Err(e) => err_json(e.to_string()),
    }
}

#[derive(Deserialize)]
struct P6TaskFieldsPayload {
    #[serde(default)]
    row: P6TaskRow,
    #[serde(default)]
    act: P6ActivityTaskFields,
    #[serde(default)]
    dur_label: String,
    #[serde(default)]
    dur_code_in: String,
    #[serde(default)]
    pct_label: String,
    #[serde(default)]
    pct_code_in: String,
}

/// Compute P6 duration/percent-complete codes, row fields, and task patches.
#[wasm_bindgen]
pub fn io_p6_task_fields(input_json: &str) -> String {
    let p: P6TaskFieldsPayload = match serde_json::from_str(input_json) {
        Ok(v) => v,
        Err(e) => return err_json(format!("bad P6TaskFieldsPayload JSON ({e})")),
    };
    let fields = fields_from_row(&p.row, |s| s.parse::<i64>().ok());
    let patch = task_patch(&p.act, Some(&p.row));
    json!({
        "ok": true,
        "durCode": dur_code(&p.dur_label),
        "durXml": dur_xml(&p.dur_code_in),
        "pctCode": pct_code(&p.pct_label),
        "pctXml": pct_xml(&p.pct_code_in),
        "fields": fields,
        "patch": patch,
    })
    .to_string()
}

/// Derive resource demand from P6 assignment rows JSON.
#[wasm_bindgen]
pub fn io_derive_demand(rows_json: &str) -> String {
    let rows: Vec<AssignmentRow> = match serde_json::from_str(rows_json) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad AssignmentRow[] JSON ({e})")),
    };
    to_json_string(&derive_demand(&rows))
}

/// Run pre-export P6 XER validation checks on an `ExportCheckProject` JSON.
#[wasm_bindgen]
pub fn io_xer_check_export(project_json: &str, hours_per_day: f64) -> String {
    let proj: ExportCheckProject = match serde_json::from_str(project_json) {
        Ok(p) => p,
        Err(e) => return err_json(format!("bad ExportCheckProject JSON ({e})")),
    };
    let hpd = if hours_per_day.is_finite() && hours_per_day > 0.0 {
        hours_per_day
    } else {
        8.0
    };
    to_json_string(&check_export(&proj, hpd))
}

// ============================================================================
// Wave 2: SafeZip, XER Archive, PLF Layout, AFW, Import Summary, PPTX Write,
//         Progress Sheet XLSX, XLSX Templates, Acumen Risk, SPRJ Knowledge,
//         Spider Carry, XER UDF, P6 Memo, P6 Alias
// ============================================================================

/// List entry names in a ZIP archive.
#[wasm_bindgen]
pub fn io_safe_zip_names(bytes: &[u8]) -> String {
    match zip_names(bytes) {
        Ok(names) => json!({ "ok": true, "names": names }).to_string(),
        Err(e) => err_json(e.to_string()),
    }
}

/// List entry metadata (`name`, `compressedSize`, `uncompressedSize`) in a ZIP archive.
#[wasm_bindgen]
pub fn io_safe_zip_entries(bytes: &[u8]) -> String {
    match zip_entries(bytes) {
        Ok(entries) => {
            let list: Vec<Value> = entries
                .into_iter()
                .map(|e| {
                    json!({
                        "name": e.name,
                        "originalSize": e.original_size,
                        "size": e.size,
                        "method": e.method,
                        "crc32": e.crc32,
                        "localHeaderOffset": e.local_header_offset,
                    })
                })
                .collect();
            json!({ "ok": true, "entries": list }).to_string()
        }
        Err(e) => err_json(e.to_string()),
    }
}

/// Safely unzip a ZIP archive (with bomb/ratio limits and optional `includeNames` filter)
/// into `{ ok, files: { name: base64 } }`.
#[wasm_bindgen]
pub fn io_safe_unzip(bytes: &[u8], opts_json: &str) -> String {
    let mut opts = SafeUnzipOpts::default();
    let mut include_names: Option<std::collections::HashSet<String>> = None;
    if !opts_json.trim().is_empty() {
        match serde_json::from_str::<Value>(opts_json) {
            Ok(v) => {
                if let Some(m) = v["maxMb"].as_u64().or_else(|| v["max_mb"].as_u64()) {
                    opts.max_mb = m as usize;
                }
                if let Some(m) = v["maxEntryMb"]
                    .as_u64()
                    .or_else(|| v["max_entry_mb"].as_u64())
                {
                    opts.max_entry_mb = m as usize;
                }
                if let Some(arr) = v["includeNames"]
                    .as_array()
                    .or_else(|| v["include_names"].as_array())
                {
                    let set: std::collections::HashSet<String> = arr
                        .iter()
                        .filter_map(|x| x.as_str().map(ToString::to_string))
                        .collect();
                    include_names = Some(set);
                }
            }
            Err(e) => return err_json(format!("bad SafeUnzipOpts JSON ({e})")),
        }
    }
    let res = match include_names {
        Some(set) => {
            solvarium_core::safe_zip::safe_unzip_filtered(bytes, opts, |e| set.contains(&e.name))
        }
        None => safe_unzip(bytes, opts),
    };
    match res {
        Ok(map) => {
            let encoded: BTreeMap<String, String> =
                map.into_iter().map(|(k, v)| (k, B64.encode(v))).collect();
            json!({ "ok": true, "files": encoded }).to_string()
        }
        Err(e) => err_json(e.to_string()),
    }
}

#[derive(Deserialize)]
struct ZipWriteEntry {
    name: String,
    #[serde(default)]
    b64: Option<String>,
    #[serde(default)]
    text: Option<String>,
}

/// Write a ZIP archive from a JSON array of `{ name, b64? | text? }` entries.
#[wasm_bindgen]
pub fn io_safe_zip_write(entries_json: &str, level: u8) -> Vec<u8> {
    let Ok(items) = serde_json::from_str::<Vec<ZipWriteEntry>>(entries_json) else {
        return Vec::new();
    };
    let mut owned: Vec<(String, Vec<u8>)> = Vec::with_capacity(items.len());
    for item in items {
        let data = if let Some(b64) = item.b64 {
            match B64.decode(b64) {
                Ok(b) => b,
                Err(_) => return Vec::new(),
            }
        } else {
            item.text.unwrap_or_default().into_bytes()
        };
        owned.push((item.name, data));
    }
    let refs: Vec<(&str, &[u8])> = owned
        .iter()
        .map(|(k, v)| (k.as_str(), v.as_slice()))
        .collect();
    zip_write(&refs, u32::from(level))
}

/// Gunzip raw bytes with a hard max-output-bytes safety cap.
#[wasm_bindgen]
pub fn io_gunzip_limited(bytes: &[u8], max_bytes: usize) -> Vec<u8> {
    let cap = if max_bytes == 0 {
        32 * 1024 * 1024
    } else {
        max_bytes
    };
    gunzip_limited(bytes, cap).unwrap_or_default()
}

/// Compute lowercase hex SHA-256 digest of raw bytes.
#[wasm_bindgen]
pub fn io_sha256_hex(bytes: &[u8]) -> String {
    let digest = sha256_bytes(bytes);
    let mut out = String::with_capacity(64);
    for b in digest {
        use std::fmt::Write as _;
        let _ = write!(&mut out, "{b:02x}");
    }
    out
}

/// Read `.xer` entries from a ZIP archive (returns `{ ok, pack: true }` if pack archive).
#[wasm_bindgen]
pub fn io_xer_archive_read(bytes: &[u8]) -> String {
    match read_xer_archive(bytes) {
        Ok(None) => json!({ "ok": true, "pack": true }).to_string(),
        Ok(Some(list)) => {
            let entries: Vec<Value> = list
                .into_iter()
                .map(|e| {
                    json!({
                        "name": e.name,
                        "b64": B64.encode(&e.bytes),
                    })
                })
                .collect();
            json!({ "ok": true, "pack": false, "entries": entries }).to_string()
        }
        Err(e) => err_json(e.to_string()),
    }
}

/// Parse a `.plf` string and compute full layout, bars, timescale, patch, prefs, and round-trip text.
#[wasm_bindgen]
pub fn io_plf_layout_all(text: &str, state_json: &str) -> String {
    let state: Option<Value> = if state_json.trim().is_empty() {
        None
    } else {
        serde_json::from_str(state_json).ok()
    };
    match parse_plf(text) {
        Ok(doc) => {
            let lay = layout_from_plf(&doc);
            let bars = bar_settings_from_plf(&lay);
            let ts = timescale_settings_from_plf(&lay);
            let patch = layout_patch_from_plf(&lay);
            let prefs = apply_activity_details(&lay.details);
            let written = plf_from_layout(Some(&lay), state.as_ref());
            json!({
                "ok": true,
                "layout": lay,
                "bars": bars,
                "timescale": ts,
                "patch": patch,
                "prefs": prefs,
                "writtenText": String::from_utf8_lossy(&written),
            })
            .to_string()
        }
        Err(e) => json!({ "ok": false, "error": e.error, "offset": e.offset }).to_string(),
    }
}

/// Convert a parsed `PlfDoc` JSON into a Solvarium layout object.
#[wasm_bindgen]
pub fn io_plf_layout_from_doc(doc_json: &str) -> String {
    let doc: PlfDoc = match serde_json::from_str(doc_json) {
        Ok(d) => d,
        Err(e) => return err_json(format!("bad PlfDoc JSON ({e})")),
    };
    let lay = layout_from_plf(&doc);
    let bars = bar_settings_from_plf(&lay);
    let ts = timescale_settings_from_plf(&lay);
    let patch = layout_patch_from_plf(&lay);
    let prefs = apply_activity_details(&lay.details);
    json!({
        "ok": true,
        "layout": lay,
        "bars": bars,
        "timescale": ts,
        "patch": patch,
        "prefs": prefs,
    })
    .to_string()
}

/// Read Acumen Fuse `.afw` workbook metrics from raw bytes.
#[wasm_bindgen]
pub fn io_afw_read_metrics(bytes: &[u8]) -> String {
    to_json_string(&read_afw_metrics(bytes))
}

/// Read Acumen Risk `.afw` risk outputs from raw bytes.
#[wasm_bindgen]
pub fn io_afw_read_risk_outputs(bytes: &[u8], include_raw: bool) -> String {
    match read_risk_outputs(bytes, include_raw) {
        Ok(res) => json!({ "ok": true, "result": res }).to_string(),
        Err(e) => err_json(e.to_string()),
    }
}

/// Suggest a plain-English fix for an import warning given diagnostics JSON.
#[wasm_bindgen]
pub fn io_import_suggest_fix(warning: &str, diags_json: &str) -> String {
    let diags: Vec<ImportDiagnosticLike> = serde_json::from_str(diags_json).unwrap_or_default();
    json!({ "ok": true, "fix": suggest_fix_for_warning(warning, &diags) }).to_string()
}

/// Normalize import warnings against structured diagnostics JSON.
#[wasm_bindgen]
pub fn io_import_normalize_warnings(warnings_json: &str, diags_json: &str) -> String {
    let warnings: Vec<Value> = serde_json::from_str(warnings_json).unwrap_or_default();
    let diags: Vec<ImportDiagnosticLike> = serde_json::from_str(diags_json).unwrap_or_default();
    to_json_string(&normalize_warnings(&warnings, &diags))
}

/// Build plain-English "What changed or was skipped" summary for an import.
#[wasm_bindgen]
pub fn io_import_skipped_and_changed(kind: &str, project_json: &str, meta_json: &str) -> String {
    let project: Option<Value> = if project_json.trim().is_empty() {
        None
    } else {
        serde_json::from_str(project_json).ok()
    };
    let meta: Value = serde_json::from_str(meta_json).unwrap_or(Value::Null);
    to_json_string(&build_skipped_and_changed(kind, project.as_ref(), &meta))
}

/// Build a plain-text import log from an import summary JSON.
#[wasm_bindgen]
pub fn io_import_log_text(summary_json: &str) -> String {
    let summary: Value = serde_json::from_str(summary_json).unwrap_or(Value::Null);
    build_import_log_text(&summary)
}

/// Build an actionable import error summary card payload.
#[wasm_bindgen]
pub fn io_import_error_summary(name: &str, message: &str, size_bytes: usize) -> String {
    to_json_string(&build_import_error_summary(name, message, size_bytes))
}

/// Build PPTX XML parts map from a `PptxReportModel` JSON.
#[wasm_bindgen]
pub fn io_pptx_parts(model_json: &str) -> String {
    let model: PptxReportModel = match serde_json::from_str(model_json) {
        Ok(m) => m,
        Err(e) => return err_json(format!("bad PptxReportModel JSON ({e})")),
    };
    to_json_string(&pptx_parts(&model))
}

/// Build a complete `.pptx` ZIP archive buffer from a `PptxReportModel` JSON.
#[wasm_bindgen]
pub fn io_pptx_to_bytes(model_json: &str) -> Vec<u8> {
    let Ok(model) = serde_json::from_str::<PptxReportModel>(model_json) else {
        return Vec::new();
    };
    to_pptx(&model)
}

/// Export a site progress update Excel workbook (`{ ok, filename, rowCount, bytesB64 }`).
#[wasm_bindgen]
pub fn io_progress_sheet_export(project_json: &str, cpm_json: &str, start_iso: &str) -> String {
    let proj: Value = match serde_json::from_str(project_json) {
        Ok(v) => v,
        Err(e) => return err_json(format!("bad project JSON ({e})")),
    };
    let cpm: Option<Value> = if cpm_json.trim().is_empty() {
        None
    } else {
        serde_json::from_str(cpm_json).ok()
    };
    let exp = export_site_progress_sheet_xlsx(&proj, cpm.as_ref(), start_iso);
    json!({
        "ok": true,
        "filename": exp.filename,
        "rowCount": exp.row_count,
        "bytesB64": B64.encode(&exp.bytes),
    })
    .to_string()
}

/// Parse an uploaded site progress Excel workbook from raw bytes.
#[wasm_bindgen]
pub fn io_progress_sheet_parse(bytes: &[u8], project_json: &str, start_iso: &str) -> String {
    let proj: Value = match serde_json::from_str(project_json) {
        Ok(v) => v,
        Err(e) => return err_json(format!("bad project JSON ({e})")),
    };
    to_json_string(&parse_site_progress_sheet_xlsx(bytes, &proj, start_iso))
}

/// Apply parsed site progress diff to a project JSON.
#[wasm_bindgen]
pub fn io_progress_sheet_apply(project_json: &str, parsed_json: &str, start_iso: &str) -> String {
    let proj: Value = match serde_json::from_str(project_json) {
        Ok(v) => v,
        Err(e) => return err_json(format!("bad project JSON ({e})")),
    };
    let parsed: solvarium_io::SiteProgressParseResult = match serde_json::from_str(parsed_json) {
        Ok(p) => p,
        Err(e) => return err_json(format!("bad SiteProgressParseResult JSON ({e})")),
    };
    to_json_string(&apply_site_progress_diff(&proj, &parsed, start_iso))
}

/// Normalize an Excel template column header string.
#[wasm_bindgen]
pub fn io_xlsx_templates_norm_header(header: &str) -> String {
    norm_header(header)
}

/// Compute cell serial date number from a cell JSON value.
#[wasm_bindgen]
pub fn io_xlsx_templates_cell_serial(cell_json: &str, date_1904: bool) -> String {
    let cell: Value = serde_json::from_str(cell_json).unwrap_or(Value::Null);
    json!({ "ok": true, "serial": cell_serial(&cell, date_1904) }).to_string()
}

/// Compute header fingerprint for a sparse rows map JSON.
#[wasm_bindgen]
pub fn io_xlsx_templates_fingerprint(rows_json: &str, max_rows: usize) -> String {
    let rows: BTreeMap<usize, BTreeMap<usize, Value>> = match serde_json::from_str(rows_json) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad rows map JSON ({e})")),
    };
    let limit = if max_rows == 0 { 60 } else { max_rows };
    to_json_string(&header_fingerprint(&rows, limit))
}

/// Parse an Acumen Risk uncertainty template XML string.
#[wasm_bindgen]
pub fn io_acumen_risk_parse_uncertainty(xml: &str) -> String {
    match parse_uncertainty_template(xml) {
        Ok(u) => json!({ "ok": true, "template": u }).to_string(),
        Err(e) => err_json(e.to_string()),
    }
}

/// Parse an Acumen Risk event/register template XML string.
#[wasm_bindgen]
pub fn io_acumen_risk_parse_event(xml: &str) -> String {
    match parse_event_template(xml) {
        Ok(ev) => json!({ "ok": true, "template": ev }).to_string(),
        Err(e) => err_json(e.to_string()),
    }
}

/// Sniff Acumen file format from raw bytes.
#[wasm_bindgen]
pub fn io_acumen_risk_sniff(bytes: &[u8]) -> String {
    to_json_string(&sniff_acumen(bytes))
}

/// Evaluate Acumen Risk helper bundle (shape, dur text, impact/prob/score/color).
#[wasm_bindgen]
pub fn io_acumen_risk_eval(payload_json: &str) -> String {
    let p: Value = match serde_json::from_str(payload_json) {
        Ok(v) => v,
        Err(e) => return err_json(format!("bad acumen risk payload JSON ({e})")),
    };
    let uxml = p["uncertaintyXml"].as_str().unwrap_or("");
    let exml = p["eventXml"].as_str().unwrap_or("");
    let u = if uxml.is_empty() {
        None
    } else {
        parse_uncertainty_template(uxml).ok()
    };
    let e = if exml.is_empty() {
        None
    } else {
        parse_event_template(exml).ok()
    };
    let (ir, pr, sc, col) = if let Some(ev) = e.as_ref() {
        let ir = impact_range(
            ev,
            p["impactCat"].as_str().unwrap_or("Schedule"),
            p["impactLvl"].as_str().unwrap_or("Medium"),
        );
        let pr = prob_range(ev, p["probLvl"].as_str().unwrap_or("Likely"));
        let lvls: Vec<String> = serde_json::from_value(p["scoreLvls"].clone())
            .unwrap_or_else(|_| vec!["Low".into(), "Medium".into()]);
        let lvls_ref: Vec<&str> = lvls.iter().map(String::as_str).collect();
        let sc = risk_score(ev, p["probLvl"].as_str().unwrap_or("Likely"), &lvls_ref);
        let col = score_color(Some(&ev.thresholds), sc);
        (ir, pr, sc, col)
    } else {
        (None, None, None, None)
    };
    json!({
        "ok": true,
        "shape": shape_of(p["shape"].as_str()),
        "dur": dur_text(&p["dur"]),
        "sniff": sniff_acumen(exml.as_bytes()),
        "uncertainty": u,
        "event": e,
        "impactRange": ir,
        "probRange": pr,
        "riskScore": sc,
        "scoreColor": col,
    })
    .to_string()
}

/// Return the embedded Spider Project `.sprj` schema knowledge dictionary JSON.
#[wasm_bindgen]
pub fn io_sprj_knowledge() -> String {
    to_json_string(sprj_knowledge())
}

/// Build, reconstruct, and list carried Spider attributes for round-trip preservation.
#[wasm_bindgen]
pub fn io_spider_carry_roundtrip(sp_json: &str, keep_json: &str, reduced_json: &str) -> String {
    let sp: Map<String, Value> = match serde_json::from_str(sp_json) {
        Ok(v) => v,
        Err(e) => return err_json(format!("bad sp JSON ({e})")),
    };
    let keep: BTreeMap<String, Vec<String>> = serde_json::from_str(keep_json).unwrap_or_default();
    let carry: Option<SpiderCarry> = build_spider_carry(&sp, &keep, &[]);
    let reduced: Map<String, Value> = serde_json::from_str(reduced_json).unwrap_or_default();
    let rebuilt = spider_from_source(&reduced, carry.as_ref());
    let attrs = carried_attributes(&rebuilt, carry.as_ref());
    json!({ "ok": true, "carry": carry, "rebuilt": rebuilt, "attrs": attrs }).to_string()
}

/// Inject project UDFs into an XER string.
#[wasm_bindgen]
pub fn io_xer_add_user_fields(xer: &str, project_json: &str) -> String {
    let proj: UdfProjectInput = match serde_json::from_str(project_json) {
        Ok(p) => p,
        Err(e) => return err_json(format!("bad UdfProjectInput JSON ({e})")),
    };
    ok_json(Value::String(add_user_fields(xer, &proj)))
}

/// Sanitize a P6 HTML memo string into safe text.
#[wasm_bindgen]
pub fn io_p6_safe_memo(html: &str) -> String {
    safe_memo(html)
}

/// Extract W4 P6 notebook/memo/step imports from XER text.
#[wasm_bindgen]
pub fn io_p6_apply_w4_import(xer: &str, task_id_map_json: &str, step_counts_json: &str) -> String {
    let id_map: HashMap<String, String> =
        serde_json::from_str(task_id_map_json).unwrap_or_default();
    let steps: HashMap<String, usize> = serde_json::from_str(step_counts_json).unwrap_or_default();
    to_json_string(&apply_w4_import_text(xer, &id_map, &steps))
}

/// Apply P6 alias normalization to a `P6AliasProject` JSON with default STD 5-day calendar.
#[wasm_bindgen]
pub fn io_p6_apply_aliases(project_json: &str) -> String {
    let proj: P6AliasProject = match serde_json::from_str(project_json) {
        Ok(p) => p,
        Err(e) => return err_json(format!("bad P6AliasProject JSON ({e})")),
    };
    let cal = Calendar::new(
        "STD",
        "Standard",
        [true, true, true, true, true, false, false],
        0,
        200,
    );
    let cals = HashMap::from([("STD".into(), cal)]);
    to_json_string(&apply_p6_aliases(&proj, &cals))
}

// ============================================================================
// Wave 3: Acumen Import, Field DOCX/PDF/XLSX, S-Curve XLSX, XLSX NTP/CD/DSV/
//         Patch, What-If Template, Spider Org/Model/Edit, XER Plan
// ============================================================================

/// Compute weighted quantile on an Acumen histogram `[[val, weight], ...]`.
#[wasm_bindgen]
pub fn io_acumen_quantile(hist_json: &str, q: f64) -> String {
    let hist: Vec<(f64, f64)> = serde_json::from_str::<Vec<Value>>(hist_json)
        .unwrap_or_default()
        .into_iter()
        .filter_map(|x| Some((x[0].as_f64()?, x[1].as_f64()?)))
        .collect();
    json!({ "ok": true, "value": quantile(&hist, q) }).to_string()
}

/// Import an Acumen `.afw` / `.xml` / `.gz` file from raw bytes.
#[wasm_bindgen]
pub fn io_acumen_import(name: &str, bytes: &[u8], mode: &str) -> String {
    let m = if mode.is_empty() { "risk" } else { mode };
    match import_acumen(name, bytes, m) {
        Ok(res) => json!({ "ok": true, "result": res }).to_string(),
        Err(e) => err_json(e.to_string()),
    }
}

/// Parse a `.docx` file from raw bytes into structured paragraphs and tables.
#[wasm_bindgen]
pub fn io_field_docx_read(bytes: &[u8]) -> String {
    match read_docx(bytes) {
        Ok(doc) => json!({ "ok": true, "doc": doc }).to_string(),
        Err(e) => err_json(e.to_string()),
    }
}

/// Extract Minutes of Meeting (MoM) structured items from a `.docx` buffer.
#[wasm_bindgen]
pub fn io_field_docx_mom(bytes: &[u8]) -> String {
    match read_docx(bytes) {
        Ok(doc) => {
            let mom = mom_from_docx(&doc);
            json!({ "ok": true, "doc": doc, "mom": mom }).to_string()
        }
        Err(e) => err_json(e.to_string()),
    }
}

/// Diff two `.docx` MoM documents from raw bytes.
#[wasm_bindgen]
pub fn io_field_docx_diff(bytes1: &[u8], bytes2: &[u8]) -> String {
    let d1 = match read_docx(bytes1) {
        Ok(d) => d,
        Err(e) => return err_json(format!("doc1: {e}")),
    };
    let d2 = match read_docx(bytes2) {
        Ok(d) => d,
        Err(e) => return err_json(format!("doc2: {e}")),
    };
    let m1 = mom_from_docx(&d1);
    let m2 = mom_from_docx(&d2);
    let diff = diff_items(&m1, &m2);
    json!({ "ok": true, "doc1": d1, "mom1": m1, "diff": diff }).to_string()
}

/// Probe PDF text layer and digital signatures from raw PDF bytes.
#[wasm_bindgen]
pub fn io_field_pdf_probe(pdf_bytes: &[u8]) -> String {
    json!({
        "ok": true,
        "layer": probe_layer(pdf_bytes).ok(),
        "sigs": read_signatures(pdf_bytes).ok(),
    })
    .to_string()
}

/// Map OCR/text-layer words to template anchor fields.
#[wasm_bindgen]
pub fn io_field_pdf_anchor_map(words_json: &str, profile_json: &str) -> String {
    let words: Vec<PdfWord> = serde_json::from_str(words_json).unwrap_or_default();
    let profile: Value = serde_json::from_str(profile_json).unwrap_or(Value::Null);
    to_json_string(&anchor_map(&words, &profile))
}

/// Cross-check extracted PDF field values against digital twin values.
#[wasm_bindgen]
pub fn io_field_pdf_cross_check(pdf_vals_json: &str, twin_vals_json: &str) -> String {
    let pdf_vals: BTreeMap<String, Value> = serde_json::from_str(pdf_vals_json).unwrap_or_default();
    let twin_vals: BTreeMap<String, Value> =
        serde_json::from_str(twin_vals_json).unwrap_or_default();
    to_json_string(&cross_check(&pdf_vals, &twin_vals))
}

/// Compute confidence grade, OCR plan, ink density, and pixel rect helpers.
#[wasm_bindgen]
pub fn io_field_pdf_helpers(payload_json: &str, rgba: &[u8]) -> String {
    let p: Value = match serde_json::from_str(payload_json) {
        Ok(v) => v,
        Err(e) => return err_json(format!("bad fieldPdf helpers JSON ({e})")),
    };
    let w = p["width"].as_u64().unwrap_or(0) as usize;
    let h = p["height"].as_u64().unwrap_or(0) as usize;
    let thresh = p["threshold"].as_f64().unwrap_or(128.0);
    let box_arr = p["box"].as_array();
    let r = if let Some(b) = box_arr
        && b.len() == 4
    {
        let bw = p["boxWidth"].as_u64().unwrap_or(200) as usize;
        let bh = p["boxHeight"].as_u64().unwrap_or(100) as usize;
        Some(rect_of(
            [
                b[0].as_f64().unwrap_or(0.0),
                b[1].as_f64().unwrap_or(0.0),
                b[2].as_f64().unwrap_or(0.0),
                b[3].as_f64().unwrap_or(0.0),
            ],
            bw,
            bh,
        ))
    } else {
        None
    };
    json!({
        "ok": true,
        "grades": [
            grade(Some("text"), false, false),
            grade(Some("text"), false, true),
            grade(Some("ocr"), false, false),
        ],
        "ocr": ocr_plan(&p["ocrInput"]),
        "ink": if w > 0 && h > 0 { Some(ink_of(rgba, w, h, None, thresh)) } else { None },
        "rect": r,
    })
    .to_string()
}

/// Despeckle an RGBA image buffer in Rust/WASM.
#[wasm_bindgen]
pub fn io_field_pdf_despeckle(rgba: &[u8], width: usize, height: usize) -> Vec<u8> {
    despeckle(rgba, width, height)
}

/// Read POB sheets from a field DPR `.xlsx` buffer.
#[wasm_bindgen]
pub fn io_field_xlsx_read_pob(bytes: &[u8], vessel: &str) -> String {
    match read_pob_sheets(bytes, vessel) {
        Ok(pob) => json!({ "ok": true, "pob": pob }).to_string(),
        Err(e) => err_json(e.to_string()),
    }
}

/// Open a field DPR `.xlsx` buffer and map it using a template profile JSON.
#[wasm_bindgen]
pub fn io_field_xlsx_map_template(bytes: &[u8], profile_json: &str) -> String {
    let profile: Value = serde_json::from_str(profile_json).unwrap_or(Value::Null);
    match open_workbook(bytes).and_then(|mut wb| map_template(&mut wb, &profile)) {
        Ok(mapped) => json!({ "ok": true, "mapped": mapped }).to_string(),
        Err(e) => err_json(e.to_string()),
    }
}

/// Write a POB roster `.xlsx` buffer from JSON rows and date ISO.
#[wasm_bindgen]
pub fn io_field_xlsx_write_roster(rows_json: &str, date_iso: &str) -> Vec<u8> {
    let rows: Vec<Value> = serde_json::from_str(rows_json).unwrap_or_default();
    write_roster_xlsx(&rows, date_iso)
}

/// Compute running totals, profile lookup, and unit normalization for field XLSX DPRs.
#[wasm_bindgen]
pub fn io_field_xlsx_helpers(days_json: &str, filenames_json: &str, units_json: &str) -> String {
    let days: Vec<Value> = serde_json::from_str(days_json).unwrap_or_default();
    let names: Vec<String> = serde_json::from_str(filenames_json).unwrap_or_default();
    let units: Vec<String> = serde_json::from_str(units_json).unwrap_or_default();
    let profiles: Vec<Option<String>> = names
        .iter()
        .map(|n| profile_for(n).map(str::to_owned))
        .collect();
    let normed: Vec<Value> = units
        .iter()
        .map(|u| serde_json::to_value(norm_units(u)).unwrap_or(Value::Null))
        .collect();
    json!({
        "ok": true,
        "totals": running_totals(&days),
        "profiles": profiles,
        "units": normed,
    })
    .to_string()
}

/// Build S-Curve time-phased series JSON from project + CPM + opts JSON.
#[wasm_bindgen]
pub fn io_scurve_build_series(project_json: &str, cpm_json: &str, opts_json: &str) -> String {
    let proj: Value = serde_json::from_str(project_json).unwrap_or(Value::Null);
    let cpm: Value = serde_json::from_str(cpm_json).unwrap_or(Value::Null);
    let opts: Value = serde_json::from_str(opts_json).unwrap_or(Value::Null);
    to_json_string(&build_scurve_series(&proj, &cpm, &opts))
}

/// Export an S-Curve `.xlsx` workbook (`{ ok, name, bytesB64 }`).
#[wasm_bindgen]
pub fn io_scurve_export_xlsx(project_json: &str, cpm_json: &str, opts_json: &str) -> String {
    let proj: Value = serde_json::from_str(project_json).unwrap_or(Value::Null);
    let cpm: Value = serde_json::from_str(cpm_json).unwrap_or(Value::Null);
    let opts: Value = serde_json::from_str(opts_json).unwrap_or(Value::Null);
    let exp = export_scurve_xlsx(&proj, &cpm, &opts);
    json!({ "ok": true, "name": exp.name, "bytesB64": B64.encode(&exp.bytes) }).to_string()
}

/// Export an Earned Hours `.xlsx` workbook (`{ ok, name, bytesB64 }`).
#[wasm_bindgen]
pub fn io_earned_hours_export_xlsx(project_json: &str, cpm_json: &str, opts_json: &str) -> String {
    let proj: Value = serde_json::from_str(project_json).unwrap_or(Value::Null);
    let cpm: Value = serde_json::from_str(cpm_json).unwrap_or(Value::Null);
    let opts: Value = serde_json::from_str(opts_json).unwrap_or(Value::Null);
    let exp = export_earned_hours_xlsx(&proj, &cpm, &opts);
    json!({ "ok": true, "name": exp.name, "bytesB64": B64.encode(&exp.bytes) }).to_string()
}

/// Evaluate, trace, compute dependents, parse cells, and write cached values for XLSX NTP sheets.
#[wasm_bindgen]
pub fn io_xlsx_ntp_eval(input_json: &str, trace_ref: &str, dep_ref: &str) -> String {
    let input: EvalNtpInput = match serde_json::from_str(input_json) {
        Ok(i) => i,
        Err(e) => return err_json(format!("bad EvalNtpInput JSON ({e})")),
    };
    let eval = eval_ntp(&input);
    let trace = if trace_ref.is_empty() {
        Value::Null
    } else {
        serde_json::to_value(trace_ntp(&input, trace_ref)).unwrap_or(Value::Null)
    };
    let deps = if dep_ref.is_empty() {
        Value::Null
    } else {
        serde_json::to_value(ntp_dependents(&input, Some(dep_ref), None)).unwrap_or(Value::Null)
    };
    json!({ "ok": true, "eval": eval, "trace": trace, "deps": deps }).to_string()
}

/// Parse XLSX sheet XML cells and optionally write cached values back to sheet XML.
#[wasm_bindgen]
pub fn io_xlsx_ntp_sheet_cells(sheet_xml: &str, sst_json: &str) -> String {
    let sst: Vec<String> = serde_json::from_str(sst_json).unwrap_or_default();
    to_json_string(&ntp_sheet_cells(sheet_xml, &sst))
}

/// Write evaluated cached formula values back into XLSX sheet XML.
#[wasm_bindgen]
pub fn io_xlsx_ntp_write_cached(sheet_xml: &str, cells_json: &str) -> String {
    let cells: Vec<solvarium_io::EvalNtpCellResult> =
        serde_json::from_str(cells_json).unwrap_or_default();
    write_cached_values(sheet_xml, &cells)
}

/// Parse a Contract Dates (CD) workbook from extracted `CdSheetCell[]` JSON.
#[wasm_bindgen]
pub fn io_xlsx_cd_book_read(cells_json: &str) -> String {
    let cells: Vec<CdSheetCell> = match serde_json::from_str(cells_json) {
        Ok(c) => c,
        Err(e) => return err_json(format!("bad CdSheetCell[] JSON ({e})")),
    };
    to_json_string(&read_cd_book(&cells, None))
}

/// Shift Excel formula cell references by `(row_delta, col_delta)`.
#[wasm_bindgen]
pub fn io_xlsx_dsv_shift_formula(formula: &str, row_delta: i32, col_delta: i32) -> String {
    shift_formula(formula, row_delta as isize, col_delta as isize)
}

/// Parse a DSV (Diving Support Vessel) Excel workbook from raw bytes.
#[wasm_bindgen]
pub fn io_xlsx_dsv_book_read(bytes: &[u8]) -> String {
    match read_dsv_book(bytes) {
        Ok(book) => json!({ "ok": true, "book": book }).to_string(),
        Err(e) => err_json(e.to_string()),
    }
}

/// Convert Unix epoch milliseconds to Excel serial date number.
#[wasm_bindgen]
pub fn io_xlsx_patch_serial_of(ms: f64) -> f64 {
    serial_of(ms)
}

/// Build an `.xlsx` workbook buffer from a structured book JSON.
#[wasm_bindgen]
pub fn io_xlsx_book_to_bytes(book_json: &str) -> Vec<u8> {
    let Ok(book) = serde_json::from_str::<Value>(book_json) else {
        return Vec::new();
    };
    book_to_xlsx(&book)
}

/// Patch an `.xlsx` workbook buffer with an array of patch operations JSON.
#[wasm_bindgen]
pub fn io_xlsx_patch(bytes: &[u8], ops_json: &str) -> String {
    let ops: Vec<Value> = match serde_json::from_str(ops_json) {
        Ok(o) => o,
        Err(e) => return err_json(format!("bad patch ops JSON ({e})")),
    };
    match patch_xlsx(bytes, &ops, None) {
        Ok(res) => json!({
            "ok": true,
            "report": res.report,
            "bytesB64": B64.encode(&res.bytes),
        })
        .to_string(),
        Err(e) => err_json(e.to_string()),
    }
}

/// Build a log-rows patch operation for DSV workbooks.
#[wasm_bindgen]
pub fn io_xlsx_log_rows_op(
    book_json: &str,
    read_meta_json: &str,
    fixed_json: &str,
    end_ms: f64,
) -> String {
    let book: Value = serde_json::from_str(book_json).unwrap_or(Value::Null);
    let meta: Value = serde_json::from_str(read_meta_json).unwrap_or(Value::Null);
    let fixed: Vec<Value> = serde_json::from_str(fixed_json).unwrap_or_default();
    match log_rows_op(&book, &meta, &fixed, end_ms) {
        Ok(op) => json!({ "ok": true, "op": op }).to_string(),
        Err(e) => err_json(e.to_string()),
    }
}

/// Rewrite a What-If Excel template workbook buffer with row plans JSON.
#[wasm_bindgen]
pub fn io_whatif_template_rewrite(
    bytes: &[u8],
    sheet: &str,
    body_start_row: usize,
    start_col: usize,
    end_col: usize,
    plans_json: &str,
) -> String {
    let plans: Vec<WhatIfRowPlan> = match serde_json::from_str(plans_json) {
        Ok(p) => p,
        Err(e) => return err_json(format!("bad WhatIfRowPlan[] JSON ({e})")),
    };
    match rewrite_whatif_template(
        bytes,
        sheet,
        body_start_row,
        start_col,
        end_col,
        &plans,
        None,
    ) {
        Ok(r) => json!({
            "ok": true,
            "rows": r.rows,
            "recalc": r.recalc,
            "bytesB64": B64.encode(&r.bytes),
        })
        .to_string(),
        Err(e) => err_json(e.to_string()),
    }
}

/// Extract Spider organization & programme structures from a Spider JSON object.
#[wasm_bindgen]
pub fn io_spider_org_programme(sp_json: &str, name: &str) -> String {
    let sp: Value = serde_json::from_str(sp_json).unwrap_or(Value::Null);
    let opt_name = if name.is_empty() { None } else { Some(name) };
    json!({
        "ok": true,
        "org": spider_org(&sp, opt_name),
        "prog": spider_programme(&sp, opt_name),
    })
    .to_string()
}

/// Extract Spider model extension fields and import map size.
#[wasm_bindgen]
pub fn io_spider_model_ext(sp_json: &str, project_json: &str) -> String {
    let sp: Value = serde_json::from_str(sp_json).unwrap_or(Value::Null);
    let proj: Value = serde_json::from_str(project_json).unwrap_or(Value::Null);
    let res = spider_model_ext(&sp, &proj);
    json!({
        "ok": true,
        "ext": res.ext,
        "report": res.report,
        "mapSize": spider_import_map().len(),
    })
    .to_string()
}

/// Sync edited project fields back onto a Spider source base JSON.
#[wasm_bindgen]
pub fn io_spider_edit_sync(project_json: &str, base_json: &str) -> String {
    let proj: Value = serde_json::from_str(project_json).unwrap_or(Value::Null);
    let base: Value = serde_json::from_str(base_json).unwrap_or(Value::Null);
    to_json_string(&sync_spider_source_with_base(&proj, &base))
}

/// Compute XER day plan, apply plan to XER text, and compute plan diffs.
#[wasm_bindgen]
pub fn io_xer_plan_apply(
    project_json: &str,
    cpm_json: &str,
    start_iso: &str,
    xer_text: &str,
    code: &str,
) -> String {
    let proj: Value = serde_json::from_str(project_json).unwrap_or(Value::Null);
    let cpm: Option<Value> = if cpm_json.trim().is_empty() {
        None
    } else {
        serde_json::from_str(cpm_json).ok()
    };
    let start_opt = if start_iso.is_empty() {
        None
    } else {
        Some(start_iso)
    };
    let plan = day_plan(&proj, cpm.as_ref(), cpm.as_ref(), start_opt, false);
    let code_opt = if code.is_empty() { None } else { Some(code) };
    let stamped = if xer_text.is_empty() {
        None
    } else {
        apply_plan(xer_text, proj["name"].as_str(), &plan, code_opt, None).ok()
    };
    let diffs = stamped
        .as_deref()
        .and_then(|s| plan_diffs(s, &proj, &plan).ok());
    json!({
        "ok": true,
        "short": short_name(code_opt, None),
        "plan": plan,
        "xer": stamped,
        "diffs": diffs,
    })
    .to_string()
}

// ============================================================================
// Wave 4: XLSX Gantt, Import Templates, Spider JSON, XER Export,
//         Parity Interchange Audit, Scenario Delivery
// ============================================================================

/// Convert CSV bytes to an `.xlsx` workbook buffer.
#[wasm_bindgen]
pub fn io_xlsx_gantt_csv_to_workbook(csv_bytes: &[u8]) -> Vec<u8> {
    csv_to_workbook(csv_bytes)
}

/// List worksheet names and metadata from an `.xlsx` workbook buffer.
#[wasm_bindgen]
pub fn io_xlsx_gantt_list_sheets(xlsx_bytes: &[u8]) -> String {
    match list_workbook_sheets(xlsx_bytes) {
        Ok(sheets) => json!({ "ok": true, "sheets": sheets }).to_string(),
        Err(e) => err_json(e.to_string()),
    }
}

/// Build an uncertainty `.xlsx` workbook buffer from `UncertaintyRow[]` JSON.
#[wasm_bindgen]
pub fn io_xlsx_gantt_uncertainty_to_workbook(rows_json: &str) -> Vec<u8> {
    let rows: Vec<UncertaintyRow> = serde_json::from_str(rows_json).unwrap_or_default();
    uncertainty_to_workbook(&rows)
}

/// Evaluate XLSX Gantt scalar utilities (unxml, xml_escape, col/idx, dates, tint, slug).
#[wasm_bindgen]
pub fn io_xlsx_gantt_helpers(payload_json: &str) -> String {
    let p: Value = match serde_json::from_str(payload_json) {
        Ok(v) => v,
        Err(e) => return err_json(format!("bad xlsxGantt helpers JSON ({e})")),
    };
    json!({
        "ok": true,
        "unxml": unxml(p["xmlIn"].as_str().unwrap_or("")),
        "xml": xml_escape(p["rawIn"].as_str().unwrap_or("")),
        "colToIdx": col_to_idx(p["col"].as_str().unwrap_or("A")),
        "idxToCol": idx_to_col(p["idx"].as_u64().unwrap_or(1) as usize),
        "serial": iso_to_serial(p["iso"].as_str().unwrap_or("2026-01-05")),
        "iso": serial_to_iso(p["serial"].as_f64().unwrap_or(46027.0)),
        "added": add_days(p["iso"].as_str().unwrap_or("2026-01-05"), p["delta"].as_i64().unwrap_or(0)),
        "between": days_between(p["iso"].as_str().unwrap_or("2026-01-05"), p["iso2"].as_str().unwrap_or("2026-01-15")),
        "textDate": gantt_parse_text_date(p["textDate"].as_str().unwrap_or("")),
        "slug": gantt_slug(p["slugIn"].as_str().unwrap_or(""), 24),
        "tinted": apply_tint(p["hex"].as_str().unwrap_or("4472C4"), p["tint"].as_f64().unwrap_or(0.0)),
    })
    .to_string()
}

/// Extract normalized worksheet grids from an `.xlsx` workbook buffer.
#[wasm_bindgen]
pub fn io_import_templates_grids(xlsx_bytes: &[u8]) -> String {
    match grids(xlsx_bytes) {
        Ok(g) => json!({ "ok": true, "sheets": g }).to_string(),
        Err(e) => err_json(e.to_string()),
    }
}

/// Serialize an EoT register JSON into an `.xlsx` workbook buffer.
#[wasm_bindgen]
pub fn io_import_templates_eot_to_workbook(eot_json: &str) -> Vec<u8> {
    let eot: Value = serde_json::from_str(eot_json).unwrap_or(Value::Null);
    eot_to_workbook(&eot)
}

/// Parse an EoT register `.xlsx` workbook buffer.
#[wasm_bindgen]
pub fn io_import_templates_eot_from_workbook(xlsx_bytes: &[u8]) -> String {
    to_json_string(&eot_from_workbook(xlsx_bytes))
}

/// Serialize benchmark entries JSON array into an `.xlsx` workbook buffer.
#[wasm_bindgen]
pub fn io_import_templates_benchmark_to_workbook(entries_json: &str) -> Vec<u8> {
    let entries: Vec<Value> = serde_json::from_str(entries_json).unwrap_or_default();
    benchmark_to_workbook(&entries)
}

/// Parse a benchmark `.xlsx` workbook buffer.
#[wasm_bindgen]
pub fn io_import_templates_benchmark_from_workbook(xlsx_bytes: &[u8]) -> String {
    to_json_string(&benchmark_from_workbook(xlsx_bytes))
}

/// Build a bundled import template `.xlsx` buffer by template ID.
#[wasm_bindgen]
pub fn io_import_templates_build(template_id: &str) -> Vec<u8> {
    build_import_template(template_id).unwrap_or_default()
}

/// Parse a Spider Project JSON text into a normalized JSON value.
#[wasm_bindgen]
pub fn io_spider_json_parse(text: &str) -> String {
    match parse_spider_json(text) {
        Ok(v) => json!({ "ok": true, "value": v }).to_string(),
        Err(e) => err_json(e.to_string()),
    }
}

/// Repair mojibake Cyrillic text in a Spider JSON payload.
#[wasm_bindgen]
pub fn io_spider_json_repair_text(sp_json: &str) -> String {
    let sp: Value = match serde_json::from_str(sp_json) {
        Ok(v) => v,
        Err(e) => return err_json(format!("bad Spider JSON ({e})")),
    };
    match repair_spider_text(&sp) {
        Ok(fixed) => json!({ "ok": true, "value": fixed }).to_string(),
        Err(e) => err_json(e.to_string()),
    }
}

/// Reduce a Spider source payload to fit storage limits.
#[wasm_bindgen]
pub fn io_spider_json_reduce(sp_json: &str, soft_bytes: usize, hard_bytes: usize) -> String {
    let sp: Value = match serde_json::from_str(sp_json) {
        Ok(v) => v,
        Err(e) => return err_json(format!("bad Spider JSON ({e})")),
    };
    match reduce_spider_source(&sp, soft_bytes, hard_bytes) {
        Ok(res) => json!({ "ok": true, "value": res }).to_string(),
        Err(e) => err_json(e.to_string()),
    }
}

/// Compute Spider schedule and resource fingerprints, tab text, and project diff.
#[wasm_bindgen]
pub fn io_spider_json_helpers(payload_json: &str) -> String {
    let p: Value = match serde_json::from_str(payload_json) {
        Ok(v) => v,
        Err(e) => return err_json(format!("bad Spider helpers JSON ({e})")),
    };
    let fixed = repair_spider_text(&p["sp"]).unwrap_or(Value::Null);
    let (cal_model, _) = read_spider_calendar_model(&fixed).unwrap_or_else(|_| {
        (
            solvarium_sprj::SpiderCalendarModel {
                weeks: BTreeMap::new(),
                calendars: BTreeMap::new(),
                resources: BTreeMap::new(),
                assigns: BTreeMap::new(),
                default_cal: None,
            },
            Vec::new(),
        )
    });
    let ms = parse_spider_date(p["dateStr"].as_str().unwrap_or("")).unwrap_or(0);
    let next_yr = add_spider_period(ms, 1, 1, "Year").unwrap_or(0);
    let inter = intersect_shifts(&[(480, 720), (780, 1020)], &[(600, 900)]);
    let reduced = reduce_spider_source(&fixed, 600_000, 1_200_000)
        .ok()
        .flatten();
    let vl = spider_variable_load(&fixed, "off").ok();
    let stale = spider_stale_export(&fixed).ok().flatten();
    json!({
        "ok": true,
        "repairedName": fixed["project"]["Name"],
        "cafe": fix_cyrillic_str("Caf\u{00e9}"),
        "formattedDate": format_spider_date(ms),
        "nextYearDate": format_spider_date(next_yr),
        "inter": inter.into_iter().map(|(s, e)| vec![s, e]).collect::<Vec<_>>(),
        "defaultCal": cal_model.default_cal,
        "kept": reduced.as_ref().and_then(|r| r["kept"].as_str()),
        "fp": spider_fingerprint(&p["project"]),
        "fpR": spider_resource_fingerprint(&p["project"]),
        "loadBlank": spider_load(&json!({ "Load": "", "LoadPlan": "0" })),
        "varMin": spider_var_min(&fixed["assigns"][0], &fixed["activities"][0]),
        "vl": vl,
        "stale": stale,
        "tabText": project_to_spider_tab_text(&p["project"], 8.0),
        "diff": diff_projects(&p["project"], &p["project2"]),
    })
    .to_string()
}

/// Compute Spider schedule fingerprint for a project JSON.
#[wasm_bindgen]
pub fn io_spider_fingerprint(project_json: &str) -> String {
    let proj: Value = serde_json::from_str(project_json).unwrap_or(Value::Null);
    spider_fingerprint(&proj)
}

/// Compute Spider resource fingerprint for a project JSON.
#[wasm_bindgen]
pub fn io_spider_resource_fingerprint(project_json: &str) -> String {
    let proj: Value = serde_json::from_str(project_json).unwrap_or(Value::Null);
    spider_resource_fingerprint(&proj)
}

/// Convert a project JSON into Spider tab-delimited export text.
#[wasm_bindgen]
pub fn io_spider_project_to_tab_text(project_json: &str, hours_per_day: f64) -> String {
    let proj: Value = serde_json::from_str(project_json).unwrap_or(Value::Null);
    let hpd = if hours_per_day.is_finite() && hours_per_day > 0.0 {
        hours_per_day
    } else {
        8.0
    };
    project_to_spider_tab_text(&proj, hpd)
}

/// Diff two Solvarium/Spider project JSON payloads.
#[wasm_bindgen]
pub fn io_spider_diff_projects(prev_json: &str, cur_json: &str) -> String {
    let prev: Value = serde_json::from_str(prev_json).unwrap_or(Value::Null);
    let cur: Value = serde_json::from_str(cur_json).unwrap_or(Value::Null);
    to_json_string(&diff_projects(&prev, &cur))
}

/// Compute XER export provenance, change note, stable IDs, and P6 XML conversion.
#[wasm_bindgen]
pub fn io_xer_export_bundle(
    prev_json: &str,
    cur_json: &str,
    xer_text: &str,
    from_label: &str,
    to_label: &str,
) -> String {
    let empty_proj = || ExportProject {
        activities: Vec::new(),
        calendars: HashMap::new(),
        default_cal: None,
        data_date: None,
    };
    let prev: ExportProject = serde_json::from_str(prev_json).unwrap_or_else(|_| empty_proj());
    let cur: ExportProject = serde_json::from_str(cur_json).unwrap_or_else(|_| empty_proj());
    let prov = provenance(&prev, &cur);
    let note = change_note(&prov, from_label, to_label);
    let prev_ids: Vec<String> = prev.activities.iter().map(|a| a.id.clone()).collect();
    let xer_out = if xer_text.is_empty() {
        String::new()
    } else {
        stable_ids(xer_text, &prev_ids, &note).unwrap_or_default()
    };
    let p6 = if xer_out.is_empty() {
        None
    } else {
        xer_to_p6xml(&xer_out).ok()
    };
    json!({
        "ok": true,
        "prov": prov,
        "note": note,
        "xer": xer_out,
        "p6xml": p6.as_ref().map(|r| r.text.clone()),
        "crossDates": p6.as_ref().map(|r| r.cross_dates.clone()).unwrap_or_default(),
        "hasMemo": xer_out.contains("Revision note"),
    })
    .to_string()
}

/// Convert XER text directly into P6 XML with cross-date diagnostics.
#[wasm_bindgen]
pub fn io_xer_to_p6xml(xer_text: &str) -> String {
    match xer_to_p6xml(xer_text) {
        Ok(res) => {
            json!({ "ok": true, "xml": res.text, "crossDates": res.cross_dates }).to_string()
        }
        Err(e) => err_json(e.to_string()),
    }
}

/// Format export filename and MSP warning helpers, plus round-trip project check.
#[wasm_bindgen]
pub fn io_xer_export_filename(code: &str, label: &str, data_date: &str, ext: &str) -> String {
    export_filename(code, label, data_date, ext)
}

/// Format an MSP export warning message from code and activity IDs JSON.
#[wasm_bindgen]
pub fn io_xer_format_msp_warning(code: &str, ids_json: &str) -> String {
    let ids: Vec<String> = serde_json::from_str(ids_json).unwrap_or_default();
    format_msp_warning(code, &ids)
}

/// Compare source and round-tripped `ExportProject` JSON payloads.
#[wasm_bindgen]
pub fn io_xer_round_trip_check(src_json: &str, back_json: &str) -> String {
    let Ok(src) = serde_json::from_str::<ExportProject>(src_json) else {
        return err_json("bad src ExportProject JSON");
    };
    let Ok(back) = serde_json::from_str::<ExportProject>(back_json) else {
        return err_json("bad back ExportProject JSON");
    };
    to_json_string(&round_trip_check_projects(&src, &back))
}

/// Build the rich interchange parity fixture, summary, and CSV export.
#[wasm_bindgen]
pub fn io_parity_interchange_fixture() -> String {
    let fix = build_rich_interchange_fixture();
    let sum = fixture_summary(&fix);
    let csv = build_csv_from_project(&fix);
    json!({
        "ok": true,
        "summary": sum,
        "csvLen": csv.len(),
        "csvHead": csv.lines().next().unwrap_or(""),
    })
    .to_string()
}

/// Run the full Rust interchange parity audit (XER / P6 XML / MSP XML / CSV / SLV).
#[wasm_bindgen]
pub fn io_parity_interchange_audit() -> String {
    to_json_string(&run_interchange_parity_audit())
}

/// Canonicalize a JSON string with deterministic sorted keys (`scenarioDelivery/model.ts`).
#[wasm_bindgen]
pub fn io_scenario_stable_json(input_json: &str) -> String {
    let v: Value = match serde_json::from_str(input_json) {
        Ok(val) => val,
        Err(e) => return err_json(format!("bad JSON ({e})")),
    };
    match stable_json(&v) {
        Ok(s) => ok_json(Value::String(s)),
        Err(e) => err_json(e.to_string()),
    }
}

/// Verify checksum & schema of a saved scenario case JSON buffer.
#[wasm_bindgen]
pub fn io_scenario_verify_saved_case(bytes: &[u8]) -> String {
    match verify_saved_case_bytes(bytes) {
        Ok(v) => json!({ "ok": true, "value": v }).to_string(),
        Err(e) => err_json(e.to_string()),
    }
}

/// Evaluate Scenario Delivery bundle (stable JSON, SHA-256, risk curves, formatting, brief).
#[wasm_bindgen]
pub fn io_scenario_delivery_eval(payload_json: &str) -> String {
    let p: Value = match serde_json::from_str(payload_json) {
        Ok(v) => v,
        Err(e) => return err_json(format!("bad scenario delivery JSON ({e})")),
    };
    let stab = stable_json(&p["obj"]).unwrap_or_default();
    let dig = digest_sha256_hex(stab.as_bytes());
    let samples: Vec<f64> = p["samples"]
        .as_array()
        .map(|a| a.iter().filter_map(Value::as_f64).collect())
        .unwrap_or_default();
    let curve: Vec<f64> = p["curve"]
        .as_array()
        .map(|a| a.iter().filter_map(Value::as_f64).collect())
        .unwrap_or_default();
    let risk = verify_risk_curves(
        5,
        "2026-01-05",
        "2026-01-05",
        samples.len() as i64,
        42,
        "M99",
        Some("cpm".into()),
        &curve,
        None,
        &samples,
        None,
    )
    .ok();
    let payload = json!({ "input": { "version": "Solvarium.review/1", "title": "Demo" } });
    let csum = digest_sha256_hex(stable_json(&payload).unwrap_or_default().as_bytes());
    let saved = json!({
        "input": { "version": "Solvarium.review/1", "title": "Demo" },
        "checksum": csum,
    });
    let verified_ok =
        verify_saved_case_bytes(stable_json(&saved).unwrap_or_default().as_bytes()).is_ok();
    let brief = brief_for(
        "Demo",
        "2026-01-05",
        "Base",
        "2026-02-01",
        "CPM",
        false,
        None,
        &[],
        &[],
        &dig,
    );
    json!({
        "ok": true,
        "stable": stab,
        "digest": dig,
        "risk": risk,
        "verifiedOk": verified_ok,
        "dayFmt": format_review_day(Some("2026-01-05")),
        "shiftFmt": format_shift(-3),
        "signedFmt": format_signed(4),
        "cleaned": clean_text("A  \u{2192}  B"),
        "measured": (measure_text("Hello World", false) * 1000.0).round() / 1000.0,
        "fitted": fit_text("A very long title for scenario delivery", 20.0, 90.0, false),
        "briefHasHeader": brief.contains("SOLVARIUM  /  SCENARIO REVIEW"),
    })
    .to_string()
}
