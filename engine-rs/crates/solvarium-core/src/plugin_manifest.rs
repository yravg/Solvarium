//! Extension manifest parser & validator (`solvarium-extension.json`,
//! port of `app/src/plugins/manifest.js`).
//!
//! Pure, zero-panic validation of keys, semver, paths, scopes, placements,
//! SolvaMod `contributes`, prototype-pollution key rejection, and package file size caps.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

pub const MANIFEST_FILE: &str = "solvarium-extension.json";
pub const APP_ID: &str = "solvarium";
pub const MAX_MANIFEST_BYTES: usize = 64 * 1024;
pub const MAX_COMPONENT_BYTES: usize = 2 * 1024 * 1024;
pub const MAX_FILE_BYTES: usize = 8 * 1024 * 1024;
pub const MAX_PACKAGE_BYTES: usize = 32 * 1024 * 1024;
pub const MAX_ENTRIES: usize = 2000;
const MAX_ITEMS: usize = 64;
const MAX_TEXT: usize = 4000;

pub const SCOPES: &[&str] = &[
    "project:read",
    "schedule:read",
    "reports:read",
    "ui:dialogs",
    "ui:views",
    "agent:ask",
    "storage:device",
    "storage:user",
    "storage:org",
    "storage:project",
    "schedule:propose",
    "engine:run",
    "schedule:write",
    "calendars:write",
    "resources:write",
    "reports:write",
    "files:export",
    "files:import",
    "community:compose",
];

const RESERVED_SCOPES: &[&str] = &["calendars:write", "resources:write"];

pub const SPIDER_SCRIPT_SCOPES: &[&str] = &[
    "project:read",
    "schedule:read",
    "schedule:propose",
    "schedule:write",
    "engine:run",
    "reports:read",
    "reports:write",
    "files:export",
];

pub const PLACEMENTS: &[&str] = &[
    "ribbon.group",
    "main.tab",
    "dock.right",
    "dock.bottom",
    "projectWindow.tile",
    "palette",
    "gantt.rowMenu",
    "gantt.barMenu",
    "link.menu",
    "resource.menu",
    "wbs.menu",
    "inspector.section",
    "gantt.column",
    "kpi.card",
    "dashboard.tile",
    "validation.check",
    "level.menu",
    "file.import",
    "file.export",
    "report.export",
    "xl.ribbon",
    "agent.tool",
    "project.opened",
    "project.saved",
    "cpm.solved",
    "plan.levelled",
    "progress.updated",
    "routine.cadence",
];

const OPEN_AS: &[&str] = &["window", "panel", "dialog", "popover"];
const WHEN_SELECTED: &[&str] = &["activity", "milestone", "link", "resource", "wbs"];
const WHEN_VIEW: &[&str] = &["gantt", "network", "table", "histogram"];
const WHEN_PROFILE: &[&str] = &["day", "spider", "p6"];
pub const ENGINE_POINTS: &[&str] = &[
    "priority.rule",
    "duration.model",
    "calendar.pack",
    "check.pack",
    "risk.model",
    "cost.rule",
    "field.calc",
    "objective",
    "import.format",
    "export.format",
];
pub const ASSET_KINDS: &[&str] = &[
    "templates",
    "jobs",
    "calendars",
    "codes",
    "wbs",
    "fields",
    "layouts",
    "reports",
    "checks",
    "risks",
    "scripts",
    "wiki",
    "rates",
    "workbooks",
    "tour",
    "dashboards",
];
const COMMAND_KINDS: &[&str] = &["spider-script", "js"];
const TIERS: &[&str] = &["T0", "T1", "T2", "T3"];
pub const MOD_POINTS: &[&str] = &[
    "homePanel",
    "band",
    "statusItem",
    "slashCommand",
    "homeMenuItem",
];
pub const MOD_EVENTS: &[&str] = &[
    "project.opened",
    "cpm.solved",
    "project.saved",
    "plan.levelled",
    "progress.updated",
];
pub const HOME_TABS: &[&str] = &["file", "conn", "skedy", "view", "help", "quick"];
pub const BUILTIN_SLASH: &[&str] = &["health", "critical", "summary"];
pub const RUN_AT: &[&str] = &["app", "server"];
pub const CADENCES: &[&str] = &["hourly", "daily", "weekly", "monthly"];

const TOP: &[&str] = &[
    "key",
    "name",
    "version",
    "apps",
    "minApp",
    "author",
    "icon",
    "scopes",
    "windows",
    "commands",
    "engine",
    "assets",
    "agentTools",
    "help",
    "locales",
    "notes",
    "description",
    "licence",
    "homepage",
    "appScopes",
    "contributes",
];
const AUTHOR: &[&str] = &["name", "verified", "url"];
const WINDOW: &[&str] = &["id", "name", "entry", "placements", "size", "icon", "help"];
const COMMAND: &[&str] = &["id", "name", "kind", "file", "placements", "icon", "help"];
const ENGINE: &[&str] = &["id", "name", "point", "file"];
const TOOL: &[&str] = &["id", "tier", "command", "description"];
const HELP: &[&str] = &["topic", "file", "title"];
const PLACEMENT: &[&str] = &[
    "at", "tab", "openAs", "position", "when", "label", "icon", "tooltip", "help", "hotkey",
    "cadence", "run",
];
const WHEN: &[&str] = &["selected", "view", "profile"];
const SIZE: &[&str] = &["w", "h"];

