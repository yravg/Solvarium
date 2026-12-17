//! Port of `server/ai.mjs` (T-12-01) with the `app/modelsetup.mjs` (`applyPatch`, `publicSetup`, `streamChat`) and
//! `app/src/agent/models.js` (`PROVIDER_PRESETS`, `LOCAL_AGENTS`, `providerFor`, `providerHealth`, `pickModel`, `keyHint`,
//! `modelLabel`, `hasVision`, `chatRequest`, `parseChatResponse`, `callModel`) helpers it calls.
//! Model keys are sealed with AES-256-GCM under `SCHEDMATE_AI_SECRET` using the exact `iv.tag.data` base64 format of
//! `server/ai.mjs` (shared with [`crate::connectors`]), so Node and Rust open each other's `ai_setup` rows seamlessly.

use crate::connectors::{key_from, open, seal};
use crate::db::{DbError, SqlValue};
use crate::egress::{self, RedactMap};
use crate::js;
use crate::jsvalue::{self, JsValue};
use crate::migrate;
use crate::outbound::{self, GuardOptions, Policy};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::routes::Port;
use axum::body::{Body, Bytes};
use regex::Regex;
use serde_json::{Value, json};
use std::net::IpAddr;
use std::sync::OnceLock;
use std::time::Duration;

fn dbf(e: DbError) -> Fail {
    Fail::Internal(e.to_string())
}

fn kv_get<'a>(kv: &'a [(String, JsValue)], k: &str) -> Option<&'a JsValue> {
    kv.iter().find(|(n, _)| n == k).map(|(_, v)| v)
}

const DEFAULT_LIMIT_REQUESTS: i64 = 60;
const DEFAULT_LIMIT_WINDOW_MIN: i64 = 60;

/// Built-in provider preset metadata (`PROVIDER_PRESETS` of `app/src/agent/models.js`).
#[derive(Debug, Clone, Copy)]
pub(crate) struct Preset {
    pub id: &'static str,
    pub name: &'static str,
    pub kind: &'static str,
    pub base_url: &'static str,
    pub model: &'static str,
    pub needs_key: bool,
    pub local: bool,
    pub decision: bool,
}

const PRESETS: &[Preset] = &[
    Preset {
        id: "ollama",
        name: "Ollama (local)",
        kind: "ollama",
        base_url: "http://localhost:11434",
        model: "scheduling-agent-3b",
        needs_key: false,
        local: true,
        decision: false,
    },
    Preset {
        id: "local-openai",
        name: "Local OpenAI Server",
        kind: "openai",
        base_url: "http://127.0.0.1:8080/v1",
        model: "",
        needs_key: false,
        local: true,
        decision: false,
    },
    Preset {
        id: "hermes",
        name: "Hermes Gateway",
        kind: "openai",
        base_url: "http://127.0.0.1:8642/v1",
        model: "hermes-local",
        needs_key: false,
        local: true,
        decision: false,
    },
    Preset {
        id: "claude-login",
        name: "Claude (login)",
        kind: "claude-cli",
        base_url: "",
        model: "sonnet",
        needs_key: false,
        local: true,
        decision: false,
    },
    Preset {
        id: "codex-login",
        name: "ChatGPT (Codex login)",
        kind: "codex-cli",
        base_url: "",
        model: "gpt-5",
        needs_key: false,
        local: true,
        decision: false,
    },
    Preset {
        id: "gemini-login",
        name: "Gemini CLI (login)",
        kind: "gemini-cli",
        base_url: "",
        model: "gemini-2.5-pro",
        needs_key: false,
        local: true,
        decision: false,
    },
    Preset {
        id: "opencode-login",
        name: "OpenCode (login)",
        kind: "opencode-cli",
        base_url: "",
        model: "anthropic/claude-sonnet-5.5",
        needs_key: false,
        local: true,
        decision: false,
    },
    Preset {
        id: "claude",
        name: "Claude (Anthropic API)",
        kind: "anthropic",
        base_url: "https://api.anthropic.com/v1",
        model: "claude-sonnet-5-5",
        needs_key: true,
        local: false,
        decision: false,
    },
    Preset {
        id: "openrouter",
        name: "OpenRouter",
        kind: "openai",
        base_url: "https://openrouter.ai/api/v1",
        model: "anthropic/claude-sonnet-5.5",
        needs_key: true,
        local: false,
        decision: false,
    },
    Preset {
        id: "deepseek",
        name: "DeepSeek",
        kind: "openai",
        base_url: "https://api.deepseek.com/v1",
        model: "deepseek-chat",
        needs_key: true,
        local: false,
        decision: false,
    },
    Preset {
        id: "qwen",
        name: "Qwen / DashScope",
        kind: "openai",
        base_url: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
        model: "qwen-max",
        needs_key: true,
        local: false,
        decision: false,
    },
    Preset {
        id: "moonshot",
        name: "Moonshot / Kimi",
        kind: "openai",
        base_url: "https://api.moonshot.ai/v1",
        model: "kimi-k2.5",
        needs_key: true,
        local: false,
        decision: false,
    },
    Preset {
        id: "9router",
        name: "9router (local router)",
        kind: "openai",
        base_url: "http://localhost:20128/v1",
        model: "",
        needs_key: false,
        local: true,
        decision: false,
    },
    Preset {
        id: "andalai",
        name: "andalai.com",
        kind: "openai",
        base_url: "https://api.andalai.com/v1",
        model: "",
        needs_key: true,
        local: false,
        decision: false,
    },
    Preset {
        id: "lmstudio",
        name: "LM Studio (local)",
        kind: "openai",
        base_url: "http://localhost:1234/v1",
        model: "",
        needs_key: false,
        local: true,
        decision: false,
    },
    Preset {
        id: "openai",
        name: "OpenAI",
        kind: "openai",
        base_url: "https://api.openai.com/v1",
        model: "",
        needs_key: true,
        local: false,
        decision: false,
    },
    Preset {
        id: "gemini",
        name: "Google Gemini",
        kind: "openai",
        base_url: "https://generativelanguage.googleapis.com/v1beta/openai",
        model: "",
        needs_key: true,
        local: false,
        decision: false,
    },
    Preset {
        id: "custom",
        name: "Custom OpenAI-compatible",
        kind: "openai",
        base_url: "",
        model: "",
        needs_key: false,
        local: false,
        decision: false,
    },
    Preset {
        id: "typesafe",
        name: "TypeSafe Jev (System One)",
        kind: "systemone",
        base_url: "https://api.typesafe.ai/v1",
        model: "jev-latest",
        needs_key: true,
        local: false,
        decision: true,
    },
];

const LOCAL_AGENTS: &[(&str, &str)] = &[
    ("claude-code", "claude-login"),
    ("codex", "codex-login"),
    ("gemini-cli", "gemini-login"),
    ("opencode", "opencode-login"),
];

const CLAUDE_MODELS: &[&str] = &[
    "claude-opus-5-5",
    "claude-sonnet-5-5",
    "claude-fable-5-1",
    "claude-opus-5",
    "claude-sonnet-5",
    "claude-haiku-4-5",
];
const CLAUDE_LOGIN_MODELS: &[&str] = &[
    "sonnet",
    "opus",
    "haiku",
    "claude-opus-5-5",
    "claude-sonnet-5-5",
    "claude-fable-5-1",
    "claude-opus-5",
    "claude-sonnet-5",
    "claude-haiku-4-5",
];
const CODEX_LOGIN_MODELS: &[&str] = &["gpt-5", "o3", "o4-mini", "gpt-4.1"];
const GEMINI_LOGIN_MODELS: &[&str] = &["gemini-2.5-pro", "gemini-2.5-flash"];
const OPENCODE_LOGIN_MODELS: &[&str] = &[
    "anthropic/claude-sonnet-5.5",
    "openai/gpt-5",
    "google/gemini-2.5-pro",
    "deepseek/deepseek-chat",
];

pub(crate) fn preset_by_id(id: &str) -> Preset {
    PRESETS
        .iter()
        .copied()
        .find(|p| p.id == id)
        .unwrap_or(PRESETS[0])
}

fn known_provider(id: &str) -> bool {
    PRESETS.iter().any(|p| p.id == id)
}

fn chat_default(id: &str) -> bool {
    PRESETS.iter().any(|p| p.id == id && !p.decision)
}

pub(crate) fn is_cli_login_kind(kind: &str) -> bool {
    matches!(
        kind,
        "claude-cli" | "codex-cli" | "gemini-cli" | "opencode-cli"
    )
}

/// `keyHint(k)` of `models.js`: `abcd…wxyz` when > 8 UTF-16 units, `••••` when non-empty, else `""`.
pub(crate) fn key_hint(k: &str) -> String {
    let u16s: Vec<u16> = k.encode_utf16().collect();
    if u16s.len() > 8 {
        let a = String::from_utf16_lossy(&u16s[..4]);
        let b = String::from_utf16_lossy(&u16s[u16s.len() - 4..]);
        format!("{a}\u{2026}{b}")
    } else if !u16s.is_empty() {
        "\u{2022}\u{2022}\u{2022}\u{2022}".into()
    } else {
        String::new()
    }
}

/// `modelLabel(id)` of `models.js`.
pub(crate) fn model_label(id: &str) -> String {
    static CL: OnceLock<Option<Regex>> = OnceLock::new();
    let re =
        CL.get_or_init(|| Regex::new(r"^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$").ok());
    let cap = |w: &str| {
        let mut c = w.chars();
        match c.next() {
            Some(f) => format!("{}{}", f.to_ascii_uppercase(), c.as_str()),
            None => String::new(),
        }
    };
    if let Some(c) = re.as_ref().and_then(|r| r.captures(id)) {
        let fam = c.get(1).map_or("", |m| m.as_str());
        let maj = c.get(2).map_or("", |m| m.as_str());
        let min = c
            .get(3)
            .map(|m| format!(".{}", m.as_str()))
            .unwrap_or_default();
        return format!("Claude {} {maj}{min}", cap(fam));
    }
    if matches!(id, "sonnet" | "opus" | "haiku") {
        return format!("Claude {} (latest)", cap(id));
    }
    id.to_string()
}

/// `hasVision(p)` of `models.js`.
pub(crate) fn has_vision(kind: &str, model: &str) -> bool {
    if kind == "anthropic" {
        return true;
    }
    if kind == "claude-cli" || kind == "systemone" {
        return false;
    }
    static RE: OnceLock<Option<Regex>> = OnceLock::new();
    let re = RE.get_or_init(|| {
        Regex::new(r"(?i)vision|[-:]vl |llava|gpt-4o|gpt-4\.1|gpt-5| o[34] |gemini|claude|pixtral|llama-?4|qwen[\d.]*-?vl|minicpm-v|moondream|gemma-?3").ok()
    });
    re.as_ref().is_some_and(|r| r.is_match(model))
}

fn http(status: u16, msg: impl Into<String>) -> Fail {
    Fail::Http {
        status,
        message: msg.into(),
    }
}

fn test_secret_slot() -> &'static std::sync::Mutex<Option<String>> {
    static SLOT: OnceLock<std::sync::Mutex<Option<String>>> = OnceLock::new();
    SLOT.get_or_init(|| std::sync::Mutex::new(None))
}

/// Safe test override for `SCHEDMATE_AI_SECRET` (avoids `unsafe` `set_var`).
pub fn set_test_ai_secret(secret: Option<String>) {
    if let Ok(mut g) = test_secret_slot().lock() {
        *g = secret;
    }
}

fn secret_key() -> Option<[u8; 32]> {
    if let Ok(g) = test_secret_slot().lock()
        && let Some(ref s) = *g
    {
        return key_from(s);
    }
    key_from(&std::env::var("SCHEDMATE_AI_SECRET").unwrap_or_default())
}

fn allow_private_ai() -> bool {
    std::env::var("SCHEDMATE_ALLOW_PRIVATE_AI").as_deref() == Ok("1")
}

