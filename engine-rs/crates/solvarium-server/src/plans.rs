//! Slice 4, plans: port of the F46 plan rules of `app/src/analysis/reports/plan.js` (`planStatus`, `decide`, the Monday 00:00
//! archive reset in the account time zone, `fmtDmy`) and of `server/plans.mjs` (import gate, archive / un-archive, read-only
//! refresh after every change, `applyPlan`, the plan preview of owner e-mails, the admin tier editor, the 402 refusals with
//! `entitlement_<code>`, every decision in `plan_audit`). Same SQL, same order, same sentences. Time zones: the IANA database
//! bundled in jiff (Node uses ICU's); an unknown zone is UTC, as `zoneOf`. Limits are `Lim::Inf` where Node has `Infinity`
//! (NULL columns): JSON `null`, text `Infinity`.

use crate::auth::User;
use crate::db::{Db, DbError, Row, SqlValue, Tx};
use crate::js;
use crate::pipeline::{App, Ctx, Fail, Reply};
use serde_json::Value;

/// A plan limit: a whole number, or unlimited (`Infinity`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Lim {
    /// a number
    Fin(i64),
    /// `Infinity` (a NULL column)
    Inf,
}

impl Lim {
    fn of(v: Option<&SqlValue>) -> Lim {
        v.and_then(SqlValue::as_i64).map_or(Lim::Inf, Lim::Fin)
    }
    /// `JSON.stringify`: the number, or `null` for Infinity.
    pub fn json(self) -> String {
        match self {
            Lim::Fin(n) => n.to_string(),
            Lim::Inf => "null".into(),
        }
    }
    /// `String(n)`
    pub fn text(self) -> String {
        match self {
            Lim::Fin(n) => n.to_string(),
            Lim::Inf => "Infinity".into(),
        }
    }
    /// `Math.max(0, self - n)`
    fn left(self, n: i64) -> Lim {
        match self {
            Lim::Fin(x) => Lim::Fin((x - n).max(0)),
            Lim::Inf => Lim::Inf,
        }
    }
    fn gt0(self) -> bool {
        self != Lim::Fin(0)
    }
}

/// `{ tier, activeLimit, archivesPerWeek }` of an account.
#[derive(Debug, Clone)]
pub struct Plan {
    /// plans.tier
    pub tier: String,
    /// active projects
    pub active_limit: Lim,
    /// archives per calendar week
    pub archives_per_week: Lim,
}

/// A project row in the shape `decide()` reads.
#[derive(Debug, Clone)]
pub struct Project {
    id: i64,
    name: String,
    archived_at: Option<String>,
    read_only: bool,
    schedmate_id: Option<String>,
    short: Value,
    db: Value,
}

/// An archive event `{ at, id }`.
#[derive(Debug, Clone)]
struct Event {
    at: String,
    id: Option<i64>,
}

// ---- time: the wall clock of an instant in a zone (Intl.DateTimeFormat), Monday 00:00, dd/mm/yyyy

struct Wall {
    y: i64,
    mo: i64,
    d: i64,
    h: i64,
    mi: i64,
    s: i64,
    dow: i64,
}

fn zone(tz: &str) -> jiff::tz::TimeZone {
    jiff::tz::TimeZone::get(tz).unwrap_or(jiff::tz::TimeZone::UTC)
}

fn wall(ms: i64, tz: &jiff::tz::TimeZone) -> Wall {
    let z = jiff::Timestamp::from_millisecond(ms)
        .unwrap_or(jiff::Timestamp::UNIX_EPOCH)
        .to_zoned(tz.clone());
    Wall {
        y: i64::from(z.year()),
        mo: i64::from(z.month()),
        d: i64::from(z.day()),
        h: i64::from(z.hour()),
        mi: i64::from(z.minute()),
        s: i64::from(z.second()),
        dow: i64::from(z.weekday().to_sunday_zero_offset()),
    }
}

/// `Date.UTC(y, mo - 1, d, h, mi, s)` with JS overflow (a day 0 or 32 rolls into the next month).
pub fn date_utc(y: i64, mo0: i64, d: i64, h: i64, mi: i64, s: i64) -> i64 {
    let y2 = y + mo0.div_euclid(12);
    let m = mo0.rem_euclid(12) + 1;
    // days from civil (Howard Hinnant)
    let (yy, mm) = if m <= 2 { (y2 - 1, m + 9) } else { (y2, m - 3) };
    let era = yy.div_euclid(400);
    let yoe = yy - era * 400;
    let doy = (153 * mm + 2) / 5;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146_097 + doe - 719_468 + (d - 1);
    ((days * 24 + h) * 60 + mi) * 60_000 + s * 1000
}

