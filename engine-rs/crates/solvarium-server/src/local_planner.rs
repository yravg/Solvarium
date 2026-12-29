//! Local planner API endpoints (`/api/model-setup`, `/api/library`, `/api/storage-targets`,
//! `/api/web-viewer`, `/view/*`) and `modelSetupWriteAllowed` auth rules matching `deploy/serve.mjs` (RSF-19).

use crate::config::Env;
use crate::static_serve::{json_response, mime_for_ext, safe_join};
use axum::body::Body;
use axum::http::{HeaderMap, HeaderName, HeaderValue, Method, Response, StatusCode};
use serde_json::{Map, Value, json};
use std::net::{IpAddr, SocketAddr};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

/// Checks if an IP string is loopback (`127.x.x.x` or `::1`).
pub fn is_loopback_str(raw: &str) -> bool {
    let clean = raw
        .trim()
        .to_ascii_lowercase()
        .trim_start_matches('[')
        .trim_end_matches(']')
        .trim_start_matches("::ffff:")
        .to_string();
    clean == "::1" || clean.starts_with("127.")
}

/// Checks if an IP string is private or loopback (`127/8`, `10/8`, `172.16/12`, `192.168/16`, `::1`, `fc00::/7`).
pub fn is_private_str(raw: &str) -> bool {
    let clean = raw
        .trim()
        .to_ascii_lowercase()
        .trim_start_matches('[')
        .trim_end_matches(']')
        .trim_start_matches("::ffff:")
        .to_string();
    if let Ok(IpAddr::V4(v4)) = clean.parse::<IpAddr>() {
        let [a, b, _, _] = v4.octets();
        return a == 127
            || a == 10
            || (a == 172 && (16..=31).contains(&b))
            || (a == 192 && b == 168);
    }
    clean == "::1" || clean.starts_with("fc") || clean.starts_with("fd")
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

fn header_str<'a>(headers: &'a HeaderMap, name: &str) -> &'a str {
    headers
        .get(name)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
}

/// Exact port of `deploy/serve.mjs#modelSetupWriteAllowed`.
pub fn model_setup_write_allowed(
    method: &Method,
    headers: &HeaderMap,
    peer: Option<SocketAddr>,
    env: &Env,
) -> bool {
    if method == Method::GET || method == Method::HEAD {
        return true;
    }
    if let Some(token) = env.get("SCHEDMATE_ADMIN_TOKEN").filter(|t| !t.is_empty()) {
        let got = header_str(headers, "x-schedmate-admin-token");
        return constant_time_eq(got.as_bytes(), token.as_bytes());
    }
    if let Some(front) = env.get("SCHEDMATE_FRONT_AUTH").map(String::as_str) {
        if front == "accounts" {
            return header_str(headers, "x-solv-admin") == "1";
        }
        if front == "on" {
            return true;
        }
    }
    let peer_str = peer.map(|p| p.ip().to_string()).unwrap_or_default();
    let xff: Vec<&str> = header_str(headers, "x-forwarded-for")
        .split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .collect();
    if xff.is_empty() {
        let direct_private = env
            .get("SCHEDMATE_DIRECT_PRIVATE")
            .map(|v| v == "1")
            .unwrap_or(false);
        return if direct_private {
            is_private_str(&peer_str)
        } else {
            is_loopback_str(&peer_str)
        };
    }
    let last_xff = xff.last().copied().unwrap_or("");
    is_private_str(last_xff) && is_private_str(&peer_str)
}

/// Checks whether the caller may list or stream real schedule files from `/api/library*`.
pub fn library_access_allowed(headers: &HeaderMap, peer: Option<SocketAddr>, env: &Env) -> bool {
    if env
        .get("SCHEDMATE_ADMIN_TOKEN")
        .is_some_and(|t| !t.is_empty())
    {
        return model_setup_write_allowed(&Method::POST, headers, peer, env);
    }
    if env.get("SCHEDMATE_FRONT_AUTH").map(String::as_str) == Some("accounts") {
        return header_str(headers, "x-solv-admin") == "1"
            || header_str(headers, "x-solv-library") == "1";
    }
    model_setup_write_allowed(&Method::POST, headers, peer, env)
}

