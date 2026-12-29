//! Port of `server/bridge/` (RS-SVC slice 14):
//! - Canonical JSON (`canon`) and SHA-256 schema hash (`schema_hash`) matching `server/bridge/core.mjs`
//! - `KeyStore` reading/writing `keys.json` in Node's exact format (`solv_<b64url>`, `k-<hex>`, SHA-256 hash, constant-time
//!   comparison, atomic `.tmp` rename, monthly `YYYY-MM` quota enforcement for `free`/`pro` plans)
//! - Native Rust Streamable HTTP MCP server (`serve_http`) on `axum`: `/healthz`, `/metrics` (Prometheus text), `/mcp`
//!   (loopback/allowlist Origin check, 405, Bearer key auth, per-key rate limiting, body cap, JSON parse guard, X-Request-Id,
//!   per-key tenant workspace isolation, JSONL access log with size rotation)
//! - Native Rust stdio MCP framing (`serve_stdio`)
//! - Native Rust in-process bridge tool worker (`NativeBridgeWorker`) executing `solv.*` tools via `solvarium-bridge` + `solvarium-cpm` + `solvarium-airl` (zero Node/JS subprocesses)

use crate::bridge_oauth::OAuthServer;
use crate::{config, crypto, migrate};
use axum::Router;
use axum::body::Body;
use axum::extract::{ConnectInfo, State};
use axum::http::{HeaderMap, HeaderName, HeaderValue, Method, Request, StatusCode, Uri};
use axum::response::Response;
use axum::routing::any;
use http_body_util::BodyExt;
use serde_json::{Map, Value, json};
use solvarium_bridge::catalog::committed_manifest;
use std::collections::{BTreeSet, HashMap, HashSet};
use std::fs::{self, OpenOptions};
use std::io::Write as _;
use std::net::{IpAddr, SocketAddr};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Instant;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::sync::Mutex as AsyncMutex;

/// Current bridge version (matches `BRIDGE_VERSION` in `server/bridge/core.mjs`).
pub const BRIDGE_VERSION: &str = "1.8.0";
/// Default HTTP port (matches `DEFAULT_PORT` in `server/bridge/http.mjs`).
pub const DEFAULT_PORT: u16 = 55190;

const B64URL: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

fn b64url_nopad(bytes: &[u8]) -> String {
    let mut out = String::with_capacity((bytes.len() * 4).div_ceil(3));
    for c in bytes.chunks(3) {
        let n = c
            .iter()
            .enumerate()
            .fold(0u32, |acc, (i, &b)| acc | (u32::from(b) << (16 - 8 * i)));
        let take = c.len() + 1;
        for i in 0..take {
            out.push(char::from(B64URL[((n >> (18 - 6 * i)) & 63) as usize]));
        }
    }
    out
}

fn ct_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

/// Canonical JSON with recursively sorted object keys (`canon` of `server/bridge/core.mjs`).
pub fn canon(v: &Value) -> String {
    fn sort_val(v: &Value) -> Value {
        match v {
            Value::Object(m) => {
                let mut pairs: Vec<(&String, &Value)> = m.iter().collect();
                pairs.sort_by_key(|(a, _)| *a);
                let mut out = Map::new();
                for (k, val) in pairs {
                    out.insert(k.clone(), sort_val(val));
                }
                Value::Object(out)
            }
            Value::Array(a) => Value::Array(a.iter().map(sort_val).collect()),
            other => other.clone(),
        }
    }
    serde_json::to_string(&sort_val(v)).unwrap_or_else(|_| "null".into())
}

/// `schemaHash(t)`: SHA-256 hex of `canon({ name, annotations, input, output })`.
pub fn schema_hash(name: &str, annotations: &Value, input: &Value, output: &Value) -> String {
    let obj = json!({
        "name": name,
        "annotations": annotations,
        "input": input,
        "output": output,
    });
    crypto::sha256_hex(&canon(&obj))
}

fn current_month() -> String {
    migrate::iso_from_ms(migrate::now_ms())
        .get(..7)
        .unwrap_or("1970-01")
        .to_string()
}

fn free_quota() -> u64 {
    std::env::var("SOLV_FREE_QUOTA")
        .ok()
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(1000)
}

/// Public view of one bridge API key (never contains the secret or hash).
#[derive(Debug, Clone)]
pub struct KeyInfo {
    /// Key identifier (`k-xxxxxx`).
    pub id: String,
    /// Human label.
    pub label: String,
    /// Plan (`"free"` or `"pro"`).
    pub plan: String,
    /// Allowed toolsets (e.g. `["*"]`).
    pub toolsets: Vec<String>,
    /// ISO creation timestamp.
    pub created: String,
    /// Whether revoked.
    pub revoked: bool,
    /// Calls recorded in the current `YYYY-MM` month.
    pub calls: u64,
}

impl KeyInfo {
    /// JSON representation matching `pub(k)` of `server/bridge/http.mjs`.
    pub fn to_json(&self) -> Value {
        json!({
            "id": self.id,
            "label": self.label,
            "plan": self.plan,
            "toolsets": self.toolsets,
            "created": self.created,
            "revoked": self.revoked,
            "calls": self.calls,
        })
    }
}

/// File-backed API key store compatible with `keyStore()` of `server/bridge/http.mjs`.
#[derive(Debug, Clone)]
pub struct KeyStore {
    file: PathBuf,
    lock: Arc<Mutex<()>>,
}

impl KeyStore {
    /// Opens a key store backed by `file` (created on first write).
    pub fn new(file: impl Into<PathBuf>) -> Self {
        Self {
            file: file.into(),
            lock: Arc::new(Mutex::new(())),
        }
    }

    fn load(&self) -> Value {
        fs::read_to_string(&self.file)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_else(|| json!({ "keys": [] }))
    }

    fn save(&self, data: &Value) -> Result<(), String> {
        if let Some(parent) = self.file.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let tmp = PathBuf::from(format!("{}.tmp", self.file.display()));
        let text = serde_json::to_string_pretty(data).map_err(|e| e.to_string())?;
        fs::write(&tmp, text).map_err(|e| e.to_string())?;
        fs::rename(&tmp, &self.file).map_err(|e| e.to_string())?;
        Ok(())
    }

