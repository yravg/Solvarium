//! Outbound HTTP(S) of the API, shared by every slice that calls another service. One request per call (no pool): tokio TCP,
//! rustls with the Mozilla roots (webpki-roots; Node bundles the same Mozilla list), hyper's HTTP/1.1 client.
//! Two flavours, as Node has two clients:
//! - [`Flavor::Fetch`]: global `fetch` (undici), used by the Google token exchange and the mail providers. Same wire headers in the
//!   same order (`host`, `connection: keep-alive`, the caller's, then the defaults `accept: */*`, `accept-language: *`,
//!   `sec-fetch-mode: cors`, `user-agent: node`, `accept-encoding: gzip, deflate`, `content-length`), the answer decoded from gzip /
//!   deflate, redirects followed as fetch does (at most 20; 303, and 301 / 302 of a POST, turn into a body-less GET; Authorization
//!   dropped across origins), undici's timeouts (connect 10 s, answer head 300 s, body 300 s between chunks) plus the caller's total
//!   (`AbortSignal.timeout`).
//! - [`Flavor::NodeHttp`]: `pinnedFetch` of `server/guard.mjs` (node:http / node:https): the caller's headers, then `host`,
//!   `connection: keep-alive`, `content-length`; connects to the address the guard checked (no second DNS answer); never follows a
//!   redirect (the 3xx comes back). Header names go out in lower case (Node keeps the caller's case; HTTP/1.1 names are
//!   case-insensitive).
//!
//! [`public_url_guard`] is `publicUrlGuard` (QA-03) with [`is_private_address`]: the later slices (AI providers, link snapshots,
//! connectors) call it before a pinned request; their error sentences are Node's, answered as HttpError 400 by the caller.

use http_body_util::{BodyExt, Full};
use hyper::body::Bytes;
use hyper_util::rt::TokioIo;
use std::net::{IpAddr, SocketAddr};
use std::sync::{Arc, OnceLock};
use std::time::Duration;
use tokio::io::{AsyncRead, AsyncWrite};
use tokio::net::TcpStream;
use url::Url;

/// Which Node client the request copies.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Flavor {
    /// global `fetch` (undici)
    Fetch,
    /// node:http / node:https `request` (`pinnedFetch`)
    NodeHttp,
}

/// How a request is sent.
#[derive(Debug, Clone)]
pub struct Policy {
    /// The client copied.
    pub flavor: Flavor,
    /// Follow redirects (fetch's default); `false` returns the 3xx (`redirect: 'manual'`, `pinnedFetch`).
    pub follow: bool,
    /// The whole call, answer body included (`AbortSignal.timeout(ms)`); `None`: only the undici timeouts.
    pub total: Option<Duration>,
    /// Connect to this address instead of resolving the host (`pin.address`); TLS still checks the host's certificate.
    pub pin: Option<IpAddr>,
    /// TCP connect (undici `connectTimeout`).
    pub connect: Duration,
    /// Until the answer head (undici `headersTimeout`).
    pub head: Duration,
    /// Between two body chunks (undici `bodyTimeout`).
    pub body: Duration,
    /// A TLS client configuration instead of the Mozilla roots (a private CA; the tests' local TLS server).
    pub tls: Option<Arc<rustls::ClientConfig>>,
}

impl Policy {
    /// `fetch(url, init)` with undici's defaults.
    pub fn fetch() -> Policy {
        Policy {
            flavor: Flavor::Fetch,
            follow: true,
            total: None,
            pin: None,
            connect: Duration::from_secs(10),
            head: Duration::from_secs(300),
            body: Duration::from_secs(300),
            tls: None,
        }
    }
    /// `pinnedFetch(url, init, { address })`: node:http to the checked address, no redirect followed.
    pub fn pinned(address: IpAddr) -> Policy {
        Policy {
            flavor: Flavor::NodeHttp,
            follow: false,
            pin: Some(address),
            ..Policy::fetch()
        }
    }
    /// The same policy with a total time limit.
    pub fn within(self, total: Duration) -> Policy {
        Policy {
            total: Some(total),
            ..self
        }
    }
}

/// An answer: status, headers in wire order (names lower case), the body (decoded for `Fetch`), the final URL.
#[derive(Debug, Clone)]
pub struct Answer {
    /// HTTP status
    pub status: u16,
    /// headers in wire order
    pub headers: Vec<(String, String)>,
    /// the body bytes
    pub body: Vec<u8>,
    /// the URL that answered (after redirects)
    pub url: Url,
}

