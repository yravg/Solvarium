//! Skills (F206, the Solvarium port of Clausarium F306): each user's skill-list settings and own skills. Twin of `server/skills.mjs`
//! (the Node reference); the parity gate sends `app/scripts/server-rs/15-skills.mjs` to both.
//!
//!   GET    /api/skills                                      -> { prefs, own }
//!   PUT    /api/skills          { mode, off, groups, used }    -> { prefs }   (cleaned like `cleanPrefs` in skillGroups.js)
//!   POST   /api/skills/own      { name, description, body }    -> the skill (409 when its id is a built-in skill or one of yours)
//!   PUT    /api/skills/own/:id  { name, description, body }    -> the skill (the id stays)
//!   DELETE /api/skills/own/:id                              -> { ok: true }
//!
//! Who: anyone signed in, on their own rows only (another user's skill is 404). At most 50 own skills; prefs at most 32000 characters.

use crate::db::{Row, SqlValue};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::{js, migrate};
use serde_json::{Value, json};

/// The five skills routes, in the order of `skillsRoutes`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Op {
    /// GET /api/skills
    Get,
    /// PUT /api/skills
    PutPrefs,
    /// POST /api/skills/own
    Create,
    /// PUT /api/skills/own/:id
    Update,
    /// DELETE /api/skills/own/:id
    Remove,
}

/// The agent presets (`app/src/agent/presets.js`); `app/scripts/test-skills-server.mjs` checks the Node copy against them.
pub const BUILTIN_IDS: [&str; 14] = [
    "delay",
    "accelerate",
    "weather",
    "weather-risk-mc",
    "productivity",
    "insert",
    "lookahead",
    "why-late",
    "critical",
    "dcma",
    "fix-ends",
    "level",
    "summary",
    "compare",
];
const TEMPLATES: [&str; 4] = ["health", "whatif", "paths", "plan"];
const MAX_OFF: usize = 200;
const MAX_GROUPS: usize = 30;
const MAX_GROUP_IDS: usize = 60;
const MAX_USED: usize = 100;
const MAX_OWN: i64 = 50;
const MAX_PREFS: usize = 32000;
const COLUMNS: &str = "id, name, description, body, created_at, updated_at";

fn http(status: u16, message: &str) -> Fail {
    Fail::Http {
        status,
        message: message.to_string(),
    }
}

fn db_fail(e: impl std::fmt::Display) -> Fail {
    Fail::Internal(e.to_string())
}

fn ok(body: String) -> Reply {
    Reply {
        status: 200,
        body: Some(body),
        headers: vec![],
    }
}

/// `/^[a-z0-9][a-z0-9-]{0,59}$/`
pub fn id_ok(s: &str) -> bool {
    let b = s.as_bytes();
    !b.is_empty()
        && b.len() <= 60
        && b.first()
            .is_some_and(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
        && b.iter()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-')
}

/// `/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/`
fn iso_ok(s: &str) -> bool {
    let b = s.as_bytes();
    let d = |i: usize| b.get(i).is_some_and(u8::is_ascii_digit);
    let at = |i: usize, c: u8| b.get(i) == Some(&c);
    let head = b.len() >= 20
        && (0..4).all(d)
        && at(4, b'-')
        && d(5)
        && d(6)
        && at(7, b'-')
        && d(8)
        && d(9)
        && at(10, b'T')
        && d(11)
        && d(12)
        && at(13, b':')
        && d(14)
        && d(15)
        && at(16, b':')
        && d(17)
        && d(18);
    if !head {
        return false;
    }
    match b.len() {
        20 => at(19, b'Z'),
        22..=24 => at(19, b'.') && (20..b.len() - 1).all(d) && at(b.len() - 1, b'Z'),
        _ => false,
    }
}

/// `slugId`: lower case, every run of other characters one `-`, at most 60.
pub fn slug_id(s: &str) -> String {
    let mut out = String::new();
    for c in s.chars().flat_map(char::to_lowercase) {
        if c.is_ascii_lowercase() || c.is_ascii_digit() {
            out.push(c);
        } else if !out.ends_with('-') {
            out.push('-');
        }
    }
    let t: String = out.trim_matches('-').chars().take(60).collect();
    t.trim_end_matches('-').to_string()
}

fn str_at<'a>(v: &'a Value, k: &str) -> &'a str {
    v.get(k).and_then(Value::as_str).unwrap_or("")
}

