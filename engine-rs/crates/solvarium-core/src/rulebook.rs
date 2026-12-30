//! Spider Project-style Rule Book engine: daily-rate productivity norms,
//! code-preserving WBS template application, and atomic idempotent rulebook merge.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};

const WBS_SEP: &str = " / ";
const VALID_SOURCE_KINDS: &[&str] = &["benchmark", "benchmark_assumption", "default"];
const VALID_BOOK_KINDS: &[&str] = &[
    "productivity",
    "consumption",
    "unitcost",
    "crew",
    "calendar",
    "phase",
    "credit",
    "risk",
    "script",
    "filter",
    "formula",
    "report",
    "resources",
    "materials",
    "costcenters",
    "rescenters",
    "matcenters",
    "matsets",
    "assignments",
    "links",
    "calendars",
    "calexc",
    "weeks",
    "enums",
    "costcomps",
    "resperiods",
    "costperiods",
    "matperiods",
    "prodperiods",
    "production",
    "overtime",
    "skillassign",
    "crewassign",
    "teams",
    "phases",
    "structures",
    "structnodes",
    "perfarchive",
    "matgroups",
    "resgroups",
    "linchars",
    "matactuals",
    "pbs",
];

fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

fn round6(v: f64) -> f64 {
    (v * 1_000_000.0).round() / 1_000_000.0
}

fn is_valid_source_kind(kind: &str) -> bool {
    VALID_SOURCE_KINDS.contains(&kind)
}

/// Result of computing a daily-rate norm duration and optional manhours.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NormDurationResult {
    /// `"computed"`, `"open_norm"`, or `"zero_quantity"`.
    pub status: String,
    /// Input quantity.
    pub quantity: f64,
    /// Input daily rate per crew, if available.
    pub rate_per_day: Option<f64>,
    /// Effective crew count (at least 1 when non-positive).
    pub crews: f64,
    /// Unrounded days `quantity / (rate_per_day * crews)`.
    pub raw_days: Option<f64>,
    /// Rounded-up working-day duration (minimum 1 day when `quantity > 0`).
    pub duration_days: Option<u32>,
    /// Hours per working day, if provided.
    pub hours_per_day: Option<f64>,
    /// Headcount per crew, if provided.
    pub crew_size: Option<f64>,
    /// Computed manhours `crews * crew_size * hours_per_day * duration_days`.
    pub manhours: Option<f64>,
}

/// Computes working-day duration and optional manhours from a daily productivity rate.
pub fn compute_norm_duration(
    quantity: f64,
    rate_per_day: Option<f64>,
    crews: f64,
    hours_per_day: Option<f64>,
    crew_size: Option<f64>,
) -> NormDurationResult {
    let eff_crews = if crews.is_finite() && crews > 0.0 {
        crews
    } else {
        1.0
    };
    let hpd = hours_per_day.filter(|h| h.is_finite() && *h > 0.0);
    let csize = crew_size.filter(|s| s.is_finite() && *s > 0.0);

    if !quantity.is_finite() || quantity <= 0.0 {
        return NormDurationResult {
            status: "zero_quantity".to_string(),
            quantity: if quantity.is_finite() { quantity } else { 0.0 },
            rate_per_day,
            crews: eff_crews,
            raw_days: Some(0.0),
            duration_days: Some(0),
            hours_per_day: hpd,
            crew_size: csize,
            manhours: Some(0.0),
        };
    }

    let Some(rate) = rate_per_day.filter(|r| r.is_finite() && *r > 0.0) else {
        return NormDurationResult {
            status: "open_norm".to_string(),
            quantity,
            rate_per_day: None,
            crews: eff_crews,
            raw_days: None,
            duration_days: None,
            hours_per_day: hpd,
            crew_size: csize,
            manhours: None,
        };
    };

    let raw = quantity / (rate * eff_crews);
    let ceiled = (raw - 1e-12).ceil().max(1.0) as u32;
    let manhours = hpd.map(|h| {
        let people_per_crew = csize.unwrap_or(1.0);
        round2(eff_crews * people_per_crew * h * f64::from(ceiled))
    });

    NormDurationResult {
        status: "computed".to_string(),
        quantity,
        rate_per_day: Some(rate),
        crews: eff_crews,
        raw_days: Some(round6(raw)),
        duration_days: Some(ceiled),
        hours_per_day: hpd,
        crew_size: csize,
        manhours,
    }
}

