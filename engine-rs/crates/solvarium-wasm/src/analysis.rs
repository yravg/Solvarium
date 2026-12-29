//! WASM bindings for `solvarium-analysis`: DCMA 14-point, seeded Monte Carlo risk & drivers,
//! Earned Value Analysis, Forensics diff/TIA, and schedule feasibility/KPI verification.

use serde::Deserialize;
use serde_json::json;
use solvarium_analysis::forensics::{
    AsBuiltRequest, WindowAttributionRequest, as_planned_vs_as_built, window_attribution,
};
use solvarium_analysis::{
    AnalysisProject, CrashCurveRequest, DcmaThresholds, DiffRequest, DragRequest, EvaRequest,
    FloatDiagRequest, ForensicRevision, IntegrityRequest, MeasuredMileRequest, MinCutRequest,
    RiskRequest, TiaRequest, VerifyRequest, compute_drag, compute_float_diag, crash_curve,
    diff_revisions, eva_compute, measured_mile, min_cut, out_of_sequence_run, run_dcma14,
    run_guards, simulate_mc, tia_run, verify_schedule,
};
use solvarium_core::{FloatPathRequest, compute_multiple_float_paths};
use wasm_bindgen::prelude::wasm_bindgen;

fn err_json(msg: impl Into<String>) -> String {
    json!({ "ok": false, "error": msg.into() }).to_string()
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DcmaInput {
    project: AnalysisProject,
    #[serde(default)]
    thresholds: Option<DcmaThresholds>,
}

/// Run DCMA 14-point schedule health assessment on a JSON `{ project, thresholds? }`.
#[wasm_bindgen]
pub fn analysis_dcma(input: &str) -> String {
    let req: DcmaInput = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad DCMA input JSON ({e})")),
    };
    serde_json::to_string(&run_dcma14(&req.project, req.thresholds.as_ref()))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Run deterministic seeded Monte Carlo schedule risk simulation + co-critical DAG drivers.
#[wasm_bindgen]
pub fn analysis_risk(input: &str) -> String {
    let req: RiskRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad Risk input JSON ({e})")),
    };
    serde_json::to_string(&simulate_mc(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Run Earned Value Analysis (project, phase, activity rollups + planned-value curve).
#[wasm_bindgen]
pub fn analysis_eva(input: &str) -> String {
    let req: EvaRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad EVA input JSON ({e})")),
    };
    serde_json::to_string(&eva_compute(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Run forensic revision diff (AACE 29R-03 MIP 3.3).
#[wasm_bindgen]
pub fn analysis_forensics_diff(input: &str) -> String {
    let req: DiffRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad Forensics diff input JSON ({e})")),
    };
    serde_json::to_string(&diff_revisions(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Run Time Impact Analysis (AACE 29R-03 MIP 3.6 / 3.7).
#[wasm_bindgen]
pub fn analysis_forensics_tia(input: &str) -> String {
    let req: TiaRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad Forensics TIA input JSON ({e})")),
    };
    serde_json::to_string(&tia_run(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Run Windows delay attribution & concurrency analysis (AACE 29R-03 MIP 3.3).
#[wasm_bindgen]
pub fn analysis_forensics_windows(input: &str) -> String {
    let req: WindowAttributionRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad Forensics windows input JSON ({e})")),
    };
    serde_json::to_string(&window_attribution(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Run As-Planned vs As-Built variance analysis (AACE 29R-03 MIP 3.1 / 3.2).
#[wasm_bindgen]
pub fn analysis_forensics_as_built(input: &str) -> String {
    let req: AsBuiltRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad Forensics as-built input JSON ({e})")),
    };
    serde_json::to_string(&as_planned_vs_as_built(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Run deterministic schedule & resource feasibility verifier + benchmark KPI scorer.
#[wasm_bindgen]
pub fn analysis_verify(input: &str) -> String {
    let req: VerifyRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad Verify input JSON ({e})")),
    };
    serde_json::to_string(&verify_schedule(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Compute ranked Multiple Float Paths (Path 1, 2, 3...) from a JSON `FloatPathRequest`.
#[wasm_bindgen]
pub fn compute_float_paths(input: &str) -> String {
    let req: FloatPathRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad FloatPath input JSON ({e})")),
    };
    serde_json::to_string(&compute_multiple_float_paths(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Compute Critical Path Drag for every positive-duration activity (`DragRequest`).
#[wasm_bindgen]
pub fn analysis_drag(input: &str) -> String {
    let req: DragRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad Drag input JSON ({e})")),
    };
    serde_json::to_string(&compute_drag(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Run all 5 F05 Logic Integrity Guards (`IntegrityRequest`).
#[wasm_bindgen]
pub fn analysis_integrity(input: &str) -> String {
    let req: IntegrityRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad Integrity input JSON ({e})")),
    };
    serde_json::to_string(&run_guards(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Detect out-of-sequence relationships (`IntegrityRequest`).
#[wasm_bindgen]
pub fn analysis_oos(input: &str) -> String {
    let req: IntegrityRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad OOS input JSON ({e})")),
    };
    serde_json::to_string(&out_of_sequence_run(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Compute Negative Float Magnitude Groups & Hard-Constraint Float Impact (`FloatDiagRequest`).
#[wasm_bindgen]
pub fn analysis_float_diag(input: &str) -> String {
    let req: FloatDiagRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad FloatDiag input JSON ({e})")),
    };
    serde_json::to_string(&compute_float_diag(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Run AACE 25R-03 Measured Mile productivity / disruption analysis (`MeasuredMileRequest`).
#[wasm_bindgen]
pub fn analysis_measured_mile(input: &str) -> String {
    let req: MeasuredMileRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad MeasuredMile input JSON ({e})")),
    };
    serde_json::to_string(&measured_mile(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Compute Phillips–Dessouky minimum-cost cut via iterative Dinic max-flow (`MinCutRequest`).
#[wasm_bindgen]
pub fn analysis_min_cut(input: &str) -> String {
    let req: MinCutRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad MinCut input JSON ({e})")),
    };
    serde_json::to_string(&min_cut(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Run full automated Phillips–Dessouky Time–Cost crash curve (`CrashCurveRequest`).
#[wasm_bindgen]
pub fn analysis_crash_curve(input: &str) -> String {
    let req: CrashCurveRequest = match serde_json::from_str(input) {
        Ok(r) => r,
        Err(e) => return err_json(format!("bad CrashCurve input JSON ({e})")),
    };
    serde_json::to_string(&crash_curve(&req))
        .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
}

/// Stateful WASM handle caching a parsed `AnalysisProject` (and optional comparison revision)
/// across calls, eliminating repeated JS↔WASM JSON serialization overhead on large schedules.
#[wasm_bindgen]
pub struct AnalysisSession {
    project: AnalysisProject,
    start_date: String,
    label: String,
    compare: Option<ForensicRevision>,
}

#[wasm_bindgen]
impl AnalysisSession {
    /// Create a session from a JSON `AnalysisProject`.
    #[wasm_bindgen(constructor)]
    pub fn new(project_json: &str) -> Result<AnalysisSession, String> {
        let project: AnalysisProject =
            serde_json::from_str(project_json).map_err(|e| format!("bad project JSON ({e})"))?;
        let start_date = project
            .start_date
            .clone()
            .unwrap_or_else(|| "2024-07-15".to_owned());
        Ok(Self {
            project,
            start_date,
            label: "Base".to_owned(),
            compare: None,
        })
    }

    /// Attach a comparison revision for `diff()` calls.
    pub fn set_compare(&mut self, rev_json: &str) -> Result<(), String> {
        let rev: ForensicRevision =
            serde_json::from_str(rev_json).map_err(|e| format!("bad revision JSON ({e})"))?;
        self.compare = Some(rev);
        Ok(())
    }

    /// Run DCMA 14-point on the cached project.
    pub fn dcma(&self, thresholds_json: &str) -> String {
        let thr: Option<DcmaThresholds> = if thresholds_json.is_empty() || thresholds_json == "null"
        {
            None
        } else {
            match serde_json::from_str(thresholds_json) {
                Ok(t) => Some(t),
                Err(e) => return err_json(format!("bad thresholds JSON ({e})")),
            }
        };
        serde_json::to_string(&run_dcma14(&self.project, thr.as_ref()))
            .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
    }

    /// Run EVA on the cached project (with optional `dd` / `pf` / `includeCurve` overrides).
    pub fn eva(&self, dd: Option<i32>, include_curve: bool) -> String {
        let req = EvaRequest {
            project: self.project.clone(),
            baseline: None,
            dd,
            pf: None,
            scope: None,
            material_actual_cost: 0.0,
            include_curve,
        };
        serde_json::to_string(&eva_compute(&req))
            .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
    }

    /// Run schedule & resource feasibility verification on the cached project.
    pub fn verify(&self) -> String {
        let req = VerifyRequest {
            project: self.project.clone(),
            starts: std::collections::HashMap::new(),
            finishes: std::collections::HashMap::new(),
            weights: solvarium_analysis::VerifyWeights::default(),
        };
        serde_json::to_string(&verify_schedule(&req))
            .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
    }

    /// Run forensic revision diff between the cached base project and the attached compare revision.
    pub fn diff(&self) -> String {
        let Some(ref cmp) = self.compare else {
            return err_json("no compare revision set");
        };
        let req = DiffRequest {
            base: ForensicRevision {
                label: self.label.clone(),
                start_date: self.start_date.clone(),
                project: self.project.clone(),
            },
            compare: cmp.clone(),
        };
        serde_json::to_string(&diff_revisions(&req))
            .unwrap_or_else(|e| err_json(format!("serialize error ({e})")))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wasm_compute_float_paths_ranks_paths() {
        let input = json!({
            "activities": [
                { "id": "A1", "name": "Start", "dur": 2, "preds": [] },
                { "id": "A2", "name": "Critical", "dur": 8, "preds": [{ "id": "A1", "type": "FS", "lag": 0 }] },
                { "id": "A3", "name": "Near Critical", "dur": 5, "preds": [{ "id": "A1", "type": "FS", "lag": 0 }] },
                { "id": "A4", "name": "Finish", "dur": 2, "preds": [{ "id": "A2", "type": "FS", "lag": 0 }, { "id": "A3", "type": "FS", "lag": 0 }] }
            ],
            "maxPaths": 5,
            "orderBy": "TotalFloat"
        })
        .to_string();
        let out: serde_json::Value =
            serde_json::from_str(&compute_float_paths(&input)).expect("valid json");
        assert_eq!(out["ok"], true);
        let paths = out["paths"].as_array().expect("paths array");
        assert_eq!(paths.len(), 2);
        assert_eq!(paths[0]["pathNo"], 1);
        assert_eq!(paths[0]["totalFloat"], 0);
        assert_eq!(paths[1]["pathNo"], 2);
        assert_eq!(paths[1]["totalFloat"], 3);
    }
}
