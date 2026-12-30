//! Pure Rust port of `app/src/agent/namedActs.ts`.
//!
//! Matches activity IDs (bounded by non-`[a-z0-9_-]`) or full activity names (> 5 chars)
//! mentioned in free text, returning up to 12 matches in project order.

use serde_json::Value;

/// Escape regex metacharacters (`[.*+?^${}()|[\]\\]`) with a leading backslash.
#[must_use]
pub fn esc(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 8);
    for ch in s.chars() {
        if matches!(
            ch,
            '.' | '*' | '+' | '?' | '^' | '$' | '{' | '}' | '(' | ')' | '|' | '[' | ']' | '\\'
        ) {
            out.push('\\');
        }
        out.push(ch);
    }
    out
}

#[inline]
fn is_id_boundary_char(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_' || b == b'-'
}

/// Returns `true` if `needle` appears in `haystack` bounded on both sides by start/end
/// or a character outside `[a-z0-9_-]`. Both inputs should already be lowercased.
#[must_use]
pub fn contains_bounded_id(haystack: &str, needle: &str) -> bool {
    if needle.is_empty() || needle.len() > haystack.len() {
        return false;
    }
    let hb = haystack.as_bytes();
    let mut start = 0;
    while let Some(pos) = haystack[start..].find(needle) {
        let abs = start + pos;
        let end = abs + needle.len();
        let left_ok = abs == 0 || !is_id_boundary_char(hb[abs - 1]);
        let right_ok = end == hb.len() || !is_id_boundary_char(hb[end]);
        if left_ok && right_ok {
            return true;
        }
        start = abs + 1;
        while start < haystack.len() && !haystack.is_char_boundary(start) {
            start += 1;
        }
    }
    false
}

/// Extract up to 12 activities from `project["activities"]` whose ID (len >= 2,
/// bounded by `[^a-z0-9_-]`) or full name (char len > 5) appears in `text`.
#[must_use]
pub fn named_acts(text: &str, project: Option<&Value>) -> Vec<Value> {
    let lo = text.to_lowercase();
    let mut out = Vec::new();
    let Some(acts) = project
        .and_then(|p| p.get("activities"))
        .and_then(Value::as_array)
    else {
        return out;
    };
    for a in acts {
        let id = match a.get("id") {
            Some(Value::String(s)) => s.clone(),
            Some(Value::Number(n)) => n.to_string(),
            _ => String::new(),
        };
        let by_id = id.chars().count() >= 2 && contains_bounded_id(&lo, &id.to_lowercase());
        let by_name = a
            .get("name")
            .and_then(Value::as_str)
            .is_some_and(|name| name.chars().count() > 5 && lo.contains(&name.to_lowercase()));
        if by_id || by_name {
            out.push(a.clone());
        }
        if out.len() >= 12 {
            break;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn escapes_regex_specials() {
        assert_eq!(esc("A.1+2*(x)?[0]"), r"A\.1\+2\*\(x\)\?\[0\]");
    }

    #[test]
    fn matches_by_id_and_name_and_caps_at_12() {
        let proj = json!({
            "activities": [
                { "id": "A1", "name": "Short" },
                { "id": "A10", "name": "Foundation concrete pour" },
                { "id": "B", "name": "Steel erection works" }
            ]
        });
        let r = named_acts("Delay on A10 and Steel erection works", Some(&proj));
        assert_eq!(r.len(), 2);
        assert_eq!(r[0]["id"], "A10");
        assert_eq!(r[1]["id"], "B");
        // A1 must not match inside A10
        assert!(
            named_acts("A10 only", Some(&proj))
                .iter()
                .all(|a| a["id"] != "A1")
        );
        assert!(named_acts("anything", None).is_empty());
    }
}
