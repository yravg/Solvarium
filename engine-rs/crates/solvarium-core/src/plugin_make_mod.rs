//! Make-a-mod natural-language planner, draft builder, validator & previewer
//! (port of `app/src/plugins/makeMod.ts`).
//!
//! Pure, zero-panic, zero external deps. Uses [`crate::plugin_manifest`],
//! [`crate::plugin_scan`], and [`crate::plugin_view_tree`].

use std::collections::{BTreeMap, HashMap};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::agent_tiers::{ToolTier, tier_rank};
use crate::plugin_manifest::{APP_ID, BUILTIN_SLASH, scope_tier, validate_manifest};
use crate::plugin_scan::scan_package;
use crate::plugin_view_tree::normalize_view;

pub const TEMPLATES: &[&str] = &["band", "slash", "panel"];
pub const METRICS: &[&str] = &["finish", "critical"];
pub const FILTERS: &[&str] = &["critical", "longest", "float"];
pub const READ_SCOPES: &[&str] = &["project:read", "schedule:read", "storage:device"];

pub const MODEL_PROMPT: &str = "You fill one template of a Solvarium mod. Answer with JSON only, one of: \
{\"template\":\"band\",\"metric\":\"finish\"|\"critical\",\"threshold\":<0-365 working days>} | \
{\"template\":\"slash\",\"name\":\"<a-z0-9->\",\"filter\":\"critical\"|\"longest\"|\"float\",\"limit\":<1-50>} | \
{\"template\":\"panel\",\"filter\":\"critical\"|\"longest\"|\"float\",\"limit\":<1-50>}. No code, no other keys.";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "template", rename_all = "lowercase")]
pub enum ModPlan {
    Band {
        metric: String,
        threshold: i64,
    },
    Slash {
        name: String,
        filter: String,
        limit: i64,
    },
    Panel {
        filter: String,
        limit: i64,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PlanResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub plan: Option<ModPlan>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub code: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub errors: Option<Vec<String>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct FlowStep {
    pub key: String,
    pub vals: Map<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ModDraft {
    pub plan: ModPlan,
    pub manifest: Value,
    pub code: BTreeMap<String, String>,
    pub flow: Vec<FlowStep>,
    pub scopes: Vec<String>,
    pub tier: String,
    pub points: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DraftCheckResult {
    pub ok: bool,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PreviewNote {
    pub key: String,
    pub vals: Map<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PreviewResult {
    pub view: Option<Value>,
    pub example: bool,
    pub note: PreviewNote,
}

fn is_word_byte(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

fn is_slash_name(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() < 2 || b.len() > 32 || !b[0].is_ascii_lowercase() {
        return false;
    }
    b.iter()
        .all(|&c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
}

/// Match `MAKE_RE`:
/// `/^\s*(?:please\s+|tolong\s+)?(?:make|create|build|draft|write)\s+(?:me\s+)?(?:a\s+|an\s+)?(?:new\s+)?mod\b|^\s*(?:tolong\s+)?buat(?:kan)?\s+(?:sebuah\s+)?mod\b/i`
/// Returns byte index immediately after `"mod"` if matched.
fn match_make_prefix(text: &str) -> Option<usize> {
    let lower = text.to_ascii_lowercase();
    let bytes = lower.as_bytes();
    let mut i = 0;
    while i < bytes.len() && bytes[i].is_ascii_whitespace() {
        i += 1;
    }
    // Branch 1: English
    {
        let mut p = i;
        for opt in &["please", "tolong"] {
            if let Some(after) = match_word_ws(bytes, p, opt) {
                p = after;
                break;
            }
        }
        let mut verb_matched = false;
        for v in &["make", "create", "build", "draft", "write"] {
            if let Some(after) = match_word_ws(bytes, p, v) {
                p = after;
                verb_matched = true;
                break;
            }
        }
        if verb_matched {
            if let Some(after) = match_word_ws(bytes, p, "me") {
                p = after;
            }
            for art in &["an", "a"] {
                if let Some(after) = match_word_ws(bytes, p, art) {
                    p = after;
                    break;
                }
            }
            if let Some(after) = match_word_ws(bytes, p, "new") {
                p = after;
            }
            if bytes[p..].starts_with(b"mod")
                && (p + 3 == bytes.len() || !is_word_byte(bytes[p + 3]))
            {
                return Some(p + 3);
            }
        }
    }
    // Branch 2: Indonesian
    {
        let mut p = i;
        if let Some(after) = match_word_ws(bytes, p, "tolong") {
            p = after;
        }
        let mut verb_matched = false;
        for v in &["buatkan", "buat"] {
            if let Some(after) = match_word_ws(bytes, p, v) {
                p = after;
                verb_matched = true;
                break;
            }
        }
        if verb_matched {
            if let Some(after) = match_word_ws(bytes, p, "sebuah") {
                p = after;
            }
            if bytes[p..].starts_with(b"mod")
                && (p + 3 == bytes.len() || !is_word_byte(bytes[p + 3]))
            {
                return Some(p + 3);
            }
        }
    }
    None
}

fn match_word_ws(bytes: &[u8], pos: usize, word: &str) -> Option<usize> {
    let wb = word.as_bytes();
    if !bytes[pos..].starts_with(wb) {
        return None;
    }
    let after = pos + wb.len();
    if after >= bytes.len() || !bytes[after].is_ascii_whitespace() {
        return None;
    }
    let mut k = after;
    while k < bytes.len() && bytes[k].is_ascii_whitespace() {
        k += 1;
    }
    Some(k)
}

#[must_use]
pub fn wants_make_mod(text: &str) -> bool {
    match_make_prefix(text).is_some()
}

fn has_word_prefix(lower: &str, prefixes: &[&str]) -> bool {
    let b = lower.as_bytes();
    let mut i = 0;
    while i < b.len() {
        if is_word_byte(b[i]) {
            let start = i;
            while i < b.len() && is_word_byte(b[i]) {
                i += 1;
            }
            let tok = &lower[start..i];
            if prefixes.iter().any(|p| tok.starts_with(p)) {
                return true;
            }
        } else {
            i += 1;
        }
    }
    false
}

fn has_exact_word(lower: &str, words: &[&str]) -> bool {
    let b = lower.as_bytes();
    let mut i = 0;
    while i < b.len() {
        if is_word_byte(b[i]) {
            let start = i;
            while i < b.len() && is_word_byte(b[i]) {
                i += 1;
            }
            let tok = &lower[start..i];
            if words.contains(&tok) {
                return true;
            }
        } else {
            i += 1;
        }
    }
    false
}

fn has_write_intent(body: &str) -> bool {
    let lower = body.to_ascii_lowercase();
    const WRITE_PREFIXES: &[&str] = &[
        "shorten",
        "lengthen",
        "delet",
        "remov",
        "commit",
        "edit",
        "renam",
        "reschedul",
        "crash",
        "level",
        "hapus",
        "ubah",
        "perpendek",
        "perpanjang",
    ];
    if has_word_prefix(&lower, WRITE_PREFIXES) {
        return true;
    }
    // /\b(add|change|update|set|move)\s+(?:the\s+|a\s+|an\s+|every\s+|all\s+)?(?:durations?|activit(?:y|ies)|dates?|links?|logic|calendars?|finish)\b/i
    let tokens: Vec<&str> = lower
        .split(|c: char| !c.is_ascii_alphanumeric() && c != '_')
        .filter(|s| !s.is_empty())
        .collect();
    const VERBS: &[&str] = &["add", "change", "update", "set", "move"];
    const DETS: &[&str] = &["the", "a", "an", "every", "all"];
    const NOUNS: &[&str] = &[
        "duration",
        "durations",
        "activity",
        "activities",
        "date",
        "dates",
        "link",
        "links",
        "logic",
        "calendar",
        "calendars",
        "finish",
    ];
    for idx in 0..tokens.len() {
        if VERBS.contains(&tokens[idx]) {
            let mut next = idx + 1;
            if next < tokens.len() && DETS.contains(&tokens[next]) {
                next += 1;
            }
            if next < tokens.len() && NOUNS.contains(&tokens[next]) {
                return true;
            }
        }
    }
    false
}

fn find_slash_mention(body: &str) -> Option<String> {
    let lower = body.to_ascii_lowercase();
    let b = lower.as_bytes();
    for i in 0..b.len() {
        if b[i] == b'/' && (i == 0 || b[i - 1].is_ascii_whitespace()) {
            let start = i + 1;
            if start < b.len() && b[start].is_ascii_lowercase() {
                let mut end = start + 1;
                while end < b.len()
                    && end - start < 32
                    && (b[end].is_ascii_lowercase() || b[end].is_ascii_digit() || b[end] == b'-')
                {
                    end += 1;
                }
                if end - start >= 2 && (end == b.len() || !is_word_byte(b[end])) {
                    return Some(lower[start..end].to_string());
                }
            }
        }
    }
    None
}

fn parse_number_after_phrase(lower: &str, phrases: &[&str], max_digits: usize) -> Option<i64> {
    for phrase in phrases {
        let mut search = 0;
        while let Some(pos) = lower[search..].find(phrase) {
            let abs = search + pos;
            let after = abs + phrase.len();
            let b = lower.as_bytes();
            let mut p = after;
            while p < b.len() && b[p].is_ascii_whitespace() {
                p += 1;
            }
            let dstart = p;
            while p < b.len() && b[p].is_ascii_digit() && p - dstart < max_digits {
                p += 1;
            }
            if p > dstart
                && let Ok(v) = lower[dstart..p].parse::<i64>()
            {
                return Some(v.max(0));
            }
            search = after;
        }
    }
    None
}

fn parse_number_before_unit(lower: &str, units: &[&str], max_digits: usize) -> Option<i64> {
    let b = lower.as_bytes();
    let mut i = 0;
    while i < b.len() {
        if b[i].is_ascii_digit() {
            let dstart = i;
            while i < b.len() && b[i].is_ascii_digit() && i - dstart < max_digits {
                i += 1;
            }
            if i < b.len() && b[i].is_ascii_digit() {
                while i < b.len() && b[i].is_ascii_digit() {
                    i += 1;
                }
                continue;
            }
            let mut p = i;
            while p < b.len() && b[p].is_ascii_whitespace() {
                p += 1;
            }
            // Optional "working "
            if lower[p..].starts_with("working") {
                let after_w = p + 7;
                if after_w < b.len() && b[after_w].is_ascii_whitespace() {
                    p = after_w;
                    while p < b.len() && b[p].is_ascii_whitespace() {
                        p += 1;
                    }
                }
            }
            for u in units {
                if lower[p..].starts_with(u) {
                    let uend = p + u.len();
                    if (uend == b.len() || !is_word_byte(b[uend]))
                        && let Ok(v) = lower[dstart..i].parse::<i64>()
                    {
                        return Some(v.max(0));
                    }
                }
            }
        } else {
            i += 1;
        }
    }
    None
}

fn parse_int_in_range(v: &Value, lo: i64, hi: i64) -> Option<i64> {
    if let Some(n) = v.as_i64() {
        return (n >= lo && n <= hi).then_some(n);
    }
    if let Some(f) = v.as_f64()
        && f.is_finite()
        && f.fract() == 0.0
        && f >= lo as f64
        && f <= hi as f64
    {
        return Some(f as i64);
    }
    None
}

/// Trust boundary for a model answer or window props.
#[must_use]
pub fn coerce_plan(x: &Value) -> PlanResult {
    let Some(obj) = x.as_object() else {
        return PlanResult {
            ok: false,
            plan: None,
            code: Some("bad_plan".into()),
            errors: Some(vec![format!(
                "template must be one of {}",
                TEMPLATES.join(", ")
            )]),
        };
    };
    let tpl = obj.get("template").and_then(Value::as_str).unwrap_or("");
    if !TEMPLATES.contains(&tpl) {
        return PlanResult {
            ok: false,
            plan: None,
            code: Some("bad_plan".into()),
            errors: Some(vec![format!(
                "template must be one of {}",
                TEMPLATES.join(", ")
            )]),
        };
    }
    let allowed: &[&str] = match tpl {
        "band" => &["template", "metric", "threshold"],
        "slash" => &["template", "name", "filter", "limit"],
        _ => &["template", "filter", "limit"],
    };
    let mut errors = Vec::new();
    for k in obj.keys() {
        if !allowed.contains(&k.as_str()) {
            errors.push(format!("a {tpl} plan takes no \"{k}\""));
        }
    }
    if tpl == "band" {
        let metric_val = obj.get("metric");
        let metric = match metric_val {
            None | Some(Value::Null) => "finish".to_string(),
            Some(Value::String(s)) => s.clone(),
            Some(_) => String::new(),
        };
        if !METRICS.contains(&metric.as_str()) {
            errors.push(format!("metric must be one of {}", METRICS.join(", ")));
        }
        let default_thr = if metric == "finish" { 5 } else { 0 };
        let threshold = match obj.get("threshold") {
            None | Some(Value::Null) => default_thr,
            Some(v) => match parse_int_in_range(v, 0, 365) {
                Some(n) => n,
                None => {
                    errors
                        .push("threshold must be a whole number of working days, 0 to 365".into());
                    default_thr
                }
            },
        };
        if !errors.is_empty() {
            return PlanResult {
                ok: false,
                plan: None,
                code: Some("bad_plan".into()),
                errors: Some(errors),
            };
        }
        return PlanResult {
            ok: true,
            plan: Some(ModPlan::Band { metric, threshold }),
            code: None,
            errors: None,
        };
    }

    let filter = match obj.get("filter") {
        None | Some(Value::Null) => "critical".to_string(),
        Some(Value::String(s)) => s.clone(),
        Some(_) => String::new(),
    };
    if !FILTERS.contains(&filter.as_str()) {
        errors.push(format!("filter must be one of {}", FILTERS.join(", ")));
    }
    let limit = match obj.get("limit") {
        None | Some(Value::Null) => 10,
        Some(v) => match parse_int_in_range(v, 1, 50) {
            Some(n) => n,
            None => {
                errors.push("limit must be a whole number, 1 to 50".into());
                10
            }
        },
    };
    if tpl == "slash" {
        let default_name = match filter.as_str() {
            "critical" => "critical-list",
            "longest" => "longest",
            "float" => "least-float",
            _ => "my-list",
        };
        let name = match obj.get("name") {
            None | Some(Value::Null) => Some(default_name.to_string()),
            Some(Value::String(s)) => Some(s.clone()),
            Some(_) => None,
        };
        let name_str = match name {
            Some(ref s) if is_slash_name(s) => {
                if BUILTIN_SLASH.contains(&s.as_str()) {
                    errors.push(format!("\"{s}\" is a built-in command"));
                }
                s.clone()
            }
            _ => {
                errors.push("name must be 2 to 32 of a-z 0-9 -, starting with a letter".into());
                String::new()
            }
        };
        if !errors.is_empty() {
            return PlanResult {
                ok: false,
                plan: None,
                code: Some("bad_plan".into()),
                errors: Some(errors),
            };
        }
        return PlanResult {
            ok: true,
            plan: Some(ModPlan::Slash {
                name: name_str,
                filter,
                limit,
            }),
            code: None,
            errors: None,
        };
    }

    if !errors.is_empty() {
        return PlanResult {
            ok: false,
            plan: None,
            code: Some("bad_plan".into()),
            errors: Some(errors),
        };
    }
    PlanResult {
        ok: true,
        plan: Some(ModPlan::Panel { filter, limit }),
        code: None,
        errors: None,
    }
}

#[must_use]
pub fn plan_from_text(text: &str) -> PlanResult {
    let Some(after_make) = match_make_prefix(text) else {
        return PlanResult {
            ok: false,
            plan: None,
            code: Some("not_make".into()),
            errors: None,
        };
    };
    let mut body = text[after_make..].trim_start();
    if let Some(first) = body.chars().next()
        && matches!(first, ':' | ',' | '-')
    {
        body = body[first.len_utf8()..].trim_start();
    }
    let body_lower_pre = body.to_ascii_lowercase();
    for conn in &["that", "which", "to", "yang", "untuk"] {
        if let Some(after) = match_word_ws(body_lower_pre.as_bytes(), 0, conn) {
            body = &body[after..];
            break;
        }
    }
    if has_write_intent(body) {
        return PlanResult {
            ok: false,
            plan: None,
            code: Some("writes".into()),
            errors: None,
        };
    }
    let lower = body.to_ascii_lowercase();
    let named = find_slash_mention(body);
    let template = if named.is_some() || has_exact_word(&lower, &["slash", "command", "perintah"]) {
        Some("slash")
    } else if has_exact_word(&lower, &["panel", "list", "daftar"]) {
        Some("panel")
    } else if has_exact_word(
        &lower,
        &[
            "band",
            "banner",
            "strip",
            "alert",
            "slip",
            "slips",
            "slipping",
            "late",
            "finish",
            "critical",
            "pita",
            "terlambat",
        ],
    ) || has_word_prefix(&lower, &["warn", "delay"])
    {
        Some("band")
    } else {
        None
    };

    let Some(tpl) = template else {
        return PlanResult {
            ok: false,
            plan: None,
            code: Some("kind".into()),
            errors: None,
        };
    };

    if tpl == "band" {
        let metric = if has_exact_word(&lower, &["critical", "kritis"])
            && !has_exact_word(&lower, &["finish", "slip", "slips", "selesai"])
        {
            "critical"
        } else {
            "finish"
        };
        let n = parse_number_after_phrase(
            &lower,
            &[
                "more than",
                "lebih dari",
                "exceeds",
                "exceed",
                "beyond",
                "above",
                "over",
                ">",
            ],
            4,
        )
        .or_else(|| parse_number_before_unit(&lower, &["days", "day", "wd", "hari"], 4));
        let mut obj = Map::new();
        obj.insert("template".into(), json!("band"));
        obj.insert("metric".into(), json!(metric));
        if let Some(v) = n {
            obj.insert("threshold".into(), json!(v.min(365)));
        }
        return coerce_plan(&Value::Object(obj));
    }

    let filter = if has_exact_word(&lower, &["longest", "long", "terlama", "terpanjang"]) {
        "longest"
    } else if has_exact_word(&lower, &["float", "slack"]) {
        "float"
    } else {
        "critical"
    };
    let n = parse_number_after_phrase(&lower, &["top", "first", "the"], 3).or_else(|| {
        parse_number_before_unit(
            &lower,
            &[
                "longest",
                "activities",
                "activity",
                "items",
                "rows",
                "aktivitas",
            ],
            3,
        )
    });
    let mut obj = Map::new();
    obj.insert("template".into(), json!(tpl));
    obj.insert("filter".into(), json!(filter));
    if let Some(v) = n {
        obj.insert("limit".into(), json!(v.clamp(1, 50)));
    }
    if tpl == "slash"
        && let Some(nm) = named
        && !BUILTIN_SLASH.contains(&nm.as_str())
    {
        obj.insert("name".into(), json!(nm));
    }
    coerce_plan(&Value::Object(obj))
}

#[must_use]
pub fn plan_from_model(raw: &str) -> Option<ModPlan> {
    let i = raw.find('{')?;
    let j = raw.rfind('}')?;
    if j <= i {
        return None;
    }
    let val: Value = serde_json::from_str(&raw[i..=j]).ok()?;
    let target = val
        .as_object()
        .and_then(|o| o.get("plan"))
        .filter(|p| p.is_object())
        .unwrap_or(&val);
    let r = coerce_plan(target);
    if r.ok { r.plan } else { None }
}

fn title_of(filter: &str, limit: i64) -> String {
    match filter {
        "critical" => format!("The critical activities in start order (first {limit})."),
        "longest" => format!("The {limit} longest activities."),
        _ => format!("The {limit} activities with the least total float."),
    }
}

fn filter_name(filter: &str) -> &'static str {
    match filter {
        "critical" => "Critical activities",
        "longest" => "Longest activities",
        _ => "Least float",
    }
}

const ROWS_JS: &str = "const c = await sol.cpm.current();\n\
const cp = Object.fromEntries(c.activities.map(a => [a.id, a]));\n\
let rows = (await sol.activities.list()).filter(a => !a.milestone).map(a => ({ id: a.id, name: a.name, dur: a.dur, tf: cp[a.id] ? cp[a.id].tf : 0, es: cp[a.id] ? cp[a.id].es : 0, critical: !!(cp[a.id] && cp[a.id].critical) }));\n\
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);\n\
if (FILTER === 'critical') rows = rows.filter(r => r.critical).sort((a, b) => a.es - b.es || byId(a, b));\n\
else if (FILTER === 'float') rows.sort((a, b) => a.tf - b.tf || byId(a, b));\n\
else rows.sort((a, b) => b.dur - a.dur || byId(a, b));\n\
rows = rows.slice(0, LIMIT);\n\
if (!rows.length) return { text: 'No activities match right now.' };";

fn code_of(plan: &ModPlan) -> String {
    let header =
        "// Drafted by Skedy (Make a mod). It only reads the schedule: no proposal, no change.\n";
    match plan {
        ModPlan::Band { metric, threshold } if metric == "finish" => format!(
            "{header}const LIMIT = {threshold};\n\
const p = await sol.project.current();\n\
const c = await sol.cpm.current();\n\
const key = 'ref:' + (p.key || p.name || 'open');\n\
let ref = await sol.storage.device.get(key);\n\
if (!ref) {{ ref = {{ finishDate: c.finishDate }}; await sol.storage.device.set(key, ref); }}\n\
const slip = c.finishDate > ref.finishDate ? await sol.dates.workingTime(ref.finishDate, c.finishDate) : 0;\n\
if (slip <= LIMIT) return null;\n\
return {{ text: 'Finish slip: the finish is ' + slip + ' wd later than ' + ref.finishDate + ', more than ' + LIMIT + ' wd.' }};\n"
        ),
        ModPlan::Band { threshold, .. } => format!(
            "{header}const LIMIT = {threshold};\n\
const c = await sol.cpm.current();\n\
const n = c.activities.filter(a => a.critical).length;\n\
if (n <= LIMIT) return null;\n\
return {{ text: n + ' activities are on the critical path, more than ' + LIMIT + '.' }};\n"
        ),
        ModPlan::Slash { filter, limit, .. } => {
            let title = title_of(filter, *limit);
            let f_json = serde_json::to_string(filter).unwrap_or_default();
            let t_json = serde_json::to_string(&title).unwrap_or_default();
            format!(
                "{header}const FILTER = {f_json};\nconst LIMIT = {limit};\nconst TITLE = {t_json};\n{ROWS_JS}\n\
return {{ view: [{{ type: 'text', text: TITLE }}, {{ type: 'table', columns: ['ID', 'Activity', 'Dur', 'Float'], rows: rows.map(r => [r.id, r.name, r.dur + ' wd', r.tf + ' wd']) }}] }};\n"
            )
        }
        ModPlan::Panel { filter, limit } => {
            let title = title_of(filter, *limit);
            let f_json = serde_json::to_string(filter).unwrap_or_default();
            let t_json = serde_json::to_string(&title).unwrap_or_default();
            format!(
                "{header}const FILTER = {f_json};\nconst LIMIT = {limit};\nconst TITLE = {t_json};\n{ROWS_JS}\n\
return {{ view: [{{ type: 'text', text: TITLE }}, {{ type: 'list', ordered: true, items: rows.map(r => r.id + ' ' + r.name + ' · ' + r.dur + ' wd, float ' + r.tf + ' wd') }}] }};\n"
            )
        }
    }
}

fn mod_tier_of(scopes: &[String]) -> String {
    let mut best = ToolTier::T0;
    for sc in scopes {
        let t = match scope_tier(sc) {
            Some("T1") => ToolTier::T1,
            Some("T2") => ToolTier::T2,
            Some("T3") => ToolTier::T3,
            _ => ToolTier::T0,
        };
        if tier_rank(t) > tier_rank(best) {
            best = t;
        }
    }
    best.as_str().to_string()
}

#[must_use]
pub fn draft_of(plan: &ModPlan) -> ModDraft {
    let (slug, name, scopes, contributes, points, flow) = match plan {
        ModPlan::Band { metric, threshold } => {
            let slug = format!("{metric}-band");
            let name = if metric == "finish" {
                "Finish slip band".to_string()
            } else {
                "Critical count band".to_string()
            };
            let scopes: Vec<String> = if metric == "finish" {
                READ_SCOPES.iter().map(|s| (*s).to_string()).collect()
            } else {
                vec!["schedule:read".to_string()]
            };
            let contributes = json!({
                "band": [{ "id": "main", "command": "run", "on": ["cpm.solved"] }]
            });
            let flow = vec![
                FlowStep {
                    key: "ws.mods.mk_f_hook".into(),
                    vals: Map::from_iter([("event".into(), json!("cpm.solved"))]),
                },
                FlowStep {
                    key: if metric == "finish" {
                        "ws.mods.mk_f_ref".into()
                    } else {
                        "ws.mods.mk_f_count".into()
                    },
                    vals: Map::new(),
                },
                FlowStep {
                    key: if metric == "finish" {
                        "ws.mods.mk_f_band_slip".into()
                    } else {
                        "ws.mods.mk_f_band_count".into()
                    },
                    vals: Map::from_iter([("n".into(), json!(threshold))]),
                },
            ];
            (slug, name, scopes, contributes, vec!["band".into()], flow)
        }
        ModPlan::Slash {
            name: sname,
            filter,
            limit,
        } => {
            let slug = sname.clone();
            let name = format!("/{sname}");
            let scopes = vec!["schedule:read".to_string()];
            let contributes = json!({
                "slashCommand": [{ "name": sname, "description": title_of(filter, *limit), "command": "run" }]
            });
            let flow = vec![
                FlowStep {
                    key: "ws.mods.mk_f_slash".into(),
                    vals: Map::from_iter([("name".into(), json!(sname))]),
                },
                FlowStep {
                    key: format!("ws.mods.mk_f_pick_{filter}"),
                    vals: Map::from_iter([("n".into(), json!(limit))]),
                },
                FlowStep {
                    key: "ws.mods.mk_f_table".into(),
                    vals: Map::new(),
                },
            ];
            (
                slug,
                name,
                scopes,
                contributes,
                vec!["slashCommand".into()],
                flow,
            )
        }
        ModPlan::Panel { filter, limit } => {
            let slug = format!("{filter}-panel");
            let fname = filter_name(filter);
            let name = format!("{fname} panel");
            let scopes = vec!["schedule:read".to_string()];
            let contributes = json!({
                "homePanel": [{ "id": "main", "title": fname, "command": "run" }],
                "homeMenuItem": [{ "tab": "skedy", "label": fname, "opens": "homePanel:main" }]
            });
            let flow = vec![
                FlowStep {
                    key: "ws.mods.mk_f_panel".into(),
                    vals: Map::new(),
                },
                FlowStep {
                    key: format!("ws.mods.mk_f_pick_{filter}"),
                    vals: Map::from_iter([("n".into(), json!(limit))]),
                },
                FlowStep {
                    key: "ws.mods.mk_f_list".into(),
                    vals: Map::new(),
                },
            ];
            (
                slug,
                name,
                scopes,
                contributes,
                vec!["homePanel".into(), "homeMenuItem".into()],
                flow,
            )
        }
    };

    let manifest = json!({
        "key": format!("local.{slug}"),
        "name": name,
        "version": "0.1.0",
        "apps": ["solvarium"],
        "author": { "name": "Made with Skedy" },
        "description": "A local mod drafted by Skedy. It only reads the schedule.",
        "scopes": scopes,
        "commands": [{ "id": "run", "name": name, "kind": "js", "file": "mod.js" }],
        "contributes": contributes,
    });
    let mut code = BTreeMap::new();
    code.insert("mod.js".into(), code_of(plan));
    let tier = mod_tier_of(&scopes);
    ModDraft {
        plan: plan.clone(),
        manifest,
        code,
        flow,
        scopes,
        tier,
        points,
    }
}

#[must_use]
pub fn files_of(draft: &ModDraft) -> BTreeMap<String, Vec<u8>> {
    draft
        .code
        .iter()
        .map(|(k, v)| (k.clone(), v.as_bytes().to_vec()))
        .collect()
}

fn slip_text(slip: i64, date: &str, limit: i64) -> String {
    format!("Finish slip: the finish is {slip} wd later than {date}, more than {limit} wd.")
}

fn count_text(n: i64, limit: i64) -> String {
    format!("{n} activities are on the critical path, more than {limit}.")
}

#[must_use]
pub fn preview_of(draft: &ModDraft, data: Option<&Value>) -> PreviewResult {
    let Some(d) = data.and_then(Value::as_object) else {
        return PreviewResult {
            view: None,
            example: false,
            note: PreviewNote {
                key: "ws.mods.mk_pv_none".into(),
                vals: Map::new(),
            },
        };
    };
    let Some(cpm) = d.get("cpm").and_then(Value::as_object) else {
        return PreviewResult {
            view: None,
            example: false,
            note: PreviewNote {
                key: "ws.mods.mk_pv_none".into(),
                vals: Map::new(),
            },
        };
    };
    match &draft.plan {
        ModPlan::Band { metric, threshold } if metric == "finish" => {
            let date = cpm.get("finishDate").and_then(Value::as_str).unwrap_or("");
            PreviewResult {
                view: Some(
                    json!([{ "type": "text", "text": slip_text(*threshold + 1, date, *threshold) }]),
                ),
                example: true,
                note: PreviewNote {
                    key: "ws.mods.mk_pv_slip".into(),
                    vals: Map::from_iter([
                        ("date".into(), json!(date)),
                        ("n".into(), json!(threshold)),
                        ("m".into(), json!(threshold + 1)),
                    ]),
                },
            }
        }
        ModPlan::Band { threshold, .. } => {
            let n = cpm
                .get("activities")
                .and_then(Value::as_array)
                .map(|arr| {
                    arr.iter()
                        .filter(|a| a.get("critical").and_then(Value::as_bool).unwrap_or(false))
                        .count() as i64
                })
                .unwrap_or(0);
            if n > *threshold {
                PreviewResult {
                    view: Some(json!([{ "type": "text", "text": count_text(n, *threshold) }])),
                    example: false,
                    note: PreviewNote {
                        key: "ws.mods.mk_pv_now".into(),
                        vals: Map::new(),
                    },
                }
            } else {
                PreviewResult {
                    view: Some(
                        json!([{ "type": "text", "text": count_text(*threshold + 1, *threshold) }]),
                    ),
                    example: true,
                    note: PreviewNote {
                        key: "ws.mods.mk_pv_count".into(),
                        vals: Map::from_iter([
                            ("n".into(), json!(n)),
                            ("limit".into(), json!(threshold)),
                        ]),
                    },
                }
            }
        }
        ModPlan::Slash { filter, limit, .. } | ModPlan::Panel { filter, limit } => {
            let mut cp_map: HashMap<&str, (f64, f64, bool)> = HashMap::new();
            if let Some(arr) = cpm.get("activities").and_then(Value::as_array) {
                for a in arr {
                    if let Some(id) = a.get("id").and_then(Value::as_str) {
                        let tf = a.get("tf").and_then(Value::as_f64).unwrap_or(0.0);
                        let es = a.get("es").and_then(Value::as_f64).unwrap_or(0.0);
                        let crit = a.get("critical").and_then(Value::as_bool).unwrap_or(false);
                        cp_map.insert(id, (tf, es, crit));
                    }
                }
            }
            struct Row {
                id: String,
                name: String,
                dur: f64,
                tf: f64,
                es: f64,
                critical: bool,
            }
            let mut rows: Vec<Row> = d
                .get("acts")
                .and_then(Value::as_array)
                .map(|arr| {
                    arr.iter()
                        .filter(|a| !a.get("milestone").and_then(Value::as_bool).unwrap_or(false))
                        .map(|a| {
                            let id = a
                                .get("id")
                                .and_then(Value::as_str)
                                .unwrap_or("")
                                .to_string();
                            let name = a
                                .get("name")
                                .and_then(Value::as_str)
                                .unwrap_or("")
                                .to_string();
                            let dur = a.get("dur").and_then(Value::as_f64).unwrap_or(0.0);
                            let (tf, es, critical) = cp_map
                                .get(id.as_str())
                                .copied()
                                .unwrap_or((0.0, 0.0, false));
                            Row {
                                id,
                                name,
                                dur,
                                tf,
                                es,
                                critical,
                            }
                        })
                        .collect()
                })
                .unwrap_or_default();

            if filter == "critical" {
                rows.retain(|r| r.critical);
                rows.sort_by(|a, b| a.es.total_cmp(&b.es).then_with(|| a.id.cmp(&b.id)));
            } else if filter == "float" {
                rows.sort_by(|a, b| a.tf.total_cmp(&b.tf).then_with(|| a.id.cmp(&b.id)));
            } else {
                rows.sort_by(|a, b| b.dur.total_cmp(&a.dur).then_with(|| a.id.cmp(&b.id)));
            }
            rows.truncate((*limit).max(0) as usize);

            if rows.is_empty() {
                return PreviewResult {
                    view: Some(
                        json!([{ "type": "text", "text": "No activities match right now." }]),
                    ),
                    example: false,
                    note: PreviewNote {
                        key: "ws.mods.mk_pv_now".into(),
                        vals: Map::new(),
                    },
                };
            }
            let fmt_num = |v: f64| -> String {
                if v.fract() == 0.0 {
                    format!("{}", v as i64)
                } else {
                    format!("{v}")
                }
            };
            let title = json!({ "type": "text", "text": title_of(filter, *limit) });
            let is_slash = matches!(draft.plan, ModPlan::Slash { .. });
            let view = if is_slash {
                let table_rows: Vec<Value> = rows
                    .iter()
                    .map(|r| {
                        json!([
                            r.id,
                            r.name,
                            format!("{} wd", fmt_num(r.dur)),
                            format!("{} wd", fmt_num(r.tf)),
                        ])
                    })
                    .collect();
                json!([title, { "type": "table", "columns": ["ID", "Activity", "Dur", "Float"], "rows": table_rows }])
            } else {
                let items: Vec<Value> = rows
                    .iter()
                    .map(|r| {
                        json!(format!(
                            "{} {} · {} wd, float {} wd",
                            r.id,
                            r.name,
                            fmt_num(r.dur),
                            fmt_num(r.tf)
                        ))
                    })
                    .collect();
                json!([title, { "type": "list", "ordered": true, "items": items }])
            };
            PreviewResult {
                view: Some(view),
                example: false,
                note: PreviewNote {
                    key: "ws.mods.mk_pv_now".into(),
                    vals: Map::new(),
                },
            }
        }
    }
}

#[must_use]
pub fn check_draft(draft: &ModDraft) -> DraftCheckResult {
    let mut errors = Vec::new();
    let files_map: HashMap<String, usize> = draft
        .code
        .iter()
        .map(|(k, v)| (k.clone(), v.len()))
        .collect();
    let v = validate_manifest(&draft.manifest, APP_ID, Some(&files_map));
    if !v.ok {
        errors.extend(v.errors);
    }
    let s = scan_package(&draft.manifest, &draft.code);
    if !s.ok {
        errors.extend(
            s.findings
                .into_iter()
                .map(|f| format!("{} line {}: {}", f.file, f.line, f.rule)),
        );
    }
    let key = draft
        .manifest
        .get("key")
        .and_then(Value::as_str)
        .unwrap_or("");
    if !key.starts_with("local.") {
        errors.push("a drafted mod is local (key local.*)".into());
    }
    let all_read = draft
        .manifest
        .get("scopes")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .all(|x| x.as_str().is_some_and(|sc| READ_SCOPES.contains(&sc)))
        })
        .unwrap_or(true);
    if draft.tier != "T0" || !all_read {
        errors.push("a drafted mod only reads (T0)".into());
    }
    let sample = json!({
        "acts": [
            { "id": "A1", "name": "Sample", "dur": 3 },
            { "id": "A2", "name": "Sample two", "dur": 2 }
        ],
        "cpm": {
            "finish": 5,
            "finishDate": "2024-07-19",
            "activities": [
                { "id": "A1", "tf": 0, "es": 0, "critical": true },
                { "id": "A2", "tf": 1, "es": 3, "critical": false }
            ]
        }
    });
    let pv = preview_of(draft, Some(&sample));
    if let Some(view) = pv.view {
        let nv = normalize_view(&view);
        if !nv.ok {
            errors.extend(nv.errors);
        }
    }
    DraftCheckResult {
        ok: errors.is_empty(),
        errors,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plans_from_text_and_checks_drafts() {
        assert!(wants_make_mod(
            "Make a mod that warns if finish slips more than 10 days"
        ));
        assert!(wants_make_mod(
            "tolong buatkan mod daftar 5 aktivitas terlama"
        ));
        assert!(!wants_make_mod("what is the critical path?"));

        let r1 = plan_from_text("make a mod that warns when finish slips over 7 working days");
        assert!(r1.ok);
        let p1 = r1.plan.unwrap();
        assert_eq!(
            p1,
            ModPlan::Band {
                metric: "finish".into(),
                threshold: 7
            }
        );
        let d1 = draft_of(&p1);
        let chk = check_draft(&d1);
        assert!(chk.ok, "errors: {:?}", chk.errors);

        let r2 = plan_from_text("create a mod /top-long showing top 8 longest activities");
        assert!(r2.ok);
        let d2 = draft_of(&r2.plan.unwrap());
        assert!(check_draft(&d2).ok);

        let r3 = plan_from_text("make a mod that shortens all durations");
        assert!(!r3.ok);
        assert_eq!(r3.code.as_deref(), Some("writes"));
    }

    #[test]
    fn malformed_inputs_never_panic() {
        assert!(!coerce_plan(&Value::Null).ok);
        assert!(!coerce_plan(&json!({"template":"band","extra":1})).ok);
        assert!(plan_from_model("no json here").is_none());
        assert!(plan_from_model("{bad json}").is_none());
    }
}
