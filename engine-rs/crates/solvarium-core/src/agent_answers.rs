//! Pure Rust port of `app/src/agent/answers.ts`.
//!
//! Deterministic schedule-question routing (`route_answer_core`), source attribution lines
//! (`source_line`, `with_source`), finish/update/CP-change/variance formatters, and `evm_ids`.

use serde_json::Value;

use crate::agent_progress_files::dmy;

fn sg(n: Option<i64>) -> String {
    match n {
        None => "—".to_string(),
        Some(v) if v > 0 => format!("+{v}"),
        Some(v) if v < 0 => format!("−{}", v.unsigned_abs()),
        Some(_) => "0".to_string(),
    }
}

fn list_str(xs: &[String], n: usize) -> String {
    let head = xs.iter().take(n).cloned().collect::<Vec<_>>().join(", ");
    if xs.len() > n {
        format!("{head} and {} more", xs.len() - n)
    } else {
        head
    }
}

fn starts_with_ask_for(lo: &str) -> bool {
    let t = lo.trim_start();
    if t.starts_with("open ") || t == "open" {
        return true;
    }
    if t.starts_with("how do ") || t.starts_with("how can ") || t.starts_with("how to ") {
        return true;
    }
    if t.starts_with("which screen")
        || t.starts_with("which window")
        || t.starts_with("which tab")
        || t.starts_with("which menu")
    {
        return true;
    }
    if let Some(after_where) = t.strip_prefix("where ") {
        let rest = after_where.trim_start();
        let status_q = (rest.starts_with("are ")
            || rest.starts_with("do ")
            || rest.starts_with("is ")
            || rest.starts_with("stand "))
            && (rest.contains(" we") || rest.contains(" our"));
        return !status_q;
    }
    false
}

/// Pure check whether `msg` asks for project/forecast finish date (`wantsFinish`).
#[must_use]
pub fn wants_finish(msg: &str) -> bool {
    let lo = msg.to_ascii_lowercase();
    if lo.contains("forecast finish") {
        return true;
    }
    let has_finish_noun =
        lo.contains("finish") || lo.contains("completion") || lo.contains("end date");
    if (lo.contains("what") || lo.contains("when")) && has_finish_noun {
        return true;
    }
    false
}

/// Route core `answers.ts` question keys (`export`, `saveversion`, `baseline`, `review`, `evm`,
/// `cpchange`, `changed`, `milestone`, `variance`, `critcount`, `finish`).
#[must_use]
pub fn route_answer_core(msg: &str) -> Option<&'static str> {
    let lo = msg.to_ascii_lowercase();
    if starts_with_ask_for(&lo) {
        return None;
    }
    if lo.contains("export")
        && (lo.contains("xer") || lo.contains("p6") || lo.contains("primavera"))
    {
        return Some("export");
    }
    let t = lo.trim_start();
    if (t.starts_with("save ") || t.starts_with("please save ") || t.starts_with("keep "))
        && (lo.contains("version") || lo.contains("update") || lo.contains("revision"))
        && !lo.contains("baseline")
    {
        return Some("saveversion");
    }
    if (lo.contains("as baseline")
        || lo.contains("as the baseline")
        || lo.contains("as a baseline")
        || lo.contains("as our baseline")
        || lo.contains("as new baseline")
        || lo.contains("set baseline")
        || lo.contains("set the baseline")
        || lo.contains("baseline it")
        || lo.contains("baseline this")
        || lo.contains("baseline now"))
        && !lo.trim_end().ends_with('?')
    {
        return Some("baseline");
    }
    let has_evm = [
        "cpi",
        "earned value",
        "cost performance",
        "schedule performance index",
        "eac",
        "bac",
        "vac",
        "tcpi",
        "actual cost",
    ]
    .iter()
    .any(|k| lo.contains(k))
        || (lo.contains("spi") && !lo.contains("spi(t") && !lo.contains("spi (t"));
    if has_evm {
        return Some("evm");
    }
    if lo.contains("critical path")
        && (lo.contains("change")
            || lo.contains("moved")
            || lo.contains("shift")
            || lo.contains("differ")
            || lo.contains("joined")
            || lo.contains("left"))
        && !t.starts_with("compare ")
    {
        return Some("cpchange");
    }
    if lo.contains("what changed")
        || lo.contains("what's changed")
        || lo.contains("what has changed")
        || lo.contains("changes since")
        || lo.contains("what moved")
        || lo.contains("why did the finish move")
    {
        return Some("changed");
    }
    if lo.contains("milestone")
        && (lo.contains("finish")
            || lo.contains("forecast")
            || lo.contains("complete")
            || lo.contains("completion")
            || lo.contains("date"))
    {
        return Some("milestone");
    }
    if lo.contains("slipped")
        || lo.contains("slipping")
        || lo.contains("slippage")
        || ((lo.contains("variance")
            || lo.contains("against")
            || lo.contains("versus")
            || lo.contains("vs")
            || lo.contains("behind"))
            && lo.contains("baseline"))
    {
        return Some("variance");
    }
    if (lo.contains("how many") || lo.contains("number of") || lo.contains("count of"))
        && lo.contains("critical")
    {
        return Some("critcount");
    }
    if wants_finish(&lo)
        && !lo.contains("start")
        && !lo.contains("probabil")
        && !lo.contains("confiden")
        && !lo.contains("p80")
        && !lo.contains("p50")
        && !lo.contains("p90")
    {
        return Some("finish");
    }
    None
}