impl Answer {
    /// `res.ok`
    pub fn ok(&self) -> bool {
        (200..300).contains(&self.status)
    }
    /// The first header of that name.
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .iter()
            .find(|(k, _)| k.eq_ignore_ascii_case(name))
            .map(|(_, v)| v.as_str())
    }
    /// `await res.text()` (UTF-8, U+FFFD for broken sequences)
    pub fn text(&self) -> String {
        String::from_utf8_lossy(&self.body).into_owned()
    }
}

/// Why a request failed (fetch rejects with `TypeError: fetch failed`, node:http emits `error`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum OutboundError {
    /// Not an http: / https: URL, or no host.
    BadUrl(String),
    /// A timeout of the policy.
    Timeout(&'static str),
    /// DNS, TCP or TLS.
    Connect(String),
    /// The HTTP exchange.
    Http(String),
    /// More than 20 redirects.
    TooManyRedirects,
}

impl std::fmt::Display for OutboundError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            OutboundError::BadUrl(u) => write!(f, "fetch failed: bad URL {u}"),
            OutboundError::Timeout(w) => write!(f, "fetch failed: {w} timeout"),
            OutboundError::Connect(e) => write!(f, "fetch failed: connect: {e}"),
            OutboundError::Http(e) => write!(f, "fetch failed: {e}"),
            OutboundError::TooManyRedirects => write!(f, "fetch failed: redirect count exceeded"),
        }
    }
}

impl std::error::Error for OutboundError {}

type Res<T> = Result<T, OutboundError>;

/// Sends one request (and its redirects, when the policy follows them).
pub async fn send(
    method: &str,
    url: &str,
    headers: &[(&str, &str)],
    body: Option<Vec<u8>>,
    policy: &Policy,
) -> Res<Answer> {
    let url = Url::parse(url).map_err(|_| OutboundError::BadUrl(url.to_string()))?;
    let headers: Vec<(String, String)> = headers
        .iter()
        .map(|(k, v)| (k.to_ascii_lowercase(), (*v).to_string()))
        .collect();
    let run = follow(method.to_ascii_uppercase(), url, headers, body, policy);
    match policy.total {
        Some(t) => tokio::time::timeout(t, run)
            .await
            .map_err(|_| OutboundError::Timeout("total"))?,
        None => run.await,
    }
}

async fn follow(
    mut method: String,
    mut url: Url,
    mut headers: Vec<(String, String)>,
    mut body: Option<Vec<u8>>,
    policy: &Policy,
) -> Res<Answer> {
    for _hop in 0..=20 {
        let a = once(&method, &url, &headers, body.as_deref(), policy).await?;
        let location = a.header("location").map(str::to_string);
        let redirect = matches!(a.status, 301 | 302 | 303 | 307 | 308);
        let (true, true, Some(loc)) = (policy.follow, redirect, location) else {
            return Ok(a);
        };
        let next = url
            .join(&loc)
            .map_err(|_| OutboundError::BadUrl(loc.clone()))?;
        if !matches!(next.scheme(), "http" | "https") {
            return Err(OutboundError::BadUrl(next.to_string()));
        }
        if (a.status == 303 && method != "GET" && method != "HEAD")
            || (matches!(a.status, 301 | 302) && method == "POST")
        {
            method = "GET".into();
            body = None;
            const BODY_HEADERS: [&str; 4] = [
                "content-type",
                "content-encoding",
                "content-language",
                "content-location",
            ];
            headers.retain(|(k, _)| !BODY_HEADERS.contains(&k.as_str()));
        }
        if next.origin() != url.origin() {
            headers.retain(|(k, _)| k != "authorization");
        }
        url = next;
    }
    Err(OutboundError::TooManyRedirects)
}

/// The `Host` header: the host, with the port when it is not the scheme's default.
fn host_header(url: &Url) -> String {
    let host = url.host_str().unwrap_or("");
    match url.port() {
        Some(p) => format!("{host}:{p}"),
        None => host.to_string(),
    }
}

