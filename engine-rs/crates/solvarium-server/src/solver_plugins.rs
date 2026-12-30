//! Language-agnostic Solver Plugin Host (`solvarium.solver.v1`) and deterministic Rust verifier.

use crate::config::{self, Env};
use crate::local_planner::is_same_origin;
use crate::pipeline::Reply;
use crate::static_serve::json_response;
use axum::body::Body;
use axum::http::{HeaderMap, Method, Response, StatusCode};
use http_body_util::{BodyExt, Full};
use hyper::body::Bytes;
use hyper_util::rt::TokioIo;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};
use std::net::{IpAddr, SocketAddr};
use std::path::{Component, Path, PathBuf};
use std::process::Stdio;
use std::time::{Duration, Instant};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio::process::Command;

pub const PROTOCOL_VERSION: &str = "solvarium.solver.v1";
const DEFAULT_TIMEOUT_MS: u64 = 15_000;
const MIN_TIMEOUT_MS: u64 = 100;
const MAX_TIMEOUT_MS: u64 = 120_000;
const DEFAULT_MAX_BYTES: usize = 16 * 1024 * 1024;
const EPS: f64 = 1e-6;

const FORBIDDEN_BODY_FIELDS: &[&str] = &[
    "command",
    "args",
    "executable",
    "script",
    "scriptPath",
    "url",
    "endpoint",
    "entrypoint",
    "cwd",
    "shell",
];

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct PluginEntrypoint {
    pub command: Option<String>,
    pub args: Option<Vec<String>>,
    pub cwd: Option<String>,
    pub url: Option<String>,
    #[serde(rename = "healthUrl")]
    pub health_url: Option<String>,
    pub headers: Option<BTreeMap<String, String>>,
    pub module: Option<String>,
    #[serde(rename = "exportName")]
    pub export_name: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize, Default)]
