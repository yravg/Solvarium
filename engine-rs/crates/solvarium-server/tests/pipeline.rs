//! The pipeline of `server/index.mjs` end to end, in process: each answer below is what Node gives for the same request (checked
//! against the live Node server by `app/scripts/test-server-rs.mjs`; here the expected bodies are written out by hand).
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "test helpers fail the test"
)]

use axum::body::Body;
use axum::http::{Request, Response};
use http_body_util::BodyExt;
use solvarium_server::config::{BuildInfo, Config};
use solvarium_server::db::{Db, SqlValue};
use solvarium_server::pipeline::{App, MAX_BODY, handle};
use solvarium_server::{config, migrate};
use std::path::Path;

fn cfg() -> Config {
    Config {
        port: 33034,
        app_url: "http://localhost:33033".into(),
        production: false,
        trust_proxy: true,
        google: false,
        base_domain: "solvarium.test".into(),
        brand: "Solvarium".into(),
        ..Config::default()
    }
}

async fn app_with(c: Config) -> App {
    let db = Db::open(":memory:").expect("open");
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..");
    migrate::migrate(&db, &config::migrations_dir(&root))
        .await
        .expect("migrate");
    let build = BuildInfo {
        version: "1.2.3".into(),
        commit: "abcdef0".into(),
    };
    let mut app = App::new(c, build, db).expect("app");
    app.clock = || 1_000_000;
    app
}

struct Got {
    status: u16,
    headers: Vec<(String, String)>,
    body: String,
}

impl Got {
    fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .iter()
            .find(|(k, _)| k == name)
            .map(|(_, v)| v.as_str())
    }
}

async fn got(r: Response<Body>) -> Got {
    let status = r.status().as_u16();
    let headers = r
        .headers()
        .iter()
        .map(|(k, v)| (k.to_string(), v.to_str().unwrap_or("").to_string()))
        .collect();
    let bytes = r.into_body().collect().await.expect("body").to_bytes();
    Got {
        status,
        headers,
        body: String::from_utf8_lossy(&bytes).into_owned(),
    }
}

async fn call(app: &App, method: &str, path: &str, headers: &[(&str, &str)], body: Vec<u8>) -> Got {
    let mut b = Request::builder().method(method).uri(path);
    for (k, v) in headers {
        b = b.header(*k, *v);
    }
    if !body.is_empty() {
        b = b.header("content-length", body.len()); // as a client on the wire sends it
    }
    got(handle(
        app,
        b.body(Body::from(body)).expect("request"),
        Some("::ffff:127.0.0.1".into()),
    )
    .await)
    .await
}