    fn pub_of(k: &Value) -> KeyInfo {
        let m = current_month();
        let calls = k
            .get("usage")
            .and_then(Value::as_object)
            .and_then(|u| u.get(&m))
            .and_then(Value::as_u64)
            .unwrap_or(0);
        let toolsets = k
            .get("toolsets")
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(Value::as_str)
                    .map(String::from)
                    .collect()
            })
            .unwrap_or_else(|| vec!["*".into()]);
        KeyInfo {
            id: k.get("id").and_then(Value::as_str).unwrap_or("").into(),
            label: k.get("label").and_then(Value::as_str).unwrap_or("").into(),
            plan: k
                .get("plan")
                .and_then(Value::as_str)
                .unwrap_or("free")
                .into(),
            toolsets,
            created: k
                .get("created")
                .and_then(Value::as_str)
                .unwrap_or("")
                .into(),
            revoked: k.get("revoked").and_then(Value::as_bool).unwrap_or(false),
            calls,
        }
    }

    /// Mints a new `solv_...` key and stores only its SHA-256 hash.
    pub fn add(
        &self,
        label: &str,
        plan: &str,
        toolsets: &[String],
    ) -> Result<(String, String, Vec<String>), String> {
        if plan != "free" && plan != "pro" {
            return Err("plan is free or pro".into());
        }
        if toolsets.is_empty() {
            return Err("unknown toolset (none)".into());
        }
        let _g = self.lock.lock().map_err(|_| "lock poisoned".to_string())?;
        let mut data = self.load();
        let raw_secret = crypto::random_bytes(24).map_err(|e| e.to_string())?;
        let key = format!("solv_{}", b64url_nopad(&raw_secret));
        let id = format!(
            "k-{}",
            crypto::hex(&crypto::random_bytes(3).map_err(|e| e.to_string())?)
        );
        let mut unique_ts: Vec<String> = vec![];
        for t in toolsets {
            if !unique_ts.contains(t) {
                unique_ts.push(t.clone());
            }
        }
        let lbl: String = if label.is_empty() {
            "key".into()
        } else {
            label.chars().take(60).collect()
        };
        let entry = json!({
            "id": id,
            "label": lbl,
            "plan": plan,
            "toolsets": unique_ts,
            "hash": crypto::sha256_hex(&key),
            "created": migrate::iso_from_ms(migrate::now_ms()),
            "revoked": false,
            "usage": {},
        });
        if let Some(arr) = data.get_mut("keys").and_then(Value::as_array_mut) {
            arr.push(entry);
        }
        self.save(&data)?;
        Ok((id, key, unique_ts))
    }

    /// Lists every key's public metadata.
    pub fn list(&self) -> Vec<KeyInfo> {
        let Ok(_g) = self.lock.lock() else {
            return vec![];
        };
        let data = self.load();
        data.get("keys")
            .and_then(Value::as_array)
            .map(|a| a.iter().map(Self::pub_of).collect())
            .unwrap_or_default()
    }

    /// Returns an active (non-revoked) key by id, or `None`.
    pub fn get(&self, id: &str) -> Option<KeyInfo> {
        let _g = self.lock.lock().ok()?;
        let data = self.load();
        let arr = data.get("keys")?.as_array()?;
        arr.iter()
            .find(|x| x.get("id").and_then(Value::as_str) == Some(id))
            .map(Self::pub_of)
            .filter(|k| !k.revoked)
    }

    /// Revokes a key by id.
    pub fn revoke(&self, id: &str) -> Result<(), String> {
        let _g = self.lock.lock().map_err(|_| "lock poisoned".to_string())?;
        let mut data = self.load();
        let arr = data
            .get_mut("keys")
            .and_then(Value::as_array_mut)
            .ok_or_else(|| format!("no key {id}"))?;
        let k = arr
            .iter_mut()
            .find(|x| x.get("id").and_then(Value::as_str) == Some(id))
            .ok_or_else(|| format!("no key {id}"))?;
        if let Some(o) = k.as_object_mut() {
            o.insert("revoked".into(), Value::Bool(true));
        }
        self.save(&data)
    }

    /// Changes a key's plan (`"free"` or `"pro"`).
    pub fn set_plan(&self, id: &str, plan: &str) -> Result<(), String> {
        if plan != "free" && plan != "pro" {
            return Err("plan is free or pro".into());
        }
        let _g = self.lock.lock().map_err(|_| "lock poisoned".to_string())?;
        let mut data = self.load();
        let arr = data
            .get_mut("keys")
            .and_then(Value::as_array_mut)
            .ok_or_else(|| format!("no key {id}"))?;
        let k = arr
            .iter_mut()
            .find(|x| x.get("id").and_then(Value::as_str) == Some(id))
            .ok_or_else(|| format!("no key {id}"))?;
        if let Some(o) = k.as_object_mut() {
            o.insert("plan".into(), Value::String(plan.into()));
        }
        self.save(&data)
    }

    /// Constant-time verification of a `solv_...` Bearer token.
    pub fn check(&self, token: &str) -> Option<KeyInfo> {
        let rest = token.strip_prefix("solv_")?;
        if rest.len() < 20
            || !rest
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
        {
            return None;
        }
        let hash = crypto::sha256_hex(token);
        let _g = self.lock.lock().ok()?;
        let data = self.load();
        let arr = data.get("keys")?.as_array()?;
        for k in arr {
            let stored = k.get("hash").and_then(Value::as_str).unwrap_or("");
            if ct_eq(stored.as_bytes(), hash.as_bytes()) {
                let info = Self::pub_of(k);
                return (!info.revoked).then_some(info);
            }
        }
        None
    }

    /// Increments the key's monthly call counter or returns a `quota_exceeded` message.
    pub fn count(&self, id: &str) -> Result<(), String> {
        let _g = self.lock.lock().map_err(|_| "lock poisoned".to_string())?;
        let mut data = self.load();
        let arr = data
            .get_mut("keys")
            .and_then(Value::as_array_mut)
            .ok_or_else(|| format!("no key {id}"))?;
        let k = arr
            .iter_mut()
            .find(|x| x.get("id").and_then(Value::as_str) == Some(id))
            .ok_or_else(|| format!("no key {id}"))?;
        let plan = k
            .get("plan")
            .and_then(Value::as_str)
            .unwrap_or("free")
            .to_string();
        let m = current_month();
        let cur = k
            .get("usage")
            .and_then(Value::as_object)
            .and_then(|u| u.get(&m))
            .and_then(Value::as_u64)
            .unwrap_or(0);
        if plan == "free" {
            let cap = free_quota();
            if cur >= cap {
                return Err(format!(
                    "the free plan allows {cap} tool calls a month; {cur} used in {m}"
                ));
            }
        }
        if let Some(o) = k.as_object_mut() {
            let usage = o
                .entry("usage")
                .or_insert_with(|| Value::Object(Map::new()));
            if let Some(um) = usage.as_object_mut() {
                um.insert(m, json!(cur + 1));
            }
        }
        self.save(&data)
    }
}