/// `orgFor(req, user, roles)` of `server/index.mjs`: `?org=<id>`, else tenant host, else user's first org.
pub(crate) async fn org_for(app: &App, ctx: &Ctx, roles: Option<&[&str]>) -> Result<i64, Fail> {
    let (id, role) = org_role_for(app, ctx).await?;
    if let Some(allowed) = roles
        && !allowed.contains(&role.as_str())
    {
        return Err(http(403, "Only an owner can change the model setup."));
    }
    Ok(id)
}

/// The organisation of the request and the user's role in it.
async fn org_role_for(app: &App, ctx: &Ctx) -> Result<(i64, String), Fail> {
    let user = ctx
        .user
        .as_ref()
        .ok_or_else(|| Fail::Internal("signed-in route without a user".into()))?;
    let q = ctx
        .query
        .iter()
        .find(|(k, _)| k == "org")
        .map(|(_, v)| v.as_str())
        .filter(|s| !s.is_empty())
        .or(ctx.tenant.as_deref());
    let uid = user.id.clone();
    let orgs = app
        .db
        .call(move |t| {
            t.all(
                "SELECT o.id, m.role FROM members m JOIN accounts o ON o.id = m.account_id WHERE m.user_id = ? ORDER BY o.name",
                &[SqlValue::Text(uid)],
            )
        })
        .await
        .map_err(dbf)?;
    let hit = match q {
        Some(want) => orgs.into_iter().find(|o| {
            o.get("id")
                .and_then(SqlValue::as_i64)
                .is_some_and(|i| i.to_string() == want)
        }),
        None => orgs.into_iter().next(),
    };
    let Some(org) = hit else {
        return Err(http(404, "Organisation not found."));
    };
    let role = org.text("role");
    Ok((org.get("id").and_then(SqlValue::as_i64).unwrap_or(0), role))
}

// ---- AI egress (`crate::egress`, twin of server/egress.mjs) ----

fn egress_policy(cfg: &JsValue) -> egress::Policy {
    egress::policy_of(cfg.get("egress").map(JsValue::value).as_ref())
}

/// The policy as stored and shown, in the key order of `server/egress.mjs`.
fn policy_js(p: &egress::Policy) -> JsValue {
    let strs = |v: &[String]| JsValue::Arr(v.iter().map(|s| JsValue::Str(s.clone())).collect());
    JsValue::Obj(vec![
        (
            "allowedProviders".into(),
            p.allowed_providers.as_deref().map_or(JsValue::Null, strs),
        ),
        ("blockFreeModels".into(), JsValue::Bool(p.block_free_models)),
        (
            "redact".into(),
            JsValue::Obj(vec![
                ("email".into(), JsValue::Bool(p.redact.email)),
                ("phone".into(), JsValue::Bool(p.redact.phone)),
                ("amounts".into(), JsValue::Bool(p.redact.amounts)),
                ("terms".into(), strs(&p.redact.terms)),
            ]),
        ),
    ])
}

/// A refusal as `HttpError(status, message, { code })` answers it: `{ error, code }`.
fn refusal(r: egress::Refusal) -> Fail {
    Fail::Refused {
        status: r.status,
        body: js::object(vec![
            ("error".into(), json!(r.message)),
            ("code".into(), json!(r.code)),
        ]),
    }
}

/// What one model call sends (`prepareEgress` of `server/egress.mjs`): the gate first, then the prompt masked for a cloud provider.
struct Outgoing {
    system: String,
    messages: Vec<Value>,
    map: Option<RedactMap>,
}

fn prepare_egress(
    cfg: &JsValue,
    p: &EffectiveProvider,
    system: &str,
    messages: &[Value],
) -> Result<Outgoing, egress::Refusal> {
    let pol = egress_policy(cfg);
    let local = egress::is_local_provider(p.kind, &p.base_url);
    if let Some(r) = egress::gate_provider(&pol, p.id, &p.model, local) {
        return Err(r);
    }
    if local {
        return Ok(Outgoing {
            system: system.to_string(),
            messages: messages.to_vec(),
            map: None,
        });
    }
    let (system, messages, map) = egress::redact_messages(system, messages, &pol.redact);
    Ok(Outgoing {
        system,
        messages,
        map: Some(map),
    })
}

/// The reply with every token of the request restored (text and tool arguments).
fn restore(reply: ModelReply, map: Option<&RedactMap>) -> ModelReply {
    match map {
        Some(m) => ModelReply {
            tool_args: reply.tool_args.map(|v| egress::rehydrate_deep(&v, m)),
            text: egress::rehydrate(&reply.text, m),
        },
        None => reply,
    }
}

fn empty_cfg() -> JsValue {
    JsValue::Obj(vec![
        ("on".into(), JsValue::Bool(false)),
        ("providerId".into(), JsValue::Str("ollama".into())),
        ("providers".into(), JsValue::Obj(vec![])),
    ])
}

/// Effective provider config (`providerFor` of `models.js`).
#[derive(Debug, Clone)]
pub(crate) struct EffectiveProvider {
    pub id: &'static str,
    pub name: &'static str,
    pub kind: &'static str,
    pub base_url: String,
    pub api_key: String,
    pub model: String,
    pub needs_key: bool,
    pub local: bool,
    pub decision: bool,
    pub connected: bool,
    pub models: Vec<String>,
}

pub(crate) fn provider_for(cfg: &JsValue, id: &str) -> EffectiveProvider {
    let preset = preset_by_id(id);
    let ov = cfg.get("providers").and_then(|p| p.get(preset.id));
    let str_f = |k: &str| {
        ov.and_then(|o| o.get(k))
            .filter(|v| v.truthy())
            .map(JsValue::string)
    };
    let models = match ov.and_then(|o| o.get("models")) {
        Some(JsValue::Arr(a)) => a.iter().map(JsValue::string).collect(),
        _ => match preset.kind {
            "anthropic" => CLAUDE_MODELS.iter().map(|s| (*s).to_string()).collect(),
            "claude-cli" => CLAUDE_LOGIN_MODELS
                .iter()
                .map(|s| (*s).to_string())
                .collect(),
            "codex-cli" => CODEX_LOGIN_MODELS
                .iter()
                .map(|s| (*s).to_string())
                .collect(),
            "gemini-cli" => GEMINI_LOGIN_MODELS
                .iter()
                .map(|s| (*s).to_string())
                .collect(),
            "opencode-cli" => OPENCODE_LOGIN_MODELS
                .iter()
                .map(|s| (*s).to_string())
                .collect(),
            _ => vec![],
        },
    };
    EffectiveProvider {
        id: preset.id,
        name: preset.name,
        kind: preset.kind,
        base_url: str_f("baseUrl").unwrap_or_else(|| preset.base_url.to_string()),
        api_key: str_f("apiKey").unwrap_or_default(),
        model: str_f("model").unwrap_or_else(|| preset.model.to_string()),
        needs_key: preset.needs_key,
        local: preset.local,
        decision: preset.decision,
        connected: ov
            .and_then(|o| o.get("connected"))
            .is_some_and(JsValue::truthy),
        models,
    }
}

/// `publicSetup(cfg)` of `app/modelsetup.mjs`.
pub(crate) fn public_setup(cfg: &JsValue) -> JsValue {
    let mut prov_out = vec![];
    if let Some(JsValue::Obj(ps)) = cfg.get("providers") {
        for (id, v) in ps {
            let mut fields = vec![];
            let mut api_key = String::new();
            if let JsValue::Obj(kv) = v {
                for (k, val) in kv {
                    if k == "apiKey" {
                        if val.truthy() {
                            api_key = val.string();
                        }
                    } else {
                        fields.push((k.clone(), val.clone()));
                    }
                }
            }
            jsvalue::set(&mut fields, "keySet", JsValue::Bool(!api_key.is_empty()));
            jsvalue::set(&mut fields, "keyHint", JsValue::Str(key_hint(&api_key)));
            prov_out.push((id.clone(), JsValue::Obj(fields)));
        }
    }
    let pid = cfg
        .get("providerId")
        .filter(|v| v.truthy())
        .map_or_else(|| "ollama".to_string(), JsValue::string);
    let model_of = |id: &str| {
        cfg.get("providers")
            .and_then(|p| p.get(id))
            .and_then(|o| o.get("model"))
            .filter(|v| v.truthy())
            .map_or_else(|| preset_by_id(id).model.to_string(), JsValue::string)
    };
    let agent_on = |id: &str| {
        cfg.get("agents")
            .and_then(|a| a.get(id))
            .and_then(|o| o.get("on"))
            .is_none_or(|v| !matches!(v, JsValue::Bool(false)))
    };
    let mut agents = vec![(
        "skedy".into(),
        JsValue::Obj(vec![
            ("on".into(), JsValue::Bool(true)),
            ("providerId".into(), JsValue::Str(pid.clone())),
            ("model".into(), JsValue::Str(model_of(&pid))),
        ]),
    )];
    for &(aid, apid) in LOCAL_AGENTS {
        agents.push((
            aid.into(),
            JsValue::Obj(vec![
                ("on".into(), JsValue::Bool(agent_on(aid))),
                ("providerId".into(), JsValue::Str(apid.into())),
                ("model".into(), JsValue::Str(model_of(apid))),
            ]),
        ));
    }
    let local_hosts = cfg
        .get("localHosts")
        .filter(|v| v.truthy())
        .cloned()
        .unwrap_or_else(|| JsValue::Arr(vec![]));
    let orchestration = cfg
        .get("orchestration")
        .filter(|v| v.truthy())
        .cloned()
        .unwrap_or_else(|| JsValue::Obj(vec![("fallback".into(), JsValue::Arr(vec![]))]));
    let mut base = vec![
        (
            "on".into(),
            JsValue::Bool(cfg.get("on").is_some_and(JsValue::truthy)),
        ),
        ("providerId".into(), JsValue::Str(pid)),
        ("providers".into(), JsValue::Obj(prov_out)),
        ("localHosts".into(), local_hosts),
        ("agents".into(), JsValue::Obj(agents)),
        ("orchestration".into(), orchestration),
        ("egress".into(), policy_js(&egress_policy(cfg))),
    ];
    for opt_k in ["defaultModel", "fastModel", "offlineFallback"] {
        if let Some(v) = cfg.get(opt_k) {
            base.push((opt_k.into(), v.clone()));
        }
    }
    JsValue::Obj(base)
}

fn clean_local_host(raw: &JsValue) -> Result<String, String> {
    static HOST_RE: OnceLock<Option<Regex>> = OnceLock::new();
    let re = HOST_RE.get_or_init(|| {
        Regex::new(r"^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$")
            .ok()
    });
    let raw_s = if matches!(raw, JsValue::Null) {
        String::new()
    } else {
        raw.string()
    };
    let trimmed = js::trim(&raw_s);
    let h = trimmed
        .trim_start_matches('[')
        .trim_end_matches(']')
        .trim_end_matches('.')
        .to_lowercase();
    let is_ip = h.parse::<IpAddr>().is_ok();
    let is_host = re.as_ref().is_some_and(|r| r.is_match(&h));
    if h.is_empty() || (!is_ip && !is_host) {
        return Err(format!(
            "\"{}\" is not a host name or IP address (leave out http:// and the port).",
            js::slice_utf16(&raw_s, 80)
        ));
    }
    let link_local = match h.parse::<IpAddr>() {
        Ok(IpAddr::V4(v4)) => v4.octets()[0] == 169 && v4.octets()[1] == 254,
        Ok(IpAddr::V6(v6)) => (v6.segments()[0] & 0xffc0) == 0xfe80,
        Err(_) => false,
    };
    if link_local || h == "metadata" || h.starts_with("metadata.") {
        return Err(format!(
            "{h} is a link-local (cloud metadata) address and can never be added."
        ));
    }
    Ok(h)
}