/// The headers on the wire, in order, for the flavour.
pub fn wire_headers(
    flavor: Flavor,
    method: &str,
    url: &Url,
    headers: &[(String, String)],
    body: Option<&[u8]>,
) -> Vec<(String, String)> {
    let has = |n: &str| headers.iter().any(|(k, _)| k == n);
    let length = match body {
        Some(b) => Some(b.len().to_string()),
        None if flavor == Flavor::Fetch && matches!(method, "POST" | "PUT") => Some("0".into()),
        None => None,
    };
    let mut out: Vec<(String, String)> = Vec::new();
    let mut push = |k: &str, v: String| out.push((k.to_string(), v));
    match flavor {
        Flavor::Fetch => {
            push("host", host_header(url));
            push("connection", "keep-alive".into());
            for (k, v) in headers {
                push(k, v.clone());
            }
            for (k, v) in [("accept", "*/*"), ("accept-language", "*")] {
                if !has(k) {
                    push(k, v.into());
                }
            }
            push("sec-fetch-mode", "cors".into());
            for (k, v) in [("user-agent", "node"), ("accept-encoding", "gzip, deflate")] {
                if !has(k) {
                    push(k, v.into());
                }
            }
        }
        Flavor::NodeHttp => {
            for (k, v) in headers {
                push(k, v.clone());
            }
            if !has("host") {
                push("host", host_header(url));
            }
            push("connection", "keep-alive".into());
        }
    }
    if let Some(l) = length.filter(|_| !has("content-length")) {
        out.push(("content-length".into(), l));
    }
    out
}

fn tls() -> Arc<rustls::ClientConfig> {
    static CONFIG: OnceLock<Arc<rustls::ClientConfig>> = OnceLock::new();
    CONFIG
        .get_or_init(|| {
            let mut roots = rustls::RootCertStore {
                roots: webpki_roots::TLS_SERVER_ROOTS.to_vec(),
            };
            if let Ok(path) = std::env::var("NODE_EXTRA_CA_CERTS")
                && let Ok(pem) = std::fs::read(&path)
            {
                use rustls::pki_types::pem::PemObject;
                for cert in rustls::pki_types::CertificateDer::pem_slice_iter(&pem).flatten() {
                    let _ = roots.add(cert);
                }
            }
            let provider = Arc::new(rustls::crypto::ring::default_provider());
            let mut c = match rustls::ClientConfig::builder_with_provider(provider)
                .with_safe_default_protocol_versions()
            {
                Ok(b) => b.with_root_certificates(roots).with_no_client_auth(),
                Err(_) => rustls::ClientConfig::builder()
                    .with_root_certificates(rustls::RootCertStore::empty())
                    .with_no_client_auth(),
            };
            c.alpn_protocols = vec![b"http/1.1".to_vec()];
            Arc::new(c)
        })
        .clone()
}

async fn connect(url: &Url, policy: &Policy) -> Res<TcpStream> {
    let port = url
        .port_or_known_default()
        .ok_or_else(|| OutboundError::BadUrl(url.to_string()))?;
    let addrs: Vec<SocketAddr> = match (policy.pin, url.host()) {
        (Some(ip), _) => vec![SocketAddr::new(ip, port)],
        (None, Some(url::Host::Ipv4(ip))) => vec![SocketAddr::new(IpAddr::V4(ip), port)],
        (None, Some(url::Host::Ipv6(ip))) => vec![SocketAddr::new(IpAddr::V6(ip), port)],
        (None, Some(url::Host::Domain(d))) => tokio::net::lookup_host((d, port))
            .await
            .map_err(|e| OutboundError::Connect(format!("{d}: {e}")))?
            .collect(),
        (None, None) => return Err(OutboundError::BadUrl(url.to_string())),
    };
    let attempt = async {
        let mut last = OutboundError::Connect("no address".into());
        for a in addrs {
            match TcpStream::connect(a).await {
                Ok(s) => return Ok(s),
                Err(e) => last = OutboundError::Connect(format!("{a}: {e}")),
            }
        }
        Err(last)
    };
    tokio::time::timeout(policy.connect, attempt)
        .await
        .map_err(|_| OutboundError::Timeout("connect"))?
}

async fn once(
    method: &str,
    url: &Url,
    headers: &[(String, String)],
    body: Option<&[u8]>,
    policy: &Policy,
) -> Res<Answer> {
    let tcp = connect(url, policy).await?;
    if url.scheme() == "https" {
        let host = url
            .host_str()
            .unwrap_or("")
            .trim_start_matches('[')
            .trim_end_matches(']')
            .to_string();
        let name = rustls::pki_types::ServerName::try_from(host)
            .map_err(|e| OutboundError::Connect(e.to_string()))?;
        let stream = tokio_rustls::TlsConnector::from(policy.tls.clone().unwrap_or_else(tls))
            .connect(name, tcp)
            .await
            .map_err(|e| OutboundError::Connect(format!("tls: {e}")))?;
        exchange(stream, method, url, headers, body, policy).await
    } else {
        exchange(tcp, method, url, headers, body, policy).await
    }
}

