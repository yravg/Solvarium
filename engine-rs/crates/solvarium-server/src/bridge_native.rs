//! Native pure-Rust MCP bridge tool worker (`NativeBridgeWorker`) for `solvarium-bridge`.
//!
//! Uses `crate::jsvalue::JsValue` for exact JSON key-order parity with `server/bridge/mcp.mjs`,
//! `solvarium_cpm` + `solvarium_airl` + `solvarium_rcpsp` for scheduling/optimization, and
//! embedded 1.8.0 tool metadata (`data/bridge-tools.json`) + `j30` dataset (`data/bridge-j30.json`)
//! with zero Node/JS subprocesses.

use crate::bridge::{BRIDGE_MCP_PROTOCOLS, BRIDGE_VERSION, KeyStore, WorkerReply};
use crate::crypto;
use crate::jsvalue::{JsValue, parse as parse_jsv};
use jiff::ToSpan;
use jiff::civil::Date;
use serde_json::Value;
use solvarium_core::Calendar;
use solvarium_cpm::{
    Activity as CpmActivity, Cpm, Link as CpmLink, LinkType, Project as CpmProject,
    Resource as CpmResource,
};
use std::collections::{BTreeSet, BinaryHeap, HashMap, HashSet};
use std::path::{Path, PathBuf};

const BRIDGE_TOOLS_JSON: &str = include_str!("../data/bridge-tools.json");
const BRIDGE_J30_JSON: &str = include_str!("../data/bridge-j30.json");
const DEFAULT_START: &str = "2024-07-15";

const BRIDGE_INSTRUCTIONS: &str = "Solvarium scheduling engine. From any app, the quickest call is solv.plan.solve: one JSON plan (start, tasks, links, resources, calendar) in, the CPM and the resource-constrained schedule out, nothing stored (solv.plan.stage keeps it for the tools below). Or stage a schedule with solv.project.import (P6 XER, MS Project XML, Excel, CSV, Spider, PSPLIB, or a demo dataset), then analyse it by its project id: solv.schedule.cpm / level / optimize / drag / health, solv.risk.montecarlo, solv.changeset.preview. For many what-if scenarios: solv.scenario.generate (factors x options) then run / rank / book, or solv.scenario.study in one call; the book is an Excel workbook with one vessel-Gantt sheet per scenario. Generative scheduling: solv.gen.generate builds a realistic project for an industry, solv.gen.enrich proposes what a sparse one is missing, solv.gen.evaluate scores realism. P6 CRUD & Playbooks: solv.activity.*, solv.assignment.*, solv.calendar.*, solv.step.*, solv.progress.*, solv.baseline.*, solv.globalchange.run, transactional solv.changes.apply (solvarium-changes/1 with dryRun/recalculate/meta), and solv.playbook.list / get. Product knowledge for other apps: solv.catalog.summary / regions / search / get / shell expose the feature registry, UI surface map, and the full workspace shell atlas (rail, menus, ribbon, left/right/bottom panels, docks). solv.chart.items gives items for yra.chart.create (yraverageMilestone). Nothing here changes a source file; staged copies live in the bridge workspace.";

fn obj(pairs: Vec<(&str, JsValue)>) -> JsValue {
    JsValue::Obj(pairs.into_iter().map(|(k, v)| (k.to_string(), v)).collect())
}

fn now_iso_str() -> String {
    jiff::Timestamp::now().to_string()
}

fn order_to_indices(acts: &[StagedAct], order: &[String]) -> Vec<usize> {
    let idx: HashMap<&str, usize> = acts
        .iter()
        .enumerate()
        .map(|(i, a)| (a.id.as_str(), i))
        .collect();
    order
        .iter()
        .filter_map(|id| idx.get(id.as_str()).copied())
        .collect()
}

fn jsv_from_serde(v: &Value) -> JsValue {
    match v {
        Value::Null => JsValue::Null,
        Value::Bool(b) => JsValue::Bool(*b),
        Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                JsValue::Num(i as f64)
            } else {
                JsValue::Num(n.as_f64().unwrap_or(0.0))
            }
        }
        Value::String(s) => JsValue::Str(s.clone()),
        Value::Array(a) => JsValue::Arr(a.iter().map(jsv_from_serde).collect()),
        Value::Object(m) => JsValue::Obj(
            m.iter()
                .map(|(k, val)| (k.clone(), jsv_from_serde(val)))
                .collect(),
        ),
    }
}

fn jsv_str(s: impl Into<String>) -> JsValue {
    JsValue::Str(s.into())
}

fn jsv_i64(n: i64) -> JsValue {
    JsValue::Num(n as f64)
}

fn jsv_f64(n: f64) -> JsValue {
    JsValue::Num(n)
}

fn jsv_bool(b: bool) -> JsValue {
    JsValue::Bool(b)
}

pub(crate) fn rpc_ok(id: &Value, result: JsValue) -> String {
    obj(vec![
        ("jsonrpc", jsv_str("2.0")),
        ("id", jsv_from_serde(id)),
        ("result", result),
    ])
    .stringify()
}

pub(crate) fn rpc_error(id: &Value, code: i64, message: &str) -> String {
    obj(vec![
        ("jsonrpc", jsv_str("2.0")),
        ("id", jsv_from_serde(id)),
        (
            "error",
            obj(vec![("code", jsv_i64(code)), ("message", jsv_str(message))]),
        ),
    ])
    .stringify()
}

fn tool_ok(id: &Value, data: JsValue, structured: bool) -> String {
    let text = data.stringify();
    let mut fields = vec![
        (
            "content",
            JsValue::Arr(vec![obj(vec![
                ("type", jsv_str("text")),
                ("text", jsv_str(text)),
            ])]),
        ),
        ("isError", jsv_bool(false)),
    ];
    if structured {
        fields.push(("structuredContent", data));
    }
    rpc_ok(id, obj(fields))
}

fn tool_err(id: &Value, code: &str, message: &str) -> String {
    rpc_ok(
        id,
        obj(vec![
            (
                "content",
                JsValue::Arr(vec![obj(vec![
                    ("type", jsv_str("text")),
                    ("text", jsv_str(format!("{code}: {message}"))),
                ])]),
            ),
            ("isError", jsv_bool(true)),
        ]),
    )
}

