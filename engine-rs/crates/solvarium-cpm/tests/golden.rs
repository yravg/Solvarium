//! Golden tests: `solve_cpm` must equal the JS engine's `solveCPM` exactly.
//! Regenerate the file with `node app/scripts/gen-engine-golden.mjs`.
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::path::PathBuf;

use serde_json::{Value, json};
use solvarium_cpm::{CpmError, Project, solve_cpm};

fn golden() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../golden/cpm.json");
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| {
        panic!(
            "{}: {e} (run node app/scripts/gen-engine-golden.mjs)",
            path.display()
        )
    });
    serde_json::from_str(&text).expect("golden JSON")
}

fn case(label: &str) -> Value {
    golden()["cases"]
        .as_array()
        .expect("cases")
        .iter()
        .find(|c| c["label"] == label)
        .unwrap_or_else(|| panic!("no golden case {label}"))
        .clone()
}

/// The Rust result in the golden file's shape.
fn rust_out(input: &Value) -> Value {
    let p = Project::from_json(input).expect("plain project");
    match solve_cpm(&p) {
        Err(CpmError::Cycle(cycle)) => json!({
            "ok": false,
            "error": CpmError::Cycle(cycle.clone()).to_string(),
            "cycle": cycle,
        }),
        Err(e) => panic!("{e}"),
        Ok(r) => {
            let id = |i: &usize| p.activities[*i].id.clone();
            json!({
                "ok": true,
                "order": r.order.iter().map(id).collect::<Vec<_>>(),
                "ES": r.es, "EF": r.ef, "S": r.s, "F": r.f, "LS": r.ls, "LF": r.lf, "TF": r.tf,
                "RS": r.rs, "REM": r.rem,
                "critical": (0..p.activities.len()).filter(|&i| r.critical[i]).map(|i| id(&i)).collect::<Vec<_>>(),
                "makespan": r.makespan, "makespanWd": r.makespan_wd,
                "usage": r.usage,
                "overloads": r.overloads.iter().map(|o| json!({"res": o.res, "from": o.from, "to": o.to, "peak": o.peak})).collect::<Vec<_>>(),
            })
        }
    }
}

#[test]
fn every_golden_case_matches_js() {
    let g = golden();
    let cases = g["cases"].as_array().expect("cases");
    assert!(cases.len() >= 60, "golden has {} cases", cases.len());
    for c in cases {
        let label = c["label"].as_str().expect("label");
        let got = rust_out(&c["input"]);
        let want = &c["out"];
        for (k, w) in want.as_object().expect("out") {
            assert_eq!(&got[k], w, "{label}: field {k}");
        }
        assert_eq!(
            got.as_object().map(|o| o.len()),
            want.as_object().map(|o| o.len()),
            "{label}: field set"
        );
    }
}

#[test]
fn j30_cpm_makespan_is_38() {
    let c = case("j30");
    let r = solve_cpm(&Project::from_json(&c["input"]).expect("j30")).expect("acyclic");
    assert_eq!(r.makespan, 38);
}

#[test]
fn cycle_message_is_the_js_text() {
    let c = case("cycle/A-B-C");
    let e = solve_cpm(&Project::from_json(&c["input"]).expect("fig1")).expect_err("cycle");
    assert_eq!(e.to_string(), "Precedence cycle detected: B -> C -> A -> B");
}

#[test]
fn non_plain_input_is_refused() {
    let base = case("dragFig1")["input"].clone();
    let with = |path: &str, v: Value| {
        let mut p = base.clone();
        if path == "dataDate" {
            p["dataDate"] = v;
        } else {
            p["activities"][1][path] = v;
        }
        p
    };
    for p in [
        with("dataDate", json!(3)),
        with("status", json!("Active")),
        with("cstr", json!({"type": "SNET", "day": 4})),
        with("cstr2", json!({"type": "ALAP"})),
        with("kind", json!("LOE")),
        with("intr", json!({"continuous": true})),
        with("dur", json!(2.5)),
    ] {
        let e = Project::from_json(&p).expect_err("not plain");
        assert!(matches!(e, CpmError::Unsupported(_)), "{e}");
        assert!(e.to_string().contains("JS engine"), "{e}");
    }
    // the plain spellings of the same fields are accepted
    for p in [
        with("dataDate", json!(0)),
        with("status", json!("NotStart")),
        with("cstr", json!({"type": null})),
        with("intr", json!({"split": true})),
    ] {
        Project::from_json(&p).expect("plain");
    }
}
