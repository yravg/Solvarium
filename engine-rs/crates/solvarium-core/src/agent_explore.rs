//! Pure Rust port of `app/src/agent/workflow/explore.js`.
//!
//! Covers synthetic day rates (`SYNTHETIC`, `OT_PREMIUM`, `HOURS`), resource kind
//! classification (`kind_of`), rate/overtime helpers (`has_own_rates`, `ot_factor`,
//! `gang_rate`), solution comparison (`compare_solutions`), and natural-language
//! what-if lever parsing (`what_if_from_text`).

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::explore_deep::{GANG_RATE_DAY, LAB};

pub const SYNTHETIC_HLV: f64 = 150_000.0;
pub const SYNTHETIC_VESSEL: f64 = 60_000.0;
pub const SYNTHETIC_CRANE: f64 = 2_500.0;
pub const SYNTHETIC_EQUIPMENT: f64 = 1_500.0;
pub const SYNTHETIC_CREW: f64 = 1_200.0;
pub const SYNTHETIC_LABOUR_DAY: f64 = 1_500.0;
pub const SYNTHETIC_OVERHEAD_DAY: f64 = 5_000.0;
pub const OT_PREMIUM: f64 = 1.5;
pub const HOURS: f64 = 8.0;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SolutionDelta {
    pub days: f64,
    pub calendar_days: f64,
    pub cost: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WhatIfParsed {
    pub levers: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub describe: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

fn r2(x: f64) -> f64 {
    (x * 100.0).round() / 100.0
}

fn contains_word(lo: &str, w: &str) -> bool {
    let hb = lo.as_bytes();
    let mut start = 0;
    while let Some(pos) = lo[start..].find(w) {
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

/// Classify a resource as `'hlv' | 'vessel' | 'crane' | 'crew' | 'equipment'`.
#[must_use]
pub fn kind_of(resource: &Value, pack_resource_kind: Option<&str>) -> &'static str {
    let name = resource
        .get("name")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .or_else(|| resource.get("id").and_then(Value::as_str))
        .unwrap_or("");
    let lo = name.to_ascii_lowercase();
    if lo.contains("heavy lift") || contains_word(&lo, "hlv") {
        return "hlv";
    }
    if lo.contains("vessel")
        || lo.contains("barge")
        || contains_word(&lo, "dsv")
        || contains_word(&lo, "tug")
        || contains_word(&lo, "ship")
        || contains_word(&lo, "rig")
    {
        return "vessel";
    }
    if lo.contains("crane") {
        return "crane";
    }
    if lo.contains("crew")
        || lo.contains("gang")
        || lo.contains("team")
        || lo.contains("labor")
        || lo.contains("labour")
        || lo.contains("worker")
        || pack_resource_kind == Some("labour")
    {
        return "crew";
    }
    "equipment"
}

#[must_use]
pub fn has_own_rates(project: &Value) -> bool {
    if project
        .get("dayCost")
        .and_then(Value::as_f64)
        .unwrap_or(0.0)
        > 0.0
    {
        return true;
    }
    project
        .get("resources")
        .and_then(Value::as_array)
        .is_some_and(|rs| {
            rs.iter()
                .any(|r| r.get("rate").and_then(Value::as_f64).unwrap_or(0.0) > 0.0)
        })
}

fn workdays_of_project(project: &Value) -> u32 {
    let def_cal = project
        .get("defaultCal")
        .and_then(Value::as_str)
        .unwrap_or("main");
    let Some(is_work) = project
        .get("calendars")
        .and_then(|c| c.get(def_cal))
        .and_then(|c| c.get("isWork"))
        .and_then(Value::as_array)
    else {
        return 5;
    };
    is_work
        .iter()
        .take(7)
        .filter(|v| v.as_bool().unwrap_or_else(|| v.as_i64().unwrap_or(0) != 0))
        .count() as u32
}

/// Overtime duration multiplier `w / (w + 1)` on a 5- or 6-day calendar; `None` on a 7-day calendar.
#[must_use]
pub fn ot_factor(project: &Value) -> Option<f64> {
    let w = workdays_of_project(project);
    if w >= 7 {
        None
    } else {
        Some(f64::from(w) / f64::from(w + 1))
    }
}

#[must_use]
pub fn gang_rate(project: &Value) -> f64 {
    if !has_own_rates(project) {
        return GANG_RATE_DAY as f64;
    }
    let crew_rates: Vec<f64> = project
        .get("resources")
        .and_then(Value::as_array)
        .map(|rs| {
            rs.iter()
                .filter_map(|r| {
                    let rate = r.get("rate").and_then(Value::as_f64).unwrap_or(0.0);
                    if rate > 0.0 && kind_of(r, None) == "crew" {
                        Some(rate)
                    } else {
                        None
                    }
                })
                .collect()
        })
        .unwrap_or_default();
    if crew_rates.is_empty() {
        GANG_RATE_DAY as f64
    } else {
        r2(crew_rates.iter().sum::<f64>() / crew_rates.len() as f64)
    }
}

/// Compare solution `b` against `a` (negative = sooner / cheaper).
#[must_use]
pub fn compare_solutions(
    a_finish: f64,
    a_cal_days: f64,
    a_cost: f64,
    b_finish: f64,
    b_cal_days: f64,
    b_cost: f64,
) -> SolutionDelta {
    SolutionDelta {
        days: b_finish - a_finish,
        calendar_days: b_cal_days - a_cal_days,
        cost: r2(b_cost - a_cost),
    }
}

const STOP: &[&str] = &[
    "a",
    "an",
    "the",
    "second",
    "third",
    "another",
    "extra",
    "additional",
    "crew",
    "crews",
    "team",
    "gang",
    "vessel",
    "of",
    "one",
    "more",
    "available",
];

fn norm_words(s: &str) -> Vec<String> {
    s.to_ascii_lowercase()
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(String::from)
        .collect()
}

fn initials(s: &str) -> String {
    norm_words(s)
        .into_iter()
        .filter_map(|w| w.chars().next())
        .collect()
}

fn find_res<'a>(project: &'a Value, phrase: &str) -> Option<&'a Value> {
    let ph: Vec<String> = norm_words(phrase)
        .into_iter()
        .filter(|w| !STOP.contains(&w.as_str()))
        .collect();
    if ph.is_empty() {
        return None;
    }
    let key = ph.join(" ");
    let key_compact = ph.join("");
    let rs = project.get("resources").and_then(Value::as_array)?;
    rs.iter().find(|r| {
        let nm_str = r
            .get("name")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .or_else(|| r.get("id").and_then(Value::as_str))
            .unwrap_or("");
        let nm = norm_words(nm_str);
        let n = nm.join(" ");
        let n_compact = nm.join("");
        let nm_sig: Vec<&String> = nm.iter().filter(|w| !STOP.contains(&w.as_str())).collect();
        n == key
            || initials(nm_str) == key_compact
            || initials(phrase) == n_compact
            || n_compact == key_compact
            || ph.iter().all(|w| nm.contains(w))
            || (!nm_sig.is_empty() && nm_sig.iter().all(|w| ph.contains(w)))
    })
}

fn refuse(reason: impl Into<String>) -> WhatIfParsed {
    WhatIfParsed {
        levers: None,
        name: None,
        describe: None,
        reason: Some(reason.into()),
    }
}

/// Parse a natural-language what-if sentence into deterministic explore levers.
#[must_use]
pub fn what_if_from_text(project: &Value, text: &str) -> WhatIfParsed {
    let t = text.trim();
    if t.is_empty() {
        return refuse("empty sentence");
    }
    let lo = t.to_ascii_lowercase();

    if lo.starts_with("saturate")
        || lo.contains("saturate all resource")
        || lo.contains("saturate resource")
    {
        return WhatIfParsed {
            levers: Some(json!({ "saturate": true })),
            name: Some("Saturate all resources".to_string()),
            describe: Some("nothing waits for a resource".to_string()),
            reason: None,
        };
    }

    if let Some(pos) = lo.find("workforce limit") {
        let after = lo[pos + "workforce limit".len()..].trim_start();
        let after = after
            .strip_prefix("of ")
            .or_else(|| after.strip_prefix("to "))
            .or_else(|| after.strip_prefix("at "))
            .unwrap_or(after)
            .trim_start();
        let digits: String = after.chars().take_while(char::is_ascii_digit).collect();
        if let Ok(n) = digits.parse::<i64>() {
            if n >= 1 {
                return WhatIfParsed {
                    levers: Some(json!({ "workforceLimit": n })),
                    name: Some(format!("Workforce limit {n}")),
                    describe: Some(format!("no more than {n} crews working at once")),
                    reason: None,
                };
            }
            return refuse("a workforce limit is 1 crew or more");
        }
    }

    // Add a second/third/another/extra <resource>
    for verb in ["add ", "get ", "hire ", "bring in ", "need "] {
        if let Some(pos) = lo.find(verb) {
            let mut rest = &t[pos + verb.len()..];
            let mut rest_lo = rest.to_ascii_lowercase();
            for art in ["a ", "an ", "one "] {
                if rest_lo.starts_with(art) {
                    rest = &rest[art.len()..];
                    rest_lo = rest.to_ascii_lowercase();
                    break;
                }
            }
            for (kw, delta) in [
                ("second ", 1i64),
                ("third ", 2),
                ("another ", 1),
                ("extra ", 1),
                ("additional ", 1),
                ("one more ", 1),
            ] {
                if rest_lo.starts_with(kw) {
                    let phrase = rest[kw.len()..].trim();
                    let Some(r) = find_res(project, phrase) else {
                        return refuse(format!("no resource called \"{phrase}\" in this schedule"));
                    };
                    let rid = r.get("id").and_then(Value::as_str).unwrap_or("");
                    let rname = r.get("name").and_then(Value::as_str).unwrap_or(rid);
                    let cap = r.get("cap").and_then(Value::as_i64).unwrap_or(1);
                    let ord_label = if delta == 2 { "Third" } else { "Second" };
                    return WhatIfParsed {
                        levers: Some(json!({ "caps": { rid: cap + delta } })),
                        name: Some(format!("{ord_label} {}", rname.to_ascii_lowercase())),
                        describe: Some(format!("{rname} available {cap} -> {}", cap + delta)),
                        reason: None,
                    };
                }
            }
        }
    }

    // "<resource> [available|crews|changed|from] <n1> to <n2>"
    if let Some(sep_pos) = lo
        .rfind(" to ")
        .or_else(|| lo.rfind(" -> "))
        .or_else(|| lo.rfind("->"))
        .or_else(|| t.rfind('→'))
    {
        let sep_len = if lo[sep_pos..].starts_with(" to ") || lo[sep_pos..].starts_with(" -> ") {
            4
        } else if lo[sep_pos..].starts_with("->") {
            2
        } else {
            '→'.len_utf8()
        };
        let right = t[sep_pos + sep_len..].trim();
        let left = t[..sep_pos].trim();
        if let Ok(n2) = right.parse::<i64>()
            && let Some(sp) = left.rfind(char::is_whitespace)
            && let Ok(n1) = left[sp..].trim().parse::<i64>()
        {
            let mut phrase = left[..sp].trim();
            loop {
                let plo = phrase.to_ascii_lowercase();
                if let Some(s) = plo
                    .strip_suffix(" from")
                    .or_else(|| plo.strip_suffix(" changed"))
                    .or_else(|| plo.strip_suffix(" crews"))
                    .or_else(|| plo.strip_suffix(" crew"))
                    .or_else(|| plo.strip_suffix(" available"))
                {
                    phrase = phrase[..s.len()].trim();
                } else if plo.starts_with("available ") {
                    phrase = phrase["available ".len()..].trim();
                } else {
                    break;
                }
            }
            if !phrase.is_empty() {
                let Some(r) = find_res(project, phrase) else {
                    return refuse(format!("no resource called \"{phrase}\" in this schedule"));
                };
                if n2 < 1 {
                    return refuse("a count must be 1 or more");
                }
                let rid = r.get("id").and_then(Value::as_str).unwrap_or("");
                let rname = r.get("name").and_then(Value::as_str).unwrap_or(rid);
                let cap = r.get("cap").and_then(Value::as_i64).unwrap_or(1);
                return WhatIfParsed {
                    levers: Some(json!({ "caps": { rid: n2 } })),
                    name: Some(format!("{rname} {n1} to {n2}")),
                    describe: Some(format!("{rname} available {cap} -> {n2}")),
                    reason: None,
                };
            }
        }
    }

    // "rate/price/cost of/for <resource> [to|at|is|=] [$]<num> [/crew-hr]"
    for kw in [
        "rate of ",
        "rate for ",
        "price of ",
        "price for ",
        "cost of ",
        "cost for ",
    ] {
        if let Some(pos) = lo.find(kw) {
            let rest = t[pos + kw.len()..].trim();
            let toks: Vec<&str> = rest.split_whitespace().collect();
            for (i, tok) in toks.iter().enumerate() {
                let clean = tok
                    .trim_start_matches('$')
                    .trim_end_matches("/crew-hr")
                    .trim_end_matches("/hr")
                    .trim_end_matches("/hour");
                if let Ok(val) = clean.parse::<f64>()
                    && i > 0
                {
                    let mut end = i;
                    if end > 0
                        && matches!(
                            toks[end - 1].to_ascii_lowercase().as_str(),
                            "to" | "at" | "is" | "="
                        )
                    {
                        end -= 1;
                    }
                    let phrase = toks[..end].join(" ");
                    let plo = phrase.to_ascii_lowercase();
                    let is_crew_pool = matches!(
                        plo.as_str(),
                        "crews"
                            | "crew"
                            | "the crews"
                            | "labour"
                            | "labor"
                            | "labour crews"
                            | "labor crews"
                            | "gangs"
                            | "gang"
                    );
                    let (rid, rname) = if is_crew_pool {
                        ("_LAB".to_string(), "Labour crew".to_string())
                    } else if let Some(r) = find_res(project, &phrase) {
                        let id = r
                            .get("id")
                            .and_then(Value::as_str)
                            .unwrap_or("")
                            .to_string();
                        let nm = r
                            .get("name")
                            .and_then(Value::as_str)
                            .unwrap_or(&id)
                            .to_string();
                        (id, nm)
                    } else {
                        return refuse(format!("no resource called \"{phrase}\" in this schedule"));
                    };
                    let day_rate = r2(val * HOURS);
                    return WhatIfParsed {
                        levers: Some(json!({ "resRate": { rid: day_rate } })),
                        name: Some(format!("{rname} rate {clean}")),
                        describe: Some(format!("{rname} costs {clean} per crew-hour")),
                        reason: None,
                    };
                }
            }
        }
    }

    // "<resource> works overtime" / "overtime for <resource>"
    if lo.contains("overtime") {
        let phrase = if let Some(pos) = lo.find("works overtime") {
            t[..pos].trim()
        } else if let Some(pos) = lo.find("working overtime") {
            t[..pos].trim()
        } else if let Some(pos) = lo.find("work overtime") {
            t[..pos].trim()
        } else if let Some(pos) = lo.find("overtime for ") {
            t[pos + "overtime for ".len()..].trim()
        } else if let Some(pos) = lo.find("overtime on ") {
            t[pos + "overtime on ".len()..].trim()
        } else {
            ""
        };
        let Some(f) = ot_factor(project) else {
            return refuse("this calendar already works every day: no overtime day to add");
        };
        let r = find_res(project, phrase);
        let all_alias = matches!(
            phrase.to_ascii_lowercase().as_str(),
            "" | "everyone" | "all" | "the crew" | "the crews" | "we"
        );
        if !phrase.is_empty() && r.is_none() && !all_alias {
            return refuse(format!("no resource called \"{phrase}\" in this schedule"));
        }
        let rid = r.and_then(|x| x.get("id").and_then(Value::as_str));
        let rname = r
            .and_then(|x| x.get("name").and_then(Value::as_str).or(rid))
            .unwrap_or("All work");
        let ot_obj = match rid {
            Some(id) => json!({ "factor": f, "res": id }),
            None => json!({ "factor": f }),
        };
        return WhatIfParsed {
            levers: Some(json!({ "overtime": ot_obj })),
            name: Some(format!("{rname} overtime")),
            describe: Some(format!("durations x {} at {}x cost", r2(f), OT_PREMIUM)),
            reason: None,
        };
    }

    // Rate change: "rate of <res> to $120/hr"
    for kw in [
        "rate of ",
        "rate for ",
        "price of ",
        "price for ",
        "cost of ",
        "cost for ",
    ] {
        if let Some(pos) = lo.find(kw) {
            let after = &t[pos + kw.len()..];
            if let Some(num_pos) = after.find(|c: char| c.is_ascii_digit()) {
                let phrase = after[..num_pos]
                    .trim_end_matches(|c: char| c.is_whitespace() || matches!(c, '$' | '='))
                    .trim_end_matches("to")
                    .trim_end_matches("at")
                    .trim_end_matches("is")
                    .trim();
                let num_str: String = after[num_pos..]
                    .chars()
                    .take_while(|c| c.is_ascii_digit() || *c == '.')
                    .collect();
                if let Ok(rate_hr) = num_str.parse::<f64>() {
                    let is_pool = matches!(
                        phrase.to_ascii_lowercase().as_str(),
                        "crews"
                            | "crew"
                            | "labour"
                            | "labor"
                            | "labour crew"
                            | "labour crews"
                            | "the crews"
                            | "gang"
                            | "gangs"
                    );
                    let (rid, rname) = if is_pool {
                        (LAB, "Labour crew")
                    } else if let Some(r) = find_res(project, phrase) {
                        let id = r.get("id").and_then(Value::as_str).unwrap_or("");
                        let nm = r.get("name").and_then(Value::as_str).unwrap_or(id);
                        (id, nm)
                    } else {
                        return refuse(format!("no resource called \"{phrase}\" in this schedule"));
                    };
                    return WhatIfParsed {
                        levers: Some(json!({ "resRate": { rid: r2(rate_hr * HOURS) } })),
                        name: Some(format!("{rname} rate {num_str}")),
                        describe: Some(format!("{rname} costs {num_str} per crew-hour")),
                        reason: None,
                    };
                }
            }
        }
    }

    refuse(
        "not a what-if this parser knows: try \"add a second <resource>\", \"<crew> 2 to 3\", \"<crew> works overtime\", \"saturate all resources\" or \"workforce limit N\"",
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn classifies_resources_and_parses_what_if() {
        let proj = json!({
            "defaultCal": "main",
            "calendars": { "main": { "isWork": [true, true, true, true, true, false, false] } },
            "resources": [
                { "id": "R1", "name": "Heavy Lift Vessel", "cap": 1, "rate": 0 },
                { "id": "R2", "name": "Concrete crew", "cap": 2, "rate": 1200 }
            ]
        });
        assert_eq!(kind_of(&proj["resources"][0], None), "hlv");
        assert_eq!(kind_of(&proj["resources"][1], None), "crew");
        assert!(has_own_rates(&proj));
        assert_eq!(gang_rate(&proj), 1200.0);

        let w1 = what_if_from_text(&proj, "Add a second heavy lift vessel");
        assert_eq!(w1.levers.unwrap()["caps"]["R1"], 2);
        let w2 = what_if_from_text(&proj, "Concrete crew works overtime");
        assert_eq!(w2.levers.unwrap()["overtime"]["res"], "R2");
        let w3 = what_if_from_text(&proj, "Saturate all resources");
        assert_eq!(w3.levers.unwrap()["saturate"], true);
    }
}
