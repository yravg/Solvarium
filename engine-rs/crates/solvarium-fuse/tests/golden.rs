//! Golden test: the Fuse engine equals fuse.js (`evalMetric`, `evalFormula`, `passes`) on every case of `golden/fuse.json`
//! (regenerate with `node app/scripts/gen-engine-golden.mjs`).
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;

use serde_json::{Value, json};
use solvarium_fuse::{
    Env, Filter, Row, eval_formula, eval_metric, map_row, passes, rows_from_json,
};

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
        (Value::Array(x), Value::Array(y)) => {
            x.len() == y.len() && x.iter().zip(y).all(|(p, q)| same(p, q))
        }
        (Value::Object(x), Value::Object(y)) => {
            x.len() == y.len() && x.iter().all(|(k, p)| y.get(k).is_some_and(|q| same(p, q)))
        }
        _ => a == b,
    }
}

struct Set {
    rows: Vec<Row>,
    project: Row,
    vars: Row,
}

fn sets(g: &Value) -> BTreeMap<String, Set> {
    let obj = |v: &Value| map_row(v.as_object().expect("object")).expect("row");
    g["sets"]
        .as_array()
        .expect("sets")
        .iter()
        .map(|s| {
            let set = Set {
                rows: rows_from_json(&s["rows"]).expect("rows"),
                project: obj(&s["project"]),
                vars: obj(&s["vars"]),
            };
            (s["label"].as_str().expect("label").to_string(), set)
        })
        .collect()
}

#[test]
fn metrics_equal_the_js() {
    let g = golden("fuse.json");
    let sets = sets(&g);
    let cases = g["metrics"].as_array().expect("metrics");
    assert!(cases.len() >= 100, "golden metric cases");
    let mut bad = Vec::new();
    for c in cases {
        let s = &sets[c["set"].as_str().expect("set")];
        let got = eval_metric(&c["metric"], &s.rows, &s.project, &s.vars)
            .expect("metric")
            .to_json();
        if !same(&got, &c["out"]) {
            bad.push(format!("{}\n  rust {got}\n  js   {}", c["label"], c["out"]));
        }
    }
    assert!(
        bad.is_empty(),
        "{} of {} metric cases differ:\n{}",
        bad.len(),
        cases.len(),
        bad.join("\n")
    );
}

#[test]
fn formulas_equal_the_js() {
    let g = golden("fuse.json");
    let sets = sets(&g);
    let fe = &g["formulaEnv"];
    let s = &sets[fe["set"].as_str().expect("set")];
    let fields: BTreeSet<String> = s.rows[0].keys().cloned().collect();
    let cases = g["formulas"].as_array().expect("formulas");
    assert!(cases.len() >= 300, "golden formula cases");
    let mut bad = Vec::new();
    for c in cases {
        let row = c["row"]
            .as_u64()
            .map(|i| &s.rows[usize::try_from(i).expect("index")]);
        let env = Env {
            rows: &s.rows,
            row,
            fields: &fields,
            project: &s.project,
            vars: &s.vars,
            period_start: fe["periodStart"].as_f64(),
            period_finish: fe["periodFinish"].as_f64(),
        };
        let got = match eval_formula(c["formula"].as_str().expect("formula"), &env) {
            Ok(v) => json!({ "v": v.to_json() }),
            Err(e) => json!({ "error": e }),
        };
        if !same(&got, &c["out"]) {
            bad.push(format!("{}\n  rust {got}\n  js   {}", c["label"], c["out"]));
        }
    }
    assert!(
        bad.is_empty(),
        "{} of {} formula cases differ:\n{}",
        bad.len(),
        cases.len(),
        bad.join("\n")
    );
}

#[test]
fn filters_equal_the_js() {
    let g = golden("fuse.json");
    let sets = sets(&g);
    let s = &sets[g["formulaEnv"]["set"].as_str().expect("set")];
    let cases = g["filters"].as_array().expect("filters");
    assert!(cases.len() >= 5, "golden filter cases");
    for c in cases {
        let f = Filter::from_json(&c["filter"]).expect("filter");
        let got: Vec<Value> = s
            .rows
            .iter()
            .map(|r| Value::Bool(passes(r, f.as_ref(), &s.project, &s.vars)))
            .collect();
        assert_eq!(Value::Array(got), c["out"], "{}", c["label"]);
    }
}
