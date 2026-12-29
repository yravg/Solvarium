//! Pure Rust port of `app/src/agent/analysisIntents.ts` (T-61-06 / CPA-030 / WF-T03).
//! Ordered analysis intent detection (`detect_analysis_intent`) and preset question
//! interpolation (`ANALYSIS_PRESETS`, `preset_question`).

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AnalysisPreset {
    pub key: &'static str,
    pub label: &'static str,
    pub q: &'static str,
}

pub const ANALYSIS_PRESETS: &[AnalysisPreset] = &[
    AnalysisPreset {
        key: "pdate",
        label: "P80 finish",
        q: "What is the P80 finish?",
    },
    AnalysisPreset {
        key: "quality",
        label: "Quality score",
        q: "What is the schedule quality score?",
    },
    AnalysisPreset {
        key: "health",
        label: "Health score",
        q: "What is the health score?",
    },
    AnalysisPreset {
        key: "guards",
        label: "Logic guards",
        q: "Run the logic checks",
    },
    AnalysisPreset {
        key: "diff",
        label: "Forensic diff",
        q: "Run a forensic diff of the last two revisions",
    },
    AnalysisPreset {
        key: "monthly",
        label: "Monthly metrics",
        q: "Show the monthly metrics",
    },
    AnalysisPreset {
        key: "trace",
        label: "Trace an activity",
        q: "Trace {act}",
    },
    AnalysisPreset {
        key: "riskdrivers",
        label: "Risk drivers",
        q: "What are the top risk drivers?",
    },
    AnalysisPreset {
        key: "forensic",
        label: "Delay analysis",
        q: "Summarise the delay analysis",
    },
    AnalysisPreset {
        key: "costcurve",
        label: "Cost curve",
        q: "What does the time-cost curve say?",
    },
    AnalysisPreset {
        key: "report",
        label: "Report pack",
        q: "Which reports are ready for the pack?",
    },
    AnalysisPreset {
        key: "crash",
        label: "Crash to least cost",
        q: "Crash to least cost",
    },
    AnalysisPreset {
        key: "cleanse",
        label: "Cleanse",
        q: "Cleanse the schedule",
    },
    AnalysisPreset {
        key: "openends",
        label: "Fix open ends",
        q: "Fix open ends",
    },
    AnalysisPreset {
        key: "uncertainty",
        label: "Uncertainty template",
        q: "Apply the uncertainty template",
    },
    AnalysisPreset {
        key: "risks",
        label: "Identify risks",
        q: "Identify risks",
    },
    AnalysisPreset {
        key: "fragnet",
        label: "Insert a fragnet",
        q: "Insert a fragnet for the latest delay event",
    },
    AnalysisPreset {
        key: "cpahelp",
        label: "Add-in help",
        q: "Why is the fragnet tied to the predecessors?",
    },
    AnalysisPreset {
        key: "progress",
        label: "Record progress",
        q: "Record progress for this period",
    },
];

