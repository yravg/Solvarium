//! Golden test: `weather`, `vessels` and the transit leg of `tracks` equal `app/src/analysis/xlg/weather.js`, `vesselUse.js` and
//! `tracks.js` (`weatherDowntime`, `vesselUtilisation`, `simopsWindows`, `transitLeg`, `distanceTable`) on every case of
//! `golden/xlg-vessels.json` (regenerate with `node app/scripts/gen-engine-golden.mjs`).
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::path::PathBuf;

use serde_json::{Value, json};
use solvarium_xlg::{tracks, vessels, weather};

fn golden() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../golden/xlg-vessels.json");
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| {
        panic!(
            "{}: {e} (run node app/scripts/gen-engine-golden.mjs)",
            path.display()
        )
    });
    serde_json::from_str(&text).expect("golden JSON")
}

/// JSON equality with numbers compared as f64 (JSON.stringify writes 2.0 as 2)
fn same(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => x.as_f64() == y.as_f64(),
        (Value::Array(x), Value::Array(y)) => {
            x.len() == y.len() && x.iter().zip(y).all(|(p, q)| same(p, q))
        }
        (Value::Object(x), Value::Object(y)) => {
            x.len() == y.len() && x.iter().all(|(k, p)| y.get(k).is_some_and(|q| same(p, q)))
        }
        _ => a == b,
    }
}

fn check(section: &str, want: usize, f: fn(&Value) -> Result<Value, String>) {
    let g = golden();
    let cases = g[section].as_array().expect("section");
    for c in cases {
        let got = f(&c["input"]).unwrap_or_else(|e| json!({ "error": e }));
        assert!(
            same(&got, &c["output"]),
            "{section} {}: {got} != {}",
            c["label"],
            c["output"]
        );
    }
    assert_eq!(cases.len(), want, "{section} case count");
}

#[test]
fn weather_equals_js() {
    check("weather", 42, weather::weather_downtime);
}

#[test]
fn utilisation_equals_js() {
    check("util", 34, vessels::vessel_utilisation);
}

#[test]
fn simops_windows_equal_js() {
    check("simops", 33, vessels::simops_windows);
}

#[test]
fn transit_leg_equals_js() {
    check("transit", 34, tracks::transit_leg);
}

#[test]
fn distance_table_equals_js() {
    check("table", 32, tracks::distance_table);
}
