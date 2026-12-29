//! Tiny CLI harness for cross-language parity tests (`app/scripts/test-parity-rust-io-complete.mjs`).
//! Reads JSON commands from stdin (`{ "op": "...", "payload": ... }`) and prints JSON results on stdout.

use std::io::{self, Read};

use serde_json::{Value, json};
use solvarium_io::{
    PdfGanttRow, RemapNamesInput, SpiderLayoutRow, WriteScnfInput, date_check, decode_scnf,
    exif_date, gantt_csv, gantt_rows, import_spider_modes, parse_defined_names, parse_plf,
    parse_plf_bytes, parse_rpt_text, patch_workbook_xml, read_metric_xml, read_scnf, remap_names,
    write_plf, write_plf_bytes, write_scnf,
};
use solvarium_xer::{
    AssignmentRow, ExportCheckProject, P6ActivityTaskFields, P6TaskRow, check_export,
    derive_demand, dur_code, dur_xml, fields_from_row, parse_xer, pct_code, pct_xml,
    project_selection, read_sched_options, task_patch, xer_version_info,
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