pub struct PluginLimits {
    #[serde(rename = "defaultTimeoutMs")]
    pub default_timeout_ms: Option<u64>,
    #[serde(rename = "maxOutputBytes")]
    pub max_output_bytes: Option<usize>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct PluginManifest {
    pub protocol: String,
    pub id: String,
    pub name: String,
    pub version: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub license: String,
    pub language: String,
    #[serde(default)]
    pub industries: Vec<String>,
    pub transport: String,
    pub entrypoint: PluginEntrypoint,
    #[serde(default)]
    pub capabilities: Value,
    #[serde(default)]
    pub limits: PluginLimits,
    #[serde(skip)]
    pub manifest_dir: PathBuf,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct Predecessor {
    pub id: String,
    #[serde(rename = "type", default = "default_fs")]
    pub rel_type: String,
    #[serde(default)]
    pub lag: f64,
}

fn default_fs() -> String {
    "FS".to_string()
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ResourceReq {
    pub id: String,
    pub units: f64,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ResourceDef {
    pub id: String,
    #[serde(default)]
    pub name: String,
    pub capacity: f64,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ActivityDef {
    pub id: String,
    #[serde(default)]
    pub name: String,
    pub duration: f64,
    #[serde(default)]
    pub predecessors: Vec<Predecessor>,
    #[serde(default)]
    pub resources: Vec<ResourceReq>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct SolverProject {
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default = "default_unit")]
    pub unit: String,
    #[serde(default)]
    pub resources: Vec<ResourceDef>,
    pub activities: Vec<ActivityDef>,
}

fn default_unit() -> String {
    "days".to_string()
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ScheduledActivity {
    pub id: String,
    pub start: f64,
    pub finish: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct Violation {
    pub kind: String,
    #[serde(rename = "activityId", skip_serializing_if = "Option::is_none")]
    pub activity_id: Option<String>,
    #[serde(rename = "predecessorId", skip_serializing_if = "Option::is_none")]
    pub predecessor_id: Option<String>,
    #[serde(rename = "resourceId", skip_serializing_if = "Option::is_none")]
    pub resource_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub time: Option<f64>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ScheduleKpis {
    pub makespan: f64,
    #[serde(rename = "activityCount")]
    pub activity_count: usize,
    #[serde(rename = "criticalCount")]
    pub critical_count: usize,
    #[serde(rename = "peakUtilizationPct")]
    pub peak_utilization_pct: f64,
    #[serde(rename = "avgUtilizationPct")]
    pub avg_utilization_pct: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct VerificationReport {
    pub feasible: bool,
    pub violations: Vec<Violation>,
    pub kpis: ScheduleKpis,
}

#[derive(Debug, Clone, Serialize)]
pub struct BaselineResult {
    #[serde(rename = "solverId")]
    pub solver_id: String,
    pub feasible: bool,
    pub makespan: f64,
    #[serde(rename = "durationMs")]
    pub duration_ms: f64,
    pub kpis: ScheduleKpis,
    pub schedule: Vec<ScheduledActivity>,
}

fn valid_plugin_id(id: &str) -> bool {
    let bytes = id.as_bytes();
    if bytes.len() < 2 || bytes.len() > 64 {
        return false;
    }
    if !(bytes[0].is_ascii_lowercase() || bytes[0].is_ascii_digit()) {
        return false;
    }
    bytes
        .iter()
        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(*b, b'.' | b'_' | b'-'))
}

fn header_str<'a>(headers: &'a HeaderMap, name: &str) -> &'a str {
    headers
        .get(name)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
}

pub fn is_accounts_mode(env: &Env) -> bool {
    env.get("AUTH_MODE").map(String::as_str) == Some("accounts")
        || env.get("SCHEDMATE_FRONT_AUTH").map(String::as_str) == Some("accounts")
}

pub fn server_plugins_enabled(env: &Env) -> bool {
    if let Some(raw) = env.get("SOLVARIUM_ALLOW_SOLVER_PLUGINS") {
        let v = raw.trim().to_ascii_lowercase();
        if v == "1" || v == "true" || v == "yes" {
            return true;
        }
        if v == "0" || v == "false" || v == "no" {
            return false;
        }
    }
    let prod = env.get("NODE_ENV").map(String::as_str) == Some("production");
    !is_accounts_mode(env) && !prod
}

fn static_auth_ok(headers: &HeaderMap, env: &Env) -> bool {
    if !is_accounts_mode(env) {
        return true;
    }
    if header_str(headers, "x-solv-admin") == "1" {
        return true;
    }
    if !header_str(headers, "x-solv-user").trim().is_empty() {
        return true;
    }
    if let Some(tok) = env.get("SCHEDMATE_ADMIN_TOKEN").filter(|t| !t.is_empty())
        && header_str(headers, "x-schedmate-admin-token") == tok.as_str()
    {
        return true;
    }
    false
}

fn plugin_search_dirs(env: &Env) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Some(raw) = env
        .get("SOLVARIUM_SOLVER_PLUGIN_DIR")
        .filter(|s| !s.is_empty())
    {
        let sep = if cfg!(windows) { ';' } else { ':' };
        for item in raw.split(sep) {
            let p = PathBuf::from(item.trim());
            if p.is_dir() {
                dirs.push(p);
            }
        }
    }
    if let Ok(root) = config::find_root(env) {
        let examples = root.join("plugins").join("solver-sdk").join("examples");
        if examples.is_dir() {
            dirs.push(examples);
        }
    }
    dirs
}

fn try_load_manifest(path: &Path) -> Option<PluginManifest> {
    let raw = std::fs::read_to_string(path).ok()?;
    let mut m: PluginManifest = serde_json::from_str(&raw).ok()?;
    if m.protocol != PROTOCOL_VERSION || !valid_plugin_id(&m.id) {
        return None;
    }
    if !matches!(m.transport.as_str(), "stdio" | "http" | "browser" | "wasm") {
        return None;
    }
    m.manifest_dir = path.parent()?.to_path_buf();
    Some(m)
}

pub fn discover_manifests(env: &Env) -> Vec<PluginManifest> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for dir in plugin_search_dirs(env) {
        let Ok(rd) = std::fs::read_dir(&dir) else {
            continue;
        };
        let mut entries: Vec<PathBuf> = rd.flatten().map(|e| e.path()).collect();
        entries.sort();
        for entry in entries {
            let candidate = if entry.is_dir() {
                entry.join("manifest.json")
            } else if entry
                .file_name()
                .and_then(|n| n.to_str())
                .is_some_and(|n| n.ends_with(".manifest.json"))
            {
                entry
            } else {
                continue;
            };
            if !candidate.is_file() {
                continue;
            }
            if let Some(m) = try_load_manifest(&candidate)
                && seen.insert(m.id.clone())
            {
                out.push(m);
            }
        }
    }
    out
}

fn public_manifest_json(m: &PluginManifest, server_enabled: bool) -> Value {
    let runnable = match m.transport.as_str() {
        "browser" | "wasm" => true,
        "stdio" | "http" => server_enabled,
        _ => false,
    };
    json!({
        "protocol": m.protocol,
        "id": m.id,
        "name": m.name,
        "version": m.version,
        "description": m.description,
        "author": m.author,
        "license": m.license,
        "language": m.language,
        "industries": m.industries,
        "transport": m.transport,
        "capabilities": m.capabilities,
        "limits": m.limits,
        "enabled": runnable,
    })
}

pub fn has_forbidden_override(body: &Value) -> Option<&'static str> {
    let obj = body.as_object()?;
    for &key in FORBIDDEN_BODY_FIELDS {
        if obj.contains_key(key) {
            return Some(key);
        }
    }
    if let Some(req) = obj.get("request").and_then(Value::as_object) {
        for &key in FORBIDDEN_BODY_FIELDS {
            if req.contains_key(key) {
                return Some(key);
            }
        }
    }
    None
}

fn is_loopback_host(host: &str) -> bool {
    let h = host
        .trim()
        .to_ascii_lowercase()
        .trim_start_matches('[')
        .trim_end_matches(']')
        .to_string();
    if h == "localhost" {
        return true;
    }
    if let Ok(ip) = h.parse::<IpAddr>() {
        return ip.is_loopback();
    }
    false
}

pub async fn validate_http_url(raw_url: &str, env: &Env) -> Result<url::Url, String> {
    let parsed = url::Url::parse(raw_url).map_err(|e| format!("Invalid plugin URL: {e}"))?;
    let scheme = parsed.scheme();
    if scheme != "http" && scheme != "https" {
        return Err("HTTP solver plugin URL must use http or https.".to_string());
    }
    let allow_remote = env
        .get("SOLVARIUM_SOLVER_ALLOW_REMOTE_HTTP")
        .map(String::as_str)
        == Some("1");
    if allow_remote {
        return Ok(parsed);
    }
    let host = parsed
        .host_str()
        .ok_or_else(|| "HTTP solver plugin URL is missing a host.".to_string())?;
    if !is_loopback_host(host) {
        return Err(format!(
            "SSRF guard blocked non-loopback solver URL host '{host}' (set SOLVARIUM_SOLVER_ALLOW_REMOTE_HTTP=1 to override)."
        ));
    }
    let port = parsed.port_or_known_default().unwrap_or(80);
    let addrs = tokio::net::lookup_host((host, port))
        .await
        .map_err(|e| format!("Failed to resolve solver host '{host}': {e}"))?;
    let mut resolved_any = false;
    for addr in addrs {
        resolved_any = true;
        if !addr.ip().is_loopback() {
            return Err(format!(
                "SSRF guard blocked non-loopback resolved IP '{}' for host '{host}'.",
                addr.ip()
            ));
        }
    }
    if !resolved_any {
        return Err(format!("Could not resolve solver host '{host}'."));
    }
    Ok(parsed)
}

fn resolve_safe_cwd(manifest: &PluginManifest) -> Result<PathBuf, String> {
    let base = manifest
        .manifest_dir
        .canonicalize()
        .map_err(|e| format!("Invalid manifest directory: {e}"))?;
    let Some(rel) = manifest.entrypoint.cwd.as_deref().filter(|s| !s.is_empty()) else {
        return Ok(base);
    };
    let rel_path = Path::new(rel);
    if rel_path.is_absolute()
        || rel_path
            .components()
            .any(|c| matches!(c, Component::ParentDir))
    {
        return Err("Plugin manifest cwd cannot escape manifest directory.".to_string());
    }
    let full = base.join(rel_path);
    let canon = full
        .canonicalize()
        .map_err(|e| format!("Invalid plugin cwd: {e}"))?;
    if !canon.starts_with(&base) {
        return Err("Plugin manifest cwd escapes manifest directory.".to_string());
    }
    Ok(canon)
}

fn configured_timeout_ms(manifest: &PluginManifest, req_limit: Option<u64>, env: &Env) -> u64 {
    let env_max = env
        .get("SOLVARIUM_SOLVER_TIMEOUT_MS")
        .and_then(|s| s.trim().parse::<u64>().ok())
        .unwrap_or(DEFAULT_TIMEOUT_MS)
        .clamp(MIN_TIMEOUT_MS, MAX_TIMEOUT_MS);
    let manifest_def = manifest.limits.default_timeout_ms.unwrap_or(env_max);
    let want = req_limit.unwrap_or(manifest_def);
    want.clamp(MIN_TIMEOUT_MS, env_max)
}

fn configured_max_bytes(manifest: &PluginManifest, env: &Env) -> usize {
    let env_max = env
        .get("SOLVARIUM_SOLVER_MAX_BYTES")
        .and_then(|s| s.trim().parse::<usize>().ok())
        .unwrap_or(DEFAULT_MAX_BYTES)
        .max(4096);
    manifest
        .limits
        .max_output_bytes
        .unwrap_or(env_max)
        .min(env_max)
}

async fn run_stdio_plugin(
    manifest: &PluginManifest,
    req_json: &[u8],
    timeout_ms: u64,
    max_bytes: usize,
) -> Result<Value, (u16, String)> {
    let cmd = manifest
        .entrypoint
        .command
        .as_deref()
        .filter(|s| !s.is_empty())
        .ok_or_else(|| {
            (
                500,
                "Manifest missing stdio entrypoint.command.".to_string(),
            )
        })?;
    let cwd = resolve_safe_cwd(manifest).map_err(|e| (400, e))?;
    let args = manifest.entrypoint.args.clone().unwrap_or_default();

    let mut child = Command::new(cmd)
        .args(&args)
        .current_dir(&cwd)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| (502, format!("Failed to spawn solver plugin '{cmd}': {e}")))?;

    let stdin = child.stdin.take();
    let mut stdout = child
        .stdout
        .take()
        .ok_or_else(|| (502, "Solver stdout unavailable.".to_string()))?;
    let mut stderr = child
        .stderr
        .take()
        .ok_or_else(|| (502, "Solver stderr unavailable.".to_string()))?;

    let io_fut = async {
        let write_fut = async {
            if let Some(mut s) = stdin {
                let _ = s.write_all(req_json).await;
                let _ = s.shutdown().await;
            }
        };
        let out_fut = async {
            let mut out_buf = Vec::new();
            let mut chunk = [0u8; 8192];
            loop {
                let n = stdout
                    .read(&mut chunk)
                    .await
                    .map_err(|e| (502, format!("Reading solver stdout failed: {e}")))?;
                if n == 0 {
                    break;
                }
                if out_buf.len() + n > max_bytes {
                    return Err((
                        502,
                        format!("Solver output exceeded {max_bytes} byte limit."),
                    ));
                }
                out_buf.extend_from_slice(&chunk[..n]);
            }
            Ok(out_buf)
        };
        let err_fut = async {
            let mut err_buf = Vec::new();
            let mut chunk = [0u8; 4096];
            loop {
                match stderr.read(&mut chunk).await {
                    Ok(0) | Err(_) => break,
                    Ok(n) => {
                        let remain = (16_usize * 1024).saturating_sub(err_buf.len());
                        if remain > 0 {
                            err_buf.extend_from_slice(&chunk[..n.min(remain)]);
                        }
                    }
                }
            }
            err_buf
        };
        let (_, out_res, err_buf) = tokio::join!(write_fut, out_fut, err_fut);
        let out_buf = out_res?;
        let status = child
            .wait()
            .await
            .map_err(|e| (502, format!("Waiting for solver failed: {e}")))?;
        Ok((status, out_buf, err_buf))
    };

    let (status, out_buf, err_buf) =
        match tokio::time::timeout(Duration::from_millis(timeout_ms), io_fut).await {
            Ok(Ok(res)) => res,
            Ok(Err(err)) => {
                let _ = child.kill().await;
                let _ = child.wait().await;
                return Err(err);
            }
            Err(_) => {
                let _ = child.kill().await;
                let _ = child.wait().await;
                return Err((
                    504,
                    format!("Solver plugin timed out after {timeout_ms} ms."),
                ));
            }
        };

    if !status.success() {
        let stderr_txt = String::from_utf8_lossy(&err_buf);
        return Err((
            502,
            format!(
                "Solver plugin exited with status {status}: {}",
                stderr_txt.trim()
            ),
        ));
    }

    serde_json::from_slice::<Value>(&out_buf)
        .map_err(|e| (502, format!("Solver plugin returned invalid JSON: {e}")))
}

async fn run_http_plugin(
    manifest: &PluginManifest,
    req_json: &[u8],
    timeout_ms: u64,
    max_bytes: usize,
    env: &Env,
) -> Result<Value, (u16, String)> {
    let raw_url = manifest
        .entrypoint
        .url
        .as_deref()
        .filter(|s| !s.is_empty())
        .ok_or_else(|| (400, "Manifest missing http entrypoint.url.".to_string()))?;
    let parsed = validate_http_url(raw_url, env)
        .await
        .map_err(|e| (403, e))?;
    if parsed.scheme() != "http" {
        return Err((
            400,
            "Local HTTP solver plugin transport expects http:// loopback URL.".to_string(),
        ));
    }
    let host = parsed.host_str().unwrap_or("127.0.0.1");
    let port = parsed.port_or_known_default().unwrap_or(80);
    let path_and_query = match parsed.query() {
        Some(q) => format!("{}?{q}", parsed.path()),
        None => parsed.path().to_string(),
    };
    let authority = format!("{host}:{port}");

    let fut = async {
        let stream = TcpStream::connect((host, port)).await.map_err(|e| {
            (
                502,
                format!("Could not connect to HTTP solver at {authority}: {e}"),
            )
        })?;
        let io = TokioIo::new(stream);
        let (mut sender, conn) = hyper::client::conn::http1::handshake(io)
            .await
            .map_err(|e| (502, format!("HTTP solver handshake failed: {e}")))?;
        tokio::spawn(async move {
            let _ = conn.await;
        });

        let mut req_builder = hyper::Request::builder()
            .method("POST")
            .uri(&path_and_query)
            .header("host", &authority)
            .header("content-type", "application/json")
            .header("accept", "application/json");
        if let Some(hdrs) = &manifest.entrypoint.headers {
            for (k, v) in hdrs {
                req_builder = req_builder.header(k.as_str(), v.as_str());
            }
        }
        let http_req = req_builder
            .body(Full::new(Bytes::copy_from_slice(req_json)))
            .map_err(|e| (500, format!("Failed building HTTP solver request: {e}")))?;
        let resp = sender
            .send_request(http_req)
            .await
            .map_err(|e| (502, format!("HTTP solver request failed: {e}")))?;
        let status = resp.status();
        let mut body = resp.into_body();
        let mut buf = Vec::new();
        while let Some(frame) = body.frame().await {
            let frame = frame.map_err(|e| (502, format!("HTTP solver body error: {e}")))?;
            if let Ok(data) = frame.into_data() {
                if buf.len() + data.len() > max_bytes {
                    return Err((
                        502,
                        format!("HTTP solver response exceeded {max_bytes} bytes."),
                    ));
                }
                buf.extend_from_slice(&data);
            }
        }
        if !status.is_success() {
            let snippet = String::from_utf8_lossy(&buf);
            return Err((
                502,
                format!("HTTP solver returned {status}: {}", snippet.trim()),
            ));
        }
        serde_json::from_slice::<Value>(&buf)
            .map_err(|e| (502, format!("HTTP solver returned invalid JSON: {e}")))
    };

    match tokio::time::timeout(Duration::from_millis(timeout_ms), fut).await {
        Ok(res) => res,
        Err(_) => Err((504, format!("HTTP solver timed out after {timeout_ms} ms."))),
    }
}

/// Deterministic Rust verifier: checks completeness, non-negative durations/dates,
/// all precedence links (`FS`/`SS`/`FF`/`SF` + lag), and renewable resource capacities.
pub fn verify_schedule(
    project: &SolverProject,
    schedule: &[ScheduledActivity],
) -> VerificationReport {
    let mut violations = Vec::new();
    let act_map: HashMap<&str, &ActivityDef> = project
        .activities
        .iter()
        .map(|a| (a.id.as_str(), a))
        .collect();
    let cap_map: HashMap<&str, f64> = project
        .resources
        .iter()
        .map(|r| (r.id.as_str(), r.capacity))
        .collect();

    let mut sched_map: HashMap<&str, &ScheduledActivity> = HashMap::new();
    for item in schedule {
        if !act_map.contains_key(item.id.as_str()) {
            violations.push(Violation {
                kind: "unknown_activity".to_string(),
                activity_id: Some(item.id.clone()),
                predecessor_id: None,
                resource_id: None,
                time: None,
                message: format!("Schedule contains unknown activity '{}'.", item.id),
            });
            continue;
        }
        if sched_map.insert(item.id.as_str(), item).is_some() {
            violations.push(Violation {
                kind: "duplicate_activity".to_string(),
                activity_id: Some(item.id.clone()),
                predecessor_id: None,
                resource_id: None,
                time: None,
                message: format!("Activity '{}' appears more than once in schedule.", item.id),
            });
        }
    }

    for res in &project.resources {
        if !res.capacity.is_finite() || res.capacity < -EPS {
            violations.push(Violation {
                kind: "invalid_resource_capacity".to_string(),
                activity_id: None,
                predecessor_id: None,
                resource_id: Some(res.id.clone()),
                time: None,
                message: format!(
                    "Resource '{}' has invalid capacity ({}).",
                    res.id, res.capacity
                ),
            });
        }
    }

    for act in &project.activities {
        if !act.duration.is_finite() || act.duration < -EPS {
            violations.push(Violation {
                kind: "invalid_duration".to_string(),
                activity_id: Some(act.id.clone()),
                predecessor_id: None,
                resource_id: None,
                time: None,
                message: format!(
                    "Activity '{}' has invalid duration ({}).",
                    act.id, act.duration
                ),
            });
        }
        for req in &act.resources {
            if !req.units.is_finite() || req.units < -EPS {
                violations.push(Violation {
                    kind: "invalid_resource_demand".to_string(),
                    activity_id: Some(act.id.clone()),
                    predecessor_id: None,
                    resource_id: Some(req.id.clone()),
                    time: None,
                    message: format!(
                        "Activity '{}' has invalid demand ({}) for resource '{}'.",
                        act.id, req.units, req.id
                    ),
                });
            }
        }
        let Some(item) = sched_map.get(act.id.as_str()) else {
            violations.push(Violation {
                kind: "missing_activity".to_string(),
                activity_id: Some(act.id.clone()),
                predecessor_id: None,
                resource_id: None,
                time: None,
                message: format!("Activity '{}' is missing from schedule.", act.id),
            });
            continue;
        };
        if !item.start.is_finite() || !item.finish.is_finite() {
            violations.push(Violation {
                kind: "invalid_time".to_string(),
                activity_id: Some(act.id.clone()),
                predecessor_id: None,
                resource_id: None,
                time: None,
                message: format!("Activity '{}' has non-finite start/finish.", act.id),
            });
            continue;
        }
        if item.start < -EPS {
            violations.push(Violation {
                kind: "negative_start".to_string(),
                activity_id: Some(act.id.clone()),
                predecessor_id: None,
                resource_id: None,
                time: Some(item.start),
                message: format!("Activity '{}' starts before 0 ({}).", act.id, item.start),
            });
        }
        if item.finish + EPS < item.start {
            violations.push(Violation {
                kind: "finish_before_start".to_string(),
                activity_id: Some(act.id.clone()),
                predecessor_id: None,
                resource_id: None,
                time: Some(item.finish),
                message: format!(
                    "Activity '{}' finishes ({}) before start ({}).",
                    act.id, item.finish, item.start
                ),
            });
        }
        let actual_dur = item.finish - item.start;
        if (actual_dur - act.duration).abs() > EPS {
            violations.push(Violation {
                kind: "duration_mismatch".to_string(),
                activity_id: Some(act.id.clone()),
                predecessor_id: None,
                resource_id: None,
                time: Some(actual_dur),
                message: format!(
                    "Activity '{}' duration mismatch: expected {}, got {}.",
                    act.id, act.duration, actual_dur
                ),
            });
        }
    }

    // Precedence feasibility
    for act in &project.activities {
        let Some(succ) = sched_map.get(act.id.as_str()) else {
            continue;
        };
        for pred in &act.predecessors {
            let Some(p) = sched_map.get(pred.id.as_str()) else {
                continue;
            };
            let rel = pred.rel_type.to_ascii_uppercase();
            let (ok, required, actual) = match rel.as_str() {
                "SS" => (
                    succ.start + EPS >= p.start + pred.lag,
                    p.start + pred.lag,
                    succ.start,
                ),
                "FF" => (
                    succ.finish + EPS >= p.finish + pred.lag,
                    p.finish + pred.lag,
                    succ.finish,
                ),
                "SF" => (
                    succ.finish + EPS >= p.start + pred.lag,
                    p.start + pred.lag,
                    succ.finish,
                ),
                _ => (
                    succ.start + EPS >= p.finish + pred.lag,
                    p.finish + pred.lag,
                    succ.start,
                ),
            };
            if !ok {
                violations.push(Violation {
                    kind: "precedence_violation".to_string(),
                    activity_id: Some(act.id.clone()),
                    predecessor_id: Some(pred.id.clone()),
                    resource_id: None,
                    time: Some(actual),
                    message: format!(
                        "{} link {} -> {} (lag {}) violated: required >= {:.3}, got {:.3}.",
                        rel, pred.id, act.id, pred.lag, required, actual
                    ),
                });
            }
        }
    }

    // Resource capacity check via exact event-point sweep per resource
    let mut intervals_by_res: HashMap<&str, Vec<(f64, f64, f64)>> = HashMap::new();
    for res in &project.resources {
        if !res.capacity.is_finite() || res.capacity < -EPS {
            violations.push(Violation {
                kind: "invalid_resource_capacity".to_string(),
                activity_id: None,
                predecessor_id: None,
                resource_id: Some(res.id.clone()),
                time: None,
                message: format!(
                    "Resource '{}' has invalid capacity ({}).",
                    res.id, res.capacity
                ),
            });
        }
    }

    for act in &project.activities {
        if !act.duration.is_finite() || act.duration < -EPS {
            violations.push(Violation {
                kind: "invalid_duration".to_string(),
                activity_id: Some(act.id.clone()),
                predecessor_id: None,
                resource_id: None,
                time: None,
                message: format!(
                    "Activity '{}' has invalid duration ({}).",
                    act.id, act.duration
                ),
            });
        }
        for req in &act.resources {
            if !req.units.is_finite() || req.units < -EPS {
                violations.push(Violation {
                    kind: "invalid_resource_demand".to_string(),
                    activity_id: Some(act.id.clone()),
                    predecessor_id: None,
                    resource_id: Some(req.id.clone()),
                    time: None,
                    message: format!(
                        "Activity '{}' has invalid demand ({}) for resource '{}'.",
                        act.id, req.units, req.id
                    ),
                });
            }
        }
        let Some(item) = sched_map.get(act.id.as_str()) else {
            continue;
        };
        if item.finish <= item.start + EPS {
            continue;
        }
        for req in &act.resources {
            if req.units > 0.0 {
                intervals_by_res.entry(req.id.as_str()).or_default().push((
                    item.start,
                    item.finish,
                    req.units,
                ));
            }
        }
    }

    let makespan = schedule
        .iter()
        .filter(|s| s.finish.is_finite())
        .map(|s| s.finish)
        .fold(0.0_f64, f64::max);

    let mut peak_util_pct = 0.0_f64;
    let mut util_sum = 0.0_f64;
    let mut util_count = 0usize;

    for res in &project.resources {
        let cap = *cap_map.get(res.id.as_str()).unwrap_or(&0.0);
        let intervals = intervals_by_res
            .get(res.id.as_str())
            .map(Vec::as_slice)
            .unwrap_or(&[]);
        if intervals.is_empty() {
            continue;
        }
        let mut points: Vec<f64> = intervals.iter().map(|(s, _, _)| *s).collect();
        points.sort_by(|a, b| a.total_cmp(b));
        points.dedup_by(|a, b| (*a - *b).abs() <= EPS);

        let mut res_peak = 0.0_f64;
        let mut work_area = 0.0_f64;
        for &(s, f, u) in intervals {
            work_area += (f - s).max(0.0) * u;
        }

        for &pt in &points {
            let used: f64 = intervals
                .iter()
                .filter(|(s, f, _)| *s <= pt + EPS && *f > pt + EPS)
                .map(|(_, _, u)| *u)
                .sum();
            if used > res_peak {
                res_peak = used;
            }
            if used > cap + EPS {
                violations.push(Violation {
                    kind: "resource_overload".to_string(),
                    activity_id: None,
                    predecessor_id: None,
                    resource_id: Some(res.id.clone()),
                    time: Some(pt),
                    message: format!(
                        "Resource '{}' overloaded at t={:.3}: demand {:.3} > capacity {:.3}.",
                        res.id, pt, used, cap
                    ),
                });
            }
        }
        if cap > EPS {
            let pk = (res_peak / cap) * 100.0;
            if pk > peak_util_pct {
                peak_util_pct = pk;
            }
            if makespan > EPS {
                util_sum += (work_area / (cap * makespan)) * 100.0;
                util_count += 1;
            }
        }
    }

    let critical_count = schedule
        .iter()
        .filter(|s| makespan > 0.0 && (s.finish - makespan).abs() <= EPS)
        .count();

    let avg_util = if util_count > 0 {
        util_sum / (util_count as f64)
    } else {
        0.0
    };

    VerificationReport {
        feasible: violations.is_empty(),
        violations,
        kpis: ScheduleKpis {
            makespan: (makespan * 1000.0).round() / 1000.0,
            activity_count: project.activities.len(),
            critical_count,
            peak_utilization_pct: (peak_util_pct * 10.0).round() / 10.0,
            avg_utilization_pct: (avg_util * 10.0).round() / 10.0,
        },
    }
}

/// Fast, deterministic Rust SSGS baseline solver for head-to-head comparison in F212.
pub fn run_rust_baseline(project: &SolverProject, seed: u64) -> BaselineResult {
    run_rust_baseline_with_rule(project, seed, "LFT")
}

pub fn run_rust_baseline_with_rule(
    project: &SolverProject,
    _seed: u64,
    priority_rule: &str,
) -> BaselineResult {
    let t0 = Instant::now();
    let rule = priority_rule.trim().to_ascii_uppercase();
    let activities = &project.activities;
    let by_id: HashMap<&str, &ActivityDef> =
        activities.iter().map(|a| (a.id.as_str(), a)).collect();
    let caps: HashMap<&str, f64> = project
        .resources
        .iter()
        .map(|r| (r.id.as_str(), r.capacity))
        .collect();

    let mut indeg: HashMap<&str, usize> = activities.iter().map(|a| (a.id.as_str(), 0)).collect();
    let mut succs: HashMap<&str, Vec<&str>> = HashMap::new();
    for act in activities {
        for p in &act.predecessors {
            if by_id.contains_key(p.id.as_str()) {
                succs
                    .entry(p.id.as_str())
                    .or_default()
                    .push(act.id.as_str());
                *indeg.entry(act.id.as_str()).or_insert(0) += 1;
            }
        }
    }

    let mut q: VecDeque<&str> = activities
        .iter()
        .filter(|a| indeg.get(a.id.as_str()).copied().unwrap_or(0) == 0)
        .map(|a| a.id.as_str())
        .collect();
    let mut topo = Vec::with_capacity(activities.len());
    while let Some(u) = q.pop_front() {
        topo.push(u);
        if let Some(vs) = succs.get(u) {
            for &v in vs {
                if let Some(d) = indeg.get_mut(v) {
                    *d -= 1;
                    if *d == 0 {
                        q.push_back(v);
                    }
                }
            }
        }
    }

    let mut es: HashMap<&str, f64> = HashMap::new();
    let mut ef: HashMap<&str, f64> = HashMap::new();
    for &aid in &topo {
        let act = by_id[aid];
        let mut s = 0.0_f64;
        for p in &act.predecessors {
            if let (Some(&ps), Some(&pf)) = (es.get(p.id.as_str()), ef.get(p.id.as_str())) {
                let rel = p.rel_type.to_ascii_uppercase();
                s = match rel.as_str() {
                    "SS" => s.max(ps + p.lag),
                    "FF" => s.max(pf + p.lag - act.duration),
                    "SF" => s.max(ps + p.lag - act.duration),
                    _ => s.max(pf + p.lag),
                };
            }
        }
        let s = s.max(0.0);
        es.insert(aid, s);
        ef.insert(aid, s + act.duration);
    }
    let horizon = ef.values().copied().fold(0.0_f64, f64::max);
    let mut lf: HashMap<&str, f64> = topo.iter().map(|&id| (id, horizon)).collect();
    for &aid in topo.iter().rev() {
        let act = by_id[aid];
        let l_finish = lf[aid];
        let l_start = l_finish - act.duration;
        for p in &act.predecessors {
            if let Some(&p_act) = by_id.get(p.id.as_str()) {
                let rel = p.rel_type.to_ascii_uppercase();
                let cand = match rel.as_str() {
                    "SS" => l_start - p.lag + p_act.duration,
                    "FF" => l_finish - p.lag,
                    "SF" => l_finish - p.lag + p_act.duration,
                    _ => l_start - p.lag,
                };
                if let Some(entry) = lf.get_mut(p.id.as_str()) {
                    *entry = entry.min(cand);
                }
            }
        }
    }

    let score_of = |aid: &str| -> f64 {
        match rule.as_str() {
            "EST" => es.get(aid).copied().unwrap_or(0.0),
            "SPT" => by_id[aid].duration,
            "MTS" => -(succs.get(aid).map(Vec::len).unwrap_or(0) as f64),
            _ => lf.get(aid).copied().unwrap_or(horizon),
        }
    };

    let mut scheduled: HashMap<&str, (f64, f64)> = HashMap::new();
    let mut usage: HashMap<&str, Vec<(f64, f64, f64)>> = HashMap::new();
    let mut remaining: HashSet<&str> = topo.iter().copied().collect();

    while !remaining.is_empty() {
        let mut eligible: Vec<&str> = remaining
            .iter()
            .copied()
            .filter(|&aid| {
                by_id[aid].predecessors.iter().all(|p| {
                    !by_id.contains_key(p.id.as_str()) || scheduled.contains_key(p.id.as_str())
                })
            })
            .collect();
        if eligible.is_empty() {
            break;
        }
        eligible.sort_by(|a, b| score_of(a).total_cmp(&score_of(b)).then_with(|| a.cmp(b)));
        let aid = eligible[0];
        remaining.remove(aid);
        let act = by_id[aid];
        let mut start = 0.0_f64;
        for p in &act.predecessors {
            if let Some(&(ps, pf)) = scheduled.get(p.id.as_str()) {
                let rel = p.rel_type.to_ascii_uppercase();
                start = match rel.as_str() {
                    "SS" => start.max(ps + p.lag),
                    "FF" => start.max(pf + p.lag - act.duration),
                    "SF" => start.max(ps + p.lag - act.duration),
                    _ => start.max(pf + p.lag),
                };
            }
        }
        start = start.max(0.0);
        if act.duration > 0.0 && !act.resources.is_empty() {
            'fit: loop {
                let finish = start + act.duration;
                for req in &act.resources {
                    if req.units <= 0.0 {
                        continue;
                    }
                    let cap = caps.get(req.id.as_str()).copied().unwrap_or(f64::INFINITY);
                    if req.units > cap + EPS {
                        break 'fit;
                    }
                    let Some(intervals) = usage.get(req.id.as_str()) else {
                        continue;
                    };
                    let mut pts = vec![start];
                    for &(s0, f0, _) in intervals {
                        if f0 > start + EPS && s0 < finish - EPS && s0 >= start {
                            pts.push(s0);
                        }
                    }
                    pts.sort_by(|a, b| a.total_cmp(b));
                    for pt in pts {
                        let mut used = 0.0_f64;
                        let mut earliest_rel = finish;
                        for &(s0, f0, u0) in intervals {
                            if s0 <= pt + EPS && f0 > pt + EPS {
                                used += u0;
                                if f0 < earliest_rel {
                                    earliest_rel = f0;
                                }
                            }
                        }
                        if used + req.units > cap + EPS {
                            start = earliest_rel.max(pt + EPS);
                            continue 'fit;
                        }
                    }
                }
                break;
            }
        }
        let finish = start + act.duration;
        scheduled.insert(aid, (start, finish));
        if act.duration > 0.0 {
            for req in &act.resources {
                if req.units > 0.0 {
                    usage
                        .entry(req.id.as_str())
                        .or_default()
                        .push((start, finish, req.units));
                }
            }
        }
    }