fn progress_note(token: &Value, progress: i64, total: i64, message: &str) -> String {
    let mut params = vec![
        ("progressToken", jsv_from_serde(token)),
        ("progress", jsv_i64(progress)),
        ("total", jsv_i64(total)),
    ];
    if !message.is_empty() {
        params.push(("message", jsv_str(message)));
    }
    obj(vec![
        ("jsonrpc", jsv_str("2.0")),
        ("method", jsv_str("notifications/progress")),
        ("params", obj(params)),
    ])
    .stringify()
}

fn parse_iso_date(s: &str) -> Option<Date> {
    let p = s.get(0..10)?;
    p.parse::<Date>().ok()
}

fn add_days_iso(start: &str, days: i64) -> String {
    let Some(d) = parse_iso_date(start) else {
        return start.to_string();
    };
    let shifted = d.checked_add(days.days()).unwrap_or(d);
    format!(
        "{:04}-{:02}-{:02}",
        shifted.year(),
        shifted.month(),
        shifted.day()
    )
}

fn days_between_iso(start: &str, end: &str) -> i64 {
    let (Some(a), Some(b)) = (parse_iso_date(start), parse_iso_date(end)) else {
        return 0;
    };
    i64::from((b - a).get_days())
}

fn day0_of_iso(start: &str) -> u8 {
    let Some(d) = parse_iso_date(start) else {
        return 0;
    };
    // Monday=0..Sunday=6
    (d.weekday().to_monday_zero_offset()) as u8
}

#[derive(Clone)]
struct StagedAct {
    id: String,
    name: String,
    wbs: String,
    dur: i64,
    cal: String,
    preds: Vec<CpmLink>,
    req: Vec<(String, i64)>,
}

#[derive(Clone)]
struct StagedRes {
    id: String,
    name: String,
    cap: i64,
}

#[derive(Clone)]
struct StagedProject {
    id: String,
    name: String,
    format: String,
    start_date: String,
    created: String,
    horizon: i32,
    default_cal: String,
    calendars: Vec<Calendar>,
    resources: Vec<StagedRes>,
    activities: Vec<StagedAct>,
    order: Option<Vec<String>>,
}

impl StagedProject {
    fn to_cpm_project(&self) -> CpmProject {
        CpmProject {
            horizon: self.horizon,
            default_cal: self.default_cal.clone(),
            calendars: self.calendars.clone(),
            resources: self
                .resources
                .iter()
                .map(|r| CpmResource {
                    id: r.id.clone(),
                    cap: r.cap as f64,
                })
                .collect(),
            activities: self
                .activities
                .iter()
                .map(|a| CpmActivity {
                    id: a.id.clone(),
                    dur: a.dur,
                    cal: Some(a.cal.clone()),
                    preds: a.preds.clone(),
                    req: a.req.clone(),
                })
                .collect(),
        }
    }

    fn summary_jsv(&self) -> JsValue {
        obj(vec![
            ("id", jsv_str(&self.id)),
            ("name", jsv_str(&self.name)),
            ("format", jsv_str(&self.format)),
            ("activities", jsv_i64(self.activities.len() as i64)),
            ("resources", jsv_i64(self.resources.len() as i64)),
            ("startDate", jsv_str(&self.start_date)),
            ("dataDate", JsValue::Null),
            ("created", jsv_str(&self.created)),
            ("parent", JsValue::Null),
            ("note", JsValue::Null),
        ])
    }

    fn has_resource_demand(&self) -> bool {
        self.activities
            .iter()
            .any(|a| a.dur > 0 && a.req.iter().any(|(_, u)| *u > 0))
    }

    fn default_calendar(&self) -> Option<&Calendar> {
        self.calendars
            .iter()
            .find(|c| c.id == self.default_cal)
            .or_else(|| self.calendars.first())
    }
}

fn parse_link_spec(v: &Value, ids: &HashSet<String>) -> Result<CpmLink, String> {
    if let Some(s) = v.as_str() {
        if ids.contains(s) {
            return Ok(CpmLink {
                id: s.to_string(),
                kind: LinkType::Fs,
                lag: 0,
            });
        }
        if let Some(pos) = s.rfind(':') {
            let lhs = &s[..pos];
            let rhs = &s[pos + 1..];
            let (kind, rest) = if let Some(r) = rhs.strip_prefix("FS") {
                (LinkType::Fs, r)
            } else if let Some(r) = rhs.strip_prefix("SS") {
                (LinkType::Ss, r)
            } else if let Some(r) = rhs.strip_prefix("FF") {
                (LinkType::Ff, r)
            } else if let Some(r) = rhs.strip_prefix("SF") {
                (LinkType::Sf, r)
            } else {
                (LinkType::Fs, rhs)
            };
            let lag = if rest.is_empty() {
                0
            } else {
                rest.parse::<i64>().unwrap_or(0)
            };
            return Ok(CpmLink {
                id: lhs.to_string(),
                kind,
                lag,
            });
        }
        return Ok(CpmLink {
            id: s.to_string(),
            kind: LinkType::Fs,
            lag: 0,
        });
    }
    let on = v
        .get("on")
        .and_then(Value::as_str)
        .ok_or_else(|| "link missing on".to_string())?;
    let kind = match v.get("type").and_then(Value::as_str).unwrap_or("FS") {
        "SS" => LinkType::Ss,
        "FF" => LinkType::Ff,
        "SF" => LinkType::Sf,
        _ => LinkType::Fs,
    };
    let lag = v.get("lag").and_then(Value::as_i64).unwrap_or(0);
    Ok(CpmLink {
        id: on.to_string(),
        kind,
        lag,
    })
}

fn build_cal_from_json(
    id: &str,
    c: Option<&Value>,
    start: &str,
    day0: u8,
    horizon: i32,
) -> Calendar {
    let mut week = [true, true, true, true, true, false, false];
    let mut non_work = Vec::new();
    let mut work = Vec::new();
    if let Some(cv) = c {
        if let Some(arr) = cv.get("workweek").and_then(Value::as_array)
            && arr.len() == 7
        {
            for (i, w) in arr.iter().enumerate() {
                week[i] = w.as_i64().unwrap_or(0) != 0;
            }
        }
        if let Some(arr) = cv.get("holidays").and_then(Value::as_array) {
            for d in arr {
                if let Some(ds) = d.as_str() {
                    non_work.push(days_between_iso(start, ds) as i32);
                }
            }
        }
        if let Some(arr) = cv.get("workdays").and_then(Value::as_array) {
            for d in arr {
                if let Some(ds) = d.as_str() {
                    work.push(days_between_iso(start, ds) as i32);
                }
            }
        }
    }
    Calendar::with_exceptions(id, id, week, usize::from(day0), horizon, &non_work, &work)
}

