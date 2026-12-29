//! Port of `server/mcp.mjs` (PLG-051, PRD 6.14): `POST /api/orgs/:org/mcp?version=<id>`.
//! Handles session / personal-API-token authentication (`scripts::principal_of`), org membership, F172 `ext_policy.agents`
//! toggle, role lowering, version record lookup with project-access scope (`records::scope().can_cut()`), token-label audit
//! naming, and audit trail writes natively in Rust; delegates JSON-RPC tool dispatch (`createMcp` + `mcpCaller`) to Node so
//! every `sol.*` tool and response shape matches Node byte-for-byte.

use crate::account::{E, R};
use crate::auth::{self, Auth};
use crate::db::SqlValue;
use crate::jsvalue::{self, JsValue};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::routes::plugins as pl;
use crate::routes::records::{self, Caller};
use crate::routes::scripts::{bearer, effective_role, principal_of, role_of};
use crate::{audit, config, crypto, migrate};
use serde_json::{Value, json};
use std::process::Stdio;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

fn http(status: u16, msg: impl Into<String>) -> Fail {
    Fail::Http {
        status,
        message: msg.into(),
    }
}

fn text(s: &str) -> SqlValue {
    SqlValue::Text(s.to_string())
}

fn deep_parse_str(s: &str) -> Option<Value> {
    let mut v: Value = serde_json::from_str(s).ok()?;
    while let Value::String(inner) = v {
        v = serde_json::from_str(&inner).ok()?;
    }
    v.is_object().then_some(v)
}

fn slice_utf16(s: &str, max_units: usize) -> String {
    let units: Vec<u16> = s.encode_utf16().take(max_units).collect();
    String::from_utf16_lossy(&units)
}

