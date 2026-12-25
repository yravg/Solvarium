use crate::Document;
use http_body_util::Full;
use hyper::{
    Method, Request, Response, StatusCode,
    body::{Bytes, Incoming},
    header::HeaderMap,
    server::conn::http1,
    service::service_fn,
};
use hyper_util::rt::TokioIo;
use std::{
    convert::Infallible,
    sync::{Arc, Mutex},
    time::Duration,
};
use subtle::ConstantTimeEq;
use tokio::{
    net::TcpListener,
    sync::{Notify, Semaphore},
    time::{sleep, timeout},
};

static ASSETS: &[(&str, &[u8])] = include!(concat!(env!("OUT_DIR"), "/assets.rs"));
const POLICY: &str = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob:; worker-src 'self' blob:; frame-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'";
const FRAME_POLICY: &str = "default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'self'; form-action 'none'; base-uri 'self'";

type Reply = Response<Full<Bytes>>;
struct Session {
    host: String,
    origin: String,
    token: String,
    document: Mutex<Option<Document>>,
    opened: Notify,
}

fn mime(path: &str) -> &'static str {
    match path.rsplit('.').next().unwrap_or_default() {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json",
        "wasm" => "application/wasm",
        "woff2" => "font/woff2",
        "woff" => "font/woff",
        "ttf" => "font/ttf",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "avif" => "image/avif",
        "gif" => "image/gif",
        _ => "application/octet-stream",
    }
}

fn single<'a>(headers: &'a HeaderMap, key: &'static str) -> Option<&'a [u8]> {
    let mut values = headers.get_all(key).iter();
    let first = values.next()?;
    values.next().is_none().then_some(first.as_bytes())
}

fn reply(status: StatusCode, kind: &str, frame: bool) -> hyper::http::response::Builder {
    Response::builder()
        .status(status)
        .header("content-type", kind)
        .header("cache-control", "no-store")
        .header("x-content-type-options", "nosniff")
        .header("referrer-policy", "no-referrer")
        .header("cross-origin-resource-policy", "same-origin")
        .header("cross-origin-opener-policy", "same-origin")
        .header(
            "content-security-policy",
            if frame { FRAME_POLICY } else { POLICY },
        )
}

fn fail(status: StatusCode) -> Reply {
    reply(status, "text/plain", false)
        .body(Full::new(Bytes::new()))
        .unwrap()
}

impl Session {
    fn respond(&self, request: Request<Incoming>) -> Reply {
        let uri = request.uri();
        let h = request.headers();
        let origin_ok = single(h, "origin") == Some(self.origin.as_bytes());
        if uri.authority().is_some()
            || uri.scheme().is_some()
            || single(h, "host") != Some(self.host.as_bytes())
            || (h.contains_key("origin") && !origin_ok)
            || h.contains_key("transfer-encoding")
            || h.contains_key("service-worker")
            || (h.contains_key("content-length") && single(h, "content-length") != Some(b"0"))
        {
            return fail(StatusCode::FORBIDDEN);
        }
        if uri.path() == "/__solv_open" {
            if request.method() != Method::POST || uri.query().is_some() {
                return fail(StatusCode::METHOD_NOT_ALLOWED);
            }
            let key = single(h, "x-solvarium-open").unwrap_or_default();
            if !origin_ok
                || (h.contains_key("sec-fetch-site")
                    && single(h, "sec-fetch-site") != Some(b"same-origin"))
                || !bool::from(key.ct_eq(self.token.as_bytes()))
            {
                return fail(StatusCode::FORBIDDEN);
            }
            let Some(file) = self.document.lock().unwrap().take() else {
                return fail(StatusCode::GONE);
            };
            self.opened.notify_one();
            return reply(StatusCode::OK, "application/octet-stream", false)
                .header("x-solvarium-name", file.name)
                .body(Full::new(file.contents))
                .unwrap();
        }
        if request.method() != Method::GET && request.method() != Method::HEAD {
            return fail(StatusCode::METHOD_NOT_ALLOWED);
        }
        let decoded = percent_encoding::percent_decode_str(uri.path()).decode_utf8_lossy();
        let path = match decoded.as_ref() {
            "/" => "/index.html",
            "/gridcraft/" => "/gridcraft/index.html",
            x => x,
        };
        let Ok(i) = ASSETS.binary_search_by_key(&path, |(k, _)| *k) else {
            return fail(StatusCode::NOT_FOUND);
        };
        let data = ASSETS[i].1;
        let bytes = if request.method() == Method::HEAD {
            Bytes::new()
        } else {
            Bytes::from_static(data)
        };
        reply(StatusCode::OK, mime(path), path.starts_with("/gridcraft/"))
            .header("content-length", data.len())
            .body(Full::new(bytes))
            .unwrap()
    }
}

pub async fn serve(
    socket: TcpListener,
    host: String,
    token: String,
    document: Document,
    unopened: Duration,
    lifetime: Duration,
) {
    let session = Arc::new(Session {
        origin: format!("http://{host}"),
        host,
        token,
        document: Mutex::new(Some(document)),
        opened: Notify::new(),
    });
    let state = session.clone();
    tokio::spawn(async move {
        let slots = Arc::new(Semaphore::new(32));
        loop {
            let permit = slots.clone().acquire_owned().await.unwrap();
            let Ok((stream, addr)) = socket.accept().await else {
                break;
            };
            if !addr.ip().is_loopback() {
                continue;
            }
            let state = state.clone();
            tokio::spawn(async move {
                let _permit = permit;
                let service = service_fn(move |request| {
                    std::future::ready(Ok::<_, Infallible>(state.respond(request)))
                });
                let connection = http1::Builder::new()
                    .max_buf_size(32 * 1024)
                    .serve_connection(TokioIo::new(stream), service);
                let _ = timeout(Duration::from_secs(30), connection).await;
            });
        }
    });
    if timeout(unopened, session.opened.notified()).await.is_ok() {
        sleep(lifetime).await;
    }
}
