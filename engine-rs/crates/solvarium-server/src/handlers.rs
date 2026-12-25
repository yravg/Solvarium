//! The ported route handlers of `server/index.mjs` (the `routes` array): health and auth config (slice 0); sign-in by link, code,
//! password and sign-up, password reset, sign-out, me, the front-door gate, Google start / callback, organisations, members,
//! invites and the sign-off (slice 1). Each reads the body like the JS (`body.x` of a `null` body throws, 500) and answers the
//! same JSON, Set-Cookie and headers. The Google callback exchanges the code through `crate::google` (outbound HTTPS).

use crate::auth::{self, AuditRow, AuthError, Session, User};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::routes::{Port, reviewlinks};
use crate::session::COOKIE;
use crate::{crypto, google, js, migrate};
use serde_json::{Value, json};

/// SHA-256 of each address in `OWNER_PLAN_PREVIEW_EMAILS` (plans.mjs); the list itself stays in the Node file only.
const OWNER_PLAN_PREVIEW_SHA256: [&str; 1] =
    ["dece3199f80628365d452bc2a2dee6b55654620e61f3c9cc091577c8395fbc56"];

impl From<AuthError> for Fail {
    fn from(e: AuthError) -> Self {
        match e {
            AuthError::Http(status, message) => Fail::Http { status, message },
            other => Fail::Internal(other.to_string()),
        }
    }
}

/// `body[k]`: `Ok(None)` for `undefined`; the TypeError (500) of a `null` body.
fn field<'a>(body: &'a Value, k: &str) -> Result<Option<&'a Value>, Fail> {
    match body {
        Value::Null => Err(Fail::Internal(format!(
            "TypeError: Cannot read properties of null (reading '{k}')"
        ))),
        Value::Object(o) => Ok(o.get(k)),
        _ => Ok(None),
    }
}

fn user(ctx: &Ctx) -> Result<&User, Fail> {
    ctx.user
        .as_ref()
        .ok_or_else(|| Fail::Internal("signed-in route without a user".into()))
}

fn json_reply(body: String) -> Reply {
    Reply {
        status: 200,
        body: Some(body),
        headers: vec![],
    }
}

/// `canPlanPreview(email, admins)`.
pub(crate) fn can_plan_preview(app: &App, email: &str) -> bool {
    let e = js::trim(email).to_lowercase();
    !e.is_empty()
        && (app.auth.is_admin(&e)
            || OWNER_PLAN_PREVIEW_SHA256.contains(&crypto::sha256_hex(&e).as_str()))
}

/// `sessionPayload(user)`: `{ user: { id, email, name }, orgs, planPreview, admin }`.
async fn session_payload(app: &App, u: &User) -> Result<String, Fail> {
    let user = js::object(vec![
        ("id".into(), json!(u.id)),
        ("email".into(), json!(u.email)),
        ("name".into(), json!(u.name)),
    ]);
    let orgs = app.auth.orgs_of(&app.db, u).await?;
    let is_admin = app.auth.is_admin(&u.email.to_lowercase());
    Ok(js::object_raw(vec![
        ("user".into(), user),
        ("orgs".into(), orgs),
        (
            "planPreview".into(),
            can_plan_preview(app, &u.email).to_string(),
        ),
        ("admin".into(), is_admin.to_string()),
    ]))
}

/// `cookieOf(session, res)`.
fn cookie_of(session: &str, ctx: &Ctx) -> String {
    format!(
        "{COOKIE}={session}; HttpOnly; SameSite=Lax; Path=/; Max-Age={}{}",
        30 * 86400,
        ctx.secure_cookie
    )
}

async fn signed_in(app: &App, ctx: &Ctx, s: Result<Session, AuthError>) -> Result<Reply, Fail> {
    let s = s?;
    let body = session_payload(app, &s.user).await?;
    Ok(Reply {
        status: 200,
        body: Some(body),
        headers: vec![("set-cookie", cookie_of(&s.session, ctx))],
    })
}

/// A 302 of the Google callback to `location`, clearing the state cookie, plus the extra cookies.
fn redirect(location: String, ctx: &Ctx, more: &[String]) -> Reply {
    let clear = format!(
        "sm_gstate=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0{}",
        ctx.secure_cookie
    );
    let mut headers = vec![("location", location), ("set-cookie", clear)];
    headers.extend(more.iter().map(|c| ("set-cookie", c.clone())));
    Reply {
        status: 302,
        body: None,
        headers,
    }
}

