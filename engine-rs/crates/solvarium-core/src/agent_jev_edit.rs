//! Jev edit-intent amount parser, shorthand expander & candidate activity ranker
//! (port of `app/src/agent/jevEdit.ts`).
//!
//! Pure, zero-panic, zero external deps.

use std::collections::HashSet;

use serde::{Deserialize, Serialize};

pub const MIN_CONF: f64 = 0.7;
pub const MAX_ACTS: usize = 25;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ParsedAmount {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pct: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub days: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CandidateActivity {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub wbs: String,
}

fn word_num(w: &str) -> Option<f64> {
    match w {
        "a" | "an" | "one" => Some(1.0),
        "two" => Some(2.0),
        "three" => Some(3.0),
        "four" => Some(4.0),
        "five" => Some(5.0),
        "six" => Some(6.0),
        "seven" => Some(7.0),
        "eight" => Some(8.0),
        "nine" => Some(9.0),
        "ten" => Some(10.0),
        _ => None,
    }
}

fn is_word_byte(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

/// Parse `{ pct }` or `{ days }` from a planner message.
#[must_use]
pub fn amount_of(message: &str) -> Option<ParsedAmount> {
    let lower = message.to_ascii_lowercase();
    let b = lower.as_bytes();

    // 1) Percent: /(\d+(?:\.\d+)?)\s*(?:%|percent|persen|pct)/i
    let mut i = 0;
    while i < b.len() {
        if b[i].is_ascii_digit() {
            let start = i;
            while i < b.len() && b[i].is_ascii_digit() {
                i += 1;
            }
            if i + 1 < b.len() && b[i] == b'.' && b[i + 1].is_ascii_digit() {
                i += 1;
                while i < b.len() && b[i].is_ascii_digit() {
                    i += 1;
                }
            }
            let num_str = &lower[start..i];
            let mut p = i;
            while p < b.len() && b[p].is_ascii_whitespace() {
                p += 1;
            }
            if p < b.len()
                && (b[p] == b'%'
                    || lower[p..].starts_with("percent")
                    || lower[p..].starts_with("persen")
                    || lower[p..].starts_with("pct"))
                && let Ok(v) = num_str.parse::<f64>()
            {
                return Some(ParsedAmount {
                    pct: Some(v),
                    days: None,
                });
            }
        } else {
            i += 1;
        }
    }

    // 2) Days/weeks: /(\d+(?:\.\d+)?\s*|\b(?:a|an|one..ten)\s+)(?:more\s+|extra\s+|additional\s+)?(days?|d|hari|weeks?|wks?|minggu)\b/i
    const UNITS: &[(&str, f64)] = &[
        ("weeks", 7.0),
        ("week", 7.0),
        ("wks", 7.0),
        ("wk", 7.0),
        ("minggu", 7.0),
        ("days", 1.0),
        ("day", 1.0),
        ("hari", 1.0),
        ("d", 1.0),
    ];
    let mut idx = 0;
    while idx < b.len() {
        let mut num_val: Option<f64> = None;
        let mut after_num = idx;

        if b[idx].is_ascii_digit() {
            let start = idx;
            let mut k = idx;
            while k < b.len() && b[k].is_ascii_digit() {
                k += 1;
            }
            if k + 1 < b.len() && b[k] == b'.' && b[k + 1].is_ascii_digit() {
                k += 1;
                while k < b.len() && b[k].is_ascii_digit() {
                    k += 1;
                }
            }
            if let Ok(v) = lower[start..k].parse::<f64>() {
                num_val = Some(v);
                while k < b.len() && b[k].is_ascii_whitespace() {
                    k += 1;
                }
                after_num = k;
            }
        } else if b[idx].is_ascii_alphabetic() && (idx == 0 || !is_word_byte(b[idx - 1])) {
            let start = idx;
            let mut k = idx;
            while k < b.len() && b[k].is_ascii_alphabetic() {
                k += 1;
            }
            if k < b.len()
                && b[k].is_ascii_whitespace()
                && let Some(v) = word_num(&lower[start..k])
            {
                num_val = Some(v);
                while k < b.len() && b[k].is_ascii_whitespace() {
                    k += 1;
                }
                after_num = k;
            }
        }

        if let Some(v) = num_val {
            let mut p = after_num;
            for adj in &["additional", "extra", "more"] {
                if lower[p..].starts_with(adj) {
                    let after_adj = p + adj.len();
                    if after_adj < b.len() && b[after_adj].is_ascii_whitespace() {
                        p = after_adj;
                        while p < b.len() && b[p].is_ascii_whitespace() {
                            p += 1;
                        }
                        break;
                    }
                }
            }
            for &(u, mult) in UNITS {
                if lower[p..].starts_with(u) {
                    let uend = p + u.len();
                    if uend == b.len() || !is_word_byte(b[uend]) {
                        return Some(ParsedAmount {
                            pct: None,
                            days: Some((v * mult).round() as i64),
                        });
                    }
                }
            }
        }
        idx += 1;
    }
    None
}

fn replace_word_ci(input: &str, needle: &str, replacement: &str) -> String {
    let lower = input.to_ascii_lowercase();
    let nb = needle.as_bytes();
    let lb = lower.as_bytes();
    let mut out = String::with_capacity(input.len());
    let mut i = 0;
    while i < lb.len() {
        if i + nb.len() <= lb.len()
            && &lb[i..i + nb.len()] == nb
            && (i == 0 || !is_word_byte(lb[i - 1]))
            && (i + nb.len() == lb.len() || !is_word_byte(lb[i + nb.len()]))
        {
            out.push_str(replacement);
            i += nb.len();
        } else {
            let ch_len = input[i..].chars().next().map_or(1, char::len_utf8);
            out.push_str(&input[i..i + ch_len]);
            i += ch_len;
        }
    }
    out
}

/// Expand offshore planner shorthand (`hlv`, `dsv`, `wow`, `demob`, `mob`).
#[must_use]
pub fn expand_shorthand(message: &str) -> String {
    let s = replace_word_ci(message, "hlv", "heavy lift vessel (HLV)");
    let s = replace_word_ci(&s, "dsv", "dive support vessel (DSV)");
    let s = replace_word_ci(&s, "wow", "waiting on weather (WOW, adds duration)");
    let s = replace_word_ci(&s, "demob", "demobilise");
    replace_word_ci(&s, "mob", "mobilise")
}

const STOP: &[&str] = &[
    "the", "and", "for", "with", "will", "that", "this", "from", "are", "was", "has", "have",
    "need", "needs", "take", "takes", "more", "less", "than", "days", "day", "week", "weeks",
    "late", "later", "longer", "shorter", "slip", "slips", "allow", "percent",
];

fn stems(s: &str) -> Vec<String> {
    let lower = s.to_ascii_lowercase();
    let b = lower.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < b.len() {
        if b[i].is_ascii_lowercase() {
            let start = i;
            while i < b.len() && b[i].is_ascii_lowercase() {
                i += 1;
            }
            let w = &lower[start..i];
            if w.len() >= 3 && !STOP.contains(&w) {
                out.push(w[..w.len().min(5)].to_string());
            }
        } else {
            i += 1;
        }
    }
    out
}

/// Up to `max` activities sharing a word stem with the shorthand-expanded request, best overlap first.
#[must_use]
pub fn candidate_activities(
    activities: &[CandidateActivity],
    message: &str,
    max: usize,
) -> Vec<CandidateActivity> {
    let want: HashSet<String> = stems(&expand_shorthand(message)).into_iter().collect();
    let mut scored: Vec<(usize, usize)> = activities
        .iter()
        .enumerate()
        .filter_map(|(i, a)| {
            let combined = format!("{} {}", a.name, a.wbs);
            let uniq: HashSet<String> = stems(&combined).into_iter().collect();
            let n = uniq.iter().filter(|w| want.contains(*w)).count();
            (n > 0).then_some((n, i))
        })
        .collect();
    scored.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
    scored
        .into_iter()
        .take(max)
        .map(|(_, i)| activities[i].clone())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_amounts_shorthand_and_candidates() {
        assert_eq!(
            amount_of("cut by 20 percent"),
            Some(ParsedAmount {
                pct: Some(20.0),
                days: None
            })
        );
        assert_eq!(
            amount_of("add two weeks for WOW"),
            Some(ParsedAmount {
                pct: None,
                days: Some(14)
            })
        );
        assert_eq!(
            amount_of("3 more days"),
            Some(ParsedAmount {
                pct: None,
                days: Some(3)
            })
        );
        assert_eq!(amount_of("no number here"), None);
        assert!(expand_shorthand("HLV mob delayed").contains("heavy lift vessel (HLV)"));
        assert!(expand_shorthand("HLV mob delayed").contains("mobilise"));

        let acts = vec![
            CandidateActivity {
                id: "A1".into(),
                name: "Mobilise heavy lift vessel".into(),
                wbs: "Offshore".into(),
            },
            CandidateActivity {
                id: "A2".into(),
                name: "Concrete pour".into(),
                wbs: "Civil".into(),
            },
        ];
        let c = candidate_activities(&acts, "HLV mob slips 2 days", 10);
        assert_eq!(c.len(), 1);
        assert_eq!(c[0].id, "A1");
    }
}
