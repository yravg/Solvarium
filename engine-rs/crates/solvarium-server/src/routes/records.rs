//! Port of `server/records.mjs` (`createRecords`, `projectAccess`, `recordRoutes`): organisation-scoped records (T-10-04) with the
//! entitlement gate (US-EN01, refusals to `plan_audit`), private chat-session lists (SES-009), COL-001 `base` conflicts, per-project
//! access (T-10-02: the hidden projects cut out of the index, their versions and scenarios 404, an index write keeping the rows its
//! writer cannot see) and the grant / revoke routes, including the folder-share path `grant(..., { manager: true })` of
//! `folders.mjs`. Each route runs as one call on the connection; Node's `db.tx` blocks are `BEGIN IMMEDIATE` ... `COMMIT` inside it.
//! The record publish hook of `index.mjs`: the ENG-004 `schedule-update` trigger event of a saved version is written here (one
//! INSERT, the same row Node writes); the COL-001 event stream (`collab.publish`) waits for slice 7 (no stream in Rust, so no
//! answer differs); `webhooks.around` on `PUT .../records/version/:id` (INT-003 deliveries over outbound HTTPS, only when the
//! organisation has webhook rows) is `crate::publicapi` (slice 6), run around the route by the pipeline; it never changes the answer.

use crate::auth::{self, User};
use crate::db::{DbError, Row, SqlValue, Tx};
use crate::jsvalue::{self, JsValue};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::{js, migrate};
use serde_json::json;

/// `KINDS`
pub const KINDS: [&str; 8] = [
    "project",
    "version",
    "scenario",
    "update",
    "session",
    "lesson",
    "benchmark",
    "setting",
];
const OPEN_KINDS: [&str; 2] = ["demo", "catalog"];

/// The record routes of `recordRoutes(records)`, in its order.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Op {
    /// GET /api/orgs/:org/records/:kind (`?project`, `?q`)
    List,
    /// GET /api/orgs/:org/records/:kind/:id
    Get,
    /// PUT /api/orgs/:org/records/:kind/:id
    Put,
    /// DELETE /api/orgs/:org/records/:kind/:id
    Delete,
    /// GET /api/orgs/:org/projects/:pid/access
    Access,
    /// PUT /api/orgs/:org/projects/:pid/access/:member
    Grant,
    /// DELETE /api/orgs/:org/projects/:pid/access/:member
    Revoke,
}

/// An `HttpError(status, message, extra)` (`extra`: JSON text pairs after `error`), or anything else (500).
#[derive(Debug)]
pub(crate) enum Oops {
    Http(u16, String, Vec<(String, String)>),
    Internal(String),
}

impl From<DbError> for Oops {
    fn from(e: DbError) -> Self {
        Oops::Internal(e.to_string())
    }
}

impl From<String> for Oops {
    fn from(e: String) -> Self {
        Oops::Internal(e)
    }
}

pub(crate) fn http(status: u16, message: &str) -> Oops {
    Oops::Http(status, message.to_string(), vec![])
}

pub(crate) type R<T> = Result<T, Oops>;

/// The answer of a route body: 200 with its JSON, the `{ error, ...extra }` of a refusal, or the pipeline's 500.
pub(crate) fn reply(r: R<String>) -> Result<Reply, Fail> {
    match r {
        Ok(body) => Ok(Reply {
            status: 200,
            body: Some(body),
            headers: vec![],
        }),
        Err(Oops::Http(status, message, extra)) if extra.is_empty() => {
            Err(Fail::Http { status, message })
        }
        Err(Oops::Http(status, message, extra)) => {
            let mut pairs = vec![("error".to_string(), json!(message).to_string())];
            pairs.extend(extra);
            Err(Fail::Refused {
                status,
                body: js::object_raw(pairs),
            })
        }
        Err(Oops::Internal(m)) => Err(Fail::Internal(m)),
    }
}

/// `db.tx(fn)` on the connection a route call already holds.
pub(crate) fn in_tx<T>(t: &Tx<'_>, f: impl FnOnce(&Tx<'_>) -> R<T>) -> R<T> {
    t.exec(if t.dialect() == "postgres" {
        "BEGIN"
    } else {
        "BEGIN IMMEDIATE"
    })?;
    match f(t) {
        Ok(v) => {
            t.exec("COMMIT")?;
            Ok(v)
        }
        Err(e) => {
            let _rolled_back = t.exec("ROLLBACK");
            Err(e)
        }
    }
}

/// The signed-in caller of one request in one organisation (`user`, `orgId` = the path segment).
#[derive(Debug, Clone)]
pub(crate) struct Caller {
    pub user: User,
    pub org: String,
    /// `isAdmin(user)`: the e-mail is in `SCHEDMATE_ADMIN_EMAILS`
    pub admin: bool,
    pub clock: fn() -> i64,
}

impl Caller {
    pub(crate) fn of(app: &App, ctx: &Ctx, org: &str) -> Result<Caller, Fail> {
        let user = ctx
            .user
            .clone()
            .ok_or_else(|| Fail::Internal("signed-in route without a user".into()))?;
        Ok(Caller {
            admin: app.auth.is_privileged(&user.email.to_lowercase()),
            user,
            org: org.to_string(),
            clock: app.clock,
        })
    }
    /// `Number(orgId)`
    pub(crate) fn onum(&self) -> SqlValue {
        auth::num(&self.org)
    }
    pub(crate) fn iso(&self) -> String {
        migrate::iso_from_ms((self.clock)())
    }
    /// `user.email || String(user.id)`
    fn who(&self) -> String {
        if self.user.email.is_empty() {
            self.user.id.clone()
        } else {
            self.user.email.clone()
        }
    }
}

