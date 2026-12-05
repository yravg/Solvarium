//! Port of `server/pageAgent.mjs`: `POST /api/page-agent/step`, the "Do it" page agent (Clausarium F308,
//! app/src/agent/pageAgent.js). The page sends its visible controls as refs e1..eN; this asks the organisation's model
//! for ONE next action through the `/api/ai/chat` path ([`crate::routes::ai::answer`] with [`Port::AiChat`], so the role
//! gate, egress controls and request limit all apply) and hands it back checked. A control that would change the
//! schedule (accept, apply, undo, level, optimise, commit, import, delete, publish, send, save to P6) is refused here,
//! whatever the model says. The block list, confirm list, parser and request check are tested against
//! app/scripts/page-agent-cases.json, the same file the JS core runs.

use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::routes::Port;
use crate::routes::ai::org_for;
use serde_json::{Map, Value, json};

const SNAP_LIMIT: usize = 300;
const MAX_SCREENS: usize = 400;
const MAX_HISTORY: usize = 20;
const TYPES: [&str; 9] = [
    "click", "type", "select", "press", "scroll", "wait", "done", "ask", "open",
];
const KEYS: [&str; 7] = [
    "Enter",
    "Escape",
    "Tab",
    "ArrowDown",
    "ArrowUp",
    "ArrowLeft",
    "ArrowRight",
];
/// Names the agent may never press (pageAgent.js BLOCK).
const BLOCK: [&str; 20] = [
    "accept",
    "accept all",
    "apply",
    "undo",
    "redo",
    "level",
    "levelling",
    "leveling",
    "optimize",
    "optimise",
    "commit",
    "import",
    "delete",
    "publish",
    "send",
    "save to p6",
    "save-to-p6",
    "push to p6",
    "replan",
    "reschedule",
];
/// Names that read like a write the user must allow first (pageAgent.js RISKY).
const RISKY: [&str; 31] = [
    "save",
    "submit",
    "remove",
    "sign",
    "approve",
    "issue",
    "upload",
    "disconnect",
    "sync",
    "overwrite",
    "reset",
    "clear",
    "archive",
    "revoke",
    "pay",
    "merge",
    "discard",
    "logout",
    "sign out",
    "new",
    "add",
    "create",
    "edit",
    "rename",
    "duplicate",
    "run",
    "restore",
    "share",
    "invite",
    "export",
    "download",
];

fn s<'a>(o: &'a Value, k: &str) -> &'a str {
    o.get(k).and_then(Value::as_str).unwrap_or("")
}

fn clip(t: &str, n: usize) -> String {
    if t.chars().count() <= n {
        return t.to_string();
    }
    let mut o: String = t.chars().take(n.saturating_sub(1)).collect();
    o.push('…');
    o
}

fn dashes_to_space(t: &str) -> String {
    let mut o = String::with_capacity(t.len());
    let mut last_dash = false;
    for c in t.chars() {
        if c == '-' || c == '_' {
            if !last_dash {
                o.push(' ');
            }
            last_dash = true;
        } else {
            o.push(c);
            last_dash = false;
        }
    }
    o
}

/// `name` holds one of `words` as a whole word or phrase (case, and hyphen/space between words, ignored).
fn has_word(name: &str, words: &[&str]) -> bool {
    let low = dashes_to_space(&name.to_lowercase());
    words.iter().any(|w0| {
        let w = dashes_to_space(w0);
        low.match_indices(w.as_str()).any(|(i, _)| {
            let before = low[..i]
                .chars()
                .next_back()
                .is_none_or(|c| !c.is_alphanumeric());
            let after = low[i + w.len()..]
                .chars()
                .next()
                .is_none_or(|c| !c.is_alphanumeric());
            before && after
        })
    })
}

pub(crate) fn is_blocked_name(name: &str) -> bool {
    has_word(name, &BLOCK)
}

pub(crate) fn is_risky_name(name: &str) -> bool {
    let t = name.trim_end();
    has_word(name, &RISKY) || t.ends_with("...") || t.ends_with('…')
}

fn arr<'a>(v: &'a Value, k: &str) -> &'a [Value] {
    v.get(k)
        .and_then(Value::as_array)
        .map_or(&[], Vec::as_slice)
}

