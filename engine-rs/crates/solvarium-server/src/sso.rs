//! `server/sso.mjs` (SEC-002): OpenID Connect sign-in per organisation, authorization code flow with PKCE (S256). An owner sets
//! `{ issuer, clientId, domains, defaultRole }` (checked by discovery at once); the browser starts at GET /api/auth/sso/start and
//! comes back with POST /api/auth/sso/callback `{ state, code }`; the id_token must verify against the issuer's JWKS (RS256, through
//! ring) and match issuer, audience, nonce and expiry, with a verified e-mail inside an allowed domain. Every provider URL goes
//! through `publicUrlGuard` (https, public addresses; `SCHEDMATE_ALLOW_PRIVATE_SSO=1` lets private ones through) and is fetched
//! with `redirect: 'manual'`. [`allow_http`] is Node's `allowHttp` option (tests only, never from the environment).
//! ring verifies RSA keys of 2048 to 8192 bits; Node also takes shorter ones (an IdP with a 1024-bit key fails here with
//! `The token signature is wrong.`).

use crate::account::{E, R, refuse, text};
use crate::auth::{Auth, User};
use crate::connectors::unbase64;
use crate::db::{SqlValue, Tx};
use crate::jsvalue::{self, JsValue};
use crate::outbound::{self, GuardOptions, Policy};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::routes::Port;
use crate::session::COOKIE;
use crate::triggers::{ok, user_of};
use crate::{auth, crypto, js, migrate};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::sync::atomic::{AtomicBool, Ordering};

const STATE_MIN: i64 = 10;
const SESSION_DAYS: i64 = 30;
const NOT_SET_UP: &str = "Single sign-on is not set up for this organisation.";
const MALFORMED: &str = "The identity provider sent a malformed token.";

static ALLOW_HTTP: AtomicBool = AtomicBool::new(false);

/// `createSso({ allowHttp: true })`: lets an http issuer through and skips the address guard. Tests only.
pub fn allow_http(on: bool) {
    ALLOW_HTTP.store(on, Ordering::SeqCst);
}

static REWRITE: std::sync::Mutex<Option<(String, String)>> = std::sync::Mutex::new(None);

/// `createSso({ fetchImpl })` of a test: every provider URL that starts with `from` is fetched from `to` instead. Tests only.
pub fn test_fetch_base(from: &str, to: &str) {
    if let Ok(mut r) = REWRITE.lock() {
        *r = Some((from.to_string(), to.to_string()));
    }
}

fn target(url: &str) -> String {
    match REWRITE.lock().ok().and_then(|r| r.clone()) {
        Some((from, to)) if url.starts_with(&from) => format!("{to}{}", &url[from.len()..]),
        _ => url.to_string(),
    }
}

fn http_ok() -> bool {
    ALLOW_HTTP.load(Ordering::SeqCst)
}

fn iso(now: i64, plus: i64) -> String {
    migrate::iso_from_ms(now + plus)
}

/// `okUrl(u)`: `new URL(u)` parses and is https (or http under `allowHttp`).
fn ok_url(u: &str) -> bool {
    url::Url::parse(u).is_ok_and(|x| x.scheme() == "https" || (http_ok() && x.scheme() == "http"))
}

fn ok_url_of(v: Option<&JsValue>) -> bool {
    ok_url(&v.map_or_else(|| "undefined".to_string(), |v| js::string_of(&v.value())))
}

/// `fetchImpl(url, init)`: the guard, then fetch with `redirect: 'manual'`; a network failure is 502.
async fn fetch(
    url: &str,
    method: &str,
    headers: &[(&str, &str)],
    body: Option<Vec<u8>>,
) -> R<outbound::Answer> {
    if !http_ok() {
        let allow_private = std::env::var("SCHEDMATE_ALLOW_PRIVATE_SSO").is_ok_and(|v| v == "1");
        let o = GuardOptions {
            allow_private,
            require_https: Some(true),
            what: "The identity provider address",
        };
        outbound::public_url_guard(url, &o)
            .await
            .map_err(|m| E::Http(400, m))?;
    }
    let policy = Policy {
        follow: false,
        ..Policy::fetch()
    };
    outbound::send(method, &target(url), headers, body, &policy)
        .await
        .map_err(|_| E::Http(502, "The identity provider could not be reached.".into()))
}

