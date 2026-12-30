//! Pure Rust port of `app/src/agent/scheduleApi.ts`.
//!
//! Typed schedule API contract (`CHAT_SCHEDULE_API`, `PLAN_KEYS`) and change-set /
//! propose / commit validators gated by `agent_tiers::tool_gate`.

use serde_json::Value;

use crate::agent_tiers::tool_gate;

pub const PLAN_KEYS: &[&str] = &[
    "project",
    "baseline",
    "leveled",
    "levelEvents",
    "order",
    "orderRule",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ScheduleApiMethodSpec {
    pub name: &'static str,
    pub args: &'static str,
    pub returns: &'static str,
}

pub const CHAT_SCHEDULE_API: &[ScheduleApiMethodSpec] = &[
    ScheduleApiMethodSpec {
        name: "read",
        args: "()",
        returns: "a frozen copy of the open project (activities and resources copied, calendars shared)",
    },
    ScheduleApiMethodSpec {
        name: "cpm",
        args: "(project = open project)",
        returns: "the CPM of the engine: { ok, makespan, makespanWd, ES, EF, LS, LF, TF, critical } or { ok: false, error }",
    },
    ScheduleApiMethodSpec {
        name: "level",
        args: "(order = current order, project = open project)",
        returns: "the resource-levelled plan of the Level button",
    },
    ScheduleApiMethodSpec {
        name: "levelAsync",
        args: "(order = current order, project = open project)",
        returns: "a promise of the same plan, made off the page from 2,000 activities",
    },
    ScheduleApiMethodSpec {
        name: "order",
        args: "(project, rule = \"LST\")",
        returns: "[id] priority order",
    },
    ScheduleApiMethodSpec {
        name: "crashWhatIf",
        args: "(activityId: string, cutDays: number)",
        returns: "the finish with that activity shortened, on the current order",
    },
    ScheduleApiMethodSpec {
        name: "costs",
        args: "(project, result)",
        returns: "{ total, ... }",
    },
    ScheduleApiMethodSpec {
        name: "drag",
        args: "(mode = \"cpm\")",
        returns: "the drag table of the Drag Lab: { rows: [{ id, name, drag, dragWd, dragCost }] }",
    },
    ScheduleApiMethodSpec {
        name: "calendar",
        args: "(id: string, name: string, week: [7 x 0 | 1], day0: number, horizon: number, options?)",
        returns: "a working calendar of the engine",
    },
    ScheduleApiMethodSpec {
        name: "wdBetween",
        args: "(calendar, fromDay: number, toDay: number)",
        returns: "working days of the calendar between two days",
    },
    ScheduleApiMethodSpec {
        name: "constraintTypes",
        args: "()",
        returns: "[string] the constraint types the engine solves",
    },
    ScheduleApiMethodSpec {
        name: "demo",
        args: "()",
        returns: "the built-in construction project (the accuracy benchmark runs on it)",
    },
    ScheduleApiMethodSpec {
        name: "optimize",
        args: "(iterations?: number)",
        returns: "undefined; starts the Optimize search of the header, the result is written by the app",
    },
    ScheduleApiMethodSpec {
        name: "levelSpiderAsync",
        args: "(project = open project)",
        returns: "a promise of the Spider RSC run of that project, made off the page",
    },
    ScheduleApiMethodSpec {
        name: "relevelSpider",
        args: "(changeSet, by = \"planner\", run = none)",
        returns: "undefined; the Spider RSC plan levelled again (or the run handed in), written through commit",
    },
    ScheduleApiMethodSpec {
        name: "propose",
        args: "(proposal: { summary: string, edits | rows: [object] })",
        returns: "the proposal with its impact, status pending (nothing is applied)",
    },
    ScheduleApiMethodSpec {
        name: "commit",
        args: "(changeSet: { label: string, edits: [object] }, plan: { project?, baseline?, leveled?, levelEvents?, order?, orderRule? }, by = \"planner\")",
        returns: "undefined; the planner only (tier T2)",
    },
];

/// Validate a change-set `{ label: non-empty string, edits: array }`.
/// Returns `None` if valid, or `Some(error_message)`.
#[must_use]
pub fn validate_change_set(cs: &Value) -> Option<&'static str> {
    let Some(obj) = cs.as_object() else {
        return Some("a change set is an object");
    };
    let label_ok = obj
        .get("label")
        .and_then(Value::as_str)
        .is_some_and(|s| !s.trim().is_empty());
    if !label_ok {
        return Some("a change set needs a label");
    }
    if !obj.get("edits").is_some_and(Value::is_array) {
        return Some("a change set needs an edits array");
    }
    None
}

/// Validate a `propose(proposal)` call payload.
pub fn validate_propose(proposal: &Value) -> Result<(), String> {
    let summary = proposal.get("summary").cloned().unwrap_or(Value::Null);
    let edits = proposal
        .get("edits")
        .or_else(|| proposal.get("rows"))
        .cloned()
        .unwrap_or_else(|| Value::Array(Vec::new()));
    let cs = serde_json::json!({ "label": summary, "edits": edits });
    if let Some(e) = validate_change_set(&cs) {
        return Err(format!("propose: {e}"));
    }
    Ok(())
}

/// Validate a `commit(changeSet, plan, by)` call payload and caller tier.
pub fn validate_commit(cs: &Value, plan: &Value, by: &str) -> Result<(), String> {
    if let Some(e) = validate_change_set(cs) {
        return Err(format!("commit: {e}"));
    }
    let Some(pobj) = plan.as_object() else {
        return Err(format!(
            "commit(changeSet, plan): plan holds only {}",
            PLAN_KEYS.join(", ")
        ));
    };
    if !pobj.keys().all(|k| PLAN_KEYS.contains(&k.as_str())) {
        return Err(format!(
            "commit(changeSet, plan): plan holds only {}",
            PLAN_KEYS.join(", ")
        ));
    }
    if let Some(proj) = pobj.get("project")
        && !proj.get("activities").is_some_and(Value::is_array)
    {
        return Err("commit: plan.project is a project".to_string());
    }
    if !tool_gate("commit", by).ok {
        return Err("commit: only the planner commits".to_string());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn validates_change_sets_and_commit_gates() {
        assert_eq!(
            validate_change_set(&Value::Null),
            Some("a change set is an object")
        );
        assert_eq!(
            validate_change_set(&json!({ "label": "  ", "edits": [] })),
            Some("a change set needs a label")
        );
        assert_eq!(
            validate_change_set(&json!({ "label": "Fix", "edits": "bad" })),
            Some("a change set needs an edits array")
        );
        assert_eq!(
            validate_change_set(&json!({ "label": "Fix", "edits": [] })),
            None
        );
        assert!(
            validate_commit(
                &json!({ "label": "Fix", "edits": [] }),
                &json!({ "project": { "activities": [] } }),
                "planner"
            )
            .is_ok()
        );
        assert!(
            validate_commit(
                &json!({ "label": "Fix", "edits": [] }),
                &json!({ "project": { "activities": [] } }),
                "model"
            )
            .is_err()
        );
    }
}