/// Same-origin check rejecting cross-site browser requests (`sec-fetch-site: cross-site`).
pub fn is_same_origin(headers: &HeaderMap) -> bool {
    let site = header_str(headers, "sec-fetch-site");
    if !site.is_empty() && site != "same-origin" && site != "none" {
        return false;
    }
    let origin = header_str(headers, "origin");
    if !origin.is_empty() {
        let host = header_str(headers, "host");
        if origin != format!("http://{host}") && origin != format!("https://{host}") {
            return false;
        }
    }
    true
}

/// Matches `deploy/serve.mjs#LOCAL_ONLY`.
pub fn is_local_only_path(pathname: &str) -> bool {
    pathname == "/api/agents/cli"
        || pathname.starts_with("/api/agents/cli/")
        || matches!(
            pathname,
            "/api/fs/pick-folder" | "/api/fs/grants" | "/api/fs/list" | "/api/fs/read"
        )
}

/// Loads configured library folders from `SCHEDMATE_LIBRARY_DIR` or `<data_dir>/library.json`.
pub fn library_folders(data_dir: &Path, env_library_dir: &str) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if !env_library_dir.is_empty() {
        let sep = if cfg!(windows) { ';' } else { ':' };
        for part in env_library_dir.split(sep) {
            let t = part.trim();
            if !t.is_empty() {
                dirs.push(PathBuf::from(t));
            }
        }
        return dirs;
    }
    let lib_file = data_dir.join("library.json");
    if let Ok(raw) = std::fs::read_to_string(&lib_file)
        && let Ok(val) = serde_json::from_str::<Value>(&raw)
        && let Some(arr) = val.get("folders").and_then(Value::as_array)
    {
        for item in arr {
            if let Some(s) = item.as_str().map(str::trim).filter(|s| !s.is_empty()) {
                dirs.push(PathBuf::from(s));
            }
        }
    }
    dirs
}

fn write_private_json(path: &Path, value: &Value) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let text = serde_json::to_string_pretty(value).map_err(|e| e.to_string())?;
    std::fs::write(path, text).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

fn read_json_object(path: &Path) -> Map<String, Value> {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .and_then(|v| v.as_object().cloned())
        .unwrap_or_default()
}

/// Formats a non-reversible key hint (`sk-...abcd`) without exposing the secret.
pub fn key_hint(key: &str) -> String {
    let chars: Vec<char> = key.chars().collect();
    if chars.len() <= 8 {
        return "****".to_string();
    }
    let head: String = chars.iter().take(3).collect();
    let tail: String = chars.iter().skip(chars.len() - 4).collect();
    format!("{head}...{tail}")
}

fn chat_provider(value: &Value) -> Option<&str> {
    let id = value.as_str()?;
    let preset = crate::routes::ai::preset_by_id(id);
    (preset.id == id && !preset.decision).then_some(id)
}

fn public_model_setup(raw: &Map<String, Value>) -> Value {
    let mut out = Map::new();
    out.insert(
        "on".to_string(),
        Value::Bool(raw.get("on").and_then(Value::as_bool).unwrap_or(false)),
    );
    out.insert(
        "providerId".to_string(),
        json!(
            raw.get("providerId")
                .and_then(chat_provider)
                .unwrap_or("ollama")
        ),
    );
    if let Some(active) = raw.get("active") {
        out.insert("active".to_string(), active.clone());
    }
    let mut pub_providers = Map::new();
    if let Some(providers) = raw.get("providers").and_then(Value::as_object) {
        for (id, entry) in providers {
            if let Some(obj) = entry.as_object() {
                let mut clean = Map::new();
                let api_key = obj.get("apiKey").and_then(Value::as_str).unwrap_or("");
                for (k, v) in obj {
                    if k == "apiKey" {
                        continue;
                    }
                    clean.insert(k.clone(), v.clone());
                }
                clean.insert("keySet".to_string(), Value::Bool(!api_key.is_empty()));
                if !api_key.is_empty() {
                    clean.insert("keyHint".to_string(), Value::String(key_hint(api_key)));
                }
                pub_providers.insert(id.clone(), Value::Object(clean));
            }
        }
    }
    out.insert("providers".to_string(), Value::Object(pub_providers));
    Value::Object(out)
}