fn text(s: &str) -> SqlValue {
    SqlValue::Text(s.to_string())
}

/// `auth.roleIn(userId, orgId)`: the role, `None` when not a member (or a falsy role).
pub(crate) fn role_in(t: &Tx<'_>, user_id: SqlValue, org: SqlValue) -> R<Option<String>> {
    let r = t.get(
        "SELECT role FROM members WHERE account_id = ? AND user_id = ?",
        &[org, user_id],
    )?;
    Ok(r.map(|r| r.text("role")).filter(|r| !r.is_empty()))
}

/// The tenant check: membership of this organisation, looked up per request.
pub(crate) fn member(t: &Tx<'_>, c: &Caller) -> R<String> {
    role_in(t, text(&c.user.id), c.onum())?.ok_or_else(|| http(404, "Not found."))
}

/// `auth.trialExpired(orgId)` (T-15-03).
pub(crate) fn trial_expired(t: &Tx<'_>, c: &Caller) -> R<bool> {
    let r = t.get(
        "SELECT plan_tier, trial_ends_at FROM accounts WHERE id = ?",
        &[c.onum()],
    )?;
    Ok(r.is_some_and(|r| {
        matches!(r.get("plan_tier"), Some(SqlValue::Text(p)) if p == "free")
            && r.truthy("trial_ends_at")
            && r.text("trial_ends_at") <= c.iso()
    }))
}

pub(crate) const TRIAL_OVER: &str =
    "The free trial of this organisation has ended: projects are read-only until a plan is chosen.";

fn writer(t: &Tx<'_>, c: &Caller) -> R<String> {
    let role = member(t, c)?;
    if role == "viewer" {
        return Err(http(403, "Viewers cannot change records."));
    }
    if role == "approver" {
        return Err(http(
            403,
            "Approvers read and sign off; they cannot change records.",
        ));
    }
    if trial_expired(t, c)? {
        return Err(http(403, TRIAL_OVER));
    }
    Ok(role)
}

fn kind_of(k: &str) -> R<()> {
    if KINDS.contains(&k) {
        Ok(())
    } else {
        Err(http(404, "Not found."))
    }
}

fn others_session(user: &User, kind: &str, id: &str) -> bool {
    (kind == "session" || kind == "setting")
        && id.starts_with("u.")
        && id != format!("u.{}", user.id)
}

fn own_session(user: &User, kind: &str, id: &str) -> R<()> {
    if others_session(user, kind, id) {
        let msg = if kind == "setting" {
            "This setting belongs to another user."
        } else {
            "This chat session list belongs to another user."
        };
        return Err(http(403, msg));
    }
    Ok(())
}

fn own_user_setting(user: &User, kind: &str, id: &str) -> bool {
    kind == "setting" && id == format!("u.{}", user.id)
}

/// `parse(d)`: a string is parsed again (`null` when it is not JSON), an object or array kept, anything else `null`.
pub(crate) fn loose(v: &JsValue) -> Option<JsValue> {
    match v {
        JsValue::Str(s) => jsvalue::parse(s).ok().filter(|x| *x != JsValue::Null),
        JsValue::Obj(_) | JsValue::Arr(_) => Some(v.clone()),
        _ => None,
    }
}

pub(crate) fn parse_text(s: &str) -> R<JsValue> {
    jsvalue::parse(s).map_err(|e| Oops::Internal(e.to_string()))
}

/// `indexOf(h, orgId)`: the stored project index, `parse(JSON.parse(data))`.
pub(crate) fn index_of(t: &Tx<'_>, c: &Caller) -> R<Option<JsValue>> {
    let r = t.get(
        "SELECT data FROM records WHERE account_id = ? AND kind = 'project' AND id = 'index'",
        &[c.onum()],
    )?;
    match r {
        Some(r) => Ok(loose(&parse_text(&r.text("data"))?)),
        None => Ok(None),
    }
}

/// `String(x)` of a property that may be undefined.
pub(crate) fn str_of(v: Option<&JsValue>) -> String {
    v.map_or_else(|| "undefined".to_string(), JsValue::string)
}

/// `(v || [])` used as an array: `.filter` of a truthy non-array throws a TypeError in JS.
pub(crate) fn list_of(v: Option<&JsValue>) -> R<&[JsValue]> {
    match v {
        None => Ok(&[]),
        Some(x) if !x.truthy() => Ok(&[]),
        Some(JsValue::Arr(a)) => Ok(a),
        Some(_) => Err(Oops::Internal(
            "TypeError: (intermediate value).filter is not a function".into(),
        )),
    }
}

/// `((idx && idx.projects) || [])`
pub(crate) fn projects(idx: Option<&JsValue>) -> R<&[JsValue]> {
    list_of(idx.filter(|x| x.truthy()).and_then(|x| x.get("projects")))
}

fn is_open(p: &JsValue) -> bool {
    p.get("kind")
        .is_some_and(|k| OPEN_KINDS.iter().any(|o| k.is_str(o)))
}

