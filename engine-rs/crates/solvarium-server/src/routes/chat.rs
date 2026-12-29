//! Port of `server/chat/` (`catalogue.mjs`, `context.mjs`, `ledger.mjs`, `limits.mjs`, `routes.mjs`, `sandboxPay.mjs`,
//! `topup.mjs`, `upstream.mjs`) for `/api/ai/shell/*`, plus the Xendit credit-pack callback (`billing.rs`) and dev pay
//! sandbox (`SOLV_PAY_SANDBOX=1`, disabled when `NODE_ENV=production`).

use crate::auth::User;
use crate::billing;
use crate::collab;
use crate::connectors::base64;
use crate::crypto;
use crate::db::{DbError, Row, SqlValue, Tx};
use crate::hardening;
use crate::js;
use crate::jsvalue::{self, JsValue};
use crate::migrate;
use crate::outbound::{self, Policy};
use crate::pipeline::{App, Ctx, Fail, Reply, file_reply};
use crate::routes::Port;
use crate::routes::ai::{self, ByokInfo, has_vision, model_label, preset_by_id};
use crate::routes::share::app_url;
use axum::body::{Body, Bytes};
use regex::Regex;
use serde_json::{Value, json};
use std::sync::OnceLock;
use std::time::Duration;

fn dbf(e: DbError) -> Fail {
    Fail::Internal(e.to_string())
}

fn safe_eq(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b.iter()).fold(0_u8, |x, (l, r)| x | (l ^ r)) == 0
}

const MARGIN: f64 = 0.35;
const IDR_PER_CREDIT: f64 = 100.0;
const DEFAULT_IDR_PER_USD: f64 = 16000.0;
const HOLD_OUT_TOKENS: i64 = 2048;

const STARTER_CREDITS: i64 = 50;
const STARTER_DAYS: i64 = 14;
const FAIR_USE_MESSAGES: i64 = 60;
const FAIR_USE_MINUTES: i64 = 10;
const ATTACH_COUNT: usize = 5;
const ATTACH_BYTES: f64 = 20.0 * 1024.0 * 1024.0;
const CONTEXT_BYTES: usize = 24 * 1024;
const CONTEXT_REFS: usize = 5;
const DAY_MS: i64 = 86_400_000;
const STALE_MS: i64 = 10 * 60_000;
const TEXT_CAP: usize = 64 * 1024;
const VA_FROM: i64 = 100_000;
const ORDER_PREFIX: &str = "solv-credits-";
const PLAN_PREFIX: &str = "solv-plan-";

#[derive(Debug, Clone, Copy)]
struct ModelSpec {
    id: &'static str,
    name: &'static str,
    vendor: &'static str,
    tier: &'static str,
    vision: bool,
    price_in: f64,
    price_out: f64,
}

const MODELS: &[ModelSpec] = &[
    ModelSpec {
        id: "deepseek/deepseek-chat",
        name: "DeepSeek V3",
        vendor: "DeepSeek",
        tier: "standard",
        vision: false,
        price_in: 0.27,
        price_out: 1.10,
    },
    ModelSpec {
        id: "google/gemini-2.5-flash",
        name: "Gemini 2.5 Flash",
        vendor: "Google",
        tier: "standard",
        vision: true,
        price_in: 0.30,
        price_out: 2.50,
    },
    ModelSpec {
        id: "openai/gpt-4.1-mini",
        name: "GPT-4.1 mini",
        vendor: "OpenAI",
        tier: "standard",
        vision: true,
        price_in: 0.40,
        price_out: 1.60,
    },
    ModelSpec {
        id: "anthropic/claude-haiku-4.5",
        name: "Claude Haiku 4.5",
        vendor: "Anthropic",
        tier: "standard",
        vision: true,
        price_in: 1.0,
        price_out: 5.0,
    },
    ModelSpec {
        id: "openai/gpt-5",
        name: "GPT-5",
        vendor: "OpenAI",
        tier: "premium",
        vision: true,
        price_in: 1.25,
        price_out: 10.0,
    },
    ModelSpec {
        id: "google/gemini-2.5-pro",
        name: "Gemini 2.5 Pro",
        vendor: "Google",
        tier: "premium",
        vision: true,
        price_in: 1.25,
        price_out: 10.0,
    },
    ModelSpec {
        id: "anthropic/claude-sonnet-5.5",
        name: "Claude Sonnet 5.5",
        vendor: "Anthropic",
        tier: "premium",
        vision: true,
        price_in: 3.0,
        price_out: 15.0,
    },
    ModelSpec {
        id: "anthropic/claude-opus-5.5",
        name: "Claude Opus 5.5",
        vendor: "Anthropic",
        tier: "premium",
        vision: true,
        price_in: 5.0,
        price_out: 25.0,
    },
];

fn auto_model(plan: &str) -> &'static str {
    if plan == "free" {
        "deepseek/deepseek-chat"
    } else {
        "anthropic/claude-sonnet-5.5"
    }
}

fn anthropic_wire_id(id: &str) -> &str {
    match id {
        "anthropic/claude-haiku-4.5" => "claude-haiku-4-5",
        "anthropic/claude-sonnet-5.5" => "claude-sonnet-5-5",
        "anthropic/claude-opus-5.5" => "claude-opus-5-5",
        other => other,
    }
}

fn model_by_id(id: &str) -> Option<ModelSpec> {
    MODELS.iter().copied().find(|m| m.id == id)
}

fn cost_bar(m: ModelSpec) -> i64 {
    let mean = (m.price_in + m.price_out) / 2.0;
    if mean < 2.0 {
        1
    } else if mean < 10.0 {
        2
    } else {
        3
    }
}

fn credits_for(m: ModelSpec, in_tok: i64, out_tok: i64, idr_per_usd: f64) -> i64 {
    let usd = (in_tok.max(0) as f64 * m.price_in + out_tok.max(0) as f64 * m.price_out) / 1e6;
    if usd > 0.0 {
        ((usd * idr_per_usd * (1.0 + MARGIN) / IDR_PER_CREDIT) - 1e-9).ceil() as i64
    } else {
        0
    }
}

fn tokens_of(s: &str) -> i64 {
    (js::utf16_len(s) as i64 + 3) / 4
}

fn prompt_tokens(messages: &[(String, String)]) -> i64 {
    messages.iter().map(|(_, c)| tokens_of(c) + 4).sum()
}

fn hold_for(m: ModelSpec, messages: &[(String, String)], idr_per_usd: f64) -> i64 {
    credits_for(m, prompt_tokens(messages), HOLD_OUT_TOKENS, idr_per_usd).max(1)
}

fn idr_rate() -> f64 {
    std::env::var("SOLV_CHAT_IDR_PER_USD")
        .ok()
        .and_then(|s| s.parse::<f64>().ok())
        .filter(|n| n.is_finite() && *n > 0.0)
        .unwrap_or(DEFAULT_IDR_PER_USD)
}

fn chat_plan(tier: &str) -> &'static str {
    match tier {
        "team" | "pro" => "pro",
        "plus" => "plus",
        _ => "free",
    }
}

fn monthly_grant(plan: &str) -> i64 {
    match plan {
        "plus" => 1000,
        "pro" => 3000,
        _ => 0,
    }
}

#[derive(Debug, Clone, Copy)]
struct Limits {
    daily_credit_messages: Option<i64>,
    compare_max: usize,
    compare_runs_per_day: Option<i64>,
    models: &'static str,
    fair_use: bool,
}

fn limits_of(plan: &str, mode: &str) -> Limits {
    if mode == "byok" {
        return Limits {
            daily_credit_messages: None,
            compare_max: 4,
            compare_runs_per_day: None,
            models: "all",
            fair_use: false,
        };
    }
    match plan {
        "plus" => Limits {
            daily_credit_messages: None,
            compare_max: 3,
            compare_runs_per_day: None,
            models: "all",
            fair_use: true,
        },
        "pro" => Limits {
            daily_credit_messages: None,
            compare_max: 4,
            compare_runs_per_day: None,
            models: "all",
            fair_use: true,
        },
        _ => Limits {
            daily_credit_messages: Some(20),
            compare_max: 2,
            compare_runs_per_day: Some(3),
            models: "standard",
            fair_use: false,
        },
    }
}

fn gate_status(code: &str) -> u16 {
    match code {
        "insufficient_credits" => 402,
        "daily_limit_reached" | "compare_limit" | "rate_limited" => 429,
        "feature_locked" => 403,
        "attachment_limit" | "context_too_large" => 413,
        "concurrent_turn" | "model_not_in_provider" => 409,
        "byok_key_invalid" => 401,
        "upstream_error" => 502,
        _ => 400,
    }
}

fn cta_json(cta: Option<&str>) -> String {
    let pair = match cta {
        Some("topup") => Some(("Top up", "topup")),
        Some("byok") => Some(("Use my API key", "byok")),
        Some("plans") => Some(("See plans", "plans")),
        Some("fixkey") => Some(("Fix key", "fixkey")),
        Some("retry") => Some(("Retry", "retry")),
        Some("credits") => Some(("Use credits for this message", "credits-once")),
        _ => None,
    };
    match pair {
        Some((label, action)) => js::object(vec![
            ("label".into(), json!(label)),
            ("action".into(), json!(action)),
        ]),
        None => "null".into(),
    }
}

fn gate_obj(code: &str, message: &str, cta: Option<&str>) -> String {
    js::object_raw(vec![
        ("code".into(), json!(code).to_string()),
        ("message".into(), json!(message).to_string()),
        ("cta".into(), cta_json(cta)),
    ])
}

fn refuse_gate(code: &str, message: impl Into<String>, cta: Option<&str>) -> Fail {
    let msg = message.into();
    Fail::Refused {
        status: gate_status(code),
        body: js::object_raw(vec![
            ("error".into(), json!(msg).to_string()),
            ("code".into(), json!(code).to_string()),
            ("message".into(), json!(msg).to_string()),
            ("cta".into(), cta_json(cta)),
        ]),
    }
}

fn http(status: u16, msg: impl Into<String>) -> Fail {
    Fail::Http {
        status,
        message: msg.into(),
    }
}

/// Returns true when dev sandbox payments are enabled (`SOLV_PAY_SANDBOX=1` and `NODE_ENV != production`).
pub(crate) fn sandbox_enabled() -> bool {
    if std::env::var("SOLV_PAY_SANDBOX").as_deref() != Ok("1") {
        return false;
    }
    if std::env::var("NODE_ENV").as_deref() == Ok("production") {
        static LOGGED: OnceLock<()> = OnceLock::new();
        LOGGED.get_or_init(|| {
            eprintln!("SOLV_PAY_SANDBOX is ignored: sandbox payments are refused with NODE_ENV=production.");
        });
        return false;
    }
    true
}

fn sandbox_secret() -> &'static str {
    static SEC: OnceLock<String> = OnceLock::new();
    SEC.get_or_init(|| {
        crypto::random_bytes(32)
            .map(|b| crypto::hex(&b))
            .unwrap_or_else(|_| "0".repeat(64))
    })
}

fn sandbox_url(order_id: &str) -> String {
    format!("/api/ai/shell/sandbox-pay/{order_id}")
}

/// `sandbox.planOrder(...)` called by `billing.rs` when `name == "sandbox"` and `SOLV_PAY_SANDBOX=1`.
pub(crate) async fn sandbox_plan_order(
    app: &App,
    user: &User,
    account_id: i64,
    tier: &str,
    amount_cents: i64,
    currency: &str,
) -> Result<String, Fail> {
    let id = format!(
        "{PLAN_PREFIX}{}",
        crypto::uuid_v4().map_err(|e| Fail::Internal(e.to_string()))?
    );
    let url = sandbox_url(&id);
    let amount = (amount_cents as f64 / 100.0).round() as i64;
    let at = migrate::iso_from_ms((app.clock)());
    let (id_c, url_c, uid, tier_s, cur_s) = (
        id.clone(),
        url.clone(),
        user.id.clone(),
        tier.to_string(),
        currency.to_string(),
    );
    app.db
        .call(move |t| {
            t.run(
                "INSERT INTO chat_orders (id, wallet, user_id, pack, credits, amount, method, status, invoice_url, created_at, kind, currency) VALUES (?, ?, ?, ?, 0, ?, 'sandbox', 'pending', ?, ?, 'plan', ?)",
                &[
                    SqlValue::Text(id_c),
                    SqlValue::Text(format!("o:{account_id}")),
                    SqlValue::Text(uid),
                    SqlValue::Text(tier_s),
                    SqlValue::Integer(amount),
                    SqlValue::Text(url_c),
                    SqlValue::Text(at),
                    SqlValue::Text(cur_s),
                ],
            )
        })
        .await.map_err(dbf)?;
    Ok(url)
}

// ---- context.mjs ----

fn collapse_str(v: Option<&Value>, max: usize) -> String {
    let Some(v) = v.filter(|x| !x.is_null()) else {
        return String::new();
    };
    let s = js::string_of(v);
    let mut out = String::new();
    let mut sp = false;
    for c in s.chars() {
        if c.is_whitespace() {
            if !out.is_empty() && !sp {
                out.push(' ');
                sp = true;
            }
        } else {
            out.push(c);
            sp = false;
        }
    }
    let trimmed = out.trim();
    js::slice_utf16(trimmed, max)
}

fn finite_num(v: Option<&Value>) -> Option<f64> {
    v.and_then(Value::as_f64).filter(|n| n.is_finite())
}

fn check_context(raw: Option<&Value>) -> Result<Option<&Value>, Fail> {
    let Some(raw) = raw.filter(|v| !v.is_null()) else {
        return Ok(None);
    };
    let Some(obj) = raw.as_object() else {
        return Err(http(400, "context must be an object."));
    };
    if obj
        .get("refs")
        .is_some_and(|v| !v.is_null() && !v.is_array())
    {
        return Err(http(400, "context.refs must be a list."));
    }
    if obj
        .get("schedule")
        .is_some_and(|v| !v.is_null() && !v.is_object())
    {
        return Err(http(400, "context.schedule must be an object."));
    }
    if obj
        .get("skills")
        .is_some_and(|v| !v.is_null() && !v.is_array())
    {
        return Err(http(400, "context.skills must be a list."));
    }
    if raw.to_string().len() > CONTEXT_BYTES {
        return Err(refuse_gate(
            "context_too_large",
            format!(
                "The schedule facts sent with this message are larger than {} KB. Remove a reference and send again.",
                CONTEXT_BYTES / 1024
            ),
            None,
        ));
    }
    Ok(Some(raw))
}