/// Result of [`validate_manifest`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ManifestValidation {
    pub ok: bool,
    pub errors: Vec<String>,
}

/// Result of [`parse_manifest`].
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ParseManifestResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub manifest: Option<Value>,
    pub errors: Vec<String>,
}

fn is_bad_key(k: &str) -> bool {
    matches!(k, "__proto__" | "constructor" | "prototype")
}

/// Returns `true` if `s` is a connector scope `connectors:<name>`.
#[must_use]
pub fn is_connector_scope(s: &str) -> bool {
    let Some(rest) = s.strip_prefix("connectors:") else {
        return false;
    };
    let b = rest.as_bytes();
    !b.is_empty()
        && b.len() <= 40
        && b[0].is_ascii_lowercase()
        && b[1..]
            .iter()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-')
}

/// Approval tier of a manifest scope (`"T0"`..`"T3"`), or `None` if unknown.
#[must_use]
pub fn scope_tier(s: &str) -> Option<&'static str> {
    match s {
        "project:read" | "schedule:read" | "reports:read" | "ui:dialogs" | "ui:views"
        | "agent:ask" | "storage:device" | "storage:user" | "storage:org" | "storage:project" => {
            Some("T0")
        }
        "schedule:propose" | "engine:run" => Some("T1"),
        "schedule:write" | "calendars:write" | "resources:write" | "reports:write" => Some("T2"),
        "files:export" | "files:import" | "community:compose" => Some("T3"),
        other if is_connector_scope(other) => Some("T3"),
        _ => None,
    }
}

/// Reverse-domain extension key check (`^[a-z0-9][a-z0-9-]{0,39}(\.[a-z0-9][a-z0-9-]{0,39}){1,3}$`).
#[must_use]
pub fn is_key(k: &str) -> bool {
    let parts: Vec<&str> = k.split('.').collect();
    if parts.len() < 2 || parts.len() > 4 {
        return false;
    }
    parts.iter().all(|seg| {
        let b = seg.as_bytes();
        !b.is_empty()
            && b.len() <= 40
            && (b[0].is_ascii_lowercase() || b[0].is_ascii_digit())
            && b[1..]
                .iter()
                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-')
    })
}

fn is_id(s: &str) -> bool {
    let b = s.as_bytes();
    !b.is_empty()
        && b.len() <= 40
        && b[0].is_ascii_lowercase()
        && b[1..]
            .iter()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'_' || *c == b'-')
}

fn is_slash_name(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() >= 2
        && b.len() <= 32
        && b[0].is_ascii_lowercase()
        && b[1..]
            .iter()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-')
}

fn is_semver_part(s: &str) -> bool {
    if s == "0" {
        return true;
    }
    let b = s.as_bytes();
    !b.is_empty()
        && b.len() <= 5
        && matches!(b[0], b'1'..=b'9')
        && b.iter().all(u8::is_ascii_digit)
}

/// Semver check matching `SEMVER_RE` in `manifest.js`.
#[must_use]
pub fn is_semver(v: &str) -> bool {
    let (core, pre) = match v.split_once('-') {
        Some((c, p)) => (c, Some(p)),
        None => (v, None),
    };
    let parts: Vec<&str> = core.split('.').collect();
    if parts.len() != 3 || !parts.iter().all(|p| is_semver_part(p)) {
        return false;
    }
    if let Some(p) = pre {
        let b = p.as_bytes();
        if b.is_empty()
            || b.len() > 20
            || !b
                .iter()
                .all(|c| c.is_ascii_alphanumeric() || *c == b'.' || *c == b'-')
        {
            return false;
        }
    }
    true
}

/// Compare two semver strings (`-1`, `0`, `1`). Pre-releases sort before their release.
#[must_use]
pub fn semver_cmp(a: &str, b: &str) -> i8 {
    fn parse_parts(v: &str) -> (u64, u64, u64, u8, &str) {
        let (core, pre) = match v.split_once('-') {
            Some((c, p)) => (c, Some(p)),
            None => (v, None),
        };
        let mut it = core.split('.');
        let p1 = it.next().and_then(|s| s.parse::<u64>().ok());
        let p2 = it.next().and_then(|s| s.parse::<u64>().ok());
        let p3 = it.next().and_then(|s| s.parse::<u64>().ok());
        if let (Some(a), Some(b), Some(c), None) = (p1, p2, p3, it.next()) {
            match pre {
                Some(pr) if !pr.is_empty() => (a, b, c, 0, pr),
                _ => (a, b, c, 1, ""),
            }
        } else {
            (0, 0, 0, 1, "")
        }
    }
    let x = parse_parts(a);
    let y = parse_parts(b);
    match x.cmp(&y) {
        std::cmp::Ordering::Less => -1,
        std::cmp::Ordering::Equal => 0,
        std::cmp::Ordering::Greater => 1,
    }
}

fn is_app_ver(s: &str) -> bool {
    let parts: Vec<&str> = s.split('.').collect();
    if parts.len() < 2 || parts.len() > 3 {
        return false;
    }
    if parts[0].len() != 4 || !parts[0].bytes().all(|c| c.is_ascii_digit()) {
        return false;
    }
    if parts[1].is_empty() || parts[1].len() > 2 || !parts[1].bytes().all(|c| c.is_ascii_digit()) {
        return false;
    }
    if parts.len() == 3
        && (parts[2].is_empty()
            || parts[2].len() > 3
            || !parts[2].bytes().all(|c| c.is_ascii_digit()))
    {
        return false;
    }
    true
}

