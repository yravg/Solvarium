use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use solvarium_core::shared_dicts::{DictUsageRef, SHARED_DICTS_SCHEMA_VERSION, SharedDictionaries};
use solvarium_core::slv_ir::SlvProject;

use super::records::{Caller, Oops, R, http, in_tx, member, reply};
use crate::db::{SqlValue, Tx};
use crate::pipeline::{App, Ctx, Fail, Reply};

const REC_SHARED_DICTS: &str = "slv_shared_dicts";
const REC_SHARED_DICTS_BACKUP: &str = "slv_shared_dicts_backup";
const REC_EPS_WORKSPACE: &str = "slv_eps_workspace";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Op {
    SharedDictsGet,
    SharedDictsPut,
    SharedDictsMigrate,
    SharedDictsDeleteCheck,
    EpsGet,
    EpsPut,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EpsNode {
    pub id: String,
    pub code: String,
    pub name: String,
    #[serde(default)]
    pub parent_id: Option<String>,
    #[serde(default)]
    pub manager: String,
    #[serde(default)]
    pub sort_order: i32,
    #[serde(default)]
    pub project_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ExternalLink {
    pub id: String,
    pub pred_project_id: String,
    pub pred_activity_id: String,
    pub succ_project_id: String,
    pub succ_activity_id: String,
    #[serde(default = "default_link_type")]
    pub link_type: String,
    #[serde(default)]
    pub lag_days: f64,
}

fn default_link_type() -> String {
    "FS".to_string()
}

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct EpsWorkspace {
    #[serde(default = "default_eps_schema")]
    pub schema_version: u32,
    #[serde(default)]
    pub nodes: Vec<EpsNode>,
    #[serde(default)]
    pub external_links: Vec<ExternalLink>,
}

fn default_eps_schema() -> u32 {
    1
}

fn text(s: &str) -> SqlValue {
    SqlValue::Text(s.to_string())
}

fn require_editor(role: &str) -> R<()> {
    if role == "viewer" {
        return Err(http(403, "Viewers cannot modify workspace settings."));
    }
    Ok(())
}

fn load_setting(t: &Tx<'_>, c: &Caller, id: &str) -> R<Option<String>> {
    let row = t.get(
        "SELECT data FROM records WHERE account_id = ? AND kind = 'setting' AND id = ?",
        &[c.onum(), text(id)],
    )?;
    Ok(row.map(|r| r.text("data")))
}

fn save_setting(t: &Tx<'_>, c: &Caller, id: &str, data: &str) -> R<()> {
    t.run(
        "INSERT INTO records (account_id, kind, id, project, data, updated_by, updated_at) VALUES (?, 'setting', ?, NULL, ?, ?, ?)
         ON CONFLICT (account_id, kind, id) DO UPDATE SET data = excluded.data, updated_by = excluded.updated_by, updated_at = excluded.updated_at",
        &[c.onum(), text(id), text(data), text(&c.user.id), text(&c.iso())],
    )?;
    Ok(())
}

fn load_shared_dicts(t: &Tx<'_>, c: &Caller) -> R<SharedDictionaries> {
    match load_setting(t, c, REC_SHARED_DICTS)? {
        Some(raw) => serde_json::from_str(&raw).map_err(|e| Oops::Internal(e.to_string())),
        None => Ok(SharedDictionaries::default()),
    }
}

fn load_eps(t: &Tx<'_>, c: &Caller) -> R<EpsWorkspace> {
    match load_setting(t, c, REC_EPS_WORKSPACE)? {
        Some(raw) => serde_json::from_str(&raw).map_err(|e| Oops::Internal(e.to_string())),
        None => Ok(EpsWorkspace {
            schema_version: 1,
            nodes: vec![EpsNode {
                id: "EPS-ROOT".to_string(),
                code: "EPS".to_string(),
                name: "Enterprise".to_string(),
                parent_id: None,
                manager: "Enterprise PMO".to_string(),
                sort_order: 0,
                project_ids: Vec::new(),
            }],
            external_links: Vec::new(),
        }),
    }
}

pub(crate) fn validate_eps_workspace(
    prev: &EpsWorkspace,
    next: &EpsWorkspace,
    force: bool,
) -> R<()> {
    let mut by_id: HashMap<&str, &EpsNode> = HashMap::new();
    for node in &next.nodes {
        if node.id.trim().is_empty() || node.name.trim().is_empty() {
            return Err(http(400, "EPS node requires non-empty id and name."));
        }
        if by_id.insert(node.id.as_str(), node).is_some() {
            return Err(http(400, "Duplicate EPS node id."));
        }
    }
    for node in &next.nodes {
        let mut seen: HashSet<&str> = HashSet::new();
        seen.insert(node.id.as_str());
        let mut cur = node.parent_id.as_deref();
        while let Some(pid) = cur {
            if !seen.insert(pid) {
                return Err(http(400, "EPS hierarchy contains a cycle."));
            }
            cur = by_id.get(pid).and_then(|p| p.parent_id.as_deref());
        }
    }
    if !force {
        for old in &prev.nodes {
            if !old.project_ids.is_empty() && !by_id.contains_key(old.id.as_str()) {
                return Err(Oops::Http(
                    409,
                    format!(
                        "Cannot delete EPS node '{}' while {} project(s) are assigned.",
                        old.name,
                        old.project_ids.len()
                    ),
                    vec![(
                        "project_ids".to_string(),
                        serde_json::to_string(&old.project_ids).unwrap_or_else(|_| "[]".into()),
                    )],
                ));
            }
        }
    }
    for link in &next.external_links {
        if link.pred_project_id == link.succ_project_id
            && link.pred_activity_id == link.succ_activity_id
        {
            return Err(http(
                400,
                "External link cannot reference the same activity.",
            ));
        }
        if !matches!(link.link_type.as_str(), "FS" | "SS" | "FF" | "SF") {
            return Err(http(400, "External link type must be FS, SS, FF, or SF."));
        }
    }
    Ok(())
}

pub fn apply_delete_check(
    dicts: &mut SharedDictionaries,
    kind: &str,
    id: &str,
    replacement_id: Option<&str>,
) -> Result<bool, Vec<DictUsageRef>> {
    if replacement_id.is_none() {
        dicts.can_delete(kind, id)?;
    }
    let removed = match kind {
        "calendar" => {
            let n = dicts.calendars.len();
            dicts.calendars.retain(|x| x.id != id);
            dicts.calendars.len() < n
        }
        "resource" => {
            let n = dicts.resources.len();
            dicts.resources.retain(|x| x.id != id);
            dicts.resources.len() < n
        }
        "role" => {
            let n = dicts.roles.len();
            dicts.roles.retain(|x| x.id != id);
            dicts.roles.len() < n
        }
        "cost_account" => {
            let n = dicts.cost_accounts.len();
            dicts.cost_accounts.retain(|x| x.id != id);
            dicts.cost_accounts.len() < n
        }
        "step_template" => {
            let n = dicts.step_templates.len();
            dicts.step_templates.retain(|x| x.id != id);
            dicts.step_templates.len() < n
        }
        "curve" => {
            let n = dicts.curves.len();
            dicts.curves.retain(|x| x.id != id);
            dicts.curves.len() < n
        }
        "financial_period" => {
            let n = dicts.financial_periods.len();
            dicts.financial_periods.retain(|x| x.id != id);
            dicts.financial_periods.len() < n
        }
        "code_type" => {
            let n = dicts.code_types.len();
            dicts.code_types.retain(|x| x.id != id);
            dicts.code_types.len() < n
        }
        "udf_def" => {
            let n = dicts.udf_defs.len();
            dicts.udf_defs.retain(|x| x.id != id);
            dicts.udf_defs.len() < n
        }
        _ => false,
    };
    if removed {
        let old_key = SharedDictionaries::usage_key(kind, id);
        if let Some(usages) = dicts.usage_index.remove(&old_key)
            && let Some(rep) = replacement_id
            && !rep.trim().is_empty()
        {
            for u in usages {
                dicts.record_usage(kind, rep, &u.project_id, u.entity_count);
            }
        }
    }
    Ok(removed)
}

fn handle(t: &Tx<'_>, c: &Caller, op: Op, body: &Value) -> R<String> {
    let role = member(t, c)?;
    match op {
        Op::SharedDictsGet => {
            let dicts = load_shared_dicts(t, c)?;
            serde_json::to_string(&dicts).map_err(|e| Oops::Internal(e.to_string()))
        }
        Op::SharedDictsPut => {
            require_editor(&role)?;
            let mut dicts: SharedDictionaries =
                serde_json::from_value(body.clone()).map_err(|e| http(400, &e.to_string()))?;
            dicts.schema_version = SHARED_DICTS_SCHEMA_VERSION;
            let raw = serde_json::to_string(&dicts).map_err(|e| Oops::Internal(e.to_string()))?;
            save_setting(t, c, REC_SHARED_DICTS, &raw)?;
            Ok(raw)
        }
        Op::SharedDictsMigrate => {
            require_editor(&role)?;
            let proj_val = body
                .get("project")
                .cloned()
                .ok_or_else(|| http(400, "Missing project payload for migration."))?;
            let project: SlvProject =
                serde_json::from_value(proj_val).map_err(|e| http(400, &e.to_string()))?;
            let mut dicts = load_shared_dicts(t, c)?;
            let backup_raw =
                serde_json::to_string(&dicts).map_err(|e| Oops::Internal(e.to_string()))?;
            save_setting(t, c, REC_SHARED_DICTS_BACKUP, &backup_raw)?;
            let report = dicts.migrate_from_project(&project);
            let raw = serde_json::to_string(&dicts).map_err(|e| Oops::Internal(e.to_string()))?;
            save_setting(t, c, REC_SHARED_DICTS, &raw)?;
            serde_json::to_string(&json!({
                "ok": true,
                "report": report,
                "dictionaries": dicts,
                "backup_saved": true,
            }))
            .map_err(|e| Oops::Internal(e.to_string()))
        }
        Op::SharedDictsDeleteCheck => {
            require_editor(&role)?;
            let kind = body
                .get("kind")
                .and_then(Value::as_str)
                .ok_or_else(|| http(400, "Missing dictionary kind."))?;
            let id = body
                .get("id")
                .and_then(Value::as_str)
                .ok_or_else(|| http(400, "Missing dictionary id."))?;
            let replacement_id = body
                .get("replacement_id")
                .and_then(Value::as_str)
                .filter(|s| !s.trim().is_empty());
            let mut dicts = load_shared_dicts(t, c)?;
            match apply_delete_check(&mut dicts, kind, id, replacement_id) {
                Ok(deleted) => {
                    let raw =
                        serde_json::to_string(&dicts).map_err(|e| Oops::Internal(e.to_string()))?;
                    save_setting(t, c, REC_SHARED_DICTS, &raw)?;
                    serde_json::to_string(&json!({
                        "ok": true,
                        "deleted": deleted,
                        "dictionaries": dicts,
                    }))
                    .map_err(|e| Oops::Internal(e.to_string()))
                }
                Err(usages) => Err(Oops::Http(
                    409,
                    format!(
                        "Cannot delete {kind}:{id}; referenced by {} project(s).",
                        usages.len()
                    ),
                    vec![(
                        "usages".to_string(),
                        serde_json::to_string(&usages).unwrap_or_else(|_| "[]".into()),
                    )],
                )),
            }
        }
        Op::EpsGet => {
            let eps = load_eps(t, c)?;
            serde_json::to_string(&eps).map_err(|e| Oops::Internal(e.to_string()))
        }
        Op::EpsPut => {
            require_editor(&role)?;
            let force = body.get("force").and_then(Value::as_bool).unwrap_or(false);
            let next: EpsWorkspace =
                serde_json::from_value(body.clone()).map_err(|e| http(400, &e.to_string()))?;
            let prev = load_eps(t, c)?;
            validate_eps_workspace(&prev, &next, force)?;
            let raw = serde_json::to_string(&next).map_err(|e| Oops::Internal(e.to_string()))?;
            save_setting(t, c, REC_EPS_WORKSPACE, &raw)?;
            Ok(raw)
        }
    }
}

pub(crate) async fn answer(app: &App, op: Op, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let org = m.get(1).cloned().unwrap_or_default();
    let caller = Caller::of(app, ctx, &org)?;
    let body = ctx.body.clone();
    reply(
        app.db
            .call(move |t| in_tx(t, |t| handle(t, &caller, op, &body)))
            .await,
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use solvarium_core::slv_ir::{SlvActivity, SlvCalendar, SlvProject};

    #[test]
    fn shared_dicts_migrate_and_safe_delete_guard() {
        let mut proj = SlvProject::default();
        proj.header.id = "P-1".into();
        proj.header.name = "Offshore Platform".into();
        proj.calendars.push(SlvCalendar {
            id: "CAL-7D".into(),
            name: "7-Day Offshore".into(),
            ..SlvCalendar::default()
        });
        proj.activities.push(SlvActivity {
            id: "A100".into(),
            name: "Loadout".into(),
            calendar_id: "CAL-7D".into(),
            ..SlvActivity::default()
        });
        let mut dicts = SharedDictionaries::default();
        let rep = dicts.migrate_from_project(&proj);
        assert_eq!(rep.calendars_migrated, 1);
        assert_eq!(dicts.where_used("calendar", "CAL-7D").len(), 1);

        let blocked = apply_delete_check(&mut dicts, "calendar", "CAL-7D", None);
        assert!(blocked.is_err());

        let replaced = apply_delete_check(&mut dicts, "calendar", "CAL-7D", Some("CAL-STD"));
        assert_eq!(replaced, Ok(true));
        assert!(dicts.where_used("calendar", "CAL-7D").is_empty());
        assert_eq!(dicts.where_used("calendar", "CAL-STD").len(), 1);
    }

    #[test]
    fn eps_workspace_validates_cycles_and_safe_delete() {
        let prev = EpsWorkspace {
            schema_version: 1,
            nodes: vec![
                EpsNode {
                    id: "EPS-ROOT".into(),
                    code: "EPS".into(),
                    name: "Enterprise".into(),
                    parent_id: None,
                    manager: "PMO".into(),
                    sort_order: 0,
                    project_ids: vec![],
                },
                EpsNode {
                    id: "EPS-1".into(),
                    code: "OFF".into(),
                    name: "Offshore".into(),
                    parent_id: Some("EPS-ROOT".into()),
                    manager: "Dir".into(),
                    sort_order: 1,
                    project_ids: vec!["P-1".into()],
                },
            ],
            external_links: vec![],
        };
        let deleting_non_empty = EpsWorkspace {
            schema_version: 1,
            nodes: vec![prev.nodes[0].clone()],
            external_links: vec![],
        };
        assert!(validate_eps_workspace(&prev, &deleting_non_empty, false).is_err());
        assert!(validate_eps_workspace(&prev, &deleting_non_empty, true).is_ok());

        let cyclic = EpsWorkspace {
            schema_version: 1,
            nodes: vec![
                EpsNode {
                    id: "A".into(),
                    code: "A".into(),
                    name: "A".into(),
                    parent_id: Some("B".into()),
                    manager: "".into(),
                    sort_order: 0,
                    project_ids: vec![],
                },
                EpsNode {
                    id: "B".into(),
                    code: "B".into(),
                    name: "B".into(),
                    parent_id: Some("A".into()),
                    manager: "".into(),
                    sort_order: 1,
                    project_ids: vec![],
                },
            ],
            external_links: vec![],
        };
        assert!(validate_eps_workspace(&EpsWorkspace::default(), &cyclic, true).is_err());
    }
}
