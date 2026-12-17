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

/// The skills routes (`F206` legacy + Wave A 29+ playbooks catalog & custom `.md` folder).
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
    /// GET /api/skills/playbooks
    PlaybooksGet,
    /// POST /api/skills/playbooks
    PlaybookCreate,
    /// PUT /api/skills/playbooks/:id
    PlaybookUpdate,
    /// DELETE /api/skills/playbooks/:id
    PlaybookDelete,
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
        Op::PlaybooksGet => playbooks_get(app, &u.id).await,
        Op::PlaybookCreate => playbook_create(app, ctx, &u.id).await,
        Op::PlaybookUpdate => playbook_update(app, ctx, &u.id, id).await,
        Op::PlaybookDelete => playbook_delete(app, &u.id, id).await,
    }
}

/// Built-in scheduling playbook entry (`F206`, 29 built-ins: 19 Check + 10 Workflow).
#[derive(Debug, Clone, Copy)]
pub struct BuiltinPlaybook {
    /// Canonical slug id (also the `/command` name).
    pub id: &'static str,
    /// Display name.
    pub name: &'static str,
    /// Short summary shown in the Skills table.
    pub description: &'static str,
    /// `"Check"` or `"Workflow"`.
    pub kind: &'static str,
    /// When a planner should run this playbook.
    pub use_when: &'static str,
    /// Default request template sent to Chat.
    pub request: &'static str,
    /// Legacy preset aliases mapped to this playbook.
    pub aliases: &'static [&'static str],
}