fn ids(list: Option<&Value>, max: usize) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for v in list.and_then(Value::as_array).into_iter().flatten() {
        if let Some(s) = v.as_str()
            && id_ok(s)
            && !out.iter().any(|x| x == s)
            && out.len() < max
        {
            out.push(s.to_string());
        }
    }
    out
}

/// Prefs as stored (the rules of `cleanPrefs`), written as the JSON text Node's `JSON.stringify` gives.
pub fn clean_prefs(p: &Value) -> String {
    let empty = json!({});
    let p = if p.is_object() { p } else { &empty };
    let mut groups: Vec<(String, Vec<String>, Option<&str>)> = Vec::new();
    for g in p
        .get("groups")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
    {
        if !g.is_object() || groups.len() >= MAX_GROUPS {
            continue;
        }
        let name = js::slice_utf16(js::trim(str_at(g, "name")), 60);
        let gi = ids(g.get("ids"), MAX_GROUP_IDS);
        let low = name.to_lowercase();
        if name.is_empty() || gi.is_empty() || groups.iter().any(|x| x.0.to_lowercase() == low) {
            continue;
        }
        let t = g
            .get("template")
            .and_then(Value::as_str)
            .and_then(|t| TEMPLATES.iter().find(|x| **x == t).copied());
        groups.push((name, gi, t));
    }
    let mut used: Vec<(String, String)> = Vec::new();
    for u in p
        .get("used")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
    {
        if !u.is_object() || used.len() >= MAX_USED {
            continue;
        }
        let (id, at) = (
            u.get("id").and_then(Value::as_str),
            u.get("at").and_then(Value::as_str),
        );
        if let (Some(id), Some(at)) = (id, at)
            && id_ok(id)
            && iso_ok(at)
            && !used.iter().any(|x| x.0 == id)
        {
            used.push((id.to_string(), at.to_string()));
        }
    }
    let mode = if p.get("mode").and_then(Value::as_str) == Some("manual") {
        "manual"
    } else {
        "auto"
    };
    let groups_json: Vec<String> = groups
        .iter()
        .map(|(name, gi, t)| {
            let mut pairs = vec![
                ("name".to_string(), json!(name).to_string()),
                ("ids".to_string(), json!(gi).to_string()),
            ];
            if let Some(t) = t {
                pairs.push(("template".to_string(), json!(t).to_string()));
            }
            js::object_raw(pairs)
        })
        .collect();
    let used_json: Vec<String> = used
        .iter()
        .map(|(id, at)| {
            js::object_raw(vec![
                ("id".to_string(), json!(id).to_string()),
                ("at".to_string(), json!(at).to_string()),
            ])
        })
        .collect();
    js::object_raw(vec![
        ("mode".to_string(), json!(mode).to_string()),
        (
            "off".to_string(),
            json!(ids(p.get("off"), MAX_OFF)).to_string(),
        ),
        ("groups".to_string(), format!("[{}]", groups_json.join(","))),
        ("used".to_string(), format!("[{}]", used_json.join(","))),
    ])
}

/// A validated skill: id, name, description, body.
#[derive(Debug, PartialEq, Eq)]
pub struct Skill {
    /// `slugId(name)`
    pub id: String,
    /// the trimmed name
    pub name: String,
    /// the trimmed description
    pub description: String,
    /// the trimmed instructions
    pub body: String,
}

/// The skill of a POST / PUT body, or the 400 message.
pub fn validate(b: &Value) -> Result<Skill, String> {
    let name = js::trim(str_at(b, "name")).to_string();
    let description = js::trim(str_at(b, "description")).to_string();
    let body = js::trim(str_at(b, "body")).to_string();
    let id = slug_id(&name);
    if name.is_empty() || js::utf16_len(&name) > 60 || id.is_empty() {
        return Err("Name the skill: 1 to 60 characters with a letter or digit.".into());
    }
    if description.is_empty() || js::utf16_len(&description) > 300 {
        return Err("Say what the skill does: 1 to 300 characters.".into());
    }
    if js::utf16_len(&body) > 8000 {
        return Err("The instructions may have at most 8000 characters.".into());
    }
    Ok(Skill {
        id,
        name,
        description,
        body,
    })
}