/// The prompt the model sees (pageAgent.js buildPrompt, same text).
pub(crate) fn build_prompt(goal: &str, snap: &Value, history: &[Value], read_only: bool) -> String {
    let mut p = String::from(
        "You are the page assistant of Solvarium, a project scheduling app. You operate the app for the user one action at a time, \
         like a careful person with a mouse and keyboard. You only see the controls listed below.\n\n",
    );
    p.push_str(&format!("GOAL: {}\n\n", goal.trim()));
    let screen: Vec<&str> = [s(snap, "screen"), s(snap, "title")]
        .into_iter()
        .filter(|x| !x.is_empty())
        .collect();
    p.push_str(&format!("SCREEN: {}\n\n", screen.join(" ")));
    if !history.is_empty() {
        p.push_str("STEPS DONE SO FAR:\n");
        for (i, h) in history.iter().enumerate() {
            let a = h
                .get("action")
                .map_or_else(|| "null".to_string(), Value::to_string);
            p.push_str(&format!(
                "{}. {} -> {}\n",
                i + 1,
                clip(&a, 200),
                clip(s(h, "result"), 200)
            ));
        }
        p.push('\n');
    }
    p.push_str("CONTROLS ON SCREEN (ref | role | name | value | state):\n");
    for e in arr(snap, "elements") {
        p.push_str(&format!(
            "{} | {} | {} | {} | {}\n",
            s(e, "ref"),
            s(e, "role"),
            clip(s(e, "name"), 90),
            clip(s(e, "value"), 60),
            s(e, "state")
        ));
    }
    let text = s(snap, "text");
    if !text.is_empty() {
        p.push_str(&format!("\nHEADINGS AND LABELS:\n{}\n", clip(text, 1500)));
    }
    let screens = arr(snap, "screens");
    if !screens.is_empty() {
        p.push_str("\nSCREENS YOU CAN OPEN (id name):\n");
        for sc in screens {
            p.push_str(&format!("{} {}\n", s(sc, "id"), clip(s(sc, "name"), 60)));
        }
    }
    p.push_str("\nReply with ONLY one JSON object and nothing else:\n{\"thought\":\"<one short sentence>\",\"action\":{\"type\":\"click\",\"ref\":\"e5\"}}\nAction types:\n- click {ref}\n");
    if !read_only {
        p.push_str("- type {ref, text}   (replaces the text in that field)\n- select {ref, text} (the option label)\n");
    }
    p.push_str(
        "- press {key}        (Enter, Escape, Tab, ArrowDown, ArrowUp, ArrowLeft, ArrowRight)\n\
         - scroll {direction} (\"down\" or \"up\")\n\
         - open {screen}      (a screen id from the list, e.g. \"F12\": opens that screen in its window)\n\
         - wait {}            (the screen is still loading)\n\
         - done {text}        (the goal is reached or cannot be reached; text = a short answer for the user)\n\
         - ask {text}         (you need the user to decide something)\n\
         Rules: use only refs and screen ids from the lists. You may navigate, open screens, scroll, filter and fill form fields, \
         but you never change the schedule: never accept, apply, undo, redo, level, optimise, commit, import, delete, publish, send or save to P6. \
         If the goal needs one of those, answer done and tell the user which button to press. ",
    );
    if read_only {
        p.push_str("This user can only look: do not type or choose values. ");
    }
    p.push_str("Prefer the visible button, tab or link that names the goal; when the goal is reached answer done.\n");
    p
}

/// The first balanced {...} in the reply that parses as a JSON object.
fn first_object(reply: &str) -> Option<Value> {
    let bytes = reply.as_bytes();
    let mut start = 0;
    while let Some(off) = reply[start..].find('{') {
        let open = start + off;
        let (mut depth, mut in_str, mut esc) = (0i32, false, false);
        for (i, &b) in bytes.iter().enumerate().skip(open) {
            if in_str {
                match b {
                    _ if esc => esc = false,
                    b'\\' => esc = true,
                    b'"' => in_str = false,
                    _ => {}
                }
                continue;
            }
            match b {
                b'"' => in_str = true,
                b'{' => depth += 1,
                b'}' => {
                    depth -= 1;
                    if depth == 0 {
                        if let Ok(v @ Value::Object(_)) =
                            serde_json::from_str::<Value>(&reply[open..=i])
                        {
                            return Some(v);
                        }
                        break;
                    }
                }
                _ => {}
            }
        }
        start = open + 1;
    }
    None
}

fn answer_of(
    action: Value,
    thought: &str,
    needs_confirm: bool,
    parsed: bool,
    blocked: bool,
) -> Value {
    json!({"action": action, "thought": thought, "needs_confirm": needs_confirm, "parsed": parsed, "blocked": blocked})
}

