//! Agent episodic memory tokenizer, op classifier, project class signature,
//! class similarity metric, and KPI gain (port of `app/src/agent/memory/similarity.ts`).

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::Value;

pub const OUTCOME_W_ACCEPTED: f64 = 1.0;
pub const OUTCOME_W_UNDONE: f64 = 0.3;
pub const OUTCOME_W_REJECTED: f64 = 0.12;
pub const SEED_W: f64 = 0.7;

/// Project class signature `{ type, size, cal, eng }`.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct ProjectClassSignature {
    #[serde(rename = "type")]
    pub project_type: String,
    pub size: String,
    pub cal: String,
    pub eng: String,
}

/// Optional KPI snapshot for `gain_of`.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct MemoryKpiSnapshot {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub finish: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cost: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub over: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub critical: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub float: Option<f64>,
}

const STOP_WORDS: &[&str] = &[
    "the", "and", "for", "with", "from", "that", "this", "then", "than", "into", "onto", "over",
    "under", "all", "any", "are", "was", "has", "have", "not", "but", "you", "your", "our",
    "their", "its", "out", "per", "via", "too", "can", "will", "would", "should", "could",
    "please", "just", "make", "day", "days", "wd", "week", "weeks", "month", "months", "percent",
    "pct", "hour", "hours", "by", "to", "of", "in", "on", "at", "it", "is", "be", "as", "an", "or",
    "if", "so", "do", "we", "me", "my", "us", "dan", "yang", "untuk", "dengan", "dari", "ini",
    "itu", "ke", "di", "pada", "oleh", "atau", "hari", "minggu", "bulan", "persen", "tolong",
    "buat",
];

fn is_stop(w: &str) -> bool {
    STOP_WORDS.contains(&w)
}

fn stem(w: &str) -> String {
    let char_len = w.chars().count();
    if char_len > 4
        && let Some(base) = w.strip_suffix("ies")
    {
        return format!("{base}y");
    }
    if char_len > 3 && w.ends_with('s') && !w.ends_with("ss") {
        return w[..w.len() - 1].to_string();
    }
    w.to_string()
}

/// Tokenize text into up to 24 unique stemmed non-stop words (`tokenize` in `similarity.ts`).
#[must_use]
pub fn tokenize(text: &str) -> Vec<String> {
    let clipped: String = text.chars().take(2000).collect();
    let lower = clipped.to_lowercase();
    let mut out = Vec::new();
    let mut seen = HashSet::new();

    let mut cur = String::new();
    let flush = |buf: &mut String, out: &mut Vec<String>, seen: &mut HashSet<String>| {
        if buf.is_empty() || out.len() >= 24 {
            buf.clear();
            return;
        }
        let raw = buf.as_str();
        if !is_stop(raw) {
            let w = stem(raw);
            if w.chars().count() >= 3 && !is_stop(&w) && seen.insert(w.clone()) {
                out.push(w);
            }
        }
        buf.clear();
    };

    for ch in lower.chars() {
        if cur.is_empty() {
            if ch.is_alphabetic() {
                cur.push(ch);
            }
        } else if ch.is_alphanumeric() {
            cur.push(ch);
        } else {
            flush(&mut cur, &mut out, &mut seen);
            if out.len() >= 24 {
                break;
            }
        }
    }
    flush(&mut cur, &mut out, &mut seen);
    out
}

