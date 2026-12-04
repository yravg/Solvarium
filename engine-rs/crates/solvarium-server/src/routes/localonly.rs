//! Port of `server/cli/routes.mjs` (HOD OD-Q2): the hosted API never runs a local CLI terminal or folder picker.
//! Answers 501 `{ error: "local_only", detail: "..." }` on GET/POST/PUT/DELETE `/api/(agents/cli.*|fs/(pick-folder|grants|list|read))`.

use crate::pipeline::{Fail, Reply};

const BODY: &str = r#"{"error":"local_only","detail":"The CLI Terminal and folder picker run in Solvarium Desktop or on this computer (start.bat), not on a hosted server."}"#;

/// Refuses the local-only CLI / folder-picker routes with HTTP 501 `local_only`.
pub(crate) fn answer() -> Result<Reply, Fail> {
    Err(Fail::Refused {
        status: 501,
        body: BODY.to_string(),
    })
}

/// Header names that mean a proxy or tunnel sits in front: `x-forwarded-*`, `forwarded`, `x-real-ip`, `via`, `tailscale-*`, `cf-*`,
/// `true-client-ip`, `x-client-ip`. Mirror of `app/localRequest.mjs` hasProxyHeader.
pub fn is_proxy_header(name: &str) -> bool {
    let n = name.to_ascii_lowercase();
    matches!(
        n.as_str(),
        "forwarded" | "x-real-ip" | "via" | "true-client-ip" | "x-client-ip"
    ) || ["x-forwarded-", "tailscale-", "cf-"]
        .iter()
        .any(|p| n.starts_with(p))
}

/// A loopback Host header: `localhost`, `127.0.0.1` or `[::1]`, any case, with an optional 1-5 digit port.
pub fn is_loopback_host(host: &str) -> bool {
    let h = host.to_ascii_lowercase();
    let (name, port) = match h.strip_prefix("[::1]") {
        Some(rest) => ("[::1]", rest),
        None => h.split_at(h.find(':').unwrap_or(h.len())),
    };
    let port_ok = port.is_empty()
        || port
            .strip_prefix(':')
            .is_some_and(|p| (1..=5).contains(&p.len()) && p.bytes().all(|b| b.is_ascii_digit()));
    matches!(name, "localhost" | "127.0.0.1" | "[::1]") && port_ok
}

/// "Is this request really from this computer?" (port of Clausarium `share_gate.rs` is_local; mirror of `app/localRequest.mjs`).
/// True only when the peer is loopback, no proxy / tunnel header is present, and the Host header is loopback. Behind `tailscale
/// serve`, Funnel or any reverse proxy the peer is 127.0.0.1, so the peer alone proves nothing. The hosted API grants no local
/// power today (`answer` refuses every local-only route); any future local-owner route must pass this first.
pub fn is_local_request(peer: Option<std::net::IpAddr>, headers: &axum::http::HeaderMap) -> bool {
    let loop_peer = match peer {
        Some(std::net::IpAddr::V6(v6)) => v6
            .to_ipv4_mapped()
            .map_or(v6.is_loopback(), |v4| v4.is_loopback()),
        Some(ip) => ip.is_loopback(),
        None => false,
    };
    let host = headers
        .get(axum::http::header::HOST)
        .and_then(|v| v.to_str().ok());
    loop_peer
        && !headers.keys().any(|k| is_proxy_header(k.as_str()))
        && host.is_some_and(is_loopback_host)
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::{HeaderMap, HeaderName, HeaderValue};

    fn hm(pairs: &[(&str, &str)]) -> HeaderMap {
        let mut h = HeaderMap::new();
        for (k, v) in pairs {
            h.insert(
                HeaderName::from_bytes(k.as_bytes()).unwrap(),
                HeaderValue::from_str(v).unwrap(),
            );
        }
        h
    }

    /// label, peer, headers, expected
    type Case = (
        &'static str,
        Option<&'static str>,
        &'static [(&'static str, &'static str)],
        bool,
    );

    #[test]
    fn local_only_when_peer_headers_and_host_agree() {
        let lo: Option<std::net::IpAddr> = Some("127.0.0.1".parse().unwrap());
        let cases: &[Case] = &[
            (
                "plain localhost",
                Some("127.0.0.1"),
                &[("host", "localhost:33033")],
                true,
            ),
            (
                "ipv6 loopback",
                Some("::1"),
                &[("host", "[::1]:33033")],
                true,
            ),
            (
                "mapped v4",
                Some("::ffff:127.0.0.1"),
                &[("host", "127.0.0.1")],
                true,
            ),
            (
                "upper-case host",
                Some("127.0.0.1"),
                &[("host", "LOCALHOST")],
                true,
            ),
            (
                "tailscale serve: x-forwarded-for",
                Some("127.0.0.1"),
                &[
                    ("host", "localhost"),
                    ("x-forwarded-for", "100.101.102.103"),
                ],
                false,
            ),
            (
                "tailscale serve: ts.net host",
                Some("127.0.0.1"),
                &[("host", "solvarium.tail314bf8.ts.net")],
                false,
            ),
            (
                "tailscale identity",
                Some("127.0.0.1"),
                &[("host", "localhost"), ("tailscale-user-login", "a@b")],
                false,
            ),
            (
                "funnel",
                Some("127.0.0.1"),
                &[("host", "localhost"), ("tailscale-funnel-request", "?1")],
                false,
            ),
            (
                "x-forwarded-host",
                Some("127.0.0.1"),
                &[("host", "localhost"), ("x-forwarded-host", "evil.example")],
                false,
            ),
            (
                "x-real-ip",
                Some("127.0.0.1"),
                &[("host", "localhost"), ("x-real-ip", "203.0.113.9")],
                false,
            ),
            (
                "forwarded",
                Some("127.0.0.1"),
                &[("host", "localhost"), ("forwarded", "for=1.2.3.4")],
                false,
            ),
            (
                "via",
                Some("127.0.0.1"),
                &[("host", "localhost"), ("via", "1.1 caddy")],
                false,
            ),
            (
                "cloudflare",
                Some("127.0.0.1"),
                &[("host", "localhost"), ("cf-connecting-ip", "1.2.3.4")],
                false,
            ),
            (
                "forged host",
                Some("127.0.0.1"),
                &[("host", "evil.example")],
                false,
            ),
            (
                "prefix host",
                Some("127.0.0.1"),
                &[("host", "localhost.evil.example")],
                false,
            ),
            (
                "bad port",
                Some("127.0.0.1"),
                &[("host", "localhost:abc")],
                false,
            ),
            ("bare ::1", Some("::1"), &[("host", "::1")], false),
            ("no host", Some("127.0.0.1"), &[], false),
            (
                "lan peer",
                Some("192.168.1.20"),
                &[("host", "localhost")],
                false,
            ),
            (
                "tailnet peer",
                Some("100.101.102.103"),
                &[("host", "localhost")],
                false,
            ),
            ("no peer", None, &[("host", "localhost")], false),
        ];
        for (label, peer, headers, want) in cases {
            let p = peer.map(|s| s.parse().unwrap());
            assert_eq!(is_local_request(p, &hm(headers)), *want, "{label}");
        }
        assert!(
            is_local_request(lo, &hm(&[("host", "127.0.0.1:41234")])),
            "desktop sidecar"
        );
    }

    #[test]
    fn local_only_routes_still_refuse() {
        assert!(matches!(answer(), Err(Fail::Refused { status: 501, .. })));
    }
}
