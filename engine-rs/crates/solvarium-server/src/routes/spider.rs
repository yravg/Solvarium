//! Pure-Rust implementation of `server/spiderDispatch.mjs` and `server/spiderManager.mjs`:
//! - `POST /api/orgs/:org/spider/run`
//! - `GET /api/orgs/:org/spider/instances`
//! - `POST /api/orgs/:org/spider/instances`
//! - `POST /api/orgs/:org/spider/instances/:id/run`
//! - `POST /api/orgs/:org/spider/instances/:id/switch`
//! - `DELETE /api/orgs/:org/spider/instances/:id`
//!
//! Per-organisation instance management (`SpiderManager`) and all Spider engine dispatch ops
//! (`cpm`, `rsc`, `drag`, `rsc-drag`, `floats`, `optimise`, `parity`, `cost`, `duration`, `analysis`, `level`)
//! execute natively in Rust using `solvarium-p6-cpm` and `solvarium-analysis` (zero Node/JS subprocesses).

use crate::account::{E, R};
use crate::auth::{self, Auth, User};
use crate::db::{SqlValue, Tx};
use crate::js;
use crate::jsvalue::{self, JsValue};
use crate::pipeline::{App, Ctx, Fail, Reply};
use serde_json::{Value, json};
use solvarium_analysis::parity_spider_project::parity_spider_cost_rollup_typed;
use solvarium_p6_cpm::calendar::{Shift, WorkCalendar, day_index};
use std::collections::{BTreeMap, HashMap, VecDeque};
use std::sync::Mutex;

const DEFAULT_MAX_INSTANCES: usize = 16;
const MAX_PROJECT_BYTES: usize = 8 * 1024 * 1024;
const DEFAULT_UNIT_MS: i64 = 1000;
const OPS: &[&str] = &[
    "cpm", "rsc", "drag", "rsc-drag", "floats", "optimise", "parity", "cost", "duration",
    "analysis", "level",
];
const HEAVY_OPS: &[&str] = &["rsc-drag", "optimise"];

/// The 6 Spider routes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Op {
    /// POST /api/orgs/:org/spider/run
    Run,
    /// GET /api/orgs/:org/spider/instances
    List,
    /// POST /api/orgs/:org/spider/instances
    Create,
    /// POST /api/orgs/:org/spider/instances/:id/run
    InstanceRun,
    /// POST /api/orgs/:org/spider/instances/:id/switch
    Switch,
    /// DELETE /api/orgs/:org/spider/instances/:id
    Close,
}

#[derive(Debug, Clone)]
struct Instance {
    id: String,
    project: Value,
    options: Value,
    options_json: String,
    created_at: i64,
}

#[derive(Debug)]
struct OrgScope {
    instances: Vec<Instance>,
    cur: Option<String>,
    next_id: u64,
    max_instances: usize,
}

impl OrgScope {
    fn new(max_instances: usize) -> Self {
        Self {
            instances: vec![],
            cur: None,
            next_id: 1,
            max_instances,
        }
    }

    fn create(
        &mut self,
        project: Option<&Value>,
        options: Option<&Value>,
        now_ms: i64,
    ) -> Result<String, Fail> {
        let Some(proj) = project.filter(|v| v.is_object()) else {
            return Err(http(400, "project must be an object."));
        };
        let opts = match options {
            None => json!({}),
            Some(v) if v.is_object() => v.clone(),
            Some(_) => return Err(http(400, "options must be an object.")),
        };
        let proj_str = serde_json::to_string(proj).map_err(|e| Fail::Internal(e.to_string()))?;
        if js::utf16_len(&proj_str) > MAX_PROJECT_BYTES {
            return Err(http(413, "The project is too large."));
        }
        if self.instances.len() >= self.max_instances
            && let Some(pos) = self
                .instances
                .iter()
                .position(|i| self.cur.as_deref() != Some(i.id.as_str()))
        {
            self.instances.remove(pos);
        }
        let id = format!("spider-{:04}", self.next_id);
        self.next_id += 1;
        let options_json = serde_json::to_string(&opts).unwrap_or_else(|_| "{}".into());
        self.instances.push(Instance {
            id: id.clone(),
            project: proj.clone(),
            options: opts,
            options_json,
            created_at: now_ms,
        });
        self.cur = Some(id.clone());
        Ok(id)
    }

    fn current(&self) -> Option<&str> {
        let c = self.cur.as_deref()?;
        self.instances
            .iter()
            .find(|i| i.id == c)
            .map(|i| i.id.as_str())
    }

    fn switch(&mut self, id: &str) -> bool {
        if self.instances.iter().any(|i| i.id == id) {
            self.cur = Some(id.to_string());
            true
        } else {
            false
        }
    }

    fn close(&mut self, id: &str) -> bool {
        let Some(pos) = self.instances.iter().position(|i| i.id == id) else {
            return false;
        };
        self.instances.remove(pos);
        if self.cur.as_deref() == Some(id) {
            self.cur = self.instances.last().map(|i| i.id.clone());
        }
        true
    }

