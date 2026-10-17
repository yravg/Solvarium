//! `solveCPM` in the browser: `solve_cpm(json)` takes the project the golden files use
//! (`app/scripts/gen-engine-golden.mjs`, calendars as constructor arguments) and returns
//! the result in the golden shape (per-activity arrays in activity order), or
//! `{"ok":false,"error":..,"cycle":[..]}` on a loop (the JS result), or
//! `{"error":..,"unsupported":true}` when the project leaves the plain path: the caller
//! then solves it with the JS engine (`app/src/engine/engineApi.js`).

use serde_json::{Value, json};
use solvarium_cpm::{CpmError, Project};
use wasm_bindgen::prelude::wasm_bindgen;

/// The JSON result for a JSON project; never panics on bad input.
#[wasm_bindgen]
pub fn solve_cpm(input: &str) -> String {
    solve(input).to_string()
}

fn refuse(why: String) -> Value {
    json!({ "error": why, "unsupported": true })
}

/// Day cells the solve may allocate: (horizon + 2) per resource (usage) plus ~8 per calendar day.
/// ponytail: rough budget (2^26 cells, ~128 MB of i16) so a huge horizon is refused instead of
/// trapping on a full wasm memory; measure the real per-day bytes if large projects hit it.
fn too_big(v: &Value) -> bool {
    let days = |h: &Value| h.as_f64().unwrap_or(0.0).max(0.0) + 2.0;
    let res = v["resources"].as_array().map_or(0, Vec::len) as f64 + 1.0;
    let cals: f64 = v["calendars"]
        .as_array()
        .map_or(0.0, |cs| cs.iter().map(|c| days(&c["horizon"]) * 8.0).sum());
    days(&v["horizon"]) * res + cals > f64::from(1u32 << 26)
}

fn solve(input: &str) -> Value {
    let v: Value = match serde_json::from_str(input) {
        Ok(v) => v,
        Err(e) => {
            return refuse(format!(
                "bad project JSON ({e}): solve it with the JS engine"
            ));
        }
    };
    if too_big(&v) {
        return refuse("horizon too large for the WASM memory: solve it with the JS engine".into());
    }
    let p = match Project::from_json(&v) {
        Ok(p) => p,
        Err(e) => return refuse(e.to_string()),
    };
    match solvarium_cpm::solve_cpm(&p) {
        Err(CpmError::Cycle(cycle)) => json!({
            "ok": false,
            "error": CpmError::Cycle(cycle.clone()).to_string(),
            "cycle": cycle,
        }),
        Err(e) => refuse(e.to_string()),
        Ok(r) => {
            let id = |i: &usize| p.activities[*i].id.as_str();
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

#[cfg(test)]
mod tests {
    use super::solve_cpm;
    use serde_json::Value;

    fn out(s: &str) -> Value {
        serde_json::from_str(&solve_cpm(s)).expect("JSON out")
    }

    #[test]
    fn golden_cases_match_through_the_json_boundary() {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../golden/cpm.json");
        let g: Value =
            serde_json::from_str(&std::fs::read_to_string(path).expect("golden")).expect("JSON");
        for c in g["cases"].as_array().expect("cases") {
            assert_eq!(out(&c["input"].to_string()), c["out"], "{}", c["label"]);
        }
    }

    #[test]
    fn refusals_name_the_js_engine() {
        for s in [
            "not json",
            r#"{"dataDate":3}"#,
            r#"{"horizon":"x"}"#,
            r#"{"horizon":300000000,"resources":[{"id":"R","cap":1}]}"#,
        ] {
            let v = out(s);
            assert_eq!(v["unsupported"], true, "{s}");
            assert!(
                v["error"].as_str().is_some_and(|e| e.contains("JS engine")),
                "{v}"
            );
        }
    }
}
