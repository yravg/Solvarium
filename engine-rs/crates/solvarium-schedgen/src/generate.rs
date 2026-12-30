//! Deterministic multi-industry schedule generator matching `app/src/schedgen/generate/`.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use serde::{Deserialize, Serialize};
use solvarium_core::Calendar;
use solvarium_cpm::{Activity as CpmActivity, Link as CpmLink, LinkType, Project as CpmProject};

use crate::calendar::{BuiltCalendar, build_calendar, parse_iso_days};
use crate::knowledge::{
    IndustrySpec, industry_by_id, industry_of, material_by_id, parse_pairs, phase_name, role_by_id,
    type_by_id,
};
use crate::rng::{SchedRng, hash32, js_round};

const COLORS: [&str; 8] = [
    "#3E7CB1", "#2F6B4F", "#C88A2D", "#7D5BA6", "#B5523B", "#2A8C8C", "#8C6D2A", "#5B6B7D",
];

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenSpecInput {
    #[serde(default)]
    pub industry: Option<String>,
    #[serde(default)]
    pub brief: Option<String>,
    #[serde(default)]
    pub size: Option<f64>,
    #[serde(default)]
    pub budget: Option<f64>,
    #[serde(default)]
    pub start: Option<String>,
    #[serde(default)]
    pub region: Option<String>,
    #[serde(default)]
    pub calendar: Option<String>,
    #[serde(default)]
    pub detail: Option<String>,
    #[serde(default)]
    pub seed: Option<u32>,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub versions: Option<usize>,
    /// Optional zone cap override (default: 40 for detailed, 8 for standard, 3 for summary).
    /// Setting e.g. `maxZones: 120` allows 1,000+ activity deterministic scale generation.
    #[serde(default)]
    pub max_zones: Option<usize>,
    /// Optional flag to skip `tighten_float` (default: false = run `tighten_float` matching JS).
    #[serde(default)]
    pub skip_tighten: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolvedSpec {
    pub industry: String,
    pub size: f64,
    pub start: String,
    pub region: String,
    pub week: Option<[u8; 7]>,
    pub hours: u32,
    pub week_default: [u8; 7],
    pub detail: String,
    pub seed: u32,
    pub name: String,
    pub versions: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub budget: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GenPred {
    pub id: String,
    #[serde(rename = "type")]
    pub link_type: String,
    pub lag: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenActivity {
    pub id: String,
    pub name: String,
    pub dur: i64,
    pub preds: Vec<GenPred>,
    pub req: BTreeMap<String, i64>,
    pub wbs: String,
    pub cal: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bl_start: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bl_finish: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub status: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub act_start: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub act_finish: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub remain: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pct: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GenResource {
    pub id: String,
    pub name: String,
    pub cap: i64,
    pub rate: i64,
    pub color: String,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenProject {
    pub key: String,
    pub name: String,
    pub unit: String,
    pub horizon: i32,
    pub default_cal: String,
    pub calendar: BuiltCalendar,
    pub resources: Vec<GenResource>,
    pub activities: Vec<GenActivity>,
    pub day_cost: i64,
    pub currency: String,
    pub start_date: String,
    pub data_date: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ThreePoint {
    pub o: i64,
    pub ml: i64,
    pub p: i64,
    pub e: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActMeta {
    #[serde(rename = "type")]
    pub act_type: String,
    pub item: Option<usize>,
    pub zone: Option<usize>,
    pub qty: f64,
    pub unit: String,
    pub crews: i64,
    pub prod: Option<f64>,
    pub phase: String,
    pub cost: i64,
    pub cost_res: i64,
    pub cost_mat: i64,
    pub cc: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgressVersion {
    pub no: usize,
    pub data_date: i64,
    pub done: usize,
    pub active: usize,
    pub pct_time: i64,
    pub activities: Vec<GenActivity>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenResult {
    pub ok: bool,
    pub spec: ResolvedSpec,
    pub project: GenProject,
    pub makespan: i64,
    pub direct: i64,
    pub indirect_per_day: i64,
    pub float_links: usize,
    pub zones: Vec<String>,
    pub milestones: Vec<String>,
    pub tp: BTreeMap<String, ThreePoint>,
    pub cost_centres: BTreeMap<String, i64>,
    pub materials: BTreeMap<String, f64>,
    pub versions: Vec<ProgressVersion>,
    pub problems: Vec<String>,
}

fn fmt_js_num(x: f64) -> String {
    let r = js_round(x * 100.0) / 100.0;
    if r.fract() == 0.0 {
        format!("{}", r as i64)
    } else {
        let mut s = format!("{r}");
        if s.contains('.') {
            while s.ends_with('0') {
                s.pop();
            }
            if s.ends_with('.') {
                s.pop();
            }
        }
        s
    }
}

fn parse_cal_preset(s: &str) -> Option<([u8; 7], u32)> {
    match s {
        "5x8" => Some(([1, 1, 1, 1, 1, 0, 0], 8)),
        "6x10" => Some(([1, 1, 1, 1, 1, 1, 0], 10)),
        "7x12" => Some(([1, 1, 1, 1, 1, 1, 1], 12)),
        "5x10" => Some(([1, 1, 1, 1, 1, 0, 0], 10)),
        "6x8" => Some(([1, 1, 1, 1, 1, 1, 0], 8)),
        _ => None,
    }
}

/// Resolve and clamp a `GenSpecInput` matching `app/src/schedgen/generate/generate.js:resolveSpec`.
pub fn resolve_spec(spec: &GenSpecInput) -> ResolvedSpec {
    let industry_id = spec
        .industry
        .as_deref()
        .filter(|id| industry_by_id(id).is_some())
        .unwrap_or_else(|| {
            let text = spec.brief.as_deref().or(spec.name.as_deref()).unwrap_or("");
            industry_of(text)
        });
    let ind = industry_by_id(industry_id).unwrap_or(&crate::knowledge::INDUSTRIES[9]);
    let d = &ind.driver;
    let from_budget = spec
        .budget
        .filter(|&b| b > 0.0)
        .map(|b| (b / 1e6) * d.per_million);
    let raw_size = spec
        .size
        .filter(|&s| s > 0.0)
        .or(from_budget)
        .unwrap_or(d.dflt);
    // Allow exceeding driver.max only when max_zones is explicitly set for scale benchmarks
    let clamped = if spec.max_zones.is_some() {
        raw_size.max(d.min)
    } else {
        raw_size.clamp(d.min, d.max)
    };
    let size = js_round(clamped * 100.0) / 100.0;
    let cal_preset = spec.calendar.as_deref().and_then(parse_cal_preset);
    let start = spec
        .start
        .as_deref()
        .filter(|s| parse_iso_days(s).is_some())
        .unwrap_or("2027-01-04")
        .to_string();
    let region = spec
        .region
        .as_deref()
        .filter(|s| !s.is_empty())
        .unwrap_or(if industry_id == "offshore" {
            "ns"
        } else {
            "generic"
        })
        .to_string();
    let detail = match spec.detail.as_deref() {
        Some("summary") => "summary",
        Some("standard") => "standard",
        _ => "detailed",
    }
    .to_string();
    let seed = spec.seed.unwrap_or(1);
    let default_name = format!("{}, {} {}", ind.label, fmt_js_num(size), d.unit);
    let name: String = spec
        .name
        .as_deref()
        .filter(|s| !s.is_empty())
        .unwrap_or(&default_name)
        .chars()
        .take(120)
        .collect();
    let versions = spec.versions.unwrap_or(5).min(12);

    ResolvedSpec {
        industry: industry_id.to_string(),
        size,
        start,
        region,
        week: cal_preset.map(|c| c.0),
        hours: cal_preset.map_or(ind.cal_hours, |c| c.1),
        week_default: ind.cal_week.map(u8::from),
        detail,
        seed,
        name,
        versions,
        budget: spec.budget.filter(|&b| b > 0.0),
    }
}

pub struct ZoneInfo {
    pub label: String,
    pub units: f64,
}

pub fn zones_of(
    ind: &IndustrySpec,
    size: f64,
    detail: &str,
    max_zones: Option<usize>,
) -> Vec<ZoneInfo> {
    let per = ind.zone.per;
    let n = ((size / per - 1e-9).ceil() as usize).max(1);
    let cap = max_zones.unwrap_or(match detail {
        "summary" => 3,
        "standard" => 8,
        _ => 40,
    });
    let g = n.min(cap);
    let mut out = Vec::with_capacity(g);
    let nm = ind.zone.name;
    for i in 0..g {
        let a = (i * n) / g;
        let b = ((i + 1) * n) / g;
        let lo = (a as f64) * per;
        let hi = size.min((b as f64) * per);
        let one = b - a == 1;
        let label = if nm == "Section" {
            format!(
                "Section {} (km {}-{})",
                i + 1,
                fmt_js_num(lo),
                fmt_js_num(hi)
            )
        } else if nm == "Spread section" {
            format!(
                "Spread section {} (KP {}-{})",
                i + 1,
                fmt_js_num(lo),
                fmt_js_num(hi)
            )
        } else if one {
            format!("{nm} {}", a + 1)
        } else {
            format!("{nm}s {}-{b}", a + 1)
        };
        out.push(ZoneInfo {
            label,
            units: (hi - lo) / per,
        });
    }
    out
}

fn sizing(type_id: &str, qty: f64, detail: &str, rng: &mut SchedRng) -> (i64, i64, Option<f64>) {
    let Some(t) = type_by_id(type_id) else {
        return (1, 1, None);
    };
    let noise = (0.12 * rng.normal()).exp();
    if t.prod > 0.0 {
        let prod = t.prod * noise;
        let target = match detail {
            "summary" => 40.0,
            "standard" => 30.0,
            _ => 22.0,
        };
        let raw = qty / prod;
        let crews = (raw / target).ceil().clamp(1.0, 4.0) as i64;
        let dur = js_round(raw / crews as f64).max(1.0) as i64;
        let prod_r = js_round(prod * 1000.0) / 1000.0;
        (dur, crews, Some(prod_r))
    } else {
        let dur = js_round(t.fixed * (0.15 * rng.normal()).exp()).max(1.0) as i64;
        (dur, 1, None)
    }
}

fn crew_req(type_id: &str, crews: i64) -> BTreeMap<String, i64> {
    let mut req = BTreeMap::new();
    if let Some(t) = type_by_id(type_id) {
        for (r, n) in parse_pairs(t.crew) {
            req.insert(r.to_string(), (n as i64) * crews);
        }
    }
    req
}

fn is_side_type(t: &str) -> bool {
    matches!(t, "APR" | "SHD" | "PRC" | "DEL")
}

fn feeds_type(suffix: Option<&str>) -> Option<&'static str> {
    match suffix? {
        "facade" => Some("FAC"),
        "lifts" => Some("LFT"),
        "MEP plant" => Some("HVA"),
        "bearings and girders" => Some("FAB"),
        "long-lead equipment" => Some("HUP"),
        "turnaround materials" => Some("TPS"),
        "modules and inverters" => Some("MOD"),
        "line pipe" => Some("ROW"),
        "mills and crushers" => Some("PLT"),
        "medical equipment" => Some("MEQ"),
        _ => None,
    }
}

fn cure_lag(type_id: &str) -> i64 {
    match type_id {
        "FND" => 7,
        "SLB" => 5,
        "BRP" => 7,
        "DCK" => 14,
        _ => 0,
    }
}

fn build_cpm_project(acts: &[GenActivity], cal: &Calendar, horizon: i32) -> CpmProject {
    let cpm_acts: Vec<CpmActivity> = acts
        .iter()
        .map(|a| CpmActivity {
            id: a.id.clone(),
            dur: a.dur,
            cal: Some("SG1".to_string()),
            preds: a
                .preds
                .iter()
                .map(|p| CpmLink {
                    id: p.id.clone(),
                    kind: match p.link_type.as_str() {
                        "SS" => LinkType::Ss,
                        "FF" => LinkType::Ff,
                        "SF" => LinkType::Sf,
                        _ => LinkType::Fs,
                    },
                    lag: p.lag,
                })
                .collect(),
            req: Vec::new(),
        })
        .collect();
    CpmProject {
        horizon,
        default_cal: "SG1".to_string(),
        calendars: vec![cal.clone()],
        resources: Vec::new(),
        activities: cpm_acts,
    }
}

fn solve_cpm_for(
    acts: &[GenActivity],
    cal: &Calendar,
    horizon: i32,
) -> Result<solvarium_cpm::Cpm, String> {
    let proj = build_cpm_project(acts, cal, horizon);
    solvarium_cpm::solve_cpm(&proj).map_err(|e| e.to_string())
}

#[inline]
fn wd_at_fast(cal: &Calendar, t: i64) -> i64 {
    let h = i64::from(cal.horizon) + 1;
    if t < 0 {
        t
    } else if t > h {
        cal.wd_before(h) + (t - h)
    } else {
        cal.wd_before(t)
    }
}

#[inline]
fn ls_from_lf_fast(cal: &Calendar, lf: i64, d: i64) -> i64 {
    if d <= 0 {
        return lf;
    }
    let r = cal.max_start_for_finish(lf, d);
    if r < 0 { lf - d } else { r }
}

struct FastCpm {
    es: Vec<i64>,
    ef: Vec<i64>,
    ls: Vec<i64>,
    lf: Vec<i64>,
    tf: Vec<i64>,
    in_deg: Vec<u32>,
    queue: Vec<usize>,
    order: Vec<usize>,
}

impl FastCpm {
    fn new(n: usize) -> Self {
        Self {
            es: vec![0; n],
            ef: vec![0; n],
            ls: vec![0; n],
            lf: vec![0; n],
            tf: vec![0; n],
            in_deg: vec![0; n],
            queue: Vec::with_capacity(n),
            order: Vec::with_capacity(n),
        }
    }

    fn solve(
        &mut self,
        durs: &[i64],
        preds: &[Vec<(usize, LinkType, i64)>],
        succs: &[Vec<(usize, LinkType, i64)>],
        cal: &Calendar,
    ) -> bool {
        let n = durs.len();
        self.queue.clear();
        self.order.clear();
        for (i, p) in preds.iter().enumerate().take(n) {
            let deg = p.len() as u32;
            self.in_deg[i] = deg;
            if deg == 0 {
                self.queue.push(i);
            }
        }
        let mut head = 0usize;
        while head < self.queue.len() {
            let u = self.queue[head];
            head += 1;
            self.order.push(u);
            for &(v, _, _) in &succs[u] {
                self.in_deg[v] -= 1;
                if self.in_deg[v] == 0 {
                    self.queue.push(v);
                }
            }
        }
        if self.order.len() != n {
            return false;
        }
        let mut makespan = 0i64;
        for &i in &self.order {
            let d = durs[i];
            let mut logic = 0i64;
            for &(pi, kind, lag) in &preds[i] {
                let implied = match kind {
                    LinkType::Fs => cal.advance_work(self.ef[pi], lag),
                    LinkType::Ss => cal.advance_work(self.es[pi], lag),
                    LinkType::Ff => cal.min_start_for_finish(cal.advance_work(self.ef[pi], lag), d),
                    LinkType::Sf => cal.min_start_for_finish(cal.advance_work(self.es[pi], lag), d),
                };
                if implied > logic {
                    logic = implied;
                }
            }
            self.es[i] = logic;
            let ef = cal.add_work(logic, d);
            self.ef[i] = ef;
            if ef > makespan {
                makespan = ef;
            }
        }
        for &i in self.order.iter().rev() {
            let d = durs[i];
            let mut f = makespan;
            for &(si, kind, lag) in &succs[i] {
                let bound = match kind {
                    LinkType::Fs => cal.advance_work(self.ls[si], lag.saturating_neg()),
                    LinkType::Ss => {
                        cal.add_work(cal.advance_work(self.ls[si], lag.saturating_neg()), d)
                    }
                    LinkType::Ff => cal.advance_work(self.lf[si], lag.saturating_neg()),
                    LinkType::Sf => {
                        cal.add_work(cal.advance_work(self.lf[si], lag.saturating_neg()), d)
                    }
                };
                if bound < f {
                    f = bound;
                }
            }
            self.lf[i] = f;
            let ls = ls_from_lf_fast(cal, f, d).max(0);
            self.ls[i] = ls;
            self.tf[i] = wd_at_fast(cal, ls) - wd_at_fast(cal, self.es[i]);
        }
        true
    }
}

fn tighten_float(
    acts: &mut [GenActivity],
    meta_item: &[Option<usize>],
    meta_zone: &[Option<usize>],
    cal: &Calendar,
    limit_days: i64,
) -> usize {
    let n = acts.len();
    let id_to_idx: HashMap<&str, usize> = acts
        .iter()
        .enumerate()
        .map(|(i, a)| (a.id.as_str(), i))
        .collect();
    let durs: Vec<i64> = acts.iter().map(|a| a.dur).collect();
    let mut preds_idx: Vec<Vec<(usize, LinkType, i64)>> = vec![Vec::new(); n];
    let mut succs_idx: Vec<Vec<(usize, LinkType, i64)>> = vec![Vec::new(); n];
    for (i, a) in acts.iter().enumerate() {
        preds_idx[i].reserve(a.preds.len());
        for p in &a.preds {
            if let Some(&pi) = id_to_idx.get(p.id.as_str()) {
                let kind = match p.link_type.as_str() {
                    "SS" => LinkType::Ss,
                    "FF" => LinkType::Ff,
                    "SF" => LinkType::Sf,
                    _ => LinkType::Fs,
                };
                preds_idx[i].push((pi, kind, p.lag));
                succs_idx[pi].push((i, kind, p.lag));
            }
        }
    }
    drop(id_to_idx);

    let mut c = FastCpm::new(n);
    if !c.solve(&durs, &preds_idx, &succs_idx, cal) {
        return 0;
    }

    let mut skip = vec![false; n];
    let mut up = vec![0u32; n];
    let mut down = vec![0u32; n];
    let mut stamp = 0u32;
    let mut stack: Vec<usize> = Vec::with_capacity(64);
    let mut added = 0usize;

    while added < 400 {
        // Pick unskipped activity with TF > limit_days and preds.len() > 0, largest TF then smallest id
        let mut target: Option<usize> = None;
        for i in 0..n {
            if skip[i] || c.tf[i] <= limit_days || acts[i].preds.is_empty() {
                continue;
            }
            target = match target {
                None => Some(i),
                Some(best) => {
                    if c.tf[i] > c.tf[best] || (c.tf[i] == c.tf[best] && acts[i].id < acts[best].id)
                    {
                        Some(i)
                    } else {
                        Some(best)
                    }
                }
            };
        }
        let Some(xi) = target else {
            return added;
        };

        // Ancestors of xi via integer adjacency
        stamp = stamp.wrapping_add(1);
        stack.clear();
        stack.push(xi);
        while let Some(k) = stack.pop() {
            for &(pi, _, _) in &preds_idx[k] {
                if up[pi] != stamp {
                    up[pi] = stamp;
                    stack.push(pi);
                }
            }
        }

        let ef_x = c.ef[xi];
        let ord_x = meta_item[xi].map_or(-1i64, |v| v as i64);
        let mut best_y: Option<(usize, i64)> = None;
        for yi in 0..n {
            if yi == xi
                || durs[yi] <= 0
                || up[yi] == stamp
                || preds_idx[yi].iter().any(|&(pi, _, _)| pi == xi)
                || meta_item[yi].map_or(-1i64, |v| v as i64) < ord_x
            {
                continue;
            }
            let ls_y = c.es[yi] + c.tf[yi];
            if ls_y < ef_x || ls_y - ef_x > limit_days {
                continue;
            }
            let bonus = if meta_zone[yi] == meta_zone[xi] {
                -5
            } else {
                0
            };
            let sc = ls_y - ef_x + bonus;
            if best_y.is_none_or(|(_, bs)| sc < bs) {
                best_y = Some((yi, sc));
            }
        }
        if let Some((yi, _)) = best_y {
            let x_id = acts[xi].id.clone();
            acts[yi].preds.push(GenPred {
                id: x_id,
                link_type: "FS".to_string(),
                lag: 0,
            });
            preds_idx[yi].push((xi, LinkType::Fs, 0));
            succs_idx[xi].push((yi, LinkType::Fs, 0));
            added += 1;
            if !c.solve(&durs, &preds_idx, &succs_idx, cal) {
                return added;
            }
            continue;
        }

        // Else hold x back: find a predecessor w (descendants via succs_idx stack)
        down[xi] = stamp;
        stack.clear();
        stack.push(xi);
        while let Some(k) = stack.pop() {
            for &(si, _, _) in &succs_idx[k] {
                if down[si] != stamp {
                    down[si] = stamp;
                    stack.push(si);
                }
            }
        }
        let ls_x = c.es[xi] + c.tf[xi];
        let mut best_w: Option<(usize, i64)> = None;
        for ai in 0..n {
            if down[ai] == stamp
                || durs[ai] <= 0
                || preds_idx[xi].iter().any(|&(pi, _, _)| pi == ai)
            {
                continue;
            }
            let ef_a = c.ef[ai];
            if ef_a > ls_x || ls_x - ef_a > limit_days || ef_a <= c.es[xi] {
                continue;
            }
            let bonus = if meta_zone[ai] == meta_zone[xi] {
                -5
            } else {
                0
            };
            let sc = ls_x - ef_a + bonus;
            if best_w.is_none_or(|(_, ws)| sc < ws) {
                best_w = Some((ai, sc));
            }
        }
        if let Some((wi, _)) = best_w {
            let w_id = acts[wi].id.clone();
            acts[xi].preds.push(GenPred {
                id: w_id,
                link_type: "FS".to_string(),
                lag: 0,
            });
            preds_idx[xi].push((wi, LinkType::Fs, 0));
            succs_idx[wi].push((xi, LinkType::Fs, 0));
            added += 1;
            if !c.solve(&durs, &preds_idx, &succs_idx, cal) {
                return added;
            }
        } else {
            skip[xi] = true;
        }
    }
    added
}

fn spec_seed_json(s: &ResolvedSpec) -> String {
    let week_str = match s.week {
        Some(w) => format!(
            "[{},{},{},{},{},{},{}]",
            w[0], w[1], w[2], w[3], w[4], w[5], w[6]
        ),
        None => "null".to_string(),
    };
    format!(
        "[\"{}\",{},\"{}\",\"{}\",{},{},\"{}\",{}]",
        s.industry,
        fmt_js_num(s.size),
        s.start,
        s.region,
        week_str,
        s.hours,
        s.detail,
        s.seed
    )
}

/// Generate a complete deterministic project matching `app/src/schedgen/generate/generate.js`.
pub fn generate_project(input: &GenSpecInput) -> GenResult {
    let s = resolve_spec(input);
    let ind = industry_by_id(&s.industry).unwrap_or(&crate::knowledge::INDUSTRIES[9]);
    let rng = SchedRng::new(hash32(&spec_seed_json(&s)));

    // 1. Build network
    let net_rng = rng.fork("net");
    let zones = zones_of(ind, s.size, &s.detail, input.max_zones);
    let mut acts: Vec<GenActivity> = Vec::with_capacity(zones.len() * ind.items.len() + 16);
    let mut meta_type: Vec<String> = Vec::new();
    let mut meta_item: Vec<Option<usize>> = Vec::new();
    let mut meta_zone: Vec<Option<usize>> = Vec::new();
    let mut meta_qty: Vec<f64> = Vec::new();
    let mut meta_phase: Vec<String> = Vec::new();
    let mut seq = 0usize;

    struct BuiltItem {
        type_id: &'static str,
        mode: char,
        suffix: Option<&'static str>,
        act_indices: Vec<usize>,
    }
    let mut items: Vec<BuiltItem> = Vec::with_capacity(ind.items.len());

    let mut add_act = |type_id: &str,
                       name: String,
                       qty: f64,
                       zone: Option<usize>,
                       item: Option<usize>,
                       acts: &mut Vec<GenActivity>,
                       meta_type: &mut Vec<String>,
                       meta_item: &mut Vec<Option<usize>>,
                       meta_zone: &mut Vec<Option<usize>>,
                       meta_qty: &mut Vec<f64>,
                       meta_phase: &mut Vec<String>|
     -> usize {
        let mut sz_rng = net_rng.fork(&format!("size{seq}"));
        let (dur, crews, _prod) = sizing(type_id, qty, &s.detail, &mut sz_rng);
        seq += 1;
        let id = format!("A{}", 1000 + 10 * seq);
        let ph = type_by_id(type_id).map_or("PRE", |t| t.ph);
        let mut wbs = phase_name(ph).to_string();
        if let Some(zi) = zone {
            wbs.push_str(" / ");
            wbs.push_str(&zones[zi].label);
        }
        let idx = acts.len();
        acts.push(GenActivity {
            id,
            name,
            dur,
            preds: Vec::new(),
            req: crew_req(type_id, crews),
            wbs,
            cal: "SG1".to_string(),
            bl_start: None,
            bl_finish: None,
            status: None,
            act_start: None,
            act_finish: None,
            remain: None,
            pct: None,
        });
        meta_type.push(type_id.to_string());
        meta_item.push(item);
        meta_zone.push(zone);
        meta_qty.push(js_round(qty * 100.0) / 100.0);
        meta_phase.push(ph.to_string());
        idx
    };

    for (k, spec_it) in ind.items.iter().enumerate() {
        let Some(t) = type_by_id(spec_it.type_id) else {
            continue;
        };
        let base = match spec_it.suffix {
            Some(suf) => format!("{} - {suf}", t.name),
            None => t.name.to_string(),
        };
        let mut act_indices = Vec::new();
        if spec_it.mode == 'z' {
            for (zi, z) in zones.iter().enumerate() {
                let idx = add_act(
                    spec_it.type_id,
                    format!("{base}, {}", z.label),
                    spec_it.qty * z.units,
                    Some(zi),
                    Some(k),
                    &mut acts,
                    &mut meta_type,
                    &mut meta_item,
                    &mut meta_zone,
                    &mut meta_qty,
                    &mut meta_phase,
                );
                act_indices.push(idx);
            }
        } else {
            let qty = if spec_it.mode == 's' {
                spec_it.qty * s.size
            } else {
                spec_it.qty
            };
            let mut pr_rng = net_rng.fork(&format!("probe{k}"));
            let (probe_dur, _, _) = sizing(spec_it.type_id, qty, &s.detail, &mut pr_rng);
            let div = if t.prod > 0.0 {
                if s.detail == "summary" { 45.0 } else { 30.0 }
            } else {
                40.0
            };
            let max_p = if t.prod > 0.0 { 8 } else { 4 };
            let parts = ((probe_dur as f64 / div).ceil() as usize).clamp(1, max_p);
            for i in 0..parts {
                let label = if parts > 1 {
                    if t.prod > 0.0 {
                        format!("{base} (part {} of {parts})", i + 1)
                    } else {
                        format!("{base} (stage {} of {parts})", i + 1)
                    }
                } else {
                    base.clone()
                };
                let idx = add_act(
                    spec_it.type_id,
                    label,
                    qty / parts as f64,
                    None,
                    Some(k),
                    &mut acts,
                    &mut meta_type,
                    &mut meta_item,
                    &mut meta_zone,
                    &mut meta_qty,
                    &mut meta_phase,
                );
                if t.prod <= 0.0 {
                    acts[idx].dur = js_round(probe_dur as f64 / parts as f64).max(1.0) as i64;
                }
                act_indices.push(idx);
            }
        }
        items.push(BuiltItem {
            type_id: spec_it.type_id,
            mode: spec_it.mode,
            suffix: spec_it.suffix,
            act_indices,
        });
    }

    let add_link = |acts: &mut [GenActivity], from: usize, to: usize, lag: i64| {
        let from_id = acts[from].id.clone();
        if !acts[to].preds.iter().any(|p| p.id == from_id) {
            acts[to].preds.push(GenPred {
                id: from_id,
                link_type: "FS".to_string(),
                lag,
            });
        }
    };

    // Crew flow inside each item
    for it in &items {
        for i in 1..it.act_indices.len() {
            add_link(&mut acts, it.act_indices[i - 1], it.act_indices[i], 0);
        }
    }

    // Main chain
    let main_idx: Vec<usize> = items
        .iter()
        .enumerate()
        .filter(|(_, it)| !is_side_type(it.type_id))
        .map(|(i, _)| i)
        .collect();
    let zi: Vec<usize> = main_idx
        .iter()
        .enumerate()
        .filter(|&(_, &mi)| items[mi].mode == 'z')
        .map(|(i, _)| i)
        .collect();
    let fz = zi.first().copied().unwrap_or(main_idx.len());
    let lz = zi.last().copied().unwrap_or(main_idx.len());

    let mut cand: Vec<(usize, usize, &'static str)> = Vec::new();
    for i in 1..main_idx.len() {
        let a = &items[main_idx[i - 1]];
        let b = &items[main_idx[i]];
        let a_last = *a.act_indices.last().unwrap_or(&0);
        let b_first = *b.act_indices.first().unwrap_or(&0);
        if i <= fz || i > lz + 1 {
            add_link(&mut acts, a_last, b_first, 0);
            continue;
        }
        if i == lz + 1 {
            for &k in &zi {
                let k_last = *items[main_idx[k]].act_indices.last().unwrap_or(&0);
                add_link(&mut acts, k_last, b_first, 0);
            }
            continue;
        }
        if b.mode != 'z' {
            if let Some(&prev_k) = zi.iter().filter(|&&k| k < i).max() {
                let p_last = *items[main_idx[prev_k]].act_indices.last().unwrap_or(&0);
                add_link(&mut acts, p_last, b_first, 0);
            }
            if let Some(&after_mi) = main_idx.get(lz + 1) {
                let b_last = *b.act_indices.last().unwrap_or(&0);
                let after_first = *items[after_mi].act_indices.first().unwrap_or(&0);
                add_link(&mut acts, b_last, after_first, 0);
            }
            continue;
        }
        if let Some(&prev_k) = zi.iter().filter(|&&k| k < i).max() {
            let pz = &items[main_idx[prev_k]];
            for (z, &x) in pz.act_indices.iter().enumerate() {
                if let Some(&y) = b.act_indices.get(z) {
                    add_link(&mut acts, x, y, 0);
                    cand.push((x, y, pz.type_id));
                }
            }
        }
    }

    // Side paths
    let anchor_idx = items
        .iter()
        .position(|x| x.type_id == "DES" || x.type_id == "TAP")
        .or_else(|| items.iter().position(|x| x.type_id == "MOB"))
        .or_else(|| main_idx.first().copied());
    let first_site_pos = main_idx.iter().position(|&mi| {
        let t = items[mi].type_id;
        let ph = type_by_id(t).map_or("", |x| x.ph);
        matches!(ph, "SIT" | "LIN" | "SUB" | "SHD") || t == "SET"
    });
    if let Some(anc) = anchor_idx {
        let anc_last = *items[anc].act_indices.last().unwrap_or(&0);
        for it in items.iter().filter(|x| is_side_type(x.type_id)) {
            let it_first = *it.act_indices.first().unwrap_or(&0);
            let it_last = *it.act_indices.last().unwrap_or(&0);
            add_link(&mut acts, anc_last, it_first, 0);
            let mut to_mi = if it.type_id == "APR" {
                first_site_pos.map(|p| main_idx[p])
            } else if it.type_id == "SHD" {
                main_idx.iter().copied().find(|&mi| {
                    let ph = type_by_id(items[mi].type_id).map_or("", |x| x.ph);
                    matches!(ph, "STR" | "ENV" | "MEP" | "FIN")
                })
            } else {
                feeds_type(it.suffix)
                    .and_then(|ft| main_idx.iter().copied().find(|&mi| items[mi].type_id == ft))
                    .or_else(|| {
                        main_idx.iter().copied().find(|&mi| {
                            let ph = type_by_id(items[mi].type_id).map_or("", |x| x.ph);
                            matches!(ph, "STR" | "INS" | "MEP" | "PRO" | "HUC") && mi != anc
                        })
                    })
            };
            if it.type_id == "PRC"
                && let (Some(tmi), Some(&fz_mi), Some(fsp)) =
                    (to_mi, main_idx.get(fz), first_site_pos)
                && tmi == fz_mi
                && fsp < fz
            {
                to_mi = Some(main_idx[fsp]);
            }
            if let Some(tmi) = to_mi {
                let to_first = *items[tmi].act_indices.first().unwrap_or(&0);
                add_link(&mut acts, it_last, to_first, 0);
            }
        }
    }

    // Cure lags within DCMA 4% lag budget
    let mut lags = 0usize;
    let total_links =
        acts.iter().map(|a| a.preds.len()).sum::<usize>() as f64 + acts.len() as f64 * 0.15;
    let lag_budget = 0.04 * total_links;
    for &(x, y, ta) in &cand {
        let cure = cure_lag(ta);
        if cure > 0 && (lags + 1) as f64 <= lag_budget {
            let x_id = acts[x].id.clone();
            if let Some(p) = acts[y].preds.iter_mut().find(|p| p.id == x_id) {
                p.lag = cure;
                lags += 1;
            }
        }
    }

    // Milestones: M0010, phase completions, M9990
    let mut milestones: Vec<String> = Vec::new();
    let add_ms = |mid: String,
                  name: String,
                  acts: &mut Vec<GenActivity>,
                  meta_type: &mut Vec<String>,
                  meta_item: &mut Vec<Option<usize>>,
                  meta_zone: &mut Vec<Option<usize>>,
                  meta_qty: &mut Vec<f64>,
                  meta_phase: &mut Vec<String>|
     -> usize {
        let idx = acts.len();
        acts.push(GenActivity {
            id: mid,
            name,
            dur: 0,
            preds: Vec::new(),
            req: BTreeMap::new(),
            wbs: "Key milestones".to_string(),
            cal: "SG1".to_string(),
            bl_start: None,
            bl_finish: None,
            status: None,
            act_start: None,
            act_finish: None,
            remain: None,
            pct: None,
        });
        meta_type.push("MS".to_string());
        meta_item.push(None);
        meta_zone.push(None);
        meta_qty.push(0.0);
        meta_phase.push("MS".to_string());
        idx
    };

    let m0_idx = add_ms(
        "M0010".to_string(),
        "Notice to proceed".to_string(),
        &mut acts,
        &mut meta_type,
        &mut meta_item,
        &mut meta_zone,
        &mut meta_qty,
        &mut meta_phase,
    );
    milestones.push("M0010".to_string());

    for ph in ["SUB", "STR", "ENV", "LIN", "INS", "HUC", "SHD", "MEP"] {
        let in_ph: Vec<usize> = (0..acts.len()).filter(|&i| meta_phase[i] == ph).collect();
        if in_ph.len() < 2 {
            continue;
        }
        let mut pred_in_ph: HashSet<&str> = HashSet::new();
        for &si in &in_ph {
            for p in &acts[si].preds {
                pred_in_ph.insert(p.id.as_str());
            }
        }
        let ends: Vec<usize> = in_ph
            .iter()
            .copied()
            .filter(|&ai| !pred_in_ph.contains(acts[ai].id.as_str()))
            .collect();
        let mid = format!("M{:04}", 10 * (milestones.len() + 1));
        let mi = add_ms(
            mid.clone(),
            format!("{} complete", phase_name(ph)),
            &mut acts,
            &mut meta_type,
            &mut meta_item,
            &mut meta_zone,
            &mut meta_qty,
            &mut meta_phase,
        );
        for e in ends {
            add_link(&mut acts, e, mi, 0);
        }
        milestones.push(mid);
    }

    let mf_idx = add_ms(
        "M9990".to_string(),
        "Project completion".to_string(),
        &mut acts,
        &mut meta_type,
        &mut meta_item,
        &mut meta_zone,
        &mut meta_qty,
        &mut meta_phase,
    );
    milestones.push("M9990".to_string());

    let has_succ: HashSet<String> = acts
        .iter()
        .flat_map(|a| a.preds.iter().map(|p| p.id.clone()))
        .collect();
    for i in 0..acts.len() {
        if i != m0_idx && acts[i].preds.is_empty() {
            add_link(&mut acts, m0_idx, i, 0);
        }
        if i != mf_idx && !has_succ.contains(&acts[i].id) {
            add_link(&mut acts, i, mf_idx, 0);
        }
    }

    // 2. Calendar & horizon
    let sum_dur: i64 = acts.iter().map(|a| a.dur).sum();
    let horizon = (((sum_dur as f64) * 1.6).ceil() as i32 + 400).min(12_000);
    let week_arg = match s.week {
        Some(w) => Some(w.map(|v| v != 0)),
        None if s.region == "me" => None,
        None => Some(s.week_default.map(|v| v != 0)),
    };
    let mut cal_rng = rng.fork("cal");
    let (cal, cal_meta) = build_calendar(
        &s.start,
        week_arg,
        s.hours,
        &s.region,
        ind.weather,
        horizon,
        &mut cal_rng,
    );

    // 3. Resources
    let mut role_set: BTreeSet<String> = BTreeSet::new();
    for a in &acts {
        for r in a.req.keys() {
            role_set.insert(r.clone());
        }
    }
    let mut resources: Vec<GenResource> = role_set
        .into_iter()
        .enumerate()
        .map(|(i, r)| {
            let rs = role_by_id(&r);
            GenResource {
                id: r.clone(),
                name: rs.map_or(r, |x| x.name.to_string()),
                cap: 1,
                rate: rs.map_or(0, |x| js_round(x.rate * f64::from(s.hours)) as i64),
                color: COLORS[i % COLORS.len()].to_string(),
                kind: rs.map_or("labour", |x| x.kind).to_string(),
            }
        })
        .collect();

    // 4. Tighten float & solve CPM
    let float_links = if input.skip_tighten == Some(true) {
        0
    } else {
        tighten_float(&mut acts, &meta_item, &meta_zone, &cal, 40)
    };
    let cpm = match solve_cpm_for(&acts, &cal, horizon) {
        Ok(c) => c,
        Err(err) => {
            return GenResult {
                ok: false,
                spec: s.clone(),
                project: GenProject {
                    key: "schedgen".to_string(),
                    name: s.name,
                    unit: "d".to_string(),
                    horizon,
                    default_cal: "SG1".to_string(),
                    calendar: cal_meta,
                    resources,
                    activities: acts,
                    day_cost: 0,
                    currency: ind.currency.to_string(),
                    start_date: s.start,
                    data_date: 0,
                },
                makespan: 0,
                direct: 0,
                indirect_per_day: 0,
                float_links,
                zones: zones.into_iter().map(|z| z.label).collect(),
                milestones,
                tp: BTreeMap::new(),
                cost_centres: BTreeMap::new(),
                materials: BTreeMap::new(),
                versions: Vec::new(),
                problems: vec![format!("the network does not schedule: {err}")],
            };
        }
    };

    // 5. Resource caps: 85% of CPM peak, >= largest single demand
    let span_len = (cpm.makespan.max(0) as usize) + 2;
    let mut peak: HashMap<&str, Vec<f64>> = HashMap::new();
    let mut single: HashMap<&str, i64> = HashMap::new();
    for (i, a) in acts.iter().enumerate() {
        let es = cpm.es[i].max(0) as usize;
        let dur_span = (cpm.ef[i] - cpm.es[i]).max(1) as usize;
        let end = (es + dur_span).min(span_len);
        for (r, &n) in &a.req {
            let entry = single.entry(r.as_str()).or_insert(0);
            if n > *entry {
                *entry = n;
            }
            let hist = peak
                .entry(r.as_str())
                .or_insert_with(|| vec![0.0; span_len]);
            for slot in &mut hist[es..end] {
                *slot += n as f64;
            }
        }
    }
    for r in &mut resources {
        let s_max = single.get(r.id.as_str()).copied().unwrap_or(1);
        let p_max = peak
            .get(r.id.as_str())
            .and_then(|v| v.iter().copied().reduce(f64::max))
            .unwrap_or(1.0);
        r.cap = s_max.max((p_max * 0.85).ceil() as i64);
    }

    // 6. Costs, materials, cost centres, three-point estimates
    let rate_map: HashMap<&str, i64> = resources.iter().map(|r| (r.id.as_str(), r.rate)).collect();
    let mut tp: BTreeMap<String, ThreePoint> = BTreeMap::new();
    let mut mats_tot: BTreeMap<String, f64> = BTreeMap::new();
    let mut centres: BTreeMap<String, i64> = BTreeMap::new();
    let mut direct = 0i64;

    for (i, a) in acts.iter().enumerate() {
        if a.dur > 0 {
            let [ro, rp] = type_by_id(&meta_type[i]).map_or([0.85, 1.4], |t| t.tp);
            let o = (js_round(a.dur as f64 * ro) as i64).clamp(1, a.dur);
            let p = (js_round(a.dur as f64 * rp) as i64).max(a.dur);
            let e = js_round((o + 4 * a.dur + p) as f64 / 6.0) as i64;
            tp.insert(a.id.clone(), ThreePoint { o, ml: a.dur, p, e });
        }
        if let Some(t) = type_by_id(&meta_type[i]) {
            let res_cost: f64 = a
                .req
                .iter()
                .map(|(r, &n)| {
                    (n as f64) * (*rate_map.get(r.as_str()).unwrap_or(&0) as f64) * (a.dur as f64)
                })
                .sum();
            let mut mat_cost = 0.0;
            for (mk, per) in parse_pairs(t.mats) {
                let q = js_round(per * meta_qty[i] * 100.0) / 100.0;
                if let Some(ms) = material_by_id(mk) {
                    mat_cost += q * ms.price;
                }
                *mats_tot.entry(mk.to_string()).or_insert(0.0) += q;
            }
            let cost = js_round(res_cost + mat_cost) as i64;
            direct += cost;
            *centres.entry(t.cc.to_string()).or_insert(0) += cost;
        }
    }
    let materials: BTreeMap<String, f64> = mats_tot
        .into_iter()
        .map(|(k, q)| (k, js_round(q * 100.0) / 100.0))
        .collect();
    let day_cost = js_round((direct as f64 * 0.12) / (cpm.makespan.max(1) as f64)) as i64;

    for (i, a) in acts.iter_mut().enumerate() {
        a.bl_start = Some(cpm.es[i]);
        a.bl_finish = Some(cpm.ef[i]);
    }
    if let Some(m0) = acts.get_mut(m0_idx) {
        m0.status = Some("Complete".to_string());
        m0.act_start = Some(0);
        m0.act_finish = Some(0);
    }

    // 7. Progress versions
    let mut versions = Vec::new();
    if s.versions > 0 {
        let mut prng = rng.fork("progress");
        let mut truth_acts = acts.clone();
        for a in &mut truth_acts {
            if a.dur > 0 {
                a.dur =
                    js_round(a.dur as f64 * 1.05 * (0.15 * prng.normal()).exp()).max(1.0) as i64;
            }
        }
        if let Ok(t_cpm) = solve_cpm_for(&truth_acts, &cal, horizon) {
            let span = t_cpm.makespan.max(1);
            let mut last = 0i64;
            for k in 0..s.versions {
                let frac = 0.12
                    + if s.versions > 1 {
                        (0.68 * k as f64) / (s.versions - 1) as f64
                    } else {
                        0.4
                    };
                let mut t_day = js_round(frac * span as f64).max(0.0) as i32;
                while t_day < cal.horizon && !cal.is_work[t_day as usize] {
                    t_day += 1;
                }
                let dd = i64::from(t_day).max(last + 1);
                last = dd;
                let mut done = 0usize;
                let mut active = 0usize;
                let mut v_acts = acts.clone();
                for (i, a) in v_acts.iter_mut().enumerate() {
                    let s_i = t_cpm.es[i];
                    let f_i = t_cpm.ef[i];
                    if a.dur == 0 {
                        if s_i < dd {
                            done += 1;
                            a.status = Some("Complete".to_string());
                            a.act_start = Some(s_i);
                            a.act_finish = Some(s_i);
                        }
                    } else if f_i <= dd {
                        done += 1;
                        a.status = Some("Complete".to_string());
                        a.act_start = Some(s_i);
                        a.act_finish = Some(f_i);
                    } else if s_i < dd {
                        active += 1;
                        let rem = cal.wd_between(dd, f_i).max(1);
                        let pct = js_round(
                            (100.0 * cal.wd_between(s_i, dd) as f64)
                                / cal.wd_between(s_i, f_i).max(1) as f64,
                        ) as i64;
                        a.status = Some("Active".to_string());
                        a.act_start = Some(s_i);
                        a.remain = Some(rem);
                        a.pct = Some(pct);
                    }
                }
                versions.push(ProgressVersion {
                    no: k + 1,
                    data_date: dd,
                    done,
                    active,
                    pct_time: js_round((100.0 * dd as f64) / span as f64) as i64,
                    activities: v_acts,
                });
            }
        }
    }

    GenResult {
        ok: true,
        spec: s.clone(),
        project: GenProject {
            key: "schedgen".to_string(),
            name: s.name,
            unit: "d".to_string(),
            horizon,
            default_cal: "SG1".to_string(),
            calendar: cal_meta,
            resources,
            activities: acts,
            day_cost,
            currency: ind.currency.to_string(),
            start_date: s.start,
            data_date: 0,
        },
        makespan: cpm.makespan,
        direct,
        indirect_per_day: day_cost,
        float_links,
        zones: zones.into_iter().map(|z| z.label).collect(),
        milestones,
        tp,
        cost_centres: centres,
        materials,
        versions,
        problems: Vec::new(),
    }
}
