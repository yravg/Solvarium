//! Pure plain-language import summary, warning-to-fix suggestions, skipped/changed list,
//! import log text, and actionable error guidance (port of `app/src/io/importSummary.ts`).

use std::collections::HashSet;

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ImportDiagnosticLike {
    #[serde(default)]
    pub code: Option<String>,
    #[serde(default)]
    pub severity: Option<String>,
    #[serde(default)]
    pub message: Option<String>,
    #[serde(default)]
    pub suggestion: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct NormalizedImportWarning {
    pub message: String,
    pub fix: String,
    pub severity: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SkippedOrChangedItem {
    pub what: String,
    pub why: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ImportErrorSummary {
    pub status: String,
    pub kind: String,
    pub name: String,
    pub size: usize,
    pub headline: String,
    pub problem: String,
    #[serde(rename = "whatToDo")]
    pub what_to_do: Vec<String>,
    #[serde(rename = "rawError")]
    pub raw_error: String,
    pub rows: Vec<(String, Value)>,
    pub flags: Vec<String>,
    pub changes: Vec<SkippedOrChangedItem>,
    pub warnings: Vec<String>,
    #[serde(rename = "warningItems")]
    pub warning_items: Vec<NormalizedImportWarning>,
    #[serde(rename = "logText")]
    pub log_text: String,
}

fn contains_any_ci(haystack_low: &str, needles: &[&str]) -> bool {
    needles.iter().any(|n| haystack_low.contains(n))
}

fn match_warning_fix(msg: &str) -> Option<&'static str> {
    let low = msg.to_ascii_lowercase();
    if contains_any_ci(
        &low,
        &[
            "missing the trailing %e",
            "missing trailing %e",
            "fewer columns than its %f",
        ],
    ) {
        return Some(
            "Re-export from Classic Layout (File -> Export -> Primavera PM XER) and wait for the export to finish cleanly.",
        );
    }
    if (low.contains("declared ") && low.contains("record(s) but segmented"))
        || low.contains("end of the last record not located")
        || (low.contains("announces ") && low.contains(" records"))
    {
        return Some(
            "The Spider .sprj file may be truncated; re-save the project in SDPM Layout and re-import.",
        );
    }
    if contains_any_ci(
        &low,
        &[
            "not valid utf-8",
            "decoded using",
            "unrecognized character(s) replaced",
        ],
    ) {
        return Some(
            "Check activity and WBS names with accents or non-Latin characters; re-export as UTF-8 if any names look garbled.",
        );
    }
    if contains_any_ci(
        &low,
        &[
            "no calendar table",
            "not in calendar table",
            "no readable working-time data",
            "missing calendar",
            "no <calendar>",
            "no calendars: assumed",
            "no calendars table (kind 116)",
        ],
    ) || (low.contains("calendar ") && low.contains(" not in file"))
    {
        return Some(
            "Open Calendars (F05) or Activity Inspector to assign the intended working calendar.",
        );
    }
    if contains_any_ci(
        &low,
        &[
            "unknown table",
            "unknown field(s)",
            "preserved verbatim",
            "preserved on round-trip",
        ],
    ) {
        return Some(
            "No action needed: extra source tables and fields are preserved verbatim on round-trip export.",
        );
    }
    if low.contains("not mapped:") && low.contains("element(s)") {
        return Some("No action needed: extra P6 XML elements are preserved verbatim on export.");
    }
    if (low.contains("not mapped:") && low.contains("activity type"))
        || low.contains("unsupported p6 xml activity type")
    {
        return Some("Review activity type in Activity Inspector -> General and adjust if needed.");
    }
    if (low.contains("not mapped:") && low.contains("relationship type"))
        || low.contains("unsupported p6 xml relationship type")
    {
        return Some("Review relationship type in Activity Inspector -> Predecessors.");
    }
    if contains_any_ci(&low, &["double link", "f_useinsched=no", "volume lag"]) {
        return Some(
            "Review the affected Spider relationship in Activity Inspector -> Predecessors and verify lag units.",
        );
    }
    if low.contains("variable load") {
        return Some(
            "Review resource allocation in Resources (F06) or enable Spider variable-load options if needed.",
        );
    }
    if low.contains("stale export") {
        return Some(
            "Run Schedule (F9) to recalculate dates from the current data date, or re-export from SDPM Layout after calculating.",
        );
    }
    if contains_any_ci(
        &low,
        &[
            "non-blank week",
            "part-day boundary",
            "unsupported repeat unit",
        ],
    ) {
        return Some("Open Calendars (F05) to verify holiday and shift exceptions.");
    }
    if low.contains("wbsobjects:") {
        return Some(
            "Review the WBS hierarchy in the Activity Table or WBS view to confirm activity grouping.",
        );
    }
    if low.contains("spider view layouts") {
        return Some(
            "No action needed: schedule data is intact; configure columns and bars in Solvarium Gantt.",
        );
    }
    if contains_any_ci(&low, &["spider monte carlo", "spider trends/probability"]) {
        return Some(
            "Run Monte Carlo simulation and trend checks inside Solvarium using Risk Analysis (F43) or S-Curve / EVM (F14).",
        );
    }
    if contains_any_ci(&low, &["spider multi-resource", "skill pool"]) {
        return Some(
            "Review resource assignments in Resources (F06) or Activity Inspector if multi-skill substitution is needed.",
        );
    }
    if contains_any_ci(
        &low,
        &[
            "taskpred rows reference unknown tasks",
            "orphan_taskpred",
            "missing task",
            "summary tasks",
        ],
    ) {
        return Some(
            "Skipped invalid or summary-level links; run Logic Check (F21) to review open ends.",
        );
    }
    if low.contains("manually scheduled") {
        return Some(
            "Review dates in Gantt; add a Start On or Finish On constraint in Activity Inspector if a task must stay pinned.",
        );
    }
    if low.contains("recurring task") {
        return Some(
            "Recurring metadata is flattened; review the imported activities in Gantt if you need to adjust individual occurrences.",
        );
    }
    if low.contains("split task") {
        return Some(
            "Split pauses are merged into continuous duration; split into separate activities in Gantt if you need to track a pause explicitly.",
        );
    }
    if low.contains("percent lag") {
        return Some(
            "Replace percent lags with day or hour lags in Activity Inspector -> Predecessors.",
        );
    }
    if low.contains("baselines 1-10") {
        return Some(
            "Only Baseline 0 is loaded automatically; add extra baselines in Baselines Manager (F209).",
        );
    }
    if contains_any_ci(&low, &["extended attribute", "outline code"]) {
        return Some(
            "Activity-level user fields and codes were imported; review User Fields (F49) if any summary or resource fields are needed.",
        );
    }
    if contains_any_ci(&low, &["duplicate task_code", "duplicate task.task_id"]) {
        return Some(
            "Duplicate IDs were suffixed (~2, ~3); rename them in the Activity Table if you need exact source IDs.",
        );
    }
    if low.contains("fractional units") {
        return Some(
            "Resource levelling uses whole units; cost calculations and XER export keep the original fractional values.",
        );
    }
    if contains_any_ci(&low, &["not whole days", "sub-day"]) {
        return Some(
            "Day-grid dates round partial days; open Parity / Minute CPM to compare exact hour-level P6 dates.",
        );
    }
    if contains_any_ci(&low, &["data date", "latest actual"])
        || (low.contains("actual") && low.contains("after"))
    {
        return Some(
            "Click the Data Date update button above or run Schedule (F9) after verifying actual dates.",
        );
    }
    if contains_any_ci(&low, &["constraint(s) skipped", "constraint type"]) {
        return Some("Review activity constraints in Activity Inspector -> Dates & Constraints.");
    }
    if contains_any_ci(&low, &["inter-project", "external"]) {
        return Some(
            "External links are preserved for export; open EPS & Multi-Project (F214) to schedule across projects.",
        );
    }
    if low.contains("other project(s) are also flagged")
        || (low.contains("file holds ") && low.contains(" projects"))
    {
        return Some(
            "Re-import and pick a different project in the Import Preview dropdown if you want another project from this file.",
        );
    }
    if contains_any_ci(&low, &["before day 0", "clamped to 0"]) {
        return Some(
            "Review early/baseline dates in Gantt; adjust the project start date in Project Setup if needed.",
        );
    }
    if low.contains("unmapped column(s) will be ignored") {
        return Some(
            "Use the column mapping dropdowns before import to assign any needed column, or leave unmapped to ignore.",
        );
    }
    if low.contains("could not be parsed (detected date format") {
        return Some(
            "Format dates consistently in Excel/CSV (for example YYYY-MM-DD or DD-MMM-YY) and re-import.",
        );
    }
    if low.contains("missing activity id") {
        return Some(
            "Fill in a unique Activity ID in Excel/CSV, or map Activity ID to a different column.",
        );
    }
    if low.contains("duplicate activity id") {
        return Some(
            "Make every Activity ID unique in Excel/CSV or remove duplicate rows before importing.",
        );
    }
    if low.contains("bad predecessor") {
        return Some(
            "Use P6/MSP predecessor syntax like A10, A10FS+2, or A10SS-1 referencing an existing Activity ID.",
        );
    }
    if low.contains("circular link") && low.contains("removed to break loop") {
        return Some(
            "Break the circular logic loop in Excel/CSV or open Logic Check (F21) to review predecessor links.",
        );
    }
    if low.contains("% complete") && low.contains("ignored") {
        return Some("Use a number from 0 to 100 (or 0% to 100%) in the % Complete column.");
    }
    None
}

/// Suggest a plain-language planner fix for an import warning message.
pub fn suggest_fix_for_warning(message: &str, diagnostics: &[ImportDiagnosticLike]) -> String {
    let msg = message.trim();
    if let Some(d) = diagnostics.iter().find(|d| {
        d.suggestion.as_deref().is_some_and(|s| !s.is_empty()) && d.message.as_deref() == Some(msg)
    }) && let Some(sug) = d.suggestion.as_ref()
    {
        return sug.clone();
    }
    match_warning_fix(msg)
        .unwrap_or("Review the affected items in Gantt or Activity Inspector before publishing.")
        .to_owned()
}

fn is_info_warning(text: &str) -> bool {
    let low = text.to_ascii_lowercase();
    contains_any_ci(
        &low,
        &[
            "unknown table",
            "unknown field(s)",
            "preserved verbatim",
            "preserved on round-trip",
            "notebook",
            "step(s)",
            "spider view layouts",
            "spider trends/probability",
            "unmapped column(s) will be ignored",
        ],
    ) || (low.contains("not mapped:") && low.contains("element(s)"))
}

/// Deduplicate and normalize raw warning strings/objects into `{ message, fix, severity }`.
pub fn normalize_warnings(
    warnings: &[Value],
    diagnostics: &[ImportDiagnosticLike],
) -> Vec<NormalizedImportWarning> {
    let mut seen: HashSet<String> = HashSet::new();
    let mut out = Vec::new();
    for raw in warnings {
        let (text, explicit_fix, explicit_sev) = match raw {
            Value::String(s) => (s.trim().to_owned(), None, None),
            Value::Object(m) => (
                m.get("message")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .trim()
                    .to_owned(),
                m.get("fix")
                    .and_then(Value::as_str)
                    .filter(|s| !s.is_empty())
                    .map(str::to_owned),
                m.get("severity")
                    .and_then(Value::as_str)
                    .filter(|s| !s.is_empty())
                    .map(str::to_owned),
            ),
            _ => continue,
        };
        if text.is_empty() || !seen.insert(text.clone()) {
            continue;
        }
        let fix = explicit_fix.unwrap_or_else(|| suggest_fix_for_warning(&text, diagnostics));
        let severity = explicit_sev.unwrap_or_else(|| {
            if is_info_warning(&text) {
                "info".to_owned()
            } else {
                "warning".to_owned()
            }
        });
        out.push(NormalizedImportWarning {
            message: text,
            fix,
            severity,
        });
    }
    out
}

/// Build the "What changed or was skipped" list from import metadata and diagnostics.
pub fn build_skipped_and_changed(
    kind: &str,
    project: Option<&Value>,
    meta: &Value,
) -> Vec<SkippedOrChangedItem> {
    let mut items = Vec::new();
    let diags: Vec<ImportDiagnosticLike> = meta
        .get("diagnostics")
        .and_then(|v| serde_json::from_value(v.clone()).ok())
        .unwrap_or_default();

    let has_code = |code: &str| diags.iter().any(|d| d.code.as_deref() == Some(code));

    if let Some(projects) = meta.get("projects").and_then(Value::as_array)
        && projects.len() > 1
    {
        let chosen = meta
            .get("projShortName")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .or_else(|| {
                project
                    .and_then(|p| p.get("name"))
                    .and_then(Value::as_str)
                    .filter(|s| !s.is_empty())
            })
            .unwrap_or("selected project");
        items.push(SkippedOrChangedItem {
            what: format!("Imported 1 of {} projects (\"{chosen}\")", projects.len()),
            why: "Other projects in the file were kept as external-link stubs or left unselected; re-import to pick another project.".into(),
        });
    }

    if let Some(enc) = meta.get("encoding").and_then(Value::as_object)
        && enc.get("fallback").and_then(Value::as_bool) == Some(true)
    {
        let enc_name = enc.get("encoding").and_then(Value::as_str).unwrap_or("");
        let rep = enc
            .get("replacementChars")
            .and_then(Value::as_u64)
            .unwrap_or(0);
        let suffix = if rep > 0 {
            format!(" ({rep} unrecognized character(s) replaced).")
        } else {
            ".".to_owned()
        };
        items.push(SkippedOrChangedItem {
            what: format!("Decoded text using {enc_name}"),
            why: format!(
                "File was not valid UTF-8, so Solvarium auto-detected the character encoding{suffix}"
            ),
        });
    }

    if has_code("XER_MISSING_END_MARKER") || has_code("XER_TRUNCATED_ROW") {
        items.push(SkippedOrChangedItem {
            what: "Possible truncated XER repaired on read".into(),
            why: "The file was missing %E or had short rows; missing trailing columns were read as blank.".into(),
        });
    }
    if has_code("SPRJ_COUNT_MISMATCH") || has_code("SPRJ_LAST_RECORD_TRUNCATED") {
        items.push(SkippedOrChangedItem {
            what: "Possible truncated Spider .sprj table".into(),
            why: "A binary table header declared more records than were readable, or the last record ended early.".into(),
        });
    }
    if has_code("SPRJ_ENCODING_REPLACEMENT") {
        items.push(SkippedOrChangedItem {
            what: "Unrecognized characters replaced in Spider .sprj text".into(),
            why: "Some bytes could not be decoded cleanly under windows-1252; verify accented or Cyrillic names.".into(),
        });
    }

    let missing_cals = meta
        .get("calendars")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter(|c| {
                    c.get("name")
                        .and_then(Value::as_str)
                        .is_some_and(|n| n.starts_with("Missing calendar "))
                })
                .count()
        })
        .unwrap_or(0);
    let warn_no_cal = meta
        .get("warnings")
        .and_then(Value::as_array)
        .is_some_and(|arr| {
            arr.iter().any(|w| {
                w.as_str()
                    .is_some_and(|s| s.to_ascii_lowercase().contains("no calendars: assumed"))
            })
        });

    if missing_cals > 0 {
        items.push(SkippedOrChangedItem {
            what: format!("{missing_cals} missing calendar(s) defaulted to 5×8"),
            why: "Activities referenced calendar IDs not present in the calendar definitions."
                .into(),
        });
    } else if has_code("XER_MISSING_CALENDAR_TABLE")
        || has_code("P6XML_MISSING_CALENDARS")
        || has_code("SPRJ_MISSING_CALENDARS")
        || warn_no_cal
    {
        let why = if kind == "P6XML" {
            "The P6 XML file had no <Calendar> definitions."
        } else if kind == "SPJ" {
            "The Spider file had no calendars table."
        } else {
            "The XER file had no CALENDAR table."
        };
        items.push(SkippedOrChangedItem {
            what: "Default 5-day 8h/day calendar applied".into(),
            why: why.into(),
        });
    } else if has_code("P6XML_MISSING_CALENDAR_REF") {
        items.push(SkippedOrChangedItem {
            what: "Missing P6 XML calendar reference(s) defaulted to 5×8".into(),
            why: "One or more activities referenced a CalendarObjectId not defined in the file."
                .into(),
        });
    }

    let unk_tables = diags
        .iter()
        .filter(|d| {
            matches!(
                d.code.as_deref(),
                Some("XER_UNKNOWN_TABLE_PRESERVED" | "SPRJ_UNKNOWN_TABLE_PRESERVED")
            )
        })
        .count();
    let unk_cols = diags
        .iter()
        .filter(|d| d.code.as_deref() == Some("XER_UNKNOWN_COLUMN_PRESERVED"))
        .count();
    let unk_xml = diags
        .iter()
        .filter(|d| d.code.as_deref() == Some("P6XML_UNKNOWN_TOP_ELEMENT"))
        .count();
    if unk_tables > 0 || unk_cols > 0 || unk_xml > 0 {
        let mut parts = Vec::new();
        if unk_tables > 0 {
            parts.push(format!("{unk_tables} unknown table(s)"));
        }
        if unk_cols > 0 {
            parts.push(format!("extra columns on {unk_cols} table(s)"));
        }
        if unk_xml > 0 {
            parts.push(format!("{unk_xml} unknown XML element(s)"));
        }
        items.push(SkippedOrChangedItem {
            what: format!("Preserved {}", parts.join(" and ")),
            why: "Custom or vendor-specific fields are kept verbatim for export round-trip.".into(),
        });
    }

    if let Some(d) = diags
        .iter()
        .find(|d| d.code.as_deref() == Some("TABULAR_UNKNOWN_COLUMNS"))
    {
        items.push(SkippedOrChangedItem {
            what: d.message.clone().unwrap_or_default(),
            why: "Only mapped schedule columns are imported; extra spreadsheet columns were left out.".into(),
        });
    }
    let tab_bad_dates = diags
        .iter()
        .filter(|d| d.code.as_deref() == Some("TABULAR_UNPARSEABLE_DATE"))
        .count();
    if tab_bad_dates > 0 {
        let fmt = meta
            .get("detectedDateFormat")
            .and_then(Value::as_str)
            .or_else(|| {
                meta.get("tabular")
                    .and_then(|t| t.get("detectedDateFormat"))
                    .and_then(Value::as_str)
            });
        let why = match fmt {
            Some(f) if !f.is_empty() => {
                format!("Values did not match the detected date format ({f}).")
            }
            _ => "Values could not be read as valid calendar dates.".into(),
        };
        items.push(SkippedOrChangedItem {
            what: format!("{tab_bad_dates} unparseable date cell(s) ignored"),
            why,
        });
    }
    let tab_missing_ids = diags
        .iter()
        .filter(|d| d.code.as_deref() == Some("TABULAR_MISSING_ID"))
        .count();
    let tab_dup_ids = diags
        .iter()
        .filter(|d| d.code.as_deref() == Some("TABULAR_DUPLICATE_ID"))
        .count();
    if tab_missing_ids > 0 || tab_dup_ids > 0 {
        let mut parts = Vec::new();
        if tab_missing_ids > 0 {
            parts.push(format!("{tab_missing_ids} missing ID"));
        }
        if tab_dup_ids > 0 {
            parts.push(format!("{tab_dup_ids} duplicate ID"));
        }
        items.push(SkippedOrChangedItem {
            what: format!("Skipped rows with {}", parts.join(" and ")),
            why: "Every imported activity needs a unique Activity ID.".into(),
        });
    }
    let tab_bad_preds = diags
        .iter()
        .filter(|d| d.code.as_deref() == Some("TABULAR_BAD_PREDECESSOR"))
        .count();
    if tab_bad_preds > 0 {
        items.push(SkippedOrChangedItem {
            what: format!("{tab_bad_preds} bad predecessor link(s) ignored"),
            why:
                "Predecessor strings referenced missing/skipped IDs, self-links, or invalid syntax."
                    .into(),
        });
    }
    let tab_circ = diags
        .iter()
        .filter(|d| d.code.as_deref() == Some("TABULAR_CIRCULAR_LINK"))
        .count();
    if tab_circ > 0 {
        items.push(SkippedOrChangedItem {
            what: format!("{tab_circ} circular link(s) removed"),
            why: "Circular logic loops were broken so CPM dates could be calculated.".into(),
        });
    }
    for d in diags
        .iter()
        .filter(|d| d.code.as_deref() == Some("SPRJ_UNSUPPORTED_FEATURE"))
    {
        items.push(SkippedOrChangedItem {
            what: d.message.clone().unwrap_or_default(),
            why: "Spider-specific construct has no 1:1 CPM equivalent; schedule activities and logic were imported.".into(),
        });
    }
    if let Some(unres) = meta
        .get("tasks")
        .and_then(|t| t.get("unresolvedLinks"))
        .and_then(Value::as_u64)
        && unres > 0
    {
        items.push(SkippedOrChangedItem {
            what: format!("{unres} orphan relationship(s) skipped"),
            why: "Predecessor or successor activity ID did not exist in the imported project."
                .into(),
        });
    }
    if let Some(skipped) = meta.get("skipped").and_then(Value::as_array)
        && !skipped.is_empty()
    {
        items.push(SkippedOrChangedItem {
            what: format!("{} row(s) skipped", skipped.len()),
            why: "Rows were empty or missing required activity fields.".into(),
        });
    }
    if let Some(unmapped) = meta.get("unmapped").and_then(Value::as_array)
        && !unmapped.is_empty()
    {
        let why_unmapped = if kind == "P6XML" {
            "P6 XML element or field is preserved for round-trip or imported with a safe fallback."
        } else {
            "MS Project feature has no 1:1 CPM equivalent; imported with a safe fallback."
        };
        for u in unmapped {
            let s = match u {
                Value::String(s) => s.clone(),
                other => other.to_string(),
            };
            items.push(SkippedOrChangedItem {
                what: s,
                why: why_unmapped.into(),
            });
        }
    }
    if let Some(sd) = meta.get("subDay").and_then(Value::as_object) {
        let durs = sd.get("durations").and_then(Value::as_u64).unwrap_or(0);
        let lags = sd.get("lags").and_then(Value::as_u64).unwrap_or(0);
        if durs > 0 || lags > 0 {
            items.push(SkippedOrChangedItem {
                what: format!("{durs} sub-day duration(s) and {lags} lag(s) rounded"),
                why: "The day grid displays whole working days; minute-level P6 parity preserves exact hours.".into(),
            });
        }
    }
    items
}

