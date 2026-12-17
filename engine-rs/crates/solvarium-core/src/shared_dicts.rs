//! Shared Workspace Enterprise Dictionaries (`schema 3` equivalent, `SLV-20`/`SLV-21`).
//!
//! Holds cross-project dictionaries, tracks `where_used` references per project/entity,
//! enforces safe-delete guards, and supports migrating local project dictionaries to
//! shared workspace scope or detaching back to local.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::slv_ir::{
    SlvCalendar, SlvCodeType, SlvCostAccount, SlvCurve21, SlvFinancialPeriod, SlvProject,
    SlvResource, SlvRole, SlvStepTemplate, SlvUdfDef,
};

pub const SHARED_DICTS_SCHEMA_VERSION: u32 = 3;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DictUsageRef {
    pub project_id: String,
    pub entity_count: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct MigrationReport {
    pub calendars_migrated: usize,
    pub resources_migrated: usize,
    pub roles_migrated: usize,
    pub cost_accounts_migrated: usize,
    pub step_templates_migrated: usize,
    pub curves_migrated: usize,
    pub financial_periods_migrated: usize,
    pub code_types_migrated: usize,
    pub udf_defs_migrated: usize,
}

/// Workspace-scoped shared enterprise dictionaries (`dictionaries.json` inside `.slv`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SharedDictionaries {
    #[serde(default = "default_schema_version")]
    pub schema_version: u32,
    #[serde(default)]
    pub calendars: Vec<SlvCalendar>,
    #[serde(default)]
    pub resources: Vec<SlvResource>,
    #[serde(default)]
    pub roles: Vec<SlvRole>,
    #[serde(default)]
    pub cost_accounts: Vec<SlvCostAccount>,
    #[serde(default)]
    pub step_templates: Vec<SlvStepTemplate>,
    #[serde(default)]
    pub curves: Vec<SlvCurve21>,
    #[serde(default)]
    pub financial_periods: Vec<SlvFinancialPeriod>,
    #[serde(default)]
    pub code_types: Vec<SlvCodeType>,
    #[serde(default)]
    pub udf_defs: Vec<SlvUdfDef>,
    /// Keyed by `"<kind>:<id>"` -> list of projects referencing that entry.
    #[serde(default)]
    pub usage_index: BTreeMap<String, Vec<DictUsageRef>>,
}

fn default_schema_version() -> u32 {
    SHARED_DICTS_SCHEMA_VERSION
}

impl Default for SharedDictionaries {
    fn default() -> Self {
        Self {
            schema_version: SHARED_DICTS_SCHEMA_VERSION,
            calendars: Vec::new(),
            resources: Vec::new(),
            roles: Vec::new(),
            cost_accounts: Vec::new(),
            step_templates: Vec::new(),
            curves: Vec::new(),
            financial_periods: Vec::new(),
            code_types: Vec::new(),
            udf_defs: Vec::new(),
            usage_index: BTreeMap::new(),
        }
    }
}

impl SharedDictionaries {
    pub fn usage_key(kind: &str, id: &str) -> String {
        format!("{kind}:{id}")
    }

    pub fn record_usage(&mut self, kind: &str, id: &str, project_id: &str, entity_count: usize) {
        let key = Self::usage_key(kind, id);
        let entry = self.usage_index.entry(key).or_default();
        if let Some(existing) = entry.iter_mut().find(|u| u.project_id == project_id) {
            existing.entity_count = entity_count;
        } else if entity_count > 0 {
            entry.push(DictUsageRef {
                project_id: project_id.to_owned(),
                entity_count,
            });
        }
        entry.retain(|u| u.entity_count > 0);
    }

    pub fn where_used(&self, kind: &str, id: &str) -> Vec<DictUsageRef> {
        let key = Self::usage_key(kind, id);
        self.usage_index.get(&key).cloned().unwrap_or_default()
    }

    /// Safe-delete guard: returns `Err(usages)` if any project references `(kind, id)`.
    pub fn can_delete(&self, kind: &str, id: &str) -> Result<(), Vec<DictUsageRef>> {
        let usages = self.where_used(kind, id);
        if usages.is_empty() {
            Ok(())
        } else {
            Err(usages)
        }
    }

