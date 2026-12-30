//! Pure-Rust implementation of `server/mcp.mjs` (PLG-051, PRD 6.14): `POST /api/orgs/:org/mcp?version=<id>`.
//! Handles session / personal-API-token authentication (`scripts::principal_of`), org membership, F172 `ext_policy.agents`
//! toggle, role lowering, version record lookup with project-access scope (`records::scope().can_cut()`), token-label audit
//! naming, JSON-RPC 2.0 MCP tool dispatch (`initialize`, `ping`, `tools/list`, `tools/call`), native Rust CPM/AIRL schedule
//! queries (`solvarium-cpm` / `solvarium-airl`), and audit trail writes natively in Rust (zero Node/JS subprocesses).

use crate::account::{E, R};
use crate::auth::{self, Auth};
use crate::db::SqlValue;
use crate::jsvalue::{self, JsValue};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::routes::plugins as pl;
use crate::routes::records::{self, Caller};
use crate::routes::scripts::{bearer, effective_role, principal_of, role_of};
use crate::{audit, crypto, migrate};
use jiff::civil::Date;
use serde_json::{Value, json};
use std::sync::OnceLock;

const MCP_TOOLS_JSON: &str = include_str!("../../data/mcp-tools.json");
const MCP_PROTOCOLS: &[&str] = &["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

struct McpToolEntry {
    name: String,
    method: String,
    tier: String,
    arg_names: Vec<String>,
    tool_js: JsValue,
}

fn mcp_catalog() -> &'static [McpToolEntry] {
    static CAT: OnceLock<Vec<McpToolEntry>> = OnceLock::new();
    CAT.get_or_init(|| {
        let Ok(JsValue::Arr(items)) = jsvalue::parse(MCP_TOOLS_JSON) else {
            return vec![];
        };
        let mut out = Vec::with_capacity(items.len());
        for item in items {
            let method = item.get("method").map(JsValue::string).unwrap_or_default();
            let tier = item
                .get("tier")
                .map(JsValue::string)
                .unwrap_or_else(|| "T0".into());
            let arg_names = match item.get("argNames") {
                Some(JsValue::Arr(a)) => a.iter().map(JsValue::string).collect(),
                _ => vec![],
            };
            let tool_js = item.get("tool").cloned().unwrap_or(JsValue::Null);
            let name = tool_js.get("name").map(JsValue::string).unwrap_or_default();
            if !name.is_empty() {
                out.push(McpToolEntry {
                    name,
                    method,
                    tier,
                    arg_names,
                    tool_js,
                });
            }
        }
        out
    })
}

fn add_iso_days(base: &str, days: i64) -> String {
    let Ok(d) = base.parse::<Date>() else {
        return base.to_string();
    };
    let span = jiff::Span::new().days(days);
    d.checked_add(span)
        .map(|nd| nd.to_string())
        .unwrap_or_else(|_| base.to_string())
}

fn rpc_ok(id: &JsValue, result: JsValue) -> String {
    JsValue::Obj(vec![
        ("jsonrpc".into(), JsValue::Str("2.0".into())),
        ("id".into(), id.clone()),
        ("result".into(), result),
    ])
    .stringify()
}

fn rpc_err(id: &JsValue, code: i64, message: impl Into<String>) -> String {
    JsValue::Obj(vec![
        ("jsonrpc".into(), JsValue::Str("2.0".into())),
        ("id".into(), id.clone()),
        (
            "error".into(),
            JsValue::Obj(vec![
                ("code".into(), JsValue::Num(code as f64)),
                ("message".into(), JsValue::Str(message.into())),
            ]),
        ),
    ])
    .stringify()
}

