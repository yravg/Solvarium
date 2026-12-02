//! Port of `server/publicStore.mjs` (`publicStoreRoutes`, PLG-060): author profiles, submissions with the org store's checks, the
//! review queue of the instance admins (404 to anyone else), listings, ratings (one per organisation, after it installed), and the
//! install of an approved version into an organisation's store (source `public`, through `super::extensions::create_version`).
//! Submissions, reviews, verification and ratings are `store` rows in the audit trail of the store's own account (the
//! community_apps row `store:solvarium`, made on first use); an install is a row of the installing organisation.

use super::extensions::{self as ext, col, fld, obj, or_null, parsed, s, text};
use super::plugins as pl;
use super::records::{Caller, Oops, R, body_of, http, in_tx, reply, role_in};
use super::share::{Row as Audit, trail};
use crate::db::{Row, SqlValue, Tx};
use crate::jsvalue::{JsValue, set};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::{auth, js};
use std::cmp::Ordering;

const STORE_APP: &str = "solvarium";
#[rustfmt::skip]
const CATEGORIES: [&str; 13] = ["progress", "analysis", "quality", "reports", "import-export", "integrations", "levelling", "cost", "risk", "templates", "offshore", "excel", "ai"];

/// The routes of `publicStoreRoutes(s)`, in table order.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Op {
    /// GET /api/store/me
    Me,
    /// PUT /api/store/me
    SaveAuthor,
    /// PUT /api/store/authors/:handle/verified
    Verify,
    /// POST /api/store/submissions
    Submit,
    /// GET /api/store/submissions
    Mine,
    /// GET /api/store/review
    Queue,
    /// POST /api/store/submissions/:id/review
    Review,
    /// GET /api/store/listings
    Listings,
    /// GET /api/store/listings/:key
    Listing,
    /// GET /api/store/listings/:key/versions/:version
    Version,
    /// POST /api/store/listings/:key/ratings
    Rate,
    /// POST /api/orgs/:org/store/install
    Install,
    /// GET /api/orgs/:org/store/updates
    Updates,
}

fn handle_ok(h: &str) -> bool {
    let b = h.as_bytes();
    (2..=31).contains(&b.len())
        && (b[0].is_ascii_lowercase() || b[0].is_ascii_digit())
        && b.iter()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-')
}

fn staff(c: &Caller) -> R<()> {
    if c.admin {
        Ok(())
    } else {
        Err(http(404, "Not found."))
    }
}

fn author_of(t: &Tx<'_>, user_id: &str) -> R<Option<Row>> {
    Ok(t.get(
        "SELECT * FROM pub_authors WHERE user_id = ?",
        &[text(user_id)],
    )?)
}

/// `authorView(a)`
fn author_view(handle: JsValue, name: JsValue, verified: &JsValue) -> JsValue {
    obj(vec![
        ("handle", handle),
        ("name", name),
        (
            "verified",
            JsValue::Bool(verified.number() != 0.0 && !verified.number().is_nan()),
        ),
    ])
}
fn author_row(a: Option<&Row>) -> JsValue {
    a.map_or(JsValue::Null, |a| {
        author_view(col(a, "handle"), col(a, "name"), &col(a, "verified"))
    })
}

/// `account()`: the store's own account (made on first use).
fn account(t: &Tx<'_>, c: &Caller) -> R<SqlValue> {
    let app = format!("store:{STORE_APP}");
    let q = "SELECT account_id FROM community_apps WHERE app = ?";
    if let Some(r) = t.get(q, &[text(&app)])? {
        return Ok(SqlValue::number(col(&r, "account_id").number()));
    }
    in_tx(t, |t| {
        if let Some(r) = t.get(q, &[text(&app)])? {
            return Ok(SqlValue::number(col(&r, "account_id").number()));
        }
        let a = t
            .get(
                "INSERT INTO accounts (name, created_at) VALUES (?, ?) RETURNING id",
                &[text(&format!("Public store: {STORE_APP}")), text(&c.iso())],
            )?
            .ok_or_else(|| Oops::Internal("no account id".into()))?;
        let id = a.get("id").cloned().unwrap_or(SqlValue::Null);
        t.run(
            "INSERT INTO community_apps (app, account_id) VALUES (?, ?)",
            &[text(&app), id.clone()],
        )?;
        Ok(id)
    })
}