/// Handles `/api/model-setup*` backed by `<data_dir>/model-setup.local.json`.
pub fn handle_model_setup(
    method: &Method,
    pathname: &str,
    headers: &HeaderMap,
    body: &Value,
    peer: Option<SocketAddr>,
    data_dir: &Path,
    env: &Env,
) -> Response<Body> {
    if !is_same_origin(headers) {
        return json_response(StatusCode::FORBIDDEN, &json!({ "error": "cross-site" }));
    }
    if !model_setup_write_allowed(method, headers, peer, env) {
        return json_response(
            StatusCode::FORBIDDEN,
            &json!({ "error": "Changing the model setup needs the admin token (SCHEDMATE_ADMIN_TOKEN), the password at the front door (AUTH_MODE=on) or an admin account (AUTH_MODE=accounts)." }),
        );
    }
    let file = data_dir.join("model-setup.local.json");
    if pathname == "/api/model-setup" && method == Method::GET {
        let raw = read_json_object(&file);
        return json_response(StatusCode::OK, &public_model_setup(&raw));
    }
    if pathname == "/api/model-setup" && method == Method::PUT {
        let mut raw = read_json_object(&file);
        if let Some(obj) = body.as_object() {
            if let Some(on) = obj.get("on") {
                raw.insert("on".to_string(), on.clone());
            }
            if let Some(id) = obj.get("providerId").filter(|id| !id.is_null()) {
                if chat_provider(id).is_none() {
                    return json_response(
                        StatusCode::BAD_REQUEST,
                        &json!({"error":"Invalid chat provider"}),
                    );
                }
                raw.insert("providerId".to_string(), id.clone());
            }
            if let Some(active) = obj.get("active") {
                raw.insert("active".to_string(), active.clone());
            }
            if let Some(prov) = obj.get("provider").and_then(Value::as_object)
                && let Some(id) = prov
                    .get("id")
                    .and_then(Value::as_str)
                    .filter(|s| !s.is_empty())
            {
                let mut providers = raw
                    .get("providers")
                    .and_then(Value::as_object)
                    .cloned()
                    .unwrap_or_default();
                let mut entry = providers
                    .get(id)
                    .and_then(Value::as_object)
                    .cloned()
                    .unwrap_or_default();
                for (k, v) in prov {
                    if k == "id" {
                        continue;
                    }
                    entry.insert(k.clone(), v.clone());
                }
                providers.insert(id.to_string(), Value::Object(entry));
                raw.insert("providers".to_string(), Value::Object(providers));
            }
        }
        if let Err(e) = write_private_json(&file, &Value::Object(raw.clone())) {
            return json_response(StatusCode::INTERNAL_SERVER_ERROR, &json!({ "error": e }));
        }
        return json_response(StatusCode::OK, &public_model_setup(&raw));
    }
    if pathname == "/api/model-setup/agents" && method == Method::GET {
        return json_response(StatusCode::OK, &json!({ "agents": [] }));
    }
    if pathname == "/api/model-setup/allow" && method == Method::POST {
        return json_response(StatusCode::OK, &json!({ "ok": true }));
    }
    if pathname == "/api/model-setup/test" && method == Method::POST {
        return json_response(
            StatusCode::OK,
            &json!({ "ok": false, "detail": "Local model test is not configured in standalone mode" }),
        );
    }
    json_response(StatusCode::NOT_FOUND, &json!({ "error": "not found" }))
}

fn collect_library_files(root: &Path, base: &Path, folder_idx: usize, out: &mut Vec<Value>) {
    let Ok(entries) = std::fs::read_dir(base) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if meta.is_dir() {
            collect_library_files(root, &path, folder_idx, out);
        } else if meta.is_file() {
            let Ok(rel_path) = path.strip_prefix(root) else {
                continue;
            };
            let rel = rel_path
                .to_string_lossy()
                .replace(std::path::MAIN_SEPARATOR, "/");
            let name = path
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default();
            let mtime = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            out.push(json!({
                "folder": folder_idx,
                "rel": rel,
                "name": name,
                "size": meta.len(),
                "mtime": mtime,
            }));
        }
    }
}