/// Format a human-readable Solvarium Import Log from a summary JSON object.
pub fn build_import_log_text(summary: &Value) -> String {
    if summary.is_null() {
        return String::new();
    }
    let name = summary
        .get("name")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .unwrap_or("(unknown)");
    let kind = summary
        .get("kind")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .unwrap_or("UNKNOWN");
    let status = summary.get("status").and_then(Value::as_str).unwrap_or("");
    let mut lines = vec![
        "Solvarium Import Log".to_owned(),
        "====================".to_owned(),
        format!("File: {name}"),
        format!("Format: {kind}"),
        format!(
            "Status: {}",
            if status == "error" {
                "FAILED"
            } else {
                "IMPORTED"
            }
        ),
    ];

    if let Some(ms) = summary.get("parseMs")
        && !ms.is_null()
        && ms.as_f64().is_none_or(|n| n != 0.0)
    {
        let ms_str = match ms {
            Value::String(s) => s.clone(),
            Value::Number(n) => n.to_string(),
            _ => ms.to_string(),
        };
        if !ms_str.is_empty() {
            lines.push(format!("Parse time: {ms_str} ms"));
        }
    }
    if let Some(enc) = summary.get("encoding").and_then(Value::as_str)
        && !enc.is_empty()
    {
        lines.push(format!("Encoding: {enc}"));
    }

    if status == "error" {
        let headline = summary
            .get("headline")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .unwrap_or("Import failed");
        let problem = summary.get("problem").and_then(Value::as_str).unwrap_or("");
        lines.push(String::new());
        lines.push("Problem:".to_owned());
        lines.push(format!("  {headline}"));
        lines.push(format!("  {problem}"));
        if let Some(steps) = summary.get("whatToDo").and_then(Value::as_array)
            && !steps.is_empty()
        {
            lines.push(String::new());
            lines.push("What to do:".to_owned());
            for (i, step) in steps.iter().enumerate() {
                if let Some(st) = step.as_str() {
                    lines.push(format!("  {}. {st}", i + 1));
                }
            }
        }
        if let Some(raw_err) = summary.get("rawError").and_then(Value::as_str)
            && !raw_err.is_empty()
        {
            lines.push(String::new());
            lines.push("Technical detail:".to_owned());
            lines.push(format!("  {raw_err}"));
        }
        return lines.join("\n");
    }

    if let Some(rows) = summary.get("rows").and_then(Value::as_array)
        && !rows.is_empty()
    {
        lines.push(String::new());
        lines.push("Imported counts:".to_owned());
        for pair in rows {
            if let Some(arr) = pair.as_array()
                && arr.len() >= 2
            {
                let k = arr[0].as_str().unwrap_or("");
                let v = match &arr[1] {
                    Value::String(s) => s.clone(),
                    Value::Number(n) => n.to_string(),
                    other => other.to_string(),
                };
                lines.push(format!("  {k}: {v}"));
            }
        }
    }
    if let Some(changes) = summary.get("changes").and_then(Value::as_array)
        && !changes.is_empty()
    {
        lines.push(String::new());
        lines.push("What changed or was skipped:".to_owned());
        for c in changes {
            let what = c.get("what").and_then(Value::as_str).unwrap_or("");
            let why = c.get("why").and_then(Value::as_str).unwrap_or("");
            lines.push(format!("  - {what} — {why}"));
        }
    }
    let w_items = summary
        .get("warningItems")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if !w_items.is_empty() {
        lines.push(String::new());
        lines.push(format!("Warnings ({}):", w_items.len()));
        for w in w_items {
            let sev = w
                .get("severity")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
                .unwrap_or("warning");
            let msg = w.get("message").and_then(Value::as_str).unwrap_or("");
            lines.push(format!("  - [{sev}] {msg}"));
            if let Some(fix) = w.get("fix").and_then(Value::as_str)
                && !fix.is_empty()
            {
                lines.push(format!("    Suggested fix: {fix}"));
            }
        }
    } else {
        lines.push(String::new());
        lines.push("Warnings: none".to_owned());
    }
    lines.join("\n")
}

