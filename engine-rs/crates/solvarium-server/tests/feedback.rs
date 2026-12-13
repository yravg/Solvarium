//! The feedback inbox (F204, `src/feedback.rs`) end to end through `pipeline::handle`: send, who reads, status, export, the hourly
//! limit, tenant isolation. Expected answers are written out by hand; the Node twin (`server/feedback.mjs`) gets the same steps in
//! `app/scripts/server-rs/13-feedback.mjs`.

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
use solvarium_server::db::{Db, SqlValue};
use solvarium_server::migrate;
use solvarium_server::pipeline::{self, App};
use std::path::Path;

struct Got {
    status: u16,
    headers: Vec<(String, String)>,
    body: String,
}

impl Got {
    fn json(&self) -> Value {
        serde_json::from_str(&self.body).unwrap_or(Value::Null)
    }
    fn header(&self, name: &str) -> &str {
        self.headers
            .iter()
            .find(|(k, _)| k == name)
            .map_or("", |(_, v)| v.as_str())
    }
}

async fn got(r: Response<Body>) -> Got {
    let status = r.status().as_u16();
    let headers = r
        .headers()
        .iter()
        .map(|(k, v)| (k.to_string(), v.to_str().unwrap_or("").to_string()))
        .collect();
    let bytes = r.into_body().collect().await.unwrap().to_bytes();
    Got {
        status,
        headers,
        body: String::from_utf8_lossy(&bytes).into_owned(),
    }
}

async fn send(app: &App, method: &str, path: &str, cookie: &str, body: Option<Value>) -> Got {
    let mut b = Request::builder()
        .method(method)
        .uri(path)
        .header("host", "127.0.0.1");
    if !cookie.is_empty() {
        b = b.header("cookie", cookie);
    }
    let req = match body {
        Some(v) => {
            let t = v.to_string();
            b.header("content-type", "application/json")
                .header("content-length", t.len())
                .body(Body::from(t))
                .unwrap()
        }
        None => b.body(Body::empty()).unwrap(),
    };
    got(pipeline::handle(app, req, Some("10.9.0.1".into())).await).await
}

