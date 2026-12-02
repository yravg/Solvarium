//! `server/audit.mjs` (PRD "Audit Trail"): the organisation's append-only log. POST appends one row or `{ rows: [...] }`, GET lists
//! the newest rows oldest first; there is no route to edit or delete a row (the audit_log triggers refuse it even from SQL). The
//! body is read again with JS key order ([`crate::jsvalue`]) because `detail` is stored as `JSON.stringify` of what was sent.
//! Not ported here: the `audit` event to the members' streams (no event streams in Rust yet) and the webhook deliveries of
//! `webhooks.around` for `accept` / `export` rows (no outbound HTTPS here yet); neither changes the answer.

use crate::account::{E, R, refuse, text};
use crate::auth::{Auth, User};
use crate::db::{SqlValue, Tx};
use crate::jsvalue::{self, JsValue};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::routes::Port;
use crate::{auth, js, migrate};

const MAX_ROWS: usize = 500; // rows in one POST (a local log migrating up)
const MAX_DETAIL: usize = 16000; // chars of JSON detail per row
const MAX_TEXT: usize = 500;

fn truthy(v: Option<&JsValue>) -> bool {
    v.is_some_and(|v| js::truthy(&v.value()))
}

fn string(v: &JsValue) -> String {
    js::string_of(&v.value())
}

/// `text(v)`: `null` for `null` / `undefined` / `''`, else `String(v).slice(0, 500)`.
fn text_of(v: Option<&JsValue>) -> SqlValue {
    match v {
        None | Some(JsValue::Null) => SqlValue::Null,
        Some(JsValue::Str(s)) if s.is_empty() => SqlValue::Null,
        Some(x) => SqlValue::Text(js::slice_utf16(&string(x), MAX_TEXT)),
    }
}

/// `row.action || row.kind`.
fn action_of(row: &JsValue) -> Option<&JsValue> {
    let a = row.get("action");
    if truthy(a) { a } else { row.get("kind") }
}

fn str_or_empty(v: Option<&JsValue>) -> String {
    if truthy(v) {
        v.map_or_else(String::new, string)
    } else {
        String::new()
    }
}

/// `append(accountId, user, row)` (also `audit.systemAdd`): the id, `None` when the same ref was stored before.
pub(crate) fn append(
    t: &Tx<'_>,
    account: &SqlValue,
    user: &User,
    row: &JsValue,
    at: &str,
) -> R<Option<i64>> {
    let lower = js::trim(&str_or_empty(action_of(row))).to_lowercase();
    let mut action = String::new();
    let mut run = false;
    for c in lower.chars() {
        if c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '_' | '.' | ':' | '-') {
            action.push(c);
            run = false;
        } else if !run {
            action.push('-');
            run = true;
        }
    }
    action.truncate(40);
    if action.is_empty() {
        return refuse(400, "Give the action.");
    }
    let result = match row.get("result") {
        None | Some(JsValue::Null) => SqlValue::Null,
        Some(v) => SqlValue::Text(js::slice_utf16(&string(v), 12)),
    };
    // the client's own timestamp (a migrated local row) goes into the detail; the stored time is the server's
    let mut detail = match row.get("detail") {
        Some(JsValue::Obj(p)) => p.clone(),
        _ => vec![],
    };
    if let Some(c) = row.get("clientAt").filter(|c| **c != JsValue::Null) {
        JsValue::set(&mut detail, "clientAt".into(), c.clone());
    }
    let json = if detail.is_empty() {
        SqlValue::Null
    } else {
        let s = JsValue::Obj(detail).stringify();
        if js::utf16_len(&s) > MAX_DETAIL {
            return refuse(413, "Audit detail is too large.");
        }
        SqlValue::Text(s)
    };
    let who = if !user.email.is_empty() {
        user.email.clone()
    } else if !user.name.is_empty() {
        user.name.clone()
    } else {
        user.id.clone()
    };
    let reference = if truthy(row.get("ref")) {
        SqlValue::Text(js::slice_utf16(
            &row.get("ref").map_or_else(String::new, string),
            80,
        ))
    } else {
        SqlValue::Null
    };
    let q = r#"INSERT INTO audit_log (account_id, user_id, "user", action, project, version, subject, result, message, detail, ref, at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id"#;
    let r = t.get(
        q,
        &[
            account.clone(),
            text(&user.id),
            text(&who),
            text(&action),
            text_of(row.get("project")),
            text_of(row.get("version")),
            text_of(row.get("subject")),
            result,
            text_of(row.get("message")),
            json,
            reference,
            text(at),
        ],
    )?;
    Ok(r.and_then(|r| r.get("id").and_then(SqlValue::as_i64))) // None: the same ref was stored before
}