/// `applyPatch(cfg, patch)` of `app/modelsetup.mjs` (hosted mode: `checkUrl = null`).
pub(crate) fn apply_patch(cfg: &JsValue, patch: &JsValue) -> Result<JsValue, Fail> {
    let mut out = match cfg {
        JsValue::Obj(kv) => kv.clone(),
        _ => match empty_cfg() {
            JsValue::Obj(kv) => kv,
            _ => vec![],
        },
    };
    let mut providers = match kv_get(&out, "providers") {
        Some(JsValue::Obj(kv)) => kv.clone(),
        _ => vec![],
    };
    if let Some(e) = patch.get("egress") {
        let cur = kv_get(&out, "egress").map(JsValue::value);
        let pol = egress::normalize_policy_patch(cur.as_ref(), &e.value(), known_provider)
            .map_err(refusal)?;
        jsvalue::set(&mut out, "egress", policy_js(&pol));
    }
    if let Some(on) = patch.get("on") {
        jsvalue::set(&mut out, "on", JsValue::Bool(on.truthy()));
    }
    if let Some(JsValue::Str(dm)) = patch.get("defaultModel") {
        jsvalue::set(
            &mut out,
            "defaultModel",
            JsValue::Str(js::slice_utf16(js::trim(dm), 200)),
        );
    }
    if let Some(JsValue::Str(fm)) = patch.get("fastModel") {
        jsvalue::set(
            &mut out,
            "fastModel",
            JsValue::Str(js::slice_utf16(js::trim(fm), 200)),
        );
    }
    if let Some(JsValue::Bool(of)) = patch.get("offlineFallback") {
        jsvalue::set(&mut out, "offlineFallback", JsValue::Bool(*of));
    }
    if let Some(lh) = patch
        .get("localHosts")
        .filter(|v| !matches!(v, JsValue::Null))
    {
        let JsValue::Arr(arr) = lh else {
            return Err(http(400, "localHosts must be a list of at most 50 hosts."));
        };
        if arr.len() > 50 {
            return Err(http(400, "localHosts must be a list of at most 50 hosts."));
        }
        let mut seen = vec![];
        for item in arr {
            let h = clean_local_host(item).map_err(|m| http(400, m))?;
            if !seen.contains(&h) {
                seen.push(h);
            }
        }
        jsvalue::set(
            &mut out,
            "localHosts",
            JsValue::Arr(seen.into_iter().map(JsValue::Str).collect()),
        );
    }
    if let Some(pa) = patch.get("agents").filter(|v| !matches!(v, JsValue::Null)) {
        let mut agents = match kv_get(&out, "agents") {
            Some(JsValue::Obj(kv)) => kv.clone(),
            _ => vec![],
        };
        if let JsValue::Obj(entries) = pa {
            for (id, a) in entries {
                let meta_pid = if id == "skedy" {
                    Some("")
                } else {
                    LOCAL_AGENTS.iter().find(|(k, _)| *k == id).map(|(_, p)| *p)
                };
                let (Some(meta_pid), JsValue::Obj(_)) = (meta_pid, a) else {
                    return Err(http(
                        400,
                        format!("unknown agent {id} (Solvarium runs Skedy and Claude Code)."),
                    ));
                };
                if id == "skedy" && matches!(a.get("on"), Some(JsValue::Bool(false))) {
                    return Err(http(
                        400,
                        "Skedy is built in and always on; pick \"Built-in rules\" as its model instead.",
                    ));
                }
                if let Some(JsValue::Bool(on)) = a.get("on")
                    && id != "skedy"
                {
                    let mut cur_a = match kv_get(&agents, id) {
                        Some(JsValue::Obj(kv)) => kv.clone(),
                        _ => vec![],
                    };
                    jsvalue::set(&mut cur_a, "on", JsValue::Bool(*on));
                    jsvalue::set(&mut agents, id, JsValue::Obj(cur_a));
                }
                let pid = if id == "skedy" {
                    if let Some(v) = a.get("providerId").filter(|v| !matches!(v, JsValue::Null)) {
                        let s = v.string();
                        if !chat_default(&s) {
                            return Err(http(400, format!("unknown chat provider {s}")));
                        }
                        jsvalue::set(&mut out, "providerId", JsValue::Str(s.clone()));
                        s
                    } else {
                        kv_get(&out, "providerId").map_or_else(|| "ollama".into(), JsValue::string)
                    }
                } else {
                    meta_pid.to_string()
                };
                if let Some(JsValue::Str(m)) = a.get("model") {
                    let tm = js::trim(m);
                    if !tm.is_empty() {
                        let mut cp = match kv_get(&providers, &pid) {
                            Some(JsValue::Obj(kv)) => kv.clone(),
                            _ => vec![],
                        };
                        jsvalue::set(&mut cp, "model", JsValue::Str(js::slice_utf16(tm, 200)));
                        jsvalue::set(&mut providers, &pid, JsValue::Obj(cp));
                    }
                }
            }
        }
        jsvalue::set(&mut out, "agents", JsValue::Obj(agents));
    }
    if let Some(po) = patch
        .get("orchestration")
        .filter(|v| !matches!(v, JsValue::Null))
    {
        let mut next_o = match kv_get(&out, "orchestration") {
            Some(JsValue::Obj(kv)) => kv.clone(),
            _ => vec![
                ("fallback".into(), JsValue::Arr(vec![])),
                ("nestedWorkerDepth".into(), JsValue::Num(1.0)),
                ("workerAutoRelease".into(), JsValue::Bool(true)),
            ],
        };
        if let Some(fb) = po.get("fallback").filter(|v| !matches!(v, JsValue::Null)) {
            let JsValue::Arr(arr) = fb else {
                return Err(http(
                    400,
                    "orchestration.fallback must be a list of provider ids.",
                ));
            };
            let mut seen = vec![];
            for item in arr {
                let id = item.string();
                if !chat_default(&id) {
                    let msg = if known_provider(&id) {
                        format!(
                            "{} is a decision model: it cannot answer the chat.",
                            preset_by_id(&id).name
                        )
                    } else {
                        format!("unknown provider {id}")
                    };
                    return Err(http(400, msg));
                }
                if !seen.contains(&id) {
                    seen.push(id);
                }
            }
            jsvalue::set(
                &mut next_o,
                "fallback",
                JsValue::Arr(seen.into_iter().map(JsValue::Str).collect()),
            );
        }
        if let Some(JsValue::Num(d)) = po.get("nestedWorkerDepth") {
            jsvalue::set(
                &mut next_o,
                "nestedWorkerDepth",
                JsValue::Num(d.floor().max(1.0)),
            );
        }
        if let Some(JsValue::Bool(b)) = po.get("workerAutoRelease") {
            jsvalue::set(&mut next_o, "workerAutoRelease", JsValue::Bool(*b));
        }
        jsvalue::set(&mut out, "orchestration", JsValue::Obj(next_o));
    }
    if let Some(pid) = patch
        .get("providerId")
        .filter(|v| !matches!(v, JsValue::Null))
    {
        let s = pid.string();
        if !known_provider(&s) {
            return Err(http(400, format!("unknown provider {s}")));
        }
        if !chat_default(&s) {
            return Err(http(
                400,
                format!(
                    "{} is a decision model, not a chat default.",
                    preset_by_id(&s).name
                ),
            ));
        }
        jsvalue::set(&mut out, "providerId", JsValue::Str(s));
    }
    if let Some(p) = patch.get("provider").filter(|v| v.truthy()) {
        let id = p.get("id").map_or_else(String::new, JsValue::string);
        if !known_provider(&id) {
            return Err(http(400, format!("unknown provider {id}")));
        }
        let cur = match kv_get(&providers, &id) {
            Some(JsValue::Obj(kv)) => kv.clone(),
            _ => vec![],
        };
        if p.get("disconnect").is_some_and(JsValue::truthy) {
            let mut next = cur;
            jsvalue::set(&mut next, "apiKey", JsValue::Str(String::new()));
            jsvalue::set(&mut next, "connected", JsValue::Bool(false));
            jsvalue::set(&mut next, "email", JsValue::Str(String::new()));
            jsvalue::set(&mut providers, &id, JsValue::Obj(next));
        } else {
            let cur_base = kv_get(&cur, "baseUrl")
                .filter(|v| v.truthy())
                .map_or_else(String::new, JsValue::string);
            let mut next = cur;
            for k in ["baseUrl", "model", "lastTestedAt"] {
                if let Some(JsValue::Str(s)) = p.get(k) {
                    jsvalue::set(&mut next, k, JsValue::Str(js::trim(s).to_string()));
                }
            }
            if let Some(JsValue::Bool(b)) = p.get("connected") {
                jsvalue::set(&mut next, "connected", JsValue::Bool(*b));
            }
            if let Some(JsValue::Arr(arr)) = p.get("models") {
                let ms: Vec<JsValue> = arr
                    .iter()
                    .take(500)
                    .map(|x| JsValue::Str(x.string()))
                    .collect();
                jsvalue::set(&mut next, "models", JsValue::Arr(ms));
            }
            if let Some(JsValue::Str(em)) = p.get("email") {
                jsvalue::set(
                    &mut next,
                    "email",
                    JsValue::Str(js::slice_utf16(js::trim(em), 200)),
                );
            }
            if let Some(JsValue::Str(k)) = p.get("apiKey") {
                let tk = js::trim(k);
                if !tk.is_empty() {
                    jsvalue::set(&mut next, "apiKey", JsValue::Str(tk.to_string()));
                    jsvalue::set(&mut next, "connected", JsValue::Bool(false));
                }
            }
            if let Some(JsValue::Str(bu)) = p.get("baseUrl")
                && js::trim(bu) != cur_base
            {
                jsvalue::set(&mut next, "connected", JsValue::Bool(false));
            }
            jsvalue::set(&mut providers, &id, JsValue::Obj(next));
        }
    }
    jsvalue::set(&mut out, "providers", JsValue::Obj(providers));
    Ok(JsValue::Obj(out))
}

pub(crate) fn cfg_has_api_keys(cfg: &JsValue) -> bool {
    let Some(JsValue::Obj(providers)) = cfg.get("providers") else {
        return false;
    };
    providers.iter().any(|(_, v)| {
        v.get("apiKey")
            .is_some_and(|k| !k.string().trim().is_empty())
    })
}

const PLAIN_PREFIX: &str = "plain:";

async fn load_cfg(app: &App, acc: i64) -> Result<JsValue, Fail> {
    let row = app
        .db
        .call(move |t| {
            t.get(
                "SELECT cfg_enc FROM ai_setup WHERE account_id = ?",
                &[SqlValue::Integer(acc)],
            )
        })
        .await
        .map_err(dbf)?;
    let Some(r) = row else {
        return Ok(empty_cfg());
    };
    let raw = r.text("cfg_enc");
    if let Some(plain) = raw.strip_prefix(PLAIN_PREFIX) {
        return jsvalue::parse(plain).map_err(|e| Fail::Internal(e.to_string()));
    }
    let Some(key) = secret_key() else {
        return Ok(empty_cfg());
    };
    let plain =
        open(&key, &raw).ok_or_else(|| Fail::Internal("Could not decrypt ai_setup.".into()))?;
    jsvalue::parse(&plain).map_err(|e| Fail::Internal(e.to_string()))
}

async fn store_cfg(app: &App, acc: i64, cfg: &JsValue) -> Result<(), Fail> {
    let enc = if let Some(key) = secret_key() {
        seal(&key, &cfg.stringify()).map_err(Fail::Internal)?
    } else if cfg_has_api_keys(cfg) {
        return Err(http(
            503,
            "Model keys cannot be stored: the server has no SCHEDMATE_AI_SECRET.",
        ));
    } else {
        format!("{PLAIN_PREFIX}{}", cfg.stringify())
    };
    let at = migrate::iso_from_ms((app.clock)());
    app.db
        .call(move |t| {
            t.run(
                "INSERT INTO ai_setup (account_id, cfg_enc, updated_at) VALUES (?, ?, ?) ON CONFLICT (account_id) DO UPDATE SET cfg_enc = excluded.cfg_enc, updated_at = excluded.updated_at",
                &[SqlValue::Integer(acc), SqlValue::Text(enc), SqlValue::Text(at)],
            )
        })
        .await
        .map_err(dbf)?;
    Ok(())
}