/// The `/login` redirect of the Google callback (`back(why)`).
fn back(why: &str, ctx: &Ctx) -> Reply {
    let location = if why.is_empty() {
        "/login".to_string()
    } else {
        format!("/login?gerr={why}")
    };
    redirect(location, ctx, &[])
}

/// `/sm_gstate=([^;]+)/.exec(cookie)[1] || ''`: the first `sm_gstate=` (anywhere) with a non-empty value.
fn held_state(cookie: &str) -> String {
    cookie
        .match_indices("sm_gstate=")
        .map(|(i, m)| cookie[i + m.len()..].split(';').next().unwrap_or(""))
        .find(|v| !v.is_empty())
        .unwrap_or("")
        .to_string()
}

fn query<'a>(q: &'a [(String, String)], k: &str) -> Option<&'a str> {
    q.iter().find(|(n, _)| n == k).map(|(_, v)| v.as_str())
}

/// `siteUrl`: `appUrl || APP_URL || 'http://localhost:33033'`.
fn site_url(app: &App) -> &str {
    if app.config.app_url.is_empty() {
        "http://localhost:33033"
    } else {
        &app.config.app_url
    }
}

fn google_start(app: &App, ctx: &Ctx) -> Result<Reply, Fail> {
    if !app.config.google {
        return Err(Fail::Http {
            status: 501,
            message: "Google sign-in is not configured.".into(),
        });
    }
    let state =
        crypto::base64url(&crypto::random_bytes(24).map_err(|e| Fail::Internal(e.to_string()))?);
    let mut u = url::Url::parse("https://accounts.google.com/o/oauth2/v2/auth")
        .map_err(|e| Fail::Internal(e.to_string()))?;
    u.query_pairs_mut()
        .append_pair("client_id", &app.config.google_client_id)
        .append_pair(
            "redirect_uri",
            &format!("{}/api/auth/google/callback", site_url(app)),
        )
        .append_pair("response_type", "code")
        .append_pair("scope", "openid email profile")
        .append_pair("state", &state)
        .append_pair("prompt", "select_account");
    Ok(Reply {
        status: 200,
        body: Some(js::object(vec![("url".into(), json!(u.as_str()))])),
        headers: vec![(
            "set-cookie",
            format!(
                "sm_gstate={state}; HttpOnly; SameSite=Lax; Path=/; Max-Age=600{}",
                ctx.secure_cookie
            ),
        )],
    })
}

async fn google_callback(app: &App, ctx: &Ctx) -> Result<Reply, Fail> {
    let q = &ctx.query;
    let sent = query(q, "state").unwrap_or("");
    let held = held_state(&ctx.cookie);
    if query(q, "error").is_some_and(|e| !e.is_empty()) {
        return Ok(back("", ctx));
    }
    if !app.config.google {
        return Ok(back("config", ctx));
    }
    if sent.is_empty() || sent != held {
        return Ok(back("state", ctx));
    }
    let Some(code) = query(q, "code").filter(|c| !c.is_empty()) else {
        return Ok(back("exchange", ctx));
    };
    let c = &app.config;
    let redirect_uri = format!("{}/api/auth/google/callback", site_url(app));
    let form = google::token_form(
        code,
        &c.google_client_id,
        &c.google_client_secret,
        &redirect_uri,
    );
    let claims = google::exchange(&c.google_token_url, &form).await;
    let Some(claims) =
        claims.filter(|x| google::accepted(x, &c.google_client_id, migrate::now_ms()))
    else {
        return Ok(back("token", ctx));
    };
    let name = claims.get("name").filter(|n| js::truthy(n));
    match app
        .auth
        .sign_in_with_email(&app.db, claims.get("email"), name)
        .await
    {
        Ok(s) => {
            if claims.get("email_verified").and_then(Value::as_bool) == Some(true) {
                reviewlinks::verify(app, &s).await?;
            }
            Ok(redirect("/".into(), ctx, &[cookie_of(&s.session, ctx)]))
        }
        Err(AuthError::Http(..)) => Ok(back("signup", ctx)),
        Err(e) => Err(e.into()),
    }
}

