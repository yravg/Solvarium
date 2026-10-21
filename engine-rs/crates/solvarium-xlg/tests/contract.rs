//! Golden test: the Contract windows' cores (CD register, monitor, risk, Exhibit C checks) equal the JS on every case of
//! `golden/xlg-contract.json` (regenerate with `node app/scripts/gen-engine-golden.mjs`). A case names its model under `models`.
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::path::PathBuf;

use serde_json::Value;
use solvarium_xlg::contract::{
    add_history, attach_evidence, auto_checks, bases_table, cd_book, cd_history, cd_register,
    cd_terms, check_summary, default_driver, dispute_readings, driving_path, eot_tracker,
    forecast_of, interfaces, key_dates, ld_exposure, look_ahead, manual_checks, manual_result,
    mark_pass, monitor_rows, ntp_register, p_dates, payment_shifts, scope_tree, source_spread,
    strike_effect, submission_calendar,
};

fn golden() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../golden/xlg-contract.json");
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| {
        panic!(
            "{}: {e} (run node app/scripts/gen-engine-golden.mjs)",
            path.display()
        )
    });
    serde_json::from_str(&text).expect("golden JSON")
}

/// The first difference as a path, numbers compared as f64 (JS writes 1 where serde writes 1.0)
fn diff(a: &Value, b: &Value, path: &str) -> Option<String> {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => {
            (x.as_f64() != y.as_f64()).then(|| format!("{path}: {x} != {y}"))
        }
        (Value::Array(x), Value::Array(y)) => {
            if x.len() != y.len() {
                return Some(format!("{path}: length {} != {}", x.len(), y.len()));
            }
            x.iter()
                .zip(y)
                .enumerate()
                .find_map(|(i, (p, q))| diff(p, q, &format!("{path}[{i}]")))
        }
        (Value::Object(x), Value::Object(y)) => {
            if x.keys().ne(y.keys()) {
                return Some(format!("{path}: keys {:?} != {:?}", x.keys(), y.keys()));
            }
            x.iter()
                .find_map(|(k, v)| diff(v, &y[k], &format!("{path}.{k}")))
        }
        _ => (a != b).then(|| format!("{path}: {a} != {b}")),
    }
}

/// Runs every case of one group; `contract` / `pack` given by name are replaced by the model
fn cases(key: &str, run: fn(&str, &Value) -> Result<Value, String>) -> usize {
    let g = golden();
    let list = g[key].as_array().expect("cases");
    for c in list {
        let name = c["name"].as_str().unwrap_or("?");
        let mut input = c["input"].clone();
        for k in ["contract", "pack"] {
            if let Some(m) = input[k].as_str().map(|m| g["models"][m].clone()) {
                input[k] = m;
            }
        }
        match (
            run(input["fn"].as_str().unwrap_or(""), &input),
            c.get("error"),
        ) {
            (Ok(got), None) => {
                if let Some(d) = diff(&got, &c["out"], name) {
                    panic!("{d}");
                }
            }
            (Err(e), Some(want)) => assert_eq!(Some(e.as_str()), want.as_str(), "{name}"),
            (got, want) => panic!("{name}: got {got:?}, want error {want:?}"),
        }
    }
    list.len()
}

#[test]
fn cd_register_equals_the_js() {
    let n = cases("register", |f, i| {
        let c = &i["contract"];
        match f {
            "cdBook" => cd_book(c, &i["basis"], &i["catalogue"]),
            "cdRegister" => cd_register(c, &i["opts"]),
            "ntpRegister" => ntp_register(c),
            "keyDates" => key_dates(c),
            "scopeTree" => scope_tree(c, &i["ntp"]),
            "strikeEffect" => strike_effect(c, &i["line"]),
            "basesTable" => bases_table(c, &i["opts"]),
            "cdTerms" => cd_terms(c, &i["key"]),
            "cdHistory" => Ok(cd_history(c, &i["key"], &i["added"])),
            "addHistory" => add_history(&i["list"], &i["entry"]),
            "defaultDriver" => Ok(default_driver(c)),
            "forecastOf" => Ok(forecast_of(
                c,
                i["key"].as_str().unwrap_or(""),
                &i["source"],
                &i["extra"],
            )),
            _ => panic!("unknown fn {f}"),
        }
    });
    assert!(n >= 90, "{n} cases");
}

#[test]
fn cd_monitor_equals_the_js() {
    let n = cases("monitor", |f, i| match f {
        "monitorRows" => monitor_rows(&i["contract"], &i["opts"]),
        "sourceSpread" => source_spread(&i["rows"]),
        "drivingPath" => driving_path(&i["acts"], &i["target"]),
        "interfaces" => interfaces(&i["contract"], &i["opts"]),
        _ => panic!("unknown fn {f}"),
    });
    assert!(n >= 25, "{n} cases");
}

#[test]
fn cd_risk_equals_the_js() {
    let n = cases("risk", |f, i| match f {
        "pDates" => p_dates(&i["samples"], &i["required"], &i["pValues"]),
        "ldExposure" => ld_exposure(&i["rows"], &i["ld"]),
        "disputeReadings" => dispute_readings(&i["contract"], &i["id"], &i["opts"]),
        "eotTracker" => eot_tracker(&i["eot"], &i["dataDate"]),
        "paymentShifts" => payment_shifts(&i["contract"], &i["rows"]),
        _ => panic!("unknown fn {f}"),
    });
    assert!(n >= 30, "{n} cases");
}

#[test]
fn exc_checks_equal_the_js() {
    let n = cases("exc", |f, i| match f {
        "autoChecks" => auto_checks(&i["pack"]),
        "manualChecks" => Ok(manual_checks(&i["pack"])),
        "manualResult" => Ok(manual_result(&i["check"])),
        "attachEvidence" => attach_evidence(&i["check"], &i["file"]),
        "markPass" => mark_pass(&i["check"], &i["who"]),
        "checkSummary" => Ok(check_summary(&i["rows"])),
        "submissionCalendar" => submission_calendar(&i["pack"]),
        "lookAhead" => look_ahead(&i["pack"], &i["days"]),
        _ => panic!("unknown fn {f}"),
    });
    assert!(n >= 35, "{n} cases");
}
