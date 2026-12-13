//! Feedback inbox (F204, the Solvarium port of Clausarium F307), twin of `server/feedback.mjs` (the Node reference; the parity gate
//! sends `app/scripts/server-rs/13-feedback.mjs` to both).
//!
//!   POST  /api/feedback                 { text, orgId?, screen?, url?, context?, pins? } -> { id, orgId, status, createdAt }
//!   GET   /api/feedback?org=&status=&page=&limit=           -> { rows, total, page, limit }
//!   PATCH /api/feedback/:id             { status }          -> the row
//!   GET   /api/feedback/export?org=&status=&format=csv|json -> a download (at most 5000 rows)
//!
//! Who: anyone signed in sends (20 notes an hour). A server admin (`SCHEDMATE_ADMIN_EMAILS`) reads every note; the owner of an
//! organisation reads the notes sent to it; a non-member gets 404, another member 403. Tenant: the note belongs to `orgId` (the
//! sender must be a member), else to the tenant host when the sender is a member there, else to no organisation (admins only).
//! Refuses (400): text not 1..4000 characters, a screen not `F<n>`, url over 500, more than 5 pins, a pin without a selector of at
//! most 300 characters, a note over 1000, a label over 120, an intent outside wrong / missing / unclear / idea. The url loses every
//! query or hash pair whose key looks like a secret; context and pins are rebuilt from known fields only.

use crate::auth::{Auth, User, num};
use crate::db::{Row, SqlValue};
use crate::pipeline::{App, Ctx, Fail, Reply, file_reply};
use crate::{crypto, js, migrate};
use serde_json::{Value, json};

/// The four routes of the inbox.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Op {
    /// POST /api/feedback
    Send,
    /// GET /api/feedback
    List,
    /// PATCH /api/feedback/:id
    Status,
    /// GET /api/feedback/export
    Export,
}

const RATE: (i64, i64) = (20, 3_600_000);
/// The stored statuses; EXT-009: in the order of the shared inbox states (yravg-feedback-core `STATUSES`) they stand for.
const STATUSES: [&str; 4] = ["open", "triaged", "done", "wontfix"];
const MSG_STATUS: &str = "status must be open, in_progress, fixed or wont_fix.";

/// The stored status for a shared (open, in_progress, fixed, wont_fix) or legacy name; `None` for anything else.
pub fn db_status(s: &str) -> Option<&'static str> {
    if let Some(i) = yravg_feedback_core::STATUSES.iter().position(|x| *x == s) {
        return STATUSES.get(i).copied();
    }
    STATUSES.iter().find(|x| **x == s).copied()
}

/// The shared name of a stored status (an unknown value passes through).
pub fn api_status(s: &str) -> String {
    match STATUSES.iter().position(|x| *x == s) {
        Some(i) => yravg_feedback_core::STATUSES
            .get(i)
            .copied()
            .unwrap_or(s)
            .to_string(),
        None => s.to_string(),
    }
}
const INTENTS: [&str; 4] = ["wrong", "missing", "unclear", "idea"];
const SECRET_KEYS: [&str; 8] = [
    "token", "secret", "pass", "key", "session", "auth", "code", "sig",
];
const EXPORT_MAX: i64 = 5000;
const COLUMNS: &str = "f.id, f.org_id, f.body, f.screen, f.url, f.context_json, f.pins_json, f.status, f.status_note, f.fix_commit, f.status_by, f.created_at, f.updated_at, u.name, u.email";

fn http(status: u16, message: &str) -> Fail {
    Fail::Http {
        status,
        message: message.to_string(),
    }
}

fn db_fail(e: impl std::fmt::Display) -> Fail {
    Fail::Internal(e.to_string())
}

/// A validated note: the text and the JSON texts the server stores.
#[derive(Debug, PartialEq, Eq)]
pub struct Note {
    /// the trimmed text
    pub text: String,
    /// `F<n>` or empty
    pub screen: String,
    /// the url without secret-looking pairs
    pub url: String,
    /// `{"viewport":{"w","h"},"theme","appVersion","lang"}`
    pub context: String,
    /// `[{"n","selector","screen","intent","label","note"}]`
    pub pins: String,
}

