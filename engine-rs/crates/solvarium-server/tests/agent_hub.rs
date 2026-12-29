//! Wave A end-to-end integration tests for the Solvarium AI & Agents Hub Rust backend:
//! - Provider key masking, blank-preserve, explicit disconnect, defaults, 400 on unknown provider
//! - Local discovery loopback SSRF guard + live loopback OpenAI-compatible probe
//! - Permissions & Memory endpoints
//! - Check Setup Doctor (`GET /api/ai/doctor`, `POST /api/ai/doctor/run`)
//! - External MCP Agent Configurator (`F173`: list, connect, test, disconnect for JSON & TOML)
//! - 29 Built-in + Custom `.md` Skills / Playbooks CRUD (`F206`)
//! - Chat Execution Timeline, `Ask only` read-only enforcement, SSE stream, Rust CPM Dry-Run Diff & Apply/Discard

#![allow(
    clippy::expect_used,
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    reason = "integration test assertions"
)]

use axum::body::Body;
use axum::http::{Request, Response};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use solvarium_server::config::{self, BuildInfo, Config};
use solvarium_server::db::Db;
use solvarium_server::migrate;
use solvarium_server::pipeline::{self, App};
use std::path::Path;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::sync::Mutex;

static ENV_LOCK: Mutex<()> = Mutex::const_new(());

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
            .find(|(k, _)| k.eq_ignore_ascii_case(name))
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
    got(pipeline::handle(app, req, Some("127.0.0.1".into())).await).await
}

async fn setup() -> (App, String) {
    setup_at(":memory:").await
}

fn test_app(db: Db) -> App {
    let cfg = Config {
        app_url: "http://localhost:33033".into(),
        brand: "Solvarium".into(),
        admins: vec!["owner@wavea.test".into()],
        ..Config::default()
    };
    let mut app = App::new(
        cfg,
        BuildInfo {
            version: "v-test".into(),
            commit: "wave-a".into(),
        },
        db,
    )
    .unwrap();
    app.clock = || 1_767_225_600_000;
    app
}

