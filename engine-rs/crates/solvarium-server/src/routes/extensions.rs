//! Port of `server/extensions.mjs` (`extensionRoutes`, PLG-040 / PLG-041): the organisation's extension store (packages, immutable
//! versions, one live version, fork with an upstream link, update notices, 30-day retention), its `storage.org` tier, the F172 policy
//! and the instance-wide kill list. The manifest, policy and scan rules are the app's own, ported in [`super::plugins`]. Every write
//! is an `extension` row in the audit trail; a failing audit write is swallowed, as Node's `.catch(console.error)`. A route runs on
//! one connection (`db.call`), with `BEGIN IMMEDIATE` where Node takes `db.tx` + `lockAccount`.

use super::plugins::{self as pl, Files, Kill};
use super::records::{Caller, Oops, R, body_of, http, in_tx, reply, role_in};
use super::share::{Row as Audit, trail};
use crate::db::{Row, SqlValue, Tx};
use crate::jsvalue::{self, JsValue, set};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::{js, migrate};
use std::cmp::Ordering;

pub(crate) const KEEP_DAYS: i64 = 30;
const DAY_MS: i64 = 86_400_000;
const MAX_VALUE: usize = 64 * 1024;
const MAX_EXT_DATA: usize = 5 * 1024 * 1024;

/// The routes of `extensionRoutes(x)`, in table order.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Op {
    /// GET /api/orgs/:org/extensions
    List,
    /// GET /api/orgs/:org/extensions/policy
    Policy,
    /// PUT /api/orgs/:org/extensions/policy
    SetPolicy,
    /// GET /api/orgs/:org/extensions/updates
    Updates,
    /// GET /api/orgs/:org/extensions/:key/versions
    Versions,
    /// POST /api/orgs/:org/extensions/:key/versions
    CreateVersion,
    /// GET /api/orgs/:org/extensions/:key/versions/:version
    Version,
    /// POST /api/orgs/:org/extensions/:key/deploy
    Deploy,
    /// POST /api/orgs/:org/extensions/:key/rollback
    Rollback,
    /// POST /api/orgs/:org/extensions/:key/fork
    Fork,
    /// POST /api/orgs/:org/extensions/:key/restore
    Restore,
    /// GET /api/orgs/:org/extensions/:key/export
    Export,
    /// DELETE /api/orgs/:org/extensions/:key
    Remove,
    /// GET /api/orgs/:org/extensions/:key/storage/:name
    GetData,
    /// PUT /api/orgs/:org/extensions/:key/storage/:name
    PutData,
    /// GET /api/extensions/kill-list
    KillList,
    /// POST /api/extensions/kill-list
    Kill,
    /// DELETE /api/extensions/kill-list/:key
    Unkill,
}

pub(crate) fn text(s: &str) -> SqlValue {
    SqlValue::Text(s.to_string())
}
pub(crate) fn s(v: &str) -> JsValue {
    JsValue::Str(v.to_string())
}
pub(crate) fn n(v: f64) -> JsValue {
    JsValue::Num(v)
}
pub(crate) fn obj(pairs: Vec<(&str, JsValue)>) -> JsValue {
    JsValue::Obj(pairs.into_iter().map(|(k, v)| (k.to_string(), v)).collect())
}
/// `row[col]` as a JS value
pub(crate) fn col(r: &Row, c: &str) -> JsValue {
    r.get(c).map_or(JsValue::Null, JsValue::sql)
}
/// `row[col] || null`
pub(crate) fn or_null(r: &Row, c: &str) -> JsValue {
    if r.truthy(c) {
        col(r, c)
    } else {
        JsValue::Null
    }
}
/// `JSON.parse(row[col])` of a stored JSON column
pub(crate) fn parsed(r: &Row, c: &str) -> R<JsValue> {
    jsvalue::parse(&r.text(c)).map_err(|e| Oops::Internal(e.to_string()))
}
/// `body[k]` where the body may be `null` (a TypeError there)
pub(crate) fn fld<'a>(body: &'a JsValue, k: &str) -> R<Option<&'a JsValue>> {
    body.prop(k).map_err(Oops::Internal)
}
/// `user.email || String(user.id)`
pub(crate) fn who(c: &Caller) -> String {
    if c.user.email.is_empty() {
        c.user.id.clone()
    } else {
        c.user.email.clone()
    }
}
/// `Object.keys(detail).length ? JSON.stringify(detail) : null` of audit.mjs
pub(crate) fn detail_text(d: Option<JsValue>) -> Option<String> {
    match d {
        Some(JsValue::Obj(p)) if !p.is_empty() => Some(JsValue::Obj(p).stringify()),
        _ => None,
    }
}
fn strs(v: &[String]) -> JsValue {
    JsValue::Arr(v.iter().map(|x| s(x)).collect())
}

