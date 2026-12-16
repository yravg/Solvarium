//! `server/account.mjs` (T-12-06): the data export ZIP of an organisation (any member) and an owner deleting a member's account.
//! The export holds the same entries with the same text as Node's (`JSON.stringify(v, null, 2)` with JS key order, through
//! [`crate::jsvalue`]); the ZIP bytes differ (see [`crate::zip`]). The model key never leaves the server: `model-setup.json` says
//! only whether one is set.

use crate::auth::{Auth, AuthError, User};
use crate::db::{SqlValue, Tx};
use crate::jsvalue::{self, JsValue};
use crate::pipeline::{App, Ctx, Fail, Reply, file_reply};
use crate::routes::Port;
use crate::{auth, js, migrate, zip};
use serde_json::json;

/// The error of the slice-3 modules (account, usage, audit): a refusal, a database failure or anything else (500).
#[derive(Debug)]
pub enum E {
    /// `HttpError(status, message)`
    Http(u16, String),
    /// Anything else: 500, the text goes to the log.
    Other(String),
}

impl From<crate::db::DbError> for E {
    fn from(e: crate::db::DbError) -> Self {
        E::Other(e.to_string())
    }
}

impl From<AuthError> for E {
    fn from(e: AuthError) -> Self {
        match e {
            AuthError::Http(s, m) => E::Http(s, m),
            other => E::Other(other.to_string()),
        }
    }
}

impl From<E> for Fail {
    fn from(e: E) -> Self {
        match e {
            E::Http(status, message) => Fail::Http { status, message },
            E::Other(m) => Fail::Internal(m),
        }
    }
}

pub type R<T> = Result<T, E>;

pub(crate) fn text(s: &str) -> SqlValue {
    SqlValue::Text(s.to_string())
}

pub(crate) fn refuse<T>(status: u16, message: &str) -> R<T> {
    Err(E::Http(status, message.to_string()))
}

/// `safe(s)`: `String(s).replace(/[^\w.-]+/g, '_').slice(0, 80) || 'x'`.
pub fn safe(s: &str) -> String {
    let mut out = String::new();
    let mut run = false;
    for c in s.chars() {
        if c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '-') {
            out.push(c);
            run = false;
        } else if !run {
            out.push('_');
            run = true;
        }
    }
    out.truncate(80);
    if out.is_empty() { "x".into() } else { out }
}

fn log(
    t: &Tx<'_>,
    org: &SqlValue,
    actor: &str,
    action: &str,
    subject: SqlValue,
    at: &str,
) -> R<()> {
    t.run(
        "INSERT INTO account_audit (account_id, actor, action, subject, at) VALUES (?, ?, ?, ?, ?)",
        &[org.clone(), text(actor), text(action), subject, text(at)],
    )?;
    Ok(())
}

fn rows(t: &Tx<'_>, sql: &str, org: &SqlValue) -> R<JsValue> {
    Ok(JsValue::Arr(
        t.all(sql, std::slice::from_ref(org))?
            .iter()
            .map(JsValue::row)
            .collect(),
    ))
}

