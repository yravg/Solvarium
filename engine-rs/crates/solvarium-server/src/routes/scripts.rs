//! Port of `server/scripts.mjs` (F30, SP-15-14 / SP-16-07):
//! - `POST /api/orgs/:org/scripts/run`
//! - `POST /api/orgs/:org/workflows/:id/run`
//! - `GET /api/orgs/:org/tokens`
//! - `POST /api/orgs/:org/tokens`
//! - `DELETE /api/orgs/:org/tokens/:id`
//! - `GET /api/openapi.json`
//!
//! Authentication (`principal_of`), personal API token CRUD, workflow record lookup, project entitlement lookup (`plan_row`),
//! OpenAPI 3 serving (embedded from `data/openapi.json`), and audit logging run natively in Rust. Script execution (`hostedRun`)
//! runs in a short-lived Node subprocess against `app/src/workspace/logic/hostedApi.js` for 100% command-session parity.

use crate::account::{E, R};
use crate::auth::{self, Auth, User};
use crate::db::{Row, SqlValue, Tx};
use crate::jsvalue::{self, JsValue};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::{audit, config, crypto, js, migrate};
use serde_json::{Value, json};
use std::process::Stdio;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

const OPENAPI_JSON: &str = include_str!("../../data/openapi.json");

/// The routes of `server/scripts.mjs`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Op {
    /// POST /api/orgs/:org/scripts/run
    Run,
    /// POST /api/orgs/:org/workflows/:id/run
    WorkflowRun,
    /// GET /api/orgs/:org/tokens
    TokensList,
    /// POST /api/orgs/:org/tokens
    TokensCreate,
    /// DELETE /api/orgs/:org/tokens/:id
    TokensRevoke,
    /// GET /api/openapi.json
    OpenApi,
}

fn http(status: u16, msg: impl Into<String>) -> Fail {
    Fail::Http {
        status,
        message: msg.into(),
    }
}

fn ok(body: String) -> Reply {
    Reply {
        status: 200,
        body: Some(body),
        headers: vec![],
    }
}

fn text(s: &str) -> SqlValue {
    SqlValue::Text(s.to_string())
}

/// `RANK`: `{ viewer: 0, planner: 1, admin: 2 }`.
pub(crate) fn rank(role: &str) -> Option<u8> {
    match role {
        "viewer" => Some(0),
        "planner" => Some(1),
        "admin" => Some(2),
        _ => None,
    }
}

/// `roleOf(serverRole)` (`SERVER_ROLE` in `app/src/workspace/logic/access.js`).
pub(crate) fn role_of(server_role: &str) -> Option<&'static str> {
    match server_role {
        "owner" => Some("admin"),
        "editor" => Some("planner"),
        "approver" | "viewer" => Some("viewer"),
        _ => None,
    }
}

/// `effectiveRole(memberRole, tokenRole)`: a personal API token can only lower the member's role.
pub(crate) fn effective_role<'a>(member: &'a str, token: Option<&'a str>) -> &'a str {
    let Some(t) = token.filter(|s| !s.is_empty()) else {
        return member;
    };
    match (rank(t), rank(member)) {
        (Some(tr), Some(mr)) if tr < mr => t,
        _ => member,
    }
}

/// `/^Bearer\s+(\S+)/` on `authorization`.
pub(crate) fn bearer(ctx: &Ctx) -> Option<String> {
    let h = ctx.header("authorization")?;
    let rest = h.strip_prefix("Bearer")?;
    let after = rest.trim_start_matches(js::is_space);
    let token: String = after.chars().take_while(|c| !js::is_space(*c)).collect();
    (after.len() < rest.len() && !token.is_empty()).then_some(token)
}

/// `principalOf(db, auth)(req, org)`: session user (no token role), else owner of a personal API token scoped to `org`.
pub(crate) async fn principal_of(
    app: &App,
    ctx: &Ctx,
    org: &str,
) -> Result<(User, Option<String>), Fail> {
    if let Some(u) = app
        .auth
        .user_for(&app.db, ctx.session.as_deref())
        .await
        .map_err(|e| Fail::Internal(e.to_string()))?
    {
        return Ok((u, None));
    }
    let Some(b) = bearer(ctx) else {
        return Err(http(401, "Sign in first, or send a personal API token."));
    };
    let (h, org_s) = (crypto::sha256_hex(&b), org.to_string());
    app.db
        .call(move |t| -> R<(User, Option<String>)> {
            let Some(tk) = t.get(
                "SELECT * FROM api_tokens WHERE token_hash = ? AND revoked_at IS NULL",
                &[text(&h)],
            )?
            else {
                return Err(E::Http(
                    401,
                    "Sign in first, or send a personal API token.".into(),
                ));
            };
            let acct = tk
                .get("account_id")
                .map_or_else(String::new, |v| JsValue::sql(v).string());
            if acct != org_s {
                return Err(E::Http(404, "Not found.".into()));
            }
            let uid = tk.get("user_id").cloned().unwrap_or(SqlValue::Null);
            let Some(u) = t.get("SELECT * FROM users WHERE id = ?", &[uid])? else {
                return Err(E::Http(401, "The token owner is gone.".into()));
            };
            Ok((User::of(&u), Some(tk.text("role"))))
        })
        .await
        .map_err(Fail::from)
}

