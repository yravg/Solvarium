//! Pure Rust port of `app/src/plugins/shared/core.ts` (PLG-061).
//! App-neutral extension runtime validation (`scopes_of`, `validate_core`) and
//! method/scope gate evaluation (`check_runtime_call`).

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

pub const CORE_ERRORS: &[&str] = &[
    "SCOPE_DENIED",
    "ROLE_DENIED",
    "NOT_FOUND",
    "VALIDATION",
    "CONFLICT",
    "VIEWER",
    "READ_ONLY_PROJECT",
    "RATE_LIMITED",
    "TIMEOUT",
    "QUOTA_EXCEEDED",
    "INTERNAL",
];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CoreValidationResult {
    pub ok: bool,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdapterSpec {
    pub app: String,
    #[serde(default)]
    pub scopes: Vec<String>,
    #[serde(default)]
    pub methods: HashMap<String, Option<String>>,
}

fn is_key_segment(seg: &str) -> bool {
    let b = seg.as_bytes();
    !b.is_empty()
        && b.len() <= 40
        && b[0].is_ascii_alphanumeric()
        && !b[0].is_ascii_uppercase()
        && b.iter()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-')
}

fn is_core_key(s: &str) -> bool {
    let parts: Vec<&str> = s.split('.').collect();
    (2..=4).contains(&parts.len()) && parts.iter().all(|p| is_key_segment(p))
}

fn is_core_semver(s: &str) -> bool {
    let (main, pre) = match s.find('-') {
        Some(idx) => (&s[..idx], Some(&s[idx + 1..])),
        None => (s, None),
    };
    let parts: Vec<&str> = main.split('.').collect();
    if parts.len() != 3 {
        return false;
    }
    let num_ok = |p: &str| {
        if p == "0" {
            return true;
        }
        let b = p.as_bytes();
        !b.is_empty()
            && b.len() <= 5
            && (b'1'..=b'9').contains(&b[0])
            && b.iter().all(u8::is_ascii_digit)
    };
    if !parts.iter().all(|p| num_ok(p)) {
        return false;
    }
    if let Some(p) = pre {
        if p.is_empty() || p.len() > 20 {
            return false;
        }
        if !p
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'.' || c == b'-')
        {
            return false;
        }
    }
    true
}

fn is_app_id(s: &str) -> bool {
    let b = s.as_bytes();
    !b.is_empty()
        && b.len() <= 40
        && b[0].is_ascii_lowercase()
        && b.iter()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-')
}

/// Scopes requested by `manifest` for `app` (`appScopes[app]` when present, else `scopes`).
#[must_use]
pub fn scopes_of(manifest: &Value, app: &str) -> Option<Vec<String>> {
    let raw = manifest
        .get("appScopes")
        .and_then(Value::as_object)
        .and_then(|m| m.get(app))
        .or_else(|| manifest.get("scopes"));
    match raw {
        None | Some(Value::Null) => Some(Vec::new()),
        Some(Value::Array(arr)) => Some(
            arr.iter()
                .filter_map(|v| v.as_str().map(String::from))
                .collect(),
        ),
        Some(_) => None,
    }
}

/// Validate a manifest against a host adapter specification.
#[must_use]
pub fn validate_core(manifest: &Value, adapter: &AdapterSpec) -> CoreValidationResult {
    let Some(m) = manifest.as_object() else {
        return CoreValidationResult {
            ok: false,
            errors: vec!["the manifest must be an object".to_string()],
        };
    };
    let mut e = Vec::new();
    if !m
        .get("key")
        .and_then(Value::as_str)
        .is_some_and(is_core_key)
    {
        e.push("key must be reverse-domain lower case, like acme.lookahead".to_string());
    }
    if !m
        .get("name")
        .and_then(Value::as_str)
        .is_some_and(|s| !s.trim().is_empty())
    {
        e.push("name is required".to_string());
    }
    if !m
        .get("version")
        .and_then(Value::as_str)
        .is_some_and(is_core_semver)
    {
        e.push("version must be semver, like 1.2.0".to_string());
    }
    match m.get("apps").and_then(Value::as_array) {
        Some(apps)
            if !apps.is_empty() && apps.iter().all(|a| a.as_str().is_some_and(is_app_id)) =>
        {
            if !apps
                .iter()
                .any(|a| a.as_str() == Some(adapter.app.as_str()))
            {
                e.push(format!("apps does not include \"{}\"", adapter.app));
            }
        }
        _ => e.push("apps must list the apps it runs in".to_string()),
    }
    let known: HashSet<&str> = adapter.scopes.iter().map(String::as_str).collect();
    match scopes_of(manifest, &adapter.app) {
        None => e.push("scopes must be a list".to_string()),
        Some(asked) => {
            for s in asked {
                if !known.contains(s.as_str()) {
                    e.push(format!("scope \"{s}\" is not one {} grants", adapter.app));
                }
            }
        }
    }
    CoreValidationResult {
        ok: e.is_empty(),
        errors: e,
    }
}

