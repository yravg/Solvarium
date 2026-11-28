//! Port of `server/folders.mjs` (`createFolders`, `folderRoutes`): project folders (G42), one level. Owner or instance admin create,
//! rename, delete and share; an editor moves only a project they own; a viewer reads. Sharing a folder runs the per-project grant
//! (`records.grant(..., { manager: true })`, `records::grant_in`) for every project in it. Each change writes its
//! `audit_log` row as `audit.add` does (`folderName` of `app/src/projects/folders.js` checks the name). The audit row's COL-001
//! stream event (`publish(org, 'audit', ...)`) waits for slice 7: no stream in Rust, so no answer differs.

use super::jsvalue::JsValue;
use super::records::{
    Caller, Oops, R, TRIAL_OVER, body_of, http, in_tx, index_of, member, reply, str_of,
    trial_expired,
};
use crate::db::{Row, SqlValue, Tx};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::{crypto, js};
use serde_json::json;

const OPEN: [&str; 2] = ["demo", "catalog"];

/// The folder routes of `folderRoutes(folders)`, in its order.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Op {
    /// GET /api/orgs/:org/project-folders
    List,
    /// POST /api/orgs/:org/project-folders
    Create,
    /// PATCH /api/orgs/:org/project-folders/:id
    Rename,
    /// DELETE /api/orgs/:org/project-folders/:id
    Delete,
    /// POST /api/orgs/:org/project-folders/:id/share
    Share,
    /// PUT /api/orgs/:org/projects/:pid/folder
    Move,
}

fn text(s: &str) -> SqlValue {
    SqlValue::Text(s.to_string())
}

/// `folderName(raw)`
fn name_of(raw: Option<&JsValue>) -> R<String> {
    const LEN: &str = "Folder name must be 1 to 80 characters.";
    let Some(JsValue::Str(raw)) = raw else {
        return Err(http(400, LEN));
    };
    if raw.chars().any(|ch| ch <= '\u{1f}' || ch == '\u{7f}') {
        return Err(http(400, "Folder name cannot contain control characters."));
    }
    let name = js::trim(raw);
    let n = js::utf16_len(name);
    if !(1..=80).contains(&n) {
        return Err(http(400, LEN));
    }
    Ok(name.to_string())
}

/// `body.x` (a `null` body throws).
fn field<'a>(body: &'a JsValue, k: &str) -> R<Option<&'a JsValue>> {
    body.prop(k).map_err(Oops::Internal)
}

/// `indexOf`: the stored index when it has a projects array, else `{ projects: [] }` (the rows only).
fn index_rows(t: &Tx<'_>, c: &Caller) -> R<Vec<JsValue>> {
    Ok(index_of(t, c)?
        .as_ref()
        .and_then(|x| x.get("projects"))
        .and_then(JsValue::as_arr)
        .cloned()
        .unwrap_or_default())
}

struct Acc {
    project_id: String,
    user_id: String,
    role: String,
}

fn access_rows(t: &Tx<'_>, c: &Caller) -> R<Vec<Acc>> {
    Ok(t.all(
        "SELECT project_id, user_id, role FROM project_access WHERE account_id = ?",
        &[c.onum()],
    )?
    .iter()
    .map(|a| Acc {
        project_id: a.text("project_id"),
        user_id: a.text("user_id"),
        role: a.text("role"),
    })
    .collect())
}

fn is_open(p: &JsValue) -> bool {
    p.get("kind")
        .is_some_and(|k| OPEN.iter().any(|o| k.is_str(o)))
}

fn find<'a>(idx: &'a [JsValue], id: &str) -> Option<&'a JsValue> {
    idx.iter().find(|x| x.truthy() && str_of(x.get("id")) == id)
}

/// `visible(user, role, idx, acc, id)`
fn visible(c: &Caller, role: &str, idx: &[JsValue], acc: &[Acc], id: &str) -> bool {
    if c.admin {
        return true;
    }
    let Some(p) = find(idx, id) else { return false };
    if is_open(p) {
        return true;
    }
    if acc
        .iter()
        .any(|a| a.user_id == c.user.id && a.project_id == id)
    {
        return true;
    }
    role == "owner" && !acc.iter().any(|a| a.project_id == id)
}

fn manage(c: &Caller, role: &str) -> bool {
    role == "owner" || c.admin
}

fn deny(role: &str, share: bool) -> Oops {
    if role == "viewer" || role == "approver" {
        return http(403, "Viewers cannot change folders.");
    }
    http(
        403,
        if share {
            "Only an owner or an admin can share a folder."
        } else {
            "Only an owner or an admin can change folders."
        },
    )
}

fn writable(t: &Tx<'_>, c: &Caller) -> R<String> {
    let role = member(t, c)?;
    if trial_expired(t, c)? {
        return Err(http(403, TRIAL_OVER));
    }
    Ok(role)
}

fn folder(t: &Tx<'_>, c: &Caller, id: &str) -> R<Row> {
    t.get(
        "SELECT id, name, created_at, updated_at FROM project_folders WHERE account_id = ? AND id = ?",
        &[c.onum(), text(id)],
    )?
    .ok_or_else(|| http(404, "Folder not found."))
}

