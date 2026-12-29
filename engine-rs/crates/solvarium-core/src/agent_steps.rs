//! Agent processing-step log builder, match-group builder, elapsed formatter & chat mode filter
//! (port of `app/src/agent/steps.ts`).
//!
//! Pure, zero-panic, zero external deps.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

pub const CHAT_MODES: &[&str] = &["ask", "plan", "agent"];
const STEP_GAP_MS: i64 = 260;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProcessingStep {
    pub id: String,
    pub label: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mono: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub team: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub merge: Option<bool>,
    #[serde(rename = "elapsedMs")]
    pub elapsed_ms: i64,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct BuildStepsOptions {
    #[serde(rename = "templateId")]
    pub template_id: String,
    #[serde(default)]
    pub chip_labels: Vec<String>,
    #[serde(rename = "hasProposal", default)]
    pub has_proposal: bool,
    #[serde(rename = "isEdit", default)]
    pub is_edit: bool,
    #[serde(rename = "elapsedMs", default)]
    pub elapsed_ms: Option<i64>,
    #[serde(default)]
    pub structural: bool,
    #[serde(default)]
    pub mode: Option<String>,
    #[serde(default)]
    pub worker_id: Option<String>,
    #[serde(default)]
    pub worker_name: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MatchGroupItem {
    pub id: String,
    pub label: String,
    pub detail: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MatchGroup {
    pub key: String,
    pub label: String,
    pub count: i64,
    pub items: Vec<MatchGroupItem>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MatchGroupInput {
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub count: i64,
    #[serde(default)]
    pub ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct StepActivityRef {
    pub id: String,
    pub name: String,
    pub dur: i64,
    #[serde(default)]
    pub wbs: String,
}

#[must_use]
pub fn build_processing_steps(opts: &BuildStepsOptions) -> Vec<ProcessingStep> {
    let filter_detail = if opts.chip_labels.is_empty() {
        "whole schedule".to_string()
    } else {
        opts.chip_labels.join(", ")
    };
    let mut raw: Vec<ProcessingStep> = vec![
        ProcessingStep {
            id: "pq".into(),
            label: "Processing query".into(),
            mono: None,
            detail: None,
            team: None,
            merge: None,
            elapsed_ms: 0,
        },
        ProcessingStep {
            id: "cls".into(),
            label: "Classifying your request".into(),
            mono: None,
            detail: None,
            team: None,
            merge: None,
            elapsed_ms: 0,
        },
        ProcessingStep {
            id: "int".into(),
            label: format!("Interpreted query as \"{}\"", opts.template_id),
            mono: Some(true),
            detail: None,
            team: None,
            merge: None,
            elapsed_ms: 0,
        },
        ProcessingStep {
            id: "search".into(),
            label: "Searching through schedule".into(),
            mono: None,
            detail: None,
            team: None,
            merge: None,
            elapsed_ms: 0,
        },
        ProcessingStep {
            id: "filter".into(),
            label: "Filtering schedule".into(),
            mono: None,
            detail: Some(filter_detail),
            team: None,
            merge: None,
            elapsed_ms: 0,
        },
        ProcessingStep {
            id: "analyze".into(),
            label: "Analyzing".into(),
            mono: None,
            detail: None,
            team: None,
            merge: None,
            elapsed_ms: 0,
        },
    ];
    if opts.structural {
        raw.push(ProcessingStep {
            id: "struct".into(),
            label: "Building activity links".into(),
            mono: None,
            detail: None,
            team: None,
            merge: None,
            elapsed_ms: 0,
        });
    }
    if opts.has_proposal || opts.is_edit {
        raw.push(ProcessingStep {
            id: "gen".into(),
            label: "Generating edits".into(),
            mono: None,
            detail: None,
            team: None,
            merge: None,
            elapsed_ms: 0,
        });
    }
    if let Some(ref mode) = opts.mode
        && let Some(rest) = mode.strip_prefix("llm:") {
            raw.insert(
                3,
                ProcessingStep {
                    id: "llm".into(),
                    label: "Asking local model".into(),
                    mono: None,
                    detail: Some(rest.to_string()),
                    team: None,
                    merge: None,
                    elapsed_ms: 0,
                },
            );
        }
    if let Some(ref wid) = opts.worker_id
        && !opts.mode.as_deref().unwrap_or("").starts_with("agent:") {
            let wname = opts.worker_name.as_deref().unwrap_or(wid.as_str());
            raw.push(ProcessingStep {
                id: "team".into(),
                label: format!("{wname} worked on this"),
                mono: None,
                detail: None,
                team: Some(wid.clone()),
                merge: None,
                elapsed_ms: 0,
            });
        }
    if !opts.template_id.is_empty() && opts.has_proposal {
        raw.push(ProcessingStep {
            id: "merge".into(),
            label: "Agents propose, Skedy merges, you accept".into(),
            mono: None,
            detail: None,
            team: None,
            merge: Some(true),
            elapsed_ms: 0,
        });
    }

    let n = raw.len() as i64;
    let total = match opts.elapsed_ms {
        Some(e) if e > 0 => e,
        _ => STEP_GAP_MS * n,
    };
    for (i, step) in raw.iter_mut().enumerate() {
        let computed = ((total as f64) * ((i + 1) as f64) / (n as f64)).round() as i64;
        step.elapsed_ms = computed.max(60);
    }
    raw
}

#[must_use]
pub fn build_match_groups(
    matches: &[MatchGroupInput],
    activities: &[StepActivityRef],
) -> Vec<MatchGroup> {
    if matches.is_empty() {
        return Vec::new();
    }
    let by_id: HashMap<&str, &StepActivityRef> =
        activities.iter().map(|a| (a.id.as_str(), a)).collect();
    matches
        .iter()
        .enumerate()
        .map(|(i, m)| {
            let items = m
                .ids
                .iter()
                .map(|id| match by_id.get(id.as_str()) {
                    Some(a) => MatchGroupItem {
                        id: id.clone(),
                        label: format!("{} {}", a.id, a.name),
                        detail: if a.wbs.is_empty() {
                            format!("{}d", a.dur)
                        } else {
                            format!("{}d · {}", a.dur, a.wbs)
                        },
                    },
                    None => MatchGroupItem {
                        id: id.clone(),
                        label: id.clone(),
                        detail: String::new(),
                    },
                })
                .collect();
            MatchGroup {
                key: format!("mg{i}"),
                label: m.label.clone(),
                count: m.count,
                items,
            }
        })
        .collect()
}

#[must_use]
pub fn format_elapsed(ms: Option<f64>) -> String {
    let Some(ms) = ms else {
        return String::new();
    };
    if !ms.is_finite() {
        return String::new();
    }
    if ms < 1000.0 {
        let rounded = ((ms / 100.0).round() as i64 * 100).max(1);
        format!("{rounded}ms")
    } else {
        format!("{:.1}s", ms / 1000.0)
    }
}

/// Apply `ask` or `plan` chat mode transformation to an agent reply message.
#[must_use]
pub fn mode_reply(msg: &Value, mode: Option<&str>) -> Value {
    let Some(m) = mode else {
        return msg.clone();
    };
    if m != "ask" && m != "plan" {
        return msg.clone();
    }
    let Some(obj) = msg.as_object() else {
        return msg.clone();
    };
    let Some(prop) = obj.get("proposal").filter(|p| !p.is_null()) else {
        return msg.clone();
    };
    let mut out = obj.clone();
    if m == "plan" {
        if let Some(pobj) = prop.as_object() {
            let mut p2 = pobj.clone();
            p2.insert("planOnly".into(), Value::Bool(true));
            out.insert("proposal".into(), Value::Object(p2));
        }
        return Value::Object(out);
    }
    // ask mode: strip proposal, preserve matches, append ask-mode notice
    let prop_val = out.remove("proposal").unwrap_or(Value::Null);
    if (!out.contains_key("matches") || out.get("matches").is_some_and(Value::is_null))
        && let Some(pm) = prop_val.get("matches") {
            out.insert("matches".into(), pm.clone());
        }
    let base_text = out
        .get("text")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .or_else(|| prop_val.get("summary").and_then(Value::as_str))
        .unwrap_or("");
    out.insert(
        "text".into(),
        Value::String(format!(
            "{base_text}\n\nAsk mode: no change is proposed. Switch to Plan or Agent to propose it."
        )),
    );
    Value::Object(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn formats_elapsed_steps_and_mode_reply() {
        assert_eq!(format_elapsed(None), "");
        assert_eq!(format_elapsed(Some(40.0)), "1ms");
        assert_eq!(format_elapsed(Some(350.0)), "400ms");
        assert_eq!(format_elapsed(Some(1450.0)), "1.4s");
        assert_eq!(format_elapsed(Some(1560.0)), "1.6s");

        let steps = build_processing_steps(&BuildStepsOptions {
            template_id: "compress".into(),
            chip_labels: vec!["WBS: Civil".into()],
            has_proposal: true,
            elapsed_ms: Some(1600),
            mode: Some("llm:local".into()),
            ..Default::default()
        });
        assert!(steps.iter().any(|s| s.id == "llm" && s.detail.as_deref() == Some("local")));
        assert!(steps.iter().any(|s| s.id == "merge"));

        let ask = mode_reply(
            &json!({"text": "Cut 2d", "proposal": {"summary": "Cut 2d", "edits": []}}),
            Some("ask"),
        );
        assert!(ask.get("proposal").is_none());
        assert!(ask["text"].as_str().unwrap().contains("Ask mode:"));
    }
}
