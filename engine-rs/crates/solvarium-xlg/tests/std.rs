//! Golden test: the report standard cores (RS-XLG.19) equal the JS on every case of `golden/xlg-std.json`
//! (regenerate with `node app/scripts/gen-engine-golden.mjs`).
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::path::PathBuf;

use serde_json::Value;
use solvarium_xlg::std_core::call;

fn golden() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../golden/xlg-std.json");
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
fn every_report_standard_function_equals_the_js() {
    let g = golden();
    let mut fails = vec![];
    let mut n = 0;
    for (name, list) in g.as_object().expect("functions") {
        for c in list.as_array().expect("cases") {
            n += 1;
            let label = format!("{name}/{}", c["name"].as_str().unwrap_or("?"));
            match (call(name, &c["input"]), c.get("error")) {
                (Ok(got), None) => fails.extend(diff(&got, &c["out"], &label)),
                (Err(e), Some(want)) if Some(e.as_str()) == want.as_str() => {}
                (got, want) => fails.push(format!("{label}: got {got:?}, want error {want:?}")),
            }
        }
    }
    assert!(
        fails.is_empty(),
        "{} of {n} cases differ:\n{}",
        fails.len(),
        fails.join("\n")
    );
    assert!(n >= 249, "{n} cases");
}

#[test]
fn an_unknown_function_is_refused() {
    assert_eq!(
        call("nope", &Value::Null),
        Err("unknown function nope".into())
    );
}
