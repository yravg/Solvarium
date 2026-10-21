//! `solveCPM` in the browser: `solve_cpm(json)` takes the project the golden files use
//! (`app/scripts/gen-engine-golden.mjs`, calendars as constructor arguments) and returns
//! the result in the golden shape (per-activity arrays in activity order), or
//! `{"ok":false,"error":..,"cycle":[..]}` on a loop (the JS result), or
//! `{"error":..,"unsupported":true}` when the project leaves the plain path: the caller
//! then solves it with the JS engine (`app/src/engine/engineApi.js`). `SearchRun` is the memetic ordering search.

use serde_json::{Value, json};
use solvarium_airl::project_from_json;
use solvarium_cpm::{CpmError, Project};
use solvarium_opt::{Move, Search, SearchOpts};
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

/// RS-FLD.6: the attribute fields (`solvarium_fields::attrs`) of `attrsInput` JSON: `{"rows":[[..]]}`, one row per activity in
/// `attrs::KEYS` order, or `{"error":..,"unsupported":true}` (the caller answers with attrs.js `attrsRows`).
#[wasm_bindgen]
pub fn fields_attrs(input: &str) -> String {
    let rows = serde_json::from_str::<solvarium_fields::attrs::AttrsInput>(input)
        .map_err(|e| format!("bad attrs input ({e})"))
        .and_then(|i| solvarium_fields::attrs::attrs_rows(&i).map_err(|e| e.to_string()));
    match rows {
        Ok(rows) => json!({ "rows": rows }),
        Err(why) => refuse(format!("{why}: the JS attrs fields answer")),
    }
    .to_string()
}

/// RS-FLD.7: the Spider float set (`solvarium_fields::floats`). A store of minute calendars (one per JS `WorkCalendar`, so the
/// segments cross once per network) that answers `{op: "set" | "wbs" | "export", ..}` JSON requests; anything it cannot read is
/// `{"error":..,"unsupported":true}` and `app/src/engine/engineApi.js` answers with JS.
#[wasm_bindgen]
#[derive(Default)]
pub struct FloatCals {
    cals: Vec<solvarium_fields::calendar::FloatCal>,
}

#[wasm_bindgen]
impl FloatCals {
    /// An empty store.
    #[wasm_bindgen(constructor)]
    pub fn new() -> FloatCals {
        FloatCals::default()
    }

    /// Adds a calendar (`WorkCalendar` starts / ends / unit) and returns its index; throws a message on bad segments.
    pub fn add(&mut self, starts: &[f64], ends: &[f64], unit: f64) -> Result<usize, String> {
        let c = solvarium_fields::calendar::FloatCal::new(starts.to_vec(), ends.to_vec(), unit)
            .map_err(|e| e.to_string())?;
        self.cals.push(c);
        Ok(self.cals.len() - 1)
    }

    /// The JSON answer to a JSON request whose calendars are indices into this store.
    pub fn run(&self, input: &str) -> String {
        solvarium_fields::floats::run(input, &self.cals)
            .unwrap_or_else(|e| refuse(e.to_string()).to_string())
    }
}

/// RS-FLD.8: the assignment and team fields (`solvarium_fields::assign`) of `assignInput` JSON: `{"rows":[[TeamDur, TeamDurD, [..]]]}`, one
/// entry per activity with one `assign::CODES` row per assignment row, or `{"error":..,"unsupported":true}` (the caller answers with assign.js `assignRows`).
#[wasm_bindgen]
pub fn fields_assign(input: &str) -> String {
    let rows = serde_json::from_str::<solvarium_fields::assign::AssignInput>(input)
        .map_err(|e| format!("bad assign input ({e})"))
        .and_then(|i| solvarium_fields::assign::assign_rows(&i).map_err(|e| e.to_string()));
    match rows {
        Ok(rows) => json!({ "rows": rows }),
        Err(why) => refuse(format!("{why}: the JS assign fields answer")),
    }
    .to_string()
}

