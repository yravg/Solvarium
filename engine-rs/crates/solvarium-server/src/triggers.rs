//! `server/triggers.mjs` (ENG-004): trigger events for the routines of an organisation. The host (cron) posts
//! `/api/triggers/cadence` or `/api/triggers/:kind` with `x-trigger-secret` (`SCHEDMATE_TRIGGER_SECRET`; unset shuts the door, 503);
//! a member lists the waiting events, an editor takes them. A trigger carries no data and applies no change. Also the small JS
//! helpers the slice-6 modules share (`Number(v)`, a timing-safe compare, `body.x` of a `null` body).

use crate::account::{E, R, refuse, text};
use crate::auth::{Auth, User};
use crate::db::{SqlValue, Tx};
use crate::jsvalue::JsValue;
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::routes::Port;
use crate::{auth, js, migrate};
use serde_json::{Value, json};

/// `KINDS`
pub const KINDS: [&str; 3] = ["cadence", "schedule-update", "email"];
const KEEP_DAYS: i64 = 14;

/// `Number(v)` of a JSON value (an array goes through its `join(',')`, an object is NaN).
pub(crate) fn number(v: &Value) -> f64 {
    match v {
        Value::Null => 0.0,
        Value::Bool(b) => f64::from(u8::from(*b)),
        Value::Number(n) => n.as_f64().unwrap_or(f64::NAN),
        Value::String(s) => js::number_of_str(s),
        Value::Array(_) => js::number_of_str(&js::string_of(v)),
        Value::Object(_) => f64::NAN,
    }
}

/// `same(a, b)`: equal byte length and equal bytes, compared without an early exit.
pub(crate) fn same(a: &str, b: &str) -> bool {
    let (x, y) = (a.as_bytes(), b.as_bytes());
    x.len() == y.len() && x.iter().zip(y).fold(0u8, |acc, (p, q)| acc | (p ^ q)) == 0
}

/// `body[k]`: `None` for undefined, the TypeError (500) of a `null` body.
pub(crate) fn field<'a>(body: &'a Value, k: &str) -> Result<Option<&'a Value>, E> {
    match body {
        Value::Null => Err(E::Other(format!(
            "TypeError: Cannot read properties of null (reading '{k}')"
        ))),
        Value::Object(o) => Ok(o.get(k)),
        _ => Ok(None),
    }
}

/// The ids of a `take`: `(Array.isArray(ids) ? ids : []).map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 100)`.
pub(crate) fn ids_of(ids: Option<&Value>) -> Vec<i64> {
    let Some(Value::Array(a)) = ids else {
        return vec![];
    };
    a.iter()
        .map(number)
        .filter(|n| n.fract() == 0.0 && n.is_finite() && *n > 0.0)
        .take(100)
        .map(|n| n as i64)
        .collect()
}

/// A 200 JSON answer.
pub(crate) fn ok(body: String) -> Reply {
    Reply {
        status: 200,
        body: Some(body),
        headers: vec![],
    }
}

/// The user of a signed-in route.
pub(crate) fn user_of(ctx: &Ctx) -> Result<User, Fail> {
    ctx.user
        .clone()
        .ok_or_else(|| Fail::Internal("signed-in route without a user".into()))
}

/// `t.add(org, kind, ref)`: one event; the same (organisation, kind, ref) twice is stored once. -> id, or None when it was there.
pub(crate) fn add(
    t: &Tx<'_>,
    org: &SqlValue,
    kind: &str,
    reference: &str,
    at: &str,
) -> R<Option<i64>> {
    if !KINDS.contains(&kind) {
        return refuse(400, &format!("kind is one of {}", KINDS.join(", ")));
    }
    let r = t.get(
        "INSERT INTO trigger_events (account_id, kind, ref, at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id",
        &[org.clone(), text(kind), SqlValue::Text(js::slice_utf16(reference, 120)), text(at)],
    )?;
    Ok(r.and_then(|r| r.get("id").and_then(SqlValue::as_i64)))
}

/// `t.host(req)`: the host's secret.
pub(crate) fn host(ctx_secret: Option<&str>) -> Result<(), E> {
    let secret = std::env::var("SCHEDMATE_TRIGGER_SECRET").unwrap_or_default();
    if secret.is_empty() {
        return refuse(503, "Triggers are not configured.");
    }
    if !same(ctx_secret.unwrap_or(""), &secret) {
        return refuse(401, "Bad trigger secret.");
    }
    Ok(())
}

fn cadence(t: &Tx<'_>, now: i64) -> R<String> {
    let iso = migrate::iso_from_ms(now);
    let hour = iso[..13].to_string();
    let mut added = 0;
    for a in t.all("SELECT id FROM accounts", &[])? {
        let id = a.get("id").cloned().unwrap_or(SqlValue::Null);
        let n = SqlValue::number(match id {
            SqlValue::Integer(i) => i as f64,
            _ => f64::NAN,
        });
        if add(t, &n, "cadence", &hour, &iso)?.is_some() {
            added += 1;
        }
    }
    t.run(
        "DELETE FROM trigger_events WHERE taken_at IS NOT NULL AND taken_at < ?",
        &[text(&migrate::iso_from_ms(now - KEEP_DAYS * 86_400_000))],
    )?;
    Ok(js::object(vec![
        ("ok".into(), json!(true)),
        ("hour".into(), json!(hour)),
        ("added".into(), json!(added)),
    ]))
}

