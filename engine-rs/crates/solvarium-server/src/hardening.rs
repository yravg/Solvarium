//! Port of `server/hardening.mjs`: the rate-limit rules (`RULES` / `ruleFor`, `EMAIL_RULES` / `emailRuleFor`), the one fixed-window
//! limiter (`createLimiter`: `check` and `hit`, the same eviction when 50,000 keys are held), `trustProxyFrom`, `clientKey` and
//! `securityHeaders`. Not ported here: `posture` (GET /api/ops/security, an operator route of a later slice) and `newSecret`.

use crate::js;
use regex::bytes::{Regex, RegexBuilder};
use std::collections::{BTreeMap, HashMap};
use std::sync::Mutex;

const MIN: i64 = 60_000;

/// One per-address rule: name, method (`None` = any), path pattern (JS source), limit, window in milliseconds.
#[rustfmt::skip]
const RULES: [(&str, Option<&str>, &str, u64, i64); 13] = [
    ("auth", Some("POST"), r"^\/api\/auth\/(link|signin|code|signup|login|password\/reset|password\/set)$", 10, MIN),
    ("google", Some("GET"), r"^\/api\/auth\/google\/", 30, MIN),
    ("invite", Some("POST"), r"^\/api\/invites\/accept$", 30, 15 * MIN),
    ("sso", None, r"^\/api\/auth\/sso\/(start|callback)", 60, 15 * MIN),
    ("inbound", Some("POST"), r"^\/api\/alerts\/inbound$", 120, MIN),
    ("trigger", Some("POST"), r"^\/api\/triggers\/", 60, MIN),
    ("ai", Some("POST"), r"^\/api\/ai\/(chat|setup\/test)$", 30, MIN),
    ("licence", Some("POST"), r"^\/api\/licence\/check$", 30, MIN),
    ("report", Some("POST"), r"^\/api\/orgs\/[\w-]+\/reports\/", 20, MIN),
    ("store-submit", Some("POST"), r"^\/api\/store\/submissions$", 20, 60 * MIN),
    ("ext-run", Some("POST"), r"^\/api\/orgs\/[\w-]+\/extensions\/[^/]+\/runs\/", 10, MIN),
    ("mcp", Some("POST"), r"^\/api\/orgs\/[\w-]+\/(mcp|scripts\/run)$", 60, MIN),
    ("write", None, r"^\/api\/", 600, MIN),
];

/// The per-e-mail rules of the auth routes (QA-04): name, path pattern, limit, window in milliseconds.
#[rustfmt::skip]
const EMAIL_RULES: [(&str, &str, u64, i64); 5] = [
    ("link", r"^\/api\/auth\/link$", 5, 15 * MIN),
    ("code", r"^\/api\/auth\/code$", 10, 15 * MIN),
    ("reset", r"^\/api\/auth\/password\/reset$", 5, 15 * MIN),
    ("login", r"^\/api\/auth\/login$", 10, 15 * MIN),
    ("signup", r"^\/api\/auth\/signup$", 6, 60 * MIN),
];

/// A JS route pattern compiled with JS meaning: ASCII `\w` / `\d` / `\b`, bytes, no Unicode classes.
pub fn js_regex(source: &str) -> Result<Regex, regex::Error> {
    RegexBuilder::new(source).unicode(false).build()
}

/// A per-address limit rule.
#[derive(Debug)]
pub struct Rule {
    /// Rule name, the first part of the limiter key.
    pub name: &'static str,
    method: Option<&'static str>,
    re: Regex,
    /// Requests allowed per window.
    pub limit: u64,
    /// Window length in milliseconds.
    pub window_ms: i64,
}

/// A per-e-mail limit rule.
#[derive(Debug)]
pub struct EmailRule {
    /// Rule name, part of the `em:<name>|<email>` key.
    pub name: &'static str,
    re: Regex,
    /// Attempts allowed per window.
    pub limit: u64,
    /// Window length in milliseconds.
    pub window_ms: i64,
}

/// The compiled rule lists.
#[derive(Debug)]
pub struct Rules {
    rules: Vec<Rule>,
    email: Vec<EmailRule>,
}