fn is_locale_code(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() == 2 {
        b[0].is_ascii_lowercase() && b[1].is_ascii_lowercase()
    } else if b.len() == 5 {
        b[0].is_ascii_lowercase()
            && b[1].is_ascii_lowercase()
            && b[2] == b'-'
            && b[3].is_ascii_uppercase()
            && b[4].is_ascii_uppercase()
    } else {
        false
    }
}

fn is_hotkey(s: &str) -> bool {
    let parts: Vec<&str> = s.split('+').collect();
    let Some((key, mods)) = parts.split_last() else {
        return false;
    };
    if !mods
        .iter()
        .all(|m| matches!(*m, "Ctrl" | "Alt" | "Shift" | "Meta"))
    {
        return false;
    }
    if key.len() == 1 {
        let c = key.as_bytes()[0];
        return c.is_ascii_alphanumeric() || matches!(c, b'/' | b'.' | b',' | b'[' | b']');
    }
    if let Some(rest) = key.strip_prefix('F')
        && (rest.len() == 1 || rest.len() == 2)
        && rest.bytes().all(|c| c.is_ascii_digit())
    {
        return true;
    }
    matches!(*key, "Enter" | "Esc" | "Tab" | "Space" | "Delete")
}

fn is_app_scope_str(s: &str) -> bool {
    let Some((a, b)) = s.split_once(':') else {
        return false;
    };
    let ab = a.as_bytes();
    let bb = b.as_bytes();
    !ab.is_empty()
        && ab.len() <= 40
        && ab[0].is_ascii_lowercase()
        && ab[1..]
            .iter()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-')
        && !bb.is_empty()
        && bb.len() <= 60
        && bb[0].is_ascii_lowercase()
        && bb[1..]
            .iter()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-' || *c == b':')
}

fn str_ok(v: Option<&Value>, max: usize) -> bool {
    v.and_then(Value::as_str)
        .is_some_and(|s| !s.trim().is_empty() && s.chars().count() <= max)
}

/// Validate a package-relative path (`pathError` in `manifest.js`).
#[must_use]
pub fn path_error(p: Option<&str>) -> Option<&'static str> {
    let Some(p) = p.filter(|s| !s.is_empty()) else {
        return Some("path must be a non-empty string");
    };
    if p.chars().count() > 200 {
        return Some("path is over 200 characters");
    }
    if p.contains('\\') {
        return Some("path uses a backslash");
    }
    // ^[a-zA-Z][a-zA-Z0-9+.-]*:
    if let Some(colon) = p.find(':') {
        let prefix = &p.as_bytes()[..colon];
        if !prefix.is_empty()
            && prefix[0].is_ascii_alphabetic()
            && prefix[1..]
                .iter()
                .all(|c| c.is_ascii_alphanumeric() || matches!(*c, b'+' | b'.' | b'-'))
        {
            return Some("path has a drive or a scheme");
        }
    }
    if p.starts_with('/') {
        return Some("path is absolute");
    }
    if p.split('/').any(|s| s.is_empty() || s == "." || s == "..") {
        return Some("path has an empty, \".\" or \"..\" segment");
    }
    if p.bytes()
        .any(|c| c <= 0x1f || matches!(c, b'<' | b'>' | b'|' | b'"' | b'?' | b'*'))
    {
        return Some("path has a character that is not allowed");
    }
    if p.split('/').any(is_bad_key) {
        return Some("path has a segment named __proto__, constructor or prototype");
    }
    None
}

fn proto_keys(v: &Value, at: &str, out: &mut Vec<String>) {
    match v {
        Value::Array(arr) => {
            for (i, x) in arr.iter().enumerate() {
                proto_keys(x, &format!("{at}[{i}]"), out);
            }
        }
        Value::Object(map) => {
            for (k, val) in map {
                let next = format!("{at}.{k}");
                if is_bad_key(k) {
                    out.push(next);
                } else {
                    proto_keys(val, &next, out);
                }
            }
        }
        _ => {}
    }
}

fn keys_err(o: &Map<String, Value>, allowed: &[&str], at: &str, e: &mut Vec<String>) {
    for k in o.keys() {
        if !allowed.contains(&k.as_str()) {
            e.push(format!("{at}: unknown key \"{k}\""));
        }
    }
}

fn server_run_of(c: &Map<String, Value>) -> bool {
    if c.get("kind").and_then(Value::as_str) != Some("js") {
        return false;
    }
    c.get("placements")
        .and_then(Value::as_array)
        .is_some_and(|arr| {
            arr.iter().any(|p| {
                p.as_object().is_some_and(|po| {
                    po.get("at").and_then(Value::as_str) == Some("routine.cadence")
                        && po.get("run").and_then(Value::as_str) == Some("server")
                })
            })
        })
}

fn point_keys(point: &str) -> &'static [&'static str] {
    match point {
        "homePanel" => &["id", "title", "command", "icon"],
        "band" => &["id", "command", "on"],
        "statusItem" => &["id", "command", "on", "opens"],
        "slashCommand" => &["name", "description", "command"],
        "homeMenuItem" => &["tab", "label", "opens"],
        _ => &[],
    }
}