async fn signoff(app: &App, ctx: &Ctx, org: &str) -> Result<Reply, Fail> {
    let u = user(ctx)?.clone();
    let (o, uid) = (auth::num(org), u.id.clone());
    let role = app
        .db
        .call(move |t| auth::Auth::role_in(t, &uid, &o))
        .await?;
    let Some(role) = role else {
        return Err(Fail::Http {
            status: 404,
            message: "Organisation not found.".into(),
        });
    };
    if !auth::APPROVER_ROLES.contains(&role.as_str()) {
        let who = if u.name.is_empty() { &u.email } else { &u.name };
        return Err(Fail::Http {
            status: 403,
            message: format!("{who} may not approve this: only an approver or an owner signs off."),
        });
    }
    let b = &ctx.body;
    let subject = js::trim(&js::string_or_empty(field(b, "subject")?)).to_string();
    if subject.is_empty() {
        return Err(Fail::Http {
            status: 400,
            message: "Name what is signed off.".into(),
        });
    }
    let reference = field(b, "ref")?
        .filter(|r| js::truthy(r))
        .map(|r| format!("signoff:{}", js::string_of(r)));
    let row = AuditRow {
        subject: Some(subject),
        project: auth::audit_text(field(b, "project")?),
        version: auth::audit_text(field(b, "version")?),
        result: None,
        message: auth::audit_text(field(b, "message")?),
        reference,
    };
    let (o, at) = (auth::num(org), migrate::iso_from_ms(migrate::now_ms()));
    let id = app
        .db
        .call(move |t| auth::audit_append(t, &o, &u, "signoff", &row, &at))
        .await?;
    Ok(json_reply(js::object(vec![
        ("ok".into(), json!(true)),
        ("id".into(), json!(id)),
        ("role".into(), json!(role)),
    ])))
}

