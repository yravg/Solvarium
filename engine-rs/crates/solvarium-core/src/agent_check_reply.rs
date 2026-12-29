//! Pure Rust port of `app/src/agent/checkReply.ts`.
//!
//! Verifies that every numeric claim in a short agent reply matches the open project's
//! CPM schedule facts (`makespan`, ISO finish date, activity count, activity `dur`/`ES`/`EF`/`TF`).

use std::collections::HashMap;

use serde_json::Value;

const BLOCKED: &str =
    "I could not verify the numbers in this answer. Check the current schedule before using them.";

/// Strip zero-width characters (`\u{200B}..=\u{200D}`, `\u{FEFF}`).
fn strip_zero_width(s: &str) -> String {
    s.chars()
        .filter(|&c| !matches!(c, '\u{200B}'..='\u{200D}' | '\u{FEFF}'))
        .collect()
}

/// Remove standalone `F\d{2,3}` screen IDs before testing for numeric digits.
fn strip_f_codes(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = String::with_capacity(s.len());
    let mut i = 0;
    while i < bytes.len() {
        let left_bound = i == 0 || !bytes[i - 1].is_ascii_alphanumeric() && bytes[i - 1] != b'_';
        if left_bound && bytes[i] == b'F' {
            let mut j = i + 1;
            while j < bytes.len() && bytes[j].is_ascii_digit() {
                j += 1;
            }
            let dlen = j - (i + 1);
            let right_bound =
                j == bytes.len() || (!bytes[j].is_ascii_alphanumeric() && bytes[j] != b'_');
            if (2..=3).contains(&dlen) && right_bound {
                i = j;
                continue;
            }
        }
        let ch = s[i..].chars().next().unwrap_or('\0');
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

fn has_unicode_number(s: &str) -> bool {
    strip_f_codes(s).chars().any(char::is_numeric)
}

fn finish_day_of(makespan: f64) -> i64 {
    let m = makespan.trunc() as i64;
    if m > 0 { m - 1 } else { 0 }
}

/// Convert `start_iso` + `day_offset` to `YYYY-MM-DD` (civil calendar arithmetic).
#[must_use]
pub fn iso_of(day_offset: i64, start_iso: Option<&str>) -> Option<String> {
    let s = start_iso?.trim();
    if s.len() < 10 {
        return None;
    }
    let y: i64 = s.get(0..4)?.parse().ok()?;
    let m: i64 = s.get(5..7)?.parse().ok()?;
    let d: i64 = s.get(8..10)?.parse().ok()?;
    if s.as_bytes().get(4) != Some(&b'-') || s.as_bytes().get(7) != Some(&b'-') {
        return None;
    }
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    let days = civil_to_days(y, m, d) + day_offset;
    let (ny, nm, nd) = days_to_civil(days);
    Some(format!("{ny:04}-{nm:02}-{nd:02}"))
}

fn civil_to_days(y: i64, m: i64, d: i64) -> i64 {
    let y = y - i64::from(m <= 2);
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

fn days_to_civil(z: i64) -> (i64, i64, i64) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = mp + if mp < 10 { 3 } else { -9 };
    (y + i64::from(m <= 2), m, d)
}

fn split_clauses(s: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let bytes = s.as_bytes();
    let mut start = 0;
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'\n' || bytes[i] == b';' {
            out.push(&s[start..i]);
            i += 1;
            start = i;
        } else if bytes[i] == b'.' && i + 1 < bytes.len() && bytes[i + 1].is_ascii_whitespace() {
            out.push(&s[start..i]);
            i += 1;
            while i < bytes.len() && bytes[i].is_ascii_whitespace() {
                i += 1;
            }
            start = i;
        } else {
            i += 1;
        }
    }
    if start <= bytes.len() {
        out.push(&s[start..]);
    }
    out
}

fn parse_finish_prefix(lo: &str) -> Option<&str> {
    let rest = lo
        .strip_prefix("cpm finish")
        .or_else(|| lo.strip_prefix("project finish"))
        .or_else(|| lo.strip_prefix("schedule finish"))?;
    let rest = rest.strip_prefix("es").unwrap_or(rest);
    let rest = rest
        .strip_prefix(" is")
        .or_else(|| rest.strip_prefix(" on"))
        .or_else(|| rest.strip_prefix(':'))
        .unwrap_or(rest);
    rest.strip_prefix(' ')
}

fn is_valid_id_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '-')
}

