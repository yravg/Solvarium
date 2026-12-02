//! Port of `server/share.mjs` (`shareRoutes`, HCK-007): POST /api/orgs/:org/reports/share mails a report notice to members of the
//! organisation and writes an `export` row to the audit trail. Mail goes through the configured mailer ([`crate::mail::Mailer`],
//! the same `MAIL_PROVIDER` settings the sign-in mails use); `delivered` is true for resend / postmark only. Also the audit-row
//! writer the slice 8 modules share (`trail`: `audit.add` / `audit.systemAdd` of `server/audit.mjs` for rows the server builds).
//! The audit row's stream event (`publish(org, 'audit', ...)`) waits for slice 7: no stream in Rust, so no answer differs.

use super::records::{Caller, Oops, R, body_of, http, member, reply, role_in};
use crate::db::{SqlValue, Tx};
use crate::jsvalue::JsValue;
use crate::mail::Mailer;
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::{auth::User, js};
use serde_json::json;

const MAX_TO: usize = 20;

/// `appUrl` of share.mjs and clientLink.mjs (`APP_URL`, else the local app).
pub(crate) fn app_url(app: &App) -> String {
    if app.config.app_url.is_empty() {
        "http://localhost:33033".into()
    } else {
        app.config.app_url.clone()
    }
}

/// `text(v)` of audit.mjs: `null` for an empty value, else the first 500 UTF-16 units.
fn cap(v: Option<&str>) -> SqlValue {
    match v {
        None | Some("") => SqlValue::Null,
        Some(s) => SqlValue::Text(js::slice_utf16(s, 500)),
    }
}

/// One row the server writes to an organisation's audit trail (`append` of audit.mjs with `result: 'ok'`, no ref); `detail` is the
/// JSON text of a non-empty object or `None`. A detail over 16000 characters is refused (413) as audit.mjs does.
pub(crate) struct Row<'a> {
    pub action: &'a str,
    pub project: Option<&'a str>,
    pub subject: Option<&'a str>,
    pub message: Option<&'a str>,
    pub detail: Option<String>,
}

pub(crate) fn trail(t: &Tx<'_>, account: SqlValue, user: &User, row: Row<'_>, at: &str) -> R<()> {
    if row
        .detail
        .as_deref()
        .is_some_and(|d| js::utf16_len(d) > 16000)
    {
        return Err(http(413, "Audit detail is too large."));
    }
    let who = [&user.email, &user.name, &user.id]
        .into_iter()
        .find(|s| !s.is_empty())
        .cloned()
        .unwrap_or_default();
    let text = |s: &str| SqlValue::Text(s.to_string());
    t.get(
        r#"INSERT INTO audit_log (account_id, user_id, "user", action, project, version, subject, result, message, detail, ref, at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id"#,
        &[
            account,
            text(&user.id),
            text(&who),
            text(row.action),
            cap(row.project),
            SqlValue::Null,
            cap(row.subject),
            text("ok"),
            cap(row.message),
            row.detail.map_or(SqlValue::Null, SqlValue::Text),
            SqlValue::Null,
            text(at),
        ],
    )?;
    Ok(())
}

/// `plain(v, n)`: tags and control characters to spaces, whitespace runs to one space, trimmed, the first `n` UTF-16 units.
fn plain(v: Option<&JsValue>, n: usize) -> String {
    let s = match v {
        None | Some(JsValue::Null) => String::new(),
        Some(x) => x.string(),
    };
    let mut no_tags = String::with_capacity(s.len());
    let mut rest = s.as_str();
    while let Some(i) = rest.find('<') {
        no_tags.push_str(&rest[..i]);
        match rest[i..].find('>') {
            Some(j) => {
                no_tags.push(' ');
                rest = &rest[i + j + 1..];
            }
            None => {
                no_tags.push_str(&rest[i..]);
                rest = "";
            }
        }
    }
    no_tags.push_str(rest);
    let mut out = String::with_capacity(no_tags.len());
    let mut space = false;
    for ch in no_tags.chars() {
        let ctl = ch <= '\u{1f}' || ch == '\u{7f}';
        if ctl || js::is_space(ch) {
            if !space {
                out.push(' ');
            }
            space = true;
        } else {
            out.push(ch);
            space = false;
        }
    }
    js::slice_utf16(js::trim(&out), n)
}