impl Rules {
    /// Compiles `RULES` and `EMAIL_RULES`; an error means a pattern above does not compile.
    pub fn compile() -> Result<Rules, regex::Error> {
        let rules = RULES
            .iter()
            .map(|&(name, method, src, limit, window_ms)| {
                Ok(Rule {
                    name,
                    method,
                    re: js_regex(src)?,
                    limit,
                    window_ms,
                })
            })
            .collect::<Result<Vec<_>, regex::Error>>()?;
        let email = EMAIL_RULES
            .iter()
            .map(|&(name, src, limit, window_ms)| {
                Ok(EmailRule {
                    name,
                    re: js_regex(src)?,
                    limit,
                    window_ms,
                })
            })
            .collect::<Result<Vec<_>, regex::Error>>()?;
        Ok(Rules { rules, email })
    }

    /// `ruleFor(method, path)`: the first rule whose method (or any) and pattern match.
    pub fn rule_for(&self, method: &str, path: &str) -> Option<&Rule> {
        self.rules
            .iter()
            .find(|r| r.method.is_none_or(|m| m == method) && r.re.is_match(path.as_bytes()))
    }

    /// `emailRuleFor(method, path)`: POST only, the first matching e-mail rule.
    pub fn email_rule_for(&self, method: &str, path: &str) -> Option<&EmailRule> {
        if method != "POST" {
            return None;
        }
        self.email.iter().find(|r| r.re.is_match(path.as_bytes()))
    }
}

#[derive(Debug)]
struct Window {
    end: i64,
    n: u64,
    seq: u64,
}

/// The insertion-ordered key store of `createLimiter` (a JS `Map`: re-setting a key keeps its place).
#[derive(Debug, Default)]
struct Store {
    hits: HashMap<String, Window>,
    order: BTreeMap<u64, String>,
    next: u64,
}

impl Store {
    fn remove(&mut self, key: &str) {
        if let Some(w) = self.hits.remove(key) {
            self.order.remove(&w.seq);
        }
    }
    fn clear(&mut self) {
        self.hits.clear();
        self.order.clear();
    }
}

/// `createLimiter()`: fixed-window counters in memory, one store for the per-address and per-e-mail keys.
#[derive(Debug)]
pub struct Limiter {
    store: Mutex<Store>,
    max_keys: usize,
}

impl Default for Limiter {
    fn default() -> Self {
        Limiter::new(50_000)
    }
}

impl Limiter {
    /// A limiter that holds at most `max_keys` keys before it evicts (`createLimiter({ maxKeys })`, default 50,000).
    pub fn new(max_keys: usize) -> Limiter {
        Limiter {
            store: Mutex::new(Store::default()),
            max_keys,
        }
    }

    /// `hit(key, limit, windowMs)` at time `t` (ms): 0 when allowed, else the seconds until the window resets (at least 1).
    pub fn hit(&self, key: &str, limit: u64, window_ms: i64, t: i64) -> i64 {
        let mut s = self
            .store
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let fresh = s.hits.get(key).is_none_or(|h| t >= h.end);
        if fresh {
            if s.hits.len() >= self.max_keys {
                self.evict(&mut s, t);
            }
            let seq = match s.hits.get(key) {
                Some(h) => h.seq,
                None => {
                    s.next += 1;
                    let seq = s.next;
                    s.order.insert(seq, key.to_string());
                    seq
                }
            };
            s.hits.insert(
                key.to_string(),
                Window {
                    end: t + window_ms,
                    n: 0,
                    seq,
                },
            );
        }
        let Some(h) = s.hits.get_mut(key) else {
            return 0;
        };
        h.n += 1;
        if h.n <= limit {
            0
        } else {
            ((h.end - t + 999).div_euclid(1000)).max(1)
        }
    }

    /// JS: walk the keys in insertion order, drop expired ones until fewer than 90 % remain, else clear everything.
    fn evict(&self, s: &mut Store, t: i64) {
        let keys: Vec<String> = s.order.values().cloned().collect();
        let floor = self.max_keys as f64 * 0.9;
        for k in keys {
            if s.hits.get(&k).is_some_and(|v| t >= v.end) {
                s.remove(&k);
            }
            if (s.hits.len() as f64) < floor {
                break;
            }
        }
        if s.hits.len() >= self.max_keys {
            s.clear();
        }
    }

    /// `check(key, rule)`: `Ok(())`, or `Err(retryAfter seconds)` over the rule's limit.
    pub fn check(&self, key: &str, rule: &Rule, t: i64) -> Result<(), i64> {
        match self.hit(
            &format!("{}|{key}", rule.name),
            rule.limit,
            rule.window_ms,
            t,
        ) {
            0 => Ok(()),
            w => Err(w),
        }
    }

    /// Keys held (`size()`).
    pub fn size(&self) -> usize {
        self.store
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .hits
            .len()
    }
}

