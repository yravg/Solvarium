//! Port of `createAuth` from `server/auth.mjs` (accounts, sessions, organisations, members, invites), the password rule of
//! `server/passwordRule.mjs`, `systemAdd` of `server/audit.mjs` (the audit row of a sign-off, an invite resend, a member
//! (de)activation) and `record` / `track` of `server/usage.mjs` (the per-request usage count of a signed-in route). Same SQL, same
//! order of checks and the same sentences; every token, hash and timestamp in Node's format (`crypto.rs`), so one database file
//! serves both servers. Read-check-write methods run in one transaction like Node's `db.tx`; the others run statement by statement.
//! Arguments that come from a JSON body are `Option<&Value>` (`None` = JS `undefined`) and go through JS `String()` as Node does.
//! Not ported here: `trialExpired` (plans slice), `signInWithEmail` beyond what the Google callback needs (the token exchange
//! with Google is not ported: no outbound HTTPS client yet).

use crate::crypto::{self, RandomError};
use crate::db::{Db, DbError, Row, SqlValue, Tx};
use crate::js;
use crate::mail::Mailer;
use serde_json::Value;
use std::sync::Mutex;

/// `ROLES`
pub const ROLES: [&str; 4] = ["owner", "editor", "approver", "viewer"];
/// `APPROVER_ROLES`: the roles that may sign off.
pub const APPROVER_ROLES: [&str; 2] = ["owner", "approver"];
const LINK_MIN: i64 = 15;
const CODE_TRIES: i64 = 5;
const RESET_MIN: i64 = 60;
const SESSION_DAYS: i64 = 30;
const INVITE_DAYS: i64 = 7;
/// `TRIAL_DAYS`: the free trial a sign-up starts.
pub const TRIAL_DAYS: i64 = 14;
const DAY: i64 = 86_400_000;
const INVITE_ONLY: &str =
    "Sign-up is by invitation only. Ask an owner of your organisation to invite you.";
const BAD_EMAIL: &str = "Enter a valid email address.";
const NO_ORG: &str = "Organisation not found.";
const BAD_ROLE: &str = "Role must be owner, editor, approver or viewer.";

/// A refusal (`HttpError`: status and sentence) or a failure (500).
#[derive(Debug)]
pub enum AuthError {
    /// `HttpError(status, message)`
    Http(u16, String),
    /// The database failed.
    Db(DbError),
    /// The random generator failed.
    Random(RandomError),
    /// The mailer could not hand the message over (Node rethrows: 500).
    Mail(String),
}

impl From<DbError> for AuthError {
    fn from(e: DbError) -> Self {
        AuthError::Db(e)
    }
}

impl From<RandomError> for AuthError {
    fn from(e: RandomError) -> Self {
        AuthError::Random(e)
    }
}

impl std::fmt::Display for AuthError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            AuthError::Http(s, m) => write!(f, "HttpError {s}: {m}"),
            AuthError::Db(e) => write!(f, "{e}"),
            AuthError::Random(e) => write!(f, "{e}"),
            AuthError::Mail(e) => write!(f, "mail: {e}"),
        }
    }
}

impl std::error::Error for AuthError {}

type R<T> = Result<T, AuthError>;

fn http<T>(status: u16, message: &str) -> R<T> {
    Err(AuthError::Http(status, message.to_string()))
}

/// A signed-in user (`SELECT * FROM users` row; the fields the routes read).
#[derive(Debug, Clone, PartialEq)]
pub struct User {
    /// users.id (a UUID)
    pub id: String,
    /// users.email
    pub email: String,
    /// users.name
    pub name: String,
}

impl User {
    pub(crate) fn of(r: &Row) -> User {
        User {
            id: r.text("id"),
            email: r.text("email"),
            name: r.text("name"),
        }
    }
}

/// A new session and its user.
#[derive(Debug, Clone)]
pub struct Session {
    /// The session token (the cookie / Bearer value; only its SHA-256 is stored).
    pub session: String,
    /// The user it belongs to.
    pub user: User,
}

/// `normEmail(e)`: `String(e || '').trim().toLowerCase()`.
pub fn norm_email(v: Option<&Value>) -> String {
    js::trim(&js::string_or_empty(v)).to_lowercase()
}

/// `validEmail(e)`: `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`.
pub fn valid_email(e: &str) -> bool {
    if e.chars().any(js::is_space) {
        return false;
    }
    let Some((local, domain)) = e.split_once('@') else {
        return false;
    };
    let d: Vec<char> = domain.chars().collect();
    !local.is_empty()
        && !domain.contains('@')
        && d.iter()
            .enumerate()
            .any(|(i, c)| *c == '.' && i > 0 && i + 1 < d.len())
}

/// `passwordError(pw)` of passwordRule.mjs: `''` when acceptable, else the sentence.
pub fn password_error(v: Option<&Value>) -> &'static str {
    let s = match v {
        None | Some(Value::Null) => String::new(),
        Some(x) => js::string_of(x),
    };
    let units: Vec<u16> = s.encode_utf16().collect();
    let ok = if units.len() >= 16 {
        true
    } else if units.len() < 10 {
        false
    } else {
        let has = |f: &dyn Fn(u16) -> bool| units.iter().any(|&u| f(u));
        let ascii = |u: u16, a: u8, b: u8| u >= u16::from(a) && u <= u16::from(b);
        let symbol = |u: u16| {
            !(ascii(u, b'a', b'z') || ascii(u, b'A', b'Z') || ascii(u, b'0', b'9'))
                && !char::from_u32(u32::from(u)).is_some_and(js::is_space)
        };
        let classes = [
            has(&|u| ascii(u, b'a', b'z')),
            has(&|u| ascii(u, b'A', b'Z')),
            has(&|u| ascii(u, b'0', b'9')),
            has(&symbol),
        ];
        classes.iter().filter(|c| **c).count() >= 3
    };
    if ok {
        ""
    } else {
        "Use at least 10 characters with three of lowercase, uppercase, a digit and a symbol, or a passphrase of 16 or more characters."
    }
}

fn text(s: &str) -> SqlValue {
    SqlValue::Text(s.to_string())
}

/// `Number(orgId)` of a path segment, as a bound parameter.
pub fn num(s: &str) -> SqlValue {
    SqlValue::number(js::number_of_str(s))
}

