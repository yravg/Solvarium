//! Pure Rust port of `app/src/agent/controlAnswers.ts`.
//!
//! Project-controls chat routing (`route_control`, `control_follow`), rule-of-credit
//! weights parser (`parse_weights`), warning lines (`warn_lines`), and deterministic
//! follow-up markdown formatters.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::agent_answers::source_line;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WeightStep {
    pub name: String,
    pub w: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ParsedWeightsResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub key: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub steps: Option<Vec<WeightStep>>,
}

fn starts_with_ask_for(lo: &str) -> bool {
    let t = lo.trim_start();
    t.starts_with("where ")
        || t.starts_with("how do ")
        || t.starts_with("how can ")
        || t.starts_with("how to ")
        || t.starts_with("which screen")
        || t.starts_with("which window")
        || t.starts_with("which tab")
        || t.starts_with("which menu")
        || t.starts_with("open ")
}

fn is_dash_edit(lo: &str) -> bool {
    [
        "add", "put", "place", "insert", "widget", "tile", "remove", "move", "resize", "make",
        "build", "create",
    ]
    .iter()
    .any(|w| {
        lo.split(|c: char| !c.is_ascii_alphanumeric())
            .any(|t| t == *w)
    }) || lo.contains("to the dashboard")
        || lo.contains("on the dashboard")
        || lo.contains("onto the dashboard")
        || lo.contains("to dashboard")
}

/// Route a project-controls question (`warn`, `mta`, `trend`, `scurve`, `manpower`,
/// `portfolio`, `kpi`, `weights`).
#[must_use]
pub fn route_control(msg: &str) -> Option<&'static str> {
    let lo = msg.to_ascii_lowercase();
    if starts_with_ask_for(&lo) {
        return None;
    }
    if ((lo.contains("warn me")
        || lo.contains("warn us")
        || lo.contains("alert me")
        || lo.contains("notify me")
        || lo.contains("flag me"))
        && (lo.contains("cpi") || lo.contains("spi") || lo.contains("bei") || lo.contains("float")))
        || lo.contains("warning rules")
        || lo.contains("kpi warnings")
        || lo.contains("my thresholds")
        || lo.contains("set thresholds")
    {
        return Some("warn");
    }
    if !is_dash_edit(&lo)
        && !lo.contains(" as a ")
        && !lo.contains(" to an ")
        && !lo.contains(" to a ")
        && (lo.contains("milestone trend")
            || lo
                .split(|c: char| !c.is_ascii_alphanumeric())
                .any(|w| w == "mta")
            || (lo.contains("milestone")
                && (lo.contains("movement") || lo.contains("slippage") || lo.contains("drift"))
                && (lo.contains("update") || lo.contains("version") || lo.contains("month"))))
    {
        return Some("mta");
    }
    if !is_dash_edit(&lo)
        && !lo.contains(" as a ")
        && !lo.contains("probabilit")
        && (lo.contains("trend analysis")
            || lo.contains("trend report")
            || lo.contains("trend table")
            || lo.contains("finish trend")
            || lo.contains("bei trend")
            || lo.contains("float trend")
            || (lo.contains("trend")
                && (lo.contains("update")
                    || lo.contains("version")
                    || lo.contains("revision")
                    || lo.contains("month")
                    || lo.contains("period")
                    || lo.contains("baseline"))))
    {
        return Some("trend");
    }
    if !is_dash_edit(&lo)
        && !lo.contains("banana")
        && !(lo.contains("change ")
            && (lo.contains(" to an s") || lo.contains(" to a s") || lo.contains(" to s-curve")))
        && (lo.contains("s-curve")
            || lo.contains("s curve")
            || lo.contains("scurve")
            || (lo.contains("planned")
                && lo.contains("actual")
                && (lo.contains("progress") || lo.contains("curve") || lo.contains("cost"))))
    {
        return Some("scurve");
    }
    if !is_dash_edit(&lo)
        && lo.contains("peak")
        && (lo.contains("manpower")
            || lo.contains("man power")
            || lo.contains("headcount")
            || lo.contains("head count")
            || lo.contains("labour")
            || lo.contains("labor")
            || lo.contains("workforce")
            || lo.contains("crew")
            || lo.contains("people")
            || lo.contains("worker")
            || lo.contains("resource"))
    {
        return Some("manpower");
    }
    if lo.contains("portfolio")
        || (lo.contains("roll-up") || lo.contains("roll up") || lo.contains("rollup"))
            && (lo.contains("project") || lo.contains("pmo"))
        || lo.contains("all my projects")
        || lo.contains("all projects")
        || lo.contains("pmo report")
        || lo.contains("pmo summary")
        || lo.contains("pmo status")
    {
        return Some("portfolio");
    }
    if !is_dash_edit(&lo)
        && !lo.contains("as a kpi")
        && !lo.contains("as kpi")
        && !lo.contains("red")
        && !lo.contains("amber")
        && !lo.contains("green")
        && (lo
            .split(|c: char| !c.is_ascii_alphanumeric())
            .any(|w| w == "kpi" || w == "kpis")
            || lo.contains("management dashboard")
            || lo.contains("weekly scorecard")
            || lo.contains("monday indicators"))
    {
        return Some("kpi");
    }
    if lo.contains("weights:")
        || lo.contains("weights=")
        || lo.contains("weight:")
        || lo.contains("weight=")
    {
        return Some("weights");
    }
    None
}

