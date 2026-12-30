//! WASM bindings for `solvarium-io` and `solvarium-schedgen`.

use serde::Deserialize;
use serde_json::json;
use solvarium_io::{
    ActivityListOpts, IfcModelWriteInput, IfcScheduleInput, MspPx, MspWriteOpts,
    TabularAnalyzeOpts, UniversalSheets, YrmReadOpts, YrmWriteInput, analyze_tabular_grid,
    detect_format, normalize_universal_sheets, parse_ifc_model, parse_ifc43_schedule,
    parse_ifcx_model, parse_mspxml_tables, precheck, project_to_yrm, read_csv_activity_list,
    validate_ifc_step, validate_ifcx, write_ifc_model, write_ifc43_schedule, write_ifcx_model,
    write_mspxml, xml_problem, yrm_to_project,
};
use solvarium_schedgen::{GenProject, GenSpecInput, evaluate_project, generate_project};
use wasm_bindgen::prelude::wasm_bindgen;

fn err_json(msg: impl Into<String>) -> String {
    json!({ "ok": false, "error": msg.into() }).to_string()
}

/// Parse an MS Project XML (MSPDI) string into XER-shaped tables `{ px, unmapped }`.
#[wasm_bindgen]
pub fn io_mspxml_parse(xml: &str) -> String {
    match parse_mspxml_tables(xml) {
        Ok(res) => serde_json::to_string(&res)
            .unwrap_or_else(|e| err_json(format!("serialize error ({e})"))),
        Err(e) => err_json(e),
    }
}

#[derive(Deserialize)]
struct MspWritePayload {
    px: MspPx,
    #[serde(default)]
    opts: MspWriteOpts,
}

/// Write XER-shaped `{ px, opts? }` JSON directly to raw MS Project XML string.
#[wasm_bindgen]
pub fn io_mspxml_write_raw(input: &str) -> String {
    let payload: MspWritePayload = match serde_json::from_str(input) {
        Ok(p) => p,
        Err(e) => return err_json(format!("bad MSP XML write JSON ({e})")),
    };
    match write_mspxml(&payload.px, &payload.opts) {
        Ok(res) => res.xml,
        Err(e) => err_json(e),
    }
}

/// Write XER-shaped `{ px, opts? }` JSON to `{ ok: true, xml, warnings }` JSON.
#[wasm_bindgen]
pub fn io_mspxml_write(input: &str) -> String {
    let payload: MspWritePayload = match serde_json::from_str(input) {
        Ok(p) => p,
        Err(e) => return err_json(format!("bad MSP XML write JSON ({e})")),
    };
    match write_mspxml(&payload.px, &payload.opts) {
        Ok(res) => serde_json::to_string(&res)
            .unwrap_or_else(|e| err_json(format!("serialize error ({e})"))),
        Err(e) => err_json(e),
    }
}

/// Parse a Milestonium `.yrm` JSON string into `{ project, meta }`.
#[wasm_bindgen]
pub fn io_yrm_parse(yrm_text: &str, opts_json: &str) -> String {
    let opts: YrmReadOpts = if opts_json.trim().is_empty() {
        YrmReadOpts::default()
    } else {
        match serde_json::from_str(opts_json) {
            Ok(o) => o,
            Err(e) => return err_json(format!("bad YRM opts JSON ({e})")),
        }
    };
    match yrm_to_project(yrm_text, &opts) {
        Ok(res) => serde_json::to_string(&res)
            .unwrap_or_else(|e| err_json(format!("serialize error ({e})"))),
        Err(e) => err_json(e),
    }
}

/// Serialize a `YrmWriteInput` JSON directly into a `.yrm` JSON string.
#[wasm_bindgen]
pub fn io_yrm_write(input_json: &str) -> String {
    let input: YrmWriteInput = match serde_json::from_str(input_json) {
        Ok(i) => i,
        Err(e) => return err_json(format!("bad YRM write input JSON ({e})")),
    };
    match project_to_yrm(&input) {
        Ok(yrm) => yrm,
        Err(e) => err_json(e),
    }
}

/// Stateful `.yrm` session handle (mirrors `AnalysisSession` / `FloatCals`) so repeated
/// exports/round-trips do not re-marshal the project JSON across the JS↔WASM boundary.
#[wasm_bindgen]
pub struct YrmSession {
    input: YrmWriteInput,
}

