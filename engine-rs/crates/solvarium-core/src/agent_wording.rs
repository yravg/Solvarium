//! Pure Rust port of `app/src/agent/wording.ts`.
//! Deterministic PlanLab-aligned chat wording templates and scenario naming.

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ScenarioNameHint {
    #[serde(default)]
    pub dur: Option<Value>,
    #[serde(default)]
    pub scenario: Option<String>,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub fallback: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TimeImpact {
    pub delta: f64,
    pub before: Value,
    pub after: Value,
}

fn title_case(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut in_word = false;
    for ch in s.chars() {
        if ch.is_whitespace() {
            in_word = false;
            out.push(ch);
        } else if !in_word {
            if ch.is_ascii_alphanumeric() || ch == '_' {
                in_word = true;
                for uc in ch.to_uppercase() {
                    out.push(uc);
                }
            } else {
                out.push(ch);
            }
        } else {
            for lc in ch.to_lowercase() {
                out.push(lc);
            }
        }
    }
    out
}

fn collapse_ws(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn slice_chars(s: &str, max_chars: usize) -> String {
    s.chars().take(max_chars).collect()
}

fn find_ci(haystack: &str, needle: &str) -> Option<usize> {
    let hl = haystack.to_lowercase();
    let nl = needle.to_lowercase();
    hl.find(&nl)
}

fn extract_quoted_after(s: &str, prefix_ci: &str) -> Option<String> {
    let lo = s.to_lowercase();
    let p_lo = prefix_ci.to_lowercase();
    let mut search = 0;
    while let Some(rel) = lo[search..].find(&p_lo) {
        let start = search + rel + p_lo.len();
        let rest = &s[start..];
        let trimmed = rest.trim_start();
        if trimmed.chars().next().is_some_and(|c| c == '\'' || c == '"') {
            let inner = &trimmed[1..];
            if let Some(end) = inner.find(['\'', '"']) {
                return Some(inner[..end].to_string());
            }
        }
        search = start;
    }
    None
}

fn extract_first_digits_before_pct(s: &str) -> Option<String> {
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i].is_ascii_digit() {
            let start = i;
            while i < bytes.len() && bytes[i].is_ascii_digit() {
                i += 1;
            }
            let end = i;
            let mut j = i;
            while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                j += 1;
            }
            if j < bytes.len() && bytes[j] == b'%' {
                return Some(s[start..end].to_string());
            }
        } else {
            i += 1;
        }
    }
    None
}

fn extract_hash_code(s: &str) -> Option<String> {
    let bytes = s.as_bytes();
    for i in 0..bytes.len() {
        if bytes[i] == b'#' && i + 1 < bytes.len() && bytes[i + 1].is_ascii_alphabetic() {
            let mut j = i + 1;
            while j < bytes.len()
                && (bytes[j].is_ascii_alphanumeric() || bytes[j] == b'_' || bytes[j] == b'-')
            {
                j += 1;
            }
            return Some(s[i + 1..j].to_string());
        }
    }
    None
}

fn has_word_ci(s: &str, word: &str) -> bool {
    let lo = s.to_lowercase();
    let w = word.to_lowercase();
    let b = lo.as_bytes();
    let wb = w.as_bytes();
    if wb.is_empty() || b.len() < wb.len() {
        return false;
    }
    for i in 0..=b.len() - wb.len() {
        if &b[i..i + wb.len()] == wb {
            let left = i == 0 || !(b[i - 1].is_ascii_alphanumeric() || b[i - 1] == b'_');
            let right = i + wb.len() == b.len()
                || !(b[i + wb.len()].is_ascii_alphanumeric() || b[i + wb.len()] == b'_');
            if left && right {
                return true;
            }
        }
    }
    false
}

fn extract_digits_after_word_ci(s: &str, word: &str) -> Option<String> {
    let lo = s.to_lowercase();
    let w = word.to_lowercase();
    let pos = lo.find(&w)?;
    let rest = s[pos + w.len()..].trim_start();
    let end = rest
        .bytes()
        .take_while(u8::is_ascii_digit)
        .count();
    (end > 0).then(|| rest[..end].to_string())
}

fn val_str(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        Value::Bool(b) => b.to_string(),
        _ => String::new(),
    }
}

