//! Rust's side of the slice-6 fixture `app/scripts/server-rs/sso-webhooks.json`. Node refuses http and private identity-provider and
//! webhook hosts when started from env, so the parity gate runs Node's own code in-process against a local fake and checks it
//! against the file; this test does the same through `pipeline::handle` (`sso::allow_http` and `sso::test_fetch_base` are Node's
//! `allowHttp` / `fetchImpl` options, `publicapi::test_net` its `lookup` / `fetchImpl` / `retryMs`): the settings, test and start
//! answers with the discovery requests, each OIDC callback (status, body, Set-Cookie shape, every provider request on the wire), each
//! webhook delivery (every try on the wire with its HMAC signature, the last status of each hook) and the rows left behind.
//! Run by `node scripts/test-server-rs.mjs` and by `cargo test`.

#![allow(
    clippy::expect_used,
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    reason = "test helpers fail the test"
)]

use axum::body::Body;
use axum::http::{Request, Response};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use solvarium_server::config::{self, BuildInfo, Config};
use solvarium_server::db::{Db, DbError, SqlValue};
use solvarium_server::jsvalue::{self, JsValue};
use solvarium_server::pipeline::{self, App};
use solvarium_server::publicapi::{self, TestNet};
use solvarium_server::{crypto, migrate, sso};
use std::collections::VecDeque;
use std::net::IpAddr;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

const NOW: i64 = 1_767_225_600_000;

fn fixed() -> i64 {
    NOW
}

fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

fn fixture_text() -> String {
    std::fs::read_to_string(root().join("app/scripts/server-rs/sso-webhooks.json")).unwrap()
}

fn fixture() -> Value {
    serde_json::from_str(&fixture_text()).unwrap()
}

/// The request bodies of the hook cases as `JSON.stringify` writes them (serde_json would sort the keys).
fn hook_bodies() -> Vec<String> {
    let fx = jsvalue::parse(&fixture_text()).unwrap();
    fx.get("hookCases")
        .and_then(JsValue::as_arr)
        .unwrap()
        .iter()
        .map(|c| c.get("body").unwrap().stringify())
        .collect()
}

/// What the fake answers: the hook path from a queue, the token endpoint as set, the JWKS and the discovery document.
struct Answers {
    queue: VecDeque<u16>,
    token: (u16, String),
    jwks: String,
    disco: String,
}

struct Fake {
    base: String,
    seen: Arc<Mutex<Vec<Value>>>,
    answers: Arc<Mutex<Answers>>,
}

impl Fake {
    async fn start(answers: Answers) -> Fake {
        let l = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", l.local_addr().unwrap());
        let seen = Arc::new(Mutex::new(Vec::new()));
        let answers = Arc::new(Mutex::new(answers));
        let (s, a) = (seen.clone(), answers.clone());
        tokio::spawn(async move {
            loop {
                let Ok((mut sock, _)) = l.accept().await else {
                    return;
                };
                let (s, a) = (s.clone(), a.clone());
                tokio::spawn(async move {
                    let mut buf = Vec::new();
                    let mut chunk = [0u8; 4096];
                    let he = loop {
                        if let Some(p) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                            break p;
                        }
                        let n = sock.read(&mut chunk).await.unwrap_or(0);
                        if n == 0 {
                            return;
                        }
                        buf.extend_from_slice(&chunk[..n]);
                    };
                    let head = String::from_utf8_lossy(&buf[..he]).to_string();
                    let mut lines = head.split("\r\n");
                    let start: Vec<String> = lines
                        .next()
                        .unwrap_or("")
                        .split(' ')
                        .map(String::from)
                        .collect();
                    let headers: Vec<(String, String)> = lines
                        .filter_map(|l| l.split_once(':'))
                        .map(|(k, v)| {
                            (
                                k.to_string(),
                                if k == "host" {
                                    "<host>".to_string()
                                } else {
                                    v.trim().to_string()
                                },
                            )
                        })
                        .collect();
                    let len: usize = headers
                        .iter()
                        .find(|(k, _)| k.eq_ignore_ascii_case("content-length"))
                        .and_then(|(_, v)| v.parse().ok())
                        .unwrap_or(0);
                    let mut body = buf[he + 4..].to_vec();
                    while body.len() < len {
                        let n = sock.read(&mut chunk).await.unwrap_or(0);
                        if n == 0 {
                            break;
                        }
                        body.extend_from_slice(&chunk[..n]);
                    }
                    let path = start.get(1).cloned().unwrap_or_default();
                    s.lock().unwrap().push(json!({
                        "method": start.first().cloned().unwrap_or_default(),
                        "path": path,
                        "headers": headers.iter().map(|(k, v)| json!([k, v])).collect::<Vec<_>>(),
                        "body": String::from_utf8_lossy(&body),
                    }));
                    let (status, text) = {
                        let mut a = a.lock().unwrap();
                        match path.as_str() {
                            "/in" => (a.queue.pop_front().unwrap_or(200), "{}".to_string()),
                            "/token" => a.token.clone(),
                            "/jwks" => (200, a.jwks.clone()),
                            _ => (200, a.disco.clone()),
                        }
                    };
                    let loc = if status == 302 {
                        "location: /elsewhere\r\n"
                    } else {
                        ""
                    };
                    let res = format!(
                        "HTTP/1.1 {status} X\r\ncontent-type: application/json\r\nconnection: close\r\n{loc}content-length: {}\r\n\r\n{text}",
                        text.len()
                    );
                    let _sent = sock.write_all(res.as_bytes()).await;
                    let _closed = sock.shutdown().await;
                });
            }
        });
        Fake {
            base,
            seen,
            answers,
        }
    }
    fn take(&self) -> Vec<Value> {
        std::mem::take(&mut *self.seen.lock().unwrap())
    }
    fn count(&self) -> usize {
        self.seen.lock().unwrap().len()
    }
}