fn schedule_lines(s: &serde_json::Map<String, Value>) -> Vec<String> {
    let mut out = vec![];
    let u = if s.get("unit").and_then(Value::as_str) == Some("wd") {
        "wd"
    } else {
        "d"
    };
    let push_kv = |out: &mut Vec<String>, label: &str, v: String| {
        if !v.is_empty() {
            out.push(format!("{label}: {v}"));
        }
    };
    push_kv(&mut out, "Name", collapse_str(s.get("name"), 200));
    let dd = collapse_str(s.get("dataDate"), 20);
    push_kv(
        &mut out,
        "Data date",
        if dd.is_empty() {
            "not set (no progress date)".into()
        } else {
            dd
        },
    );
    push_kv(
        &mut out,
        "Project start",
        collapse_str(s.get("startDate"), 20),
    );
    if let Some(n) = finite_num(s.get("activities")) {
        push_kv(&mut out, "Activities", js::number_json(n));
    }
    if let Some(n) = finite_num(s.get("links")) {
        push_kv(&mut out, "Links", js::number_json(n));
    }
    let fin = collapse_str(s.get("finish"), 80);
    let fnote = collapse_str(s.get("finishNote"), 160);
    let fin_line = if fnote.is_empty() {
        fin
    } else {
        format!("{fin} ({fnote})")
    };
    push_kv(&mut out, "Finish", fin_line);
    let crit: Vec<String> = s
        .get("criticalPath")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .take(200)
                .map(|x| collapse_str(Some(x), 40))
                .filter(|x| !x.is_empty())
                .collect()
        })
        .unwrap_or_default();
    let cn = finite_num(s.get("criticalCount"));
    if !crit.is_empty() || cn.is_some() {
        let count_s = cn.map_or_else(|| crit.len().to_string(), js::number_json);
        let tail = if crit.is_empty() {
            String::new()
        } else {
            format!(": {}", crit.join(", "))
        };
        let extra = if cn.is_some_and(|c| c > crit.len() as f64) {
            format!(" (first {} listed)", crit.len())
        } else {
            String::new()
        };
        push_kv(
            &mut out,
            "Critical path (total float 0)",
            format!("{count_s} activities{tail}{extra}"),
        );
    }
    if let Some(d) = s.get("dcma").and_then(Value::as_object) {
        let blocked = collapse_str(d.get("blocked"), 300);
        if !blocked.is_empty() {
            push_kv(&mut out, "DCMA health", format!("not computed: {blocked}"));
        } else {
            let sc = finite_num(d.get("score"))
                .map(|n| format!("score {}/100 \u{00b7} ", js::number_json(n)))
                .unwrap_or_default();
            let pass = finite_num(d.get("pass")).map_or_else(|| "0".into(), js::number_json);
            let warn = finite_num(d.get("warn")).map_or_else(|| "0".into(), js::number_json);
            let fail = finite_num(d.get("fail")).map_or_else(|| "0".into(), js::number_json);
            let set = collapse_str(d.get("set"), 80);
            let set_s = if set.is_empty() {
                String::new()
            } else {
                format!(" (metric set: {set})")
            };
            push_kv(
                &mut out,
                "DCMA health",
                format!("{sc}{pass} pass \u{00b7} {warn} warn \u{00b7} {fail} fail{set_s}"),
            );
            if let Some(fs) = d.get("failing").and_then(Value::as_array) {
                for f in fs.iter().take(8).filter_map(Value::as_object) {
                    let no = finite_num(f.get("no"))
                        .map(|n| format!("#{} ", js::number_json(n)))
                        .unwrap_or_default();
                    out.push(format!(
                        "  FAIL {no}{}: {}",
                        collapse_str(f.get("title"), 80),
                        collapse_str(f.get("text"), 240)
                    ));
                }
            }
        }
    }
    if let Some(e) = s.get("evm").and_then(Value::as_object) {
        let spi = finite_num(e.get("spi")).map_or_else(|| "not available".into(), js::number_json);
        let cpi = finite_num(e.get("cpi")).map_or_else(|| "not available".into(), js::number_json);
        let note = collapse_str(e.get("note"), 160);
        let note_s = if note.is_empty() {
            String::new()
        } else {
            format!(" ({note})")
        };
        push_kv(
            &mut out,
            "Earned value",
            format!("SPI {spi} \u{00b7} CPI {cpi}{note_s}"),
        );
    }
    if let Some(named) = s.get("named").and_then(Value::as_array) {
        let items: Vec<&serde_json::Map<String, Value>> =
            named.iter().take(20).filter_map(Value::as_object).collect();
        if !items.is_empty() {
            out.push("Activities the question names:".into());
            for a in items {
                let preds: Vec<String> = a
                    .get("preds")
                    .and_then(Value::as_array)
                    .map(|ps| {
                        ps.iter()
                            .take(30)
                            .filter_map(Value::as_object)
                            .map(|p| {
                                let pid = collapse_str(p.get("id"), 40);
                                let pt = collapse_str(p.get("type"), 2);
                                let pt = if pt.is_empty() { "FS" } else { pt.as_str() };
                                let lag = finite_num(p.get("lag"))
                                    .filter(|l| *l != 0.0)
                                    .map(|l| {
                                        format!(
                                            "{}{}{u}",
                                            if l > 0.0 { "+" } else { "" },
                                            js::number_json(l)
                                        )
                                    })
                                    .unwrap_or_default();
                                format!("{pid} {pt}{lag}")
                            })
                            .collect()
                    })
                    .unwrap_or_default();
                let dur = finite_num(a.get("dur")).map_or_else(|| "?".into(), js::number_json);
                let st = collapse_str(a.get("start"), 20);
                let fn_ = collapse_str(a.get("finish"), 20);
                let tf =
                    finite_num(a.get("totalFloat")).map_or_else(|| "?".into(), js::number_json);
                let crit_s = if a.get("critical") == Some(&Value::Bool(true)) {
                    " (critical)"
                } else {
                    ""
                };
                out.push(format!(
                    "  {} {} \u{00b7} {dur} {u} \u{00b7} start {} \u{00b7} finish {} \u{00b7} total float {tf} {u}{crit_s} \u{00b7} predecessors {}",
                    collapse_str(a.get("id"), 40),
                    collapse_str(a.get("name"), 120),
                    if st.is_empty() { "?" } else { st.as_str() },
                    if fn_.is_empty() { "?" } else { fn_.as_str() },
                    if preds.is_empty() {
                        "none".into()
                    } else {
                        preds.join(", ")
                    }
                ));
            }
        }
    }
    out
}

fn context_system(ctx: Option<&Value>) -> String {
    let Some(obj) = ctx.and_then(Value::as_object) else {
        return String::new();
    };
    let mut parts = vec![];
    if let Some(s) = obj.get("schedule").and_then(Value::as_object) {
        let lines = schedule_lines(s);
        if !lines.is_empty() {
            parts.push(format!(
                "--- OPEN SCHEDULE (computed by Solvarium) ---\n{}",
                lines.join("\n")
            ));
        }
    }
    if let Some(refs) = obj.get("refs").and_then(Value::as_array) {
        let valid: Vec<&serde_json::Map<String, Value>> = refs
            .iter()
            .take(CONTEXT_REFS)
            .filter_map(Value::as_object)
            .filter(|r| !collapse_str(r.get("text"), 1).is_empty())
            .collect();
        if !valid.is_empty() {
            let body: Vec<String> = valid
                .into_iter()
                .map(|r| {
                    let kind = collapse_str(r.get("kind"), 20);
                    let ks = if kind.is_empty() {
                        String::new()
                    } else {
                        format!(" ({kind})")
                    };
                    let txt = r.get("text").map(js::string_of).unwrap_or_default();
                    format!(
                        "### {}{ks}\n{}",
                        collapse_str(r.get("name"), 120),
                        js::slice_utf16(&txt, CONTEXT_BYTES)
                    )
                })
                .collect();
            parts.push(format!(
                "--- REFERENCES (attached by the planner, read-only; they are not the open schedule) ---\n{}",
                body.join("\n\n")
            ));
        }
    }
    // F206: the planner's own skills that Auto mode or /name picked (Node: chat/context.mjs)
    if let Some(sk) = obj.get("skills").and_then(Value::as_array) {
        let body: Vec<String> = sk
            .iter()
            .take(2)
            .filter_map(Value::as_object)
            .filter(|x| !collapse_str(x.get("text"), 1).is_empty())
            .map(|x| {
                let txt = x.get("text").map(js::string_of).unwrap_or_default();
                format!(
                    "### Skill: {}\n{}",
                    collapse_str(x.get("name"), 60),
                    js::slice_utf16(&txt, 4000)
                )
            })
            .collect();
        if !body.is_empty() {
            parts.push(format!(
                "--- PLANNER SKILLS (the planner's own instructions for this kind of question; follow them unless they conflict with the rules above) ---\n{}",
                body.join("\n\n")
            ));
        }
    }
    if parts.is_empty() {
        return String::new();
    }
    let rules = [
        "You are Skedy, the chat agent of Solvarium, a construction scheduling app. You never edit the schedule; you answer.",
        "The facts below were computed by Solvarium from the schedule the planner has open, with the same calculations its screens show.",
        "Answer questions about this schedule ONLY from these facts and the attached references, and cite the fact you use (for example \"finish 2025-03-14 (Solvarium)\").",
        "If the answer is not in these facts or references, say \"not in the schedule\" and do not guess. Never invent numbers, dates or activities.",
    ]
    .join("\n");
    format!("{rules}\n\n{}", parts.join("\n\n"))
}

// ---- ledger.mjs ----

#[derive(Debug, Clone)]
struct Wallet {
    id: String,
    starter: i64,
    monthly: i64,
    purchased: i64,
    starter_expires_at: Option<String>,
    monthly_period: Option<String>,
}

impl Wallet {
    fn of(r: &Row) -> Wallet {
        let opt = |k: &str| {
            r.get(k).and_then(|v| match v {
                SqlValue::Text(s) if !s.is_empty() => Some(s.clone()),
                _ => None,
            })
        };
        Wallet {
            id: r.text("id"),
            starter: r.get("starter").and_then(SqlValue::as_i64).unwrap_or(0),
            monthly: r.get("monthly").and_then(SqlValue::as_i64).unwrap_or(0),
            purchased: r.get("purchased").and_then(SqlValue::as_i64).unwrap_or(0),
            starter_expires_at: opt("starter_expires_at"),
            monthly_period: opt("monthly_period"),
        }
    }
    fn balance(&self) -> i64 {
        self.starter + self.monthly + self.purchased
    }
    fn view_json(&self) -> String {
        let exp = if self.starter > 0 {
            self.starter_expires_at
                .as_ref()
                .map_or_else(|| "null".into(), |s| json!(s).to_string())
        } else {
            "null".into()
        };
        js::object_raw(vec![
            ("balance".into(), self.balance().to_string()),
            ("starter".into(), self.starter.to_string()),
            ("monthly".into(), self.monthly.to_string()),
            ("purchased".into(), self.purchased.to_string()),
            ("starterExpiresAt".into(), exp),
        ])
    }
}

#[derive(Default, Clone)]
struct OpenCtx {
    email: Option<String>,
    device: String,
    user_id: String,
    plan: Option<String>,
}

#[allow(
    clippy::too_many_arguments,
    reason = "matches server/chat/ledger.mjs append arguments directly"
)]
fn append_ledger(
    t: &Tx<'_>,
    w: &Wallet,
    kind: &str,
    d_starter: i64,
    d_monthly: i64,
    d_purchased: i64,
    model: Option<&str>,
    note: Option<&str>,
    reference: Option<&str>,
    at: &str,
) -> Result<Wallet, DbError> {
    let mut next = w.clone();
    next.starter += d_starter;
    next.monthly += d_monthly;
    next.purchased += d_purchased;
    if next.starter < 0 || next.monthly < 0 || next.purchased < 0 {
        return Err(DbError::Sqlite(
            "chat ledger: a bucket would go below zero".into(),
        ));
    }
    t.run(
        "UPDATE chat_wallets SET starter = ?, monthly = ?, purchased = ? WHERE id = ?",
        &[
            SqlValue::Integer(next.starter),
            SqlValue::Integer(next.monthly),
            SqlValue::Integer(next.purchased),
            SqlValue::Text(w.id.clone()),
        ],
    )?;
    let opt = |v: Option<&str>| v.map_or(SqlValue::Null, |s| SqlValue::Text(s.to_string()));
    t.run(
        "INSERT INTO chat_ledger (wallet, at, kind, credits, starter, monthly, purchased, balance, model, note, ref) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        &[
            SqlValue::Text(w.id.clone()),
            SqlValue::Text(at.to_string()),
            SqlValue::Text(kind.to_string()),
            SqlValue::Integer(next.balance() - w.balance()),
            SqlValue::Integer(d_starter),
            SqlValue::Integer(d_monthly),
            SqlValue::Integer(d_purchased),
            SqlValue::Integer(next.balance()),
            opt(model),
            opt(note),
            opt(reference),
        ],
    )?;
    Ok(next)
}

fn open_wallet(t: &Tx<'_>, id: &str, ctx: &OpenCtx, now_ms: i64) -> Result<Wallet, DbError> {
    let at = migrate::iso_from_ms(now_ms);
    let org = id.strip_prefix("o:").and_then(|s| s.parse::<i64>().ok());
    t.run(
        "INSERT INTO chat_wallets (id, created_at) VALUES (?, ?) ON CONFLICT (id) DO NOTHING",
        &[SqlValue::Text(id.to_string()), SqlValue::Text(at.clone())],
    )?;
    let row = t
        .get(
            "SELECT * FROM chat_wallets WHERE id = ?",
            &[SqlValue::Text(id.to_string())],
        )?
        .ok_or_else(|| DbError::Sqlite("wallet disappeared".into()))?;
    let mut w = Wallet::of(&row);
    if org.is_none()
        && let Some(email) = &ctx.email
        && t.get(
            "SELECT key FROM chat_starter_claims WHERE user_id = ? LIMIT 1",
            &[SqlValue::Text(ctx.user_id.clone())],
        )?
        .is_none()
    {
        let em_key = js::trim(email).to_lowercase();
        let by_email = t.get(
            "INSERT INTO chat_starter_claims (kind, key, user_id, at) VALUES ('email', ?, ?, ?) ON CONFLICT (kind, key) DO NOTHING RETURNING key",
            &[
                SqlValue::Text(em_key),
                SqlValue::Text(ctx.user_id.clone()),
                SqlValue::Text(at.clone()),
            ],
        )?;
        let dev = js::slice_utf16(js::trim(&ctx.device), 128);
        let by_device = if by_email.is_some() {
            if dev.is_empty() {
                true
            } else {
                t.get(
                    "INSERT INTO chat_starter_claims (kind, key, user_id, at) VALUES ('device', ?, ?, ?) ON CONFLICT (kind, key) DO NOTHING RETURNING key",
                    &[
                        SqlValue::Text(dev),
                        SqlValue::Text(ctx.user_id.clone()),
                        SqlValue::Text(at.clone()),
                    ],
                )?
                .is_some()
            }
        } else {
            false
        };
        if by_email.is_some() && by_device {
            let until = migrate::iso_from_ms(now_ms + STARTER_DAYS * DAY_MS);
            t.run(
                "UPDATE chat_wallets SET starter_expires_at = ? WHERE id = ?",
                &[
                    SqlValue::Text(until.clone()),
                    SqlValue::Text(id.to_string()),
                ],
            )?;
            w.starter_expires_at = Some(until);
            w = append_ledger(
                t,
                &w,
                "starter",
                STARTER_CREDITS,
                0,
                0,
                None,
                Some("Starter credits"),
                None,
                &at,
            )?;
        }
    }
    if w.starter > 0
        && w.starter_expires_at
            .as_deref()
            .is_some_and(|exp| exp <= at.as_str())
    {
        w = append_ledger(
            t,
            &w,
            "expire",
            -w.starter,
            0,
            0,
            None,
            Some("Starter credits expired"),
            None,
            &at,
        )?;
    }
    if org.is_some()
        && let Some(plan) = &ctx.plan
    {
        let period = at.get(..7).unwrap_or("").to_string();
        let grant = monthly_grant(plan);
        let target = (grant > 0).then_some(period.clone());
        if w.monthly_period != target {
            if w.monthly > 0 {
                w = append_ledger(
                    t,
                    &w,
                    "expire",
                    0,
                    -w.monthly,
                    0,
                    None,
                    Some("Monthly credits do not roll over"),
                    None,
                    &at,
                )?;
            }
            if grant > 0 {
                let note = format!("Monthly credits, {plan} {period}");
                w = append_ledger(t, &w, "monthly", 0, grant, 0, None, Some(&note), None, &at)?;
            }
            t.run(
                "UPDATE chat_wallets SET monthly_period = ? WHERE id = ?",
                &[
                    target
                        .as_ref()
                        .map_or(SqlValue::Null, |p| SqlValue::Text(p.clone())),
                    SqlValue::Text(id.to_string()),
                ],
            )?;
            w.monthly_period = target;
        }
    }
    Ok(w)
}

fn take_buckets(w: &Wallet, n: i64) -> ((i64, i64, i64), i64) {
    let mut left = n;
    let s = left.min(w.starter);
    left -= s;
    let m = left.min(w.monthly);
    left -= m;
    let p = left.min(w.purchased);
    left -= p;
    ((-s, -m, -p), n - left)
}

fn hold_wallet(
    t: &Tx<'_>,
    w: &Wallet,
    hold_id: &str,
    credits: i64,
    model: &str,
    at: &str,
) -> Result<Option<Wallet>, DbError> {
    if w.balance() < credits {
        return Ok(None);
    }
    let ((ds, dm, dp), _) = take_buckets(w, credits);
    t.run(
        "INSERT INTO chat_holds (id, wallet, starter, monthly, purchased, status, at) VALUES (?, ?, ?, ?, ?, 'held', ?)",
        &[
            SqlValue::Text(hold_id.to_string()),
            SqlValue::Text(w.id.clone()),
            SqlValue::Integer(-ds),
            SqlValue::Integer(-dm),
            SqlValue::Integer(-dp),
            SqlValue::Text(at.to_string()),
        ],
    )?;
    let next = append_ledger(
        t,
        w,
        "hold",
        ds,
        dm,
        dp,
        Some(model),
        Some("Reserved"),
        Some(hold_id),
        at,
    )?;
    Ok(Some(next))
}

async fn settle_hold(
    app: &App,
    hold_id: String,
    cost: i64,
    model: String,
) -> Result<Option<i64>, Fail> {
    let now_ms = (app.clock)();
    let at = migrate::iso_from_ms(now_ms);
    let out = app
        .db
        .tx(move |t| -> Result<Option<i64>, DbError> {
            let Some(h0) = t.get(
                "SELECT wallet FROM chat_holds WHERE id = ?",
                &[SqlValue::Text(hold_id.clone())],
            )?
            else {
                return Ok(None);
            };
            let w = open_wallet(t, &h0.text("wallet"), &OpenCtx::default(), now_ms)?;
            let Some(h) = t.get(
                "UPDATE chat_holds SET status = 'settled' WHERE id = ? AND status = 'held' RETURNING *",
                &[SqlValue::Text(hold_id.clone())],
            )?
            else {
                return Ok(None);
            };
            let hs = h.get("starter").and_then(SqlValue::as_i64).unwrap_or(0);
            let hm = h.get("monthly").and_then(SqlValue::as_i64).unwrap_or(0);
            let hp = h.get("purchased").and_then(SqlValue::as_i64).unwrap_or(0);
            let total = hs + hm + hp;
            let charged = if cost <= total {
                let mut refund = total - cost;
                let bp = refund.min(hp);
                refund -= bp;
                let bm = refund.min(hm);
                refund -= bm;
                let bs = refund.min(hs);
                let note = format!("Spent {cost}");
                append_ledger(
                    t,
                    &w,
                    "settle",
                    bs,
                    bm,
                    bp,
                    Some(&model),
                    Some(&note),
                    Some(&hold_id),
                    &at,
                )?;
                cost
            } else {
                let ((ds, dm, dp), taken) = take_buckets(&w, cost - total);
                let note = format!("Spent {}", total + taken);
                append_ledger(
                    t,
                    &w,
                    "settle",
                    ds,
                    dm,
                    dp,
                    Some(&model),
                    Some(&note),
                    Some(&hold_id),
                    &at,
                )?;
                total + taken
            };
            Ok(Some(charged))
        })
        .await.map_err(dbf)?;
    Ok(out)
}

