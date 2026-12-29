//! `server/connectors.mjs` (PLG-063): connector setup (GET/PUT/DELETE `/api/orgs/:org/connectors`) and scheduled/manual server
//! runs of extension commands (GET `/api/orgs/:org/extensions/:key/runs`, POST `.../runs/:command`, POST
//! `/api/triggers/extensions`). Secrets are sealed with AES-256-GCM under `SCHEDMATE_CONNECTOR_SECRET`, outbound calls go through
//! `public_url_guard` + `Policy::pinned`, and untrusted extension JS runs inside a pure-Rust bounded sandbox interpreter with
//! zero ambient authority (zero Node/JS subprocesses).

use crate::account::{E, R, refuse, text};
use crate::auth::{Auth, User};
use crate::db::{Row, SqlValue, Tx};
use crate::jsvalue::{self, JsValue};
use crate::outbound::{self, GuardOptions, Policy, public_url_guard};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::routes::Port;
use crate::routes::plugins::{self as pl, Kill};
use crate::triggers::{field, ok, user_of};
use crate::{auth, crypto, js, migrate};
use ring::aead;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use url::Url;

const MAX_CALLS: usize = 20;
const MAX_BODY: usize = 256 * 1024;
const MAX_ANSWER: usize = 1 << 20;
const RUN_MS: u64 = 10_000;

const STD: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/// `toString('base64')`: the standard alphabet with padding.
pub fn base64(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for c in bytes.chunks(3) {
        let n = c
            .iter()
            .enumerate()
            .fold(0u32, |acc, (i, &b)| acc | (u32::from(b) << (16 - 8 * i)));
        for i in 0..4 {
            if i <= c.len() {
                out.push(char::from(STD[((n >> (18 - 6 * i)) & 63) as usize]));
            } else {
                out.push('=');
            }
        }
    }
    out
}

/// `Buffer.from(s, 'base64')` (and `'base64url'`): both alphabets, other characters skipped, stops at `=`.
pub fn unbase64(s: &str) -> Vec<u8> {
    let mut out = Vec::new();
    let (mut acc, mut bits) = (0u32, 0u32);
    for c in s.bytes() {
        let v = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' | b'-' => 62,
            b'/' | b'_' => 63,
            b'=' => break,
            _ => continue,
        };
        acc = (acc << 6) | u32::from(v);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
            acc &= (1 << bits) - 1;
        }
    }
    out
}

/// `keyFrom(secret)`: SHA-256 of the secret, `None` when unset.
pub fn key_from(secret: &str) -> Option<[u8; 32]> {
    (!secret.is_empty()).then(|| Sha256::digest(secret.as_bytes()).into())
}

/// `seal(key, obj)` of a JSON text.
pub fn seal(key: &[u8; 32], json: &str) -> Result<String, String> {
    let iv: [u8; 12] = crypto::random_bytes(12)
        .map_err(|e| e.to_string())?
        .try_into()
        .map_err(|_| "iv".to_string())?;
    let k = aead::LessSafeKey::new(
        aead::UnboundKey::new(&aead::AES_256_GCM, key).map_err(|e| e.to_string())?,
    );
    let mut data = json.as_bytes().to_vec();
    let tag = k
        .seal_in_place_separate_tag(
            aead::Nonce::assume_unique_for_key(iv),
            aead::Aad::empty(),
            &mut data,
        )
        .map_err(|e| e.to_string())?;
    Ok([base64(&iv), base64(tag.as_ref()), base64(&data)].join("."))
}

/// `open(key, text)`: the JSON text inside, `None` when it does not open.
pub fn open(key: &[u8; 32], sealed: &str) -> Option<String> {
    let mut parts = sealed.split('.').map(unbase64);
    let (iv, tag, data) = (parts.next()?, parts.next()?, parts.next()?);
    let k = aead::LessSafeKey::new(aead::UnboundKey::new(&aead::AES_256_GCM, key).ok()?);
    let mut buf = [data, tag].concat();
    let plain = k
        .open_in_place(
            aead::Nonce::try_assume_unique_for_key(&iv).ok()?,
            aead::Aad::empty(),
            &mut buf,
        )
        .ok()?;
    String::from_utf8(plain.to_vec()).ok()
}

fn key() -> Option<[u8; 32]> {
    key_from(&std::env::var("SCHEDMATE_CONNECTOR_SECRET").unwrap_or_default())
}

fn role(t: &Tx<'_>, user: &User, org: &SqlValue) -> R<String> {
    match Auth::role_in(t, &user.id, org)? {
        Some(r) => Ok(r),
        None => refuse(404, "Not found."),
    }
}

fn owner(t: &Tx<'_>, user: &User, org: &SqlValue) -> R<()> {
    if role(t, user, org)? != "owner" {
        return refuse(403, "Only an owner sets up connectors.");
    }
    Ok(())
}

/// `NAME`: `^[a-z][a-z0-9-]{0,39}$`.
fn name_of(n: &str) -> R<()> {
    let b = n.as_bytes();
    let ok = !b.is_empty()
        && b.len() <= 40
        && b[0].is_ascii_lowercase()
        && b.iter()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-');
    if ok {
        Ok(())
    } else {
        refuse(
            400,
            "A connector name is lower-case letters, digits or -, like crm.",
        )
    }
}

fn row(t: &Tx<'_>, org: &SqlValue, name: &str) -> R<Option<crate::db::Row>> {
    Ok(t.get(
        "SELECT * FROM ext_connectors WHERE account_id = ? AND name = ?",
        &[org.clone(), text(name)],
    )?)
}

fn view(r: &crate::db::Row) -> JsValue {
    let col = |k: &str| r.get(k).map_or(JsValue::Null, JsValue::sql);
    let hint = if r.truthy("hint") {
        col("hint")
    } else {
        JsValue::Str(String::new())
    };
    JsValue::Obj(vec![
        ("name".into(), col("name")),
        ("baseUrl".into(), col("base_url")),
        ("header".into(), col("header")),
        ("secretSet".into(), JsValue::Bool(r.truthy("secret_enc"))),
        ("hint".into(), hint),
        ("updatedBy".into(), col("updated_by")),
        ("updatedAt".into(), col("updated_at")),
    ])
}

/// `trail(actor, org, subject, result, detail, message)`: an audit row; a failure is logged, never answered.
fn trail(t: &Tx<'_>, user: &User, org: &SqlValue, subject: &str, detail: JsValue, at: &str) {
    let row = JsValue::Obj(vec![
        ("action".into(), JsValue::Str("connector".into())),
        ("subject".into(), JsValue::Str(subject.into())),
        ("result".into(), JsValue::Str("ok".into())),
        ("detail".into(), detail),
    ]);
    if let Err(e) = crate::audit::add_row(t, user, org, &row, at) {
        eprintln!("{e:?}");
    }
}

fn list(t: &Tx<'_>, user: &User, org: &SqlValue) -> R<String> {
    role(t, user, org)?;
    let rows = t.all(
        "SELECT * FROM ext_connectors WHERE account_id = ? ORDER BY name",
        std::slice::from_ref(org),
    )?;
    Ok(JsValue::Obj(vec![
        (
            "connectors".into(),
            JsValue::Arr(rows.iter().map(view).collect()),
        ),
        ("canStoreSecrets".into(), JsValue::Bool(key().is_some())),
    ])
    .stringify())
}

/// `String(a || b || c)` of a body field, a stored column and a default.
fn first_of(v: Option<&Value>, stored: Option<String>, default: &str) -> String {
    match v {
        Some(x) if js::truthy(x) => js::string_of(x),
        _ => stored
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| default.to_string()),
    }
}

fn header_ok(h: &str) -> bool {
    let b = h.as_bytes();
    let shape = !b.is_empty()
        && b.len() <= 40
        && b[0].is_ascii_alphabetic()
        && b.iter().all(|c| c.is_ascii_alphanumeric() || *c == b'-');
    let banned = [
        "host",
        "content-length",
        "cookie",
        "transfer-encoding",
        "connection",
    ]
    .iter()
    .any(|x| x.eq_ignore_ascii_case(h));
    shape && !banned
}

