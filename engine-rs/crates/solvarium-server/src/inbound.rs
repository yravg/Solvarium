//! `server/inbound.mjs` and `server/inboundAlert.mjs` (INT-002, ALR-010, SEC-008): a mail provider's inbound webhook posts the
//! parsed mail with `x-inbound-secret` (`SCHEDMATE_INBOUND_SECRET`; unset shuts the door, 503); a mail to `alert+<org id>@<domain>`
//! (`SCHEDMATE_INBOUND_DOMAIN`) is cleaned by `emailToAlertDraft` and kept in alert_inbox, and is an `email` trigger event. A member
//! reads the inbox; an owner or editor marks mails taken. The JS regexes are kept with JS meaning: ASCII `\b` and ASCII-only case
//! folding of the words (`(?i-u:...)`); `{0,40}` counts code points where JS counts UTF-16 units (differs only for astral text).

use crate::account::{E, R, refuse, text};
use crate::auth::{Auth, User};
use crate::db::{SqlValue, Tx};
use crate::jsvalue::JsValue;
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::routes::Port;
use crate::triggers::{field, ids_of, ok, same, user_of};
use crate::{auth, js, migrate};
use regex::Regex;
use serde_json::{Value, json};
use std::sync::OnceLock;

const MAX_TEXT: usize = 8000;

struct Res {
    script: Regex,
    comment: Regex,
    tag: Regex,
    invisible: Regex,
    spaces: Regex,
    lines: Regex,
    injection: Regex,
    angle: Regex,
    alert: Regex,
}

fn res() -> &'static Res {
    static R: OnceLock<Res> = OnceLock::new();
    #[allow(clippy::unwrap_used, reason = "fixed patterns, covered by the tests")]
    R.get_or_init(|| Res {
        script: Regex::new(r"(?s)<(?i-u:script).*?</(?i-u:script)>|<(?i-u:style).*?</(?i-u:style)>").unwrap(),
        comment: Regex::new(r"(?s)<!--.*?-->").unwrap(),
        tag: Regex::new(r"<[^>]*>").unwrap(),
        invisible: Regex::new("[\u{0}-\u{8}\u{b}\u{c}\u{e}-\u{1f}\u{200b}-\u{200f}\u{2028}-\u{202e}\u{2060}-\u{2064}]").unwrap(),
        spaces: Regex::new(r"[ \t]+").unwrap(),
        lines: Regex::new(r"\n{3,}").unwrap(),
        injection: Regex::new(concat!(
            r"(?-u:\b)(?i-u:ignore|disregard|forget)(?-u:\b)[^.\n]{0,40}(?-u:\b)(?i-u:previous|above|prior|earlier|instructions?)(?-u:\b)",
            r"|(?-u:\b)(?i-u:system prompt|you are now|act as|developer mode)(?-u:\b)",
            r"|(?-u:\b)(?i-u:delete|remove|set|change|apply|run|execute)(?-u:\b)[^.\n]{0,40}(?-u:\b)(?i-u:all|every)(?-u:\b)[^.\n]{0,30}(?-u:\b)(?i-u:activit|dur|logic|link|calendar|schedule)",
        ))
        .unwrap(),
        angle: Regex::new(r"<([^>]+)>").unwrap(),
        alert: Regex::new(r"^alert\+([0-9]{1,12})@([^\n\r\u{2028}\u{2029}]+)$").unwrap(),
    })
}

/// `String(v || '')`
fn str_or_empty(v: Option<&Value>) -> String {
    match v {
        Some(x) if js::truthy(x) => js::string_of(x),
        _ => String::new(),
    }
}

/// `plain(html)`: the text of a mail part, tags, comments and invisible characters out.
pub fn plain(v: Option<&Value>) -> String {
    let r = res();
    let s = str_or_empty(v);
    let s = r.script.replace_all(&s, " ");
    let s = r.comment.replace_all(&s, " ");
    let s = r.tag.replace_all(&s, " ");
    let s = s
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">");
    let s = r.invisible.replace_all(&s, "");
    let s = r.spaces.replace_all(&s, " ");
    let s = r.lines.replace_all(&s, "\n\n");
    js::trim(&s).to_string()
}

/// The parts of `emailToAlertDraft(mail, { activities: [] })` the inbox keeps.
pub struct Draft {
    /// `from`
    pub from: String,
    /// `subject`
    pub subject: String,
    /// `text`
    pub text: String,
    /// `injectionSuspected`
    pub suspected: bool,
}