/// The UTC parts of an instant: (y, mo 1-12, d, ms of the day).
pub fn utc_parts(ms: i64) -> (i64, i64, i64, i64) {
    let days = ms.div_euclid(86_400_000);
    let rest = ms.rem_euclid(86_400_000);
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    (y, m, d, rest)
}

/// `midnightIn(y, mo, d, tz)`: the instant the zone's wall clock reads y-mo-d 00:00 (two passes settle a DST shift).
fn midnight_in(y: i64, mo: i64, d: i64, tz: &jiff::tz::TimeZone) -> i64 {
    let target = date_utc(y, mo - 1, d, 0, 0, 0);
    let mut t = target;
    for _ in 0..3 {
        let w = wall(t, tz);
        let n = target - (date_utc(w.y, w.mo - 1, w.d, w.h, w.mi, w.s) - t);
        if n == t {
            break;
        }
        t = n;
    }
    t
}

fn monday(ms: i64, tz: &jiff::tz::TimeZone, plus_days: i64) -> i64 {
    let w = wall(ms, tz);
    let mon = date_utc(w.y, w.mo - 1, w.d - (w.dow + 6) % 7 + plus_days, 0, 0, 0);
    let (y, m, d, _) = utc_parts(mon);
    midnight_in(y, m, d, tz)
}

/// `weekStart(ms, tz)`
pub fn week_start(ms: i64, tz: &str) -> i64 {
    monday(ms, &zone(tz), 0)
}

/// `nextReset(ms, tz)`
pub fn next_reset(ms: i64, tz: &str) -> i64 {
    monday(ms, &zone(tz), 7)
}

/// `fmtDmy(ms, tz)`
pub fn fmt_dmy(ms: i64, tz: &str) -> String {
    let w = wall(ms, &zone(tz));
    format!("{:02}/{:02}/{}", w.d, w.mo, w.y)
}

/// `new Date(ms).toISOString()`
pub fn iso(ms: i64) -> String {
    crate::migrate::iso_from_ms(ms)
}

// ---- the rules (plan.js)

/// `identityKey(idn)`
fn identity_key(short: &Value, db: &Value) -> Option<String> {
    if !js::truthy(short) {
        return None;
    }
    let db = if js::truthy(db) {
        js::string_of(db)
    } else {
        "local".into()
    };
    Some(format!(
        "{}|{}",
        js::trim(&js::string_of(short)).to_uppercase(),
        js::trim(&db).to_lowercase()
    ))
}

/// What `planStatus()` answers.
#[derive(Debug, Clone)]
pub struct Status {
    used: i64,
    limit: Lim,
    free: Lim,
    archives_used: i64,
    archives_left: Lim,
    week_of: i64,
    resets_at: i64,
    pending_ids: Vec<i64>,
    read_only_ids: Vec<i64>,
}

fn status(projects: &[Project], archives: &[Event], now: i64, plan: &Plan, tz: &str) -> Status {
    let mut active: Vec<Project> = projects
        .iter()
        .filter(|p| p.archived_at.is_none())
        .cloned()
        .collect();
    active.sort_by_key(|p| p.id);
    let archived: Vec<&Project> = projects
        .iter()
        .filter(|p| p.archived_at.is_some())
        .collect();
    let (ws, reset) = (week_start(now, tz), next_reset(now, tz));
    let mut events: Vec<&Event> = archives
        .iter()
        .filter(|e| crate::jsvalue::date_parse(&e.at) >= ws as f64)
        .collect();
    events.sort_by(|a, b| a.at.cmp(&b.at));
    let used = events.len() as i64;
    let mut pending: Vec<i64> = Vec::new();
    if let Lim::Fin(n) = plan.archives_per_week {
        for e in events.iter().skip(usize::try_from(n.max(0)).unwrap_or(0)) {
            let hit = archived.iter().find(|x| {
                !pending.contains(&x.id)
                    && x.archived_at.as_deref() == Some(e.at.as_str())
                    && e.id.is_none_or(|id| id == x.id)
            });
            if let Some(p) = hit {
                pending.push(p.id);
            }
        }
    }
    pending.sort_unstable();
    let n_active = active.len() as i64;
    let read_only_ids = match plan.active_limit {
        Lim::Fin(n) => active
            .iter()
            .skip(usize::try_from(n.max(0)).unwrap_or(0))
            .map(|p| p.id)
            .collect(),
        Lim::Inf => vec![],
    };
    Status {
        used: n_active,
        limit: plan.active_limit,
        free: plan.active_limit.left(n_active + pending.len() as i64),
        archives_used: used,
        archives_left: plan.archives_per_week.left(used),
        week_of: ws,
        resets_at: reset,
        pending_ids: pending,
        read_only_ids,
    }
}