/// Activity input for batch daily-rate norm duration recalculation.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RulebookActivityInput {
    /// Activity identifier.
    pub id: String,
    /// Current duration in working days.
    pub duration: u32,
    /// Planned work quantity.
    #[serde(default)]
    pub quantity: Option<f64>,
    /// Productivity norm key (e.g. `WELD_CRW`, `PILE_SPD`, `CONC_GNG`).
    #[serde(default)]
    pub norm_key: Option<String>,
    /// Number of crews assigned.
    #[serde(default)]
    pub crews: Option<f64>,
    /// Working hours per day override.
    #[serde(default)]
    pub hours_per_day: Option<f64>,
    /// People per crew override.
    #[serde(default)]
    pub crew_size: Option<f64>,
    /// Quantity unit label.
    #[serde(default)]
    pub unit: Option<String>,
}

/// Productivity norm table row for batch duration recalculation.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NormRowInput {
    /// Norm key (case-insensitive match).
    pub key: String,
    /// Output per crew per day; `None` indicates an open tunable norm slot.
    #[serde(default)]
    pub rate_per_day: Option<f64>,
    /// Optional unit label.
    #[serde(default)]
    pub unit: Option<String>,
    /// Optional default crew count.
    #[serde(default)]
    pub crews: Option<f64>,
    /// Optional people per crew.
    #[serde(default)]
    pub crew_size: Option<f64>,
    /// Optional hours per day.
    #[serde(default)]
    pub hours_per_day: Option<f64>,
    /// Optional provenance tag.
    #[serde(default)]
    pub source_kind: Option<String>,
}

/// Per-activity delta produced by `apply_norm_durations_to_activities`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ActivityNormDelta {
    /// Activity identifier.
    pub id: String,
    /// Matched norm key, if any.
    pub norm_key: Option<String>,
    /// `"computed"`, `"open_norm"`, `"zero_quantity"`, or `"skipped"`.
    pub status: String,
    /// Duration before applying the norm.
    pub before_duration: u32,
    /// Duration after applying the norm.
    pub after_duration: u32,
    /// Computed manhours, if hours per day are known.
    pub manhours: Option<f64>,
    /// True when `after_duration != before_duration`.
    pub changed: bool,
    /// Optional reason when skipped or open.
    pub reason: Option<String>,
}

/// Batch norm duration application summary.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ApplyNormDurationsResult {
    /// Number of activities whose duration changed.
    pub updated_count: usize,
    /// Number of matched activities whose norm slot has no rate yet.
    pub open_norm_count: usize,
    /// Number of activities skipped (no norm key, unknown norm, or no quantity).
    pub skipped_count: usize,
    /// Per-activity results in input order.
    pub activities: Vec<ActivityNormDelta>,
}

