//! Schedule state, CPM / DCMA computation, validated edit diffing, and pre-edit backup snapshots.

use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use solvarium_analysis::cpm_fast::FastCpmKernel;
use solvarium_analysis::model::add_days_iso;
use solvarium_analysis::{
    ActivityStatus, AnalysisActivity, AnalysisCalendar, AnalysisLink, AnalysisProject,
    AnalysisResource, DcmaResult, DcmaThresholds, LinkKind, run_dcma14,
};

use crate::audit::now_ms;

/// Computed CPM row for a single activity.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ComputedActivity {
    pub id: String,
    pub name: String,
    pub wbs: String,
    pub dur: i32,
    pub remaining_dur: i32,
    pub status: ActivityStatus,
    pub pct_complete: f64,
    pub cal: String,
    pub early_start: i32,
    pub early_finish: i32,
    pub late_start: i32,
    pub late_finish: i32,
    pub total_float: i32,
    pub critical: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub early_start_date: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub early_finish_date: Option<String>,
    pub preds: Vec<AnalysisLink>,
    pub succs: Vec<String>,
}

/// Computed CPM schedule snapshot.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ComputedSchedule {
    pub activity_count: usize,
    pub critical_count: usize,
    pub data_date: i32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub start_date: Option<String>,
    pub makespan: i32,
    pub makespan_wd: i32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub finish_date: Option<String>,
    pub activities: Vec<ComputedActivity>,
}

/// Supported schedule edit operations for `propose_schedule_edit` and `apply_schedule_edit`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "op", rename_all = "snake_case")]
pub enum EditOperation {
    UpdateActivity {
        id: String,
        #[serde(default)]
        name: Option<String>,
        #[serde(default)]
        wbs: Option<String>,
        #[serde(default)]
        dur: Option<i32>,
        #[serde(default)]
        remain: Option<i32>,
        #[serde(default)]
        status: Option<ActivityStatus>,
        #[serde(default, alias = "pctComplete")]
        pct_complete: Option<f64>,
        #[serde(default)]
        cal: Option<String>,
    },
    AddActivity {
        id: String,
        name: String,
        #[serde(default)]
        wbs: String,
        dur: i32,
        #[serde(default)]
        cal: Option<String>,
        #[serde(default)]
        preds: Vec<AnalysisLink>,
    },
    DeleteActivity {
        id: String,
    },
    AddLink {
        #[serde(alias = "predecessorId", alias = "from")]
        predecessor_id: String,
        #[serde(alias = "successorId", alias = "to")]
        successor_id: String,
        #[serde(default, alias = "type", alias = "linkType")]
        link_type: LinkKind,
        #[serde(default)]
        lag: i32,
    },
    RemoveLink {
        #[serde(alias = "predecessorId", alias = "from")]
        predecessor_id: String,
        #[serde(alias = "successorId", alias = "to")]
        successor_id: String,
    },
    SetDataDate {
        #[serde(alias = "dataDate")]
        data_date: i32,
    },
}

/// One structured field change in a diff preview.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FieldDiff {
    pub target: String,
    pub field: String,
    pub before: Value,
    pub after: Value,
}

/// Structured dry-run diff returned by `propose_schedule_edit` and `apply_schedule_edit`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EditDiffPreview {
    pub operation_count: usize,
    pub changes: Vec<FieldDiff>,
    pub makespan_before: i32,
    pub makespan_after: i32,
    pub makespan_delta: i32,
    pub critical_before: Vec<String>,
    pub critical_after: Vec<String>,
    pub summary: String,
}

/// Result of a validated mutation applied to the schedule store.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppliedEdit {
    pub applied: bool,
    pub backup_path: String,
    pub persisted_to: Option<String>,
    pub diff: EditDiffPreview,
    pub makespan: i32,
    pub critical_count: usize,
}

