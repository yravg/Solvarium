//! `solveCPM` in the browser: `solve_cpm(json)` takes the project the golden files use
//! (`app/scripts/gen-engine-golden.mjs`, calendars as constructor arguments) and returns
//! the result in the golden shape (per-activity arrays in activity order), or
//! `{"ok":false,"error":..,"cycle":[..]}` on a loop (the JS result), or
//! `{"error":..,"unsupported":true}` when the project leaves the plain path: the caller
//! then solves it with the JS engine (`app/src/engine/engineApi.js`). `SearchRun` is the memetic ordering search.

pub mod agent;
pub mod analysis;
pub mod io;
pub mod io_schedgen;
pub mod model4d;
pub mod slv;
pub use agent::*;
pub use analysis::*;
pub use io::*;
pub use io_schedgen::*;
pub use model4d::*;
pub use slv::*;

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

#[derive(serde::Deserialize)]
struct PluginPred {
    id: String,
    #[serde(rename = "type", default = "plugin_default_fs")]
    rel_type: String,
    #[serde(default)]
    lag: f64,
}

fn plugin_default_fs() -> String {
    "FS".to_string()
}

#[derive(serde::Deserialize)]
struct PluginResReq {
    id: String,
    #[serde(default)]
    units: f64,
}

#[derive(serde::Deserialize)]
struct PluginResDef {
    id: String,
    capacity: f64,
}

#[derive(serde::Deserialize)]
struct PluginActDef {
    id: String,
    #[serde(default)]
    duration: f64,
    #[serde(default)]
    predecessors: Vec<PluginPred>,
    #[serde(default)]
    resources: Vec<PluginResReq>,
}

#[derive(serde::Deserialize)]
struct PluginProject {
    #[serde(default)]
    resources: Vec<PluginResDef>,
    activities: Vec<PluginActDef>,
}

#[derive(serde::Deserialize)]
struct PluginOptions {
    #[serde(rename = "priorityRule")]
    priority_rule: Option<String>,
}

#[derive(serde::Deserialize)]
struct PluginRequest {
    protocol: Option<String>,
    #[serde(rename = "requestId")]
    request_id: Option<String>,
    #[serde(default)]
    seed: Option<u64>,
    #[serde(default)]
    options: Option<PluginOptions>,
    project: PluginProject,
}