/// The model's reply made into one checked action (pageAgent.js parseAction).
pub(crate) fn parse_action(reply: &str, snap: &Value, read_only: bool) -> Value {
    let els = arr(snap, "elements");
    let screens = arr(snap, "screens");
    let Some(obj) = first_object(reply) else {
        return answer_of(
            json!({"type": "done", "text": clip(reply.trim(), 1200)}),
            "",
            false,
            false,
            false,
        );
    };
    let thought = clip(s(&obj, "thought"), 300);
    let a = match obj.get("action") {
        Some(v @ Value::Object(_)) => v.clone(),
        _ => obj.clone(),
    };
    let typ = s(&a, "type").to_lowercase();
    let ask = |text: String, blocked: bool| {
        answer_of(
            json!({"type": "ask", "text": text}),
            &thought,
            false,
            true,
            blocked,
        )
    };
    if !TYPES.contains(&typ.as_str()) {
        return ask(
            format!(
                "The model chose an action I cannot do ({}). What should I do next?",
                clip(&typ, 40)
            ),
            false,
        );
    }
    let mut out = Map::new();
    out.insert("type".into(), json!(typ));
    let mut needs = false;
    match typ.as_str() {
        "click" | "type" | "select" => {
            let r = s(&a, "ref");
            let Some(el) = els.iter().find(|e| !r.is_empty() && s(e, "ref") == r) else {
                return ask(
                    format!(
                        "The model pointed at \"{}\", which is not on screen. What should I do next?",
                        clip(r, 20)
                    ),
                    false,
                );
            };
            let name = clip(s(el, "name"), 90);
            if is_blocked_name(&name) {
                return ask(
                    format!(
                        "I do not press \"{name}\": that changes the schedule. Press it yourself if you want it."
                    ),
                    true,
                );
            }
            if read_only && typ != "click" {
                return ask(
                    format!("You can only look at this project, so I do not fill in \"{name}\"."),
                    false,
                );
            }
            if typ == "click" {
                needs = is_risky_name(&name);
                if read_only && needs {
                    return ask(
                        format!("You can only look at this project, so I do not press \"{name}\"."),
                        false,
                    );
                }
            }
            out.insert("ref".into(), json!(r));
            out.insert("name".into(), json!(name));
            if typ != "click" {
                out.insert("text".into(), json!(clip(s(&a, "text"), 4000)));
            }
        }
        "press" => {
            let k = s(&a, "key");
            let Some(key) = KEYS.iter().find(|x| x.eq_ignore_ascii_case(k)) else {
                return ask(
                    format!(
                        "The model asked for key \"{}\", which I do not press. What should I do next?",
                        clip(k, 20)
                    ),
                    false,
                );
            };
            out.insert("key".into(), json!(key));
        }
        "scroll" => {
            let d = if s(&a, "direction").eq_ignore_ascii_case("up") {
                "up"
            } else {
                "down"
            };
            out.insert("direction".into(), json!(d));
        }
        "open" => {
            let id = s(&a, "screen").trim().to_uppercase();
            let valid = id.len() >= 2
                && id.len() <= 5
                && id.starts_with('F')
                && id[1..].bytes().all(|b| b.is_ascii_digit());
            let Some(sc) = screens.iter().find(|x| valid && s(x, "id") == id) else {
                return ask(
                    format!(
                        "The model asked for screen \"{}\", which I cannot open. What should I do next?",
                        clip(&id, 20)
                    ),
                    false,
                );
            };
            out.insert("screen".into(), json!(id));
            out.insert("name".into(), json!(clip(s(sc, "name"), 60)));
        }
        "done" | "ask" => {
            out.insert("text".into(), json!(clip(s(&a, "text"), 1200)));
        }
        _ => {}
    }
    answer_of(Value::Object(out), &thought, needs, true, false)
}

/// Checks a step request (pageAgent.js readStep): Ok((goal, snapshot, history)) or the 400 message.
pub(crate) fn read_step(body: &Value) -> Result<(String, Value, Vec<Value>), String> {
    let Some(b) = body.as_object() else {
        return Err("Send a JSON object".into());
    };
    let goal = b
        .get("goal")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    if goal.is_empty() {
        return Err("goal is required".into());
    }
    let snap = match b.get("snapshot") {
        Some(v @ Value::Object(_)) => v.clone(),
        _ => json!({}),
    };
    let n = arr(&snap, "elements").len();
    if n > SNAP_LIMIT {
        return Err(format!(
            "snapshot has {n} elements; the limit is {SNAP_LIMIT}"
        ));
    }
    let ns = arr(&snap, "screens").len();
    if ns > MAX_SCREENS {
        return Err(format!(
            "snapshot has {ns} screens; the limit is {MAX_SCREENS}"
        ));
    }
    let mut history = arr(body, "history").to_vec();
    if history.len() > MAX_HISTORY {
        history = history.split_off(history.len() - MAX_HISTORY);
    }
    Ok((clip(&goal, 2000), snap, history))
}

fn str_field(b: &Value, k: &str) -> String {
    b.get(k).and_then(Value::as_str).unwrap_or("").to_string()
}