/// `p && Array.isArray(p.cutoffs) && p.cutoffs.some(c => String(c.id) === cid)` (a `null` cutoff before a match throws).
fn holds_cutoff(p: &JsValue, cid: &str) -> R<bool> {
    if !p.truthy() {
        return Ok(false);
    }
    let Some(cuts) = p.get("cutoffs").and_then(JsValue::as_arr) else {
        return Ok(false);
    };
    for c in cuts {
        if str_of(c.prop("id")?) == cid {
            return Ok(true);
        }
    }
    Ok(false)
}

/// `rowOfCutoff(idx, cid)`
fn row_of_cutoff(idx: Option<&JsValue>, cid: &str) -> R<Option<JsValue>> {
    for p in projects(idx)? {
        if holds_cutoff(p, cid)? {
            return Ok(Some(p.clone()));
        }
    }
    Ok(None)
}

/// `projectAccess(admins).scope(...)` plus `show`.
pub(crate) struct Scope {
    pub idx: Option<JsValue>,
    admin: bool,
    owner: bool,
    owned: Vec<String>,
    mine: Vec<String>,
}

pub(crate) fn scope(t: &Tx<'_>, c: &Caller, role: &str) -> R<Scope> {
    let idx = index_of(t, c)?;
    let (mut owned, mut mine) = (Vec::new(), Vec::new());
    if !c.admin {
        for a in t.all(
            "SELECT project_id, user_id FROM project_access WHERE account_id = ?",
            &[c.onum()],
        )? {
            let pid = a.text("project_id");
            if a.text("user_id") == c.user.id {
                mine.push(pid.clone());
            }
            owned.push(pid);
        }
    }
    Ok(Scope {
        idx,
        admin: c.admin,
        owner: role == "owner",
        owned,
        mine,
    })
}

/// One `records` row (`SELECT *`).
#[derive(Debug, Clone)]
struct Rec {
    kind: String,
    id: String,
    project: SqlValue,
    data: String,
    updated_by: SqlValue,
    updated_at: SqlValue,
}

impl Rec {
    fn of(r: &Row) -> Rec {
        let v = |k: &str| r.get(k).cloned().unwrap_or(SqlValue::Null);
        Rec {
            kind: r.text("kind"),
            id: r.text("id"),
            project: v("project"),
            data: r.text("data"),
            updated_by: v("updated_by"),
            updated_at: v("updated_at"),
        }
    }
    /// `row(r)`: `{ kind, id, project, data, updatedBy, updatedAt }`
    fn json(&self) -> R<String> {
        Ok(js::object_raw(vec![
            ("kind".into(), json!(self.kind).to_string()),
            ("id".into(), json!(self.id).to_string()),
            ("project".into(), self.project.json()),
            ("data".into(), parse_text(&self.data)?.stringify()),
            ("updatedBy".into(), self.updated_by.json()),
            ("updatedAt".into(), self.updated_at.json()),
        ]))
    }
}

impl Scope {
    /// `can(indexRow)`
    pub(crate) fn can(&self, p: &JsValue) -> bool {
        if self.admin || !p.truthy() || is_open(p) {
            return true;
        }
        let id = str_of(p.get("id"));
        self.mine.contains(&id) || (self.owner && !self.owned.contains(&id))
    }
    /// `canCut(versionId)`
    pub(crate) fn can_cut(&self, id: &str) -> R<bool> {
        let cid = id.strip_prefix("live.").unwrap_or(id);
        let mut claim = Vec::new();
        for p in projects(self.idx.as_ref())? {
            if holds_cutoff(p, cid)? {
                claim.push(p);
            }
        }
        Ok(claim.into_iter().all(|p| self.can(p)))
    }
    /// Cuts ungranted projects out of a parsed `project/index` `JsValue` (preserving stringified-JSON shape if stored as a string).
    pub(crate) fn cut_index(&self, v: JsValue) -> JsValue {
        let x = loose(&v);
        let Some(xv @ JsValue::Obj(xo)) = x.as_ref().filter(|x| x.truthy()) else {
            return v;
        };
        let Some(ps) = xv.get("projects").and_then(JsValue::as_arr) else {
            return v;
        };
        if ps.iter().all(|p| self.can(p)) {
            return v;
        }
        let mut cut = xo.clone();
        jsvalue::set(
            &mut cut,
            "projects",
            JsValue::Arr(ps.iter().filter(|p| self.can(p)).cloned().collect()),
        );
        let cut = JsValue::Obj(cut);
        if matches!(v, JsValue::Str(_)) {
            JsValue::Str(cut.stringify())
        } else {
            cut
        }
    }
    /// `show(dbRow)`: the row with the hidden projects cut out of the index, or `None`.
    fn show(&self, r: Rec) -> R<Option<Rec>> {
        if (r.kind == "version" || r.kind == "scenario") && !self.can_cut(&r.id)? {
            return Ok(None);
        }
        if r.kind != "project" || r.id != "index" {
            return Ok(Some(r));
        }
        let v = parse_text(&r.data)?;
        let x = loose(&v);
        let Some(xv @ JsValue::Obj(xo)) = x.as_ref().filter(|x| x.truthy()) else {
            return Ok(Some(r));
        };
        let Some(ps) = xv.get("projects").and_then(JsValue::as_arr) else {
            return Ok(Some(r));
        };
        if ps.iter().all(|p| self.can(p)) {
            return Ok(Some(r));
        }
        let mut cut = xo.clone();
        jsvalue::set(
            &mut cut,
            "projects",
            JsValue::Arr(ps.iter().filter(|p| self.can(p)).cloned().collect()),
        );
        let cut = JsValue::Obj(cut);
        let data = if matches!(v, JsValue::Str(_)) {
            JsValue::Str(cut.stringify()).stringify()
        } else {
            cut.stringify()
        };
        Ok(Some(Rec { data, ..r }))
    }
    /// `keepHidden(sc, data)`
    fn keep_hidden(&self, data: &JsValue) -> R<JsValue> {
        let hidden: Vec<&JsValue> = projects(self.idx.as_ref())?
            .iter()
            .filter(|p| !self.can(p))
            .collect();
        let next = loose(data);
        let Some(nv @ JsValue::Obj(no)) = next.as_ref() else {
            return Ok(data.clone());
        };
        let Some(nps) = nv.get("projects").and_then(JsValue::as_arr) else {
            return Ok(data.clone());
        };
        if hidden.is_empty() {
            return Ok(data.clone());
        }
        let hid: Vec<String> = hidden.iter().map(|p| str_of(p.get("id"))).collect();
        let n = |v: Option<&JsValue>| {
            let f = v.map_or(f64::NAN, JsValue::number);
            if f.is_nan() || f == 0.0 { 0.0 } else { f }
        };
        let old_seq = self.idx.as_ref().and_then(|i| i.get("seq"));
        let mut out = no.clone();
        jsvalue::set(
            &mut out,
            "seq",
            JsValue::Num(n(nv.get("seq")).max(n(old_seq))),
        );
        let mut rows: Vec<JsValue> = nps
            .iter()
            .filter(|p| !p.truthy() || !hid.contains(&str_of(p.get("id"))))
            .cloned()
            .collect();
        rows.extend(hidden.into_iter().cloned());
        jsvalue::set(&mut out, "projects", JsValue::Arr(rows));
        let out = JsValue::Obj(out);
        Ok(if matches!(data, JsValue::Str(_)) {
            JsValue::Str(out.stringify())
        } else {
            out
        })
    }
}