fn member_role(t: &Tx<'_>, user: &User, org: &SqlValue) -> R<&'static str> {
    let Some(r) = Auth::role_in(t, &user.id, org)? else {
        return Err(E::Http(404, "Not found.".into()));
    };
    Ok(role_of(&r).unwrap_or(""))
}

fn token_row(r: &Row) -> JsValue {
    let id_val = r.get("id").map_or(JsValue::Num(0.0), |v| {
        JsValue::Num(JsValue::sql(v).number())
    });
    let col = |k: &str| r.get(k).map_or(JsValue::Null, JsValue::sql);
    JsValue::Obj(vec![
        ("id".into(), id_val),
        ("label".into(), col("label")),
        ("role".into(), col("role")),
        ("createdAt".into(), col("created_at")),
        ("revoked".into(), JsValue::Bool(r.truthy("revoked_at"))),
        ("user".into(), col("user_id")),
    ])
}

/// `planRow(db, accountId, planId)` of `server/plans.mjs`.
fn plan_row(t: &Tx<'_>, org: &SqlValue, plan_id: &Value) -> R<Option<Value>> {
    let n = js::number_of(Some(plan_id));
    if !n.is_finite() || n.fract() != 0.0 {
        return Ok(None);
    }
    let id = n as i64;
    let r = t.get(
        "SELECT id, name, archived_at, read_only FROM projects WHERE id = ? AND account_id = ?",
        &[SqlValue::Integer(id), org.clone()],
    )?;
    Ok(r.map(|row| {
        let rid = row
            .get("id")
            .map_or(id, |v| JsValue::sql(v).number() as i64);
        let name = row.text("name");
        json!({
            "id": rid,
            "name": name,
            "archived": row.truthy("archived_at"),
            "readOnly": row.truthy("read_only"),
        })
    }))
}

fn slice_utf16(s: &str, max_units: usize) -> String {
    let units: Vec<u16> = s.encode_utf16().take(max_units).collect();
    String::from_utf16_lossy(&units)
}

struct HostedOutcome {
    status: u16,
    body_text: String,
    exit_str: String,
    statements: Option<Option<JsValue>>,
}

async fn run_hosted_node(
    role: &str,
    project: Option<&Value>,
    body: &Value,
    now_ms: i64,
) -> Result<HostedOutcome, Fail> {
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
const { hostedRun } = await import(pathToFileURL(join(root, 'app', 'src', 'workspace', 'logic', 'hostedApi.js')).href);
let raw = '';
for await (const chunk of process.stdin) raw += chunk;
const req = JSON.parse(raw);
const r = hostedRun({ E, role: req.role, project: req.project, body: req.body, now: () => req.now });
const hasStmts = r.body && r.body.stats !== undefined;
const stmts = r.body && r.body.stats && r.body.stats.statements !== undefined ? r.body.stats.statements : null;
process.stdout.write(JSON.stringify({
  status: r.status,
  bodyText: JSON.stringify(r.body),
  exitStr: r.body && r.body.exit != null ? String(r.body.exit) : '-',
  hasStmts: !!(r.body && r.body.stats && r.body.stats.statements !== undefined) || (hasStmts && r.body.stats === null),
  stmts,
}));
"#;
    let mut child = Command::new(&node_bin)
        .args(["--no-warnings", "--input-type=module", "-e", script])
        .arg(root.as_os_str())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| Fail::Internal(format!("scripts node helper: {e}")))?;

    let payload = serde_json::to_vec(&json!({
        "role": role,
        "project": project,
        "body": body,
        "now": now_ms,
    }))
    .map_err(|e| Fail::Internal(e.to_string()))?;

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
        return Err(Fail::Internal(format!("hostedRun helper failed: {err}")));
    }
    let parsed: Value = serde_json::from_slice(&output.stdout)
        .map_err(|e| Fail::Internal(format!("hostedRun helper JSON: {e}")))?;
    let status = parsed.get("status").and_then(Value::as_u64).unwrap_or(500) as u16;
    let body_text = parsed
        .get("bodyText")
        .and_then(Value::as_str)
        .unwrap_or("{}")
        .to_string();
    let exit_str = parsed
        .get("exitStr")
        .and_then(Value::as_str)
        .unwrap_or("-")
        .to_string();
    let has_stmts = parsed
        .get("hasStmts")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let statements = if has_stmts {
        let jv = parsed
            .get("stmts")
            .and_then(|v| jsvalue::parse(&v.to_string()).ok());
        Some(jv)
    } else {
        None
    };
    Ok(HostedOutcome {
        status,
        body_text,
        exit_str,
        statements,
    })
}

