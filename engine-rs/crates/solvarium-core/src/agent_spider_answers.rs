//! Spider minute-engine chat answer formatter & grounding facts
//! (port of `app/src/agent/spiderAnswers.ts`).
//!
//! Pure, zero-panic, zero external deps.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SpiderRowInput {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub start_text: String,
    #[serde(default)]
    pub finish_text: String,
    #[serde(default)]
    pub ls_text: String,
    #[serde(default)]
    pub tf_text: String,
    #[serde(default)]
    pub rc_text: String,
    #[serde(default)]
    pub tf_h: Option<f64>,
    #[serde(default)]
    pub critical: bool,
    #[serde(default)]
    pub drag_h: Option<f64>,
    #[serde(default)]
    pub drag_text: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SpiderViewInput {
    pub rsc: bool,
    pub dur_plan_d: f64,
    pub dur_plan_h: f64,
    pub finish_text: String,
    pub cpm_dur_d: f64,
    pub cpm_dur_h: f64,
    #[serde(default)]
    pub has_run: bool,
    #[serde(default)]
    pub has_drag: bool,
    #[serde(default)]
    pub drag_cal: String,
    #[serde(default)]
    pub rows: Vec<SpiderRowInput>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SpiderImpactResult {
    pub before: f64,
    pub after: f64,
    pub delta: f64,
    #[serde(rename = "finishLabel")]
    pub finish_label: String,
    pub unit: String,
    pub engine: String,
}

#[must_use]
pub fn drag_cal_label(cal: &str) -> &'static str {
    match cal {
        "project" => "the project calendar",
        "24h" => "a 24 h day",
        _ => "the activity's own calendar",
    }
}

fn r1(x: f64) -> f64 {
    (x * 10.0).round() / 10.0
}

fn r2(x: f64) -> f64 {
    (x * 100.0).round() / 100.0
}

fn fmt_num(x: f64) -> String {
    if x.fract() == 0.0 {
        format!("{}", x as i64)
    } else {
        format!("{x}")
    }
}

fn ids_list(list: &[String], n: usize) -> String {
    let head = list.iter().take(n).cloned().collect::<Vec<_>>().join(", ");
    if list.len() > n {
        format!("{head} (+{} more)", list.len() - n)
    } else {
        head
    }
}

/// Answer a Spider query (`when`, `critical`, `duration`, `zerofloat`, `float_of`, `drag`, `rc_duration`).
#[must_use]
pub fn answer_spider_query(q: &Value, view: &SpiderViewInput) -> Option<String> {
    let qtype = q.get("type").and_then(Value::as_str)?;
    let label = if view.rsc {
        "Spider RSC leveled"
    } else {
        "Spider CPM"
    };
    let crit_note = if view.rsc {
        "Spider RSC plan: resource-constrained float 0"
    } else {
        "Spider CPM: total float 0 on the effective calendar"
    };
    let dur_line = format!(
        "{} wd ({} h of working time)",
        fmt_num(r1(view.dur_plan_d)),
        fmt_num(r2(view.dur_plan_h))
    );
    let by_id: HashMap<&str, &SpiderRowInput> =
        view.rows.iter().map(|r| (r.id.as_str(), r)).collect();

    match qtype {
        "when" => {
            let chip = q.get("chip")?;
            if chip.get("kind").and_then(Value::as_str) == Some("activity") {
                let cid = chip.get("id").and_then(Value::as_str)?;
                let a = by_id.get(cid)?;
                let is_start = q.get("qtype").and_then(Value::as_str) == Some("start");
                let verb = if is_start { "starts" } else { "finishes" };
                let when = if is_start {
                    &a.start_text
                } else {
                    &a.finish_text
                };
                return Some(format!(
                    "{} {} {verb} on {when} ({label}; start {}, finish {}).",
                    a.id, a.name, a.start_text, a.finish_text
                ));
            }
            None
        }
        "critical" => {
            let crit: Vec<String> = view
                .rows
                .iter()
                .filter(|r| r.critical)
                .map(|r| format!("{} {}", r.id, r.name))
                .collect();
            Some(format!(
                "{} critical activities ({crit_note}). Project duration {dur_line}, finish {}.\nCritical: {}",
                crit.len(),
                view.finish_text,
                ids_list(&crit, 12)
            ))
        }
        "duration" => Some(format!(
            "Project duration is {dur_line}, finishing {} on the {label} schedule.",
            view.finish_text
        )),
        "zerofloat" => {
            let zero: Vec<String> = view
                .rows
                .iter()
                .filter(|r| r.tf_h.is_some_and(|h| h.abs() < 0.005))
                .map(|r| r.id.clone())
                .collect();
            Some(format!(
                "{} activities have zero total float (Spider CPM, on the effective calendar): {}.",
                zero.len(),
                ids_list(&zero, 12)
            ))
        }
        "float_of" => {
            let chip = q.get("chip")?;
            if chip.get("kind").and_then(Value::as_str) == Some("activity") {
                let cid = chip.get("id").and_then(Value::as_str).unwrap_or("");
                let Some(a) = by_id.get(cid) else {
                    return Some(format!("Activity {cid} not found."));
                };
                let zero = a.tf_h.is_some_and(|h| h.abs() < 0.005);
                let tail = if zero {
                    " — critical path".to_string()
                } else {
                    format!(" (late start {})", a.ls_text)
                };
                let rc = if view.rsc {
                    format!(" Resource-constrained float on the levelled plan: {}.", a.rc_text)
                } else {
                    String::new()
                };
                return Some(format!(
                    "{} {}: total float is {}{tail}.{rc}",
                    a.id, a.name, a.tf_text
                ));
            }
            None
        }
        "drag" => {
            if !view.has_drag {
                return Some(if view.rsc {
                    "RSC drag is not computed yet for this levelled plan: open Level ▾ and choose Compute RSC drag (one re-levelling per activity, it runs in the background). The Gantt drag column fills in when it is done.".into()
                } else {
                    "Drag is not available for this project.".into()
                });
            }
            let mut top: Vec<&SpiderRowInput> = view
                .rows
                .iter()
                .filter(|r| r.drag_h.is_some_and(|h| h > 0.0))
                .collect();
            top.sort_by(|a, b| {
                b.drag_h
                    .unwrap_or(0.0)
                    .total_cmp(&a.drag_h.unwrap_or(0.0))
            });
            top.truncate(5);
            if top.is_empty() {
                return Some("No activity carries positive drag right now.".into());
            }
            let rows_str = top
                .iter()
                .map(|r| {
                    format!(
                        "{} {}: +{}",
                        r.id,
                        r.name,
                        r.drag_text.as_deref().unwrap_or("")
                    )
                })
                .collect::<Vec<_>>()
                .join("\n");
            let how = if view.rsc {
                "Spider RSC, removal and re-levelling".to_string()
            } else {
                format!(
                    "Spider CPM, drag counted in {}",
                    drag_cal_label(&view.drag_cal)
                )
            };
            Some(format!(
                "Highest removal-based drag ({how}):\n{rows_str}\nThe same values are in the Gantt drag column."
            ))
        }
        "rc_duration" => {
            if view.has_run {
                Some(format!(
                    "Resource-constrained duration (Spider RSC): {} wd ({} h of working time), finishing {}. Spider CPM logic bound: {} wd.",
                    fmt_num(r1(view.dur_plan_d)),
                    fmt_num(r2(view.dur_plan_h)),
                    view.finish_text,
                    fmt_num(r1(view.cpm_dur_d)),
                ))
            } else {
                Some(format!(
                    "No Spider RSC plan yet. The Spider CPM logic bound is {} wd ({} h of working time). Open Level ▾ and choose Spider RSC to get the resource-constrained duration.",
                    fmt_num(r1(view.cpm_dur_d)),
                    fmt_num(r2(view.cpm_dur_h)),
                ))
            }
        }
        _ => None,
    }
}