/// `openedUp(old, data)`: an index write that turns an existing project into a demo.
fn opened_up(old: Option<&JsValue>, data: &JsValue) -> R<bool> {
    let mut was: Vec<(String, Option<JsValue>)> = Vec::new();
    for p in projects(old)?.iter().filter(|p| p.truthy()) {
        let (id, kind) = (str_of(p.get("id")), p.get("kind").cloned());
        match was.iter_mut().find(|(k, _)| *k == id) {
            Some(slot) => slot.1 = kind,
            None => was.push((id, kind)),
        }
    }
    let next = loose(data);
    let open = |k: Option<&JsValue>| k.is_some_and(|k| OPEN_KINDS.iter().any(|o| k.is_str(o)));
    Ok(list_of(next.as_ref().and_then(|x| x.get("projects")))?
        .iter()
        .any(|p| {
            p.truthy()
                && is_open(p)
                && was
                    .iter()
                    .find(|(k, _)| *k == str_of(p.get("id")))
                    .is_some_and(|(_, kind)| !open(kind.as_ref()))
        }))
}

/// `ids(x)` of `settleOwners`: the non-open project ids, in order, once each.
fn owned_ids(x: Option<&JsValue>) -> R<Vec<String>> {
    let mut out: Vec<String> = Vec::new();
    for p in projects(x)? {
        if p.truthy() && !is_open(p) {
            let id = str_of(p.get("id"));
            if !out.contains(&id) {
                out.push(id);
            }
        }
    }
    Ok(out)
}

const GRANT_SQL: &str = "INSERT INTO project_access (account_id, project_id, user_id, role, granted_by, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING";

/// `settleOwners(h, user, orgId, old, data)`
fn settle_owners(t: &Tx<'_>, c: &Caller, old: Option<&JsValue>, data: &JsValue) -> R<()> {
    let before = owned_ids(old)?;
    let after = owned_ids(loose(data).as_ref())?;
    for id in after.iter().filter(|id| !before.contains(id)) {
        let u = text(&c.user.id);
        t.run(
            GRANT_SQL,
            &[
                c.onum(),
                text(id),
                u.clone(),
                text("owner"),
                u,
                text(&c.iso()),
            ],
        )?;
    }
    for id in before.iter().filter(|id| !after.contains(id)) {
        t.run(
            "DELETE FROM project_access WHERE account_id = ? AND project_id = ?",
            &[c.onum(), text(id)],
        )?;
    }
    Ok(())
}

