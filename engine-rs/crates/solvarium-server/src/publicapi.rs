//! `server/publicApi.mjs` (INT-003): the read-only `/api/v1` routes (schedules, one version, its alerts, accepted change sets,
//! exported reports) for a session or a personal API token (`principalOf` of scripts.mjs), the owner's webhooks (GET / POST /
//! DELETE), and `webhooks.around`: a `PUT .../records/version/:id` or a `POST .../audit` of an organisation with webhooks delivers
//! `schedule.saved`, `alert.raised`, `change_set.accepted`, `report.exported`. A delivery is one POST signed with the webhook's
//! secret (`x-schedmate-signature: sha256=<HMAC-SHA256 hex>`), redirects not followed, 5 s; a host that resolves to a private or
//! loopback address gets nothing (`refused`); no answer, 429 or 5xx is tried again after 2 s, 10 s and 60 s; the last status goes
//! to `webhooks.last_status`. Deliveries run after the answer and never change it. [`test_net`] is Node's `lookup` / `fetchImpl` /
//! `retryMs` options (tests only).

use crate::account::{E, R, refuse, text};
use crate::auth::{Auth, User};
use crate::db::{Db, Row, SqlValue, Tx};
use crate::jsvalue::{self, JsValue};
use crate::outbound::{self, Policy};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::routes::Port;
use crate::routes::records::{self as rec, Caller, Oops};
use crate::triggers::{ok, user_of};
use crate::{auth, crypto, js, migrate};
use ring::hmac;
use std::net::IpAddr;
use std::sync::OnceLock;
use std::time::Duration;

/// `EVENTS`
pub const EVENTS: [&str; 4] = [
    "schedule.saved",
    "alert.raised",
    "change_set.accepted",
    "report.exported",
];
const MAX_HOOKS: i64 = 10;
const MAX_URL: usize = 500;
/// `RETRY_MS`
pub const RETRY_MS: [u64; 3] = [2000, 10000, 60000];

/// Node's `lookup`, `fetchImpl` (a URL rewrite) and `retryMs` options of `createPublicApi`, for tests.
#[derive(Clone)]
pub struct TestNet {
    /// `lookup(host)`: the addresses, `None` = the lookup failed
    pub resolve: fn(&str) -> Option<Vec<IpAddr>>,
    /// `(from, to)`: a hook URL that starts with `from` is fetched from `to` instead
    pub rewrite: (String, String),
    /// the waits between tries
    pub retry_ms: [u64; 3],
}

static NET: OnceLock<TestNet> = OnceLock::new();

/// Sets the test network once per process (tests only; the server never calls it).
pub fn test_net(n: TestNet) {
    let _ = NET.set(n);
}

impl From<Oops> for E {
    fn from(o: Oops) -> Self {
        match o {
            Oops::Http(s, m, _) => E::Http(s, m),
            Oops::Internal(m) => E::Other(m),
        }
    }
}

/// `parse(d)` of publicApi.mjs: strings parsed until they are not strings; an object or array, else `None`.
fn deep(v: Option<&JsValue>) -> Option<JsValue> {
    let mut d = v?.clone();
    while let JsValue::Str(s) = &d {
        d = jsvalue::parse(s).ok()?;
    }
    matches!(d, JsValue::Obj(_) | JsValue::Arr(_)).then_some(d)
}

fn deep_text(s: &str) -> Option<JsValue> {
    deep(Some(&JsValue::Str(s.to_string())))
}

/// `projectIn(data)`: the project object of a version record.
fn project_in(data: Option<&JsValue>) -> Option<JsValue> {
    let p = deep(data)?;
    deep(p.get("project"))
}

/// `x.k` where `x` may be `null` (a TypeError, 500).
fn prop<'a>(x: &'a JsValue, k: &str) -> R<Option<&'a JsValue>> {
    x.prop(k).map_err(E::Other)
}

/// `{ a: x.b, ... }` with the undefined ones left out, as JSON.stringify does.
fn pick(x: &JsValue, keys: &[(&str, &str)]) -> R<JsValue> {
    let mut o = vec![];
    for (to, from) in keys {
        if let Some(v) = prop(x, from)? {
            o.push(((*to).to_string(), v.clone()));
        }
    }
    Ok(JsValue::Obj(o))
}