/// `r.json()`: a body that is not JSON rejects (500).
fn json_of(a: &outbound::Answer) -> R<JsValue> {
    jsvalue::parse(&a.text()).map_err(|e| E::Other(e.to_string()))
}

async fn get_json(url: &str) -> R<JsValue> {
    if !ok_url(url) {
        return refuse(400, "The identity provider must be an https address.");
    }
    let r = fetch(url, "GET", &[("accept", "application/json")], None).await?;
    if !r.ok() {
        return refuse(
            502,
            &format!("The identity provider did not answer ({}).", r.status),
        );
    }
    json_of(&r)
}

/// `d[k]` of a value JS can read properties of; `null` throws a TypeError (500).
fn prop<'a>(v: &'a JsValue, k: &str) -> R<Option<&'a JsValue>> {
    match v {
        JsValue::Null => Err(E::Other(format!(
            "TypeError: Cannot read properties of null (reading '{k}')"
        ))),
        _ => Ok(v.get(k)),
    }
}

fn str_prop(v: &JsValue, k: &str) -> R<Option<String>> {
    Ok(match prop(v, k)? {
        Some(JsValue::Str(s)) => Some(s.clone()),
        _ => None,
    })
}

/// `discover(issuer)`: the discovery document, checked.
async fn discover(issuer: &str) -> R<JsValue> {
    let base = issuer.strip_suffix('/').unwrap_or(issuer);
    let d = get_json(&format!("{base}/.well-known/openid-configuration")).await?;
    if str_prop(&d, "issuer")?.as_deref() != Some(issuer) {
        return refuse(502, "The discovery document names another issuer.");
    }
    for k in ["authorization_endpoint", "token_endpoint", "jwks_uri"] {
        if !ok_url_of(prop(&d, k)?) {
            return refuse(502, &format!("The discovery document has no usable {k}."));
        }
    }
    Ok(d)
}

fn url_of(d: &JsValue, k: &str) -> String {
    d.get(k)
        .map_or_else(String::new, |v| js::string_of(&v.value()))
}

fn owner(t: &Tx<'_>, user: &User, org: &SqlValue) -> R<()> {
    match Auth::role_in(t, &user.id, org)?.as_deref() {
        None => refuse(404, "Not found."),
        Some("owner") => Ok(()),
        Some(_) => refuse(403, "Only an owner can change single sign-on."),
    }
}

fn cfg_out(c: &crate::db::Row) -> R<JsValue> {
    let col = |k: &str| c.get(k).map_or(JsValue::Null, JsValue::sql);
    let domains = jsvalue::parse(&c.text("domains")).map_err(|e| E::Other(e.to_string()))?;
    Ok(JsValue::Obj(vec![
        ("issuer".into(), col("issuer")),
        ("clientId".into(), col("client_id")),
        ("domains".into(), domains),
        ("defaultRole".into(), col("default_role")),
        ("enabled".into(), JsValue::Bool(c.truthy("enabled"))),
        (
            "clientSecretSet".into(),
            JsValue::Bool(c.truthy("client_secret")),
        ),
    ]))
}

fn get_config(t: &Tx<'_>, user: &User, org: &SqlValue) -> R<String> {
    owner(t, user, org)?;
    let c = t.get(
        "SELECT * FROM sso_config WHERE account_id = ?",
        std::slice::from_ref(org),
    )?;
    let sso = match c {
        Some(c) => cfg_out(&c)?,
        None => JsValue::Null,
    };
    Ok(JsValue::Obj(vec![("sso".into(), sso)]).stringify())
}