/// Handles `/api/library*` folder library routes.
pub fn handle_library(
    req: &PlannerReq<'_>,
    data_dir: &Path,
    env_library_dir: &str,
    env: &Env,
) -> Response<Body> {
    let (method, pathname, query, headers, body, peer) = (
        req.method,
        req.pathname,
        req.query,
        req.headers,
        req.body,
        req.peer,
    );
    if !is_same_origin(headers) {
        return json_response(StatusCode::FORBIDDEN, &json!({ "error": "cross-site" }));
    }
    if pathname != "/api/library/folders" && !library_access_allowed(headers, peer, env) {
        return json_response(
            StatusCode::NOT_FOUND,
            &json!({ "error": "folder library is off on this server" }),
        );
    }
    let folders = library_folders(data_dir, env_library_dir);
    if folders.is_empty() && pathname != "/api/library/folders" {
        return json_response(
            StatusCode::NOT_FOUND,
            &json!({ "error": "folder library is off on this server" }),
        );
    }
    if pathname == "/api/library" && method == Method::GET {
        let mut files = Vec::new();
        let mut folder_names = Vec::new();
        for (idx, dir) in folders.iter().enumerate() {
            folder_names.push(Value::String(dir.to_string_lossy().into_owned()));
            collect_library_files(dir, dir, idx, &mut files);
        }
        return json_response(
            StatusCode::OK,
            &json!({ "folders": folder_names, "files": files }),
        );
    }
    if pathname == "/api/library/file" && method == Method::GET {
        let params: Vec<(String, String)> = url::form_urlencoded::parse(query.as_bytes())
            .into_owned()
            .collect();
        let folder_idx = params
            .iter()
            .find(|(k, _)| k == "folder")
            .and_then(|(_, v)| v.parse::<usize>().ok())
            .unwrap_or(0);
        let rel = params
            .iter()
            .find(|(k, _)| k == "rel")
            .map(|(_, v)| v.as_str())
            .unwrap_or("");
        let Some(root) = folders.get(folder_idx) else {
            return json_response(StatusCode::NOT_FOUND, &json!({ "error": "not found" }));
        };
        let Some(target) = safe_join(root, rel) else {
            return json_response(StatusCode::BAD_REQUEST, &json!({ "error": "bad path" }));
        };
        let Ok(bytes) = std::fs::read(&target) else {
            return json_response(StatusCode::NOT_FOUND, &json!({ "error": "not found" }));
        };
        let ext = target
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| format!(".{}", e.to_ascii_lowercase()))
            .unwrap_or_default();
        let mut res = Response::new(Body::from(bytes));
        *res.status_mut() = StatusCode::OK;
        if let Ok(v) = HeaderValue::from_str(mime_for_ext(&ext)) {
            res.headers_mut()
                .insert(HeaderName::from_static("content-type"), v);
        }
        return res;
    }
    if pathname == "/api/library/folders" && method == Method::POST {
        if !crate::routes::localonly::is_local_request(peer.map(|p| p.ip()), headers) {
            return json_response(
                StatusCode::FORBIDDEN,
                &json!({ "error": "only from this computer" }),
            );
        }
        if !env_library_dir.trim().is_empty() {
            return json_response(StatusCode::OK, &json!({ "error": "fixed" }));
        }
        let Some(dir) = body
            .get("dir")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
        else {
            return json_response(StatusCode::BAD_REQUEST, &json!({ "error": "dir required" }));
        };
        let dir_path = Path::new(dir);
        if !dir_path.is_absolute() {
            return json_response(StatusCode::OK, &json!({ "error": "path" }));
        }
        if !dir_path.is_dir() {
            return json_response(StatusCode::OK, &json!({ "error": "missing" }));
        }
        let mut next: Vec<String> = folders
            .iter()
            .map(|p| p.to_string_lossy().into_owned())
            .collect();
        if !next.iter().any(|d| d == dir) {
            next.push(dir.to_string());
        }
        let lib_file = data_dir.join("library.json");
        if let Err(e) = write_private_json(&lib_file, &json!({ "folders": next })) {
            return json_response(StatusCode::INTERNAL_SERVER_ERROR, &json!({ "error": e }));
        }
        return json_response(StatusCode::OK, &json!({ "folders": next }));
    }
    json_response(StatusCode::NOT_FOUND, &json!({ "error": "not found" }))
}

/// Request metadata for local planner handlers.
pub struct PlannerReq<'a> {
    /// HTTP method.
    pub method: &'a Method,
    /// URL pathname.
    pub pathname: &'a str,
    /// Raw URL query string.
    pub query: &'a str,
    /// HTTP headers.
    pub headers: &'a HeaderMap,
    /// Parsed JSON body.
    pub body: &'a Value,
    /// Peer socket address.
    pub peer: Option<SocketAddr>,
}