/// RS-FLD.4: one cost / finance / EVA family over its JSON input: `{"rows":..}` or `{"error":..,"unsupported":true}` (the caller answers with the JS family).
fn family(
    name: &str,
    input: &str,
    run: impl FnOnce(&Value) -> Result<Value, solvarium_fields::js::InputError>,
) -> String {
    match serde_json::from_str::<Value>(input)
        .map_err(|e| format!("bad {name} input ({e})"))
        .and_then(|v| run(&v).map_err(|e| e.to_string()))
    {
        Ok(rows) => json!({ "rows": rows }),
        Err(why) => refuse(format!("{why}: the JS {name} fields answer")),
    }
    .to_string()
}

/// RS-FLD.10: the Risk analysis fields (`solvarium_fields::risk`) of `riskInput` JSON: `{"rows":[[..]]}`, one `risk::KEYS` row per activity,
/// or `{"error":..,"unsupported":true}` (the caller answers with risk.js `riskRows`).
#[wasm_bindgen]
pub fn fields_risk(input: &str) -> String {
    let rows = serde_json::from_str::<solvarium_fields::risk::RiskInput>(input)
        .map_err(|e| format!("bad risk input ({e})"))
        .and_then(|i| solvarium_fields::risk::risk_rows(&i).map_err(|e| e.to_string()));
    match rows {
        Ok(rows) => json!({ "rows": rows }),
        Err(why) => refuse(format!("{why}: the JS risk fields answer")),
    }
    .to_string()
}

/// RS-FUSE.2: Acumen Fuse metrics (`solvarium_fuse::eval_metric`) of `{ metrics, rows, project, vars }` JSON: `{"rows":[..]}`, one `evalMetric`
/// result per metric over the same rows, or `{"error":..,"unsupported":true}` (the caller answers with fuse.js `evalMetric`).
#[wasm_bindgen]
pub fn fuse_metrics(input: &str) -> String {
    fuse(input)
        .map_or_else(
            |why| refuse(format!("{why}: the JS Fuse engine answers")),
            |rows| json!({ "rows": rows }),
        )
        .to_string()
}

fn fuse(input: &str) -> Result<Vec<Value>, String> {
    let v: Value = serde_json::from_str(input).map_err(|e| format!("bad fuse input ({e})"))?;
    let obj = |k: &str| {
        v[k].as_object()
            .map_or(Ok(Default::default()), solvarium_fuse::map_row)
            .map_err(|e| e.to_string())
    };
    let (project, vars) = (obj("project")?, obj("vars")?);
    let rows = solvarium_fuse::rows_from_json(&v["rows"]).map_err(|e| e.to_string())?;
    v["metrics"]
        .as_array()
        .ok_or("metrics: not a list")?
        .iter()
        .map(|m| {
            solvarium_fuse::eval_metric(m, &rows, &project, &vars)
                .map(|r| r.to_json())
                .map_err(|e| e.to_string())
        })
        .collect()
}

/// RS-XLG.4: vessel tracks (`solvarium_xlg::tracks::vessel_tracks`) of tracks.js `vesselTracks` input JSON: `{"rows":[<output>]}`, or
/// `{"error":..,"unsupported":true}` (the caller answers with tracks.js, which also throws its own refusals).
#[wasm_bindgen]
pub fn xlg_tracks(input: &str) -> String {
    match solvarium_xlg::tracks::vessel_tracks_json(input) {
        Ok(out) => format!("{{\"rows\":[{out}]}}"),
        Err(why) => refuse(format!("{why}: the JS vessel tracks answer")).to_string(),
    }
}

/// RS-FLD.4: the cost fields (`solvarium_fields::cost::spider_cost_rows`) of `spiderCostRows` input `{ tables, acts }`: `rows` = one
/// `{ plan, fact, total, comps }` per activity, or `null` when the project has no cost components.
#[wasm_bindgen]
pub fn fields_cost(input: &str) -> String {
    family("cost", input, |v| {
        solvarium_fields::cost::spider_cost_rows(v).map(|r| json!(r))
    })
}