/// One decision of `decide()`.
#[derive(Debug, Clone, Default)]
pub struct Decision {
    allow: bool,
    message: String,
    code: Option<&'static str>,
    revision_of: Option<i64>,
    pending: bool,
}

impl Decision {
    fn yes(message: String) -> Decision {
        Decision {
            allow: true,
            message,
            ..Decision::default()
        }
    }
    fn no(code: &'static str, message: String) -> Decision {
        Decision {
            allow: false,
            message,
            code: Some(code),
            ..Decision::default()
        }
    }
}

enum Action<'a> {
    Import(&'a Value, &'a Value),
    Archive(f64),
    Unarchive(f64),
}

fn decide(
    action: &Action<'_>,
    projects: &[Project],
    archives: &[Event],
    now: i64,
    plan: &Plan,
    tz: &str,
) -> Decision {
    let s = status(projects, archives, now, plan, tz);
    let n_left = s.archives_left;
    let left = format!(
        "{} archive{} left this week",
        n_left.text(),
        if n_left == Lim::Fin(1) { "" } else { "s" }
    );
    let reset_txt = format!("Mon {} 00:00", fmt_dmy(s.resets_at, tz));
    let pending = s.pending_ids.len() as i64;
    let slot = || format!("slot {} of {}", s.used + pending + 1, s.limit.text());
    let id = match action {
        Action::Import(short, db) => {
            let key = identity_key(short, db);
            let same = key.as_ref().and_then(|k| {
                projects
                    .iter()
                    .find(|p| identity_key(&p.short, &p.db).as_ref() == Some(k))
            });
            if let Some(p) = same {
                if p.archived_at.is_some() {
                    return Decision::no(
                        "project_archived",
                        format!(
                            "{} is archived and read-only. Un-archive it to import a new revision.",
                            p.name
                        ),
                    );
                }
                return Decision {
                    revision_of: Some(p.id),
                    ..Decision::yes(format!("New revision of {} · no slot used", p.name))
                };
            }
            if s.free.gt0() {
                return Decision::yes(slot());
            }
            let tier = match plan.tier.as_str() {
                "plus" => "Plus",
                "pro" => "Pro",
                _ => "Free",
            };
            let mut m = format!(
                "{tier} plan: {} active projects. Archive one ({left}) or upgrade.",
                s.limit.text()
            );
            if pending > 0 {
                let one = pending == 1;
                m += &format!(
                    " {pending} archived project{} hold{} a slot until {reset_txt}.",
                    if one { "" } else { "s" },
                    if one { "s" } else { "" }
                );
            }
            return Decision::no("limit", m);
        }
        Action::Archive(id) | Action::Unarchive(id) => *id,
    };
    let Some(p) = projects.iter().find(|x| x.id as f64 == id) else {
        return Decision::no("not_found", "Project not found".into());
    };
    if let Action::Archive(_) = action {
        if p.archived_at.is_some() {
            return Decision::no(
                "already_archived",
                format!("{} is already archived", p.name),
            );
        }
        if !s.archives_left.gt0() {
            let m = format!(
                "Archived, but the allowance of {} archives per calendar week is used: its slot is held until {reset_txt}.",
                plan.archives_per_week.text()
            );
            return Decision {
                pending: true,
                ..Decision::yes(m)
            };
        }
        return Decision::yes(format!(
            "{} of {} this week",
            s.archives_used + 1,
            plan.archives_per_week.text()
        ));
    }
    if p.archived_at.is_none() {
        return Decision::no("not_archived", format!("{} is not archived", p.name));
    }
    if s.pending_ids.contains(&p.id) {
        return Decision::yes(format!("slot kept: it was held until {reset_txt}"));
    }
    if !s.free.gt0() {
        return Decision::no("no_slot", "no free slot".into());
    }
    Decision::yes(slot())
}

// ---- the database side (plans.mjs)

fn text(s: &str) -> SqlValue {
    SqlValue::Text(s.to_string())
}

/// A JS value as node:sqlite binds it (`undefined` and `null` are NULL, a boolean is 1 / 0); an object or array throws (500).
pub(crate) fn bind(v: Option<&Value>) -> Result<SqlValue, Fail> {
    match v {
        None | Some(Value::Null) => Ok(SqlValue::Null),
        Some(Value::String(s)) => Ok(SqlValue::Text(s.clone())),
        Some(Value::Number(n)) => Ok(SqlValue::number(n.as_f64().unwrap_or(f64::NAN))),
        Some(Value::Bool(b)) => Ok(SqlValue::Integer(i64::from(*b))),
        Some(_) => Err(Fail::Internal(
            "TypeError: Provided value cannot be bound to SQLite parameter".into(),
        )),
    }
}

