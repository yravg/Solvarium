//! Pure compute port of `app/src/agent/claims.ts` (Parity Swarm #52, Wave 5 FINAL).
//!
//! Contract notice routing, notice periods / key dates / LD & prolongation rate extraction,
//! chronology & evidence index assembly, concurrency overlap & net-time calculation,
//! claim-schedule review point extraction, and markdown answer formatters.

use crate::agent_context_read::date_of;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};

pub const CLAIM_KEYS: &[&str] = &[
    "claimdays",
    "weekevents",
    "critthen",
    "rights",
    "claimreview",
    "notices",
    "keydates",
    "chronology",
    "concurrency",
    "accelld",
    "prolong",
];

pub fn claim_module(key: &str) -> Option<&'static str> {
    match key {
        "claimdays" | "weekevents" | "critthen" => Some("Forensics · TIA"),
        "rights" => Some("Drafts · EoT notice"),
        "claimreview" => Some("Forensics · Compare + Validation"),
        "notices" => Some("Contract · Notices"),
        "keydates" => Some("Contract · Milestones"),
        "chronology" => Some("Forensics · TIA · chronology"),
        "concurrency" => Some("Forensics · Windows"),
        "accelld" => Some("Contract · LD + Time–Cost"),
        "prolong" => Some("Forensics · TIA + Data · time-related cost"),
        _ => None,
    }
}

pub fn claim_route_tool(key: &str) -> &'static str {
    if key == "claimreview" || key == "concurrency" {
        "analysis"
    } else {
        "q"
    }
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

fn find_word_span(hay: &str, w: &str, from: usize) -> Option<(usize, usize)> {
    if from > hay.len() {
        return None;
    }
    let bytes = hay.as_bytes();
    let mut pos = from;
    while let Some(rel) = hay[pos..].find(w) {
        let s = pos + rel;
        let e = s + w.len();
        if (s == 0 || !is_word_b(bytes[s - 1])) && (e == bytes.len() || !is_word_b(bytes[e])) {
            return Some((s, e));
        }
        pos = s + 1;
    }
    None
}

fn has_prefix_word(hay: &str, prefix: &str) -> bool {
    let bytes = hay.as_bytes();
    let mut pos = 0;
    while let Some(rel) = hay[pos..].find(prefix) {
        let s = pos + rel;
        if s == 0 || !is_word_b(bytes[s - 1]) {
            return true;
        }
        pos = s + 1;
    }
    false
}

fn is_ask_for(lower: &str) -> bool {
    let t = lower.trim_start();
    if t.starts_with("where") && t.as_bytes().get(5).is_none_or(|b| !is_word_b(*b)) {
        return true;
    }
    if t.starts_with("open") && t.as_bytes().get(4).is_none_or(|b| !is_word_b(*b)) {
        return true;
    }
    if let Some(rest) = t.strip_prefix("how") {
        let r = rest.trim_start();
        if ["do", "can", "to"]
            .iter()
            .any(|w| r.starts_with(w) && r.as_bytes().get(w.len()).is_none_or(|b| !is_word_b(*b)))
        {
            return true;
        }
    }
    if let Some(rest) = t.strip_prefix("which") {
        let r = rest.trim_start();
        if ["screen", "window", "tab", "menu"]
            .iter()
            .any(|w| r.starts_with(w) && r.as_bytes().get(w.len()).is_none_or(|b| !is_word_b(*b)))
        {
            return true;
        }
    }
    false
}

/// First matching claim route key for a chat message (mirrors `claimRoute(msg)` in `claims.ts`).
pub fn claim_route(msg: &str) -> Option<&'static str> {
    let lower = msg.to_lowercase();
    if is_ask_for(&lower) {
        return None;
    }
    // 1. claimdays
    if lower.contains("how many days can we claim")
        || lower.contains("by when do we have to notify")
        || lower.contains("notice deadline for that one")
    {
        return Some("claimdays");
    }
    // 2. weekevents
    if lower.contains("new events are in this week's letters")
        || lower.contains("new events are in this weeks letters")
        || lower.contains("add the first one to the log")
    {
        return Some("weekevents");
    }
    // 3. critthen
    if lower.contains("which activities become critical then") {
        return Some("critthen");
    }
    // 4. rights
    if lower.contains("reservation of rights") {
        return Some("rights");
    }
    // 5. claimreview
    let has_party = has_word(&lower, "their")
        || lower.contains("other side")
        || lower.contains("contractor's")
        || lower.contains("subcontractor's")
        || has_word(&lower, "submitted")
        || has_word(&lower, "received");
    let has_claim_tok =
        has_word(&lower, "eot") || has_word(&lower, "claim") || has_word(&lower, "tia");
    let has_sched_tok = has_word(&lower, "schedule")
        || has_word(&lower, "programme")
        || has_word(&lower, "program")
        || has_word(&lower, "xer")
        || has_word(&lower, "submission");
    if (has_party && has_claim_tok && has_sched_tok)
        || (has_word(&lower, "review")
            && (lower.contains("claim schedule")
                || lower.contains("claim programme")
                || lower.contains("claim xer")
                || lower.contains("eot claim schedule")
                || lower.contains("eot claim programme")
                || lower.contains("eot claim xer")))
    {
        return Some("claimreview");
    }
    // 6. notices
    let has_notice_word = has_word(&lower, "notice") || has_word(&lower, "notices");
    let has_notice_qual = has_word(&lower, "due")
        || has_word(&lower, "overdue")
        || has_word(&lower, "deadline")
        || has_word(&lower, "deadlines")
        || has_word(&lower, "late")
        || has_prefix_word(&lower, "expir")
        || has_word(&lower, "outstanding")
        || has_word(&lower, "barred")
        || has_word(&lower, "serve")
        || has_word(&lower, "served");
    if has_prefix_word(&lower, "time-bar")
        || has_prefix_word(&lower, "time bar")
        || has_prefix_word(&lower, "timebar")
        || (has_notice_word && has_notice_qual)
        || lower.contains("notice period")
        || lower.contains("notice periods")
        || lower.contains("notice watch")
        || lower.contains("deadline for the first one")
    {
        return Some("notices");
    }
    // 7. keydates
    if lower.contains("key date")
        || lower.contains("sectional completion")
        || (has_word(&lower, "contract") || has_word(&lower, "contractual"))
            && (has_word(&lower, "milestone")
                || has_word(&lower, "milestones")
                || has_word(&lower, "date")
                || has_word(&lower, "dates")
                || has_word(&lower, "completion"))
    {
        return Some("keydates");
    }
    // 8. chronology
    if has_prefix_word(&lower, "chronolog")
        || ((has_word(&lower, "evidence") || has_word(&lower, "claim"))
            && (has_word(&lower, "pack")
                || has_word(&lower, "bundle")
                || has_word(&lower, "index")))
    {
        return Some("chronology");
    }
    // 9. concurrency
    if has_prefix_word(&lower, "concurren") || lower.contains("net time entitlement") {
        return Some("concurrency");
    }
    // 10. accelld
    let has_accel = has_prefix_word(&lower, "accelerat") || has_prefix_word(&lower, "crash");
    let has_ld = has_word(&lower, "ld")
        || has_word(&lower, "lds")
        || has_word(&lower, "liquidated")
        || lower.contains("delay damages")
        || has_prefix_word(&lower, "penalt");
    if (has_accel && has_ld)
        || (has_word(&lower, "pay")
            && (has_word(&lower, "ld")
                || has_word(&lower, "lds")
                || lower.contains("liquidated damages")))
        || lower.contains("what is the break-even")
        || lower.contains("what is the breakeven")
    {
        return Some("accelld");
    }
    // 11. prolong
    if has_word(&lower, "prolongation")
        || lower.contains("time-related cost")
        || lower.contains("time related cost")
        || lower.contains("time-related overhead")
        || lower.contains("time related overhead")
        || ((has_word(&lower, "overhead") || has_word(&lower, "overheads"))
            && (has_word(&lower, "eot")
                || has_word(&lower, "extension")
                || has_word(&lower, "delay")))
        || lower.contains("cost of the eot")
        || lower.contains("cost of the extension")
    {
        return Some("prolong");
    }
    None
}

