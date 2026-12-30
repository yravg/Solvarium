//! Pure Rust port of `app/src/agent/insights.ts`.
//!
//! Deterministic insight-card constants, overview intent detection (`wants_overview`),
//! session agent-history check (`has_agent_history`), and markdown assembly.

use serde::{Deserialize, Serialize};
use serde_json::Value;

pub const INSIGHT_QUESTIONS: &[(&str, &str)] = &[
    ("critical", "Show critical path"),
    ("health", "Show DCMA schedule health"),
    ("drag", "Which activity has the most drag?"),
    ("overload", "How many overloaded resource-days are there?"),
];

pub const EXTRA_QUESTIONS: &[(&str, &str)] = &[
    ("float", "Which activities have zero float?"),
    ("crash", "Which activities are worth crashing?"),
];

pub const DEFAULT_PICK: &[&str] = &["critical", "health", "drag", "resources"];
pub const OVERVIEW_PICK: &[&str] = &["critical", "health", "drag", "resources", "float"];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct InsightItem {
    pub id: String,
    pub title: String,
    pub q: Option<String>,
    pub lines: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InsightsBundle {
    pub items: Vec<InsightItem>,
    pub start_here: String,
    pub markdown: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct InsightFacts {
    pub blocked: bool,
    pub fail: String,
    pub over: bool,
    pub drag: String,
}

fn tokenize_ascii_words(s: &str) -> Vec<String> {
    let mut words = Vec::new();
    let mut cur = String::new();
    for ch in s.chars() {
        if ch.is_ascii_alphanumeric() || ch == '_' {
            cur.push(ch.to_ascii_lowercase());
        } else if !cur.is_empty() {
            words.push(std::mem::take(&mut cur));
        }
    }
    if !cur.is_empty() {
        words.push(cur);
    }
    words
}

/// Mirrors `wantsOverview(msg)`: detects broad "analyze/review/overview this schedule" prompts
/// without `#` mentions (EN + ID).
#[must_use]
pub fn wants_overview(msg: &str) -> bool {
    if msg.contains('#') {
        return false;
    }
    let words = tokenize_ascii_words(msg);
    let has_verb = words.iter().enumerate().any(|(i, w)| {
        matches!(
            w.as_str(),
            "analyze"
                | "analyse"
                | "analyzing"
                | "analysing"
                | "review"
                | "assess"
                | "evaluate"
                | "overview"
                | "summarize"
                | "summarise"
                | "check"
                | "insight"
                | "insights"
                | "analisa"
                | "analisis"
                | "tinjau"
        ) || (matches!(w.as_str(), "analysis" | "summary")
            && words.get(i + 1).is_some_and(|n| n == "of"))
            || (w == "look" && words.get(i + 1).is_some_and(|n| n == "at"))
    });
    if !has_verb {
        return false;
    }
    words.iter().any(|w| {
        matches!(
            w.as_str(),
            "schedule"
                | "programme"
                | "program"
                | "project"
                | "plan"
                | "xer"
                | "file"
                | "this"
                | "it"
                | "jadwal"
                | "proyek"
        )
    })
}

/// Mirrors `hasAgentHistory(sessions, tag)`.
#[must_use]
pub fn has_agent_history(sessions: &[Value], project: &str, version: &str) -> bool {
    sessions.iter().any(|s| {
        let sp = s.get("project").and_then(Value::as_str).unwrap_or("");
        let sv = s.get("version").and_then(Value::as_str).unwrap_or("");
        if sp != project || sv != version {
            return false;
        }
        s.get("turns")
            .and_then(Value::as_array)
            .is_some_and(|turns| {
                turns
                    .iter()
                    .any(|t| t.get("role").and_then(Value::as_str) == Some("agent"))
            })
    })
}

/// Compute the deterministic `**Start here:** ...` recommendation from insight facts.
#[must_use]
pub fn start_here_from_facts(facts: &InsightFacts) -> String {
    if facts.blocked {
        return "**Start here:** break the precedence loop; nothing else is reliable until the schedule solves.".to_string();
    }
    if let Some(rest) = facts.fail.strip_prefix("FAIL — ")
        && let Some((first, _)) = rest.split_once(':')
        && !first.is_empty()
    {
        return format!(
            "**Start here:** fix \"{first}\", the worst failing health check; say \"Show DCMA schedule health\" for the list."
        );
    }
    if facts.over {
        return "**Start here:** the plan is not resource-feasible; say \"Level resources\" to resolve it.".to_string();
    }
    if !facts.drag.is_empty() {
        let head = facts.drag.split(':').next().unwrap_or("");
        return format!(
            "**Start here:** {head} carries the most drag, so shortening it moves the finish."
        );
    }
    "**Start here:** ask \"Which activities are critical?\" or pick a task preset in History."
        .to_string()
}

/// Assemble the insights markdown bundle (`assemble(project, items, startHere)`).
#[must_use]
pub fn assemble_insights(
    project_name: Option<&str>,
    items: Vec<InsightItem>,
    start_here: String,
) -> InsightsBundle {
    let name = project_name
        .filter(|s| !s.is_empty())
        .unwrap_or("this project");
    let head =
        format!("**Insights for {name}** · generated from the schedule rules; nothing was changed");
    let mut parts = Vec::with_capacity(items.len() + 2);
    parts.push(head);
    for item in &items {
        parts.push(format!("**{}**\n{}", item.title, item.lines.join("\n")));
    }
    parts.push(start_here.clone());
    let markdown = parts.join("\n\n");
    InsightsBundle {
        items,
        start_here,
        markdown,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn overview_and_history_checks() {
        assert!(wants_overview("Analyze this schedule"));
        assert!(wants_overview("Tolong analisa jadwal ini"));
        assert!(!wants_overview("Analyze #A10 schedule"));
        assert!(!wants_overview("What is the weather?"));

        let sessions = vec![json!({
            "project": "p1",
            "version": "v1",
            "turns": [{ "role": "user" }, { "role": "agent" }]
        })];
        assert!(has_agent_history(&sessions, "p1", "v1"));
        assert!(!has_agent_history(&sessions, "p1", "v2"));
    }

    #[test]
    fn start_here_priority_order() {
        assert!(
            start_here_from_facts(&InsightFacts {
                blocked: true,
                ..Default::default()
            })
            .contains("precedence loop")
        );
        assert!(
            start_here_from_facts(&InsightFacts {
                fail: "FAIL — Missing Logic: 4 activities".to_string(),
                ..Default::default()
            })
            .contains("fix \"Missing Logic\"")
        );
    }
}