/// All 29 built-in scheduling playbooks (19 Check + 10 Workflow).
pub const BUILTIN_PLAYBOOKS: &[BuiltinPlaybook] = &[
    // ---- 19 Check playbooks ----
    BuiltinPlaybook {
        id: "logic-health-check",
        name: "Logic health check",
        description: "Checks the network: open ends, lags, relationship types, constraints, float",
        kind: "Check",
        use_when: "Before issuing a baseline, monthly update, or client submission.",
        request: "Run a full DCMA 14-point and logic health check on the open schedule.",
        aliases: &["dcma"],
    },
    BuiltinPlaybook {
        id: "schedule-review",
        name: "Schedule review",
        description: "Senior scheduler fresh-eyes read of the whole schedule structure",
        kind: "Check",
        use_when: "Reviewing a newly received or imported schedule for structural quality.",
        request: "Give me a senior scheduler fresh-eyes review of WBS, logic, calendars, and risks.",
        aliases: &[],
    },
    BuiltinPlaybook {
        id: "near-critical-paths",
        name: "Near-critical paths",
        description: "Ranks chains of work into finish or a milestone by total float",
        kind: "Check",
        use_when: "Identifying secondary paths within 10 working days of becoming critical.",
        request: "List the top near-critical paths into project finish ranked by total float.",
        aliases: &[],
    },
    BuiltinPlaybook {
        id: "update-review",
        name: "Update review",
        description: "What changed since the last update or baseline: dates, float, logic",
        kind: "Check",
        use_when: "Auditing a contractor or period progress update against the prior cut-off.",
        request: "Compare the current schedule against the baseline and list date, float, and logic changes.",
        aliases: &["compare"],
    },
    BuiltinPlaybook {
        id: "critical-path-explained",
        name: "Critical path explained",
        description: "What drives the finish and why, in field words: chain of activities",
        kind: "Check",
        use_when: "Explaining the driving chain to project leadership or site engineers.",
        request: "Explain the critical path driving project finish in plain field terms with dates and float.",
        aliases: &["critical"],
    },
    BuiltinPlaybook {
        id: "float-constraint-review",
        name: "Float and constraint review",
        description: "Negative float, hard constraints, and where float is held back",
        kind: "Check",
        use_when: "Investigating negative float or hard Must Finish / Mandatory dates.",
        request: "Audit all negative float activities and hard constraints holding back the schedule.",
        aliases: &[],
    },
    BuiltinPlaybook {
        id: "baseline-variance",
        name: "Baseline variance",
        description: "Slips against the baseline ranked by milestone and finish consequence",
        kind: "Check",
        use_when: "Measuring finish and key milestone slippage against the approved baseline.",
        request: "Rank the biggest baseline variances and their impact on key milestones.",
        aliases: &[],
    },
    BuiltinPlaybook {
        id: "look-ahead",
        name: "Look-ahead",
        description: "Next 2, 3 or 6 weeks of work by area: what is in progress or starting",
        kind: "Check",
        use_when: "Preparing weekly coordination and site readiness meetings.",
        request: "Build a 3-week look-ahead grouped by WBS showing active and starting work.",
        aliases: &["lookahead"],
    },
    BuiltinPlaybook {
        id: "resource-loading-review",
        name: "Resource loading review",
        description: "Peaks and overallocation per resource, and what levelling fixes",
        kind: "Check",
        use_when: "Checking crew, vessel, or crane peaks before committing to a plan.",
        request: "Check resource loading peaks and overallocations and explain what levelling improves.",
        aliases: &[],
    },
    BuiltinPlaybook {
        id: "milestone-status",
        name: "Milestone status",
        description: "Each milestone date, float, move since baseline, and driving chain",
        kind: "Check",
        use_when: "Preparing an executive milestone tracker or monthly PMR.",
        request: "Summarise all milestones with forecast date, total float, baseline variance, and driver.",
        aliases: &[],
    },
    BuiltinPlaybook {
        id: "why-late-driver",
        name: "Why late & driving path",
        description: "Traces the exact driving predecessors causing a late milestone or finish",
        kind: "Check",
        use_when: "Answering why a specific milestone or project finish slipped.",
        request: "Trace the driving path to project finish and identify the top delay drivers.",
        aliases: &["why-late"],
    },
    BuiltinPlaybook {
        id: "open-ends-audit",
        name: "Open ends & dangling logic",
        description: "Finds missing predecessors, missing successors, and start-to-start dangles",
        kind: "Check",
        use_when: "Cleaning up broken network logic before CPM or Monte Carlo runs.",
        request: "Find all open-ended and dangling activities and propose clean logic ties.",
        aliases: &["fix-ends"],
    },
    BuiltinPlaybook {
        id: "high-duration-lags",
        name: "High duration & lag audit",
        description: "Flags long-duration tasks (>44 d), negative lags (leads), and excessive lags",
        kind: "Check",
        use_when: "Checking DCMA high-duration and lead/lag compliance.",
        request: "List activities with duration over 44 days, negative lags, or excessive positive lags.",
        aliases: &[],
    },
    BuiltinPlaybook {
        id: "calendar-conflicts",
        name: "Calendar & working-day audit",
        description: "Detects mismatched calendars across linked activities and holiday traps",
        kind: "Check",
        use_when: "Debugging unexpected float jumps or weekend/holiday date shifts.",
        request: "Audit calendar assignments across critical and near-critical chains for mismatches.",
        aliases: &[],
    },
    BuiltinPlaybook {
        id: "out-of-sequence-progress",
        name: "Out-of-sequence progress",
        description: "Identifies started or finished work whose predecessors are incomplete",
        kind: "Check",
        use_when: "Validating Retained Logic vs Progress Override during a status update.",
        request: "Find all out-of-sequence progress items and compare Retained Logic impact.",
        aliases: &[],
    },
    BuiltinPlaybook {
        id: "evm-performance-check",
        name: "Earned value (CPI / SPI)",
        description: "Computes schedule and cost performance indices, SV, CV, and EAC trends",
        kind: "Check",
        use_when: "Reviewing project controls KPIs for monthly reporting.",
        request: "Summarise earned value CPI, SPI, SV, CV, and forecast completion trend.",
        aliases: &[],
    },
    BuiltinPlaybook {
        id: "cost-variance-review",
        name: "Cost & cash-flow variance",
        description: "Highlights WBS cost overruns, S-curve variance, and crash slope options",
        kind: "Check",
        use_when: "Reviewing time-cost trade-offs or budget pressure by WBS.",
        request: "Review cost variance by WBS and identify the cheapest crash candidates.",
        aliases: &[],
    },
    BuiltinPlaybook {
        id: "spider-parity-check",
        name: "Spider CPM & RSC parity",
        description: "Verifies Spider Project CPM, resource critical path, volume lags, and skills",
        kind: "Check",
        use_when: "Importing or comparing a Spider Project (.sprj / JSON) schedule.",
        request: "Check Spider Project CPM/RSC parity, volume lags, and skill assignments.",
        aliases: &[],
    },
    BuiltinPlaybook {
        id: "p6-xer-integrity",
        name: "P6 XER & baseline integrity",
        description: "Checks P6 XER calendars, relationships, constraints, and baseline links",
        kind: "Check",
        use_when: "Importing or exporting a Primavera P6 .xer schedule.",
        request: "Verify P6 XER import integrity, calendars, constraints, and baseline alignment.",
        aliases: &[],
    },
    // ---- 10 Workflow playbooks ----
    BuiltinPlaybook {
        id: "build-schedule-scope",
        name: "Build a schedule from a scope",
        description: "Staged interview from scope statement to calculated CPM schedule",
        kind: "Workflow",
        use_when: "Starting a new project schedule from a scope brief or WBS outline.",
        request: "Guide me through building a structured CPM schedule from a scope statement.",
        aliases: &[],
    },
    BuiltinPlaybook {
        id: "what-if-options",
        name: "What-if options",
        description: "Tries one lever at a time on a dry-run copy (logic, durations, crews)",
        kind: "Workflow",
        use_when: "Exploring schedule options without altering the live working schedule.",
        request: "Test what-if schedule levers on a dry-run copy and compare finish dates.",
        aliases: &["delay"],
    },
    BuiltinPlaybook {
        id: "status-meeting-pack",
        name: "Status meeting pack",
        description: "Status outputs: schedule summary, S-curve, earned value & milestone table",
        kind: "Workflow",
        use_when: "Assembling weekly or monthly client and leadership status packs.",
        request: "Prepare a complete status meeting pack with summary, milestones, and key risks.",
        aliases: &["summary"],
    },
    BuiltinPlaybook {
        id: "time-impact-change",
        name: "Time impact of a change",
        description: "Inserts a fragnet for a change or delay event into a copy for TIA",
        kind: "Workflow",
        use_when: "Quantifying Extension of Time (EoT) impact for a change order or delay.",
        request: "Insert a delay fragnet into a dry-run copy and compute the Time Impact Analysis delta.",
        aliases: &["insert"],
    },
    BuiltinPlaybook {
        id: "schedule-acceleration",
        name: "Schedule acceleration & crashing",
        description: "Ranks critical activities by drag and crash slope to recover finish date",
        kind: "Workflow",
        use_when: "Needing to pull back a late finish date at minimum cost.",
        request: "Find the best acceleration and crashing levers to recover the finish date.",
        aliases: &["accelerate"],
    },
    BuiltinPlaybook {
        id: "weather-downtime-scenario",
        name: "Weather downtime scenario",
        description: "Applies seasonal weather or marine downtime windows on a dry-run copy",
        kind: "Workflow",
        use_when: "Testing monsoon, winter, or offshore marine weather exposure.",
        request: "Model a weather downtime scenario on critical outdoor/marine activities.",
        aliases: &["weather"],
    },
    BuiltinPlaybook {
        id: "weather-risk-qsra",
        name: "Weather risk & Monte Carlo QSRA",
        description: "Runs QSRA uncertainty and weather events to report P50/P80/P90 finish",
        kind: "Workflow",
        use_when: "Setting schedule contingency and ranking tornado sensitivity drivers.",
        request: "Run a QSRA risk assessment and report P50, P80, P90 finish and top risk drivers.",
        aliases: &["weather-risk-mc"],
    },
    BuiltinPlaybook {
        id: "productivity-impact",
        name: "Productivity & crew-rate impact",
        description: "Models labour or equipment productivity drop across selected WBS/tags",
        kind: "Workflow",
        use_when: "Assessing impact of lower crew output or congestion on durations.",
        request: "Model a productivity drop on the target activities and show the finish impact.",
        aliases: &["productivity"],
    },
    BuiltinPlaybook {
        id: "resource-levelling-plan",
        name: "Resource levelling & smoothing",
        description: "Levels overloaded crews/vessels and compares unlevelled vs levelled finish",
        kind: "Workflow",
        use_when: "Resolving resource overallocations while minimising makespan growth.",
        request: "Level resources and compare the unlevelled vs levelled finish date and peaks.",
        aliases: &["level"],
    },
    BuiltinPlaybook {
        id: "recovery-schedule-plan",
        name: "Recovery schedule plan",
        description: "Combines fast-tracking, logic resequencing, and extra crews in a dry-run plan",
        kind: "Workflow",
        use_when: "Producing a formal recovery schedule after a major milestone slip.",
        request: "Propose a dry-run recovery schedule combining resequencing and crew adjustments.",
        aliases: &[],
    },
];