/// `refuse(...)`: the plan_audit row (when it can be written), then the 402.
fn refuse(t: &Tx<'_>, c: &Caller, id: &str, p: &JsValue, code: &str, message: &str) -> Oops {
    let subject = match p.get("name").filter(|n| n.truthy()) {
        Some(JsValue::Str(s)) => Some(text(s)),
        Some(JsValue::Num(f)) => Some(SqlValue::number(*f)),
        Some(_) => None, // node:sqlite cannot bind it: the refusal stands without its log row
        None => Some(text(id)),
    };
    if let Some(subject) = subject {
        let tier = t.get(
            "SELECT p.tier FROM accounts a JOIN plans p ON p.tier = a.plan_tier WHERE a.id = ?",
            &[c.onum()],
        );
        if let Ok(Some(tier)) = tier {
            let _logged = t.run(
                r#"INSERT INTO plan_audit (account_id, "user", action, subject, result, message, at, plan_tier, code) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"#,
                &[
                    c.onum(),
                    text(&c.who()),
                    text("write"),
                    subject,
                    text("refuse"),
                    text(message),
                    text(&c.iso()),
                    tier.get("tier").cloned().unwrap_or(SqlValue::Null),
                    text(code),
                ],
            );
        }
    }
    Oops::Http(
        402,
        message.to_string(),
        vec![
            ("allow".into(), "false".into()),
            ("message".into(), json!(message).to_string()),
            (
                "code".into(),
                json!(format!("entitlement_{code}")).to_string(),
            ),
        ],
    )
}

fn sql_string(v: Option<&SqlValue>) -> String {
    match v {
        Some(SqlValue::Text(s)) => s.clone(),
        Some(SqlValue::Integer(i)) => i.to_string(),
        Some(SqlValue::Real(f)) => jsvalue::to_js_string(Some(&JsValue::Num(*f))),
        _ => "null".into(),
    }
}

fn name_or(p: &JsValue, fallback: &str) -> String {
    p.get("name")
        .filter(|n| n.truthy())
        .map_or_else(|| fallback.to_string(), JsValue::string)
}

/// `check(h, user, orgId, id, row, flagsOnly)`
fn check(t: &Tx<'_>, c: &Caller, id: &str, row: &JsValue, flags_only: bool) -> R<Option<Oops>> {
    if flags_only {
        return Ok(None);
    }
    let pid = row.get("plan_id").map_or(f64::NAN, JsValue::number);
    let plan = if pid.is_finite() && pid.fract() == 0.0 {
        t.get(
            "SELECT id, name, archived_at, read_only FROM projects WHERE id = ? AND account_id = ?",
            &[SqlValue::number(pid), c.onum()],
        )?
    } else {
        None
    };
    let Some(plan) = plan else {
        let m = format!(
            "{} has no plan entry. Import it through the plan service (POST /api/orgs/{}/plan/import) first.",
            name_or(row, "This project"),
            c.org
        );
        return Ok(Some(refuse(t, c, id, row, "required", &m)));
    };
    let name = sql_string(plan.get("name"));
    if plan.truthy("archived_at") {
        let m = format!("{name} is archived and read-only. Un-archive it to change it.");
        return Ok(Some(refuse(t, c, id, row, "project_archived", &m)));
    }
    if plan.truthy("read_only") {
        let m = format!(
            "{name} is read-only: it is beyond the plan limit. Archive another project or upgrade to change it."
        );
        return Ok(Some(refuse(t, c, id, row, "project_read_only", &m)));
    }
    Ok(None)
}

/// `entitlement(h, user, orgId, kind, id, data)`: a refusal, or `None` when the write may go on.
fn entitlement(t: &Tx<'_>, c: &Caller, kind: &str, id: &str, data: &JsValue) -> R<Option<Oops>> {
    if kind == "project" {
        if id != "index" {
            return Ok(None);
        }
        let next = loose(data);
        let Some(rows_all) = next
            .as_ref()
            .and_then(|x| x.get("projects"))
            .and_then(JsValue::as_arr)
        else {
            return Ok(None);
        };
        let old = index_of(t, c)?;
        let mut old_rows: Vec<(String, &JsValue)> = Vec::new();
        for p in projects(old.as_ref())?.iter().filter(|p| p.truthy()) {
            let k = str_of(p.get("id"));
            match old_rows.iter_mut().find(|(n, _)| *n == k) {
                Some(slot) => slot.1 = p,
                None => old_rows.push((k, p)),
            }
        }
        let rows: Vec<&JsValue> = rows_all
            .iter()
            .filter(|r| r.truthy() && !r.get("kind").is_some_and(|k| k.is_str("catalog")))
            .collect();
        for (i, row) in rows.iter().enumerate() {
            let prev = old_rows
                .iter()
                .find(|(n, _)| *n == str_of(row.get("id")))
                .map(|(_, p)| *p);
            if prev.is_some_and(|p| p.stringify() == row.stringify()) {
                continue;
            }
            let plan_id = row.get("plan_id").filter(|v| **v != JsValue::Null);
            if prev.is_none()
                && plan_id.is_some()
                && rows
                    .iter()
                    .enumerate()
                    .any(|(j, o)| j != i && str_of(o.get("plan_id")) == str_of(plan_id))
            {
                let m = format!(
                    "{} shares its plan entry with another project: each project takes a slot of its own.",
                    name_or(row, "This project")
                );
                return Ok(Some(refuse(t, c, id, row, "required", &m)));
            }
            let flags = ["archived_at", "updated_at"];
            let flags_only = prev.is_some_and(|p| p.rest_text(&flags) == row.rest_text(&flags));
            if let Some(e) = check(t, c, id, row, flags_only)? {
                return Ok(Some(e));
            }
        }
        return Ok(None);
    }
    if kind == "version" || kind == "scenario" {
        let idx = index_of(t, c)?;
        let cid = id.strip_prefix("live.").unwrap_or(id);
        return match row_of_cutoff(idx.as_ref(), cid)? {
            Some(row) => check(t, c, id, &row, false),
            None => Ok(None),
        };
    }
    Ok(None)
}

