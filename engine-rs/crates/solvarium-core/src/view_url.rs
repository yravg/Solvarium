//! Pure Rust port of `app/src/state/viewUrl.ts` (UI-002 / UX-08 / AUD2).
//! Canonical URL hash names, tab/sub-tab alias resolution, and 404 fallback.

use serde::{Deserialize, Serialize};

pub const TABS: &[&str] = &[
    "home",
    "projects",
    "dash",
    "gantt",
    "data",
    "agent",
    "models",
    "settings",
    "team",
    "sim",
    "how",
    "drag",
    "valid",
    "assurance",
    "forensics",
    "risk",
    "timecost",
    "reports",
    "planlab",
    "benchmark",
    "contract",
    "addins",
    "community",
    "tutorials",
    "teamchat",
    "mobile",
];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ResolvedTab {
    pub tab: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sub: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unknown: Option<bool>,
}

/// Public hash name for an internal tab key.
#[must_use]
pub fn hash_name(tab: &str) -> String {
    match tab {
        "dash" => "dashboard",
        "valid" => "validation",
        "sim" => "simulate",
        "how" => "how-it-works",
        "drag" => "solvadrag",
        "assurance" => "solvahealth",
        "forensics" => "solvaforensic",
        "risk" => "solvarisk",
        "timecost" => "solvacost",
        other => other,
    }
    .to_string()
}

fn tab_alias(k: &str) -> Option<&'static str> {
    match k {
        "project" | "plan" => Some("projects"),
        "dcma" | "validation" => Some("valid"),
        "timeline" | "schedule" => Some("gantt"),
        "time-cost" | "resources" | "solvacost" => Some("timecost"),
        "analyse" | "solvahealth" => Some("assurance"),
        "assist" => Some("agent"),
        "report" => Some("reports"),
        "dashboard" => Some("dash"),
        "simulate" => Some("sim"),
        "how-it-works" => Some("how"),
        "solvadrag" => Some("drag"),
        "solvaforensic" => Some("forensics"),
        "solvarisk" => Some("risk"),
        _ => None,
    }
}

fn sub_alias(k: &str) -> Option<(&'static str, &'static str)> {
    match k {
        "portfolio" => Some(("projects", "portfolio")),
        "weather" => Some(("risk", "weather")),
        "network" => Some(("timecost", "network")),
        "compare" => Some(("forensics", "compare")),
        "tia" => Some(("forensics", "tia")),
        _ => None,
    }
}

/// Resolve any tab/hash/alias name into a canonical tab (and optional sub-tab),
/// or `{ tab: "notfound", unknown: true }` for unrecognized routes.
#[must_use]
pub fn resolve_tab(t: Option<&str>) -> ResolvedTab {
    let k = t.unwrap_or("").to_lowercase();
    if TABS.contains(&k.as_str()) {
        return ResolvedTab {
            tab: k,
            sub: None,
            unknown: None,
        };
    }
    if let Some(target) = tab_alias(&k) {
        return ResolvedTab {
            tab: target.to_string(),
            sub: None,
            unknown: None,
        };
    }
    if let Some((tab, sub)) = sub_alias(&k) {
        return ResolvedTab {
            tab: tab.to_string(),
            sub: Some(sub.to_string()),
            unknown: None,
        };
    }
    ResolvedTab {
        tab: "notfound".to_string(),
        sub: None,
        unknown: Some(true),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_tabs_aliases_and_subtabs() {
        assert_eq!(hash_name("assurance"), "solvahealth");
        assert_eq!(hash_name("gantt"), "gantt");
        assert_eq!(resolve_tab(Some("SolvaHealth")).tab, "assurance");
        assert_eq!(
            resolve_tab(Some("tia")),
            ResolvedTab {
                tab: "forensics".to_string(),
                sub: Some("tia".to_string()),
                unknown: None,
            }
        );
        assert_eq!(resolve_tab(Some("does-not-exist")).unknown, Some(true));
        assert_eq!(resolve_tab(None).unknown, Some(true));
    }
}
