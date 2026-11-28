//! `server/connectors.mjs` (PLG-063), the setup half: an organisation owner sets up a connector (an https base URL on a public
//! host, checked by `publicUrlGuard`, and one header whose secret is sealed with AES-256-GCM under `SCHEDMATE_CONNECTOR_SECRET`,
//! never sent back); any member lists them. The run half (GET .../extensions/:key/runs, POST .../runs/:command, POST
//! /api/triggers/extensions) needs the extension manifest and policy of `app/src/plugins/` and the Node sandbox, so it stays on
//! Node (501 here) until the extensions slice. `seal` / `open` are ai.mjs's: `base64(iv).base64(tag).base64(data)`, key SHA-256.

use crate::account::{E, R, refuse, text};
use crate::auth::{Auth, User};
use crate::db::{SqlValue, Tx};
use crate::jsvalue::JsValue;
use crate::outbound::{GuardOptions, public_url_guard};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::routes::Port;
use crate::triggers::{field, ok, user_of};
use crate::{auth, crypto, js, migrate};
use ring::aead;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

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

/// The connector setup routes: GET /api/orgs/:org/connectors, PUT and DELETE /api/orgs/:org/connectors/:name.
pub(crate) async fn answer(app: &App, port: Port, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let g = |i: usize| m.get(i).cloned().unwrap_or_default();
    let (u, org) = (user_of(ctx)?, auth::num(&g(1)));
    let at = migrate::iso_from_ms((app.clock)());
    let body = match port {
        Port::ConnectorList => app.db.call(move |t| list(t, &u, &org)).await?,
        Port::ConnectorSave => save(app, u, org, g(2), ctx.body.clone()).await?,
        _ => {
            let name = g(2);
            app.db
                .call(move |t| remove(t, &u, &org, &name, &at))
                .await?
        }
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
    }
}
