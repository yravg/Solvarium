//! Golden test: every field core equals the JS on every case of `golden/xlg-field.json`
//! (regenerate with `node app/scripts/gen-engine-golden.mjs`).
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::collections::BTreeMap;
use std::path::PathBuf;

use serde_json::Value;
use solvarium_field::{FieldError, run};

fn golden() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../golden/xlg-field.json");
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
fn field_cores_equal_the_js() {
    let g = golden();
    let mut per: BTreeMap<String, usize> = BTreeMap::new();
    for c in g["cases"].as_array().expect("cases") {
        let (name, f) = (
            c["name"].as_str().unwrap_or("?"),
            c["fn"].as_str().unwrap_or("?"),
        );
        match (run(f, &c["input"]), c.get("error")) {
            (Ok(got), None) => {
                if let Some(d) = diff(&got, &c["out"], name) {
                    panic!("{d}");
                }
            }
            (Err(e), Some(want)) => {
                assert_eq!(Some(e.to_string().as_str()), want.as_str(), "{name}")
            }
            (got, want) => panic!("{name}: got {got:?}, want error {want:?}"),
        }
        *per.entry(f.to_owned()).or_default() += 1;
    }
    assert_eq!(per.len(), 16, "every ported function has cases: {per:?}");
    assert!(per.values().all(|n| *n >= 4), "{per:?}");
}

#[test]
fn refusals_have_their_own_text() {
    assert_eq!(
        run("textDate", &Value::Null),
        Err(FieldError::UnknownFunction("textDate".into()))
    );
    let two = serde_json::json!({ "certs": [{ "id": "COA-1", "type": "MWS CoA", "platform": "P", "date": 5 }, { "id": "COA-2", "type": "MWS CoA", "platform": "P", "date": "2026-01-01" }] });
    assert_eq!(run("mwsChain", &two), Err(FieldError::Unsortable("date")));
    assert_eq!(
        run("downtimeEvents", &serde_json::json!({ "rows": 3 })).map_err(|e| e.to_string()),
        Err("bad input: rows".into())
    );
}