fn match_field_line(line: &str) -> Option<(&str, &str, i64, bool)> {
    let s = line.strip_prefix('#').unwrap_or(line);
    let id_end = s.find(|c: char| !is_valid_id_char(c))?;
    if id_end == 0 {
        return None;
    }
    let id = &s[..id_end];
    let after_id = &s[id_end..];
    if !after_id.starts_with(':') && !after_id.starts_with(' ') {
        return None;
    }
    let rest = after_id.trim_start_matches([':', ' ']);
    let rest_lo = rest.to_ascii_lowercase();
    let (field, after_field) = if let Some(r) = rest_lo.strip_prefix("duration") {
        ("DURATION", r)
    } else if let Some(r) = rest_lo.strip_prefix("es") {
        ("ES", r)
    } else if let Some(r) = rest_lo.strip_prefix("ef") {
        ("EF", r)
    } else {
        let r = rest_lo.strip_prefix("tf")?;
        ("TF", r)
    };
    let after_field = after_field
        .strip_prefix(" is")
        .or_else(|| after_field.strip_prefix(':'))
        .unwrap_or(after_field);
    let after_field = after_field.strip_prefix(' ')?;
    let (num_str, has_wd) = if let Some(n) = after_field.strip_suffix(" wd") {
        (n, true)
    } else {
        (after_field, false)
    };
    let val: i64 = num_str.parse().ok()?;
    Some((id, field, val, has_wd))
}

fn match_takes_line(line: &str) -> Option<(&str, i64, Option<i64>)> {
    let s = line.strip_prefix('#').unwrap_or(line);
    let id_end = s.find(|c: char| !is_valid_id_char(c))?;
    if id_end == 0 {
        return None;
    }
    let id = &s[..id_end];
    let rest = &s[id_end..];
    let rest_lo = rest.to_ascii_lowercase();
    let takes_pos = rest_lo.find("takes ")?;
    // Ensure word boundary before "takes" and no digits between id and "takes"
    let prefix = &rest_lo[..takes_pos];
    if prefix.chars().any(|c| c.is_ascii_digit()) {
        return None;
    }
    if takes_pos > 0 && prefix.as_bytes()[takes_pos - 1].is_ascii_alphanumeric() {
        return None;
    }
    let after_takes = &rest_lo[takes_pos + 6..];
    let dur_end = after_takes.find(|c: char| !c.is_ascii_digit())?;
    if dur_end == 0 {
        return None;
    }
    let dur: i64 = after_takes[..dur_end].parse().ok()?;
    let after_dur = &after_takes[dur_end..];
    let after_days = after_dur
        .strip_prefix(" working days")
        .or_else(|| after_dur.strip_prefix(" days"))?;
    if after_days.is_empty() {
        return Some((id, dur, None));
    }
    let after_has = after_days.strip_prefix(" and has ")?;
    let mut tf_end = 0;
    let ab = after_has.as_bytes();
    if ab.first() == Some(&b'-') {
        tf_end = 1;
    }
    let digits_start = tf_end;
    while tf_end < ab.len() && ab[tf_end].is_ascii_digit() {
        tf_end += 1;
    }
    if tf_end == digits_start {
        return None;
    }
    let tf: i64 = after_has[..tf_end].parse().ok()?;
    let tail = &after_has[tf_end..];
    if matches!(
        tail,
        " working days of total float"
            | " working days of float"
            | " days of total float"
            | " days of float"
    ) {
        Some((id, dur, Some(tf)))
    } else {
        None
    }
}

