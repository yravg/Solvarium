//! Pure Rust port of `app/src/agent/delayEvents.ts`.
//!
//! Extracts structured delay candidates from document facts (`delay_candidates`),
//! checks log deduplication (`is_logged`), selects EoT target events (`eot_pick`),
//! and reports missing fields (`eot_need`).

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::agent_context_read::{add_days_iso, weekday_iso};
use crate::agent_named_acts::{contains_bounded_id, named_acts};
use crate::agent_progress_files::dmy;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DelayCandidateDuration {
    pub n: u32,
    pub unit: String,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DelayCandidateDate {
    pub iso: String,
    pub text: String,
    pub from: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DelayCandidateAct {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DelayCandidateQuote {
    pub quote: String,
    pub page: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DelayCandidate {
    pub source: String,
    pub title: String,
    pub quote: String,
    pub quotes: Vec<DelayCandidateQuote>,
    pub page: Option<u32>,
    pub date: Option<DelayCandidateDate>,
    pub acts: Vec<DelayCandidateAct>,
    pub dur: Option<DelayCandidateDuration>,
    pub wd: Option<u32>,
    pub uncertain: Vec<String>,
}

fn word_num(w: &str) -> Option<u32> {
    match w {
        "one" => Some(1),
        "two" => Some(2),
        "three" => Some(3),
        "four" => Some(4),
        "five" => Some(5),
        "six" => Some(6),
        "seven" => Some(7),
        "eight" => Some(8),
        "nine" => Some(9),
        "ten" => Some(10),
        "eleven" => Some(11),
        "twelve" => Some(12),
        "fourteen" => Some(14),
        "fifteen" => Some(15),
        "twenty" => Some(20),
        "thirty" => Some(30),
        _ => w.parse::<u32>().ok().filter(|&n| n > 0 && n <= 999),
    }
}

/// Count Monday–Friday working days strictly after `a` up to and including `b`.
#[must_use]
pub fn working_days_between(a: &str, b: &str) -> u32 {
    if b <= a {
        return 0;
    }
    let mut n = 0u32;
    let mut d = add_days_iso(a, 1);
    let mut guard = 0usize;
    while d.as_str() <= b && guard < 10_000 {
        let w = weekday_iso(&d);
        if w != 0 && w != 6 {
            n += 1;
        }
        d = add_days_iso(&d, 1);
        guard += 1;
    }
    n
}

fn duration_in(quote: &str, dates: &[(String, String)]) -> Option<DelayCandidateDuration> {
    let mut masked = quote.to_string();
    for (dtxt, _) in dates {
        if !dtxt.is_empty() {
            masked = masked.replace(dtxt, &" ".repeat(dtxt.len()));
        }
    }
    let tokens: Vec<&str> = masked.split_whitespace().collect();
    for i in 0..tokens.len() {
        let raw_w = tokens[i].trim_matches(|c: char| !c.is_ascii_alphanumeric());
        let Some(mut n) = word_num(&raw_w.to_ascii_lowercase()) else {
            continue;
        };
        // Skip time-limit phrases preceded by within / no later than / in / every / per
        if i > 0 {
            let prev = tokens[i - 1].to_ascii_lowercase();
            if matches!(
                prev.as_str(),
                "within" | "in" | "every" | "per" | "than" | "of"
            ) {
                continue;
            }
        }
        let mut idx = i + 1;
        if let Some(w1) = tokens.get(idx)
            && let Some(inner) = w1.strip_prefix('(').and_then(|s| s.strip_suffix(')'))
            && let Ok(pn) = inner.parse::<u32>()
        {
            n = pn;
            idx += 1;
        }
        let mut mod_word = "";
        if let Some(wm) = tokens.get(idx) {
            let wml = wm.to_ascii_lowercase();
            if matches!(wml.as_str(), "working" | "business" | "calendar") {
                mod_word = if wml == "calendar" {
                    "calendar"
                } else {
                    "working"
                };
                idx += 1;
            }
        }
        let Some(wu) = tokens.get(idx) else {
            continue;
        };
        let wul = wu
            .trim_matches(|c: char| !c.is_ascii_alphabetic())
            .to_ascii_lowercase();
        if !matches!(wul.as_str(), "day" | "days" | "week" | "weeks" | "wd") {
            continue;
        }
        // Skip "N days of/from/after/following"
        if let Some(next_w) = tokens.get(idx + 1) {
            let nl = next_w
                .trim_matches(|c: char| !c.is_ascii_alphabetic())
                .to_ascii_lowercase();
            if matches!(nl.as_str(), "of" | "from" | "after" | "following") {
                continue;
            }
        }
        let unit = if wul.starts_with("week") {
            "weeks"
        } else if mod_word == "working" || wul == "wd" {
            "working days"
        } else if mod_word == "calendar" {
            "calendar days"
        } else {
            "days"
        };
        let phrase = tokens[i..=idx]
            .join(" ")
            .trim_matches(|c: char| matches!(c, '.' | ',' | ';' | ':'))
            .to_string();
        return Some(DelayCandidateDuration {
            n,
            unit: unit.to_string(),
            text: phrase,
        });
    }
    None
}

fn range_in(
    quote: &str,
    dates: &[(String, String)],
) -> Option<((String, String), (String, String))> {
    for i in 0..dates.len().saturating_sub(1) {
        let (a_txt, a_iso) = &dates[i];
        let (b_txt, b_iso) = &dates[i + 1];
        if a_txt.is_empty() || b_txt.is_empty() || b_iso <= a_iso {
            continue;
        }
        let Some(at) = quote.find(a_txt.as_str()) else {
            continue;
        };
        let after_a = at + a_txt.len();
        let Some(rel_bt) = quote[after_a..].find(b_txt.as_str()) else {
            continue;
        };
        let bt = after_a + rel_bt;
        let before = quote[..at].trim_end().to_ascii_lowercase();
        let between = quote[after_a..bt].trim().to_ascii_lowercase();
        let before_ok = before.ends_with("from") || before.ends_with("between");
        let between_ok = matches!(between.as_str(), "to" | "until" | "till" | "and");
        if before_ok && between_ok {
            return Some((
                (a_txt.clone(), a_iso.clone()),
                (b_txt.clone(), b_iso.clone()),
            ));
        }
    }
    None
}

/// Shorten a delay event title to <= 60 chars on a word boundary.
#[must_use]
pub fn short_title(t: &str) -> String {
    const STARTERS: &[&str] = &[
        "The",
        "This",
        "These",
        "We",
        "Our",
        "Please",
        "Further",
        "Following",
        "Due",
        "Dear",
        "Under",
        "Pursuant",
        "With",
    ];
    let mut split_at = t.len();
    for (idx, _) in t.match_indices(' ') {
        if idx > 0 {
            let prev = t.as_bytes()[idx - 1];
            if prev.is_ascii_lowercase() || prev.is_ascii_digit() || prev == b')' {
                let rest = t[idx..].trim_start();
                let word = rest
                    .split(|c: char| !c.is_ascii_alphanumeric())
                    .next()
                    .unwrap_or("");
                if STARTERS.contains(&word) {
                    split_at = idx;
                    break;
                }
            }
        }
    }
    let s = t[..split_at]
        .trim()
        .trim_end_matches(['.', ';', ':', ','])
        .trim();
    if s.chars().count() <= 60 {
        return s.to_string();
    }
    let cut: String = s.chars().take(60).collect();
    let trimmed = match cut.rfind(char::is_whitespace) {
        Some(pos) => cut[..pos].trim_end(),
        None => cut.as_str(),
    };
    format!("{trimmed}…")
}

/// Build structured delay candidates from a document chat reference (`{ name, facts }`)
/// against `project`.
#[must_use]
pub fn delay_candidates(doc_ref: &Value, project: &Value) -> Vec<DelayCandidate> {
    let Some(facts) = doc_ref.get("facts") else {
        return Vec::new();
    };
    let Some(evs) = facts.get("events").and_then(Value::as_array) else {
        return Vec::new();
    };
    if evs.is_empty() {
        return Vec::new();
    }
    let all_dates: Vec<(String, String)> = facts
        .get("dates")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|d| {
                    Some((
                        d.get("text")?.as_str()?.to_string(),
                        d.get("iso")?.as_str()?.to_string(),
                    ))
                })
                .collect()
        })
        .unwrap_or_default();

    struct Row {
        idx: usize,
        quote: String,
        page: Option<u32>,
        acts: Vec<DelayCandidateAct>,
        dates: Vec<(String, String)>,
    }

    let rows: Vec<Row> = evs
        .iter()
        .enumerate()
        .map(|(idx, e)| {
            let quote = e
                .get("quote")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let page = e.get("page").and_then(Value::as_u64).map(|p| p as u32);
            let acts = named_acts(&quote, Some(project))
                .into_iter()
                .map(|a| DelayCandidateAct {
                    id: a
                        .get("id")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string(),
                    name: a
                        .get("name")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string(),
                })
                .collect();
            let dates = all_dates
                .iter()
                .filter(|(t, _)| !t.is_empty() && quote.contains(t.as_str()))
                .cloned()
                .collect();
            Row {
                idx,
                quote,
                page,
                acts,
                dates,
            }
        })
        .collect();

    let anchor_idxs: Vec<usize> = rows
        .iter()
        .filter(|r| !r.acts.is_empty())
        .map(|r| r.idx)
        .collect();
    let mut groups: Vec<(usize, Vec<usize>)> = if anchor_idxs.is_empty() {
        vec![(0, Vec::new())]
    } else {
        anchor_idxs.iter().map(|&a| (a, Vec::new())).collect()
    };

    for r in &rows {
        if let Some(g) = groups.iter_mut().find(|(a, _)| *a == r.idx) {
            g.1.push(r.idx);
        } else {
            let before = anchor_idxs.iter().copied().rfind(|&a| a < r.idx);
            if let Some(b) = before
                && let Some(g) = groups.iter_mut().find(|(a, _)| *a == b)
            {
                g.1.push(r.idx);
                continue;
            }
            groups[0].1.push(r.idx);
        }
    }

    // Merge anchors naming the exact same activity IDs
    let mut merged: Vec<(usize, Vec<usize>, String)> = Vec::new();
    for (anchor, ridxs) in groups {
        let k = rows[anchor]
            .acts
            .iter()
            .map(|a| a.id.as_str())
            .collect::<Vec<_>>()
            .join("|");
        if !k.is_empty()
            && let Some(existing) = merged.iter_mut().find(|(_, _, ek)| *ek == k)
        {
            existing.1.extend(ridxs);
            continue;
        }
        merged.push((anchor, ridxs, k));
    }

    let source = doc_ref
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let subject = facts.get("subject").and_then(Value::as_str).unwrap_or("");
    let letter_dated = facts.get("dated").and_then(|d| {
        Some((
            d.get("iso")?.as_str()?.to_string(),
            d.get("text")?.as_str()?.to_string(),
        ))
    });
    let merged_len = merged.len();

    merged
        .into_iter()
        .map(|(anchor_idx, mut ridxs, _)| {
            ridxs.sort_unstable();
            let anchor = &rows[anchor_idx];
            let mut uncertain = Vec::new();
            let acts = anchor.acts.clone();
            if acts.is_empty() {
                uncertain.push("activity: the paperwork names no activity of the open schedule".to_string());
            } else if acts.len() > 1 {
                let ids_joined = acts.iter().map(|a| a.id.as_str()).collect::<Vec<_>>().join(", ");
                uncertain.push(format!(
                    "activity: it names {ids_joined}; the fragnet holds up {}",
                    acts[0].id
                ));
            }

            let mut dur = None;
            let mut range = None;
            for &ri in &ridxs {
                if dur.is_none() {
                    dur = duration_in(&rows[ri].quote, &rows[ri].dates);
                }
                if range.is_none() {
                    range = range_in(&rows[ri].quote, &rows[ri].dates);
                }
            }

            let wd = if let Some(ref d) = dur {
                let w = if d.unit == "weeks" { d.n * 5 } else { d.n };
                if d.unit == "weeks" {
                    uncertain.push(format!(
                        "duration: stated as \"{}\", logged as {w} working days (5 a week)",
                        d.text
                    ));
                } else if d.unit == "calendar days" {
                    uncertain.push(format!(
                        "duration: stated as \"{}\", logged as {w} working days: check the calendar",
                        d.text
                    ));
                } else if d.unit == "days" {
                    uncertain.push(format!(
                        "duration: \"{}\" has no unit, read as working days",
                        d.text
                    ));
                }
                Some(w)
            } else if let Some(((ref a_txt, ref a_iso), (ref b_txt, ref b_iso))) = range {
                let w = working_days_between(a_iso, b_iso);
                dur = Some(DelayCandidateDuration {
                    n: w,
                    unit: "range".to_string(),
                    text: format!("{a_txt} to {b_txt}"),
                });
                uncertain.push(format!(
                    "duration: counted from {} to {}, {w} working days Monday to Friday, holidays not counted",
                    dmy(a_iso),
                    dmy(b_iso)
                ));
                Some(w)
            } else {
                uncertain.push("duration: not stated".to_string());
                None
            };

            let d0 = if let Some((a, _)) = range {
                Some(a)
            } else {
                ridxs
                    .iter()
                    .flat_map(|&ri| rows[ri].dates.iter())
                    .next()
                    .cloned()
            };
            let date = if let Some((dtxt, diso)) = d0 {
                Some(DelayCandidateDate {
                    iso: diso,
                    text: dtxt,
                    from: "text".to_string(),
                })
            } else if let Some((liso, ltxt)) = letter_dated.clone() {
                uncertain.push(format!(
                    "date: the text gives no event date; the letter date {} is used",
                    dmy(&liso)
                ));
                Some(DelayCandidateDate {
                    iso: liso,
                    text: ltxt,
                    from: "letter".to_string(),
                })
            } else {
                uncertain.push("date: not stated".to_string());
                None
            };

            let raw_title = if merged_len == 1 && !subject.is_empty() {
                subject.to_string()
            } else {
                anchor
                    .quote
                    .strip_prefix("Subject:")
                    .or_else(|| anchor.quote.strip_prefix("Re:"))
                    .unwrap_or(&anchor.quote)
                    .trim()
                    .to_string()
            };

            DelayCandidate {
                source: source.clone(),
                title: short_title(&raw_title),
                quote: anchor.quote.clone(),
                quotes: ridxs
                    .iter()
                    .map(|&ri| DelayCandidateQuote {
                        quote: rows[ri].quote.clone(),
                        page: rows[ri].page,
                    })
                    .collect(),
                page: anchor.page,
                date,
                acts,
                dur,
                wd,
                uncertain,
            }
        })
        .collect()
}

/// Returns `true` if `cand` is already in `events` (matching `from.file` and `from.quote`).
#[must_use]
pub fn is_logged(cand: &DelayCandidate, events: &[Value]) -> Option<Value> {
    events
        .iter()
        .find(|e| {
            e.get("from").is_some_and(|f| {
                f.get("file").and_then(Value::as_str) == Some(cand.source.as_str())
                    && f.get("quote").and_then(Value::as_str) == Some(cand.quote.as_str())
            })
        })
        .cloned()
}

/// Pick the delay candidate matching an activity ID mentioned in `msg`, else the first
/// candidate with both an activity and positive working days, else the first candidate.
#[must_use]
pub fn eot_pick<'a>(cands: &'a [DelayCandidate], msg: &str) -> Option<&'a DelayCandidate> {
    let lo = msg.to_lowercase();
    cands
        .iter()
        .find(|c| {
            c.acts
                .iter()
                .any(|a| contains_bounded_id(&lo, &a.id.to_lowercase()))
        })
        .or_else(|| {
            cands
                .iter()
                .find(|c| !c.acts.is_empty() && c.wd.is_some_and(|w| w > 0))
        })
        .or_else(|| cands.first())
}