/// `trail(user, org, row)`: `audit.systemAdd`; a failure here fails the request, as in Node.
fn trail(t: &Tx<'_>, user: &User, org: &SqlValue, row: Vec<(&str, JsValue)>, now: i64) -> R<()> {
    let row = JsValue::Obj(row.into_iter().map(|(k, v)| (k.to_string(), v)).collect());
    crate::audit::add_row(t, user, org, &row, &iso(now, 0)).map(|_| ())
}

fn s(v: &str) -> JsValue {
    JsValue::Str(v.to_string())
}

/// `String(v || '').trim()`
fn trimmed(v: Option<&Value>) -> String {
    match v {
        Some(x) if js::truthy(x) => js::trim(&js::string_of(x)).to_string(),
        _ => String::new(),
    }
}

fn domain_ok(d: &str) -> bool {
    let Some((head, tld)) = d.rsplit_once('.') else {
        return false;
    };
    let head_ok = !head.is_empty()
        && head
            .bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'.' || c == b'-');
    // `^[a-z0-9.-]+\.[a-z]{2,}$`: the last dot whose tail is letters only; the head may hold more dots
    let tail_ok = tld.len() >= 2 && tld.bytes().all(|c| c.is_ascii_lowercase());
    head_ok && tail_ok && js::utf16_len(d) <= 200
}

struct Settings {
    issuer: String,
    client_id: String,
    secret: String,
    domains: Vec<String>,
    role: String,
    enabled: bool,
}

fn settings(body: &Value) -> R<Settings> {
    let Value::Object(b) = body else {
        return refuse(400, "Give the single sign-on settings.");
    };
    let (issuer, client_id) = (trimmed(b.get("issuer")), trimmed(b.get("clientId")));
    let list: Vec<Value> = match b.get("domains") {
        Some(Value::Array(a)) => a.clone(),
        Some(x) if js::truthy(x) => vec![x.clone()],
        _ => vec![],
    };
    let mut domains: Vec<String> = vec![];
    for d in &list {
        let low = js::trim(&js::string_of(d)).to_lowercase();
        let d = low.strip_prefix('@').unwrap_or(&low).to_string();
        if !d.is_empty() && !domains.contains(&d) {
            domains.push(d);
        }
    }
    let role = match b.get("defaultRole") {
        Some(r) if js::truthy(r) => r.clone(),
        _ => Value::String("viewer".into()),
    };
    let secret = b.get("clientSecret");
    if secret.is_some_and(|x| !x.is_null() && !x.is_string()) {
        return refuse(400, "The client secret must be text.");
    }
    let given = secret
        .and_then(Value::as_str)
        .map_or_else(String::new, |x| js::trim(x).to_string());
    if js::utf16_len(&issuer) > 300 || js::utf16_len(&client_id) > 200 {
        return refuse(400, "The issuer or client id is too long.");
    }
    if js::utf16_len(&given) > 512 {
        return refuse(400, "The client secret is too long.");
    }
    if issuer.is_empty() || client_id.is_empty() {
        return refuse(400, "Give the issuer and the client id.");
    }
    if domains.is_empty() || domains.len() > 20 || !domains.iter().all(|d| domain_ok(d)) {
        return refuse(400, "Give at least one e-mail domain, such as acme.com.");
    }
    let role = match role.as_str() {
        Some(r @ ("editor" | "viewer")) => r.to_string(),
        _ => return refuse(400, "Default role must be editor or viewer."),
    };
    Ok(Settings {
        issuer,
        client_id,
        secret: given,
        domains,
        role,
        enabled: b.get("enabled") != Some(&Value::Bool(false)),
    })
}

