//! Golden test: `attrs_rows` equals attrs.js `attrsRows` on every case of `golden/fields-attrs.json`
//! (regenerate with `node app/scripts/gen-engine-golden.mjs`).
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::path::PathBuf;

use serde_json::Value;
use solvarium_fields::attrs::{AttrsInput, KEYS, attrs_rows};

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
        _ => a == b,
    }
}

#[test]
fn attrs_rows_equal_the_js() {
    let g = golden("fields-attrs.json");
    let cases = g["cases"].as_array().expect("cases");
    assert!(cases.len() >= 8, "golden cases");
    let mut cells = 0;
    for c in cases {
        let label = c["label"].as_str().expect("label");
        let input: AttrsInput = serde_json::from_value(c["input"].clone())
            .unwrap_or_else(|e| panic!("{label}: input {e}"));
        let rows = attrs_rows(&input).unwrap_or_else(|e| panic!("{label}: {e}"));
        let want = c["rows"].as_array().expect("rows");
        assert_eq!(rows.len(), want.len(), "{label}: row count");
        for (i, (r, w)) in rows.iter().zip(want).enumerate() {
            let w = w.as_array().expect("row");
            assert_eq!(r.len(), KEYS.len(), "{label}: row {i} length");
            for (k, key) in KEYS.iter().enumerate() {
                assert!(
                    same(&r[k], &w[k]),
                    "{label}: activity {i} field {key}: rust {} js {}",
                    r[k],
                    w[k]
                );
                cells += 1;
            }
        }
    }
    assert!(cells > 3000, "cells compared: {cells}");
}

#[test]
fn input_rust_cannot_read_is_refused() {
    let bad: AttrsInput = serde_json::from_value(serde_json::json!({
        "day0": 0, "spider": false, "baseline": false, "compared": false, "hasS": false, "members": ["R"],
        "acts": [{ "id": "A", "req": { "R": "2" }, "work": 1, "hpd": 8 }]
    }))
    .expect("parses");
    assert!(
        attrs_rows(&bad).is_err(),
        "a demand given as text is left to the JS"
    );
}
