//! Golden tests: `make_order` and `airl` must equal the JS engine's `makeOrder` and `airl` exactly.
//! Regenerate the file with `node app/scripts/gen-engine-golden.mjs`.
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::path::PathBuf;

use serde_json::{Value, json};
use solvarium_airl::{AirlError, Rule, airl, make_order, project_from_json};
use solvarium_cpm::{Project, solve_cpm};

fn golden() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../golden/airl.json");
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| {
        panic!(
            "{}: {e} (run node app/scripts/gen-engine-golden.mjs)",
            path.display()
        )
    });
    serde_json::from_str(&text).expect("golden JSON")
}

fn case(g: &Value, label: &str) -> Value {
    g["cases"]
        .as_array()
        .expect("cases")
        .iter()
        .find(|c| c["label"] == label)
        .unwrap_or_else(|| panic!("no golden case {label}"))
        .clone()
}

/// The project of a case; `sortN` = n independent one-day activities (gen-engine-golden.mjs `sortProject`).
fn input(c: &Value) -> Value {
    let Some(n) = c["input"]["sortN"].as_u64() else {
        return c["input"].clone();
    };
    json!({
        "horizon": n + 2, "defaultCal": "c0", "resources": [],
        "calendars": [{"id": "c0", "name": "Cal", "week": [1, 1, 1, 1, 1, 1, 1], "day0": 0, "horizon": n + 2, "nonWorkDays": [], "workDays": []}],
        "activities": (0..n).map(|k| json!({"id": format!("X{k}"), "dur": 1, "preds": [], "req": {}})).collect::<Vec<_>>(),
    })
}

fn ids(p: &Project, order: &[usize]) -> Value {
    json!(
        order
            .iter()
            .map(|&i| p.activities[i].id.clone())
            .collect::<Vec<_>>()
    )
}

fn indices(p: &Project, ids: &Value) -> Vec<usize> {
    ids.as_array()
        .expect("id list")
        .iter()
        .map(|id| {
            p.activities
                .iter()
                .position(|a| a.id == id.as_str().expect("id"))
                .expect("known id")
        })
        .collect()
}

/// The Rust airl result in the golden file's shape.
fn airl_out(p: &Project, priority: &[usize]) -> Value {
    match airl(p, priority) {
        Err(AirlError::Grid { activity, message }) => {
            json!({"ok": false, "error": message, "activity": activity})
        }
        Err(AirlError::Cycle(c)) => {
            json!({"ok": false, "error": AirlError::Cycle(c.clone()).to_string(), "cycle": c})
        }
        Err(e @ AirlError::Deadlock) => json!({"ok": false, "error": e.to_string(), "cycle": null}),
        Err(e) => panic!("{e}"),
        Ok(r) => {
            assert_eq!(r.order, priority, "airl order is the priority");
            json!({
                "ok": true, "S": r.s, "F": r.f, "makespan": r.makespan, "makespanWd": r.makespan_wd,
                "usage": r.usage,
                "overloads": r.overloads.iter().map(|o| json!({"res": o.res, "from": o.from, "to": o.to, "peak": o.peak})).collect::<Vec<_>>(),
                "events": r.events.iter().map(|e| json!([p.activities[e.act].id, e.order_idx, e.prec_start, e.start, e.finish, e.delayed])).collect::<Vec<_>>(),
            })
        }
    }
}

fn assert_same(label: &str, got: &Value, want: &Value) {
    for (k, w) in want.as_object().expect("out") {
        assert_eq!(&got[k], w, "{label}: field {k}");
    }
    assert_eq!(
        got.as_object().map(|o| o.len()),
        want.as_object().map(|o| o.len()),
        "{label}: field set"
    );
}

#[test]
fn every_golden_case_matches_js() {
    let g = golden();
    let cases = g["cases"].as_array().expect("cases");
    assert!(cases.len() >= 50, "golden has {} cases", cases.len());
    let (mut orders, mut runs) = (0, 0);
    for c in cases {
        let label = c["label"].as_str().expect("label");
        let p = project_from_json(&input(c)).expect("plain project");
        for (name, want) in c["orders"].as_object().expect("orders") {
            let (rule, seed) = name.split_once(':').unwrap_or((name, "1"));
            let seed: u32 = seed.parse().expect("seed");
            let got = match make_order(&p, Rule::parse(rule), seed) {
                Ok(o) => ids(&p, &o),
                Err(e) => json!({"error": e.to_string()}),
            };
            assert_eq!(&got, want, "{label}: makeOrder {name}");
            orders += 1;
        }
        for run in c["runs"].as_array().expect("runs") {
            let pr = &run["priority"];
            let list = match pr.as_str() {
                Some(name) => &c["orders"][name],
                None => pr,
            };
            assert_same(
                &format!("{label} / {pr}"),
                &airl_out(&p, &indices(&p, list)),
                &run["out"],
            );
            runs += 1;
        }
    }
    assert!(orders >= 300 && runs >= 120, "{orders} orders, {runs} runs");
}

#[test]
fn j30_cpm_is_38_and_j12051_2_best_order_replays_to_227() {
    let g = golden();
    let p = project_from_json(&input(&case(&g, "j30"))).expect("j30");
    assert_eq!(solve_cpm(&p).expect("acyclic").makespan, 38);
    let c = case(&g, "j12051_2");
    let p = project_from_json(&input(&c)).expect("j12051_2");
    let best = &c["runs"][2]["priority"];
    assert!(best.is_array(), "third j12051_2 run is the stored order");
    assert_eq!(airl(&p, &indices(&p, best)).expect("fits").makespan, 227);
}

#[test]
fn non_plain_input_is_refused() {
    let base = input(&case(&golden(), "dragFig1"));
    let mut cases = Vec::new();
    for (path, v) in [
        ("status", json!("Active")),
        ("cstr", json!({"type": "SNET", "day": 4})),
        ("kind", json!("LOE")),
        ("intr", json!({"continuous": true})),
    ] {
        let mut p = base.clone();
        p["activities"][1][path] = v;
        cases.push(p);
    }
    let mut p = base.clone();
    p["dataDate"] = json!(2);
    cases.push(p);
    for opts in [
        json!({"ext": {"F69": {"options": {"mode": "allow"}}}}),
        json!({"spiderSource": {"schedmate": {"interruptions": {"mode": "restrict"}}}}),
    ] {
        let mut p = base.clone();
        p["activities"][1]["intr"] = json!({"split": true});
        for (k, v) in opts.as_object().expect("opts") {
            p[k] = v.clone();
        }
        cases.push(p);
    }
    for p in cases {
        let e = project_from_json(&p).expect_err("not plain");
        assert!(matches!(e, AirlError::Unsupported(_)), "{e}");
        assert!(e.to_string().contains("JS engine"), "{e}");
    }
    // split flag without the option, or the option off: placed whole, plain
    let mut p = base.clone();
    p["activities"][1]["intr"] = json!({"split": true});
    project_from_json(&p).expect("plain");
    p["ext"] = json!({"F69": {"options": {"mode": "off"}}});
    project_from_json(&p).expect("plain");
    // a priority index outside the project
    let p = project_from_json(&base).expect("plain");
    let e = airl(&p, &[0, 99]).expect_err("unknown index");
    assert!(matches!(e, AirlError::Unsupported(_)), "{e}");
}