/// `POST /api/orgs/:org/mcp`.
pub(crate) async fn answer(app: &App, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let org_s = m.get(1).cloned().unwrap_or_default();
    let (user, token_role) = principal_of(app, ctx, &org_s).await?;
    let org_num = auth::num(&org_s);
    let vid = ctx
        .query
        .iter()
        .find(|(k, _)| k == "version")
        .map(|(_, v)| v.clone());
    let bearer_tok = bearer(ctx);
    let admin = app.auth.is_admin(&user.email.to_lowercase());
    let clock = app.clock;

    let (u_c, o_c, org_s_c, vid_c, tok_role_c, bearer_c) = (
        user.clone(),
        org_num.clone(),
        org_s.clone(),
        vid.clone(),
        token_role.clone(),
        bearer_tok,
    );

    let (role, read_only, version_data, agent_name) = app
        .db
        .call(move |t| -> R<(String, bool, Option<Value>, String)> {
            let Some(member) = Auth::role_in(t, &u_c.id, &o_c)? else {
                return Err(E::Http(404, "Not found.".into()));
            };
            let pol_row = t
                .get(
                    "SELECT data FROM ext_policy WHERE account_id = ?",
                    std::slice::from_ref(&o_c),
                )
                .ok()
                .flatten();
            let pol_val = pol_row.and_then(|r| jsvalue::parse(&r.text("data")).ok());
            let norm = pl::normalize_policy(pol_val.as_ref());
            if !norm.get("agents").is_some_and(JsValue::truthy) {
                return Err(E::Http(
                    403,
                    "Agents and MCP are switched off for this organisation (Settings > Extensions)."
                        .into(),
                ));
            }
            let base_role = role_of(&member).unwrap_or("");
            let eff = effective_role(base_role, tok_role_c.as_deref()).to_string();
            let read_only = eff == "viewer";

            let version_data = if let Some(ref v) = vid_c {
                let rec = t.get(
                    "SELECT data FROM records WHERE account_id = ? AND kind = 'version' AND id = ?",
                    &[o_c.clone(), text(v)],
                )?;
                let parsed = rec.and_then(|r| deep_parse_str(&r.text("data")));
                let caller = Caller {
                    user: u_c.clone(),
                    org: org_s_c.clone(),
                    admin,
                    clock,
                };
                let sc = records::scope(t, &caller, &member).map_err(|e| match e {
                    records::Oops::Http(st, msg, _) => E::Http(st, msg),
                    records::Oops::Internal(msg) => E::Other(msg),
                })?;
                let allowed = sc.can_cut(v).map_err(|e| match e {
                    records::Oops::Http(st, msg, _) => E::Http(st, msg),
                    records::Oops::Internal(msg) => E::Other(msg),
                })?;
                if parsed.is_none() || !allowed {
                    return Err(E::Http(404, "Not found.".into()));
                }
                parsed
            } else {
                None
            };

            let tok_label = if tok_role_c.is_some()
                && let Some(ref b) = bearer_c
            {
                t.get(
                    "SELECT label FROM api_tokens WHERE token_hash = ?",
                    &[text(&crypto::sha256_hex(b))],
                )?
                .filter(|r| r.truthy("label"))
                .map(|r| r.text("label"))
            } else {
                None
            };
            let raw_name = tok_label
                .or_else(|| (!u_c.email.is_empty()).then(|| u_c.email.clone()))
                .unwrap_or_else(|| u_c.id.clone());
            let agent_name = slice_utf16(&raw_name, 60);
            Ok((eff, read_only, version_data, agent_name))
        })
        .await?;

    let env = config::env_now();
    let root = config::find_root(&env).map_err(|e| Fail::Internal(e.to_string()))?;
    let node_bin = std::env::var("SCHEDMATE_NODE_BIN")
        .ok()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "node".into());
    let script = r#"
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
const root = process.argv[1];
const E = await import(pathToFileURL(join(root, 'app', 'src', 'engine', 'engine.js')).href);
const { reviveProject } = await import(pathToFileURL(join(root, 'app', 'src', 'projects', 'store.ts')).href);
const { stubApp } = await import(pathToFileURL(join(root, 'app', 'src', 'plugins', 'testKit.ts')).href);
const { createMcp, mcpCaller } = await import(pathToFileURL(join(root, 'app', 'src', 'plugins', 'mcp.ts')).href);
let raw = '';
for await (const c of process.stdin) raw += c;
const req = JSON.parse(raw);
let project = null;
if (req.versionData) {
  const d = req.versionData;
  try { project = reviveProject(E, typeof d.project === 'string' ? d.project : JSON.stringify(d.project)); }
  catch { process.stdout.write(JSON.stringify({ status: 400, message: 'The saved version could not be read.' })); process.exit(0); }
  if (d.startDate) project.startDate = d.startDate;
}
const app = project ? stubApp(project, E) : null;
if (app && project.startDate) app.state.startDate = project.startDate;
if (app) app.state.role = req.role;
const rows = [];
const call = app
  ? mcpCaller(app, { name: req.name, readOnly: req.readOnly, role: () => req.role, audit: (row) => rows.push(row) })
  : async () => ({ ok: false, error: { code: 'NO_VERSION', message: 'Name a saved version: POST /api/orgs/' + req.org + '/mcp?version=<version id>.' } });
