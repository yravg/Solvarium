//! Golden test: the HLV book cores (`field_time`, `field_issue`, `hlv_gantt`, `hlv_lifts`, `hlv_hookup`, `hlv_simops`, `hlv_dash`)
//! equal `app/src/analysis/xlg/{fieldTime,fieldIssue,hlvGantt,hlvLifts,hlvHookup,hlvSimops,hlvDash}.js` on every case of
//! `golden/xlg-hlv.json` (regenerate with `node app/scripts/gen-engine-golden.mjs`).
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::path::PathBuf;

use serde_json::{Value, json};
use solvarium_xlg::{
    field_issue as fi, field_time as ft, hlv_dash as hd, hlv_gantt as hg, hlv_hookup as hh,
    hlv_lifts as hl, hlv_simops as hs,
};

fn golden() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../golden/xlg-hlv.json");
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

fn num(v: Option<&Value>) -> f64 {
    v.and_then(Value::as_f64).unwrap_or(f64::NAN)
}

fn n(x: f64) -> Value {
    serde_json::Number::from_f64(x).map_or(Value::Null, Value::Number)
}

fn out<T, E: std::fmt::Display>(r: Result<T, E>, f: impl FnOnce(T) -> Value) -> Value {
    r.map_or_else(|e| json!({ "error": e.to_string() }), f)
}

fn call(f: &str, args: &[Value]) -> Value {
    let a = |i: usize| args.get(i);
    let v = |i: usize| args.get(i).unwrap_or(&Value::Null);
    let id = |x: Value| x;
    match f {
        "toMin" => out(ft::to_min(a(0)), n),
        "isoOf" => json!(ft::iso_of(num(a(0)))),
        "fmtDay" => json!(ft::fmt_day(num(a(0)))),
        "fmt" => json!(ft::fmt(num(a(0)))),
        "weekday" => n(ft::weekday(num(a(0)))),
        "round" => out(ft::round(num(a(0)), a(1)), n),
        "fixed" => out(ft::fixed(num(a(0)), a(1)), |s| json!(s)),
        "issueDay" => n(fi::issue_day(num(a(0)))),
        "fileName" => json!(fi::file_name(v(0))),
        "parseFileName" => fi::parse_file_name(a(0)),
        "sheetName" => json!(fi::sheet_name(a(0), num(a(1)))),
        "parseSheetName" => fi::parse_sheet_name(a(0)),
        "checkIssue" => fi::check_issue(v(0)),
        "canon" => json!(fi::canon(a(0))),
        "contentHash" => json!(fi::content_hash(a(0))),
        "diffIssues" => out(fi::diff_issues(v(0), v(1)), id),
        "changeLog" => out(fi::change_log(v(0)), id),
        "reissue" => out(fi::reissue(v(0)), id),
        "alignCutoff" => out(hg::align_cutoff(v(0)), id),
        "timescale" => out(hg::timescale(v(0)), id),
        "hoursOf" => hg::hours_of(a(0)),
        "pairLegacyRows" => out(hg::pair_legacy_rows(a(0)), id),
        "closePeriod" => out(hg::close_period(v(0)), id),
        "moveWithLock" => out(hg::move_with_lock(v(0)), id),
        "splitText" => hg::split_text(a(0)),
        "textOf" => json!(hg::text_of(v(0), a(1))),
        "transitHours" => out(hg::transit_hours(a(0), a(1)), n),
        "isInterface" => json!(hg::is_interface(v(0), a(1))),
        "printPlan" => out(hg::print_plan(v(0)), id),
        "liftRow" => out(hl::lift_row(v(0)), id),
        "liftRegister" => out(hl::lift_register(v(0)), id),
        "closePile" => hl::close_pile(v(0)),
        "pileSteps" => out(hl::pile_steps(a(0), a(1)), id),
        "liftKpis" => out(hl::lift_kpis(v(0)), id),
        "counts" => out(hh::counts(v(0)), id),
        "tick" => out(hh::tick(v(0), v(1), a(2)), id),
        "delays" => out(hh::delays(v(0), a(1)), id),
        "stepPlan" => out(hh::step_plan(v(0), a(1), a(2)), id),
        "rollup" => out(hh::rollup(v(0), v(1)), id),
        "importRemainingWorks" => out(hh::import_remaining_works(v(0)), id),
        "shiftHours" => out(hs::shift_hours(v(0)), id),
        "moveCut" => out(hs::move_cut(v(0), a(1), a(2), a(3)), id),
        "checkMain" => out(hs::check_main(v(0)), id),
        "releaseBarge" => out(hs::release_barge(v(0)), id),
        "transit" => out(hs::transit(v(0)), id),
        "bargeScenario" => out(hs::barge_scenario(v(0)), id),
        "vesselPool" => out(hs::vessel_pool(v(0)), id),
        "fuelPlan" => out(hs::fuel_plan(v(0)), id),
        "vesselTime" => out(hd::vessel_time(v(0)), id),
        "wbsRows" => out(hd::wbs_rows(v(0)), id),
        "weightedProgress" => out(hd::weighted_progress(v(0)), id),
        "hlvTiles" => out(hd::hlv_tiles(v(0)), id),
        _ => panic!("no Rust entry for {f}"),
    }
}

#[test]
fn hlv_equals_js() {
    let g = golden();
    let cases = g["cases"].as_array().expect("cases");
    let mut bad = Vec::new();
    for c in cases {
        let f = c["fn"].as_str().expect("fn");
        let got = call(f, c["args"].as_array().expect("args"));
        if !same(&got, &c["output"]) {
            let (g, w) = (got.to_string(), c["output"].to_string());
            bad.push(format!(
                "{} ({f}):\n  rust {}\n  js   {}",
                c["label"],
                &g[..g.len().min(600)],
                &w[..w.len().min(600)]
            ));
        }
    }
    assert!(
        bad.is_empty(),
        "{} of {} cases differ:\n{}",
        bad.len(),
        cases.len(),
        bad.join("\n")
    );
    assert_eq!(cases.len(), 1076);
}
