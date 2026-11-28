//! Rust API slice 5: `server/operator.mjs` (POST /api/ops/orgs/:id/read, GET and PUT /api/orgs/:id/projects/:pid/support), GET
//! /api/ops/security (inline in index.mjs: `usage.operator` then `posture(env, req)` of hardening.mjs), and the dispatch of the
//! release feed ([`crate::releases`]) and the licence routes ([`crate::licence`]).
//! The operators are SCHEDMATE_OPERATORS (`usage.operator`: anyone else 404). Every operator read writes an `operator-access` row to
//! the customer's audit trail; a project whose owner set `allow_support` 0 answers 403 with a `denied` row. Stored JSON (the project
//! index, a record's data) is read and written back with [`crate::jsvalue`], so key order and number spelling are Node's.
//! The env is read once per process (Node reads `process.env`; nothing changes it while the server runs).

use crate::auth::{self, AuditRow, User, audit_append};
use crate::config::{self, Env};
use crate::db::{Row, SqlValue};
use crate::js;
use crate::jsvalue::{self, JsValue};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::routes::Port;
use crate::{hardening, licence, migrate, releases};
use serde_json::{Value, json};
use std::collections::HashSet;
use std::sync::OnceLock;

const MIN_REASON: usize = 10;
const DENY: &str = "The owner of this project has not allowed support staff to open it.";
const OPEN_KINDS: [&str; 2] = ["demo", "catalog"];

fn env() -> &'static Env {
    static ENV: OnceLock<Env> = OnceLock::new();
    ENV.get_or_init(config::env_now)
}

fn var<'a>(env: &'a Env, k: &str) -> &'a str {
    env.get(k).map_or("", String::as_str)
}

fn http(status: u16, message: &str) -> Fail {
    Fail::Http {
        status,
        message: message.to_string(),
    }
}

fn internal(e: impl std::fmt::Display) -> Fail {
    Fail::Internal(e.to_string())
}

fn json_reply(body: String) -> Reply {
    Reply {
        status: 200,
        body: Some(body),
        headers: vec![],
    }
}

fn text(s: &str) -> SqlValue {
    SqlValue::Text(s.to_string())
}

/// `usage.operator(user)`: 404 unless the e-mail is in SCHEDMATE_OPERATORS.
pub fn is_operator(env: &Env, email: &str) -> bool {
    let e = email.to_lowercase();
    var(env, "SCHEDMATE_OPERATORS")
        .split(',')
        .map(|s| js::trim(s).to_lowercase())
        .any(|s| !s.is_empty() && s == e)
}

fn operator(u: &User) -> Result<(), Fail> {
    if is_operator(env(), &u.email) {
        Ok(())
    } else {
        Err(http(404, "Not found."))
    }
}

/// `yes(v)` of hardening.mjs.
fn yes(v: &str) -> bool {
    matches!(
        js::trim(v).to_lowercase().as_str(),
        "1" | "true" | "yes" | "on"
    )
}