/// In-memory schedule store backed by an optional JSON file on disk.
#[derive(Debug, Clone)]
pub struct ScheduleStore {
    project: AnalysisProject,
    schedule_path: Option<PathBuf>,
    backup_dir: Option<PathBuf>,
    backup_seq: u64,
}

impl ScheduleStore {
    /// Load a schedule from `schedule_path` (if provided) or construct a clean built-in sample schedule.
    pub fn load(
        schedule_path: Option<PathBuf>,
        backup_dir: Option<PathBuf>,
    ) -> Result<Self, String> {
        let project = match &schedule_path {
            Some(path) => load_project_file(path)?,
            None => default_sample_project(),
        };
        Ok(Self {
            project,
            schedule_path,
            backup_dir,
            backup_seq: 0,
        })
    }

    /// Construct a store directly from an `AnalysisProject` (used by unit tests and embedded callers).
    #[must_use]
    pub const fn from_project(
        project: AnalysisProject,
        schedule_path: Option<PathBuf>,
        backup_dir: Option<PathBuf>,
    ) -> Self {
        Self {
            project,
            schedule_path,
            backup_dir,
            backup_seq: 0,
        }
    }

    /// Current project reference.
    #[must_use]
    pub const fn project(&self) -> &AnalysisProject {
        &self.project
    }

    /// Configured schedule path on disk, if any.
    #[must_use]
    pub fn schedule_path(&self) -> Option<&Path> {
        self.schedule_path.as_deref()
    }

    /// Resolved backup directory path.
    #[must_use]
    pub fn resolved_backup_dir(&self) -> PathBuf {
        if let Some(ref dir) = self.backup_dir {
            return dir.clone();
        }
        if let Some(ref p) = self.schedule_path
            && let Some(parent) = p.parent()
            && !parent.as_os_str().is_empty()
        {
            return parent.join(".solvarium-mcp-backups");
        }
        std::env::temp_dir().join("solvarium-mcp-backups")
    }

    /// Run F9 CPM recalculation without mutating saved state.
    pub fn compute_cpm(&self, data_date_override: Option<i32>) -> Result<ComputedSchedule, String> {
        if let Some(dd) = data_date_override {
            let mut clone = self.project.clone();
            clone.data_date = dd;
            compute_project_cpm(&clone)
        } else {
            compute_project_cpm(&self.project)
        }
    }

    /// Run DCMA 14-point schedule health assessment natively in Rust.
    #[must_use]
    pub fn compute_dcma(&self, thresholds: Option<DcmaThresholds>) -> DcmaResult {
        run_dcma14(&self.project, thresholds.as_ref())
    }

    /// Validate `ops` against a clone and compute a structured diff preview without mutating state.
    pub fn propose_edits(&self, ops: &[EditOperation]) -> Result<EditDiffPreview, String> {
        let (_, diff) = simulate_edits(&self.project, ops)?;
        Ok(diff)
    }

    /// Validate `ops`, write an automatic pre-edit backup snapshot, mutate state, and persist to disk.
    pub fn apply_edits(&mut self, ops: &[EditOperation]) -> Result<AppliedEdit, String> {
        let (next_project, diff) = simulate_edits(&self.project, ops)?;
        let backup_path = self.write_backup_snapshot()?;
        if let Some(ref path) = self.schedule_path {
            write_project_atomic(path, &next_project)?;
        }
        self.project = next_project;
        let computed = compute_project_cpm(&self.project)?;
        Ok(AppliedEdit {
            applied: true,
            backup_path: backup_path.display().to_string(),
            persisted_to: self.schedule_path.as_ref().map(|p| p.display().to_string()),
            diff,
            makespan: computed.makespan,
            critical_count: computed.critical_count,
        })
    }

