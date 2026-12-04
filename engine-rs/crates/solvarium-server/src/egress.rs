//! AI egress controls, ported from Clausarium (provider allow-list + free-model block b3f313fb / 55805430, OpenRouter zero data
//! retention 1148cff3, AI access by person 6598775e, cloud redaction ee801f06 / 261aa6a6). Pure rules only: `routes/ai.rs` calls
//! them before any text leaves for a model. The Node twin is `server/egress.mjs`; both are tested against
//! `app/scripts/egress-cases.json`, so they cannot drift.
//! A local model (a CLI login, or a base URL on this machine's loopback) is exempt from the gate and from redaction: nothing leaves.

use regex::Regex;
use serde_json::{Map, Value, json};
use std::collections::{BTreeMap, HashMap};
use std::sync::OnceLock;

const MSG_FREE: &str = "The free model '{model}' may not receive project text: free tiers may keep or train on it. Pick a paid model, or an owner turns off the free-model block on the Model setup screen.";
const MSG_NOT_ALLOWED: &str = "The provider '{provider}' is not on this organisation's approved AI providers. An owner adds it on the Model setup screen.";
/// 422 text of an empty allow-list.
pub const MSG_EMPTY_ALLOW_LIST: &str = "The approved AI providers cannot be an empty list: remove the list to allow every provider, or name at least one.";
/// 403 text for a role that may not use AI chat.
pub const MSG_ROLE_DENIED: &str =
    "Your role cannot use AI chat. Ask an owner to make you an editor.";

/// Roles that may call AI chat (owner default: a viewer or an approver reads, it does not ask the model).
pub const AI_CHAT_ROLES: &[&str] = &["owner", "editor"];

/// May this member role call AI chat?
pub fn ai_chat_allowed(role: &str) -> bool {
    AI_CHAT_ROLES.contains(&role)
}

const CLI_KINDS: &[&str] = &["claude-cli", "codex-cli", "gemini-cli", "opencode-cli"];

/// What to mask before text goes to a cloud model.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Redact {
    pub email: bool,
    pub phone: bool,
    pub amounts: bool,
    pub terms: Vec<String>,
}

/// The `egress` of a model setup.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Policy {
    /// None = every provider; Some(list) = only those (an empty stored list refuses every cloud provider)
    pub allowed_providers: Option<Vec<String>>,
    pub block_free_models: bool,
    pub redact: Redact,
}

impl Policy {
    /// The JSON shape `server/egress.mjs` stores and shows (`allowedProviders`, `blockFreeModels`, `redact`).
    pub fn to_json(&self) -> Value {
        json!({
            "allowedProviders": self.allowed_providers,
            "blockFreeModels": self.block_free_models,
            "redact": {
                "email": self.redact.email,
                "phone": self.redact.phone,
                "amounts": self.redact.amounts,
                "terms": self.redact.terms,
            },
        })
    }
}

fn bool_or(v: Option<&Value>, d: bool) -> bool {
    v.and_then(Value::as_bool).unwrap_or(d)
}

fn strings(v: &[Value]) -> Vec<String> {
    v.iter()
        .filter_map(Value::as_str)
        .map(String::from)
        .collect()
}

/// `policyOf(raw)`: the stored `egress` with its defaults (every provider, free models blocked, e-mail and phones masked, amounts not).
pub fn policy_of(raw: Option<&Value>) -> Policy {
    let r = raw.and_then(Value::as_object);
    let red = r.and_then(|o| o.get("redact")).and_then(Value::as_object);
    Policy {
        allowed_providers: r
            .and_then(|o| o.get("allowedProviders"))
            .and_then(Value::as_array)
            .map(|a| strings(a)),
        block_free_models: bool_or(r.and_then(|o| o.get("blockFreeModels")), true),
        redact: Redact {
            email: bool_or(red.and_then(|o| o.get("email")), true),
            phone: bool_or(red.and_then(|o| o.get("phone")), true),
            amounts: bool_or(red.and_then(|o| o.get("amounts")), false),
            terms: red
                .and_then(|o| o.get("terms"))
                .and_then(Value::as_array)
                .map(|a| strings(a))
                .unwrap_or_default(),
        },
    }
}

