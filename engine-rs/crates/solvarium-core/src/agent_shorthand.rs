//! Pure Rust port of `app/src/agent/shorthand.ts` (P5 G2/G3).
//! Planner shorthand expansion (`expand_shorthand`) and multi-word head-word
//! phrase scoping (`phrase_scope`).

use serde_json::Value;

const WORD_NUMS: &[(&str, &str)] = &[
    ("a", "1"),
    ("an", "1"),
    ("one", "1"),
    ("two", "2"),
    ("three", "3"),
    ("four", "4"),
    ("five", "5"),
    ("six", "6"),
    ("seven", "7"),
    ("eight", "8"),
    ("nine", "9"),
    ("ten", "10"),
    ("eleven", "11"),
    ("twelve", "12"),
];

const STOP_WORDS: &[&str] = &[
    "the",
    "and",
    "for",
    "with",
    "will",
    "that",
    "this",
    "from",
    "are",
    "was",
    "has",
    "have",
    "need",
    "needs",
    "take",
    "takes",
    "more",
    "less",
    "than",
    "days",
    "day",
    "week",
    "weeks",
    "late",
    "later",
    "longer",
    "shorter",
    "slower",
    "faster",
    "slip",
    "slips",
    "allow",
    "percent",
    "when",
    "does",
    "start",
    "starts",
    "finish",
    "finishes",
    "what",
    "which",
    "how",
    "show",
    "tell",
    "list",
    "make",
    "makes",
    "let",
    "get",
    "put",
    "move",
    "shift",
    "push",
    "bring",
    "change",
    "set",
    "add",
    "duration",
    "reduce",
    "increase",
    "extend",
    "delay",
    "every",
    "each",
    "all",
    "any",
    "activity",
    "activities",
    "by",
    "to",
    "of",
    "on",
    "in",
    "at",
];