/// Calendar days ahead the question looks ("this week" 7, "next 14 days" 14, "this month" 30; default 7).
pub fn horizon_of(msg: &str) -> i64 {
    let lower = msg.to_lowercase();
    let toks: Vec<&str> = lower
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|s| !s.is_empty())
        .collect();
    for w in toks.windows(3) {
        if matches!(w[0], "next" | "within" | "in" | "coming")
            && (w[2] == "day" || w[2] == "days")
            && let Ok(n) = w[1].parse::<i64>()
            && (0..=999).contains(&n)
        {
            return n;
        }
        if (w[1] == "day" || w[1] == "days")
            && w[2] == "ahead"
            && let Ok(n) = w[0].parse::<i64>()
            && (0..=999).contains(&n)
        {
            return n;
        }
    }
    if lower.contains("fortnight") || lower.contains("two weeks") || lower.contains("2 weeks") {
        return 14;
    }
    if lower.contains("this month") || lower.contains("next month") || lower.contains("30 days") {
        return 30;
    }
    if has_word(&lower, "today") {
        return 0;
    }
    7
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct SentenceSpan {
    pub text: String,
    pub page: Option<i64>,
}

/// Split contract text with `[page N]` markers into sentences.
pub fn sentences(text: &str) -> Vec<SentenceSpan> {
    let mut out = Vec::new();
    let mut page: Option<i64> = None;
    let mut cur = text;
    while !cur.is_empty() {
        if let Some(pos) = cur.find("[page ") {
            if pos > 0 {
                push_sentence_chunk(&cur[..pos], page, &mut out);
            }
            let after = &cur[pos + 6..];
            if let Some(close) = after.find(']') {
                let num_str = &after[..close];
                if !num_str.is_empty() && num_str.bytes().all(|b| b.is_ascii_digit()) {
                    page = num_str.parse::<i64>().ok();
                    cur = &after[close + 1..];
                    continue;
                }
            }
            // Not a valid marker; advance past '['
            push_sentence_chunk("[", page, &mut out);
            cur = &cur[pos + 1..];
        } else {
            push_sentence_chunk(cur, page, &mut out);
            break;
        }
    }
    out
}

fn push_sentence_chunk(chunk: &str, page: Option<i64>, out: &mut Vec<SentenceSpan>) {
    for line in chunk.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        // Split after `.` or `;` followed by whitespace and uppercase or `(`
        let mut start = 0;
        let bytes = trimmed.as_bytes();
        let mut i = 0;
        while i < bytes.len() {
            if bytes[i] == b'.' || bytes[i] == b';' {
                let mut j = i + 1;
                while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                    j += 1;
                }
                if j > i + 1
                    && j < bytes.len()
                    && (bytes[j].is_ascii_uppercase() || bytes[j] == b'(')
                {
                    let seg = trimmed[start..=i].trim();
                    if !seg.is_empty() {
                        out.push(SentenceSpan {
                            text: seg.to_string(),
                            page,
                        });
                    }
                    start = j;
                    i = j;
                    continue;
                }
            }
            i += 1;
        }
        let rem = trimmed[start..].trim();
        if !rem.is_empty() {
            out.push(SentenceSpan {
                text: rem.to_string(),
                page,
            });
        }
    }
}