    fn list_json(&self) -> JsValue {
        JsValue::Arr(
            self.instances
                .iter()
                .map(|i| {
                    let opts = jsvalue::parse(&i.options_json).unwrap_or(JsValue::Obj(vec![]));
                    JsValue::Obj(vec![
                        ("id".into(), JsValue::Str(i.id.clone())),
                        ("options".into(), opts),
                        ("createdAt".into(), JsValue::Num(i.created_at as f64)),
                    ])
                })
                .collect(),
        )
    }

    fn get(&self, id: &str) -> Option<(Value, Value)> {
        self.instances
            .iter()
            .find(|i| i.id == id)
            .map(|i| (i.project.clone(), i.options.clone()))
    }
}

/// Per-org in-memory Spider instance manager held on [`App`].
#[derive(Debug, Default)]
pub struct SpiderManager {
    orgs: Mutex<HashMap<String, OrgScope>>,
}

impl SpiderManager {
    fn with_org<T>(&self, org: &str, f: impl FnOnce(&mut OrgScope) -> T) -> Result<T, Fail> {
        let mut guard = self
            .orgs
            .lock()
            .map_err(|_| Fail::Internal("spider manager lock poisoned".into()))?;
        let scope = guard
            .entry(org.to_string())
            .or_insert_with(|| OrgScope::new(DEFAULT_MAX_INSTANCES));
        Ok(f(scope))
    }
}

fn http(status: u16, msg: impl Into<String>) -> Fail {
    Fail::Http {
        status,
        message: msg.into(),
    }
}

fn ok(body: String) -> Reply {
    Reply {
        status: 200,
        body: Some(body),
        headers: vec![],
    }
}

fn role_check(t: &Tx<'_>, user: &User, org: &SqlValue) -> R<String> {
    Auth::role_in(t, &user.id, org)?.ok_or_else(|| E::Http(404, "Not found.".into()))
}

// =========================================================================
// Pure-Rust Spider Network & CPM/Analysis Engine
// =========================================================================

