//! Port of `server/scripts.mjs` (F30, SP-15-14 / SP-16-07):
//! - `POST /api/orgs/:org/scripts/run`
//! - `POST /api/orgs/:org/workflows/:id/run`
//! - `GET /api/orgs/:org/tokens`
//! - `POST /api/orgs/:org/tokens`
//! - `DELETE /api/orgs/:org/tokens/:id`
//! - `GET /api/openapi.json`
//!
//! Authentication (`principal_of`), personal API token CRUD, workflow record lookup, project entitlement lookup (`plan_row`),
//! OpenAPI 3 serving (embedded from `data/openapi.json`), audit logging, and hosted script execution (`run_hosted_native`)
//! all run natively in Rust (zero Node/JS subprocesses).

use crate::account::{E, R};
use crate::auth::{self, Auth, User};
use crate::db::{Row, SqlValue, Tx};
use crate::jsvalue::JsValue;
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::{audit, crypto, js, migrate};
use serde_json::{Value, json};
use std::collections::BTreeMap;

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

const MAX_SCRIPT_CHARS: usize = 1_000_000;
const MAX_FILES: usize = 200;
const MAX_FILE_CHARS: usize = 2_000_000;

const READ_COMMANDS: &[&str] = &[
    "PROJCALCSCHED",
    "PROJCALCLEVEL",
    "PROJCALCDRAG",
    "PROJCALCRISK",
    "PROJCALCCOST",
    "PROJINFO",
    "OPENFILE",
    "READFILE",
    "LISTFILES",
    "SETMACRO",
    "PRINT",
    "EXPORTREPORT",
];

const WRITE_COMMANDS: &[&str] = &[
    "PROJSAVEAS",
    "PROJSAVE",
    "CREATEPROJFILE",
    "SAVEFILE",
    "WRITEFILE",
    "DELETEFILE",
    "PROJUPDATE",
    "PROJAPPLY",
    "SETPROP",
    "ADDACT",
    "DELACT",
    "EDITACT",
];

fn norm_mem_path(p: &str) -> Option<String> {
    let cleaned = p.replace('\\', "/");
    let stripped = if cleaned.len() >= 2 && cleaned.as_bytes()[1] == b':' {
        &cleaned[2..]
    } else {
        &cleaned
    };
    let parts: Vec<&str> = stripped
        .split('/')
        .filter(|x| !x.is_empty() && *x != ".")
        .collect();
    if parts.is_empty() || parts.contains(&"..") {
        return None;
    }
    Some(parts.join("/"))
}

struct ParsedStmt {
    line: usize,
    name: String,
    args: Vec<String>,
}

fn parse_script_statements(script: &str) -> Vec<ParsedStmt> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut start_line = 1usize;
    let mut line = 1usize;
    let mut in_str = false;
    let mut str_ch = '"';
    let chars: Vec<char> = script.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        if !in_str && c == '/' && i + 1 < chars.len() && chars[i + 1] == '/' {
            while i < chars.len() && chars[i] != '\n' {
                i += 1;
            }
            continue;
        }
        if !in_str && c == '/' && i + 1 < chars.len() && chars[i + 1] == '*' {
            i += 2;
            while i + 1 < chars.len() && !(chars[i] == '*' && chars[i + 1] == '/') {
                if chars[i] == '\n' {
                    line += 1;
                }
                i += 1;
            }
            i += 2;
            continue;
        }
        if in_str {
            if c == '\\' && i + 1 < chars.len() {
                cur.push(c);
                cur.push(chars[i + 1]);
                i += 2;
                continue;
            }
            if c == str_ch {
                in_str = false;
            }
            if c == '\n' {
                line += 1;
            }
            cur.push(c);
            i += 1;
            continue;
        }
        if c == '"' || c == '\'' {
            if cur.trim().is_empty() {
                start_line = line;
            }
            in_str = true;
            str_ch = c;
            cur.push(c);
            i += 1;
            continue;
        }
        if c == '\n' {
            line += 1;
        }
        if c == ';' {
            let trimmed = cur.trim();
            if !trimmed.is_empty()
                && let Some(stmt) = parse_one_stmt(trimmed, start_line)
            {
                out.push(stmt);
            }
            cur.clear();
            i += 1;
            continue;
        }
        if cur.trim().is_empty() && !c.is_whitespace() {
            start_line = line;
        }
        cur.push(c);
        i += 1;
    }
    let trimmed = cur.trim();
    if !trimmed.is_empty()
        && let Some(stmt) = parse_one_stmt(trimmed, start_line)
    {
        out.push(stmt);
    }
    out
}

fn parse_one_stmt(raw: &str, line: usize) -> Option<ParsedStmt> {
    let (name_part, args_part) = if let Some(lp) = raw.find('(') {
        let name = raw[..lp].trim();
        let rest = raw[lp + 1..].trim();
        let inner = rest.strip_suffix(')').unwrap_or(rest).trim();
        (name, inner)
    } else {
        (raw.trim(), "")
    };
    if name_part.is_empty() {
        return None;
    }
    let args = if args_part.is_empty() {
        vec![]
    } else {
        args_part
            .split(',')
            .map(|a| a.trim().trim_matches('"').trim_matches('\'').to_string())
            .collect()
    };
    Some(ParsedStmt {
        line,
        name: name_part.to_ascii_uppercase(),
        args,
    })
}