const srv = createMcp({ call, readOnly: req.readOnly, name: req.name });
const answer = await srv.handle(req.body);
process.stdout.write(JSON.stringify({ status: 200, bodyText: JSON.stringify(answer || {}), rows }));
"#;

    let mut child = Command::new(&node_bin)
        .args(["--no-warnings", "--input-type=module", "-e", script])
        .arg(root.as_os_str())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| Fail::Internal(format!("mcp node helper: {e}")))?;

    let payload = serde_json::to_vec(&json!({
        "org": org_s,
        "role": role,
        "readOnly": read_only,
        "name": agent_name,
        "versionData": version_data,
        "body": ctx.body,
    }))
    .map_err(|e| Fail::Internal(e.to_string()))?;

    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(&payload)
            .await
            .map_err(|e| Fail::Internal(e.to_string()))?;
    }
    let output = child
        .wait_with_output()
        .await
        .map_err(|e| Fail::Internal(e.to_string()))?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(Fail::Internal(format!("mcp helper failed: {err}")));
    }
    let parsed: Value = serde_json::from_slice(&output.stdout)
        .map_err(|e| Fail::Internal(format!("mcp helper JSON: {e}")))?;
    let status = parsed.get("status").and_then(Value::as_u64).unwrap_or(500) as u16;
    if status != 200 {
        let msg = parsed
            .get("message")
            .and_then(Value::as_str)
            .unwrap_or("Server error.");
        return Err(http(status, msg));
    }

    if let Some(rows) = parsed.get("rows").and_then(Value::as_array)
        && !rows.is_empty()
    {
        let rows_owned = rows.clone();
        let at = migrate::iso_from_ms((app.clock)());
        let (u_a, o_a, vid_a) = (user, org_num, vid);
        let _ = app
            .db
            .call(move |t| -> R<()> {
                for r in &rows_owned {
                    let ok_flag = r.get("ok").and_then(Value::as_bool).unwrap_or(false);
                    let method = r.get("method").and_then(Value::as_str).unwrap_or("");
                    let actor = r.get("actor").and_then(Value::as_str).unwrap_or("");
                    let code = r.get("code").and_then(Value::as_str).unwrap_or("");
                    let message = if code.is_empty() {
                        format!("{actor} {method}")
                    } else {
                        format!("{actor} {method} {code}")
                    };
                    let mut detail_fields = vec![("actor".into(), JsValue::Str(actor.into()))];
                    if let Some(tier) = r.get("tier")
                        && let Ok(jv) = jsvalue::parse(&tier.to_string())
                    {
                        detail_fields.push(("tier".into(), jv));
                    }
                    if let Some(ids) = r.get("ids")
                        && let Ok(jv) = jsvalue::parse(&ids.to_string())
                    {
                        detail_fields.push(("ids".into(), jv));
                    }
                    if let Some(digest) = r.get("digest")
                        && let Ok(jv) = jsvalue::parse(&digest.to_string())
                    {
                        detail_fields.push(("digest".into(), jv));
                    }
                    detail_fields.push((
                        "version".into(),
                        vid_a
                            .as_ref()
                            .map_or(JsValue::Null, |v| JsValue::Str(v.clone())),
                    ));
                    detail_fields.push(("readOnly".into(), JsValue::Bool(read_only)));
                    let audit_row = JsValue::Obj(vec![
                        ("action".into(), JsValue::Str("mcp".into())),
                        ("subject".into(), JsValue::Str(method.into())),
                        (
                            "result".into(),
                            JsValue::Str(if ok_flag { "ok" } else { "refuse" }.into()),
                        ),
                        ("message".into(), JsValue::Str(message)),
                        ("detail".into(), JsValue::Obj(detail_fields)),
                    ]);
                    if let Err(e) = audit::add_row(t, &u_a, &o_a, &audit_row, &at) {
                        eprintln!("{e:?}");
                    }
                }
                Ok(())
            })
            .await;
    }

    let body_text = parsed
        .get("bodyText")
        .and_then(Value::as_str)
        .unwrap_or("{}")
        .to_string();
    Ok(Reply {
        status: 200,
        body: Some(body_text),
        headers: vec![],
    })
}

/// Wave A External AI Agent MCP configurator operations (`F173`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ClientOp {
    /// GET /api/mcp/clients
    List,
    /// POST /api/mcp/clients/:id/connect
    Connect,
    /// POST /api/mcp/clients/:id/disconnect
    Disconnect,
    /// POST /api/mcp/clients/:id/test
    Test,
}

#[derive(Debug, Clone, Copy)]
enum ConfigFormat {
    JsonMcpServers,
    TomlCodex,
    JsonOpencode,
}

#[derive(Debug, Clone, Copy)]
struct ClientSpec {
    id: &'static str,
    name: &'static str,
    format: ConfigFormat,
    mac_rel: &'static str,
    linux_rel: &'static str,
    detect_dir_mac: &'static str,
    detect_dir_linux: &'static str,
}

