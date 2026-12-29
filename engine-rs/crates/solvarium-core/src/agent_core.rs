//! Pure compute port of `app/src/agent/agent.js` (Parity Swarm #52, Wave 5 FINAL).
//!
//! Deterministic scheduling agent core: `#mention` extraction & resolution, WBS/entity
//! chips, location constraints, activity filtering, lag/duration/delay/constraint/crew
//! intent parsers, edit builders & appliers, structural proposals, critical-path
//! comparison, driving path, late diagnosis, compression candidates, and pill splitting.

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::{HashMap, HashSet};

pub const CSTR_TYPES: &[&str] = &["SNET", "SNLT", "FNET", "FNLT", "MSO", "MFO", "ALAP"];
pub const EDIT_OPS: &[&str] = &[
    "multiply_duration",
    "add_duration_days",
    "set_duration",
    "delay_start",
    "add_lag_after",
    "add_lag_before",
    "set_resource",
];

fn clean_token(tok: &str) -> String {
    let lead = |c: char| c.is_whitespace() || matches!(c, '"' | '\'' | '(' | '[' | '{' | '<');
    let trail = |c: char| {
        c.is_whitespace()
            || matches!(
                c,
                '"' | '\'' | '.' | ',' | ';' | ':' | '!' | '?' | ')' | ']' | '}' | '>'
            )
    };
    tok.trim()
        .trim_start_matches(lead)
        .trim_end_matches(trail)
        .to_string()
}

fn eqi(a: &str, b: &str) -> bool {
    a.eq_ignore_ascii_case(b)
}

fn inci(hay: &str, needle: &str) -> bool {
    hay.to_lowercase().contains(&needle.to_lowercase())
}

fn is_word_b(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

fn has_word(hay: &str, w: &str) -> bool {
    let bytes = hay.as_bytes();
    let mut pos = 0;
    while let Some(rel) = hay[pos..].find(w) {
        let s = pos + rel;
        let e = s + w.len();
        if (s == 0 || !is_word_b(bytes[s - 1])) && (e == bytes.len() || !is_word_b(bytes[e])) {
            return true;
        }
        pos = s + 1;
    }
    false
}

/// Extract `#mention` or `#"quoted mention"` tokens from a message.
pub fn extract_mentions(message: &str) -> Vec<String> {
    let mut out = Vec::new();
    let bytes = message.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'#' {
            i += 1;
            if i < bytes.len() && bytes[i] == b'"' {
                i += 1;
                let start = i;
                while i < bytes.len() && bytes[i] != b'"' {
                    i += 1;
                }
                if i < bytes.len() && i > start {
                    out.push(clean_token(&message[start..i]));
                    i += 1;
                }
            } else if i < bytes.len() && bytes[i].is_ascii_alphanumeric() {
                let start = i;
                while i < bytes.len()
                    && (bytes[i].is_ascii_alphanumeric()
                        || matches!(bytes[i], b'_' | b'&' | b'.' | b'/' | b'-'))
                {
                    i += 1;
                }
                out.push(clean_token(&message[start..i]));
            }
        } else {
            i += 1;
        }
    }
    out
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LocationConstraint {
    pub token: String,
    pub label: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub building: Option<u32>,
    pub zone: String,
}

/// Parse `"in Building N"` / `"in Zone X"` / `"— zone A"`.
pub fn parse_location_constraint(message: &str) -> Option<LocationConstraint> {
    let lower = message.to_lowercase();
    let toks: Vec<&str> = message.split_whitespace().collect();
    for w in toks.windows(3) {
        if w[0].eq_ignore_ascii_case("in") && w[1].eq_ignore_ascii_case("building") {
            let num_s = w[2].trim_matches(|c: char| !c.is_ascii_digit());
            if let Ok(n) = num_s.parse::<u32>()
                && (1..=26).contains(&n)
            {
                let letter = ((b'A' + (n as u8 - 1)) as char).to_string();
                return Some(LocationConstraint {
                    token: format!("zone {}", letter.to_lowercase()),
                    label: format!("building {n} / zone {letter}"),
                    building: Some(n),
                    zone: letter,
                });
            }
        }
        if w[0].eq_ignore_ascii_case("in") && w[1].eq_ignore_ascii_case("zone") {
            let z = w[2].trim_matches(|c: char| !c.is_ascii_alphanumeric());
            if !z.is_empty() {
                return Some(LocationConstraint {
                    token: format!("zone {}", z.to_lowercase()),
                    label: format!("zone {z}"),
                    building: None,
                    zone: z.to_string(),
                });
            }
        }
    }
    for dash in ["—", "-", "–"] {
        if let Some(pos) = lower.find(dash) {
            let after = message[pos + dash.len()..].trim_start();
            let mut it = after.split_whitespace();
            if it.next().is_some_and(|w| w.eq_ignore_ascii_case("zone"))
                && let Some(z_raw) = it.next()
            {
                let z = z_raw.trim_matches(|c: char| !c.is_ascii_alphanumeric());
                if !z.is_empty() {
                    return Some(LocationConstraint {
                        token: format!("zone {}", z.to_lowercase()),
                        label: format!("zone {z}"),
                        building: None,
                        zone: z.to_string(),
                    });
                }
            }
        }
    }
    None
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Chip {
    pub id: String,
    pub label: String,
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ids: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub location: Option<bool>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct ActivityFilter {
    #[serde(rename = "wbsIds", default)]
    pub wbs_ids: Vec<String>,
    #[serde(rename = "activityIds", default)]
    pub activity_ids: Vec<String>,
    #[serde(rename = "resourceIds", default)]
    pub resource_ids: Vec<String>,
    #[serde(rename = "nameContains", default)]
    pub name_contains: Option<String>,
    #[serde(rename = "nameContainsAll", default)]
    pub name_contains_all: Vec<String>,
    #[serde(rename = "codeContains", default)]
    pub code_contains: Vec<String>,
}

pub fn dedupe_chips(chips: &[Chip]) -> Vec<Chip> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for c in chips {
        let k = format!("{}:{}", c.kind, c.id.to_lowercase());
        if seen.insert(k) {
            out.push(c.clone());
        }
    }
    out
}

pub fn chips_to_filter(chips: &[Chip]) -> ActivityFilter {
    let mut f = ActivityFilter::default();
    for c in chips {
        match c.kind.as_str() {
            "wbs" => {
                if let Some(ids) = &c.ids {
                    f.wbs_ids.extend(ids.iter().cloned());
                } else {
                    f.wbs_ids.push(c.id.clone());
                }
            }
            "resource" => f.resource_ids.push(c.id.clone()),
            "activity" => f.activity_ids.push(c.id.clone()),
            "name" => {
                if c.location.unwrap_or(false) {
                    f.name_contains_all.push(c.id.clone());
                } else if f.name_contains.is_none() {
                    f.name_contains = Some(c.id.clone());
                }
            }
            "code" => f.code_contains.push(c.id.clone()),
            _ => {}
        }
    }
    f
}

pub fn filter_is_empty(f: &ActivityFilter) -> bool {
    f.wbs_ids.is_empty()
        && f.activity_ids.is_empty()
        && f.resource_ids.is_empty()
        && f.name_contains.is_none()
        && f.name_contains_all.is_empty()
        && f.code_contains.is_empty()
}

pub fn implies_every(message: &str) -> bool {
    let lo = message.to_lowercase();
    has_word(&lo, "every") || has_word(&lo, "each") || has_word(&lo, "all") || has_word(&lo, "any")
}

pub fn coerce_filter(f: &ActivityFilter, message: &str, kind: &str) -> ActivityFilter {
    let every = implies_every(message) || kind == "add_lag_after" || kind == "add_lag_before";
    if every
        && (!f.wbs_ids.is_empty()
            || !f.resource_ids.is_empty()
            || f.name_contains.is_some()
            || !f.name_contains_all.is_empty()
            || !f.code_contains.is_empty())
    {
        let mut out = f.clone();
        out.activity_ids.clear();
        return out;
    }
    f.clone()
}

pub fn filter_activities<'a>(project: &'a Value, f: &ActivityFilter) -> Vec<&'a Value> {
    let all = project
        .get("activities")
        .and_then(|v| v.as_array())
        .map_or(&[][..], Vec::as_slice);
    let mut list: Vec<&Value> = all.iter().collect();

    if !f.wbs_ids.is_empty() {
        let set: HashSet<String> = f.wbs_ids.iter().map(|s| s.to_lowercase()).collect();
        list.retain(|a| {
            a.get("wbs")
                .and_then(|v| v.as_str())
                .is_some_and(|w| set.contains(&w.to_lowercase()))
        });
    }
    if !f.resource_ids.is_empty() {
        list.retain(|a| {
            let req = a.get("req").and_then(|v| v.as_object());
            f.resource_ids.iter().any(|r| {
                req.and_then(|m| m.get(r))
                    .and_then(|v| v.as_f64())
                    .unwrap_or(0.0)
                    > 0.0
            })
        });
    }
    if let Some(nc) = &f.name_contains {
        list.retain(|a| {
            let n = a.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let id = a.get("id").and_then(|v| v.as_str()).unwrap_or("");
            inci(n, nc) || inci(id, nc)
        });
    }
    if !f.name_contains_all.is_empty() {
        list.retain(|a| {
            let n = a.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let id = a.get("id").and_then(|v| v.as_str()).unwrap_or("");
            f.name_contains_all
                .iter()
                .all(|tok| inci(n, tok) || inci(id, tok))
        });
    }
    if !f.code_contains.is_empty() {
        list.retain(|a| {
            let n = a.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let id = a.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let wbs = a.get("wbs").and_then(|v| v.as_str()).unwrap_or("");
            let codes = a
                .get("codes")
                .and_then(|v| v.as_array())
                .map_or(&[][..], Vec::as_slice);
            f.code_contains.iter().any(|c| {
                inci(id, c)
                    || inci(n, c)
                    || inci(wbs, c)
                    || codes
                        .iter()
                        .filter_map(|v| v.as_str())
                        .any(|code| eqi(code, c) || inci(code, c))
            })
        });
    }
    if !f.activity_ids.is_empty() {
        let set: HashSet<String> = f.activity_ids.iter().map(|s| s.to_lowercase()).collect();
        let has_other = !f.wbs_ids.is_empty()
            || !f.resource_ids.is_empty()
            || f.name_contains.is_some()
            || !f.name_contains_all.is_empty()
            || !f.code_contains.is_empty();
        if has_other {
            list.retain(|a| {
                a.get("id")
                    .and_then(|v| v.as_str())
                    .is_some_and(|id| set.contains(&id.to_lowercase()))
            });
        } else {
            list = all
                .iter()
                .filter(|a| {
                    a.get("id")
                        .and_then(|v| v.as_str())
                        .is_some_and(|id| set.contains(&id.to_lowercase()))
                })
                .collect();
        }
    }
    list
}