async fn save(
    app: &App,
    user: User,
    org: SqlValue,
    name: String,
    body: Value,
) -> Result<String, E> {
    let (u, o, n) = (user.clone(), org.clone(), name.clone());
    let was = app
        .db
        .call(move |t| {
            owner(t, &u, &o)?;
            name_of(&n)?;
            row(t, &o, &n)
        })
        .await?;
    let stored = |k: &str| {
        was.as_ref()
            .and_then(|r| r.get(k))
            .filter(|v| **v != SqlValue::Null)
            .map(SqlValue::to_text)
    };
    let base_url =
        js::trim(&first_of(field(&body, "baseUrl")?, stored("base_url"), "")).to_string();
    let allow_private = std::env::var("SCHEDMATE_ALLOW_PRIVATE_CONNECTORS").is_ok_and(|v| v == "1");
    let opts = GuardOptions {
        allow_private,
        require_https: None,
        what: "The connector address",
    };
    let url = public_url_guard(&base_url, &opts)
        .await
        .map_err(|m| E::Http(400, m))?
        .url;
    if url.query().is_some_and(|q| !q.is_empty()) || url.fragment().is_some_and(|f| !f.is_empty()) {
        return refuse(
            400,
            "The connector address has no query or fragment: give the path in each call.",
        );
    }
    let header = first_of(field(&body, "header")?, stored("header"), "authorization");
    if !header_ok(&header) {
        return refuse(
            400,
            "The secret header is a plain header name such as authorization or x-api-key.",
        );
    }
    let (mut enc, mut hint) = match &was {
        Some(r) => (
            r.get("secret_enc").cloned().unwrap_or(SqlValue::Null),
            r.get("hint").cloned().unwrap_or(SqlValue::Null),
        ),
        None => (SqlValue::Null, SqlValue::Null),
    };
    let secret = field(&body, "secret")?;
    let given = secret
        .filter(|s| !s.is_null())
        .map(js::string_of)
        .filter(|s| !s.is_empty());
    if let Some(s) = &given {
        let Some(k) = key() else {
            return refuse(
                503,
                "Connector secrets cannot be stored: the server has no SCHEDMATE_CONNECTOR_SECRET.",
            );
        };
        if js::utf16_len(s) > 4000 {
            return refuse(413, "The secret is too long.");
        }
        let obj = js::object(vec![("secret".into(), json!(s))]);
        enc = SqlValue::Text(seal(&k, &obj).map_err(E::Other)?);
        let units: Vec<u16> = s.encode_utf16().collect();
        hint = SqlValue::Text(if units.len() > 8 {
            format!("...{}", String::from_utf16_lossy(&units[units.len() - 4..]))
        } else {
            String::new()
        });
    }
    if secret == Some(&Value::Null) {
        enc = SqlValue::Null;
        hint = SqlValue::Null;
    }
    let changed = secret.is_some_and(|s| !s.is_null() && *s != Value::String(String::new()));
    let full = url
        .as_str()
        .strip_suffix('/')
        .unwrap_or(url.as_str())
        .to_string();
    let origin_path = format!("{}{}", url.origin().ascii_serialization(), url.path());
    let by = if user.email.is_empty() {
        user.id.clone()
    } else {
        user.email.clone()
    };
    let at = migrate::iso_from_ms((app.clock)());
    let out = app
        .db
        .call(move |t| {
            t.run(
                "INSERT INTO ext_connectors (account_id, name, base_url, header, secret_enc, hint, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (account_id, name) DO UPDATE SET base_url = excluded.base_url, header = excluded.header, secret_enc = excluded.secret_enc, hint = excluded.hint, updated_by = excluded.updated_by, updated_at = excluded.updated_at",
                &[org.clone(), text(&name), text(&full), text(&header), enc, hint, text(&by), text(&at)],
            )?;
            let detail = JsValue::Obj(vec![
                ("baseUrl".into(), JsValue::Str(origin_path)),
                ("header".into(), JsValue::Str(header.clone())),
                ("secretChanged".into(), JsValue::Bool(changed)),
            ]);
            trail(t, &user, &org, &format!("setup {name}"), detail, &at);
            let r = row(t, &org, &name)?.ok_or_else(|| E::Other("connector row missing after save".into()))?;
            Ok::<String, E>(JsValue::Obj(vec![("connector".into(), view(&r))]).stringify())
        })
        .await?;
    Ok(out)
}

fn remove(t: &Tx<'_>, user: &User, org: &SqlValue, name: &str, at: &str) -> R<String> {
    owner(t, user, org)?;
    name_of(name)?;
    let r = t.run(
        "DELETE FROM ext_connectors WHERE account_id = ? AND name = ?",
        &[org.clone(), text(name)],
    )?;
    if r.changes == 0 {
        return refuse(404, "Not found.");
    }
    trail(t, user, org, &format!("remove {name}"), JsValue::Null, at);
    Ok(r#"{"removed":true}"#.into())
}

struct Trail<'a> {
    user: &'a User,
    org: &'a SqlValue,
    subject: &'a str,
    result: &'a str,
    detail: JsValue,
    message: Option<&'a str>,
    at: &'a str,
}

fn trail_full(t: &Tx<'_>, tr: Trail<'_>) {
    let mut fields = vec![
        ("action".into(), JsValue::Str("connector".into())),
        ("subject".into(), JsValue::Str(tr.subject.into())),
        ("result".into(), JsValue::Str(tr.result.into())),
        ("detail".into(), tr.detail),
    ];
    if let Some(m) = tr.message {
        fields.push(("message".into(), JsValue::Str(m.into())));
    }
    let row = JsValue::Obj(fields);
    if let Err(e) = crate::audit::add_row(t, tr.user, tr.org, &row, tr.at) {
        eprintln!("{e:?}");
    }
}

fn period_ms(cadence: &str) -> i64 {
    match cadence {
        "hourly" => 3_600_000,
        "daily" => 86_400_000,
        "weekly" => 7 * 86_400_000,
        "monthly" => 30 * 86_400_000,
        _ => 0,
    }
}

fn is_connector_scope(s: &str) -> bool {
    let Some(rest) = s.strip_prefix("connectors:") else {
        return false;
    };
    let b = rest.as_bytes();
    !b.is_empty()
        && b.len() <= 40
        && b[0].is_ascii_lowercase()
        && b.iter()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-')
}

struct ServerCmd {
    id: String,
    name: String,
    file: String,
    cadence: String,
}

fn commands_of(manifest: &JsValue) -> Vec<ServerCmd> {
    let Some(JsValue::Arr(cmds)) = manifest.get("commands") else {
        return vec![];
    };
    let mut out = vec![];
    for c in cmds {
        if !c.get("kind").is_some_and(|k| k.is_str("js")) {
            continue;
        }
        let Some(JsValue::Arr(placements)) = c.get("placements") else {
            continue;
        };
        let hit = placements.iter().find(|p| {
            p.get("at").is_some_and(|a| a.is_str("routine.cadence"))
                && p.get("run").is_some_and(|r| r.is_str("server"))
        });
        let Some(p) = hit else {
            continue;
        };
        let id = c.get("id").map_or_else(String::new, JsValue::string);
        let name = match c.get("name") {
            Some(v) if v.truthy() => v.string(),
            _ => id.clone(),
        };
        let file = c.get("file").map_or_else(String::new, JsValue::string);
        let cadence = p.get("cadence").map_or_else(String::new, JsValue::string);
        out.push(ServerCmd {
            id,
            name,
            file,
            cadence,
        });
    }
    out
}

fn verified_key(t: &Tx<'_>, key: &str) -> R<bool> {
    let r = t.get(
        "SELECT a.verified FROM pub_listings l JOIN pub_authors a ON a.user_id = l.user_id WHERE l.key = ?",
        &[text(key)],
    )?;
    Ok(r.is_some_and(|row| row.truthy("verified")))
}

struct LiveExt {
    manifest: JsValue,
    files: JsValue,
    version: String,
    refused: Option<JsValue>,
}

fn live(t: &Tx<'_>, org: &SqlValue, k: &str) -> R<Option<LiveExt>> {
    let Some(p) = t.get(
        "SELECT * FROM ext_packages WHERE account_id = ? AND key = ? AND removed_at IS NULL",
        &[org.clone(), text(k)],
    )?
    else {
        return Ok(None);
    };
    if !p.truthy("live_version") {
        return Ok(None);
    }
    let version = p.text("live_version");
    let Some(v) = t.get(
        "SELECT manifest, files FROM ext_versions WHERE account_id = ? AND key = ? AND version = ?",
        &[org.clone(), text(k), text(&version)],
    )?
    else {
        return Ok(None);
    };
    let manifest = jsvalue::parse(&v.text("manifest")).map_err(|e| E::Other(e.to_string()))?;
    let files = jsvalue::parse(&v.text("files")).map_err(|e| E::Other(e.to_string()))?;
    let pol_row = t.get(
        "SELECT data FROM ext_policy WHERE account_id = ?",
        std::slice::from_ref(org),
    )?;
    let pol_val = match pol_row {
        Some(r) => Some(jsvalue::parse(&r.text("data")).map_err(|e| E::Other(e.to_string()))?),
        None => None,
    };
    let policy = pl::normalize_policy(pol_val.as_ref());
    let kill_rows = t.all("SELECT key, version, reason FROM ext_kill", &[])?;
    let kill: Vec<Kill> = kill_rows
        .iter()
        .map(|r| Kill {
            key: r.text("key"),
            version: r.text("version"),
            reason: r.text("reason"),
        })
        .collect();
    let company = !p.truthy("imported");
    let verified = p.text("source") == "public" && verified_key(t, k)?;
    let refused = match pl::refusal(&manifest, &policy, company, verified, &kill) {
        Some(json_s) => Some(jsvalue::parse(&json_s).map_err(|e| E::Other(e.to_string()))?),
        None => None,
    };
    Ok(Some(LiveExt {
        manifest,
        files,
        version,
        refused,
    }))
}

