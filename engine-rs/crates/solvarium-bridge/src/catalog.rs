//! Tool catalog, JSON Schema subset validator, manifest hashing, and `registry.json`
//! contract verification matching `server/bridge/core.mjs` and `server/bridge/catalog.mjs`.

use std::collections::{BTreeMap, HashMap};
use std::sync::{OnceLock, RwLock};

use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::{APP, BRIDGE_VERSION, BridgeError, BridgeResult, canon_json, sha256_hex};

pub const REGIONS: &[&str] = &[
    "menu_ribbon",
    "left_panel",
    "right_panel",
    "bottom_panel",
    "screen",
    "window",
    "context_menu",
    "switcher",
    "other",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolDef {
    pub name: String,
    #[serde(default)]
    pub since: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub annotations: Value,
    #[serde(default)]
    pub input: Value,
    #[serde(default)]
    pub output: Value,
    #[serde(default)]
    pub write: bool,
    #[serde(default)]
    pub local: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ManifestToolEntry {
    pub name: String,
    pub since: String,
    pub hash: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BridgeManifest {
    pub app: String,
    #[serde(rename = "bridgeVersion")]
    pub bridge_version: String,
    pub tools: Vec<ManifestToolEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RegistryValidation {
    pub ok: bool,
    pub app: String,
    pub bridge_version: String,
    pub plugin_count: usize,
    pub tool_count: usize,
    pub door_count: usize,
    pub dashboard_count: usize,
    pub errors: Vec<String>,
}

/// Committed `bridge.manifest.json` embedded at compile time from the repository root.
pub const COMMITTED_MANIFEST_JSON: &str = include_str!("../../../../bridge.manifest.json");

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ManifestDrift {
    pub kind: String,
    pub tool: String,
    pub detail: String,
}

#[derive(Debug, Default, Clone)]
pub struct CatalogRegistry {
    by_name: HashMap<String, ToolDef>,
    ordered_names: Vec<String>,
}

fn is_sha256_hex(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

/// Parse and validate a `bridge.manifest.json` document against bridge naming, version, and hash invariants.
pub fn parse_manifest_json(raw: &str) -> BridgeResult<BridgeManifest> {
    let mf: BridgeManifest = serde_json::from_str(raw)
        .map_err(|e| BridgeError::invalid_input(format!("invalid bridge manifest JSON: {e}")))?;
    if mf.app != APP {
        return Err(BridgeError::invalid_input(format!(
            "expected manifest app='{APP}', got '{}'",
            mf.app
        )));
    }
    if mf.bridge_version != BRIDGE_VERSION {
        return Err(BridgeError::invalid_input(format!(
            "expected manifest bridgeVersion='{BRIDGE_VERSION}', got '{}'",
            mf.bridge_version
        )));
    }
    if mf.tools.is_empty() {
        return Err(BridgeError::invalid_input("manifest tools list is empty"));
    }
    let mut prev: Option<&str> = None;
    for entry in &mf.tools {
        if !is_valid_tool_name(&entry.name) {
            return Err(BridgeError::invalid_input(format!(
                "manifest tool name {} is not solv.<noun>.<verb>",
                entry.name
            )));
        }
        if let Some(p) = prev
            && entry.name.as_str() <= p
        {
            return Err(BridgeError::invalid_input(format!(
                "manifest tools not strictly sorted at {} after {p}",
                entry.name
            )));
        }
        if entry.since.trim().is_empty() {
            return Err(BridgeError::invalid_input(format!(
                "manifest tool {} missing since version",
                entry.name
            )));
        }
        if !is_sha256_hex(&entry.hash) {
            return Err(BridgeError::invalid_input(format!(
                "manifest tool {} has invalid sha256 hash '{}'",
                entry.name, entry.hash
            )));
        }
        prev = Some(entry.name.as_str());
    }
    Ok(mf)
}

/// Return the parsed and validated compile-time committed `bridge.manifest.json`.
pub fn committed_manifest() -> BridgeResult<BridgeManifest> {
    parse_manifest_json(COMMITTED_MANIFEST_JSON)
}

fn is_valid_tool_name(name: &str) -> bool {
    let parts: Vec<&str> = name.split('.').collect();
    if parts.len() < 3 || parts.len() > 4 || parts[0] != "solv" {
        return false;
    }
    if parts[1].is_empty() || !parts[1].bytes().all(|b| b.is_ascii_lowercase()) {
        return false;
    }
    parts[2..].iter().all(|p| {
        !p.is_empty()
            && p.split('_')
                .all(|seg| !seg.is_empty() && seg.bytes().all(|b| b.is_ascii_lowercase()))
    })
}

/// Compute `schemaHash` matching `core.mjs::schemaHash`:
/// `sha256(canon({ name, annotations, input, output }))`.
pub fn schema_hash(tool: &ToolDef) -> String {
    let ann = if tool.annotations.is_object() {
        tool.annotations.clone()
    } else {
        json!({})
    };
    let mut obj = Map::new();
    obj.insert("annotations".to_string(), ann);
    obj.insert("input".to_string(), tool.input.clone());
    obj.insert("name".to_string(), Value::String(tool.name.clone()));
    obj.insert("output".to_string(), tool.output.clone());
    sha256_hex(canon_json(&Value::Object(obj)).as_bytes())
}

impl CatalogRegistry {
    pub fn from_tools(tools: Vec<ToolDef>) -> BridgeResult<Self> {
        let mut by_name = HashMap::with_capacity(tools.len());
        let mut ordered_names = Vec::with_capacity(tools.len());
        for t in tools {
            if !is_valid_tool_name(&t.name) {
                return Err(BridgeError::invalid_input(format!(
                    "tool name {} is not solv.<noun>.<verb>",
                    t.name
                )));
            }
            if by_name.contains_key(&t.name) {
                return Err(BridgeError::invalid_input(format!(
                    "tool {} registered twice",
                    t.name
                )));
            }
            ordered_names.push(t.name.clone());
            by_name.insert(t.name.clone(), t);
        }
        ordered_names.sort();
        Ok(Self {
            by_name,
            ordered_names,
        })
    }

    pub fn len(&self) -> usize {
        self.by_name.len()
    }

    pub fn is_empty(&self) -> bool {
        self.by_name.is_empty()
    }

    pub fn get(&self, name: &str) -> Option<&ToolDef> {
        self.by_name.get(name)
    }

    pub fn toolsets(&self) -> Vec<String> {
        let mut set: BTreeMap<String, ()> = BTreeMap::new();
        for name in &self.ordered_names {
            if let Some(noun) = name.split('.').nth(1) {
                set.insert(noun.to_string(), ());
            }
        }
        set.into_keys().collect()
    }

    pub fn manifest(&self) -> BridgeManifest {
        let tools = self
            .ordered_names
            .iter()
            .filter_map(|name| self.by_name.get(name))
            .map(|t| ManifestToolEntry {
                name: t.name.clone(),
                since: t.since.clone(),
                hash: schema_hash(t),
            })
            .collect();
        BridgeManifest {
            app: APP.to_string(),
            bridge_version: BRIDGE_VERSION.to_string(),
            tools,
        }
    }

    /// Compute structured drift entries against an expected `BridgeManifest` (empty when 100% synced).
    pub fn diff_manifest(&self, expected: &BridgeManifest) -> Vec<ManifestDrift> {
        let actual = self.manifest();
        let mut drift = Vec::new();
        if actual.app != expected.app {
            drift.push(ManifestDrift {
                kind: "app_mismatch".to_string(),
                tool: "*".to_string(),
                detail: format!("expected app '{}', got '{}'", expected.app, actual.app),
            });
        }
        if actual.bridge_version != expected.bridge_version {
            drift.push(ManifestDrift {
                kind: "version_mismatch".to_string(),
                tool: "*".to_string(),
                detail: format!(
                    "expected bridgeVersion '{}', got '{}'",
                    expected.bridge_version, actual.bridge_version
                ),
            });
        }
        let exp_tools = &expected.tools;
        let act_tools = &actual.tools;
        let exp_map: BTreeMap<&str, &ManifestToolEntry> =
            exp_tools.iter().map(|e| (e.name.as_str(), e)).collect();
        let act_map: BTreeMap<&str, &ManifestToolEntry> =
            act_tools.iter().map(|e| (e.name.as_str(), e)).collect();

        for (name, exp_entry) in &exp_map {
            match act_map.get(name) {
                None => drift.push(ManifestDrift {
                    kind: "missing_tool".to_string(),
                    tool: (*name).to_string(),
                    detail: format!("missing tool {name} (since {})", exp_entry.since),
                }),
                Some(act_entry) => {
                    if act_entry.since != exp_entry.since {
                        drift.push(ManifestDrift {
                            kind: "since_mismatch".to_string(),
                            tool: (*name).to_string(),
                            detail: format!(
                                "expected since '{}', got '{}'",
                                exp_entry.since, act_entry.since
                            ),
                        });
                    }
                    if act_entry.hash != exp_entry.hash {
                        drift.push(ManifestDrift {
                            kind: "hash_mismatch".to_string(),
                            tool: (*name).to_string(),
                            detail: format!(
                                "expected hash '{}', got '{}'",
                                exp_entry.hash, act_entry.hash
                            ),
                        });
                    }
                }
            }
        }
        for (name, act_entry) in &act_map {
            if !exp_map.contains_key(name) {
                drift.push(ManifestDrift {
                    kind: "extra_tool".to_string(),
                    tool: (*name).to_string(),
                    detail: format!(
                        "unlisted tool {name} (since {}) not in manifest",
                        act_entry.since
                    ),
                });
            }
        }
        drift
    }

    /// Verify that this catalog matches `expected` with zero tool, version, or schema-hash drift.
    pub fn verify_manifest(&self, expected: &BridgeManifest) -> BridgeResult<()> {
        let drift = self.diff_manifest(expected);
        if drift.is_empty() {
            return Ok(());
        }
        let first = &drift[0];
        Err(BridgeError::invalid_input(format!(
            "catalog manifest drift ({} issue(s); first: {} on {}: {})",
            drift.len(),
            first.kind,
            first.tool,
            first.detail
        )))
    }

    /// Verify that this catalog matches the embedded `bridge.manifest.json` (`1.8.0`).
    pub fn verify_committed_manifest(&self) -> BridgeResult<()> {
        let expected = committed_manifest()?;
        self.verify_manifest(&expected)
    }

    /// Validate arguments against a registered tool's `input` schema (stripping `confirm_token` first).
    pub fn validate_call(&self, name: &str, args: &Value) -> BridgeResult<Value> {
        let tool = self.by_name.get(name).ok_or_else(|| {
            BridgeError::unknown_tool(format!("no tool {name} (solv tools lists them)"))
        })?;
        if let Some(m) = args.as_object() {
            if !m.contains_key("confirm_token") {
                return validate_schema(&tool.input, Some(args), "input")
                    .map(|opt| opt.unwrap_or_else(|| Value::Object(Map::new())));
            }
            let mut raw = m.clone();
            raw.remove("confirm_token");
            return validate_schema(&tool.input, Some(&Value::Object(raw)), "input")
                .map(|opt| opt.unwrap_or_else(|| Value::Object(Map::new())));
        }
        let empty = Value::Object(Map::new());
        validate_schema(&tool.input, Some(&empty), "input")
            .map(|opt| opt.unwrap_or_else(|| Value::Object(Map::new())))
    }
}

/// Validate `server/bridge/registry.json` structure and cross-references.
pub fn validate_registry_json(doc: &Value) -> RegistryValidation {
    let mut errors = Vec::new();
    let app = doc
        .get("app")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let bridge_version = doc
        .get("bridgeVersion")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    if app != APP {
        errors.push(format!("expected app='{APP}', got '{app}'"));
    }
    if bridge_version.is_empty() {
        errors.push("missing bridgeVersion".to_string());
    }
    let plugins = doc
        .get("plugins")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let tools = doc
        .get("tools")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let doors = doc
        .get("doors")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let dashboard = doc
        .get("dashboard")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);

    let mut known_tools = std::collections::HashSet::new();
    for t in tools {
        if let Some(n) = t.get("name").and_then(Value::as_str) {
            known_tools.insert(n);
        } else {
            errors.push("tool entry missing name".to_string());
        }
        if let Some(b) = t.get("bridge").and_then(Value::as_str) {
            if !is_valid_tool_name(b) {
                errors.push(format!("invalid bridge tool name '{b}'"));
            }
        } else {
            errors.push("tool entry missing bridge".to_string());
        }
    }
    for p in plugins {
        if let Some(ptools) = p.get("tools").and_then(Value::as_array) {
            for pt in ptools {
                if let Some(tn) = pt.as_str()
                    && !known_tools.contains(tn)
                {
                    errors.push(format!("plugin references unknown tool '{tn}'"));
                }
            }
        }
    }
    for d in dashboard {
        if let Some(n) = d.get("name").and_then(Value::as_str) {
            if !is_valid_tool_name(n) {
                errors.push(format!("invalid dashboard tool name '{n}'"));
            }
        } else {
            errors.push("dashboard entry missing name".to_string());
        }
    }

    RegistryValidation {
        ok: errors.is_empty(),
        app,
        bridge_version,
        plugin_count: plugins.len(),
        tool_count: tools.len(),
        door_count: doors.len(),
        dashboard_count: dashboard.len(),
        errors,
    }
}

/// Map a UI crawl path to a region id (matching `catalog.mjs::regionOf`).
pub fn region_of(path: &str) -> &'static str {
    if path.starts_with("File")
        && path
            .as_bytes()
            .get(4)
            .is_none_or(|b| !b.is_ascii_alphanumeric() && *b != b'_')
    {
        return "menu_ribbon";
    }
    if path.starts_with("All toolbars")
        && path
            .as_bytes()
            .get(12)
            .is_none_or(|b| !b.is_ascii_alphanumeric() && *b != b'_')
    {
        return "menu_ribbon";
    }
    if path.starts_with("tab hdr-group-") || path.starts_with("right-click ribbon") {
        return "menu_ribbon";
    }
    if path.starts_with("dock nav-tab-") {
        return "left_panel";
    }
    if path.starts_with("dock insp-tab-") {
        return "right_panel";
    }
    if path.starts_with("dock bp-tab-") {
        return "bottom_panel";
    }
    if path.starts_with("screen ") {
        return "screen";
    }
    if path.starts_with("window ") {
        return "window";
    }
    if path.starts_with("right-click ") {
        return "context_menu";
    }
    if path.starts_with("switcher")
        && path
            .as_bytes()
            .get(8)
            .is_none_or(|b| !b.is_ascii_alphanumeric() && *b != b'_')
    {
        return "switcher";
    }
    "other"
}

fn value_type_name(v: &Value) -> &'static str {
    match v {
        Value::Null => "null",
        Value::Bool(_) => "boolean",
        Value::Number(n) => {
            if n.is_i64() || n.is_u64() {
                "integer"
            } else if let Some(f) = n.as_f64() {
                if f.is_finite() && f.fract() == 0.0 {
                    "integer"
                } else {
                    "number"
                }
            } else {
                "number"
            }
        }
        Value::String(_) => "string",
        Value::Array(_) => "array",
        Value::Object(_) => "object",
    }
}

fn is_type(v: &Value, expected: &str) -> bool {
    match expected {
        "number" => v.as_f64().is_some_and(f64::is_finite),
        "integer" => {
            if v.is_i64() || v.is_u64() {
                true
            } else if let Some(f) = v.as_f64() {
                f.is_finite() && f.fract() == 0.0
            } else {
                false
            }
        }
        other => value_type_name(v) == other,
    }
}

pub fn match_cached_regex(pat: &str, text: &str, path: &str) -> BridgeResult<bool> {
    static CACHE: OnceLock<RwLock<HashMap<String, Regex>>> = OnceLock::new();
    let cache = CACHE.get_or_init(|| RwLock::new(HashMap::new()));
    if let Ok(guard) = cache.read()
        && let Some(re) = guard.get(pat)
    {
        return Ok(re.is_match(text));
    }
    let re = Regex::new(pat)
        .map_err(|e| BridgeError::invalid_input(format!("{path} invalid pattern {pat}: {e}")))?;
    let matched = re.is_match(text);
    if let Ok(mut guard) = cache.write() {
        guard.insert(pat.to_string(), re);
    }
    Ok(matched)
}

pub fn is_valid_iso_date(s: &str) -> bool {
    let bytes = s.as_bytes();
    if bytes.len() != 10 || bytes[4] != b'-' || bytes[7] != b'-' {
        return false;
    }
    let y: i32 = match s[0..4].parse() {
        Ok(v) => v,
        Err(_) => return false,
    };
    let m: u32 = match s[5..7].parse() {
        Ok(v) => v,
        Err(_) => return false,
    };
    let d: u32 = match s[8..10].parse() {
        Ok(v) => v,
        Err(_) => return false,
    };
    if !(1..=12).contains(&m) || d == 0 {
        return false;
    }
    let leap = (y % 4 == 0 && y % 100 != 0) || (y % 400 == 0);
    let max_d = match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if leap {
                29
            } else {
                28
            }
        }
        _ => return false,
    };
    d <= max_d
}