/// Derive a short PlanLab-style scenario title from a user message and optional hints.
#[must_use]
pub fn scenario_name_from(message: Option<&str>, hint: &ScenarioNameHint) -> String {
    let m = message.unwrap_or("");
    let m_lo = m.to_lowercase();

    if let Some(ns_pos) = m_lo.find("new scenario") {
        let after = &m[ns_pos + "new scenario".len()..];
        let trimmed = after.trim_start();
        if let Some(rest) = trimmed.strip_prefix(':') {
            let frag = collapse_ws(rest.trim());
            let frag_lo = frag.to_lowercase();
            let starts_add = frag_lo.starts_with("add activity called")
                || frag_lo.starts_with("add an activity called")
                || frag_lo.starts_with("add '")
                || frag_lo.starts_with("add \"");
            if starts_add
                && let Some(nm) = extract_quoted_after(&frag, "called")
                    .or_else(|| extract_quoted_after(&frag, "add"))
            {
                let base = title_case(&nm);
                if frag_lo.contains("each zone") || frag_lo.contains("each child") {
                    return format!("Add {base} Activity");
                }
                return match hint.dur.as_ref().filter(|v| !v.is_null()) {
                    Some(d) => format!("{base} {} Days", val_str(d)),
                    None => base,
                };
            }
            let mut short = frag.clone();
            for marker in ["it takes", "and goes between", "between"] {
                if let Some(idx) = find_ci(&short, marker) {
                    short.truncate(idx);
                }
            }
            let short = slice_chars(&collapse_ws(short.trim()), 48);
            let chosen = if short.is_empty() {
                slice_chars(&frag, 48)
            } else {
                short
            };
            return title_case(&chosen);
        }
    }

    if let Some(sc) = hint.scenario.as_deref().filter(|s| !s.is_empty()) {
        return sc.to_string();
    }
    if m_lo.contains("inspect equipment")
        && (m_lo.contains("each child") || m_lo.contains("between"))
    {
        return "Inspect Equipment 2 Days".to_string();
    }
    if m_lo.contains("take ground cores") || m_lo.contains("ground cores") {
        return "Add Ground Cores Activity".to_string();
    }
    if let Some(p_idx) = m_lo.find("productivity")
        && let Some(pct) = extract_digits_after_word_ci(&m[p_idx..], "down")
    {
        let code = extract_hash_code(m)
            .map(|c| title_case(&c))
            .unwrap_or_else(|| "Scope".to_string());
        return format!("{code} Productivity Down {pct}%");
    }
    if m_lo.contains("clear ground")
        && let Some(pct) = extract_first_digits_before_pct(m)
        && (m_lo.contains("add") || m_lo.contains("increase"))
    {
        return format!("Clear Ground {pct}% Longer");
    }
    if let Some(pct) = extract_first_digits_before_pct(m)
        && (has_word_ci(m, "add")
            || has_word_ci(m, "increase")
            || m_lo.contains("% to the duration"))
    {
        let code = extract_hash_code(m).or_else(|| {
            let idx = m_lo.find("all ")?;
            let rest = &m[idx + 4..];
            let activ = rest.to_lowercase().find(" activ")?;
            let cand = rest[..activ].trim().trim_matches(|c| c == '\'' || c == '"');
            (cand.len() >= 3).then(|| cand.to_string())
        });
        let label = code
            .map(|c| title_case(c.trim()))
            .unwrap_or_else(|| "Scope".to_string());
        return format!("{label} {pct}% Longer");
    }
    if let Some(r_idx) = m_lo.find("reduce")
        && let Some(pct) = extract_first_digits_before_pct(&m[r_idx..])
    {
        let label = extract_hash_code(m)
            .map(|c| title_case(&c))
            .unwrap_or_else(|| "Duration".to_string());
        return format!("{label} {pct}% Shorter");
    }
    if m_lo.contains("fix open ends")
        || m_lo.contains("fix housekeeping")
        || m_lo.contains("schedule assurance")
    {
        return "Schedule Housekeeping".to_string();
    }
    if let Some(nm) = hint.name.as_deref().filter(|s| !s.is_empty())
        && let Some(d) = hint.dur.as_ref().filter(|v| !v.is_null())
    {
        return format!("{} {} Days", title_case(nm), val_str(d));
    }
    hint.fallback
        .as_deref()
        .filter(|s| !s.is_empty())
        .unwrap_or("Agent edits")
        .to_string()
}

/// AST-005: merge an accepted change-set entry into scenarios or active draft.
#[must_use]
pub fn accept_into(
    scenarios: &[Value],
    active_id: Option<&str>,
    entry: &Value,
    draft: bool,
) -> Value {
    if !draft {
        let mut next = scenarios.to_vec();
        next.push(entry.clone());
        return json!({
            "scenarios": next,
            "activeId": entry.get("id").cloned().unwrap_or(Value::Null),
            "name": entry.get("name").cloned().unwrap_or(Value::Null),
        });
    }
    let Some(aid) = active_id else {
        return json!({ "scenarios": scenarios, "activeId": Value::Null, "name": Value::Null });
    };
    let Some(cur) = scenarios
        .iter()
        .find(|s| s.get("id").and_then(Value::as_str) == Some(aid))
    else {
        return json!({ "scenarios": scenarios, "activeId": Value::Null, "name": Value::Null });
    };
    let cur_name = cur.get("name").cloned().unwrap_or(Value::Null);
    let next: Vec<Value> = scenarios
        .iter()
        .map(|s| {
            if s.get("id").and_then(Value::as_str) == Some(aid) {
                let mut cloned = s.clone();
                if let Some(obj) = cloned.as_object_mut() {
                    for k in ["project", "order", "orderRule", "wasLeveled"] {
                        if let Some(v) = entry.get(k) {
                            obj.insert(k.to_string(), v.clone());
                        }
                    }
                }
                cloned
            } else {
                s.clone()
            }
        })
        .collect();
    json!({
        "scenarios": next,
        "activeId": aid,
        "name": cur_name,
    })
}