    /// Run F9 CPM recalculation and persist computed start/finish dates (and optional data date) with a pre-edit snapshot.
    pub fn persist_f9(
        &mut self,
        data_date_override: Option<i32>,
    ) -> Result<(ComputedSchedule, String), String> {
        let mut next_project = self.project.clone();
        if let Some(dd) = data_date_override {
            next_project.data_date = dd;
        }
        let computed = compute_project_cpm(&next_project)?;
        for (act, row) in next_project
            .activities
            .iter_mut()
            .zip(computed.activities.iter())
        {
            act.start = Some(row.early_start);
            act.finish = Some(row.early_finish);
        }
        let backup_path = self.write_backup_snapshot()?;
        if let Some(ref path) = self.schedule_path {
            write_project_atomic(path, &next_project)?;
        }
        self.project = next_project;
        Ok((computed, backup_path.display().to_string()))
    }

    fn write_backup_snapshot(&mut self) -> Result<PathBuf, String> {
        self.backup_seq = self.backup_seq.saturating_add(1);
        let dir = self.resolved_backup_dir();
        fs::create_dir_all(&dir)
            .map_err(|e| format!("create backup dir {}: {e}", dir.display()))?;
        let stem = self
            .schedule_path
            .as_ref()
            .and_then(|p| p.file_stem())
            .and_then(|s| s.to_str())
            .filter(|s| !s.is_empty())
            .unwrap_or("schedule");
        let ts = now_ms();
        let file_name = format!("{stem}-pre-edit-{ts}-{}.json", self.backup_seq);
        let path = dir.join(file_name);
        let serialized = serde_json::to_string_pretty(&self.project)
            .map_err(|e| format!("serialize backup snapshot: {e}"))?;
        fs::write(&path, serialized)
            .map_err(|e| format!("write backup snapshot {}: {e}", path.display()))?;
        Ok(path)
    }
}

/// Compute CPM early/late dates, total float, and criticality using `solvarium_analysis::FastCpmKernel`.
pub fn compute_project_cpm(project: &AnalysisProject) -> Result<ComputedSchedule, String> {
    let mut kernel = FastCpmKernel::build(project, None)?;
    let durs = kernel.base_dur.clone();
    let rems = kernel.base_rem.clone();
    kernel.solve(&durs, &rems);

    let mut succ_map: HashMap<&str, Vec<String>> = HashMap::new();
    for act in &project.activities {
        for pred in &act.preds {
            succ_map
                .entry(pred.id.as_str())
                .or_default()
                .push(act.id.clone());
        }
    }

    let mut activities = Vec::with_capacity(project.activities.len());
    let mut critical_count = 0usize;
    for (idx, act) in project.activities.iter().enumerate() {
        let es = kernel.es[idx];
        let ef = kernel.ef[idx];
        let ls = kernel.ls[idx];
        let lf = kernel.lf[idx];
        let tf = kernel.tf[idx];
        let critical = kernel.crit[idx] != 0;
        if critical {
            critical_count += 1;
        }
        let cal = act
            .cal
            .clone()
            .unwrap_or_else(|| project.default_cal.clone());
        let early_start_date = project.start_date.as_deref().map(|sd| add_days_iso(sd, es));
        let early_finish_date = project.start_date.as_deref().map(|sd| add_days_iso(sd, ef));
        let succs = succ_map.remove(act.id.as_str()).unwrap_or_default();
        activities.push(ComputedActivity {
            id: act.id.clone(),
            name: act.name.clone(),
            wbs: act.wbs.clone(),
            dur: act.dur,
            remaining_dur: act.remaining_dur(),
            status: act.status,
            pct_complete: act.pct_complete,
            cal,
            early_start: es,
            early_finish: ef,
            late_start: ls,
            late_finish: lf,
            total_float: tf,
            critical,
            early_start_date,
            early_finish_date,
            preds: act.preds.clone(),
            succs,
        });
    }

    let finish_date = project
        .start_date
        .as_deref()
        .map(|sd| add_days_iso(sd, kernel.makespan));

    Ok(ComputedSchedule {
        activity_count: activities.len(),
        critical_count,
        data_date: project.data_date,
        start_date: project.start_date.clone(),
        makespan: kernel.makespan,
        makespan_wd: kernel.makespan_wd,
        finish_date,
        activities,
    })
}

