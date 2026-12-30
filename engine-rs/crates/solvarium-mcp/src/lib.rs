//! `solvarium-mcp`: Dedicated Desktop Model Context Protocol (MCP) stdio JSON-RPC 2.0 server
//! in Rust with three-tier safety-mode enforcement (`read-only`, `propose-only`, `apply`),
//! native Rust CPM & DCMA 14-point checks, automatic pre-edit backup snapshots, and audit logging.

pub mod audit;
pub mod protocol;
pub mod resources;
pub mod safety;
pub mod schedule;
pub mod tools;

// Re-export pure plugin/agent safety & validation modules ported in Parity Swarms #44, #46 & #47
pub use solvarium_core::agent_sanitize as sanitize;
pub use solvarium_core::agent_tiers as tiers;
pub use solvarium_core::plugin_cmd_diff as cmd_diff;
pub use solvarium_core::plugin_commands as commands;
pub use solvarium_core::plugin_dev_editor as dev_editor;
pub use solvarium_core::plugin_engine_rule as engine_rule;
pub use solvarium_core::plugin_ext_edits as ext_edits;
pub use solvarium_core::plugin_guard as guard;
pub use solvarium_core::plugin_make_mod as make_mod;
pub use solvarium_core::plugin_manifest as manifest;
pub use solvarium_core::plugin_policy as policy;
pub use solvarium_core::plugin_rule_points as rule_points;
pub use solvarium_core::plugin_scan as scan;
pub use solvarium_core::plugin_shared_core as shared_core;
pub use solvarium_core::plugin_view_tree as view_tree;
pub use solvarium_core::plugin_wasm_rule as wasm_rule;

use std::io::{BufRead, Write};
use std::path::PathBuf;
use std::time::Instant;

use serde_json::{Value, json};

use crate::audit::{AuditDecision, AuditLog};
use crate::protocol::{
    ERR_INTERNAL, ERR_INVALID_PARAMS, ERR_INVALID_REQUEST, ERR_METHOD_NOT_FOUND, ERR_PARSE,
    ERR_SAFETY_BLOCKED, JsonRpcRequest, JsonRpcResponse, MAX_MESSAGE_BYTES, MCP_PROTOCOL_VERSION,
    ReadOutcome, read_message_checked, write_response,
};
use crate::safety::{PolicyCheck, SafetyMode, check_tool_policy, load_mode_override};
use crate::schedule::ScheduleStore;
use crate::tools::{ToolError, execute_tool, list_tools_json, tool_tier};

/// Runtime configuration for [`McpServer`].
#[derive(Debug, Clone)]
pub struct ServerConfig {
    pub safety_mode: SafetyMode,
    pub schedule_path: Option<PathBuf>,
    pub backup_dir: Option<PathBuf>,
    pub audit_log_path: Option<PathBuf>,
    pub safety_config_path: Option<PathBuf>,
}

impl Default for ServerConfig {
    fn default() -> Self {
        Self {
            safety_mode: SafetyMode::ReadOnly,
            schedule_path: None,
            backup_dir: None,
            audit_log_path: None,
            safety_config_path: None,
        }
    }
}

/// Stateful Desktop MCP JSON-RPC 2.0 server.
pub struct McpServer {
    mode: SafetyMode,
    safety_config_path: Option<PathBuf>,
    store: ScheduleStore,
    audit: AuditLog,
}

impl McpServer {
    /// Construct a server from [`ServerConfig`].
    pub fn from_config(config: ServerConfig) -> Result<Self, String> {
        let initial_mode = config
            .safety_config_path
            .as_deref()
            .and_then(load_mode_override)
            .unwrap_or(config.safety_mode);
        let store = ScheduleStore::load(config.schedule_path, config.backup_dir)?;
        let audit = AuditLog::new(200, config.audit_log_path);
        Ok(Self {
            mode: initial_mode,
            safety_config_path: config.safety_config_path,
            store,
            audit,
        })
    }

