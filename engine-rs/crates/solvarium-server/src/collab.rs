//! Port of `server/collab.mjs` (COL-001, COL-004, COL-006): comments, the activity feed, access requests, presence and the push
//! channel GET /api/orgs/:org/stream (server-sent events), plus `publish`, the one way every other route tells the open streams.
//! The stream answers Node's `res.writeHead` exactly (content-type text/event-stream; charset=utf-8, cache-control no-store,
//! connection keep-alive, x-accel-buffering no; no security headers), then `retry: 5000` and the `hello` event; events are
//! `event: <name>\ndata: <json>\n\n`, the keep-alive is `: ping\n\n` every `PING_MS`. A listener's session and membership are
//! checked again before every event and every ping: one who signed out or left gets nothing more and the stream ends.
//! State (listeners, presence) lives in this process, as in Node; it is shared by every [`App`] of the process (Node: one per
//! `createApp`), which only tests that open several apps can tell apart.

use crate::account::{E, R, refuse};
use crate::auth::{Auth, User, num};
use crate::db::{Db, Row, SqlValue};
use crate::js;
use crate::jsvalue::{self, JsValue};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::routes::Port;
use axum::body::{Body, Bytes};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock};
use tokio::sync::mpsc::{UnboundedSender, unbounded_channel};

const PRESENCE_MS: i64 = 45_000;
const MAX_BODY: usize = 4000;
/// The keep-alive interval of the streams (Node's `PING_MS`).
pub const PING_MS: u64 = 25_000;
const MAX_STREAMS: usize = 6;
const TARGET: &str =
    r"^(schedule|activity:[\w.:-]{1,80}|phase:[\w.:-]{1,80}|thread:[\w.:-]{1,80})$";
/// The internal header that hands a stream body from the handler to `pipeline::send`; it never goes on the wire.
pub(crate) const STREAM_HEADER: &str = "x-solv-stream";

/// What the background work (ping, a closed connection) needs of the app.
#[derive(Clone)]
pub(crate) struct Svc {
    db: Db,
    auth: Arc<Auth>,
    clock: fn() -> i64,
}

impl Svc {
    pub(crate) fn of(app: &App) -> Svc {
        Svc {
            db: app.db.clone(),
            auth: app.auth.clone(),
            clock: app.clock,
        }
    }
}

struct Listener {
    id: u64,
    user_id: String,
    session: Option<String>,
    project: Option<String>,
    tx: UnboundedSender<Bytes>,
}

#[derive(Clone)]
struct Present {
    user_id: String,
    name: String,
    focus: Option<String>,
    at: i64,
}

#[derive(Default)]
struct State {
    streams: HashMap<i64, Vec<Listener>>,
    /// `org|project` -> the people, in Map insertion order
    presence: HashMap<String, Vec<Present>>,
    pinger: Option<u64>,
    next: u64,
    bodies: HashMap<u64, Body>,
}

fn state() -> std::sync::MutexGuard<'static, State> {
    static S: OnceLock<Mutex<State>> = OnceLock::new();
    S.get_or_init(Mutex::default)
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
}

fn frame(event: &str, data: &str) -> String {
    format!("event: {event}\ndata: {data}\n\n")
}

fn live(st: &State, org: i64, project: &str, user: &str) -> bool {
    st.streams.get(&org).is_some_and(|l| {
        l.iter()
            .any(|s| s.project.as_deref() == Some(project) && s.user_id == user)
    })
}

/// `here(org, project)`: the people present (the expired ones without a live stream are forgotten), as JSON text.
fn here(st: &mut State, org: i64, project: &str, now: i64) -> String {
    let key = format!("{org}|{project}");
    let mut people = st.presence.get(&key).cloned().unwrap_or_default();
    people.retain(|p| now - p.at <= PRESENCE_MS || live(st, org, project, &p.user_id));
    if let Some(m) = st.presence.get_mut(&key) {
        *m = people.clone();
    }
    let items: Vec<String> = people
        .iter()
        .map(|p| {
            js::object(vec![
                ("userId".into(), json!(p.user_id)),
                ("name".into(), json!(p.name)),
                ("focus".into(), json!(p.focus)),
            ])
        })
        .collect();
    format!("[{}]", items.join(","))
}

fn presence_data(project: &str, present: &str) -> String {
    js::object_raw(vec![
        ("project".into(), json!(project).to_string()),
        ("present".into(), present.to_string()),
    ])
}

