//! Pure Rust port of `app/src/agent/scheduleBuilder.js`.
//!
//! Covers builder state machine (`start_builder`, `step_key`, `at_summary`, `answer_step`,
//! `skip_step`, `edit_step`), language detection (`detect_lang`), detail columns (`columns_for`),
//! calendar/date resolution (`start_of`, `workdays_of`), JSON reply extraction (`parse_reply`),
//! Kahn bidirectional loop detection (`loop_members`), and `change_count`.

use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};

use serde::{Deserialize, Serialize};
use serde_json::Value;

pub const SCOPE: &[&str] = &["type", "location", "start", "calendar", "milestones", "exclude"];
pub const STEPS: &[&str] = &[
    "describe",
    "type",
    "location",
    "start",
    "calendar",
    "milestones",
    "exclude",
    "detail",
];
pub const DETAILS: &[&str] = &["activities", "resources", "materials", "cost"];

const ID_WORDS: &[&str] = &[
    "yang",
    "dan",
    "di",
    "untuk",
    "dengan",
    "akan",
    "ini",
    "itu",
    "rumah",
    "gedung",
    "jalan",
    "proyek",
    "membangun",
    "bangun",
    "pembangunan",
    "lantai",
    "saya",
    "kami",
    "ingin",
    "mau",
    "buat",
    "jembatan",
    "sekolah",
    "kantor",
    "tingkat",
    "bulan",
    "minggu",
    "hari",
];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BuilderState {
    pub step: usize,
    pub answers: BTreeMap<String, Option<String>>,
    pub lang: String,
    pub editing: bool,
}

/// Detect `'id'` when text reads as Indonesian, else `'en'`.
#[must_use]
pub fn detect_lang(text: &str) -> &'static str {
    let lo = text.to_ascii_lowercase();
    let count = lo
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|w| !w.is_empty() && ID_WORDS.contains(w))
        .count();
    let total_words = text.split_whitespace().count();
    if count >= 2 || (count == 1 && total_words <= 4) {
        "id"
    } else {
        "en"
    }
}

#[must_use]
pub fn start_builder(lang: &str) -> BuilderState {
    BuilderState {
        step: 0,
        answers: BTreeMap::new(),
        lang: if lang.is_empty() { "en" } else { lang }.to_string(),
        editing: false,
    }
}

#[must_use]
pub fn step_key(st: &BuilderState) -> &'static str {
    STEPS.get(st.step).copied().unwrap_or("summary")
}

#[must_use]
pub fn at_summary(st: &BuilderState) -> bool {
    st.step >= STEPS.len()
}

fn advance(
    st: &BuilderState,
    mut answers: BTreeMap<String, Option<String>>,
    key: &str,
    val: Option<String>,
    lang: String,
) -> BuilderState {
    answers.insert(key.to_string(), val);
    BuilderState {
        step: if st.editing { STEPS.len() } else { st.step + 1 },
        answers,
        lang,
        editing: false,
    }
}

#[must_use]
pub fn answer_step(st: &BuilderState, value: &str) -> BuilderState {
    let key = step_key(st);
    let v = value.trim();
    if key == "summary" {
        return st.clone();
    }
    if key == "describe" {
        return if v.is_empty() {
            st.clone()
        } else {
            advance(
                st,
                st.answers.clone(),
                "describe",
                Some(v.to_string()),
                detect_lang(v).to_string(),
            )
        };
    }
    if key == "detail" {
        return if DETAILS.contains(&v) {
            advance(
                st,
                st.answers.clone(),
                "detail",
                Some(v.to_string()),
                st.lang.clone(),
            )
        } else {
            st.clone()
        };
    }
    if v.is_empty() {
        skip_step(st)
    } else {
        advance(
            st,
            st.answers.clone(),
            key,
            Some(v.to_string()),
            st.lang.clone(),
        )
    }
}