const MCP_CLIENTS: &[ClientSpec] = &[
    ClientSpec {
        id: "claude-desktop",
        name: "Claude Desktop",
        format: ConfigFormat::JsonMcpServers,
        mac_rel: "Library/Application Support/Claude/claude_desktop_config.json",
        linux_rel: ".config/Claude/claude_desktop_config.json",
        detect_dir_mac: "Library/Application Support/Claude",
        detect_dir_linux: ".config/Claude",
    },
    ClientSpec {
        id: "codex",
        name: "ChatGPT Desktop & Codex",
        format: ConfigFormat::TomlCodex,
        mac_rel: ".codex/config.toml",
        linux_rel: ".codex/config.toml",
        detect_dir_mac: ".codex",
        detect_dir_linux: ".codex",
    },
    ClientSpec {
        id: "claude-code",
        name: "Claude Code",
        format: ConfigFormat::JsonMcpServers,
        mac_rel: ".claude.json",
        linux_rel: ".claude.json",
        detect_dir_mac: ".claude",
        detect_dir_linux: ".claude",
    },
    ClientSpec {
        id: "hermes",
        name: "Hermes",
        format: ConfigFormat::JsonMcpServers,
        mac_rel: ".hermes/mcp.json",
        linux_rel: ".hermes/mcp.json",
        detect_dir_mac: ".hermes",
        detect_dir_linux: ".hermes",
    },
    ClientSpec {
        id: "cursor",
        name: "Cursor",
        format: ConfigFormat::JsonMcpServers,
        mac_rel: ".cursor/mcp.json",
        linux_rel: ".cursor/mcp.json",
        detect_dir_mac: ".cursor",
        detect_dir_linux: ".cursor",
    },
    ClientSpec {
        id: "opencode",
        name: "OpenCode",
        format: ConfigFormat::JsonOpencode,
        mac_rel: ".config/opencode/opencode.json",
        linux_rel: ".config/opencode/opencode.json",
        detect_dir_mac: ".config/opencode",
        detect_dir_linux: ".config/opencode",
    },
    ClientSpec {
        id: "aside",
        name: "Aside Browser Agent",
        format: ConfigFormat::JsonMcpServers,
        mac_rel: ".aside/mcp.json",
        linux_rel: ".aside/mcp.json",
        detect_dir_mac: ".aside",
        detect_dir_linux: ".aside",
    },
];

fn test_home_slot() -> &'static std::sync::Mutex<Option<std::path::PathBuf>> {
    static SLOT: std::sync::OnceLock<std::sync::Mutex<Option<std::path::PathBuf>>> =
        std::sync::OnceLock::new();
    SLOT.get_or_init(|| std::sync::Mutex::new(None))
}

/// Safe test override for resolving external MCP client config paths without `unsafe` `set_var`.
pub fn set_test_home_dir(dir: Option<std::path::PathBuf>) {
    if let Ok(mut g) = test_home_slot().lock() {
        *g = dir;
    }
}

fn home_dir() -> Option<std::path::PathBuf> {
    if let Ok(g) = test_home_slot().lock()
        && let Some(ref p) = *g
    {
        return Some(p.clone());
    }
    std::env::var("SOLV_TEST_HOME")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .or_else(|| std::env::var("HOME").ok().filter(|s| !s.trim().is_empty()))
        .or_else(|| {
            std::env::var("USERPROFILE")
                .ok()
                .filter(|s| !s.trim().is_empty())
        })
        .map(std::path::PathBuf::from)
}

fn rel_for(spec: ClientSpec) -> (&'static str, &'static str) {
    if cfg!(target_os = "macos") {
        (spec.mac_rel, spec.detect_dir_mac)
    } else {
        (spec.linux_rel, spec.detect_dir_linux)
    }
}

fn solvarium_mcp_entry() -> Value {
    json!({
        "command": "solvarium-cli",
        "args": ["mcp"],
        "env": {
            "SOLV_MCP_SCOPE": "scheduling"
        }
    })
}

fn copy_json_for(spec: ClientSpec) -> String {
    match spec.format {
        ConfigFormat::JsonMcpServers => serde_json::to_string_pretty(&json!({
            "mcpServers": {
                "solvarium": solvarium_mcp_entry()
            }
        }))
        .unwrap_or_default(),
        ConfigFormat::JsonOpencode => serde_json::to_string_pretty(&json!({
            "mcp": {
                "solvarium": {
                    "type": "local",
                    "command": ["solvarium-cli", "mcp"],
                    "enabled": true
                }
            }
        }))
        .unwrap_or_default(),
        ConfigFormat::TomlCodex => {
            "[mcp_servers.solvarium]\ncommand = \"solvarium-cli\"\nargs = [\"mcp\"]\n".into()
        }
    }
}

fn copy_prompt_for(spec: ClientSpec) -> String {
    let (rel, _) = rel_for(spec);
    format!(
        "Add the Solvarium scheduling MCP server to {} (~/{rel}) using command `solvarium-cli mcp`, then verify with `solv.schedule_summary`.",
        spec.name
    )
}

