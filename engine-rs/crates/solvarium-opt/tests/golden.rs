//! Golden tests: `compute_costs`, `score_of` and `drag_table` must equal the JS engine's `computeCosts`, `scoreOf` and
//! `computeDragTable` exactly. Regenerate the file with `node app/scripts/gen-engine-golden.mjs`.
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::path::PathBuf;

use serde_json::{Value, json};
use solvarium_airl::{Rule, airl, make_order};
use solvarium_cpm::{Project, solve_cpm};
use solvarium_opt::{
    Costing, DragMode, Objective, OptError, compute_costs, drag_table, from_json, score_of,
};

fn golden() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../golden/opt.json");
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

/// Equal as JSON, numbers by value (the golden file writes 100 where Rust has 100.0).
fn same(got: &Value, want: &Value) -> bool {
    match (got, want) {
        (Value::Number(a), Value::Number(b)) => a.as_f64() == b.as_f64(),
        (Value::Array(a), Value::Array(b)) => {
            a.len() == b.len() && a.iter().zip(b).all(|(x, y)| same(x, y))
        }
        (Value::Object(a), Value::Object(b)) => {
            a.len() == b.len() && a.iter().all(|(k, x)| b.get(k).is_some_and(|y| same(x, y)))
        }
        _ => got == want,
    }
}

fn costs_out(p: &Project, c: &Costing, mk: i64, wd: i64, usage: &[Vec<i16>]) -> Value {
    let k = compute_costs(p, c, mk, wd, usage).expect("default calendar");
    json!({
        "timeCost": k.time_cost, "idleCost": k.idle_cost, "penalty": k.penalty, "total": k.total, "lateWd": k.late_wd,
        "idleByRes": k.idle_by_res.iter().map(|r| json!([r.peak, r.idle_unit_days, r.cost])).collect::<Vec<_>>(),
        "scoreTime": score_of(mk, &k, Objective::Time), "scoreCost": score_of(mk, &k, Objective::Cost),
    })
}

fn drag_out(p: &Project, c: &Costing, mode: DragMode, order: Option<&[usize]>) -> Value {
    match drag_table(p, c.day_cost, mode, order) {
        Err(OptError::Unsupported(why)) => json!({"refused": why}),
        Err(e) => json!({"error": e.to_string()}),
        Ok(rows) => json!(
            rows.iter()
                .map(|r| json!([
                    p.activities[r.act].id,
                    r.dur,
                    r.with_dur,
                    r.without_dur,
                    r.with_wd,
                    r.without_wd,
                    r.drag,
                    r.drag_wd,
                    r.drag_cost,
                    r.critical,
                    r.float
                ]))
                .collect::<Vec<_>>()
        ),
    }
}

#[test]
fn every_golden_case_matches_js() {
    let g = golden();
    let cases = g["cases"].as_array().expect("cases");
    assert!(cases.len() >= 45, "golden has {} cases", cases.len());
    let (mut costs, mut rows, mut refused) = (0, 0, 0);
    for c in cases {
        let label = c["label"].as_str().expect("label");
        let (p, k) = from_json(&c["input"]).expect("plain project");
        let order = c.get("order").map(|o| indices(&p, o));

        let cpm = solve_cpm(&p);
        let airl_res = order
            .clone()
            .map_or_else(|| make_order(&p, Rule::Lst, 1), Ok)
            .map_err(Into::into)
            .and_then(|o| airl(&p, &o));
        for (mode, got) in [
            (
                "cpm",
                cpm.map(|r| costs_out(&p, &k, r.makespan, r.makespan_wd, &r.usage))
                    .map_err(|e| e.to_string()),
            ),
            (
                "airl",
                airl_res
                    .map(|r| costs_out(&p, &k, r.makespan, r.makespan_wd, &r.usage))
                    .map_err(|e| e.to_string()),
            ),
        ] {
            let want = &c["costs"][mode];
            match got {
                Ok(got) => {
                    assert!(
                        same(&got, want),
                        "{label}: costs {mode}\n got  {got}\n want {want}"
                    );
                    costs += 1;
                }
                Err(e) => assert!(
                    want.is_null(),
                    "{label}: costs {mode}: Rust failed ({e}), JS did not"
                ),
            }
        }

        for (mode, m) in [("cpm", DragMode::Cpm), ("airl", DragMode::Airl)] {
            let want = &c["drag"][mode];
            let got = drag_out(&p, &k, m, order.as_deref());
            if let Some(e) = want.get("error") {
                assert_eq!(&got["error"], e, "{label}: drag {mode} error");
            } else if !want["refuse"].is_null() {
                assert!(
                    got.get("refused").is_some(),
                    "{label}: drag {mode} must be refused, got {got}"
                );
                assert!(want["rows"].as_array().is_some_and(Vec::is_empty));
                refused += 1;
            } else {
                assert!(
                    same(&got, &want["rows"]),
                    "{label}: drag {mode}\n got  {got}\n want {}",
                    want["rows"]
                );
                let base = want["base"].as_array().expect("base");
                for r in got.as_array().expect("rows") {
                    assert!(
                        same(&r[2], &base[0]) && same(&r[4], &base[1]),
                        "{label}: drag {mode} base"
                    );
                }
                rows += got.as_array().map_or(0, Vec::len);
            }
        }
    }
    assert!(
        costs >= 85 && rows >= 1500 && refused >= 3,
        "{costs} costs, {rows} rows, {refused} refused"
    );
}