#[must_use]
pub fn skip_step(st: &BuilderState) -> BuilderState {
    let key = step_key(st);
    if !SCOPE.contains(&key) {
        return st.clone();
    }
    advance(st, st.answers.clone(), key, None, st.lang.clone())
}

#[must_use]
pub fn edit_step(st: &BuilderState, key: &str) -> BuilderState {
    match STEPS.iter().position(|&k| k == key) {
        Some(idx) => BuilderState {
            step: idx,
            answers: st.answers.clone(),
            lang: st.lang.clone(),
            editing: true,
        },
        None => st.clone(),
    }
}

#[must_use]
pub fn columns_for(detail: &str) -> Vec<&'static str> {
    let n = DETAILS.iter().position(|&d| d == detail).unwrap_or(0);
    let mut cols = vec!["id", "name", "dur", "preds"];
    let extras = ["resources", "materials", "cost"];
    cols.extend_from_slice(&extras[..n.min(extras.len())]);
    cols
}

fn is_iso_date(s: &str) -> bool {
    if s.len() != 10 {
        return false;
    }
    let b = s.as_bytes();
    if b[4] != b'-' || b[7] != b'-' {
        return false;
    }
    let (Ok(y), Ok(m), Ok(d)) = (
        s[0..4].parse::<u32>(),
        s[5..7].parse::<u32>(),
        s[8..10].parse::<u32>(),
    ) else {
        return false;
    };
    (1900..=2199).contains(&y) && (1..=12).contains(&m) && (1..=31).contains(&d)
}

#[must_use]
pub fn start_of(start_answer: Option<&str>, today: &str) -> String {
    let s = start_answer.unwrap_or("").trim();
    if is_iso_date(s) {
        s.to_string()
    } else {
        today.to_string()
    }
}

#[must_use]
pub fn workdays_of(calendar_answer: Option<&str>) -> u32 {
    let s = calendar_answer.unwrap_or("").to_ascii_lowercase();
    let words: Vec<&str> = s
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|w| !w.is_empty())
        .collect();
    if words.iter().any(|&w| matches!(w, "7" | "seven" | "tujuh"))
        || s.contains("24/7")
        || s.contains("24 / 7")
        || s.contains("every day")
        || s.contains("setiap hari")
    {
        return 7;
    }
    if words.iter().any(|&w| matches!(w, "6" | "six" | "enam")) {
        return 6;
    }
    5
}

/// Drop optional fields (`resources`, `materials`, `cost`) not requested by `detail`.
#[must_use]
pub fn trim_to_detail(spec: &Value, detail: &str) -> Value {
    let cols = columns_for(detail);
    let mut out = spec.clone();
    if let Some(acts) = out.get_mut("activities").and_then(Value::as_array_mut) {
        for a in acts.iter_mut() {
            if let Some(obj) = a.as_object_mut() {
                for k in ["resources", "materials", "cost"] {
                    if !cols.contains(&k) {
                        obj.remove(k);
                    }
                }
            }
        }
    }
    out
}

/// Extract a schedule spec JSON object from model reply `{ text }` or `{ toolArgs }`.
pub fn parse_reply(out: &Value) -> Result<Value, &'static str> {
    if let Some(ta) = out.get("toolArgs")
        && ta.get("activities").is_some_and(Value::is_array) {
            return Ok(ta.clone());
        }
    let t = out.get("text").and_then(Value::as_str).unwrap_or("");
    let a = t.find('{');
    let b = t.rfind('}');
    let parsed: Option<Value> = match (a, b) {
        (Some(start), Some(end)) if end > start => serde_json::from_str(&t[start..=end]).ok(),
        _ => None,
    };
    match parsed {
        Some(spec)
            if spec
                .get("activities")
                .and_then(Value::as_array)
                .is_some_and(|arr| !arr.is_empty()) =>
        {
            Ok(spec)
        }
        _ => Err("invalid_json"),
    }
}

