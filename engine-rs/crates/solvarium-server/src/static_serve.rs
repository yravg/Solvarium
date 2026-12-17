//! Static file server, precompression negotiation, and per-path security/CSP headers
//! matching `deploy/serve.mjs` 100% (RSF-17, RSF-18).

use axum::body::Body;
use axum::http::{HeaderMap, HeaderName, HeaderValue, Method, Response, StatusCode};
use flate2::{Compression, write::GzEncoder};
use jiff::Timestamp;
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::time::UNIX_EPOCH;

/// Standard security headers sent on every static and JSON response.
pub const SECURITY_HEADERS: [(&str, &str); 3] = [
    ("X-Content-Type-Options", "nosniff"),
    ("Referrer-Policy", "same-origin"),
    ("X-Frame-Options", "SAMEORIGIN"),
];

/// Inline viewer script hash from `app/src/workspace/logic/publish.js` (`viewerScript()`).
pub const VIEWER_SCRIPT_HASH: &str = "'sha256-dF66btxlfi40m79iyz0CgbEjAZn+j2tATspsA4VUIPY='";

/// Extension frame page policy (`app/public/x-frame.html`).
pub const FRAME_PAGE_CSP: &str = "default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; frame-ancestors 'self'";

/// GridCraft / PdfCraft frame page policy.
pub const GRIDCRAFT_CSP: &str = "default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; form-action 'none'; base-uri 'self'; frame-ancestors 'self'";

/// Skill sandbox worker policy.
pub const SKILL_WORKER_CSP: &str =
    "default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src 'none'";

/// CadCraft IFC worker policy.
pub const IFC_WORKER_CSP: &str = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self' blob:";

/// Tesseract OCR worker policy.
pub const OCR_WORKER_CSP: &str =
    "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' data:";

/// Public landing page and static docs portal policy (no inline scripts/styles, zero third-party origins).
pub const PUBLIC_SITE_CSP: &str = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'self'; frame-ancestors 'self'";

fn is_valid_csp_hash(raw: &str) -> bool {
    let s = raw
        .strip_prefix('\'')
        .and_then(|t| t.strip_suffix('\''))
        .unwrap_or(raw);
    let Some(rest) = s
        .strip_prefix("sha256-")
        .or_else(|| s.strip_prefix("sha384-"))
        .or_else(|| s.strip_prefix("sha512-"))
    else {
        return false;
    };
    !rest.is_empty()
        && rest
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'+' | b'/' | b'='))
}

/// Page `Content-Security-Policy` matching `deploy/serve.mjs#contentSecurityPolicy`.
pub fn content_security_policy(extra_hashes: &str) -> String {
    let mut hashes = vec![VIEWER_SCRIPT_HASH.to_string()];
    for token in extra_hashes.split_whitespace() {
        if is_valid_csp_hash(token) {
            if token.starts_with('\'') && token.ends_with('\'') {
                hashes.push(token.to_string());
            } else {
                hashes.push(format!("'{token}'"));
            }
        }
    }
    [
        "default-src 'self'".to_string(),
        format!("script-src 'self' 'wasm-unsafe-eval' {}", hashes.join(" ")),
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com".to_string(),
        "font-src 'self' data: https://fonts.gstatic.com".to_string(),
        "img-src 'self' data: blob:".to_string(),
        "connect-src 'self' https: http://localhost:* http://127.0.0.1:*".to_string(),
        "worker-src 'self' blob:".to_string(),
        "frame-src 'self' blob: data:".to_string(),
        "object-src 'none'".to_string(),
        "base-uri 'self'".to_string(),
        "form-action 'self'".to_string(),
        "frame-ancestors 'self'".to_string(),
    ]
    .join("; ")
}