fn runs_list(t: &Tx<'_>, user: &User, org: &SqlValue, k: &str, now_ms: i64) -> R<String> {
    role(t, user, org)?;
    if !pl::is_key(k) {
        return refuse(404, "Not found.");
    }
    let Some(l) = live(t, org, k)? else {
        return refuse(404, "Not found.");
    };
    let state_rows = t.all(
        "SELECT * FROM ext_runs WHERE account_id = ? AND key = ?",
        &[org.clone(), text(k)],
    )?;
    let state: HashMap<String, &Row> = state_rows.iter().map(|r| (r.text("command"), r)).collect();
    let now_iso = migrate::iso_from_ms(now_ms);
    let mut items = vec![];
    for cmd in commands_of(&l.manifest) {
        let s = state.get(&cmd.id).copied();
        let last_at_str = s.filter(|r| r.truthy("last_at")).map(|r| r.text("last_at"));
        let last_at = match &last_at_str {
            Some(ts) => JsValue::Str(ts.clone()),
            None => JsValue::Null,
        };
        let status = match s.and_then(|r| r.get("status")) {
            Some(v) if *v != SqlValue::Null => JsValue::sql(v),
            _ => JsValue::Null,
        };
        let result = match s.filter(|r| r.truthy("result")) {
            Some(r) => jsvalue::parse(&r.text("result")).unwrap_or(JsValue::Null),
            None => JsValue::Null,
        };
        let error = match s.and_then(|r| r.get("error")) {
            Some(v) if *v != SqlValue::Null => JsValue::sql(v),
            _ => JsValue::Null,
        };
        let calls = s
            .and_then(|r| r.get("calls"))
            .map_or(0.0, |v| JsValue::sql(v).number());
        let next_at = match &last_at_str {
            Some(ts) => {
                let d = jsvalue::date_parse(ts);
                let base = if d.is_finite() { d as i64 } else { now_ms };
                migrate::iso_from_ms(base + period_ms(&cmd.cadence))
            }
            None => now_iso.clone(),
        };
        items.push(JsValue::Obj(vec![
            ("command".into(), JsValue::Str(cmd.id)),
            ("name".into(), JsValue::Str(cmd.name)),
            ("cadence".into(), JsValue::Str(cmd.cadence)),
            ("lastAt".into(), last_at),
            ("status".into(), status),
            ("result".into(), result),
            ("error".into(), error),
            ("calls".into(), JsValue::Num(calls)),
            ("nextAt".into(), JsValue::Str(next_at)),
        ]));
    }
    Ok(JsValue::Obj(vec![
        ("version".into(), JsValue::Str(l.version)),
        ("refused".into(), l.refused.unwrap_or(JsValue::Null)),
        ("runs".into(), JsValue::Arr(items)),
    ])
    .stringify())
}

fn path_ok(path: &str) -> bool {
    if !path.starts_with('/') || path.starts_with("//") {
        return false;
    }
    let lower = path.to_ascii_lowercase();
    if lower.contains('\\') || lower.contains('#') || lower.contains("%2e") || lower.contains("%2f")
    {
        return false;
    }
    for seg in path.split('/') {
        if seg == "." || seg == ".." {
            return false;
        }
    }
    true
}

struct CallCtx {
    org: SqlValue,
    ext_ref: String,
    actor: User,
    trigger: String,
    calls: usize,
    scopes: HashSet<String>,
}

async fn call_connector(
    app: &App,
    cctx: &mut CallCtx,
    name: &str,
    req: &Value,
) -> Result<Value, String> {
    let scope = format!("connectors:{name}");
    if !cctx.scopes.contains(&scope) {
        return Err(format!(
            "SCOPE_DENIED: {} may not use the connector \"{name}\" (scope connectors:{name}).",
            cctx.ext_ref
        ));
    }
    cctx.calls += 1;
    if cctx.calls > MAX_CALLS {
        return Err(format!(
            "RATE_LIMITED: at most {MAX_CALLS} connector calls in one run."
        ));
    }
    let org_c = cctx.org.clone();
    let name_s = name.to_string();
    let c = if name_of(name).is_ok() {
        app.db
            .call(move |t| row(t, &org_c, &name_s))
            .await
            .map_err(|e| format!("INTERNAL: {e:?}"))?
    } else {
        None
    };
    let Some(c) = c else {
        return Err(format!(
            "NOT_FOUND: your organisation has no connector \"{name}\"."
        ));
    };
    let empty_obj = json!({});
    let r = if req.is_object() { req } else { &empty_obj };
    let method = r
        .get("method")
        .filter(|v| js::truthy(v))
        .map(js::string_of)
        .unwrap_or_else(|| "GET".into())
        .to_ascii_uppercase();
    let path = r
        .get("path")
        .filter(|v| js::truthy(v))
        .map(js::string_of)
        .unwrap_or_else(|| "/".into());
    if !["GET", "POST", "PUT", "PATCH", "DELETE"].contains(&method.as_str()) {
        return Err("VALIDATION: method is one of GET, POST, PUT, PATCH, DELETE.".into());
    }
    if !path_ok(&path) {
        return Err(
            "VALIDATION: path is a plain path below the connector address, like /items.".into(),
        );
    }
    let base_url = c.text("base_url");
    let base = Url::parse(&base_url).map_err(|e| format!("VALIDATION: {e}"))?;
    let joined_path = format!("{}{}", base.path().trim_end_matches('/'), path);
    let mut u = base
        .join(&joined_path)
        .map_err(|e| format!("VALIDATION: {e}"))?;
    if let Some(q) = r.get("query").and_then(Value::as_object) {
        let mut pairs: Vec<(String, String)> = u
            .query_pairs()
            .map(|(k, v)| (k.into_owned(), v.into_owned()))
            .collect();
        for (k, v) in q {
            let val = js::string_of(v);
            if let Some(slot) = pairs.iter_mut().find(|(ek, _)| ek == k) {
                slot.1 = val;
            } else {
                pairs.push((k.clone(), val));
            }
        }
        let mut qp = u.query_pairs_mut();
        qp.clear();
        for (k, v) in pairs {
            qp.append_pair(&k, &v);
        }
    }
    let body_str = match r.get("body") {
        None => None,
        Some(v) => Some(serde_json::to_string(v).map_err(|e| format!("VALIDATION: {e}"))?),
    };
    if let Some(ref b) = body_str
        && js::utf16_len(b) > MAX_BODY
    {
        return Err(format!(
            "VALIDATION: the request body is over {} KB.",
            MAX_BODY / 1024
        ));
    }
    let mut headers: Vec<(String, String)> =
        vec![("accept".into(), "application/json, text/plain;q=0.9".into())];
    if body_str.is_some() {
        headers.push(("content-type".into(), "application/json".into()));
    }
    if c.truthy("secret_enc") {
        let Some(k) = key() else {
            return Err(
                "INTERNAL: the server has no SCHEDMATE_CONNECTOR_SECRET to open the connector secret."
                    .into(),
            );
        };
        let opened = open(&k, &c.text("secret_enc"))
            .ok_or_else(|| "INTERNAL: could not open the connector secret.".to_string())?;
        let sec_val: Value = serde_json::from_str(&opened)
            .map_err(|_| "INTERNAL: bad connector secret payload.".to_string())?;
        let sec_str = sec_val
            .get("secret")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        headers.push((c.text("header").to_ascii_lowercase(), sec_str));
    }

    let allow_private = std::env::var("SCHEDMATE_ALLOW_PRIVATE_CONNECTORS").is_ok_and(|v| v == "1");
    let opts = GuardOptions {
        allow_private,
        require_https: None,
        what: "The connector address",
    };
    let t0 = (app.clock)();
    let checked = match public_url_guard(u.as_str(), &opts).await {
        Ok(ch) => ch,
        Err(msg) => {
            let at = migrate::iso_from_ms((app.clock)());
            let (actor, org_c, subj, trig, m_c, p_c, msg_c) = (
                cctx.actor.clone(),
                cctx.org.clone(),
                format!("{} -> {name}", cctx.ext_ref),
                cctx.trigger.clone(),
                method.clone(),
                path.clone(),
                js::slice_utf16(&msg, 300),
            );
            let _ = app
                .db
                .call(move |t| -> R<()> {
                    let detail = JsValue::Obj(vec![
                        ("method".into(), JsValue::Str(m_c)),
                        ("path".into(), JsValue::Str(p_c)),
                        ("trigger".into(), JsValue::Str(trig)),
                    ]);
                    trail_full(
                        t,
                        Trail {
                            user: &actor,
                            org: &org_c,
                            subject: &subj,
                            result: "error",
                            detail,
                            message: Some(&msg_c),
                            at: &at,
                        },
                    );
                    Ok(())
                })
                .await;
            return Err(format!("CONNECTOR: {}", js::slice_utf16(&msg, 300)));
        }
    };
    let policy = match checked.address {
        Some(ip) => Policy::pinned(ip),
        None => Policy {
            follow: false,
            ..Policy::fetch()
        },
    };
    let hdr_refs: Vec<(&str, &str)> = headers
        .iter()
        .map(|(k, v)| (k.as_str(), v.as_str()))
        .collect();
    let res = match outbound::send(
        &method,
        checked.url.as_str(),
        &hdr_refs,
        body_str.map(String::into_bytes),
        &policy,
    )
    .await
    {
        Ok(ans) => {
            if ans.body.len() > MAX_ANSWER {
                let msg = "the answer is over 1 MB".to_string();
                let at = migrate::iso_from_ms((app.clock)());
                let (actor, org_c, subj, trig, m_c, p_c, msg_c) = (
                    cctx.actor.clone(),
                    cctx.org.clone(),
                    format!("{} -> {name}", cctx.ext_ref),
                    cctx.trigger.clone(),
                    method.clone(),
                    path.clone(),
                    msg.clone(),
                );
                let _ = app
                    .db
                    .call(move |t| -> R<()> {
                        let detail = JsValue::Obj(vec![
                            ("method".into(), JsValue::Str(m_c)),
                            ("path".into(), JsValue::Str(p_c)),
                            ("trigger".into(), JsValue::Str(trig)),
                        ]);
                        trail_full(
                            t,
                            Trail {
                                user: &actor,
                                org: &org_c,
                                subject: &subj,
                                result: "error",
                                detail,
                                message: Some(&msg_c),
                                at: &at,
                            },
                        );
                        Ok(())
                    })
                    .await;
                return Err(format!("CONNECTOR: {msg}"));
            }
            ans
        }
        Err(e) => {
            let msg = js::slice_utf16(&e.to_string(), 300);
            let at = migrate::iso_from_ms((app.clock)());
            let (actor, org_c, subj, trig, m_c, p_c, msg_c) = (
                cctx.actor.clone(),
                cctx.org.clone(),
                format!("{} -> {name}", cctx.ext_ref),
                cctx.trigger.clone(),
                method.clone(),
                path.clone(),
                msg.clone(),
            );
            let _ = app
                .db
                .call(move |t| -> R<()> {
                    let detail = JsValue::Obj(vec![
                        ("method".into(), JsValue::Str(m_c)),
                        ("path".into(), JsValue::Str(p_c)),
                        ("trigger".into(), JsValue::Str(trig)),
                    ]);
                    trail_full(
                        t,
                        Trail {
                            user: &actor,
                            org: &org_c,
                            subject: &subj,
                            result: "error",
                            detail,
                            message: Some(&msg_c),
                            at: &at,
                        },
                    );
                    Ok(())
                })
                .await;
            return Err(format!("CONNECTOR: {msg}"));
        }
    };
    let status = res.status;
    let content_type = res.header("content-type").unwrap_or("").to_string();
    let body_text = res.text();
    let elapsed = (app.clock)() - t0;
    let at = migrate::iso_from_ms((app.clock)());
    let (actor, org_c, subj, trig, m_c, p_c) = (
        cctx.actor.clone(),
        cctx.org.clone(),
        format!("{} -> {name}", cctx.ext_ref),
        cctx.trigger.clone(),
        method,
        path,
    );
    let _ = app
        .db
        .call(move |t| -> R<()> {
            let detail = JsValue::Obj(vec![
                ("method".into(), JsValue::Str(m_c)),
                ("path".into(), JsValue::Str(p_c)),
                ("status".into(), JsValue::Num(f64::from(status))),
                ("ms".into(), JsValue::Num(elapsed as f64)),
                ("trigger".into(), JsValue::Str(trig)),
            ]);
            trail_full(
                t,
                Trail {
                    user: &actor,
                    org: &org_c,
                    subject: &subj,
                    result: if status < 400 { "ok" } else { "error" },
                    detail,
                    message: None,
                    at: &at,
                },
            );
            Ok(())
        })
        .await;
    let out_body = if content_type.to_ascii_lowercase().contains("json") {
        serde_json::from_str::<Value>(&body_text).unwrap_or(Value::String(body_text))
    } else {
        Value::String(body_text)
    };
    Ok(json!({
        "status": status,
        "contentType": content_type,
        "body": out_body,
    }))
}