fn plan_of(t: &Tx<'_>, account: i64) -> Result<Plan, E> {
    let r = t.get(
        "SELECT p.tier, p.active_limit, p.archives_per_week FROM accounts a JOIN plans p ON p.tier = a.plan_tier WHERE a.id = ?",
        &[SqlValue::Integer(account)],
    )?;
    let r = r.ok_or_else(|| E(Fail::Internal("Error: Account not found".into())))?;
    Ok(Plan {
        tier: r.text("tier"),
        active_limit: Lim::of(r.get("active_limit")),
        archives_per_week: Lim::of(r.get("archives_per_week")),
    })
}

fn zone_of(t: &Tx<'_>, account: i64) -> Result<String, E> {
    let r = t.get(
        "SELECT time_zone FROM accounts WHERE id = ?",
        &[SqlValue::Integer(account)],
    )?;
    Ok(r.filter(|r| r.truthy("time_zone"))
        .map_or_else(|| "UTC".into(), |r| r.text("time_zone")))
}

fn state(t: &Tx<'_>, account: i64) -> Result<(Vec<Project>, Vec<Event>), E> {
    let a = [SqlValue::Integer(account)];
    let opt = |r: &Row, k: &str| {
        r.truthy(k)
            .then(|| r.text(k))
            .or_else(|| matches!(r.get(k), Some(SqlValue::Text(_))).then(|| r.text(k)))
    };
    let projects = t
        .all("SELECT id, schedmate_id, short_name, source_db, name, archived_at, read_only FROM projects WHERE account_id = ? ORDER BY id", &a)?
        .iter()
        .map(|r| Project {
            id: r.get("id").and_then(SqlValue::as_i64).unwrap_or(0),
            name: r.text("name"),
            archived_at: opt(r, "archived_at"),
            read_only: r.truthy("read_only"),
            schedmate_id: opt(r, "schedmate_id"),
            short: serde_json::from_str(&r.get("short_name").map_or_else(|| "null".into(), SqlValue::json)).unwrap_or(Value::Null),
            db: serde_json::from_str(&r.get("source_db").map_or_else(|| "null".into(), SqlValue::json)).unwrap_or(Value::Null),
        })
        .collect();
    let archives = t
        .all("SELECT at, project_id FROM archive_events WHERE account_id = ? AND action = 'archive' ORDER BY id", &a)?
        .iter()
        .map(|r| Event { at: r.text("at"), id: Some(r.get("project_id").and_then(SqlValue::as_i64).unwrap_or(0)) })
        .collect();
    Ok((projects, archives))
}

#[allow(
    clippy::too_many_arguments,
    reason = "the columns of one plan_audit row"
)]
fn audit(
    t: &Tx<'_>,
    account: i64,
    user: &str,
    action: &str,
    subject: SqlValue,
    d: &Decision,
    at: &str,
    tier: Option<&str>,
) -> Result<(), E> {
    let tier = match tier.filter(|x| !x.is_empty()) {
        Some(x) => x.to_string(),
        None => plan_of(t, account)?.tier,
    };
    t.run(
        r#"INSERT INTO plan_audit (account_id, "user", action, subject, result, message, at, plan_tier, code) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"#,
        &[
            SqlValue::Integer(account),
            text(user),
            text(action),
            subject,
            text(if d.allow { "allow" } else { "refuse" }),
            text(&d.message),
            text(at),
            text(&tier),
            if d.allow { SqlValue::Null } else { d.code.map_or(SqlValue::Null, text) },
        ],
    )?;
    Ok(())
}

fn refresh_read_only(t: &Tx<'_>, account: i64, now: i64) -> Result<Vec<i64>, E> {
    let (projects, archives) = state(t, account)?;
    let ro = status(
        &projects,
        &archives,
        now,
        &plan_of(t, account)?,
        &zone_of(t, account)?,
    )
    .read_only_ids;
    for p in &projects {
        t.run(
            "UPDATE projects SET read_only = ? WHERE id = ?",
            &[
                SqlValue::Integer(i64::from(ro.contains(&p.id))),
                SqlValue::Integer(p.id),
            ],
        )?;
    }
    Ok(ro)
}

/// `applyPlan(db, { accountId, user, tier, now })` inside the caller's transaction: `{ tier, readOnlyIds, message }` as JSON pairs.
pub(crate) fn apply_plan(
    t: &Tx<'_>,
    account: i64,
    user: &str,
    tier: &str,
    now: i64,
) -> Result<Vec<(String, String)>, E> {
    t.run(
        "UPDATE accounts SET plan_tier = ? WHERE id = ?",
        &[text(tier), SqlValue::Integer(account)],
    )?;
    let ro = refresh_read_only(t, account, now)?;
    let message = if ro.is_empty() {
        format!("plan {tier}")
    } else {
        format!(
            "plan {tier} · {} project(s) read-only beyond the limit",
            ro.len()
        )
    };
    audit(
        t,
        account,
        user,
        "plan",
        text(tier),
        &Decision::yes(message.clone()),
        &iso(now),
        Some(tier),
    )?;
    Ok(vec![
        ("tier".into(), Value::String(tier.into()).to_string()),
        ("readOnlyIds".into(), ids(&ro)),
        ("message".into(), Value::String(message).to_string()),
    ])
}