/// A free-tier model id: ends in ":free", or holds "-free" / "free-tier".
pub fn is_free_model(model: &str) -> bool {
    let m = model.trim().to_lowercase();
    m.ends_with(":free") || m.contains("-free") || m.contains("free-tier")
}

/// The host of a URL, lower case, no port, no brackets, no user part ("" when it is not scheme://host).
pub fn host_of(url: &str) -> String {
    let s = url.trim();
    static SCHEME: OnceLock<Option<Regex>> = OnceLock::new();
    let Some(m) = SCHEME
        .get_or_init(|| Regex::new(r"(?i)^[a-z][a-z0-9+.\-]*://").ok())
        .as_ref()
        .and_then(|re| re.find(s))
    else {
        return String::new();
    };
    let mut rest = &s[m.end()..];
    if let Some(end) = rest.find(['/', '?', '#', '\\']) {
        rest = &rest[..end];
    }
    if let Some(at) = rest.rfind('@') {
        rest = &rest[at + 1..];
    }
    let host = if let Some(inner) = rest.strip_prefix('[') {
        match inner.find(']') {
            Some(close) if close > 0 => &inner[..close],
            _ => "",
        }
    } else {
        rest.split(':').next().unwrap_or("")
    };
    let h = host.to_lowercase();
    h.strip_suffix('.').map(String::from).unwrap_or(h)
}

fn loopback_host(h: &str) -> bool {
    if h == "localhost" || h.ends_with(".localhost") || h == "::1" {
        return true;
    }
    let parts: Vec<&str> = h.split('.').collect();
    parts.len() == 4
        && parts.iter().all(|p| {
            (1..=3).contains(&p.len())
                && p.bytes().all(|b| b.is_ascii_digit())
                && p.parse::<u16>().is_ok_and(|n| n <= 255)
        })
        && parts[0] == "127"
}

/// Nothing leaves this machine: a CLI login, or a base URL on loopback. A LAN host is not local (fail closed).
pub fn is_local_provider(kind: &str, base_url: &str) -> bool {
    CLI_KINDS.contains(&kind) || loopback_host(&host_of(base_url))
}

/// A refusal: the HTTP status, the machine code and the text.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Refusal {
    pub status: u16,
    pub code: &'static str,
    pub message: String,
}

/// `gateProvider`: None when text may go to `provider` running `model`, else the 403 refusal. Local is exempt.
pub fn gate_provider(policy: &Policy, provider: &str, model: &str, local: bool) -> Option<Refusal> {
    if local {
        return None;
    }
    if policy.block_free_models && is_free_model(model) {
        return Some(Refusal {
            status: 403,
            code: "free_model_blocked",
            message: MSG_FREE.replace("{model}", model),
        });
    }
    if let Some(list) = &policy.allowed_providers
        && !list.iter().any(|p| p == provider)
    {
        return Some(Refusal {
            status: 403,
            code: "provider_not_allowed",
            message: MSG_NOT_ALLOWED.replace("{provider}", provider),
        });
    }
    None
}

fn bad(code: &'static str, message: impl Into<String>) -> Refusal {
    Refusal {
        status: 400,
        code,
        message: message.into(),
    }
}