fn is_hashed_worker_asset(url_path: &str, prefix: &str) -> bool {
    let Some(rest) = url_path.strip_prefix(prefix) else {
        return false;
    };
    let Some(hash) = rest.strip_suffix(".js") else {
        return false;
    };
    !hash.is_empty()
        && hash
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

/// Per-path `Content-Security-Policy` matching `deploy/serve.mjs#cspFor`.
pub fn csp_for<'a>(url_path: &str, ext: &str, page_csp: &'a str) -> Option<&'a str> {
    if url_path == "/x-frame.html" {
        return Some(FRAME_PAGE_CSP);
    }
    if matches!(
        url_path,
        "/gridcraft/" | "/gridcraft/index.html" | "/pdfcraft/" | "/pdfcraft/index.html"
    ) {
        return Some(GRIDCRAFT_CSP);
    }
    if is_hashed_worker_asset(url_path, "/assets/skillSandbox.worker-") {
        return Some(SKILL_WORKER_CSP);
    }
    if is_hashed_worker_asset(url_path, "/assets/ifc.worker-") {
        return Some(IFC_WORKER_CSP);
    }
    if url_path == "/ocr/worker.min.js" {
        return Some(OCR_WORKER_CSP);
    }
    if ext == ".html" {
        return Some(page_csp);
    }
    None
}

/// MIME type lookup matching `deploy/serve.mjs#MIME`.
pub fn mime_for_ext(ext: &str) -> &'static str {
    match ext {
        ".html" => "text/html; charset=utf-8",
        ".js" | ".mjs" => "text/javascript; charset=utf-8",
        ".css" => "text/css; charset=utf-8",
        ".json" | ".map" => "application/json; charset=utf-8",
        ".svg" => "image/svg+xml",
        ".png" => "image/png",
        ".jpg" | ".jpeg" => "image/jpeg",
        ".gif" => "image/gif",
        ".webp" => "image/webp",
        ".ico" => "image/x-icon",
        ".woff" => "font/woff",
        ".woff2" => "font/woff2",
        ".ttf" => "font/ttf",
        ".otf" => "font/otf",
        ".wasm" => "application/wasm",
        ".txt" | ".md" | ".sm" | ".xer" => "text/plain; charset=utf-8",
        ".csv" => "text/csv; charset=utf-8",
        ".xml" => "application/xml; charset=utf-8",
        _ => "application/octet-stream",
    }
}

/// Compressible extensions matching `deploy/serve.mjs#COMPRESSIBLE`.
pub fn is_compressible(ext: &str) -> bool {
    matches!(
        ext,
        ".html"
            | ".js"
            | ".mjs"
            | ".css"
            | ".json"
            | ".svg"
            | ".wasm"
            | ".map"
            | ".txt"
            | ".md"
            | ".csv"
            | ".xml"
            | ".sm"
            | ".xer"
            | ".ttf"
            | ".otf"
    )
}

/// Parses `Accept-Encoding` header respecting `q=0` exclusions.
pub fn accepted_encodings(header: &str) -> Vec<String> {
    let mut out = Vec::new();
    for part in header.split(',') {
        let mut iter = part.trim().split(';');
        let Some(name_raw) = iter.next() else {
            continue;
        };
        let name = name_raw.trim().to_ascii_lowercase();
        if name.is_empty() {
            continue;
        }
        let mut rejected = false;
        for param in iter {
            let p = param.trim().to_ascii_lowercase();
            if let Some(qval) = p.strip_prefix("q=")
                && qval.trim().parse::<f64>().ok() == Some(0.0)
            {
                rejected = true;
            }
        }
        if !rejected && !out.iter().any(|e| e == &name) {
            out.push(name);
        }
    }
    out
}

/// Hashed `/assets/*` files are cached immutably for 1 year; everything else revalidates.
pub fn cache_control_for(pathname: &str) -> &'static str {
    if pathname.starts_with("/assets/") {
        "public, max-age=31536000, immutable"
    } else {
        "no-cache"
    }
}

fn percent_decode_utf8(input: &str) -> Option<String> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            if i + 2 >= bytes.len() {
                return None;
            }
            let hi = (bytes[i + 1] as char).to_digit(16)?;
            let lo = (bytes[i + 2] as char).to_digit(16)?;
            out.push(((hi << 4) | lo) as u8);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