/// `alertsOf(project)`
fn alerts_of(project: Option<&JsValue>) -> Vec<JsValue> {
    let step =
        |x: Option<&JsValue>, k: &str| x.filter(|v| v.truthy()).and_then(|v| v.get(k)).cloned();
    match step(
        step(step(project, "ext").as_ref(), "F76").as_ref(),
        "alerts",
    ) {
        Some(JsValue::Arr(a)) => a,
        _ => vec![],
    }
}

fn alert_out(a: &JsValue) -> R<JsValue> {
    pick(
        a,
        &[
            ("id", "id"),
            ("title", "title"),
            ("text", "text"),
            ("status", "status"),
            ("source", "source"),
            ("from", "from"),
            ("createdAt", "createdAt"),
            ("line", "line"),
        ],
    )
}

fn record(t: &Tx<'_>, org: &SqlValue, kind: &str, id: &str) -> R<Option<Row>> {
    Ok(t.get(
        "SELECT * FROM records WHERE account_id = ? AND kind = ? AND id = ?",
        &[org.clone(), text(kind), text(id)],
    )?)
}

/// `projects(org)`: the library rows of the index that have cutoffs.
fn projects(t: &Tx<'_>, org: &SqlValue) -> R<Vec<JsValue>> {
    let idx = record(t, org, "project", "index")?.and_then(|r| deep_text(&r.text("data")));
    let list = match idx.as_ref().and_then(|i| i.get("projects")) {
        None => return Ok(vec![]),
        Some(v) if !v.truthy() => return Ok(vec![]),
        Some(JsValue::Arr(a)) => a.clone(),
        Some(_) => {
            return Err(E::Other(
                "TypeError: (intermediate value).filter is not a function".into(),
            ));
        }
    };
    Ok(list
        .into_iter()
        .filter(|p| {
            p.truthy()
                && !p.get("kind").is_some_and(|k| k.is_str("catalog"))
                && p.get("cutoffs").and_then(JsValue::as_arr).is_some()
        })
        .collect())
}

fn cutoffs(p: &JsValue) -> &[JsValue] {
    p.get("cutoffs")
        .and_then(JsValue::as_arr)
        .map_or(&[], Vec::as_slice)
}

/// `projectOf(org, vid)`: `{ id, code, name }` of the project whose cutoffs hold the version.
fn project_of(t: &Tx<'_>, org: &SqlValue, vid: &str) -> R<Option<JsValue>> {
    for p in projects(t, org)? {
        for c in cutoffs(&p) {
            if rec::str_of(prop(c, "id")?) == vid {
                return Ok(Some(pick(
                    &p,
                    &[("id", "id"), ("code", "code"), ("name", "name")],
                )?));
            }
        }
    }
    Ok(None)
}

/// `bearer(req)`: `/^Bearer\s+(\S+)/`.
fn bearer(ctx: &Ctx) -> Option<String> {
    let h = ctx.header("authorization")?;
    let rest = h.strip_prefix("Bearer")?;
    let after = rest.trim_start_matches(js::is_space);
    let token: String = after.chars().take_while(|c| !js::is_space(*c)).collect();
    (after.len() < rest.len() && !token.is_empty()).then_some(token)
}

/// `principalOf(db, auth)(req, org)`: the session's user, else the owner of a personal API token of this organisation.
async fn principal(app: &App, ctx: &Ctx, org: &str) -> R<User> {
    if let Some(u) = app.auth.user_for(&app.db, ctx.session.as_deref()).await? {
        return Ok(u);
    }
    let Some(b) = bearer(ctx) else {
        return refuse(401, "Sign in first, or send a personal API token.");
    };
    let (h, org) = (crypto::sha256_hex(&b), org.to_string());
    app.db
        .call(move |t| {
            let Some(tk) = t.get(
                "SELECT * FROM api_tokens WHERE token_hash = ? AND revoked_at IS NULL",
                &[text(&h)],
            )?
            else {
                return refuse(401, "Sign in first, or send a personal API token.");
            };
            if tk
                .get("account_id")
                .map_or_else(String::new, |v| JsValue::sql(v).string())
                != org
            {
                return refuse(404, "Not found."); // a token belongs to one organisation
            }
            match t.get(
                "SELECT * FROM users WHERE id = ?",
                &[tk.get("user_id").cloned().unwrap_or(SqlValue::Null)],
            )? {
                Some(u) => Ok(User::of(&u)),
                None => refuse(401, "The token owner is gone."),
            }
        })
        .await
}

