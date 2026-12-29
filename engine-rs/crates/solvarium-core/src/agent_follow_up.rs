//! Pure Rust port of `app/src/agent/followUp.ts`.
//! Resolves conversational follow-up routing (`last_answer_key`, `carry_route`, `answer_key`).

use serde_json::Value;

const CARRY_PATTERNS: &[&str] = &[
    "those",
    "that one",
    "the first one",
    "the worst",
    "of them",
    "of those",
    "top three",
    "top five",
    "drove",
    "contributors",
    "carried over",
];

const FRESH_PATTERNS: &[&str] = &[
    "analyze",
    "analyse",
    "review",
    "draft",
    "export",
    "save",
    "create",
    "build",
    "import",
    "cpi",
    "spi",
    "eac",
    "baseline",
    "look-ahead",
    "lookahead",
    "what changed",
    "critical path",
    "float",
    "notice",
    "deadline",
    "dcma",
];

fn is_word_byte(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

fn has_word_phrase(lo: &str, phrase: &str) -> bool {
    if phrase.is_empty() || lo.len() < phrase.len() {
        return false;
    }
    let b = lo.as_bytes();
    let mut start = 0;
    while let Some(rel) = lo[start..].find(phrase) {
        let i = start + rel;
        let end = i + phrase.len();
        let left = i == 0 || !is_word_byte(b[i - 1]);
        let right = end == b.len() || !is_word_byte(b[end]);
        if left && right {
            return true;
        }
        start = i + 1;
        while start < b.len() && !lo.is_char_boundary(start) {
            start += 1;
        }
    }
    false
}

fn has_top_number(lo: &str) -> bool {
    let b = lo.as_bytes();
    let needle = b"top ";
    for i in 0..b.len() {
        if i + needle.len() < b.len()
            && &b[i..i + needle.len()] == needle
            && (i == 0 || !is_word_byte(b[i - 1]))
            && b[i + needle.len()].is_ascii_digit()
        {
            let mut j = i + needle.len();
            while j < b.len() && b[j].is_ascii_digit() {
                j += 1;
            }
            if j == b.len() || !is_word_byte(b[j]) {
                return true;
            }
        }
    }
    false
}

/// Find the most recent agent message's `record.key`.
#[must_use]
pub fn last_answer_key(msgs: &[Value]) -> Option<String> {
    for m in msgs.iter().rev() {
        if m.get("role").and_then(Value::as_str) == Some("agent")
            && let Some(key) = m
                .get("record")
                .and_then(|r| r.get("key"))
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
        {
            return Some(key.to_string());
        }
    }
    None
}

/// Carry forward `prev_key` when `msg` is a short follow-up referencing the prior answer.
#[must_use]
pub fn carry_route(prev_key: Option<&str>, msg: Option<&str>) -> Option<String> {
    let prev = prev_key.filter(|s| !s.is_empty())?;
    let m = msg.unwrap_or("").trim();
    if m.is_empty() || m.chars().count() > 160 {
        return None;
    }
    let lo = m.to_lowercase();
    if FRESH_PATTERNS.iter().any(|p| has_word_phrase(&lo, p)) {
        return None;
    }
    let carries = CARRY_PATTERNS.iter().any(|p| has_word_phrase(&lo, p)) || has_top_number(&lo);
    carries.then(|| prev.to_string())
}

/// Resolve the answer key for `msg`, falling back to `carry_route` if `own_route` is `None`.
#[must_use]
pub fn answer_key<F, K>(
    msgs: &[Value],
    msg: &str,
    route_answer: Option<F>,
    known: Option<K>,
) -> Option<String>
where
    F: Fn(&str) -> Option<String>,
    K: Fn(&str) -> bool,
{
    if let Some(router) = route_answer
        && let Some(own) = router(msg).filter(|s| !s.is_empty())
    {
        return Some(own);
    }
    let prev = last_answer_key(msgs);
    let carried = carry_route(prev.as_deref(), Some(msg))?;
    if let Some(check) = known
        && !check(&carried)
    {
        return None;
    }
    Some(carried)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn carries_followups_and_blocks_fresh_intents() {
        let msgs = vec![
            json!({"role": "user", "text": "Show risks"}),
            json!({"role": "agent", "record": {"key": "riskdrivers"}}),
        ];
        assert_eq!(last_answer_key(&msgs).as_deref(), Some("riskdrivers"));
        assert_eq!(
            carry_route(Some("riskdrivers"), Some("show me the top 3 of those")).as_deref(),
            Some("riskdrivers")
        );
        assert_eq!(
            carry_route(
                Some("riskdrivers"),
                Some("now review the critical path of those")
            ),
            None
        );
        assert_eq!(
            answer_key::<fn(&str) -> Option<String>, fn(&str) -> bool>(
                &msgs,
                "which of them drove it?",
                None,
                None
            )
            .as_deref(),
            Some("riskdrivers")
        );
    }
}