/// `drop(org, s)`: true when the listener was still registered; its stream ends, and its person leaves the schedule's presence
/// with the last of their streams.
fn drop_listener(st: &mut State, org: i64, id: u64) -> Option<Option<String>> {
    let list = st.streams.get_mut(&org)?;
    let at = list.iter().position(|s| s.id == id)?;
    let s = list.remove(at);
    if list.is_empty() {
        st.streams.remove(&org);
    }
    if st.streams.is_empty() {
        st.pinger = None;
    }
    if let Some(p) = &s.project
        && !live(st, org, p, &s.user_id)
        && let Some(m) = st.presence.get_mut(&format!("{org}|{p}"))
    {
        m.retain(|x| x.user_id != s.user_id);
    }
    Some(s.project)
}

async fn allowed(
    svc: &Svc,
    org: i64,
    user_id: &str,
    session: Option<&str>,
) -> Result<bool, String> {
    let u = svc
        .auth
        .user_for(&svc.db, session)
        .await
        .map_err(|e| e.to_string())?;
    let Some(u) = u.filter(|u| u.id == user_id) else {
        return Ok(false);
    };
    let (id, o) = (u.id.clone(), SqlValue::Integer(org));
    let role = svc
        .db
        .call(move |t| Auth::role_in(t, &id, &o))
        .await
        .map_err(|e| e.to_string())?;
    Ok(role.is_some())
}

/// `publish(orgId, event, data, project)`: one event to the listeners of an organisation (of one schedule when `project` is given).
/// Never fails: a write is not undone by its notice (an error goes to the log).
pub(crate) async fn publish(svc: &Svc, org: i64, event: &str, data: &str, project: Option<&str>) {
    Box::pin(publish_inner(svc, org, event, data, project)).await;
}

async fn publish_inner(svc: &Svc, org: i64, event: &str, data: &str, project: Option<&str>) {
    let list: Vec<(u64, String, Option<String>, Option<String>)> = state()
        .streams
        .get(&org)
        .map(|l| {
            l.iter()
                .map(|s| {
                    (
                        s.id,
                        s.user_id.clone(),
                        s.session.clone(),
                        s.project.clone(),
                    )
                })
                .collect()
        })
        .unwrap_or_default();
    let mut left: Vec<String> = Vec::new();
    let text = Bytes::from(frame(event, data));
    for (id, user, session, sp) in list {
        if project.is_some() && sp.as_deref() != project {
            continue;
        }
        match allowed(svc, org, &user, session.as_deref()).await {
            Ok(true) => {
                if let Some(s) = state()
                    .streams
                    .get(&org)
                    .and_then(|l| l.iter().find(|s| s.id == id))
                {
                    let _gone = s.tx.send(text.clone());
                }
            }
            Ok(false) => {
                let gone = drop_listener(&mut state(), org, id);
                if let Some(Some(p)) = gone
                    && !left.contains(&p)
                {
                    left.push(p);
                }
            }
            Err(e) => {
                eprintln!("{e}");
                return;
            }
        }
    }
    for p in left {
        let present = here(&mut state(), org, &p, (svc.clock)());
        publish(svc, org, "presence", &presence_data(&p, &present), Some(&p)).await;
    }
}

async fn ping(svc: &Svc) {
    let all: Vec<(i64, u64, String, Option<String>)> = state()
        .streams
        .iter()
        .flat_map(|(org, l)| {
            l.iter()
                .map(|s| (*org, s.id, s.user_id.clone(), s.session.clone()))
        })
        .collect();
    for (org, id, user, session) in all {
        let ok = allowed(svc, org, &user, session.as_deref())
            .await
            .unwrap_or_else(|e| {
                eprintln!("{e}");
                false
            });
        if ok {
            if let Some(s) = state()
                .streams
                .get(&org)
                .and_then(|l| l.iter().find(|s| s.id == id))
            {
                let _gone = s.tx.send(Bytes::from_static(b": ping\n\n"));
            }
            continue;
        }
        let gone = drop_listener(&mut state(), org, id);
        if let Some(Some(p)) = gone {
            let present = here(&mut state(), org, &p, (svc.clock)());
            publish(svc, org, "presence", &presence_data(&p, &present), Some(&p)).await;
        }
    }
}

/// Runs when the client closes the stream (Node's `req.on('close')`).
struct Closed {
    svc: Svc,
    org: i64,
    id: u64,
}

impl Drop for Closed {
    fn drop(&mut self) {
        let (svc, org, id) = (self.svc.clone(), self.org, self.id);
        if let Ok(h) = tokio::runtime::Handle::try_current() {
            h.spawn(async move {
                let gone = drop_listener(&mut state(), org, id);
                if let Some(Some(p)) = gone {
                    let present = here(&mut state(), org, &p, (svc.clock)());
                    publish(
                        &svc,
                        org,
                        "presence",
                        &presence_data(&p, &present),
                        Some(&p),
                    )
                    .await;
                }
            });
        }
    }
}

