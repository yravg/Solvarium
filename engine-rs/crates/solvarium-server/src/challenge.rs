//! Port of `server/challenge.mjs` and the server half of `app/src/community/challenge.js` (COM-010): GET /api/challenge,
//! GET /api/challenge/:id/board, POST /api/challenge/:id/entries. Every stored order is replayed through plain AIRL on the challenge
//! project (the makespan column is never trusted). The three projects are the JS engine's (`buildJ30`, `buildJ120`,
//! `buildConstruction`), exported by `app/scripts/gen-server-rs-data.mjs` into `data/challenges.json`; the parity gate fails when the
//! file drifts from engine.js. AIRL and makeOrder are the engine crates' (`solvarium-airl`), used read-only.
//! Known difference: an order that names every activity once but does not schedule answers the Rust engine's error text
//! (`AirlError`), which may word a precedence loop or a resource that never fits differently from engine.js.

use crate::db::{Row, SqlValue};
use crate::hardening::js_regex;
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::routes::Port;
use crate::{crypto, js, migrate};
use serde_json::{Value, json};
use solvarium_airl::{Rule, airl, make_order, project_from_json};
use solvarium_cpm::Project;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

const DATA: &str = include_str!("../data/challenges.json");
const RATE: (i64, i64) = (30, 3_600_000);
const BOARD_MAX: usize = 500;
const REF: &str = r"^x:[a-z0-9.-]{1,120}\/[\w.-]{1,60}@[\w.+-]{1,40}#[0-9a-f]{8}$";

/// One challenge: its id, label, the engine project and the reference values of its JSON.
pub struct Challenge {
    id: String,
    label: String,
    project: Project,
    ref_optimal: Value,
    ref_cpm: Value,
}

/// The challenges in CHALLENGES order; `Err` when the embedded file does not load (every route then answers 500).
pub fn challenges() -> Result<&'static [Challenge], String> {
    static ALL: OnceLock<Result<Vec<Challenge>, String>> = OnceLock::new();
    ALL.get_or_init(|| {
        let doc: Value = serde_json::from_str(DATA).map_err(|e| format!("challenges.json: {e}"))?;
        doc["challenges"]
            .as_array()
            .ok_or("challenges.json: no challenges")?
            .iter()
            .map(|c| {
                let p = &c["project"];
                let null_if_missing = |k: &str| c.get(k).cloned().unwrap_or(Value::Null);
                Ok(Challenge {
                    id: c["id"].as_str().unwrap_or_default().to_string(),
                    label: c["label"].as_str().unwrap_or_default().to_string(),
                    project: project_from_json(p).map_err(|e| format!("challenges.json: {e}"))?,
                    ref_optimal: null_if_missing("refOptimal"),
                    ref_cpm: null_if_missing("refCPM"),
                })
            })
            .collect()
    })
    .as_ref()
    .map(Vec::as_slice)
    .map_err(Clone::clone)
}

fn by_id(id: &str) -> Result<Option<&'static Challenge>, Fail> {
    Ok(challenges()
        .map_err(Fail::Internal)?
        .iter()
        .find(|c| c.id == id))
}

/// `textHash(text)` of engineHost.js: FNV-1a 32 over UTF-16 code units, 8 hex characters.
pub fn text_hash(text: &str) -> String {
    let mut h: u32 = 0x811c_9dc5;
    for u in text.encode_utf16() {
        h ^= u32::from(u);
        h = h.wrapping_mul(0x0100_0193);
    }
    format!("{h:08x}")
}

/// `replay(id, order)`: `Ok(makespan in working days)` or `Err(error)`.
pub fn replay(c: &Challenge, order: Option<&[Value]>) -> Result<i64, String> {
    let acts = &c.project.activities;
    let n = acts.len();
    let Some(order) = order.filter(|o| o.len() == n) else {
        return Err(format!("the order must list every activity once ({n})"));
    };
    let index: HashMap<&str, usize> = acts
        .iter()
        .enumerate()
        .map(|(i, a)| (a.id.as_str(), i))
        .collect();
    let mut seen = vec![false; n];
    let mut idx = Vec::with_capacity(n);
    for x in order {
        let hit = x.as_str().and_then(|s| index.get(s).copied());
        match hit {
            Some(i) if !seen[i] => {
                seen[i] = true;
                idx.push(i);
            }
            _ => {
                let s = js::slice_utf16(&js::string_of(x), 40);
                return Err(format!(
                    "the order names \"{s}\" twice or it is no activity"
                ));
            }
        }
    }
    airl(&c.project, &idx).map(|r| r.makespan_wd).map_err(|e| {
        let m = e.to_string();
        if m.is_empty() {
            "the order does not schedule".into()
        } else {
            m
        }
    })
}