    /// Construct a server directly around an existing [`ScheduleStore`] (useful for tests).
    #[must_use]
    pub fn with_store(
        store: ScheduleStore,
        mode: SafetyMode,
        safety_config_path: Option<PathBuf>,
        audit_log_path: Option<PathBuf>,
    ) -> Self {
        Self {
            mode,
            safety_config_path,
            store,
            audit: AuditLog::new(200, audit_log_path),
        }
    }

    /// Active safety mode (refreshing from `safety_config_path` if configured).
    pub fn active_mode(&mut self) -> SafetyMode {
        if let Some(ref cfg_path) = self.safety_config_path
            && let Some(override_mode) = load_mode_override(cfg_path)
        {
            self.mode = override_mode;
        }
        self.mode
    }

    /// Directly set the active safety mode.
    pub const fn set_mode(&mut self, mode: SafetyMode) {
        self.mode = mode;
    }

    /// Access the recorded audit log.
    #[must_use]
    pub const fn audit(&self) -> &AuditLog {
        &self.audit
    }

    /// Access the underlying schedule store.
    #[must_use]
    pub const fn store(&self) -> &ScheduleStore {
        &self.store
    }

    /// Handle a raw JSON-RPC 2.0 text frame. Returns `None` for notifications (requests with no `id`).
    pub fn handle_raw(&mut self, raw: &str) -> Option<JsonRpcResponse> {
        let val: Value = match serde_json::from_str(raw) {
            Ok(v) => v,
            Err(e) => {
                return Some(JsonRpcResponse::err(
                    Value::Null,
                    ERR_PARSE,
                    format!("parse error: {e}"),
                    None,
                ));
            }
        };
        let req_id = val
            .as_object()
            .and_then(|o| o.get("id"))
            .cloned()
            .unwrap_or(Value::Null);
        let req: JsonRpcRequest = match serde_json::from_value(val) {
            Ok(r) => r,
            Err(e) => {
                return Some(JsonRpcResponse::err(
                    req_id,
                    ERR_INVALID_REQUEST,
                    format!("invalid request: {e}"),
                    None,
                ));
            }
        };
        self.handle_request(&req)
    }

    /// Handle a parsed JSON-RPC 2.0 request.
    pub fn handle_request(&mut self, req: &JsonRpcRequest) -> Option<JsonRpcResponse> {
        // Notifications omit `id` and never produce a response.
        let id = req.id.clone()?;
        if req.jsonrpc != "2.0" {
            return Some(JsonRpcResponse::err(
                id,
                ERR_INVALID_REQUEST,
                "jsonrpc must be '2.0'",
                None,
            ));
        }

        match req.method.as_str() {
            "initialize" => Some(self.handle_initialize(id)),
            "ping" => Some(JsonRpcResponse::ok(id, json!({}))),
            "tools/list" => Some(JsonRpcResponse::ok(id, list_tools_json())),
            "tools/call" => Some(self.handle_tools_call(id, &req.params)),
            "resources/list" => Some(JsonRpcResponse::ok(id, resources::list_resources_json())),
            "resources/read" => Some(self.handle_resources_read(id, &req.params)),
            other => Some(JsonRpcResponse::err(
                id,
                ERR_METHOD_NOT_FOUND,
                format!("method '{other}' not found"),
                None,
            )),
        }
    }