/// Registers a streaming body for `pipeline::send` to pick up once via `STREAM_HEADER`.
pub(crate) fn put_body(body: Body) -> String {
    let mut s = state();
    s.next += 1;
    let id = s.next;
    s.bodies.insert(id, body);
    id.to_string()
}

/// The stream body registered under `id` by a stream handler (taken once by `pipeline::send`).
pub(crate) fn take_body(id: &str) -> Option<Body> {
    id.parse().ok().and_then(|id| state().bodies.remove(&id))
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

fn ok(body: String) -> Reply {
    Reply {
        status: 200,
        body: Some(body),
        headers: vec![],
    }
}

/// `Object.fromEntries(searchParams)[k]`: the last value of the key.
pub(crate) fn query<'a>(ctx: &'a Ctx, k: &str) -> Option<&'a str> {
    query_of(&ctx.query, k)
}

/// `Object.fromEntries(searchParams)[k]` of a parsed query.
pub(crate) fn query_of<'a>(q: &'a [(String, String)], k: &str) -> Option<&'a str> {
    q.iter()
        .rev()
        .find(|(n, _)| n == k)
        .map(|(_, v)| v.as_str())
}

/// `member(user, org)`: `(Number(org), role)`, or 404.
async fn member(app: &App, u: &User, org: &str) -> Result<(SqlValue, String), Fail> {
    let (id, o) = (u.id.clone(), num(org));
    let o2 = o.clone();
    let role = app
        .db
        .call(move |t| Auth::role_in(t, &id, &o2))
        .await
        .map_err(Fail::from)?;
    role.map(|r| (o, r)).ok_or_else(|| http(404, "Not found."))
}

fn org_i64(o: &SqlValue) -> i64 {
    match o {
        SqlValue::Integer(i) => *i,
        SqlValue::Real(f) => *f as i64,
        _ => 0,
    }
}

/// The destructured body `{ ... } = body`: a `null` body throws (500), anything else reads its keys (a non-object has none).
fn fields(ctx: &Ctx) -> Result<Option<&serde_json::Map<String, Value>>, Fail> {
    match &ctx.body {
        Value::Null => Err(internal(
            "TypeError: Cannot destructure the body: it is null",
        )),
        Value::Object(o) => Ok(Some(o)),
        _ => Ok(None),
    }
}

/// `@ana` or `@ana@acme.com` in a text -> the member user ids it names (`mentionsIn`).
pub(crate) fn mentions_in(text: &str, members: &[(String, String)]) -> Vec<String> {
    static RE: OnceLock<Option<regex::bytes::Regex>> = OnceLock::new();
    let Some(re) = RE
        .get_or_init(|| {
            regex::bytes::Regex::new(r"(?i-u)@([A-Za-z0-9_.+-]+(?:@[A-Za-z0-9_.-]+\.[a-z]{2,})?)")
                .ok()
        })
        .as_ref()
    else {
        return vec![];
    };
    let mut hits: Vec<String> = Vec::new();
    for c in re.captures_iter(text.as_bytes()) {
        let t = String::from_utf8_lossy(c.get(1).map_or(&[][..], |m| m.as_bytes())).to_lowercase();
        let t = t.trim_end_matches('.');
        for (user_id, email) in members {
            let e = email.to_lowercase();
            if (e == t || e.split('@').next() == Some(t)) && !hits.contains(user_id) {
                hits.push(user_id.clone());
            }
        }
    }
    hits
}

/// `Number(v)` of a body value.
pub(crate) fn js_number(v: &Value) -> f64 {
    match v {
        Value::Number(n) => n.as_f64().unwrap_or(f64::NAN),
        Value::Bool(b) => f64::from(u8::from(*b)),
        Value::Null => 0.0,
        other => js::number_of_str(&js::string_of(other)),
    }
}

/// `out(r)`: a comment row as the API writes it.
fn comment_out(r: &Row) -> String {
    let mentions = jsvalue::parse(&r.text("mentions"))
        .map_or_else(|_| "null".into(), |v| jsvalue::stringify(&v));
    js::object_raw(vec![
        ("id".into(), col(r, "id")),
        ("project".into(), col(r, "project")),
        ("target".into(), col(r, "target")),
        ("parentId".into(), col(r, "parent_id")),
        ("author".into(), col(r, "author")),
        ("userId".into(), col(r, "user_id")),
        ("body".into(), col(r, "body")),
        ("mentions".into(), mentions),
        ("at".into(), col(r, "created_at")),
    ])
}

fn col(r: &Row, k: &str) -> String {
    r.get(k).map_or_else(|| "null".into(), SqlValue::json)
}