/// `reader(req, org)`: the caller, its organisation and the projects it may open.
fn reader(
    t: &Tx<'_>,
    app_admin: bool,
    user: &User,
    org: &str,
    clock: fn() -> i64,
) -> R<rec::Scope> {
    let o = auth::num(org);
    let Some(role) = Auth::role_in(t, &user.id, &o)? else {
        return refuse(404, "Not found.");
    };
    let c = Caller {
        user: user.clone(),
        org: org.to_string(),
        admin: app_admin,
        clock,
    };
    Ok(rec::scope(t, &c, &role)?)
}

fn schedules(t: &Tx<'_>, sc: &rec::Scope, org: &SqlValue) -> R<String> {
    let mut out = vec![];
    for p in projects(t, org)?.iter().filter(|p| sc.can(p)) {
        let mut versions = vec![];
        for c in cutoffs(p) {
            versions.push(pick(
                c,
                &[
                    ("id", "id"),
                    ("label", "label"),
                    ("date", "cutoff_date"),
                    ("activities", "activity_count"),
                ],
            )?);
        }
        let JsValue::Obj(mut o) = pick(p, &[("id", "id"), ("code", "code"), ("name", "name")])?
        else {
            continue;
        };
        o.push((
            "archived".into(),
            JsValue::Bool(p.get("archived_at").is_some_and(JsValue::truthy)),
        ));
        o.push(("versions".into(), JsValue::Arr(versions)));
        out.push(JsValue::Obj(o));
    }
    Ok(JsValue::Obj(vec![("schedules".into(), JsValue::Arr(out))]).stringify())
}

/// `version({ org, sc }, id)`: the record, its project and start date; 404 when missing or hidden.
fn version(t: &Tx<'_>, sc: &rec::Scope, org: &SqlValue, id: &str) -> R<(Row, JsValue, JsValue)> {
    let r = record(t, org, "version", id)?;
    let project = r
        .as_ref()
        .and_then(|r| project_in(Some(&JsValue::Str(r.text("data")))));
    let (Some(r), Some(project)) = (r, project) else {
        return refuse(404, "Not found.");
    };
    if !sc.can_cut(id)? {
        return refuse(404, "Not found.");
    }
    let start = deep_text(&r.text("data"))
        .and_then(|d| d.get("startDate").cloned())
        .filter(JsValue::truthy)
        .unwrap_or(JsValue::Null);
    Ok((r, project, start))
}

fn schedule(t: &Tx<'_>, sc: &rec::Scope, org: &SqlValue, id: &str) -> R<String> {
    let (r, project, start) = version(t, sc, org, id)?;
    let col = |k: &str| r.get(k).map_or(JsValue::Null, JsValue::sql);
    let list = |k: &str| {
        project
            .get(k)
            .filter(|v| v.truthy())
            .cloned()
            .unwrap_or(JsValue::Arr(vec![]))
    };
    let mut o = vec![
        ("id".to_string(), col("id")),
        ("updatedAt".to_string(), col("updated_at")),
        (
            "project".to_string(),
            project_of(t, org, id)?.unwrap_or(JsValue::Null),
        ),
    ];
    if let Some(n) = project.get("name") {
        o.push(("name".into(), n.clone()));
    }
    o.push(("startDate".into(), start));
    o.push(("activities".into(), list("activities")));
    o.push(("resources".into(), list("resources")));
    Ok(JsValue::Obj(o).stringify())
}