#[wasm_bindgen]
impl YrmSession {
    /// Construct a session from a `YrmWriteInput` JSON once.
    #[wasm_bindgen(constructor)]
    pub fn new(input_json: &str) -> Result<YrmSession, String> {
        let input: YrmWriteInput = serde_json::from_str(input_json)
            .map_err(|e| format!("bad YRM write input JSON ({e})"))?;
        Ok(Self { input })
    }

    /// Serialize the held project into a `.yrm` JSON string.
    pub fn write(&self) -> String {
        match project_to_yrm(&self.input) {
            Ok(yrm) => yrm,
            Err(e) => err_json(e),
        }
    }

    /// Serialize to `.yrm` and immediately parse back into `{ project, meta }` inside WASM.
    pub fn roundtrip(&self, opts_json: &str) -> String {
        let opts: YrmReadOpts = if opts_json.trim().is_empty() {
            YrmReadOpts::default()
        } else {
            match serde_json::from_str(opts_json) {
                Ok(o) => o,
                Err(e) => return err_json(format!("bad YRM opts JSON ({e})")),
            }
        };
        let yrm = match project_to_yrm(&self.input) {
            Ok(s) => s,
            Err(e) => return err_json(e),
        };
        match yrm_to_project(&yrm, &opts) {
            Ok(res) => serde_json::to_string(&res)
                .unwrap_or_else(|e| err_json(format!("serialize error ({e})"))),
            Err(e) => err_json(e),
        }
    }
}