fn role(t: &Tx<'_>, c: &Caller) -> R<String> {
    role_in(t, text(&c.user.id), c.onum())?.ok_or_else(|| http(404, "Not found."))
}
fn writer(t: &Tx<'_>, c: &Caller) -> R<()> {
    let r = role(t, c)?;
    if r != "owner" && r != "editor" {
        return Err(http(403, "Only an owner or an editor changes extensions."));
    }
    Ok(())
}
fn owner(t: &Tx<'_>, c: &Caller) -> R<()> {
    if role(t, c)? != "owner" {
        return Err(http(
            403,
            "Only an owner deploys, rolls back or removes an extension.",
        ));
    }
    Ok(())
}
pub(crate) fn key_of(k: &str) -> R<()> {
    if pl::is_key(k) {
        Ok(())
    } else {
        Err(http(404, "Not found."))
    }
}
fn pkg_row(t: &Tx<'_>, org: &SqlValue, key: &str) -> R<Option<Row>> {
    Ok(t.get(
        "SELECT * FROM ext_packages WHERE account_id = ? AND key = ?",
        &[org.clone(), text(key)],
    )?)
}
pub(crate) fn versions_of(t: &Tx<'_>, org: &SqlValue, key: &str) -> R<Vec<String>> {
    let mut v: Vec<String> = t
        .all(
            "SELECT version FROM ext_versions WHERE account_id = ? AND key = ?",
            &[org.clone(), text(key)],
        )?
        .iter()
        .map(|r| r.text("version"))
        .collect();
    pl::sort_semver(&mut v);
    Ok(v)
}
pub(crate) fn policy_of(t: &Tx<'_>, org: &SqlValue) -> R<JsValue> {
    let r = t.get(
        "SELECT data FROM ext_policy WHERE account_id = ?",
        std::slice::from_ref(org),
    )?;
    let data = match r {
        Some(r) => Some(parsed(&r, "data")?),
        None => None,
    };
    Ok(pl::normalize_policy(data.as_ref()))
}
fn kill_rows(t: &Tx<'_>) -> R<Vec<(Kill, String)>> {
    Ok(t.all(
        "SELECT key, version, reason, added_at FROM ext_kill ORDER BY key, version",
        &[],
    )?
    .iter()
    .map(|r| {
        (
            Kill {
                key: r.text("key"),
                version: r.text("version"),
                reason: r.text("reason"),
            },
            r.text("added_at"),
        )
    })
    .collect())
}
fn kill_json(rows: &[(Kill, String)]) -> JsValue {
    JsValue::Arr(
        rows.iter()
            .map(|(k, at)| {
                obj(vec![
                    ("key", s(&k.key)),
                    ("version", s(&k.version)),
                    ("reason", s(&k.reason)),
                    ("at", s(at)),
                ])
            })
            .collect(),
    )
}
fn kills(rows: Vec<(Kill, String)>) -> Vec<Kill> {
    rows.into_iter().map(|(k, _)| k).collect()
}
/// `verifiedKey(db, key)` of publicStore.mjs
pub(crate) fn verified_key(t: &Tx<'_>, key: &str) -> R<bool> {
    let r = t.get(
        "SELECT a.verified FROM pub_listings l JOIN pub_authors a ON a.user_id = l.user_id WHERE l.key = ?",
        &[text(key)],
    )?;
    Ok(r.is_some_and(|r| {
        col(&r, "verified").number() != 0.0 && !col(&r, "verified").number().is_nan()
    }))
}
/// `trust(p, kill)`: (company, verified)
fn trust(t: &Tx<'_>, p: &Row) -> R<(bool, bool)> {
    let company = col(p, "imported").number() == 0.0;
    let verified = p.text("source") == "public" && verified_key(t, &p.text("key"))?;
    Ok((company, verified))
}

/// `log(user, org, what, key, version, detail)`: an `extension` row; a failure is swallowed.
pub(crate) fn log(
    t: &Tx<'_>,
    c: &Caller,
    what: &str,
    key: &str,
    version: Option<&str>,
    detail: Option<JsValue>,
) {
    let subject = format!(
        "{what} {key}{}",
        version
            .filter(|v| !v.is_empty())
            .map(|v| format!("@{v}"))
            .unwrap_or_default()
    );
    let row = Audit {
        action: "extension",
        project: None,
        subject: Some(&subject),
        message: None,
        detail: detail_text(detail),
    };
    if let Err(e) = trail(t, c.onum(), &c.user, row, &c.iso()) {
        eprintln!("{e:?}");
    }
}

fn iso_at(ms: i64) -> String {
    migrate::iso_from_ms(ms)
}

/// `purge(org)`: drops what was removed more than KEEP_DAYS ago.
fn purge(t: &Tx<'_>, c: &Caller) -> R<()> {
    let cut = iso_at((c.clock)() - KEEP_DAYS * DAY_MS);
    let gone = t.all(
        "SELECT key FROM ext_packages WHERE account_id = ? AND removed_at IS NOT NULL AND removed_at < ?",
        &[c.onum(), text(&cut)],
    )?;
    for g in gone {
        let key = g.text("key");
        in_tx(t, |t| {
            for tb in ["ext_versions", "ext_data", "ext_packages"] {
                t.run(
                    &format!("DELETE FROM {tb} WHERE account_id = ? AND key = ?"),
                    &[c.onum(), text(&key)],
                )?;
            }
            Ok(())
        })?;
    }
    Ok(())
}

/// `view(p, ctx)`
fn view(t: &Tx<'_>, p: &Row, ctx: Option<(&JsValue, &[Kill])>) -> R<JsValue> {
    let org = p.get("account_id").cloned().unwrap_or(SqlValue::Null);
    let key = p.text("key");
    let versions = versions_of(t, &org, &key)?;
    let latest = versions.last().map_or(JsValue::Null, |v| s(v));
    let mut out = vec![
        ("key".to_string(), col(p, "key")),
        ("name".into(), col(p, "name")),
        ("live".into(), or_null(p, "live_version")),
        ("liveAt".into(), or_null(p, "live_at")),
        ("liveBy".into(), or_null(p, "live_by")),
        ("versions".into(), strs(&versions)),
        ("latest".into(), latest),
        (
            "imported".into(),
            JsValue::Bool(col(p, "imported").number() != 0.0),
        ),
        ("source".into(), or_null(p, "source")),
        ("removedAt".into(), or_null(p, "removed_at")),
        ("createdBy".into(), col(p, "created_by")),
        ("createdAt".into(), col(p, "created_at")),
    ];
    if let (true, Some((policy, kill))) = (p.truthy("live_version"), ctx) {
        let r = t
            .get(
                "SELECT manifest FROM ext_versions WHERE account_id = ? AND key = ? AND version = ?",
                &[org.clone(), text(&key), text(&p.text("live_version"))],
            )?
            .ok_or_else(|| Oops::Internal("TypeError: Cannot read properties of undefined (reading 'manifest')".into()))?;
        let lm = parsed(&r, "manifest")?;
        let (company, verified) = trust(t, p)?;
        let refused = match pl::refusal(&lm, policy, company, verified, kill) {
            Some(j) => jsvalue::parse(&j).map_err(|e| Oops::Internal(e.to_string()))?,
            None => JsValue::Null,
        };
        out.push(("refused".into(), refused));
    }
    if p.truthy("removed_at") {
        let at = jsvalue::date_parse(&p.text("removed_at")) + (KEEP_DAYS * DAY_MS) as f64;
        if at.is_nan() {
            return Err(Oops::Internal("RangeError: Invalid time value".into()));
        }
        out.push(("purgeAt".into(), s(&jsvalue::to_iso(at))));
    }
    if p.truthy("upstream_key") {
        let up_key = p.text("upstream_key");
        let up = pkg_row(t, &org, &up_key)?;
        let up_now = match up {
            Some(u) if !u.truthy("removed_at") => {
                if u.truthy("live_version") {
                    Some(u.text("live_version"))
                } else {
                    versions_of(t, &org, &u.text("key"))?.last().cloned()
                }
            }
            _ => None,
        };
        let up_version = col(p, "upstream_version");
        let newer = up_now.as_deref().is_some_and(|x| {
            !x.is_empty() && pl::semver_cmp(x, &up_version.string()) == Ordering::Greater
        });
        out.push((
            "upstream".into(),
            obj(vec![
                ("key", s(&up_key)),
                ("version", up_version),
                ("now", up_now.map_or(JsValue::Null, |x| s(&x))),
                ("newer", JsValue::Bool(newer)),
            ]),
        ));
    }
    Ok(JsValue::Obj(out))
}