/// JSON Schema subset validator matching `server/bridge/core.mjs::validate()`.
pub fn validate_schema(
    schema: &Value,
    value: Option<&Value>,
    path: &str,
) -> BridgeResult<Option<Value>> {
    let owned: Value;
    let val: &Value = match value {
        Some(v) => v,
        None => {
            if let Some(def) = schema.get("default") {
                owned = def.clone();
                &owned
            } else {
                return Ok(None);
            }
        }
    };

    if let Some(one_of) = schema.get("oneOf").and_then(Value::as_array) {
        let mut first_err = String::new();
        for branch in one_of {
            match validate_schema(branch, Some(val), path) {
                Ok(v) => return Ok(v),
                Err(e) => {
                    if first_err.is_empty() {
                        first_err = e.message;
                    }
                }
            }
        }
        return Err(BridgeError::invalid_input(format!(
            "{path} matches none of the allowed shapes ({first_err})"
        )));
    }

    if let Some(c) = schema.get("const")
        && val != c
    {
        let rendered = serde_json::to_string(c).unwrap_or_default();
        return Err(BridgeError::invalid_input(format!(
            "{path} must be {rendered}"
        )));
    }

    if let Some(ty) = schema.get("type") {
        let types: Vec<&str> = match ty {
            Value::String(s) => vec![s.as_str()],
            Value::Array(arr) => arr.iter().filter_map(Value::as_str).collect(),
            _ => Vec::new(),
        };
        if !types.is_empty() && !types.iter().any(|t| is_type(val, t)) {
            return Err(BridgeError::invalid_input(format!(
                "{path} must be {} (got {})",
                types.join(" or "),
                value_type_name(val)
            )));
        }
    }

    if let Some(en) = schema.get("enum").and_then(Value::as_array)
        && !en.iter().any(|item| item == val)
    {
        let labels: Vec<String> = en
            .iter()
            .map(|x| match x {
                Value::String(s) => s.clone(),
                other => other.to_string(),
            })
            .collect();
        return Err(BridgeError::invalid_input(format!(
            "{path} must be one of {}",
            labels.join(", ")
        )));
    }

    if let Some(n) = val.as_f64() {
        if let Some(min) = schema.get("minimum").and_then(Value::as_f64)
            && n < min
        {
            return Err(BridgeError::invalid_input(format!(
                "{path} must be at least {}",
                format_num_bound(schema.get("minimum"))
            )));
        }
        if let Some(max) = schema.get("maximum").and_then(Value::as_f64)
            && n > max
        {
            return Err(BridgeError::invalid_input(format!(
                "{path} must be at most {}",
                format_num_bound(schema.get("maximum"))
            )));
        }
    }

    if let Some(s) = val.as_str() {
        let char_len = s.chars().count();
        if let Some(min_l) = schema.get("minLength").and_then(Value::as_u64)
            && (char_len as u64) < min_l
        {
            return Err(BridgeError::invalid_input(format!(
                "{path} must have at least {min_l} characters"
            )));
        }
        if let Some(max_l) = schema.get("maxLength").and_then(Value::as_u64)
            && (char_len as u64) > max_l
        {
            return Err(BridgeError::invalid_input(format!(
                "{path} must have at most {max_l} characters"
            )));
        }
        if let Some(pat) = schema.get("pattern").and_then(Value::as_str)
            && !match_cached_regex(pat, s, path)?
        {
            return Err(BridgeError::invalid_input(format!(
                "{path} does not match {pat}"
            )));
        }
        if schema.get("format").and_then(Value::as_str) == Some("date") && !is_valid_iso_date(s) {
            return Err(BridgeError::invalid_input(format!(
                "{path} must be a date YYYY-MM-DD"
            )));
        }
    }

    if let Some(arr) = val.as_array() {
        if let Some(min_i) = schema.get("minItems").and_then(Value::as_u64)
            && (arr.len() as u64) < min_i
        {
            return Err(BridgeError::invalid_input(format!(
                "{path} needs at least {min_i} items"
            )));
        }
        if let Some(max_i) = schema.get("maxItems").and_then(Value::as_u64)
            && (arr.len() as u64) > max_i
        {
            return Err(BridgeError::invalid_input(format!(
                "{path} takes at most {max_i} items"
            )));
        }
        if let Some(item_schema) = schema.get("items") {
            let mut out = Vec::with_capacity(arr.len());
            for (i, item) in arr.iter().enumerate() {
                let item_path = format!("{path}[{i}]");
                if let Some(v) = validate_schema(item_schema, Some(item), &item_path)? {
                    out.push(v);
                }
            }
            return Ok(Some(Value::Array(out)));
        }
    }

    if let Some(obj) = val.as_object() {
        let has_props = schema.get("properties").is_some();
        let has_addl = schema.get("additionalProperties").is_some();
        if has_props || has_addl {
            let props = schema.get("properties").and_then(Value::as_object);
            let addl = schema.get("additionalProperties");
            let mut out = Map::new();

            for (k, v) in obj {
                if props.is_some_and(|p| p.contains_key(k)) {
                    continue;
                }
                if addl == Some(&Value::Bool(false)) {
                    return Err(BridgeError::invalid_input(format!(
                        "{path} has no property {k}"
                    )));
                }
                if let Some(addl_schema) = addl.filter(|s| s.is_object()) {
                    let kpath = format!("{path}.{k}");
                    if let Some(checked) = validate_schema(addl_schema, Some(v), &kpath)? {
                        out.insert(k.clone(), checked);
                    }
                } else {
                    out.insert(k.clone(), v.clone());
                }
            }

            if let Some(req) = schema.get("required").and_then(Value::as_array) {
                for r in req {
                    if let Some(rk) = r.as_str() {
                        let has_default = props
                            .and_then(|p| p.get(rk))
                            .and_then(|s| s.get("default"))
                            .is_some();
                        if !obj.contains_key(rk) && !has_default {
                            return Err(BridgeError::invalid_input(format!(
                                "{path}.{rk} is required"
                            )));
                        }
                    }
                }
            }

            if let Some(props_map) = props {
                for (k, prop_schema) in props_map {
                    let kpath = format!("{path}.{k}");
                    if let Some(checked) = validate_schema(prop_schema, obj.get(k), &kpath)? {
                        out.insert(k.clone(), checked);
                    }
                }
            }
            return Ok(Some(Value::Object(out)));
        }
    }

    Ok(Some(val.clone()))
}

fn format_num_bound(v: Option<&Value>) -> String {
    match v {
        Some(Value::Number(n)) => n.to_string(),
        _ => String::new(),
    }
}
