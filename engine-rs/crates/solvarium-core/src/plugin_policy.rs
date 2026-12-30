//! Organization extension policy enforcement and fork licence rules
//! (port of `app/src/plugins/policy.ts`).

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::plugin_manifest::{is_key, is_semver, scope_tier};

/// Organization extension policy.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtensionPolicy {
    pub dev_tools: bool,
    pub agents: bool,
    pub versions_only: bool,
    pub approval: bool,
    pub public_store: bool,
    pub engine_rules: bool,
    pub allow: String,
    pub block_t3: bool,
    pub scope_ceiling: String,
    pub pins: BTreeMap<String, String>,
    pub disabled: Vec<String>,
}

impl Default for ExtensionPolicy {
    fn default() -> Self {
        Self {
            dev_tools: true,
            agents: true,
            versions_only: false,
            approval: false,
            public_store: true,
            engine_rules: true,
            allow: "all".to_string(),
            block_t3: false,
            scope_ceiling: "T3".to_string(),
            pins: BTreeMap::new(),
            disabled: Vec::new(),
        }
    }
}

/// Refusal returned by [`refusal`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PolicyRefusal {
    pub code: String,
    pub message: String,
}

/// One kill-list entry.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct KillListEntry {
    pub key: String,
    #[serde(default)]
    pub version: Option<String>,
    #[serde(default)]
    pub reason: Option<String>,
}

/// Surface allowance result returned by [`allows`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AllowsResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub code: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub request: Option<bool>,
}

/// Trust provenance extracted from a local registry record.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct TrustInfo {
    pub company: bool,
    pub verified: bool,
}

pub const OPEN_LICENCES: &[&str] = &[
    "MIT",
    "Apache-2.0",
    "BSD-2-Clause",
    "BSD-3-Clause",
    "ISC",
    "0BSD",
    "MPL-2.0",
    "EPL-2.0",
    "LGPL-2.1",
    "LGPL-3.0",
    "GPL-2.0",
    "GPL-3.0",
    "AGPL-3.0",
    "CC0-1.0",
    "CC-BY-4.0",
    "CC-BY-SA-4.0",
    "Unlicense",
];

fn tier_rank_opt(s: &str) -> Option<u8> {
    match s {
        "T0" => Some(0),
        "T1" => Some(1),
        "T2" => Some(2),
        "T3" => Some(3),
        _ => None,
    }
}

/// Normalize any untrusted JSON input into a full [`ExtensionPolicy`].
#[must_use]
pub fn normalize_policy(p: &Value) -> ExtensionPolicy {
    let mut out = ExtensionPolicy::default();
    let Some(obj) = p.as_object() else {
        return out;
    };
    if let Some(b) = obj.get("devTools").and_then(Value::as_bool) {
        out.dev_tools = b;
    }
    if let Some(b) = obj.get("agents").and_then(Value::as_bool) {
        out.agents = b;
    }
    if let Some(b) = obj.get("versionsOnly").and_then(Value::as_bool) {
        out.versions_only = b;
    }
    if let Some(b) = obj.get("approval").and_then(Value::as_bool) {
        out.approval = b;
    }
    if let Some(b) = obj.get("publicStore").and_then(Value::as_bool) {
        out.public_store = b;
    }
    if let Some(b) = obj.get("engineRules").and_then(Value::as_bool) {
        out.engine_rules = b;
    }
    if let Some(b) = obj.get("blockT3").and_then(Value::as_bool) {
        out.block_t3 = b;
    }
    if let Some(a) = obj.get("allow").and_then(Value::as_str)
        && matches!(a, "all" | "verified" | "company")
    {
        out.allow = a.to_string();
    }
    if let Some(sc) = obj.get("scopeCeiling").and_then(Value::as_str)
        && tier_rank_opt(sc).is_some()
    {
        out.scope_ceiling = sc.to_string();
    }
    if let Some(pins) = obj.get("pins").and_then(Value::as_object) {
        for (k, v) in pins {
            let vs = match v {
                Value::String(s) => s.clone(),
                Value::Number(n) => n.to_string(),
                _ => continue,
            };
            if is_key(k) && is_semver(&vs) {
                out.pins.insert(k.clone(), vs);
            }
        }
    }
    if let Some(dis) = obj.get("disabled").and_then(Value::as_array) {
        let mut set = BTreeSet::new();
        for item in dis {
            if let Some(s) = item.as_str()
                && is_key(s)
            {
                set.insert(s.to_string());
            }
        }
        out.disabled = set.into_iter().collect();
    }
    out
}