/// `normalizePolicyPatch`: an owner's `egress` patch over the current policy. An empty allow-list is 422.
pub fn normalize_policy_patch(
    cur: Option<&Value>,
    patch: &Value,
    is_known: impl Fn(&str) -> bool,
) -> Result<Policy, Refusal> {
    let Some(p) = patch.as_object() else {
        return Err(bad("bad_policy", "egress must be an object."));
    };
    let mut out = policy_of(cur);
    match p.get("allowedProviders") {
        None => {}
        Some(Value::Null) => out.allowed_providers = None,
        Some(v) => {
            let list = v
                .as_array()
                .filter(|a| a.len() <= 50 && a.iter().all(Value::is_string))
                .ok_or_else(|| {
                    bad(
                        "bad_policy",
                        "allowedProviders must be a list of at most 50 provider ids, or null for every provider.",
                    )
                })?;
            let mut ids: Vec<String> = vec![];
            for s in list.iter().filter_map(Value::as_str).map(str::trim) {
                if !s.is_empty() && !ids.iter().any(|x| x == s) {
                    ids.push(s.to_string());
                }
            }
            if ids.is_empty() {
                return Err(Refusal {
                    status: 422,
                    code: "empty_allow_list",
                    message: MSG_EMPTY_ALLOW_LIST.into(),
                });
            }
            if let Some(unknown) = ids.iter().find(|id| !is_known(id)) {
                return Err(bad(
                    "unknown_provider",
                    format!("unknown provider {unknown}"),
                ));
            }
            out.allowed_providers = Some(ids);
        }
    }
    if let Some(v) = p.get("blockFreeModels") {
        out.block_free_models = v
            .as_bool()
            .ok_or_else(|| bad("bad_policy", "blockFreeModels must be true or false."))?;
    }
    if let Some(r) = p.get("redact") {
        let Some(r) = r.as_object() else {
            return Err(bad("bad_policy", "redact must be an object."));
        };
        for (k, slot) in [
            ("email", &mut out.redact.email),
            ("phone", &mut out.redact.phone),
            ("amounts", &mut out.redact.amounts),
        ] {
            if let Some(v) = r.get(k) {
                *slot = v.as_bool().ok_or_else(|| {
                    bad("bad_policy", format!("redact.{k} must be true or false."))
                })?;
            }
        }
        if let Some(t) = r.get("terms") {
            let list = t
                .as_array()
                .filter(|a| a.len() <= 200 && a.iter().all(Value::is_string))
                .ok_or_else(|| {
                    bad(
                        "bad_policy",
                        "redact.terms must be a list of at most 200 words.",
                    )
                })?;
            let mut terms: Vec<String> = vec![];
            for s in list.iter().filter_map(Value::as_str).map(str::trim) {
                let n = s.chars().count();
                if n > 100 {
                    return Err(bad(
                        "bad_policy",
                        "A redact term may be at most 100 characters.",
                    ));
                }
                if n >= 2 && !terms.iter().any(|x| x == s) {
                    terms.push(s.to_string());
                }
            }
            out.redact.terms = terms;
        }
    }
    Ok(out)
}

// ---- redaction: one map per request, tokens [EMAIL_1] ... restored in the reply ----

/// Token <-> original text for one request. Never stored: it lives for one model call.
#[derive(Debug, Default, Clone)]
pub struct RedactMap {
    tokens: BTreeMap<String, String>,
    originals: HashMap<String, String>,
    counts: HashMap<&'static str, usize>,
}

impl RedactMap {
    pub fn is_empty(&self) -> bool {
        self.tokens.is_empty()
    }
}

fn re(cell: &'static OnceLock<Option<Regex>>, src: &str) -> Option<&'static Regex> {
    cell.get_or_init(|| Regex::new(src).ok()).as_ref()
}

fn email_re() -> Option<&'static Regex> {
    static R: OnceLock<Option<Regex>> = OnceLock::new();
    re(&R, r"(?i)\b[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}\b")
}

fn amount_re() -> Option<&'static Regex> {
    static R: OnceLock<Option<Regex>> = OnceLock::new();
    re(
        &R,
        r"(?i)\b(?:USD|US\$|IDR|Rp|EUR|GBP|SGD|MYR|CNY|RMB|THB|AUD|JPY) ?[0-9](?:[0-9.,]*[0-9])?|[$€£¥] ?[0-9](?:[0-9.,]*[0-9])?",
    )
}

/// International (compact or with separators), an area code in brackets, or a local number with a leading 0 and separators;
/// plain digit runs, dates and references do not match.
fn phone_re() -> Option<&'static Regex> {
    static R: OnceLock<Option<Regex>> = OnceLock::new();
    re(
        &R,
        r"\+[0-9]{8,15}\b|\+[0-9]{1,3}[ .\-]?(?:\([0-9]{1,4}\)[ .\-]?)?[0-9]{1,4}(?:[ .\-][0-9]{2,5}){1,4}|\(0?[0-9]{2,4}\)[ .\-]?[0-9]{3,4}[ .\-]?[0-9]{3,5}|\b0[0-9]{2,4}[ .\-][0-9]{3,4}[ .\-][0-9]{3,5}\b",
    )
}

fn token_re() -> Option<&'static Regex> {
    static R: OnceLock<Option<Regex>> = OnceLock::new();
    re(&R, r"\[(?:ENTITY|EMAIL|AMOUNT|PHONE)_[0-9]+\]")
}