#[must_use]
pub fn source_line(what: &str, rev: Option<&str>, data_date: Option<&str>) -> String {
    let r = rev.filter(|s| !s.is_empty()).unwrap_or("open schedule");
    let dd = data_date.filter(|s| !s.is_empty()).unwrap_or("—");
    format!("Source: {what} · {r} · data date {dd}.")
}

#[must_use]
pub fn with_source(text: &str, what: &str, rev: Option<&str>, data_date: Option<&str>) -> String {
    format!("{text}\n\n{}", source_line(what, rev, data_date))
}

#[must_use]
pub fn too_few_versions(n: usize, label: &str) -> String {
    let head = if n > 0 {
        format!("Only one version ({label}) of this project is saved")
    } else {
        "This schedule is not saved as a project version yet".to_string()
    };
    format!(
        "{head}, so there is nothing to compare yet. The finish has not changed. Accept below to save the open schedule as a version now, or import the next update file (Projects, Import a version file); then ask again."
    )
}

#[must_use]
pub fn finish_extra(
    data_date: &str,
    finish_cd: i64,
    base_finish: Option<&str>,
    base_label: Option<&str>,
    base_wd: Option<i64>,
) -> String {
    let mut s = format!("Data date {data_date}; the finish is {finish_cd} calendar days after it.");
    if let Some(bf) = base_finish.filter(|x| !x.is_empty()) {
        let bl = base_label.unwrap_or("");
        s.push_str(&format!(
            " Baseline {bl} finish {bf} ({} working days).",
            sg(base_wd)
        ));
    }
    s
}

#[must_use]
#[allow(clippy::too_many_arguments)]
pub fn cp_change_text(
    added: &[String],
    dropped: &[String],
    near_critical: &[String],
    move_prev: i64,
    prev: &str,
    cur: &str,
    rev: Option<&str>,
    data_date: Option<&str>,
) -> String {
    let added_s = if added.is_empty() {
        "none".to_string()
    } else {
        list_str(added, 8)
    };
    let dropped_s = if dropped.is_empty() {
        "none".to_string()
    } else {
        list_str(dropped, 8)
    };
    let near_s = if near_critical.is_empty() {
        "none".to_string()
    } else {
        list_str(near_critical, 8)
    };
    let fin_s = if move_prev != 0 {
        format!("moved {} working days", sg(Some(move_prev)))
    } else {
        "unchanged".to_string()
    };
    [
        format!("**Critical path: {prev} → {cur}** (older → newer)"),
        format!("- Joined the critical path: {added_s}."),
        format!("- Left the critical path (done or float gained): {dropped_s}."),
        format!("- Newly near-critical (float 1 to 5 working days): {near_s}."),
        format!("- Forecast finish {fin_s} since {prev}."),
        String::new(),
        source_line(
            &format!("Period update (agent/update/periodUpdate.js) on the saved versions {prev} and {cur}"),
            rev,
            data_date,
        ),
    ]
    .join("\n")
}