fn list(t: &Tx<'_>, c: &Caller, removed: bool) -> R<JsValue> {
    role(t, c)?;
    purge(t, c)?;
    let q = format!(
        "SELECT * FROM ext_packages WHERE account_id = ?{} ORDER BY key",
        if removed {
            ""
        } else {
            " AND removed_at IS NULL"
        }
    );
    let rows = t.all(&q, &[c.onum()])?;
    let policy = policy_of(t, &c.onum())?;
    let kill = kills(kill_rows(t)?);
    let mut packages = vec![];
    for p in &rows {
        packages.push(view(t, p, Some((&policy, &kill)))?);
    }
    Ok(obj(vec![
        ("packages", JsValue::Arr(packages)),
        ("policy", policy),
    ]))
}

/// The refusal of a version before it is stored, or the decoded files (`createVersion` up to the scan).
pub(crate) struct Checked {
    pub manifest: JsValue,
    pub files: Files,
    pub size: usize,
    pub scanned: usize,
}

/// The `{ errors }` extra of a refusal.
fn errors_extra(e: &[String]) -> Vec<(String, String)> {
    vec![(
        "errors".into(),
        JsValue::Arr(e.iter().map(|x| s(x)).collect()).stringify(),
    )]
}

/// filesError, validateManifest, size and the scan of a decoded package (shared with the public store's submit). `refused` runs
/// when the scan refuses (the org store logs it), before the 422.
pub(crate) fn check_package(
    m: &JsValue,
    files: Files,
    key: &str,
    refused: impl FnOnce(&[pl::Finding]),
) -> R<Checked> {
    let fe = pl::files_error(&files);
    if let Some(first) = fe.first() {
        return Err(Oops::Http(400, first.clone(), errors_extra(&fe)));
    }
    let v = pl::validate_manifest(m, Some(&files))?;
    if let Some(first) = v.first() {
        return Err(Oops::Http(400, first.clone(), errors_extra(&v)));
    }
    let size: usize = files.iter().map(|(_, b)| b.len()).sum();
    if size > pl::MAX_PACKAGE_BYTES {
        return Err(http(413, "The package is too large."));
    }
    let (findings, scanned) = pl::scan_package(m, &files);
    if !findings.is_empty() {
        refused(&findings);
        let version = m
            .get("version")
            .map(JsValue::string)
            .unwrap_or_else(|| "undefined".into());
        let list: Vec<String> = findings
            .iter()
            .take(3)
            .map(|f| format!("{} in {} line {}", f.rule, f.file, f.line))
            .collect();
        let msg = format!(
            "The static scan refused {key}@{version}: {}.",
            list.join("; ")
        );
        return Err(Oops::Http(
            422,
            msg,
            vec![("findings".into(), findings_json(&findings).stringify())],
        ));
    }
    Ok(Checked {
        manifest: m.clone(),
        files,
        size,
        scanned,
    })
}

pub(crate) fn findings_json(f: &[pl::Finding]) -> JsValue {
    JsValue::Arr(
        f.iter()
            .map(|f| {
                obj(vec![
                    ("file", s(&f.file)),
                    ("line", n(f.line as f64)),
                    ("rule", s(&f.rule)),
                ])
            })
            .collect(),
    )
}