fn simulate_edits(
    base: &AnalysisProject,
    ops: &[EditOperation],
) -> Result<(AnalysisProject, EditDiffPreview), String> {
    if ops.is_empty() {
        return Err("operations array must contain at least one edit operation".to_owned());
    }
    let before_cpm = compute_project_cpm(base)?;
    let mut next = base.clone();
    let mut changes: Vec<FieldDiff> = Vec::new();

    for (idx, op) in ops.iter().enumerate() {
        apply_one_op(&mut next, op, &mut changes)
            .map_err(|e| format!("operation[{idx}] failed: {e}"))?;
    }

    let after_cpm = compute_project_cpm(&next)
        .map_err(|e| format!("schedule invalid after proposed edits: {e}"))?;
    let critical_before: Vec<String> = before_cpm
        .activities
        .iter()
        .filter(|a| a.critical)
        .map(|a| a.id.clone())
        .collect();
    let critical_after: Vec<String> = after_cpm
        .activities
        .iter()
        .filter(|a| a.critical)
        .map(|a| a.id.clone())
        .collect();
    let makespan_delta = after_cpm.makespan - before_cpm.makespan;
    let summary = format!(
        "{} op(s), {} field change(s); makespan {} -> {} (delta {:+})",
        ops.len(),
        changes.len(),
        before_cpm.makespan,
        after_cpm.makespan,
        makespan_delta
    );
    let diff = EditDiffPreview {
        operation_count: ops.len(),
        changes,
        makespan_before: before_cpm.makespan,
        makespan_after: after_cpm.makespan,
        makespan_delta,
        critical_before,
        critical_after,
        summary,
    };
    Ok((next, diff))
}