async fn exchange<S>(
    io: S,
    method: &str,
    url: &Url,
    headers: &[(String, String)],
    body: Option<&[u8]>,
    policy: &Policy,
) -> Res<Answer>
where
    S: AsyncRead + AsyncWrite + Unpin + Send + 'static,
{
    let http = |e: hyper::Error| OutboundError::Http(e.to_string());
    let (mut sender, conn) = hyper::client::conn::http1::handshake(TokioIo::new(io))
        .await
        .map_err(http)?;
    let driver = tokio::spawn(conn);
    let target = match url.query() {
        Some(q) => format!("{}?{q}", url.path()),
        None => url.path().to_string(),
    };
    let mut b = hyper::Request::builder().method(method).uri(target);
    for (k, v) in wire_headers(policy.flavor, method, url, headers, body) {
        b = b.header(k, v);
    }
    let req = b
        .body(Full::new(Bytes::from(
            body.map(<[u8]>::to_vec).unwrap_or_default(),
        )))
        .map_err(|e| OutboundError::Http(e.to_string()))?;
    let res = tokio::time::timeout(policy.head, sender.send_request(req))
        .await
        .map_err(|_| OutboundError::Timeout("headers"))?
        .map_err(http)?;
    let status = res.status().as_u16();
    let head: Vec<(String, String)> = res
        .headers()
        .iter()
        .map(|(k, v)| {
            (
                k.as_str().to_string(),
                String::from_utf8_lossy(v.as_bytes()).into_owned(),
            )
        })
        .collect();
    let mut stream = res.into_body();
    let mut raw = Vec::new();
    loop {
        match tokio::time::timeout(policy.body, stream.frame()).await {
            Err(_) => return Err(OutboundError::Timeout("body")),
            Ok(None) => break,
            Ok(Some(f)) => {
                if let Ok(d) = f.map_err(http)?.into_data() {
                    raw.extend_from_slice(&d);
                }
            }
        }
    }
    driver.abort();
    let encoding = head
        .iter()
        .find(|(k, _)| k == "content-encoding")
        .map(|(_, v)| v.trim().to_ascii_lowercase());
    let decoded = match (policy.flavor, encoding.as_deref()) {
        (Flavor::Fetch, Some("gzip" | "x-gzip")) => {
            inflate(flate2::read::MultiGzDecoder::new(raw.as_slice()))?
        }
        (Flavor::Fetch, Some("deflate")) => {
            inflate(flate2::read::ZlibDecoder::new(raw.as_slice()))?
        }
        _ => raw,
    };
    Ok(Answer {
        status,
        headers: head,
        body: decoded,
        url: url.clone(),
    })
}

fn inflate(mut r: impl std::io::Read) -> Res<Vec<u8>> {
    let mut out = Vec::new();
    r.read_to_end(&mut out)
        .map_err(|e| OutboundError::Http(format!("decode: {e}")))?;
    Ok(out)
}

/// `isPrivateAddress(ip)`: loopback, RFC 1918, link-local (cloud metadata), CGNAT, test nets, unspecified, multicast, ULA, NAT64,
/// documentation. IPv4-mapped and IPv4-compatible IPv6 addresses are judged as their IPv4 address.
pub fn is_private_address(ip: IpAddr) -> bool {
    let v4 = match ip {
        IpAddr::V4(a) => Some(a),
        IpAddr::V6(a) => a.to_ipv4_mapped().or_else(|| {
            let s = a.segments();
            (s[..6] == [0; 6] && !a.is_unspecified() && !a.is_loopback())
                .then(|| a.to_ipv4().unwrap_or(std::net::Ipv4Addr::UNSPECIFIED))
        }),
    };
    if let Some(a) = v4 {
        let [x, y, _, _] = a.octets();
        return x == 0
            || x == 10
            || x == 127
            || (x == 169 && y == 254)
            || (x == 172 && (16..=31).contains(&y))
            || (x == 192 && y == 168)
            || (x == 100 && (64..=127).contains(&y))
            || (x == 192 && y == 0)
            || (x == 198 && (y == 18 || y == 19))
            || x >= 224;
    }
    let t = ip.to_string();
    let starts = |p: &str| t.starts_with(p);
    t == "::"
        || t == "::1"
        || starts("fc")
        || starts("fd")
        || ["fe8", "fe9", "fea", "feb"].iter().any(|p| starts(p))
        || starts("ff")
        || starts("64:ff9b:")
        || starts("2001:db8:")
}