/// `trail(user, subject, detail, org)`: a `store` row; a failing write is swallowed (finding the account is not).
fn store_trail(
    t: &Tx<'_>,
    c: &Caller,
    subject: &str,
    detail: Option<JsValue>,
    org: Option<SqlValue>,
) -> R<()> {
    let acct = match org {
        Some(o) => o,
        None => account(t, c)?,
    };
    let row = Audit {
        action: "store",
        project: Some("store"),
        subject: Some(subject),
        message: None,
        detail: ext::detail_text(detail),
    };
    if let Err(e) = trail(t, acct, &c.user, row, &c.iso()) {
        eprintln!("{e:?}");
    }
    Ok(())
}

fn rating(t: &Tx<'_>, key: &str) -> R<JsValue> {
    let r = t
        .get(
            "SELECT COUNT(*) AS n, COALESCE(SUM(stars), 0) AS s FROM pub_ratings WHERE key = ?",
            &[text(key)],
        )?
        .ok_or_else(|| Oops::Internal("no count".into()))?;
    let n = col(&r, "n").number();
    let avg = if n != 0.0 {
        JsValue::Num((col(&r, "s").number() / n * 10.0).round() / 10.0)
    } else {
        JsValue::Null
    };
    Ok(obj(vec![("count", JsValue::Num(n)), ("average", avg)]))
}

fn scopes_view(m: &JsValue) -> JsValue {
    let list = match m.get("scopes").filter(|x| x.truthy()) {
        Some(JsValue::Arr(a)) => a.clone(),
        _ => vec![],
    };
    JsValue::Arr(
        list.into_iter()
            .map(|sc| {
                let tier =
                    crate::jsvalue::parse(&pl::scope_tier_json(&sc)).unwrap_or(JsValue::Null);
                obj(vec![("scope", sc), ("tier", tier)])
            })
            .collect(),
    )
}

fn listing_view(t: &Tx<'_>, l: &Row) -> R<Vec<(String, JsValue)>> {
    let a = author_of(t, &l.text("user_id"))?;
    let sub = t.get(
        "SELECT manifest FROM pub_submissions WHERE key = ? AND version = ? AND status = 'approved'",
        &[col_sql(l, "key"), col_sql(l, "latest")],
    )?;
    let m = match &sub {
        Some(r) => parsed(r, "manifest")?,
        None => JsValue::Obj(vec![]),
    };
    let key = l.text("key");
    let JsValue::Obj(v) = obj(vec![
        ("key", col(l, "key")),
        ("name", col(l, "name")),
        (
            "kind",
            if sub.is_some() {
                s(pl::kind_of(&m))
            } else {
                JsValue::Null
            },
        ),
        ("category", or_null(l, "category")),
        (
            "summary",
            if l.truthy("summary") {
                col(l, "summary")
            } else {
                s("")
            },
        ),
        ("latest", col(l, "latest")),
        ("installs", JsValue::Num(col(l, "installs").number())),
        ("author", author_row(a.as_ref())),
        ("rating", rating(t, &key)?),
        ("scopes", scopes_view(&m)),
        (
            "licence",
            m.get("licence")
                .filter(|x| x.truthy())
                .cloned()
                .unwrap_or(JsValue::Null),
        ),
        ("updatedAt", col(l, "updated_at")),
    ]) else {
        return Err(Oops::Internal("listing".into()));
    };
    Ok(v)
}

fn col_sql(r: &Row, c: &str) -> SqlValue {
    r.get(c).cloned().unwrap_or(SqlValue::Null)
}

