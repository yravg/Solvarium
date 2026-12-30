//! Pure Rust port of `app/src/agent/contextRead.js`.
//!
//! Parses natural-language dates (`date_of`), extracts structured contract/letter facts
//! (`doc_facts`: dates, notice periods with due-date calculation, clause refs, obligations,
//! delay events, subject), decodes `.eml` headers/body (`eml_text`), and normalizes
//! spreadsheet grids (`text_rows`) converting Excel date serials only under date headers.

use base64::Engine as _;
use serde::{Deserialize, Serialize};
use serde_json::Value;

pub const DOC_MAX_CHARS: usize = 24_000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DatedRef {
    pub iso: String,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DocDateHit {
    pub iso: String,
    pub text: String,
    pub page: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PeriodDue {
    pub iso: String,
    pub rule: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DocPeriodHit {
    pub n: u32,
    pub unit: String,
    pub days: u32,
    pub text: String,
    pub page: Option<u32>,
    pub quote: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub from: Option<DatedRef>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub due: Option<PeriodDue>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DocQuoteHit {
    pub quote: String,
    pub page: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DocFacts {
    pub dated: Option<DatedRef>,
    pub dates: Vec<DocDateHit>,
    pub periods: Vec<DocPeriodHit>,
    pub clauses: Vec<String>,
    pub obligations: Vec<DocQuoteHit>,
    pub events: Vec<DocQuoteHit>,
    pub subject: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EmlMeta {
    pub from: String,
    pub to: String,
    pub subject: String,
    pub date: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EmlParsed {
    pub meta: EmlMeta,
    pub text: String,
}

fn month_num(m: &str) -> Option<u32> {
    match m.to_ascii_lowercase().trim_end_matches('.') {
        "jan" | "january" => Some(1),
        "feb" | "february" => Some(2),
        "mar" | "march" => Some(3),
        "apr" | "april" => Some(4),
        "may" => Some(5),
        "jun" | "june" => Some(6),
        "jul" | "july" => Some(7),
        "aug" | "august" => Some(8),
        "sep" | "sept" | "september" => Some(9),
        "oct" | "october" => Some(10),
        "nov" | "november" => Some(11),
        "dec" | "december" => Some(12),
        _ => None,
    }
}

fn is_valid_ymd(y: i64, m: u32, d: u32) -> bool {
    if !(1900..=2199).contains(&y) || !(1..=12).contains(&m) || d == 0 {
        return false;
    }
    let max_d = match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if (y % 4 == 0 && y % 100 != 0) || y % 400 == 0 {
                29
            } else {
                28
            }
        }
        _ => return false,
    };
    d <= max_d
}

fn civil_to_days(y: i64, m: i64, d: i64) -> i64 {
    let y = y - i64::from(m <= 2);
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

fn days_to_civil(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = mp + if mp < 10 { 3 } else { -9 };
    (y + i64::from(m <= 2), m as u32, d as u32)
}

/// Add `delta` calendar days to an ISO `YYYY-MM-DD` date.
#[must_use]
pub fn add_days_iso(iso: &str, delta: i64) -> String {
    if !iso.is_ascii() || iso.len() < 10 {
        return iso.to_string();
    }
    let Ok(y) = iso[0..4].parse::<i64>() else {
        return iso.to_string();
    };
    let Ok(m) = iso[5..7].parse::<i64>() else {
        return iso.to_string();
    };
    let Ok(d) = iso[8..10].parse::<i64>() else {
        return iso.to_string();
    };
    let (ny, nm, nd) = days_to_civil(civil_to_days(y, m, d) + delta);
    format!("{ny:04}-{nm:02}-{nd:02}")
}

/// Day of week (`0 = Sun`, `1 = Mon`, ..., `6 = Sat`).
#[must_use]
pub fn weekday_iso(iso: &str) -> u32 {
    if !iso.is_ascii() || iso.len() < 10 {
        return 1;
    }
    let (Ok(y), Ok(m), Ok(d)) = (
        iso[0..4].parse::<i64>(),
        iso[5..7].parse::<i64>(),
        iso[8..10].parse::<i64>(),
    ) else {
        return 1;
    };
    // 1970-01-01 was Thursday (4)
    (civil_to_days(y, m, d) + 4).rem_euclid(7) as u32
}

/// Add `n` Monday–Friday working days (no holidays) after `iso`.
#[must_use]
pub fn working_days_after(iso: &str, n: u32) -> String {
    let mut d = iso.to_string();
    let mut k = 0;
    while k < n {
        d = add_days_iso(&d, 1);
        let w = weekday_iso(&d);
        if w != 0 && w != 6 {
            k += 1;
        }
    }
    d
}

/// Parse a date string (`YYYY-MM-DD`, `DD/MM/YYYY`, `DD.MM.YYYY`, `7 February 2025`,
/// `February 7, 2025`, `14th Oct 2024`) into ISO `YYYY-MM-DD`.
#[must_use]
pub fn date_of(s: &str) -> Option<String> {
    let raw = s.trim();
    if raw.is_empty() {
        return None;
    }
    // Clean ordinals, "of", and non-numeric commas/periods
    let lo = raw.to_ascii_lowercase();
    let bytes = lo.as_bytes();
    let mut cleaned = String::with_capacity(lo.len());
    for (i, &b) in bytes.iter().enumerate() {
        if (b == b'.' || b == b',')
            && !(i > 0
                && bytes[i - 1].is_ascii_digit()
                && i + 1 < bytes.len()
                && bytes[i + 1].is_ascii_digit())
        {
            cleaned.push(' ');
        } else {
            cleaned.push(b as char);
        }
    }
    let parts: Vec<String> = cleaned
        .split_whitespace()
        .filter(|w| *w != "of")
        .map(|w| {
            let b = w.as_bytes();
            if b.len() >= 3
                && b[..b.len() - 2].iter().all(u8::is_ascii_digit)
                && matches!(&w[w.len() - 2..], "st" | "nd" | "rd" | "th")
            {
                w[..w.len() - 2].to_string()
            } else {
                w.to_string()
            }
        })
        .collect();

    if parts.len() == 1 {
        let p = &parts[0];
        // YYYY-MM-DD
        if p.len() == 10 && p.as_bytes()[4] == b'-' && p.as_bytes()[7] == b'-' {
            let y: i64 = p[0..4].parse().ok()?;
            let m: u32 = p[5..7].parse().ok()?;
            let d: u32 = p[8..10].parse().ok()?;
            if is_valid_ymd(y, m, d) {
                return Some(format!("{y:04}-{m:02}-{d:02}"));
            }
        }
        // DD/MM/YYYY or DD.MM.YYYY or DD-MM-YYYY
        let sep = if p.contains('/') {
            '/'
        } else if p.contains('.') {
            '.'
        } else if p.contains('-') {
            '-'
        } else {
            return None;
        };
        let segs: Vec<&str> = p.split(sep).collect();
        if segs.len() == 3 {
            let a: i64 = segs[0].parse().ok()?;
            let b: u32 = segs[1].parse().ok()?;
            let c: i64 = segs[2].parse().ok()?;
            let (y, m, d) = if segs[0].len() == 4 {
                (a, b, c as u32)
            } else {
                let yr = if segs[2].len() == 2 { 2000 + c } else { c };
                (yr, b, a as u32)
            };
            if is_valid_ymd(y, m, d) {
                return Some(format!("{y:04}-{m:02}-{d:02}"));
            }
        }
        return None;
    }

    if parts.len() == 3 {
        // DD Mon YYYY
        if let (Ok(d), Some(m), Ok(y)) = (
            parts[0].parse::<u32>(),
            month_num(&parts[1]),
            parts[2].parse::<i64>(),
        ) && is_valid_ymd(y, m, d)
        {
            return Some(format!("{y:04}-{m:02}-{d:02}"));
        }
        // Mon DD YYYY
        if let (Some(m), Ok(d), Ok(y)) = (
            month_num(&parts[0]),
            parts[1].parse::<u32>(),
            parts[2].parse::<i64>(),
        ) && is_valid_ymd(y, m, d)
        {
            return Some(format!("{y:04}-{m:02}-{d:02}"));
        }
    }
    None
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
        "twenty-one" => Some(21),
        "twenty-eight" => Some(28),
        "thirty" => Some(30),
        "forty-two" => Some(42),
        "sixty" => Some(60),
        "ninety" => Some(90),
        _ => w.parse::<u32>().ok().filter(|&n| n > 0 && n <= 999),
    }
}

fn cut_str(s: &str, max_chars: usize) -> String {
    let collapsed: String = s.split_whitespace().collect::<Vec<_>>().join(" ");
    let count = collapsed.chars().count();
    if count > max_chars {
        let prefix: String = collapsed
            .chars()
            .take(max_chars.saturating_sub(1))
            .collect();
        format!("{prefix}…")
    } else {
        collapsed
    }
}

fn find_dates_in_sentence(s: &str) -> Vec<(usize, usize, String, String)> {
    let mut out = Vec::new();
    let tokens: Vec<(usize, usize, &str)> = {
        let mut v = Vec::new();
        let mut i = 0;
        let bytes = s.as_bytes();
        while i < bytes.len() {
            while i < bytes.len() && bytes[i].is_ascii_whitespace() {
                i += 1;
            }
            if i >= bytes.len() {
                break;
            }
            let start = i;
            while i < bytes.len() && !bytes[i].is_ascii_whitespace() {
                i += 1;
            }
            v.push((start, i, &s[start..i]));
        }
        v
    };

    let mut idx = 0;
    while idx < tokens.len() {
        let (st, en, tok) = tokens[idx];
        let trimmed =
            tok.trim_matches(|c: char| matches!(c, '(' | ')' | '[' | ']' | ',' | ';' | ':' | '.'));
        if let Some(iso) = date_of(trimmed) {
            out.push((st, en, trimmed.to_string(), iso));
            idx += 1;
            continue;
        }
        // Try 3-token or 4-token ("14th of February 2025") date
        let mut matched = false;
        for span in [4usize, 3] {
            if idx + span <= tokens.len() {
                let end_pos = tokens[idx + span - 1].1;
                let slice = s[st..end_pos]
                    .trim_matches(|c: char| matches!(c, '(' | ')' | ',' | ';' | ':' | '.'));
                if let Some(iso) = date_of(slice) {
                    out.push((st, end_pos, slice.to_string(), iso));
                    idx += span;
                    matched = true;
                    break;
                }
            }
        }
        if !matched {
            idx += 1;
        }
    }
    out
}

fn has_obligation_cue(s: &str) -> bool {
    let lo = s.to_ascii_lowercase();
    for cue in [
        "shall",
        "must",
        "is required to",
        "are required to",
        "required to",
        "submit",
        "notify",
        "notice",
        "within",
        "no later than",
        "not later than",
        "deadline",
        "respond",
        "reply",
    ] {
        if contains_word_phrase(&lo, cue) {
            return true;
        }
    }
    false
}

fn has_event_cue(s: &str) -> bool {
    let lo = s.to_ascii_lowercase();
    for cue in [
        "delay",
        "delayed",
        "delays",
        "instruction",
        "instructed",
        "suspend",
        "suspended",
        "suspension",
        "late",
        "variation",
        "disrupt",
        "disruption",
        "disrupted",
        "stoppage",
        "stopped",
        "access",
        "failure",
        "failed",
        "withheld",
        "postpone",
        "postponed",
        "change order",
        "rfi",
        "site instruction",
        "force majeure",
        "weather",
    ] {
        if contains_word_phrase(&lo, cue) {
            return true;
        }
    }
    false
}

fn contains_word_phrase(haystack: &str, phrase: &str) -> bool {
    let mut start = 0;
    let hb = haystack.as_bytes();
    while let Some(pos) = haystack[start..].find(phrase) {
        let abs = start + pos;
        let end = abs + phrase.len();
        let left = abs == 0 || !hb[abs - 1].is_ascii_alphanumeric();
        let right = end == hb.len() || !hb[end].is_ascii_alphanumeric();
        if left && right {
            return true;
        }
        start = abs + 1;
        while start < haystack.len() && !haystack.is_char_boundary(start) {
            start += 1;
        }
    }
    false
}

fn extract_clauses(s: &str) -> Vec<String> {
    let mut hits: Vec<(usize, String)> = Vec::new();
    let lo = s.to_ascii_lowercase();
    for kw in [
        "sub-clause ",
        "subclause ",
        "clause ",
        "article ",
        "section ",
        "cl. ",
    ] {
        let mut start = 0;
        while let Some(pos) = lo[start..].find(kw) {
            let abs = start + pos;
            let left_ok = abs == 0 || !lo.as_bytes()[abs - 1].is_ascii_alphanumeric();
            if left_ok {
                let after = abs + kw.len();
                let rest = s[after..].trim_start();
                let bytes = rest.as_bytes();
                let mut j = 0;
                while j < bytes.len() && (bytes[j].is_ascii_digit() || bytes[j] == b'.') {
                    j += 1;
                }
                while j > 0 && bytes[j - 1] == b'.' {
                    j -= 1;
                }
                if j > 0 && bytes[0].is_ascii_digit() {
                    let mut c = rest[..j].to_string();
                    let tail = rest[j..].trim_start();
                    if tail.starts_with('(')
                        && let Some(close) = tail.find(')')
                        && (2..=4).contains(&close)
                    {
                        c.push_str(&tail[..=close]);
                    }
                    hits.push((abs, c));
                }
            }
            start = abs + kw.len();
        }
    }
    hits.sort_by_key(|(pos, _)| *pos);
    let mut out = Vec::new();
    for (_, c) in hits {
        if !out.contains(&c) {
            out.push(c);
        }
    }
    out
}

fn extract_periods(s: &str, page: Option<u32>) -> Vec<DocPeriodHit> {
    let mut out = Vec::new();
    let lo = s.to_ascii_lowercase();
    let triggers = [
        "within ",
        "no later than ",
        "not later than ",
        "not more than ",
        "before the expiry of ",
    ];
    for trig in triggers {
        let mut start = 0;
        while let Some(pos) = lo[start..].find(trig) {
            let abs = start + pos;
            let after_trig = abs + trig.len();
            let rest = &s[after_trig..];
            let words: Vec<&str> = rest.split_whitespace().take(6).collect();
            if let Some(w0) = words.first() {
                let cleaned_w0 = w0.trim_matches(|c: char| !c.is_ascii_alphanumeric() && c != '-');
                if let Some(mut n) = word_num(&cleaned_w0.to_ascii_lowercase()) {
                    let mut idx = 1;
                    // Optional parenthesized digits like "fourteen (14)"
                    if let Some(w1) = words.get(1)
                        && let Some(inner) = w1.strip_prefix('(').and_then(|x| x.strip_suffix(')'))
                        && let Ok(pn) = inner.parse::<u32>()
                    {
                        n = pn;
                        idx = 2;
                    }
                    let mut work = false;
                    if let Some(wm) = words.get(idx) {
                        let wml = wm.to_ascii_lowercase();
                        if matches!(wml.as_str(), "working" | "business" | "calendar") {
                            work = matches!(wml.as_str(), "working" | "business");
                            idx += 1;
                        }
                    }
                    if let Some(wu) = words.get(idx) {
                        let wul = wu
                            .trim_matches(|c: char| !c.is_ascii_alphabetic())
                            .to_ascii_lowercase();
                        let weeks = matches!(wul.as_str(), "week" | "weeks");
                        let days_unit = matches!(wul.as_str(), "day" | "days");
                        if weeks || days_unit {
                            let phrase_end_words = words[..=idx].join(" ");
                            let text_phrase =
                                format!("{}{}", &s[abs..after_trig], phrase_end_words);
                            // Look for "of/from/after/following <date>" right after
                            let after_phrase_pos =
                                (after_trig + phrase_end_words.len()).min(s.len());
                            let tail = &s[after_phrase_pos..];
                            let tail_dates = find_dates_in_sentence(tail);
                            let from = tail_dates.first().and_then(|(ds, _, dtxt, diso)| {
                                let mut between = tail[..*ds].trim().to_ascii_lowercase();
                                let mut clean_dtxt = dtxt.as_str();
                                if between.is_empty()
                                    && let Some(stripped) = clean_dtxt
                                        .strip_prefix("of ")
                                        .or_else(|| clean_dtxt.strip_prefix("Of "))
                                {
                                    between = "of".to_string();
                                    clean_dtxt = stripped;
                                }
                                if matches!(
                                    between.as_str(),
                                    "of" | "from"
                                        | "after"
                                        | "following"
                                        | "of the"
                                        | "from the"
                                        | "after the"
                                        | "following the"
                                        | "of the date of"
                                        | "from the date of"
                                        | "after the date of"
                                        | "following the date of"
                                ) {
                                    Some(DatedRef {
                                        iso: diso.clone(),
                                        text: clean_dtxt.to_string(),
                                    })
                                } else {
                                    None
                                }
                            });
                            out.push(DocPeriodHit {
                                n,
                                unit: if weeks {
                                    "weeks"
                                } else if work {
                                    "working days"
                                } else {
                                    "calendar days"
                                }
                                .to_string(),
                                days: if weeks { n * 7 } else { n },
                                text: text_phrase.trim().to_string(),
                                page,
                                quote: cut_str(s, 300),
                                from,
                                due: None,
                            });
                        }
                    }
                }
            }
            start = after_trig;
        }
    }
    out
}

fn split_sentences_line(s: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let bytes = s.as_bytes();
    let n = bytes.len();
    let mut start = 0;
    let mut i = 0;
    while i + 1 < n {
        if matches!(bytes[i], b'.' | b'?' | b'!') && bytes[i + 1].is_ascii_whitespace() {
            // Avoid splitting abbreviations like "Cl. 20.1" or "No. 5"
            let before = &s[start..=i];
            let prev_word = before[..before.len() - 1]
                .rsplit(|c: char| !c.is_ascii_alphabetic())
                .next()
                .unwrap_or("")
                .to_ascii_lowercase();
            let is_abbrev = matches!(
                prev_word.as_str(),
                "cl" | "no" | "mr" | "mrs" | "dr" | "st" | "ref"
            );
            if !is_abbrev {
                let seg = before.trim();
                if !seg.is_empty() {
                    out.push(seg);
                }
                i += 1;
                while i < n && bytes[i].is_ascii_whitespace() {
                    i += 1;
                }
                start = i;
                continue;
            }
        }
        i += 1;
    }
    if start < n {
        let seg = s[start..].trim();
        if !seg.is_empty() {
            out.push(seg);
        }
    }
    out
}

/// Extract structured contract/letter facts from document `text`.
#[must_use]
pub fn doc_facts(text: &str, dated: Option<DatedRef>) -> DocFacts {
    let mut page: Option<u32> = None;
    let mut dates = Vec::new();
    let mut periods = Vec::new();
    let mut clauses = Vec::new();
    let mut obligations = Vec::new();
    let mut events = Vec::new();
    let mut subject = String::new();

    for raw_line in text.split('\n') {
        let mut trimmed = raw_line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if let Some(rest) = trimmed.strip_prefix("[page ")
            && let Some(end) = rest.find(']')
            && let Ok(p) = rest[..end].parse::<u32>()
        {
            page = Some(p);
            trimmed = rest[end + 1..].trim();
            if trimmed.is_empty() {
                continue;
            }
        }
        if subject.is_empty() {
            let lo = trimmed.to_ascii_lowercase();
            if let Some(rest) = lo
                .strip_prefix("subject:")
                .or_else(|| lo.strip_prefix("re:"))
            {
                let offset = trimmed.len() - rest.len();
                let val = trimmed[offset..].trim();
                if val.len() >= 3 {
                    subject = cut_str(val, 160);
                }
            }
        }
        for (_, _, dtxt, diso) in find_dates_in_sentence(trimmed) {
            dates.push(DocDateHit {
                iso: diso,
                text: dtxt,
                page,
            });
        }
        for c in extract_clauses(trimmed) {
            if !clauses.contains(&c) {
                clauses.push(c);
            }
        }
        for sent in split_sentences_line(trimmed) {
            periods.extend(extract_periods(sent, page));
            if has_obligation_cue(sent) && sent.len() > 20 && obligations.len() < 12 {
                obligations.push(DocQuoteHit {
                    quote: cut_str(sent, 300),
                    page,
                });
            }
            if has_event_cue(sent) && sent.len() > 20 && events.len() < 12 {
                events.push(DocQuoteHit {
                    quote: cut_str(sent, 300),
                    page,
                });
            }
        }
    }

    let mut letter = dated.filter(|d| !d.iso.is_empty());
    if letter.is_none() {
        for raw_line in text.split('\n') {
            let t = raw_line.trim();
            let lo = t.to_ascii_lowercase();
            if (lo.starts_with("date:") || lo.starts_with("dated:"))
                && let Some((_, _, dtxt, diso)) = find_dates_in_sentence(t).into_iter().next()
            {
                letter = Some(DatedRef {
                    iso: diso,
                    text: dtxt,
                });
                break;
            }
        }
    }
    if letter.is_none() {
        let head: String = text.chars().take(600).collect();
        if let Some((_, _, dtxt, diso)) = find_dates_in_sentence(&head).into_iter().next() {
            letter = Some(DatedRef {
                iso: diso,
                text: dtxt,
            });
        }
    }

    for p in &mut periods {
        let base = if let Some(ref f) = p.from {
            Some((f.iso.as_str(), "the date the text gives"))
        } else {
            letter.as_ref().map(|l| (l.iso.as_str(), "the letter date"))
        };
        if let Some((b_iso, what)) = base {
            p.due = Some(if p.unit == "working days" {
                PeriodDue {
                    iso: working_days_after(b_iso, p.n),
                    rule: format!(
                        "{} working days after {what} {b_iso}, Monday to Friday, holidays not counted",
                        p.n
                    ),
                }
            } else {
                PeriodDue {
                    iso: add_days_iso(b_iso, i64::from(p.days)),
                    rule: format!("{} calendar days after {what} {b_iso}", p.days),
                }
            });
        }
    }

    DocFacts {
        dated: letter,
        dates,
        periods,
        clauses,
        obligations,
        events,
        subject,
    }
}

fn unfold_headers(h: &str) -> String {
    let mut out = String::with_capacity(h.len());
    let lines: Vec<&str> = h.split('\n').collect();
    for (i, raw) in lines.iter().enumerate() {
        let line = raw.strip_suffix('\r').unwrap_or(raw);
        if i > 0 && (line.starts_with(' ') || line.starts_with('\t')) {
            out.push(' ');
            out.push_str(line.trim_start_matches([' ', '\t']));
        } else {
            if i > 0 {
                out.push('\n');
            }
            out.push_str(line);
        }
    }
    out
}

fn header_val(head: &str, name: &str) -> String {
    let prefix = format!("{}:", name.to_ascii_lowercase());
    for line in head.lines() {
        if line.to_ascii_lowercase().starts_with(&prefix) {
            return line[prefix.len()..].trim().to_string();
        }
    }
    String::new()
}

fn decode_qp(body: &str) -> String {
    let soft = body.replace("=\r\n", "").replace("=\n", "");
    let bytes = soft.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'='
            && i + 2 < bytes.len()
            && let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3])
            && let Ok(v) = u8::from_str_radix(hex, 16)
        {
            out.push(v);
            i += 3;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn decode_part(body: &str, enc: &str) -> String {
    match enc.trim().to_ascii_lowercase().as_str() {
        "base64" => {
            let compact: String = body.chars().filter(|c| !c.is_whitespace()).collect();
            base64::engine::general_purpose::STANDARD
                .decode(compact.as_bytes())
                .map(|b| String::from_utf8_lossy(&b).into_owned())
                .unwrap_or_else(|_| body.to_string())
        }
        "quoted-printable" => decode_qp(body),
        _ => body.to_string(),
    }
}

fn strip_html(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    let mut in_tag = false;
    for ch in html.chars() {
        match ch {
            '<' => {
                in_tag = true;
                out.push(' ');
            }
            '>' => in_tag = false,
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    out.replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
}

fn extract_boundary(ct: &str) -> Option<String> {
    let lo = ct.to_ascii_lowercase();
    let pos = lo.find("boundary=")?;
    let rest = ct[pos + "boundary=".len()..].trim_start();
    if let Some(q) = rest.strip_prefix('"') {
        let end = q.find('"').unwrap_or(q.len());
        Some(q[..end].to_string())
    } else {
        let end = rest
            .find(|c: char| c == ';' || c.is_whitespace())
            .unwrap_or(rest.len());
        Some(rest[..end].to_string())
    }
}

/// Parse an `.eml` email into `{ meta: { from, to, subject, date }, text }`.
#[must_use]
pub fn eml_text(raw: &str) -> EmlParsed {
    let split_pos = raw
        .find("\r\n\r\n")
        .map(|i| (i, 4))
        .or_else(|| raw.find("\n\n").map(|i| (i, 2)));
    let (head_raw, body) = match split_pos {
        Some((i, sep)) => (&raw[..i], &raw[i + sep..]),
        None => (raw, ""),
    };
    let head = unfold_headers(head_raw);
    let meta = EmlMeta {
        from: header_val(&head, "From"),
        to: header_val(&head, "To"),
        subject: header_val(&head, "Subject"),
        date: header_val(&head, "Date"),
    };
    let ct_raw = header_val(&head, "Content-Type");
    let ct = ct_raw.to_ascii_lowercase();
    let text = if ct.starts_with("multipart/")
        && let Some(boundary) = extract_boundary(&ct_raw)
    {
        let delim = format!("--{boundary}");
        let mut plain_body: Option<String> = None;
        let mut html_body: Option<String> = None;
        for part in body.split(&delim).skip(1) {
            if part.starts_with("--") {
                break;
            }
            let part = part.trim_start_matches(['\r', '\n']);
            let p_split = part
                .find("\r\n\r\n")
                .map(|i| (i, 4))
                .or_else(|| part.find("\n\n").map(|i| (i, 2)));
            let (p_head_raw, p_body) = match p_split {
                Some((i, sep)) => (&part[..i], &part[i + sep..]),
                None => continue,
            };
            let p_head = unfold_headers(p_head_raw);
            let p_ct = header_val(&p_head, "Content-Type").to_ascii_lowercase();
            let p_enc = header_val(&p_head, "Content-Transfer-Encoding");
            let dec = decode_part(p_body.trim_end_matches(['\r', '\n']), &p_enc);
            if p_ct.is_empty() || p_ct.starts_with("text/plain") {
                if plain_body.is_none() {
                    plain_body = Some(dec);
                }
            } else if p_ct.starts_with("text/html") && html_body.is_none() {
                html_body = Some(strip_html(&dec));
            }
        }
        plain_body.or(html_body).unwrap_or_default()
    } else {
        let enc = header_val(&head, "Content-Transfer-Encoding");
        let decoded = decode_part(body, &enc);
        if ct.starts_with("text/html") {
            strip_html(&decoded)
        } else {
            decoded
        }
    };
    EmlParsed {
        meta,
        text: text.trim().to_string(),
    }
}

fn is_date_header(h: &str) -> bool {
    let lo = h.to_ascii_lowercase();
    let is_date = [
        "date", "dated", "start", "finish", "end", "due", "deadline", "as of", "complet",
        "commence",
    ]
    .iter()
    .any(|k| lo.contains(k));
    let is_amount = [
        "cost", "amount", "value", "price", "rate", "total", "budget", "spend", "spent", "qty",
        "quantit", "unit", "hour", "hrs", "percent", "day", "duration", "count", "number",
        "volume", "weight", "tonne", "money", "usd", "eur", "gbp", "idr", "%", "$", "€", "£",
    ]
    .iter()
    .any(|k| lo.contains(k));
    is_date && !is_amount
}

/// Convert Excel 1900 serial number (`25569..73051`) to `YYYY-MM-DD`.
#[must_use]
pub fn serial_to_iso(serial: f64) -> String {
    let days = (serial.floor() as i64) - 25_569;
    let (y, m, d) = days_to_civil(days);
    format!("{y:04}-{m:02}-{d:02}")
}

/// Normalize raw spreadsheet rows to trimmed text rows, converting Excel date serials
/// (`25569..73051`) only in columns whose header names a date (and not an amount).
#[must_use]
pub fn text_rows(rows: &[Vec<Value>]) -> Vec<Vec<String>> {
    let head_idx = rows.iter().position(|r| {
        r.iter()
            .filter(|c| c.as_str().is_some_and(|s| !s.trim().is_empty()))
            .count()
            >= 2
    });
    let heads: Vec<String> = head_idx
        .map(|hi| {
            rows[hi]
                .iter()
                .map(|c| c.as_str().unwrap_or("").to_string())
                .collect()
        })
        .unwrap_or_default();

    let mut out = Vec::new();
    for (i, r) in rows.iter().enumerate() {
        let mut row_out = Vec::with_capacity(r.len());
        for (j, v) in r.iter().enumerate() {
            let is_after_head = head_idx.is_none_or(|hi| i > hi);
            let hdr = heads.get(j).map(String::as_str).unwrap_or("");
            let cell = match v {
                Value::Null => String::new(),
                Value::Number(n) => {
                    if let Some(f) = n.as_f64() {
                        if is_after_head && (25_569.0..73_051.0).contains(&f) && is_date_header(hdr)
                        {
                            serial_to_iso(f)
                        } else {
                            let rounded = (f * 1e6).round() / 1e6;
                            if rounded.fract().abs() < 1e-9 {
                                format!("{}", rounded as i64)
                            } else {
                                format!("{rounded}")
                            }
                        }
                    } else {
                        n.to_string()
                    }
                }
                Value::String(s) => s.split_whitespace().collect::<Vec<_>>().join(" "),
                Value::Bool(b) => b.to_string(),
                other => other.to_string(),
            };
            row_out.push(cell);
        }
        if row_out.iter().any(|c| !c.is_empty()) {
            out.push(row_out);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn parses_dates_doc_facts_eml_and_text_rows() {
        assert_eq!(date_of("7 February 2025").as_deref(), Some("2025-02-07"));
        assert_eq!(date_of("February 7, 2025").as_deref(), Some("2025-02-07"));
        assert_eq!(date_of("14/10/2024").as_deref(), Some("2024-10-14"));

        let letter = "Date: 7 February 2025\nSubject: Late steel delivery\nUnder Sub-Clause 20.1 the Contractor shall notify within 14 calendar days of 7 February 2025 regarding the delayed steel delivery.";
        let f = doc_facts(letter, None);
        assert_eq!(f.dated.as_ref().map(|d| d.iso.as_str()), Some("2025-02-07"));
        assert_eq!(f.subject, "Late steel delivery");
        assert!(f.clauses.contains(&"20.1".to_string()));
        assert_eq!(f.periods.len(), 1);
        assert_eq!(
            f.periods[0].due.as_ref().map(|d| d.iso.as_str()),
            Some("2025-02-21")
        );

        let eml = "From: a@b.com\nTo: c@d.com\nSubject: Delay\nDate: 10 Feb 2025\n\nSteel delayed.";
        let parsed = eml_text(eml);
        assert_eq!(parsed.meta.subject, "Delay");
        assert_eq!(parsed.text, "Steel delayed.");

        let rows = vec![
            vec![json!("Activity"), json!("Start Date"), json!("Actual Cost")],
            vec![json!("A1"), json!(45695), json!(30000)],
        ];
        let tr = text_rows(&rows);
        assert_eq!(tr[1][1], "2025-02-07");
        assert_eq!(tr[1][2], "30000");
    }
}