const ONE_SQL: &str = "SELECT * FROM records WHERE account_id = ? AND kind = ? AND id = ?";

fn list(t: &Tx<'_>, c: &Caller, kind: &str, project: Option<&str>, q: Option<&str>) -> R<String> {
    let role = member(t, c)?;
    kind_of(kind)?;
    let sc = scope(t, c, &role)?;
    let project = project.filter(|p| !p.is_empty());
    let mut sql = "SELECT * FROM records WHERE account_id = ? AND kind = ?".to_string();
    let mut args = vec![c.onum(), text(kind)];
    if let Some(p) = project {
        sql.push_str(" AND project = ?");
        args.push(text(p));
    }
    sql.push_str(" ORDER BY updated_at DESC");
    let mut rows = Vec::new();
    for r in t.all(&sql, &args)? {
        if let Some(r) = sc.show(Rec::of(&r))?
            && !others_session(&c.user, &r.kind, &r.id)
        {
            rows.push(r);
        }
    }
    if let Some(q) = q.filter(|q| !q.is_empty()) {
        let needle = q.to_lowercase();
        rows.retain(|r| r.data.to_lowercase().contains(&needle));
    }
    let items = rows.iter().map(Rec::json).collect::<R<Vec<_>>>()?;
    Ok(format!("[{}]", items.join(",")))
}

fn get_rec_json(t: &Tx<'_>, c: &Caller, kind: &str, id: &str, optional: bool) -> R<String> {
    let role = member(t, c)?;
    kind_of(kind)?;
    own_session(&c.user, kind, id)?;
    let sc = scope(t, c, &role)?;
    let r = t.get(ONE_SQL, &[c.onum(), text(kind), text(id)])?;
    match r {
        Some(r) => sc
            .show(Rec::of(&r))?
            .ok_or_else(|| http(404, "Not found."))?
            .json(),
        None => {
            if !optional || ((kind == "version" || kind == "scenario") && !sc.can_cut(id)?) {
                return Err(http(404, "Not found."));
            }
            Ok(js::object_raw(vec![
                ("kind".into(), json!(kind).to_string()),
                ("id".into(), json!(id).to_string()),
                ("project".into(), "null".into()),
                ("data".into(), "null".into()),
                ("updatedBy".into(), "null".into()),
                ("updatedAt".into(), "null".into()),
                ("missing".into(), "true".into()),
            ]))
        }
    }
}

fn get_rec(t: &Tx<'_>, c: &Caller, kind: &str, id: &str) -> R<Rec> {
    let role = member(t, c)?;
    kind_of(kind)?;
    own_session(&c.user, kind, id)?;
    let sc = scope(t, c, &role)?;
    let r = t.get(ONE_SQL, &[c.onum(), text(kind), text(id)])?;
    match r {
        Some(r) => sc.show(Rec::of(&r))?.ok_or_else(|| http(404, "Not found.")),
        None => Err(http(404, "Not found.")),
    }
}

