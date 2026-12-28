//! MCP tool catalog and execution handlers for `solvarium-mcp`.

use serde_json::{Value, json};
use solvarium_analysis::DcmaThresholds;

use crate::safety::ToolTier;
use crate::schedule::{EditOperation, ScheduleStore};

/// Tool execution output (payload + optional backup path + human-readable audit summary).
#[derive(Debug, Clone)]
pub struct ToolOutcome {
    pub payload: Value,
    pub summary: String,
    pub backup_path: Option<String>,
}

/// Tool call failure kind.
#[derive(Debug, Clone)]
pub enum ToolError {
    UnknownTool(String),
    InvalidParams(String),
    Execution(String),
}

/// Determine the required safety tier for a tool call.
#[must_use]
pub fn tool_tier(name: &str, args: &Value) -> Option<ToolTier> {
    match name {
        "list_activities" | "get_activity" | "get_critical_path" | "get_schedule_health" => {
            Some(ToolTier::Read)
        }
        "propose_schedule_edit" => Some(ToolTier::Propose),
        "apply_schedule_edit" => Some(ToolTier::Apply),
        "run_f9_schedule" => {
            let persist = args
                .get("persist")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            if persist {
                Some(ToolTier::Apply)
            } else {
                Some(ToolTier::Read)
            }
        }
        _ => None,
    }
}

/// MCP `tools/list` catalog describing all 7 core scheduling tools.
#[must_use]
pub fn list_tools_json() -> Value {
    json!({
        "tools": [
            {
                "name": "list_activities",
                "description": "List schedule activities with computed CPM early/late dates, total float, and criticality. Supports optional WBS, status, critical-only, and text filters.",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "wbs": { "type": "string", "description": "Filter by WBS substring (case-insensitive)." },
                        "status": { "type": "string", "enum": ["NotStart", "Active", "Complete"] },
                        "critical_only": { "type": "boolean", "default": false },
                        "search": { "type": "string", "description": "Match activity ID or name substring." },
                        "limit": { "type": "integer", "minimum": 1, "maximum": 500, "default": 100 },
                        "offset": { "type": "integer", "minimum": 0, "default": 0 }
                    },
                    "additionalProperties": false
                },
                "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true }
            },
            {
                "name": "get_activity",
                "description": "Return full details, predecessors, successors, and CPM dates for a single activity by ID.",
                "inputSchema": {
                    "type": "object",
                    "required": ["activity_id"],
                    "properties": {
                        "activity_id": { "type": "string", "description": "Exact activity ID (e.g. A100)." }
                    },
                    "additionalProperties": false
                },
                "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true }
            },
            {
                "name": "get_critical_path",
                "description": "Compute and return the schedule critical path (or near-critical activities within float_threshold working days).",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "float_threshold": { "type": "integer", "default": 0, "description": "Include activities with total_float <= float_threshold." }
                    },
                    "additionalProperties": false
                },
                "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true }
            },
            {
                "name": "get_schedule_health",
                "description": "Run the DCMA 14-point schedule health assessment natively in Rust and return per-check status, counts, and failing activity IDs.",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "thresholds": { "type": "object", "description": "Optional DCMA threshold overrides." }
                    },
                    "additionalProperties": false
                },
                "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true }
            },
            {
                "name": "propose_schedule_edit",
                "description": "Validate edit operations on a dry-run clone and return a structured field + CPM impact diff preview without mutating the saved schedule. Requires safety mode 'propose-only' or 'apply'.",
                "inputSchema": {
                    "type": "object",
                    "required": ["operations"],
                    "properties": {
                        "reason": { "type": "string", "description": "Short rationale for the proposed edit." },
                        "operations": {
                            "type": "array",
                            "minItems": 1,
                            "items": { "type": "object" },
                            "description": "List of operations: update_activity, add_activity, delete_activity, add_link, remove_link, set_data_date."
                        }
                    },
                    "additionalProperties": false
                },
                "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true }
            },
            {
                "name": "apply_schedule_edit",
                "description": "Apply validated schedule edit operations with an automatic pre-edit backup snapshot before writing to disk. Requires safety mode 'apply'.",
                "inputSchema": {
                    "type": "object",
                    "required": ["operations"],
                    "properties": {
                        "reason": { "type": "string", "description": "Short rationale recorded in the audit log." },
                        "operations": {
                            "type": "array",
                            "minItems": 1,
                            "items": { "type": "object" }
                        }
                    },
                    "additionalProperties": false
                },
                "annotations": { "readOnlyHint": false, "destructiveHint": true, "idempotentHint": false }
            },
            {
                "name": "run_f9_schedule",
                "description": "Run F9 CPM forward/backward pass recalculation. Set persist=true (requires 'apply' mode) to snapshot and save computed dates back to the schedule file.",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "data_date": { "type": "integer", "minimum": 0, "description": "Optional data date day index override." },
                        "persist": { "type": "boolean", "default": false, "description": "Persist computed dates to disk (requires 'apply' safety mode)." }
                    },
                    "additionalProperties": false
                },
                "annotations": { "readOnlyHint": false, "destructiveHint": false, "idempotentHint": true }
            }
        ]
    })
}