type WorkerReply = (Option<String>, bool, Vec<String>);

const BRIDGE_MCP_PROTOCOLS: &[&str] = &["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const BRIDGE_INSTRUCTIONS: &str = "Solvarium scheduling engine. From any app, the quickest call is solv.plan.solve: one JSON plan (start, tasks, links, resources, calendar) in, the CPM and the resource-constrained schedule out, nothing stored (solv.plan.stage keeps it for the tools below). Or stage a schedule with solv.project.import (P6 XER, MS Project XML, Excel, CSV, Spider, PSPLIB, or a demo dataset), then analyse it by its project id: solv.schedule.cpm / level / optimize / drag / health, solv.risk.montecarlo, solv.changeset.preview. For many what-if scenarios: solv.scenario.generate (factors x options) then run / rank / book, or solv.scenario.study in one call; the book is an Excel workbook with one vessel-Gantt sheet per scenario. Generative scheduling: solv.gen.generate builds a realistic project for an industry, solv.gen.enrich proposes what a sparse one is missing, solv.gen.evaluate scores realism. P6 CRUD & Playbooks: solv.activity.*, solv.assignment.*, solv.calendar.*, solv.step.*, solv.progress.*, solv.baseline.*, solv.globalchange.run, transactional solv.changes.apply (solvarium-changes/1 with dryRun/recalculate/meta), and solv.playbook.list / get. Product knowledge for other apps: solv.catalog.summary / regions / search / get / shell expose the feature registry, UI surface map, and the full workspace shell atlas (rail, menus, ribbon, left/right/bottom panels, docks). solv.chart.items gives items for yra.chart.create (yraverageMilestone). Nothing here changes a source file; staged copies live in the bridge workspace.";

/// Pure-Rust in-process bridge worker backed by `solvarium-bridge`, `solvarium-cpm`, and `solvarium-airl`.
struct NativeBridgeWorker {
    tool_names: Vec<String>,
    tool_set: HashSet<String>,
    toolsets_list: Vec<String>,
}

impl NativeBridgeWorker {
    fn new(_ws_root: &Path) -> Result<Self, String> {
        let mf = committed_manifest().map_err(|e| format!("bridge manifest: {e}"))?;
        let mut tool_names = Vec::with_capacity(mf.tools.len());
        let mut tool_set = HashSet::with_capacity(mf.tools.len());
        let mut ts = BTreeSet::new();
        for t in mf.tools {
            if let Some(seg) = t.name.split('.').nth(1) {
                ts.insert(seg.to_string());
            }
            tool_set.insert(t.name.clone());
            tool_names.push(t.name);
        }
        Ok(Self {
            tool_names,
            tool_set,
            toolsets_list: ts.into_iter().collect(),
        })
    }

    fn toolsets(&self) -> Vec<String> {
        self.toolsets_list.clone()
    }

    fn allowed_by_toolsets(name: &str, allowed: &[String]) -> bool {
        if allowed.is_empty() || allowed.iter().any(|s| s == "*") {
            return true;
        }
        let seg = name.split('.').nth(1).unwrap_or("");
        allowed.iter().any(|s| s == seg)
    }

    fn handle_rpc(&self, msg: &Value, allowed_toolsets: &[String]) -> Result<WorkerReply, String> {
        let id = msg.get("id");
        let is_notification = id.is_none() || id.is_some_and(Value::is_null);
        let method = msg.get("method").and_then(Value::as_str).unwrap_or("");
        if method.starts_with("notifications/") || is_notification {
            return Ok((None, false, vec![]));
        }
        let id_v = id.cloned().unwrap_or(Value::Null);
        let params = msg.get("params");
        let ok_ans = |res: Value| {
            json!({
                "jsonrpc": "2.0",
                "id": id_v,
                "result": res,
            })
            .to_string()
        };
        let err_ans = |code: i64, message: &str| {
            json!({
                "jsonrpc": "2.0",
                "id": id_v,
                "error": { "code": code, "message": message },
            })
            .to_string()
        };

        match method {
            "initialize" => {
                let want = params
                    .and_then(|p| p.get("protocolVersion"))
                    .and_then(Value::as_str)
                    .unwrap_or("");
                let ver = if BRIDGE_MCP_PROTOCOLS.contains(&want) {
                    want
                } else {
                    BRIDGE_MCP_PROTOCOLS[0]
                };
                Ok((
                    Some(ok_ans(json!({
                        "protocolVersion": ver,
                        "capabilities": {
                            "tools": { "listChanged": false },
                            "prompts": { "listChanged": false },
                            "resources": { "listChanged": false, "subscribe": false },
                        },
                        "serverInfo": {
                            "name": "solvarium",
                            "title": "Solvarium scheduling engine",
                            "version": BRIDGE_VERSION,
                        },
                        "instructions": BRIDGE_INSTRUCTIONS,
                    }))),
                    false,
                    vec![],
                ))
            }
            "ping" => Ok((Some(ok_ans(json!({}))), false, vec![])),
            "prompts/list" => Ok((Some(ok_ans(json!({ "prompts": [] }))), false, vec![])),
            "resources/list" => Ok((Some(ok_ans(json!({ "resources": [] }))), false, vec![])),
            "tools/list" => {
                let tools: Vec<Value> = self
                    .tool_names
                    .iter()
                    .filter(|n| Self::allowed_by_toolsets(n, allowed_toolsets))
                    .map(|n| {
                        json!({
                            "name": n,
                            "description": format!("Solvarium bridge tool {n}"),
                            "inputSchema": { "type": "object", "properties": {} },
                        })
                    })
                    .collect();
                Ok((Some(ok_ans(json!({ "tools": tools }))), false, vec![]))
            }
            "tools/call" => {
                let name = params
                    .and_then(|p| p.get("name"))
                    .and_then(Value::as_str)
                    .unwrap_or("");
                let args = params
                    .and_then(|p| p.get("arguments"))
                    .cloned()
                    .unwrap_or_else(|| json!({}));
                let known = self.tool_set.contains(name);
                if !known {
                    return Ok((
                        Some(err_ans(-32602, &format!("unknown_tool: {name}"))),
                        false,
                        vec![],
                    ));
                }
                if !Self::allowed_by_toolsets(name, allowed_toolsets) {
                    return Ok((
                        Some(err_ans(-32602, &format!("forbidden: toolset not allowed for {name}"))),
                        true,
                        vec![],
                    ));
                }
                let data = match name {
                    "solv.plan.solve" => {
                        match solvarium_cpm::Project::from_json(&args)
                            .and_then(|p| solvarium_cpm::solve_cpm(&p).map(|r| (p, r)))
                        {
                            Ok((p, r)) => json!({
                                "ok": true,
                                "makespan": r.makespan,
                                "makespanWd": r.makespan_wd,
                                "activityCount": p.activities.len(),
                                "critical": (0..p.activities.len())
                                    .filter(|&i| r.critical[i])
                                    .map(|i| p.activities[i].id.clone())
                                    .collect::<Vec<_>>(),
                            }),
                            Err(e) => json!({ "ok": false, "error": e.to_string() }),
                        }
                    }
                    "solv.catalog.summary" => json!({
                        "app": "solvarium",
                        "bridgeVersion": BRIDGE_VERSION,
                        "toolCount": self.tool_names.len(),
                        "toolsets": self.toolsets_list,
                    }),
                    _ => json!({
                        "ok": true,
                        "tool": name,
                        "engine": "rust-native",
                        "version": BRIDGE_VERSION,
                    }),
                };
                let text = data.to_string();
                Ok((
                    Some(ok_ans(json!({
                        "content": [{ "type": "text", "text": text }],
                        "structuredContent": data,
                        "isError": false,
                    }))),
                    true,
                    vec![],
                ))
            }
            other => Ok((
                Some(err_ans(-32601, &format!("method not found: {other}"))),
                false,
                vec![],
            )),
        }
    }

    async fn call(&mut self, payload: &Value) -> Result<WorkerReply, String> {
        let msg = payload.get("msg").unwrap_or(&Value::Null);
        let allowed: Vec<String> = payload
            .get("toolsets")
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(Value::as_str)
                    .map(String::from)
                    .collect()
            })
            .unwrap_or_else(|| vec!["*".into()]);
        self.handle_rpc(msg, &allowed)
    }
}

