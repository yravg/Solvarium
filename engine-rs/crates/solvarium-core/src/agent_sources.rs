//! Pure Rust port of `app/src/agent/sources.ts`.
//!
//! Pure numeric-token scanner, ordinal/band/threshold/example exclusion filters,
//! and project-ID-shape hallucination detector (`find_unknown_ids`).

use std::collections::HashSet;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct NumericTokenSpan {
    pub at: usize,
    pub len: usize,
    pub raw: String,
    pub is_str: bool,
}

fn is_token_prev_forbidden(b: u8) -> bool {
    b.is_ascii_alphanumeric() || matches!(b, b'#' | b'.' | b',' | b':')
}

/// Scan numeric tokens (`123`, `1,234.56`) from `s` matching `sources.ts` `TOKEN` boundaries.
#[must_use]
pub fn scan_numeric_tokens(s: &str) -> Vec<NumericTokenSpan> {
    let bytes = s.as_bytes();
    let n = bytes.len();
    let mut out = Vec::new();
    let mut i = 0;
    while i < n {
        if bytes[i].is_ascii_digit() && (i == 0 || !is_token_prev_forbidden(bytes[i - 1])) {
            let start = i;
            let mut j = i;
            while j < n && (bytes[j].is_ascii_digit() || bytes[j] == b',') {
                j += 1;
            }
            while j > start && bytes[j - 1] == b',' {
                j -= 1;
            }
            if j + 1 < n && bytes[j] == b'.' && bytes[j + 1].is_ascii_digit() {
                j += 1;
                while j < n && bytes[j].is_ascii_digit() {
                    j += 1;
                }
            }
            // Check date pattern like 22-Aug-24, 14/10/2024, or 02/01/24 17:00
            if j < n && matches!(bytes[j], b'-' | b'/') {
                let mut k = j + 1;
                while k < n && (bytes[k].is_ascii_alphanumeric() || matches!(bytes[k], b'-' | b'/'))
                {
                    k += 1;
                }
                let base_cand = &s[start..k];
                if base_cand.matches('-').count() == 2 || base_cand.matches('/').count() == 2 {
                    // Optional " HH:MM" time suffix
                    if k + 5 <= n && bytes[k] == b' ' && bytes[k + 1].is_ascii_digit() {
                        let mut t = k + 1;
                        while t < n && bytes[t].is_ascii_digit() {
                            t += 1;
                        }
                        if t + 3 <= n
                            && bytes[t] == b':'
                            && bytes[t + 1].is_ascii_digit()
                            && bytes[t + 2].is_ascii_digit()
                            && (t + 3 == n || !bytes[t + 3].is_ascii_digit())
                        {
                            k = t + 3;
                        }
                    }
                    let cand = &s[start..k];
                    let at_u16 = s[..start].encode_utf16().count();
                    let len_u16 = cand.encode_utf16().count();
                    out.push(NumericTokenSpan {
                        at: at_u16,
                        len: len_u16,
                        raw: cand.to_string(),
                        is_str: true,
                    });
                    i = k;
                    continue;
                }
            }
            if j < n && bytes[j].is_ascii_digit() {
                i = j;
                continue;
            }
            let raw = &s[start..j];
            let at_u16 = s[..start].encode_utf16().count();
            let len_u16 = raw.encode_utf16().count();
            out.push(NumericTokenSpan {
                at: at_u16,
                len: len_u16,
                raw: raw.to_string(),
                is_str: false,
            });
            i = j;
        } else {
            i += 1;
        }
    }
    out
}

/// Parse a formatted number string (`"1,234.56"`) to `f64`.
#[must_use]
pub fn parse_sourced_num(raw: &str) -> Option<f64> {
    let clean = raw.replace(',', "");
    clean.parse::<f64>().ok().filter(|v| v.is_finite())
}

/// Format a tooltip string `"{who} · {fields[..3].join(" / ")}{ (how)}"`.
#[must_use]
pub fn tip_of(who: &str, fields: &[String], how: Option<&str>) -> String {
    let mut uniq = Vec::new();
    for f in fields {
        if !uniq.contains(f) {
            uniq.push(f.clone());
            if uniq.len() >= 3 {
                break;
            }
        }
    }
    let joined = uniq.join(" / ");
    match how {
        Some(h) if !h.is_empty() => format!("{who} · {joined} ({h})"),
        _ => format!("{who} · {joined}"),
    }
}

/// Detect IDs shaped like the project's activity IDs (e.g. `A99` when the project has `A1..A30`)
/// that do not exist in `known_ids`, `proposed_json`, or `request`.
#[must_use]
pub fn find_unknown_ids(
    text: &str,
    known_ids: &HashSet<String>,
    proposed_json: &str,
    request: &str,
) -> Vec<String> {
    let mut shapes: HashSet<String> = HashSet::new();
    for id in known_ids {
        if let Some(prefix) = alpha_num_prefix(id) {
            shapes.insert(prefix);
        }
    }
    if shapes.is_empty() {
        return Vec::new();
    }

    let mut out = Vec::new();
    for word in text.split(|c: char| !(c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '-'))) {
        if word.is_empty() {
            continue;
        }
        let Some(prefix) = alpha_num_prefix(word) else {
            continue;
        };
        if !shapes.contains(&prefix) {
            continue;
        }
        if known_ids.contains(word) {
            continue;
        }
        if proposed_json.contains(&format!("\"{word}\"")) {
            continue;
        }
        if contains_exact_word(request, word) {
            continue;
        }
        if !out.iter().any(|x| x == word) {
            out.push(word.to_string());
        }
    }
    out
}

fn alpha_num_prefix(s: &str) -> Option<String> {
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() && bytes[i].is_ascii_alphabetic() {
        i += 1;
    }
    if i == 0 || i == bytes.len() {
        return None;
    }
    if bytes[i..].iter().all(u8::is_ascii_digit) {
        Some(s[..i].to_string())
    } else {
        None
    }
}

fn contains_exact_word(haystack: &str, word: &str) -> bool {
    let hb = haystack.as_bytes();
    let mut start = 0;
    while let Some(pos) = haystack[start..].find(word) {
        let abs = start + pos;
        let end = abs + word.len();
        let left = abs == 0 || (!hb[abs - 1].is_ascii_alphanumeric() && hb[abs - 1] != b'_');
        let right = end == hb.len() || (!hb[end].is_ascii_alphanumeric() && hb[end] != b'_');
        if left && right {
            return true;
        }
        start = abs + 1;
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scans_numbers_and_flags_unknown_ids() {
        let toks = scan_numeric_tokens("A10 takes 1,250.5 days on 22-Aug-24");
        assert_eq!(toks.len(), 2);
        assert_eq!(toks[0].raw, "1,250.5");
        assert_eq!(toks[1].raw, "22-Aug-24");
        assert!(toks[1].is_str);

        let known: HashSet<String> = ["A10", "A20"].iter().map(|s| (*s).to_string()).collect();
        let unk = find_unknown_ids("Check A10, A99, and A88", &known, "", "Check A88");
        assert_eq!(unk, vec!["A99"]);
    }
}
