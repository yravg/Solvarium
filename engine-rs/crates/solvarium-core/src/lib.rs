//! Core of the Solvarium scheduling engine in Rust: the seeded RNG and the
//! day-grid working calendars.
//!
//! Port of `app/src/engine/engine.js`, which stays the reference: every result
//! here must equal the JavaScript one exactly (golden files in `engine-rs/golden`,
//! written by `app/scripts/gen-engine-golden.mjs`).

pub mod agent_analysis_live;
pub mod agent_analysis_tools;
pub mod agent_answers;
pub mod agent_brain;
pub mod agent_builder_score;
pub mod agent_catalogue;
pub mod agent_check_reply;
pub mod agent_claims;
pub mod agent_compare_drop;
pub mod agent_context_read;
pub mod agent_control_answers;
pub mod agent_core;
pub mod agent_cost_actuals;
pub mod agent_cost_control;
pub mod agent_delay_events;
pub mod agent_doc_risks;
pub mod agent_docs_block;
pub mod agent_explore;
pub mod agent_file_role;
pub mod agent_first_look;
pub mod agent_follow_up;
pub mod agent_industry_scheme;
pub mod agent_insights;
pub mod agent_intents;
pub mod agent_jev_edit;
pub mod agent_key_outputs;
pub mod agent_mentions;
pub mod agent_named_acts;
pub mod agent_period_update;
pub mod agent_planner_cadence;
pub mod agent_planner_checks;
pub mod agent_progress_attach;
pub mod agent_progress_files;
pub mod agent_sanitize;
pub mod agent_scenario_run;
pub mod agent_schedule_api;
pub mod agent_schedule_builder;
pub mod agent_shorthand;
pub mod agent_simple_playbooks;
pub mod agent_skedy_compare;
pub mod agent_skill_eval;
pub mod agent_sources;
pub mod agent_spider_answers;
pub mod agent_steps;
pub mod agent_sub_merge;
pub mod agent_summary;
pub mod agent_system_one;
pub mod agent_templates;
pub mod agent_tiers;
pub mod agent_wording;
pub mod arcl;
pub mod calendar;
pub mod explore_deep;
pub mod float_paths;
pub mod memory_recall;
pub mod memory_similarity;
pub mod model4d_flow;
pub mod planner_policy;
pub mod plugin_cmd_diff;
pub mod plugin_commands;
pub mod plugin_dev_editor;
pub mod plugin_engine_rule;
pub mod plugin_ext_edits;
pub mod plugin_guard;
pub mod plugin_make_mod;
pub mod plugin_manifest;
pub mod plugin_policy;
pub mod plugin_rule_points;
pub mod plugin_scan;
pub mod plugin_shared_core;
pub mod plugin_view_tree;
pub mod plugin_wasm_rule;
pub mod resource_demand;
pub mod rng;
pub mod rulebook;
pub mod safe_zip;
pub mod shared_dicts;
pub mod slv_adapters;
pub mod slv_codec;
pub mod slv_domains;
pub mod slv_ir;
pub mod solver_contract;
pub mod source_envelope;
pub mod validate;
pub mod view_url;

pub use calendar::Calendar;
pub use float_paths::{
    FloatPathActivityInput, FloatPathLinkInput, FloatPathNode, FloatPathOrderBy, FloatPathRequest,
    FloatPathResult, FloatPathSegmentInput, RankedFloatPath, compute_multiple_float_paths,
};
pub use rng::Mulberry32;
pub use shared_dicts::{
    DictUsageRef, MigrationReport, SHARED_DICTS_SCHEMA_VERSION, SharedDictionaries,
};
pub use slv_adapters::{
    document_to_fuse_json, project_to_day_grid_json, project_to_fields_and_rules_json,
    project_to_rcpsp_json,
};
pub use slv_codec::{SlvCodecError, SlvValidationReport, decode_slv, encode_slv, validate_slv};
pub use slv_domains::{
    SLV_FORMAT_MAGIC, SLV_SCHEMA_VERSION, SlvBaselineSnapshot, SlvBaselinesDomain, SlvBimRef,
    SlvBoqItem, SlvCorrelationGroup, SlvCrashingCurve, SlvDelayEvent, SlvDocument, SlvEotClaim,
    SlvExtensionNamespace, SlvExtensionsDomain, SlvForensicAnalysis, SlvForensicsDomain,
    SlvFragnet, SlvGenerativeDomain, SlvLdMilestone, SlvManifest, SlvMonteCarloSettings,
    SlvOptimizationDomain, SlvParetoScenario, SlvPriorityRule, SlvProvenanceEntry,
    SlvQualityAndFieldDomain, SlvRecipe, SlvRiskDistribution, SlvRiskDomain, SlvRiskEvent,
    SlvSpatialZone, SlvTiaWindow, SlvTimeLocationConfig, SlvViewsDomain, SlvWeatherWindow,
};
pub use slv_ir::{
    ActivityKind, ActivityStatus, DetectedFormat, DurationType, PercentType, ScheduleDirection,
    SlvActivity, SlvAssignment, SlvCalendar, SlvCodeType, SlvCodeValue, SlvConstraint,
    SlvConstraintType, SlvCostAccount, SlvCostComponent, SlvCrashMode, SlvCurve21, SlvExpense,
    SlvFinancialPeriod, SlvFormat, SlvLagKind, SlvLinkType, SlvNotebook, SlvProject,
    SlvProjectHeader, SlvRateTier, SlvRelationship, SlvResource, SlvRole, SlvSchedOptions,
    SlvShift, SlvSplitSegment, SlvStep, SlvStepTemplate, SlvUdfDef, SlvUncertainty3Pt, SlvVolume,
    SlvWbsNode, SlvWbsStructure, decode_text_bytes, detect_format_and_encoding, sniff_encoding,
};
pub use source_envelope::{EnvelopeMeta, SourceEnvelope};
