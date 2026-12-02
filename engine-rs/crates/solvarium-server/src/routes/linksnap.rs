//! Port of `server/linkSnap.mjs` (AUTO-DASH AD-80): `POST /api/recreate/link`.
//! HTTPS only, public addresses only (checked on every redirect hop and pinned against DNS rebinding via
//! [`crate::outbound`]), at most 3 redirects, 2 MB body cap, 10 s per hop. An image comes back as base64; HTML comes back as
//! visible text (scripts/styles stripped, capped at 8000 UTF-16 chars). A login wall (401/403, redirect to a sign-in path, or
//! a password input) answers `{ "login": true }`.

use crate::connectors::base64;
use crate::js;
use crate::outbound::{self, GuardOptions, Policy};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::routes::ai::org_for;
use regex::Regex;
use serde_json::json;
use std::sync::OnceLock;
use std::time::Duration;

const MAX_BYTES: usize = 2 * 1024 * 1024;
const IMAGES: [&str; 3] = ["image/png", "image/jpeg", "image/webp"];

struct Rx(Option<Regex>);
impl Rx {
    fn is_match(&self, s: &str) -> bool {
        self.0.as_ref().is_some_and(|r| r.is_match(s))
    }
    fn replace_all(&self, s: &str, rep: &str) -> String {
        self.0
            .as_ref()
            .map_or_else(|| s.to_string(), |r| r.replace_all(s, rep).into_owned())
    }
}

fn login_re() -> &'static Rx {
    static C: OnceLock<Rx> = OnceLock::new();
    C.get_or_init(|| {
        Rx(Regex::new(r"(?i)\b(log-?in|sign-?in|signin|auth|sso|oauth|account/login)\b").ok())
    })
}
fn pw_input_re() -> &'static Rx {
    static C: OnceLock<Rx> = OnceLock::new();
    C.get_or_init(|| Rx(Regex::new(r#"(?i)<input[^>]+type\s*=\s*["']?password"#).ok()))
}
fn strip_block_re() -> &'static Rx {
    static C: OnceLock<Rx> = OnceLock::new();
    C.get_or_init(|| {
        Rx(Regex::new(
            r"(?is)<script[\s\S]*?</script>|<style[\s\S]*?</style>|<noscript[\s\S]*?</noscript>",
        )
        .ok())
    })
}
fn tag_re() -> &'static Rx {
    static C: OnceLock<Rx> = OnceLock::new();
    C.get_or_init(|| Rx(Regex::new(r"<[^>]+>").ok()))
}
fn ws_re() -> &'static Rx {
    static C: OnceLock<Rx> = OnceLock::new();
    C.get_or_init(|| Rx(Regex::new(r"\s+").ok()))
}

fn http(status: u16, msg: impl Into<String>) -> Fail {
    Fail::Http {
        status,
        message: msg.into(),
    }
}

/// Extract visible text from HTML (same pipeline as `linkSnap.mjs`).
pub(crate) fn html_text(html: &str) -> String {
    let a = strip_block_re().replace_all(html, " ");
    let b = tag_re().replace_all(&a, " ");
    let c = b.replace("&nbsp;", " ").replace("&amp;", "&");
    let d = ws_re().replace_all(&c, " ");
    js::slice_utf16(js::trim(&d), 8000)
}

/// `POST /api/recreate/link`: requires org membership, then reads the public link.
pub(crate) async fn answer(app: &App, ctx: &Ctx) -> Result<Reply, Fail> {
    org_for(app, ctx, None).await?;
    let raw = match &ctx.body {
        serde_json::Value::Object(m) => m
            .get("url")
            .filter(|v| js::truthy(v))
            .map(js::string_of)
            .unwrap_or_default(),
        _ => String::new(),
    };
    let mut url = raw;
    let guard = GuardOptions {
        allow_private: false,
        require_https: Some(true),
        what: "The link",
    };
    for hop in 0..=3 {
        let checked = outbound::public_url_guard(&url, &guard)
            .await
            .map_err(|m| http(400, m))?;
        let policy = match checked.address {
            Some(ip) => Policy::pinned(ip),
            None => Policy::fetch(),
        }
        .within(Duration::from_secs(10));
        let r = outbound::send(
            "GET",
            checked.url.as_str(),
            &[
                ("accept", "text/html,image/*;q=0.9"),
                ("user-agent", "Solvarium-recreate"),
            ],
            None,
            &policy,
        )
        .await
        .map_err(|e| http(500, e.to_string()))?;
        if r.status == 401 || r.status == 403 {
            return Ok(Reply {
                status: 200,
                body: Some(r#"{"login":true}"#.into()),
                headers: vec![],
            });
        }
        if (300..400).contains(&r.status) {
            let Some(to) = r.header("location").filter(|s| !s.is_empty()) else {
                return Err(http(400, "The link redirects too often."));
            };
            if hop >= 3 {
                return Err(http(400, "The link redirects too often."));
            }
            let next = checked.url.join(to).map_err(|e| http(400, e.to_string()))?;
            let check = format!(
                "{}{}",
                next.path(),
                next.query().map(|q| format!("?{q}")).unwrap_or_default()
            );
            if login_re().is_match(&check) {
                return Ok(Reply {
                    status: 200,
                    body: Some(r#"{"login":true}"#.into()),
                    headers: vec![],
                });
            }
            url = next.to_string();
            continue;
        }
        if !r.ok() {
            return Err(http(400, format!("The link answered {}.", r.status)));
        }
        let ct = r
            .header("content-type")
            .unwrap_or("")
            .split(';')
            .next()
            .unwrap_or("")
            .trim()
            .to_lowercase();
        if !IMAGES.contains(&ct.as_str()) && ct != "text/html" {
            let label = if ct.is_empty() { "file" } else { ct.as_str() };
            return Err(http(
                415,
                format!("A {label} link cannot be read; use a page, an image or a screenshot."),
            ));
        }
        if r.body.len() > MAX_BYTES {
            return Err(http(413, "The page is larger than 2 MB; use a screenshot."));
        }
        if ct != "text/html" {
            return Ok(Reply {
                status: 200,
                body: Some(js::object(vec![
                    ("kind".into(), json!("image")),
                    ("type".into(), json!(ct)),
                    ("data".into(), json!(base64(&r.body))),
                ])),
                headers: vec![],
            });
        }
        let html = String::from_utf8_lossy(&r.body);
        if pw_input_re().is_match(&html) {
            return Ok(Reply {
                status: 200,
                body: Some(r#"{"login":true}"#.into()),
                headers: vec![],
            });
        }
        return Ok(Reply {
            status: 200,
            body: Some(js::object(vec![
                ("kind".into(), json!("html")),
                ("text".into(), json!(html_text(&html))),
            ])),
            headers: vec![],
        });
    }
    Err(http(400, "The link redirects too often."))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn html_text_strips_scripts_and_tags() {
        let s = "<html><head><style>body{color:red}</style><script>alert(1)</script></head><body><h1>Hi&nbsp;&amp;&nbsp;Bye</h1></body></html>";
        assert_eq!(html_text(s), "Hi & Bye");
        assert!(pw_input_re().is_match(r#"<input name="p" type="password">"#));
        assert!(login_re().is_match("/account/login?next=/"));
    }
}