#[wasm_bindgen]
pub fn solve_plugin_ssgs(req_json: &str) -> String {
    use std::collections::{HashMap, HashSet, VecDeque};
    const EPS: f64 = 1e-6;
    let req: PluginRequest = match serde_json::from_str(req_json) {
        Ok(r) => r,
        Err(e) => {
            return serde_json::json!({
                "protocol": "solvarium.solver.v1",
                "requestId": "req-wasm",
                "status": "error",
                "feasible": false,
                "schedule": [],
                "violations": [],
                "error": format!("Invalid solver request JSON: {e}"),
            })
            .to_string();
        }
    };
    let request_id = req.request_id.unwrap_or_else(|| "req-wasm".to_string());
    if req.protocol.as_deref() != Some("solvarium.solver.v1") {
        return serde_json::json!({
            "protocol": "solvarium.solver.v1",
            "requestId": request_id,
            "status": "error",
            "feasible": false,
            "schedule": [],
            "violations": [],
            "error": "Unsupported protocol version.",
        })
        .to_string();
    }
    let rule = req
        .options
        .as_ref()
        .and_then(|o| o.priority_rule.as_deref())
        .unwrap_or("LFT")
        .trim()
        .to_ascii_uppercase();
    let acts = &req.project.activities;
    let by_id: HashMap<&str, &PluginActDef> = acts.iter().map(|a| (a.id.as_str(), a)).collect();
    let caps: HashMap<&str, f64> = req
        .project
        .resources
        .iter()
        .map(|r| (r.id.as_str(), r.capacity))
        .collect();

    let mut indeg: HashMap<&str, usize> = acts.iter().map(|a| (a.id.as_str(), 0)).collect();
    let mut succs: HashMap<&str, Vec<&str>> = HashMap::new();
    for act in acts {
        for p in &act.predecessors {
            if by_id.contains_key(p.id.as_str()) {
                succs
                    .entry(p.id.as_str())
                    .or_default()
                    .push(act.id.as_str());
                *indeg.entry(act.id.as_str()).or_insert(0) += 1;
            }
        }
    }
    let mut q: VecDeque<&str> = acts
        .iter()
        .filter(|a| indeg.get(a.id.as_str()).copied().unwrap_or(0) == 0)
        .map(|a| a.id.as_str())
        .collect();
    let mut topo = Vec::with_capacity(acts.len());
    while let Some(u) = q.pop_front() {
        topo.push(u);
        if let Some(vs) = succs.get(u) {
            for &v in vs {
                if let Some(d) = indeg.get_mut(v) {
                    *d -= 1;
                    if *d == 0 {
                        q.push_back(v);
                    }
                }
            }
        }
    }
    if topo.len() != acts.len() {
        return serde_json::json!({
            "protocol": "solvarium.solver.v1",
            "requestId": request_id,
            "status": "infeasible",
            "feasible": false,
            "schedule": [],
            "violations": [{ "kind": "cycle", "message": "Precedence graph contains a cycle." }],
            "error": "Precedence graph contains a cycle.",
        })
        .to_string();
    }

    let mut es: HashMap<&str, f64> = HashMap::new();
    let mut ef: HashMap<&str, f64> = HashMap::new();
    for &aid in &topo {
        let act = by_id[aid];
        let mut s = 0.0_f64;
        for p in &act.predecessors {
            if let (Some(&ps), Some(&pf)) = (es.get(p.id.as_str()), ef.get(p.id.as_str())) {
                let rel = p.rel_type.to_ascii_uppercase();
                s = match rel.as_str() {
                    "SS" => s.max(ps + p.lag),
                    "FF" => s.max(pf + p.lag - act.duration),
                    "SF" => s.max(ps + p.lag - act.duration),
                    _ => s.max(pf + p.lag),
                };
            }
        }
        let s = s.max(0.0);
        es.insert(aid, s);
        ef.insert(aid, s + act.duration);
    }
    let horizon = ef.values().copied().fold(0.0_f64, f64::max);
    let mut lf: HashMap<&str, f64> = topo.iter().map(|&id| (id, horizon)).collect();
    for &aid in topo.iter().rev() {
        let act = by_id[aid];
        let l_finish = lf[aid];
        let l_start = l_finish - act.duration;
        for p in &act.predecessors {
            if let Some(&p_act) = by_id.get(p.id.as_str()) {
                let rel = p.rel_type.to_ascii_uppercase();
                let cand = match rel.as_str() {
                    "SS" => l_start - p.lag + p_act.duration,
                    "FF" => l_finish - p.lag,
                    "SF" => l_finish - p.lag + p_act.duration,
                    _ => l_start - p.lag,
                };
                if let Some(entry) = lf.get_mut(p.id.as_str()) {
                    *entry = entry.min(cand);
                }
            }
        }
    }

    let score_of = |aid: &str| -> f64 {
        match rule.as_str() {
            "EST" => es.get(aid).copied().unwrap_or(0.0),
            "SPT" => by_id[aid].duration,
            "MTS" => -(succs.get(aid).map(Vec::len).unwrap_or(0) as f64),
            _ => lf.get(aid).copied().unwrap_or(horizon),
        }
    };

    let mut scheduled: HashMap<&str, (f64, f64)> = HashMap::new();
    let mut usage: HashMap<&str, Vec<(f64, f64, f64)>> = HashMap::new();
    let mut remaining: HashSet<&str> = topo.iter().copied().collect();

    while !remaining.is_empty() {
        let mut eligible: Vec<&str> = remaining
            .iter()
            .copied()
            .filter(|&aid| {
                by_id[aid].predecessors.iter().all(|p| {
                    !by_id.contains_key(p.id.as_str()) || scheduled.contains_key(p.id.as_str())
                })
            })
            .collect();
        if eligible.is_empty() {
            break;
        }
        eligible.sort_by(|a, b| score_of(a).total_cmp(&score_of(b)).then_with(|| a.cmp(b)));
        let aid = eligible[0];
        remaining.remove(aid);
        let act = by_id[aid];
        let mut start = 0.0_f64;
        for p in &act.predecessors {
            if let Some(&(ps, pf)) = scheduled.get(p.id.as_str()) {
                let rel = p.rel_type.to_ascii_uppercase();
                start = match rel.as_str() {
                    "SS" => start.max(ps + p.lag),
                    "FF" => start.max(pf + p.lag - act.duration),
                    "SF" => start.max(ps + p.lag - act.duration),
                    _ => start.max(pf + p.lag),
                };
            }
        }
        start = start.max(0.0);
        if act.duration > 0.0 && !act.resources.is_empty() {
            'fit: loop {
                let finish = start + act.duration;
                for r in &act.resources {
                    if r.units <= 0.0 {
                        continue;
                    }
                    let cap = caps.get(r.id.as_str()).copied().unwrap_or(f64::INFINITY);
                    if r.units > cap + EPS {
                        return serde_json::json!({
                            "protocol": "solvarium.solver.v1",
                            "requestId": request_id,
                            "status": "infeasible",
                            "feasible": false,
                            "schedule": [],
                            "violations": [{
                                "kind": "resource_overload",
                                "activityId": aid,
                                "resourceId": r.id,
                                "message": format!("Resource '{}' demand ({}) exceeds capacity ({}).", r.id, r.units, cap),
                            }],
                            "error": format!("Resource '{}' demand ({}) exceeds capacity ({}).", r.id, r.units, cap),
                        })
                        .to_string();
                    }
                    let Some(intervals) = usage.get(r.id.as_str()) else {
                        continue;
                    };
                    let mut pts = vec![start];
                    for &(s0, f0, _) in intervals {
                        if f0 > start + EPS && s0 < finish - EPS && s0 >= start {
                            pts.push(s0);
                        }
                    }
                    pts.sort_by(|a, b| a.total_cmp(b));
                    for pt in pts {
                        let mut used = 0.0_f64;
                        let mut earliest_rel = finish;
                        for &(s0, f0, u0) in intervals {
                            if s0 <= pt + EPS && f0 > pt + EPS {
                                used += u0;
                                if f0 < earliest_rel {
                                    earliest_rel = f0;
                                }
                            }
                        }
                        if used + r.units > cap + EPS {
                            start = earliest_rel.max(pt + EPS);
                            continue 'fit;
                        }
                    }
                }
                break;
            }
        }
        let finish = start + act.duration;
        scheduled.insert(aid, (start, finish));
        if act.duration > 0.0 {
            for r in &act.resources {
                if r.units > 0.0 {
                    usage
                        .entry(r.id.as_str())
                        .or_default()
                        .push((start, finish, r.units));
                }
            }
        }
    }

    let mut makespan = 0.0_f64;
    let mut schedule_json = Vec::with_capacity(acts.len());
    for a in acts {
        if let Some(&(s, f)) = scheduled.get(a.id.as_str()) {
            if f > makespan {
                makespan = f;
            }
            schedule_json.push(serde_json::json!({ "id": a.id, "start": s, "finish": f }));
        }
    }
    let critical_count = schedule_json
        .iter()
        .filter(|item| {
            item["finish"]
                .as_f64()
                .is_some_and(|f| makespan > 0.0 && (f - makespan).abs() <= EPS)
        })
        .count();
    let mut peak_util = 0.0_f64;
    for res in &req.project.resources {
        if res.capacity <= EPS {
            continue;
        }
        if let Some(ivs) = usage.get(res.id.as_str()) {
            let mut pts: Vec<f64> = ivs.iter().map(|(s, _, _)| *s).collect();
            pts.sort_by(|a, b| a.total_cmp(b));
            pts.dedup_by(|a, b| (*a - *b).abs() <= EPS);
            for pt in pts {
                let used: f64 = ivs
                    .iter()
                    .filter(|(s, f, _)| *s <= pt + EPS && *f > pt + EPS)
                    .map(|(_, _, u)| *u)
                    .sum();
                peak_util = peak_util.max((used / res.capacity) * 100.0);
            }
        }
    }
    let seed = req.seed.unwrap_or(42);
    serde_json::json!({
        "protocol": "solvarium.solver.v1",
        "requestId": request_id,
        "status": "ok",
        "feasible": true,
        "solver": {
            "id": "wasm-rust-ssgs",
            "name": "Solvarium Rust/WASM SSGS Solver",
            "version": "1.0.0",
            "language": "rust",
            "transport": "wasm",
        },
        "schedule": schedule_json,
        "violations": [],
        "kpis": {
            "makespan": (makespan * 1000.0).round() / 1000.0,
            "activityCount": acts.len(),
            "criticalCount": critical_count,
            "peakUtilizationPct": (peak_util * 10.0).round() / 10.0,
        },
        "metrics": {
            "makespan": (makespan * 1000.0).round() / 1000.0,
            "objectiveValue": (makespan * 1000.0).round() / 1000.0,
            "priorityRule": rule,
            "seed": seed,
        },
        "warnings": [],
    })
    .to_string()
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
    fn solve_plugin_ssgs_solves_and_catches_infeasible() {
        let req = serde_json::json!({
            "protocol": "solvarium.solver.v1",
            "requestId": "wasm-test-1",
            "seed": 42,
            "options": { "priorityRule": "LFT" },
            "project": {
                "resources": [{ "id": "R1", "capacity": 4 }],
                "activities": [
                    { "id": "A1", "duration": 2, "predecessors": [], "resources": [{ "id": "R1", "units": 2 }] },
                    { "id": "A2", "duration": 4, "predecessors": [{ "id": "A1", "type": "FS", "lag": 0 }], "resources": [{ "id": "R1", "units": 3 }] },
                    { "id": "A3", "duration": 3, "predecessors": [], "resources": [{ "id": "R1", "units": 3 }] }
                ]
            }
        });
        let res: Value =
            serde_json::from_str(&super::solve_plugin_ssgs(&req.to_string())).expect("json");
        assert_eq!(res["status"], "ok");
        assert_eq!(res["feasible"], true);
        assert_eq!(res["schedule"].as_array().expect("schedule").len(), 3);
        assert!(res["kpis"]["makespan"].as_f64().expect("makespan") >= 6.0);

        let bad_req = serde_json::json!({
            "protocol": "solvarium.solver.v1",
            "requestId": "wasm-test-bad",
            "project": {
                "resources": [{ "id": "R1", "capacity": 2 }],
                "activities": [
                    { "id": "A1", "duration": 2, "predecessors": [], "resources": [{ "id": "R1", "units": 5 }] }
                ]
            }
        });
        let bad_res: Value =
            serde_json::from_str(&super::solve_plugin_ssgs(&bad_req.to_string())).expect("json");
        assert_eq!(bad_res["status"], "infeasible");
        assert_eq!(bad_res["feasible"], false);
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

    #[test]
    fn solve_rcpsp_auto_routes_disjunctive_and_cumulative() {
        let jsp = serde_json::json!({
            "resources": [{"id": "M0", "cap": 1}, {"id": "M1", "cap": 1}],
            "activities": [
                {"id": "A1", "dur": 3, "preds": [], "req": {"M0": 1}},
                {"id": "A2", "dur": 2, "preds": [{"id": "A1"}], "req": {"M1": 1}},
                {"id": "B1", "dur": 2, "preds": [], "req": {"M1": 1}},
                {"id": "B2", "dur": 3, "preds": [{"id": "B1"}], "req": {"M0": 1}}
            ],
            "schedules": 200,
            "seed": 12
        });
        let out: serde_json::Value =
            serde_json::from_str(&super::solve_rcpsp_auto(&jsp.to_string())).expect("json");
        assert_eq!(out["ok"], true);
        assert_eq!(out["engine"], "jsp-tabu");
        assert_eq!(out["verified"], true);
        assert_eq!(out["makespan"], 6);

        let cum = serde_json::json!({
            "resources": [{"id": "R1", "cap": 2}],
            "activities": [
                {"id": "T1", "dur": 3, "preds": [], "req": {"R1": 2}},
                {"id": "T2", "dur": 3, "preds": [], "req": {"R1": 2}}
            ],
            "schedules": 100,
            "seed": 12
        });
        let out2: serde_json::Value =
            serde_json::from_str(&super::solve_rcpsp_auto(&cum.to_string())).expect("json");
        assert_eq!(out2["ok"], true);
        assert_eq!(out2["engine"], "rcpsp-dbga");
        assert_eq!(out2["verified"], true);
        assert_eq!(out2["makespan"], 6);
        assert_eq!(out2["provenOptimal"], true);

        let cum_rl = serde_json::json!({
            "resources": [{"id": "R1", "cap": 2}],
            "activities": [
                {"id": "T1", "dur": 3, "preds": [], "req": {"R1": 2}},
                {"id": "T2", "dur": 3, "preds": [], "req": {"R1": 2}}
            ],
            "schedules": 120,
            "seed": 12,
            "engine": "rcpsp-rl"
        });
        let out3: serde_json::Value =
            serde_json::from_str(&super::solve_auto(&cum_rl.to_string())).expect("json");
        assert_eq!(out3["ok"], true);
        assert_eq!(out3["engine"], "rcpsp-rl");
        assert_eq!(out3["verified"], true);
        assert_eq!(out3["makespan"], 6);
        assert_eq!(out3["provenOptimal"], true);
        assert_eq!(out3["zeroDemand"], false);
        assert_eq!(out3["order"].as_array().map(Vec::len), Some(2));

        let zero = serde_json::json!({
            "resources": [{"id": "R1", "cap": 4}],
            "activities": [
                {"id": "A", "dur": 4, "preds": [], "req": {"R1": 0}},
                {"id": "B", "dur": 6, "preds": [], "req": {}},
                {"id": "C", "dur": 3, "preds": [{"id": "A"}, {"id": "B"}], "req": {}}
            ],
            "schedules": 50000,
            "seed": 12
        });
        let out_zero: serde_json::Value =
            serde_json::from_str(&super::solve_auto(&zero.to_string())).expect("json");
        assert_eq!(out_zero["ok"], true);
        assert_eq!(out_zero["zeroDemand"], true);
        assert_eq!(out_zero["verified"], true);
        assert_eq!(out_zero["provenOptimal"], true);
        assert_eq!(out_zero["makespan"], 9);
        assert_eq!(out_zero["cpm"], 9);
        assert_eq!(out_zero["schedules"], 1);
        assert_eq!(out_zero["schedulesToBest"], 1);
        assert_eq!(out_zero["order"], serde_json::json!(["A", "B", "C"]));
    }

    #[test]
    fn solve_rcpsp_auto_rl_on_level60_fixture_is_verified_deterministic_and_option_gated() {
        let path = concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../../app/bench/fixtures/level-60.json"
        );
        let base: Value =
            serde_json::from_str(&std::fs::read_to_string(path).expect("level-60.json"))
                .expect("JSON");

        let mut auto_req = serde_json::json!({
            "resources": base["resources"],
            "activities": base["activities"],
            "schedules": 150,
            "seed": 12
        });
        let out_auto: Value =
            serde_json::from_str(&super::solve_rcpsp_auto(&auto_req.to_string())).expect("json");
        assert_eq!(out_auto["ok"], true);
        assert_eq!(out_auto["engine"], "rcpsp-dbga");
        assert_eq!(out_auto["verified"], true);

        auto_req["engine"] = serde_json::json!("rcpsp-rl");
        let raw_rl_1 = super::solve_rcpsp_auto(&auto_req.to_string());
        let raw_rl_2 = super::solve_rcpsp_auto(&auto_req.to_string());
        assert_eq!(
            raw_rl_1, raw_rl_2,
            "deterministic WASM JSON output for fixed seed"
        );
        let out_rl: Value = serde_json::from_str(&raw_rl_1).expect("json");
        assert_eq!(out_rl["ok"], true);
        assert_eq!(out_rl["engine"], "rcpsp-rl");
        assert_eq!(out_rl["verified"], true);
        let mk = out_rl["makespan"].as_i64().expect("makespan");
        let lb = out_rl["lowerBound"].as_i64().expect("lb");
        assert!(
            mk >= lb && mk <= 96,
            "level-60 rl makespan {mk} (lb {lb}, LFT 96)"
        );
    }

    #[test]
    #[ignore = "benchmark measurement; run with cargo test --release -p solvarium-wasm -- --ignored --nocapture"]
    fn measure_wasm_rcpsp_rl_on_level_fixtures() {
        use std::time::Instant;
        for rel in ["level-60.json", "level-200.json"] {
            let path = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .join("../../../app/bench/fixtures")
                .join(rel);
            let base: Value =
                serde_json::from_str(&std::fs::read_to_string(&path).expect("fixture"))
                    .expect("JSON");
            for (engine, scheds) in [
                ("rcpsp-rl", 1_u64),
                ("rcpsp-rl", 400_u64),
                ("rcpsp-rl", 1000_u64),
                ("rcpsp-dbga", 400_u64),
                ("rcpsp-dbga", 1000_u64),
            ] {
                let req = serde_json::json!({
                    "resources": base["resources"],
                    "activities": base["activities"],
                    "schedules": scheds,
                    "seed": 12,
                    "engine": engine
                });
                let s = req.to_string();
                let t0 = Instant::now();
                let out: Value = serde_json::from_str(&super::solve_rcpsp_auto(&s)).expect("json");
                let dt = t0.elapsed().as_secs_f64() * 1000.0;
                println!(
                    "WASM_LEVEL|{rel}|engine={engine}|budget={scheds}|mk={}|lb={}|cpm={}|used={}|verified={}|time_ms={dt:.3}",
                    out["makespan"],
                    out["lowerBound"],
                    out["cpm"],
                    out["schedules"],
                    out["verified"]
                );
            }
        }
    }
}

