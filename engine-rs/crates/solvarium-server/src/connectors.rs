//! `server/connectors.mjs` (PLG-063): connector setup (GET/PUT/DELETE `/api/orgs/:org/connectors`) and scheduled/manual server
//! runs of extension commands (GET `/api/orgs/:org/extensions/:key/runs`, POST `.../runs/:command`, POST
//! `/api/triggers/extensions`). Secrets are sealed with AES-256-GCM under `SCHEDMATE_CONNECTOR_SECRET`, outbound calls go through
//! `public_url_guard` + `Policy::pinned`, and untrusted extension JS runs inside the `node --permission` sandbox (`server/sandbox.mjs`)
//! with connector calls proxied back to Rust over JSON lines.

use crate::account::{E, R, refuse, text};
use crate::auth::{Auth, User};
use crate::db::{Row, SqlValue, Tx};
use crate::jsvalue::{self, JsValue};
use crate::outbound::{self, GuardOptions, Policy, public_url_guard};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::routes::Port;
use crate::routes::plugins::{self as pl, Kill};
use crate::triggers::{field, ok, user_of};
use crate::{auth, config, crypto, js, migrate};
use ring::aead;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::process::Stdio;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::Command;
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

async fn run_sandbox_bridge(
    app: &App,
    cctx: &mut CallCtx,
    code: &str,
    context_obj: Value,
) -> Result<(bool, String, Option<String>, Vec<String>), E> {
    let env = config::env_now();
    let root = config::find_root(&env).map_err(|e| E::Other(e.to_string()))?;
    let node_bin = std::env::var("SCHEDMATE_NODE_BIN")
        .ok()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "node".into());
    let bridge = r#"
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
const root = process.argv[1];
const { runSandboxed } = await import(pathToFileURL(join(root, 'server', 'sandbox.mjs')).href);
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
const lines = rl[Symbol.asyncIterator]();
const first = await lines.next();
const init = JSON.parse(first.value);
let seq = 0;
const pending = new Map();
(async () => {
  for await (const line of lines) {
    if (!line.trim()) continue;
    const msg = JSON.parse(line);
    if (msg.t === 'reply') {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (p) (msg.error ? p.reject(new Error(msg.error)) : p.resolve(msg.value));
    }
  }
})();
const rpcConnector = (name, req) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject });
  process.stdout.write(JSON.stringify({ t: 'connector', id, name: String(name ?? ''), req: req ?? {} }) + '\n');
});
const logs = [];
const r = await runSandboxed({
  code: init.code,
  timeoutMs: init.timeoutMs,
  allowHosts: [],
  api: {
    connector: (name, req) => rpcConnector(name, req),
    context: () => init.context,
    log: (t) => { if (logs.length < 100) logs.push(String(t).slice(0, 500)); return null; },
  },
});
process.stdout.write(JSON.stringify({ t: 'done', ok: !!r.ok, valueJson: r.ok ? JSON.stringify(r.value ?? null) : 'null', error: r.ok ? null : String(r.error ?? ''), logs }) + '\n');
process.exit(0);
"#;
    let mut child = Command::new(&node_bin)
        .args(["--no-warnings", "--input-type=module", "-e", bridge])
        .arg(root.as_os_str())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| E::Other(format!("sandbox bridge spawn: {e}")))?;
    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| E::Other("sandbox bridge stdin missing".into()))?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| E::Other("sandbox bridge stdout missing".into()))?;
    let init_line = serde_json::to_string(&json!({
        "code": code,
        "timeoutMs": RUN_MS,
        "context": context_obj,
    }))
    .map_err(|e| E::Other(e.to_string()))?;
    stdin
        .write_all(format!("{init_line}\n").as_bytes())
        .await
        .map_err(|e| E::Other(e.to_string()))?;
    stdin.flush().await.map_err(|e| E::Other(e.to_string()))?;

    let mut reader = BufReader::new(stdout).lines();
    let mut final_res: Option<(bool, String, Option<String>, Vec<String>)> = None;
    while let Ok(Some(line)) = reader.next_line().await {
        if line.trim().is_empty() {
            continue;
        }
        let msg: Value = match serde_json::from_str(&line) {
            Ok(v) => v,
            Err(_) => continue,
        };
        match msg.get("t").and_then(Value::as_str) {
            Some("connector") => {
                let id = msg.get("id").and_then(Value::as_u64).unwrap_or(0);
                let name = msg.get("name").and_then(Value::as_str).unwrap_or("");
                let req = msg.get("req").cloned().unwrap_or_else(|| json!({}));
                let reply = match call_connector(app, cctx, name, &req).await {
                    Ok(v) => json!({ "t": "reply", "id": id, "value": v }),
                    Err(e) => json!({ "t": "reply", "id": id, "error": e }),
                };
                if let Ok(s) = serde_json::to_string(&reply) {
                    let _ = stdin.write_all(format!("{s}\n").as_bytes()).await;
                    let _ = stdin.flush().await;
                }
            }
            Some("done") => {
                let ok_flag = msg.get("ok").and_then(Value::as_bool).unwrap_or(false);
                let val_json = msg
                    .get("valueJson")
                    .and_then(Value::as_str)
                    .unwrap_or("null")
                    .to_string();
                let err = msg.get("error").and_then(Value::as_str).map(String::from);
                let logs = msg
                    .get("logs")
                    .and_then(Value::as_array)
                    .map(|a| {
                        a.iter()
                            .filter_map(Value::as_str)
                            .map(String::from)
                            .collect()
                    })
                    .unwrap_or_default();
                final_res = Some((ok_flag, val_json, err, logs));
                break;
            }
            _ => {}
        }
    }
    drop(stdin);
    let _ = child.wait().await;
    final_res.ok_or_else(|| E::Other("sandbox bridge exited without done".into()))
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
