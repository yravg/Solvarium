//! Shared People & Access routes (EXT-009, owner option A 13-Dec-2026), twin of `server/sharedAccess.mjs` (the Node reference;
//! the parity gate sends `app/scripts/server-rs/16-shared-access.mjs` to both). The route shapes are yravg-extensions' access
//! core; the accounts database stays the only sign-in.
//!
//!   GET    /api/admin/users?org=            -> { users, me }
//!   POST   /api/admin/users?org=            { name, emails, access, projects, hidden, preset? } -> { ok, passcode, users, id }
//!   PATCH  /api/admin/users/:id?org=        { name?, emails?, access?, projects?, hidden?, disabled? } -> { ok, passcode: null, users }
//!   DELETE /api/admin/users/:id?org=        -> { ok, passcode: null, users }
//!   POST   /api/admin/users/:id/reset?org=  -> { ok, passcode, users }  (a new server-made passcode, answered once)
//!   GET    /api/admin/log?org=&limit=&who=  -> { lines }
//!   GET    /api/admin/parts?org=            -> { parts, presets }
//!
//! Access: owner -> admin, editor / approver -> top, viewer -> member. A passcode is made with the shared generator
//! (`yravg_access_core::crypto::new_passcode`), hashed as the account password, answered once and never logged. It is the only
//! password that skips `auth::password_error` ([`server_passcode_ok`]). No credentials route (owner decision: no admin copy).

use crate::auth::{Auth, User, num};
use crate::db::{DbError, Row, SqlValue};
use crate::people::{Entry, log};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::{crypto, js, migrate};
use serde_json::{Value, json};
use yravg_access_core::crypto::{Crypto, is_passcode_shape, new_passcode};

/// The seven routes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Op {
    /// GET /api/admin/users
    List,
    /// POST /api/admin/users
    Add,
    /// POST /api/admin/users/:id/reset
    Reset,
    /// PATCH /api/admin/users/:id
    Change,
    /// DELETE /api/admin/users/:id
    Remove,
    /// GET /api/admin/log
    Log,
    /// GET /api/admin/parts
    Parts,
}

/// The parts an owner may hide for a member (`part` or `part@project`).
pub const PARTS: [(&str, &str); 5] = [
    ("ai", "AI chat"),
    ("export", "Export and print"),
    ("reports", "Reports"),
    ("resources", "Resources"),
    ("risk", "Risk"),
];
const MSG_OWNER: &str = "Only owners can manage access.";
const MSG_LAST: &str = "The last active admin cannot be disabled, demoted or removed.";
const MSG_OTHER: &str = "This person also belongs to an organisation you do not own. Ask a server admin for a new passcode.";
const MEMBERS: &str = "SELECT u.id, u.name, u.email, u.last_login_at, m.role, m.deactivated_at FROM members m JOIN users u ON u.id = m.user_id WHERE m.account_id = ?";

/// The server's primitives for the shared core: HMAC-SHA256 (ring) and the OS random source.
pub struct ServerCrypto;

impl Crypto for ServerCrypto {
    fn hmac_sha256(&self, key: &[u8], msg: &[u8]) -> Option<[u8; 32]> {
        let tag = ring::hmac::sign(&ring::hmac::Key::new(ring::hmac::HMAC_SHA256, key), msg);
        tag.as_ref().try_into().ok()
    }
    fn fill_random(&self, out: &mut [u8]) -> bool {
        match crypto::random_bytes(out.len()) {
            Ok(b) if b.len() == out.len() => {
                out.copy_from_slice(&b);
                true
            }
            _ => false,
        }
    }
}

/// A new server-made passcode (the shared alphabet and length), after the shared self-check of the primitives.
pub(crate) fn server_passcode() -> Result<String, Fail> {
    yravg_access_core::crypto::self_check(&ServerCrypto).map_err(Fail::Internal)?;
    new_passcode(&ServerCrypto)
        .ok_or_else(|| Fail::Internal("no random source for a passcode".into()))
}

/// The narrow exception to the password rule: only a passcode this server made ([`server_passcode`]) may be set without
/// passing `auth::password_error`; a client never sends one in (no route takes a typed passcode).
pub fn server_passcode_ok(made_here: bool, s: &str) -> bool {
    made_here && is_passcode_shape(s)
}

/// `accessOf(role)`.
pub fn access_of(role: &str) -> &'static str {
    match role {
        "owner" => "admin",
        "editor" | "approver" => "top",
        _ => "member",
    }
}