// =========================================================================
// Pure-Rust Bounded Extension JS Sandbox (zero Node subprocess, zero ambient authority)
// =========================================================================

const MAX_SANDBOX_STEPS: usize = 10_000;

#[derive(Debug, Clone, PartialEq)]
enum SxTok {
    Ident(String),
    Str(String),
    Num(f64),
    Sym(String),
    Eof,
}

fn sx_lex(src: &str) -> Result<Vec<SxTok>, String> {
    let chars: Vec<char> = src.chars().collect();
    let mut i = 0;
    let mut out = Vec::new();
    while i < chars.len() {
        let c = chars[i];
        if c.is_whitespace() {
            i += 1;
            continue;
        }
        if c == '/' && i + 1 < chars.len() && chars[i + 1] == '/' {
            while i < chars.len() && chars[i] != '\n' {
                i += 1;
            }
            continue;
        }
        if c == '/' && i + 1 < chars.len() && chars[i + 1] == '*' {
            i += 2;
            while i + 1 < chars.len() && !(chars[i] == '*' && chars[i + 1] == '/') {
                i += 1;
            }
            i += 2;
            continue;
        }
        if c == '\'' || c == '"' || c == '`' {
            let q = c;
            i += 1;
            let mut s = String::new();
            while i < chars.len() && chars[i] != q {
                if chars[i] == '\\' && i + 1 < chars.len() {
                    i += 1;
                    match chars[i] {
                        'n' => s.push('\n'),
                        'r' => s.push('\r'),
                        't' => s.push('\t'),
                        other => s.push(other),
                    }
                } else {
                    s.push(chars[i]);
                }
                i += 1;
            }
            if i >= chars.len() {
                return Err("Unterminated string literal".into());
            }
            i += 1;
            out.push(SxTok::Str(s));
            continue;
        }
        if c.is_ascii_digit() {
            let start = i;
            while i < chars.len() && (chars[i].is_ascii_digit() || chars[i] == '.') {
                i += 1;
            }
            let num_s: String = chars[start..i].iter().collect();
            let n = num_s
                .parse::<f64>()
                .map_err(|_| format!("Bad number literal: {num_s}"))?;
            out.push(SxTok::Num(n));
            continue;
        }
        if c.is_ascii_alphabetic() || c == '_' || c == '$' {
            let start = i;
            while i < chars.len()
                && (chars[i].is_ascii_alphanumeric() || chars[i] == '_' || chars[i] == '$')
            {
                i += 1;
            }
            out.push(SxTok::Ident(chars[start..i].iter().collect()));
            continue;
        }
        let two: String = chars[i..(i + 2).min(chars.len())].iter().collect();
        let three: String = chars[i..(i + 3).min(chars.len())].iter().collect();
        if matches!(three.as_str(), "===" | "!==") {
            out.push(SxTok::Sym(three));
            i += 3;
            continue;
        }
        if matches!(two.as_str(), "==" | "!=" | "<=" | ">=" | "&&" | "||") {
            out.push(SxTok::Sym(two));
            i += 2;
            continue;
        }
        out.push(SxTok::Sym(c.to_string()));
        i += 1;
    }
    out.push(SxTok::Eof);
    Ok(out)
}

#[derive(Debug, Clone)]
enum SxExpr {
    Null,
    Bool(bool),
    Num(f64),
    Str(String),
    Ident(String),
    Obj(Vec<(String, SxExpr)>),
    Arr(Vec<SxExpr>),
    Member(Box<SxExpr>, String),
    Index(Box<SxExpr>, Box<SxExpr>),
    Call(Box<SxExpr>, Vec<SxExpr>),
    Unary(String, Box<SxExpr>),
    Binary(String, Box<SxExpr>, Box<SxExpr>),
    Assign(Box<SxExpr>, Box<SxExpr>),
}

#[derive(Debug, Clone)]
enum SxStmt {
    Decl(String, SxExpr),
    Return(Option<SxExpr>),
    Throw(SxExpr),
    TryCatch {
        try_body: Vec<SxStmt>,
        err_name: Option<String>,
        catch_body: Vec<SxStmt>,
    },
    If {
        cond: SxExpr,
        then_body: Vec<SxStmt>,
        else_body: Vec<SxStmt>,
    },
    While {
        cond: SxExpr,
        body: Vec<SxStmt>,
    },
    Expr(SxExpr),
}

struct SxParser {
    toks: Vec<SxTok>,
    pos: usize,
}