/// Applies daily-rate productivity norms to activities, leaving open-norm activities untouched.
pub fn apply_norm_durations_to_activities(
    activities: &[RulebookActivityInput],
    norm_rows: &[NormRowInput],
) -> ApplyNormDurationsResult {
    let mut by_key: BTreeMap<String, &NormRowInput> = BTreeMap::new();
    for row in norm_rows {
        let k = row.key.trim().to_uppercase();
        if !k.is_empty() {
            by_key.insert(k, row);
        }
    }

    let mut updated_count = 0usize;
    let mut open_norm_count = 0usize;
    let mut skipped_count = 0usize;
    let mut out = Vec::with_capacity(activities.len());

    for act in activities {
        let norm_key = act
            .norm_key
            .as_deref()
            .map(|s| s.trim().to_uppercase())
            .filter(|s| !s.is_empty());

        let Some(key) = norm_key else {
            skipped_count += 1;
            out.push(ActivityNormDelta {
                id: act.id.clone(),
                norm_key: None,
                status: "skipped".to_string(),
                before_duration: act.duration,
                after_duration: act.duration,
                manhours: None,
                changed: false,
                reason: Some("no_norm_key".to_string()),
            });
            continue;
        };

        let Some(norm) = by_key.get(&key) else {
            skipped_count += 1;
            out.push(ActivityNormDelta {
                id: act.id.clone(),
                norm_key: Some(key),
                status: "skipped".to_string(),
                before_duration: act.duration,
                after_duration: act.duration,
                manhours: None,
                changed: false,
                reason: Some("unknown_norm".to_string()),
            });
            continue;
        };

        let Some(qty) = act.quantity else {
            skipped_count += 1;
            out.push(ActivityNormDelta {
                id: act.id.clone(),
                norm_key: Some(key),
                status: "skipped".to_string(),
                before_duration: act.duration,
                after_duration: act.duration,
                manhours: None,
                changed: false,
                reason: Some("no_quantity".to_string()),
            });
            continue;
        };

        let crews = act.crews.or(norm.crews).unwrap_or(1.0);
        let hpd = act.hours_per_day.or(norm.hours_per_day);
        let csize = act.crew_size.or(norm.crew_size);
        let calc = compute_norm_duration(qty, norm.rate_per_day, crews, hpd, csize);

        match calc.status.as_str() {
            "open_norm" => {
                open_norm_count += 1;
                out.push(ActivityNormDelta {
                    id: act.id.clone(),
                    norm_key: Some(key),
                    status: "open_norm".to_string(),
                    before_duration: act.duration,
                    after_duration: act.duration,
                    manhours: None,
                    changed: false,
                    reason: Some("open_norm_rate".to_string()),
                });
            }
            "zero_quantity" => {
                skipped_count += 1;
                out.push(ActivityNormDelta {
                    id: act.id.clone(),
                    norm_key: Some(key),
                    status: "zero_quantity".to_string(),
                    before_duration: act.duration,
                    after_duration: act.duration,
                    manhours: Some(0.0),
                    changed: false,
                    reason: Some("zero_quantity".to_string()),
                });
            }
            _ => {
                let after = calc.duration_days.unwrap_or(act.duration);
                let changed = after != act.duration;
                if changed {
                    updated_count += 1;
                }
                out.push(ActivityNormDelta {
                    id: act.id.clone(),
                    norm_key: Some(key),
                    status: "computed".to_string(),
                    before_duration: act.duration,
                    after_duration: after,
                    manhours: calc.manhours,
                    changed,
                    reason: None,
                });
            }
        }
    }

    ApplyNormDurationsResult {
        updated_count,
        open_norm_count,
        skipped_count,
        activities: out,
    }
}

/// A WBS phase node with preserved code, parent code, and display path.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WbsPhaseNode {
    /// Exact WBS code (e.g. `FPU3D.E`, `1.3.1.3.2.1`, `CTJ.C.MJ`, `PXY.02`).
    pub code: String,
    /// Display name of the WBS element.
    pub name: String,
    /// Parent WBS code, or `None` for root elements.
    #[serde(default)]
    pub parent: Option<String>,
    /// Full display path joined with `" / "`.
    #[serde(default)]
    pub path: String,
    /// 1-based hierarchy level.
    #[serde(default)]
    pub level: usize,
}

/// A row from a `'phases'` WBS template book.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WbsTemplateRow {
    /// Template WBS code to preserve.
    pub code: String,
    /// Display name of the WBS element.
    pub name: String,
    /// Parent template WBS code, if any.
    #[serde(default)]
    pub parent: Option<String>,
}

/// Options controlling WBS template application.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct WbsTemplateOptions {
    /// `"replace"` (new project WBS) or `"branch"` (insert under existing WBS).
    #[serde(default)]
    pub mode: String,
    /// Optional existing phase code under which to attach template roots in `"branch"` mode.
    #[serde(default)]
    pub parent_code: Option<String>,
    /// Optional prefix applied to every inserted template code in `"branch"` mode.
    #[serde(default)]
    pub code_prefix: Option<String>,
}