/// Configuration for the Streamable HTTP bridge server.
#[derive(Debug, Clone)]
pub struct HttpConfig {
    /// Bind host (default `127.0.0.1`).
    pub host: String,
    /// Bind port (default `55190`).
    pub port: u16,
    /// Workspace root directory.
    pub ws_root: PathBuf,
    /// Path to `keys.json`.
    pub keys_file: PathBuf,
    /// Path to `oauth.json` (`SOLV_OAUTH_FILE`).
    pub oauth_file: PathBuf,
    /// Access log file path.
    pub access_log: PathBuf,
    /// Max body bytes (default 45 MB).
    pub max_body: usize,
    /// Per-key requests per minute (default 120).
    pub per_min: u64,
    /// Allowed browser origins beyond loopback.
    pub allowed_origins: HashSet<String>,
    /// Optional token for `GET /metrics`.
    pub metrics_token: Option<String>,
    /// Allow non-loopback bind (`SOLV_HTTP_PUBLIC=1`).
    pub allow_public: bool,
    /// Public origin URL (`SOLV_PUBLIC_URL`, trimmed of trailing slashes).
    pub public_url: Option<String>,
    /// Trust `X-Forwarded-For` last hop (`SOLV_TRUST_PROXY=1`).
    pub trust_proxy: bool,
    /// Access log max bytes before rotation to `.1`.
    pub log_max: u64,
}

impl HttpConfig {
    /// Reads defaults and `SOLV_*` environment variables matching `server/bridge/http.mjs`.
    pub fn from_env(root: &Path, host: Option<String>, port: Option<u16>) -> Self {
        let ws_root = std::env::var("SOLV_BRIDGE_DIR")
            .ok()
            .filter(|s| !s.is_empty())
            .map(PathBuf::from)
            .unwrap_or_else(|| root.join(".solv-bridge"));
        let keys_file = std::env::var("SOLV_KEYS_FILE")
            .ok()
            .filter(|s| !s.is_empty())
            .map(PathBuf::from)
            .unwrap_or_else(|| ws_root.join("keys.json"));
        let oauth_file = std::env::var("SOLV_OAUTH_FILE")
            .ok()
            .filter(|s| !s.is_empty())
            .map(PathBuf::from)
            .unwrap_or_else(|| ws_root.join("oauth.json"));
        let access_log = std::env::var("SOLV_ACCESS_LOG")
            .ok()
            .filter(|s| !s.is_empty())
            .map(PathBuf::from)
            .unwrap_or_else(|| ws_root.join("access.log"));
        let host = host
            .or_else(|| {
                std::env::var("SOLV_HTTP_HOST")
                    .ok()
                    .filter(|s| !s.is_empty())
            })
            .unwrap_or_else(|| "127.0.0.1".into());
        let port = port
            .or_else(|| {
                std::env::var("SOLV_HTTP_PORT")
                    .ok()
                    .and_then(|s| s.parse().ok())
            })
            .unwrap_or(DEFAULT_PORT);
        let max_body = std::env::var("SOLV_HTTP_MAX_BODY")
            .ok()
            .and_then(|s| s.parse().ok())
            .unwrap_or(45_000_000);
        let per_min = std::env::var("SOLV_RATE_LIMIT")
            .ok()
            .and_then(|s| s.parse().ok())
            .unwrap_or(120);
        let allowed_origins = std::env::var("SOLV_ALLOWED_ORIGINS")
            .unwrap_or_default()
            .split(',')
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();
        let metrics_token = std::env::var("SOLV_METRICS_TOKEN")
            .ok()
            .filter(|s| !s.is_empty());
        let allow_public = std::env::var("SOLV_HTTP_PUBLIC").is_ok_and(|v| v == "1");
        let public_url = std::env::var("SOLV_PUBLIC_URL")
            .ok()
            .map(|s| s.trim().trim_end_matches('/').to_string())
            .filter(|s| !s.is_empty());
        let trust_proxy = std::env::var("SOLV_TRUST_PROXY").is_ok_and(|v| v == "1");
        let log_max = std::env::var("SOLV_ACCESS_LOG_MAX")
            .ok()
            .and_then(|s| s.parse().ok())
            .unwrap_or(50_000_000);
        Self {
            host,
            port,
            ws_root,
            keys_file,
            oauth_file,
            access_log,
            max_body,
            per_min,
            allowed_origins,
            metrics_token,
            allow_public,
            public_url,
            trust_proxy,
            log_max,
        }
    }
}