/// `parseInt(v, 10)`: `None` for NaN.
pub(crate) fn parse_int(v: &str) -> Option<f64> {
    let t = js::trim(v);
    let (neg, digits) = match t.as_bytes().first() {
        Some(b'-') => (true, &t[1..]),
        Some(b'+') => (false, &t[1..]),
        _ => (false, t),
    };
    let d: String = digits.chars().take_while(char::is_ascii_digit).collect();
    if d.is_empty() {
        return None;
    }
    let n: f64 = d.parse().ok()?;
    Some(if neg { -n } else { n })
}

fn target_ok(t: &str) -> bool {
    static RE: OnceLock<Option<regex::bytes::Regex>> = OnceLock::new();
    RE.get_or_init(|| crate::hardening::js_regex(TARGET).ok())
        .as_ref()
        .is_some_and(|r| r.is_match(t.as_bytes()))
}

async fn comment(app: &App, ctx: &Ctx, u: &User, org_id: &str) -> Result<Reply, Fail> {
    let b = fields(ctx)?;
    let get = |k: &str| b.and_then(|o| o.get(k));
    let (o, _) = member(app, u, org_id).await?;
    let text = js::trim(&js::string_or_empty(get("body"))).to_string();
    if text.is_empty() {
        return Err(http(400, "Write the comment first."));
    }
    if js::utf16_len(&text) > MAX_BODY {
        return Err(http(413, "A comment is at most 4000 characters."));
    }
    let project = get("project")
        .filter(|v| js::truthy(v))
        .ok_or_else(|| http(400, "Name the schedule the comment belongs to."))?;
    let target = get("target").map_or_else(|| "schedule".to_string(), js::string_of);
    if !target_ok(&target) {
        return Err(http(
            400,
            "The target is schedule, activity:<id>, phase:<code> or thread:<id>.",
        ));
    }
    let project_s = js::string_of(project);
    let parent_n = get("parentId")
        .filter(|v| !v.is_null())
        .map(|p| SqlValue::number(js_number(p)));
    if let Some(pn) = &parent_n {
        let p = app
            .db
            .get(
                "SELECT id, project FROM comments WHERE id = ? AND account_id = ?",
                vec![pn.clone(), o.clone()],
            )
            .await
            .map_err(internal)?;
        if !p
            .is_some_and(|p| matches!(p.get("project"), Some(SqlValue::Text(s)) if *s == project_s))
        {
            return Err(http(404, "The comment you reply to is not here."));
        }
    }
    let members: Vec<(String, String)> = app
        .db
        .all("SELECT m.user_id, u.email FROM members m JOIN users u ON u.id = m.user_id WHERE m.account_id = ?", vec![o.clone()])
        .await
        .map_err(internal)?
        .iter()
        .map(|r| (r.text("user_id"), r.text("email")))
        .collect();
    let mentions = json!(mentions_in(&text, &members)).to_string();
    if get("target").is_some_and(|t| !t.is_string()) {
        return Err(internal(
            "TypeError: Provided value cannot be bound to SQLite parameter",
        ));
    }
    let author = if u.name.is_empty() {
        u.email.clone()
    } else {
        u.name.clone()
    };
    let now = migrate_iso(app);
    let row = app
        .db
        .get(
            "INSERT INTO comments (account_id, user_id, author, project, target, parent_id, body, mentions, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *",
            vec![
                o.clone(),
                SqlValue::Text(u.id.clone()),
                SqlValue::Text(author),
                SqlValue::Text(js::slice_utf16(&project_s, 200)),
                SqlValue::Text(target.clone()),
                parent_n.unwrap_or(SqlValue::Null),
                SqlValue::Text(text),
                SqlValue::Text(mentions),
                SqlValue::Text(now),
            ],
        )
        .await
        .map_err(internal)?
        .ok_or_else(|| internal("INSERT returned no row"))?;
    let proj = row.text("project");
    let data = js::object_raw(vec![
        ("project".into(), json!(proj).to_string()),
        ("target".into(), json!(target).to_string()),
        ("id".into(), col(&row, "id")),
    ]);
    publish(&Svc::of(app), org_i64(&o), "comment", &data, Some(&proj)).await;
    Ok(ok(comment_out(&row)))
}

fn migrate_iso(app: &App) -> String {
    crate::migrate::iso_from_ms((app.clock)())
}

async fn comments(app: &App, ctx: &Ctx, u: &User, org_id: &str) -> Result<Reply, Fail> {
    let (o, _) = member(app, u, org_id).await?;
    let mut sql = "SELECT * FROM comments WHERE account_id = ?".to_string();
    let mut args = vec![o];
    for (k, c) in [("project", "project"), ("target", "target")] {
        if let Some(v) = query(ctx, k).filter(|v| !v.is_empty()) {
            sql.push_str(&format!(" AND {c} = ?"));
            args.push(SqlValue::Text(v.to_string()));
        }
    }
    sql.push_str(" ORDER BY id LIMIT 1000");
    let rows = app.db.all(&sql, args).await.map_err(internal)?;
    let items: Vec<String> = rows.iter().map(comment_out).collect();
    Ok(ok(format!("{{\"comments\":[{}]}}", items.join(","))))
}