fn get<'a>(o: &'a Value, k: &str) -> Option<&'a Value> {
    o.as_object().and_then(|m| m.get(k))
}

/// `typeof v === 'string' ? v : ''`
fn str_of(v: Option<&Value>) -> &str {
    v.and_then(Value::as_str).unwrap_or("")
}

/// `/^F\d{1,4}$/`
fn screen_ok(s: &str) -> bool {
    let d = s.strip_prefix('F').unwrap_or("");
    !d.is_empty() && d.len() <= 4 && d.bytes().all(|b| b.is_ascii_digit())
}

fn all_match(s: &str, max: usize, ok: impl Fn(char) -> bool) -> bool {
    s.chars().count() <= max && s.chars().all(ok)
}

/// `/token|secret|pass|key|session|auth|code|sig/i` on the key of one `k=v` pair (ASCII case only, as JS without the u flag).
fn secret_key(pair: &str) -> bool {
    let k = pair.split('=').next().unwrap_or("").to_ascii_lowercase();
    SECRET_KEYS.iter().any(|s| k.contains(s))
}

fn keep_pairs(part: &str) -> String {
    part.split('&')
        .filter(|p| !secret_key(p))
        .collect::<Vec<_>>()
        .join("&")
}

/// The url with every query and hash pair whose key looks like a secret removed; an emptied query or hash goes too.
pub fn clean_url(u: &str) -> String {
    let (base, hash) = match u.split_once('#') {
        Some((b, h)) => (b, Some(h)),
        None => (u, None),
    };
    let (path, query) = match base.split_once('?') {
        Some((p, q)) => (p, Some(q)),
        None => (base, None),
    };
    let mut out = path.to_string();
    if let Some(q) = query.map(keep_pairs).filter(|q| !q.is_empty()) {
        out.push('?');
        out.push_str(&q);
    }
    if let Some(h) = hash.map(keep_pairs).filter(|h| !h.is_empty()) {
        out.push('#');
        out.push_str(&h);
    }
    out
}

/// A whole number in 0..=100000, else 0.
fn dim(v: Option<&Value>) -> i64 {
    match v.and_then(Value::as_f64) {
        Some(f) if f.fract() == 0.0 && (0.0..=100_000.0).contains(&f) => f as i64,
        _ => 0,
    }
}

fn context_json(c: Option<&Value>) -> String {
    let c = c.filter(|v| v.is_object()).cloned().unwrap_or(json!({}));
    let vp = get(&c, "viewport").cloned().unwrap_or(Value::Null);
    let theme = str_of(get(&c, "theme"));
    let theme = if theme == "light" || theme == "dark" {
        theme
    } else {
        ""
    };
    let ver = str_of(get(&c, "appVersion"));
    let ver = if all_match(ver, 40, |ch| {
        ch.is_ascii_alphanumeric() || "_.+-".contains(ch)
    }) {
        ver
    } else {
        ""
    };
    let lang = str_of(get(&c, "lang"));
    let lang = if lang_ok(lang) { lang } else { "" };
    js::object_raw(vec![
        (
            "viewport".into(),
            format!(
                "{{\"w\":{},\"h\":{}}}",
                dim(get(&vp, "w")),
                dim(get(&vp, "h"))
            ),
        ),
        ("theme".into(), json!(theme).to_string()),
        ("appVersion".into(), json!(ver).to_string()),
        ("lang".into(), json!(lang).to_string()),
    ])
}

/// `/^[a-z]{2}(-[A-Za-z]{2})?$/`
fn lang_ok(s: &str) -> bool {
    let b = s.as_bytes();
    let two = |x: &[u8]| x.len() == 2 && x.iter().all(u8::is_ascii_alphabetic);
    match b.len() {
        2 => b.iter().all(u8::is_ascii_lowercase),
        5 => {
            b.get(..2)
                .is_some_and(|x| x.iter().all(u8::is_ascii_lowercase))
                && b.get(2) == Some(&b'-')
                && b.get(3..).is_some_and(two)
        }
        _ => false,
    }
}