fn put(
    t: &Tx<'_>,
    c: &Caller,
    kind: &str,
    id: &str,
    body: &JsValue,
) -> R<(String, Option<String>)> {
    if *body == JsValue::Null {
        return Err(Oops::Internal(
            "TypeError: Cannot destructure property 'project' of 'object null' as it is null."
                .into(),
        ));
    }
    let project = match body.get("project") {
        None | Some(JsValue::Null) => SqlValue::Null,
        Some(p) => text(&p.string()),
    };
    let base = body
        .get("base")
        .filter(|b| **b != JsValue::Null)
        .map(JsValue::string);
    let role = if own_user_setting(&c.user, kind, id) {
        member(t, c)?
    } else {
        writer(t, c)?
    };
    kind_of(kind)?;
    own_session(&c.user, kind, id)?;
    let Some(data) = body.get("data") else {
        return Err(http(400, "Give the record data."));
    };
    let stale = |t: &Tx<'_>, sc: Option<&Scope>| -> R<Option<Oops>> {
        let Some(base) = &base else { return Ok(None) };
        let Some(cur) = t.get(ONE_SQL, &[c.onum(), text(kind), text(id)])? else {
            return Ok(None);
        };
        let cur = Rec::of(&cur);
        if sql_string(Some(&cur.updated_at)) == *base && matches!(cur.updated_at, SqlValue::Text(_))
        {
            return Ok(None);
        }
        let shown = match sc {
            Some(sc) => sc.show(cur)?,
            None => Some(cur),
        };
        let current = match shown {
            Some(r) => r.json()?,
            None => "null".into(),
        };
        Ok(Some(Oops::Http(
            409,
            "Someone else changed this after you opened it.".into(),
            vec![
                ("conflict".into(), "true".into()),
                ("current".into(), current),
            ],
        )))
    };
    let upsert = |t: &Tx<'_>, data: &str| -> R<()> {
        t.run(
            "INSERT INTO records (account_id, kind, id, project, data, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (account_id, kind, id) DO UPDATE SET project = excluded.project, data = excluded.data, updated_by = excluded.updated_by, updated_at = excluded.updated_at",
            &[c.onum(), text(kind), text(id), project.clone(), text(data), text(&c.user.id), text(&c.iso())],
        )?;
        Ok(())
    };
    let gated = kind == "project" || kind == "version" || kind == "scenario";
    if gated || base.is_some() {
        let blocked = in_tx(t, |t| {
            if !gated {
                let e = stale(t, None)?;
                if e.is_none() {
                    upsert(t, &data.stringify())?;
                }
                return Ok(e);
            }
            let sc = scope(t, c, &role)?;
            let index = kind == "project" && id == "index";
            if kind != "project" && !sc.can_cut(id)? {
                return Ok(Some(http(404, "Not found.")));
            }
            let next = if index {
                sc.keep_hidden(data)?
            } else {
                data.clone()
            };
            if index && opened_up(sc.idx.as_ref(), &next)? {
                return Ok(Some(http(
                    403,
                    "Only a new project can be a demo project: share a project from its Share dialog.",
                )));
            }
            let e = match stale(t, Some(&sc))? {
                Some(e) => Some(e),
                None => entitlement(t, c, kind, id, &next)?,
            };
            if e.is_none() {
                upsert(t, &next.stringify())?;
                if index {
                    settle_owners(t, c, sc.idx.as_ref(), &next)?;
                }
            }
            Ok(e)
        })?;
        if let Some(e) = blocked {
            return Err(e);
        }
    } else {
        upsert(t, &data.stringify())?;
    }
    let saved = get_rec(t, c, kind, id)?;
    // index.mjs publish: ENG-004, a saved version is a 'schedule-update' trigger event (an error is logged, never answered)
    if kind == "version" {
        let at = sql_string(Some(&saved.updated_at));
        let r = js::slice_utf16(&format!("{}@{at}", saved.id), 120);
        if let Err(e) = t.get(
            "INSERT INTO trigger_events (account_id, kind, ref, at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id",
            &[c.onum(), text("schedule-update"), text(&r), text(&c.iso())],
        ) {
            eprintln!("{e}");
        }
    }
    let by = if c.user.name.is_empty() {
        c.user.email.as_str()
    } else {
        c.user.name.as_str()
    };
    let ev = js::object_raw(vec![
        ("kind".into(), json!(kind).to_string()),
        ("id".into(), json!(saved.id).to_string()),
        ("project".into(), JsValue::sql(&saved.project).stringify()),
        (
            "updatedAt".into(),
            JsValue::sql(&saved.updated_at).stringify(),
        ),
        (
            "updatedBy".into(),
            JsValue::sql(&saved.updated_by).stringify(),
        ),
        ("by".into(), json!(by).to_string()),
    ]);
    Ok((saved.json()?, Some(ev)))
}

fn remove(t: &Tx<'_>, c: &Caller, kind: &str, id: &str) -> R<(String, Option<String>)> {
    let role = if own_user_setting(&c.user, kind, id) {
        member(t, c)?
    } else {
        writer(t, c)?
    };
    kind_of(kind)?;
    own_session(&c.user, kind, id)?;
    let sc = scope(t, c, &role)?;
    if (kind == "version" || kind == "scenario") && !sc.can_cut(id)? {
        return Err(http(404, "Not found."));
    }
    if kind == "project" && id == "index" && projects(sc.idx.as_ref())?.iter().any(|p| !sc.can(p)) {
        return Err(http(
            403,
            "The project list holds projects of other members: it cannot be deleted.",
        ));
    }
    let r = t.run(
        "DELETE FROM records WHERE account_id = ? AND kind = ? AND id = ?",
        &[c.onum(), text(kind), text(id)],
    )?;
    if r.changes == 0 {
        return Err(http(404, "Not found."));
    }
    let by = if c.user.name.is_empty() {
        c.user.email.as_str()
    } else {
        c.user.name.as_str()
    };
    let ev = js::object_raw(vec![
        ("kind".into(), json!(kind).to_string()),
        ("id".into(), json!(id).to_string()),
        ("deleted".into(), "true".into()),
        ("updatedBy".into(), json!(c.user.id).to_string()),
        ("by".into(), json!(by).to_string()),
    ]);
    Ok((js::object(vec![("deleted".into(), json!(true))]), Some(ev)))
}

/// `access(user, orgId, pid, h)`: the JSON, the owner's id and `canGrant`.
fn access(t: &Tx<'_>, c: &Caller, pid: &str) -> R<(String, Option<String>, bool)> {
    let role = member(t, c)?;
    let sc = scope(t, c, &role)?;
    let p = projects(sc.idx.as_ref())?
        .iter()
        .find(|x| x.truthy() && str_of(x.get("id")) == pid);
    if !p.is_some_and(|p| sc.can(p)) {
        return Err(http(404, "Not found."));
    }
    let q = format!(
        "SELECT a.user_id AS id, a.role, u.email, u.name FROM project_access a JOIN users u ON u.id = a.user_id WHERE a.account_id = ? AND a.project_id = ? ORDER BY u.email{}",
        t.bin()
    );
    let rows = t.all(&q, &[c.onum(), text(pid)])?;
    let owner = rows.iter().find(|r| r.text("role") == "owner");
    let grants: Vec<String> = rows
        .iter()
        .filter(|r| r.text("role") == "grantee")
        .map(Row::json)
        .collect();
    let owner_id = owner.map(|o| o.text("id"));
    let can_grant = c.admin
        || match &owner_id {
            Some(o) => *o == c.user.id,
            None => role == "owner",
        };
    let out = js::object_raw(vec![
        (
            "owner".into(),
            owner.map_or_else(|| "null".into(), Row::json),
        ),
        ("grants".into(), format!("[{}]", grants.join(","))),
        ("canGrant".into(), can_grant.to_string()),
    ]);
    Ok((out, owner_id, can_grant))
}