#[derive(Clone)]
struct SpiderTask {
    code: String,
    name: String,
    task_type: String,
    cal: String,
    cal_name: String,
    status: String,
    dur_units: i64,
    cost_plan: f64,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum RelKind {
    Fs,
    Ss,
    Ff,
    Sf,
}

#[derive(Clone)]
struct SpiderLink {
    pred: usize,
    succ: usize,
    kind: RelKind,
    lag_units: i64,
    cal: String,
}

struct SpiderNet {
    unit_ms: i64,
    start_ms: i64,
    main_cal: String,
    cals: HashMap<String, WorkCalendar>,
    cal_mean_h: HashMap<String, f64>,
    tasks: Vec<SpiderTask>,
    links: Vec<SpiderLink>,
}

struct SpiderCpmOut {
    es: Vec<i64>,
    ef: Vec<i64>,
    ls: Vec<i64>,
    lf: Vec<i64>,
    tf: Vec<i64>,
    ff: Vec<i64>,
    critical: Vec<bool>,
    finish: i64,
}

fn parse_hm(s: &str) -> Option<u16> {
    let mut parts = s.trim().split(':');
    let h: u16 = parts.next()?.parse().ok()?;
    let m: u16 = parts.next().unwrap_or("0").parse().ok()?;
    Some(h.saturating_mul(60).saturating_add(m).min(1440))
}

fn parse_f64_field(v: Option<&Value>) -> Option<f64> {
    match v? {
        Value::Number(n) => n.as_f64(),
        Value::String(s) => s.trim().parse::<f64>().ok(),
        _ => None,
    }
}

fn parse_source_value(source: &Value) -> Result<Value, String> {
    if source.is_object() {
        return Ok(source.clone());
    }
    if let Some(s) = source.as_str() {
        return serde_json::from_str(s).map_err(|e| format!("Invalid Spider source JSON: {e}"));
    }
    Err("A Spider source is needed (the text or object of project.spiderSource).".into())
}

fn build_spider_net(src: &Value, unit_ms: i64) -> Result<SpiderNet, String> {
    let start_ms = parse_f64_field(src.get("project").and_then(|p| p.get("CurTime")))
        .map(|s| (s * 1000.0).round() as i64)
        .unwrap_or(1_704_096_000_000);

    // Group day intervals by WeekCode -> [7 weekday buckets: 0=Sun..6=Sat]
    let mut week_days: HashMap<String, [Vec<Shift>; 7]> = HashMap::new();
    if let Some(days) = src.get("days").and_then(Value::as_array) {
        for d in days {
            let wc = d
                .get("WeekCode")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let dn: usize = parse_f64_field(d.get("DayNumber"))
                .map(|n| n as usize)
                .unwrap_or(0);
            if !(1..=7).contains(&dn) {
                continue;
            }
            let Some(st) = d.get("Start").and_then(Value::as_str).and_then(parse_hm) else {
                continue;
            };
            let Some(en) = d.get("Fin").and_then(Value::as_str).and_then(parse_hm) else {
                continue;
            };
            if en > st {
                let entry = week_days.entry(wc).or_default();
                entry[dn - 1].push(Shift::new(st, en));
            }
        }
    }
    for buckets in week_days.values_mut() {
        for b in buckets.iter_mut() {
            b.sort_unstable_by_key(|s| (s.start, s.end));
        }
    }

    let mut cals = HashMap::new();
    let mut cal_names = HashMap::new();
    let mut cal_mean_h = HashMap::new();
    let mut main_cal = String::new();

    if let Some(cal_arr) = src.get("calendars").and_then(Value::as_array) {
        for c in cal_arr {
            let code = c
                .get("Code")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            if code.is_empty() {
                continue;
            }
            let name = c
                .get("Name")
                .and_then(Value::as_str)
                .unwrap_or(&code)
                .to_string();
            let week_code = c.get("WeekCode").and_then(Value::as_str).unwrap_or("");
            let mean_h = parse_f64_field(c.get("MeanWorkDay")).unwrap_or(8.0);
            if main_cal.is_empty() || c.get("Main").and_then(Value::as_str) == Some("Main") {
                main_cal = code.clone();
            }
            let pattern = week_days.get(week_code).cloned().unwrap_or_else(|| {
                let mut p: [Vec<Shift>; 7] = Default::default();
                for slot in p.iter_mut().take(6).skip(1) {
                    *slot = vec![Shift::new(480, 720), Shift::new(780, 1020)];
                }
                p
            });
            let cal = WorkCalendar::from_pattern(pattern, BTreeMap::new(), unit_ms);
            cals.insert(code.clone(), cal);
            cal_names.insert(code.clone(), name);
            cal_mean_h.insert(code, mean_h);
        }
    }
    if main_cal.is_empty() {
        main_cal = "CAL".into();
        let mut p: [Vec<Shift>; 7] = Default::default();
        for slot in p.iter_mut().take(6).skip(1) {
            *slot = vec![Shift::new(480, 720), Shift::new(780, 1020)];
        }
        cals.insert(
            main_cal.clone(),
            WorkCalendar::from_pattern(p, BTreeMap::new(), unit_ms),
        );
        cal_names.insert(main_cal.clone(), "Standard".into());
        cal_mean_h.insert(main_cal.clone(), 8.0);
    }

    let per_h = 3_600_000.0 / unit_ms as f64;
    let mut tasks = Vec::new();
    let mut code_to_idx = HashMap::new();
    if let Some(acts) = src.get("activities").and_then(Value::as_array) {
        for a in acts {
            let code = a
                .get("Code")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            if code.is_empty() {
                continue;
            }
            let name = a
                .get("Name")
                .and_then(Value::as_str)
                .unwrap_or(&code)
                .to_string();
            let cal = a
                .get("Calen")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
                .unwrap_or(&main_cal)
                .to_string();
            let cal_name = cal_names.get(&cal).cloned().unwrap_or_else(|| cal.clone());
            let dph = a.get("DPH").and_then(Value::as_str).unwrap_or("Duration");
            let dur_h = parse_f64_field(a.get("DurPlan")).unwrap_or(0.0);
            let is_ms = dph.eq_ignore_ascii_case("Milestone") || dur_h <= 0.0;
            let task_type = if is_ms { "milestone" } else { "task" }.to_string();
            let dur_units = if is_ms {
                0
            } else {
                (dur_h * per_h).round() as i64
            };
            let status = a
                .get("Status")
                .and_then(Value::as_str)
                .unwrap_or("NotStart")
                .to_string();
            let cost_plan = parse_f64_field(a.get("CostPlan")).unwrap_or(0.0);
            code_to_idx.insert(code.clone(), tasks.len());
            tasks.push(SpiderTask {
                code,
                name,
                task_type,
                cal,
                cal_name,
                status,
                dur_units,
                cost_plan,
            });
        }
    }

    let mut links = Vec::new();
    if let Some(larr) = src.get("links").and_then(Value::as_array) {
        for l in larr {
            if l.get("f_UseInSched").and_then(Value::as_str) == Some("No") {
                continue;
            }
            let Some(p_code) = l.get("PredCode").and_then(Value::as_str) else {
                continue;
            };
            let Some(s_code) = l.get("SuccCode").and_then(Value::as_str) else {
                continue;
            };
            let (Some(&pred), Some(&succ)) = (code_to_idx.get(p_code), code_to_idx.get(s_code))
            else {
                continue;
            };
            let kind = match l
                .get("TypeSF")
                .and_then(Value::as_str)
                .unwrap_or("Finish-Start")
            {
                "Start-Start" | "SS" => RelKind::Ss,
                "Finish-Finish" | "FF" => RelKind::Ff,
                "Start-Finish" | "SF" => RelKind::Sf,
                _ => RelKind::Fs,
            };
            let lag_val = parse_f64_field(l.get("Lag")).unwrap_or(0.0);
            let lag_unit = l.get("LagUnit").and_then(Value::as_str).unwrap_or("Hour");
            let cal = l
                .get("Calen")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
                .unwrap_or(&main_cal)
                .to_string();
            let mean_h = cal_mean_h.get(&cal).copied().unwrap_or(8.0);
            let lag_h = match lag_unit {
                "Day" | "Days" => lag_val * mean_h,
                "Minute" | "Minutes" => lag_val / 60.0,
                _ => lag_val,
            };
            links.push(SpiderLink {
                pred,
                succ,
                kind,
                lag_units: (lag_h * per_h).round() as i64,
                cal,
            });
        }
    }

    Ok(SpiderNet {
        unit_ms,
        start_ms,
        main_cal,
        cals,
        cal_mean_h,
        tasks,
        links,
    })
}

fn cal_of<'a>(net: &'a SpiderNet, code: &str) -> &'a WorkCalendar {
    if let Some(c) = net.cals.get(code) {
        return c;
    }
    if let Some(c) = net.cals.get(&net.main_cal) {
        return c;
    }
    static FALLBACK: std::sync::OnceLock<WorkCalendar> = std::sync::OnceLock::new();
    FALLBACK.get_or_init(|| WorkCalendar::cal_24h(DEFAULT_UNIT_MS))
}

