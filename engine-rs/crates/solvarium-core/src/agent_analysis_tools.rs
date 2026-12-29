//! Pure compute port of `app/src/agent/analysisTools.ts` (Parity Swarm #52, Wave 5 FINAL).
//!
//! Deterministic parity status, answer record builder, revision picker, proposal expiry
//! checker, analysis lesson & earlier-run comparison, risk figure validation, and
//! model-proposed risk JSON parser.

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::{HashMap, HashSet};

pub const RISK_RULES_ONLY: &str =
    "Deterministic: structural rules and earlier lessons only; no model is connected.";
pub const RISK_MODEL_KIND: &str = "model suggestion";
pub const RISK_MODEL_MAX: usize = 5;

pub const RISK_CATEGORIES: &[&str] = &[
    "Schedule logic",
    "Resource",
    "Procurement",
    "Weather",
    "Technical",
    "Commercial",
    "Regulatory",
    "Design",
    "External",
];

fn module_for_key(key: &str) -> &'static str {
    match key {
        "health" => "Assurance · Scorecard",
        "cpahelp" => "Add-in help",
        "monthly" => "Reports · Monthly",
        "pdate" => "Risk · Simulation",
        "riskdrivers" => "Risk · Exposure",
        "forensic" => "Forensics",
        "costcurve" => "Time–Cost",
        "report" => "Reports",
        "crash" => "Time–Cost · Crash",
        "quality" => "Assurance · DCMA",
        "trace" => "Reports · Trace",
        "diff" => "Forensics · Compare",
        "guards" => "Assurance · Logic guards",
        "openends" | "cleanse" => "Assurance · Cleanse",
        "fragnet" => "Forensics · TIA",
        "risks" => "Risk · Register",
        "uncertainty" => "Risk · Inputs",
        "progress" => "Projects · Portfolio",
        _ => "",
    }
}

/// Mirror `parityOf(env)` -> `'pass' | 'fail' | 'not checked'`.
pub fn parity_of(env: &Value) -> &'static str {
    if env.get("isDemo").and_then(|v| v.as_bool()).unwrap_or(false) {
        return "pass";
    }
    match env
        .get("parity")
        .and_then(|p| p.get("state"))
        .and_then(|v| v.as_str())
    {
        Some("passed") => "pass",
        Some("failed") => "fail",
        _ => "not checked",
    }
}

