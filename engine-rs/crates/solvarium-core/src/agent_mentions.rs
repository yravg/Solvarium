//! `#activity` and `@agent` mention tokenizer, picker, and stripper
//! (port of `app/src/agent/mentions.ts`).

use std::collections::HashSet;

use serde::{Deserialize, Serialize};

/// One text / mention / agent segment produced by [`parse_segments`] or [`split_at_mentions`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Segment {
    #[serde(rename = "type")]
    pub kind: String,
    pub value: String,
}

fn is_word_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '_'
}

fn is_hash_frag_char(c: char) -> bool {
    is_word_char(c) || matches!(c, '&' | '.' | '/' | '-')
}

fn is_hash_body_char(c: char) -> bool {
    is_word_char(c) || matches!(c, '&' | '/' | '-')
}

fn is_hash_term(c: char) -> bool {
    c.is_whitespace() || matches!(c, '.' | ',' | ';' | ':' | '!' | '?' | ')' | ']' | '}')
}

fn is_at_prefix(c: char) -> bool {
    c.is_whitespace() || matches!(c, '(' | '[' | '{')
}

fn is_at_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '-'
}

/// Format a `#` mention pill token (`pillText` in `mentions.ts`).
#[must_use]
pub fn pill_text(label: &str) -> String {
    if label.chars().any(char::is_whitespace) {
        format!("#\"{label}\"")
    } else {
        format!("#{label}")
    }
}

/// Format an `@` agent handle (`atText` in `mentions.ts`).
#[must_use]
pub fn at_text(id: &str) -> String {
    format!("@{id}")
}

fn push_seg(out: &mut Vec<Segment>, kind: &str, value: &str) {
    if kind == "text"
        && let Some(prev) = out.last_mut()
        && prev.kind == "text"
    {
        prev.value.push_str(value);
        return;
    }
    out.push(Segment {
        kind: kind.to_string(),
        value: value.to_string(),
    });
}

/// Split composer text into `text` / `mention` segments (`parseSegments` in `mentions.ts`).
#[must_use]
pub fn parse_segments(text: &str) -> Vec<Segment> {
    let mut out: Vec<Segment> = Vec::new();
    let mut i = 0usize;
    let len = text.len();

    while i < len {
        let rest = &text[i..];
        if let Some(after_hash) = rest.strip_prefix('#') {
            // Quoted: ^#"([^"\n]+)"
            if let Some(after_q) = after_hash.strip_prefix('"') {
                let mut end_q = None;
                for (off, ch) in after_q.char_indices() {
                    if ch == '\n' {
                        break;
                    }
                    if ch == '"' {
                        if off > 0 {
                            end_q = Some(off);
                        }
                        break;
                    }
                }
                if let Some(off) = end_q {
                    push_seg(&mut out, "mention", &after_q[..off]);
                    i += 2 + off + 1;
                    continue;
                }
            }
            // Still typing: ^#[\w&./-]*$
            if after_hash.chars().all(is_hash_frag_char) {
                push_seg(&mut out, "text", rest);
                break;
            }
            // Single: ^#([A-Za-z0-9](?:[\w&/-]|\.(?=[\w&/-]))*)(?=[\s.,;:!?)\]}])
            let mut chars = after_hash.char_indices().peekable();
            if let Some(&(_, first)) = chars.peek()
                && first.is_ascii_alphanumeric()
            {
                let mut end_tok = first.len_utf8();
                chars.next();
                while let Some(&(pos, ch)) = chars.peek() {
                    if is_hash_body_char(ch) {
                        end_tok = pos + ch.len_utf8();
                        chars.next();
                    } else if ch == '.' {
                        chars.next();
                        if let Some(&(_, next_ch)) = chars.peek()
                            && is_hash_body_char(next_ch)
                        {
                            end_tok = pos + 1;
                        } else {
                            break;
                        }
                    } else {
                        break;
                    }
                }
                let next_ch = after_hash[end_tok..].chars().next();
                if next_ch.is_some_and(is_hash_term) {
                    push_seg(&mut out, "mention", &after_hash[..end_tok]);
                    i += 1 + end_tok;
                    continue;
                }
            }
            push_seg(&mut out, "text", "#");
            i += 1;
            continue;
        }
        match rest.find('#') {
            Some(off) => {
                push_seg(&mut out, "text", &rest[..off]);
                i += off;
            }
            None => {
                push_seg(&mut out, "text", rest);
                break;
            }
        }
    }
    out
}

/// Trailing uncommitted `#frag` -> picker query, or `None` (`trailingQuery` in `mentions.ts`).
#[must_use]
pub fn trailing_query(value: &str) -> Option<String> {
    let hash_pos = value.rfind('#')?;
    let frag = &value[hash_pos + 1..];
    if frag.chars().count() > 40 || !frag.chars().all(is_hash_frag_char) {
        return None;
    }
    if hash_pos > 0 {
        let prev = value[..hash_pos].chars().next_back()?;
        if !is_at_prefix(prev) {
            return None;
        }
    }
    Some(frag.to_string())
}

/// Replace trailing `#frag` with `insert + " "` (`applyPick` in `mentions.ts`).
#[must_use]
pub fn apply_pick(value: &str, insert: &str) -> String {
    if let Some(hash_pos) = value.rfind('#') {
        let frag = &value[hash_pos + 1..];
        if frag.chars().count() <= 40 && frag.chars().all(is_hash_frag_char) {
            return format!("{}{insert} ", &value[..hash_pos]);
        }
    }
    value.to_string()
}