async fn set_config(app: &App, user: User, org: SqlValue, body: Value) -> R<String> {
    let (u, o) = (user.clone(), org.clone());
    app.db.call(move |t| owner(t, &u, &o)).await?;
    let st = settings(&body)?;
    discover(&st.issuer).await?; // fails here, in the owner's face, not at the first sign-in
    let now = (app.clock)();
    app.db
        .call(move |t| {
            let domains = JsValue::Arr(st.domains.iter().map(|d| s(d)).collect());
            // a blank secret keeps the stored one (NULL on insert means "none yet")
            t.run(
                "INSERT INTO sso_config (account_id, issuer, client_id, client_secret, domains, default_role, enabled, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (account_id) DO UPDATE SET issuer = excluded.issuer, client_id = excluded.client_id, client_secret = COALESCE(excluded.client_secret, sso_config.client_secret), domains = excluded.domains, default_role = excluded.default_role, enabled = excluded.enabled, updated_at = excluded.updated_at",
                &[
                    org.clone(),
                    text(&st.issuer),
                    text(&st.client_id),
                    if st.secret.is_empty() { SqlValue::Null } else { text(&st.secret) },
                    text(&domains.stringify()),
                    text(&st.role),
                    SqlValue::Integer(i64::from(st.enabled)),
                    text(&iso(now, 0)),
                ],
            )?;
            let mut detail = vec![("clientId".to_string(), s(&st.client_id)), ("domains".to_string(), domains)];
            if !st.secret.is_empty() {
                detail.push(("clientSecretSet".into(), JsValue::Bool(true)));
            }
            let row = vec![("action", s("sso-set")), ("subject", s(&st.issuer)), ("result", s("ok")), ("detail", JsValue::Obj(detail))];
            trail(t, &user, &org, row, now)?;
            get_config(t, &user, &org)
        })
        .await
}

async fn test_discovery(app: &App, user: User, org: SqlValue, body: Value) -> R<String> {
    let (u, o) = (user.clone(), org.clone());
    let given = match &body {
        Value::Null => String::new(),
        b => trimmed(b.as_object().and_then(|x| x.get("issuer"))),
    };
    let issuer = app
        .db
        .call(move |t| {
            owner(t, &u, &o)?;
            if !given.is_empty() {
                return Ok(given);
            }
            match t.get(
                "SELECT issuer FROM sso_config WHERE account_id = ?",
                std::slice::from_ref(&o),
            )? {
                Some(c) => Ok(c.text("issuer")),
                None => refuse(400, "Give the issuer to test."),
            }
        })
        .await?;
    if js::utf16_len(&issuer) > 300 {
        return refuse(400, "The issuer address is too long.");
    }
    let now = (app.clock)();
    let found = discover(&issuer).await;
    let (row, out) = match &found {
        Ok(d) => {
            let out = JsValue::Obj(vec![
                ("ok".into(), JsValue::Bool(true)),
                (
                    "issuer".into(),
                    d.get("issuer").cloned().unwrap_or(JsValue::Null),
                ),
            ]);
            (
                vec![
                    ("action", s("sso-test")),
                    ("subject", s(&issuer)),
                    ("result", s("ok")),
                ],
                Some(out.stringify()),
            )
        }
        Err(e) => {
            let message = match e {
                E::Http(_, m) => m.clone(),
                E::Other(_) => "The identity provider could not be reached.".into(),
            };
            (
                vec![
                    ("action", s("sso-test")),
                    ("subject", s(&issuer)),
                    ("result", s("error")),
                    ("message", s(&message)),
                ],
                None,
            )
        }
    };
    app.db
        .call(move |t| trail(t, &user, &org, row, now))
        .await?;
    match (found, out) {
        (Ok(_), Some(out)) => Ok(out),
        (Err(e), _) => Err(e),
        (Ok(_), None) => Err(E::Other("sso test without an answer".into())),
    }
}