impl SxParser {
    fn peek(&self) -> &SxTok {
        self.toks.get(self.pos).unwrap_or(&SxTok::Eof)
    }

    fn next(&mut self) -> SxTok {
        let t = self.peek().clone();
        if self.pos < self.toks.len() {
            self.pos += 1;
        }
        t
    }

    fn eat_sym(&mut self, s: &str) -> bool {
        if matches!(self.peek(), SxTok::Sym(x) if x == s) {
            self.pos += 1;
            true
        } else {
            false
        }
    }

    fn expect_sym(&mut self, s: &str) -> Result<(), String> {
        if self.eat_sym(s) {
            Ok(())
        } else {
            Err(format!("Expected '{s}'"))
        }
    }

    fn eat_ident(&mut self, s: &str) -> bool {
        if matches!(self.peek(), SxTok::Ident(x) if x == s) {
            self.pos += 1;
            true
        } else {
            false
        }
    }

    fn parse_program(&mut self) -> Result<Vec<SxStmt>, String> {
        let mut stmts = Vec::new();
        while !matches!(self.peek(), SxTok::Eof) {
            if self.eat_sym(";") {
                continue;
            }
            stmts.push(self.parse_stmt()?);
        }
        Ok(stmts)
    }

    fn parse_block(&mut self) -> Result<Vec<SxStmt>, String> {
        self.expect_sym("{")?;
        let mut stmts = Vec::new();
        while !matches!(self.peek(), SxTok::Eof) && !self.eat_sym("}") {
            if self.eat_sym(";") {
                continue;
            }
            stmts.push(self.parse_stmt()?);
        }
        Ok(stmts)
    }

    fn parse_stmt(&mut self) -> Result<SxStmt, String> {
        if self.eat_ident("const") || self.eat_ident("let") || self.eat_ident("var") {
            let SxTok::Ident(name) = self.next() else {
                return Err("Expected variable name".into());
            };
            let expr = if self.eat_sym("=") {
                self.parse_expr()?
            } else {
                SxExpr::Null
            };
            self.eat_sym(";");
            return Ok(SxStmt::Decl(name, expr));
        }
        if self.eat_ident("return") {
            let expr = if self.eat_sym(";") || matches!(self.peek(), SxTok::Sym(s) if s == "}") {
                None
            } else {
                let e = self.parse_expr()?;
                self.eat_sym(";");
                Some(e)
            };
            return Ok(SxStmt::Return(expr));
        }
        if self.eat_ident("throw") {
            let e = self.parse_expr()?;
            self.eat_sym(";");
            return Ok(SxStmt::Throw(e));
        }
        if self.eat_ident("try") {
            let try_body = self.parse_block()?;
            if !self.eat_ident("catch") {
                return Err("Expected catch after try".into());
            }
            let err_name = if self.eat_sym("(") {
                let SxTok::Ident(n) = self.next() else {
                    return Err("Expected catch binding".into());
                };
                self.expect_sym(")")?;
                Some(n)
            } else {
                None
            };
            let catch_body = self.parse_block()?;
            return Ok(SxStmt::TryCatch {
                try_body,
                err_name,
                catch_body,
            });
        }
        if self.eat_ident("if") {
            self.expect_sym("(")?;
            let cond = self.parse_expr()?;
            self.expect_sym(")")?;
            let then_body = if matches!(self.peek(), SxTok::Sym(s) if s == "{") {
                self.parse_block()?
            } else {
                vec![self.parse_stmt()?]
            };
            let else_body = if self.eat_ident("else") {
                if matches!(self.peek(), SxTok::Sym(s) if s == "{") {
                    self.parse_block()?
                } else {
                    vec![self.parse_stmt()?]
                }
            } else {
                vec![]
            };
            return Ok(SxStmt::If {
                cond,
                then_body,
                else_body,
            });
        }
        if self.eat_ident("while") {
            self.expect_sym("(")?;
            let cond = self.parse_expr()?;
            self.expect_sym(")")?;
            let body = self.parse_block()?;
            return Ok(SxStmt::While { cond, body });
        }
        let e = self.parse_expr()?;
        self.eat_sym(";");
        Ok(SxStmt::Expr(e))
    }

    fn parse_expr(&mut self) -> Result<SxExpr, String> {
        let lhs = self.parse_or()?;
        if self.eat_sym("=") {
            let rhs = self.parse_expr()?;
            return Ok(SxExpr::Assign(Box::new(lhs), Box::new(rhs)));
        }
        Ok(lhs)
    }

    fn parse_or(&mut self) -> Result<SxExpr, String> {
        let mut lhs = self.parse_and()?;
        while self.eat_sym("||") {
            let rhs = self.parse_and()?;
            lhs = SxExpr::Binary("||".into(), Box::new(lhs), Box::new(rhs));
        }
        Ok(lhs)
    }

    fn parse_and(&mut self) -> Result<SxExpr, String> {
        let mut lhs = self.parse_eq()?;
        while self.eat_sym("&&") {
            let rhs = self.parse_eq()?;
            lhs = SxExpr::Binary("&&".into(), Box::new(lhs), Box::new(rhs));
        }
        Ok(lhs)
    }

    fn parse_eq(&mut self) -> Result<SxExpr, String> {
        let mut lhs = self.parse_add()?;
        loop {
            let op = match self.peek() {
                SxTok::Sym(s) if matches!(s.as_str(), "===" | "!==" | "==" | "!=" | "<" | "<=" | ">" | ">=") => {
                    s.clone()
                }
                _ => break,
            };
            self.pos += 1;
            let rhs = self.parse_add()?;
            lhs = SxExpr::Binary(op, Box::new(lhs), Box::new(rhs));
        }
        Ok(lhs)
    }

    fn parse_add(&mut self) -> Result<SxExpr, String> {
        let mut lhs = self.parse_unary()?;
        loop {
            let op = match self.peek() {
                SxTok::Sym(s) if matches!(s.as_str(), "+" | "-" | "*" | "/") => s.clone(),
                _ => break,
            };
            self.pos += 1;
            let rhs = self.parse_unary()?;
            lhs = SxExpr::Binary(op, Box::new(lhs), Box::new(rhs));
        }
        Ok(lhs)
    }

    fn parse_unary(&mut self) -> Result<SxExpr, String> {
        if self.eat_ident("await") {
            return self.parse_unary();
        }
        if self.eat_sym("!") {
            return Ok(SxExpr::Unary("!".into(), Box::new(self.parse_unary()?)));
        }
        if self.eat_sym("-") {
            return Ok(SxExpr::Unary("-".into(), Box::new(self.parse_unary()?)));
        }
        self.parse_postfix()
    }

    fn parse_postfix(&mut self) -> Result<SxExpr, String> {
        let mut expr = self.parse_primary()?;
        loop {
            if self.eat_sym(".") {
                let prop = match self.next() {
                    SxTok::Ident(s) => s,
                    _ => return Err("Expected property name".into()),
                };
                expr = SxExpr::Member(Box::new(expr), prop);
            } else if self.eat_sym("[") {
                let idx = self.parse_expr()?;
                self.expect_sym("]")?;
                expr = SxExpr::Index(Box::new(expr), Box::new(idx));
            } else if self.eat_sym("(") {
                let mut args = Vec::new();
                if !self.eat_sym(")") {
                    loop {
                        args.push(self.parse_expr()?);
                        if self.eat_sym(")") {
                            break;
                        }
                        self.expect_sym(",")?;
                    }
                }
                expr = SxExpr::Call(Box::new(expr), args);
            } else {
                break;
            }
        }
        Ok(expr)
    }

    fn parse_primary(&mut self) -> Result<SxExpr, String> {
        match self.next() {
            SxTok::Num(n) => Ok(SxExpr::Num(n)),
            SxTok::Str(s) => Ok(SxExpr::Str(s)),
            SxTok::Ident(s) => match s.as_str() {
                "true" => Ok(SxExpr::Bool(true)),
                "false" => Ok(SxExpr::Bool(false)),
                "null" | "undefined" => Ok(SxExpr::Null),
                _ => Ok(SxExpr::Ident(s)),
            },
            SxTok::Sym(s) if s == "(" => {
                let e = self.parse_expr()?;
                self.expect_sym(")")?;
                Ok(e)
            }
            SxTok::Sym(s) if s == "[" => {
                let mut items = Vec::new();
                if !self.eat_sym("]") {
                    loop {
                        if self.eat_sym("]") {
                            break;
                        }
                        items.push(self.parse_expr()?);
                        if self.eat_sym("]") {
                            break;
                        }
                        self.expect_sym(",")?;
                    }
                }
                Ok(SxExpr::Arr(items))
            }
            SxTok::Sym(s) if s == "{" => {
                let mut entries = Vec::new();
                if !self.eat_sym("}") {
                    loop {
                        if self.eat_sym("}") {
                            break;
                        }
                        let key = match self.next() {
                            SxTok::Ident(k) | SxTok::Str(k) => k,
                            _ => return Err("Expected object key".into()),
                        };
                        let val = if self.eat_sym(":") {
                            self.parse_expr()?
                        } else {
                            SxExpr::Ident(key.clone())
                        };
                        entries.push((key, val));
                        if self.eat_sym("}") {
                            break;
                        }
                        self.expect_sym(",")?;
                    }
                }
                Ok(SxExpr::Obj(entries))
            }
            other => Err(format!("Unexpected token: {other:?}")),
        }
    }
}

