//! Port of the request handler of `server/index.mjs` (`createApp(...)` -> `handler(req, res)`) with its helpers `send`, `bodyOf` and
//! `secureFor`. Steps, in Node's order: path (`new URL(req.url, 'http://x').pathname`); per-address rate limit (not /health; 429 with
//! `retryAfter` and `retry-after`); route match (404 `Not found.`, 405 `Method not allowed.`); tenant host (404 `Workspace not found.`,
//! 404 `Organisation not found.`); CSRF (403); per-e-mail limit of the auth routes (the body is read here, 429 in minutes); the Secure
//! cookie flag; session and user (401 `Sign in first.`); body (8 MiB, 413 `Request too large.`; 400 `Body must be JSON.`; `{}` for GET or
//! an empty body); the handler; 200 through `send` (JSON, `no-store`, security headers, gzip over 1024 UTF-16 units when the client
//! accepts it). An `HttpError` answers its status and `{ error, ...extra }`; anything else 500 `Server error.` (details in the log only).
//! A route Node has and Rust does not answers 501 `Not ported to Rust yet.` at the handler step.
//! The user of a signed-in route comes from [`crate::auth::Auth::user_for`] (the sessions table); `usage.track` counts each
//! signed-in success. Inert until later slices: `webhooks.around` (fires on record-version and audit paths only), the `ORG_WRITE`
//! change event (reaches open event streams only) and streamed, HTML and file replies (no ported route makes one). The tenant
//! host and the per-e-mail limit run in full. A bodyless reply (the Google callback's 302) has the security headers only.
//! Known differences (JSON bodies Node accepts and serde_json refuses with 400): a lone UTF-16 surrogate escape, a number beyond f64,
//! nesting deeper than 128.

#[path = "private_demos.rs"]
mod private_demos;
use crate::auth::{self, Auth, User};
use crate::config::{BuildInfo, Config};
use crate::db::Db;
use crate::hardening::{self, Limiter, Rules};
use crate::mail::Mailer;
use crate::routes::{self, Route};
use crate::session;
use crate::{guard, js, migrate, tenant};
use axum::body::Body;
use axum::extract::{ConnectInfo, State};
use axum::http::{HeaderMap, Request, Response, StatusCode};
use flate2::{Compression, write::GzEncoder};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use std::io::Write;
use std::net::SocketAddr;
use std::sync::Arc;

/// `MAX_BODY`: one project record with its payload.
pub const MAX_BODY: usize = 8 * 1024 * 1024;
/// The 501 sentence of a route Rust does not answer yet.
pub const NOT_PORTED: &str = "Not ported to Rust yet.";
/// After a 413 the rest of the body is read and dropped (Node's `req._dump()`), up to this many bytes, so the client gets the answer.
const DRAIN_MAX: usize = 64 * 1024 * 1024;

/// The opened API: configuration, build info, database, compiled routes and rules, the one limiter.
pub struct App {
    /// Start configuration.
    pub config: Config,
    /// Version and commit of GET /health.
    pub build: BuildInfo,
    /// The opened, migrated database.
    pub db: Db,
    routes: Vec<Route>,
    rules: Rules,
    /// The limiter of the per-address and per-e-mail rules.
    pub limiter: Limiter,
    /// Accounts, sessions, organisations (`createAuth`).
    pub auth: Arc<Auth>,
    /// `Date.now()`; tests replace it.
    pub clock: fn() -> i64,
    /// Per-organisation in-memory Spider engine instances (`server/spiderManager.mjs`).
    pub spider: crate::routes::spider::SpiderManager,
}