fn alerts(t: &Tx<'_>, sc: &rec::Scope, org: &SqlValue, id: &str) -> R<String> {
    let (_, project, _) = version(t, sc, org, id)?;
    let list = alerts_of(Some(&project))
        .iter()
        .map(alert_out)
        .collect::<R<Vec<_>>>()?;
    Ok(JsValue::Obj(vec![("alerts".into(), JsValue::Arr(list))]).stringify())
}

fn audited(
    t: &Tx<'_>,
    org: &SqlValue,
    action: &str,
    q: &[(String, String)],
    key: &str,
) -> R<String> {
    let get = |k: &str| q.iter().find(|(n, _)| n == k).map(|(_, v)| v.as_str());
    let n = crate::audit::parse_int(get("limit").unwrap_or(""))
        .filter(|n| *n != 0.0)
        .unwrap_or(200.0)
        .clamp(1.0, 1000.0);
    let since = get("since").map_or(0.0, js::number_of_str);
    let since = if since.is_nan() { 0.0 } else { since };
    let mut rows = t.all(
        "SELECT * FROM audit_log WHERE account_id = ? AND action = ? AND id > ? ORDER BY id DESC LIMIT ?",
        &[org.clone(), text(action), SqlValue::number(since), SqlValue::number(n)],
    )?;
    rows.reverse();
    let rows = rows.iter().map(crate::audit::out).collect::<R<Vec<_>>>()?;
    Ok(JsValue::Obj(vec![(key.into(), JsValue::Arr(rows))]).stringify())
}

fn owner(t: &Tx<'_>, user: &User, org: &SqlValue) -> R<()> {
    match Auth::role_in(t, &user.id, org)?.as_deref() {
        None => refuse(404, "Not found."),
        Some("owner") => Ok(()),
        Some(_) => refuse(403, "Only an owner can change the webhooks."),
    }
}

fn hook_out(h: &Row) -> JsValue {
    let col = |k: &str| h.get(k).map_or(JsValue::Null, JsValue::sql);
    JsValue::Obj(vec![
        ("id".into(), col("id")),
        ("url".into(), col("url")),
        (
            "events".into(),
            JsValue::Arr(
                h.text("events")
                    .split(',')
                    .map(|e| JsValue::Str(e.into()))
                    .collect(),
            ),
        ),
        ("createdAt".into(), col("created_at")),
        ("lastStatus".into(), col("last_status")),
        ("lastAt".into(), col("last_at")),
    ])
}

fn events_json() -> JsValue {
    JsValue::Arr(EVENTS.iter().map(|e| JsValue::Str((*e).into())).collect())
}

/// `isPrivate(ip)` of publicApi.mjs (its own BlockList): not an IP, or inside one of the blocked ranges.
pub fn is_private(host: &str) -> bool {
    let Ok(ip) = host.parse::<IpAddr>() else {
        return true;
    };
    let v4 = |a: std::net::Ipv4Addr| {
        let [p, q, ..] = a.octets();
        p == 0
            || p == 10
            || (p == 100 && (64..128).contains(&q))
            || p == 127
            || (p == 169 && q == 254)
            || (p == 172 && (16..32).contains(&q))
            || (p == 192 && q == 168)
            || p >= 224
    };
    match ip {
        IpAddr::V4(a) => v4(a),
        IpAddr::V6(a) => {
            if let Some(m) = a.to_ipv4_mapped() {
                return v4(m);
            }
            let s = a.segments();
            (s[..7].iter().all(|x| *x == 0) && s[7] <= 1)
                || (s[0] == 0x64 && s[1] == 0xff9b && s[2..6].iter().all(|x| *x == 0))
                || (s[0] & 0xfe00) == 0xfc00
                || (s[0] & 0xffc0) == 0xfe80
                || (s[0] & 0xff00) == 0xff00
        }
    }
}

/// `hostOf(url)`: the hostname without IPv6 brackets.
fn host_of(u: &url::Url) -> String {
    u.host_str()
        .unwrap_or("")
        .trim_start_matches('[')
        .trim_end_matches(']')
        .to_string()
}