/// Resolves a URL path safely inside `root`, rejecting traversal, NUL bytes, and invalid escapes.
pub fn safe_join(root: &Path, pathname: &str) -> Option<PathBuf> {
    let decoded = percent_decode_utf8(pathname)?;
    if decoded.contains('\0') {
        return None;
    }
    let mut parts: Vec<&str> = Vec::new();
    for seg in decoded.split(['/', '\\']) {
        match seg {
            "" | "." => {}
            ".." => {
                parts.pop()?;
            }
            s => parts.push(s),
        }
    }
    let mut full = root.to_path_buf();
    for part in parts {
        full.push(part);
    }
    if full == root || full.starts_with(root) {
        for comp in full.strip_prefix(root).ok()?.components() {
            if !matches!(comp, Component::Normal(_)) {
                return None;
            }
        }
        Some(full)
    } else {
        None
    }
}

fn extension_lower(p: &Path) -> String {
    p.extension()
        .and_then(|e| e.to_str())
        .map(|e| format!(".{}", e.to_ascii_lowercase()))
        .unwrap_or_default()
}

fn has_pathname_ext(pathname: &str) -> bool {
    let last = pathname.rsplit('/').next().unwrap_or("");
    if let Some(dot) = last.rfind('.') {
        dot > 0 && dot + 1 < last.len()
    } else {
        false
    }
}

fn mtime_ms(meta: &std::fs::Metadata) -> u128 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

/// Formats epoch milliseconds as an HTTP-date (`Wdy, DD Mon YYYY HH:MM:SS GMT`).
pub fn format_http_date(ms: u128) -> String {
    let secs = i64::try_from(ms / 1000).unwrap_or(0);
    let ts = Timestamp::from_second(secs).unwrap_or(Timestamp::UNIX_EPOCH);
    ts.strftime("%a, %d %b %Y %H:%M:%S GMT").to_string()
}

fn apply_security_headers(headers: &mut HeaderMap) {
    for (k, v) in SECURITY_HEADERS {
        if let (Ok(name), Ok(val)) = (
            HeaderName::from_bytes(k.as_bytes()),
            HeaderValue::from_str(v),
        ) {
            headers.insert(name, val);
        }
    }
}

/// Builds a JSON response with `no-store` and `SECURITY_HEADERS`.
pub fn json_response(status: StatusCode, body: &serde_json::Value) -> Response<Body> {
    let text = serde_json::to_string(body).unwrap_or_else(|_| "{}".to_string());
    let mut res = Response::new(Body::from(text));
    *res.status_mut() = status;
    let h = res.headers_mut();
    h.insert(
        HeaderName::from_static("content-type"),
        HeaderValue::from_static("application/json; charset=utf-8"),
    );
    h.insert(
        HeaderName::from_static("cache-control"),
        HeaderValue::from_static("no-store"),
    );
    apply_security_headers(h);
    res
}

fn plain_response(status: StatusCode, msg: &'static str, with_sec: bool) -> Response<Body> {
    let mut res = Response::new(Body::from(msg));
    *res.status_mut() = status;
    let h = res.headers_mut();
    h.insert(
        HeaderName::from_static("content-type"),
        HeaderValue::from_static("text/plain"),
    );
    if with_sec {
        apply_security_headers(h);
    }
    res
}

fn stat_file(p: &Path) -> Option<std::fs::Metadata> {
    std::fs::metadata(p).ok().filter(|m| m.is_file())
}