fn test_playbooks_dir_slot() -> &'static std::sync::Mutex<Option<std::path::PathBuf>> {
    static SLOT: std::sync::OnceLock<std::sync::Mutex<Option<std::path::PathBuf>>> =
        std::sync::OnceLock::new();
    SLOT.get_or_init(|| std::sync::Mutex::new(None))
}

/// Safe test override for the custom `.md` playbooks folder without `unsafe` `set_var`.
pub fn set_test_playbooks_dir(dir: Option<std::path::PathBuf>) {
    if let Ok(mut g) = test_playbooks_dir_slot().lock() {
        *g = dir;
    }
}

fn playbooks_dir() -> (std::path::PathBuf, String) {
    if let Ok(g) = test_playbooks_dir_slot().lock()
        && let Some(ref p) = *g
    {
        return (p.clone(), p.to_string_lossy().to_string());
    }
    if let Ok(d) = std::env::var("SOLV_PLAYBOOKS_DIR")
        && !d.trim().is_empty()
    {
        return (std::path::PathBuf::from(&d), d);
    }
    let home = std::env::var("SOLV_TEST_HOME")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .or_else(|| std::env::var("HOME").ok().filter(|s| !s.trim().is_empty()))
        .unwrap_or_else(|| ".".into());
    (
        std::path::PathBuf::from(home)
            .join(".solvarium")
            .join("playbooks"),
        "~/.solvarium/playbooks".into(),
    )
}

