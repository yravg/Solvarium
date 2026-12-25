use super::records::{Caller, Oops, R, http, reply};
use crate::auth::Session;
use crate::db::{SqlValue, Tx};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::{crypto, js, migrate};
use serde_json::{Value, json};

const WEEK: i64 = 7 * 86_400_000;
const MAX_BYTES: usize = 2 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Op {
    Create,
    List,
    Revoke,
    Read,
}

fn text(s: &str) -> SqlValue {
    SqlValue::Text(s.to_owned())
}
fn missing() -> Oops {
    http(404, "Review link not found.")
}

pub(crate) async fn verify(app: &App, s: &Session) -> Result<(), Fail> {
    let now = (app.clock)();
    app.db
        .run(
            "DELETE FROM review_verified WHERE expires <= ?",
            vec![text(&migrate::iso_from_ms(now))],
        )
        .await
        .map_err(|e| Fail::Internal(e.to_string()))?;
    let expiry = migrate::iso_from_ms(now + WEEK);
    app.db
        .run(
            "INSERT INTO review_verified (token_hash, email, expires) VALUES (?, ?, ?)",
            vec![
                text(&crypto::sha256_hex(&s.session)),
                text(&s.user.email),
                text(&expiry),
            ],
        )
        .await
        .map_err(|e| Fail::Internal(e.to_string()))?;
    Ok(())
}

fn valid_domain(d: &str) -> bool {
    d.len() <= 253
        && d.contains('.')
        && d.split('.').all(|label| {
            (1..=63).contains(&label.len())
                && !label.starts_with('-')
                && !label.ends_with('-')
                && label
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'-')
        })
}

struct Slides {
    title: String,
    domain: String,
    pages: String,
}
impl Slides {
    fn parse(body: &Value) -> R<Self> {
        let title = body
            .get("title")
            .and_then(Value::as_str)
            .map(js::trim)
            .unwrap_or_default();
        if !(1..=200).contains(&title.chars().count()) {
            return Err(http(400, "Give a title of 1 to 200 characters."));
        }
        let invalid = || {
            http(
                400,
                "Enter a work email domain or an empty string for a public link.",
            )
        };
        let raw = body
            .get("domain")
            .and_then(Value::as_str)
            .ok_or_else(invalid)?;
        let domain = js::trim(raw).to_ascii_lowercase();
        if !raw.is_empty() && !valid_domain(&domain) {
            return Err(invalid());
        }
        let data = body
            .get("pages")
            .filter(|v| v.as_array().is_some_and(|p| (1..=100).contains(&p.len())))
            .ok_or_else(|| http(400, "Give 1 to 100 slides."))?;
        let pages = data.to_string();
        if pages.len() > MAX_BYTES {
            return Err(http(400, "Slide data exceeds 2 MiB."));
        }
        Ok(Self {
            title: title.into(),
            domain,
            pages,
        })
    }
}

fn manage(t: &Tx<'_>, op: Op, c: &Caller, body: &Value, id: &str) -> R<String> {
    let org = c
        .org
        .parse::<u32>()
        .ok()
        .filter(|n| *n <= i32::MAX as u32)
        .ok_or_else(missing)?;
    if op == Op::Create {
        t.lock_account(i64::from(org))?;
    }
    let key = [c.onum(), text(&c.user.id)];
    let role = t.get("SELECT role FROM members WHERE account_id = ? AND user_id = ? AND deactivated_at IS NULL", &key)?.ok_or_else(missing)?.text("role");
    let now = (c.clock)();
    let created = migrate::iso_from_ms(now);
    match op {
        Op::Create => {
            if role == "viewer" || role.is_empty() {
                return Err(http(403, "Viewers cannot create review links."));
            }
            let slides = Slides::parse(body)?;
            if t.dialect() == "postgres" {
                t.exec("LOCK TABLE review_links IN SHARE ROW EXCLUSIVE MODE")?;
            }
            t.run(
                "DELETE FROM review_links WHERE expires <= ?",
                &[text(&created)],
            )?;
            let quota = t.get("SELECT COUNT(CASE WHEN owner = ? THEN 1 END) AS owned, COALESCE(SUM(bytes), 0) AS used FROM review_links", &[text(&c.user.id)])?.ok_or_else(missing)?;
            let bytes = slides.pages.len() as i64;
            if quota.get("owned").and_then(SqlValue::as_i64).unwrap_or(50) >= 50
                || quota
                    .get("used")
                    .and_then(SqlValue::as_i64)
                    .unwrap_or(i64::MAX)
                    > 128 * 1024 * 1024 - bytes
            {
                return Err(http(429, "Review link limit reached. Revoke unused links."));
            }
            let token =
                crypto::hex(&crypto::random_bytes(32).map_err(|e| Oops::Internal(e.to_string()))?);
            let expires = migrate::iso_from_ms(now + WEEK);
            t.run("INSERT INTO review_links (id, org_id, owner, title, domain, pages, bytes, expires, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", &[text(&token), c.onum(), text(&c.user.id), text(&slides.title), text(&slides.domain), SqlValue::Text(slides.pages), SqlValue::Integer(bytes), text(&expires), text(&created)])?;
            Ok(json!({"id":token,"expires":expires}).to_string())
        }
        Op::List => {
            let rows = t.all("SELECT id, title, domain, expires FROM review_links WHERE org_id = ? AND owner = ? AND expires > ? ORDER BY created DESC, id DESC", &[c.onum(),text(&c.user.id),text(&created)])?;
            let links: Vec<_> = rows.iter().map(|r| json!({"id":r.text("id"),"title":r.text("title"),"domain":r.text("domain"),"expires":r.text("expires")})).collect();
            Ok(json!({"links":links}).to_string())
        }
        Op::Revoke => {
            if t.run("DELETE FROM review_links WHERE org_id = ? AND owner = ? AND id = ? AND expires > ?", &[c.onum(),text(&c.user.id),text(id),text(&created)])?.changes == 0 { return Err(missing()); }
            Ok(json!({"ok":true}).to_string())
        }
        Op::Read => Err(missing()),
    }
}

