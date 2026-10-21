//! Golden test: the CD rule engine and the CD book import equal the JS on every case of `golden/xlg-cd.json`
//! (regenerate with `node app/scripts/gen-engine-golden.mjs`).
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::path::PathBuf;

use serde_json::Value;
use solvarium_xlg::cd::{cd_from_ntp, default_adj, edate, ntp_chain, read_cd_book, time_to_cd};

fn golden() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../golden/xlg-cd.json");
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

fn catalogue(input: &Value) -> Value {
    input.get("catalogue").cloned().unwrap_or_else(default_adj)
}

fn cases(key: &str, run: fn(&Value) -> Result<Value, String>) -> usize {
    let g = golden();
    let list = g[key].as_array().expect("cases");
    for c in list {
        let name = c["name"].as_str().unwrap_or("?");
        match (run(&c["input"]), c.get("error")) {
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
fn edate_equals_the_js() {
    assert!(cases("edate", edate) >= 50);
}

#[test]
fn cd_from_ntp_equals_the_js() {
    assert!(cases("cd", |i| cd_from_ntp(&i["ntp"], &catalogue(i))) >= 40);
}

#[test]
fn ntp_chain_equals_the_js() {
    assert!(cases("chain", ntp_chain) >= 5);
}

#[test]
fn time_to_cd_equals_the_js() {
    assert!(cases("time", time_to_cd) >= 10);
}

#[test]
fn read_cd_book_equals_the_js() {
    assert!(cases("book", |i| read_cd_book(&i["cells"], &catalogue(i))) >= 20);
}
