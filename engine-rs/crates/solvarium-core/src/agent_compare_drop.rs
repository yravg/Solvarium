//! Dropped-file compare routing & data-date ordering
//! (port of `app/src/agent/compareDrop.ts`).
//!
//! Pure, zero-panic, zero external deps.

use serde::{Deserialize, Serialize};

pub const DEFAULT_Q: &str = "What changed since last update?";

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ActiveProjectInfo {
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub code: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProjectUpdateMatch {
    #[serde(rename = "projectId")]
    pub project_id: String,
    #[serde(default)]
    pub code: Option<String>,
    #[serde(default)]
    pub blocked: bool,
    #[serde(default)]
    pub shared: usize,
    #[serde(default)]
    pub total: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DatedRevision {
    pub key: String,
    #[serde(rename = "dataDate", default)]
    pub data_date: Option<String>,
}

/// Route a dropped schedule as `'update'` (later revision of active project) or `'apart'`.
#[must_use]
pub fn compare_route(
    active: Option<&ActiveProjectInfo>,
    matched: Option<&ProjectUpdateMatch>,
) -> &'static str {
    let Some(a) = active else {
        return "apart";
    };
    let Some(m) = matched else {
        return "apart";
    };
    if m.blocked {
        return "apart";
    }
    match a.id.as_deref() {
        Some(aid) if aid == m.project_id => "update",
        _ => "apart",
    }
}

/// Order two revisions with the older `dataDate` first; `a` stays first on a tie or missing date.
#[must_use]
pub fn by_data_date(a: DatedRevision, b: DatedRevision) -> (DatedRevision, DatedRevision) {
    let da: String = a
        .data_date
        .as_deref()
        .unwrap_or("")
        .chars()
        .take(10)
        .collect();
    let db: String = b
        .data_date
        .as_deref()
        .unwrap_or("")
        .chars()
        .take(10)
        .collect();
    if !da.is_empty() && !db.is_empty() && db < da {
        (b, a)
    } else {
        (a, b)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn routes_and_orders_by_data_date() {
        let act = ActiveProjectInfo {
            id: Some("p1".into()),
            code: Some("PRJ-1".into()),
        };
        let m_ok = ProjectUpdateMatch {
            project_id: "p1".into(),
            blocked: false,
            ..Default::default()
        };
        let m_blk = ProjectUpdateMatch {
            project_id: "p1".into(),
            blocked: true,
            ..Default::default()
        };
        assert_eq!(compare_route(Some(&act), Some(&m_ok)), "update");
        assert_eq!(compare_route(Some(&act), Some(&m_blk)), "apart");
        assert_eq!(compare_route(None, Some(&m_ok)), "apart");

        let (first, second) = by_data_date(
            DatedRevision {
                key: "newer".into(),
                data_date: Some("2026-08-15T00:00:00Z".into()),
            },
            DatedRevision {
                key: "older".into(),
                data_date: Some("2026-07-01".into()),
            },
        );
        assert_eq!(first.key, "older");
        assert_eq!(second.key, "newer");
    }
}