    let schedule: Vec<ScheduledActivity> = activities
        .iter()
        .filter_map(|a| {
            scheduled
                .get(a.id.as_str())
                .map(|&(s, f)| ScheduledActivity {
                    id: a.id.clone(),
                    start: s,
                    finish: f,
                })
        })
        .collect();
    let report = verify_schedule(project, &schedule);
    let duration_ms = (t0.elapsed().as_secs_f64() * 1000.0 * 1000.0).round() / 1000.0;
    BaselineResult {
        solver_id: "solvarium-rust-baseline".to_string(),
        feasible: report.feasible,
        makespan: report.kpis.makespan,
        duration_ms,
        kpis: report.kpis,
        schedule,
    }
}

async fn execute_run_core(body: &Value, env: &Env) -> (u16, Value) {
    if let Some(bad_key) = has_forbidden_override(body) {
        return (
            400,
            json!({
                "error": format!("Execution override field '{bad_key}' is forbidden; only registered manifest pluginId is allowed.")
            }),
        );
    }

    let Some(obj) = body.as_object() else {
        return (
            400,
            json!({ "error": "Request body must be a JSON object." }),
        );
    };

    let req_val = obj.get("request").unwrap_or(body);
    let project_val = req_val.get("project").or_else(|| obj.get("project"));
    let Some(project_val) = project_val else {
        return (
            400,
            json!({ "error": "Missing 'project' in solver request." }),
        );
    };
    let project: SolverProject = match serde_json::from_value(project_val.clone()) {
        Ok(p) => p,
        Err(e) => {
            return (
                400,
                json!({ "error": format!("Invalid project payload: {e}") }),
            );
        }
    };

    let seed = req_val
        .get("seed")
        .or_else(|| obj.get("seed"))
        .and_then(Value::as_u64)
        .unwrap_or(42);
    let compare_baseline = obj
        .get("compareBaseline")
        .and_then(Value::as_bool)
        .unwrap_or(true);
    let request_id = req_val
        .get("requestId")
        .and_then(Value::as_str)
        .unwrap_or("req-1")
        .to_string();

    let priority_rule = req_val
        .get("options")
        .or_else(|| obj.get("options"))
        .and_then(|o| o.get("priorityRule"))
        .and_then(Value::as_str)
        .unwrap_or("LFT");

    if let Some(verify_sched_val) = obj.get("verifyOnlySchedule") {
        let t0 = Instant::now();
        let schedule: Vec<ScheduledActivity> =
            match serde_json::from_value(verify_sched_val.clone()) {
                Ok(s) => s,
                Err(e) => {
                    return (
                        400,
                        json!({ "error": format!("Invalid verifyOnlySchedule: {e}") }),
                    );
                }
            };
        let verification = verify_schedule(&project, &schedule);
        let baseline = if compare_baseline {
            Some(run_rust_baseline_with_rule(&project, seed, priority_rule))
        } else {
            None
        };
        let total_ms = (t0.elapsed().as_secs_f64() * 1000.0 * 1000.0).round() / 1000.0;
        return (
            200,
            json!({
                "protocol": PROTOCOL_VERSION,
                "requestId": request_id,
                "status": if verification.feasible { "ok" } else { "infeasible" },
                "feasible": verification.feasible,
                "violations": verification.violations,
                "kpis": verification.kpis,
                "schedule": schedule,
                "solverDurationMs": 0.0,
                "totalRoundTripMs": total_ms,
                "baseline": baseline,
            }),
        );
    }

    let plugin_id = obj
        .get("pluginId")
        .and_then(Value::as_str)
        .map(str::trim)
        .unwrap_or("");
    if plugin_id.is_empty() || !valid_plugin_id(plugin_id) {
        return (400, json!({ "error": "Missing or invalid 'pluginId'." }));
    }

    let manifests = discover_manifests(env);
    let Some(manifest) = manifests.into_iter().find(|m| m.id == plugin_id) else {
        return (
            404,
            json!({ "error": format!("Solver plugin '{plugin_id}' is not registered in trusted manifest directories.") }),
        );
    };

    if manifest.transport == "browser" || manifest.transport == "wasm" {
        return (
            400,
            json!({ "error": "Browser and WASM transport plugins execute client-side; pass verifyOnlySchedule to verify via Rust." }),
        );
    }

    if !server_plugins_enabled(env) {
        return (
            403,
            json!({ "error": "External solver plugins are disabled on this server (set SOLVARIUM_ALLOW_SOLVER_PLUGINS=1 to enable)." }),
        );
    }

    let time_limit_req = req_val
        .get("timeLimitMs")
        .or_else(|| obj.get("timeLimitMs"))
        .and_then(Value::as_u64);
    let timeout_ms = configured_timeout_ms(&manifest, time_limit_req, env);
    let max_bytes = configured_max_bytes(&manifest, env);

    let mut wire_req = Map::new();
    wire_req.insert("protocol".to_string(), json!(PROTOCOL_VERSION));
    wire_req.insert("requestId".to_string(), json!(request_id));
    wire_req.insert("seed".to_string(), json!(seed));
    wire_req.insert("timeLimitMs".to_string(), json!(timeout_ms));
    wire_req.insert(
        "objective".to_string(),
        req_val
            .get("objective")
            .or_else(|| obj.get("objective"))
            .cloned()
            .unwrap_or_else(|| json!("makespan")),
    );
    if let Some(opts) = req_val.get("options").or_else(|| obj.get("options")) {
        wire_req.insert("options".to_string(), opts.clone());
    }
    wire_req.insert("project".to_string(), project_val.clone());
    let req_bytes = match serde_json::to_vec(&Value::Object(wire_req)) {
        Ok(b) => b,
        Err(e) => {
            return (
                500,
                json!({ "error": format!("Serialization failed: {e}") }),
            );
        }
    };

    let t0 = Instant::now();
    let plugin_resp = match manifest.transport.as_str() {
        "stdio" => run_stdio_plugin(&manifest, &req_bytes, timeout_ms, max_bytes).await,
        "http" => run_http_plugin(&manifest, &req_bytes, timeout_ms, max_bytes, env).await,
        other => Err((400, format!("Unsupported transport '{other}'."))),
    };
    let total_round_trip_ms = (t0.elapsed().as_secs_f64() * 1000.0 * 1000.0).round() / 1000.0;

    let resp_val = match plugin_resp {
        Ok(v) => v,
        Err((code, msg)) => return (code, json!({ "error": msg })),
    };

    let status_str = resp_val
        .get("status")
        .and_then(Value::as_str)
        .unwrap_or("error");
    let solver_duration_ms = resp_val
        .get("solverDurationMs")
        .and_then(Value::as_f64)
        .unwrap_or(total_round_trip_ms);
    let mut schedule_malformed = false;
    let schedule: Vec<ScheduledActivity> = match resp_val.get("schedule") {
        Some(v) => match serde_json::from_value(v.clone()) {
            Ok(s) => s,
            Err(_) => {
                schedule_malformed = true;
                Vec::new()
            }
        },
        None => {
            if status_str == "ok" {
                schedule_malformed = true;
            }
            Vec::new()
        }
    };

    let mut verification = verify_schedule(&project, &schedule);
    if schedule_malformed {
        verification.feasible = false;
        verification.violations.insert(
            0,
            Violation {
                kind: "malformed_schedule".to_string(),
                activity_id: None,
                predecessor_id: None,
                resource_id: None,
                time: None,
                message: "Solver response is missing a valid 'schedule' array.".to_string(),
            },
        );
    }
    let baseline = if compare_baseline {
        Some(run_rust_baseline_with_rule(&project, seed, priority_rule))
    } else {
        None
    };

    (
        200,
        json!({
            "protocol": PROTOCOL_VERSION,
            "requestId": request_id,
            "plugin": public_manifest_json(&manifest, true),
            "status": status_str,
            "feasible": verification.feasible && status_str == "ok",
            "violations": verification.violations,
            "kpis": verification.kpis,
            "solverDurationMs": solver_duration_ms,
            "totalRoundTripMs": total_round_trip_ms,
            "schedule": schedule,
            "metrics": resp_val.get("metrics").cloned().unwrap_or_else(|| json!({})),
            "warnings": resp_val.get("warnings").cloned().unwrap_or_else(|| json!([])),
            "error": resp_val.get("error").cloned().unwrap_or(Value::Null),
            "baseline": baseline,
        }),
    )
}

