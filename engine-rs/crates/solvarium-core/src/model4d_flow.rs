//! Pure Rust compute engine for 6 connected 4D & schedule-controls workflows:
//! 1. Model-to-WBS Assistant (`audit_model_to_wbs` / `audit_model_to_wbs_with_parent`) —
//!    discipline/area counts, explicit exclusions, 100% rule reconciliation against actual
//!    parent scope (detecting both missing and duplicated assignments), and WBS template proposals.
//! 2. Schedule Input Completeness Check (`evaluate_schedule_completeness`) — evaluates the 6
//!    required schedule inputs (separating contract scope vs milestones and MDR vs vendor data),
//!    separating actual checked inputs from tunable heuristic model-baseline assumptions so
//!    missing evidence is never presented as 55% verified by default.
//! 3. Automatic 3D Element-to-Activity Linking (`auto_link_elements_to_activities`) — priority
//!    chain linking (explicit -> exact UDF/ID -> binding key pattern -> structured tokens) that
//!    keeps ambiguous heuristic matches reviewable instead of silently binding wrong activities.
//! 4. 4D Frame State Engine (`compute_4d_frame_state`) — playback status, critical path overlay,
//!    late-vs-baseline red variance, Monte Carlo criticality heat + `floatNotSafe` warning with
//!    explicitly labelled tunable CI thresholds, and instant `area_deck` vs `commissioning_system`
//!    view grouping.

use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

// ---------------------------------------------------------------------------
// Shared helpers & tunable assumption metadata
// ---------------------------------------------------------------------------

fn round1(v: f64) -> f64 {
    (v * 10.0).round() / 10.0
}

fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

fn norm_opt(s: &Option<String>) -> Option<String> {
    s.as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(ToOwned::to_owned)
}

fn norm_upper(s: &str) -> String {
    s.trim().to_ascii_uppercase()
}

fn norm_lower(s: &str) -> String {
    s.trim().to_ascii_lowercase()
}

fn tokenize_upper(s: &str) -> Vec<String> {
    s.split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|t| !t.is_empty())
        .map(|t| t.to_ascii_uppercase())
        .collect()
}

/// Converts a `YYYY-MM-DD` civil date into UTC days since 1970-01-01.
fn parse_iso_date_to_days(iso: &str) -> Option<f64> {
    let trimmed = iso.trim();
    let date_part = trimmed.get(0..10)?;
    let mut parts = date_part.split('-');
    let y: i64 = parts.next()?.parse().ok()?;
    let m: i64 = parts.next()?.parse().ok()?;
    let d: i64 = parts.next()?.parse().ok()?;
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    let yr = if m <= 2 { y - 1 } else { y };
    let era = if yr >= 0 { yr } else { yr - 399 } / 400;
    let yoe = yr - era * 400;
    let mp = if m > 2 { m - 3 } else { m + 9 };
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146097 + doe - 719468;
    Some(days as f64)
}

/// Accepts either a numeric day index (Solvarium CPM day) or an ISO date (`YYYY-MM-DD`).
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(untagged)]
pub enum ScheduleDay {
    Number(f64),
    Iso(String),
}

impl ScheduleDay {
    pub fn to_day_f64(&self) -> Option<f64> {
        match self {
            ScheduleDay::Number(n) if n.is_finite() => Some(*n),
            ScheduleDay::Number(_) => None,
            ScheduleDay::Iso(s) => {
                if let Ok(n) = s.trim().parse::<f64>()
                    && n.is_finite()
                {
                    return Some(n);
                }
                parse_iso_date_to_days(s)
            }
        }
    }
}

/// Transparent record for any tunable heuristic or threshold used by the engine.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TunableAssumption {
    pub key: String,
    pub label: String,
    pub value: f64,
    pub unit: String,
    pub source_kind: String,
    pub note: String,
}

