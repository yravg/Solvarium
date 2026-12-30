//! Scope guard & rate-limit core for extension host calls
//! (port of `app/src/plugins/guard.ts`).
//!
//! Pure, zero-panic, zero external deps. Uses [`crate::agent_tiers`] and
//! [`crate::plugin_manifest::scope_tier`].

use std::collections::{BTreeMap, HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::agent_tiers::{ToolTier, caller_max, tier_rank};
use crate::plugin_manifest::scope_tier;

pub const WINDOW_MS: i64 = 60_000;

pub const LIMIT_T0: usize = 600;
pub const LIMIT_T1: usize = 60;
pub const LIMIT_T2: usize = 30;
pub const LIMIT_T3: usize = 10;

pub const TX_OPS: &[&str] = &[
    "fields.set",
    "activities.update",
    "links.add",
    "links.remove",
];

pub const COL_OPS: &[&str] = &["insert", "get", "update", "remove", "find"];

pub const PROJECT_WRITES: &[&str] = &["storage.project.set", "storage.project.remove"];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MethodArgSpec {
    pub name: String,
    pub r#type: String,
    #[serde(default)]
    pub optional: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MethodSpec {
    #[serde(default)]
    pub scope: Option<String>,
    #[serde(rename = "writeScope", default)]
    pub write_scope: Option<String>,
    #[serde(default)]
    pub args: Vec<MethodArgSpec>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GuardRefusal {
    pub code: String,
    pub message: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GuardCheckOutcome {
    pub ok: bool,
    pub tier: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<GuardRefusal>,
}

#[must_use]
pub fn default_limits() -> BTreeMap<String, usize> {
    BTreeMap::from([
        ("T0".into(), LIMIT_T0),
        ("T1".into(), LIMIT_T1),
        ("T2".into(), LIMIT_T2),
        ("T3".into(), LIMIT_T3),
    ])
}

/// Does a JSON value fit a schema arg type?
/// Matches `fits(type, v)` in `app/src/plugins/guard.ts`.
#[must_use]
pub fn fits(ty: &str, v: &Value) -> bool {
    if v.is_null() {
        return contains_word(ty, "null") || contains_word(ty, "unknown");
    }
    if ty == "unknown" {
        return true;
    }
    if ty == "string" {
        return v.is_string();
    }
    if ty == "number" {
        return v.as_f64().is_some_and(f64::is_finite);
    }
    if ty == "boolean" {
        return v.is_boolean();
    }
    if ty == "string[]" {
        return v
            .as_array()
            .is_some_and(|arr| arr.iter().all(Value::is_string));
    }
    if ty.starts_with('(') {
        // Functions cannot be represented in JSON values.
        return false;
    }
    if ty.starts_with('"') {
        let Some(s) = v.as_str() else {
            return false;
        };
        return ty.split('|').any(|part| part.trim().replace('"', "") == s);
    }
    if let Some(rest) = ty.strip_prefix("string |") {
        return v.is_string() || fits(rest.trim_start(), v);
    }
    v.is_object()
}

fn contains_word(s: &str, word: &str) -> bool {
    let b = s.as_bytes();
    let wb = word.as_bytes();
    if wb.is_empty() || b.len() < wb.len() {
        return false;
    }
    for i in 0..=b.len() - wb.len() {
        if &b[i..i + wb.len()] == wb {
            let before_ok = i == 0 || !(b[i - 1].is_ascii_alphanumeric() || b[i - 1] == b'_');
            let after_ok = i + wb.len() == b.len()
                || !(b[i + wb.len()].is_ascii_alphanumeric() || b[i + wb.len()] == b'_');
            if before_ok && after_ok {
                return true;
            }
        }
    }
    false
}

/// The approval tier of one call: the tier of its scope; a command that may commit is T2, else T0.
#[must_use]
pub fn tier_of_call(
    method: &str,
    args: &[Value],
    scopes: &HashSet<String>,
    methods: &HashMap<String, MethodSpec>,
) -> &'static str {
    let Some(row) = methods.get(method) else {
        return "T0";
    };
    if let Some(ws) = row.write_scope.as_deref() {
        let idx = if method == "cmd.run" { 2 } else { 1 };
        let dry_run_false = args
            .get(idx)
            .and_then(Value::as_object)
            .and_then(|o| o.get("dryRun"))
            .and_then(Value::as_bool)
            == Some(false);
        return if dry_run_false && scopes.contains(ws) {
            scope_tier(ws).unwrap_or("T0")
        } else {
            "T0"
        };
    }
    match row.scope.as_deref() {
        Some(sc) => scope_tier(sc).unwrap_or("T3"),
        None => "T0",
    }
}

/// Extract target activity/entity IDs referenced by an extension host call for audit logging.
#[must_use]
pub fn ids_of(method: &str, args: &[Value]) -> Vec<String> {
    if method == "changes.propose" {
        return args
            .first()
            .and_then(Value::as_object)
            .and_then(|o| o.get("edits"))
            .and_then(Value::as_array)
            .map(|edits| {
                edits
                    .iter()
                    .filter_map(|e| e.get("activityId").and_then(Value::as_str))
                    .filter(|s| !s.is_empty())
                    .map(String::from)
                    .collect()
            })
            .unwrap_or_default();
    }
    if method == "changes.transaction" {
        return args
            .get(1)
            .and_then(Value::as_array)
            .map(|ops| {
                ops.iter()
                    .filter_map(|op| {
                        let arr = op.as_array()?;
                        let second = arr.get(1)?;
                        if let Some(to) = second.get("to").and_then(Value::as_str) {
                            return Some(to.to_string());
                        }
                        second.as_str().map(String::from)
                    })
                    .collect()
            })
            .unwrap_or_default();
    }
    const GET_METHODS: &[&str] = &[
        "activities.get",
        "fields.get",
        "links.get",
        "resources.get",
        "calendars.get",
        "codes.get",
    ];
    if GET_METHODS.contains(&method)
        && let Some(s) = args.first().and_then(Value::as_str)
    {
        return vec![s.to_string()];
    }
    if let Some(arr) = args.first().and_then(Value::as_array)
        && arr.iter().all(Value::is_string)
    {
        return arr
            .iter()
            .take(50)
            .filter_map(Value::as_str)
            .map(String::from)
            .collect();
    }
    Vec::new()
}

/// Sliding-window per-extension rate limiter matching `guard.ts`.
#[derive(Debug, Default, Clone)]
pub struct RateLimiter {
    windows: HashMap<String, HashMap<String, Vec<i64>>>,
}

impl RateLimiter {
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    pub fn reset(&mut self) {
        self.windows.clear();
    }

    pub fn check_and_record(
        &mut self,
        ext_key: &str,
        tier: &str,
        now_ms: i64,
        limit: usize,
    ) -> bool {
        let by_tier = self.windows.entry(ext_key.to_string()).or_default();
        let q = by_tier.entry(tier.to_string()).or_default();
        q.retain(|&t| now_ms - t < WINDOW_MS);
        if q.len() >= limit {
            return false;
        }
        q.push(now_ms);
        true
    }
}

/// Check message envelope, method existence, args, scopes, caller tier, viewer/read-only, and rate limit.
#[allow(clippy::too_many_arguments)]
pub fn check_call(
    msg: &Value,
    ext_key: &str,
    scopes: &HashSet<String>,
    methods: &HashMap<String, MethodSpec>,
    by: &str,
    role: &str,
    read_only: bool,
    now_ms: i64,
    limits: &BTreeMap<String, usize>,
    limiter: &mut RateLimiter,
) -> GuardCheckOutcome {
    let refuse = |code: &str, message: String, tier: &str| GuardCheckOutcome {
        ok: false,
        tier: tier.to_string(),
        error: Some(GuardRefusal {
            code: code.to_string(),
            message,
        }),
    };

    let Some(obj) = msg.as_object() else {
        return refuse(
            "VALIDATION",
            "a message is { v: 1, id, method, args }".into(),
            "T0",
        );
    };
    let v_ok = obj.get("v").and_then(Value::as_i64) == Some(1);
    let id_ok = obj
        .get("id")
        .is_some_and(|v| v.is_string() || v.is_number());
    let Some(method) = obj.get("method").and_then(Value::as_str) else {
        return refuse(
            "VALIDATION",
            "a message is { v: 1, id, method, args }".into(),
            "T0",
        );
    };
    if !v_ok || !id_ok {
        return refuse(
            "VALIDATION",
            "a message is { v: 1, id, method, args }".into(),
            "T0",
        );
    }
    let Some(row) = methods.get(method) else {
        return refuse("NOT_FOUND", format!("no method {method}"), "T0");
    };
    let args: Vec<Value> = match obj.get("args") {
        None | Some(Value::Null) => Vec::new(),
        Some(Value::Array(a)) => a.clone(),
        Some(_) => return refuse("VALIDATION", "args is a list".into(), "T0"),
    };

    if method == "changes.transaction" {
        if !args
            .first()
            .and_then(Value::as_str)
            .is_some_and(|s| !s.is_empty())
        {
            return refuse("VALIDATION", "a transaction needs a label".into(), "T0");
        }
        let Some(ops) = args.get(1).and_then(Value::as_array) else {
            return refuse("VALIDATION", "a transaction is [label, ops]".into(), "T0");
        };
        if args.len() > 2 {
            return refuse("VALIDATION", "a transaction is [label, ops]".into(), "T0");
        }
        for op in ops {
            let valid = op
                .as_array()
                .and_then(|a| a.first())
                .and_then(Value::as_str)
                .is_some_and(|name| TX_OPS.contains(&name));
            if !valid {
                return refuse(
                    "VALIDATION",
                    format!("a transaction op is one of {}", TX_OPS.join(", ")),
                    "T0",
                );
            }
        }
    } else {
        if args.len() > row.args.len() {
            return refuse(
                "VALIDATION",
                format!("{method} takes at most {} argument(s)", row.args.len()),
                "T0",
            );
        }
        for (i, spec) in row.args.iter().enumerate() {
            let val = args.get(i).unwrap_or(&Value::Null);
            if spec.optional && val.is_null() {
                continue;
            }
            if !fits(&spec.r#type, val) {
                return refuse(
                    "VALIDATION",
                    format!("{method}: {} must be {}", spec.name, spec.r#type),
                    "T0",
                );
            }
        }
    }

    if let Some(sc) = row.scope.as_deref()
        && !scopes.contains(sc)
    {
        return refuse(
            "SCOPE_DENIED",
            format!("the manifest does not ask for {sc}"),
            "T0",
        );
    }

    let tier_str = tier_of_call(method, &args, scopes, methods);
    let tier = match tier_str {
        "T1" => ToolTier::T1,
        "T2" => ToolTier::T2,
        "T3" => ToolTier::T3,
        _ => ToolTier::T0,
    };
    let max = caller_max(by);
    if tier_rank(tier) > tier_rank(max) {
        return refuse(
            "SCOPE_DENIED",
            format!(
                "{method} needs approval tier {tier_str}; a run started by {by} stops at {} and leaves it for the planner",
                max.as_str()
            ),
            tier_str,
        );
    }

    let writes = tier_rank(tier) >= 2 || PROJECT_WRITES.contains(&method);
    if writes && role == "viewer" {
        return refuse(
            "VIEWER",
            "a viewer cannot change the project".into(),
            tier_str,
        );
    }
    if writes && read_only {
        return refuse(
            "READ_ONLY_PROJECT",
            "this project is archived and read-only".into(),
            tier_str,
        );
    }
    let lim = limits.get(tier_str).copied().unwrap_or(LIMIT_T0);
    if !limiter.check_and_record(ext_key, tier_str, now_ms, lim) {
        return refuse(
            "RATE_LIMITED",
            format!("more than {lim} {tier_str} calls a minute; wait and try again"),
            tier_str,
        );
    }

    GuardCheckOutcome {
        ok: true,
        tier: tier_str.to_string(),
        error: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn fits_and_tier_and_guard_check() {
        assert!(fits("string", &json!("hi")));
        assert!(!fits("string", &json!(42)));
        assert!(fits("string | null", &Value::Null));
        assert!(fits("string[]", &json!(["a", "b"])));
        assert!(fits("\"FS\" | \"SS\"", &json!("FS")));
        assert!(!fits("\"FS\" | \"SS\"", &json!("FF")));
        assert!(fits("number", &json!(3.5)));
        assert!(fits("Record", &json!({"a": 1})));

        let mut methods = HashMap::new();
        methods.insert(
            "activities.get".into(),
            MethodSpec {
                scope: Some("schedule:read".into()),
                write_scope: None,
                args: vec![MethodArgSpec {
                    name: "id".into(),
                    r#type: "string".into(),
                    optional: false,
                }],
            },
        );
        methods.insert(
            "cmd.run".into(),
            MethodSpec {
                scope: Some("schedule:read".into()),
                write_scope: Some("schedule:write".into()),
                args: vec![
                    MethodArgSpec {
                        name: "name".into(),
                        r#type: "string".into(),
                        optional: false,
                    },
                    MethodArgSpec {
                        name: "args".into(),
                        r#type: "unknown".into(),
                        optional: true,
                    },
                    MethodArgSpec {
                        name: "opts".into(),
                        r#type: "object".into(),
                        optional: true,
                    },
                ],
            },
        );

        let scopes: HashSet<String> = ["schedule:read".into(), "schedule:write".into()]
            .into_iter()
            .collect();
        assert_eq!(
            tier_of_call(
                "cmd.run",
                &[json!("x"), json!({}), json!({"dryRun": false})],
                &scopes,
                &methods
            ),
            "T2"
        );
        assert_eq!(
            tier_of_call(
                "cmd.run",
                &[json!("x"), json!({}), json!({"dryRun": true})],
                &scopes,
                &methods
            ),
            "T0"
        );

        let mut rl = RateLimiter::new();
        let ok = check_call(
            &json!({"v": 1, "id": "1", "method": "activities.get", "args": ["A1"]}),
            "acme.demo",
            &scopes,
            &methods,
            "planner",
            "planner",
            false,
            1000,
            &default_limits(),
            &mut rl,
        );
        assert!(ok.ok);
        assert_eq!(ok.tier, "T0");
    }

    #[test]
    fn malformed_messages_never_panic() {
        let mut rl = RateLimiter::new();
        let r = check_call(
            &Value::Null,
            "k",
            &HashSet::new(),
            &HashMap::new(),
            "planner",
            "planner",
            false,
            0,
            &default_limits(),
            &mut rl,
        );
        assert!(!r.ok);
        assert_eq!(r.error.unwrap().code, "VALIDATION");
    }
}