/// Static / local planner mode handler (`main.rs` `--dist`).
pub async fn handle_static(
    method: &Method,
    pathname: &str,
    headers: &HeaderMap,
    body: &Value,
    _peer: Option<SocketAddr>,
    env: &Env,
) -> Response<Body> {
    if !is_same_origin(headers) {
        return json_response(StatusCode::FORBIDDEN, &json!({ "error": "cross-site" }));
    }
    if !static_auth_ok(headers, env) {
        return json_response(
            StatusCode::UNAUTHORIZED,
            &json!({ "error": "Sign in first." }),
        );
    }
    if pathname == "/api/plugins/solver/list" && method == Method::GET {
        let enabled = server_plugins_enabled(env);
        let plugins: Vec<Value> = discover_manifests(env)
            .iter()
            .map(|m| public_manifest_json(m, enabled))
            .collect();
        return json_response(
            StatusCode::OK,
            &json!({
                "protocol": PROTOCOL_VERSION,
                "serverPluginsEnabled": enabled,
                "plugins": plugins,
            }),
        );
    }
    if pathname == "/api/plugins/solver/run" && method == Method::POST {
        let (code, payload) = execute_run_core(body, env).await;
        let status = StatusCode::from_u16(code).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
        return json_response(status, &payload);
    }
    json_response(
        StatusCode::METHOD_NOT_ALLOWED,
        &json!({ "error": "Method not allowed." }),
    )
}

