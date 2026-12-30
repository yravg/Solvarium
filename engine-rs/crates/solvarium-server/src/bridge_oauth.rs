//! Native Rust port of `server/bridge/oauth.mjs` (BRG-15): OAuth 2.1 MCP Authorization Profile.
//! - `GET /.well-known/oauth-protected-resource` and `/.well-known/oauth-protected-resource/mcp` (RFC 9728)
//! - `GET /.well-known/oauth-authorization-server` (RFC 8414)
//! - `POST /register` (RFC 7591 dynamic public client registration)
//! - `GET /authorize` and `POST /authorize` (consent page, CSRF origin check, single-use nonce, PKCE S256)
//! - `POST /token` (`authorization_code` + PKCE S256 verifier; `refresh_token` rotation with reuse family revocation)
//! - `POST /revoke` (RFC 7009)
//!
//! Persists only client records and SHA-256 token hashes in `SOLV_OAUTH_FILE` (`oauth.json`).

use crate::bridge::{KeyInfo, KeyStore};
use crate::{crypto, migrate};
use axum::body::Body;
use axum::http::{HeaderMap, Method, StatusCode, Uri};
use axum::response::Response;
use http_body_util::BodyExt;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, VecDeque};
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use url::Url;

const MAX_OAUTH_BODY: usize = 65_536;
const MAX_PENDING: usize = 1000;
const DEFAULT_ACCESS_TTL: i64 = 3600;
const DEFAULT_REFRESH_TTL: i64 = 30 * 86_400;
const DEFAULT_MAX_CLIENTS: usize = 500;

fn sha256_b64url(s: &str) -> String {
    crypto::base64url(&Sha256::digest(s.as_bytes()))
}

fn rnd(prefix: &str, n: usize) -> Result<String, String> {
    let bytes = crypto::random_bytes(n).map_err(|e| e.to_string())?;
    Ok(format!("{prefix}{}", crypto::base64url(&bytes)))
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

fn esc_html(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(c),
        }
    }
    out
}

/// Validates a dynamic registration `redirect_uri`: <= 2048 chars, no fragment or credentials,
/// `https:` or `http:` on `localhost` / `127.0.0.1` / `[::1]`.
pub fn redirect_ok(u: &str) -> bool {
    if u.len() > 2048 {
        return false;
    }
    let Ok(parsed) = Url::parse(u) else {
        return false;
    };
    if parsed.fragment().is_some() || !parsed.username().is_empty() || parsed.password().is_some() {
        return false;
    }
    match parsed.scheme() {
        "https" => parsed.host_str().is_some(),
        "http" => matches!(parsed.host_str(), Some("localhost" | "127.0.0.1" | "[::1]")),
        _ => false,
    }
}

fn valid_pkce_challenge(s: &str) -> bool {
    s.len() == 43
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn valid_pkce_verifier(s: &str) -> bool {
    (43..=128).contains(&s.len())
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'.' | b'_' | b'~'))
}