/// Detect a project-controls follow-up question (`worst-kpi`, `breach`, `scurve-end`,
/// `peak-when`, `worst-project`, `most-moved`, `decisions-slide`, `by-discipline`).
#[must_use]
pub fn control_follow(msg: &str) -> Option<&'static str> {
    let lo = msg.to_ascii_lowercase();
    if lo.contains("which kpi is the worst") || lo.contains("worst kpi") {
        return Some("worst-kpi");
    }
    if lo.contains("thresholds are breached")
        || lo.contains("thresholds were breached")
        || lo.contains("threshold are breached")
        || lo.contains("which of those thresholds")
    {
        return Some("breach");
    }
    if lo.contains("actual behind the planned") || lo.contains("behind the planned at the end") {
        return Some("scurve-end");
    }
    if lo.trim_start().starts_with("when is the peak") {
        return Some("peak-when");
    }
    if lo.contains("which project is the worst") {
        return Some("worst-project");
    }
    if lo.contains("which milestone moved the most") {
        return Some("most-moved");
    }
    if lo.contains("decisions needed slide")
        || lo.contains("decision needed slide")
        || lo.contains("add the decisions needed")
    {
        return Some("decisions-slide");
    }
    if lo.trim_start().starts_with("show it per discipline") {
        return Some("by-discipline");
    }
    None
}

/// Parse rule-of-credit weights (`"weights: piping: erect 60, weld 30, test 10"`).
#[must_use]
pub fn parse_weights(msg: &str) -> ParsedWeightsResult {
    let lo = msg.to_ascii_lowercase();
    let body_start = ["weights:", "weights=", "weight:", "weight="]
        .iter()
        .filter_map(|p| lo.find(p).map(|i| i + p.len()))
        .min();
    let Some(start) = body_start else {
        return ParsedWeightsResult {
            ok: false,
            reason: Some("write the weights as piping: erect 60, weld 30, test 10".to_string()),
            key: None,
            steps: None,
        };
    };
    let rest = &msg[start..];
    let end = rest.find(['?', '.', '!']).unwrap_or(rest.len());
    let body = rest[..end].trim();
    let (mut key, steps_str) = if let Some((k, s)) = body.split_once(':') {
        (k.trim().to_ascii_lowercase(), s.trim())
    } else {
        (String::new(), body)
    };
    let mut steps = Vec::new();
    for raw_part in steps_str.split([',', ';']) {
        for part in raw_part.split(" and ") {
            let p = part.trim();
            if p.is_empty() {
                continue;
            }
            let p_no_pct = p.trim_end_matches('%').trim();
            let Some(sp) = p_no_pct.rfind(char::is_whitespace) else {
                return ParsedWeightsResult {
                    ok: false,
                    reason: Some(
                        "write the weights as piping: erect 60, weld 30, test 10".to_string(),
                    ),
                    key: None,
                    steps: None,
                };
            };
            let name = p_no_pct[..sp].trim().to_ascii_lowercase();
            let Ok(w) = p_no_pct[sp + 1..].trim().parse::<f64>() else {
                return ParsedWeightsResult {
                    ok: false,
                    reason: Some(
                        "write the weights as piping: erect 60, weld 30, test 10".to_string(),
                    ),
                    key: None,
                    steps: None,
                };
            };
            steps.push(WeightStep { name, w });
        }
    }
    if key.is_empty()
        && let Some(first) = steps.first_mut()
        && let Some((k, rest)) = first.name.split_once(char::is_whitespace)
    {
        let rest_trim = rest.trim();
        if !k.is_empty() && !rest_trim.is_empty() {
            key = k.to_string();
            first.name = rest_trim.to_string();
        }
    }
    if steps.len() < 2 {
        return ParsedWeightsResult {
            ok: false,
            reason: Some("a rule of credit needs at least two steps".to_string()),
            key: None,
            steps: None,
        };
    }
    let sum: f64 = steps.iter().map(|s| s.w).sum();
    if (sum - 100.0).abs() > 0.01 {
        let sum_r = (sum * 10.0).round() / 10.0;
        let sum_s = if sum_r.fract().abs() < f64::EPSILON {
            format!("{}", sum_r as i64)
        } else {
            format!("{sum_r}")
        };
        return ParsedWeightsResult {
            ok: false,
            reason: Some(format!("the weights add up to {sum_s}, not 100")),
            key: None,
            steps: None,
        };
    }
    ParsedWeightsResult {
        ok: true,
        reason: None,
        key: Some(key),
        steps: Some(steps),
    }
}