/// `trustProxyFrom(env)`: `SCHEDMATE_TRUST_PROXY`, else `TRUST_PROXY`, is 1 / true / yes (any case, trimmed).
pub fn trust_proxy_from(schedmate: Option<&str>, legacy: Option<&str>) -> bool {
    let v = schedmate.filter(|s| !s.is_empty()).or(legacy).unwrap_or("");
    matches!(
        js::trim(v).to_ascii_lowercase().as_str(),
        "1" | "true" | "yes"
    )
}

/// `clientKey(req, trustProxy)`: behind a trusted proxy the right-most `X-Forwarded-For` entry, else the socket address, else `unknown`.
pub fn client_key(
    x_forwarded_for: Option<&str>,
    remote: Option<&str>,
    trust_proxy: bool,
) -> String {
    if trust_proxy {
        let last = x_forwarded_for
            .unwrap_or("")
            .split(',')
            .map(js::trim)
            .rfind(|s| !s.is_empty());
        if let Some(ip) = last {
            return ip.to_string();
        }
    }
    remote
        .filter(|r| !r.is_empty())
        .unwrap_or("unknown")
        .to_string()
}

/// `securityHeaders(env)`: the headers every API answer carries, in Node's order; HSTS only when `NODE_ENV=production`.
pub fn security_headers(production: bool) -> Vec<(&'static str, &'static str)> {
    let mut h = vec![
        ("x-content-type-options", "nosniff"),
        ("x-frame-options", "DENY"),
        ("referrer-policy", "no-referrer"),
        ("cross-origin-resource-policy", "same-origin"),
        (
            "permissions-policy",
            "camera=(), microphone=(), geolocation=()",
        ),
    ];
    if production {
        h.push((
            "strict-transport-security",
            "max-age=31536000; includeSubDomains",
        ));
    }
    h
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rules_match_like_hardening_mjs() {
        let r = Rules::compile().unwrap();
        assert_eq!(
            r.rule_for("POST", "/api/auth/login").map(|x| x.name),
            Some("auth")
        );
        assert_eq!(
            r.rule_for("GET", "/api/auth/login").map(|x| x.name),
            Some("write")
        );
        assert_eq!(
            r.rule_for("GET", "/api/auth/sso/start").map(|x| x.name),
            Some("sso")
        );
        assert_eq!(
            r.rule_for("POST", "/api/orgs/7/extensions/x/runs/1")
                .map(|x| x.name),
            Some("ext-run")
        );
        assert_eq!(r.rule_for("GET", "/health").map(|x| x.name), None);
        assert_eq!(
            r.email_rule_for("POST", "/api/auth/signup").map(|x| x.name),
            Some("signup")
        );
        assert!(r.email_rule_for("GET", "/api/auth/login").is_none());
    }

    #[test]
    fn limiter_fixed_window() {
        let l = Limiter::default();
        for _ in 0..10 {
            assert_eq!(l.hit("k", 10, MIN, 1_000), 0);
        }
        assert_eq!(l.hit("k", 10, MIN, 1_000), 60);
        assert_eq!(l.hit("k", 10, MIN, 60_500), 1);
        assert_eq!(
            l.hit("k", 10, MIN, 61_000),
            0,
            "a new window starts at the end"
        );
    }

    #[test]
    fn limiter_evicts_expired_then_clears() {
        let l = Limiter::new(10);
        for i in 0..10 {
            l.hit(&format!("k{i}"), 5, if i < 3 { 10 } else { MIN }, 0);
        }
        l.hit("new", 5, MIN, 20);
        assert_eq!(
            l.size(),
            9,
            "two expired keys dropped (then fewer than 9 left: stop), the new one added"
        );
        let full = Limiter::new(4);
        for i in 0..4 {
            full.hit(&format!("k{i}"), 5, MIN, 0);
        }
        full.hit("new", 5, MIN, 1);
        assert_eq!(full.size(), 1, "nothing expired: the store starts over");
    }

    #[test]
    fn client_key_and_trust_proxy() {
        assert_eq!(
            client_key(Some("1.1.1.1, 2.2.2.2 "), Some("::1"), true),
            "2.2.2.2"
        );
        assert_eq!(client_key(Some("1.1.1.1"), Some("::1"), false), "::1");
        assert_eq!(client_key(Some(" , "), None, true), "unknown");
        assert!(trust_proxy_from(Some(" YES "), None));
        assert!(trust_proxy_from(Some(""), Some("1")));
        assert!(!trust_proxy_from(Some("on"), Some("1")));
        assert_eq!(security_headers(true).len(), 6);
    }
}