fn resolve(host: &str) -> Option<Vec<IpAddr>> {
    match host {
        "hooks.fixture.test" => Some(vec!["93.184.216.34".parse().unwrap()]),
        "private.fixture.test" => Some(vec!["10.0.0.1".parse().unwrap()]),
        _ => None,
    }
}

struct Got {
    status: u16,
    cookies: Vec<String>,
    body: String,
}

async fn got(r: Response<Body>) -> Got {
    let status = r.status().as_u16();
    let cookies = r
        .headers()
        .get_all("set-cookie")
        .iter()
        .map(|v| v.to_str().unwrap().to_string())
        .collect();
    let bytes = r.into_body().collect().await.unwrap().to_bytes();
    Got {
        status,
        cookies,
        body: String::from_utf8_lossy(&bytes).into_owned(),
    }
}

async fn send(
    app: &App,
    method: &str,
    path: &str,
    cookie: &str,
    body: Option<&Value>,
    n: usize,
) -> Got {
    send_text(app, method, path, cookie, body.map(Value::to_string), n).await
}

async fn send_text(
    app: &App,
    method: &str,
    path: &str,
    cookie: &str,
    body: Option<String>,
    n: usize,
) -> Got {
    let mut b = Request::builder()
        .method(method)
        .uri(path)
        .header("host", "127.0.0.1");
    if !cookie.is_empty() {
        b = b.header("cookie", cookie);
    }
    let req = match body {
        Some(t) => b
            .header("content-type", "application/json")
            .header("content-length", t.len())
            .body(Body::from(t))
            .unwrap(),
        None => b.body(Body::empty()).unwrap(),
    };
    got(pipeline::handle(app, req, Some(format!("10.8.0.{n}"))).await).await
}

/// The gate's `cookieShape`.
fn cookie_shape(list: &[String]) -> Vec<String> {
    let mut out: Vec<String> = list
        .iter()
        .map(|c| {
            let mut parts = c.split(';').map(str::trim);
            let nv = parts.next().unwrap_or("");
            let name = nv.split('=').next().unwrap_or("");
            let mut attrs: Vec<&str> = parts.collect();
            attrs.sort_unstable();
            let v = if nv.len() > name.len() + 1 { "<v>" } else { "" };
            format!("{name}={v}; {}", attrs.join("; "))
        })
        .collect();
    out.sort();
    out
}

/// The gate's `answer`: the body text with `user.id` masked, in JS key order.
fn masked(body: &str) -> String {
    match jsvalue::parse(body) {
        Ok(JsValue::Obj(mut o)) => {
            for (k, v) in &mut o {
                if let (true, JsValue::Obj(u)) = (k == "user", v) {
                    for (uk, uv) in u.iter_mut() {
                        if uk == "id" && uv.truthy() {
                            *uv = JsValue::Str("<id>".into());
                        }
                    }
                }
            }
            JsValue::Obj(o).stringify()
        }
        Ok(v) => v.stringify(),
        Err(_) => body.to_string(),
    }
}

async fn rows(db: &Db, sql: &'static str) -> Value {
    let list = db.call(move |t| t.all(sql, &[])).await.unwrap();
    serde_json::from_str(&JsValue::Arr(list.iter().map(JsValue::row).collect()).stringify())
        .unwrap()
}