fn export(
    t: &Tx<'_>,
    user: &User,
    org: &SqlValue,
    org_str: &str,
    privileged: bool,
    clock: fn() -> i64,
) -> R<(String, Vec<u8>)> {
    let iso = || migrate::iso_from_ms(clock());
    let Some(role) = Auth::role_in(t, &user.id, org)? else {
        return refuse(404, "Organisation not found.");
    };
    if role == "viewer" && !privileged {
        if let Some(mh) = t.get(
            "SELECT hidden_json FROM member_hidden WHERE account_id = ? AND user_id = ?",
            &[org.clone(), text(&user.id)],
        )? {
            let hid_export = serde_json::from_str::<serde_json::Value>(&mh.text("hidden_json"))
                .ok()
                .and_then(|v| v.as_array().cloned())
                .is_some_and(|a| a.iter().any(|x| x.as_str() == Some("export")));
            if hid_export {
                return refuse(
                    403,
                    "Export is turned off for you in this organisation. Ask an owner (People & Access).",
                );
            }
        }
    }
    let caller = crate::routes::records::Caller {
        user: user.clone(),
        org: org_str.to_string(),
        admin: privileged,
        clock,
    };
    let sc = crate::routes::records::scope(t, &caller, &role)
        .map_err(|e| E::Other(format!("{e:?}")))?;
    let mut hidden_plan_ids: Vec<String> = Vec::new();
    let mut hidden_proj_keys: Vec<String> = Vec::new();
    if let Ok(ps) = crate::routes::records::projects(sc.idx.as_ref()) {
        for p in ps {
            if p.truthy() && !sc.can(p) {
                if let Some(pid) = p.get("plan_id").filter(|v| **v != JsValue::Null) {
                    hidden_plan_ids.push(crate::routes::records::str_of(Some(pid)));
                }
                hidden_proj_keys.push(crate::routes::records::str_of(p.get("id")));
                if let Some(code) = p.get("code").filter(|v| v.truthy()) {
                    hidden_proj_keys.push(crate::routes::records::str_of(Some(code)));
                }
            }
        }
    }
    log(t, org, &user.id, "export", SqlValue::Null, &iso())?;
    let o = t.get(
        "SELECT id, name, plan_tier, time_zone, created_at FROM accounts WHERE id = ?",
        std::slice::from_ref(org),
    )?;
    let name = o
        .as_ref()
        .and_then(|r| r.get("name"))
        .map_or_else(|| "undefined".to_string(), sql_string);
    let org_json = o.as_ref().map_or(JsValue::Null, JsValue::row);
    let readme = format!(
        "Solvarium data export for {name}\nExported {} by {}.\n\nrecords/<kind>/<id>.json holds each project, version, scenario, update and lesson. Chat sessions are private to each user, so they are not included.\nThe other files hold members, plan and project slots, billing and the audit logs.\nThe model key is not included; model-setup.json says only whether one is set.\n",
        iso(),
        user.email
    );
    let key_set = t
        .get(
            "SELECT 1 AS one FROM ai_setup WHERE account_id = ?",
            std::slice::from_ref(org),
        )?
        .is_some();
    let model = JsValue::Obj(vec![
        ("keySet".into(), JsValue::Bool(key_set)),
        (
            "usage".into(),
            rows(
                t,
                "SELECT window_start, count FROM ai_usage WHERE account_id = ?",
                org,
            )?,
        ),
    ]);
    let sub = t
        .get(
            "SELECT * FROM subscriptions WHERE account_id = ?",
            std::slice::from_ref(org),
        )?
        .map_or(JsValue::Null, |r| JsValue::row(&r));
    let mut files: Vec<(String, Vec<u8>)> = vec![
        ("README.txt".into(), readme.into_bytes()),
        ("organisation.json".into(), org_json.pretty().into_bytes()),
    ];
    let members_sql = format!(
        "SELECT u.email, u.name, m.role, m.created_at FROM members m JOIN users u ON u.id = m.user_id WHERE m.account_id = ? ORDER BY u.email{}",
        t.bin()
    );
    let plan_projects = JsValue::Arr(
        t.all(
            "SELECT * FROM projects WHERE account_id = ?",
            std::slice::from_ref(org),
        )?
        .iter()
        .filter(|r| {
            let id = r.get("id").map_or_else(String::new, sql_string);
            !hidden_plan_ids.contains(&id)
        })
        .map(JsValue::row)
        .collect(),
    );
    files.push(("members.json".into(), rows(t, members_sql.as_str(), org)?.pretty().into_bytes()));
    files.push((
        "invites.json".into(),
        rows(
            t,
            "SELECT email, role, expires_at, accepted_at FROM invites WHERE account_id = ?",
            org,
        )?
        .pretty()
        .into_bytes(),
    ));
    files.push(("plan-projects.json".into(), plan_projects.pretty().into_bytes()));
    for (file, sql) in [
        (
            "archive-events.json",
            "SELECT * FROM archive_events WHERE account_id = ?",
        ),
        (
            "plan-audit.json",
            "SELECT * FROM plan_audit WHERE account_id = ? ORDER BY id",
        ),
        (
            "account-audit.json",
            "SELECT * FROM account_audit WHERE account_id = ? ORDER BY id",
        ),
        (
            "audit-log.json",
            "SELECT * FROM audit_log WHERE account_id = ? ORDER BY id",
        ),
    ] {
        files.push((file.into(), rows(t, sql, org)?.pretty().into_bytes()));
    }
    files.push(("subscription.json".into(), sub.pretty().into_bytes()));
    files.push((
        "invoices.json".into(),
        rows(
            t,
            "SELECT * FROM invoices WHERE account_id = ? ORDER BY issued_at",
            org,
        )?
        .pretty()
        .into_bytes(),
    ));
    files.push(("model-setup.json".into(), model.pretty().into_bytes()));
    // home-hub, owner decision 2026-11-03: chat sessions are private to each user, so the organisation export leaves them out
    for r in t.all(
        "SELECT * FROM records WHERE account_id = ? AND kind <> 'session'",
        std::slice::from_ref(org),
    )? {
        let kind_s = r.get("kind").map_or_else(|| "undefined".into(), sql_string);
        let id_s = r.get("id").map_or_else(|| "undefined".into(), sql_string);
        if (kind_s == "version" || kind_s == "scenario")
            && !sc
                .can_cut(&id_s)
                .map_err(|e| E::Other(format!("{e:?}")))?
        {
            continue;
        }
        if let Some(pv) = r.get("project").filter(|v| !matches!(v, SqlValue::Null))
            && hidden_proj_keys.contains(&sql_string(pv))
        {
            continue;
        }
        let col = |k: &str| r.get(k).map_or(JsValue::Null, JsValue::sql);
        let mut data = match r.get("data") {
            None | Some(SqlValue::Null) => JsValue::Null, // JSON.parse(null) reads "null"
            Some(v) => jsvalue::parse(&sql_string(v)).map_err(|e| E::Other(e.to_string()))?,
        };
        if kind_s == "project" && id_s == "index" {
            data = sc.cut_index(data);
        }
        let entry = JsValue::Obj(vec![
            ("id".into(), col("id")),
            ("project".into(), col("project")),
            ("updatedBy".into(), col("updated_by")),
            ("updatedAt".into(), col("updated_at")),
            ("data".into(), data),
        ]);
        let path = format!("records/{kind_s}/{}.json", safe(&id_s));
        let bytes = entry.pretty().into_bytes();
        match files.iter_mut().find(|(n, _)| *n == path) {
            Some(f) => f.1 = bytes,
            None => files.push((path, bytes)),
        }
    }
    let at = iso();
    let zipped = zip::zip(&files, &at).map_err(|e| E::Other(e.to_string()))?;
    Ok((
        format!("schedmate-{}-{}.zip", safe(&name), &at[..10]),
        zipped,
    ))
}

