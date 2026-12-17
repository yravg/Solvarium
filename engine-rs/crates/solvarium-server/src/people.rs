//! People & Access (F205, port of Clausarium C110), twin of `server/peopleAccess.mjs` (the Node reference; the parity gate sends
//! `app/scripts/server-rs/14-people-access.mjs` to both).
//!
//!   GET /api/admin/people?org=                          -> { org, people, invites }
//!   POST /api/admin/people?org=                         { email, role, password } -> the person + existing (C110 add)
//!   PUT /api/admin/people/:userId/password?org=         { password } -> { passwordSet } (C110 reset)
//!   PUT /api/admin/people/:userId/ai?org=               { chat, providers } -> the person
//!   DELETE /api/admin/people/:userId?org=               -> { removed } (not yourself, not the last owner)
//!   GET /api/admin/access-log?org=&event=&page=&limit=  -> { rows, total, page, limit, keepDays }
//!   GET /api/admin/access-log/export?org=&format=csv|json -> a download (at most 5000 rows)
//!
//! Who: the owner of the organisation, or a server admin. A non-member gets 404, another member 403. The log keeps 90 days
//! (owner decision D5). `before` refuses a member's AI call (403 `ai_member_denied` / `ai_provider_denied`); `note` logs
//! the sign-ins, failed sign-ins, invites, role changes, deactivations and grants after the route answered.

use crate::auth::{Auth, User, num};
use crate::db::{Row, SqlValue};
use crate::pipeline::{App, Ctx, Fail, Reply, file_reply};
use crate::{crypto, egress, js, migrate};
use serde_json::{Value, json};

/// The four routes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Op {
    /// GET /api/admin/people
    People,
    /// POST /api/admin/people
    Add,
    /// PUT /api/admin/people/:userId/password
    Password,
    /// PUT /api/admin/people/:userId/ai
    SetAi,
    /// DELETE /api/admin/people/:userId
    Remove,
    /// GET /api/admin/access-log
    Log,
    /// GET /api/admin/access-log/export
    Export,
}

/// Days the access log keeps a row (owner decision D5).
pub const KEEP_DAYS: i64 = 90;
/// The events of the log.
pub const EVENTS: [&str; 11] = [
    "sign-in",
    "sign-in-failed",
    "invite",
    "role",
    "deactivate",
    "reactivate",
    "remove",
    "grant",
    "revoke",
    "ai-access",
    "password",
];
const EXPORT_MAX: i64 = 5000;
const MSG_OWNER: &str = "Only owners can manage access.";
const MSG_CHAT_OFF: &str =
    "AI chat is turned off for you in this organisation. Ask an owner (People & Access).";
const MSG_EXPORT_OFF: &str =
    "Export is turned off for you in this organisation. Ask an owner (People & Access).";
const MSG_REPORTS_OFF: &str =
    "Reports are turned off for you in this organisation. Ask an owner (People & Access).";
const MSG_ROLE_NO_AI: &str = "A viewer or an approver cannot use AI chat.";
const MSG_MEMBER: &str = "This person is already in the organisation.";
const MSG_OTHER_ORG: &str = "This person also belongs to an organisation you do not own. Ask a server admin to set the password.";
const AI_PATHS: [&str; 3] = ["/api/ai/chat", "/api/ai/shell/turn", "/api/page-agent/step"];
const MEMBERS: &str = "SELECT u.id, u.name, u.email, u.last_login_at, m.role, m.deactivated_at FROM members m JOIN users u ON u.id = m.user_id WHERE m.account_id = ?";

fn http(status: u16, message: &str) -> Fail {
    Fail::Http {
        status,
        message: message.to_string(),
    }
}

fn refused(status: u16, message: &str, code: &str) -> Fail {
    Fail::Refused {
        status,
        body: js::object(vec![
            ("error".into(), json!(message)),
            ("code".into(), json!(code)),
        ]),
    }
}

fn db_fail(e: impl std::fmt::Display) -> Fail {
    Fail::Internal(e.to_string())
}

fn is_known_provider(id: &str) -> bool {
    crate::routes::ai::preset_by_id(id).id == id
}

/// `validateAi`: `(chat, providers)` or the 400 message. providers: known preset ids, unique, sorted.
pub fn validate_ai(b: &Value) -> Result<(bool, Vec<String>), String> {
    let chat = match b.get("chat") {
        Some(Value::Bool(c)) => *c,
        _ => return Err("chat must be true or false.".into()),
    };
    let raw = match b.get("providers") {
        None | Some(Value::Null) => vec![],
        Some(Value::Array(a)) => a.clone(),
        Some(_) => return Err("providers must be a list of known provider ids.".into()),
    };
    if raw.len() > 50 {
        return Err("providers must be a list of known provider ids.".into());
    }
    let mut out: Vec<String> = vec![];
    for p in &raw {
        let Some(s) = p.as_str().map(|x| js::trim(x).to_string()) else {
            return Err("providers must be a list of known provider ids.".into());
        };
        if !is_known_provider(&s) {
            return Err("providers must be a list of known provider ids.".into());
        }
        if !out.contains(&s) {
            out.push(s);
        }
    }
    out.sort();
    Ok((chat, out))
}

