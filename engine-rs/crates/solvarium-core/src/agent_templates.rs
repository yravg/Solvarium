//! Pure compute port of `app/src/agent/templates.ts` (Parity Swarm #52, Wave 5 FINAL).
//!
//! Deterministic PlanLab-style query classification over all 142 templates
//! (73 catalog templates + 69 planner-job pack templates), zero external regex deps.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CategoryLabel {
    pub key: &'static str,
    pub label: &'static str,
}

pub const CATEGORY_LABELS: &[CategoryLabel] = &[
    CategoryLabel {
        key: "edit",
        label: "Edit schedule",
    },
    CategoryLabel {
        key: "what_if",
        label: "What-if",
    },
    CategoryLabel {
        key: "structural",
        label: "Add / remove activities",
    },
    CategoryLabel {
        key: "search",
        label: "Search & scope",
    },
    CategoryLabel {
        key: "query",
        label: "Ask the schedule",
    },
    CategoryLabel {
        key: "analysis",
        label: "Analysis & health",
    },
    CategoryLabel {
        key: "command",
        label: "Engine commands",
    },
    CategoryLabel {
        key: "help",
        label: "Help",
    },
    CategoryLabel {
        key: "pack_change",
        label: "Pack: schedule change",
    },
    CategoryLabel {
        key: "pack_whatif",
        label: "Pack: delay and what-if",
    },
    CategoryLabel {
        key: "pack_resource",
        label: "Pack: resources and levelling",
    },
    CategoryLabel {
        key: "pack_critical",
        label: "Pack: critical path and float",
    },
    CategoryLabel {
        key: "pack_risk",
        label: "Pack: risk",
    },
    CategoryLabel {
        key: "pack_cost",
        label: "Pack: cost",
    },
    CategoryLabel {
        key: "pack_recovery",
        label: "Pack: recovery and crash",
    },
    CategoryLabel {
        key: "pack_health",
        label: "Pack: DCMA and health",
    },
    CategoryLabel {
        key: "pack_report",
        label: "Pack: reporting",
    },
    CategoryLabel {
        key: "pack_forensic",
        label: "Pack: forensic",
    },
];

#[derive(Debug, Clone, Copy)]
pub struct TemplateMeta {
    pub id: &'static str,
    pub category: &'static str,
    pub priority: i32,
    pub intent_kind: Option<&'static str>,
}

