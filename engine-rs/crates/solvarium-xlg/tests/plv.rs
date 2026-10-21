//! Golden test: the PLV book cores (`plv_kp`, `plv_lay_log`, `plv_tally`, `plv_cross`, `plv_dash`) equal
//! `app/src/analysis/xlg/{plvKp,plvLayLog,plvTally,plvCross,plvDash}.js` on every case of `golden/xlg-plv.json` (regenerate with
//! `node app/scripts/gen-engine-golden.mjs`).
#![allow(
    clippy::expect_used,
    clippy::panic,
    reason = "golden test helpers fail the test"
)]

use std::path::PathBuf;

use serde_json::{Value, json};
use solvarium_xlg::{
    plv_cross as pc, plv_dash as pd, plv_kp as pk, plv_lay_log as pl, plv_tally as pt,
};

fn golden() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../golden/xlg-plv.json");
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
    let opt = |x: Option<Value>| x.unwrap_or(Value::Null);
    match f {
        "plvBook" => out(pk::plv_book(v(0)), id),
        "jointsOf" => n(pk::joints_of(num(a(0)), num(a(1)))),
        "labelOf" => out(pk::label_of(v(0)), opt),
        "kpRows" => out(pk::kp_rows(v(0), v(1)), id),
        "setKp" => out(pk::set_kp(v(0), a(1), v(2)), id),
        "layDays" => n(pk::lay_days(num(a(0)), num(a(1)), num(a(2)))),
        "rollingRate" => out(pk::rolling_rate(v(0), a(1), a(2)), id),
        "layForecast" => out(pk::lay_forecast(v(0)), id),
        "scenarios" => out(pk::scenarios(v(0)), id),
        "startGates" => out(pk::start_gates(v(0), a(1)), id),
        "arTicks" => out(pk::ar_ticks(v(0), v(1), v(2)), id),
        "kpStrip" => out(pk::kp_strip(v(0)), id),
        "layLog" => out(pl::lay_log(v(0)), id),
        "closeOut" => out(pl::close_out(v(0)), id),
        "repairList" => out(pl::repair_list(v(0), a(1), a(2)), id),
        "dayRate" => out(pl::day_rate(v(0)), id),
        "postShift" => out(pl::post_shift(v(0), a(1)), id),
        "lineQty" => out(pl::line_qty(v(0), a(1)), opt),
        "tallyRows" => out(pt::tally_rows(v(0), a(1)), id),
        "heatSearch" => out(pt::heat_search(v(0), a(1)), id),
        "cargo" => out(pt::cargo(v(0)), id),
        "pipeOnBoard" => out(pt::pipe_on_board(v(0)), id),
        "mom" => out(pt::mom(v(0)), id),
        "crossingRegister" => out(pc::crossing_register(v(0)), id),
        "arLog" => out(pc::ar_log(v(0), a(1)), id),
        "headBox" => out(pc::head_box(v(0), a(1)), id),
        "handover" => out(pc::handover(v(0)), id),
        "kmWeights" => out(pd::km_weights(v(0)), id),
        "progressAt" => out(pd::progress_at(v(0), a(1)), id),
        "sCurve" => out(pd::s_curve(v(0)), id),
        "forecastHistory" => out(pd::forecast_history(v(0)), id),
        "vesselTimePlv" => out(pd::vessel_time_plv(v(0)), id),
        "plvTiles" => out(pd::plv_tiles(v(0)), id),
        "signOff" => out(pd::sign_off(v(0), a(1)), id),
        _ => panic!("no Rust entry for {f}"),
    }
}

#[test]
fn plv_equals_js() {
    let g = golden();
    let cases = g["cases"].as_array().expect("cases");
    let mut bad = Vec::new();
    for c in cases {
        let f = c["fn"].as_str().expect("fn");
        let got = call(f, c["args"].as_array().expect("args"));
        if !same(&got, &c["output"]) {
            let (g, w) = (got.to_string(), c["output"].to_string());
            bad.push(format!(
                "{} ({f}):
  rust {}
  js   {}",
                c["label"],
                &g[..g.len().min(600)],
                &w[..w.len().min(600)]
            ));
        }
    }
    assert!(
        bad.is_empty(),
        "{} of {} cases differ:
{}",
        bad.len(),
        cases.len(),
        bad.join(
            "
"
        )
    );
    assert_eq!(cases.len(), 891);
}