/// Classify a raw import error into an actionable planner-facing [`ImportErrorSummary`].
pub fn build_import_error_summary(
    name: &str,
    raw_message: &str,
    size: usize,
) -> ImportErrorSummary {
    let file = if name.is_empty() { "file" } else { name };
    let raw = if raw_message.trim().is_empty() {
        "Unknown import error"
    } else {
        raw_message.trim()
    };
    let prefix = format!("{file}: ");
    let detail = raw.strip_prefix(&prefix).unwrap_or(raw);
    let low = detail.to_ascii_lowercase();
    let ext = file
        .rsplit_once('.')
        .map(|(_, e)| format!(".{}", e.to_ascii_lowercase()))
        .unwrap_or_default();

    let mut headline = "Could not import this file".to_owned();
    let mut problem = detail.to_owned();
    let mut what_to_do = vec![
        "Open the file in Classic Layout, Microsoft Project, SDPM Layout, or Excel to confirm it is valid.".to_owned(),
        "Re-export it as .xer, P6 .xml, MS Project .xml, .sprj, .slv, .xlsx, or .csv and try again.".to_owned(),
    ];

    if contains_any_ci(&low, &["empty", "kosong"]) {
        headline = "This file is empty".to_owned();
        problem = format!("\"{file}\" contains no schedule data (0 bytes or blank).");
        what_to_do = vec![
            "Confirm the export finished in your scheduling tool and the file size is greater than 0 bytes.".to_owned(),
            "Re-export the schedule and import the new file.".to_owned(),
        ];
    } else if contains_any_ci(&low, &["too large", "exceeds", "limit", "terlalu besar"])
        || low.contains(" mb")
    {
        headline = "File is too large to import here".to_owned();
        what_to_do = vec![
            "In Classic Layout, export only the target project (uncheck unused baselines and global data) to reduce file size.".to_owned(),
            "Split very large multi-project files into one project per XER/XML under 50 MB.".to_owned(),
        ];
    } else if ext == ".mpp"
        || (low.contains("microsoft project") && low.contains("xml"))
        || (low.contains("save as") && low.contains("xml"))
        || (low.contains("native") && low.contains(".mpp"))
    {
        headline = "Convert Microsoft Project .mpp to XML".to_owned();
        problem = "Native binary .mpp files require exporting to MS Project XML before import."
            .to_owned();
        what_to_do = vec![
            "Open the file in Microsoft Project.".to_owned(),
            "Click File -> Save As -> XML Format (*.xml), then import the .xml file here."
                .to_owned(),
        ];
    } else if (low.contains("cannot open ") && low.contains(" files"))
        || contains_any_ci(
            &low,
            &[
                "tidak bisa membuka berkas",
                "unsupported",
                "not a schedule",
                "not supported",
                "tidak didukung",
                "context",
            ],
        )
    {
        headline = if ext.is_empty() {
            "Unsupported file type".to_owned()
        } else {
            format!("Unsupported file type ({ext})")
        };
        what_to_do = vec![
            "Supported schedule formats: Solvarium (.slv), Classic Layout (.xer, .xml), MS Project (.xml), SDPM Layout (.sprj, .json), IFC 4.3 (.ifc), Excel (.xlsx), and CSV (.csv).".to_owned(),
            "If this is a PDF, Word doc, or email, attach it in Home chat as a reference document instead.".to_owned(),
        ];
    } else if ext == ".ifc" || contains_any_ci(&low, &["ifc", "step", "iso-10303-21", "ifctask"]) {
        headline = "IFC 4.3 schedule file could not be read".to_owned();
        what_to_do = vec![
            "Confirm the file is a valid STEP Part 21 IFC 4.3 (IFC4X3_ADD2) file containing IfcWorkSchedule and IfcTask entities.".to_owned(),
            "Re-export from Solvarium (Export -> IFC 4.3) or your 4D BIM tool and ensure the file ends with END-ISO-10303-21;.".to_owned(),
        ];
    } else if ext == ".slv" || contains_any_ci(&low, &[".slv", "slv1", "manifest.json"]) {
        headline = "Solvarium .slv archive could not be opened".to_owned();
        what_to_do = vec![
            "Confirm the .slv archive finished downloading completely and was not renamed from another file format.".to_owned(),
            "Re-export from Solvarium (Export -> Solvarium .slv) and try importing again.".to_owned(),
        ];
    } else if low.contains("spider .sprj not read") {
        headline = "Spider .sprj file is incomplete or unreadable".to_owned();
        what_to_do = vec![
            "Open the project in SDPM Layout and re-save the .sprj file (confirm the save finishes completely).".to_owned(),
            "Alternatively, export the schedule from SDPM Layout as JSON and import the .json file here.".to_owned(),
        ];
    } else if low.contains("p6 xml has no <project>") {
        headline = "P6 XML file has no project data".to_owned();
        what_to_do = vec![
            "In Classic Layout, choose File -> Export -> Classic Layout - (XML) and verify at least one project is selected.".to_owned(),
            "Re-export the file and confirm it contains <Project> and <Activity> elements.".to_owned(),
        ];
    } else if (low.contains("is named ") && low.contains(" but its content"))
        || contains_any_ci(
            &low,
            &[
                "berkas ini bernama",
                "signature",
                "does not look like",
                "not match",
                "not an xer",
                "missing ermhdr",
                "missing project",
                "no project row",
            ],
        )
    {
        headline = "File format does not match its contents".to_owned();
        what_to_do = if ext == ".sprj" {
            vec![
                "Check that the file is a native SDPM Layout binary (.sprj) and was not renamed from another format.".to_owned(),
                "Re-save the project in SDPM Layout, or export as Spider JSON (.json) and import that instead.".to_owned(),
            ]
        } else if ext == ".xml" || ext == ".p6xml" {
            vec![
                "Check that the file is a valid Classic Layout XML or MS Project XML export and not a renamed non-XML file.".to_owned(),
                "Re-export from Classic Layout (File -> Export -> Classic Layout XML) or MS Project (Save As -> XML Format).".to_owned(),
            ]
        } else {
            vec![
                "Check that the file was not renamed from another format (for example, a text or image file renamed to .xer).".to_owned(),
                "For Classic Layout XER, verify the file starts with ERMHDR and re-export from P6 if it was truncated.".to_owned(),
            ]
        };
    } else if contains_any_ci(&low, &["xml", "closing tag", "root element", "malformed"]) {
        headline = "XML file is incomplete or malformed".to_owned();
        what_to_do = vec![
            "The XML file appears cut off before its closing tag or contains invalid XML syntax.".to_owned(),
            "Re-export the schedule from MS Project or Classic Layout and wait until the file finishes writing.".to_owned(),
        ];
    } else if low.contains("json") || (low.contains("activities") && low.contains("array")) {
        headline = "JSON file could not be read as a schedule".to_owned();
        what_to_do = vec![
            "Verify the file is a valid SDPM Layout JSON or Milestonium (.yrm) export.".to_owned(),
            "Re-export the file and ensure it was not truncated during download.".to_owned(),
        ];
    } else if (ext == ".xlsx" || ext == ".xlsm")
        && contains_any_ci(
            &low,
            &[
                "not an .xlsx",
                "not an excel",
                "zip",
                "corrupt",
                "invalid",
                "end of central",
                "truncated",
            ],
        )
    {
        headline = "Excel workbook could not be opened".to_owned();
        what_to_do = vec![
            "Open the file in Microsoft Excel or LibreOffice Calc and save it again as Excel Workbook (.xlsx).".to_owned(),
            "Confirm the file is not password-protected, corrupted, or renamed from an older .xls or CSV file.".to_owned(),
        ];
    } else if contains_any_ci(
        &low,
        &[
            "no readable header",
            "no readable activity rows",
            "no task table",
        ],
    ) || (low.contains("map ") && low.contains(" column"))
    {
        headline = "Could not find a schedule table in this spreadsheet".to_owned();
        what_to_do = vec![
            "Include a header row with at least Activity ID (or Name) and Duration (or Start and Finish dates).".to_owned(),
            "Remove merged title banners above the table, or save the schedule sheet as CSV and map the columns in Import Preview.".to_owned(),
        ];
    } else if contains_any_ci(
        &low,
        &[
            "no activities",
            "nothing to schedule",
            "tidak ada aktivitas",
        ],
    ) {
        headline = "No activities found in this file".to_owned();
        what_to_do = vec![
            "Confirm the exported project contains at least one activity (not only empty WBS nodes or summary headers).".to_owned(),
            "For Excel or CSV files, use File -> Import wizard to map your Activity ID, Name, and Duration/Date columns.".to_owned(),
        ];
    }

    let mut summary = ImportErrorSummary {
        status: "error".to_owned(),
        kind: "ERROR".to_owned(),
        name: file.to_owned(),
        size,
        headline,
        problem,
        what_to_do,
        raw_error: detail.to_owned(),
        rows: Vec::new(),
        flags: Vec::new(),
        changes: Vec::new(),
        warnings: Vec::new(),
        warning_items: Vec::new(),
        log_text: String::new(),
    };
    let val = serde_json::to_value(&summary).unwrap_or(Value::Null);
    summary.log_text = build_import_log_text(&val);
    summary
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn normalizes_warnings_and_builds_error_summary() {
        let w = normalize_warnings(
            &[
                json!("XER file is missing the trailing %E end marker"),
                json!("Unknown table FOO preserved verbatim"),
            ],
            &[],
        );
        assert_eq!(w.len(), 2);
        assert_eq!(w[0].severity, "warning");
        assert!(w[0].fix.contains("Primavera PM XER"));
        assert_eq!(w[1].severity, "info");

        let err = build_import_error_summary("plan.mpp", "Native .mpp binary", 1024);
        assert_eq!(err.headline, "Convert Microsoft Project .mpp to XML");
        assert!(err.log_text.contains("Status: FAILED"));
    }
}