    /// Run the blocking stdio MCP JSON-RPC loop until EOF on `reader`.
    pub fn serve_stdio<R: BufRead, W: Write>(
        &mut self,
        reader: &mut R,
        writer: &mut W,
    ) -> Result<(), String> {
        while let Some(outcome) = read_message_checked(reader)? {
            match outcome {
                ReadOutcome::Message(payload, framing) => {
                    if let Some(resp) = self.handle_raw(&payload) {
                        write_response(writer, &resp, framing)?;
                    }
                }
                ReadOutcome::Oversized { len, framing } => {
                    let resp = JsonRpcResponse::err(
                        Value::Null,
                        ERR_INVALID_REQUEST,
                        format!(
                            "message size {len} exceeds maximum allowed {MAX_MESSAGE_BYTES} bytes"
                        ),
                        None,
                    );
                    write_response(writer, &resp, framing)?;
                }
                ReadOutcome::InvalidUtf8 { framing } => {
                    let resp =
                        JsonRpcResponse::err(Value::Null, ERR_PARSE, "invalid UTF-8 payload", None);
                    write_response(writer, &resp, framing)?;
                }
            }
        }
        Ok(())
    }

    fn handle_initialize(&mut self, id: Value) -> JsonRpcResponse {
        let mode = self.active_mode();
        JsonRpcResponse::ok(
            id,
            json!({
                "protocolVersion": MCP_PROTOCOL_VERSION,
                "capabilities": {
                    "tools": { "listChanged": false },
                    "resources": { "subscribe": false, "listChanged": false }
                },
                "serverInfo": {
                    "name": "solvarium-mcp",
                    "version": env!("CARGO_PKG_VERSION")
                },
                "instructions": format!(
                    "Solvarium Desktop MCP Server running in '{mode}' safety mode. Use list_activities, get_activity, get_critical_path, get_schedule_health, propose_schedule_edit, apply_schedule_edit, and run_f9_schedule."
                )
            }),
        )
    }

    fn handle_tools_call(&mut self, id: Value, params: &Value) -> JsonRpcResponse {
        let t0 = Instant::now();
        let mode = self.active_mode();
        let Some(name) = params
            .get("name")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
        else {
            return JsonRpcResponse::err(
                id,
                ERR_INVALID_PARAMS,
                "tools/call requires a non-empty 'name' parameter",
                None,
            );
        };
        let args = params
            .get("arguments")
            .cloned()
            .unwrap_or_else(|| json!({}));

        let Some(tier) = tool_tier(name, &args) else {
            let ms = elapsed_ms(t0);
            self.audit
                .record(name, mode, AuditDecision::Error, ms, "unknown tool", None);
            return JsonRpcResponse::err(
                id,
                ERR_INVALID_PARAMS,
                format!("unknown tool '{name}'"),
                None,
            );
        };

        if let PolicyCheck::Blocked { message } = check_tool_policy(mode, name, tier) {
            let ms = elapsed_ms(t0);
            self.audit.record(
                name,
                mode,
                AuditDecision::Blocked,
                ms,
                message.clone(),
                None,
            );
            return JsonRpcResponse::err(
                id,
                ERR_SAFETY_BLOCKED,
                message,
                Some(json!({
                    "code": "SAFETY_MODE_BLOCKED",
                    "safetyMode": mode,
                    "tool": name,
                    "requiredTier": tier,
                })),
            );
        }

        match execute_tool(&mut self.store, name, &args) {
            Ok(outcome) => {
                let ms = elapsed_ms(t0);
                self.audit.record(
                    name,
                    mode,
                    AuditDecision::Allowed,
                    ms,
                    outcome.summary,
                    outcome.backup_path,
                );
                let text = serde_json::to_string_pretty(&outcome.payload)
                    .unwrap_or_else(|_| "{}".to_owned());
                JsonRpcResponse::ok(
                    id,
                    json!({
                        "content": [
                            { "type": "text", "text": text }
                        ],
                        "structuredContent": outcome.payload,
                        "isError": false
                    }),
                )
            }
            Err(ToolError::UnknownTool(msg)) => {
                let ms = elapsed_ms(t0);
                self.audit
                    .record(name, mode, AuditDecision::Error, ms, msg.clone(), None);
                JsonRpcResponse::err(id, ERR_INVALID_PARAMS, msg, None)
            }
            Err(ToolError::InvalidParams(msg)) => {
                let ms = elapsed_ms(t0);
                self.audit
                    .record(name, mode, AuditDecision::Error, ms, msg.clone(), None);
                JsonRpcResponse::err(id, ERR_INVALID_PARAMS, msg, None)
            }
            Err(ToolError::Execution(msg)) => {
                let ms = elapsed_ms(t0);
                self.audit
                    .record(name, mode, AuditDecision::Error, ms, msg.clone(), None);
                JsonRpcResponse::err(id, ERR_INTERNAL, msg, None)
            }
        }
    }