pub fn clause_of(s: &str) -> Option<String> {
    let lower = s.to_lowercase();
    for kw in [
        "sub-clause",
        "subclause",
        "clause",
        "article",
        "section",
        "cl.",
    ] {
        if let Some((_, end)) = find_word_span(&lower, kw, 0).or_else(|| {
            if kw == "cl." {
                lower.find("cl.").map(|p| (p, p + 3))
            } else {
                None
            }
        }) {
            let rest = lower[end..].trim_start();
            let mut nend = 0;
            let rb = rest.as_bytes();
            while nend < rb.len() && (rb[nend].is_ascii_digit() || rb[nend] == b'.') {
                nend += 1;
            }
            let num = rest[..nend].trim_end_matches('.');
            if !num.is_empty() && num.as_bytes()[0].is_ascii_digit() {
                return Some(num.to_string());
            }
        }
    }
    None
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct RateHit {
    pub amount: f64,
    pub cur: String,
    pub per: String,
    pub basis: Option<String>,
    pub quote: String,
    pub page: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct CapHit {
    pub amount: f64,
    pub cur: String,
    pub quote: String,
    pub page: Option<i64>,
}

fn kind_words_match(lower: &str, kind: &str) -> bool {
    match kind {
        "ld" => {
            lower.contains("liquidated")
                || lower.contains("delay damages")
                || has_word(lower, "ld")
                || has_word(lower, "lds")
                || lower.contains("penalt")
        }
        "prolong" => {
            lower.contains("time-related")
                || lower.contains("time related")
                || lower.contains("prolongation")
                || lower.contains("overhead")
                || lower.contains("preliminar")
                || lower.contains("site cost")
                || lower.contains("site establishment")
                || lower.contains("daily rate")
                || lower.contains("day rate")
                || lower.contains("standby")
        }
        "crash" => lower.contains("crash") || lower.contains("accelerat"),
        _ => false,
    }
}

fn norm_cur(tok: &str) -> Option<String> {
    match tok.to_uppercase().as_str() {
        "$" => Some("USD".to_string()),
        "€" => Some("EUR".to_string()),
        "£" => Some("GBP".to_string()),
        "USD" | "EUR" | "GBP" | "IDR" | "AUD" | "SGD" | "MYR" | "AED" => Some(tok.to_uppercase()),
        _ => None,
    }
}

fn clip_quote(s: &str) -> String {
    if s.chars().count() > 300 {
        let mut out: String = s.chars().take(299).collect();
        out.push('…');
        out
    } else {
        s.to_string()
    }
}

/// Extract LD / prolongation / crash daily or weekly rate from contract text.
pub fn rate_in(text: &str, kind: &str) -> Option<RateHit> {
    for s in sentences(text) {
        let lower = s.text.to_lowercase();
        if !kind_words_match(&lower, kind) {
            continue;
        }
        if let Some((amount, cur, per, basis)) = extract_rate_from_sentence(&s.text)
            && amount > 0.0
        {
            return Some(RateHit {
                amount,
                cur,
                per,
                basis,
                quote: clip_quote(&s.text),
                page: s.page,
            });
        }
    }
    None
}

fn extract_rate_from_sentence(s: &str) -> Option<(f64, String, String, Option<String>)> {
    let lower = s.to_lowercase();
    let unit_positions: Vec<(usize, &str)> = ["day", "week"]
        .iter()
        .flat_map(|&u| {
            let mut v = Vec::new();
            let mut pos = 0;
            while let Some((st, _)) = find_word_span(&lower, u, pos) {
                v.push((st, u));
                pos = st + u.len();
            }
            v
        })
        .collect();

    for (upos, per) in unit_positions {
        let before = s[..upos].trim_end();
        let before_lo = before.to_lowercase();
        let (basis, before_basis) = if before_lo.ends_with("calendar") {
            (
                Some("calendar".to_string()),
                before[..before.len() - 8].trim_end(),
            )
        } else if before_lo.ends_with("working") {
            (
                Some("working".to_string()),
                before[..before.len() - 7].trim_end(),
            )
        } else if before_lo.ends_with("business") {
            (
                Some("working".to_string()),
                before[..before.len() - 8].trim_end(),
            )
        } else {
            (None, before)
        };
        let bb_lo = before_basis.to_lowercase();
        let before_prep = if bb_lo.ends_with("for each") {
            before_basis[..before_basis.len() - 8].trim_end()
        } else if bb_lo.ends_with("each") {
            before_basis[..before_basis.len() - 4].trim_end()
        } else if bb_lo.ends_with("per") {
            before_basis[..before_basis.len() - 3].trim_end()
        } else if bb_lo.ends_with('/') {
            before_basis[..before_basis.len() - 1].trim_end()
        } else if bb_lo.ends_with(" a") {
            before_basis[..before_basis.len() - 2].trim_end()
        } else {
            continue;
        };

        let toks: Vec<&str> = before_prep.split_whitespace().collect();
        if toks.is_empty() {
            continue;
        }
        let mut idx = toks.len();
        let mut cur = String::new();
        if let Some(c) = norm_cur(toks[idx - 1]) {
            cur = c;
            idx -= 1;
        }
        if idx == 0 {
            continue;
        }
        let mut num_tok = toks[idx - 1];
        for sym in ["$", "€", "£"] {
            if let Some(stripped) = num_tok.strip_prefix(sym) {
                if cur.is_empty() {
                    cur = norm_cur(sym).unwrap_or_default();
                }
                num_tok = stripped;
                break;
            }
        }
        let clean_num = num_tok.replace(',', "");
        if let Ok(amount) = clean_num.parse::<f64>() {
            if cur.is_empty()
                && idx >= 2
                && let Some(c) = norm_cur(toks[idx - 2])
            {
                cur = c;
            }
            return Some((amount, cur, per.to_string(), basis));
        }
    }
    None
}

/// Extract LD cap from contract text (mirrors `capIn(text)` in `claims.ts`).
pub fn cap_in(text: &str) -> Option<CapHit> {
    for s in sentences(text) {
        let lower = s.text.to_lowercase();
        if !kind_words_match(&lower, "ld") {
            continue;
        }
        let cap_pos = ["capped", "cap", "maximum", "not exceed", "limited to"]
            .iter()
            .filter_map(|kw| lower.find(kw))
            .min();
        let Some(pos) = cap_pos else { continue };
        let window = &s.text[pos..s.text.len().min(pos + 90)];
        for tok in window.split_whitespace() {
            let t = tok.trim_matches(|c: char| c == '.' || c == ',' || c == ';');
            for sym in ["$", "€", "£"] {
                if let Some(rest) = t.strip_prefix(sym)
                    && let Ok(amount) = rest.replace(',', "").parse::<f64>()
                    && amount > 0.0
                {
                    return Some(CapHit {
                        amount,
                        cur: norm_cur(sym).unwrap_or_default(),
                        quote: s.text,
                        page: s.page,
                    });
                }
            }
            if let Some(cur) = norm_cur(t) {
                // Next token may be number
                if let Some(p) = window.find(t) {
                    let after = window[p + t.len()..].trim_start();
                    let next_tok = after
                        .split_whitespace()
                        .next()
                        .unwrap_or("")
                        .trim_matches(|c: char| c == '.' || c == ',' || c == ';');
                    if let Ok(amount) = next_tok.replace(',', "").parse::<f64>()
                        && amount > 0.0
                    {
                        return Some(CapHit {
                            amount,
                            cur,
                            quote: s.text,
                            page: s.page,
                        });
                    }
                }
            }
        }
    }
    None
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct KeyDateHit {
    pub name: String,
    pub iso: String,
    pub text: String,
    pub quote: String,
    pub page: Option<i64>,
    pub clause: Option<String>,
}

/// Match a contract key-date name to a project activity (mirrors `matchKey(name, project)`).
pub fn match_key<'a>(name: &str, project: &'a Value) -> Option<&'a Value> {
    let acts: Vec<&Value> = project
        .get("activities")
        .and_then(|v| v.as_array())
        .map_or(&[][..], Vec::as_slice)
        .iter()
        .filter(|a| {
            let k = a.get("kind").and_then(|v| v.as_str()).unwrap_or("");
            k != "LOE" && k != "WBS"
        })
        .collect();
    let lo = name.to_lowercase();
    for a in &acts {
        if let Some(id) = a.get("id").and_then(|v| v.as_str())
            && id.len() >= 2
            && contains_id_token(&lo, &id.to_lowercase())
        {
            return Some(*a);
        }
    }
    let k = key_words(name);
    if k.is_empty() {
        return None;
    }
    let mut best: Option<&Value> = None;
    let mut best_score = 0.0_f64;
    for a in &acts {
        let aname = a.get("name").and_then(|v| v.as_str()).unwrap_or("");
        let w: HashSet<String> = key_words(aname).into_iter().collect();
        let hits = k.iter().filter(|x| w.contains(*x)).count();
        let dur = a.get("dur").and_then(|v| v.as_f64()).unwrap_or(1.0);
        let s = (hits as f64) / (k.len() as f64)
            + if dur == 0.0 { 0.01 } else { 0.0 }
            + if !aname.is_empty() && lo.contains(&aname.to_lowercase()) {
                0.1
            } else {
                0.0
            };
        if s > best_score {
            best = Some(*a);
            best_score = s;
        }
    }
    if best_score >= 0.5 { best } else { None }
}

fn contains_id_token(hay: &str, id: &str) -> bool {
    let is_id_c = |b: u8| b.is_ascii_alphanumeric() || b == b'_' || b == b'-';
    let bytes = hay.as_bytes();
    let mut pos = 0;
    while let Some(rel) = hay[pos..].find(id) {
        let s = pos + rel;
        let e = s + id.len();
        if (s == 0 || !is_id_c(bytes[s - 1])) && (e == bytes.len() || !is_id_c(bytes[e])) {
            return true;
        }
        pos = s + 1;
    }
    false
}

fn key_words(s: &str) -> Vec<String> {
    const STOP: &[&str] = &[
        "the",
        "and",
        "for",
        "with",
        "from",
        "shall",
        "date",
        "dates",
        "works",
        "work",
        "key",
        "contract",
        "milestone",
        "achieved",
        "complete",
        "completed",
        "section",
    ];
    s.to_lowercase()
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|w| w.len() > 3 && !STOP.contains(w))
        .map(str::to_string)
        .collect()
}