fn bold_of(parts: Option<&Value>) -> Option<String> {
    parts?.as_array()?.iter().find_map(|x| {
        x.as_object()
            .and_then(|o| o.get("b"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(str::to_string)
    })
}

/// Attach a deterministic T-61-04 `record` to an analysis answer (mirrors `withRecord(q, a, env)`).
pub fn with_record(q: &str, a: &Value, env: &Value) -> Value {
    let mut out = a.clone();
    let key = a.get("key").and_then(|v| v.as_str()).unwrap_or("");
    let state = a.get("state").and_then(|v| v.as_str()).unwrap_or("ok");
    let p = a.get("proposal");

    let mut raw_ids: Vec<String> = Vec::new();
    if let Some(arr) = a.get("ids").and_then(|v| v.as_array()) {
        for v in arr {
            if let Some(s) = v.as_str() {
                raw_ids.push(s.to_string());
            }
        }
    } else if let Some(tid) = a.get("traceId").and_then(|v| v.as_str()) {
        raw_ids.push(tid.to_string());
    } else if let Some(prop) = p {
        let items = prop
            .get("cuts")
            .and_then(|v| v.as_array())
            .or_else(|| prop.get("rows").and_then(|v| v.as_array()));
        if let Some(arr) = items {
            for c in arr {
                if let Some(s) = c.get("id").and_then(|v| v.as_str()) {
                    raw_ids.push(s.to_string());
                }
            }
        }
    }
    let mut seen = HashSet::new();
    let mut ids = Vec::new();
    for id in raw_ids {
        if seen.insert(id.clone()) {
            ids.push(id);
            if ids.len() >= 10 {
                break;
            }
        }
    }

    let is_demo = env.get("isDemo").and_then(|v| v.as_bool()).unwrap_or(false);
    let (rev, data_date) = if is_demo {
        (
            env.get("demo")
                .and_then(|d| d.get("rev"))
                .and_then(|v| v.as_str())
                .unwrap_or("—"),
            env.get("demo")
                .and_then(|d| d.get("dataDate"))
                .and_then(|v| v.as_str())
                .unwrap_or("—"),
        )
    } else {
        (
            env.get("meta")
                .and_then(|m| m.get("rev"))
                .and_then(|v| v.as_str())
                .unwrap_or("—"),
            env.get("meta")
                .and_then(|m| m.get("dataDate"))
                .and_then(|v| v.as_str())
                .unwrap_or("—"),
        )
    };
    let headline = if state == "unavailable" {
        None
    } else {
        bold_of(a.get("text")).or_else(|| p.and_then(|prop| bold_of(prop.get("summary"))))
    };

    let record = json!({
        "v": 1,
        "key": key,
        "module": module_for_key(key),
        "q": q,
        "rev": rev,
        "dataDate": data_date,
        "parity": parity_of(env),
        "ids": ids,
        "headline": headline,
        "state": state,
        "demo": is_demo,
    });
    if let Some(obj) = out.as_object_mut() {
        obj.insert("record".to_string(), record);
    }
    out
}

/// Pick the two revisions named in `q` ("Update 3 against Update 4"), else the last two.
pub fn pick_revisions(q: &str, revs: &[Value]) -> Vec<Value> {
    let lower = q.to_lowercase();
    let toks: Vec<&str> = lower
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|s| !s.is_empty())
        .collect();
    let mut named: Vec<Value> = Vec::new();
    let mut i = 0;
    while i < toks.len() {
        let t = toks[i];
        let (prefix, num_opt, step) = if matches!(t, "update" | "rev" | "revision") {
            let next = toks.get(i + 1).copied().unwrap_or("");
            if !next.is_empty() && next.bytes().all(|b| b.is_ascii_digit()) {
                (&t[..3], Some(next.trim_start_matches('0')), 2)
            } else {
                ("", None, 1)
            }
        } else if let Some(rest) = t.strip_prefix("rev") {
            if !rest.is_empty() && rest.bytes().all(|b| b.is_ascii_digit()) {
                ("rev", Some(rest.trim_start_matches('0')), 1)
            } else {
                ("", None, 1)
            }
        } else {
            ("", None, 1)
        };
        if let Some(num_trim) = num_opt {
            let num = if num_trim.is_empty() { "0" } else { num_trim };
            let raw_label = if step == 2 {
                format!("{} {}", toks[i], toks[i + 1])
            } else {
                toks[i].to_string()
            };
            let found = revs.iter().find(|r| {
                let lbl = r
                    .get("label")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_lowercase();
                label_matches_rev(&lbl, prefix, num)
            });
            named.push(found.cloned().unwrap_or(Value::String(raw_label)));
        }
        i += step;
    }
    if named.len() >= 2 {
        return named.into_iter().take(2).collect();
    }
    let start = revs.len().saturating_sub(2);
    revs[start..].to_vec()
}

fn label_matches_rev(label_lo: &str, prefix3: &str, num: &str) -> bool {
    let toks: Vec<&str> = label_lo
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|s| !s.is_empty())
        .collect();
    for (idx, tok) in toks.iter().enumerate() {
        if let Some(rest) = tok.strip_prefix(prefix3) {
            // Check inline digits like "rev06"
            if !rest.is_empty() && rest.bytes().all(|b| b.is_ascii_digit()) {
                let t = rest.trim_start_matches('0');
                let t = if t.is_empty() { "0" } else { t };
                if t == num {
                    return true;
                }
            }
            if let Some(next) = toks.get(idx + 1)
                && !next.is_empty()
                && next.bytes().all(|b| b.is_ascii_digit())
            {
                let t = next.trim_start_matches('0');
                let t = if t.is_empty() { "0" } else { t };
                if t == num {
                    return true;
                }
            }
        }
    }
    false
}

