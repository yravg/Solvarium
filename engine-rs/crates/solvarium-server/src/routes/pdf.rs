//! Pure-Rust implementation of `POST /api/orgs/:org/reports/pdf` (Integration §4).
//! Validates membership, HTML presence/size (6 MB), and safe download filename in Rust, limits parallel renders to 2 via a
//! semaphore, sanitizes HTML (scripts stripped, strict offline CSP injected), and invokes a local headless Chromium binary
//! directly (zero Node/Playwright subprocesses). Returns 501 `pdf-unavailable` whenever no Chromium binary is available.

use crate::auth::{self, Auth};
use crate::js;
use crate::pipeline::{App, Ctx, Fail, Reply, file_reply};
use regex::Regex;
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::OnceLock;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;
use tokio::process::Command;
use tokio::sync::Semaphore;

const PDF_MAX_HTML: usize = 6 * 1024 * 1024;
const PDF_TIMEOUT_MS: u64 = 28_000;
const MAX_PARALLEL: usize = 2;

static RENDER_SEQ: AtomicU64 = AtomicU64::new(1);

fn slots() -> &'static Semaphore {
    static S: OnceLock<Semaphore> = OnceLock::new();
    S.get_or_init(|| Semaphore::new(MAX_PARALLEL))
}

fn http(status: u16, msg: impl Into<String>) -> Fail {
    Fail::Http {
        status,
        message: msg.into(),
    }
}

/// `safeName(n)` of `server/pdf.mjs`.
pub(crate) fn safe_name(raw: Option<&Value>) -> String {
    static EXT_RE: OnceLock<Option<Regex>> = OnceLock::new();
    static BAD_RE: OnceLock<Option<Regex>> = OnceLock::new();
    let s = match raw.filter(|v| js::truthy(v)) {
        Some(v) => js::string_of(v),
        None => "report".into(),
    };
    let s = EXT_RE
        .get_or_init(|| Regex::new(r"(?i)\.(pdf|html?)$").ok())
        .as_ref()
        .map_or_else(|| s.clone(), |r| r.replace(&s, "").into_owned());
    let s = BAD_RE
        .get_or_init(|| Regex::new(r"[^\w.-]+").ok())
        .as_ref()
        .map_or_else(|| s.clone(), |r| r.replace_all(&s, "-").into_owned());
    let s = s.trim_matches('-');
    let s = js::slice_utf16(s, 80);
    let stem = if s.is_empty() { "report" } else { s.as_str() };
    format!("{stem}.pdf")
}

/// Locate the repository root relative to `SOLVARIUM_ROOT` or current working directory.
pub(crate) fn repo_root() -> PathBuf {
    if let Ok(r) = std::env::var("SOLVARIUM_ROOT")
        && !r.is_empty()
    {
        return PathBuf::from(r);
    }
    let cwd = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    if cwd.join("server/pdf.mjs").exists() {
        return cwd;
    }
    if let Some(p) = cwd.parent()
        && p.join("server/pdf.mjs").exists()
    {
        return p.to_path_buf();
    }
    cwd
}

/// Scan a Playwright browsers cache directory for headless shell or full Chromium binaries (newest revision first).
fn scan_playwright_dir(root: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(root) else {
        return;
    };
    let mut dirs: Vec<(String, PathBuf)> = entries
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            if name.starts_with("chromium_headless_shell-") || name.starts_with("chromium-") {
                Some((name, e.path()))
            } else {
                None
            }
        })
        .collect();
    // Prefer headless shell and newest revision first.
    dirs.sort_by(|a, b| b.0.cmp(&a.0));
    let rels = [
        "chrome-headless-shell-mac-arm64/chrome-headless-shell",
        "chrome-headless-shell-mac-x64/chrome-headless-shell",
        "chrome-headless-shell-linux64/chrome-headless-shell",
        "chrome-linux/headless_shell",
        "chrome-linux/chrome",
        "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
        "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
        "chrome-win/chrome.exe",
    ];
    for (_, dir) in dirs {
        for rel in rels {
            let p = dir.join(rel);
            if p.is_file() {
                out.push(p);
            }
        }
    }
}

fn chromium_candidates() -> Vec<PathBuf> {
    let mut out = Vec::new();
    if let Ok(explicit) = std::env::var("SCHEDMATE_CHROMIUM")
        && !explicit.is_empty()
    {
        let p = PathBuf::from(explicit);
        if p.is_file() {
            out.push(p);
        }
    }
    let mut pw_roots = Vec::new();
    if let Ok(p) = std::env::var("PLAYWRIGHT_BROWSERS_PATH")
        && !p.is_empty()
    {
        pw_roots.push(PathBuf::from(p));
    }
    pw_roots.push(PathBuf::from("/opt/pw-browsers"));
    if let Ok(home) = std::env::var("HOME") {
        let h = PathBuf::from(home);
        pw_roots.push(h.join("Library/Caches/ms-playwright"));
        pw_roots.push(h.join(".cache/ms-playwright"));
    }
    for root in pw_roots {
        let direct = root.join("chromium");
        if direct.is_file() {
            out.push(direct);
        }
        scan_playwright_dir(&root, &mut out);
    }
    for sys in [
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
        "/usr/bin/google-chrome",
    ] {
        let p = PathBuf::from(sys);
        if p.is_file() {
            out.push(p);
        }
    }
    out
}