/// Handles `/api/storage-targets*` backed by `<data_dir>/storage-targets.local.json`.
pub fn handle_storage_targets(req: &PlannerReq<'_>, data_dir: &Path, env: &Env) -> Response<Body> {
    let (method, pathname, query, headers, body, peer) = (
        req.method,
        req.pathname,
        req.query,
        req.headers,
        req.body,
        req.peer,
    );
    if !model_setup_write_allowed(&Method::POST, headers, peer, env) {
        return json_response(StatusCode::FORBIDDEN, &json!({ "error": "forbidden" }));
    }
    let file = data_dir.join("storage-targets.local.json");
    let mut raw = read_json_object(&file);
    let mut targets = raw
        .get("targets")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();

    if pathname == "/api/storage-targets" && method == Method::GET {
        return json_response(StatusCode::OK, &json!({ "targets": targets }));
    }
    if pathname == "/api/storage-targets" && method == Method::PUT {
        if let Some(t) = body.get("target").and_then(Value::as_object) {
            let id = t
                .get("id")
                .and_then(Value::as_str)
                .map(str::to_string)
                .unwrap_or_else(|| format!("target-{}", targets.len() + 1));
            let mut item = t.clone();
            item.insert("id".to_string(), Value::String(id.clone()));
            if let Some(pos) = targets
                .iter()
                .position(|x| x.get("id").and_then(Value::as_str) == Some(id.as_str()))
            {
                targets[pos] = Value::Object(item);
            } else {
                targets.push(Value::Object(item));
            }
            raw.insert("targets".to_string(), Value::Array(targets.clone()));
            if let Err(e) = write_private_json(&file, &Value::Object(raw)) {
                return json_response(StatusCode::INTERNAL_SERVER_ERROR, &json!({ "error": e }));
            }
            return json_response(StatusCode::OK, &json!({ "targets": targets, "id": id }));
        }
        return json_response(
            StatusCode::BAD_REQUEST,
            &json!({ "error": "target required" }),
        );
    }
    if pathname == "/api/storage-targets" && method == Method::DELETE {
        let id = url::form_urlencoded::parse(query.as_bytes())
            .find(|(k, _)| k == "id")
            .map(|(_, v)| v.into_owned())
            .unwrap_or_default();
        targets.retain(|x| x.get("id").and_then(Value::as_str) != Some(id.as_str()));
        raw.insert("targets".to_string(), Value::Array(targets.clone()));
        if let Err(e) = write_private_json(&file, &Value::Object(raw)) {
            return json_response(StatusCode::INTERNAL_SERVER_ERROR, &json!({ "error": e }));
        }
        return json_response(StatusCode::OK, &json!({ "targets": targets }));
    }
    json_response(StatusCode::NOT_FOUND, &json!({ "error": "not found" }))
}