struct Span {
    s: usize,
    e: usize,
    cat: &'static str,
    pri: u8,
}

/// Mask one text into `map`. Every pattern is found on the original text; overlaps keep the earliest, then the longest match.
pub fn redact_into(text: &str, pol: &Redact, map: &mut RedactMap) -> String {
    let mut spans: Vec<Span> = vec![];
    let mut scan = |r: &Regex, cat: &'static str, pri: u8| {
        for m in r.find_iter(text).filter(|m| !m.is_empty()) {
            spans.push(Span {
                s: m.start(),
                e: m.end(),
                cat,
                pri,
            });
        }
    };
    let mut terms: Vec<&str> = pol
        .terms
        .iter()
        .map(|t| t.trim())
        .filter(|t| t.chars().count() >= 2)
        .collect();
    terms.sort_by_key(|t| std::cmp::Reverse(t.encode_utf16().count()));
    if !terms.is_empty() {
        let alt: Vec<String> = terms.iter().map(|t| regex::escape(t)).collect();
        if let Ok(r) = Regex::new(&format!("(?i){}", alt.join("|"))) {
            scan(&r, "ENTITY", 0);
        }
    }
    if pol.email
        && let Some(r) = email_re()
    {
        scan(r, "EMAIL", 1);
    }
    if pol.amounts
        && let Some(r) = amount_re()
    {
        scan(r, "AMOUNT", 2);
    }
    if pol.phone
        && let Some(r) = phone_re()
    {
        scan(r, "PHONE", 3);
    }
    if spans.is_empty() {
        return text.to_string();
    }
    spans.sort_by(|a, b| {
        a.s.cmp(&b.s)
            .then((b.e - b.s).cmp(&(a.e - a.s)))
            .then(a.pri.cmp(&b.pri))
    });
    let mut out = String::with_capacity(text.len());
    let mut at = 0;
    for x in spans {
        if x.s < at {
            continue;
        }
        let orig = &text[x.s..x.e];
        let tok = match map.originals.get(orig) {
            Some(t) => t.clone(),
            None => {
                let n = map.counts.entry(x.cat).or_insert(0);
                *n += 1;
                let t = format!("[{}_{}]", x.cat, n);
                map.originals.insert(orig.to_string(), t.clone());
                map.tokens.insert(t.clone(), orig.to_string());
                t
            }
        };
        out.push_str(&text[at..x.s]);
        out.push_str(&tok);
        at = x.e;
    }
    out.push_str(&text[at..]);
    out
}

/// Several texts masked with one map.
pub fn redact_texts(texts: &[String], pol: &Redact) -> (Vec<String>, RedactMap) {
    let mut map = RedactMap::default();
    let out = texts
        .iter()
        .map(|t| redact_into(t, pol, &mut map))
        .collect();
    (out, map)
}

/// The system prompt and the messages masked with one map: string content and text parts; images pass as they are.
pub fn redact_messages(
    system: &str,
    messages: &[Value],
    pol: &Redact,
) -> (String, Vec<Value>, RedactMap) {
    let mut map = RedactMap::default();
    let sys = redact_into(system, pol, &mut map);
    let msgs = messages
        .iter()
        .map(|m| {
            let mut m = m.clone();
            match m.get_mut("content") {
                Some(Value::String(s)) => *s = redact_into(s, pol, &mut map),
                Some(Value::Array(parts)) => {
                    for p in parts.iter_mut() {
                        if let Some(Value::String(s)) = p.get_mut("text") {
                            *s = redact_into(s, pol, &mut map);
                        }
                    }
                }
                _ => {}
            }
            m
        })
        .collect();
    (sys, msgs, map)
}

/// Every known token back to its original text; unknown tokens stay.
pub fn rehydrate(text: &str, map: &RedactMap) -> String {
    match token_re() {
        Some(r) if !map.is_empty() => r
            .replace_all(text, |c: &regex::Captures<'_>| {
                let t = &c[0];
                map.tokens.get(t).cloned().unwrap_or_else(|| t.to_string())
            })
            .into_owned(),
        _ => text.to_string(),
    }
}