enum SxFlow {
    Next,
    Return(JsValue),
    Throw(String),
}

struct SxVm<'a> {
    app: &'a App,
    cctx: &'a mut CallCtx,
    context_js: JsValue,
    vars: HashMap<String, JsValue>,
    logs: Vec<String>,
    steps: usize,
    deadline: tokio::time::Instant,
}

impl<'a> SxVm<'a> {
    fn tick(&mut self) -> Result<(), String> {
        self.steps += 1;
        if self.steps > MAX_SANDBOX_STEPS {
            return Err(format!("Stopped: the run exceeded {MAX_SANDBOX_STEPS} steps."));
        }
        if tokio::time::Instant::now() > self.deadline {
            return Err(format!("Stopped: the run used its {RUN_MS} ms."));
        }
        Ok(())
    }

    fn exec_block<'b>(
        &'b mut self,
        stmts: &'b [SxStmt],
    ) -> std::pin::Pin<Box<dyn std::future::Future<Output = Result<SxFlow, String>> + Send + 'b>>
    {
        Box::pin(async move {
            for s in stmts {
                self.tick()?;
                match s {
                    SxStmt::Decl(name, expr) => {
                        let v = match self.eval_expr(expr).await {
                            Ok(v) => v,
                            Err(e) => return Ok(SxFlow::Throw(e)),
                        };
                        self.vars.insert(name.clone(), v);
                    }
                    SxStmt::Return(opt) => {
                        let v = match opt {
                            Some(e) => match self.eval_expr(e).await {
                                Ok(v) => v,
                                Err(e) => return Ok(SxFlow::Throw(e)),
                            },
                            None => JsValue::Null,
                        };
                        return Ok(SxFlow::Return(v));
                    }
                    SxStmt::Throw(e) => {
                        let msg = match self.eval_expr(e).await {
                            Ok(v) => v.string(),
                            Err(err) => err,
                        };
                        return Ok(SxFlow::Throw(msg));
                    }
                    SxStmt::TryCatch {
                        try_body,
                        err_name,
                        catch_body,
                    } => match self.exec_block(try_body).await? {
                        SxFlow::Throw(msg) => {
                            if let Some(en) = err_name {
                                self.vars.insert(
                                    en.clone(),
                                    JsValue::Obj(vec![("message".into(), JsValue::Str(msg))]),
                                );
                            }
                            match self.exec_block(catch_body).await? {
                                SxFlow::Next => {}
                                flow => return Ok(flow),
                            }
                        }
                        SxFlow::Next => {}
                        flow => return Ok(flow),
                    },
                    SxStmt::If {
                        cond,
                        then_body,
                        else_body,
                    } => {
                        let c = match self.eval_expr(cond).await {
                            Ok(v) => v.truthy(),
                            Err(e) => return Ok(SxFlow::Throw(e)),
                        };
                        let branch = if c { then_body } else { else_body };
                        match self.exec_block(branch).await? {
                            SxFlow::Next => {}
                            flow => return Ok(flow),
                        }
                    }
                    SxStmt::While { cond, body } => loop {
                        self.tick()?;
                        let c = match self.eval_expr(cond).await {
                            Ok(v) => v.truthy(),
                            Err(e) => return Ok(SxFlow::Throw(e)),
                        };
                        if !c {
                            break;
                        }
                        match self.exec_block(body).await? {
                            SxFlow::Next => {}
                            flow => return Ok(flow),
                        }
                    },
                    SxStmt::Expr(e) => {
                        if let Err(err) = self.eval_expr(e).await {
                            return Ok(SxFlow::Throw(err));
                        }
                    }
                }
            }
            Ok(SxFlow::Next)
        })
    }

    fn eval_expr<'b>(
        &'b mut self,
        expr: &'b SxExpr,
    ) -> std::pin::Pin<Box<dyn std::future::Future<Output = Result<JsValue, String>> + Send + 'b>>
    {
        Box::pin(async move {
            self.tick()?;
            match expr {
                SxExpr::Null => Ok(JsValue::Null),
                SxExpr::Bool(b) => Ok(JsValue::Bool(*b)),
                SxExpr::Num(n) => Ok(JsValue::Num(*n)),
                SxExpr::Str(s) => Ok(JsValue::Str(s.clone())),
                SxExpr::Ident(name) => Ok(self.vars.get(name).cloned().unwrap_or(JsValue::Null)),
                SxExpr::Arr(items) => {
                    let mut out = Vec::with_capacity(items.len());
                    for it in items {
                        out.push(self.eval_expr(it).await?);
                    }
                    Ok(JsValue::Arr(out))
                }
                SxExpr::Obj(entries) => {
                    let mut out = Vec::with_capacity(entries.len());
                    for (k, v) in entries {
                        let ev = self.eval_expr(v).await?;
                        if let Some(pos) = out.iter().position(|(ek, _)| ek == k) {
                            out[pos].1 = ev;
                        } else {
                            out.push((k.clone(), ev));
                        }
                    }
                    Ok(JsValue::Obj(out))
                }
                SxExpr::Member(base, prop) => {
                    let b = self.eval_expr(base).await?;
                    Ok(match b {
                        JsValue::Obj(ref pairs) => pairs
                            .iter()
                            .find(|(k, _)| k == prop)
                            .map(|(_, v)| v.clone())
                            .unwrap_or(JsValue::Null),
                        JsValue::Arr(ref a) if prop == "length" => JsValue::Num(a.len() as f64),
                        JsValue::Str(ref s) if prop == "length" => {
                            JsValue::Num(js::utf16_len(s) as f64)
                        }
                        _ => JsValue::Null,
                    })
                }
                SxExpr::Index(base, idx) => {
                    let b = self.eval_expr(base).await?;
                    let i = self.eval_expr(idx).await?;
                    Ok(match b {
                        JsValue::Obj(ref pairs) => {
                            let k = i.string();
                            pairs
                                .iter()
                                .find(|(ek, _)| ek == &k)
                                .map(|(_, v)| v.clone())
                                .unwrap_or(JsValue::Null)
                        }
                        JsValue::Arr(ref a) => a
                            .get(i.number() as usize)
                            .cloned()
                            .unwrap_or(JsValue::Null),
                        _ => JsValue::Null,
                    })
                }
                SxExpr::Unary(op, inner) => {
                    let v = self.eval_expr(inner).await?;
                    Ok(match op.as_str() {
                        "!" => JsValue::Bool(!v.truthy()),
                        "-" => JsValue::Num(-v.number()),
                        _ => v,
                    })
                }
                SxExpr::Binary(op, l, r) => {
                    if op == "&&" {
                        let lv = self.eval_expr(l).await?;
                        return if !lv.truthy() {
                            Ok(lv)
                        } else {
                            self.eval_expr(r).await
                        };
                    }
                    if op == "||" {
                        let lv = self.eval_expr(l).await?;
                        return if lv.truthy() {
                            Ok(lv)
                        } else {
                            self.eval_expr(r).await
                        };
                    }
                    let lv = self.eval_expr(l).await?;
                    let rv = self.eval_expr(r).await?;
                    Ok(match op.as_str() {
                        "+" => match (&lv, &rv) {
                            (JsValue::Str(_), _) | (_, JsValue::Str(_)) => {
                                JsValue::Str(format!("{}{}", lv.string(), rv.string()))
                            }
                            _ => JsValue::Num(lv.number() + rv.number()),
                        },
                        "-" => JsValue::Num(lv.number() - rv.number()),
                        "*" => JsValue::Num(lv.number() * rv.number()),
                        "/" => JsValue::Num(lv.number() / rv.number()),
                        "===" | "==" => JsValue::Bool(lv.stringify() == rv.stringify()),
                        "!==" | "!=" => JsValue::Bool(lv.stringify() != rv.stringify()),
                        "<" => JsValue::Bool(lv.number() < rv.number()),
                        "<=" => JsValue::Bool(lv.number() <= rv.number()),
                        ">" => JsValue::Bool(lv.number() > rv.number()),
                        ">=" => JsValue::Bool(lv.number() >= rv.number()),
                        _ => JsValue::Null,
                    })
                }
                SxExpr::Assign(lhs, rhs) => {
                    let val = self.eval_expr(rhs).await?;
                    match lhs.as_ref() {
                        SxExpr::Ident(name) => {
                            self.vars.insert(name.clone(), val.clone());
                        }
                        SxExpr::Member(base, prop) => {
                            if let SxExpr::Ident(obj_name) = base.as_ref()
                                && let Some(JsValue::Obj(pairs)) = self.vars.get_mut(obj_name)
                            {
                                if let Some(p) = pairs.iter_mut().find(|(k, _)| k == prop) {
                                    p.1 = val.clone();
                                } else {
                                    pairs.push((prop.clone(), val.clone()));
                                }
                            }
                        }
                        SxExpr::Index(base, idx) => {
                            let k = self.eval_expr(idx).await?.string();
                            if let SxExpr::Ident(obj_name) = base.as_ref()
                                && let Some(JsValue::Obj(pairs)) = self.vars.get_mut(obj_name)
                            {
                                if let Some(p) = pairs.iter_mut().find(|(ek, _)| ek == &k) {
                                    p.1 = val.clone();
                                } else {
                                    pairs.push((k, val.clone()));
                                }
                            }
                        }
                        _ => {}
                    }
                    Ok(val)
                }
                SxExpr::Call(callee, args) => {
                    let mut eval_args = Vec::with_capacity(args.len());
                    for a in args {
                        eval_args.push(self.eval_expr(a).await?);
                    }
                    if let SxExpr::Member(base, method) = callee.as_ref()
                        && let SxExpr::Ident(obj) = base.as_ref()
                        && obj == "api"
                    {
                        return match method.as_str() {
                            "context" => Ok(self.context_js.clone()),
                            "log" => {
                                let msg = eval_args
                                    .first()
                                    .map(JsValue::string)
                                    .unwrap_or_default();
                                if self.logs.len() < 100 {
                                    self.logs.push(js::slice_utf16(&msg, 500));
                                }
                                Ok(JsValue::Null)
                            }
                            "connector" => {
                                let name = eval_args
                                    .first()
                                    .map(JsValue::string)
                                    .unwrap_or_default();
                                let req_v: Value = eval_args
                                    .get(1)
                                    .and_then(|v| serde_json::from_str(&v.stringify()).ok())
                                    .unwrap_or_else(|| json!({}));
                                let res = call_connector(self.app, self.cctx, &name, &req_v).await?;
                                Ok(jsvalue::parse(&res.to_string()).unwrap_or(JsValue::Null))
                            }
                            other => Err(format!("Unknown function {other}")),
                        };
                    }
                    Err("Unsupported call in extension sandbox".into())
                }
            }
        })
    }
}