#[must_use]
pub fn variance_text(
    v: &Value,
    base_label: &str,
    rev: Option<&str>,
    data_date: Option<&str>,
    max: usize,
) -> String {
    let c = &v["completion"];
    let cur = v["cur"].as_str().unwrap_or("");
    let slipped = v["slipped"].as_array().map(Vec::as_slice).unwrap_or(&[]);
    let rows_len = v["rows"].as_array().map_or(0, Vec::len);
    let mut lines = vec![
        format!("**Variance against the baseline {base_label}** → {cur}"),
        format!(
            "- Completion {} → {}: {} working days ({} calendar days).",
            dmy(c["before"].as_str().unwrap_or("")),
            dmy(c["after"].as_str().unwrap_or("")),
            sg(c["wd"].as_i64()),
            sg(c["cd"].as_i64()),
        ),
        format!(
            "- {} of {rows_len} activities finish later than the baseline{}",
            slipped.len(),
            if slipped.is_empty() { "." } else { ":" }
        ),
    ];
    for r in slipped.iter().take(max) {
        let state = match r["state"].as_str().unwrap_or("") {
            "actual" => " (actual)",
            "started" => " (started, forecast finish)",
            _ => " (forecast)",
        };
        lines.push(format!(
            "  - {} {}: finish {} → {}, {} wd{state}",
            r["id"].as_str().unwrap_or(""),
            r["name"].as_str().unwrap_or(""),
            dmy(r["plannedFinish"].as_str().unwrap_or("")),
            dmy(r["builtFinish"].as_str().unwrap_or("")),
            sg(r["finishVar"].as_i64()),
        ));
    }
    if slipped.len() > max {
        lines.push(format!(
            "  - … {} more in As-planned vs as-built (F112).",
            slipped.len() - max
        ));
    }
    lines.push(String::new());
    lines.push(source_line(
        "As-planned vs as-built (analysis/forensics/asBuilt.ts, AACE MIP 3.1 / 3.2)",
        rev,
        data_date,
    ));
    lines.join("\n")
}

/// Extract up to 5 worst activity IDs by negative CV/SV from an EVM facts payload.
#[must_use]
pub fn evm_ids(f: &Value) -> Vec<String> {
    if !f.get("ok").and_then(Value::as_bool).unwrap_or(false) {
        return Vec::new();
    }
    let Some(acts) = f.get("acts").and_then(Value::as_array) else {
        return Vec::new();
    };
    let mut bad: Vec<(f64, String)> = acts
        .iter()
        .filter_map(|a| {
            let cv = a.get("cv").and_then(Value::as_f64);
            let sv = a.get("sv").and_then(Value::as_f64);
            if cv.is_some_and(|v| v < 0.0) || sv.is_some_and(|v| v < 0.0) {
                let id = a
                    .get("id")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string();
                Some((cv.unwrap_or(0.0), id))
            } else {
                None
            }
        })
        .collect();
    bad.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
    bad.into_iter().take(5).map(|(_, id)| id).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn routes_core_answers_and_formats() {
        assert_eq!(route_answer_core("What is the CPI?"), Some("evm"));
        assert_eq!(
            route_answer_core("What changed since last update?"),
            Some("changed")
        );
        assert_eq!(
            route_answer_core("When is the forecast finish?"),
            Some("finish")
        );
        assert_eq!(route_answer_core("Where is the Gantt?"), None);
        assert_eq!(
            source_line("CPM", Some("Rev 2"), Some("14/10/2024")),
            "Source: CPM · Rev 2 · data date 14/10/2024."
        );
        let ids = evm_ids(&json!({
            "ok": true,
            "acts": [
                { "id": "A1", "cv": -50.0, "sv": 0.0 },
                { "id": "A2", "cv": -200.0, "sv": -10.0 }
            ]
        }));
        assert_eq!(ids, vec!["A2", "A1"]);
    }
}