fn contributes_errors(
    c: &Value,
    commands: &[Value],
    windows: &[Value],
    e: &mut Vec<String>,
) {
    let Some(cobj) = c.as_object() else {
        e.push("contributes must be an object of contribution points".to_string());
        return;
    };
    for k in cobj.keys() {
        if !MOD_POINTS.contains(&k.as_str()) {
            e.push(format!(
                "contributes: unknown contribution point \"{k}\" (one of {})",
                MOD_POINTS.join(", ")
            ));
        }
    }
    let js: HashSet<&str> = commands
        .iter()
        .filter_map(Value::as_object)
        .filter(|x| x.get("kind").and_then(Value::as_str) == Some("js"))
        .filter_map(|x| x.get("id").and_then(Value::as_str))
        .collect();
    let taken: HashSet<&str> = windows
        .iter()
        .chain(commands.iter())
        .filter_map(Value::as_object)
        .filter_map(|x| x.get("id").and_then(Value::as_str))
        .collect();

    let of_point = |point: &str, errs: &mut Vec<String>| -> Vec<&Value> {
        let Some(v) = cobj.get(point).filter(|v| !v.is_null()) else {
            return Vec::new();
        };
        let Some(arr) = v.as_array() else {
            errs.push(format!("contributes.{point} must be an array"));
            return Vec::new();
        };
        if arr.len() > 16 {
            errs.push(format!("contributes.{point}: at most 16 entries"));
        }
        arr.iter().collect()
    };

    let panels: HashSet<&str> = of_point("homePanel", e)
        .into_iter()
        .filter_map(Value::as_object)
        .filter_map(|p| p.get("id").and_then(Value::as_str))
        .collect();
    let slashes: HashSet<&str> = of_point("slashCommand", e)
        .into_iter()
        .filter_map(Value::as_object)
        .filter_map(|p| p.get("name").and_then(Value::as_str))
        .collect();

    let check_opens = |v: Option<&Value>, at: &str, slash_ok: bool, errs: &mut Vec<String>| {
        if let Some(s) = v.and_then(Value::as_str)
            && let Some((kind, id)) = s.split_once(':')
            && ((kind == "homePanel" && panels.contains(id))
                || (slash_ok && kind == "slash" && slashes.contains(id)))
        {
            return;
        }
        let extra = if slash_ok {
            " or a slashCommand (slash:<name>)"
        } else {
            ""
        };
        errs.push(format!(
            "{at}.opens must name a homePanel of this manifest (homePanel:<id>){extra}"
        ));
    };

    for &point in MOD_POINTS {
        let mut seen: HashSet<&str> = HashSet::new();
        let items = of_point(point, e);
        for (i, p) in items.into_iter().enumerate() {
            let at = format!("contributes.{point}[{i}]");
            let Some(po) = p.as_object() else {
                e.push(format!("{at} must be an object"));
                continue;
            };
            keys_err(po, point_keys(point), &at, e);
            if point != "homeMenuItem" {
                let cmd = po.get("command").and_then(Value::as_str).unwrap_or("");
                if !js.contains(cmd) {
                    e.push(format!(
                        "{at}.command must name a JS command (kind \"js\") of this manifest"
                    ));
                }
            }
            if point == "slashCommand" {
                let name = po.get("name").and_then(Value::as_str).unwrap_or("");
                if !is_slash_name(name) {
                    e.push(format!(
                        "{at}.name must be 2 to 32 lower-case letters, digits or -, starting with a letter (typed as /name)"
                    ));
                } else if BUILTIN_SLASH.contains(&name) {
                    e.push(format!("{at}.name \"{name}\" is a built-in command"));
                } else if !seen.insert(name) {
                    e.push(format!("contributes.{point}: duplicate name \"{name}\""));
                }
                if !str_ok(po.get("description"), 120) {
                    e.push(format!(
                        "{at}.description is required (at most 120 characters)"
                    ));
                }
            } else if point == "homeMenuItem" {
                let tab = po.get("tab").and_then(Value::as_str).unwrap_or("");
                if !HOME_TABS.contains(&tab) {
                    e.push(format!("{at}.tab must be one of {}", HOME_TABS.join(", ")));
                }
                if !str_ok(po.get("label"), 60) {
                    e.push(format!("{at}.label is required (at most 60 characters)"));
                }
                check_opens(po.get("opens"), &at, true, e);
            } else {
                let id = po.get("id").and_then(Value::as_str).unwrap_or("");
                if !is_id(id) {
                    e.push(format!(
                        "{at}.id must be lower-case letters, digits, _ or -, starting with a letter"
                    ));
                } else if !seen.insert(id) {
                    e.push(format!("contributes.{point}: duplicate id \"{id}\""));
                }
                if point == "homePanel" {
                    if !str_ok(po.get("title"), 60) {
                        e.push(format!("{at}.title is required (at most 60 characters)"));
                    }
                    let panel_id = format!("panel-{id}");
                    if taken.contains(panel_id.as_str()) {
                        e.push(format!(
                            "{at}.id: \"{panel_id}\" is already a window or command id"
                        ));
                    }
                    if po.get("icon").is_some_and(|v| !v.is_null()) && !str_ok(po.get("icon"), 200)
                    {
                        e.push(format!("{at}.icon must be a short text"));
                    }
                }
                if let Some(on_val) = po.get("on").filter(|v| !v.is_null()) {
                    let ok_on = on_val.as_array().is_some_and(|arr| {
                        arr.iter()
                            .all(|x| x.as_str().is_some_and(|s| MOD_EVENTS.contains(&s)))
                    });
                    if !ok_on {
                        e.push(format!(
                            "{at}.on must list events of {}",
                            MOD_EVENTS.join(", ")
                        ));
                    }
                }
                if po.get("opens").is_some_and(|v| !v.is_null()) {
                    check_opens(po.get("opens"), &at, false, e);
                }
            }
        }
    }
}