/// `hookUrl(s)`: the href of an https URL on a public host, else 400.
fn hook_url(s: &str) -> R<String> {
    let bad = || {
        refuse(
            400,
            "A webhook URL must be https://, on a public host, without a user name or password.",
        )
    };
    let Ok(u) = url::Url::parse(s) else {
        return bad();
    };
    let host = host_of(&u).to_ascii_lowercase();
    let local = host == "localhost"
        || host.ends_with(".localhost")
        || host.ends_with(".local")
        || host.ends_with(".internal");
    if u.scheme() != "https"
        || !u.username().is_empty()
        || u.password().is_some()
        || js::utf16_len(u.as_str()) > MAX_URL
        || local
        || (host.parse::<IpAddr>().is_ok() && is_private(&host))
    {
        return bad();
    }
    Ok(u.as_str().to_string())
}

fn add_hook(t: &Tx<'_>, user: &User, org: &SqlValue, body: &JsValue, now: i64) -> R<String> {
    owner(t, user, org)?;
    // `hookUrl(body && body.url)`: a falsy body is itself the argument
    let b = body.truthy().then_some(body);
    let url = hook_url(&match b {
        Some(b) => jsvalue::to_js_string(b.get("url")),
        None => jsvalue::to_js_string(Some(body)),
    })?;
    let events = match b
        .and_then(|b| b.get("events"))
        .filter(|e| **e != JsValue::Null)
    {
        Some(e) => e.clone(),
        None => events_json(),
    };
    let list = match &events {
        JsValue::Arr(a)
            if !a.is_empty() && a.iter().all(|e| EVENTS.iter().any(|x| e.is_str(x))) =>
        {
            a
        }
        _ => {
            return refuse(
                400,
                &format!("Events must be one or more of: {}.", EVENTS.join(", ")),
            );
        }
    };
    let n = t
        .get(
            "SELECT COUNT(*) AS n FROM webhooks WHERE account_id = ?",
            std::slice::from_ref(org),
        )?
        .and_then(|r| r.get("n").and_then(SqlValue::as_i64))
        .unwrap_or(0);
    if n >= MAX_HOOKS {
        return refuse(
            400,
            &format!("At most {MAX_HOOKS} webhooks per organisation."),
        );
    }
    let secret = format!(
        "whsec_{}",
        crypto::hex(&crypto::random_bytes(24).map_err(|e| E::Other(e.to_string()))?)
    );
    let mut uniq: Vec<String> = vec![];
    for e in list {
        let e = e.string();
        if !uniq.contains(&e) {
            uniq.push(e);
        }
    }
    let r = t.get(
        "INSERT INTO webhooks (account_id, url, events, secret, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
        &[org.clone(), text(&url), text(&uniq.join(",")), text(&secret), text(&user.id), text(&migrate::iso_from_ms(now))],
    )?;
    let id = r
        .and_then(|r| r.get("id").and_then(SqlValue::as_i64))
        .unwrap_or(0);
    Ok(JsValue::Obj(vec![
        ("id".into(), JsValue::Num(id as f64)),
        ("url".into(), JsValue::Str(url)),
        ("secret".into(), JsValue::Str(secret)),
        (
            "note".into(),
            JsValue::Str("The signing secret is shown once.".into()),
        ),
    ])
    .stringify())
}