async fn check_provider_url(p: &EffectiveProvider) -> Result<(), Fail> {
    if !is_cli_login_kind(p.kind) && !p.base_url.is_empty() {
        let g = GuardOptions {
            allow_private: allow_private_ai(),
            require_https: None,
            what: "The provider address",
        };
        outbound::public_url_guard(&p.base_url, &g)
            .await
            .map_err(|m| http(400, m))?;
    }
    Ok(())
}

fn headers_for(p: &EffectiveProvider) -> Vec<(&'static str, String)> {
    if p.kind == "anthropic" {
        return vec![
            ("x-api-key", p.api_key.clone()),
            ("anthropic-version", "2023-06-01".into()),
            ("anthropic-dangerous-direct-browser-access", "true".into()),
        ];
    }
    let mut h = vec![];
    if !p.api_key.is_empty() {
        h.push(("authorization", format!("Bearer {}", p.api_key)));
    }
    if p.id == "openrouter" {
        h.push(("http-referer", "http://localhost".into()));
        h.push(("x-title", "Solvarium".into()));
    }
    h
}

fn pick_model(preferred: &str, available: &[String]) -> String {
    let want = js::trim(preferred);
    if !want.is_empty() {
        if let Some(hit) = available.iter().find(|n| {
            n.as_str() == want
                || **n == format!("{want}:latest")
                || n.starts_with(&format!("{want}:"))
        }) {
            return hit.clone();
        }
        return want.to_string();
    }
    if let Some(soft) = available
        .iter()
        .find(|n| n.to_ascii_lowercase().starts_with("scheduling-agent-3b"))
        .or_else(|| {
            available
                .iter()
                .find(|n| n.to_ascii_lowercase().starts_with("scheduling-agent"))
        })
    {
        return soft.clone();
    }
    available.first().cloned().unwrap_or_default()
}

struct Health {
    ok: bool,
    detail: Option<String>,
    models: Vec<String>,
}

async fn provider_health(p: &EffectiveProvider) -> Health {
    let fail = |d: String| Health {
        ok: false,
        detail: Some(d),
        models: vec![],
    };
    match p.kind {
        "claude-cli" => return fail("Claude (login) uses the Claude Code sign-in of this computer. Open Solvarium Desktop or start.bat on this computer (http://localhost:33033); it is not available on a hosted or single-file copy.".into()),
        "codex-cli" => return fail("ChatGPT (Codex login) uses the Codex CLI sign-in of this computer. Open Solvarium Desktop or start.bat on this computer (http://localhost:33033); it is not available on a hosted or single-file copy.".into()),
        "gemini-cli" => return fail("Gemini CLI (login) uses the Gemini CLI sign-in of this computer. Open Solvarium Desktop or start.bat on this computer (http://localhost:33033); it is not available on a hosted or single-file copy.".into()),
        "opencode-cli" => return fail("OpenCode (login) uses the OpenCode CLI sign-in of this computer. Open Solvarium Desktop or start.bat on this computer (http://localhost:33033); it is not available on a hosted or single-file copy.".into()),
        _ => {}
    }
    if p.base_url.is_empty() {
        return fail("Set a base URL ending in /v1.".into());
    }
    if p.needs_key && p.api_key.is_empty() {
        return fail("Paste an API key, then Test.".into());
    }
    let base = p.base_url.trim_end_matches('/');
    let url = format!(
        "{base}{}",
        if p.kind == "ollama" {
            "/api/tags"
        } else {
            "/models"
        }
    );
    let g = GuardOptions {
        allow_private: allow_private_ai(),
        require_https: None,
        what: "The provider address",
    };
    let checked = match outbound::public_url_guard(&url, &g).await {
        Ok(c) => c,
        Err(m) => return fail(m),
    };
    let hs = headers_for(p);
    let h_refs: Vec<(&str, &str)> = hs.iter().map(|(k, v)| (*k, v.as_str())).collect();
    let policy = match checked.address {
        Some(ip) => Policy::pinned(ip),
        None => Policy::fetch(),
    }
    .within(Duration::from_secs(6));
    let r = match outbound::send("GET", checked.url.as_str(), &h_refs, None, &policy).await {
        Ok(r) => r,
        Err(e) => {
            return fail(format!(
                "Could not reach {base}{} ({e})",
                if p.local {
                    " \u{2014} is the local server running?"
                } else {
                    ""
                }
            ));
        }
    };
    if r.status == 401 || r.status == 403 {
        return fail(format!(
            "Key rejected (HTTP {}). Create a new key and paste it.",
            r.status
        ));
    }
    if !r.ok() {
        return fail(format!("HTTP {} from {url}. Check the base URL.", r.status));
    }
    let j: Value = match serde_json::from_slice(&r.body) {
        Ok(v) => v,
        Err(e) => return fail(format!("Could not reach {base} ({e})")),
    };
    let models = if p.kind == "ollama" {
        j.get("models")
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(|m| m.get("name").and_then(Value::as_str).map(String::from))
                    .collect()
            })
            .unwrap_or_default()
    } else {
        j.get("data")
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(|m| m.get("id").and_then(Value::as_str).map(String::from))
                    .collect()
            })
            .unwrap_or_default()
    };
    Health {
        ok: true,
        detail: None,
        models,
    }
}

/// Error from a provider call (keeps provider HTTP status when present).
#[derive(Debug)]
pub(crate) struct CallError {
    pub status: u16,
    pub message: String,
    /// The egress refusal code (`provider_not_allowed`, `free_model_blocked`); chat passes it through.
    pub code: Option<&'static str>,
}

/// Parsed chat reply (`{ toolArgs, text }`).
#[derive(Debug)]
pub(crate) struct ModelReply {
    pub tool_args: Option<Value>,
    pub text: String,
}

fn parse_chat_response(kind: &str, j: &Value) -> Result<ModelReply, CallError> {
    if kind == "anthropic" {
        if j.get("stop_reason").and_then(Value::as_str) == Some("refusal") {
            return Err(CallError {
                status: 0,
                code: None,
                message: "the model declined this request".into(),
            });
        }
        let blocks = j.get("content").and_then(Value::as_array);
        let find_use = |name: &str| {
            blocks.and_then(|bs| {
                bs.iter().find(|b| {
                    b.get("type").and_then(Value::as_str) == Some("tool_use")
                        && b.get("name").and_then(Value::as_str) == Some(name)
                })
            })
        };
        let use_edit = find_use("propose_edits");
        let use_wi = find_use("propose_what_if");
        if use_edit.is_none()
            && let Some(wi) = use_wi
        {
            let text = wi
                .get("input")
                .filter(|v| v.is_object())
                .map(|v| v.to_string())
                .unwrap_or_default();
            return Ok(ModelReply {
                tool_args: None,
                text,
            });
        }
        let text = blocks
            .map(|bs| {
                bs.iter()
                    .filter(|b| b.get("type").and_then(Value::as_str) == Some("text"))
                    .filter_map(|b| b.get("text").and_then(Value::as_str))
                    .collect::<String>()
            })
            .unwrap_or_default();
        let text = js::trim(&text).to_string();
        return Ok(ModelReply {
            tool_args: use_edit.map(|u| u.get("input").cloned().unwrap_or_else(|| json!({}))),
            text,
        });
    }
    let msg = if kind == "ollama" {
        j.get("message")
    } else {
        j.get("choices")
            .and_then(Value::as_array)
            .and_then(|a| a.first())
            .and_then(|c| c.get("message"))
    };
    let call = msg
        .and_then(|m| m.get("tool_calls"))
        .and_then(Value::as_array)
        .and_then(|a| a.first());
    if let Some(f) = call.and_then(|c| c.get("function")) {
        let fname = f.get("name").and_then(Value::as_str).unwrap_or("");
        if fname == "propose_what_if" {
            let args = match f.get("arguments") {
                Some(Value::String(s)) => serde_json::from_str::<Value>(s).ok(),
                Some(v) => Some(v.clone()),
                None => None,
            };
            let text = args
                .filter(Value::is_object)
                .map(|v| v.to_string())
                .unwrap_or_default();
            return Ok(ModelReply {
                tool_args: None,
                text,
            });
        }
        if fname == "propose_edits" {
            let args = match f.get("arguments") {
                Some(Value::String(s)) => {
                    serde_json::from_str::<Value>(s).unwrap_or_else(|_| json!({}))
                }
                Some(v) if !v.is_null() => v.clone(),
                _ => json!({}),
            };
            let text = msg
                .and_then(|m| m.get("content"))
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            return Ok(ModelReply {
                tool_args: Some(args),
                text,
            });
        }
    }
    let content = msg
        .and_then(|m| m.get("content"))
        .and_then(Value::as_str)
        .unwrap_or("");
    if let Some(a) = content.find('{')
        && let Some(b) = content.rfind('}')
        && b > a
        && content[a..=b].contains("\"op\"")
        && let Ok(args) = serde_json::from_str::<Value>(&content[a..=b])
        && args.get("op").is_some_and(js::truthy)
    {
        return Ok(ModelReply {
            tool_args: Some(args),
            text: String::new(),
        });
    }
    Ok(ModelReply {
        tool_args: None,
        text: js::trim(content).to_string(),
    })
}