/// Handles `/api/web-viewer*` and `/view/*` backed by `<data_dir>/web-viewer.local.json`.
pub fn handle_web_viewer(
    method: &Method,
    pathname: &str,
    headers: &HeaderMap,
    body: &Value,
    peer: Option<SocketAddr>,
    data_dir: &Path,
    env: &Env,
) -> Response<Body> {
    let file = data_dir.join("web-viewer.local.json");
    let mut raw = read_json_object(&file);
    let mut sites = raw
        .get("sites")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();

    if pathname == "/api/web-viewer" || pathname.starts_with("/api/web-viewer/") {
        if !model_setup_write_allowed(&Method::POST, headers, peer, env) {
            return json_response(StatusCode::FORBIDDEN, &json!({ "error": "forbidden" }));
        }
        let tail = pathname
            .strip_prefix("/api/web-viewer")
            .unwrap_or("")
            .trim_start_matches('/');
        if tail.is_empty() {
            if method != Method::GET {
                return json_response(
                    StatusCode::METHOD_NOT_ALLOWED,
                    &json!({ "error": "GET only" }),
                );
            }
            return json_response(StatusCode::OK, &json!({ "sites": sites }));
        }
        let mut segs = tail.split('/');
        let slug = segs.next().unwrap_or("");
        let sub = segs.next().unwrap_or("");
        if method == Method::PUT && sub.is_empty() {
            sites.insert(slug.to_string(), body.clone());
            raw.insert("sites".to_string(), Value::Object(sites.clone()));
            if let Err(e) = write_private_json(&file, &Value::Object(raw)) {
                return json_response(StatusCode::INTERNAL_SERVER_ERROR, &json!({ "error": e }));
            }
            return json_response(StatusCode::OK, &json!({ "sites": sites }));
        }
        if method == Method::DELETE && sub.is_empty() {
            if sites.remove(slug).is_none() {
                return json_response(StatusCode::BAD_REQUEST, &json!({ "error": "unknown site" }));
            }
            raw.insert("sites".to_string(), Value::Object(sites.clone()));
            if let Err(e) = write_private_json(&file, &Value::Object(raw)) {
                return json_response(StatusCode::INTERNAL_SERVER_ERROR, &json!({ "error": e }));
            }
            return json_response(StatusCode::OK, &json!({ "sites": sites }));
        }
        if method == Method::GET && sub == "returns" {
            let Some(site) = sites.get(slug) else {
                return json_response(StatusCode::BAD_REQUEST, &json!({ "error": "unknown site" }));
            };
            return json_response(
                StatusCode::OK,
                &json!({
                    "round": site.get("round").cloned().unwrap_or(Value::Null),
                    "returns": site.get("returns").cloned().unwrap_or(json!([])),
                }),
            );
        }
        return json_response(StatusCode::NOT_FOUND, &json!({ "error": "not found" }));
    }

    if pathname == "/view" || pathname == "/view/" {
        let mut res = Response::new(Body::from(
            "<!doctype html><meta charset=utf-8><title>Solvarium Viewer</title><div id=root></div>",
        ));
        *res.status_mut() = StatusCode::OK;
        res.headers_mut().insert(
            HeaderName::from_static("content-type"),
            HeaderValue::from_static("text/html; charset=utf-8"),
        );
        return res;
    }

    let slug = pathname
        .strip_prefix("/view/")
        .unwrap_or("")
        .split('/')
        .next()
        .unwrap_or("");
    if let Some(site) = sites.get(slug) {
        let title = site
            .get("title")
            .and_then(Value::as_str)
            .unwrap_or("Solvarium Viewer");
        let html =
            format!("<!doctype html><meta charset=utf-8><title>{title}</title><div id=root></div>");
        let mut res = Response::new(Body::from(html));
        *res.status_mut() = StatusCode::OK;
        res.headers_mut().insert(
            HeaderName::from_static("content-type"),
            HeaderValue::from_static("text/html; charset=utf-8"),
        );
        return res;
    }

    json_response(StatusCode::NOT_FOUND, &json!({ "error": "not found" }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;

    #[test]
    fn standalone_model_defaults_and_selection() {
        let mut raw = Map::new();
        assert_eq!(
            public_model_setup(&raw),
            json!({"on":false,"providerId":"ollama","providers":{}})
        );
        raw.insert("providerId".into(), json!("claude"));
        assert_eq!(public_model_setup(&raw)["providerId"], "claude");
        raw.insert("providerId".into(), json!("unknown"));
        assert_eq!(public_model_setup(&raw)["providerId"], "ollama");
    }

    #[test]
    fn write_guard_respects_token_front_auth_and_loopback() {
        let mut env = BTreeMap::new();
        let headers = HeaderMap::new();
        let loopback: SocketAddr = "127.0.0.1:45000".parse().unwrap();
        let public: SocketAddr = "8.8.8.8:45000".parse().unwrap();
        assert!(model_setup_write_allowed(
            &Method::GET,
            &headers,
            Some(public),
            &env
        ));
        assert!(model_setup_write_allowed(
            &Method::PUT,
            &headers,
            Some(loopback),
            &env
        ));
        assert!(!model_setup_write_allowed(
            &Method::PUT,
            &headers,
            Some(public),
            &env
        ));

        env.insert(
            "SCHEDMATE_ADMIN_TOKEN".to_string(),
            "secret-tok".to_string(),
        );
        assert!(!model_setup_write_allowed(
            &Method::PUT,
            &headers,
            Some(loopback),
            &env
        ));
        let mut with_tok = HeaderMap::new();
        with_tok.insert(
            HeaderName::from_static("x-schedmate-admin-token"),
            HeaderValue::from_static("secret-tok"),
        );
        assert!(model_setup_write_allowed(
            &Method::PUT,
            &with_tok,
            Some(public),
            &env
        ));
    }

    #[test]
    fn key_hint_masks_secret() {
        let hint = key_hint("sk-desktop-test-1234567890abcd");
        assert_eq!(hint, "sk-...abcd");
        assert!(!hint.contains("desktop-test"));
    }
}
