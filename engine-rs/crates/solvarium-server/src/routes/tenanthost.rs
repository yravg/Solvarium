//! Port of the routes of `server/tenantHost.mjs` (`tenantRoutes`, WS-001): GET /api/tenant (the organisation of the request host,
//! for the sign-in page) and PUT /api/orgs/:org/subdomain (the owner sets the workspace address). The tenant guard itself is in the
//! pipeline ([`crate::tenant`]): it already answered 404 `Workspace not found.` for an unknown subdomain, and put the organisation
//! id of a tenant host on [`Ctx::tenant`], which `info` reads instead of looking the host up again (the same row).

use super::records::{Caller, Oops, R, http, reply, role_in};
use crate::db::SqlValue;
use crate::jsvalue::JsValue;
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::{js, tenant};
use serde_json::json;

/// The tenant routes of `tenantRoutes(t)`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Op {
    /// GET /api/tenant
    Info,
    /// PUT /api/orgs/:org/subdomain
    Set,
}

/// `LABEL`: one DNS label, 3 to 32 characters.
fn label_ok(s: &str) -> bool {
    let b = s.as_bytes();
    let edge = |c: u8| c.is_ascii_lowercase() || c.is_ascii_digit();
    (3..=32).contains(&b.len())
        && b.first().copied().is_some_and(edge)
        && b.last().copied().is_some_and(edge)
        && b.iter().all(|&c| edge(c) || c == b'-')
}

fn info(app: &App, ctx: &Ctx) -> impl FnOnce(&crate::db::Tx<'_>) -> R<String> + Send + 'static {
    let base = app.config.base_domain.clone();
    let id = ctx.tenant.clone();
    move |t| {
        let base_json = if base.is_empty() {
            "null".to_string()
        } else {
            json!(base).to_string()
        };
        let tenant = match id {
            None => "null".to_string(),
            Some(id) => {
                let o = t
                    .get(
                        "SELECT id, name, subdomain FROM accounts WHERE id = ?",
                        &[crate::auth::num(&id)],
                    )?
                    .ok_or_else(|| http(404, "Workspace not found."))?;
                let sso = t
                    .get(
                        "SELECT 1 AS x FROM sso_config WHERE account_id = ? AND enabled = 1",
                        &[o.get("id").cloned().unwrap_or(SqlValue::Null)],
                    )?
                    .is_some();
                let num = o.get("id").and_then(SqlValue::as_i64).unwrap_or(0);
                js::object_raw(vec![
                    ("id".into(), num.to_string()),
                    (
                        "name".into(),
                        o.get("name").map_or_else(|| "null".into(), SqlValue::json),
                    ),
                    (
                        "subdomain".into(),
                        o.get("subdomain")
                            .map_or_else(|| "null".into(), SqlValue::json),
                    ),
                    ("sso".into(), sso.to_string()),
                ])
            }
        };
        Ok(js::object_raw(vec![
            ("baseDomain".into(), base_json),
            ("tenant".into(), tenant),
        ]))
    }
}

fn set(t: &crate::db::Tx<'_>, c: &Caller, base: &str, value: Option<&JsValue>) -> R<String> {
    let own = role_in(t, SqlValue::Text(c.user.id.clone()), c.onum())?;
    let Some(own) = own else {
        return Err(http(404, "Organisation not found."));
    };
    if own != "owner" {
        return Err(http(403, "Only an owner can change the workspace address."));
    }
    let raw = match value {
        None | Some(JsValue::Null) => String::new(),
        Some(v) => v.string(),
    };
    let s = js::trim(&raw).to_lowercase();
    if !s.is_empty() && (!label_ok(&s) || tenant::subdomain_of(&format!("{s}.x"), "x").is_none()) {
        return Err(http(
            400,
            "Use 3 to 32 letters, digits or hyphens, starting and ending with a letter or digit. Some names are reserved.",
        ));
    }
    let v = if s.is_empty() {
        SqlValue::Null
    } else {
        SqlValue::Text(s.clone())
    };
    if let Err(e) = t.run(
        "UPDATE accounts SET subdomain = ? WHERE id = ?",
        &[v, c.onum()],
    ) {
        if e.to_string().contains("UNIQUE constraint failed") {
            return Err(http(409, "This workspace address is taken."));
        }
        return Err(Oops::from(e));
    }
    let host = if !s.is_empty() && !base.is_empty() {
        json!(format!("{s}.{base}")).to_string()
    } else {
        "null".into()
    };
    Ok(js::object_raw(vec![
        (
            "subdomain".into(),
            if s.is_empty() {
                "null".into()
            } else {
                json!(s).to_string()
            },
        ),
        ("host".into(), host),
    ]))
}

/// Runs one tenant route; `m`: the capture groups of its pattern.
pub(crate) async fn answer(app: &App, op: Op, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    match op {
        Op::Info => reply(app.db.call(info(app, ctx)).await),
        Op::Set => {
            let body = super::records::body_of(ctx)?;
            let value = body.prop("subdomain").map_err(Fail::Internal)?.cloned();
            let c = Caller::of(app, ctx, m.get(1).map_or("", String::as_str))?;
            let base = app.config.base_domain.clone();
            reply(
                app.db
                    .call(move |t| set(t, &c, &base, value.as_ref()))
                    .await,
            )
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn label_like_the_regex() {
        assert!(label_ok("acme") && label_ok("a-1") && label_ok(&"a".repeat(32)));
        assert!(
            !label_ok("ab")
                && !label_ok("-ab")
                && !label_ok("ab-")
                && !label_ok("a_b")
                && !label_ok(&"a".repeat(33))
        );
    }
}
