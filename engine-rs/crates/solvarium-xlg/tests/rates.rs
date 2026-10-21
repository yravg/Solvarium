//! Golden test: the production-rate cores equal the JS on every case of `golden/xlg-rates.json`
//! (regenerate with `node app/scripts/gen-engine-golden.mjs`).
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::path::PathBuf;

use serde_json::Value;
use solvarium_xlg::rates::{exp_det, ln_det, run};

fn golden() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../golden/xlg-rates.json");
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
fn rate_cores_equal_the_js() {
    let g = golden();
    let list = g["cases"].as_array().expect("cases");
    for c in list {
        let name = c["name"].as_str().unwrap_or("?");
        let f = c["fn"].as_str().unwrap_or("?");
        match (run(f, &c["input"]), c.get("error")) {
            (Ok(got), None) => {
                if let Some(d) = diff(&got, &c["out"], name) {
                    panic!("{d}");
                }
            }
            (Err(e), Some(want)) => assert_eq!(Some(e.as_str()), want.as_str(), "{name}"),
            (got, want) => panic!("{name}: got {got:?}, want error {want:?}"),
        }
    }
    assert!(list.len() >= 200);
}

#[test]
fn deterministic_ln_exp_are_close_to_std() {
    for x in [0.01, 0.5, 1.0, 2.2, 10.0, 1e6] {
        let l = ln_det(x).expect("positive");
        assert!((l - x.ln()).abs() < 1e-12, "ln {x}");
        assert!((exp_det(l) - x).abs() <= x * 1e-12, "exp ln {x}");
    }
    assert!(ln_det(0.0).is_err());
}
