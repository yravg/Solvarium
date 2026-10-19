//! Golden test: `tracks` equals `app/src/analysis/xlg/tracks.js` (`utmToLatLon`, `vesselTracks`) on every case of
//! `golden/xlg-tracks.json` (regenerate with `node app/scripts/gen-engine-golden.mjs`).
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::path::PathBuf;

use serde_json::Value;
use solvarium_xlg::tracks::{Input, utm_to_lat_lon, vessel_tracks};

fn golden() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../golden/xlg-tracks.json");
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| {
        panic!(
            "{}: {e} (run node app/scripts/gen-engine-golden.mjs)",
            path.display()
        )
    });
    serde_json::from_str(&text).expect("golden JSON")
}

/// JSON equality with numbers compared as f64 (JSON.stringify writes 0.0 as 0 and -0 as 0)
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

#[test]
fn utm_equals_js() {
    let g = golden();
    let cases = g["utm"].as_array().expect("utm");
    for c in cases {
        let i = &c["input"];
        let f = |k: &str| i[k].as_f64().expect("number");
        let got = utm_to_lat_lon(
            f("e"),
            f("n"),
            f("zone"),
            i["south"].as_bool().expect("south"),
        )
        .expect("utm");
        let got = serde_json::to_value(got).expect("json");
        assert!(
            same(&got, &c["output"]),
            "utm {i}: {got} != {}",
            c["output"]
        );
    }
    assert_eq!(cases.len(), 9);
}

#[test]
fn vessel_tracks_equals_js() {
    let g = golden();
    let cases = g["cases"].as_array().expect("cases");
    for c in cases {
        let input: Input = serde_json::from_value(c["input"].clone())
            .unwrap_or_else(|e| panic!("case {}: input {e}", c["label"]));
        let got = match vessel_tracks(&input) {
            Ok(out) => serde_json::to_value(out).expect("json"),
            Err(e) => serde_json::json!({ "error": e.to_string() }),
        };
        assert!(
            same(&got, &c["output"]),
            "case {}:\n got {got}\nwant {}",
            c["label"],
            c["output"]
        );
    }
    assert_eq!(cases.len(), 43);
}