/// `subView(s, withChecks)`
fn sub_view(r: &Row, with_checks: bool) -> R<Vec<(String, JsValue)>> {
    let mut v = vec![
        ("id".to_string(), JsValue::Num(col(r, "id").number())),
        ("key".into(), col(r, "key")),
        ("version".into(), col(r, "version")),
        ("status".into(), col(r, "status")),
        ("reason".into(), or_null(r, "reason")),
        ("notes".into(), or_null(r, "notes")),
        ("size".into(), JsValue::Num(col(r, "size").number())),
        ("reviewedAt".into(), or_null(r, "reviewed_at")),
        ("createdAt".into(), col(r, "created_at")),
    ];
    if with_checks {
        let checks = if r.truthy("checks") {
            parsed(r, "checks")?
        } else {
            JsValue::Null
        };
        v.push(("checks".into(), checks));
        v.push(("manifest".into(), parsed(r, "manifest")?));
    }
    Ok(v)
}

fn me(t: &Tx<'_>, c: &Caller) -> R<JsValue> {
    let a = author_of(t, &c.user.id)?;
    Ok(obj(vec![
        ("author", author_row(a.as_ref())),
        ("admin", JsValue::Bool(c.admin)),
    ]))
}

fn save_author(t: &Tx<'_>, c: &Caller, body: &JsValue) -> R<JsValue> {
    let name = fld(body, "name")?
        .filter(|v| v.truthy())
        .map(JsValue::string)
        .unwrap_or_default();
    let name = js::slice_utf16(js::trim(&name), 80);
    if name.is_empty() {
        return Err(http(400, "Give the author name readers see."));
    }
    if let Some(a) = author_of(t, &c.user.id)? {
        t.run(
            "UPDATE pub_authors SET name = ? WHERE user_id = ?",
            &[text(&name), text(&c.user.id)],
        )?;
        return Ok(obj(vec![(
            "author",
            author_view(col(&a, "handle"), s(&name), &col(&a, "verified")),
        )]));
    }
    let handle = body
        .get("handle")
        .filter(|v| v.truthy())
        .map(JsValue::string)
        .unwrap_or_default();
    let handle = js::trim(&handle).to_lowercase();
    if !handle_ok(&handle) {
        return Err(http(
            400,
            "The handle is 2 to 31 lower-case letters, digits or -, like acme-planning.",
        ));
    }
    if t.get(
        "SELECT 1 FROM pub_authors WHERE handle = ?",
        &[text(&handle)],
    )?
    .is_some()
    {
        return Err(http(409, &format!("The handle {handle} is taken.")));
    }
    t.run(
        "INSERT INTO pub_authors (user_id, handle, name, created_at) VALUES (?, ?, ?, ?)",
        &[text(&c.user.id), text(&handle), text(&name), text(&c.iso())],
    )?;
    store_trail(
        t,
        c,
        &format!("author {handle}"),
        Some(obj(vec![("name", s(&name))])),
        None,
    )?;
    Ok(obj(vec![(
        "author",
        author_view(s(&handle), s(&name), &JsValue::Num(0.0)),
    )]))
}

fn verify(t: &Tx<'_>, c: &Caller, handle: &str, body: &JsValue) -> R<JsValue> {
    staff(c)?;
    let a = t
        .get(
            "SELECT * FROM pub_authors WHERE handle = ?",
            &[text(handle)],
        )?
        .ok_or_else(|| http(404, "Not found."))?;
    let on = !matches!(fld(body, "verified")?, Some(JsValue::Bool(false)));
    t.run(
        "UPDATE pub_authors SET verified = ?, verified_by = ?, verified_at = ? WHERE user_id = ?",
        &[
            SqlValue::Integer(i64::from(on)),
            if on {
                text(&c.user.email)
            } else {
                SqlValue::Null
            },
            if on { text(&c.iso()) } else { SqlValue::Null },
            col_sql(&a, "user_id"),
        ],
    )?;
    let handle = a.text("handle");
    store_trail(
        t,
        c,
        &format!("{}{handle}", if on { "verify " } else { "unverify " }),
        None,
        None,
    )?;
    Ok(obj(vec![(
        "author",
        author_view(
            col(&a, "handle"),
            col(&a, "name"),
            &JsValue::Num(f64::from(u8::from(on))),
        ),
    )]))
}