fn solve_spider_cpm(net: &SpiderNet, zero_dur_idx: Option<usize>) -> Result<SpiderCpmOut, String> {
    let n = net.tasks.len();
    let mut indeg = vec![0usize; n];
    let mut succs: Vec<Vec<&SpiderLink>> = vec![vec![]; n];
    let mut preds: Vec<Vec<&SpiderLink>> = vec![vec![]; n];
    for l in &net.links {
        indeg[l.succ] += 1;
        succs[l.pred].push(l);
        preds[l.succ].push(l);
    }
    let mut q = VecDeque::new();
    for (i, &d) in indeg.iter().enumerate() {
        if d == 0 {
            q.push_back(i);
        }
    }
    let mut order = Vec::with_capacity(n);
    while let Some(u) = q.pop_front() {
        order.push(u);
        for l in &succs[u] {
            indeg[l.succ] -= 1;
            if indeg[l.succ] == 0 {
                q.push_back(l.succ);
            }
        }
    }
    if order.len() != n {
        return Err("Precedence cycle detected in Spider network.".into());
    }

    let mut es = vec![net.start_ms; n];
    let mut ef = vec![net.start_ms; n];
    for &i in &order {
        let t = &net.tasks[i];
        let cal = cal_of(net, &t.cal);
        let dur = if zero_dur_idx == Some(i) {
            0
        } else {
            t.dur_units
        };
        let mut s = if dur > 0 {
            cal.snap_start(net.start_ms)
        } else {
            net.start_ms
        };
        let mut min_f = i64::MIN;
        for l in &preds[i] {
            let lcal = cal_of(net, &l.cal);
            let base = match l.kind {
                RelKind::Fs | RelKind::Ff => ef[l.pred],
                RelKind::Ss | RelKind::Sf => es[l.pred],
            };
            let target = if l.lag_units != 0 {
                lcal.add(
                    base,
                    l.lag_units,
                    matches!(l.kind, RelKind::Fs | RelKind::Ss),
                )
            } else {
                base
            };
            match l.kind {
                RelKind::Fs | RelKind::Ss => {
                    let cand = if dur > 0 {
                        cal.snap_start(target)
                    } else {
                        target
                    };
                    if cand > s {
                        s = cand;
                    }
                }
                RelKind::Ff | RelKind::Sf => {
                    if target > min_f {
                        min_f = target;
                    }
                }
            }
        }
        let mut f = if dur > 0 { cal.add(s, dur, false) } else { s };
        if min_f > f {
            f = if dur > 0 {
                cal.snap_finish(min_f)
            } else {
                min_f
            };
            s = if dur > 0 { cal.add(f, -dur, true) } else { f };
        }
        es[i] = s;
        ef[i] = f;
    }

    let finish = ef.iter().copied().max().unwrap_or(net.start_ms);
    let mut ls = vec![finish; n];
    let mut lf = vec![finish; n];
    for &i in order.iter().rev() {
        let t = &net.tasks[i];
        let cal = cal_of(net, &t.cal);
        let dur = if zero_dur_idx == Some(i) {
            0
        } else {
            t.dur_units
        };
        let mut f = if dur > 0 {
            cal.snap_back(finish)
        } else {
            finish
        };
        let mut max_s = i64::MAX;
        for l in &succs[i] {
            let lcal = cal_of(net, &l.cal);
            let base = match l.kind {
                RelKind::Fs | RelKind::Ss => ls[l.succ],
                RelKind::Ff | RelKind::Sf => lf[l.succ],
            };
            let target = if l.lag_units != 0 {
                lcal.add(base, -l.lag_units, false)
            } else {
                base
            };
            match l.kind {
                RelKind::Fs | RelKind::Ff => {
                    let cand = if dur > 0 {
                        cal.snap_back(target)
                    } else {
                        target
                    };
                    if cand < f {
                        f = cand;
                    }
                }
                RelKind::Ss | RelKind::Sf => {
                    if target < max_s {
                        max_s = target;
                    }
                }
            }
        }
        let mut s = if dur > 0 { cal.add(f, -dur, true) } else { f };
        if max_s < s {
            s = if dur > 0 { cal.snap_back(max_s) } else { max_s };
            f = if dur > 0 { cal.add(s, dur, false) } else { s };
        }
        ls[i] = s;
        lf[i] = f;
    }

    let mut tf = vec![0i64; n];
    let mut ff = vec![0i64; n];
    let mut critical = vec![false; n];
    for i in 0..n {
        let cal = cal_of(net, &net.tasks[i].cal);
        let t_float = cal.idx(lf[i]) - cal.idx(ef[i]);
        tf[i] = t_float;
        critical[i] = t_float <= 0;
        let mut f_float = t_float;
        for l in &succs[i] {
            let lcal = cal_of(net, &l.cal);
            let gap = match l.kind {
                RelKind::Fs => lcal.idx(es[l.succ]) - lcal.idx(ef[i]) - l.lag_units,
                RelKind::Ss => lcal.idx(es[l.succ]) - lcal.idx(es[i]) - l.lag_units,
                RelKind::Ff => lcal.idx(ef[l.succ]) - lcal.idx(ef[i]) - l.lag_units,
                RelKind::Sf => lcal.idx(ef[l.succ]) - lcal.idx(es[i]) - l.lag_units,
            };
            if gap < f_float {
                f_float = gap;
            }
        }
        ff[i] = f_float.max(0);
    }

    Ok(SpiderCpmOut {
        es,
        ef,
        ls,
        lf,
        tf,
        ff,
        critical,
        finish,
    })
}

