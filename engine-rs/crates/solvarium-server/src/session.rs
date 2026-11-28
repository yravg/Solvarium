//! The session of a request, from `server/index.mjs`: `sessionOf(req)` (a `Bearer` token first, else the `sm_session` cookie passed
//! through `decodeURIComponent`, which throws on a malformed value) and the hook `auth.userFor(session)`.
//! Slice 0: [`user_for`] is a stub that always answers "no user", so every signed-in route answers 401 `Sign in first.` until the
//! auth slice (RS-SVC.3) reads the sessions table (`server/auth.mjs` `userFor`).

use crate::db::{Db, DbError};
use crate::{guard, js};
use axum::http::HeaderMap;

/// The session cookie name (`COOKIE` in index.mjs).
pub const COOKIE: &str = "sm_session";

/// The signed-in user a session belongs to (`{ id, email, name }` of auth.mjs).
#[derive(Debug, Clone)]
pub struct User {
    /// users.id
    pub id: i64,
    /// users.email
    pub email: String,
    /// users.name
    pub name: String,
}

/// `sessionOf(req)`: `Ok(None)` without a session, [`js::UriError`] where JS `decodeURIComponent` throws (the API then answers 500).
pub fn session_of(headers: &HeaderMap) -> Result<Option<String>, js::UriError> {
    let auth = js::node_header(headers, "authorization").unwrap_or_default();
    if let Some(rest) = auth.strip_prefix("Bearer") {
        let after = rest.trim_start_matches(js::is_space);
        let token: String = after.chars().take_while(|c| !js::is_space(*c)).collect();
        if after.len() < rest.len() && !token.is_empty() {
            return Ok(Some(token));
        }
    }
    let cookie = js::node_header(headers, "cookie").unwrap_or_default();
    for at in guard::cookie_value_at(&cookie, COOKIE) {
        let value = cookie
            .get(at..)
            .unwrap_or("")
            .split(';')
            .next()
            .unwrap_or("");
        if !value.is_empty() {
            return js::decode_uri_component(value).map(Some);
        }
    }
    Ok(None)
}

/// `auth.userFor(session)`. Slice 0 stub: no session table is read and the answer is always `None`.
pub async fn user_for(_db: &Db, _session: Option<&str>) -> Result<Option<User>, DbError> {
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hm(pairs: &[(&'static str, &'static str)]) -> HeaderMap {
        let mut h = HeaderMap::new();
        for (k, v) in pairs {
            h.append(*k, v.parse().unwrap());
        }
        h
    }

    #[test]
    fn bearer_first_then_cookie() {
        assert_eq!(
            session_of(&hm(&[
                ("authorization", "Bearer  abc def"),
                ("cookie", "sm_session=c")
            ])),
            Ok(Some("abc".into()))
        );
        assert_eq!(
            session_of(&hm(&[
                ("authorization", "bearer abc"),
                ("cookie", "sm_session=c%20d")
            ])),
            Ok(Some("c d".into()))
        );
        assert_eq!(
            session_of(&hm(&[
                ("authorization", "Bearer "),
                ("cookie", "a=1; sm_session=; sm_session=z")
            ])),
            Ok(Some("z".into()))
        );
        assert_eq!(
            session_of(&hm(&[("cookie", "sm_session=%")])),
            Err(js::UriError)
        );
        assert_eq!(session_of(&hm(&[("cookie", "xsm_session=1")])), Ok(None));
        assert_eq!(session_of(&HeaderMap::new()), Ok(None));
    }
}