fn is_connected_file(spec: ClientSpec, path: &std::path::Path) -> bool {
    let Ok(raw) = std::fs::read_to_string(path) else {
        return false;
    };
    match spec.format {
        ConfigFormat::JsonMcpServers => serde_json::from_str::<Value>(&raw)
            .ok()
            .and_then(|v| {
                v.get("mcpServers")
                    .and_then(|m| m.get("solvarium"))
                    .cloned()
            })
            .is_some(),
        ConfigFormat::JsonOpencode => serde_json::from_str::<Value>(&raw)
            .ok()
            .and_then(|v| v.get("mcp").and_then(|m| m.get("solvarium")).cloned())
            .is_some(),
        ConfigFormat::TomlCodex => raw.contains("[mcp_servers.solvarium]"),
    }
}

fn client_summary(spec: ClientSpec) -> Value {
    let (rel, det_dir) = rel_for(spec);
    let display_path = format!("~/{rel}");
    let (installed, connected, full_path) = match home_dir() {
        Some(h) => {
            let p = h.join(rel);
            let d = h.join(det_dir);
            let inst = p.exists() || d.exists();
            let conn = is_connected_file(spec, &p);
            (inst, conn, p.to_string_lossy().to_string())
        }
        None => (false, false, display_path.clone()),
    };
    let status = if connected {
        "connected"
    } else if installed {
        "installed"
    } else {
        "not_installed"
    };
    json!({
        "id": spec.id,
        "name": spec.name,
        "installed": installed,
        "connected": connected,
        "status": status,
        "configPath": display_path,
        "resolvedPath": full_path,
        "copyJson": copy_json_for(spec),
        "copyPrompt": copy_prompt_for(spec),
    })
}

fn connect_client_file(spec: ClientSpec, path: &std::path::Path) -> Result<(), String> {
    let raw = std::fs::read_to_string(path).unwrap_or_default();
    let updated = match spec.format {
        ConfigFormat::JsonMcpServers => {
            let mut root: Value = if raw.trim().is_empty() {
                json!({})
            } else {
                serde_json::from_str(&raw).map_err(|e| format!("Invalid JSON in config: {e}"))?
            };
            if !root.is_object() {
                root = json!({});
            }
            if !root.get("mcpServers").is_some_and(Value::is_object) {
                root["mcpServers"] = json!({});
            }
            root["mcpServers"]["solvarium"] = solvarium_mcp_entry();
            serde_json::to_string_pretty(&root).map_err(|e| e.to_string())?
        }
        ConfigFormat::JsonOpencode => {
            let mut root: Value = if raw.trim().is_empty() {
                json!({})
            } else {
                serde_json::from_str(&raw).map_err(|e| format!("Invalid JSON in config: {e}"))?
            };
            if !root.is_object() {
                root = json!({});
            }
            if !root.get("mcp").is_some_and(Value::is_object) {
                root["mcp"] = json!({});
            }
            root["mcp"]["solvarium"] = json!({
                "type": "local",
                "command": ["solvarium-cli", "mcp"],
                "enabled": true
            });
            serde_json::to_string_pretty(&root).map_err(|e| e.to_string())?
        }
        ConfigFormat::TomlCodex => {
            let cleaned = remove_toml_section(&raw, "[mcp_servers.solvarium]");
            let mut out = cleaned.trim_end().to_string();
            if !out.is_empty() {
                out.push_str("\n\n");
            }
            out.push_str(
                "[mcp_servers.solvarium]\ncommand = \"solvarium-cli\"\nargs = [\"mcp\"]\n",
            );
            out
        }
    };
    crate::routes::ai::write_atomic_file(path, updated.as_bytes())
}

fn remove_toml_section(raw: &str, header: &str) -> String {
    let mut out = Vec::new();
    let mut skipping = false;
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with('[') && trimmed.ends_with(']') {
            skipping = trimmed == header;
        }
        if !skipping {
            out.push(line);
        }
    }
    let mut joined = out.join("\n");
    if !joined.is_empty() {
        joined.push('\n');
    }
    joined
}