/// Extract key dates from contract text (mirrors `keyDatesFromDoc(ref)`).
pub fn key_dates_from_doc(ref_doc: &Value) -> Vec<KeyDateHit> {
    let text = ref_doc.get("text").and_then(|v| v.as_str()).unwrap_or("");
    let mut out: Vec<KeyDateHit> = Vec::new();
    for s in sentences(text) {
        let lo = s.text.to_lowercase();
        let has_kw = lo.contains("key date")
            || lo.contains("milestone")
            || lo.contains("sectional completion")
            || lo.contains("completion")
            || lo.contains("handover")
            || lo.contains("taking-over")
            || lo.contains("taking over")
            || lo.contains("substantial");
        if !has_kw {
            continue;
        }
        let tr = lo.trim_start();
        if tr.starts_with("date:")
            || tr.starts_with("dated:")
            || tr.starts_with("ref:")
            || tr.starts_with("our ref:")
            || tr.starts_with("your ref:")
            || tr.starts_with("subject:")
            || tr.starts_with("re:")
        {
            continue;
        }
        let Some((d_start, d_end, iso)) = find_first_date(&s.text) else {
            continue;
        };
        let left = clean_key_name(&s.text[..d_start]);
        let name = if !left.is_empty() {
            left
        } else {
            clean_key_name(&s.text[d_end..])
        };
        if name.len() < 3 || out.iter().any(|x| x.name.eq_ignore_ascii_case(&name)) {
            continue;
        }
        let clipped_name = if name.len() > 80 {
            let mut cut = 80;
            while !name.is_char_boundary(cut) {
                cut -= 1;
            }
            let pref = &name[..cut];
            pref.rfind(' ').map_or(pref, |i| &pref[..i]).to_string()
        } else {
            name
        };
        out.push(KeyDateHit {
            name: clipped_name,
            iso,
            text: s.text[d_start..d_end].to_string(),
            quote: clip_quote(&s.text),
            page: s.page,
            clause: clause_of(&s.text),
        });
    }
    out
}

