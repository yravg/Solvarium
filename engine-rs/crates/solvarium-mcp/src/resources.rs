//! MCP resource catalog and readers (`resources/list`, `resources/read`).

use serde_json::{Value, json};

use crate::audit::AuditLog;
use crate::safety::SafetyMode;
use crate::schedule::ScheduleStore;

/// Resource URI constants.
pub const URI_SUMMARY: &str = "solvarium://schedule/summary";
pub const URI_ACTIVITIES: &str = "solvarium://schedule/activities";
pub const URI_HEALTH: &str = "solvarium://schedule/health";
pub const URI_STATUS: &str = "solvarium://mcp/status";

/// MCP `resources/list` response payload.
#[must_use]
pub fn list_resources_json() -> Value {
    json!({
        "resources": [
            {
                "uri": URI_SUMMARY,
                "name": "Schedule Summary",
                "description": "High-level schedule metadata, makespan, data date, and active MCP safety mode.",
                "mimeType": "application/json"
            },
            {
                "uri": URI_ACTIVITIES,
                "name": "Schedule Activities",
                "description": "Full activity list with computed CPM early/late dates, float, and criticality.",
                "mimeType": "application/json"
            },
            {
                "uri": URI_HEALTH,
                "name": "DCMA 14-Point Health Report",
                "description": "Native Rust DCMA 14-point schedule quality scorecard.",
                "mimeType": "application/json"
            },
            {
                "uri": URI_STATUS,
                "name": "Desktop MCP Server Status & Audit Log",
                "description": "Active safety mode, schedule/backup paths, and recent MCP tool call audit entries.",
                "mimeType": "application/json"
            }
        ]
    })
}

/// Read one MCP resource by URI.
pub fn read_resource_json(
    uri: &str,
    store: &ScheduleStore,
    safety_mode: SafetyMode,
    audit: &AuditLog,
) -> Result<Value, String> {
    let body = match uri {
        URI_SUMMARY => {
            let computed = store.compute_cpm(None)?;
            json!({
                "schedulePath": store.schedule_path().map(|p| p.display().to_string()),
                "safetyMode": safety_mode,
                "activityCount": computed.activity_count,
                "criticalCount": computed.critical_count,
                "dataDate": computed.data_date,
                "startDate": computed.start_date,
                "finishDate": computed.finish_date,
                "makespan": computed.makespan,
                "makespanWd": computed.makespan_wd,
            })
        }
        URI_ACTIVITIES => {
            let computed = store.compute_cpm(None)?;
            serde_json::to_value(computed).map_err(|e| format!("encode activities: {e}"))?
        }
        URI_HEALTH => {
            let dcma = store.compute_dcma(None);
            serde_json::to_value(dcma).map_err(|e| format!("encode health: {e}"))?
        }
        URI_STATUS => {
            json!({
                "server": "solvarium-mcp",
                "version": env!("CARGO_PKG_VERSION"),
                "safetyMode": safety_mode,
                "schedulePath": store.schedule_path().map(|p| p.display().to_string()),
                "backupDir": store.resolved_backup_dir().display().to_string(),
                "auditCount": audit.len(),
                "recentAudit": audit.recent(25),
            })
        }
        other => return Err(format!("unknown resource URI '{other}'")),
    };

    let text =
        serde_json::to_string_pretty(&body).map_err(|e| format!("serialize resource: {e}"))?;
    Ok(json!({
        "contents": [
            {
                "uri": uri,
                "mimeType": "application/json",
                "text": text
            }
        ]
    }))
}