fn apply_one_op(
    project: &mut AnalysisProject,
    op: &EditOperation,
    changes: &mut Vec<FieldDiff>,
) -> Result<(), String> {
    match op {
        EditOperation::UpdateActivity {
            id,
            name,
            wbs,
            dur,
            remain,
            status,
            pct_complete,
            cal,
        } => {
            let act = project
                .activities
                .iter_mut()
                .find(|a| a.id == *id)
                .ok_or_else(|| format!("activity '{id}' not found"))?;
            if let Some(new_name) = name
                && *new_name != act.name
            {
                changes.push(FieldDiff {
                    target: id.clone(),
                    field: "name".to_owned(),
                    before: json!(act.name),
                    after: json!(new_name),
                });
                act.name.clone_from(new_name);
            }
            if let Some(new_wbs) = wbs
                && *new_wbs != act.wbs
            {
                changes.push(FieldDiff {
                    target: id.clone(),
                    field: "wbs".to_owned(),
                    before: json!(act.wbs),
                    after: json!(new_wbs),
                });
                act.wbs.clone_from(new_wbs);
            }
            if let Some(new_dur) = dur {
                if *new_dur < 0 {
                    return Err(format!(
                        "duration for '{id}' cannot be negative ({new_dur})"
                    ));
                }
                if *new_dur != act.dur {
                    changes.push(FieldDiff {
                        target: id.clone(),
                        field: "dur".to_owned(),
                        before: json!(act.dur),
                        after: json!(new_dur),
                    });
                    act.dur = *new_dur;
                }
            }
            if let Some(new_rem) = remain {
                if *new_rem < 0 {
                    return Err(format!(
                        "remaining duration for '{id}' cannot be negative ({new_rem})"
                    ));
                }
                if act.remain != Some(*new_rem) {
                    changes.push(FieldDiff {
                        target: id.clone(),
                        field: "remain".to_owned(),
                        before: json!(act.remain),
                        after: json!(new_rem),
                    });
                    act.remain = Some(*new_rem);
                }
            }
            if let Some(new_status) = status
                && *new_status != act.status
            {
                changes.push(FieldDiff {
                    target: id.clone(),
                    field: "status".to_owned(),
                    before: json!(act.status),
                    after: json!(new_status),
                });
                act.status = *new_status;
            }
            if let Some(new_pct) = pct_complete {
                if !(*new_pct >= 0.0 && *new_pct <= 100.0) {
                    return Err(format!(
                        "pct_complete for '{id}' must be in 0..=100 (got {new_pct})"
                    ));
                }
                if (*new_pct - act.pct_complete).abs() > f64::EPSILON {
                    changes.push(FieldDiff {
                        target: id.clone(),
                        field: "pctComplete".to_owned(),
                        before: json!(act.pct_complete),
                        after: json!(new_pct),
                    });
                    act.pct_complete = *new_pct;
                }
            }
            if let Some(new_cal) = cal
                && act.cal.as_deref() != Some(new_cal.as_str())
            {
                changes.push(FieldDiff {
                    target: id.clone(),
                    field: "cal".to_owned(),
                    before: json!(act.cal),
                    after: json!(new_cal),
                });
                act.cal = Some(new_cal.clone());
            }
            Ok(())
        }
        EditOperation::AddActivity {
            id,
            name,
            wbs,
            dur,
            cal,
            preds,
        } => {
            if id.trim().is_empty() {
                return Err("activity id cannot be empty".to_owned());
            }
            if *dur < 0 {
                return Err(format!("duration for '{id}' cannot be negative ({dur})"));
            }
            if project.activities.iter().any(|a| a.id == *id) {
                return Err(format!("activity '{id}' already exists"));
            }
            for p in preds {
                if !project.activities.iter().any(|a| a.id == p.id) {
                    return Err(format!("predecessor '{}' does not exist", p.id));
                }
            }
            let act = AnalysisActivity {
                id: id.clone(),
                name: name.clone(),
                wbs: wbs.clone(),
                dur: *dur,
                remain: None,
                cal: cal.clone(),
                kind: None,
                status: ActivityStatus::NotStart,
                preds: preds.clone(),
                req: BTreeMap::new(),
                cstr: None,
                cstr2: None,
                act_start: None,
                act_finish: None,
                bl_start: None,
                bl_finish: None,
                cost: 0.0,
                act_cost: 0.0,
                pct_complete: 0.0,
                start: None,
                finish: None,
            };
            changes.push(FieldDiff {
                target: id.clone(),
                field: "activity".to_owned(),
                before: Value::Null,
                after: json!({ "id": id, "name": name, "wbs": wbs, "dur": dur }),
            });
            project.activities.push(act);
            Ok(())
        }
        EditOperation::DeleteActivity { id } => {
            let Some(pos) = project.activities.iter().position(|a| a.id == *id) else {
                return Err(format!("activity '{id}' not found"));
            };
            let removed = project.activities.remove(pos);
            for act in &mut project.activities {
                act.preds.retain(|p| p.id != *id);
            }
            changes.push(FieldDiff {
                target: id.clone(),
                field: "activity".to_owned(),
                before: json!({ "id": removed.id, "name": removed.name, "dur": removed.dur }),
                after: Value::Null,
            });
            Ok(())
        }
        EditOperation::AddLink {
            predecessor_id,
            successor_id,
            link_type,
            lag,
        } => {
            if predecessor_id == successor_id {
                return Err(format!("self-link on '{predecessor_id}' is not allowed"));
            }
            if !project.activities.iter().any(|a| a.id == *predecessor_id) {
                return Err(format!("predecessor '{predecessor_id}' not found"));
            }
            let succ = project
                .activities
                .iter_mut()
                .find(|a| a.id == *successor_id)
                .ok_or_else(|| format!("successor '{successor_id}' not found"))?;
            if succ.preds.iter().any(|p| p.id == *predecessor_id) {
                return Err(format!(
                    "link '{predecessor_id}' -> '{successor_id}' already exists"
                ));
            }
            let link = AnalysisLink {
                id: predecessor_id.clone(),
                kind: *link_type,
                lag: *lag,
            };
            succ.preds.push(link.clone());
            changes.push(FieldDiff {
                target: successor_id.clone(),
                field: "preds".to_owned(),
                before: Value::Null,
                after: json!(link),
            });
            Ok(())
        }
        EditOperation::RemoveLink {
            predecessor_id,
            successor_id,
        } => {
            let succ = project
                .activities
                .iter_mut()
                .find(|a| a.id == *successor_id)
                .ok_or_else(|| format!("successor '{successor_id}' not found"))?;
            let before_len = succ.preds.len();
            succ.preds.retain(|p| p.id != *predecessor_id);
            if succ.preds.len() == before_len {
                return Err(format!(
                    "link '{predecessor_id}' -> '{successor_id}' not found"
                ));
            }
            changes.push(FieldDiff {
                target: successor_id.clone(),
                field: "preds".to_owned(),
                before: json!({ "id": predecessor_id }),
                after: Value::Null,
            });
            Ok(())
        }
        EditOperation::SetDataDate { data_date } => {
            if *data_date < 0 {
                return Err(format!("data_date cannot be negative ({data_date})"));
            }
            if project.data_date != *data_date {
                changes.push(FieldDiff {
                    target: "project".to_owned(),
                    field: "dataDate".to_owned(),
                    before: json!(project.data_date),
                    after: json!(data_date),
                });
                project.data_date = *data_date;
            }
            Ok(())
        }
    }
}