#[tokio::test]
async fn health_and_auth_config_byte_equal() {
    let app = app_with(cfg()).await;
    let h = call(&app, "GET", "/health", &[], vec![]).await;
    assert_eq!(
        (h.status, h.body.as_str()),
        (200, r#"{"ok":true,"version":"1.2.3","commit":"abcdef0"}"#)
    );
    let names: Vec<&str> = h.headers.iter().map(|(k, _)| k.as_str()).collect();
    assert_eq!(
        names,
        [
            "content-type",
            "cache-control",
            "x-content-type-options",
            "x-frame-options",
            "referrer-policy",
            "cross-origin-resource-policy",
            "permissions-policy"
        ]
    );
    assert_eq!(
        h.header("content-type"),
        Some("application/json; charset=utf-8")
    );
    assert_eq!(h.header("cache-control"), Some("no-store"));
    assert_eq!(
        call(&app, "GET", "/health?x=1", &[], vec![]).await.status,
        200
    );
    assert_eq!(
        call(&app, "GET", "/health/../health", &[], vec![])
            .await
            .status,
        200
    );
    let c = call(&app, "GET", "/api/auth/config", &[], vec![]).await;
    assert_eq!(c.body, r#"{"google":false,"mail":false}"#);
    let google = app_with(Config {
        google: true,
        production: true,
        ..cfg()
    })
    .await;
    let g = call(&google, "GET", "/api/auth/config", &[], vec![]).await;
    assert_eq!(g.body, r#"{"google":true,"mail":false}"#);
    assert_eq!(
        g.header("strict-transport-security"),
        Some("max-age=31536000; includeSubDomains")
    );
}

#[tokio::test]
async fn record_revision_advances_under_a_fixed_clock() {
    let app = app_with(cfg()).await;
    let signup = call(
        &app,
        "POST",
        "/api/auth/signup",
        &[("content-type", "application/json")],
        br#"{"email":"planner@example.test","password":"example-password-2026","orgName":"Example","name":"Planner"}"#.to_vec(),
    )
    .await;
    assert_eq!(signup.status, 200);
    let cookie = signup
        .header("set-cookie")
        .expect("session cookie")
        .split(';')
        .next()
        .expect("cookie value");
    let headers = [("cookie", cookie), ("content-type", "application/json")];
    let route = "/api/orgs/1/records/session/all";
    let first = call(
        &app,
        "PUT",
        route,
        &headers,
        br#"{"data":{"name":"Dig","dur":8}}"#.to_vec(),
    )
    .await;
    assert_eq!(first.status, 200);
    let first: serde_json::Value = serde_json::from_str(&first.body).expect("saved record");
    let revision = &first["updatedAt"];
    let update = |data: serde_json::Value| {
        serde_json::json!({ "data": data, "base": revision })
            .to_string()
            .into_bytes()
    };
    let second = call(
        &app,
        "PUT",
        route,
        &headers,
        update(serde_json::json!({ "name": "Excavate", "dur": 8 })),
    )
    .await;
    assert_eq!(second.status, 200);
    let second: serde_json::Value = serde_json::from_str(&second.body).expect("saved record");
    assert!(second["updatedAt"].as_str() > revision.as_str());
    let stale = call(
        &app,
        "PUT",
        route,
        &headers,
        update(serde_json::json!({ "name": "Dig", "dur": 9 })),
    )
    .await;
    assert_eq!(stale.status, 409);
    let stale: serde_json::Value = serde_json::from_str(&stale.body).expect("conflict response");
    assert_eq!(stale["current"], second);
}

#[tokio::test]
async fn private_demo_probe_requires_a_signed_in_session() {
    let app = app_with(cfg()).await;
    let list = "/api/store/private-demos";
    let file = "/api/store/private-demos?folder=Example&file=sample.sprj";
    let optional = ("x-solv-optional-auth", "1");
    assert_eq!(
        call(&app, "GET", list, &[optional], vec![]).await.status,
        404
    );

    let signup = call(
        &app,
        "POST",
        "/api/auth/signup",
        &[("content-type", "application/json")],
        br#"{"email":"reader@example.test","password":"example-password-2026","orgName":"Example","name":"Reader"}"#.to_vec(),
    )
    .await;
    assert_eq!(signup.status, 200);
    let cookie = signup
        .header("set-cookie")
        .expect("session cookie")
        .split(';')
        .next()
        .expect("cookie value");
    let session = ("cookie", cookie);
    assert_eq!(
        call(&app, "GET", list, &[session], vec![]).await.status,
        404
    );
    let probe = call(&app, "GET", list, &[session, optional], vec![]).await;
    assert_eq!((probe.status, probe.body.as_str()), (200, "[]"));
    assert_eq!(
        call(&app, "GET", file, &[session, optional], vec![])
            .await
            .status,
        404
    );
}

#[tokio::test]
async fn not_found_method_not_allowed_sign_in_first() {
    let app = app_with(cfg()).await;
    let cases: [(&str, &str, u16, &str); 7] = [
        ("GET", "/nope", 404, r#"{"error":"Not found."}"#),
        ("GET", "//health", 404, r#"{"error":"Not found."}"#),
        (
            "GET",
            "/api/auth/%63onfig",
            404,
            r#"{"error":"Not found."}"#,
        ),
        (
            "DELETE",
            "/health",
            405,
            r#"{"error":"Method not allowed."}"#,
        ),
        (
            "POST",
            "/api/auth/config",
            405,
            r#"{"error":"Method not allowed."}"#,
        ),
        ("GET", "/api/auth/me", 401, r#"{"error":"Sign in first."}"#),
        ("POST", "/api/auth/signout", 200, r#"{"signedOut":true}"#),
    ];
    for (m, p, status, body) in cases {
        let g = call(&app, m, p, &[], vec![]).await;
        assert_eq!((g.status, g.body.as_str()), (status, body), "{m} {p}");
    }
    assert_eq!(call(&app, "HEAD", "/health", &[], vec![]).await.status, 405);
    let bearer = call(
        &app,
        "GET",
        "/api/auth/me",
        &[("authorization", "Bearer nope")],
        vec![],
    )
    .await;
    assert_eq!(bearer.status, 401);
    let opt_me = call(
        &app,
        "GET",
        "/api/auth/me",
        &[("x-solv-optional-auth", "1")],
        vec![],
    )
    .await;
    assert_eq!(
        (opt_me.status, opt_me.body.as_str()),
        (200, r#"{"signedIn":false,"user":null,"orgs":[]}"#)
    );
    let cli = call(&app, "GET", "/api/agents/cli", &[], vec![]).await;
    assert_eq!(cli.status, 501);
    assert!(cli.body.contains(r#""error":"local_only""#));
}

#[tokio::test]
async fn body_limits_json_and_malformed_cookie() {
    let app = app_with(cfg()).await;
    let json = [("content-type", "application/json")];
    let bad = call(&app, "POST", "/api/auth/signout", &json, b"{bad".to_vec()).await;
    assert_eq!(
        (bad.status, bad.body.as_str()),
        (400, r#"{"error":"Body must be JSON."}"#)
    );
    let at_limit = call(
        &app,
        "POST",
        "/api/auth/signout",
        &json,
        vec![b' '; MAX_BODY],
    )
    .await;
    assert_eq!(
        at_limit.status, 400,
        "8 MiB of spaces is not JSON but not too large"
    );
    let over = call(
        &app,
        "POST",
        "/api/auth/signout",
        &json,
        vec![b' '; MAX_BODY + 1],
    )
    .await;
    assert_eq!(
        (over.status, over.body.as_str()),
        (413, r#"{"error":"Request too large."}"#)
    );
    let get_big = call(&app, "GET", "/health", &[], vec![b'x'; MAX_BODY + 1]).await;
    assert_eq!(get_big.status, 200, "a GET body is never read");
    let signed_in_first = call(&app, "POST", "/api/orgs", &json, b"{bad".to_vec()).await;
    assert_eq!(signed_in_first.status, 401, "401 comes before the body");
    let broken = call(
        &app,
        "GET",
        "/health",
        &[("cookie", "sm_session=%")],
        vec![],
    )
    .await;
    assert_eq!(
        (broken.status, broken.body.as_str()),
        (500, r#"{"error":"Server error."}"#)
    );
    let lossy = call(
        &app,
        "POST",
        "/api/auth/signout",
        &json,
        b"{\"a\":\"\xff\"}".to_vec(),
    )
    .await;
    assert_eq!(
        lossy.status, 200,
        "broken UTF-8 reads as U+FFFD, the JSON parses"
    );
}

#[tokio::test]
async fn csrf_refusals() {
    let app = app_with(cfg()).await;
    let cookie = ("cookie", "sm_session=abc");
    let text = call(
        &app,
        "POST",
        "/api/auth/signout",
        &[cookie, ("content-type", "text/plain")],
        b"x".to_vec(),
    )
    .await;
    assert_eq!(
        (text.status, text.body.as_str()),
        (
            403,
            r#"{"error":"Send the request body as application/json."}"#
        )
    );
    let evil = [
        cookie,
        ("origin", "https://evil.example"),
        ("host", "localhost:1"),
        ("content-type", "application/json"),
    ];
    let e = call(&app, "POST", "/api/auth/signout", &evil, b"{}".to_vec()).await;
    assert_eq!(
        (e.status, e.body.as_str()),
        (403, r#"{"error":"Cross-site request refused."}"#)
    );
    let same = [
        cookie,
        ("origin", "http://localhost:1"),
        ("host", "localhost:1"),
        ("content-type", "application/json"),
    ];
    assert_eq!(
        call(&app, "POST", "/api/orgs", &same, b"{}".to_vec())
            .await
            .status,
        401
    );
}

#[tokio::test]
async fn address_and_email_rate_limits() {
    let app = app_with(cfg()).await;
    let h = [
        ("content-type", "application/json"),
        ("x-forwarded-for", "9.9.9.9, 10.0.0.1"),
    ];
    for _ in 0..10 {
        assert_eq!(
            call(&app, "POST", "/api/auth/signin", &h, b"{bad".to_vec())
                .await
                .status,
            400
        );
    }
    let r = call(&app, "POST", "/api/auth/signin", &h, b"{bad".to_vec()).await;
    assert_eq!(
        (r.status, r.body.as_str()),
        (
            429,
            r#"{"error":"Too many requests. Try again in 60 s.","retryAfter":60}"#
        )
    );
    assert_eq!(r.header("retry-after"), Some("60"));
    let other = [
        ("content-type", "application/json"),
        ("x-forwarded-for", "10.0.0.2"),
    ];
    assert_eq!(
        call(&app, "POST", "/api/auth/signin", &other, b"{bad".to_vec())
            .await
            .status,
        400,
        "another address"
    );

    let body = br#"{"email":"  Limit@Solvarium.TEST "}"#.to_vec();
    for i in 0..5 {
        let xff = format!("10.1.0.{i}");
        let g = call(
            &app,
            "POST",
            "/api/auth/link",
            &[
                ("content-type", "application/json"),
                ("x-forwarded-for", &xff),
            ],
            body.clone(),
        )
        .await;
        assert_eq!((g.status, g.body.as_str()), (200, r#"{"sent":true}"#));
    }
    let lower = br#"{"email":"limit@solvarium.test"}"#.to_vec();
    let g = call(
        &app,
        "POST",
        "/api/auth/link",
        &[
            ("content-type", "application/json"),
            ("x-forwarded-for", "10.1.1.1"),
        ],
        lower,
    )
    .await;
    assert_eq!(
        (g.status, g.body.as_str()),
        (
            429,
            r#"{"error":"Too many attempts. Try again in 15 min.","retryAfter":900}"#
        )
    );
    let null = call(
        &app,
        "POST",
        "/api/auth/link",
        &[
            ("content-type", "application/json"),
            ("x-forwarded-for", "10.1.1.2"),
        ],
        b"null".to_vec(),
    )
    .await;
    assert_eq!(null.status, 500, "null.email throws in Node");
}

#[tokio::test]
async fn tenant_host() {
    let app = app_with(cfg()).await;
    let row = vec![SqlValue::Text("2026-01-01T00:00:00.000Z".into())];
    app.db.run("INSERT INTO accounts (id, name, created_at, subdomain) VALUES (7, 'Tenant', ?, 'acme')", row).await.expect("insert");
    let acme = [("host", "acme.solvarium.test:33034")];
    let other = call(&app, "GET", "/api/orgs/8/members", &acme, vec![]).await;
    assert_eq!(
        (other.status, other.body.as_str()),
        (404, r#"{"error":"Organisation not found."}"#)
    );
    assert_eq!(
        call(&app, "GET", "/api/orgs/7/members", &acme, vec![])
            .await
            .status,
        401
    );
    assert_eq!(
        call(&app, "GET", "/api/ai/usage?org=8", &acme, vec![])
            .await
            .status,
        404
    );
    assert_eq!(
        call(&app, "GET", "/api/auth/config", &acme, vec![])
            .await
            .status,
        200
    );
    let nope = call(
        &app,
        "GET",
        "/api/auth/config",
        &[("host", "nope.solvarium.test")],
        vec![],
    )
    .await;
    assert_eq!(
        (nope.status, nope.body.as_str()),
        (404, r#"{"error":"Workspace not found."}"#)
    );
    assert_eq!(
        call(
            &app,
            "GET",
            "/health",
            &[("host", "nope.solvarium.test")],
            vec![]
        )
        .await
        .status,
        200
    );
    assert_eq!(
        call(
            &app,
            "GET",
            "/api/auth/config",
            &[("host", "www.solvarium.test")],
            vec![]
        )
        .await
        .status,
        200
    );
}