/// RS-XLG.5: one Excel Gantt Studio core of `solvarium_xlg` by its JS name (`sequenceCheck`, `remapNames`, `evalNtp`) over the same JSON:
/// `{"rows":[out]}` (one result, so engineApi's `fieldsVia` door carries it), or `{"error":..,"unsupported":true}` (the JS function answers,
/// and throws its own error for a refused input). RS-XLG.11-16: a DSV book core (`solvarium_xlg::dsv`, e.g. `parseDuration`, `readCutoffs`)
/// takes its JS argument list as a JSON array.
#[wasm_bindgen]
pub fn xlg(name: &str, input: &str) -> String {
    let run = |v: &Value| match name {
        "sequenceCheck" => solvarium_xlg::sequence_check(v),
        "remapNames" => solvarium_xlg::remap_names(v),
        "evalNtp" => solvarium_xlg::eval_ntp(v),
        _ if name.starts_with("book:") => solvarium_xlg::book::call(&name[5..], v)
            .unwrap_or_else(|| Err(format!("unknown book core {name}"))),
        _ if name.starts_with("rates:") => solvarium_xlg::rates::run(&name[6..], v),
        _ if name.starts_with("rulesApply:") => solvarium_xlg::rules_apply::call(&name[11..], v),
        _ if name.starts_with("std:") => solvarium_xlg::std_core::call(&name[4..], v),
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

/// Auto-selecting single-mode RCPSP / disjunctive JSP solver (`solvarium_rcpsp::solve_auto`) with
/// O(V + E) zero-demand CPM short-circuit, option-gated `rcpsp-rl`, and independent `verify` certificate.
#[wasm_bindgen]
pub fn solve_auto(input: &str) -> String {
    solve_auto_json(input)
}

#[wasm_bindgen]
pub fn solve_rcpsp_auto(input: &str) -> String {
    solve_auto_json(input)
}

fn solve_auto_json(input: &str) -> String {
    let parsed = match serde_json::from_str::<Value>(input) {
        Ok(v) => v,
        Err(e) => return refuse(format!("bad rcpsp input ({e})")).to_string(),
    };
    let Some(acts) = parsed.get("activities").and_then(Value::as_array) else {
        return refuse("activities must be an array".to_owned()).to_string();
    };
    let Some(res_list) = parsed.get("resources").and_then(Value::as_array) else {
        return refuse("resources must be an array".to_owned()).to_string();
    };
    if acts.is_empty() {
        return refuse("no activities".to_owned()).to_string();
    }
    let k = res_list.len();
    let mut res_idx = std::collections::HashMap::with_capacity(k);
    let mut cap = Vec::with_capacity(k);
    for (r, rv) in res_list.iter().enumerate() {
        let Some(id) = rv.get("id").and_then(Value::as_str) else {
            return refuse("resource missing id".to_owned()).to_string();
        };
        let Some(c) = rv.get("cap").and_then(Value::as_i64) else {
            return refuse(format!("resource {id} cap must be an integer")).to_string();
        };
        if c < 0 {
            return refuse(format!("resource {id} cap is negative")).to_string();
        }
        res_idx.insert(id.to_owned(), r);
        cap.push(c);
    }

    let m = acts.len();
    let n = m + 2;
    let sink = n - 1;
    let mut act_idx = std::collections::HashMap::with_capacity(m);
    let mut act_ids = Vec::with_capacity(m);
    let mut dur = vec![0i64; n];
    let mut req = vec![0i64; n * k];
    for (i, av) in acts.iter().enumerate() {
        let Some(id) = av.get("id").and_then(Value::as_str) else {
            return refuse("activity missing id".to_owned()).to_string();
        };
        let Some(d) = av.get("dur").and_then(Value::as_i64) else {
            return refuse(format!("activity {id} dur must be an integer")).to_string();
        };
        if d < 0 {
            return refuse(format!("activity {id} has negative duration")).to_string();
        }
        let node = i + 1;
        act_idx.insert(id.to_owned(), node);
        act_ids.push(id.to_owned());
        dur[node] = d;
        if let Some(rmap) = av.get("req").and_then(Value::as_object) {
            for (rk, qv) in rmap {
                let Some(&r) = res_idx.get(rk) else {
                    continue;
                };
                let Some(q) = qv.as_i64() else {
                    return refuse(format!("activity {id} req {rk} must be integer")).to_string();
                };
                if q < 0 || q > cap[r] {
                    return refuse(format!("activity {id} req {rk} exceeds capacity")).to_string();
                }
                req[node * k + r] = q;
            }
        }
    }

    let mut pred = vec![Vec::new(); n];
    let mut succ = vec![Vec::new(); n];
    for (i, av) in acts.iter().enumerate() {
        let node = i + 1;
        if let Some(plist) = av.get("preds").and_then(Value::as_array) {
            for pv in plist {
                let pid = if let Some(s) = pv.as_str() {
                    s
                } else if let Some(s) = pv.get("id").and_then(Value::as_str) {
                    if let Some(t) = pv.get("type").and_then(Value::as_str)
                        && t != "FS"
                    {
                        return refuse(format!("non-FS link {t} requires day-grid engine"))
                            .to_string();
                    }
                    if let Some(lag) = pv.get("lag").and_then(Value::as_i64)
                        && lag != 0
                    {
                        return refuse("non-zero lag requires day-grid engine".to_owned())
                            .to_string();
                    }
                    s
                } else {
                    continue;
                };
                let Some(&u) = act_idx.get(pid) else {
                    continue;
                };
                if u == node {
                    return refuse("self-loop in precedence".to_owned()).to_string();
                }
                if !succ[u].contains(&node) {
                    succ[u].push(node);
                    pred[node].push(u);
                }
            }
        }
    }
    for node in 1..=m {
        if pred[node].is_empty() {
            succ[0].push(node);
            pred[node].push(0);
        }
        if succ[node].is_empty() {
            succ[node].push(sink);
            pred[sink].push(node);
        }
    }

    let inst = solvarium_rcpsp::Instance {
        n,
        k,
        dur,
        req,
        cap,
        succ,
        pred,
    };
    let mut in_deg: Vec<usize> = inst.pred.iter().map(Vec::len).collect();
    let mut q: Vec<usize> = (0..n).filter(|&i| in_deg[i] == 0).collect();
    let mut seen = 0usize;
    while let Some(u) = q.pop() {
        seen += 1;
        for &v in &inst.succ[u] {
            in_deg[v] -= 1;
            if in_deg[v] == 0 {
                q.push(v);
            }
        }
    }
    if seen != n {
        return refuse("cycle in precedence network".to_owned()).to_string();
    }

    let schedules = parsed
        .get("schedules")
        .and_then(Value::as_u64)
        .unwrap_or(2_000)
        .clamp(1, 200_000);
    let seed = parsed.get("seed").and_then(Value::as_u64).unwrap_or(12) as u32;
    let b = solvarium_rcpsp::bounds(&inst);
    let opts = solvarium_rcpsp::SolverOpts {
        seed,
        schedules,
        target: b.best,
    };
    let req_engine = parsed
        .get("engine")
        .and_then(Value::as_str)
        .unwrap_or("auto");
    let zero_demand = !solvarium_rcpsp::has_resource_demand(&inst);

    let (engine_kind, reason, features, sol) = if zero_demand {
        let kind = match req_engine {
            "rcpsp-rl" => solvarium_rcpsp::EngineKind::RcpspRl,
            "jsp-tabu" => solvarium_rcpsp::EngineKind::JspTabu,
            _ => solvarium_rcpsp::EngineKind::RcpspDbga,
        };
        (
            kind,
            "zero resource demand (CPM earliest-start schedule is proven optimal)",
            solvarium_rcpsp::extract_features(&inst),
            solvarium_rcpsp::solve_zero_demand(&inst),
        )
    } else {
        match req_engine {
            "rcpsp-dbga" => (
                solvarium_rcpsp::EngineKind::RcpspDbga,
                "requested rcpsp-dbga engine",
                solvarium_rcpsp::extract_features(&inst),
                solvarium_rcpsp::Solver::new(&inst).solve(&opts),
            ),
            "rcpsp-rl" => (
                solvarium_rcpsp::EngineKind::RcpspRl,
                "requested rcpsp-rl (GRPO + DAPO + 1-step rollout + FBI) engine",
                solvarium_rcpsp::extract_features(&inst),
                solvarium_rcpsp::solve_rl(&inst, &opts),
            ),
            "jsp-tabu" if solvarium_rcpsp::is_disjunctive(&inst) => (
                solvarium_rcpsp::EngineKind::JspTabu,
                "requested jsp-tabu engine",
                solvarium_rcpsp::extract_features(&inst),
                solvarium_rcpsp::solve_jsp(&inst, &opts),
            ),
            _ => {
                let a = solvarium_rcpsp::solve_auto(&inst, &opts);
                (a.engine, a.reason, a.features, a.solution)
            }
        }
    };

    let verified = solvarium_rcpsp::verify(&inst, &sol.start) == Ok(sol.makespan);
    let mut topo_deg: Vec<usize> = inst.pred.iter().map(Vec::len).collect();
    let mut heap = std::collections::BinaryHeap::with_capacity(n);
    for (i, &d) in topo_deg.iter().enumerate() {
        if d == 0 {
            heap.push(std::cmp::Reverse((sol.start[i], i)));
        }
    }
    let mut order_ids = Vec::with_capacity(m);
    while let Some(std::cmp::Reverse((_, u))) = heap.pop() {
        if u >= 1 && u <= m {
            order_ids.push(json!(act_ids[u - 1]));
        }
        for &v in &inst.succ[u] {
            topo_deg[v] -= 1;
            if topo_deg[v] == 0 {
                heap.push(std::cmp::Reverse((sol.start[v], v)));
            }
        }
    }
    let mut start_map = serde_json::Map::with_capacity(m);
    let mut finish_map = serde_json::Map::with_capacity(m);
    for (i, id) in act_ids.iter().enumerate() {
        let node = i + 1;
        let s = sol.start[node];
        start_map.insert(id.clone(), json!(s));
        finish_map.insert(id.clone(), json!(s + inst.dur[node]));
    }
    json!({
        "ok": true,
        "engine": engine_kind.as_str(),
        "reason": reason,
        "verified": verified,
        "zeroDemand": zero_demand,
        "makespan": sol.makespan,
        "lowerBound": b.best,
        "cpm": b.cpm,
        "provenOptimal": verified && sol.makespan == b.best,
        "schedules": sol.schedules,
        "schedulesToBest": sol.schedules_to_best,
        "features": {
            "n": features.n,
            "k": features.k,
            "networkComplexity": features.network_complexity,
            "resourceFactor": features.resource_factor,
            "unitCapShare": features.unit_cap_share,
            "disjunctive": features.disjunctive,
        },
        "order": Value::Array(order_ids),
        "start": Value::Object(start_map),
        "finish": Value::Object(finish_map),
    })
    .to_string()
}

/// Minute-level P6 CPM solver (`solvarium-p6-cpm`): calendars with overnight shifts,
/// progress modes (Retained Logic, Progress Override, Actual Dates), Expected Finish,
/// Suspend/Resume, driving links, and Multiple Float Paths.
#[wasm_bindgen]
pub fn solve_p6_cpm(input: &str) -> String {
    let parsed: solvarium_p6_cpm::P6NetInput = match serde_json::from_str(input) {
        Ok(v) => v,
        Err(e) => return refuse(format!("bad P6 CPM input ({e}): JS timeCpm answers")).to_string(),
    };
    let res = solvarium_p6_cpm::solve_p6_input(parsed);
    serde_json::to_string(&res).unwrap_or_else(|e| refuse(e.to_string()).to_string())
}

/// Minute-level P6 resource leveling (`solvarium-p6-cpm::level`): priority ordering,
/// within-total-float cap, `TT_Rsrc` resource calendars, 21-point curve spreading, and Leveling Log.
#[wasm_bindgen]
pub fn level_p6_resources(input: &str) -> String {
    let parsed: solvarium_p6_cpm::LevelInput = match serde_json::from_str(input) {
        Ok(v) => v,
        Err(e) => {
            return refuse(format!("bad P6 level input ({e}): JS fallback answers")).to_string();
        }
    };
    let res = solvarium_p6_cpm::level_p6_input(parsed);
    serde_json::to_string(&res).unwrap_or_else(|e| refuse(e.to_string()).to_string())
}

/// Lossless XER preservation (`solvarium-xer`): merges unknown tables and extra columns from
/// `base_xer` onto `exported_xer` verbatim.
#[wasm_bindgen]
pub fn preserve_xer_tables(base_xer: &str, exported_xer: &str) -> String {
    match solvarium_xer::preserve_xer_roundtrip(base_xer, exported_xer) {
        Ok(text) => json!({ "ok": true, "text": text }).to_string(),
        Err(e) => refuse(format!("xer preserve failed ({e})")).to_string(),
    }
}

/// Full XER table parser (`solvarium-xer`): returns `{ ok, header, tables, diagnostics }`
/// matching `app/src/io/xer.js` `parseXER()`.
#[wasm_bindgen]
pub fn parse_xer_tables(text: &str) -> String {
    match solvarium_xer::parse_xer(text) {
        Ok(doc) => {
            let js = solvarium_xer::xer_to_js_value(&doc);
            let diagnostics = solvarium_xer::validate_xer(&doc);
            json!({
                "ok": true,
                "header": js["header"],
                "tables": js["tables"],
                "diagnostics": diagnostics,
            })
            .to_string()
        }
        Err(e) => refuse(format!("xer parse failed ({e})")).to_string(),
    }
}

/// Full XER table serializer (`solvarium-xer`): takes JS-shaped `{ header, tables }` JSON
/// and returns `{ ok, text }` matching `app/src/io/xer.js` `writeXER()`.
#[wasm_bindgen]
pub fn serialize_xer_tables(input: &str) -> String {
    let v: Value = match serde_json::from_str(input) {
        Ok(v) => v,
        Err(e) => return refuse(format!("bad xer serialize input ({e})")).to_string(),
    };
    match solvarium_xer::write_xer_from_js_value(&v) {
        Ok(text) => json!({ "ok": true, "text": text }).to_string(),
        Err(e) => refuse(format!("xer serialize failed ({e})")).to_string(),
    }
}

/// Structured XER validation & repair diagnostics (`solvarium-xer`).
#[wasm_bindgen]
pub fn validate_xer_text(text: &str) -> String {
    match solvarium_xer::parse_xer(text) {
        Ok(doc) => {
            let diagnostics = solvarium_xer::validate_xer(&doc);
            json!({
                "ok": true,
                "tableCount": doc.tables.len(),
                "diagnostics": diagnostics,
            })
            .to_string()
        }
        Err(e) => refuse(format!("xer validate failed ({e})")).to_string(),
    }
}

/// Zero-dependency XML DOM parser (`solvarium-xer::interchange`) matching `p6xml.js` `parseXML()`.
#[wasm_bindgen]
pub fn parse_xml_tree(text: &str) -> String {
    let root = solvarium_xer::parse_xml(text);
    json!({ "ok": true, "root": root }).to_string()
}

/// Lossless P6 XML / MSPDI XML unknown-element round-trip preserver (`solvarium-xer::interchange`).
#[wasm_bindgen]
pub fn preserve_interchange_xml(base_xml: &str, exported_xml: &str) -> String {
    match solvarium_xer::preserve_xml_roundtrip(base_xml, exported_xml) {
        Ok(text) => json!({ "ok": true, "text": text }).to_string(),
        Err(e) => refuse(format!("xml preserve failed ({e})")).to_string(),
    }
}

/// Structured validation & preserved-element diagnostics for P6 XML / MSPDI XML (`solvarium-xer::interchange`).
#[wasm_bindgen]
pub fn validate_interchange_xml(text: &str) -> String {
    match solvarium_xer::validate_xml(text) {
        Ok(report) => json!({ "ok": true, "report": report }).to_string(),
        Err(e) => refuse(format!("xml validate failed ({e})")).to_string(),
    }
}

/// Metadata & format probe for `.mpp` binary/XML files (`solvarium-xer::interchange`).
#[wasm_bindgen]
pub fn inspect_mpp_bytes(bytes: &[u8]) -> String {
    let probe = solvarium_xer::inspect_mpp_bytes(bytes);
    json!({ "ok": true, "probe": probe }).to_string()
}

#[wasm_bindgen]
pub fn decode_mpp_progress(bytes: &[u8]) -> String {
    match solvarium_io::mpp::decode_progress(bytes) {
        Ok(progress) => json!({ "ok": true, "progress": progress }).to_string(),
        Err(error) => refuse(format!("MPP progress decode failed ({error})")).to_string(),
    }
}

/// Full lossless `.sprj` binary layout parser (`solvarium-sprj`) matching `sprj.js` `sprjLayout()`.
#[wasm_bindgen]
pub fn parse_sprj_layout(bytes: &[u8], encoding: &str) -> String {
    match solvarium_sprj::parse_sprj_layout(bytes, encoding) {
        Ok(layout) => json!({ "ok": true, "layout": layout }).to_string(),
        Err(e) => refuse(format!("sprj parse failed ({e})")).to_string(),
    }
}

/// Lossless `.sprj` round-trip preservation (`solvarium-sprj`): preserves extra tags from `base`
/// on matching records of `exported`. Returns empty bytes on refusal/error so JS falls back.
#[wasm_bindgen]
pub fn preserve_sprj_bytes(base: &[u8], exported: &[u8], encoding: &str) -> Vec<u8> {
    solvarium_sprj::preserve_sprj_roundtrip(base, exported, encoding).unwrap_or_default()
}

/// Structured validation diagnostics for `.sprj` files (`solvarium-sprj`).
#[wasm_bindgen]
pub fn validate_sprj_bytes(bytes: &[u8], encoding: &str) -> String {
    match solvarium_sprj::validate_sprj(bytes, encoding) {
        Ok(report) => json!({ "ok": true, "report": report }).to_string(),
        Err(e) => refuse(format!("sprj validate failed ({e})")).to_string(),
    }
}

/// Deterministic DCMA 14-point schedule assessment (`solvarium-fuse::dcma14`).
#[wasm_bindgen]
pub fn check_schedule_dcma14(input: &str) -> String {
    let parsed: solvarium_fuse::DcmaInput = match serde_json::from_str(input) {
        Ok(v) => v,
        Err(e) => return refuse(format!("bad dcma14 input ({e})")).to_string(),
    };
    let report = solvarium_fuse::check_schedule(&parsed);
    json!({ "ok": true, "report": report }).to_string()
}

/// Baseline update comparison & diff (`solvarium-p6-cpm::analysis`).
#[wasm_bindgen]
pub fn preview_baseline_diff(input: &str) -> String {
    #[derive(serde::Deserialize)]
    struct Req {
        baseline: Vec<solvarium_p6_cpm::BaselineSnapAct>,
        current: Vec<solvarium_p6_cpm::BaselineSnapAct>,
        options: solvarium_p6_cpm::BaselineDiffOpts,
    }
    let req: Req = match serde_json::from_str(input) {
        Ok(v) => v,
        Err(e) => return refuse(format!("bad baseline diff input ({e})")).to_string(),
    };
    let res = solvarium_p6_cpm::preview_update_baseline(&req.baseline, &req.current, &req.options);
    serde_json::to_string(&res).unwrap_or_else(|e| refuse(e.to_string()).to_string())
}

/// Global Change AST evaluator & dry-run patch generator (`solvarium-p6-cpm::analysis`).
#[wasm_bindgen]
pub fn evaluate_global_change(input: &str) -> String {
    let req: solvarium_p6_cpm::GcEvalInput = match serde_json::from_str(input) {
        Ok(v) => v,
        Err(e) => return refuse(format!("bad global change input ({e})")).to_string(),
    };
    let res = solvarium_p6_cpm::evaluate_global_change(&req);
    serde_json::to_string(&res).unwrap_or_else(|e| refuse(e.to_string()).to_string())
}

/// Standalone 21-point resource curve weights, proration & spreading (`solvarium-p6-cpm::analysis`).
#[wasm_bindgen]
pub fn spread_resource_curves(input: &str) -> String {
    let v: Value = match serde_json::from_str(input) {
        Ok(v) => v,
        Err(e) => return refuse(format!("bad curve input ({e})")).to_string(),
    };
    match v.get("op").and_then(Value::as_str).unwrap_or("weights") {
        "weights" => {
            let n = v.get("n").and_then(Value::as_u64).unwrap_or(0) as usize;
            let curve = v.get("curve").unwrap_or(&Value::Null);
            json!({ "ok": true, "weights": solvarium_p6_cpm::curve_weights(curve, n) }).to_string()
        }
        "prorate" => {
            let pts: Vec<f64> = v
                .get("points")
                .and_then(Value::as_array)
                .map(|a| a.iter().map(|x| x.as_f64().unwrap_or(0.0)).collect())
                .unwrap_or_default();
            json!({ "ok": true, "points": solvarium_p6_cpm::prorate_curve_21(&pts) }).to_string()
        }
        "spread" => {
            let n = v.get("n").and_then(Value::as_u64).unwrap_or(0) as usize;
            let total = v.get("totalUnits").and_then(Value::as_f64).unwrap_or(0.0);
            let curve = v.get("curve").unwrap_or(&Value::Null);
            json!({ "ok": true, "buckets": solvarium_p6_cpm::spread_resource_curve(curve, total, n) })
                .to_string()
        }
        other => refuse(format!("unknown curve op {other}")).to_string(),
    }
}

/// Serial AIRL resource placement (`solvarium-airl::airl`) for plain projects.
#[wasm_bindgen]
pub fn solve_airl(project_json: &str, order_json: &str) -> String {
    let v: Value = match serde_json::from_str(project_json) {
        Ok(v) => v,
        Err(e) => return refuse(format!("bad airl project JSON ({e})")).to_string(),
    };
    if too_big(&v) {
        return refuse("horizon too large for WASM memory".into()).to_string();
    }
    let p = match project_from_json(&v) {
        Ok(p) => p,
        Err(e) => return refuse(e.to_string()).to_string(),
    };
    let ids: Vec<String> = match serde_json::from_str(order_json) {
        Ok(o) => o,
        Err(e) => return refuse(format!("bad airl order JSON ({e})")).to_string(),
    };
    let mut id_to_idx = std::collections::HashMap::with_capacity(p.activities.len());
    for (i, a) in p.activities.iter().enumerate() {
        id_to_idx.insert(a.id.as_str(), i);
    }
    let mut prio = Vec::with_capacity(ids.len());
    for id in &ids {
        let Some(&idx) = id_to_idx.get(id.as_str()) else {
            return refuse(format!("unknown activity id {id}")).to_string();
        };
        prio.push(idx);
    }
    match solvarium_airl::airl(&p, &prio) {
        Ok(r) => {
            let id_of = |i: &usize| p.activities[*i].id.as_str();
            let evs: Vec<Value> = r
                .events
                .iter()
                .map(|e| {
                    json!({
                        "id": id_of(&e.act),
                        "orderIdx": e.order_idx,
                        "precStart": e.prec_start,
                        "start": e.start,
                        "finish": e.finish,
                        "delayed": e.delayed,
                    })
                })
                .collect();
            json!({
                "ok": true,
                "S": r.s,
                "F": r.f,
                "makespan": r.makespan,
                "makespanWd": r.makespan_wd,
                "usage": r.usage,
                "overloads": r.overloads.iter().map(|o| json!({"res": o.res, "from": o.from, "to": o.to, "peak": o.peak})).collect::<Vec<_>>(),
                "events": evs,
                "order": r.order.iter().map(id_of).collect::<Vec<_>>(),
            })
            .to_string()
        }
        Err(e) => refuse(e.to_string()).to_string(),
    }
}

/// Project cost calculation (`solvarium-opt::compute_costs`).
#[wasm_bindgen]
pub fn compute_costs_wasm(project_json: &str, plan_json: &str) -> String {
    let v: Value = match serde_json::from_str(project_json) {
        Ok(v) => v,
        Err(e) => return refuse(format!("bad costs project JSON ({e})")).to_string(),
    };
    let (p, c) = match solvarium_opt::from_json(&v) {
        Ok(x) => x,
        Err(e) => return refuse(e.to_string()).to_string(),
    };
    let plan: Value = match serde_json::from_str(plan_json) {
        Ok(x) => x,
        Err(e) => return refuse(format!("bad costs plan JSON ({e})")).to_string(),
    };
    let makespan = plan.get("makespan").and_then(Value::as_i64).unwrap_or(0);
    let makespan_wd = plan.get("makespanWd").and_then(Value::as_i64).unwrap_or(0);
    let usage: Vec<Vec<i16>> = plan
        .get("usage")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .map(|row| {
                    row.as_array()
                        .map(|r| r.iter().map(|x| x.as_i64().unwrap_or(0) as i16).collect())
                        .unwrap_or_default()
                })
                .collect()
        })
        .unwrap_or_default();
    match solvarium_opt::compute_costs(&p, &c, makespan, makespan_wd, &usage) {
        Ok(costs) => {
            let idle_by_res: serde_json::Map<String, Value> = p
                .resources
                .iter()
                .zip(costs.idle_by_res.iter())
                .map(|(r, ic)| {
                    (
                        r.id.clone(),
                        json!({
                            "peak": ic.peak,
                            "idleUnitDays": ic.idle_unit_days,
                            "cost": ic.cost,
                        }),
                    )
                })
                .collect();
            json!({
                "ok": true,
                "timeCost": costs.time_cost,
                "idleCost": costs.idle_cost,
                "penalty": costs.penalty,
                "total": costs.total,
                "idleByRes": Value::Object(idle_by_res),
                "lateWd": costs.late_wd,
            })
            .to_string()
        }
        Err(e) => refuse(e.to_string()).to_string(),
    }
}