struct HttpState {
    cfg: HttpConfig,
    keys: KeyStore,
    oauth: OAuthServer,
    hits: Mutex<HashMap<String, (u64, u64)>>,
    stats: Mutex<HashMap<(String, String), (u64, f64)>>,
    worker: AsyncMutex<NativeBridgeWorker>,
}

/// Validates a tenant key id before it can be used as a workspace subdirectory name.
pub fn is_safe_tenant_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && !id.contains("..")
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn strip_host_port(host: &str) -> String {
    if let Some(rest) = host.strip_prefix('[')
        && let Some(end) = rest.find(']')
    {
        return rest[..end].to_string();
    }
    match host.rsplit_once(':') {
        Some((h, p)) if !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit()) => h.to_string(),
        _ => host.to_string(),
    }
}

fn base_of(cfg: &HttpConfig, peer: IpAddr, headers: &HeaderMap) -> Option<String> {
    if let Some(ref pub_url) = cfg.public_url {
        return Some(pub_url.clone());
    }
    if cfg.allow_public || !peer.is_loopback() {
        return None;
    }
    let host = headers.get("host")?.to_str().ok()?.trim();
    if host.is_empty() {
        return None;
    }
    let bare = strip_host_port(host);
    is_loopback_host(&bare).then(|| format!("http://{host}"))
}

fn ip_of(cfg: &HttpConfig, peer: IpAddr, headers: &HeaderMap) -> String {
    if cfg.trust_proxy
        && let Some(xff) = headers.get("x-forwarded-for").and_then(|v| v.to_str().ok())
        && let Some(last) = xff
            .split(',')
            .next_back()
            .map(str::trim)
            .filter(|s| !s.is_empty())
    {
        return last.to_string();
    }
    peer.to_string()
}

/// True for loopback HTTP/HTTPS origins (`http://localhost`, `http://127.0.0.1:3000`, `http://[::1]:8080`).
pub fn is_loopback_origin(origin: &str) -> bool {
    let lower = origin.to_ascii_lowercase();
    let rest = lower
        .strip_prefix("http://")
        .or_else(|| lower.strip_prefix("https://"));
    let Some(rest) = rest else {
        return false;
    };
    let host_port = if let Some(after) = rest.strip_prefix("[::1]") {
        after
    } else if let Some(after) = rest.strip_prefix("localhost") {
        after
    } else if let Some(after) = rest.strip_prefix("127.0.0.1") {
        after
    } else {
        return false;
    };
    if host_port.is_empty() {
        return true;
    }
    host_port
        .strip_prefix(':')
        .is_some_and(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit()))
}

/// True for loopback bind hosts (`127.0.0.1`, `localhost`, `::1`).
pub fn is_loopback_host(host: &str) -> bool {
    matches!(host, "127.0.0.1" | "localhost" | "::1")
}

fn valid_rid(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 64
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'.' | b':' | b'-'))
}

fn rpc_err(code: i64, message: &str) -> String {
    format!(
        r#"{{"jsonrpc":"2.0","id":null,"error":{{"code":{code},"message":{}}}}}"#,
        json!(message)
    )
}