/// UX-03: duration factor of a productivity drop of `pct`% (`1 / (1 - pct/100)` rounded to 4 decimals).
pub fn productivity_factor(pct: f64) -> f64 {
    if !pct.is_finite() || pct >= 100.0 {
        return 1.0;
    }
    (10000.0 / (1.0 - pct / 100.0)).round() / 10000.0
}

fn days_from(amount: f64, unit: &str) -> f64 {
    if unit.to_lowercase().starts_with("week") {
        amount * 7.0
    } else {
        amount
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DetectedIntent {
    pub kind: String,
    pub value: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pct: Option<f64>,
}

fn parse_f64_unit(toks: &[&str], idx: usize) -> Option<(f64, String, usize)> {
    let t = toks.get(idx)?;
    if let Ok(v) = t.parse::<f64>() {
        if let Some(&u) = toks.get(idx + 1) {
            let ulo = u.to_lowercase();
            if matches!(ulo.as_str(), "day" | "days" | "week" | "weeks") {
                return Some((v, ulo, idx + 2));
            }
        }
        return Some((v, "days".to_string(), idx + 1));
    }
    None
}

/// Parse lag intents (`add 7 days lag after ...`, `lag of 3 days before ...`).
pub fn parse_lag_intent(message: &str) -> Option<DetectedIntent> {
    let lower = message.to_lowercase();
    let toks: Vec<&str> = lower
        .split(|c: char| !c.is_ascii_alphanumeric() && c != '.')
        .filter(|s| !s.is_empty())
        .collect();
    for i in 0..toks.len() {
        // "(add|increase|set|put|insert) N (days|weeks)? (of)? lag (after|before)"
        if matches!(toks[i], "add" | "increase" | "set" | "put" | "insert")
            && let Some((amt, unit, mut nxt)) = parse_f64_unit(&toks, i + 1)
        {
            if toks.get(nxt) == Some(&"of") {
                nxt += 1;
            }
            if toks.get(nxt) == Some(&"lag")
                && let Some(&dir) = toks.get(nxt + 1)
                && (dir == "after" || dir == "before")
            {
                return Some(DetectedIntent {
                    kind: if dir == "after" {
                        "add_lag_after"
                    } else {
                        "add_lag_before"
                    }
                    .to_string(),
                    value: days_from(amt, &unit),
                    source: None,
                    pct: None,
                });
            }
        }
        // "lag (of)? N (days|weeks)? (after|before)"
        if toks[i] == "lag" {
            let mut nxt = i + 1;
            if toks.get(nxt) == Some(&"of") {
                nxt += 1;
            }
            if let Some((amt, unit, after_num)) = parse_f64_unit(&toks, nxt)
                && let Some(&dir) = toks.get(after_num)
                && (dir == "after" || dir == "before")
            {
                return Some(DetectedIntent {
                    kind: if dir == "after" {
                        "add_lag_after"
                    } else {
                        "add_lag_before"
                    }
                    .to_string(),
                    value: days_from(amt, &unit),
                    source: None,
                    pct: None,
                });
            }
        }
        // "N (days|weeks) lag (after|before)" or "N (days|weeks)? (of)? (gap|buffer|wait|waiting) (after|before)"
        if let Ok(amt) = toks[i].parse::<f64>() {
            let mut nxt = i + 1;
            let unit = if let Some(&u) = toks.get(nxt) {
                if matches!(u, "day" | "days" | "week" | "weeks") {
                    nxt += 1;
                    u
                } else {
                    "days"
                }
            } else {
                "days"
            };
            if toks.get(nxt) == Some(&"of") {
                nxt += 1;
            }
            if let Some(&kw) = toks.get(nxt)
                && matches!(kw, "lag" | "gap" | "buffer" | "wait" | "waiting")
            {
                nxt += 1;
                if kw == "waiting" && toks.get(nxt) == Some(&"time") {
                    nxt += 1;
                }
                if let Some(&dir) = toks.get(nxt)
                    && (dir == "after" || dir == "before")
                {
                    return Some(DetectedIntent {
                        kind: if dir == "after" {
                            "add_lag_after"
                        } else {
                            "add_lag_before"
                        }
                        .to_string(),
                        value: days_from(amt, unit),
                        source: None,
                        pct: None,
                    });
                }
            }
        }
    }
    None
}

fn find_first_pct(lower: &str) -> Option<f64> {
    let bytes = lower.as_bytes();
    for i in 0..bytes.len() {
        if bytes[i] == b'%' {
            let mut end = i;
            while end > 0 && bytes[end - 1].is_ascii_whitespace() {
                end -= 1;
            }
            let mut start = end;
            while start > 0 && (bytes[start - 1].is_ascii_digit() || bytes[start - 1] == b'.') {
                start -= 1;
            }
            if start < end
                && let Ok(v) = lower[start..end].parse::<f64>()
            {
                return Some(v);
            }
        }
    }
    None
}

/// Parse duration intents (productivity drop, %, halve/double, multiply, +/- days, set).
pub fn parse_duration_intent(message: &str) -> Option<DetectedIntent> {
    let lower = message.to_lowercase();
    if has_word(&lower, "productivity")
        && (has_word(&lower, "down")
            || has_word(&lower, "drop")
            || has_word(&lower, "drops")
            || has_word(&lower, "falls")
            || has_word(&lower, "decreases")
            || has_word(&lower, "reduced"))
        && let Some(pct) = find_first_pct(&lower)
        && pct < 100.0
    {
        return Some(DetectedIntent {
            kind: "multiply_duration".to_string(),
            value: productivity_factor(pct),
            source: Some("productivity_down".to_string()),
            pct: Some(pct),
        });
    }

    if let Some(pct) = find_first_pct(&lower) {
        if [
            "reduce",
            "decrease",
            "shorten",
            "cut",
            "compress",
            "crash",
            "accelerate",
        ]
        .iter()
        .any(|w| has_word(&lower, w))
        {
            return Some(DetectedIntent {
                kind: "multiply_duration".to_string(),
                value: (1.0 - pct / 100.0).max(0.0),
                source: None,
                pct: None,
            });
        }
        if (has_word(&lower, "add") || has_word(&lower, "increase") || has_word(&lower, "raise"))
            && has_word(&lower, "duration")
        {
            return Some(DetectedIntent {
                kind: "multiply_duration".to_string(),
                value: 1.0 + pct / 100.0,
                source: None,
                pct: None,
            });
        }
    }

    if (has_word(&lower, "halve") || has_word(&lower, "half")) && has_word(&lower, "duration") {
        return Some(DetectedIntent {
            kind: "multiply_duration".to_string(),
            value: 0.5,
            source: None,
            pct: None,
        });
    }
    if has_word(&lower, "double") && has_word(&lower, "duration") {
        return Some(DetectedIntent {
            kind: "multiply_duration".to_string(),
            value: 2.0,
            source: None,
            pct: None,
        });
    }

    let toks: Vec<&str> = lower
        .split(|c: char| !c.is_ascii_alphanumeric() && c != '.')
        .filter(|s| !s.is_empty())
        .collect();
    for i in 0..toks.len() {
        if matches!(toks[i], "multiply" | "scale") && has_word(&lower, "duration") {
            for t in &toks[i + 1..] {
                if let Ok(v) = t.parse::<f64>() {
                    return Some(DetectedIntent {
                        kind: "multiply_duration".to_string(),
                        value: v,
                        source: None,
                        pct: None,
                    });
                }
            }
        }
        if matches!(toks[i], "subtract" | "remove" | "cut")
            && has_word(&lower, "duration")
            && let Some((amt, unit, _)) = parse_f64_unit(&toks, i + 1)
            && unit.starts_with("day")
        {
            return Some(DetectedIntent {
                kind: "add_duration_days".to_string(),
                value: -amt,
                source: None,
                pct: None,
            });
        }
        if matches!(
            toks[i],
            "reduce" | "decrease" | "shorten" | "compress" | "crash"
        ) && has_word(&lower, "duration")
        {
            for j in i + 1..toks.len() {
                if toks[j] == "by"
                    && let Some((amt, unit, _)) = parse_f64_unit(&toks, j + 1)
                    && unit.starts_with("day")
                {
                    return Some(DetectedIntent {
                        kind: "add_duration_days".to_string(),
                        value: -amt,
                        source: None,
                        pct: None,
                    });
                }
            }
        }
        if matches!(toks[i], "add" | "increase")
            && has_word(&lower, "duration")
            && let Some((amt, unit, _)) = parse_f64_unit(&toks, i + 1)
            && unit.starts_with("day")
        {
            return Some(DetectedIntent {
                kind: "add_duration_days".to_string(),
                value: amt,
                source: None,
                pct: None,
            });
        }
        if toks[i] == "set" && has_word(&lower, "duration") {
            for j in i + 1..toks.len() {
                if toks[j] == "to"
                    && let Ok(v) = toks.get(j + 1).copied().unwrap_or("").parse::<f64>()
                {
                    return Some(DetectedIntent {
                        kind: "set_duration".to_string(),
                        value: v,
                        source: None,
                        pct: None,
                    });
                }
            }
        }
    }

    parse_plain_duration(&lower, &toks)
}

fn is_day_or_week(u: &str) -> bool {
    matches!(u, "day" | "days" | "week" | "weeks")
}

fn parse_f64_req_unit(toks: &[&str], idx: usize) -> Option<(f64, String, usize)> {
    let v = toks.get(idx)?.parse::<f64>().ok()?;
    let &u = toks.get(idx + 1)?;
    if is_day_or_week(u) {
        Some((v, u.to_string(), idx + 2))
    } else {
        None
    }
}

fn find_pct_with_following_words(lower: &str) -> Vec<(f64, String, String)> {
    let bytes = lower.as_bytes();
    let mut out = Vec::new();
    for i in 0..bytes.len() {
        if bytes[i] == b'%' {
            let mut end = i;
            while end > 0 && bytes[end - 1].is_ascii_whitespace() {
                end -= 1;
            }
            let mut start = end;
            while start > 0 && (bytes[start - 1].is_ascii_digit() || bytes[start - 1] == b'.') {
                start -= 1;
            }
            if start < end
                && let Ok(v) = lower[start..end].parse::<f64>()
            {
                let rest = &lower[i + 1..];
                let mut words = rest
                    .split(|c: char| !c.is_ascii_alphanumeric())
                    .filter(|s| !s.is_empty());
                let w1 = words.next().unwrap_or("").to_string();
                let w2 = words.next().unwrap_or("").to_string();
                out.push((v, w1, w2));
            }
        }
    }
    out
}

fn find_by_pct_after(lower: &str, verb_end_byte: usize) -> Option<f64> {
    let rest = lower.get(verb_end_byte..)?;
    let bytes = rest.as_bytes();
    let mut i = 0;
    while i + 2 < bytes.len() {
        if bytes[i..].starts_with(b"by")
            && (i == 0 || !bytes[i - 1].is_ascii_alphanumeric())
            && !bytes[i + 2].is_ascii_alphanumeric()
        {
            let mut k = i + 2;
            while k < bytes.len() && bytes[k].is_ascii_whitespace() {
                k += 1;
            }
            let start = k;
            while k < bytes.len() && (bytes[k].is_ascii_digit() || bytes[k] == b'.') {
                k += 1;
            }
            if k > start {
                let mut p = k;
                while p < bytes.len() && bytes[p].is_ascii_whitespace() {
                    p += 1;
                }
                if p < bytes.len()
                    && bytes[p] == b'%'
                    && let Ok(v) = rest[start..k].parse::<f64>()
                {
                    return Some(v);
                }
            }
        }
        i += 1;
    }
    None
}

fn word_pos(lower: &str, word: &str) -> Option<usize> {
    let b = lower.as_bytes();
    let w = word.as_bytes();
    if b.len() < w.len() {
        return None;
    }
    for i in 0..=b.len() - w.len() {
        if &b[i..i + w.len()] == w {
            let before_ok = i == 0 || !(b[i - 1].is_ascii_alphanumeric() || b[i - 1] == b'_');
            let after_ok = i + w.len() == b.len()
                || !(b[i + w.len()].is_ascii_alphanumeric() || b[i + w.len()] == b'_');
            if before_ok && after_ok {
                return Some(i + w.len());
            }
        }
    }
    None
}

fn parse_plain_duration(lower: &str, toks: &[&str]) -> Option<DetectedIntent> {
    // 1. LONGER:
    // - (extend|lengthen|prolong|stretch) X by N (day|days|week|weeks)
    // - N (day|days|week|weeks) (longer|more)
    // - N (more|extra|additional) (day|days|week|weeks)
    // - add N (day|days|week|weeks) to (?! (the)? (lag|start|finish))
    for i in 0..toks.len() {
        if matches!(toks[i], "extend" | "lengthen" | "prolong" | "stretch") {
            for j in i + 1..toks.len() {
                if toks[j] == "by"
                    && let Some((amt, unit, _)) = parse_f64_req_unit(toks, j + 1)
                {
                    return Some(DetectedIntent {
                        kind: "add_duration_days".to_string(),
                        value: days_from(amt, &unit),
                        source: None,
                        pct: None,
                    });
                }
            }
        }
        if let Ok(amt) = toks[i].parse::<f64>() {
            if let Some(&u) = toks.get(i + 1)
                && is_day_or_week(u)
                && let Some(&nxt) = toks.get(i + 2)
                && matches!(nxt, "longer" | "more")
            {
                return Some(DetectedIntent {
                    kind: "add_duration_days".to_string(),
                    value: days_from(amt, u),
                    source: None,
                    pct: None,
                });
            }
            if let Some(&mod_w) = toks.get(i + 1)
                && matches!(mod_w, "more" | "extra" | "additional")
                && let Some(&u) = toks.get(i + 2)
                && is_day_or_week(u)
            {
                return Some(DetectedIntent {
                    kind: "add_duration_days".to_string(),
                    value: days_from(amt, u),
                    source: None,
                    pct: None,
                });
            }
        }
        if toks[i] == "add"
            && let Some((amt, unit, nxt)) = parse_f64_req_unit(toks, i + 1)
            && toks.get(nxt) == Some(&"to")
        {
            let mut after_to = nxt + 1;
            if toks.get(after_to) == Some(&"the") {
                after_to += 1;
            }
            let blocked = matches!(
                toks.get(after_to).copied(),
                Some("lag" | "start" | "finish")
            );
            if !blocked {
                return Some(DetectedIntent {
                    kind: "add_duration_days".to_string(),
                    value: days_from(amt, &unit),
                    source: None,
                    pct: None,
                });
            }
        }
    }

    // 2. SHORTER:
    // - (reduce|decrease|shorten|cut|compress|crash|accelerate|expedite|speed up|pull in) X by N (day|days|week|weeks)
    // - (cut|take|knock|shave) N (day|days|week|weeks) off
    // - N (day|days|week|weeks) (shorter|less|fewer|quicker|faster|earlier)
    for i in 0..toks.len() {
        let is_short_verb = matches!(
            toks[i],
            "reduce"
                | "decrease"
                | "shorten"
                | "cut"
                | "compress"
                | "crash"
                | "accelerate"
                | "expedite"
        ) || (toks[i] == "speed" && toks.get(i + 1) == Some(&"up"))
            || (toks[i] == "pull" && toks.get(i + 1) == Some(&"in"));
        if is_short_verb {
            let start_j = if matches!(toks[i], "speed" | "pull") {
                i + 2
            } else {
                i + 1
            };
            for j in start_j..toks.len() {
                if toks[j] == "by"
                    && let Some((amt, unit, _)) = parse_f64_req_unit(toks, j + 1)
                {
                    return Some(DetectedIntent {
                        kind: "add_duration_days".to_string(),
                        value: -days_from(amt, &unit),
                        source: None,
                        pct: None,
                    });
                }
            }
        }
        if matches!(toks[i], "cut" | "take" | "knock" | "shave")
            && let Some((amt, unit, nxt)) = parse_f64_req_unit(toks, i + 1)
            && toks.get(nxt) == Some(&"off")
        {
            return Some(DetectedIntent {
                kind: "add_duration_days".to_string(),
                value: -days_from(amt, &unit),
                source: None,
                pct: None,
            });
        }
        if let Ok(amt) = toks[i].parse::<f64>()
            && let Some(&u) = toks.get(i + 1)
            && is_day_or_week(u)
            && let Some(&nxt) = toks.get(i + 2)
            && matches!(
                nxt,
                "shorter" | "less" | "fewer" | "quicker" | "faster" | "earlier"
            )
        {
            return Some(DetectedIntent {
                kind: "add_duration_days".to_string(),
                value: -days_from(amt, u),
                source: None,
                pct: None,
            });
        }
    }

    // 3. PCT_UP:
    // - (extend|lengthen|prolong|stretch|increase) X by N%
    // - N% (longer|slower|more time)
    for verb in ["extend", "lengthen", "prolong", "stretch", "increase"] {
        if let Some(pos) = word_pos(lower, verb)
            && let Some(pct) = find_by_pct_after(lower, pos)
        {
            return Some(DetectedIntent {
                kind: "multiply_duration".to_string(),
                value: 1.0 + pct / 100.0,
                source: None,
                pct: None,
            });
        }
    }
    let pct_hits = find_pct_with_following_words(lower);
    for (pct, w1, w2) in &pct_hits {
        if matches!(w1.as_str(), "longer" | "slower") || (w1 == "more" && w2 == "time") {
            return Some(DetectedIntent {
                kind: "multiply_duration".to_string(),
                value: 1.0 + pct / 100.0,
                source: None,
                pct: None,
            });
        }
    }

    // 4. PCT_DOWN:
    // - (speed up|expedite) X by N%
    // - N% (shorter|faster|quicker|less time)
    if let Some(pos) = lower.find("speed up").map(|i| i + "speed up".len())
        && let Some(pct) = find_by_pct_after(lower, pos)
    {
        return Some(DetectedIntent {
            kind: "multiply_duration".to_string(),
            value: (1.0 - pct / 100.0).max(0.0),
            source: None,
            pct: None,
        });
    }
    if let Some(pos) = word_pos(lower, "expedite")
        && let Some(pct) = find_by_pct_after(lower, pos)
    {
        return Some(DetectedIntent {
            kind: "multiply_duration".to_string(),
            value: (1.0 - pct / 100.0).max(0.0),
            source: None,
            pct: None,
        });
    }
    for (pct, w1, w2) in &pct_hits {
        if matches!(w1.as_str(), "shorter" | "faster" | "quicker") || (w1 == "less" && w2 == "time")
        {
            return Some(DetectedIntent {
                kind: "multiply_duration".to_string(),
                value: (1.0 - pct / 100.0).max(0.0),
                source: None,
                pct: None,
            });
        }
    }

    // 5. twice / half as long
    if lower.contains("twice as long") {
        return Some(DetectedIntent {
            kind: "multiply_duration".to_string(),
            value: 2.0,
            source: None,
            pct: None,
        });
    }
    if lower.contains("half as long") {
        return Some(DetectedIntent {
            kind: "multiply_duration".to_string(),
            value: 0.5,
            source: None,
            pct: None,
        });
    }

    // 6. SET_TO:
    // - (set|change) (the)? duration of X to N
    // - (should|will|must|to|make \S+|let \S+) (only)? (take|last) N (working)? days?
    // - (change|set|make) X (duration)? (to|into) N (working)? days? [.!]?$
    for i in 0..toks.len() {
        if matches!(toks[i], "set" | "change") {
            let mut d = i + 1;
            if toks.get(d) == Some(&"the") {
                d += 1;
            }
            if toks.get(d) == Some(&"duration") && toks.get(d + 1) == Some(&"of") {
                for j in d + 2..toks.len() {
                    if toks[j] == "to"
                        && let Some(&nv) = toks.get(j + 1)
                        && let Ok(v) = nv.parse::<f64>()
                    {
                        return Some(DetectedIntent {
                            kind: "set_duration".to_string(),
                            value: v,
                            source: None,
                            pct: None,
                        });
                    }
                }
            }
        }
        if matches!(toks[i], "take" | "last") {
            let prev_ok = i > 0
                && (matches!(toks[i - 1], "should" | "will" | "must" | "to")
                    || (toks[i - 1] == "only"
                        && i > 1
                        && matches!(toks[i - 2], "should" | "will" | "must" | "to"))
                    || (i >= 2 && matches!(toks[i - 2], "make" | "let"))
                    || (toks[i - 1] == "only" && i >= 3 && matches!(toks[i - 3], "make" | "let")));
            if prev_ok
                && let Some(&nv) = toks.get(i + 1)
                && let Ok(v) = nv.parse::<f64>()
            {
                let mut u_idx = i + 2;
                if toks.get(u_idx) == Some(&"working") {
                    u_idx += 1;
                }
                if matches!(toks.get(u_idx).copied(), Some("day" | "days")) {
                    return Some(DetectedIntent {
                        kind: "set_duration".to_string(),
                        value: v,
                        source: None,
                        pct: None,
                    });
                }
            }
        }
        if matches!(toks[i], "change" | "set" | "make") {
            for j in i + 1..toks.len() {
                if matches!(toks[j], "to" | "into")
                    && let Some(&nv) = toks.get(j + 1)
                    && let Ok(v) = nv.parse::<f64>()
                {
                    let mut u_idx = j + 2;
                    if toks.get(u_idx) == Some(&"working") {
                        u_idx += 1;
                    }
                    if matches!(toks.get(u_idx).copied(), Some("day" | "days"))
                        && u_idx + 1 == toks.len()
                    {
                        return Some(DetectedIntent {
                            kind: "set_duration".to_string(),
                            value: v,
                            source: None,
                            pct: None,
                        });
                    }
                }
            }
        }
    }

    None
}

/// Parse delay intent in days (`delay X by 5 days`, `weather downtime of 2 weeks`).
pub fn parse_delay_intent(message: &str) -> Option<f64> {
    let lower = message.to_lowercase();
    let toks: Vec<&str> = lower
        .split(|c: char| !c.is_ascii_alphanumeric() && c != '.')
        .filter(|s| !s.is_empty())
        .collect();
    for i in 0..toks.len() {
        if toks[i] == "delay" {
            for j in i + 1..toks.len() {
                if toks[j] == "by"
                    && let Some((amt, unit, _)) = parse_f64_req_unit(&toks, j + 1)
                {
                    return Some(days_from(amt, &unit));
                }
            }
        }
        if matches!(toks[i], "push" | "force") {
            let mut k = i + 1;
            if toks[i] == "push" && toks.get(k) == Some(&"out") {
                k += 1;
            }
            if toks.get(k) == Some(&"the") {
                k += 1;
            }
            if matches!(toks.get(k).copied(), Some("start" | "finish")) {
                for j in k + 1..toks.len() {
                    if let Some((amt, unit, _)) = parse_f64_req_unit(&toks, j) {
                        return Some(days_from(amt, &unit));
                    }
                }
            }
        }
        if matches!(
            toks[i],
            "push" | "move" | "shift" | "slip" | "postpone" | "defer" | "hold"
        ) {
            for j in i + 1..toks.len() {
                if (toks[j] == "by" || toks[j] == "for")
                    && let Some((amt, unit, _)) = parse_f64_req_unit(&toks, j + 1)
                {
                    return Some(days_from(amt, &unit));
                }
            }
        }
        if matches!(toks[i], "add" | "insert")
            && let Some((amt, unit, mut nxt)) = parse_f64_req_unit(&toks, i + 1)
        {
            if toks.get(nxt) == Some(&"of") {
                nxt += 1;
            }
            if toks.get(nxt) == Some(&"weather") {
                nxt += 1;
            }
            if matches!(toks.get(nxt).copied(), Some("downtime" | "delay")) {
                return Some(days_from(amt, &unit));
            }
        }
    }
    if lower.contains("weather") || lower.contains("downtime") {
        for i in 0..toks.len() {
            if let Ok(amt) = toks[i].parse::<f64>()
                && let Some(&u) = toks.get(i + 1)
                && matches!(u, "day" | "days" | "week" | "weeks")
            {
                return Some(days_from(amt, u));
            }
        }
        if lower.contains("downtime")
            || (lower.contains("weather")
                && (has_word(&lower, "delay")
                    || has_word(&lower, "hold")
                    || has_word(&lower, "stoppage")))
        {
            return Some(5.0);
        }
    }
    None
}

/// Detect lag -> duration -> delay -> unknown.
pub fn detect_intent(message: &str) -> DetectedIntent {
    if let Some(lag) = parse_lag_intent(message) {
        return lag;
    }
    if let Some(dur) = parse_duration_intent(message) {
        return dur;
    }
    if let Some(delay) = parse_delay_intent(message) {
        return DetectedIntent {
            kind: "delay_start".to_string(),
            value: delay,
            source: None,
            pct: None,
        };
    }
    DetectedIntent {
        kind: "unknown".to_string(),
        value: 0.0,
        source: None,
        pct: None,
    }
}

/// Build edits for `targets` and `op` (mirrors `buildEdits(project, targets, op)`).
pub fn build_edits(project: &Value, targets: &[&Value], op: &Value) -> Vec<Value> {
    let kind = op.get("kind").and_then(|v| v.as_str()).unwrap_or("");
    let val = op.get("value").and_then(|v| v.as_f64()).unwrap_or(0.0);
    let acts = project
        .get("activities")
        .and_then(|v| v.as_array())
        .map_or(&[][..], Vec::as_slice);
    let mut edits = Vec::new();

    if matches!(
        kind,
        "multiply_duration" | "add_duration_days" | "set_duration"
    ) {
        for a in targets {
            let before = a.get("dur").and_then(|v| v.as_f64()).unwrap_or(0.0);
            if before <= 0.0 && kind == "multiply_duration" {
                continue;
            }
            let after_f = match kind {
                "multiply_duration" => (before * val).round().max(0.0),
                "add_duration_days" => (before + val).round().max(0.0),
                _ => val.round().max(0.0),
            };
            if (after_f - before).abs() < 1e-9 {
                continue;
            }
            edits.push(json!({
                "activityId": a.get("id").and_then(|v| v.as_str()).unwrap_or(""),
                "activityName": a.get("name").and_then(|v| v.as_str()).unwrap_or(""),
                "field": "duration",
                "before": before as i64,
                "after": after_f as i64,
            }));
        }
        return edits;
    }

    if kind == "add_lag_after" {
        for a in targets {
            let aid = a.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let aname = a.get("name").and_then(|v| v.as_str()).unwrap_or("");
            for succ in acts {
                for link in succ
                    .get("preds")
                    .and_then(|v| v.as_array())
                    .map_or(&[][..], Vec::as_slice)
                {
                    if link.get("id").and_then(|v| v.as_str()) != Some(aid) {
                        continue;
                    }
                    let before = link.get("lag").and_then(|v| v.as_f64()).unwrap_or(0.0);
                    let after = (before + val).round();
                    if (before - after).abs() < 1e-9 {
                        continue;
                    }
                    edits.push(json!({
                        "activityId": aid,
                        "activityName": aname,
                        "field": "lag_after",
                        "before": before as i64,
                        "after": after as i64,
                        "relatedId": succ.get("id").and_then(|v| v.as_str()).unwrap_or(""),
                        "relatedName": succ.get("name").and_then(|v| v.as_str()).unwrap_or(""),
                    }));
                }
            }
        }
        return edits;
    }

    if kind == "add_lag_before" || kind == "delay_start" {
        for a in targets {
            let aid = a.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let aname = a.get("name").and_then(|v| v.as_str()).unwrap_or("");
            for link in a
                .get("preds")
                .and_then(|v| v.as_array())
                .map_or(&[][..], Vec::as_slice)
            {
                let lid = link.get("id").and_then(|v| v.as_str()).unwrap_or("");
                let before = link.get("lag").and_then(|v| v.as_f64()).unwrap_or(0.0);
                let after = (before + val).round();
                if (before - after).abs() < 1e-9 {
                    continue;
                }
                let pred_name = acts
                    .iter()
                    .find(|x| x.get("id").and_then(|v| v.as_str()) == Some(lid))
                    .and_then(|x| x.get("name"))
                    .and_then(|v| v.as_str())
                    .unwrap_or(lid);
                edits.push(json!({
                    "activityId": aid,
                    "activityName": aname,
                    "field": "lag_before",
                    "before": before as i64,
                    "after": after as i64,
                    "relatedId": lid,
                    "relatedName": pred_name,
                }));
            }
        }
        if kind == "delay_start" && val.round() as i64 != 0 {
            for a in targets {
                let has_preds = a
                    .get("preds")
                    .and_then(|v| v.as_array())
                    .is_some_and(|p| !p.is_empty());
                if has_preds || a.get("actStart").is_some_and(|v| !v.is_null()) {
                    continue;
                }
                let aid = a.get("id").and_then(|v| v.as_str()).unwrap_or("");
                let aname = a.get("name").and_then(|v| v.as_str()).unwrap_or("");
                let cstr_opt = a.get("cstr").filter(|v| v.is_object());
                let start_cstr = cstr_opt.filter(|c| {
                    matches!(
                        c.get("type").and_then(|v| v.as_str()),
                        Some("SNET" | "SO" | "MSO")
                    )
                });
                if cstr_opt.is_some() && start_cstr.is_none() {
                    continue;
                }
                let (new_cstr, before_lbl, after_lbl) = if let Some(c) = start_cstr {
                    let ct = c.get("type").and_then(|v| v.as_str()).unwrap_or("SNET");
                    let cd = c.get("day").and_then(|v| v.as_i64()).unwrap_or(0);
                    let nd = cd + val.round() as i64;
                    (
                        json!({"type": ct, "day": nd}),
                        format!("{ct} day {cd}"),
                        format!("{ct} day {nd}"),
                    )
                } else {
                    let nd = val.round() as i64;
                    (
                        json!({"type": "SNET", "day": nd}),
                        "none".to_string(),
                        format!("SNET day {nd}"),
                    )
                };
                edits.push(json!({
                    "activityId": aid,
                    "activityName": aname,
                    "field": "constraint",
                    "before": before_lbl,
                    "after": after_lbl,
                    "cstr": new_cstr,
                    "raw": true,
                }));
            }
        }
        return edits;
    }

    if kind == "set_resource" {
        let rid = op.get("resourceId").and_then(|v| v.as_str()).unwrap_or("");
        let rname = op
            .get("resourceName")
            .and_then(|v| v.as_str())
            .unwrap_or(rid);
        for a in targets {
            let dur = a.get("dur").and_then(|v| v.as_f64()).unwrap_or(0.0);
            if dur <= 0.0 && val > 0.0 {
                continue;
            }
            let before = a
                .get("req")
                .and_then(|r| r.get(rid))
                .and_then(|v| v.as_f64())
                .unwrap_or(0.0);
            if (before - val).abs() < 1e-9 {
                continue;
            }
            edits.push(json!({
                "activityId": a.get("id").and_then(|v| v.as_str()).unwrap_or(""),
                "activityName": a.get("name").and_then(|v| v.as_str()).unwrap_or(""),
                "field": "resource",
                "before": before as i64,
                "after": val as i64,
                "relatedId": rid,
                "relatedName": rname,
            }));
        }
    }
    edits
}

/// Purely apply edits onto a cloned project JSON (mirrors `applyEdits(project, edits)`).
pub fn apply_edits(project: &Value, edits: &[Value]) -> Result<Value, String> {
    let mut out = project.clone();
    let acts = out
        .get_mut("activities")
        .and_then(|v| v.as_array_mut())
        .ok_or_else(|| "project.activities must be an array".to_string())?;
    let mut idx_by_id: HashMap<String, usize> = HashMap::new();
    for (i, a) in acts.iter().enumerate() {
        if let Some(id) = a.get("id").and_then(|v| v.as_str()) {
            idx_by_id.insert(id.to_string(), i);
        }
    }
    for e in edits {
        let aid = e.get("activityId").and_then(|v| v.as_str()).unwrap_or("");
        let Some(&idx) = idx_by_id.get(aid) else {
            continue;
        };
        let field = e.get("field").and_then(|v| v.as_str()).unwrap_or("");
        match field {
            "duration" => {
                if let Some(after) = e.get("after")
                    && let Some(obj) = acts[idx].as_object_mut()
                {
                    obj.insert("dur".to_string(), after.clone());
                }
            }
            "lag_after" => {
                let rid = e.get("relatedId").and_then(|v| v.as_str()).unwrap_or("");
                if let Some(&s_idx) = idx_by_id.get(rid)
                    && let Some(preds) = acts[s_idx].get_mut("preds").and_then(|v| v.as_array_mut())
                {
                    for p in preds {
                        if p.get("id").and_then(|v| v.as_str()) == Some(aid) {
                            if let (Some(obj), Some(after)) = (p.as_object_mut(), e.get("after")) {
                                obj.insert("lag".to_string(), after.clone());
                            }
                            break;
                        }
                    }
                }
            }
            "lag_before" => {
                let rid = e.get("relatedId").and_then(|v| v.as_str()).unwrap_or("");
                if let Some(preds) = acts[idx].get_mut("preds").and_then(|v| v.as_array_mut()) {
                    for p in preds {
                        if p.get("id").and_then(|v| v.as_str()) == Some(rid) {
                            if let (Some(obj), Some(after)) = (p.as_object_mut(), e.get("after")) {
                                obj.insert("lag".to_string(), after.clone());
                            }
                            break;
                        }
                    }
                }
            }
            "constraint" => {
                if let Some(obj) = acts[idx].as_object_mut() {
                    if let Some(c) = e.get("cstr").filter(|v| !v.is_null()) {
                        obj.insert("cstr".to_string(), c.clone());
                    } else {
                        obj.remove("cstr");
                        obj.remove("cstr2");
                    }
                }
            }
            "resource" => {
                let rid = e.get("relatedId").and_then(|v| v.as_str()).unwrap_or("");
                let after = e.get("after").and_then(|v| v.as_f64()).unwrap_or(0.0);
                if let Some(obj) = acts[idx].as_object_mut() {
                    let req = obj.entry("req").or_insert_with(|| json!({}));
                    if let Some(rmap) = req.as_object_mut() {
                        if after > 0.0 {
                            rmap.insert(
                                rid.to_string(),
                                e.get("after").cloned().unwrap_or(json!(after)),
                            );
                        } else {
                            rmap.remove(rid);
                        }
                    }
                }
            }
            _ => {}
        }
    }
    Ok(out)
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct HashPillPart {
    #[serde(rename = "type")]
    pub kind: String,
    pub value: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub len: Option<usize>,
}

/// Split text into plain / `#pill` segments (mirrors `splitHashPills(text)`).
pub fn split_hash_pills(text: &str) -> Vec<HashPillPart> {
    let mut parts = Vec::new();
    let bytes = text.as_bytes();
    let mut i = 0;
    let mut last = 0;
    while i < bytes.len() {
        if bytes[i] == b'#' {
            let start = i;
            if let Some((end, label)) = match_hash_pill(text, start) {
                if start > last {
                    parts.push(HashPillPart {
                        kind: "text".to_string(),
                        value: text[last..start].to_string(),
                        len: None,
                    });
                }
                parts.push(HashPillPart {
                    kind: "pill".to_string(),
                    value: format!("#{label}"),
                    len: Some(text[start..end].chars().count()),
                });
                last = end;
                i = end;
                continue;
            }
        }
        i += 1;
    }
    if last < text.len() {
        parts.push(HashPillPart {
            kind: "text".to_string(),
            value: text[last..].to_string(),
            len: None,
        });
    }
    parts
}

fn match_hash_pill(text: &str, start: usize) -> Option<(usize, String)> {
    let rest = &text[start + 1..];
    if let Some(after_q) = rest.strip_prefix('"')
        && let Some(close) = after_q.find('"')
        && close > 0
    {
        return Some((start + 1 + 1 + close + 1, after_q[..close].to_string()));
    }
    if let Some(after_q) = rest.strip_prefix('\'')
        && let Some(close) = after_q.find('\'')
        && close > 0
    {
        return Some((start + 1 + 1 + close + 1, after_q[..close].to_string()));
    }
    let first = rest.as_bytes().first().copied()?;
    if !first.is_ascii_alphanumeric() {
        return None;
    }
    // Check ZWSP-terminated multi-word pill
    if let Some(zwsp) = rest.find('\u{200B}') {
        let cand = &rest[..zwsp];
        if !cand.is_empty()
            && cand.bytes().all(|b| {
                b.is_ascii_alphanumeric() || matches!(b, b' ' | b'&' | b'.' | b'/' | b'_' | b'-')
            })
        {
            return Some((start + 1 + zwsp + '\u{200B}'.len_utf8(), cand.to_string()));
        }
    }
    // Plain token: dot belongs only if followed by [\w&/-]
    let rb = rest.as_bytes();
    let mut len = 1;
    while len < rb.len() {
        let b = rb[len];
        if b.is_ascii_alphanumeric()
            || matches!(b, b'_' | b'&' | b'/' | b'-')
            || (b == b'.'
                && rb.get(len + 1).is_some_and(|nb| {
                    nb.is_ascii_alphanumeric() || matches!(nb, b'_' | b'&' | b'/' | b'-')
                }))
        {
            len += 1;
        } else {
            break;
        }
    }
    Some((start + 1 + len, rest[..len].to_string()))
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct CriticalPathComparison {
    #[serde(rename = "baselineCount")]
    pub baseline_count: usize,
    #[serde(rename = "currentCount")]
    pub current_count: usize,
    pub gained: Vec<String>,
    pub lost: Vec<String>,
    pub kept: Vec<String>,
    pub text: String,
}

/// Compare baseline critical IDs against current critical IDs (`compareCriticalPath`).
pub fn compare_critical_path(
    baseline_ids: &[String],
    current_ids: &[String],
) -> CriticalPathComparison {
    let base: HashSet<String> = baseline_ids.iter().cloned().collect();
    let cur: HashSet<String> = current_ids.iter().cloned().collect();
    let mut gained: Vec<String> = cur
        .iter()
        .filter(|id| !base.contains(*id))
        .cloned()
        .collect();
    let mut lost: Vec<String> = base
        .iter()
        .filter(|id| !cur.contains(*id))
        .cloned()
        .collect();
    let mut kept: Vec<String> = cur
        .iter()
        .filter(|id| base.contains(*id))
        .cloned()
        .collect();
    gained.sort();
    lost.sort();
    kept.sort();

    let mut lines = vec![
        format!(
            "Critical path comparison (sample): baseline {} critical → current {} critical.",
            base.len(),
            cur.len()
        ),
        if !gained.is_empty() {
            format!("Gained TF=0: {}", gained.join(", "))
        } else {
            "Gained TF=0: (none)".to_string()
        },
        if !lost.is_empty() {
            format!("Lost TF=0: {}", lost.join(", "))
        } else {
            "Lost TF=0: (none)".to_string()
        },
    ];
    if !kept.is_empty() {
        let shown: Vec<&str> = kept.iter().take(12).map(String::as_str).collect();
        let extra = if kept.len() > 12 {
            format!(" (+{})", kept.len() - 12)
        } else {
            String::new()
        };
        lines.push(format!("Still critical: {}{extra}", shown.join(", ")));
    }
    CriticalPathComparison {
        baseline_count: base.len(),
        current_count: cur.len(),
        gained,
        lost,
        kept,
        text: lines.join("\n"),
    }
}

/// Walk predecessor chain by latest finish (`drivingPath(project, targetId, schedule)`).
pub fn driving_path(project: &Value, target_id: &str, schedule: Option<&Value>) -> Vec<String> {
    let acts = project
        .get("activities")
        .and_then(|v| v.as_array())
        .map_or(&[][..], Vec::as_slice);
    let by_id: HashMap<&str, &Value> = acts
        .iter()
        .filter_map(|a| a.get("id").and_then(|v| v.as_str()).map(|id| (id, a)))
        .collect();
    let f_map = schedule
        .and_then(|s| s.get("F"))
        .and_then(|v| v.as_object());

    let mut cur = match by_id.get(target_id).copied() {
        Some(a) => a,
        None => return vec![],
    };
    let mut seen: HashSet<&str> = HashSet::new();
    let mut path: Vec<String> = Vec::new();
    while let Some(cid) = cur.get("id").and_then(|v| v.as_str()) {
        if !seen.insert(cid) {
            break;
        }
        path.push(cid.to_string());
        let mut preds: Vec<(&Value, f64)> = cur
            .get("preds")
            .and_then(|v| v.as_array())
            .map_or(&[][..], Vec::as_slice)
            .iter()
            .filter_map(|l| {
                let lid = l.get("id").and_then(|v| v.as_str())?;
                let act = by_id.get(lid).copied()?;
                let fin = f_map
                    .and_then(|m| m.get(lid))
                    .and_then(|v| v.as_f64())
                    .unwrap_or(-1.0);
                Some((act, fin))
            })
            .collect();
        if preds.is_empty() {
            break;
        }
        preds.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
        cur = preds[0].0;
    }
    path
}

/// Generate the next available activity ID (mirrors `nextActivityId(project)`).
pub fn next_activity_id(project: &Value) -> String {
    let acts = project
        .get("activities")
        .and_then(|v| v.as_array())
        .map_or(&[][..], Vec::as_slice);
    let mut max_n = acts.len() as u64;
    let mut used: HashSet<String> = HashSet::new();
    for a in acts {
        if let Some(id) = a.get("id").and_then(|v| v.as_str()) {
            used.insert(id.to_uppercase());
            if let Some(rest) = id.strip_prefix('A').or_else(|| id.strip_prefix('a'))
                && !rest.is_empty()
                && rest.bytes().all(|b| b.is_ascii_digit())
                && let Ok(n) = rest.parse::<u64>()
                && n > max_n
            {
                max_n = n;
            }
        }
    }
    let mut cand = max_n + 1;
    loop {
        let id = format!("A{cand}");
        if !used.contains(&id) {
            return id;
        }
        cand += 1;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn mentions_intents_edits_and_pills() {
        assert_eq!(
            extract_mentions(r#"Add 7 days lag after #"Concrete repair" on #S1-2"#),
            vec!["Concrete repair", "S1-2"]
        );

        let loc = parse_location_constraint("Excavation in Building 2").unwrap();
        assert_eq!(loc.token, "zone b");
        assert_eq!(loc.zone, "B");

        assert_eq!(productivity_factor(20.0), 1.25);

        let i1 = detect_intent("Add 7 days lag after every #Piling");
        assert_eq!(i1.kind, "add_lag_after");
        assert_eq!(i1.value, 7.0);

        let i2 = detect_intent("Productivity of #Piling is down 20%");
        assert_eq!(i2.kind, "multiply_duration");
        assert_eq!(i2.value, 1.25);

        let i3 = detect_intent("Delay #A2 by 2 weeks");
        assert_eq!(i3.kind, "delay_start");
        assert_eq!(i3.value, 14.0);

        let proj = json!({
            "activities": [
                {"id": "A1", "name": "Mob", "wbs": "W1", "dur": 5, "preds": [], "req": {}},
                {"id": "A2", "name": "Lift", "wbs": "W1", "dur": 10, "preds": [{"id": "A1", "type": "FS", "lag": 0}], "req": {}}
            ]
        });
        let targets: Vec<&Value> = proj["activities"].as_array().unwrap().iter().collect();
        let edits = build_edits(
            &proj,
            &targets[1..],
            &json!({"kind": "delay_start", "value": 4}),
        );
        assert_eq!(edits.len(), 1);
        assert_eq!(edits[0]["field"], "lag_before");
        assert_eq!(edits[0]["after"], 4);

        let updated = apply_edits(&proj, &edits).unwrap();
        assert_eq!(updated["activities"][1]["preds"][0]["lag"], 4);

        let pills = split_hash_pills("Check #Jacket. Done with #A1.2 now");
        assert_eq!(pills[1].value, "#Jacket");
        assert_eq!(pills[3].value, "#A1.2");

        let cmp = compare_critical_path(
            &["A1".to_string(), "A2".to_string()],
            &["A2".to_string(), "A3".to_string()],
        );
        assert_eq!(cmp.gained, vec!["A3"]);
        assert_eq!(cmp.lost, vec!["A1"]);
        assert_eq!(cmp.kept, vec!["A2"]);

        let dp = driving_path(&proj, "A2", Some(&json!({"F": {"A1": 5, "A2": 15}})));
        assert_eq!(dp, vec!["A2", "A1"]);
        assert_eq!(next_activity_id(&proj), "A3");
        assert!(apply_edits(&json!({}), &[]).is_err());
    }
}