/// Execute a validated tool call against `store`.
pub fn execute_tool(
    store: &mut ScheduleStore,
    name: &str,
    args: &Value,
) -> Result<ToolOutcome, ToolError> {
    match name {
        "list_activities" => handle_list_activities(store, args),
        "get_activity" => handle_get_activity(store, args),
        "get_critical_path" => handle_get_critical_path(store, args),
        "get_schedule_health" => handle_get_schedule_health(store, args),
        "propose_schedule_edit" => handle_propose_schedule_edit(store, args),
        "apply_schedule_edit" => handle_apply_schedule_edit(store, args),
        "run_f9_schedule" => handle_run_f9_schedule(store, args),
        other => Err(ToolError::UnknownTool(format!("unknown tool '{other}'"))),
    }
}

fn handle_list_activities(store: &ScheduleStore, args: &Value) -> Result<ToolOutcome, ToolError> {
    let computed = store.compute_cpm(None).map_err(ToolError::Execution)?;
    let wbs_filter = args
        .get("wbs")
        .and_then(Value::as_str)
        .map(str::to_ascii_lowercase);
    let status_filter = args.get("status").and_then(Value::as_str);
    let critical_only = args
        .get("critical_only")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let search_filter = args
        .get("search")
        .and_then(Value::as_str)
        .map(str::to_ascii_lowercase);
    let limit = args
        .get("limit")
        .and_then(Value::as_u64)
        .and_then(|v| usize::try_from(v).ok())
        .unwrap_or(100)
        .clamp(1, 500);
    let offset = args
        .get("offset")
        .and_then(Value::as_u64)
        .and_then(|v| usize::try_from(v).ok())
        .unwrap_or(0);

    let filtered: Vec<_> = computed
        .activities
        .into_iter()
        .filter(|a| {
            if critical_only && !a.critical {
                return false;
            }
            if let Some(st) = status_filter
                && !a.status.as_str().eq_ignore_ascii_case(st)
            {
                return false;
            }
            if let Some(ref wf) = wbs_filter
                && !a.wbs.to_ascii_lowercase().contains(wf)
            {
                return false;
            }
            if let Some(ref sf) = search_filter
                && !a.id.to_ascii_lowercase().contains(sf)
                && !a.name.to_ascii_lowercase().contains(sf)
            {
                return false;
            }
            true
        })
        .collect();

    let total = filtered.len();
    let page: Vec<_> = filtered.into_iter().skip(offset).take(limit).collect();
    let count = page.len();
    Ok(ToolOutcome {
        payload: json!({
            "total": total,
            "offset": offset,
            "limit": limit,
            "makespan": computed.makespan,
            "activities": page,
        }),
        summary: format!("listed {count} of {total} activities"),
        backup_path: None,
    })
}

