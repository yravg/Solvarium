//! Pure compute port of `app/src/agent/workflow/scenarioRun.ts` (Parity Swarm #52, Wave 5 FINAL).
//!
//! Provides deterministic turn scoring, impact evaluation, explore bound checks,
//! and stage/score aggregation for offshore principal-planner scenario replays.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ScenarioTurnAnswer {
    pub kind: String,
    pub value: Value,
    pub ids: Vec<String>,
    #[serde(default)]
    pub edits: Vec<Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ScenarioTurnExpectation {
    pub q: String,
    #[serde(default)]
    pub stage: Option<String>,
    #[serde(default)]
    pub kind: Option<String>,
    #[serde(default)]
    pub value: Option<Value>,
    #[serde(default)]
    pub ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct TurnScore {
    pub pass: bool,
    pub why: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ScenarioTurnRow {
    pub q: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub kind: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub value: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ids: Option<Vec<String>>,
    pub pass: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pending: Option<bool>,
    pub detail: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub got: Option<ScenarioTurnAnswer>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ScenarioStageResult {
    pub stage: String,
    pub pass: bool,
    pub passes: usize,
    pub total: usize,
    pub value: String,
    pub detail: String,
    pub turns: Vec<ScenarioTurnRow>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct PendingItem {
    pub stage: String,
    pub q: String,
    pub why: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ScenarioRunResult {
    pub id: String,
    pub stages: Vec<ScenarioStageResult>,
    pub score: i64,
    pub pending: Vec<PendingItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ExploreCheck {
    pub ok: bool,
    pub text: String,
}

fn value_as_f64(v: &Value) -> Option<f64> {
    match v {
        Value::Number(n) => n.as_f64(),
        Value::String(s) => s.trim().parse::<f64>().ok(),
        Value::Bool(b) => Some(if *b { 1.0 } else { 0.0 }),
        Value::Null => Some(0.0),
        _ => None,
    }
}

/// Numeric near-equality check matching `Math.abs(Number(a) - Number(b)) < 1e-6`.
pub fn near(a: &Value, b: &Value) -> bool {
    match (value_as_f64(a), value_as_f64(b)) {
        (Some(x), Some(y)) if x.is_finite() && y.is_finite() => (x - y).abs() < 1e-6,
        _ => false,
    }
}

/// Working days one edit adds to its activity (`after - before`).
pub fn edit_delay(edit: &Value) -> f64 {
    let after = edit.get("after").and_then(value_as_f64).unwrap_or(f64::NAN);
    let before = edit
        .get("before")
        .and_then(value_as_f64)
        .unwrap_or(f64::NAN);
    after - before
}

fn fmt_js_val(v: &Value) -> String {
    match v {
        Value::Null => "null".to_string(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                i.to_string()
            } else if let Some(u) = n.as_u64() {
                u.to_string()
            } else if let Some(f) = n.as_f64() {
                if f.fract() == 0.0 && f.abs() < 1e15 {
                    format!("{}", f as i64)
                } else {
                    format!("{f}")
                }
            } else {
                n.to_string()
            }
        }
        Value::String(s) => s.clone(),
        _ => v.to_string(),
    }
}

/// Score a single turn's expectation against the parser's answer.
pub fn score_turn(turn: &ScenarioTurnExpectation, got: Option<&ScenarioTurnAnswer>) -> TurnScore {
    let Some(got) = got else {
        return TurnScore {
            pass: false,
            why: "no edit proposed".to_string(),
        };
    };
    if got.kind.is_empty() || got.kind == "unknown" {
        return TurnScore {
            pass: false,
            why: "no edit proposed".to_string(),
        };
    }
    let want_kind = turn.kind.as_deref().unwrap_or("");
    if got.kind != want_kind {
        return TurnScore {
            pass: false,
            why: format!("operation {}, want {}", got.kind, want_kind),
        };
    }
    let want_val = turn.value.as_ref().unwrap_or(&Value::Null);
    if !near(&got.value, want_val) {
        return TurnScore {
            pass: false,
            why: format!(
                "value {}, want {}",
                fmt_js_val(&got.value),
                fmt_js_val(want_val)
            ),
        };
    }
    let mut a = got.ids.clone();
    a.sort();
    let a_str = a.join(",");
    let mut b = turn.ids.clone();
    b.sort();
    let b_str = b.join(",");
    if a_str != b_str {
        let a_disp = if a_str.is_empty() { "∅" } else { &a_str };
        return TurnScore {
            pass: false,
            why: format!("scope {}, want {}", a_disp, b_str),
        };
    }
    TurnScore {
        pass: true,
        why: String::new(),
    }
}

/// Evaluate a list of turns against their pre-computed parser answers.
pub fn turn_rows(
    turns: &[ScenarioTurnExpectation],
    answers: &[ScenarioTurnAnswer],
) -> Result<Vec<ScenarioTurnRow>, String> {
    if turns.len() != answers.len() {
        return Err(format!(
            "turn/answer length mismatch: {} turns vs {} answers",
            turns.len(),
            answers.len()
        ));
    }
    let mut rows = Vec::with_capacity(turns.len());
    for (t, got) in turns.iter().zip(answers.iter()) {
        let s = score_turn(t, Some(got));
        rows.push(ScenarioTurnRow {
            q: t.q.clone(),
            kind: t.kind.clone(),
            value: t.value.clone(),
            ids: Some(t.ids.clone()),
            pass: s.pass,
            pending: Some(!s.pass),
            detail: s.why,
            got: Some(got.clone()),
        });
    }
    Ok(rows)
}

/// Evaluate CPM delay-impact assertions for passing event turns.
/// `after_makespans[i]` is the solved makespan after applying `events[i].got.edits` (if any).
pub fn evaluate_impact_rows(
    events: &[ScenarioTurnRow],
    base_makespan: f64,
    tf_map: &BTreeMap<String, f64>,
    after_makespans: &[Option<f64>],
) -> Result<Vec<ScenarioTurnRow>, String> {
    if !base_makespan.is_finite() {
        return Err("base_makespan must be finite".to_string());
    }
    let mut impacts = Vec::new();
    for (idx, r) in events.iter().enumerate() {
        if !r.pass {
            continue;
        }
        let (Some(got), Some(ids)) = (&r.got, &r.ids) else {
            continue;
        };
        let mut moved: Vec<(String, f64)> = Vec::new();
        for id in ids {
            let mut max_delay = 0.0_f64;
            for e in &got.edits {
                if e.get("activityId").and_then(|v| v.as_str()) == Some(id.as_str()) {
                    let d = edit_delay(e);
                    if d.is_finite() && d > max_delay {
                        max_delay = d;
                    }
                }
            }
            if max_delay > 0.0 {
                moved.push((id.clone(), max_delay));
            }
        }
        if moved.is_empty() {
            continue;
        }
        let actual_opt = after_makespans
            .get(idx)
            .copied()
            .flatten()
            .map(|m| m - base_makespan);
        let expected = moved
            .iter()
            .map(|(id, delay)| {
                let tf = tf_map.get(id).copied().unwrap_or(0.0);
                (delay - tf).max(0.0)
            })
            .fold(0.0_f64, f64::max);
        let ok = actual_opt.is_some_and(|a| (a - expected).abs() < 1e-6);
        let actual_str = actual_opt
            .map(format_num)
            .unwrap_or_else(|| "null".to_string());
        let delays_str = moved
            .iter()
            .map(|(_, d)| format_num(*d))
            .collect::<Vec<_>>()
            .join("/");
        let floats_str = moved
            .iter()
            .map(|(id, _)| format_num(tf_map.get(id).copied().unwrap_or(0.0)))
            .collect::<Vec<_>>()
            .join("/");
        impacts.push(ScenarioTurnRow {
            q: r.q.clone(),
            kind: None,
            value: None,
            ids: None,
            pass: ok,
            pending: None,
            detail: format!(
                "finish +{}, expected +{} (delay {} d − float {} d)",
                actual_str,
                format_num(expected),
                delays_str,
                floats_str
            ),
            got: None,
        });
    }
    Ok(impacts)
}

fn format_num(v: f64) -> String {
    if v.fract() == 0.0 && v.abs() < 1e15 {
        format!("{}", v as i64)
    } else {
        format!("{v}")
    }
}

/// Evaluate explore-stage checks matching `scenarioRun.ts` lines 186-200.
pub fn evaluate_explore_checks(
    base_best_finish: Option<f64>,
    scenarios: &[Value],
    main_res_id: Option<&str>,
) -> Vec<ExploreCheck> {
    let thin: Vec<String> = scenarios
        .iter()
        .filter(|sc| {
            sc.get("solutions")
                .and_then(|v| v.as_array())
                .map_or(0, Vec::len)
                < 5
        })
        .map(|sc| {
            sc.get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string()
        })
        .collect();

    let plus_id = main_res_id.map(|id| format!("plus-{id}"));
    let plus = plus_id.as_deref().and_then(|pid| {
        scenarios
            .iter()
            .find(|sc| sc.get("id").and_then(|v| v.as_str()) == Some(pid))
    });
    let sat = scenarios
        .iter()
        .find(|sc| sc.get("id").and_then(|v| v.as_str()) == Some("saturate"));

    let best_finish = |sc: &Value| -> Option<f64> {
        sc.get("best")
            .and_then(|b| b.get("finish"))
            .and_then(value_as_f64)
    };

    let c1_ok = thin.is_empty();
    let c1_text = if !thin.is_empty() {
        format!("{} under 5 solutions", thin.join(", "))
    } else {
        format!("{} what-ifs, 5+ solutions each", scenarios.len())
    };

    let (c2_ok, c2_text) = match (plus, plus.and_then(best_finish), base_best_finish) {
        (Some(p), Some(pf), Some(bf)) => {
            let pname = p.get("name").and_then(|v| v.as_str()).unwrap_or("");
            (
                pf <= bf,
                format!(
                    "{} {} d vs base {} d",
                    pname,
                    format_num(pf),
                    format_num(bf)
                ),
            )
        }
        _ => (true, "no exclusive resource".to_string()),
    };

    let (c3_ok, c3_text) = match sat.and_then(best_finish) {
        Some(sf) => {
            let all_ok = scenarios
                .iter()
                .filter(|sc| {
                    let id = sc.get("id").and_then(|v| v.as_str()).unwrap_or("");
                    id != "saturate"
                        && id != "overtime"
                        && sc.get("best").is_some_and(|b| !b.is_null())
                })
                .all(|sc| best_finish(sc).is_none_or(|rf| sf <= rf));
            (all_ok, format!("saturate {} d", format_num(sf)))
        }
        None => (true, "no saturate".to_string()),
    };

    vec![
        ExploreCheck {
            ok: c1_ok,
            text: c1_text,
        },
        ExploreCheck {
            ok: c2_ok,
            text: c2_text,
        },
        ExploreCheck {
            ok: c3_ok,
            text: c3_text,
        },
    ]
}

/// Build a single `ScenarioStageResult` matching `addStage` in `scenarioRun.ts`.
pub fn make_stage(
    stage: &str,
    passes: usize,
    total: usize,
    detail: String,
    turns: Vec<ScenarioTurnRow>,
) -> ScenarioStageResult {
    ScenarioStageResult {
        stage: stage.to_string(),
        pass: passes == total,
        passes,
        total,
        value: format!("{passes}/{total}"),
        detail,
        turns,
    }
}

/// Aggregate stages & pending items into a `ScenarioRunResult` matching `scenarioRun.ts`.
pub fn build_scenario_run_result(
    id: &str,
    stages: Vec<ScenarioStageResult>,
    pending: Vec<PendingItem>,
) -> ScenarioRunResult {
    let passes: usize = stages.iter().map(|s| s.passes).sum();
    let total: usize = stages.iter().map(|s| s.total).sum();
    let score = if total > 0 {
        ((100.0 * passes as f64) / total as f64).round() as i64
    } else {
        0
    };
    ScenarioRunResult {
        id: id.to_string(),
        stages,
        score,
        pending,
    }
}

/// Validate a raw scenario JSON object before running (zero panics, typed Err).
pub fn validate_scenario_input(scenario: &Value) -> Result<String, String> {
    let obj = scenario
        .as_object()
        .ok_or_else(|| "scenario must be a JSON object".to_string())?;
    let id = obj
        .get("id")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "scenario.id must be a non-empty string".to_string())?;
    Ok(id.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn score_turn_pass_and_failure_reasons() {
        let turn = ScenarioTurnExpectation {
            q: "Delay #A2 by 5 days".to_string(),
            stage: Some("event".to_string()),
            kind: Some("delay_start".to_string()),
            value: Some(json!(5)),
            ids: vec!["A2".to_string()],
        };
        let got_ok = ScenarioTurnAnswer {
            kind: "delay_start".to_string(),
            value: json!(5.0),
            ids: vec!["A2".to_string()],
            edits: vec![json!({"activityId": "A2", "before": 0, "after": 5})],
        };
        assert_eq!(
            score_turn(&turn, Some(&got_ok)),
            TurnScore {
                pass: true,
                why: String::new()
            }
        );

        let got_unknown = ScenarioTurnAnswer {
            kind: "unknown".to_string(),
            value: json!(0),
            ids: vec![],
            edits: vec![],
        };
        assert_eq!(
            score_turn(&turn, Some(&got_unknown)).why,
            "no edit proposed"
        );

        let got_scope = ScenarioTurnAnswer {
            kind: "delay_start".to_string(),
            value: json!(5),
            ids: vec![],
            edits: vec![],
        };
        assert_eq!(score_turn(&turn, Some(&got_scope)).why, "scope ∅, want A2");
    }

    #[test]
    fn impact_and_explore_and_malformed_inputs() {
        let events = vec![ScenarioTurnRow {
            q: "Delay #A2 by 5 days".to_string(),
            kind: Some("delay_start".to_string()),
            value: Some(json!(5)),
            ids: Some(vec!["A2".to_string()]),
            pass: true,
            pending: Some(false),
            detail: String::new(),
            got: Some(ScenarioTurnAnswer {
                kind: "delay_start".to_string(),
                value: json!(5),
                ids: vec!["A2".to_string()],
                edits: vec![json!({"activityId": "A2", "before": 0, "after": 5})],
            }),
        }];
        let mut tf = BTreeMap::new();
        tf.insert("A2".to_string(), 2.0);
        let imp = evaluate_impact_rows(&events, 50.0, &tf, &[Some(53.0)]).unwrap();
        assert_eq!(imp.len(), 1);
        assert!(imp[0].pass);
        assert_eq!(
            imp[0].detail,
            "finish +3, expected +3 (delay 5 d − float 2 d)"
        );

        assert!(evaluate_impact_rows(&events, f64::NAN, &tf, &[]).is_err());
        assert!(turn_rows(&[], &[events[0].got.clone().unwrap()]).is_err());
        assert!(validate_scenario_input(&json!(null)).is_err());
        assert!(validate_scenario_input(&json!({"id": "  "})).is_err());
        assert_eq!(
            validate_scenario_input(&json!({"id": "offshore-1"})).unwrap(),
            "offshore-1"
        );
    }
}