async fn setup() -> (App, Db) {
    let db = Db::open(":memory:").unwrap();
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..");
    migrate::migrate(&db, &config::migrations_dir(&root))
        .await
        .unwrap();
    let cfg = Config {
        app_url: "http://localhost:33033".into(),
        brand: "Solvarium".into(),
        admins: vec!["admin@feedback.test".into()],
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
    app.clock = || 1_767_225_600_000;
    (app, db)
}

/// Sign up (one organisation each); returns the session cookie and the organisation id.
async fn sign_up(app: &App, db: &Db, who: &str) -> (String, String) {
    let email = format!("{who}@feedback.test");
    let su = send(
        app,
        "POST",
        "/api/auth/signup",
        "",
        Some(json!({ "email": email, "password": "feedback-pass-9x", "orgName": format!("Org {who}"), "name": who })),
    )
    .await;
    assert_eq!(su.status, 200, "{}", su.body);
    let cookie = su
        .headers
        .iter()
        .filter(|(k, _)| k == "set-cookie")
        .map(|(_, v)| v.split(';').next().unwrap().to_string())
        .collect::<Vec<_>>()
        .join("; ");
    let name = format!("Org {who}");
    let org = db
        .call(move |t| {
            t.get(
                "SELECT id FROM accounts WHERE name = ?",
                &[SqlValue::Text(name)],
            )
        })
        .await
        .unwrap()
        .unwrap()
        .text("id");
    (cookie, org)
}

#[tokio::test]
async fn send_read_status_export_and_isolation() {
    let (app, db) = setup().await;
    let (a, org_a) = sign_up(&app, &db, "owner").await;
    let (b, _org_b) = sign_up(&app, &db, "other").await;
    let (admin, _) = sign_up(&app, &db, "admin").await;

    // refusals at the trust boundary
    let r = send(
        &app,
        "POST",
        "/api/feedback",
        &a,
        Some(json!({ "text": "  " })),
    )
    .await;
    assert_eq!(
        (r.status, r.body.as_str()),
        (400, r#"{"error":"Write the note: 1 to 4000 characters."}"#)
    );
    let r = send(
        &app,
        "POST",
        "/api/feedback",
        "",
        Some(json!({ "text": "x" })),
    )
    .await;
    assert_eq!(r.status, 401);
    let r = send(
        &app,
        "POST",
        "/api/feedback",
        &b,
        Some(json!({ "text": "x", "orgId": org_a })),
    )
    .await;
    assert_eq!(
        (r.status, r.body.as_str()),
        (404, r#"{"error":"Not found."}"#),
        "a stranger cannot post into another organisation"
    );

    // a note with a pin, into the owner's organisation
    let r = send(
        &app,
        "POST",
        "/api/feedback",
        &a,
        Some(json!({ "text": "Total is off", "orgId": org_a, "screen": "F12", "url": "/?token=t1#r=12",
            "context": { "viewport": { "w": 1440, "h": 900 }, "theme": "light", "appVersion": "1.0.0", "lang": "en" },
            "pins": [{ "selector": "[data-testid=\"f12-total\"]", "intent": "wrong", "note": "should be 43", "screen": "F12" }] })),
    )
    .await;
    assert_eq!(r.status, 200, "{}", r.body);
    let sent = r.json();
    let id = sent["id"].as_str().unwrap().to_string();
    assert!(id.starts_with("FB-") && id.len() == 15, "{id}");
    assert_eq!(sent["orgId"].to_string(), org_a);
    assert_eq!(sent["status"], "open");
    // a note outside any organisation (only admins read it)
    let r = send(
        &app,
        "POST",
        "/api/feedback",
        &b,
        Some(json!({ "text": "Loose note" })),
    )
    .await;
    assert_eq!(r.json()["orgId"], Value::Null);

    // who reads
    let path = format!("/api/feedback?org={org_a}");
    let r = send(&app, "GET", &path, &a, None).await;
    assert_eq!(r.status, 200, "{}", r.body);
    let j = r.json();
    assert_eq!(
        (j["total"].as_i64(), j["page"].as_i64(), j["limit"].as_i64()),
        (Some(1), Some(1), Some(50))
    );
    let row = &j["rows"][0];
    assert_eq!(row["url"], "/#r=12", "the token pair is gone");
    assert_eq!(row["author"], "owner");
    assert_eq!(row["pins"][0]["n"], 1);
    assert_eq!(row["context"]["viewport"]["w"], 1440);
    assert_eq!(
        send(&app, "GET", &path, &b, None).await.status,
        404,
        "a non-member"
    );
    let r = send(&app, "GET", "/api/feedback", &a, None).await;
    assert_eq!(
        (r.status, r.body.as_str()),
        (
            403,
            r#"{"error":"Pick an organisation: only its owner reads its feedback."}"#
        )
    );
    let r = send(&app, "GET", "/api/feedback", &admin, None).await;
    assert_eq!(r.json()["total"], 2, "a server admin reads every note");
    let r = send(&app, "GET", "/api/feedback?org=abc", &a, None).await;
    assert_eq!(r.status, 400);
    let r = send(&app, "GET", &format!("{path}&status=closed"), &a, None).await;
    assert_eq!(
        (r.status, r.body.as_str()),
        (
            400,
            r#"{"error":"status must be open, in_progress, fixed or wont_fix."}"#
        )
    );

    // an editor of the organisation may send but not read
    let uid_b = db
        .call(|t| {
            t.get(
                "SELECT id FROM users WHERE email = 'other@feedback.test'",
                &[],
            )
        })
        .await
        .unwrap()
        .unwrap()
        .text("id");
    let (o, u) = (org_a.clone(), uid_b.clone());
    db.call(move |t| {
        t.run(
            "INSERT INTO members (account_id, user_id, role, created_at) VALUES (?, ?, 'editor', '2026-01-01T00:00:00.000Z')",
            &[SqlValue::Integer(o.parse().unwrap()), SqlValue::Text(u)],
        )
    })
    .await
    .unwrap();
    let r = send(&app, "GET", &path, &b, None).await;
    assert_eq!(
        (r.status, r.body.as_str()),
        (
            403,
            r#"{"error":"Only the organisation owner reads feedback."}"#
        )
    );
    let patch = format!("/api/feedback/{id}");
    assert_eq!(
        send(&app, "PATCH", &patch, &b, Some(json!({ "status": "done" })))
            .await
            .status,
        403
    );

    // status
    let r = send(
        &app,
        "PATCH",
        &patch,
        &a,
        Some(json!({ "status": "closed" })),
    )
    .await;
    assert_eq!(r.status, 400);
    // EXT-009: a bad commit is refused; the shared names go in and come out, the stored value stays the old one
    let r = send(
        &app,
        "PATCH",
        &patch,
        &a,
        Some(json!({ "status": "fixed", "commit": "xyz" })),
    )
    .await;
    assert_eq!(r.status, 400);
    let r = send(
        &app,
        "PATCH",
        &patch,
        &a,
        Some(json!({ "status": "fixed", "note": "  totals fixed ", "commit": "abc1234", "by": "worker-1" })),
    )
    .await;
    assert_eq!(
        (
            r.status,
            r.json()["status"].as_str(),
            r.json()["note"].as_str(),
            r.json()["commit"].as_str(),
            r.json()["by"].as_str()
        ),
        (
            200,
            Some("fixed"),
            Some("totals fixed"),
            Some("abc1234"),
            Some("worker-1")
        )
    );
    let (fid, d2) = (id.clone(), db.clone());
    let stored = d2
        .call(move |t| {
            t.get(
                "SELECT status FROM feedback WHERE id = ?",
                &[SqlValue::Text(fid)],
            )
        })
        .await
        .unwrap()
        .unwrap()
        .text("status");
    assert_eq!(
        stored, "done",
        "migration safe: the database keeps the old name"
    );
    let r = send(&app, "GET", &format!("{path}&status=fixed"), &a, None).await;
    assert_eq!(r.json()["total"], 1);
    // a legacy name is still accepted and answered with the shared name
    let r = send(
        &app,
        "PATCH",
        &patch,
        &a,
        Some(json!({ "status": "triaged" })),
    )
    .await;
    assert_eq!(
        (
            r.status,
            r.json()["status"].as_str(),
            r.json()["by"].as_str()
        ),
        (200, Some("in_progress"), Some("owner@feedback.test"))
    );
    let r = send(
        &app,
        "PATCH",
        "/api/feedback/FB-000000000000",
        &a,
        Some(json!({ "status": "done" })),
    )
    .await;
    assert_eq!(r.status, 404);
    let r = send(&app, "GET", &format!("{path}&status=open"), &a, None).await;
    assert_eq!(r.json()["total"], 0);

    // export
    let r = send(
        &app,
        "GET",
        &format!("/api/feedback/export?org={org_a}"),
        &a,
        None,
    )
    .await;
    assert_eq!(r.status, 200);
    assert_eq!(r.header("content-type"), "text/csv; charset=utf-8");
    assert_eq!(
        r.header("content-disposition"),
        "attachment; filename=\"solvarium-feedback.csv\""
    );
    let lines: Vec<&str> = r.body.split("\r\n").collect();
    assert_eq!(
        lines[0],
        "id,status,created_at,updated_at,org_id,author,email,screen,url,text,pins"
    );
    assert_eq!(
        lines[1],
        format!(
            "{id},in_progress,2026-01-01T00:00:00.000Z,2026-01-01T00:00:00.000Z,{org_a},owner,owner@feedback.test,F12,/#r=12,Total is off,\"#1 [wrong] [data-testid=\"\"f12-total\"\"] - should be 43\""
        )
    );
    let r = send(
        &app,
        "GET",
        &format!("/api/feedback/export?org={org_a}&format=json"),
        &a,
        None,
    )
    .await;
    assert_eq!(r.header("content-type"), "application/json; charset=utf-8");
    assert_eq!(r.json()["rows"][0]["id"], id.as_str());
    let r = send(
        &app,
        "GET",
        &format!("/api/feedback/export?org={org_a}&format=xml"),
        &a,
        None,
    )
    .await;
    assert_eq!(r.status, 400);
}

#[tokio::test]
async fn twenty_notes_an_hour() {
    let (app, db) = setup().await;
    let (a, _) = sign_up(&app, &db, "busy").await;
    for i in 0..20 {
        let r = send(
            &app,
            "POST",
            "/api/feedback",
            &a,
            Some(json!({ "text": format!("note {i}") })),
        )
        .await;
        assert_eq!(r.status, 200, "{i}: {}", r.body);
    }
    let r = send(
        &app,
        "POST",
        "/api/feedback",
        &a,
        Some(json!({ "text": "one more" })),
    )
    .await;
    assert_eq!(
        (r.status, r.body.as_str()),
        (429, r#"{"error":"You can send 20 notes an hour."}"#)
    );
}