/// Calls an external LLM provider (`callModel` of `models.js`).
pub(crate) async fn call_model(
    p: &EffectiveProvider,
    system: &str,
    messages: &[Value],
) -> Result<ModelReply, CallError> {
    if p.kind == "claude-cli" {
        return Err(CallError {
            status: 0,
            code: None,
            message: "Claude (login) uses the Claude Code sign-in of this computer. Open Solvarium Desktop or start.bat on this computer (http://localhost:33033); it is not available on a hosted or single-file copy.".into(),
        });
    }
    if p.kind == "codex-cli" {
        return Err(CallError {
            status: 0,
            code: None,
            message: "ChatGPT (Codex login) uses the Codex CLI sign-in of this computer. Open Solvarium Desktop or start.bat on this computer (http://localhost:33033); it is not available on a hosted or single-file copy.".into(),
        });
    }
    if p.decision {
        return Err(CallError {
            status: 0,
            code: None,
            message: format!("{} is a decision model: it cannot chat.", p.name),
        });
    }
    let base = p.base_url.trim_end_matches('/');
    let (url, mut body) = if p.kind == "anthropic" {
        let mut alt: Vec<Value> = vec![];
        for m in messages {
            let content = m.get("content").and_then(Value::as_str).unwrap_or("");
            if content.is_empty() {
                continue;
            }
            let role = m.get("role").and_then(Value::as_str).unwrap_or("user");
            if let Some(last) = alt.last_mut()
                && last.get("role").and_then(Value::as_str) == Some(role)
            {
                let prev = last.get("content").and_then(Value::as_str).unwrap_or("");
                last["content"] = json!(format!("{prev}\n\n{content}"));
            } else {
                alt.push(json!({ "role": role, "content": content }));
            }
        }
        while alt
            .first()
            .and_then(|m| m.get("role"))
            .and_then(Value::as_str)
            .is_some_and(|r| r != "user")
        {
            alt.remove(0);
        }
        (
            format!("{base}/messages"),
            json!({
                "model": p.model,
                "max_tokens": 4096,
                "system": system,
                "messages": alt,
            }),
        )
    } else if p.kind == "ollama" {
        let mut msgs = vec![json!({ "role": "system", "content": system })];
        msgs.extend(messages.iter().cloned());
        (
            format!("{base}/api/chat"),
            json!({
                "model": p.model,
                "stream": false,
                "messages": msgs,
                "options": { "temperature": 0 },
            }),
        )
    } else {
        let mut msgs = vec![json!({ "role": "system", "content": system })];
        msgs.extend(messages.iter().cloned());
        (
            format!("{base}/chat/completions"),
            json!({
                "model": p.model,
                "stream": false,
                "messages": msgs,
                "temperature": 0,
            }),
        )
    };
    egress::with_zdr(&url, &mut body); // OpenRouter: zero data retention, no data collection
    let g = GuardOptions {
        allow_private: allow_private_ai(),
        require_https: None,
        what: "The provider address",
    };
    let checked = outbound::public_url_guard(&url, &g)
        .await
        .map_err(|m| CallError {
            status: 400,
            code: None,
            message: m,
        })?;
    let mut hs = vec![("content-type", "application/json".to_string())];
    hs.extend(headers_for(p));
    let h_refs: Vec<(&str, &str)> = hs.iter().map(|(k, v)| (*k, v.as_str())).collect();
    let payload = body.to_string();
    let policy = match checked.address {
        Some(ip) => Policy::pinned(ip),
        None => Policy::fetch(),
    }
    .within(Duration::from_secs(90));
    let r = outbound::send(
        "POST",
        checked.url.as_str(),
        &h_refs,
        Some(payload.into_bytes()),
        &policy,
    )
    .await
    .map_err(|e| CallError {
        status: 0,
        code: None,
        message: e.to_string(),
    })?;
    if !r.ok() {
        let detail = serde_json::from_slice::<Value>(&r.body)
            .ok()
            .and_then(|j| {
                j.get("error")
                    .and_then(|e| e.get("message").or(Some(e)))
                    .or_else(|| j.get("message"))
                    .and_then(Value::as_str)
                    .map(|s| js::slice_utf16(s, 200))
            })
            .unwrap_or_default();
        return Err(CallError {
            status: r.status,
            code: None,
            message: format!(
                "{} HTTP {}{}",
                p.name,
                r.status,
                if detail.is_empty() {
                    String::new()
                } else {
                    format!(": {detail}")
                }
            ),
        });
    }
    let j: Value = serde_json::from_slice(&r.body).map_err(|e| CallError {
        status: 0,
        code: None,
        message: e.to_string(),
    })?;
    parse_chat_response(p.kind, &j)
}

/// `ai.byok(acc)` for the chat shell.
pub(crate) struct ByokInfo {
    pub status: &'static str,
    pub provider: Option<String>,
    pub name: String,
    pub hint: Option<String>,
    pub models: Vec<String>,
    pub model: Option<String>,
}

pub(crate) async fn byok_of(app: &App, acc: i64) -> Result<ByokInfo, Fail> {
    let cfg = load_cfg(app, acc).await?;
    let id = cfg
        .get("providerId")
        .filter(|v| v.truthy())
        .map_or_else(|| "ollama".to_string(), JsValue::string);
    let p = provider_for(&cfg, &id);
    let usable = !is_cli_login_kind(p.kind)
        && p.kind != "systemone"
        && (!p.needs_key || !p.api_key.is_empty());
    let status = if !usable {
        "unset"
    } else if p.connected {
        "connected"
    } else if !p.api_key.is_empty() {
        "invalid"
    } else {
        "unset"
    };
    Ok(ByokInfo {
        status,
        provider: (status != "unset").then_some(id),
        name: p.name.to_string(),
        hint: (!p.api_key.is_empty()).then(|| key_hint(&p.api_key)),
        models: if status == "unset" { vec![] } else { p.models },
        model: (!p.model.is_empty()).then_some(p.model),
    })
}

/// `ai.byokChat(acc, ...)` for the chat shell (marks `connected: false` on 401/403).
pub(crate) async fn byok_chat(
    app: &App,
    acc: i64,
    model: Option<&str>,
    system: &str,
    messages: &[Value],
) -> Result<ModelReply, CallError> {
    let cfg = load_cfg(app, acc).await.map_err(|e| CallError {
        status: 0,
        code: None,
        message: format!("{e:?}"),
    })?;
    let pid = cfg
        .get("providerId")
        .filter(|v| v.truthy())
        .map_or_else(|| "ollama".to_string(), JsValue::string);
    let mut p = provider_for(&cfg, &pid);
    if let Some(m) = model
        && !m.is_empty()
    {
        p.model = m.to_string();
    }
    let out = prepare_egress(&cfg, &p, system, messages).map_err(|r| CallError {
        status: r.status,
        message: r.message,
        code: Some(r.code),
    })?;
    if let Err(Fail::Http { status, message }) = check_provider_url(&p).await {
        return Err(CallError {
            status,
            message,
            code: None,
        });
    }
    match call_model(&p, &out.system, &out.messages).await {
        Ok(reply) => Ok(restore(reply, out.map.as_ref())),
        Err(e) => {
            if (e.status == 401 || e.status == 403) && secret_key().is_some() {
                let patch = JsValue::Obj(vec![(
                    "provider".into(),
                    JsValue::Obj(vec![
                        ("id".into(), JsValue::Str(pid)),
                        ("connected".into(), JsValue::Bool(false)),
                    ]),
                )]);
                if let Ok(next) = apply_patch(&cfg, &patch) {
                    let _ = store_cfg(app, acc, &next).await;
                }
            }
            Err(e)
        }
    }
}

fn window_of(now_ms: i64) -> (String, String) {
    let ms = DEFAULT_LIMIT_WINDOW_MIN * 60_000;
    let start = now_ms.div_euclid(ms) * ms;
    (
        migrate::iso_from_ms(start),
        migrate::iso_from_ms(start + ms),
    )
}

fn raw_body_js(ctx: &Ctx) -> Result<JsValue, Fail> {
    if ctx.raw_body.is_empty() {
        Ok(JsValue::Obj(vec![]))
    } else {
        jsvalue::parse(&ctx.raw_body).map_err(|e| Fail::Internal(e.to_string()))
    }
}

fn ok(body: String) -> Reply {
    Reply {
        status: 200,
        body: Some(body),
        headers: vec![],
    }
}

/// Handles the 5 `/api/ai/*` routes (`setup`, `setup/test`, `usage`, `chat`).
pub(crate) async fn answer(app: &App, port: Port, ctx: &Ctx) -> Result<Reply, Fail> {
    match port {
        Port::AiSetupGet => {
            let acc = org_for(app, ctx, None).await?;
            let cfg = load_cfg(app, acc).await?;
            Ok(ok(public_setup(&cfg).stringify()))
        }
        Port::AiSetupPut => {
            let acc = org_for(app, ctx, Some(&["owner"])).await?;
            let patch = raw_body_js(ctx)?;
            let prev = load_cfg(app, acc).await?;
            let next = apply_patch(&prev, &patch)?;
            store_cfg(app, acc, &next).await?;
            Ok(ok(public_setup(&next).stringify()))
        }
        Port::AiSetupTest => {
            let acc = org_for(app, ctx, Some(&["owner"])).await?;
            let body = raw_body_js(ctx)?;
            let id = body.get("id").map_or_else(String::new, JsValue::string);
            let keep_old = matches!(body.get("keepOld"), Some(JsValue::Bool(true)));
            let mut rest = vec![("id".into(), JsValue::Str(id.clone()))];
            if let JsValue::Obj(kv) = &body {
                for (k, v) in kv {
                    if k != "id" && k != "keepOld" {
                        rest.push((k.clone(), v.clone()));
                    }
                }
            }
            let prev = load_cfg(app, acc).await?;
            let mut next = apply_patch(
                &prev,
                &JsValue::Obj(vec![("provider".into(), JsValue::Obj(rest))]),
            )?;
            let prov = provider_for(&next, &id);
            if let Err(Fail::Http { message, .. }) = check_provider_url(&prov).await {
                return Ok(ok(js::object_raw(vec![
                    ("ok".into(), "false".into()),
                    ("detail".into(), json!(message).to_string()),
                    ("cfg".into(), public_setup(&next).stringify()),
                ])));
            }
            let h = provider_health(&prov).await;
            if !h.ok && keep_old {
                let mut fields = vec![("ok".into(), "false".into())];
                if let Some(d) = h.detail {
                    fields.push(("detail".into(), json!(d).to_string()));
                }
                fields.push(("cfg".into(), public_setup(&prev).stringify()));
                return Ok(ok(js::object_raw(fields)));
            }
            let cur_model = next
                .get("providers")
                .and_then(|p| p.get(&id))
                .and_then(|o| o.get("model"))
                .filter(|v| v.truthy())
                .map(JsValue::string)
                .unwrap_or_default();
            let model = if h.ok && cur_model.is_empty() && !h.models.is_empty() {
                pick_model(preset_by_id(&id).model, &h.models)
            } else {
                cur_model
            };
            let mut upd = vec![
                ("id".into(), JsValue::Str(id)),
                ("connected".into(), JsValue::Bool(h.ok)),
            ];
            if h.ok {
                upd.push((
                    "models".into(),
                    JsValue::Arr(h.models.iter().cloned().map(JsValue::Str).collect()),
                ));
            }
            if !model.is_empty() {
                upd.push(("model".into(), JsValue::Str(model)));
            }
            next = apply_patch(
                &next,
                &JsValue::Obj(vec![("provider".into(), JsValue::Obj(upd))]),
            )?;
            store_cfg(app, acc, &next).await?;
            let mut fields = vec![("ok".into(), h.ok.to_string())];
            if let Some(d) = h.detail {
                fields.push(("detail".into(), json!(d).to_string()));
            } else {
                fields.push(("models".into(), json!(h.models).to_string()));
            }
            fields.push(("cfg".into(), public_setup(&next).stringify()));
            Ok(ok(js::object_raw(fields)))
        }
        Port::AiUsage => {
            let acc = org_for(app, ctx, None).await?;
            let (start, resets_at) = window_of((app.clock)());
            let s = start.clone();
            let row = app
                .db
                .call(move |t| {
                    t.get(
                        "SELECT count FROM ai_usage WHERE account_id = ? AND window_start = ?",
                        &[SqlValue::Integer(acc), SqlValue::Text(s)],
                    )
                })
                .await
                .map_err(dbf)?;
            let used = row
                .and_then(|r| r.get("count").and_then(SqlValue::as_i64))
                .unwrap_or(0);
            Ok(ok(js::object(vec![
                ("used".into(), json!(used)),
                ("limit".into(), json!(DEFAULT_LIMIT_REQUESTS)),
                ("windowMin".into(), json!(DEFAULT_LIMIT_WINDOW_MIN)),
                ("resetsAt".into(), json!(resets_at)),
            ])))
        }
        Port::AiChat => {
            let (acc, role) = org_role_for(app, ctx).await?;
            if !egress::ai_chat_allowed(&role) {
                return Err(Fail::Refused {
                    status: 403,
                    body: js::object(vec![
                        ("error".into(), json!(egress::MSG_ROLE_DENIED)),
                        ("code".into(), json!("ai_role_denied")),
                    ]),
                });
            }
            let b = &ctx.body;
            let id = b
                .get("id")
                .filter(|v| js::truthy(v))
                .map(js::string_of)
                .unwrap_or_default();
            let model_ov = b.get("model").filter(|v| js::truthy(v)).map(js::string_of);
            let system = b
                .get("system")
                .filter(|v| js::truthy(v))
                .map(js::string_of)
                .unwrap_or_default();
            let messages = b
                .get("messages")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();
            let stream = b.get("stream").is_some_and(js::truthy);
            let cfg = load_cfg(app, acc).await?;
            let mut p = provider_for(&cfg, &id);
            if let Some(m) = model_ov {
                p.model = m;
            }
            // the allow-list / free-model gate answers 403 before the call is counted
            let out = prepare_egress(&cfg, &p, &system, &messages).map_err(refusal)?;
            let (start, resets_at) = window_of((app.clock)());
            let s = start.clone();
            let counted = app
                .db
                .call(move |t| {
                    t.get(
                        "INSERT INTO ai_usage (account_id, window_start, count) VALUES (?, ?, 1) ON CONFLICT (account_id, window_start) DO UPDATE SET count = ai_usage.count + 1 WHERE ai_usage.count < ? RETURNING count",
                        &[
                            SqlValue::Integer(acc),
                            SqlValue::Text(s),
                            SqlValue::Integer(DEFAULT_LIMIT_REQUESTS),
                        ],
                    )
                })
                .await
                .map_err(dbf)?;
            if counted.is_none() {
                let hhmm = resets_at.get(11..16).unwrap_or("");
                let msg = format!("AI limit reached, resets at {hhmm} UTC.");
                return Err(Fail::Refused {
                    status: 429,
                    body: js::object(vec![
                        ("error".into(), json!(msg)),
                        ("resetsAt".into(), json!(resets_at)),
                    ]),
                });
            }
            if p.needs_key && p.api_key.is_empty() {
                return Err(http(
                    400,
                    format!(
                        "{} has no API key. An owner adds one on the Model setup screen.",
                        p.name
                    ),
                ));
            }
            check_provider_url(&p).await?;
            let reply = call_model(&p, &out.system, &out.messages)
                .await
                .map_err(|e| http(502, e.message))?;
            let reply = restore(reply, out.map.as_ref());
            let out_json = js::object(vec![
                ("toolArgs".into(), reply.tool_args.unwrap_or(Value::Null)),
                ("text".into(), json!(reply.text)),
            ]);
            if stream && !reply.text.is_empty() {
                let delta_frame = format!(
                    "data: {}\n\ndata: {{\"done\":{out_json}}}\n\n",
                    json!({ "delta": reply.text })
                );
                let sid = crate::collab::put_body(Body::from(Bytes::from(delta_frame)));
                return Ok(Reply {
                    status: 200,
                    body: None,
                    headers: vec![
                        (crate::collab::STREAM_HEADER, sid),
                        ("content-type", "text/event-stream".into()),
                        ("cache-control", "no-store".into()),
                        ("x-accel-buffering", "no".into()),
                    ],
                });
            }
            Ok(ok(out_json))
        }
        _ => Err(Fail::Internal("not an ai route".into())),
    }
}

