//! Pure Rust port of `app/src/agent/projectSummary.ts`.
//! Lightweight schedule grounding summary, soft activity-code inference,
//! repeating WBS parade-pattern detection, and cross-WBS interface detection.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::Value;

const STOP_WORDS: &[&str] = &[
    "with", "from", "that", "this", "zone", "area", "works", "work", "phase", "site", "bulk",
    "and", "the", "for",
];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SoftCodeEntry {
    pub id: String,
    pub label: String,
    pub short: Option<String>,
    pub kind: String,
    pub count: usize,
    pub insert: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ProjectSummaryResult {
    pub text: String,
    pub wbs: Vec<String>,
    pub codes: Vec<String>,
    #[serde(rename = "activityCount")]
    pub activity_count: usize,
    pub patterns: Vec<String>,
    pub interfaces: Vec<String>,
}

fn is_short_upper(s: &str) -> bool {
    (2..=5).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_uppercase())
}

fn is_short_lower(s: &str) -> bool {
    (2..=5).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_lowercase())
}

fn extract_name_words(name: &str) -> Vec<String> {
    let lo = name.to_lowercase();
    let bytes = lo.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i].is_ascii_lowercase() {
            let start = i;
            i += 1;
            while i < bytes.len()
                && (bytes[i].is_ascii_lowercase()
                    || bytes[i].is_ascii_digit()
                    || bytes[i] == b'&'
                    || bytes[i] == b'-')
            {
                i += 1;
            }
            if i - start >= 4 {
                out.push(lo[start..i].to_string());
            }
        } else {
            i += 1;
        }
    }
    out
}

/// Infer soft and seeded activity codes sorted by count desc, id asc.
#[must_use]
pub fn infer_soft_codes(project: &Value) -> Vec<SoftCodeEntry> {
    let acts = project
        .get("activities")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);
    let mut order: Vec<String> = Vec::new();
    let mut counts: HashMap<String, (usize, Option<String>, String)> = HashMap::new();
    let mut seeded_set: HashSet<String> = HashSet::new();

    let mut bump = |id: &str, n: usize, short: Option<&str>, label: Option<&str>| {
        let key = id.to_lowercase();
        if key.is_empty() {
            return;
        }
        if !counts.contains_key(&key) {
            order.push(key.clone());
            counts.insert(
                key.clone(),
                (
                    0,
                    short.map(String::from),
                    label.unwrap_or(&key).to_string(),
                ),
            );
        }
        if let Some(entry) = counts.get_mut(&key) {
            entry.0 += n;
            if let Some(sh) = short {
                entry.1 = Some(sh.to_string());
            }
            if let Some(lb) = label {
                entry.2 = lb.to_string();
            }
        }
    };

    for a in acts {
        let codes: Vec<&str> = a
            .get("codes")
            .and_then(Value::as_array)
            .map(|arr| arr.iter().filter_map(Value::as_str).collect())
            .unwrap_or_default();
        for c in &codes {
            seeded_set.insert(c.to_lowercase());
        }
        let soft_names: Vec<&str> = codes
            .iter()
            .copied()
            .filter(|c| c.len() > 3 || c.bytes().any(|b| b.is_ascii_lowercase()))
            .collect();
        let shorts: Vec<&str> = codes
            .iter()
            .copied()
            .filter(|c| is_short_upper(c))
            .collect();
        if !soft_names.is_empty() || !shorts.is_empty() {
            let primary = if !soft_names.is_empty() {
                &soft_names
            } else {
                &shorts
            };
            let first_short = shorts.first().copied();
            for &sn in primary {
                bump(sn, 1, first_short, Some(sn));
            }
            let first_soft = soft_names.first().copied();
            for &sh in &shorts {
                bump(sh, 0, Some(sh), Some(first_soft.unwrap_or(sh)));
            }
        }
        let name = a.get("name").and_then(Value::as_str).unwrap_or("");
        let mut seen = HashSet::new();
        for w in extract_name_words(name) {
            if STOP_WORDS.contains(&w.as_str()) || !seen.insert(w.clone()) {
                continue;
            }
            bump(&w, 1, None, None);
        }
    }

    let mut out = Vec::new();
    for id in order {
        let Some((cnt, short, label)) = counts.get(&id) else {
            continue;
        };
        let seeded = seeded_set.contains(&id);
        if !seeded && *cnt < 2 {
            continue;
        }
        let final_short = short
            .clone()
            .or_else(|| is_short_lower(&id).then(|| id.to_ascii_uppercase()));
        out.push(SoftCodeEntry {
            id: id.clone(),
            label: if label.is_empty() {
                id.clone()
            } else {
                label.clone()
            },
            short: final_short,
            kind: "code".to_string(),
            count: (*cnt).max(1),
            insert: format!("#{id}"),
        });
    }
    out.sort_by(|a, b| b.count.cmp(&a.count).then_with(|| a.id.cmp(&b.id)));
    out
}