impl App {
    /// Compiles the route table and the rules and picks the mailer; an error names a pattern the regex engine refuses or the mail
    /// setting `mailerFromEnv` refuses.
    pub fn new(config: Config, build: BuildInfo, db: Db) -> Result<App, String> {
        let [provider, key, from] = &config.mail;
        let mailer = Mailer::from_env(provider.as_deref(), key.as_deref(), from.as_deref())?;
        let site = if config.app_url.is_empty() {
            "http://localhost:33033"
        } else {
            config.app_url.as_str()
        };
        let auth = Arc::new(
            Auth::new(
                config.signup_invite,
                &config.admins,
                site,
                &config.brand,
                mailer,
            )
            .with_privileged(&config.privileged),
        );
        let mut routes = routes::compile().map_err(|e| e.to_string())?;
        routes.extend(routes::slv_workspace_routes().map_err(|e| e.to_string())?);
        routes.extend(routes::agent_hub_routes().map_err(|e| e.to_string())?);
        if crate::routes::chat::sandbox_enabled() {
            routes.extend(routes::sandbox_routes().map_err(|e| e.to_string())?);
        }
        Ok(App {
            config,
            build,
            db,
            routes,
            rules: Rules::compile().map_err(|e| e.to_string())?,
            limiter: Limiter::default(),
            auth,
            clock: migrate::now_ms,
            spider: crate::routes::spider::SpiderManager::default(),
        })
    }

    /// The compiled route table, in Node's order.
    pub fn routes(&self) -> &[Route] {
        &self.routes
    }
}

/// What a handler gets (`{ req, res, body, user, m, session }` in index.mjs).
#[derive(Debug)]
pub struct Ctx {
    /// The parsed body (`{}` for GET).
    pub body: Value,
    /// The signed-in user of a signed-in route.
    pub user: Option<User>,
    /// `sessionOf(req)`.
    pub session: Option<String>,
    /// `req.tenant`: the organisation id of the tenant host.
    pub tenant: Option<String>,
    /// `res.secureCookie`: `"; Secure"` or `""`.
    pub secure_cookie: &'static str,
    /// `new URL(req.url).searchParams` in order.
    pub query: Vec<(String, String)>,
    /// `String(req.headers.cookie || '')`.
    pub cookie: String,
    /// `req.rawBody`: the body text as read (`""` when none was read), for answers that keep JS key order ([`crate::jsvalue`]).
    pub raw_body: String,
    /// `req.headers['x-forwarded-proto']` (the posture line of GET /api/ops/security).
    pub forwarded_proto: Option<String>,
    /// `req.headers` (the billing webhooks read their provider's signature header; [`Ctx::header`] reads one as Node does).
    pub headers: axum::http::HeaderMap,
}

impl Ctx {
    /// `req.headers[name]` as Node gives it (repeated headers joined), `None` when absent.
    pub fn header(&self, name: &str) -> Option<String> {
        js::node_header(&self.headers, name)
    }
}

/// A refusal (`HttpError`) or a failure (anything else: 500).
#[derive(Debug)]
pub(crate) enum Fail {
    /// `HttpError(status, message)`
    Http { status: u16, message: String },
    /// Anything else: 500 `Server error.`, the text goes to the log.
    Internal(String),
    /// `HttpError(status, message, extra)`: `body` is the `{ error, ...extra }` JSON text (thrown, so usage.track does not count it).
    Refused { status: u16, body: String },
}

fn http(status: u16, message: &str) -> Fail {
    Fail::Http {
        status,
        message: message.to_string(),
    }
}

/// An answer before `send`: status, the JSON body text (`None`: a bodyless redirect with the security headers only), extra headers.
pub(crate) struct Reply {
    pub(crate) status: u16,
    pub(crate) body: Option<String>,
    pub(crate) headers: Vec<(&'static str, String)>,
}

fn error(status: u16, message: &str) -> Reply {
    Reply {
        status,
        body: Some(js::object(vec![("error".into(), json!(message))])),
        headers: vec![],
    }
}

/// `secureFor(req, appUrl)`: `"; Secure"` under NODE_ENV=production, an https APP_URL, or a first `X-Forwarded-Proto` of https.
pub fn secure_for(headers: &HeaderMap, config: &Config) -> &'static str {
    let https_url = config
        .app_url
        .get(..6)
        .is_some_and(|p| p.eq_ignore_ascii_case("https:"));
    let proto = js::node_header(headers, "x-forwarded-proto").unwrap_or_default();
    let first = js::trim(proto.split(',').next().unwrap_or(""));
    if config.production || https_url || first.eq_ignore_ascii_case("https") {
        "; Secure"
    } else {
        ""
    }
}

