//! Real-world multi-format interchange parity audit fixture & runner
//! (`app/src/io/parityInterchangeAudit.ts`).

use std::collections::{BTreeSet, HashMap};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use solvarium_core::slv_codec::{decode_slv, encode_slv};

use crate::slv_bridge::{
    mspdi_to_slv, p6xml_to_slv, slv_from_json_value, slv_to_mspdi, slv_to_p6xml, slv_to_xer,
    slv_to_xlsx_workbook, xer_to_slv, xlsx_workbook_to_slv,
};

/// Fixed fixture start date (`2026-03-02`, Monday).
pub const AUDIT_START_ISO: &str = "2026-03-02";
/// Fixed fixture calendar horizon in days.
pub const AUDIT_HORIZON: usize = 365;

/// Per-format parity audit row.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FormatParityRow {
    pub format: String,
    pub label: String,
    pub ok: bool,
    #[serde(rename = "activitiesBefore")]
    pub activities_before: usize,
    #[serde(rename = "activitiesAfter")]
    pub activities_after: usize,
    #[serde(rename = "linksBefore")]
    pub links_before: usize,
    #[serde(rename = "linksAfter")]
    pub links_after: usize,
    #[serde(rename = "negativeLagsPreserved")]
    pub negative_lags_preserved: bool,
    #[serde(rename = "linkTypesPreserved")]
    pub link_types_preserved: Vec<String>,
    #[serde(rename = "constraintsPreserved")]
    pub constraints_preserved: usize,
    #[serde(rename = "milestonesPreserved")]
    pub milestones_preserved: usize,
    #[serde(rename = "splitsPreserved")]
    pub splits_preserved: bool,
    #[serde(rename = "calendarsPreserved")]
    pub calendars_preserved: usize,
    #[serde(rename = "holidaysPreserved")]
    pub holidays_preserved: usize,
    #[serde(rename = "resourcesPreserved")]
    pub resources_preserved: usize,
    #[serde(rename = "ratesPreserved")]
    pub rates_preserved: bool,
    #[serde(rename = "expensesPreserved")]
    pub expenses_preserved: bool,
    #[serde(rename = "baselinesPreserved")]
    pub baselines_preserved: usize,
    #[serde(rename = "actualsPreserved")]
    pub actuals_preserved: usize,
    #[serde(rename = "codesPreserved")]
    pub codes_preserved: usize,
    #[serde(rename = "notesPreserved")]
    pub notes_preserved: usize,
    #[serde(rename = "utf8Preserved")]
    pub utf8_preserved: bool,
    #[serde(rename = "byteLength")]
    pub byte_length: usize,
    pub limitations: Vec<String>,
    pub issues: Vec<String>,
}

/// Malformed input safety check result.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MalformedCaseResult {
    pub name: String,
    pub format: String,
    #[serde(rename = "handledSafely")]
    pub handled_safely: bool,
    pub error: String,
}

/// Summary of the canonical rich interchange fixture.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FixtureSummary {
    pub name: String,
    #[serde(rename = "startDate")]
    pub start_date: String,
    #[serde(rename = "dataDate")]
    pub data_date: i64,
    pub activities: usize,
    #[serde(rename = "wbsCount")]
    pub wbs_count: usize,
    pub links: usize,
    #[serde(rename = "negativeLags")]
    pub negative_lags: usize,
    pub constraints: usize,
    pub milestones: usize,
    pub calendars: usize,
    pub resources: usize,
}

/// Full interchange parity audit report.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct InterchangeAuditReport {
    #[serde(rename = "fixtureSummary")]
    pub fixture_summary: FixtureSummary,
    pub rows: Vec<FormatParityRow>,
    #[serde(rename = "malformedCases")]
    pub malformed_cases: Vec<MalformedCaseResult>,
    #[serde(rename = "allPassed")]
    pub all_passed: bool,
}

