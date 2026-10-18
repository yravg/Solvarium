//! Golden tests: the DCF solvers, `period_flows`, `pow`, `activity_finance` and `eva_activities` must equal the JS functions exactly.
//! Regenerate with `node app/scripts/gen-engine-golden.mjs`.
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

mod common;

use common::{assert_same, golden};
use serde_json::{Value, json};
use solvarium_fields::eva::eva_activities;
use solvarium_fields::finance::{
    Discount, activity_finance, irr_solve, mirr_solve, payback_solve, period_flows, period_rate,
};
use solvarium_fields::js;

fn nums(v: &Value) -> Vec<f64> {
    v.as_array()
        .expect("numbers")
        .iter()
        .map(|x| x.as_f64().expect("number"))
        .collect()
}
fn opt(x: Option<f64>) -> Value {
    x.map_or(Value::Null, |v| json!(v))
}

#[test]
fn solvers_equal_js() {
    let g = golden("fields-finance.json");
    for c in g["irr"].as_array().expect("irr") {
        let d = Discount {
            simple: c["method"] == "simple",
            start: c["at"] == "start",
        };
        let r = irr_solve(&nums(&c["flows"]), d);
        let got = json!({ "status": r.status, "rate": opt(r.rate()), "roots": r.roots, "signChanges": r.sign_changes });
        assert_same(
            &got,
            &c["out"],
            &format!("irr {} {} {}", c["flows"], c["method"], c["at"]),
        );
    }
    for c in g["mirr"].as_array().expect("mirr") {
        let got = opt(mirr_solve(
            &nums(&c["flows"]),
            c["fin"].as_f64().unwrap_or(0.0),
            c["re"].as_f64().unwrap_or(0.0),
        ));
        assert_same(&got, &c["rate"], &format!("mirr {}", c["flows"]));
    }
    for c in g["payback"].as_array().expect("payback") {
        assert_same(
            &opt(payback_solve(&nums(&c["flows"]), c["which"] == "first")),
            &c["at"],
            &format!("payback {}", c["flows"]),
        );
    }
    for c in g["periodRates"].as_array().expect("periodRates") {
        let got = opt(period_rate(
            c["a"].as_f64().unwrap_or(0.0),
            c["period"].as_str(),
            c["method"] == "simple",
        ));
        assert_same(&got, &c["rate"], &format!("periodRate {c}"));
    }
    for c in g["periodFlows"].as_array().expect("periodFlows") {
        let items: Vec<(&str, f64)> = c["items"]
            .as_array()
            .expect("items")
            .iter()
            .map(|i| {
                (
                    i["date"].as_str().unwrap_or(""),
                    i["amount"].as_f64().unwrap_or(0.0),
                )
            })
            .collect();
        let from = c["from"]
            .as_str()
            .or_else(|| items.iter().map(|i| i.0).min())
            .unwrap_or("");
        let got = period_flows(&items, c["period"].as_str(), from).expect("dated");
        assert_same(
            &json!(got),
            &c["out"],
            &format!("periodFlows {} {}", c["period"], c["from"]),
        );
    }
    for p in g["pows"].as_array().expect("pows") {
        let v: Vec<f64> = p
            .as_array()
            .expect("pow")
            .iter()
            .map(|x| {
                x.as_f64()
                    .or_else(|| x.as_str()?.parse().ok())
                    .expect("number")
            })
            .collect();
        let got = js::pow(v[0], v[1]);
        assert!(
            got.to_bits() == v[2].to_bits()
                || (got.is_nan() && v[2].is_nan())
                || (got == 0.0 && v[2] == 0.0),
            "Math.pow({}, {})",
            v[0],
            v[1]
        );
    }
}

#[test]
fn activity_finance_equals_js() {
    let g = golden("fields-finance.json");
    for c in g["cases"].as_array().expect("cases") {
        let label = c["label"].as_str().unwrap_or("?");
        let got = activity_finance(&c["input"]).unwrap_or_else(|e| panic!("{label}: refused: {e}"));
        assert_same(&Value::Array(got), &c["output"], label);
    }
}

#[test]
fn eva_equals_js() {
    let g = golden("fields-eva.json");
    for c in g["cases"].as_array().expect("cases") {
        let label = c["label"].as_str().unwrap_or("?");
        let got = eva_activities(&c["input"]).unwrap_or_else(|e| panic!("{label}: refused: {e}"));
        assert_same(&Value::Array(got), &c["output"], label);
    }
}

#[test]
fn refusals() {
    let base = json!({ "rateBasis": "annual", "period": "week", "inv": { "rate": 1 }, "rec": { "rate": 1 }, "startIso": "2024-01-01", "ddIso": "2024-01-01",
        "acts": [["A", [{ "date": "2024-01-05", "amount": -1, "rec": false }]]] });
    assert!(
        activity_finance(&base).is_err(),
        "an annual rate with an unknown period throws in JS"
    );
    let mut bad = base.clone();
    bad["rateBasis"] = json!("period");
    bad["acts"][0][1][0]["date"] = json!("0024-01-05");
    assert!(
        activity_finance(&bad).is_err(),
        "a year Date.UTC would read as 19xx"
    );
    assert!(eva_activities(&json!({ "dd": 1, "hpd": 8, "acts": [{ "bac": "1" }] })).is_err());
}