fn ids(v: &[i64]) -> String {
    format!(
        "[{}]",
        v.iter().map(i64::to_string).collect::<Vec<_>>().join(",")
    )
}

fn decision_json(d: &Decision, project_id: Option<i64>) -> String {
    let mut p: Vec<(String, String)> = vec![("allow".into(), d.allow.to_string())];
    if let Some(r) = d.revision_of {
        p.push(("revisionOf".into(), r.to_string()));
    }
    if d.pending {
        p.push(("pending".into(), "true".into()));
    }
    p.push((
        "message".into(),
        Value::String(d.message.clone()).to_string(),
    ));
    if let Some(i) = project_id {
        p.push(("projectId".into(), i.to_string()));
    }
    js::object_raw(p)
}

/// `refusal(d)`: 404 not found, 409 already as asked, else 402; `{ error, allow: false, message, code: 'entitlement_<code>' }`.
fn refusal(d: &Decision) -> Fail {
    let code = d.code.unwrap_or("limit");
    let status = match code {
        "not_found" => 404,
        "already_archived" | "not_archived" => 409,
        _ => 402,
    };
    extra(
        status,
        &d.message,
        vec![
            ("allow".into(), "false".into()),
            (
                "message".into(),
                Value::String(d.message.clone()).to_string(),
            ),
            (
                "code".into(),
                Value::String(format!("entitlement_{code}")).to_string(),
            ),
        ],
    )
}

/// `HttpError(status, message, extra)`: `{ error: message, ...extra }` (pairs of key and JSON text; a later key wins, as a spread).
pub(crate) fn extra(status: u16, message: &str, extra: Vec<(String, String)>) -> Fail {
    let mut pairs: Vec<(String, String)> =
        vec![("error".into(), Value::String(message.into()).to_string())];
    for (k, v) in extra {
        match pairs.iter_mut().find(|(n, _)| *n == k) {
            Some(p) => p.1 = v,
            None => pairs.push((k, v)),
        }
    }
    Fail::Refused {
        status,
        body: js::object_raw(pairs),
    }
}

/// The error of a database closure: a refusal or failure ([`Fail`]) or the database itself.
#[derive(Debug)]
pub(crate) struct E(pub(crate) Fail);

impl From<DbError> for E {
    fn from(e: DbError) -> Self {
        E(Fail::Internal(e.to_string()))
    }
}

impl From<Fail> for E {
    fn from(e: Fail) -> Self {
        E(e)
    }
}

impl From<E> for Fail {
    fn from(e: E) -> Self {
        e.0
    }
}

/// A database error as a 500.
pub(crate) fn dbf(e: DbError) -> Fail {
    Fail::Internal(e.to_string())
}

pub(crate) fn http(status: u16, m: &str) -> Fail {
    Fail::Http {
        status,
        message: m.into(),
    }
}

fn now() -> i64 {
    crate::migrate::now_ms()
}

/// `member(user, org, act)`: 404 for an outsider, 403 for a viewer or an approver when the action changes projects.
async fn member(db: &Db, user: &User, org: &str, act: bool) -> Result<i64, Fail> {
    let (u, o) = (user.id.clone(), crate::auth::num(org));
    let role = db
        .call(move |t| crate::auth::Auth::role_in(t, &u, &o))
        .await?;
    match role.as_deref() {
        None => Err(http(404, "Not found.")),
        Some("viewer" | "approver") if act => Err(http(403, "Viewers cannot change projects.")),
        Some(_) => Ok(js::number_of_str(org) as i64),
    }
}

fn who(user: &User) -> String {
    if user.email.is_empty() {
        user.id.clone()
    } else {
        user.email.clone()
    }
}

fn field<'a>(b: &'a Value, k: &str) -> Result<Option<&'a Value>, Fail> {
    match b {
        Value::Null => Err(Fail::Internal(format!(
            "TypeError: Cannot read properties of null (reading '{k}')"
        ))),
        Value::Object(o) => Ok(o.get(k)),
        _ => Ok(None),
    }
}

fn get<'a>(v: Option<&'a Value>, k: &str) -> Option<&'a Value> {
    v.and_then(|x| x.as_object()).and_then(|o| o.get(k))
}

