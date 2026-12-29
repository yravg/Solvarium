//! Collapsed As-Built / But-For forensic delay analysis (AACE 29R-03 MIP 3.8).
//!
//! Ports `app/src/analysis/forensics/collapsed.ts` (`asBuiltModel`, `collapse`).
//! Compiles each schedule variant through [`FastCpmKernel`] so combined and per-event
//! subtractive solves run in-process without JS↔WASM round-trip overhead.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use solvarium_core::Calendar;

use crate::cpm_fast::{FastCpmKernel, wd_between};
use crate::model::{ActivityStatus, AnalysisActivity, AnalysisLink, AnalysisProject};

pub const MIP_COLLAPSED: &str = "AACE 29R-03 MIP 3.8 (modelled, subtractive, single simulation)";
pub const MIP_COLLAPSED_NOTE: &str = "MIP 3.9 (subtractive, multiple base: one collapse per update window) is not run here; it needs each window's own as-built.";

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CollapsedEventInput {
    pub id: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub tag: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CollapsedRequest {
    pub project: AnalysisProject,
    #[serde(default)]
    pub start_date: Option<String>,
    #[serde(default)]
    pub events: Vec<CollapsedEventInput>,
    #[serde(default)]
    pub tia_by_act: HashMap<String, String>,
    #[serde(default)]
    pub ms_kind_by_act: HashMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CollapsedFinish {
    pub finish: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CollapsedRemovedEvent {
    pub id: String,
    pub title: String,
    pub tag: String,
    pub acts: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CollapsedMissingEvent {
    pub id: String,
    pub title: String,
    pub tag: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CollapsedEachResult {
    pub id: String,
    pub title: String,
    pub tag: String,
    pub delta_wd: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CollapsedResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub method: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub model: Option<CollapsedFinish>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub actual: Option<CollapsedFinish>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fidelity_wd: Option<Option<i32>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub but_for: Option<CollapsedFinish>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub delta_wd: Option<Option<i32>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub removed: Option<Vec<CollapsedRemovedEvent>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub missing: Option<Vec<CollapsedMissingEvent>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub each: Option<Vec<CollapsedEachResult>>,
}

/// Convert YYYY-MM-DD to days since Unix epoch (Howard Hinnant days-from-civil).
fn parse_iso_days(iso: &str) -> Option<i64> {
    let bytes = iso.as_bytes();
    if bytes.len() < 10 || bytes[4] != b'-' || bytes[7] != b'-' {
        return None;
    }
    let y: i64 = iso[0..4].parse().ok()?;
    let m: i64 = iso[5..7].parse().ok()?;
    let d: i64 = iso[8..10].parse().ok()?;
    let y_adj = y - i64::from(m <= 2);
    let era = if y_adj >= 0 { y_adj } else { y_adj - 399 } / 400;
    let yoe = (y_adj - era * 400) as u64;
    let mp = (m + if m > 2 { -3 } else { 9 }) as u64;
    let doy = (153 * mp + 2) / 5 + (d as u64) - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    Some(era * 146_097 + (doe as i64) - 719_468)
}

/// Convert days since Unix epoch to YYYY-MM-DD (Howard Hinnant civil-from-days).
fn format_iso_days(days: i64) -> String {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y_out = y + i64::from(m <= 2);
    format!("{y_out:04}-{m:02}-{d:02}")
}

fn add_days_iso(start_iso: &str, offset: i32) -> Option<String> {
    let base = parse_iso_days(start_iso)?;
    Some(format_iso_days(base + i64::from(offset)))
}

fn days_between_iso(a: &str, b: &str) -> Option<i32> {
    let da = parse_iso_days(a)?;
    let db = parse_iso_days(b)?;
    Some((db - da) as i32)
}

fn utc_weekday(days_since_epoch: i64) -> i64 {
    // 1970-01-01 was Thursday (4; Sunday = 0)
    (days_since_epoch + 4).rem_euclid(7)
}

fn wd_idx_rev(start_days: i64, cal: &Calendar, t: i32) -> i32 {
    let h = cal.horizon + 1;
    if t >= 0 && t <= h {
        return cal.idx_before.get(t as usize).copied().unwrap_or(0);
    }
    let edge = if t < 0 { 0 } else { h };
    let base = cal.idx_before.get(edge as usize).copied().unwrap_or(0);
    let a = edge.min(t);
    let b = edge.max(t);
    let mut n = 0_i32;
    for d in a..b {
        let wd = utc_weekday(start_days + i64::from(d));
        if wd != 0 && wd != 6 {
            n += 1;
        }
    }
    if t < 0 { base - n } else { base + n }
}

fn wd_diff_iso(
    start_iso: &str,
    cal: &Calendar,
    iso_a: Option<&str>,
    iso_b: Option<&str>,
) -> Option<i32> {
    let a = iso_a?;
    let b = iso_b?;
    let start_days = parse_iso_days(start_iso)?;
    let ta = days_between_iso(start_iso, a)?;
    let tb = days_between_iso(start_iso, b)?;
    Some(wd_idx_rev(start_days, cal, tb) - wd_idx_rev(start_days, cal, ta))
}

fn is_loe(a: &AnalysisActivity) -> bool {
    matches!(a.kind.as_deref(), Some("LOE" | "WBS"))
}

fn is_finish_milestone(a: &AnalysisActivity, ms_kind: Option<&str>) -> bool {
    if a.dur != 0 {
        return false;
    }
    let kind = ms_kind.unwrap_or(if a.preds.is_empty() {
        "start"
    } else {
        "finish"
    });
    kind == "finish"
}

fn solve_and_finish_iso(
    project: &AnalysisProject,
    start_iso: &str,
    ms_kind_by_act: &HashMap<String, String>,
) -> Option<(Option<String>, Calendar)> {
    let mut kernel = FastCpmKernel::build(project, None).ok()?;
    let dur_vec = kernel.base_dur.clone();
    let rem_vec = kernel.base_rem.clone();
    kernel.solve(&dur_vec, &rem_vec);

    let mut best_idx: Option<usize> = None;
    let mut best_f = i32::MIN;
    for (i, a) in project.activities.iter().enumerate() {
        if !is_loe(a) {
            let f = kernel.f[i];
            if best_idx.is_none() || f >= best_f {
                best_idx = Some(i);
                best_f = f;
            }
        }
    }

    let fin = best_idx.and_then(|idx| {
        let s = kernel.s[idx];
        let f = kernel.f[idx];
        let a = &project.activities[idx];
        let day = if f > s || a.dur > 0 {
            f - 1
        } else if is_finish_milestone(a, ms_kind_by_act.get(&a.id).map(String::as_str)) {
            if f > 0 { f - 1 } else { 0 }
        } else {
            f
        };
        add_days_iso(start_iso, day)
    });

    let def_cal = kernel.cals[kernel.default_cal_idx].clone();
    Some((fin, def_cal))
}

fn as_built_model(project: &AnalysisProject, base_kernel: &FastCpmKernel) -> AnalysisProject {
    let dd = project.data_date;
    let mut model = project.clone();
    model.data_date = 0;

    for (i, a) in model.activities.iter_mut().enumerate() {
        let cal = &base_kernel.cals[base_kernel.cal_of[i]];
        match a.status {
            ActivityStatus::Complete => {
                if let (Some(s), Some(f)) = (a.act_start, a.act_finish) {
                    a.dur = wd_between(cal, s, f).max(0);
                }
            }
            ActivityStatus::Active => {
                if let Some(s) = a.act_start {
                    let done = wd_between(cal, s, dd).max(0);
                    let rem = a.remain.unwrap_or(a.dur).max(0);
                    a.dur = done + rem;
                }
            }
            ActivityStatus::NotStart => {}
        }
        a.status = ActivityStatus::NotStart;
        a.act_start = None;
        a.act_finish = None;
        a.remain = None;
        a.pct_complete = 0.0;
    }

    model
}

fn preds_of_removed(
    id: &str,
    gone: &HashSet<&str>,
    by_id: &HashMap<&str, &AnalysisActivity>,
    seen: &mut HashSet<String>,
    out: &mut Vec<String>,
) {
    if let Some(act) = by_id.get(id) {
        for l in &act.preds {
            if !seen.insert(l.id.clone()) {
                continue;
            }
            if gone.contains(l.id.as_str()) {
                preds_of_removed(&l.id, gone, by_id, seen, out);
            } else {
                out.push(l.id.clone());
            }
        }
    }
}

fn without_acts(model: &AnalysisProject, ids: &[String]) -> AnalysisProject {
    let gone: HashSet<&str> = ids.iter().map(String::as_str).collect();
    let by_id: HashMap<&str, &AnalysisActivity> = model
        .activities
        .iter()
        .map(|a| (a.id.as_str(), a))
        .collect();

    let mut acts = Vec::with_capacity(model.activities.len());
    for a in &model.activities {
        if gone.contains(a.id.as_str()) {
            continue;
        }
        let mut keep: Vec<AnalysisLink> = Vec::new();
        let mut seen_edge: HashSet<(String, u8)> = HashSet::new();
        let mut put = |l: AnalysisLink| {
            let k = (l.id.clone(), l.kind as u8);
            if seen_edge.insert(k) {
                keep.push(l);
            }
        };
        for l in &a.preds {
            if !gone.contains(l.id.as_str()) {
                put(l.clone());
            } else {
                let mut seen = HashSet::new();
                let mut live = Vec::new();
                preds_of_removed(&l.id, &gone, &by_id, &mut seen, &mut live);
                for q in live {
                    put(AnalysisLink {
                        id: q,
                        kind: l.kind,
                        lag: l.lag,
                    });
                }
            }
        }
        let mut copy = a.clone();
        copy.preds = keep;
        acts.push(copy);
    }

    let mut out = model.clone();
    out.activities = acts;
    out
}

fn fail_collapsed(reason: &str, missing: Option<Vec<CollapsedMissingEvent>>) -> CollapsedResult {
    CollapsedResult {
        ok: false,
        reason: Some(reason.to_owned()),
        method: None,
        note: None,
        model: None,
        actual: None,
        fidelity_wd: None,
        but_for: None,
        delta_wd: None,
        removed: None,
        missing,
        each: None,
    }
}

/// Run AACE 29R-03 MIP 3.8 Collapsed As-Built / But-For analysis.
#[must_use]
pub fn compute_collapsed(req: &CollapsedRequest) -> CollapsedResult {
    let start_iso = req
        .start_date
        .as_deref()
        .or(req.project.start_date.as_deref())
        .unwrap_or("2024-07-15");

    let base_kernel = match FastCpmKernel::build(&req.project, None) {
        Ok(k) => k,
        Err(_) => return fail_collapsed("no-solve", None),
    };
    let (a_fin, _) = match solve_and_finish_iso(&req.project, start_iso, &req.ms_kind_by_act) {
        Some(v) => v,
        None => return fail_collapsed("no-solve", None),
    };

    let mut removed = Vec::new();
    let mut missing = Vec::new();
    for ev in &req.events {
        let wbs_tag = format!("TIA {}", ev.id);
        let acts: Vec<String> = req
            .project
            .activities
            .iter()
            .filter(|a| {
                req.tia_by_act.get(&a.id).map(String::as_str) == Some(ev.id.as_str())
                    || a.wbs == wbs_tag
            })
            .map(|a| a.id.clone())
            .collect();
        let tag = ev
            .tag
            .as_deref()
            .filter(|s| !s.is_empty())
            .unwrap_or("neutral")
            .to_owned();
        if !acts.is_empty() {
            removed.push(CollapsedRemovedEvent {
                id: ev.id.clone(),
                title: ev.title.clone(),
                tag,
                acts,
            });
        } else {
            missing.push(CollapsedMissingEvent {
                id: ev.id.clone(),
                title: ev.title.clone(),
                tag,
            });
        }
    }

    if removed.is_empty() {
        return fail_collapsed("no-events", Some(missing));
    }

    let model = as_built_model(&req.project, &base_kernel);
    let (m_fin, m_cal) = match solve_and_finish_iso(&model, start_iso, &req.ms_kind_by_act) {
        Some(v) => v,
        None => return fail_collapsed("no-solve", None),
    };

    let all_removed_ids: Vec<String> = removed
        .iter()
        .flat_map(|e| e.acts.iter().cloned())
        .collect();
    let collapsed_proj = without_acts(&model, &all_removed_ids);
    let (c_fin, _) = match solve_and_finish_iso(&collapsed_proj, start_iso, &req.ms_kind_by_act) {
        Some(v) => v,
        None => return fail_collapsed("no-solve", None),
    };

    let mut each = Vec::with_capacity(removed.len());
    for ev in &removed {
        let sub_proj = without_acts(&model, &ev.acts);
        let delta_wd = solve_and_finish_iso(&sub_proj, start_iso, &req.ms_kind_by_act).and_then(
            |(x_fin, _)| wd_diff_iso(start_iso, &m_cal, m_fin.as_deref(), x_fin.as_deref()),
        );
        each.push(CollapsedEachResult {
            id: ev.id.clone(),
            title: ev.title.clone(),
            tag: ev.tag.clone(),
            delta_wd,
        });
    }

    let fidelity_wd = wd_diff_iso(start_iso, &m_cal, a_fin.as_deref(), m_fin.as_deref());
    let delta_wd = wd_diff_iso(start_iso, &m_cal, m_fin.as_deref(), c_fin.as_deref());

    CollapsedResult {
        ok: true,
        reason: None,
        method: Some(MIP_COLLAPSED.to_owned()),
        note: Some(MIP_COLLAPSED_NOTE.to_owned()),
        model: Some(CollapsedFinish { finish: m_fin }),
        actual: Some(CollapsedFinish { finish: a_fin }),
        fidelity_wd: Some(fidelity_wd),
        but_for: Some(CollapsedFinish { finish: c_fin }),
        delta_wd: Some(delta_wd),
        removed: Some(removed),
        missing: Some(missing),
        each: Some(each),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{AnalysisCalendar, LinkKind};
    use std::collections::BTreeMap;

    #[test]
    fn test_collapsed_removes_delay_and_bridges_logic() {
        let proj = AnalysisProject {
            horizon: 120,
            default_cal: "wd5".into(),
            data_date: 20,
            start_date: Some("2024-07-15".into()),
            deadline_wd: None,
            day_cost: 0.0,
            penalty_per_day: 0.0,
            out_of_sequence: Default::default(),
            calendars: vec![AnalysisCalendar {
                id: "wd5".into(),
                name: "5d".into(),
                week: [1, 1, 1, 1, 1, 0, 0],
                day0: 0,
                horizon: 120,
                hours_per_day: 8.0,
                exceptions: vec![],
                work_exceptions: vec![],
            }],
            resources: vec![],
            activities: vec![
                AnalysisActivity {
                    id: "A1".into(),
                    name: "Start".into(),
                    wbs: "W1".into(),
                    dur: 5,
                    remain: None,
                    cal: None,
                    kind: None,
                    status: ActivityStatus::Complete,
                    preds: vec![],
                    req: BTreeMap::new(),
                    cstr: None,
                    cstr2: None,
                    act_start: Some(0),
                    act_finish: Some(5),
                    bl_start: None,
                    bl_finish: None,
                    cost: 0.0,
                    act_cost: 0.0,
                    pct_complete: 100.0,
                    start: None,
                    finish: None,
                },
                AnalysisActivity {
                    id: "D1".into(),
                    name: "Delay Event".into(),
                    wbs: "TIA E1".into(),
                    dur: 4,
                    remain: None,
                    cal: None,
                    kind: None,
                    status: ActivityStatus::Complete,
                    preds: vec![AnalysisLink {
                        id: "A1".into(),
                        kind: LinkKind::FS,
                        lag: 0,
                    }],
                    req: BTreeMap::new(),
                    cstr: None,
                    cstr2: None,
                    act_start: Some(5),
                    act_finish: Some(11),
                    bl_start: None,
                    bl_finish: None,
                    cost: 0.0,
                    act_cost: 0.0,
                    pct_complete: 100.0,
                    start: None,
                    finish: None,
                },
                AnalysisActivity {
                    id: "A2".into(),
                    name: "Finish".into(),
                    wbs: "W1".into(),
                    dur: 5,
                    remain: None,
                    cal: None,
                    kind: None,
                    status: ActivityStatus::NotStart,
                    preds: vec![AnalysisLink {
                        id: "D1".into(),
                        kind: LinkKind::FS,
                        lag: 0,
                    }],
                    req: BTreeMap::new(),
                    cstr: None,
                    cstr2: None,
                    act_start: None,
                    act_finish: None,
                    bl_start: None,
                    bl_finish: None,
                    cost: 0.0,
                    act_cost: 0.0,
                    pct_complete: 0.0,
                    start: None,
                    finish: None,
                },
            ],
        };
        let req = CollapsedRequest {
            project: proj,
            start_date: Some("2024-07-15".into()),
            events: vec![CollapsedEventInput {
                id: "E1".into(),
                title: "Delay".into(),
                tag: Some("employer".into()),
            }],
            tia_by_act: HashMap::new(),
            ms_kind_by_act: HashMap::new(),
        };
        let res = compute_collapsed(&req);
        assert!(res.ok);
        assert_eq!(res.delta_wd, Some(Some(-4)));
    }
}
