//! Golden test: the standards Apply core equals the JS `rulesApply.js` on every case of `golden/xlg-rules-apply.json`
//! (regenerate with `node app/scripts/gen-engine-golden.mjs`).
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::path::PathBuf;

use serde_json::{Value, json};
use solvarium_xlg::rules_apply::{call, risk_run};

fn golden() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../golden/xlg-rules-apply.json");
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

#[test]
fn every_case_equals_the_js() {
    let g = golden();
    let list = g["cases"].as_array().expect("cases");
    let mut bad = Vec::new();
    for c in list {
        let name = c["name"].as_str().unwrap_or("?");
        match (
            call(c["fn"].as_str().unwrap_or(""), &c["input"]),
            c.get("error"),
        ) {
            (Ok(got), None) => bad.extend(diff(&got, &c["out"], name)),
            (Err(e), Some(want)) if Some(e.as_str()) == want.as_str() => {}
            (got, want) => bad.push(format!("{name}: got {got:?}, want error {want:?}")),
        }
    }
    assert!(
        bad.is_empty(),
        "{} of {} differ:\n{}",
        bad.len(),
        list.len(),
        bad.join("\n")
    );
    assert!(list.len() >= 400);
}

#[test]
fn refuses_what_the_js_would_not_throw_on() {
    let base = json!({ "cds": [], "dataDate": "2026-09-14", "iterations": 5, "seed": 1, "spread": { "min": -5, "max": 15 } });
    let with = |k: &str, v: Value| {
        let mut i = base.clone();
        i[k] = v;
        risk_run(&i).expect_err(k)
    };
    assert!(with("seed", json!(3e9)).contains("32-bit"));
    assert!(with("spread", json!({ "min": "a", "max": 1 })).contains("spread.min"));
    assert!(with("p", json!(["x"])).contains("P-value"));
    assert!(
        call(
            "resolveBindings",
            &json!({ "bindings": [null], "rules": [], "core": {} })
        )
        .is_err()
    );
    assert!(
        call(
            "optionsOf",
            &json!({ "rows": [{ "engine": "p6", "status": "resolved" }] })
        )
        .is_err()
    );
    assert!(call("nope", &json!({})).is_err());
}