/// `csvCell` of feedback.rs (the same formula guard and quoting).
pub fn csv_cell(v: &str) -> String {
    crate::feedback::csv_cell(v)
}

fn org_id_ok(s: &str) -> bool {
    !s.is_empty() && s.len() <= 15 && s.bytes().all(|b| b.is_ascii_digit())
}

fn query<'a>(ctx: &'a Ctx, k: &str) -> &'a str {
    ctx.query
        .iter()
        .find(|(n, _)| n == k)
        .map_or("", |(_, v)| v.as_str())
}

fn digits(s: &str, n: usize) -> Option<i64> {
    if s.is_empty() || s.len() > n || !s.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    s.parse().ok()
}

fn is_admin(app: &App, u: &User) -> bool {
    app.auth.is_admin(&u.email.to_lowercase())
}

fn iso(app: &App, back_ms: i64) -> String {
    migrate::iso_from_ms((app.clock)() - back_ms)
}

async fn role_in(app: &App, uid: &str, org: &str) -> Result<Option<String>, Fail> {
    let (id, o) = (uid.to_string(), num(org));
    app.db
        .call(move |t| Auth::role_in(t, &id, &o))
        .await
        .map_err(db_fail)
}

/// The organisation an owner (or a server admin) manages; `""` only for a server admin reading the whole log (`any`).
async fn owned(app: &App, u: &User, org: &str, any: bool) -> Result<String, Fail> {
    if org.is_empty() {
        if any && is_admin(app, u) {
            return Ok(String::new());
        }
        return Err(http(400, "org must be an organisation id."));
    }
    if !org_id_ok(org) {
        return Err(http(400, "org must be an organisation id."));
    }
    if is_admin(app, u) {
        let hit = app
            .db
            .get("SELECT id FROM accounts WHERE id = ?", vec![num(org)])
            .await
            .map_err(db_fail)?;
        return match hit {
            Some(_) => Ok(org.to_string()),
            None => Err(http(404, "Organisation not found.")),
        };
    }
    match role_in(app, &u.id, org).await?.as_deref() {
        None => Err(http(404, "Organisation not found.")),
        Some("owner") => Ok(org.to_string()),
        Some(_) => Err(http(403, MSG_OWNER)),
    }
}

async fn purge(app: &App) -> Result<(), Fail> {
    app.db
        .run(
            "DELETE FROM access_log WHERE created_at < ?",
            vec![SqlValue::Text(iso(app, KEEP_DAYS * 86_400_000))],
        )
        .await
        .map_err(db_fail)?;
    Ok(())
}

/// One log row. `org` digits or `None`; texts lower-cased like Node; detail at most 200 characters.
pub(crate) struct Entry<'a> {
    pub(crate) event: &'a str,
    pub(crate) org: Option<&'a str>,
    pub(crate) actor: &'a str,
    pub(crate) user_id: Option<String>,
    pub(crate) email: &'a str,
    pub(crate) detail: String,
}

pub(crate) async fn log(app: &App, e: Entry<'_>) -> Result<(), Fail> {
    purge(app).await?;
    let id = format!(
        "AL-{}",
        crypto::hex(&crypto::random_bytes(6).map_err(db_fail)?)
    );
    let detail: String = e.detail.chars().take(200).collect();
    app.db
        .run(
            "INSERT INTO access_log (id, account_id, event, actor_email, user_id, email, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            vec![
                SqlValue::Text(id),
                e.org.map_or(SqlValue::Null, num),
                SqlValue::Text(e.event.into()),
                SqlValue::Text(e.actor.to_lowercase()),
                e.user_id.map_or(SqlValue::Null, SqlValue::Text),
                SqlValue::Text(e.email.to_lowercase()),
                SqlValue::Text(detail),
                SqlValue::Text(iso(app, 0)),
            ],
        )
        .await
        .map_err(db_fail)?;
    Ok(())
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

fn int_or_null(r: &Row, k: &str) -> String {
    match r.get(k) {
        Some(SqlValue::Integer(i)) => i.to_string(),
        _ => "null".into(),
    }
}

