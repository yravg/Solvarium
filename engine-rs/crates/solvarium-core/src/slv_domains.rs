//! Full-Solvarium typed domain modules inside `.slv` (`SLV1`).
//!
//! Ensures every Solvarium engine and planning/scheduling domain (baselines, risk/Monte Carlo,
//! AIRL/RCPSP/NSGA-II optimization, forensic delay & claims, ALICE/4D-5D/Time-Location/XLG,
//! DCMA-14/Fuse/field logs/provenance, views/layouts, and universal `project.ext.F<n>` bags)
//! serializes cleanly and losslessly inside `.slv`.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::shared_dicts::SharedDictionaries;
use crate::slv_ir::{SlvFormat, SlvProject};
use crate::source_envelope::SourceEnvelope;

pub const SLV_FORMAT_MAGIC: &str = "SLV1";
pub const SLV_SCHEMA_VERSION: u32 = 1;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SlvManifest {
    pub format: String,
    pub schema_version: u32,
    pub created_by: String,
    pub origin_format: SlvFormat,
    pub sha256_ir: String,
    pub has_source_envelope: bool,
}

impl Default for SlvManifest {
    fn default() -> Self {
        Self {
            format: SLV_FORMAT_MAGIC.into(),
            schema_version: SLV_SCHEMA_VERSION,
            created_by: "solvarium-core/0.1.0".into(),
            origin_format: SlvFormat::Slv,
            sha256_ir: String::new(),
            has_source_envelope: false,
        }
    }
}

/// One immutable baseline or Spider/Solvarium version snapshot.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvBaselineSnapshot {
    pub id: String,
    pub name: String,
    pub slot: Option<String>,
    pub data_date_min: i64,
    pub created_at_iso: String,
    #[serde(default)]
    pub activities: Vec<Value>,
    #[serde(default)]
    pub summary: Value,
}