/// Serves the public landing page HTML at `/_landing` (for Caddy root rewrite) with `/site/` asset prefixes.
pub fn serve_landing_html(
    site_dir: &Path,
    method: &Method,
    req_headers: &HeaderMap,
) -> Response<Body> {
    if method != Method::GET && method != Method::HEAD {
        let mut res = Response::new(Body::empty());
        *res.status_mut() = StatusCode::METHOD_NOT_ALLOWED;
        res.headers_mut().insert(
            HeaderName::from_static("allow"),
            HeaderValue::from_static("GET, HEAD"),
        );
        return res;
    }
    let file = site_dir.join("index.html");
    let Ok(raw) = std::fs::read_to_string(&file) else {
        return plain_response(StatusCode::NOT_FOUND, "not found", true);
    };
    let rewritten = raw
        .replace("href=\"assets/", "href=\"/site/assets/")
        .replace("src=\"assets/", "src=\"/site/assets/")
        .replace("content=\"assets/", "content=\"/site/assets/")
        .replace("href=\"privacy.html\"", "href=\"/site/privacy.html\"");
    let raw_bytes = rewritten.into_bytes();
    let accept_raw = req_headers
        .get("accept-encoding")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let accept = accepted_encodings(accept_raw);
    let use_gzip = accept.iter().any(|a| a == "gzip");
    let payload = if use_gzip {
        let mut gz = GzEncoder::new(Vec::new(), Compression::new(5));
        if gz.write_all(&raw_bytes).is_err() {
            return plain_response(StatusCode::INTERNAL_SERVER_ERROR, "server error", true);
        }
        match gz.finish() {
            Ok(v) => v,
            Err(_) => {
                return plain_response(StatusCode::INTERNAL_SERVER_ERROR, "server error", true);
            }
        }
    } else {
        raw_bytes
    };
    let len = payload.len();
    let mut res = if method == Method::HEAD {
        Response::new(Body::empty())
    } else {
        Response::new(Body::from(payload))
    };
    *res.status_mut() = StatusCode::OK;
    let h = res.headers_mut();
    h.insert(
        HeaderName::from_static("content-type"),
        HeaderValue::from_static("text/html; charset=utf-8"),
    );
    h.insert(
        HeaderName::from_static("cache-control"),
        HeaderValue::from_static("no-cache"),
    );
    apply_security_headers(h);
    h.insert(
        HeaderName::from_static("content-security-policy"),
        HeaderValue::from_static(PUBLIC_SITE_CSP),
    );
    h.insert(
        HeaderName::from_static("vary"),
        HeaderValue::from_static("Accept-Encoding"),
    );
    if use_gzip {
        h.insert(
            HeaderName::from_static("content-encoding"),
            HeaderValue::from_static("gzip"),
        );
    }
    if let Ok(v) = HeaderValue::from_str(&len.to_string()) {
        h.insert(HeaderName::from_static("content-length"), v);
    }
    res
}

/// Serves a static file from a sub-mounted directory (`/site/*`, `/docs/*`) without SPA fallback.
pub fn serve_mounted_dir(
    root: &Path,
    method: &Method,
    sub_path: &str,
    req_headers: &HeaderMap,
) -> Response<Body> {
    if method != Method::GET && method != Method::HEAD {
        let mut res = Response::new(Body::empty());
        *res.status_mut() = StatusCode::METHOD_NOT_ALLOWED;
        res.headers_mut().insert(
            HeaderName::from_static("allow"),
            HeaderValue::from_static("GET, HEAD"),
        );
        return res;
    }
    let rel = if sub_path.is_empty() || sub_path == "/" {
        "/index.html"
    } else {
        sub_path
    };
    let Some(mut file) = safe_join(root, rel) else {
        return plain_response(StatusCode::BAD_REQUEST, "bad path", false);
    };
    let mut st = stat_file(&file);
    if st.is_none() && rel.ends_with('/') {
        file = file.join("index.html");
        st = stat_file(&file);
    }
    if st.is_none() && file.is_dir() {
        file = file.join("index.html");
        st = stat_file(&file);
    }
    if st.is_none() {
        return plain_response(StatusCode::NOT_FOUND, "not found", true);
    }
    serve_static(root, method, rel, req_headers, PUBLIC_SITE_CSP)
}