/// `String(v)` of a column value.
fn sql_string(v: &SqlValue) -> String {
    match v {
        SqlValue::Null => "null".into(),
        SqlValue::Integer(i) => i.to_string(),
        SqlValue::Real(f) => js::number_json(*f),
        SqlValue::Text(s) => s.clone(),
        SqlValue::Blob(b) => b.iter().map(u8::to_string).collect::<Vec<_>>().join(","),
    }
}

fn delete_user(
    t: &Tx<'_>,
    admin: &User,
    org: &SqlValue,
    user_id: &str,
    clock: fn() -> i64,
) -> R<()> {
    t.lock_account(org.as_i64().unwrap_or(0))?; // one deletion per organisation at a time
    let target = t.get(
        "SELECT u.* FROM members m JOIN users u ON u.id = m.user_id WHERE m.account_id = ? AND m.user_id = ?",
        &[org.clone(), text(user_id)],
    )?;
    let Some(target) = target else {
        return refuse(404, "Member not found.");
    };
    let mut elsewhere = 0;
    let mine = t.all(
        "SELECT account_id FROM members WHERE user_id = ?",
        &[text(user_id)],
    )?;
    for m in &mine {
        let o = m.get("account_id").cloned().unwrap_or(SqlValue::Null);
        if Auth::role_in(t, &admin.id, &o)?.as_deref() != Some("owner") {
            elsewhere += 1;
        }
    }
    if elsewhere > 0 {
        return refuse(
            409,
            "This person also belongs to an organisation you do not own. Remove them from this organisation instead.",
        );
    }
    let email = target.get("email").cloned().unwrap_or(SqlValue::Null);
    t.run("DELETE FROM sessions WHERE user_id = ?", &[text(user_id)])?;
    t.run("DELETE FROM members WHERE user_id = ?", &[text(user_id)])?;
    t.run(
        "DELETE FROM invites WHERE email = ? AND accepted_at IS NULL",
        std::slice::from_ref(&email),
    )?;
    t.run("DELETE FROM magic_links WHERE email = ?", &[email])?;
    // Records and invites they wrote stay with the organisation, now attributed to the owner who deleted them.
    t.run(
        "UPDATE records SET updated_by = ? WHERE updated_by = ?",
        &[text(&admin.id), text(user_id)],
    )?;
    t.run(
        "UPDATE invites SET invited_by = ? WHERE invited_by = ?",
        &[text(&admin.id), text(user_id)],
    )?;
    t.run("DELETE FROM users WHERE id = ?", &[text(user_id)])?;
    for m in &mine {
        let o = m.get("account_id").cloned().unwrap_or(SqlValue::Null);
        log(
            t,
            &o,
            &admin.id,
            "delete-user",
            text(user_id),
            &migrate::iso_from_ms(clock()),
        )?;
    }
    Ok(())
}