/// `posture(env, req)`: `proto` is `req.headers['x-forwarded-proto'] || 'http'` (this server has no TLS socket of its own).
pub fn posture(env: &Env, forwarded_proto: Option<&str>) -> String {
    let proto = forwarded_proto.filter(|p| !p.is_empty()).unwrap_or("http");
    let set = |k: &str| !var(env, k).is_empty();
    let prod = var(env, "NODE_ENV") == "production";
    let tls_note = format!("this request reached the proxy as {proto}");
    let lines: [(&str, &str, bool, &str); 10] = [
        (
            "ai-keys-sealed",
            "configured",
            set("SCHEDMATE_AI_SECRET"),
            "model keys are AES-256-GCM sealed in the database only when SCHEDMATE_AI_SECRET is set",
        ),
        (
            "backup-encrypted",
            "configured",
            set("SCHEDMATE_BACKUP_KEY"),
            "backups are AES-256-GCM files (.enc) only when SCHEDMATE_BACKUP_KEY is set",
        ),
        (
            "hsts",
            "configured",
            prod,
            "Strict-Transport-Security is sent in production",
        ),
        (
            "secure-cookie",
            "configured",
            prod,
            "the session cookie is Secure in production",
        ),
        ("request-over-tls", "verified", proto == "https", &tls_note),
        (
            "tls-1.3-only",
            "attested",
            yes(var(env, "SCHEDMATE_TLS13_ONLY")),
            "Caddy runs deploy/caddy/Caddyfile.*.tls13 (TLS 1.3 only); the API cannot see the proxy's setting",
        ),
        (
            "disk-encrypted",
            "attested",
            yes(var(env, "SCHEDMATE_DISK_ENCRYPTED")),
            "the volume of the database and the backups sits on an encrypted disk (LUKS, cloud volume encryption); only the host can show it",
        ),
        (
            "pitr-archiving",
            "attested",
            yes(var(env, "SCHEDMATE_PITR")),
            "PostgreSQL archives WAL (deploy/docker-compose.pitr.yml); status: node server/backup.mjs pitr-status",
        ),
        (
            "sandbox-kernel-egress-block",
            "attested",
            yes(var(env, "SCHEDMATE_SANDBOX_EGRESS_BLOCKED")),
            "agent code runs only in the container of deploy/docker-compose.sandbox.yml (network none, seccomp denies sockets)",
        ),
        (
            "trigger-secret",
            "configured",
            set("SCHEDMATE_TRIGGER_SECRET"),
            "a trigger host (cron, mail provider) can call /api/triggers/* only with SCHEDMATE_TRIGGER_SECRET",
        ),
    ];
    let items: Vec<String> = lines
        .iter()
        .map(|(id, kind, ok, note)| {
            js::object(vec![
                ("id".into(), json!(id)),
                ("kind".into(), json!(kind)),
                ("ok".into(), json!(ok)),
                ("note".into(), json!(note)),
            ])
        })
        .collect();
    js::object_raw(vec![("posture".into(), format!("[{}]", items.join(",")))])
}

/// `String(v)` of a column as node:sqlite gives it.
fn col_string(v: Option<&SqlValue>) -> String {
    match v {
        None => "undefined".into(),
        Some(SqlValue::Null) => "null".into(),
        Some(SqlValue::Integer(i)) => i.to_string(),
        Some(SqlValue::Real(f)) => jsvalue::to_js_string(Some(&JsValue::Num(*f))),
        Some(SqlValue::Text(s)) => s.clone(),
        Some(SqlValue::Blob(_)) => String::new(),
    }
}

fn col_json(r: &Row, k: &str) -> String {
    r.get(k).map_or_else(|| "null".into(), SqlValue::json)
}

/// `JSON.parse(row.data)` (a NULL column parses as `null`).
fn parse_col(v: Option<&SqlValue>) -> Result<JsValue, jsvalue::ParseError> {
    jsvalue::parse(&col_string(v))
}

/// `loadIndex(db, orgId)`: the stored project index (one more parse when it was stored as a JSON string), or `None`.
fn index_of(row: Option<Row>) -> Option<JsValue> {
    let mut v = parse_col(row?.get("data")).ok()?;
    if let JsValue::Str(s) = &v {
        v = jsvalue::parse(s).ok()?;
    }
    v.is_object().then_some(v)
}

async fn load_index(app: &App, org: SqlValue) -> Result<Option<JsValue>, Fail> {
    let row = app
        .db
        .get(
            "SELECT data FROM records WHERE account_id = ? AND kind = 'project' AND id = 'index'",
            vec![org],
        )
        .await
        .map_err(internal)?;
    Ok(index_of(row))
}

fn id_of(p: &JsValue) -> String {
    jsvalue::to_js_string(p.get("id"))
}

/// `blockedProject(rec, blocked, index)`; `Err` where the JS throws (a `projects` that is not an array, a `null` cutoff).
fn blocked_project(
    kind: &str,
    id: &str,
    project: Option<&SqlValue>,
    blocked: &HashSet<String>,
    index: Option<&JsValue>,
) -> Result<Option<String>, Fail> {
    if blocked.is_empty() || (kind == "project" && id == "index") {
        return Ok(None);
    }
    let project_truthy = match project {
        Some(SqlValue::Text(s)) => !s.is_empty(),
        Some(SqlValue::Integer(i)) => *i != 0,
        Some(SqlValue::Real(f)) => *f != 0.0,
        _ => false,
    };
    if project_truthy && blocked.contains(&col_string(project)) {
        return Ok(Some(col_string(project)));
    }
    if kind == "project" && blocked.contains(id) {
        return Ok(Some(id.to_string()));
    }
    if let Some(index) = index
        && (kind == "version" || kind == "scenario")
    {
        let cid = id.strip_prefix("live.").unwrap_or(id);
        let projects = match index.get("projects") {
            Some(JsValue::Arr(a)) => a.as_slice(),
            Some(p) if p.truthy() => {
                return Err(internal(
                    "TypeError: (index.projects || []).find is not a function",
                ));
            }
            _ => &[],
        };
        for x in projects {
            if !x.truthy() || !blocked.contains(&id_of(x)) {
                continue;
            }
            let Some(JsValue::Arr(cutoffs)) = x.get("cutoffs") else {
                continue;
            };
            for c in cutoffs {
                if *c == JsValue::Null {
                    return Err(internal(
                        "TypeError: Cannot read properties of null (reading 'id')",
                    ));
                }
                if id_of(c) == cid {
                    return Ok(Some(id_of(x)));
                }
            }
        }
    }
    Ok(None)
}

