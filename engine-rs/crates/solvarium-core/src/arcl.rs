//! ARCL — Adaptive Resource Constraint Leveling core kernel
//! (port of `app/src/engine/arcl.ts`).
//!
//! Pure Rust implementation of `domain_of`, `skill_check`, `arcl_place`,
//! `extract_features`, `weighted_order`, and `detect_class` with zero external deps
//! and zero panics on malformed input.

use std::collections::{BTreeMap, HashMap, HashSet};

use serde::{Deserialize, Serialize};

use crate::validate::{cycle_message, find_cycle};

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct ArclTimeWindow {
    #[serde(default)]
    pub release: Option<usize>,
    #[serde(default)]
    pub due: Option<usize>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ArclSetupTime {
    pub res: String,
    pub from: String,
    pub to: String,
    pub dur: usize,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ArclSkills {
    #[serde(default)]
    pub resources: HashMap<String, Vec<String>>,
    #[serde(default)]
    pub needs: HashMap<String, Vec<String>>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct ArclDomain {
    #[serde(default)]
    pub kind: Option<String>,
    #[serde(rename = "timeWindows", default)]
    pub time_windows: Option<HashMap<String, ArclTimeWindow>>,
    #[serde(default)]
    pub urgency: Option<HashMap<String, f64>>,
    #[serde(default)]
    pub skills: Option<ArclSkills>,
    #[serde(rename = "setupTimes", default)]
    pub setup_times: Option<Vec<ArclSetupTime>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ArclPred {
    pub id: String,
    #[serde(rename = "type", default)]
    pub link_type: Option<String>,
    #[serde(default)]
    pub lag: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ArclActivity {
    pub id: String,
    #[serde(default)]
    pub name: String,
    pub dur: usize,
    #[serde(default)]
    pub preds: Vec<ArclPred>,
    #[serde(default)]
    pub req: HashMap<String, i32>,
    #[serde(default)]
    pub cal: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ArclResource {
    pub id: String,
    #[serde(default)]
    pub name: String,
    pub cap: i32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ArclCalendar {
    #[serde(rename = "isWork", default)]
    pub is_work: Vec<u8>,
    #[serde(default)]
    pub week: Vec<u8>,
}

impl ArclCalendar {
    fn is_working_day(&self, t: usize) -> bool {
        self.is_work.get(t).copied().unwrap_or(0) != 0
    }

    fn advance_work(&self, mut t: usize, lag: i64) -> usize {
        if lag <= 0 {
            return t;
        }
        let mut rem = lag as usize;
        let len = self.is_work.len();
        while rem > 0 && t < len {
            if self.is_working_day(t) {
                rem -= 1;
            }
            t += 1;
        }
        t
    }

    fn wd_before(&self, limit: usize) -> usize {
        let end = limit.min(self.is_work.len());
        self.is_work[..end].iter().filter(|&&v| v != 0).count()
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ArclProject {
    pub horizon: usize,
    #[serde(rename = "defaultCal")]
    pub default_cal: String,
    #[serde(default)]
    pub calendars: HashMap<String, ArclCalendar>,
    #[serde(default)]
    pub resources: Vec<ArclResource>,
    #[serde(default)]
    pub activities: Vec<ArclActivity>,
    #[serde(default)]
    pub domain: Option<ArclDomain>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SkillCheckResult {
    pub ok: bool,
    pub problems: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ArclViolation {
    pub id: String,
    pub kind: String,
    pub by: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ArclOverload {
    pub res: String,
    pub from: usize,
    pub to: usize,
    pub peak: i32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ArclPlacementEvent {
    pub id: String,
    #[serde(rename = "orderIdx")]
    pub order_idx: usize,
    #[serde(rename = "precStart")]
    pub prec_start: usize,
    pub start: usize,
    pub finish: usize,
    pub delayed: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ArclPlacementResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mode: Option<String>,
    #[serde(rename = "S", skip_serializing_if = "Option::is_none")]
    pub s: Option<BTreeMap<String, usize>>,
    #[serde(rename = "F", skip_serializing_if = "Option::is_none")]
    pub f: Option<BTreeMap<String, usize>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub makespan: Option<usize>,
    #[serde(rename = "makespanWd", skip_serializing_if = "Option::is_none")]
    pub makespan_wd: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub overloads: Option<Vec<ArclOverload>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub events: Option<Vec<ArclPlacementEvent>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub order: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub violations: Option<Vec<ArclViolation>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cycle: Option<Vec<String>>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
pub struct FeatureVector {
    pub lst: f64,
    pub slk: f64,
    pub dur: f64,
    pub rload: f64,
    pub succ: f64,
    pub urg: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SimpleCpm {
    pub makespan: usize,
    #[serde(rename = "LS")]
    pub ls: BTreeMap<String, usize>,
    #[serde(rename = "TF")]
    pub tf: BTreeMap<String, usize>,
    #[serde(rename = "EF")]
    pub ef: BTreeMap<String, usize>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DetectedClass {
    pub cls: String,
    pub strategy: String,
    pub fast: bool,
    pub traits: Vec<String>,
    #[serde(rename = "domainKind")]
    pub domain_kind: String,
}

pub const FEATURE_KEYS: &[&str] = &["lst", "slk", "dur", "rload", "succ", "urg"];

#[must_use]
pub fn domain_of(project: &ArclProject) -> ArclDomain {
    project.domain.clone().unwrap_or_default()
}

#[must_use]
pub fn skill_check(project: &ArclProject) -> SkillCheckResult {
    let dom = domain_of(project);
    let Some(skills) = dom.skills else {
        return SkillCheckResult {
            ok: true,
            problems: Vec::new(),
        };
    };
    let mut problems = Vec::new();
    // Deterministic ordering by activity list order (matching JS Object.entries when keyed by id)
    let mut keys: Vec<&String> = skills.needs.keys().collect();
    keys.sort();
    for aid in keys {
        let Some(a) = project.activities.iter().find(|x| &x.id == aid) else {
            continue;
        };
        let needs = &skills.needs[aid];
        for s in needs {
            let satisfied = a.req.keys().any(|rid| {
                skills
                    .resources
                    .get(rid)
                    .is_some_and(|rs| rs.iter().any(|r| r == s))
            });
            if !satisfied {
                problems.push(format!(
                    "{aid}: no assigned resource advertises skill \"{s}\""
                ));
            }
        }
    }
    SkillCheckResult {
        ok: problems.is_empty(),
        problems,
    }
}

/// ARCL serial schedule generation scheme with release/due time windows and sequence-dependent setups.
#[must_use]
pub fn arcl_place(project: &ArclProject, priority: &[String]) -> ArclPlacementResult {
    let dom = domain_of(project);
    let tw = dom.time_windows.unwrap_or_default();
    let setups = dom.setup_times.unwrap_or_default();

    let by_id: HashMap<&str, &ArclActivity> = project
        .activities
        .iter()
        .map(|a| (a.id.as_str(), a))
        .collect();
    let Some(default_cal) = project.calendars.get(&project.default_cal) else {
        return ArclPlacementResult {
            ok: false,
            mode: None,
            s: None,
            f: None,
            makespan: None,
            makespan_wd: None,
            overloads: None,
            events: None,
            order: None,
            violations: None,
            error: Some(format!("missing default calendar {}", project.default_cal)),
            cycle: None,
        };
    };
    let cal_of = |a: &ArclActivity| -> &ArclCalendar {
        a.cal
            .as_deref()
            .and_then(|c| project.calendars.get(c))
            .unwrap_or(default_cal)
    };

    let h = project.horizon;
    let mut cap: HashMap<&str, i32> = HashMap::new();
    let mut usage: HashMap<&str, Vec<i32>> = HashMap::new();
    for r in &project.resources {
        cap.insert(r.id.as_str(), r.cap);
        usage.insert(r.id.as_str(), vec![0i32; h.saturating_add(2)]);
    }
    let mut last_on_res: HashMap<&str, (String, usize)> = HashMap::new();
    let mut s_map: BTreeMap<String, usize> = BTreeMap::new();
    let mut f_map: BTreeMap<String, usize> = BTreeMap::new();
    let mut placed: HashSet<&str> = HashSet::new();
    let mut events: Vec<ArclPlacementEvent> = Vec::with_capacity(project.activities.len());

    while placed.len() < project.activities.len() {
        let mut progressed = false;
        for (li, id) in priority.iter().enumerate() {
            if placed.contains(id.as_str()) {
                continue;
            }
            let Some(&a) = by_id.get(id.as_str()) else {
                continue;
            };
            if !a
                .preds
                .iter()
                .all(|p| placed.contains(p.id.as_str()) || !by_id.contains_key(p.id.as_str()))
            {
                continue;
            }
            let d = a.dur;
            let c = cal_of(a);
            let mut es = tw.get(&a.id).and_then(|w| w.release).unwrap_or(0);
            for p in &a.preds {
                if let Some(&pa) = by_id.get(p.id.as_str()) {
                    let pf = f_map.get(&p.id).copied().unwrap_or(0);
                    es = es.max(cal_of(pa).advance_work(pf, p.lag.unwrap_or(0)));
                }
            }
            let mut s = es;
            let mut fits = false;
            let mut days: Vec<usize> = Vec::new();
            while !fits && s <= h {
                while d > 0 && s <= h && !c.is_working_day(s) {
                    s += 1;
                }
                days.clear();
                let mut t = s;
                while days.len() < d && t <= h {
                    if c.is_working_day(t) {
                        days.push(t);
                    }
                    t += 1;
                }
                fits = true;
                if d > 0 && !a.req.is_empty() {
                    let mut rkeys: Vec<&String> = a.req.keys().collect();
                    rkeys.sort();
                    for rid in rkeys {
                        let u = a.req[rid];
                        if u == 0 {
                            continue;
                        }
                        let Some(res_u) = usage.get(rid.as_str()) else {
                            continue;
                        };
                        let rcap = cap.get(rid.as_str()).copied().unwrap_or(0);
                        // Setup time check
                        if let Some((prev_id, prev_fin)) = last_on_res.get(rid.as_str()) {
                            let mut max_setup: Option<usize> = None;
                            for st in &setups {
                                if st.res == *rid
                                    && st.to == a.id
                                    && (st.from == "*" || st.from == *prev_id)
                                {
                                    max_setup =
                                        Some(max_setup.map_or(st.dur, |m| m.max(st.dur)));
                                }
                            }
                            if let Some(sdur) = max_setup
                                && prev_fin + sdur > s {
                                    fits = false;
                                    s = prev_fin + sdur;
                                    break;
                                }
                        }
                        for &day in &days {
                            if res_u.get(day).copied().unwrap_or(0) + u > rcap {
                                fits = false;
                                s = day + 1;
                                break;
                            }
                        }
                        if !fits {
                            break;
                        }
                    }
                }
            }
            let start = if d > 0 {
                days.first().copied().unwrap_or(h + 1)
            } else {
                s
            };
            let fin = if d > 0 {
                if days.len() == d {
                    days[days.len() - 1] + 1
                } else {
                    h + 1
                }
            } else {
                s
            };
            s_map.insert(a.id.clone(), start);
            f_map.insert(a.id.clone(), fin);
            if d > 0 && !a.req.is_empty() {
                for (rid, &u) in &a.req {
                    if u == 0 {
                        continue;
                    }
                    if let Some(res_u) = usage.get_mut(rid.as_str()) {
                        for &day in &days {
                            if let Some(slot) = res_u.get_mut(day) {
                                *slot += u;
                            }
                        }
                        last_on_res.insert(rid.as_str(), (a.id.clone(), fin));
                    }
                }
            }
            placed.insert(a.id.as_str());
            events.push(ArclPlacementEvent {
                id: a.id.clone(),
                order_idx: li,
                prec_start: es,
                start,
                finish: fin,
                delayed: start.saturating_sub(es),
            });
            progressed = true;
            break;
        }
        if !progressed {
            let v_acts: Vec<serde_json::Value> = project
                .activities
                .iter()
                .map(|a| {
                    serde_json::json!({
                        "id": a.id,
                        "preds": a.preds.iter().map(|p| serde_json::json!({"id": p.id})).collect::<Vec<_>>(),
                    })
                })
                .collect();
            let cycle = find_cycle(&v_acts);
            let err = cycle
                .as_deref()
                .map(cycle_message)
                .unwrap_or_else(|| "Deadlock: unsatisfiable precedence".into());
            return ArclPlacementResult {
                ok: false,
                mode: None,
                s: None,
                f: None,
                makespan: None,
                makespan_wd: None,
                overloads: None,
                events: None,
                order: None,
                violations: None,
                error: Some(err),
                cycle,
            };
        }
    }

    let makespan = f_map.values().copied().max().unwrap_or(0);
    let mut violations = Vec::new();
    let mut tw_keys: Vec<&String> = tw.keys().collect();
    tw_keys.sort();
    for aid in tw_keys {
        if let Some(due) = tw[aid].due
            && let Some(&fin) = f_map.get(aid)
                && fin > due {
                    violations.push(ArclViolation {
                        id: aid.clone(),
                        kind: "due".into(),
                        by: fin - due,
                    });
                }
    }
    let mut overloads = Vec::new();
    for r in &project.resources {
        if let Some(u) = usage.get(r.id.as_str()) {
            for (t, &val) in u
                .iter()
                .enumerate()
                .take(makespan.min(u.len().saturating_sub(1)) + 1)
            {
                if val > r.cap {
                    overloads.push(ArclOverload {
                        res: r.id.clone(),
                        from: t,
                        to: t + 1,
                        peak: val,
                    });
                    break;
                }
            }
        }
    }

    ArclPlacementResult {
        ok: true,
        mode: Some("arcl".into()),
        s: Some(s_map),
        f: Some(f_map),
        makespan: Some(makespan),
        makespan_wd: Some(default_cal.wd_before(makespan)),
        overloads: Some(overloads),
        events: Some(events),
        order: Some(priority.to_vec()),
        violations: Some(violations),
        error: None,
        cycle: None,
    }
}

/// Extract normalized 6-feature vectors for each activity given precomputed CPM dates.
#[must_use]
pub fn extract_features(
    project: &ArclProject,
    cpm: &SimpleCpm,
) -> BTreeMap<String, FeatureVector> {
    let dom = domain_of(project);
    let tw = dom.time_windows.unwrap_or_default();
    let urg = dom.urgency.unwrap_or_default();
    let caps: HashMap<&str, f64> = project
        .resources
        .iter()
        .map(|r| (r.id.as_str(), f64::from(r.cap)))
        .collect();
    let mut succ_n: HashMap<&str, usize> = project
        .activities
        .iter()
        .map(|a| (a.id.as_str(), 0usize))
        .collect();
    for a in &project.activities {
        for p in &a.preds {
            if let Some(c) = succ_n.get_mut(p.id.as_str()) {
                *c += 1;
            }
        }
    }
    let mk = (cpm.makespan.max(1)) as f64;
    let max_dur = project
        .activities
        .iter()
        .map(|a| a.dur)
        .max()
        .unwrap_or(1)
        .max(1) as f64;
    let max_succ = succ_n.values().copied().max().unwrap_or(1).max(1) as f64;

    let mut out = BTreeMap::new();
    for a in &project.activities {
        let mut rl = 0.0f64;
        for (rid, &u) in &a.req {
            if let Some(&c) = caps.get(rid.as_str())
                && c != 0.0 {
                    rl += f64::from(u) / c;
                }
        }
        let ls = cpm.ls.get(&a.id).copied().unwrap_or(0) as f64;
        let tf = cpm.tf.get(&a.id).copied().unwrap_or(0) as f64;
        let ef = cpm.ef.get(&a.id).copied().unwrap_or(0) as f64;
        let due_term = match tw.get(&a.id).and_then(|w| w.due) {
            Some(due) => (1.0 - (due as f64 - ef) / mk).min(1.0),
            None => 0.0,
        };
        let urg_base = urg.get(&a.id).copied().unwrap_or(1.0) / 3.0;
        out.insert(
            a.id.clone(),
            FeatureVector {
                lst: 1.0 - ls / mk,
                slk: 1.0 - (tf / mk).min(1.0),
                dur: a.dur as f64 / max_dur,
                rload: (rl * (a.dur as f64 / mk) * 4.0).min(1.0),
                succ: succ_n.get(a.id.as_str()).copied().unwrap_or(0) as f64 / max_succ,
                urg: urg_base.max(due_term),
            },
        );
    }
    out
}

/// Deterministic topological priority order by feature weights `w`.
#[must_use]
pub fn weighted_order(
    project: &ArclProject,
    feats: &BTreeMap<String, FeatureVector>,
    w: &FeatureVector,
) -> Vec<String> {
    let mut score: HashMap<&str, f64> = HashMap::new();
    for a in &project.activities {
        let f = feats.get(&a.id).copied().unwrap_or_default();
        let s = w.lst * f.lst
            + w.slk * f.slk
            + w.dur * f.dur
            + w.rload * f.rload
            + w.succ * f.succ
            + w.urg * f.urg;
        score.insert(a.id.as_str(), s);
    }
    let mut npred: HashMap<&str, usize> = HashMap::new();
    let mut succs: HashMap<&str, Vec<&str>> = HashMap::new();
    for a in &project.activities {
        npred.insert(a.id.as_str(), 0);
        succs.insert(a.id.as_str(), Vec::new());
    }
    for a in &project.activities {
        for p in &a.preds {
            if let Some(list) = succs.get_mut(p.id.as_str()) {
                list.push(a.id.as_str());
                if let Some(cnt) = npred.get_mut(a.id.as_str()) {
                    *cnt += 1;
                }
            }
        }
    }
    let mut elig: Vec<&str> = project
        .activities
        .iter()
        .filter(|a| npred.get(a.id.as_str()).copied().unwrap_or(0) == 0)
        .map(|a| a.id.as_str())
        .collect();
    let mut order = Vec::with_capacity(project.activities.len());
    while !elig.is_empty() {
        let mut best = 0;
        for q in 1..elig.len() {
            if score.get(elig[q]).copied().unwrap_or(0.0)
                > score.get(elig[best]).copied().unwrap_or(0.0)
            {
                best = q;
            }
        }
        let id = elig.remove(best);
        order.push(id.to_string());
        if let Some(list) = succs.get(id) {
            for &s2 in list {
                if let Some(c) = npred.get_mut(s2) {
                    *c = c.saturating_sub(1);
                    if *c == 0 {
                        elig.push(s2);
                    }
                }
            }
        }
    }
    order
}

/// Detect schedule problem class & solver strategy (PSPLIB fast vs generalized RCPSP / surgery / manufacturing).
#[must_use]
pub fn detect_class(project: &ArclProject, is_fast_project: bool) -> DetectedClass {
    let dom = domain_of(project);
    let n = project.activities.len();
    let fast = is_fast_project && dom.time_windows.is_none() && dom.setup_times.is_none();
    let mut traits = Vec::new();
    let mut link_kinds: Vec<String> = Vec::new();
    let mut seen_links: HashSet<String> = HashSet::new();
    let mut lags = 0usize;
    for a in &project.activities {
        for p in &a.preds {
            let k = p.link_type.clone().unwrap_or_else(|| "FS".into());
            if seen_links.insert(k.clone()) {
                link_kinds.push(k);
            }
            if p.lag.unwrap_or(0) != 0 {
                lags += 1;
            }
        }
    }
    let mut cals: HashSet<&str> = HashSet::new();
    for a in &project.activities {
        cals.insert(a.cal.as_deref().unwrap_or(&project.default_cal));
    }
    traits.push(format!(
        "{n} activities, {} renewable resources",
        project.resources.len()
    ));
    traits.push(format!(
        "links: {}{}",
        link_kinds.join(", "),
        if lags > 0 {
            format!(" (+{lags} lags)")
        } else {
            String::new()
        }
    ));
    let def_all_work = project
        .calendars
        .get(&project.default_cal)
        .is_some_and(|c| !c.week.is_empty() && c.week.iter().all(|&w| w != 0));
    traits.push(if cals.len() > 1 || !def_all_work {
        "calendar-constrained (shifts / weekends)".into()
    } else {
        "continuous time grid".into()
    });
    if let Some(ref tw) = dom.time_windows {
        traits.push(format!("{} time windows (release/due)", tw.len()));
    }
    if dom.urgency.is_some() {
        traits.push("urgency levels present (triage)".into());
    }
    if dom.skills.is_some() {
        traits.push("skill-matched resources".into());
    }
    if let Some(ref st) = dom.setup_times {
        traits.push(format!("{} sequence-dependent setups", st.len()));
    }
    let (cls, strategy) = if fast && n >= 60 {
        (
            "PSPLIB-class RCPSP (large)",
            "fast memetic GA + double justification (unit grid)",
        )
    } else if fast {
        (
            "PSPLIB-class RCPSP (small)",
            "fast memetic GA + double justification (unit grid)",
        )
    } else if dom.kind.as_deref() == Some("surgery") {
        (
            "Surgical case scheduling",
            "urgency-seeded ARCL placement + annealed ordering search",
        )
    } else if dom.kind.as_deref() == Some("manufacturing") {
        (
            "Job-shop with changeovers",
            "setup-aware ARCL placement + annealed ordering search",
        )
    } else {
        (
            "Generalized RCPSP (calendars/lags)",
            "ARCL placement + simulated annealing over orderings",
        )
    };
    DetectedClass {
        cls: cls.into(),
        strategy: strategy.into(),
        fast,
        traits,
        domain_kind: dom.kind.unwrap_or_else(|| "project".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_project() -> ArclProject {
        let mut cals = HashMap::new();
        cals.insert(
            "c7".into(),
            ArclCalendar {
                is_work: vec![1; 40],
                week: vec![1; 7],
            },
        );
        ArclProject {
            horizon: 30,
            default_cal: "c7".into(),
            calendars: cals,
            resources: vec![ArclResource {
                id: "R1".into(),
                name: "CNC".into(),
                cap: 1,
            }],
            activities: vec![
                ArclActivity {
                    id: "A".into(),
                    name: "Part A".into(),
                    dur: 3,
                    preds: vec![],
                    req: HashMap::from([("R1".into(), 1)]),
                    cal: None,
                },
                ArclActivity {
                    id: "B".into(),
                    name: "Part B".into(),
                    dur: 2,
                    preds: vec![],
                    req: HashMap::from([("R1".into(), 1)]),
                    cal: None,
                },
            ],
            domain: Some(ArclDomain {
                kind: Some("manufacturing".into()),
                time_windows: Some(HashMap::from([(
                    "B".into(),
                    ArclTimeWindow {
                        release: Some(1),
                        due: Some(5),
                    },
                )])),
                urgency: None,
                skills: Some(ArclSkills {
                    resources: HashMap::from([("R1".into(), vec!["milling".into()])]),
                    needs: HashMap::from([("A".into(), vec!["milling".into()])]),
                }),
                setup_times: Some(vec![ArclSetupTime {
                    res: "R1".into(),
                    from: "A".into(),
                    to: "B".into(),
                    dur: 2,
                }]),
            }),
        }
    }

    #[test]
    fn skill_check_place_and_detect_class() {
        let p = sample_project();
        assert!(skill_check(&p).ok);
        let res = arcl_place(&p, &["A".into(), "B".into()]);
        assert!(res.ok);
        // A runs [0,3), setup A->B is 2 so B starts at 5 and finishes at 7 -> due violation by 2
        assert_eq!(res.s.as_ref().unwrap()["B"], 5);
        assert_eq!(res.f.as_ref().unwrap()["B"], 7);
        assert_eq!(res.violations.as_ref().unwrap()[0].by, 2);

        let det = detect_class(&p, false);
        assert_eq!(det.cls, "Job-shop with changeovers");
    }
}