/// `createVersion(user, org, key, body, { source })` -> `{ key, version, size }`
pub(crate) fn create_version(
    t: &Tx<'_>,
    c: &Caller,
    key: &str,
    body: &JsValue,
    public: bool,
) -> R<JsValue> {
    writer(t, c)?;
    key_of(key)?;
    let m = fld(body, "manifest")?.cloned().unwrap_or(JsValue::Null);
    if !m.is_object() || !m.get("key").is_some_and(|k| k.is_str(key)) {
        return Err(http(400, &format!("The manifest key must be {key}.")));
    }
    let files = match body.get("files") {
        None | Some(JsValue::Null) => vec![],
        Some(f) => pl::decode(f).map_err(|e| http(400, &e))?,
    };
    let version = m.get("version").map(JsValue::string).unwrap_or_default();
    let ck = check_package(&m, files, key, |f| {
        let first: Vec<pl::Finding> = f
            .iter()
            .take(20)
            .map(|x| pl::Finding {
                file: x.file.clone(),
                line: x.line,
                rule: x.rule.clone(),
            })
            .collect();
        log(
            t,
            c,
            "refused",
            key,
            Some(&version),
            Some(obj(vec![("findings", findings_json(&first))])),
        );
    })?;
    let notes = match body.get("notes") {
        None | Some(JsValue::Null) => SqlValue::Null,
        Some(v) => text(&js::slice_utf16(&v.string(), 4000)),
    };
    let name = js::slice_utf16(
        &m.get("name")
            .map(JsValue::string)
            .unwrap_or_else(|| "undefined".into()),
        80,
    );
    let imported = body.get("imported").is_some_and(JsValue::truthy) || public;
    in_tx(t, |t| {
        let org = c.onum();
        let p = pkg_row(t, &org, key)?;
        if p.as_ref().is_some_and(|p| p.truthy("removed_at")) {
            return Err(http(
                409,
                &format!("{key} was removed: restore it before you add a version."),
            ));
        }
        let vs = versions_of(t, &org, key)?;
        if vs.contains(&version) {
            return Err(http(
                409,
                &format!(
                    "{key}@{version} exists: a version never changes. Give the new one a higher number."
                ),
            ));
        }
        if let Some(last) = vs.last()
            && pl::semver_cmp(&version, last) == Ordering::Less
        {
            return Err(http(
                409,
                &format!("The new version must be higher than {last}."),
            ));
        }
        if let Some(p) = &p {
            let had = p.truthy("source").then(|| p.text("source"));
            if had.as_deref() != public.then_some("public") {
                return Err(http(
                    409,
                    &if public {
                        format!(
                            "Your organisation has its own {key}: the public one cannot be installed over it."
                        )
                    } else {
                        format!(
                            "{key} came from the public store: its new versions come from there."
                        )
                    },
                ));
            }
            t.run(
                "UPDATE ext_packages SET name = ? WHERE account_id = ? AND key = ?",
                &[text(&name), org.clone(), text(key)],
            )?;
        } else {
            t.run(
                "INSERT INTO ext_packages (account_id, key, name, imported, source, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                &[
                    org.clone(),
                    text(key),
                    text(&name),
                    SqlValue::Integer(i64::from(imported)),
                    if public { text("public") } else { SqlValue::Null },
                    text(&who(c)),
                    text(&c.iso()),
                ],
            )?;
        }
        let scan = obj(vec![
            ("ok", JsValue::Bool(true)),
            ("scanned", n(ck.scanned as f64)),
            ("at", s(&c.iso())),
        ])
        .stringify();
        t.run(
            "INSERT INTO ext_versions (account_id, key, version, manifest, files, size, notes, scan, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            &[
                org,
                text(key),
                text(&version),
                text(&ck.manifest.stringify()),
                text(&pl::files_json(&ck.files)),
                SqlValue::Integer(ck.size as i64),
                notes.clone(),
                text(&scan),
                text(&who(c)),
                text(&c.iso()),
            ],
        )?;
        Ok(())
    })?;
    let scopes = m
        .get("scopes")
        .filter(|x| x.truthy())
        .cloned()
        .unwrap_or(JsValue::Arr(vec![]));
    log(
        t,
        c,
        "version",
        key,
        Some(&version),
        Some(obj(vec![("size", n(ck.size as f64)), ("scopes", scopes)])),
    );
    Ok(obj(vec![
        ("key", s(key)),
        (
            "version",
            m.get("version").cloned().unwrap_or(JsValue::Null),
        ),
        ("size", n(ck.size as f64)),
    ]))
}

fn versions(t: &Tx<'_>, c: &Caller, key: &str) -> R<JsValue> {
    role(t, c)?;
    key_of(key)?;
    if pkg_row(t, &c.onum(), key)?.is_none() {
        return Err(http(404, "Not found."));
    }
    let rows = t.all(
        "SELECT version, manifest, size, notes, scan, created_by, created_at FROM ext_versions WHERE account_id = ? AND key = ?",
        &[c.onum(), text(key)],
    )?;
    let mut out: Vec<(String, JsValue)> = vec![];
    for r in &rows {
        let m = parsed(r, "manifest")?;
        let scan = if r.truthy("scan") {
            parsed(r, "scan")?
        } else {
            JsValue::Null
        };
        let v = obj(vec![
            ("version", col(r, "version")),
            ("size", n(col(r, "size").number())),
            ("notes", col(r, "notes")),
            (
                "scopes",
                m.get("scopes")
                    .filter(|x| x.truthy())
                    .cloned()
                    .unwrap_or(JsValue::Arr(vec![])),
            ),
            ("scan", scan),
            ("createdBy", col(r, "created_by")),
            ("createdAt", col(r, "created_at")),
        ]);
        out.push((r.text("version"), v));
    }
    out.sort_by(|a, b| pl::semver_cmp(&a.0, &b.0));
    Ok(obj(vec![(
        "versions",
        JsValue::Arr(out.into_iter().map(|(_, v)| v).collect()),
    )]))
}

fn version(t: &Tx<'_>, c: &Caller, key: &str, v: &str) -> R<JsValue> {
    role(t, c)?;
    key_of(key)?;
    let r = t
        .get(
            "SELECT * FROM ext_versions WHERE account_id = ? AND key = ? AND version = ?",
            &[c.onum(), text(key), text(v)],
        )?
        .ok_or_else(|| http(404, "Not found."))?;
    Ok(obj(vec![
        ("key", s(key)),
        ("version", col(&r, "version")),
        ("manifest", parsed(&r, "manifest")?),
        ("files", parsed(&r, "files")?),
        ("notes", col(&r, "notes")),
        ("createdBy", col(&r, "created_by")),
        ("createdAt", col(&r, "created_at")),
    ]))
}