/// `hideProjects(data, blocked)`.
fn hide_projects(data: JsValue, blocked: &HashSet<String>) -> JsValue {
    if blocked.is_empty() {
        return data;
    }
    let (wrapped, v) = match &data {
        JsValue::Str(s) => match jsvalue::parse(s) {
            Ok(v) => (true, v),
            Err(_) => return data,
        },
        v => (false, v.clone()),
    };
    let JsValue::Obj(mut o) = v else { return data };
    let Some(JsValue::Arr(projects)) = o
        .iter()
        .find(|(k, _)| k == "projects")
        .map(|(_, v)| v.clone())
    else {
        return data;
    };
    let kept = projects
        .into_iter()
        .filter(|p| !p.truthy() || !blocked.contains(&id_of(p)))
        .collect();
    jsvalue::set(&mut o, "projects", JsValue::Arr(kept));
    let next = JsValue::Obj(o);
    if wrapped {
        JsValue::Str(jsvalue::stringify(&next))
    } else {
        next
    }
}

async fn audit(
    app: &App,
    u: &User,
    org: SqlValue,
    action: &'static str,
    row: AuditRow,
) -> Result<(), Fail> {
    let (u, at) = (u.clone(), migrate::iso_from_ms((app.clock)()));
    app.db
        .call(move |t| audit_append(t, &org, &u, action, &row, &at).map(|_| ()))
        .await
        .map_err(internal)
}

/// `op.read(user, orgId, body)`.
async fn read(app: &App, ctx: &Ctx, org_id: &str) -> Result<Reply, Fail> {
    let u = ctx.user.as_ref().ok_or_else(|| internal("no user"))?;
    operator(u)?;
    let b = &ctx.body;
    let field = |k: &str| -> Result<Option<&Value>, Fail> {
        match b {
            Value::Null => Err(internal(format!(
                "TypeError: Cannot read properties of null (reading '{k}')"
            ))),
            Value::Object(o) => Ok(o.get(k)),
            _ => Ok(None),
        }
    };
    let reason = js::trim(&js::string_or_empty(field("reason")?)).to_string();
    if js::utf16_len(&reason) < MIN_REASON {
        return Err(http(
            400,
            "Give the reason for this access (at least 10 characters). It is shown to the organisation.",
        ));
    }
    let db = &app.db;
    let org = db
        .get(
            "SELECT id, name FROM accounts WHERE id = ?",
            vec![auth::num(org_id)],
        )
        .await
        .map_err(internal)?
        .ok_or_else(|| http(404, "Not found."))?;
    let oid = org.get("id").cloned().unwrap_or(SqlValue::Null);
    let blocked: HashSet<String> = db
        .all(
            "SELECT project_id FROM project_support WHERE account_id = ? AND allow_support = 0",
            vec![oid.clone()],
        )
        .await
        .map_err(internal)?
        .iter()
        .map(|r| col_string(r.get("project_id")))
        .collect();
    let index = if blocked.is_empty() {
        None
    } else {
        load_index(app, oid.clone()).await?
    };
    let (kind, id) = (field("kind")?, field("id")?);
    let present = |v: Option<&Value>| v.is_some_and(|x| !x.is_null());
    let one = present(kind) || present(id);
    let message = Some(js::slice_utf16(&reason, 500));
    let subject = format!("{}/{}", js::string_opt(kind), js::string_opt(id));
    let out = if one {
        let (k, i) = (js::string_opt(kind), js::string_opt(id));
        if k == "session" {
            return Err(http(404, "Not found."));
        }
        let r = db
            .get(
                "SELECT kind, id, project, data, updated_at FROM records WHERE account_id = ? AND kind = ? AND id = ?",
                vec![oid.clone(), text(&k), text(&i)],
            )
            .await
            .map_err(internal)?
            .ok_or_else(|| http(404, "Not found."))?;
        let (rk, ri) = (col_string(r.get("kind")), col_string(r.get("id")));
        if let Some(hit) = blocked_project(&rk, &ri, r.get("project"), &blocked, index.as_ref())? {
            let row = AuditRow {
                project: Some(hit),
                subject: Some(subject),
                message,
                result: Some("denied".into()),
                ..AuditRow::default()
            };
            audit(app, u, oid, "operator-access", row).await?;
            return Err(http(403, DENY));
        }
        let mut data = parse_col(r.get("data")).map_err(internal)?;
        if rk == "project" && ri == "index" {
            data = hide_projects(data, &blocked);
        }
        let record = js::object_raw(vec![
            ("kind".into(), col_json(&r, "kind")),
            ("id".into(), col_json(&r, "id")),
            ("project".into(), col_json(&r, "project")),
            ("updated_at".into(), col_json(&r, "updated_at")),
            ("data".into(), jsvalue::stringify(&data)),
        ]);
        js::object_raw(vec![("org".into(), oid.json()), ("record".into(), record)])
    } else {
        let rows = db
            .all(
                "SELECT kind, id, project, updated_at FROM records WHERE account_id = ? AND kind <> 'session' ORDER BY kind, id",
                vec![oid.clone()],
            )
            .await
            .map_err(internal)?;
        let mut items = Vec::new();
        for r in &rows {
            let (rk, ri) = (col_string(r.get("kind")), col_string(r.get("id")));
            if blocked_project(&rk, &ri, r.get("project"), &blocked, index.as_ref())?.is_none() {
                items.push(r.json());
            }
        }
        js::object_raw(vec![
            ("org".into(), oid.json()),
            ("name".into(), col_json(&org, "name")),
            ("records".into(), format!("[{}]", items.join(","))),
        ])
    };
    let row = AuditRow {
        subject: Some(if one { subject } else { "record list".into() }),
        message,
        result: Some("read".into()),
        ..AuditRow::default()
    };
    audit(app, u, oid, "operator-access", row).await?;
    Ok(json_reply(out))
}