/// The /api/v1 and webhook routes.
pub(crate) async fn answer(app: &App, port: Port, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let g = |i: usize| m.get(i).cloned().unwrap_or_default();
    let now = (app.clock)();
    let org = auth::num(&g(1));
    let body = match port {
        Port::HookList | Port::HookAdd | Port::HookDelete => {
            let u = user_of(ctx)?;
            match port {
                Port::HookList => {
                    app.db
                        .call(move |t| {
                            owner(t, &u, &org)?;
                            let rows = t.all(
                                "SELECT * FROM webhooks WHERE account_id = ? ORDER BY id",
                                std::slice::from_ref(&org),
                            )?;
                            let list = JsValue::Arr(rows.iter().map(hook_out).collect());
                            Ok::<_, E>(
                                JsValue::Obj(vec![
                                    ("events".into(), events_json()),
                                    ("webhooks".into(), list),
                                ])
                                .stringify(),
                            )
                        })
                        .await?
                }
                Port::HookAdd => {
                    let b = if ctx.raw_body.is_empty() {
                        JsValue::Obj(vec![])
                    } else {
                        jsvalue::parse(&ctx.raw_body).map_err(|e| Fail::Internal(e.to_string()))?
                    };
                    app.db.call(move |t| add_hook(t, &u, &org, &b, now)).await?
                }
                _ => {
                    let id = SqlValue::number(js::number_of_str(&g(2)));
                    app.db
                        .call(move |t| {
                            owner(t, &u, &org)?;
                            let r = t.run(
                                "DELETE FROM webhooks WHERE id = ? AND account_id = ?",
                                &[id, org.clone()],
                            )?;
                            if r.changes == 0 {
                                return refuse(404, "Not found.");
                            }
                            Ok(r#"{"deleted":true}"#.to_string())
                        })
                        .await?
                }
            }
        }
        _ => {
            let user = principal(app, ctx, &g(1)).await?;
            let admin = app.auth.is_admin(&user.email.to_lowercase());
            let (clock, raw, id, q) = (app.clock, g(1), g(2), ctx.query.clone());
            app.db
                .call(move |t| {
                    let sc = reader(t, admin, &user, &raw, clock)?;
                    match port {
                        Port::V1Schedules => schedules(t, &sc, &org),
                        Port::V1Schedule => schedule(t, &sc, &org, &id),
                        Port::V1Alerts => alerts(t, &sc, &org, &id),
                        Port::V1ChangeSets => audited(t, &org, "accept", &q, "changeSets"),
                        _ => audited(t, &org, "export", &q, "reports"),
                    }
                })
                .await?
        }
    };
    Ok(ok(body))
}

// ---- webhooks.around and the deliveries

/// What `around` read before the route ran.
pub(crate) struct Before {
    org: SqlValue,
    hooks: Vec<Row>,
    version: Option<(String, Vec<String>)>,
    last: i64,
}

fn digits_then<'a>(path: &'a str, tail: &str) -> Option<(&'a str, &'a str)> {
    let rest = path.strip_prefix("/api/orgs/")?;
    let d = rest.bytes().take_while(u8::is_ascii_digit).count();
    (d > 0)
        .then(|| (&rest[..d], &rest[d..]))
        .filter(|(_, r)| r.starts_with(tail))
}

/// `webhooks.around`, the part before `run()`: `None` when the request delivers nothing.
pub(crate) async fn before(app: &App, method: &str, path: &str) -> Result<Option<Before>, Fail> {
    let ver = (method == "PUT")
        .then(|| digits_then(path, "/records/version/"))
        .flatten()
        .map(|(o, r)| (o.to_string(), r["/records/version/".len()..].to_string()))
        .filter(|(_, id)| {
            !id.is_empty()
                && id
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'.' | b':' | b'-'))
        });
    let aud = (method == "POST")
        .then(|| digits_then(path, "/audit"))
        .flatten()
        .filter(|(_, r)| *r == "/audit")
        .map(|(o, _)| o.to_string());
    let Some(org) = ver.as_ref().map(|v| v.0.clone()).or(aud) else {
        return Ok(None);
    };
    let o = SqlValue::number(js::number_of_str(&org));
    let vid = ver.map(|v| v.1);
    let b = app
        .db
        .call(move |t| {
            let hooks = t.all(
                "SELECT * FROM webhooks WHERE account_id = ? ORDER BY id",
                std::slice::from_ref(&o),
            )?;
            if hooks.is_empty() {
                return Ok::<_, E>(None);
            }
            let version = match vid {
                Some(id) => {
                    let data = record(t, &o, "version", &id)?.map(|r| JsValue::Str(r.text("data")));
                    let mut had = vec![];
                    for a in alerts_of(project_in(data.as_ref()).as_ref()) {
                        had.push(rec::str_of(prop(&a, "id")?));
                    }
                    Some((id, had))
                }
                None => None,
            };
            let last = if version.is_none() {
                t.get(
                    "SELECT MAX(id) AS n FROM audit_log WHERE account_id = ?",
                    std::slice::from_ref(&o),
                )?
                .and_then(|r| r.get("n").and_then(SqlValue::as_i64))
                .unwrap_or(0)
            } else {
                0
            };
            Ok(Some(Before {
                org: o,
                hooks,
                version,
                last,
            }))
        })
        .await?;
    Ok(b)
}