/// `POST /api/page-agent/step`.
pub(crate) async fn answer(app: &App, ctx: &Ctx) -> Result<Reply, Fail> {
    org_for(app, ctx, None).await?;
    let (goal, snap, history) = read_step(&ctx.body).map_err(|message| Fail::Http {
        status: 400,
        message,
    })?;
    let read_only = matches!(ctx.body.get("readOnly"), Some(Value::Bool(true)));
    let prompt = build_prompt(&goal, &snap, &history, read_only);
    let chat = Ctx {
        body: json!({
            "id": str_field(&ctx.body, "id"),
            "model": str_field(&ctx.body, "model"),
            "system": "",
            "messages": [{"role": "user", "content": prompt}],
        }),
        user: ctx.user.clone(),
        session: ctx.session.clone(),
        tenant: ctx.tenant.clone(),
        secure_cookie: ctx.secure_cookie,
        query: ctx.query.clone(),
        cookie: ctx.cookie.clone(),
        raw_body: String::new(),
        forwarded_proto: ctx.forwarded_proto.clone(),
        headers: ctx.headers.clone(),
    };
    let reply = crate::routes::ai::answer(app, Port::AiChat, &chat).await?;
    let text = reply
        .body
        .as_deref()
        .and_then(|b| serde_json::from_str::<Value>(b).ok())
        .map(|v| str_field(&v, "text"))
        .unwrap_or_default();
    Ok(Reply {
        status: 200,
        body: Some(parse_action(&text, &snap, read_only).to_string()),
        headers: vec![],
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const CASES: &str = include_str!("../../../../../app/scripts/page-agent-cases.json");

    fn cases() -> Value {
        serde_json::from_str(CASES).expect("page-agent-cases.json parses")
    }

    #[test]
    fn block_and_confirm_lists_match_js() {
        let c = cases();
        for pair in c["blocked"].as_array().expect("blocked") {
            let name = pair[0].as_str().unwrap_or("");
            assert_eq!(
                is_blocked_name(name),
                pair[1].as_bool().unwrap_or(false),
                "blocked {name:?}"
            );
        }
        for pair in c["risky"].as_array().expect("risky") {
            let name = pair[0].as_str().unwrap_or("");
            assert_eq!(
                is_risky_name(name),
                pair[1].as_bool().unwrap_or(false),
                "risky {name:?}"
            );
        }
    }

    #[test]
    fn parse_action_matches_js() {
        let c = cases();
        let snap = &c["snapshot"];
        for case in c["parse"].as_array().expect("parse") {
            let name = s(case, "name");
            let ro = case
                .get("readOnly")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            let got = parse_action(s(case, "reply"), snap, ro);
            let want = &case["expect"];
            for (k, v) in want["action"].as_object().expect("action") {
                assert_eq!(&got["action"][k], v, "{name}: action.{k}");
            }
            for k in ["needs_confirm", "blocked", "parsed"] {
                assert_eq!(got[k], want[k], "{name}: {k}");
            }
        }
        let refused = parse_action(
            "{\"action\":{\"type\":\"click\",\"ref\":\"e4\"}}",
            snap,
            false,
        );
        assert!(
            refused["action"].get("ref").is_none(),
            "a refused write carries no ref"
        );
    }

    #[test]
    fn read_step_matches_js() {
        let c = cases();
        for case in c["read"].as_array().expect("read") {
            let mut body = case["body"].clone();
            if let Some(n) = body
                .pointer("/snapshot/elements")
                .and_then(Value::as_str)
                .and_then(|x| x.parse::<usize>().ok())
            {
                body["snapshot"]["elements"] =
                    Value::Array((0..n).map(|i| json!({"ref": format!("e{i}")})).collect());
            }
            let r = read_step(&body);
            let status = if r.is_ok() { 200 } else { 400 };
            assert_eq!(
                status,
                case["status"].as_u64().unwrap_or(0),
                "{}",
                s(case, "name")
            );
            if let (Ok((goal, _, _)), Some(want)) = (&r, case.get("goal").and_then(Value::as_str)) {
                assert_eq!(goal, want);
            }
        }
        let long: Vec<Value> = (0..30).map(|i| json!({"result": i.to_string()})).collect();
        let (_, _, h) = read_step(&json!({"goal": "g", "history": long})).expect("ok");
        assert_eq!(h.len(), 20);
    }

    #[test]
    fn prompt_states_the_rule_and_read_only_drops_typing() {
        let c = cases();
        let p = build_prompt(
            "open filters",
            &c["snapshot"],
            &[json!({"action": {"type": "click"}, "result": "ok"})],
            false,
        );
        assert!(p.contains("GOAL: open filters"));
        assert!(p.contains("e2 | button | Critical path filter"));
        assert!(p.contains("F30 DCMA 14-point check"));
        assert!(p.contains("never accept, apply, undo"));
        assert!(p.contains("- type {ref, text}"));
        assert!(!build_prompt("g", &c["snapshot"], &[], true).contains("- type {ref, text}"));
    }
}