    fn handle_resources_read(&mut self, id: Value, params: &Value) -> JsonRpcResponse {
        let mode = self.active_mode();
        let Some(uri) = params
            .get("uri")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
        else {
            return JsonRpcResponse::err(
                id,
                ERR_INVALID_PARAMS,
                "resources/read requires a non-empty 'uri' parameter",
                None,
            );
        };
        match resources::read_resource_json(uri, &self.store, mode, &self.audit) {
            Ok(res) => JsonRpcResponse::ok(id, res),
            Err(msg) => JsonRpcResponse::err(id, ERR_INVALID_PARAMS, msg, None),
        }
    }
}

fn elapsed_ms(t0: Instant) -> u64 {
    u64::try_from(t0.elapsed().as_millis()).unwrap_or(u64::MAX)
}

#[cfg(test)]
#[allow(clippy::expect_used, clippy::unwrap_used, clippy::panic)]
mod tests {
    use super::*;
    use std::fs;
    use std::io::Cursor;

    fn temp_workspace(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "solvarium-mcp-test-{name}-{}-{}",
            std::process::id(),
            crate::audit::now_ms()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("create temp test dir");
        dir
    }

    fn write_sample_schedule(dir: &std::path::Path) -> PathBuf {
        let path = dir.join("project.json");
        let project = crate::schedule::default_sample_project();
        fs::write(&path, serde_json::to_string_pretty(&project).expect("json"))
            .expect("write schedule");
        path
    }

    fn call(srv: &mut McpServer, id: i64, method: &str, params: Value) -> JsonRpcResponse {
        let raw = serde_json::to_string(&json!({
            "jsonrpc": "2.0",
            "id": id,
            "method": method,
            "params": params
        }))
        .expect("serialize request");
        srv.handle_raw(&raw).expect("response")
    }