fn find_first_date(s: &str) -> Option<(usize, usize, String)> {
    // Check ISO YYYY-MM-DD first
    let bytes = s.as_bytes();
    for i in 0..bytes.len().saturating_sub(9) {
        if bytes[i..i + 4].iter().all(u8::is_ascii_digit)
            && bytes[i + 4] == b'-'
            && bytes[i + 5..i + 7].iter().all(u8::is_ascii_digit)
            && bytes[i + 7] == b'-'
            && bytes[i + 8..i + 10].iter().all(u8::is_ascii_digit)
        {
            let cand = &s[i..i + 10];
            if let Some(iso) = date_of(cand) {
                return Some((i, i + 10, iso));
            }
        }
    }
    // Check dd/mm/yyyy or dd.mm.yyyy or "15 Jan 2027"
    let toks: Vec<(usize, usize, &str)> = {
        let mut v = Vec::new();
        let mut idx = 0;
        for part in s.split_whitespace() {
            if let Some(rel) = s[idx..].find(part) {
                let st = idx + rel;
                let en = st + part.len();
                v.push((st, en, part));
                idx = en;
            }
        }
        v
    };
    for &(st, en, tok) in &toks {
        let clean = tok
            .trim_matches(|c: char| !c.is_ascii_alphanumeric() && c != '/' && c != '.' && c != '-');
        if clean.len() >= 8
            && (clean.contains('/') || clean.contains('.'))
            && let Some(iso) = date_of(clean)
        {
            return Some((st, en, iso));
        }
    }
    for w in toks.windows(3) {
        let span = &s[w[0].0..w[2].1];
        let trimmed = span.trim_end_matches(['.', ',', ';', ')']);
        if let Some(iso) = date_of(trimmed) {
            return Some((w[0].0, w[0].0 + trimmed.len(), iso));
        }
    }
    None
}

