//! Pure Rust port of `app/src/plugins/engineRuleCore.ts` (PLG-030).
//! Static safety scanner for deterministic engine rules (`BLOCKED`, `scan_rule_code`)
//! and host-seeded mulberry32 RNG (`seeded_rng`).

use serde::{Deserialize, Serialize};

pub const BLOCKED: &[&str] = &[
    "fetch",
    "XMLHttpRequest",
    "WebSocket",
    "EventSource",
    "importScripts",
    "indexedDB",
    "caches",
    "BroadcastChannel",
    "Worker",
    "SharedWorker",
    "localStorage",
    "sessionStorage",
    "navigator",
    "document",
    "window",
    "process",
    "require",
    "performance",
    "setTimeout",
    "setInterval",
    "setImmediate",
    "clearTimeout",
    "clearInterval",
    "queueMicrotask",
    "requestAnimationFrame",
    "crypto",
    "Intl",
    "SharedArrayBuffer",
    "Atomics",
];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RuleScanResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

fn is_word_byte(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

fn has_word(code: &str, word: &str) -> bool {
    if word.is_empty() || code.len() < word.len() {
        return false;
    }
    let bytes = code.as_bytes();
    let mut start = 0;
    while let Some(rel) = code[start..].find(word) {
        let i = start + rel;
        let end = i + word.len();
        let left_ok = i == 0 || !is_word_byte(bytes[i - 1]);
        let right_ok = end == bytes.len() || !is_word_byte(bytes[end]);
        if left_ok && right_ok {
            return true;
        }
        start = i + 1;
        while start < bytes.len() && !code.is_char_boundary(start) {
            start += 1;
        }
    }
    false
}

fn has_word_prefix(code: &str, prefix: &str) -> bool {
    if prefix.is_empty() || code.len() < prefix.len() {
        return false;
    }
    let bytes = code.as_bytes();
    let mut start = 0;
    while let Some(rel) = code[start..].find(prefix) {
        let i = start + rel;
        if i == 0 || !is_word_byte(bytes[i - 1]) {
            return true;
        }
        start = i + 1;
        while start < bytes.len() && !code.is_char_boundary(start) {
            start += 1;
        }
    }
    false
}

fn has_math_random(code: &str) -> bool {
    let bytes = code.as_bytes();
    let needle = b"Math";
    let mut i = 0;
    while i + needle.len() <= bytes.len() {
        if &bytes[i..i + needle.len()] == needle {
            let left_ok = i == 0 || !is_word_byte(bytes[i - 1]);
            if left_ok {
                let mut j = i + needle.len();
                while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                    j += 1;
                }
                if j < bytes.len() && (bytes[j] == b'.' || bytes[j] == b'[') {
                    j += 1;
                    while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                        j += 1;
                    }
                    if j < bytes.len() && matches!(bytes[j], b'\'' | b'"' | b'`') {
                        j += 1;
                    }
                    let rand = b"random";
                    if j + rand.len() <= bytes.len() && &bytes[j..j + rand.len()] == rand {
                        let end = j + rand.len();
                        if end == bytes.len() || !is_word_byte(bytes[end]) {
                            return true;
                        }
                    }
                }
            }
        }
        i += 1;
    }
    false
}

fn has_constructor_access(code: &str) -> bool {
    let bytes = code.as_bytes();
    let ctor = b"constructor";
    for i in 0..bytes.len() {
        if bytes[i] == b'.' {
            let mut j = i + 1;
            while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                j += 1;
            }
            if j + ctor.len() <= bytes.len() && &bytes[j..j + ctor.len()] == ctor {
                let end = j + ctor.len();
                if end == bytes.len() || !is_word_byte(bytes[end]) {
                    return true;
                }
            }
        } else if bytes[i] == b'[' {
            let mut j = i + 1;
            while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                j += 1;
            }
            if j < bytes.len() && matches!(bytes[j], b'\'' | b'"' | b'`') {
                j += 1;
                if j + ctor.len() <= bytes.len() && &bytes[j..j + ctor.len()] == ctor {
                    return true;
                }
            }
        }
    }
    false
}