/// `challengeInfo(id)` as JSON text.
fn info(c: &Challenge) -> Result<String, Fail> {
    let base = |rule: Rule| -> Result<Value, Fail> {
        let order = make_order(&c.project, rule, 1).map_err(|e| Fail::Internal(e.to_string()))?;
        let ids: Vec<Value> = order
            .iter()
            .map(|&i| json!(c.project.activities[i].id))
            .collect();
        Ok(replay(c, Some(&ids)).map_or(Value::Null, |m| json!(m)))
    };
    let baseline = js::object(vec![
        ("LST".into(), base(Rule::Lst)?),
        ("MTS".into(), base(Rule::Mts)?),
    ]);
    Ok(js::object_raw(vec![
        ("id".into(), json!(c.id).to_string()),
        ("label".into(), json!(c.label).to_string()),
        ("activities".into(), c.project.activities.len().to_string()),
        ("refOptimal".into(), c.ref_optimal.to_string()),
        ("refCPM".into(), c.ref_cpm.to_string()),
        ("baseline".into(), baseline),
    ]))
}

fn info_cached(c: &'static Challenge) -> Result<String, Fail> {
    static INFO: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();
    let m = INFO.get_or_init(Mutex::default);
    if let Some(v) = m.lock().ok().and_then(|g| g.get(&c.id).cloned()) {
        return Ok(v);
    }
    let v = info(c)?;
    if let Ok(mut g) = m.lock() {
        g.insert(c.id.clone(), v.clone());
    }
    Ok(v)
}

struct BoardRow {
    id: String,
    label: String,
    rule_ref: String,
    makespan: i64,
    at: String,
    author: String,
    rank: usize,
}

/// `rankBoard(id, entries)` over the stored rows: `(rows, hash)`.
fn rank_board(c: &Challenge, rows: &[Row]) -> (Vec<BoardRow>, String) {
    let mut out = Vec::new();
    for r in rows {
        let order: Option<Vec<Value>> = serde_json::from_str::<Value>(&r.text("order_json"))
            .ok()
            .and_then(|v| v.as_array().cloned());
        if let Ok(makespan) = replay(c, order.as_deref()) {
            let or_empty = |k: &str| match r.get(k) {
                Some(SqlValue::Text(s)) => s.clone(),
                Some(SqlValue::Integer(i)) if *i != 0 => i.to_string(),
                _ => String::new(),
            };
            out.push(BoardRow {
                id: r.text("id"),
                label: or_empty("label"),
                rule_ref: or_empty("rule_ref"),
                makespan,
                at: or_empty("created_at"),
                author: or_empty("name"),
                rank: 0,
            });
        }
    }
    let cmp16 = |a: &str, b: &str| a.encode_utf16().cmp(b.encode_utf16());
    out.sort_by(|a, b| {
        a.makespan
            .cmp(&b.makespan)
            .then_with(|| cmp16(&a.at, &b.at))
            .then_with(|| cmp16(&a.id, &b.id))
    });
    for i in 0..out.len() {
        out[i].rank = if i > 0 && out[i - 1].makespan == out[i].makespan {
            out[i - 1].rank
        } else {
            i + 1
        };
    }
    let pairs: Vec<Value> = out.iter().map(|r| json!([r.id, r.makespan])).collect();
    let hash = text_hash(&Value::Array(pairs).to_string());
    (out, hash)
}

fn row_json(r: &BoardRow) -> String {
    js::object(vec![
        ("id".into(), json!(r.id)),
        ("label".into(), json!(r.label)),
        ("ruleRef".into(), json!(r.rule_ref)),
        ("makespan".into(), json!(r.makespan)),
        ("at".into(), json!(r.at)),
        ("author".into(), json!(r.author)),
        ("rank".into(), json!(r.rank)),
    ])
}