/// Removal-based drag table (`solvarium-opt::drag_table`, CPM and AIRL modes).
#[wasm_bindgen]
pub fn compute_drag_table_wasm(project_json: &str, mode: &str, order_json: &str) -> String {
    let v: Value = match serde_json::from_str(project_json) {
        Ok(v) => v,
        Err(e) => return refuse(format!("bad drag project JSON ({e})")).to_string(),
    };
    if too_big(&v) {
        return refuse("horizon too large for WASM memory".into()).to_string();
    }
    let (p, c) = match solvarium_opt::from_json(&v) {
        Ok(x) => x,
        Err(e) => return refuse(e.to_string()).to_string(),
    };
    let dmode = if mode == "airl" {
        solvarium_opt::DragMode::Airl
    } else {
        solvarium_opt::DragMode::Cpm
    };
    let order_opt: Option<Vec<usize>> = if order_json.is_empty() || order_json == "null" {
        None
    } else {
        let ids: Vec<String> = match serde_json::from_str(order_json) {
            Ok(o) => o,
            Err(e) => return refuse(format!("bad drag order JSON ({e})")).to_string(),
        };
        let mut id_to_idx = std::collections::HashMap::with_capacity(p.activities.len());
        for (i, a) in p.activities.iter().enumerate() {
            id_to_idx.insert(a.id.as_str(), i);
        }
        let mut prio = Vec::with_capacity(ids.len());
        for id in &ids {
            let Some(&idx) = id_to_idx.get(id.as_str()) else {
                return refuse(format!("unknown activity id {id}")).to_string();
            };
            prio.push(idx);
        }
        Some(prio)
    };
    match solvarium_opt::drag_table(&p, c.day_cost, dmode, order_opt.as_deref()) {
        Ok(rows) => {
            let out: Vec<Value> = rows
                .iter()
                .map(|r| {
                    json!({
                        "id": p.activities[r.act].id,
                        "dur": r.dur,
                        "withDur": r.with_dur,
                        "withoutDur": r.without_dur,
                        "withWd": r.with_wd,
                        "withoutWd": r.without_wd,
                        "drag": r.drag,
                        "dragWd": r.drag_wd,
                        "dragCost": r.drag_cost,
                        "critical": r.critical,
                        "float": r.float,
                    })
                })
                .collect();
            json!({ "ok": true, "rows": out }).to_string()
        }
        Err(e) => refuse(e.to_string()).to_string(),
    }
}