async fn person(app: &App, org: &str, r: &Row) -> Result<String, Fail> {
    let uid = r.text("id");
    let projects = app
        .db
        .all(
            "SELECT project_id, role FROM project_access WHERE account_id = ? AND user_id = ? ORDER BY project_id",
            vec![num(org), SqlValue::Text(uid.clone())],
        )
        .await
        .map_err(db_fail)?;
    let projects: Vec<String> = projects
        .iter()
        .map(|p| {
            js::object_raw(vec![
                ("id".into(), json!(p.text("project_id")).to_string()),
                ("role".into(), json!(p.text("role")).to_string()),
            ])
        })
        .collect();
    let ai = app
        .db
        .get(
            "SELECT ai_chat, providers_json FROM member_ai_access WHERE account_id = ? AND user_id = ?",
            vec![num(org), SqlValue::Text(uid.clone())],
        )
        .await
        .map_err(db_fail)?;
    let role = r.text("role");
    let role_ok = egress::ai_chat_allowed(&role);
    let (chat, providers, custom) = match &ai {
        Some(a) => (
            a.text("ai_chat") == "1" && role_ok,
            parse_list(&a.text("providers_json")),
            true,
        ),
        None => (role_ok, vec![], false),
    };
    let last = r.text("last_login_at");
    Ok(js::object_raw(vec![
        ("id".into(), json!(uid).to_string()),
        ("name".into(), json!(r.text("name")).to_string()),
        ("email".into(), json!(r.text("email")).to_string()),
        ("role".into(), json!(role).to_string()),
        (
            "active".into(),
            json!(r.text("deactivated_at").is_empty()).to_string(),
        ),
        (
            "lastSignInAt".into(),
            if last.is_empty() {
                "null".into()
            } else {
                json!(last).to_string()
            },
        ),
        ("projects".into(), format!("[{}]", projects.join(","))),
        (
            "ai".into(),
            js::object_raw(vec![
                ("chat".into(), json!(chat).to_string()),
                ("providers".into(), json!(providers).to_string()),
                ("custom".into(), json!(custom).to_string()),
            ]),
        ),
    ]))
}

fn ok(body: String) -> Reply {
    Reply {
        status: 200,
        body: Some(body),
        headers: vec![],
    }
}

async fn people(app: &App, ctx: &Ctx, u: &User) -> Result<Reply, Fail> {
    let org = owned(app, u, query(ctx, "org"), false).await?;
    let acc = app
        .db
        .get(
            "SELECT id, name FROM accounts WHERE id = ?",
            vec![num(&org)],
        )
        .await
        .map_err(db_fail)?
        .ok_or_else(|| http(404, "Organisation not found."))?;
    let rows = app
        .db
        .all(&format!("{MEMBERS} ORDER BY u.email"), vec![num(&org)])
        .await
        .map_err(db_fail)?;
    let mut list = vec![];
    for r in &rows {
        list.push(person(app, &org, r).await?);
    }
    let invites = app
        .db
        .all(
            "SELECT email, role, expires_at FROM invites WHERE account_id = ? AND accepted_at IS NULL AND expires_at > ? ORDER BY email",
            vec![num(&org), SqlValue::Text(iso(app, 0))],
        )
        .await
        .map_err(db_fail)?;
    let invites: Vec<String> = invites
        .iter()
        .map(|i| {
            js::object_raw(vec![
                ("email".into(), json!(i.text("email")).to_string()),
                ("role".into(), json!(i.text("role")).to_string()),
                ("expiresAt".into(), json!(i.text("expires_at")).to_string()),
            ])
        })
        .collect();
    Ok(ok(js::object_raw(vec![
        (
            "org".into(),
            js::object_raw(vec![
                ("id".into(), int_or_null(&acc, "id")),
                ("name".into(), json!(acc.text("name")).to_string()),
            ]),
        ),
        ("people".into(), format!("[{}]", list.join(","))),
        ("invites".into(), format!("[{}]", invites.join(","))),
    ])))
}

async fn set_ai(app: &App, ctx: &Ctx, u: &User, uid: &str) -> Result<Reply, Fail> {
    let org = owned(app, u, query(ctx, "org"), false).await?;
    let body = if ctx.body.is_object() {
        ctx.body.clone()
    } else {
        json!({})
    };
    let (chat, providers) = validate_ai(&body).map_err(|e| http(400, &e))?;
    let r = app
        .db
        .get(
            &format!("{MEMBERS} AND m.user_id = ?"),
            vec![num(&org), SqlValue::Text(uid.into())],
        )
        .await
        .map_err(db_fail)?
        .ok_or_else(|| http(404, "Not found."))?;
    if chat && !egress::ai_chat_allowed(&r.text("role")) {
        return Err(refused(422, MSG_ROLE_NO_AI, "ai_role_denied"));
    }
    app.db
        .run(
            "INSERT INTO member_ai_access (account_id, user_id, ai_chat, providers_json, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (account_id, user_id) DO UPDATE SET ai_chat = excluded.ai_chat, providers_json = excluded.providers_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at",
            vec![
                num(&org),
                SqlValue::Text(uid.into()),
                SqlValue::Integer(i64::from(chat)),
                SqlValue::Text(json!(providers).to_string()),
                SqlValue::Text(u.id.clone()),
                SqlValue::Text(iso(app, 0)),
            ],
        )
        .await
        .map_err(db_fail)?;
    let detail = format!(
        "{}{}",
        if chat { "chat on" } else { "chat off" },
        if providers.is_empty() {
            "; every allowed provider".to_string()
        } else {
            format!("; {}", providers.join(","))
        }
    );
    log(
        app,
        Entry {
            event: "ai-access",
            org: Some(&org),
            actor: &u.email,
            user_id: Some(uid.into()),
            email: &r.text("email"),
            detail,
        },
    )
    .await?;
    Ok(ok(person(app, &org, &r).await?))
}