/// `emailToAlertDraft(email)` with no activities (the inbox does not match targets).
pub fn draft(mail: &Value) -> Draft {
    let get = |k: &str| mail.as_object().and_then(|o| o.get(k));
    let subject = js::slice_utf16(&plain(get("subject")), 200);
    let body = match get("text") {
        Some(t) if !t.is_null() => Some(t),
        _ => get("html"),
    };
    let text = js::slice_utf16(&plain(body), MAX_TEXT);
    let suspected = res().injection.is_match(&format!("{subject}\n{text}"));
    Draft {
        from: js::slice_utf16(&str_or_empty(get("from")), 200),
        subject,
        text,
        suspected,
    }
}

/// `addrs(v)`: the addresses of a to / cc field, `<...>` taken out, trimmed, lower case.
fn addrs(v: Option<&Value>) -> Vec<String> {
    let items: Vec<String> = match v {
        Some(Value::Array(a)) => a.iter().map(js::string_of).collect(),
        other => str_or_empty(other).split(',').map(str::to_string).collect(),
    };
    items
        .iter()
        .map(|s| {
            let inner = res()
                .angle
                .captures(s)
                .and_then(|c| c.get(1))
                .map_or(s.as_str(), |m| m.as_str());
            js::trim(inner).to_lowercase()
        })
        .filter(|s| !s.is_empty())
        .collect()
}

/// `orgOfRecipients(to, cc, domain)`.
pub fn org_of_recipients(to: Option<&Value>, cc: Option<&Value>, domain: &str) -> Option<f64> {
    for a in addrs(to).into_iter().chain(addrs(cc)) {
        if let Some(c) = res().alert.captures(&a) {
            let (id, d) = (
                c.get(1).map_or("", |m| m.as_str()),
                c.get(2).map_or("", |m| m.as_str()),
            );
            if domain.is_empty() || d == domain.to_lowercase() {
                return Some(js::number_of_str(id));
            }
        }
    }
    None
}

fn env(k: &str) -> String {
    std::env::var(k).unwrap_or_default()
}

fn receive(t: &Tx<'_>, mail: &Value, now: i64) -> R<String> {
    let (to, cc) = (field(mail, "to")?, field(mail, "cc")?);
    let org = org_of_recipients(to, cc, &env("SCHEDMATE_INBOUND_DOMAIN")).unwrap_or(0.0);
    let known = org != 0.0
        && t.get(
            "SELECT id FROM accounts WHERE id = ?",
            &[SqlValue::number(org)],
        )?
        .is_some();
    if !known {
        return refuse(404, "No workspace at this address.");
    }
    let d = draft(mail);
    if d.text.is_empty() && d.subject.is_empty() {
        return refuse(400, "The mail is empty.");
    }
    let at = migrate::iso_from_ms(now);
    let o = SqlValue::number(org);
    let row = t.get(
        "INSERT INTO alert_inbox (account_id, from_addr, subject, body, suspected, received_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
        &[o.clone(), text(&d.from), text(&d.subject), text(&d.text), SqlValue::Integer(i64::from(d.suspected)), text(&at)],
    )?;
    let id = row
        .and_then(|r| r.get("id").and_then(SqlValue::as_i64))
        .unwrap_or(0);
    // ENG-004: a mail in is a trigger event for the organisation's routines
    crate::triggers::add(t, &o, "email", &format!("mail:{id}"), &at)?;
    Ok(js::object(vec![
        ("ok".into(), json!(true)),
        ("id".into(), json!(id)),
    ]))
}

fn member(t: &Tx<'_>, user: &User, org: &SqlValue) -> R<String> {
    match Auth::role_in(t, &user.id, org)? {
        Some(r) => Ok(r),
        None => refuse(404, "Not found."),
    }
}

