//! The Google token exchange of GET /api/auth/google/callback (`server/index.mjs`): one form POST to the token endpoint over fetch
//! ([`crate::outbound`], fetch flavour, `AbortSignal.timeout(10000)` over the whole call, redirects followed as fetch does), the
//! `id_token` payload read the way Node reads it (`Buffer.from(part, 'base64url')`: characters outside the alphabet skipped, `=`
//! ends it, `+` / `/` accepted; UTF-8 with U+FFFD), then the claim checks (`aud` equal to the client id, `exp * 1000` not before now,
//! `email_verified` not `false`). Any failure of the call or of the parse gives no claims (`/login?gerr=token`), as Node's `catch`.

use crate::js;
use crate::outbound::{self, Policy};
use serde_json::Value;
use std::time::Duration;

/// The token endpoint Node calls.
pub const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";

/// `new URLSearchParams({ code, client_id, client_secret, redirect_uri, grant_type })` as text.
pub fn token_form(code: &str, client_id: &str, secret: &str, redirect_uri: &str) -> String {
    url::form_urlencoded::Serializer::new(String::new())
        .append_pair("code", code)
        .append_pair("client_id", client_id)
        .append_pair("client_secret", secret)
        .append_pair("redirect_uri", redirect_uri)
        .append_pair("grant_type", "authorization_code")
        .finish()
}

/// `Buffer.from(s, 'base64url')` (and `'base64'`): lenient, as Node's decoder.
pub fn base64_lenient(s: &str) -> Vec<u8> {
    let mut bits: u32 = 0;
    let mut n = 0u8;
    let mut out = Vec::new();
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
        bits = (bits << 6) | u32::from(v);
        n += 1;
        if n == 4 {
            out.extend_from_slice(&[(bits >> 16) as u8, (bits >> 8) as u8, bits as u8]);
            (bits, n) = (0, 0);
        }
    }
    match n {
        2 => out.push((bits >> 4) as u8),
        3 => out.extend_from_slice(&[(bits >> 10) as u8, (bits >> 2) as u8]),
        _ => {}
    }
    out
}

/// The claims of the token answer, or `None` (`claims = null` in every failing branch of Node's try / catch).
pub async fn exchange(token_url: &str, form: &str) -> Option<Value> {
    let headers = [("content-type", "application/x-www-form-urlencoded")];
    let policy = Policy::fetch().within(Duration::from_secs(10));
    let a = outbound::send(
        "POST",
        token_url,
        &headers,
        Some(form.as_bytes().to_vec()),
        &policy,
    )
    .await
    .ok()?;
    let body: Option<Value> = serde_json::from_str(&a.text()).ok();
    let id_token = body
        .as_ref()
        .and_then(|b| b.get("id_token"))
        .filter(|t| js::truthy(t))
        .map(js::string_of)
        .unwrap_or_default();
    let payload = id_token.split('.').nth(1).filter(|p| !p.is_empty())?;
    let claims: Value =
        serde_json::from_str(&String::from_utf8_lossy(&base64_lenient(payload))).ok()?;
    a.ok().then_some(claims)
}

/// JS `Number(v)` of a JSON value.
fn number(v: Option<&Value>) -> f64 {
    match v {
        None => f64::NAN,
        Some(Value::Null) => 0.0,
        Some(Value::Bool(b)) => f64::from(u8::from(*b)),
        Some(Value::Number(n)) => n.as_f64().unwrap_or(f64::NAN),
        Some(Value::String(s)) => js::number_of_str(s),
        Some(a @ Value::Array(_)) => js::number_of_str(&js::string_of(a)),
        Some(Value::Object(_)) => f64::NAN,
    }
}

/// `!claims || claims.aud !== googleClientId || claims.exp * 1000 < Date.now() || claims.email_verified === false`, negated.
pub fn accepted(claims: &Value, client_id: &str, now_ms: i64) -> bool {
    let get = |k: &str| claims.as_object().and_then(|o| o.get(k));
    js::truthy(claims)
        && get("aud").and_then(Value::as_str) == Some(client_id)
        && (number(get("exp")) * 1000.0).partial_cmp(&(now_ms as f64))
            != Some(std::cmp::Ordering::Less)
        && get("email_verified") != Some(&Value::Bool(false))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn base64_like_node_buffer() {
        // node -e "for (const s of [...]) console.log(Buffer.from(s,'base64url').toString('latin1'))"
        assert_eq!(base64_lenient("eyJhIjoxfQ"), br#"{"a":1}"#);
        assert_eq!(base64_lenient("eyJhIjoxfQ=="), br#"{"a":1}"#);
        assert_eq!(base64_lenient("ey Jh*IjoxfQ"), br#"{"a":1}"#);
        assert_eq!(base64_lenient("eyJhIjox=fQ"), br#"{"a":1"#);
        assert_eq!(base64_lenient("e"), b"");
        assert_eq!(base64_lenient("eyJh+Ijox"), base64_lenient("eyJh-Ijox"));
    }

    #[test]
    fn claims_like_index_mjs() {
        let now = 1_800_000_000_000;
        let ok = json!({ "aud": "cid", "exp": 1_900_000_000, "email": "a@b.test" });
        assert!(accepted(&ok, "cid", now));
        assert!(!accepted(
            &json!({ "aud": "other", "exp": 1_900_000_000 }),
            "cid",
            now
        ));
        assert!(!accepted(&json!({ "aud": "cid", "exp": 1 }), "cid", now));
        assert!(
            accepted(&json!({ "aud": "cid" }), "cid", now),
            "no exp: NaN < now is false"
        );
        assert!(
            !accepted(&json!({ "aud": "cid", "exp": null }), "cid", now),
            "null exp is 0"
        );
        assert!(
            accepted(&json!({ "aud": "cid", "exp": "1900000000" }), "cid", now),
            "a numeric string is coerced"
        );
        assert!(!accepted(
            &json!({ "aud": "cid", "email_verified": false }),
            "cid",
            now
        ));
        assert!(
            accepted(
                &json!({ "aud": "cid", "email_verified": "false" }),
                "cid",
                now
            ),
            "only the boolean false refuses"
        );
        assert!(!accepted(&json!(0), "cid", now));
        assert!(!accepted(&json!("cid"), "cid", now));
        assert_eq!(
            token_form("c d", "id", "s&t", "http://l/x"),
            "code=c+d&client_id=id&client_secret=s%26t&redirect_uri=http%3A%2F%2Fl%2Fx&grant_type=authorization_code"
        );
    }
}
