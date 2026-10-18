//! Golden test: `assign_rows` equals assign.js `assignRows` on every case of `golden/fields-assign.json`
//! (regenerate with `node app/scripts/gen-engine-golden.mjs`).
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::path::PathBuf;

use serde_json::Value;
use solvarium_fields::assign::{AssignInput, CODES, assign_rows};

fn golden(name: &str) -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../golden")
        .join(name);
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| {
        panic!(
            "{}: {e} (run node app/scripts/gen-engine-golden.mjs)",
            path.display()
        )
    });
    serde_json::from_str(&text).expect("golden JSON")
}

/// JSON equality with numbers compared as f64 (JSON.stringify writes -0 as 0)
fn same(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => x.as_f64() == y.as_f64(),
        (Value::Array(x), Value::Array(y)) => {
            x.len() == y.len() && x.iter().zip(y).all(|(p, q)| same(p, q))
        }
        _ => a == b,
    }
}

#[test]
fn assign_rows_equal_the_js() {
    let g = golden("fields-assign.json");
    let cases = g["cases"].as_array().expect("cases");
    assert!(cases.len() >= 8, "golden cases");
    let mut cells = 0;
    for c in cases {
        let label = c["label"].as_str().expect("label");
        let input: AssignInput = serde_json::from_value(c["input"].clone())
            .unwrap_or_else(|e| panic!("{label}: input {e}"));
        let got = assign_rows(&input).unwrap_or_else(|e| panic!("{label}: {e}"));
        let want = c["rows"].as_array().expect("rows");
        assert_eq!(got.len(), want.len(), "{label}: activity count");
        for (i, (r, w)) in got.iter().zip(want).enumerate() {
            assert!(
                same(&r[0], &w[0]) && same(&r[1], &w[1]),
                "{label}: activity {i} TeamDur: rust {} {} js {} {}",
                r[0],
                r[1],
                w[0],
                w[1]
            );
            let (rr, ww) = (
                r[2].as_array().expect("rows"),
                w[2].as_array().expect("rows"),
            );
            assert_eq!(rr.len(), ww.len(), "{label}: activity {i} row count");
            for (k, (x, y)) in rr.iter().zip(ww).enumerate() {
                for (j, code) in CODES.iter().enumerate() {
                    assert!(
                        same(&x[j], &y[j]),
                        "{label}: activity {i} row {k} {code}: rust {} js {}",
                        x[j],
                        y[j]
                    );
                    cells += 1;
                }
            }
            cells += 2;
        }
    }
    assert!(cells > 1000, "cells compared: {cells}");
}

#[test]
fn input_rust_cannot_read_is_refused() {
    let bad: AssignInput = serde_json::from_value(serde_json::json!({
        "acts": [{ "id": "A", "list": [], "rows": [{ "key": "A|t:1", "kind": "team", "code": "1", "team": { "fixedMode": "units", "fixedValue": [1] } }] }]
    }))
    .expect("parses");
    assert!(
        assign_rows(&bad).is_err(),
        "a fixed volume given as a list is left to the JS"
    );
    let hex: AssignInput = serde_json::from_value(serde_json::json!({
        "acts": [{ "id": "A", "list": [], "rows": [{ "key": "A|t:1", "kind": "team", "code": "1", "team": { "fixedMode": "units", "fixedValue": "0x10" } }] }]
    }))
    .expect("parses");
    assert!(
        assign_rows(&hex).is_err(),
        "a hexadecimal text is left to the JS"
    );
}