async fn board_of(app: &App, c: &Challenge) -> Result<(Vec<BoardRow>, String), Fail> {
    let rows = app
        .db
        .all(
            "SELECT e.id, e.label, e.rule_ref, e.order_json, e.created_at, u.name FROM challenge_entries e LEFT JOIN users u ON u.id = e.user_id WHERE e.challenge = ?",
            vec![SqlValue::Text(c.id.clone())],
        )
        .await
        .map_err(|e| Fail::Internal(e.to_string()))?;
    let (mut rows, hash) = rank_board(c, &rows);
    rows.truncate(BOARD_MAX);
    Ok((rows, hash))
}

fn http(status: u16, message: &str) -> Fail {
    Fail::Http {
        status,
        message: message.to_string(),
    }
}

fn ok(body: String) -> Reply {
    Reply {
        status: 200,
        body: Some(body),
        headers: vec![],
    }
}

async fn submit(app: &App, ctx: &Ctx, c: &Challenge) -> Result<Reply, Fail> {
    let u = ctx
        .user
        .as_ref()
        .ok_or_else(|| http(401, "Sign in first."))?;
    let b = match &ctx.body {
        Value::Null => {
            return Err(Fail::Internal(
                "TypeError: Cannot read properties of null (reading 'label')".into(),
            ));
        }
        v => v,
    };
    let get = |k: &str| b.as_object().and_then(|o| o.get(k));
    let label = get("label")
        .and_then(Value::as_str)
        .map(js::trim)
        .unwrap_or("");
    if label.is_empty() || js::utf16_len(label) > 80 {
        return Err(http(400, "Give the entry a name of at most 80 characters."));
    }
    let rule_ref = match get("ruleRef") {
        None | Some(Value::Null) => String::new(),
        Some(Value::String(s)) if s.is_empty() => String::new(),
        Some(v) => js::string_of(v),
    };
    let re = js_regex(REF).map_err(|e| Fail::Internal(e.to_string()))?;
    if !rule_ref.is_empty() && !re.is_match(rule_ref.as_bytes()) {
        return Err(http(
            400,
            "ruleRef must look like x:<key>/<rule>@<version>#<hash>.",
        ));
    }
    let claimed = match get("makespan") {
        Some(Value::Number(n)) => n.as_f64().filter(|f| f.fract() == 0.0 && f.is_finite()),
        _ => None,
    }
    .ok_or_else(|| {
        http(
            400,
            "makespan must be the finish you got, in whole working days.",
        )
    })?;
    let order: Option<Vec<Value>> = get("order")
        .and_then(Value::as_array)
        .map(|a| a.iter().map(|x| Value::String(js::string_of(x))).collect());
    let makespan = replay(c, order.as_deref()).map_err(|e| http(400, &e))?;
    if makespan as f64 != claimed {
        let message = format!(
            "The order replays to {makespan} days, not {}.",
            js::number_json(claimed)
        );
        return Err(Fail::Refused {
            status: 422,
            body: js::object_raw(vec![
                ("error".into(), json!(message).to_string()),
                ("code".into(), "\"MISMATCH\"".into()),
                ("makespan".into(), makespan.to_string()),
            ]),
        });
    }
    let now = (app.clock)();
    let (at, since) = (
        migrate::iso_from_ms(now),
        migrate::iso_from_ms(now - RATE.1),
    );
    let uid = SqlValue::Text(u.id.clone());
    let n = app
        .db
        .get(
            "SELECT COUNT(*) AS n FROM challenge_entries WHERE user_id = ? AND created_at > ?",
            vec![uid.clone(), SqlValue::Text(since)],
        )
        .await
        .map_err(|e| Fail::Internal(e.to_string()))?
        .and_then(|r| r.get("n").and_then(SqlValue::as_i64))
        .unwrap_or(0);
    if n >= RATE.0 {
        return Err(http(429, "You can post 30 entries an hour."));
    }
    let order: Vec<String> = order
        .unwrap_or_default()
        .iter()
        .map(js::string_of)
        .collect();
    let hash = text_hash(&order.join("\n"));
    let cid = SqlValue::Text(c.id.clone());
    let dup = app
        .db
        .get(
            "SELECT 1 FROM challenge_entries WHERE challenge = ? AND user_id = ? AND order_hash = ?",
            vec![cid.clone(), uid.clone(), SqlValue::Text(hash.clone())],
        )
        .await
        .map_err(|e| Fail::Internal(e.to_string()))?;
    if dup.is_some() {
        return Err(http(409, "You posted this order already."));
    }
    let entry_id = crypto::uuid_v4().map_err(|e| Fail::Internal(e.to_string()))?;
    let rule = if rule_ref.is_empty() {
        SqlValue::Null
    } else {
        SqlValue::Text(rule_ref)
    };
    app.db
        .run(
            "INSERT INTO challenge_entries (id, challenge, user_id, label, rule_ref, order_json, order_hash, makespan, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            vec![
                SqlValue::Text(entry_id.clone()),
                cid,
                uid,
                SqlValue::Text(label.to_string()),
                rule,
                SqlValue::Text(json!(order).to_string()),
                SqlValue::Text(hash),
                SqlValue::Integer(makespan),
                SqlValue::Text(at),
            ],
        )
        .await
        .map_err(|e| Fail::Internal(e.to_string()))?;
    let (rows, hash) = board_of(app, c).await?;
    let row = rows.iter().find(|r| r.id == entry_id);
    let entry = row.map_or_else(
        || {
            js::object(vec![
                ("id".into(), json!(entry_id)),
                ("makespan".into(), json!(makespan)),
            ])
        },
        row_json,
    );
    Ok(ok(js::object_raw(vec![
        ("entry".into(), entry),
        (
            "rank".into(),
            row.map_or_else(|| "null".into(), |r| r.rank.to_string()),
        ),
        ("hash".into(), json!(hash).to_string()),
    ])))
}