fn is_word_b(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

fn wb_before(b: &[u8], i: usize) -> bool {
    i == 0 || !is_word_b(b[i - 1])
}

fn wb_after(b: &[u8], end: usize) -> bool {
    end >= b.len() || !is_word_b(b[end])
}

fn has_prefix_word(t: &str, prefixes: &[&str]) -> bool {
    let b = t.as_bytes();
    for i in 0..b.len() {
        if wb_before(b, i) {
            let rest = &b[i..];
            for &p in prefixes {
                if rest.starts_with(p.as_bytes()) {
                    return true;
                }
            }
        }
    }
    false
}

fn has_exact_word(t: &str, words: &[&str]) -> bool {
    let b = t.as_bytes();
    for i in 0..b.len() {
        if wb_before(b, i) {
            let rest = &b[i..];
            for &w in words {
                if rest.starts_with(w.as_bytes()) && wb_after(b, i + w.len()) {
                    return true;
                }
            }
        }
    }
    false
}

fn count_prefix_matches(t: &str, prefixes: &[&str], exact_words: &[&str]) -> usize {
    let b = t.as_bytes();
    let mut n = 0usize;
    let mut i = 0;
    while i < b.len() {
        if wb_before(b, i) {
            let rest = &b[i..];
            let mut matched = None;
            for &w in exact_words {
                if rest.starts_with(w.as_bytes()) && wb_after(b, i + w.len()) {
                    matched = Some(w.len());
                    break;
                }
            }
            if matched.is_none() {
                for &p in prefixes {
                    if rest.starts_with(p.as_bytes()) {
                        matched = Some(p.len());
                        break;
                    }
                }
            }
            if let Some(len) = matched {
                n += 1;
                i += len;
                continue;
            }
        }
        i += 1;
    }
    n
}

/// Guess the edit operation from planner wording (`guessOp` in `similarity.ts`).
#[must_use]
pub fn guess_op(text: &str) -> &'static str {
    let t = text.to_lowercase();
    // 1. split_activity
    if has_prefix_word(&t, &["split"])
        || t.contains("divide")
        || t.contains("break up")
        || t.contains("break into")
        || t.contains("break it up")
        || t.contains("break it into")
        || has_exact_word(&t, &["phase the", "phased the"])
    {
        return "split_activity";
    }
    // 2. set_priority
    if has_prefix_word(&t, &["priorit"]) {
        return "set_priority";
    }
    // 3. set_resource
    if has_exact_word(
        &t,
        &[
            "crew", "crews", "worker", "workers", "labor", "labour", "gang", "team", "rig",
            "crane", "vessel", "resource", "capacity", "shift", "tenaga", "kru",
        ],
    ) {
        return "set_resource";
    }
    // 4. weather_downtime
    if has_exact_word(
        &t,
        &[
            "weather",
            "monsoon",
            "rain",
            "storm",
            "downtime",
            "sea state",
            "cuaca",
        ],
    ) {
        return "weather_downtime";
    }
    // 5. resequence
    if has_prefix_word(
        &t,
        &[
            "resequenc",
            "re-sequenc",
            "reorder",
            "order of",
            "sequence",
            "parallelis",
            "paralleliz",
        ],
    ) || has_exact_word(&t, &["swap"])
    {
        return "resequence";
    }
    // 6. add_lag_after
    if has_exact_word(
        &t,
        &[
            "lag",
            "lead",
            "overlap",
            "fasttrack",
            "fast-track",
            "tumpang",
        ],
    ) {
        return "add_lag_after";
    }
    // 7. delay_start
    if has_exact_word(
        &t,
        &[
            "delay", "postpone", "push", "defer", "slip", "later", "tunda", "mundur",
        ],
    ) {
        return "delay_start";
    }
    // 8. multiply_duration
    if has_prefix_word(
        &t,
        &[
            "crash",
            "accelerat",
            "speed",
            "shorten",
            "reduce",
            "faster",
            "compress",
            "cut",
            "percepat",
            "kurangi",
            "productiv",
        ],
    ) {
        return "multiply_duration";
    }
    ""
}

fn size_of(n: usize) -> &'static str {
    if n <= 30 {
        "xs"
    } else if n <= 150 {
        "s"
    } else if n <= 600 {
        "m"
    } else if n <= 2500 {
        "l"
    } else {
        "xl"
    }
}

fn type_of(project: &Value) -> &'static str {
    if let Some(dk) = project
        .get("domain")
        .and_then(|d| d.get("kind"))
        .and_then(Value::as_str)
    {
        if dk == "surgery" {
            return "surgery";
        }
        if dk == "manufacturing" {
            return "manufacturing";
        }
    }
    let acts = project
        .get("activities")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);
    let step = (acts.len() / 200).max(1);
    let mut parts: Vec<&str> = Vec::new();
    if let Some(n) = project.get("name").and_then(Value::as_str)
        && !n.is_empty()
    {
        parts.push(n);
    }
    if let Some(res) = project.get("resources").and_then(Value::as_array) {
        for r in res {
            if let Some(n) = r.get("name").and_then(Value::as_str)
                && !n.is_empty()
            {
                parts.push(n);
            }
        }
    }
    let mut i = 0;
    while i < acts.len() {
        if let Some(n) = acts[i].get("name").and_then(Value::as_str)
            && !n.is_empty()
        {
            parts.push(n);
        }
        if let Some(w) = acts[i].get("wbs").and_then(Value::as_str)
            && !w.is_empty()
        {
            parts.push(w);
        }
        i += step;
    }
    let t = parts.join(" ").to_lowercase();

    let scores: [(&str, usize); 5] = [
        (
            "construction",
            count_prefix_matches(
                &t,
                &[
                    "excavat",
                    "pile",
                    "piling",
                    "foundation",
                    "concrete",
                    "rebar",
                    "formwork",
                    "slab",
                    "masonry",
                    "roof",
                    "facade",
                    "facde",
                    "plaster",
                    "drainage",
                    "backfill",
                    "paving",
                    "asphalt",
                    "superstructure",
                    "groundwork",
                    "mep",
                    "handover",
                    "screed",
                    "brick",
                    "scaffold",
                ],
                &[],
            ),
        ),
        (
            "offshore",
            count_prefix_matches(
                &t,
                &[
                    "jacket",
                    "topside",
                    "pipeline",
                    "subsea",
                    "vessel",
                    "mobilis",
                    "mobiliz",
                    "hookup",
                    "hook-up",
                    "riser",
                    "spool",
                    "fpso",
                    "barge",
                    "platform",
                    "offshore",
                    "sail",
                    "decommission",
                ],
                &["tow"],
            ),
        ),
        (
            "software",
            count_prefix_matches(
                &t,
                &[
                    "sprint",
                    "epic",
                    "backend",
                    "frontend",
                    "deploy",
                    "release",
                    "bug",
                    "unit test",
                    "code review",
                    "feature",
                    "backlog",
                ],
                &["api", "qa"],
            ),
        ),
        (
            "surgery",
            count_prefix_matches(
                &t,
                &[
                    "surg",
                    "patient",
                    "theat",
                    "anaesth",
                    "anesth",
                    "operating",
                    "recovery",
                ],
                &["ward", "icu"],
            ),
        ),
        (
            "manufacturing",
            count_prefix_matches(
                &t,
                &[
                    "machine",
                    "changeover",
                    "assembly",
                    "weld",
                    "cnc",
                    "batch",
                    "tooling",
                    "lathe",
                    "milling",
                    "paint shop",
                ],
                &[],
            ),
        ),
    ];

    let mut best = "generic";
    let mut hits = 1usize;
    let mut second = 0usize;
    for (k, n) in scores {
        if n > hits {
            second = hits;
            hits = n;
            best = k;
        } else if n > second {
            second = n;
        }
    }
    if best != "generic" && hits > second {
        best
    } else {
        "generic"
    }
}