/// The accounts / sessions service (`createAuth({ db, mailer, now, appUrl, signup, admins, brand })`).
pub struct Auth {
    /// `signup === 'invite'`
    pub signup_invite: bool,
    admins: Vec<String>,
    privileged: Vec<String>,
    /// `appUrl` of the links in mails
    pub app_url: String,
    /// `APP_NAME`, default `Solvarium`
    pub brand: String,
    mailer: Mailer,
    last_purge: Mutex<Option<i64>>,
    /// `now()`; tests replace it.
    pub clock: fn() -> i64,
}

impl Auth {
    /// `createAuth(...)`. `admins`: the raw `SCHEDMATE_ADMIN_EMAILS` items.
    pub fn new(
        signup_invite: bool,
        admins: &[String],
        app_url: &str,
        brand: &str,
        mailer: Mailer,
    ) -> Auth {
        Auth {
            signup_invite,
            admins: admins
                .iter()
                .map(|a| js::trim(a).to_lowercase())
                .filter(|a| !a.is_empty())
                .collect(),
            privileged: Vec::new(),
            app_url: app_url.to_string(),
            brand: brand.to_string(),
            mailer,
            last_purge: Mutex::new(None),
            clock: crate::migrate::now_ms,
        }
    }

    fn iso(&self, plus_ms: i64) -> String {
        crate::migrate::iso_from_ms((self.clock)() + plus_ms)
    }

    /// Attaches `SCHEDMATE_PRIVILEGED_EMAILS` (Aside / bot accounts with non-demo project & library access).
    pub fn with_privileged(mut self, list: &[String]) -> Self {
        self.privileged = list
            .iter()
            .map(|a| js::trim(a).to_lowercase())
            .filter(|a| !a.is_empty())
            .collect();
        self
    }

    /// Is the e-mail an instance admin (`adminSet.has(e)`).
    pub fn is_admin(&self, e: &str) -> bool {
        self.admins.iter().any(|a| a == e)
    }

    /// Is the e-mail an instance admin or listed in `SCHEDMATE_PRIVILEGED_EMAILS`.
    pub fn is_privileged(&self, e: &str) -> bool {
        self.is_admin(e) || self.privileged.iter().any(|a| a == e)
    }

    fn may_join(&self, t: &Tx<'_>, e: &str) -> R<bool> {
        if !self.signup_invite || self.is_admin(e) {
            return Ok(true);
        }
        let q = "SELECT 1 AS ok FROM invites WHERE email = ? AND accepted_at IS NULL AND expires_at > ?";
        Ok(t.get(q, &[text(e), text(&self.iso(0))])?.is_some())
    }

    /// `noteSignIn(h, userId)`: refuses a member deactivated in every organisation, else stamps `last_login_at`.
    pub fn note_sign_in(&self, t: &Tx<'_>, user_id: &str) -> R<()> {
        let rows = t.all(
            "SELECT deactivated_at FROM members WHERE user_id = ?",
            &[text(user_id)],
        )?;
        if !rows.is_empty() && rows.iter().all(|r| r.truthy("deactivated_at")) {
            return http(
                403,
                "This account is deactivated. Ask an owner to reactivate it.",
            );
        }
        t.run(
            "UPDATE users SET last_login_at = ? WHERE id = ?",
            &[text(&self.iso(0)), text(user_id)],
        )?;
        Ok(())
    }

    fn new_session(&self, t: &Tx<'_>, user_id: &str) -> R<String> {
        let session = crypto::token()?;
        t.run(
            "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
            &[
                text(&crypto::sha256_hex(&session)),
                text(user_id),
                text(&self.iso(SESSION_DAYS * DAY)),
            ],
        )?;
        Ok(session)
    }

    fn start_session(&self, t: &Tx<'_>, email: &str, name: &str) -> R<Session> {
        let mut user = t.get("SELECT * FROM users WHERE email = ?", &[text(email)])?;
        if user.is_none() {
            if !self.may_join(t, email)? {
                return http(403, INVITE_ONLY);
            }
            let id = crypto::uuid_v4()?;
            t.run(
                "INSERT INTO users (id, email, name, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (email) DO NOTHING",
                &[text(&id), text(email), text(&js::slice_utf16(name, 120)), text(&self.iso(0))],
            )?;
            user = t.get("SELECT * FROM users WHERE email = ?", &[text(email)])?;
        }
        let Some(user) = user.as_ref().map(User::of) else {
            return Err(AuthError::Db(DbError::Sqlite("user row missing".into())));
        };
        self.note_sign_in(t, &user.id)?;
        let session = self.new_session(t, &user.id)?;
        Ok(Session { session, user })
    }

    /// `purgeExpired()`: at most once a minute, the expired links, codes, resets, sessions and unaccepted invites are deleted.
    async fn purge_expired(&self, db: &Db) -> R<()> {
        let now = (self.clock)();
        {
            let mut last = self
                .last_purge
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            if last.is_some_and(|l| now - l < 60_000) {
                return Ok(());
            }
            *last = Some(now);
        }
        let t = self.iso(0);
        db.call(move |h| {
            for sql in [
                "DELETE FROM magic_links WHERE expires_at < ?",
                "DELETE FROM login_codes WHERE expires_at < ?",
                "DELETE FROM password_resets WHERE expires_at < ?",
                "DELETE FROM sessions WHERE expires_at < ?",
                "DELETE FROM invites WHERE accepted_at IS NULL AND expires_at < ?",
            ] {
                h.run(sql, &[text(&t)])?;
            }
            Ok::<(), AuthError>(())
        })
        .await
    }