fn parade_stem(name: &str) -> String {
    let mut s = name.to_string();
    // Strip trailing ` — zone X` / ` - elevation Y` / ` building Z`
    let lower = s.to_lowercase();
    for kw in ["zone ", "elevation ", "building "] {
        if let Some(kpos) = lower.rfind(kw) {
            let after = &s[kpos + kw.len()..];
            if !after.is_empty() && after.bytes().all(|b| b.is_ascii_alphanumeric()) {
                let before = s[..kpos].trim_end();
                let stripped = before.trim_end_matches(['—', '-', '–']).trim_end();
                if stripped.len() < before.len() || kpos > 0 {
                    s = stripped.to_string();
                    break;
                }
            }
        }
    }
    s.trim().to_lowercase()
}

/// Detect repeating activity name stems across WBS groups.
#[must_use]
pub fn detect_parade_patterns(project: &Value) -> Vec<String> {
    let acts = project
        .get("activities")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);
    let mut order: Vec<String> = Vec::new();
    let mut by_stem: HashMap<String, (usize, HashSet<String>)> = HashMap::new();
    for a in acts {
        let stem = parade_stem(a.get("name").and_then(Value::as_str).unwrap_or(""));
        if stem.chars().count() < 4 {
            continue;
        }
        let entry = by_stem.entry(stem.clone()).or_insert_with(|| {
            order.push(stem.clone());
            (0, HashSet::new())
        });
        entry.0 += 1;
        let wbs = a
            .get("wbs")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .unwrap_or("_")
            .to_string();
        entry.1.insert(wbs);
    }
    let mut items: Vec<(usize, String)> = Vec::new();
    for stem in order {
        if let Some((n, wbs_set)) = by_stem.get(&stem)
            && *n >= 2
            && !wbs_set.is_empty()
        {
            items.push((*n, format!("{n}× \"{stem}\" across {} WBS", wbs_set.len())));
        }
    }
    items.sort_by_key(|a| std::cmp::Reverse(a.0));
    items.into_iter().take(8).map(|(_, s)| s).collect()
}

/// Detect activities whose predecessors cross WBS boundaries.
#[must_use]
pub fn detect_interfaces(project: &Value) -> Vec<Value> {
    let acts = project
        .get("activities")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);
    let by_id: HashMap<&str, &Value> = acts
        .iter()
        .filter_map(|a| a.get("id").and_then(Value::as_str).map(|id| (id, a)))
        .collect();
    acts.iter()
        .filter(|a| {
            let aw = a
                .get("wbs")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_lowercase();
            if aw.is_empty() {
                return false;
            }
            a.get("preds").and_then(Value::as_array).is_some_and(|ps| {
                ps.iter().any(|p| {
                    let pid = p.get("id").and_then(Value::as_str).unwrap_or("");
                    let Some(pred) = by_id.get(pid) else {
                        return false;
                    };
                    let pw = pred
                        .get("wbs")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_lowercase();
                    !pw.is_empty() && aw != pw
                })
            })
        })
        .cloned()
        .collect()
}

