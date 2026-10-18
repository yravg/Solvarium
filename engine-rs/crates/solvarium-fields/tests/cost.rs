//! Golden tests: `spider_cost_rows` and the cost formula evaluator must equal `spiderCostRows` / `parseFormula` / `evaluate` (JS) exactly.
//! Regenerate with `node app/scripts/gen-engine-golden.mjs`.
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

mod common;

use std::collections::BTreeMap;

use common::{assert_same, golden};
use serde_json::{Value, json};
use solvarium_fields::cost::spider_cost_rows;
use solvarium_fields::formula::{Component, evaluate, parse_formula};

#[test]
fn cost_rows_equal_js() {
    let g = golden("fields-cost.json");
    let cases = g["cases"].as_array().expect("cases");
    assert!(cases.len() >= 60);
    for c in cases {
        let label = c["label"].as_str().unwrap_or("?");
        let rows =
            spider_cost_rows(&c["input"]).unwrap_or_else(|e| panic!("{label}: refused: {e}"));
        let got = rows.map_or(Value::Null, |rows| {
            Value::Array(
                rows.iter()
                    .map(|r| json!({ "plan": r.plan, "fact": r.fact, "total": r.total, "comps": r.comps.iter().map(|(k, v)| json!([k, v])).collect::<Vec<_>>() }))
                    .collect(),
            )
        });
        assert_same(&got, &c["output"], label);
    }
}

#[test]
fn formulas_equal_js() {
    let g = golden("fields-cost.json");
    let comps: Vec<Component> = [
        ("A", "Labour"),
        ("B", "Plant hire"),
        ("7", "Seven"),
        ("D", "a"),
    ]
    .iter()
    .map(|(c, n)| Component {
        id: (*c).into(),
        code: (*c).into(),
        name: (*n).into(),
    })
    .collect();
    let totals: BTreeMap<&str, f64> = [("A", 100.0), ("B", 2.5), ("7", 0.0), ("D", -4.0)]
        .into_iter()
        .collect();
    let uf: BTreeMap<String, f64> = [("Rate".to_owned(), 1.5), (" Mixed Case ".to_owned(), 2.0)]
        .into_iter()
        .collect();
    let total_of = |id: &str| totals.get(id).copied().unwrap_or(f64::NAN);
    for f in g["formulas"].as_array().expect("formulas") {
        let src = f["src"].as_str().expect("src");
        let parse = match parse_formula(src).expect("not refused") {
            Ok(_) => json!({ "ok": true }),
            Err(e) => json!({ "ok": false, "error": e.error, "pos": e.pos }),
        };
        assert_same(&parse, &f["parse"], &format!("parse {src:?}"));
        let ev = match evaluate(src, &comps, &total_of, &uf).expect("not refused") {
            Ok(v) => json!({ "ok": true, "value": v }),
            Err(e) => json!({ "ok": false, "error": e }),
        };
        assert_same(&ev, &f["eval"], &format!("evaluate {src:?}"));
    }
}

#[test]
fn refusals() {
    let deep = format!("{}1{}", "(".repeat(600), ")".repeat(600));
    assert!(
        parse_formula(&deep).is_err(),
        "a formula past the token cap is left to JS"
    );
    let t = json!({ "tables": { "costs": [{ "Code": "L" }], "assigns": "not rows" }, "acts": [] });
    assert!(spider_cost_rows(&t).is_err());
    let inf = json!({ "tables": { "costs": [{ "Code": "L" }], "activitiesCosts": [{ "OperCode": "A", "CostCode": "L", "Hour": 1e308 }] }, "acts": [{ "code": "A", "hours": 1e308 }] });
    assert!(
        spider_cost_rows(&inf).is_err(),
        "an infinite cost is refused, JSON cannot carry it"
    );
}