/// `{ ...row, projectIds }`
fn with_ids(r: &Row, ids: &[String]) -> String {
    let mut pairs: Vec<(String, String)> = r
        .columns
        .iter()
        .zip(&r.values)
        .map(|(k, v)| (k.clone(), v.json()))
        .collect();
    pairs.push(("projectIds".into(), format!("[{}]", ids.join(","))));
    js::object_raw(pairs)
}

/// `audit.add(user, orgId, { action: 'other', subject, message, result: 'ok', detail })`; `detail`: the JSON object text.
fn log(t: &Tx<'_>, c: &Caller, message: &str, subject: &str, detail: String) -> R<()> {
    member(t, c)?;
    if js::utf16_len(&detail) > 16000 {
        return Err(http(413, "Audit detail is too large."));
    }
    let cap = |s: &str| {
        if s.is_empty() {
            SqlValue::Null
        } else {
            text(&js::slice_utf16(s, 500))
        }
    };
    let who = [&c.user.email, &c.user.name, &c.user.id]
        .into_iter()
        .find(|s| !s.is_empty())
        .cloned()
        .unwrap_or_default();
    t.get(
        r#"INSERT INTO audit_log (account_id, user_id, "user", action, project, version, subject, result, message, detail, ref, at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id"#,
        &[
            c.onum(),
            text(&c.user.id),
            text(&who),
            text("other"),
            SqlValue::Null,
            SqlValue::Null,
            cap(subject),
            text("ok"),
            cap(message),
            text(&detail),
            SqlValue::Null,
            text(&c.iso()),
        ],
    )?;
    Ok(())
}

fn folder_detail(id: &str) -> String {
    js::object(vec![("folderId".into(), json!(id))])
}

fn list(t: &Tx<'_>, c: &Caller) -> R<String> {
    let role = member(t, c)?;
    let idx = index_rows(t, c)?;
    let acc = access_rows(t, c)?;
    let folders = t.all(
        "SELECT id, name, created_at, updated_at FROM project_folders WHERE account_id = ? ORDER BY updated_at DESC, id DESC",
        &[c.onum()],
    )?;
    let items = t.all(
        "SELECT project_id, folder_id FROM project_folder_items WHERE account_id = ?",
        &[c.onum()],
    )?;
    let out: Vec<String> = folders
        .iter()
        .map(|f| {
            let ids: Vec<String> = items
                .iter()
                .filter(|i| i.get("folder_id") == f.get("id"))
                .filter(|i| visible(c, &role, &idx, &acc, &i.text("project_id")))
                .map(|i| {
                    i.get("project_id")
                        .map_or_else(|| "null".into(), SqlValue::json)
                })
                .collect();
            with_ids(f, &ids)
        })
        .collect();
    Ok(format!("[{}]", out.join(",")))
}

fn create(t: &Tx<'_>, c: &Caller, body: &JsValue) -> R<String> {
    let role = writable(t, c)?;
    if !manage(c, &role) {
        return Err(deny(&role, false));
    }
    let name = name_of(field(body, "name")?)?;
    let id = format!(
        "f{}",
        crypto::hex(&crypto::random_bytes(8).map_err(|e| Oops::Internal(e.to_string()))?)
    );
    let at = c.iso();
    t.run(
        "INSERT INTO project_folders (account_id, id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
        &[c.onum(), text(&id), text(&name), text(&at), text(&at)],
    )?;
    log(t, c, "folder created", &name, folder_detail(&id))?;
    Ok(js::object_raw(vec![
        ("id".into(), json!(id).to_string()),
        ("name".into(), json!(name).to_string()),
        ("created_at".into(), json!(at).to_string()),
        ("updated_at".into(), json!(at).to_string()),
        ("projectIds".into(), "[]".into()),
    ]))
}

fn rename(t: &Tx<'_>, c: &Caller, id: &str, body: &JsValue) -> R<String> {
    let role = writable(t, c)?;
    if !manage(c, &role) {
        return Err(deny(&role, false));
    }
    let name = name_of(field(body, "name")?)?;
    let at = c.iso();
    in_tx(t, |t| {
        folder(t, c, id)?;
        t.run(
            "UPDATE project_folders SET name = ?, updated_at = ? WHERE account_id = ? AND id = ?",
            &[text(&name), text(&at), c.onum(), text(id)],
        )?;
        Ok(())
    })?;
    log(t, c, "folder renamed", &name, folder_detail(id))?;
    Ok(with_ids(&folder(t, c, id)?, &[]))
}