async fn run_sandbox_bridge(
    app: &App,
    cctx: &mut CallCtx,
    code: &str,
    context_obj: Value,
) -> Result<(bool, String, Option<String>, Vec<String>), E> {
    let toks = match sx_lex(code) {
        Ok(t) => t,
        Err(e) => return Ok((false, "null".into(), Some(e), vec![])),
    };
    let mut parser = SxParser { toks, pos: 0 };
    let stmts = match parser.parse_program() {
        Ok(s) => s,
        Err(e) => return Ok((false, "null".into(), Some(e), vec![])),
    };
    let context_js = jsvalue::parse(&context_obj.to_string()).unwrap_or(JsValue::Obj(vec![]));
    let mut vm = SxVm {
        app,
        cctx,
        context_js,
        vars: HashMap::new(),
        logs: Vec::new(),
        steps: 0,
        deadline: tokio::time::Instant::now() + std::time::Duration::from_millis(RUN_MS),
    };
    match vm.exec_block(&stmts).await {
        Ok(SxFlow::Return(v)) => Ok((true, v.stringify(), None, vm.logs)),
        Ok(SxFlow::Next) => Ok((true, "null".into(), None, vm.logs)),
        Ok(SxFlow::Throw(err)) => Ok((false, "null".into(), Some(err), vm.logs)),
        Err(err) => Ok((false, "null".into(), Some(err), vm.logs)),
    }
}

async fn run_command(
    app: &App,
    org: SqlValue,
    k: String,
    cmd_id: String,
    trigger: &str,
    by: Option<User>,
) -> R<(String, String)> {
    let (org_c, k_c) = (org.clone(), k.clone());
    let l = app.db.call(move |t| live(t, &org_c, &k_c)).await?;
    let Some(l) = l else {
        return refuse(404, "Not found.");
    };
    let cmds = commands_of(&l.manifest);
    let Some(hit) = cmds.into_iter().find(|c| c.id == cmd_id) else {
        return Err(E::Http(
            404,
            format!("{k}@{} has no server command \"{cmd_id}\".", l.version),
        ));
    };
    let ext_ref = format!("x:{k}@{}", l.version);
    let actor = by.unwrap_or_else(|| User {
        id: String::new(),
        email: ext_ref.clone(),
        name: String::new(),
    });
    let at = migrate::iso_from_ms((app.clock)());
    if let Some(refused) = l.refused {
        let r_code = refused
            .get("code")
            .map_or_else(String::new, JsValue::string);
        let r_msg = refused
            .get("message")
            .map_or_else(String::new, JsValue::string);
        let (org_c, k_c, cmd_c, ver_c, at_c, msg_c, actor_c, ref_c, trig_c, code_c) = (
            org.clone(),
            k.clone(),
            cmd_id.clone(),
            l.version.clone(),
            at.clone(),
            r_msg.clone(),
            actor,
            ext_ref,
            trigger.to_string(),
            r_code,
        );
        app.db
            .call(move |t| -> R<()> {
                t.run(
                    "INSERT INTO ext_runs (account_id, key, command, version, last_at, status, error, calls) VALUES (?, ?, ?, ?, ?, 'refused', ?, 0)
        ON CONFLICT (account_id, key, command) DO UPDATE SET version = excluded.version, last_at = excluded.last_at, status = 'refused', result = NULL, error = excluded.error, calls = 0",
                    &[org_c.clone(), text(&k_c), text(&cmd_c), text(&ver_c), text(&at_c), text(&msg_c)],
                )?;
                let detail = JsValue::Obj(vec![
                    ("trigger".into(), JsValue::Str(trig_c)),
                    ("code".into(), JsValue::Str(code_c)),
                ]);
                trail_full(
                    t,
                    Trail {
                        user: &actor_c,
                        org: &org_c,
                        subject: &format!("{ref_c} run {cmd_c}"),
                        result: "refuse",
                        detail,
                        message: Some(&msg_c),
                        at: &at_c,
                    },
                );
                Ok(())
            })
            .await?;
        let json_out = JsValue::Obj(vec![
            ("status".into(), JsValue::Str("refused".into())),
            ("error".into(), JsValue::Str(r_msg)),
            ("calls".into(), JsValue::Num(0.0)),
        ])
        .stringify();
        return Ok(("refused".into(), json_out));
    }

    let file_b64 = l
        .files
        .get(&hit.file)
        .map_or_else(String::new, JsValue::string);
    let code = String::from_utf8_lossy(&pl::b64_decode(&file_b64)).into_owned();
    let scopes: HashSet<String> = match l.manifest.get("scopes") {
        Some(JsValue::Arr(arr)) => arr
            .iter()
            .filter_map(|v| {
                let s = v.string();
                is_connector_scope(&s).then_some(s)
            })
            .collect(),
        _ => HashSet::new(),
    };
    let org_num = match &org {
        SqlValue::Integer(i) => *i as f64,
        SqlValue::Real(f) => *f,
        _ => 0.0,
    };
    let mut cctx = CallCtx {
        org: org.clone(),
        ext_ref: ext_ref.clone(),
        actor: actor.clone(),
        trigger: trigger.to_string(),
        calls: 0,
        scopes,
    };
    let context_obj = json!({
        "org": org_num,
        "key": k,
        "version": l.version,
        "command": cmd_id,
        "at": at,
        "trigger": trigger,
    });
    let (ok_flag, val_json, err_opt, logs) =
        run_sandbox_bridge(app, &mut cctx, &code, context_obj).await?;
    let status = if ok_flag { "ok" } else { "error" };
    let result_col = if ok_flag {
        SqlValue::Text(js::slice_utf16(&val_json, 16000))
    } else {
        SqlValue::Null
    };
    let err_str = err_opt.unwrap_or_default();
    let error_col = if ok_flag {
        SqlValue::Null
    } else {
        SqlValue::Text(js::slice_utf16(&err_str, 500))
    };
    let calls = cctx.calls;
    let (org_c, k_c, cmd_c, ver_c, at_c, status_c, logs_c, err_c, trig_c) = (
        org.clone(),
        k.clone(),
        cmd_id.clone(),
        l.version.clone(),
        at.clone(),
        status.to_string(),
        logs.clone(),
        err_str.clone(),
        trigger.to_string(),
    );
    app.db
        .call(move |t| -> R<()> {
            t.run(
                "INSERT INTO ext_runs (account_id, key, command, version, last_at, status, result, error, calls) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (account_id, key, command) DO UPDATE SET version = excluded.version, last_at = excluded.last_at, status = excluded.status, result = excluded.result, error = excluded.error, calls = excluded.calls",
                &[
                    org_c.clone(),
                    text(&k_c),
                    text(&cmd_c),
                    text(&ver_c),
                    text(&at_c),
                    text(&status_c),
                    result_col,
                    error_col,
                    SqlValue::Integer(calls as i64),
                ],
            )?;
            let log_arr: Vec<JsValue> = logs_c
                .iter()
                .take(20)
                .map(|s| JsValue::Str(s.clone()))
                .collect();
            let detail = JsValue::Obj(vec![
                ("trigger".into(), JsValue::Str(trig_c)),
                ("calls".into(), JsValue::Num(calls as f64)),
                ("logs".into(), JsValue::Arr(log_arr)),
            ]);
            let msg_opt = (!ok_flag).then(|| js::slice_utf16(&err_c, 300));
            trail_full(
                t,
                Trail {
                    user: &actor,
                    org: &org_c,
                    subject: &format!("{ext_ref} run {cmd_c}"),
                    result: &status_c,
                    detail,
                    message: msg_opt.as_deref(),
                    at: &at_c,
                },
            );
            Ok(())
        })
        .await?;

    let logs_js = JsValue::Arr(logs.into_iter().map(JsValue::Str).collect());
    let out_js = if ok_flag {
        let res_js = jsvalue::parse(&val_json).unwrap_or(JsValue::Null);
        JsValue::Obj(vec![
            ("status".into(), JsValue::Str(status.into())),
            ("result".into(), res_js),
            ("calls".into(), JsValue::Num(calls as f64)),
            ("logs".into(), logs_js),
        ])
    } else {
        JsValue::Obj(vec![
            ("status".into(), JsValue::Str(status.into())),
            ("error".into(), JsValue::Str(err_str)),
            ("calls".into(), JsValue::Num(calls as f64)),
            ("logs".into(), logs_js),
        ])
    };
    Ok((status.to_string(), out_js.stringify()))
}