fn pin_json(i: usize, p: &Value) -> Result<String, String> {
    let selector = js::trim(str_of(get(p, "selector")));
    if selector.is_empty() || js::utf16_len(selector) > 300 {
        return Err("Each pin needs a selector of at most 300 characters.".into());
    }
    let note = js::trim(str_of(get(p, "note")));
    if js::utf16_len(note) > 1000 {
        return Err("A pin note may have at most 1000 characters.".into());
    }
    let label = js::trim(str_of(get(p, "label")));
    if js::utf16_len(label) > 120 {
        return Err("A pin label may have at most 120 characters.".into());
    }
    let intent = str_of(get(p, "intent"));
    if !INTENTS.contains(&intent) {
        return Err("intent must be wrong, missing, unclear or idea.".into());
    }
    let screen = str_of(get(p, "screen"));
    if !screen.is_empty() && !screen_ok(screen) {
        return Err("screen must look like F12.".into());
    }
    Ok(js::object(vec![
        ("n".into(), json!(i + 1)),
        ("selector".into(), json!(selector)),
        ("screen".into(), json!(screen)),
        ("intent".into(), json!(intent)),
        ("label".into(), json!(label)),
        ("note".into(), json!(note)),
    ]))
}

/// The note of a POST body, or the 400 message.
pub fn validate(b: &Value) -> Result<Note, String> {
    let text = js::trim(str_of(get(b, "text")));
    if text.is_empty() || js::utf16_len(text) > 4000 {
        return Err("Write the note: 1 to 4000 characters.".into());
    }
    let screen = str_of(get(b, "screen"));
    if !screen.is_empty() && !screen_ok(screen) {
        return Err("screen must look like F12.".into());
    }
    let url = str_of(get(b, "url"));
    if js::utf16_len(url) > 500 {
        return Err("url may have at most 500 characters.".into());
    }
    let pins = match get(b, "pins") {
        None | Some(Value::Null) => vec![],
        Some(Value::Array(a)) => a.clone(),
        Some(_) => return Err("pins must be a list.".into()),
    };
    if pins.len() > 5 {
        return Err("At most 5 pins per note.".into());
    }
    let pins = pins
        .iter()
        .enumerate()
        .map(|(i, p)| pin_json(i, p))
        .collect::<Result<Vec<_>, _>>()?;
    Ok(Note {
        text: text.to_string(),
        screen: screen.to_string(),
        url: clean_url(url),
        context: context_json(get(b, "context")),
        pins: format!("[{}]", pins.join(",")),
    })
}

/// One CSV cell: a leading `= + - @` tab or CR gets a `'` (no formula in a spreadsheet), then quotes when needed.
pub fn csv_cell(v: &str) -> String {
    let s = if v.starts_with(['=', '+', '-', '@', '\t', '\r']) {
        format!("'{v}")
    } else {
        v.to_string()
    };
    if s.contains(['"', ',', '\r', '\n']) {
        format!("\"{}\"", s.replace('"', "\"\""))
    } else {
        s
    }
}

/// `#n [intent] selector - note`, joined by ` | `.
fn pins_text(pins_json: &str) -> String {
    let v: Value = serde_json::from_str(pins_json).unwrap_or(Value::Null);
    v.as_array()
        .map(|a| {
            a.iter()
                .map(|p| {
                    let note = str_of(get(p, "note"));
                    format!(
                        "#{} [{}] {}{}",
                        get(p, "n").and_then(Value::as_i64).unwrap_or(0),
                        str_of(get(p, "intent")),
                        str_of(get(p, "selector")),
                        if note.is_empty() {
                            String::new()
                        } else {
                            format!(" - {note}")
                        }
                    )
                })
                .collect::<Vec<_>>()
                .join(" | ")
        })
        .unwrap_or_default()
}

fn org_json(r: &Row) -> String {
    match r.get("org_id") {
        Some(SqlValue::Integer(i)) => i.to_string(),
        _ => "null".into(),
    }
}

/// A stored text that must be JSON; anything else (never written by this module) reads as `fallback`.
fn stored_json(r: &Row, k: &str, fallback: &str) -> String {
    let t = r.text(k);
    if serde_json::from_str::<Value>(&t).is_ok() {
        t
    } else {
        fallback.into()
    }
}