/// Runs the handler of a ported route; `m` holds the capture groups of its pattern.
pub(crate) async fn answer(app: &App, port: Port, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let (a, db, b) = (&app.auth, &app.db, &ctx.body);
    let g = |i: usize| m.get(i).map_or("", String::as_str);
    Ok(match port {
        Port::Health => json_reply(js::object(vec![
            ("ok".into(), json!(true)),
            ("version".into(), json!(app.build.version)),
            ("commit".into(), json!(app.build.commit)),
        ])),
        Port::AuthConfig => json_reply(js::object(vec![
            ("google".into(), json!(app.config.google)),
            (
                "mail".into(),
                json!(
                    app.config.mail[0]
                        .as_deref()
                        .is_some_and(|p| !p.trim().is_empty())
                ),
            ),
        ])),
        Port::AuthLink => json_reply(a.request_link(db, field(b, "email")?).await?),
        Port::AuthSignin => {
            let s = a.sign_in(db, field(b, "token")?, field(b, "name")?).await?;
            reviewlinks::verify(app, &s).await?;
            signed_in(app, ctx, Ok(s)).await?
        }
        Port::AuthCode => {
            let s = a
                .sign_in_with_code(db, field(b, "email")?, field(b, "code")?, field(b, "name")?)
                .await?;
            reviewlinks::verify(app, &s).await?;
            signed_in(app, ctx, Ok(s)).await?
        }
        Port::GoogleStart => google_start(app, ctx)?,
        Port::GoogleCallback => google_callback(app, ctx).await?,
        Port::PasswordReset => json_reply(a.request_password_reset(db, field(b, "email")?).await?),
        Port::PasswordSet => {
            let s = a
                .reset_password(db, field(b, "token")?, field(b, "password")?)
                .await;
            signed_in(app, ctx, s).await?
        }
        Port::Signup => {
            field(b, "email")?;
            let s = a.sign_up(db, b).await;
            signed_in(app, ctx, s).await?
        }
        Port::Login => {
            let s = a.login(db, field(b, "email")?, field(b, "password")?).await;
            signed_in(app, ctx, s).await?
        }
        Port::Signout => {
            let clear = format!(
                "{COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0{}",
                ctx.secure_cookie
            );
            let out = a.sign_out(db, ctx.session.as_deref().unwrap_or("")).await?;
            Reply {
                status: 200,
                body: Some(out),
                headers: vec![("set-cookie", clear)],
            }
        }
        Port::Me => json_reply(session_payload(app, user(ctx)?).await?),
        Port::Gate => {
            let em = user(ctx)?.email.to_lowercase();
            let admin = a.is_admin(&em);
            let priv_ok = a.is_privileged(&em);
            Reply {
                status: 200,
                body: Some(r#"{"ok":true}"#.into()),
                headers: vec![
                    ("x-solv-admin", if admin { "1" } else { "0" }.into()),
                    ("x-solv-library", if priv_ok { "1" } else { "0" }.into()),
                ],
            }
        }
        Port::OrgCreate => json_reply(a.create_org(db, user(ctx)?, field(b, "name")?).await?),
        Port::Members => json_reply(a.members(db, user(ctx)?, g(1)).await?),
        Port::Invites => json_reply(a.pending_invites(db, user(ctx)?, g(1)).await?),
        Port::Invite => {
            let (e, r) = (field(b, "email")?, field(b, "role")?);
            json_reply(a.invite(db, user(ctx)?, g(1), e, r).await?)
        }
        Port::InviteResend => {
            let e = if js::truthy(b) {
                field(b, "email")?
            } else {
                None
            };
            json_reply(a.resend_invite(db, user(ctx)?, g(1), e).await?)
        }
        Port::SetRole => {
            let r = field(b, "role")?;
            json_reply(a.set_role(db, user(ctx)?, g(1), g(2), r).await?)
        }
        Port::Deactivate => json_reply(
            a.set_member_active(db, user(ctx)?, g(1), g(2), false)
                .await?,
        ),
        Port::Reactivate => json_reply(
            a.set_member_active(db, user(ctx)?, g(1), g(2), true)
                .await?,
        ),
        Port::InviteAccept => {
            json_reply(a.accept_invite(db, user(ctx)?, field(b, "token")?).await?)
        }
        Port::Signoff => signoff(app, ctx, g(1)).await?,
        Port::Export | Port::DeleteUser => crate::account::answer(app, port, ctx, m).await?,
        Port::UsageReport | Port::OpsPage | Port::OpsUsage | Port::OpsCsv => {
            crate::usage::answer(app, port, ctx, m).await?
        }
        Port::AuditList | Port::AuditAdd => crate::audit::answer(app, port, ctx, m).await?,
        p @ (Port::OpsRead
        | Port::SupportGet
        | Port::SupportSet
        | Port::LicenceStatus
        | Port::LicenceCheck
        | Port::ReleaseInfo
        | Port::OpsSecurity) => crate::ops::answer(app, p, ctx, m).await?,
        Port::Records(op) => crate::routes::records::answer(app, op, ctx, m).await?,
        Port::SsoGet
        | Port::SsoSet
        | Port::SsoTest
        | Port::SsoRemove
        | Port::SsoStart
        | Port::SsoCallback => crate::sso::answer(app, port, ctx, m).await?,
        Port::InboundMail | Port::InboundInbox | Port::InboundTake => {
            crate::inbound::answer(app, port, ctx, m).await?
        }
        Port::ConnectorList
        | Port::ConnectorSave
        | Port::ConnectorRemove
        | Port::ExtRuns
        | Port::ExtRunNow
        | Port::TriggerExtensions => crate::connectors::answer(app, port, ctx, m).await?,
        Port::TriggerFire | Port::TriggerList | Port::TriggerTake => {
            crate::triggers::answer(app, port, ctx, m).await?
        }
        Port::V1Schedules
        | Port::V1Schedule
        | Port::V1Alerts
        | Port::V1ChangeSets
        | Port::V1Reports
        | Port::HookList
        | Port::HookAdd
        | Port::HookDelete => crate::publicapi::answer(app, port, ctx, m).await?,
        Port::Folders(op) => crate::routes::folders::answer(app, op, ctx, m).await?,
        Port::Share => crate::routes::share::answer(app, ctx, m).await?,
        Port::ReviewLink(op) => reviewlinks::answer(app, op, ctx, m).await?,
        Port::ClientLink(op) => crate::routes::clientlink::answer(app, op, ctx, m).await?,
        Port::Ext(op) => crate::routes::extensions::answer(app, op, ctx, m).await?,
        Port::Store(op) => crate::routes::publicstore::answer(app, op, ctx, m).await?,
        Port::Tenant(op) => crate::routes::tenanthost::answer(app, op, ctx, m).await?,
        Port::Feedback(op) => crate::feedback::answer(app, op, ctx, m).await?,
        Port::Skills(op) => crate::routes::skills::answer(app, op, ctx, m).await?,
        Port::People(op) => crate::people::answer(app, op, ctx, m).await?,
        Port::SharedAccess(op) => crate::shared_access::answer(app, op, ctx, m).await?,
        p @ (Port::ChatMe
        | Port::ChatMePut
        | Port::ChatModels
        | Port::ChatTurn
        | Port::ChatWallet
        | Port::ChatTopup
        | Port::ChatTopupStatus
        | Port::ChatUsage
        | Port::ChatUsageRuns
        | Port::ChatUsageCsv) => crate::routes::chat::answer(app, p, ctx, m).await?,
        Port::ChatSandboxPayGet => {
            crate::routes::chat::handle_sandbox_pay(app, ctx, "GET", g(1)).await?
        }
        Port::ChatSandboxPayPost => {
            crate::routes::chat::handle_sandbox_pay(app, ctx, "POST", g(1)).await?
        }
        p @ (Port::AiSetupGet
        | Port::AiSetupPut
        | Port::AiSetupTest
        | Port::AiUsage
        | Port::AiChat) => crate::routes::ai::answer(app, p, ctx).await?,
        Port::AiHub(op) => crate::routes::ai::answer_hub(app, op, ctx, m).await?,
        Port::McpClients(op) => crate::routes::mcp::answer_clients(app, op, ctx, m).await?,
        Port::HubChat(op) => crate::routes::chat::answer_hub_chat(app, op, ctx).await?,
        Port::PageAgentStep => crate::routes::pageagent::answer(app, ctx).await?,
        Port::RecreateLink => crate::routes::linksnap::answer(app, ctx).await?,
        Port::ReportsPdf => crate::routes::pdf::answer(app, ctx, m).await?,
        Port::Scripts(op) => crate::routes::scripts::answer(app, op, ctx, m).await?,
        Port::Mcp => crate::routes::mcp::answer(app, ctx, m).await?,
        Port::EngineRun => crate::routes::engine::answer(app, ctx, m).await?,
        Port::Spider(op) => crate::routes::spider::answer(app, op, ctx, m).await?,
        Port::Transport(op) => crate::routes::transport::answer(app, op, ctx, m).await?,
        Port::LocalOnly => crate::routes::localonly::answer()?,
        p @ (Port::PlanGet
        | Port::PlanImport
        | Port::PlanToggle
        | Port::PlanPreview
        | Port::AdminPlans
        | Port::AdminPlanSet) => crate::plans::answer(app, p, ctx, m).await?,
        p @ (Port::BillingQuote
        | Port::BillingGet
        | Port::BillingCheckout
        | Port::BillingCancel
        | Port::BillingResume
        | Port::BillingWebhook) => crate::billing::answer(app, p, ctx, m).await?,
        p @ (Port::Comments
        | Port::CommentAdd
        | Port::CommentRemove
        | Port::Feed
        | Port::AccessRequests
        | Port::AccessRequest
        | Port::AccessDecide
        | Port::Presence
        | Port::Heartbeat
        | Port::Stream) => crate::collab::answer(app, p, ctx, m).await?,
        p @ (Port::ChallengeList | Port::ChallengeBoard | Port::ChallengeSubmit) => {
            crate::challenge::answer(app, p, ctx, m).await?
        }
        p @ (Port::CmMe
        | Port::CmChannels
        | Port::CmPosts
        | Port::CmPostAdd
        | Port::CmPost
        | Port::CmPostEdit
        | Port::CmComment
        | Port::CmReact
        | Port::CmAccept
        | Port::CmStatus
        | Port::CmSubs
        | Port::CmSubscribe
        | Port::CmUnsubscribe
        | Port::CmReport
        | Port::CmNotes
        | Port::CmNotesRead
        | Port::CmModReports
        | Port::CmModPost
        | Port::CmModComment
        | Port::CmResolve
        | Port::CmAudit
        | Port::CmSync
        | Port::CmReleaseNotesSync
        | Port::CmTestIt
        | Port::CmTestItSet) => crate::community::answer(app, p, ctx, m).await?,
        Port::SlvWorkspace(op) => crate::routes::slv_workspace::answer(app, op, ctx, m).await?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn held_state_like_the_regex() {
        assert_eq!(held_state("a=1; sm_gstate=xyz; b=2"), "xyz");
        assert_eq!(held_state("sm_gstate=; xsm_gstate=k"), "k");
        assert_eq!(held_state("other=1"), "");
    }
}