fn deploy(
    t: &Tx<'_>,
    c: &Caller,
    key: &str,
    version: &str,
    consent: bool,
    what: &str,
) -> R<JsValue> {
    let out = in_tx(t, |t| {
        let org = c.onum();
        let p = pkg_row(t, &org, key)?.ok_or_else(|| http(404, "Not found."))?;
        if p.truthy("removed_at") {
            return Err(http(409, &format!("{key} was removed: restore it first.")));
        }
        let q =
            "SELECT manifest FROM ext_versions WHERE account_id = ? AND key = ? AND version = ?";
        let r = t
            .get(q, &[org.clone(), text(key), text(version)])?
            .ok_or_else(|| {
                http(
                    404,
                    &format!(
                        "{key}@{} is not a version of this extension.",
                        if version.is_empty() { "?" } else { version }
                    ),
                )
            })?;
        let m = parsed(&r, "manifest")?;
        let was = if p.truthy("live_version") {
            let w = t
                .get(q, &[org.clone(), text(key), text(&p.text("live_version"))])?
                .ok_or_else(|| {
                    Oops::Internal(
                        "TypeError: Cannot read properties of undefined (reading 'manifest')"
                            .into(),
                    )
                })?;
            parsed(&w, "manifest")?
        } else {
            obj(vec![("scopes", JsValue::Arr(vec![]))])
        };
        let policy = policy_of(t, &org)?;
        let kill = kills(kill_rows(t)?);
        let (company, verified) = trust(t, &p)?;
        if let Some(no) = pl::refusal(&m, &policy, company, verified, &kill) {
            let no = jsvalue::parse(&no).map_err(|e| Oops::Internal(e.to_string()))?;
            let msg = no.get("message").map(JsValue::string).unwrap_or_default();
            let code = no.get("code").cloned().unwrap_or(JsValue::Null).stringify();
            return Err(Oops::Http(403, msg, vec![("code".into(), code)]));
        }
        let had: Vec<JsValue> = was
            .get("scopes")
            .filter(|x| x.truthy())
            .and_then(JsValue::as_arr)
            .cloned()
            .unwrap_or_default();
        let added: Vec<JsValue> = match m.get("scopes").filter(|x| x.truthy()) {
            Some(JsValue::Arr(a)) => a.iter().filter(|x| !had.contains(x)).cloned().collect(),
            _ => vec![],
        };
        if !added.is_empty() && !consent {
            let names: Vec<String> = added.iter().map(JsValue::string).collect();
            let tiers = format!(
                "[{}]",
                added
                    .iter()
                    .map(pl::scope_tier_json)
                    .collect::<Vec<_>>()
                    .join(",")
            );
            return Err(Oops::Http(
                409,
                format!(
                    "{key}@{version} asks for new permissions: {}. An owner must consent before it goes live.",
                    names.join(", ")
                ),
                vec![
                    ("consent".into(), "true".into()),
                    ("added".into(), JsValue::Arr(added.clone()).stringify()),
                    ("tiers".into(), tiers),
                ],
            ));
        }
        t.run(
            "UPDATE ext_packages SET live_version = ?, live_at = ?, live_by = ? WHERE account_id = ? AND key = ?",
            &[text(version), text(&c.iso()), text(&who(c)), org, text(key)],
        )?;
        Ok(obj(vec![
            ("key", s(key)),
            ("live", s(version)),
            ("previous", or_null(&p, "live_version")),
            ("added", JsValue::Arr(added)),
        ]))
    })?;
    let detail = obj(vec![
        (
            "previous",
            out.get("previous").cloned().unwrap_or(JsValue::Null),
        ),
        ("added", out.get("added").cloned().unwrap_or(JsValue::Null)),
    ]);
    log(t, c, what, key, Some(version), Some(detail));
    Ok(out)
}

fn rollback(t: &Tx<'_>, c: &Caller, key: &str, body: &JsValue) -> R<JsValue> {
    owner(t, c)?;
    key_of(key)?;
    let p = pkg_row(t, &c.onum(), key)?.ok_or_else(|| http(404, "Not found."))?;
    if !p.truthy("live_version") {
        return Err(http(
            409,
            &format!("{key} has no live version to roll back from."),
        ));
    }
    let live = p.text("live_version");
    let vs = versions_of(t, &c.onum(), key)?;
    let target = match fld(body, "version")?.filter(|v| v.truthy()) {
        Some(v) => Some(v.string()),
        None => vs
            .iter()
            .rfind(|v| pl::semver_cmp(v, &live) == Ordering::Less)
            .cloned(),
    };
    let Some(target) = target else {
        return Err(http(
            409,
            &format!("{key}@{live} is the oldest version: there is nothing to roll back to."),
        ));
    };
    if pl::semver_cmp(&target, &live) != Ordering::Less {
        return Err(http(
            409,
            &format!("A rollback goes to an older version than {live}."),
        ));
    }
    let consent = matches!(body.get("consent"), Some(JsValue::Bool(true)));
    deploy(t, c, key, &target, consent, "rollback")
}