fn row_json(r: &Row) -> String {
    js::object_raw(vec![
        ("id".into(), json!(r.text("id")).to_string()),
        ("orgId".into(), org_json(r)),
        ("author".into(), json!(r.text("name")).to_string()),
        ("email".into(), json!(r.text("email")).to_string()),
        ("text".into(), json!(r.text("body")).to_string()),
        ("screen".into(), json!(r.text("screen")).to_string()),
        ("url".into(), json!(r.text("url")).to_string()),
        ("context".into(), stored_json(r, "context_json", "{}")),
        ("pins".into(), stored_json(r, "pins_json", "[]")),
        (
            "status".into(),
            json!(api_status(&r.text("status"))).to_string(),
        ),
        ("note".into(), json!(r.text("status_note")).to_string()),
        ("commit".into(), json!(r.text("fix_commit")).to_string()),
        ("by".into(), json!(r.text("status_by")).to_string()),
        ("createdAt".into(), json!(r.text("created_at")).to_string()),
        ("updatedAt".into(), json!(r.text("updated_at")).to_string()),
    ])
}

fn csv(rows: &[Row]) -> String {
    let head = "id,status,created_at,updated_at,org_id,author,email,screen,url,text,pins";
    let mut out = vec![head.to_string()];
    for r in rows {
        let org = org_json(r);
        let cells = [
            r.text("id"),
            api_status(&r.text("status")),
            r.text("created_at"),
            r.text("updated_at"),
            if org == "null" { String::new() } else { org },
            r.text("name"),
            r.text("email"),
            r.text("screen"),
            r.text("url"),
            r.text("body"),
            pins_text(&r.text("pins_json")),
        ];
        out.push(
            cells
                .iter()
                .map(|c| csv_cell(c))
                .collect::<Vec<_>>()
                .join(","),
        );
    }
    out.join("\r\n") + "\r\n"
}

async fn role_in(app: &App, u: &User, org: &str) -> Result<Option<String>, Fail> {
    let (id, o) = (u.id.clone(), num(org));
    app.db
        .call(move |t| Auth::role_in(t, &id, &o))
        .await
        .map_err(db_fail)
}

fn is_admin(app: &App, u: &User) -> bool {
    app.auth.is_admin(&u.email.to_lowercase())
}

/// `/^\d{1,15}$/`
fn org_id_ok(s: &str) -> bool {
    !s.is_empty() && s.len() <= 15 && s.bytes().all(|b| b.is_ascii_digit())
}

/// The organisation filter a reader may use: `None` = every note (server admins only).
async fn reader(app: &App, u: &User, org: &str, row: bool) -> Result<Option<String>, Fail> {
    if org.is_empty() {
        return if is_admin(app, u) {
            Ok(None)
        } else if row {
            Err(http(404, "Not found."))
        } else {
            Err(http(
                403,
                "Pick an organisation: only its owner reads its feedback.",
            ))
        };
    }
    if !org_id_ok(org) {
        return Err(http(400, "org must be an organisation id."));
    }
    if is_admin(app, u) {
        return Ok(Some(org.to_string()));
    }
    match role_in(app, u, org).await?.as_deref() {
        None => Err(http(404, "Not found.")),
        Some("owner") => Ok(Some(org.to_string())),
        Some(_) => Err(http(403, "Only the organisation owner reads feedback.")),
    }
}

fn query<'a>(ctx: &'a Ctx, k: &str) -> &'a str {
    ctx.query
        .iter()
        .find(|(n, _)| n == k)
        .map_or("", |(_, v)| v.as_str())
}

/// `/^\d{1,n}$/` as a number, else `None`.
fn digits(s: &str, n: usize) -> Option<i64> {
    if s.is_empty() || s.len() > n || !s.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    s.parse().ok()
}

/// The WHERE clause and its parameters for an organisation (or every one) and a status (or every one).
fn filter(org: Option<&str>, status: &str) -> Result<(String, Vec<SqlValue>), Fail> {
    let stored = if status.is_empty() {
        ""
    } else {
        db_status(status).ok_or_else(|| http(400, MSG_STATUS))?
    };
    let mut w = vec!["1 = 1".to_string()];
    let mut p = vec![];
    if let Some(o) = org {
        w.push("f.org_id = ?".into());
        p.push(num(o));
    }
    if !status.is_empty() {
        w.push("f.status = ?".into());
        p.push(SqlValue::Text(stored.into()));
    }
    Ok((w.join(" AND "), p))
}