/// Result of applying a WBS template with code preservation.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ApplyWbsTemplateResult {
    /// True when the template applied without errors.
    pub ok: bool,
    /// Effective mode (`"replace"` or `"branch"`).
    pub mode: String,
    /// Resulting ordered WBS phases.
    pub phases: Vec<WbsPhaseNode>,
    /// Count of newly added template phases.
    pub added_count: usize,
    /// Map from template code to resulting phase code.
    pub code_map: BTreeMap<String, String>,
    /// Map from full display path (`"A / B"`) to exact preserved WBS code.
    pub path_codes: BTreeMap<String, String>,
    /// Validation or parent-lookup errors.
    pub errors: Vec<String>,
}

fn sanitize_name(name: &str, fallback: &str) -> String {
    let trimmed = name.trim().replace('/', "-");
    if trimmed.is_empty() {
        fallback.to_string()
    } else {
        trimmed
    }
}

/// Applies a WBS template as a full project WBS (`replace`) or inserted branch (`branch`),
/// strictly preserving template WBS codes.
pub fn apply_wbs_template(
    existing_phases: &[WbsPhaseNode],
    template_rows: &[WbsTemplateRow],
    options: &WbsTemplateOptions,
) -> ApplyWbsTemplateResult {
    let mode = if options.mode.trim().eq_ignore_ascii_case("branch") {
        "branch".to_string()
    } else {
        "replace".to_string()
    };

    let mut errors = Vec::new();
    if template_rows.is_empty() {
        errors.push("template_rows is empty".to_string());
    }

    let mut phases: Vec<WbsPhaseNode> = if mode == "branch" {
        existing_phases.to_vec()
    } else {
        Vec::new()
    };

    let mut by_code: BTreeMap<String, WbsPhaseNode> = BTreeMap::new();
    let mut used_paths: BTreeSet<String> = BTreeSet::new();
    for p in &mut phases {
        if p.path.is_empty() {
            p.path = sanitize_name(&p.name, &p.code);
        }
        if p.level == 0 {
            p.level = p.path.split(WBS_SEP).count();
        }
        used_paths.insert(p.path.clone());
        by_code.insert(p.code.clone(), p.clone());
    }

    let attach_parent = options
        .parent_code
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    if mode == "branch"
        && let Some(ref pc) = attach_parent
        && !by_code.contains_key(pc)
    {
        errors.push(format!("parent phase code not found: {pc}"));
    }

    let mut tpl_seen = BTreeSet::new();
    for (i, row) in template_rows.iter().enumerate() {
        let c = row.code.trim();
        if c.is_empty() {
            errors.push(format!("template row {} has empty code", i + 1));
        } else if !tpl_seen.insert(c.to_string()) {
            errors.push(format!("duplicate template code: {c}"));
        }
    }

    if !errors.is_empty() {
        return ApplyWbsTemplateResult {
            ok: false,
            mode,
            phases: existing_phases.to_vec(),
            added_count: 0,
            code_map: BTreeMap::new(),
            path_codes: BTreeMap::new(),
            errors,
        };
    }

    let existing_codes: BTreeSet<String> = by_code.keys().cloned().collect();
    let explicit_prefix = options
        .code_prefix
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    let effective_prefix = if mode == "branch" {
        if let Some(pref) = explicit_prefix {
            pref
        } else {
            let collides = template_rows
                .iter()
                .any(|r| existing_codes.contains(r.code.trim()));
            if collides {
                let mut n = 2usize;
                loop {
                    let cand = format!("B{n}-");
                    let clash = template_rows
                        .iter()
                        .any(|r| existing_codes.contains(&format!("{cand}{}", r.code.trim())));
                    if !clash {
                        break cand;
                    }
                    n += 1;
                }
            } else {
                String::new()
            }
        }
    } else {
        String::new()
    };

    let mut code_map: BTreeMap<String, String> = BTreeMap::new();
    for row in template_rows {
        let raw_code = row.code.trim().to_string();
        let mapped = format!("{effective_prefix}{raw_code}");
        code_map.insert(raw_code, mapped);
    }

    let mut added_count = 0usize;
    for row in template_rows {
        let raw_code = row.code.trim();
        let new_code = code_map.get(raw_code).cloned().unwrap_or_default();
        let raw_parent = row
            .parent
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty());

        let resolved_parent = match raw_parent {
            Some(rp) => code_map.get(rp).cloned().or_else(|| Some(rp.to_string())),
            None => {
                if mode == "branch" {
                    attach_parent.clone()
                } else {
                    None
                }
            }
        };

        let parent_path = resolved_parent
            .as_deref()
            .and_then(|pc| by_code.get(pc))
            .map(|n| n.path.clone())
            .unwrap_or_default();

        let base_name = sanitize_name(&row.name, &new_code);
        let mut final_name = base_name.clone();
        let mut candidate_path = if parent_path.is_empty() {
            final_name.clone()
        } else {
            format!("{parent_path}{WBS_SEP}{final_name}")
        };
        let mut suffix = 2usize;
        while used_paths.contains(&candidate_path) {
            final_name = format!("{base_name} ({suffix})");
            candidate_path = if parent_path.is_empty() {
                final_name.clone()
            } else {
                format!("{parent_path}{WBS_SEP}{final_name}")
            };
            suffix += 1;
        }

        let level = candidate_path.split(WBS_SEP).count();
        let node = WbsPhaseNode {
            code: new_code.clone(),
            name: final_name,
            parent: resolved_parent,
            path: candidate_path.clone(),
            level,
        };
        used_paths.insert(candidate_path);
        by_code.insert(new_code, node.clone());
        phases.push(node);
        added_count += 1;
    }

    let mut path_codes = BTreeMap::new();
    for p in &phases {
        path_codes.insert(p.path.clone(), p.code.clone());
    }

    ApplyWbsTemplateResult {
        ok: true,
        mode,
        phases,
        added_count,
        code_map,
        path_codes,
        errors: Vec::new(),
    }
}