fn remove_config(t: &Tx<'_>, user: &User, org: &SqlValue, now: i64) -> R<String> {
    owner(t, user, org)?;
    t.run(
        "DELETE FROM sso_config WHERE account_id = ?",
        std::slice::from_ref(org),
    )?;
    trail(
        t,
        user,
        org,
        vec![("action", s("sso-remove")), ("result", s("ok"))],
        now,
    )?;
    Ok(r#"{"removed":true}"#.into())
}

fn random_b64(n: usize) -> R<String> {
    Ok(crypto::base64url(
        &crypto::random_bytes(n).map_err(|e| E::Other(e.to_string()))?,
    ))
}

/// `u.searchParams.set(k, v)` for each pair, then `u.toString()`.
fn with_params(endpoint: &str, set: &[(&str, &str)]) -> R<String> {
    let mut u =
        url::Url::parse(endpoint).map_err(|e| E::Other(format!("TypeError: Invalid URL: {e}")))?;
    let mut pairs: Vec<(String, String)> = u
        .query_pairs()
        .map(|(k, v)| (k.into_owned(), v.into_owned()))
        .collect();
    for (k, v) in set {
        match pairs.iter().position(|(n, _)| n == k) {
            Some(i) => {
                pairs[i].1 = (*v).to_string();
                let mut j = 0;
                pairs.retain(|(n, _)| {
                    j += 1;
                    j - 1 == i || n != k
                });
            }
            None => pairs.push(((*k).to_string(), (*v).to_string())),
        }
    }
    let q = url::form_urlencoded::Serializer::new(String::new())
        .extend_pairs(&pairs)
        .finish();
    u.set_query(if q.is_empty() { None } else { Some(&q) });
    Ok(u.to_string())
}

async fn start(app: &App, org: f64, redirect: String) -> R<String> {
    let o = SqlValue::number(org);
    let o2 = o.clone();
    let cfg = app
        .db
        .call(move |t| {
            Ok::<_, E>(t.get(
                "SELECT * FROM sso_config WHERE account_id = ? AND enabled = 1",
                &[o2],
            )?)
        })
        .await?;
    let Some(cfg) = cfg else {
        return refuse(404, NOT_SET_UP);
    };
    let d = discover(&cfg.text("issuer")).await?;
    let (state, verifier, nonce) = (random_b64(24)?, random_b64(32)?, random_b64(16)?);
    if !ok_url(&redirect) {
        return refuse(
            400,
            "Give the redirect address registered with the identity provider.",
        );
    }
    let now = (app.clock)();
    let (st, v, n, cb) = (
        crypto::sha256_hex(&state),
        verifier.clone(),
        nonce.clone(),
        redirect.clone(),
    );
    app.db
        .call(move |t| {
            t.run("DELETE FROM sso_state WHERE expires_at < ?", &[text(&iso(now, 0))])?;
            t.run(
                "INSERT INTO sso_state (state, account_id, verifier, nonce, redirect, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
                &[text(&st), o, text(&v), text(&n), text(&cb), text(&iso(now, STATE_MIN * 60_000))],
            )?;
            Ok::<(), E>(())
        })
        .await?;
    let challenge = crypto::base64url(&Sha256::digest(verifier.as_bytes()));
    let client_id = cfg.text("client_id");
    let url = with_params(
        &url_of(&d, "authorization_endpoint"),
        &[
            ("response_type", "code"),
            ("client_id", &client_id),
            ("redirect_uri", &redirect),
            ("scope", "openid email profile"),
            ("state", &state),
            ("nonce", &nonce),
            ("code_challenge", &challenge),
            ("code_challenge_method", "S256"),
        ],
    )?;
    Ok(JsValue::Obj(vec![("url".into(), JsValue::Str(url))]).stringify())
}

fn json_part(s: &str) -> R<JsValue> {
    jsvalue::parse(&String::from_utf8_lossy(&unbase64(s)))
        .map_err(|_| E::Http(401, MALFORMED.into()))
}

/// `verifyIdToken(jwt, jwks, { issuer, audience, nonce, now })`: the claims, or the 401 of Node.
pub fn verify_id_token(
    jwt: &str,
    jwks: &JsValue,
    issuer: &str,
    audience: &str,
    nonce: &str,
    now: i64,
) -> R<JsValue> {
    let parts: Vec<&str> = jwt.split('.').collect();
    let [h, c, sig] = parts[..] else {
        return refuse(401, MALFORMED);
    };
    let (head, claims) = (json_part(h)?, json_part(c)?);
    if str_prop(&head, "alg")?.as_deref() != Some("RS256") {
        return refuse(401, "Only RS256 tokens are accepted."); // never 'none', never HMAC with a public key
    }
    let keys = match prop(jwks, "keys")? {
        Some(JsValue::Arr(a)) => a.clone(),
        Some(k) if js::truthy(&k.value()) => {
            return Err(E::Other(
                "TypeError: (jwks.keys || []).find is not a function".into(),
            ));
        }
        _ => vec![],
    };
    let kid = prop(&head, "kid")?.cloned();
    let mut jwk = None;
    for k in &keys {
        if prop(k, "kid")?.cloned() == kid && prop(k, "kty")? == Some(&s("RSA")) {
            jwk = Some(k);
            break;
        }
    }
    let Some(jwk) = jwk else {
        return refuse(401, "The token is signed with an unknown key.");
    };
    let comp = |k: &str| match jwk.get(k) {
        Some(JsValue::Str(v)) => Ok(unbase64(v)),
        _ => Err(E::Other(format!(
            "TypeError [ERR_INVALID_ARG_TYPE]: The \"key.{k}\" property must be of type string"
        ))),
    };
    let key = ring::signature::RsaPublicKeyComponents {
        n: comp("n")?,
        e: comp("e")?,
    };
    let signed = format!("{h}.{c}");
    if key
        .verify(
            &ring::signature::RSA_PKCS1_2048_8192_SHA256,
            signed.as_bytes(),
            &unbase64(sig),
        )
        .is_err()
    {
        return refuse(401, "The token signature is wrong.");
    }
    let aud: Vec<JsValue> = match prop(&claims, "aud")? {
        Some(JsValue::Arr(a)) => a.clone(),
        Some(x) if js::truthy(&x.value()) => vec![x.clone()],
        _ => vec![],
    };
    if claims.get("iss") != Some(&s(issuer)) {
        return refuse(401, "The token is from another issuer.");
    }
    if !aud.contains(&s(audience)) {
        return refuse(401, "The token is for another application.");
    }
    if claims.get("nonce") != Some(&s(nonce)) {
        return refuse(401, "The token does not belong to this sign-in.");
    }
    let exp = claims
        .get("exp")
        .map_or(f64::NAN, |v| crate::triggers::number(&v.value()));
    if (exp * 1000.0).partial_cmp(&(now as f64)) != Some(std::cmp::Ordering::Greater) {
        return refuse(401, "The token has expired.");
    }
    Ok(claims)
}

struct Signed {
    session: String,
    user: crate::db::Row,
    org: SqlValue,
}

async fn callback(app: &App, body: &Value) -> R<Signed> {
    let get = |k: &str| match body {
        Value::Null => Err(E::Other(format!(
            "TypeError: Cannot destructure property '{k}' of 'body' as it is null."
        ))),
        Value::Object(o) => Ok(o.get(k).cloned()),
        _ => Ok(None),
    };
    let (state, code) = (get("state")?, get("code")?);
    let (Some(state), Some(code)) = (state.filter(js::truthy), code.filter(js::truthy)) else {
        return refuse(400, "Missing state or code.");
    };
    let now = (app.clock)();
    let h = crypto::sha256_hex(&js::string_of(&state));
    let st = app
        .db
        .tx(move |t| {
            // one use: a replayed state finds nothing
            let r = t.get("SELECT * FROM sso_state WHERE state = ?", &[text(&h)])?;
            if let Some(r) = &r {
                t.run(
                    "DELETE FROM sso_state WHERE state = ?",
                    &[r.get("state").cloned().unwrap_or(SqlValue::Null)],
                )?;
            }
            Ok::<_, E>(r)
        })
        .await?;
    let Some(st) = st.filter(|s| s.text("expires_at") >= iso(now, 0)) else {
        return refuse(
            401,
            "This sign-in expired or was already used. Start again.",
        );
    };
    let org = st.get("account_id").cloned().unwrap_or(SqlValue::Null);
    let o = org.clone();
    let cfg = app
        .db
        .call(move |t| {
            Ok::<_, E>(t.get(
                "SELECT * FROM sso_config WHERE account_id = ? AND enabled = 1",
                &[o],
            )?)
        })
        .await?;
    let Some(cfg) = cfg else {
        return refuse(404, NOT_SET_UP);
    };
    let d = discover(&cfg.text("issuer")).await?;
    let form = {
        let mut form = url::form_urlencoded::Serializer::new(String::new());
        form.append_pair("grant_type", "authorization_code")
            .append_pair("code", &js::string_of(&code))
            .append_pair("redirect_uri", &st.text("redirect"))
            .append_pair("client_id", &cfg.text("client_id"))
            .append_pair("code_verifier", &st.text("verifier"));
        if cfg.truthy("client_secret") {
            form.append_pair("client_secret", &cfg.text("client_secret")); // server-side only; never written to a response or a log
        }
        form.finish()
    };
    let tr = fetch(
        &url_of(&d, "token_endpoint"),
        "POST",
        &[("content-type", "application/x-www-form-urlencoded")],
        Some(form.into_bytes()),
    )
    .await?;
    if !tr.ok() {
        return refuse(401, "The identity provider refused the sign-in.");
    }
    let tok = json_of(&tr)?;
    let jwt = prop(&tok, "id_token")?
        .filter(|v| js::truthy(&v.value()))
        .map_or_else(String::new, |v| js::string_of(&v.value()));
    let jwks = get_json(&url_of(&d, "jwks_uri")).await?;
    let now = (app.clock)();
    let claims = verify_id_token(
        &jwt,
        &jwks,
        &cfg.text("issuer"),
        &cfg.text("client_id"),
        &st.text("nonce"),
        now,
    )?;
    let pick = |k: &str| {
        claims
            .get(k)
            .filter(|v| js::truthy(&v.value()))
            .map_or_else(String::new, |v| js::string_of(&v.value()))
    };
    let email = js::trim(&pick("email")).to_lowercase();
    if email.is_empty() || claims.get("email_verified") == Some(&JsValue::Bool(false)) {
        return refuse(403, "The provider did not give a verified e-mail address.");
    }
    let allowed = jsvalue::parse(&cfg.text("domains")).map_err(|e| E::Other(e.to_string()))?;
    let domain = email.split('@').nth(1).map(str::to_string);
    let listed = match (&allowed, &domain) {
        (JsValue::Arr(a), Some(dm)) => a.contains(&s(dm)),
        _ => false,
    };
    if !listed {
        return refuse(
            403,
            "This e-mail domain is not allowed for this organisation.",
        );
    }
    let name = js::slice_utf16(&pick("name"), 120);
    let (role, auth) = (cfg.text("default_role"), app.auth.clone());
    let id = crypto::uuid_v4().map_err(|e| E::Other(e.to_string()))?;
    let session = crypto::token().map_err(|e| E::Other(e.to_string()))?;
    let (sess, o) = (session.clone(), org.clone());
    let user = app
        .db
        .tx(move |t| {
            t.run(
                "INSERT INTO users (id, email, name, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (email) DO NOTHING",
                &[text(&id), text(&email), text(&name), text(&iso(now, 0))],
            )?;
            let user = t.get("SELECT * FROM users WHERE email = ?", &[text(&email)])?.ok_or_else(|| E::Other("user row missing".into()))?;
            let uid = user.text("id");
            t.run(
                "INSERT INTO members (account_id, user_id, role, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (account_id, user_id) DO NOTHING",
                &[o, text(&uid), text(&role), text(&iso(now, 0))],
            )?;
            auth.note_sign_in(t, &uid)?;
            t.run(
                "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
                &[text(&crypto::sha256_hex(&sess)), text(&uid), text(&iso(now, SESSION_DAYS * 86_400_000))],
            )?;
            Ok::<_, E>(user)
        })
        .await?;
    Ok(Signed { session, user, org })
}

/// The SSO routes: GET / PUT / DELETE /api/orgs/:org/sso, POST /api/orgs/:org/sso/test, GET /api/auth/sso/start,
/// POST /api/auth/sso/callback.
pub(crate) async fn answer(app: &App, port: Port, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let g = m.get(1).cloned().unwrap_or_default();
    let now = (app.clock)();
    let q = |k: &str| {
        ctx.query
            .iter()
            .find(|(n, _)| n == k)
            .map(|(_, v)| v.clone())
    };
    let body = match port {
        Port::SsoStart => {
            let org = q("org").map_or(0.0, |o| js::number_of_str(&o));
            start(app, org, q("redirect").unwrap_or_default()).await?
        }
        Port::SsoCallback => {
            let signed = callback(app, &ctx.body).await?;
            let col = |k: &str| signed.user.get(k).map_or(JsValue::Null, JsValue::sql);
            let out = JsValue::Obj(vec![
                (
                    "user".into(),
                    JsValue::Obj(vec![
                        ("id".into(), col("id")),
                        ("email".into(), col("email")),
                        ("name".into(), col("name")),
                    ]),
                ),
                ("org".into(), JsValue::sql(&signed.org)),
            ]);
            let cookie = format!(
                "{COOKIE}={}; HttpOnly; SameSite=Lax; Path=/; Max-Age={}{}",
                signed.session,
                SESSION_DAYS * 86400,
                ctx.secure_cookie
            );
            return Ok(Reply {
                status: 200,
                body: Some(out.stringify()),
                headers: vec![("set-cookie", cookie)],
            });
        }
        _ => {
            let (u, org) = (user_of(ctx)?, auth::num(&g));
            match port {
                Port::SsoGet => app.db.call(move |t| get_config(t, &u, &org)).await?,
                Port::SsoSet => set_config(app, u, org, ctx.body.clone()).await?,
                Port::SsoTest => test_discovery(app, u, org, ctx.body.clone()).await?,
                _ => {
                    app.db
                        .call(move |t| remove_config(t, &u, &org, now))
                        .await?
                }
            }
        }
    };
    Ok(ok(body))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn domains_and_params_like_js() {
        assert!(
            domain_ok("acme.com")
                && domain_ok("a.b.co")
                && !domain_ok("acme")
                && !domain_ok("acme.c")
                && !domain_ok("acme.c0m")
        );
        assert_eq!(
            with_params(
                "https://idp.test/auth?x=1&state=old&state=two",
                &[("state", "a b"), ("scope", "openid email")]
            )
            .unwrap(),
            "https://idp.test/auth?x=1&state=a+b&scope=openid+email"
        );
    }

    #[test]
    fn token_refusals() {
        let jwks = JsValue::Obj(vec![("keys".into(), JsValue::Arr(vec![]))]);
        let r = |t: &str| match verify_id_token(t, &jwks, "i", "a", "n", 0) {
            Err(E::Http(s, m)) => format!("{s} {m}"),
            other => format!("{other:?}"),
        };
        assert_eq!(r("a.b"), format!("401 {MALFORMED}"));
        let h = |j: &str| crypto::base64url(j.as_bytes());
        assert_eq!(
            r(&format!("{}.{}.x", h(r#"{"alg":"none"}"#), h("{}"))),
            "401 Only RS256 tokens are accepted."
        );
        assert_eq!(
            r(&format!(
                "{}.{}.x",
                h(r#"{"alg":"RS256","kid":"k"}"#),
                h("{}")
            )),
            "401 The token is signed with an unknown key."
        );
    }
}
