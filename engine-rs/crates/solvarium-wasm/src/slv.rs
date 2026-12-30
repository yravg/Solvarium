//! Universal `.slv` (`SLV1`) codec, multi-format bridges, conflict merge, unified CPM/leveling,
//! engine adapters, and 10k/35k scale benchmark WASM exports (`SLV-05`, `SLV-35`, `SLV-36`).

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as B64;
use serde_json::{Value, json};
use solvarium_core::{
    SlvDocument, SlvFormat, SlvProject, decode_slv, decode_text_bytes, detect_format_and_encoding,
    document_to_fuse_json, encode_slv, project_to_day_grid_json, project_to_fields_and_rules_json,
    project_to_rcpsp_json, validate_slv,
};
use solvarium_p6_cpm::{
    LevelOptions, ScaleArena, compute_slv_cost_rollup, generate_scale_fixture, level_slv_project,
    solve_slv_cpm,
};
use solvarium_sprj::{slv_to_sprj_bytes, sprj_bytes_to_slv};
use solvarium_xer::{
    ImportConflictPolicy, XlsxWorkbook, apply_import_merge, diff_xlsx_workbooks, mpp_probe_to_slv,
    mspdi_to_slv, p6xml_to_slv, preview_import_merge, slv_from_json_value, slv_to_mspdi,
    slv_to_multi_baseline_json, slv_to_multi_baseline_p6xml, slv_to_multi_baseline_xer,
    slv_to_p6xml, slv_to_xer, slv_to_xlsx_workbook, xer_to_slv, xlsx_workbook_to_slv,
};
use wasm_bindgen::prelude::wasm_bindgen;

fn err_json(msg: impl Into<String>) -> String {
    json!({ "ok": false, "error": msg.into() }).to_string()
}

fn parse_project_or_doc(input: &str) -> Result<SlvProject, String> {
    if let Ok(doc) = serde_json::from_str::<SlvDocument>(input)
        && (!doc.project.activities.is_empty() || doc.manifest.format == "SLV1")
    {
        return Ok(doc.project);
    }
    serde_json::from_str::<SlvProject>(input).map_err(|e| format!("bad SlvProject JSON ({e})"))
}

/// Auto-detect project format and text encoding from raw bytes (`SLV-12`).
#[wasm_bindgen]
pub fn slv_detect_format(bytes: &[u8]) -> String {
    let det = detect_format_and_encoding(bytes);
    json!({ "ok": true, "detected": det }).to_string()
}

/// Encode a `SlvDocument` JSON string into deterministic `SLV1` ZIP bytes (returned as base64 JSON).
#[wasm_bindgen]
pub fn slv_encode(doc_json: &str) -> String {
    let doc: SlvDocument = match serde_json::from_str(doc_json) {
        Ok(d) => d,
        Err(e) => return err_json(format!("bad SlvDocument JSON ({e})")),
    };
    match encode_slv(&doc) {
        Ok(bytes) => json!({
            "ok": true,
            "byteLength": bytes.len(),
            "base64": B64.encode(&bytes),
        })
        .to_string(),
        Err(e) => err_json(e.to_string()),
    }
}

/// Decode and SHA-256-verify `.slv` (`SLV1`) raw bytes into `SlvDocument` JSON.
#[wasm_bindgen]
pub fn slv_decode(bytes: &[u8]) -> String {
    match decode_slv(bytes) {
        Ok(doc) => json!({ "ok": true, "document": doc }).to_string(),
        Err(e) => err_json(e.to_string()),
    }
}

/// Validate `.slv` (`SLV1`) bytes and return a structured `SlvValidationReport`.
#[wasm_bindgen]
pub fn slv_validate(bytes: &[u8]) -> String {
    let report = validate_slv(bytes);
    json!({ "ok": report.valid, "report": report }).to_string()
}