fn event_of(v: &Value) -> String {
    v["headers"]
        .as_array()
        .unwrap()
        .iter()
        .find(|h| h[0] == "x-schedmate-event")
        .map(|h| h[1].as_str().unwrap().to_string())
        .unwrap_or_default()
}

/// Strips JSON ws-free `state=`, `nonce=`, `code_challenge=` values like the gate's regex.
fn mask_start(s: &str) -> String {
    let mut out = s.to_string();
    for k in ["state=", "nonce=", "code_challenge="] {
        let mut from = 0;
        while let Some(i) = out[from..].find(k).map(|i| i + from) {
            let pre_ok = i == 0
                || !out.as_bytes()[i - 1].is_ascii_alphanumeric() && out.as_bytes()[i - 1] != b'_';
            let v0 = i + k.len();
            let v1 = out[v0..]
                .find(|c: char| !(c.is_ascii_alphanumeric() || c == '_' || c == '-'))
                .map_or(out.len(), |e| e + v0);
            if pre_ok && v1 > v0 {
                out.replace_range(v0..v1, "<v>");
            }
            from = v0;
        }
    }
    out
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn sign_ins_and_deliveries_equal_the_fixture() {
    let fx = fixture();
    assert_eq!(fx["now"].as_i64(), Some(NOW), "the fixture's clock");
    let want = &fx["results"];
    let issuer = fx["issuer"].as_str().unwrap();
    let disco = json!({ "issuer": issuer, "authorization_endpoint": format!("{issuer}/auth"), "token_endpoint": format!("{issuer}/token"), "jwks_uri": format!("{issuer}/jwks") });
    // JSON.stringify order of the gate's discovery document
    let disco = format!(
        r#"{{"issuer":{},"authorization_endpoint":{},"token_endpoint":{},"jwks_uri":{}}}"#,
        disco["issuer"],
        disco["authorization_endpoint"],
        disco["token_endpoint"],
        disco["jwks_uri"]
    );
    let jwks = &fx["jwks"]["keys"][0];
    let jwks = format!(
        r#"{{"keys":[{{"kty":{},"kid":{},"alg":{},"use":{},"n":{},"e":{}}}]}}"#,
        jwks["kty"], jwks["kid"], jwks["alg"], jwks["use"], jwks["n"], jwks["e"]
    );
    let fake = Fake::start(Answers {
        queue: VecDeque::new(),
        token: (200, String::new()),
        jwks,
        disco,
    })
    .await;
    sso::allow_http(true);
    sso::test_fetch_base(issuer, &fake.base);
    publicapi::test_net(TestNet {
        resolve,
        rewrite: ("https://hooks.fixture.test".into(), fake.base.clone()),
        retry_ms: [0, 0, 0],
    });

    let db = Db::open(":memory:").unwrap();
    migrate::migrate(&db, &config::migrations_dir(&root()))
        .await
        .unwrap();
    let cfg = Config {
        app_url: fx["appUrl"].as_str().unwrap().into(),
        brand: "Solvarium".into(),
        ..Config::default()
    };
    let mut app = App::new(
        cfg,
        BuildInfo {
            version: "v".into(),
            commit: "c".into(),
        },
        db.clone(),
    )
    .unwrap();
    app.clock = fixed;
    let o = &fx["owner"];
    let su = send(&app, "POST", "/api/auth/signup", "", Some(&json!({ "email": o["email"], "password": o["password"], "orgName": o["orgName"], "name": o["name"] })), 1).await;
    assert_eq!(su.status, 200, "{}", su.body);
    let cookie = su
        .cookies
        .iter()
        .map(|c| c.split(';').next().unwrap())
        .collect::<Vec<_>>()
        .join("; ");
    let org = {
        let name = o["orgName"].as_str().unwrap().to_string();
        db.call(move |t| {
            t.get(
                "SELECT id FROM accounts WHERE name = ?",
                &[SqlValue::Text(name)],
            )
        })
        .await
        .unwrap()
        .unwrap()
        .text("id")
    };
    db.exec(fx["setup"].as_str().unwrap()).await.unwrap();

    let s = &fx["sso"];
    let redirect: String =
        url::form_urlencoded::byte_serialize(s["redirect"].as_str().unwrap().as_bytes()).collect();
    let settings = [
        (
            "set the SSO settings",
            "PUT",
            format!("/api/orgs/{org}/sso"),
            Some(
                json!({ "issuer": issuer, "clientId": s["clientId"], "clientSecret": s["clientSecret"], "domains": [s["domain"]], "defaultRole": "editor" }),
            ),
        ),
        (
            "test the stored issuer",
            "POST",
            format!("/api/orgs/{org}/sso/test"),
            Some(json!({})),
        ),
        (
            "start a sign-in",
            "GET",
            format!("/api/auth/sso/start?org={org}&redirect={redirect}"),
            None,
        ),
    ];
    for (i, (name, method, path, body)) in settings.iter().enumerate() {
        fake.take();
        let r = send(&app, method, path, &cookie, body.as_ref(), 10 + i).await;
        let mut b = masked(&r.body);
        if *method == "GET" {
            b = mask_start(&b);
        }
        let mine = json!({ "name": name, "status": r.status, "body": b, "hops": fake.take() });
        assert_eq!(mine, want["settings"][i], "settings: {name}");
    }

    for (i, c) in fx["ssoCases"].as_array().unwrap().iter().enumerate() {
        let (state, account) = (
            crypto::sha256_hex(c["state"].as_str().unwrap()),
            org.clone(),
        );
        let redirect = s["redirect"].as_str().unwrap().to_string();
        db.call(move |t| {
            t.run(
                "INSERT INTO sso_state (state, account_id, verifier, nonce, redirect, expires_at) VALUES (?, ?, 'ver-1', 'nonce-1', ?, '2999-01-01T00:00:00.000Z')",
                &[SqlValue::Text(state), SqlValue::Integer(account.parse().unwrap()), SqlValue::Text(redirect)],
            )?;
            Ok::<_, DbError>(())
        })
        .await
        .unwrap();
        let token = fx["tokens"][c["token"].as_str().unwrap()].as_str().unwrap();
        let body = format!(r#"{{"access_token":"at","token_type":"Bearer","id_token":"{token}"}}"#);
        fake.answers.lock().unwrap().token = (c["status"].as_u64().unwrap() as u16, body);
        fake.take();
        let r = send(
            &app,
            "POST",
            "/api/auth/sso/callback",
            "",
            Some(&json!({ "state": c["state"], "code": s["code"] })),
            20 + i,
        )
        .await;
        let mine = json!({ "name": c["name"], "status": r.status, "body": masked(&r.body), "cookies": cookie_shape(&r.cookies), "hops": fake.take() });
        assert_eq!(mine, want["callbacks"][i], "callback: {}", c["name"]);
    }

    let bodies = hook_bodies();
    for (i, c) in fx["hookCases"].as_array().unwrap().iter().enumerate() {
        db.exec("UPDATE webhooks SET last_status = NULL, last_at = NULL")
            .await
            .unwrap();
        fake.take();
        fake.answers.lock().unwrap().queue = c["answers"]
            .as_array()
            .unwrap()
            .iter()
            .map(|a| a.as_u64().unwrap() as u16)
            .collect();
        let path = c["path"].as_str().unwrap().replace("{org}", &org);
        let r = send_text(
            &app,
            c["method"].as_str().unwrap(),
            &path,
            &cookie,
            Some(bodies[i].clone()),
            40 + i,
        )
        .await;
        let tries = c["tries"].as_u64().unwrap() as usize;
        let open_ok = if c["method"] == "POST" { 1 } else { 0 };
        for _ in 0..200 {
            let left = db
                .call(|t| {
                    t.get(
                        "SELECT COUNT(*) AS n FROM webhooks WHERE last_status IS NULL",
                        &[],
                    )
                })
                .await
                .unwrap()
                .and_then(|r| r.get("n").and_then(SqlValue::as_i64))
                .unwrap_or(0);
            if fake.count() >= tries && left <= open_ok {
                break;
            }
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
        let mut seen = fake.take();
        seen.sort_by_key(event_of);
        let hooks = rows(
            &db,
            "SELECT id, url, last_status, last_at FROM webhooks ORDER BY id",
        )
        .await;
        let mine = json!({ "name": c["name"], "status": r.status, "tries": seen, "hooks": hooks });
        assert_eq!(mine, want["deliveries"][i], "delivery: {}", c["name"]);
    }

    let mine = json!({
        "users": rows(&db, "SELECT email, name FROM users ORDER BY email").await,
        "members": rows(&db, "SELECT u.email, m.role FROM members m JOIN users u ON u.id = m.user_id ORDER BY u.email").await,
        "sessions": rows(&db, "SELECT u.email, COUNT(*) AS n FROM sessions s JOIN users u ON u.id = s.user_id GROUP BY u.email ORDER BY u.email").await,
        "sso": rows(&db, "SELECT issuer, client_id, client_secret, domains, default_role, enabled, updated_at FROM sso_config").await,
        "state": rows(&db, "SELECT COUNT(*) AS n FROM sso_state").await,
        "audit": rows(&db, "SELECT action, subject, result, message, detail, at FROM audit_log ORDER BY id").await,
    });
    assert_eq!(mine, want["rows"], "the rows left behind");
}
