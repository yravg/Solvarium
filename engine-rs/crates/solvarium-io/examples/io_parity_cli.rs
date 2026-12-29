//! Tiny CLI harness for cross-language parity tests (`app/scripts/test-parity-rust-io-complete.mjs`).
//! Reads JSON commands from stdin (`{ "op": "...", "payload": ... }`) and prints JSON results on stdout.

use std::collections::{BTreeMap, HashMap};
use std::io::{self, Read};

use serde_json::{Map, Value, json};
use solvarium_core::Calendar;
use solvarium_core::safe_zip::{SafeUnzipOpts, safe_unzip, zip_names, zip_write};
use solvarium_io::{
    ImportDiagnosticLike, PdfGanttRow, PptxReportModel, RemapNamesInput, SpiderLayoutRow,
    WriteScnfInput, apply_activity_details, apply_site_progress_diff, bar_settings_from_plf,
    build_import_error_summary, build_import_log_text, build_skipped_and_changed, cell_serial,
    date_check, decode_scnf, dur_text, exif_date, export_site_progress_sheet_xlsx, gantt_csv,
    gantt_rows, header_fingerprint, impact_range, import_spider_modes, layout_from_plf,
    layout_patch_from_plf, norm_header, normalize_warnings, parse_defined_names,
    parse_event_template, parse_plf, parse_plf_bytes, parse_rpt_text,
    parse_site_progress_sheet_xlsx, parse_uncertainty_template, patch_workbook_xml,
    plf_from_layout, pptx_parts, prob_range, read_afw_metrics, read_metric_xml, read_risk_outputs,
    read_scnf, remap_names, risk_score, score_color, shape_of, sniff_acumen,
    suggest_fix_for_warning, timescale_settings_from_plf, to_pptx, write_plf, write_plf_bytes,
    write_scnf,
};
use solvarium_sprj::{
    SpiderCarry, build_spider_carry, carried_attributes, spider_from_source, sprj_knowledge,
};
use solvarium_xer::{
    AssignmentRow, ExportCheckProject, P6ActivityTaskFields, P6AliasProject, P6TaskRow,
    UdfProjectInput, add_user_fields, apply_p6_aliases, apply_w4_import_text, check_export,
    derive_demand, dur_code, dur_xml, fields_from_row, parse_xer, pct_code, pct_xml,
    project_selection, read_sched_options, read_xer_archive, safe_memo, task_patch,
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
            let rows: Vec<SpiderLayoutRow> = serde_json::from_value(p["rows"].clone()).unwrap_or_default();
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
                .map(|a| a.iter().filter_map(|v| v.as_u64().map(|n| n as u8)).collect())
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
                .map(|a| a.iter().filter_map(|v| v.as_u64().map(|n| n as u8)).collect())
                .unwrap_or_default();
            serde_json::to_value(read_afw_metrics(&bytes)).unwrap_or(Value::Null)
        }
        "afw_risk_outputs" => {
            let bytes: Vec<u8> = p["bytes"]
                .as_array()
                .map(|a| a.iter().filter_map(|v| v.as_u64().map(|n| n as u8)).collect())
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
                .map(|a| a.iter().filter_map(|v| v.as_u64().map(|n| n as u8)).collect())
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
            let cal = Calendar::new("STD", "Standard", [true, true, true, true, true, false, false], 0, 200);
            let cals = HashMap::from([("STD".into(), cal)]);
            serde_json::to_value(apply_p6_aliases(&proj, &cals)).unwrap_or(Value::Null)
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
        println!("{}", serde_json::to_string(&handle(&parsed)).unwrap_or_default());
    }
}