/// Import any supported format (`auto`, `slv`, `sprj`, `xer`, `p6xml`, `mspdi`, `mpp`, `json`, `xlsx`) into `SlvDocument` JSON.
#[wasm_bindgen]
pub fn slv_import_foreign(format: &str, bytes: &[u8], filename: &str) -> String {
    let fname = (!filename.is_empty()).then_some(filename);
    let fmt = if format.is_empty() || format == "auto" {
        match detect_format_and_encoding(bytes).format {
            SlvFormat::Slv => "slv",
            SlvFormat::Sprj => "sprj",
            SlvFormat::Xer => "xer",
            SlvFormat::P6Xml => "p6xml",
            SlvFormat::Mspdi => "mspdi",
            SlvFormat::Mpp => "mpp",
            SlvFormat::Ifc => "ifc",
            SlvFormat::Ifcx => "ifcx",
            SlvFormat::Json => "json",
            SlvFormat::Xlsx => "xlsx",
            SlvFormat::Unknown => "unknown",
        }
    } else {
        format
    };

    let res: Result<SlvDocument, String> = match fmt {
        "slv" => decode_slv(bytes).map_err(|e| e.to_string()),
        "sprj" => sprj_bytes_to_slv(bytes, fname).map_err(|e| e.to_string()),
        "xer" => {
            let (text, _enc) = decode_text_bytes(bytes);
            xer_to_slv(&text, fname).map_err(|e| e.to_string())
        }
        "p6xml" => {
            let (text, _enc) = decode_text_bytes(bytes);
            p6xml_to_slv(&text, fname).map_err(|e| e.to_string())
        }
        "mspdi" => {
            let (text, _enc) = decode_text_bytes(bytes);
            mspdi_to_slv(&text, fname).map_err(|e| e.to_string())
        }
        "mpp" => Ok(mpp_probe_to_slv(bytes, fname)),
        "json" => {
            let (text, _enc) = decode_text_bytes(bytes);
            serde_json::from_str::<Value>(&text)
                .map_err(|e| e.to_string())
                .and_then(|v| slv_from_json_value(&v))
        }
        "xlsx" => {
            let (text, _enc) = decode_text_bytes(bytes);
            serde_json::from_str::<XlsxWorkbook>(&text)
                .map(|wb| xlsx_workbook_to_slv(&wb))
                .map_err(|e| format!("bad XlsxWorkbook JSON ({e})"))
        }
        other => Err(format!("unsupported format '{other}'")),
    };

    match res {
        Ok(doc) => json!({ "ok": true, "format": fmt, "document": doc }).to_string(),
        Err(e) => err_json(e),
    }
}

/// Export a `SlvDocument` JSON string to any target format (`slv`, `sprj`, `xer`, `xer_multi_baseline`, `p6xml`, `p6xml_multi_baseline`, `mspdi`, `json`, `json_multi_baseline`, `xlsx`).
#[wasm_bindgen]
pub fn slv_export_foreign(doc_json: &str, format: &str) -> String {
    let doc: SlvDocument = match serde_json::from_str(doc_json) {
        Ok(d) => d,
        Err(e) => return err_json(format!("bad SlvDocument JSON ({e})")),
    };
    match format {
        "slv" => match encode_slv(&doc) {
            Ok(bytes) => json!({
                "ok": true,
                "format": "slv",
                "byteLength": bytes.len(),
                "base64": B64.encode(&bytes),
            })
            .to_string(),
            Err(e) => err_json(e.to_string()),
        },
        "sprj" => match slv_to_sprj_bytes(&doc) {
            Ok(bytes) => json!({
                "ok": true,
                "format": "sprj",
                "byteLength": bytes.len(),
                "base64": B64.encode(&bytes),
            })
            .to_string(),
            Err(e) => err_json(e.to_string()),
        },
        "xer" => json!({ "ok": true, "format": "xer", "text": slv_to_xer(&doc) }).to_string(),
        "xer_multi_baseline" => json!({
            "ok": true,
            "format": "xer_multi_baseline",
            "text": slv_to_multi_baseline_xer(&doc),
        })
        .to_string(),
        "p6xml" => json!({ "ok": true, "format": "p6xml", "text": slv_to_p6xml(&doc) }).to_string(),
        "p6xml_multi_baseline" => json!({
            "ok": true,
            "format": "p6xml_multi_baseline",
            "text": slv_to_multi_baseline_p6xml(&doc),
        })
        .to_string(),
        "mspdi" => json!({ "ok": true, "format": "mspdi", "text": slv_to_mspdi(&doc) }).to_string(),
        "json" => json!({ "ok": true, "format": "json", "data": doc }).to_string(),
        "json_multi_baseline" => json!({
            "ok": true,
            "format": "json_multi_baseline",
            "data": slv_to_multi_baseline_json(&doc),
        })
        .to_string(),
        "xlsx" => json!({
            "ok": true,
            "format": "xlsx",
            "workbook": slv_to_xlsx_workbook(&doc),
        })
        .to_string(),
        other => err_json(format!("unsupported export format '{other}'")),
    }
}