const PREVIEW_MODES: [&str; 6] = ["trial", "expired", "free", "plus", "pro", "team"];

async fn plan_get(app: &App, user: &User, org: &str) -> Result<String, Fail> {
    let a = member(&app.db, user, org, false).await?;
    let t0 = now();
    app.db
        .call(move |t| {
            let (projects, archives) = state(t, a)?;
            let tz = zone_of(t, a)?;
            let plan = plan_of(t, a)?;
            let s = status(&projects, &archives, t0, &plan, &tz);
            let rows = t.all(
                r#"SELECT "user", action, subject, result, message, at, plan_tier AS "planTier", code FROM plan_audit WHERE account_id = ? ORDER BY id"#,
                &[SqlValue::Integer(a)],
            )?;
            let last = rows.len().saturating_sub(50);
            let pending = s.pending_ids.len();
            Ok::<String, E>(js::object_raw(vec![
                ("tier".into(), Value::String(plan.tier.clone()).to_string()),
                ("used".into(), s.used.to_string()),
                ("limit".into(), s.limit.json()),
                ("free".into(), s.free.json()),
                ("archivesLeft".into(), s.archives_left.json()),
                ("archivesUsed".into(), s.archives_used.to_string()),
                ("archivesPerWeek".into(), plan.archives_per_week.json()),
                ("weekOf".into(), s.week_of.to_string()),
                ("resetsAt".into(), s.resets_at.to_string()),
                ("timeZone".into(), Value::String(tz).to_string()),
                ("pending".into(), pending.to_string()),
                ("pendingIds".into(), ids(&s.pending_ids)),
                ("pendingUntil".into(), if pending > 0 { s.resets_at.to_string() } else { "null".into() }),
                ("readOnlyIds".into(), ids(&s.read_only_ids)),
                ("audit".into(), crate::auth::array(&rows[last..])),
            ]))
        })
        .await
        .map_err(Fail::from)
}

async fn plan_import(app: &App, user: &User, org: &str, body: &Value) -> Result<String, Fail> {
    let a = member(&app.db, user, org, true).await?;
    let identity = field(body, "identity")?
        .filter(|v| js::truthy(v))
        .cloned()
        .unwrap_or(Value::Object(serde_json::Map::new()));
    let name = field(body, "name")?.cloned();
    let (u, t0) = (who(user), now());
    let (d, pid) = app
        .db
        .tx(move |t| {
            t.lock_account(a)?;
            let at = iso(t0);
            let (projects, archives) = state(t, a)?;
            let idv = Some(&identity);
            let sid = get(idv, "schedmateId").filter(|v| js::truthy(v));
            let by_sid = sid.and_then(|s| projects.iter().find(|p| p.schedmate_id.as_deref().map(|x| Value::String(x.into())).as_ref() == Some(s)));
            let (short, db) = match by_sid {
                Some(p) => (p.short.clone(), p.db.clone()),
                None => {
                    let db = get(idv, "db").filter(|v| js::truthy(v)).cloned().unwrap_or(Value::String("local".into()));
                    (get(idv, "short").cloned().unwrap_or(Value::Null), db)
                }
            };
            let plan = plan_of(t, a)?;
            let tz = zone_of(t, a)?;
            let mut d = decide(&Action::Import(&short, &db), &projects, &archives, t0, &plan, &tz);
            if let Some(ro) = d.revision_of.and_then(|r| projects.iter().find(|p| p.id == r && p.read_only)) {
                d = Decision::no(
                    "project_read_only",
                    format!("{} is read-only: it is beyond the plan limit. Archive another project or upgrade to update it.", ro.name),
                );
            }
            let subject = match name.as_ref().filter(|n| js::truthy(n)) {
                Some(n) => bind(Some(n))?,
                None => bind(get(idv, "short"))?,
            };
            audit(t, a, &u, "import", subject, &d, &at, None)?;
            if !d.allow {
                return Ok((d, None));
            }
            if let Some(r) = d.revision_of {
                t.run("UPDATE projects SET revisions = revisions + 1 WHERE id = ?", &[SqlValue::Integer(r)])?;
                return Ok((d, Some(r)));
            }
            let pname = match name.as_ref().filter(|n| js::truthy(n)) {
                Some(n) => bind(Some(n))?,
                None => bind(Some(&short))?,
            };
            let row = t.get(
                "INSERT INTO projects (account_id, schedmate_id, short_name, source_db, name, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
                &[SqlValue::Integer(a), bind(sid)?, bind(Some(&short))?, bind(Some(&db))?, pname, text(&at)],
            )?;
            Ok::<_, E>((d, row.and_then(|r| r.get("id").and_then(SqlValue::as_i64))))
        })
        .await?;
    if !d.allow {
        return Err(refusal(&d));
    }
    Ok(decision_json(&d, pid))
}