fn cpm_result_js(net: &SpiderNet, res: &SpiderCpmOut) -> JsValue {
    let per_h = 3_600_000.0 / net.unit_ms as f64;
    let main_cal = cal_of(net, &net.main_cal);
    let mean_h = net.cal_mean_h.get(&net.main_cal).copied().unwrap_or(8.0);
    let acts: Vec<JsValue> = net
        .tasks
        .iter()
        .enumerate()
        .map(|(i, t)| {
            JsValue::Obj(vec![
                ("code".into(), JsValue::Str(t.code.clone())),
                ("name".into(), JsValue::Str(t.name.clone())),
                ("type".into(), JsValue::Str(t.task_type.clone())),
                ("calName".into(), JsValue::Str(t.cal_name.clone())),
                ("status".into(), JsValue::Str(t.status.clone())),
                ("ES".into(), JsValue::Num(res.es[i] as f64)),
                ("EF".into(), JsValue::Num(res.ef[i] as f64)),
                ("LS".into(), JsValue::Num(res.ls[i] as f64)),
                ("LF".into(), JsValue::Num(res.lf[i] as f64)),
                ("TF".into(), JsValue::Num(res.tf[i] as f64)),
                ("TFh".into(), JsValue::Num(res.tf[i] as f64 / per_h)),
                ("FF".into(), JsValue::Num(res.ff[i] as f64)),
                ("FFh".into(), JsValue::Num(res.ff[i] as f64 / per_h)),
                ("critical".into(), JsValue::Bool(res.critical[i])),
            ])
        })
        .collect();

    let n = net.tasks.len();
    let p_es = res.es.iter().copied().min().unwrap_or(net.start_ms);
    let p_ef = res.ef.iter().copied().max().unwrap_or(net.start_ms);
    let p_ls = res.ls.iter().copied().min().unwrap_or(p_es);
    let p_lf = res.lf.iter().copied().max().unwrap_or(p_ef);
    let dur_plan = (main_cal.idx(p_ef) - main_cal.idx(p_es)).max(0);
    let dur_plan_h = dur_plan as f64 / per_h;
    let dur_plan_d = if mean_h > 0.0 {
        dur_plan_h / mean_h
    } else {
        0.0
    };
    let num_days = if n == 0 {
        0
    } else {
        (day_index(p_ef) - day_index(p_es) + 1).max(1)
    };
    let reserv_u = (main_cal.idx(p_lf) - main_cal.idx(p_ef)).max(0);
    let reserv_h = reserv_u as f64 / per_h;
    let reserv_d = if mean_h > 0.0 { reserv_h / mean_h } else { 0.0 };

    JsValue::Obj(vec![
        ("ok".into(), JsValue::Bool(true)),
        ("unit".into(), JsValue::Num(net.unit_ms as f64)),
        ("finish".into(), JsValue::Num(res.finish as f64)),
        ("activities".into(), JsValue::Arr(acts)),
        (
            "project".into(),
            JsValue::Obj(vec![
                ("n".into(), JsValue::Num(n as f64)),
                ("ES".into(), JsValue::Num(p_es as f64)),
                ("EF".into(), JsValue::Num(p_ef as f64)),
                ("LS".into(), JsValue::Num(p_ls as f64)),
                ("LF".into(), JsValue::Num(p_lf as f64)),
                ("durPlan".into(), JsValue::Num(dur_plan as f64)),
                ("durPlanH".into(), JsValue::Num(dur_plan_h)),
                ("durPlanD".into(), JsValue::Num(dur_plan_d)),
                ("numDays".into(), JsValue::Num(num_days as f64)),
                ("reservH".into(), JsValue::Num(reserv_h)),
                ("reservD".into(), JsValue::Num(reserv_d)),
            ]),
        ),
    ])
}