fn submit(t: &Tx<'_>, c: &Caller, body: &JsValue) -> R<JsValue> {
    let a =
        author_of(t, &c.user.id)?.ok_or_else(|| http(403, "Create your author profile first."))?;
    let m = fld(body, "manifest")?.cloned().unwrap_or(JsValue::Null);
    if !m.is_object() || !pl::is_key_v(m.get("key")) {
        return Err(http(400, "The manifest needs a key like acme.lookahead."));
    }
    let key = m.get("key").map(JsValue::string).unwrap_or_default();
    let files =
        pl::decode(body.get("files").unwrap_or(&JsValue::Null)).map_err(|e| http(400, &e))?;
    let ck = ext::check_package(&m, files, &key, |_| {})?;
    let category = match body.get("category") {
        None | Some(JsValue::Null) => None,
        Some(v) => Some(v.string()),
    };
    if category
        .as_deref()
        .is_some_and(|x| !CATEGORIES.contains(&x))
    {
        return Err(http(
            400,
            &format!("category must be one of {}.", CATEGORIES.join(", ")),
        ));
    }
    let version = m.get("version").map(JsValue::string).unwrap_or_default();
    // the manifest's own author.verified is the uploader's claim: the store drops it
    let mut clean = match &m {
        JsValue::Obj(o) => o.clone(),
        _ => vec![],
    };
    let mut author = match m.get("author").filter(|x| x.truthy()) {
        Some(JsValue::Obj(o)) => o.clone(),
        _ => vec![],
    };
    set(&mut author, "name", col(&a, "name"));
    author.retain(|(k, _)| k != "verified");
    set(&mut clean, "author", JsValue::Obj(author));
    let clean = JsValue::Obj(clean);
    let checks = obj(vec![
        ("manifest", s("valid")),
        (
            "scan",
            obj(vec![
                ("ok", JsValue::Bool(true)),
                ("scanned", JsValue::Num(ck.scanned as f64)),
            ]),
        ),
        ("size", JsValue::Num(ck.size as f64)),
        ("scopes", scopes_view(&m)),
    ]);
    let summary = [body.get("summary"), m.get("description")]
        .into_iter()
        .flatten()
        .find(|x| x.truthy())
        .map(JsValue::string)
        .unwrap_or_default();
    let notes = match body.get("notes") {
        None | Some(JsValue::Null) => SqlValue::Null,
        Some(v) => text(&js::slice_utf16(&v.string(), 4000)),
    };
    let out = in_tx(t, |t| {
        let l = t.get("SELECT * FROM pub_listings WHERE key = ?", &[text(&key)])?;
        if l.as_ref().is_some_and(|l| l.text("user_id") != c.user.id) {
            return Err(http(403, &format!("{key} belongs to another author.")));
        }
        let mut vs: Vec<String> = t
            .all(
                "SELECT version FROM pub_submissions WHERE key = ?",
                &[text(&key)],
            )?
            .iter()
            .map(|r| r.text("version"))
            .collect();
        pl::sort_semver(&mut vs);
        if vs.contains(&version) {
            return Err(http(
                409,
                &format!("{key}@{version} was submitted before: give the new one a higher number."),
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
        if l.is_none() {
            let name = js::slice_utf16(&crate::jsvalue::to_js_string(m.get("name")), 80);
            t.run(
                "INSERT INTO pub_listings (key, user_id, name, category, summary, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                &[
                    text(&key),
                    text(&c.user.id),
                    text(&name),
                    category.as_deref().map_or(SqlValue::Null, text),
                    text(&js::slice_utf16(&summary, 300)),
                    text(&c.iso()),
                    text(&c.iso()),
                ],
            )?;
        }
        t.get(
            "INSERT INTO pub_submissions (key, version, user_id, manifest, files, size, notes, checks, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *",
            &[
                text(&key),
                text(&version),
                text(&c.user.id),
                text(&clean.stringify()),
                text(&pl::files_json(&ck.files)),
                SqlValue::Integer(ck.size as i64),
                notes.clone(),
                text(&checks.stringify()),
                text(&c.iso()),
            ],
        )?
        .ok_or_else(|| Oops::Internal("no submission".into()))
    })?;
    let detail = obj(vec![
        ("author", col(&a, "handle")),
        ("size", JsValue::Num(ck.size as f64)),
    ]);
    store_trail(t, c, &format!("submit {key}@{version}"), Some(detail), None)?;
    Ok(obj(vec![(
        "submission",
        JsValue::Obj(sub_view(&out, false)?),
    )]))
}

fn mine(t: &Tx<'_>, c: &Caller) -> R<JsValue> {
    let mut v = vec![];
    for r in t.all(
        "SELECT * FROM pub_submissions WHERE user_id = ? ORDER BY id DESC",
        &[text(&c.user.id)],
    )? {
        v.push(JsValue::Obj(sub_view(&r, false)?));
    }
    Ok(obj(vec![("submissions", JsValue::Arr(v))]))
}

fn queue(t: &Tx<'_>, c: &Caller, status: &str) -> R<JsValue> {
    staff(c)?;
    let st = if ["pending", "approved", "rejected"].contains(&status) {
        status
    } else {
        "pending"
    };
    let rows = t.all(
        "SELECT s.*, a.handle, a.name AS author_name, a.verified FROM pub_submissions s JOIN pub_authors a ON a.user_id = s.user_id WHERE s.status = ? ORDER BY s.id",
        &[text(st)],
    )?;
    let mut v = vec![];
    for r in &rows {
        let mut o = sub_view(r, true)?;
        set(
            &mut o,
            "author",
            author_view(col(r, "handle"), col(r, "author_name"), &col(r, "verified")),
        );
        v.push(JsValue::Obj(o));
    }
    Ok(obj(vec![("submissions", JsValue::Arr(v))]))
}

fn review(t: &Tx<'_>, c: &Caller, id: &str, body: &JsValue) -> R<JsValue> {
    staff(c)?;
    let decision = fld(body, "decision")?.cloned();
    let reason = body
        .get("reason")
        .filter(|v| v.truthy())
        .map(JsValue::string)
        .unwrap_or_default();
    let reason = js::slice_utf16(js::trim(&reason), 1000);
    let approve = match decision {
        Some(JsValue::Str(d)) if d == "approve" => true,
        Some(JsValue::Str(d)) if d == "reject" => false,
        _ => return Err(http(400, "decision is approve or reject.")),
    };
    if !approve && reason.is_empty() {
        return Err(http(400, "Say why it is rejected: the author reads it."));
    }
    let status = if approve { "approved" } else { "rejected" };
    let out = in_tx(t, |t| {
        let r = t
            .get(
                "SELECT * FROM pub_submissions WHERE id = ?",
                &[auth::num(id)],
            )?
            .ok_or_else(|| http(404, "Not found."))?;
        if r.text("status") != "pending" {
            return Err(http(
                409,
                &format!("This submission was {} already.", r.text("status")),
            ));
        }
        let reason_v = if reason.is_empty() {
            SqlValue::Null
        } else {
            text(&reason)
        };
        t.run(
            "UPDATE pub_submissions SET status = ?, reason = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?",
            &[text(status), reason_v.clone(), text(&c.user.email), text(&c.iso()), col_sql(&r, "id")],
        )?;
        if approve {
            let l = t
                .get(
                    "SELECT latest FROM pub_listings WHERE key = ?",
                    &[col_sql(&r, "key")],
                )?
                .ok_or_else(|| {
                    Oops::Internal(
                        "TypeError: Cannot read properties of undefined (reading 'latest')".into(),
                    )
                })?;
            if !l.truthy("latest")
                || pl::semver_cmp(&r.text("version"), &l.text("latest")) == Ordering::Greater
            {
                let name = js::slice_utf16(
                    &crate::jsvalue::to_js_string(parsed(&r, "manifest")?.get("name")),
                    80,
                );
                t.run(
                    "UPDATE pub_listings SET latest = ?, name = ?, updated_at = ? WHERE key = ?",
                    &[
                        col_sql(&r, "version"),
                        text(&name),
                        text(&c.iso()),
                        col_sql(&r, "key"),
                    ],
                )?;
            }
        }
        let mut cols = r.columns.clone();
        let mut vals = r.values.clone();
        for (k, v) in [
            ("status", text(status)),
            ("reason", reason_v),
            ("reviewed_at", text(&c.iso())),
        ] {
            match cols.iter().position(|x| x == k) {
                Some(i) => vals[i] = v,
                None => {
                    cols.push(k.into());
                    vals.push(v);
                }
            }
        }
        Ok(Row {
            columns: cols,
            values: vals,
        })
    })?;
    let detail = (!reason.is_empty()).then(|| obj(vec![("reason", s(&reason))]));
    let decision = if approve { "approve" } else { "reject" };
    store_trail(
        t,
        c,
        &format!("{decision} {}@{}", out.text("key"), out.text("version")),
        detail,
        None,
    )?;
    Ok(obj(vec![(
        "submission",
        JsValue::Obj(sub_view(&out, false)?),
    )]))
}

fn listings(t: &Tx<'_>, q: Option<&str>, category: Option<&str>) -> R<JsValue> {
    let mut sql = "SELECT * FROM pub_listings WHERE latest IS NOT NULL".to_string();
    let mut args = vec![];
    if let Some(cat) = category.filter(|c| !c.is_empty()) {
        sql.push_str(" AND category = ?");
        args.push(text(cat));
    }
    if let Some(q) = q.filter(|q| !q.is_empty()) {
        sql.push_str(" AND (LOWER(name) LIKE ? OR LOWER(summary) LIKE ? OR key LIKE ?)");
        let like = format!("%{}%", q.to_lowercase().replace(['%', '_'], ""));
        args.extend([text(&like), text(&like), text(&like)]);
    }
    sql.push_str(" ORDER BY installs DESC, key");
    let mut v = vec![];
    for l in t.all(&sql, &args)? {
        v.push(JsValue::Obj(listing_view(t, &l)?));
    }
    Ok(obj(vec![
        ("listings", JsValue::Arr(v)),
        (
            "categories",
            JsValue::Arr(CATEGORIES.iter().map(|c| s(c)).collect()),
        ),
    ]))
}

fn listing(t: &Tx<'_>, key: &str) -> R<JsValue> {
    ext::key_of(key)?;
    let l = t
        .get(
            "SELECT * FROM pub_listings WHERE key = ? AND latest IS NOT NULL",
            &[text(key)],
        )?
        .ok_or_else(|| http(404, "Not found."))?;
    let mut versions: Vec<(String, JsValue)> = t
        .all("SELECT version, notes, reviewed_at FROM pub_submissions WHERE key = ? AND status = 'approved'", &[text(key)])?
        .iter()
        .map(|r| (r.text("version"), obj(vec![("version", col(r, "version")), ("notes", or_null(r, "notes")), ("publishedAt", col(r, "reviewed_at"))])))
        .collect();
    versions.sort_by(|a, b| pl::semver_cmp(&a.0, &b.0));
    let ratings: Vec<JsValue> = t
        .all("SELECT stars, body, updated_at FROM pub_ratings WHERE key = ? ORDER BY updated_at DESC LIMIT 20", &[text(key)])?
        .iter()
        .map(|r| {
            let body = if r.truthy("body") { col(r, "body") } else { s("") };
            obj(vec![("stars", JsValue::Num(col(r, "stars").number())), ("text", body), ("at", col(r, "updated_at"))])
        })
        .collect();
    let mut v = listing_view(t, &l)?;
    set(
        &mut v,
        "versions",
        JsValue::Arr(versions.into_iter().map(|(_, x)| x).collect()),
    );
    set(&mut v, "ratings", JsValue::Arr(ratings));
    Ok(obj(vec![("listing", JsValue::Obj(v))]))
}

fn version(t: &Tx<'_>, key: &str, v: &str) -> R<JsValue> {
    ext::key_of(key)?;
    let r = t
        .get(
            "SELECT * FROM pub_submissions WHERE key = ? AND version = ? AND status = 'approved'",
            &[text(key), text(v)],
        )?
        .ok_or_else(|| http(404, "Not found."))?;
    Ok(obj(vec![
        ("key", s(key)),
        ("version", col(&r, "version")),
        ("manifest", parsed(&r, "manifest")?),
        ("files", parsed(&r, "files")?),
        ("notes", or_null(&r, "notes")),
    ]))
}

fn install(t: &Tx<'_>, c: &Caller, body: &JsValue) -> R<JsValue> {
    let role = role_in(t, text(&c.user.id), c.onum())?.ok_or_else(|| http(404, "Not found."))?;
    if role != "owner" && role != "editor" {
        return Err(http(
            403,
            "Only an owner or an editor installs from the public store.",
        ));
    }
    let pol = ext::policy(t, c)?;
    if !pol
        .get("policy")
        .and_then(|p| p.get("publicStore"))
        .is_some_and(JsValue::truthy)
    {
        return Err(Oops::Http(
            403,
            "Your administrator has switched the public store off.".into(),
            vec![("code".into(), "\"public_store_off\"".into())],
        ));
    }
    let key = fld(body, "key")?
        .filter(|v| v.truthy())
        .map(JsValue::string)
        .unwrap_or_default();
    ext::key_of(&key)?;
    let l = t
        .get(
            "SELECT * FROM pub_listings WHERE key = ? AND latest IS NOT NULL",
            &[text(&key)],
        )?
        .ok_or_else(|| http(404, "Not found."))?;
    let ver = match body.get("version").filter(|v| v.truthy()) {
        Some(v) => v.string(),
        None => l.text("latest"),
    };
    if !pl::is_semver(&ver) {
        return Err(http(400, "The version must be semver."));
    }
    let v = version(t, &key, &ver)?;
    let have = t.get(
        "SELECT 1 FROM ext_versions WHERE account_id = ? AND key = ? AND version = ?",
        &[c.onum(), text(&key), text(&ver)],
    )?;
    if have.is_none() {
        let g = |k: &str| v.get(k).cloned().unwrap_or(JsValue::Null);
        let b = obj(vec![
            ("manifest", g("manifest")),
            ("files", g("files")),
            ("notes", g("notes")),
        ]);
        ext::create_version(t, c, &key, &b, true)?;
    }
    let first = t
        .get(
            "SELECT 1 FROM pub_installs WHERE key = ? AND account_id = ?",
            &[text(&key), c.onum()],
        )?
        .is_none();
    t.run(
        "INSERT INTO pub_installs (key, account_id, version, user_id, at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (key, account_id) DO UPDATE SET version = excluded.version, user_id = excluded.user_id, at = excluded.at",
        &[text(&key), c.onum(), text(&ver), text(&c.user.id), text(&c.iso())],
    )?;
    if first {
        t.run(
            "UPDATE pub_listings SET installs = installs + 1 WHERE key = ?",
            &[text(&key)],
        )?;
    }
    store_trail(t, c, &format!("install {key}@{ver}"), None, Some(c.onum()))?;
    let verified = ext::verified_key(t, &key)?;
    Ok(obj(vec![
        ("key", s(&key)),
        ("version", s(&ver)),
        ("installed", JsValue::Bool(true)),
        ("deployed", JsValue::Bool(false)),
        ("verified", JsValue::Bool(verified)),
    ]))
}

fn updates(t: &Tx<'_>, c: &Caller) -> R<JsValue> {
    if role_in(t, text(&c.user.id), c.onum())?.is_none() {
        return Err(http(404, "Not found."));
    }
    let rows = t.all(
        "SELECT p.key, l.latest FROM ext_packages p JOIN pub_listings l ON l.key = p.key WHERE p.account_id = ? AND p.source = 'public' AND p.removed_at IS NULL",
        &[c.onum()],
    )?;
    let mut out = vec![];
    for r in &rows {
        let key = r.text("key");
        let vs = ext::versions_of(t, &c.onum(), &key)?;
        let have = vs.last().cloned();
        if r.truthy("latest")
            && pl::semver_cmp(&r.text("latest"), have.as_deref().unwrap_or("undefined"))
                == Ordering::Greater
        {
            let mut o = vec![("key".to_string(), s(&key))];
            if let Some(h) = &have {
                o.push(("installed".into(), s(h)));
            }
            o.push(("latest".into(), col(r, "latest")));
            out.push(JsValue::Obj(o));
        }
    }
    Ok(obj(vec![("updates", JsValue::Arr(out))]))
}

fn rate(t: &Tx<'_>, c: &Caller, key: &str, body: &JsValue) -> R<JsValue> {
    ext::key_of(key)?;
    let org = SqlValue::number(fld(body, "org")?.map_or(f64::NAN, JsValue::number));
    let role = role_in(t, text(&c.user.id), org.clone())?.ok_or_else(|| http(404, "Not found."))?;
    if role != "owner" && role != "editor" {
        return Err(http(403, "An owner or an editor rates for the company."));
    }
    let stars = body.get("stars").map_or(f64::NAN, JsValue::number);
    if !(stars.fract() == 0.0 && (1.0..=5.0).contains(&stars)) {
        return Err(http(400, "stars is 1 to 5."));
    }
    if t.get(
        "SELECT 1 FROM pub_installs WHERE key = ? AND account_id = ?",
        &[text(key), org.clone()],
    )?
    .is_none()
    {
        return Err(http(403, &format!("Install {key} before you rate it.")));
    }
    let body_text = match body.get("text") {
        None | Some(JsValue::Null) => SqlValue::Null,
        Some(v) => text(&js::slice_utf16(&v.string(), 2000)),
    };
    t.run(
        "INSERT INTO pub_ratings (key, account_id, user_id, stars, body, updated_at) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (key, account_id) DO UPDATE SET user_id = excluded.user_id, stars = excluded.stars, body = excluded.body, updated_at = excluded.updated_at",
        &[text(key), org, text(&c.user.id), SqlValue::number(stars), body_text, text(&c.iso())],
    )?;
    store_trail(
        t,
        c,
        &format!("rate {key}"),
        Some(obj(vec![("stars", JsValue::Num(stars))])),
        None,
    )?;
    Ok(obj(vec![("rating", rating(t, key)?)]))
}

/// Runs one public-store route; `m`: the capture groups of its pattern.
pub(crate) async fn answer(app: &App, op: Op, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let g = |i: usize| m.get(i).cloned().unwrap_or_default();
    let org = if matches!(op, Op::Install | Op::Updates) {
        g(1)
    } else {
        String::new()
    };
    let c = Caller::of(app, ctx, &org)?;
    let (a, b) = (g(1), g(2));
    let body = match op {
        Op::SaveAuthor | Op::Verify | Op::Submit | Op::Review | Op::Rate | Op::Install => {
            body_of(ctx)?
        }
        _ => JsValue::Obj(vec![]),
    };
    let status = ext::query(ctx, "status")
        .filter(|x| !x.is_empty())
        .unwrap_or("pending")
        .to_string();
    let q = ext::query(ctx, "q").map(str::to_string);
    let category = ext::query(ctx, "category").map(str::to_string);
    let r = app
        .db
        .call(move |t| -> R<String> {
            let out = match op {
                Op::Me => me(t, &c),
                Op::SaveAuthor => save_author(t, &c, &body),
                Op::Verify => verify(t, &c, &a, &body),
                Op::Submit => submit(t, &c, &body),
                Op::Mine => mine(t, &c),
                Op::Queue => queue(t, &c, &status),
                Op::Review => review(t, &c, &a, &body),
                Op::Listings => listings(t, q.as_deref(), category.as_deref()),
                Op::Listing => listing(t, &a),
                Op::Version => version(t, &a, &b),
                Op::Rate => rate(t, &c, &a, &body),
                Op::Install => install(t, &c, &body),
                Op::Updates => updates(t, &c),
            }?;
            Ok(out.stringify())
        })
        .await;
    reply(r)
}