async fn setup_at(path: &str) -> (App, String) {
    solvarium_server::routes::ai::set_test_ai_secret(Some(
        "test-wave-a-secret-key-32-bytes!!".into(),
    ));
    let db = Db::open(path).unwrap();
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..");
    migrate::migrate(&db, &config::migrations_dir(&root))
        .await
        .unwrap();
    let app = test_app(db);

    let su = send(
        &app,
        "POST",
        "/api/auth/signup",
        "",
        Some(json!({
            "email": "owner@wavea.test",
            "password": "wave-a-password-99",
            "orgName": "Helios Offshore",
            "name": "Owner"
        })),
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
    (app, cookie)
}

fn sample_schedule() -> Value {
    json!({
        "name": "Helios Offshore Platform — Phase 2",
        "horizon": 365,
        "defaultCal": "default",
        "activities": [
            { "id": "A1", "name": "Engineering Freeze", "dur": 5, "preds": [] },
            { "id": "A2", "name": "Jacket Fabrication", "dur": 10, "preds": [{ "id": "A1", "type": "FS", "lag": 0 }] },
            { "id": "A3", "name": "Side Support Track", "dur": 4, "preds": [{ "id": "A1", "type": "FS", "lag": 0 }] },
            { "id": "M1", "name": "Topside Lift Readiness", "dur": 0, "preds": [
                { "id": "A2", "type": "FS", "lag": 0 },
                { "id": "A3", "type": "FS", "lag": 0 }
            ] }
        ],
        "resources": [],
        "calendars": [
            { "id": "default", "name": "7-day", "day0": 0, "horizon": 365, "week": [true, true, true, true, true, true, true] }
        ]
    })
}

#[tokio::test]
async fn ai_setup_keys_masked_blank_preserved_disconnect_and_unknown_rejected() {
    let _g = ENV_LOCK.lock().await;
    let (app, cookie) = setup().await;

    // 1. Save API key + defaultModel + fastModel + offlineFallback
    let put1 = send(
        &app,
        "PUT",
        "/api/ai/setup",
        &cookie,
        Some(json!({
            "on": true,
            "providerId": "claude",
            "defaultModel": "claude-sonnet-5-5",
            "fastModel": "claude-haiku-4-5",
            "offlineFallback": true,
            "provider": {
                "id": "claude",
                "apiKey": "sk-ant-secret-9988776655abcd",
                "model": "claude-sonnet-5-5"
            }
        })),
    )
    .await;
    assert_eq!(put1.status, 200, "{}", put1.body);
    let j1 = put1.json();
    assert!(
        !put1.body.contains("sk-ant-secret-9988776655abcd"),
        "raw key must never leave server"
    );
    assert_eq!(j1["providers"]["claude"]["keySet"], true);
    assert_eq!(j1["providers"]["claude"]["keyHint"], "sk-a\u{2026}abcd");
    assert_eq!(j1["defaultModel"], "claude-sonnet-5-5");
    assert_eq!(j1["fastModel"], "claude-haiku-4-5");
    assert_eq!(j1["offlineFallback"], true);

    // 2. Blank apiKey on subsequent save MUST preserve existing stored key
    let put2 = send(
        &app,
        "PUT",
        "/api/ai/setup",
        &cookie,
        Some(json!({
            "provider": {
                "id": "claude",
                "apiKey": "",
                "model": "claude-opus-5-5"
            }
        })),
    )
    .await;
    assert_eq!(put2.status, 200, "{}", put2.body);
    let j2 = put2.json();
    assert_eq!(j2["providers"]["claude"]["keySet"], true);
    assert_eq!(j2["providers"]["claude"]["keyHint"], "sk-a\u{2026}abcd");
    assert_eq!(j2["providers"]["claude"]["model"], "claude-opus-5-5");

    // 3. Explicit disconnect clears key & connected state
    let disc = send(
        &app,
        "POST",
        "/api/ai/providers/claude/disconnect",
        &cookie,
        Some(json!({})),
    )
    .await;
    assert_eq!(disc.status, 200, "{}", disc.body);
    let jd = disc.json();
    assert_eq!(jd["ok"], true);
    assert_eq!(jd["connected"], false);
    assert_eq!(jd["cfg"]["providers"]["claude"]["keySet"], false);
    assert_eq!(jd["cfg"]["providers"]["claude"]["keyHint"], "");

    // 4. Unknown provider rejected server-side with 400
    let bad_test = send(
        &app,
        "POST",
        "/api/ai/providers/nonexistent-provider/test",
        &cookie,
        Some(json!({})),
    )
    .await;
    assert_eq!(bad_test.status, 400, "{}", bad_test.body);
    let bad_disc = send(
        &app,
        "POST",
        "/api/ai/providers/nonexistent-provider/disconnect",
        &cookie,
        Some(json!({})),
    )
    .await;
    assert_eq!(bad_disc.status, 400, "{}", bad_disc.body);
}

#[tokio::test]
async fn local_discovery_loopback_probe_and_ssrf_guard() {
    let _g = ENV_LOCK.lock().await;
    let (app, cookie) = setup().await;

    // Spin up a tiny mock OpenAI-compatible server on 127.0.0.1:0
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let srv = tokio::spawn(async move {
        if let Ok((mut sock, _)) = listener.accept().await {
            let mut buf = [0u8; 1024];
            let _ = sock.read(&mut buf).await;
            let body = r#"{"object":"list","data":[{"id":"Qwen4-35B-A3B-UD-Q4_K_XL"}]}"#;
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = sock.write_all(resp.as_bytes()).await;
        }
    });

    let custom_url = format!("http://127.0.0.1:{}/v1", addr.port());
    let r = send(
        &app,
        "POST",
        "/api/ai/providers/discover-local",
        &cookie,
        Some(json!({ "customUrl": custom_url })),
    )
    .await;
    let _ = srv.await;
    assert_eq!(r.status, 200, "{}", r.body);
    let j = r.json();
    assert_eq!(j["ok"], true);
    let found = j["discovered"]
        .as_array()
        .unwrap()
        .iter()
        .find(|d| d["id"] == "custom-local")
        .expect("mock local OpenAI server should be discovered");
    assert_eq!(found["activeModel"], "Qwen4-35B-A3B-UD-Q4_K_XL");

    // SSRF guard: non-loopback customUrl must be rejected with 400
    let ssrf = send(
        &app,
        "POST",
        "/api/ai/providers/discover-local",
        &cookie,
        Some(json!({ "customUrl": "http://169.254.169.254/latest/meta-data" })),
    )
    .await;
    assert_eq!(ssrf.status, 400, "{}", ssrf.body);
}

#[tokio::test]
async fn permissions_memory_and_doctor_endpoints() {
    let _g = ENV_LOCK.lock().await;
    let (app, cookie) = setup().await;

    // Permissions default + update + invalid mode 400
    let p_get = send(&app, "GET", "/api/ai/permissions", &cookie, None).await;
    assert_eq!(p_get.status, 200, "{}", p_get.body);
    assert_eq!(p_get.json()["defaultMode"], "ask");

    let p_put = send(
        &app,
        "PUT",
        "/api/ai/permissions",
        &cookie,
        Some(json!({
            "defaultMode": "propose",
            "sandboxPolicy": "strict",
            "allow": ["read_schedule", "dry_run_diff"],
            "ask": ["apply_schedule_edit"],
            "deny": []
        })),
    )
    .await;
    assert_eq!(p_put.status, 200, "{}", p_put.body);
    let pj = p_put.json();
    assert_eq!(pj["defaultMode"], "propose");
    // Mandatory deny rules must always be enforced server-side
    let deny = pj["deny"].as_array().unwrap();
    assert!(deny.iter().any(|v| v == "read_personal_hermes_profiles"));
    assert!(deny.iter().any(|v| v == "export_api_keys"));

    let p_bad = send(
        &app,
        "PUT",
        "/api/ai/permissions",
        &cookie,
        Some(json!({ "defaultMode": "godmode" })),
    )
    .await;
    assert_eq!(p_bad.status, 400, "{}", p_bad.body);

    // Memory GET/PUT/rebuild
    let m_put = send(
        &app,
        "PUT",
        "/api/ai/memory",
        &cookie,
        Some(json!({ "enabled": true, "retentionDays": 60 })),
    )
    .await;
    assert_eq!(m_put.status, 200, "{}", m_put.body);
    assert_eq!(m_put.json()["retentionDays"], 60);
    assert_eq!(m_put.json()["personalHostMemoryBlocked"], true);

    let m_reb = send(
        &app,
        "POST",
        "/api/ai/memory/rebuild",
        &cookie,
        Some(json!({})),
    )
    .await;
    assert_eq!(m_reb.status, 200, "{}", m_reb.body);
    assert_eq!(m_reb.json()["ok"], true);
    assert!(
        !m_reb.json()["memory"]["lastRebuiltAt"]
            .as_str()
            .unwrap_or("")
            .is_empty()
    );

    // Doctor GET + POST
    let doc = send(&app, "POST", "/api/ai/doctor/run", &cookie, Some(json!({}))).await;
    assert_eq!(doc.status, 200, "{}", doc.body);
    let dj = doc.json();
    let checks = dj["checks"].as_array().unwrap();
    assert!(checks.len() >= 8);
    assert_eq!(
        dj["passed"].as_u64().unwrap() + dj["failed"].as_u64().unwrap(),
        checks.len() as u64
    );
    assert!(
        checks
            .iter()
            .any(|c| c["id"] == "hermes-roster-isolation" && c["result"] == "pass")
    );
}

#[tokio::test]
async fn mcp_clients_connect_test_disconnect_json_and_toml() {
    let _g = ENV_LOCK.lock().await;
    let (app, cookie) = setup().await;
    let tmp_home = std::env::temp_dir().join(format!("solv_wavea_mcp_{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&tmp_home);
    std::fs::create_dir_all(tmp_home.join(".cursor")).unwrap();
    std::fs::create_dir_all(tmp_home.join(".codex")).unwrap();
    solvarium_server::routes::mcp::set_test_home_dir(Some(tmp_home.clone()));

    let list1 = send(&app, "GET", "/api/mcp/clients", &cookie, None).await;
    assert_eq!(list1.status, 200, "{}", list1.body);
    let clients = list1.json()["clients"].as_array().unwrap().clone();
    assert_eq!(clients.len(), 7);
    assert!(
        !list1.body.contains("Enrico"),
        "zero personal names in MCP configs"
    );

    // Connect Cursor (JSON) & Codex (TOML)
    for cid in ["cursor", "codex"] {
        let conn = send(
            &app,
            "POST",
            &format!("/api/mcp/clients/{cid}/connect"),
            &cookie,
            Some(json!({})),
        )
        .await;
        assert_eq!(conn.status, 200, "{}", conn.body);
        assert_eq!(conn.json()["connected"], true);
        assert!(
            conn.json()["copyJson"]
                .as_str()
                .unwrap()
                .contains("solvarium-cli")
        );

        let tst = send(
            &app,
            "POST",
            &format!("/api/mcp/clients/{cid}/test"),
            &cookie,
            Some(json!({})),
        )
        .await;
        assert_eq!(tst.status, 200, "{}", tst.body);
        assert_eq!(tst.json()["ok"], true);

        let disc = send(
            &app,
            "POST",
            &format!("/api/mcp/clients/{cid}/disconnect"),
            &cookie,
            Some(json!({})),
        )
        .await;
        assert_eq!(disc.status, 200, "{}", disc.body);
        assert_eq!(disc.json()["connected"], false);

        let tst2 = send(
            &app,
            "POST",
            &format!("/api/mcp/clients/{cid}/test"),
            &cookie,
            Some(json!({})),
        )
        .await;
        assert_eq!(tst2.json()["ok"], false);
    }

    // Unknown client returns 404
    let bad = send(
        &app,
        "POST",
        "/api/mcp/clients/unknown-ide/connect",
        &cookie,
        Some(json!({})),
    )
    .await;
    assert_eq!(bad.status, 404, "{}", bad.body);

    solvarium_server::routes::mcp::set_test_home_dir(None);
    let _ = std::fs::remove_dir_all(&tmp_home);
}

#[tokio::test]
async fn skills_29_builtins_custom_md_folder_and_crud() {
    let _g = ENV_LOCK.lock().await;
    let (app, cookie) = setup().await;
    let tmp_dir = std::env::temp_dir().join(format!("solv_wavea_playbooks_{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&tmp_dir);
    std::fs::create_dir_all(&tmp_dir).unwrap();
    std::fs::write(
        tmp_dir.join("weather-window.md"),
        "# Offshore weather window check\nKind: Check\nUse when: Before marine lift mobilization.\nRequest: Audit marine lift activities against monsoon windows.\n",
    )
    .unwrap();
    solvarium_server::routes::skills::set_test_playbooks_dir(Some(tmp_dir.clone()));

    let list = send(&app, "GET", "/api/skills/playbooks", &cookie, None).await;
    assert_eq!(list.status, 200, "{}", list.body);
    let lj = list.json();
    assert_eq!(lj["builtinCount"], 29);
    assert_eq!(lj["checkCount"], 19);
    assert_eq!(lj["workflowCount"], 10);
    let pbs = lj["playbooks"].as_array().unwrap();
    assert_eq!(pbs.len(), 30, "29 built-in + 1 custom .md folder playbook");
    assert!(
        pbs.iter().any(|p| p["id"] == "weather-window"
            && p["source"] == "User"
            && p["fromFolder"] == true)
    );

    // Create a new user playbook
    let cr = send(
        &app,
        "POST",
        "/api/skills/playbooks",
        &cookie,
        Some(json!({
            "name": "Crane Hook Audit",
            "description": "Checks heavy lift crane hook utilization.",
            "body": "Audit all crane activities and highlight peak utilization.",
            "kind": "Check"
        })),
    )
    .await;
    assert_eq!(cr.status, 200, "{}", cr.body);
    assert_eq!(cr.json()["id"], "crane-hook-audit");
    assert_eq!(cr.json()["command"], "/crane-hook-audit");

    // Customize a built-in playbook -> Source becomes Customized
    let ed = send(
        &app,
        "PUT",
        "/api/skills/playbooks/status-meeting-pack",
        &cookie,
        Some(json!({
            "name": "Status meeting pack (Weekly)",
            "description": "Custom weekly executive status pack.",
            "body": "Generate weekly status pack with milestone table and S-curve."
        })),
    )
    .await;
    assert_eq!(ed.status, 200, "{}", ed.body);
    assert_eq!(ed.json()["source"], "Customized");

    // Delete resets customized built-in back to Built-in
    let del_ov = send(
        &app,
        "DELETE",
        "/api/skills/playbooks/status-meeting-pack",
        &cookie,
        None,
    )
    .await;
    assert_eq!(del_ov.status, 200, "{}", del_ov.body);
    assert_eq!(del_ov.json()["resetToBuiltin"], true);

    // Deleting an uncustomized built-in returns 400
    let del_bi = send(
        &app,
        "DELETE",
        "/api/skills/playbooks/logic-health-check",
        &cookie,
        None,
    )
    .await;
    assert_eq!(del_bi.status, 400, "{}", del_bi.body);

    // Delete user playbook succeeds
    let del_u = send(
        &app,
        "DELETE",
        "/api/skills/playbooks/crane-hook-audit",
        &cookie,
        None,
    )
    .await;
    assert_eq!(del_u.status, 200, "{}", del_u.body);

    solvarium_server::routes::skills::set_test_playbooks_dir(None);
    let _ = std::fs::remove_dir_all(&tmp_dir);
}

#[tokio::test]
async fn chat_ask_only_enforcement_sse_timeline_and_rust_cpm_dry_run_diff() {
    let _g = ENV_LOCK.lock().await;
    let (app, cookie) = setup().await;
    let sched = sample_schedule();

    // 1. Ask-only mode MUST block schedule mutations and set requires_edit_mode = true
    let blocked = send(
        &app,
        "POST",
        "/api/chat/execute",
        &cookie,
        Some(json!({
            "message": "Set duration of A2 to 14 days",
            "mode": "ask",
            "project": sched,
            "ops": [{ "op": "set_duration", "activityId": "A2", "duration": 14 }]
        })),
    )
    .await;
    assert_eq!(blocked.status, 200, "{}", blocked.body);
    let bj = blocked.json();
    assert_eq!(bj["ok"], false);
    assert_eq!(bj["blocked"], true);
    assert_eq!(bj["requires_edit_mode"], true);

    // 2. Edit mode executes Rust CPM dry-run diff (A2: 10 -> 14 => finish 15 -> 19, delta +4, M1 moved +4)
    let dry = send(
        &app,
        "POST",
        "/api/chat/dry-run",
        &cookie,
        Some(json!({
            "mode": "edit",
            "project": sched,
            "ops": [{ "op": "set_duration", "activityId": "A2", "duration": 14 }]
        })),
    )
    .await;
    assert_eq!(dry.status, 200, "{}", dry.body);
    let dj = dry.json();
    assert_eq!(dj["ok"], true);
    assert_eq!(dj["diff"]["engine"], "solvarium-cpm-rs");
    assert_eq!(dj["diff"]["finishBefore"], 15);
    assert_eq!(dj["diff"]["finishAfter"], 19);
    assert_eq!(dj["diff"]["deltaDays"], 4);
    let moved = dj["diff"]["milestonesMoved"].as_array().unwrap();
    assert_eq!(moved.len(), 1);
    assert_eq!(moved[0]["id"], "M1");
    assert_eq!(moved[0]["deltaDays"], 4);

    // 3. Apply diff returns updated project + undoSnapshot; second apply returns 404
    let diff_id = dj["diff"]["diffId"].as_str().unwrap().to_string();
    for role in ["viewer", "approver"] {
        app.db
            .exec(&format!("UPDATE members SET role = '{role}'"))
            .await
            .unwrap();
        let denied = send(
            &app,
            "POST",
            "/api/chat/apply-diff",
            &cookie,
            Some(json!({"diffId":diff_id})),
        )
        .await;
        assert_eq!(denied.status, 403);
    }
    app.db
        .exec("UPDATE members SET role = 'editor'")
        .await
        .unwrap();
    let applied = send(
        &app,
        "POST",
        "/api/chat/apply-diff",
        &cookie,
        Some(json!({ "diffId": diff_id, "action": "apply" })),
    )
    .await;
    assert_eq!(applied.status, 200, "{}", applied.body);
    assert_eq!(applied.json()["applied"], true);
    assert_eq!(applied.json()["deltaDays"], 4);
    assert!(applied.json()["undoSnapshot"]["activities"].is_array());

    let reuse = send(
        &app,
        "POST",
        "/api/chat/apply-diff",
        &cookie,
        Some(json!({ "diffId": diff_id, "action": "apply" })),
    )
    .await;
    assert_eq!(reuse.status, 404, "{}", reuse.body);

    // 4. Streaming SSE execution emits tool_start, dry_run_diff, token, done
    let sse = send(
        &app,
        "POST",
        "/api/chat/execute",
        &cookie,
        Some(json!({
            "message": "Increase A3 to 15 days",
            "mode": "edit",
            "playbook": "what-if-options",
            "stream": true,
            "project": sched,
            "ops": [{ "op": "set_duration", "activityId": "A3", "duration": 15 }]
        })),
    )
    .await;
    assert_eq!(sse.status, 200, "{}", sse.body);
    assert!(sse.header("content-type").contains("text/event-stream"));
    assert!(sse.body.contains("event: tool_start"));
    assert!(sse.body.contains("event: dry_run_diff"));
    assert!(sse.body.contains("event: done"));
}

#[tokio::test]
async fn guest_link_survives_reload_with_comments_expiry_and_revocation() {
    let _guard = ENV_LOCK.lock().await;
    let dir = std::env::temp_dir().join(format!("solv-review-test-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let file = dir.join("reviews.sqlite");
    let file = file.to_str().unwrap();
    let (mut app, cookie) = setup_at(file).await;
    let org = send(&app, "GET", "/api/auth/me", &cookie, None)
        .await
        .json()["orgs"][0]["id"]
        .clone();
    let url = format!("/api/orgs/{org}/client-link");
    let payload = json!({"html":"<main>Published</main>"});
    for expire in [false, true] {
        let makelink = send(&app, "POST", &url, &cookie, Some(payload.clone())).await;
        assert_eq!(makelink.status, 200);
        let token = makelink.json()["token"].as_str().unwrap().to_owned();
        let page = format!("/r/{token}");
        let comments = format!("/api/client-link/{token}/comments");
        drop(app);
        app = test_app(Db::open(file).unwrap());
        let stored = app
            .db
            .get(
                "SELECT html, comments FROM client_links WHERE token = ?",
                vec![solvarium_server::db::SqlValue::Text(token.clone())],
            )
            .await
            .unwrap()
            .unwrap();
        assert_eq!(stored.text("html"), "<main>Published</main>");
        assert_eq!(stored.text("comments"), "[]");
        assert_eq!(send(&app, "GET", &page, "", None).await.status, 200);
        assert_eq!(
            send(&app, "POST", &comments, "", Some(json!({"text":"Ready"})))
                .await
                .status,
            200
        );
        drop(app);
        app = test_app(Db::open(file).unwrap());
        assert_eq!(
            send(&app, "GET", &comments, "", None).await.json()["comments"][0]["text"],
            "Ready"
        );
        if expire {
            app.clock = || 1_767_225_600_000 + 604_800_000;
        } else {
            let revoke = format!("{url}/{token}");
            app.db
                .exec("UPDATE members SET role='viewer'")
                .await
                .unwrap();
            assert_eq!(
                send(&app, "DELETE", &revoke, &cookie, None).await.status,
                403
            );
            assert_eq!(
                send(&app, "POST", &url, &cookie, Some(payload.clone()))
                    .await
                    .status,
                403
            );
            app.db
                .exec("UPDATE members SET role='owner'")
                .await
                .unwrap();
            assert_eq!(
                send(&app, "DELETE", &revoke, &cookie, None).await.status,
                200
            );
            drop(app);
            app = test_app(Db::open(file).unwrap());
        }
        for path in [&page, &comments] {
            assert_eq!(send(&app, "GET", path, "", None).await.status, 404);
        }
        assert_eq!(
            send(&app, "POST", &comments, "", Some(json!({"text":"Late"})))
                .await
                .status,
            404
        );
    }
    drop(app);
    std::fs::remove_dir_all(dir).unwrap();
}