fn is_word_byte(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

fn replace_word_nums(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = String::with_capacity(s.len());
    let mut i = 0;
    while i < bytes.len() {
        let left_ok = i == 0 || !is_word_byte(bytes[i - 1]);
        let mut matched = false;
        if left_ok && bytes[i].is_ascii_alphabetic() {
            let mut j = i;
            while j < bytes.len() && bytes[j].is_ascii_alphabetic() {
                j += 1;
            }
            let word_lo = s[i..j].to_ascii_lowercase();
            if let Some(&(_, digit)) = WORD_NUMS.iter().find(|&&(w, _)| w == word_lo) {
                let mut k = j;
                while k < bytes.len() && bytes[k].is_ascii_whitespace() {
                    k += 1;
                }
                if k > j {
                    let mut u = k;
                    while u < bytes.len() && bytes[u].is_ascii_alphabetic() {
                        u += 1;
                    }
                    let unit_lo = s[k..u].to_ascii_lowercase();
                    let right_ok = u == bytes.len() || !is_word_byte(bytes[u]);
                    if right_ok && matches!(unit_lo.as_str(), "day" | "days" | "week" | "weeks") {
                        out.push_str(digit);
                        out.push(' ');
                        i = k;
                        matched = true;
                    }
                }
            }
        }
        if !matched {
            let ch = s[i..].chars().next().unwrap_or('\0');
            out.push(ch);
            i += ch.len_utf8();
        }
    }
    out
}

fn replace_short_token(s: &str, token: &str, replacement: &str) -> String {
    let bytes = s.as_bytes();
    let tb = token.as_bytes();
    let mut out = String::with_capacity(s.len());
    let mut i = 0;
    while i < bytes.len() {
        if i + tb.len() <= bytes.len() && bytes[i..i + tb.len()].eq_ignore_ascii_case(tb) {
            let left_ok = i == 0 || !(is_word_byte(bytes[i - 1]) || bytes[i - 1] == b'#');
            let end = i + tb.len();
            let right_word_ok = end == bytes.len() || !is_word_byte(bytes[end]);
            let right_not_id =
                end == bytes.len() || !(bytes[end] == b'-' || bytes[end].is_ascii_digit());
            if left_ok && right_word_ok && right_not_id {
                out.push_str(replacement);
                i = end;
                continue;
            }
        }
        let ch = s[i..].chars().next().unwrap_or('\0');
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

fn replace_pipelay(s: &str) -> String {
    let bytes = s.as_bytes();
    let token = "pipelay";
    let mut out = String::with_capacity(s.len());
    let mut i = 0;
    while i < bytes.len() {
        if i + token.len() <= bytes.len()
            && bytes[i..i + token.len()].eq_ignore_ascii_case(token.as_bytes())
        {
            let left_ok = i == 0 || !is_word_byte(bytes[i - 1]);
            let end = i + token.len();
            let right_ok = end == bytes.len() || !is_word_byte(bytes[end]);
            if left_ok && right_ok {
                let rest = &s[end..];
                let followed_by_barge = rest.starts_with(char::is_whitespace)
                    && rest.trim_start().to_ascii_lowercase().starts_with("barge");
                if !followed_by_barge {
                    out.push_str("pipeline lay");
                    i = end;
                    continue;
                }
            }
        }
        let ch = s[i..].chars().next().unwrap_or('\0');
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

fn is_vessel_phrase(s: &str) -> bool {
    let parts: Vec<&str> = s.split_whitespace().collect();
    if !(2..=5).contains(&parts.len()) {
        return false;
    }
    let last = parts[parts.len() - 1].to_ascii_lowercase();
    if !matches!(last.as_str(), "vessel" | "barge" | "tug" | "rig") {
        return false;
    }
    parts[..parts.len() - 1]
        .iter()
        .all(|w| !w.is_empty() && w.bytes().all(|b| b.is_ascii_alphabetic() || b == b'-'))
}

fn flip_vessel_mob(s: &str) -> String {
    let tokens: Vec<&str> = s.split_whitespace().collect();
    if tokens.len() < 3 {
        return s.to_string();
    }
    // Look for "<vessel> (mobilise|demobilise)"
    for idx in 2..tokens.len() {
        let w = tokens[idx];
        let w_clean = w.trim_end_matches(|c: char| !c.is_ascii_alphabetic());
        if w_clean.eq_ignore_ascii_case("mobilise") || w_clean.eq_ignore_ascii_case("demobilise") {
            let suffix = &w[w_clean.len()..];
            for start in idx.saturating_sub(5)..=idx - 2 {
                let cand = tokens[start..idx].join(" ");
                if is_vessel_phrase(&cand) {
                    let mut rebuilt = Vec::new();
                    rebuilt.extend_from_slice(&tokens[..start]);
                    let flipped = format!("{w_clean} {cand}{suffix}");
                    rebuilt.push(&flipped);
                    rebuilt.extend_from_slice(&tokens[idx + 1..]);
                    return rebuilt.join(" ");
                }
            }
        }
    }
    s.to_string()
}

fn parse_num_unit(s: &str) -> Option<(String, String, usize)> {
    let b = s.as_bytes();
    let mut i = 0;
    while i < b.len() && b[i].is_ascii_digit() {
        i += 1;
    }
    if i == 0 {
        return None;
    }
    if i < b.len() && b[i] == b'.' && i + 1 < b.len() && b[i + 1].is_ascii_digit() {
        i += 1;
        while i < b.len() && b[i].is_ascii_digit() {
            i += 1;
        }
    }
    let num = s[..i].to_string();
    let mut j = i;
    while j < b.len() && b[j].is_ascii_whitespace() {
        j += 1;
    }
    let u_start = j;
    while j < b.len() && b[j].is_ascii_alphabetic() {
        j += 1;
    }
    let unit = &s[u_start..j];
    if matches!(
        unit.to_ascii_lowercase().as_str(),
        "day" | "days" | "week" | "weeks"
    ) {
        Some((num, unit.to_string(), j))
    } else {
        None
    }
}

fn rewrite_wow_allowance(s: &str) -> String {
    let lo = s.to_ascii_lowercase();
    for verb in ["allow ", "add ", "include ", "carry "] {
        if let Some(pos) = lo.find(verb) {
            let left_ok = pos == 0 || !is_word_byte(lo.as_bytes()[pos - 1]);
            if !left_ok {
                continue;
            }
            let after_verb = s[pos + verb.len()..].trim_start();
            if let Some((num, unit, end)) = parse_num_unit(after_verb) {
                let mut rest = after_verb[end..].trim_start();
                if rest.to_ascii_lowercase().starts_with("of ") {
                    rest = rest[3..].trim_start();
                }
                let rest_lo = rest.to_ascii_lowercase();
                let after_wow = if rest_lo.starts_with("waiting on weather") {
                    Some(rest["waiting on weather".len()..].trim_start())
                } else if rest_lo.starts_with("standby") {
                    Some(rest["standby".len()..].trim_start())
                } else {
                    None
                };
                if let Some(aw) = after_wow {
                    let aw_lo = aw.to_ascii_lowercase();
                    let after_prep = if aw_lo.starts_with("on ") {
                        Some(aw[3..].trim_start())
                    } else if aw_lo.starts_with("for ") {
                        Some(aw[4..].trim_start())
                    } else if aw_lo.starts_with("to ") {
                        Some(aw[3..].trim_start())
                    } else {
                        None
                    };
                    if let Some(ap) = after_prep {
                        let target = if ap.to_ascii_lowercase().starts_with("the ") {
                            ap[4..].trim_start()
                        } else {
                            ap
                        };
                        let target = target
                            .trim_end_matches(|c: char| c == '.' || c == '!' || c.is_whitespace());
                        if !target.is_empty() {
                            return format!(
                                "{}add {num} {unit} to the duration of {target}",
                                &s[..pos]
                            );
                        }
                    }
                }
            }
        }
    }
    s.to_string()
}

fn rewrite_vessel_arrives_late(s: &str) -> String {
    let trimmed = s.trim_start();
    let body = if trimmed.to_ascii_lowercase().starts_with("the ") {
        trimmed[4..].trim_start()
    } else {
        trimmed
    };
    let body_lo = body.to_ascii_lowercase();
    for marker in [
        " will arrive ",
        " will be ",
        " arrives ",
        " arrive ",
        " is ",
    ] {
        if let Some(pos) = body_lo.find(marker) {
            let vessel = body[..pos].trim();
            if is_vessel_phrase(vessel) {
                let after = body[pos + marker.len()..].trim_start();
                if let Some((num, unit, end)) = parse_num_unit(after) {
                    let tail = after[end..].trim_start();
                    if tail.to_ascii_lowercase().starts_with("late") {
                        return format!("delay mobilise {vessel} by {num} {unit}");
                    }
                }
            }
        }
    }
    s.to_string()
}

fn rewrite_slips(s: &str) -> String {
    let trimmed = s.trim_start();
    let body = if trimmed.to_ascii_lowercase().starts_with("the ") {
        trimmed[4..].trim_start()
    } else {
        trimmed
    };
    let body_lo = body.to_ascii_lowercase();
    for marker in [" slips ", " slip "] {
        if let Some(pos) = body_lo.find(marker) {
            let subj = body[..pos].trim();
            if subj.is_empty() {
                continue;
            }
            let mut after = body[pos + marker.len()..].trim_start();
            if after.to_ascii_lowercase().starts_with("by ") {
                after = after[3..].trim_start();
            }
            if let Some((num, unit, end)) = parse_num_unit(after) {
                let rem = after[end..]
                    .trim_end_matches(|c: char| c == '.' || c == '!' || c.is_whitespace());
                if rem.is_empty() {
                    let subj_lo = subj.to_ascii_lowercase();
                    if subj_lo.starts_with("mobilise") || subj_lo.starts_with("demobilise") {
                        return format!("delay {subj} by {num} {unit}");
                    }
                    return format!("add {num} {unit} to the duration of {subj}");
                }
            }
        }
    }
    s.to_string()
}

/// Expand word numbers and planner shorthand (`expandShorthand`).
#[must_use]
pub fn expand_shorthand(message: Option<&str>) -> String {
    let mut s = replace_word_nums(message.unwrap_or(""));
    s = replace_short_token(&s, "hlv", "heavy lift vessel");
    s = replace_short_token(&s, "dsv", "dive support vessel");
    s = replace_short_token(&s, "wow", "waiting on weather");
    s = replace_short_token(&s, "demob", "demobilise");
    s = replace_short_token(&s, "mob", "mobilise");
    s = replace_pipelay(&s);
    s = flip_vessel_mob(&s);
    s = rewrite_wow_allowance(&s);
    s = rewrite_vessel_arrives_late(&s);
    s = rewrite_slips(&s);
    s
}

fn stem(w: &str) -> String {
    let x = w.strip_suffix('s').unwrap_or(w);
    if x.len() > 7 {
        x[..7].to_string()
    } else {
        x.to_string()
    }
}

fn is_support_name(name: &str) -> bool {
    let lo = name.to_ascii_lowercase();
    let has_prefix = |p: &str| {
        let b = lo.as_bytes();
        let pb = p.as_bytes();
        for i in 0..b.len() {
            if i + pb.len() <= b.len()
                && &b[i..i + pb.len()] == pb
                && (i == 0 || !is_word_byte(b[i - 1]))
            {
                return true;
            }
        }
        false
    };
    let has_exact = |w: &str| {
        let b = lo.as_bytes();
        let wb = w.as_bytes();
        for i in 0..b.len() {
            if i + wb.len() <= b.len()
                && &b[i..i + wb.len()] == wb
                && (i == 0 || !is_word_byte(b[i - 1]))
                && (i + wb.len() == b.len() || !is_word_byte(b[i + wb.len()]))
            {
                return true;
            }
        }
        false
    };
    has_prefix("mobilis")
        || has_prefix("demobilis")
        || has_exact("transit")
        || has_prefix("load-out")
        || has_prefix("loadout")
        || has_prefix("fabricat")
}

fn support_asked(text: &str) -> bool {
    if is_support_name(text) {
        return true;
    }
    let lo = text.to_ascii_lowercase();
    let b = lo.as_bytes();
    for tok in ["mob", "demob"] {
        let tb = tok.as_bytes();
        for i in 0..b.len() {
            if i + tb.len() <= b.len()
                && &b[i..i + tb.len()] == tb
                && (i == 0 || !is_word_byte(b[i - 1]))
                && (i + tb.len() == b.len() || !is_word_byte(b[i + tb.len()]))
            {
                return true;
            }
        }
    }
    false
}

/// Rank activities by multi-word head-word phrase (`phraseScope`).
/// Returns `Ok(Some(vec))` for matches or `[]` when no multi-word phrase exists,
/// or `None` when a multi-word phrase names something missing from the project.
#[must_use]
pub fn phrase_scope(project: &Value, message: &str) -> Option<Vec<Value>> {
    let acts = project
        .get("activities")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);
    // Strip #mentions
    let mut text = String::with_capacity(message.len());
    let mut chars = message.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '#' {
            text.push(' ');
            while let Some(&nc) = chars.peek() {
                if nc.is_whitespace() {
                    break;
                }
                chars.next();
            }
        } else {
            text.push(c);
        }
    }
    let asked = support_asked(&text);
    let names = acts
        .iter()
        .map(|a| {
            a.get("name")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_lowercase()
        })
        .collect::<Vec<_>>()
        .join(" | ");

    let lo = text.to_lowercase();
    let mut runs: Vec<Vec<String>> = Vec::new();
    let mut run: Vec<String> = Vec::new();
    let mut cur = String::new();
    for c in lo.chars() {
        if c.is_ascii_lowercase() || c == '-' {
            cur.push(c);
        } else {
            if !cur.is_empty() {
                if cur.len() >= 3 && !STOP_WORDS.contains(&cur.as_str()) {
                    run.push(cur.clone());
                } else {
                    if run.len() > 1 {
                        runs.push(std::mem::take(&mut run));
                    } else {
                        run.clear();
                    }
                }
                cur.clear();
            }
        }
    }
    if !cur.is_empty() {
        if cur.len() >= 3 && !STOP_WORDS.contains(&cur.as_str()) {
            run.push(cur);
        } else if run.len() > 1 {
            runs.push(std::mem::take(&mut run));
        } else {
            run.clear();
        }
    }
    if run.len() > 1 {
        runs.push(run);
    }

    if runs
        .iter()
        .any(|r| r.iter().any(|w| !names.contains(&stem(w))))
    {
        return None;
    }
    for words in &runs {
        let stems: Vec<String> = words.iter().map(|w| stem(w)).collect();
        let hits: Vec<Value> = acts
            .iter()
            .filter(|a| {
                let nm = a.get("name").and_then(Value::as_str).unwrap_or("");
                let n = nm.to_lowercase();
                stems.iter().all(|st| n.contains(st)) && (asked || !is_support_name(nm))
            })
            .cloned()
            .collect();
        let phrase = words.join(" ");
        let exact: Vec<Value> = hits
            .iter()
            .filter(|a| {
                a.get("name")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_lowercase()
                    .contains(&phrase)
            })
            .cloned()
            .collect();
        if !hits.is_empty() {
            return Some(if !exact.is_empty() { exact } else { hits });
        }
    }
    if runs.is_empty() {
        Some(Vec::new())
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn expands_shorthand_and_scopes_phrases() {
        assert_eq!(
            expand_shorthand(Some("HLV mob slips ten days")),
            "delay mobilise heavy lift vessel by 10 days"
        );
        assert_eq!(
            expand_shorthand(Some("Allow 2 days WOW on the topside lift.")),
            "add 2 days to the duration of topside lift"
        );
        let proj = json!({
            "activities": [
                {"id": "A1", "name": "Mobilise pile barge"},
                {"id": "A2", "name": "Pile installation and grouting"},
                {"id": "A3", "name": "Pile cap concrete"}
            ]
        });
        let hits = phrase_scope(&proj, "extend pile installation by 3 days");
        assert_eq!(hits.as_ref().map(Vec::len), Some(1));
        assert_eq!(
            hits.as_ref()
                .and_then(|v| v.first())
                .and_then(|a| a["id"].as_str()),
            Some("A2")
        );
    }
}