/// Check if a proposal has expired relative to current revision & makespan.
pub fn proposal_expired(
    proposal: Option<&Value>,
    current_rev: &str,
    current_makespan: Option<f64>,
) -> Option<String> {
    let basis = proposal?.get("basis")?;
    if !basis.is_object() {
        return None;
    }
    let b_rev = basis.get("rev").and_then(|v| v.as_str()).unwrap_or("");
    if b_rev != current_rev {
        return Some(format!(
            "Made on {b_rev}; {current_rev} is open now. Ask again."
        ));
    }
    if let (Some(cur_ms), Some(b_ms)) = (
        current_makespan,
        basis.get("makespan").and_then(|v| v.as_f64()),
    ) && (cur_ms - b_ms).abs() > 1e-9
    {
        return Some("The schedule changed since this proposal. Ask again.".to_string());
    }
    None
}

/// Build an analysis lesson entry (mirrors `analysisLesson(tag, record, session)`).
pub fn analysis_lesson(
    project: &str,
    version: Option<&str>,
    record: &Value,
    session: Option<&Value>,
) -> Value {
    let rev = record.get("rev").and_then(|v| v.as_str()).unwrap_or("");
    let ver = version.filter(|s| !s.is_empty()).unwrap_or(rev);
    let module = record.get("module").and_then(|v| v.as_str()).unwrap_or("");
    let headline = record
        .get("headline")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty());
    let state = record.get("state").and_then(|v| v.as_str()).unwrap_or("ok");
    let impact = headline.unwrap_or(state);
    let mut nodes: Vec<String> = record
        .get("ids")
        .and_then(|v| v.as_array())
        .map_or(&[][..], Vec::as_slice)
        .iter()
        .filter_map(|v| v.as_str().map(|id| format!("a:{project}/{id}")))
        .collect();
    nodes.push(format!("n:{}", module.to_lowercase()));

    json!({
        "kind": "analysis",
        "project": project,
        "version": ver,
        "session": session.cloned().unwrap_or(Value::Null),
        "request": record.get("q").and_then(|v| v.as_str()).unwrap_or(""),
        "summary": format!("{module} · {impact}"),
        "impact": impact,
        "record": record,
        "nodes": nodes,
    })
}

/// Filter lessons matching earlier analysis runs of the same project & key.
pub fn earlier_runs(lessons: &[Value], project: &str, key: &str) -> Vec<Value> {
    lessons
        .iter()
        .filter(|l| {
            l.get("kind").and_then(|v| v.as_str()) == Some("analysis")
                && l.get("project").and_then(|v| v.as_str()) == Some(project)
                && l.get("record")
                    .and_then(|r| r.get("key"))
                    .and_then(|v| v.as_str())
                    == Some(key)
                && l.get("record")
                    .and_then(|r| r.get("headline"))
                    .and_then(|v| v.as_str())
                    .is_some_and(|s| !s.is_empty())
        })
        .cloned()
        .collect()
}

