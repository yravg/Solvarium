//! Port of `server/pdf.mjs` (Integration §4): `POST /api/orgs/:org/reports/pdf`.
//! Validates membership, HTML presence/size (6 MB), and safe download filename in Rust, limits parallel renders to 2 via a
//! semaphore, and delegates headless Chromium rendering to a short-lived Node Playwright subprocess (JavaScript disabled,
//! network requests aborted) so Chromium never runs inside the Rust server process and 501 `pdf-unavailable` matches Node
//! whenever Playwright or Chromium is absent.

use crate::auth::{self, Auth};
use crate::connectors::unbase64;
use crate::js;
use crate::pipeline::{App, Ctx, Fail, Reply, file_reply};
use regex::Regex;
use serde_json::{Value, json};
use std::process::Stdio;
use std::sync::OnceLock;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;
use tokio::sync::Semaphore;

const PDF_MAX_HTML: usize = 6 * 1024 * 1024;
const MAX_PARALLEL: usize = 2;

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

/// Locate `server/pdf.mjs` relative to `SOLVARIUM_ROOT` or current working directory.
pub(crate) fn repo_root() -> std::path::PathBuf {
    if let Ok(r) = std::env::var("SOLVARIUM_ROOT")
        && !r.is_empty()
    {
        return std::path::PathBuf::from(r);
    }
    let cwd = std::env::current_dir().unwrap_or_else(|_| std::path::PathBuf::from("."));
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

const HELPER_JS: &str = r#"
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
let buf = '';
for await (const c of process.stdin) buf += c;
const { root, html, landscape } = JSON.parse(buf);
const mod = await import(pathToFileURL(join(root, 'server', 'pdf.mjs')).href);
const r = mod.createPdfRenderer({ idleMs: 0 });
try {
  const bytes = await r.render(html, { landscape: !!landscape });
  process.stdout.write(JSON.stringify({ ok: true, b64: Buffer.from(bytes).toString('base64') }));
} catch (e) {
  process.stdout.write(JSON.stringify({ ok: false, code: e && e.code ? String(e.code) : 'render' }));
} finally {
  await r.close().catch(() => {});
}
"#;

async fn render_pdf(html: &str, landscape: bool) -> Result<Vec<u8>, Fail> {
    let _permit = slots()
        .acquire()
        .await
        .map_err(|e| Fail::Internal(e.to_string()))?;
    let root = repo_root();
    let mut child = Command::new("node")
        .args(["--no-warnings", "--input-type=module", "-e", HELPER_JS])
        .current_dir(&root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|_| pdf_unavailable())?;
    let payload = json!({
        "root": root.to_string_lossy(),
        "html": html,
        "landscape": landscape,
    })
    .to_string();
    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(payload.as_bytes()).await;
    }
    let out = child
        .wait_with_output()
        .await
        .map_err(|_| pdf_unavailable())?;
    let parsed: Value = serde_json::from_slice(&out.stdout).unwrap_or(Value::Null);
    if parsed.get("ok") == Some(&Value::Bool(true))
        && let Some(b64) = parsed.get("b64").and_then(Value::as_str)
    {
        return Ok(unbase64(b64));
    }
    if parsed.get("code").and_then(Value::as_str) == Some("pdf-unavailable") {
        return Err(pdf_unavailable());
    }
    Err(http(500, "The PDF could not be rendered."))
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
}