/// Find the kill-list entry that blocks `(key, version)`, if any.
#[must_use]
pub fn killed_by<'a>(
    kill_list: &'a [KillListEntry],
    key: &str,
    version: Option<&str>,
) -> Option<&'a KillListEntry> {
    kill_list.iter().find(|k| {
        k.key == key
            && match k.version.as_deref().filter(|s| !s.is_empty()) {
                None => true,
                Some(v) => Some(v) == version,
            }
    })
}

fn tier_of_scopes(manifest: &Value) -> u8 {
    manifest
        .get("scopes")
        .and_then(Value::as_array)
        .map_or(0, |arr| {
            arr.iter()
                .filter_map(Value::as_str)
                .filter_map(scope_tier)
                .filter_map(tier_rank_opt)
                .max()
                .unwrap_or(0)
        })
}

/// Evaluate whether `manifest` is refused under `policy`, trust flags, and `kill_list`.
#[must_use]
pub fn refusal(
    manifest: &Value,
    policy: &Value,
    company: bool,
    verified: bool,
    kill_list: &[KillListEntry],
) -> Option<PolicyRefusal> {
    let p = normalize_policy(policy);
    let key = manifest.get("key").and_then(Value::as_str).unwrap_or("");
    let name = manifest
        .get("name")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .unwrap_or(key);
    let version = manifest.get("version").and_then(Value::as_str);

    if let Some(k) = killed_by(kill_list, key, version) {
        let ver = k.version.as_deref().unwrap_or("");
        let reason = k
            .reason
            .as_deref()
            .filter(|s| !s.is_empty())
            .map_or_else(String::new, |r| format!(": {r}"));
        return Some(PolicyRefusal {
            code: "killed".to_string(),
            message: format!("{name} {ver} is on the kill list{reason}."),
        });
    }
    if p.disabled.iter().any(|d| d == key) {
        return Some(PolicyRefusal {
            code: "disabled".to_string(),
            message: format!("{name} is switched off by your administrator."),
        });
    }
    if let Some(pin) = p.pins.get(key)
        && Some(pin.as_str()) != version
    {
        return Some(PolicyRefusal {
            code: "pinned".to_string(),
            message: format!("{name} is pinned to version {pin}."),
        });
    }
    if p.allow == "company" && !company {
        return Some(PolicyRefusal {
            code: "company_only".to_string(),
            message: format!(
                "Only your company's own extensions are allowed; {name} comes from elsewhere."
            ),
        });
    }
    if p.allow == "verified" && !company && !verified {
        return Some(PolicyRefusal {
            code: "verified_only".to_string(),
            message: format!(
                "Only verified authors and your company's own extensions are allowed; {name} is not verified."
            ),
        });
    }
    let tier = tier_of_scopes(manifest);
    if p.block_t3 && tier >= 3 {
        return Some(PolicyRefusal {
            code: "blocked_t3".to_string(),
            message: format!(
                "{name} asks for permissions that leave the app (files, community); your administrator blocks them."
            ),
        });
    }
    let ceiling = tier_rank_opt(&p.scope_ceiling).unwrap_or(3);
    if tier > ceiling {
        return Some(PolicyRefusal {
            code: "scope_ceiling".to_string(),
            message: format!(
                "{name} asks for more than your administrator allows (up to {}).",
                p.scope_ceiling
            ),
        });
    }
    None
}

