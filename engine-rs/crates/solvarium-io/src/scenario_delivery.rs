//! Scenario delivery pack model, deterministic canonical JSON, time-cost & risk verification,
//! SHA-256 manifest/case verification, register workbook, and review brief/page builders
//! (`app/src/io/scenarioDelivery/{cost,model,pack,pages,risk}.ts`).

use std::collections::BTreeMap;
use std::fmt;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use solvarium_core::safe_zip::{SafeUnzipOpts, safe_unzip, sha256_bytes};

use crate::xlsx_gantt::{SimpleXlsxSheet, add_days, write_simple_xlsx};

/// Scenario delivery schema version (`version` in `model.ts`).
pub const SCENARIO_VERSION: &str = "Solvarium.review/1";
/// Maximum delivery pack / case size (96 MiB, `maxBytes` in `pack.ts`).
pub const MAX_PACK_BYTES: usize = 96 * 1024 * 1024;

/// Typed error for scenario delivery validation, replay, and verification failures.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ScenarioDeliveryError {
    Validation(String),
    ChecksumMismatch(String),
    Archive(String),
}

impl fmt::Display for ScenarioDeliveryError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Validation(m) | Self::ChecksumMismatch(m) | Self::Archive(m) => write!(f, "{m}"),
        }
    }
}

impl std::error::Error for ScenarioDeliveryError {}

fn need(ok: bool, msg: &str) -> Result<(), ScenarioDeliveryError> {
    if ok {
        Ok(())
    } else {
        Err(ScenarioDeliveryError::Validation(msg.to_string()))
    }
}

// ---------------------------------------------------------------------------
// 1. model.ts: canonical stable JSON, date & limits checks, compareGrid
// ---------------------------------------------------------------------------

fn canonicalize_value(v: &Value) -> Result<Value, ScenarioDeliveryError> {
    match v {
        Value::Number(n) => {
            if let Some(f) = n.as_f64() {
                need(f.is_finite(), "A case contains a non-finite number.")?;
            }
            Ok(v.clone())
        }
        Value::Array(arr) => {
            let mut out = Vec::with_capacity(arr.len());
            for item in arr {
                out.push(canonicalize_value(item)?);
            }
            Ok(Value::Array(out))
        }
        Value::Object(map) => {
            let mut keys: Vec<&String> = map.keys().collect();
            keys.sort();
            let mut out = Map::with_capacity(map.len());
            for k in keys {
                need(
                    k != "__proto__" && k != "constructor" && k != "prototype",
                    "Invalid record key.",
                )?;
                out.insert(k.clone(), canonicalize_value(&map[k])?);
            }
            Ok(Value::Object(out))
        }
        _ => Ok(v.clone()),
    }
}

/// Deterministic sorted-key JSON string matching `stable(value)` in `scenarioDelivery/model.ts`.
pub fn stable_json(value: &Value) -> Result<String, ScenarioDeliveryError> {
    let canon = canonicalize_value(value)?;
    serde_json::to_string(&canon).map_err(|e| ScenarioDeliveryError::Validation(e.to_string()))
}

/// Validate an ISO calendar date `"YYYY-MM-DD"` matching `date(d)` in `model.ts`.
pub fn is_valid_iso_date(d: &str) -> bool {
    d.len() == 10
        && d.as_bytes()[4] == b'-'
        && d.as_bytes()[7] == b'-'
        && d[0..4].bytes().all(|b| b.is_ascii_digit())
        && d[5..7].bytes().all(|b| b.is_ascii_digit())
        && d[8..10].bytes().all(|b| b.is_ascii_digit())
        && add_days(d, 0) == d
}

/// Validate replay size and ID safety limits matching `limits(p)` in `model.ts`.
pub fn validate_project_limits(p: &Value) -> Result<(), ScenarioDeliveryError> {
    let acts = p["activities"].as_array();
    let rsrcs = p["resources"].as_array();
    let cals = p["calendars"].as_object();
    let h = p["horizon"].as_i64().unwrap_or(0);
    let ok_dims = acts.is_some_and(|a| !a.is_empty() && a.len() <= 35_000)
        && rsrcs.is_some()
        && h > 0
        && h <= 50_000
        && cals.is_some_and(|c| {
            let r_len = rsrcs.map_or(0, Vec::len);
            (r_len + c.len()).saturating_mul(h as usize) <= 16_000_000
        });
    need(ok_dims, "Schedule exceeds the replay limits.")?;

    let valid_id = |item: &Value| -> bool {
        let Some(id) = item["id"].as_str() else {
            return false;
        };
        !id.is_empty()
            && !matches!(id, "constructor" | "toString" | "valueOf" | "__proto__")
            && !id.chars().any(|c| matches!(c, '\t' | '\n' | '\r'))
    };
    let all_ok = acts.is_some_and(|a| a.iter().all(valid_id))
        && rsrcs.is_some_and(|r| r.iter().all(valid_id));
    need(all_ok, "Check activity and resource IDs before delivery.")
}