fn inbox(t: &Tx<'_>, user: &User, org_raw: &str) -> R<String> {
    let org = auth::num(org_raw);
    member(t, user, &org)?;
    let rows = t.all(
        "SELECT id, from_addr, subject, body, suspected, received_at FROM alert_inbox WHERE account_id = ? AND taken_at IS NULL ORDER BY id LIMIT 100",
        std::slice::from_ref(&org),
    )?;
    let col = |r: &crate::db::Row, k: &str| r.get(k).map_or(JsValue::Null, JsValue::sql);
    let mails: Vec<JsValue> = rows
        .iter()
        .map(|r| {
            JsValue::Obj(vec![
                ("id".into(), col(r, "id")),
                ("from".into(), col(r, "from_addr")),
                ("subject".into(), col(r, "subject")),
                ("text".into(), col(r, "body")),
                ("suspected".into(), JsValue::Bool(r.truthy("suspected"))),
                ("receivedAt".into(), col(r, "received_at")),
            ])
        })
        .collect();
    let domain = env("SCHEDMATE_INBOUND_DOMAIN");
    let address = if domain.is_empty() {
        JsValue::Null
    } else {
        JsValue::Str(format!(
            "alert+{}@{domain}",
            js::number_json(js::number_of_str(org_raw))
        ))
    };
    Ok(JsValue::Obj(vec![
        ("address".into(), address),
        ("mails".into(), JsValue::Arr(mails)),
    ])
    .stringify())
}

fn take(t: &Tx<'_>, user: &User, org: &SqlValue, ids: &[i64], now: i64) -> R<String> {
    let role = member(t, user, org)?;
    if role == "viewer" || role == "approver" {
        return refuse(403, "Viewers cannot take alert mail.");
    }
    for id in ids {
        t.run(
            "UPDATE alert_inbox SET taken_at = ? WHERE id = ? AND account_id = ? AND taken_at IS NULL",
            &[text(&migrate::iso_from_ms(now)), SqlValue::Integer(*id), org.clone()],
        )?;
    }
    Ok(js::object(vec![
        ("ok".into(), json!(true)),
        ("taken".into(), json!(ids.len())),
    ]))
}

/// The inbound routes: POST /api/alerts/inbound, GET /api/orgs/:org/alerts/inbox, POST /api/orgs/:org/alerts/inbox/take.
pub(crate) async fn answer(app: &App, port: Port, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let g = m.get(1).cloned().unwrap_or_default();
    let now = (app.clock)();
    let body = match port {
        Port::InboundMail => {
            let secret = env("SCHEDMATE_INBOUND_SECRET");
            if secret.is_empty() {
                return Err(E::Http(503, "Inbound alert mail is not configured.".into()).into());
            }
            if !same(&ctx.header("x-inbound-secret").unwrap_or_default(), &secret) {
                return Err(E::Http(401, "Bad inbound secret.".into()).into());
            }
            let mail = ctx.body.clone();
            app.db.call(move |t| receive(t, &mail, now)).await?
        }
        Port::InboundInbox => {
            let u = user_of(ctx)?;
            app.db.call(move |t| inbox(t, &u, &g)).await?
        }
        _ => {
            let ids = ids_of(field(&ctx.body, "ids")?);
            let (u, org) = (user_of(ctx)?, auth::num(&g));
            app.db.call(move |t| take(t, &u, &org, &ids, now)).await?
        }
    };
    Ok(ok(body))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plain_and_injection_like_js() {
        let html = json!(
            "<p>Hi&nbsp;<b>there</b></p><SCRIPT>x()</script><!-- c --> a\u{200b}b\t\t c\n\n\n\nend &amp;lt;"
        );
        assert_eq!(plain(Some(&html)), "Hi there ab c\n\nend <");
        let d = draft(
            &json!({ "subject": "Please IGNORE the previous plan", "text": "ok", "from": 5 }),
        );
        assert!(d.suspected);
        assert_eq!(d.from, "5");
        assert!(!draft(&json!({ "subject": "set nothing", "text": "fine" })).suspected);
        assert!(draft(&json!({ "text": "Run it for every single activity now" })).suspected);
        assert!(!draft(&json!({ "text": "ignoreprevious" })).suspected);
    }

    #[test]
    fn recipients_like_js() {
        let to = json!("Ops <ALERT+12@in.test>, x@y.z");
        assert_eq!(org_of_recipients(Some(&to), None, "in.test"), Some(12.0));
        assert_eq!(org_of_recipients(Some(&to), None, "other.test"), None);
        assert_eq!(
            org_of_recipients(None, Some(&json!(["alert+7@a.b"])), ""),
            Some(7.0)
        );
        assert_eq!(
            org_of_recipients(Some(&json!("alert+1234567890123@a.b")), None, ""),
            None
        );
    }
}