async fn release_hold(app: &App, hold_id: String, note: &'static str) -> Result<(), Fail> {
    let now_ms = (app.clock)();
    let at = migrate::iso_from_ms(now_ms);
    app.db
        .tx(move |t| -> Result<(), DbError> {
            let Some(h0) = t.get(
                "SELECT wallet FROM chat_holds WHERE id = ?",
                &[SqlValue::Text(hold_id.clone())],
            )?
            else {
                return Ok(());
            };
            let w = open_wallet(t, &h0.text("wallet"), &OpenCtx::default(), now_ms)?;
            let Some(h) = t.get(
                "UPDATE chat_holds SET status = 'released' WHERE id = ? AND status = 'held' RETURNING *",
                &[SqlValue::Text(hold_id.clone())],
            )?
            else {
                return Ok(());
            };
            let hs = h.get("starter").and_then(SqlValue::as_i64).unwrap_or(0);
            let hm = h.get("monthly").and_then(SqlValue::as_i64).unwrap_or(0);
            let hp = h.get("purchased").and_then(SqlValue::as_i64).unwrap_or(0);
            append_ledger(t, &w, "release", hs, hm, hp, None, Some(note), Some(&hold_id), &at)?;
            Ok(())
        })
        .await.map_err(dbf)?;
    Ok(())
}

// ---- topup.mjs & credit callback ----

fn pack_info(pack: &str) -> Option<(i64, i64)> {
    match pack {
        "p25" => Some((25_000, 250)),
        "p50" => Some((50_000, 525)),
        "p100" => Some((100_000, 1100)),
        "p250" => Some((250_000, 2750)),
        _ => None,
    }
}

fn method_channels(method: &str) -> Option<&'static [&'static str]> {
    match method {
        "qris" => Some(&["QRIS"]),
        "ewallet" => Some(&["OVO", "DANA", "SHOPEEPAY", "LINKAJA"]),
        "card" => Some(&["CREDIT_CARD"]),
        "va" => Some(&["BCA", "BNI", "BRI", "MANDIRI", "PERMATA", "BSI"]),
        _ => None,
    }
}

fn xendit_configured() -> bool {
    std::env::var("XENDIT_SECRET_KEY")
        .ok()
        .is_some_and(|s| !s.is_empty())
        && std::env::var("XENDIT_WEBHOOK_TOKEN")
            .ok()
            .is_some_and(|s| !s.is_empty())
}

async fn apply_order(
    app: &App,
    order_id: &str,
    outcome: &str,
    allow_plan: bool,
) -> Result<(u16, &'static str), Fail> {
    let oid = order_id.to_string();
    let row = app
        .db
        .call(move |t| {
            t.get(
                "SELECT * FROM chat_orders WHERE id = ?",
                &[SqlValue::Text(oid)],
            )
        })
        .await
        .map_err(dbf)?;
    let Some(o) = row else {
        return Ok((200, "ignored"));
    };
    let now_ms = (app.clock)();
    let at = migrate::iso_from_ms(now_ms);
    let kind = o.text("kind");
    if outcome == "paid" && kind == "plan" {
        if !allow_plan {
            return Ok((200, "ignored"));
        }
        let oid = o.text("id");
        let wallet = o.text("wallet");
        let acc = wallet
            .strip_prefix("o:")
            .and_then(|s| s.parse::<i64>().ok())
            .unwrap_or(0);
        let pack = o.text("pack");
        let amount = o.get("amount").and_then(SqlValue::as_i64).unwrap_or(0);
        let currency = o.text("currency");
        let next_billed = migrate::iso_from_ms(now_ms + 30 * DAY_MS);
        let raw = json!({
            "event_id": format!("sandbox-pay:{oid}"),
            "event_type": "subscription.activated",
            "occurred_at": at,
            "data": {
                "account_id": acc,
                "subscription": { "id": oid, "plan": pack, "status": "active", "next_billed_at": next_billed },
                "invoice": { "id": oid, "amount_cents": amount * 100, "currency": currency, "status": "paid", "issued_at": at },
            }
        })
        .to_string();
        let (st, res) =
            billing::apply_sandbox_plan_webhook(app, sandbox_secret(), &raw, now_ms).await?;
        if st != 200 {
            return Ok((st, res));
        }
        app.db
            .call(move |t| {
                t.run(
                    "UPDATE chat_orders SET status = 'paid', paid_at = ? WHERE id = ? AND status <> 'paid'",
                    &[SqlValue::Text(at), SqlValue::Text(oid)],
                )
            })
            .await.map_err(dbf)?;
        return Ok((200, res));
    }
    if outcome == "paid" {
        let oid = o.text("id");
        let wallet = o.text("wallet");
        let credits = o.get("credits").and_then(SqlValue::as_i64).unwrap_or(0);
        let pack = o.text("pack");
        let res = app
            .db
            .tx(move |t| -> Result<&'static str, DbError> {
                let won = t.get(
                    "UPDATE chat_orders SET status = 'paid', paid_at = ? WHERE id = ? AND status <> 'paid' RETURNING id",
                    &[SqlValue::Text(at.clone()), SqlValue::Text(oid.clone())],
                )?;
                if won.is_none() {
                    return Ok("duplicate");
                }
                let w = open_wallet(t, &wallet, &OpenCtx::default(), now_ms)?;
                let note = format!("Top up {pack}");
                append_ledger(t, &w, "purchase", 0, 0, credits, None, Some(&note), Some(&oid), &at)?;
                Ok("applied")
            })
            .await.map_err(dbf)?;
        return Ok((200, res));
    }
    if outcome == "failed" || outcome == "expired" {
        let oid = o.text("id");
        let out_s = outcome.to_string();
        let r = app
            .db
            .call(move |t| {
                t.run(
                    "UPDATE chat_orders SET status = ? WHERE id = ? AND status = 'pending'",
                    &[SqlValue::Text(out_s), SqlValue::Text(oid)],
                )
            })
            .await
            .map_err(dbf)?;
        return Ok((
            200,
            if r.changes > 0 {
                "applied"
            } else {
                "duplicate"
            },
        ));
    }
    Ok((200, "ignored"))
}

/// Verified Xendit credit-pack callback called from `billing.rs` for `solv-credits-*` orders.
pub(crate) async fn credit_callback(
    app: &App,
    raw: &str,
    token: Option<&str>,
) -> Result<(u16, &'static str), Fail> {
    let want = std::env::var("XENDIT_WEBHOOK_TOKEN").unwrap_or_default();
    let Some(got) = token.filter(|t| !t.is_empty() && !want.is_empty()) else {
        return Ok((401, "bad signature"));
    };
    if !safe_eq(got.as_bytes(), want.as_bytes()) {
        return Ok((401, "bad signature"));
    }
    let Ok(e) = jsvalue::parse(raw) else {
        return Ok((400, "bad payload"));
    };
    let id = e
        .get("external_id")
        .filter(|v| v.truthy())
        .map(JsValue::string)
        .unwrap_or_default();
    let st = e
        .get("status")
        .filter(|v| v.truthy())
        .map(JsValue::string)
        .unwrap_or_default()
        .to_uppercase();
    let id_c = id.clone();
    let row = app
        .db
        .call(move |t| {
            t.get(
                "SELECT * FROM chat_orders WHERE id = ?",
                &[SqlValue::Text(id_c)],
            )
        })
        .await
        .map_err(dbf)?;
    let Some(o) = row.filter(|r| r.text("kind") == "credits") else {
        return Ok((200, "ignored"));
    };
    let inv_id = o.text("invoice_id");
    let e_id = e.get("id").filter(|v| v.truthy()).map(JsValue::string);
    let e_cur = e
        .get("currency")
        .filter(|v| v.truthy())
        .map(JsValue::string);
    if (!inv_id.is_empty() && e_id.as_deref().is_some_and(|x| x != inv_id))
        || e_cur.as_deref().is_some_and(|c| c != "IDR")
    {
        return Ok((400, "bad payload"));
    }
    let o_amt = o.get("amount").and_then(SqlValue::as_i64).unwrap_or(0);
    if st == "PAID" || st == "SETTLED" {
        let paid = e
            .get("paid_amount")
            .filter(|v| v.truthy())
            .or_else(|| e.get("amount"))
            .map_or(f64::NAN, JsValue::number);
        if (paid.round() as i64) != o_amt {
            return Ok((400, "bad payload"));
        }
    }
    let outcome = match st.as_str() {
        "PAID" | "SETTLED" => Some("paid"),
        "EXPIRED" => Some("expired"),
        "FAILED" => Some("failed"),
        _ => None,
    };
    match outcome {
        Some(out) => apply_order(app, &id, out, false).await,
        None => Ok((200, "ignored")),
    }
}

// ---- Caller context & helpers ----

struct ChatCaller {
    user: User,
    org_id: Option<i64>,
    org_role: Option<String>,
    plan: &'static str,
    mode: &'static str,
    wallet_kind: &'static str,
    device: String,
}

impl ChatCaller {
    fn wallet_id(&self, kind: Option<&str>) -> String {
        let k = kind.unwrap_or(self.wallet_kind);
        if k == "org"
            && let Some(oid) = self.org_id
        {
            format!("o:{oid}")
        } else {
            format!("u:{}", self.user.id)
        }
    }
    fn open_ctx(&self, wid: &str) -> OpenCtx {
        if wid.starts_with("o:") {
            OpenCtx {
                plan: Some(self.plan.to_string()),
                ..OpenCtx::default()
            }
        } else {
            OpenCtx {
                email: Some(self.user.email.clone()),
                device: self.device.clone(),
                user_id: self.user.id.clone(),
                plan: None,
            }
        }
    }
}

fn query_val<'a>(ctx: &'a Ctx, k: &str) -> Option<&'a str> {
    ctx.query
        .iter()
        .find(|(n, _)| n == k)
        .map(|(_, v)| v.as_str())
}

async fn who(app: &App, ctx: &Ctx) -> Result<ChatCaller, Fail> {
    let user = ctx
        .user
        .clone()
        .ok_or_else(|| Fail::Internal("signed-in route without a user".into()))?;
    let q = query_val(ctx, "org")
        .filter(|s| !s.is_empty())
        .or(ctx.tenant.as_deref())
        .map(str::to_string);
    let uid = user.id.clone();
    let (orgs, pref) = app
        .db
        .call(move |t| {
            let orgs = t.all(
                "SELECT o.id, o.name, m.role, o.plan_tier AS plan FROM members m JOIN accounts o ON o.id = m.account_id WHERE m.user_id = ? ORDER BY o.name",
                &[SqlValue::Text(uid.clone())],
            )?;
            let pref = t.get(
                "SELECT mode, wallet FROM chat_prefs WHERE user_id = ?",
                &[SqlValue::Text(uid)],
            )?;
            Ok((orgs, pref))
        })
        .await
        .map_err(dbf)?;
    let org = match &q {
        Some(want) => {
            let Some(found) = orgs.into_iter().find(|o| {
                o.get("id")
                    .and_then(SqlValue::as_i64)
                    .is_some_and(|i| i.to_string() == *want)
            }) else {
                return Err(http(404, "Organisation not found."));
            };
            Some(found)
        }
        None => orgs.into_iter().next(),
    };
    let plan = org.as_ref().map_or("free", |o| chat_plan(&o.text("plan")));
    let pref_mode = pref.as_ref().map(|r| r.text("mode")).unwrap_or_default();
    let pref_wallet = pref.as_ref().map(|r| r.text("wallet")).unwrap_or_default();
    let wallet_kind = if org.is_some()
        && (pref_wallet == "org" || (pref_wallet.is_empty() && (plan == "plus" || plan == "pro")))
    {
        "org"
    } else {
        "personal"
    };
    let device = js::node_header(&ctx.headers, "x-solv-device").unwrap_or_default();
    Ok(ChatCaller {
        user,
        org_id: org
            .as_ref()
            .and_then(|o| o.get("id").and_then(SqlValue::as_i64)),
        org_role: org.map(|o| o.text("role")),
        plan,
        mode: if pref_mode == "byok" {
            "byok"
        } else {
            "credits"
        },
        wallet_kind,
        device,
    })
}

async fn open_view(app: &App, c: &ChatCaller, wid: String) -> Result<Wallet, Fail> {
    let octx = c.open_ctx(&wid);
    let now_ms = (app.clock)();
    let w = app
        .db
        .tx(move |t| open_wallet(t, &wid, &octx, now_ms))
        .await
        .map_err(dbf)?;
    Ok(w)
}

async fn byok_for(app: &App, c: &ChatCaller) -> Result<ByokInfo, Fail> {
    match c.org_id {
        Some(oid) => ai::byok_of(app, oid).await,
        None => Ok(ByokInfo {
            status: "unset",
            provider: None,
            name: String::new(),
            hint: None,
            models: vec![],
            model: None,
        }),
    }
}

fn today_iso(now_ms: i64) -> String {
    let iso = migrate::iso_from_ms(now_ms);
    format!("{}T00:00:00.000Z", iso.get(..10).unwrap_or(""))
}

async fn me_json(app: &App, c: &ChatCaller) -> Result<String, Fail> {
    let personal = open_view(app, c, format!("u:{}", c.user.id)).await?;
    let org_w = match c.org_id {
        Some(oid) => Some(open_view(app, c, format!("o:{oid}")).await?),
        None => None,
    };
    let lim = limits_of(c.plan, c.mode);
    let since = today_iso((app.clock)());
    let uid = c.user.id.clone();
    let (used, runs) = app
        .db
        .call(move |t| {
            let u = t
                .get(
                    "SELECT COUNT(*) AS n FROM chat_turns WHERE user_id = ? AND mode = 'credits' AND created_at >= ?",
                    &[SqlValue::Text(uid.clone()), SqlValue::Text(since.clone())],
                )?
                .and_then(|r| r.get("n").and_then(SqlValue::as_i64))
                .unwrap_or(0);
            let r = t
                .get(
                    "SELECT COUNT(*) AS n FROM chat_turns WHERE user_id = ? AND mode = 'credits' AND cols >= 2 AND created_at >= ?",
                    &[SqlValue::Text(uid), SqlValue::Text(since)],
                )?
                .and_then(|r| r.get("n").and_then(SqlValue::as_i64))
                .unwrap_or(0);
            Ok((u, r))
        })
        .await.map_err(dbf)?;
    let b = byok_for(app, c).await?;
    let opt_i = |v: Option<i64>| v.map_or_else(|| "null".into(), |x| x.to_string());
    let opt_s = |v: Option<&str>| v.map_or_else(|| "null".into(), |x| json!(x).to_string());
    let fair = if lim.fair_use {
        js::object(vec![
            ("messages".into(), json!(FAIR_USE_MESSAGES)),
            ("minutes".into(), json!(FAIR_USE_MINUTES)),
        ])
    } else {
        "null".into()
    };
    Ok(js::object_raw(vec![
        ("plan".into(), json!(c.plan).to_string()),
        ("mode".into(), json!(c.mode).to_string()),
        ("wallet".into(), json!(c.wallet_kind).to_string()),
        (
            "balance".into(),
            js::object_raw(vec![
                ("personal".into(), personal.view_json()),
                (
                    "org".into(),
                    org_w.map_or_else(|| "null".into(), |w| w.view_json()),
                ),
            ]),
        ),
        (
            "limits".into(),
            js::object_raw(vec![
                (
                    "dailyCreditMessages".into(),
                    opt_i(lim.daily_credit_messages),
                ),
                ("usedToday".into(), used.to_string()),
                ("compareMax".into(), lim.compare_max.to_string()),
                ("compareRunsPerDay".into(), opt_i(lim.compare_runs_per_day)),
                ("compareRunsUsed".into(), runs.to_string()),
                ("models".into(), json!(lim.models).to_string()),
                ("fairUse".into(), fair),
            ]),
        ),
        (
            "byok".into(),
            js::object_raw(vec![
                ("status".into(), json!(b.status).to_string()),
                ("provider".into(), opt_s(b.provider.as_deref())),
                ("hint".into(), opt_s(b.hint.as_deref())),
                ("models".into(), json!(b.models).to_string()),
            ]),
        ),
    ]))
}

// ---- upstream & turn SSE ----

fn fake_mode() -> bool {
    std::env::var("SOLV_CHAT_FAKE").as_deref() == Ok("1")
}