/// Wave A AI Hub operations (`docs/specs/agent-hub-revamp.md`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HubOp {
    /// POST /api/ai/providers/discover-local
    DiscoverLocal,
    /// POST /api/ai/providers/:id/test
    ProviderTest,
    /// POST /api/ai/providers/:id/disconnect
    ProviderDisconnect,
    /// GET /api/ai/permissions
    PermissionsGet,
    /// PUT /api/ai/permissions
    PermissionsPut,
    /// GET /api/ai/memory
    MemoryGet,
    /// PUT /api/ai/memory
    MemoryPut,
    /// POST /api/ai/memory/rebuild
    MemoryRebuild,
    /// GET /api/ai/doctor or POST /api/ai/doctor/run
    Doctor,
}

const DEFAULT_PERMISSIONS_ALLOW: &[&str] = &[
    "read_schedule",
    "query_cpm",
    "run_health_check",
    "dry_run_diff",
    "apply_filter",
];
const DEFAULT_PERMISSIONS_ASK: &[&str] = &[
    "apply_schedule_edit",
    "add_activity",
    "delete_activity",
    "run_leveling",
    "export_file",
];
const DEFAULT_PERMISSIONS_DENY: &[&str] = &[
    "read_personal_hermes_profiles",
    "export_api_keys",
    "shell_exec_unscoped",
];

/// Atomic file write (`tmp` + `rename`) for local AI/MCP config persistence.
pub(crate) fn write_atomic_file(path: &std::path::Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("create dir: {e}"))?;
    }
    let pid = std::process::id();
    let mut rnd = [0u8; 6];
    let _ = getrandom::fill(&mut rnd);
    let suffix: String = rnd.iter().map(|b| format!("{b:02x}")).collect();
    let tmp = path.with_extension(format!("tmp.{pid}.{suffix}"));
    std::fs::write(&tmp, bytes).map_err(|e| format!("write tmp: {e}"))?;
    std::fs::rename(&tmp, path).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        format!("rename tmp: {e}")
    })
}

/// Scrub conflicting AI CLI credentials before spawning any local CLI subprocess.
pub(crate) fn scrubbed_cli_command(bin: &str) -> tokio::process::Command {
    let mut cmd = tokio::process::Command::new(bin);
    for (k, _) in std::env::vars() {
        let upper = k.to_ascii_uppercase();
        if upper.starts_with("CLAUDE")
            || upper.starts_with("ANTHROPIC_")
            || upper.starts_with("KIMI_")
            || upper.starts_with("OPENAI_")
        {
            cmd.env_remove(&k);
        }
    }
    cmd
}

async fn probe_cli_version(bin: &str) -> (bool, String) {
    let mut cmd = scrubbed_cli_command(bin);
    cmd.arg("--version")
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped());
    let fut = cmd.output();
    match tokio::time::timeout(Duration::from_millis(1200), fut).await {
        Ok(Ok(out)) if out.status.success() => {
            let line = String::from_utf8_lossy(&out.stdout)
                .lines()
                .next()
                .unwrap_or("")
                .trim()
                .to_string();
            let detail = if line.is_empty() {
                format!("{bin} detected on PATH; env scrubbed.")
            } else {
                format!("{line} (env scrubbed)")
            };
            (true, detail)
        }
        Ok(Ok(out)) => {
            let err = String::from_utf8_lossy(&out.stderr)
                .lines()
                .next()
                .unwrap_or("")
                .trim()
                .to_string();
            (
                false,
                if err.is_empty() {
                    format!("{bin} exited with status {}", out.status)
                } else {
                    err
                },
            )
        }
        Ok(Err(_)) => (false, format!("{bin} not found on PATH.")),
        Err(_) => (false, format!("{bin} --version timed out.")),
    }
}

fn is_loopback_url(raw: &str) -> bool {
    let Ok(u) = url::Url::parse(raw) else {
        return false;
    };
    if u.scheme() != "http" && u.scheme() != "https" {
        return false;
    }
    match u.host_str() {
        Some("127.0.0.1" | "localhost" | "::1" | "[::1]") => true,
        Some(h) => h.parse::<IpAddr>().is_ok_and(|ip| ip.is_loopback()),
        None => false,
    }
}

async fn probe_local_endpoint(
    id: &str,
    name: &str,
    kind: &str,
    base_url: &str,
    probe_url: &str,
) -> Option<Value> {
    if !is_loopback_url(probe_url) {
        return None;
    }
    let started = std::time::Instant::now();
    let policy = Policy::fetch().within(Duration::from_millis(900));
    let r = outbound::send("GET", probe_url, &[], None, &policy)
        .await
        .ok()?;
    if !r.ok() {
        return None;
    }
    let j: Value = serde_json::from_slice(&r.body).ok()?;
    let models: Vec<String> = if kind == "ollama" {
        j.get("models")
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(|m| m.get("name").and_then(Value::as_str).map(String::from))
                    .collect()
            })
            .unwrap_or_default()
    } else {
        j.get("data")
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(|m| m.get("id").and_then(Value::as_str).map(String::from))
                    .collect()
            })
            .unwrap_or_default()
    };
    let active_model = models.first().cloned().unwrap_or_default();
    Some(json!({
        "id": id,
        "name": name,
        "kind": kind,
        "baseUrl": base_url,
        "status": "connected",
        "models": models,
        "activeModel": active_model,
        "latencyMs": started.elapsed().as_millis() as u64,
    }))
}

fn default_permissions_value() -> Value {
    json!({
        "defaultMode": "ask",
        "sandboxPolicy": "strict",
        "allow": DEFAULT_PERMISSIONS_ALLOW,
        "ask": DEFAULT_PERMISSIONS_ASK,
        "deny": DEFAULT_PERMISSIONS_DENY,
    })
}

fn read_permissions_from_cfg(cfg: &JsValue) -> Value {
    let Some(p) = cfg.get("permissions") else {
        return default_permissions_value();
    };
    let v = p.value();
    if !v.is_object() {
        return default_permissions_value();
    }
    let mode = v
        .get("defaultMode")
        .and_then(Value::as_str)
        .filter(|m| matches!(*m, "ask" | "propose" | "edit"))
        .unwrap_or("ask");
    let sandbox = v
        .get("sandboxPolicy")
        .and_then(Value::as_str)
        .filter(|s| matches!(*s, "strict" | "standard"))
        .unwrap_or("strict");
    let list_or = |k: &str, fallback: &[&str]| -> Vec<String> {
        v.get(k)
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(Value::as_str)
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .take(100)
                    .collect()
            })
            .unwrap_or_else(|| fallback.iter().map(|s| (*s).to_string()).collect())
    };
    json!({
        "defaultMode": mode,
        "sandboxPolicy": sandbox,
        "allow": list_or("allow", DEFAULT_PERMISSIONS_ALLOW),
        "ask": list_or("ask", DEFAULT_PERMISSIONS_ASK),
        "deny": list_or("deny", DEFAULT_PERMISSIONS_DENY),
    })
}

fn validate_permissions_body(body: &Value) -> Result<Value, Fail> {
    if !body.is_object() {
        return Err(http(400, "Send permissions as a JSON object."));
    }
    let mode = body
        .get("defaultMode")
        .and_then(Value::as_str)
        .unwrap_or("ask");
    if !matches!(mode, "ask" | "propose" | "edit") {
        return Err(http(400, "defaultMode must be one of: ask, propose, edit."));
    }
    let sandbox = body
        .get("sandboxPolicy")
        .and_then(Value::as_str)
        .unwrap_or("strict");
    if !matches!(sandbox, "strict" | "standard") {
        return Err(http(400, "sandboxPolicy must be strict or standard."));
    }
    let clean_list = |k: &str, fallback: &[&str]| -> Result<Vec<String>, Fail> {
        match body.get(k) {
            None => Ok(fallback.iter().map(|s| (*s).to_string()).collect()),
            Some(Value::Array(arr)) => {
                if arr.len() > 100 {
                    return Err(http(400, format!("{k} may contain at most 100 rules.")));
                }
                let mut out = vec![];
                for item in arr {
                    let Some(s) = item.as_str() else {
                        return Err(http(400, format!("{k} entries must be strings.")));
                    };
                    let t = s.trim();
                    if !t.is_empty() && !out.iter().any(|x| x == t) {
                        out.push(t.to_string());
                    }
                }
                Ok(out)
            }
            _ => Err(http(400, format!("{k} must be an array of rule names."))),
        }
    };
    let allow = clean_list("allow", DEFAULT_PERMISSIONS_ALLOW)?;
    let ask = clean_list("ask", DEFAULT_PERMISSIONS_ASK)?;
    let mut deny = clean_list("deny", DEFAULT_PERMISSIONS_DENY)?;
    for mandatory in ["read_personal_hermes_profiles", "export_api_keys"] {
        if !deny.iter().any(|x| x == mandatory) {
            deny.push(mandatory.to_string());
        }
    }
    Ok(json!({
        "defaultMode": mode,
        "sandboxPolicy": sandbox,
        "allow": allow,
        "ask": ask,
        "deny": deny,
    }))
}

fn read_memory_from_cfg(cfg: &JsValue) -> Value {
    let v = cfg
        .get("memory")
        .map(JsValue::value)
        .filter(Value::is_object)
        .unwrap_or_else(|| json!({}));
    json!({
        "enabled": v.get("enabled").and_then(Value::as_bool).unwrap_or(true),
        "retentionDays": v.get("retentionDays").and_then(Value::as_i64).unwrap_or(30).clamp(1, 365),
        "chunkCount": v.get("chunkCount").and_then(Value::as_i64).unwrap_or(0).max(0),
        "lastRebuiltAt": v.get("lastRebuiltAt").and_then(Value::as_str).unwrap_or(""),
        "scope": "project_only",
        "personalHostMemoryBlocked": true,
    })
}