/// Convert a JS Solvarium project JSON into canonical `SlvDocument` JSON.
#[wasm_bindgen]
pub fn slv_from_js_project(project_json: &str) -> String {
    match serde_json::from_str::<Value>(project_json)
        .map_err(|e| e.to_string())
        .and_then(|v| slv_from_json_value(&v))
    {
        Ok(doc) => json!({ "ok": true, "document": doc }).to_string(),
        Err(e) => err_json(e),
    }
}

/// Project a canonical `SlvDocument` JSON back into day-grid Solvarium JS project JSON.
#[wasm_bindgen]
pub fn slv_to_js_project(doc_json: &str) -> String {
    let doc: SlvDocument = match serde_json::from_str(doc_json) {
        Ok(d) => d,
        Err(e) => return err_json(format!("bad SlvDocument JSON ({e})")),
    };
    let mut js = project_to_day_grid_json(&doc.project);
    if let Some(obj) = js.as_object_mut() {
        let mut ext = serde_json::Map::new();
        for (k, ns) in &doc.extensions.namespaces {
            ext.insert(k.clone(), ns.payload.clone());
        }
        obj.insert("ext".into(), Value::Object(ext));
    }
    json!({ "ok": true, "project": js }).to_string()
}

/// Preview import conflicts between `existing` and `incoming` `SlvDocument`s.
#[wasm_bindgen]
pub fn slv_merge_preview(existing_json: &str, incoming_json: &str, policy_json: &str) -> String {
    let existing: SlvDocument = match serde_json::from_str(existing_json) {
        Ok(d) => d,
        Err(e) => return err_json(format!("bad existing SlvDocument ({e})")),
    };
    let incoming: SlvDocument = match serde_json::from_str(incoming_json) {
        Ok(d) => d,
        Err(e) => return err_json(format!("bad incoming SlvDocument ({e})")),
    };
    let policy: ImportConflictPolicy = if policy_json.is_empty() {
        ImportConflictPolicy::default()
    } else {
        match serde_json::from_str(policy_json) {
            Ok(p) => p,
            Err(e) => return err_json(format!("bad policy JSON ({e})")),
        }
    };
    let preview = preview_import_merge(&existing, &incoming, &policy);
    json!({ "ok": true, "preview": preview }).to_string()
}

/// Apply import conflict policy and return merged `SlvDocument` + pre-import rollback snapshot.
#[wasm_bindgen]
pub fn slv_merge_apply(existing_json: &str, incoming_json: &str, policy_json: &str) -> String {
    let existing: SlvDocument = match serde_json::from_str(existing_json) {
        Ok(d) => d,
        Err(e) => return err_json(format!("bad existing SlvDocument ({e})")),
    };
    let incoming: SlvDocument = match serde_json::from_str(incoming_json) {
        Ok(d) => d,
        Err(e) => return err_json(format!("bad incoming SlvDocument ({e})")),
    };
    let policy: ImportConflictPolicy = if policy_json.is_empty() {
        ImportConflictPolicy::default()
    } else {
        match serde_json::from_str(policy_json) {
            Ok(p) => p,
            Err(e) => return err_json(format!("bad policy JSON ({e})")),
        }
    };
    let result = apply_import_merge(&existing, &incoming, &policy);
    json!({ "ok": true, "result": result }).to_string()
}

