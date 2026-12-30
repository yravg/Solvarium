//! WASM bindings for the 6 connected 4D & schedule-controls workflows
//! (`solvarium_core::model4d_flow`).

use serde_json::json;
use solvarium_core::model4d_flow::{
    BindingPatternInput, ExistingLinkInput, FourDFrameInput, LinkableActivityInput,
    LinkableElementInput, ModelElementInput, ModelExclusionInput, ScheduleCompletenessInput,
    WbsTemplateHint, audit_model_to_wbs_with_parent, auto_link_elements_to_activities,
    compute_4d_frame_state, evaluate_schedule_completeness,
};
use wasm_bindgen::prelude::wasm_bindgen;

fn refuse(why: String) -> String {
    json!({ "error": why, "unsupported": true }).to_string()
}

/// Feature 1: Model-to-WBS Assistant — discipline/area counts, explicit exclusions,
/// 100% rule reconciliation (missing & duplicated assignments), and WBS template proposals.
#[wasm_bindgen]
pub fn model4d_audit_model_to_wbs(input: &str) -> String {
    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct In {
        #[serde(default)]
        elements: Vec<ModelElementInput>,
        #[serde(default)]
        exclusions: Vec<ModelExclusionInput>,
        #[serde(default)]
        wbs_templates: Vec<WbsTemplateHint>,
        #[serde(default)]
        expected_parent_count: Option<u64>,
    }
    let parsed: In = match serde_json::from_str(input) {
        Ok(v) => v,
        Err(e) => return refuse(format!("bad model4d audit input ({e})")),
    };
    let out = audit_model_to_wbs_with_parent(
        &parsed.elements,
        &parsed.exclusions,
        &parsed.wbs_templates,
        parsed.expected_parent_count,
    );
    serde_json::to_string(&out).unwrap_or_else(|e| refuse(e.to_string()))
}

/// Feature 2: Schedule Input Completeness Check — evaluates the 6 required schedule inputs
/// beyond a 3D-model-only ~55% baseline.
#[wasm_bindgen]
pub fn model4d_evaluate_schedule_completeness(input: &str) -> String {
    let parsed: ScheduleCompletenessInput = match serde_json::from_str(input) {
        Ok(v) => v,
        Err(e) => return refuse(format!("bad schedule completeness input ({e})")),
    };
    let out = evaluate_schedule_completeness(&parsed);
    serde_json::to_string(&out).unwrap_or_else(|e| refuse(e.to_string()))
}

/// Feature 3: Automatic 3D Element-to-Activity Linking — 4-tier priority chain with
/// unmatched element and unmatched physical activity review lists.
#[wasm_bindgen]
pub fn model4d_auto_link_elements_to_activities(input: &str) -> String {
    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct In {
        #[serde(default)]
        elements: Vec<LinkableElementInput>,
        #[serde(default)]
        activities: Vec<LinkableActivityInput>,
        #[serde(default)]
        existing_links: Vec<ExistingLinkInput>,
        #[serde(default)]
        binding_patterns: Vec<BindingPatternInput>,
    }
    let parsed: In = match serde_json::from_str(input) {
        Ok(v) => v,
        Err(e) => return refuse(format!("bad auto-link input ({e})")),
    };
    let out = auto_link_elements_to_activities(
        &parsed.elements,
        &parsed.activities,
        &parsed.existing_links,
        &parsed.binding_patterns,
    );
    serde_json::to_string(&out).unwrap_or_else(|e| refuse(e.to_string()))
}

/// Features 4, 5 & 6: 4D Playback + Critical Path + Late-vs-Baseline Red + Monte Carlo
/// Criticality & `floatNotSafe` + Area/Deck vs Commissioning System grouping.
#[wasm_bindgen]
pub fn model4d_compute_4d_frame_state(input: &str) -> String {
    let parsed: FourDFrameInput = match serde_json::from_str(input) {
        Ok(v) => v,
        Err(e) => return refuse(format!("bad 4d frame input ({e})")),
    };
    let out = compute_4d_frame_state(&parsed);
    serde_json::to_string(&out).unwrap_or_else(|e| refuse(e.to_string()))
}