/// `roleOf(access, current)`.
pub fn role_of(access: &str, current: &str) -> &'static str {
    match access {
        "admin" => "owner",
        "top" if current == "approver" => "approver",
        "top" => "editor",
        _ => "viewer",
    }
}

fn detail_body(msg: &str) -> String {
    js::object_raw(vec![
        ("error".into(), json!(msg).to_string()),
        ("detail".into(), json!(msg).to_string()),
    ])
}

/// `new HttpError(status, msg, { detail: msg })`
fn fail(status: u16, msg: &str) -> Fail {
    Fail::Refused {
        status,
        body: detail_body(msg),
    }
}

fn db_fail(e: impl std::fmt::Display) -> Fail {
    Fail::Internal(e.to_string())
}

/// An error inside a transaction: a database error or an answer (status, message).
enum TxErr {
    Db(DbError),
    Http(u16, String),
}

impl From<DbError> for TxErr {
    fn from(e: DbError) -> Self {
        TxErr::Db(e)
    }
}

fn tx_fail(e: TxErr) -> Fail {
    match e {
        TxErr::Db(d) => db_fail(d),
        TxErr::Http(s, m) => fail(s, &m),
    }
}

fn query<'a>(ctx: &'a Ctx, k: &str) -> &'a str {
    ctx.query
        .iter()
        .find(|(n, _)| n == k)
        .map_or("", |(_, v)| v.as_str())
}