fn row_json(r: &Row) -> String {
    js::object_raw(vec![
        ("id".into(), json!(r.text("id")).to_string()),
        ("name".into(), json!(r.text("name")).to_string()),
        (
            "description".into(),
            json!(r.text("description")).to_string(),
        ),
        ("body".into(), json!(r.text("body")).to_string()),
        ("createdAt".into(), json!(r.text("created_at")).to_string()),
        ("updatedAt".into(), json!(r.text("updated_at")).to_string()),
    ])
}

fn body_obj(ctx: &Ctx) -> Value {
    if ctx.body.is_object() {
        ctx.body.clone()
    } else {
        json!({})
    }
}

async fn one(app: &App, user: &str, id: &str) -> Result<Option<Row>, Fail> {
    app.db
        .get(
            &format!("SELECT {COLUMNS} FROM user_skills WHERE user_id = ? AND id = ?"),
            vec![SqlValue::Text(user.into()), SqlValue::Text(id.into())],
        )
        .await
        .map_err(db_fail)
}

async fn get(app: &App, user: &str) -> Result<Reply, Fail> {
    let stored = app
        .db
        .get(
            "SELECT prefs_json FROM user_skill_prefs WHERE user_id = ?",
            vec![SqlValue::Text(user.into())],
        )
        .await
        .map_err(db_fail)?
        .and_then(|r| serde_json::from_str::<Value>(&r.text("prefs_json")).ok())
        .unwrap_or_else(|| json!({}));
    let own = app
        .db
        .all(
            &format!("SELECT {COLUMNS} FROM user_skills WHERE user_id = ? ORDER BY created_at, id"),
            vec![SqlValue::Text(user.into())],
        )
        .await
        .map_err(db_fail)?;
    let rows: Vec<String> = own.iter().map(row_json).collect();
    Ok(ok(js::object_raw(vec![
        ("prefs".into(), clean_prefs(&stored)),
        ("own".into(), format!("[{}]", rows.join(","))),
    ])))
}

async fn put_prefs(app: &App, ctx: &Ctx, user: &str) -> Result<Reply, Fail> {
    if !ctx.body.is_object() {
        return Err(http(400, "Send the settings as an object."));
    }
    let text = clean_prefs(&ctx.body);
    if js::utf16_len(&text) > MAX_PREFS {
        return Err(http(400, "The settings are too large."));
    }
    let at = migrate::iso_from_ms((app.clock)());
    app.db
        .run(
            "INSERT INTO user_skill_prefs (user_id, prefs_json, updated_at) VALUES (?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET prefs_json = excluded.prefs_json, updated_at = excluded.updated_at",
            vec![SqlValue::Text(user.into()), SqlValue::Text(text.clone()), SqlValue::Text(at)],
        )
        .await
        .map_err(db_fail)?;
    Ok(ok(js::object_raw(vec![("prefs".into(), text)])))
}

async fn create(app: &App, ctx: &Ctx, user: &str) -> Result<Reply, Fail> {
    let s = validate(&body_obj(ctx)).map_err(|e| http(400, &e))?;
    if BUILTIN_IDS.contains(&s.id.as_str()) {
        return Err(http(409, "A built-in skill already has this name."));
    }
    if one(app, user, &s.id).await?.is_some() {
        return Err(http(409, "You already have a skill with this name."));
    }
    let n = app
        .db
        .get(
            "SELECT COUNT(*) AS n FROM user_skills WHERE user_id = ?",
            vec![SqlValue::Text(user.into())],
        )
        .await
        .map_err(db_fail)?
        .map_or(0, |r| js::number_of_str(&r.text("n")) as i64);
    if n >= MAX_OWN {
        return Err(http(400, "At most 50 own skills."));
    }
    let at = migrate::iso_from_ms((app.clock)());
    app.db
        .run(
            "INSERT INTO user_skills (user_id, id, name, description, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            vec![
                SqlValue::Text(user.into()),
                SqlValue::Text(s.id.clone()),
                SqlValue::Text(s.name),
                SqlValue::Text(s.description),
                SqlValue::Text(s.body),
                SqlValue::Text(at.clone()),
                SqlValue::Text(at),
            ],
        )
        .await
        .map_err(db_fail)?;
    let r = one(app, user, &s.id)
        .await?
        .ok_or_else(|| http(404, "Not found."))?;
    Ok(ok(row_json(&r)))
}

