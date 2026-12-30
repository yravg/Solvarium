//! The pure extension rules the org store and the public store share, ported from the app's own modules so both servers say the same
//! thing: `app/src/plugins/manifest.js` (`validateManifest`, `filesError`, `pathError`, `semverCmp`, `scopeTier`, `isKey`,
//! `isSemver`), `policy.js` (`normalizePolicy`, `refusal`, `allows('publicStore')`, `licencePermitsFork`), `scan.js`
//! (`scanPackage`), `storeModel.js` (`kindOf`) and the structural checks of `wasmRule.js` `instrument`. Every sentence and its order
//! are the JS ones. JS semantics kept on purpose: `String(v)` in messages, `x || ''` before a regex test, Set membership by
//! SameValueZero (an object is equal to itself only), and the TypeError `serverRunOf` throws on non-array placements.
//! Not equal: `instrument` does not run `WebAssembly.validate` (no WebAssembly engine here), so a .wasm rule that passes the
//! structural checks but is not a valid module is not refused by the Rust scan; the app still refuses it when it loads.

use crate::js;
use crate::jsvalue::{JsValue, to_js_string};
use regex::{Regex, RegexBuilder};
use std::cmp::Ordering;
use std::sync::OnceLock;

pub(crate) const APP_ID: &str = "solvarium";
pub(crate) const MAX_PACKAGE_BYTES: usize = 32 * 1024 * 1024;
const MAX_COMPONENT_BYTES: usize = 2 * 1024 * 1024;
const MAX_FILE_BYTES: usize = 8 * 1024 * 1024;
const MAX_ENTRIES: usize = 2000;
const MAX_ITEMS: usize = 64;
const MAX_TEXT: usize = 4000;

#[rustfmt::skip]
const SCOPE_TIER: [(&str, &str); 19] = [
    ("project:read", "T0"), ("schedule:read", "T0"), ("reports:read", "T0"), ("ui:dialogs", "T0"), ("ui:views", "T0"), ("agent:ask", "T0"),
    ("storage:device", "T0"), ("storage:user", "T0"), ("storage:org", "T0"), ("storage:project", "T0"),
    ("schedule:propose", "T1"), ("engine:run", "T1"),
    ("schedule:write", "T2"), ("calendars:write", "T2"), ("resources:write", "T2"), ("reports:write", "T2"),
    ("files:export", "T3"), ("files:import", "T3"), ("community:compose", "T3"),
];
const RESERVED_SCOPES: [&str; 2] = ["calendars:write", "resources:write"];
#[rustfmt::skip]
const PLACEMENTS: [&str; 28] = ["ribbon.group", "main.tab", "dock.right", "dock.bottom", "projectWindow.tile", "palette", "gantt.rowMenu", "gantt.barMenu", "link.menu",
    "resource.menu", "wbs.menu", "inspector.section", "gantt.column", "kpi.card", "dashboard.tile", "validation.check", "level.menu", "file.import", "file.export",
    "report.export", "xl.ribbon", "agent.tool", "project.opened", "project.saved", "cpm.solved", "plan.levelled", "progress.updated", "routine.cadence"];
const OPEN_AS: [&str; 4] = ["window", "panel", "dialog", "popover"];
const WHEN_SELECTED: [&str; 5] = ["activity", "milestone", "link", "resource", "wbs"];
const WHEN_VIEW: [&str; 4] = ["gantt", "network", "table", "histogram"];
const WHEN_PROFILE: [&str; 3] = ["day", "spider", "p6"];
#[rustfmt::skip]
const ENGINE_POINTS: [&str; 10] = ["priority.rule", "duration.model", "calendar.pack", "check.pack", "risk.model", "cost.rule", "field.calc", "objective", "import.format", "export.format"];
#[rustfmt::skip]
const ASSET_KINDS: [&str; 16] = ["templates", "jobs", "calendars", "codes", "wbs", "fields", "layouts", "reports", "checks", "risks", "scripts", "wiki", "rates", "workbooks", "tour", "dashboards"];
const COMMAND_KINDS: [&str; 2] = ["spider-script", "js"];
const TIERS: [&str; 4] = ["T0", "T1", "T2", "T3"];
#[rustfmt::skip]
const SPIDER_SCRIPT_SCOPES: [&str; 8] = ["project:read", "schedule:read", "schedule:propose", "schedule:write", "engine:run", "reports:read", "reports:write", "files:export"];
#[rustfmt::skip]
const TOP: [&str; 21] = ["key", "name", "version", "apps", "minApp", "author", "icon", "scopes", "windows", "commands", "engine", "assets", "agentTools", "help", "locales", "notes", "description", "licence", "homepage", "appScopes", "contributes"];
const MOD_POINTS: [&str; 5] = [
    "homePanel",
    "band",
    "statusItem",
    "slashCommand",
    "homeMenuItem",
];
const MOD_EVENTS: [&str; 5] = [
    "project.opened",
    "cpm.solved",
    "project.saved",
    "plan.levelled",
    "progress.updated",
];
const HOME_TABS: [&str; 6] = ["file", "conn", "skedy", "view", "help", "quick"];
const BUILTIN_SLASH: [&str; 3] = ["health", "critical", "summary"];
const AUTHOR: [&str; 3] = ["name", "verified", "url"];
const WINDOW: [&str; 7] = ["id", "name", "entry", "placements", "size", "icon", "help"];
const COMMAND: [&str; 7] = ["id", "name", "kind", "file", "placements", "icon", "help"];
const ENGINE: [&str; 4] = ["id", "name", "point", "file"];
const TOOL: [&str; 4] = ["id", "tier", "command", "description"];
const HELP: [&str; 3] = ["topic", "file", "title"];
#[rustfmt::skip]
const PLACEMENT: [&str; 12] = ["at", "tab", "openAs", "position", "when", "label", "icon", "tooltip", "help", "hotkey", "cadence", "run"];
const RUN_AT: [&str; 2] = ["app", "server"];
const CADENCES: [&str; 4] = ["hourly", "daily", "weekly", "monthly"];
const WHEN: [&str; 3] = ["selected", "view", "profile"];
const SIZE: [&str; 2] = ["w", "h"];
const BAD_KEYS: [&str; 3] = ["__proto__", "constructor", "prototype"];

fn point_keys(point: &str) -> &'static [&'static str] {
    match point {
        "homePanel" => &["id", "title", "command", "icon"],
        "band" => &["id", "command", "on"],
        "statusItem" => &["id", "command", "on", "opens"],
        "slashCommand" => &["name", "description", "command"],
        _ => &["tab", "label", "opens"],
    }
}

struct Rx(Option<Regex>);
impl Rx {
    fn is_match(&self, s: &str) -> bool {
        self.0.as_ref().is_some_and(|r| r.is_match(s))
    }
    fn captures<'a>(&self, s: &'a str) -> Option<regex::Captures<'a>> {
        self.0.as_ref().and_then(|r| r.captures(s))
    }
    fn find<'a>(&self, s: &'a str) -> Option<regex::Match<'a>> {
        self.0.as_ref().and_then(|r| r.find(s))
    }
}

fn re(cell: &'static OnceLock<Rx>, src: &str) -> &'static Rx {
    cell.get_or_init(|| Rx(RegexBuilder::new(src).unicode(false).build().ok()))
}
macro_rules! rx {
    ($name:ident, $src:expr) => {
        fn $name() -> &'static Rx {
            static C: OnceLock<Rx> = OnceLock::new();
            re(&C, $src)
        }
    };
}
rx!(
    key_re,
    r"^[a-z0-9][a-z0-9-]{0,39}(\.[a-z0-9][a-z0-9-]{0,39}){1,3}$"
);
rx!(id_re, r"^[a-z][a-z0-9_-]{0,39}$");
rx!(
    semver_re,
    r"^(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})(-[0-9A-Za-z.-]{1,20})?$"
);
rx!(app_ver_re, r"^\d{4}\.\d{1,2}(\.\d{1,3})?$");
rx!(locale_re, r"^[a-z]{2}(-[A-Z]{2})?$");
rx!(
    hotkey_re,
    r"^((Ctrl|Alt|Shift|Meta)\+)*([A-Za-z0-9]|F\d{1,2}|Enter|Esc|Tab|Space|Delete|/|\.|,|\[|\])$"
);
rx!(slash_re, r"^[a-z][a-z0-9-]{1,31}$");
rx!(connector_re, r"^connectors:[a-z][a-z0-9-]{0,39}$");
rx!(
    app_scope_re,
    r"^[a-z][a-z0-9-]{0,39}:[a-z][a-z0-9:-]{0,59}$"
);
rx!(drive_re, r"^[a-zA-Z][a-zA-Z0-9+.-]*:");
fn semver_parts() -> &'static Rx {
    static C: OnceLock<Rx> = OnceLock::new();
    C.get_or_init(|| Rx(Regex::new(r"^([0-9]+)\.([0-9]+)\.([0-9]+)(?:-(.+))?$").ok()))
}