async fn select(
    app: &App,
    wh: &str,
    mut p: Vec<SqlValue>,
    limit: i64,
    offset: i64,
) -> Result<Vec<Row>, Fail> {
    p.push(SqlValue::Integer(limit));
    p.push(SqlValue::Integer(offset));
    app.db
        .all(
            &format!("SELECT {COLUMNS} FROM feedback f LEFT JOIN users u ON u.id = f.user_id WHERE {wh} ORDER BY f.created_at DESC, f.id DESC LIMIT ? OFFSET ?"),
            p,
        )
        .await
        .map_err(db_fail)
}

async fn by_id(app: &App, id: &str) -> Result<Option<Row>, Fail> {
    app.db
        .get(
            &format!("SELECT {COLUMNS} FROM feedback f LEFT JOIN users u ON u.id = f.user_id WHERE f.id = ?"),
            vec![SqlValue::Text(id.into())],
        )
        .await
        .map_err(db_fail)
}

fn body_obj(ctx: &Ctx) -> Value {
    if ctx.body.is_object() {
        ctx.body.clone()
    } else {
        json!({})
    }
}

fn ok(body: String) -> Reply {
    Reply {
        status: 200,
        body: Some(body),
        headers: vec![],
    }
}

async fn send(app: &App, ctx: &Ctx, u: &User) -> Result<Reply, Fail> {
    let b = body_obj(ctx);
    let note = validate(&b).map_err(|e| http(400, &e))?;
    let asked = match get(&b, "orgId") {
        None | Some(Value::Null) => String::new(),
        Some(v) => js::string_of(v),
    };
    let org = if !asked.is_empty() {
        if !org_id_ok(&asked) {
            return Err(http(400, "orgId must be an organisation id."));
        }
        if role_in(app, u, &asked).await?.is_none() {
            return Err(http(404, "Not found."));
        }
        Some(asked)
    } else if let Some(t) = ctx.tenant.as_deref() {
        role_in(app, u, t).await?.map(|_| t.to_string())
    } else {
        None
    };
    let now = (app.clock)();
    let (at, since) = (
        migrate::iso_from_ms(now),
        migrate::iso_from_ms(now - RATE.1),
    );
    let n = app
        .db
        .get(
            "SELECT COUNT(*) AS n FROM feedback WHERE user_id = ? AND created_at > ?",
            vec![SqlValue::Text(u.id.clone()), SqlValue::Text(since)],
        )
        .await
        .map_err(db_fail)?
        .map_or(0, |r| js::number_of_str(&r.text("n")) as i64);
    if n >= RATE.0 {
        return Err(http(429, "You can send 20 notes an hour."));
    }
    let id = format!(
        "FB-{}",
        crypto::hex(&crypto::random_bytes(6).map_err(db_fail)?)
    );
    let org_v = org.as_deref().map_or(SqlValue::Null, num);
    app.db
        .run(
            "INSERT INTO feedback (id, org_id, user_id, body, screen, url, context_json, pins_json, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)",
            vec![
                SqlValue::Text(id.clone()),
                org_v,
                SqlValue::Text(u.id.clone()),
                SqlValue::Text(note.text),
                SqlValue::Text(note.screen),
                SqlValue::Text(note.url),
                SqlValue::Text(note.context),
                SqlValue::Text(note.pins),
                SqlValue::Text(at.clone()),
                SqlValue::Text(at.clone()),
            ],
        )
        .await
        .map_err(db_fail)?;
    Ok(ok(js::object_raw(vec![
        ("id".into(), json!(id).to_string()),
        (
            "orgId".into(),
            org.as_deref()
                .and_then(|o| o.parse::<i64>().ok())
                .map_or_else(|| "null".into(), |o| o.to_string()),
        ),
        ("status".into(), "\"open\"".into()),
        ("createdAt".into(), json!(at).to_string()),
    ])))
}