fn fork(t: &Tx<'_>, c: &Caller, key: &str, body: &JsValue) -> R<JsValue> {
    writer(t, c)?;
    key_of(key)?;
    let to = match fld(body, "key")?.filter(|v| v.truthy()) {
        Some(v) => v.string(),
        None => String::new(),
    };
    if !pl::is_key(&to) {
        return Err(http(
            400,
            "The copy needs its own key, like acme.lookahead-site.",
        ));
    }
    let asked = body
        .get("version")
        .filter(|v| v.truthy())
        .map(JsValue::string);
    let out = in_tx(t, |t| {
        let org = c.onum();
        let p = pkg_row(t, &org, key)?
            .filter(|p| !p.truthy("removed_at"))
            .ok_or_else(|| http(404, "Not found."))?;
        if pkg_row(t, &org, &to)?.is_some() {
            return Err(http(409, &format!("{to} exists in this organisation.")));
        }
        let from = match asked.clone() {
            Some(v) => Some(v),
            None if p.truthy("live_version") => Some(p.text("live_version")),
            None => versions_of(t, &org, key)?.last().cloned(),
        }
        .filter(|v| !v.is_empty());
        let r = match &from {
            Some(f) => t.get(
                "SELECT * FROM ext_versions WHERE account_id = ? AND key = ? AND version = ?",
                &[org.clone(), text(key), text(f)],
            )?,
            None => None,
        };
        let Some(r) = r else {
            return Err(http(
                404,
                &format!(
                    "{key}@{} is not a version of this extension.",
                    from.as_deref().unwrap_or("?")
                ),
            ));
        };
        let from = from.unwrap_or_default();
        let m = parsed(&r, "manifest")?;
        let free = pl::licence_permits_fork(m.get("licence"));
        let imported = col(&p, "imported").number() != 0.0;
        let licence = m.get("licence").filter(|l| l.truthy());
        if imported && !free {
            let l = licence.map_or_else(|| "none given".to_string(), JsValue::string);
            return Err(Oops::Http(
                403,
                format!(
                    "The licence of {key} ({l}) does not allow a customised copy. Ask its author."
                ),
                vec![(
                    "licence".into(),
                    licence.cloned().unwrap_or(JsValue::Null).stringify(),
                )],
            ));
        }
        let mut copy = match m.clone() {
            JsValue::Obj(o) => o,
            _ => vec![],
        };
        let name = js::slice_utf16(
            &format!("{} (custom)", jsvalue::to_js_string(m.get("name"))),
            80,
        );
        set(&mut copy, "key", s(&to));
        set(&mut copy, "name", s(&name));
        let copy = JsValue::Obj(copy);
        if !pl::validate_manifest(&copy, None)?.is_empty() {
            return Err(http(400, "The copy is not a valid manifest."));
        }
        t.run(
            "INSERT INTO ext_packages (account_id, key, name, imported, upstream_key, upstream_version, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            &[org.clone(), text(&to), text(&name), SqlValue::Integer(i64::from(imported)), text(key), text(&from), text(&who(c)), text(&c.iso())],
        )?;
        t.run(
            "INSERT INTO ext_versions (account_id, key, version, manifest, files, size, notes, scan, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            &[
                org,
                text(&to),
                text(&from),
                text(&copy.stringify()),
                r.get("files").cloned().unwrap_or(SqlValue::Null),
                r.get("size").cloned().unwrap_or(SqlValue::Null),
                text(&format!("Customised from {key}@{from}")),
                r.get("scan").cloned().unwrap_or(SqlValue::Null),
                text(&who(c)),
                text(&c.iso()),
            ],
        )?;
        Ok(obj(vec![
            ("key", s(&to)),
            ("version", s(&from)),
            (
                "upstream",
                obj(vec![("key", s(key)), ("version", s(&from))]),
            ),
            ("republish", JsValue::Bool(free || !imported)),
        ]))
    })?;
    let v = out.get("version").map(JsValue::string).unwrap_or_default();
    log(t, c, "fork", key, Some(&v), Some(obj(vec![("to", s(&to))])));
    Ok(out)
}

fn updates(t: &Tx<'_>, c: &Caller, installed: Option<&str>) -> R<JsValue> {
    role(t, c)?;
    let mut have: Vec<(String, String)> = vec![];
    for part in installed.unwrap_or("").split(',') {
        let p = js::trim(part);
        if p.is_empty() {
            continue;
        }
        let (k, v) = match p.rfind('@') {
            Some(i) => (p[..i].to_string(), p[i + 1..].to_string()),
            // lastIndexOf -1: slice(0, -1) and slice(0)
            None => (
                p.chars().take(p.chars().count() - 1).collect(),
                p.to_string(),
            ),
        };
        if pl::is_key(&k) && pl::is_semver(&v) {
            match have.iter_mut().find(|(x, _)| *x == k) {
                Some(slot) => slot.1 = v,
                None => have.push((k, v)),
            }
        }
    }
    let all = list(t, c, false)?;
    let pkgs = all
        .get("packages")
        .and_then(JsValue::as_arr)
        .cloned()
        .unwrap_or_default();
    let mut ups = vec![];
    let mut upstream = vec![];
    for p in &pkgs {
        let key = p.get("key").map(JsValue::string).unwrap_or_default();
        if let Some(JsValue::Str(live)) = p.get("live")
            && let Some((_, h)) = have.iter().find(|(k, _)| *k == key)
            && pl::semver_cmp(live, h) == Ordering::Greater
        {
            ups.push(obj(vec![
                ("key", s(&key)),
                ("name", p.get("name").cloned().unwrap_or(JsValue::Null)),
                ("installed", s(h)),
                ("live", s(live)),
            ]));
        }
        if let Some(u) = p
            .get("upstream")
            .filter(|u| u.get("newer").is_some_and(JsValue::truthy))
        {
            let g = |k: &str| u.get(k).cloned().unwrap_or(JsValue::Null);
            upstream.push(obj(vec![
                ("key", s(&key)),
                ("name", p.get("name").cloned().unwrap_or(JsValue::Null)),
                ("upstream", g("key")),
                ("from", g("version")),
                ("now", g("now")),
            ]));
        }
    }
    Ok(obj(vec![
        ("updates", JsValue::Arr(ups)),
        ("upstream", JsValue::Arr(upstream)),
    ]))
}

fn remove(t: &Tx<'_>, c: &Caller, key: &str) -> R<JsValue> {
    owner(t, c)?;
    key_of(key)?;
    let r = t.run(
        "UPDATE ext_packages SET removed_at = ?, live_version = NULL WHERE account_id = ? AND key = ? AND removed_at IS NULL",
        &[text(&c.iso()), c.onum(), text(key)],
    )?;
    if r.changes == 0 {
        return Err(http(404, "Not found."));
    }
    log(
        t,
        c,
        "remove",
        key,
        None,
        Some(obj(vec![("keepDays", n(KEEP_DAYS as f64))])),
    );
    Ok(obj(vec![
        ("key", s(key)),
        ("removed", JsValue::Bool(true)),
        ("keepDays", n(KEEP_DAYS as f64)),
    ]))
}

fn restore(t: &Tx<'_>, c: &Caller, key: &str) -> R<JsValue> {
    owner(t, c)?;
    key_of(key)?;
    purge(t, c)?;
    let r = t.run(
        "UPDATE ext_packages SET removed_at = NULL WHERE account_id = ? AND key = ? AND removed_at IS NOT NULL",
        &[c.onum(), text(key)],
    )?;
    if r.changes == 0 {
        return Err(http(404, "Not found."));
    }
    log(t, c, "restore", key, None, None);
    Ok(obj(vec![
        ("key", s(key)),
        ("restored", JsValue::Bool(true)),
    ]))
}