fn cal_of(project: &Value) -> &'static str {
    let cals = project.get("calendars").and_then(Value::as_object);
    let dflt = project
        .get("defaultCal")
        .and_then(Value::as_str)
        .unwrap_or("");
    let acts = project
        .get("activities")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);
    let mut used: HashSet<&str> = HashSet::new();
    for a in acts {
        let c = a
            .get("cal")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .unwrap_or(dflt);
        used.insert(c);
    }
    if used.len() > 1 {
        return "mixed";
    }
    let only = used.iter().next().copied().unwrap_or(dflt);
    let cal = cals
        .and_then(|m| m.get(only).or_else(|| m.get(dflt)))
        .and_then(Value::as_object);
    let Some(week) = cal.and_then(|c| c.get("week")).and_then(Value::as_array) else {
        return "5d";
    };
    let n = week
        .iter()
        .filter(|v| match v {
            Value::Bool(b) => *b,
            Value::Number(num) => num.as_f64().is_some_and(|f| f != 0.0),
            Value::String(s) => !s.is_empty(),
            Value::Null => false,
            _ => true,
        })
        .count();
    match n {
        7 => "7d",
        6 => "6d",
        5 => "5d",
        _ => "mixed",
    }
}

/// Compute the project class signature (`projectClass` in `similarity.ts`).
#[must_use]
pub fn project_class(project: &Value, engine: Option<&str>) -> Option<ProjectClassSignature> {
    let acts = project.get("activities")?.as_array()?;
    let eng = match engine {
        Some(e @ ("airl" | "spider" | "none")) => e,
        _ => {
            let has_spider = project.get("spiderSource").is_some_and(|v| !v.is_null());
            let has_res = project
                .get("resources")
                .and_then(Value::as_array)
                .is_some_and(|a| !a.is_empty());
            if has_spider {
                "spider"
            } else if has_res {
                "airl"
            } else {
                "none"
            }
        }
    };
    Some(ProjectClassSignature {
        project_type: type_of(project).to_string(),
        size: size_of(acts.len()).to_string(),
        cal: cal_of(project).to_string(),
        eng: eng.to_string(),
    })
}

/// Canonical slash-separated class key (`classKey` in `similarity.ts`).
#[must_use]
pub fn class_key(c: &ProjectClassSignature) -> String {
    format!("{}/{}/{}/{}", c.project_type, c.size, c.cal, c.eng)
}

fn type_sim(a: &str, b: &str) -> f64 {
    if a == b {
        return 1.0;
    }
    if a == "any" || b == "any" {
        return 0.8;
    }
    if a == "generic" || b == "generic" {
        return 0.4;
    }
    match (a, b) {
        ("construction", "offshore") | ("offshore", "construction") => 0.55,
        ("manufacturing", "surgery") | ("surgery", "manufacturing") => 0.4,
        ("construction", "manufacturing")
        | ("manufacturing", "construction")
        | ("offshore", "manufacturing")
        | ("manufacturing", "offshore") => 0.3,
        ("construction", "software") | ("software", "construction") => 0.15,
        _ => 0.1,
    }
}

