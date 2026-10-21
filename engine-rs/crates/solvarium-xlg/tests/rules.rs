//! Golden test: the standards library core equals the JS `rulesStd.js` on every case of `golden/xlg-rules.json`
//! (regenerate with `node app/scripts/gen-engine-golden.mjs`).
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::path::PathBuf;

use serde_json::{Value, json};
use solvarium_xlg::rules::{
    effective_rules, km_qty, rule_state, section_counts, semver_cmp, validate,
};

fn golden() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../golden/xlg-rules.json");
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

fn cases(key: &str, run: &dyn Fn(&Value, &Value) -> Result<Value, String>) -> usize {
    let g = golden();
    let list = g[key].as_array().expect("cases");
    for c in list {
        let name = c["name"].as_str().unwrap_or("?");
        match (run(&c["input"], &g["demo"]), c.get("error")) {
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
fn semver_cmp_equals_the_js() {
    assert!(
        cases("semver", &|i, _| semver_cmp(&i["a"], &i["b"])
            .map(|n| json!(n)))
            >= 14
    );
}

#[test]
fn effective_rules_equals_the_js() {
    let run = |i: &Value, demo: &Value| {
        let lib = if i["demo"] == json!(true) {
            demo
        } else {
            &i["lib"]
        };
        let lib = lib.as_array().expect("lib");
        let k = usize::try_from(i["std"].as_u64().expect("std")).expect("index");
        let mut e = effective_rules(lib, &lib[k])?;
        e["sections"] = section_counts(e["rules"].as_array().expect("rules"));
        Ok(e)
    };
    assert!(cases("effective", &run) >= 40);
}

#[test]
fn rule_state_and_validate_equal_the_js() {
    let run = |i: &Value, _: &Value| match i.as_array() {
        Some(list) if i.is_array() => validate(list),
        _ => rule_state(i),
    };
    assert!(cases("state", &run) >= 30);
}

#[test]
fn km_qty_equals_the_js() {
    let run = |i: &Value, _: &Value| {
        km_qty(
            i["rules"].as_array().expect("rules"),
            i["km"].as_f64().expect("km"),
        )
        .map(|n| json!(n))
    };
    assert!(cases("km", &run) >= 40);
}