fn is_word_byte(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

fn has_word(lo: &str, w: &str) -> bool {
    if w.is_empty() || lo.len() < w.len() {
        return false;
    }
    let b = lo.as_bytes();
    let mut start = 0;
    while let Some(rel) = lo[start..].find(w) {
        let i = start + rel;
        let end = i + w.len();
        let left = i == 0 || !is_word_byte(b[i - 1]);
        let right = end == b.len() || !is_word_byte(b[end]);
        if left && right {
            return true;
        }
        start = i + 1;
        while start < b.len() && !lo.is_char_boundary(start) {
            start += 1;
        }
    }
    false
}

fn has_word_prefix(lo: &str, prefix: &str) -> bool {
    if prefix.is_empty() || lo.len() < prefix.len() {
        return false;
    }
    let b = lo.as_bytes();
    let mut start = 0;
    while let Some(rel) = lo[start..].find(prefix) {
        let i = start + rel;
        if i == 0 || !is_word_byte(b[i - 1]) {
            return true;
        }
        start = i + 1;
        while start < b.len() && !lo.is_char_boundary(start) {
            start += 1;
        }
    }
    false
}

fn has_any_word(lo: &str, words: &[&str]) -> bool {
    words.iter().any(|w| has_word(lo, w))
}

fn has_any_sub(lo: &str, subs: &[&str]) -> bool {
    subs.iter().any(|s| lo.contains(s))
}

fn match_cpahelp(lo: &str) -> bool {
    let trimmed = lo.trim_start();
    let starts_q = [
        "why", "how", "what", "when", "which", "can", "does", "do", "is",
    ]
    .iter()
    .any(|w| {
        trimmed.starts_with(w)
            && (trimmed.len() == w.len() || !is_word_byte(trimmed.as_bytes()[w.len()]))
    });
    if !starts_q {
        return false;
    }
    let before_q = match trimmed.find('?') {
        Some(idx) => &trimmed[..idx],
        None => trimmed,
    };
    if before_q.contains(':') {
        return false;
    }
    has_any_word(
        before_q,
        &[
            "fragnet",
            "tie-in",
            "tie-ins",
            "tie in",
            "tie ins",
            "tiein",
            "tieins",
            "tied",
            "field progress",
            "field sheet",
            "progress sheet",
            "refused row",
            "refused rows",
            "eot notice",
        ],
    )
}

fn match_openends(lo: &str) -> bool {
    for phrase in [
        "fix open end",
        "fix open ends",
        "fix the open end",
        "fix the open ends",
        "fix housekeeping",
        "fix the housekeeping",
    ] {
        if has_word(lo, phrase) {
            return true;
        }
    }
    false
}

fn match_fragnet(lo: &str) -> bool {
    if has_word_prefix(lo, "fragnet") {
        return true;
    }
    let is_summary = has_word_prefix(lo, "summar")
        || has_any_word(
            lo,
            &[
                "register",
                "finding",
                "findings",
                "half-step",
                "half step",
                "report",
                "reports",
                "result",
                "results",
                "window",
                "windows",
            ],
        );
    if is_summary {
        return false;
    }
    has_any_word(
        lo,
        &[
            "eot",
            "tia",
            "extension of time",
            "time-impact",
            "time impact",
            "entitlement",
            "entitled",
        ],
    )
}

fn match_risks(lo: &str) -> bool {
    if has_word(lo, "risk identification")
        || has_word(lo, "what could go wrong")
        || has_word(lo, "what might go wrong")
    {
        return true;
    }
    for prefix in [
        "identify risk",
        "identify risks",
        "identify the risk",
        "identify the risks",
        "identify any risk",
        "identify any risks",
        "identify new risk",
        "identify new risks",
        "identify possible risk",
        "identify possible risks",
    ] {
        if let Some(pos) = lo.find(prefix) {
            let left_ok = pos == 0 || !is_word_byte(lo.as_bytes()[pos - 1]);
            let end = pos + prefix.len();
            let right_ok = end == lo.len() || !is_word_byte(lo.as_bytes()[end]);
            if left_ok && right_ok {
                let tail = lo[end..].trim_start();
                if !tail.starts_with("driver") {
                    return true;
                }
            }
        }
    }
    has_any_word(
        lo,
        &[
            "propose risk",
            "propose risks",
            "propose new risk",
            "propose new risks",
        ],
    )
}

fn match_pdate(lo: &str) -> bool {
    if has_any_sub(lo, &["confidence", "probabilit"]) {
        return true;
    }
    has_any_word(lo, &["p50", "p80", "p90", "p 50", "p 80", "p 90"])
}

fn match_time_cost(lo: &str) -> bool {
    if let Some(pos) = lo.find("time") {
        let rest = &lo[pos + 4..];
        let mut chars = rest.chars();
        let mut non_word = 0usize;
        let mut byte_off = 0usize;
        while non_word <= 3 {
            if rest[byte_off..].starts_with("cost") {
                return true;
            }
            match chars.next() {
                Some(c) if !(c.is_ascii_alphanumeric() || c == '_') => {
                    byte_off += c.len_utf8();
                    non_word += 1;
                }
                _ => break,
            }
        }
    }
    false
}

fn match_trace_why_act(q: &str, lo: &str) -> bool {
    if has_word(lo, "trace") || has_any_sub(lo, &["what drives", "driving"]) {
        return true;
    }
    if let Some(w_pos) = lo.find("why") {
        let left_ok = w_pos == 0 || !is_word_byte(lo.as_bytes()[w_pos - 1]);
        let end = w_pos + 3;
        let right_ok = end == lo.len() || !is_word_byte(lo.as_bytes()[end]);
        if left_ok && right_ok {
            // Check for an activity-like code ([A-Za-z]+\d+) after "why"
            let rest = &q[end..];
            let b = rest.as_bytes();
            let mut i = 0;
            while i < b.len() {
                if b[i].is_ascii_alphabetic() && (i == 0 || !is_word_byte(b[i - 1])) {
                    let mut j = i;
                    while j < b.len() && b[j].is_ascii_alphabetic() {
                        j += 1;
                    }
                    let d_start = j;
                    while j < b.len() && b[j].is_ascii_digit() {
                        j += 1;
                    }
                    if j > d_start && (j == b.len() || !is_word_byte(b[j])) {
                        return true;
                    }
                    i = j;
                } else {
                    i += 1;
                }
            }
        }
    }
    false
}

/// Detect the highest-priority analysis intent key for a planner query.
#[must_use]
pub fn detect_analysis_intent(q: &str) -> Option<&'static str> {
    let lo = if q.is_ascii() {
        q.to_ascii_lowercase()
    } else {
        q.to_lowercase()
    };
    if match_cpahelp(&lo) {
        return Some("cpahelp");
    }
    if match_openends(&lo) {
        return Some("openends");
    }
    if has_word(&lo, "cleanse")
        || has_any_sub(&lo, &["clean up the schedule", "clean up the logic"])
    {
        return Some("cleanse");
    }
    if match_fragnet(&lo) {
        return Some("fragnet");
    }
    if has_any_sub(
        &lo,
        &[
            "uncertainty",
            "three-point range",
            "three point range",
            "three-point template",
            "three point template",
        ],
    ) {
        return Some("uncertainty");
    }
    if match_risks(&lo) {
        return Some("risks");
    }
    if has_any_sub(
        &lo,
        &[
            "record progress",
            "recording progress",
            "update progress",
            "apply progress",
            "commit progress",
            "progress update",
            "progress round",
        ],
    ) {
        return Some("progress");
    }
    if has_any_sub(
        &lo,
        &[
            "forensic diff",
            "what changed",
            "compare update",
            "compare rev",
        ],
    ) || has_word(&lo, "diff")
    {
        return Some("diff");
    }
    if has_any_sub(&lo, &["logic check", "logic guard"]) || has_any_word(&lo, &["loop", "loops"]) {
        return Some("guards");
    }
    if has_any_word(&lo, &["tia", "eot"])
        || has_any_sub(
            &lo,
            &[
                "half-step",
                "half step",
                "extension of time",
                "delay analysis",
                "delay claim",
                "forensic finding",
                "forensic summary",
                "forensic result",
            ],
        )
    {
        return Some("forensic");
    }
    if has_any_sub(
        &lo,
        &[
            "report pack",
            "narrative",
            "which reports",
            "ready to report",
            "ready for report",
            "ready to issue",
            "ready for issue",
            "issue report",
            "issue the report",
        ],
    ) {
        return Some("report");
    }
    if has_word(&lo, "monthly")
        || has_any_sub(
            &lo,
            &[
                "this month's metrics",
                "this month's report",
                "this months metrics",
                "this months report",
                "this month metrics",
                "this month report",
                "spi(t)",
                "spi (t)",
                "spit",
                "spi t",
                "month-end",
                "month end",
            ],
        )
    {
        return Some("monthly");
    }
    if has_any_sub(
        &lo,
        &[
            "risk driver",
            "top driver",
            "tornado",
            "criticality",
            "biggest risk",
            "what puts the finish at risk",
        ],
    ) {
        return Some("riskdrivers");
    }
    if match_pdate(&lo) {
        return Some("pdate");
    }
    if has_any_sub(
        &lo,
        &[
            "cost curve",
            "least-duration",
            "least duration",
            "cost of finishing",
            "cost of recover",
            "what does it cost",
            "what does acceleration cost",
        ],
    ) || match_time_cost(&lo)
    {
        return Some("costcurve");
    }
    if has_word_prefix(&lo, "crash") || has_any_sub(&lo, &["least-cost", "least cost", "compress"])
    {
        return Some("crash");
    }
    if has_any_word(
        &lo,
        &[
            "health score",
            "health scorecard",
            "health report",
            "scorecard",
        ],
    ) {
        return Some("health");
    }
    if has_word(&lo, "score") || has_any_sub(&lo, &["quality", "dcma"]) {
        return Some("quality");
    }
    if match_trace_why_act(q, &lo) {
        return Some("trace");
    }
    None
}

/// Interpolate `{act}` in a preset question with the first positive-duration activity ID.
#[must_use]
pub fn preset_question(preset_q: &str, project: Option<&Value>) -> String {
    let act_id = project
        .and_then(|p| p.get("activities"))
        .and_then(Value::as_array)
        .and_then(|arr| {
            arr.iter()
                .find(|a| a.get("dur").and_then(Value::as_f64).unwrap_or(0.0) > 0.0)
        })
        .and_then(|a| a.get("id"))
        .and_then(Value::as_str)
        .unwrap_or("A1");
    preset_q.replace("{act}", act_id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn detects_all_preset_intents() {
        for p in ANALYSIS_PRESETS {
            assert_eq!(detect_analysis_intent(p.q), Some(p.key), "preset {}", p.key);
        }
        assert_eq!(
            preset_question(
                "Trace {act}",
                Some(&json!({"activities": [{"id": "M0", "dur": 0}, {"id": "T5", "dur": 3}]}))
            ),
            "Trace T5"
        );
    }
}