/// Bidirectional Kahn peel: returns activity IDs that sit on a directed cycle.
#[must_use]
pub fn loop_members(acts: &[(String, Vec<String>)]) -> Vec<String> {
    let ids: HashSet<&str> = acts.iter().map(|(id, _)| id.as_str()).collect();
    let mut fwd: HashMap<&str, Vec<&str>> = HashMap::with_capacity(acts.len());
    let mut back: HashMap<&str, Vec<&str>> = HashMap::with_capacity(acts.len());
    for (id, _) in acts {
        fwd.insert(id.as_str(), Vec::new());
        back.insert(id.as_str(), Vec::new());
    }
    for (id, preds) in acts {
        for p in preds {
            if ids.contains(p.as_str()) {
                if let Some(v) = fwd.get_mut(p.as_str()) {
                    v.push(id.as_str());
                }
                if let Some(v) = back.get_mut(id.as_str()) {
                    v.push(p.as_str());
                }
            }
        }
    }
    fn peel<'a>(
        out: &HashMap<&'a str, Vec<&'a str>>,
        inn: &HashMap<&'a str, Vec<&'a str>>,
    ) -> HashSet<&'a str> {
        let mut deg: HashMap<&'a str, usize> = inn.iter().map(|(&k, v)| (k, v.len())).collect();
        let mut q: VecDeque<&'a str> = deg
            .iter()
            .filter_map(|(&k, &d)| if d == 0 { Some(k) } else { None })
            .collect();
        let mut gone: HashSet<&'a str> = q.iter().copied().collect();
        while let Some(u) = q.pop_front() {
            if let Some(nexts) = out.get(u) {
                for &s in nexts {
                    if let Some(d) = deg.get_mut(s) {
                        *d = d.saturating_sub(1);
                        if *d == 0 {
                            gone.insert(s);
                            q.push_back(s);
                        }
                    }
                }
            }
        }
        gone
    }
    let a1 = peel(&fwd, &back);
    let a2 = peel(&back, &fwd);
    acts.iter()
        .filter(|(id, _)| !a1.contains(id.as_str()) && !a2.contains(id.as_str()))
        .map(|(id, _)| id.clone())
        .collect()
}

/// Count proposal size: activities + links + resources.
#[must_use]
pub fn change_count(project: &Value) -> usize {
    let res_n = project
        .get("resources")
        .and_then(Value::as_array)
        .map_or(0, Vec::len);
    let act_n: usize = project
        .get("activities")
        .and_then(Value::as_array)
        .map_or(0, |acts| {
            acts.iter()
                .map(|a| {
                    1 + a
                        .get("preds")
                        .and_then(Value::as_array)
                        .map_or(0, Vec::len)
                })
                .sum()
        });
    res_n + act_n
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn builder_flow_and_cycle_detection() {
        assert_eq!(detect_lang("Membangun gedung kantor 4 lantai"), "id");
        assert_eq!(detect_lang("Build a 4-story office building"), "en");
        let mut st = start_builder("en");
        st = answer_step(&st, "Office tower");
        assert_eq!(step_key(&st), "type");
        st = skip_step(&st);
        assert_eq!(step_key(&st), "location");
        assert_eq!(columns_for("materials"), vec!["id", "name", "dur", "preds", "resources", "materials"]);
        assert_eq!(workdays_of(Some("6 days a week")), 6);
        assert_eq!(start_of(Some("2026-03-01"), "2026-01-01"), "2026-03-01");

        let parsed = parse_reply(&json!({ "text": "Here:\n{\"activities\":[{\"id\":\"A1\"}]}" })).unwrap();
        assert_eq!(parsed["activities"][0]["id"], "A1");
        assert!(parse_reply(&json!({ "text": "not json" })).is_err());

        let cyc = loop_members(&[
            ("A".to_string(), vec!["B".to_string()]),
            ("B".to_string(), vec!["A".to_string()]),
            ("C".to_string(), vec![]),
        ]);
        assert_eq!(cyc, vec!["A", "B"]);
    }
}