fn make_calendar_json(
    id: &str,
    name: &str,
    week: [bool; 7],
    non_work_days: &[usize],
    holidays: &[&str],
) -> Value {
    // 2026-03-02 is Monday -> start_dow = 0
    let mut is_work = Vec::with_capacity(AUDIT_HORIZON);
    for d in 0..AUDIT_HORIZON {
        let work = week[d % 7] && !non_work_days.contains(&d);
        is_work.push(work);
    }
    json!({
        "id": id,
        "name": name,
        "week": week,
        "day0": 0,
        "hoursPerDay": 8,
        "holidays": holidays,
        "isWork": is_work
    })
}

/// Build the canonical rich multi-WBS schedule exercising every real-world scheduling feature,
/// matching `buildRichInterchangeFixture` in `app/src/io/parityInterchangeAudit.ts`.
pub fn build_rich_interchange_fixture() -> Value {
    let wd5 = make_calendar_json(
        "wd5",
        "Standard 5-Day + Holiday",
        [true, true, true, true, true, false, false],
        &[15],
        &["2026-03-17"],
    );
    let wd6 = make_calendar_json(
        "wd6",
        "Site 6-Day",
        [true, true, true, true, true, true, false],
        &[],
        &[],
    );
    let all7 = make_calendar_json(
        "all7",
        "24/7 Offshore Window",
        [true, true, true, true, true, true, true],
        &[],
        &[],
    );

    let activities = vec![
        json!({
            "id": "M01",
            "name": "Notice to Proceed \u{2014} Caf\u{00e9} Kickoff",
            "wbs": "Phase 1 / Engineering",
            "dur": 0,
            "cal": "wd5",
            "p6Type": "TT_Mile",
            "status": "Complete",
            "actStart": 0,
            "actFinish": 0,
            "pct": 100,
            "phys": 100,
            "remain": 0,
            "blStart": 0,
            "blFinish": 0,
            "preds": [],
            "req": {}
        }),
        json!({
            "id": "A10",
            "name": "Front-End Engineering Design (\u{00c9}quipe)",
            "wbs": "Phase 1 / Engineering",
            "dur": 6,
            "cal": "wd5",
            "p6Type": "TT_Task",
            "status": "Complete",
            "actStart": 0,
            "actFinish": 8,
            "pct": 100,
            "phys": 100,
            "remain": 0,
            "blStart": 0,
            "blFinish": 8,
            "preds": [{ "id": "M01", "type": "FS", "lag": 0 }],
            "req": { "ENG": 2 },
            "exp": [{ "id": "1", "item": "FEED Review Fee", "category": "ENG", "accrual": "CL_Uniform", "units": 1, "price": 4500, "budgeted": 4500, "actual": 4500, "remaining": 0 }]
        }),
        json!({
            "id": "A20",
            "name": "Long-Lead Valve Procurement",
            "wbs": "Phase 1 / Procurement",
            "dur": 8,
            "cal": "wd5",
            "p6Type": "TT_Task",
            "status": "Active",
            "actStart": 4,
            "remain": 4,
            "pct": 50,
            "phys": 50,
            "blStart": 4,
            "blFinish": 14,
            "cstr": { "type": "SNET", "day": 4, "p6": "CS_MSOA" },
            "preds": [{ "id": "A10", "type": "SS", "lag": 2 }],
            "req": { "ENG": 1 }
        }),
        json!({
            "id": "A30",
            "name": "Civil Piling & Foundation (Split)",
            "wbs": "Phase 2 / Construction / Civil",
            "dur": 10,
            "cal": "wd6",
            "p6Type": "TT_Task",
            "status": "NotStart",
            "pct": 0,
            "phys": 0,
            "blStart": 10,
            "blFinish": 22,
            "suspendDay": 14,
            "resumeDay": 16,
            "segments": [{ "start": 10, "finish": 14 }, { "start": 16, "finish": 22 }],
            "cstr": { "type": "SNLT", "day": 18, "p6": "CS_MSOB" },
            "preds": [{ "id": "A10", "type": "FS", "lag": 2 }],
            "req": { "CREW": 3, "CRANE": 1 },
            "exp": [{ "id": "2", "item": "Ready-Mix Concrete", "category": "MAT", "accrual": "CL_Uniform", "units": 120, "price": 150, "budgeted": 18000, "actual": 0, "remaining": 18000 }]
        }),
        json!({
            "id": "A40",
            "name": "Structural Steel Erection",
            "wbs": "Phase 2 / Construction / Civil",
            "dur": 8,
            "cal": "wd6",
            "p6Type": "TT_Task",
            "status": "NotStart",
            "pct": 0,
            "phys": 0,
            "blStart": 18,
            "blFinish": 27,
            "cstr": { "type": "FNET", "day": 20, "p6": "CS_MEOA" },
            "preds": [
                { "id": "A30", "type": "FF", "lag": -1 },
                { "id": "A20", "type": "FS", "lag": -2 }
            ],
            "req": { "CREW": 2, "CRANE": 1, "STEEL": 1 }
        }),
        json!({
            "id": "A50",
            "name": "MEP Piping & Instrumentation",
            "wbs": "Phase 2 / Construction / MEP",
            "dur": 6,
            "cal": "wd5",
            "p6Type": "TT_Task",
            "status": "NotStart",
            "pct": 0,
            "phys": 0,
            "blStart": 24,
            "blFinish": 32,
            "cstr": { "type": "FNLT", "day": 45, "p6": "CS_MEOB" },
            "preds": [{ "id": "A40", "type": "SS", "lag": 1 }],
            "req": { "CREW": 2 }
        }),
        json!({
            "id": "A60",
            "name": "Pre-Commissioning Loop Checks",
            "wbs": "Phase 3 / Commissioning",
            "dur": 4,
            "cal": "all7",
            "p6Type": "TT_Task",
            "status": "NotStart",
            "pct": 0,
            "phys": 0,
            "blStart": 30,
            "blFinish": 34,
            "cstr": { "type": "ALAP", "day": 0, "p6": "CS_ALAP" },
            "preds": [{ "id": "A50", "type": "SF", "lag": 2 }],
            "req": { "ENG": 1 }
        }),
        json!({
            "id": "A70",
            "name": "Mandatory Safety Inspection",
            "wbs": "Phase 3 / Commissioning",
            "dur": 3,
            "cal": "wd5",
            "p6Type": "TT_Task",
            "status": "NotStart",
            "pct": 0,
            "phys": 0,
            "blStart": 35,
            "blFinish": 38,
            "cstr": { "type": "MSO", "day": 35, "p6": "CS_MANDSTART" },
            "preds": [{ "id": "A50", "type": "FS", "lag": 0 }],
            "req": { "ENG": 1 }
        }),
        json!({
            "id": "A80",
            "name": "Performance Test Run",
            "wbs": "Phase 3 / Commissioning",
            "dur": 4,
            "cal": "all7",
            "p6Type": "TT_Task",
            "status": "NotStart",
            "pct": 0,
            "phys": 0,
            "blStart": 38,
            "blFinish": 42,
            "cstr": { "type": "MFO", "day": 42, "p6": "CS_MANDFIN" },
            "preds": [
                { "id": "A60", "type": "FS", "lag": 0 },
                { "id": "A70", "type": "FS", "lag": 0 }
            ],
            "req": { "ENG": 2, "CREW": 1 }
        }),
        json!({
            "id": "M99",
            "name": "Ready for Handover Milestone",
            "wbs": "Phase 3 / Commissioning",
            "dur": 0,
            "cal": "wd5",
            "p6Type": "TT_FinMile",
            "status": "NotStart",
            "pct": 0,
            "phys": 0,
            "blStart": 42,
            "blFinish": 42,
            "preds": [{ "id": "A80", "type": "FS", "lag": 0 }],
            "req": {}
        }),
    ];

    let bl_acts: Vec<Value> = activities
        .iter()
        .map(|a| {
            json!({
                "id": a["id"],
                "blStart": a["blStart"],
                "blFinish": a["blFinish"],
                "dur": a["dur"]
            })
        })
        .collect();

    let resources = vec![
        json!({ "id": "ENG", "name": "Process Engineer", "cap": 4, "rate": 960, "type": "RT_Labor" }),
        json!({ "id": "CREW", "name": "Site Construction Crew", "cap": 6, "rate": 640, "type": "RT_Labor" }),
        json!({ "id": "CRANE", "name": "Heavy Crawler Crane", "cap": 2, "rate": 2000, "type": "RT_Equip" }),
        json!({ "id": "STEEL", "name": "Structural Steel Lot", "cap": 10, "rate": 1200, "type": "RT_Mat" }),
    ];

    json!({
        "name": "Parity Interchange Showcase \u{2014} Caf\u{00e9}",
        "code": "PARITY-2026",
        "startDate": AUDIT_START_ISO,
        "dataDate": 8,
        "defaultCal": "wd5",
        "currency": "USD",
        "horizon": AUDIT_HORIZON,
        "calendars": { "wd5": wd5, "wd6": wd6, "all7": all7 },
        "resources": resources,
        "activities": activities,
        "baselines": {
            "list": [{
                "id": "bl-01",
                "name": "Approved Baseline Rev 0",
                "slot": "project",
                "createdAt": "2026-03-02T08:00:00Z",
                "activities": bl_acts
            }],
            "slots": { "project": "bl-01" },
            "evmSlot": "project"
        },
        "ext": {
            "F16": {
                "codes": {
                    "M01": { "Discipline": "PM", "Area": "Plant-North" },
                    "A10": { "Discipline": "Engineering", "Area": "Plant-North" },
                    "A20": { "Discipline": "Procurement", "Area": "Plant-North" },
                    "A30": { "Discipline": "Civil", "Area": "Jetty" },
                    "A40": { "Discipline": "Structural", "Area": "Jetty" },
                    "A50": { "Discipline": "MEP", "Area": "Process" },
                    "A60": { "Discipline": "Commissioning", "Area": "Process" },
                    "A70": { "Discipline": "HSE", "Area": "Process" },
                    "A80": { "Discipline": "Commissioning", "Area": "Process" },
                    "M99": { "Discipline": "PM", "Area": "Plant-North" }
                }
            },
            "U04": {
                "notes": {
                    "A10": [{ "id": "n1", "at": 1772438400000_i64, "text": "Client approved FEED package rev B", "by": "Lead", "src": "Solvarium" }],
                    "A30": [{ "id": "n2", "at": 1772438400000_i64, "text": "Planned 2-day pause for curing & piling rig relocation", "by": "Planner", "src": "Solvarium" }],
                    "M99": [{ "id": "n3", "at": 1772438400000_i64, "text": "Contractual handover target with caf\u{00e9} commissioning signoff", "by": "PM", "src": "Solvarium" }]
                }
            }
        }
    })
}