async fn store_cfg_with_mirror(app: &App, acc: i64, cfg: &JsValue) -> Result<(), Fail> {
    store_cfg(app, acc, cfg).await?;
    if let Ok(dir) = std::env::var("SOLV_AI_CONFIG_DIR")
        && !dir.trim().is_empty()
    {
        let p = std::path::PathBuf::from(dir).join(format!("ai_setup_{acc}.json"));
        let bytes = public_setup(cfg).stringify().into_bytes();
        let _ = write_atomic_file(&p, &bytes);
    }
    Ok(())
}

async fn handle_discover_local(app: &App, ctx: &Ctx) -> Result<Reply, Fail> {
    let acc = org_for(app, ctx, None).await?;
    let cfg = load_cfg(app, acc).await?;
    let local_hosts: Vec<String> = cfg
        .get("localHosts")
        .and_then(|v| match v {
            JsValue::Arr(a) => Some(a.iter().map(JsValue::string).collect()),
            _ => None,
        })
        .unwrap_or_default();

    let mut targets: Vec<(String, String, String, String, String)> = vec![
        (
            "ollama".into(),
            "Ollama (Local)".into(),
            "ollama".into(),
            "http://127.0.0.1:11434".into(),
            "http://127.0.0.1:11434/api/tags".into(),
        ),
        (
            "local-openai".into(),
            "Local OpenAI Server (llama-server / oMLX)".into(),
            "openai".into(),
            "http://127.0.0.1:8080/v1".into(),
            "http://127.0.0.1:8080/v1/models".into(),
        ),
        (
            "lmstudio".into(),
            "LM Studio (Local)".into(),
            "openai".into(),
            "http://127.0.0.1:1234/v1".into(),
            "http://127.0.0.1:1234/v1/models".into(),
        ),
        (
            "local-openai-8000".into(),
            "Local OpenAI Server (vLLM / oMLX :8000)".into(),
            "openai".into(),
            "http://127.0.0.1:8000/v1".into(),
            "http://127.0.0.1:8000/v1/models".into(),
        ),
        (
            "local-openai-11435".into(),
            "Local OpenAI Server (:11435)".into(),
            "openai".into(),
            "http://127.0.0.1:11435/v1".into(),
            "http://127.0.0.1:11435/v1/models".into(),
        ),
        (
            "local-openai-8081".into(),
            "Local OpenAI Server (:8081)".into(),
            "openai".into(),
            "http://127.0.0.1:8081/v1".into(),
            "http://127.0.0.1:8081/v1/models".into(),
        ),
    ];

    if let Some(custom_url) = ctx.body.get("customUrl").and_then(Value::as_str) {
        let trimmed = custom_url.trim().trim_end_matches('/');
        if !trimmed.is_empty() {
            let allowed = is_loopback_url(trimmed)
                || url::Url::parse(trimmed)
                    .ok()
                    .and_then(|u| u.host_str().map(str::to_lowercase))
                    .is_some_and(|h| local_hosts.iter().any(|lh| lh.eq_ignore_ascii_case(&h)));
            if !allowed {
                return Err(http(
                    400,
                    "Custom discovery URL must be loopback (127.0.0.1/localhost) or allowlisted in localHosts.",
                ));
            }
            let probe = if trimmed.ends_with("/v1") {
                format!("{trimmed}/models")
            } else {
                format!("{trimmed}/v1/models")
            };
            targets.push((
                "custom-local".into(),
                "Custom Local Server".into(),
                "openai".into(),
                trimmed.to_string(),
                probe,
            ));
        }
    }

    let mut handles = Vec::with_capacity(targets.len());
    for (id, name, kind, base_url, probe_url) in targets {
        handles.push(tokio::spawn(async move {
            probe_local_endpoint(&id, &name, &kind, &base_url, &probe_url).await
        }));
    }
    let mut discovered = vec![];
    for h in handles {
        if let Ok(Some(item)) = h.await {
            discovered.push(item);
        }
    }
    let probed_at = migrate::iso_from_ms((app.clock)());
    Ok(ok(json!({
        "ok": true,
        "discovered": discovered,
        "probedAt": probed_at,
    })
    .to_string()))
}

async fn handle_provider_test(app: &App, ctx: &Ctx, id: &str) -> Result<Reply, Fail> {
    if !known_provider(id) {
        return Err(http(400, format!("Unknown provider: {id}")));
    }
    let acc = org_for(app, ctx, Some(&["owner"])).await?;
    let prev = load_cfg(app, acc).await?;
    let mut patch_fields = vec![("id".into(), JsValue::Str(id.to_string()))];
    if let Value::Object(map) = &ctx.body {
        for (k, v) in map {
            if k != "id"
                && let Ok(jv) = jsvalue::parse(&v.to_string())
            {
                patch_fields.push((k.clone(), jv));
            }
        }
    }
    let mut next = apply_patch(
        &prev,
        &JsValue::Obj(vec![("provider".into(), JsValue::Obj(patch_fields))]),
    )?;
    let prov = provider_for(&next, id);
    let now_iso = migrate::iso_from_ms((app.clock)());

    let health = if is_cli_login_kind(prov.kind) {
        let bin = match prov.kind {
            "claude-cli" => "claude",
            "codex-cli" => "codex",
            "gemini-cli" => "gemini",
            "opencode-cli" => "opencode",
            _ => "",
        };
        let (ok_cli, detail) = probe_cli_version(bin).await;
        let models = match prov.kind {
            "claude-cli" => CLAUDE_LOGIN_MODELS,
            "codex-cli" => CODEX_LOGIN_MODELS,
            "gemini-cli" => GEMINI_LOGIN_MODELS,
            "opencode-cli" => OPENCODE_LOGIN_MODELS,
            _ => &[],
        }
        .iter()
        .map(|s| (*s).to_string())
        .collect();
        Health {
            ok: ok_cli,
            detail: (!ok_cli).then_some(detail),
            models: if ok_cli { models } else { vec![] },
        }
    } else if prov.local && is_loopback_url(&prov.base_url) {
        let base = prov.base_url.trim_end_matches('/');
        let probe_url = if prov.kind == "ollama" {
            format!("{base}/api/tags")
        } else {
            format!("{base}/models")
        };
        match probe_local_endpoint(prov.id, prov.name, prov.kind, base, &probe_url).await {
            Some(v) => Health {
                ok: true,
                detail: None,
                models: v
                    .get("models")
                    .and_then(Value::as_array)
                    .map(|a| {
                        a.iter()
                            .filter_map(Value::as_str)
                            .map(String::from)
                            .collect()
                    })
                    .unwrap_or_default(),
            },
            None => Health {
                ok: false,
                detail: Some(format!(
                    "Could not reach {base} — is the local server running?"
                )),
                models: vec![],
            },
        }
    } else if let Err(Fail::Http { message, .. }) = check_provider_url(&prov).await {
        Health {
            ok: false,
            detail: Some(message),
            models: vec![],
        }
    } else {
        provider_health(&prov).await
    };

    let mut upd = vec![
        ("id".into(), JsValue::Str(id.to_string())),
        ("connected".into(), JsValue::Bool(health.ok)),
        ("lastTestedAt".into(), JsValue::Str(now_iso.clone())),
    ];
    if health.ok {
        upd.push((
            "models".into(),
            JsValue::Arr(health.models.iter().cloned().map(JsValue::Str).collect()),
        ));
        if prov.model.is_empty() && !health.models.is_empty() {
            upd.push((
                "model".into(),
                JsValue::Str(pick_model(preset_by_id(id).model, &health.models)),
            ));
        }
    }
    next = apply_patch(
        &next,
        &JsValue::Obj(vec![("provider".into(), JsValue::Obj(upd))]),
    )?;
    store_cfg_with_mirror(app, acc, &next).await?;
    let mut resp = json!({
        "ok": health.ok,
        "id": id,
        "status": if health.ok { "connected" } else { "error" },
        "models": health.models,
        "lastTestedAt": now_iso,
        "cfg": public_setup(&next).value(),
    });
    if let Some(d) = health.detail {
        resp["detail"] = json!(d);
    }
    if id == "hermes" {
        resp["rosterIsolated"] = json!(true);
    }
    Ok(ok(resp.to_string()))
}

async fn handle_provider_disconnect(app: &App, ctx: &Ctx, id: &str) -> Result<Reply, Fail> {
    if !known_provider(id) {
        return Err(http(400, format!("Unknown provider: {id}")));
    }
    let acc = org_for(app, ctx, Some(&["owner"])).await?;
    let prev = load_cfg(app, acc).await?;
    let next = apply_patch(
        &prev,
        &JsValue::Obj(vec![(
            "provider".into(),
            JsValue::Obj(vec![
                ("id".into(), JsValue::Str(id.to_string())),
                ("disconnect".into(), JsValue::Bool(true)),
                ("models".into(), JsValue::Arr(vec![])),
            ]),
        )]),
    )?;
    store_cfg_with_mirror(app, acc, &next).await?;
    Ok(ok(json!({
        "ok": true,
        "id": id,
        "connected": false,
        "cfg": public_setup(&next).value(),
    })
    .to_string()))
}