/// Trailing uncommitted `@frag` -> picker query, or `None` (`atQuery` in `mentions.ts`).
#[must_use]
pub fn at_query(value: &str) -> Option<String> {
    let at_pos = value.rfind('@')?;
    let frag = &value[at_pos + 1..];
    if frag.chars().count() > 40 || !frag.chars().all(is_at_char) {
        return None;
    }
    if at_pos > 0 {
        let prev = value[..at_pos].chars().next_back()?;
        if !is_at_prefix(prev) {
            return None;
        }
    }
    Some(frag.to_string())
}

/// Replace trailing `@frag` with `@id ` (`applyAtPick` in `mentions.ts`).
#[must_use]
pub fn apply_at_pick(value: &str, id: &str) -> String {
    if let Some(at_pos) = value.rfind('@') {
        let frag = &value[at_pos + 1..];
        let prefix_ok = if at_pos == 0 {
            true
        } else {
            value[..at_pos]
                .chars()
                .next_back()
                .is_some_and(is_at_prefix)
        };
        if prefix_ok && frag.chars().count() <= 40 && frag.chars().all(is_at_char) {
            return format!("{}@{id} ", &value[..at_pos]);
        }
    }
    value.to_string()
}

fn find_at_matches(s: &str) -> Vec<(usize, usize, String)> {
    // Matches (^|[\s([{])@([A-Za-z0-9-]+)(?=$|[\s.,;:!?)\]}])
    // Returns (at_byte_idx, end_byte_idx, lower_handle)
    let mut out = Vec::new();
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'@' {
            let prefix_ok = if i == 0 {
                true
            } else {
                s[..i].chars().next_back().is_some_and(is_at_prefix)
            };
            if prefix_ok {
                let mut k = i + 1;
                while k < bytes.len() && is_at_char(bytes[k] as char) {
                    k += 1;
                }
                if k > i + 1 {
                    let term_ok = if k == bytes.len() {
                        true
                    } else {
                        s[k..].chars().next().is_some_and(is_hash_term)
                    };
                    if term_ok {
                        out.push((i, k, s[i + 1..k].to_ascii_lowercase()));
                        i = k;
                        continue;
                    }
                }
            }
        }
        i += 1;
    }
    out
}

/// Split text into `text` / `agent` segments for known roster IDs (`splitAtMentions` in `mentions.ts`).
#[must_use]
pub fn split_at_mentions(text: &str, roster_ids: &[String]) -> Vec<Segment> {
    let ids: HashSet<&str> = roster_ids.iter().map(String::as_str).collect();
    let mut out: Vec<Segment> = Vec::new();
    let mut last = 0usize;

    for (at, end, handle) in find_at_matches(text) {
        if !ids.contains(handle.as_str()) || end == text.len() {
            continue;
        }
        if at > last {
            push_seg(&mut out, "text", &text[last..at]);
        }
        push_seg(&mut out, "agent", &handle);
        last = end;
    }
    if last < text.len() {
        push_seg(&mut out, "text", &text[last..]);
    }
    out.into_iter().filter(|s| !s.value.is_empty()).collect()
}

/// Deduplicated roster handles addressed in `message`, in order (`agentMentions` in `mentions.ts`).
#[must_use]
pub fn agent_mentions(message: &str, roster_ids: &[String]) -> Vec<String> {
    let ids: HashSet<&str> = roster_ids.iter().map(String::as_str).collect();
    let mut seen: Vec<String> = Vec::new();
    for (_, _, handle) in find_at_matches(message) {
        if ids.contains(handle.as_str()) && !seen.contains(&handle) {
            seen.push(handle);
        }
    }
    seen
}

/// Strip known `@agent` mentions from `message` (`stripAgentMentions` in `mentions.ts`).
#[must_use]
pub fn strip_agent_mentions(message: &str, roster_ids: &[String]) -> String {
    let ids: HashSet<&str> = roster_ids.iter().map(String::as_str).collect();
    let mut raw = String::with_capacity(message.len());
    let mut last = 0usize;
    for (at, end, handle) in find_at_matches(message) {
        if ids.contains(handle.as_str()) {
            raw.push_str(&message[last..at]);
            last = end;
        }
    }
    raw.push_str(&message[last..]);

    // Collapse [ \t]{2,} -> ' '
    let mut collapsed = String::with_capacity(raw.len());
    let mut prev_ws = false;
    for ch in raw.chars() {
        if ch == ' ' || ch == '\t' {
            if !prev_ws {
                collapsed.push(' ');
                prev_ws = true;
            }
        } else {
            collapsed.push(ch);
            prev_ws = false;
        }
    }
    let trimmed = collapsed
        .trim_start_matches(|c: char| c.is_whitespace() || matches!(c, ',' | ':' | ';' | '-'));
    trimmed.trim().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_hash_and_at_mentions() {
        assert_eq!(pill_text("A1"), "#A1");
        assert_eq!(pill_text("Bulk excavation"), "#\"Bulk excavation\"");
        let segs = parse_segments("Delay #A1 and #\"Bulk excavation\" by 2d");
        assert_eq!(segs.len(), 5);
        assert_eq!(
            segs[1],
            Segment {
                kind: "mention".into(),
                value: "A1".into()
            }
        );
        assert_eq!(
            segs[3],
            Segment {
                kind: "mention".into(),
                value: "Bulk excavation".into()
            }
        );

        let roster = vec!["skedy".into(), "risk".into()];
        assert_eq!(
            agent_mentions("@skedy check @risk and user@host.com", &roster),
            vec!["skedy", "risk"]
        );
        assert_eq!(
            strip_agent_mentions("@skedy, check critical path", &roster),
            "check critical path"
        );
    }
}