#[must_use]
pub fn estimated_impact_line(impact: Option<&TimeImpact>, unit: &str) -> Option<String> {
    let imp = impact?;
    let sign = if imp.delta >= 0.0 { "+" } else { "−" };
    let abs = imp.delta.abs();
    let abs_str = if abs.fract() == 0.0 {
        format!("{}", abs as i64)
    } else {
        format!("{abs}")
    };
    Some(format!(
        "Estimated time impact: {}{unit} → {}{unit} ({sign}{abs_str}{unit})",
        val_str(&imp.before),
        val_str(&imp.after)
    ))
}

#[must_use]
pub fn greeting_text() -> &'static str {
    "Hello! I am Skedy. Talk to me to find information or edit the schedule by sending a message below."
}

#[must_use]
pub fn edits_proposed_line(n: usize) -> String {
    format!("{n} Edits proposed")
}

#[must_use]
pub fn edits_accepted_line(n: usize) -> String {
    format!("{n} Edits accepted")
}

#[must_use]
pub fn diagnose_driving_wording(target_label: &str, driver_label: &str) -> String {
    format!(
        "The completion of {driver_label} is driving the start date of {target_label}. Would you like to see the driving path?"
    )
}

#[must_use]
pub fn compress_intro(target_label: &str) -> String {
    format!(
        "I've identified the activity {target_label} as the target activity. To determine which activities need to be accelerated, I've looked at its predecessors in its driving path. For each of these predecessors, I've calculated which need to be accelerated to meet your goal."
    )
}

#[must_use]
pub fn compress_reduce_line(id: &str, before: &Value, after: &Value) -> String {
    format!(
        "Reduce #{id} from {} days to {} days",
        val_str(before),
        val_str(after)
    )
}

#[must_use]
pub fn code_identified(code: &str, n: usize) -> String {
    if n == 1 {
        format!("I've identified 1 activity with the code #{code}.")
    } else {
        format!("I've identified the activity code #{code} in your query.")
    }
}

#[must_use]
pub fn bulk_find_name(name: &str, n: usize) -> String {
    format!(
        "I will find all {name} activities and get their current durations.\nFound {n} activities by filtering activities with name {name}."
    )
}

#[must_use]
pub fn bulk_increase_pct(name: &str, n: usize, pct: &Value) -> String {
    format!(
        "Increasing the duration of all {n} {name} activities by {}%.",
        val_str(pct)
    )
}

#[must_use]
pub fn reduce_pct_line(scope: &str, pct: &Value) -> String {
    format!("I will reduce the duration of {scope} by {}%.", val_str(pct))
}

#[must_use]
pub fn add_multi_prereq_wording(before_name: &str, new_name: &str, after_name: &str) -> String {
    format!(
        "I will add a prerequisite from {before_name} to {new_name}, and another prerequisite from {new_name} to {after_name}."
    )
}

#[must_use]
pub fn add_multi_zone_wording(
    name: &str,
    root: Option<&str>,
    dur: &Value,
    before_name: &str,
    after_name: &str,
) -> String {
    let scope = match root.filter(|s| !s.is_empty()) {
        Some(r) => format!("#{r}"),
        None => "each group".to_string(),
    };
    format!(
        "I will now add an activity called '{name}' to each Zone within {scope}. This new activity will take {} days and will be scheduled between '{before_name}' and '{after_name}'.",
        val_str(dur)
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scenario_naming_and_impact() {
        assert_eq!(
            scenario_name_from(
                Some("New scenario: add activity called 'QA Check' to each zone"),
                &ScenarioNameHint::default()
            ),
            "Add Qa Check Activity"
        );
        assert_eq!(
            scenario_name_from(
                Some("Reduce #piling by 20%"),
                &ScenarioNameHint::default()
            ),
            "Piling 20% Shorter"
        );
        assert_eq!(
            estimated_impact_line(
                Some(&TimeImpact {
                    delta: -5.0,
                    before: json!(120),
                    after: json!(115)
                }),
                "d"
            ),
            Some("Estimated time impact: 120d → 115d (−5d)".to_string())
        );
    }
}