async fn plan_toggle(
    app: &App,
    user: &User,
    org: &str,
    archive: bool,
    body: &Value,
) -> Result<String, Fail> {
    let a = member(&app.db, user, org, true).await?;
    let pid = js::number_of(field(body, "projectId")?);
    let (u, t0) = (who(user), now());
    let d = app
        .db
        .tx(move |t| {
            t.lock_account(a)?;
            let at = iso(t0);
            let (projects, archives) = state(t, a)?;
            let plan = plan_of(t, a)?;
            let tz = zone_of(t, a)?;
            let action = if archive { Action::Archive(pid) } else { Action::Unarchive(pid) };
            let d = decide(&action, &projects, &archives, t0, &plan, &tz);
            let subject = projects.iter().find(|x| x.id as f64 == pid).map_or_else(|| js::number_string(pid), |p| p.name.clone());
            let verb = if archive { "archive" } else { "unarchive" };
            audit(t, a, &u, verb, text(&subject), &d, &at, None)?;
            if !d.allow {
                return Ok(d);
            }
            let p = SqlValue::number(pid);
            t.run("UPDATE projects SET archived_at = ? WHERE id = ?", &[if archive { text(&at) } else { SqlValue::Null }, p.clone()])?;
            t.run("INSERT INTO archive_events (account_id, project_id, action, at) VALUES (?, ?, ?, ?)", &[SqlValue::Integer(a), p, text(verb), text(&at)])?;
            refresh_read_only(t, a, t0)?;
            Ok::<_, E>(d)
        })
        .await?;
    if !d.allow {
        return Err(refusal(&d));
    }
    Ok(decision_json(&d, None))
}

async fn plan_preview(app: &App, user: &User, org: &str, body: &Value) -> Result<String, Fail> {
    if !crate::handlers::can_plan_preview(app, &user.email) {
        return Err(http(404, "Not found."));
    }
    let a = member(&app.db, user, org, false).await?;
    let (uid, o) = (user.id.clone(), SqlValue::Integer(a));
    if app
        .db
        .call(move |t| crate::auth::Auth::role_in(t, &uid, &o))
        .await?
        .as_deref()
        != Some("owner")
    {
        return Err(http(
            403,
            "Only an owner can preview a plan on this organisation.",
        ));
    }
    let mode = if js::truthy(body) {
        body.get("mode").cloned()
    } else {
        None
    };
    let Some(mode) = mode
        .and_then(|m| m.as_str().map(str::to_string))
        .filter(|m| PREVIEW_MODES.contains(&m.as_str()))
    else {
        return Err(http(400, "Unknown plan preview mode."));
    };
    let t0 = now();
    let ends = match mode.as_str() {
        "trial" => Some(iso(t0 + 14 * 86_400_000)),
        "expired" => Some(iso(t0 - 86_400_000)),
        _ => None,
    };
    let tier = if matches!(mode.as_str(), "trial" | "expired" | "free") {
        "free".to_string()
    } else {
        mode.clone()
    };
    let u = who(user);
    app.db
        .tx(move |t| {
            t.lock_account(a)?;
            let mut out = apply_plan(t, a, &u, &tier, t0)?;
            t.run(
                "UPDATE accounts SET trial_ends_at = ? WHERE id = ?",
                &[
                    ends.clone().map_or(SqlValue::Null, SqlValue::Text),
                    SqlValue::Integer(a),
                ],
            )?;
            let d = Decision::yes(format!("preview {mode} · plan {tier}"));
            audit(
                t,
                a,
                &u,
                "plan_preview",
                text(&mode),
                &d,
                &iso(t0),
                Some(&tier),
            )?;
            out.push(("mode".into(), Value::String(mode.clone()).to_string()));
            out.push((
                "trialEndsAt".into(),
                ends.map_or_else(|| "null".into(), |e| Value::String(e).to_string()),
            ));
            out.push(("plan".into(), Value::String(tier.clone()).to_string()));
            Ok::<_, E>(js::object_raw(out))
        })
        .await
        .map_err(Fail::from)
}

fn require_admin(app: &App, user: &User) -> Result<(), Fail> {
    if app.auth.is_admin(&user.email.to_lowercase()) {
        Ok(())
    } else {
        Err(http(404, "Not found."))
    }
}

/// `int(v)` of the admin editor: `''` / null / undefined -> unlimited; a whole number >= 0; anything else NaN (`Err`).
fn limit_of(v: Option<&Value>) -> Result<Option<f64>, ()> {
    match v {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(s)) if s.is_empty() => Ok(None),
        x => {
            let n = js::number_of(x);
            if n.is_finite() && n.fract() == 0.0 && n >= 0.0 {
                Ok(Some(n))
            } else {
                Err(())
            }
        }
    }
}