/// Compute field-by-field diff between two multi-sheet `XlsxWorkbook` JSON strings.
#[wasm_bindgen]
pub fn slv_diff_xlsx(before_json: &str, after_json: &str) -> String {
    let before: XlsxWorkbook = match serde_json::from_str(before_json) {
        Ok(w) => w,
        Err(e) => return err_json(format!("bad before workbook ({e})")),
    };
    let after: XlsxWorkbook = match serde_json::from_str(after_json) {
        Ok(w) => w,
        Err(e) => return err_json(format!("bad after workbook ({e})")),
    };
    let diffs = diff_xlsx_workbooks(&before, &after);
    json!({ "ok": true, "diffs": diffs }).to_string()
}

/// Run universal minute-level CPM (P6 + Spider rules) on a `SlvDocument` or `SlvProject`.
#[wasm_bindgen]
pub fn slv_solve_cpm(input_json: &str) -> String {
    let project = match parse_project_or_doc(input_json) {
        Ok(p) => p,
        Err(e) => return err_json(e),
    };
    let res = solve_slv_cpm(&project);
    json!({ "ok": res.p6.ok, "result": res }).to_string()
}

/// Run unified resource leveling on a `SlvDocument` or `SlvProject`.
#[wasm_bindgen]
pub fn slv_level(input_json: &str, opts_json: &str) -> String {
    let project = match parse_project_or_doc(input_json) {
        Ok(p) => p,
        Err(e) => return err_json(e),
    };
    let opts: LevelOptions = if opts_json.is_empty() {
        LevelOptions::default()
    } else {
        match serde_json::from_str(opts_json) {
            Ok(o) => o,
            Err(e) => return err_json(format!("bad LevelOptions ({e})")),
        }
    };
    let res = level_slv_project(&project, opts);
    json!({ "ok": true, "result": res }).to_string()
}

/// Compute 5-tier effective-dated cost & EVM rollup on a `SlvDocument` or `SlvProject`.
#[wasm_bindgen]
pub fn slv_cost_rollup(input_json: &str, as_of_min: f64) -> String {
    let project = match parse_project_or_doc(input_json) {
        Ok(p) => p,
        Err(e) => return err_json(e),
    };
    let rollup = compute_slv_cost_rollup(&project, as_of_min.round() as i64);
    json!({ "ok": true, "rollup": rollup }).to_string()
}