async fn run_now(app: &App, user: User, org: SqlValue, k: String, cmd_id: String) -> R<String> {
    let (u_c, o_c, k_c) = (user.clone(), org.clone(), k.clone());
    app.db
        .call(move |t| -> R<()> {
            let r = role(t, &u_c, &o_c)?;
            if r != "owner" && r != "editor" {
                return refuse(
                    403,
                    "Only an owner or an editor runs an extension on the server.",
                );
            }
            if !pl::is_key(&k_c) {
                return refuse(404, "Not found.");
            }
            Ok(())
        })
        .await?;
    let (_, body) = run_command(app, org, k, cmd_id, "manual", Some(user)).await?;
    Ok(body)
}

async fn tick(app: &App) -> R<String> {
    let pkgs = app
        .db
        .call(|t| -> R<Vec<(SqlValue, String)>> {
            let rows = t.all(
                "SELECT account_id, key FROM ext_packages WHERE live_version IS NOT NULL AND removed_at IS NULL ORDER BY account_id, key",
                &[],
            )?;
            Ok(rows
                .into_iter()
                .map(|r| {
                    let aid = r.get("account_id").cloned().unwrap_or(SqlValue::Null);
                    let k = r.text("key");
                    (aid, k)
                })
                .collect())
        })
        .await?;
    let mut done: Vec<JsValue> = vec![];
    for (aid, k) in pkgs {
        let (a_c, k_c) = (aid.clone(), k.clone());
        let l = app.db.call(move |t| live(t, &a_c, &k_c)).await?;
        let Some(l) = l else {
            continue;
        };
        for cmd in commands_of(&l.manifest) {
            let now_ms = (app.clock)();
            let iso = migrate::iso_from_ms(now_ms);
            let (a_c, k_c, cmd_c, ver_c, cad_c) = (
                aid.clone(),
                k.clone(),
                cmd.id.clone(),
                l.version.clone(),
                cmd.cadence.clone(),
            );
            let claimed = app
                .db
                .call(move |t| -> R<bool> {
                    let s = t.get(
                        "SELECT last_at FROM ext_runs WHERE account_id = ? AND key = ? AND command = ?",
                        &[a_c.clone(), text(&k_c), text(&cmd_c)],
                    )?;
                    if let Some(ref row) = s
                        && row.truthy("last_at")
                    {
                        let d = jsvalue::date_parse(&row.text("last_at"));
                        let prev = if d.is_finite() { d as i64 } else { 0 };
                        if now_ms - prev < period_ms(&cad_c) {
                            return Ok(false);
                        }
                    }
                    let res = match s {
                        Some(row) => {
                            let prev_last = row.get("last_at").cloned().unwrap_or(SqlValue::Null);
                            t.run(
                                "UPDATE ext_runs SET last_at = ?, status = ? WHERE account_id = ? AND key = ? AND command = ? AND last_at = ?",
                                &[text(&iso), text("running"), a_c, text(&k_c), text(&cmd_c), prev_last],
                            )?
                        }
                        None => t.run(
                            "INSERT INTO ext_runs (account_id, key, command, version, last_at, status, calls) VALUES (?, ?, ?, ?, ?, 'running', 0) ON CONFLICT DO NOTHING",
                            &[a_c, text(&k_c), text(&cmd_c), text(&ver_c), text(&iso)],
                        )?,
                    };
                    Ok(res.changes > 0)
                })
                .await?;
            if !claimed {
                continue;
            }
            let (status, _) = run_command(
                app,
                aid.clone(),
                k.clone(),
                cmd.id.clone(),
                "schedule",
                None,
            )
            .await?;
            let org_n = JsValue::sql(&aid).number();
            done.push(JsValue::Obj(vec![
                ("org".into(), JsValue::Num(org_n)),
                ("key".into(), JsValue::Str(k.clone())),
                ("command".into(), JsValue::Str(cmd.id)),
                ("status".into(), JsValue::Str(status)),
            ]));
        }
    }
    Ok(JsValue::Obj(vec![("ran".into(), JsValue::Arr(done))]).stringify())
}

/// The connector routes: setup (GET/PUT/DELETE `/connectors`) and runs (GET `.../runs`, POST `.../runs/:cmd`, POST `/api/triggers/extensions`).
pub(crate) async fn answer(app: &App, port: Port, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    if matches!(port, Port::TriggerExtensions) {
        crate::triggers::host(ctx.header("x-trigger-secret").as_deref())?;
        let body = tick(app).await?;
        return Ok(ok(body));
    }
    let g = |i: usize| m.get(i).cloned().unwrap_or_default();
    let (u, org) = (user_of(ctx)?, auth::num(&g(1)));
    let now_ms = (app.clock)();
    let at = migrate::iso_from_ms(now_ms);
    let body = match port {
        Port::ConnectorList => app.db.call(move |t| list(t, &u, &org)).await?,
        Port::ConnectorSave => save(app, u, org, g(2), ctx.body.clone()).await?,
        Port::ConnectorRemove => {
            let name = g(2);
            app.db
                .call(move |t| remove(t, &u, &org, &name, &at))
                .await?
        }
        Port::ExtRuns => {
            let k = g(2);
            app.db
                .call(move |t| runs_list(t, &u, &org, &k, now_ms))
                .await?
        }
        Port::ExtRunNow => run_now(app, u, org, g(2), g(3)).await?,
        _ => return Err(Fail::Internal("unexpected connector port".into())),
    };
    Ok(ok(body))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn seal_opens_and_base64_like_buffer() {
        assert_eq!(base64(b"ab"), "YWI=");
        assert_eq!(unbase64("YWI="), b"ab");
        assert_eq!(unbase64("-_8"), unbase64("+/8"));
        let k = key_from("test-connector-secret").unwrap();
        let s = seal(&k, r#"{"secret":"tok"}"#).unwrap();
        assert_eq!(open(&k, &s).as_deref(), Some(r#"{"secret":"tok"}"#));
        // sealed by Node: seal(keyFrom("test-connector-secret"), { secret: "tok-\u{e9}" }) of server/ai.mjs
        let node = "sjbk5xrW3TXJycKc.Z0XSrQudty0ChASgneHE5Q==.KY05OJkmoIKp1NSJwQTtodVp9Q==";
        assert_eq!(
            open(&k, node).as_deref(),
            Some("{\"secret\":\"tok-\u{e9}\"}")
        );
        assert!(header_ok("x-api-key") && !header_ok("Cookie") && !header_ok("1x"));
        assert!(name_of("crm-2").is_ok() && name_of("2crm").is_err());
        assert!(is_connector_scope("connectors:crm-1"));
        assert!(!is_connector_scope("connectors:2bad"));
        assert!(!is_connector_scope("read:schedule"));
        assert!(path_ok("/items/123"));
        assert!(!path_ok("items"));
        assert!(!path_ok("//evil.com"));
        assert!(!path_ok("/a/../b"));
        assert!(!path_ok("/a/%2e%2e/b"));
        assert_eq!(period_ms("hourly"), 3_600_000);
        assert_eq!(period_ms("daily"), 86_400_000);
    }
}
