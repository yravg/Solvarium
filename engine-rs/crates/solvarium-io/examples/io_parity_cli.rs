//! Tiny CLI harness for cross-language parity tests (`app/scripts/test-parity-rust-io-complete.mjs`).
//! Reads JSON commands from stdin (`{ "op": "...", "payload": ... }`) and prints JSON results on stdout.

use std::collections::{BTreeMap, HashMap};
use std::io::{self, Read};

use serde_json::{Map, Value, json};
use solvarium_core::Calendar;
use solvarium_core::safe_zip::{SafeUnzipOpts, safe_unzip, zip_names, zip_write};
use solvarium_io::{
    CdSheetCell, EvalNtpInput, ImportDiagnosticLike, PdfGanttRow, PdfWord, PptxReportModel,
    RemapNamesInput, SpiderLayoutRow, WhatIfRowPlan, WriteScnfInput, add_days, anchor_map,
    apply_activity_details, apply_site_progress_diff, apply_tint, bar_settings_from_plf,
    benchmark_from_workbook, benchmark_to_workbook, book_to_xlsx, brief_for,
    build_import_error_summary, build_import_log_text, build_scurve_series,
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
    stable_json, suggest_fix_for_warning, timescale_settings_from_plf, to_pptx, trace_ntp, unxml,
    verify_risk_curves, verify_saved_case_bytes, write_cached_values, write_plf, write_plf_bytes,
    write_roster_xlsx, write_scnf, xml_escape,
};
use solvarium_sprj::{
    SpiderCarry, add_spider_period, build_spider_carry, carried_attributes, diff_projects,
    fix_cyrillic_str, format_spider_date, intersect_shifts, parse_spider_date,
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
    check_export, day_plan, derive_demand, dur_code, dur_xml, fields_from_row, fixture_summary,
    parse_xer, pct_code, pct_xml, plan_diffs, project_selection, provenance, read_sched_options,
    read_xer_archive, safe_memo, short_name, stable_ids, task_patch, xer_to_p6xml,
    xer_version_info,
};