/// Parse and normalize a CSV activity list with CPM makespan and diagnostics.
#[wasm_bindgen]
pub fn io_csv_activity_list(csv_text: &str, opts_json: &str) -> String {
    let opts: ActivityListOpts = if opts_json.trim().is_empty() {
        ActivityListOpts::default()
    } else {
        match serde_json::from_str(opts_json) {
            Ok(o) => o,
            Err(e) => return err_json(format!("bad activity list opts JSON ({e})")),
        }
    };
    let res = read_csv_activity_list(csv_text, &opts);
    serde_json::to_string(&res).unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Analyze a spreadsheet / CSV grid with auto-matched or user-overridden column mapping
/// and structured diagnostics.
#[wasm_bindgen]
pub fn io_analyze_tabular_grid(grid_json: &str, opts_json: &str) -> String {
    let grid: Vec<Vec<String>> = match serde_json::from_str(grid_json) {
        Ok(g) => g,
        Err(e) => return err_json(format!("bad tabular grid JSON ({e})")),
    };
    let opts: TabularAnalyzeOpts = if opts_json.trim().is_empty() {
        TabularAnalyzeOpts::default()
    } else {
        match serde_json::from_str(opts_json) {
            Ok(o) => o,
            Err(e) => return err_json(format!("bad tabular opts JSON ({e})")),
        }
    };
    let res = analyze_tabular_grid(&grid, &opts);
    serde_json::to_string(&res).unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Normalize Universal XLSX sheets (`TASK`, `TASKPRED`, `TASKRSRC`, `SLV`) into a project.
#[wasm_bindgen]
pub fn io_universal_normalize(sheets_json: &str) -> String {
    let sheets: UniversalSheets = match serde_json::from_str(sheets_json) {
        Ok(s) => s,
        Err(e) => return err_json(format!("bad universal sheets JSON ({e})")),
    };
    let res = normalize_universal_sheets(&sheets);
    serde_json::to_string(&res).unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Detect schedule file format from leading bytes and filename.
#[wasm_bindgen]
pub fn io_detect_format(bytes: &[u8], name: &str) -> String {
    let res = detect_format(bytes, name);
    serde_json::to_string(&res).unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Run import precheck on file bytes and filename.
#[wasm_bindgen]
pub fn io_precheck(bytes: &[u8], name: &str) -> String {
    let res = precheck(bytes, name);
    serde_json::to_string(&res).unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Validate XML root element closure.
#[wasm_bindgen]
pub fn io_xml_problem(text: &str) -> String {
    let res = xml_problem(text);
    serde_json::to_string(&res).unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Export a Solvarium schedule JSON to an IFC 4.3 (`IFC4X3_ADD2`) STEP `.ifc` file.
#[wasm_bindgen]
pub fn io_ifc43_export(input_json: &str) -> String {
    let input: IfcScheduleInput = match serde_json::from_str(input_json) {
        Ok(i) => i,
        Err(e) => return err_json(format!("bad IFC 4.3 export input JSON ({e})")),
    };
    let res = write_ifc43_schedule(&input);
    serde_json::to_string(&res).unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Parse an IFC 4.3 (`IFC4X3_ADD2`) STEP `.ifc` file into a Solvarium schedule JSON.
#[wasm_bindgen]
pub fn io_ifc43_parse(ifc_text: &str) -> String {
    let res = parse_ifc43_schedule(ifc_text);
    serde_json::to_string(&res).unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Parse an IFC STEP (`IFC2X3`, `IFC4`, `IFC4X3_ADD2`) model + optional schedule into `BimModelSnapshot`.
#[wasm_bindgen]
pub fn io_ifc_model_parse(bytes: &[u8], filename: &str) -> String {
    let fname = (!filename.is_empty()).then_some(filename);
    let res = parse_ifc_model(bytes, fname);
    serde_json::to_string(&res).unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Write a `BimModelSnapshot` (+ optional schedule) to `IFC4X3_ADD2` STEP `.ifc` text.
#[wasm_bindgen]
pub fn io_ifc_model_write(input_json: &str) -> String {
    let input: IfcModelWriteInput = match serde_json::from_str(input_json) {
        Ok(i) => i,
        Err(e) => return err_json(format!("bad IFC model write JSON ({e})")),
    };
    let res = write_ifc_model(&input);
    serde_json::to_string(&res).unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Parse a version-pinned IFCX (`ifcx_alpha`) JSON file into `BimModelSnapshot`.
#[wasm_bindgen]
pub fn io_ifcx_parse(bytes: &[u8], filename: &str) -> String {
    let fname = (!filename.is_empty()).then_some(filename);
    let res = parse_ifcx_model(bytes, fname);
    serde_json::to_string(&res).unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Write a `BimModelSnapshot` (+ optional schedule) to version-pinned `ifcx_alpha` JSON.
#[wasm_bindgen]
pub fn io_ifcx_write(input_json: &str) -> String {
    let input: IfcModelWriteInput = match serde_json::from_str(input_json) {
        Ok(i) => i,
        Err(e) => return err_json(format!("bad IFCX write JSON ({e})")),
    };
    let res = write_ifcx_model(&input);
    serde_json::to_string(&res).unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Independently validate an IFC STEP file.
#[wasm_bindgen]
pub fn io_ifc_validate(bytes: &[u8]) -> String {
    let res = validate_ifc_step(bytes);
    serde_json::to_string(&res).unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Independently validate a version-pinned IFCX (`ifcx_alpha`) file.
#[wasm_bindgen]
pub fn io_ifcx_validate(bytes: &[u8]) -> String {
    let res = validate_ifcx(bytes);
    serde_json::to_string(&res).unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Return canonical defaults for a Calculation Profile (`solvarium` | `p6` | `msp`).
#[wasm_bindgen]
pub fn p6_profile_defaults(profile_id: &str) -> String {
    let id = solvarium_p6_cpm::parse_profile_id(profile_id);
    let cfg = solvarium_p6_cpm::profile_defaults(id);
    serde_json::to_string(&cfg).unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Solve a minute-level `P6NetInput` JSON under a specific `CalcProfileConfig` JSON.
#[wasm_bindgen]
pub fn p6_solve_with_profile(input_json: &str, profile_json: &str) -> String {
    let input: solvarium_p6_cpm::P6NetInput = match serde_json::from_str(input_json) {
        Ok(i) => i,
        Err(e) => return err_json(format!("bad P6NetInput JSON ({e})")),
    };
    let cfg: solvarium_p6_cpm::CalcProfileConfig = match serde_json::from_str(profile_json) {
        Ok(c) => c,
        Err(e) => return err_json(format!("bad CalcProfileConfig JSON ({e})")),
    };
    let res = solvarium_p6_cpm::solve_with_profile(&input, &cfg);
    serde_json::to_string(&res).unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Generate a deterministic multi-industry schedule from `GenSpecInput` JSON.
#[wasm_bindgen]
pub fn schedgen_generate(spec_json: &str) -> String {
    let spec: GenSpecInput = if spec_json.trim().is_empty() {
        GenSpecInput::default()
    } else {
        match serde_json::from_str(spec_json) {
            Ok(s) => s,
            Err(e) => return err_json(format!("bad schedgen spec JSON ({e})")),
        }
    };
    let res = generate_project(&spec);
    serde_json::to_string(&res).unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Evaluate structural network metrics and resource smoothness of a `GenProject` JSON.
#[wasm_bindgen]
pub fn schedgen_evaluate(project_json: &str) -> String {
    let proj: GenProject = match serde_json::from_str(project_json) {
        Ok(p) => p,
        Err(e) => return err_json(format!("bad schedgen project JSON ({e})")),
    };
    let res = evaluate_project(&proj);
    serde_json::to_string(&res).unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}