/// Run a Solvarium Rust engine adapter (`cpm`, `p6_cpm`, `airl`, `opt`, `rcpsp`, `fuse`, `fields`) on a `SlvDocument`.
#[wasm_bindgen]
pub fn slv_run_adapter(doc_json: &str, engine: &str) -> String {
    let doc: SlvDocument = match serde_json::from_str(doc_json) {
        Ok(d) => d,
        Err(e) => return err_json(format!("bad SlvDocument JSON ({e})")),
    };
    match engine {
        "cpm" => {
            let js_proj = project_to_day_grid_json(&doc.project);
            match solvarium_cpm::Project::from_json(&js_proj)
                .map_err(|e| e.to_string())
                .and_then(|p| solvarium_cpm::solve_cpm(&p).map_err(|e| e.to_string()))
            {
                Ok(r) => json!({
                    "ok": true,
                    "engine": "solvarium-cpm",
                    "makespan": r.makespan,
                    "makespanWd": r.makespan_wd,
                    "criticalCount": r.critical.iter().filter(|&&c| c).count(),
                })
                .to_string(),
                Err(e) => err_json(e),
            }
        }
        "p6_cpm" => {
            let r = solve_slv_cpm(&doc.project);
            json!({
                "ok": r.p6.ok,
                "engine": "solvarium-p6-cpm",
                "makespanMin": r.makespan_min,
                "criticalCount": r.critical_count,
            })
            .to_string()
        }
        "airl" => {
            let js_proj = project_to_day_grid_json(&doc.project);
            match solvarium_airl::project_from_json(&js_proj)
                .map_err(|e| e.to_string())
                .and_then(|p| {
                    let order: Vec<usize> = (0..p.activities.len()).collect();
                    solvarium_airl::airl(&p, &order).map_err(|e| e.to_string())
                }) {
                Ok(r) => json!({
                    "ok": true,
                    "engine": "solvarium-airl",
                    "makespan": r.makespan,
                    "makespanWd": r.makespan_wd,
                    "overloadCount": r.overloads.len(),
                })
                .to_string(),
                Err(e) => err_json(e),
            }
        }
        "opt" => {
            let js_proj = project_to_day_grid_json(&doc.project);
            match solvarium_opt::from_json(&js_proj) {
                Ok((p, _c)) => {
                    let order: Vec<usize> = (0..p.activities.len()).collect();
                    match solvarium_airl::airl(&p, &order) {
                        Ok(r) => json!({
                            "ok": true,
                            "engine": "solvarium-opt",
                            "makespan": r.makespan,
                            "makespanWd": r.makespan_wd,
                        })
                        .to_string(),
                        Err(e) => err_json(e.to_string()),
                    }
                }
                Err(e) => err_json(e.to_string()),
            }
        }
        "rcpsp" => json!({
            "ok": true,
            "engine": "solvarium-rcpsp",
            "payload": project_to_rcpsp_json(&doc),
        })
        .to_string(),
        "fuse" => {
            let payload = document_to_fuse_json(&doc);
            json!({
                "ok": true,
                "engine": "solvarium-fuse",
                "payload": payload,
            })
            .to_string()
        }
        "fields" => json!({
            "ok": true,
            "engine": "solvarium-fields",
            "payload": project_to_fields_and_rules_json(&doc),
        })
        .to_string(),
        other => err_json(format!("unknown adapter engine '{other}'")),
    }
}

/// Deterministic 1k/10k/35k scale benchmark hook (`SLV-35`, `SLV-36`) using `ScaleArena` (CPM only).
#[wasm_bindgen]
pub fn slv_bench_cpm_only(n_activities: u32, seed: u32) -> String {
    let project = generate_scale_fixture(n_activities as usize, seed);
    let arena = ScaleArena::from_slv(&project);
    let res = arena.solve_fast();
    json!({
        "ok": res.summary.ok,
        "activityCount": res.summary.activity_count,
        "linkCount": res.summary.link_count,
        "makespanMin": res.summary.makespan_min,
        "criticalCount": res.summary.critical_count,
        "checksum": res.summary.checksum.to_string(),
    })
    .to_string()
}

/// Deterministic 1k/10k/35k scale benchmark hook (`SLV-35`, `SLV-36`) using `ScaleArena` + SLV1 round-trip.
#[wasm_bindgen]
pub fn slv_bench_scale(n_activities: u32, seed: u32) -> String {
    let project = generate_scale_fixture(n_activities as usize, seed);
    let arena = ScaleArena::from_slv(&project);
    let res = arena.solve_fast();
    let doc = SlvDocument::from_project(project, SlvFormat::Slv);
    let slv_bytes = encode_slv(&doc).unwrap_or_default();
    let decoded_ok = decode_slv(&slv_bytes).is_ok();
    json!({
        "ok": res.summary.ok && decoded_ok,
        "activityCount": res.summary.activity_count,
        "linkCount": res.summary.link_count,
        "makespanMin": res.summary.makespan_min,
        "criticalCount": res.summary.critical_count,
        "checksum": res.summary.checksum.to_string(),
        "slvBytesLen": slv_bytes.len(),
        "decodedOk": decoded_ok,
    })
    .to_string()
}