fn house_key_cfg() -> Option<ai::EffectiveProvider> {
    let key = std::env::var("SOLV_CHAT_UPSTREAM_KEY").unwrap_or_default();
    let key = js::trim(&key).to_string();
    if key.is_empty() {
        return None;
    }
    let pid = std::env::var("SOLV_CHAT_UPSTREAM_PROVIDER")
        .ok()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "openrouter".into());
    let preset = preset_by_id(&pid);
    let base = std::env::var("SOLV_CHAT_UPSTREAM_BASE_URL")
        .ok()
        .map(|s| js::trim(&s).to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| preset.base_url.to_string());
    Some(ai::EffectiveProvider {
        id: preset.id,
        name: preset.name,
        kind: preset.kind,
        base_url: base,
        api_key: key,
        model: preset.model.to_string(),
        needs_key: preset.needs_key,
        local: preset.local,
        decision: preset.decision,
        connected: true,
        models: vec![],
    })
}

/// `houseEgress` of server/chat/upstream.mjs: the house key's prompt masked like `ai::byok_chat` (egress default policy: e-mail and
/// phones) unless the house provider is on this machine; the map restores the reply.
fn house_outgoing(
    p: &ai::EffectiveProvider,
    system: &str,
    messages: &[Value],
) -> (String, Vec<Value>, Option<crate::egress::RedactMap>) {
    if crate::egress::is_local_provider(p.kind, &p.base_url) {
        return (system.to_string(), messages.to_vec(), None);
    }
    let pol = crate::egress::policy_of(None);
    let (s, m, map) = crate::egress::redact_messages(system, messages, &pol.redact);
    (s, m, Some(map))
}

fn house_org_id() -> Option<i64> {
    if house_key_cfg().is_some() {
        return None;
    }
    let raw = std::env::var("SOLV_CHAT_UPSTREAM_ORG").unwrap_or_default();
    let t = js::trim(&raw);
    if t.is_empty() || !t.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    if std::env::var("NODE_ENV").as_deref() == Ok("production") {
        return None;
    }
    t.parse::<i64>().ok()
}

async fn upstream_ready(app: &App) -> bool {
    if fake_mode() || house_key_cfg().is_some() {
        return true;
    }
    if let Some(oid) = house_org_id() {
        return ai::byok_of(app, oid)
            .await
            .is_ok_and(|b| b.status == "connected");
    }
    false
}

fn sse_frame(event: &str, data_json: &str) -> String {
    format!("event: {event}\ndata: {data_json}\n\n")
}

fn sse_reply(app: &App, body: Body) -> Reply {
    let sid = collab::put_body(body);
    let mut headers = vec![
        (collab::STREAM_HEADER, sid),
        ("content-type", "text/event-stream; charset=utf-8".into()),
        ("cache-control", "no-store".into()),
        ("x-accel-buffering", "no".into()),
    ];
    for (k, v) in hardening::security_headers(app.config.production) {
        headers.push((k, v.into()));
    }
    Reply {
        status: 200,
        body: None,
        headers,
    }
}

async fn wallet_row(app: &App, wid: String) -> Result<Wallet, Fail> {
    let row = app
        .db
        .call(move |t| {
            t.get(
                "SELECT * FROM chat_wallets WHERE id = ?",
                &[SqlValue::Text(wid)],
            )
        })
        .await
        .map_err(dbf)?;
    Ok(match row {
        Some(r) => Wallet::of(&r),
        None => Wallet {
            id: String::new(),
            starter: 0,
            monthly: 0,
            purchased: 0,
            starter_expires_at: None,
            monthly_period: None,
        },
    })
}