fn size_idx(s: &str) -> i32 {
    match s {
        "xs" => 0,
        "s" => 1,
        "m" => 2,
        "l" => 3,
        "xl" => 4,
        _ => 5,
    }
}

fn size_sim(a: &str, b: &str) -> f64 {
    if a == b {
        return 1.0;
    }
    if a == "any" || b == "any" {
        return 0.8;
    }
    1.0 - f64::from((size_idx(a) - size_idx(b)).abs()) / 4.0
}

fn cal_idx(c: &str) -> i32 {
    match c {
        "5d" => 0,
        "6d" => 1,
        "7d" => 2,
        "mixed" => 3,
        _ => 4,
    }
}

fn cal_sim(a: &str, b: &str) -> f64 {
    if a == b {
        return 1.0;
    }
    if a == "any" || b == "any" {
        return 0.8;
    }
    if a == "mixed" || b == "mixed" {
        return 0.5;
    }
    if (cal_idx(a) - cal_idx(b)).abs() == 1 {
        0.7
    } else {
        0.4
    }
}

fn eng_sim(a: &str, b: &str) -> f64 {
    if a == b {
        return 1.0;
    }
    if a == "any" || b == "any" {
        return 0.8;
    }
    if a == "none" || b == "none" {
        return 0.55;
    }
    0.45
}

/// Similarity between two class signatures in `[0, 1]` rounded to 6 decimals (`classSim`).
#[must_use]
pub fn class_sim(a: &ProjectClassSignature, b: &ProjectClassSignature) -> f64 {
    let raw = 0.4 * type_sim(&a.project_type, &b.project_type)
        + 0.3 * eng_sim(&a.eng, &b.eng)
        + 0.2 * size_sim(&a.size, &b.size)
        + 0.1 * cal_sim(&a.cal, &b.cal);
    (raw * 1e6).round() / 1e6
}

/// Outcome weight lookup (`OUTCOME_W`).
#[must_use]
pub fn outcome_weight(outcome: &str) -> f64 {
    match outcome {
        "accepted" => OUTCOME_W_ACCEPTED,
        "undone" => OUTCOME_W_UNDONE,
        "rejected" => OUTCOME_W_REJECTED,
        _ => 0.0,
    }
}

/// Weighted relative KPI gain in `[-1, 1]` (`gainOf` in `similarity.ts`).
#[must_use]
pub fn gain_of(
    before: Option<&MemoryKpiSnapshot>,
    after: Option<&MemoryKpiSnapshot>,
) -> Option<f64> {
    let (b, a) = (before?, after?);
    let pairs: [(&str, Option<f64>, Option<f64>, f64); 5] = [
        ("finish", b.finish, a.finish, 0.6),
        ("cost", b.cost, a.cost, 0.15),
        ("over", b.over, a.over, 0.15),
        ("critical", b.critical, a.critical, 0.05),
        ("float", b.float, a.float, 0.05),
    ];
    let mut sum = 0.0;
    let mut w = 0.0;
    for (k, bv, av, kw) in pairs {
        if let (Some(bv), Some(av)) = (bv, av)
            && bv.is_finite()
            && av.is_finite()
        {
            let den = av.abs().max(bv.abs());
            let rel = if den > 0.0 {
                if k == "float" {
                    (av - bv) / den
                } else {
                    (bv - av) / den
                }
            } else {
                0.0
            };
            sum += kw * rel;
            w += kw;
        }
    }
    if w > 0.0 {
        Some(((sum / w) * 1e6).round() / 1e6)
    } else {
        None
    }
}

/// Helper to build a map from KPI snapshot JSON (for convenience in tests/CLI).
#[must_use]
pub fn kpi_map_from_value(v: &Value) -> HashMap<String, f64> {
    let mut m = HashMap::new();
    if let Some(obj) = v.as_object() {
        for (k, val) in obj {
            if let Some(f) = val.as_f64()
                && f.is_finite()
            {
                m.insert(k.clone(), f);
            }
        }
    }
    m
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn tokenizes_and_classifies_projects() {
        assert_eq!(
            tokenize("Crash the piling foundations by 2 days"),
            vec!["crash", "piling", "foundation"]
        );
        assert_eq!(guess_op("add 2 crews to piling"), "set_resource");
        let proj = json!({
            "name": "Offshore Jacket & Topside Installation",
            "resources": [{ "name": "HLV Vessel" }],
            "calendars": { "7d": { "week": [1, 1, 1, 1, 1, 1, 1] } },
            "defaultCal": "7d",
            "activities": [{ "name": "Mobilise vessel" }, { "name": "Topside lift" }]
        });
        let cls = project_class(&proj, None);
        assert_eq!(
            cls,
            Some(ProjectClassSignature {
                project_type: "offshore".into(),
                size: "xs".into(),
                cal: "7d".into(),
                eng: "airl".into()
            })
        );
    }
}