async fn remove_comment(app: &App, u: &User, org_id: &str, id: &str) -> Result<Reply, Fail> {
    let (o, role) = member(app, u, org_id).await?;
    let r = app
        .db
        .get(
            "SELECT * FROM comments WHERE id = ? AND account_id = ?",
            vec![num(id), o.clone()],
        )
        .await
        .map_err(internal)?
        .ok_or_else(|| http(404, "Not found."))?;
    if r.text("user_id") != u.id && role != "owner" {
        return Err(http(
            403,
            "Only the author or an owner can delete a comment.",
        ));
    }
    let (rid, o2) = (r.get("id").cloned().unwrap_or(SqlValue::Null), o.clone());
    app.db
        .tx(move |t| {
            t.run(
                "DELETE FROM comments WHERE parent_id = ? AND account_id = ?",
                &[rid.clone(), o2],
            )?;
            t.run("DELETE FROM comments WHERE id = ?", &[rid])?;
            Ok::<(), crate::db::DbError>(())
        })
        .await
        .map_err(internal)?;
    let proj = r.text("project");
    let data = js::object_raw(vec![
        ("project".into(), col(&r, "project")),
        ("target".into(), col(&r, "target")),
        ("id".into(), col(&r, "id")),
        ("removed".into(), "true".into()),
    ]);
    publish(&Svc::of(app), org_i64(&o), "comment", &data, Some(&proj)).await;
    Ok(ok(r#"{"removed":true}"#.into()))
}

async fn feed(app: &App, ctx: &Ctx, u: &User, org_id: &str) -> Result<Reply, Fail> {
    let (o, _) = member(app, u, org_id).await?;
    let project = query(ctx, "project")
        .filter(|p| !p.is_empty())
        .ok_or_else(|| http(400, "Name the schedule."))?;
    let n = query(ctx, "limit")
        .map_or(Some(50.0), parse_int)
        .filter(|n| *n != 0.0)
        .unwrap_or(50.0)
        .clamp(1.0, 200.0) as i64;
    let args = || {
        vec![
            o.clone(),
            SqlValue::Text(project.to_string()),
            SqlValue::Integer(n),
        ]
    };
    let cm = app
        .db
        .all(
            "SELECT * FROM comments WHERE account_id = ? AND project = ? ORDER BY id DESC LIMIT ?",
            args(),
        )
        .await
        .map_err(internal)?;
    let au = app
        .db
        .all(
            "SELECT * FROM audit_log WHERE account_id = ? AND project = ? ORDER BY id DESC LIMIT ?",
            args(),
        )
        .await
        .map_err(internal)?;
    let mut items: Vec<(String, String)> = Vec::new();
    for r in &cm {
        let mentions = jsvalue::parse(&r.text("mentions")).ok();
        let you = mentions
            .as_ref()
            .and_then(JsValue::as_arr)
            .is_some_and(|a| a.iter().any(|m| m.as_str() == Some(u.id.as_str())));
        items.push((
            r.text("created_at"),
            js::object_raw(vec![
                ("kind".into(), "\"comment\"".into()),
                ("at".into(), col(r, "created_at")),
                ("who".into(), col(r, "author")),
                ("text".into(), col(r, "body")),
                ("target".into(), col(r, "target")),
                ("mentionsYou".into(), you.to_string()),
                ("id".into(), col(r, "id")),
            ]),
        ));
    }
    for x in &au {
        let s = |k: &str| match x.get(k) {
            Some(SqlValue::Text(t)) => t.clone(),
            Some(SqlValue::Integer(i)) => i.to_string(),
            _ => String::new(),
        };
        let mut text = s("action");
        if !s("subject").is_empty() {
            text.push(' ');
            text.push_str(&s("subject"));
        }
        if !s("message").is_empty() {
            text.push_str(": ");
            text.push_str(&s("message"));
        }
        items.push((
            x.text("at"),
            js::object_raw(vec![
                ("kind".into(), "\"audit\"".into()),
                ("at".into(), col(x, "at")),
                ("who".into(), col(x, "user")),
                ("text".into(), json!(text).to_string()),
                ("id".into(), col(x, "id")),
            ]),
        ));
    }
    items.sort_by(|a, b| b.0.encode_utf16().cmp(a.0.encode_utf16()));
    items.truncate(n as usize);
    let out: Vec<String> = items.into_iter().map(|(_, j)| j).collect();
    Ok(ok(format!("{{\"items\":[{}]}}", out.join(","))))
}

async fn request_access(app: &App, ctx: &Ctx, u: &User, org_id: &str) -> Result<Reply, Fail> {
    let b = fields(ctx)?;
    let get = |k: &str| b.and_then(|o| o.get(k));
    let o = num(org_id);
    let role = match get("role") {
        None => "viewer".to_string(),
        Some(Value::String(s)) if s == "editor" || s == "viewer" => s.clone(),
        Some(_) => return Err(http(400, "Ask for editor or viewer.")),
    };
    let note = get("note").map_or_else(String::new, js::string_of);
    let db = &app.db;
    if db
        .get("SELECT id FROM accounts WHERE id = ?", vec![o.clone()])
        .await
        .map_err(internal)?
        .is_none()
    {
        return Err(http(404, "Not found."));
    }
    let (id, o2) = (u.id.clone(), o.clone());
    if db
        .call(move |t| Auth::role_in(t, &id, &o2))
        .await
        .map_err(Fail::from)?
        .is_some()
    {
        return Err(http(409, "You already have access."));
    }
    let uid = SqlValue::Text(u.id.clone());
    if db
        .get("SELECT id FROM access_requests WHERE account_id = ? AND user_id = ? AND status = 'pending'", vec![o.clone(), uid.clone()])
        .await
        .map_err(internal)?
        .is_some()
    {
        return Err(http(409, "You already asked; an owner has not answered yet."));
    }
    let r = db
        .get(
            "INSERT INTO access_requests (account_id, user_id, email, role, note, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
            vec![
                o,
                uid,
                SqlValue::Text(u.email.clone()),
                SqlValue::Text(role),
                SqlValue::Text(js::slice_utf16(&note, 500)),
                SqlValue::Text(migrate_iso(app)),
            ],
        )
        .await
        .map_err(internal)?
        .ok_or_else(|| internal("INSERT returned no row"))?;
    Ok(ok(js::object_raw(vec![
        ("id".into(), col(&r, "id")),
        ("status".into(), "\"pending\"".into()),
    ])))
}

async fn access_requests(app: &App, ctx: &Ctx, u: &User, org_id: &str) -> Result<Reply, Fail> {
    let (o, role) = member(app, u, org_id).await?;
    if role != "owner" {
        return Err(http(403, "Only an owner sees access requests."));
    }
    let status = query(ctx, "status").unwrap_or("pending");
    let rows = app
        .db
        .all(
            "SELECT * FROM access_requests WHERE account_id = ? AND status = ? ORDER BY id",
            vec![o, SqlValue::Text(status.into())],
        )
        .await
        .map_err(internal)?;
    let items: Vec<String> = rows
        .iter()
        .map(|r| {
            js::object_raw(vec![
                ("id".into(), col(r, "id")),
                ("email".into(), col(r, "email")),
                ("role".into(), col(r, "role")),
                ("note".into(), col(r, "note")),
                ("status".into(), col(r, "status")),
                ("at".into(), col(r, "created_at")),
            ])
        })
        .collect();
    Ok(ok(format!("{{\"requests\":[{}]}}", items.join(","))))
}

async fn decide(
    app: &App,
    ctx: &Ctx,
    u: &User,
    org_id: &str,
    id: &str,
    approve: bool,
) -> Result<Reply, Fail> {
    let role = match &ctx.body {
        Value::Null => {
            return Err(internal(
                "TypeError: Cannot read properties of null (reading 'role')",
            ));
        }
        Value::Object(o) => o.get("role").cloned(),
        _ => None,
    };
    let (o, mine) = member(app, u, org_id).await?;
    if mine != "owner" {
        return Err(http(403, "Only an owner decides access requests."));
    }
    let (rid, uid, at) = (num(id), u.id.clone(), migrate_iso(app));
    app.db
        .tx(move |t| -> R<String> {
            let r = t
                .get("SELECT * FROM access_requests WHERE id = ? AND account_id = ?", &[rid, o.clone()])
                ?
                .ok_or_else(|| E::Http(404, "Not found.".into()))?;
            let status = r.text("status");
            if status != "pending" {
                return refuse(409, &format!("This request was already {status}."));
            }
            let grant = match role.as_ref().filter(|v| js::truthy(v)) {
                Some(v) => v.clone(),
                None => r.get("role").map_or(Value::Null, |v| match v {
                    SqlValue::Text(s) => json!(s),
                    other => serde_json::from_str(&other.json()).unwrap_or(Value::Null),
                }),
            };
            let grant_ok = matches!(grant.as_str(), Some("editor" | "viewer"));
            if approve && !grant_ok {
                return refuse(400, "Grant editor or viewer.");
            }
            let rid = r.get("id").cloned().unwrap_or(SqlValue::Null);
            t.run(
                "UPDATE access_requests SET status = ?, decided_by = ?, decided_at = ? WHERE id = ?",
                &[SqlValue::Text(if approve { "approved" } else { "refused" }.into()), SqlValue::Text(uid.clone()), SqlValue::Text(at.clone()), rid],
            )?;
            if approve {
                let g = grant.as_str().unwrap_or_default().to_string();
                t.run(
                    "INSERT INTO members (account_id, user_id, role, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (account_id, user_id) DO NOTHING",
                    &[o, r.get("user_id").cloned().unwrap_or(SqlValue::Null), SqlValue::Text(g.clone()), SqlValue::Text(at)],
                )?;
                return Ok(js::object(vec![("status".into(), json!("approved")), ("role".into(), json!(g))]));
            }
            Ok(r#"{"status":"refused","role":null}"#.into())
        })
        .await
        .map(ok)
        .map_err(Fail::from)
}

async fn heartbeat(app: &App, ctx: &Ctx, u: &User, org_id: &str) -> Result<Reply, Fail> {
    let b = fields(ctx)?;
    let get = |k: &str| b.and_then(|o| o.get(k));
    let (o, _) = member(app, u, org_id).await?;
    let project = get("project")
        .filter(|v| js::truthy(v))
        .ok_or_else(|| http(400, "Name the schedule."))?;
    let p = js::string_of(project);
    let focus = get("focus")
        .filter(|v| !v.is_null())
        .map(|f| js::slice_utf16(&js::string_of(f), 80));
    let (org, now) = (org_i64(&o), (app.clock)());
    let name = if u.name.is_empty() {
        u.email.clone()
    } else {
        u.name.clone()
    };
    let (was, present) = {
        let mut st = state();
        let was = here(&mut st, org, &p, now);
        let m = st.presence.entry(format!("{org}|{p}")).or_default();
        let entry = Present {
            user_id: u.id.clone(),
            name,
            focus,
            at: now,
        };
        match m.iter_mut().find(|x| x.user_id == u.id) {
            Some(slot) => *slot = entry,
            None => m.push(entry),
        }
        (was, here(&mut st, org, &p, now))
    };
    if present != was {
        publish(
            &Svc::of(app),
            org,
            "presence",
            &presence_data(&p, &present),
            Some(&p),
        )
        .await;
    }
    Ok(ok(format!("{{\"present\":{present}}}")))
}

async fn who(app: &App, ctx: &Ctx, u: &User, org_id: &str) -> Result<Reply, Fail> {
    let (o, _) = member(app, u, org_id).await?;
    let p = query(ctx, "project").unwrap_or("undefined");
    let present = here(&mut state(), org_i64(&o), p, (app.clock)());
    Ok(ok(format!("{{\"present\":{present}}}")))
}

async fn stream(app: &App, ctx: &Ctx, u: &User, org_id: &str) -> Result<Reply, Fail> {
    let (o, _) = member(app, u, org_id).await?;
    let org = org_i64(&o);
    let p = query(ctx, "project")
        .filter(|p| !p.is_empty())
        .map(|p| js::slice_utf16(p, 200));
    let svc = Svc::of(app);
    let id = {
        let mut st = state();
        let n = st
            .streams
            .get(&org)
            .map_or(0, |l| l.iter().filter(|s| s.user_id == u.id).count());
        if n >= MAX_STREAMS {
            return Err(http(
                429,
                "Too many live connections for one person: close a tab.",
            ));
        }
        st.next += 1;
        let id = st.next;
        let (tx, mut rx) = unbounded_channel::<Bytes>();
        let (mut sender, body) =
            http_body_util::Channel::<Bytes, std::convert::Infallible>::new(16);
        tokio::spawn(async move {
            while let Some(b) = rx.recv().await {
                if sender.send_data(b).await.is_err() {
                    break;
                }
            }
        });
        let hello = js::object(vec![
            ("userId".into(), json!(u.id)),
            ("org".into(), json!(org)),
            ("project".into(), json!(p)),
        ]);
        let _gone = tx.send(Bytes::from(format!(
            "retry: 5000\n\n{}",
            frame("hello", &hello)
        )));
        st.streams.entry(org).or_default().push(Listener {
            id,
            user_id: u.id.clone(),
            session: ctx.session.clone(),
            project: p.clone(),
            tx,
        });
        let guard = Closed {
            svc: svc.clone(),
            org,
            id,
        };
        let body = body.map_frame(move |f| {
            let _keep = &guard;
            f
        });
        st.bodies.insert(id, Body::new(body));
        if st.pinger.is_none() {
            st.pinger = Some(id);
            let svc = svc.clone();
            tokio::spawn(async move {
                loop {
                    tokio::time::sleep(std::time::Duration::from_millis(PING_MS)).await;
                    if state().pinger != Some(id) {
                        break;
                    }
                    ping(&svc).await;
                }
            });
        }
        if let Some(p) = &p {
            let name = if u.name.is_empty() {
                u.email.clone()
            } else {
                u.name.clone()
            };
            let now = (app.clock)();
            let m = st.presence.entry(format!("{org}|{p}")).or_default();
            if !m.iter().any(|x| x.user_id == u.id) {
                m.push(Present {
                    user_id: u.id.clone(),
                    name,
                    focus: None,
                    at: now,
                });
            }
        }
        id
    };
    if let Some(p) = &p {
        let present = here(&mut state(), org, p, (app.clock)());
        publish(&svc, org, "presence", &presence_data(p, &present), Some(p)).await;
    }
    Ok(Reply {
        status: 200,
        body: None,
        headers: vec![
            ("content-type", "text/event-stream; charset=utf-8".into()),
            ("cache-control", "no-store".into()),
            ("connection", "keep-alive".into()),
            ("x-accel-buffering", "no".into()),
            (STREAM_HEADER, id.to_string()),
        ],
    })
}

/// index.mjs `ORG_WRITE`: a write of the organisation that is not a record save tells the streams (`change`).
pub(crate) async fn org_write(app: &App, method: &str, path: &str, user: Option<&User>) {
    static RE: OnceLock<Option<regex::Regex>> = OnceLock::new();
    let Some(re) = RE
        .get_or_init(|| {
            regex::Regex::new(r"^/api/orgs/([0-9]+)/(plan|members|invites|access-requests|sso|subdomain|alerts|webhooks)(?:$|[^A-Za-z0-9_])").ok()
        })
        .as_ref()
    else {
        return;
    };
    if method == "GET" {
        return;
    }
    let Some(c) = re.captures(path) else { return };
    let (org, area) = (
        c.get(1).map_or("", |m| m.as_str()),
        c.get(2).map_or("", |m| m.as_str()),
    );
    let Some(org) = org.parse::<f64>().ok().filter(|f| f.abs() < 9.0e15) else {
        return;
    };
    let by = user.map_or(Value::Null, |u| {
        json!(if u.name.is_empty() { &u.email } else { &u.name })
    });
    let data = js::object(vec![("area".into(), json!(area)), ("by".into(), by)]);
    publish(&Svc::of(app), org as i64, "change", &data, None).await;
}

/// Drop all open SSE stream senders so graceful server shutdown completes immediately.
pub fn close_all_streams() {
    let mut st = state();
    st.streams.clear();
    st.presence.clear();
    st.bodies.clear();
    st.pinger = None;
}

/// The collab routes; `m` holds the capture groups.
pub(crate) async fn answer(app: &App, port: Port, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let u = ctx
        .user
        .as_ref()
        .ok_or_else(|| internal("signed-in route without a user"))?;
    let g = |i: usize| m.get(i).map_or("", String::as_str);
    match port {
        Port::Comments => comments(app, ctx, u, g(1)).await,
        Port::CommentAdd => comment(app, ctx, u, g(1)).await,
        Port::CommentRemove => remove_comment(app, u, g(1), g(2)).await,
        Port::Feed => feed(app, ctx, u, g(1)).await,
        Port::AccessRequests => access_requests(app, ctx, u, g(1)).await,
        Port::AccessRequest => request_access(app, ctx, u, g(1)).await,
        Port::AccessDecide => decide(app, ctx, u, g(1), g(2), g(3) == "approve").await,
        Port::Presence => who(app, ctx, u, g(1)).await,
        Port::Heartbeat => heartbeat(app, ctx, u, g(1)).await,
        Port::Stream => stream(app, ctx, u, g(1)).await,
        other => Err(internal(format!("{other:?} is not a collab route"))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mentions_and_parse_int() {
        let members = vec![
            ("u1".to_string(), "Ana@Acme.com".to_string()),
            ("u2".to_string(), "bo@x.test".to_string()),
        ];
        assert_eq!(
            mentions_in("hi @ana. and @BO@x.test, @nobody", &members),
            vec!["u1", "u2"]
        );
        assert_eq!(mentions_in("@ana @ana", &members), vec!["u1"]);
        assert_eq!(parse_int(" 12abc"), Some(12.0));
        assert_eq!(parse_int("-3"), Some(-3.0));
        assert_eq!(parse_int("abc"), None);
        assert_eq!(frame("hello", "{}"), "event: hello\ndata: {}\n\n");
        assert!(
            target_ok("activity:A1.2")
                && !target_ok("activity:")
                && target_ok("schedule")
                && !target_ok("x")
        );
    }
}