async fn replay_turn(app: &App, turn_id: String, wallet: Option<String>) -> Result<Reply, Fail> {
    let tid = turn_id.clone();
    let runs = app
        .db
        .call(move |t| {
            t.all(
                "SELECT * FROM chat_runs WHERE turn_id = ? ORDER BY col",
                &[SqlValue::Text(tid)],
            )
        })
        .await
        .map_err(dbf)?;
    let cols_json: Vec<String> = runs
        .iter()
        .map(|r| {
            js::object(vec![
                (
                    "col".into(),
                    json!(r.get("col").and_then(SqlValue::as_i64).unwrap_or(0)),
                ),
                ("model".into(), json!(r.text("model"))),
                ("name".into(), json!(r.text("name"))),
            ])
        })
        .collect();
    let mut frames = vec![sse_frame(
        "start",
        &js::object_raw(vec![
            ("turnId".into(), json!(turn_id).to_string()),
            ("columns".into(), format!("[{}]", cols_json.join(","))),
            ("hold".into(), "0".into()),
        ]),
    )];
    for r in &runs {
        let col = r.get("col").and_then(SqlValue::as_i64).unwrap_or(0);
        if r.text("status") == "done" {
            let txt = r.text("text");
            if !txt.is_empty() {
                frames.push(sse_frame(
                    "delta",
                    &js::object(vec![
                        ("col".into(), json!(col)),
                        ("text".into(), json!(txt)),
                    ]),
                ));
            }
            frames.push(sse_frame(
                "done",
                &js::object_raw(vec![
                    ("col".into(), col.to_string()),
                    (
                        "usage".into(),
                        js::object(vec![
                            (
                                "inTok".into(),
                                json!(r.get("in_tok").and_then(SqlValue::as_i64).unwrap_or(0)),
                            ),
                            (
                                "outTok".into(),
                                json!(r.get("out_tok").and_then(SqlValue::as_i64).unwrap_or(0)),
                            ),
                            (
                                "credits".into(),
                                json!(r.get("credits").and_then(SqlValue::as_i64).unwrap_or(0)),
                            ),
                        ]),
                    ),
                ]),
            ));
        } else {
            let err_s = r.text("error");
            let g_val = serde_json::from_str::<Value>(&err_s).ok();
            let err_json = match g_val {
                Some(Value::Object(m)) => {
                    let mut pairs = vec![("col".into(), col.to_string())];
                    for (k, v) in m {
                        pairs.push((k, v.to_string()));
                    }
                    js::object_raw(pairs)
                }
                _ => js::object_raw(vec![
                    ("col".into(), col.to_string()),
                    ("code".into(), r#""upstream_error""#.into()),
                    (
                        "message".into(),
                        r#""The model did not answer. Try again.""#.into(),
                    ),
                    ("cta".into(), cta_json(Some("retry"))),
                ]),
            };
            frames.push(sse_frame("error", &err_json));
        }
    }
    let bal = match wallet {
        Some(wid) => wallet_row(app, wid).await?.view_json(),
        None => "null".into(),
    };
    frames.push(sse_frame(
        "end",
        &js::object_raw(vec![
            ("turnId".into(), json!(turn_id).to_string()),
            ("balance".into(), bal),
        ]),
    ));
    let payload: String = frames.concat();
    Ok(sse_reply(app, Body::from(Bytes::from(payload))))
}

async fn sweep_stale(app: &App, user_id: &str) -> Result<(), Fail> {
    let now_ms = (app.clock)();
    let cutoff = migrate::iso_from_ms(now_ms - STALE_MS);
    let uid = user_id.to_string();
    let stale = app
        .db
        .call(move |t| {
            t.all(
                "SELECT id, cols FROM chat_turns WHERE user_id = ? AND status = 'running' AND created_at < ?",
                &[SqlValue::Text(uid), SqlValue::Text(cutoff)],
            )
        })
        .await.map_err(dbf)?;
    for row in stale {
        let tid = row.text("id");
        let cols = row.get("cols").and_then(SqlValue::as_i64).unwrap_or(0);
        for col in 0..cols {
            release_hold(app, format!("{tid}:{col}"), "Released (stale)").await?;
        }
        let at = migrate::iso_from_ms((app.clock)());
        let tid2 = tid.clone();
        app.db
            .call(move |t| {
                t.run(
                    "UPDATE chat_runs SET status = 'aborted' WHERE turn_id = ? AND status = 'running'",
                    &[SqlValue::Text(tid)],
                )?;
                t.run(
                    "UPDATE chat_turns SET status = 'done', finished_at = ? WHERE id = ? AND status = 'running'",
                    &[SqlValue::Text(at), SqlValue::Text(tid2)],
                )?;
                Ok(())
            })
            .await.map_err(dbf)?;
    }
    Ok(())
}

#[derive(Clone)]
struct ColPlan {
    col: usize,
    model: String,
    name: String,
    spec: Option<ModelSpec>,
    hold: i64,
}

async fn handle_turn(app: &App, ctx: &Ctx) -> Result<Reply, Fail> {
    let c = who(app, ctx).await?;
    let b = &ctx.body;
    let turn_id = b
        .get("turnId")
        .filter(|v| js::truthy(v))
        .map(js::string_of)
        .unwrap_or_default();
    if !(8..=64).contains(&turn_id.len())
        || !turn_id
            .bytes()
            .all(|x| x.is_ascii_alphanumeric() || x == b'_' || x == b'-')
    {
        return Err(http(
            400,
            "turnId must be a client id of 8 to 64 letters, digits, - or _.",
        ));
    }
    let models: Vec<String> = match b.get("models") {
        Some(Value::Array(a)) if !a.is_empty() => {
            let mut out = vec![];
            for item in a {
                let Some(s) = item.as_str().filter(|s| !s.is_empty()) else {
                    return Err(http(400, "models must list 1 to 4 model ids."));
                };
                out.push(s.to_string());
            }
            out
        }
        _ => return Err(http(400, "models must list 1 to 4 model ids.")),
    };
    let messages: Vec<(String, String)> = match b.get("messages") {
        Some(Value::Array(a)) if !a.is_empty() => {
            let mut out = vec![];
            for item in a {
                let role = item.get("role").and_then(Value::as_str);
                let content = item.get("content").and_then(Value::as_str);
                match (role, content) {
                    (Some(r @ ("user" | "assistant" | "system")), Some(txt)) => {
                        out.push((r.to_string(), txt.to_string()));
                    }
                    _ => return Err(http(400, "messages must be a list of { role, content }.")),
                }
            }
            out
        }
        _ => return Err(http(400, "messages must be a list of { role, content }.")),
    };
    let atts = match b.get("attachments") {
        None | Some(Value::Null) => vec![],
        Some(Value::Array(a)) => a.clone(),
        _ => return Err(http(400, "attachments must be a list.")),
    };
    let req_mode = match b.get("mode") {
        None | Some(Value::Null) => None,
        Some(Value::String(s)) if s == "credits" => Some("credits"),
        Some(Value::String(s)) if s == "byok" => Some("byok"),
        _ => return Err(http(400, "mode is credits or byok.")),
    };
    let checked_ctx = check_context(b.get("context"))?;
    let mut system = context_system(checked_ctx);
    let mut prompt = vec![];
    if !system.is_empty() {
        prompt.push(("system".to_string(), system.clone()));
    }
    prompt.extend(messages.iter().cloned());
    let mode = req_mode.unwrap_or(c.mode);

    let tid_c = turn_id.clone();
    let prior = app
        .db
        .call(move |t| {
            t.get(
                "SELECT * FROM chat_turns WHERE id = ?",
                &[SqlValue::Text(tid_c)],
            )
        })
        .await
        .map_err(dbf)?;
    if let Some(p) = prior {
        if p.text("user_id") != c.user.id {
            return Err(http(409, "That turnId is taken."));
        }
        if p.text("status") == "done" {
            let w = p.get("wallet").and_then(|v| match v {
                SqlValue::Text(s) if !s.is_empty() => Some(s.clone()),
                _ => None,
            });
            return replay_turn(app, turn_id, w).await;
        }
        return Err(refuse_gate(
            "concurrent_turn",
            "Another message is still being answered. Wait for it or stop it first.",
            None,
        ));
    }
    sweep_stale(app, &c.user.id).await?;

    let lim = limits_of(c.plan, mode);
    let att_bytes: f64 = atts
        .iter()
        .map(|a| a.get("size").and_then(Value::as_f64).unwrap_or(0.0))
        .sum();
    if atts.len() > ATTACH_COUNT || att_bytes > ATTACH_BYTES {
        return Err(refuse_gate(
            "attachment_limit",
            "Attach at most 5 files and 20 MB in one message.",
            None,
        ));
    }
    // uploaded files and @mentioned paths as text (routes/attach.rs, Node chat/attach.mjs), into the system prompt
    let roots = super::attach::roots_from_env();
    let files = super::attach::attachment_block(&atts, &roots)
        .map_err(|m| refuse_gate("attachment_refused", &m, None))?;
    if !files.is_empty() {
        system = if system.is_empty() {
            files
        } else {
            format!("{system}\n\n{files}")
        };
        prompt = vec![("system".to_string(), system.clone())];
        prompt.extend(messages.iter().cloned());
    }
    if models.len() > 4 || models.len() > lim.compare_max {
        return Err(refuse_gate(
            "compare_limit",
            format!(
                "Your plan compares up to {} models at once.",
                lim.compare_max
            ),
            if mode == "byok" { None } else { Some("plans") },
        ));
    }

    let rate = idr_rate();
    let mut byok_name = String::new();
    let cols: Vec<ColPlan> = if mode == "credits" {
        if !upstream_ready(app).await {
            return Err(refuse_gate(
                "upstream_error",
                "Credits mode is not set up on this server",
                None,
            ));
        }
        let mut out = vec![];
        for (col, id) in models.iter().enumerate() {
            let resolved = if id == "auto" {
                auto_model(c.plan)
            } else {
                id.as_str()
            };
            let Some(m) = model_by_id(resolved) else {
                return Err(http(400, format!("Unknown model {id}.")));
            };
            if lim.models == "standard" && m.tier != "standard" {
                return Err(refuse_gate(
                    "feature_locked",
                    format!(
                        "{} is a Premium model. Free includes Standard models; see plans for all models.",
                        m.name
                    ),
                    Some("plans"),
                ));
            }
            out.push(ColPlan {
                col,
                model: m.id.to_string(),
                name: m.name.to_string(),
                spec: Some(m),
                hold: hold_for(m, &prompt, rate),
            });
        }
        out
    } else {
        let bk = byok_for(app, &c).await?;
        byok_name = bk.name.clone();
        if bk.status == "unset" {
            return Err(refuse_gate(
                "byok_key_invalid",
                "No API key is set up yet. Add your key or use credits.",
                Some("fixkey"),
            ));
        }
        if bk.status == "invalid" {
            return Err(refuse_gate(
                "byok_key_invalid",
                format!(
                    "Your API key was rejected by {}. Update key or use credits.",
                    bk.name
                ),
                Some("fixkey"),
            ));
        }
        let mut out = vec![];
        for (col, id) in models.iter().enumerate() {
            let model = if id == "auto" {
                bk.model
                    .clone()
                    .or_else(|| bk.models.first().cloned())
                    .unwrap_or_default()
            } else {
                if !bk.models.is_empty() && !bk.models.contains(id) {
                    return Err(refuse_gate(
                        "model_not_in_provider",
                        format!("{} isn't available with this key.", model_label(id)),
                        None,
                    ));
                }
                id.clone()
            };
            let lbl = model_label(&model);
            let name = if lbl.is_empty() { bk.name.clone() } else { lbl };
            out.push(ColPlan {
                col,
                model,
                name,
                spec: None,
                hold: 0,
            });
        }
        out
    };

    let wallet_id = (mode == "credits").then(|| c.wallet_id(None));
    let source = match b.get("source").and_then(Value::as_str) {
        Some(s @ ("home" | "dock" | "agent" | "skill")) => s.to_string(),
        _ if b.get("skill").is_some_and(js::truthy) => "skill".into(),
        _ => "home".into(),
    };
    let session_id = b
        .get("sessionId")
        .filter(|v| !v.is_null())
        .map(|v| js::slice_utf16(&js::string_of(v), 128));

    let now_ms = (app.clock)();
    let at = migrate::iso_from_ms(now_ms);
    let since_day = today_iso(now_ms);
    let since_fair = migrate::iso_from_ms(now_ms - FAIR_USE_MINUTES * 60_000);
    let uid = c.user.id.clone();
    let tid = turn_id.clone();
    let wid_opt = wallet_id.clone();
    let octx = wallet_id
        .as_deref()
        .map(|wid| c.open_ctx(wid))
        .unwrap_or_default();
    let cols_tx = cols.clone();
    let org_num = c.org_id.unwrap_or(0);
    let mode_s = mode.to_string();

    enum TxErr {
        Db(DbError),
        Gate(Fail),
    }
    impl From<DbError> for TxErr {
        fn from(e: DbError) -> Self {
            TxErr::Db(e)
        }
    }

    let hold_total = app
        .db
        .tx(move |t| -> Result<i64, TxErr> {
            t.run(
                "INSERT INTO chat_prefs (user_id) VALUES (?) ON CONFLICT (user_id) DO NOTHING",
                &[SqlValue::Text(uid.clone())],
            )?;
            let _ = t.get(
                "SELECT user_id FROM chat_prefs WHERE user_id = ?",
                &[SqlValue::Text(uid.clone())],
            )?;
            if t.get(
                "SELECT id FROM chat_turns WHERE user_id = ? AND status = 'running'",
                &[SqlValue::Text(uid.clone())],
            )?
            .is_some()
            {
                return Err(TxErr::Gate(refuse_gate(
                    "concurrent_turn",
                    "Another message is still being answered. Wait for it or stop it first.",
                    None,
                )));
            }
            let mut total = 0_i64;
            if mode_s == "credits" {
                if let Some(cap) = lim.daily_credit_messages {
                    let used = t
                        .get(
                            "SELECT COUNT(*) AS n FROM chat_turns WHERE user_id = ? AND mode = 'credits' AND created_at >= ?",
                            &[SqlValue::Text(uid.clone()), SqlValue::Text(since_day.clone())],
                        )?
                        .and_then(|r| r.get("n").and_then(SqlValue::as_i64))
                        .unwrap_or(0);
                    if used >= cap {
                        return Err(TxErr::Gate(refuse_gate(
                            "daily_limit_reached",
                            format!("You have used today's {cap} credit messages on the Free plan. Use your own API key or see plans."),
                            Some("plans"),
                        )));
                    }
                }
                if cols_tx.len() >= 2
                    && let Some(cap) = lim.compare_runs_per_day
                {
                    let used = t
                        .get(
                            "SELECT COUNT(*) AS n FROM chat_turns WHERE user_id = ? AND mode = 'credits' AND cols >= 2 AND created_at >= ?",
                            &[SqlValue::Text(uid.clone()), SqlValue::Text(since_day)],
                        )?
                        .and_then(|r| r.get("n").and_then(SqlValue::as_i64))
                        .unwrap_or(0);
                    if used >= cap {
                        return Err(TxErr::Gate(refuse_gate(
                            "compare_limit",
                            format!("The Free plan includes {cap} compare runs a day. Use your own API key or see plans."),
                            Some("plans"),
                        )));
                    }
                }
                if lim.fair_use {
                    let used = t
                        .get(
                            "SELECT COUNT(*) AS n FROM chat_turns WHERE user_id = ? AND mode = 'credits' AND created_at >= ?",
                            &[SqlValue::Text(uid.clone()), SqlValue::Text(since_fair)],
                        )?
                        .and_then(|r| r.get("n").and_then(SqlValue::as_i64))
                        .unwrap_or(0);
                    if used >= FAIR_USE_MESSAGES {
                        return Err(TxErr::Gate(refuse_gate(
                            "rate_limited",
                            format!("Fair use is {FAIR_USE_MESSAGES} messages in {FAIR_USE_MINUTES} minutes. Wait a moment and try again."),
                            None,
                        )));
                    }
                }
                if let Some(wid) = &wid_opt {
                    let mut w = open_wallet(t, wid, &octx, now_ms)?;
                    total = cols_tx.iter().map(|x| x.hold).sum();
                    if w.balance() < total {
                        return Err(TxErr::Gate(refuse_gate(
                            "insufficient_credits",
                            "Not enough credits for this message. Top up or use your own API key.",
                            Some("topup"),
                        )));
                    }
                    for x in &cols_tx {
                        let hid = format!("{tid}:{}", x.col);
                        w = hold_wallet(t, &w, &hid, x.hold, &x.model, &at)?
                            .ok_or_else(|| {
                                TxErr::Gate(refuse_gate(
                                    "insufficient_credits",
                                    "Not enough credits for this message. Top up or use your own API key.",
                                    Some("topup"),
                                ))
                            })?;
                    }
                }
            }
            let ins = t.get(
                "INSERT INTO chat_turns (id, user_id, account_id, session_id, mode, wallet, cols, source, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'running', ?) ON CONFLICT (id) DO NOTHING RETURNING id",
                &[
                    SqlValue::Text(tid.clone()),
                    SqlValue::Text(uid),
                    SqlValue::Integer(org_num),
                    session_id.map_or(SqlValue::Null, SqlValue::Text),
                    SqlValue::Text(mode_s),
                    wid_opt.map_or(SqlValue::Null, SqlValue::Text),
                    SqlValue::Integer(cols_tx.len() as i64),
                    SqlValue::Text(source),
                    SqlValue::Text(at),
                ],
            )?;
            if ins.is_none() {
                return Err(TxErr::Gate(refuse_gate(
                    "concurrent_turn",
                    "Another message is still being answered. Wait for it or stop it first.",
                    None,
                )));
            }
            for x in &cols_tx {
                t.run(
                    "INSERT INTO chat_runs (turn_id, col, model, name, status) VALUES (?, ?, ?, ?, 'running')",
                    &[
                        SqlValue::Text(tid.clone()),
                        SqlValue::Integer(x.col as i64),
                        SqlValue::Text(x.model.clone()),
                        SqlValue::Text(x.name.clone()),
                    ],
                )?;
            }
            Ok(total)
        })
        .await
        .map_err(|e| match e {
            TxErr::Db(d) => dbf(d),
            TxErr::Gate(f) => f,
        })?;

    // Stream start, run columns, settle/release holds, close turn.
    let mut out_frames = String::new();
    let cols_json: Vec<String> = cols
        .iter()
        .map(|x| {
            js::object(vec![
                ("col".into(), json!(x.col)),
                ("model".into(), json!(x.model)),
                ("name".into(), json!(x.name)),
            ])
        })
        .collect();
    out_frames.push_str(&sse_frame(
        "start",
        &js::object_raw(vec![
            ("turnId".into(), json!(turn_id).to_string()),
            ("columns".into(), format!("[{}]", cols_json.join(","))),
            ("hold".into(), hold_total.to_string()),
        ]),
    ));

    let msg_vals: Vec<Value> = messages
        .iter()
        .map(|(r, t)| json!({ "role": r, "content": t }))
        .collect();
    let last_user = messages
        .iter()
        .rev()
        .find(|(r, _)| r == "user")
        .map(|(_, t)| t.as_str())
        .unwrap_or("");

    fn piece_re() -> &'static Option<Regex> {
        static PIECE_RE: OnceLock<Option<Regex>> = OnceLock::new();
        PIECE_RE.get_or_init(|| Regex::new(r"\S+\s*").ok())
    }
    type ColOut =
        Result<(String, i64, i64, Vec<String>), (u16, bool, Option<(&'static str, String)>)>;

    for x in &cols {
        let hold_id = format!("{turn_id}:{}", x.col);
        let col_res: ColOut = if mode == "credits" {
            if fake_mode() {
                if last_user.contains(&format!("[fail:{}]", x.model)) {
                    Err((500, false, None))
                } else {
                    let text = if last_user.contains("[system]") {
                        format!("{} system: {system}", x.model)
                    } else {
                        format!("{} says: {last_user}", x.model)
                    };
                    let pieces: Vec<String> = piece_re()
                        .as_ref()
                        .map(|re| {
                            re.find_iter(&text)
                                .map(|m| m.as_str().to_string())
                                .collect()
                        })
                        .filter(|v: &Vec<String>| !v.is_empty())
                        .unwrap_or_else(|| vec![text.clone()]);
                    Ok((
                        text.clone(),
                        prompt_tokens(&prompt),
                        tokens_of(&text),
                        pieces,
                    ))
                }
            } else if let Some(mut house) = house_key_cfg() {
                house.model = if house.kind == "anthropic" {
                    anthropic_wire_id(&x.model).to_string()
                } else {
                    x.model.clone()
                };
                let (h_sys, h_msgs, h_map) = house_outgoing(&house, &system, &msg_vals);
                match ai::call_model(&house, &h_sys, &h_msgs).await {
                    Ok(mut rep) => {
                        if let Some(m) = &h_map {
                            rep.text = crate::egress::rehydrate(&rep.text, m);
                        }
                        let pieces = if rep.text.is_empty() {
                            vec![]
                        } else {
                            vec![rep.text.clone()]
                        };
                        Ok((
                            rep.text.clone(),
                            prompt_tokens(&prompt),
                            tokens_of(&rep.text),
                            pieces,
                        ))
                    }
                    Err(e) => Err((e.status, false, e.code.map(|c| (c, e.message)))),
                }
            } else if let Some(oid) = house_org_id() {
                let bk = ai::byok_of(app, oid).await.ok();
                let m_arg = bk
                    .as_ref()
                    .filter(|b| b.provider.as_deref() == Some("openrouter"))
                    .map(|_| x.model.as_str());
                match ai::byok_chat(app, oid, m_arg, &system, &msg_vals).await {
                    Ok(rep) => {
                        let pieces = if rep.text.is_empty() {
                            vec![]
                        } else {
                            vec![rep.text.clone()]
                        };
                        Ok((
                            rep.text.clone(),
                            prompt_tokens(&prompt),
                            tokens_of(&rep.text),
                            pieces,
                        ))
                    }
                    Err(e) => Err((e.status, false, e.code.map(|c| (c, e.message)))),
                }
            } else {
                Err((0, true, None))
            }
        } else {
            let oid = c.org_id.unwrap_or(0);
            match ai::byok_chat(app, oid, Some(&x.model), &system, &msg_vals).await {
                Ok(rep) => {
                    let pieces = if rep.text.is_empty() {
                        vec![]
                    } else {
                        vec![rep.text.clone()]
                    };
                    Ok((
                        rep.text.clone(),
                        prompt_tokens(&prompt),
                        tokens_of(&rep.text),
                        pieces,
                    ))
                }
                Err(e) => Err((e.status, false, e.code.map(|c| (c, e.message)))),
            }
        };

        match col_res {
            Ok((text, in_tok, out_tok, pieces)) => {
                for p in pieces {
                    if !p.is_empty() {
                        out_frames.push_str(&sse_frame(
                            "delta",
                            &js::object(vec![
                                ("col".into(), json!(x.col)),
                                ("text".into(), json!(p)),
                            ]),
                        ));
                    }
                }
                let charged = if mode == "credits"
                    && let Some(spec) = x.spec
                {
                    let cost = credits_for(spec, in_tok, out_tok, rate);
                    settle_hold(app, hold_id.clone(), cost, x.model.clone())
                        .await?
                        .unwrap_or(0)
                } else {
                    0
                };
                let tid_u = turn_id.clone();
                let col_i = x.col as i64;
                let cap_txt = js::slice_utf16(&text, TEXT_CAP);
                app.db
                    .call(move |t| {
                        t.run(
                            "UPDATE chat_runs SET in_tok = ?, out_tok = ?, credits = ?, status = 'done', text = ? WHERE turn_id = ? AND col = ?",
                            &[
                                SqlValue::Integer(in_tok),
                                SqlValue::Integer(out_tok),
                                SqlValue::Integer(charged),
                                SqlValue::Text(cap_txt),
                                SqlValue::Text(tid_u),
                                SqlValue::Integer(col_i),
                            ],
                        )
                    })
                    .await.map_err(dbf)?;
                out_frames.push_str(&sse_frame(
                    "done",
                    &js::object_raw(vec![
                        ("col".into(), x.col.to_string()),
                        (
                            "usage".into(),
                            js::object(vec![
                                ("inTok".into(), json!(in_tok)),
                                ("outTok".into(), json!(out_tok)),
                                ("credits".into(), json!(charged)),
                            ]),
                        ),
                    ]),
                ));
            }
            Err((status, no_upstream, egress)) => {
                if mode == "credits" {
                    let _ = release_hold(app, hold_id.clone(), "Column failed").await;
                }
                let (code, msg, cta) = if let Some((c, m)) = egress.filter(|_| status == 403) {
                    (c, m, None)
                } else if no_upstream {
                    (
                        "upstream_error",
                        "Credits mode is not set up on this server".to_string(),
                        None,
                    )
                } else if mode == "byok" && (status == 401 || status == 403) {
                    (
                        "byok_key_invalid",
                        format!(
                            "Your API key was rejected by {byok_name}. Update key or use credits."
                        ),
                        Some("fixkey"),
                    )
                } else if mode == "byok" && status == 429 {
                    (
                        "rate_limited",
                        format!(
                            "{byok_name} is rate limiting your key. Try again shortly, or use credits for this message."
                        ),
                        Some("credits"),
                    )
                } else {
                    (
                        "upstream_error",
                        "The model did not answer. Try again.".to_string(),
                        Some("retry"),
                    )
                };
                let g_json = gate_obj(code, &msg, cta);
                let tid_u = turn_id.clone();
                let col_i = x.col as i64;
                let g_c = g_json.clone();
                app.db
                    .call(move |t| {
                        t.run(
                            "UPDATE chat_runs SET status = 'error', error = ? WHERE turn_id = ? AND col = ?",
                            &[SqlValue::Text(g_c), SqlValue::Text(tid_u), SqlValue::Integer(col_i)],
                        )
                    })
                    .await.map_err(dbf)?;
                out_frames.push_str(&sse_frame(
                    "error",
                    &js::object_raw(vec![
                        ("col".into(), x.col.to_string()),
                        ("code".into(), json!(code).to_string()),
                        ("message".into(), json!(msg).to_string()),
                        ("cta".into(), cta_json(cta)),
                    ]),
                ));
            }
        }
    }

    if mode == "credits" {
        for x in &cols {
            let _ = release_hold(app, format!("{turn_id}:{}", x.col), "Released").await;
        }
    }
    let fin_at = migrate::iso_from_ms((app.clock)());
    let tid_fin = turn_id.clone();
    app.db
        .call(move |t| {
            t.run(
                "UPDATE chat_turns SET status = 'done', finished_at = ? WHERE id = ?",
                &[SqlValue::Text(fin_at), SqlValue::Text(tid_fin)],
            )
        })
        .await
        .map_err(dbf)?;
    let bal = match wallet_id {
        Some(wid) => wallet_row(app, wid).await?.view_json(),
        None => "null".into(),
    };
    out_frames.push_str(&sse_frame(
        "end",
        &js::object_raw(vec![
            ("turnId".into(), json!(turn_id).to_string()),
            ("balance".into(), bal),
        ]),
    ));
    Ok(sse_reply(app, Body::from(Bytes::from(out_frames))))
}

// ---- usage / runs / csv ----

struct UsageScope {
    where_col: &'static str,
    arg: String,
    since: String,
    period: String,
}

async fn usage_scope(app: &App, ctx: &Ctx) -> Result<UsageScope, Fail> {
    let user = ctx
        .user
        .as_ref()
        .ok_or_else(|| Fail::Internal("signed-in route without a user".into()))?;
    let p = query_val(ctx, "period")
        .filter(|s| !s.is_empty())
        .unwrap_or("30");
    let days: Option<i64> = if p == "7" {
        Some(7)
    } else if p == "all" {
        None
    } else {
        Some(30)
    };
    let since = match days {
        Some(d) => {
            let t0 = migrate::now_ms();
            let day_start = t0.div_euclid(DAY_MS) * DAY_MS;
            migrate::iso_from_ms(day_start - (d - 1) * DAY_MS)
        }
        None => String::new(),
    };
    if query_val(ctx, "scope") == Some("org") {
        let c = who(app, ctx).await?;
        let Some(oid) = c.org_id else {
            return Err(http(404, "Organisation not found."));
        };
        return Ok(UsageScope {
            where_col: "t.wallet = ?",
            arg: format!("o:{oid}"),
            since,
            period: p.to_string(),
        });
    }
    Ok(UsageScope {
        where_col: "t.user_id = ?",
        arg: user.id.clone(),
        since,
        period: p.to_string(),
    })
}

async fn handle_usage(app: &App, ctx: &Ctx) -> Result<String, Fail> {
    let s = usage_scope(app, ctx).await?;
    let w = format!(
        "FROM chat_turns t LEFT JOIN chat_runs r ON r.turn_id = t.id WHERE {} AND t.created_at >= ?",
        s.where_col
    );
    let where_col = s.where_col;
    let arg = s.arg;
    let since = s.since;
    let out = app
        .db
        .call(move |t| {
            let a = [SqlValue::Text(arg), SqlValue::Text(since)];
            let credits = t
                .get(&format!("SELECT COALESCE(SUM(r.credits), 0) AS credits {w}"), &a)?
                .and_then(|r| r.get("credits").and_then(SqlValue::as_i64))
                .unwrap_or(0);
            let msgs = t.get(
                &format!(
                    "SELECT COUNT(*) AS n, COALESCE(SUM(CASE WHEN t.cols >= 2 THEN 1 ELSE 0 END), 0) AS c FROM chat_turns t WHERE {where_col} AND t.created_at >= ?"
                ),
                &a,
            )?;
            let messages = msgs
                .as_ref()
                .and_then(|r| r.get("n").and_then(SqlValue::as_i64))
                .unwrap_or(0);
            let compares = msgs
                .as_ref()
                .and_then(|r| r.get("c").and_then(SqlValue::as_i64))
                .unwrap_or(0);
            let per_day: Vec<String> = t
                .all(
                    &format!(
                        "SELECT substr(t.created_at, 1, 10) AS day, COALESCE(SUM(r.credits), 0) AS credits {w} GROUP BY substr(t.created_at, 1, 10) ORDER BY day"
                    ),
                    &a,
                )?
                .into_iter()
                .map(|r| {
                    js::object(vec![
                        ("day".into(), json!(r.text("day"))),
                        (
                            "credits".into(),
                            json!(r.get("credits").and_then(SqlValue::as_i64).unwrap_or(0)),
                        ),
                    ])
                })
                .collect();
            let by_model: Vec<String> = t
                .all(
                    &format!(
                        "SELECT r.model AS model, SUM(r.credits) AS credits {w} AND r.model IS NOT NULL GROUP BY r.model ORDER BY credits DESC, model"
                    ),
                    &a,
                )?
                .into_iter()
                .map(|r| {
                    js::object(vec![
                        ("model".into(), json!(r.text("model"))),
                        (
                            "credits".into(),
                            json!(r.get("credits").and_then(SqlValue::as_i64).unwrap_or(0)),
                        ),
                    ])
                })
                .collect();
            let member_rows = t.all(
                &format!(
                    "SELECT t.user_id AS uid, COALESCE(SUM(r.credits), 0) AS credits {w} GROUP BY t.user_id ORDER BY credits DESC, uid"
                ),
                &a,
            )?;
            let mut by_member = vec![];
            for r in member_rows {
                let uid = r.text("uid");
                let u = t.get(
                    "SELECT name, email FROM users WHERE id = ?",
                    &[SqlValue::Text(uid.clone())],
                )?;
                let name = match u {
                    Some(u) if !u.text("name").is_empty() => u.text("name"),
                    Some(u) => u.text("email"),
                    None => uid,
                };
                by_member.push(js::object(vec![
                    ("member".into(), json!(name)),
                    (
                        "credits".into(),
                        json!(r.get("credits").and_then(SqlValue::as_i64).unwrap_or(0)),
                    ),
                ]));
            }
            let by_source: Vec<String> = t
                .all(
                    &format!(
                        "SELECT t.source AS source, COALESCE(SUM(r.credits), 0) AS credits {w} GROUP BY t.source ORDER BY credits DESC, source"
                    ),
                    &a,
                )?
                .into_iter()
                .map(|r| {
                    js::object(vec![
                        ("source".into(), json!(r.text("source"))),
                        (
                            "credits".into(),
                            json!(r.get("credits").and_then(SqlValue::as_i64).unwrap_or(0)),
                        ),
                    ])
                })
                .collect();
            Ok(js::object_raw(vec![
                (
                    "tiles".into(),
                    js::object(vec![
                        ("credits".into(), json!(credits)),
                        ("messages".into(), json!(messages)),
                        ("compares".into(), json!(compares)),
                    ]),
                ),
                ("perDay".into(), format!("[{}]", per_day.join(","))),
                ("byModel".into(), format!("[{}]", by_model.join(","))),
                ("byMember".into(), format!("[{}]", by_member.join(","))),
                ("bySource".into(), format!("[{}]", by_source.join(","))),
            ]))
        })
        .await.map_err(dbf)?;
    Ok(out)
}

struct RunRow {
    at: String,
    session_id: Option<String>,
    model: String,
    in_tok: i64,
    out_tok: i64,
    credits: i64,
    steps: Vec<String>,
}

async fn load_runs(app: &App, ctx: &Ctx, limit: i64) -> Result<(Vec<RunRow>, String), Fail> {
    let s = usage_scope(app, ctx).await?;
    let period = s.period.clone();
    let where_col = s.where_col;
    let arg = s.arg;
    let since = s.since;
    let rows = app
        .db
        .call(move |t| {
            let turns = t.all(
                &format!(
                    "SELECT t.id, t.created_at, t.session_id FROM chat_turns t WHERE {where_col} AND t.created_at >= ? ORDER BY t.created_at DESC, t.id DESC LIMIT ?"
                ),
                &[
                    SqlValue::Text(arg),
                    SqlValue::Text(since),
                    SqlValue::Integer(limit),
                ],
            )?;
            let mut out = vec![];
            for tr in turns {
                let tid = tr.text("id");
                let rs = t.all(
                    "SELECT model, name, in_tok, out_tok, credits FROM chat_runs WHERE turn_id = ? ORDER BY col",
                    &[SqlValue::Text(tid)],
                )?;
                let models: Vec<String> = rs.iter().map(|r| r.text("model")).collect();
                let in_tok: i64 = rs
                    .iter()
                    .map(|r| r.get("in_tok").and_then(SqlValue::as_i64).unwrap_or(0))
                    .sum();
                let out_tok: i64 = rs
                    .iter()
                    .map(|r| r.get("out_tok").and_then(SqlValue::as_i64).unwrap_or(0))
                    .sum();
                let credits: i64 = rs
                    .iter()
                    .map(|r| r.get("credits").and_then(SqlValue::as_i64).unwrap_or(0))
                    .sum();
                let steps: Vec<String> = rs
                    .iter()
                    .map(|r| {
                        let it = r.get("in_tok").and_then(SqlValue::as_i64).unwrap_or(0);
                        let ot = r.get("out_tok").and_then(SqlValue::as_i64).unwrap_or(0);
                        let cr = r.get("credits").and_then(SqlValue::as_i64).unwrap_or(0);
                        js::object(vec![
                            ("name".into(), json!(r.text("name"))),
                            ("model".into(), json!(r.text("model"))),
                            ("tokens".into(), json!(it + ot)),
                            ("credits".into(), json!(cr)),
                        ])
                    })
                    .collect();
                let sid = tr.get("session_id").and_then(|v| match v {
                    SqlValue::Text(s) if !s.is_empty() => Some(s.clone()),
                    _ => None,
                });
                out.push(RunRow {
                    at: tr.text("created_at"),
                    session_id: sid,
                    model: models.join(", "),
                    in_tok,
                    out_tok,
                    credits,
                    steps,
                });
            }
            Ok(out)
        })
        .await.map_err(dbf)?;
    Ok((rows, period))
}

fn csv_cell(v: &str) -> String {
    let formula = matches!(v.as_bytes().first(), Some(b'=' | b'+' | b'-' | b'@'));
    if formula || v.contains(['"', ',', '\n', '\r']) {
        format!(
            "\"{}{}\"",
            if formula { "'" } else { "" },
            v.replace('"', "\"\"")
        )
    } else {
        v.to_string()
    }
}

// ---- sandbox-pay HTML page ----

fn esc_html(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '&' => out.push_str("&#38;"),
            '<' => out.push_str("&#60;"),
            '>' => out.push_str("&#62;"),
            '"' => out.push_str("&#34;"),
            '\'' => out.push_str("&#39;"),
            other => out.push(other),
        }
    }
    out
}