/// `isKey(k)`
pub(crate) fn is_key(k: &str) -> bool {
    key_re().is_match(k)
}
/// `isKey(v)` of any value
pub(crate) fn is_key_v(v: Option<&JsValue>) -> bool {
    matches!(v, Some(JsValue::Str(s)) if is_key(s))
}
/// `isSemver(v)`
pub(crate) fn is_semver(v: &str) -> bool {
    semver_re().is_match(v)
}

/// `semverCmp(a, b)`: -1, 0 or 1; a pre-release sorts before its release; text that is not a version counts as 0.0.0.
pub(crate) fn semver_cmp(a: &str, b: &str) -> Ordering {
    let p = |v: &str| -> (f64, f64, f64, u8, String) {
        match semver_parts().captures(v) {
            Some(c) => {
                let n = |i: usize| c.get(i).map_or(0.0, |m| js::number_of_str(m.as_str()));
                let pre = c.get(4).map(|m| m.as_str().to_string());
                (
                    n(1),
                    n(2),
                    n(3),
                    u8::from(pre.is_none()),
                    pre.unwrap_or_default(),
                )
            }
            // `|| [0, 0, 0, 0]`: m[4] is undefined, so a text that is not a version counts as 0.0.0 (a release)
            None => (0.0, 0.0, 0.0, 1, String::new()),
        }
    };
    let (x, y) = (p(a), p(b));
    let num = |l: f64, r: f64| -> Option<Ordering> {
        if l == r {
            None
        } else if l < r {
            Some(Ordering::Less)
        } else {
            Some(Ordering::Greater)
        }
    };
    if let Some(o) = num(x.0, y.0)
        .or_else(|| num(x.1, y.1))
        .or_else(|| num(x.2, y.2))
    {
        return o;
    }
    if x.3 != y.3 {
        return x.3.cmp(&y.3);
    }
    if x.4 != y.4 {
        return utf16_cmp(&x.4, &y.4);
    }
    Ordering::Equal
}

/// JS string order (UTF-16 code units), as `<` and the default `sort()` use.
pub(crate) fn utf16_cmp(a: &str, b: &str) -> Ordering {
    a.encode_utf16().cmp(b.encode_utf16())
}

/// `arr.sort(semverCmp)`: a stable sort with the comparator.
pub(crate) fn sort_semver(v: &mut [String]) {
    v.sort_by(|a, b| semver_cmp(a, b));
}

/// `scopeTier(s)`
pub(crate) fn scope_tier(s: &str) -> Option<&'static str> {
    SCOPE_TIER
        .iter()
        .find(|(k, _)| *k == s)
        .map(|(_, t)| *t)
        .or_else(|| connector_re().is_match(s).then_some("T3"))
}

/// `scopeTier(v)` of any value, as JSON (`null` when none).
pub(crate) fn scope_tier_json(v: &JsValue) -> String {
    match v {
        JsValue::Str(s) => scope_tier(s).map_or_else(|| "null".into(), |t| format!("\"{t}\"")),
        _ => "null".into(),
    }
}

fn is_connector(v: &JsValue) -> bool {
    matches!(v, JsValue::Str(s) if connector_re().is_match(s))
}

/// `kindOf(m)` of storeModel.js
pub(crate) fn kind_of(m: &JsValue) -> &'static str {
    let n = |k: &str| m.get(k).filter(|v| v.truthy()).map_or(0, len_of);
    if n("windows") > 0 {
        "window"
    } else if n("commands") > 0 {
        "command"
    } else if n("engine") > 0 {
        "engine"
    } else {
        "pack"
    }
}

/// `.length` of a value (an array's items, a string's UTF-16 units, else 0 as `undefined` is never > 0).
fn len_of(v: &JsValue) -> usize {
    match v {
        JsValue::Arr(a) => a.len(),
        JsValue::Str(s) => js::utf16_len(s),
        _ => 0,
    }
}

fn is_obj(v: Option<&JsValue>) -> bool {
    matches!(v, Some(JsValue::Obj(_)))
}
fn nullish(v: Option<&JsValue>) -> bool {
    matches!(v, None | Some(JsValue::Null))
}
/// `String(v)` with `None` as `undefined`
fn s(v: Option<&JsValue>) -> String {
    to_js_string(v)
}
/// `String(v || '')`
fn or_empty(v: Option<&JsValue>) -> String {
    match v {
        Some(x) if x.truthy() => x.string(),
        _ => String::new(),
    }
}
/// `str(v, max)`: a non-blank string of at most `max` UTF-16 units
fn short(v: Option<&JsValue>, max: usize) -> bool {
    matches!(v, Some(JsValue::Str(x)) if !js::trim(x).is_empty() && js::utf16_len(x) <= max)
}
/// `LIST.includes(v)`
fn one_of(list: &[&str], v: Option<&JsValue>) -> bool {
    matches!(v, Some(JsValue::Str(x)) if list.contains(&x.as_str()))
}
fn keys_of(v: &JsValue) -> Vec<&str> {
    match v {
        JsValue::Obj(p) => p.iter().map(|(k, _)| k.as_str()).collect(),
        _ => vec![],
    }
}

/// SameValueZero for values read from one parsed document: primitives by value, objects and arrays by identity.
fn same(a: Option<&JsValue>, b: Option<&JsValue>) -> bool {
    match (a, b) {
        (None, None) => true,
        (Some(x @ (JsValue::Arr(_) | JsValue::Obj(_))), Some(y)) => std::ptr::eq(x, y),
        (Some(x), Some(y)) => x == y,
        _ => false,
    }
}
/// A JS `Set` of values read from the manifest.
#[derive(Default)]
struct Set<'a>(Vec<Option<&'a JsValue>>);
impl<'a> Set<'a> {
    fn has(&self, v: Option<&JsValue>) -> bool {
        self.0.iter().any(|x| same(*x, v))
    }
    fn has_str(&self, v: &str) -> bool {
        self.0
            .iter()
            .any(|x| matches!(x, Some(JsValue::Str(s)) if s == v))
    }
    fn add(&mut self, v: Option<&'a JsValue>) {
        if !self.has(v) {
            self.0.push(v);
        }
    }
}

/// `pathError(p)`
pub(crate) fn path_error(p: Option<&JsValue>) -> Option<&'static str> {
    let p = match p {
        Some(JsValue::Str(x)) if !x.is_empty() => x.as_str(),
        _ => return Some("path must be a non-empty string"),
    };
    path_error_str(p)
}
fn path_error_str(p: &str) -> Option<&'static str> {
    if p.is_empty() {
        return Some("path must be a non-empty string");
    }
    if js::utf16_len(p) > 200 {
        return Some("path is over 200 characters");
    }
    if p.contains('\\') {
        return Some("path uses a backslash");
    }
    if drive_re().is_match(p) {
        return Some("path has a drive or a scheme");
    }
    if p.starts_with('/') {
        return Some("path is absolute");
    }
    if p.split('/').any(|s| s.is_empty() || s == "." || s == "..") {
        return Some("path has an empty, \".\" or \"..\" segment");
    }
    if p.chars().any(|c| c <= '\u{1f}' || "<>|\"?*".contains(c)) {
        return Some("path has a character that is not allowed");
    }
    if p.split('/').any(|s| BAD_KEYS.contains(&s)) {
        return Some("path has a segment named __proto__, constructor or prototype");
    }
    None
}

/// The decoded files of a request: path and bytes in JS key order.
pub(crate) type Files = Vec<(String, Vec<u8>)>;

/// `filesError(files)` of a decoded files object (every value is bytes after `decode`).
pub(crate) fn files_error(files: &Files) -> Vec<String> {
    let mut e = vec![];
    if files.len() > MAX_ENTRIES {
        e.push(format!("the package has more than {MAX_ENTRIES} files"));
    }
    for (p, _) in files {
        if let Some(pe) = path_error_str(p) {
            e.push(format!("{p}: {pe}"));
        }
    }
    e
}