/// The project id check of supportGet / supportSet (`/^[\w-]{1,80}$/`, not `index`).
fn project_id(pid: &str) -> Result<&str, Fail> {
    let ok = (1..=80).contains(&pid.len())
        && pid
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')
        && pid != "index";
    if ok {
        Ok(pid)
    } else {
        Err(http(400, "That project id is not valid."))
    }
}

/// `gate(db, user, orgId, pid)`: `(canChange, org)`, or 404.
async fn gate(app: &App, u: &User, org_id: &str, pid: &str) -> Result<(bool, SqlValue), Fail> {
    let n = js::number_of_str(org_id);
    if !n.is_finite() {
        return Err(http(404, "Not found."));
    }
    let org = SqlValue::number(n);
    let db = &app.db;
    let member = db
        .get(
            "SELECT role FROM members WHERE account_id = ? AND user_id = ?",
            vec![org.clone(), text(&u.id)],
        )
        .await
        .map_err(internal)?
        .ok_or_else(|| http(404, "Not found."))?;
    let role = col_string(member.get("role"));
    let admin = app.auth.is_admin(&u.email.to_lowercase());
    let index = load_index(app, org.clone()).await?;
    let row = match index.as_ref().and_then(|i| i.get("projects")) {
        Some(JsValue::Arr(ps)) => ps.iter().find(|p| p.truthy() && id_of(p) == pid),
        _ => None,
    };
    if let Some(p) = row
        && !admin
    {
        let acc = db
            .all(
                "SELECT project_id, user_id FROM project_access WHERE account_id = ?",
                vec![org.clone()],
            )
            .await
            .map_err(internal)?;
        let pid_text = |r: &Row| match r.get("project_id") {
            Some(SqlValue::Text(s)) => Some(s.clone()),
            _ => None,
        };
        let owned: HashSet<String> = acc.iter().filter_map(pid_text).collect();
        let mine: HashSet<String> = acc
            .iter()
            .filter(|r| matches!(r.get("user_id"), Some(SqlValue::Text(s)) if *s == u.id))
            .filter_map(pid_text)
            .collect();
        let pk = p.get("kind").and_then(JsValue::as_str);
        let can = pk.is_some_and(|k| OPEN_KINDS.contains(&k))
            || mine.contains(&id_of(p))
            || (role == "owner" && !owned.contains(&id_of(p)));
        if !can {
            return Err(http(404, "Not found."));
        }
    }
    let owner = db
        .get(
            "SELECT user_id FROM project_access WHERE account_id = ? AND project_id = ? AND role = 'owner'",
            vec![org.clone(), text(pid)],
        )
        .await
        .map_err(internal)?;
    let can_change = admin
        || match owner {
            Some(o) => col_string(o.get("user_id")) == u.id,
            None => role == "owner",
        };
    Ok((can_change, org))
}

