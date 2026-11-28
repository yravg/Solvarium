//! Rust's side of the outbound fixture `app/scripts/server-rs/outbound.json` (RS-SVC.3b). Node hardcodes the resend / postmark /
//! Google token URLs and has no override, so the parity gate captures Node's real requests in-process and checks them against the
//! file; this test sends Rust's requests (mail.rs, google.rs through outbound.rs) to a local fake and checks them against the same
//! file: method, path, every header in wire order (host masked), body, the provider error, and each callback outcome (status,
//! location, Set-Cookie shape, the redirect hops). Run by `node scripts/test-server-rs.mjs` and by `cargo test`.

#![allow(
    clippy::expect_used,
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    reason = "test helpers fail the test"
)]

use axum::body::Body;
use axum::http::Request;
use serde_json::{Value, json};
use solvarium_server::config::{self, BuildInfo, Config};
use solvarium_server::db::Db;
use solvarium_server::mail::{Mailer, Provider};
use solvarium_server::pipeline::{self, App};
use solvarium_server::{crypto, migrate};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

fn fixture() -> Value {
    let text = std::fs::read_to_string(root().join("app/scripts/server-rs/outbound.json"))
        .expect("fixture");
    serde_json::from_str(&text).expect("fixture JSON")
}

/// What the fake answers for a path: status, location, body.
type Answer = Arc<Mutex<Box<dyn Fn(&str) -> (u16, Option<String>, String) + Send>>>;

struct Fake {
    base: String,
    seen: Arc<Mutex<Vec<Value>>>,
    answer: Answer,
}

impl Fake {
    async fn start() -> Fake {
        let l = TcpListener::bind("127.0.0.1:0").await.expect("bind");
        let base = format!("http://{}", l.local_addr().expect("addr"));
        let seen: Arc<Mutex<Vec<Value>>> = Arc::default();
        let answer: Answer = Arc::new(Mutex::new(Box::new(|_| {
            (200, None, r#"{"id":"x"}"#.to_string())
        })));
        let (s, a) = (seen.clone(), answer.clone());
        tokio::spawn(async move {
            while let Ok((mut sock, _)) = l.accept().await {
                let mut buf = Vec::new();
                let mut chunk = [0u8; 4096];
                let head_end = loop {
                    let n = sock.read(&mut chunk).await.unwrap_or(0);
                    if n == 0 {
                        break None;
                    }
                    buf.extend_from_slice(&chunk[..n]);
                    if let Some(i) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                        break Some(i);
                    }
                };
                let Some(he) = head_end else { continue };
                let head = String::from_utf8_lossy(&buf[..he]).into_owned();
                let mut lines = head.split("\r\n");
                let start: Vec<String> = lines
                    .next()
                    .unwrap_or("")
                    .split(' ')
                    .map(str::to_string)
                    .collect();
                let headers: Vec<(String, String)> = lines
                    .filter_map(|l| l.split_once(':'))
                    .map(|(k, v)| {
                        (
                            k.to_string(),
                            if k == "host" {
                                "<host>".to_string()
                            } else {
                                v.trim().to_string()
                            },
                        )
                    })
                    .collect();
                let len: usize = headers
                    .iter()
                    .find(|(k, _)| k.eq_ignore_ascii_case("content-length"))
                    .and_then(|(_, v)| v.parse().ok())
                    .unwrap_or(0);
                let mut body = buf[he + 4..].to_vec();
                while body.len() < len {
                    let n = sock.read(&mut chunk).await.unwrap_or(0);
                    if n == 0 {
                        break;
                    }
                    body.extend_from_slice(&chunk[..n]);
                }
                let path = start.get(1).cloned().unwrap_or_default();
                s.lock().unwrap().push(json!({
                    "method": start.first().cloned().unwrap_or_default(),
                    "path": path,
                    "headers": headers.iter().map(|(k, v)| json!([k, v])).collect::<Vec<_>>(),
                    "body": String::from_utf8_lossy(&body),
                }));
                let (status, location, text) = (a.lock().unwrap())(&path);
                let loc = location
                    .map(|l| format!("location: {l}\r\n"))
                    .unwrap_or_default();
                let res = format!(
                    "HTTP/1.1 {status} X\r\ncontent-type: application/json\r\nconnection: close\r\n{loc}content-length: {}\r\n\r\n{text}",
                    text.len()
                );
                let _sent = sock.write_all(res.as_bytes()).await;
                let _closed = sock.shutdown().await;
            }
        });
        Fake { base, seen, answer }
    }
    fn answer(&self, f: impl Fn(&str) -> (u16, Option<String>, String) + Send + 'static) {
        *self.answer.lock().unwrap() = Box::new(f);
    }
    fn take(&self) -> Vec<Value> {
        std::mem::take(&mut *self.seen.lock().unwrap())
    }
}