/// `webhooks.around`, the part after a successful `run()`: the events, delivered in the background. Errors are logged.
pub(crate) async fn after(app: &App, b: Before, raw_body: &str) {
    let body = jsvalue::parse(raw_body).unwrap_or(JsValue::Null);
    let Before {
        org,
        hooks,
        version,
        last,
    } = b;
    let o = org.clone();
    let events = app
        .db
        .call(move |t| {
            let mut out: Vec<(&'static str, JsValue)> = vec![];
            if let Some((id, had)) = version {
                let code = project_of(t, &o, &id)?.and_then(|p| p.get("code").cloned()).filter(JsValue::truthy).unwrap_or(JsValue::Null);
                out.push(("schedule.saved", JsValue::Obj(vec![("id".into(), JsValue::Str(id.clone())), ("project".into(), code)])));
                let data = body.truthy().then(|| body.get("data").cloned()).flatten();
                let mut fresh = vec![];
                for a in alerts_of(project_in(data.as_ref()).as_ref()) {
                    if !had.contains(&rec::str_of(prop(&a, "id")?)) {
                        fresh.push(alert_out(&a)?);
                    }
                }
                if !fresh.is_empty() {
                    out.push(("alert.raised", JsValue::Obj(vec![("schedule".into(), JsValue::Str(id)), ("alerts".into(), JsValue::Arr(fresh))])));
                }
            } else {
                // the rows this request stored (a row sent again with the same ref is not stored, so not delivered twice)
                for r in t.all(
                    "SELECT * FROM audit_log WHERE account_id = ? AND id > ? AND action IN ('accept', 'export') ORDER BY id",
                    &[o.clone(), SqlValue::Integer(last)],
                )? {
                    let ev = if r.text("action") == "accept" { "change_set.accepted" } else { "report.exported" };
                    out.push((ev, crate::audit::out(&r)?));
                }
            }
            Ok::<_, E>(out)
        })
        .await;
    match events {
        Ok(list) => {
            for (event, data) in list {
                emit(app, &hooks, event, &data);
            }
        }
        Err(e) => eprintln!("{e:?}"),
    }
}

/// `emit(hooks, event, data)`: one background delivery per hook that takes the event.
fn emit(app: &App, hooks: &[Row], event: &'static str, data: &JsValue) {
    for h in hooks
        .iter()
        .filter(|h| h.text("events").split(',').any(|e| e == event))
    {
        let (db, clock, h, data) = (app.db.clone(), app.clock, h.clone(), data.clone());
        tokio::spawn(async move {
            if let Err(e) = deliver(&db, clock, &h, event, &data).await {
                eprintln!("{e:?}");
            }
        });
    }
}

/// The signature header value: `sha256=` and the HMAC-SHA256 of the body with the webhook's secret, hex.
pub fn signature(secret: &str, body: &str) -> String {
    let k = hmac::Key::new(hmac::HMAC_SHA256, secret.as_bytes());
    format!(
        "sha256={}",
        crypto::hex(hmac::sign(&k, body.as_bytes()).as_ref())
    )
}

async fn lookup(host: &str) -> Option<Vec<IpAddr>> {
    if let Some(n) = NET.get() {
        return (n.resolve)(host);
    }
    tokio::net::lookup_host((host, 0))
        .await
        .ok()
        .map(|a| a.map(|x| x.ip()).collect())
}

/// One try: the status as text, `refused` for a private host, `failed` when there is no answer.
async fn attempt(url: &str, body: &str, event: &str, secret: &str) -> String {
    let Ok(u) = url::Url::parse(url) else {
        return "failed".into();
    };
    let host = host_of(&u);
    let addrs = if host.parse::<IpAddr>().is_ok() {
        Some(vec![])
    } else {
        lookup(&host).await
    };
    let Some(addrs) = addrs else {
        return "failed".into();
    };
    let private = if host.parse::<IpAddr>().is_ok() {
        is_private(&host)
    } else {
        addrs.is_empty() || addrs.iter().any(|a| is_private(&a.to_string()))
    };
    if private {
        return "refused".into();
    }
    let target = match NET.get() {
        Some(TestNet {
            rewrite: (from, to),
            ..
        }) if url.starts_with(from.as_str()) => format!("{to}{}", &url[from.len()..]),
        _ => url.to_string(),
    };
    let sig = signature(secret, body);
    let headers = [
        ("content-type", "application/json"),
        ("x-schedmate-event", event),
        ("x-schedmate-signature", sig.as_str()),
    ];
    let policy = Policy {
        follow: false,
        ..Policy::fetch()
    }
    .within(Duration::from_secs(5));
    match outbound::send(
        "POST",
        &target,
        &headers,
        Some(body.as_bytes().to_vec()),
        &policy,
    )
    .await
    {
        Ok(a) => a.status.to_string(),
        Err(_) => "failed".into(),
    }
}

/// Tried again: no answer, 429 or 5xx.
pub fn retried(status: &str) -> bool {
    status == "failed"
        || status == "429"
        || (status.len() == 3
            && status.starts_with('5')
            && status.bytes().all(|b| b.is_ascii_digit()))
}

/// `deliver(h, event, data)`: the tries, then `webhooks.last_status` / `last_at`.
pub async fn deliver(
    db: &Db,
    clock: fn() -> i64,
    h: &Row,
    event: &str,
    data: &JsValue,
) -> Result<String, E> {
    let org = h.get("account_id").map_or(JsValue::Null, JsValue::sql);
    let body = JsValue::Obj(vec![
        ("event".into(), JsValue::Str(event.into())),
        ("org".into(), org),
        ("at".into(), JsValue::Str(migrate::iso_from_ms(clock()))),
        ("data".into(), data.clone()),
    ])
    .stringify();
    let waits = NET.get().map_or(RETRY_MS, |n| n.retry_ms);
    let mut status;
    let mut i = 0;
    loop {
        status = attempt(&h.text("url"), &body, event, &h.text("secret")).await;
        if !retried(&status) || i >= waits.len() {
            break;
        }
        tokio::time::sleep(Duration::from_millis(waits[i])).await;
        i += 1;
    }
    let (s, id, at) = (
        status.clone(),
        h.get("id").cloned().unwrap_or(SqlValue::Null),
        migrate::iso_from_ms(clock()),
    );
    db.call(move |t| {
        t.run(
            "UPDATE webhooks SET last_status = ?, last_at = ? WHERE id = ?",
            &[text(&s), text(&at), id],
        )?;
        Ok::<(), E>(())
    })
    .await?;
    Ok(status)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn private_like_the_blocklist() {
        for p in [
            "127.0.0.1",
            "10.1.2.3",
            "100.64.0.1",
            "172.31.0.1",
            "192.168.1.1",
            "169.254.1.1",
            "0.0.0.0",
            "224.0.0.1",
            "::1",
            "::",
            "fd00::1",
            "fe80::1",
            "ff02::1",
            "64:ff9b::1",
            "::ffff:127.0.0.1",
            "nope",
        ] {
            assert!(is_private(p), "{p}");
        }
        for p in [
            "93.184.216.34",
            "100.128.0.1",
            "2001:db8::1",
            "::2",
            "::ffff:8.8.8.8",
        ] {
            assert!(!is_private(p), "{p}");
        }
        assert!(hook_url("https://hooks.example.com/x").is_ok());
        for bad in [
            "http://hooks.example.com/",
            "https://u:p@hooks.example.com/",
            "https://127.0.0.1/",
            "https://a.local/",
            "https://[::1]/",
            "null",
        ] {
            assert!(hook_url(bad).is_err(), "{bad}");
        }
        assert!(
            retried("failed")
                && retried("503")
                && retried("429")
                && !retried("404")
                && !retried("refused")
                && !retried("200")
        );
        assert_eq!(
            signature("whsec_x", "{}"),
            "sha256=3b099d0eddf3b9c6f3a6aa28a95120c7f1f1c054121f2f85d5738f1344748b3b"
        );
    }
}