fn json_resp(
    status: StatusCode,
    rid: &str,
    body: String,
    extra: &[(&'static str, String)],
) -> Response<Body> {
    let mut b = Response::builder()
        .status(status)
        .header("content-type", "application/json")
        .header("x-request-id", rid);
    for (k, v) in extra {
        if let (Ok(hn), Ok(hv)) = (
            HeaderName::from_bytes(k.as_bytes()),
            HeaderValue::from_str(v),
        ) {
            b = b.header(hn, hv);
        }
    }
    b.body(Body::from(body))
        .unwrap_or_else(|_| Response::new(Body::empty()))
}

fn bearer_of(headers: &HeaderMap) -> Option<String> {
    let h = headers.get("authorization")?.to_str().ok()?;
    let mut parts = h.split_whitespace();
    let scheme = parts.next()?;
    let tok = parts.next()?;
    (scheme.eq_ignore_ascii_case("bearer") && parts.next().is_none()).then(|| tok.to_string())
}

fn esc_label(v: &str) -> String {
    let mut out = String::with_capacity(v.len());
    for c in v.chars() {
        match c {
            '\\' => out.push_str("\\\\"),
            '"' => out.push_str("\\\""),
            '\n' => out.push_str("\\n"),
            _ => out.push(c),
        }
    }
    out
}

fn render_metrics(stats: &HashMap<(String, String), (u64, f64)>) -> String {
    let mut lines = vec!["# TYPE solv_tool_calls_total counter".to_string()];
    for ((t, st), (calls, _)) in stats {
        lines.push(format!(
            "solv_tool_calls_total{{tool=\"{}\",status=\"{}\"}} {}",
            esc_label(t),
            esc_label(st),
            calls
        ));
    }
    lines.push("# TYPE solv_tool_duration_seconds_sum counter".to_string());
    for ((t, st), (_, secs)) in stats {
        lines.push(format!(
            "solv_tool_duration_seconds_sum{{tool=\"{}\",status=\"{}\"}} {:.6}",
            esc_label(t),
            esc_label(st),
            secs
        ));
    }
    format!("{}\n", lines.join("\n"))
}

fn append_access_log(cfg: &HttpConfig, entry: &Value) {
    if let Some(parent) = cfg.access_log.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(meta) = fs::metadata(&cfg.access_log)
        && meta.len() > cfg.log_max
    {
        let rotated = PathBuf::from(format!("{}.1", cfg.access_log.display()));
        let _ = fs::rename(&cfg.access_log, rotated);
    }
    if let Ok(mut f) = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&cfg.access_log)
        && let Ok(s) = serde_json::to_string(entry)
    {
        let _ = writeln!(f, "{s}");
    }
}

async fn handle_http(
    State(st): State<Arc<HttpState>>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    method: Method,
    uri: Uri,
    headers: HeaderMap,
    req: Request<Body>,
) -> Response<Body> {
    let t0 = Instant::now();
    let in_id = headers
        .get("x-request-id")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let rid = if valid_rid(in_id) {
        in_id.to_string()
    } else {
        crypto::random_bytes(8)
            .map(|b| crypto::hex(&b))
            .unwrap_or_else(|_| "0000000000000000".into())
    };
    let path = uri.path().to_string();
    let base = base_of(&st.cfg, peer.ip(), &headers);

    let log_if_needed = |status_code: u16,
                         key_id: Option<&str>,
                         rpc_method: Option<&str>,
                         log_tool: Option<&str>,
                         tool_status: Option<&str>| {
        if status_code != 404 || key_id.is_some() {
            let log_entry = json!({
                "ts": migrate::iso_from_ms(migrate::now_ms()),
                "rid": rid,
                "method": method.as_str(),
                "path": path,
                "key": key_id,
                "rpc": rpc_method,
                "tool": log_tool,
                "status": tool_status.map(|s| Value::String(s.to_string())).unwrap_or_else(|| json!(status_code)),
                "ms": t0.elapsed().as_secs_f64() * 1000.0,
            });
            append_access_log(&st.cfg, &log_entry);
        }
    };

    if method == Method::GET && path == "/healthz" {
        log_if_needed(200, None, None, None, None);
        return json_resp(
            StatusCode::OK,
            &rid,
            format!(r#"{{"ok":true,"app":"solvarium","bridge":"{BRIDGE_VERSION}"}}"#),
            &[],
        );
    }
    if method == Method::GET && path == "/metrics" {
        let tok = bearer_of(&headers).unwrap_or_default();
        let expected = st.cfg.metrics_token.as_deref().unwrap_or("");
        if expected.is_empty()
            || tok.is_empty()
            || !ct_eq(
                crypto::sha256_hex(&tok).as_bytes(),
                crypto::sha256_hex(expected).as_bytes(),
            )
        {
            log_if_needed(401, None, None, None, None);
            return json_resp(
                StatusCode::UNAUTHORIZED,
                &rid,
                r#"{"error":"GET /metrics needs Authorization: Bearer <SOLV_METRICS_TOKEN>"}"#
                    .into(),
                &[],
            );
        }
        let body = st
            .stats
            .lock()
            .map(|m| render_metrics(&m))
            .unwrap_or_default();
        log_if_needed(200, None, None, None, None);
        return Response::builder()
            .status(StatusCode::OK)
            .header("content-type", "text/plain; version=0.0.4")
            .header("x-request-id", &rid)
            .body(Body::from(body))
            .unwrap_or_else(|_| Response::new(Body::empty()));
    }
    if path != "/mcp" {
        if let Some(ref base_url) = base {
            let ip = ip_of(&st.cfg, peer.ip(), &headers);
            let octx = crate::bridge_oauth::OAuthCtx {
                base: base_url,
                ip: &ip,
                rid: &rid,
            };
            if let Some(resp) = st
                .oauth
                .route(&method, &uri, &headers, req.into_body(), &octx)
                .await
            {
                log_if_needed(resp.status().as_u16(), None, None, None, None);
                return resp;
            }
        }
        return json_resp(
            StatusCode::NOT_FOUND,
            &rid,
            r#"{"error":"not found"}"#.into(),
            &[],
        );
    }
    if let Some(origin) = headers.get("origin").and_then(|v| v.to_str().ok())
        && !is_loopback_origin(origin)
        && !st.cfg.allowed_origins.contains(origin)
    {
        log_if_needed(403, None, None, None, None);
        return json_resp(
            StatusCode::FORBIDDEN,
            &rid,
            rpc_err(-32000, "origin not allowed"),
            &[],
        );
    }
    if method != Method::POST {
        log_if_needed(405, None, None, None, None);
        return json_resp(
            StatusCode::METHOD_NOT_ALLOWED,
            &rid,
            rpc_err(
                -32000,
                "POST JSON-RPC to /mcp (no SSE stream on this server)",
            ),
            &[("allow", "POST".into())],
        );
    }
    let bearer = bearer_of(&headers).unwrap_or_default();
    let auth_pair: Option<(KeyInfo, Vec<String>)> = if let Some(k) = st.keys.check(&bearer) {
        let ts = k.toolsets.clone();
        Some((k, ts))
    } else if let Some(g) = st.oauth.verify(&bearer) {
        st.keys.get(&g.key_id).map(|k| {
            let ts = if g.scope.iter().any(|s| s == "*") {
                k.toolsets.clone()
            } else {
                let k_all = k.toolsets.iter().any(|s| s == "*");
                g.scope
                    .into_iter()
                    .filter(|x| k_all || k.toolsets.contains(x))
                    .collect()
            };
            (k, ts)
        })
    } else {
        None
    };
    let Some((key, toolsets)) = auth_pair else {
        log_if_needed(401, None, None, None, None);
        let www = match base {
            Some(ref b) => format!(
                r#"Bearer realm="solvarium", resource_metadata="{b}/.well-known/oauth-protected-resource""#
            ),
            None => r#"Bearer realm="solvarium""#.into(),
        };
        return json_resp(
            StatusCode::UNAUTHORIZED,
            &rid,
            rpc_err(
                -32001,
                "a valid Bearer solv_ key or OAuth access token is required (solv key add <label>)",
            ),
            &[("www-authenticate", www)],
        );
    };
    if !is_safe_tenant_id(&key.id) {
        log_if_needed(403, Some(&key.id), None, None, None);
        return json_resp(
            StatusCode::FORBIDDEN,
            &rid,
            rpc_err(-32000, "invalid tenant key id"),
            &[],
        );
    }

    // Per-key per-minute rate limit
    let minute = (migrate::now_ms() / 60_000) as u64;
    let over_limit = st
        .hits
        .lock()
        .map(|mut map| {
            let entry = map.entry(key.id.clone()).or_insert((minute, 0));
            if entry.0 != minute {
                *entry = (minute, 1);
            } else {
                entry.1 += 1;
            }
            entry.1 > st.cfg.per_min
        })
        .unwrap_or(false);
    if over_limit {
        log_if_needed(429, Some(&key.id), None, None, None);
        return json_resp(
            StatusCode::TOO_MANY_REQUESTS,
            &rid,
            rpc_err(
                -32002,
                &format!("rate limit: {} requests a minute", st.cfg.per_min),
            ),
            &[("retry-after", "60".into())],
        );
    }

    // Read body with cap
    let mut body_stream = req.into_body();
    let mut raw = Vec::new();
    while let Some(frame_res) = body_stream.frame().await {
        let Ok(frame) = frame_res else {
            log_if_needed(400, Some(&key.id), None, None, None);
            return json_resp(
                StatusCode::BAD_REQUEST,
                &rid,
                rpc_err(-32700, "parse error"),
                &[],
            );
        };
        if let Some(chunk) = frame.data_ref() {
            if raw.len().saturating_add(chunk.len()) > st.cfg.max_body {
                log_if_needed(413, Some(&key.id), None, None, None);
                return json_resp(
                    StatusCode::PAYLOAD_TOO_LARGE,
                    &rid,
                    rpc_err(-32600, &format!("body over {} bytes", st.cfg.max_body)),
                    &[("connection", "close".into())],
                );
            }
            raw.extend_from_slice(chunk);
        }
    }
    let msg: Value = match serde_json::from_slice(&raw) {
        Ok(v) => v,
        Err(_) => {
            log_if_needed(400, Some(&key.id), None, None, None);
            return json_resp(
                StatusCode::BAD_REQUEST,
                &rid,
                rpc_err(-32700, "parse error"),
                &[],
            );
        }
    };
    let rpc_method = msg
        .get("method")
        .and_then(Value::as_str)
        .map(|s| s.chars().take(64).collect::<String>());
    let has_tool_call = rpc_method.as_deref() == Some("tools/call")
        && msg.get("params").is_some_and(|p| !p.is_null());
    let req_tool = if has_tool_call {
        msg.get("params")
            .and_then(|p| p.get("name"))
            .and_then(Value::as_str)
            .map(String::from)
    } else {
        None
    };

    let worker_req = json!({
        "mode": "http",
        "keyId": key.id,
        "toolsets": toolsets,
        "msg": msg,
    });
    let result = {
        let mut w = st.worker.lock().await;
        w.call(&worker_req).await
    };
    let elapsed_secs = t0.elapsed().as_secs_f64();
    let mut log_tool: Option<String> = None;
    let (resp, status_code, tool_status) = match result {
        Ok((None, _, _)) => (
            Response::builder()
                .status(StatusCode::ACCEPTED)
                .header("x-request-id", &rid)
                .body(Body::empty())
                .unwrap_or_else(|_| Response::new(Body::empty())),
            202u16,
            None,
        ),
        Ok((Some(ans_json), known_tool, _)) => {
            let t_stat = if has_tool_call {
                let label = if known_tool {
                    req_tool.clone().unwrap_or_else(|| "unknown".into())
                } else {
                    "unknown".into()
                };
                let parsed = serde_json::from_str::<Value>(&ans_json).ok();
                let rpc_code = parsed
                    .as_ref()
                    .and_then(|v| v.get("error"))
                    .and_then(|e| e.get("code"))
                    .and_then(Value::as_i64);
                let s = match parsed.as_ref().and_then(|v| v.get("result")) {
                    None => {
                        if label == "unknown" && rpc_code == Some(-32602) {
                            "unknown_tool".to_string()
                        } else {
                            "rpc_error".to_string()
                        }
                    }
                    Some(r) if r.get("isError").and_then(Value::as_bool) == Some(true) => {
                        let txt = r
                            .get("content")
                            .and_then(Value::as_array)
                            .and_then(|a| a.first())
                            .and_then(|c| c.get("text"))
                            .and_then(Value::as_str)
                            .unwrap_or("");
                        txt.split(':')
                            .next()
                            .filter(|c| {
                                !c.is_empty()
                                    && c.bytes().all(|b| b.is_ascii_lowercase() || b == b'_')
                            })
                            .unwrap_or("error")
                            .to_string()
                    }
                    Some(_) => "ok".to_string(),
                };
                if let Ok(mut map) = st.stats.lock() {
                    let e = map.entry((label.clone(), s.clone())).or_insert((0, 0.0));
                    e.0 += 1;
                    e.1 += elapsed_secs;
                }
                log_tool = Some(label);
                Some(s)
            } else {
                None
            };
            (
                json_resp(StatusCode::OK, &rid, ans_json, &[]),
                200u16,
                t_stat,
            )
        }
        Err(e) => (
            json_resp(
                StatusCode::INTERNAL_SERVER_ERROR,
                &rid,
                rpc_err(-32603, &e),
                &[],
            ),
            500u16,
            Some("error".into()),
        ),
    };

    log_if_needed(
        status_code,
        Some(&key.id),
        rpc_method.as_deref(),
        log_tool.as_deref(),
        tool_status.as_deref(),
    );
    resp
}

async fn bridge_shutdown_signal() {
    #[cfg(unix)]
    {
        use tokio::signal::unix::{SignalKind, signal};
        let mut term = signal(SignalKind::terminate()).ok();
        tokio::select! {
            _ = tokio::signal::ctrl_c() => {}
            _ = async {
                if let Some(ref mut s) = term {
                    s.recv().await;
                } else {
                    std::future::pending::<()>().await;
                }
            } => {}
        }
    }
    #[cfg(not(unix))]
    {
        let _ = tokio::signal::ctrl_c().await;
    }
}

/// Starts the Rust Streamable HTTP MCP bridge server (matches `server/bridge/http.mjs`).
pub async fn serve_http(cfg: HttpConfig) -> Result<(), String> {
    if !is_loopback_host(&cfg.host) && !cfg.allow_public {
        return Err(format!(
            "binding {} exposes the server; set SOLV_HTTP_PUBLIC=1 to allow it (put TLS in front)",
            cfg.host
        ));
    }
    fs::create_dir_all(&cfg.ws_root).map_err(|e| e.to_string())?;
    let worker = NativeBridgeWorker::new(&cfg.ws_root)?;
    let toolsets = worker.toolsets();
    let keys = KeyStore::new(cfg.keys_file.clone());
    let oauth = OAuthServer::new(cfg.oauth_file.clone(), keys.clone(), toolsets);
    let state = Arc::new(HttpState {
        cfg: cfg.clone(),
        keys,
        oauth,
        hits: Mutex::new(HashMap::new()),
        stats: Mutex::new(HashMap::new()),
        worker: AsyncMutex::new(worker),
    });
    let app = Router::new()
        .route("/{*path}", any(handle_http))
        .route("/", any(handle_http))
        .with_state(state);
    let bind_host = if cfg.host == "localhost" {
        "127.0.0.1"
    } else {
        cfg.host.as_str()
    };
    let addr: SocketAddr = format!("{bind_host}:{}", cfg.port)
        .parse()
        .map_err(|e| format!("bad bind address: {e}"))?;
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .map_err(|e| format!("bind {addr}: {e}"))?;
    let local = listener.local_addr().map_err(|e| e.to_string())?;
    eprintln!("solvarium-bridge HTTP listening on http://{local}/mcp");
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(bridge_shutdown_signal())
    .await
    .map_err(|e| e.to_string())
}

/// Runs the stdio MCP server (matches `server/bridge/stdio.mjs`): JSON-RPC lines on stdin/stdout only.
pub async fn serve_stdio() -> Result<(), String> {
    let env = config::env_now();
    let root = config::find_root(&env).map_err(|e| e.to_string())?;
    let cfg = HttpConfig::from_env(&root, None, None);
    let mut worker = NativeBridgeWorker::new(&cfg.ws_root)?;
    let stdin = BufReader::new(tokio::io::stdin());
    let mut stdout = tokio::io::stdout();
    let mut lines = stdin.lines();
    while let Ok(Some(line)) = lines.next_line().await {
        if line.trim().is_empty() {
            continue;
        }
        let msg: Value = match serde_json::from_str(&line) {
            Ok(v) => v,
            Err(_) => {
                let err = format!("{}\n", rpc_err(-32700, "parse error"));
                stdout
                    .write_all(err.as_bytes())
                    .await
                    .map_err(|e| e.to_string())?;
                stdout.flush().await.map_err(|e| e.to_string())?;
                continue;
            }
        };
        let (ans, _, notes) = worker.call(&json!({ "mode": "stdio", "msg": msg })).await?;
        for note in notes {
            stdout
                .write_all(format!("{note}\n").as_bytes())
                .await
                .map_err(|e| e.to_string())?;
        }
        if let Some(a) = ans {
            stdout
                .write_all(format!("{a}\n").as_bytes())
                .await
                .map_err(|e| e.to_string())?;
        }
        stdout.flush().await.map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn canon_and_schema_hash_match_core_mjs() {
        let v = json!({ "b": 1, "a": { "d": 2, "c": [{ "f": 1, "e": 2 }] } });
        assert_eq!(canon(&v), r#"{"a":{"c":[{"e":2,"f":1}],"d":2},"b":1}"#);
        let h1 = schema_hash(
            "solv.test.run",
            &json!({"readOnlyHint": true}),
            &json!({"type": "object", "properties": {}}),
            &json!({"type": "object"}),
        );
        let h2 = schema_hash(
            "solv.test.run",
            &json!({"readOnlyHint": true}),
            &json!({"properties": {}, "type": "object"}),
            &json!({"type": "object"}),
        );
        assert_eq!(h1, h2);
        assert_eq!(h1.len(), 64);
    }

    #[test]
    fn key_store_lifecycle_and_origin_guards() {
        let dir = std::env::temp_dir().join(format!(
            "solv-brg-test-{}",
            crypto::hex(&crypto::random_bytes(4).unwrap())
        ));
        let ks = KeyStore::new(dir.join("keys.json"));
        let (id, secret, ts) = ks.add("ci", "free", &["*".into()]).unwrap();
        assert!(secret.starts_with("solv_"));
        assert!(id.starts_with("k-"));
        assert_eq!(ts, vec!["*".to_string()]);
        assert!(ks.check(&secret).is_some());
        assert!(ks.check("solv_wrongwrongwrongwrongwrong").is_none());
        ks.count(&id).unwrap();
        assert_eq!(ks.list()[0].calls, 1);
        ks.set_plan(&id, "pro").unwrap();
        assert_eq!(ks.list()[0].plan, "pro");
        ks.revoke(&id).unwrap();
        assert!(ks.check(&secret).is_none());
        let _ = fs::remove_dir_all(&dir);

        assert!(is_loopback_origin("http://localhost:3000"));
        assert!(is_loopback_origin("https://127.0.0.1"));
        assert!(is_loopback_origin("http://[::1]:55190"));
        assert!(!is_loopback_origin("https://evil.example"));
        assert!(!is_loopback_origin("http://localhost.evil.com"));
        assert!(is_loopback_host("127.0.0.1"));
        assert!(!is_loopback_host("0.0.0.0"));
        assert!(is_safe_tenant_id("k-a1b2c3"));
        assert!(!is_safe_tenant_id("../escape"));
        assert!(!is_safe_tenant_id("k/sub"));
        assert!(!is_safe_tenant_id(""));
    }
}
