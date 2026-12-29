//! Pure Rust port of `app/src/agent/analysisLive.ts`.
//!
//! Pure live-analysis helpers: risk-register what-if edits (`register_edit`),
//! natural-language fragnet drafting (`draft_fragnet`), pasted/free-text progress
//! parsing (`parse_progress`), and 4-section QSRA report generation (`qsra_report`).

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::agent_context_read::add_days_iso;
use crate::agent_progress_files::dmy;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RegisterEditResult {
    pub register: Vec<Value>,
    pub changes: Vec<String>,
    pub unknown: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DraftFragnetResult {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub host_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub after: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ev: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub need: Option<Vec<String>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedProgressResult {
    pub rows: Vec<Value>,
    pub bad: Vec<String>,
    pub status_day: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct QsraReportSections {
    pub changed: Vec<String>,
    pub impact: Vec<String>,
    pub assumptions: Vec<String>,
    pub actions: Vec<String>,
}

fn contains_ci_word(haystack: &str, word: &str) -> bool {
    let h = haystack.to_ascii_lowercase();
    let w = word.to_ascii_lowercase();
    let hb = h.as_bytes();
    let mut start = 0;
    while let Some(pos) = h[start..].find(&w) {
        let abs = start + pos;
        let end = abs + w.len();
        let left = abs == 0 || !hb[abs - 1].is_ascii_alphanumeric();
        let right = end == hb.len() || !hb[end].is_ascii_alphanumeric();
        if left && right {
            return true;
        }
        start = abs + 1;
    }
    false
}

/// Apply what-if edits (`"R-03 probability 40%"`, `"without R-05"`) to a risk register copy.
#[must_use]
pub fn register_edit(q: &str, register: &[Value]) -> RegisterEditResult {
    let lo = q.to_ascii_lowercase();
    let mut changes = Vec::new();
    let mut out = Vec::with_capacity(register.len());
    let mut have = HashSet::with_capacity(register.len());

    for r in register {
        let id = r.get("id").and_then(Value::as_str).unwrap_or("");
        let id_lo = id.to_ascii_lowercase();
        have.insert(id_lo.clone());

        let removed = ["remove ", "close ", "without ", "drop "].iter().any(|v| {
            lo.contains(&format!("{v}{id_lo}")) || lo.contains(&format!("{v}risk {id_lo}"))
        }) && contains_ci_word(&lo, &id_lo);

        if removed {
            changes.push(format!("{id} removed"));
            let mut copy = r.clone();
            if let Some(obj) = copy.as_object_mut() {
                obj.insert("status".to_string(), Value::String("closed".to_string()));
            }
            out.push(copy);
            continue;
        }

        // Look for "<id> ... <num>%" within same clause (no '.' or ';')
        let mut updated = None;
        if let Some(pos) = lo.find(&id_lo) {
            let after = &lo[pos + id_lo.len()..];
            let clause_end = after.find(['.', ';']).unwrap_or(after.len());
            let clause = &after[..clause_end];
            if let Some(pct_pos) = clause.find('%') {
                let before_pct = clause[..pct_pos].trim_end();
                let digits_rev: String = before_pct
                    .chars()
                    .rev()
                    .take_while(char::is_ascii_digit)
                    .collect();
                let digits: String = digits_rev.chars().rev().collect();
                if let Ok(p) = digits.parse::<u64>() {
                    let prev_prob = r.get("prob").and_then(Value::as_u64).unwrap_or(0);
                    if p <= 100 && p != prev_prob {
                        changes.push(format!("{id} probability {prev_prob}% → {p}%"));
                        let mut copy = r.clone();
                        if let Some(obj) = copy.as_object_mut() {
                            obj.insert("prob".to_string(), json!(p));
                        }
                        updated = Some(copy);
                    }
                }
            }
        }
        out.push(updated.unwrap_or_else(|| r.clone()));
    }

    // Find unknown R-\d+ mentions
    let mut unknown = Vec::new();
    let bytes = q.as_bytes();
    let mut i = 0;
    while i + 2 < bytes.len() {
        let left_ok = i == 0 || !bytes[i - 1].is_ascii_alphanumeric();
        if left_ok
            && matches!(bytes[i], b'R' | b'r')
            && bytes[i + 1] == b'-'
            && bytes[i + 2].is_ascii_digit()
        {
            let mut j = i + 2;
            while j < bytes.len() && bytes[j].is_ascii_digit() {
                j += 1;
            }
            let right_ok = j == bytes.len() || !bytes[j].is_ascii_alphanumeric();
            if right_ok {
                let tok = &q[i..j];
                if !have.contains(&tok.to_ascii_lowercase())
                    && !unknown.iter().any(|x: &String| x == tok)
                {
                    unknown.push(tok.to_string());
                }
                i = j;
                continue;
            }
        }
        i += 1;
    }

    RegisterEditResult {
        register: out,
        changes,
        unknown,
    }
}

fn find_dmy_date(s: &str) -> Option<(usize, usize, String)> {
    let bytes = s.as_bytes();
    let n = bytes.len();
    let mut i = 0;
    while i < n {
        if bytes[i].is_ascii_digit() && (i == 0 || !bytes[i - 1].is_ascii_digit()) {
            let mut j = i;
            while j < n && (bytes[j].is_ascii_digit() || matches!(bytes[j], b'/' | b'.' | b'-')) {
                j += 1;
            }
            let cand = &s[i..j];
            let sep = if cand.contains('/') {
                '/'
            } else if cand.contains('.') {
                '.'
            } else if cand.contains('-') {
                '-'
            } else {
                i = j;
                continue;
            };
            let parts: Vec<&str> = cand.split(sep).collect();
            if parts.len() == 3
                && (1..=2).contains(&parts[0].len())
                && (1..=2).contains(&parts[1].len())
                && (parts[2].len() == 2 || parts[2].len() == 4)
                && parts.iter().all(|p| p.bytes().all(|b| b.is_ascii_digit()))
            {
                let d: u32 = parts[0].parse().unwrap_or(0);
                let mo: u32 = parts[1].parse().unwrap_or(0);
                let y_raw: u32 = parts[2].parse().unwrap_or(0);
                let y = if parts[2].len() == 2 {
                    2000 + y_raw
                } else {
                    y_raw
                };
                if (1..=31).contains(&d) && (1..=12).contains(&mo) {
                    return Some((i, j, format!("{y:04}-{mo:02}-{d:02}")));
                }
            }
            i = j;
        } else {
            i += 1;
        }
    }
    None
}

fn days_between_iso(a: &str, b: &str) -> i64 {
    let parse = |s: &str| -> Option<i64> {
        if !s.is_ascii() || s.len() < 10 {
            return None;
        }
        let y: i64 = s[0..4].parse().ok()?;
        let m: i64 = s[5..7].parse().ok()?;
        let d: i64 = s[8..10].parse().ok()?;
        let y = y - i64::from(m <= 2);
        let era = y.div_euclid(400);
        let yoe = y - era * 400;
        let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d - 1;
        let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
        Some(era * 146_097 + doe - 719_468)
    };
    match (parse(a), parse(b)) {
        (Some(da), Some(db)) => db - da,
        _ => 0,
    }
}

fn act_in<'a>(text: &str, project: &'a Value, after_kws: Option<&[&str]>) -> Option<&'a Value> {
    let acts = project.get("activities").and_then(Value::as_array)?;
    let mut by: HashMap<String, &Value> = HashMap::with_capacity(acts.len());
    for a in acts {
        if let Some(id) = a.get("id").and_then(Value::as_str) {
            by.insert(id.to_ascii_lowercase(), a);
        }
    }
    let lo = text.to_ascii_lowercase();
    if let Some(kws) = after_kws {
        let toks: Vec<&str> = lo
            .split(|c: char| !(c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-')))
            .filter(|s| !s.is_empty())
            .collect();
        for i in 0..toks.len().saturating_sub(1) {
            if kws.contains(&toks[i]) {
                let w = toks[i + 1].trim_end_matches(['.', '-']);
                if let Some(a) = by.get(w) {
                    return Some(*a);
                }
            }
        }
    } else {
        for raw in lo.split(|c: char| !(c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-')))
        {
            let w = raw.trim_end_matches(['.', '-']);
            if let Some(a) = by.get(w) {
                return Some(*a);
            }
        }
    }
    let mut name_hits = Vec::new();
    for a in acts {
        if let Some(nm) = a.get("name").and_then(Value::as_str)
            && nm.chars().count() > 3
            && lo.contains(&nm.to_ascii_lowercase())
        {
            name_hits.push(a);
        }
    }
    if name_hits.len() == 1 {
        Some(name_hits[0])
    } else {
        None
    }
}

/// Draft a one-activity fragnet from `"fragnet: late steel delivery, 8 days before A1120 on 14/10/2024"`.
#[must_use]
pub fn draft_fragnet(q: &str, project: &Value, start_date: &str) -> DraftFragnetResult {
    let date_hit = find_dmy_date(q);
    let s = if let Some((a, b, _)) = &date_hit {
        format!("{} {}", &q[..*a], &q[*b..])
    } else {
        q.to_string()
    };
    let s_lo = s.to_ascii_lowercase();
    let dur_match = find_dur_wd(&s_lo);
    let host = act_in(&s, project, Some(&["before", "after"])).or_else(|| {
        let stripped = match &dur_match {
            Some((_, a, b)) => format!("{} {}", &s[..*a], &s[*b..]),
            None => s.clone(),
        };
        act_in(&stripped, project, None)
    });

    let mut need = Vec::new();
    if dur_match.is_none() {
        need.push("the delay in working days".to_string());
    }
    if host.is_none() {
        need.push("the activity it holds up".to_string());
    }
    let (Some((dur, _, _)), Some(host)) = (dur_match, host) else {
        return DraftFragnetResult {
            host_id: None,
            after: None,
            ev: None,
            need: Some(need),
        };
    };
    let host_id = host
        .get("id")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let after = contains_ci_word(&s_lo, &format!("after {}", host_id.to_ascii_lowercase()));

    let mut title = "Delay event".to_string();
    if let Some(fpos) = s_lo.find("fragnet") {
        let mut rest = s[fpos + 7..].trim_start();
        if let Some(r) = rest.strip_prefix(':').or_else(|| rest.strip_prefix("for ")) {
            rest = r.trim_start();
        }
        let stop = rest.find(',').unwrap_or_else(|| {
            find_dur_wd(&rest.to_ascii_lowercase())
                .map(|(_, a, _)| a)
                .unwrap_or(rest.len())
        });
        let raw_t = rest[..stop].trim();
        let cleaned = raw_t
            .strip_prefix("the ")
            .or_else(|| raw_t.strip_prefix("The "))
            .or_else(|| raw_t.strip_prefix("a "))
            .or_else(|| raw_t.strip_prefix("an "))
            .unwrap_or(raw_t)
            .trim();
        if !cleaned.is_empty() {
            title = cleaned.to_string();
        }
    }

    let mut ties = Vec::new();
    if after {
        ties.push(json!({ "from": host_id, "to": "F1", "type": "FS", "lag": 0 }));
        if let Some(acts) = project.get("activities").and_then(Value::as_array) {
            for a in acts {
                if a.get("preds").and_then(Value::as_array).is_some_and(|ps| {
                    ps.iter()
                        .any(|l| l.get("id").and_then(Value::as_str) == Some(host_id.as_str()))
                }) {
                    let to_id = a.get("id").and_then(Value::as_str).unwrap_or("");
                    ties.push(json!({ "from": "F1", "to": to_id, "type": "FS", "lag": 0 }));
                }
            }
        }
    } else {
        if let Some(preds) = host.get("preds").and_then(Value::as_array) {
            for l in preds {
                if let Some(pid) = l.get("id").and_then(Value::as_str) {
                    ties.push(json!({ "from": pid, "to": "F1", "type": "FS", "lag": 0 }));
                }
            }
        }
        ties.push(json!({ "from": "F1", "to": host_id, "type": "FS", "lag": 0 }));
    }

    let ev_date = match date_hit {
        Some((_, _, iso)) => iso,
        None => add_days_iso(
            start_date,
            project.get("dataDate").and_then(Value::as_i64).unwrap_or(0),
        ),
    };

    DraftFragnetResult {
        host_id: Some(host_id),
        after: Some(after),
        ev: Some(json!({
            "id": "DRAFT",
            "title": title,
            "date": ev_date,
            "tag": "neutral",
            "fragnet": {
                "acts": [{ "id": "F1", "name": title, "dur": dur }],
                "links": [],
                "ties": ties
            }
        })),
        need: None,
    }
}

fn find_dur_wd(lo: &str) -> Option<(u64, usize, usize)> {
    let bytes = lo.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i].is_ascii_digit() && (i == 0 || !bytes[i - 1].is_ascii_alphanumeric()) {
            let start = i;
            while i < bytes.len() && bytes[i].is_ascii_digit() {
                i += 1;
            }
            let Ok(n) = lo[start..i].parse::<u64>() else {
                continue;
            };
            let rest = &lo[i..];
            let trimmed = rest.trim_start();
            let ws = rest.len() - trimmed.len();
            for unit in ["working days", "working day", "days", "day", "wd", "d"] {
                if let Some(after_u) = trimmed.strip_prefix(unit)
                    && after_u
                        .as_bytes()
                        .first()
                        .is_none_or(|b| !b.is_ascii_alphanumeric())
                {
                    return Some((n, start, i + ws + unit.len()));
                }
            }
        } else {
            i += 1;
        }
    }
    None
}

/// Parse free-text progress lines (`"as of 14/10/2024: A10 75%; A20 started 10/10/2024"`).
#[must_use]
pub fn parse_progress_free_text(
    text: &str,
    project: &Value,
    start_date: &str,
) -> ParsedProgressResult {
    let lo = text.to_ascii_lowercase();
    let mut sd_day: Option<i64> = None;
    let mut body = text.to_string();
    for kw in ["as of", "as at", "status date", "data date"] {
        if let Some(pos) = lo.find(kw) {
            let tail = &text[pos + kw.len()..];
            if let Some((da, db, iso)) = find_dmy_date(tail) {
                sd_day = Some(days_between_iso(start_date, &iso));
                let full_end = pos + kw.len() + db;
                let _ = da;
                body = format!("{} {}", &text[..pos], &text[full_end..]);
                break;
            }
        }
    }
    if let Some(colon) = body.find(':')
        && body[..colon].to_ascii_lowercase().contains("progress")
    {
        body = body[colon + 1..].to_string();
    }

    let mut rows = Vec::new();
    let mut bad = Vec::new();
    let mut last_day: i64 = -1;

    for raw_seg in body.split(['\n', ';']) {
        let seg = raw_seg.trim();
        if seg.is_empty() {
            continue;
        }
        let seg_lo = seg.to_ascii_lowercase();
        let has_cue = seg.chars().any(|c| c.is_ascii_digit())
            || seg_lo.contains("start")
            || seg_lo.contains("finish")
            || seg_lo.contains("complete");
        if !has_cue {
            continue;
        }
        let Some(act) = act_in(seg, project, None) else {
            bad.push(seg.to_string());
            continue;
        };
        let aid = act
            .get("id")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let mut row = serde_json::Map::new();
        row.insert("id".to_string(), Value::String(aid));
        row.insert("source".to_string(), Value::String("user".to_string()));

        if let Some(pos) = seg_lo.find("start")
            && let Some((_, _, iso)) = find_dmy_date(&seg[pos..])
        {
            let d = days_between_iso(start_date, &iso);
            last_day = last_day.max(d);
            row.insert("actStart".to_string(), json!(d));
        }
        let mut has_fi = false;
        for kw in ["finish", "complete"] {
            if let Some(pos) = seg_lo.find(kw)
                && let Some((_, _, iso)) = find_dmy_date(&seg[pos..])
            {
                let d = days_between_iso(start_date, &iso);
                last_day = last_day.max(d);
                row.insert("actFinish".to_string(), json!(d + 1));
                has_fi = true;
                break;
            }
        }
        if let Some(pct_pos) = seg.find('%') {
            let before = seg[..pct_pos].trim_end();
            let rev: String = before
                .chars()
                .rev()
                .take_while(|c| c.is_ascii_digit() || *c == '.')
                .collect();
            let num_s: String = rev.chars().rev().collect();
            if let Ok(pc) = num_s.parse::<f64>() {
                row.insert("pct".to_string(), json!(pc));
            }
        } else if has_fi
            || seg_lo.contains("finished")
            || seg_lo.contains("completed")
            || seg_lo.contains("complete")
        {
            row.insert("pct".to_string(), json!(100));
        }

        if row.len() > 2 {
            rows.push(Value::Object(row));
        } else {
            bad.push(seg.to_string());
        }
    }

    let dd_proj = project.get("dataDate").and_then(Value::as_i64).unwrap_or(0);
    let status_day = sd_day.or(if last_day >= 0 {
        Some(last_day)
    } else if dd_proj > 0 {
        Some(dd_proj)
    } else {
        None
    });

    ParsedProgressResult {
        rows,
        bad,
        status_day,
    }
}

/// Build the 4-section QSRA report (`changed`, `impact`, `assumptions`, `actions`).
#[must_use]
#[allow(clippy::too_many_arguments)]
pub fn qsra_report(
    sim: &Value,
    det_ef: i64,
    ranges_count: usize,
    fixed_count: usize,
    events: &[Value],
    groups_count: usize,
    cv_delta: f64,
    cv_window: u64,
    cv_converged: bool,
    changes: &[String],
    prev: Option<&Value>,
    contract: Option<&Value>,
) -> QsraReportSections {
    let d_lbl = |n: i64| {
        format!(
            "{} d {}",
            n.unsigned_abs(),
            if n < 0 { "earlier" } else { "later" }
        )
    };
    let pc = |x: f64| (x * 100.0).round() as i64;
    let raw80 = sim["raw"]["80"].as_i64().unwrap_or(0);
    let p80 = sim["p80"].as_str().unwrap_or("");
    let p50 = sim["p50"].as_str().unwrap_or("");
    let p90 = sim["p90"].as_str().unwrap_or("");
    let gap = raw80 - det_ef;
    let move_prev = prev
        .and_then(|p| {
            p.get("raw")
                .and_then(|r| r.get("80"))
                .and_then(Value::as_i64)
        })
        .map(|pr| raw80 - pr);

    let mut changed = vec![if !changes.is_empty() {
        format!("Risk register (what-if): {}.", changes.join(", "))
    } else if prev.is_some() {
        "No change to the risk register since the earlier assessment.".to_string()
    } else {
        "This is the first assessment of this revision: there is no earlier run to compare with."
            .to_string()
    }];
    if let Some(mv) = move_prev {
        let prev_p80 = prev
            .and_then(|p| p.get("p80").and_then(Value::as_str))
            .unwrap_or("");
        if mv != 0 {
            changed.push(format!(
                "P80 moves from {prev_p80} to {p80}, {}.",
                d_lbl(mv)
            ));
        } else {
            changed.push(format!("P80 stays the same: {p80}."));
        }
    }

    let mut impact = vec![format!(
        "P80 finish {p80}, {}; P50 {p50}, P90 {p90}.",
        if gap != 0 {
            format!("{} than the deterministic finish", d_lbl(gap))
        } else {
            "equal to the deterministic finish".to_string()
        }
    )];
    if let Some(c) = contract {
        if let Some(p_con) = c.get("pContract").and_then(Value::as_f64) {
            let c_iso = c.get("contract").and_then(Value::as_str).unwrap_or("");
            impact.push(format!(
                "Chance of meeting the contract date {}: {} %.",
                dmy(c_iso),
                pc(p_con)
            ));
        } else {
            impact.push(
                "No contract date is set, so the chance of meeting a target cannot be stated."
                    .to_string(),
            );
        }
        if let Some(p_ld) = c.get("pLd").and_then(Value::as_f64) {
            let ld_iso = c.get("ld").and_then(Value::as_str).unwrap_or("");
            impact.push(format!(
                "Chance of finishing by the LD date {}: {} %.",
                dmy(ld_iso),
                pc(p_ld)
            ));
        }
    } else {
        impact.push(
            "No contract date is set, so the chance of meeting a target cannot be stated."
                .to_string(),
        );
    }

    let delta_r = (cv_delta * 10.0).round() / 10.0;
    let delta_s = if delta_r.fract().abs() < f64::EPSILON {
        format!("{}", delta_r as i64)
    } else {
        format!("{delta_r}")
    };
    let assumptions = vec![
        format!(
            "{ranges_count} duration range{} sampled; {fixed_count} open activit{} without a range keep{} the planned duration.",
            if ranges_count == 1 { "" } else { "s" },
            if fixed_count == 1 { "y" } else { "ies" },
            if fixed_count == 1 { "s" } else { "" },
        ),
        if events.is_empty() {
            "No risk event is in the run: duration uncertainty only.".to_string()
        } else {
            let ev_list = events
                .iter()
                .map(|e| {
                    format!(
                        "{} {}%",
                        e["id"].as_str().unwrap_or(""),
                        pc(e["prob"].as_f64().unwrap_or(0.0))
                    )
                })
                .collect::<Vec<_>>()
                .join(", ");
            format!("Risk figures are the planner's estimates: {ev_list}.")
        },
        if groups_count > 0 {
            format!(
                "{groups_count} correlation group{}: check the coefficients.",
                if groups_count == 1 { "" } else { "s" }
            )
        } else {
            "No correlation between durations: the draws are independent, which narrows the spread."
                .to_string()
        },
        format!(
            "P80 is stable to ± {delta_s} wd over the last {cv_window} iterations{}.",
            if cv_converged { "" } else { " (not converged)" }
        ),
    ];

    let mut actions = Vec::new();
    if let Some(crit) = sim.get("crit").and_then(Value::as_array) {
        let top: Vec<String> = crit
            .iter()
            .take(3)
            .filter_map(|c| {
                let s = c.get(1).and_then(Value::as_f64).unwrap_or(0.0);
                if s > 0.0 {
                    Some(format!(
                        "{} (critical in {} % of iterations)",
                        c.get(0).and_then(Value::as_str).unwrap_or(""),
                        pc(s)
                    ))
                } else {
                    None
                }
            })
            .collect();
        if !top.is_empty() {
            actions.push(format!(
                "Review {}: these decide the finish.",
                top.join(", ")
            ));
        }
    }
    if let Some(worst) = events.iter().max_by(|a, b| {
        let ea = a["prob"].as_f64().unwrap_or(0.0) * a["ml"].as_f64().unwrap_or(0.0);
        let eb = b["prob"].as_f64().unwrap_or(0.0) * b["ml"].as_f64().unwrap_or(0.0);
        ea.partial_cmp(&eb).unwrap_or(std::cmp::Ordering::Equal)
    }) {
        actions.push(format!(
            "Mitigate {} first: the largest expected delay ({}% × {} wd most likely).",
            worst["id"].as_str().unwrap_or(""),
            pc(worst["prob"].as_f64().unwrap_or(0.0)),
            worst["ml"].as_i64().unwrap_or(0)
        ));
    }
    if !cv_converged {
        actions.push("Run again with more iterations before deciding.".to_string());
    }
    actions.push(if !changes.is_empty() {
        "This what-if is not saved: enter the change in Risk · Register and run there to make it the assessment of record.".to_string()
    } else {
        "Ask for this report again after the next register or schedule change: it reruns and compares with this run.".to_string()
    });

    QsraReportSections {
        changed,
        impact,
        assumptions,
        actions,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn edits_register_drafts_fragnet_and_parses_progress() {
        let reg = vec![
            json!({ "id": "R-03", "prob": 20, "status": "open" }),
            json!({ "id": "R-05", "prob": 50, "status": "open" }),
        ];
        let ed = register_edit("R-03 probability 40% without R-05 and R-99", &reg);
        assert_eq!(ed.changes.len(), 2);
        assert_eq!(ed.unknown, vec!["R-99"]);

        let proj = json!({
            "dataDate": 0,
            "activities": [
                { "id": "A10", "name": "Excavation", "dur": 5, "preds": [] },
                { "id": "A20", "name": "Steel", "dur": 8, "preds": [{ "id": "A10" }] }
            ]
        });
        let dr = draft_fragnet(
            "fragnet: late steel delivery, 8 days before A20 on 14/10/2024",
            &proj,
            "2024-10-01",
        );
        assert!(dr.need.is_none());
        assert_eq!(dr.ev.as_ref().unwrap()["date"], "2024-10-14");

        let pr = parse_progress_free_text(
            "record progress as of 14/10/2024: A10 75%; A20 started 10/10/2024",
            &proj,
            "2024-10-01",
        );
        assert_eq!(pr.rows.len(), 2);
        assert_eq!(pr.status_day, Some(13));
    }
}