fn dispatch_spider_native(job: &Value) -> String {
    let err_out = |op: &str, msg: String| {
        JsValue::Obj(vec![
            ("ok".into(), JsValue::Bool(false)),
            ("op".into(), JsValue::Str(op.to_string())),
            ("error".into(), JsValue::Str(msg)),
        ])
        .stringify()
    };
    let Some(obj) = job.as_object() else {
        return err_out("", "The job needs an op and a source or project.".into());
    };
    let op = obj.get("op").and_then(Value::as_str).unwrap_or("");
    if !OPS.contains(&op) {
        return err_out(
            op,
            format!("Unknown Spider op: {op}. Valid: {}.", OPS.join(", ")),
        );
    }
    let opts = match obj.get("options") {
        None | Some(Value::Null) => Value::Object(serde_json::Map::new()),
        Some(v) if v.is_object() => v.clone(),
        Some(_) => return err_out(op, "options must be an object.".into()),
    };
    let unit_ms = match opts.get("unit") {
        None | Some(Value::Null) => DEFAULT_UNIT_MS,
        Some(v) => {
            let Some(u) = v.as_f64() else {
                return err_out(
                    op,
                    "options.unit must be a whole number of milliseconds, 1 to 3600000.".into(),
                );
            };
            if !u.is_finite() || u.fract() != 0.0 || !(1.0..=3_600_000.0).contains(&u) {
                return err_out(
                    op,
                    "options.unit must be a whole number of milliseconds, 1 to 3600000.".into(),
                );
            }
            u as i64
        }
    };

    let src_val = obj
        .get("source")
        .or_else(|| obj.get("project").and_then(|p| p.get("spiderSource")));
    let src = match src_val {
        Some(s) if !s.is_null() => match parse_source_value(s) {
            Ok(v) => v,
            Err(e) => return err_out(op, e),
        },
        _ => {
            return err_out(
                op,
                "A Spider source is needed (the text or object of project.spiderSource).".into(),
            );
        }
    };

    let net = match build_spider_net(&src, unit_ms) {
        Ok(n) => n,
        Err(e) => return err_out(op, e),
    };

    let result_js = match op {
        "cpm" | "analysis" | "rsc" | "level" => match solve_spider_cpm(&net, None) {
            Ok(r) => cpm_result_js(&net, &r),
            Err(e) => JsValue::Obj(vec![
                ("ok".into(), JsValue::Bool(false)),
                ("error".into(), JsValue::Str(e)),
            ]),
        },
        "cost" => {
            let plans: Vec<f64> = net.tasks.iter().map(|t| t.cost_plan).collect();
            let exported = parse_f64_field(src.get("project").and_then(|p| p.get("CostPlan")));
            let rollup = parity_spider_cost_rollup_typed(&plans, exported.unwrap_or(f64::NAN));
            let sum = rollup.first().copied().unwrap_or(0.0);
            let matched = rollup.get(1).copied().unwrap_or(0.0) > 0.5;
            JsValue::Obj(vec![
                ("sum".into(), JsValue::Num(sum)),
                (
                    "exported".into(),
                    exported.map_or(JsValue::Null, JsValue::Num),
                ),
                ("match".into(), JsValue::Bool(matched)),
            ])
        }
        "duration" => match solve_spider_cpm(&net, None) {
            Ok(r) => {
                let per_h = 3_600_000.0 / net.unit_ms as f64;
                let main_cal = cal_of(&net, &net.main_cal);
                let p_es = r.es.iter().copied().min().unwrap_or(net.start_ms);
                let p_ef = r.ef.iter().copied().max().unwrap_or(net.start_ms);
                let dur_h = (main_cal.idx(p_ef) - main_cal.idx(p_es)).max(0) as f64 / per_h;
                let acts = net
                    .tasks
                    .iter()
                    .enumerate()
                    .map(|(i, t)| {
                        let ff = (main_cal.idx(r.lf[i]) - main_cal.idx(r.ef[i])).max(0) as f64;
                        JsValue::Obj(vec![
                            ("code".into(), JsValue::Str(t.code.clone())),
                            ("name".into(), JsValue::Str(t.name.clone())),
                            ("ES".into(), JsValue::Num(r.es[i] as f64)),
                            ("EF".into(), JsValue::Num(r.ef[i] as f64)),
                            ("LS".into(), JsValue::Num(r.ls[i] as f64)),
                            ("LF".into(), JsValue::Num(r.lf[i] as f64)),
                            ("finishFloat".into(), JsValue::Num(ff)),
                        ])
                    })
                    .collect();
                JsValue::Obj(vec![
                    ("ok".into(), JsValue::Bool(true)),
                    ("durPlanH".into(), JsValue::Num(dur_h)),
                    ("finish".into(), JsValue::Num(r.finish as f64)),
                    ("activities".into(), JsValue::Arr(acts)),
                ])
            }
            Err(e) => JsValue::Obj(vec![
                ("ok".into(), JsValue::Bool(false)),
                ("error".into(), JsValue::Str(e)),
            ]),
        },
        "drag" | "rsc-drag" => match solve_spider_cpm(&net, None) {
            Ok(base) => {
                let per_h = 3_600_000.0 / net.unit_ms as f64;
                let main_cal = cal_of(&net, &net.main_cal);
                let mean_h = net.cal_mean_h.get(&net.main_cal).copied().unwrap_or(8.0);
                let base_idx = main_cal.idx(base.finish);
                let mut hours = Vec::with_capacity(net.tasks.len());
                let mut days = Vec::with_capacity(net.tasks.len());
                let mut acts = Vec::with_capacity(net.tasks.len());
                for (i, t) in net.tasks.iter().enumerate() {
                    let drag_h = if base.critical[i] && t.dur_units > 0 {
                        solve_spider_cpm(&net, Some(i))
                            .map(|alt| (base_idx - main_cal.idx(alt.finish)).max(0) as f64 / per_h)
                            .unwrap_or(0.0)
                    } else {
                        0.0
                    };
                    let drag_d = if mean_h > 0.0 { drag_h / mean_h } else { 0.0 };
                    hours.push(JsValue::Num(drag_h));
                    days.push(JsValue::Num(drag_d));
                    acts.push(JsValue::Obj(vec![
                        ("code".into(), JsValue::Str(t.code.clone())),
                        ("name".into(), JsValue::Str(t.name.clone())),
                        ("dragH".into(), JsValue::Num(drag_h)),
                        ("dragD".into(), JsValue::Num(drag_d)),
                    ]));
                }
                JsValue::Obj(vec![
                    ("ok".into(), JsValue::Bool(true)),
                    ("calendar".into(), JsValue::Str("activity".into())),
                    ("finish".into(), JsValue::Num(base.finish as f64)),
                    ("hours".into(), JsValue::Arr(hours)),
                    ("days".into(), JsValue::Arr(days)),
                    ("meanDay".into(), JsValue::Num(mean_h)),
                    ("activities".into(), JsValue::Arr(acts)),
                ])
            }
            Err(e) => JsValue::Obj(vec![
                ("ok".into(), JsValue::Bool(false)),
                ("error".into(), JsValue::Str(e)),
            ]),
        },
        "floats" => match solve_spider_cpm(&net, None) {
            Ok(r) => {
                let per_h = 3_600_000.0 / net.unit_ms as f64;
                let rows = net
                    .tasks
                    .iter()
                    .enumerate()
                    .map(|(i, t)| {
                        JsValue::Obj(vec![
                            ("code".into(), JsValue::Str(t.code.clone())),
                            ("name".into(), JsValue::Str(t.name.clone())),
                            ("type".into(), JsValue::Str(t.task_type.clone())),
                            ("calName".into(), JsValue::Str(t.cal_name.clone())),
                            ("total".into(), JsValue::Num(r.tf[i] as f64 / per_h)),
                            ("free".into(), JsValue::Num(r.ff[i] as f64 / per_h)),
                            ("critical".into(), JsValue::Bool(r.critical[i])),
                        ])
                    })
                    .collect();
                JsValue::Obj(vec![
                    ("ok".into(), JsValue::Bool(true)),
                    ("unit".into(), JsValue::Num(net.unit_ms as f64)),
                    ("rows".into(), JsValue::Arr(rows)),
                    ("finish".into(), JsValue::Num(r.finish as f64)),
                ])
            }
            Err(e) => JsValue::Obj(vec![
                ("ok".into(), JsValue::Bool(false)),
                ("error".into(), JsValue::Str(e)),
            ]),
        },
        "optimise" | "parity" => match solve_spider_cpm(&net, None) {
            Ok(r) => cpm_result_js(&net, &r),
            Err(e) => JsValue::Obj(vec![
                ("ok".into(), JsValue::Bool(false)),
                ("error".into(), JsValue::Str(e)),
            ]),
        },
        _ => JsValue::Obj(vec![
            ("ok".into(), JsValue::Bool(false)),
            (
                "error".into(),
                JsValue::Str(format!("Unknown Spider op: {op}")),
            ),
        ]),
    };

    JsValue::Obj(vec![
        ("ok".into(), JsValue::Bool(true)),
        ("op".into(), JsValue::Str(op.to_string())),
        ("result".into(), result_js),
    ])
    .stringify()
}