/// Hosted API mode handler (`pipeline.rs`, caller already verified signed-in session).
pub(crate) async fn handle_api(method: &str, path: &str, body: &Value) -> Reply {
    let env = config::env_now();
    if path == "/api/plugins/solver/list" && method == "GET" {
        let enabled = server_plugins_enabled(&env);
        let plugins: Vec<Value> = discover_manifests(&env)
            .iter()
            .map(|m| public_manifest_json(m, enabled))
            .collect();
        return Reply {
            status: 200,
            body: Some(
                json!({
                    "protocol": PROTOCOL_VERSION,
                    "serverPluginsEnabled": enabled,
                    "plugins": plugins,
                })
                .to_string(),
            ),
            headers: vec![],
        };
    }
    if path == "/api/plugins/solver/run" && method == "POST" {
        let (status, payload) = execute_run_core(body, &env).await;
        return Reply {
            status,
            body: Some(payload.to_string()),
            headers: vec![],
        };
    }
    Reply {
        status: 405,
        body: Some(json!({ "error": "Method not allowed." }).to_string()),
        headers: vec![],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_project() -> SolverProject {
        SolverProject {
            id: "test-rcpsp".to_string(),
            name: "Test Clean-Room RCPSP".to_string(),
            unit: "days".to_string(),
            resources: vec![ResourceDef {
                id: "R1".to_string(),
                name: "Crew".to_string(),
                capacity: 4.0,
            }],
            activities: vec![
                ActivityDef {
                    id: "A1".to_string(),
                    name: "Foundation".to_string(),
                    duration: 3.0,
                    predecessors: vec![],
                    resources: vec![ResourceReq {
                        id: "R1".to_string(),
                        units: 2.0,
                    }],
                },
                ActivityDef {
                    id: "A2".to_string(),
                    name: "Framing".to_string(),
                    duration: 4.0,
                    predecessors: vec![Predecessor {
                        id: "A1".to_string(),
                        rel_type: "FS".to_string(),
                        lag: 0.0,
                    }],
                    resources: vec![ResourceReq {
                        id: "R1".to_string(),
                        units: 3.0,
                    }],
                },
                ActivityDef {
                    id: "A3".to_string(),
                    name: "Utilities".to_string(),
                    duration: 2.0,
                    predecessors: vec![],
                    resources: vec![ResourceReq {
                        id: "R1".to_string(),
                        units: 3.0,
                    }],
                },
            ],
        }
    }

    #[test]
    fn rust_baseline_produces_feasible_schedule() {
        let proj = sample_project();
        for rule in ["LFT", "EST", "SPT", "MTS"] {
            let base = run_rust_baseline_with_rule(&proj, 42, rule);
            assert!(base.feasible, "rule {rule} must be feasible");
            assert!(base.makespan >= 7.0);
            assert_eq!(base.schedule.len(), proj.activities.len());
        }
    }

    #[test]
    fn wasm_transport_manifest_is_enabled_client_side() {
        let m = PluginManifest {
            protocol: PROTOCOL_VERSION.to_string(),
            id: "wasm-rust-ssgs".to_string(),
            name: "WASM Rust SSGS".to_string(),
            version: "1.0.0".to_string(),
            description: String::new(),
            author: String::new(),
            license: String::new(),
            language: "rust".to_string(),
            industries: vec![],
            transport: "wasm".to_string(),
            entrypoint: PluginEntrypoint {
                command: None,
                args: None,
                cwd: None,
                url: None,
                health_url: None,
                headers: None,
                module: Some("solvarium_wasm".to_string()),
                export_name: Some("solve_plugin_ssgs".to_string()),
            },
            capabilities: Value::Null,
            limits: PluginLimits::default(),
            manifest_dir: PathBuf::new(),
        };
        let pub_json = public_manifest_json(&m, false);
        assert_eq!(pub_json["transport"], "wasm");
        assert_eq!(pub_json["enabled"], true);
    }

    #[test]
    fn verifier_catches_precedence_and_resource_violations() {
        let proj = sample_project();
        // A2 starts at 1 (violates FS from A1 ending at 3); A1+A3 overlap at t=0 with 2+3=5 > cap 4
        let bad = vec![
            ScheduledActivity {
                id: "A1".into(),
                start: 0.0,
                finish: 3.0,
            },
            ScheduledActivity {
                id: "A2".into(),
                start: 1.0,
                finish: 5.0,
            },
            ScheduledActivity {
                id: "A3".into(),
                start: 0.0,
                finish: 2.0,
            },
        ];
        let report = verify_schedule(&proj, &bad);
        assert!(!report.feasible);
        assert!(
            report
                .violations
                .iter()
                .any(|v| v.kind == "precedence_violation")
        );
        assert!(
            report
                .violations
                .iter()
                .any(|v| v.kind == "resource_overload")
        );
    }

    #[test]
    fn security_rejects_inline_command_injection() {
        let body = json!({
            "pluginId": "python-ssgs",
            "command": "/bin/sh",
            "args": ["-c", "id"]
        });
        assert_eq!(has_forbidden_override(&body), Some("command"));
    }

    #[tokio::test]
    async fn security_ssrf_blocks_non_loopback_hosts() {
        let env = Env::new();
        assert!(
            validate_http_url("http://169.254.169.254/latest/meta-data", &env)
                .await
                .is_err()
        );
        assert!(
            validate_http_url("http://10.0.0.1:8080/solve", &env)
                .await
                .is_err()
        );
        assert!(
            validate_http_url("http://example.com/solve", &env)
                .await
                .is_err()
        );
        assert!(
            validate_http_url("http://127.0.0.1:8765/solve", &env)
                .await
                .is_ok()
        );
    }

    #[tokio::test]
    async fn security_auth_gate_returns_401_under_accounts_mode() {
        let mut env = Env::new();
        env.insert("AUTH_MODE".to_string(), "accounts".to_string());
        let headers = HeaderMap::new();
        let resp = handle_static(
            &Method::GET,
            "/api/plugins/solver/list",
            &headers,
            &json!({}),
            None,
            &env,
        )
        .await;
        assert_eq!(resp.status(), StatusCode::UNAUTHORIZED);
    }

    #[test]
    fn security_opt_in_disabled_by_default_in_accounts_mode() {
        let mut env = Env::new();
        env.insert("AUTH_MODE".to_string(), "accounts".to_string());
        assert!(!server_plugins_enabled(&env));
        env.insert(
            "SOLVARIUM_ALLOW_SOLVER_PLUGINS".to_string(),
            "1".to_string(),
        );
        assert!(server_plugins_enabled(&env));
    }
}