fn csv_esc(v: &str) -> String {
    if v.contains('"') || v.contains(',') || v.contains('\n') || v.contains('\r') {
        format!("\"{}\"", v.replace('"', "\"\""))
    } else {
        v.to_string()
    }
}

/// Serialize a fixture project JSON to UTF-8 BOM CSV matching `buildCsvFromProject`.
pub fn build_csv_from_project(project: &Value) -> String {
    let header = [
        "Activity ID",
        "Activity Name",
        "WBS",
        "Original Duration",
        "Predecessors",
        "% Complete",
        "Calendar",
    ];
    let mut rows = vec![
        header
            .iter()
            .map(|s| csv_esc(s))
            .collect::<Vec<_>>()
            .join(","),
    ];
    if let Some(acts) = project["activities"].as_array() {
        for a in acts {
            let preds = a["preds"]
                .as_array()
                .map(|arr| {
                    arr.iter()
                        .map(|pr| {
                            let id = pr["id"].as_str().unwrap_or("");
                            let ty = pr["type"].as_str().unwrap_or("FS");
                            let lag = pr["lag"].as_i64().unwrap_or(0);
                            if lag > 0 {
                                format!("{id}{ty}+{lag}")
                            } else if lag < 0 {
                                format!("{id}{ty}{lag}")
                            } else {
                                format!("{id}{ty}")
                            }
                        })
                        .collect::<Vec<_>>()
                        .join("; ")
                })
                .unwrap_or_default();
            let cal_label = match a["cal"].as_str().unwrap_or("wd5") {
                "all7" => "7d",
                "wd6" => "6d",
                _ => "5d",
            };
            let dur = a["dur"]
                .as_i64()
                .map(|n| n.to_string())
                .unwrap_or_else(|| "0".into());
            let pct = a["pct"]
                .as_i64()
                .map(|n| n.to_string())
                .unwrap_or_else(|| "0".into());
            let cols = [
                a["id"].as_str().unwrap_or(""),
                a["name"].as_str().unwrap_or(""),
                a["wbs"].as_str().unwrap_or(""),
                &dur,
                &preds,
                &pct,
                cal_label,
            ];
            rows.push(
                cols.iter()
                    .map(|s| csv_esc(s))
                    .collect::<Vec<_>>()
                    .join(","),
            );
        }
    }
    format!("\u{FEFF}{}", rows.join("\r\n"))
}