/// `/\bgzip\b/` with ASCII word characters.
fn accepts_gzip(accept: &str) -> bool {
    let word = |c: Option<u8>| c.is_some_and(|b| b.is_ascii_alphanumeric() || b == b'_');
    let b = accept.as_bytes();
    accept.match_indices("gzip").any(|(i, _)| {
        !word(i.checked_sub(1).and_then(|j| b.get(j).copied())) && !word(b.get(i + 4).copied())
    })
}

/// `bodyOf(req)`: the parsed JSON body, `{}` when there is none; 413 past [`MAX_BODY`] bytes, 400 when it is not JSON. The bytes are read
/// as UTF-8 with U+FFFD for broken sequences, as Node's `Buffer.toString('utf8')`.
async fn body_of(body: Option<Body>) -> Result<Value, Fail> {
    body_text(body).await.map(|(v, _)| v)
}

/// [`body_of`] and the text it parsed.
async fn body_text(body: Option<Body>) -> Result<(Value, String), Fail> {
    let Some(mut body) = body else {
        return Ok((json!({}), String::new()));
    };
    let mut buf: Vec<u8> = Vec::new();
    while let Some(frame) = body.frame().await {
        let frame = frame.map_err(|e| Fail::Internal(format!("request body: {e}")))?;
        if let Ok(data) = frame.into_data() {
            if buf.len() + data.len() > MAX_BODY {
                tokio::spawn(drain(body, buf.len() + data.len()));
                return Err(http(413, "Request too large."));
            }
            buf.extend_from_slice(&data);
        }
    }
    if buf.is_empty() {
        return Ok((json!({}), String::new()));
    }
    let text = String::from_utf8_lossy(&buf).into_owned();
    let v = serde_json::from_str(&text).map_err(|_| http(400, "Body must be JSON."))?;
    Ok((v, text))
}

/// The request body until a step reads it. Dropped unread (an early answer, a GET), it is read to the end and discarded in the
/// background, as Node's `req._dump()` does, so the client can finish its upload and read the answer instead of a reset connection.
struct Unread(Option<Body>);

impl Drop for Unread {
    fn drop(&mut self) {
        if let (Some(body), Ok(rt)) = (self.0.take(), tokio::runtime::Handle::try_current()) {
            rt.spawn(drain(body, 0));
        }
    }
}

async fn drain(mut body: Body, mut read: usize) {
    while read <= DRAIN_MAX {
        match body.frame().await {
            Some(Ok(f)) => read += f.data_ref().map_or(0, |d| d.len()),
            _ => break,
        }
    }
}

/// `/^\/api\/orgs\/([\w-]+)/` capture 1.
fn path_org(path: &str) -> Option<&str> {
    let rest = path.strip_prefix("/api/orgs/")?;
    let n = rest
        .bytes()
        .take_while(|b| b.is_ascii_alphanumeric() || *b == b'_' || *b == b'-')
        .count();
    rest.get(..n).filter(|s| !s.is_empty())
}