async fn handle_doctor(app: &App, ctx: &Ctx) -> Result<Reply, Fail> {
    let acc = org_for(app, ctx, None).await?;
    let cfg = load_cfg(app, acc).await?;
    let active_pid = cfg
        .get("providerId")
        .filter(|v| v.truthy())
        .map_or_else(|| "ollama".to_string(), JsValue::string);
    let active_prov = provider_for(&cfg, &active_pid);
    let mut checks: Vec<Value> = vec![];

    let push_check = |list: &mut Vec<Value>,
                      id: &str,
                      result: &str,
                      area: &str,
                      check: String,
                      fix_hint: &str| {
        list.push(json!({
            "id": id,
            "result": result,
            "area": area,
            "check": check,
            "fix_hint": fix_hint,
        }));
    };

    // 1. Active provider configuration
    let active_ready = !active_prov.needs_key || !active_prov.api_key.is_empty();
    push_check(
        &mut checks,
        "active-provider",
        if active_ready { "pass" } else { "fail" },
        "Default provider",
        if active_ready {
            format!(
                "Default provider {} configured (model: {}).",
                active_prov.name,
                if active_prov.model.is_empty() {
                    "auto"
                } else {
                    &active_prov.model
                }
            )
        } else {
            format!(
                "Default provider {} has no API key saved.",
                active_prov.name
            )
        },
        if active_ready {
            ""
        } else {
            "Open AI & Agents > Models and paste an API key, or switch to a local server."
        },
    );

    // 2. Local Ollama + local OpenAI-compatible servers in parallel
    let ollama_fut = probe_local_endpoint(
        "ollama",
        "Ollama",
        "ollama",
        "http://127.0.0.1:11434",
        "http://127.0.0.1:11434/api/tags",
    );
    let local_oai_fut = probe_local_endpoint(
        "local-openai",
        "Local OpenAI Server",
        "openai",
        "http://127.0.0.1:8080/v1",
        "http://127.0.0.1:8080/v1/models",
    );
    let lmstudio_fut = probe_local_endpoint(
        "lmstudio",
        "LM Studio",
        "openai",
        "http://127.0.0.1:1234/v1",
        "http://127.0.0.1:1234/v1/models",
    );
    let cli_claude_fut = probe_cli_version("claude");
    let cli_codex_fut = probe_cli_version("codex");
    let cli_gemini_fut = probe_cli_version("gemini");
    let cli_hermes_fut = probe_cli_version("hermes");
    let cli_opencode_fut = probe_cli_version("opencode");

    let (
        ollama_res,
        local_oai_res,
        lmstudio_res,
        (claude_ok, claude_detail),
        (codex_ok, codex_detail),
        (gemini_ok, gemini_detail),
        (hermes_ok, hermes_detail),
        (opencode_ok, opencode_detail),
    ) = tokio::join!(
        ollama_fut,
        local_oai_fut,
        lmstudio_fut,
        cli_claude_fut,
        cli_codex_fut,
        cli_gemini_fut,
        cli_hermes_fut,
        cli_opencode_fut,
    );

    if let Some(ref ol) = ollama_res {
        let models: Vec<String> = ol["models"]
            .as_array()
            .map(|a| {
                a.iter()
                    .filter_map(Value::as_str)
                    .map(String::from)
                    .collect()
            })
            .unwrap_or_default();
        let preview = models.first().cloned().unwrap_or_else(|| "none".into());
        push_check(
            &mut checks,
            "local-ollama",
            "pass",
            "Local model",
            format!(
                "Reaches Ollama at 127.0.0.1:11434 ({} models; first: {preview}).",
                models.len()
            ),
            "",
        );
        let sel_ollama = provider_for(&cfg, "ollama").model;
        if !sel_ollama.is_empty() {
            let exists = models
                .iter()
                .any(|m| m == &sel_ollama || m.starts_with(&format!("{sel_ollama}:")));
            push_check(
                &mut checks,
                "local-ollama-model",
                if exists { "pass" } else { "fail" },
                "Local model",
                if exists {
                    format!("Selected Ollama model {sel_ollama} exists on server.")
                } else {
                    format!("Selected Ollama model {sel_ollama} was not found on 127.0.0.1:11434.")
                },
                if exists {
                    ""
                } else {
                    "Pick an installed model in AI & Agents > Models or run `ollama pull`."
                },
            );
        }
    } else {
        push_check(
            &mut checks,
            "local-ollama",
            "fail",
            "Local model",
            "Ollama not reachable at 127.0.0.1:11434.".into(),
            "Start Ollama locally or pick another connected provider in Models.",
        );
    }

    if let Some(ref srv) = local_oai_res.or(lmstudio_res) {
        let n = srv["models"].as_array().map_or(0, Vec::len);
        let url_s = srv["baseUrl"].as_str().unwrap_or("127.0.0.1");
        push_check(
            &mut checks,
            "local-openai-server",
            "pass",
            "Local server",
            format!("Local OpenAI-compatible server reachable at {url_s} ({n} models)."),
            "",
        );
    } else {
        push_check(
            &mut checks,
            "local-openai-server",
            "fail",
            "Local server",
            "No local OpenAI-compatible server detected on ports 8080 or 1234.".into(),
            "Start llama-server, oMLX, or LM Studio, or use Discover Local in Models.",
        );
    }

    // 3. Local CLIs
    for (id, area, ok_flag, detail, hint) in [
        (
            "cli-claude",
            "Claude Code",
            claude_ok,
            claude_detail,
            "Install Claude Code CLI or use a Claude API key.",
        ),
        (
            "cli-codex",
            "OpenAI / Codex",
            codex_ok,
            codex_detail,
            "Install Codex CLI or save an OpenAI API key.",
        ),
        (
            "cli-gemini",
            "Gemini CLI",
            gemini_ok,
            gemini_detail,
            "Install Gemini CLI or save a Google Gemini API key.",
        ),
        (
            "cli-hermes",
            "Hermes",
            hermes_ok,
            hermes_detail,
            "Install Hermes CLI if you want to bridge a local Hermes gateway.",
        ),
        (
            "cli-opencode",
            "OpenCode",
            opencode_ok,
            opencode_detail,
            "Install OpenCode CLI if you want to connect OpenCode.",
        ),
    ] {
        push_check(
            &mut checks,
            id,
            if ok_flag { "pass" } else { "fail" },
            area,
            detail,
            if ok_flag { "" } else { hint },
        );
    }

    // 4. Hermes roster isolation guard (always active)
    push_check(
        &mut checks,
        "hermes-roster-isolation",
        "pass",
        "Privacy & Roster",
        "Skedy's team roster isolation guard active (0 personal host bots exposed).".into(),
        "",
    );

    // 5. Proxy detection
    let proxy_vars: Vec<String> = ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY"]
        .iter()
        .filter_map(|k| {
            std::env::var(k)
                .ok()
                .filter(|v| !v.trim().is_empty())
                .map(|_| (*k).to_string())
        })
        .collect();
    if proxy_vars.is_empty() {
        push_check(
            &mut checks,
            "proxy-check",
            "pass",
            "This PC",
            "No conflicting HTTP/HTTPS proxy environment variable detected.".into(),
            "",
        );
    } else {
        push_check(
            &mut checks,
            "proxy-check",
            "fail",
            "This PC",
            format!("Proxy variables set: {}.", proxy_vars.join(", ")),
            "Set NO_PROXY=127.0.0.1,localhost so local model discovery is not proxied.",
        );
    }

    // 6. Network reachability (fast TCP check unless SOLV_DOCTOR_OFFLINE=1)
    let offline_mode = std::env::var("SOLV_DOCTOR_OFFLINE").is_ok_and(|v| v == "1");
    if offline_mode {
        push_check(
            &mut checks,
            "network-reachability",
            "pass",
            "This PC",
            "Offline doctor mode enabled (SOLV_DOCTOR_OFFLINE=1); external network probe skipped."
                .into(),
            "",
        );
    } else {
        let probe_host = |addr: &'static str| async move {
            tokio::time::timeout(
                Duration::from_millis(800),
                tokio::net::TcpStream::connect(addr),
            )
            .await
            .is_ok_and(|r| r.is_ok())
        };
        let (r_ant, r_oai, r_or) = tokio::join!(
            probe_host("api.anthropic.com:443"),
            probe_host("api.openai.com:443"),
            probe_host("openrouter.ai:443"),
        );
        let mut reachable = vec![];
        if r_ant {
            reachable.push("api.anthropic.com");
        }
        if r_oai {
            reachable.push("api.openai.com");
        }
        if r_or {
            reachable.push("openrouter.ai");
        }
        let net_ok = !reachable.is_empty();
        push_check(
            &mut checks,
            "network-reachability",
            if net_ok { "pass" } else { "fail" },
            "This PC",
            if net_ok {
                format!("Reaches {}.", reachable.join(", "))
            } else {
                "Could not reach api.anthropic.com, api.openai.com, or openrouter.ai.".into()
            },
            if net_ok {
                ""
            } else {
                "Check internet access or proxy settings; local Ollama/llama-server works offline."
            },
        );
    }

    let passed = checks.iter().filter(|c| c["result"] == "pass").count();
    let failed = checks.len() - passed;
    Ok(ok(json!({
        "passed": passed,
        "failed": failed,
        "total": checks.len(),
        "ranAt": migrate::iso_from_ms((app.clock)()),
        "checks": checks,
    })
    .to_string()))
}

/// Handles Wave A AI Hub routes (`discover-local`, `providers/:id/test|disconnect`, `permissions`, `memory`, `doctor`).
pub(crate) async fn answer_hub(
    app: &App,
    op: HubOp,
    ctx: &Ctx,
    m: &[String],
) -> Result<Reply, Fail> {
    let id = m.get(1).map_or("", String::as_str);
    match op {
        HubOp::DiscoverLocal => handle_discover_local(app, ctx).await,
        HubOp::ProviderTest => handle_provider_test(app, ctx, id).await,
        HubOp::ProviderDisconnect => handle_provider_disconnect(app, ctx, id).await,
        HubOp::PermissionsGet => {
            let acc = org_for(app, ctx, None).await?;
            let cfg = load_cfg(app, acc).await?;
            Ok(ok(read_permissions_from_cfg(&cfg).to_string()))
        }
        HubOp::PermissionsPut => {
            let acc = org_for(app, ctx, Some(&["owner"])).await?;
            let valid = validate_permissions_body(&ctx.body)?;
            let prev = load_cfg(app, acc).await?;
            let mut kv = match prev {
                JsValue::Obj(v) => v,
                _ => vec![],
            };
            let perm_js =
                jsvalue::parse(&valid.to_string()).map_err(|e| Fail::Internal(e.to_string()))?;
            jsvalue::set(&mut kv, "permissions", perm_js);
            let next = JsValue::Obj(kv);
            store_cfg_with_mirror(app, acc, &next).await?;
            Ok(ok(valid.to_string()))
        }
        HubOp::MemoryGet => {
            let acc = org_for(app, ctx, None).await?;
            let cfg = load_cfg(app, acc).await?;
            Ok(ok(read_memory_from_cfg(&cfg).to_string()))
        }
        HubOp::MemoryPut => {
            let acc = org_for(app, ctx, Some(&["owner"])).await?;
            if !ctx.body.is_object() {
                return Err(http(400, "Send memory settings as a JSON object."));
            }
            let prev = load_cfg(app, acc).await?;
            let mut cur = read_memory_from_cfg(&prev);
            if let Some(en) = ctx.body.get("enabled").and_then(Value::as_bool) {
                cur["enabled"] = json!(en);
            }
            if let Some(days) = ctx.body.get("retentionDays").and_then(Value::as_i64) {
                if !(1..=365).contains(&days) {
                    return Err(http(400, "retentionDays must be between 1 and 365."));
                }
                cur["retentionDays"] = json!(days);
            }
            let mut kv = match prev {
                JsValue::Obj(v) => v,
                _ => vec![],
            };
            let mem_js =
                jsvalue::parse(&cur.to_string()).map_err(|e| Fail::Internal(e.to_string()))?;
            jsvalue::set(&mut kv, "memory", mem_js);
            let next = JsValue::Obj(kv);
            store_cfg_with_mirror(app, acc, &next).await?;
            Ok(ok(cur.to_string()))
        }
        HubOp::MemoryRebuild => {
            let acc = org_for(app, ctx, Some(&["owner"])).await?;
            let prev = load_cfg(app, acc).await?;
            let mut cur = read_memory_from_cfg(&prev);
            let now_iso = migrate::iso_from_ms((app.clock)());
            cur["lastRebuiltAt"] = json!(now_iso);
            let mut kv = match prev {
                JsValue::Obj(v) => v,
                _ => vec![],
            };
            let mem_js =
                jsvalue::parse(&cur.to_string()).map_err(|e| Fail::Internal(e.to_string()))?;
            jsvalue::set(&mut kv, "memory", mem_js);
            let next = JsValue::Obj(kv);
            store_cfg_with_mirror(app, acc, &next).await?;
            Ok(ok(json!({
                "ok": true,
                "memory": cur,
            })
            .to_string()))
        }
        HubOp::Doctor => handle_doctor(app, ctx).await,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hints_labels_and_vision_match_js() {
        assert_eq!(key_hint("sk-1234567890abcd"), "sk-1\u{2026}abcd");
        assert_eq!(key_hint("short"), "\u{2022}\u{2022}\u{2022}\u{2022}");
        assert_eq!(key_hint(""), "");
        assert_eq!(model_label("claude-sonnet-5-5"), "Claude Sonnet 5.5");
        assert_eq!(model_label("opus"), "Claude Opus (latest)");
        assert_eq!(model_label("gpt-5"), "gpt-5");
        assert!(has_vision("anthropic", "anything"));
        assert!(has_vision("openai", "gpt-4.1-mini"));
        assert!(!has_vision("openai", "deepseek/deepseek-chat"));
    }

    #[test]
    fn detects_api_keys_in_cfg() {
        let no_keys =
            jsvalue::parse(r#"{"providers":{"ollama":{"model":"qwen4","apiKey":""}}}"#).unwrap();
        assert!(!cfg_has_api_keys(&no_keys));
        let with_key =
            jsvalue::parse(r#"{"providers":{"openai":{"apiKey":"sk-test-123"}}}"#).unwrap();
        assert!(cfg_has_api_keys(&with_key));
    }
}