fn clean_key_name(s: &str) -> String {
    let mut t = s.split_whitespace().collect::<Vec<_>>().join(" ");
    // Strip leading bullets / numbering
    for pref in ["- ", "* ", "• "] {
        if let Some(r) = t.strip_prefix(pref) {
            t = r.trim().to_string();
        }
    }
    const TRAILING: &[&str] = &[
        "shall be achieved",
        "must be achieved",
        "shall be completed",
        "must be completed",
        "is due",
        "no later than",
        "not later than",
        "due",
        "by",
        "on",
        "before",
        "is",
        "at",
        ":",
        "-",
        "–",
        "—",
        ",",
    ];
    loop {
        let prev = t.clone();
        let lo = t.to_lowercase();
        for &suf in TRAILING {
            if lo.ends_with(suf) {
                let cut = t.len() - suf.len();
                if cut == 0
                    || !t.as_bytes()[cut - 1].is_ascii_alphanumeric()
                    || !suf.as_bytes()[0].is_ascii_alphanumeric()
                {
                    t = t[..cut].trim().to_string();
                    break;
                }
            }
        }
        if t == prev {
            break;
        }
    }
    t
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct NetTimeResult {
    #[serde(rename = "employerWd")]
    pub employer_wd: i64,
    #[serde(rename = "overlapWd")]
    pub overlap_wd: i64,
    #[serde(rename = "netWd")]
    pub net_wd: i64,
}

/// Employer fragnet wd minus contractor overlap, each employer event capped at its own wd.
pub fn net_time(o: &Value) -> NetTimeResult {
    let tagged = o
        .get("tagged")
        .and_then(|v| v.as_array())
        .map_or(&[][..], Vec::as_slice);
    let pairs = o
        .get("pairs")
        .and_then(|v| v.as_array())
        .map_or(&[][..], Vec::as_slice);

    let emp: Vec<&Value> = tagged
        .iter()
        .filter(|x| {
            x.get("e")
                .and_then(|e| e.get("tag"))
                .and_then(|t| t.as_str())
                == Some("employer")
        })
        .collect();
    let employer_wd: i64 = emp
        .iter()
        .map(|x| x.get("wd").and_then(|v| v.as_i64()).unwrap_or(0))
        .sum();
    let mut by: HashMap<String, i64> = HashMap::new();
    for p in pairs {
        if let Some(id) = p
            .get("a")
            .and_then(|a| a.get("e"))
            .and_then(|e| e.get("id"))
            .and_then(|v| v.as_str())
        {
            let wd = p.get("wd").and_then(|v| v.as_i64()).unwrap_or(0);
            *by.entry(id.to_string()).or_insert(0) += wd;
        }
    }
    let mut overlap_wd = 0_i64;
    for a in &emp {
        let wd = a.get("wd").and_then(|v| v.as_i64()).unwrap_or(0);
        let id = a
            .get("e")
            .and_then(|e| e.get("id"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        overlap_wd += wd.min(by.get(id).copied().unwrap_or(0));
    }
    NetTimeResult {
        employer_wd,
        overlap_wd,
        net_wd: (employer_wd - overlap_wd).max(0),
    }
}

/// Activity an event holds up: `e.via`, else the first fragnet tie target in `ids`.
pub fn held_up(e: &Value, ids: &HashSet<String>) -> Option<String> {
    if let Some(via) = e
        .get("via")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
    {
        return Some(via.to_string());
    }
    if let Some(ties) = e
        .get("fragnet")
        .and_then(|f| f.get("ties"))
        .and_then(|v| v.as_array())
    {
        for t in ties {
            if let Some(to) = t.get("to").and_then(|v| v.as_str())
                && ids.contains(to)
            {
                return Some(to.to_string());
            }
        }
    }
    None
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ReviewPoint {
    pub kind: String,
    pub text: String,
    pub ids: Vec<String>,
}

/// Extract questionable points from a claim schedule diff vs accepted schedule (`reviewPoints`).
pub fn review_points(
    diff: &Value,
    health: Option<&Value>,
    theirs: Option<&Value>,
) -> Vec<ReviewPoint> {
    let mut pts: Vec<ReviewPoint> = Vec::new();
    let ch = diff
        .get("changes")
        .and_then(|v| v.as_array())
        .map_or(&[][..], Vec::as_slice);
    let added: HashSet<String> = ch
        .iter()
        .filter(|r| {
            r.get("cat").and_then(|v| v.as_str()) == Some("activities")
                && r.get("field").and_then(|v| v.as_str()) == Some("Added")
        })
        .filter_map(|r| r.get("id").and_then(|v| v.as_str()).map(str::to_string))
        .collect();

    let mut preds: HashMap<String, Vec<String>> = HashMap::new();
    if let Some(acts) = theirs
        .and_then(|t| t.get("activities"))
        .and_then(|v| v.as_array())
    {
        for a in acts {
            if let Some(id) = a.get("id").and_then(|v| v.as_str()) {
                let ps: Vec<String> = a
                    .get("preds")
                    .and_then(|v| v.as_array())
                    .map_or(&[][..], Vec::as_slice)
                    .iter()
                    .filter_map(|l| l.get("id").and_then(|v| v.as_str()).map(str::to_string))
                    .collect();
                preds.insert(id.to_string(), ps);
            }
        }
    }

    let via_fragnet = |p: &str, s: &str| -> bool {
        let mut seen: HashSet<String> = HashSet::new();
        let mut st: Vec<String> = preds
            .get(s)
            .into_iter()
            .flatten()
            .filter(|x| added.contains(*x))
            .cloned()
            .collect();
        while let Some(x) = st.pop() {
            if !seen.insert(x.clone()) {
                continue;
            }
            for y in preds.get(&x).into_iter().flatten() {
                if y == p {
                    return true;
                }
                if added.contains(y) {
                    st.push(y.clone());
                }
            }
        }
        false
    };

    fn str_of<'a>(r: &'a Value, k: &str) -> &'a str {
        r.get(k).and_then(|v| v.as_str()).unwrap_or("")
    }
    let acts_of = |r: &Value| -> Vec<String> {
        r.get("acts")
            .and_then(|v| v.as_array())
            .map_or(&[][..], Vec::as_slice)
            .iter()
            .filter_map(|v| v.as_str().map(str::to_string))
            .collect()
    };

    for r in ch {
        if str_of(r, "cat") == "relationships" && str_of(r, "field") == "Deleted" {
            let rid = str_of(r, "id");
            let mut parts = rid.split(" → ");
            let p = parts.next().unwrap_or("");
            let s = parts.next().unwrap_or("");
            if !via_fragnet(p, s) {
                pts.push(ReviewPoint {
                    kind: "logic removed".to_string(),
                    text: format!(
                        "Link {rid} ({}, {}) is deleted",
                        str_of(r, "item"),
                        str_of(r, "a")
                    ),
                    ids: vec![p.to_string(), s.to_string()],
                });
            }
        }
    }
    for r in ch {
        if str_of(r, "cat") == "relationships" && str_of(r, "field") == "Added" {
            let rid = str_of(r, "id");
            let mut parts = rid.split(" → ");
            let p = parts.next().unwrap_or("");
            let s = parts.next().unwrap_or("");
            if !added.contains(p) && !added.contains(s) {
                pts.push(ReviewPoint {
                    kind: "logic added".to_string(),
                    text: format!(
                        "Link {rid} ({}, {}) is new between existing activities",
                        str_of(r, "item"),
                        str_of(r, "b")
                    ),
                    ids: vec![p.to_string(), s.to_string()],
                });
            }
        }
    }
    for r in ch {
        if str_of(r, "cat") == "relationships" && str_of(r, "field") == "Type" {
            let rid = str_of(r, "id");
            pts.push(ReviewPoint {
                kind: "link type changed".to_string(),
                text: format!("Link {rid}: {} → {}", str_of(r, "a"), str_of(r, "b")),
                ids: rid.split(" → ").map(str::to_string).collect(),
            });
        }
    }
    for r in ch {
        if str_of(r, "cat") == "lags" {
            pts.push(ReviewPoint {
                kind: "lag changed".to_string(),
                text: format!(
                    "{} on {}: {} → {}",
                    str_of(r, "field"),
                    str_of(r, "id"),
                    str_of(r, "a"),
                    str_of(r, "b")
                ),
                ids: acts_of(r),
            });
        }
    }
    for r in ch {
        if str_of(r, "fkey") == "dur" || str_of(r, "field") == "Original duration" {
            let leading_num = |v: Option<&Value>, raw: &str| -> f64 {
                if let Some(n) = v.and_then(|x| x.as_f64()) {
                    return n;
                }
                let s = raw.trim_start();
                let tok = s
                    .split(|c: char| !(c.is_ascii_digit() || matches!(c, '.' | '+' | '-')))
                    .next()
                    .unwrap_or("");
                tok.parse::<f64>().unwrap_or(0.0)
            };
            let a_num = leading_num(r.get("a"), str_of(r, "a"));
            let b_num = leading_num(r.get("b"), str_of(r, "b"));
            let kind = if b_num < a_num {
                "duration shortened"
            } else {
                "duration lengthened"
            };
            pts.push(ReviewPoint {
                kind: kind.to_string(),
                text: format!(
                    "{} {}: original duration {} → {}",
                    str_of(r, "id"),
                    str_of(r, "item"),
                    val_str(r.get("a")),
                    val_str(r.get("b"))
                ),
                ids: acts_of(r),
            });
        }
    }
    for r in ch {
        if matches!(str_of(r, "fkey"), "cstr" | "cstr2") {
            let note = str_of(r, "note");
            let note_suf = if note.is_empty() {
                String::new()
            } else {
                format!(" ({note})")
            };
            pts.push(ReviewPoint {
                kind: "constraint changed".to_string(),
                text: format!(
                    "{} {}: {} {} → {}{}",
                    str_of(r, "id"),
                    str_of(r, "item"),
                    str_of(r, "field").to_lowercase(),
                    val_str(r.get("a")),
                    val_str(r.get("b")),
                    note_suf
                ),
                ids: acts_of(r),
            });
        }
    }
    for r in ch {
        if matches!(str_of(r, "fkey"), "actStart" | "actFinish") {
            pts.push(ReviewPoint {
                kind: "actual date changed".to_string(),
                text: format!(
                    "{} {}: {} {} → {} (as-built history rewritten)",
                    str_of(r, "id"),
                    str_of(r, "item"),
                    str_of(r, "field").to_lowercase(),
                    val_str(r.get("a")),
                    val_str(r.get("b"))
                ),
                ids: acts_of(r),
            });
        }
    }
    for r in ch {
        if str_of(r, "cat") == "calendars" {
            let note = str_of(r, "note");
            let note_suf = if note.is_empty() {
                String::new()
            } else {
                format!(" {note}")
            };
            pts.push(ReviewPoint {
                kind: "calendar changed".to_string(),
                text: format!(
                    "Calendar {}: {} {} → {}{}",
                    str_of(r, "item"),
                    str_of(r, "field").to_lowercase(),
                    val_str(r.get("a")),
                    val_str(r.get("b")),
                    note_suf
                ),
                ids: vec![],
            });
        }
    }
    for r in ch {
        if str_of(r, "cat") == "activities" && str_of(r, "field") == "Deleted" {
            pts.push(ReviewPoint {
                kind: "activity deleted".to_string(),
                text: format!(
                    "{} {} ({}) is deleted",
                    str_of(r, "id"),
                    str_of(r, "item"),
                    val_str(r.get("a"))
                ),
                ids: vec![],
            });
        }
    }
    for r in ch {
        if str_of(r, "cat") == "general" && str_of(r, "flag") == "red" {
            pts.push(ReviewPoint {
                kind: "scheduling option changed".to_string(),
                text: format!(
                    "{}: {} → {}",
                    str_of(r, "field"),
                    val_str(r.get("a")),
                    val_str(r.get("b"))
                ),
                ids: vec![],
            });
        }
    }
    if let Some(h) = health {
        let failed_ours: HashSet<String> = h
            .get("ours")
            .and_then(|v| v.as_array())
            .map_or(&[][..], Vec::as_slice)
            .iter()
            .filter(|x| x.get("status").and_then(|v| v.as_str()) == Some("fail"))
            .filter_map(|x| x.get("id").and_then(|v| v.as_str()).map(str::to_string))
            .collect();
        for x in h
            .get("theirs")
            .and_then(|v| v.as_array())
            .map_or(&[][..], Vec::as_slice)
        {
            let xid = x.get("id").and_then(|v| v.as_str()).unwrap_or("");
            if x.get("status").and_then(|v| v.as_str()) == Some("fail")
                && !failed_ours.contains(xid)
            {
                let ids: Vec<String> = x
                    .get("ids")
                    .and_then(|v| v.as_array())
                    .map_or(&[][..], Vec::as_slice)
                    .iter()
                    .take(8)
                    .filter_map(|v| v.as_str().map(str::to_string))
                    .collect();
                pts.push(ReviewPoint {
                    kind: "new DCMA failure".to_string(),
                    text: format!("{}: {}", str_of(x, "title"), str_of(x, "text")),
                    ids,
                });
            }
        }
    }
    pts
}

fn val_str(v: Option<&Value>) -> String {
    match v {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        _ => String::new(),
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ChronologyRow {
    pub iso: Option<String>,
    pub what: String,
    pub source: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ev: Option<String>,
}

/// Date-ordered chronology of events, notices, claims and schedule updates.
pub fn chronology(x: &Value) -> Vec<ChronologyRow> {
    let only = x.get("only").and_then(|v| v.as_str());
    let keep = |id: &str| only.is_none() || only == Some(id);
    let mut rows: Vec<ChronologyRow> = Vec::new();

    for e in x
        .get("events")
        .and_then(|v| v.as_array())
        .map_or(&[][..], Vec::as_slice)
    {
        let id = e.get("id").and_then(|v| v.as_str()).unwrap_or("");
        if !keep(id) {
            continue;
        }
        let src = if let Some(file) = e
            .get("from")
            .and_then(|f| f.get("file"))
            .and_then(|v| v.as_str())
        {
            let p = e
                .get("from")
                .and_then(|f| f.get("page"))
                .and_then(|v| v.as_i64());
            let q = e
                .get("from")
                .and_then(|f| f.get("quote"))
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let pg_s = p.map_or(String::new(), |n| format!(" (p. {n})"));
            format!("{file}{pg_s}: \"{q}\"")
        } else {
            e.get("source")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .unwrap_or("typed in the delay event log (Forensics · TIA)")
                .to_string()
        };
        let title = e.get("title").and_then(|v| v.as_str()).unwrap_or("");
        let tag = e.get("tag").and_then(|v| v.as_str()).unwrap_or("");
        let tag_s = if !tag.is_empty() && tag != "neutral" {
            format!(" ({tag} risk)")
        } else {
            String::new()
        };
        let what = format!("{id} {title}: the event{tag_s}").replace(" :", ":");
        rows.push(ChronologyRow {
            iso: e
                .get("date")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .map(str::to_string),
            what,
            source: src,
            ev: Some(id.to_string()),
        });
    }

    for n in x
        .get("notices")
        .and_then(|v| v.as_array())
        .map_or(&[][..], Vec::as_slice)
    {
        let id = n.get("id").and_then(|v| v.as_str()).unwrap_or("");
        let due = n
            .get("noticeDue")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty());
        if !keep(id) || due.is_none() {
            continue;
        }
        rows.push(ChronologyRow {
            iso: due.map(str::to_string),
            what: format!("{id}: notice due"),
            source: "Contract · Notices: event date + the notice period".to_string(),
            ev: Some(id.to_string()),
        });
        if let Some(served) = n
            .get("served")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
        {
            let barred = n.get("status").and_then(|v| v.as_str()) == Some("barred");
            rows.push(ChronologyRow {
                iso: Some(served.to_string()),
                what: format!(
                    "{id}: notice served{}",
                    if barred {
                        " (after the due date: time-barred)"
                    } else {
                        ""
                    }
                ),
                source: "Contract · Notices: the served date recorded".to_string(),
                ev: Some(id.to_string()),
            });
        }
        if let Some(cdue) = n
            .get("claimDue")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
        {
            rows.push(ChronologyRow {
                iso: Some(cdue.to_string()),
                what: format!("{id}: detailed claim due"),
                source: "Contract · Notices: event date + the claim period".to_string(),
                ev: Some(id.to_string()),
            });
        }
    }

    for r in x
        .get("revisions")
        .and_then(|v| v.as_array())
        .map_or(&[][..], Vec::as_slice)
    {
        if let Some(dd) = r
            .get("dd")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
        {
            let label = r.get("label").and_then(|v| v.as_str()).unwrap_or("");
            rows.push(ChronologyRow {
                iso: Some(dd.to_string()),
                what: format!("Schedule update {label} (data date)"),
                source: format!("Projects · saved version {label}"),
                ev: None,
            });
        }
    }

    rows.sort_by(|a, b| {
        let ka = a.iso.as_deref().unwrap_or("9999");
        let kb = b.iso.as_deref().unwrap_or("9999");
        ka.cmp(kb).then_with(|| {
            let ea = if a.ev.is_some() { 0 } else { 1 };
            let eb = if b.ev.is_some() { 0 } else { 1 };
            ea.cmp(&eb)
        })
    });
    rows
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn claim_routes_and_horizons() {
        assert_eq!(claim_route("Which notices are overdue?"), Some("notices"));
        assert_eq!(claim_route("Where do I open notices?"), None);
        assert_eq!(
            claim_route("What are the contract key dates?"),
            Some("keydates")
        );
        assert_eq!(
            claim_route("Is there concurrent delay?"),
            Some("concurrency")
        );
        assert_eq!(
            claim_route("Should we accelerate or pay LDs?"),
            Some("accelld")
        );
        assert_eq!(
            claim_route("What is the prolongation cost?"),
            Some("prolong")
        );
        assert_eq!(
            claim_route("Review their submitted EoT claim schedule"),
            Some("claimreview")
        );

        assert_eq!(horizon_of("notices due this week"), 7);
        assert_eq!(horizon_of("notices due in next 14 days"), 14);
        assert_eq!(horizon_of("notices due this month"), 30);
        assert_eq!(horizon_of("notices due today"), 0);
    }

    #[test]
    fn rates_caps_keydates_net_time_and_review_points() {
        let txt = "[page 12] Sub-Clause 8.7: Liquidated damages shall be USD 15,000 per calendar day, capped at USD 1,500,000.";
        let r = rate_in(txt, "ld").unwrap();
        assert_eq!(r.amount, 15000.0);
        assert_eq!(r.cur, "USD");
        assert_eq!(r.per, "day");
        assert_eq!(r.basis.as_deref(), Some("calendar"));
        assert_eq!(r.page, Some(12));

        let c = cap_in(txt).unwrap();
        assert_eq!(c.amount, 1_500_000.0);
        assert_eq!(c.cur, "USD");

        let kd = key_dates_from_doc(
            &json!({"text": "[page 3] Sectional completion of Jacket Lift shall be achieved by 2026-10-15."}),
        );
        assert_eq!(kd.len(), 1);
        assert_eq!(kd[0].iso, "2026-10-15");

        let nt = net_time(&json!({
            "tagged": [
                {"e": {"id": "E1", "tag": "employer"}, "wd": 10},
                {"e": {"id": "E2", "tag": "contractor"}, "wd": 4}
            ],
            "pairs": [{"a": {"e": {"id": "E1"}}, "wd": 4}]
        }));
        assert_eq!(
            nt,
            NetTimeResult {
                employer_wd: 10,
                overlap_wd: 4,
                net_wd: 6
            }
        );

        let pts = review_points(
            &json!({
                "changes": [
                    {"cat": "activities", "field": "Added", "id": "F1"},
                    {"cat": "relationships", "field": "Deleted", "id": "A1 → A2", "item": "FS", "a": "0d"},
                    {"cat": "lags", "field": "Lag", "id": "A2 → A3", "a": "0d", "b": "5d", "acts": ["A2", "A3"]}
                ]
            }),
            None,
            Some(&json!({
                "activities": [
                    {"id": "A1", "preds": []},
                    {"id": "F1", "preds": [{"id": "A1"}]},
                    {"id": "A2", "preds": [{"id": "F1"}]}
                ]
            })),
        );
        // A1 -> A2 replaced via fragnet F1 is NOT flagged; lag change IS flagged
        assert_eq!(pts.len(), 1);
        assert_eq!(pts[0].kind, "lag changed");
    }
}