fn load_project_file(path: &Path) -> Result<AnalysisProject, String> {
    let raw =
        fs::read_to_string(path).map_err(|e| format!("read schedule {}: {e}", path.display()))?;
    let val: Value = serde_json::from_str(&raw)
        .map_err(|e| format!("parse schedule JSON {}: {e}", path.display()))?;
    if let Some(inner) = val.get("project")
        && inner.is_object()
    {
        serde_json::from_value(inner.clone())
            .map_err(|e| format!("decode schedule project envelope: {e}"))
    } else {
        serde_json::from_value(val).map_err(|e| format!("decode schedule project: {e}"))
    }
}

fn write_project_atomic(path: &Path, project: &AnalysisProject) -> Result<(), String> {
    if let Some(parent) = path.parent()
        && !parent.as_os_str().is_empty()
    {
        fs::create_dir_all(parent)
            .map_err(|e| format!("create schedule dir {}: {e}", parent.display()))?;
    }
    let tmp = path.with_extension(format!("mcp-tmp-{}", now_ms()));
    let json =
        serde_json::to_string_pretty(project).map_err(|e| format!("serialize schedule: {e}"))?;
    fs::write(&tmp, json).map_err(|e| format!("write temp schedule {}: {e}", tmp.display()))?;
    fs::rename(&tmp, path)
        .map_err(|e| format!("rename {} -> {}: {e}", tmp.display(), path.display()))
}