/// `addPerson`: an owner adds a person with a password (no mail needed); an existing account only gets the membership.
async fn add_person(app: &App, ctx: &Ctx, u: &User) -> Result<Reply, Fail> {
    let org = owned(app, u, query(ctx, "org"), false).await?;
    let e = js::trim(body_str(ctx, "email")).to_lowercase();
    let role = match body_str(ctx, "role") {
        "" => "editor".to_string(),
        r => r.to_string(),
    };
    if !crate::auth::valid_email(&e) {
        return Err(http(400, "Enter a valid email address."));
    }
    if !crate::auth::ROLES.contains(&role.as_str()) {
        return Err(http(400, "Role must be owner, editor, approver or viewer."));
    }
    let found = app
        .db
        .get(
            "SELECT id FROM users WHERE email = ?",
            vec![SqlValue::Text(e.clone())],
        )
        .await
        .map_err(db_fail)?
        .map(|r| r.text("id"));
    if found.is_none() {
        let pe = crate::auth::password_error(ctx.body.get("password"));
        if !pe.is_empty() {
            return Err(http(400, pe));
        }
    }
    let id = match &found {
        Some(id) => {
            let member = app
                .db
                .get(
                    "SELECT user_id FROM members WHERE account_id = ? AND user_id = ?",
                    vec![num(&org), SqlValue::Text(id.clone())],
                )
                .await
                .map_err(db_fail)?;
            if member.is_some() {
                return Err(http(409, MSG_MEMBER));
            }
            id.clone()
        }
        None => crypto::uuid_v4().map_err(db_fail)?,
    };
    let hash = if found.is_none() {
        Some(crypto::hash_password(body_str(ctx, "password")).map_err(db_fail)?)
    } else {
        None
    };
    let at = iso(app, 0);
    let name = js::slice_utf16(body_str(ctx, "name"), 120);
    let (o, uid, mail, r2) = (num(&org), id.clone(), e.clone(), role.clone());
    app.db
        .tx(move |t| -> Result<(), crate::db::DbError> {
            if let Some(h) = &hash {
                t.run(
                    "INSERT INTO users (id, email, name, created_at, password_hash) VALUES (?, ?, ?, ?, ?)",
                    &[SqlValue::Text(uid.clone()), SqlValue::Text(mail), SqlValue::Text(name), SqlValue::Text(at.clone()), SqlValue::Text(h.clone())],
                )?;
            }
            t.run(
                "INSERT INTO members (account_id, user_id, role, created_at) VALUES (?, ?, ?, ?)",
                &[o, SqlValue::Text(uid), SqlValue::Text(r2), SqlValue::Text(at)],
            )?;
            Ok(())
        })
        .await
        .map_err(db_fail)?;
    let existing = found.is_some();
    log(
        app,
        Entry {
            event: "invite",
            org: Some(&org),
            actor: &u.email,
            user_id: Some(id.clone()),
            email: &e,
            detail: format!(
                "{role}{}",
                if existing {
                    "; existing account"
                } else {
                    "; added with a password"
                }
            ),
        },
    )
    .await?;
    let r = app
        .db
        .get(
            &format!("{MEMBERS} AND m.user_id = ?"),
            vec![num(&org), SqlValue::Text(id)],
        )
        .await
        .map_err(db_fail)?
        .ok_or_else(|| http(404, "Not found."))?;
    let mut body = person(app, &org, &r).await?;
    body.pop();
    body.push_str(&format!(",\"existing\":{existing}}}"));
    Ok(ok(body))
}

/// `setPassword`: an owner (only for a person in no organisation it does not own, never a server admin) or a server admin
/// sets a member's password; every session of that person ends.
async fn set_password(app: &App, ctx: &Ctx, u: &User, uid: &str) -> Result<Reply, Fail> {
    let org = owned(app, u, query(ctx, "org"), false).await?;
    let r = app
        .db
        .get(
            &format!("{MEMBERS} AND m.user_id = ?"),
            vec![num(&org), SqlValue::Text(uid.into())],
        )
        .await
        .map_err(db_fail)?
        .ok_or_else(|| http(404, "Not found."))?;
    let pe = crate::auth::password_error(ctx.body.get("password"));
    if !pe.is_empty() {
        return Err(http(400, pe));
    }
    let admin = is_admin(app, u);
    if !admin && uid != u.id {
        let target_admin = app
            .config
            .admins
            .iter()
            .any(|a| js::trim(a).to_lowercase() == r.text("email").to_lowercase());
        let other = app
            .db
            .get(
                "SELECT account_id FROM members WHERE user_id = ? AND account_id NOT IN (SELECT account_id FROM members WHERE user_id = ? AND role = 'owner' AND deactivated_at IS NULL)",
                vec![SqlValue::Text(uid.into()), SqlValue::Text(u.id.clone())],
            )
            .await
            .map_err(db_fail)?;
        if target_admin || other.is_some() {
            return Err(http(403, MSG_OTHER_ORG));
        }
    }
    let hash = crypto::hash_password(body_str(ctx, "password")).map_err(db_fail)?;
    let id = uid.to_string();
    app.db
        .tx(move |t| -> Result<(), crate::db::DbError> {
            t.run(
                "UPDATE users SET password_hash = ? WHERE id = ?",
                &[SqlValue::Text(hash), SqlValue::Text(id.clone())],
            )?;
            t.run(
                "DELETE FROM sessions WHERE user_id = ?",
                &[SqlValue::Text(id)],
            )?;
            Ok(())
        })
        .await
        .map_err(db_fail)?;
    log(
        app,
        Entry {
            event: "password",
            org: Some(&org),
            actor: &u.email,
            user_id: Some(uid.into()),
            email: &r.text("email"),
            detail: if admin { "server admin" } else { "owner" }.into(),
        },
    )
    .await?;
    Ok(ok(js::object_raw(vec![(
        "passwordSet".into(),
        json!(uid).to_string(),
    )])))
}