fn send_body(t: &Tx<'_>, c: &Caller, body: &JsValue) -> R<(String, String, Vec<String>)> {
    let role = role_in(t, SqlValue::Text(c.user.id.clone()), c.onum())?
        .ok_or_else(|| http(404, "Not found."))?;
    if role == "viewer" {
        return Err(http(403, "Viewers cannot share reports."));
    }
    let title = plain(body.prop("title").map_err(Oops::Internal)?, 120);
    let summary = plain(body.get("summary"), 600);
    if title.is_empty() {
        return Err(http(400, "Give the report a title."));
    }
    let mut to: Vec<String> = Vec::new();
    if let Some(JsValue::Arr(list)) = body.get("to") {
        for e in list {
            let s = js::trim(&e.string()).to_lowercase();
            if !s.is_empty() && !to.contains(&s) {
                to.push(s);
            }
        }
    }
    if to.is_empty() || to.len() > MAX_TO {
        return Err(http(400, &format!("Give 1 to {MAX_TO} recipients.")));
    }
    let ok: Vec<String> = t
        .all(
            "SELECT u.email AS email FROM members m JOIN users u ON u.id = m.user_id WHERE m.account_id = ?",
            &[c.onum()],
        )?
        .iter()
        .map(|r| r.text("email").to_lowercase())
        .collect();
    let outsiders: Vec<&str> = to
        .iter()
        .filter(|e| !ok.contains(e))
        .map(String::as_str)
        .collect();
    if !outsiders.is_empty() {
        return Err(http(
            400,
            &format!(
                "Only members of the organisation can receive a shared report: {}",
                outsiders.join(", ")
            ),
        ));
    }
    Ok((title, summary, to))
}

async fn send(app: &App, ctx: &Ctx, org: &str) -> Result<Reply, Fail> {
    let c = Caller::of(app, ctx, org)?;
    let body = body_of(ctx)?;
    let c2 = c.clone();
    let checked = app.db.call(move |t| send_body(t, &c2, &body)).await;
    let (title, summary, to) = match checked {
        Ok(v) => v,
        Err(e) => return reply(Err(e)),
    };
    let who = if c.user.name.is_empty() {
        &c.user.email
    } else {
        &c.user.name
    };
    let extra = if summary.is_empty() {
        String::new()
    } else {
        format!("{summary}\n\n")
    };
    let text = format!(
        "{who} shared the report \"{title}\" with you in Solvarium.\n\n{extra}Open it in the app: {}\n",
        app_url(app)
    );
    let m = &app.config.mail;
    let mailer = Mailer::from_env(m[0].as_deref(), m[1].as_deref(), m[2].as_deref())
        .map_err(Fail::Internal)?;
    for e in &to {
        mailer
            .send(e, &format!("Report shared: {title}"), &text)
            .await
            .map_err(Fail::Internal)?;
    }
    let delivered = matches!(mailer, Mailer::Http { .. });
    let n = to.len();
    let detail = js::object_raw(vec![
        ("shared".into(), "true".into()),
        ("to".into(), json!(to).to_string()),
    ]);
    reply(
        app.db
            .call(move |t| {
                member(t, &c)?;
                let message = format!("shared with {n} member(s)");
                trail(
                    t,
                    c.onum(),
                    &c.user,
                    Row {
                        action: "export",
                        project: None,
                        subject: Some(&title),
                        message: Some(&message),
                        detail: Some(detail),
                    },
                    &c.iso(),
                )?;
                Ok(js::object(vec![
                    ("ok".into(), json!(true)),
                    ("sent".into(), json!(n)),
                    ("delivered".into(), json!(delivered)),
                ]))
            })
            .await,
    )
}

/// POST /api/orgs/:org/reports/share
pub(crate) async fn answer(app: &App, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    send(app, ctx, m.get(1).map_or("", String::as_str)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plain_like_the_js() {
        let s = |v: &str, n| plain(Some(&JsValue::Str(v.into())), n);
        assert_eq!(
            s("  <b>Weekly</b>\u{7}\n report <x ", 120),
            "Weekly report <x"
        );
        assert_eq!(s("a\u{a0}\u{feff}b", 120), "a b");
        assert_eq!(s("abcdef", 3), "abc");
        assert_eq!(plain(None, 5), "");
    }
}