/// Strip `<script>` blocks and inject a strict offline CSP + optional landscape `@page` rule.
fn sanitize_html(html: &str, landscape: bool) -> String {
    static SCRIPT_RE: OnceLock<Option<Regex>> = OnceLock::new();
    let cleaned = SCRIPT_RE
        .get_or_init(|| Regex::new(r"(?is)<script\b[^>]*>.*?</script>|<script\b[^>]*/?>").ok())
        .as_ref()
        .map_or_else(
            || html.to_string(),
            |r| r.replace_all(html, "").into_owned(),
        );
    let csp = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:;\">";
    let page_css = if landscape {
        "<style>@page { size: landscape; }</style>"
    } else {
        ""
    };
    let inject = format!("{csp}{page_css}");
    if let Some(pos) = cleaned.to_ascii_lowercase().find("<head>") {
        let mut out = String::with_capacity(cleaned.len() + inject.len());
        out.push_str(&cleaned[..pos + 6]);
        out.push_str(&inject);
        out.push_str(&cleaned[pos + 6..]);
        out
    } else {
        format!("<!doctype html><html><head>{inject}</head><body>{cleaned}</body></html>")
    }
}

async fn render_pdf(html: &str, landscape: bool) -> Result<Vec<u8>, Fail> {
    let _permit = slots()
        .acquire()
        .await
        .map_err(|e| Fail::Internal(e.to_string()))?;
    let candidates = chromium_candidates();
    if candidates.is_empty() {
        return Err(pdf_unavailable());
    }
    let seq = RENDER_SEQ.fetch_add(1, Ordering::Relaxed);
    let tmp_dir = std::env::temp_dir().join(format!("solv-pdf-{}-{seq}", std::process::id()));
    std::fs::create_dir_all(&tmp_dir).map_err(|e| Fail::Internal(e.to_string()))?;
    let html_path = tmp_dir.join("report.html");
    let pdf_path = tmp_dir.join("report.pdf");
    let safe_html = sanitize_html(html, landscape);
    if let Err(e) = std::fs::write(&html_path, safe_html.as_bytes()) {
        let _ = std::fs::remove_dir_all(&tmp_dir);
        return Err(Fail::Internal(e.to_string()));
    }
    let file_url = format!("file://{}", html_path.to_string_lossy());
    let pdf_arg = format!("--print-to-pdf={}", pdf_path.to_string_lossy());
    let mut rendered: Option<Vec<u8>> = None;
    for bin in &candidates {
        let mut cmd = Command::new(bin);
        cmd.args([
            "--headless",
            "--disable-gpu",
            "--no-sandbox",
            "--disable-dev-shm-usage",
            "--disable-extensions",
            "--no-pdf-header-footer",
            &pdf_arg,
            &file_url,
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .kill_on_drop(true);
        let run = tokio::time::timeout(Duration::from_millis(PDF_TIMEOUT_MS), cmd.status()).await;
        if let Ok(Ok(status)) = run
            && status.success()
            && let Ok(bytes) = std::fs::read(&pdf_path)
            && bytes.starts_with(b"%PDF-")
        {
            rendered = Some(bytes);
            break;
        }
    }
    let _ = std::fs::remove_dir_all(&tmp_dir);
    rendered.ok_or_else(|| http(500, "The PDF could not be rendered."))
}

fn pdf_unavailable() -> Fail {
    Fail::Refused {
        status: 501,
        body: js::object(vec![
            (
                "error".into(),
                json!("PDF rendering is not available on this server."),
            ),
            ("code".into(), json!("pdf-unavailable")),
        ]),
    }
}

/// `POST /api/orgs/:org/reports/pdf`.
pub(crate) async fn answer(app: &App, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let user = ctx
        .user
        .as_ref()
        .ok_or_else(|| Fail::Internal("signed-in route without a user".into()))?;
    let org = auth::num(m.get(1).map_or("", String::as_str));
    let uid = user.id.clone();
    let role = app
        .db
        .call(move |t| Auth::role_in(t, &uid, &org))
        .await
        .map_err(|e| Fail::Internal(e.to_string()))?;
    if role.is_none() {
        return Err(http(404, "Not found."));
    }
    let html = ctx.body.get("html").and_then(Value::as_str).unwrap_or("");
    if js::trim(html).is_empty() {
        return Err(http(400, "Give the report page as html."));
    }
    if js::utf16_len(html) > PDF_MAX_HTML {
        return Err(http(413, "The report page is too large to render."));
    }
    let landscape = ctx.body.get("landscape").is_some_and(js::truthy);
    let name = safe_name(ctx.body.get("name"));
    let bytes = render_pdf(html, landscape).await?;
    Ok(file_reply(&name, "application/pdf", &bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn safe_name_matches_js() {
        assert_eq!(safe_name(None), "report.pdf");
        assert_eq!(
            safe_name(Some(&json!("Weekly Report.html"))),
            "Weekly-Report.pdf"
        );
        assert_eq!(safe_name(Some(&json!("---"))), "report.pdf");
        assert_eq!(safe_name(Some(&json!("a/b\\c.pdf"))), "a-b-c.pdf");
    }

    #[test]
    fn sanitize_strips_scripts_and_adds_csp() {
        let out = sanitize_html(
            "<html><head></head><body><script>alert(1)</script><p>ok</p></body></html>",
            true,
        );
        assert!(!out.contains("alert(1)"));
        assert!(out.contains("Content-Security-Policy"));
        assert!(out.contains("size: landscape"));
    }
}