/// `audit.systemAdd` / one row of `audit.add` after its member check: the stored id, `None` when the same ref was stored before.
pub(crate) fn add_row(
    t: &Tx<'_>,
    user: &User,
    org: &SqlValue,
    row: &JsValue,
    at: &str,
) -> R<Option<i64>> {
    append(t, org, user, row, at)
}

fn member(t: &Tx<'_>, user: &User, org: &SqlValue) -> R<()> {
    match Auth::role_in(t, &user.id, org)? {
        Some(_) => Ok(()),
        None => refuse(404, "Not found."),
    }
}

fn add(
    t: &Tx<'_>,
    user: &User,
    org: &SqlValue,
    body: &JsValue,
    clock: fn() -> i64,
) -> R<(String, usize)> {
    member(t, user, org)?;
    if *body == JsValue::Null {
        return Err(E::Other(
            "TypeError: Cannot read properties of null (reading 'rows')".into(),
        ));
    }
    let batch = match body.get("rows") {
        Some(JsValue::Arr(a)) => Some(a),
        _ => None,
    };
    let list: Vec<&JsValue> = batch.map_or_else(|| vec![body], |a| a.iter().collect());
    // FEAT-20: a 'signoff' row is written only by POST /api/orgs/:org/signoff, after the role check; a member cannot post one here
    if list
        .iter()
        .any(|r| js::trim(&str_or_empty(action_of(r))).eq_ignore_ascii_case("signoff"))
    {
        return refuse(
            403,
            "A sign-off is recorded through the sign-off route, not posted to the audit trail.",
        );
    }
    let at = || migrate::iso_from_ms(clock());
    let Some(rows) = batch else {
        let id = append(t, org, user, body, &at())?;
        let n = usize::from(id.is_some());
        return Ok((
            js::object_raw(vec![
                (
                    "id".into(),
                    id.map_or_else(|| "null".into(), |i| i.to_string()),
                ),
                ("added".into(), "1".into()),
            ]),
            n,
        ));
    };
    if rows.len() > MAX_ROWS {
        return refuse(413, &format!("At most {MAX_ROWS} audit rows per request."));
    }
    let empty = JsValue::Obj(vec![]);
    let (mut added, mut skipped) = (0, 0);
    for r in rows {
        // in order: a bad row stops the batch, earlier rows stay
        let r = if js::truthy(&r.value()) { r } else { &empty };
        match append(t, org, user, r, &at())? {
            Some(_) => added += 1,
            None => skipped += 1,
        }
    }
    Ok((
        js::object_raw(vec![
            ("added".into(), added.to_string()),
            ("skipped".into(), skipped.to_string()),
        ]),
        added,
    ))
}

/// `parseInt(v, 10)`: leading space, a sign and the digits; `None` for NaN.
pub(crate) fn parse_int(v: &str) -> Option<f64> {
    let s = v.trim_start_matches(js::is_space);
    let (neg, s) = match s.as_bytes().first() {
        Some(b'-') => (true, &s[1..]),
        Some(b'+') => (false, &s[1..]),
        _ => (false, s),
    };
    let d: String = s.chars().take_while(char::is_ascii_digit).collect();
    let n = d.parse::<f64>().ok()?;
    Some(if neg { -n } else { n })
}