async fn list(app: &App, ctx: &Ctx, u: &User) -> Result<Reply, Fail> {
    let org = reader(app, u, query(ctx, "org"), false).await?;
    let (wh, p) = filter(org.as_deref(), query(ctx, "status"))?;
    let page = digits(query(ctx, "page"), 6).unwrap_or(1).max(1);
    let limit = digits(query(ctx, "limit"), 4).unwrap_or(50).clamp(1, 200);
    let total = app
        .db
        .get(
            &format!("SELECT COUNT(*) AS n FROM feedback f WHERE {wh}"),
            p.clone(),
        )
        .await
        .map_err(db_fail)?
        .map_or(0, |r| js::number_of_str(&r.text("n")) as i64);
    let rows = select(app, &wh, p, limit, (page - 1) * limit).await?;
    let rows: Vec<String> = rows.iter().map(row_json).collect();
    Ok(ok(js::object_raw(vec![
        ("rows".into(), format!("[{}]", rows.join(","))),
        ("total".into(), total.to_string()),
        ("page".into(), page.to_string()),
        ("limit".into(), limit.to_string()),
    ])))
}

async fn set_status(app: &App, ctx: &Ctx, u: &User, id: &str) -> Result<Reply, Fail> {
    let b = body_obj(ctx);
    let status = db_status(str_of(get(&b, "status"))).ok_or_else(|| http(400, MSG_STATUS))?;
    let note = js::trim(str_of(get(&b, "note")));
    let commit = js::trim(str_of(get(&b, "commit")));
    let by = js::trim(str_of(get(&b, "by")));
    if js::utf16_len(note) > yravg_feedback_core::MAX_LINE {
        return Err(http(400, "note may have at most 600 characters."));
    }
    if !yravg_feedback_core::valid_commit(commit) {
        return Err(http(400, "commit must be empty or 7 to 40 hex characters."));
    }
    if js::utf16_len(by) > 80 {
        return Err(http(400, "by may have at most 80 characters."));
    }
    let by = if by.is_empty() { u.email.as_str() } else { by };
    let r = by_id(app, id)
        .await?
        .ok_or_else(|| http(404, "Not found."))?;
    let org = org_json(&r);
    reader(app, u, if org == "null" { "" } else { &org }, true).await?;
    app.db
        .run(
            "UPDATE feedback SET status = ?, status_note = ?, fix_commit = ?, status_by = ?, updated_at = ? WHERE id = ?",
            vec![
                SqlValue::Text(status.into()),
                SqlValue::Text(note.into()),
                SqlValue::Text(commit.into()),
                SqlValue::Text(by.into()),
                SqlValue::Text(migrate::iso_from_ms((app.clock)())),
                SqlValue::Text(id.into()),
            ],
        )
        .await
        .map_err(db_fail)?;
    let r = by_id(app, id)
        .await?
        .ok_or_else(|| http(404, "Not found."))?;
    Ok(ok(row_json(&r)))
}

async fn export(app: &App, ctx: &Ctx, u: &User) -> Result<Reply, Fail> {
    let org = reader(app, u, query(ctx, "org"), false).await?;
    let format = match query(ctx, "format") {
        "" => "csv",
        f => f,
    };
    if format != "csv" && format != "json" {
        return Err(http(400, "format must be csv or json."));
    }
    let (wh, p) = filter(org.as_deref(), query(ctx, "status"))?;
    let rows = select(app, &wh, p, EXPORT_MAX, 0).await?;
    Ok(if format == "csv" {
        file_reply(
            "solvarium-feedback.csv",
            "text/csv; charset=utf-8",
            csv(&rows).as_bytes(),
        )
    } else {
        let items: Vec<String> = rows.iter().map(row_json).collect();
        file_reply(
            "solvarium-feedback.json",
            "application/json; charset=utf-8",
            format!("{{\"rows\":[{}]}}", items.join(",")).as_bytes(),
        )
    })
}