/// [`rehydrate`] on every string of a JSON value (tool arguments).
pub fn rehydrate_deep(v: &Value, map: &RedactMap) -> Value {
    if map.is_empty() {
        return v.clone();
    }
    match v {
        Value::String(s) => Value::String(rehydrate(s, map)),
        Value::Array(a) => Value::Array(a.iter().map(|x| rehydrate_deep(x, map)).collect()),
        Value::Object(o) => Value::Object(
            o.iter()
                .map(|(k, x)| (k.clone(), rehydrate_deep(x, map)))
                .collect(),
        ),
        other => other.clone(),
    }
}

// ---- OpenRouter: zero data retention, no data collection, on every request ----

/// The URL is OpenRouter's (openrouter.ai or a subdomain).
pub fn is_openrouter_url(url: &str) -> bool {
    let h = host_of(url);
    h == "openrouter.ai" || h.ends_with(".openrouter.ai")
}

/// Add `provider: { zdr: true, data_collection: "deny" }` to a request body for OpenRouter (it then fails closed on a model with
/// no zero-data-retention endpoint). Any other URL: unchanged.
pub fn with_zdr(url: &str, body: &mut Value) {
    if !is_openrouter_url(url) {
        return;
    }
    let Some(o) = body.as_object_mut() else {
        return;
    };
    let mut pref = o
        .get("provider")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_else(Map::new);
    pref.insert("zdr".into(), Value::Bool(true));
    pref.insert("data_collection".into(), json!("deny"));
    o.insert("provider".into(), Value::Object(pref));
}

#[cfg(test)]
mod tests {
    use super::*;

    const CASES: &str = include_str!("../../../../app/scripts/egress-cases.json");

    fn cases() -> Value {
        serde_json::from_str(CASES).unwrap_or(Value::Null)
    }

