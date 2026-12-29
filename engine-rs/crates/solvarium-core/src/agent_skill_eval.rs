//! Pure Rust port of `app/src/agent/skillEval.ts`.
//!
//! Skill Lab evaluation helpers: placeholder expansion (`fill_skill`), golden-case
//! scoring (`check_case`), run comparison (`compare_runs`), failure edit suggestions
//! (`suggest_edit`), and moved-case diffing (`moved_cases`).

use std::collections::{BTreeSet, HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct SkillRouteResult {
    pub route: String,
    pub kind: Option<String>,
    pub value: Option<f64>,
    #[serde(default)]
    pub ids: Vec<String>,
    #[serde(default)]
    pub summary: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct SkillCaseExpect {
    pub route: String,
    pub kind: Option<String>,
    pub value: Option<f64>,
    pub ids: Option<Vec<String>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SkillCheckWhy {
    pub key: String,
    pub vals: Map<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SkillCheckResult {
    pub id: String,
    pub pass: bool,
    pub why: SkillCheckWhy,
    pub ev: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillEvalCaseResult {
    pub case_id: String,
    pub pass: bool,
    #[serde(default)]
    pub got: Option<SkillRouteResult>,
    #[serde(default)]
    pub checks: Vec<SkillCheckResult>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct SkillEvalRun {
    #[serde(default)]
    pub ms: f64,
    #[serde(default)]
    pub total: usize,
    #[serde(default)]
    pub results: Vec<SkillEvalCaseResult>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RunScoreSummary {
    pub pass: usize,
    pub total: usize,
    pub pct: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PerCheckScore {
    pub id: String,
    pub a: usize,
    pub b: usize,
    pub total: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillRunComparison {
    pub before: RunScoreSummary,
    pub after: RunScoreSummary,
    pub delta: i64,
    pub fixed: Vec<String>,
    pub new_miss: Vec<String>,
    pub strip_a: Vec<String>,
    pub strip_b: Vec<String>,
    pub per_check: Vec<PerCheckScore>,
    pub ms_a: f64,
    pub ms_b: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct EditSuggestion {
    pub key: String,
    pub vals: Map<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MovedCase {
    pub id: String,
    pub name: String,
    pub fixed: bool,
}

fn hash_pill(s: &str) -> String {
    if s.chars().any(char::is_whitespace) {
        format!("#\"{s}\"")
    } else {
        format!("#{s}")
    }
}

/// Fill `{wbs}`, `{act}`, `{actName}`, `{pct}` placeholders using case `vars` with fallback
/// defaults `(default_wbs, default_act, default_act_name)` and optional `ask` suffix.
#[must_use]
pub fn fill_skill(
    prompt: &str,
    vars: &HashMap<String, String>,
    defaults: (&str, &str, &str),
    ask: &str,
) -> String {
    let wbs = vars
        .get("wbs")
        .filter(|s| !s.is_empty())
        .map(|s| hash_pill(s))
        .unwrap_or_else(|| defaults.0.to_string());
    let act = vars
        .get("act")
        .filter(|s| !s.is_empty())
        .map(|s| hash_pill(s))
        .unwrap_or_else(|| defaults.1.to_string());
    let act_name = vars
        .get("actName")
        .filter(|s| !s.is_empty())
        .cloned()
        .unwrap_or_else(|| defaults.2.to_string());
    let pct = vars
        .get("pct")
        .filter(|s| !s.is_empty())
        .map(String::as_str)
        .unwrap_or("10");

    let text = prompt
        .replace("{wbs}", &wbs)
        .replace("{act}", &act)
        .replace("{actName}", &act_name)
        .replace("{pct}", pct);
    if ask.is_empty() {
        text.trim().to_string()
    } else {
        format!("{text} {ask}").trim().to_string()
    }
}

fn map_of(pairs: &[(&str, Value)]) -> Map<String, Value> {
    let mut m = Map::new();
    for (k, v) in pairs {
        m.insert((*k).to_string(), v.clone());
    }
    m
}

/// Evaluate named checks (`route`, optional `kind`, optional `value`, optional `scope`, `proposal`).
#[must_use]
pub fn check_case(expect: &SkillCaseExpect, got: &SkillRouteResult) -> Vec<SkillCheckResult> {
    let mut out = Vec::new();
    let route_ok = got.route == expect.route;
    let route_ev = if !got.summary.is_empty() {
        got.summary.clone()
    } else if !got.route.is_empty() {
        got.route.clone()
    } else {
        "none".to_string()
    };
    out.push(SkillCheckResult {
        id: "route".to_string(),
        pass: route_ok,
        why: SkillCheckWhy {
            key: if route_ok { "route_ok" } else { "route_bad" }.to_string(),
            vals: map_of(&[("got", json!(got.route)), ("want", json!(expect.route))]),
        },
        ev: vec![route_ev],
    });

    if let Some(ref want_kind) = expect.kind {
        let got_kind = got.kind.as_deref().unwrap_or("-");
        let ok = got.kind.as_deref() == Some(want_kind.as_str());
        out.push(SkillCheckResult {
            id: "kind".to_string(),
            pass: ok,
            why: SkillCheckWhy {
                key: if ok { "kind_ok" } else { "kind_bad" }.to_string(),
                vals: map_of(&[("got", json!(got_kind)), ("want", json!(want_kind))]),
            },
            ev: vec![got_kind.to_string()],
        });
    }

    if let Some(want_val) = expect.value {
        let ok = got.value.is_some_and(|v| (v - want_val).abs() < 1e-6);
        let got_v = match got.value {
            Some(v) => json!(v),
            None => json!("-"),
        };
        let ev_str = match got.value {
            Some(v) => {
                if v.fract().abs() < f64::EPSILON {
                    format!("{}", v as i64)
                } else {
                    format!("{v}")
                }
            }
            None => "null".to_string(),
        };
        out.push(SkillCheckResult {
            id: "value".to_string(),
            pass: ok,
            why: SkillCheckWhy {
                key: if ok { "value_ok" } else { "value_bad" }.to_string(),
                vals: map_of(&[("got", got_v), ("want", json!(want_val))]),
            },
            ev: vec![ev_str],
        });
    }

    if let Some(ref want_ids) = expect.ids {
        let a: BTreeSet<&str> = got.ids.iter().map(String::as_str).collect();
        let b: BTreeSet<&str> = want_ids.iter().map(String::as_str).collect();
        let a_str: Vec<&str> = a.into_iter().collect();
        let b_str: Vec<&str> = b.into_iter().collect();
        let a_joined = a_str.join(",");
        let b_joined = b_str.join(",");
        let ok = a_joined == b_joined;
        out.push(SkillCheckResult {
            id: "scope".to_string(),
            pass: ok,
            why: SkillCheckWhy {
                key: if ok { "scope_ok" } else { "scope_bad" }.to_string(),
                vals: map_of(&[
                    (
                        "got",
                        json!(if a_joined.is_empty() { "-" } else { &a_joined }),
                    ),
                    (
                        "want",
                        json!(if b_joined.is_empty() { "-" } else { &b_joined }),
                    ),
                ]),
            },
            ev: vec![format!("{} / {}", got.ids.len(), want_ids.len())],
        });
    }

    let prop_key = if got.route == "edit" || got.route == "struct" {
        "proposal_ok"
    } else {
        "proposal_none"
    };
    out.push(SkillCheckResult {
        id: "proposal".to_string(),
        pass: true,
        why: SkillCheckWhy {
            key: prop_key.to_string(),
            vals: Map::new(),
        },
        ev: Vec::new(),
    });

    out
}

/// Compare two skill evaluation runs (`a` before, `b` after) over `case_ids`.
#[must_use]
pub fn compare_runs(
    a: Option<&SkillEvalRun>,
    b: Option<&SkillEvalRun>,
    case_ids: &[String],
) -> SkillRunComparison {
    let ra: HashMap<&str, &SkillEvalCaseResult> = a
        .map(|r| r.results.iter().map(|x| (x.case_id.as_str(), x)).collect())
        .unwrap_or_default();
    let rb: HashMap<&str, &SkillEvalCaseResult> = b
        .map(|r| r.results.iter().map(|x| (x.case_id.as_str(), x)).collect())
        .unwrap_or_default();

    let ids: Vec<&str> = case_ids
        .iter()
        .map(String::as_str)
        .filter(|id| ra.contains_key(id) && rb.contains_key(id))
        .collect();
    let n = ids.len();
    let pct = |p: usize| -> i64 {
        if n == 0 {
            0
        } else {
            ((100.0 * p as f64) / n as f64).round() as i64
        }
    };

    let mut strip_a = Vec::with_capacity(n);
    let mut strip_b = Vec::with_capacity(n);
    let mut fixed = Vec::new();
    let mut new_miss = Vec::new();
    let mut pa = 0usize;
    let mut pb = 0usize;

    for &id in &ids {
        let xa = ra[id].pass;
        let yb = rb[id].pass;
        if xa {
            pa += 1;
            strip_a.push("p".to_string());
        } else {
            strip_a.push("f".to_string());
        }
        if yb {
            pb += 1;
            if xa {
                strip_b.push("p".to_string());
            } else {
                strip_b.push("x".to_string());
                fixed.push(id.to_string());
            }
        } else if xa {
            strip_b.push("n".to_string());
            new_miss.push(id.to_string());
        } else {
            strip_b.push("f".to_string());
        }
    }

    let mut seen_checks = HashSet::new();
    let mut check_ids = Vec::new();
    for &id in &ids {
        for k in &rb[id].checks {
            if seen_checks.insert(k.id.clone()) {
                check_ids.push(k.id.clone());
            }
        }
    }
    let per_check = check_ids
        .into_iter()
        .map(|cid| {
            let count_in = |m: &HashMap<&str, &SkillEvalCaseResult>| -> usize {
                ids.iter()
                    .filter(|&&id| {
                        m[id]
                            .checks
                            .iter()
                            .find(|k| k.id == cid)
                            .is_some_and(|k| k.pass)
                    })
                    .count()
            };
            let total = ids
                .iter()
                .filter(|&&id| rb[id].checks.iter().any(|k| k.id == cid))
                .count();
            let a_cnt = count_in(&ra);
            let b_cnt = count_in(&rb);
            PerCheckScore {
                id: cid,
                a: a_cnt,
                b: b_cnt,
                total,
            }
        })
        .collect();

    let pct_a = pct(pa);
    let pct_b = pct(pb);
    SkillRunComparison {
        before: RunScoreSummary {
            pass: pa,
            total: n,
            pct: pct_a,
        },
        after: RunScoreSummary {
            pass: pb,
            total: n,
            pct: pct_b,
        },
        delta: pct_b - pct_a,
        fixed,
        new_miss,
        strip_a,
        strip_b,
        per_check,
        ms_a: a
            .filter(|r| r.total > 0)
            .map_or(0.0, |r| r.ms / r.total as f64),
        ms_b: b
            .filter(|r| r.total > 0)
            .map_or(0.0, |r| r.ms / r.total as f64),
    }
}

/// Deterministic edit suggestion from the first failing check of a case result.
#[must_use]
pub fn suggest_edit(result: Option<&SkillEvalCaseResult>) -> Option<EditSuggestion> {
    let res = result?;
    let f = res.checks.iter().find(|k| !k.pass)?;
    let g = res.got.as_ref()?;
    let v = &f.why.vals;
    if f.id == "route" && g.route == "none" {
        return Some(EditSuggestion {
            key: "sug_none".to_string(),
            vals: Map::new(),
        });
    }
    if f.id == "route" {
        return Some(EditSuggestion {
            key: "sug_route".to_string(),
            vals: map_of(&[
                ("got", json!(g.route)),
                ("want", v.get("want").cloned().unwrap_or(Value::Null)),
            ]),
        });
    }
    let key = match f.id.as_str() {
        "kind" => "sug_kind",
        "value" => "sug_value",
        _ => "sug_scope",
    };
    Some(EditSuggestion {
        key: key.to_string(),
        vals: map_of(&[
            ("got", v.get("got").cloned().unwrap_or(Value::Null)),
            ("want", v.get("want").cloned().unwrap_or(Value::Null)),
        ]),
    })
}

/// List cases that transitioned between pass and fail across two runs.
#[must_use]
pub fn moved_cases(cmp: &SkillRunComparison, cases: &[(String, String)]) -> Vec<MovedCase> {
    let fixed: HashSet<&str> = cmp.fixed.iter().map(String::as_str).collect();
    let new_miss: HashSet<&str> = cmp.new_miss.iter().map(String::as_str).collect();
    cases
        .iter()
        .filter(|(id, _)| fixed.contains(id.as_str()) || new_miss.contains(id.as_str()))
        .map(|(id, name)| MovedCase {
            id: id.clone(),
            name: name.clone(),
            fixed: fixed.contains(id.as_str()),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fills_checks_compares_and_suggests() {
        let mut vars = HashMap::new();
        vars.insert("wbs".to_string(), "Deck works".to_string());
        vars.insert("pct".to_string(), "25".to_string());
        let txt = fill_skill(
            "Reduce {wbs} by {pct}%",
            &vars,
            ("#S1", "#A1", "Pour"),
            "please",
        );
        assert_eq!(txt, "Reduce #\"Deck works\" by 25% please");

        let exp = SkillCaseExpect {
            route: "edit".to_string(),
            kind: Some("multiply_duration".to_string()),
            value: Some(0.75),
            ids: Some(vec!["A2".to_string(), "A1".to_string()]),
        };
        let got = SkillRouteResult {
            route: "edit".to_string(),
            kind: Some("multiply_duration".to_string()),
            value: Some(0.75),
            ids: vec!["A1".to_string(), "A2".to_string()],
            summary: "reduce".to_string(),
        };
        let checks = check_case(&exp, &got);
        assert!(checks.iter().all(|c| c.pass));
    }
}