fn disconnect_client_file(spec: ClientSpec, path: &std::path::Path) -> Result<(), String> {
    if !path.exists() {
        return Ok(());
    }
    let raw = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
    let updated = match spec.format {
        ConfigFormat::JsonMcpServers => {
            let mut root: Value =
                serde_json::from_str(&raw).map_err(|e| format!("Invalid JSON in config: {e}"))?;
            if let Some(map) = root.get_mut("mcpServers").and_then(Value::as_object_mut) {
                map.remove("solvarium");
            }
            serde_json::to_string_pretty(&root).map_err(|e| e.to_string())?
        }
        ConfigFormat::JsonOpencode => {
            let mut root: Value =
                serde_json::from_str(&raw).map_err(|e| format!("Invalid JSON in config: {e}"))?;
            if let Some(map) = root.get_mut("mcp").and_then(Value::as_object_mut) {
                map.remove("solvarium");
            }
            serde_json::to_string_pretty(&root).map_err(|e| e.to_string())?
        }
        ConfigFormat::TomlCodex => remove_toml_section(&raw, "[mcp_servers.solvarium]"),
    };
    crate::routes::ai::write_atomic_file(path, updated.as_bytes())
}

/// Handles `F173` Connect AI Agents MCP configurator routes (`/api/mcp/clients*`).
pub(crate) async fn answer_clients(
    _app: &App,
    op: ClientOp,
    ctx: &Ctx,
    m: &[String],
) -> Result<Reply, Fail> {
    if ctx.user.is_none() {
        return Err(http(401, "Sign in first."));
    }
    let id = m.get(1).map_or("", String::as_str);
    match op {
        ClientOp::List => {
            let clients: Vec<Value> = MCP_CLIENTS.iter().copied().map(client_summary).collect();
            let connected_count = clients.iter().filter(|c| c["connected"] == true).count();
            Ok(Reply {
                status: 200,
                body: Some(
                    json!({
                        "clients": clients,
                        "connectedCount": connected_count,
                        "total": MCP_CLIENTS.len(),
                    })
                    .to_string(),
                ),
                headers: vec![],
            })
        }
        ClientOp::Connect => {
            let spec = MCP_CLIENTS
                .iter()
                .copied()
                .find(|c| c.id == id)
                .ok_or_else(|| http(404, format!("Unknown MCP client: {id}")))?;
            let (rel, _) = rel_for(spec);
            let h = home_dir().ok_or_else(|| http(500, "Could not resolve home directory."))?;
            let path = h.join(rel);
            connect_client_file(spec, &path).map_err(|e| http(400, e))?;
            Ok(Reply {
                status: 200,
                body: Some(
                    json!({
                        "ok": true,
                        "id": spec.id,
                        "connected": true,
                        "configPath": format!("~/{rel}"),
                        "copyJson": copy_json_for(spec),
                        "copyPrompt": copy_prompt_for(spec),
                    })
                    .to_string(),
                ),
                headers: vec![],
            })
        }
        ClientOp::Disconnect => {
            let spec = MCP_CLIENTS
                .iter()
                .copied()
                .find(|c| c.id == id)
                .ok_or_else(|| http(404, format!("Unknown MCP client: {id}")))?;
            let (rel, _) = rel_for(spec);
            let h = home_dir().ok_or_else(|| http(500, "Could not resolve home directory."))?;
            let path = h.join(rel);
            disconnect_client_file(spec, &path).map_err(|e| http(400, e))?;
            Ok(Reply {
                status: 200,
                body: Some(
                    json!({
                        "ok": true,
                        "id": spec.id,
                        "connected": false,
                        "configPath": format!("~/{rel}"),
                    })
                    .to_string(),
                ),
                headers: vec![],
            })
        }
        ClientOp::Test => {
            let spec = MCP_CLIENTS
                .iter()
                .copied()
                .find(|c| c.id == id)
                .ok_or_else(|| http(404, format!("Unknown MCP client: {id}")))?;
            let (rel, _) = rel_for(spec);
            let h = home_dir().ok_or_else(|| http(500, "Could not resolve home directory."))?;
            let path = h.join(rel);
            let connected = is_connected_file(spec, &path);
            Ok(Reply {
                status: 200,
                body: Some(
                    json!({
                        "ok": connected,
                        "id": spec.id,
                        "connected": connected,
                        "configPath": format!("~/{rel}"),
                        "detail": if connected {
                            format!("{} config contains the Solvarium MCP server.", spec.name)
                        } else {
                            format!("Solvarium MCP entry not found in ~/{rel}. Click Connect or Copy Setup.")
                        },
                    })
                    .to_string(),
                ),
                headers: vec![],
            })
        }
    }
}