#[test]
fn drag_invariants() {
    let g = golden();
    let drags = |label: &str| {
        let (p, k) = from_json(&case(&g, label)["input"]).expect("plain");
        let rows = drag_table(&p, k.day_cost, DragMode::Cpm, None).expect("drag");
        rows.iter()
            .map(|r| (p.activities[r.act].id.clone(), r.drag, r.dur, r.with_dur))
            .collect::<Vec<_>>()
    };
    let d = drags("dragFig1");
    let by = |id: &str| d.iter().find(|r| r.0 == id).map(|r| r.1);
    assert_eq!(
        (by("A"), by("B"), by("C"), by("D")),
        (Some(3), Some(3), Some(2), Some(0))
    );
    assert_eq!(d[0].3, 10);
    let d = drags("dragReverse");
    assert_eq!(d.iter().find(|r| r.0 == "B").map(|r| r.1), Some(-5));
    assert_eq!(d[0].3, 15);
    let d = drags("dragCalendar");
    let l = d.iter().find(|r| r.0 == "L").expect("L");
    assert!(l.1 == 3 && l.2 == 2 && l.3 == 7, "calendar drag {l:?}");
}

#[test]
fn locale_compare_matches_js() {
    let g = golden();
    let pairs = g["localeCompare"].as_array().expect("pairs");
    assert!(pairs.len() >= 300);
    // drag rows tie on drag 0 here, so their order is the id order
    for pr in pairs {
        let (a, b) = (pr[0].as_str().expect("a"), pr[1].as_str().expect("b"));
        let want = pr[2].as_i64().expect("sign");
        if a == b || a.is_empty() || b.is_empty() {
            continue; // ids are unique and non-empty
        }
        let p = json!({
            "horizon": 3, "defaultCal": "c",
            "calendars": [{"id": "c", "name": "c", "week": [1, 1, 1, 1, 1, 1, 1], "day0": 0, "horizon": 3}],
            "activities": [{"id": "M", "dur": 2, "preds": []}, {"id": a, "dur": 1, "preds": []}, {"id": b, "dur": 1, "preds": []}],
        });
        let (p, _) = from_json(&p).expect("plain");
        let rows = drag_table(&p, 0.0, DragMode::Cpm, None).expect("drag");
        let first = &p.activities[rows[1].act].id;
        assert_eq!(first == a, want < 0, "{a:?} vs {b:?}: JS {want}");
    }
}

#[test]
fn unsupported_input_is_refused() {
    let base = case(&golden(), "dragFig1")["input"].clone();
    let mut bad = Vec::new();
    for (k, v) in [
        ("dayCost", json!("100")),
        ("penaltyPerDay", json!(true)),
        ("deadlineWd", json!("5")),
        ("deadlineWd", json!(false)),
        ("dataDate", json!(3)),
    ] {
        let mut p = base.clone();
        p[k] = v;
        bad.push(p);
    }
    let mut p = base.clone();
    p["activities"][1]["cstr"] = json!({"type": "SNET", "day": 4});
    bad.push(p);
    let mut p = base.clone();
    p["resources"] = json!([{"id": "R", "cap": 2, "rate": "high"}]);
    bad.push(p);
    for p in bad {
        let e = from_json(&p).expect_err("refused");
        assert!(e.to_string().contains("JS engine"), "{e}");
    }
    // the JS falsy money values are 0
    let mut p = base.clone();
    p["dayCost"] = json!("");
    p["penaltyPerDay"] = json!(false);
    let (_, k) = from_json(&p).expect("plain");
    assert_eq!(
        (k.day_cost, k.penalty_per_day, k.deadline_wd),
        (0.0, 0.0, None)
    );
}
