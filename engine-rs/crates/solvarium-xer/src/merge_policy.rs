//! Import conflict merge engine (`SLV-07`, `SLV-08`, `PXO-03`, `PXO-04`).
//!
//! Supports `CreateNew`, `ReplaceExisting`, and `MergeUpdate` with per-dictionary
//! `keep` / `update` / `copy` actions and captures a complete pre-import rollback snapshot.

use std::collections::{BTreeMap, HashMap};

use serde::{Deserialize, Serialize};
use solvarium_core::SlvDocument;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ImportMode {
    #[default]
    CreateNew,
    ReplaceExisting,
    MergeUpdate,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DictConflictAction {
    #[default]
    Keep,
    Update,
    Copy,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct ImportConflictPolicy {
    #[serde(default)]
    pub mode: ImportMode,
    #[serde(default)]
    pub default_action: DictConflictAction,
    /// Keyed by `"calendar"`, `"resource"`, `"role"`, `"cost_account"`, `"code_type"`, `"udf"`.
    #[serde(default)]
    pub per_dict: BTreeMap<String, DictConflictAction>,
}

impl ImportConflictPolicy {
    pub fn action_for(&self, dict_kind: &str) -> DictConflictAction {
        self.per_dict
            .get(dict_kind)
            .copied()
            .unwrap_or(self.default_action)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ConflictItem {
    pub dict_kind: String,
    pub id: String,
    pub existing_name: String,
    pub incoming_name: String,
    pub action: DictConflictAction,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct MergePreview {
    pub mode: ImportMode,
    pub conflicts: Vec<ConflictItem>,
    pub added_activities: usize,
    pub updated_activities: usize,
    pub added_relationships: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MergeResult {
    pub merged: SlvDocument,
    pub rollback_snapshot: SlvDocument,
    pub preview: MergePreview,
}

/// Inspect collisions between `existing` and `incoming` under `policy` without mutating either.
pub fn preview_import_merge(
    existing: &SlvDocument,
    incoming: &SlvDocument,
    policy: &ImportConflictPolicy,
) -> MergePreview {
    let mut preview = MergePreview {
        mode: policy.mode,
        ..MergePreview::default()
    };
    if policy.mode == ImportMode::CreateNew {
        preview.added_activities = incoming.project.activities.len();
        preview.added_relationships = incoming.project.relationships.len();
        return preview;
    }

    let cal_action = policy.action_for("calendar");
    for inc in &incoming.project.calendars {
        if let Some(ex) = existing.project.calendars.iter().find(|c| c.id == inc.id) {
            preview.conflicts.push(ConflictItem {
                dict_kind: "calendar".into(),
                id: inc.id.clone(),
                existing_name: ex.name.clone(),
                incoming_name: inc.name.clone(),
                action: cal_action,
            });
        }
    }
    let res_action = policy.action_for("resource");
    for inc in &incoming.project.resources {
        if let Some(ex) = existing.project.resources.iter().find(|r| r.id == inc.id) {
            preview.conflicts.push(ConflictItem {
                dict_kind: "resource".into(),
                id: inc.id.clone(),
                existing_name: ex.name.clone(),
                incoming_name: inc.name.clone(),
                action: res_action,
            });
        }
    }
    let acct_action = policy.action_for("cost_account");
    for inc in &incoming.project.cost_accounts {
        if let Some(ex) = existing
            .project
            .cost_accounts
            .iter()
            .find(|a| a.id == inc.id)
        {
            preview.conflicts.push(ConflictItem {
                dict_kind: "cost_account".into(),
                id: inc.id.clone(),
                existing_name: ex.name.clone(),
                incoming_name: inc.name.clone(),
                action: acct_action,
            });
        }
    }

    let existing_acts: HashMap<&str, usize> = existing
        .project
        .activities
        .iter()
        .enumerate()
        .map(|(i, a)| (a.id.as_str(), i))
        .collect();
    for inc in &incoming.project.activities {
        if existing_acts.contains_key(inc.id.as_str()) {
            preview.updated_activities += 1;
        } else {
            preview.added_activities += 1;
        }
    }
    let existing_rels: HashMap<(&str, &str, solvarium_core::SlvLinkType), usize> = existing
        .project
        .relationships
        .iter()
        .enumerate()
        .map(|(i, r)| ((r.pred_id.as_str(), r.succ_id.as_str(), r.link_type), i))
        .collect();
    for inc in &incoming.project.relationships {
        if !existing_rels.contains_key(&(inc.pred_id.as_str(), inc.succ_id.as_str(), inc.link_type))
        {
            preview.added_relationships += 1;
        }
    }
    preview
}

/// Apply `policy` to merge `incoming` into `existing`, returning the merged document + rollback snapshot.
pub fn apply_import_merge(
    existing: &SlvDocument,
    incoming: &SlvDocument,
    policy: &ImportConflictPolicy,
) -> MergeResult {
    let rollback_snapshot = existing.clone();
    let preview = preview_import_merge(existing, incoming, policy);

    let merged = match policy.mode {
        ImportMode::CreateNew | ImportMode::ReplaceExisting => incoming.clone(),
        ImportMode::MergeUpdate => {
            let mut out = existing.clone();
            let cal_action = policy.action_for("calendar");
            let mut cal_remap: HashMap<String, String> = HashMap::new();
            for inc in &incoming.project.calendars {
                if let Some(pos) = out.project.calendars.iter().position(|c| c.id == inc.id) {
                    match cal_action {
                        DictConflictAction::Keep => {}
                        DictConflictAction::Update => out.project.calendars[pos] = inc.clone(),
                        DictConflictAction::Copy => {
                            let mut copied = inc.clone();
                            copied.id = format!("{}_imported", inc.id);
                            copied.name = format!("{} (Imported)", inc.name);
                            cal_remap.insert(inc.id.clone(), copied.id.clone());
                            out.project.calendars.push(copied);
                        }
                    }
                } else {
                    out.project.calendars.push(inc.clone());
                }
            }

            let res_action = policy.action_for("resource");
            let mut res_remap: HashMap<String, String> = HashMap::new();
            for inc in &incoming.project.resources {
                if let Some(pos) = out.project.resources.iter().position(|r| r.id == inc.id) {
                    match res_action {
                        DictConflictAction::Keep => {}
                        DictConflictAction::Update => out.project.resources[pos] = inc.clone(),
                        DictConflictAction::Copy => {
                            let mut copied = inc.clone();
                            copied.id = format!("{}_imported", inc.id);
                            copied.code = format!("{}_IMP", inc.code);
                            res_remap.insert(inc.id.clone(), copied.id.clone());
                            out.project.resources.push(copied);
                        }
                    }
                } else {
                    out.project.resources.push(inc.clone());
                }
            }

            for inc in &incoming.project.activities {
                let mut act = inc.clone();
                if let Some(mapped_cal) = cal_remap.get(&act.calendar_id) {
                    act.calendar_id = mapped_cal.clone();
                }
                if let Some(pos) = out.project.activities.iter().position(|a| a.id == act.id) {
                    out.project.activities[pos] = act;
                } else {
                    out.project.activities.push(act);
                }
            }

            for inc in &incoming.project.relationships {
                let exists = out.project.relationships.iter().any(|r| {
                    r.pred_id == inc.pred_id
                        && r.succ_id == inc.succ_id
                        && r.link_type == inc.link_type
                });
                if !exists {
                    out.project.relationships.push(inc.clone());
                }
            }

            let acct_action = policy.action_for("cost_account");
            for inc in &incoming.project.cost_accounts {
                if let Some(pos) = out
                    .project
                    .cost_accounts
                    .iter()
                    .position(|a| a.id == inc.id)
                {
                    if acct_action == DictConflictAction::Update {
                        out.project.cost_accounts[pos] = inc.clone();
                    } else if acct_action == DictConflictAction::Copy {
                        let mut copied = inc.clone();
                        copied.id = format!("{}_imported", inc.id);
                        out.project.cost_accounts.push(copied);
                    }
                } else {
                    out.project.cost_accounts.push(inc.clone());
                }
            }
            let role_action = policy.action_for("role");
            for inc in &incoming.project.roles {
                if let Some(pos) = out.project.roles.iter().position(|r| r.id == inc.id) {
                    if role_action == DictConflictAction::Update {
                        out.project.roles[pos] = inc.clone();
                    } else if role_action == DictConflictAction::Copy {
                        let mut copied = inc.clone();
                        copied.id = format!("{}_imported", inc.id);
                        out.project.roles.push(copied);
                    }
                } else {
                    out.project.roles.push(inc.clone());
                }
            }
            let code_action = policy.action_for("code_type");
            for inc in &incoming.project.code_types {
                if let Some(pos) = out.project.code_types.iter().position(|c| c.id == inc.id) {
                    if code_action == DictConflictAction::Update {
                        out.project.code_types[pos] = inc.clone();
                    }
                } else {
                    out.project.code_types.push(inc.clone());
                }
            }
            let udf_action = policy.action_for("udf");
            for inc in &incoming.project.udf_defs {
                if let Some(pos) = out.project.udf_defs.iter().position(|u| u.id == inc.id) {
                    if udf_action == DictConflictAction::Update {
                        out.project.udf_defs[pos] = inc.clone();
                    }
                } else {
                    out.project.udf_defs.push(inc.clone());
                }
            }
            for inc in &incoming.project.curves {
                if !out.project.curves.iter().any(|c| c.id == inc.id) {
                    out.project.curves.push(inc.clone());
                }
            }
            for inc in &incoming.project.financial_periods {
                if !out.project.financial_periods.iter().any(|p| p.id == inc.id) {
                    out.project.financial_periods.push(inc.clone());
                }
            }
            for inc in &incoming.project.expenses {
                if let Some(pos) = out.project.expenses.iter().position(|e| e.id == inc.id) {
                    out.project.expenses[pos] = inc.clone();
                } else {
                    out.project.expenses.push(inc.clone());
                }
            }

            for inc in &incoming.project.assignments {
                let mut asgn = inc.clone();
                if let Some(mapped_res) = res_remap.get(&asgn.resource_id) {
                    asgn.resource_id = mapped_res.clone();
                }
                if let Some(pos) = out.project.assignments.iter().position(|a| a.id == asgn.id) {
                    out.project.assignments[pos] = asgn;
                } else {
                    out.project.assignments.push(asgn);
                }
            }

            out
        }
    };

    MergeResult {
        merged,
        rollback_snapshot,
        preview,
    }
}