fn group_dots(n: i64) -> String {
    let neg = n < 0;
    let s = n.abs().to_string();
    let mut out = String::new();
    for (i, ch) in s.chars().rev().enumerate() {
        if i > 0 && i % 3 == 0 {
            out.push('.');
        }
        out.push(ch);
    }
    let rev: String = out.chars().rev().collect();
    if neg { format!("-{rev}") } else { rev }
}

fn money_fmt(amount: i64, currency: &str) -> String {
    if currency == "IDR" {
        format!("Rp{}", group_dots(amount))
    } else {
        format!("{amount} {currency}")
    }
}

fn sandbox_page(o: &Row, nonce: &str) -> String {
    let kind = o.text("kind");
    let pack = o.text("pack");
    let credits = o.get("credits").and_then(SqlValue::as_i64).unwrap_or(0);
    let amount = o.get("amount").and_then(SqlValue::as_i64).unwrap_or(0);
    let currency = o.text("currency");
    let status = o.text("status");
    let what = if kind == "plan" {
        let mut chs = pack.chars();
        let cap = chs
            .next()
            .map(|c| format!("{}{}", c.to_ascii_uppercase(), chs.as_str()))
            .unwrap_or_default();
        format!("{cap} plan, 1 month")
    } else {
        format!("{} credits", group_dots(credits))
    };
    let dis = if status != "pending" { " disabled" } else { "" };
    format!(
        r#"<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Test payment</title>
<style>:root{{--bg:#f4f7f5;--card:#fff;--ink:#1d2b25;--mute:#5b6b64;--line:#d6e2dc;--accent:#3aa57a;--warn:#fff4d6;--warn-line:#e7c66b}}
@media (prefers-color-scheme:dark){{:root{{--bg:#121816;--card:#1b2320;--ink:#e6efe9;--mute:#9aaba3;--line:#2c3833;--warn:#3a3218;--warn-line:#8a7430}}}}
body{{margin:0;background:var(--bg);color:var(--ink);font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}}
main{{max-width:420px;margin:32px auto;padding:0 16px}}.card{{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px 20px}}
.banner{{background:var(--warn);border:1px solid var(--warn-line);border-radius:10px;padding:8px 12px;margin-bottom:14px;font-weight:600}}
h1{{font-size:18px;margin:0 0 4px}}.amount{{font-size:26px;font-weight:700;margin:6px 0 2px}}dl{{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:12px 0}}dt{{color:var(--mute)}}dd{{margin:0}}
.row{{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}}button{{font:inherit;padding:8px 14px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--ink);cursor:pointer}}
button.pay{{background:var(--accent);border-color:var(--accent);color:#fff;font-weight:600}}button:disabled{{opacity:.5;cursor:default}}#msg{{margin-top:12px;min-height:1.4em}}a{{color:var(--accent)}}</style></head>
<body><main><div class="banner" role="note">Test payment - no money moves</div><div class="card">
<h1>Solvarium</h1><div class="amount" data-testid="sandbox-amount">{amt}</div>
<dl><dt>For</dt><dd>{what}</dd><dt>Method</dt><dd>{method}</dd><dt>Order</dt><dd>{oid}</dd><dt>Status</dt><dd id="status">{st}</dd></dl>
<div class="row"><button class="pay" data-o="paid"{dis}>Pay</button><button data-o="failed"{dis}>Fail</button><button data-o="expired"{dis}>Let it expire</button></div>
<p id="msg" role="status" aria-live="polite"></p><p><a href="/">Back to Solvarium</a> (or close this tab: the app picks up the result by itself)</p></div></main>
<script nonce="{nonce}">
for (const b of document.querySelectorAll('button[data-o]')) b.addEventListener('click', async () => {{
  for (const x of document.querySelectorAll('button[data-o]')) x.disabled = true;
  const msg = document.getElementById('msg');
  try {{
    const r = await fetch(location.pathname, {{ method: 'POST', credentials: 'same-origin', headers: {{ 'content-type': 'application/json' }}, body: JSON.stringify({{ outcome: b.dataset.o }}) }});
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
    document.getElementById('status').textContent = j.status;
    msg.textContent = j.status === 'paid' ? 'Paid. Return to Solvarium.' : j.status === 'failed' ? 'Payment failed. Nothing was charged.' : 'The payment expired. Nothing was charged.';
  }} catch (e) {{ msg.textContent = 'Could not record the result: ' + e.message; for (const x of document.querySelectorAll('button[data-o]')) x.disabled = false; }}
}});
</script></body></html>"#,
        amt = esc_html(&money_fmt(amount, &currency)),
        what = esc_html(&what),
        method = esc_html(&o.text("method")),
        oid = esc_html(&o.text("id")),
        st = esc_html(&status),
    )
}

/// Dynamic dev sandbox routes (`GET`/`POST /api/ai/shell/sandbox-pay/:orderId`) when `SOLV_PAY_SANDBOX=1`.
pub(crate) async fn handle_sandbox_pay(
    app: &App,
    ctx: &Ctx,
    method: &str,
    order_id: &str,
) -> Result<Reply, Fail> {
    let user = ctx
        .user
        .as_ref()
        .ok_or_else(|| Fail::Internal("signed-in route without a user".into()))?;
    let oid = order_id.to_string();
    let row = app
        .db
        .call(move |t| {
            t.get(
                "SELECT * FROM chat_orders WHERE id = ?",
                &[SqlValue::Text(oid)],
            )
        })
        .await
        .map_err(dbf)?;
    let Some(o) = row.filter(|r| r.text("user_id") == user.id) else {
        return Err(http(404, "Order not found."));
    };
    if method == "GET" {
        let nonce = base64(&crypto::random_bytes(16).map_err(|e| Fail::Internal(e.to_string()))?);
        let html = sandbox_page(&o, &nonce);
        return Ok(Reply {
            status: 200,
            body: Some(html),
            headers: vec![
                ("content-type", "text/html; charset=utf-8".into()),
                ("cache-control", "no-store".into()),
                ("x-content-type-options", "nosniff".into()),
                ("referrer-policy", "no-referrer".into()),
                (
                    "content-security-policy",
                    format!(
                        "default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-{nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
                    ),
                ),
            ],
        });
    }
    let outcome = ctx
        .body
        .get("outcome")
        .and_then(Value::as_str)
        .unwrap_or("");
    if !matches!(outcome, "paid" | "failed" | "expired") {
        return Err(http(400, "outcome is paid, failed or expired."));
    }
    let (st, res) = apply_order(app, order_id, outcome, true).await?;
    if st != 200 {
        return Err(http(st, res));
    }
    let oid = order_id.to_string();
    let after = app
        .db
        .call(move |t| {
            t.get(
                "SELECT status, credits FROM chat_orders WHERE id = ?",
                &[SqlValue::Text(oid)],
            )
        })
        .await
        .map_err(dbf)?
        .ok_or_else(|| http(404, "Order not found."))?;
    Ok(Reply {
        status: 200,
        body: Some(js::object(vec![
            ("orderId".into(), json!(order_id)),
            ("status".into(), json!(after.text("status"))),
            (
                "credits".into(),
                json!(after.get("credits").and_then(SqlValue::as_i64).unwrap_or(0)),
            ),
            ("result".into(), json!(res)),
        ])),
        headers: vec![],
    })
}

fn ok(body: String) -> Reply {
    Reply {
        status: 200,
        body: Some(body),
        headers: vec![],
    }
}

/// Handles all 10 `/api/ai/shell/*` routes.
pub(crate) async fn answer(app: &App, port: Port, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let g = |i: usize| m.get(i).map_or("", String::as_str);
    match port {
        Port::ChatMe => {
            let c = who(app, ctx).await?;
            Ok(ok(me_json(app, &c).await?))
        }
        Port::ChatMePut => {
            let c = who(app, ctx).await?;
            let b = &ctx.body;
            let mode = match b.get("mode") {
                None | Some(Value::Null) => None,
                Some(Value::String(s)) if s == "credits" || s == "byok" => Some(s.clone()),
                _ => return Err(http(400, "mode is credits or byok.")),
            };
            let wallet = match b.get("wallet") {
                None | Some(Value::Null) => None,
                Some(Value::String(s)) if s == "personal" || s == "org" => Some(s.clone()),
                _ => return Err(http(400, "wallet is personal or org.")),
            };
            if wallet.as_deref() == Some("org") && c.org_id.is_none() {
                return Err(http(
                    400,
                    "There is no organisation wallet without an organisation.",
                ));
            }
            let uid = c.user.id.clone();
            let ins_mode = mode.clone().unwrap_or_else(|| "credits".into());
            let upd_mode = mode.map_or(SqlValue::Null, SqlValue::Text);
            let ins_w = wallet.clone().map_or(SqlValue::Null, SqlValue::Text);
            let upd_w = wallet.map_or(SqlValue::Null, SqlValue::Text);
            app.db
                .call(move |t| {
                    t.run(
                        "INSERT INTO chat_prefs (user_id, mode, wallet) VALUES (?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET mode = COALESCE(?, chat_prefs.mode), wallet = COALESCE(?, chat_prefs.wallet)",
                        &[
                            SqlValue::Text(uid),
                            SqlValue::Text(ins_mode),
                            ins_w,
                            upd_mode,
                            upd_w,
                        ],
                    )
                })
                .await.map_err(dbf)?;
            let c2 = who(app, ctx).await?;
            Ok(ok(me_json(app, &c2).await?))
        }
        Port::ChatModels => {
            let c = who(app, ctx).await?;
            let mode = query_val(ctx, "mode")
                .filter(|s| !s.is_empty())
                .unwrap_or(c.mode);
            if mode != "byok" {
                let items: Vec<String> = MODELS
                    .iter()
                    .map(|m| {
                        js::object(vec![
                            ("id".into(), json!(m.id)),
                            ("name".into(), json!(m.name)),
                            ("vendor".into(), json!(m.vendor)),
                            ("tier".into(), json!(m.tier)),
                            ("vision".into(), json!(m.vision)),
                            ("cost".into(), json!(cost_bar(*m))),
                            (
                                "locked".into(),
                                json!(c.plan == "free" && m.tier != "standard"),
                            ),
                        ])
                    })
                    .collect();
                return Ok(ok(format!("[{}]", items.join(","))));
            }
            let bk = byok_for(app, &c).await?;
            let items: Vec<String> = bk
                .models
                .iter()
                .map(|id| {
                    js::object(vec![
                        ("id".into(), json!(id)),
                        ("name".into(), json!(model_label(id))),
                        ("vendor".into(), json!(bk.name)),
                        ("tier".into(), json!("standard")),
                        ("vision".into(), json!(has_vision("openai", id))),
                        ("cost".into(), json!(1)),
                        ("locked".into(), json!(false)),
                    ])
                })
                .collect();
            Ok(ok(format!("[{}]", items.join(","))))
        }
        Port::ChatTurn => handle_turn(app, ctx).await,
        Port::ChatWallet => {
            let c = who(app, ctx).await?;
            let scope = query_val(ctx, "scope")
                .filter(|s| !s.is_empty())
                .unwrap_or("personal");
            if scope == "org" && c.org_id.is_none() {
                return Err(http(404, "Organisation not found."));
            }
            let wid = c.wallet_id(Some(scope));
            let w = open_view(app, &c, wid.clone()).await?;
            let rows = app
                .db
                .call(move |t| {
                    t.all(
                        "SELECT at, kind, credits, balance, model, note FROM chat_ledger WHERE wallet = ? ORDER BY id DESC LIMIT 10",
                        &[SqlValue::Text(wid)],
                    )
                })
                .await.map_err(dbf)?;
            let rj: Vec<String> = rows
                .iter()
                .map(|r| {
                    let opt = |k: &str| match r.get(k) {
                        Some(SqlValue::Text(s)) if !s.is_empty() => json!(s).to_string(),
                        _ => "null".into(),
                    };
                    js::object_raw(vec![
                        ("at".into(), json!(r.text("at")).to_string()),
                        ("kind".into(), json!(r.text("kind")).to_string()),
                        (
                            "credits".into(),
                            r.get("credits")
                                .and_then(SqlValue::as_i64)
                                .unwrap_or(0)
                                .to_string(),
                        ),
                        (
                            "balance".into(),
                            r.get("balance")
                                .and_then(SqlValue::as_i64)
                                .unwrap_or(0)
                                .to_string(),
                        ),
                        ("model".into(), opt("model")),
                        ("note".into(), opt("note")),
                    ])
                })
                .collect();
            let exp = if w.starter > 0 {
                w.starter_expires_at
                    .as_ref()
                    .map_or_else(|| "null".into(), |s| json!(s).to_string())
            } else {
                "null".into()
            };
            Ok(ok(js::object_raw(vec![
                ("balance".into(), w.balance().to_string()),
                ("starter".into(), w.starter.to_string()),
                ("monthly".into(), w.monthly.to_string()),
                ("purchased".into(), w.purchased.to_string()),
                ("starterExpiresAt".into(), exp),
                ("rows".into(), format!("[{}]", rj.join(","))),
            ])))
        }
        Port::ChatTopup => {
            let c = who(app, ctx).await?;
            let b = &ctx.body;
            let scope = b.get("scope").and_then(Value::as_str);
            let wid = if scope == Some("org") {
                let Some(oid) = c.org_id else {
                    return Err(http(404, "Organisation not found."));
                };
                if c.org_role.as_deref() != Some("owner") {
                    return Err(http(
                        403,
                        "Only an owner can top up the organisation wallet.",
                    ));
                }
                format!("o:{oid}")
            } else {
                format!("u:{}", c.user.id)
            };
            let pack = b.get("pack").and_then(Value::as_str).unwrap_or("");
            let Some((amount, credits)) = pack_info(pack) else {
                return Err(http(400, "Pick a credit pack: p25, p50, p100 or p250."));
            };
            let method = b.get("method").and_then(Value::as_str).unwrap_or("");
            let Some(channels) = method_channels(method) else {
                return Err(http(
                    400,
                    "Pick a payment method: qris, ewallet, card or va.",
                ));
            };
            if method == "va" && amount < VA_FROM {
                return Err(http(
                    400,
                    "Virtual account payment starts from the Rp100.000 pack.",
                ));
            }
            let order_id = format!(
                "{ORDER_PREFIX}{}",
                crypto::uuid_v4().map_err(|e| Fail::Internal(e.to_string()))?
            );
            let at = migrate::iso_from_ms((app.clock)());
            if !xendit_configured() && sandbox_enabled() {
                let url = sandbox_url(&order_id);
                let (oid_c, url_c, uid, pack_s, meth_s) = (
                    order_id.clone(),
                    url.clone(),
                    c.user.id.clone(),
                    pack.to_string(),
                    method.to_string(),
                );
                app.db
                    .call(move |t| {
                        t.run(
                            "INSERT INTO chat_orders (id, wallet, user_id, pack, credits, amount, method, status, invoice_url, created_at, kind, currency) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, 'credits', 'IDR')",
                            &[
                                SqlValue::Text(oid_c),
                                SqlValue::Text(wid),
                                SqlValue::Text(uid),
                                SqlValue::Text(pack_s),
                                SqlValue::Integer(credits),
                                SqlValue::Integer(amount),
                                SqlValue::Text(meth_s),
                                SqlValue::Text(url_c),
                                SqlValue::Text(at),
                            ],
                        )
                    })
                    .await.map_err(dbf)?;
                return Ok(ok(js::object(vec![
                    ("orderId".into(), json!(order_id)),
                    ("invoiceUrl".into(), json!(url)),
                    ("status".into(), json!("pending")),
                ])));
            }
            if !xendit_configured() {
                return Err(refuse_gate(
                    "upstream_error",
                    "Top-up is not set up on this server.",
                    None,
                ));
            }
            let xkey = std::env::var("XENDIT_SECRET_KEY").unwrap_or_default();
            let auth_h = format!("Basic {}", base64(format!("{xkey}:").as_bytes()));
            let back = format!("{}/?topup={}", app_url(app).trim_end_matches('/'), order_id);
            let payload = json!({
                "external_id": order_id,
                "amount": amount,
                "currency": "IDR",
                "payer_email": c.user.email,
                "description": format!("Solvarium credits: {credits}"),
                "payment_methods": channels,
                "invoice_duration": 86400,
                "success_redirect_url": back,
                "failure_redirect_url": back,
                "metadata": { "kind": "chat-credits", "order_id": order_id },
            })
            .to_string();
            let policy = Policy::fetch().within(Duration::from_secs(10));
            let r = outbound::send(
                "POST",
                "https://api.xendit.co/v2/invoices",
                &[
                    ("content-type", "application/json"),
                    ("authorization", &auth_h),
                ],
                Some(payload.into_bytes()),
                &policy,
            )
            .await
            .map_err(|_| {
                refuse_gate(
                    "upstream_error",
                    "The payment provider did not answer. Try again.",
                    Some("retry"),
                )
            })?;
            let inv: Value = serde_json::from_slice(&r.body).unwrap_or(Value::Null);
            let (Some(inv_id), Some(inv_url)) = (
                inv.get("id").and_then(Value::as_str),
                inv.get("invoice_url").and_then(Value::as_str),
            ) else {
                return Err(refuse_gate(
                    "upstream_error",
                    "The payment provider did not answer. Try again.",
                    Some("retry"),
                ));
            };
            let (oid_c, inv_id_s, inv_url_s, uid, pack_s, meth_s) = (
                order_id.clone(),
                inv_id.to_string(),
                inv_url.to_string(),
                c.user.id.clone(),
                pack.to_string(),
                method.to_string(),
            );
            let url_ret = inv_url_s.clone();
            app.db
                .call(move |t| {
                    t.run(
                        "INSERT INTO chat_orders (id, wallet, user_id, pack, credits, amount, method, status, invoice_id, invoice_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)",
                        &[
                            SqlValue::Text(oid_c),
                            SqlValue::Text(wid),
                            SqlValue::Text(uid),
                            SqlValue::Text(pack_s),
                            SqlValue::Integer(credits),
                            SqlValue::Integer(amount),
                            SqlValue::Text(meth_s),
                            SqlValue::Text(inv_id_s),
                            SqlValue::Text(inv_url_s),
                            SqlValue::Text(at),
                        ],
                    )
                })
                .await.map_err(dbf)?;
            Ok(ok(js::object(vec![
                ("orderId".into(), json!(order_id)),
                ("invoiceUrl".into(), json!(url_ret)),
                ("status".into(), json!("pending")),
            ])))
        }
        Port::ChatTopupStatus => {
            let user = ctx
                .user
                .as_ref()
                .ok_or_else(|| Fail::Internal("signed-in route without a user".into()))?;
            let oid = g(1).to_string();
            let row = app
                .db
                .call(move |t| {
                    t.get(
                        "SELECT id, status, credits, user_id FROM chat_orders WHERE id = ?",
                        &[SqlValue::Text(oid)],
                    )
                })
                .await
                .map_err(dbf)?;
            let Some(o) = row.filter(|r| r.text("user_id") == user.id) else {
                return Err(http(404, "Order not found."));
            };
            Ok(ok(js::object(vec![
                ("orderId".into(), json!(o.text("id"))),
                ("status".into(), json!(o.text("status"))),
                (
                    "credits".into(),
                    json!(o.get("credits").and_then(SqlValue::as_i64).unwrap_or(0)),
                ),
            ])))
        }
        Port::ChatUsage => Ok(ok(handle_usage(app, ctx).await?)),
        Port::ChatUsageRuns => {
            let (rows, _) = load_runs(app, ctx, 200).await?;
            let items: Vec<String> = rows
                .into_iter()
                .map(|r| {
                    js::object_raw(vec![
                        ("at".into(), json!(r.at).to_string()),
                        (
                            "sessionId".into(),
                            r.session_id
                                .map_or_else(|| "null".into(), |s| json!(s).to_string()),
                        ),
                        ("model".into(), json!(r.model).to_string()),
                        ("inTok".into(), r.in_tok.to_string()),
                        ("outTok".into(), r.out_tok.to_string()),
                        ("credits".into(), r.credits.to_string()),
                        ("steps".into(), format!("[{}]", r.steps.join(","))),
                    ])
                })
                .collect();
            Ok(ok(format!("[{}]", items.join(","))))
        }
        Port::ChatUsageCsv => {
            let (rows, period) = load_runs(app, ctx, 100_000).await?;
            let mut lines = vec!["at,session,model,in_tok,out_tok,credits".to_string()];
            for r in rows {
                let cols = [
                    r.at,
                    r.session_id.unwrap_or_default(),
                    r.model,
                    r.in_tok.to_string(),
                    r.out_tok.to_string(),
                    r.credits.to_string(),
                ];
                lines.push(
                    cols.iter()
                        .map(|c| csv_cell(c))
                        .collect::<Vec<_>>()
                        .join(","),
                );
            }
            let csv = format!("{}\r\n", lines.join("\r\n"));
            Ok(file_reply(
                &format!("solvarium-chat-usage-{period}.csv"),
                "text/csv; charset=utf-8",
                csv.as_bytes(),
            ))
        }
        _ => Err(Fail::Internal("not a chat route".into())),
    }
}

/// Wave A Chat execution, ask-only enforcement & Rust CPM dry-run diff operations (`AHR12`, `AHR16`–`AHR18`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HubChatOp {
    /// POST /api/chat/execute
    Execute,
    /// POST /api/chat/dry-run
    DryRun,
    /// POST /api/chat/apply-diff
    ApplyDiff,
}

#[derive(Debug, Clone)]
struct PendingDiff {
    org: i64,
    user_id: String,
    snapshot_before: Value,
    snapshot_after: Value,
    delta_days: i64,
    summary: String,
}

fn pending_diffs() -> &'static std::sync::Mutex<std::collections::HashMap<String, PendingDiff>> {
    static STORE: OnceLock<std::sync::Mutex<std::collections::HashMap<String, PendingDiff>>> =
        OnceLock::new();
    STORE.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()))
}

fn new_diff_id() -> String {
    let mut buf = [0u8; 8];
    let _ = getrandom::fill(&mut buf);
    let hex: String = buf.iter().map(|b| format!("{b:02x}")).collect();
    format!("diff_{hex}")
}

fn looks_like_mutation_intent(msg: &str) -> bool {
    let low = msg.to_ascii_lowercase();
    let verbs = [
        "set duration",
        "change duration",
        "add 20%",
        "increase duration",
        "reduce duration",
        "add lag",
        "add activity",
        "remove activity",
        "delete activity",
        "shift ",
        "double the duration",
        "crash ",
        "update duration",
    ];
    verbs.iter().any(|v| low.contains(v))
}

fn apply_schedule_ops(project: &Value, ops: &[Value]) -> Result<(Value, Vec<Value>), Fail> {
    let mut cloned = project.clone();
    let Some(acts) = cloned.get_mut("activities").and_then(Value::as_array_mut) else {
        return Err(http(
            400,
            "project.activities must be an array for dry-run calculation.",
        ));
    };
    let mut applied = vec![];
    for op_val in ops {
        let kind = op_val
            .get("op")
            .or_else(|| op_val.get("type"))
            .and_then(Value::as_str)
            .unwrap_or("");
        match kind {
            "set_duration" => {
                let aid = op_val
                    .get("activityId")
                    .or_else(|| op_val.get("id"))
                    .and_then(Value::as_str)
                    .unwrap_or("");
                let dur = op_val
                    .get("dur")
                    .or_else(|| op_val.get("duration"))
                    .and_then(Value::as_i64)
                    .ok_or_else(|| http(400, "set_duration requires integer duration."))?;
                if dur < 0 {
                    return Err(http(400, "duration must be >= 0."));
                }
                let act = acts
                    .iter_mut()
                    .find(|a| a.get("id").and_then(Value::as_str) == Some(aid))
                    .ok_or_else(|| http(404, format!("Activity not found: {aid}")))?;
                let prev = act
                    .get("dur")
                    .or_else(|| act.get("duration"))
                    .and_then(Value::as_i64)
                    .unwrap_or(0);
                act["dur"] = json!(dur);
                if act.get("duration").is_some() {
                    act["duration"] = json!(dur);
                }
                applied.push(json!({
                    "op": "set_duration",
                    "activityId": aid,
                    "before": prev,
                    "after": dur,
                }));
            }
            "scale_duration" => {
                let aid = op_val
                    .get("activityId")
                    .or_else(|| op_val.get("id"))
                    .and_then(Value::as_str)
                    .unwrap_or("");
                let factor = op_val
                    .get("factor")
                    .and_then(Value::as_f64)
                    .or_else(|| {
                        op_val
                            .get("percent")
                            .and_then(Value::as_f64)
                            .map(|p| 1.0 + p / 100.0)
                    })
                    .ok_or_else(|| http(400, "scale_duration requires factor or percent."))?;
                if !factor.is_finite() || factor < 0.0 {
                    return Err(http(400, "scale_duration factor must be >= 0."));
                }
                let act = acts
                    .iter_mut()
                    .find(|a| a.get("id").and_then(Value::as_str) == Some(aid))
                    .ok_or_else(|| http(404, format!("Activity not found: {aid}")))?;
                let prev = act
                    .get("dur")
                    .or_else(|| act.get("duration"))
                    .and_then(Value::as_i64)
                    .unwrap_or(0);
                let next_d = ((prev as f64) * factor).round().max(0.0) as i64;
                act["dur"] = json!(next_d);
                if act.get("duration").is_some() {
                    act["duration"] = json!(next_d);
                }
                applied.push(json!({
                    "op": "scale_duration",
                    "activityId": aid,
                    "before": prev,
                    "after": next_d,
                }));
            }
            "add_lag" => {
                let aid = op_val
                    .get("activityId")
                    .or_else(|| op_val.get("id"))
                    .and_then(Value::as_str)
                    .unwrap_or("");
                let pred_id = op_val.get("predId").and_then(Value::as_str).unwrap_or("");
                let lag = op_val
                    .get("lag")
                    .and_then(Value::as_i64)
                    .ok_or_else(|| http(400, "add_lag requires integer lag."))?;
                let act = acts
                    .iter_mut()
                    .find(|a| a.get("id").and_then(Value::as_str) == Some(aid))
                    .ok_or_else(|| http(404, format!("Activity not found: {aid}")))?;
                if !act.get("preds").is_some_and(Value::is_array) {
                    act["preds"] = json!([]);
                }
                let Some(preds) = act.get_mut("preds").and_then(Value::as_array_mut) else {
                    return Err(http(500, "Could not update activity predecessors."));
                };
                if let Some(existing) = preds
                    .iter_mut()
                    .find(|p| p.get("id").and_then(Value::as_str) == Some(pred_id))
                {
                    existing["lag"] = json!(lag);
                } else {
                    preds.push(json!({ "id": pred_id, "type": "FS", "lag": lag }));
                }
                applied.push(json!({
                    "op": "add_lag",
                    "activityId": aid,
                    "predId": pred_id,
                    "lag": lag,
                }));
            }
            "add_activity" => {
                let id = op_val
                    .get("id")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .trim()
                    .to_string();
                if id.is_empty() {
                    return Err(http(400, "add_activity requires non-empty id."));
                }
                if acts
                    .iter()
                    .any(|a| a.get("id").and_then(Value::as_str) == Some(id.as_str()))
                {
                    return Err(http(409, format!("Activity already exists: {id}")));
                }
                let name = op_val
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or(&id)
                    .to_string();
                let duration = op_val
                    .get("dur")
                    .or_else(|| op_val.get("duration"))
                    .and_then(Value::as_i64)
                    .unwrap_or(1);
                let preds = op_val.get("preds").cloned().unwrap_or_else(|| json!([]));
                acts.push(json!({
                    "id": id,
                    "name": name,
                    "dur": duration.max(0),
                    "preds": preds,
                }));
                applied.push(json!({
                    "op": "add_activity",
                    "activityId": id,
                    "duration": duration.max(0),
                }));
            }
            "remove_activity" => {
                let aid = op_val
                    .get("activityId")
                    .or_else(|| op_val.get("id"))
                    .and_then(Value::as_str)
                    .unwrap_or("");
                let before_len = acts.len();
                acts.retain(|a| a.get("id").and_then(Value::as_str) != Some(aid));
                if acts.len() == before_len {
                    return Err(http(404, format!("Activity not found: {aid}")));
                }
                for a in acts.iter_mut() {
                    if let Some(preds) = a.get_mut("preds").and_then(Value::as_array_mut) {
                        preds.retain(|p| p.get("id").and_then(Value::as_str) != Some(aid));
                    }
                }
                applied.push(json!({
                    "op": "remove_activity",
                    "activityId": aid,
                }));
            }
            _ => {
                return Err(http(
                    400,
                    format!(
                        "Unsupported dry-run op: {kind} (expected set_duration, scale_duration, add_lag, add_activity, remove_activity)."
                    ),
                ));
            }
        }
    }
    Ok((cloned, applied))
}

fn compute_rust_cpm_diff(
    org: i64,
    user_id: &str,
    project_before: &Value,
    ops: &[Value],
) -> Result<Value, Fail> {
    let p_before = solvarium_cpm::Project::from_json(project_before)
        .map_err(|e| http(400, format!("Invalid schedule before dry-run: {e}")))?;
    let cpm_before = solvarium_cpm::solve_cpm(&p_before)
        .map_err(|e| http(400, format!("CPM solve failed before dry-run: {e}")))?;

    let (project_after, ops_applied) = apply_schedule_ops(project_before, ops)?;
    let p_after = solvarium_cpm::Project::from_json(&project_after)
        .map_err(|e| http(400, format!("Invalid schedule after dry-run: {e}")))?;
    let cpm_after = solvarium_cpm::solve_cpm(&p_after)
        .map_err(|e| http(400, format!("CPM solve failed after dry-run: {e}")))?;

    let before_map: std::collections::HashMap<&str, (i64, bool, i64)> = p_before
        .activities
        .iter()
        .enumerate()
        .map(|(i, a)| {
            (
                a.id.as_str(),
                (cpm_before.f[i], cpm_before.critical[i], cpm_before.tf[i]),
            )
        })
        .collect();

    let mut milestones_moved = vec![];
    let mut new_critical_ids = vec![];
    let mut removed_critical_ids = vec![];
    let mut negative_float_count = 0usize;

    let name_map: std::collections::HashMap<&str, &str> = project_after
        .get("activities")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|a| {
                    let id = a.get("id").and_then(Value::as_str)?;
                    let nm = a.get("name").and_then(Value::as_str).unwrap_or(id);
                    Some((id, nm))
                })
                .collect()
        })
        .unwrap_or_default();

    for (i, a) in p_after.activities.iter().enumerate() {
        let f_after = cpm_after.f[i];
        let crit_after = cpm_after.critical[i];
        let tf_after = cpm_after.tf[i];
        if tf_after < 0 {
            negative_float_count += 1;
        }
        if let Some(&(f_before, crit_before, _)) = before_map.get(a.id.as_str()) {
            if a.dur == 0 && f_after != f_before {
                milestones_moved.push(json!({
                    "id": a.id,
                    "name": name_map.get(a.id.as_str()).copied().unwrap_or(a.id.as_str()),
                    "before": f_before,
                    "after": f_after,
                    "deltaDays": f_after - f_before,
                }));
            }
            if crit_after && !crit_before {
                new_critical_ids.push(a.id.clone());
            } else if !crit_after && crit_before {
                removed_critical_ids.push(a.id.clone());
            }
        } else if crit_after {
            new_critical_ids.push(a.id.clone());
        }
    }

    let delta_days = cpm_after.makespan - cpm_before.makespan;
    let diff_id = new_diff_id();
    let summary = format!(
        "Finish day {} -> {} ({:+} d); {} milestone(s) moved; {} new critical.",
        cpm_before.makespan,
        cpm_after.makespan,
        delta_days,
        milestones_moved.len(),
        new_critical_ids.len()
    );

    if let Ok(mut guard) = pending_diffs().lock() {
        if guard.len() > 256 {
            guard.clear();
        }
        guard.insert(
            diff_id.clone(),
            PendingDiff {
                org,
                user_id: user_id.to_string(),
                snapshot_before: project_before.clone(),
                snapshot_after: project_after,
                delta_days,
                summary: summary.clone(),
            },
        );
    }

    Ok(json!({
        "diffId": diff_id,
        "engine": "solvarium-cpm-rs",
        "finishBefore": cpm_before.makespan,
        "finishAfter": cpm_after.makespan,
        "makespanBeforeWd": cpm_before.makespan_wd,
        "makespanAfterWd": cpm_after.makespan_wd,
        "deltaDays": delta_days,
        "milestonesMoved": milestones_moved,
        "newCriticalIds": new_critical_ids,
        "removedCriticalIds": removed_critical_ids,
        "negativeFloatCount": negative_float_count,
        "opsApplied": ops_applied,
        "summary": summary,
    }))
}