fn export(t: &Tx<'_>, c: &Caller, key: &str) -> R<JsValue> {
    owner(t, c)?;
    key_of(key)?;
    let p = pkg_row(t, &c.onum(), key)?.ok_or_else(|| http(404, "Not found."))?;
    let mut versions = vec![];
    for r in t.all(
        "SELECT * FROM ext_versions WHERE account_id = ? AND key = ?",
        &[c.onum(), text(key)],
    )? {
        versions.push(obj(vec![
            ("version", col(&r, "version")),
            ("manifest", parsed(&r, "manifest")?),
            ("files", parsed(&r, "files")?),
            ("notes", col(&r, "notes")),
        ]));
    }
    let mut data = vec![];
    for r in t.all(
        "SELECT name, value FROM ext_data WHERE account_id = ? AND key = ?",
        &[c.onum(), text(key)],
    )? {
        set(&mut data, &r.text("name"), parsed(&r, "value")?);
    }
    log(t, c, "export", key, None, None);
    Ok(obj(vec![
        ("package", view(t, &p, None)?),
        ("versions", JsValue::Arr(versions)),
        ("data", JsValue::Obj(data)),
    ]))
}

fn get_data(t: &Tx<'_>, c: &Caller, key: &str, name: &str) -> R<JsValue> {
    role(t, c)?;
    key_of(key)?;
    let r = t
        .get(
            "SELECT value, updated_by, updated_at FROM ext_data WHERE account_id = ? AND key = ? AND name = ?",
            &[c.onum(), text(key), text(name)],
        )?
        .ok_or_else(|| http(404, "Not found."))?;
    Ok(obj(vec![
        ("value", parsed(&r, "value")?),
        ("updatedBy", col(&r, "updated_by")),
        ("updatedAt", col(&r, "updated_at")),
    ]))
}

fn put_data(t: &Tx<'_>, c: &Caller, key: &str, name: &str, body: &JsValue) -> R<JsValue> {
    writer(t, c)?;
    key_of(key)?;
    if pkg_row(t, &c.onum(), key)?.is_none_or(|p| p.truthy("removed_at")) {
        return Err(http(404, "Not found."));
    }
    let value = match fld(body, "value")? {
        Some(JsValue::Null) => {
            t.run(
                "DELETE FROM ext_data WHERE account_id = ? AND key = ? AND name = ?",
                &[c.onum(), text(key), text(name)],
            )?;
            return Ok(obj(vec![("removed", JsValue::Bool(true))]));
        }
        None => return Err(http(400, "Give the value.")),
        Some(v) => v.stringify(),
    };
    let len = js::utf16_len(&value);
    let quota = || vec![("code".to_string(), "\"QUOTA_EXCEEDED\"".to_string())];
    if len > MAX_VALUE {
        return Err(Oops::Http(
            413,
            "QUOTA_EXCEEDED: a value is at most 64 KB.".into(),
            quota(),
        ));
    }
    let used = t
        .get(
            "SELECT COALESCE(SUM(LENGTH(value)), 0) AS n FROM ext_data WHERE account_id = ? AND key = ? AND name <> ?",
            &[c.onum(), text(key), text(name)],
        )?
        .map_or(0.0, |r| col(&r, "n").number());
    if used + len as f64 > MAX_EXT_DATA as f64 {
        return Err(Oops::Http(
            413,
            "QUOTA_EXCEEDED: an extension keeps at most 5 MB in the organisation.".into(),
            quota(),
        ));
    }
    t.run(
        "INSERT INTO ext_data (account_id, key, name, value, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (account_id, key, name) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at",
        &[c.onum(), text(key), text(name), text(&value), text(&who(c)), text(&c.iso())],
    )?;
    Ok(obj(vec![("saved", JsValue::Bool(true))]))
}

/// `policy(user, org)` -> `{ policy, killList }`
pub(crate) fn policy(t: &Tx<'_>, c: &Caller) -> R<JsValue> {
    role(t, c)?;
    Ok(obj(vec![
        ("policy", policy_of(t, &c.onum())?),
        ("killList", kill_json(&kill_rows(t)?)),
    ]))
}

fn set_policy(t: &Tx<'_>, c: &Caller, body: &JsValue) -> R<JsValue> {
    owner(t, c)?;
    let before = policy_of(t, &c.onum())?;
    let src = match fld(body, "policy")? {
        Some(p) if p.truthy() => p.clone(),
        _ => body.clone(),
    };
    let next = pl::normalize_policy(Some(&src));
    t.run(
        "INSERT INTO ext_policy (account_id, data, updated_by, updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (account_id) DO UPDATE SET data = excluded.data, updated_by = excluded.updated_by, updated_at = excluded.updated_at",
        &[c.onum(), text(&next.stringify()), text(&who(c)), text(&c.iso())],
    )?;
    let JsValue::Obj(np) = &next else {
        return Err(Oops::Internal("policy is not an object".into()));
    };
    let changed: Vec<String> = np
        .iter()
        .filter(|(k, v)| before.get(k).map(JsValue::stringify) != Some(v.stringify()))
        .map(|(k, _)| k.clone())
        .collect();
    let pick = |p: &JsValue| {
        JsValue::Obj(
            changed
                .iter()
                .map(|k| (k.clone(), p.get(k).cloned().unwrap_or(JsValue::Null)))
                .collect(),
        )
    };
    let subject = if changed.is_empty() {
        "unchanged".to_string()
    } else {
        changed.join(",")
    };
    log(
        t,
        c,
        "policy",
        &subject,
        None,
        Some(obj(vec![("before", pick(&before)), ("after", pick(&next))])),
    );
    Ok(obj(vec![
        ("policy", next.clone()),
        ("changed", strs(&changed)),
    ]))
}