fn valid_access_token_syntax(s: &str) -> bool {
    let Some(rest) = s.strip_prefix("solvat_") else {
        return false;
    };
    rest.len() >= 20
        && rest
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

fn notice_html(t: &str) -> String {
    format!(
        "<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><title>Solvarium</title><p>{}</p></html>",
        esc_html(t)
    )
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct ClientRecord {
    id: String,
    name: String,
    redirects: Vec<String>,
    created: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct TokenRecord {
    hash: String,
    kind: String,
    #[serde(rename = "keyId")]
    key_id: String,
    #[serde(rename = "clientId")]
    client_id: String,
    scope: Vec<String>,
    family: String,
    exp: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct UsedRefresh {
    hash: String,
    family: String,
    exp: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct PersistedState {
    #[serde(default)]
    clients: Vec<ClientRecord>,
    #[serde(default)]
    tokens: Vec<TokenRecord>,
    #[serde(default)]
    used: Vec<UsedRefresh>,
}

#[derive(Debug, Clone)]
struct AuthorizeQuery {
    client_id: String,
    redirect_uri: String,
    response_type: String,
    code_challenge: String,
    code_challenge_method: String,
    resource: String,
    scope: String,
    state: Option<String>,
    base: String,
}

#[derive(Debug, Clone)]
struct PendingConsent {
    q: AuthorizeQuery,
    exp: i64,
}

#[derive(Debug, Clone)]
struct AuthCode {
    client_id: String,
    redirect: String,
    challenge: String,
    key_id: String,
    scope: Vec<String>,
    exp: i64,
}

#[derive(Debug, Clone)]
struct RateBucket {
    n: u64,
    exp: i64,
}

/// Per-request context for `OAuthServer::route`.
pub struct OAuthCtx<'a> {
    /// Public origin without trailing slash.
    pub base: &'a str,
    /// Client IP address for rate limiting.
    pub ip: &'a str,
    /// Request identifier echoed in `X-Request-Id`.
    pub rid: &'a str,
}

/// Verified OAuth 2.1 access token grant.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VerifiedGrant {
    /// Backing bridge key id (`k-...`).
    pub key_id: String,
    /// Granted toolset scopes.
    pub scope: Vec<String>,
}

struct OAuthInner {
    state: Option<PersistedState>,
    pending: HashMap<String, PendingConsent>,
    pending_order: VecDeque<String>,
    codes: HashMap<String, AuthCode>,
    fails: HashMap<String, RateBucket>,
    regs: HashMap<String, RateBucket>,
    views: HashMap<String, RateBucket>,
}

/// Native Rust OAuth 2.1 server compatible with `oauthServer()` in `server/bridge/oauth.mjs`.
#[derive(Clone)]
pub struct OAuthServer {
    file: PathBuf,
    keys: KeyStore,
    toolsets: Vec<String>,
    access_ttl: i64,
    refresh_ttl: i64,
    max_clients: usize,
    inner: Arc<Mutex<OAuthInner>>,
}

impl OAuthServer {
    /// Creates an OAuth server backed by `file` (`oauth.json`) and `keys`.
    pub fn new(file: impl Into<PathBuf>, keys: KeyStore, toolsets: Vec<String>) -> Self {
        Self {
            file: file.into(),
            keys,
            toolsets,
            access_ttl: DEFAULT_ACCESS_TTL,
            refresh_ttl: DEFAULT_REFRESH_TTL,
            max_clients: DEFAULT_MAX_CLIENTS,
            inner: Arc::new(Mutex::new(OAuthInner {
                state: None,
                pending: HashMap::new(),
                pending_order: VecDeque::new(),
                codes: HashMap::new(),
                fails: HashMap::new(),
                regs: HashMap::new(),
                views: HashMap::new(),
            })),
        }
    }

    fn load_state<'a>(&self, inner: &'a mut OAuthInner) -> &'a mut PersistedState {
        inner.state.get_or_insert_with(|| {
            fs::read_to_string(&self.file)
                .ok()
                .and_then(|s| serde_json::from_str::<PersistedState>(&s).ok())
                .unwrap_or_default()
        })
    }

    fn save_state(&self, s: &mut PersistedState, now: i64) -> Result<(), String> {
        s.tokens.retain(|t| t.exp > now);
        s.used.retain(|u| u.exp > now);
        if let Some(parent) = self.file.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let tmp = PathBuf::from(format!("{}.tmp", self.file.display()));
        let text = serde_json::to_string(s).map_err(|e| e.to_string())?;
        fs::write(&tmp, text).map_err(|e| e.to_string())?;
        fs::rename(&tmp, &self.file).map_err(|e| e.to_string())?;
        Ok(())
    }

    fn sweep_rates(m: &mut HashMap<String, RateBucket>, now: i64) {
        m.retain(|_, v| v.exp > now);
    }

    fn too_many(
        m: &mut HashMap<String, RateBucket>,
        ip: &str,
        cap: u64,
        ms: i64,
        now: i64,
    ) -> bool {
        Self::sweep_rates(m, now);
        match m.get_mut(ip) {
            Some(h) if h.exp > now => {
                h.n += 1;
                h.n > cap
            }
            _ => {
                m.insert(
                    ip.to_string(),
                    RateBucket {
                        n: 1,
                        exp: now + ms,
                    },
                );
                false
            }
        }
    }

    fn scopes_of(want: &str, key: &KeyInfo) -> Vec<String> {
        let all = key.toolsets.iter().any(|s| s == "*");
        let asked: Vec<String> = want.split_whitespace().map(String::from).collect();
        if asked.is_empty() {
            key.toolsets.clone()
        } else {
            asked
                .into_iter()
                .filter(|s| all || key.toolsets.contains(s))
                .collect()
        }
    }

    fn check_authorize(
        &self,
        q: &AuthorizeQuery,
        s: &PersistedState,
    ) -> Result<ClientRecord, String> {
        let Some(client) = s.clients.iter().find(|c| c.id == q.client_id) else {
            return Err("unknown client_id".into());
        };
        if !client.redirects.iter().any(|r| r == &q.redirect_uri) {
            return Err("redirect_uri is not registered for this client".into());
        }
        if q.response_type != "code" {
            return Err("response_type must be code".into());
        }
        if q.code_challenge_method != "S256" || !valid_pkce_challenge(&q.code_challenge) {
            return Err("PKCE with code_challenge_method S256 is required".into());
        }
        if !q.resource.is_empty() && q.resource != format!("{}/mcp", q.base) {
            return Err(format!("resource must be {}/mcp", q.base));
        }
        let bad: Vec<&str> = q
            .scope
            .split_whitespace()
            .filter(|x| !x.is_empty() && *x != "*" && !self.toolsets.iter().any(|t| t == x))
            .collect();
        if !bad.is_empty() {
            return Err(format!("unknown scope {}", bad.join(", ")));
        }
        Ok(client.clone())
    }

    fn new_nonce(inner: &mut OAuthInner, q: AuthorizeQuery, now: i64) -> Result<String, String> {
        inner.pending.retain(|_, v| v.exp > now);
        inner
            .pending_order
            .retain(|k| inner.pending.contains_key(k));
        while inner.pending.len() >= MAX_PENDING {
            if let Some(oldest) = inner.pending_order.pop_front() {
                inner.pending.remove(&oldest);
            } else {
                break;
            }
        }
        let nonce = rnd("", 18)?;
        inner.pending.insert(
            nonce.clone(),
            PendingConsent {
                q,
                exp: now + 600_000,
            },
        );
        inner.pending_order.push_back(nonce.clone());
        Ok(nonce)
    }

    fn issue(
        &self,
        s: &mut PersistedState,
        key_id: &str,
        client_id: &str,
        scope: Vec<String>,
        family: Option<String>,
        now: i64,
    ) -> Result<Value, String> {
        let fam = match family {
            Some(f) => f,
            None => rnd("f", 9)?,
        };
        let access = rnd("solvat_", 32)?;
        let refresh = rnd("solvrt_", 32)?;
        s.tokens.push(TokenRecord {
            hash: crypto::sha256_hex(&access),
            kind: "access".into(),
            key_id: key_id.into(),
            client_id: client_id.into(),
            scope: scope.clone(),
            family: fam.clone(),
            exp: now + self.access_ttl * 1000,
        });
        s.tokens.push(TokenRecord {
            hash: crypto::sha256_hex(&refresh),
            kind: "refresh".into(),
            key_id: key_id.into(),
            client_id: client_id.into(),
            scope: scope.clone(),
            family: fam,
            exp: now + self.refresh_ttl * 1000,
        });
        self.save_state(s, now)?;
        Ok(json!({
            "access_token": access,
            "token_type": "Bearer",
            "expires_in": self.access_ttl,
            "refresh_token": refresh,
            "scope": scope.join(" "),
        }))
    }

    fn metadata_resource(&self, base: &str) -> Value {
        let mut scopes = vec!["*".to_string()];
        scopes.extend(self.toolsets.iter().cloned());
        json!({
            "resource": format!("{base}/mcp"),
            "authorization_servers": [base],
            "scopes_supported": scopes,
            "bearer_methods_supported": ["header"],
            "resource_name": "Solvarium scheduling engine",
        })
    }

    fn metadata_server(&self, base: &str) -> Value {
        let mut scopes = vec!["*".to_string()];
        scopes.extend(self.toolsets.iter().cloned());
        json!({
            "issuer": base,
            "authorization_endpoint": format!("{base}/authorize"),
            "token_endpoint": format!("{base}/token"),
            "registration_endpoint": format!("{base}/register"),
            "revocation_endpoint": format!("{base}/revoke"),
            "response_types_supported": ["code"],
            "grant_types_supported": ["authorization_code", "refresh_token"],
            "code_challenge_methods_supported": ["S256"],
            "token_endpoint_auth_methods_supported": ["none"],
            "scopes_supported": scopes,
            "authorization_response_iss_parameter_supported": true,
        })
    }

    fn consent_page(
        q: &AuthorizeQuery,
        client: &ClientRecord,
        nonce: &str,
        error: Option<&str>,
    ) -> String {
        let scope = if q.scope.trim().is_empty() {
            "every tool your key allows"
        } else {
            q.scope.trim()
        };
        let err_html = error
            .map(|e| format!(r#"<p class="err" role="alert">{}</p>"#, esc_html(e)))
            .unwrap_or_default();
        format!(
            concat!(
                "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">",
                "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">",
                "<title>Connect to Solvarium</title>",
                "<style>body{{font:15px/1.5 system-ui,sans-serif;max-width:420px;margin:48px auto;padding:0 16px;color:#1d2433}}",
                "h1{{font-size:20px}}code{{background:#eef1f6;padding:1px 4px;border-radius:3px}}",
                "input{{width:100%;box-sizing:border-box;padding:8px;font:inherit;border:1px solid #9aa4b5;border-radius:6px}}",
                "button{{padding:8px 16px;font:inherit;border-radius:6px;border:1px solid #1d4ed8;margin-right:8px;cursor:pointer}}",
                ".go{{background:#1d4ed8;color:#fff}}.no{{background:#fff;color:#1d4ed8}}.err{{color:#b42318}}</style></head>",
                "<body><main><h1>Connect {cname} to Solvarium</h1>",
                "<p><b>{cname}</b> asks to use the Solvarium scheduling tools for: <code>{scope}</code>. ",
                "After you allow it, your browser goes to <code>{redir}</code>.</p>",
                "<p><b>Solvarium did not check this app's name.</b> Allow only if you started this sign-in yourself from that app and the address above is its own.</p>",
                "{err}",
                "<form method=\"post\" action=\"/authorize\"><input type=\"hidden\" name=\"nonce\" value=\"{nonce}\">",
                "<label for=\"key\">Your Solvarium key (<code>solv_…</code>, from <code>solv key add</code>)</label>",
                "<p><input id=\"key\" name=\"key\" type=\"password\" autocomplete=\"off\" required></p>",
                "<button class=\"go\" name=\"action\" value=\"allow\">Allow</button>",
                "<button class=\"no\" name=\"action\" value=\"deny\" formnovalidate>Deny</button></form>",
                "<p>The connection acts with this key's projects, plan and tools. Revoke it any time: <code>solv key revoke</code> or POST /revoke.</p>",
                "</main></body></html>"
            ),
            cname = esc_html(&client.name),
            scope = esc_html(scope),
            redir = esc_html(&q.redirect_uri),
            err = err_html,
            nonce = esc_html(nonce),
        )
    }

    fn resp_html(status: StatusCode, rid: &str, body: String) -> Response<Body> {
        Response::builder()
            .status(status)
            .header("content-type", "text/html; charset=utf-8")
            .header("cache-control", "no-store")
            .header("x-frame-options", "DENY")
            .header("referrer-policy", "no-referrer")
            .header(
                "content-security-policy",
                "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
            )
            .header("x-request-id", rid)
            .body(Body::from(body))
            .unwrap_or_else(|_| Response::new(Body::empty()))
    }

    fn resp_json(status: StatusCode, rid: &str, body: &Value) -> Response<Body> {
        Response::builder()
            .status(status)
            .header("content-type", "application/json")
            .header("cache-control", "no-store")
            .header("x-request-id", rid)
            .body(Body::from(
                serde_json::to_string(body).unwrap_or_else(|_| "{}".into()),
            ))
            .unwrap_or_else(|_| Response::new(Body::empty()))
    }

    fn resp_oerr(status: StatusCode, rid: &str, error: &str, desc: &str) -> Response<Body> {
        Self::resp_json(
            status,
            rid,
            &json!({ "error": error, "error_description": desc }),
        )
    }

    fn redirect_back(uri: &str, rid: &str, params: &[(&str, Option<&str>)]) -> Response<Body> {
        let Ok(mut u) = Url::parse(uri) else {
            return Self::resp_html(
                StatusCode::BAD_REQUEST,
                rid,
                notice_html("Invalid redirect_uri."),
            );
        };
        {
            let mut pairs = u.query_pairs_mut();
            for (k, v) in params {
                if let Some(val) = v {
                    pairs.append_pair(k, val);
                }
            }
        }
        Response::builder()
            .status(StatusCode::FOUND)
            .header("location", u.as_str())
            .header("cache-control", "no-store")
            .header("x-request-id", rid)
            .body(Body::empty())
            .unwrap_or_else(|_| Response::new(Body::empty()))
    }

    async fn read_body_params(
        headers: &HeaderMap,
        body: Body,
    ) -> Result<HashMap<String, Value>, (StatusCode, &'static str)> {
        let mut stream = body;
        let mut raw = Vec::new();
        while let Some(frame_res) = stream.frame().await {
            let Ok(frame) = frame_res else {
                return Err((StatusCode::BAD_REQUEST, "invalid request body"));
            };
            if let Some(chunk) = frame.data_ref() {
                if raw.len().saturating_add(chunk.len()) > MAX_OAUTH_BODY {
                    return Err((StatusCode::PAYLOAD_TOO_LARGE, "body too large"));
                }
                raw.extend_from_slice(chunk);
            }
        }
        let Ok(text) = String::from_utf8(raw) else {
            return Err((StatusCode::BAD_REQUEST, "invalid utf-8 body"));
        };
        let ct = headers
            .get("content-type")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        if ct.to_ascii_lowercase().contains("json") {
            let parsed =
                serde_json::from_str::<Value>(if text.trim().is_empty() { "{}" } else { &text })
                    .unwrap_or_else(|_| json!({}));
            if let Some(obj) = parsed.as_object() {
                return Ok(obj.iter().map(|(k, v)| (k.clone(), v.clone())).collect());
            }
            return Ok(HashMap::new());
        }
        let map: HashMap<String, Value> = url::form_urlencoded::parse(text.as_bytes())
            .map(|(k, v)| (k.into_owned(), Value::String(v.into_owned())))
            .collect();
        Ok(map)
    }

    fn str_param(map: &HashMap<String, Value>, key: &str) -> String {
        map.get(key)
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string()
    }

    /// Handles an OAuth 2.1 route if the path belongs to OAuth; returns `None` otherwise.
    pub async fn route(
        &self,
        method: &Method,
        uri: &Uri,
        headers: &HeaderMap,
        body: Body,
        octx: &OAuthCtx<'_>,
    ) -> Option<Response<Body>> {
        let (base, ip, rid) = (octx.base, octx.ip, octx.rid);
        let p = uri.path();
        if *method == Method::GET
            && (p == "/.well-known/oauth-protected-resource"
                || p == "/.well-known/oauth-protected-resource/mcp")
        {
            return Some(Self::resp_json(
                StatusCode::OK,
                rid,
                &self.metadata_resource(base),
            ));
        }
        if *method == Method::GET && p == "/.well-known/oauth-authorization-server" {
            return Some(Self::resp_json(
                StatusCode::OK,
                rid,
                &self.metadata_server(base),
            ));
        }
        if !matches!(p, "/register" | "/authorize" | "/token" | "/revoke") {
            return None;
        }
        if p != "/authorize" && *method != Method::POST {
            return Some(Self::resp_oerr(
                StatusCode::METHOD_NOT_ALLOWED,
                rid,
                "invalid_request",
                "POST",
            ));
        }
        let now = migrate::now_ms();

        if p == "/register" {
            let params = match Self::read_body_params(headers, body).await {
                Ok(m) => m,
                Err((st, msg)) => return Some(Self::resp_oerr(st, rid, "invalid_request", msg)),
            };
            let Ok(mut inner) = self.inner.lock() else {
                return Some(Self::resp_oerr(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    rid,
                    "server_error",
                    "state lock poisoned",
                ));
            };
            if Self::too_many(&mut inner.regs, ip, 20, 3_600_000, now) {
                return Some(Self::resp_oerr(
                    StatusCode::TOO_MANY_REQUESTS,
                    rid,
                    "invalid_request",
                    "too many registrations from this address",
                ));
            }
            let uris: Vec<String> = params
                .get("redirect_uris")
                .and_then(Value::as_array)
                .map(|arr| {
                    arr.iter()
                        .filter_map(|v| match v {
                            Value::String(s) => Some(s.clone()),
                            _ => None,
                        })
                        .collect()
                })
                .unwrap_or_default();
            if uris.is_empty() || uris.len() > 10 || !uris.iter().all(|u| redirect_ok(u)) {
                return Some(Self::resp_oerr(
                    StatusCode::BAD_REQUEST,
                    rid,
                    "invalid_redirect_uri",
                    "redirect_uris: 1 to 10 https URLs, or http on localhost / 127.0.0.1",
                ));
            }
            if let Some(auth_method) = params
                .get("token_endpoint_auth_method")
                .and_then(Value::as_str)
                && !auth_method.is_empty()
                && auth_method != "none"
            {
                return Some(Self::resp_oerr(
                    StatusCode::BAD_REQUEST,
                    rid,
                    "invalid_client_metadata",
                    "only public clients (token_endpoint_auth_method none) with PKCE",
                ));
            }
            let Ok(client_id) = rnd("solvc_", 12) else {
                return Some(Self::resp_oerr(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    rid,
                    "server_error",
                    "rng failed",
                ));
            };
            let raw_name = params
                .get("client_name")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
                .unwrap_or("MCP client");
            let name: String = raw_name.chars().take(100).collect();
            let s = self.load_state(&mut inner);
            if s.clients.len() >= self.max_clients && !s.clients.is_empty() {
                let old = s.clients.remove(0);
                s.tokens.retain(|t| t.client_id != old.id);
            }
            let rec = ClientRecord {
                id: client_id.clone(),
                name: name.clone(),
                redirects: uris.clone(),
                created: now,
            };
            s.clients.push(rec);
            if let Err(e) = self.save_state(s, now) {
                return Some(Self::resp_oerr(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    rid,
                    "server_error",
                    &e,
                ));
            }
            return Some(Self::resp_json(
                StatusCode::CREATED,
                rid,
                &json!({
                    "client_id": client_id,
                    "client_id_issued_at": now / 1000,
                    "client_name": name,
                    "redirect_uris": uris,
                    "grant_types": ["authorization_code", "refresh_token"],
                    "response_types": ["code"],
                    "token_endpoint_auth_method": "none",
                }),
            ));
        }

        if p == "/authorize" && *method == Method::GET {
            let Ok(mut inner) = self.inner.lock() else {
                return Some(Self::resp_html(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    rid,
                    notice_html("Internal error."),
                ));
            };
            if Self::too_many(&mut inner.views, ip, 60, 60_000, now) {
                return Some(Self::resp_html(
                    StatusCode::TOO_MANY_REQUESTS,
                    rid,
                    notice_html("Too many sign-in pages from this address. Wait a minute."),
                ));
            }
            let qmap: HashMap<String, String> =
                url::form_urlencoded::parse(uri.query().unwrap_or("").as_bytes())
                    .map(|(k, v)| (k.into_owned(), v.into_owned()))
                    .collect();
            let q = AuthorizeQuery {
                client_id: qmap.get("client_id").cloned().unwrap_or_default(),
                redirect_uri: qmap.get("redirect_uri").cloned().unwrap_or_default(),
                response_type: qmap.get("response_type").cloned().unwrap_or_default(),
                code_challenge: qmap.get("code_challenge").cloned().unwrap_or_default(),
                code_challenge_method: qmap
                    .get("code_challenge_method")
                    .cloned()
                    .unwrap_or_default(),
                resource: qmap.get("resource").cloned().unwrap_or_default(),
                scope: qmap.get("scope").cloned().unwrap_or_default(),
                state: qmap.get("state").cloned(),
                base: base.to_string(),
            };
            let client = {
                let s = self.load_state(&mut inner);
                self.check_authorize(&q, s)
            };
            match client {
                Err(msg) => {
                    return Some(Self::resp_html(
                        StatusCode::BAD_REQUEST,
                        rid,
                        notice_html(&format!("This sign-in link is not valid: {msg}.")),
                    ));
                }
                Ok(c) => {
                    let Ok(nonce) = Self::new_nonce(&mut inner, q.clone(), now) else {
                        return Some(Self::resp_html(
                            StatusCode::INTERNAL_SERVER_ERROR,
                            rid,
                            notice_html("Internal error."),
                        ));
                    };
                    return Some(Self::resp_html(
                        StatusCode::OK,
                        rid,
                        Self::consent_page(&q, &c, &nonce, None),
                    ));
                }
            }
        }

        if p == "/authorize" && *method == Method::POST {
            if let Some(origin) = headers.get("origin").and_then(|v| v.to_str().ok())
                && origin != "null"
            {
                let base_origin = Url::parse(base)
                    .ok()
                    .map(|u| u.origin().ascii_serialization())
                    .unwrap_or_default();
                if origin != base_origin {
                    return Some(Self::resp_html(
                        StatusCode::FORBIDDEN,
                        rid,
                        notice_html("Cross-site form refused."),
                    ));
                }
            }
            let params = match Self::read_body_params(headers, body).await {
                Ok(m) => m,
                Err((st, msg)) => return Some(Self::resp_html(st, rid, notice_html(msg))),
            };
            let nonce = Self::str_param(&params, "nonce");
            let action = Self::str_param(&params, "action");
            let key_input = Self::str_param(&params, "key");

            let Ok(mut inner) = self.inner.lock() else {
                return Some(Self::resp_html(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    rid,
                    notice_html("Internal error."),
                ));
            };
            let held = inner.pending.remove(&nonce);
            let Some(held) = held.filter(|h| h.exp > now) else {
                return Some(Self::resp_html(
                    StatusCode::BAD_REQUEST,
                    rid,
                    notice_html(
                        "This consent form has expired or was already used. Start the sign-in again.",
                    ),
                ));
            };
            let q = held.q;
            let client = {
                let s = self.load_state(&mut inner);
                self.check_authorize(&q, s)
            };
            let client = match client {
                Ok(c) => c,
                Err(msg) => {
                    return Some(Self::resp_html(
                        StatusCode::BAD_REQUEST,
                        rid,
                        notice_html(&msg),
                    ));
                }
            };
            if action == "deny" {
                return Some(Self::redirect_back(
                    &q.redirect_uri,
                    rid,
                    &[
                        ("error", Some("access_denied")),
                        ("state", q.state.as_deref()),
                        ("iss", Some(base)),
                    ],
                ));
            }
            if Self::too_many(&mut inner.fails, ip, 10, 900_000, now) {
                return Some(Self::resp_html(
                    StatusCode::TOO_MANY_REQUESTS,
                    rid,
                    notice_html("Too many wrong keys. Wait 15 minutes."),
                ));
            }
            let Some(key) = self.keys.check(key_input.trim()) else {
                let Ok(new_n) = Self::new_nonce(&mut inner, q.clone(), now) else {
                    return Some(Self::resp_html(
                        StatusCode::INTERNAL_SERVER_ERROR,
                        rid,
                        notice_html("Internal error."),
                    ));
                };
                return Some(Self::resp_html(
                    StatusCode::UNAUTHORIZED,
                    rid,
                    Self::consent_page(
                        &q,
                        &client,
                        &new_n,
                        Some("That key is not valid, or it was revoked."),
                    ),
                ));
            };
            let scope = Self::scopes_of(&q.scope, &key);
            if scope.is_empty() {
                return Some(Self::redirect_back(
                    &q.redirect_uri,
                    rid,
                    &[
                        ("error", Some("invalid_scope")),
                        (
                            "error_description",
                            Some("this key allows none of the scopes asked for"),
                        ),
                        ("state", q.state.as_deref()),
                        ("iss", Some(base)),
                    ],
                ));
            }
            inner.codes.retain(|_, v| v.exp > now);
            let Ok(code) = rnd("solvac_", 32) else {
                return Some(Self::resp_html(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    rid,
                    notice_html("Internal error."),
                ));
            };
            inner.codes.insert(
                crypto::sha256_hex(&code),
                AuthCode {
                    client_id: client.id,
                    redirect: q.redirect_uri.clone(),
                    challenge: q.code_challenge,
                    key_id: key.id,
                    scope,
                    exp: now + 60_000,
                },
            );
            return Some(Self::redirect_back(
                &q.redirect_uri,
                rid,
                &[
                    ("code", Some(code.as_str())),
                    ("state", q.state.as_deref()),
                    ("iss", Some(base)),
                ],
            ));
        }

        if p == "/authorize" {
            return Some(Self::resp_oerr(
                StatusCode::METHOD_NOT_ALLOWED,
                rid,
                "invalid_request",
                "GET or POST",
            ));
        }

        let params = match Self::read_body_params(headers, body).await {
            Ok(m) => m,
            Err((st, msg)) => return Some(Self::resp_oerr(st, rid, "invalid_request", msg)),
        };

        let Ok(mut inner) = self.inner.lock() else {
            return Some(Self::resp_oerr(
                StatusCode::INTERNAL_SERVER_ERROR,
                rid,
                "server_error",
                "state lock poisoned",
            ));
        };

        if p == "/token" {
            let grant_type = Self::str_param(&params, "grant_type");
            if grant_type == "authorization_code" {
                let code = Self::str_param(&params, "code");
                let client_id = Self::str_param(&params, "client_id");
                let redirect_uri = Self::str_param(&params, "redirect_uri");
                let code_verifier = Self::str_param(&params, "code_verifier");
                let h = crypto::sha256_hex(&code);
                let held = inner.codes.remove(&h); // single-use: burned even on failure
                let Some(c) = held else {
                    return Some(Self::resp_oerr(
                        StatusCode::BAD_REQUEST,
                        rid,
                        "invalid_grant",
                        "the code is unknown, expired, used, or for another client / redirect_uri",
                    ));
                };
                if c.exp <= now || c.client_id != client_id || c.redirect != redirect_uri {
                    return Some(Self::resp_oerr(
                        StatusCode::BAD_REQUEST,
                        rid,
                        "invalid_grant",
                        "the code is unknown, expired, used, or for another client / redirect_uri",
                    ));
                }
                if !valid_pkce_verifier(&code_verifier)
                    || !ct_eq(
                        sha256_b64url(&code_verifier).as_bytes(),
                        c.challenge.as_bytes(),
                    )
                {
                    return Some(Self::resp_oerr(
                        StatusCode::BAD_REQUEST,
                        rid,
                        "invalid_grant",
                        "code_verifier does not match the code_challenge",
                    ));
                }
                if self.keys.get(&c.key_id).is_none() {
                    return Some(Self::resp_oerr(
                        StatusCode::BAD_REQUEST,
                        rid,
                        "invalid_grant",
                        "the key behind this sign-in was revoked",
                    ));
                }
                let s = self.load_state(&mut inner);
                return match self.issue(s, &c.key_id, &c.client_id, c.scope, None, now) {
                    Ok(v) => Some(Self::resp_json(StatusCode::OK, rid, &v)),
                    Err(e) => Some(Self::resp_oerr(
                        StatusCode::INTERNAL_SERVER_ERROR,
                        rid,
                        "server_error",
                        &e,
                    )),
                };
            }
            if grant_type == "refresh_token" {
                let refresh_token = Self::str_param(&params, "refresh_token");
                let client_id = Self::str_param(&params, "client_id");
                let h = crypto::sha256_hex(&refresh_token);
                let s = self.load_state(&mut inner);
                let found = s
                    .tokens
                    .iter()
                    .find(|x| x.kind == "refresh" && ct_eq(x.hash.as_bytes(), h.as_bytes()))
                    .cloned();
                if found.is_none()
                    && let Some(replay) = s
                        .used
                        .iter()
                        .find(|x| ct_eq(x.hash.as_bytes(), h.as_bytes()))
                        .cloned()
                {
                    // OAuth 2.1 reuse detection: revoke the entire token family immediately
                    s.tokens.retain(|x| x.family != replay.family);
                    let _ = self.save_state(s, now);
                    return Some(Self::resp_oerr(
                        StatusCode::BAD_REQUEST,
                        rid,
                        "invalid_grant",
                        "this refresh token was already used: the sign-in is revoked, sign in again",
                    ));
                }
                let Some(t) = found else {
                    return Some(Self::resp_oerr(
                        StatusCode::BAD_REQUEST,
                        rid,
                        "invalid_grant",
                        "the refresh token is unknown, expired, already used or revoked",
                    ));
                };
                if t.exp <= now || t.client_id != client_id || self.keys.get(&t.key_id).is_none() {
                    return Some(Self::resp_oerr(
                        StatusCode::BAD_REQUEST,
                        rid,
                        "invalid_grant",
                        "the refresh token is unknown, expired, already used or revoked",
                    ));
                }
                s.tokens.retain(|x| x.family != t.family);
                s.used.push(UsedRefresh {
                    hash: h,
                    family: t.family.clone(),
                    exp: t.exp,
                });
                return match self.issue(s, &t.key_id, &t.client_id, t.scope, Some(t.family), now) {
                    Ok(v) => Some(Self::resp_json(StatusCode::OK, rid, &v)),
                    Err(e) => Some(Self::resp_oerr(
                        StatusCode::INTERNAL_SERVER_ERROR,
                        rid,
                        "server_error",
                        &e,
                    )),
                };
            }
            return Some(Self::resp_oerr(
                StatusCode::BAD_REQUEST,
                rid,
                "unsupported_grant_type",
                "authorization_code or refresh_token",
            ));
        }

        // POST /revoke (RFC 7009): always 200
        let token = Self::str_param(&params, "token");
        let h = crypto::sha256_hex(&token);
        let s = self.load_state(&mut inner);
        if let Some(t) = s
            .tokens
            .iter()
            .find(|x| ct_eq(x.hash.as_bytes(), h.as_bytes()))
            .cloned()
        {
            if t.kind == "refresh" {
                s.tokens.retain(|x| x.family != t.family);
            } else {
                s.tokens.retain(|x| x.hash != t.hash);
            }
            let _ = self.save_state(s, now);
        }
        Some(
            Response::builder()
                .status(StatusCode::OK)
                .header("cache-control", "no-store")
                .header("x-request-id", rid)
                .body(Body::empty())
                .unwrap_or_else(|_| Response::new(Body::empty())),
        )
    }

    /// Verifies a `solvat_...` Bearer OAuth access token.
    pub fn verify(&self, token: &str) -> Option<VerifiedGrant> {
        if !valid_access_token_syntax(token) {
            return None;
        }
        let h = crypto::sha256_hex(token);
        let now = migrate::now_ms();
        let mut inner = self.inner.lock().ok()?;
        let s = self.load_state(&mut inner);
        let t = s
            .tokens
            .iter()
            .find(|x| x.kind == "access" && ct_eq(x.hash.as_bytes(), h.as_bytes()))?;
        (t.exp > now).then(|| VerifiedGrant {
            key_id: t.key_id.clone(),
            scope: t.scope.clone(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redirect_uri_validation_matches_oauth_mjs() {
        assert!(redirect_ok("https://claude.ai/api/mcp/auth_callback"));
        assert!(redirect_ok("http://127.0.0.1:41234/cb"));
        assert!(redirect_ok("http://localhost:3000/callback"));
        assert!(redirect_ok("http://[::1]:8080/cb"));
        assert!(!redirect_ok("http://evil.example/cb"));
        assert!(!redirect_ok("https://claude.ai/cb#frag"));
        assert!(!redirect_ok("https://user:pass@claude.ai/cb"));
        assert!(!redirect_ok("javascript:alert(1)"));
        assert!(!redirect_ok(&format!(
            "https://a.example/{}",
            "x".repeat(2050)
        )));
    }

    #[test]
    fn pkce_challenge_and_verifier_rules() {
        let verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
        assert!(valid_pkce_verifier(verifier));
        let challenge = sha256_b64url(verifier);
        assert!(valid_pkce_challenge(&challenge));
        assert!(!valid_pkce_verifier("short"));
        assert!(!valid_pkce_challenge("not-43-chars"));
    }
}