async fn run(app: &App, req: Request<Body>, remote: Option<String>) -> Result<Reply, Fail> {
    let (parts, body) = req.into_parts();
    let mut stream = Unread(Some(body));
    let method = parts.method.as_str();
    let headers = &parts.headers;
    let url = url::Url::parse("http://x")
        .and_then(|b| b.join(&parts.uri.to_string()))
        .map_err(|e| Fail::Internal(format!("TypeError: Invalid URL ({e})")))?;
    let path = url.path();

    // SEC rate limits: counted per address and rule before any work is done
    if path != "/health"
        && let Some(rule) = app.rules.rule_for(method, path)
    {
        let xff = js::node_header(headers, "x-forwarded-for");
        let key = hardening::client_key(xff.as_deref(), remote.as_deref(), app.config.trust_proxy);
        if let Err(wait) = app.limiter.check(&key, rule, (app.clock)()) {
            let body = js::object(vec![
                (
                    "error".into(),
                    json!(format!("Too many requests. Try again in {wait} s.")),
                ),
                ("retryAfter".into(), json!(wait)),
            ]);
            return Ok(Reply {
                status: 429,
                body: Some(body),
                headers: vec![("retry-after", wait.to_string())],
            });
        }
    }

    if path == "/api/store/private-demos" {
        let token =
            session::session_of(headers).map_err(|_| Fail::Internal("Invalid session".into()))?;
        let user = app
            .auth
            .user_for(&app.db, token.as_deref())
            .await
            .map_err(|e| Fail::Internal(e.to_string()))?;
        let optional = user.is_some()
            && js::node_header(headers, "x-solv-optional-auth").as_deref() == Some("1");
        let allowed = user.is_some_and(|u| app.auth.is_privileged(&u.email.to_lowercase()));
        return Ok(private_demos::serve(method, allowed, optional, &url));
    }
    if path == "/api/plugins/solver/list" || path == "/api/plugins/solver/run" {
        if let Some(problem) = guard::csrf_problem(method, headers, session::COOKIE) {
            return Ok(error(403, problem));
        }
        let malformed = |e: js::UriError| Fail::Internal(format!("{e} (sm_session cookie)"));
        let s = session::session_of(headers).map_err(malformed)?;
        let user = app
            .auth
            .user_for(&app.db, s.as_deref())
            .await
            .map_err(|e| Fail::Internal(e.to_string()))?;
        if user.is_none() {
            return Ok(error(401, "Sign in first."));
        }
        let body = if method == "GET" || stream.0.is_none() {
            json!({})
        } else {
            body_of(stream.0.take()).await?
        };
        return Ok(crate::solver_plugins::handle_api(method, path, &body).await);
    }

    let hits: Vec<&Route> = app.routes.iter().filter(|r| r.matches(path)).collect();
    let Some(route) = hits.iter().find(|r| r.method == method) else {
        return Ok(if hits.is_empty() {
            error(404, "Not found.")
        } else {
            error(405, "Method not allowed.")
        });
    };

    // WS-001: on the subdomain of an organisation only that organisation is reachable
    let mut tenant_id = None;
    if path != "/health" {
        let host = js::node_header(headers, "host");
        let org = tenant::org_of(&app.db, host.as_deref(), &app.config.base_domain)
            .await
            .map_err(|e| Fail::Internal(e.to_string()))?;
        match org {
            None => {}
            Some(None) => return Ok(error(404, "Workspace not found.")),
            Some(Some(o)) => {
                let id = o.id.to_string();
                let query = || {
                    url.query_pairs()
                        .find(|(k, _)| k == "org")
                        .map(|(_, v)| v.into_owned())
                };
                let asked = path_org(path).map(str::to_string).or_else(query);
                if asked.is_some_and(|a| !a.is_empty() && a != id) {
                    return Ok(error(404, "Organisation not found."));
                }
                tenant_id = Some(id);
            }
        }
    }

    // QA-09: a cookie-borne write from another site, or a form post, is refused before any route runs
    if let Some(problem) = guard::csrf_problem(method, headers, session::COOKIE) {
        return Ok(error(403, problem));
    }

    // QA-04: the auth routes are also limited per e-mail
    let mut body0 = None;
    if let Some(er) = app.rules.email_rule_for(method, path) {
        let b = body_of(stream.0.take()).await?;
        let email = match &b {
            Value::Null => {
                return Err(Fail::Internal(
                    "TypeError: Cannot read properties of null (reading 'email')".into(),
                ));
            }
            Value::Object(o) => o
                .get("email")
                .filter(|v| js::truthy(v))
                .map(js::string_of)
                .unwrap_or_default(),
            _ => String::new(),
        };
        let email = js::trim(&email).to_lowercase();
        let wait = if email.is_empty() {
            0
        } else {
            app.limiter.hit(
                &format!("em:{}|{email}", er.name),
                er.limit,
                er.window_ms,
                (app.clock)(),
            )
        };
        if wait > 0 {
            let body = js::object(vec![
                (
                    "error".into(),
                    json!(format!(
                        "Too many attempts. Try again in {} min.",
                        (wait + 59).div_euclid(60)
                    )),
                ),
                ("retryAfter".into(), json!(wait)),
            ]);
            return Ok(Reply {
                status: 429,
                body: Some(body),
                headers: vec![("retry-after", wait.to_string())],
            });
        }
        body0 = Some(b);
    }

    let secure_cookie = secure_for(headers, &app.config);
    let malformed = |e: js::UriError| Fail::Internal(format!("{e} (sm_session cookie)"));
    let user = if route.signed_in {
        let s = session::session_of(headers).map_err(malformed)?;
        app.auth
            .user_for(&app.db, s.as_deref())
            .await
            .map_err(|e| Fail::Internal(e.to_string()))?
    } else {
        None
    };
    if route.signed_in && user.is_none() {
        if method == "GET"
            && path == "/api/auth/me"
            && js::node_header(headers, "x-solv-optional-auth").as_deref() == Some("1")
        {
            return Ok(Reply {
                status: 200,
                body: Some(r#"{"signedIn":false,"user":null,"orgs":[]}"#.to_string()),
                headers: vec![],
            });
        }
        return Ok(error(401, "Sign in first."));
    }
    let (body, raw_body) = match body0.filter(js::truthy) {
        Some(b) => (b, String::new()),
        None if method == "GET" || stream.0.is_none() => (json!({}), String::new()),
        None => body_text(stream.0.take()).await?,
    };
    let query: Vec<(String, String)> = url
        .query_pairs()
        .map(|(k, v)| (k.into_owned(), v.into_owned()))
        .collect();
    let ctx = Ctx {
        body,
        user,
        session: session::session_of(headers).map_err(malformed)?,
        tenant: tenant_id,
        secure_cookie,
        query,
        cookie: js::node_header(headers, "cookie").unwrap_or_default(),
        raw_body,
        forwarded_proto: js::node_header(headers, "x-forwarded-proto"),
        headers: headers.clone(),
    };
    let Some(port) = route.port else {
        return Err(http(501, NOT_PORTED));
    };
    let captures = route.captures(path);
    // webhooks.around (INT-003): the deliveries a version save or an audit post causes, after the answer, never changing it
    let around = crate::publicapi::before(app, method, path).await?;
    crate::people::before(app, path, &ctx).await?; // F205: a member's AI access (people.rs)
    let out = crate::handlers::answer(app, port, &ctx, &captures).await;
    crate::people::note(app, method, path, &ctx, &out).await; // F205: the access log, never changing the answer
    let out = out?;
    if let Some(b) = around {
        crate::publicapi::after(app, b, &ctx.raw_body).await;
    }
    // ORG_WRITE change event to open streams (collab.rs), then usage.track counts; neither ever fails a request.
    crate::collab::org_write(app, method, path, ctx.user.as_ref()).await;
    if let Some(u) = &ctx.user {
        let day = migrate::iso_from_ms(migrate::now_ms())
            .get(..10)
            .unwrap_or("")
            .to_string();
        let org_q = query_of(&ctx.query, "org");
        if let Err(e) = auth::track_usage(&app.db, method, path, org_q, u, &day).await {
            eprintln!("{e}");
        }
    }
    Ok(out)
}

fn query_of<'a>(q: &'a [(String, String)], k: &str) -> Option<&'a str> {
    q.iter().find(|(n, _)| n == k).map(|(_, v)| v.as_str())
}