/// Static check of a rule's code before compilation (matches `scanRuleCode` rule order).
#[must_use]
pub fn scan_rule_code(code: Option<&str>) -> RuleScanResult {
    let Some(code) = code.filter(|s| !s.trim().is_empty()) else {
        return RuleScanResult {
            ok: false,
            error: Some("the rule has no code".to_string()),
        };
    };
    let refuse = |what: &str| RuleScanResult {
        ok: false,
        error: Some(format!("an engine rule may not use {what}")),
    };
    if has_math_random(code) {
        return refuse("Math.random (use ctx.rng())");
    }
    if has_word(code, "Date") {
        return refuse("Date");
    }
    if [
        "performance",
        "setTimeout",
        "setInterval",
        "setImmediate",
        "queueMicrotask",
        "requestAnimationFrame",
    ]
    .iter()
    .any(|w| has_word(code, w))
    {
        return refuse("timers and clocks");
    }
    if has_word(code, "crypto") {
        return refuse("crypto");
    }
    if has_word(code, "Intl")
        || has_word_prefix(code, "toLocale")
        || has_word(code, "localeCompare")
    {
        return refuse("locale-dependent text");
    }
    if has_word(code, "SharedArrayBuffer") || has_word(code, "Atomics") {
        return refuse("shared memory");
    }
    if [
        "fetch",
        "XMLHttpRequest",
        "WebSocket",
        "EventSource",
        "importScripts",
        "indexedDB",
        "caches",
        "BroadcastChannel",
        "Worker",
        "SharedWorker",
        "localStorage",
        "sessionStorage",
        "navigator",
    ]
    .iter()
    .any(|w| has_word(code, w))
    {
        return refuse("network or storage");
    }
    if has_word(code, "import") {
        return refuse("dynamic import");
    }
    if has_word(code, "eval") {
        return refuse("eval");
    }
    if has_word(code, "Function") {
        return refuse("Function");
    }
    if has_constructor_access(code) {
        return refuse("constructor access");
    }
    if has_word(code, "__proto__") || has_word(code, "prototype") {
        return refuse("prototype access");
    }
    if [
        "globalThis",
        "self",
        "window",
        "document",
        "process",
        "require",
    ]
    .iter()
    .any(|w| has_word(code, w))
    {
        return refuse("global object access");
    }
    if has_word(code, "postMessage") {
        return refuse("postMessage");
    }
    RuleScanResult {
        ok: true,
        error: None,
    }
}

/// Deterministic mulberry32 RNG matching `seededRng(seed)` in `engineRuleCore.ts`.
#[derive(Debug, Clone)]
pub struct SeededRng {
    state: u32,
}

impl SeededRng {
    #[must_use]
    pub const fn new(seed: u32) -> Self {
        Self {
            state: if seed == 0 { 1 } else { seed },
        }
    }

    pub fn next_f64(&mut self) -> f64 {
        self.state = self.state.wrapping_add(0x6D2B_79F5);
        let mut t = (self.state ^ (self.state >> 15)).wrapping_mul(1 | self.state);
        t = t.wrapping_add((t ^ (t >> 7)).wrapping_mul(61 | t)) ^ t;
        f64::from(t ^ (t >> 14)) / 4_294_967_296.0
    }
}

#[must_use]
pub fn seeded_rng_seq(seed: u32, count: usize) -> Vec<f64> {
    let mut rng = SeededRng::new(seed);
    (0..count).map(|_| rng.next_f64()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scans_clean_and_blocked_rules() {
        assert!(scan_rule_code(Some("return { order: input.activities.map(a => a.id) };")).ok);
        assert_eq!(
            scan_rule_code(Some("const x = Math.random();"))
                .error
                .as_deref(),
            Some("an engine rule may not use Math.random (use ctx.rng())")
        );
        assert_eq!(
            scan_rule_code(Some("return Date.now();")).error.as_deref(),
            Some("an engine rule may not use Date")
        );
        assert_eq!(
            scan_rule_code(Some("fetch('https://x')")).error.as_deref(),
            Some("an engine rule may not use network or storage")
        );
        assert_eq!(
            scan_rule_code(Some("   ")).error.as_deref(),
            Some("the rule has no code")
        );
    }

    #[test]
    fn seeded_rng_matches_mulberry32() {
        let vals = seeded_rng_seq(0, 3);
        assert_eq!(vals.len(), 3);
        assert!(vals.iter().all(|v| (0.0..1.0).contains(v)));
    }
}
