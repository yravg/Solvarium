//! Sign-in-free client review links shared with Node through the account database.

use super::records::{Caller, Oops, R, body_of, http, reply, role_in};
use crate::crypto;
use crate::db::{Row, SqlValue, Tx};
use crate::jsvalue::JsValue;
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::{js, migrate};
use serde_json::{Value, json};

const HTML_MAX: usize = 8 * 1024 * 1024;
const COMMENT_CAP: usize = 500;
const WEEK: i64 = 604_800_000;
const TOKEN_ALPH: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

/// The client-link routes of `clientLinkRoutes(api)`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Op {
    /// POST /api/orgs/:org/client-link
    Create,
    Revoke,
    /// GET /api/client-link/:token/comments
    List,
    /// POST /api/client-link/:token/comments
    Comment,
    /// GET /r/:token
    Page,
}

fn text(s: &str) -> SqlValue {
    SqlValue::Text(s.into())
}

fn absent() -> Oops {
    http(404, "Link not found.")
}

fn read(t: &Tx<'_>, fields: &str, token: &str, now: i64, lock: &str) -> R<Row> {
    if !is_token(token) {
        return Err(absent());
    }
    t.get(
        &format!("SELECT {fields} FROM client_links WHERE token = ? AND html IS NOT NULL AND expires > ?{lock}"),
        &[text(token), SqlValue::Integer(now)],
    )?
    .ok_or_else(absent)
}

fn thread(row: &Row) -> R<Vec<Value>> {
    serde_json::from_str(&row.text("comments")).map_err(|e| Oops::Internal(e.to_string()))
}

fn list_json(comments: &[Value]) -> String {
    let items = comments
        .iter()
        .map(|comment| {
            js::object(
                ["id", "text", "by", "activity", "parent", "at"]
                    .into_iter()
                    .map(|key| (key.into(), comment.get(key).cloned().unwrap_or(Value::Null)))
                    .collect(),
            )
        })
        .collect::<Vec<_>>();
    format!("[{}]", items.join(","))
}

/// `isToken(t)`: 16 to 48 ASCII letters or digits.
fn is_token(t: &str) -> bool {
    (16..=48).contains(&t.len()) && t.bytes().all(|b| b.is_ascii_alphanumeric())
}

fn random_from(alphabet: &[u8], n: usize) -> Result<String, Fail> {
    let mut s = String::with_capacity(n);
    for _ in 0..n {
        let i = crypto::random_below(alphabet.len() as u32)
            .map_err(|e| Fail::Internal(e.to_string()))? as usize;
        s.push(char::from(alphabet.get(i).copied().unwrap_or(b'A')));
    }
    Ok(s)
}

fn base(app_url: &str) -> &str {
    app_url.trim_end_matches('/')
}

fn opt_text(v: Option<&JsValue>, n: usize) -> Option<String> {
    match v {
        None | Some(JsValue::Null) => None,
        Some(JsValue::Str(s)) if s.is_empty() => None,
        Some(x) => Some(js::slice_utf16(&x.string(), n)),
    }
}

fn create_check(t: &crate::db::Tx<'_>, c: &Caller) -> R<()> {
    let role = role_in(t, SqlValue::Text(c.user.id.clone()), c.onum())?
        .ok_or_else(|| http(404, "Not found."))?;
    if !matches!(role.as_str(), "owner" | "editor") {
        return Err(http(403, "Viewers cannot mint a client link."));
    }
    Ok(())
}

async fn create(app: &App, ctx: &Ctx, org: &str) -> Result<Reply, Fail> {
    let c = Caller::of(app, ctx, org)?;
    let owner = c.user.id.clone();
    let body = body_of(ctx)?;
    if let Err(e) = app
        .db
        .call({
            let c = c.clone();
            move |t| create_check(t, &c)
        })
        .await
    {
        return reply(Err(e));
    }
    let html = match body.prop("html").map_err(Fail::Internal)? {
        None | Some(JsValue::Null) => String::new(),
        Some(v) => v.string(),
    };
    if html.is_empty() || js::utf16_len(&html) > HTML_MAX {
        return reply(Err(http(400, "Give a published HTML page under 8 MB.")));
    }
    let token = match body.get("token") {
        Some(JsValue::Str(t)) if is_token(t) => t.clone(),
        _ => random_from(TOKEN_ALPH, 22)?,
    };
    let org_id = c.onum();
    let stored_token = token.clone();
    let clock = app.clock;
    let inserted: Result<(), Oops> = app.db.tx(move |t| {
        let now = clock();
        t.run(
            "UPDATE client_links SET html = NULL, comments = '[]' WHERE html IS NOT NULL AND expires <= ?",
            &[SqlValue::Integer(now)],
        )?;
        let result = t.run(
            "INSERT INTO client_links (token, org_id, owner, expires, html) VALUES (?, ?, ?, ?, ?) ON CONFLICT (token) DO NOTHING",
            &[text(&stored_token), org_id, text(&owner), SqlValue::Integer(now + WEEK), text(&html)],
        )?;
        if result.changes == 0 {
            return Err(http(409, "That link token is already in use."));
        }
        Ok(())
    }).await;
    if let Err(e) = inserted {
        return reply(Err(e));
    }
    let b = super::share::app_url(app);
    let b = base(&b);
    reply(Ok(js::object(vec![
        ("ok".into(), json!(true)),
        ("token".into(), json!(token)),
        ("url".into(), json!(format!("{b}/r/{token}"))),
        (
            "commentsUrl".into(),
            json!(format!("{b}/api/client-link/{token}/comments")),
        ),
    ])))
}

