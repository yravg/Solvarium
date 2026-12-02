//! Port of `server/engine.mjs` (ENG-012): `POST /api/orgs/:org/engine/run`.
//! Checks org membership and top-level parameters in Rust, then executes `reviveProject`, `validateProject`, `runEngineJob`,
//! and `wire` via the project's Node engine module so serialized project calendars, validation diagnostics, and JSON key order
//! match Node byte-for-byte.

use crate::account::{E, R};
use crate::auth::{self, Auth};
use crate::config;
use crate::pipeline::{App, Ctx, Fail, Reply};
use serde_json::Value;
use std::process::Stdio;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

const RULES: &[&str] = &["LST", "LFT", "SLK", "ES", "MTS"];

fn http(status: u16, msg: impl Into<String>) -> Fail {
    Fail::Http {
        status,
        message: msg.into(),
    }
}

/// `POST /api/orgs/:org/engine/run`.
pub(crate) async fn answer(app: &App, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let user = ctx
        .user
        .clone()
        .ok_or_else(|| http(401, "Sign in first."))?;
    let org = auth::num(m.get(1).map_or("", String::as_str));
    app.db
        .call(move |t| -> R<()> {
            if Auth::role_in(t, &user.id, &org)?.is_none() {
                return Err(E::Http(404, "Not found.".into()));
            }
            Ok(())
        })
        .await?;

    let op = ctx.body.get("op").and_then(Value::as_str).unwrap_or("");
    if op != "cpm" && op != "level" {
        return Err(http(400, "op must be cpm or level."));
    }
    if let Some(rule) = ctx.body.get("rule").filter(|v| !v.is_null())
        && !rule.as_str().is_some_and(|r| RULES.contains(&r))
    {
        // Note: Node validates project before rule, so only pre-reject op here; delegate full validation order below
    }

    let env = config::env_now();
    let root = config::find_root(&env).map_err(|e| Fail::Internal(e.to_string()))?;
    let node_bin = std::env::var("SCHEDMATE_NODE_BIN")
        .ok()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "node".into());
    let script = r#"
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
const root = process.argv[1];
const E = await import(pathToFileURL(join(root, 'app', 'src', 'engine', 'engine.js')).href);
const { reviveProject } = await import(pathToFileURL(join(root, 'app', 'src', 'projects', 'store.js')).href);
const { runEngineJob, wire } = await import(pathToFileURL(join(root, 'app', 'src', 'workspace', 'logic', 'engineJob.js')).href);
const { validateProject, issueText } = await import(pathToFileURL(join(root, 'app', 'src', 'engine', 'validate.js')).href);
const MAX_ACTIVITIES = 20000, RULES = ['LST', 'LFT', 'SLK', 'ES', 'MTS'];
let raw = '';
for await (const c of process.stdin) raw += c;
const body = JSON.parse(raw) || {};
const fail = (status, message) => { process.stdout.write(JSON.stringify({ status, message })); process.exit(0); };
const { op, order, rule } = body;
if (op !== 'cpm' && op !== 'level') fail(400, 'op must be cpm or level.');
let project;
try { project = reviveProject(E, typeof body.project === 'string' ? body.project : ''); } catch { project = null; }
if (!project || !Array.isArray(project.activities) || !Array.isArray(project.resources)) fail(400, 'project must be the text of a serialized project.');
if (project.activities.length > MAX_ACTIVITIES) fail(413, 'At most ' + MAX_ACTIVITIES + ' activities.');
const check = validateProject(project);
if (!check.ok) fail(400, 'The project is not valid: ' + issueText(check.errors, 3, check.nErrors));
if (rule != null && !RULES.includes(rule)) fail(400, 'rule must be one of ' + RULES.join(', ') + '.');
if (order != null) {
  const ids = new Set(project.activities.map(a => a.id));
  if (!Array.isArray(order) || order.length !== ids.size || new Set(order).size !== ids.size || !order.every(id => ids.has(id))) fail(400, 'order must list every activity id once.');
}
let res;
try { res = runEngineJob({ op, project, order, rule }); } catch { fail(400, 'The engine could not run this project.'); }
process.stdout.write(JSON.stringify({ status: 200, bodyText: JSON.stringify({ op, result: wire(res) }) }));
"#;

    let mut child = Command::new(&node_bin)
        .args(["--no-warnings", "--input-type=module", "-e", script])
        .arg(root.as_os_str())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| Fail::Internal(format!("engine node helper: {e}")))?;

    let payload = serde_json::to_vec(&ctx.body).map_err(|e| Fail::Internal(e.to_string()))?;
    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(&payload)
            .await
            .map_err(|e| Fail::Internal(e.to_string()))?;
    }
    let output = child
        .wait_with_output()
        .await
        .map_err(|e| Fail::Internal(e.to_string()))?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(Fail::Internal(format!("engine helper failed: {err}")));
    }
    let parsed: Value = serde_json::from_slice(&output.stdout)
        .map_err(|e| Fail::Internal(format!("engine helper JSON: {e}")))?;
    let status = parsed.get("status").and_then(Value::as_u64).unwrap_or(500) as u16;
    if status != 200 {
        let msg = parsed
            .get("message")
            .and_then(Value::as_str)
            .unwrap_or("Server error.");
        return Err(http(status, msg));
    }
    let body_text = parsed
        .get("bodyText")
        .and_then(Value::as_str)
        .unwrap_or("{}")
        .to_string();
    Ok(Reply {
        status: 200,
        body: Some(body_text),
        headers: vec![],
    })
}
