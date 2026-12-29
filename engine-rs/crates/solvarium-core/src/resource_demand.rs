//! Fast resource-demand detection (port of `app/src/engine/resourceDemand.ts`).
//!
//! Pure, zero-panic check determining whether a day-grid project has any positive
//! resource demand on a live (non-LOE, non-Complete) activity.

use std::collections::HashSet;

use serde_json::Value;

/// Returns `true` if at least one active/planned non-LOE activity has positive
/// remaining/original duration and positive demand on a declared project resource.
/// Never panics on malformed or partial JSON inputs.
#[must_use]
pub fn has_resource_demand(project: &Value) -> bool {
    let Some(obj) = project.as_object() else {
        return false;
    };
    let Some(resources) = obj.get("resources").and_then(Value::as_array) else {
        return false;
    };
    if resources.is_empty() {
        return false;
    }
    let Some(activities) = obj.get("activities").and_then(Value::as_array) else {
        return false;
    };

    let mut rset: HashSet<&str> = HashSet::with_capacity(resources.len());
    for r in resources {
        if let Some(id) = r.get("id").and_then(Value::as_str)
            && !id.is_empty()
        {
            rset.insert(id);
        }
    }
    if rset.is_empty() {
        return false;
    }

    for a in activities {
        let Some(aobj) = a.as_object() else {
            continue;
        };
        if aobj.get("kind").and_then(Value::as_str) == Some("LOE") {
            continue;
        }
        let status = aobj.get("status").and_then(Value::as_str);
        if status == Some("Complete") {
            continue;
        }
        let d = if status == Some("Active") {
            let rem = aobj
                .get("remain")
                .and_then(Value::as_f64)
                .or_else(|| aobj.get("dur").and_then(Value::as_f64))
                .unwrap_or(0.0);
            rem.max(0.0)
        } else {
            aobj.get("dur").and_then(Value::as_f64).unwrap_or(0.0)
        };
        if !d.is_finite() || d <= 0.0 {
            continue;
        }
        let Some(req) = aobj.get("req").and_then(Value::as_object) else {
            continue;
        };
        for (rid, u) in req {
            if rset.contains(rid.as_str())
                && let Some(n) = u.as_f64()
                && n > 0.0
            {
                return true;
            }
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn detects_demand_and_ignores_complete_or_loe() {
        assert!(!has_resource_demand(&Value::Null));
        let p_none = json!({
            "resources": [{ "id": "R1" }],
            "activities": [
                { "id": "A1", "kind": "LOE", "dur": 5, "req": { "R1": 2 } },
                { "id": "A2", "status": "Complete", "dur": 5, "req": { "R1": 2 } },
                { "id": "A3", "status": "Active", "dur": 5, "remain": 0, "req": { "R1": 2 } }
            ]
        });
        assert!(!has_resource_demand(&p_none));

        let p_yes = json!({
            "resources": [{ "id": "R1" }],
            "activities": [
                { "id": "A1", "status": "Active", "dur": 5, "remain": 2, "req": { "R1": 1 } }
            ]
        });
        assert!(has_resource_demand(&p_yes));
    }
}