    fn list<'a>(c: &'a Value, k: &str) -> &'a [Value] {
        c.get(k)
            .and_then(Value::as_array)
            .map_or(&[], Vec::as_slice)
    }

    fn s<'a>(v: &'a Value, k: &str) -> &'a str {
        v.get(k).and_then(Value::as_str).unwrap_or("")
    }

    fn known(id: &str) -> bool {
        ["claude", "openrouter", "ollama", "deepseek", "lmstudio"].contains(&id)
    }

    fn opt(v: &Value, k: &str) -> Option<Value> {
        v.get(k).filter(|x| !x.is_null()).cloned()
    }

    #[test]
    fn messages_and_defaults_are_the_tables() {
        let c = cases();
        let m = &c["messages"];
        assert_eq!(s(m, "free_model_blocked"), MSG_FREE);
        assert_eq!(s(m, "provider_not_allowed"), MSG_NOT_ALLOWED);
        assert_eq!(s(m, "empty_allow_list"), MSG_EMPTY_ALLOW_LIST);
        assert_eq!(s(m, "ai_role_denied"), MSG_ROLE_DENIED);
        assert_eq!(policy_of(None).to_json(), c["defaults"]);
    }

    #[test]
    fn policy_of_matches_the_table() {
        let c = cases();
        let rows = list(&c, "policyOf");
        assert!(!rows.is_empty());
        for row in rows {
            assert_eq!(
                policy_of(opt(row, "raw").as_ref()).to_json(),
                row["out"],
                "{row}"
            );
        }
    }

    #[test]
    fn free_models_match_the_table() {
        let c = cases();
        for row in list(&c, "freeModel") {
            assert_eq!(
                is_free_model(s(row, "model")),
                row["free"].as_bool().unwrap_or(false),
                "{row}"
            );
        }
    }

    #[test]
    fn local_providers_match_the_table() {
        let c = cases();
        let rows = list(&c, "local");
        assert!(rows.len() > 10);
        for row in rows {
            assert_eq!(
                is_local_provider(s(row, "kind"), s(row, "baseUrl")),
                row["local"].as_bool().unwrap_or(false),
                "{row}"
            );
        }
    }

    #[test]
    fn gate_matches_the_table() {
        let c = cases();
        for row in list(&c, "gate") {
            let pol = policy_of(opt(row, "policy").as_ref());
            let r = gate_provider(
                &pol,
                s(row, "provider"),
                s(row, "model"),
                row["local"].as_bool().unwrap_or(false),
            );
            match row["code"].as_str() {
                None => assert!(r.is_none(), "{row}: {r:?}"),
                Some(code) => {
                    let r = r.unwrap_or_else(|| panic!("{row}: allowed"));
                    let want = s(&c["messages"], code)
                        .replace("{model}", s(row, "model"))
                        .replace("{provider}", s(row, "provider"));
                    assert_eq!(
                        (r.status, r.code, r.message.as_str()),
                        (403, code, want.as_str()),
                        "{row}"
                    );
                }
            }
        }
    }

    #[test]
    fn policy_patch_matches_the_table() {
        let c = cases();
        for row in list(&c, "policyPatch") {
            let r = normalize_policy_patch(opt(row, "cur").as_ref(), &row["patch"], known);
            match row.get("out") {
                Some(out) => assert_eq!(r.map(|p| p.to_json()), Ok(out.clone()), "{row}"),
                None => {
                    let e = r.err().unwrap_or_else(|| panic!("{row}: accepted"));
                    assert_eq!(
                        u64::from(e.status),
                        row["status"].as_u64().unwrap_or(0),
                        "{row}"
                    );
                    assert_eq!(e.code, s(row, "code"), "{row}");
                    if let Some(m) = c["messages"].get(e.code).and_then(Value::as_str) {
                        assert_eq!(e.message, m);
                    }
                }
            }
        }
    }

    #[test]
    fn redaction_and_rehydration_match_the_table() {
        let c = cases();
        for row in list(&c, "redact") {
            let pol = policy_of(opt(row, "policy").as_ref()).redact;
            let texts: Vec<String> = list(row, "texts")
                .iter()
                .filter_map(Value::as_str)
                .map(String::from)
                .collect();
            let want: Vec<String> = list(row, "out")
                .iter()
                .filter_map(Value::as_str)
                .map(String::from)
                .collect();
            let (got, map) = redact_texts(&texts, &pol);
            assert_eq!(got, want, "{}", s(row, "name"));
            for (masked, orig) in got.iter().zip(&texts) {
                assert_eq!(&rehydrate(masked, &map), orig, "{}", s(row, "name"));
            }
            if let Some(reply) = row.get("reply").and_then(Value::as_str) {
                assert_eq!(
                    rehydrate(reply, &map),
                    s(row, "replyOut"),
                    "{}",
                    s(row, "name")
                );
            }
        }
    }

    #[test]
    fn zdr_matches_the_table() {
        let c = cases();
        for row in list(&c, "zdr") {
            let mut body = row["body"].clone();
            with_zdr(s(row, "url"), &mut body);
            assert_eq!(body, row["out"], "{row}");
        }
    }

    #[test]
    fn roles_match_the_table() {
        let c = cases();
        let rows = list(&c, "role");
        for row in rows {
            assert_eq!(
                ai_chat_allowed(s(row, "role")),
                row["allowed"].as_bool().unwrap_or(false),
                "{row}"
            );
        }
        let allowed: Vec<&str> = rows
            .iter()
            .filter(|r| r["allowed"] == json!(true))
            .map(|r| s(r, "role"))
            .collect();
        assert_eq!(allowed, AI_CHAT_ROLES);
    }

    #[test]
    fn messages_and_tool_args_share_one_map() {
        let pol = policy_of(None).redact;
        let msgs = vec![
            json!({"role": "user", "content": "call +62 812 3456 7890"}),
            json!({"role": "user", "content": [{"type": "text", "text": "or ana@example.com"}, {"type": "image_url", "image_url": {"url": "data:x"}}]}),
        ];
        let (sys, out, map) = redact_messages("Owner ana@example.com", &msgs, &pol);
        assert_eq!(sys, "Owner [EMAIL_1]");
        assert_eq!(out[0]["content"], json!("call [PHONE_1]"));
        assert_eq!(out[1]["content"][0]["text"], json!("or [EMAIL_1]"));
        assert_eq!(out[1]["content"][1]["image_url"]["url"], json!("data:x"));
        let back = rehydrate_deep(
            &json!({"name": "Mail [EMAIL_1]", "list": ["[PHONE_1]", 3]}),
            &map,
        );
        assert_eq!(
            back,
            json!({"name": "Mail ana@example.com", "list": ["+62 812 3456 7890", 3]})
        );
    }
}