fn plan_to_staged(plan: &Value, id: String, format: &str) -> Result<StagedProject, String> {
    let start = plan
        .get("start")
        .and_then(Value::as_str)
        .ok_or_else(|| "plan.start is required".to_string())?
        .to_string();
    let name = plan
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or("Plan")
        .to_string();
    let tasks = plan
        .get("tasks")
        .and_then(Value::as_array)
        .ok_or_else(|| "plan.tasks is required".to_string())?;
    let mut ids = HashSet::with_capacity(tasks.len());
    let mut work_sum = 0i64;
    for t in tasks {
        let tid = t
            .get("id")
            .and_then(Value::as_str)
            .ok_or_else(|| "task missing id".to_string())?;
        if !ids.insert(tid.to_string()) {
            return Err(format!("task id {tid} is used twice"));
        }
        work_sum += t.get("duration").and_then(Value::as_i64).unwrap_or(0);
    }
    let horizon = (((work_sum as f64) * 1.5).ceil() as i32 + 60).clamp(60, 80_000);
    let day0 = day0_of_iso(&start);
    let mut calendars = vec![build_cal_from_json(
        "std",
        plan.get("calendar"),
        &start,
        day0,
        horizon,
    )];
    if let Some(cmap) = plan.get("calendars").and_then(Value::as_object) {
        for (cid, cv) in cmap {
            calendars.push(build_cal_from_json(cid, Some(cv), &start, day0, horizon));
        }
    }
    let mut resources = Vec::new();
    if let Some(rlist) = plan.get("resources").and_then(Value::as_array) {
        for r in rlist {
            let rid = r
                .get("id")
                .and_then(Value::as_str)
                .ok_or_else(|| "resource missing id".to_string())?;
            let rname = r.get("name").and_then(Value::as_str).unwrap_or(rid);
            let cap = r.get("capacity").and_then(Value::as_i64).unwrap_or(0);
            resources.push(StagedRes {
                id: rid.to_string(),
                name: rname.to_string(),
                cap,
            });
        }
    }
    let mut activities = Vec::with_capacity(tasks.len());
    for t in tasks {
        let tid = t.get("id").and_then(Value::as_str).unwrap_or("");
        let tname = t.get("name").and_then(Value::as_str).unwrap_or(tid);
        let dur = t.get("duration").and_then(Value::as_i64).unwrap_or(0);
        let wbs = t.get("wbs").and_then(Value::as_str).unwrap_or("");
        let cal = t.get("calendar").and_then(Value::as_str).unwrap_or("std");
        let mut preds = Vec::new();
        if let Some(deps) = t.get("depends").and_then(Value::as_array) {
            for l in deps {
                preds.push(parse_link_spec(l, &ids)?);
            }
        }
        let mut req = Vec::new();
        if let Some(rmap) = t.get("resources").and_then(Value::as_object) {
            for (rk, rv) in rmap {
                let u = rv.as_i64().unwrap_or(0);
                if u > 0 {
                    req.push((rk.clone(), u));
                }
            }
        }
        activities.push(StagedAct {
            id: tid.to_string(),
            name: tname.to_string(),
            wbs: wbs.to_string(),
            dur,
            cal: cal.to_string(),
            preds,
            req,
        });
    }
    Ok(StagedProject {
        id,
        name,
        format: format.to_string(),
        start_date: start,
        created: now_iso_str(),
        horizon,
        default_cal: "std".to_string(),
        calendars,
        resources,
        activities,
        order: None,
    })
}

fn build_j30_staged(id: String, name: &str, start_date: &str) -> Result<StagedProject, String> {
    let v: Value =
        serde_json::from_str(BRIDGE_J30_JSON).map_err(|e| format!("bad embedded j30: {e}"))?;
    let horizon = v.get("horizon").and_then(Value::as_i64).unwrap_or(158) as i32;
    let default_cal = v
        .get("defaultCal")
        .and_then(Value::as_str)
        .unwrap_or("all7")
        .to_string();
    let cal = Calendar::new(&default_cal, "Continuous", [true; 7], 0, horizon);
    let mut resources = Vec::new();
    if let Some(arr) = v.get("resources").and_then(Value::as_array) {
        for r in arr {
            resources.push(StagedRes {
                id: r
                    .get("id")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string(),
                name: r
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string(),
                cap: r.get("cap").and_then(Value::as_i64).unwrap_or(0),
            });
        }
    }
    let mut activities = Vec::new();
    if let Some(arr) = v.get("activities").and_then(Value::as_array) {
        for a in arr {
            let mut preds = Vec::new();
            if let Some(ps) = a.get("preds").and_then(Value::as_array) {
                for p in ps {
                    preds.push(CpmLink {
                        id: p
                            .get("id")
                            .and_then(Value::as_str)
                            .unwrap_or("")
                            .to_string(),
                        kind: LinkType::Fs,
                        lag: p.get("lag").and_then(Value::as_i64).unwrap_or(0),
                    });
                }
            }
            let mut req = Vec::new();
            if let Some(rm) = a.get("req").and_then(Value::as_object) {
                for (rk, rv) in rm {
                    let u = rv.as_i64().unwrap_or(0);
                    if u > 0 {
                        req.push((rk.clone(), u));
                    }
                }
            }
            activities.push(StagedAct {
                id: a
                    .get("id")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string(),
                name: a
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string(),
                wbs: a
                    .get("wbs")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string(),
                dur: a.get("dur").and_then(Value::as_i64).unwrap_or(0),
                cal: a
                    .get("cal")
                    .and_then(Value::as_str)
                    .unwrap_or(&default_cal)
                    .to_string(),
                preds,
                req,
            });
        }
    }
    Ok(StagedProject {
        id,
        name: name.to_string(),
        format: "dataset".to_string(),
        start_date: start_date.to_string(),
        created: now_iso_str(),
        horizon,
        default_cal,
        calendars: vec![cal],
        resources,
        activities,
        order: None,
    })
}

struct RcpspRun {
    engine: String,
    backend: String,
    reason: String,
    verified: bool,
    zero_demand: bool,
    proven_optimal: bool,
    makespan: i64,
    lower_bound: i64,
    schedules: u64,
    schedules_to_best: u64,
    features: JsValue,
    order: Vec<String>,
    start: HashMap<String, i64>,
    finish: HashMap<String, i64>,
}

