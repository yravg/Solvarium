//! Golden test: the Excel Gantt Studio cores equal the JS on every case of `golden/xlg.json`
//! (regenerate with `node app/scripts/gen-engine-golden.mjs`).
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::path::PathBuf;

use serde_json::Value;
use solvarium_xlg::sequence::platforms_from_json;
use solvarium_xlg::{eval_ntp, phase_of, platform_of, remap_names, sequence_check};

fn golden() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../golden/xlg.json");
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

fn cases(g: &Value, key: &str, run: fn(&Value) -> Result<Value, String>) -> usize {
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
fn labels_equal_the_js() {
    let g = golden();
    let platforms = platforms_from_json(&g["platforms"]);
    let labels = g["labels"].as_array().expect("labels");
    assert!(labels.len() >= 100, "golden labels");
    for l in labels {
        let label = l["label"].as_str().expect("label");
        assert_eq!(phase_of(label), l["phase"].as_str(), "phase of {label:?}");
        assert_eq!(
            platform_of(label, &platforms).as_deref(),
            l["platform"].as_str(),
            "platform of {label:?}"
        );
    }
}

#[test]
fn sequence_check_equals_the_js() {
    assert!(cases(&golden(), "sequence", sequence_check) >= 30);
}

#[test]
fn remap_names_equals_the_js() {
    assert!(cases(&golden(), "names", remap_names) >= 20);
}

#[test]
fn eval_ntp_equals_the_js() {
    assert!(cases(&golden(), "ntp", eval_ntp) >= 2);
}
