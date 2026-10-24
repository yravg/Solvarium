//! Golden test: the Sync and Workbook pane cores (`book`, `ntp::trace_ntp`, `ntp::ntp_dependents`) equal
//! `app/src/analysis/xlg/xlgBook.js` and `app/src/io/xlsxNtp.js` on every case of `golden/xlg-book.json` (regenerate with
//! `node app/scripts/gen-engine-golden.mjs`).
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::collections::BTreeMap;
use std::path::PathBuf;

use serde_json::Value;
use solvarium_xlg::book;

fn golden() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../golden/xlg-book.json");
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
fn book_cores_equal_the_js() {
    let g = golden();
    let list = g["cases"].as_array().expect("cases");
    let mut by: BTreeMap<&str, usize> = BTreeMap::new();
    for c in list {
        let (name, f) = (
            c["name"].as_str().unwrap_or("?"),
            c["fn"].as_str().expect("fn"),
        );
        let got = book::call(f, &c["input"]).unwrap_or_else(|| panic!("{name}: no core {f}"));
        match (got, c.get("error")) {
            (Ok(got), None) => {
                if let Some(d) = diff(&got, &c["out"], name) {
                    panic!("{d}");
                }
            }
            (Err(e), Some(want)) => assert_eq!(Some(e.as_str()), want.as_str(), "{name}"),
            (got, want) => panic!("{name}: got {got:?}, want error {want:?}"),
        }
        *by.entry(f).or_default() += 1;
    }
    assert_eq!(by.len(), 5, "every core has cases: {by:?}");
    assert!(list.len() >= 250, "golden cases");
}