/// `{ file: { name, type, bytes } }` of a handler: `res.writeHead(200, { content-type, content-disposition, cache-control })` and
/// the bytes, no security headers, no gzip. The bytes ride in `body` one char per byte ([`js::latin1`]); [`send`] undoes it.
pub(crate) fn file_reply(name: &str, content_type: &str, bytes: &[u8]) -> Reply {
    Reply {
        status: 200,
        body: Some(js::latin1(bytes)),
        headers: vec![
            ("content-type", content_type.to_string()),
            (
                "content-disposition",
                format!("attachment; filename=\"{name}\""),
            ),
            ("cache-control", "no-store".into()),
        ],
    }
}

/// `send(res, status, data, headers)`: JSON, `no-store`, the security headers, gzip over 1024 UTF-16 units when accepted.
/// A reply whose headers carry `content-type` is raw (the route wrote its own headers, as `res.writeHead` in Node or the `out.html`
/// page): those headers only, no gzip.
/// A [`file_reply`] (Node's `out.file` branch) goes out as written instead.
fn send(app: &App, accept_encoding: &str, r: Reply) -> Response<Body> {
    let mut b = Response::builder()
        .status(StatusCode::from_u16(r.status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR));
    let stream = r
        .headers
        .iter()
        .find(|(n, _)| *n == crate::collab::STREAM_HEADER);
    if let Some(body) = stream.and_then(|(_, id)| crate::collab::take_body(id)) {
        for (k, v) in r
            .headers
            .into_iter()
            .filter(|(n, _)| *n != crate::collab::STREAM_HEADER)
        {
            b = b.header(k, v);
        }
        return b
            .body(body)
            .unwrap_or_else(|_| Response::new(Body::empty()));
    }
    if r.headers.iter().any(|(n, _)| *n == "content-disposition") {
        for (k, v) in r.headers {
            b = b.header(k, v);
        }
        let text = r.body.unwrap_or_default();
        let bytes: Vec<u8> = text
            .chars()
            .map(|c| u8::try_from(u32::from(c)).unwrap_or(b'?'))
            .collect();
        return b
            .body(Body::from(bytes))
            .unwrap_or_else(|_| Response::new(Body::empty()));
    }
    if r.headers.iter().any(|(k, _)| *k == "content-type") {
        for (k, v) in r.headers {
            b = b.header(k, v);
        }
        return b
            .body(Body::from(r.body.unwrap_or_default()))
            .unwrap_or_else(|_| Response::new(Body::from(r#"{"error":"Server error."}"#)));
    }
    if r.body.is_some() {
        b = b
            .header("content-type", "application/json; charset=utf-8")
            .header("cache-control", "no-store");
    }
    for (k, v) in hardening::security_headers(app.config.production) {
        b = b.header(k, v);
    }
    for (k, v) in r.headers {
        b = b.header(k, v);
    }
    let text = r.body.unwrap_or_default();
    let long = js::utf16_len(&text) > 1024;
    let mut bytes = text.into_bytes();
    if long && accepts_gzip(accept_encoding) {
        let mut gz = GzEncoder::new(Vec::new(), Compression::default());
        if let Ok(zipped) = gz.write_all(&bytes).and_then(|()| gz.finish()) {
            bytes = zipped;
            b = b
                .header("content-encoding", "gzip")
                .header("vary", "accept-encoding");
        }
    }
    b.body(Body::from(bytes)).unwrap_or_else(|_| {
        let mut fallback = Response::new(Body::from(r#"{"error":"Server error."}"#));
        *fallback.status_mut() = StatusCode::INTERNAL_SERVER_ERROR;
        fallback
    })
}

/// One request through the pipeline. `remote`: the socket address (`req.socket.remoteAddress`).
pub async fn handle(app: &App, req: Request<Body>, remote: Option<String>) -> Response<Body> {
    let accept = js::node_header(req.headers(), "accept-encoding").unwrap_or_default();
    let reply = match run(app, req, remote).await {
        Ok(r) => r,
        Err(Fail::Http { status, message }) => error(status, &message),
        Err(Fail::Refused { status, body }) => Reply {
            status,
            body: Some(body),
            headers: vec![],
        },
        Err(Fail::Internal(m)) => {
            eprintln!("{m}"); // details stay in the server log, never in the response
            error(500, "Server error.")
        }
    };
    send(app, &accept, reply)
}

async fn entry(
    State(app): State<Arc<App>>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    req: Request<Body>,
) -> Response<Body> {
    handle(&app, req, Some(addr.ip().to_string())).await
}

/// The axum service: every method and path goes through [`handle`] (serve it with `into_make_service_with_connect_info`).
pub fn router(app: Arc<App>) -> axum::Router {
    axum::Router::new().fallback(entry).with_state(app)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gzip_word_and_path_org() {
        assert!(accepts_gzip("gzip, deflate"));
        assert!(accepts_gzip("br;q=1, x-gzip"));
        assert!(!accepts_gzip("gzipped"));
        assert!(!accepts_gzip(""));
        assert_eq!(path_org("/api/orgs/12/members"), Some("12"));
        assert_eq!(path_org("/api/orgs/a_b-c"), Some("a_b-c"));
        assert_eq!(path_org("/api/orgs/"), None);
    }

    /// No slice-0 route answers more than 1024 characters, so the gzip rule of `send` is checked here, not in the parity gate.
    #[tokio::test]
    async fn send_gzips_over_1024_utf16_units() {
        use std::io::Read;
        let c = Config {
            port: 1,
            app_url: String::new(),
            production: false,
            trust_proxy: false,
            google: false,
            base_domain: String::new(),
            ..Config::default()
        };
        let app = App::new(
            c,
            BuildInfo {
                version: "v".into(),
                commit: "c".into(),
            },
            Db::open(":memory:").unwrap(),
        )
        .unwrap();
        let text = |n: usize, ch: &str| format!("\"{}\"", ch.repeat(n - 2));
        let reply = |body: String| Reply {
            status: 200,
            body: Some(body),
            headers: vec![],
        };
        let parts = |r: Response<Body>| {
            (
                r.headers().get("content-encoding").cloned(),
                r.headers().get("vary").cloned(),
                r,
            )
        };
        let (enc, _, _) = parts(send(&app, "gzip", reply(text(1024, "a"))));
        assert!(enc.is_none(), "1024 units stay plain");
        let (enc, _, _) = parts(send(&app, "deflate", reply(text(1025, "a"))));
        assert!(enc.is_none(), "no gzip without gzip in Accept-Encoding");
        let (enc, _, _) = parts(send(&app, "gzip", reply(text(600, "é"))));
        assert!(
            enc.is_none(),
            "600 units (1198 bytes) stay plain: the length is UTF-16, not bytes"
        );
        let long = text(1025, "a");
        let (enc, vary, r) = parts(send(&app, "br, gzip;q=0.5", reply(long.clone())));
        assert_eq!(
            (
                enc.as_ref().map(|v| v.as_bytes()),
                vary.as_ref().map(|v| v.as_bytes())
            ),
            (Some(&b"gzip"[..]), Some(&b"accept-encoding"[..]))
        );
        let zipped = r.into_body().collect().await.unwrap().to_bytes();
        let mut out = String::new();
        flate2::read::GzDecoder::new(&zipped[..])
            .read_to_string(&mut out)
            .unwrap();
        assert_eq!(out, long);
    }
}