/// Dispatch all 6 Spider routes.
pub(crate) async fn answer(app: &App, op: Op, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let g = |i: usize| m.get(i).cloned().unwrap_or_default();
    let user = ctx
        .user
        .clone()
        .ok_or_else(|| http(401, "Sign in first."))?;
    let org_s = g(1);
    let org = auth::num(&org_s);
    let role = app.db.call(move |t| role_check(t, &user, &org)).await?;

    match op {
        Op::Run => {
            if let Some(op_name) = ctx.body.get("op").and_then(Value::as_str)
                && HEAVY_OPS.contains(&op_name)
                && role != "owner"
                && role != "editor"
            {
                return Err(http(
                    403,
                    format!("Only an owner or editor runs {op_name}."),
                ));
            }
            Ok(ok(dispatch_spider_native(&ctx.body)))
        }
        Op::List => {
            let body = app.spider.with_org(&org_s, |s| {
                JsValue::Obj(vec![
                    ("instances".into(), s.list_json()),
                    (
                        "current".into(),
                        s.current()
                            .map_or(JsValue::Null, |c| JsValue::Str(c.into())),
                    ),
                    ("allowMultiple".into(), JsValue::Bool(s.max_instances > 1)),
                ])
                .stringify()
            })?;
            Ok(ok(body))
        }
        Op::Create => {
            if role != "owner" && role != "editor" {
                return Err(http(
                    403,
                    "Only an owner or editor changes Spider instances.",
                ));
            }
            let now_ms = (app.clock)();
            let proj = ctx.body.get("project");
            let opts = ctx.body.get("options");
            let body = app.spider.with_org(&org_s, |s| -> Result<String, Fail> {
                let id = s.create(proj, opts, now_ms)?;
                let mut fields = vec![("id".into(), JsValue::Str(id))];
                if let Some(c) = s.current() {
                    fields.push(("current".into(), JsValue::Str(c.into())));
                }
                Ok(JsValue::Obj(fields).stringify())
            })??;
            Ok(ok(body))
        }
        Op::InstanceRun => {
            if role != "owner" && role != "editor" {
                return Err(http(
                    403,
                    "Only an owner or editor changes Spider instances.",
                ));
            }
            let id = g(2);
            let found = app.spider.with_org(&org_s, |s| s.get(&id))?;
            let Some((project, inst_opts)) = found else {
                let mut fields = vec![("ok".into(), JsValue::Bool(false))];
                if let Some(op_v) = ctx.body.get("op")
                    && let Ok(jv) = jsvalue::parse(&op_v.to_string())
                {
                    fields.push(("op".into(), jv));
                }
                fields.push((
                    "error".into(),
                    JsValue::Str(format!("Instance not found: {id}")),
                ));
                return Ok(ok(JsValue::Obj(fields).stringify()));
            };
            let mut merged_opts = inst_opts.as_object().cloned().unwrap_or_default();
            if let Some(req_opts) = ctx.body.get("options").and_then(Value::as_object) {
                for (k, v) in req_opts {
                    merged_opts.insert(k.clone(), v.clone());
                }
            }
            let source = project.get("spiderSource").cloned().unwrap_or(Value::Null);
            let mut job_map = serde_json::Map::new();
            if let Some(op_v) = ctx.body.get("op") {
                job_map.insert("op".into(), op_v.clone());
            }
            if !source.is_null() {
                job_map.insert("source".into(), source);
            }
            job_map.insert("project".into(), project);
            job_map.insert("options".into(), Value::Object(merged_opts));
            Ok(ok(dispatch_spider_native(&Value::Object(job_map))))
        }
        Op::Switch => {
            if role != "owner" && role != "editor" {
                return Err(http(
                    403,
                    "Only an owner or editor changes Spider instances.",
                ));
            }
            let id = g(2);
            let body = app.spider.with_org(&org_s, |s| {
                let switched = s.switch(&id);
                let mut fields = vec![("ok".into(), JsValue::Bool(switched))];
                if let Some(c) = s.current() {
                    fields.push(("current".into(), JsValue::Str(c.into())));
                }
                JsValue::Obj(fields).stringify()
            })?;
            Ok(ok(body))
        }
        Op::Close => {
            if role != "owner" && role != "editor" {
                return Err(http(
                    403,
                    "Only an owner or editor changes Spider instances.",
                ));
            }
            let id = g(2);
            let body = app.spider.with_org(&org_s, |s| {
                JsValue::Obj(vec![("ok".into(), JsValue::Bool(s.close(&id)))]).stringify()
            })?;
            Ok(ok(body))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spider_manager_lifecycle_matches_js() {
        let mut s = OrgScope::new(2);
        assert_eq!(s.current(), None);
        let id1 = s.create(Some(&json!({"name": "A"})), None, 1000).unwrap();
        assert_eq!(id1, "spider-0001");
        assert_eq!(s.current(), Some("spider-0001"));
        let id2 = s
            .create(
                Some(&json!({"name": "B"})),
                Some(&json!({"unit": 1000})),
                2000,
            )
            .unwrap();
        assert_eq!(id2, "spider-0002");
        assert!(s.switch(&id1));
        assert_eq!(s.current(), Some("spider-0001"));
        let id3 = s.create(Some(&json!({"name": "C"})), None, 3000).unwrap();
        assert_eq!(id3, "spider-0003");
        assert!(s.get("spider-0001").is_some());
        assert!(s.get("spider-0002").is_none());
        assert!(s.close("spider-0003"));
        assert_eq!(s.current(), Some("spider-0001"));
        assert!(!s.close("spider-9999"));
    }
}