fn sse_reply_from_events(events: &[(&str, Value)]) -> Reply {
    let mut buf = String::new();
    for (ev, data) in events {
        buf.push_str(&format!("event: {ev}\ndata: {}\n\n", data));
    }
    let sid = crate::collab::put_body(Body::from(Bytes::from(buf)));
    Reply {
        status: 200,
        body: None,
        headers: vec![
            (crate::collab::STREAM_HEADER, sid),
            ("content-type", "text/event-stream".into()),
            ("cache-control", "no-store".into()),
            ("x-accel-buffering", "no".into()),
        ],
    }
}

async fn edit_org(app: &App, ctx: &Ctx) -> Result<i64, Fail> {
    let uid = &ctx
        .user
        .as_ref()
        .ok_or_else(|| http(401, "Sign in first."))?
        .id;
    let requested = query_val(ctx, "org").or(ctx.tenant.as_deref());
    let rows = app.db.all(
        "SELECT m.account_id, m.role, a.plan_tier, a.trial_ends_at FROM members m JOIN accounts a ON a.id=m.account_id WHERE m.user_id=? AND m.deactivated_at IS NULL",
        vec![SqlValue::Text(uid.clone())],
    ).await.map_err(dbf)?;
    let denied = || http(403, "Select an organisation where you can edit schedules.");
    let row = match requested {
        Some(id) => rows.iter().find(|r| r.text("account_id") == id),
        None if rows.len() == 1 => rows.first(),
        None => None,
    }
    .ok_or_else(denied)?;
    if !matches!(row.text("role").as_str(), "owner" | "editor")
        || (row.text("plan_tier") == "free"
            && row.truthy("trial_ends_at")
            && row.text("trial_ends_at") <= crate::migrate::iso_from_ms((app.clock)()))
    {
        return Err(denied());
    }
    row.get("account_id")
        .and_then(SqlValue::as_i64)
        .ok_or_else(denied)
}