fn parse_markdown_playbook(stem: &str, raw: &str) -> Option<Value> {
    let id = slug_id(stem);
    if !id_ok(&id) {
        return None;
    }
    let mut name = stem.replace(['-', '_'], " ");
    let mut kind = "Check".to_string();
    let mut desc = String::new();
    let mut use_when = String::new();
    let mut request = String::new();
    for line in raw.lines() {
        let t = line.trim();
        if let Some(h) = t.strip_prefix("# ") {
            if !h.trim().is_empty() {
                name = h.trim().to_string();
            }
        } else if let Some(k) = t.strip_prefix("Kind:") {
            let kv = k.trim();
            if kv.eq_ignore_ascii_case("workflow") {
                kind = "Workflow".into();
            }
        } else if let Some(u) = t.strip_prefix("Use when:") {
            use_when = u.trim().to_string();
        } else if let Some(r) = t.strip_prefix("Request:") {
            request = r.trim().to_string();
        } else if desc.is_empty() && !t.is_empty() && !t.starts_with('#') && !t.starts_with("---") {
            desc = t.to_string();
        }
    }
    if desc.is_empty() {
        desc = format!("Custom .md playbook (/{id})");
    }
    if request.is_empty() {
        request = raw.trim().to_string();
    }
    Some(json!({
        "id": id,
        "command": format!("/{id}"),
        "name": name,
        "description": desc,
        "kind": kind,
        "source": "User",
        "fromFolder": true,
        "useWhen": use_when,
        "request": request,
        "body": raw.trim(),
        "aliases": [],
    }))
}

fn load_folder_playbooks(dir: &std::path::Path) -> Vec<Value> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return vec![];
    };
    let mut out = vec![];
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let is_md = path
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|e| e.eq_ignore_ascii_case("md"));
        if !is_md {
            continue;
        }
        let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        if stem.contains("..") || stem.contains('/') || stem.contains('\\') {
            continue;
        }
        if let Ok(raw) = std::fs::read_to_string(&path)
            && raw.len() <= 32_000
            && let Some(pb) = parse_markdown_playbook(stem, &raw)
        {
            out.push(pb);
        }
    }
    out.sort_by(|a, b| {
        a["id"]
            .as_str()
            .unwrap_or("")
            .cmp(b["id"].as_str().unwrap_or(""))
    });
    out
}