fn handle(req: &Value) -> Value {
    let op = req["op"].as_str().unwrap_or("");
    let p = &req["payload"];
    match op {
        "plf_roundtrip" => {
            let input = p["text"].as_str().unwrap_or("");
            match parse_plf(input) {
                Ok(doc) => json!({ "ok": true, "doc": doc, "written": write_plf(&doc) }),
                Err(e) => json!({ "ok": false, "error": e.error, "offset": e.offset }),
            }
        }
        "plf_bytes_roundtrip" => {
            let bytes: Vec<u8> = p["bytes"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_u64().map(|n| n as u8))
                        .collect()
                })
                .unwrap_or_default();
            match parse_plf_bytes(&bytes) {
                Ok(doc) => json!({ "ok": true, "doc": doc, "writtenBytes": write_plf_bytes(&doc) }),
                Err(e) => json!({ "ok": false, "error": e.error, "offset": e.offset }),
            }
        }
        "rpt_parse" => {
            let text = p["text"].as_str().unwrap_or("");
            let fallback = p["fallback"].as_str().unwrap_or("Imported Report");
            serde_json::to_value(parse_rpt_text(text, fallback)).unwrap_or(Value::Null)
        }
        "scnf_read" => {
            let text = p["text"].as_str().unwrap_or("");
            let file_name = p["fileName"].as_str();
            serde_json::to_value(read_scnf(text, file_name)).unwrap_or(Value::Null)
        }
        "scnf_decode" => {
            let bytes: Vec<u8> = p["bytes"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_u64().map(|n| n as u8))
                        .collect()
                })
                .unwrap_or_default();
            json!({ "text": decode_scnf(&bytes) })
        }
        "scnf_write" => {
            let input: WriteScnfInput = serde_json::from_value(p.clone()).unwrap_or_default();
            json!({ "text": write_scnf(&input) })
        }
        "spider_modes" => {
            let rows: Vec<SpiderLayoutRow> =
                serde_json::from_value(p["rows"].clone()).unwrap_or_default();
            serde_json::to_value(import_spider_modes(&rows)).unwrap_or(Value::Null)
        }
        "exif_date" => {
            let bytes: Vec<u8> = p["bytes"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_u64().map(|n| n as u8))
                        .collect()
                })
                .unwrap_or_default();
            json!({ "date": exif_date(&bytes) })
        }
        "acumen_metrics_xml" => {
            let text = p["text"].as_str().unwrap_or("");
            match read_metric_xml(text) {
                Ok(lib) => json!({ "ok": true, "library": lib }),
                Err(e) => json!({ "ok": false, "error": e.to_string() }),
            }
        }
        "pdf_gantt" => {
            let text = p["text"].as_str().unwrap_or("");
            let res = gantt_rows(text);
            let checks: Vec<Option<String>> = res.rows.iter().map(date_check).collect();
            let csv = gantt_csv(&res.rows);
            json!({ "rows": res.rows, "pages": res.pages, "checks": checks, "csv": csv })
        }
        "pdf_date_check" => match serde_json::from_value::<PdfGanttRow>(p.clone()) {
            Ok(row) => json!({ "issue": date_check(&row) }),
            Err(e) => json!({ "error": e.to_string() }),
        },
        "xlsx_names_remap" => match serde_json::from_value::<RemapNamesInput>(p.clone()) {
            Ok(input) => serde_json::to_value(remap_names(&input)).unwrap_or(Value::Null),
            Err(e) => json!({ "error": e.to_string() }),
        },
        "xlsx_names_xml" => {
            let wb = p["wb"].as_str().unwrap_or("");
            let refs_owned: Vec<Option<String>> =
                serde_json::from_value(p["refs"].clone()).unwrap_or_default();
            let refs_slice: Vec<Option<&str>> = refs_owned.iter().map(|o| o.as_deref()).collect();
            json!({
                "parsed": parse_defined_names(wb),
                "patched": patch_workbook_xml(wb, &refs_slice),
            })
        }
        "xer_sched_options" => {
            let xer = p["xer"].as_str().unwrap_or("");
            match parse_xer(xer) {
                Ok(doc) => {
                    let sel = project_selection(&doc, p["projId"].as_str());
                    let so = read_sched_options(&doc, None).ok();
                    let vi = xer_version_info(&doc.header);
                    json!({ "ok": true, "selection": sel, "schedOptions": so, "versionInfo": vi })
                }
                Err(e) => json!({ "ok": false, "error": e.to_string() }),
            }
        }
        "p6_task_fields" => {
            let row: P6TaskRow = serde_json::from_value(p["row"].clone()).unwrap_or_default();
            let act: P6ActivityTaskFields =
                serde_json::from_value(p["act"].clone()).unwrap_or_default();
            let fields = fields_from_row(&row, |s| s.parse::<i64>().ok());
            let patch = task_patch(&act, Some(&row));
            json!({
                "durCode": dur_code(p["durLabel"].as_str().unwrap_or("")),
                "durXml": dur_xml(p["durCode"].as_str().unwrap_or("")),
                "pctCode": pct_code(p["pctLabel"].as_str().unwrap_or("")),
                "pctXml": pct_xml(p["pctCode"].as_str().unwrap_or("")),
                "fields": fields,
                "patch": patch,
            })
        }
        "derive_demand" => {
            let rows: Vec<AssignmentRow> =
                serde_json::from_value(p["rows"].clone()).unwrap_or_default();
            serde_json::to_value(derive_demand(&rows)).unwrap_or(Value::Null)
        }
        "xer_check_export" => {
            let proj: ExportCheckProject =
                serde_json::from_value(p["project"].clone()).unwrap_or_default();
            let hpd = p["hoursPerDay"].as_f64().unwrap_or(8.0);
            serde_json::to_value(check_export(&proj, hpd)).unwrap_or(Value::Null)
        }
        // Wave 2 ops
        "safe_zip_roundtrip" => {
            let entries_in: Vec<(String, String)> =
                serde_json::from_value(p["entries"].clone()).unwrap_or_default();
            let refs: Vec<(&str, &[u8])> = entries_in
                .iter()
                .map(|(k, v)| (k.as_str(), v.as_bytes()))
                .collect();
            let z = zip_write(&refs, 6);
            let names = zip_names(&z).unwrap_or_default();
            let unpacked: BTreeMap<String, String> = safe_unzip(&z, SafeUnzipOpts::default())
                .unwrap_or_default()
                .into_iter()
                .map(|(k, v)| (k, String::from_utf8_lossy(&v).into_owned()))
                .collect();
            json!({ "names": names, "unpacked": unpacked, "bytes": z })
        }
        "xer_archive_read" => {
            let bytes: Vec<u8> = p["bytes"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_u64().map(|n| n as u8))
                        .collect()
                })
                .unwrap_or_default();
            match read_xer_archive(&bytes) {
                Ok(None) => json!({ "ok": true, "pack": true }),
                Ok(Some(list)) => {
                    let out: Vec<Value> = list
                        .into_iter()
                        .map(|e| json!({ "name": e.name, "text": String::from_utf8_lossy(&e.bytes) }))
                        .collect();
                    json!({ "ok": true, "pack": false, "entries": out })
                }
                Err(e) => json!({ "ok": false, "error": e.to_string() }),
            }
        }
        "plf_layout" => {
            let text = p["text"].as_str().unwrap_or("");
            match parse_plf(text) {
                Ok(doc) => {
                    let lay = layout_from_plf(&doc);
                    let bars = bar_settings_from_plf(&lay);
                    let ts = timescale_settings_from_plf(&lay);
                    let patch = layout_patch_from_plf(&lay);
                    let prefs = apply_activity_details(&lay.details);
                    let written = plf_from_layout(Some(&lay), p.get("state"));
                    json!({
                        "ok": true,
                        "name": lay.name,
                        "columns": lay.columns,
                        "unknownColumns": lay.unknown_columns,
                        "group": lay.group,
                        "bars": bars,
                        "timescale": ts,
                        "patch": patch,
                        "prefs": prefs,
                        "writtenText": String::from_utf8_lossy(&written),
                    })
                }
                Err(e) => json!({ "ok": false, "error": e.error }),
            }
        }
        "afw_metrics" => {
            let bytes: Vec<u8> = p["bytes"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_u64().map(|n| n as u8))
                        .collect()
                })
                .unwrap_or_default();
            serde_json::to_value(read_afw_metrics(&bytes)).unwrap_or(Value::Null)
        }
        "afw_risk_outputs" => {
            let bytes: Vec<u8> = p["bytes"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_u64().map(|n| n as u8))
                        .collect()
                })
                .unwrap_or_default();
            match read_risk_outputs(&bytes, false) {
                Ok(r) => json!({ "ok": true, "result": r }),
                Err(e) => json!({ "ok": false, "error": e.to_string() }),
            }
        }
        "import_summary" => {
            let diags: Vec<ImportDiagnosticLike> =
                serde_json::from_value(p["diagnostics"].clone()).unwrap_or_default();
            let warnings = p["warnings"].as_array().cloned().unwrap_or_default();
            let norm = normalize_warnings(&warnings, &diags);
            let fix = suggest_fix_for_warning(p["sampleWarn"].as_str().unwrap_or(""), &diags);
            let skipped = build_skipped_and_changed(
                p["kind"].as_str().unwrap_or("XER"),
                p.get("project"),
                &p["meta"],
            );
            let err = build_import_error_summary(
                p["errName"].as_str().unwrap_or("plan.mpp"),
                p["errMsg"].as_str().unwrap_or("Native .mpp binary"),
                p["errSize"].as_u64().unwrap_or(0) as usize,
            );
            let log = build_import_log_text(&p["logSummary"]);
            json!({ "fix": fix, "warnings": norm, "skipped": skipped, "err": err, "log": log })
        }
        "pptx_write" => {
            let model: PptxReportModel =
                serde_json::from_value(p["model"].clone()).unwrap_or_default();
            let parts = pptx_parts(&model);
            let zip_bytes = to_pptx(&model);
            json!({ "parts": parts, "zipLen": zip_bytes.len() })
        }
        "progress_sheet_xlsx" => {
            let proj = &p["project"];
            let start_iso = p["startISO"].as_str().unwrap_or("2026-01-05");
            let exp = export_site_progress_sheet_xlsx(proj, p.get("cpm"), start_iso);
            let parsed_self = parse_site_progress_sheet_xlsx(&exp.bytes, proj, start_iso);
            let input_bytes: Vec<u8> = p["parseBytes"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_u64().map(|n| n as u8))
                        .collect()
                })
                .unwrap_or_else(|| exp.bytes.clone());
            let parsed_ext = parse_site_progress_sheet_xlsx(&input_bytes, proj, start_iso);
            let applied = apply_site_progress_diff(proj, &parsed_ext, start_iso);
            json!({
                "filename": exp.filename,
                "rowCount": exp.row_count,
                "parsedSelf": parsed_self,
                "parsedExt": parsed_ext,
                "applied": applied,
            })
        }
        "xlsx_templates" => {
            let norm = norm_header(p["header"].as_str().unwrap_or(""));
            let serial = cell_serial(&p["cell"], p["date1904"].as_bool().unwrap_or(false));
            let rows_in: BTreeMap<usize, BTreeMap<usize, Value>> =
                serde_json::from_value(p["rows"].clone()).unwrap_or_default();
            let fp = header_fingerprint(&rows_in, 60);
            json!({ "norm": norm, "serial": serial, "fp": fp })
        }
        "acumen_risk" => {
            let uxml = p["uncertaintyXml"].as_str().unwrap_or("");
            let exml = p["eventXml"].as_str().unwrap_or("");
            let u = parse_uncertainty_template(uxml).ok();
            let e = parse_event_template(exml).ok();
            let (ir, pr, sc, col) = if let Some(ev) = e.as_ref() {
                let ir = impact_range(ev, "Schedule", "Medium");
                let pr = prob_range(ev, "Likely");
                let sc = risk_score(ev, "Likely", &["Low", "Medium"]);
                let col = score_color(Some(&ev.thresholds), sc);
                (ir, pr, sc, col)
            } else {
                (None, None, None, None)
            };
            json!({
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
        }
        "sprj_knowledge" => serde_json::to_value(sprj_knowledge()).unwrap_or(Value::Null),
        "spider_carry" => {
            let sp: Map<String, Value> =
                serde_json::from_value(p["sp"].clone()).unwrap_or_default();
            let keep: BTreeMap<String, Vec<String>> =
                serde_json::from_value(p["keep"].clone()).unwrap_or_default();
            let carry = build_spider_carry(&sp, &keep, &[]);
            let reduced: Map<String, Value> =
                serde_json::from_value(p["reduced"].clone()).unwrap_or_default();
            let rebuilt = spider_from_source(&reduced, carry.as_ref());
            let attrs = carried_attributes(&rebuilt, carry.as_ref());
            let carry_roundtrip: Option<SpiderCarry> = carry;
            json!({ "carry": carry_roundtrip, "rebuilt": rebuilt, "attrs": attrs })
        }
        "xer_udf" => {
            let xer = p["xer"].as_str().unwrap_or("");
            let proj: UdfProjectInput =
                serde_json::from_value(p["project"].clone()).unwrap_or_default();
            json!({ "xer": add_user_fields(xer, &proj) })
        }
        "p6_memo" => {
            let html = p["html"].as_str().unwrap_or("");
            let xer = p["xer"].as_str().unwrap_or("");
            let id_map: HashMap<String, String> =
                serde_json::from_value(p["taskIdMap"].clone()).unwrap_or_default();
            let steps: HashMap<String, usize> =
                serde_json::from_value(p["stepCounts"].clone()).unwrap_or_default();
            json!({
                "safeMemo": safe_memo(html),
                "w4": apply_w4_import_text(xer, &id_map, &steps),
            })
        }
        "p6_alias" => {
            let proj: P6AliasProject =
                serde_json::from_value(p["project"].clone()).unwrap_or_default();
            let cal = Calendar::new(
                "STD",
                "Standard",
                [true, true, true, true, true, false, false],
                0,
                200,
            );
            let cals = HashMap::from([("STD".into(), cal)]);
            serde_json::to_value(apply_p6_aliases(&proj, &cals)).unwrap_or(Value::Null)
        }
        // Wave 3 parity ops
        "w3_acumen_import" => {
            let hist: Vec<(f64, f64)> = p["hist"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|x| Some((x[0].as_f64()?, x[1].as_f64()?)))
                        .collect()
                })
                .unwrap_or_default();
            let bytes: Vec<u8> = p["bytes"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_u64().map(|n| n as u8))
                        .collect()
                })
                .unwrap_or_default();
            let name = p["name"].as_str().unwrap_or("");
            let mode = p["mode"].as_str().unwrap_or("risk");
            let imported = import_acumen(name, &bytes, mode).ok();
            json!({
                "p50": quantile(&hist, 0.5),
                "p80": quantile(&hist, 0.8),
                "imported": imported,
            })
        }
        "w3_field_docx" => {
            let b1: Vec<u8> = p["bytes1"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_u64().map(|n| n as u8))
                        .collect()
                })
                .unwrap_or_default();
            let b2: Vec<u8> = p["bytes2"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_u64().map(|n| n as u8))
                        .collect()
                })
                .unwrap_or_default();
            let d1 = read_docx(&b1).ok();
            let d2 = read_docx(&b2).ok();
            let m1 = d1.as_ref().map(mom_from_docx);
            let m2 = d2.as_ref().map(mom_from_docx);
            let diff = match (&m1, &m2) {
                (Some(a), Some(b)) => Some(diff_items(a, b)),
                _ => None,
            };
            json!({ "doc1": d1, "mom1": m1, "diff": diff })
        }
        "w3_field_pdf" => {
            let pdf_bytes: Vec<u8> = p["pdfBytes"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_u64().map(|n| n as u8))
                        .collect()
                })
                .unwrap_or_default();
            let words: Vec<PdfWord> =
                serde_json::from_value(p["words"].clone()).unwrap_or_default();
            let pdf_vals: BTreeMap<String, Value> =
                serde_json::from_value(p["pdfVals"].clone()).unwrap_or_default();
            let twin_vals: BTreeMap<String, Value> =
                serde_json::from_value(p["twinVals"].clone()).unwrap_or_default();
            let rgba: Vec<u8> = p["rgba"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_u64().map(|n| n as u8))
                        .collect()
                })
                .unwrap_or_default();
            json!({
                "layer": probe_layer(&pdf_bytes).ok(),
                "sigs": read_signatures(&pdf_bytes).ok(),
                "mapped": anchor_map(&words, &p["profile"]),
                "cross": cross_check(&pdf_vals, &twin_vals),
                "grades": [
                    grade(Some("text"), false, false),
                    grade(Some("text"), false, true),
                    grade(Some("ocr"), false, false),
                ],
                "ocr": ocr_plan(&p["ocrInput"]),
                "ink": ink_of(&rgba, 3, 3, None, 128.0),
                "rect": rect_of([0.25, 0.5, 0.5, 0.25], 200, 100),
                "despeckled": despeckle(&rgba, 3, 3),
            })
        }
        "w3_field_xlsx" => {
            let bytes: Vec<u8> = p["bytes"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_u64().map(|n| n as u8))
                        .collect()
                })
                .unwrap_or_default();
            let pob = read_pob_sheets(&bytes, "HLV-1").ok();
            let mapped = open_workbook(&bytes)
                .and_then(|mut wb| map_template(&mut wb, &p["profile"]))
                .ok();
            let days = p["days"].as_array().cloned().unwrap_or_default();
            let roster_bytes = write_roster_xlsx(
                p["rosterRows"].as_array().map(Vec::as_slice).unwrap_or(&[]),
                "2026-01-10",
            );
            json!({
                "pob": pob,
                "mapped": mapped,
                "totals": running_totals(&days),
                "profiles": [
                    profile_for("C-1024-X-DPR-01.xlsx"),
                    profile_for("P1-PL-DPR-05.xlsx"),
                    profile_for("P1-DSV-DPR-01.xlsx"),
                    profile_for("P1-DSV-DPR-02.xlsx"),
                ],
                "units": [
                    norm_units("NE/ 14-18KNOT"),
                    norm_units("MODERATE /1.2m"),
                    norm_units("64 M"),
                ],
                "rosterZipOk": roster_bytes.starts_with(b"PK"),
            })
        }
        "w3_scurve_xlsx" => {
            let sc = build_scurve_series(&p["project"], &p["cpm"], &p["opts"]);
            let exp_sc = export_scurve_xlsx(&p["project"], &p["cpm"], &p["opts"]);
            let exp_eh = export_earned_hours_xlsx(&p["project"], &p["cpm"], &p["opts"]);
            json!({
                "series": sc,
                "scurveName": exp_sc.name,
                "scurveZipOk": exp_sc.bytes.starts_with(b"PK"),
                "ehName": exp_eh.name,
                "ehZipOk": exp_eh.bytes.starts_with(b"PK"),
            })
        }
        "w3_xlsx_ntp" => {
            let sheet_xml = p["sheetXml"].as_str().unwrap_or("");
            let sst: Vec<String> = serde_json::from_value(p["sst"].clone()).unwrap_or_default();
            let parsed_cells = ntp_sheet_cells(sheet_xml, &sst);
            let input: EvalNtpInput =
                serde_json::from_value(p["input"].clone()).unwrap_or_default();
            let eval = eval_ntp(&input);
            let trace = trace_ntp(&input, p["traceRef"].as_str().unwrap_or(""));
            let deps = ntp_dependents(&input, p["depRef"].as_str(), None);
            let cached_xml = write_cached_values(sheet_xml, &eval.cells);
            json!({
                "parsedCells": parsed_cells,
                "eval": eval,
                "trace": trace,
                "deps": deps,
                "cachedXml": cached_xml,
            })
        }
        "w3_xlsx_cd_book" => {
            let cells: Vec<CdSheetCell> =
                serde_json::from_value(p["cells"].clone()).unwrap_or_default();
            serde_json::to_value(read_cd_book(&cells, None)).unwrap_or(Value::Null)
        }
        "w3_xlsx_dsv_book" => {
            let bytes: Vec<u8> = p["bytes"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_u64().map(|n| n as u8))
                        .collect()
                })
                .unwrap_or_default();
            json!({
                "shifted": shift_formula(p["formula"].as_str().unwrap_or(""), 2, 1),
                "book": read_dsv_book(&bytes).ok(),
            })
        }
        "w3_xlsx_patch" => {
            let built = book_to_xlsx(&p["book"]);
            let ops = p["ops"].as_array().cloned().unwrap_or_default();
            let patched = patch_xlsx(&built, &ops, None).ok();
            let reread = patched.as_ref().and_then(|r| read_dsv_book(&r.bytes).ok());
            let log_op = log_rows_op(
                &p["book"],
                &p["readMeta"],
                p["fixed"].as_array().map(Vec::as_slice).unwrap_or(&[]),
                p["end"].as_f64().unwrap_or(0.0),
            )
            .ok();
            json!({
                "serial": serial_of(29_500_060.0),
                "report": patched.as_ref().map(|r| &r.report),
                "reread": reread,
                "logOp": log_op,
            })
        }
        "w3_whatif_template" => {
            let bytes: Vec<u8> = p["bytes"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_u64().map(|n| n as u8))
                        .collect()
                })
                .unwrap_or_default();
            let plans: Vec<WhatIfRowPlan> =
                serde_json::from_value(p["plans"].clone()).unwrap_or_default();
            match rewrite_whatif_template(
                &bytes,
                p["sheet"].as_str().unwrap_or(""),
                p["bodyStartRow"].as_u64().unwrap_or(2) as usize,
                p["startCol"].as_u64().unwrap_or(2) as usize,
                p["endCol"].as_u64().unwrap_or(6) as usize,
                &plans,
                None,
            ) {
                Ok(r) => {
                    json!({ "ok": true, "rows": r.rows, "recalc": r.recalc, "zipOk": r.bytes.starts_with(b"PK") })
                }
                Err(e) => json!({ "ok": false, "error": e.to_string() }),
            }
        }
        "w3_spider_org" => {
            json!({
                "org": spider_org(&p["sp"], p["name"].as_str()),
                "prog": spider_programme(&p["sp"], p["name"].as_str()),
            })
        }
        "w3_spider_model" => {
            let res = spider_model_ext(&p["sp"], &p["project"]);
            json!({
                "ext": res.ext,
                "report": res.report,
                "mapSize": spider_import_map().len(),
            })
        }
        "w3_spider_edit" => {
            serde_json::to_value(sync_spider_source_with_base(&p["project"], &p["base"]))
                .unwrap_or(Value::Null)
        }
        "w3_xer_plan" => {
            let plan = day_plan(
                &p["project"],
                Some(&p["cpm"]),
                Some(&p["cpm"]),
                p["start"].as_str(),
                false,
            );
            let xer = p["xer"].as_str().unwrap_or("");
            let stamped = apply_plan(
                xer,
                p["project"]["name"].as_str(),
                &plan,
                p["code"].as_str(),
                None,
            )
            .ok();
            let diffs = stamped
                .as_deref()
                .and_then(|s| plan_diffs(s, &p["project"], &plan).ok());
            json!({
                "short": short_name(p["longCode"].as_str(), None),
                "plan": plan,
                "diffs": diffs,
            })
        }
        "w4_xlsx_gantt" => {
            let csv_str = p["csv"].as_str().unwrap_or("");
            let wb_bytes = csv_to_workbook(csv_str.as_bytes());
            let sheets = list_workbook_sheets(&wb_bytes).unwrap_or_default();
            let g = grids(&wb_bytes).unwrap_or_default();
            json!({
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
                "sheetNames": sheets.iter().map(|s| s.name.clone()).collect::<Vec<_>>(),
                "csvGrid": g.first().map(|s| s.grid.clone()).unwrap_or_default(),
            })
        }
        "w4_import_templates" => {
            let eot_bytes = eot_to_workbook(&p["eot"]);
            let eot_back = eot_from_workbook(&eot_bytes);
            let bench_arr = p["bench"].as_array().cloned().unwrap_or_default();
            let bench_bytes = benchmark_to_workbook(&bench_arr);
            let bench_back = benchmark_from_workbook(&bench_bytes);
            json!({
                "eot": eot_back,
                "bench": {
                    "ok": bench_back.ok,
                    "count": bench_back.count,
                    "errors": bench_back.errors,
                    "warnings": bench_back.warnings,
                    "firstLabel": bench_back.entries.first().and_then(|e| e["label"].as_str()),
                }
            })
        }
        "w4_spider_json" => {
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
        }
        "w4_xer_export" => {
            let empty_proj = || ExportProject {
                activities: Vec::new(),
                calendars: HashMap::new(),
                default_cal: None,
                data_date: None,
            };
            let prev: ExportProject =
                serde_json::from_value(p["prev"].clone()).unwrap_or_else(|_| empty_proj());
            let cur: ExportProject =
                serde_json::from_value(p["cur"].clone()).unwrap_or_else(|_| empty_proj());
            let prov = provenance(&prev, &cur);
            let note = change_note(&prov, "Rev 1", "Rev 2");
            let prev_ids: Vec<String> = prev.activities.iter().map(|a| a.id.clone()).collect();
            let xer_out =
                stable_ids(p["xer"].as_str().unwrap_or(""), &prev_ids, &note).unwrap_or_default();
            let p6 = xer_to_p6xml(&xer_out).ok();
            json!({
                "prov": prov,
                "note": note,
                "crossDates": p6.as_ref().map(|r| r.cross_dates.clone()).unwrap_or_default(),
                "hasMemo": xer_out.contains("Revision note"),
            })
        }
        "w4_parity_audit" => {
            let fix = build_rich_interchange_fixture();
            let sum = fixture_summary(&fix);
            let csv = build_csv_from_project(&fix);
            json!({
                "summary": sum,
                "csvLen": csv.len(),
                "csvHead": csv.lines().next().unwrap_or(""),
            })
        }
        "w4_scenario_delivery" => {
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
            let saved = json!({ "input": { "version": "Solvarium.review/1", "title": "Demo" }, "checksum": csum });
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
        }
        _ => json!({ "error": format!("unknown op: {op}") }),
    }
}

fn main() {
    let mut input = String::new();
    io::stdin().read_to_string(&mut input).unwrap_or(0);
    let parsed: Value = serde_json::from_str(&input).unwrap_or(Value::Null);
    if let Some(batch) = parsed.as_array() {
        let out: Vec<Value> = batch.iter().map(handle).collect();
        println!("{}", serde_json::to_string(&out).unwrap_or_default());
    } else {
        println!(
            "{}",
            serde_json::to_string(&handle(&parsed)).unwrap_or_default()
        );
    }
}
