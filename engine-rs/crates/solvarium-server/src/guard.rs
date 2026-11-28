//! Port of `csrfProblem(req, cookieName)` from `server/guard.mjs` (QA-09): a cookie-borne write from another site, or a write whose body
//! is not JSON, is refused before any route runs. Not ported here: `isPrivateAddress`, `publicUrlGuard`, `guardedFetch`, `pinnedFetch`
//! (outbound fetches of the AI, connector and link slices).

use crate::js;
use axum::http::HeaderMap;

/// The refusal sentence when another site sends a cookie-borne write.
pub const CROSS_SITE: &str = "Cross-site request refused.";
/// The refusal sentence when a cookie-borne write carries a body that is not JSON.
pub const NOT_JSON: &str = "Send the request body as application/json.";

/// True when `cookie` holds `<name>=` at its start or after a `;` and spaces (`/(?:^|;\s*)name=/`).
pub fn has_cookie(cookie: &str, name: &str) -> bool {
    cookie_value_at(cookie, name).next().is_some()
}

/// Every position right after `<name>=` where the cookie pattern `(?:^|;\s*)name=` matches, leftmost first.
pub fn cookie_value_at<'a>(cookie: &'a str, name: &'a str) -> impl Iterator<Item = usize> + 'a {
    let starts = std::iter::once(0).chain(cookie.match_indices(';').map(|(i, _)| {
        let rest = &cookie[i + 1..];
        i + 1 + (rest.len() - rest.trim_start_matches(js::is_space).len())
    }));
    let prefix = format!("{name}=");
    starts.filter_map(move |s| {
        cookie
            .get(s..)
            .filter(|r| r.starts_with(&prefix))
            .map(|_| s + prefix.len())
    })
}

/// `new URL(origin).host`: host and a non-default port, `""` when the origin does not parse or has no host.
fn origin_host(origin: &str) -> String {
    match url::Url::parse(origin) {
        Ok(u) => match (u.host_str(), u.port()) {
            (Some(h), Some(p)) => format!("{h}:{p}"),
            (Some(h), None) => h.to_string(),
            _ => String::new(),
        },
        Err(_) => String::new(),
    }
}

/// `csrfProblem(req, cookieName)`: `None` when the request may go on, else the refusal sentence (answered with 403).
pub fn csrf_problem(method: &str, headers: &HeaderMap, cookie_name: &str) -> Option<&'static str> {
    if matches!(method, "GET" | "HEAD" | "OPTIONS") {
        return None;
    }
    let h = |n: &str| js::node_header(headers, n);
    let auth = h("authorization").unwrap_or_default();
    let mut a = auth.chars();
    let bearer: String = a.by_ref().take(6).collect();
    if bearer.eq_ignore_ascii_case("bearer") && a.next().is_some_and(js::is_space) {
        return None;
    }
    if !has_cookie(&h("cookie").unwrap_or_default(), cookie_name) {
        return None;
    }
    if let Some(site) = h("sec-fetch-site").filter(|s| !s.is_empty())
        && site != "same-origin"
        && site != "none"
    {
        return Some(CROSS_SITE);
    }
    if let Some(origin) = h("origin").filter(|o| !o.is_empty() && o != "null") {
        let host = Some(origin_host(&origin));
        if host != h("host") && host != h("x-forwarded-host") {
            return Some(CROSS_SITE);
        }
    }
    let len = h("content-length")
        .and_then(|v| js::trim(&v).parse::<f64>().ok())
        .unwrap_or(0.0);
    let chunked =
        h("transfer-encoding").is_some_and(|t| t.to_ascii_lowercase().contains("chunked"));
    let json = h("content-type").is_some_and(|t| is_json_type(&t));
    if (len > 0.0 || chunked) && !json {
        return Some(NOT_JSON);
    }
    None
}

/// `/^application\/json\b/i`.
fn is_json_type(t: &str) -> bool {
    let lower = t.to_ascii_lowercase();
    lower.strip_prefix("application/json").is_some_and(|rest| {
        rest.chars()
            .next()
            .is_none_or(|c| !(c.is_ascii_alphanumeric() || c == '_'))
    })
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
    fn csrf_rules_of_guard_mjs() {
        let c = "sm_session";
        assert_eq!(
            csrf_problem(
                "POST",
                &hm(&[("content-type", "text/plain"), ("content-length", "1")]),
                c
            ),
            None
        );
        assert_eq!(
            csrf_problem(
                "GET",
                &hm(&[("cookie", "sm_session=a"), ("sec-fetch-site", "cross-site")]),
                c
            ),
            None
        );
        let cookie = ("cookie", "x=1;  sm_session=a");
        assert_eq!(
            csrf_problem("POST", &hm(&[cookie, ("sec-fetch-site", "cross-site")]), c),
            Some(CROSS_SITE)
        );
        assert_eq!(
            csrf_problem(
                "POST",
                &hm(&[
                    cookie,
                    ("authorization", "bearer t"),
                    ("sec-fetch-site", "x")
                ]),
                c
            ),
            None
        );
        assert_eq!(
            csrf_problem(
                "POST",
                &hm(&[cookie, ("origin", "https://evil.example"), ("host", "a:1")]),
                c
            ),
            Some(CROSS_SITE)
        );
        assert_eq!(
            csrf_problem(
                "POST",
                &hm(&[cookie, ("origin", "http://a:1"), ("host", "a:1")]),
                c
            ),
            None
        );
        assert_eq!(
            csrf_problem(
                "POST",
                &hm(&[cookie, ("origin", "http://A:80"), ("host", "a")]),
                c
            ),
            None
        );
        assert_eq!(
            csrf_problem(
                "POST",
                &hm(&[cookie, ("origin", "not a url"), ("host", "a")]),
                c
            ),
            Some(CROSS_SITE)
        );
        assert_eq!(
            csrf_problem(
                "POST",
                &hm(&[cookie, ("origin", "null"), ("content-length", "2")]),
                c
            ),
            Some(NOT_JSON)
        );
        let json = ("content-type", "Application/JSON; charset=utf-8");
        assert_eq!(
            csrf_problem("PUT", &hm(&[cookie, json, ("content-length", "2")]), c),
            None
        );
        let jsonx = ("content-type", "application/jsonx");
        assert_eq!(
            csrf_problem(
                "PUT",
                &hm(&[cookie, jsonx, ("transfer-encoding", "Chunked")]),
                c
            ),
            Some(NOT_JSON)
        );
        assert_eq!(
            csrf_problem(
                "POST",
                &hm(&[("cookie", "xsm_session=a"), ("content-length", "2")]),
                c
            ),
            None
        );
    }
}