/// `/^[\w-]{1,n}$/`
fn word(s: &str, n: usize) -> bool {
    !s.is_empty()
        && s.len() <= n
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

fn iso(app: &App) -> String {
    migrate::iso_from_ms((app.clock)())
}

fn is_admin(app: &App, u: &User) -> bool {
    app.auth.is_admin(&u.email.to_lowercase())
}

fn parse_list(t: &str) -> Vec<String> {
    match serde_json::from_str::<Value>(t) {
        Ok(Value::Array(a)) => a
            .iter()
            .filter_map(|v| v.as_str().map(str::to_string))
            .collect(),
        _ => vec![],
    }
}

async fn owned(app: &App, u: &User, org: &str) -> Result<String, Fail> {
    if org.is_empty() || org.len() > 15 || !org.bytes().all(|b| b.is_ascii_digit()) {
        return Err(fail(400, "org must be an organisation id."));
    }
    if is_admin(app, u) {
        let hit = app
            .db
            .get("SELECT id FROM accounts WHERE id = ?", vec![num(org)])
            .await
            .map_err(db_fail)?;
        return match hit {
            Some(_) => Ok(org.to_string()),
            None => Err(fail(404, "Organisation not found.")),
        };
    }
    let (id, o) = (u.id.clone(), num(org));
    let role = app
        .db
        .call(move |t| Auth::role_in(t, &id, &o))
        .await
        .map_err(db_fail)?;
    match role.as_deref() {
        None => Err(fail(404, "Organisation not found.")),
        Some("owner") => Ok(org.to_string()),
        Some(_) => Err(fail(403, MSG_OWNER)),
    }
}

async fn member(app: &App, org: &str, id: &str) -> Result<Row, Fail> {
    let r = if word(id, 80) {
        app.db
            .get(
                &format!("{MEMBERS} AND m.user_id = ?"),
                vec![num(org), SqlValue::Text(id.into())],
            )
            .await
            .map_err(db_fail)?
    } else {
        None
    };
    r.ok_or_else(|| fail(404, &format!("no person {id}")))
}

fn owners(t: &crate::db::Tx<'_>, org: &str) -> Result<i64, DbError> {
    let r = t.get(
        "SELECT COUNT(*) AS n FROM members WHERE account_id = ? AND role = 'owner' AND deactivated_at IS NULL",
        &[num(org)],
    )?;
    Ok(r.and_then(|r| r.get("n").and_then(SqlValue::as_i64))
        .unwrap_or(0))
}

async fn user_json(app: &App, org: &str, r: &Row) -> Result<String, Fail> {
    let uid = r.text("id");
    let role = r.text("role");
    let access = access_of(&role);
    let grants: Vec<String> = app
        .db
        .all(
            "SELECT project_id FROM project_access WHERE account_id = ? AND user_id = ? ORDER BY project_id",
            vec![num(org), SqlValue::Text(uid.clone())],
        )
        .await
        .map_err(db_fail)?
        .iter()
        .map(|p| p.text("project_id"))
        .collect();
    let hid = app
        .db
        .get(
            "SELECT hidden_json FROM member_hidden WHERE account_id = ? AND user_id = ?",
            vec![num(org), SqlValue::Text(uid.clone())],
        )
        .await
        .map_err(db_fail)?;
    let ai = app
        .db
        .get(
            "SELECT providers_json FROM member_ai_access WHERE account_id = ? AND user_id = ?",
            vec![num(org), SqlValue::Text(uid.clone())],
        )
        .await
        .map_err(db_fail)?;
    let projects = if access == "member" {
        grants
    } else {
        vec!["*".to_string()]
    };
    let hidden = match (&hid, access) {
        (Some(h), a) if a != "admin" => parse_list(&h.text("hidden_json")),
        _ => vec![],
    };
    let last = r.text("last_login_at");
    Ok(js::object_raw(vec![
        ("id".into(), json!(uid).to_string()),
        ("name".into(), json!(r.text("name")).to_string()),
        ("emails".into(), json!([r.text("email")]).to_string()),
        ("access".into(), json!(access).to_string()),
        ("role".into(), json!(role).to_string()),
        ("projects".into(), json!(projects).to_string()),
        (
            "disabled".into(),
            json!(!r.text("deactivated_at").is_empty()).to_string(),
        ),
        (
            "ai_providers".into(),
            json!(
                ai.map(|a| parse_list(&a.text("providers_json")))
                    .unwrap_or_default()
            )
            .to_string(),
        ),
        ("ai_models".into(), "[]".into()),
        ("hidden".into(), json!(hidden).to_string()),
        (
            "lastSignInAt".into(),
            if last.is_empty() {
                "null".into()
            } else {
                json!(last).to_string()
            },
        ),
    ]))
}

async fn users(app: &App, org: &str) -> Result<String, Fail> {
    let rows = app
        .db
        .all(&format!("{MEMBERS} ORDER BY u.email"), vec![num(org)])
        .await
        .map_err(db_fail)?;
    let mut out = vec![];
    for r in &rows {
        out.push(user_json(app, org, r).await?);
    }
    Ok(format!("[{}]", out.join(",")))
}

fn index_ids(t: &crate::db::Tx<'_>, org: &str) -> Result<Vec<String>, DbError> {
    let r = t.get(
        "SELECT data FROM records WHERE account_id = ? AND kind = 'project' AND id = 'index'",
        &[num(org)],
    )?;
    let mut d = r.and_then(|r| serde_json::from_str::<Value>(&r.text("data")).ok());
    if let Some(Value::String(s)) = &d {
        d = serde_json::from_str::<Value>(s).ok();
    }
    let list = d
        .as_ref()
        .and_then(|d| d.get("projects"))
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    Ok(list
        .iter()
        .filter_map(|p| p.get("id").and_then(Value::as_str))
        .filter(|id| word(id, 80))
        .map(str::to_string)
        .collect())
}

/// The project ids granted and revoked by one edit.
type Grants = (Vec<String>, Vec<String>);

/// An add / change body after the preset: access, projects, hidden (shared names), name, emails.
struct Edit {
    name: Option<String>,
    emails: Vec<String>,
    access: Option<String>,
    projects: Option<Vec<String>>,
    hidden: Option<Vec<String>>,
}

fn str_list(v: &Value, k: &str) -> Option<Vec<String>> {
    v.get(k).and_then(Value::as_array).map(|a| {
        a.iter()
            .filter_map(Value::as_str)
            .map(str::to_string)
            .collect()
    })
}

fn edit_of(body: &Value) -> Result<Edit, Fail> {
    let mut v = if body.is_object() {
        body.clone()
    } else {
        json!({})
    };
    if let Some(pid) = v
        .get("preset")
        .and_then(Value::as_str)
        .filter(|p| !p.is_empty())
        .map(str::to_string)
    {
        if pid != "read-only" {
            return Err(fail(400, &format!("unknown preset {}", json!(pid))));
        }
        if v.get("access").is_none() {
            v["access"] = json!("member");
        }
        if v.get("hidden").is_none() {
            v["hidden"] = json!(["ai", "export"]);
        }
    }
    let access = match v.get("access") {
        None => None,
        Some(Value::String(a)) if ["admin", "top", "member"].contains(&a.as_str()) => {
            Some(a.clone())
        }
        Some(a) => return Err(fail(400, &format!("bad access {a}: admin, top or member"))),
    };
    let projects = str_list(&v, "projects");
    if let Some(p) = &projects
        && !p.iter().all(|x| x == "*" || word(x, 80))
    {
        return Err(fail(400, "projects must be project ids or *."));
    }
    let known: Vec<&str> = PARTS.iter().map(|p| p.0).collect();
    let hidden = match str_list(&v, "hidden") {
        Some(h) => Some(
            yravg_access_core::policy::clean_hidden_basic(&h, Some(&known))
                .map_err(|e| fail(400, &e))?,
        ),
        None => None,
    };
    Ok(Edit {
        name: v
            .get("name")
            .and_then(Value::as_str)
            .map(|s| js::slice_utf16(js::trim(s), 120)),
        emails: str_list(&v, "emails").unwrap_or_default(),
        access,
        projects,
        hidden,
    })
}

/// Projects and hidden parts of a member (admin / top: hidden cleared, grants untouched). The granted and revoked ids.
fn apply_member(
    t: &crate::db::Tx<'_>,
    org: &str,
    uid: &str,
    role: &str,
    e: &Edit,
    actor: &str,
    at: &str,
) -> Result<(Vec<String>, Vec<String>), DbError> {
    let (o, u) = (num(org), SqlValue::Text(uid.into()));
    if access_of(role) != "member" {
        t.run(
            "DELETE FROM member_hidden WHERE account_id = ? AND user_id = ?",
            &[o, u],
        )?;
        return Ok((vec![], vec![]));
    }
    if let Some(h) = &e.hidden {
        t.run(
            "INSERT INTO member_hidden (account_id, user_id, hidden_json, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (account_id, user_id) DO UPDATE SET hidden_json = excluded.hidden_json, updated_at = excluded.updated_at",
            &[o.clone(), u.clone(), SqlValue::Text(json!(h).to_string()), SqlValue::Text(at.into())],
        )?;
    }
    let Some(p) = &e.projects else {
        return Ok((vec![], vec![]));
    };
    let want: Vec<String> = if p.iter().any(|x| x == "*") {
        index_ids(t, org)?
    } else {
        let mut seen = vec![];
        for x in p {
            if !seen.contains(x) {
                seen.push(x.clone());
            }
        }
        seen
    };
    let have: Vec<String> = t
        .all(
            "SELECT project_id FROM project_access WHERE account_id = ? AND user_id = ? AND role = 'grantee'",
            &[o.clone(), u.clone()],
        )?
        .iter()
        .map(|r| r.text("project_id"))
        .collect();
    let owns: Vec<String> = t
        .all(
            "SELECT project_id FROM project_access WHERE account_id = ? AND user_id = ? AND role = 'owner'",
            &[o.clone(), u.clone()],
        )?
        .iter()
        .map(|r| r.text("project_id"))
        .collect();
    let mut granted: Vec<String> = want
        .iter()
        .filter(|x| !have.contains(x) && !owns.contains(x))
        .cloned()
        .collect();
    let mut revoked: Vec<String> = have.iter().filter(|x| !want.contains(x)).cloned().collect();
    // ids are [\w-] (ASCII), so byte order is the JS sort order
    granted.sort();
    revoked.sort();
    for x in &granted {
        t.run(
            "INSERT INTO project_access (account_id, project_id, user_id, role, granted_by, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING",
            &[o.clone(), SqlValue::Text(x.clone()), u.clone(), SqlValue::Text("grantee".into()), SqlValue::Text(actor.into()), SqlValue::Text(at.into())],
        )?;
    }
    for x in &revoked {
        t.run(
            "DELETE FROM project_access WHERE account_id = ? AND project_id = ? AND user_id = ? AND role = 'grantee'",
            &[o.clone(), SqlValue::Text(x.clone()), u.clone()],
        )?;
    }
    Ok((granted, revoked))
}

async fn note(
    app: &App,
    event: &str,
    org: &str,
    u: &User,
    uid: &str,
    email: &str,
    detail: String,
) -> Result<(), Fail> {
    log(
        app,
        Entry {
            event,
            org: Some(org),
            actor: &u.email,
            user_id: Some(uid.into()),
            email,
            detail,
        },
    )
    .await
}

async fn log_grants(
    app: &App,
    org: &str,
    u: &User,
    uid: &str,
    email: &str,
    g: &(Vec<String>, Vec<String>),
) -> Result<(), Fail> {
    for p in &g.0 {
        note(app, "grant", org, u, uid, email, p.clone()).await?;
    }
    for p in &g.1 {
        note(app, "revoke", org, u, uid, email, p.clone()).await?;
    }
    Ok(())
}

async fn done(
    app: &App,
    org: &str,
    passcode: Option<&str>,
    id: Option<&str>,
) -> Result<Reply, Fail> {
    let mut pairs = vec![
        ("ok".into(), "true".into()),
        (
            "passcode".into(),
            passcode.map_or("null".into(), |p| json!(p).to_string()),
        ),
        ("users".into(), users(app, org).await?),
    ];
    if let Some(i) = id {
        pairs.push(("id".into(), json!(i).to_string()));
    }
    Ok(ok(js::object_raw(pairs)))
}

fn ok(body: String) -> Reply {
    Reply {
        status: 200,
        body: Some(body),
        headers: vec![],
    }
}

fn valid_email(e: &str) -> bool {
    // `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`
    let Some((l, d)) = e.split_once('@') else {
        return false;
    };
    let bad = |s: &str| s.is_empty() || s.chars().any(|c| c == '@' || js::is_space(c));
    if bad(l) || d.contains('@') || d.chars().any(js::is_space) {
        return false;
    }
    d.char_indices()
        .any(|(i, c)| c == '.' && i > 0 && i + 1 < d.len())
}

async fn add(app: &App, ctx: &Ctx, u: &User) -> Result<Reply, Fail> {
    let org = owned(app, u, query(ctx, "org")).await?;
    let e = edit_of(&ctx.body)?;
    let emails = yravg_access_core::store::norm_emails(&e.emails).map_err(|m| fail(400, &m))?;
    let Some(email) = emails.first().cloned() else {
        return Err(fail(400, "at least one e-mail"));
    };
    if !valid_email(&email) {
        return Err(fail(400, "Enter a valid email address."));
    }
    let role = role_of(e.access.as_deref().unwrap_or("member"), "");
    let found = app
        .db
        .get(
            "SELECT id FROM users WHERE email = ?",
            vec![SqlValue::Text(email.clone())],
        )
        .await
        .map_err(db_fail)?;
    let uid = match &found {
        Some(r) => r.text("id"),
        None => crypto::uuid_v4().map_err(db_fail)?,
    };
    let at = iso(app);
    let passcode = if found.is_none() {
        Some(server_passcode()?)
    } else {
        None
    };
    let hash = match &passcode {
        Some(p) if server_passcode_ok(true, p) => Some(crypto::hash_password(p).map_err(db_fail)?),
        _ => None,
    };
    let existing = found.is_some();
    let (o, id2, mail, actor, name) = (
        org.clone(),
        uid.clone(),
        email.clone(),
        u.id.clone(),
        e.name.clone().unwrap_or_default(),
    );
    let g = app
        .db
        .tx(move |t| -> Result<(Vec<String>, Vec<String>), TxErr> {
            t.lock_account(o.parse().unwrap_or(0))?;
            if existing
                && t.get(
                    "SELECT user_id FROM members WHERE account_id = ? AND user_id = ?",
                    &[num(&o), SqlValue::Text(id2.clone())],
                )?
                .is_some()
            {
                return Err(TxErr::Http(409, "This person is already in the organisation.".into()));
            }
            if let Some(h) = &hash {
                t.run(
                    "INSERT INTO users (id, email, name, created_at, password_hash) VALUES (?, ?, ?, ?, ?)",
                    &[SqlValue::Text(id2.clone()), SqlValue::Text(mail), SqlValue::Text(name), SqlValue::Text(at.clone()), SqlValue::Text(h.clone())],
                )?;
            }
            t.run(
                "INSERT INTO members (account_id, user_id, role, created_at) VALUES (?, ?, ?, ?)",
                &[num(&o), SqlValue::Text(id2.clone()), SqlValue::Text(role.into()), SqlValue::Text(at.clone())],
            )?;
            Ok(apply_member(t, &o, &id2, role, &e, &actor, &at)?)
        })
        .await
        .map_err(tx_fail)?;
    let detail = format!(
        "{role}{}",
        if existing {
            "; existing account"
        } else {
            "; added with a server passcode"
        }
    );
    note(app, "invite", &org, u, &uid, &email, detail).await?;
    log_grants(app, &org, u, &uid, &email, &g).await?;
    done(app, &org, passcode.as_deref(), Some(&uid)).await
}

async fn change(app: &App, ctx: &Ctx, u: &User, id: &str) -> Result<Reply, Fail> {
    let org = owned(app, u, query(ctx, "org")).await?;
    let r = member(app, &org, id).await?;
    let e = edit_of(&ctx.body)?;
    if !e.emails.is_empty() {
        let ne = yravg_access_core::store::norm_emails(&e.emails).map_err(|m| fail(400, &m))?;
        if ne.first().map(String::as_str) != Some(r.text("email").to_lowercase().as_str()) {
            return Err(fail(400, "The sign-in e-mail cannot be changed here."));
        }
    }
    let dis = match ctx.body.get("disabled") {
        None => None,
        Some(Value::Bool(b)) => Some(*b),
        Some(_) => return Err(fail(400, "disabled must be true or false.")),
    };
    let cur = r.text("role");
    let role: String = match &e.access {
        Some(a) => role_of(a, &cur).to_string(),
        None => cur.clone(),
    };
    let was_off = !r.text("deactivated_at").is_empty();
    let (o, uid, me, at, old_name) = (
        org.clone(),
        id.to_string(),
        u.id.clone(),
        iso(app),
        r.text("name"),
    );
    let (cur2, role2) = (cur.clone(), role.clone());
    let out = app
        .db
        .tx(move |t| -> Result<(Grants, Option<&'static str>), TxErr> {
            t.lock_account(o.parse().unwrap_or(0))?;
            let last = cur2 == "owner" && !was_off && owners(t, &o)? <= 1;
            if last && (role2 != "owner" || dis == Some(true)) {
                return Err(TxErr::Http(409, MSG_LAST.into()));
            }
            if dis == Some(true) && uid == me {
                return Err(TxErr::Http(409, "You cannot disable yourself.".into()));
            }
            if let Some(n) = &e.name
                && *n != old_name
            {
                    t.run("UPDATE users SET name = ? WHERE id = ?", &[SqlValue::Text(n.clone()), SqlValue::Text(uid.clone())])?;
            }
            if role2 != cur2 {
                t.run(
                    "UPDATE members SET role = ? WHERE account_id = ? AND user_id = ?",
                    &[SqlValue::Text(role2.clone()), num(&o), SqlValue::Text(uid.clone())],
                )?;
            }
            let g = apply_member(t, &o, &uid, &role2, &e, &me, &at)?;
            let mut flip = None;
            if let Some(d) = dis
                && d != was_off
            {
                    flip = Some(if d { "deactivate" } else { "reactivate" });
                    t.run(
                        "UPDATE members SET deactivated_at = ? WHERE account_id = ? AND user_id = ?",
                        &[if d { SqlValue::Text(at.clone()) } else { SqlValue::Null }, num(&o), SqlValue::Text(uid.clone())],
                    )?;
                    if d {
                        let left = t
                            .get(
                                "SELECT COUNT(*) AS n FROM members WHERE user_id = ? AND deactivated_at IS NULL",
                                &[SqlValue::Text(uid.clone())],
                            )?
                            .and_then(|r| r.get("n").and_then(SqlValue::as_i64))
                            .unwrap_or(0);
                        if left == 0 {
                            t.run("DELETE FROM sessions WHERE user_id = ?", &[SqlValue::Text(uid.clone())])?;
                        }
                    }
            }
            Ok((g, flip))
        })
        .await
        .map_err(tx_fail)?;
    let email = r.text("email");
    if role != cur {
        note(app, "role", &org, u, id, &email, format!("{cur} -> {role}")).await?;
    }
    log_grants(app, &org, u, id, &email, &out.0).await?;
    if let Some(f) = out.1 {
        note(app, f, &org, u, id, &email, role.clone()).await?;
    }
    done(app, &org, None, None).await
}

async fn remove(app: &App, ctx: &Ctx, u: &User, id: &str) -> Result<Reply, Fail> {
    let org = owned(app, u, query(ctx, "org")).await?;
    let r = member(app, &org, id).await?;
    if id == u.id {
        return Err(fail(409, "You cannot remove yourself."));
    }
    let (o, uid, owner, off) = (
        org.clone(),
        id.to_string(),
        r.text("role") == "owner",
        !r.text("deactivated_at").is_empty(),
    );
    app.db
        .tx(move |t| -> Result<(), TxErr> {
            t.lock_account(o.parse().unwrap_or(0))?;
            if owner && !off && owners(t, &o)? <= 1 {
                return Err(TxErr::Http(409, MSG_LAST.into()));
            }
            let p = [num(&o), SqlValue::Text(uid.clone())];
            t.run("DELETE FROM project_access WHERE account_id = ? AND user_id = ? AND role = 'grantee'", &p)?;
            t.run("DELETE FROM member_ai_access WHERE account_id = ? AND user_id = ?", &p)?;
            t.run("DELETE FROM member_hidden WHERE account_id = ? AND user_id = ?", &p)?;
            t.run("DELETE FROM members WHERE account_id = ? AND user_id = ?", &p)?;
            if t.get("SELECT user_id FROM members WHERE user_id = ?", &[SqlValue::Text(uid.clone())])?.is_none() {
                t.run("DELETE FROM sessions WHERE user_id = ?", &[SqlValue::Text(uid.clone())])?;
            }
            Ok(())
        })
        .await
        .map_err(tx_fail)?;
    note(app, "remove", &org, u, id, &r.text("email"), r.text("role")).await?;
    done(app, &org, None, None).await
}

async fn reset(app: &App, ctx: &Ctx, u: &User, id: &str) -> Result<Reply, Fail> {
    let org = owned(app, u, query(ctx, "org")).await?;
    let r = member(app, &org, id).await?;
    let email = r.text("email");
    if !is_admin(app, u) && id != u.id {
        let other = app.auth.is_admin(&email.to_lowercase())
            || app
                .db
                .get(
                    "SELECT account_id FROM members WHERE user_id = ? AND account_id NOT IN (SELECT account_id FROM members WHERE user_id = ? AND role = 'owner' AND deactivated_at IS NULL)",
                    vec![SqlValue::Text(id.into()), SqlValue::Text(u.id.clone())],
                )
                .await
                .map_err(db_fail)?
                .is_some();
        if other {
            return Err(fail(403, MSG_OTHER));
        }
    }
    let passcode = server_passcode()?;
    if !server_passcode_ok(true, &passcode) {
        return Err(Fail::Internal("server passcode has the wrong shape".into()));
    }
    let hash = crypto::hash_password(&passcode).map_err(db_fail)?;
    let uid = id.to_string();
    app.db
        .tx(move |t| -> Result<(), DbError> {
            t.run(
                "UPDATE users SET password_hash = ? WHERE id = ?",
                &[SqlValue::Text(hash), SqlValue::Text(uid.clone())],
            )?;
            t.run(
                "DELETE FROM sessions WHERE user_id = ?",
                &[SqlValue::Text(uid)],
            )?;
            Ok(())
        })
        .await
        .map_err(db_fail)?;
    note(
        app,
        "password",
        &org,
        u,
        id,
        &email,
        "server passcode".into(),
    )
    .await?;
    done(app, &org, Some(&passcode), None).await
}

async fn lines(app: &App, ctx: &Ctx, u: &User) -> Result<Reply, Fail> {
    let org = owned(app, u, query(ctx, "org")).await?;
    let raw = ctx
        .query
        .iter()
        .find(|(n, _)| n == "limit")
        .map(|(_, v)| v.as_str());
    let limit = yravg_access_core::log::log_limit(raw);
    let who = js::trim(query(ctx, "who")).to_lowercase();
    let mut w = vec![
        "(account_id = ? OR (account_id IS NULL AND user_id IN (SELECT user_id FROM members WHERE account_id = ?)))",
    ];
    let mut p = vec![num(&org), num(&org)];
    if !who.is_empty() {
        w.push("(actor_email = ? OR email = ?)");
        p.push(SqlValue::Text(who.clone()));
        p.push(SqlValue::Text(who));
    }
    p.push(SqlValue::Integer(i64::try_from(limit).unwrap_or(300)));
    let mut rows = app
        .db
        .all(
            &format!(
                "SELECT event, actor_email, email, detail, created_at, id FROM access_log WHERE {} ORDER BY created_at DESC, id DESC LIMIT ?",
                w.join(" AND ")
            ),
            p,
        )
        .await
        .map_err(db_fail)?;
    rows.reverse();
    let list: Vec<String> = rows
        .iter()
        .map(|r| {
            let (actor, ev, detail) = (r.text("actor_email"), r.text("event"), r.text("detail"));
            let path = if detail.is_empty() {
                r.text("email")
            } else {
                format!("{} · {detail}", r.text("email"))
            };
            js::object_raw(vec![
                ("t".into(), json!(r.text("created_at")).to_string()),
                (
                    "who".into(),
                    json!(if actor.is_empty() {
                        "-".to_string()
                    } else {
                        actor
                    })
                    .to_string(),
                ),
                ("method".into(), json!(ev).to_string()),
                ("path".into(), json!(path).to_string()),
                (
                    "status".into(),
                    if ev == "sign-in-failed" { "401" } else { "200" }.into(),
                ),
                ("client".into(), "\"\"".into()),
            ])
        })
        .collect();
    Ok(ok(format!("{{\"lines\":[{}]}}", list.join(","))))
}

async fn parts(app: &App, ctx: &Ctx, u: &User) -> Result<Reply, Fail> {
    owned(app, u, query(ctx, "org")).await?;
    let parts: Vec<Value> = PARTS
        .iter()
        .map(|(id, label)| json!({"id": id, "label": label}))
        .collect();
    Ok(ok(js::object_raw(vec![
        ("parts".into(), Value::Array(parts).to_string()),
        (
            "presets".into(),
            r#"[{"id":"read-only","label":"Read only (no AI, no export)","access":"member","hidden":["ai","export"]}]"#.into(),
        ),
    ])))
}

pub(crate) async fn answer(app: &App, op: Op, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let u = ctx
        .user
        .as_ref()
        .ok_or_else(|| fail(401, "Sign in first."))?;
    let id = m.get(1).map_or("", String::as_str);
    match op {
        Op::List => {
            let org = owned(app, u, query(ctx, "org")).await?;
            Ok(ok(js::object_raw(vec![
                ("users".into(), users(app, &org).await?),
                ("me".into(), json!(u.id).to_string()),
            ])))
        }
        Op::Add => add(app, ctx, u).await,
        Op::Reset => reset(app, ctx, u, id).await,
        Op::Change => change(app, ctx, u, id).await,
        Op::Remove => remove(app, ctx, u, id).await,
        Op::Log => lines(app, ctx, u).await,
        Op::Parts => parts(app, ctx, u).await,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn access_maps_both_ways() {
        assert_eq!(access_of("owner"), "admin");
        assert_eq!(access_of("editor"), "top");
        assert_eq!(access_of("approver"), "top");
        assert_eq!(access_of("viewer"), "member");
        assert_eq!(role_of("admin", "viewer"), "owner");
        assert_eq!(role_of("top", "approver"), "approver");
        assert_eq!(role_of("top", "viewer"), "editor");
        assert_eq!(role_of("member", "owner"), "viewer");
    }

    #[test]
    fn server_passcode_has_the_shared_shape_and_skips_only_here() {
        let p = server_passcode().unwrap_or_default();
        assert!(is_passcode_shape(&p), "{p}");
        // the narrow exception: a passcode-shaped string fails the password rule unless the server made it
        assert_ne!(crate::auth::password_error(Some(&json!(p))), "");
        assert!(server_passcode_ok(true, &p));
        assert!(!server_passcode_ok(false, &p));
        assert!(!server_passcode_ok(true, "Short1!"));
        let q = server_passcode().unwrap_or_default();
        assert_ne!(p, q);
    }

    #[test]
    fn crypto_passes_the_shared_self_check() {
        assert_eq!(yravg_access_core::crypto::self_check(&ServerCrypto), Ok(()));
    }

    #[test]
    fn edit_reads_presets_and_refuses_bad_input() {
        let e = edit_of(&json!({"preset": "read-only"}))
            .ok()
            .unwrap_or_else(|| unreachable!());
        assert_eq!(e.access.as_deref(), Some("member"));
        assert_eq!(e.hidden, Some(vec!["ai".to_string(), "export".to_string()]));
        assert!(edit_of(&json!({"access": "boss"})).is_err());
        assert!(edit_of(&json!({"preset": "x"})).is_err());
        assert!(edit_of(&json!({"hidden": ["nope"]})).is_err());
        assert!(edit_of(&json!({"projects": ["a b"]})).is_err());
        assert!(edit_of(&json!({"projects": ["*", "p-1"]})).is_ok());
    }

    #[test]
    fn email_rule_matches_node() {
        assert!(valid_email("a@b.co"));
        assert!(!valid_email("a@b"));
        assert!(!valid_email("a@.b"));
        assert!(!valid_email("a b@c.d"));
    }
}