/// Summarize the canonical fixture metrics.
pub fn fixture_summary(fixture: &Value) -> FixtureSummary {
    let acts = fixture["activities"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    let mut wbs = BTreeSet::new();
    let mut links = 0usize;
    let mut neg_lags = 0usize;
    let mut constraints = 0usize;
    let mut milestones = 0usize;
    for a in &acts {
        if let Some(w) = a["wbs"].as_str()
            && !w.is_empty()
        {
            wbs.insert(w.to_string());
        }
        if let Some(preds) = a["preds"].as_array() {
            links += preds.len();
            neg_lags += preds
                .iter()
                .filter(|p| p["lag"].as_f64().unwrap_or(0.0) < 0.0)
                .count();
        }
        if a["cstr"]["type"].as_str().is_some_and(|t| t != "ASAP") {
            constraints += 1;
        }
        if a["dur"].as_f64().unwrap_or(1.0) == 0.0 {
            milestones += 1;
        }
    }
    FixtureSummary {
        name: fixture["name"].as_str().unwrap_or("").to_string(),
        start_date: fixture["startDate"]
            .as_str()
            .unwrap_or(AUDIT_START_ISO)
            .to_string(),
        data_date: fixture["dataDate"].as_i64().unwrap_or(0),
        activities: acts.len(),
        wbs_count: wbs.len(),
        links,
        negative_lags: neg_lags,
        constraints,
        milestones,
        calendars: fixture["calendars"].as_object().map_or(0, |m| m.len()),
        resources: fixture["resources"].as_array().map_or(0, |v| v.len()),
    }
}

fn inspect_slv(
    format: &str,
    label: &str,
    src_summary: &FixtureSummary,
    slv: &solvarium_core::SlvDocument,
    byte_length: usize,
    limitations: Vec<String>,
) -> FormatParityRow {
    let mut issues = Vec::new();
    let acts = &slv.project.activities;
    let rels = &slv.project.relationships;
    let neg_lags = rels.iter().filter(|r| r.lag_min < 0).count();
    let link_types: Vec<String> = {
        let mut s = BTreeSet::new();
        for r in rels {
            s.insert(format!("{:?}", r.link_type).to_uppercase());
        }
        s.into_iter().collect()
    };
    let constraints = acts
        .iter()
        .filter(|a| a.primary_constraint.is_some())
        .count();
    let milestones = acts.iter().filter(|a| a.orig_dur_min == 0).count();
    let splits = acts
        .iter()
        .any(|a| (a.suspend_min.is_some() && a.resume_min.is_some()) || a.splits.len() >= 2);
    let calendars = slv.project.calendars.len();
    let holidays: usize = slv
        .project
        .calendars
        .iter()
        .map(|c| c.exceptions.len())
        .sum();
    let resources = slv.project.resources.len();
    let rates = slv
        .project
        .resources
        .iter()
        .any(|r| r.rate_tiers.iter().any(|t| t.prices[0] > 0.0));
    let expenses = !slv.project.expenses.is_empty();
    let baselines = slv.baselines.snapshots.len();
    let actuals = acts
        .iter()
        .filter(|a| a.phys_pct > 0.0 || a.act_start_min.is_some())
        .count();
    let codes: usize = acts.iter().filter(|a| !a.codes.is_empty()).count();
    let notes: usize = acts.iter().map(|a| a.notebooks.len()).sum();
    let utf8 = acts
        .iter()
        .any(|a| a.name.contains("Caf\u{00e9}") || a.name.contains("\u{00c9}quipe"));

    if acts.len() != src_summary.activities {
        issues.push(format!(
            "Activity count drift: {} -> {}",
            src_summary.activities,
            acts.len()
        ));
    }
    if rels.len() != src_summary.links {
        issues.push(format!(
            "Link count drift: {} -> {}",
            src_summary.links,
            rels.len()
        ));
    }
    if milestones < 2 {
        issues.push(format!("Milestones lost: expected 2, got {milestones}"));
    }
    if !utf8 {
        issues.push("UTF-8 accented characters were mangled".to_string());
    }

    let ok = issues.is_empty();
    FormatParityRow {
        format: format.to_string(),
        label: label.to_string(),
        ok,
        activities_before: src_summary.activities,
        activities_after: acts.len(),
        links_before: src_summary.links,
        links_after: rels.len(),
        negative_lags_preserved: neg_lags >= 2,
        link_types_preserved: link_types,
        constraints_preserved: constraints,
        milestones_preserved: milestones,
        splits_preserved: splits,
        calendars_preserved: calendars,
        holidays_preserved: holidays,
        resources_preserved: resources,
        rates_preserved: rates,
        expenses_preserved: expenses,
        baselines_preserved: baselines,
        actuals_preserved: actuals,
        codes_preserved: codes,
        notes_preserved: notes,
        utf8_preserved: utf8,
        byte_length,
        limitations,
        issues,
    }
}

/// Run the Rust-native interchange parity audit across `.slv`, `.xer`, P6 XML, MSPDI, and
/// Excel Universal workbook structures, plus malformed-input zero-panic checks.
pub fn run_interchange_parity_audit() -> InterchangeAuditReport {
    let fixture = build_rich_interchange_fixture();
    let summary = fixture_summary(&fixture);
    let slv_doc = slv_from_json_value(&fixture).unwrap_or_default();
    let mut rows = Vec::new();

    // 1. Solvarium .slv
    if let Ok(bytes) = encode_slv(&slv_doc)
        && let Ok(dec) = decode_slv(&bytes)
    {
        rows.push(inspect_slv(
            "slv",
            "Solvarium (.slv)",
            &summary,
            &dec,
            bytes.len(),
            vec![],
        ));
    }

    // 2. Primavera P6 .xer
    let xer_text = slv_to_xer(&slv_doc);
    if let Ok(dec) = xer_to_slv(&xer_text, Some("parity.xer")) {
        rows.push(inspect_slv(
            "xer",
            "Primavera P6 (.xer)",
            &summary,
            &dec,
            xer_text.len(),
            vec!["Multi-segment split arrays collapse to P6 Suspend/Resume dates".into()],
        ));
    }

    // 3. Primavera P6 XML
    let p6xml = slv_to_p6xml(&slv_doc);
    if let Ok(dec) = p6xml_to_slv(&p6xml, Some("parity.xml")) {
        rows.push(inspect_slv(
            "p6xml",
            "Primavera P6 XML (.xml)",
            &summary,
            &dec,
            p6xml.len(),
            vec!["Expenses (PROJCOST) are XER-only; P6 XML carries resource rates & assignment costs".into()],
        ));
    }

    // 4. MS Project XML (MSPDI)
    let mspdi = slv_to_mspdi(&slv_doc);
    if let Ok(dec) = mspdi_to_slv(&mspdi, Some("parity-msp.xml")) {
        rows.push(inspect_slv(
            "mspdi",
            "MS Project XML (MSPDI)",
            &summary,
            &dec,
            mspdi.len(),
            vec!["MSPDI maps P6 Suspend/Resume splits as continuous durations".into()],
        ));
    }

    // 5. Excel Universal workbook model
    let wb = slv_to_xlsx_workbook(&slv_doc);
    let wb_bytes = serde_json::to_vec(&wb).map_or(0, |v| v.len());
    let dec_wb = xlsx_workbook_to_slv(&wb);
    rows.push(inspect_slv(
        "xlsx",
        "Excel Universal (.xlsx)",
        &summary,
        &dec_wb,
        wb_bytes,
        vec![
            "Activity-level expenses are summarized in cost sheets rather than universal TASKRSRC"
                .into(),
        ],
    ));

    // Malformed cases
    let mut malformed = Vec::new();
    let check_err = |name: &str, format: &str, res: Result<(), String>| MalformedCaseResult {
        name: name.to_string(),
        format: format.to_string(),
        handled_safely: res.is_err(),
        error: res.err().unwrap_or_default(),
    };
    malformed.push(check_err(
        "empty.xer",
        "XER",
        xer_to_slv("", Some("empty.xer"))
            .map(|_| ())
            .map_err(|e| e.to_string()),
    ));
    malformed.push(check_err(
        "corrupt.p6.xml",
        "P6XML",
        match crate::interchange::validate_xml("<APIBusinessObjects><Broken") {
            Err(e) => Err(e.to_string()),
            Ok(v) if v.task_count == 0 => Err("Corrupt P6 XML: no activities found".into()),
            Ok(_) => p6xml_to_slv("<APIBusinessObjects><Broken", Some("corrupt.p6.xml"))
                .map(|_| ())
                .map_err(|e| e.to_string()),
        },
    ));
    malformed.push(check_err(
        "empty.msp.xml",
        "MSPDI",
        mspdi_to_slv("<NotProject/>", Some("empty.msp.xml"))
            .map(|_| ())
            .map_err(|e| e.to_string()),
    ));
    malformed.push(check_err(
        "empty.slv",
        "SLV",
        decode_slv(&[]).map(|_| ()).map_err(|e| e.to_string()),
    ));

    let all_passed = rows.iter().all(|r| r.ok) && malformed.iter().all(|m| m.handled_safely);
    let _ = HashMap::<String, usize>::new();
    InterchangeAuditReport {
        fixture_summary: summary,
        rows,
        malformed_cases: malformed,
        all_passed,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fixture_and_csv_match_expected_shape() {
        let fix = build_rich_interchange_fixture();
        let sum = fixture_summary(&fix);
        assert_eq!(sum.activities, 10);
        assert_eq!(sum.links, 11);
        assert_eq!(sum.negative_lags, 2);
        assert_eq!(sum.constraints, 7);
        assert_eq!(sum.milestones, 2);
        assert_eq!(sum.calendars, 3);
        assert_eq!(sum.resources, 4);

        let csv = build_csv_from_project(&fix);
        assert!(csv.starts_with('\u{FEFF}'));
        assert!(csv.contains(
            "Activity ID,Activity Name,WBS,Original Duration,Predecessors,% Complete,Calendar"
        ));
        assert!(csv.contains("A30FF-1; A20FS-2"));
        assert!(csv.contains("Caf\u{00e9}"));
    }

    #[test]
    fn interchange_audit_runs_cleanly_and_handles_malformed() {
        let report = run_interchange_parity_audit();
        assert_eq!(report.rows.len(), 5);
        assert!(report.malformed_cases.iter().all(|m| m.handled_safely));
    }
}