/// The challenge routes; `m` holds the capture groups.
pub(crate) async fn answer(app: &App, port: Port, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    if ctx.user.is_none() {
        return Err(http(401, "Sign in first."));
    }
    if port == Port::ChallengeList {
        let counts = app
            .db
            .all(
                "SELECT challenge, COUNT(*) AS n FROM challenge_entries GROUP BY challenge",
                vec![],
            )
            .await
            .map_err(|e| Fail::Internal(e.to_string()))?;
        let mut items = Vec::new();
        for c in challenges().map_err(Fail::Internal)? {
            let n = counts
                .iter()
                .find(|r| r.text("challenge") == c.id)
                .and_then(|r| r.get("n").and_then(SqlValue::as_i64))
                .unwrap_or(0);
            let i = info_cached(c)?;
            items.push(format!(
                "{},\"entries\":{n}}}",
                i.strip_suffix('}').unwrap_or(&i)
            ));
        }
        return Ok(ok(format!("{{\"challenges\":[{}]}}", items.join(","))));
    }
    let id = m.get(1).map_or("", String::as_str);
    let c = by_id(id)?.ok_or_else(|| http(404, "Not found."))?;
    let challenge = info_cached(c)?;
    match port {
        Port::ChallengeBoard => {
            let (rows, hash) = board_of(app, c).await?;
            let rows: Vec<String> = rows.iter().map(row_json).collect();
            Ok(ok(js::object_raw(vec![
                ("challenge".into(), challenge),
                ("rows".into(), format!("[{}]", rows.join(","))),
                ("hash".into(), json!(hash).to_string()),
            ])))
        }
        _ => submit(app, ctx, c).await,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn engine_numbers_equal_engine_js() {
        let all = challenges().unwrap();
        let want = [
            ("j30", 32, 47, 49),
            ("j120", 122, 119, 120),
            ("construction", 30, 107, 104),
        ];
        for (c, (id, n, lst, mts)) in all.iter().zip(want) {
            assert_eq!(c.id, id);
            let i = info(c).unwrap();
            assert!(i.contains(&format!("\"activities\":{n},")), "{i}");
            assert!(
                i.contains(&format!("\"baseline\":{{\"LST\":{lst},\"MTS\":{mts}}}")),
                "{i}"
            );
        }
        assert_eq!(text_hash(""), "811c9dc5");
        assert_eq!(text_hash("a"), "e40c292c");
    }
}