/// Build the grounding header and per-activity fact line for Spider engine models.
#[must_use]
pub fn spider_facts_head(view: &SpiderViewInput) -> String {
    let label = if view.rsc {
        "Spider RSC leveled"
    } else {
        "Spider CPM"
    };
    format!(
        "{label} finish {}; project duration {} wd ({} h of working time). Moments are to the minute on each activity's effective calendar; floats are hours (and days of the activity's own mean working day).\n",
        view.finish_text,
        fmt_num(r1(view.dur_plan_d)),
        fmt_num(r2(view.dur_plan_h)),
    )
}

#[must_use]
pub fn spider_fact_line(view: &SpiderViewInput, id: &str) -> Option<String> {
    let r = view.rows.iter().find(|x| x.id == id)?;
    let crit = if r.critical { " critical" } else { "" };
    if view.rsc {
        Some(format!(
            "start {} finish {} (Spider RSC) · TF {} · RC float {}{crit}",
            r.start_text, r.finish_text, r.tf_text, r.rc_text
        ))
    } else {
        Some(format!(
            "ES {} EF {} · TF {}{crit}",
            r.start_text, r.finish_text, r.tf_text
        ))
    }
}

#[must_use]
pub fn spider_impact(before: f64, after: f64, finish_label: &str) -> SpiderImpactResult {
    SpiderImpactResult {
        before: r1(before),
        after: r1(after),
        delta: r1(after - before),
        finish_label: finish_label.to_string(),
        unit: "wd".into(),
        engine: "spider".into(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn answers_spider_queries_and_impact() {
        let view = SpiderViewInput {
            rsc: false,
            dur_plan_d: 12.5,
            dur_plan_h: 100.0,
            finish_text: "2026-08-10 17:00".into(),
            cpm_dur_d: 12.5,
            cpm_dur_h: 100.0,
            has_run: false,
            has_drag: true,
            drag_cal: "project".into(),
            rows: vec![SpiderRowInput {
                id: "A1".into(),
                name: "Piling".into(),
                start_text: "2026-07-28 08:00".into(),
                finish_text: "2026-08-03 17:00".into(),
                ls_text: "2026-07-28 08:00".into(),
                tf_text: "0h (0d)".into(),
                rc_text: "—".into(),
                tf_h: Some(0.0),
                critical: true,
                drag_h: Some(16.0),
                drag_text: Some("16h (2d)".into()),
            }],
        };
        let dur = answer_spider_query(&json!({"type": "duration"}), &view).unwrap();
        assert!(dur.contains("12.5 wd (100 h of working time)"));
        let imp = spider_impact(12.54, 10.22, "2026-08-07 17:00");
        assert_eq!(imp.delta, -2.3);
    }
}