fn is_builtin_playbook_id(id: &str) -> bool {
    BUILTIN_PLAYBOOKS.iter().any(|b| b.id == id)
}

async fn playbooks_get(app: &App, user: &str) -> Result<Reply, Fail> {
    let own_rows = app
        .db
        .all(
            &format!("SELECT {COLUMNS} FROM user_skills WHERE user_id = ? ORDER BY created_at, id"),
            vec![SqlValue::Text(user.into())],
        )
        .await
        .map_err(db_fail)?;

    let mut own_map: std::collections::BTreeMap<String, &Row> = std::collections::BTreeMap::new();
    for r in &own_rows {
        own_map.insert(r.text("id"), r);
    }

    let mut list: Vec<Value> = Vec::with_capacity(BUILTIN_PLAYBOOKS.len() + own_rows.len());
    for b in BUILTIN_PLAYBOOKS {
        if let Some(ov) = own_map.remove(b.id) {
            list.push(json!({
                "id": b.id,
                "command": format!("/{}", b.id),
                "name": ov.text("name"),
                "description": ov.text("description"),
                "kind": b.kind,
                "source": "Customized",
                "fromFolder": false,
                "useWhen": b.use_when,
                "request": if ov.text("body").is_empty() { b.request.to_string() } else { ov.text("body") },
                "body": ov.text("body"),
                "aliases": b.aliases,
                "updatedAt": ov.text("updated_at"),
            }));
        } else {
            list.push(json!({
                "id": b.id,
                "command": format!("/{}", b.id),
                "name": b.name,
                "description": b.description,
                "kind": b.kind,
                "source": "Built-in",
                "fromFolder": false,
                "useWhen": b.use_when,
                "request": b.request,
                "body": b.request,
                "aliases": b.aliases,
            }));
        }
    }

    for (id, r) in own_map {
        list.push(json!({
            "id": id,
            "command": format!("/{id}"),
            "name": r.text("name"),
            "description": r.text("description"),
            "kind": "Workflow",
            "source": "User",
            "fromFolder": false,
            "useWhen": "",
            "request": r.text("body"),
            "body": r.text("body"),
            "aliases": [],
            "updatedAt": r.text("updated_at"),
        }));
    }

    let (dir_path, display_dir) = playbooks_dir();
    let folder_items = load_folder_playbooks(&dir_path);
    for fp in folder_items {
        let fid = fp["id"].as_str().unwrap_or("");
        if !list.iter().any(|x| x["id"].as_str() == Some(fid)) {
            list.push(fp);
        }
    }

    let check_count = BUILTIN_PLAYBOOKS
        .iter()
        .filter(|b| b.kind == "Check")
        .count();
    let workflow_count = BUILTIN_PLAYBOOKS
        .iter()
        .filter(|b| b.kind == "Workflow")
        .count();

    Ok(ok(json!({
        "playbooksDir": display_dir,
        "count": list.len(),
        "builtinCount": BUILTIN_PLAYBOOKS.len(),
        "checkCount": check_count,
        "workflowCount": workflow_count,
        "playbooks": list,
    })
    .to_string()))
}