/// Extract trust flags from a local registry record's `origin`.
#[must_use]
pub fn trust_of(record: &Value) -> TrustInfo {
    let origin = record.get("origin").and_then(Value::as_object);
    TrustInfo {
        company: origin
            .and_then(|o| o.get("company"))
            .and_then(Value::as_bool)
            .unwrap_or(false),
        verified: origin
            .and_then(|o| o.get("verified"))
            .and_then(Value::as_bool)
            .unwrap_or(false),
    }
}

/// Return the effective manifest with `engine` / `agentTools` stripped when disabled by policy.
#[must_use]
pub fn effective_manifest(manifest: &Value, policy: &Value) -> Value {
    let p = normalize_policy(policy);
    if p.engine_rules && p.agents {
        return manifest.clone();
    }
    let mut out = manifest.clone();
    if let Some(obj) = out.as_object_mut() {
        if !p.engine_rules {
            obj.insert("engine".to_string(), Value::Array(Vec::new()));
        }
        if !p.agents {
            obj.insert("agentTools".to_string(), Value::Array(Vec::new()));
        }
    }
    out
}

/// Check whether `policy` allows surface `what` for `role`.
#[must_use]
pub fn allows(policy: &Value, what: &str, role: &str) -> AllowsResult {
    let p = normalize_policy(policy);
    match what {
        "devtools" => {
            if p.dev_tools {
                AllowsResult {
                    ok: true,
                    code: None,
                    request: None,
                }
            } else {
                AllowsResult {
                    ok: false,
                    code: Some("devtools_off".into()),
                    request: None,
                }
            }
        }
        "workingCopy" => {
            if !p.versions_only {
                AllowsResult {
                    ok: true,
                    code: None,
                    request: None,
                }
            } else {
                AllowsResult {
                    ok: false,
                    code: Some("versions_only".into()),
                    request: None,
                }
            }
        }
        "install" => {
            if !p.approval || role == "admin" {
                AllowsResult {
                    ok: true,
                    code: None,
                    request: None,
                }
            } else {
                AllowsResult {
                    ok: false,
                    code: Some("approval".into()),
                    request: Some(true),
                }
            }
        }
        "publicStore" => {
            if p.public_store {
                AllowsResult {
                    ok: true,
                    code: None,
                    request: None,
                }
            } else {
                AllowsResult {
                    ok: false,
                    code: Some("public_store_off".into()),
                    request: None,
                }
            }
        }
        "agents" => {
            if p.agents {
                AllowsResult {
                    ok: true,
                    code: None,
                    request: None,
                }
            } else {
                AllowsResult {
                    ok: false,
                    code: Some("agents_off".into()),
                    request: None,
                }
            }
        }
        _ => AllowsResult {
            ok: false,
            code: Some("unknown".into()),
            request: None,
        },
    }
}

/// Returns `true` if `licence` is an open SPDX id or `"fork-allowed"`.
#[must_use]
pub fn licence_permits_fork(licence: Option<&str>) -> bool {
    let Some(raw) = licence else {
        return false;
    };
    let s = raw.trim();
    if s.eq_ignore_ascii_case("fork-allowed") {
        return true;
    }
    let stripped = s
        .strip_suffix("-only")
        .or_else(|| s.strip_suffix("-or-later"))
        .or_else(|| s.strip_suffix('+'))
        .unwrap_or(s);
    OPEN_LICENCES.contains(&stripped)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn enforces_policy_and_licences() {
        let m = json!({
            "key": "acme.mod",
            "name": "Acme Mod",
            "version": "1.0.0",
            "scopes": ["files:export"]
        });
        let pol = json!({ "blockT3": true });
        let r = refusal(&m, &pol, true, true, &[]);
        assert_eq!(r.as_ref().map(|x| x.code.as_str()), Some("blocked_t3"));
        assert!(licence_permits_fork(Some("MIT")));
        assert!(licence_permits_fork(Some("GPL-3.0-or-later")));
        assert!(licence_permits_fork(Some("fork-allowed")));
        assert!(!licence_permits_fork(Some("Proprietary")));
    }
}