pub(crate) fn out(r: &crate::db::Row) -> R<JsValue> {
    let col = |k: &str| r.get(k).map_or(JsValue::Null, JsValue::sql);
    let detail = match r.get("detail") {
        Some(SqlValue::Text(s)) if !s.is_empty() => {
            jsvalue::parse(s).map_err(|e| E::Other(e.to_string()))?
        }
        Some(SqlValue::Integer(i)) if *i != 0 => JsValue::Num(*i as f64),
        Some(SqlValue::Real(f)) if *f != 0.0 && !f.is_nan() => JsValue::Num(*f),
        _ => JsValue::Null,
    };
    let mut o: Vec<(String, JsValue)> = [
        "id", "at", "user", "action", "project", "version", "subject", "result", "message",
    ]
    .iter()
    .map(|k| ((*k).to_string(), col(k)))
    .collect();
    o.push(("detail".into(), detail));
    o.push(("ref".into(), col("ref")));
    Ok(JsValue::Obj(o))
}

fn list(t: &Tx<'_>, user: &User, org: &SqlValue, q: &[(String, String)]) -> R<String> {
    member(t, user, org)?;
    let get = |k: &str| q.iter().find(|(n, _)| n == k).map(|(_, v)| v.as_str());
    let n = parse_int(get("limit").unwrap_or(""))
        .filter(|n| *n != 0.0)
        .unwrap_or(200.0)
        .clamp(1.0, 1000.0);
    let mut sql = String::from("SELECT * FROM audit_log WHERE account_id = ?");
    let mut args = vec![org.clone()];
    if let Some(a) = get("action").filter(|s| !s.is_empty()) {
        sql.push_str(" AND action = ?");
        args.push(text(a));
    }
    if let Some(p) = get("project").filter(|s| !s.is_empty()) {
        sql.push_str(" AND project = ?");
        args.push(text(p));
    }
    if let Some(s) = get("since").filter(|s| !s.is_empty()) {
        sql.push_str(" AND id > ?");
        let x = js::number_of_str(s);
        args.push(SqlValue::number(if x.is_nan() || x == 0.0 {
            0.0
        } else {
            x
        }));
    }
    sql.push_str(" ORDER BY id DESC LIMIT ?");
    args.push(SqlValue::number(n));
    let mut rows = t.all(&sql, &args)?;
    rows.reverse();
    let rows = rows.iter().map(out).collect::<R<Vec<_>>>()?;
    let total = t
        .get(
            "SELECT COUNT(*) AS n FROM audit_log WHERE account_id = ?",
            std::slice::from_ref(org),
        )?
        .and_then(|r| r.get("n").and_then(SqlValue::as_i64))
        .unwrap_or(0);
    Ok(js::object_raw(vec![
        ("rows".into(), JsValue::Arr(rows).stringify()),
        ("total".into(), total.to_string()),
    ]))
}

/// The audit routes: GET and POST /api/orgs/:org/audit.
pub(crate) async fn answer(app: &App, port: Port, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let user = ctx
        .user
        .clone()
        .ok_or_else(|| Fail::Internal("signed-in route without a user".into()))?;
    let org = auth::num(m.get(1).map_or("", String::as_str));
    let clock = app.clock;
    let body = if port == Port::AuditList {
        let q = ctx.query.clone();
        app.db.call(move |t| list(t, &user, &org, &q)).await?
    } else {
        let b = if ctx.raw_body.is_empty() {
            JsValue::Obj(vec![])
        } else {
            jsvalue::parse(&ctx.raw_body).map_err(|e| Fail::Internal(e.to_string()))?
        };
        let org_id = org.as_i64();
        // each row on its own (Node's db.get per row, no transaction)
        let (out, added) = app.db.call(move |t| add(t, &user, &org, &b, clock)).await?;
        if added > 0
            && let Some(oid) = org_id
        {
            let ev = js::object_raw(vec![("added".into(), added.to_string())]);
            crate::collab::publish(&crate::collab::Svc::of(app), oid, "audit", &ev, None).await;
        }
        out
    };
    Ok(Reply {
        status: 200,
        body: Some(body),
        headers: vec![],
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_int_like_js() {
        assert_eq!(parse_int(" 12abc"), Some(12.0));
        assert_eq!(parse_int("-5"), Some(-5.0));
        assert_eq!(parse_int("1e3"), Some(1.0));
        assert_eq!(parse_int("abc"), None);
        assert_eq!(parse_int(""), None);
    }
}