#[must_use]
pub fn too_few_text(n: usize, what: &str) -> String {
    let have = if n > 0 {
        "only one is saved"
    } else {
        "this schedule is not saved as a version yet"
    };
    format!(
        "{what} needs at least two saved versions of this project; {have}. To add one: save each update as a version (say \"save this as a new version\", or Projects, Save version), or import last period's file as a version (Projects, Import a version file); then ask again."
    )
}

#[must_use]
pub fn most_moved_missing(n: usize) -> String {
    let have = if n > 0 {
        format!("{n} is saved")
    } else {
        "0 are saved".to_string()
    };
    format!(
        "**Milestone:** ranking the move needs at least 2 saved versions; {have}. Import the previous update as a version, then ask which milestone moved the most."
    )
}

#[must_use]
pub fn decisions_slide_text() -> &'static str {
    "**Decisions needed slide:** it sits at the end of the committee topics, after Top risks. Fill the decisions the committee is asked to take; the schedule does not store them."
}

#[must_use]
pub fn worst_kpi_text(k: &Value, rev: Option<&str>, data_date: Option<&str>) -> String {
    let mut rows: Vec<(&str, f64)> = Vec::new();
    if let Some(v) = k.get("cpi").and_then(Value::as_f64) {
        rows.push(("CPI", v));
    }
    if let Some(v) = k.get("spi").and_then(Value::as_f64) {
        rows.push(("SPI", v));
    }
    if let Some(v) = k.get("spit").and_then(Value::as_f64) {
        rows.push(("SPI(t)", v));
    }
    if let Some(v) = k
        .get("bei")
        .and_then(|b| b.get("value"))
        .and_then(Value::as_f64)
    {
        rows.push(("BEI", v));
    }
    let mut lines = Vec::new();
    if rows.is_empty() {
        let crit = k.get("critical").and_then(Value::as_u64).unwrap_or(0);
        lines.push(format!(
            "**Worst KPI:** no index is on this schedule to rank. Critical open activities: {crit}."
        ));
    } else {
        rows.sort_by(|a, b| {
            a.1.partial_cmp(&b.1)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| a.0.cmp(b.0))
        });
        let w = rows[0];
        let rest = rows[1..]
            .iter()
            .map(|(nm, v)| format!("{nm} {v:.2}"))
            .collect::<Vec<_>>()
            .join(", ");
        let red = if w.1 < 1.0 {
            " and is red against 1.00"
        } else {
            ""
        };
        let rest_s = if rest.is_empty() {
            String::new()
        } else {
            format!(" ({rest})")
        };
        lines.push(format!(
            "**Worst KPI:** {} {:.2} is the lowest{red}{rest_s}.",
            w.0, w.1
        ));
    }
    if rev.is_some() || data_date.is_some() {
        lines.push(source_line(
            "KPI set (analysis/reports/controlKpis.js kpiOf)",
            rev,
            data_date,
        ));
    }
    lines.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn routes_controls_and_parses_weights() {
        assert_eq!(
            route_control("Show milestone trend over updates"),
            Some("mta")
        );
        assert_eq!(
            route_control("What is our S-curve progress?"),
            Some("scurve")
        );
        assert_eq!(control_follow("Which KPI is the worst?"), Some("worst-kpi"));
        let w = parse_weights("weights: piping: erect 60, weld 30, test 10");
        assert!(w.ok);
        assert_eq!(w.key.as_deref(), Some("piping"));
        assert_eq!(w.steps.as_ref().map(Vec::len), Some(3));
        let bad = parse_weights("weights: a 50, b 30");
        assert!(!bad.ok);
        assert!(
            worst_kpi_text(&json!({ "cpi": 0.85, "spi": 0.92 }), None, None).contains("CPI 0.85")
        );
    }
}