/// `makeComment(input, clock)` + `addComment(list, ...)`: the new comment's id and JSON text, or the refusal.
fn comment(list: &[Value], body: &JsValue, clock: fn() -> i64) -> R<(String, String)> {
    if *body == JsValue::Null {
        return Err(Oops::Internal(
            "TypeError: Cannot destructure property 'text' of null".into(),
        ));
    }
    let text = match body.get("text") {
        None | Some(JsValue::Null) => String::new(),
        Some(v) => v.string(),
    };
    let text = js::slice_utf16(js::trim(&text), 2000);
    if text.is_empty() {
        return Err(http(400, "Write a comment."));
    }
    let id = match body.get("id") {
        None | Some(JsValue::Null) => {
            format!(
                "c{}",
                random_from(b"0123456789abcdefghijklmnopqrstuvwxyz", 8)
                    .map_err(|_| Oops::Internal("random".into()))?
            )
        }
        Some(v) => v.string(),
    };
    let by = match body.get("by") {
        None | Some(JsValue::Null) => String::new(),
        Some(v) => v.string(),
    };
    let by = js::slice_utf16(js::trim(&by), 80);
    let by = if by.is_empty() {
        "Guest".to_string()
    } else {
        by
    };
    let activity = opt_text(body.get("activity"), 40);
    let parent = opt_text(body.get("parent"), 40);
    let at = match body.get("at").filter(|a| a.truthy()) {
        Some(a) => js::slice_utf16(&a.string(), 40),
        None => js::slice_utf16(&migrate::iso_from_ms(clock()), 40),
    };
    if let Some(p) = &parent
        && !list
            .iter()
            .any(|row| row.get("id").and_then(Value::as_str) == Some(p))
    {
        return Err(http(400, "That reply has no parent comment."));
    }
    let n = |v: &Option<String>| {
        v.as_ref()
            .map_or_else(|| "null".to_string(), |s| json!(s).to_string())
    };
    let json = js::object_raw(vec![
        ("id".into(), json!(id).to_string()),
        ("text".into(), json!(text).to_string()),
        ("by".into(), json!(by).to_string()),
        ("activity".into(), n(&activity)),
        ("parent".into(), n(&parent)),
        ("at".into(), json!(at).to_string()),
    ]);
    Ok((id, json))
}

/// Runs one client-link route; `m`: the capture groups of its pattern.
pub(crate) async fn answer(app: &App, op: Op, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let token = m.get(1).cloned().unwrap_or_default();
    let clock = app.clock;
    match op {
        Op::Create => create(app, ctx, &token).await,
        Op::Revoke => {
            let c = Caller::of(app, ctx, &token)?;
            let token = m.get(2).cloned().unwrap_or_default();
            reply(app.db.tx(move |t| {
                create_check(t, &c)?;
                let result = t.run(
                    "UPDATE client_links SET html = NULL, comments = '[]' WHERE token = ? AND org_id = ? AND owner = ? AND html IS NOT NULL AND expires > ?",
                    &[text(&token), c.onum(), text(&c.user.id), SqlValue::Integer(clock())],
                )?;
                if result.changes == 0 {
                    return Err(absent());
                }
                Ok(json!({"ok":true}).to_string())
            }).await)
        }
        Op::List => reply(
            app.db
                .call(move |t| {
                    let row = read(t, "comments", &token, clock(), "")?;
                    Ok(js::object_raw(vec![
                        ("ok".into(), "true".into()),
                        ("comments".into(), list_json(&thread(&row)?)),
                    ]))
                })
                .await,
        ),
        Op::Comment => {
            let body = body_of(ctx)?;
            reply(
                app.db
                    .tx(move |t| {
                        let row = read(t, "comments", &token, clock(), t.for_update())?;
                        let mut comments = thread(&row)?;
                        if comments.len() >= COMMENT_CAP {
                            return Err(http(
                                400,
                                &format!("This link already has {COMMENT_CAP} comments."),
                            ));
                        }
                        let (_, raw) = comment(&comments, &body, clock)?;
                        let added: Value = serde_json::from_str(&raw)
                            .map_err(|e| Oops::Internal(e.to_string()))?;
                        comments.push(added);
                        let payload = list_json(&comments);
                        t.run(
                            "UPDATE client_links SET comments = ? WHERE token = ?",
                            &[text(&payload), text(&token)],
                        )?;
                        Ok(js::object_raw(vec![
                            ("ok".into(), "true".into()),
                            ("comment".into(), raw),
                            ("comments".into(), payload),
                        ]))
                    })
                    .await,
            )
        }
        Op::Page => {
            match app
                .db
                .call(move |t| read(t, "html", &token, clock(), ""))
                .await
            {
                Ok(row) => Ok(crate::ops::html_reply(
                    app.config.production,
                    row.text("html"),
                )),
                Err(e) => reply(Err(e)),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tokens_and_comments() {
        assert!(
            is_token("abcdefghijklmnop") && !is_token("short") && !is_token("abcdefghijklmnop-")
        );
        let b = crate::jsvalue::parse(r#"{"text":"  hi ","id":"c1","activity":"","parent":null,"at":"2026-01-01T00:00:00.000Z"}"#).unwrap();
        let (id, j) = comment(&[], &b, || 0).unwrap();
        assert_eq!(id, "c1");
        assert_eq!(
            j,
            r#"{"id":"c1","text":"hi","by":"Guest","activity":null,"parent":null,"at":"2026-01-01T00:00:00.000Z"}"#
        );
        let r = crate::jsvalue::parse(r#"{"text":"x","parent":"c9"}"#).unwrap();
        assert!(matches!(comment(&[], &r, || 0), Err(Oops::Http(400, _, _))));
    }
}