async fn remove(app: &App, ctx: &Ctx, u: &User, uid: &str) -> Result<Reply, Fail> {
    let org = owned(app, u, query(ctx, "org"), false).await?;
    let r = app
        .db
        .get(
            &format!("{MEMBERS} AND m.user_id = ?"),
            vec![num(&org), SqlValue::Text(uid.into())],
        )
        .await
        .map_err(db_fail)?
        .ok_or_else(|| http(404, "Not found."))?;
    if uid == u.id {
        return Err(http(409, "You cannot remove yourself."));
    }
    if r.text("role") == "owner" {
        let n = app
            .db
            .get(
                "SELECT COUNT(*) AS n FROM members WHERE account_id = ? AND role = 'owner' AND deactivated_at IS NULL",
                vec![num(&org)],
            )
            .await
            .map_err(db_fail)?
            .map_or(0, |x| js::number_of_str(&x.text("n")) as i64);
        if n <= 1 {
            return Err(http(409, "An organisation needs at least one owner."));
        }
    }
    let (o, id) = (num(&org), uid.to_string());
    app.db
        .tx(move |t| -> Result<(), crate::db::DbError> {
            let p = [o.clone(), SqlValue::Text(id.clone())];
            t.run("DELETE FROM project_access WHERE account_id = ? AND user_id = ? AND role = 'grantee'", &p)?;
            t.run("DELETE FROM member_ai_access WHERE account_id = ? AND user_id = ?", &p)?;
            t.run("DELETE FROM members WHERE account_id = ? AND user_id = ?", &p)?;
            let me = [SqlValue::Text(id.clone())];
            if t.get("SELECT user_id FROM members WHERE user_id = ?", &me)?.is_none() {
                t.run("DELETE FROM sessions WHERE user_id = ?", &me)?;
            }
            Ok(())
        })
        .await
        .map_err(db_fail)?;
    log(
        app,
        Entry {
            event: "remove",
            org: Some(&org),
            actor: &u.email,
            user_id: Some(uid.into()),
            email: &r.text("email"),
            detail: r.text("role"),
        },
    )
    .await?;
    Ok(ok(js::object_raw(vec![(
        "removed".into(),
        json!(uid).to_string(),
    )])))
}

fn log_filter(org: &str, event: &str) -> Result<(String, Vec<SqlValue>), Fail> {
    if !event.is_empty() && !EVENTS.contains(&event) {
        return Err(http(
            400,
            &format!("event must be one of {}.", EVENTS.join(", ")),
        ));
    }
    let (mut w, mut p) = (vec![], vec![]);
    if !org.is_empty() {
        w.push("(account_id = ? OR (account_id IS NULL AND user_id IN (SELECT user_id FROM members WHERE account_id = ?)))".to_string());
        p.push(num(org));
        p.push(num(org));
    }
    if !event.is_empty() {
        w.push("event = ?".into());
        p.push(SqlValue::Text(event.into()));
    }
    Ok((
        if w.is_empty() {
            "1 = 1".into()
        } else {
            w.join(" AND ")
        },
        p,
    ))
}

fn log_json(r: &Row) -> String {
    js::object_raw(vec![
        ("id".into(), json!(r.text("id")).to_string()),
        ("at".into(), json!(r.text("created_at")).to_string()),
        ("event".into(), json!(r.text("event")).to_string()),
        ("orgId".into(), int_or_null(r, "account_id")),
        ("actor".into(), json!(r.text("actor_email")).to_string()),
        ("email".into(), json!(r.text("email")).to_string()),
        ("detail".into(), json!(r.text("detail")).to_string()),
    ])
}