async fn support_get(app: &App, ctx: &Ctx, org_id: &str, pid: &str) -> Result<Reply, Fail> {
    let u = ctx.user.as_ref().ok_or_else(|| internal("no user"))?;
    let id = project_id(pid)?;
    let (can_change, org) = gate(app, u, org_id, id).await?;
    let row = app
        .db
        .get(
            "SELECT allow_support FROM project_support WHERE account_id = ? AND project_id = ?",
            vec![org, text(id)],
        )
        .await
        .map_err(internal)?;
    let blocked = row.is_some_and(|r| match r.get("allow_support") {
        Some(SqlValue::Integer(0)) => true,
        Some(SqlValue::Real(f)) => *f == 0.0,
        Some(SqlValue::Text(s)) => s == "0",
        _ => false,
    });
    Ok(json_reply(js::object(vec![
        ("allow".into(), json!(!blocked)),
        ("canChange".into(), json!(can_change)),
    ])))
}

async fn support_set(app: &App, ctx: &Ctx, org_id: &str, pid: &str) -> Result<Reply, Fail> {
    let u = ctx.user.as_ref().ok_or_else(|| internal("no user"))?;
    let id = project_id(pid)?.to_string();
    let allow = match &ctx.body {
        Value::Object(o) => o.get("allow").and_then(Value::as_bool),
        _ => None,
    }
    .ok_or_else(|| http(400, "allow must be true or false."))?;
    let (can_change, org) = gate(app, u, org_id, &id).await?;
    if !can_change {
        return Err(http(
            403,
            "Only the owner of this project or an admin can change support access.",
        ));
    }
    let (o, i, uid, at) = (
        org.clone(),
        id.clone(),
        u.id.clone(),
        migrate::iso_from_ms((app.clock)()),
    );
    app.db
        .tx(move |t| {
            t.lock_account(o.as_i64().unwrap_or(0))?;
            t.run(
                "INSERT INTO project_support (account_id, project_id, allow_support, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT (account_id, project_id) DO UPDATE SET allow_support = excluded.allow_support, updated_by = excluded.updated_by, updated_at = excluded.updated_at",
                &[o, text(&i), SqlValue::Integer(i64::from(allow)), text(&uid), text(&at)],
            )
            .map(|_| ())
        })
        .await
        .map_err(internal)?;
    let row = AuditRow {
        project: Some(id.clone()),
        subject: Some(id.clone()),
        result: Some(if allow { "allow" } else { "block" }.into()),
        message: Some(
            if allow {
                "Support staff may open this project."
            } else {
                "Support staff may not open this project."
            }
            .into(),
        ),
        ..AuditRow::default()
    };
    audit(app, u, org, "support-access", row).await?;
    Ok(json_reply(js::object(vec![
        ("project".into(), json!(id)),
        ("allow".into(), json!(allow)),
    ])))
}

/// The headers Node writes itself for the release feed (`res.writeHead`): no `no-store`, no gzip.
fn release_reply(app: &App, body: String) -> Reply {
    let mut headers: Vec<(&'static str, String)> = vec![
        ("content-type", "application/json; charset=utf-8".into()),
        ("cache-control", "public, max-age=300".into()),
    ];
    headers.extend(
        hardening::security_headers(app.config.production)
            .into_iter()
            .map(|(k, v)| (k, v.to_string())),
    );
    Reply {
        status: 200,
        body: Some(body),
        headers,
    }
}

/// The `out.html` reply of index.mjs (the operations page, GET /ops of usage.mjs, slice 3): 200, text/html, `no-store`, the security
/// headers (HSTS when `production`) and the page's CSP; [`crate::pipeline`] sends it as it is (no gzip).
pub(crate) fn html_reply(production: bool, html: String) -> Reply {
    let mut headers: Vec<(&'static str, String)> = vec![
        ("content-type", "text/html; charset=utf-8".into()),
        ("cache-control", "no-store".into()),
    ];
    headers.extend(
        hardening::security_headers(production)
            .into_iter()
            .map(|(k, v)| (k, v.to_string())),
    );
    headers.push((
        "content-security-policy",
        "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'".into(),
    ));
    Reply {
        status: 200,
        body: Some(html),
        headers,
    }
}