/// Parse and validate `solvarium-extension.json` text (`parseManifest` in `manifest.js`).
#[must_use]
pub fn parse_manifest(text: &str) -> ParseManifestResult {
    if text.len() > MAX_MANIFEST_BYTES {
        return ParseManifestResult {
            ok: false,
            manifest: None,
            errors: vec![format!(
                "{MANIFEST_FILE} is over {} KB",
                MAX_MANIFEST_BYTES / 1024
            )],
        };
    }
    let m: Value = match serde_json::from_str(text) {
        Ok(v) => v,
        Err(err) => {
            return ParseManifestResult {
                ok: false,
                manifest: None,
                errors: vec![format!("{MANIFEST_FILE} is not valid JSON: {err}")],
            };
        }
    };
    let mut bad = Vec::new();
    proto_keys(&m, "manifest", &mut bad);
    if !bad.is_empty() {
        return ParseManifestResult {
            ok: false,
            manifest: None,
            errors: bad
                .into_iter()
                .map(|p| {
                    let last = p.rsplit('.').next().unwrap_or("");
                    format!("{p}: the key \"{last}\" is not allowed")
                })
                .collect(),
        };
    }
    let r = validate_manifest(&m, APP_ID, None);
    ParseManifestResult {
        ok: r.ok,
        manifest: Some(m),
        errors: r.errors,
    }
}