fn handle_get_activity(store: &ScheduleStore, args: &Value) -> Result<ToolOutcome, ToolError> {
    let id = args
        .get("activity_id")
        .or_else(|| args.get("id"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| {
            ToolError::InvalidParams("missing required parameter 'activity_id'".into())
        })?;
    let computed = store.compute_cpm(None).map_err(ToolError::Execution)?;
    let Some(act) = computed.activities.into_iter().find(|a| a.id == id) else {
        return Err(ToolError::InvalidParams(format!(
            "activity '{id}' not found"
        )));
    };
    Ok(ToolOutcome {
        payload: json!({ "activity": act }),
        summary: format!("fetched activity {id}"),
        backup_path: None,
    })
}

fn handle_get_critical_path(store: &ScheduleStore, args: &Value) -> Result<ToolOutcome, ToolError> {
    let threshold = args
        .get("float_threshold")
        .and_then(Value::as_i64)
        .and_then(|v| i32::try_from(v).ok())
        .unwrap_or(0);
    let computed = store.compute_cpm(None).map_err(ToolError::Execution)?;
    let mut path: Vec<_> = computed
        .activities
        .into_iter()
        .filter(|a| a.total_float <= threshold)
        .collect();
    path.sort_by(|a, b| {
        a.early_start
            .cmp(&b.early_start)
            .then_with(|| a.id.cmp(&b.id))
    });
    let count = path.len();
    Ok(ToolOutcome {
        payload: json!({
            "floatThreshold": threshold,
            "makespan": computed.makespan,
            "makespanWd": computed.makespan_wd,
            "startDate": computed.start_date,
            "finishDate": computed.finish_date,
            "count": count,
            "activities": path,
        }),
        summary: format!(
            "critical path has {count} activity(s), makespan {}",
            computed.makespan
        ),
        backup_path: None,
    })
}

fn handle_get_schedule_health(
    store: &ScheduleStore,
    args: &Value,
) -> Result<ToolOutcome, ToolError> {
    let thresholds = match args.get("thresholds") {
        Some(v) if !v.is_null() => Some(
            serde_json::from_value::<DcmaThresholds>(v.clone())
                .map_err(|e| ToolError::InvalidParams(format!("invalid thresholds: {e}")))?,
        ),
        _ => None,
    };
    let dcma = store.compute_dcma(thresholds);
    let passed = dcma.counts.pass;
    let warned = dcma.counts.warn;
    let failed = dcma.counts.fail;
    let scorable = passed + warned + failed;
    let score_pct = if scorable > 0 {
        (f64::from(passed as u32) / f64::from(scorable as u32)) * 100.0
    } else {
        100.0
    };
    let payload = json!({
        "standard": "DCMA-14",
        "scorePct": (score_pct * 10.0).round() / 10.0,
        "report": dcma,
    });
    Ok(ToolOutcome {
        payload,
        summary: format!("DCMA health: {passed} pass, {warned} warn, {failed} fail"),
        backup_path: None,
    })
}

fn parse_operations(args: &Value) -> Result<Vec<EditOperation>, ToolError> {
    let ops_val = args.get("operations").ok_or_else(|| {
        ToolError::InvalidParams("missing required parameter 'operations'".into())
    })?;
    serde_json::from_value::<Vec<EditOperation>>(ops_val.clone())
        .map_err(|e| ToolError::InvalidParams(format!("invalid operations: {e}")))
}

fn handle_propose_schedule_edit(
    store: &ScheduleStore,
    args: &Value,
) -> Result<ToolOutcome, ToolError> {
    let ops = parse_operations(args)?;
    let reason = args
        .get("reason")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_owned();
    let diff = store.propose_edits(&ops).map_err(ToolError::Execution)?;
    let summary = format!("proposed edit (dry-run): {}", diff.summary);
    Ok(ToolOutcome {
        payload: json!({
            "dryRun": true,
            "mutated": false,
            "reason": reason,
            "diff": diff,
        }),
        summary,
        backup_path: None,
    })
}

fn handle_apply_schedule_edit(
    store: &mut ScheduleStore,
    args: &Value,
) -> Result<ToolOutcome, ToolError> {
    let ops = parse_operations(args)?;
    let reason = args
        .get("reason")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_owned();
    let applied = store.apply_edits(&ops).map_err(ToolError::Execution)?;
    let backup = applied.backup_path.clone();
    let summary = format!("applied edit: {} (backup: {backup})", applied.diff.summary);
    Ok(ToolOutcome {
        payload: json!({
            "applied": applied.applied,
            "reason": reason,
            "backupPath": applied.backup_path,
            "persistedTo": applied.persisted_to,
            "makespan": applied.makespan,
            "criticalCount": applied.critical_count,
            "diff": applied.diff,
        }),
        summary,
        backup_path: Some(backup),
    })
}

fn handle_run_f9_schedule(
    store: &mut ScheduleStore,
    args: &Value,
) -> Result<ToolOutcome, ToolError> {
    let data_date = match args.get("data_date") {
        Some(v) if !v.is_null() => {
            let dd = v
                .as_i64()
                .and_then(|n| i32::try_from(n).ok())
                .ok_or_else(|| ToolError::InvalidParams("data_date must be an integer".into()))?;
            if dd < 0 {
                return Err(ToolError::InvalidParams(
                    "data_date cannot be negative".into(),
                ));
            }
            Some(dd)
        }
        _ => None,
    };
    let persist = args
        .get("persist")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    if persist {
        let (computed, backup_path) = store.persist_f9(data_date).map_err(ToolError::Execution)?;
        let summary = format!(
            "F9 persisted: makespan {}, {} critical (backup: {backup_path})",
            computed.makespan, computed.critical_count
        );
        Ok(ToolOutcome {
            payload: json!({
                "persisted": true,
                "backupPath": backup_path,
                "schedule": computed,
            }),
            summary,
            backup_path: Some(backup_path),
        })
    } else {
        let computed = store.compute_cpm(data_date).map_err(ToolError::Execution)?;
        let summary = format!(
            "F9 recalculated (read-only): makespan {}, {} critical",
            computed.makespan, computed.critical_count
        );
        Ok(ToolOutcome {
            payload: json!({
                "persisted": false,
                "schedule": computed,
            }),
            summary,
            backup_path: None,
        })
    }
}
