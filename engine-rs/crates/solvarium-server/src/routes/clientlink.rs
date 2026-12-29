//! Port of `server/clientLink.mjs` (`clientLinkRoutes`, G8.1) with the helpers of `app/src/workspace/logic/clientLink.js` it uses
//! (`mintToken`, `isToken`, `makeComment` / `addComment`, `pageUrl`, `commentsApi`): sign-in-free client review links. The store is
//! in memory, as in Node: a restart clears every link, and the two servers of the parity gate each keep their own (no cross check
//! through the database exists for it). Random parts (a minted token, a comment id without `id`) differ by nature.

use super::records::{Caller, Oops, R, body_of, http, reply, role_in};
use crate::crypto;
use crate::db::SqlValue;
use crate::jsvalue::JsValue;
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::{js, migrate};
use serde_json::json;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

const HTML_MAX: usize = 8 * 1024 * 1024;
const COMMENT_CAP: usize = 500;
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

struct Link {
    org: String,
    owner: String,
    expires: i64,
    html: String,
    /// the comments as JSON texts, in order, with their ids
    comments: Vec<(String, String)>,
}

fn store() -> &'static Mutex<HashMap<String, Link>> {
    static S: OnceLock<Mutex<HashMap<String, Link>>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(HashMap::new()))
}

fn locked() -> Result<std::sync::MutexGuard<'static, HashMap<String, Link>>, Fail> {
    store()
        .lock()
        .map_err(|_| Fail::Internal("client-link store poisoned".into()))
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
    if let Err(e) = app.db.call(move |t| create_check(t, &c)).await {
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
    {
        let mut s = locked()?;
        if s.contains_key(&token) {
            return reply(Err(http(409, "That link token is already in use.")));
        }
        s.insert(
            token.clone(),
            Link {
                org: org.into(),
                owner,
                expires: (app.clock)() + 604_800_000,
                html,
                comments: vec![],
            },
        );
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

fn list_json(comments: &[(String, String)]) -> String {
    format!(
        "[{}]",
        comments
            .iter()
            .map(|(_, j)| j.as_str())
            .collect::<Vec<_>>()
            .join(",")
    )
}

fn not_found() -> Result<Reply, Fail> {
    reply(Err(http(404, "Link not found.")))
}

/// `makeComment(input, clock)` + `addComment(list, ...)`: the new comment's id and JSON text, or the refusal.
fn comment(list: &[(String, String)], body: &JsValue, clock: fn() -> i64) -> R<(String, String)> {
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
        && !list.iter().any(|(id, _)| id == p)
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
    let g = m.get(1).map_or("", String::as_str);
    match op {
        Op::Create => create(app, ctx, g).await,
        Op::Revoke => {
            let c = Caller::of(app, ctx, g)?;
            let uid = c.user.id.clone();
            if let Err(e) = app.db.call(move |t| create_check(t, &c)).await {
                return reply(Err(e));
            }
            let token = m.get(2).map_or("", String::as_str);
            let mut links = locked()?;
            let Some(link) = links
                .get_mut(token)
                .filter(|l| l.owner == uid && l.org == g && l.expires > (app.clock)())
            else {
                return not_found();
            };
            link.expires = 0;
            link.html = String::new();
            link.comments = vec![];
            reply(Ok(json!({"ok":true}).to_string()))
        }
        Op::List => {
            let s = locked()?;
            match s
                .get(g)
                .filter(|l| is_token(g) && l.expires > (app.clock)())
            {
                Some(l) => reply(Ok(js::object_raw(vec![
                    ("ok".into(), "true".into()),
                    ("comments".into(), list_json(&l.comments)),
                ]))),
                None => not_found(),
            }
        }
        Op::Comment => {
            let body = body_of(ctx)?;
            let mut s = locked()?;
            let Some(l) = s
                .get_mut(g)
                .filter(|l| is_token(g) && l.expires > (app.clock)())
            else {
                return not_found();
            };
            if l.comments.len() >= COMMENT_CAP {
                return reply(Err(http(
                    400,
                    &format!("This link already has {COMMENT_CAP} comments."),
                )));
            }
            let (id, json) = match comment(&l.comments, &body, app.clock) {
                Ok(v) => v,
                Err(e) => return reply(Err(e)),
            };
            l.comments.push((id, json.clone()));
            reply(Ok(js::object_raw(vec![
                ("ok".into(), "true".into()),
                ("comment".into(), json),
                ("comments".into(), list_json(&l.comments)),
            ])))
        }
        Op::Page => {
            let html = locked()?
                .get(g)
                .filter(|l| is_token(g) && l.expires > (app.clock)())
                .map(|l| l.html.clone());
            match html {
                Some(h) => Ok(crate::ops::html_reply(app.config.production, h)),
                None => not_found(),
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
