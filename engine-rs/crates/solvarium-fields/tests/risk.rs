//! Golden test: `risk_rows` equals risk.js `riskRows` on every case of `golden/fields-risk.json`
//! (regenerate with `node app/scripts/gen-engine-golden.mjs`).
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::path::PathBuf;

use serde_json::{Value, json};
use solvarium_fields::risk::{KEYS, RiskInput, risk_rows};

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
fn risk_rows_equal_the_js() {
    let g = golden("fields-risk.json");
    let cases = g["cases"].as_array().expect("cases");
    assert!(cases.len() >= 10, "golden cases");
    let mut cells = 0;
    for c in cases {
        let label = c["label"].as_str().expect("label");
        let input: RiskInput = serde_json::from_value(c["input"].clone())
            .unwrap_or_else(|e| panic!("{label}: input {e}"));
        let got = risk_rows(&input).unwrap_or_else(|e| panic!("{label}: {e}"));
        let want = c["rows"].as_array().expect("rows");
        assert_eq!(got.len(), want.len(), "{label}: activity count");
        for (i, (r, w)) in got.iter().zip(want).enumerate() {
            let w = w.as_array().expect("row");
            assert_eq!(r.len(), KEYS.len(), "{label}: activity {i} row length");
            for (j, key) in KEYS.iter().enumerate() {
                assert!(
                    same(&r[j], &w[j]),
                    "{label}: activity {i} {key}: rust {} js {}",
                    r[j],
                    w[j]
                );
                cells += 1;
            }
        }
    }
    assert!(cells > 3000, "cells compared: {cells}");
}

fn act(spec: Value) -> Value {
    json!({ "id": "A", "dur": 4, "hpd": 8, "mc": { "k": -1, "finish": null, "cost": 0, "spec": spec } })
}

fn scen(model: &str) -> Value {
    json!({ "model": model, "cw": 1, "mlIdx": [0, 1, 2, 3, 4, 5], "acts": [{
        "id": "A", "q": 70, "hpd": 8, "dur": [2, 4, 6], "fin": [2, 4, 6], "cost": [1, 2, 3], "units": [[], [], []],
        "npv": [null, null, null], "irr": [null, null, null], "crit": null }] })
}

#[test]
fn input_rust_cannot_match_is_refused() {
    let rows = |v: Value| risk_rows(&serde_json::from_value::<RiskInput>(v).expect("parses"));
    // a PERT input: sample.js tabulates it with Math.pow, the platform's pow
    let spec = json!({ "o": 1, "ml": 4, "p": 9, "dist": "pert" });
    assert!(
        rows(json!({ "scen": scen("tri"), "acts": [act(spec)] })).is_err(),
        "a PERT input is left to the JS"
    );
    let r =
        rows(json!({ "scen": scen("pert"), "acts": [act(Value::Null)] })).expect("the PERT curve");
    assert!(
        r[0][0].as_f64().is_some_and(|t| t > 4.0 && t < 6.0),
        "PERT target {}",
        r[0][0]
    );
    // an unknown model throws in riskCurves.js: no three-scenario rows at all
    let r = rows(json!({ "scen": scen("nope"), "acts": [act(Value::Null)] })).expect("rows");
    assert_eq!(r[0][0], Value::Null, "unknown model: blank target");
    // a finish outside the calendar (undefined in JS) is left to the JS
    let mut s = scen("tri");
    s["acts"][0]["fin"] = json!([2, null, 6]);
    assert!(rows(json!({ "scen": s, "acts": [act(Value::Null)] })).is_err());
}