/// `Buffer.from(s, 'base64')` of a string that passed `B64` (`^[A-Za-z0-9+/]*={0,2}$`): left-over bits are dropped.
pub(crate) fn b64_decode(s: &str) -> Vec<u8> {
    let mut out = Vec::with_capacity(s.len() * 3 / 4);
    let (mut acc, mut bits) = (0u32, 0u32);
    for c in s.bytes() {
        let v = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => break,
        };
        acc = (acc << 6) | u32::from(v);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((acc >> bits) & 0xff) as u8);
        }
    }
    out
}

/// `Buffer.from(b).toString('base64')`
pub(crate) fn b64_encode(b: &[u8]) -> String {
    const A: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(b.len().div_ceil(3) * 4);
    for c in b.chunks(3) {
        let n = (u32::from(c[0]) << 16)
            | (u32::from(*c.get(1).unwrap_or(&0)) << 8)
            | u32::from(*c.get(2).unwrap_or(&0));
        for i in 0..4 {
            if i <= c.len() {
                out.push(char::from(A[((n >> (18 - 6 * i)) & 63) as usize]));
            } else {
                out.push('=');
            }
        }
    }
    out
}

/// `B64.test(s)`
pub(crate) fn is_b64(s: &str) -> bool {
    let body = s.trim_end_matches('=');
    s.len() - body.len() <= 2
        && body
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'+' || c == b'/')
}

/// `decode(files)` of extensions.mjs / publicStore.mjs: `Err(message)` is answered 400.
pub(crate) fn decode(files: &JsValue) -> Result<Files, String> {
    let JsValue::Obj(p) = files else {
        return Err("files must be an object of path -> base64.".into());
    };
    let mut out = Vec::with_capacity(p.len());
    for (k, v) in p {
        match v {
            JsValue::Str(x) if is_b64(x) => out.push((k.clone(), b64_decode(x))),
            _ => return Err(format!("{k}: the file must be base64 text.")),
        }
    }
    Ok(out)
}

/// The JSON text of `Object.fromEntries(files as base64)`.
pub(crate) fn files_json(files: &Files) -> String {
    JsValue::Obj(
        files
            .iter()
            .map(|(p, b)| (p.clone(), JsValue::Str(b64_encode(b))))
            .collect(),
    )
    .stringify()
}

/// `protoKeys(v, 'manifest', [])`
fn proto_keys(v: &JsValue, at: &str, out: &mut Vec<String>) {
    match v {
        JsValue::Arr(a) => {
            for (i, x) in a.iter().enumerate() {
                proto_keys(x, &format!("{at}[{i}]"), out);
            }
        }
        JsValue::Obj(p) => {
            for (k, x) in p {
                if BAD_KEYS.contains(&k.as_str()) {
                    out.push(format!("{at}.{k}"));
                } else {
                    proto_keys(x, &format!("{at}.{k}"), out);
                }
            }
        }
        _ => {}
    }
}

struct V<'a> {
    e: Vec<String>,
    /// path -> cap, in first-use order
    used: Vec<(String, usize)>,
    _m: std::marker::PhantomData<&'a ()>,
}