/// RS-FLD.4: the per-activity NPV / IRR / MIRR / payback (`solvarium_fields::finance::activity_finance`) of `activityCashFlows` JSON:
/// `rows` = one `{ npv, irr, mirr, npvPlan, irrPlan, payback }` per entry of `acts`, in order.
#[wasm_bindgen]
pub fn fields_finance(input: &str) -> String {
    family("finance", input, |v| {
        solvarium_fields::finance::activity_finance(v).map(Value::Array)
    })
}

/// RS-FLD.4: the per-activity earned value / earned schedule (`solvarium_fields::eva::eva_activities`) of `evaActivities` JSON
/// `{ dd, pf, hpd, acts }`: `rows` = one activity object per entry of `acts`, in order.
#[wasm_bindgen]
pub fn fields_eva(input: &str) -> String {
    family("eva", input, |v| {
        solvarium_fields::eva::eva_activities(v).map(Value::Array)
    })
}

/// RS-WASM.2: `createOptimizer`'s fast path (`solvarium_opt::Search`) as a stepper. `new SearchRun(project, opts)` takes
/// the `solve_cpm` project JSON and `{ seed, iters, samples?, warmStarts? }` (seed already `>>> 0`); it throws a message
/// when the project leaves the fast path, a number is off, or JS would throw (a cycle): the caller then runs the JS
/// optimiser. Orders are activity indices; `app/src/engine/engineApi.js` maps them to ids and replays the best through
/// JS `airl` for `best.res`.
#[wasm_bindgen]
pub struct SearchRun {
    s: Search,
}

fn search_opts(o: &Value) -> Result<SearchOpts, String> {
    let int = |k: &str| {
        o[k].as_u64()
            .and_then(|x| usize::try_from(x).ok())
            .ok_or(format!("search option {k} is not a whole number"))
    };
    let warm = match &o["warmStarts"] {
        Value::Null => Vec::new(),
        Value::Array(ws) => ws
            .iter()
            .map(|w| {
                w.as_array()
                    .and_then(|ids| {
                        ids.iter()
                            .map(|id| id.as_str().map(str::to_owned))
                            .collect()
                    })
                    .ok_or_else(|| "a warm start is not a list of ids".to_owned())
            })
            .collect::<Result<_, _>>()?,
        _ => return Err("warmStarts is not a list".into()),
    };
    Ok(SearchOpts {
        seed: o["seed"]
            .as_u64()
            .and_then(|s| u32::try_from(s).ok())
            .ok_or("search option seed is not a u32")?,
        iters: int("iters")?,
        samples: if o["samples"].is_null() {
            None
        } else {
            Some(int("samples")?)
        },
        warm_starts: warm,
    })
}

#[wasm_bindgen]
impl SearchRun {
    #[wasm_bindgen(constructor)]
    pub fn new(project: &str, opts: &str) -> Result<SearchRun, String> {
        let v: Value =
            serde_json::from_str(project).map_err(|e| format!("bad project JSON ({e})"))?;
        if too_big(&v) {
            return Err("horizon too large for the WASM memory".into());
        }
        let o: Value = serde_json::from_str(opts).map_err(|e| format!("bad options JSON ({e})"))?;
        let p = project_from_json(&v).map_err(|e| e.to_string())?;
        let s = Search::new(&p, &search_opts(&o)?).map_err(|e| e.to_string())?;
        Ok(Self { s })
    }

    /// One evaluation: `[iter, T, move (0 sample, 1 restock, 2 cross, 3 elite), a (index), makespan, accepted, isBest,
    /// bestMakespan, acceptRate]`, booleans as 0 / 1.
    pub fn step(&mut self) -> Vec<f64> {
        let st = self.s.step();
        let mv = match st.move_type {
            Move::Sample => 0,
            Move::Restock => 1,
            Move::Cross => 2,
            Move::Elite => 3,
        };
        vec![
            st.iter as f64,
            st.stall as f64,
            f64::from(mv),
            st.a as f64,
            st.makespan as f64,
            f64::from(u8::from(st.accepted)),
            f64::from(u8::from(st.is_best)),
            st.best_makespan as f64,
            st.accept_rate,
        ]
    }