/// `ir/baselines.json`: Project + 3 User Baselines + version snapshots + EVM configs.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvBaselinesDomain {
    #[serde(default)]
    pub project_slot: Option<String>,
    #[serde(default)]
    pub primary_slot: Option<String>,
    #[serde(default)]
    pub secondary_slot: Option<String>,
    #[serde(default)]
    pub tertiary_slot: Option<String>,
    #[serde(default)]
    pub snapshots: Vec<SlvBaselineSnapshot>,
    #[serde(default)]
    pub evm_configs: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvRiskDistribution {
    pub activity_id: String,
    pub dist_type: String,
    pub opt_min: f64,
    pub ml_min: f64,
    pub pess_min: f64,
    #[serde(default)]
    pub correlation_group_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvRiskEvent {
    pub id: String,
    pub code: String,
    pub title: String,
    pub kind: String,
    pub probability: f64,
    pub impact_min: f64,
    pub impact_cost: f64,
    pub post_mitigation_prob: Option<f64>,
    pub post_mitigation_impact_min: Option<f64>,
    #[serde(default)]
    pub linked_activity_ids: Vec<String>,
    #[serde(default)]
    pub status: String,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvCorrelationGroup {
    pub id: String,
    pub name: String,
    pub coefficient: f64,
    #[serde(default)]
    pub activity_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvWeatherWindow {
    pub id: String,
    pub name: String,
    pub month_probabilities: [f64; 12],
    #[serde(default)]
    pub activity_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SlvMonteCarloSettings {
    pub iterations: u32,
    pub seed: u64,
    pub include_risk_register: bool,
    pub include_weather: bool,
    pub percentiles: Vec<u8>,
}

impl Default for SlvMonteCarloSettings {
    fn default() -> Self {
        Self {
            iterations: 1000,
            seed: 42,
            include_risk_register: true,
            include_weather: false,
            percentiles: vec![10, 50, 80, 90],
        }
    }
}

/// `ir/risk.json`: Risk Analysis & Monte Carlo domain (`analysis/risk/`, Acumen Risk).
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvRiskDomain {
    #[serde(default)]
    pub distributions: Vec<SlvRiskDistribution>,
    #[serde(default)]
    pub risk_register: Vec<SlvRiskEvent>,
    #[serde(default)]
    pub correlation_groups: Vec<SlvCorrelationGroup>,
    #[serde(default)]
    pub weather_windows: Vec<SlvWeatherWindow>,
    #[serde(default)]
    pub mc_settings: SlvMonteCarloSettings,
    #[serde(default)]
    pub cached_outputs: Option<Value>,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvCrashingCurve {
    pub activity_id: String,
    pub normal_dur_min: i64,
    pub crash_dur_min: i64,
    pub normal_cost: f64,
    pub crash_cost: f64,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvPriorityRule {
    pub id: String,
    pub name: String,
    pub kind: String,
    #[serde(default)]
    pub expression: String,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvParetoScenario {
    pub id: String,
    pub label: String,
    pub makespan_min: i64,
    pub total_cost: f64,
    pub peak_overload: f64,
    #[serde(default)]
    pub order: Vec<String>,
    #[serde(default)]
    pub metrics: Value,
}

/// `ir/optimization.json`: AIRL, RCPSP/MRCPSP, NSGA-II Pareto, crashing, priority rules, leveling.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvOptimizationDomain {
    #[serde(default)]
    pub airl_config: Value,
    #[serde(default)]
    pub rcpsp_config: Value,
    #[serde(default)]
    pub nsga2_config: Value,
    #[serde(default)]
    pub crashing_curves: Vec<SlvCrashingCurve>,
    #[serde(default)]
    pub priority_rules: Vec<SlvPriorityRule>,
    #[serde(default)]
    pub leveling_config: Value,
    #[serde(default)]
    pub pareto_scenarios: Vec<SlvParetoScenario>,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvDelayEvent {
    pub id: String,
    pub code: String,
    pub title: String,
    pub liability: String,
    pub start_min: i64,
    pub duration_min: i64,
    #[serde(default)]
    pub impacted_activity_ids: Vec<String>,
    #[serde(default)]
    pub clause_ref: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvFragnet {
    pub id: String,
    pub delay_event_id: String,
    pub name: String,
    #[serde(default)]
    pub activities: Vec<Value>,
    #[serde(default)]
    pub relationships: Vec<Value>,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvTiaWindow {
    pub id: String,
    pub name: String,
    pub start_min: i64,
    pub end_min: i64,
    pub baseline_id: Option<String>,
    pub update_id: Option<String>,
    pub critical_delay_min: i64,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvForensicAnalysis {
    pub id: String,
    pub method: String,
    pub name: String,
    #[serde(default)]
    pub results: Value,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvEotClaim {
    pub id: String,
    pub ref_no: String,
    pub title: String,
    pub claimed_days: f64,
    pub approved_days: f64,
    pub status: String,
    #[serde(default)]
    pub delay_event_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvLdMilestone {
    pub id: String,
    pub name: String,
    pub activity_id: String,
    pub contract_date_min: i64,
    pub daily_rate: f64,
    pub cap_amount: f64,
}

/// `ir/forensics.json`: Forensic Delay, TIA Windows, EoT Claims, Contract LD & Notices.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvForensicsDomain {
    #[serde(default)]
    pub delay_events: Vec<SlvDelayEvent>,
    #[serde(default)]
    pub fragnets: Vec<SlvFragnet>,
    #[serde(default)]
    pub tia_windows: Vec<SlvTiaWindow>,
    #[serde(default)]
    pub analyses: Vec<SlvForensicAnalysis>,
    #[serde(default)]
    pub eot_claims: Vec<SlvEotClaim>,
    #[serde(default)]
    pub contract_terms: Value,
    #[serde(default)]
    pub ld_milestones: Vec<SlvLdMilestone>,
    #[serde(default)]
    pub notices: Vec<Value>,
    #[serde(default)]
    pub claim_packs: Vec<Value>,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvBimRef {
    pub id: String,
    pub ifc_guid: String,
    pub element_name: String,
    pub model_uri: String,
    #[serde(default)]
    pub activity_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvSpatialZone {
    pub id: String,
    pub name: String,
    pub max_crews: u32,
    #[serde(default)]
    pub adjacent_zone_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvRecipe {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub steps: Vec<Value>,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvBoqItem {
    pub id: String,
    pub code: String,
    pub description: String,
    pub quantity: f64,
    pub unit: String,
    pub unit_rate: f64,
    #[serde(default)]
    pub activity_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvTimeLocationConfig {
    pub axis_unit: String,
    pub min_station: f64,
    pub max_station: f64,
    pub time_buffer_min: i64,
    pub space_buffer: f64,
    #[serde(default)]
    pub zones: Vec<Value>,
}

/// `ir/generative.json`: ALICE/4D-5D BIM, Recipes, BOQ, Skedy Runs, Time-Location, XLG.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvGenerativeDomain {
    #[serde(default)]
    pub bim_ifc_refs: Vec<SlvBimRef>,
    #[serde(default)]
    pub spatial_zones: Vec<SlvSpatialZone>,
    #[serde(default)]
    pub recipes: Vec<SlvRecipe>,
    #[serde(default)]
    pub boq_items: Vec<SlvBoqItem>,
    #[serde(default)]
    pub crew_catalog: Vec<Value>,
    #[serde(default)]
    pub material_catalog: Vec<Value>,
    #[serde(default)]
    pub skedy_runs: Vec<Value>,
    #[serde(default)]
    pub time_location: SlvTimeLocationConfig,
    #[serde(default)]
    pub xlg_graph: Value,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvProvenanceEntry {
    pub batch_id: String,
    pub schema: String,
    pub actor: String,
    pub timestamp_iso: String,
    pub summary: String,
    pub op_count: usize,
}

/// `ir/quality_and_field.json`: DCMA-14/Fuse, Global Change, filters, reports, field logs, provenance.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvQualityAndFieldDomain {
    #[serde(default)]
    pub dcma_thresholds: BTreeMap<String, f64>,
    #[serde(default)]
    pub fuse_snapshots: Vec<Value>,
    #[serde(default)]
    pub global_change_rules: Vec<Value>,
    #[serde(default)]
    pub saved_filters: Vec<Value>,
    #[serde(default)]
    pub custom_reports: Vec<Value>,
    #[serde(default)]
    pub field_logs: Vec<Value>,
    #[serde(default)]
    pub daily_records: Vec<Value>,
    #[serde(default)]
    pub review_drafts: Vec<Value>,
    #[serde(default)]
    pub provenance_log: Vec<SlvProvenanceEntry>,
}

/// `ir/views.json`: Saved layouts (`.plf` + Solvarium), Gantt visual overlays, workspace panes.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvViewsDomain {
    #[serde(default)]
    pub layouts: Vec<Value>,
    #[serde(default)]
    pub gantt_overlays: Value,
    #[serde(default)]
    pub workspace_state: Value,
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvExtensionNamespace {
    pub schema_version: u32,
    pub payload: Value,
}

/// `ir/extensions.json`: Universal future-proof bag preserving every `project.ext.F<n>` verbatim.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvExtensionsDomain {
    #[serde(default)]
    pub namespaces: BTreeMap<String, SlvExtensionNamespace>,
}

/// Complete canonical `.slv` (`SLV1`) document across all Solvarium domains + optional `SourceEnvelope`.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct SlvDocument {
    #[serde(default)]
    pub manifest: SlvManifest,
    #[serde(default)]
    pub project: SlvProject,
    #[serde(default)]
    pub baselines: SlvBaselinesDomain,
    #[serde(default)]
    pub risk: SlvRiskDomain,
    #[serde(default)]
    pub optimization: SlvOptimizationDomain,
    #[serde(default)]
    pub forensics: SlvForensicsDomain,
    #[serde(default)]
    pub generative: SlvGenerativeDomain,
    #[serde(default)]
    pub quality_and_field: SlvQualityAndFieldDomain,
    #[serde(default)]
    pub views: SlvViewsDomain,
    #[serde(default)]
    pub extensions: SlvExtensionsDomain,
    #[serde(default)]
    pub dictionaries: SharedDictionaries,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bim_model: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rulebook_controls: Option<Value>,
    #[serde(default)]
    pub envelope: Option<SourceEnvelope>,
}

impl SlvDocument {
    /// Construct a minimal `.slv` document wrapping `project`.
    pub fn from_project(project: SlvProject, origin_format: SlvFormat) -> Self {
        Self {
            manifest: SlvManifest {
                origin_format,
                ..SlvManifest::default()
            },
            project,
            ..Self::default()
        }
    }
}