async fn handle_run(
    app: &App,
    ctx: &Ctx,
    org_s: &str,
    workflow: Option<&str>,
) -> Result<Reply, Fail> {
    let (user, token_role) = principal_of(app, ctx, org_s).await?;
    let org_num = auth::num(org_s);
    let user_c = user.clone();
    let org_c = org_num.clone();
    let wf_s = workflow.map(String::from);
    let orig_body = ctx.body.clone();
    let (mine, body, project) = app
        .db
        .call(move |t| -> R<(&'static str, Value, Option<Value>)> {
            let mine = member_role(t, &user_c, &org_c)?;
            let body = if let Some(wf) = wf_s {
                let Some(w) = t.get(
                    "SELECT data FROM records WHERE account_id = ? AND kind = 'setting' AND id = ?",
                    &[org_c.clone(), text(&format!("workflow.{wf}"))],
                )?
                else {
                    return Err(E::Http(404, "Not found.".into()));
                };
                let mut merged: Value =
                    serde_json::from_str(&w.text("data")).map_err(|e| E::Other(e.to_string()))?;
                let dry = orig_body.get("dryRun").is_some_and(js::truthy);
                if let Some(map) = merged.as_object_mut() {
                    map.insert("dryRun".into(), Value::Bool(dry));
                }
                merged
            } else {
                orig_body
            };
            let project = if let Some(p_val) = body.get("project").filter(|v| !v.is_null()) {
                let pid = p_val
                    .as_object()
                    .and_then(|o| o.get("id"))
                    .filter(|v| !v.is_null())
                    .unwrap_or(p_val);
                let Some(p) = plan_row(t, &org_c, pid)? else {
                    return Err(E::Http(404, "Not found.".into()));
                };
                Some(p)
            } else {
                None
            };
            Ok((mine, body, project))
        })
        .await?;

    let role = effective_role(mine, token_role.as_deref()).to_string();
    let now_ms = (app.clock)();
    let outcome = run_hosted_node(&role, project.as_ref(), &body, now_ms).await?;
    let status = outcome.status;

    // Audit row (failure logged, never fails request)
    let tok_suffix = token_role
        .as_deref()
        .filter(|s| !s.is_empty())
        .map_or_else(String::new, |r| format!(" (token {r})"));
    let msg = format!("exit {} HTTP {status}{tok_suffix}", outcome.exit_str);
    let proj_name = project
        .as_ref()
        .and_then(|p| p.get("name"))
        .map(|v| JsValue::Str(js::string_of(v)))
        .unwrap_or(JsValue::Null);
    let subject = workflow
        .map(|w| format!("workflow {w}"))
        .unwrap_or_else(|| "scripts/run".into());
    let dry_run = body.get("dryRun").is_some_and(js::truthy);
    let mut detail_fields = vec![("role".into(), JsValue::Str(role.clone()))];
    if let Some(stmts) = outcome.statements {
        detail_fields.push(("statements".into(), stmts.unwrap_or(JsValue::Null)));
    }
    detail_fields.push(("dryRun".into(), JsValue::Bool(dry_run)));
    let audit_row = JsValue::Obj(vec![
        ("action".into(), JsValue::Str("script".into())),
        ("project".into(), proj_name),
        ("subject".into(), JsValue::Str(subject)),
        (
            "result".into(),
            JsValue::Str(if status == 200 { "ok" } else { "refuse" }.into()),
        ),
        ("message".into(), JsValue::Str(msg)),
        ("detail".into(), JsValue::Obj(detail_fields)),
    ]);
    let at = migrate::iso_from_ms((app.clock)());
    let (u_a, o_a) = (user, org_num);
    let _ = app
        .db
        .call(move |t| -> R<()> {
            if let Err(e) = audit::add_row(t, &u_a, &o_a, &audit_row, &at) {
                eprintln!("{e:?}");
            }
            Ok(())
        })
        .await;

    if status != 200 {
        return Err(Fail::Refused {
            status,
            body: outcome.body_text,
        });
    }
    Ok(ok(outcome.body_text))
}

