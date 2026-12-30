//! Skedy first-look usage ranking, merging, and grounding checks
//! (port of `app/src/agent/firstLook.ts`).
//!
//! Pure, zero-panic, zero external deps.

use std::collections::{BTreeMap, HashSet};

pub const CATALOGUE: &[&str] = &["critical", "health", "drag", "resources", "float", "crash"];
pub const USAGE_KEY: &str = "airl.agent.firstlook.usage.v1";
pub const MAX_COUNT: u32 = 999;

fn plain(s: &str) -> String {
    // Strip **bold** markers and leading "- "
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(start) = rest.find("**") {
        out.push_str(&rest[..start]);
        let after = &rest[start + 2..];
        if let Some(end) = after.find("**")
            && end > 0
        {
            out.push_str(&after[..end]);
            rest = &after[end + 2..];
            continue;
        }
        out.push_str("**");
        rest = after;
    }
    out.push_str(rest);
    let trimmed = out.strip_prefix("- ").unwrap_or(&out);
    trimmed.trim().to_string()
}

/// One panel line per answer: if the first line ends with `:`, join with the second line.
#[must_use]
pub fn first_line(lines: &[String]) -> String {
    let a = lines.first().map(|s| plain(s)).unwrap_or_default();
    let b = lines.get(1).map(|s| plain(s)).unwrap_or_default();
    if a.trim_end().ends_with(':') && !b.is_empty() {
        format!("{a} {b}")
    } else {
        a
    }
}

fn clamp_count(v: i64) -> u32 {
    v.clamp(0, i64::from(MAX_COUNT)) as u32
}

/// Merge stored and fresh usage counts per catalogue id (max per id, capped at `MAX_COUNT`).
#[must_use]
pub fn merge_usage(
    stored: &BTreeMap<String, i64>,
    fresh: &BTreeMap<String, i64>,
) -> BTreeMap<String, u32> {
    let mut out = BTreeMap::new();
    for &id in CATALOGUE {
        let a = stored.get(id).copied().map(clamp_count).unwrap_or(0);
        let b = fresh.get(id).copied().map(clamp_count).unwrap_or(0);
        let n = a.max(b);
        if n > 0 {
            out.insert(id.to_string(), n);
        }
    }
    out
}

/// Rank top `n` catalogue question IDs by count descending, ties broken by catalogue order.
#[must_use]
pub fn rank_questions(usage: &BTreeMap<String, i64>, n: usize) -> Vec<String> {
    let mut items: Vec<(&str, usize, u32)> = CATALOGUE
        .iter()
        .enumerate()
        .map(|(i, &id)| {
            let c = usage.get(id).copied().map(clamp_count).unwrap_or(0);
            (id, i, c)
        })
        .collect();
    items.sort_by(|a, b| b.2.cmp(&a.2).then_with(|| a.1.cmp(&b.1)));
    items
        .into_iter()
        .take(n)
        .map(|(id, _, _)| id.to_string())
        .collect()
}

fn extract_nums(s: &str) -> Vec<String> {
    let b = s.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < b.len() {
        if b[i].is_ascii_digit() {
            let start = i;
            while i < b.len() && b[i].is_ascii_digit() {
                i += 1;
            }
            if i + 1 < b.len() && (b[i] == b'.' || b[i] == b',') && b[i + 1].is_ascii_digit() {
                i += 1;
                while i < b.len() && b[i].is_ascii_digit() {
                    i += 1;
                }
            }
            out.push(s[start..i].to_string());
        } else {
            i += 1;
        }
    }
    out
}

/// Returns `true` iff every number mentioned in `text` appears in `facts`.
#[must_use]
pub fn is_grounded(text: &str, facts: &str) -> bool {
    let have: HashSet<String> = extract_nums(facts).into_iter().collect();
    extract_nums(text).into_iter().all(|x| have.contains(&x))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn merges_ranks_and_checks_grounding() {
        let stored = BTreeMap::from([("float".into(), 5), ("unknown".into(), 99)]);
        let fresh = BTreeMap::from([("crash".into(), 12), ("float".into(), 2)]);
        let merged = merge_usage(&stored, &fresh);
        assert_eq!(merged.get("float"), Some(&5));
        assert_eq!(merged.get("crash"), Some(&12));
        assert!(!merged.contains_key("unknown"));

        let ranked = rank_questions(
            &merged
                .iter()
                .map(|(k, &v)| (k.clone(), i64::from(v)))
                .collect(),
            4,
        );
        assert_eq!(ranked, vec!["crash", "float", "critical", "health"]);

        assert_eq!(
            first_line(&["**Critical:**".into(), "- A10 Piling".into()]),
            "Critical: A10 Piling"
        );
        assert!(is_grounded(
            "Finish is 42 days with 3 critical tasks",
            "42 days, 3 critical"
        ));
        assert!(!is_grounded("Finish is 99 days", "42 days"));
    }
}