/// The account routes: GET /api/orgs/:org/export and DELETE /api/orgs/:org/members/:user.
pub(crate) async fn answer(app: &App, port: Port, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let user = ctx
        .user
        .clone()
        .ok_or_else(|| Fail::Internal("signed-in route without a user".into()))?;
    let g = |i: usize| m.get(i).cloned().unwrap_or_default();
    let (org, clock) = (auth::num(&g(1)), app.clock);
    match port {
        Port::Export => {
            let org_str = g(1);
            let privileged = app.auth.is_privileged(&user.email.to_lowercase());
            // log, then the reads: on Node's db, one statement after another without a transaction
            let (name, bytes) = app
                .db
                .call(move |t| export(t, &user, &org, &org_str, privileged, clock))
                .await?;
            Ok(file_reply(&name, "application/zip", &bytes))
        }
        _ => {
            let user_id = g(2);
            let (a, o, uid) = (user.id.clone(), org.clone(), user_id.clone());
            let own = app.db.call(move |t| Auth::role_in(t, &a, &o)).await?;
            match own.as_deref() {
                None => {
                    return Err(Fail::Http {
                        status: 404,
                        message: "Organisation not found.".into(),
                    });
                }
                Some("owner") => {}
                Some(_) => {
                    return Err(Fail::Http {
                        status: 403,
                        message: "Only an owner can delete an account.".into(),
                    });
                }
            }
            if user_id == user.id {
                return Err(Fail::Http {
                    status: 409,
                    message: "You cannot delete your own account here. Ask another owner.".into(),
                });
            }
            app.db
                .tx(move |t| delete_user(t, &user, &org, &uid, clock))
                .await?;
            Ok(Reply {
                status: 200,
                body: Some(js::object(vec![("deleted".into(), json!(user_id))])),
                headers: vec![],
            })
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn safe_like_the_regex() {
        assert_eq!(safe("Acme Ltd. (EU)"), "Acme_Ltd._EU_");
        assert_eq!(safe(""), "x");
        assert_eq!(safe("\u{e9}t\u{e9}"), "_t_");
        assert_eq!(safe(&"a".repeat(90)).len(), 80);
    }
}