fn fire(t: &Tx<'_>, kind: &str, body: &Value, now: i64) -> R<String> {
    if !KINDS.contains(&kind) {
        return refuse(404, "Not found.");
    }
    if kind == "cadence" {
        return cadence(t, now);
    }
    let org = number(field(body, "org")?.unwrap_or(&Value::Null));
    let known = org != 0.0
        && !org.is_nan()
        && t.get(
            "SELECT id FROM accounts WHERE id = ?",
            &[SqlValue::number(org)],
        )?
        .is_some();
    if !known {
        return refuse(404, "No such workspace.");
    }
    let iso = migrate::iso_from_ms(now);
    let reference = match field(body, "ref")? {
        Some(r) if js::truthy(r) => js::string_of(r),
        _ => iso.clone(),
    };
    let id = add(t, &SqlValue::number(org), kind, &reference, &iso)?;
    Ok(js::object(vec![
        ("ok".into(), json!(true)),
        ("id".into(), json!(id)),
        ("duplicate".into(), json!(id.is_none())),
    ]))
}

fn role(t: &Tx<'_>, user: &User, org: &SqlValue) -> R<String> {
    match Auth::role_in(t, &user.id, org)? {
        Some(r) => Ok(r),
        None => refuse(404, "Not found."),
    }
}

fn waiting(t: &Tx<'_>, user: &User, org: &SqlValue) -> R<String> {
    role(t, user, org)?;
    let rows = t.all(
        "SELECT id, kind, ref, at FROM trigger_events WHERE account_id = ? AND taken_at IS NULL ORDER BY id LIMIT 100",
        std::slice::from_ref(org),
    )?;
    let events: Vec<JsValue> = rows.iter().map(JsValue::row).collect();
    Ok(format!(
        r#"{{"events":{}}}"#,
        JsValue::Arr(events).stringify()
    ))
}

fn take(t: &Tx<'_>, user: &User, org: &SqlValue, ids: &[i64], now: i64) -> R<String> {
    if role(t, user, org)? == "viewer" {
        return refuse(403, "Viewers cannot take trigger events.");
    }
    let mut taken = 0u64;
    for id in ids {
        taken += t
            .run(
                "UPDATE trigger_events SET taken_at = ? WHERE id = ? AND account_id = ? AND taken_at IS NULL",
                &[text(&migrate::iso_from_ms(now)), SqlValue::Integer(*id), org.clone()],
            )?
            .changes;
    }
    if taken > 0 {
        let row = JsValue::Obj(vec![
            ("action".into(), JsValue::Str("other".into())),
            ("subject".into(), JsValue::Str("trigger events".into())),
            (
                "message".into(),
                JsValue::Str(format!(
                    "{taken} trigger event(s) taken by the app to run routines"
                )),
            ),
            ("result".into(), JsValue::Str("ok".into())),
        ]);
        crate::audit::add_row(t, user, org, &row, &migrate::iso_from_ms(now))?;
    }
    Ok(js::object(vec![
        ("ok".into(), json!(true)),
        ("taken".into(), json!(taken)),
    ]))
}

/// The trigger routes: POST /api/triggers/:kind (host), GET /api/orgs/:org/triggers, POST /api/orgs/:org/triggers/take.
pub(crate) async fn answer(app: &App, port: Port, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let g = |i: usize| m.get(i).cloned().unwrap_or_default();
    let now = (app.clock)();
    let body = match port {
        Port::TriggerFire => {
            host(ctx.header("x-trigger-secret").as_deref())?;
            let (kind, b) = (g(1), ctx.body.clone());
            app.db.call(move |t| fire(t, &kind, &b, now)).await?
        }
        Port::TriggerList => {
            let (u, org) = (user_of(ctx)?, auth::num(&g(1)));
            app.db.call(move |t| waiting(t, &u, &org)).await?
        }
        _ => {
            let ids = ids_of(field(&ctx.body, "ids")?);
            let (u, org) = (user_of(ctx)?, auth::num(&g(1)));
            app.db.call(move |t| take(t, &u, &org, &ids, now)).await?
        }
    };
    Ok(ok(body))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn number_and_ids_like_js() {
        assert_eq!(number(&json!([7])), 7.0);
        assert!(number(&json!([1, 2])).is_nan());
        assert_eq!(number(&json!(true)), 1.0);
        assert_eq!(number(&json!(" 12 ")), 12.0);
        assert_eq!(
            ids_of(Some(&json!([1, "2", 2.5, -1, 0, null, true, [3], "x"]))),
            vec![1, 2, 1, 3]
        );
        assert!(same("abc", "abc") && !same("abc", "abd") && !same("ab", "abc"));
    }
}