impl<'a> V<'a> {
    fn keys(&mut self, o: &JsValue, allowed: &[&str], at: &str) {
        for k in keys_of(o) {
            if !allowed.contains(&k) {
                self.e.push(format!("{at}: unknown key \"{k}\""));
            }
        }
    }
    fn list(&mut self, v: Option<&'a JsValue>, at: &str) -> &'a [JsValue] {
        match v {
            None | Some(JsValue::Null) => &[],
            Some(JsValue::Arr(a)) => {
                if a.len() > MAX_ITEMS {
                    self.e.push(format!("{at}: at most {MAX_ITEMS} entries"));
                }
                a
            }
            Some(_) => {
                self.e.push(format!("{at} must be an array"));
                &[]
            }
        }
    }
    fn file(&mut self, p: Option<&JsValue>, at: &str, cap: usize) {
        if let Some(pe) = path_error(p) {
            self.e.push(format!("{at}: {pe}"));
            return;
        }
        let p = s(p);
        match self.used.iter_mut().find(|(x, _)| *x == p) {
            Some(slot) => slot.1 = slot.1.min(cap),
            None => self.used.push((p, cap)),
        }
    }
    fn ids(&mut self, arr: &'a [JsValue], at: &str) {
        let mut seen = Set::default();
        for (i, x) in arr.iter().enumerate() {
            if !matches!(x, JsValue::Obj(_)) {
                continue;
            }
            let id = x.get("id");
            if !id_re().is_match(&or_empty(id)) {
                self.e.push(format!("{at}[{i}].id must be lower-case letters, digits, _ or -, starting with a letter"));
            } else if seen.has(id) {
                self.e.push(format!("{at}: duplicate id \"{}\"", s(id)));
            } else {
                seen.add(id);
            }
        }
    }
    fn placements(&mut self, v: Option<&'a JsValue>, at: &str) {
        for (i, p) in self.list(v, at).iter().enumerate() {
            let pa = format!("{at}[{i}]");
            if !matches!(p, JsValue::Obj(_)) {
                self.e.push(format!("{pa} must be an object"));
                continue;
            }
            self.keys(p, &PLACEMENT, &pa);
            let pat = p.get("at");
            if !one_of(&PLACEMENTS, pat) {
                self.e
                    .push(format!("{pa}: unknown placement \"{}\"", s(pat)));
            }
            if !nullish(p.get("openAs")) && !one_of(&OPEN_AS, p.get("openAs")) {
                self.e
                    .push(format!("{pa}.openAs must be one of {}", OPEN_AS.join(", ")));
            }
            if let Some(h) = p.get("hotkey").filter(|h| **h != JsValue::Null)
                && !hotkey_re().is_match(&h.string())
            {
                self.e.push(format!("{pa}.hotkey format: Ctrl+Shift+K"));
            }
            let cadence = pat.is_some_and(|a| a.is_str("routine.cadence"));
            let bad_cadence = if cadence {
                !one_of(&CADENCES, p.get("cadence"))
            } else {
                !nullish(p.get("cadence"))
            };
            if bad_cadence {
                let why = if cadence {
                    format!("must be one of {}", CADENCES.join(", "))
                } else {
                    "belongs to routine.cadence only".into()
                };
                self.e.push(format!("{pa}.cadence {why}"));
            }
            if !nullish(p.get("run")) && (!cadence || !one_of(&RUN_AT, p.get("run"))) {
                let why = if cadence {
                    format!("must be one of {}", RUN_AT.join(", "))
                } else {
                    "belongs to routine.cadence only".into()
                };
                self.e.push(format!("{pa}.run {why}"));
            }
            for k in ["tab", "position", "label", "icon", "tooltip", "help"] {
                if !nullish(p.get(k)) && !short(p.get(k), 200) {
                    self.e.push(format!("{pa}.{k} must be a short text"));
                }
            }
            if let Some(w) = p.get("when").filter(|w| **w != JsValue::Null) {
                if !matches!(w, JsValue::Obj(_)) {
                    self.e.push(format!("{pa}.when must be an object"));
                } else {
                    self.keys(w, &WHEN, &format!("{pa}.when"));
                    for (k, list) in [
                        ("selected", &WHEN_SELECTED[..]),
                        ("view", &WHEN_VIEW[..]),
                        ("profile", &WHEN_PROFILE[..]),
                    ] {
                        if !nullish(w.get(k)) && !one_of(list, w.get(k)) {
                            self.e
                                .push(format!("{pa}.when.{k} must be one of {}", list.join(", ")));
                        }
                    }
                }
            }
        }
    }

    fn contributes(&mut self, c: &'a JsValue, commands: &'a [JsValue], windows: &'a [JsValue]) {
        if !matches!(c, JsValue::Obj(_)) {
            self.e
                .push("contributes must be an object of contribution points".into());
            return;
        }
        for k in keys_of(c) {
            if !MOD_POINTS.contains(&k) {
                self.e.push(format!(
                    "contributes: unknown contribution point \"{k}\" (one of {})",
                    MOD_POINTS.join(", ")
                ));
            }
        }
        let mut js = Set::default();
        for x in commands
            .iter()
            .filter(|x| is_obj(Some(x)) && x.get("kind").is_some_and(|k| k.is_str("js")))
        {
            js.add(x.get("id"));
        }
        let mut taken = Set::default();
        for x in windows.iter().chain(commands).filter(|x| is_obj(Some(x))) {
            taken.add(x.get("id"));
        }
        let mut panels = Set::default();
        for p in self.of(c, "homePanel").iter().filter(|p| is_obj(Some(p))) {
            panels.add(p.get("id"));
        }
        let mut slashes = Set::default();
        for p in self
            .of(c, "slashCommand")
            .iter()
            .filter(|p| is_obj(Some(p)))
        {
            slashes.add(p.get("name"));
        }
        let opens = |e: &mut Vec<String>, v: Option<&JsValue>, at: &str, slash_ok: bool| {
            let (kind, id) = match v {
                Some(JsValue::Str(x)) => {
                    let mut it = x.split(':');
                    (it.next().map(str::to_string), it.next().map(str::to_string))
                }
                _ => (None, None),
            };
            let has = |set: &Set<'_>| match &id {
                Some(i) => set.has_str(i),
                None => set.has(None),
            };
            if kind.as_deref() == Some("homePanel") && has(&panels) {
                return;
            }
            if slash_ok && kind.as_deref() == Some("slash") && has(&slashes) {
                return;
            }
            e.push(format!(
                "{at}.opens must name a homePanel of this manifest (homePanel:<id>){}",
                if slash_ok {
                    " or a slashCommand (slash:<name>)"
                } else {
                    ""
                }
            ));
        };
        for point in MOD_POINTS {
            let mut seen = Set::default();
            for (i, p) in self.of(c, point).iter().enumerate() {
                let at = format!("contributes.{point}[{i}]");
                if !matches!(p, JsValue::Obj(_)) {
                    self.e.push(format!("{at} must be an object"));
                    continue;
                }
                self.keys(p, point_keys(point), &at);
                if point != "homeMenuItem" && !js.has(p.get("command")) {
                    self.e.push(format!(
                        "{at}.command must name a JS command (kind \"js\") of this manifest"
                    ));
                }
                if point == "slashCommand" {
                    let name = p.get("name");
                    if !slash_re().is_match(&or_empty(name)) {
                        self.e.push(format!("{at}.name must be 2 to 32 lower-case letters, digits or -, starting with a letter (typed as /name)"));
                    } else if one_of(&BUILTIN_SLASH, name) {
                        self.e
                            .push(format!("{at}.name \"{}\" is a built-in command", s(name)));
                    } else if seen.has(name) {
                        self.e.push(format!(
                            "contributes.{point}: duplicate name \"{}\"",
                            s(name)
                        ));
                    } else {
                        seen.add(name);
                    }
                    if !short(p.get("description"), 120) {
                        self.e.push(format!(
                            "{at}.description is required (at most 120 characters)"
                        ));
                    }
                } else if point == "homeMenuItem" {
                    if !one_of(&HOME_TABS, p.get("tab")) {
                        self.e
                            .push(format!("{at}.tab must be one of {}", HOME_TABS.join(", ")));
                    }
                    if !short(p.get("label"), 60) {
                        self.e
                            .push(format!("{at}.label is required (at most 60 characters)"));
                    }
                    opens(&mut self.e, p.get("opens"), &at, true);
                } else {
                    let id = p.get("id");
                    if !id_re().is_match(&or_empty(id)) {
                        self.e.push(format!("{at}.id must be lower-case letters, digits, _ or -, starting with a letter"));
                    } else if seen.has(id) {
                        self.e
                            .push(format!("contributes.{point}: duplicate id \"{}\"", s(id)));
                    } else {
                        seen.add(id);
                    }
                    if point == "homePanel" {
                        if !short(p.get("title"), 60) {
                            self.e
                                .push(format!("{at}.title is required (at most 60 characters)"));
                        }
                        let panel = format!("panel-{}", s(id));
                        if taken.has_str(&panel) {
                            self.e.push(format!(
                                "{at}.id: \"{panel}\" is already a window or command id"
                            ));
                        }
                        if !nullish(p.get("icon")) && !short(p.get("icon"), 200) {
                            self.e.push(format!("{at}.icon must be a short text"));
                        }
                    }
                    let on = p.get("on");
                    if !nullish(on)
                        && !on
                            .and_then(JsValue::as_arr)
                            .is_some_and(|a| a.iter().all(|x| one_of(&MOD_EVENTS, Some(x))))
                    {
                        self.e.push(format!(
                            "{at}.on must list events of {}",
                            MOD_EVENTS.join(", ")
                        ));
                    }
                    if !nullish(p.get("opens")) {
                        opens(&mut self.e, p.get("opens"), &at, false);
                    }
                }
            }
        }
    }
    /// `of(point)` of contributesErrors (at most 16 entries)
    fn of(&mut self, c: &'a JsValue, point: &str) -> &'a [JsValue] {
        match c.get(point) {
            None | Some(JsValue::Null) => &[],
            Some(JsValue::Arr(a)) => {
                if a.len() > 16 {
                    self.e
                        .push(format!("contributes.{point}: at most 16 entries"));
                }
                a
            }
            Some(_) => {
                self.e.push(format!("contributes.{point} must be an array"));
                &[]
            }
        }
    }
}

/// `serverRunOf(c)` is a JS command with a routine.cadence placement run on the server; `Err` is the TypeError of
/// `(c.placements || []).find` on a value that is not an array.
fn server_run(c: &JsValue) -> Result<bool, String> {
    if !c.get("kind").is_some_and(|k| k.is_str("js")) {
        return Ok(false);
    }
    match c.get("placements") {
        None => Ok(false),
        Some(p) if !p.truthy() => Ok(false),
        Some(JsValue::Arr(a)) => Ok(a.iter().any(|p| {
            p.truthy()
                && p.get("at").is_some_and(|x| x.is_str("routine.cadence"))
                && p.get("run").is_some_and(|x| x.is_str("server"))
        })),
        Some(_) => Err("TypeError: (c.placements || []).find is not a function".into()),
    }
}

/// `validateManifest(m, { files })`: the error sentences in the JS order; `Err` is a TypeError (answered 500 as Node).
pub(crate) fn validate_manifest(m: &JsValue, files: Option<&Files>) -> Result<Vec<String>, String> {
    let app = APP_ID;
    if !matches!(m, JsValue::Obj(_)) {
        return Ok(vec!["the manifest must be a JSON object".into()]);
    }
    let mut bad = vec![];
    proto_keys(m, "manifest", &mut bad);
    if !bad.is_empty() {
        return Ok(bad
            .iter()
            .map(|p| {
                format!(
                    "{p}: the key \"{}\" is not allowed",
                    p.rsplit('.').next().unwrap_or("")
                )
            })
            .collect());
    }
    let mut v = V {
        e: vec![],
        used: vec![],
        _m: std::marker::PhantomData,
    };
    v.keys(m, &TOP, "manifest");
    if !matches!(m.get("key"), Some(JsValue::Str(k)) if is_key(k)) {
        v.e.push("key must be reverse-domain lower case, like acme.lookahead".into());
    }
    if !short(m.get("name"), 80) {
        v.e.push("name is required (at most 80 characters)".into());
    }
    if !matches!(m.get("version"), Some(JsValue::Str(x)) if is_semver(x)) {
        v.e.push("version must be semver, like 1.2.0".into());
    }
    let apps = m.get("apps").and_then(JsValue::as_arr);
    match apps {
        Some(a)
            if !a.is_empty()
                && a.iter()
                    .all(|x| matches!(x, JsValue::Str(s) if id_re().is_match(s))) =>
        {
            if !a.iter().any(|x| x.is_str(app)) {
                v.e.push(format!("apps does not include \"{app}\""));
            }
        }
        _ => {
            v.e.push("apps must list the apps it runs in, like [\"solvarium\"]".into())
        }
    }
    if let Some(sc) = m.get("appScopes").filter(|x| **x != JsValue::Null) {
        if let JsValue::Obj(p) = sc {
            for (k, val) in p {
                if k == app || !apps.is_some_and(|a| a.iter().any(|x| x.is_str(k))) {
                    v.e.push(format!("appScopes.{k} must name another app of apps"));
                } else if !val.as_arr().is_some_and(|a| {
                    a.len() <= MAX_ITEMS
                        && a.iter()
                            .all(|x| matches!(x, JsValue::Str(s) if app_scope_re().is_match(s)))
                }) {
                    v.e.push(format!(
                        "appScopes.{k} must be a list of scopes like cards:read"
                    ));
                }
            }
        } else {
            v.e.push("appScopes must be an object { app: [scope] }".into());
        }
    }
    if !nullish(m.get("minApp"))
        && !matches!(m.get("minApp"), Some(JsValue::Str(x)) if app_ver_re().is_match(x))
    {
        v.e.push("minApp must look like 2026.10".into());
    }
    if let Some(a) = m.get("author").filter(|x| **x != JsValue::Null) {
        if matches!(a, JsValue::Obj(_)) {
            v.keys(a, &AUTHOR, "author");
            if !short(a.get("name"), 80) {
                v.e.push("author.name is required".into());
            }
            if !nullish(a.get("verified")) && !matches!(a.get("verified"), Some(JsValue::Bool(_))) {
                v.e.push("author.verified must be true or false".into());
            }
        } else {
            v.e.push("author must be an object".into());
        }
    }
    for k in ["icon", "licence", "homepage"] {
        if !nullish(m.get(k)) && !short(m.get(k), 200) {
            v.e.push(format!("{k} must be a short text"));
        }
    }
    for k in ["notes", "description"] {
        if !nullish(m.get(k))
            && !matches!(m.get(k), Some(JsValue::Str(x)) if js::utf16_len(x) <= MAX_TEXT)
        {
            v.e.push(format!("{k} must be text of at most {MAX_TEXT} characters"));
        }
    }
    let windows = v.list(m.get("windows"), "windows");
    let commands = v.list(m.get("commands"), "commands");
    let engine = v.list(m.get("engine"), "engine");
    let tools = v.list(m.get("agentTools"), "agentTools");
    let help = v.list(m.get("help"), "help");
    v.ids(windows, "windows");
    v.ids(commands, "commands");
    v.ids(engine, "engine");
    v.ids(tools, "agentTools");
    for (i, w) in windows.iter().enumerate() {
        let at = format!("windows[{i}]");
        if !matches!(w, JsValue::Obj(_)) {
            v.e.push(format!("{at} must be an object"));
            continue;
        }
        v.keys(w, &WINDOW, &at);
        v.file(w.get("entry"), &format!("{at}.entry"), MAX_COMPONENT_BYTES);
        v.placements(w.get("placements"), &format!("{at}.placements"));
        if !nullish(w.get("name")) && !short(w.get("name"), 80) {
            v.e.push(format!("{at}.name must be a short text"));
        }
        if let Some(sz) = w.get("size").filter(|x| **x != JsValue::Null) {
            if matches!(sz, JsValue::Obj(_)) {
                v.keys(sz, &SIZE, &format!("{at}.size"));
                for k in SIZE {
                    let ok = matches!(sz.get(k), Some(JsValue::Num(n)) if n.fract() == 0.0 && (200.0..=4000.0).contains(n));
                    if !ok {
                        v.e.push(format!("{at}.size.{k} must be 200..4000"));
                    }
                }
            } else {
                v.e.push(format!("{at}.size must be {{ w, h }}"));
            }
        }
    }
    for (i, c) in commands.iter().enumerate() {
        let at = format!("commands[{i}]");
        if !matches!(c, JsValue::Obj(_)) {
            v.e.push(format!("{at} must be an object"));
            continue;
        }
        v.keys(c, &COMMAND, &at);
        if !one_of(&COMMAND_KINDS, c.get("kind")) {
            v.e.push(format!(
                "{at}.kind must be one of {}",
                COMMAND_KINDS.join(", ")
            ));
        }
        v.file(c.get("file"), &format!("{at}.file"), MAX_COMPONENT_BYTES);
        v.placements(c.get("placements"), &format!("{at}.placements"));
        let server = c
            .get("placements")
            .and_then(JsValue::as_arr)
            .is_some_and(|a| {
                a.iter().any(|p| {
                    matches!(p, JsValue::Obj(_)) && p.get("run").is_some_and(|r| r.is_str("server"))
                })
            });
        if !c.get("kind").is_some_and(|k| k.is_str("js")) && server {
            v.e.push(format!("{at}: only a JS command runs on the server"));
        }
    }
    for (i, r) in engine.iter().enumerate() {
        let at = format!("engine[{i}]");
        if !matches!(r, JsValue::Obj(_)) {
            v.e.push(format!("{at} must be an object"));
            continue;
        }
        v.keys(r, &ENGINE, &at);
        if !one_of(&ENGINE_POINTS, r.get("point")) {
            v.e.push(format!(
                "{at}.point must be one of {}",
                ENGINE_POINTS.join(", ")
            ));
        }
        v.file(r.get("file"), &format!("{at}.file"), MAX_COMPONENT_BYTES);
        if matches!(r.get("file"), Some(JsValue::Str(f)) if f.to_ascii_lowercase().ends_with(".wasm"))
            && !r.get("point").is_some_and(|p| p.is_str("priority.rule"))
        {
            v.e.push(format!("{at}: a .wasm rule is a priority.rule only"));
        }
    }
    let mut cmd_ids = Set::default();
    for c in commands.iter().filter(|c| matches!(c, JsValue::Obj(_))) {
        cmd_ids.add(c.get("id"));
    }
    for (i, t) in tools.iter().enumerate() {
        let at = format!("agentTools[{i}]");
        if !matches!(t, JsValue::Obj(_)) {
            v.e.push(format!("{at} must be an object"));
            continue;
        }
        v.keys(t, &TOOL, &at);
        if !one_of(&TIERS, t.get("tier")) {
            v.e.push(format!("{at}.tier must be one of {}", TIERS.join(", ")));
        }
        if !cmd_ids.has(t.get("command")) {
            v.e.push(format!(
                "{at}.command must name one of the commands of this manifest"
            ));
        }
    }
    for (i, h) in help.iter().enumerate() {
        let at = format!("help[{i}]");
        if !matches!(h, JsValue::Obj(_)) {
            v.e.push(format!("{at} must be an object"));
            continue;
        }
        v.keys(h, &HELP, &at);
        if !id_re().is_match(&or_empty(h.get("topic"))) {
            v.e.push(format!("{at}.topic must be an id"));
        }
        v.file(h.get("file"), &format!("{at}.file"), MAX_FILE_BYTES);
    }
    if let Some(a) = m.get("assets").filter(|x| **x != JsValue::Null) {
        if matches!(a, JsValue::Obj(_)) {
            v.keys(a, &ASSET_KINDS, "assets");
            for k in ASSET_KINDS {
                let items = v.list(a.get(k), &format!("assets.{k}"));
                for (i, p) in items.iter().enumerate() {
                    v.file(Some(p), &format!("assets.{k}[{i}]"), MAX_FILE_BYTES);
                }
            }
        } else {
            v.e.push("assets must be an object".into());
        }
    }
    if let Some(l) = m.get("locales").filter(|x| **x != JsValue::Null) {
        if let JsValue::Obj(p) = l {
            for (lang, f) in p {
                if !locale_re().is_match(lang) {
                    v.e.push(format!(
                        "locales: \"{lang}\" is not a locale code like en or pt-BR"
                    ));
                }
                v.file(Some(f), &format!("locales.{lang}"), MAX_FILE_BYTES);
            }
        } else {
            v.e.push("locales must be an object".into());
        }
    }
    if let Some(c) = m.get("contributes").filter(|x| **x != JsValue::Null) {
        v.contributes(c, commands, windows);
    }

    let scopes = v.list(m.get("scopes"), "scopes");
    let is_js =
        |c: &JsValue| matches!(c, JsValue::Obj(_)) && c.get("kind").is_some_and(|k| k.is_str("js"));
    let all = !windows.is_empty() || commands.iter().any(is_js);
    let spider = commands.iter().any(|c| {
        matches!(c, JsValue::Obj(_)) && c.get("kind").is_some_and(|k| k.is_str("spider-script"))
    });
    let reach = |s: &str| {
        (all && SCOPE_TIER.iter().any(|(k, _)| *k == s))
            || (spider && SPIDER_SCRIPT_SCOPES.contains(&s))
    };
    let mut server = false;
    for c in commands.iter().filter(|c| matches!(c, JsValue::Obj(_))) {
        if server_run(c)? {
            server = true;
            break;
        }
    }
    let mut seen = Set::default();
    for sc in scopes {
        let known = matches!(sc, JsValue::Str(x) if SCOPE_TIER.iter().any(|(k, _)| k == x));
        if !known && !is_connector(sc) {
            v.e.push(format!("unknown scope \"{}\"", sc.string()));
            continue;
        }
        if seen.has(Some(sc)) {
            v.e.push(format!("duplicate scope \"{}\"", sc.string()));
            continue;
        }
        seen.add(Some(sc));
        let name = sc.string();
        if is_connector(sc) {
            if !server {
                v.e.push(format!("scope \"{name}\" is not needed: only a JS command placed on routine.cadence with run \"server\" can call a connector"));
            }
            continue;
        }
        if RESERVED_SCOPES.contains(&name.as_str()) {
            v.e.push(format!(
                "scope \"{name}\" is reserved: no sol.* method uses it yet"
            ));
        } else if !reach(&name) {
            v.e.push(format!("scope \"{name}\" is not needed: no window, JS command or Spider-script command of this package can use it"));
        }
    }

    if let Some(files) = files {
        let total: usize = files.iter().map(|(_, b)| b.len()).sum();
        if total > MAX_PACKAGE_BYTES {
            v.e.push(format!(
                "the package is over {} MB unpacked",
                MAX_PACKAGE_BYTES / 1_048_576
            ));
        }
        for (p, cap) in &v.used.clone() {
            match files.iter().find(|(x, _)| x == p) {
                None => v.e.push(format!(
                    "{p} is named in the manifest but not in the package"
                )),
                Some((_, b)) if b.len() > *cap => {
                    v.e.push(format!("{p} is over {} MB", cap / 1_048_576))
                }
                Some(_) => {}
            }
        }
    }
    Ok(v.e)
}

// ---- policy.js

const ALLOW: [&str; 3] = ["all", "verified", "company"];
/// `x in TIER_RANK` for a key text: the four tiers and what every object inherits.
const IN_OBJECT: [&str; 12] = [
    "constructor",
    "__defineGetter__",
    "__defineSetter__",
    "hasOwnProperty",
    "__lookupGetter__",
    "__lookupSetter__",
    "isPrototypeOf",
    "propertyIsEnumerable",
    "toString",
    "valueOf",
    "__proto__",
    "toLocaleString",
];

fn tier_rank(t: &str) -> Option<u8> {
    TIERS.iter().position(|x| *x == t).map(|i| i as u8)
}

/// `normalizePolicy(p)`: every switch with its default, in `DEFAULT_POLICY` order.
pub(crate) fn normalize_policy(p: Option<&JsValue>) -> JsValue {
    let src = p.filter(|v| v.is_object());
    let g = |k: &str| src.and_then(|v| v.get(k));
    let mut out: Vec<(String, JsValue)> = vec![];
    let defaults = [
        ("devTools", true),
        ("agents", true),
        ("versionsOnly", false),
        ("approval", false),
        ("publicStore", true),
        ("engineRules", true),
    ];
    for (k, d) in defaults {
        let v = match g(k) {
            Some(JsValue::Bool(b)) => *b,
            _ => d,
        };
        out.push((k.into(), JsValue::Bool(v)));
    }
    let allow = match g("allow") {
        Some(a @ JsValue::Str(x)) if ALLOW.contains(&x.as_str()) => a.clone(),
        _ => JsValue::Str("all".into()),
    };
    out.push(("allow".into(), allow));
    out.push((
        "blockT3".into(),
        JsValue::Bool(matches!(g("blockT3"), Some(JsValue::Bool(true)))),
    ));
    let ceiling = match g("scopeCeiling") {
        Some(c) => {
            let k = c.string();
            if tier_rank(&k).is_some() || IN_OBJECT.contains(&k.as_str()) {
                c.clone()
            } else {
                JsValue::Str("T3".into())
            }
        }
        None => JsValue::Str("T3".into()),
    };
    out.push(("scopeCeiling".into(), ceiling));
    let mut pins = vec![];
    if let Some(JsValue::Obj(ps)) = g("pins") {
        for (k, v) in ps {
            let vs = v.string();
            if is_key(k) && is_semver(&vs) {
                crate::jsvalue::set(&mut pins, k, JsValue::Str(vs));
            }
        }
    }
    pins.sort_by(|a, b| a.0.cmp(&b.0));
    out.push(("pins".into(), JsValue::Obj(pins)));
    let mut disabled: Vec<JsValue> = vec![];
    if let Some(JsValue::Arr(d)) = g("disabled") {
        for k in d {
            if is_key(&k.string()) && !disabled.iter().any(|x| x == k && !x.is_object()) {
                disabled.push(k.clone());
            }
        }
        disabled.sort_by(|a, b| utf16_cmp(&a.string(), &b.string()));
    }
    out.push(("disabled".into(), JsValue::Arr(disabled)));
    out.sort_by(|a, b| a.0.cmp(&b.0));
    JsValue::Obj(out)
}

/// One kill-list row.
pub(crate) struct Kill {
    pub key: String,
    pub version: String,
    pub reason: String,
}

/// `refusal(manifest, policy, { company, verified, killList })` -> `{ code, message }` as JSON, or `None`.
pub(crate) fn refusal(
    m: &JsValue,
    policy: &JsValue,
    company: bool,
    verified: bool,
    kill: &[Kill],
) -> Option<String> {
    let key = m.get("key");
    let name = match m.get("name") {
        Some(n) if n.truthy() => n.string(),
        _ => s(key),
    };
    let out = |code: &str, msg: String| {
        Some(crate::js::object(vec![
            ("code".into(), serde_json::json!(code)),
            ("message".into(), serde_json::json!(msg)),
        ]))
    };
    let version = m.get("version");
    let k = kill.iter().find(|k| {
        key.is_some_and(|x| x.is_str(&k.key))
            && (k.version.is_empty() || version.is_some_and(|v| v.is_str(&k.version)))
    });
    if let Some(k) = k {
        let why = if k.reason.is_empty() {
            String::new()
        } else {
            format!(": {}", k.reason)
        };
        return out(
            "killed",
            format!("{name} {} is on the kill list{why}.", k.version),
        );
    }
    let pol = |k: &str| policy.get(k);
    if pol("disabled")
        .and_then(JsValue::as_arr)
        .is_some_and(|d| d.iter().any(|x| key.is_some_and(|k| k == x)))
    {
        return out(
            "disabled",
            format!("{name} is switched off by your administrator."),
        );
    }
    if let Some(JsValue::Str(k)) = key
        && let Some(pin) = pol("pins").and_then(|p| p.get(k)).filter(|p| p.truthy())
        && !version.is_some_and(|v| v == pin)
    {
        return out(
            "pinned",
            format!("{name} is pinned to version {}.", pin.string()),
        );
    }
    let allow = pol("allow").map(JsValue::string).unwrap_or_default();
    if allow == "company" && !company {
        return out(
            "company_only",
            format!("Only your company's own extensions are allowed; {name} comes from elsewhere."),
        );
    }
    if allow == "verified" && !company && !verified {
        return out(
            "verified_only",
            format!(
                "Only verified authors and your company's own extensions are allowed; {name} is not verified."
            ),
        );
    }
    let tier = m.get("scopes").and_then(JsValue::as_arr).map_or(0, |a| {
        a.iter()
            .filter_map(|x| x.as_str().and_then(scope_tier).and_then(tier_rank))
            .max()
            .unwrap_or(0)
    });
    if matches!(pol("blockT3"), Some(JsValue::Bool(true))) && tier >= 3 {
        return out(
            "blocked_t3",
            format!(
                "{name} asks for permissions that leave the app (files, community); your administrator blocks them."
            ),
        );
    }
    let ceiling = pol("scopeCeiling").map(JsValue::string).unwrap_or_default();
    if tier_rank(&ceiling).is_some_and(|c| tier > c) {
        return out(
            "scope_ceiling",
            format!("{name} asks for more than your administrator allows (up to {ceiling})."),
        );
    }
    None
}

const OPEN_LICENCES: [&str; 17] = [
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
/// `licencePermitsFork(l)`
pub(crate) fn licence_permits_fork(l: Option<&JsValue>) -> bool {
    let s = match l {
        Some(JsValue::Str(x)) => js::trim(x),
        _ => "",
    };
    if s.eq_ignore_ascii_case("fork-allowed") {
        return true;
    }
    let base = ["-only", "-or-later", "+"]
        .iter()
        .find_map(|t| s.strip_suffix(t))
        .unwrap_or(s);
    OPEN_LICENCES.contains(&base)
}

// ---- scan.js

/// JS `\s`
const SP: &str = r"[\t\n\x0B\x0C\r \x{a0}\x{1680}\x{2000}-\x{200a}\x{2028}\x{2029}\x{202f}\x{205f}\x{3000}\x{feff}]";

/// One scan rule: alternatives, each with "the character before may not be a word character, `$` or `.`" (the JS lookbehind).
struct Rule {
    alts: Vec<(Regex, bool)>,
    name: &'static str,
}

fn rules() -> &'static [Rule] {
    static R: OnceLock<Vec<Rule>> = OnceLock::new();
    R.get_or_init(|| {
        let b = r"(?-u:\b)";
        let mk = |src: String| {
            let src = src.replace("\\s", SP).replace("\\w", "[A-Za-z0-9_]").replace("\\b", b);
            RegexBuilder::new(&src).build().ok()
        };
        let r = |alts: Vec<(&str, bool)>, name| Rule { alts: alts.into_iter().filter_map(|(a, lb)| Some((mk(a.to_string())?, lb))).collect(), name };
        vec![
            r(vec![(r"\bimport\s*\(", false)], "dynamic import"),
            r(vec![(r"\bimportScripts\b", false)], "importScripts"),
            r(vec![(r"\beval\s*\(", false)], "eval"),
            r(vec![(r"\bnew\s+Function\b", false), (r"Function\s*\(", true)], "Function constructor"),
            r(vec![(r#"\.\s*constructor\s*[.(]|\[\s*['"`]constructor['"`]\s*\]|\b__proto__\b"#, false)], "constructor trick"),
            r(
                vec![
                    (r"(parent|top|opener)\s*\.\s*(postMessage|document|location|frames|window|opener|parent|top)\b", true),
                    (r"\b(window|self|globalThis|frames)\s*\.\s*(parent|top|opener|frameElement)\b", false),
                ],
                "parent / top access",
            ),
            r(vec![(r"\bdocument\s*\.\s*domain\b", false)], "document.domain"),
            r(vec![(r"(eval|Function)\s*[,)\];]", true)], "indirect eval / Function"),
            r(vec![(r"\bReflect\s*\.\s*construct\b", false)], "Reflect.construct"),
            r(vec![(r#"\bset(Timeout|Interval)\s*\(\s*['"`]"#, false)], "string timer"),
            r(vec![(r#"\[\s*['"`][^'"`\]]*['"`]\s*\+"#, false)], "computed name from strings"),
        ]
    })
}

/// The byte index of the first match of the rule (`re.exec(text).index`).
fn first(rule: &Rule, text: &str) -> Option<usize> {
    let mut best: Option<usize> = None;
    for (re, lookbehind) in &rule.alts {
        let mut at = 0;
        while let Some(m) = re.find_at(text, at) {
            let ok = !*lookbehind
                || !text[..m.start()]
                    .chars()
                    .next_back()
                    .is_some_and(|c| c.is_ascii_alphanumeric() || c == '_' || c == '$' || c == '.');
            if ok {
                best = Some(best.map_or(m.start(), |b| b.min(m.start())));
                break;
            }
            at = m.start() + text[m.start()..].chars().next().map_or(1, char::len_utf8);
        }
    }
    best
}

fn svg_script() -> &'static Rx {
    static C: OnceLock<Rx> = OnceLock::new();
    C.get_or_init(|| {
        Rx(
            RegexBuilder::new(&format!(r"(?i-u:<script\b)|{SP}(?i-u:on[a-z]+){SP}*="))
                .build()
                .ok(),
        )
    })
}

const BLOB_CHARS: usize = 51200_usize.div_ceil(3) * 4;

fn line_at(text: &str, i: usize) -> usize {
    text[..i].bytes().filter(|b| *b == b'\n').count() + 1
}

fn ends_ci(p: &str, exts: &[&str]) -> bool {
    let l = p.to_ascii_lowercase();
    exts.iter().any(|e| l.ends_with(e))
}

/// One finding of the scan.
pub(crate) struct Finding {
    pub file: String,
    pub line: usize,
    pub rule: String,
}

/// `scanPackage(manifest, files)` -> findings in the JS order and the number of files scanned.
pub(crate) fn scan_package(m: &JsValue, files: &Files) -> (Vec<Finding>, usize) {
    let mut run: Vec<String> = vec![];
    let push = |run: &mut Vec<String>, v: Option<&JsValue>| {
        if let Some(JsValue::Str(s)) = v {
            run.push(s.clone());
        }
    };
    for w in m
        .get("windows")
        .and_then(JsValue::as_arr)
        .into_iter()
        .flatten()
    {
        push(&mut run, w.get("entry"));
    }
    for c in m
        .get("commands")
        .and_then(JsValue::as_arr)
        .into_iter()
        .flatten()
    {
        if c.get("kind").is_some_and(|k| k.is_str("js")) {
            push(&mut run, c.get("file"));
        }
    }
    for r in m
        .get("engine")
        .and_then(JsValue::as_arr)
        .into_iter()
        .flatten()
    {
        push(&mut run, r.get("file"));
    }
    let mut order: Vec<&(String, Vec<u8>)> = files.iter().collect();
    order.sort_by(|a, b| utf16_cmp(&a.0, &b.0));
    let mut findings = vec![];
    let mut scanned = 0;
    for (p, bytes) in order {
        if ends_ci(p, &[".wasm"]) {
            if run.contains(p) {
                scanned += 1;
                if let Err(e) = wasm_check(bytes) {
                    findings.push(Finding {
                        file: p.clone(),
                        line: 0,
                        rule: e,
                    });
                }
            }
            continue;
        }
        let code = ends_ci(p, &[".js", ".mjs", ".html", ".htm", ".css"]) || run.contains(p);
        if !code
            && !ends_ci(
                p,
                &[
                    ".js", ".mjs", ".html", ".htm", ".css", ".json", ".md", ".txt", ".svg", ".spd",
                    ".csv",
                ],
            )
        {
            continue;
        }
        let raw = String::from_utf8_lossy(bytes);
        let text = raw.strip_prefix('\u{feff}').unwrap_or(&raw);
        scanned += 1;
        if code {
            for rule in rules() {
                if let Some(i) = first(rule, text) {
                    findings.push(Finding {
                        file: p.clone(),
                        line: line_at(text, i),
                        rule: rule.name.into(),
                    });
                }
            }
        }
        if ends_ci(p, &[".svg"])
            && let Some(h) = svg_script().find(text)
        {
            findings.push(Finding {
                file: p.clone(),
                line: line_at(text, h.start()),
                rule: "script in svg".into(),
            });
        }
        let b = text.as_bytes();
        let is_b = |c: u8| c.is_ascii_alphanumeric() || c == b'+' || c == b'/';
        let mut i = 0;
        while i < b.len() {
            if !is_b(b[i]) {
                i += 1;
                continue;
            }
            let start = i;
            while i < b.len() && is_b(b[i]) {
                i += 1;
            }
            let mut n = i - start;
            if n >= 1000 {
                let mut eq = 0;
                while eq < 2 && i < b.len() && b[i] == b'=' {
                    eq += 1;
                    i += 1;
                }
                n += eq;
                if n >= BLOB_CHARS {
                    findings.push(Finding {
                        file: p.clone(),
                        line: line_at(text, start),
                        rule: "base64 blob over 50 KB".into(),
                    });
                    break;
                }
            }
        }
    }
    (findings, scanned)
}

/// The structural refusals of `instrument(bytes)` (wasmRule.js), without `WebAssembly.validate`.
fn wasm_check(b: &[u8]) -> Result<(), String> {
    const MAGIC: [u8; 8] = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00];
    const MAX_PAGES: u64 = 256;
    struct Rd<'a> {
        b: &'a [u8],
        pos: usize,
        end: usize,
    }
    impl Rd<'_> {
        fn byte(&mut self) -> Result<u8, String> {
            if self.pos >= self.end {
                return Err("the module ends early".into());
            }
            self.pos += 1;
            Ok(self.b[self.pos - 1])
        }
        fn u32(&mut self) -> Result<u64, String> {
            let (mut x, mut s) = (0u64, 0u32);
            loop {
                let c = self.byte()?;
                x += u64::from(c & 0x7f) << s;
                s += 7;
                if s > 35 {
                    return Err("bad LEB number".into());
                }
                if c & 0x80 == 0 {
                    return Ok(x);
                }
            }
        }
        fn skip_leb(&mut self) -> Result<(), String> {
            let mut n = 0;
            loop {
                let c = self.byte()?;
                n += 1;
                if n > 10 {
                    return Err("bad LEB number".into());
                }
                if c & 0x80 == 0 {
                    return Ok(());
                }
            }
        }
        fn skip(&mut self, n: u64) -> Result<(), String> {
            if self.pos as u64 + n > self.end as u64 {
                return Err("the module ends early".into());
            }
            self.pos += n as usize;
            Ok(())
        }
    }
    fn instr(r: &mut Rd<'_>, op: u8) -> Result<(), String> {
        if op <= 0x01
            || matches!(op, 0x05 | 0x0b | 0x0f | 0x1a | 0x1b | 0xd1)
            || (0x45..=0xc4).contains(&op)
        {
            return Ok(());
        }
        if (0x02..=0x04).contains(&op) {
            let c = r.byte()?;
            if c == 0x40 || (0x6f..=0x7f).contains(&c) {
                return Ok(());
            }
            r.pos -= 1;
            return r.skip_leb();
        }
        if matches!(op, 0x0c | 0x0d | 0x10 | 0xd2) || (0x20..=0x26).contains(&op) {
            return r.skip_leb();
        }
        if op == 0x0e {
            let n = r.u32()?;
            for _ in 0..=n {
                r.skip_leb()?;
            }
            return Ok(());
        }
        if op == 0x11 || (0x28..=0x3e).contains(&op) {
            r.skip_leb()?;
            return r.skip_leb();
        }
        if op == 0x1c {
            let n = r.u32()?;
            return r.skip(n);
        }
        if matches!(op, 0x3f | 0x40 | 0xd0 | 0x41 | 0x42) {
            return r.skip_leb();
        }
        if op == 0x43 {
            return r.skip(4);
        }
        if op == 0x44 {
            return r.skip(8);
        }
        if op == 0xfc {
            let sub = r.u32()?;
            if sub <= 7 {
                return Ok(());
            }
            if matches!(sub, 8 | 10 | 12 | 14) {
                r.skip_leb()?;
                return r.skip_leb();
            }
            if matches!(sub, 9 | 11 | 13 | 15..=17) {
                return r.skip_leb();
            }
        }
        Err(format!("opcode 0x{op:x} is not allowed in an engine rule"))
    }
    if b.len() < 8 || b[..8] != MAGIC {
        return Err("not a WebAssembly module".into());
    }
    let mut r = Rd {
        b,
        pos: 8,
        end: b.len(),
    };
    let mut secs = vec![];
    while r.pos < b.len() {
        let id = r.byte()?;
        let size = r.u32()?;
        let start = r.pos;
        r.skip(size)?;
        secs.push((id, start, r.pos));
    }
    let of = |id: u8| secs.iter().find(|s| s.0 == id).copied();
    if of(2).is_some() {
        return Err("an engine rule may not import anything".into());
    }
    if of(8).is_some() {
        return Err("an engine rule may not have a start function".into());
    }
    if of(7).is_none() {
        return Err("the module exports nothing".into());
    }
    if let Some((_, s, e)) = of(5) {
        let mut mr = Rd { b, pos: s, end: e };
        for _ in 0..mr.u32()? {
            let flag = mr.byte()?;
            if flag > 1 {
                return Err("shared or 64-bit memory is not allowed in an engine rule".into());
            }
            let min = mr.u32()?;
            let max = if flag == 1 { mr.u32()? } else { MAX_PAGES };
            if min > MAX_PAGES || max > MAX_PAGES {
                return Err(format!(
                    "an engine rule may use at most {MAX_PAGES} memory pages (16 MiB)"
                ));
            }
        }
    }
    if let Some((_, s, e)) = of(6) {
        Rd { b, pos: s, end: e }.u32()?;
    }
    for &(id, s, e) in &secs {
        if id == 7 || id == 6 {
            Rd { b, pos: s, end: e }.u32()?;
        }
        if id != 10 {
            continue;
        }
        let mut rr = Rd { b, pos: s, end: e };
        for _ in 0..rr.u32()? {
            let size = rr.u32()?;
            let end = rr.pos + size as usize;
            let mut fr = Rd {
                b,
                pos: rr.pos,
                end,
            };
            for _ in 0..fr.u32()? {
                fr.skip_leb()?;
                fr.byte()?;
            }
            while fr.pos < end {
                let op = fr.byte()?;
                instr(&mut fr, op)?;
            }
            rr.pos = end;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::jsvalue::parse;

    fn ok_manifest() -> JsValue {
        parse(r#"{"key":"acme.look","name":"Look","version":"1.0.0","apps":["solvarium"],"scopes":["project:read"],"windows":[{"id":"main","entry":"index.html"}]}"#).unwrap()
    }

    #[test]
    fn semver_order() {
        assert_eq!(semver_cmp("1.0.0-beta", "1.0.0"), Ordering::Less);
        assert_eq!(semver_cmp("1.10.0", "1.9.0"), Ordering::Greater);
        assert_eq!(semver_cmp("1.0.0", "1.0.0"), Ordering::Equal);
        let mut v = vec!["2.0.0".to_string(), "1.0.0".into(), "1.0.0-a".into()];
        sort_semver(&mut v);
        assert_eq!(v, ["1.0.0-a", "1.0.0", "2.0.0"]);
    }

    #[test]
    fn manifest_like_the_js() {
        let files: Files = vec![("index.html".into(), b"<p>hi</p>".to_vec())];
        assert!(
            validate_manifest(&ok_manifest(), Some(&files))
                .unwrap()
                .is_empty()
        );
        assert_eq!(
            validate_manifest(&ok_manifest(), Some(&vec![])).unwrap(),
            ["index.html is named in the manifest but not in the package"]
        );
        let bad = parse(
            r#"{"key":"Bad","version":"x","apps":[],"scopes":["nope","files:export"],"x":1}"#,
        )
        .unwrap();
        assert_eq!(
            validate_manifest(&bad, None).unwrap(),
            [
                "manifest: unknown key \"x\"",
                "key must be reverse-domain lower case, like acme.lookahead",
                "name is required (at most 80 characters)",
                "version must be semver, like 1.2.0",
                "apps must list the apps it runs in, like [\"solvarium\"]",
                "unknown scope \"nope\"",
                "scope \"files:export\" is not needed: no window, JS command or Spider-script command of this package can use it",
            ]
        );
        let proto = parse(r#"{"a":{"__proto__":1}}"#).unwrap();
        assert_eq!(
            validate_manifest(&proto, None).unwrap(),
            ["manifest.a.__proto__: the key \"__proto__\" is not allowed"]
        );
        let te = parse(r#"{"commands":[{"kind":"js","placements":"x"}]}"#).unwrap();
        assert!(validate_manifest(&te, None).is_err());
    }

    #[test]
    fn scan_like_the_js() {
        let files: Files = vec![
            (
                "a.js".into(),
                b"let x = 1;\nparent.postMessage(1)\neval(2)".to_vec(),
            ),
            (
                "b.js".into(),
                b"obj.Function(1); my.parent.document".to_vec(),
            ),
            ("c.svg".into(), b"<svg onload=x>".to_vec()),
        ];
        let (f, n) = scan_package(&JsValue::Null, &files);
        let got: Vec<(String, usize, String)> =
            f.into_iter().map(|f| (f.file, f.line, f.rule)).collect();
        assert_eq!(n, 3);
        assert_eq!(
            got,
            [
                ("a.js".into(), 3, "eval".into()),
                ("a.js".into(), 2, "parent / top access".into()),
                ("c.svg".into(), 1, "script in svg".into())
            ]
        );
    }

    #[test]
    fn base64_like_buffer() {
        assert_eq!(b64_decode("QQ"), b"A");
        assert_eq!(b64_decode("QR=="), b"A");
        assert_eq!(b64_decode("Q"), b"");
        assert_eq!(b64_encode(b"A"), "QQ==");
        assert_eq!(b64_encode(b"hello"), "aGVsbG8=");
        assert!(is_b64("aGk=") && is_b64("") && !is_b64("a===") && !is_b64("a=b"));
    }

    #[test]
    fn policy_like_the_js() {
        let p = normalize_policy(Some(&parse(r#"{"allow":"company","pins":{"acme.look":"1.0.0","bad":"1"},"disabled":["b.b","a.a","a.a",3],"x":1}"#).unwrap()));
        assert_eq!(
            p.stringify(),
            r#"{"agents":true,"allow":"company","approval":false,"blockT3":false,"devTools":true,"disabled":["a.a","b.b"],"engineRules":true,"pins":{"acme.look":"1.0.0"},"publicStore":true,"scopeCeiling":"T3","versionsOnly":false}"#
        );
        let r = refusal(&ok_manifest(), &p, false, false, &[]).unwrap();
        assert_eq!(
            r,
            r#"{"code":"company_only","message":"Only your company's own extensions are allowed; Look comes from elsewhere."}"#
        );
        let mut m2 = ok_manifest();
        if let JsValue::Obj(o) = &mut m2 {
            crate::jsvalue::set(o, "version", JsValue::Str("1.1.0".into()));
        }
        assert_eq!(
            refusal(&m2, &p, true, false, &[]).unwrap(),
            r#"{"code":"pinned","message":"Look is pinned to version 1.0.0."}"#
        );
        assert!(
            licence_permits_fork(Some(&JsValue::Str(" GPL-3.0-or-later ".into())))
                && !licence_permits_fork(None)
        );
    }
}
