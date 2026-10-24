//! Golden: `keys` equals the JS sample rule `RULES.workFirst` on j30, j120 and the construction demo.
//! Regenerate: node app/scripts/gen-engine-golden.mjs
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]
use serde_json::Value;
use solvarium_rule_priority::{Row, keys};

fn golden() -> Value {
    let p = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../golden/rule-priority.json");
    let t = std::fs::read_to_string(&p).unwrap_or_else(|e| panic!("{}: {e}", p.display()));
    serde_json::from_str(&t).expect("golden JSON")
}

fn num(v: &Value, k: &str) -> f64 {
    v[k].as_f64()
        .unwrap_or_else(|| panic!("{k} is not a number"))
}

#[test]
fn equals_js() {
    let g = golden();
    let cases = g["cases"].as_array().expect("cases");
    assert_eq!(cases.len(), 3);
    for c in cases {
        let rows: Vec<Row> = c["input"]["rows"]
            .as_array()
            .expect("rows")
            .iter()
            .map(|r| Row {
                dur: num(r, "dur"),
                es: num(r, "es"),
                ls: num(r, "ls"),
                units: num(r, "units"),
            })
            .collect();
        let want: Vec<f64> = c["output"]["keys"]
            .as_array()
            .expect("keys")
            .iter()
            .map(|k| k.as_f64().expect("key"))
            .collect();
        let got = keys(&rows);
        assert_eq!(got.len(), want.len(), "case {}", c["label"]);
        // JSON writes -0 as 0; -0.0 == 0.0 in f64, every other key compares exactly
        for (i, (a, b)) in got.iter().zip(&want).enumerate() {
            assert!(a == b, "case {} activity {i}: {a} != {b}", c["label"]);
        }
    }
}