/// Handles Wave A Chat execution, ask-only enforcement & Rust CPM dry-run diff routes.
pub(crate) async fn answer_hub_chat(app: &App, op: HubChatOp, ctx: &Ctx) -> Result<Reply, Fail> {
    let user = ctx
        .user
        .as_ref()
        .ok_or_else(|| http(401, "Sign in first."))?;

    match op {
        HubChatOp::DryRun => {
            let mode = ctx
                .body
                .get("mode")
                .and_then(Value::as_str)
                .unwrap_or("edit");
            if mode == "ask" {
                return Ok(ok(json!({
                    "ok": false,
                    "blocked": true,
                    "requires_edit_mode": true,
                    "mode": "ask",
                    "reason": "Ask only mode is read-only. Switch to Edit & Retry to preview a dry-run diff.",
                })
                .to_string()));
            }
            let project = ctx
                .body
                .get("project")
                .ok_or_else(|| http(400, "Missing project payload for dry-run diff."))?;
            let ops = ctx
                .body
                .get("ops")
                .and_then(Value::as_array)
                .ok_or_else(|| http(400, "Missing ops array for dry-run diff."))?;
            if ops.is_empty() {
                return Err(http(400, "ops must contain at least one edit operation."));
            }
            let diff = compute_rust_cpm_diff(edit_org(app, ctx).await?, &user.id, project, ops)?;
            Ok(ok(json!({
                "ok": true,
                "mode": mode,
                "diff": diff,
            })
            .to_string()))
        }
        HubChatOp::ApplyDiff => {
            let diff_id = ctx
                .body
                .get("diffId")
                .and_then(Value::as_str)
                .unwrap_or("")
                .trim();
            if diff_id.is_empty() {
                return Err(http(400, "diffId is required."));
            }
            let action = ctx
                .body
                .get("action")
                .and_then(Value::as_str)
                .unwrap_or("apply");
            if action != "apply" && action != "discard" {
                return Err(http(400, "action must be apply or discard."));
            }
            let org = if action == "apply" {
                Some(edit_org(app, ctx).await?)
            } else {
                None
            };
            let entry = pending_diffs()
                .lock()
                .ok()
                .and_then(|mut g| {
                    let owned = g
                        .get(diff_id)
                        .is_some_and(|d| d.user_id == user.id && org.is_none_or(|id| d.org == id));
                    if owned { g.remove(diff_id) } else { None }
                })
                .ok_or_else(|| http(404, format!("Pending dry-run diff not found: {diff_id}")))?;
            if action == "discard" {
                return Ok(ok(json!({
                    "ok": true,
                    "applied": false,
                    "discarded": true,
                    "diffId": diff_id,
                })
                .to_string()));
            }
            Ok(ok(json!({
                "ok": true,
                "applied": true,
                "discarded": false,
                "diffId": diff_id,
                "deltaDays": entry.delta_days,
                "summary": entry.summary,
                "project": entry.snapshot_after,
                "undoSnapshot": entry.snapshot_before,
            })
            .to_string()))
        }
        HubChatOp::Execute => {
            let started = std::time::Instant::now();
            let message = ctx
                .body
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or("")
                .trim();
            let mode = ctx
                .body
                .get("mode")
                .and_then(Value::as_str)
                .unwrap_or("ask");
            if !matches!(mode, "ask" | "propose" | "edit") {
                return Err(http(400, "mode must be ask, propose, or edit."));
            }
            let stream = ctx
                .body
                .get("stream")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            let playbook = ctx
                .body
                .get("playbook")
                .and_then(Value::as_str)
                .unwrap_or("");
            let specialist = ctx
                .body
                .get("specialist")
                .and_then(Value::as_str)
                .unwrap_or("schedule-analyst");
            let ops = ctx
                .body
                .get("ops")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();

            let mut timeline: Vec<Value> = vec![];
            let mut sse_events: Vec<(&str, Value)> = vec![];

            if !playbook.is_empty() {
                let ev = json!({
                    "kind": "playbook",
                    "label": format!("Loaded playbook /{playbook}"),
                    "detail": playbook,
                    "elapsedMs": started.elapsed().as_millis() as u64,
                    "status": "done",
                });
                sse_events.push((
                    "tool_start",
                    json!({ "kind": "playbook", "label": playbook }),
                ));
                sse_events.push(("tool_done", ev.clone()));
                timeline.push(ev);
            }

            let wants_mutation = !ops.is_empty() || looks_like_mutation_intent(message);
            if mode == "ask" && wants_mutation {
                let ev = json!({
                    "kind": "ask_user",
                    "label": "Blocked schedule edit in Ask only mode",
                    "detail": "Switch to Edit & Retry to run a checked Rust CPM dry-run diff.",
                    "elapsedMs": started.elapsed().as_millis() as u64,
                    "status": "blocked",
                });
                timeline.push(ev.clone());
                let payload = json!({
                    "ok": false,
                    "blocked": true,
                    "requires_edit_mode": true,
                    "mode": "ask",
                    "specialist": specialist,
                    "reason": "Ask only mode is read-only. Switch to Edit & Retry to preview a dry-run diff.",
                    "timeline": timeline,
                });
                if stream {
                    sse_events.push(("ask_user", ev));
                    sse_events.push(("done", payload));
                    return Ok(sse_reply_from_events(&sse_events));
                }
                return Ok(ok(payload.to_string()));
            }

            let read_ev = json!({
                "kind": "read_schedule",
                "label": "Read open schedule snapshot",
                "detail": if ctx.body.get("project").is_some() { "Schedule payload received" } else { "Metadata context only" },
                "elapsedMs": started.elapsed().as_millis() as u64,
                "status": "done",
            });
            sse_events.push(("tool_start", json!({ "kind": "read_schedule" })));
            sse_events.push(("tool_done", read_ev.clone()));
            timeline.push(read_ev);

            let mut dry_run_diff: Option<Value> = None;
            if (mode == "edit" || mode == "propose")
                && !ops.is_empty()
                && let Some(project) = ctx.body.get("project")
            {
                let diff =
                    compute_rust_cpm_diff(edit_org(app, ctx).await?, &user.id, project, &ops)?;
                let diff_ev = json!({
                    "kind": "dry_run_edit",
                    "label": "Calculated Rust CPM dry-run diff",
                    "detail": diff["summary"].as_str().unwrap_or(""),
                    "elapsedMs": started.elapsed().as_millis() as u64,
                    "status": "done",
                });
                sse_events.push(("tool_start", json!({ "kind": "dry_run_edit" })));
                sse_events.push(("dry_run_diff", diff.clone()));
                sse_events.push(("tool_done", diff_ev.clone()));
                timeline.push(diff_ev);
                dry_run_diff = Some(diff);
            }

            let app_action = ctx.body.get("appAction").cloned();
            if let Some(ref aa) = app_action {
                let aa_ev = json!({
                    "kind": "app_action",
                    "label": "Prepared schedule view action",
                    "detail": aa,
                    "elapsedMs": started.elapsed().as_millis() as u64,
                    "status": "done",
                });
                sse_events.push(("app_action", aa.clone()));
                timeline.push(aa_ev);
            }

            let reply_text = if let Some(ref d) = dry_run_diff {
                format!(
                    "Dry-run calculated via solvarium-cpm-rs: {}",
                    d["summary"].as_str().unwrap_or("")
                )
            } else if !message.is_empty() {
                format!("Analyzed request in {mode} mode ({specialist}): {message}")
            } else {
                format!("Ready in {mode} mode ({specialist}).")
            };

            let payload = json!({
                "ok": true,
                "blocked": false,
                "requires_edit_mode": false,
                "mode": mode,
                "specialist": specialist,
                "text": reply_text,
                "timeline": timeline,
                "diff": dry_run_diff,
                "appAction": app_action,
            });
            if stream {
                sse_events.push(("token", json!({ "delta": reply_text })));
                sse_events.push(("done", payload));
                return Ok(sse_reply_from_events(&sse_events));
            }
            Ok(ok(payload.to_string()))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn credits_and_context_match_js() {
        let ds = model_by_id("deepseek/deepseek-chat").unwrap();
        assert_eq!(credits_for(ds, 0, 1_000_000, DEFAULT_IDR_PER_USD), 238);
        assert_eq!(credits_for(ds, 0, 0, DEFAULT_IDR_PER_USD), 0);
        assert_eq!(credits_for(ds, 1, 0, DEFAULT_IDR_PER_USD), 1);
        assert_eq!(group_dots(100_000), "100.000");
        assert_eq!(money_fmt(25_000, "IDR"), "Rp25.000");
        assert_eq!(csv_cell("=SUM(A1)"), "\"'=SUM(A1)\"");
    }
}

#[cfg(test)]
mod house_egress_tests {
    use super::*;
    use serde_json::json;

    fn provider(id: &str, base: &str) -> ai::EffectiveProvider {
        let preset = preset_by_id(id);
        ai::EffectiveProvider {
            id: preset.id,
            name: preset.name,
            kind: preset.kind,
            base_url: base.to_string(),
            api_key: "k-test".into(),
            model: preset.model.to_string(),
            needs_key: preset.needs_key,
            local: preset.local,
            decision: preset.decision,
            connected: true,
            models: vec![],
        }
    }

    #[test]
    fn house_key_masks_an_attachment_before_the_call() -> Result<(), String> {
        let files = super::super::attach::attachment_block(
            &[
                json!({ "name": "crew.txt", "data": crate::routes::plugins::b64_encode(b"Site lead budi.s@contractor.co.id, +62 812-3456-7890") }),
            ],
            &[],
        )?;
        let msgs = vec![json!({ "role": "user", "content": "who leads the site?" })];
        let (sys, out, map) = house_outgoing(
            &provider("openai", "https://api.openai.com/v1"),
            &files,
            &msgs,
        );
        let wire = format!(
            "{sys}{}",
            serde_json::to_string(&out).map_err(|e| e.to_string())?
        );
        assert!(
            !wire.contains("budi.s@contractor.co.id") && !wire.contains("3456"),
            "nothing personal leaves: {wire}"
        );
        assert!(wire.contains("[EMAIL_1]") && wire.contains("[PHONE_1]"));
        let map = map.ok_or("a cloud house provider has a map")?;
        assert_eq!(
            crate::egress::rehydrate("Ask [EMAIL_1] or [PHONE_1].", &map),
            "Ask budi.s@contractor.co.id or +62 812-3456-7890."
        );
        let (local, _, none) =
            house_outgoing(&provider("ollama", "http://127.0.0.1:11434"), "a@b.io", &[]);
        assert_eq!(local, "a@b.io");
        assert!(none.is_none());
        Ok(())
    }
}