/// Weighted step inside a rule of credit.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CreditStepDef {
    /// Step label.
    pub name: String,
    /// Weight percentage (all steps in a rule must sum to 100).
    pub w: f64,
}

/// Rule of credit entry in a rulebook bundle.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CreditRuleDef {
    /// Rule lookup key (lowercase normalized on merge).
    pub key: String,
    /// Display name.
    #[serde(default)]
    pub name: Option<String>,
    /// Weighted steps summing to 100.
    pub steps: Vec<CreditStepDef>,
    /// Provenance tag (`benchmark`, `benchmark_assumption`, `default`).
    #[serde(default)]
    pub source_kind: Option<String>,
    /// Neutral calibration note.
    #[serde(default)]
    pub source_note: Option<String>,
}

/// Triangular duration range bucket for Monte Carlo risk templates.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RiskDurationRangeDef {
    /// Bucket display label.
    pub bucket: String,
    /// WBS pattern or scope selector.
    pub wbs: String,
    /// Minimum percent delta (e.g. `-10`).
    pub min_pct: f64,
    /// Maximum percent delta (e.g. `30`).
    pub max_pct: f64,
    /// Provenance tag.
    #[serde(default)]
    pub source_kind: Option<String>,
}

/// Discrete schedule risk event in a rulebook risk template.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RiskEventDef {
    /// Risk event identifier.
    pub id: String,
    /// Risk event title.
    pub name: String,
    /// Trigger probability percentage (`0..100`).
    pub probability_pct: f64,
    /// Optimistic / minimum impact in working days.
    pub impact_min_wd: f64,
    /// Most likely impact in working days.
    #[serde(default)]
    pub impact_ml_wd: Option<f64>,
    /// Pessimistic / maximum impact in working days.
    pub impact_max_wd: f64,
    /// Optional WBS or activity scope hint.
    #[serde(default)]
    pub wbs: Option<String>,
    /// Provenance tag.
    #[serde(default)]
    pub source_kind: Option<String>,
}