async fn playbook_create(app: &App, ctx: &Ctx, user: &str) -> Result<Reply, Fail> {
    let b = body_obj(ctx);
    let s = validate(&b).map_err(|e| http(400, &e))?;
    if is_builtin_playbook_id(&s.id) || BUILTIN_IDS.contains(&s.id.as_str()) {
        return Err(http(409, "A built-in playbook already has this name."));
    }
    if one(app, user, &s.id).await?.is_some() {
        return Err(http(409, "You already have a playbook with this name."));
    }
    let kind = match b.get("kind").and_then(Value::as_str) {
        Some("Check") => "Check",
        _ => "Workflow",
    };
    let use_when = b
        .get("useWhen")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    let save_to_folder = b
        .get("saveToFolder")
        .and_then(Value::as_bool)
        .unwrap_or(false);

    if save_to_folder {
        let (dir_path, _) = playbooks_dir();
        if !id_ok(&s.id) {
            return Err(http(400, "Invalid playbook filename."));
        }
        let file_path = dir_path.join(format!("{}.md", s.id));
        let md = format!(
            "# {}\nKind: {}\nUse when: {}\nRequest: {}\n\n{}\n",
            s.name, kind, use_when, s.body, s.description
        );
        crate::routes::ai::write_atomic_file(&file_path, md.as_bytes())
            .map_err(|e| http(500, &e))?;
    }

    let at = migrate::iso_from_ms((app.clock)());
    app.db
        .run(
            "INSERT INTO user_skills (user_id, id, name, description, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            vec![
                SqlValue::Text(user.into()),
                SqlValue::Text(s.id.clone()),
                SqlValue::Text(s.name.clone()),
                SqlValue::Text(s.description.clone()),
                SqlValue::Text(s.body.clone()),
                SqlValue::Text(at.clone()),
                SqlValue::Text(at.clone()),
            ],
        )
        .await
        .map_err(db_fail)?;

    Ok(ok(json!({
        "id": s.id,
        "command": format!("/{}", s.id),
        "name": s.name,
        "description": s.description,
        "kind": kind,
        "source": "User",
        "fromFolder": save_to_folder,
        "useWhen": use_when,
        "request": s.body,
        "body": s.body,
        "updatedAt": at,
    })
    .to_string()))
}

async fn playbook_update(app: &App, ctx: &Ctx, user: &str, id: &str) -> Result<Reply, Fail> {
    if !id_ok(id) {
        return Err(http(400, "Invalid playbook id."));
    }
    let b = body_obj(ctx);
    let s = validate(&b).map_err(|e| http(400, &e))?;
    let at = migrate::iso_from_ms((app.clock)());
    let is_builtin = is_builtin_playbook_id(id);
    if one(app, user, id).await?.is_some() {
        app.db
            .run(
                "UPDATE user_skills SET name = ?, description = ?, body = ?, updated_at = ? WHERE user_id = ? AND id = ?",
                vec![
                    SqlValue::Text(s.name.clone()),
                    SqlValue::Text(s.description.clone()),
                    SqlValue::Text(s.body.clone()),
                    SqlValue::Text(at.clone()),
                    SqlValue::Text(user.into()),
                    SqlValue::Text(id.into()),
                ],
            )
            .await
            .map_err(db_fail)?;
    } else if is_builtin {
        app.db
            .run(
                "INSERT INTO user_skills (user_id, id, name, description, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                vec![
                    SqlValue::Text(user.into()),
                    SqlValue::Text(id.into()),
                    SqlValue::Text(s.name.clone()),
                    SqlValue::Text(s.description.clone()),
                    SqlValue::Text(s.body.clone()),
                    SqlValue::Text(at.clone()),
                    SqlValue::Text(at.clone()),
                ],
            )
            .await
            .map_err(db_fail)?;
    } else {
        return Err(http(404, "Not found."));
    }
    Ok(ok(json!({
        "id": id,
        "command": format!("/{id}"),
        "name": s.name,
        "description": s.description,
        "source": if is_builtin { "Customized" } else { "User" },
        "request": s.body,
        "body": s.body,
        "updatedAt": at,
    })
    .to_string()))
}

async fn playbook_delete(app: &App, user: &str, id: &str) -> Result<Reply, Fail> {
    if !id_ok(id) {
        return Err(http(400, "Invalid playbook id."));
    }
    let has_row = one(app, user, id).await?.is_some();
    let (dir_path, _) = playbooks_dir();
    let md_path = dir_path.join(format!("{id}.md"));
    let has_file = md_path.exists();

    if !has_row && !has_file {
        if is_builtin_playbook_id(id) {
            return Err(http(
                400,
                "Built-in playbooks cannot be deleted (customize them to override).",
            ));
        }
        return Err(http(404, "Not found."));
    }
    if has_row {
        app.db
            .run(
                "DELETE FROM user_skills WHERE user_id = ? AND id = ?",
                vec![SqlValue::Text(user.into()), SqlValue::Text(id.into())],
            )
            .await
            .map_err(db_fail)?;
    }
    if has_file {
        let _ = std::fs::remove_file(&md_path);
    }
    Ok(ok(json!({
        "ok": true,
        "id": id,
        "resetToBuiltin": is_builtin_playbook_id(id),
    })
    .to_string()))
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