/// Clean-room default sample schedule when `solvarium-mcp` starts without `--schedule`.
#[must_use]
pub fn default_sample_project() -> AnalysisProject {
    let mut r1 = BTreeMap::new();
    r1.insert("CREW_A".to_owned(), 2.0);
    let mut r2 = BTreeMap::new();
    r2.insert("CREW_A".to_owned(), 3.0);

    AnalysisProject {
        horizon: 180,
        default_cal: "wd5".to_owned(),
        data_date: 0,
        out_of_sequence: Default::default(),
        start_date: Some("2026-01-05".to_owned()),
        deadline_wd: Some(35),
        day_cost: 500.0,
        penalty_per_day: 1200.0,
        calendars: vec![AnalysisCalendar {
            id: "wd5".to_owned(),
            name: "Standard 5-Day".to_owned(),
            week: [1, 1, 1, 1, 1, 0, 0],
            day0: 1,
            horizon: 180,
            hours_per_day: 8.0,
            exceptions: vec![],
            work_exceptions: vec![],
        }],
        resources: vec![AnalysisResource {
            id: "CREW_A".to_owned(),
            name: "Installation Crew".to_owned(),
            cap: 4.0,
            rate: 120.0,
        }],
        activities: vec![
            AnalysisActivity {
                id: "A100".to_owned(),
                name: "Site Mobilisation".to_owned(),
                wbs: "1.1 Preliminaries".to_owned(),
                dur: 5,
                remain: None,
                cal: None,
                kind: None,
                status: ActivityStatus::NotStart,
                preds: vec![],
                req: r1.clone(),
                cstr: None,
                cstr2: None,
                act_start: None,
                act_finish: None,
                bl_start: Some(0),
                bl_finish: Some(5),
                cost: 6000.0,
                act_cost: 0.0,
                pct_complete: 0.0,
                start: None,
                finish: None,
            },
            AnalysisActivity {
                id: "A200".to_owned(),
                name: "Foundation Works".to_owned(),
                wbs: "1.2 Civil".to_owned(),
                dur: 10,
                remain: None,
                cal: None,
                kind: None,
                status: ActivityStatus::NotStart,
                preds: vec![AnalysisLink {
                    id: "A100".to_owned(),
                    kind: LinkKind::FS,
                    lag: 0,
                }],
                req: r2,
                cstr: None,
                cstr2: None,
                act_start: None,
                act_finish: None,
                bl_start: Some(5),
                bl_finish: Some(19),
                cost: 18_000.0,
                act_cost: 0.0,
                pct_complete: 0.0,
                start: None,
                finish: None,
            },
            AnalysisActivity {
                id: "A210".to_owned(),
                name: "Procurement & Fabrication".to_owned(),
                wbs: "1.3 Procurement".to_owned(),
                dur: 6,
                remain: None,
                cal: None,
                kind: None,
                status: ActivityStatus::NotStart,
                preds: vec![AnalysisLink {
                    id: "A100".to_owned(),
                    kind: LinkKind::FS,
                    lag: 0,
                }],
                req: r1.clone(),
                cstr: None,
                cstr2: None,
                act_start: None,
                act_finish: None,
                bl_start: Some(5),
                bl_finish: Some(13),
                cost: 12_000.0,
                act_cost: 0.0,
                pct_complete: 0.0,
                start: None,
                finish: None,
            },
            AnalysisActivity {
                id: "A300".to_owned(),
                name: "Structure Erection".to_owned(),
                wbs: "1.4 Mechanical".to_owned(),
                dur: 8,
                remain: None,
                cal: None,
                kind: None,
                status: ActivityStatus::NotStart,
                preds: vec![
                    AnalysisLink {
                        id: "A200".to_owned(),
                        kind: LinkKind::FS,
                        lag: 0,
                    },
                    AnalysisLink {
                        id: "A210".to_owned(),
                        kind: LinkKind::FS,
                        lag: 0,
                    },
                ],
                req: r1,
                cstr: None,
                cstr2: None,
                act_start: None,
                act_finish: None,
                bl_start: Some(19),
                bl_finish: Some(31),
                cost: 14_000.0,
                act_cost: 0.0,
                pct_complete: 0.0,
                start: None,
                finish: None,
            },
            AnalysisActivity {
                id: "M900".to_owned(),
                name: "Ready for Handover".to_owned(),
                wbs: "1.5 Commissioning".to_owned(),
                dur: 0,
                remain: None,
                cal: None,
                kind: None,
                status: ActivityStatus::NotStart,
                preds: vec![AnalysisLink {
                    id: "A300".to_owned(),
                    kind: LinkKind::FS,
                    lag: 0,
                }],
                req: BTreeMap::new(),
                cstr: None,
                cstr2: None,
                act_start: None,
                act_finish: None,
                bl_start: Some(31),
                bl_finish: Some(31),
                cost: 0.0,
                act_cost: 0.0,
                pct_complete: 0.0,
                start: None,
                finish: None,
            },
        ],
    }
}