/// Solvarium Field report cores (`solvarium-field::run`: `util`, `downtime`, `gates`, `ocr`).
#[wasm_bindgen]
pub fn field_core(name: &str, input: &str) -> String {
    let v: Value = match serde_json::from_str(input) {
        Ok(v) => v,
        Err(e) => return refuse(format!("bad field input ({e})")).to_string(),
    };
    match solvarium_field::run(name, &v) {
        Ok(out) => json!({ "rows": [out] }).to_string(),
        Err(e) => refuse(format!("field_core {name} failed ({e})")).to_string(),
    }
}

/// Rule Book: computes working-day duration and optional manhours from a daily productivity norm.
#[wasm_bindgen]
pub fn rulebook_compute_norm_duration(input: &str) -> String {
    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct In {
        quantity: f64,
        #[serde(default)]
        rate_per_day: Option<f64>,
        #[serde(default = "default_crews")]
        crews: f64,
        #[serde(default)]
        hours_per_day: Option<f64>,
        #[serde(default)]
        crew_size: Option<f64>,
    }
    fn default_crews() -> f64 {
        1.0
    }
    let parsed: In = match serde_json::from_str(input) {
        Ok(v) => v,
        Err(e) => return refuse(format!("bad rulebook norm input ({e})")).to_string(),
    };
    let out = solvarium_core::rulebook::compute_norm_duration(
        parsed.quantity,
        parsed.rate_per_day,
        parsed.crews,
        parsed.hours_per_day,
        parsed.crew_size,
    );
    serde_json::to_string(&out).unwrap_or_else(|e| refuse(e.to_string()).to_string())
}

