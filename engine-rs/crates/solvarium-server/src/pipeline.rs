//! Port of the request handler of `server/index.mjs` (`createApp(...)` -> `handler(req, res)`) with its helpers `send`, `bodyOf` and
//! `secureFor`. Steps, in Node's order: path (`new URL(req.url, 'http://x').pathname`); per-address rate limit (not /health; 429 with
//! `retryAfter` and `retry-after`); route match (404 `Not found.`, 405 `Method not allowed.`); tenant host (404 `Workspace not found.`,
//! 404 `Organisation not found.`); CSRF (403); per-e-mail limit of the auth routes (the body is read here, 429 in minutes); the Secure
//! cookie flag; session and user (401 `Sign in first.`); body (8 MiB, 413 `Request too large.`; 400 `Body must be JSON.`; `{}` for GET or
//! an empty body); the handler; 200 through `send` (JSON, `no-store`, security headers, gzip over 1024 UTF-16 units when the client
//! accepts it). An `HttpError` answers its status and `{ error, ...extra }`; anything else 500 `Server error.` (details in the log only).
//! A route Node has and Rust does not answers 501 `Not ported to Rust yet.` at the handler step.
//! Inert in slice 0 (they need data of later slices): the user lookup ([`session::user_for`] answers none, auth slice); the post-handler
//! hooks `webhooks.around`, the `ORG_WRITE` change event and `usage.track` (no ported route writes an organisation or has a user);
//! streamed, HTML and file replies (no ported route makes one). The tenant host and the per-e-mail limit run in full.
//! Known differences (JSON bodies Node accepts and serde_json refuses with 400): a lone UTF-16 surrogate escape, a number beyond f64,
//! nesting deeper than 128.

use crate::config::{BuildInfo, Config};
use crate::db::Db;
use crate::hardening::{self, Limiter, Rules};
use crate::routes::{self, Port, Route};
use crate::session::{self, User};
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
    /// `Date.now()`; tests replace it.
    pub clock: fn() -> i64,
}

impl App {
    /// Compiles the route table and the rules; an error names a pattern the regex engine refuses.
    pub fn new(config: Config, build: BuildInfo, db: Db) -> Result<App, regex::Error> {
        Ok(App {
            config,
            build,
            db,
            routes: routes::compile()?,
            rules: Rules::compile()?,
            limiter: Limiter::default(),
            clock: migrate::now_ms,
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
}

/// A refusal (`HttpError`) or a failure (anything else: 500).
#[derive(Debug)]
enum Fail {
    Http { status: u16, message: String },
    Internal(String),
}

fn http(status: u16, message: &str) -> Fail {
    Fail::Http {
        status,
        message: message.to_string(),
    }
}

/// A JSON answer before `send` (status, body text, extra headers).
struct Reply {
    status: u16,
    body: String,
    headers: Vec<(&'static str, String)>,
}

fn error(status: u16, message: &str) -> Reply {
    Reply {
        status,
        body: js::object(vec![("error".into(), json!(message))]),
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
    let Some(mut body) = body else {
        return Ok(json!({}));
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
        return Ok(json!({}));
    }
    serde_json::from_str(&String::from_utf8_lossy(&buf))
        .map_err(|_| http(400, "Body must be JSON."))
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
                body,
                headers: vec![("retry-after", wait.to_string())],
            });
        }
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
                body,
                headers: vec![("retry-after", wait.to_string())],
            });
        }
        body0 = Some(b);
    }

    let secure_cookie = secure_for(headers, &app.config);
    let malformed = |e: js::UriError| Fail::Internal(format!("{e} (sm_session cookie)"));
    let user = if route.signed_in {
        let s = session::session_of(headers).map_err(malformed)?;
        session::user_for(&app.db, s.as_deref())
            .await
            .map_err(|e| Fail::Internal(e.to_string()))?
    } else {
        None
    };
    if route.signed_in && user.is_none() {
        return Ok(error(401, "Sign in first."));
    }
    let body = match body0.filter(js::truthy) {
        Some(b) => b,
        None if method == "GET" || stream.0.is_none() => json!({}),
        None => body_of(stream.0.take()).await?,
    };
    let ctx = Ctx {
        body,
        user,
        session: session::session_of(headers).map_err(malformed)?,
        tenant: tenant_id,
        secure_cookie,
    };
    let Some(port) = route.port else {
        return Err(http(501, NOT_PORTED));
    };
    let out = answer(app, port, &ctx);
    // webhooks.around, the ORG_WRITE change event and usage.track wrap here once a ported route writes an organisation or has a user
    Ok(Reply {
        status: 200,
        body: out,
        headers: vec![],
    })
}

/// The ported handlers.
fn answer(app: &App, port: Port, _ctx: &Ctx) -> String {
    match port {
        Port::Health => js::object(vec![
            ("ok".into(), json!(true)),
            ("version".into(), json!(app.build.version)),
            ("commit".into(), json!(app.build.commit)),
        ]),
        Port::AuthConfig => js::object(vec![("google".into(), json!(app.config.google))]),
    }
}

/// `send(res, status, data, headers)`: JSON, `no-store`, the security headers, gzip over 1024 UTF-16 units when accepted.
fn send(app: &App, accept_encoding: &str, r: Reply) -> Response<Body> {
    let mut b = Response::builder()
        .status(StatusCode::from_u16(r.status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR))
        .header("content-type", "application/json; charset=utf-8")
        .header("cache-control", "no-store");
    for (k, v) in hardening::security_headers(app.config.production) {
        b = b.header(k, v);
    }
    for (k, v) in r.headers {
        b = b.header(k, v);
    }
    let long = js::utf16_len(&r.body) > 1024;
    let mut bytes = r.body.into_bytes();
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
            body,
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