fn remove(t: &Tx<'_>, c: &Caller, id: &str) -> R<String> {
    let role = writable(t, c)?;
    if !manage(c, &role) {
        return Err(deny(&role, false));
    }
    let name = in_tx(t, |t| {
        let row = folder(t, c, id)?;
        let n = t.get(
            "SELECT COUNT(*) AS n FROM project_folder_items WHERE account_id = ? AND folder_id = ?",
            &[c.onum(), text(id)],
        )?;
        if n.and_then(|n| n.get("n").and_then(SqlValue::as_i64))
            .unwrap_or(0)
            > 0
        {
            return Err(http(
                400,
                "This folder still has projects. Move them out before deleting it.",
            ));
        }
        t.run(
            "DELETE FROM project_folders WHERE account_id = ? AND id = ?",
            &[c.onum(), text(id)],
        )?;
        Ok(row.text("name"))
    })?;
    log(t, c, "folder deleted", &name, folder_detail(id))?;
    Ok(js::object(vec![("deleted".into(), json!(true))]))
}

fn move_to(t: &Tx<'_>, c: &Caller, project_id: &str, body: &JsValue) -> R<String> {
    let role = writable(t, c)?;
    let folder_id = match field(body, "folderId")? {
        None | Some(JsValue::Null) => None,
        Some(JsValue::Str(s)) if s.is_empty() => None,
        Some(v) => Some(v.string()),
    };
    let idx = index_rows(t, c)?;
    let acc = access_rows(t, c)?;
    if !visible(c, &role, &idx, &acc, project_id) {
        return Err(http(404, "Not found."));
    }
    if !manage(c, &role) {
        if role != "editor" {
            return Err(deny(&role, false));
        }
        let owns = acc
            .iter()
            .any(|a| a.user_id == c.user.id && a.project_id == project_id && a.role == "owner");
        if !owns {
            return Err(http(403, "You can move only projects you own."));
        }
    }
    in_tx(t, |t| {
        if let Some(f) = &folder_id {
            folder(t, c, f)?;
            t.run(
                "INSERT INTO project_folder_items (account_id, project_id, folder_id) VALUES (?, ?, ?)
            ON CONFLICT (account_id, project_id) DO UPDATE SET folder_id = excluded.folder_id",
                &[c.onum(), text(project_id), text(f)],
            )?;
            t.run(
                "UPDATE project_folders SET updated_at = ? WHERE account_id = ? AND id = ?",
                &[text(&c.iso()), c.onum(), text(f)],
            )?;
        } else {
            t.run(
                "DELETE FROM project_folder_items WHERE account_id = ? AND project_id = ?",
                &[c.onum(), text(project_id)],
            )?;
        }
        Ok(())
    })?;
    let fid = js::object(vec![("folderId".into(), json!(folder_id))]);
    log(t, c, "project moved", project_id, fid)?;
    Ok(js::object(vec![
        ("projectId".into(), json!(project_id)),
        ("folderId".into(), json!(folder_id)),
    ]))
}

fn share(t: &Tx<'_>, c: &Caller, id: &str, body: &JsValue) -> R<String> {
    let role = writable(t, c)?;
    if !manage(c, &role) {
        return Err(deny(&role, true));
    }
    // body.memberId || body.userId
    let member_id = match field(body, "memberId")? {
        Some(m) if m.truthy() => Some(m.clone()),
        _ => body.get("userId").cloned(),
    };
    let Some(member_id) = member_id.filter(JsValue::truthy) else {
        return Err(http(400, "Name who to share with."));
    };
    let on = !matches!(body.get("on"), Some(JsValue::Bool(false)));
    let row = folder(t, c, id)?;
    let items = t.all(
        "SELECT project_id FROM project_folder_items WHERE account_id = ? AND folder_id = ?",
        &[c.onum(), text(id)],
    )?;
    let idx = index_rows(t, c)?;
    let mut ids: Vec<String> = Vec::new();
    for item in &items {
        let pid = item.text("project_id");
        match find(&idx, &pid) {
            Some(p) if !is_open(p) => {}
            _ => continue,
        }
        super::records::grant_in(t, c, &pid, &member_id, on, true)?;
        ids.push(pid);
    }
    let id_list = format!(
        "[{}]",
        ids.iter()
            .map(|i| json!(i).to_string())
            .collect::<Vec<_>>()
            .join(",")
    );
    let detail = js::object_raw(vec![
        ("folderId".into(), json!(id).to_string()),
        ("memberId".into(), member_id.stringify()),
        ("projectIds".into(), id_list.clone()),
    ]);
    log(t, c, "folder shared", &row.text("name"), detail)?;
    Ok(js::object_raw(vec![("projectIds".into(), id_list)]))
}

/// Runs one folder route; `m`: the capture groups of its pattern.
pub(crate) async fn answer(app: &App, op: Op, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let g = |i: usize| m.get(i).cloned().unwrap_or_default();
    let c = Caller::of(app, ctx, &g(1))?;
    let a = g(2);
    let body = match op {
        Op::Create | Op::Rename | Op::Share | Op::Move => body_of(ctx)?,
        Op::List | Op::Delete => JsValue::Null,
    };
    reply(
        app.db
            .call(move |t| match op {
                Op::List => list(t, &c),
                Op::Create => create(t, &c, &body),
                Op::Rename => rename(t, &c, &a, &body),
                Op::Delete => remove(t, &c, &a),
                Op::Share => share(t, &c, &a, &body),
                Op::Move => move_to(t, &c, &a, &body),
            })
            .await,
    )
}