    #[test]
    fn initialize_tools_and_resources_protocol() {
        let mut srv = McpServer::from_config(ServerConfig::default()).expect("server");
        let init = call(&mut srv, 1, "initialize", json!({}));
        let res = init.result.expect("init result");
        assert_eq!(res["protocolVersion"], MCP_PROTOCOL_VERSION);
        assert_eq!(res["serverInfo"]["name"], "solvarium-mcp");

        // Notification must emit no response
        assert!(
            srv.handle_raw(r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#)
                .is_none()
        );

        let tools = call(&mut srv, 2, "tools/list", json!({}))
            .result
            .expect("tools/list");
        let names: Vec<&str> = tools["tools"]
            .as_array()
            .expect("array")
            .iter()
            .filter_map(|t| t["name"].as_str())
            .collect();
        assert_eq!(
            names,
            vec![
                "list_activities",
                "get_activity",
                "get_critical_path",
                "get_schedule_health",
                "propose_schedule_edit",
                "apply_schedule_edit",
                "run_f9_schedule"
            ]
        );

        let rlist = call(&mut srv, 3, "resources/list", json!({}))
            .result
            .expect("resources/list");
        assert_eq!(rlist["resources"].as_array().expect("resources").len(), 4);

        let summary = call(
            &mut srv,
            4,
            "resources/read",
            json!({ "uri": resources::URI_SUMMARY }),
        )
        .result
        .expect("read summary");
        let text = summary["contents"][0]["text"].as_str().expect("text");
        let parsed: Value = serde_json::from_str(text).expect("summary json");
        assert_eq!(parsed["activityCount"], 5);
        assert_eq!(parsed["safetyMode"], "read-only");
    }

    #[test]
    fn read_tools_return_cpm_and_dcma_health() {
        let mut srv = McpServer::from_config(ServerConfig::default()).expect("server");

        let list = call(
            &mut srv,
            1,
            "tools/call",
            json!({ "name": "list_activities", "arguments": { "critical_only": true } }),
        )
        .result
        .expect("list_activities");
        assert!(list["structuredContent"]["total"].as_u64().expect("total") >= 3);

        let act = call(
            &mut srv,
            2,
            "tools/call",
            json!({ "name": "get_activity", "arguments": { "activity_id": "A200" } }),
        )
        .result
        .expect("get_activity");
        assert_eq!(act["structuredContent"]["activity"]["id"], "A200");
        assert_eq!(act["structuredContent"]["activity"]["dur"], 10);

        let cp = call(
            &mut srv,
            3,
            "tools/call",
            json!({ "name": "get_critical_path", "arguments": {} }),
        )
        .result
        .expect("get_critical_path");
        let cp_ids: Vec<&str> = cp["structuredContent"]["activities"]
            .as_array()
            .expect("cp acts")
            .iter()
            .filter_map(|a| a["id"].as_str())
            .collect();
        assert!(cp_ids.contains(&"A100"));
        assert!(cp_ids.contains(&"A200"));
        assert!(cp_ids.contains(&"A300"));
        assert!(!cp_ids.contains(&"A210"));

        let health = call(
            &mut srv,
            4,
            "tools/call",
            json!({ "name": "get_schedule_health", "arguments": {} }),
        )
        .result
        .expect("get_schedule_health");
        assert_eq!(health["structuredContent"]["standard"], "DCMA-14");
        assert_eq!(health["structuredContent"]["report"]["ok"], true);

        let f9 = call(
            &mut srv,
            5,
            "tools/call",
            json!({ "name": "run_f9_schedule", "arguments": {} }),
        )
        .result
        .expect("run_f9_schedule");
        assert_eq!(f9["structuredContent"]["persisted"], false);
        assert!(
            f9["structuredContent"]["schedule"]["makespan"]
                .as_i64()
                .unwrap()
                > 0
        );
    }

    #[test]
    fn read_only_mode_blocks_propose_and_apply_and_records_audit() {
        let dir = temp_workspace("readonly");
        let sched = write_sample_schedule(&dir);
        let original = fs::read_to_string(&sched).expect("read original");

        let mut srv = McpServer::from_config(ServerConfig {
            safety_mode: SafetyMode::ReadOnly,
            schedule_path: Some(sched.clone()),
            backup_dir: Some(dir.join("backups")),
            audit_log_path: Some(dir.join("audit.jsonl")),
            safety_config_path: None,
        })
        .expect("server");

        let propose_resp = call(
            &mut srv,
            10,
            "tools/call",
            json!({
                "name": "propose_schedule_edit",
                "arguments": {
                    "operations": [{ "op": "update_activity", "id": "A200", "dur": 15 }]
                }
            }),
        );
        let err = propose_resp.error.expect("propose blocked in read-only");
        assert_eq!(err.code, ERR_SAFETY_BLOCKED);
        assert!(err.message.contains("read-only"));

        let apply_resp = call(
            &mut srv,
            11,
            "tools/call",
            json!({
                "name": "apply_schedule_edit",
                "arguments": {
                    "operations": [{ "op": "update_activity", "id": "A200", "dur": 15 }]
                }
            }),
        );
        let err2 = apply_resp.error.expect("apply blocked in read-only");
        assert_eq!(err2.code, ERR_SAFETY_BLOCKED);

        let f9_persist_resp = call(
            &mut srv,
            12,
            "tools/call",
            json!({
                "name": "run_f9_schedule",
                "arguments": { "persist": true }
            }),
        );
        assert_eq!(
            f9_persist_resp.error.expect("persist blocked").code,
            ERR_SAFETY_BLOCKED
        );

        assert_eq!(fs::read_to_string(&sched).expect("unchanged"), original);
        assert_eq!(srv.audit().len(), 3);
        assert!(
            srv.audit()
                .recent(10)
                .iter()
                .all(|e| e.decision == AuditDecision::Blocked)
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn propose_only_mode_previews_diff_without_mutating_and_blocks_apply() {
        let dir = temp_workspace("propose");
        let sched = write_sample_schedule(&dir);
        let original = fs::read_to_string(&sched).expect("read original");

        let mut srv = McpServer::from_config(ServerConfig {
            safety_mode: SafetyMode::ProposeOnly,
            schedule_path: Some(sched.clone()),
            backup_dir: Some(dir.join("backups")),
            audit_log_path: None,
            safety_config_path: None,
        })
        .expect("server");

        let prop = call(
            &mut srv,
            20,
            "tools/call",
            json!({
                "name": "propose_schedule_edit",
                "arguments": {
                    "reason": "Extend foundation duration by 4 days",
                    "operations": [{ "op": "update_activity", "id": "A200", "dur": 14 }]
                }
            }),
        )
        .result
        .expect("propose allowed");
        assert_eq!(prop["structuredContent"]["dryRun"], true);
        assert_eq!(prop["structuredContent"]["mutated"], false);
        assert!(
            prop["structuredContent"]["diff"]["makespanDelta"]
                .as_i64()
                .unwrap()
                > 0
        );

        // Saved schedule on disk and in-memory state must remain untouched
        assert_eq!(
            fs::read_to_string(&sched).expect("still original"),
            original
        );
        assert_eq!(
            srv.store()
                .project()
                .activities
                .iter()
                .find(|a| a.id == "A200")
                .expect("A200")
                .dur,
            10
        );

        // Apply must still be blocked
        let apply = call(
            &mut srv,
            21,
            "tools/call",
            json!({
                "name": "apply_schedule_edit",
                "arguments": {
                    "operations": [{ "op": "update_activity", "id": "A200", "dur": 14 }]
                }
            }),
        );
        let err = apply.error.expect("apply blocked in propose-only");
        assert_eq!(err.code, ERR_SAFETY_BLOCKED);
        assert!(err.message.contains("propose-only"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn apply_mode_mutates_persists_and_creates_pre_edit_backup_snapshot() {
        let dir = temp_workspace("apply");
        let sched = write_sample_schedule(&dir);
        let backups = dir.join("backups");
        let audit_file = dir.join("audit.jsonl");

        let mut srv = McpServer::from_config(ServerConfig {
            safety_mode: SafetyMode::Apply,
            schedule_path: Some(sched.clone()),
            backup_dir: Some(backups.clone()),
            audit_log_path: Some(audit_file.clone()),
            safety_config_path: None,
        })
        .expect("server");

        let res = call(
            &mut srv,
            30,
            "tools/call",
            json!({
                "name": "apply_schedule_edit",
                "arguments": {
                    "reason": "Update foundation duration and add inspection activity",
                    "operations": [
                        { "op": "update_activity", "id": "A200", "dur": 12 },
                        { "op": "add_activity", "id": "A250", "name": "QA Inspection", "wbs": "1.2 Civil", "dur": 2, "preds": [{ "id": "A200", "type": "FS", "lag": 0 }] }
                    ]
                }
            }),
        )
        .result
        .expect("apply succeeds");

        let sc = &res["structuredContent"];
        assert_eq!(sc["applied"], true);
        let backup_path = PathBuf::from(sc["backupPath"].as_str().expect("backup path"));
        assert!(backup_path.exists(), "pre-edit backup snapshot must exist");

        // Backup must contain the original pre-edit duration (10) and 5 activities
        let backup_proj: solvarium_analysis::AnalysisProject =
            serde_json::from_str(&fs::read_to_string(&backup_path).expect("read backup"))
                .expect("parse backup");
        assert_eq!(backup_proj.activities.len(), 5);
        assert_eq!(
            backup_proj
                .activities
                .iter()
                .find(|a| a.id == "A200")
                .expect("A200")
                .dur,
            10
        );

        // Saved schedule on disk must have the new duration (12) and 6 activities
        let updated_proj: solvarium_analysis::AnalysisProject =
            serde_json::from_str(&fs::read_to_string(&sched).expect("read updated"))
                .expect("parse updated");
        assert_eq!(updated_proj.activities.len(), 6);
        assert_eq!(
            updated_proj
                .activities
                .iter()
                .find(|a| a.id == "A200")
                .expect("A200")
                .dur,
            12
        );

        // Audit log file on disk records the allowed call with backupPath
        let audit_lines = fs::read_to_string(&audit_file).expect("read audit log");
        assert!(audit_lines.contains("apply_schedule_edit"));
        assert!(audit_lines.contains("backupPath"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn live_safety_config_override_and_stdio_roundtrip() {
        let dir = temp_workspace("livecfg");
        let cfg = dir.join("mcp-safety.json");
        fs::write(&cfg, r#"{ "mode": "read-only" }"#).expect("write cfg");

        let mut srv = McpServer::from_config(ServerConfig {
            safety_mode: SafetyMode::Apply,
            schedule_path: None,
            backup_dir: Some(dir.join("backups")),
            audit_log_path: None,
            safety_config_path: Some(cfg.clone()),
        })
        .expect("server");

        // Config file overrides startup mode to read-only
        let blocked = call(
            &mut srv,
            40,
            "tools/call",
            json!({
                "name": "propose_schedule_edit",
                "arguments": { "operations": [{ "op": "set_data_date", "data_date": 3 }] }
            }),
        );
        assert_eq!(blocked.error.expect("blocked").code, ERR_SAFETY_BLOCKED);

        // Flip config file to propose-only and verify stdio transport succeeds live
        fs::write(&cfg, r#"{ "mode": "propose-only" }"#).expect("update cfg");
        let input = format!(
            "{}\n{}\n",
            json!({"jsonrpc":"2.0","id":41,"method":"ping"}),
            json!({
                "jsonrpc":"2.0","id":42,"method":"tools/call",
                "params":{"name":"propose_schedule_edit","arguments":{"operations":[{"op":"set_data_date","data_date":3}]}}
            })
        );
        let mut reader = Cursor::new(input.as_bytes());
        let mut out = Vec::new();
        srv.serve_stdio(&mut reader, &mut out).expect("serve stdio");
        let out_str = String::from_utf8(out).expect("utf8");
        let lines: Vec<&str> = out_str.lines().collect();
        assert_eq!(lines.len(), 2);
        let r2: JsonRpcResponse = serde_json::from_str(lines[1]).expect("parse r2");
        assert!(r2.error.is_none());
        assert_eq!(r2.result.expect("res")["structuredContent"]["dryRun"], true);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn cycle_introducing_edit_is_rejected_without_mutating() {
        let mut srv = McpServer::from_config(ServerConfig {
            safety_mode: SafetyMode::Apply,
            ..ServerConfig::default()
        })
        .expect("server");
        let resp = call(
            &mut srv,
            50,
            "tools/call",
            json!({
                "name": "apply_schedule_edit",
                "arguments": {
                    "operations": [{ "op": "add_link", "predecessor_id": "A300", "successor_id": "A100", "type": "FS", "lag": 0 }]
                }
            }),
        );
        let err = resp.error.expect("cycle must fail");
        assert_eq!(err.code, ERR_INTERNAL);
        assert!(err.message.to_ascii_lowercase().contains("loop"));
    }
}