/// Options of [`public_url_guard`] (`publicUrlGuard({ allowPrivate, requireHttps, what })`).
#[derive(Debug, Clone)]
pub struct GuardOptions {
    /// `allowPrivate` (self-hosted model next to the API)
    pub allow_private: bool,
    /// `requireHttps`, default `!allowPrivate`
    pub require_https: Option<bool>,
    /// The subject of the sentences (`'The provider address'`, `'The link'`, ...)
    pub what: &'static str,
}

/// A URL the guard let through, with the first checked address (the pin), `None` when private addresses are allowed.
#[derive(Debug, Clone)]
pub struct Checked {
    /// The parsed URL
    pub url: Url,
    /// `u.address`
    pub address: Option<IpAddr>,
}

/// The first step of the guard: the URL rules, then either a decision or the host name to resolve.
pub fn guard_url(raw: &str, o: &GuardOptions) -> Result<(Url, Option<String>), String> {
    let w = o.what;
    let url = Url::parse(raw).map_err(|_| format!("{w} is not a valid URL."))?;
    let https = o.require_https.unwrap_or(!o.allow_private);
    if url.scheme() != "https" && (https || url.scheme() != "http") {
        return Err(format!("{w} must start with https://."));
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err(format!("{w} must not carry a user name or password."));
    }
    let host = match url.host() {
        Some(url::Host::Domain(d)) if !o.allow_private => Some(d.to_string()),
        _ => None,
    };
    if let Some(h) = &host {
        let l = h.to_ascii_lowercase();
        if l == "localhost"
            || l.ends_with(".localhost")
            || l.ends_with(".local")
            || l.ends_with(".internal")
        {
            return Err(private(w));
        }
    }
    Ok((url, host))
}

fn private(w: &str) -> String {
    format!("{w} points to a private network; only public provider addresses are allowed.")
}

/// The last step of the guard: refused when there is no address or ANY address is private; else the first is the pin.
pub fn guard_addresses(w: &str, addrs: &[IpAddr]) -> Result<IpAddr, String> {
    match addrs.first() {
        Some(first) if !addrs.iter().any(|a| is_private_address(*a)) => Ok(*first),
        _ => Err(private(w)),
    }
}