/// Compare current analysis record with the latest earlier run (`compareEarlier`).
pub fn compare_earlier(record: &Value, earlier: &[Value]) -> Option<Value> {
    let e = earlier.last()?;
    let headline = record
        .get("headline")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())?;
    let e_rec = e.get("record")?;
    let e_head = e_rec.get("headline").and_then(|v| v.as_str()).unwrap_or("");
    let e_rev = e_rec.get("rev").and_then(|v| v.as_str()).unwrap_or("");
    let cur_rev = record.get("rev").and_then(|v| v.as_str()).unwrap_or("");
    let when = e
        .get("when")
        .and_then(|v| {
            if let Some(s) = v.as_str() {
                Some(s.chars().take(10).collect::<String>())
            } else {
                v.as_i64()
                    .or_else(|| v.as_f64().map(|f| f as i64))
                    .map(|ms| {
                        crate::agent_context_read::add_days_iso(
                            "1970-01-01",
                            ms.div_euclid(86_400_000),
                        )
                    })
            }
        })
        .unwrap_or_else(|| "1970-01-01".to_string());
    let same = e_head == headline && e_rev == cur_rev;
    let text = if same {
        format!("Same as the earlier run on {when} ({e_rev}).")
    } else {
        format!("Earlier run on {when} ({e_rev}): {e_head} → now {headline} ({cur_rev}).")
    };
    Some(json!({ "lesson": e, "text": text }))
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct CheckedRiskFigures {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub absent: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub why: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub figures: Option<RiskFigures>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct RiskFigures {
    pub prob: f64,
    pub o: i64,
    pub ml: i64,
    pub p: i64,
}

fn num_or_nan(v: Option<&Value>) -> f64 {
    match v {
        Some(Value::Number(n)) => n.as_f64().unwrap_or(f64::NAN),
        Some(Value::String(s)) => {
            if s.trim().is_empty() {
                0.0
            } else {
                s.trim().parse::<f64>().unwrap_or(f64::NAN)
            }
        }
        Some(Value::Bool(b)) => {
            if *b {
                1.0
            } else {
                0.0
            }
        }
        Some(Value::Null) => 0.0,
        _ => f64::NAN,
    }
}

/// Validate model-suggested risk figures (`checkRiskFigures(f)`).
pub fn check_risk_figures(f: &Value) -> CheckedRiskFigures {
    let p_v = f.get("probability");
    let o_v = f.get("optimistic");
    let ml_v = f.get("most_likely");
    let pes_v = f.get("pessimistic");
    if p_v.is_none_or(Value::is_null)
        && o_v.is_none_or(Value::is_null)
        && ml_v.is_none_or(Value::is_null)
        && pes_v.is_none_or(Value::is_null)
    {
        return CheckedRiskFigures {
            absent: Some(true),
            why: None,
            figures: None,
        };
    }
    let prob = num_or_nan(p_v);
    let o = num_or_nan(o_v);
    let ml = num_or_nan(ml_v);
    let p = num_or_nan(pes_v);
    if !prob.is_finite() || !(0.0..=1.0).contains(&prob) {
        return CheckedRiskFigures {
            absent: None,
            why: Some("probability must be a fraction between 0 and 1".to_string()),
            figures: None,
        };
    }
    if !o.is_finite() || !ml.is_finite() || !p.is_finite() || o < 0.0 {
        return CheckedRiskFigures {
            absent: None,
            why: Some("impact must be zero or more working days".to_string()),
            figures: None,
        };
    }
    if !(o <= ml && ml <= p) {
        return CheckedRiskFigures {
            absent: None,
            why: Some("impact needs O ≤ ML ≤ P".to_string()),
            figures: None,
        };
    }
    CheckedRiskFigures {
        absent: None,
        why: None,
        figures: Some(RiskFigures {
            prob: (prob * 1000.0).round() / 10.0,
            o: o.round() as i64,
            ml: ml.round() as i64,
            p: p.round() as i64,
        }),
    }
}

fn clip_str(v: Option<&Value>, max_chars: usize) -> String {
    let raw = match v {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        _ => String::new(),
    };
    raw.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(max_chars)
        .collect()
}

fn extract_json_object(text: &str) -> Option<Value> {
    let body = if let Some(start) = text.find("```") {
        let after = &text[start + 3..];
        let after = after
            .strip_prefix("json")
            .or_else(|| after.strip_prefix("JSON"))
            .unwrap_or(after);
        if let Some(end) = after.find("```") {
            &after[..end]
        } else {
            text
        }
    } else {
        text
    };
    let i = body.find('{')?;
    let j = body.rfind('}')?;
    if j < i {
        return None;
    }
    serde_json::from_str::<Value>(&body[i..=j]).ok()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct RefusedRisk {
    pub what: String,
    pub why: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Rewording {
    pub title: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ParseModelRisksResult {
    pub rows: Vec<Value>,
    pub wording: HashMap<String, Rewording>,
    pub refused: Vec<RefusedRisk>,
    pub unreadable: bool,
}

/// Parse and validate model-proposed risks & rewrites (`parseModelRisks`).
pub fn parse_model_risks(
    text: &str,
    project: &Value,
    rule_rows: &[Value],
) -> ParseModelRisksResult {
    let mut out = ParseModelRisksResult {
        rows: Vec::new(),
        wording: HashMap::new(),
        refused: Vec::new(),
        unreadable: false,
    };
    let Some(j) = extract_json_object(text) else {
        out.unreadable = true;
        return out;
    };
    if !j.is_object() {
        out.unreadable = true;
        return out;
    }

    let mut live: HashMap<String, String> = HashMap::new();
    for a in project
        .get("activities")
        .and_then(|v| v.as_array())
        .map_or(&[][..], Vec::as_slice)
    {
        if a.get("status").and_then(|v| v.as_str()) != Some("Complete")
            && let Some(id) = a.get("id").and_then(|v| v.as_str())
        {
            live.insert(id.to_lowercase(), id.to_string());
        }
    }

    let list = j
        .get("risks")
        .and_then(|v| v.as_array())
        .map_or(&[][..], Vec::as_slice);
    for (k, m) in list.iter().take(3 * RISK_MODEL_MAX).enumerate() {
        let tag = format!("M-{:02}", out.rows.len() + 1);
        let title = clip_str(m.get("title"), 120);
        let body = clip_str(m.get("text").or_else(|| m.get("description")), 400);
        let mut seen_a = HashSet::new();
        let mut acts = Vec::new();
        for x in m
            .get("activity_ids")
            .and_then(|v| v.as_array())
            .map_or(&[][..], Vec::as_slice)
        {
            if let Some(s) = x.as_str()
                && let Some(real) = live.get(&s.to_lowercase())
                && seen_a.insert(real.clone())
            {
                acts.push(real.clone());
            }
        }
        if title.is_empty() {
            out.refused.push(RefusedRisk {
                what: format!("row {}", k + 1),
                why: "no title".to_string(),
            });
            continue;
        }
        if acts.is_empty() {
            out.refused.push(RefusedRisk {
                what: title,
                why: "names no activity of this schedule".to_string(),
            });
            continue;
        }
        let dup = rule_rows.iter().find(|r| {
            let r_title = r.get("title").and_then(|v| v.as_str()).unwrap_or("");
            if r_title.eq_ignore_ascii_case(&title) {
                return true;
            }
            let r_kind = r.get("kind").and_then(|v| v.as_str()).unwrap_or("");
            if r_kind == "drag" {
                return false;
            }
            let r_acts: Vec<&str> = r
                .get("acts")
                .and_then(|v| v.as_array())
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .filter_map(|v| v.as_str())
                .collect();
            r_acts.len() == acts.len() && r_acts.iter().all(|a| acts.iter().any(|x| x == a))
        });
        if let Some(d) = dup {
            let did = d.get("id").and_then(|v| v.as_str()).unwrap_or("");
            out.refused.push(RefusedRisk {
                what: title,
                why: format!("repeats {did}"),
            });
            continue;
        }
        if out.rows.iter().any(|r| {
            r.get("title")
                .and_then(|v| v.as_str())
                .is_some_and(|rt| rt.eq_ignore_ascii_case(&title))
        }) {
            out.refused.push(RefusedRisk {
                what: title,
                why: "repeated".to_string(),
            });
            continue;
        }
        if out.rows.len() >= RISK_MODEL_MAX {
            out.refused.push(RefusedRisk {
                what: title,
                why: format!("more than {RISK_MODEL_MAX} model rows"),
            });
            continue;
        }
        let cat_raw = m.get("category").and_then(|v| v.as_str()).unwrap_or("");
        let cat = RISK_CATEGORIES
            .iter()
            .copied()
            .find(|c| c.eq_ignore_ascii_case(cat_raw))
            .unwrap_or("Schedule logic");
        let fig = check_risk_figures(m);
        if let Some(why) = &fig.why {
            out.refused.push(RefusedRisk {
                what: title.clone(),
                why: format!("{why} (figures not shown)"),
            });
        }
        let mut row = json!({
            "id": tag,
            "origin": "model",
            "kind": RISK_MODEL_KIND,
            "category": cat,
            "prob": 25,
            "o": 1,
            "ml": 3,
            "p": 6,
            "title": title,
            "text": if body.is_empty() { title } else { body },
            "acts": acts,
            "status": "proposed",
            "state": "new",
            "evidence": [{"kind": "model", "label": RISK_MODEL_KIND}],
            "weight": 0,
        });
        if let Some(figs) = fig.figures
            && let Some(obj) = row.as_object_mut()
        {
            obj.insert(
                "suggest".to_string(),
                json!({
                    "source": "model",
                    "prob": figs.prob,
                    "o": figs.o,
                    "ml": figs.ml,
                    "p": figs.p,
                    "note": "suggested by the model, not applied"
                }),
            );
        }
        out.rows.push(row);
    }

    for w in j
        .get("rewrites")
        .and_then(|v| v.as_array())
        .map_or(&[][..], Vec::as_slice)
    {
        let wid = w.get("id").and_then(|v| v.as_str()).unwrap_or("");
        let Some(r) = rule_rows
            .iter()
            .find(|x| x.get("id").and_then(|v| v.as_str()) == Some(wid))
        else {
            continue;
        };
        let r_title = r.get("title").and_then(|v| v.as_str()).unwrap_or("");
        let r_text = r.get("text").and_then(|v| v.as_str()).unwrap_or("");
        let title = {
            let c = clip_str(w.get("title"), 120);
            if c.is_empty() { r_title.to_string() } else { c }
        };
        let body = {
            let c = clip_str(w.get("text"), 400);
            if c.is_empty() { r_text.to_string() } else { c }
        };
        if title == r_title && body == r_text {
            continue;
        }
        let orig_combo = format!("{r_title} {r_text}");
        let new_combo = format!("{title} {body}");
        let lost: Vec<String> = r
            .get("acts")
            .and_then(|v| v.as_array())
            .map_or(&[][..], Vec::as_slice)
            .iter()
            .filter_map(|v| v.as_str())
            .filter(|id| orig_combo.contains(*id) && !new_combo.contains(*id))
            .map(str::to_string)
            .collect();
        if !lost.is_empty() {
            out.refused.push(RefusedRisk {
                what: wid.to_string(),
                why: format!("rewording dropped {}", lost.join(", ")),
            });
            continue;
        }
        out.wording
            .insert(wid.to_string(), Rewording { title, text: body });
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn parity_revisions_expiry_and_risk_parsing() {
        assert_eq!(parity_of(&json!({"isDemo": true})), "pass");
        assert_eq!(parity_of(&json!({"parity": {"state": "failed"}})), "fail");
        assert_eq!(parity_of(&json!({})), "not checked");

        let revs = vec![
            json!({"label": "Update 1"}),
            json!({"label": "Update 2"}),
            json!({"label": "Update 3"}),
            json!({"label": "Update 4"}),
        ];
        let picked = pick_revisions("Compare Update 2 against Update 4", &revs);
        assert_eq!(picked.len(), 2);
        assert_eq!(picked[0]["label"], "Update 2");
        assert_eq!(picked[1]["label"], "Update 4");

        let prop = json!({"basis": {"rev": "Rev 01", "makespan": 100}});
        assert!(proposal_expired(Some(&prop), "Rev 01", Some(100.0)).is_none());
        assert!(proposal_expired(Some(&prop), "Rev 02", Some(100.0)).is_some());
        assert!(proposal_expired(Some(&prop), "Rev 01", Some(105.0)).is_some());

        let ok_fig = check_risk_figures(
            &json!({"probability": 0.35, "optimistic": 2, "most_likely": 5, "pessimistic": 10}),
        );
        assert_eq!(
            ok_fig.figures,
            Some(RiskFigures {
                prob: 35.0,
                o: 2,
                ml: 5,
                p: 10
            })
        );
        let bad_fig = check_risk_figures(
            &json!({"probability": 1.5, "optimistic": 2, "most_likely": 5, "pessimistic": 10}),
        );
        assert!(bad_fig.why.is_some());

        let proj = json!({"activities": [{"id": "A10", "name": "Lift", "status": "NotStart"}]});
        let parsed = parse_model_risks(
            "```json\n{\"risks\":[{\"title\":\"Monsoon swell\",\"text\":\"Swell delays lift\",\"activity_ids\":[\"a10\"],\"category\":\"Weather\",\"probability\":0.4,\"optimistic\":2,\"most_likely\":4,\"pessimistic\":8}]}\n```",
            &proj,
            &[],
        );
        assert!(!parsed.unreadable);
        assert_eq!(parsed.rows.len(), 1);
        assert_eq!(parsed.rows[0]["id"], "M-01");
        assert_eq!(parsed.rows[0]["acts"], json!(["A10"]));
        assert_eq!(parsed.rows[0]["suggest"]["prob"], json!(40.0));

        let bad_json = parse_model_risks("not json at all", &proj, &[]);
        assert!(bad_json.unreadable);
    }
}