fn read(t: &Tx<'_>, id: &str, session: Option<String>, now: &str) -> R<String> {
    let key = [text(id), text(now)];
    let domain = t
        .get(
            "SELECT domain FROM review_links WHERE id = ? AND expires > ?",
            &key,
        )?
        .ok_or_else(missing)?
        .text("domain");
    if !domain.is_empty() {
        let login = || http(401, "Sign in with your work email.");
        let hash = session.ok_or_else(login)?;
        let row = t.get("SELECT u.email, v.email AS verified FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN review_verified v ON v.token_hash = s.token_hash AND v.expires > ? WHERE s.token_hash = ? AND s.expires_at > ?", &[text(now),text(&hash),text(now)])?.ok_or_else(login)?;
        let email = row.text("email");
        if row.text("verified") != email
            || !email
                .split_once('@')
                .is_some_and(|(name, host)| !name.is_empty() && host.eq_ignore_ascii_case(&domain))
        {
            return Err(http(
                403,
                "Use a verified work email from the allowed domain.",
            ));
        }
    }
    let row = t
        .get(
            "SELECT title, pages FROM review_links WHERE id = ? AND expires > ? AND domain = ?",
            &[text(id), text(now), text(&domain)],
        )?
        .ok_or_else(missing)?;
    let pages: Value =
        serde_json::from_str(&row.text("pages")).map_err(|e| Oops::Internal(e.to_string()))?;
    Ok(json!({"title":row.text("title"),"pages":pages}).to_string())
}