#[tokio::test]
async fn mail_requests_equal_the_fixture() {
    let fx = fixture();
    let fake = Fake::start().await;
    let m = &fx["message"];
    let (to, subject, text) = (
        m["to"].as_str().unwrap(),
        m["subject"].as_str().unwrap(),
        m["text"].as_str().unwrap(),
    );
    for (name, provider, path) in [
        ("resend", Provider::Resend, "/emails"),
        ("postmark", Provider::Postmark, "/email"),
    ] {
        let mailer = Mailer::Http {
            provider,
            key: fx["mailKey"].as_str().unwrap().into(),
            from: fx["mailFrom"].as_str().unwrap().into(),
            url: format!("{}{path}", fake.base),
        };
        fake.answer(|_| (200, None, r#"{"id":"x"}"#.into()));
        assert_eq!(mailer.send(to, subject, text).await, Ok(()), "{name}");
        let seen = fake.take();
        assert_eq!(
            seen.first(),
            Some(&fx["mail"][name]["request"]),
            "{name}: the request on the wire"
        );
        fake.answer(|_| (422, None, r#"{"message":"bad"}"#.into()));
        let err = mailer.send(to, subject, text).await.unwrap_err();
        assert_eq!(
            json!(err),
            fx["mail"][name]["error"],
            "{name}: the error of a 422"
        );
        fake.take();
    }
}

/// `cookieShape` of the gate: `name=<v>` (or `name=`) and the sorted attributes, the list sorted.
fn cookie_shape(list: Vec<String>) -> Vec<String> {
    let mut out: Vec<String> = list
        .iter()
        .map(|c| {
            let mut parts = c.split(';').map(str::trim);
            let nv = parts.next().unwrap_or("");
            let name = nv.split('=').next().unwrap_or("");
            let mut attrs: Vec<&str> = parts.collect();
            attrs.sort_unstable();
            let v = if nv.len() > name.len() + 1 { "<v>" } else { "" };
            format!("{name}={v}; {}", attrs.join("; "))
        })
        .collect();
    out.sort();
    out
}

#[tokio::test]
async fn google_callback_equals_the_fixture() {
    let fx = fixture();
    let g = &fx["google"];
    let fake = Fake::start().await;
    let db = Db::open(":memory:").unwrap();
    migrate::migrate(&db, &config::migrations_dir(&root()))
        .await
        .unwrap();
    let cfg = Config {
        app_url: g["appUrl"].as_str().unwrap().into(),
        google: true,
        google_client_id: g["clientId"].as_str().unwrap().into(),
        google_client_secret: g["clientSecret"].as_str().unwrap().into(),
        google_token_url: format!("{}/token", fake.base),
        brand: "Solvarium".into(),
        ..Config::default()
    };
    let app = App::new(
        cfg,
        BuildInfo {
            version: "v".into(),
            commit: "c".into(),
        },
        db,
    )
    .unwrap();
    let code: String =
        url::form_urlencoded::byte_serialize(g["code"].as_str().unwrap().as_bytes()).collect();
    let mut first_request = None;
    for (i, c) in g["cases"].as_array().unwrap().iter().enumerate() {
        let t = c["token"].clone();
        let body = match t.get("raw") {
            Some(raw) => raw.as_str().unwrap().to_string(),
            None => {
                let payload = crypto::base64url(t["claims"].to_string().as_bytes());
                json!({ "access_token": "at", "id_token": format!("h.{payload}.sig") }).to_string()
            }
        };
        let (status, redirect) = (
            t["status"].as_u64().unwrap() as u16,
            t.get("redirect").and_then(Value::as_u64).map(|r| r as u16),
        );
        fake.answer(move |path| match redirect {
            Some(r) if path == "/token" => (r, Some("/token2".into()), String::new()),
            _ => (status, None, body.clone()),
        });
        let req = Request::builder()
            .method("GET")
            .uri(format!("/api/auth/google/callback?state=s&code={code}"))
            .header("host", "127.0.0.1")
            .header("cookie", "sm_gstate=s")
            .body(Body::empty())
            .unwrap();
        let res = pipeline::handle(&app, req, Some(format!("10.9.0.{i}"))).await;
        let seen = fake.take();
        first_request.get_or_insert_with(|| seen.first().cloned());
        let cookies: Vec<String> = res
            .headers()
            .get_all("set-cookie")
            .iter()
            .map(|v| v.to_str().unwrap().to_string())
            .collect();
        let hops: Vec<String> = seen
            .iter()
            .map(|x| {
                let names: Vec<&str> = x["headers"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|h| h[0].as_str().unwrap())
                    .collect();
                format!(
                    "{} {} {}",
                    x["method"].as_str().unwrap(),
                    x["path"].as_str().unwrap(),
                    names.join(",")
                )
            })
            .collect();
        let got = json!({
            "status": res.status().as_u16(),
            "location": res.headers().get("location").map(|v| v.to_str().unwrap()),
            "cookies": cookie_shape(cookies),
            "hops": hops,
        });
        let want = json!({ "status": c["status"], "location": c["location"], "cookies": c["cookies"], "hops": c["hops"] });
        assert_eq!(got, want, "case {}", c["name"]);
    }
    assert_eq!(
        first_request.flatten().as_ref(),
        Some(&g["request"]),
        "the token request on the wire"
    );
}

// ---- the client itself: TLS to a local server with a private CA, the pin, SNI, gzip, timeouts

use rustls::pki_types::{CertificateDer, PrivateKeyDer, PrivatePkcs8KeyDer};
use solvarium_server::outbound::{self, OutboundError, Policy};
use std::io::Write as _;
use std::net::IpAddr;
use std::time::Duration;

fn pki() -> (
    CertificateDer<'static>,
    CertificateDer<'static>,
    PrivateKeyDer<'static>,
) {
    let mut ca_params = rcgen::CertificateParams::new(Vec::<String>::new()).unwrap();
    ca_params.is_ca = rcgen::IsCa::Ca(rcgen::BasicConstraints::Unconstrained);
    let ca = rcgen::CertifiedIssuer::self_signed(ca_params, rcgen::KeyPair::generate().unwrap())
        .unwrap();
    let leaf_key = rcgen::KeyPair::generate().unwrap();
    let leaf = rcgen::CertificateParams::new(vec!["fake.test".to_string()])
        .unwrap()
        .signed_by(&leaf_key, &*ca)
        .unwrap();
    let key = PrivateKeyDer::Pkcs8(PrivatePkcs8KeyDer::from(leaf_key.serialize_der()));
    (ca.der().clone(), leaf.der().clone(), key)
}

/// A TLS server for `fake.test` on 127.0.0.1 that answers one gzip JSON body and records the SNI name and the Host header.
async fn tls_server(
    leaf: CertificateDer<'static>,
    key: PrivateKeyDer<'static>,
) -> (u16, Arc<Mutex<Vec<(String, String)>>>) {
    let provider = Arc::new(rustls::crypto::ring::default_provider());
    let cfg = rustls::ServerConfig::builder_with_provider(provider)
        .with_safe_default_protocol_versions()
        .unwrap()
        .with_no_client_auth()
        .with_single_cert(vec![leaf], key)
        .unwrap();
    let acceptor = tokio_rustls::TlsAcceptor::from(Arc::new(cfg));
    let l = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = l.local_addr().unwrap().port();
    let seen: Arc<Mutex<Vec<(String, String)>>> = Arc::default();
    let s = seen.clone();
    tokio::spawn(async move {
        while let Ok((tcp, _)) = l.accept().await {
            let Ok(mut tls) = acceptor.accept(tcp).await else {
                continue;
            };
            let sni = tls.get_ref().1.server_name().unwrap_or("").to_string();
            let mut buf = Vec::new();
            let mut chunk = [0u8; 4096];
            while !buf.windows(4).any(|w| w == b"\r\n\r\n") {
                let n = tls.read(&mut chunk).await.unwrap_or(0);
                if n == 0 {
                    break;
                }
                buf.extend_from_slice(&chunk[..n]);
            }
            let head = String::from_utf8_lossy(&buf).into_owned();
            let host = head
                .lines()
                .find_map(|l| l.strip_prefix("host: "))
                .unwrap_or("")
                .to_string();
            s.lock().unwrap().push((sni, host));
            let mut gz = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::default());
            gz.write_all(br#"{"ok":true}"#).unwrap();
            let body = gz.finish().unwrap();
            let head = format!(
                "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-encoding: gzip\r\nconnection: close\r\ncontent-length: {}\r\n\r\n",
                body.len()
            );
            let _sent = tls.write_all(head.as_bytes()).await;
            let _sent = tls.write_all(&body).await;
            let _closed = tls.shutdown().await;
        }
    });
    (port, seen)
}

#[tokio::test]
async fn https_verified_pinned_and_decoded() {
    let (ca, leaf, key) = pki();
    let (port, seen) = tls_server(leaf, key).await;
    let mut roots = rustls::RootCertStore::empty();
    roots.add(ca).unwrap();
    let provider = Arc::new(rustls::crypto::ring::default_provider());
    let client = rustls::ClientConfig::builder_with_provider(provider)
        .with_safe_default_protocol_versions()
        .unwrap()
        .with_root_certificates(roots)
        .with_no_client_auth();
    let tls = Some(Arc::new(client));
    let local: IpAddr = "127.0.0.1".parse().unwrap();
    let url = format!("https://fake.test:{port}/x");
    // fetch flavour: the answer is decoded from gzip; the name fake.test is never resolved (pinned), SNI and Host carry it
    let fetch = Policy {
        pin: Some(local),
        tls: tls.clone(),
        ..Policy::fetch()
    };
    let a = outbound::send("GET", &url, &[], None, &fetch)
        .await
        .unwrap();
    assert_eq!((a.status, a.text().as_str()), (200, r#"{"ok":true}"#));
    // pinnedFetch (node:http): the body stays as sent, as Node's Response over the raw stream
    let pinned = Policy {
        tls: tls.clone(),
        ..Policy::pinned(local)
    };
    let raw = outbound::send("GET", &url, &[], None, &pinned)
        .await
        .unwrap();
    assert_eq!(raw.header("content-encoding"), Some("gzip"));
    assert_ne!(raw.text(), r#"{"ok":true}"#);
    assert_eq!(
        seen.lock().unwrap().clone(),
        vec![("fake.test".to_string(), format!("fake.test:{port}")); 2]
    );
    // the Mozilla roots do not know the private CA; a name the certificate does not carry is refused
    let mozilla = Policy::pinned(local);
    assert!(
        matches!(outbound::send("GET", &url, &[], None, &mozilla).await, Err(OutboundError::Connect(e)) if e.starts_with("tls:"))
    );
    let other = format!("https://other.test:{port}/x");
    assert!(
        matches!(outbound::send("GET", &other, &[], None, &pinned).await, Err(OutboundError::Connect(e)) if e.starts_with("tls:"))
    );
}

#[tokio::test]
async fn timeouts_and_bad_urls() {
    let l = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/slow", l.local_addr().unwrap());
    tokio::spawn(async move {
        let mut held = Vec::new();
        while let Ok((s, _)) = l.accept().await {
            held.push(s); // accepted, never answered
        }
    });
    let head = Policy {
        head: Duration::from_millis(150),
        ..Policy::fetch()
    };
    assert_eq!(
        outbound::send("GET", &url, &[], None, &head)
            .await
            .unwrap_err(),
        OutboundError::Timeout("headers")
    );
    let total = Policy::fetch().within(Duration::from_millis(150));
    assert_eq!(
        outbound::send("POST", &url, &[], Some(b"x".to_vec()), &total)
            .await
            .unwrap_err(),
        OutboundError::Timeout("total")
    );
    assert!(matches!(
        outbound::send("GET", "not a url", &[], None, &Policy::fetch()).await,
        Err(OutboundError::BadUrl(_))
    ));
}

#[test]
fn guard_verdicts_equal_the_fixture() {
    let fx = fixture();
    for (list, private) in [("private", true), ("public", false)] {
        for a in fx["guard"][list].as_array().unwrap() {
            let ip: IpAddr = a.as_str().unwrap().parse().unwrap();
            assert_eq!(outbound::is_private_address(ip), private, "{a}");
        }
    }
}