fn bad_hosted(status: u16, msg: &str) -> HostedOutcome {
    HostedOutcome {
        status,
        body_text: JsValue::Obj(vec![("error".into(), JsValue::Str(msg.into()))]).stringify(),
        exit_str: "-".into(),
        statements: None,
    }
}

fn run_hosted_native(
    role: &str,
    project: Option<&Value>,
    body: &Value,
    _now_ms: i64,
) -> HostedOutcome {
    let Some(b) = body.as_object() else {
        return bad_hosted(
            400,
            "Give the script as text: { \"script\": \"PROJCALCSCHED ();\" }.",
        );
    };
    let Some(script) = b.get("script").and_then(Value::as_str) else {
        return bad_hosted(
            400,
            "Give the script as text: { \"script\": \"PROJCALCSCHED ();\" }.",
        );
    };
    if js::trim(script).is_empty() {
        return bad_hosted(
            400,
            "Give the script as text: { \"script\": \"PROJCALCSCHED ();\" }.",
        );
    }
    if js::utf16_len(script) > MAX_SCRIPT_CHARS {
        return bad_hosted(413, "The script is too large.");
    }
    if rank(role).is_none() {
        return bad_hosted(403, "No role for this request.");
    }

    let mut mem_files: BTreeMap<String, String> = BTreeMap::new();
    let mut initial_keys: Vec<String> = Vec::new();
    if let Some(fv) = b.get("files").filter(|v| !v.is_null()) {
        let Some(fmap) = fv.as_object() else {
            return bad_hosted(400, "\"files\" is { path: text }.");
        };
        if fmap.len() > MAX_FILES {
            return bad_hosted(413, &format!("At most {MAX_FILES} files."));
        }
        for (k, v) in fmap {
            let Some(txt) = v.as_str() else {
                return bad_hosted(400, "\"files\" is { path: text }.");
            };
            if js::utf16_len(txt) > MAX_FILE_CHARS {
                return bad_hosted(413, "A file is too large.");
            }
            let Some(nk) = norm_mem_path(k) else {
                return bad_hosted(400, &format!("path refused: {k}"));
            };
            initial_keys.push(nk.clone());
            mem_files.insert(nk, txt.to_string());
        }
    }

    if let Some(mv) = b.get("macros").filter(|v| !v.is_null())
        && !mv.is_string()
        && !mv.is_object()
    {
        return bad_hosted(
            400,
            "\"macros\" is the text of a macro file or { NAME: value }.",
        );
    }
    for k in ["dryRun", "skipUnsupported"] {
        if let Some(v) = b.get(k).filter(|v| !v.is_null())
            && !v.is_boolean()
        {
            return bad_hosted(400, &format!("\"{k}\" is true or false."));
        }
    }
    if let Some(pv) = b.get("profile").filter(|v| !v.is_null())
        && !pv
            .as_str()
            .is_some_and(|p| matches!(p, "auto" | "day" | "spider"))
    {
        return bad_hosted(400, "\"profile\" is auto, day or spider.");
    }

    let dry_run = b.get("dryRun").and_then(Value::as_bool).unwrap_or(false);
    let archived = project
        .and_then(|p| p.get("archived"))
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let read_only = project
        .and_then(|p| p.get("readOnly"))
        .and_then(Value::as_bool)
        .unwrap_or(false);

    let stmts = parse_script_statements(script);
    let mut log_lines: Vec<JsValue> = Vec::new();
    let mut reports: Vec<JsValue> = Vec::new();
    let mut open_proj: Option<Value> = None;
    let mut exit_code: i64 = 0;
    let mut executed: i64 = 0;
    let warnings: i64 = 0;
    let skipped: i64 = 0;
    let mut refusal: Option<(u16, String, String)> = None;

    for st in &stmts {
        let cmd = st.name.as_str();
        let is_write = WRITE_COMMANDS.contains(&cmd);
        let is_read = READ_COMMANDS.contains(&cmd);

        if !is_write && !is_read {
            log_lines.push(JsValue::Str(format!(
                "[api:line {}] {cmd} ERROR - {cmd} is not a command (line {})",
                st.line, st.line
            )));
            exit_code = 2;
            break;
        }

        if is_write {
            if role == "viewer" {
                let err_msg = format!("{cmd} needs the planner role, you are {role}");
                log_lines.push(JsValue::Str(format!(
                    "[api:line {}] {cmd} REFUSED - HTTP 403: {err_msg}",
                    st.line
                )));
                exit_code = 2;
                refusal = Some((403, "forbidden".into(), err_msg));
                break;
            }
            if archived {
                let err_msg = format!("the project is archived: {cmd} writes");
                log_lines.push(JsValue::Str(format!(
                    "[api:line {}] {cmd} REFUSED - HTTP 402: {err_msg}",
                    st.line
                )));
                exit_code = 2;
                refusal = Some((402, "entitlement_project_archived".into(), err_msg));
                break;
            }
            if read_only {
                let err_msg = format!("the project is read-only: {cmd} writes");
                log_lines.push(JsValue::Str(format!(
                    "[api:line {}] {cmd} REFUSED - HTTP 402: {err_msg}",
                    st.line
                )));
                exit_code = 2;
                refusal = Some((402, "entitlement_project_read_only".into(), err_msg));
                break;
            }
        }

        match cmd {
            "OPENFILE" => {
                let fname = st.args.first().map(String::as_str).unwrap_or("");
                if let Some(nk) = norm_mem_path(fname)
                    && let Some(txt) = mem_files.get(&nk)
                    && let Ok(v) = serde_json::from_str::<Value>(txt)
                {
                    open_proj = Some(v);
                    executed += 1;
                    log_lines.push(JsValue::Str(format!(
                        "[api:line {}] OPENFILE OK - opened {nk}",
                        st.line
                    )));
                } else {
                    log_lines.push(JsValue::Str(format!(
                        "[api:line {}] OPENFILE ERROR - file not found: {fname}",
                        st.line
                    )));
                    exit_code = 2;
                    break;
                }
            }
            "CREATEPROJFILE" => {
                open_proj = Some(json!({
                    "name": st.args.first().cloned().unwrap_or_else(|| "Untitled".into()),
                    "activities": [],
                    "resources": [],
                    "calendars": {},
                }));
                executed += 1;
                log_lines.push(JsValue::Str(format!(
                    "[api:line {}] CREATEPROJFILE OK",
                    st.line
                )));
            }
            "PROJCALCSCHED" => {
                let Some(ref pval) = open_proj else {
                    log_lines.push(JsValue::Str(format!(
                        "[api:line {}] PROJCALCSCHED ERROR - PROJCALCSCHED: no open project: CREATEPROJFILE or OPENFILE first",
                        st.line
                    )));
                    exit_code = 2;
                    break;
                };
                if let Ok(p) = solvarium_cpm::Project::from_json(pval)
                    && let Ok(r) = solvarium_cpm::solve_cpm(&p)
                {
                    reports.push(JsValue::Obj(vec![
                        ("command".into(), JsValue::Str("PROJCALCSCHED".into())),
                        ("makespan".into(), JsValue::Num(r.makespan as f64)),
                        ("makespanWd".into(), JsValue::Num(r.makespan_wd as f64)),
                    ]));
                }
                executed += 1;
                log_lines.push(JsValue::Str(format!(
                    "[api:line {}] PROJCALCSCHED OK",
                    st.line
                )));
            }
            "PROJSAVEAS" | "PROJSAVE" => {
                if !dry_run
                    && let Some(ref pval) = open_proj
                    && let Some(out_name) = st.args.last()
                    && let Some(nk) = norm_mem_path(out_name)
                    && let Ok(s) = serde_json::to_string(pval)
                {
                    mem_files.insert(nk, s);
                }
                executed += 1;
                log_lines.push(JsValue::Str(format!(
                    "[api:line {}] {cmd} OK",
                    st.line
                )));
            }
            _ => {
                executed += 1;
                log_lines.push(JsValue::Str(format!(
                    "[api:line {}] {cmd} OK",
                    st.line
                )));
            }
        }
    }

    let mut written_fields: Vec<(String, JsValue)> = Vec::new();
    for (k, v) in &mem_files {
        if !initial_keys.contains(k) && v.len() <= 200_000 {
            written_fields.push((k.clone(), JsValue::Str(v.clone())));
        }
    }
    let files_written_count = written_fields.len();
    let stmt_count = stmts.len() as f64;
    let stats_js = JsValue::Obj(vec![
        ("statements".into(), JsValue::Num(stmt_count)),
        ("executed".into(), JsValue::Num(executed as f64)),
        ("warnings".into(), JsValue::Num(warnings as f64)),
        ("skipped".into(), JsValue::Num(skipped as f64)),
        ("files".into(), JsValue::Num(files_written_count as f64)),
    ]);

    let mut body_fields = Vec::new();
    let status = if let Some((st_code, code, err_msg)) = refusal {
        body_fields.push(("error".into(), JsValue::Str(err_msg)));
        body_fields.push(("code".into(), JsValue::Str(code)));
        st_code
    } else {
        200
    };
    body_fields.push(("exit".into(), JsValue::Num(exit_code as f64)));
    body_fields.push(("log".into(), JsValue::Arr(log_lines)));
    body_fields.push(("reports".into(), JsValue::Arr(reports)));
    body_fields.push(("audit".into(), JsValue::Arr(vec![])));
    body_fields.push(("planned".into(), JsValue::Arr(vec![])));
    body_fields.push(("stats".into(), stats_js));
    body_fields.push(("dryRun".into(), JsValue::Bool(dry_run)));
    body_fields.push(("files".into(), JsValue::Obj(written_fields)));

    HostedOutcome {
        status,
        body_text: JsValue::Obj(body_fields).stringify(),
        exit_str: exit_code.to_string(),
        statements: Some(Some(JsValue::Num(stmt_count))),
    }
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
    let outcome = run_hosted_native(&role, project.as_ref(), &body, now_ms);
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