/// Project-level Monte Carlo risk template.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct RiskTemplateDef {
    /// Default iteration count (e.g. 3000).
    #[serde(default)]
    pub iterations: Option<u32>,
    /// Distribution identifier (e.g. `"tri"`).
    #[serde(default)]
    pub distribution: Option<String>,
    /// Provenance tag.
    #[serde(default)]
    pub source_kind: Option<String>,
    /// Neutral calibration note.
    #[serde(default)]
    pub source_note: Option<String>,
    /// Phase duration uncertainty buckets.
    #[serde(default)]
    pub duration_ranges: Vec<RiskDurationRangeDef>,
    /// Discrete risk register events.
    #[serde(default)]
    pub risk_events: Vec<RiskEventDef>,
}

/// Reference book entry stored in rulebook state or bundle.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RulebookBookDef {
    /// Book code (unique key, case-insensitive).
    pub code: String,
    /// Display name.
    #[serde(default)]
    pub name: Option<String>,
    /// Book kind (including `credit` and `risk`).
    pub kind: String,
    /// Book version number.
    #[serde(default)]
    pub version: Option<u32>,
    /// Organisation label.
    #[serde(default)]
    pub organisation: Option<String>,
    /// Provenance tag.
    #[serde(default)]
    pub source_kind: Option<String>,
    /// Neutral calibration note.
    #[serde(default)]
    pub source_note: Option<String>,
    /// Typed or norm rows.
    #[serde(default)]
    pub rows: Vec<Value>,
}

/// Fragnet entry stored in rulebook state or bundle.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RulebookFragnetDef {
    /// Stable fragnet identifier.
    pub id: String,
    /// Display name.
    pub name: String,
    /// Fragnet version.
    #[serde(default)]
    pub version: Option<u32>,
    /// Default phase label.
    #[serde(default)]
    pub phase: Option<String>,
    /// Provenance tag.
    #[serde(default)]
    pub source_kind: Option<String>,
    /// Neutral calibration note.
    #[serde(default)]
    pub source_note: Option<String>,
    /// Activity items in the fragnet.
    #[serde(default)]
    pub items: Vec<Value>,
    /// Resource definitions referenced by the fragnet.
    #[serde(default)]
    pub resources: Vec<Value>,
    /// Optional tie-in hints.
    #[serde(default)]
    pub tie_in: Option<Value>,
}

/// Existing project/library rulebook state before merging a bundle.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct RulebookState {
    /// Loaded reference books.
    #[serde(default)]
    pub books: Vec<RulebookBookDef>,
    /// Loaded fragnets.
    #[serde(default)]
    pub fragnets: Vec<RulebookFragnetDef>,
    /// Project `ext.credit` map (`rule_key -> steps`).
    #[serde(default)]
    pub credit_rules: BTreeMap<String, Vec<CreditStepDef>>,
    /// Project Monte Carlo risk template, if set.
    #[serde(default)]
    pub risk_template: Option<RiskTemplateDef>,
}

/// Rule Book bundle to validate and merge into existing state.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct RulebookBundle {
    /// Optional bundle code.
    #[serde(default)]
    pub code: Option<String>,
    /// Optional bundle name.
    #[serde(default)]
    pub name: Option<String>,
    /// Reference books in the bundle.
    #[serde(default)]
    pub books: Vec<RulebookBookDef>,
    /// Fragnets in the bundle.
    #[serde(default)]
    pub fragnets: Vec<RulebookFragnetDef>,
    /// Rules of credit to validate and load into `ext.credit`.
    #[serde(default)]
    pub rules_of_credit: Vec<CreditRuleDef>,
    /// Risk / Monte Carlo template to load into project risk state.
    #[serde(default)]
    pub risk_template: Option<RiskTemplateDef>,
}

/// Counters describing what changed during a rulebook merge.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct RulebookMergeStats {
    /// Reference books newly added.
    pub books_added: usize,
    /// Existing reference books replaced/updated by code.
    pub books_updated: usize,
    /// Fragnets newly added.
    pub fragnets_added: usize,
    /// Existing fragnets replaced/updated by id.
    pub fragnets_updated: usize,
    /// Rules of credit merged.
    pub credit_rules_merged: usize,
    /// Risk duration ranges merged.
    pub risk_ranges_merged: usize,
    /// Risk events merged.
    pub risk_events_merged: usize,
}

