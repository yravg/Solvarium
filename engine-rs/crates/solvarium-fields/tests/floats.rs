//! Golden tests: `floats::run` must equal `spiderFloatSet`, `spiderSummary`, `wbsSummaries` and `spiderExportFields`
//! (app/src/analysis/parity/spiderFloats.js) exactly. Regenerate the file with `node app/scripts/gen-engine-golden.mjs`.
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::path::PathBuf;

use serde_json::Value;
use solvarium_fields::calendar::FloatCal;
use solvarium_fields::floats::run;

fn golden() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../golden/fields-floats.json");
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| {
        panic!(
            "{}: {e} (run node app/scripts/gen-engine-golden.mjs)",
            path.display()
        )
    });
    serde_json::from_str(&text).expect("golden JSON")
}

/// Equal as JSON values, numbers compared as f64 (JS writes 1 where serde writes 1.0); the first difference as a path.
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
            if x.len() != y.len() || x.keys().any(|k| !y.contains_key(k)) {
                return Some(format!(
                    "{path}: keys {:?} != {:?}",
                    x.keys().collect::<Vec<_>>(),
                    y.keys().collect::<Vec<_>>()
                ));
            }
            x.iter()
                .find_map(|(k, v)| diff(v, &y[k], &format!("{path}.{k}")))
        }
        _ => (a != b).then(|| format!("{path}: {a} != {b}")),
    }
}

/// The case's calendars, as `engineApi.js` adds them to the WASM store.
fn store(input: &Value) -> Vec<FloatCal> {
    let nums = |v: &Value| {
        v.as_array()
            .map(|a| a.iter().filter_map(Value::as_f64).collect())
            .unwrap_or_default()
    };
    input["calendars"]
        .as_array()
        .map(|cs| {
            cs.iter()
                .map(|c| {
                    FloatCal::new(
                        nums(&c["starts"]),
                        nums(&c["ends"]),
                        c["unit"].as_f64().unwrap_or(0.0),
                    )
                    .expect("calendar")
                })
                .collect()
        })
        .unwrap_or_default()
}

#[test]
fn every_case_equals_js() {
    let g = golden();
    let cases = g["cases"].as_array().expect("cases");
    assert!(cases.len() > 150, "golden cases: {}", cases.len());
    for c in cases {
        let label = c["label"].as_str().unwrap_or("?");
        let out = run(&c["input"]["request"].to_string(), &store(&c["input"]))
            .unwrap_or_else(|e| panic!("{label}: {e}"));
        let got: Value = serde_json::from_str(&out).expect("output JSON");
        if let Some(d) = diff(&got, &c["out"], "") {
            panic!("{label}: {d}");
        }
    }
}

#[test]
fn bad_input_is_an_error_not_a_panic() {
    for bad in [
        "",
        "{}",
        r#"{"op":"nope"}"#,
        r#"{"op":"set","net":{},"base":{}}"#,
        r#"{"op":"export","rows":[{"tfH":"x"}]}"#,
    ] {
        assert!(run(bad, &[]).is_err(), "{bad}");
    }
    let g = golden();
    let cals = store(&g["cases"][0]["input"]);
    let c = &g["cases"][0]["input"]["request"];
    let mut v = c.clone();
    v["net"]["tasks"][0]["cal"] = Value::from(99);
    assert!(run(&v.to_string(), &cals).is_err(), "calendar out of range");
    let mut v = c.clone();
    v["base"]["EF"][0] = Value::Null;
    assert!(
        run(&v.to_string(), &cals).is_err(),
        "an early start without an early finish"
    );
    let mut v = c.clone();
    v["net"]["cals"][0]["cal"] = Value::from(cals.len());
    assert!(
        run(&v.to_string(), &cals).is_err(),
        "a calendar not in the store"
    );
    assert!(
        FloatCal::new(Vec::new(), Vec::new(), 60_000.0).is_err(),
        "a calendar without segments"
    );
    assert!(
        FloatCal::new(vec![0.0], vec![1.0], 0.0).is_err(),
        "a calendar without a unit"
    );
}