/// `publicUrlGuard(opts)(raw)`: the URL when it is https (or http with private addresses allowed), carries no credentials and
/// its host resolves only to public addresses; else Node's sentence (the caller answers 400).
pub async fn public_url_guard(raw: &str, o: &GuardOptions) -> Result<Checked, String> {
    let (url, host) = guard_url(raw, o)?;
    if o.allow_private {
        return Ok(Checked { url, address: None });
    }
    let addrs: Vec<IpAddr> = match (host, url.host()) {
        (Some(h), _) => tokio::net::lookup_host((h.as_str(), 0))
            .await
            .map_err(|_| format!("{} could not be resolved: {h}.", o.what))?
            .map(|a| a.ip())
            .collect(),
        (None, Some(url::Host::Ipv4(ip))) => vec![IpAddr::V4(ip)],
        (None, Some(url::Host::Ipv6(ip))) => vec![IpAddr::V6(ip)],
        _ => vec![],
    };
    let address = guard_addresses(o.what, &addrs)?;
    Ok(Checked {
        url,
        address: Some(address),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ip(s: &str) -> IpAddr {
        s.parse().unwrap()
    }

    #[test]
    fn private_addresses_like_guard_mjs() {
        for p in [
            "10.1.2.3",
            "127.0.0.1",
            "169.254.169.254",
            "172.16.0.1",
            "172.31.9.9",
            "192.168.1.1",
            "100.64.0.1",
            "0.0.0.0",
            "192.0.0.8",
            "198.18.0.1",
            "224.0.0.1",
            "255.255.255.255",
            "::",
            "::1",
            "fc00::1",
            "fd12::1",
            "fe80::1",
            "febf::1",
            "ff02::1",
            "64:ff9b::1",
            "2001:db8::1",
            "::ffff:127.0.0.1",
            "::ffff:10.0.0.1",
            "::7f00:1",
        ] {
            assert!(is_private_address(ip(p)), "{p}");
        }
        for p in [
            "8.8.8.8",
            "172.32.0.1",
            "100.128.0.1",
            "198.20.0.1",
            "2607:f8b0::1",
            "::ffff:8.8.8.8",
            "fec0::1",
        ] {
            assert!(!is_private_address(ip(p)), "{p}");
        }
    }

    #[test]
    fn guard_sentences_like_guard_mjs() {
        let o = GuardOptions {
            allow_private: false,
            require_https: None,
            what: "The link",
        };
        assert_eq!(
            guard_url("nope", &o).unwrap_err(),
            "The link is not a valid URL."
        );
        assert_eq!(
            guard_url("http://example.com", &o).unwrap_err(),
            "The link must start with https://."
        );
        assert_eq!(
            guard_url("ftp://example.com", &o).unwrap_err(),
            "The link must start with https://."
        );
        assert_eq!(
            guard_url("https://u:p@example.com", &o).unwrap_err(),
            "The link must not carry a user name or password."
        );
        let p = "The link points to a private network; only public provider addresses are allowed.";
        for h in [
            "https://localhost/",
            "https://a.LOCALHOST/",
            "https://printer.local/",
            "https://metadata.google.internal/",
        ] {
            assert_eq!(guard_url(h, &o).unwrap_err(), p, "{h}");
        }
        assert_eq!(
            guard_url("https://example.com/x", &o).unwrap().1.as_deref(),
            Some("example.com")
        );
        assert_eq!(
            guard_url("https://[::1]/", &o).unwrap().1,
            None,
            "an IP literal is not resolved"
        );
        assert_eq!(
            guard_addresses("The link", &[ip("8.8.8.8"), ip("10.0.0.1")]).unwrap_err(),
            p,
            "any private address refuses"
        );
        assert_eq!(guard_addresses("The link", &[]).unwrap_err(), p);
        assert_eq!(
            guard_addresses("The link", &[ip("8.8.8.8"), ip("1.1.1.1")]),
            Ok(ip("8.8.8.8"))
        );
        let open = GuardOptions {
            allow_private: true,
            require_https: None,
            what: "The provider address",
        };
        assert!(
            guard_url("http://localhost:11434/v1", &open).is_ok(),
            "self-hosted model: http and private allowed"
        );
        let strict = GuardOptions {
            allow_private: true,
            require_https: Some(true),
            what: "The link",
        };
        assert!(guard_url("http://localhost/", &strict).is_err());
    }

    #[tokio::test]
    async fn guard_ip_literals_need_no_dns() {
        let o = GuardOptions {
            allow_private: false,
            require_https: None,
            what: "The connector address",
        };
        let c = public_url_guard("https://8.8.8.8/v1", &o).await.unwrap();
        assert_eq!(
            c.address,
            Some(ip("8.8.8.8")),
            "the pin is the checked address"
        );
        let p = "The connector address points to a private network; only public provider addresses are allowed.";
        for u in [
            "https://127.0.0.1/",
            "https://[::1]/",
            "https://[::ffff:7f00:1]/",
            "https://169.254.169.254/latest",
            "https://0x7f.1/",
        ] {
            assert_eq!(public_url_guard(u, &o).await.unwrap_err(), p, "{u}");
        }
        let open = GuardOptions {
            allow_private: true,
            require_https: None,
            what: "The provider address",
        };
        assert_eq!(
            public_url_guard("http://127.0.0.1:11434/", &open)
                .await
                .unwrap()
                .address,
            None
        );
    }

    #[test]
    fn wire_headers_like_node() {
        let u = Url::parse("https://api.example.com/emails").unwrap();
        let h = vec![
            ("accept".to_string(), "application/json".to_string()),
            ("authorization".to_string(), "Bearer k".to_string()),
        ];
        let names: Vec<String> = wire_headers(Flavor::Fetch, "POST", &u, &h, Some(b"{}"))
            .into_iter()
            .map(|(k, v)| format!("{k}: {v}"))
            .collect();
        assert_eq!(
            names,
            [
                "host: api.example.com",
                "connection: keep-alive",
                "accept: application/json",
                "authorization: Bearer k",
                "accept-language: *",
                "sec-fetch-mode: cors",
                "user-agent: node",
                "accept-encoding: gzip, deflate",
                "content-length: 2"
            ]
        );
        let u = Url::parse("http://example.test:8080/x?q=1").unwrap();
        let h = vec![("x-a".to_string(), "1".to_string())];
        let names: Vec<String> = wire_headers(Flavor::NodeHttp, "GET", &u, &h, None)
            .into_iter()
            .map(|(k, v)| format!("{k}: {v}"))
            .collect();
        assert_eq!(
            names,
            [
                "x-a: 1",
                "host: example.test:8080",
                "connection: keep-alive"
            ]
        );
    }
}