/// Evaluate a runtime RPC message envelope (`runtime.info` + method/scope gate).
#[must_use]
pub fn check_runtime_call(adapter: &AdapterSpec, manifest: &Value, msg: &Value) -> Value {
    let id = msg.get("id").cloned().unwrap_or(Value::Null);
    let method = msg.get("method").and_then(Value::as_str);
    let v_ok = msg.get("v").and_then(Value::as_i64) == Some(1);
    let Some(method) = method.filter(|_| v_ok) else {
        return json!({
            "v": 1,
            "id": id,
            "ok": false,
            "error": { "code": "VALIDATION", "message": "a message is { v: 1, id, method, args }" }
        });
    };
    let scopes_vec = scopes_of(manifest, &adapter.app).unwrap_or_default();
    let scopes: HashSet<&str> = scopes_vec.iter().map(String::as_str).collect();
    if method == "runtime.info" {
        let mut deduped = Vec::new();
        let mut seen = HashSet::new();
        for s in &scopes_vec {
            if seen.insert(s.as_str()) {
                deduped.push(s.clone());
            }
        }
        return json!({
            "v": 1,
            "id": id,
            "ok": true,
            "data": {
                "app": adapter.app,
                "key": manifest.get("key").cloned().unwrap_or(Value::Null),
                "version": manifest.get("version").cloned().unwrap_or(Value::Null),
                "scopes": deduped,
            }
        });
    }
    let Some(req_scope) = adapter.methods.get(method) else {
        return json!({
            "v": 1,
            "id": id,
            "ok": false,
            "error": { "code": "NOT_FOUND", "message": format!("no method {method} in {}", adapter.app) }
        });
    };
    if let Some(scope) = req_scope.as_deref()
        && !scopes.contains(scope)
    {
        return json!({
            "v": 1,
            "id": id,
            "ok": false,
            "error": { "code": "SCOPE_DENIED", "message": format!("the manifest does not ask for {scope}") }
        });
    }
    json!({
        "v": 1,
        "id": id,
        "ok": true,
        "allowed": true,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_and_gates_calls() {
        let adapter = AdapterSpec {
            app: "solvarium".to_string(),
            scopes: vec!["schedule:read".to_string()],
            methods: HashMap::from([(
                "schedule.get".to_string(),
                Some("schedule:read".to_string()),
            )]),
        };
        let manifest = json!({
            "key": "acme.lookahead",
            "name": "Lookahead",
            "version": "1.2.0",
            "apps": ["solvarium"],
            "scopes": ["schedule:read"]
        });
        assert!(validate_core(&manifest, &adapter).ok);
        let info = check_runtime_call(
            &adapter,
            &manifest,
            &json!({"v": 1, "id": 1, "method": "runtime.info"}),
        );
        assert_eq!(info["ok"], json!(true));
        let bad = check_runtime_call(
            &adapter,
            &manifest,
            &json!({"v": 1, "id": 2, "method": "unknown"}),
        );
        assert_eq!(bad["error"]["code"], json!("NOT_FOUND"));
    }

    #[test]
    fn malformed_manifest_returns_errors() {
        let adapter = AdapterSpec {
            app: "solvarium".to_string(),
            scopes: vec![],
            methods: HashMap::new(),
        };
        assert!(!validate_core(&Value::Null, &adapter).ok);
    }
}