pub(crate) async fn answer(app: &App, op: Op, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let arg = m.get(1).cloned().unwrap_or_default();
    if op == Op::Read {
        let session = ctx.session.as_deref().map(crypto::sha256_hex);
        let clock = app.clock;
        return reply(
            app.db
                .call(move |t| read(t, &arg, session, &migrate::iso_from_ms(clock())))
                .await,
        );
    }
    let caller = Caller::of(app, ctx, &arg)?;
    let id = m.get(2).cloned().unwrap_or_default();
    let body = ctx.body.clone();
    reply(app.db.tx(move |t| manage(t, op, &caller, &body, &id)).await)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        config::{self, BuildInfo, Config},
        db::Db,
        pipeline,
    };
    use axum::{body::Body, http::Request};
    use http_body_util::BodyExt;
    use std::path::Path;

    const URL: &str = "/api/orgs/1/review-links";

    #[test]
    fn limits_and_explicit_public_opt_in() {
        for d in [
            " ",
            "*.work.test",
            "bad..test",
            "-corp.test",
            "local",
            "localhost.",
            "a@work.test",
        ] {
            assert!(Slides::parse(&json!({"title":"x","domain":d,"pages":[{}]})).is_err());
        }
        for bad in [
            json!({"title":"x","pages":[{}]}),
            json!({"title":"x","domain":"","pages":[]}),
            json!({"title":"x","domain":"","pages":vec![0;101]}),
            json!({"title":"x","domain":"","pages":["x".repeat(MAX_BYTES)]}),
            json!({"title":"x".repeat(201),"domain":"","pages":[{}]}),
        ] {
            assert!(Slides::parse(&bad).is_err());
        }
    }

    #[tokio::test]
    async fn review_links_lifecycle() {
        let db = Db::open(":memory:").unwrap();
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..");
        migrate::migrate(&db, &config::migrations_dir(&root))
            .await
            .unwrap();
        db.exec("INSERT INTO accounts(id,name,created_at) VALUES(1,'Test','2026');")
            .await
            .unwrap();
        for (id, role) in [
            ("author", "editor"),
            ("other", "owner"),
            ("guest", "viewer"),
        ] {
            db.run(
                "INSERT INTO users(id,email,created_at) VALUES(?,?,'2026')",
                vec![text(id), text(&format!("{id}@work.test"))],
            )
            .await
            .unwrap();
            db.run(
                "INSERT INTO members(account_id,user_id,role,created_at) VALUES(1,?,?,'2026')",
                vec![text(id), text(role)],
            )
            .await
            .unwrap();
            db.run(
                "INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,'2999')",
                vec![text(&crypto::sha256_hex(id)), text(id)],
            )
            .await
            .unwrap();
        }
        let mut app = App::new(
            Config::default(),
            BuildInfo {
                version: "test".into(),
                commit: "test".into(),
            },
            db,
        )
        .unwrap();
        app.clock = || 1_800_000_000_000;
        async fn send(
            app: &App,
            method: &str,
            url: &str,
            session: &str,
            body: Value,
            status: u16,
        ) -> (Value, String) {
            let mut req = Request::builder()
                .method(method)
                .uri(url)
                .header("host", "127.0.0.1");
            if !session.is_empty() {
                req = req.header("cookie", format!("sm_session={session}"));
            }
            let req = if body.is_null() {
                req.body(Body::empty())
            } else {
                let data = body.to_string();
                req.header("content-type", "application/json")
                    .header("content-length", data.len())
                    .body(Body::from(data))
            }
            .unwrap();
            let r = pipeline::handle(app, req, Some("127.0.0.1".into())).await;
            let (head, data) = r.into_parts();
            let bytes = data.collect().await.unwrap().to_bytes();
            assert_eq!(
                head.status,
                status,
                "{method} {url}: {}",
                String::from_utf8_lossy(&bytes)
            );
            assert!(
                head.headers["content-type"]
                    .to_str()
                    .unwrap()
                    .starts_with("application/json")
            );
            let cookie = head
                .headers
                .get("set-cookie")
                .and_then(|v| v.to_str().ok())
                .and_then(|s| s.split(';').next())
                .and_then(|s| s.strip_prefix("sm_session="))
                .unwrap_or_default();
            (serde_json::from_slice(&bytes).unwrap(), cookie.into())
        }
        let pages = json!([{"items":[{"text":"<script>inert</script>"}],"title":"test"}]);
        let data = json!({"title":" Demo ","domain":" WORK.TEST ","pages":pages});
        for (who, status) in [("", 401), ("guest", 403)] {
            send(&app, "POST", URL, who, data.clone(), status).await;
        }
        let (created, _) = send(&app, "POST", URL, "author", data.clone(), 200).await;
        let id = created["id"].as_str().unwrap();
        assert_eq!(id.len(), 64);
        assert_eq!(
            created["expires"],
            migrate::iso_from_ms((app.clock)() + WEEK)
        );
        let url = format!("/api/review-links/{id}");
        let del = format!("{URL}/{id}");
        let null = Value::Null;
        send(&app, "GET", &url, "", null.clone(), 401).await;
        send(&app, "GET", &url, "author", null.clone(), 403).await;
        for (email, status) in [("visitor@sub.work.test", 403), ("visitor@work.test", 200)] {
            app.db
                .run(
                    "INSERT INTO login_codes(email,code_hash,expires_at) VALUES(?,?,'2999')",
                    vec![text(email), text(&crypto::sha256_hex("123456"))],
                )
                .await
                .unwrap();
            let (me, session) = send(
                &app,
                "POST",
                "/api/auth/code",
                "",
                json!({"email":email,"code":"123456"}),
                200,
            )
            .await;
            assert_eq!(me["orgs"], json!([]));
            let (result, _) = send(&app, "GET", &url, &session, null.clone(), status).await;
            if status == 200 {
                assert_eq!(result, json!({"title":"Demo","pages":pages}));
            }
        }
        assert_eq!(
            send(&app, "GET", URL, "other", null.clone(), 200).await.0,
            json!({"links":[]})
        );
        assert_eq!(
            send(&app, "GET", URL, "author", null.clone(), 200).await.0,
            json!({"links":[{"title":"Demo","domain":"work.test","id":id,"expires":created["expires"]}]})
        );
        send(&app, "DELETE", &del, "other", null.clone(), 404).await;
        send(&app, "DELETE", &del, "author", null.clone(), 200).await;
        send(&app, "GET", &url, "", null.clone(), 404).await;
        let (public, _) = send(
            &app,
            "POST",
            URL,
            "author",
            json!({"domain":"","title":"Public","pages":pages}),
            200,
        )
        .await;
        let public_url = format!("/api/review-links/{}", public["id"].as_str().unwrap());
        assert_eq!(
            send(&app, "GET", &public_url, "", null.clone(), 200)
                .await
                .0,
            json!({"pages":pages,"title":"Public"})
        );
        app.clock = || 1_800_000_000_000 + WEEK;
        send(&app, "GET", &public_url, "", null, 404).await;
    }
}