/// Rule Book: applies daily-rate productivity norms to activities in batch.
#[wasm_bindgen]
pub fn rulebook_apply_norm_durations(input: &str) -> String {
    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct In {
        activities: Vec<solvarium_core::rulebook::RulebookActivityInput>,
        norm_rows: Vec<solvarium_core::rulebook::NormRowInput>,
    }
    let parsed: In = match serde_json::from_str(input) {
        Ok(v) => v,
        Err(e) => return refuse(format!("bad rulebook batch norm input ({e})")).to_string(),
    };
    let out = solvarium_core::rulebook::apply_norm_durations_to_activities(
        &parsed.activities,
        &parsed.norm_rows,
    );
    serde_json::to_string(&out).unwrap_or_else(|e| refuse(e.to_string()).to_string())
}

/// Rule Book: applies a WBS template in replace or branch mode while strictly preserving codes.
#[wasm_bindgen]
pub fn rulebook_apply_wbs_template(input: &str) -> String {
    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct In {
        #[serde(default)]
        existing_phases: Vec<solvarium_core::rulebook::WbsPhaseNode>,
        template_rows: Vec<solvarium_core::rulebook::WbsTemplateRow>,
        #[serde(default)]
        options: solvarium_core::rulebook::WbsTemplateOptions,
    }
    let parsed: In = match serde_json::from_str(input) {
        Ok(v) => v,
        Err(e) => return refuse(format!("bad rulebook WBS template input ({e})")).to_string(),
    };
    let out = solvarium_core::rulebook::apply_wbs_template(
        &parsed.existing_phases,
        &parsed.template_rows,
        &parsed.options,
    );
    serde_json::to_string(&out).unwrap_or_else(|e| refuse(e.to_string()).to_string())
}

/// Rule Book: validates provenance and credit-rule weights, then merges a bundle idempotently.
#[wasm_bindgen]
pub fn rulebook_validate_and_merge(input: &str) -> String {
    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct In {
        #[serde(default)]
        existing_state: solvarium_core::rulebook::RulebookState,
        bundle: solvarium_core::rulebook::RulebookBundle,
    }
    let parsed: In = match serde_json::from_str(input) {
        Ok(v) => v,
        Err(e) => return refuse(format!("bad rulebook merge input ({e})")).to_string(),
    };
    let out = solvarium_core::rulebook::validate_and_merge_rulebook(
        &parsed.existing_state,
        &parsed.bundle,
    );
    serde_json::to_string(&out).unwrap_or_else(|e| refuse(e.to_string()).to_string())
}