/// Verify numeric statements in `text` against `project` and `cpm`.
/// Returns `None` when every numeric statement is verified (or there are no numbers),
/// or `Some(warning)` when any number cannot be verified.
#[must_use]
pub fn check_reply(
    text: &str,
    project: Option<&Value>,
    cpm: Option<&Value>,
    start: Option<&str>,
) -> Option<String> {
    let clean = strip_zero_width(text);
    if !has_unicode_number(&clean) {
        return None;
    }
    let acts = project
        .and_then(|p| p.get("activities"))
        .and_then(Value::as_array)
        .filter(|a| !a.is_empty());
    let Some(acts) = acts else {
        return Some(BLOCKED.to_string());
    };
    let Some(cpm) = cpm else {
        return Some(BLOCKED.to_string());
    };
    let ok = cpm.get("ok").and_then(Value::as_bool).unwrap_or(false);
    let has_facts = cpm
        .get("facts")
        .is_some_and(|v| !v.is_null() && v != &Value::Bool(false));
    let has_head = cpm
        .get("head")
        .is_some_and(|v| !v.is_null() && v != &Value::Bool(false));
    let makespan = cpm.get("makespan").and_then(Value::as_f64);
    let Some(makespan) = makespan.filter(|m| ok && !has_facts && !has_head && m.is_finite()) else {
        return Some(BLOCKED.to_string());
    };

    let finish = iso_of(finish_day_of(makespan), start);
    let mut facts: HashMap<String, &Value> = HashMap::with_capacity(acts.len());
    for a in acts {
        if let Some(id) = a.get("id") {
            let k = match id {
                Value::String(s) => s.clone(),
                Value::Number(n) => n.to_string(),
                _ => continue,
            };
            facts.insert(k, a);
        }
    }

    for raw in split_clauses(&clean) {
        let trimmed = raw.trim();
        let trimmed = trimmed.strip_suffix('.').unwrap_or(trimmed);
        let line = trimmed.replace("**", "");
        if !has_unicode_number(&line) {
            continue;
        }
        let lo = line.to_ascii_lowercase();
        if let Some(after) = parse_finish_prefix(&lo) {
            if let Some(day_str) = after.strip_prefix("day ")
                && let Ok(d) = day_str.parse::<f64>()
                && (d - makespan).abs() < f64::EPSILON
            {
                continue;
            }
            if after.len() == 10 && finish.as_deref() == Some(after) {
                continue;
            }
        }
        if let Some(cnt_str) = lo.strip_suffix(" activities")
            && let Ok(n) = cnt_str.parse::<usize>()
            && n == acts.len()
        {
            continue;
        }
        if let Some((id, field, val, has_wd)) = match_field_line(&line)
            && let Some(act) = facts.get(id)
        {
            let is_dur = field == "DURATION";
            let actual = if is_dur {
                act.get("dur").and_then(Value::as_f64)
            } else {
                cpm.get(field)
                    .and_then(|m| m.get(id))
                    .and_then(Value::as_f64)
            };
            if (is_dur || !has_wd) && actual.is_some_and(|v| (v - val as f64).abs() < f64::EPSILON)
            {
                continue;
            }
        }
        if let Some((id, dur, tf)) = match_takes_line(&line)
            && let Some(act) = facts.get(id)
        {
            let act_dur = act.get("dur").and_then(Value::as_f64);
            let dur_ok = act_dur.is_some_and(|v| (v - dur as f64).abs() < f64::EPSILON);
            let tf_ok = match tf {
                None => true,
                Some(t) => cpm
                    .get("TF")
                    .and_then(|m| m.get(id))
                    .and_then(Value::as_f64)
                    .is_some_and(|v| (v - t as f64).abs() < f64::EPSILON),
            };
            if dur_ok && tf_ok {
                continue;
            }
        }

        let ms_str = if (makespan.fract()).abs() < f64::EPSILON {
            format!("{}", makespan as i64)
        } else {
            format!("{makespan}")
        };
        let fin_suffix = finish
            .as_deref()
            .map(|f| format!(" ({f})"))
            .unwrap_or_default();
        return Some(format!(
            "{BLOCKED} Engine: CPM finish day {ms_str}{fin_suffix}."
        ));
    }

    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn verifies_good_reply_and_blocks_hallucinated_number() {
        let proj = json!({
            "activities": [
                { "id": "A1", "dur": 5 },
                { "id": "A2", "dur": 3 }
            ]
        });
        let cpm = json!({
            "ok": true,
            "makespan": 8,
            "ES": { "A1": 0, "A2": 5 },
            "EF": { "A1": 5, "A2": 8 },
            "TF": { "A1": 0, "A2": 0 }
        });
        assert_eq!(
            check_reply(
                "CPM finish is day 8; 2 activities. A1 takes 5 working days and has 0 days of total float.",
                Some(&proj),
                Some(&cpm),
                Some("2026-01-01")
            ),
            None
        );
        let bad = check_reply(
            "CPM finish is day 99.",
            Some(&proj),
            Some(&cpm),
            Some("2026-01-01"),
        );
        assert_eq!(
            bad.as_deref(),
            Some(
                "I could not verify the numbers in this answer. Check the current schedule before using them. Engine: CPM finish day 8 (2026-01-08)."
            )
        );
        assert_eq!(check_reply("Open F220 for help.", None, None, None), None);
    }
}