/// A JS value as node:sqlite binds it (a string or a number; anything else throws).
fn bind(v: &JsValue) -> R<SqlValue> {
    match v {
        JsValue::Str(s) => Ok(text(s)),
        JsValue::Num(f) => Ok(SqlValue::number(*f)),
        _ => Err(Oops::Internal(
            "TypeError: Provided value cannot be bound to SQLite parameter 1.".into(),
        )),
    }
}

/// `grant(user, orgId, pid, memberId, on, opts)` inside its transaction; `manager`: the folder-share path (G42).
pub(crate) fn grant_in(
    t: &Tx<'_>,
    c: &Caller,
    pid: &str,
    member_id: &JsValue,
    on: bool,
    manager: bool,
) -> R<()> {
    in_tx(t, |t| {
        let same = |o: &str| member_id.is_str(o);
        let owner_id;
        if manager {
            member(t, c)?;
            let idx = index_of(t, c)?;
            let found = projects(idx.as_ref())?
                .iter()
                .any(|x| x.truthy() && str_of(x.get("id")) == pid && !is_open(x));
            if !found {
                return Err(http(404, "Not found."));
            }
            if role_in(t, bind(member_id)?, c.onum())?.is_none() {
                return Err(http(
                    404,
                    "That person is not a member of this organisation.",
                ));
            }
            owner_id = t
                .get(
                    "SELECT user_id AS id FROM project_access WHERE account_id = ? AND project_id = ? AND role = 'owner'",
                    &[c.onum(), text(pid)],
                )?
                .map(|o| o.text("id"));
            if owner_id.as_deref().is_some_and(same) {
                return Err(http(400, "The owner always has this project."));
            }
        } else {
            let (_, owner, can_grant) = access(t, c, pid)?;
            if !can_grant {
                return Err(http(
                    403,
                    "Only the owner of this project or an admin can share it.",
                ));
            }
            if role_in(t, bind(member_id)?, c.onum())?.is_none() {
                return Err(http(
                    404,
                    "That person is not a member of this organisation.",
                ));
            }
            if owner.as_deref().is_some_and(same) {
                return Err(http(400, "The owner always has this project."));
            }
            if owner.is_none() && !c.admin {
                let u = text(&c.user.id);
                t.run(
                    GRANT_SQL,
                    &[
                        c.onum(),
                        text(pid),
                        u.clone(),
                        text("owner"),
                        u,
                        text(&c.iso()),
                    ],
                )?;
            }
        }
        let who = bind(member_id)?;
        if on {
            t.run(
                GRANT_SQL,
                &[
                    c.onum(),
                    text(pid),
                    who,
                    text("grantee"),
                    text(&c.user.id),
                    text(&c.iso()),
                ],
            )?;
        } else {
            t.run(
                "DELETE FROM project_access WHERE account_id = ? AND project_id = ? AND user_id = ? AND role = 'grantee'",
                &[c.onum(), text(pid), who],
            )?;
        }
        Ok(())
    })
}

/// The request body as JS reads it (`{}` when there is none).
pub(crate) fn body_of(ctx: &Ctx) -> Result<JsValue, Fail> {
    if ctx.raw_body.is_empty() {
        return Ok(JsValue::Obj(vec![]));
    }
    jsvalue::parse(&ctx.raw_body).map_err(|e| Fail::Internal(e.to_string()))
}

/// Runs one record route; `m`: the capture groups of its pattern.
pub(crate) async fn answer(app: &App, op: Op, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let g = |i: usize| m.get(i).cloned().unwrap_or_default();
    let c = Caller::of(app, ctx, &g(1))?;
    let (a, b) = (g(2), g(3));
    let first = |k: &str| {
        ctx.query
            .iter()
            .find(|(n, _)| n == k)
            .map(|(_, v)| v.clone())
    };
    let (project, q) = (first("project"), first("q"));
    let optional = first("optional").as_deref() == Some("1");
    let body = if op == Op::Put {
        body_of(ctx)?
    } else {
        JsValue::Null
    };
    let org_id = c.onum().as_i64();
    let res = app
        .db
        .call(move |t| match op {
            Op::List => Ok((list(t, &c, &a, project.as_deref(), q.as_deref())?, None)),
            Op::Get => Ok((get_rec_json(t, &c, &a, &b, optional)?, None)),
            Op::Put => put(t, &c, &a, &b, &body),
            Op::Delete => remove(t, &c, &a, &b),
            Op::Access => Ok((access(t, &c, &a)?.0, None)),
            Op::Grant | Op::Revoke => {
                grant_in(t, &c, &a, &JsValue::Str(b), op == Op::Grant, false)?;
                Ok((access(t, &c, &a)?.0, None))
            }
        })
        .await;
    match res {
        Ok((json, ev)) => {
            if let (Some(oid), Some(ev)) = (org_id, ev) {
                crate::collab::publish(&crate::collab::Svc::of(app), oid, "record", &ev, None)
                    .await;
            }
            reply(Ok(json))
        }
        Err(e) => reply(Err(e)),
    }
}