async fn access_log(app: &App, ctx: &Ctx, u: &User) -> Result<Reply, Fail> {
    let org = owned(app, u, query(ctx, "org"), true).await?;
    purge(app).await?;
    let (wh, mut p) = log_filter(&org, query(ctx, "event"))?;
    let page = digits(query(ctx, "page"), 6).unwrap_or(1).max(1);
    let limit = digits(query(ctx, "limit"), 4).unwrap_or(50).clamp(1, 200);
    let total = app
        .db
        .get(
            &format!("SELECT COUNT(*) AS n FROM access_log WHERE {wh}"),
            p.clone(),
        )
        .await
        .map_err(db_fail)?
        .map_or(0, |r| js::number_of_str(&r.text("n")) as i64);
    p.push(SqlValue::Integer(limit));
    p.push(SqlValue::Integer((page - 1) * limit));
    let rows = app
        .db
        .all(
            &format!("SELECT * FROM access_log WHERE {wh} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?"),
            p,
        )
        .await
        .map_err(db_fail)?;
    let rows: Vec<String> = rows.iter().map(log_json).collect();
    Ok(ok(js::object_raw(vec![
        ("rows".into(), format!("[{}]", rows.join(","))),
        ("total".into(), total.to_string()),
        ("page".into(), page.to_string()),
        ("limit".into(), limit.to_string()),
        ("keepDays".into(), KEEP_DAYS.to_string()),
    ])))
}