// ---------------------------------------------------------------------------
// Feature 1: Model-to-WBS Assistant (audit_model_to_wbs)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelElementInput {
    pub id: String,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub discipline: Option<String>,
    #[serde(default)]
    pub area_module: Option<String>,
    #[serde(default)]
    pub deck: Option<String>,
    #[serde(default)]
    pub facility: Option<String>,
    #[serde(default)]
    pub ifc_class: Option<String>,
    #[serde(default)]
    pub commissioning_system: Option<String>,
    #[serde(default)]
    pub excluded: Option<bool>,
    #[serde(default)]
    pub exclusion_category: Option<String>,
    #[serde(default)]
    pub exclusion_reason: Option<String>,
    #[serde(default)]
    pub element_count: Option<u64>,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelExclusionInput {
    pub element_id: String,
    pub category: String,
    pub reason: String,
    #[serde(default)]
    pub count: Option<u64>,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WbsTemplateHint {
    pub code: String,
    pub name: String,
    #[serde(default)]
    pub facility_keywords: Vec<String>,
    #[serde(default)]
    pub sample_levels: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupCount {
    pub name: String,
    pub count: u64,
    pub pct: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExclusionCategorySummary {
    pub category: String,
    pub count: u64,
    pub reasons: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExcludedElementRecord {
    pub element_id: String,
    pub category: String,
    pub reason: String,
    pub count: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Reconciliation100Rule {
    pub parent_count: u64,
    pub parent_count_source: String,
    pub unique_work_element_count: u64,
    pub work_element_delta: i64,
    pub duplicate_element_count: u64,
    pub duplicate_element_ids: Vec<String>,
    pub sum_children_by_area: u64,
    pub sum_children_by_discipline: u64,
    pub area_delta: i64,
    pub discipline_delta: i64,
    pub discipline_delta_by_area: BTreeMap<String, i64>,
    pub passed: bool,
    pub unassigned_element_ids: Vec<String>,
    pub unassigned_area_ids: Vec<String>,
    pub unassigned_discipline_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProposedWbsNode {
    pub code: String,
    pub name: String,
    pub level: u8,
    pub parent: Option<String>,
    pub element_count: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProposedWbsMatch {
    pub template_code: String,
    pub template_name: String,
    pub match_score: f64,
    pub matched_signals: Vec<String>,
    pub proposed_levels: Vec<ProposedWbsNode>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelToWbsAuditResult {
    pub total_model_elements: u64,
    pub work_element_count: u64,
    pub excluded_element_count: u64,
    pub by_discipline: Vec<GroupCount>,
    pub by_area: Vec<GroupCount>,
    pub excluded_by_category: Vec<ExclusionCategorySummary>,
    pub excluded_elements: Vec<ExcludedElementRecord>,
    pub reconciliation: Reconciliation100Rule,
    pub proposed_wbs: Vec<ProposedWbsMatch>,
}

fn default_wbs_templates() -> Vec<WbsTemplateHint> {
    vec![
        WbsTemplateHint {
            code: "EPCC-WBS-SPH".into(),
            name: "Three Sphere Tanks (3D to WBS to 4D)".into(),
            facility_keywords: vec![
                "SPHERE".into(),
                "SP-".into(),
                "TANK".into(),
                "PETAL".into(),
                "SHELL".into(),
                "EQUATOR".into(),
                "CROWN".into(),
            ],
            sample_levels: vec![
                "1".into(),
                "1.3".into(),
                "1.3.1".into(),
                "1.3.1.3".into(),
                "1.3.1.3.2".into(),
            ],
        },
        WbsTemplateHint {
            code: "EPCC-WBS-FPU".into(),
            name: "FPU 3D EPCC (Hull + Utility, Production, Compressor, Power/LQ)".into(),
            facility_keywords: vec![
                "FPU".into(),
                "TOPSIDE".into(),
                "HULL".into(),
                "MODULE".into(),
                "UTILITY".into(),
                "COMPRESSOR".into(),
                "LQ".into(),
                "DECK".into(),
            ],
            sample_levels: vec![
                "FPU3D".into(),
                "FPU3D.C".into(),
                "FPU3D.C.MOD".into(),
                "FPU3D.C.HULL".into(),
                "FPU3D.COMM".into(),
            ],
        },
        WbsTemplateHint {
            code: "EPCC-WBS-JET".into(),
            name: "EPCC Marine Terminal Jetty Baseline (L1-L8)".into(),
            facility_keywords: vec![
                "JETTY".into(),
                "CTJ".into(),
                "TRESTLE".into(),
                "PILE".into(),
                "AXIS".into(),
                "AX".into(),
                "BERTH".into(),
                "MARINE".into(),
                "DOLPHIN".into(),
            ],
            sample_levels: vec![
                "CTJ".into(),
                "CTJ.C".into(),
                "CTJ.C.MJ".into(),
                "CTJ.C.MJ.ZB".into(),
                "CTJ.C.MJ.ZB.CIV".into(),
            ],
        },
        WbsTemplateHint {
            code: "EPCC-WBS-PLT".into(),
            name: "Offshore Platforms X + Y + Bridge (Award to First Production)".into(),
            facility_keywords: vec![
                "PLATFORM".into(),
                "PXY".into(),
                "PX".into(),
                "PY".into(),
                "JACKET".into(),
                "BRIDGE".into(),
                "MEZZ".into(),
                "CELLAR".into(),
                "OFFSHORE".into(),
            ],
            sample_levels: vec![
                "PXY".into(),
                "PXY.02".into(),
                "PXY.02.XM".into(),
                "PXY.03".into(),
                "PXY.04".into(),
            ],
        },
    ]
}

fn format_area_key(area: Option<String>, deck: Option<String>) -> Option<String> {
    match (area, deck) {
        (Some(a), Some(d)) => {
            if norm_upper(&a).contains(&norm_upper(&d)) {
                Some(a)
            } else {
                Some(format!("{a} / {d}"))
            }
        }
        (Some(a), None) => Some(a),
        (None, Some(d)) => Some(d),
        (None, None) => None,
    }
}

fn short_code_token(raw: &str, max_len: usize) -> String {
    let cleaned: String = raw
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect::<String>()
        .to_ascii_uppercase();
    if cleaned.is_empty() {
        "GEN".into()
    } else {
        cleaned.chars().take(max_len).collect()
    }
}

fn root_prefix_for_template(code: &str) -> &'static str {
    match code {
        "EPCC-WBS-SPH" => "1.3",
        "EPCC-WBS-FPU" => "FPU3D.C",
        "EPCC-WBS-JET" => "CTJ.C",
        "EPCC-WBS-PLT" => "PXY.02",
        _ => "WBS",
    }
}

/// Audits 3D model elements for WBS readiness, explicit exclusions, 100% rule reconciliation,
/// and Rule Book WBS template proposals.
pub fn audit_model_to_wbs(
    elements: &[ModelElementInput],
    exclusions: &[ModelExclusionInput],
    wbs_templates: &[WbsTemplateHint],
) -> ModelToWbsAuditResult {
    audit_model_to_wbs_with_parent(elements, exclusions, wbs_templates, None)
}

/// Audits 3D model elements with an optional authoritative `expected_parent_count`, detecting both
/// missing child assignments (positive delta) and duplicated element/child assignments (negative
/// delta and non-empty `duplicate_element_ids`).
pub fn audit_model_to_wbs_with_parent(
    elements: &[ModelElementInput],
    exclusions: &[ModelExclusionInput],
    wbs_templates: &[WbsTemplateHint],
    expected_parent_count: Option<u64>,
) -> ModelToWbsAuditResult {
    let mut excl_map: HashMap<String, &ModelExclusionInput> = HashMap::new();
    for ex in exclusions {
        excl_map.insert(ex.element_id.trim().to_owned(), ex);
    }

    let mut seen_excluded_ids: HashSet<String> = HashSet::new();
    let mut excluded_records: Vec<ExcludedElementRecord> = Vec::new();
    let mut excl_cat_counts: BTreeMap<String, u64> = BTreeMap::new();
    let mut excl_cat_reasons: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();

    let mut seen_work_ids: HashSet<String> = HashSet::new();
    let mut duplicate_ids_set: BTreeSet<String> = BTreeSet::new();
    let mut duplicate_element_count: u64 = 0;

    let mut disc_counts: BTreeMap<String, u64> = BTreeMap::new();
    let mut area_counts: BTreeMap<String, u64> = BTreeMap::new();
    let mut area_disc_counts: BTreeMap<(String, String), u64> = BTreeMap::new();

    let mut unassigned_area_ids: Vec<String> = Vec::new();
    let mut unassigned_discipline_ids: Vec<String> = Vec::new();
    let mut unassigned_set: BTreeSet<String> = BTreeSet::new();

    let mut unique_work_element_count: u64 = 0;
    let mut excluded_element_count: u64 = 0;

    let mut signal_corpus: Vec<String> = Vec::new();

    for el in elements {
        let id = el.id.trim().to_owned();
        let count = el.element_count.unwrap_or(1).max(1);

        let explicit_excl = excl_map.get(&id).copied();
        let is_excluded = el.excluded.unwrap_or(false) || explicit_excl.is_some();

        if is_excluded {
            if seen_excluded_ids.contains(&id) {
                continue;
            }
            let category = explicit_excl
                .map(|x| x.category.trim().to_owned())
                .filter(|s| !s.is_empty())
                .or_else(|| norm_opt(&el.exclusion_category))
                .unwrap_or_else(|| "excluded_non_work".into());
            let reason = explicit_excl
                .map(|x| x.reason.trim().to_owned())
                .filter(|s| !s.is_empty())
                .or_else(|| norm_opt(&el.exclusion_reason))
                .unwrap_or_else(|| "Excluded from physical construction scope".into());
            let ex_count = explicit_excl.and_then(|x| x.count).unwrap_or(count).max(1);

            seen_excluded_ids.insert(id.clone());
            excluded_element_count += ex_count;
            *excl_cat_counts.entry(category.clone()).or_insert(0) += ex_count;
            excl_cat_reasons
                .entry(category.clone())
                .or_default()
                .insert(reason.clone());
            excluded_records.push(ExcludedElementRecord {
                element_id: id,
                category,
                reason,
                count: ex_count,
            });
            continue;
        }

        if seen_work_ids.insert(id.clone()) {
            unique_work_element_count += count;
        } else {
            duplicate_ids_set.insert(id.clone());
            duplicate_element_count += count;
        }

        if let Some(f) = norm_opt(&el.facility) {
            signal_corpus.push(norm_upper(&f));
        }
        if let Some(n) = norm_opt(&el.name) {
            signal_corpus.push(norm_upper(&n));
        }
        signal_corpus.push(norm_upper(&id));

        let disc = norm_opt(&el.discipline);
        let area = format_area_key(norm_opt(&el.area_module), norm_opt(&el.deck));

        if let Some(ref d) = disc {
            *disc_counts.entry(d.clone()).or_insert(0) += count;
            signal_corpus.push(norm_upper(d));
        } else {
            unassigned_discipline_ids.push(id.clone());
            unassigned_set.insert(id.clone());
        }

        if let Some(ref a) = area {
            *area_counts.entry(a.clone()).or_insert(0) += count;
            signal_corpus.push(norm_upper(a));
        } else {
            unassigned_area_ids.push(id.clone());
            unassigned_set.insert(id.clone());
        }

        if let (Some(a), Some(d)) = (area, disc) {
            *area_disc_counts.entry((a, d)).or_insert(0) += count;
        }
    }

    // Add any standalone exclusion records not already present in `elements`.
    for ex in exclusions {
        let id = ex.element_id.trim().to_owned();
        if seen_excluded_ids.contains(&id) {
            continue;
        }
        let category = if ex.category.trim().is_empty() {
            "excluded_non_work".to_owned()
        } else {
            ex.category.trim().to_owned()
        };
        let reason = if ex.reason.trim().is_empty() {
            "Excluded from physical construction scope".to_owned()
        } else {
            ex.reason.trim().to_owned()
        };
        let ex_count = ex.count.unwrap_or(1).max(1);
        seen_excluded_ids.insert(id.clone());
        excluded_element_count += ex_count;
        *excl_cat_counts.entry(category.clone()).or_insert(0) += ex_count;
        excl_cat_reasons
            .entry(category.clone())
            .or_default()
            .insert(reason.clone());
        excluded_records.push(ExcludedElementRecord {
            element_id: id,
            category,
            reason,
            count: ex_count,
        });
    }

    excluded_records.sort_by(|a, b| a.element_id.cmp(&b.element_id));
    unassigned_area_ids.sort();
    unassigned_discipline_ids.sort();

    let parent_count = expected_parent_count.unwrap_or(unique_work_element_count);
    let sum_children_by_area: u64 = area_counts.values().copied().sum();
    let sum_children_by_discipline: u64 = disc_counts.values().copied().sum();
    let area_delta = parent_count as i64 - sum_children_by_area as i64;
    let discipline_delta = parent_count as i64 - sum_children_by_discipline as i64;
    let work_element_delta = parent_count as i64 - unique_work_element_count as i64;
    let mut discipline_delta_by_area: BTreeMap<String, i64> = area_counts
        .iter()
        .map(|(area, &count)| (area.clone(), count as i64))
        .collect();
    for ((area, _), &count) in &area_disc_counts {
        *discipline_delta_by_area.entry(area.clone()).or_default() -= count as i64;
    }
    let unassigned_element_ids: Vec<String> = unassigned_set.into_iter().collect();
    let duplicate_element_ids: Vec<String> = duplicate_ids_set.into_iter().collect();
    let passed = work_element_delta == 0
        && area_delta == 0
        && discipline_delta == 0
        && unassigned_element_ids.is_empty()
        && duplicate_element_ids.is_empty();

    let denom = if parent_count > 0 {
        parent_count as f64
    } else {
        1.0
    };

    let by_discipline: Vec<GroupCount> = disc_counts
        .iter()
        .map(|(name, &count)| GroupCount {
            name: name.clone(),
            count,
            pct: round2((count as f64 / denom) * 100.0),
        })
        .collect();

    let by_area: Vec<GroupCount> = area_counts
        .iter()
        .map(|(name, &count)| GroupCount {
            name: name.clone(),
            count,
            pct: round2((count as f64 / denom) * 100.0),
        })
        .collect();

    let excluded_by_category: Vec<ExclusionCategorySummary> = excl_cat_counts
        .into_iter()
        .map(|(category, count)| {
            let reasons = excl_cat_reasons
                .remove(&category)
                .map(|s| s.into_iter().collect())
                .unwrap_or_default();
            ExclusionCategorySummary {
                category,
                count,
                reasons,
            }
        })
        .collect();

    let templates = if wbs_templates.is_empty() {
        default_wbs_templates()
    } else {
        wbs_templates.to_vec()
    };

    let corpus_joined = signal_corpus.join(" ");
    let mut proposed_wbs: Vec<ProposedWbsMatch> = templates
        .into_iter()
        .map(|tpl| {
            let mut matched: BTreeSet<String> = BTreeSet::new();
            for kw in &tpl.facility_keywords {
                let k = norm_upper(kw);
                if !k.is_empty() && corpus_joined.contains(&k) {
                    matched.insert(k);
                }
            }
            let total_kw = tpl.facility_keywords.len().max(1) as f64;
            let raw_score = (matched.len() as f64 / total_kw) * 100.0;
            let match_score = if matched.is_empty() {
                10.0
            } else {
                round1((25.0 + raw_score * 0.75).min(100.0))
            };

            let root_code = root_prefix_for_template(&tpl.code).to_owned();
            let mut levels: Vec<ProposedWbsNode> = vec![ProposedWbsNode {
                code: root_code.clone(),
                name: format!("{} — Construction Scope", tpl.name),
                level: 2,
                parent: None,
                element_count: parent_count,
            }];

            for (area_name, &a_count) in &area_counts {
                let a_code = format!("{root_code}.{}", short_code_token(area_name, 8));
                levels.push(ProposedWbsNode {
                    code: a_code.clone(),
                    name: area_name.clone(),
                    level: 3,
                    parent: Some(root_code.clone()),
                    element_count: a_count,
                });
                for ((a_key, d_key), &ad_count) in &area_disc_counts {
                    if a_key == area_name {
                        let d_code = format!("{a_code}.{}", short_code_token(d_key, 6));
                        levels.push(ProposedWbsNode {
                            code: d_code,
                            name: format!("{area_name} — {d_key}"),
                            level: 4,
                            parent: Some(a_code.clone()),
                            element_count: ad_count,
                        });
                    }
                }
            }

            ProposedWbsMatch {
                template_code: tpl.code,
                template_name: tpl.name,
                match_score,
                matched_signals: matched.into_iter().collect(),
                proposed_levels: levels,
            }
        })
        .collect();

    proposed_wbs.sort_by(|a, b| {
        b.match_score
            .partial_cmp(&a.match_score)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.template_code.cmp(&b.template_code))
    });

    ModelToWbsAuditResult {
        total_model_elements: unique_work_element_count + excluded_element_count,
        work_element_count: unique_work_element_count,
        excluded_element_count,
        by_discipline,
        by_area,
        excluded_by_category,
        excluded_elements: excluded_records,
        reconciliation: Reconciliation100Rule {
            parent_count,
            parent_count_source: if expected_parent_count.is_some() {
                "expected_scope"
            } else {
                "observed_elements"
            }
            .into(),
            unique_work_element_count,
            work_element_delta,
            duplicate_element_count,
            duplicate_element_ids,
            sum_children_by_area,
            sum_children_by_discipline,
            area_delta,
            discipline_delta,
            discipline_delta_by_area,
            passed,
            unassigned_element_ids,
            unassigned_area_ids,
            unassigned_discipline_ids,
        },
        proposed_wbs,
    }
}

// ---------------------------------------------------------------------------
// Feature 2: Schedule Input Completeness Check (evaluate_schedule_completeness)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContractMilestonesEvidence {
    #[serde(default)]
    pub milestone_count: u64,
    #[serde(default)]
    pub has_contract_dates: bool,
    #[serde(default)]
    pub has_scope_baseline: bool,
    #[serde(default)]
    pub constrained_milestone_count: u64,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MdrVendorDataEvidence {
    #[serde(default)]
    pub mdr_deliverable_count: u64,
    #[serde(default)]
    pub vendor_data_count: u64,
    #[serde(default)]
    pub has_engineering_register: bool,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BoqMtoQuantitiesEvidence {
    #[serde(default)]
    pub quantity_activity_count: u64,
    #[serde(default)]
    pub norm_linked_activity_count: u64,
    #[serde(default)]
    pub has_productivity_norms: bool,
    #[serde(default)]
    pub boq_item_count: u64,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VendorLeadTimesEvidence {
    #[serde(default)]
    pub procurement_activity_count: u64,
    #[serde(default)]
    pub long_lead_count: u64,
    #[serde(default)]
    pub has_vendor_durations: bool,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecutionPlanEvidence {
    #[serde(default)]
    pub execution_stage_count: u64,
    #[serde(default)]
    pub stages_present: Vec<String>,
    #[serde(default)]
    pub logic_link_count: u64,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommissioningSystemsEvidence {
    #[serde(default)]
    pub commissioning_activity_count: u64,
    #[serde(default)]
    pub distinct_system_count: u64,
    #[serde(default)]
    pub has_system_breakdown: bool,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleCompletenessInput {
    #[serde(default)]
    pub has_3d_model: bool,
    #[serde(default)]
    pub model_element_count: u64,
    #[serde(default)]
    pub activity_count: u64,
    #[serde(default)]
    pub linked_3d_activity_count: u64,
    #[serde(default)]
    pub model_baseline_pct_override: Option<f64>,
    #[serde(default)]
    pub contract_milestones: ContractMilestonesEvidence,
    #[serde(default)]
    pub mdr_vendor_data: MdrVendorDataEvidence,
    #[serde(default)]
    pub boq_mto_quantities: BoqMtoQuantitiesEvidence,
    #[serde(default)]
    pub vendor_lead_times: VendorLeadTimesEvidence,
    #[serde(default)]
    pub execution_plan: ExecutionPlanEvidence,
    #[serde(default)]
    pub commissioning_systems: CommissioningSystemsEvidence,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CompletenessStatus {
    Present,
    Partial,
    Missing,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompletenessInputAssessment {
    pub key: String,
    pub label: String,
    pub status: CompletenessStatus,
    pub weight_pct: f64,
    pub earned_pct: f64,
    pub evidence_counts: BTreeMap<String, u64>,
    pub sub_checks: BTreeMap<String, CompletenessStatus>,
    pub summary: String,
    pub rulebook_suggestions: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleCompletenessResult {
    /// Tunable heuristic weight of a verified 3D model (default 55.0%).
    pub model_baseline_pct: f64,
    /// True only when real 3D model evidence (`has3dModel && modelElementCount > 0`) is present.
    pub model_evidence_verified: bool,
    /// Heuristic baseline points actually applied (`modelBaselinePct` when verified, else `0.0`).
    pub model_baseline_applied_pct: f64,
    /// Score from the 6 evidence statuses. The weighting gives half credit to partial inputs.
    pub checked_inputs_pct: f64,
    /// Composite score (`modelBaselineAppliedPct + sum(earnedPct)`): `0%` when all evidence is missing,
    /// `55%` when only a verified 3D model is present, `100%` when model + all 6 inputs are present.
    pub score_pct: f64,
    pub present_count: usize,
    pub partial_count: usize,
    pub missing_count: usize,
    pub readiness_band: String,
    pub assumptions: Vec<TunableAssumption>,
    pub inputs: Vec<CompletenessInputAssessment>,
}

fn score_status(status: &CompletenessStatus, weight: f64) -> f64 {
    match status {
        CompletenessStatus::Present => weight,
        CompletenessStatus::Partial => weight * 0.5,
        CompletenessStatus::Missing => 0.0,
    }
}

/// Evaluates a schedule across the 6 required EPCC/offshore control inputs, separating actual
/// checked inputs from tunable heuristic 3D-model baseline assumptions.
pub fn evaluate_schedule_completeness(
    input: &ScheduleCompletenessInput,
) -> ScheduleCompletenessResult {
    let (model_baseline_pct, baseline_source) = match input.model_baseline_pct_override {
        Some(v) if v.is_finite() => (round1(v.clamp(0.0, 80.0)), "user_override"),
        _ => (55.0, "tunable_default"),
    };
    let per_input_weight = (100.0 - model_baseline_pct) / 6.0;
    let model_evidence_verified = input.has_3d_model && input.model_element_count > 0;
    let model_baseline_applied_pct = if model_evidence_verified {
        model_baseline_pct
    } else {
        0.0
    };

    let assumptions = vec![TunableAssumption {
        key: "model_baseline_pct".into(),
        label: "3D Model Baseline Scope Heuristic".into(),
        value: model_baseline_pct,
        unit: "%".into(),
        source_kind: baseline_source.into(),
        note: "Estimated scope weight applied only when model evidence is present. This weight does not measure verified schedule inputs.".into(),
    }];

    // 1. Contract scope vs milestones (evaluated separately; BOTH required for Present)
    let cm = &input.contract_milestones;
    let scope_sub = if cm.has_scope_baseline {
        CompletenessStatus::Present
    } else {
        CompletenessStatus::Missing
    };
    let milestone_sub = if cm.milestone_count >= 2 && cm.has_contract_dates {
        CompletenessStatus::Present
    } else if cm.milestone_count >= 1
        || cm.has_contract_dates
        || cm.constrained_milestone_count >= 1
    {
        CompletenessStatus::Partial
    } else {
        CompletenessStatus::Missing
    };
    let cm_status = if scope_sub == CompletenessStatus::Present
        && milestone_sub == CompletenessStatus::Present
    {
        CompletenessStatus::Present
    } else if scope_sub != CompletenessStatus::Missing
        || milestone_sub != CompletenessStatus::Missing
    {
        CompletenessStatus::Partial
    } else {
        CompletenessStatus::Missing
    };
    let mut cm_counts = BTreeMap::new();
    cm_counts.insert("milestoneCount".into(), cm.milestone_count);
    cm_counts.insert(
        "constrainedMilestoneCount".into(),
        cm.constrained_milestone_count,
    );
    let mut cm_subs = BTreeMap::new();
    cm_subs.insert("contractScope".into(), scope_sub.clone());
    cm_subs.insert("contractMilestones".into(), milestone_sub.clone());
    let mut cm_suggestions = Vec::new();
    if scope_sub != CompletenessStatus::Present {
        cm_suggestions.push(
            "Establish and freeze the contractual scope baseline before locking schedule dates."
                .into(),
        );
    }
    if milestone_sub != CompletenessStatus::Present {
        cm_suggestions.push(
            "Apply WBS template EPCC-WBS-PLT or EPCC-WBS-FPU Level-1 contract milestone nodes (Award, Ready for Sail-Away, Mechanical Completion, First Production) with key contract dates.".into(),
        );
    }

    // 2. Engineering MDR vs Vendor Data (evaluated separately; BOTH required for Present)
    let mdr = &input.mdr_vendor_data;
    let mdr_sub = if mdr.mdr_deliverable_count >= 2
        || (mdr.has_engineering_register && mdr.mdr_deliverable_count >= 1)
    {
        CompletenessStatus::Present
    } else if mdr.mdr_deliverable_count >= 1 || mdr.has_engineering_register {
        CompletenessStatus::Partial
    } else {
        CompletenessStatus::Missing
    };
    let vendor_data_sub = if mdr.vendor_data_count >= 1 {
        CompletenessStatus::Present
    } else {
        CompletenessStatus::Missing
    };
    let mdr_status = if mdr_sub == CompletenessStatus::Present
        && vendor_data_sub == CompletenessStatus::Present
    {
        CompletenessStatus::Present
    } else if mdr_sub != CompletenessStatus::Missing
        || vendor_data_sub != CompletenessStatus::Missing
    {
        CompletenessStatus::Partial
    } else {
        CompletenessStatus::Missing
    };
    let mut mdr_counts = BTreeMap::new();
    mdr_counts.insert("mdrDeliverableCount".into(), mdr.mdr_deliverable_count);
    mdr_counts.insert("vendorDataCount".into(), mdr.vendor_data_count);
    let mut mdr_subs = BTreeMap::new();
    mdr_subs.insert("mdrDeliverables".into(), mdr_sub.clone());
    mdr_subs.insert("vendorData".into(), vendor_data_sub.clone());
    let mut mdr_suggestions = Vec::new();
    if mdr_sub != CompletenessStatus::Present {
        mdr_suggestions.push(
            "Insert engineering deliverable (MDR) fragnets from SOLV-EPCC-RB and apply EPCC-CREDIT engineering document credit rules (IFR/IFA/IFC/AFC).".into(),
        );
    }
    if vendor_data_sub != CompletenessStatus::Present {
        mdr_suggestions.push(
            "Add vendor data (VDR / certified supplier drawings) deliverables and tie them to IFC drawing release before fabrication starts.".into(),
        );
    }

    // 3. BOQ / MTO quantities & productivity norms
    let boq = &input.boq_mto_quantities;
    let qty_sub = if boq.quantity_activity_count >= 3 || boq.boq_item_count >= 3 {
        CompletenessStatus::Present
    } else if boq.quantity_activity_count >= 1 || boq.boq_item_count >= 1 {
        CompletenessStatus::Partial
    } else {
        CompletenessStatus::Missing
    };
    let norm_sub = if boq.norm_linked_activity_count >= 1 && boq.has_productivity_norms {
        CompletenessStatus::Present
    } else if boq.norm_linked_activity_count >= 1 || boq.has_productivity_norms {
        CompletenessStatus::Partial
    } else {
        CompletenessStatus::Missing
    };
    let boq_status = if qty_sub == CompletenessStatus::Present
        && norm_sub == CompletenessStatus::Present
    {
        CompletenessStatus::Present
    } else if qty_sub != CompletenessStatus::Missing || norm_sub != CompletenessStatus::Missing {
        CompletenessStatus::Partial
    } else {
        CompletenessStatus::Missing
    };
    let mut boq_counts = BTreeMap::new();
    boq_counts.insert("quantityActivityCount".into(), boq.quantity_activity_count);
    boq_counts.insert(
        "normLinkedActivityCount".into(),
        boq.norm_linked_activity_count,
    );
    boq_counts.insert("boqItemCount".into(), boq.boq_item_count);
    let mut boq_subs = BTreeMap::new();
    boq_subs.insert("boqQuantities".into(), qty_sub);
    boq_subs.insert("productivityNorms".into(), norm_sub);
    let boq_suggestions = match boq_status {
        CompletenessStatus::Present => vec![],
        _ => vec![
            "Load EPCC-PROD productivity norms (WELD_CRW, PILE_SPD, and tunable discipline norms) via F48 Reference Books.".into(),
            "Populate BOQ/MTO quantities on work packages and recalculate quantity-driven durations.".into(),
        ],
    };

    // 4. Vendor lead times & long-lead procurement
    let vlt = &input.vendor_lead_times;
    let vlt_status = if (vlt.procurement_activity_count >= 2 || vlt.long_lead_count >= 2)
        && vlt.has_vendor_durations
    {
        CompletenessStatus::Present
    } else if vlt.procurement_activity_count >= 1
        || vlt.long_lead_count >= 1
        || vlt.has_vendor_durations
    {
        CompletenessStatus::Partial
    } else {
        CompletenessStatus::Missing
    };
    let mut vlt_counts = BTreeMap::new();
    vlt_counts.insert(
        "procurementActivityCount".into(),
        vlt.procurement_activity_count,
    );
    vlt_counts.insert("longLeadCount".into(), vlt.long_lead_count);
    let mut vlt_subs = BTreeMap::new();
    vlt_subs.insert("vendorLeadTimes".into(), vlt_status.clone());
    let vlt_suggestions = match vlt_status {
        CompletenessStatus::Present => vec![],
        _ => vec![
            "Insert procurement & long-lead equipment fragnets (RFQ -> PO -> Manufacturing -> FAT -> Delivery) and apply EPCC-CREDIT procurement weight rules.".into(),
            "Tie vendor delivery milestones into site/yard installation predecessors so procurement drives early starts.".into(),
        ],
    };

    // 5. Execution plan sequence
    let ep = &input.execution_plan;
    let named_stages: HashSet<String> = ep
        .stages_present
        .iter()
        .map(|stage| norm_lower(stage))
        .filter(|stage| !stage.is_empty())
        .collect();
    let stage_count = ep.execution_stage_count.max(named_stages.len() as u64);
    let ep_status = if stage_count >= 3 && ep.logic_link_count >= 3 {
        CompletenessStatus::Present
    } else if stage_count >= 1 || ep.logic_link_count >= 1 {
        CompletenessStatus::Partial
    } else {
        CompletenessStatus::Missing
    };
    let mut ep_counts = BTreeMap::new();
    ep_counts.insert("executionStageCount".into(), stage_count);
    ep_counts.insert("logicLinkCount".into(), ep.logic_link_count);
    let mut ep_subs = BTreeMap::new();
    ep_subs.insert("executionSequence".into(), ep_status.clone());
    let ep_suggestions = match ep_status {
        CompletenessStatus::Present => vec![],
        _ => vec![
            "Insert execution-sequence fragnets (fabrication, heavy lifting, load-out, tow, offshore/marine installation) from SOLV-EPCC-RB.".into(),
            "Verify structural support precedes equipment and piping erection with explicit FS/SS logic links.".into(),
        ],
    };

    // 6. Commissioning systems breakdown
    let cs = &input.commissioning_systems;
    let cs_status = if cs.commissioning_activity_count >= 2
        && (cs.distinct_system_count >= 2 || cs.has_system_breakdown)
    {
        CompletenessStatus::Present
    } else if cs.commissioning_activity_count >= 1
        || cs.distinct_system_count >= 1
        || cs.has_system_breakdown
    {
        CompletenessStatus::Partial
    } else {
        CompletenessStatus::Missing
    };
    let mut cs_counts = BTreeMap::new();
    cs_counts.insert(
        "commissioningActivityCount".into(),
        cs.commissioning_activity_count,
    );
    cs_counts.insert("distinctSystemCount".into(), cs.distinct_system_count);
    let mut cs_subs = BTreeMap::new();
    cs_subs.insert("commissioningSystems".into(), cs_status.clone());
    let cs_suggestions = match cs_status {
        CompletenessStatus::Present => vec![],
        _ => vec![
            "Add a system-based commissioning WBS branch (separate from area/deck construction) using EPCC-WBS-FPU or EPCC-WBS-PLT.".into(),
            "Assign commissioning system codes and pre-commissioning / handover credit rules (EPCC-CREDIT) for area-to-system turnover.".into(),
        ],
    };

    let items = vec![
        CompletenessInputAssessment {
            key: "contract_milestones".into(),
            label: "Contract Scope, Key Dates & Milestones".into(),
            earned_pct: round2(score_status(&cm_status, per_input_weight)),
            status: cm_status,
            weight_pct: per_input_weight,
            evidence_counts: cm_counts,
            sub_checks: cm_subs,
            summary: format!(
                "{} contract milestone(s), {} constrained; scope baseline {}.",
                cm.milestone_count,
                cm.constrained_milestone_count,
                if cm.has_scope_baseline {
                    "present"
                } else {
                    "missing"
                }
            ),
            rulebook_suggestions: cm_suggestions,
        },
        CompletenessInputAssessment {
            key: "mdr_vendor_data".into(),
            label: "Engineering Document Register (MDR) & Vendor Data".into(),
            earned_pct: round2(score_status(&mdr_status, per_input_weight)),
            status: mdr_status,
            weight_pct: per_input_weight,
            evidence_counts: mdr_counts,
            sub_checks: mdr_subs,
            summary: format!(
                "{} MDR engineering deliverable(s), {} vendor data item(s).",
                mdr.mdr_deliverable_count, mdr.vendor_data_count
            ),
            rulebook_suggestions: mdr_suggestions,
        },
        CompletenessInputAssessment {
            key: "boq_mto_quantities".into(),
            label: "BOQ / MTO Quantities & Productivity Norms".into(),
            earned_pct: round2(score_status(&boq_status, per_input_weight)),
            status: boq_status,
            weight_pct: per_input_weight,
            evidence_counts: boq_counts,
            sub_checks: boq_subs,
            summary: format!(
                "{} quantity-driven activities, {} linked to productivity norms.",
                boq.quantity_activity_count, boq.norm_linked_activity_count
            ),
            rulebook_suggestions: boq_suggestions,
        },
        CompletenessInputAssessment {
            key: "vendor_lead_times".into(),
            label: "Long-Lead Procurement & Vendor Lead Times".into(),
            earned_pct: round2(score_status(&vlt_status, per_input_weight)),
            status: vlt_status,
            weight_pct: per_input_weight,
            evidence_counts: vlt_counts,
            sub_checks: vlt_subs,
            summary: format!(
                "{} procurement activities, {} long-lead item(s).",
                vlt.procurement_activity_count, vlt.long_lead_count
            ),
            rulebook_suggestions: vlt_suggestions,
        },
        CompletenessInputAssessment {
            key: "execution_plan".into(),
            label: "Execution Sequence (Fabrication, Lift, Load-Out, Marine/Yard)".into(),
            earned_pct: round2(score_status(&ep_status, per_input_weight)),
            status: ep_status,
            weight_pct: per_input_weight,
            evidence_counts: ep_counts,
            sub_checks: ep_subs,
            summary: format!(
                "{} execution stage(s), {} logic link(s).",
                stage_count, ep.logic_link_count
            ),
            rulebook_suggestions: ep_suggestions,
        },
        CompletenessInputAssessment {
            key: "commissioning_systems".into(),
            label: "System-Based Commissioning Breakdown".into(),
            earned_pct: round2(score_status(&cs_status, per_input_weight)),
            status: cs_status,
            weight_pct: per_input_weight,
            evidence_counts: cs_counts,
            sub_checks: cs_subs,
            summary: format!(
                "{} commissioning activities across {} system(s).",
                cs.commissioning_activity_count, cs.distinct_system_count
            ),
            rulebook_suggestions: cs_suggestions,
        },
    ];

    let present_count = items
        .iter()
        .filter(|i| i.status == CompletenessStatus::Present)
        .count();
    let partial_count = items
        .iter()
        .filter(|i| i.status == CompletenessStatus::Partial)
        .count();
    let missing_count = items
        .iter()
        .filter(|i| i.status == CompletenessStatus::Missing)
        .count();

    let evidence_points = present_count as f64 + 0.5 * partial_count as f64;
    let checked_inputs_pct = round1(evidence_points / 6.0 * 100.0);
    let score_pct = round1(model_baseline_applied_pct + evidence_points * per_input_weight);

    let readiness_band = if !model_evidence_verified && present_count == 0 && partial_count == 0 {
        "unverified_missing_evidence"
    } else if !model_evidence_verified {
        "no_model_partial_controls"
    } else if present_count == items.len() {
        "execution_grade"
    } else if checked_inputs_pct >= 80.0 {
        "controls_ready"
    } else if checked_inputs_pct > 0.0 {
        "partial_controls"
    } else {
        "model_only"
    }
    .to_owned();

    ScheduleCompletenessResult {
        model_baseline_pct,
        model_evidence_verified,
        model_baseline_applied_pct,
        checked_inputs_pct,
        score_pct,
        present_count,
        partial_count,
        missing_count,
        readiness_band,
        assumptions,
        inputs: items,
    }
}

// ---------------------------------------------------------------------------
// Feature 3: Automatic 3D Element-to-Activity Linking
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkableElementInput {
    pub id: String,
    #[serde(default)]
    pub binding_key: Option<String>,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub area_module: Option<String>,
    #[serde(default)]
    pub deck: Option<String>,
    #[serde(default)]
    pub discipline: Option<String>,
    #[serde(default)]
    pub component: Option<String>,
    #[serde(default)]
    pub ifc_class: Option<String>,
    #[serde(default)]
    pub excluded: Option<bool>,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkableActivityInput {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub wbs_code: Option<String>,
    #[serde(default)]
    pub element_id: Option<String>,
    #[serde(default)]
    pub element_ids: Vec<String>,
    #[serde(default)]
    pub binding_key: Option<String>,
    #[serde(default)]
    pub area_module: Option<String>,
    #[serde(default)]
    pub deck: Option<String>,
    #[serde(default)]
    pub discipline: Option<String>,
    #[serde(default)]
    pub component: Option<String>,
    #[serde(default)]
    pub phase_kind: Option<String>,
    #[serde(default)]
    pub is_physical: Option<bool>,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExistingLinkInput {
    pub element_id: String,
    pub activity_id: String,
    #[serde(default)]
    pub source: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BindingPatternInput {
    pub template_id: String,
    pub pattern: String,
    #[serde(default)]
    pub example: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoLinkRecord {
    pub element_id: String,
    pub activity_id: String,
    pub method: String,
    pub confidence: f64,
    pub is_heuristic: bool,
    pub matched_pattern: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AmbiguousLinkCandidate {
    pub element_id: String,
    pub method: String,
    pub top_score: f64,
    pub candidate_activity_ids: Vec<String>,
    pub reason: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UnmatchedElement {
    pub element_id: String,
    pub name: Option<String>,
    pub area_module: Option<String>,
    pub discipline: Option<String>,
    pub reason: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UnmatchedActivity {
    pub activity_id: String,
    pub name: String,
    pub wbs_code: Option<String>,
    pub phase_kind: Option<String>,
    pub reason: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoLinkResult {
    pub links: Vec<AutoLinkRecord>,
    pub ambiguous_links: Vec<AmbiguousLinkCandidate>,
    pub total_work_elements: usize,
    pub excluded_elements_skipped: usize,
    pub linked_elements_count: usize,
    pub linked_elements_pct: f64,
    pub total_physical_activities: usize,
    pub linked_activities_count: usize,
    pub linked_activities_pct: f64,
    pub method_counts: BTreeMap<String, usize>,
    pub unmatched_elements: Vec<UnmatchedElement>,
    pub unmatched_activities: Vec<UnmatchedActivity>,
}

fn default_binding_patterns() -> Vec<BindingPatternInput> {
    vec![
        BindingPatternInput {
            template_id: "EPCC-WBS-FPU".into(),
            pattern: "FPU-<mod>-<deck>-<disc>-<nnnn>".into(),
            example: Some("FPU-PL-D2-PIP-0140".into()),
        },
        BindingPatternInput {
            template_id: "EPCC-WBS-SPH".into(),
            pattern: "<area>-<disc>-<comp>-<nnnn>".into(),
            example: Some("SP-101A-EQUIP-SHELL-0001".into()),
        },
        BindingPatternInput {
            template_id: "EPCC-WBS-PLT".into(),
            pattern: "<platform>-<deck>-<disc>-<nnnn>".into(),
            example: Some("PX-MEZZ-PIP-0001".into()),
        },
        BindingPatternInput {
            template_id: "EPCC-WBS-JET".into(),
            pattern: "<facility>-<axis>-<element>".into(),
            example: Some("C-MJ-19-PIL".into()),
        },
    ]
}

fn strip_trailing_serial(key_upper: &str) -> String {
    let parts: Vec<&str> = key_upper.split('-').collect();
    if parts.len() >= 3
        && let Some(last) = parts.last()
        && last.len() >= 3
        && last.chars().all(|c| c.is_ascii_digit())
    {
        return parts[..parts.len() - 1].join("-");
    }
    key_upper.to_owned()
}

fn detect_binding_pattern(
    key_upper: &str,
    patterns: &[BindingPatternInput],
) -> Option<(String, String)> {
    let parts: Vec<&str> = key_upper.split('-').filter(|p| !p.is_empty()).collect();
    if parts.len() < 3 {
        return None;
    }
    let last_is_digits = parts
        .last()
        .is_some_and(|p| p.len() >= 3 && p.chars().all(|c| c.is_ascii_digit()));

    if parts[0] == "FPU" && parts.len() >= 5 && last_is_digits {
        let tid = patterns
            .iter()
            .find(|p| p.template_id == "EPCC-WBS-FPU")
            .map(|p| p.pattern.clone())
            .unwrap_or_else(|| "FPU-<mod>-<deck>-<disc>-<nnnn>".into());
        return Some(("EPCC-WBS-FPU".into(), tid));
    }
    if parts.len() >= 4 && last_is_digits {
        if (parts[0].starts_with("PX") || parts[0].starts_with("PY") || parts[0] == "PXY")
            && parts.len() == 4
        {
            let tid = patterns
                .iter()
                .find(|p| p.template_id == "EPCC-WBS-PLT")
                .map(|p| p.pattern.clone())
                .unwrap_or_else(|| "<platform>-<deck>-<disc>-<nnnn>".into());
            return Some(("EPCC-WBS-PLT".into(), tid));
        }
        let tid = patterns
            .iter()
            .find(|p| p.template_id == "EPCC-WBS-SPH")
            .map(|p| p.pattern.clone())
            .unwrap_or_else(|| "<area>-<disc>-<comp>-<nnnn>".into());
        return Some(("EPCC-WBS-SPH".into(), tid));
    }
    if parts.len() >= 3 && !last_is_digits {
        let has_axis_num = parts
            .iter()
            .any(|p| p.chars().all(|c| c.is_ascii_digit()) || p.starts_with("AX"));
        if has_axis_num {
            let tid = patterns
                .iter()
                .find(|p| p.template_id == "EPCC-WBS-JET")
                .map(|p| p.pattern.clone())
                .unwrap_or_else(|| "<facility>-<axis>-<element>".into());
            return Some(("EPCC-WBS-JET".into(), tid));
        }
    }
    None
}

fn disc_aliases(raw: &str) -> Vec<&'static str> {
    let u = norm_upper(raw);
    if u.contains("PIP") {
        vec!["PIP", "PIPING", "PIPE"]
    } else if u.contains("STR") || u.contains("STEEL") {
        vec!["STR", "STRUCT", "STRUCTURE", "STEEL"]
    } else if u.contains("CIV") || u.contains("PIL") || u.contains("CONC") {
        vec!["CIV", "CIVIL", "PIL", "PILE", "CONC"]
    } else if u.contains("EQ") || u.contains("MECH") {
        vec!["EQ", "EQUIP", "EQUIPMENT", "MECH"]
    } else if u.contains("EL") {
        vec!["EL", "ELEC", "ELECTRICAL"]
    } else if u.contains("INS") || u.contains("IC") {
        vec!["INS", "INST", "INSTRUMENT", "INSTRUMENTATION"]
    } else {
        vec![]
    }
}

fn is_activity_physical(act: &LinkableActivityInput) -> bool {
    if let Some(flag) = act.is_physical {
        return flag;
    }
    !matches!(
        act.phase_kind.as_deref().map(norm_lower).as_deref(),
        Some("engineering" | "procurement" | "management" | "milestone" | "admin")
    )
}

/// Automatically links non-excluded 3D elements to schedule activities using a 4-tier priority chain.
/// Ambiguous heuristic matches (ties/multiple candidates in `binding_pattern` or `structured_tokens`)
/// are NOT silently bound — they are returned in `ambiguous_links` and `unmatched_elements` for review.
pub fn auto_link_elements_to_activities(
    elements: &[LinkableElementInput],
    activities: &[LinkableActivityInput],
    existing_links: &[ExistingLinkInput],
    binding_patterns: &[BindingPatternInput],
) -> AutoLinkResult {
    let patterns = if binding_patterns.is_empty() {
        default_binding_patterns()
    } else {
        binding_patterns.to_vec()
    };

    let act_ids: HashSet<String> = activities.iter().map(|a| a.id.trim().to_owned()).collect();

    // Index Priority 1: existing explicit links
    let mut existing_by_el: HashMap<String, BTreeSet<String>> = HashMap::new();
    for lk in existing_links {
        let el_id = lk.element_id.trim().to_owned();
        let act_id = lk.activity_id.trim().to_owned();
        if !el_id.is_empty() && act_ids.contains(&act_id) {
            existing_by_el.entry(el_id).or_default().insert(act_id);
        }
    }

    // Index Priority 2: exact elementId / udf_3d_element_id / element_ids on activities
    let mut exact_udf_by_el: HashMap<String, BTreeSet<String>> = HashMap::new();
    for act in activities {
        if let Some(ref eid) = act.element_id {
            let k = norm_upper(eid);
            if !k.is_empty() {
                exact_udf_by_el.entry(k).or_default().insert(act.id.clone());
            }
        }
        for eid in &act.element_ids {
            let k = norm_upper(eid);
            if !k.is_empty() {
                exact_udf_by_el.entry(k).or_default().insert(act.id.clone());
            }
        }
    }

    // Index Priority 3: activity binding keys (exact and prefix without serial) — collect ALL matches
    let mut act_binding_exact: HashMap<String, BTreeSet<String>> = HashMap::new();
    let mut act_binding_prefix: HashMap<String, BTreeSet<String>> = HashMap::new();
    for act in activities.iter().filter(|act| is_activity_physical(act)) {
        if let Some(ref bk) = act.binding_key {
            let u = norm_upper(bk);
            if !u.is_empty() {
                act_binding_exact
                    .entry(u.clone())
                    .or_default()
                    .insert(act.id.clone());
                let pref = strip_trailing_serial(&u);
                act_binding_prefix
                    .entry(pref)
                    .or_default()
                    .insert(act.id.clone());
            }
        }
    }

    // Precompute activity token sets for Priority 4
    let act_tokens: Vec<(&LinkableActivityInput, HashSet<String>)> = activities
        .iter()
        .map(|a| {
            let mut toks = HashSet::new();
            for t in tokenize_upper(&a.name) {
                toks.insert(t);
            }
            if let Some(ref w) = a.wbs_code {
                for t in tokenize_upper(w) {
                    toks.insert(t);
                }
            }
            if let Some(ref bk) = a.binding_key {
                for t in tokenize_upper(bk) {
                    toks.insert(t);
                }
            }
            if let Some(ref am) = a.area_module {
                for t in tokenize_upper(am) {
                    toks.insert(t);
                }
            }
            if let Some(ref dk) = a.deck {
                for t in tokenize_upper(dk) {
                    toks.insert(t);
                }
            }
            if let Some(ref dc) = a.discipline {
                for t in tokenize_upper(dc) {
                    toks.insert(t);
                }
                for al in disc_aliases(dc) {
                    toks.insert(al.to_owned());
                }
            }
            if let Some(ref cp) = a.component {
                for t in tokenize_upper(cp) {
                    toks.insert(t);
                }
            }
            (a, toks)
        })
        .collect();

    let mut sorted_elements: Vec<&LinkableElementInput> = elements.iter().collect();
    sorted_elements.sort_by(|a, b| a.id.cmp(&b.id));

    let mut links: Vec<AutoLinkRecord> = Vec::new();
    let mut ambiguous_links: Vec<AmbiguousLinkCandidate> = Vec::new();
    let mut unmatched_elements: Vec<UnmatchedElement> = Vec::new();
    let mut method_counts: BTreeMap<String, usize> = BTreeMap::new();
    let mut linked_activity_set: HashSet<String> = HashSet::new();

    let mut total_work_elements: usize = 0;
    let mut excluded_elements_skipped: usize = 0;

    for el in sorted_elements {
        if el.excluded.unwrap_or(false) {
            excluded_elements_skipped += 1;
            continue;
        }
        total_work_elements += 1;
        let el_id = el.id.trim().to_owned();
        let el_id_upper = norm_upper(&el_id);

        // Priority 1: Existing explicit link
        if let Some(cands) = existing_by_el.get(&el_id)
            && let Some(act_id) = cands.first()
        {
            if cands.len() > 1 {
                let reason = "Conflicting saved links. Select the intended activity.".to_owned();
                ambiguous_links.push(AmbiguousLinkCandidate {
                    element_id: el_id.clone(),
                    method: "existing_explicit".into(),
                    top_score: 1.0,
                    candidate_activity_ids: cands.iter().cloned().collect(),
                    reason: reason.clone(),
                });
                unmatched_elements.push(UnmatchedElement {
                    element_id: el_id,
                    name: el.name.clone(),
                    area_module: el.area_module.clone(),
                    discipline: el.discipline.clone(),
                    reason,
                });
                continue;
            }
            *method_counts.entry("existing_explicit".into()).or_insert(0) += 1;
            linked_activity_set.insert(act_id.clone());
            links.push(AutoLinkRecord {
                element_id: el_id,
                activity_id: act_id.clone(),
                method: "existing_explicit".into(),
                confidence: 1.0,
                is_heuristic: false,
                matched_pattern: None,
            });
            continue;
        }

        // Priority 2: Exact elementId / udf_3d_element_id / element_ids match
        if let Some(cands) = exact_udf_by_el.get(&el_id_upper) {
            if cands.len() == 1
                && let Some(act_id) = cands.first()
            {
                let act_id = act_id.clone();
                *method_counts.entry("exact_element_id".into()).or_insert(0) += 1;
                linked_activity_set.insert(act_id.clone());
                links.push(AutoLinkRecord {
                    element_id: el_id,
                    activity_id: act_id,
                    method: "exact_element_id".into(),
                    confidence: 0.98,
                    is_heuristic: false,
                    matched_pattern: None,
                });
                continue;
            } else if cands.len() > 1 {
                let reason = format!(
                    "Ambiguous exact_element_id: {} activities claim this element; manual review required.",
                    cands.len()
                );
                ambiguous_links.push(AmbiguousLinkCandidate {
                    element_id: el_id.clone(),
                    method: "exact_element_id".into(),
                    top_score: 0.98,
                    candidate_activity_ids: cands.iter().cloned().collect(),
                    reason: reason.clone(),
                });
                unmatched_elements.push(UnmatchedElement {
                    element_id: el_id,
                    name: el.name.clone(),
                    area_module: el.area_module.clone(),
                    discipline: el.discipline.clone(),
                    reason,
                });
                continue;
            }
        }

        // Priority 3: Rule Book binding-key pattern match (never silently bind when multiple activities match)
        let candidate_key = norm_opt(&el.binding_key)
            .map(|k| norm_upper(&k))
            .unwrap_or_else(|| el_id_upper.clone());
        let candidate_prefix = strip_trailing_serial(&candidate_key);
        let detected_pat = detect_binding_pattern(&candidate_key, &patterns);

        let p3_cands = act_binding_exact
            .get(&candidate_key)
            .or_else(|| act_binding_prefix.get(&candidate_prefix));

        if let Some(cands) = p3_cands {
            if cands.len() == 1
                && let Some(act_id) = cands.first()
            {
                let act_id = act_id.clone();
                *method_counts.entry("binding_pattern".into()).or_insert(0) += 1;
                linked_activity_set.insert(act_id.clone());
                links.push(AutoLinkRecord {
                    element_id: el_id,
                    activity_id: act_id,
                    method: "binding_pattern".into(),
                    confidence: 0.92,
                    is_heuristic: true,
                    matched_pattern: detected_pat.map(|(_, pat)| pat),
                });
                continue;
            } else if cands.len() > 1 {
                let reason = format!(
                    "Ambiguous binding_pattern match across {} activities; left unlinked for review.",
                    cands.len()
                );
                ambiguous_links.push(AmbiguousLinkCandidate {
                    element_id: el_id.clone(),
                    method: "binding_pattern".into(),
                    top_score: 0.92,
                    candidate_activity_ids: cands.iter().cloned().collect(),
                    reason: reason.clone(),
                });
                unmatched_elements.push(UnmatchedElement {
                    element_id: el_id,
                    name: el.name.clone(),
                    area_module: el.area_module.clone(),
                    discipline: el.discipline.clone(),
                    reason,
                });
                continue;
            }
        }

        // Priority 4: Structured area/module + discipline (+ deck/component) token match
        let el_area = norm_opt(&el.area_module);
        let el_deck = norm_opt(&el.deck);
        let el_disc = norm_opt(&el.discipline);
        let el_comp = norm_opt(&el.component);

        let mut scored_cands: Vec<(&LinkableActivityInput, f64)> = Vec::new();
        if el_area.is_some() && el_disc.is_some() {
            let area_toks = tokenize_upper(el_area.as_deref().unwrap_or(""));
            let deck_toks = tokenize_upper(el_deck.as_deref().unwrap_or(""));
            let disc_raw = el_disc.as_deref().unwrap_or("");
            let mut disc_toks: HashSet<String> = tokenize_upper(disc_raw).into_iter().collect();
            for al in disc_aliases(disc_raw) {
                disc_toks.insert(al.to_owned());
            }
            let comp_toks = tokenize_upper(el_comp.as_deref().unwrap_or(""));

            for (act, atoks) in &act_tokens {
                if !is_activity_physical(act) {
                    continue;
                }
                let area_hit = !area_toks.is_empty() && area_toks.iter().all(|t| atoks.contains(t));
                let disc_hit = disc_toks.iter().any(|t| atoks.contains(t));
                if !area_hit || !disc_hit {
                    continue;
                }
                let mut score: f64 = 0.75;
                if !deck_toks.is_empty() && deck_toks.iter().all(|t| atoks.contains(t)) {
                    score += 0.05;
                }
                if !comp_toks.is_empty() && comp_toks.iter().any(|t| atoks.contains(t)) {
                    score += 0.06;
                }
                scored_cands.push((act, round2(score)));
            }
        }

        if !scored_cands.is_empty() {
            let max_score = scored_cands
                .iter()
                .map(|(_, s)| *s)
                .fold(f64::NEG_INFINITY, f64::max);
            let mut top_cands: Vec<&LinkableActivityInput> = scored_cands
                .iter()
                .filter(|(_, s)| (max_score - *s).abs() <= 0.02)
                .map(|(a, _)| *a)
                .collect();
            top_cands.sort_by(|a, b| a.id.cmp(&b.id));

            if top_cands.len() == 1 {
                let act = top_cands[0];
                *method_counts.entry("structured_tokens".into()).or_insert(0) += 1;
                linked_activity_set.insert(act.id.clone());
                links.push(AutoLinkRecord {
                    element_id: el_id,
                    activity_id: act.id.clone(),
                    method: "structured_tokens".into(),
                    confidence: max_score,
                    is_heuristic: true,
                    matched_pattern: None,
                });
            } else {
                let reason = format!(
                    "Ambiguous structured_tokens heuristic ({} activities tied near score {:.2}); left unlinked for review.",
                    top_cands.len(),
                    max_score
                );
                ambiguous_links.push(AmbiguousLinkCandidate {
                    element_id: el_id.clone(),
                    method: "structured_tokens".into(),
                    top_score: max_score,
                    candidate_activity_ids: top_cands.iter().map(|a| a.id.clone()).collect(),
                    reason: reason.clone(),
                });
                unmatched_elements.push(UnmatchedElement {
                    element_id: el_id,
                    name: el.name.clone(),
                    area_module: el.area_module.clone(),
                    discipline: el.discipline.clone(),
                    reason,
                });
            }
        } else {
            unmatched_elements.push(UnmatchedElement {
                element_id: el_id,
                name: el.name.clone(),
                area_module: el.area_module.clone(),
                discipline: el.discipline.clone(),
                reason: "No explicit link, UDF ID, binding key, or area+discipline activity match."
                    .into(),
            });
        }
    }

    let physical_activities: Vec<&LinkableActivityInput> = activities
        .iter()
        .filter(|a| is_activity_physical(a))
        .collect();
    let total_physical_activities = physical_activities.len();

    let mut unmatched_activities: Vec<UnmatchedActivity> = physical_activities
        .iter()
        .filter(|a| !linked_activity_set.contains(&a.id))
        .map(|a| UnmatchedActivity {
            activity_id: a.id.clone(),
            name: a.name.clone(),
            wbs_code: a.wbs_code.clone(),
            phase_kind: a.phase_kind.clone(),
            reason: "Physical construction/commissioning activity has no linked 3D elements."
                .into(),
        })
        .collect();
    unmatched_activities.sort_by(|a, b| a.activity_id.cmp(&b.activity_id));

    let linked_elements_count = links.len();
    let linked_elements_pct = if total_work_elements > 0 {
        round2((linked_elements_count as f64 / total_work_elements as f64) * 100.0)
    } else {
        0.0
    };
    let linked_physical_count =
        total_physical_activities.saturating_sub(unmatched_activities.len());
    let linked_activities_pct = if total_physical_activities > 0 {
        round2((linked_physical_count as f64 / total_physical_activities as f64) * 100.0)
    } else {
        0.0
    };

    AutoLinkResult {
        links,
        ambiguous_links,
        total_work_elements,
        excluded_elements_skipped,
        linked_elements_count,
        linked_elements_pct,
        total_physical_activities,
        linked_activities_count: linked_physical_count,
        linked_activities_pct,
        method_counts,
        unmatched_elements,
        unmatched_activities,
    }
}

// ---------------------------------------------------------------------------
// Features 4, 5 & 6: 4D Frame State Engine (compute_4d_frame_state)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum OverlayMode {
    Status,
    CriticalPath,
    BaselineVariance,
    McCriticality,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum GroupByMode {
    AreaDeck,
    CommissioningSystem,
}

/// Optional tunable Monte Carlo criticality thresholds (defaults: moderate 10%, floatNotSafe 20%,
/// elevated 25%, hotspot 45%).
#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McThresholdsInput {
    #[serde(default)]
    pub moderate_ci_pct: Option<f64>,
    #[serde(default)]
    pub float_not_safe_ci_pct: Option<f64>,
    #[serde(default)]
    pub elevated_ci_pct: Option<f64>,
    #[serde(default)]
    pub hotspot_ci_pct: Option<f64>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FourDActivityInput {
    pub id: String,
    pub name: String,
    pub early_start: ScheduleDay,
    pub early_finish: ScheduleDay,
    #[serde(default)]
    pub late_start: Option<ScheduleDay>,
    #[serde(default)]
    pub late_finish: Option<ScheduleDay>,
    #[serde(default)]
    pub baseline_start: Option<ScheduleDay>,
    #[serde(default)]
    pub baseline_finish: Option<ScheduleDay>,
    #[serde(default)]
    pub actual_start: Option<ScheduleDay>,
    #[serde(default)]
    pub actual_finish: Option<ScheduleDay>,
    #[serde(default)]
    pub pct_complete: Option<f64>,
    #[serde(default)]
    pub total_float: f64,
    #[serde(default)]
    pub is_critical: Option<bool>,
    #[serde(default)]
    pub criticality_index: Option<f64>,
    #[serde(default)]
    pub area_deck: Option<String>,
    #[serde(default)]
    pub commissioning_system: Option<String>,
    #[serde(default)]
    pub phase_kind: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FourDElementInput {
    pub id: String,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub area_deck: Option<String>,
    #[serde(default)]
    pub commissioning_system: Option<String>,
    #[serde(default)]
    pub discipline: Option<String>,
    #[serde(default)]
    pub excluded: Option<bool>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ElementActivityLinkInput {
    pub element_id: String,
    pub activity_id: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FourDFrameInput {
    pub playback_date: ScheduleDay,
    pub data_date: ScheduleDay,
    #[serde(default)]
    pub activities: Vec<FourDActivityInput>,
    #[serde(default)]
    pub elements: Vec<FourDElementInput>,
    #[serde(default)]
    pub links: Vec<ElementActivityLinkInput>,
    pub overlay_mode: OverlayMode,
    pub group_by: GroupByMode,
    #[serde(default)]
    pub mc_thresholds: Option<McThresholdsInput>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ElementVisualState {
    pub element_id: String,
    pub activity_id: Option<String>,
    pub group_key: String,
    pub status: String,
    pub visual_class: String,
    pub is_critical: bool,
    pub total_float: Option<f64>,
    pub variance_days: Option<f64>,
    pub is_late_red: bool,
    pub criticality_index: Option<f64>,
    pub mc_heat_tier: Option<String>,
    pub float_not_safe: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupFrameSummary {
    pub group_key: String,
    pub group_by: GroupByMode,
    pub total_elements: usize,
    pub linked_elements: usize,
    pub not_started_count: usize,
    pub in_progress_count: usize,
    pub complete_count: usize,
    pub critical_count: usize,
    pub late_red_count: usize,
    pub hotspot_count: usize,
    pub float_not_safe_count: usize,
    pub avg_criticality_index: Option<f64>,
    pub min_variance_days: Option<f64>,
    pub element_ids: Vec<String>,
    pub activity_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrameTotals {
    pub total_elements: usize,
    pub linked_elements: usize,
    pub unlinked_elements: usize,
    pub not_started_count: usize,
    pub in_progress_count: usize,
    pub complete_count: usize,
    pub critical_count: usize,
    pub late_red_count: usize,
    pub hotspot_count: usize,
    pub float_not_safe_count: usize,
    pub overall_pct_complete: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FourDFrameResult {
    pub playback_day: f64,
    pub data_day: f64,
    pub overlay_mode: OverlayMode,
    pub group_by: GroupByMode,
    pub assumptions: Vec<TunableAssumption>,
    pub elements: Vec<ElementVisualState>,
    pub groups: Vec<GroupFrameSummary>,
    pub totals: FrameTotals,
}

fn resolve_threshold(opt: Option<f64>, default: f64) -> (f64, &'static str) {
    match opt {
        Some(v) if v.is_finite() => (round1(v.clamp(0.0, 100.0)), "user_override"),
        _ => (default, "tunable_default"),
    }
}

fn mc_heat_tier_with_thresholds(
    ci: f64,
    moderate: f64,
    elevated: f64,
    hotspot: f64,
) -> &'static str {
    if ci >= hotspot {
        "hotspot"
    } else if ci >= elevated {
        "elevated"
    } else if ci >= moderate {
        "moderate"
    } else {
        "low"
    }
}

/// Computes per-element 4D visual state (status, critical path, baseline variance late-red,
/// Monte Carlo criticality heat + `floatNotSafe`) and grouped summaries (`area_deck` vs
/// `commissioning_system`), returning all tunable CI thresholds in `assumptions`.
pub fn compute_4d_frame_state(input: &FourDFrameInput) -> FourDFrameResult {
    let playback_day = input.playback_date.to_day_f64().unwrap_or(0.0);
    let data_day = input.data_date.to_day_f64().unwrap_or(playback_day);

    let th = input.mc_thresholds.as_ref();
    let (moderate_ci, mod_src) = resolve_threshold(th.and_then(|t| t.moderate_ci_pct), 10.0);
    let (float_not_safe_ci, fns_src) =
        resolve_threshold(th.and_then(|t| t.float_not_safe_ci_pct), 20.0);
    let (elevated_ci, elev_src) = resolve_threshold(th.and_then(|t| t.elevated_ci_pct), 25.0);
    let (hotspot_ci, hot_src) = resolve_threshold(th.and_then(|t| t.hotspot_ci_pct), 45.0);

    let assumptions = vec![
        TunableAssumption {
            key: "mc_float_not_safe_ci_pct".into(),
            label: "Monte Carlo Float-Not-Safe CI Threshold".into(),
            value: float_not_safe_ci,
            unit: "%".into(),
            source_kind: fns_src.into(),
            note: "Activities with positive deterministic Total Float (> 0) and Criticality Index >= threshold are flagged floatNotSafe.".into(),
        },
        TunableAssumption {
            key: "mc_heat_moderate_ci_pct".into(),
            label: "Monte Carlo Moderate Heat Tier Threshold".into(),
            value: moderate_ci,
            unit: "%".into(),
            source_kind: mod_src.into(),
            note: "Lower bound for moderate criticality heat tier.".into(),
        },
        TunableAssumption {
            key: "mc_heat_elevated_ci_pct".into(),
            label: "Monte Carlo Elevated Heat Tier Threshold".into(),
            value: elevated_ci,
            unit: "%".into(),
            source_kind: elev_src.into(),
            note: "Lower bound for elevated criticality heat tier.".into(),
        },
        TunableAssumption {
            key: "mc_heat_hotspot_ci_pct".into(),
            label: "Monte Carlo Hotspot Heat Tier Threshold".into(),
            value: hotspot_ci,
            unit: "%".into(),
            source_kind: hot_src.into(),
            note: "Lower bound for hotspot criticality heat tier.".into(),
        },
    ];

    let act_map: HashMap<&str, &FourDActivityInput> = input
        .activities
        .iter()
        .map(|a| (a.id.as_str(), a))
        .collect();
    let link_map: HashMap<&str, &str> = input
        .links
        .iter()
        .map(|l| (l.element_id.as_str(), l.activity_id.as_str()))
        .collect();

    let mut sorted_els: Vec<&FourDElementInput> = input
        .elements
        .iter()
        .filter(|e| !e.excluded.unwrap_or(false))
        .collect();
    sorted_els.sort_by(|a, b| a.id.cmp(&b.id));

    let mut element_states: Vec<ElementVisualState> = Vec::with_capacity(sorted_els.len());

    #[derive(Default)]
    struct GroupAcc {
        total_elements: usize,
        linked_elements: usize,
        not_started_count: usize,
        in_progress_count: usize,
        complete_count: usize,
        critical_count: usize,
        late_red_count: usize,
        hotspot_count: usize,
        float_not_safe_count: usize,
        ci_sum: f64,
        ci_count: usize,
        min_var: Option<f64>,
        element_ids: Vec<String>,
        activity_ids: BTreeSet<String>,
    }

    let mut groups_map: BTreeMap<String, GroupAcc> = BTreeMap::new();
    let mut totals = FrameTotals {
        total_elements: 0,
        linked_elements: 0,
        unlinked_elements: 0,
        not_started_count: 0,
        in_progress_count: 0,
        complete_count: 0,
        critical_count: 0,
        late_red_count: 0,
        hotspot_count: 0,
        float_not_safe_count: 0,
        overall_pct_complete: 0.0,
    };

    for el in sorted_els {
        totals.total_elements += 1;
        let linked_act = link_map
            .get(el.id.as_str())
            .and_then(|aid| act_map.get(aid).copied());

        let group_key = match input.group_by {
            GroupByMode::AreaDeck => norm_opt(&el.area_deck)
                .or_else(|| linked_act.and_then(|a| norm_opt(&a.area_deck)))
                .unwrap_or_else(|| "Unassigned Area/Deck".into()),
            GroupByMode::CommissioningSystem => norm_opt(&el.commissioning_system)
                .or_else(|| linked_act.and_then(|a| norm_opt(&a.commissioning_system)))
                .unwrap_or_else(|| "Unassigned System".into()),
        };

        let acc = groups_map.entry(group_key.clone()).or_default();
        acc.total_elements += 1;
        acc.element_ids.push(el.id.clone());

        let Some(act) = linked_act else {
            totals.unlinked_elements += 1;
            element_states.push(ElementVisualState {
                element_id: el.id.clone(),
                activity_id: None,
                group_key,
                status: "unlinked".into(),
                visual_class: "unlinked".into(),
                is_critical: false,
                total_float: None,
                variance_days: None,
                is_late_red: false,
                criticality_index: None,
                mc_heat_tier: None,
                float_not_safe: false,
            });
            continue;
        };

        totals.linked_elements += 1;
        acc.linked_elements += 1;
        acc.activity_ids.insert(act.id.clone());

        let es = act.early_start.to_day_f64().unwrap_or(0.0);
        let ef = act.early_finish.to_day_f64().unwrap_or(es);
        let act_s = act.actual_start.as_ref().and_then(ScheduleDay::to_day_f64);
        let act_f = act.actual_finish.as_ref().and_then(ScheduleDay::to_day_f64);
        let bl_f = act
            .baseline_finish
            .as_ref()
            .and_then(ScheduleDay::to_day_f64);

        let eff_start = act_s.unwrap_or(es);
        let eff_finish = act_f.unwrap_or(ef);

        let status = if act_f.is_some_and(|af| af <= playback_day)
            || (act.pct_complete.is_some_and(|p| p >= 100.0) && playback_day >= eff_finish)
            || (eff_finish > eff_start && playback_day >= eff_finish)
            || ((eff_finish - eff_start).abs() < 1e-9 && playback_day >= eff_start)
        {
            "complete"
        } else if playback_day >= eff_start
            || (act.pct_complete.is_some_and(|p| p > 0.0) && playback_day >= data_day)
        {
            "in_progress"
        } else {
            "not_started"
        };

        match status {
            "complete" => {
                totals.complete_count += 1;
                acc.complete_count += 1;
            }
            "in_progress" => {
                totals.in_progress_count += 1;
                acc.in_progress_count += 1;
            }
            _ => {
                totals.not_started_count += 1;
                acc.not_started_count += 1;
            }
        }

        let is_critical = act.is_critical.unwrap_or(act.total_float <= 0.0);
        if is_critical {
            totals.critical_count += 1;
            acc.critical_count += 1;
        }

        let variance_days = bl_f.map(|bf| round2(bf - eff_finish));
        let is_late_red = variance_days.is_some_and(|v| v < 0.0);
        if is_late_red {
            totals.late_red_count += 1;
            acc.late_red_count += 1;
        }
        if let Some(vd) = variance_days {
            acc.min_var = Some(match acc.min_var {
                Some(prev) => prev.min(vd),
                None => vd,
            });
        }

        let ci = act
            .criticality_index
            .filter(|v| v.is_finite())
            .map(|v| round2(v.clamp(0.0, 100.0)));
        let heat = ci.map(|v| {
            mc_heat_tier_with_thresholds(v, moderate_ci, elevated_ci, hotspot_ci).to_owned()
        });
        if heat.as_deref() == Some("hotspot") {
            totals.hotspot_count += 1;
            acc.hotspot_count += 1;
        }
        if let Some(v) = ci {
            acc.ci_sum += v;
            acc.ci_count += 1;
        }
        let float_not_safe = act.total_float > 0.0 && ci.is_some_and(|v| v >= float_not_safe_ci);
        if float_not_safe {
            totals.float_not_safe_count += 1;
            acc.float_not_safe_count += 1;
        }

        let visual_class = match input.overlay_mode {
            OverlayMode::Status => status.to_owned(),
            OverlayMode::CriticalPath => {
                if is_critical {
                    "critical_highlight".into()
                } else {
                    "context_muted".into()
                }
            }
            OverlayMode::BaselineVariance => match variance_days {
                Some(v) if v < 0.0 => "late_red".into(),
                Some(v) if v > 0.0 => "ahead_blue".into(),
                Some(_) => "on_track_green".into(),
                None => "no_baseline".into(),
            },
            OverlayMode::McCriticality => heat.clone().unwrap_or_else(|| "no_mc_data".into()),
        };

        element_states.push(ElementVisualState {
            element_id: el.id.clone(),
            activity_id: Some(act.id.clone()),
            group_key,
            status: status.into(),
            visual_class,
            is_critical,
            total_float: Some(round2(act.total_float)),
            variance_days,
            is_late_red,
            criticality_index: ci,
            mc_heat_tier: heat,
            float_not_safe,
        });
    }

    if totals.linked_elements > 0 {
        let weighted = totals.complete_count as f64 + 0.5 * totals.in_progress_count as f64;
        totals.overall_pct_complete = round1((weighted / totals.linked_elements as f64) * 100.0);
    }

    let groups: Vec<GroupFrameSummary> = groups_map
        .into_iter()
        .map(|(group_key, acc)| GroupFrameSummary {
            group_key,
            group_by: input.group_by.clone(),
            total_elements: acc.total_elements,
            linked_elements: acc.linked_elements,
            not_started_count: acc.not_started_count,
            in_progress_count: acc.in_progress_count,
            complete_count: acc.complete_count,
            critical_count: acc.critical_count,
            late_red_count: acc.late_red_count,
            hotspot_count: acc.hotspot_count,
            float_not_safe_count: acc.float_not_safe_count,
            avg_criticality_index: if acc.ci_count > 0 {
                Some(round2(acc.ci_sum / acc.ci_count as f64))
            } else {
                None
            },
            min_variance_days: acc.min_var,
            element_ids: acc.element_ids,
            activity_ids: acc.activity_ids.into_iter().collect(),
        })
        .collect();

    FourDFrameResult {
        playback_day,
        data_day,
        overlay_mode: input.overlay_mode.clone(),
        group_by: input.group_by.clone(),
        assumptions,
        elements: element_states,
        groups,
        totals,
    }
}