/// Result of validating and merging a rulebook bundle.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RulebookMergeResult {
    /// True when validation succeeded and the merge was applied atomically.
    pub ok: bool,
    /// Validation errors (non-empty means state was left untouched).
    pub errors: Vec<String>,
    /// Non-blocking warnings.
    pub warnings: Vec<String>,
    /// Resulting state (or original state when `ok` is false).
    pub state: RulebookState,
    /// Merge statistics.
    pub stats: RulebookMergeStats,
}

fn validate_source_opt(
    label: &str,
    source_kind: Option<&str>,
    required: bool,
    errors: &mut Vec<String>,
) {
    match source_kind.map(str::trim).filter(|s| !s.is_empty()) {
        Some(sk) => {
            if !is_valid_source_kind(sk) {
                errors.push(format!("{label}: invalid sourceKind '{sk}'"));
            }
        }
        None if required => {
            errors.push(format!("{label}: missing required sourceKind"));
        }
        None => {}
    }
}

/// Validates source labels, 100%-sum credit rules, books, fragnets, and risk template,
/// then merges everything atomically and idempotently into `existing_state`.
pub fn validate_and_merge_rulebook(
    existing_state: &RulebookState,
    bundle: &RulebookBundle,
) -> RulebookMergeResult {
    let mut errors = Vec::new();
    let warnings = Vec::new();

    for (i, book) in bundle.books.iter().enumerate() {
        let code = book.code.trim();
        let label = if code.is_empty() {
            format!("book[{}]", i + 1)
        } else {
            format!("book '{code}'")
        };
        if code.is_empty() {
            errors.push(format!("{label}: missing code"));
        }
        if !VALID_BOOK_KINDS.contains(&book.kind.as_str()) {
            errors.push(format!("{label}: unsupported kind '{}'", book.kind));
        }
        validate_source_opt(&label, book.source_kind.as_deref(), false, &mut errors);
        for (ri, row) in book.rows.iter().enumerate() {
            if let Some(sk) = row.get("sourceKind").and_then(Value::as_str)
                && !is_valid_source_kind(sk)
            {
                errors.push(format!("{label} row {}: invalid sourceKind '{sk}'", ri + 1));
            }
            if let Some(sk) = row
                .get("cells")
                .and_then(|c| c.get("SOURCE"))
                .and_then(Value::as_str)
                && !is_valid_source_kind(sk)
            {
                errors.push(format!(
                    "{label} row {}: invalid cells.SOURCE '{sk}'",
                    ri + 1
                ));
            }
        }
    }

    for (i, frag) in bundle.fragnets.iter().enumerate() {
        let label = if frag.id.trim().is_empty() {
            format!("fragnet[{}]", i + 1)
        } else {
            format!("fragnet '{}'", frag.id.trim())
        };
        if frag.id.trim().is_empty() {
            errors.push(format!("{label}: missing id"));
        }
        if frag.name.trim().is_empty() {
            errors.push(format!("{label}: missing name"));
        }
        if frag.items.is_empty() {
            errors.push(format!("{label}: has no activity items"));
        }
        validate_source_opt(&label, frag.source_kind.as_deref(), true, &mut errors);
        for (ai, item) in frag.items.iter().enumerate() {
            let aid = item
                .get("id")
                .and_then(Value::as_str)
                .map(str::trim)
                .unwrap_or("");
            if aid.is_empty() {
                errors.push(format!("{label} item {}: missing activity id", ai + 1));
            }
            if let Some(sk) = item.get("sourceKind").and_then(Value::as_str)
                && !is_valid_source_kind(sk)
            {
                errors.push(format!("{label} item '{aid}': invalid sourceKind '{sk}'"));
            }
        }
    }

    for (i, rule) in bundle.rules_of_credit.iter().enumerate() {
        let key = rule.key.trim();
        let label = if key.is_empty() {
            format!("credit[{}]", i + 1)
        } else {
            format!("credit '{key}'")
        };
        if key.is_empty() {
            errors.push(format!("{label}: missing key"));
        }
        validate_source_opt(&label, rule.source_kind.as_deref(), true, &mut errors);
        if rule.steps.len() < 2 {
            errors.push(format!("{label}: must have at least 2 steps"));
        }
        let mut seen_steps = BTreeSet::new();
        let mut sum = 0.0;
        for step in &rule.steps {
            let sname = step.name.trim().to_lowercase();
            if sname.is_empty() {
                errors.push(format!("{label}: step name is empty"));
            } else if !seen_steps.insert(sname.clone()) {
                errors.push(format!("{label}: duplicate step '{sname}'"));
            }
            if !step.w.is_finite() || step.w <= 0.0 {
                errors.push(format!("{label}: step '{}' weight must be > 0", step.name));
            } else {
                sum += step.w;
            }
        }
        if (sum - 100.0).abs() > 0.01 {
            errors.push(format!("{label}: weights sum to {:.2}, expected 100", sum));
        }
    }

    if let Some(ref rt) = bundle.risk_template {
        validate_source_opt(
            "riskTemplate",
            rt.source_kind.as_deref(),
            false,
            &mut errors,
        );
        for (i, range) in rt.duration_ranges.iter().enumerate() {
            let label = format!("riskTemplate.durationRanges[{}]", i + 1);
            validate_source_opt(&label, range.source_kind.as_deref(), false, &mut errors);
            if range.min_pct > range.max_pct {
                errors.push(format!("{label}: minPct > maxPct"));
            }
        }
        for (i, ev) in rt.risk_events.iter().enumerate() {
            let label = format!("riskTemplate.riskEvents[{}]", i + 1);
            validate_source_opt(&label, ev.source_kind.as_deref(), false, &mut errors);
            if !(0.0..=100.0).contains(&ev.probability_pct) {
                errors.push(format!("{label}: probabilityPct must be in 0..=100"));
            }
            if ev.impact_min_wd > ev.impact_max_wd {
                errors.push(format!("{label}: impactMinWd > impactMaxWd"));
            }
        }
    }

    if !errors.is_empty() {
        return RulebookMergeResult {
            ok: false,
            errors,
            warnings,
            state: existing_state.clone(),
            stats: RulebookMergeStats::default(),
        };
    }

    let mut next = existing_state.clone();
    let mut stats = RulebookMergeStats::default();

    for book in &bundle.books {
        let code_up = book.code.trim().to_uppercase();
        if let Some(pos) = next
            .books
            .iter()
            .position(|b| b.code.trim().to_uppercase() == code_up)
        {
            next.books[pos] = book.clone();
            stats.books_updated += 1;
        } else {
            next.books.push(book.clone());
            stats.books_added += 1;
        }
    }

    for frag in &bundle.fragnets {
        let fid = frag.id.trim().to_lowercase();
        if let Some(pos) = next
            .fragnets
            .iter()
            .position(|f| f.id.trim().to_lowercase() == fid)
        {
            next.fragnets[pos] = frag.clone();
            stats.fragnets_updated += 1;
        } else {
            next.fragnets.push(frag.clone());
            stats.fragnets_added += 1;
        }
    }

    for rule in &bundle.rules_of_credit {
        let key_low = rule.key.trim().to_lowercase();
        let steps: Vec<CreditStepDef> = rule
            .steps
            .iter()
            .map(|s| CreditStepDef {
                name: s.name.trim().to_lowercase(),
                w: s.w,
            })
            .collect();
        next.credit_rules.insert(key_low, steps);
        stats.credit_rules_merged += 1;
    }

    if let Some(ref rt) = bundle.risk_template {
        stats.risk_ranges_merged = rt.duration_ranges.len();
        stats.risk_events_merged = rt.risk_events.len();
        next.risk_template = Some(rt.clone());
    }

    RulebookMergeResult {
        ok: true,
        errors,
        warnings,
        state: next,
        stats,
    }
}