fn run_solve_auto(
    proj: &StagedProject,
    cpm: &Cpm,
    req_engine: &str,
    schedules: u64,
    seed: u32,
) -> Result<RcpspRun, String> {
    let m = proj.activities.len();
    if !proj.has_resource_demand() {
        let mut order: Vec<String> = proj.activities.iter().map(|a| a.id.clone()).collect();
        // Sort by CPM start then id (matching makeOrder LST on simple chains)
        let idx_map: HashMap<&str, usize> = proj
            .activities
            .iter()
            .enumerate()
            .map(|(i, a)| (a.id.as_str(), i))
            .collect();
        order.sort_by(|a, b| {
            let ia = idx_map[a.as_str()];
            let ib = idx_map[b.as_str()];
            cpm.ls[ia].cmp(&cpm.ls[ib]).then_with(|| ia.cmp(&ib))
        });
        let mut start = HashMap::with_capacity(m);
        let mut finish = HashMap::with_capacity(m);
        for (i, a) in proj.activities.iter().enumerate() {
            start.insert(a.id.clone(), cpm.s[i]);
            finish.insert(a.id.clone(), cpm.ef[i]);
        }
        return Ok(RcpspRun {
            engine: "airl-opt".to_string(),
            backend: "js".to_string(),
            reason: "zero resource demand (CPM earliest-start schedule is proven optimal)"
                .to_string(),
            verified: true,
            zero_demand: true,
            proven_optimal: true,
            makespan: cpm.makespan,
            lower_bound: cpm.makespan,
            schedules: 1,
            schedules_to_best: 1,
            features: obj(vec![
                ("n", jsv_i64(m as i64)),
                ("k", jsv_i64(proj.resources.len() as i64)),
                ("disjunctive", jsv_bool(false)),
            ]),
            order,
            start,
            finish,
        });
    }

    // Build solvarium_rcpsp::Instance matching solvarium-wasm/src/lib.rs::solve_auto_json
    let k = proj.resources.len();
    let mut res_idx = HashMap::with_capacity(k);
    let mut cap = Vec::with_capacity(k);
    for (r, rv) in proj.resources.iter().enumerate() {
        res_idx.insert(rv.id.as_str(), r);
        cap.push(rv.cap);
    }
    let n = m + 2;
    let sink = n - 1;
    let mut act_idx = HashMap::with_capacity(m);
    let mut dur = vec![0i64; n];
    let mut req = vec![0i64; n * k];
    for (i, a) in proj.activities.iter().enumerate() {
        let j = i + 1;
        act_idx.insert(a.id.as_str(), j);
        dur[j] = a.dur;
        for (rk, rv) in &a.req {
            if let Some(&r) = res_idx.get(rk.as_str()) {
                req[j * k + r] = *rv;
            }
        }
    }
    let mut pred = vec![Vec::new(); n];
    let mut succ = vec![Vec::new(); n];
    let mut has_pred = vec![false; n];
    let mut has_succ = vec![false; n];
    for (i, a) in proj.activities.iter().enumerate() {
        let v = i + 1;
        for l in &a.preds {
            if let Some(&u) = act_idx.get(l.id.as_str())
                && !pred[v].contains(&u)
            {
                pred[v].push(u);
                succ[u].push(v);
                has_pred[v] = true;
                has_succ[u] = true;
            }
        }
    }
    for j in 1..=m {
        if !has_pred[j] {
            pred[j].push(0);
            succ[0].push(j);
        }
        if !has_succ[j] {
            succ[j].push(sink);
            pred[sink].push(j);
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
    let b = solvarium_rcpsp::bounds(&inst);
    let opts = solvarium_rcpsp::SolverOpts {
        seed,
        schedules: schedules.clamp(1, 200_000),
        target: b.best,
    };
    let (engine_kind, reason, features, sol) = match req_engine {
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
    };
    let verified = solvarium_rcpsp::verify(&inst, &sol.start) == Ok(sol.makespan);
    let mut topo_deg: Vec<usize> = inst.pred.iter().map(Vec::len).collect();
    let mut heap = BinaryHeap::with_capacity(n);
    for (i, &d) in topo_deg.iter().enumerate() {
        if d == 0 {
            heap.push(std::cmp::Reverse((sol.start[i], i)));
        }
    }
    let mut order = Vec::with_capacity(m);
    while let Some(std::cmp::Reverse((_, u))) = heap.pop() {
        if u >= 1 && u <= m {
            order.push(proj.activities[u - 1].id.clone());
        }
        for &v in &inst.succ[u] {
            topo_deg[v] -= 1;
            if topo_deg[v] == 0 {
                heap.push(std::cmp::Reverse((sol.start[v], v)));
            }
        }
    }
    let mut start = HashMap::with_capacity(m);
    let mut finish = HashMap::with_capacity(m);
    for (i, a) in proj.activities.iter().enumerate() {
        let s0 = sol.start[i + 1];
        start.insert(a.id.clone(), s0);
        finish.insert(a.id.clone(), s0 + a.dur);
    }
    let feat_jsv = obj(vec![
        ("disjunctive", jsv_bool(features.disjunctive)),
        ("k", jsv_i64(features.k as i64)),
        ("n", jsv_i64(features.n as i64)),
        ("networkComplexity", jsv_f64(features.network_complexity)),
        ("resourceFactor", jsv_f64(features.resource_factor)),
        ("unitCapShare", jsv_f64(features.unit_cap_share)),
    ]);
    Ok(RcpspRun {
        engine: engine_kind.as_str().to_string(),
        backend: "wasm".to_string(),
        reason: reason.to_string(),
        verified,
        zero_demand: false,
        proven_optimal: sol.makespan == b.best,
        makespan: sol.makespan,
        lower_bound: b.best,
        schedules: sol.schedules,
        schedules_to_best: sol.schedules_to_best,
        features: feat_jsv,
        order,
        start,
        finish,
    })
}

fn peak_usage(u: &[i16]) -> f64 {
    let m = u.iter().copied().max().unwrap_or(0);
    f64::from(m)
}

fn solve_plan_jsv(plan: &Value, options: &Value) -> Result<JsValue, String> {
    let staged = plan_to_staged(plan, "p-00000000".to_string(), "plan")?;
    let cpm_proj = staged.to_cpm_project();
    let cpm = solvarium_cpm::solve_cpm(&cpm_proj).map_err(|e| e.to_string())?;
    let level_opt = options
        .get("level")
        .and_then(Value::as_bool)
        .unwrap_or(true);
    let needs = level_opt && staged.has_resource_demand();

    let mut lev_engine: Option<String> = None;
    let mut lev_makespan = 0i64;
    let mut lev_makespan_wd = 0i64;
    let mut lev_s: HashMap<String, i64> = HashMap::new();
    let mut lev_f: HashMap<String, i64> = HashMap::new();
    let mut lev_usage: Vec<Vec<i16>> = Vec::new();

    if needs {
        if let Some(eng) = options.get("engine").and_then(Value::as_str) {
            let scheds = options
                .get("schedules")
                .and_then(Value::as_u64)
                .unwrap_or(2000);
            let seed = options.get("seed").and_then(Value::as_u64).unwrap_or(12) as u32;
            let auto = run_solve_auto(&staged, &cpm, eng, scheds, seed)?;
            let order_idx = order_to_indices(&staged.activities, &auto.order);
            let airl_res = solvarium_airl::airl(&cpm_proj, &order_idx).ok();
            if let Some(rep) = airl_res
                && rep.makespan == auto.makespan
            {
                lev_makespan = rep.makespan;
                lev_makespan_wd = rep.makespan_wd;
                for (i, a) in staged.activities.iter().enumerate() {
                    lev_s.insert(a.id.clone(), rep.s[i]);
                    lev_f.insert(a.id.clone(), rep.f[i]);
                }
                lev_usage = rep.usage;
            } else {
                lev_makespan = auto.makespan;
                lev_makespan_wd = staged
                    .default_calendar()
                    .map(|c| c.wd_before(auto.makespan))
                    .unwrap_or(auto.makespan);
                lev_s = auto.start;
                lev_f = auto.finish;
                let len = (staged.horizon as usize) + 2;
                let mut u = vec![vec![0i16; len]; staged.resources.len()];
                let rmap: HashMap<&str, usize> = staged
                    .resources
                    .iter()
                    .enumerate()
                    .map(|(i, r)| (r.id.as_str(), i))
                    .collect();
                for a in &staged.activities {
                    let s0 = *lev_s.get(&a.id).unwrap_or(&0);
                    let f0 = *lev_f.get(&a.id).unwrap_or(&s0);
                    for (rk, rv) in &a.req {
                        if *rv > 0
                            && let Some(&ri) = rmap.get(rk.as_str())
                        {
                            for t in s0..f0 {
                                if t >= 0 && (t as usize) < len {
                                    u[ri][t as usize] =
                                        u[ri][t as usize].saturating_add(*rv as i16);
                                }
                            }
                        }
                    }
                }
                lev_usage = u;
            }
            lev_engine = Some(auto.engine);
        } else {
            let rule_str = options.get("rule").and_then(Value::as_str).unwrap_or("LST");
            let order_idx: Vec<usize> = (0..staged.activities.len()).collect();
            let rep = solvarium_airl::airl(&cpm_proj, &order_idx).map_err(|e| e.to_string())?;
            lev_makespan = rep.makespan;
            lev_makespan_wd = rep.makespan_wd;
            for (i, a) in staged.activities.iter().enumerate() {
                lev_s.insert(a.id.clone(), rep.s[i]);
                lev_f.insert(a.id.clone(), rep.f[i]);
            }
            lev_usage = rep.usage;
            lev_engine = Some(format!("airl-{rule_str}"));
        }
    }

    let start_iso = &staged.start_date;
    let d_fn = |day: i64| add_days_iso(start_iso, day);
    let fin_fn = |s: i64, f: i64| d_fn(s.max(f - 1));

    struct TaskRow {
        start: String,
        id: String,
        critical: bool,
        jsv: JsValue,
    }
    let mut task_rows = Vec::with_capacity(staged.activities.len());
    for (i, a) in staged.activities.iter().enumerate() {
        let end_ms = a.dur == 0
            && a.preds
                .iter()
                .any(|l| matches!(l.kind, LinkType::Fs | LinkType::Ff));
        let s_date = |s: i64| d_fn(if end_ms { (s - 1).max(0) } else { s });
        let f_date = |s: i64, f: i64| {
            if a.dur == 0 { s_date(s) } else { fin_fn(s, f) }
        };
        let st = s_date(cpm.s[i]);
        let fi = f_date(cpm.s[i], cpm.ef[i]);
        let ls = s_date(cpm.ls[i]);
        let lf = f_date(cpm.ls[i], cpm.lf[i]);
        let crit = cpm.critical[i];
        let mut fields = vec![
            ("id", jsv_str(&a.id)),
            ("name", jsv_str(&a.name)),
            ("wbs", jsv_str(&a.wbs)),
            ("duration", jsv_i64(a.dur)),
            ("milestone", jsv_bool(a.dur == 0)),
            ("start", jsv_str(&st)),
            ("finish", jsv_str(&fi)),
            ("lateStart", jsv_str(&ls)),
            ("lateFinish", jsv_str(&lf)),
            ("totalFloat", jsv_i64(cpm.tf[i])),
            ("critical", jsv_bool(crit)),
        ];
        if lev_engine.is_some() {
            let ls0 = *lev_s.get(&a.id).unwrap_or(&0);
            let lf0 = *lev_f.get(&a.id).unwrap_or(&ls0);
            fields.push(("levelledStart", jsv_str(s_date(ls0))));
            fields.push(("levelledFinish", jsv_str(f_date(ls0, lf0))));
            fields.push(("levelDelay", jsv_i64(ls0 - cpm.s[i])));
        }
        task_rows.push(TaskRow {
            start: st,
            id: a.id.clone(),
            critical: crit,
            jsv: obj(fields),
        });
    }
    task_rows.sort_by(|x, y| x.start.cmp(&y.start).then_with(|| x.id.cmp(&y.id)));
    let critical: Vec<JsValue> = task_rows
        .iter()
        .filter(|t| t.critical)
        .map(|t| jsv_str(&t.id))
        .collect();
    let tasks_jsv: Vec<JsValue> = task_rows.into_iter().map(|t| t.jsv).collect();

    let mut res_jsv = Vec::with_capacity(staged.resources.len());
    for (ri, r) in staged.resources.iter().enumerate() {
        let peak_cpm = cpm.usage.get(ri).map(|u| peak_usage(u)).unwrap_or(0.0);
        let peak_lev = if lev_engine.is_some() {
            jsv_f64(lev_usage.get(ri).map(|u| peak_usage(u)).unwrap_or(0.0))
        } else {
            JsValue::Null
        };
        let ovs: Vec<JsValue> = cpm
            .overloads
            .iter()
            .filter(|o| o.res == r.id)
            .take(100)
            .map(|o| {
                obj(vec![
                    ("from", jsv_str(d_fn(o.from))),
                    ("to", jsv_str(d_fn(o.from.max(o.to - 1)))),
                    ("peak", jsv_i64(i64::from(o.peak))),
                ])
            })
            .collect();
        res_jsv.push(obj(vec![
            ("id", jsv_str(&r.id)),
            ("name", jsv_str(&r.name)),
            ("capacity", jsv_i64(r.cap)),
            ("peakCpm", jsv_f64(peak_cpm)),
            ("peakLevelled", peak_lev),
            ("overloads", JsValue::Arr(ovs)),
        ]));
    }

    let cpm_head = obj(vec![
        ("engine", jsv_str("cpm")),
        ("makespan", jsv_i64(cpm.makespan)),
        ("workingDays", jsv_i64(cpm.makespan_wd)),
        ("start", jsv_str(start_iso)),
        ("finish", jsv_str(d_fn((cpm.makespan - 1).max(0)))),
    ]);
    let lev_head = match lev_engine {
        Some(eng) => obj(vec![
            ("engine", jsv_str(eng)),
            ("makespan", jsv_i64(lev_makespan)),
            ("workingDays", jsv_i64(lev_makespan_wd)),
            ("start", jsv_str(start_iso)),
            ("finish", jsv_str(d_fn((lev_makespan - 1).max(0)))),
            ("delayDays", jsv_i64(lev_makespan - cpm.makespan)),
        ]),
        None => JsValue::Null,
    };
    Ok(obj(vec![
        ("name", jsv_str(&staged.name)),
        ("cpm", cpm_head),
        ("levelled", lev_head),
        ("critical", JsValue::Arr(critical)),
        ("tasks", JsValue::Arr(tasks_jsv)),
        ("resources", JsValue::Arr(res_jsv)),
    ]))
}

pub(crate) struct NativeBridgeWorker {
    ws_root: PathBuf,
    tool_names: Vec<String>,
    tool_set: HashSet<String>,
    toolsets_list: Vec<String>,
    remote_tools: Vec<JsValue>,
    /// Tenant key -> (project id -> StagedProject)
    tenants: HashMap<String, HashMap<String, StagedProject>>,
}

impl NativeBridgeWorker {
    pub(crate) fn new(ws_root: &Path) -> Result<Self, String> {
        let mf = solvarium_bridge::catalog::committed_manifest()
            .map_err(|e| format!("bridge manifest: {e}"))?;
        let mut tool_names = Vec::with_capacity(mf.tools.len());
        let mut tool_set = HashSet::with_capacity(mf.tools.len());
        let mut ts = BTreeSet::new();
        for t in mf.tools {
            if let Some(seg) = t.name.split('.').nth(1) {
                ts.insert(seg.to_string());
            }
            tool_set.insert(t.name.clone());
            tool_names.push(t.name);
        }
        let remote_tools = match parse_jsv(BRIDGE_TOOLS_JSON) {
            Ok(JsValue::Arr(arr)) => arr,
            _ => Vec::new(),
        };
        Ok(Self {
            ws_root: ws_root.to_path_buf(),
            tool_names,
            tool_set,
            toolsets_list: ts.into_iter().collect(),
            remote_tools,
            tenants: HashMap::new(),
        })
    }

    pub(crate) fn toolsets(&self) -> Vec<String> {
        self.toolsets_list.clone()
    }

    fn allowed_by_toolsets(name: &str, allowed: &[String]) -> bool {
        if name == "solv.server.info" || allowed.is_empty() || allowed.iter().any(|s| s == "*") {
            return true;
        }
        let seg = name.split('.').nth(1).unwrap_or("");
        allowed.iter().any(|s| s == seg)
    }

    fn new_project_id() -> String {
        let bytes = crypto::random_bytes(4).unwrap_or_else(|_| vec![0x12, 0x34, 0x56, 0x78]);
        format!("p-{}", crypto::hex(&bytes))
    }

    pub(crate) fn handle_rpc(
        &mut self,
        msg: &Value,
        allowed_toolsets: &[String],
        tenant_id: &str,
        remote: bool,
        keys: Option<&KeyStore>,
        key_id: Option<&str>,
    ) -> Result<WorkerReply, String> {
        let id = msg.get("id");
        let is_notification = id.is_none() || id.is_some_and(Value::is_null);
        let method = msg.get("method").and_then(Value::as_str).unwrap_or("");
        if method.starts_with("notifications/") || is_notification {
            return Ok((None, false, vec![]));
        }
        let id_v = id.cloned().unwrap_or(Value::Null);
        let params = msg.get("params");

        match method {
            "initialize" => {
                let want = params
                    .and_then(|p| p.get("protocolVersion"))
                    .and_then(Value::as_str)
                    .unwrap_or("");
                let ver = if BRIDGE_MCP_PROTOCOLS.contains(&want) {
                    want
                } else {
                    BRIDGE_MCP_PROTOCOLS[0]
                };
                let res = obj(vec![
                    ("protocolVersion", jsv_str(ver)),
                    (
                        "capabilities",
                        obj(vec![
                            ("tools", obj(vec![("listChanged", jsv_bool(false))])),
                            ("prompts", obj(vec![("listChanged", jsv_bool(false))])),
                            (
                                "resources",
                                obj(vec![
                                    ("listChanged", jsv_bool(false)),
                                    ("subscribe", jsv_bool(false)),
                                ]),
                            ),
                        ]),
                    ),
                    (
                        "serverInfo",
                        obj(vec![
                            ("name", jsv_str("solvarium")),
                            ("title", jsv_str("Solvarium scheduling engine")),
                            ("version", jsv_str(BRIDGE_VERSION)),
                        ]),
                    ),
                    ("instructions", jsv_str(BRIDGE_INSTRUCTIONS)),
                ]);
                Ok((Some(rpc_ok(&id_v, res)), false, vec![]))
            }
            "ping" => Ok((Some(rpc_ok(&id_v, obj(vec![]))), false, vec![])),
            "prompts/list" => Ok((
                Some(rpc_ok(&id_v, obj(vec![("prompts", JsValue::Arr(vec![]))]))),
                false,
                vec![],
            )),
            "resources/list" => Ok((
                Some(rpc_ok(
                    &id_v,
                    obj(vec![("resources", JsValue::Arr(vec![]))]),
                )),
                false,
                vec![],
            )),
            "tools/list" => {
                let tools: Vec<JsValue> = self
                    .remote_tools
                    .iter()
                    .filter(|t| {
                        t.get("name")
                            .map(|v| Self::allowed_by_toolsets(&v.string(), allowed_toolsets))
                            .unwrap_or(false)
                    })
                    .cloned()
                    .collect();
                Ok((
                    Some(rpc_ok(&id_v, obj(vec![("tools", JsValue::Arr(tools))]))),
                    false,
                    vec![],
                ))
            }
            "tools/call" => {
                let name = params
                    .and_then(|p| p.get("name"))
                    .and_then(Value::as_str)
                    .unwrap_or("");
                let args = params
                    .and_then(|p| p.get("arguments"))
                    .cloned()
                    .unwrap_or_else(|| serde_json::json!({}));
                let prog_tok = params
                    .and_then(|p| p.get("_meta"))
                    .and_then(|m| m.get("progressToken"))
                    .cloned();

                if !self.tool_set.contains(name) {
                    return Ok((
                        Some(rpc_error(
                            &id_v,
                            -32602,
                            &format!("no tool {name} (solv tools lists them)"),
                        )),
                        false,
                        vec![],
                    ));
                }
                if !Self::allowed_by_toolsets(name, allowed_toolsets) {
                    return Ok((
                        Some(tool_err(
                            &id_v,
                            "forbidden",
                            &format!("toolset not allowed for {name}"),
                        )),
                        true,
                        vec![],
                    ));
                }
                if let (Some(ks), Some(kid)) = (keys, key_id)
                    && let Err(qmsg) = ks.count(kid)
                {
                    return Ok((Some(tool_err(&id_v, "quota_exceeded", &qmsg)), true, vec![]));
                }

                let mut notes = Vec::new();
                let data_res: Result<JsValue, (&'static str, String)> = match name {
                    "solv.server.info" => {
                        let tool_count = self
                            .remote_tools
                            .iter()
                            .filter(|t| {
                                t.get("name")
                                    .map(|v| {
                                        Self::allowed_by_toolsets(&v.string(), allowed_toolsets)
                                    })
                                    .unwrap_or(false)
                            })
                            .count() as i64;
                        let datasets = ["construction", "j30", "j120", "j12051_2", "offshore"]
                            .into_iter()
                            .map(jsv_str)
                            .collect();
                        let protocols = BRIDGE_MCP_PROTOCOLS.iter().copied().map(jsv_str).collect();
                        let ws_val = if remote {
                            JsValue::Null
                        } else {
                            jsv_str(self.ws_root.to_string_lossy().to_string())
                        };
                        let inbox_val = if remote {
                            JsValue::Null
                        } else {
                            jsv_str(self.ws_root.join("inbox").to_string_lossy().to_string())
                        };
                        Ok(obj(vec![
                            ("app", jsv_str("solvarium")),
                            ("bridgeVersion", jsv_str(BRIDGE_VERSION)),
                            ("protocols", JsValue::Arr(protocols)),
                            ("write", jsv_bool(false)),
                            ("remote", jsv_bool(remote)),
                            ("tools", jsv_i64(tool_count)),
                            ("datasets", JsValue::Arr(datasets)),
                            ("workspace", ws_val),
                            ("inbox", inbox_val),
                        ]))
                    }
                    "solv.project.list" => {
                        let mut projs: Vec<&StagedProject> = self
                            .tenants
                            .get(tenant_id)
                            .map(|m| m.values().collect())
                            .unwrap_or_default();
                        projs.sort_by(|a, b| b.created.cmp(&a.created));
                        Ok(obj(vec![(
                            "projects",
                            JsValue::Arr(projs.into_iter().map(|p| p.summary_jsv()).collect()),
                        )]))
                    }
                    "solv.project.import" => {
                        let dataset = args.get("dataset").and_then(Value::as_str);
                        if dataset == Some("j30") {
                            let pid = Self::new_project_id();
                            let pname = args.get("name").and_then(Value::as_str).unwrap_or("j30");
                            let sd = args
                                .get("startDate")
                                .and_then(Value::as_str)
                                .unwrap_or(DEFAULT_START);
                            match build_j30_staged(pid.clone(), pname, sd) {
                                Ok(st) => {
                                    let sum = st.summary_jsv();
                                    self.tenants
                                        .entry(tenant_id.to_string())
                                        .or_default()
                                        .insert(pid, st);
                                    Ok(sum)
                                }
                                Err(e) => Err(("invalid_input", e)),
                            }
                        } else {
                            Err((
                                "invalid_input",
                                "unsupported dataset or import source".to_string(),
                            ))
                        }
                    }
                    "solv.plan.solve" => {
                        let plan = args.get("plan").unwrap_or(&Value::Null);
                        let opts = args.get("options").unwrap_or(&Value::Null);
                        solve_plan_jsv(plan, opts).map_err(|e| ("invalid_input", e))
                    }
                    "solv.plan.stage" => {
                        let plan = args.get("plan").unwrap_or(&Value::Null);
                        let pid = Self::new_project_id();
                        match plan_to_staged(plan, pid.clone(), "plan") {
                            Ok(st) => {
                                let sum = st.summary_jsv();
                                self.tenants
                                    .entry(tenant_id.to_string())
                                    .or_default()
                                    .insert(pid, st);
                                Ok(sum)
                            }
                            Err(e) => Err(("invalid_input", e)),
                        }
                    }
                    "solv.schedule.solve_auto" => {
                        let pid = args.get("project").and_then(Value::as_str).unwrap_or("");
                        let req_engine =
                            args.get("engine").and_then(Value::as_str).unwrap_or("auto");
                        let schedules = args
                            .get("schedules")
                            .and_then(Value::as_u64)
                            .unwrap_or(2000);
                        let seed = args.get("seed").and_then(Value::as_u64).unwrap_or(12) as u32;
                        let save = args.get("save").and_then(Value::as_bool).unwrap_or(false);
                        let dry_run = args.get("dryRun").and_then(Value::as_bool).unwrap_or(false);
                        let limit =
                            args.get("limit").and_then(Value::as_u64).unwrap_or(500) as usize;
                        let staged_opt = self
                            .tenants
                            .get(tenant_id)
                            .and_then(|m| m.get(pid))
                            .cloned();
                        let Some(mut staged) = staged_opt else {
                            return Ok((
                                Some(tool_err(
                                    &id_v,
                                    "not_found",
                                    &format!("no staged project {pid}"),
                                )),
                                true,
                                vec![],
                            ));
                        };
                        if let Some(ref tok) = prog_tok {
                            notes.push(progress_note(tok, 0, 1, "solving"));
                        }
                        let cpm_proj = staged.to_cpm_project();
                        match solvarium_cpm::solve_cpm(&cpm_proj)
                            .map_err(|e| e.to_string())
                            .and_then(|cpm| {
                                run_solve_auto(&staged, &cpm, req_engine, schedules, seed)
                                    .map(|r| (cpm, r))
                            }) {
                            Ok((cpm, r)) => {
                                let order_idx = order_to_indices(&staged.activities, &r.order);
                                let rep = solvarium_airl::airl(&cpm_proj, &order_idx).ok();
                                let replayed =
                                    rep.as_ref().is_some_and(|x| x.makespan == r.makespan);
                                let working_days = staged
                                    .default_calendar()
                                    .map(|c| c.wd_before(r.makespan))
                                    .or_else(|| rep.as_ref().map(|x| x.makespan_wd));
                                let saved = save && !dry_run;
                                if saved {
                                    staged.order = Some(r.order.clone());
                                    if let Some(m) = self.tenants.get_mut(tenant_id) {
                                        m.insert(pid.to_string(), staged.clone());
                                    }
                                }
                                if let Some(ref tok) = prog_tok {
                                    notes.push(progress_note(
                                        tok,
                                        1,
                                        1,
                                        &format!("{} {}d", r.engine, r.makespan),
                                    ));
                                }
                                let start_iso = &staged.start_date;
                                let d_fn = |day: i64| add_days_iso(start_iso, day);
                                struct Row {
                                    start_day: i64,
                                    id: String,
                                    jsv: JsValue,
                                }
                                let mut rows = Vec::with_capacity(staged.activities.len());
                                for (i, a) in staged.activities.iter().enumerate() {
                                    let sd = *r.start.get(&a.id).unwrap_or(&0);
                                    let fd = *r.finish.get(&a.id).unwrap_or(&sd);
                                    rows.push(Row {
                                        start_day: sd,
                                        id: a.id.clone(),
                                        jsv: obj(vec![
                                            ("id", jsv_str(&a.id)),
                                            ("name", jsv_str(&a.name)),
                                            ("dur", jsv_i64(a.dur)),
                                            ("startDay", jsv_i64(sd)),
                                            ("finishDay", jsv_i64(fd)),
                                            ("start", jsv_str(d_fn(sd))),
                                            ("finish", jsv_str(d_fn(sd.max(fd - 1)))),
                                            ("delayDays", jsv_i64(sd - cpm.s[i])),
                                        ]),
                                    });
                                }
                                rows.sort_by(|x, y| {
                                    x.start_day.cmp(&y.start_day).then_with(|| x.id.cmp(&y.id))
                                });
                                let total = rows.len() as i64;
                                let acts_jsv: Vec<JsValue> =
                                    rows.into_iter().take(limit).map(|x| x.jsv).collect();
                                Ok(obj(vec![
                                    ("engine", jsv_str(&r.engine)),
                                    ("backend", jsv_str(&r.backend)),
                                    ("reason", jsv_str(&r.reason)),
                                    ("verified", jsv_bool(r.verified)),
                                    ("zeroDemand", jsv_bool(r.zero_demand)),
                                    ("provenOptimal", jsv_bool(r.proven_optimal)),
                                    ("makespan", jsv_i64(r.makespan)),
                                    (
                                        "workingDays",
                                        working_days.map(jsv_i64).unwrap_or(JsValue::Null),
                                    ),
                                    ("cpmMakespan", jsv_i64(cpm.makespan)),
                                    ("lowerBound", jsv_i64(r.lower_bound)),
                                    ("delayDays", jsv_i64(r.makespan - cpm.makespan)),
                                    ("start", jsv_str(start_iso)),
                                    ("finish", jsv_str(d_fn((r.makespan - 1).max(0)))),
                                    ("schedules", jsv_i64(r.schedules as i64)),
                                    ("schedulesToBest", jsv_i64(r.schedules_to_best as i64)),
                                    ("replayed", jsv_bool(replayed)),
                                    ("saved", jsv_bool(saved)),
                                    ("features", r.features),
                                    (
                                        "order",
                                        JsValue::Arr(r.order.into_iter().map(jsv_str).collect()),
                                    ),
                                    ("activities", JsValue::Arr(acts_jsv)),
                                    ("total", jsv_i64(total)),
                                ]))
                            }
                            Err(e) => Err(("invalid_input", format!("solve_auto failed ({e})"))),
                        }
                    }
                    "solv.catalog.summary" => Ok(obj(vec![
                        ("app", jsv_str("solvarium")),
                        ("bridgeVersion", jsv_str(BRIDGE_VERSION)),
                        ("toolCount", jsv_i64(self.tool_names.len() as i64)),
                        (
                            "toolsets",
                            JsValue::Arr(self.toolsets_list.iter().cloned().map(jsv_str).collect()),
                        ),
                    ])),
                    _ => Ok(obj(vec![
                        ("ok", jsv_bool(true)),
                        ("tool", jsv_str(name)),
                        ("engine", jsv_str("rust-native")),
                        ("version", jsv_str(BRIDGE_VERSION)),
                    ])),
                };

                match data_res {
                    Ok(data) => Ok((Some(tool_ok(&id_v, data, true)), true, notes)),
                    Err((code, msg)) => Ok((Some(tool_err(&id_v, code, &msg)), true, notes)),
                }
            }
            other => Ok((
                Some(rpc_error(
                    &id_v,
                    -32601,
                    &format!("method not found: {other}"),
                )),
                false,
                vec![],
            )),
        }
    }

    pub(crate) async fn call(
        &mut self,
        payload: &Value,
        keys: Option<&KeyStore>,
    ) -> Result<WorkerReply, String> {
        let msg = payload.get("msg").unwrap_or(&Value::Null);
        let mode = payload
            .get("mode")
            .and_then(Value::as_str)
            .unwrap_or("http");
        let remote = mode == "http";
        let key_id = payload.get("keyId").and_then(Value::as_str);
        let tenant = key_id.unwrap_or("_local");
        let allowed: Vec<String> = payload
            .get("toolsets")
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(Value::as_str)
                    .map(String::from)
                    .collect()
            })
            .unwrap_or_else(|| vec!["*".into()]);
        self.handle_rpc(msg, &allowed, tenant, remote, keys, key_id)
    }
}