/// Runs a slice-5 route; `m` holds the capture groups.
pub(crate) async fn answer(app: &App, port: Port, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let g = |i: usize| m.get(i).map_or("", String::as_str);
    let key = || {
        licence::key_of(
            env()
                .get("SCHEDMATE_LICENCE_PUBLIC_KEY")
                .map(String::as_str),
        )
    };
    match port {
        Port::OpsRead => read(app, ctx, g(1)).await,
        Port::SupportGet => support_get(app, ctx, g(1), g(2)).await,
        Port::SupportSet => support_set(app, ctx, g(1), g(2)).await,
        Port::OpsSecurity => {
            operator(ctx.user.as_ref().ok_or_else(|| internal("no user"))?)?;
            Ok(json_reply(posture(env(), ctx.forwarded_proto.as_deref())))
        }
        Port::LicenceStatus => Ok(json_reply(licence::status(&key()))),
        Port::LicenceCheck => licence::check(&ctx.body, &key(), (app.clock)() as f64)
            .map(json_reply)
            .map_err(|(s, msg)| http(s, msg)),
        Port::ReleaseInfo => releases::read(var(env(), "SCHEDMATE_DATA_DIR"))
            .map(|b| release_reply(app, b))
            .map_err(internal),
        other => Err(internal(format!("{other:?} is not a slice-5 route"))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn operators_and_posture() {
        let mut e = Env::new();
        e.insert("SCHEDMATE_OPERATORS".into(), " Ops@X.test ,".into());
        assert!(is_operator(&e, "ops@x.test"));
        assert!(!is_operator(&e, ""));
        e.insert("SCHEDMATE_PITR".into(), " On ".into());
        let p = posture(&e, None);
        assert!(
            p.starts_with(r#"{"posture":[{"id":"ai-keys-sealed","kind":"configured","ok":false,"#)
        );
        assert!(p.contains(r#""ok":false,"note":"this request reached the proxy as http"}"#));
        assert!(p.contains(r#"{"id":"pitr-archiving","kind":"attested","ok":true,"#));
        assert!(posture(&e, Some("https")).contains(r#""verified","ok":true"#));
    }

    #[test]
    fn html_reply_headers() {
        let r = html_reply(true, "<p>x</p>".into());
        let names: Vec<&str> = r.headers.iter().map(|(k, _)| *k).collect();
        assert_eq!(names.first(), Some(&"content-type"));
        assert_eq!(names.last(), Some(&"content-security-policy"));
        assert!(names.contains(&"strict-transport-security"));
        assert_eq!(r.body.as_deref(), Some("<p>x</p>"));
    }

    #[test]
    fn hides_blocked_projects() {
        let blocked: HashSet<String> = ["p1".to_string()].into();
        let v =
            jsvalue::parse(r#"{"z":1,"projects":[{"id":"p1"},null,{"id":"p2"}],"a":2}"#).unwrap();
        assert_eq!(
            jsvalue::stringify(&hide_projects(v, &blocked)),
            r#"{"z":1,"projects":[null,{"id":"p2"}],"a":2}"#
        );
        let wrapped = JsValue::Str(r#"{"projects":[{"id":"p1"}]}"#.into());
        assert_eq!(
            hide_projects(wrapped, &blocked),
            JsValue::Str(r#"{"projects":[]}"#.into())
        );
        let idx = jsvalue::parse(r#"{"projects":[{"id":"p1","cutoffs":[{"id":"c9"}]}]}"#).unwrap();
        assert_eq!(
            blocked_project("version", "live.c9", None, &blocked, Some(&idx)).unwrap(),
            Some("p1".into())
        );
        assert_eq!(
            blocked_project("project", "index", None, &blocked, Some(&idx)).unwrap(),
            None
        );
        let bad = jsvalue::parse(r#"{"projects":"x"}"#).unwrap();
        assert!(blocked_project("version", "c9", None, &blocked, Some(&bad)).is_err());
        assert!(
            project_id("index").is_err()
                && project_id(&"a".repeat(81)).is_err()
                && project_id("p-1").is_ok()
        );
    }
}