async fn update(app: &App, ctx: &Ctx, user: &str, id: &str) -> Result<Reply, Fail> {
    if one(app, user, id).await?.is_none() {
        return Err(http(404, "Not found."));
    }
    let s = validate(&body_obj(ctx)).map_err(|e| http(400, &e))?;
    let at = migrate::iso_from_ms((app.clock)());
    app.db
        .run(
            "UPDATE user_skills SET name = ?, description = ?, body = ?, updated_at = ? WHERE user_id = ? AND id = ?",
            vec![
                SqlValue::Text(s.name),
                SqlValue::Text(s.description),
                SqlValue::Text(s.body),
                SqlValue::Text(at),
                SqlValue::Text(user.into()),
                SqlValue::Text(id.into()),
            ],
        )
        .await
        .map_err(db_fail)?;
    let r = one(app, user, id)
        .await?
        .ok_or_else(|| http(404, "Not found."))?;
    Ok(ok(row_json(&r)))
}

async fn remove(app: &App, user: &str, id: &str) -> Result<Reply, Fail> {
    if one(app, user, id).await?.is_none() {
        return Err(http(404, "Not found."));
    }
    app.db
        .run(
            "DELETE FROM user_skills WHERE user_id = ? AND id = ?",
            vec![SqlValue::Text(user.into()), SqlValue::Text(id.into())],
        )
        .await
        .map_err(db_fail)?;
    Ok(ok(r#"{"ok":true}"#.to_string()))
}

pub(crate) async fn answer(app: &App, op: Op, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let u = ctx
        .user
        .as_ref()
        .ok_or_else(|| http(401, "Sign in first."))?;
    let id = m.get(1).map_or("", String::as_str);
    match op {
        Op::Get => get(app, &u.id).await,
        Op::PutPrefs => put_prefs(app, ctx, &u.id).await,
        Op::Create => create(app, ctx, &u.id).await,
        Op::Update => update(app, ctx, &u.id, id).await,
        Op::Remove => remove(app, &u.id, id).await,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clean_prefs_matches_the_node_rules() {
        let messy = json!({ "mode": "manual", "off": ["dcma", "dcma", "BAD", 7],
            "groups": [{ "name": "  A ", "ids": ["x", "Y"], "template": "health" }, { "name": "a", "ids": ["z"] }, { "name": "B", "ids": [] }, "x"],
            "used": [{ "id": "dcma", "at": "2026-12-01T00:00:00.000Z" }, { "id": "dcma", "at": "2026-12-02T00:00:00.000Z" }, { "id": "x", "at": "yesterday" }], "junk": 1 });
        assert_eq!(
            clean_prefs(&messy),
            r#"{"mode":"manual","off":["dcma"],"groups":[{"name":"A","ids":["x"],"template":"health"}],"used":[{"id":"dcma","at":"2026-12-01T00:00:00.000Z"}]}"#
        );
        assert_eq!(
            clean_prefs(&json!(null)),
            r#"{"mode":"auto","off":[],"groups":[],"used":[]}"#
        );
    }

    #[test]
    fn slug_and_validate() {
        assert_eq!(
            slug_id("  Weekly Look-ahead (Civil)! "),
            "weekly-look-ahead-civil"
        );
        assert_eq!(slug_id("***"), "");
        assert_eq!(slug_id(&"x".repeat(80)).len(), 60);
        assert!(
            iso_ok("2026-12-01T00:00:00.000Z")
                && iso_ok("2026-12-01T00:00:00Z")
                && !iso_ok("2026-12-01")
        );
        assert_eq!(
            validate(&json!({ "name": "***", "description": "x" }))
                .err()
                .unwrap_or_default(),
            "Name the skill: 1 to 60 characters with a letter or digit."
        );
        let s = validate(&json!({ "name": " Crane check ", "description": " d ", "body": " b " }));
        assert_eq!(
            s,
            Ok(Skill {
                id: "crane-check".into(),
                name: "Crane check".into(),
                description: "d".into(),
                body: "b".into()
            })
        );
    }
}