    /// Recompute usage counts for `project` across all shared dictionary kinds.
    pub fn refresh_usage_for_project(&mut self, project: &SlvProject) {
        let pid = project.header.id.as_str();
        let mut cal_counts: BTreeMap<&str, usize> = BTreeMap::new();
        for a in &project.activities {
            *cal_counts.entry(a.calendar_id.as_str()).or_insert(0) += 1;
            if let Some(rc) = a.resource_calendar_id.as_deref() {
                *cal_counts.entry(rc).or_insert(0) += 1;
            }
        }
        for (id, n) in cal_counts {
            self.record_usage("calendar", id, pid, n);
        }

        let mut res_counts: BTreeMap<&str, usize> = BTreeMap::new();
        let mut role_counts: BTreeMap<&str, usize> = BTreeMap::new();
        let mut curve_counts: BTreeMap<&str, usize> = BTreeMap::new();
        for asgn in &project.assignments {
            *res_counts.entry(asgn.resource_id.as_str()).or_insert(0) += 1;
            if let Some(r) = asgn.role_id.as_deref() {
                *role_counts.entry(r).or_insert(0) += 1;
            }
            if let Some(c) = asgn.curve_id.as_deref() {
                *curve_counts.entry(c).or_insert(0) += 1;
            }
        }
        for (id, n) in res_counts {
            self.record_usage("resource", id, pid, n);
        }
        for (id, n) in role_counts {
            self.record_usage("role", id, pid, n);
        }
        for (id, n) in curve_counts {
            self.record_usage("curve", id, pid, n);
        }

        let mut acct_counts: BTreeMap<&str, usize> = BTreeMap::new();
        for exp in &project.expenses {
            if let Some(ac) = exp.cost_account_id.as_deref() {
                *acct_counts.entry(ac).or_insert(0) += 1;
            }
        }
        for (id, n) in acct_counts {
            self.record_usage("cost_account", id, pid, n);
        }
    }

    /// Migrate local dictionaries from `project` into shared workspace scope without duplicates.
    pub fn migrate_from_project(&mut self, project: &SlvProject) -> MigrationReport {
        let mut r = MigrationReport::default();
        for c in &project.calendars {
            if !self.calendars.iter().any(|x| x.id == c.id) {
                self.calendars.push(c.clone());
                r.calendars_migrated += 1;
            }
        }
        for res in &project.resources {
            if !self.resources.iter().any(|x| x.id == res.id) {
                self.resources.push(res.clone());
                r.resources_migrated += 1;
            }
        }
        for role in &project.roles {
            if !self.roles.iter().any(|x| x.id == role.id) {
                self.roles.push(role.clone());
                r.roles_migrated += 1;
            }
        }
        for acct in &project.cost_accounts {
            if !self.cost_accounts.iter().any(|x| x.id == acct.id) {
                self.cost_accounts.push(acct.clone());
                r.cost_accounts_migrated += 1;
            }
        }
        for st in &project.step_templates {
            if !self.step_templates.iter().any(|x| x.id == st.id) {
                self.step_templates.push(st.clone());
                r.step_templates_migrated += 1;
            }
        }
        for cv in &project.curves {
            if !self.curves.iter().any(|x| x.id == cv.id) {
                self.curves.push(cv.clone());
                r.curves_migrated += 1;
            }
        }
        for fp in &project.financial_periods {
            if !self.financial_periods.iter().any(|x| x.id == fp.id) {
                self.financial_periods.push(fp.clone());
                r.financial_periods_migrated += 1;
            }
        }
        for ct in &project.code_types {
            if !self.code_types.iter().any(|x| x.id == ct.id) {
                self.code_types.push(ct.clone());
                r.code_types_migrated += 1;
            }
        }
        for udf in &project.udf_defs {
            if !self.udf_defs.iter().any(|x| x.id == udf.id) {
                self.udf_defs.push(udf.clone());
                r.udf_defs_migrated += 1;
            }
        }
        self.refresh_usage_for_project(project);
        r
    }

    /// Detach a shared dictionary entry into `project` local dictionaries and clear usage.
    pub fn detach_to_project(&mut self, project: &mut SlvProject, kind: &str, id: &str) -> bool {
        let detached = match kind {
            "calendar" => {
                if let Some(c) = self.calendars.iter().find(|x| x.id == id) {
                    if !project.calendars.iter().any(|x| x.id == id) {
                        project.calendars.push(c.clone());
                    }
                    true
                } else {
                    false
                }
            }
            "resource" => {
                if let Some(r) = self.resources.iter().find(|x| x.id == id) {
                    if !project.resources.iter().any(|x| x.id == id) {
                        project.resources.push(r.clone());
                    }
                    true
                } else {
                    false
                }
            }
            "cost_account" => {
                if let Some(a) = self.cost_accounts.iter().find(|x| x.id == id) {
                    if !project.cost_accounts.iter().any(|x| x.id == id) {
                        project.cost_accounts.push(a.clone());
                    }
                    true
                } else {
                    false
                }
            }
            _ => false,
        };
        if detached {
            let key = Self::usage_key(kind, id);
            if let Some(list) = self.usage_index.get_mut(&key) {
                list.retain(|u| u.project_id != project.header.id);
            }
        }
        detached
    }
}