/// Serves a static file from `root` matching `deploy/serve.mjs#serveStatic`.
pub fn serve_static(
    root: &Path,
    method: &Method,
    pathname: &str,
    req_headers: &HeaderMap,
    page_csp: &str,
) -> Response<Body> {
    if method != Method::GET && method != Method::HEAD {
        let mut res = Response::new(Body::empty());
        *res.status_mut() = StatusCode::METHOD_NOT_ALLOWED;
        res.headers_mut().insert(
            HeaderName::from_static("allow"),
            HeaderValue::from_static("GET, HEAD"),
        );
        return res;
    }

    let Some(mut file) = safe_join(root, pathname) else {
        return plain_response(StatusCode::BAD_REQUEST, "bad path", false);
    };

    let mut st = stat_file(&file);
    if st.is_none() && pathname.ends_with('/') {
        file = file.join("index.html");
        st = stat_file(&file);
    }
    let mut url_path = pathname.to_string();
    if st.is_none() {
        if has_pathname_ext(pathname) {
            return plain_response(StatusCode::NOT_FOUND, "not found", true);
        }
        file = root.join("index.html");
        st = stat_file(&file);
        url_path = "/index.html".to_string();
    }
    let Some(orig_st) = st else {
        return plain_response(StatusCode::NOT_FOUND, "not found", true);
    };

    let ext = extension_lower(&file);
    let content_type = mime_for_ext(&ext);
    let orig_size = orig_st.len();
    let orig_mtime = mtime_ms(&orig_st);

    let mut src = file.clone();
    let mut out_mtime = orig_mtime;
    let mut enc: Option<&'static str> = None;
    let mut on_the_fly_gzip = false;
    let mut vary_accept = false;

    if is_compressible(&ext) && orig_size > 256 {
        vary_accept = true;
        let accept_raw = req_headers
            .get("accept-encoding")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        let accept = accepted_encodings(accept_raw);
        for (name, suffix) in [("br", ".br"), ("gzip", ".gz")] {
            if enc.is_none() && accept.iter().any(|a| a == name) {
                let mut candidate = file.as_os_str().to_os_string();
                candidate.push(suffix);
                let cand_path = PathBuf::from(candidate);
                if let Some(pre) = stat_file(&cand_path)
                    && pre.len() < orig_size
                {
                    src = cand_path;
                    out_mtime = mtime_ms(&pre);
                    enc = Some(name);
                }
            }
        }
        if enc.is_none() && accept.iter().any(|a| a == "gzip") {
            enc = Some("gzip");
            on_the_fly_gzip = true;
        }
    }

    let etag = match enc {
        Some(e) => format!("W/\"{orig_size:x}-{orig_mtime:x}-{e}\""),
        None => format!("W/\"{orig_size:x}-{orig_mtime:x}\""),
    };
    let last_modified = format_http_date(out_mtime);

    let build_headers = |h: &mut HeaderMap| {
        if let Ok(v) = HeaderValue::from_str(content_type) {
            h.insert(HeaderName::from_static("content-type"), v);
        }
        h.insert(
            HeaderName::from_static("cache-control"),
            HeaderValue::from_static(cache_control_for(&url_path)),
        );
        apply_security_headers(h);
        if let Some(csp) = csp_for(&url_path, &ext, page_csp)
            && let Ok(v) = HeaderValue::from_str(csp)
        {
            h.insert(HeaderName::from_static("content-security-policy"), v);
        }
        if vary_accept {
            h.insert(
                HeaderName::from_static("vary"),
                HeaderValue::from_static("Accept-Encoding"),
            );
        }
        if let Some(e) = enc {
            h.insert(
                HeaderName::from_static("content-encoding"),
                HeaderValue::from_static(e),
            );
        }
        if let Ok(v) = HeaderValue::from_str(&etag) {
            h.insert(HeaderName::from_static("etag"), v);
        }
        if let Ok(v) = HeaderValue::from_str(&last_modified) {
            h.insert(HeaderName::from_static("last-modified"), v);
        }
    };

    if let Some(inm) = req_headers
        .get("if-none-match")
        .and_then(|v| v.to_str().ok())
        && inm.split(',').any(|t| t.trim() == etag)
    {
        let mut res = Response::new(Body::empty());
        *res.status_mut() = StatusCode::NOT_MODIFIED;
        build_headers(res.headers_mut());
        return res;
    }

    if method == Method::HEAD {
        let mut res = Response::new(Body::empty());
        *res.status_mut() = StatusCode::OK;
        build_headers(res.headers_mut());
        if !on_the_fly_gzip
            && let Some(meta) = stat_file(&src)
            && let Ok(v) = HeaderValue::from_str(&meta.len().to_string())
        {
            res.headers_mut()
                .insert(HeaderName::from_static("content-length"), v);
        }
        return res;
    }

    let Ok(raw_bytes) = std::fs::read(&src) else {
        return plain_response(StatusCode::INTERNAL_SERVER_ERROR, "server error", true);
    };
    let payload = if on_the_fly_gzip {
        let mut gz = GzEncoder::new(Vec::new(), Compression::new(5));
        if gz.write_all(&raw_bytes).is_err() {
            return plain_response(StatusCode::INTERNAL_SERVER_ERROR, "server error", true);
        }
        match gz.finish() {
            Ok(v) => v,
            Err(_) => {
                return plain_response(StatusCode::INTERNAL_SERVER_ERROR, "server error", true);
            }
        }
    } else {
        raw_bytes
    };

    let len = payload.len();
    let mut res = Response::new(Body::from(payload));
    *res.status_mut() = StatusCode::OK;
    build_headers(res.headers_mut());
    if let Ok(v) = HeaderValue::from_str(&len.to_string()) {
        res.headers_mut()
            .insert(HeaderName::from_static("content-length"), v);
    }
    res
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn csp_includes_wasm_unsafe_eval_and_excludes_unsafe_eval_inline() {
        let csp = content_security_policy("");
        let script = csp
            .split(';')
            .map(str::trim)
            .find(|d| d.starts_with("script-src "))
            .unwrap_or("");
        assert!(script.contains("'self'"));
        assert!(script.contains("'wasm-unsafe-eval'"));
        assert!(script.contains(VIEWER_SCRIPT_HASH));
        assert!(!script.contains("'unsafe-eval'"));
        assert!(!script.contains("'unsafe-inline'"));
        assert!(!FRAME_PAGE_CSP.contains("'wasm-unsafe-eval'"));
    }

    #[test]
    fn per_path_csp_matches_serve_mjs() {
        let page = content_security_policy("");
        assert_eq!(
            csp_for("/x-frame.html", ".html", &page),
            Some(FRAME_PAGE_CSP)
        );
        assert_eq!(
            csp_for("/gridcraft/index.html", ".html", &page),
            Some(GRIDCRAFT_CSP)
        );
        assert_eq!(
            csp_for("/assets/skillSandbox.worker-Ab12_c.js", ".js", &page),
            Some(SKILL_WORKER_CSP)
        );
        assert_eq!(
            csp_for("/assets/ifc.worker-Xy99.js", ".js", &page),
            Some(IFC_WORKER_CSP)
        );
        assert_eq!(
            csp_for("/ocr/worker.min.js", ".js", &page),
            Some(OCR_WORKER_CSP)
        );
        assert_eq!(csp_for("/index.html", ".html", &page), Some(page.as_str()));
        assert_eq!(csp_for("/assets/app-123.js", ".js", &page), None);
    }

    #[test]
    fn safe_join_blocks_traversal_and_nul() {
        let root = Path::new("/tmp/solvarium-root");
        assert!(safe_join(root, "/../etc/passwd").is_none());
        assert!(safe_join(root, "/%2e%2e/secret").is_none());
        assert!(safe_join(root, "/a%00b.html").is_none());
        assert_eq!(
            safe_join(root, "/assets/main.js"),
            Some(root.join("assets").join("main.js"))
        );
    }

    #[test]
    fn accepted_encodings_respects_q_zero() {
        let encs = accepted_encodings("gzip;q=1.0, br;q=0, deflate;q=0.5");
        assert!(encs.contains(&"gzip".to_string()));
        assert!(!encs.contains(&"br".to_string()));
        assert!(encs.contains(&"deflate".to_string()));
    }

    #[test]
    fn landing_html_rewrites_site_assets_and_sets_strict_csp() {
        let tmp = std::env::temp_dir().join(format!("solv-landing-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(tmp.join("assets")).unwrap();
        std::fs::write(
            tmp.join("index.html"),
            r#"<link rel="stylesheet" href="assets/site.css"><img src="assets/og.png"><a href="privacy.html">P</a>"#,
        )
        .unwrap();
        std::fs::write(tmp.join("assets").join("site.css"), "body{}").unwrap();

        let headers = HeaderMap::new();
        let res = serve_landing_html(&tmp, &Method::GET, &headers);
        assert_eq!(res.status(), StatusCode::OK);
        assert_eq!(
            res.headers()
                .get("content-security-policy")
                .and_then(|v| v.to_str().ok()),
            Some(PUBLIC_SITE_CSP)
        );
        let miss = serve_mounted_dir(&tmp, &Method::GET, "/nope.html", &headers);
        assert_eq!(miss.status(), StatusCode::NOT_FOUND);
        let css = serve_mounted_dir(&tmp, &Method::GET, "/assets/site.css", &headers);
        assert_eq!(css.status(), StatusCode::OK);
        let _ = std::fs::remove_dir_all(&tmp);
    }
}