async fn admin_put(app: &App, user: &User, tier: &str, body: &Value) -> Result<String, Fail> {
    require_admin(app, user)?;
    let tr = tier.to_string();
    if app
        .db
        .get("SELECT tier FROM plans WHERE tier = ?", vec![text(&tr)])
        .await
        .map_err(dbf)?
        .is_none()
    {
        return Err(http(404, "Unknown plan tier."));
    }
    let (al, ap) = (
        limit_of(field(body, "activeLimit")?),
        limit_of(field(body, "archivesPerWeek")?),
    );
    let (Ok(al), Ok(ap)) = (al, ap) else {
        return Err(http(
            400,
            "Limits must be a whole number, or blank for unlimited.",
        ));
    };
    let b = |n: Option<f64>| n.map_or(SqlValue::Null, SqlValue::number);
    app.db
        .run(
            "UPDATE plans SET active_limit = ?, archives_per_week = ? WHERE tier = ?",
            vec![b(al), b(ap), text(&tr)],
        )
        .await
        .map_err(dbf)?;
    let t = |n: Option<f64>| n.map_or_else(|| "unlimited".into(), js::number_string);
    let by = if user.email.is_empty() {
        &user.id
    } else {
        &user.email
    };
    println!(
        "[admin plan] {by} set {tr}: active_limit={} archives_per_week={}",
        t(al),
        t(ap)
    );
    let j = |n: Option<f64>| n.map_or_else(|| "null".into(), js::number_json);
    Ok(js::object_raw(vec![
        ("tier".into(), Value::String(tr.clone()).to_string()),
        ("activeLimit".into(), j(al)),
        ("archivesPerWeek".into(), j(ap)),
    ]))
}

/// The plan routes (`planRoutes`, `adminPlanRoutes`); `m` holds the pattern's capture groups.
pub(crate) async fn answer(
    app: &App,
    port: crate::routes::Port,
    ctx: &Ctx,
    m: &[String],
) -> Result<Reply, Fail> {
    use crate::routes::Port;
    let user = ctx
        .user
        .as_ref()
        .ok_or_else(|| Fail::Internal("signed-in route without a user".into()))?;
    let g = |i: usize| m.get(i).map_or("", String::as_str);
    let body = match port {
        Port::PlanGet => plan_get(app, user, g(1)).await?,
        Port::PlanImport => plan_import(app, user, g(1), &ctx.body).await?,
        Port::PlanToggle => plan_toggle(app, user, g(1), g(2) == "archive", &ctx.body).await?,
        Port::PlanPreview => plan_preview(app, user, g(1), &ctx.body).await?,
        Port::AdminPlans => {
            require_admin(app, user)?;
            let rows = app.db.all(r#"SELECT tier, active_limit AS "activeLimit", archives_per_week AS "archivesPerWeek" FROM plans ORDER BY tier"#, vec![]).await.map_err(dbf)?;
            js::object_raw(vec![("plans".into(), crate::auth::array(&rows))])
        }
        Port::AdminPlanSet => admin_put(app, user, g(1), &ctx.body).await?,
        _ => return Err(Fail::Internal("not a plan route".into())),
    };
    Ok(Reply {
        status: 200,
        body: Some(body),
        headers: vec![],
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates_like_js() {
        assert_eq!(date_utc(2026, 10, 28, 0, 0, 0), 1_795_824_000_000);
        assert_eq!(
            date_utc(2026, 0, 0, 0, 0, 0),
            date_utc(2025, 11, 31, 0, 0, 0),
            "day 0 is the last day of the month before"
        );
        assert_eq!(utc_parts(1_795_824_000_000), (2026, 11, 28, 0));
    }

    #[test]
    fn monday_reset_in_the_account_zone() {
        // Saturday 2026-11-28 12:00 UTC: Monday 2026-11-23 00:00 in UTC, and 00:00 Jakarta time (UTC+7) is 17:00 UTC on Sunday
        let ms = date_utc(2026, 10, 28, 12, 0, 0);
        assert_eq!(week_start(ms, "UTC"), date_utc(2026, 10, 23, 0, 0, 0));
        assert_eq!(next_reset(ms, "UTC"), date_utc(2026, 10, 30, 0, 0, 0));
        assert_eq!(
            week_start(ms, "Asia/Jakarta"),
            date_utc(2026, 10, 22, 17, 0, 0)
        );
        assert_eq!(
            week_start(ms, "Not/AZone"),
            week_start(ms, "UTC"),
            "an unknown zone is UTC"
        );
        assert_eq!(fmt_dmy(next_reset(ms, "UTC"), "UTC"), "30/11/2026");
    }
}