/// Answer one inbox route (`m[1]` = the note id of PATCH).
pub(crate) async fn answer(app: &App, op: Op, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let u = ctx
        .user
        .as_ref()
        .ok_or_else(|| http(401, "Sign in first."))?;
    match op {
        Op::Send => send(app, ctx, u).await,
        Op::List => list(app, ctx, u).await,
        Op::Status => set_status(app, ctx, u, m.get(1).map_or("", String::as_str)).await,
        Op::Export => export(app, ctx, u).await,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn err(b: Value) -> String {
        validate(&b).err().unwrap_or_default()
    }

    #[test]
    fn validate_rebuilds_the_note() {
        let n = validate(&json!({
            "text": "  The total is wrong  ",
            "screen": "F204",
            "url": "/app?token=abc&x=1#r=204&session=s1",
            "context": { "viewport": { "w": 1440, "h": 900.5 }, "theme": "dark", "appVersion": "1.2.3", "lang": "en", "extra": 1 },
            "pins": [{ "selector": " #f204-list > li:nth-child(2) ", "intent": "wrong", "note": "sum", "screen": "F12", "junk": true }]
        }))
        .unwrap_or_else(|e| Note {
            text: e,
            screen: String::new(),
            url: String::new(),
            context: String::new(),
            pins: String::new(),
        });
        assert_eq!(n.text, "The total is wrong");
        assert_eq!(n.screen, "F204");
        assert_eq!(n.url, "/app?x=1#r=204");
        assert_eq!(
            n.context,
            r#"{"viewport":{"w":1440,"h":0},"theme":"dark","appVersion":"1.2.3","lang":"en"}"#
        );
        assert_eq!(
            n.pins,
            r##"[{"n":1,"selector":"#f204-list > li:nth-child(2)","screen":"F12","intent":"wrong","label":"","note":"sum"}]"##
        );
    }

    #[test]
    fn validate_refuses() {
        assert_eq!(err(json!({})), "Write the note: 1 to 4000 characters.");
        assert_eq!(
            err(json!({ "text": "x".repeat(4001) })),
            "Write the note: 1 to 4000 characters."
        );
        assert!(validate(&json!({ "text": "x".repeat(4000) })).is_ok());
        assert_eq!(
            err(json!({ "text": "a", "screen": "C109" })),
            "screen must look like F12."
        );
        assert_eq!(
            err(json!({ "text": "a", "url": "u".repeat(501) })),
            "url may have at most 500 characters."
        );
        assert_eq!(
            err(json!({ "text": "a", "pins": "x" })),
            "pins must be a list."
        );
        let six: Vec<Value> = (0..6)
            .map(|_| json!({ "selector": "a", "intent": "idea" }))
            .collect();
        assert_eq!(
            err(json!({ "text": "a", "pins": six })),
            "At most 5 pins per note."
        );
        assert_eq!(
            err(json!({ "text": "a", "pins": [{ "intent": "idea" }] })),
            "Each pin needs a selector of at most 300 characters."
        );
        assert_eq!(
            err(json!({ "text": "a", "pins": [{ "selector": "a", "intent": "bug" }] })),
            "intent must be wrong, missing, unclear or idea."
        );
        assert_eq!(
            err(
                json!({ "text": "a", "pins": [{ "selector": "a", "intent": "idea", "note": "n".repeat(1001) }] })
            ),
            "A pin note may have at most 1000 characters."
        );
    }

    #[test]
    fn url_cells_and_langs() {
        assert_eq!(clean_url("/#apiKey=1&Auth=2"), "/");
        assert_eq!(clean_url("/p?a=1&b=2#/projects"), "/p?a=1&b=2#/projects");
        assert_eq!(clean_url("/?code=9"), "/");
        assert_eq!(csv_cell("=SUM(A1)"), "'=SUM(A1)");
        assert_eq!(csv_cell("a,\"b\""), "\"a,\"\"b\"\"\"");
        assert_eq!(csv_cell("plain"), "plain");
        assert!(lang_ok("en") && lang_ok("id-ID") && !lang_ok("EN") && !lang_ok("en_US"));
        assert_eq!(
            pins_text(
                r##"[{"n":1,"intent":"idea","selector":"#a","note":""},{"n":2,"intent":"wrong","selector":"b","note":"x"}]"##
            ),
            "#1 [idea] #a | #2 [wrong] b - x"
        );
    }
}