/// Dispatch all 6 routes of `server/scripts.mjs`.
pub(crate) async fn answer(app: &App, op: Op, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let g = |i: usize| m.get(i).cloned().unwrap_or_default();
    match op {
        Op::OpenApi => Ok(ok(OPENAPI_JSON.trim().to_string())),
        Op::Run => handle_run(app, ctx, &g(1), None).await,
        Op::WorkflowRun => handle_run(app, ctx, &g(1), Some(&g(2))).await,
        Op::TokensList => {
            let user = ctx
                .user
                .clone()
                .ok_or_else(|| http(401, "Sign in first."))?;
            let org = auth::num(&g(1));
            let out = app
                .db
                .call(move |t| -> R<String> {
                    member_role(t, &user, &org)?;
                    let rows = t.all(
                        "SELECT * FROM api_tokens WHERE account_id = ? AND user_id = ? ORDER BY id",
                        &[org.clone(), text(&user.id)],
                    )?;
                    Ok(JsValue::Obj(vec![(
                        "tokens".into(),
                        JsValue::Arr(rows.iter().map(token_row).collect()),
                    )])
                    .stringify())
                })
                .await?;
            Ok(ok(out))
        }
        Op::TokensCreate => {
            let user = ctx
                .user
                .clone()
                .ok_or_else(|| http(401, "Sign in first."))?;
            let org = auth::num(&g(1));
            let body = ctx.body.clone();
            let at = migrate::iso_from_ms((app.clock)());
            let out = app
                .db
                .call(move |t| -> R<String> {
                    let mine = member_role(t, &user, &org)?;
                    let role = body
                        .get("role")
                        .filter(|v| js::truthy(v))
                        .map(js::string_of)
                        .unwrap_or_else(|| mine.to_string());
                    let Some(r_rank) = rank(&role) else {
                        return Err(E::Http(400, "Role must be viewer, planner or admin.".into()));
                    };
                    let m_rank = rank(mine).unwrap_or(0);
                    if r_rank > m_rank {
                        return Err(E::Http(
                            403,
                            format!("A token cannot have a higher role than yours ({mine})."),
                        ));
                    }
                    let label_raw = body
                        .get("label")
                        .filter(|v| js::truthy(v))
                        .map(js::string_of)
                        .unwrap_or_default();
                    let label = slice_utf16(&label_raw, 80);
                    let secret = format!(
                        "smt_{}",
                        crypto::hex(&crypto::random_bytes(24).map_err(|e| E::Other(e.to_string()))?)
                    );
                    let hash = crypto::sha256_hex(&secret);
                    let row = t
                        .get(
                            "INSERT INTO api_tokens (account_id, user_id, label, role, token_hash, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
                            &[org.clone(), text(&user.id), text(&label), text(&role), text(&hash), text(&at)],
                        )?
                        .ok_or_else(|| E::Other("api_tokens RETURNING id empty".into()))?;
                    let id = row.get("id").map_or(0.0, |v| JsValue::sql(v).number());
                    Ok(JsValue::Obj(vec![
                        ("id".into(), JsValue::Num(id)),
                        ("token".into(), JsValue::Str(secret)),
                        ("role".into(), JsValue::Str(role)),
                        (
                            "note".into(),
                            JsValue::Str("Shown once; only its hash is stored.".into()),
                        ),
                    ])
                    .stringify())
                })
                .await?;
            Ok(ok(out))
        }
        Op::TokensRevoke => {
            let user = ctx
                .user
                .clone()
                .ok_or_else(|| http(401, "Sign in first."))?;
            let org = auth::num(&g(1));
            let tid = auth::num(&g(2));
            let at = migrate::iso_from_ms((app.clock)());
            let out = app
                .db
                .call(move |t| -> R<String> {
                    member_role(t, &user, &org)?;
                    let r = t.run(
                        "UPDATE api_tokens SET revoked_at = ? WHERE id = ? AND account_id = ? AND user_id = ? AND revoked_at IS NULL",
                        &[text(&at), tid, org.clone(), text(&user.id)],
                    )?;
                    if r.changes == 0 {
                        return Err(E::Http(404, "Not found.".into()));
                    }
                    Ok(r#"{"revoked":true}"#.into())
                })
                .await?;
            Ok(ok(out))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roles_and_effective_role_match_js() {
        assert_eq!(role_of("owner"), Some("admin"));
        assert_eq!(role_of("editor"), Some("planner"));
        assert_eq!(role_of("approver"), Some("viewer"));
        assert_eq!(role_of("viewer"), Some("viewer"));
        assert_eq!(role_of("stranger"), None);
        assert_eq!(effective_role("admin", None), "admin");
        assert_eq!(effective_role("admin", Some("viewer")), "viewer");
        assert_eq!(effective_role("viewer", Some("admin")), "viewer");
        assert_eq!(effective_role("planner", Some("planner")), "planner");
        assert_eq!(rank("viewer"), Some(0));
        assert_eq!(rank("planner"), Some(1));
        assert_eq!(rank("admin"), Some(2));
        assert_eq!(rank("owner"), None);
    }
}