fn csv(rows: &[Row]) -> String {
    let mut out = vec!["id,at,event,org_id,actor,email,detail".to_string()];
    for r in rows {
        let org = int_or_null(r, "account_id");
        let cells = [
            r.text("id"),
            r.text("created_at"),
            r.text("event"),
            if org == "null" { String::new() } else { org },
            r.text("actor_email"),
            r.text("email"),
            r.text("detail"),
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

async fn export(app: &App, ctx: &Ctx, u: &User) -> Result<Reply, Fail> {
    let org = owned(app, u, query(ctx, "org"), true).await?;
    let format = match query(ctx, "format") {
        "" => "csv",
        f => f,
    };
    if format != "csv" && format != "json" {
        return Err(http(400, "format must be csv or json."));
    }
    purge(app).await?;
    let (wh, mut p) = log_filter(&org, query(ctx, "event"))?;
    p.push(SqlValue::Integer(EXPORT_MAX));
    let rows = app
        .db
        .all(
            &format!(
                "SELECT * FROM access_log WHERE {wh} ORDER BY created_at DESC, id DESC LIMIT ?"
            ),
            p,
        )
        .await
        .map_err(db_fail)?;
    Ok(if format == "csv" {
        file_reply(
            "solvarium-access-log.csv",
            "text/csv; charset=utf-8",
            csv(&rows).as_bytes(),
        )
    } else {
        let items: Vec<String> = rows.iter().map(log_json).collect();
        file_reply(
            "solvarium-access-log.json",
            "application/json; charset=utf-8",
            format!("{{\"rows\":[{}]}}", items.join(",")).as_bytes(),
        )
    })
}

pub(crate) async fn answer(app: &App, op: Op, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let u = ctx
        .user
        .as_ref()
        .ok_or_else(|| http(401, "Sign in first."))?;
    match op {
        Op::People => people(app, ctx, u).await,
        Op::Add => add_person(app, ctx, u).await,
        Op::Password => set_password(app, ctx, u, m.get(1).map_or("", String::as_str)).await,
        Op::SetAi => set_ai(app, ctx, u, m.get(1).map_or("", String::as_str)).await,
        Op::Remove => remove(app, ctx, u, m.get(1).map_or("", String::as_str)).await,
        Op::Log => access_log(app, ctx, u).await,
        Op::Export => export(app, ctx, u).await,
    }
}

/// Before an AI / report / export route: enforces `member_hidden` parts and per-member AI access.
pub(crate) async fn before(app: &App, path: &str, ctx: &Ctx) -> Result<(), Fail> {
    let Some(u) = ctx.user.as_ref() else {
        return Ok(());
    };
    if let Some((org_id, rest)) = org_path(path) {
        let target = match rest.as_slice() {
            ["export"] => Some("export"),
            ["reports", "pdf"] => Some("reports/pdf"),
            ["reports", "share"] => Some("reports/share"),
            _ => None,
        };
        if let Some(kind) = target {
            if !is_admin(app, u) && role_in(app, &u.id, org_id).await?.as_deref() == Some("viewer")
            {
                let mh = app
                    .db
                    .get(
                        "SELECT hidden_json FROM member_hidden WHERE account_id = ? AND user_id = ?",
                        vec![num(org_id), SqlValue::Text(u.id.clone())],
                    )
                    .await
                    .map_err(db_fail)?;
                let hid = mh
                    .map(|r| parse_list(&r.text("hidden_json")))
                    .unwrap_or_default();
                if kind == "export" && hid.iter().any(|x| x == "export") {
                    return Err(http(403, MSG_EXPORT_OFF));
                }
                if kind.starts_with("reports/") {
                    if hid.iter().any(|x| x == "reports") {
                        return Err(refused(403, MSG_REPORTS_OFF, "hidden_part_denied"));
                    }
                    if kind == "reports/pdf" && hid.iter().any(|x| x == "export") {
                        return Err(refused(403, MSG_EXPORT_OFF, "hidden_part_denied"));
                    }
                }
            }
            return Ok(());
        }
    }
    let is_ai_read = path.starts_with("/api/ai/");
    if !AI_PATHS.contains(&path) && !is_ai_read {
        return Ok(());
    }
    let asked = Some(query(ctx, "org"))
        .filter(|s| !s.is_empty())
        .or(ctx.tenant.as_deref())
        .map(str::to_string);
    let orgs = app
        .db
        .all(
            "SELECT o.id, m.role, mh.hidden_json FROM members m JOIN accounts o ON o.id = m.account_id LEFT JOIN member_hidden mh ON mh.account_id = m.account_id AND mh.user_id = m.user_id WHERE m.user_id = ? ORDER BY o.name",
            vec![SqlValue::Text(u.id.clone())],
        )
        .await
        .map_err(db_fail)?;
    let hit = match asked {
        Some(want) => orgs.into_iter().find(|o| int_or_null(o, "id") == want),
        None => orgs.into_iter().next(),
    };
    let Some(org) = hit else {
        return Ok(());
    };
    if !is_admin(app, u)
        && org.text("role") == "viewer"
        && parse_list(&org.text("hidden_json"))
            .iter()
            .any(|x| x == "ai")
    {
        return Err(refused(403, MSG_CHAT_OFF, "ai_member_denied"));
    }
    if !AI_PATHS.contains(&path) || !egress::ai_chat_allowed(&org.text("role")) {
        return Ok(());
    }
    let row = app
        .db
        .get(
            "SELECT ai_chat, providers_json FROM member_ai_access WHERE account_id = ? AND user_id = ?",
            vec![
                org.get("id").cloned().unwrap_or(SqlValue::Null),
                SqlValue::Text(u.id.clone()),
            ],
        )
        .await
        .map_err(db_fail)?;
    let Some(row) = row else {
        return Ok(());
    };
    if row.text("ai_chat") != "1" {
        return Err(refused(403, MSG_CHAT_OFF, "ai_member_denied"));
    }
    let list = parse_list(&row.text("providers_json"));
    if (path == "/api/ai/chat" || path == "/api/page-agent/step") && !list.is_empty() {
        let id = match ctx.body.get("id") {
            Some(Value::String(s)) => s.as_str(),
            _ => "",
        };
        let provider = crate::routes::ai::preset_by_id(id).id;
        if !list.iter().any(|p| p == provider) {
            return Err(refused(
                403,
                &format!(
                    "The provider '{provider}' is not enabled for you. Ask an owner (People & Access)."
                ),
                "ai_provider_denied",
            ));
        }
    }
    Ok(())
}

fn status_of(out: &Result<Reply, Fail>) -> u16 {
    match out {
        Ok(r) => r.status,
        Err(Fail::Http { status, .. } | Fail::Refused { status, .. }) => *status,
        Err(Fail::Internal(_)) => 500,
    }
}

/// `/api/orgs/<digits>/...` split: (org, the rest split on '/').
fn org_path(path: &str) -> Option<(&str, Vec<&str>)> {
    let rest = path.strip_prefix("/api/orgs/")?;
    let mut parts = rest.split('/');
    let org = parts.next()?;
    if !org_id_ok(org) {
        return None;
    }
    Some((org, parts.collect()))
}

fn word(s: &str) -> bool {
    !s.is_empty()
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

/// The organisation event of a route: (event, org, target user id, project id).
fn org_event<'a>(method: &str, path: &'a str) -> Option<(&'static str, &'a str, &'a str, &'a str)> {
    let (org, rest) = org_path(path)?;
    match (method, rest.as_slice()) {
        ("POST", ["invites"]) => Some(("invite", org, "", "")),
        ("PUT", ["members", m]) if word(m) => Some(("role", org, m, "")),
        ("POST", ["members", m, "deactivate"]) if word(m) => Some(("deactivate", org, m, "")),
        ("POST", ["members", m, "reactivate"]) if word(m) => Some(("reactivate", org, m, "")),
        ("PUT", ["projects", p, "access", m]) if word(p) && word(m) => Some(("grant", org, m, p)),
        ("DELETE", ["projects", p, "access", m]) if word(p) && word(m) => {
            Some(("revoke", org, m, p))
        }
        _ => None,
    }
}

fn body_str<'a>(ctx: &'a Ctx, k: &str) -> &'a str {
    match ctx.body.get(k) {
        Some(Value::String(s)) => s.as_str(),
        _ => "",
    }
}

/// After a route: the sign-in and organisation events of the log. Never changes the answer; a failure goes to the server log.
pub(crate) async fn note(
    app: &App,
    method: &str,
    path: &str,
    ctx: &Ctx,
    out: &Result<Reply, Fail>,
) {
    if let Err(e) = note_inner(app, method, path, ctx, out).await {
        eprintln!("people: {e:?}");
    }
}

async fn note_inner(
    app: &App,
    method: &str,
    path: &str,
    ctx: &Ctx,
    out: &Result<Reply, Fail>,
) -> Result<(), Fail> {
    let status = status_of(out);
    let sign_in = matches!(
        path,
        "/api/auth/signin"
            | "/api/auth/code"
            | "/api/auth/login"
            | "/api/auth/password/set"
            | "/api/auth/sso/callback"
    );
    if method == "POST" && sign_in {
        if status == 200 {
            let body = match out {
                Ok(r) => r.body.as_deref().unwrap_or(""),
                Err(_) => "",
            };
            let v: Value = serde_json::from_str(body).unwrap_or(Value::Null);
            let id = v.pointer("/user/id").and_then(Value::as_str).unwrap_or("");
            let email = v
                .pointer("/user/email")
                .and_then(Value::as_str)
                .unwrap_or("");
            if !id.is_empty() {
                return log(
                    app,
                    Entry {
                        event: "sign-in",
                        org: None,
                        actor: email,
                        user_id: Some(id.into()),
                        email,
                        detail: String::new(),
                    },
                )
                .await;
            }
            return Ok(());
        }
        let email = js::trim(body_str(ctx, "email")).to_lowercase();
        if (400..500).contains(&status) && status != 429 && !email.is_empty() {
            let u = app
                .db
                .get(
                    "SELECT id FROM users WHERE lower(email) = ?",
                    vec![SqlValue::Text(email.clone())],
                )
                .await
                .map_err(db_fail)?;
            return log(
                app,
                Entry {
                    event: "sign-in-failed",
                    org: None,
                    actor: &email,
                    user_id: u.map(|r| r.text("id")),
                    email: &email,
                    detail: status.to_string(),
                },
            )
            .await;
        }
        return Ok(());
    }
    let Some(user) = ctx.user.as_ref() else {
        return Ok(());
    };
    if status != 200 {
        return Ok(());
    }
    let Some((event, org, target, project)) = org_event(method, path) else {
        return Ok(());
    };
    if event == "invite" {
        let role = match body_str(ctx, "role") {
            "" => "editor",
            r => r,
        };
        return log(
            app,
            Entry {
                event,
                org: Some(org),
                actor: &user.email,
                user_id: None,
                email: js::trim(body_str(ctx, "email")),
                detail: role.into(),
            },
        )
        .await;
    }
    let email = app
        .db
        .get(
            "SELECT email FROM users WHERE id = ?",
            vec![SqlValue::Text(target.into())],
        )
        .await
        .map_err(db_fail)?
        .map(|r| r.text("email"))
        .unwrap_or_default();
    let detail = match event {
        "role" => body_str(ctx, "role").to_string(),
        "grant" | "revoke" => format!("project {project}"),
        _ => String::new(),
    };
    log(
        app,
        Entry {
            event,
            org: Some(org),
            actor: &user.email,
            user_id: Some(target.into()),
            email: &email,
            detail,
        },
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validate_ai_like_node() {
        assert_eq!(
            validate_ai(&json!({"chat": true, "providers": [" openai ", "claude", "openai"]})),
            Ok((true, vec!["claude".to_string(), "openai".to_string()]))
        );
        assert_eq!(
            validate_ai(&json!({"chat": "yes"})),
            Err("chat must be true or false.".to_string())
        );
        assert!(validate_ai(&json!({"chat": true, "providers": ["anthropic"]})).is_err());
        assert!(validate_ai(&json!({"chat": true, "providers": "openai"})).is_err());
        assert_eq!(validate_ai(&json!({"chat": false})), Ok((false, vec![])));
    }

    #[test]
    fn org_events_match_the_node_table() {
        assert_eq!(
            org_event("PUT", "/api/orgs/7/members/u-1"),
            Some(("role", "7", "u-1", ""))
        );
        assert_eq!(
            org_event("DELETE", "/api/orgs/7/projects/p1/access/u"),
            Some(("revoke", "7", "u", "p1"))
        );
        assert_eq!(
            org_event("POST", "/api/orgs/7/invites"),
            Some(("invite", "7", "", ""))
        );
        assert_eq!(org_event("PUT", "/api/orgs/abc/members/u"), None);
        assert_eq!(org_event("GET", "/api/orgs/7/members"), None);
        assert_eq!(org_event("POST", "/api/orgs/7/members/u/other"), None);
    }

    #[test]
    fn log_filter_scopes_an_owner() {
        let (w, p) = log_filter("7", "").unwrap_or_default();
        assert!(w.starts_with("(account_id = ?"));
        assert_eq!(p.len(), 2);
        assert_eq!(log_filter("", "").map(|x| x.0).unwrap_or_default(), "1 = 1");
        assert!(log_filter("7", "nope").is_err());
        assert_eq!(KEEP_DAYS, 90);
    }

    #[test]
    fn csv_guards_formulas() {
        assert_eq!(csv_cell("=cmd"), "'=cmd");
        assert_eq!(csv_cell("a,b"), "\"a,b\"");
    }
}