/// Validate a parsed extension manifest JSON value (`validateManifest` in `manifest.js`).
/// Pass `file_sizes` (map of package path -> byte length) to enforce file existence and size caps.
#[must_use]
pub fn validate_manifest(
    m: &Value,
    app: &str,
    file_sizes: Option<&HashMap<String, usize>>,
) -> ManifestValidation {
    let Some(mobj) = m.as_object() else {
        return ManifestValidation {
            ok: false,
            errors: vec!["the manifest must be a JSON object".to_string()],
        };
    };
    let mut bad = Vec::new();
    proto_keys(m, "manifest", &mut bad);
    if !bad.is_empty() {
        return ManifestValidation {
            ok: false,
            errors: bad
                .into_iter()
                .map(|p| {
                    let last = p.rsplit('.').next().unwrap_or("");
                    format!("{p}: the key \"{last}\" is not allowed")
                })
                .collect(),
        };
    }

    let mut e: Vec<String> = Vec::new();
    let mut used: HashMap<String, usize> = HashMap::new();

    let list = |v: Option<&Value>, at: &str, errs: &mut Vec<String>| -> Vec<Value> {
        let Some(val) = v.filter(|x| !x.is_null()) else {
            return Vec::new();
        };
        let Some(arr) = val.as_array() else {
            errs.push(format!("{at} must be an array"));
            return Vec::new();
        };
        if arr.len() > MAX_ITEMS {
            errs.push(format!("{at}: at most {MAX_ITEMS} entries"));
        }
        arr.clone()
    };

    let mut add_file = |p: Option<&Value>, at: &str, cap: usize, errs: &mut Vec<String>| {
        let ps = p.and_then(Value::as_str);
        if let Some(pe) = path_error(ps) {
            errs.push(format!("{at}: {pe}"));
            return;
        }
        if let Some(path) = ps {
            let entry = used.entry(path.to_string()).or_insert(cap);
            if cap < *entry {
                *entry = cap;
            }
        }
    };

    let check_ids = |arr: &[Value], at: &str, errs: &mut Vec<String>| {
        let mut seen: HashSet<&str> = HashSet::new();
        for (i, x) in arr.iter().enumerate() {
            let Some(xo) = x.as_object() else {
                continue;
            };
            let id = xo.get("id").and_then(Value::as_str).unwrap_or("");
            if !is_id(id) {
                errs.push(format!(
                    "{at}[{i}].id must be lower-case letters, digits, _ or -, starting with a letter"
                ));
            } else if !seen.insert(id) {
                errs.push(format!("{at}: duplicate id \"{id}\""));
            }
        }
    };

    let check_placements = |v: Option<&Value>, at: &str, errs: &mut Vec<String>| {
        for (i, p) in list(v, at, errs).into_iter().enumerate() {
            let pa = format!("{at}[{i}]");
            let Some(po) = p.as_object() else {
                errs.push(format!("{pa} must be an object"));
                continue;
            };
            keys_err(po, PLACEMENT, &pa, errs);
            let at_val = po.get("at").and_then(Value::as_str);
            if !at_val.is_some_and(|s| PLACEMENTS.contains(&s)) {
                let shown = po
                    .get("at")
                    .and_then(Value::as_str)
                    .unwrap_or("undefined");
                errs.push(format!("{pa}: unknown placement \"{shown}\""));
            }
            if let Some(oa) = po.get("openAs").filter(|x| !x.is_null())
                && !oa.as_str().is_some_and(|s| OPEN_AS.contains(&s))
            {
                errs.push(format!("{pa}.openAs must be one of {}", OPEN_AS.join(", ")));
            }
            if let Some(hk) = po.get("hotkey").filter(|x| !x.is_null())
                && !hk.as_str().is_some_and(is_hotkey)
            {
                errs.push(format!("{pa}.hotkey format: Ctrl+Shift+K"));
            }
            let cad = po.get("cadence").filter(|x| !x.is_null());
            if at_val == Some("routine.cadence") {
                if !cad.and_then(Value::as_str).is_some_and(|s| CADENCES.contains(&s)) {
                    errs.push(format!(
                        "{pa}.cadence must be one of {}",
                        CADENCES.join(", ")
                    ));
                }
            } else if cad.is_some() {
                errs.push(format!("{pa}.cadence belongs to routine.cadence only"));
            }
            if let Some(rv) = po.get("run").filter(|x| !x.is_null())
                && (at_val != Some("routine.cadence")
                    || !rv.as_str().is_some_and(|s| RUN_AT.contains(&s)))
            {
                if at_val == Some("routine.cadence") {
                    errs.push(format!("{pa}.run must be one of {}", RUN_AT.join(", ")));
                } else {
                    errs.push(format!("{pa}.run belongs to routine.cadence only"));
                }
            }
            for k in ["tab", "position", "label", "icon", "tooltip", "help"] {
                if po.get(k).is_some_and(|x| !x.is_null()) && !str_ok(po.get(k), 200) {
                    errs.push(format!("{pa}.{k} must be a short text"));
                }
            }
            if let Some(w) = po.get("when").filter(|x| !x.is_null()) {
                let Some(wo) = w.as_object() else {
                    errs.push(format!("{pa}.when must be an object"));
                    continue;
                };
                keys_err(wo, WHEN, &format!("{pa}.when"), errs);
                if let Some(sel) = wo.get("selected").filter(|x| !x.is_null())
                    && !sel.as_str().is_some_and(|s| WHEN_SELECTED.contains(&s))
                {
                    errs.push(format!(
                        "{pa}.when.selected must be one of {}",
                        WHEN_SELECTED.join(", ")
                    ));
                }
                if let Some(vw) = wo.get("view").filter(|x| !x.is_null())
                    && !vw.as_str().is_some_and(|s| WHEN_VIEW.contains(&s))
                {
                    errs.push(format!(
                        "{pa}.when.view must be one of {}",
                        WHEN_VIEW.join(", ")
                    ));
                }
                if let Some(pr) = wo.get("profile").filter(|x| !x.is_null())
                    && !pr.as_str().is_some_and(|s| WHEN_PROFILE.contains(&s))
                {
                    errs.push(format!(
                        "{pa}.when.profile must be one of {}",
                        WHEN_PROFILE.join(", ")
                    ));
                }
            }
        }
    };

    keys_err(mobj, TOP, "manifest", &mut e);
    if !mobj.get("key").and_then(Value::as_str).is_some_and(is_key) {
        e.push("key must be reverse-domain lower case, like acme.lookahead".to_string());
    }
    if !str_ok(mobj.get("name"), 80) {
        e.push("name is required (at most 80 characters)".to_string());
    }
    if !mobj
        .get("version")
        .and_then(Value::as_str)
        .is_some_and(is_semver)
    {
        e.push("version must be semver, like 1.2.0".to_string());
    }
    let apps_arr = mobj.get("apps").and_then(Value::as_array);
    let apps_valid = apps_arr.is_some_and(|arr| {
        !arr.is_empty() && arr.iter().all(|a| a.as_str().is_some_and(is_id))
    });
    if !apps_valid {
        e.push("apps must list the apps it runs in, like [\"solvarium\"]".to_string());
    } else if !apps_arr.is_some_and(|arr| arr.iter().any(|a| a.as_str() == Some(app))) {
        e.push(format!("apps does not include \"{app}\""));
    }

    if let Some(as_val) = mobj.get("appScopes").filter(|x| !x.is_null()) {
        let Some(aso) = as_val.as_object() else {
            e.push("appScopes must be an object { app: [scope] }".to_string());
            return ManifestValidation {
                ok: false,
                errors: e,
            };
        };
        for (k, v) in aso {
            let in_apps = apps_arr.is_some_and(|arr| arr.iter().any(|a| a.as_str() == Some(k)));
            if k == app || !in_apps {
                e.push(format!("appScopes.{k} must name another app of apps"));
            } else {
                let ok_list = v.as_array().is_some_and(|arr| {
                    arr.len() <= MAX_ITEMS
                        && arr.iter().all(|s| s.as_str().is_some_and(is_app_scope_str))
                });
                if !ok_list {
                    e.push(format!(
                        "appScopes.{k} must be a list of scopes like cards:read"
                    ));
                }
            }
        }
    }

    if let Some(ma) = mobj.get("minApp").filter(|x| !x.is_null())
        && !ma.as_str().is_some_and(is_app_ver)
    {
        e.push("minApp must look like 2026.10".to_string());
    }
    if let Some(au) = mobj.get("author").filter(|x| !x.is_null()) {
        if let Some(ao) = au.as_object() {
            keys_err(ao, AUTHOR, "author", &mut e);
            if !str_ok(ao.get("name"), 80) {
                e.push("author.name is required".to_string());
            }
            if let Some(ver) = ao.get("verified").filter(|x| !x.is_null())
                && !ver.is_boolean()
            {
                e.push("author.verified must be true or false".to_string());
            }
        } else {
            e.push("author must be an object".to_string());
        }
    }
    for k in ["icon", "licence", "homepage"] {
        if mobj.get(k).is_some_and(|x| !x.is_null()) && !str_ok(mobj.get(k), 200) {
            e.push(format!("{k} must be a short text"));
        }
    }
    for k in ["notes", "description"] {
        if let Some(val) = mobj.get(k).filter(|x| !x.is_null())
            && !val
                .as_str()
                .is_some_and(|s| s.chars().count() <= MAX_TEXT)
        {
            e.push(format!(
                "{k} must be text of at most {MAX_TEXT} characters"
            ));
        }
    }

    let windows = list(mobj.get("windows"), "windows", &mut e);
    let commands = list(mobj.get("commands"), "commands", &mut e);
    let engine = list(mobj.get("engine"), "engine", &mut e);
    let tools = list(mobj.get("agentTools"), "agentTools", &mut e);
    let help = list(mobj.get("help"), "help", &mut e);
    check_ids(&windows, "windows", &mut e);
    check_ids(&commands, "commands", &mut e);
    check_ids(&engine, "engine", &mut e);
    check_ids(&tools, "agentTools", &mut e);

    for (i, w) in windows.iter().enumerate() {
        let at = format!("windows[{i}]");
        let Some(wo) = w.as_object() else {
            e.push(format!("{at} must be an object"));
            continue;
        };
        keys_err(wo, WINDOW, &at, &mut e);
        add_file(
            wo.get("entry"),
            &format!("{at}.entry"),
            MAX_COMPONENT_BYTES,
            &mut e,
        );
        check_placements(wo.get("placements"), &format!("{at}.placements"), &mut e);
        if wo.get("name").is_some_and(|x| !x.is_null()) && !str_ok(wo.get("name"), 80) {
            e.push(format!("{at}.name must be a short text"));
        }
        if let Some(sz) = wo.get("size").filter(|x| !x.is_null()) {
            if let Some(so) = sz.as_object() {
                keys_err(so, SIZE, &format!("{at}.size"), &mut e);
                for k in SIZE {
                    let ok = so.get(*k).and_then(Value::as_f64).is_some_and(|n| {
                        n.is_finite() && n.fract() == 0.0 && (200.0..=4000.0).contains(&n)
                    });
                    if !ok {
                        e.push(format!("{at}.size.{k} must be 200..4000"));
                    }
                }
            } else {
                e.push(format!("{at}.size must be {{ w, h }}"));
            }
        }
    }

    for (i, c) in commands.iter().enumerate() {
        let at = format!("commands[{i}]");
        let Some(co) = c.as_object() else {
            e.push(format!("{at} must be an object"));
            continue;
        };
        keys_err(co, COMMAND, &at, &mut e);
        let kind = co.get("kind").and_then(Value::as_str);
        if !kind.is_some_and(|s| COMMAND_KINDS.contains(&s)) {
            e.push(format!(
                "{at}.kind must be one of {}",
                COMMAND_KINDS.join(", ")
            ));
        }
        add_file(
            co.get("file"),
            &format!("{at}.file"),
            MAX_COMPONENT_BYTES,
            &mut e,
        );
        check_placements(co.get("placements"), &format!("{at}.placements"), &mut e);
        if kind != Some("js")
            && co
                .get("placements")
                .and_then(Value::as_array)
                .is_some_and(|arr| {
                    arr.iter().any(|p| {
                        p.as_object()
                            .and_then(|po| po.get("run"))
                            .and_then(Value::as_str)
                            == Some("server")
                    })
                })
        {
            e.push(format!("{at}: only a JS command runs on the server"));
        }
    }

    for (i, r) in engine.iter().enumerate() {
        let at = format!("engine[{i}]");
        let Some(ro) = r.as_object() else {
            e.push(format!("{at} must be an object"));
            continue;
        };
        keys_err(ro, ENGINE, &at, &mut e);
        let point = ro.get("point").and_then(Value::as_str);
        if !point.is_some_and(|s| ENGINE_POINTS.contains(&s)) {
            e.push(format!(
                "{at}.point must be one of {}",
                ENGINE_POINTS.join(", ")
            ));
        }
        add_file(
            ro.get("file"),
            &format!("{at}.file"),
            MAX_COMPONENT_BYTES,
            &mut e,
        );
        if let Some(f) = ro.get("file").and_then(Value::as_str)
            && f.to_ascii_lowercase().ends_with(".wasm")
            && point != Some("priority.rule")
        {
            e.push(format!("{at}: a .wasm rule is a priority.rule only"));
        }
    }

    let cmd_ids: HashSet<&str> = commands
        .iter()
        .filter_map(Value::as_object)
        .filter_map(|c| c.get("id").and_then(Value::as_str))
        .collect();
    for (i, t) in tools.iter().enumerate() {
        let at = format!("agentTools[{i}]");
        let Some(to) = t.as_object() else {
            e.push(format!("{at} must be an object"));
            continue;
        };
        keys_err(to, TOOL, &at, &mut e);
        if !to
            .get("tier")
            .and_then(Value::as_str)
            .is_some_and(|s| TIERS.contains(&s))
        {
            e.push(format!("{at}.tier must be one of {}", TIERS.join(", ")));
        }
        let cmd = to.get("command").and_then(Value::as_str).unwrap_or("");
        if !cmd_ids.contains(cmd) {
            e.push(format!(
                "{at}.command must name one of the commands of this manifest"
            ));
        }
    }

    for (i, h) in help.iter().enumerate() {
        let at = format!("help[{i}]");
        let Some(ho) = h.as_object() else {
            e.push(format!("{at} must be an object"));
            continue;
        };
        keys_err(ho, HELP, &at, &mut e);
        if !ho
            .get("topic")
            .and_then(Value::as_str)
            .is_some_and(is_id)
        {
            e.push(format!("{at}.topic must be an id"));
        }
        add_file(
            ho.get("file"),
            &format!("{at}.file"),
            MAX_FILE_BYTES,
            &mut e,
        );
    }

    if let Some(assets_val) = mobj.get("assets").filter(|x| !x.is_null()) {
        if let Some(ao) = assets_val.as_object() {
            keys_err(ao, ASSET_KINDS, "assets", &mut e);
            for &k in ASSET_KINDS {
                for (i, p) in list(ao.get(k), &format!("assets.{k}"), &mut e)
                    .iter()
                    .enumerate()
                {
                    add_file(Some(p), &format!("assets.{k}[{i}]"), MAX_FILE_BYTES, &mut e);
                }
            }
        } else {
            e.push("assets must be an object".to_string());
        }
    }

    if let Some(loc_val) = mobj.get("locales").filter(|x| !x.is_null()) {
        if let Some(lo) = loc_val.as_object() {
            for (lang, p) in lo {
                if !is_locale_code(lang) {
                    e.push(format!(
                        "locales: \"{lang}\" is not a locale code like en or pt-BR"
                    ));
                }
                add_file(Some(p), &format!("locales.{lang}"), MAX_FILE_BYTES, &mut e);
            }
        } else {
            e.push("locales must be an object".to_string());
        }
    }

    if let Some(contrib) = mobj.get("contributes").filter(|x| !x.is_null()) {
        contributes_errors(contrib, &commands, &windows, &mut e);
    }

    let scopes = list(mobj.get("scopes"), "scopes", &mut e);
    let mut reach: HashSet<&str> = HashSet::new();
    if !windows.is_empty()
        || commands
            .iter()
            .filter_map(Value::as_object)
            .any(|c| c.get("kind").and_then(Value::as_str) == Some("js"))
    {
        for &s in SCOPES {
            reach.insert(s);
        }
    }
    if commands
        .iter()
        .filter_map(Value::as_object)
        .any(|c| c.get("kind").and_then(Value::as_str) == Some("spider-script"))
    {
        for &s in SPIDER_SCRIPT_SCOPES {
            reach.insert(s);
        }
    }
    let mut seen_scope: HashSet<String> = HashSet::new();
    let server_run = commands
        .iter()
        .filter_map(Value::as_object)
        .any(server_run_of);
    for sv in &scopes {
        let s = sv.as_str().unwrap_or("");
        if !SCOPES.contains(&s) && !is_connector_scope(s) {
            e.push(format!("unknown scope \"{s}\""));
            continue;
        }
        if !seen_scope.insert(s.to_string()) {
            e.push(format!("duplicate scope \"{s}\""));
            continue;
        }
        if is_connector_scope(s) {
            if !server_run {
                e.push(format!(
                    "scope \"{s}\" is not needed: only a JS command placed on routine.cadence with run \"server\" can call a connector"
                ));
            }
            continue;
        }
        if RESERVED_SCOPES.contains(&s) {
            e.push(format!(
                "scope \"{s}\" is reserved: no sol.* method uses it yet"
            ));
        } else if !reach.contains(s) {
            e.push(format!(
                "scope \"{s}\" is not needed: no window, JS command or Spider-script command of this package can use it"
            ));
        }
    }

    if let Some(files) = file_sizes {
        let total: usize = files.values().copied().sum();
        if total > MAX_PACKAGE_BYTES {
            e.push(format!(
                "the package is over {} MB unpacked",
                MAX_PACKAGE_BYTES / 1_048_576
            ));
        }
        for (p, cap) in &used {
            match files.get(p) {
                None => e.push(format!("{p} is named in the manifest but not in the package")),
                Some(&sz) if sz > *cap => {
                    e.push(format!("{p} is over {} MB", cap / 1_048_576));
                }
                _ => {}
            }
        }
    }

    ManifestValidation {
        ok: e.is_empty(),
        errors: e,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_valid_manifest_and_rejects_proto_keys() {
        let good = r#"{
            "key": "acme.lookahead",
            "name": "Lookahead Helper",
            "version": "1.2.0",
            "apps": ["solvarium"],
            "scopes": ["project:read"],
            "windows": [{ "id": "main", "entry": "index.html" }]
        }"#;
        let r = parse_manifest(good);
        assert!(r.ok, "errors: {:?}", r.errors);

        let bad = r#"{"key":"acme.a","name":"A","version":"1.0.0","apps":["solvarium"],"__proto__":{}}"#;
        let rb = parse_manifest(bad);
        assert!(!rb.ok);
        assert!(rb.errors[0].contains("__proto__"));
    }

    #[test]
    fn compares_semver_and_paths() {
        assert_eq!(semver_cmp("1.0.0-alpha", "1.0.0"), -1);
        assert_eq!(semver_cmp("1.2.0", "1.2.0"), 0);
        assert!(path_error(Some("../escape.js")).is_some());
        assert!(path_error(Some("src/main.js")).is_none());
    }
}