fn instance_admin(c: &Caller) -> R<()> {
    if c.admin {
        Ok(())
    } else {
        Err(http(404, "Not found."))
    }
}

/// `killAudit(user, what, key, version, reason)`: a row in every organisation that holds the key.
fn kill_audit(
    t: &Tx<'_>,
    c: &Caller,
    what: &str,
    key: &str,
    version: Option<&JsValue>,
    reason: Option<&JsValue>,
) -> R<()> {
    let v = version
        .filter(|v| v.truthy())
        .map(|v| format!("@{}", v.string()))
        .unwrap_or_default();
    let subject = format!("{what} {key}{v}");
    let message = reason
        .filter(|r| r.truthy())
        .map(|r| js::slice_utf16(&r.string(), 300));
    for a in t.all(
        "SELECT account_id FROM ext_packages WHERE key = ?",
        &[text(key)],
    )? {
        let row = Audit {
            action: "extension",
            project: None,
            subject: Some(&subject),
            message: message.as_deref(),
            detail: None,
        };
        if let Err(e) = trail(
            t,
            a.get("account_id").cloned().unwrap_or(SqlValue::Null),
            &c.user,
            row,
            &c.iso(),
        ) {
            eprintln!("{e:?}");
        }
    }
    Ok(())
}

fn kill(t: &Tx<'_>, c: &Caller, body: &JsValue) -> R<JsValue> {
    instance_admin(c)?;
    let key = fld(body, "key")?;
    if !pl::is_key_v(key) {
        return Err(http(400, "Name the extension key."));
    }
    let key = key.map(JsValue::string).unwrap_or_default();
    let version = body.get("version").filter(|v| v.truthy());
    if version.is_some_and(|v| !pl::is_semver(&v.string())) {
        return Err(http(
            400,
            "The version must be semver, or empty for every version.",
        ));
    }
    let reason = body
        .get("reason")
        .filter(|r| r.truthy())
        .map(JsValue::string)
        .unwrap_or_default();
    t.run(
        "INSERT INTO ext_kill (key, version, reason, added_by, added_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (key, version) DO UPDATE SET reason = excluded.reason, added_by = excluded.added_by, added_at = excluded.added_at",
        &[
            text(&key),
            text(&version.map(JsValue::string).unwrap_or_default()),
            text(&js::slice_utf16(&reason, 300)),
            text(&who(c)),
            text(&c.iso()),
        ],
    )?;
    kill_audit(t, c, "kill", &key, body.get("version"), body.get("reason"))?;
    Ok(obj(vec![("killList", kill_json(&kill_rows(t)?))]))
}

fn unkill(t: &Tx<'_>, c: &Caller, key: &str, version: Option<&str>) -> R<JsValue> {
    instance_admin(c)?;
    let v = version.unwrap_or("");
    let r = t.run(
        "DELETE FROM ext_kill WHERE key = ? AND version = ?",
        &[text(key), text(v)],
    )?;
    if r.changes == 0 {
        return Err(http(404, "Not found."));
    }
    let vj = version.map(s);
    kill_audit(t, c, "unkill", key, vj.as_ref(), None)?;
    Ok(obj(vec![("killList", kill_json(&kill_rows(t)?))]))
}

/// The first value of a query parameter (`searchParams.get`).
pub(crate) fn query<'a>(ctx: &'a Ctx, k: &str) -> Option<&'a str> {
    ctx.query
        .iter()
        .find(|(n, _)| n == k)
        .map(|(_, v)| v.as_str())
}

/// Runs one extension route; `m`: the capture groups of its pattern.
pub(crate) async fn answer(app: &App, op: Op, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let g = |i: usize| m.get(i).cloned().unwrap_or_default();
    let kill_route = matches!(op, Op::KillList | Op::Kill | Op::Unkill);
    let c = Caller::of(
        app,
        ctx,
        if kill_route {
            ""
        } else {
            m.get(1).map_or("", String::as_str)
        },
    )?;
    let (a, b) = if kill_route {
        (g(1), String::new())
    } else {
        (g(2), g(3))
    };
    let body = match op {
        Op::SetPolicy
        | Op::CreateVersion
        | Op::Deploy
        | Op::Rollback
        | Op::Fork
        | Op::PutData
        | Op::Kill => body_of(ctx)?,
        _ => JsValue::Obj(vec![]),
    };
    let removed = query(ctx, "removed") == Some("1");
    let installed = query(ctx, "installed").map(str::to_string);
    let asked = query(ctx, "version").map(str::to_string);
    let r = app
        .db
        .call(move |t| -> R<String> {
            let out = match op {
                Op::List => list(t, &c, removed),
                Op::Policy => policy(t, &c),
                Op::SetPolicy => set_policy(t, &c, &body),
                Op::Updates => updates(t, &c, installed.as_deref()),
                Op::Versions => versions(t, &c, &a),
                Op::CreateVersion => create_version(t, &c, &a, &body, false),
                Op::Version => version(t, &c, &a, &b),
                Op::Deploy => {
                    owner(t, &c)?;
                    key_of(&a)?;
                    let v = fld(&body, "version")?
                        .filter(|v| v.truthy())
                        .map(JsValue::string)
                        .unwrap_or_default();
                    let consent = matches!(body.get("consent"), Some(JsValue::Bool(true)));
                    deploy(t, &c, &a, &v, consent, "deploy")
                }
                Op::Rollback => rollback(t, &c, &a, &body),
                Op::Fork => fork(t, &c, &a, &body),
                Op::Restore => restore(t, &c, &a),
                Op::Export => export(t, &c, &a),
                Op::Remove => remove(t, &c, &a),
                Op::GetData => get_data(t, &c, &a, &b),
                Op::PutData => put_data(t, &c, &a, &b, &body),
                Op::KillList => Ok(obj(vec![("killList", kill_json(&kill_rows(t)?))])),
                Op::Kill => kill(t, &c, &body),
                Op::Unkill => unkill(t, &c, &a, asked.as_deref()),
            }?;
            Ok(out.stringify())
        })
        .await;
    reply(r)
}