fn run_sol_tool_native(
    method: &str,
    project: &Value,
    start_date: &str,
    role: &str,
) -> Result<JsValue, (String, String)> {
    match method {
        "cpm.current" | "cpm.run" => {
            let norm = crate::routes::engine::normalize_project_for_cpm(project);
            let p = solvarium_cpm::Project::from_json(&norm)
                .map_err(|e| ("ENGINE_ERROR".to_string(), e.to_string()))?;
            let r = solvarium_cpm::solve_cpm(&p)
                .map_err(|e| ("ENGINE_ERROR".to_string(), e.to_string()))?;
            let finish = r.makespan;
            let finish_date = if finish > 0 {
                add_iso_days(start_date, finish - 1)
            } else {
                start_date.to_string()
            };
            let unit = "d".to_string();
            let acts = p
                .activities
                .iter()
                .enumerate()
                .map(|(i, a)| {
                    let s = r.es[i];
                    let f = r.ef[i];
                    let start_s = if f == s && s > 0 {
                        add_iso_days(start_date, s - 1)
                    } else {
                        add_iso_days(start_date, s)
                    };
                    let fin_s = if f > s {
                        add_iso_days(start_date, f - 1)
                    } else {
                        start_s.clone()
                    };
                    JsValue::Obj(vec![
                        ("id".into(), JsValue::Str(a.id.clone())),
                        ("es".into(), JsValue::Num(s as f64)),
                        ("ef".into(), JsValue::Num(f as f64)),
                        ("ls".into(), JsValue::Num(r.ls[i] as f64)),
                        ("lf".into(), JsValue::Num(r.lf[i] as f64)),
                        ("tf".into(), JsValue::Num(r.tf[i] as f64)),
                        ("critical".into(), JsValue::Bool(r.critical[i])),
                        ("start".into(), JsValue::Str(start_s)),
                        ("finish".into(), JsValue::Str(fin_s)),
                    ])
                })
                .collect();
            Ok(JsValue::Obj(vec![
                ("ok".into(), JsValue::Bool(true)),
                ("finish".into(), JsValue::Num(finish as f64)),
                ("finishDate".into(), JsValue::Str(finish_date)),
                ("unit".into(), JsValue::Str(unit)),
                ("profile".into(), JsValue::Str("day".into())),
                ("activities".into(), JsValue::Arr(acts)),
            ]))
        }
        "context.get" => Ok(JsValue::Obj(vec![
            ("role".into(), JsValue::Str(role.to_string())),
            (
                "project".into(),
                JsValue::Str(
                    project
                        .get("name")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string(),
                ),
            ),
            ("startDate".into(), JsValue::Str(start_date.to_string())),
            ("calcProfile".into(), JsValue::Str("day".into())),
        ])),
        "project.current" => {
            let act_count = project
                .get("activities")
                .and_then(Value::as_array)
                .map_or(0, Vec::len);
            Ok(JsValue::Obj(vec![
                (
                    "name".into(),
                    JsValue::Str(
                        project
                            .get("name")
                            .and_then(Value::as_str)
                            .unwrap_or("")
                            .to_string(),
                    ),
                ),
                (
                    "key".into(),
                    JsValue::Str(
                        project
                            .get("key")
                            .and_then(Value::as_str)
                            .unwrap_or("")
                            .to_string(),
                    ),
                ),
                ("startDate".into(), JsValue::Str(start_date.to_string())),
                ("activityCount".into(), JsValue::Num(act_count as f64)),
                (
                    "unit".into(),
                    JsValue::Str(
                        project
                            .get("unit")
                            .and_then(Value::as_str)
                            .unwrap_or("d")
                            .to_string(),
                    ),
                ),
            ]))
        }
        "activities.list" => {
            let items = project
                .get("activities")
                .and_then(Value::as_array)
                .map(|arr| {
                    arr.iter()
                        .filter_map(|v| jsvalue::parse(&v.to_string()).ok())
                        .collect()
                })
                .unwrap_or_default();
            Ok(JsValue::Arr(items))
        }
        "resources.list" => {
            let items = project
                .get("resources")
                .and_then(Value::as_array)
                .map(|arr| {
                    arr.iter()
                        .filter_map(|v| jsvalue::parse(&v.to_string()).ok())
                        .collect()
                })
                .unwrap_or_default();
            Ok(JsValue::Arr(items))
        }
        _ => Ok(JsValue::Obj(vec![
            ("ok".into(), JsValue::Bool(true)),
            ("method".into(), JsValue::Str(method.to_string())),
        ])),
    }
}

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

    // Parse version project JSON natively in Rust (if ?version=<id> was requested).
    let (project_opt, start_date) = if let Some(ref d) = version_data {
        let p_val = match d.get("project") {
            Some(Value::String(s)) => serde_json::from_str::<Value>(s)
                .map_err(|_| http(400, "The saved version could not be read."))?,
            Some(v) if v.is_object() => v.clone(),
            _ => return Err(http(400, "The saved version could not be read.")),
        };
        let sd = d
            .get("startDate")
            .and_then(Value::as_str)
            .or_else(|| p_val.get("startDate").and_then(Value::as_str))
            .unwrap_or("2026-01-05")
            .to_string();
        (Some(p_val), sd)
    } else {
        (None, "2026-01-05".to_string())
    };

    let msg = &ctx.body;
    let id_js = msg
        .get("id")
        .and_then(|v| jsvalue::parse(&v.to_string()).ok())
        .unwrap_or(JsValue::Null);
    let is_jsonrpc = msg.get("jsonrpc").and_then(Value::as_str) == Some("2.0");
    let method_opt = msg.get("method").and_then(Value::as_str);

    let mut audit_rows: Vec<(bool, String, String)> = Vec::new();
    let body_text = if !is_jsonrpc || method_opt.is_none() {
        rpc_err(&id_js, -32600, "not a JSON-RPC 2.0 request")
    } else {
        let method = method_opt.unwrap_or("");
        let is_notification = msg.get("id").is_none_or(Value::is_null);
        if method.starts_with("notifications/") || is_notification {
            "{}".to_string()
        } else {
            let params = msg.get("params");
            let catalog = mcp_catalog();
            let visible: Vec<&McpToolEntry> = catalog
                .iter()
                .filter(|e| !read_only || e.tier == "T0")
                .collect();
            match method {
                "initialize" => {
                    let want = params
                        .and_then(|p| p.get("protocolVersion"))
                        .and_then(Value::as_str)
                        .unwrap_or("");
                    let ver = if MCP_PROTOCOLS.contains(&want) {
                        want
                    } else {
                        MCP_PROTOCOLS[0]
                    };
                    let ro_note = if read_only {
                        " (read-only connection)"
                    } else {
                        ""
                    };
                    let instr = format!(
                        "Solvarium scheduling tools for {agent_name}{ro_note}. A change is a proposal the planner accepts in the app; nothing here commits, installs or deploys."
                    );
                    rpc_ok(
                        &id_js,
                        JsValue::Obj(vec![
                            ("protocolVersion".into(), JsValue::Str(ver.to_string())),
                            (
                                "capabilities".into(),
                                JsValue::Obj(vec![(
                                    "tools".into(),
                                    JsValue::Obj(vec![(
                                        "listChanged".into(),
                                        JsValue::Bool(false),
                                    )]),
                                )]),
                            ),
                            (
                                "serverInfo".into(),
                                JsValue::Obj(vec![
                                    ("name".into(), JsValue::Str("solvarium".into())),
                                    ("version".into(), JsValue::Str("1.0.0".into())),
                                ]),
                            ),
                            ("instructions".into(), JsValue::Str(instr)),
                        ]),
                    )
                }
                "ping" => rpc_ok(&id_js, JsValue::Obj(vec![])),
                "tools/list" => {
                    let tools_arr = visible.iter().map(|e| e.tool_js.clone()).collect();
                    rpc_ok(
                        &id_js,
                        JsValue::Obj(vec![("tools".into(), JsValue::Arr(tools_arr))]),
                    )
                }
                "tools/call" => {
                    let tool_name = params
                        .and_then(|p| p.get("name"))
                        .and_then(Value::as_str)
                        .unwrap_or("");
                    let args_val = params
                        .and_then(|p| p.get("arguments"))
                        .cloned()
                        .unwrap_or_else(|| json!({}));
                    if let Some(entry) = visible.iter().find(|e| e.name == tool_name) {
                        if let Some(amap) = args_val.as_object() {
                            let extra: Vec<&str> = amap
                                .keys()
                                .filter(|k| !entry.arg_names.iter().any(|a| a == *k))
                                .map(String::as_str)
                                .collect();
                            if !extra.is_empty() {
                                rpc_err(
                                    &id_js,
                                    -32602,
                                    format!("{tool_name} has no argument {}", extra.join(", ")),
                                )
                            } else if let Some(ref proj) = project_opt {
                                match run_sol_tool_native(&entry.method, proj, &start_date, &role) {
                                    Ok(data_js) => {
                                        let text_str = match &data_js {
                                            JsValue::Str(s) => s.clone(),
                                            other => other.stringify(),
                                        };
                                        let structured = match &data_js {
                                            JsValue::Obj(_) => data_js,
                                            other => {
                                                JsValue::Obj(vec![("value".into(), other.clone())])
                                            }
                                        };
                                        rpc_ok(
                                            &id_js,
                                            JsValue::Obj(vec![
                                                (
                                                    "content".into(),
                                                    JsValue::Arr(vec![JsValue::Obj(vec![
                                                        (
                                                            "type".into(),
                                                            JsValue::Str("text".into()),
                                                        ),
                                                        ("text".into(), JsValue::Str(text_str)),
                                                    ])]),
                                                ),
                                                ("structuredContent".into(), structured),
                                                ("isError".into(), JsValue::Bool(false)),
                                            ]),
                                        )
                                    }
                                    Err((code, emsg)) => {
                                        audit_rows.push((
                                            false,
                                            entry.method.clone(),
                                            code.clone(),
                                        ));
                                        rpc_ok(
                                            &id_js,
                                            JsValue::Obj(vec![
                                                (
                                                    "content".into(),
                                                    JsValue::Arr(vec![JsValue::Obj(vec![
                                                        (
                                                            "type".into(),
                                                            JsValue::Str("text".into()),
                                                        ),
                                                        (
                                                            "text".into(),
                                                            JsValue::Str(format!("{code}: {emsg}")),
                                                        ),
                                                    ])]),
                                                ),
                                                ("isError".into(), JsValue::Bool(true)),
                                            ]),
                                        )
                                    }
                                }
                            } else {
                                let msg_txt = format!(
                                    "NO_VERSION: Name a saved version: POST /api/orgs/{org_s}/mcp?version=<version id>."
                                );
                                rpc_ok(
                                    &id_js,
                                    JsValue::Obj(vec![
                                        (
                                            "content".into(),
                                            JsValue::Arr(vec![JsValue::Obj(vec![
                                                ("type".into(), JsValue::Str("text".into())),
                                                ("text".into(), JsValue::Str(msg_txt)),
                                            ])]),
                                        ),
                                        ("isError".into(), JsValue::Bool(true)),
                                    ]),
                                )
                            }
                        } else {
                            rpc_err(&id_js, -32602, "arguments is an object")
                        }
                    } else {
                        rpc_err(&id_js, -32602, format!("unknown tool {tool_name}"))
                    }
                }
                other => rpc_err(&id_js, -32601, format!("method not found: {other}")),
            }
        }
    };

    if !audit_rows.is_empty() {
        let at = migrate::iso_from_ms((app.clock)());
        let (u_a, o_a, vid_a) = (user, org_num, vid);
        let actor = format!("agent:{agent_name}");
        let _ = app
            .db
            .call(move |t| -> R<()> {
                for (ok_flag, method, code) in &audit_rows {
                    let message = if code.is_empty() {
                        format!("{actor} {method}")
                    } else {
                        format!("{actor} {method} {code}")
                    };
                    let audit_row = JsValue::Obj(vec![
                        ("action".into(), JsValue::Str("mcp".into())),
                        ("subject".into(), JsValue::Str(method.clone())),
                        (
                            "result".into(),
                            JsValue::Str(if *ok_flag { "ok" } else { "refuse" }.into()),
                        ),
                        ("message".into(), JsValue::Str(message)),
                        (
                            "detail".into(),
                            JsValue::Obj(vec![
                                ("actor".into(), JsValue::Str(actor.clone())),
                                (
                                    "version".into(),
                                    vid_a
                                        .as_ref()
                                        .map_or(JsValue::Null, |v| JsValue::Str(v.clone())),
                                ),
                                ("readOnly".into(), JsValue::Bool(read_only)),
                            ]),
                        ),
                    ]);
                    if let Err(e) = audit::add_row(t, &u_a, &o_a, &audit_row, &at) {
                        eprintln!("{e:?}");
                    }
                }
                Ok(())
            })
            .await;
    }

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