pub const ALL_TEMPLATES: &[TemplateMeta] = &[
    // --- 73 CATALOG_TEMPLATES ---
    TemplateMeta {
        id: "lag-after-every",
        category: "edit",
        priority: 100,
        intent_kind: Some("add_lag_after"),
    },
    TemplateMeta {
        id: "lag-before-every",
        category: "edit",
        priority: 100,
        intent_kind: Some("add_lag_before"),
    },
    TemplateMeta {
        id: "lag-after-activity",
        category: "edit",
        priority: 40,
        intent_kind: Some("add_lag_after"),
    },
    TemplateMeta {
        id: "lag-before-activity",
        category: "edit",
        priority: 40,
        intent_kind: Some("add_lag_before"),
    },
    TemplateMeta {
        id: "increase-lag-after",
        category: "edit",
        priority: 90,
        intent_kind: Some("add_lag_after"),
    },
    TemplateMeta {
        id: "increase-lag-before",
        category: "edit",
        priority: 90,
        intent_kind: Some("add_lag_before"),
    },
    TemplateMeta {
        id: "set-lag-after",
        category: "edit",
        priority: 85,
        intent_kind: Some("add_lag_after"),
    },
    TemplateMeta {
        id: "set-lag-before",
        category: "edit",
        priority: 85,
        intent_kind: Some("add_lag_before"),
    },
    TemplateMeta {
        id: "duration-percent-increase",
        category: "edit",
        priority: 95,
        intent_kind: Some("multiply_duration"),
    },
    TemplateMeta {
        id: "duration-percent-reduce",
        category: "edit",
        priority: 96,
        intent_kind: Some("multiply_duration"),
    },
    TemplateMeta {
        id: "duration-add-days",
        category: "edit",
        priority: 90,
        intent_kind: Some("add_duration_days"),
    },
    TemplateMeta {
        id: "duration-subtract-days",
        category: "edit",
        priority: 92,
        intent_kind: Some("add_duration_days"),
    },
    TemplateMeta {
        id: "set-duration",
        category: "edit",
        priority: 90,
        intent_kind: Some("set_duration"),
    },
    TemplateMeta {
        id: "multiply-duration",
        category: "edit",
        priority: 88,
        intent_kind: Some("multiply_duration"),
    },
    TemplateMeta {
        id: "halve-duration",
        category: "edit",
        priority: 93,
        intent_kind: Some("multiply_duration"),
    },
    TemplateMeta {
        id: "double-duration",
        category: "edit",
        priority: 93,
        intent_kind: Some("multiply_duration"),
    },
    TemplateMeta {
        id: "compress-duration",
        category: "edit",
        priority: 80,
        intent_kind: Some("multiply_duration"),
    },
    TemplateMeta {
        id: "delay-activity",
        category: "edit",
        priority: 90,
        intent_kind: Some("delay_start"),
    },
    TemplateMeta {
        id: "delay-start",
        category: "edit",
        priority: 70,
        intent_kind: Some("delay_start"),
    },
    TemplateMeta {
        id: "delay-by-weeks",
        category: "edit",
        priority: 92,
        intent_kind: Some("delay_start"),
    },
    TemplateMeta {
        id: "weather-downtime",
        category: "what_if",
        priority: 97,
        intent_kind: Some("delay_start"),
    },
    TemplateMeta {
        id: "weather-risk-mc",
        category: "what_if",
        priority: 98,
        intent_kind: Some("mc_what_if"),
    },
    TemplateMeta {
        id: "what-if-delay",
        category: "what_if",
        priority: 94,
        intent_kind: Some("delay_start"),
    },
    TemplateMeta {
        id: "what-if-duration-change",
        category: "what_if",
        priority: 94,
        intent_kind: Some("multiply_duration"),
    },
    TemplateMeta {
        id: "force-start-constraint",
        category: "edit",
        priority: 75,
        intent_kind: Some("delay_start"),
    },
    TemplateMeta {
        id: "add-activity-between",
        category: "structural",
        priority: 98,
        intent_kind: None,
    },
    TemplateMeta {
        id: "add-activity-under-wbs",
        category: "structural",
        priority: 80,
        intent_kind: None,
    },
    TemplateMeta {
        id: "insert-milestone",
        category: "structural",
        priority: 85,
        intent_kind: None,
    },
    TemplateMeta {
        id: "split-activity",
        category: "structural",
        priority: 80,
        intent_kind: None,
    },
    TemplateMeta {
        id: "remove-activity",
        category: "structural",
        priority: 70,
        intent_kind: None,
    },
    TemplateMeta {
        id: "search-edit",
        category: "search",
        priority: 60,
        intent_kind: None,
    },
    TemplateMeta {
        id: "search-by-code",
        category: "search",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "search-by-wbs",
        category: "search",
        priority: 55,
        intent_kind: None,
    },
    TemplateMeta {
        id: "search-by-name",
        category: "search",
        priority: 45,
        intent_kind: None,
    },
    TemplateMeta {
        id: "count-matching",
        category: "query",
        priority: 88,
        intent_kind: None,
    },
    TemplateMeta {
        id: "list-activities-in-wbs",
        category: "search",
        priority: 70,
        intent_kind: None,
    },
    TemplateMeta {
        id: "find-successors",
        category: "query",
        priority: 65,
        intent_kind: None,
    },
    TemplateMeta {
        id: "find-predecessors",
        category: "query",
        priority: 65,
        intent_kind: None,
    },
    TemplateMeta {
        id: "code-wbs-intersection",
        category: "search",
        priority: 20,
        intent_kind: None,
    },
    TemplateMeta {
        id: "multi-wbs-scope",
        category: "edit",
        priority: 30,
        intent_kind: None,
    },
    TemplateMeta {
        id: "every-matching-edit",
        category: "edit",
        priority: 15,
        intent_kind: None,
    },
    TemplateMeta {
        id: "single-activity-edit",
        category: "edit",
        priority: 25,
        intent_kind: None,
    },
    TemplateMeta {
        id: "query-start-date",
        category: "query",
        priority: 90,
        intent_kind: None,
    },
    TemplateMeta {
        id: "query-finish-date",
        category: "query",
        priority: 90,
        intent_kind: None,
    },
    TemplateMeta {
        id: "query-duration",
        category: "query",
        priority: 85,
        intent_kind: None,
    },
    TemplateMeta {
        id: "query-float",
        category: "query",
        priority: 85,
        intent_kind: None,
    },
    TemplateMeta {
        id: "query-early-start",
        category: "query",
        priority: 80,
        intent_kind: None,
    },
    TemplateMeta {
        id: "query-late-finish",
        category: "query",
        priority: 80,
        intent_kind: None,
    },
    TemplateMeta {
        id: "show-critical-path",
        category: "query",
        priority: 95,
        intent_kind: None,
    },
    TemplateMeta {
        id: "is-activity-critical",
        category: "query",
        priority: 90,
        intent_kind: None,
    },
    TemplateMeta {
        id: "activities-with-zero-float",
        category: "query",
        priority: 88,
        intent_kind: None,
    },
    TemplateMeta {
        id: "query-project-duration",
        category: "query",
        priority: 90,
        intent_kind: None,
    },
    TemplateMeta {
        id: "compare-wbs-span",
        category: "query",
        priority: 70,
        intent_kind: None,
    },
    TemplateMeta {
        id: "longest-path",
        category: "query",
        priority: 85,
        intent_kind: None,
    },
    TemplateMeta {
        id: "accelerate-activity",
        category: "edit",
        priority: 82,
        intent_kind: Some("multiply_duration"),
    },
    TemplateMeta {
        id: "push-out-finish",
        category: "edit",
        priority: 75,
        intent_kind: Some("delay_start"),
    },
    TemplateMeta {
        id: "editing-schedule",
        category: "edit",
        priority: 10,
        intent_kind: None,
    },
    TemplateMeta {
        id: "searching-schedule",
        category: "search",
        priority: 10,
        intent_kind: None,
    },
    TemplateMeta {
        id: "understanding-request",
        category: "help",
        priority: 0,
        intent_kind: None,
    },
    TemplateMeta {
        id: "help-examples",
        category: "help",
        priority: 100,
        intent_kind: None,
    },
    TemplateMeta {
        id: "level-resources",
        category: "command",
        priority: 90,
        intent_kind: None,
    },
    TemplateMeta {
        id: "optimize-order",
        category: "command",
        priority: 90,
        intent_kind: None,
    },
    TemplateMeta {
        id: "dcma-health",
        category: "analysis",
        priority: 90,
        intent_kind: None,
    },
    TemplateMeta {
        id: "fix-open-ends",
        category: "analysis",
        priority: 90,
        intent_kind: None,
    },
    TemplateMeta {
        id: "schedule-summary",
        category: "analysis",
        priority: 80,
        intent_kind: None,
    },
    TemplateMeta {
        id: "compare-critical-path",
        category: "analysis",
        priority: 85,
        intent_kind: None,
    },
    TemplateMeta {
        id: "diagnose-late-start",
        category: "query",
        priority: 80,
        intent_kind: None,
    },
    TemplateMeta {
        id: "lookahead-month",
        category: "search",
        priority: 75,
        intent_kind: None,
    },
    TemplateMeta {
        id: "query-drag",
        category: "query",
        priority: 75,
        intent_kind: None,
    },
    TemplateMeta {
        id: "query-resources",
        category: "query",
        priority: 75,
        intent_kind: None,
    },
    TemplateMeta {
        id: "apply-sample-pack",
        category: "command",
        priority: 70,
        intent_kind: None,
    },
    TemplateMeta {
        id: "assign-crew",
        category: "edit",
        priority: 80,
        intent_kind: Some("set_resource"),
    },
    TemplateMeta {
        id: "crash-advice",
        category: "query",
        priority: 80,
        intent_kind: None,
    },
    // --- 69 PACK_TEMPLATES ---
    TemplateMeta {
        id: "change-delay-phase",
        category: "pack_change",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "change-stretch-phase",
        category: "pack_change",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "change-shrink-phase",
        category: "pack_change",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "change-shorten-activity",
        category: "pack_change",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "change-lag-after",
        category: "pack_change",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "change-insert-inspection",
        category: "pack_change",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "change-remove-activity",
        category: "pack_change",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "change-start-constraint",
        category: "pack_change",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "change-assign-crew",
        category: "pack_change",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "whatif-weather-phase",
        category: "pack_whatif",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "whatif-delay-activity",
        category: "pack_whatif",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "whatif-productivity",
        category: "pack_whatif",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "whatif-double-duration",
        category: "pack_whatif",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "whatif-phase-twice",
        category: "pack_whatif",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "whatif-phase-late",
        category: "pack_whatif",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "res-level",
        category: "pack_resource",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "res-rc-duration",
        category: "pack_resource",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "res-usage",
        category: "pack_resource",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "res-overload",
        category: "pack_resource",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "res-add-another",
        category: "pack_resource",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "res-optimize",
        category: "pack_resource",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "res-sequence-strategies",
        category: "pack_resource",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "crit-path",
        category: "pack_critical",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "crit-zero-float",
        category: "pack_critical",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "crit-float-of",
        category: "pack_critical",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "crit-drag-top",
        category: "pack_critical",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "crit-drag-of",
        category: "pack_critical",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "crit-driving-path",
        category: "pack_critical",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "crit-compare",
        category: "pack_critical",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "crit-finish",
        category: "pack_critical",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "risk-p80",
        category: "pack_risk",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "risk-probability",
        category: "pack_risk",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "risk-drivers",
        category: "pack_risk",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "risk-identify",
        category: "pack_risk",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "risk-uncertainty",
        category: "pack_risk",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "risk-weather-mc",
        category: "pack_risk",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "cost-curve",
        category: "pack_cost",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "cost-acceleration",
        category: "pack_cost",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "cost-least",
        category: "pack_cost",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "cost-finish-earlier",
        category: "pack_cost",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "cost-crash-ranked",
        category: "pack_cost",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "rec-accelerate",
        category: "pack_recovery",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "rec-crash-advice",
        category: "pack_recovery",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "rec-halve",
        category: "pack_recovery",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "rec-double-crew",
        category: "pack_recovery",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "rec-strategies",
        category: "pack_recovery",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "rec-order-strategies",
        category: "pack_recovery",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "health-dcma",
        category: "pack_health",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "health-assurance",
        category: "pack_health",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "health-open-ends",
        category: "pack_health",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "health-score",
        category: "pack_health",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "health-quality",
        category: "pack_health",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "health-logic",
        category: "pack_health",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "health-cleanse",
        category: "pack_health",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "rep-summary",
        category: "pack_report",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "rep-pdf",
        category: "pack_report",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "rep-duration",
        category: "pack_report",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "rep-lookahead",
        category: "pack_report",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "rep-monthly",
        category: "pack_report",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "rep-ready",
        category: "pack_report",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "rep-changes",
        category: "pack_report",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "rep-progress",
        category: "pack_report",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "for-delay-analysis",
        category: "pack_forensic",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "for-eot",
        category: "pack_forensic",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "for-diff",
        category: "pack_forensic",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "for-fragnet",
        category: "pack_forensic",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "for-tia",
        category: "pack_forensic",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "for-why-late",
        category: "pack_forensic",
        priority: 50,
        intent_kind: None,
    },
    TemplateMeta {
        id: "for-trace",
        category: "pack_forensic",
        priority: 50,
        intent_kind: None,
    },
];

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ClassifyQueryContext {
    #[serde(rename = "intentKind", default)]
    pub intent_kind: Option<String>,
    #[serde(rename = "queryType", default)]
    pub query_type: Option<String>,
    #[serde(default)]
    pub structural: Option<String>,
    #[serde(rename = "hasProposal", default)]
    pub has_proposal: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ClassifyQueryResult {
    #[serde(rename = "templateId")]
    pub template_id: String,
    pub score: f64,
    pub category: String,
    #[serde(rename = "isEdit")]
    pub is_edit: bool,
    pub alternatives: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct TemplateGroupSummary {
    pub category: String,
    pub label: String,
    pub count: usize,
    pub ids: Vec<String>,
}

pub fn all_template_ids() -> Vec<&'static str> {
    ALL_TEMPLATES.iter().map(|t| t.id).collect()
}

pub fn template_groups() -> Vec<TemplateGroupSummary> {
    let mut out = Vec::new();
    for cat in CATEGORY_LABELS {
        let ids: Vec<String> = ALL_TEMPLATES
            .iter()
            .filter(|t| t.category == cat.key)
            .map(|t| t.id.to_string())
            .collect();
        if !ids.is_empty() {
            out.push(TemplateGroupSummary {
                category: cat.key.to_string(),
                label: cat.label.to_string(),
                count: ids.len(),
                ids,
            });
        }
    }
    out
}

fn is_word_byte(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

fn find_word_from(hay: &str, word: &str, from: usize) -> Option<usize> {
    if word.is_empty() || from > hay.len() {
        return None;
    }
    let bytes = hay.as_bytes();
    let mut pos = from;
    while let Some(rel) = hay[pos..].find(word) {
        let start = pos + rel;
        let end = start + word.len();
        let left_ok = start == 0 || !is_word_byte(bytes[start - 1]);
        let right_ok = end == bytes.len() || !is_word_byte(bytes[end]);
        if left_ok && right_ok {
            return Some(start);
        }
        pos = start + 1;
    }
    None
}

fn has_word(hay: &str, word: &str) -> bool {
    find_word_from(hay, word, 0).is_some()
}

fn has_any_word(hay: &str, words: &[&str]) -> bool {
    words.iter().any(|w| has_word(hay, w))
}

fn find_any_word_from(hay: &str, words: &[&str], from: usize) -> Option<(usize, usize)> {
    let mut best: Option<(usize, usize)> = None;
    for &w in words {
        if let Some(idx) = find_word_from(hay, w, from) {
            let end = idx + w.len();
            if best.is_none_or(|(b, _)| idx < b) {
                best = Some((idx, end));
            }
        }
    }
    best
}

fn has_seq_words(hay: &str, groups: &[&[&str]]) -> bool {
    let mut pos = 0;
    for (gi, grp) in groups.iter().enumerate() {
        if let Some((idx, end)) = find_any_word_from(hay, grp, pos) {
            if gi > 0 && idx < pos {
                return false;
            }
            pos = end + 1;
            if pos > hay.len() && gi + 1 < groups.len() {
                return false;
            }
        } else {
            return false;
        }
    }
    true
}

fn has_number_pct(hay: &str) -> bool {
    let bytes = hay.as_bytes();
    for i in 0..bytes.len() {
        if bytes[i] == b'%' {
            let mut j = i;
            while j > 0 && bytes[j - 1].is_ascii_whitespace() {
                j -= 1;
            }
            if j > 0 && bytes[j - 1].is_ascii_digit() {
                return true;
            }
        }
    }
    false
}

fn has_by_number(hay: &str) -> bool {
    let mut pos = 0;
    while let Some(idx) = find_word_from(hay, "by", pos) {
        let rest = hay[idx + 2..].trim_start();
        if rest.as_bytes().first().is_some_and(u8::is_ascii_digit) {
            return true;
        }
        pos = idx + 2;
    }
    false
}

fn has_number_unit(hay: &str, units: &[&str]) -> bool {
    let toks: Vec<&str> = hay
        .split(|c: char| !c.is_ascii_alphanumeric() && c != '.')
        .filter(|s| !s.is_empty())
        .collect();
    for w in toks.windows(2) {
        if w[0].as_bytes().first().is_some_and(u8::is_ascii_digit) && units.contains(&w[1]) {
            return true;
        }
    }
    false
}

fn has_a4_id(hay: &str) -> bool {
    let bytes = hay.as_bytes();
    for i in 0..bytes.len() {
        if bytes[i] == b'a' && i + 5 <= bytes.len() {
            let left_ok = i == 0 || !is_word_byte(bytes[i - 1]);
            let right_ok = i + 5 == bytes.len() || !is_word_byte(bytes[i + 5]);
            if left_ok && right_ok && bytes[i + 1..i + 5].iter().all(u8::is_ascii_digit) {
                return true;
            }
        }
    }
    false
}

fn cue_matches_for(id: &str, lower: &str) -> usize {
    let every = &["every", "each", "all"][..];
    match id {
        "lag-after-every" => {
            let mut c = 0;
            if has_seq_words(lower, &[&["lag"], &["after"], every]) {
                c += 1;
            }
            if has_seq_words(lower, &[every, &["lag"], &["after"]]) {
                c += 1;
            }
            if has_seq_words(
                lower,
                &[
                    &["add", "put", "insert", "set"],
                    &["lag"],
                    &["after"],
                    every,
                ],
            ) {
                c += 1;
            }
            if (lower.contains("after every")
                || lower.contains("after each")
                || lower.contains("after all"))
                && has_word(lower, "lag")
            {
                c += 1;
            }
            c
        }
        "lag-before-every" => {
            let mut c = 0;
            if has_seq_words(lower, &[&["lag"], &["before"], every]) {
                c += 1;
            }
            if has_seq_words(
                lower,
                &[
                    &["add", "put", "insert", "set"],
                    &["lag"],
                    &["before"],
                    every,
                ],
            ) {
                c += 1;
            }
            c
        }
        "lag-after-activity" => {
            let mut c = 0;
            if has_seq_words(lower, &[&["lag"], &["after"]]) {
                c += 1;
            }
            if has_seq_words(lower, &[&["add", "put", "insert"], &["lag"], &["after"]]) {
                c += 1;
            }
            if has_seq_words(lower, &[&["after"], &["lag"]]) {
                c += 1;
            }
            c
        }
        "lag-before-activity" => {
            let mut c = 0;
            if has_seq_words(lower, &[&["lag"], &["before"]]) {
                c += 1;
            }
            if has_seq_words(lower, &[&["add", "put", "insert"], &["lag"], &["before"]]) {
                c += 1;
            }
            c
        }
        "increase-lag-after" => {
            usize::from(has_seq_words(lower, &[&["increase"], &["lag"], &["after"]]))
        }
        "increase-lag-before" => usize::from(has_seq_words(
            lower,
            &[&["increase"], &["lag"], &["before"]],
        )),
        "set-lag-after" => usize::from(has_seq_words(lower, &[&["set"], &["lag"], &["after"]])),
        "set-lag-before" => usize::from(has_seq_words(lower, &[&["set"], &["lag"], &["before"]])),
        "duration-percent-increase" => {
            let mut c = 0;
            if has_any_word(lower, &["add", "increase"])
                && has_number_pct(lower)
                && lower.contains("duration")
            {
                c += 1;
            }
            if lower.contains("duration") && lower.contains('+') && has_number_pct(lower) {
                c += 1;
            }
            c
        }
        "duration-percent-reduce" => {
            let mut c = 0;
            if has_seq_words(
                lower,
                &[&["reduce", "decrease", "shorten", "cut"], &["duration"]],
            ) && has_number_pct(lower)
            {
                c += 1;
            }
            if has_seq_words(lower, &[&["duration"], &["reduce", "decrease", "shorten"]])
                && has_number_pct(lower)
            {
                c += 1;
            }
            if has_any_word(lower, &["reduce", "decrease", "shorten"])
                && has_by_number(lower)
                && has_number_pct(lower)
            {
                c += 1;
            }
            c
        }
        "duration-add-days" => usize::from(
            has_any_word(lower, &["add", "increase"])
                && has_number_unit(lower, &["day", "days"])
                && lower.contains("duration"),
        ),
        "duration-subtract-days" => {
            let mut c = 0;
            if has_any_word(lower, &["subtract", "remove", "cut"])
                && has_number_unit(lower, &["day", "days"])
                && lower.contains("duration")
            {
                c += 1;
            }
            if has_seq_words(lower, &[&["reduce", "decrease", "shorten"], &["duration"]])
                && has_by_number(lower)
                && has_number_unit(lower, &["day", "days"])
            {
                c += 1;
            }
            c
        }
        "set-duration" => usize::from(
            has_seq_words(lower, &[&["set"], &["duration"]])
                && lower.chars().any(|c| c.is_ascii_digit()),
        ),
        "multiply-duration" => {
            let mut c = 0;
            if has_seq_words(lower, &[&["multiply", "scale"], &["duration"]]) {
                c += 1;
            }
            if has_seq_words(lower, &[&["double"], &["duration"]]) {
                c += 1;
            }
            if has_seq_words(lower, &[&["halve"], &["duration"]]) {
                c += 1;
            }
            c
        }
        "halve-duration" => {
            let mut c = 0;
            if has_seq_words(lower, &[&["halve"], &["duration"]]) {
                c += 1;
            }
            if has_seq_words(lower, &[&["half"], &["duration"]]) {
                c += 1;
            }
            c
        }
        "double-duration" => usize::from(has_seq_words(lower, &[&["double"], &["duration"]])),
        "compress-duration" => usize::from(has_seq_words(
            lower,
            &[&["compress", "crash"], &["duration", "activity", "works"]],
        )),
        "delay-activity" => {
            let mut c = 0;
            if has_word(lower, "delay") && has_by_number(lower) {
                c += 1;
            }
            if has_word(lower, "delay") && has_number_unit(lower, &["day", "days", "week", "weeks"])
            {
                c += 1;
            }
            if has_any_word(lower, &["push", "slip", "hold"]) && has_by_number(lower) {
                c += 1;
            }
            c
        }
        "delay-start" => {
            let mut c = 0;
            if has_seq_words(lower, &[&["push"], &["start"]]) {
                c += 1;
            }
            if has_seq_words(lower, &[&["delay"], &["start"]]) {
                c += 1;
            }
            c
        }
        "delay-by-weeks" => {
            usize::from(has_word(lower, "delay") && has_number_unit(lower, &["week", "weeks"]))
        }
        "weather-downtime" => {
            let mut c = 0;
            if has_seq_words(
                lower,
                &[&["weather"], &["downtime", "delay", "hold", "stoppage"]],
            ) {
                c += 1;
            }
            if has_word(lower, "downtime") || lower.contains("weather delay") {
                c += 1;
            }
            c
        }
        "weather-risk-mc" => {
            let mut c = 0;
            let w_term = has_any_word(lower, &["weather", "downtime", "monsoon", "cuaca"]);
            let r_term = has_any_word(lower, &["risk", "risiko", "monte", "p50", "p80", "p90"])
                || lower.contains("uncertain")
                || lower.contains("probabilit");
            if w_term && has_number_pct(lower) && r_term {
                c += 1;
            }
            if r_term && w_term && has_number_pct(lower) {
                c += 1;
            }
            if w_term
                && (lower.contains("can be")
                    || has_any_word(lower, &["around", "about", "sekitar"]))
                && has_number_pct(lower)
            {
                c += 1;
            }
            c
        }
        "what-if-delay" => usize::from(lower.contains("what if") && has_word(lower, "delay")),
        "what-if-duration-change" => {
            usize::from(lower.contains("what if") && has_word(lower, "duration"))
        }
        "force-start-constraint" => {
            let mut c = 0;
            if has_seq_words(lower, &[&["force"], &["start"]]) {
                c += 1;
            }
            if lower.contains("start no earlier") || lower.contains("start-no-earlier") {
                c += 1;
            }
            c
        }
        "add-activity-between" => {
            let mut c = 0;
            if has_seq_words(
                lower,
                &[
                    &["add", "insert"],
                    &["activity", "task", "buffer"],
                    &["between"],
                ],
            ) {
                c += 1;
            }
            if has_seq_words(lower, &[&["between"], &["and"], &["under"]]) {
                c += 1;
            }
            c
        }
        "add-activity-under-wbs" => usize::from(has_seq_words(
            lower,
            &[&["add", "insert"], &["activity", "task"], &["under"]],
        )),
        "insert-milestone" => {
            usize::from(has_seq_words(lower, &[&["insert", "add"], &["milestone"]]))
        }
        "split-activity" => usize::from(has_seq_words(lower, &[&["split"], &["activity", "into"]])),
        "remove-activity" => usize::from(has_seq_words(
            lower,
            &[&["remove", "delete"], &["activity", "task"]],
        )),
        "search-edit" => usize::from(has_seq_words(
            lower,
            &[
                &["find", "search", "locate"],
                &["and", "then"],
                &["add", "delay", "lag", "set", "increase", "reduce"],
            ],
        )),
        "search-by-code" => {
            let mut c = 0;
            if has_any_word(lower, &["show", "find", "list", "search"])
                && (has_word(lower, "code") || lower.contains("activities with"))
            {
                c += 1;
            }
            if has_seq_words(lower, &[&["all"], &["activities"]]) {
                c += 1;
            }
            c
        }
        "search-by-wbs" => {
            let mut c = 0;
            if has_any_word(lower, &["list", "show", "what"])
                && has_any_word(lower, &["under", "in", "within"])
                && lower.contains('#')
            {
                c += 1;
            }
            if has_seq_words(lower, &[&["activities"], &["under"]]) {
                c += 1;
            }
            c
        }
        "search-by-name" => usize::from(has_seq_words(
            lower,
            &[&["find", "search"], &["named", "name", "called"]],
        )),
        "count-matching" => {
            let mut c = 0;
            if lower.contains("how many") && has_any_word(lower, &["match", "activities"]) {
                c += 1;
            }
            if has_seq_words(lower, &[&["count"], &["activities"]]) {
                c += 1;
            }
            c
        }
        "list-activities-in-wbs" => usize::from(has_seq_words(
            lower,
            &[&["list"], &["activities"], &["in", "under"]],
        )),
        "find-successors" => {
            let mut c = 0;
            if has_any_word(lower, &["successor", "successors"]) {
                c += 1;
            }
            if lower.contains("what comes after") {
                c += 1;
            }
            if has_seq_words(lower, &[&["after"], &["what"]]) {
                c += 1;
            }
            c
        }
        "find-predecessors" => {
            let mut c = 0;
            if has_any_word(lower, &["predecessor", "predecessors"]) {
                c += 1;
            }
            if lower.contains("what comes before") || lower.contains("what precedes") {
                c += 1;
            }
            c
        }
        "code-wbs-intersection" => {
            let mut c = 0;
            if lower.contains("on #s") || lower.contains("on s") {
                c += 1;
            }
            if lower.contains("in #s") || lower.contains("in s") {
                c += 1;
            }
            if lower.contains("under #s") || lower.contains("under s") {
                c += 1;
            }
            c
        }
        "multi-wbs-scope" => usize::from(lower.contains("#s") && lower.contains(" and #s")),
        "every-matching-edit" => usize::from(has_any_word(lower, every)),
        "single-activity-edit" => usize::from(has_a4_id(lower)),
        "query-start-date" => {
            let mut c = 0;
            if has_word(lower, "when") && lower.contains("start") {
                c += 1;
            }
            if lower.contains("start date") {
                c += 1;
            }
            if lower.contains("early start") {
                c += 1;
            }
            c
        }
        "query-finish-date" => {
            let mut c = 0;
            if has_word(lower, "when") && (lower.contains("finish") || has_word(lower, "end")) {
                c += 1;
            }
            if lower.contains("finish date") {
                c += 1;
            }
            if lower.contains("early finish") {
                c += 1;
            }
            c
        }
        "query-duration" => {
            let mut c = 0;
            if (lower.contains("what is") || lower.contains("what's"))
                && has_word(lower, "duration")
            {
                c += 1;
            }
            if lower.contains("how long") {
                c += 1;
            }
            c
        }
        "query-float" => {
            let mut c = 0;
            if has_word(lower, "float") {
                c += 1;
            }
            if has_word(lower, "slack") {
                c += 1;
            }
            c
        }
        "query-early-start" => {
            let mut c = 0;
            if lower.contains("early start") {
                c += 1;
            }
            if has_word(lower, "es") {
                c += 1;
            }
            c
        }
        "query-late-finish" => {
            let mut c = 0;
            if lower.contains("late finish") {
                c += 1;
            }
            if has_word(lower, "lf") {
                c += 1;
            }
            c
        }
        "show-critical-path" => {
            let mut c = 0;
            if lower.contains("critical path") {
                c += 1;
            }
            if lower.contains("critical activities") {
                c += 1;
            }
            if has_seq_words(lower, &[&["show"], &["critical"]]) {
                c += 1;
            }
            if lower.trim() == "critical path" {
                c += 1;
            }
            c
        }
        "is-activity-critical" => {
            let mut c = 0;
            if has_seq_words(lower, &[&["is"], &["critical"]]) {
                c += 1;
            }
            if lower.contains("on the critical path") {
                c += 1;
            }
            c
        }
        "activities-with-zero-float" => {
            let mut c = 0;
            if lower.contains("zero float") {
                c += 1;
            }
            if lower.contains("no float") {
                c += 1;
            }
            if lower.contains("float = 0") || lower.contains("float=0") {
                c += 1;
            }
            c
        }
        "query-project-duration" => {
            let mut c = 0;
            if lower.contains("project duration") {
                c += 1;
            }
            if lower.contains("how long") && has_word(lower, "project") {
                c += 1;
            }
            c
        }
        "compare-wbs-span" => usize::from(has_seq_words(lower, &[&["compare"], &["wbs", "span"]])),
        "longest-path" => {
            let mut c = 0;
            if lower.contains("longest path") {
                c += 1;
            }
            if lower.contains("driving activities") {
                c += 1;
            }
            c
        }
        "accelerate-activity" => {
            let mut c = 0;
            if has_word(lower, "accelerate") {
                c += 1;
            }
            if lower.contains("pull in") {
                c += 1;
            }
            c
        }
        "push-out-finish" => {
            let mut c = 0;
            if lower.contains("push out") {
                c += 1;
            }
            if has_seq_words(lower, &[&["push"], &["finish"]]) {
                c += 1;
            }
            c
        }
        "editing-schedule" => {
            let mut c = 0;
            if has_seq_words(
                lower,
                &[
                    &["edit", "change", "update", "modify"],
                    &["schedule", "duration", "lag", "start"],
                ],
            ) {
                c += 1;
            }
            if has_seq_words(
                lower,
                &[&["edit", "change", "update", "modify"], &["schedule"]],
            ) {
                c += 1;
            }
            c
        }
        "searching-schedule" => {
            let mut c = 0;
            if (has_any_word(lower, &["search", "browse"]) || lower.contains("look up"))
                && has_word(lower, "schedule")
            {
                c += 1;
            }
            if (has_any_word(lower, &["search", "find"]) || lower.contains("look up"))
                && (lower.contains("activit") || has_any_word(lower, &["wbs", "code"]))
            {
                c += 1;
            }
            c
        }
        "help-examples" => {
            let mut c = 0;
            if lower.trim() == "help" {
                c += 1;
            }
            if lower.contains("what can you do") {
                c += 1;
            }
            if lower.contains("show examples") {
                c += 1;
            }
            if lower.contains("how do i") {
                c += 1;
            }
            c
        }
        "level-resources" => usize::from(has_word(lower, "level")),
        "optimize-order" => {
            let mut c = 0;
            if has_any_word(lower, &["optimize", "optimise"]) {
                c += 1;
            }
            if lower.contains("search for") && has_word(lower, "iterations") {
                c += 1;
            }
            c
        }
        "dcma-health" => {
            let mut c = 0;
            if has_word(lower, "dcma") {
                c += 1;
            }
            if lower.contains("schedule health")
                || lower.contains("schedule assurance")
                || lower.contains("schedule quality")
            {
                c += 1;
            }
            if lower.contains("14-point") || lower.contains("14 point") {
                c += 1;
            }
            c
        }
        "fix-open-ends" => {
            let mut c = 0;
            if lower.contains("open end") {
                c += 1;
            }
            if has_word(lower, "housekeeping") {
                c += 1;
            }
            if has_word(lower, "dangling") {
                c += 1;
            }
            c
        }
        "schedule-summary" => {
            let mut c = 0;
            if lower.contains("schedule summary") {
                c += 1;
            }
            if lower.contains("summarize the schedule")
                || lower.contains("summarise the schedule")
                || lower.contains("summarize the project")
                || lower.contains("summarise the project")
            {
                c += 1;
            }
            c
        }
        "compare-critical-path" => {
            usize::from(has_seq_words(lower, &[&["compare"], &["critical"]]))
        }
        "diagnose-late-start" => {
            let mut c = 0;
            if has_seq_words(lower, &[&["why"], &["late", "delayed"]]) {
                c += 1;
            }
            if lower.contains("driving path") {
                c += 1;
            }
            if lower.contains("what is driving") {
                c += 1;
            }
            c
        }
        "lookahead-month" => {
            let mut c = 0;
            if lower.contains("next month") {
                c += 1;
            }
            if lower.contains("lookahead")
                || lower.contains("look-ahead")
                || lower.contains("look ahead")
            {
                c += 1;
            }
            if lower.contains("this month") {
                c += 1;
            }
            c
        }
        "query-drag" => {
            let mut c = 0;
            if has_word(lower, "drag") {
                c += 1;
            }
            if lower.contains("causing the most delay") {
                c += 1;
            }
            c
        }
        "query-resources" => {
            let mut c = 0;
            if lower.contains("overload") {
                c += 1;
            }
            if lower.contains("resource-constrained") || lower.contains("resource constrained") {
                c += 1;
            }
            if lower.contains("resource usage")
                || lower.contains("resource load")
                || lower.contains("resource profile")
            {
                c += 1;
            }
            c
        }
        "apply-sample-pack" => usize::from(lower.contains("modes sample")),
        "assign-crew" => {
            let mut c = 0;
            if has_any_word(lower, &["need", "needs"])
                && lower.chars().any(|ch| ch.is_ascii_digit())
            {
                c += 1;
            }
            if has_word(lower, "assign") && lower.chars().any(|ch| ch.is_ascii_digit()) {
                c += 1;
            }
            if has_seq_words(lower, &[&["release", "unassign"], &["from"]]) {
                c += 1;
            }
            c
        }
        "crash-advice" => {
            let mut c = 0;
            if lower.contains("worth crashing") {
                c += 1;
            }
            if lower.contains("what should i crash") {
                c += 1;
            }
            if lower.contains("crash advice")
                || lower.contains("crash options")
                || lower.contains("crash candidates")
            {
                c += 1;
            }
            c
        }
        _ => 0,
    }
}

fn query_type_template(qt: &str) -> Option<&'static str> {
    match qt {
        "when" => Some("query-start-date"),
        "duration" => Some("query-project-duration"),
        "float_of" => Some("query-float"),
        "zerofloat" => Some("activities-with-zero-float"),
        "critical" => Some("show-critical-path"),
        "drag" => Some("query-drag"),
        "resource" | "overload_days" | "rc_duration" => Some("query-resources"),
        "count" => Some("count-matching"),
        "level" => Some("level-resources"),
        "optimize" | "optimize_n" => Some("optimize-order"),
        "dcma" | "assurance" => Some("dcma-health"),
        "fix_housekeeping" => Some("fix-open-ends"),
        "summary" | "pdf_sample" => Some("schedule-summary"),
        "compare_critical" => Some("compare-critical-path"),
        "diagnose_late" | "driving_path" => Some("diagnose-late-start"),
        "list_month" => Some("lookahead-month"),
        "compress_to" => Some("accelerate-activity"),
        "crash_advice" => Some("crash-advice"),
        "modes_sample" => Some("apply-sample-pack"),
        "help" => Some("help-examples"),
        _ => None,
    }
}

/// Deterministic query template classifier matching `classifyQuery(message, ctx)` in `templates.ts`.
pub fn classify_query(message: &str, ctx: &ClassifyQueryContext) -> ClassifyQueryResult {
    let lower = message.trim().to_lowercase();
    let mut scores: BTreeMap<&'static str, f64> =
        ALL_TEMPLATES.iter().map(|t| (t.id, 0.0)).collect();
    let every = has_any_word(&lower, &["every", "each", "all"]);

    for t in ALL_TEMPLATES {
        let hits = cue_matches_for(t.id, &lower);
        if hits > 0
            && let Some(s) = scores.get_mut(t.id)
        {
            *s += (hits as f64) * (10.0 + (t.priority as f64) / 100.0);
        }
        if let (Some(ctx_ik), Some(t_ik)) = (ctx.intent_kind.as_deref(), t.intent_kind)
            && ctx_ik == t_ik
            && let Some(s) = scores.get_mut(t.id)
        {
            *s += 8.0 + (t.priority as f64) / 50.0;
        }
    }

    let add = |scores: &mut BTreeMap<&'static str, f64>, id: &str, n: f64| {
        if let Some(s) = scores.get_mut(id) {
            *s += n;
        }
    };

    if has_word(&lower, "lag") && has_word(&lower, "after") {
        add(
            &mut scores,
            if every {
                "lag-after-every"
            } else {
                "lag-after-activity"
            },
            if every { 25.0 } else { 12.0 },
        );
    }
    if has_word(&lower, "lag") && has_word(&lower, "before") {
        add(
            &mut scores,
            if every {
                "lag-before-every"
            } else {
                "lag-before-activity"
            },
            if every { 25.0 } else { 12.0 },
        );
    }
    if has_any_word(&lower, &["reduce", "decrease", "shorten", "cut"]) && has_number_pct(&lower) {
        add(&mut scores, "duration-percent-reduce", 25.0);
    }
    if has_any_word(&lower, &["add", "increase"])
        && has_number_pct(&lower)
        && lower.contains("duration")
    {
        add(&mut scores, "duration-percent-increase", 25.0);
    }
    if has_word(&lower, "weather")
        && has_any_word(&lower, &["downtime", "delay", "hold", "stoppage"])
    {
        add(&mut scores, "weather-downtime", 25.0);
    }
    if has_seq_words(&lower, &[&["add", "insert"], &["between"]]) {
        add(&mut scores, "add-activity-between", 25.0);
    }
    if has_seq_words(&lower, &[&["add", "insert"], &["after", "before"]])
        && lower.contains("activit")
        && !has_word(&lower, "lag")
    {
        add(&mut scores, "add-activity-under-wbs", 20.0);
    }
    if lower.contains("critical path") || lower.contains("critical activities") {
        add(&mut scores, "show-critical-path", 25.0);
    }
    if has_word(&lower, "delay")
        && (has_by_number(&lower) || has_number_unit(&lower, &["day", "days", "week", "weeks"]))
    {
        add(&mut scores, "delay-activity", 18.0);
    }
    if has_seq_words(&lower, &[&["productivity"], &["down"]]) {
        add(&mut scores, "duration-percent-increase", 20.0);
    }
    if has_any_word(&lower, &["accelerate", "earlier"]) {
        add(&mut scores, "accelerate-activity", 20.0);
    }
    if has_any_word(&lower, &["remove", "delete"]) && lower.contains("activit") {
        add(&mut scores, "remove-activity", 20.0);
    }
    if has_word(&lower, "compare") && has_word(&lower, "critical") {
        add(&mut scores, "compare-critical-path", 30.0);
    }

    if let Some(qt) = ctx.query_type.as_deref().and_then(query_type_template) {
        add(&mut scores, qt, 40.0);
    }
    if ctx.structural.as_deref() == Some("add") {
        add(&mut scores, "add-activity-between", 30.0);
    }
    if ctx.structural.as_deref() == Some("remove") {
        add(&mut scores, "remove-activity", 30.0);
    }
    let max_score = scores.values().copied().fold(0.0_f64, f64::max);
    if ctx.has_proposal && max_score < 5.0 {
        add(&mut scores, "search-edit", 15.0);
        add(&mut scores, "editing-schedule", 10.0);
    }

    // Preserve ALL_TEMPLATES insertion order on tie (matching JS Object.entries stable sort)
    let mut ranked: Vec<(&'static str, f64, usize)> = ALL_TEMPLATES
        .iter()
        .enumerate()
        .map(|(i, t)| (t.id, scores.get(t.id).copied().unwrap_or(0.0), i))
        .collect();
    ranked.sort_by(|a, b| {
        b.1.partial_cmp(&a.1)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.2.cmp(&b.2))
    });

    let (mut best_id, mut best_score, _) = ranked[0];
    if best_score <= 0.0 {
        best_id = "understanding-request";
        best_score = 0.0;
    }
    let tmpl = ALL_TEMPLATES
        .iter()
        .find(|t| t.id == best_id)
        .unwrap_or(&ALL_TEMPLATES[58]);
    let is_edit = matches!(tmpl.category, "edit" | "what_if" | "structural") || ctx.has_proposal;
    let alternatives = ranked
        .iter()
        .skip(1)
        .take(3)
        .filter(|(_, s, _)| *s > 0.0)
        .map(|(id, _, _)| (*id).to_string())
        .collect();

    ClassifyQueryResult {
        template_id: best_id.to_string(),
        score: best_score,
        category: tmpl.category.to_string(),
        is_edit,
        alternatives,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn template_counts_and_classification() {
        assert_eq!(all_template_ids().len(), 142);
        assert_eq!(template_groups().len(), 18);

        let r1 = classify_query(
            "Add 7 days lag after every concrete repair on #S1-2",
            &ClassifyQueryContext::default(),
        );
        assert_eq!(r1.template_id, "lag-after-every");
        assert!(r1.is_edit);

        let r2 = classify_query("Show critical path", &ClassifyQueryContext::default());
        assert_eq!(r2.template_id, "show-critical-path");
        assert!(!r2.is_edit);

        let r3 = classify_query(
            "What is the DCMA schedule health?",
            &ClassifyQueryContext::default(),
        );
        assert_eq!(r3.template_id, "dcma-health");

        let r4 = classify_query("   ", &ClassifyQueryContext::default());
        assert_eq!(r4.template_id, "understanding-request");
        assert_eq!(r4.score, 0.0);

        let r5 = classify_query(
            "hello",
            &ClassifyQueryContext {
                query_type: Some("level".to_string()),
                ..Default::default()
            },
        );
        assert_eq!(r5.template_id, "level-resources");
    }
}