fn val_str(v: Option<&Value>) -> String {
    match v {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        _ => String::new(),
    }
}

/// Build the full grounding summary for a project.
#[must_use]
pub fn build_project_summary(project: &Value) -> ProjectSummaryResult {
    let acts = project
        .get("activities")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);
    let mut wbs = Vec::new();
    let mut seen_wbs = HashSet::new();
    for a in acts {
        if let Some(w) = a
            .get("wbs")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            && seen_wbs.insert(w.to_string())
        {
            wbs.push(w.to_string());
        }
    }
    let res: Vec<String> = project
        .get("resources")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .map(|r| {
                    format!(
                        "{} ({}, cap {})",
                        val_str(r.get("id")),
                        val_str(r.get("name")),
                        val_str(r.get("cap"))
                    )
                })
                .collect()
        })
        .unwrap_or_default();
    let soft = infer_soft_codes(project);
    let codes: Vec<String> = soft.iter().map(|c| c.id.clone()).collect();
    let code_lines: Vec<String> = soft
        .iter()
        .take(16)
        .map(|c| format!("{} ({})", c.id, c.count))
        .collect();
    let patterns = detect_parade_patterns(project);
    let interfaces = detect_interfaces(project);

    let mut lines = Vec::new();
    let pname = project
        .get("name")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .unwrap_or("Untitled");
    lines.push(format!("Project: {pname} — {} activities.", acts.len()));
    if !wbs.is_empty() {
        lines.push(format!("WBS phases: {}", wbs.join(" | ")));
    }
    if !res.is_empty() {
        lines.push(format!("Resources: {}", res.join(", ")));
    }
    if !code_lines.is_empty() {
        lines.push(format!(
            "Activity codes (soft + seeded): {}",
            code_lines.join(", ")
        ));
    }
    if !patterns.is_empty() {
        lines.push(format!("Repeating patterns: {}", patterns.join("; ")));
    }
    if !interfaces.is_empty() {
        let head: Vec<String> = interfaces
            .iter()
            .take(12)
            .map(|x| format!("{} {}", val_str(x.get("id")), val_str(x.get("name"))))
            .collect();
        let more = if interfaces.len() > 12 {
            format!(" (+{})", interfaces.len() - 12)
        } else {
            String::new()
        };
        lines.push(format!(
            "Interfaces (cross-WBS preds): {}{more}",
            head.join("; ")
        ));
    }
    let sample: Vec<String> = acts
        .iter()
        .take(40)
        .map(|a| {
            let w = a
                .get("wbs")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty());
            let w_part = match w {
                Some(ws) => format!(", {ws}"),
                None => String::new(),
            };
            format!(
                "{}={} ({}d{w_part})",
                val_str(a.get("id")),
                val_str(a.get("name")),
                val_str(a.get("dur"))
            )
        })
        .collect();
    lines.push(format!("Sample activities: {}", sample.join("; ")));

    ProjectSummaryResult {
        text: lines.join("\n"),
        wbs,
        codes,
        activity_count: acts.len(),
        patterns,
        interfaces: interfaces
            .into_iter()
            .map(|a| val_str(a.get("id")))
            .collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn summarizes_wbs_codes_parades_and_interfaces() {
        let proj = json!({
            "name": "Tower",
            "resources": [{"id": "CR1", "name": "Crane", "cap": 1}],
            "activities": [
                {"id": "A1", "name": "Pour Concrete - Zone A", "dur": 5, "wbs": "Zone A", "codes": ["CON", "Concrete"], "preds": []},
                {"id": "A2", "name": "Pour Concrete - Zone B", "dur": 5, "wbs": "Zone B", "codes": ["CON"], "preds": [{"id": "A1"}]}
            ]
        });
        let s = build_project_summary(&proj);
        assert_eq!(s.activity_count, 2);
        assert_eq!(s.interfaces, vec!["A2"]);
        assert_eq!(s.patterns, vec!["2× \"pour concrete\" across 2 WBS"]);
    }
}