/// Verify recalculated schedule placement matches recorded `shown`, `span`, `options.starts`,
/// and `expectedFinish` (`compareGrid` in `model.ts`).
pub fn compare_grid(
    project: &Value,
    res: &Value,
    spec: &Value,
) -> Result<(), ScenarioDeliveryError> {
    let empty: Vec<Value> = Vec::new();
    let acts = project["activities"].as_array().unwrap_or(&empty);
    if let Some(shown) = spec.get("shown").filter(|v| !v.is_null()) {
        let grid: Vec<Value> = acts
            .iter()
            .map(|a| {
                let id = a["id"].as_str().unwrap_or("");
                json!([id, res["S"][id], res["F"][id]])
            })
            .collect();
        let name = spec["name"]
            .as_str()
            .filter(|s| !s.is_empty())
            .unwrap_or("the displayed plan");
        let span_ok = spec["span"] == res["makespan"];
        let grid_ok = stable_json(&Value::Array(grid))? == stable_json(shown)?;
        need(
            span_ok && grid_ok,
            &format!("Recalculated dates do not match {name}. Recalculate before sharing."),
        )?;
    }
    if let Some(starts) = spec
        .get("options")
        .and_then(|o| o.get("starts"))
        .and_then(Value::as_object)
    {
        let ok = acts.iter().all(|a| {
            let id = a["id"].as_str().unwrap_or("");
            starts.get(id) == res["S"].get(id)
        });
        need(
            ok,
            "The selected activity placements changed. Recalculate the solution.",
        )?;
    }
    if let Some(exp) = spec.get("expectedFinish").filter(|v| !v.is_null()) {
        need(
            exp == &res["makespan"],
            "The selected solution changed. Run it again.",
        )?;
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// 2. cost.ts: time-cost crash op validation & replay verification
// ---------------------------------------------------------------------------

/// Validate time-cost crash operations (`repeatCuts` guard in `scenarioDelivery/cost.ts`).
pub fn validate_crash_ops(
    ops: &[Value],
    activity_count: usize,
) -> Result<(), ScenarioDeliveryError> {
    let ok = ops.len() <= 1000
        && ops.len().saturating_mul(activity_count) <= 4_000_000
        && ops.iter().all(|o| {
            matches!(
                o.get("type").and_then(Value::as_str),
                Some("manual" | "auto")
            )
        });
    need(ok, "Invalid time-cost steps.")
}

/// Verify time-cost replay result matches saved `result` (`repeatCuts` post-check in `cost.ts`).
pub fn verify_crash_replay(
    ok: bool,
    log_len: usize,
    ops_len: usize,
    actual_result: &Value,
    expected_result: &Value,
) -> Result<(), ScenarioDeliveryError> {
    let same = ok
        && log_len == ops_len + 1
        && !expected_result.is_null()
        && stable_json(actual_result)? == stable_json(expected_result)?;
    need(
        same,
        "Time, cost or sequence changed. Open the source version and run the scenario again.",
    )
}

// ---------------------------------------------------------------------------
// 3. risk.ts: Monte Carlo quantile curve verification
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct VerifiedRiskSummary {
    pub p10: String,
    pub p50: String,
    pub p80: String,
    pub p90: String,
    pub days: Vec<f64>,
    pub iterations: i64,
    pub seed: i64,
    pub tracked: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mode: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cost: Option<Vec<f64>>,
}

/// Validate and verify simulated Monte Carlo finish/cost quantile curves against saved 21-point
/// curves (`verifyRisk` in `scenarioDelivery/risk.ts`).
#[allow(clippy::too_many_arguments)]
pub fn verify_risk_curves(
    activity_count: usize,
    day0: &str,
    start_date: &str,
    iterations: i64,
    seed: i64,
    tracked: &str,
    mode: Option<String>,
    curve: &[f64],
    cost_curve: Option<&[f64]>,
    finish_samples: &[f64],
    cost_samples: Option<&[f64]>,
) -> Result<VerifiedRiskSummary, ScenarioDeliveryError> {
    let lim_ok = start_date == day0
        && iterations > 0
        && iterations <= 100_000
        && (iterations as usize).saturating_mul(activity_count) <= 100_000_000;
    need(
        lim_ok,
        "The simulation exceeds the replay limits or is missing its seed.",
    )?;
    need(
        curve.len() == 21 && cost_curve.is_none_or(|c| c.len() == 21),
        "Missing risk comparison data.",
    )?;
    let fail = "The simulated results differ from the saved run. Open its original project version and rerun it.";
    need(
        finish_samples.len() == iterations as usize
            && cost_samples.is_some() == cost_curve.is_some(),
        fail,
    )?;

    let check_curve = |samples: &[f64], expected: &[f64]| -> bool {
        if samples.is_empty() {
            return false;
        }
        let mut sorted = samples.to_vec();
        sorted.sort_by(|a, b| a.total_cmp(b));
        let n = sorted.len() as f64;
        expected.iter().enumerate().all(|(i, &v)| {
            let p = (i as f64 / 20.0).max(0.001);
            let idx = ((n * p).ceil() as usize)
                .saturating_sub(1)
                .min(sorted.len() - 1);
            (v - sorted[idx]).abs() == 0.0
        })
    };

    need(check_curve(finish_samples, curve), fail)?;
    if let (Some(cs), Some(cc)) = (cost_samples, cost_curve) {
        need(check_curve(cs, cc), fail)?;
    }

    let point = |i: usize| -> String {
        let offset = ((curve[i] - 1.0).floor() as i64).max(0);
        add_days(day0, offset)
    };
    Ok(VerifiedRiskSummary {
        p10: point(2),
        p50: point(10),
        p80: point(16),
        p90: point(18),
        days: curve.to_vec(),
        iterations,
        seed,
        tracked: tracked.to_string(),
        mode,
        cost: cost_curve.map(|c| c.to_vec()),
    })
}

// ---------------------------------------------------------------------------
// 4. pack.ts: SHA-256 digest, manifest hashing, case.json/ZIP verification, dates.xlsx
// ---------------------------------------------------------------------------

/// Lowercase 64-hex SHA-256 digest matching `digest(bytes)` in `scenarioDelivery/pack.ts`.
pub fn digest_sha256_hex(bytes: &[u8]) -> String {
    let hash = sha256_bytes(bytes);
    let mut out = String::with_capacity(64);
    for b in hash {
        out.push_str(&format!("{b:02x}"));
    }
    out
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FileHashEntry {
    pub bytes: usize,
    pub sha256: String,
}

/// Hash a map of pack files matching `hashFiles(files)` in `pack.ts`.
pub fn hash_pack_files(files: &BTreeMap<String, Vec<u8>>) -> BTreeMap<String, FileHashEntry> {
    files
        .iter()
        .map(|(k, v)| {
            (
                k.clone(),
                FileHashEntry {
                    bytes: v.len(),
                    sha256: digest_sha256_hex(v),
                },
            )
        })
        .collect()
}

/// Verify a saved `case.json` or scenario delivery `.zip` byte buffer
/// (`rebuildPack` integrity verification in `scenarioDelivery/pack.ts`).
pub fn verify_saved_case_bytes(bytes: &[u8]) -> Result<Value, ScenarioDeliveryError> {
    need(
        !bytes.is_empty() && bytes.len() <= MAX_PACK_BYTES,
        "Select a valid case.json or scenario ZIP up to 96 MB.",
    )?;
    let is_zip = bytes.len() >= 2 && bytes[0] == 0x50 && bytes[1] == 0x4B;
    let raw: Vec<u8> = if is_zip {
        let pkg = safe_unzip(
            bytes,
            SafeUnzipOpts {
                max_mb: 96,
                max_entry_mb: 96,
            },
        )
        .map_err(|e| ScenarioDeliveryError::Archive(e.to_string()))?;
        pkg.get("case.json").cloned().ok_or_else(|| {
            ScenarioDeliveryError::Validation(
                "No case.json in this ZIP. Use a complete scenario pack.".into(),
            )
        })?
    } else {
        bytes.to_vec()
    };

    let saved: Value = serde_json::from_slice(&raw)
        .map_err(|_| ScenarioDeliveryError::Validation("This is not a valid saved case.".into()))?;
    need(
        saved["input"]["version"].as_str() == Some(SCENARIO_VERSION),
        "Use a supported Solvarium case.json or scenario ZIP.",
    )?;
    let checksum = saved["checksum"].as_str().unwrap_or("");
    let mut payload_obj = saved.as_object().cloned().unwrap_or_default();
    payload_obj.remove("checksum");
    let expected = digest_sha256_hex(stable_json(&Value::Object(payload_obj))?.as_bytes());
    if checksum != expected {
        return Err(ScenarioDeliveryError::ChecksumMismatch(
            "Saved inputs changed. Check the original case.".into(),
        ));
    }
    Ok(saved)
}

/// Build the 3-sheet `dates.xlsx` register workbook (`Comparison`, `Activity dates`,
/// `Basis and checks`) matching `register(model)` in `scenarioDelivery/pack.ts`.
pub fn build_register_xlsx(
    summary_rows: Vec<Vec<Value>>,
    activity_rows: Vec<Vec<Value>>,
    check_rows: Vec<Vec<Value>>,
) -> Vec<u8> {
    write_simple_xlsx(&[
        SimpleXlsxSheet {
            name: "Comparison".to_string(),
            rows: summary_rows,
        },
        SimpleXlsxSheet {
            name: "Activity dates".to_string(),
            rows: activity_rows,
        },
        SimpleXlsxSheet {
            name: "Basis and checks".to_string(),
            rows: check_rows,
        },
    ])
}

// ---------------------------------------------------------------------------
// 5. pages.ts: date/shift formatting, text measurement/fitting, briefFor
// ---------------------------------------------------------------------------

const SHORT_MONTHS: [&str; 12] = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/// Format ISO date `"YYYY-MM-DD"` as `"5 Jan 2026"` or `"Not set"` (`day` in `pages.ts`).
pub fn format_review_day(d: Option<&str>) -> String {
    let Some(iso) = d.filter(|s| s.len() >= 10) else {
        return "Not set".to_string();
    };
    let day_num: u32 = iso[8..10].parse().unwrap_or(0);
    let mon_num: usize = iso[5..7].parse().unwrap_or(0);
    if day_num == 0 || !(1..=12).contains(&mon_num) {
        return "Not set".to_string();
    }
    format!("{day_num} {} {}", SHORT_MONTHS[mon_num - 1], &iso[0..4])
}

/// Format day shift matching `shift(n)` in `pages.ts`.
pub fn format_shift(n: i64) -> String {
    if n == 0 {
        "No change".to_string()
    } else {
        let abs = n.abs();
        let unit = if abs == 1 { "day" } else { "days" };
        let dir = if n < 0 { "earlier" } else { "later" };
        format!("{abs} {unit} {dir}")
    }
}

/// Format signed day delta matching `signed(n)` in `pages.ts`.
pub fn format_signed(n: i64) -> String {
    if n > 0 {
        format!("+{n} d")
    } else {
        format!("{n} d")
    }
}

/// Normalize whitespace and replace `→` with `to` (`clean` in `pages.ts`).
pub fn clean_text(s: &str) -> String {
    let replaced = s.replace('\u{2192}', "to");
    replaced.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Approximate character advance width matching `measure(s, font)` in `pages.ts`.
pub fn measure_text(s: &str, mono: bool) -> f64 {
    s.chars()
        .map(|k| {
            if mono {
                0.61
            } else if matches!(
                k,
                ' ' | 'i' | 'l' | 'I' | '1' | '.' | ',' | ':' | ';' | '\'' | '!' | '|'
            ) {
                0.31
            } else if matches!(k, 'M' | 'W' | '@' | '%' | '#') {
                0.91
            } else if (k as u32) > 255 {
                1.03
            } else if k.is_ascii_uppercase() {
                0.73
            } else {
                0.578
            }
        })
        .sum()
}

/// Truncate with `"..."` to fit `max` pixels at `size` (`fit` in `pages.ts`).
pub fn fit_text(s: &str, size: f64, max: f64, mono: bool) -> String {
    let val = clean_text(s);
    if measure_text(&val, mono) * size <= max {
        return val;
    }
    let mut width = 0.0;
    let mut out = String::new();
    for ch in val.chars() {
        let mut buf = [0u8; 4];
        let cs = ch.encode_utf8(&mut buf);
        width += measure_text(cs, mono) * size;
        if width + size > max {
            out.push_str("...");
            return out;
        }
        out.push(ch);
    }
    out
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BriefPageSummary {
    pub section: String,
    pub title: String,
    pub caption: String,
    pub lines: Vec<String>,
    pub note: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BriefPlanSummary {
    pub name: String,
    pub engine: String,
    pub finish: String,
    pub delta: i64,
    #[serde(rename = "changedCount")]
    pub changed_count: usize,
    pub changes: Vec<String>,
    pub findings: Vec<String>,
}

/// Render plain-text scenario delivery brief matching `briefFor(m, pages, id)` in `pages.ts`.
#[allow(clippy::too_many_arguments)]
pub fn brief_for(
    title: &str,
    day0: &str,
    base_name: &str,
    base_finish: &str,
    base_engine: &str,
    has_src: bool,
    position: Option<usize>,
    plans: &[BriefPlanSummary],
    pages: &[BriefPageSummary],
    id: &str,
) -> String {
    let mut out = vec![
        title.to_string(),
        "SOLVARIUM  /  SCENARIO REVIEW".to_string(),
        format!("Case SHA-256: {id}"),
        format!("Project origin: {day0}    Reference: {base_name} / {base_finish} ({base_engine})"),
        if has_src {
            "Last occupied day; milestones on the event date.".to_string()
        } else {
            "Finish milestones close on the last day of work.".to_string()
        },
    ];
    for (i, p) in pages.iter().enumerate() {
        let lines_str = p
            .lines
            .iter()
            .map(|v| format!("- {v}"))
            .collect::<Vec<_>>()
            .join("\n");
        out.push(format!(
            "\n{:02}   {}\n{}\n{}\n{}\nNotes: {}",
            i + 1,
            p.section,
            p.title,
            p.caption,
            lines_str,
            p.note
        ));
    }
    out.push("\nCASE REGISTER".to_string());
    for (i, p) in plans.iter().enumerate() {
        let idx = position.unwrap_or(i) + 1;
        let mut details = p.changes.clone();
        details.extend(p.findings.iter().cloned());
        out.push(format!(
            "{idx:02}/  {} | {} | {} | {} | {} moved\n{}",
            p.name,
            p.engine,
            p.finish,
            format_signed(p.delta),
            p.changed_count,
            details.join("\n")
        ));
    }
    out.push("Rebuild: What-if lab > Rebuild pack > select the original ZIP or case.json. Only use trusted inputs. SHA-256 is not a signature.".to_string());
    out.push("The SLV contains the model and the selected placement in extensions.scenarioPlan. Reopen case.json to reproduce the exact engine and order. The XER is a day-grid exchange, not a P6 recalculation guarantee. Its header date is the project origin.".to_string());
    out.push(String::new());
    out.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stable_json_digest_and_case_verify() {
        let s = stable_json(&json!({ "b": 2, "a": { "z": 1, "m": 3 } })).expect("stable");
        assert_eq!(s, r#"{"a":{"m":3,"z":1},"b":2}"#);
        assert!(stable_json(&json!({ "__proto__": 1 })).is_err());

        let payload = json!({ "input": { "version": SCENARIO_VERSION, "title": "Demo" } });
        let checksum = digest_sha256_hex(stable_json(&payload).unwrap().as_bytes());
        let saved = json!({
            "input": { "version": SCENARIO_VERSION, "title": "Demo" },
            "checksum": checksum
        });
        let raw = stable_json(&saved).unwrap();
        let verified = verify_saved_case_bytes(raw.as_bytes()).expect("verify ok");
        assert_eq!(verified["input"]["title"], json!("Demo"));
    }

    #[test]
    fn risk_curve_cost_and_pages_helpers() {
        validate_crash_ops(
            &[json!({ "type": "manual" }), json!({ "type": "auto" })],
            10,
        )
        .expect("valid ops");
        assert!(validate_crash_ops(&[json!({ "type": "bad" })], 10).is_err());

        let samples: Vec<f64> = (1..=100).map(|i| i as f64).collect();
        let curve: Vec<f64> = (0..21)
            .map(|i| {
                let p = (i as f64 / 20.0).max(0.001);
                let idx = ((100.0 * p).ceil() as usize).saturating_sub(1);
                samples[idx]
            })
            .collect();
        let vr = verify_risk_curves(
            5,
            "2026-01-05",
            "2026-01-05",
            100,
            42,
            "M99",
            Some("cpm".into()),
            &curve,
            None,
            &samples,
            None,
        )
        .expect("risk ok");
        assert_eq!(vr.p50, add_days("2026-01-05", 49));
        assert_eq!(format_review_day(Some("2026-01-05")), "5 Jan 2026");
        assert_eq!(format_shift(-3), "3 days earlier");
        assert_eq!(format_signed(4), "+4 d");
        assert_eq!(clean_text("A  \u{2192}  B"), "A to B");
    }

    #[test]
    fn malformed_inputs_return_err_without_panic() {
        assert!(verify_saved_case_bytes(&[]).is_err());
        assert!(verify_saved_case_bytes(b"not-json").is_err());
        assert!(verify_saved_case_bytes(b"PK\x03\x04broken").is_err());
        assert!(!is_valid_iso_date("2026-02-31"));
    }
}