    pub fn iter(&self) -> f64 {
        self.s.iter() as f64
    }

    pub fn total(&self) -> f64 {
        self.s.total() as f64
    }

    pub fn generation(&self) -> f64 {
        self.s.generation() as f64
    }

    pub fn stall(&self) -> f64 {
        self.s.stall() as f64
    }

    pub fn phase(&self) -> String {
        self.s.phase().name().into()
    }

    pub fn best_makespan(&self) -> f64 {
        self.s.best().0 as f64
    }

    pub fn best_order(&self) -> Vec<u32> {
        idx(self.s.best().1)
    }

    pub fn cur_order(&self) -> Vec<u32> {
        idx(self.s.cur_order())
    }
}

/// Activity indices for JS (a project past 2^32 activities never gets this far).
fn idx(order: &[usize]) -> Vec<u32> {
    order.iter().map(|&i| i as u32).collect()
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

    #[test]
    fn search_run_takes_the_golden_steps() {
        use super::SearchRun;
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../golden/search.json");
        let g: Value =
            serde_json::from_str(&std::fs::read_to_string(path).expect("golden")).expect("JSON");
        let c = &g["cases"][0];
        let r = &c["runs"][0];
        let mut s = SearchRun::new(&c["input"].to_string(), &r["opts"].to_string()).expect("run");
        let steps = r["steps"].as_array().expect("traced run");
        for w in steps {
            let st = s.step();
            assert_eq!(st[0], w[0].as_f64().expect("iter"));
            assert_eq!(st[4], w[4].as_f64().expect("makespan"));
            assert_eq!(st[8], w[8].as_f64().expect("acceptRate"));
        }
        assert_eq!(s.iter(), s.total());
        assert_eq!(
            s.best_makespan(),
            r["best"]["makespan"].as_f64().expect("best")
        );
        assert!(SearchRun::new(&c["input"].to_string(), r#"{"seed":-1,"iters":5}"#).is_err());
        assert!(SearchRun::new("{}", r#"{"seed":1,"iters":5}"#).is_err());
    }

    #[test]
    fn xlg_reaches_the_dsv_cores() {
        assert_eq!(
            super::xlg("parseDuration", r#"["3h20m"]"#),
            r#"{"rows":[200]}"#
        );
        assert!(super::xlg("parseDuration", r#"["3hm"]"#).contains("not a duration: 3hm"));
        assert!(super::xlg("nope", "[]").contains(r#""unsupported":true"#));
    }
}

/// RS-XLG.5: one Excel Gantt Studio core of `solvarium_xlg` by its JS name (`sequenceCheck`, `remapNames`, `evalNtp`) over the same JSON:
/// `{"rows":[out]}` (one result, so engineApi's `fieldsVia` door carries it), or `{"error":..,"unsupported":true}` (the JS function answers,
/// and throws its own error for a refused input). RS-XLG.11-17: a DSV book core (`solvarium_xlg::dsv`, e.g. `parseDuration`, `readCutoffs`)
/// takes its JS argument list as a JSON array.
#[wasm_bindgen]
pub fn xlg(name: &str, input: &str) -> String {
    let run = |v: &Value| match name {
        "sequenceCheck" => solvarium_xlg::sequence_check(v),
        "remapNames" => solvarium_xlg::remap_names(v),
        "evalNtp" => solvarium_xlg::eval_ntp(v),
        _ => solvarium_xlg::dsv(name, v).unwrap_or_else(|| Err(format!("unknown xlg core {name}"))),
    };
    serde_json::from_str::<Value>(input)
        .map_err(|e| format!("bad {name} input ({e})"))
        .and_then(|v| run(&v))
        .map_or_else(
            |why| refuse(format!("{why}: the JS {name} answers")),
            |out| json!({ "rows": [out] }),
        )
        .to_string()
}