/// List missing fields required to run an EoT fragnet (`['the activity it holds up', 'the delay in working days']`).
#[must_use]
pub fn eot_need(cand: Option<&DelayCandidate>) -> Vec<&'static str> {
    let mut need = Vec::new();
    if cand.is_none_or(|c| c.acts.is_empty()) {
        need.push("the activity it holds up");
    }
    if cand.is_none_or(|c| !c.wd.is_some_and(|w| w > 0)) {
        need.push("the delay in working days");
    }
    need
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn extracts_delay_candidate_and_picks_eot() {
        let doc_ref = json!({
            "name": "letter-01.pdf",
            "facts": {
                "subject": "Late steel delivery",
                "dated": { "iso": "2025-02-07", "text": "7 February 2025" },
                "dates": [{ "iso": "2025-02-07", "text": "7 February 2025", "page": 1 }],
                "events": [{ "quote": "Steel delivery for A10 is delayed by 8 working days.", "page": 1 }]
            }
        });
        let proj = json!({
            "activities": [{ "id": "A10", "name": "Structural steel" }]
        });
        let cands = delay_candidates(&doc_ref, &proj);
        assert_eq!(cands.len(), 1);
        assert_eq!(cands[0].wd, Some(8));
        assert_eq!(cands[0].acts[0].id, "A10");
        assert!(eot_need(eot_pick(&cands, "What EoT for A10?")).is_empty());
    }
}