    /// `requestLink(email)`: mails a one-time link and a 6-digit code; `{ sent: true }` whether or not the address has an account.
    pub async fn request_link(&self, db: &Db, email: Option<&Value>) -> R<String> {
        let e = norm_email(email);
        if !valid_email(&e) {
            return http(400, BAD_EMAIL);
        }
        self.purge_expired(db).await?;
        let known = db
            .get("SELECT id FROM users WHERE email = ?", vec![text(&e)])
            .await?
            .is_some();
        let joins = known
            || {
                let ee = e.clone();
                let inv = self.signup_invite && !self.is_admin(&e);
                let now = self.iso(0);
                !inv || db
                .get("SELECT 1 AS ok FROM invites WHERE email = ? AND accepted_at IS NULL AND expires_at > ?", vec![text(&ee), text(&now)])
                .await?
                .is_some()
            };
        if !joins {
            return Ok(r#"{"sent":true}"#.into());
        }
        let (t, code) = (crypto::token()?, crypto::new_code()?);
        let exp = self.iso(LINK_MIN * 60_000);
        db.run(
            "INSERT INTO magic_links (token_hash, email, expires_at) VALUES (?, ?, ?)",
            vec![text(&crypto::sha256_hex(&t)), text(&e), text(&exp)],
        )
        .await?;
        let ch = crypto::sha256_hex(&code);
        db.run(
            "INSERT INTO login_codes (email, code_hash, expires_at, attempts) VALUES (?, ?, ?, 0) ON CONFLICT (email) DO UPDATE SET code_hash = ?, expires_at = ?, attempts = 0",
            vec![text(&e), text(&ch), text(&exp), text(&ch), text(&exp)],
        )
        .await?;
        let b = &self.brand;
        self.mailer.send(
            &e,
            &format!("Your {b} sign-in code"),
            &format!(
                "Your {b} sign-in code: {code}\nIt works once, for {LINK_MIN} minutes.\n\nOr sign in with this link: {}/login?signin={t}\nThe link works once, for {LINK_MIN} minutes.",
                self.app_url
            ),
        ).await.map_err(AuthError::Mail)?;
        Ok(r#"{"sent":true}"#.into())
    }

    /// `signIn(linkToken, name)`: a link token for a session; the first sign-in creates the account.
    pub async fn sign_in(
        self: &std::sync::Arc<Self>,
        db: &Db,
        link_token: Option<&Value>,
        name: Option<&Value>,
    ) -> R<Session> {
        let h = crypto::sha256_hex(&js::string_opt(link_token));
        let name = js::string_or_empty(name);
        let me = self.clone();
        db.tx(move |t| {
            let row = t.get(
                "SELECT * FROM magic_links WHERE token_hash = ?",
                &[text(&h)],
            )?;
            let now = me.iso(0);
            let expired =
                |r: &Row| matches!(r.get("expires_at"), Some(SqlValue::Text(x)) if *x < now);
            let Some(row) = row.filter(|r| !r.truthy("used_at") && !expired(r)) else {
                return http(
                    401,
                    "This sign-in link is invalid or has expired. Ask for a new one.",
                );
            };
            t.run(
                "UPDATE magic_links SET used_at = ? WHERE token_hash = ?",
                &[text(&me.iso(0)), text(&row.text("token_hash"))],
            )?;
            me.start_session(t, &row.text("email"), &name)
        })
        .await
    }

    /// `signInWithCode(email, code, name)`: wrong tries are counted (and kept) on the row, a right one burns it.
    pub async fn sign_in_with_code(
        self: &std::sync::Arc<Self>,
        db: &Db,
        email: Option<&Value>,
        code: Option<&Value>,
        name: Option<&Value>,
    ) -> R<Session> {
        let e = norm_email(email);
        if !valid_email(&e) {
            return http(400, BAD_EMAIL);
        }
        let given = crypto::sha256_hex(js::trim(&js::string_or_empty(code)));
        let name = js::string_or_empty(name);
        let me = self.clone();
        let r = db
            .tx(move |t| -> R<Result<Session, &'static str>> {
                let row = t.get("SELECT * FROM login_codes WHERE email = ?", &[text(&e)])?;
                let now = me.iso(0);
                let bad = |r: &Row| {
                    matches!(r.get("expires_at"), Some(SqlValue::Text(x)) if *x < now)
                        || r.get("attempts")
                            .and_then(SqlValue::as_i64)
                            .is_some_and(|a| a >= CODE_TRIES)
                };
                let Some(row) = row.filter(|r| !bad(r)) else {
                    return Ok(Err(
                        "That code is invalid or has expired. Ask for a new one.",
                    ));
                };
                if given != row.text("code_hash") {
                    t.run(
                        "UPDATE login_codes SET attempts = attempts + 1 WHERE email = ?",
                        &[text(&e)],
                    )?;
                    return Ok(Err(
                        "That code does not match. Check the e-mail again, or ask for a new code.",
                    ));
                }
                t.run("DELETE FROM login_codes WHERE email = ?", &[text(&e)])?;
                Ok(Ok(me.start_session(t, &e, &name)?))
            })
            .await?;
        r.or_else(|m| http(401, m))
    }

    /// `signInWithEmail(email, name)`: a verified address (Google) for a session; the first sign-in creates the account.
    pub async fn sign_in_with_email(
        self: &std::sync::Arc<Self>,
        db: &Db,
        email: Option<&Value>,
        name: Option<&Value>,
    ) -> R<Session> {
        let e = norm_email(email);
        if !valid_email(&e) {
            return http(400, BAD_EMAIL);
        }
        let name = js::string_or_empty(name);
        let me = self.clone();
        db.tx(move |t| me.start_session(t, &e, &name)).await
    }

    /// `signUp({ email, password, orgName, name })`: user, organisation on a 14-day trial, owner membership, session.
    pub async fn sign_up(self: &std::sync::Arc<Self>, db: &Db, body: &Value) -> R<Session> {
        let f = |k: &str| body.as_object().and_then(|o| o.get(k));
        let e = norm_email(f("email"));
        if !valid_email(&e) {
            return http(400, BAD_EMAIL);
        }
        let pe = password_error(f("password"));
        if !pe.is_empty() {
            return http(400, pe);
        }
        let n = js::trim(&js::string_or_empty(f("orgName"))).to_string();
        if n.is_empty() {
            return http(400, "Give the organisation a name.");
        }
        let name = js::slice_utf16(&js::string_or_empty(f("name")), 120);
        let pw_hash = crypto::hash_password(&js::string_opt(f("password")))?;
        let me = self.clone();
        db.tx(move |t| {
            if t.get("SELECT id FROM users WHERE email = ?", &[text(&e)])?.is_some() {
                return http(409, "This email already has an account. Sign in instead.");
            }
            if me.signup_invite && !me.is_admin(&e) {
                let msg = if me.may_join(t, &e)? {
                    "You have an invite: sign in with an e-mailed link to this address to join."
                } else {
                    INVITE_ONLY
                };
                return http(403, msg);
            }
            let id = crypto::uuid_v4()?;
            t.run(
                "INSERT INTO users (id, email, name, created_at, password_hash) VALUES (?, ?, ?, ?, ?)",
                &[text(&id), text(&e), text(&name), text(&me.iso(0)), text(&pw_hash)],
            )?;
            let trial = me.iso(TRIAL_DAYS * DAY);
            let org = t.get(
                "INSERT INTO accounts (name, created_at, trial_ends_at) VALUES (?, ?, ?) RETURNING id",
                &[text(&js::slice_utf16(&n, 120)), text(&me.iso(0)), text(&trial)],
            )?;
            let org_id = org.and_then(|r| r.get("id").and_then(SqlValue::as_i64)).unwrap_or(0);
            t.run(
                "INSERT INTO members (account_id, user_id, role, created_at) VALUES (?, ?, ?, ?)",
                &[SqlValue::Integer(org_id), text(&id), text("owner"), text(&me.iso(0))],
            )?;
            me.note_sign_in(t, &id)?;
            let session = me.new_session(t, &id)?;
            Ok(Session { session, user: User { id, email: e, name } })
        })
        .await
    }

    /// `login(email, password)`: one 401 for a wrong password and an unknown e-mail.
    pub async fn login(
        self: &std::sync::Arc<Self>,
        db: &Db,
        email: Option<&Value>,
        password: Option<&Value>,
    ) -> R<Session> {
        self.purge_expired(db).await?;
        let user = db
            .get(
                "SELECT * FROM users WHERE email = ?",
                vec![text(&norm_email(email))],
            )
            .await?;
        let pw = js::string_opt(password);
        let Some(user) = user.filter(|u| {
            u.truthy("password_hash") && crypto::check_password(&pw, &u.text("password_hash"))
        }) else {
            return http(401, "Wrong email or password.");
        };
        let user = User::of(&user);
        let me = self.clone();
        db.call(move |t| {
            me.note_sign_in(t, &user.id)?;
            let session = me.new_session(t, &user.id)?;
            Ok(Session { session, user })
        })
        .await
    }

    /// `requestPasswordReset(email)`: a reset link for an account, the same answer for an address with none.
    pub async fn request_password_reset(&self, db: &Db, email: Option<&Value>) -> R<String> {
        let e = norm_email(email);
        if !valid_email(&e) {
            return http(400, BAD_EMAIL);
        }
        self.purge_expired(db).await?;
        if db
            .get("SELECT id FROM users WHERE email = ?", vec![text(&e)])
            .await?
            .is_none()
        {
            return Ok(r#"{"sent":true}"#.into());
        }
        let t = crypto::token()?;
        db.run(
            "INSERT INTO password_resets (token_hash, email, expires_at) VALUES (?, ?, ?)",
            vec![
                text(&crypto::sha256_hex(&t)),
                text(&e),
                text(&self.iso(RESET_MIN * 60_000)),
            ],
        )
        .await?;
        let b = &self.brand;
        self.mailer.send(
            &e,
            &format!("Reset your {b} password"),
            &format!("Set a new {b} password: {}/login?reset={t}\nThe link works once, for {RESET_MIN} minutes.", self.app_url),
        ).await.map_err(AuthError::Mail)?;
        Ok(r#"{"sent":true}"#.into())
    }

    /// `resetPassword(token, password)`: the password changes, every other session ends, the caller is signed in.
    pub async fn reset_password(
        self: &std::sync::Arc<Self>,
        db: &Db,
        reset_token: Option<&Value>,
        password: Option<&Value>,
    ) -> R<Session> {
        let pe = password_error(password);
        if !pe.is_empty() {
            return http(400, pe);
        }
        let h = crypto::sha256_hex(&js::string_opt(reset_token));
        let pw_hash = crypto::hash_password(&js::string_opt(password))?;
        let me = self.clone();
        db.tx(move |t| {
            const BAD: &str = "This reset link is invalid or has expired. Ask for a new one.";
            let now = me.iso(0);
            let row = t.get(
                "SELECT * FROM password_resets WHERE token_hash = ?",
                &[text(&h)],
            )?;
            let expired =
                |r: &Row| matches!(r.get("expires_at"), Some(SqlValue::Text(x)) if *x < now);
            let Some(row) = row.filter(|r| !r.truthy("used_at") && !expired(r)) else {
                return http(401, BAD);
            };
            let Some(user) = t
                .get(
                    "SELECT * FROM users WHERE email = ?",
                    &[text(&row.text("email"))],
                )?
                .as_ref()
                .map(User::of)
            else {
                return http(401, BAD);
            };
            t.run(
                "UPDATE password_resets SET used_at = ? WHERE token_hash = ?",
                &[text(&me.iso(0)), text(&row.text("token_hash"))],
            )?;
            t.run(
                "UPDATE users SET password_hash = ? WHERE id = ?",
                &[text(&pw_hash), text(&user.id)],
            )?;
            me.note_sign_in(t, &user.id)?;
            t.run("DELETE FROM sessions WHERE user_id = ?", &[text(&user.id)])?;
            let session = me.new_session(t, &user.id)?;
            Ok(Session { session, user })
        })
        .await
    }

    /// `userFor(session)`: the signed-in user of an unexpired session, or `None`.
    pub async fn user_for(&self, db: &Db, session: Option<&str>) -> R<Option<User>> {
        let Some(s) = session.filter(|s| !s.is_empty()) else {
            return Ok(None);
        };
        let q = "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?";
        Ok(db
            .get(q, vec![text(&crypto::sha256_hex(s)), text(&self.iso(0))])
            .await?
            .as_ref()
            .map(User::of))
    }

    /// `signOut(session)`.
    pub async fn sign_out(&self, db: &Db, session: &str) -> R<String> {
        db.run(
            "DELETE FROM sessions WHERE token_hash = ?",
            vec![text(&crypto::sha256_hex(session))],
        )
        .await?;
        Ok(r#"{"signedOut":true}"#.into())
    }

    /// `createOrg(user, name)`: `{ name, id, role: 'owner' }`.
    pub async fn create_org(
        self: &std::sync::Arc<Self>,
        db: &Db,
        user: &User,
        name: Option<&Value>,
    ) -> R<String> {
        let n = js::trim(&js::string_or_empty(name)).to_string();
        if n.is_empty() {
            return http(400, "Give the organisation a name.");
        }
        let n = js::slice_utf16(&n, 120);
        let (me, uid, nn) = (self.clone(), user.id.clone(), n.clone());
        let id = db
            .tx(move |t| {
                let r = t.get("INSERT INTO accounts (name, created_at) VALUES (?, ?) RETURNING id", &[text(&nn), text(&me.iso(0))])?;
                let id = r.and_then(|r| r.get("id").and_then(SqlValue::as_i64)).unwrap_or(0);
                t.run(
                    "INSERT INTO members (account_id, user_id, role, created_at) VALUES (?, ?, ?, ?)",
                    &[SqlValue::Integer(id), text(&uid), text("owner"), text(&me.iso(0))],
                )?;
                Ok::<i64, AuthError>(id)
            })
            .await?;
        Ok(js::object_raw(vec![
            ("name".into(), Value::String(n).to_string()),
            ("id".into(), id.to_string()),
            ("role".into(), r#""owner""#.into()),
        ]))
    }

    /// `orgsOf(user)`: every organisation of the user with role, plan, trial end and F205 `hidden` parts, as a JSON array.
    pub async fn orgs_of(&self, db: &Db, user: &User) -> R<String> {
        let q = format!(
            r#"SELECT o.id, o.name, m.role, o.plan_tier AS plan, o.trial_ends_at AS "trialEndsAt", mh.hidden_json AS "_hiddenJson" FROM members m JOIN accounts o ON o.id = m.account_id LEFT JOIN member_hidden mh ON mh.account_id = m.account_id AND mh.user_id = m.user_id WHERE m.user_id = ? ORDER BY o.name{}"#,
            db.bin()
        );
        let rows = db.all(&q, vec![text(&user.id)]).await?;
        let items: Vec<String> = rows
            .iter()
            .map(|r| {
                let role = r.text("role");
                let raw = r.text("_hiddenJson");
                let hidden: Vec<String> = if role == "viewer" && !raw.is_empty() {
                    match serde_json::from_str::<Value>(&raw) {
                        Ok(Value::Array(a)) => a
                            .iter()
                            .filter_map(|v| v.as_str().map(str::to_string))
                            .collect(),
                        _ => vec![],
                    }
                } else {
                    vec![]
                };
                let mut pairs: Vec<(String, String)> = r
                    .columns
                    .iter()
                    .zip(r.values.iter())
                    .filter(|(c, _)| c.as_str() != "_hiddenJson")
                    .map(|(c, v)| (c.clone(), v.json()))
                    .collect();
                pairs.push(("hidden".into(), serde_json::json!(hidden).to_string()));
                js::object_raw(pairs)
            })
            .collect();
        Ok(format!("[{}]", items.join(",")))
    }

    /// `roleIn(userId, orgId)` with the organisation already as `Number(orgId)`.
    pub fn role_in(t: &Tx<'_>, user_id: &str, org: &SqlValue) -> R<Option<String>> {
        let r = t.get(
            "SELECT role FROM members WHERE account_id = ? AND user_id = ?",
            &[org.clone(), text(user_id)],
        )?;
        Ok(r.map(|r| r.text("role")))
    }

    async fn role(&self, db: &Db, user_id: &str, org_id: &str) -> R<Option<String>> {
        let (u, o) = (user_id.to_string(), num(org_id));
        db.call(move |t| Auth::role_in(t, &u, &o)).await
    }

    /// `members(user, orgId)`.
    pub async fn members(&self, db: &Db, user: &User, org_id: &str) -> R<String> {
        if self.role(db, &user.id, org_id).await?.is_none() {
            return http(404, NO_ORG);
        }
        let q = format!(
            r#"SELECT u.id, u.email, u.name, m.role, u.last_login_at AS "lastLoginAt", m.deactivated_at AS "deactivatedAt" FROM members m JOIN users u ON u.id = m.user_id WHERE m.account_id = ? ORDER BY u.email{}"#,
            db.bin()
        );
        Ok(array(&db.all(&q, vec![text(org_id)]).await?))
    }

    /// `pendingInvites(user, orgId)`.
    pub async fn pending_invites(&self, db: &Db, user: &User, org_id: &str) -> R<String> {
        if self.role(db, &user.id, org_id).await?.is_none() {
            return http(404, NO_ORG);
        }
        let q = format!(
            r#"SELECT email, role, expires_at AS "expiresAt" FROM invites WHERE account_id = ? AND accepted_at IS NULL AND expires_at > ? ORDER BY email{}"#,
            db.bin()
        );
        Ok(array(
            &db.all(&q, vec![num(org_id), text(&self.iso(0))]).await?,
        ))
    }

    /// `invite(user, orgId, email, role = 'editor')`: `{ invited, role, token }`.
    pub async fn invite(
        &self,
        db: &Db,
        user: &User,
        org_id: &str,
        email: Option<&Value>,
        role: Option<&Value>,
    ) -> R<String> {
        let own = self.role(db, &user.id, org_id).await?;
        match own.as_deref() {
            None => return http(404, NO_ORG),
            Some("owner") => {}
            Some(_) => return http(403, "Only an owner can invite members."),
        }
        let e = norm_email(email);
        if !valid_email(&e) {
            return http(400, BAD_EMAIL);
        }
        let role = match role {
            None => "editor",
            Some(Value::String(r)) if ROLES.contains(&r.as_str()) => r.as_str(),
            Some(_) => return http(400, BAD_ROLE),
        };
        let t = crypto::token()?;
        db.run(
            "INSERT INTO invites (token_hash, account_id, email, role, invited_by, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
            vec![text(&crypto::sha256_hex(&t)), text(org_id), text(&e), text(role), text(&user.id), text(&self.iso(INVITE_DAYS * DAY))],
        )
        .await?;
        let org = db
            .get("SELECT name FROM accounts WHERE id = ?", vec![text(org_id)])
            .await?;
        self.mail_invite(&e, &org.map(|o| o.text("name")).unwrap_or_default(), &t)
            .await?;
        Ok(invited(&e, role, &t))
    }

    async fn mail_invite(&self, e: &str, org_name: &str, t: &str) -> R<()> {
        let b = &self.brand;
        self.mailer.send(
            e,
            &format!("You are invited to {org_name} on {b}"),
            &format!(
                "Join {org_name}: {}/login?invite={t}\nThe invite works for {INVITE_DAYS} days.",
                self.app_url
            ),
        ).await.map_err(AuthError::Mail)
    }

    /// `resendInvite(user, orgId, email)`: the pending invite gets a new token and is mailed again.
    pub async fn resend_invite(
        &self,
        db: &Db,
        user: &User,
        org_id: &str,
        email: Option<&Value>,
    ) -> R<String> {
        let own = self.role(db, &user.id, org_id).await?;
        match own.as_deref() {
            None => return http(404, NO_ORG),
            Some("owner") => {}
            Some(_) => return http(403, "Only an owner can resend an invite."),
        }
        let e = norm_email(email);
        if !valid_email(&e) || js::utf16_len(&e) > 200 {
            return http(400, BAD_EMAIL);
        }
        let pending = db
            .get(
                "SELECT * FROM invites WHERE account_id = ? AND email = ? AND accepted_at IS NULL AND expires_at > ? ORDER BY expires_at DESC",
                vec![num(org_id), text(&e), text(&self.iso(0))],
            )
            .await?;
        let Some(pending) = pending else {
            let acc = db.get("SELECT 1 AS n FROM invites WHERE account_id = ? AND email = ? AND accepted_at IS NOT NULL", vec![num(org_id), text(&e)]).await?;
            return if acc.is_some() {
                http(409, "This invite was already accepted.")
            } else {
                http(404, "No pending invite for that address.")
            };
        };
        let t = crypto::token()?;
        db.run(
            "UPDATE invites SET token_hash = ?, expires_at = ? WHERE token_hash = ?",
            vec![
                text(&crypto::sha256_hex(&t)),
                text(&self.iso(INVITE_DAYS * DAY)),
                text(&pending.text("token_hash")),
            ],
        )
        .await?;
        let org = db
            .get("SELECT name FROM accounts WHERE id = ?", vec![num(org_id)])
            .await?;
        self.mail_invite(&e, &org.map(|o| o.text("name")).unwrap_or_default(), &t)
            .await?;
        let (u, o, ee, at) = (user.clone(), num(org_id), e.clone(), self.iso(0));
        db.call(move |h| {
            audit_append(
                h,
                &o,
                &u,
                "invite-resend",
                &AuditRow {
                    subject: Some(ee),
                    result: Some("ok".into()),
                    ..AuditRow::default()
                },
                &at,
            )
        })
        .await?;
        Ok(invited(&e, &pending.text("role"), &t))
    }

    /// `setRole(user, orgId, memberId, role)`: the last owner cannot be demoted.
    pub async fn set_role(
        &self,
        db: &Db,
        user: &User,
        org_id: &str,
        member_id: &str,
        role: Option<&Value>,
    ) -> R<String> {
        let own = self.role(db, &user.id, org_id).await?;
        match own.as_deref() {
            None => return http(404, NO_ORG),
            Some("owner") => {}
            Some(_) => return http(403, "Only an owner can change roles."),
        }
        let role = match role {
            Some(Value::String(r)) if ROLES.contains(&r.as_str()) => r.clone(),
            _ => return http(400, BAD_ROLE),
        };
        let (o, m) = (num(org_id), member_id.to_string());
        db.tx(move |t| {
            t.lock_account(o.as_i64().unwrap_or(0))?;
            let Some(cur) = Auth::role_in(t, &m, &o)? else {
                return http(404, "Member not found.");
            };
            let owners = t.get(
                "SELECT COUNT(*) AS n FROM members WHERE account_id = ? AND role = 'owner'",
                std::slice::from_ref(&o),
            )?;
            let n = owners
                .and_then(|r| r.get("n").and_then(SqlValue::as_i64))
                .unwrap_or(0);
            if cur == "owner" && role != "owner" && n <= 1 {
                return http(409, "An organisation needs at least one owner.");
            }
            t.run(
                "UPDATE members SET role = ? WHERE account_id = ? AND user_id = ?",
                &[text(&role), o.clone(), text(&m)],
            )?;
            Ok(js::object(vec![
                ("userId".into(), Value::String(m.clone())),
                ("role".into(), Value::String(role.clone())),
            ]))
        })
        .await
    }

    /// `setMemberActive(user, orgId, memberId, active)`.
    pub async fn set_member_active(
        &self,
        db: &Db,
        user: &User,
        org_id: &str,
        member_id: &str,
        active: bool,
    ) -> R<String> {
        let own = self.role(db, &user.id, org_id).await?;
        match own.as_deref() {
            None => return http(404, NO_ORG),
            Some("owner") => {}
            Some(_) => {
                return http(
                    403,
                    if active {
                        "Only an owner can reactivate a member."
                    } else {
                        "Only an owner can deactivate a member."
                    },
                );
            }
        }
        let n = member_id.chars().count();
        if n == 0
            || n > 80
            || !member_id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
        {
            return http(400, "Member not found.");
        }
        if member_id == user.id {
            return http(409, "You cannot deactivate your own account here.");
        }
        let (o, m, u, at, now) = (
            num(org_id),
            member_id.to_string(),
            user.clone(),
            (!active).then(|| self.iso(0)),
            self.iso(0),
        );
        db.tx(move |t| {
            t.lock_account(o.as_i64().unwrap_or(0))?;
            let cur = t.get("SELECT role, deactivated_at FROM members WHERE account_id = ? AND user_id = ?", &[o.clone(), text(&m)])?;
            let Some(cur) = cur else { return http(404, "Member not found.") };
            if !active && cur.text("role") == "owner" {
                let owners = t.get("SELECT COUNT(*) AS n FROM members WHERE account_id = ? AND role = 'owner' AND deactivated_at IS NULL", std::slice::from_ref(&o))?;
                if owners.and_then(|r| r.get("n").and_then(SqlValue::as_i64)).unwrap_or(0) <= 1 {
                    return http(409, "An organisation needs at least one owner who can sign in.");
                }
            }
            let at_v = at.clone().map_or(SqlValue::Null, SqlValue::Text);
            t.run("UPDATE members SET deactivated_at = ? WHERE account_id = ? AND user_id = ?", &[at_v.clone(), o.clone(), text(&m)])?;
            if !active {
                let left = t.get("SELECT COUNT(*) AS n FROM members WHERE user_id = ? AND deactivated_at IS NULL", &[text(&m)])?;
                if left.and_then(|r| r.get("n").and_then(SqlValue::as_i64)).unwrap_or(0) == 0 {
                    t.run("DELETE FROM sessions WHERE user_id = ?", &[text(&m)])?;
                }
            }
            let action = if active { "member-reactivate" } else { "member-deactivate" };
            audit_append(t, &o, &u, action, &AuditRow { subject: Some(m.clone()), result: Some("ok".into()), ..AuditRow::default() }, &now)?;
            Ok(js::object_raw(vec![
                ("userId".into(), Value::String(m.clone()).to_string()),
                ("deactivated".into(), (!active).to_string()),
                ("deactivatedAt".into(), at_v.json()),
            ]))
        })
        .await
    }

    /// `acceptInvite(user, token)`: the user signed in with the invited e-mail joins; `{ id, name, role }`.
    pub async fn accept_invite(
        self: &std::sync::Arc<Self>,
        db: &Db,
        user: &User,
        invite_token: Option<&Value>,
    ) -> R<String> {
        let h = crypto::sha256_hex(&js::string_opt(invite_token));
        let (me, u) = (self.clone(), user.clone());
        db.tx(move |t| {
            let now = me.iso(0);
            let inv = t.get("SELECT * FROM invites WHERE token_hash = ?", &[text(&h)])?;
            let expired = |r: &Row| matches!(r.get("expires_at"), Some(SqlValue::Text(x)) if *x < now);
            let Some(inv) = inv.filter(|r| !r.truthy("accepted_at") && !expired(r)) else {
                return http(404, "This invite is invalid or has expired.");
            };
            if inv.text("email") != u.email {
                return http(403, "This invite was sent to a different email address.");
            }
            t.run("UPDATE invites SET accepted_at = ? WHERE token_hash = ?", &[text(&me.iso(0)), text(&inv.text("token_hash"))])?;
            let acc = inv.get("account_id").cloned().unwrap_or(SqlValue::Null);
            if Auth::role_in(t, &u.id, &acc)?.is_none() {
                t.run(
                    "INSERT INTO members (account_id, user_id, role, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING",
                    &[acc.clone(), text(&u.id), inv.get("role").cloned().unwrap_or(SqlValue::Null), text(&me.iso(0))],
                )?;
            }
            let org = t.get("SELECT id, name FROM accounts WHERE id = ?", std::slice::from_ref(&acc))?;
            let role = Auth::role_in(t, &u.id, &acc)?;
            let mut pairs: Vec<(String, String)> = org.map(|o| o.columns.iter().cloned().zip(o.values.iter().map(SqlValue::json)).collect()).unwrap_or_default();
            pairs.push(("role".into(), role.map_or("null".into(), |r| Value::String(r).to_string())));
            Ok(js::object_raw(pairs))
        })
        .await
    }
}

fn invited(e: &str, role: &str, t: &str) -> String {
    js::object(vec![
        ("invited".into(), Value::String(e.into())),
        ("role".into(), Value::String(role.into())),
        ("token".into(), Value::String(t.into())),
    ])
}

/// A JSON array of rows.
pub fn array(rows: &[Row]) -> String {
    format!(
        "[{}]",
        rows.iter().map(Row::json).collect::<Vec<_>>().join(",")
    )
}

/// The optional columns of an audit row (`{ subject, project, version, result, message, ref }` of `append`), already as text.
#[derive(Debug, Default, Clone)]
pub struct AuditRow {
    /// `text(row.subject)` before the 500-character cut
    pub subject: Option<String>,
    /// `text(row.project)`
    pub project: Option<String>,
    /// `text(row.version)`
    pub version: Option<String>,
    /// `String(row.result)` before the 12-character cut
    pub result: Option<String>,
    /// `text(row.message)`
    pub message: Option<String>,
    /// `String(row.ref)` before the 80-character cut
    pub reference: Option<String>,
}

/// `text(v)` of audit.mjs: `null` for `undefined`, `null` and `''`, else `String(v)`.
pub fn audit_text(v: Option<&Value>) -> Option<String> {
    match v {
        None | Some(Value::Null) => None,
        Some(Value::String(s)) if s.is_empty() => None,
        Some(x) => Some(js::string_of(x)),
    }
}

/// `systemAdd(user, accountId, row)` / `append`: one audit_log row; the new id, or `None` when the same ref was stored before.
pub fn audit_append(
    t: &Tx<'_>,
    account: &SqlValue,
    user: &User,
    action: &str,
    row: &AuditRow,
    at: &str,
) -> R<Option<i64>> {
    let cut = |v: &Option<String>, n: usize| {
        v.as_ref()
            .map_or(SqlValue::Null, |s| SqlValue::Text(js::slice_utf16(s, n)))
    };
    let who = if !user.email.is_empty() {
        user.email.clone()
    } else if !user.name.is_empty() {
        user.name.clone()
    } else {
        user.id.clone()
    };
    let q = r#"INSERT INTO audit_log (account_id, user_id, "user", action, project, version, subject, result, message, detail, ref, at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id"#;
    let r = t.get(
        q,
        &[
            account.clone(),
            text(&user.id),
            text(&who),
            text(action),
            cut(&row.project, 500),
            cut(&row.version, 500),
            cut(&row.subject, 500),
            cut(&row.result, 12),
            cut(&row.message, 500),
            SqlValue::Null,
            cut(&row.reference, 80),
            text(at),
        ],
    )?;
    Ok(r.and_then(|r| r.get("id").and_then(SqlValue::as_i64)))
}

/// `usage.track(req, path, user)` after a signed-in route: counts `api-call` (and the project-save / agent-request kinds) for the
/// organisation in the path, else `?org=`, else the user's first one, when the user is a member there.
pub async fn track_usage(
    db: &Db,
    method: &str,
    path: &str,
    org_query: Option<&str>,
    user: &User,
    day: &str,
) -> R<()> {
    let ops = ["/ops", "/api/ops"].iter().any(|p| {
        path.strip_prefix(p).is_some_and(|rest| {
            rest.chars()
                .next()
                .is_none_or(|c| !(c.is_ascii_alphanumeric() || c == '_'))
        })
    });
    if ops || path.ends_with("/usage") {
        return Ok(());
    }
    let from_path = path.strip_prefix("/api/orgs/").and_then(|r| {
        let d = r.bytes().take_while(u8::is_ascii_digit).count();
        (d > 0 && r.as_bytes().get(d) == Some(&b'/')).then(|| r[..d].to_string())
    });
    let (method, path, q, user, day) = (
        method.to_string(),
        path.to_string(),
        org_query.map(str::to_string),
        user.clone(),
        day.to_string(),
    );
    db.call(move |t| {
        let org = match from_path.or(q.filter(|s| !s.is_empty())) {
            Some(s) => js::number_of_str(&s),
            None => {
                let first = t.get(
                    "SELECT o.id FROM members m JOIN accounts o ON o.id = m.account_id WHERE m.user_id = ? ORDER BY o.name",
                    &[text(&user.id)],
                )?;
                first.and_then(|r| r.get("id").and_then(SqlValue::as_i64)).map_or(f64::NAN, |i| i as f64)
            }
        };
        if org == 0.0 || org.is_nan() {
            return Ok(());
        }
        let o = SqlValue::number(org);
        if Auth::role_in(t, &user.id, &o)?.is_none() {
            return Ok(());
        }
        let mut kinds = vec!["api-call"];
        if method == "PUT" && path.contains("/records/project/") {
            kinds.push("project-save");
        }
        if method == "POST" && path == "/api/ai/chat" {
            kinds.push("agent-request");
        }
        for k in kinds {
            t.run(
                "INSERT INTO usage_daily (day, account_id, kind, count) VALUES (?, ?, ?, 1) ON CONFLICT (day, account_id, kind) DO UPDATE SET count = usage_daily.count + 1",
                &[text(&day), o.clone(), text(k)],
            )?;
        }
        t.run("INSERT INTO usage_users (day, account_id, user_id) VALUES (?, ?, ?) ON CONFLICT DO NOTHING", &[text(&day), o, text(&user.id)])?;
        Ok(())
    })
    .await
}

/// `DEMO_EMAILS` of demoUsers.mjs.
pub const DEMO_EMAILS: [&str; 2] = ["demo1@solvarium.test", "demo2@solvarium.test"];

/// `demoRefusal(db, env)`: why seeding must not run, or `None` (the database is SQLite here: PostgreSQL is refused at start).
pub fn demo_refusal(env: &crate::config::Env) -> Option<&'static str> {
    let var = |k: &str| env.get(k).map_or("", String::as_str);
    if var("NODE_ENV") == "production" {
        return Some("NODE_ENV=production");
    }
    if crate::db::is_pg_url(var("DATABASE_URL")) {
        return Some("database is not SQLite");
    }
    let local = regex::Regex::new(r"(?i)^https?://(localhost|127\.0\.0\.1)(:[0-9]+)?(/|$)")
        .is_ok_and(|re| re.is_match(var("APP_URL")));
    if !var("APP_URL").is_empty() && !local {
        return Some("APP_URL is not local");
    }
    None
}

/// `seedDemoUsers(db, env)`: off without `SOLV_DEMO_USERS=1`; the refusal, else each demo account signed up (an existing one gets its
/// trial renewed). Returns the refusal sentence, if any.
pub async fn seed_demo_users(db: &Db, env: &crate::config::Env) -> R<Option<&'static str>> {
    if env.get("SOLV_DEMO_USERS").map(String::as_str) != Some("1") {
        return Ok(None);
    }
    if db.dialect() != "sqlite" {
        return Ok(Some("database is not SQLite"));
    }
    if let Some(r) = demo_refusal(env) {
        return Ok(Some(r));
    }
    let password = env
        .get("SOLV_DEMO_PASSWORD")
        .filter(|p| !p.is_empty())
        .map_or("solvarium-demo-ok", String::as_str);
    let auth = std::sync::Arc::new(Auth::new(
        false,
        &[],
        "http://localhost:33033",
        "Solvarium",
        Mailer::None,
    ));
    for (i, email) in DEMO_EMAILS.iter().enumerate() {
        let n = i + 1;
        let body = serde_json::json!({ "email": email, "password": password, "orgName": format!("Demo org {n}"), "name": format!("Demo {n}") });
        match auth.sign_up(db, &body).await {
            Ok(_) => {}
            Err(AuthError::Http(409, _)) => {
                let trial =
                    crate::migrate::iso_from_ms(crate::migrate::now_ms() + TRIAL_DAYS * DAY);
                db.run(
                    "UPDATE accounts SET trial_ends_at = ? WHERE id IN (SELECT m.account_id FROM members m JOIN users u ON u.id = m.user_id WHERE u.email = ? AND m.role = 'owner')",
                    vec![text(&trial), text(email)],
                )
                .await?;
            }
            Err(e) => return Err(e),
        }
    }
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn email_and_password_rules() {
        for ok in ["a@b.c", "a.b@c.d.e", "x@.b.c"] {
            assert!(valid_email(ok), "{ok}");
        }
        for bad in ["a@b", "a@b.", "@b.c", "a b@c.d", "a@b@c.d", "a@.b", ""] {
            assert!(!valid_email(bad), "{bad}");
        }
        assert_eq!(norm_email(Some(&json!("  A@B.C "))), "a@b.c");
        assert_eq!(norm_email(None), "");
        assert_eq!(password_error(Some(&json!("Abcdefgh1!"))), "");
        assert_ne!(
            password_error(Some(&json!("abcdefgh12"))),
            "",
            "two classes only"
        );
        assert_eq!(
            password_error(Some(&json!("all lower case words"))),
            "",
            "passphrase of 16+"
        );
        assert_ne!(password_error(None), "");
        assert_eq!(
            password_error(Some(&json!("solvarium-demo-ok"))),
            "",
            "the demo password meets the rule"
        );
    }

    #[test]
    fn demo_refusals_like_demo_users_mjs() {
        let env = |pairs: &[(&str, &str)]| {
            pairs
                .iter()
                .map(|(k, v)| (k.to_string(), v.to_string()))
                .collect::<crate::config::Env>()
        };
        assert_eq!(
            demo_refusal(&env(&[("NODE_ENV", "production")])),
            Some("NODE_ENV=production")
        );
        assert_eq!(
            demo_refusal(&env(&[("APP_URL", "https://app.example.com")])),
            Some("APP_URL is not local")
        );
        assert_eq!(
            demo_refusal(&env(&[("APP_URL", "http://localhost.evil.com")])),
            Some("APP_URL is not local")
        );
        assert_eq!(
            demo_refusal(&env(&[("APP_URL", "HTTP://127.0.0.1:33033/x")])),
            None
        );
        assert_eq!(demo_refusal(&env(&[("APP_URL", "http://localhost")])), None);
        assert_eq!(demo_refusal(&env(&[])), None);
    }
}
