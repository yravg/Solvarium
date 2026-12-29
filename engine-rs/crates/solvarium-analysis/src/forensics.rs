//! Forensic schedule comparison (AACE 29R-03 MIP 3.3) and Time Impact Analysis
//! (AACE 29R-03 MIP 3.6 / 3.7), matching `app/src/analysis/forensics/diff.js`,
//! `app/src/analysis/forensics/tia.js`, and `app/src/analysis/forensics/rev.js`.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use serde::{Deserialize, Serialize};
use solvarium_core::Calendar;

use crate::cpm_fast::FastCpmKernel;
use crate::model::{
    ActivityStatus, AnalysisActivity, AnalysisConstraint, AnalysisLink, AnalysisProject, LinkKind,
    add_days_iso, days_between_iso, parse_iso_days, weekday_from_epoch_days,
};

/// A schedule revision (label + project + day-0 ISO start date).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ForensicRevision {
    #[serde(default)]
    pub label: String,
    #[serde(default = "default_start_date")]
    pub start_date: String,
    pub project: AnalysisProject,
}

fn default_start_date() -> String {
    "2024-07-15".to_owned()
}

/// Request for `diff_revisions`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffRequest {
    pub base: ForensicRevision,
    pub compare: ForensicRevision,
}

/// Single change row in the forensic change register.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffChangeRow {
    pub cat: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub flag: Option<String>,
    pub id: String,
    pub item: String,
    pub field: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fkey: Option<String>,
    pub a: String,
    pub b: String,
    pub note: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub chip: Option<String>,
    pub acts: Vec<String>,
}

/// Result of `diff_revisions` (AACE 29R-03 MIP 3.3).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    pub mip: String,
    pub base: String,
    pub compare: String,
    pub base_dd: String,
    pub compare_dd: String,
    pub total: usize,
    pub red_flags: usize,
    pub matched: usize,
    pub added_count: usize,
    pub deleted_count: usize,
    pub renumbered_count: usize,
    pub pct_changed: f64,
    pub dur_shift_wd: i32,
    pub finish_shift_wd: Option<i32>,
    pub counts: BTreeMap<String, usize>,
    pub chips: BTreeMap<String, usize>,
    pub changed_ids: Vec<String>,
    pub renumbers: BTreeMap<String, String>,
    pub changes: Vec<DiffChangeRow>,
}

fn dmy(iso: &str) -> String {
    if iso.len() >= 10 {
        format!("{}/{}/{}", &iso[8..10], &iso[5..7], &iso[0..4])
    } else {
        "—".to_owned()
    }
}

fn fin_fmt(iso: Option<&str>) -> String {
    match iso {
        Some(s) if !s.is_empty() => format!("{} 17:00", dmy(s)),
        _ => "—".to_owned(),
    }
}

fn sta_fmt(iso: Option<&str>) -> String {
    match iso {
        Some(s) if !s.is_empty() => format!("{} 08:00", dmy(s)),
        _ => "—".to_owned(),
    }
}

fn sgn(n: i32) -> String {
    if n > 0 {
        format!("+{n}")
    } else if n < 0 {
        format!("−{}", n.unsigned_abs())
    } else {
        "0".to_owned()
    }
}

fn wd_idx_ext(start_date: &str, cal: &Calendar, t: i32) -> i32 {
    if t >= 0 && t <= cal.horizon + 1 {
        return cal.idx_before.get(t as usize).copied().unwrap_or(0);
    }
    let edge = if t < 0 { 0 } else { cal.horizon + 1 };
    let base = cal.idx_before.get(edge as usize).copied().unwrap_or(0);
    let a = edge.min(t);
    let b = edge.max(t);
    let epoch0 = parse_iso_days(start_date).unwrap_or(0);
    let mut n = 0i32;
    for d in a..b {
        let wd = weekday_from_epoch_days(epoch0 + i64::from(d));
        if wd != 0 && wd != 6 {
            n += 1;
        }
    }
    if t < 0 { base - n } else { base + n }
}

fn wd_diff(rev: &ForensicRevision, cal: &Calendar, iso_a: &str, iso_b: &str) -> Option<i32> {
    let da = days_between_iso(&rev.start_date, iso_a)?;
    let db = days_between_iso(&rev.start_date, iso_b)?;
    Some(wd_idx_ext(&rev.start_date, cal, db) - wd_idx_ext(&rev.start_date, cal, da))
}

fn finish_activity_idx(project: &AnalysisProject, kernel: &FastCpmKernel) -> Option<usize> {
    let mut best: Option<usize> = None;
    for (i, a) in project.activities.iter().enumerate() {
        if a.is_loe() {
            continue;
        }
        match best {
            None => best = Some(i),
            Some(b) => {
                if kernel.f[i] >= kernel.f[b] {
                    best = Some(i);
                }
            }
        }
    }
    best
}

fn act_finish_iso(rev: &ForensicRevision, kernel: &FastCpmKernel, idx: usize) -> String {
    let s = kernel.s[idx];
    let f = kernel.f[idx];
    let day = if f > s { f - 1 } else { f };
    add_days_iso(&rev.start_date, day)
}

fn act_start_iso(rev: &ForensicRevision, kernel: &FastCpmKernel, idx: usize) -> String {
    add_days_iso(&rev.start_date, kernel.s[idx])
}

fn tf_wd_of(rev: &ForensicRevision, kernel: &FastCpmKernel, idx: usize) -> Option<i32> {
    let a = &rev.project.activities[idx];
    if a.is_complete() || a.is_loe() {
        return None;
    }
    let cal = &kernel.cals[kernel.cal_of[idx]];
    let (x, y) = if a.status == ActivityStatus::Active {
        (kernel.ef[idx], kernel.lf[idx])
    } else {
        (kernel.es[idx], kernel.ls[idx])
    };
    Some(wd_idx_ext(&rev.start_date, cal, y) - wd_idx_ext(&rev.start_date, cal, x))
}

fn cstr_txt(rev: &ForensicRevision, c: Option<&AnalysisConstraint>) -> String {
    let Some(c) = c else {
        return "—".to_owned();
    };
    if c.kind.is_empty() {
        return "—".to_owned();
    }
    if let Some(day) = c.day
        && c.kind != "ALAP"
    {
        let iso = add_days_iso(&rev.start_date, day);
        let fmt = if matches!(c.kind.as_str(), "FO" | "FNLT" | "FNET" | "MFO") {
            fin_fmt(Some(&iso))
        } else {
            sta_fmt(Some(&iso))
        };
        format!("{} {fmt}", c.kind)
    } else {
        c.kind.clone()
    }
}

fn act_iso_opt(rev: &ForensicRevision, day: Option<i32>, is_finish: bool) -> String {
    match day {
        None => "—".to_owned(),
        Some(t) => {
            if is_finish {
                fin_fmt(Some(&add_days_iso(&rev.start_date, t - 1)))
            } else {
                sta_fmt(Some(&add_days_iso(&rev.start_date, t)))
            }
        }
    }
}

fn chip_of(cat: &str, field: &str, fkey: Option<&str>) -> Option<String> {
    if cat == "activities" && (field == "Added" || field == "Deleted") {
        return Some(field.to_ascii_lowercase());
    }
    if cat == "relationships" || cat == "lags" {
        return Some("logic".to_owned());
    }
    if cat == "resources" || cat == "resperiods" {
        return Some("resource".to_owned());
    }
    if matches!(fkey, Some("dur" | "remain")) {
        return Some("duration".to_owned());
    }
    if matches!(fkey, Some("cstr" | "cstr2")) {
        return Some("constraint".to_owned());
    }
    None
}

/// Diff two schedule revisions (AACE 29R-03 MIP 3.3), matching `diff.js` `diffRevisions`.
#[must_use]
pub fn diff_revisions(req: &DiffRequest) -> DiffResult {
    let a_rev = &req.base;
    let b_rev = &req.compare;
    let label_a = if a_rev.label.is_empty() {
        "A".to_owned()
    } else {
        a_rev.label.clone()
    };
    let label_b = if b_rev.label.is_empty() {
        "B".to_owned()
    } else {
        b_rev.label.clone()
    };

    let mut ka = match FastCpmKernel::build(&a_rev.project, None) {
        Ok(k) => k,
        Err(e) => return diff_error(&label_a, &label_b, e),
    };
    ka.solve_base();
    let mut kb = match FastCpmKernel::build(&b_rev.project, None) {
        Ok(k) => k,
        Err(e) => return diff_error(&label_a, &label_b, e),
    };
    kb.solve_base();

    let mut idx_a: HashMap<&str, usize> = HashMap::with_capacity(a_rev.project.activities.len());
    for (i, a) in a_rev.project.activities.iter().enumerate() {
        idx_a.insert(a.id.as_str(), i);
    }
    let mut idx_b: HashMap<&str, usize> = HashMap::with_capacity(b_rev.project.activities.len());
    for (i, b) in b_rev.project.activities.iter().enumerate() {
        idx_b.insert(b.id.as_str(), i);
    }

    let mut rows: Vec<DiffChangeRow> = Vec::new();
    let dd_a = add_days_iso(&a_rev.start_date, a_rev.project.data_date);
    let dd_b = add_days_iso(&b_rev.start_date, b_rev.project.data_date);
    if dd_a != dd_b {
        let def_cal_b = &kb.cals[kb.default_cal_idx];
        let diff_wd = wd_diff(b_rev, def_cal_b, &dd_a, &dd_b).unwrap_or(0);
        rows.push(DiffChangeRow {
            cat: "general".to_owned(),
            flag: None,
            id: "—".to_owned(),
            item: "Project".to_owned(),
            field: "Data date".to_owned(),
            fkey: None,
            a: sta_fmt(Some(&dd_a)),
            b: sta_fmt(Some(&dd_b)),
            note: format!("{} wd", sgn(diff_wd)),
            chip: None,
            acts: Vec::new(),
        });
    }

    // Hash-indexed renumber detection (O(N) instead of O(N^2), preserving exact first-match order of only_b)
    let only_a: Vec<usize> = (0..a_rev.project.activities.len())
        .filter(|&i| !idx_b.contains_key(a_rev.project.activities[i].id.as_str()))
        .collect();
    let only_b: Vec<usize> = (0..b_rev.project.activities.len())
        .filter(|&i| !idx_a.contains_key(b_rev.project.activities[i].id.as_str()))
        .collect();

    let mut b_by_key: HashMap<(&str, &str), Vec<usize>> = HashMap::new();
    for &bi in &only_b {
        let b = &b_rev.project.activities[bi];
        b_by_key
            .entry((b.name.as_str(), b.wbs.as_str()))
            .or_default()
            .push(bi);
    }

    let mut ren: BTreeMap<String, String> = BTreeMap::new();
    let mut ren_idx: Vec<(usize, usize)> = Vec::new();
    let mut used_b: HashSet<usize> = HashSet::new();
    let mut deleted: Vec<usize> = Vec::new();
    for &ai in &only_a {
        let a = &a_rev.project.activities[ai];
        let matched_b = b_by_key
            .get(&(a.name.as_str(), a.wbs.as_str()))
            .and_then(|list| list.iter().copied().find(|bi| !used_b.contains(bi)));
        if let Some(bi) = matched_b {
            used_b.insert(bi);
            ren.insert(a.id.clone(), b_rev.project.activities[bi].id.clone());
            ren_idx.push((ai, bi));
        } else {
            deleted.push(ai);
        }
    }
    let added: Vec<usize> = only_b
        .into_iter()
        .filter(|bi| !used_b.contains(bi))
        .collect();

    let mut pairs: Vec<(usize, usize)> = Vec::with_capacity(a_rev.project.activities.len());
    for (ai, a) in a_rev.project.activities.iter().enumerate() {
        if let Some(&bi) = idx_b.get(a.id.as_str()) {
            pairs.push((ai, bi));
        }
    }
    pairs.extend(ren_idx.iter().copied());

    // Emit renumbered, added, deleted rows
    for &(ai, bi) in &ren_idx {
        let a = &a_rev.project.activities[ai];
        let b = &b_rev.project.activities[bi];
        rows.push(DiffChangeRow {
            cat: "activities".to_owned(),
            flag: Some("renumbered".to_owned()),
            id: format!("{} → {}", a.id, b.id),
            item: a.name.clone(),
            field: "Activity code".to_owned(),
            fkey: None,
            a: a.id.clone(),
            b: b.id.clone(),
            note: "same name + WBS · not delete+add".to_owned(),
            chip: None,
            acts: vec![b.id.clone()],
        });
    }
    for &bi in &added {
        let b = &b_rev.project.activities[bi];
        rows.push(DiffChangeRow {
            cat: "activities".to_owned(),
            flag: None,
            id: b.id.clone(),
            item: b.name.clone(),
            field: "Added".to_owned(),
            fkey: None,
            a: "—".to_owned(),
            b: format!("{} d", b.dur),
            note: String::new(),
            chip: None,
            acts: vec![b.id.clone()],
        });
    }
    for &ai in &deleted {
        let a = &a_rev.project.activities[ai];
        rows.push(DiffChangeRow {
            cat: "activities".to_owned(),
            flag: None,
            id: a.id.clone(),
            item: a.name.clone(),
            field: "Deleted".to_owned(),
            fkey: None,
            a: format!("{} d", a.dur),
            b: "—".to_owned(),
            note: String::new(),
            chip: None,
            acts: Vec::new(),
        });
    }

    // Resource name lookup
    let mut res_name: HashMap<&str, &str> = HashMap::new();
    for r in &a_rev.project.resources {
        if !r.name.is_empty() {
            res_name.insert(r.id.as_str(), r.name.as_str());
        }
    }
    for r in &b_rev.project.resources {
        if !r.name.is_empty() {
            res_name.insert(r.id.as_str(), r.name.as_str());
        }
    }

    // Per-field comparison on matched pairs
    let mut dur_shift_wd = 0i32;
    for &(ai, bi) in &pairs {
        let a = &a_rev.project.activities[ai];
        let b = &b_rev.project.activities[bi];
        dur_shift_wd += b.dur - a.dur;

        let push_cmp = |rows: &mut Vec<DiffChangeRow>,
                        fkey: &str,
                        cat: &str,
                        label: &str,
                        av: String,
                        bv: String,
                        note: String| {
            if av != bv {
                rows.push(DiffChangeRow {
                    cat: cat.to_owned(),
                    flag: None,
                    id: b.id.clone(),
                    item: b.name.clone(),
                    field: label.to_owned(),
                    fkey: Some(fkey.to_owned()),
                    a: av,
                    b: bv,
                    note,
                    chip: None,
                    acts: vec![b.id.clone()],
                });
            }
        };

        push_cmp(
            &mut rows,
            "name",
            "activities",
            "Activity name",
            a.name.clone(),
            b.name.clone(),
            String::new(),
        );
        push_cmp(
            &mut rows,
            "wbs",
            "activities",
            "WBS",
            if a.wbs.is_empty() {
                "—".to_owned()
            } else {
                a.wbs.clone()
            },
            if b.wbs.is_empty() {
                "—".to_owned()
            } else {
                b.wbs.clone()
            },
            String::new(),
        );
        push_cmp(
            &mut rows,
            "cal",
            "activities",
            "Calendar",
            a.cal
                .clone()
                .unwrap_or_else(|| a_rev.project.default_cal.clone()),
            b.cal
                .clone()
                .unwrap_or_else(|| b_rev.project.default_cal.clone()),
            String::new(),
        );
        let kind_a = a
            .kind
            .clone()
            .unwrap_or_else(|| if a.dur == 0 { "Milestone" } else { "Task" }.to_owned());
        let kind_b = b
            .kind
            .clone()
            .unwrap_or_else(|| if b.dur == 0 { "Milestone" } else { "Task" }.to_owned());
        push_cmp(
            &mut rows,
            "kind",
            "activities",
            "Activity type",
            kind_a,
            kind_b,
            String::new(),
        );
        push_cmp(
            &mut rows,
            "status",
            "activities",
            "Status",
            a.status.as_str().to_owned(),
            b.status.as_str().to_owned(),
            String::new(),
        );
        push_cmp(
            &mut rows,
            "dur",
            "inputs",
            "Original duration",
            format!("{} d", a.dur),
            format!("{} d", b.dur),
            String::new(),
        );
        if a.status == ActivityStatus::Active || b.status == ActivityStatus::Active {
            push_cmp(
                &mut rows,
                "remain",
                "inputs",
                "Remaining duration",
                a.remain
                    .map_or_else(|| "—".to_owned(), |v| format!("{v} d")),
                b.remain
                    .map_or_else(|| "—".to_owned(), |v| format!("{v} d")),
                String::new(),
            );
        }
        push_cmp(
            &mut rows,
            "cstr",
            "inputs",
            "Primary constraint",
            cstr_txt(a_rev, a.cstr.as_ref()),
            cstr_txt(b_rev, b.cstr.as_ref()),
            if b.cstr.as_ref().is_some_and(AnalysisConstraint::is_hard) {
                "hard constraint".to_owned()
            } else {
                String::new()
            },
        );
        push_cmp(
            &mut rows,
            "cstr2",
            "inputs",
            "Secondary constraint",
            cstr_txt(a_rev, a.cstr2.as_ref()),
            cstr_txt(b_rev, b.cstr2.as_ref()),
            if b.cstr2.as_ref().is_some_and(AnalysisConstraint::is_hard) {
                "hard constraint".to_owned()
            } else {
                String::new()
            },
        );

        // Resource requirements
        let mut rids: BTreeSet<&str> = BTreeSet::new();
        for k in a.req.keys() {
            rids.insert(k.as_str());
        }
        for k in b.req.keys() {
            rids.insert(k.as_str());
        }
        for rid in rids {
            let qa = a.req.get(rid).copied().unwrap_or(0.0);
            let qb = b.req.get(rid).copied().unwrap_or(0.0);
            if (qa - qb).abs() > 1e-9 {
                let rn = res_name.get(rid).copied().unwrap_or(rid);
                let note = if qa == 0.0 {
                    "assigned".to_owned()
                } else if qb == 0.0 {
                    "released".to_owned()
                } else {
                    format!("{} units", sgn((qb - qa).round() as i32))
                };
                rows.push(DiffChangeRow {
                    cat: "resources".to_owned(),
                    flag: None,
                    id: b.id.clone(),
                    item: b.name.clone(),
                    field: format!("Resource {rn}"),
                    fkey: Some("req".to_owned()),
                    a: if qa != 0.0 {
                        format!("{qa}")
                    } else {
                        "—".to_owned()
                    },
                    b: if qb != 0.0 {
                        format!("{qb}")
                    } else {
                        "—".to_owned()
                    },
                    note,
                    chip: None,
                    acts: vec![b.id.clone()],
                });
            }
        }

        push_cmp(
            &mut rows,
            "actStart",
            "inputs",
            "Actual start",
            act_iso_opt(a_rev, a.act_start, false),
            act_iso_opt(b_rev, b.act_start, false),
            String::new(),
        );
        push_cmp(
            &mut rows,
            "actFinish",
            "inputs",
            "Actual finish",
            act_iso_opt(a_rev, a.act_finish, true),
            act_iso_opt(b_rev, b.act_finish, true),
            String::new(),
        );

        if a.is_loe() && b.is_loe() {
            continue;
        }
        let s_a = act_start_iso(a_rev, &ka, ai);
        let s_b = act_start_iso(b_rev, &kb, bi);
        push_cmp(
            &mut rows,
            "ES",
            "outputs",
            "Early start",
            sta_fmt(Some(&s_a)),
            sta_fmt(Some(&s_b)),
            String::new(),
        );
        let e_a = act_finish_iso(a_rev, &ka, ai);
        let e_b = act_finish_iso(b_rev, &kb, bi);
        if e_a != e_b {
            let cal_b = &kb.cals[kb.cal_of[bi]];
            let dwd = wd_diff(b_rev, cal_b, &e_a, &e_b).unwrap_or(0);
            push_cmp(
                &mut rows,
                "EF",
                "outputs",
                "Early finish",
                fin_fmt(Some(&e_a)),
                fin_fmt(Some(&e_b)),
                format!("{} wd", sgn(dwd)),
            );
        }
        let t_a = tf_wd_of(a_rev, &ka, ai);
        let t_b = tf_wd_of(b_rev, &kb, bi);
        if t_a != t_b {
            let note = match (t_a, t_b) {
                (Some(x), Some(y)) => format!("{} wd", sgn(y - x)),
                _ => String::new(),
            };
            push_cmp(
                &mut rows,
                "TF",
                "outputs",
                "Total float",
                t_a.map_or_else(|| "—".to_owned(), |v| format!("{v} d")),
                t_b.map_or_else(|| "—".to_owned(), |v| format!("{v} d")),
                note,
            );
        }
        let c_a = t_a.is_some_and(|v| v <= 0);
        let c_b = t_b.is_some_and(|v| v <= 0);
        if c_a != c_b {
            push_cmp(
                &mut rows,
                "crit",
                "outputs",
                "Critical",
                if c_a { "yes" } else { "no" }.to_owned(),
                if c_b { "yes" } else { "no" }.to_owned(),
                if c_b {
                    "became critical".to_owned()
                } else {
                    "left the critical path".to_owned()
                },
            );
        }
    }

    // Relationships diff (keyed by mapped (pred, succ))
    let mut links_a: BTreeMap<(String, String), (LinkKind, i32)> = BTreeMap::new();
    for a in &a_rev.project.activities {
        let succ = ren.get(&a.id).cloned().unwrap_or_else(|| a.id.clone());
        for p in &a.preds {
            let pred = ren.get(&p.id).cloned().unwrap_or_else(|| p.id.clone());
            links_a.insert((pred, succ.clone()), (p.kind, p.lag));
        }
    }
    let mut links_b: BTreeMap<(String, String), (LinkKind, i32)> = BTreeMap::new();
    for b in &b_rev.project.activities {
        for p in &b.preds {
            links_b.insert((p.id.clone(), b.id.clone()), (p.kind, p.lag));
        }
    }

    let name_b = |id: &str| -> String {
        idx_b
            .get(id)
            .map(|&i| b_rev.project.activities[i].name.clone())
            .unwrap_or_else(|| id.to_owned())
    };
    let name_a = |id: &str| -> String {
        idx_a
            .get(id)
            .map(|&i| a_rev.project.activities[i].name.clone())
            .unwrap_or_else(|| id.to_owned())
    };

    for ((pred, succ), &(kind, lag)) in &links_b {
        let item = format!("{} → {}", name_b(pred), name_b(succ));
        let id = format!("{pred} → {succ}");
        let acts = vec![pred.clone(), succ.clone()];
        match links_a.get(&(pred.clone(), succ.clone())) {
            None => {
                let b_str = if lag != 0 {
                    format!("{} {}", kind.as_str(), sgn(lag))
                } else {
                    kind.as_str().to_owned()
                };
                rows.push(DiffChangeRow {
                    cat: "relationships".to_owned(),
                    flag: None,
                    id: id.clone(),
                    item: item.clone(),
                    field: "Added".to_owned(),
                    fkey: None,
                    a: "—".to_owned(),
                    b: b_str,
                    note: String::new(),
                    chip: None,
                    acts: acts.clone(),
                });
                if lag != 0 {
                    rows.push(DiffChangeRow {
                        cat: "lags".to_owned(),
                        flag: None,
                        id,
                        item,
                        field: if lag < 0 { "Lead" } else { "Lag" }.to_owned(),
                        fkey: None,
                        a: "—".to_owned(),
                        b: format!("{lag} d"),
                        note: String::new(),
                        chip: None,
                        acts,
                    });
                }
            }
            Some(&(okind, olag)) => {
                if okind != kind {
                    rows.push(DiffChangeRow {
                        cat: "relationships".to_owned(),
                        flag: None,
                        id: id.clone(),
                        item: item.clone(),
                        field: "Type".to_owned(),
                        fkey: None,
                        a: okind.as_str().to_owned(),
                        b: kind.as_str().to_owned(),
                        note: String::new(),
                        chip: None,
                        acts: acts.clone(),
                    });
                }
                if olag != lag {
                    rows.push(DiffChangeRow {
                        cat: "lags".to_owned(),
                        flag: None,
                        id,
                        item,
                        field: if lag < 0 || olag < 0 {
                            "Lead / lag"
                        } else {
                            "Lag"
                        }
                        .to_owned(),
                        fkey: None,
                        a: format!("{olag} d"),
                        b: format!("{lag} d"),
                        note: String::new(),
                        chip: None,
                        acts,
                    });
                }
            }
        }
    }
    for ((pred, succ), &(kind, _)) in &links_a {
        if !links_b.contains_key(&(pred.clone(), succ.clone())) {
            rows.push(DiffChangeRow {
                cat: "relationships".to_owned(),
                flag: None,
                id: format!("{pred} → {succ}"),
                item: format!("{} → {}", name_a(pred), name_a(succ)),
                field: "Deleted".to_owned(),
                fkey: None,
                a: kind.as_str().to_owned(),
                b: "—".to_owned(),
                note: String::new(),
                chip: None,
                acts: Vec::new(),
            });
        }
    }

    // Project rollup
    let fa = finish_activity_idx(&a_rev.project, &ka);
    let fb = finish_activity_idx(&b_rev.project, &kb);
    let mut finish_shift_wd = None;
    if let (Some(fa_i), Some(fb_i)) = (fa, fb) {
        let pf_a = act_finish_iso(a_rev, &ka, fa_i);
        let pf_b = act_finish_iso(b_rev, &kb, fb_i);
        let def_cal_b = &kb.cals[kb.default_cal_idx];
        let dwd = wd_diff(b_rev, def_cal_b, &pf_a, &pf_b);
        finish_shift_wd = dwd;
        if pf_a != pf_b {
            rows.push(DiffChangeRow {
                cat: "rollup".to_owned(),
                flag: None,
                id: "—".to_owned(),
                item: "Project".to_owned(),
                field: "Finish".to_owned(),
                fkey: None,
                a: fin_fmt(Some(&pf_a)),
                b: fin_fmt(Some(&pf_b)),
                note: format!("{} wd", sgn(dwd.unwrap_or(0))),
                chip: None,
                acts: Vec::new(),
            });
        }
    }
    if a_rev.project.activities.len() != b_rev.project.activities.len() {
        rows.push(DiffChangeRow {
            cat: "rollup".to_owned(),
            flag: None,
            id: "—".to_owned(),
            item: "Project".to_owned(),
            field: "Activity count".to_owned(),
            fkey: None,
            a: a_rev.project.activities.len().to_string(),
            b: b_rev.project.activities.len().to_string(),
            note: String::new(),
            chip: None,
            acts: Vec::new(),
        });
    }
    if links_a.len() != links_b.len() {
        rows.push(DiffChangeRow {
            cat: "rollup".to_owned(),
            flag: None,
            id: "—".to_owned(),
            item: "Project".to_owned(),
            field: "Relationship count".to_owned(),
            fkey: None,
            a: links_a.len().to_string(),
            b: links_b.len().to_string(),
            note: String::new(),
            chip: None,
            acts: Vec::new(),
        });
    }

    // Stable rank sort: red flags (0), general (1), other flags (2), rest (3)
    rows.sort_by_key(|r| {
        if r.flag.as_deref() == Some("red") {
            0u8
        } else if r.cat == "general" {
            1
        } else if r.flag.is_some() {
            2
        } else {
            3
        }
    });

    let mut counts: BTreeMap<String, usize> = BTreeMap::new();
    let mut chips: BTreeMap<String, usize> = BTreeMap::new();
    let mut changed_seen: HashSet<String> = HashSet::new();
    let mut changed_ids: Vec<String> = Vec::new();
    let mut red_flags = 0usize;

    for r in &mut rows {
        *counts.entry(r.cat.clone()).or_insert(0) += 1;
        if r.flag.as_deref() == Some("red") {
            red_flags += 1;
        }
        let chip = chip_of(&r.cat, &r.field, r.fkey.as_deref());
        if let Some(ref c) = chip {
            *chips.entry(c.clone()).or_insert(0) += 1;
        }
        r.chip = chip;
        for aid in &r.acts {
            if idx_b.contains_key(aid.as_str()) && changed_seen.insert(aid.clone()) {
                changed_ids.push(aid.clone());
            }
        }
    }

    let matched_b: HashSet<&str> = pairs
        .iter()
        .map(|&(_, bi)| b_rev.project.activities[bi].id.as_str())
        .collect();
    let changed_matched = changed_ids
        .iter()
        .filter(|id| matched_b.contains(id.as_str()))
        .count();
    let pct_changed = if pairs.is_empty() {
        0.0
    } else {
        changed_matched as f64 / pairs.len() as f64
    };

    DiffResult {
        ok: true,
        error: None,
        mip: "MIP 3.3".to_owned(),
        base: label_a,
        compare: label_b,
        base_dd: dd_a,
        compare_dd: dd_b,
        total: rows.len(),
        red_flags,
        matched: pairs.len(),
        added_count: added.len(),
        deleted_count: deleted.len(),
        renumbered_count: ren.len(),
        pct_changed,
        dur_shift_wd,
        finish_shift_wd,
        counts,
        chips,
        changed_ids,
        renumbers: ren,
        changes: rows,
    }
}

fn diff_error(base: &str, compare: &str, error: String) -> DiffResult {
    DiffResult {
        ok: false,
        error: Some(error),
        mip: "MIP 3.3".to_owned(),
        base: base.to_owned(),
        compare: compare.to_owned(),
        base_dd: String::new(),
        compare_dd: String::new(),
        total: 0,
        red_flags: 0,
        matched: 0,
        added_count: 0,
        deleted_count: 0,
        renumbered_count: 0,
        pct_changed: 0.0,
        dur_shift_wd: 0,
        finish_shift_wd: None,
        counts: BTreeMap::new(),
        chips: BTreeMap::new(),
        changed_ids: Vec::new(),
        renumbers: BTreeMap::new(),
        changes: Vec::new(),
    }
}

// ---------------------------------------------------------------------------
// Time Impact Analysis (TIA, AACE 29R-03 MIP 3.6 / 3.7)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FragnetAct {
    pub id: String,
    #[serde(default)]
    pub name: String,
    pub dur: i32,
    #[serde(default)]
    pub cal: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FragnetLink {
    pub from: String,
    pub to: String,
    #[serde(rename = "type", default)]
    pub kind: LinkKind,
    #[serde(default)]
    pub lag: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FragnetSnet {
    pub act: String,
    pub iso: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TiaFragnet {
    #[serde(default)]
    pub acts: Vec<FragnetAct>,
    #[serde(default)]
    pub links: Vec<FragnetLink>,
    #[serde(default)]
    pub ties: Vec<FragnetLink>,
    #[serde(default)]
    pub snet: Option<FragnetSnet>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TiaEvent {
    pub id: String,
    #[serde(default)]
    pub title: String,
    pub date: String,
    #[serde(default)]
    pub tag: String,
    #[serde(default)]
    pub fragnet: TiaFragnet,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TiaRequest {
    pub revisions: Vec<ForensicRevision>,
    pub events: Vec<TiaEvent>,
    #[serde(default)]
    pub milestones: Vec<String>,
    /// `"sequential"` (MIP 3.7) or `"single"` (MIP 3.6).
    #[serde(default = "default_tia_mode")]
    pub mode: String,
    #[serde(default)]
    pub into: Option<usize>,
}

fn default_tia_mode() -> String {
    "sequential".to_owned()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TiaMilestoneImpact {
    pub id: String,
    pub name: String,
    pub before: String,
    pub after: String,
    pub days: i32,
    pub cd: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TiaCritChange {
    pub became: Vec<String>,
    pub left: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TiaWindowRow {
    pub event_id: String,
    pub event_date: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub into_label: Option<String>,
    pub finish_days: i32,
    pub finish_cd: i32,
    pub sum: i32,
    pub rows: Vec<TiaMilestoneImpact>,
    pub crit: TiaCritChange,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TiaResult {
    pub ok: bool,
    pub mip: String,
    pub total_impact_wd: i32,
    pub rows: Vec<TiaWindowRow>,
}

fn insert_fragnets(rev: &ForensicRevision, events: &[&TiaEvent]) -> ForensicRevision {
    let mut proj = rev.project.clone();
    let mut have: HashSet<String> = proj.activities.iter().map(|a| a.id.clone()).collect();
    let mut idx_map: HashMap<String, usize> = proj
        .activities
        .iter()
        .enumerate()
        .map(|(i, a)| (a.id.clone(), i))
        .collect();
    let cal_ids: HashSet<String> = proj.calendars.iter().map(|c| c.id.clone()).collect();

    for ev in events {
        let mut rn: HashMap<String, String> = HashMap::new();
        for a in &ev.fragnet.acts {
            let id = if have.contains(&a.id) {
                format!("{}.{}", ev.id, a.id)
            } else {
                a.id.clone()
            };
            rn.insert(a.id.clone(), id.clone());
            have.insert(id.clone());
            let cal = a
                .cal
                .as_ref()
                .filter(|c| cal_ids.contains(*c))
                .cloned()
                .or_else(|| Some(proj.default_cal.clone()));
            let idx = proj.activities.len();
            proj.activities.push(AnalysisActivity {
                id: id.clone(),
                name: a.name.clone(),
                wbs: format!("TIA {}", ev.id),
                dur: a.dur.max(0),
                remain: None,
                cal,
                kind: None,
                status: ActivityStatus::NotStart,
                preds: Vec::new(),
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
            });
            idx_map.insert(id, idx);
        }

        let resolve = |x: &str| -> String { rn.get(x).cloned().unwrap_or_else(|| x.to_owned()) };

        for l in ev.fragnet.links.iter().chain(ev.fragnet.ties.iter()) {
            let from_id = resolve(&l.from);
            let to_id = resolve(&l.to);
            if from_id == to_id || !idx_map.contains_key(&from_id) {
                continue;
            }
            if let Some(&to_idx) = idx_map.get(&to_id) {
                let preds = &mut proj.activities[to_idx].preds;
                if !preds
                    .iter()
                    .any(|p| p.id == from_id && p.kind == l.kind && p.lag == l.lag)
                {
                    preds.push(AnalysisLink {
                        id: from_id,
                        kind: l.kind,
                        lag: l.lag,
                    });
                }
            }
        }

        if let Some(ref snet) = ev.fragnet.snet {
            let aid = resolve(&snet.act);
            if let Some(&idx) = idx_map.get(&aid) {
                let day = days_between_iso(&rev.start_date, &snet.iso)
                    .unwrap_or(0)
                    .max(0);
                proj.activities[idx].cstr = Some(AnalysisConstraint {
                    kind: "SNET".to_owned(),
                    day: Some(day),
                });
            }
        }
    }

    ForensicRevision {
        label: format!("{} · TIA", rev.label),
        start_date: rev.start_date.clone(),
        project: proj,
    }
}

fn impact_between(
    a_rev: &ForensicRevision,
    ka: &FastCpmKernel,
    b_rev: &ForensicRevision,
    kb: &FastCpmKernel,
    milestones: &[String],
) -> (Vec<TiaMilestoneImpact>, i32, i32, TiaCritChange) {
    let mut idx_a: HashMap<&str, usize> = HashMap::with_capacity(a_rev.project.activities.len());
    for (i, a) in a_rev.project.activities.iter().enumerate() {
        idx_a.insert(a.id.as_str(), i);
    }
    let mut idx_b: HashMap<&str, usize> = HashMap::with_capacity(b_rev.project.activities.len());
    for (i, b) in b_rev.project.activities.iter().enumerate() {
        idx_b.insert(b.id.as_str(), i);
    }

    let fin_a = finish_activity_idx(&a_rev.project, ka);
    let fin_b = finish_activity_idx(&b_rev.project, kb);
    let def_cal_a = &ka.cals[ka.default_cal_idx];

    let mut ids: Vec<String> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    for m in milestones {
        if idx_a.contains_key(m.as_str()) && seen.insert(m.clone()) {
            ids.push(m.clone());
        }
    }
    if let Some(fi) = fin_a {
        let fid = a_rev.project.activities[fi].id.clone();
        if seen.insert(fid.clone()) {
            ids.push(fid);
        }
    }

    let mut rows = Vec::with_capacity(ids.len());
    for id in &ids {
        if let (Some(&ai), Some(&bi)) = (idx_a.get(id.as_str()), idx_b.get(id.as_str())) {
            let before = act_finish_iso(a_rev, ka, ai);
            let after = act_finish_iso(b_rev, kb, bi);
            let days = wd_diff(a_rev, def_cal_a, &before, &after).unwrap_or(0);
            let cd = days_between_iso(&before, &after).unwrap_or(0);
            rows.push(TiaMilestoneImpact {
                id: id.clone(),
                name: a_rev.project.activities[ai].name.clone(),
                before,
                after,
                days,
                cd,
            });
        }
    }

    let (finish_days, finish_cd) = match (fin_a, fin_b) {
        (Some(fa_i), Some(fb_i)) => {
            let fa_id = a_rev.project.activities[fa_i].id.as_str();
            let at_i = idx_b
                .get(fa_id)
                .copied()
                .filter(|&bi| kb.f[bi] >= kb.f[fb_i])
                .unwrap_or(fb_i);
            let before = act_finish_iso(a_rev, ka, fa_i);
            let after = act_finish_iso(b_rev, kb, at_i);
            (
                wd_diff(a_rev, def_cal_a, &before, &after).unwrap_or(0),
                days_between_iso(&before, &after).unwrap_or(0),
            )
        }
        _ => (0, 0),
    };

    // Critical path change
    let mut became = Vec::new();
    let mut left = Vec::new();
    for (bi, b) in b_rev.project.activities.iter().enumerate() {
        let after = tf_wd_of(b_rev, kb, bi);
        let Some(aft) = after else { continue };
        let before = idx_a
            .get(b.id.as_str())
            .and_then(|&ai| tf_wd_of(a_rev, ka, ai));
        let is_fragnet = b.wbs.starts_with("TIA ");
        if aft <= 0 && before.map_or(is_fragnet, |bf| bf > 0) {
            became.push(b.id.clone());
        } else if before.is_some_and(|bf| bf <= 0) && aft > 0 {
            left.push(b.id.clone());
        }
    }

    (rows, finish_days, finish_cd, TiaCritChange { became, left })
}

/// Run Time Impact Analysis (`MIP 3.6` single-base or `MIP 3.7` sequential windows).
#[must_use]
pub fn tia_run(req: &TiaRequest) -> TiaResult {
    let mut evs: Vec<&TiaEvent> = req.events.iter().collect();
    evs.sort_by(|a, b| a.date.cmp(&b.date));

    let rev_dds: Vec<String> = req
        .revisions
        .iter()
        .map(|r| add_days_iso(&r.start_date, r.project.data_date))
        .collect();

    let update_before = |ev_date: &str| -> Option<usize> {
        let mut best = None;
        for (i, dd) in rev_dds.iter().enumerate() {
            if dd.as_str() <= ev_date {
                best = Some(i);
            }
        }
        best
    };

    let mut out_rows = Vec::with_capacity(evs.len());
    let mut sum = 0i32;

    if req.mode == "single" {
        if req.revisions.is_empty() {
            return TiaResult {
                ok: false,
                mip: "MIP 3.6".to_owned(),
                total_impact_wd: 0,
                rows: Vec::new(),
            };
        }
        let base_idx = req.into.unwrap_or_else(|| {
            evs.first()
                .and_then(|e| update_before(&e.date))
                .unwrap_or(0)
        });
        let base_rev = &req.revisions[base_idx.min(req.revisions.len() - 1)];
        let mut prev_rev = base_rev.clone();
        let mut prev_k = match FastCpmKernel::build(&prev_rev.project, None) {
            Ok(mut k) => {
                k.solve_base();
                k
            }
            Err(_) => {
                return TiaResult {
                    ok: false,
                    mip: "MIP 3.6".to_owned(),
                    total_impact_wd: 0,
                    rows: Vec::new(),
                };
            }
        };
        let mut done: Vec<&TiaEvent> = Vec::new();
        for ev in evs {
            done.push(ev);
            let cur_rev = insert_fragnets(base_rev, &done);
            let Ok(mut cur_k) = FastCpmKernel::build(&cur_rev.project, None) else {
                out_rows.push(TiaWindowRow {
                    event_id: ev.id.clone(),
                    event_date: ev.date.clone(),
                    into_label: Some(base_rev.label.clone()),
                    finish_days: 0,
                    finish_cd: 0,
                    sum,
                    rows: Vec::new(),
                    crit: TiaCritChange {
                        became: Vec::new(),
                        left: Vec::new(),
                    },
                    error: Some("impacted schedule has a precedence loop".to_owned()),
                });
                continue;
            };
            cur_k.solve_base();
            let (rows, finish_days, finish_cd, crit) =
                impact_between(&prev_rev, &prev_k, &cur_rev, &cur_k, &req.milestones);
            sum += finish_days;
            out_rows.push(TiaWindowRow {
                event_id: ev.id.clone(),
                event_date: ev.date.clone(),
                into_label: Some(base_rev.label.clone()),
                finish_days,
                finish_cd,
                sum,
                rows,
                crit,
                error: None,
            });
            prev_rev = cur_rev;
            prev_k = cur_k;
        }
        return TiaResult {
            ok: true,
            mip: "MIP 3.6".to_owned(),
            total_impact_wd: sum,
            rows: out_rows,
        };
    }

    // Sequential MIP 3.7
    let mut solved_revs: Vec<Option<FastCpmKernel>> = vec![None; req.revisions.len()];
    for ev in evs {
        let Some(k_idx) = update_before(&ev.date) else {
            out_rows.push(TiaWindowRow {
                event_id: ev.id.clone(),
                event_date: ev.date.clone(),
                into_label: None,
                finish_days: 0,
                finish_cd: 0,
                sum,
                rows: Vec::new(),
                crit: TiaCritChange {
                    became: Vec::new(),
                    left: Vec::new(),
                },
                error: Some("no update on or before the event date".to_owned()),
            });
            continue;
        };
        let base_rev = &req.revisions[k_idx];
        if solved_revs[k_idx].is_none()
            && let Ok(mut k) = FastCpmKernel::build(&base_rev.project, None)
        {
            k.solve_base();
            solved_revs[k_idx] = Some(k);
        }
        let Some(ref base_k) = solved_revs[k_idx] else {
            out_rows.push(TiaWindowRow {
                event_id: ev.id.clone(),
                event_date: ev.date.clone(),
                into_label: Some(base_rev.label.clone()),
                finish_days: 0,
                finish_cd: 0,
                sum,
                rows: Vec::new(),
                crit: TiaCritChange {
                    became: Vec::new(),
                    left: Vec::new(),
                },
                error: Some("base revision has a precedence loop".to_owned()),
            });
            continue;
        };

        let imp_rev = insert_fragnets(base_rev, &[ev]);
        let Ok(mut imp_k) = FastCpmKernel::build(&imp_rev.project, None) else {
            out_rows.push(TiaWindowRow {
                event_id: ev.id.clone(),
                event_date: ev.date.clone(),
                into_label: Some(base_rev.label.clone()),
                finish_days: 0,
                finish_cd: 0,
                sum,
                rows: Vec::new(),
                crit: TiaCritChange {
                    became: Vec::new(),
                    left: Vec::new(),
                },
                error: Some("impacted schedule has a precedence loop".to_owned()),
            });
            continue;
        };
        imp_k.solve_base();
        let (rows, finish_days, finish_cd, crit) =
            impact_between(base_rev, base_k, &imp_rev, &imp_k, &req.milestones);
        sum += finish_days;
        out_rows.push(TiaWindowRow {
            event_id: ev.id.clone(),
            event_date: ev.date.clone(),
            into_label: Some(base_rev.label.clone()),
            finish_days,
            finish_cd,
            sum,
            rows,
            crit,
            error: None,
        });
    }

    TiaResult {
        ok: true,
        mip: "MIP 3.7".to_owned(),
        total_impact_wd: sum,
        rows: out_rows,
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowEventInput {
    pub id: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub date: String,
    #[serde(default)]
    pub from: Option<String>,
    #[serde(default)]
    pub to: Option<String>,
    #[serde(default)]
    pub tag: String,
    #[serde(default)]
    pub via: Option<String>,
    #[serde(default)]
    pub fragnet: TiaFragnet,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowAttributionRequest {
    pub revisions: Vec<ForensicRevision>,
    #[serde(default)]
    pub events: Vec<WindowEventInput>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowAttributionRow {
    pub n: usize,
    pub label: String,
    pub from_label: String,
    pub to_label: String,
    pub from_dd: String,
    pub to_dd: String,
    pub total_delay_wd: i32,
    pub employer_wd: i32,
    pub contractor_wd: i32,
    pub neutral_wd: i32,
    pub concurrent_wd: i32,
    pub compensable_wd: i32,
    pub net_eot_wd: i32,
    pub unattributed_wd: i32,
    pub concurrency_flag: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub overlap_from: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub overlap_to: Option<String>,
    pub on_path_event_ids: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowAttributionTotals {
    pub total_delay_wd: i32,
    pub employer_wd: i32,
    pub contractor_wd: i32,
    pub neutral_wd: i32,
    pub concurrent_wd: i32,
    pub compensable_wd: i32,
    pub net_eot_wd: i32,
    pub unattributed_wd: i32,
    pub concurrent_windows: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowAttributionResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    pub mip: String,
    pub windows: Vec<WindowAttributionRow>,
    pub totals: WindowAttributionTotals,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AsBuiltRequest {
    pub base: ForensicRevision,
    pub current: ForensicRevision,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AsBuiltRow {
    pub id: String,
    pub name: String,
    pub state: String,
    pub planned_start: String,
    pub planned_finish: String,
    pub built_start: String,
    pub built_finish: String,
    pub planned_dur: i32,
    pub built_dur: i32,
    pub start_var_wd: i32,
    pub finish_var_wd: i32,
    pub finish_var_cd: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AsBuiltResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    pub mip: String,
    pub base: String,
    pub current: String,
    pub completion_before: String,
    pub completion_after: String,
    pub completion_wd: i32,
    pub completion_cd: i32,
    pub slipped_count: usize,
    pub rows: Vec<AsBuiltRow>,
}

fn is_work_day_ext(start_date: &str, cal: &Calendar, day: i32) -> bool {
    if day >= 0 && (day as usize) < cal.is_work.len() {
        return cal.is_work[day as usize];
    }
    let epoch0 = parse_iso_days(start_date).unwrap_or(0);
    let wd = weekday_from_epoch_days(epoch0 + i64::from(day));
    wd != 0 && wd != 6
}

fn add_work_days_iso(start_date: &str, cal: &Calendar, iso: &str, wd: i32) -> String {
    let Some(mut day) = days_between_iso(start_date, iso) else {
        return iso.to_owned();
    };
    let mut rem = wd.max(0);
    while rem > 0 {
        if is_work_day_ext(start_date, cal, day) {
            rem -= 1;
            if rem == 0 {
                break;
            }
        }
        day += 1;
    }
    add_days_iso(start_date, day)
}

fn driving_preds_of(
    project: &AnalysisProject,
    kernel: &FastCpmKernel,
    idx_map: &HashMap<&str, usize>,
    idx: usize,
) -> Vec<usize> {
    let a = &project.activities[idx];
    if a.is_complete() || a.is_loe() {
        return Vec::new();
    }
    let active = a.status == ActivityStatus::Active;
    let st = if active {
        kernel.rs[idx]
    } else {
        kernel.es[idx]
    };
    let d = if active { kernel.rem_d[idx] } else { a.dur };
    let cs = &kernel.cals[kernel.cal_of[idx]];
    let mut out = Vec::new();
    for l in &a.preds {
        let Some(&pi) = idx_map.get(l.id.as_str()) else {
            continue;
        };
        let pa = &project.activities[pi];
        if pa.is_complete() || pa.is_loe() {
            continue;
        }
        let cp = &kernel.cals[kernel.cal_of[pi]];
        let imp = match l.kind {
            LinkKind::SS => cp.advance_work(i64::from(kernel.es[pi]), i64::from(l.lag)),
            LinkKind::FF => cs.min_start_for_finish(
                cp.advance_work(i64::from(kernel.ef[pi]), i64::from(l.lag)),
                i64::from(d),
            ),
            LinkKind::SF => cs.min_start_for_finish(
                cp.advance_work(i64::from(kernel.es[pi]), i64::from(l.lag)),
                i64::from(d),
            ),
            LinkKind::FS => cp.advance_work(i64::from(kernel.ef[pi]), i64::from(l.lag)),
        };
        if imp >= i64::from(st) {
            out.push(pi);
        }
    }
    out
}

fn longest_path_ids(project: &AnalysisProject, kernel: &FastCpmKernel) -> Vec<String> {
    let idx_map: HashMap<&str, usize> = project
        .activities
        .iter()
        .enumerate()
        .map(|(i, a)| (a.id.as_str(), i))
        .collect();
    let mut cur = finish_activity_idx(project, kernel);
    let mut path = Vec::new();
    let mut seen = HashSet::new();
    while let Some(i) = cur {
        if !seen.insert(i) {
            break;
        }
        path.push(project.activities[i].id.clone());
        let mut dp = driving_preds_of(project, kernel, &idx_map, i);
        dp.sort_by(|&x, &y| kernel.ef[y].cmp(&kernel.ef[x]));
        cur = dp.first().copied();
    }
    path.reverse();
    path
}

fn event_vias(ev: &WindowEventInput) -> Vec<String> {
    let own: HashSet<&str> = ev.fragnet.acts.iter().map(|a| a.id.as_str()).collect();
    let mut out = Vec::new();
    if let Some(ref v) = ev.via
        && !v.trim().is_empty()
    {
        out.push(v.trim().to_owned());
    }
    for t in &ev.fragnet.ties {
        if !own.contains(t.to.as_str()) && !t.to.trim().is_empty() {
            out.push(t.to.trim().to_owned());
        }
        if !own.contains(t.from.as_str()) && !t.from.trim().is_empty() {
            out.push(t.from.trim().to_owned());
        }
    }
    out
}

fn event_span(ev: &WindowEventInput, start_date: &str, cal: &Calendar) -> Option<(String, String)> {
    let s = ev
        .from
        .as_deref()
        .filter(|x| !x.is_empty())
        .or_else(|| (!ev.date.is_empty()).then_some(ev.date.as_str()))?;
    let e = if let Some(to) = ev.to.as_deref().filter(|x| !x.is_empty()) {
        to.to_owned()
    } else {
        let dur: i32 = ev.fragnet.acts.iter().map(|a| a.dur.max(0)).sum();
        if dur > 0 {
            add_work_days_iso(start_date, cal, s, dur)
        } else {
            s.to_owned()
        }
    };
    Some(if s <= e.as_str() {
        (s.to_owned(), e)
    } else {
        (e, s.to_owned())
    })
}

fn norm_party(tag: &str) -> &'static str {
    match tag.trim().to_ascii_lowercase().as_str() {
        "employer" | "excusable" | "compensable" | "owner" | "client" => "employer",
        "contractor" | "non-excusable" | "inexcusable" => "contractor",
        _ => "neutral",
    }
}

/// Compute per-window delay attribution (Excusable/Compensable Employer vs Contractor vs Neutral
/// vs Concurrent) and exact working-day concurrency overlap across consecutive schedule updates.
#[must_use]
pub fn window_attribution(req: &WindowAttributionRequest) -> WindowAttributionResult {
    if req.revisions.len() < 2 {
        return WindowAttributionResult {
            ok: true,
            error: None,
            mip: "MIP 3.3".to_owned(),
            windows: Vec::new(),
            totals: WindowAttributionTotals::default(),
        };
    }

    let mut ordered: Vec<(String, usize, &ForensicRevision)> = req
        .revisions
        .iter()
        .enumerate()
        .map(|(i, r)| (add_days_iso(&r.start_date, r.project.data_date), i, r))
        .collect();
    ordered.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.cmp(&b.1)));

    let mut kernels = Vec::with_capacity(ordered.len());
    for (_, _, rev) in &ordered {
        match FastCpmKernel::build(&rev.project, None) {
            Ok(mut k) => {
                k.solve_base();
                kernels.push(k);
            }
            Err(e) => {
                return WindowAttributionResult {
                    ok: false,
                    error: Some(format!("{}: {e}", rev.label)),
                    mip: "MIP 3.3".to_owned(),
                    windows: Vec::new(),
                    totals: WindowAttributionTotals::default(),
                };
            }
        }
    }

    let mut windows = Vec::with_capacity(ordered.len() - 1);
    let mut totals = WindowAttributionTotals::default();

    for i in 1..ordered.len() {
        let (ref from_dd, _, a_rev) = ordered[i - 1];
        let (ref to_dd, _, b_rev) = ordered[i];
        let ka = &kernels[i - 1];
        let kb = &kernels[i];
        let cal_b = &kb.cals[kb.default_cal_idx];

        let total_delay_wd = match (
            finish_activity_idx(&a_rev.project, ka),
            finish_activity_idx(&b_rev.project, kb),
        ) {
            (Some(fa), Some(fb)) => {
                let fa_iso = act_finish_iso(a_rev, ka, fa);
                let fb_iso = act_finish_iso(b_rev, kb, fb);
                wd_diff(b_rev, cal_b, &fa_iso, &fb_iso).unwrap_or(0)
            }
            _ => 0,
        };

        let mut on_path: HashSet<String> = HashSet::new();
        for id in longest_path_ids(&a_rev.project, ka) {
            on_path.insert(id);
        }
        for id in longest_path_ids(&b_rev.project, kb) {
            on_path.insert(id);
        }

        let w_start = days_between_iso(&b_rev.start_date, from_dd).unwrap_or(0);
        let w_end = days_between_iso(&b_rev.start_date, to_dd)
            .unwrap_or(w_start)
            .max(w_start);

        let mut emp_days: BTreeSet<i32> = BTreeSet::new();
        let mut con_days: BTreeSet<i32> = BTreeSet::new();
        let mut neu_days: BTreeSet<i32> = BTreeSet::new();
        let mut on_path_event_ids: Vec<String> = Vec::new();

        for ev in &req.events {
            let Some((es, ee)) = event_span(ev, &b_rev.start_date, cal_b) else {
                continue;
            };
            if es.as_str() > to_dd.as_str() || ee.as_str() < from_dd.as_str() {
                continue;
            }
            let vias = event_vias(ev);
            if !vias.iter().any(|v| on_path.contains(v)) {
                continue;
            }
            let party = norm_party(&ev.tag);
            on_path_event_ids.push(ev.id.clone());
            let d0 = days_between_iso(&b_rev.start_date, &es)
                .unwrap_or(w_start)
                .max(w_start);
            let end = if i + 1 < ordered.len() {
                w_end - 1
            } else {
                w_end
            };
            let d1 = days_between_iso(&b_rev.start_date, &ee)
                .unwrap_or(d0)
                .min(end);
            let target = match party {
                "employer" => &mut emp_days,
                "contractor" => &mut con_days,
                _ => &mut neu_days,
            };
            for d in d0..=d1 {
                if is_work_day_ext(&b_rev.start_date, cal_b, d) {
                    target.insert(d);
                }
            }
        }

        let overlap_days: Vec<i32> = emp_days.intersection(&con_days).copied().collect();
        let concurrent_wd = overlap_days.len() as i32;
        let concurrency_flag = concurrent_wd > 0;
        let (overlap_from, overlap_to) =
            if let (Some(&first), Some(&last)) = (overlap_days.first(), overlap_days.last()) {
                (
                    Some(add_days_iso(&b_rev.start_date, first)),
                    Some(add_days_iso(&b_rev.start_date, last)),
                )
            } else {
                (None, None)
            };

        let employer_wd = emp_days.len() as i32;
        let contractor_wd = con_days.len() as i32;
        let neutral_wd = neu_days.len() as i32;
        let compensable_wd = (employer_wd - concurrent_wd).max(0);
        let net_eot_wd = emp_days.union(&neu_days).count() as i32;
        let mut all_days: BTreeSet<i32> = BTreeSet::new();
        all_days.extend(&emp_days);
        all_days.extend(&con_days);
        all_days.extend(&neu_days);
        let unattributed_wd = (total_delay_wd - all_days.len() as i32).max(0);

        totals.total_delay_wd += total_delay_wd;
        totals.employer_wd += employer_wd;
        totals.contractor_wd += contractor_wd;
        totals.neutral_wd += neutral_wd;
        totals.concurrent_wd += concurrent_wd;
        totals.compensable_wd += compensable_wd;
        totals.net_eot_wd += net_eot_wd;
        totals.unattributed_wd += unattributed_wd;
        if concurrency_flag {
            totals.concurrent_windows += 1;
        }

        windows.push(WindowAttributionRow {
            n: i,
            label: format!("W{i}"),
            from_label: a_rev.label.clone(),
            to_label: b_rev.label.clone(),
            from_dd: from_dd.clone(),
            to_dd: to_dd.clone(),
            total_delay_wd,
            employer_wd,
            contractor_wd,
            neutral_wd,
            concurrent_wd,
            compensable_wd,
            net_eot_wd,
            unattributed_wd,
            concurrency_flag,
            overlap_from,
            overlap_to,
            on_path_event_ids,
        });
    }

    WindowAttributionResult {
        ok: true,
        error: None,
        mip: "MIP 3.3".to_owned(),
        windows,
        totals,
    }
}

/// As-Planned vs As-Built comparison (AACE 29R-03 MIP 3.1 / 3.2 observational).
#[must_use]
pub fn as_planned_vs_as_built(req: &AsBuiltRequest) -> AsBuiltResult {
    let base = &req.base;
    let cur = &req.current;
    let mut ka = match FastCpmKernel::build(&base.project, None) {
        Ok(k) => k,
        Err(e) => return as_built_err(&base.label, &cur.label, e),
    };
    ka.solve_base();
    let mut kb = match FastCpmKernel::build(&cur.project, None) {
        Ok(k) => k,
        Err(e) => return as_built_err(&base.label, &cur.label, e),
    };
    kb.solve_base();

    let idx_a: HashMap<&str, usize> = base
        .project
        .activities
        .iter()
        .enumerate()
        .map(|(i, a)| (a.id.as_str(), i))
        .collect();

    let mut rows = Vec::new();
    for (bi, a) in cur.project.activities.iter().enumerate() {
        let Some(&ai) = idx_a.get(a.id.as_str()) else {
            continue;
        };
        let p = &base.project.activities[ai];
        if a.is_loe() || p.is_loe() {
            continue;
        }
        let state = match a.status {
            ActivityStatus::Complete => "actual",
            ActivityStatus::Active => "started",
            ActivityStatus::NotStart => "forecast",
        };
        let ps = act_start_iso(base, &ka, ai);
        let pf = act_finish_iso(base, &ka, ai);
        let bs = act_start_iso(cur, &kb, bi);
        let bf = act_finish_iso(cur, &kb, bi);
        let cal_a = &ka.cals[ka.cal_of[ai]];
        let cal_b = &kb.cals[kb.cal_of[bi]];
        let planned_dur = cal_a.wd_between(i64::from(ka.s[ai]), i64::from(ka.f[ai])) as i32;
        let built_dur = cal_b.wd_between(i64::from(kb.s[bi]), i64::from(kb.f[bi])) as i32;
        let start_var_wd = wd_diff(cur, cal_b, &ps, &bs).unwrap_or(0);
        let finish_var_wd = wd_diff(cur, cal_b, &pf, &bf).unwrap_or(0);
        let finish_var_cd = days_between_iso(&pf, &bf).unwrap_or(0);
        rows.push(AsBuiltRow {
            id: a.id.clone(),
            name: a.name.clone(),
            state: state.to_owned(),
            planned_start: ps,
            planned_finish: pf,
            built_start: bs,
            built_finish: bf,
            planned_dur,
            built_dur,
            start_var_wd,
            finish_var_wd,
            finish_var_cd,
        });
    }

    let fa = finish_activity_idx(&base.project, &ka);
    let fb = finish_activity_idx(&cur.project, &kb);
    let (completion_before, completion_after, completion_wd, completion_cd) = match (fa, fb) {
        (Some(ai), Some(bi)) => {
            let before = act_finish_iso(base, &ka, ai);
            let after = act_finish_iso(cur, &kb, bi);
            let def_cal = &kb.cals[kb.default_cal_idx];
            let wd = wd_diff(cur, def_cal, &before, &after).unwrap_or(0);
            let cd = days_between_iso(&before, &after).unwrap_or(0);
            (before, after, wd, cd)
        }
        _ => (String::new(), String::new(), 0, 0),
    };
    let slipped_count = rows.iter().filter(|r| r.finish_var_wd > 0).count();

    AsBuiltResult {
        ok: true,
        error: None,
        mip: "AACE 29R-03 MIP 3.1 / 3.2 (observational)".to_owned(),
        base: base.label.clone(),
        current: cur.label.clone(),
        completion_before,
        completion_after,
        completion_wd,
        completion_cd,
        slipped_count,
        rows,
    }
}

fn as_built_err(base: &str, current: &str, error: String) -> AsBuiltResult {
    AsBuiltResult {
        ok: false,
        error: Some(error),
        mip: "AACE 29R-03 MIP 3.1 / 3.2 (observational)".to_owned(),
        base: base.to_owned(),
        current: current.to_owned(),
        completion_before: String::new(),
        completion_after: String::new(),
        completion_wd: 0,
        completion_cd: 0,
        slipped_count: 0,
        rows: Vec::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::AnalysisCalendar;

    fn sample_project(data_date: i32, b_dur: i32) -> AnalysisProject {
        let cal = AnalysisCalendar {
            id: "wd5".to_owned(),
            name: "5-day".to_owned(),
            week: [1, 1, 1, 1, 1, 0, 0],
            day0: 0,
            horizon: 200,
            hours_per_day: 8.0,
            exceptions: Vec::new(),
            work_exceptions: Vec::new(),
        };
        let act = |id: &str, name: &str, dur: i32, preds: Vec<AnalysisLink>| AnalysisActivity {
            id: id.to_owned(),
            name: name.to_owned(),
            wbs: "W1".to_owned(),
            dur,
            remain: None,
            cal: Some("wd5".to_owned()),
            kind: None,
            status: ActivityStatus::NotStart,
            preds,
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
        };
        AnalysisProject {
            default_cal: "wd5".to_owned(),
            horizon: 200,
            data_date,
            out_of_sequence: Default::default(),
            day_cost: 1000.0,
            penalty_per_day: 0.0,
            deadline_wd: None,
            calendars: vec![cal],
            activities: vec![
                act("A1", "Start", 5, vec![]),
                act(
                    "A2",
                    "Main",
                    b_dur,
                    vec![AnalysisLink {
                        id: "A1".to_owned(),
                        kind: LinkKind::FS,
                        lag: 0,
                    }],
                ),
                act(
                    "M1",
                    "Finish",
                    0,
                    vec![AnalysisLink {
                        id: "A2".to_owned(),
                        kind: LinkKind::FS,
                        lag: 0,
                    }],
                ),
            ],
            resources: Vec::new(),
            start_date: Some("2024-07-15".to_owned()),
        }
    }

    #[test]
    fn window_attribution_and_concurrency_tie_out() {
        let r0 = ForensicRevision {
            label: "BL".to_owned(),
            start_date: "2024-07-15".to_owned(),
            project: sample_project(0, 10),
        };
        let mut p1 = sample_project(14, 15);
        p1.activities[0].status = ActivityStatus::Complete;
        p1.activities[0].act_start = Some(0);
        p1.activities[0].act_finish = Some(5);
        p1.activities[1].status = ActivityStatus::Active;
        p1.activities[1].act_start = Some(5);
        p1.activities[1].remain = Some(10);
        let r1 = ForensicRevision {
            label: "U1".to_owned(),
            start_date: "2024-07-15".to_owned(),
            project: p1,
        };
        let ev_emp = WindowEventInput {
            id: "EV-01".to_owned(),
            title: "Owner permit hold".to_owned(),
            date: "2024-07-16".to_owned(),
            from: None,
            to: None,
            tag: "employer".to_owned(),
            via: None,
            fragnet: TiaFragnet {
                acts: vec![FragnetAct {
                    id: "F-01".to_owned(),
                    name: "Hold".to_owned(),
                    dur: 5,
                    cal: None,
                }],
                links: vec![],
                ties: vec![FragnetLink {
                    from: "F-01".to_owned(),
                    to: "A2".to_owned(),
                    kind: LinkKind::FS,
                    lag: 0,
                }],
                snet: None,
            },
        };
        let ev_con = WindowEventInput {
            id: "EV-02".to_owned(),
            title: "Contractor crew shortage".to_owned(),
            date: "2024-07-18".to_owned(),
            from: None,
            to: None,
            tag: "contractor".to_owned(),
            via: Some("A2".to_owned()),
            fragnet: TiaFragnet {
                acts: vec![FragnetAct {
                    id: "F-02".to_owned(),
                    name: "Shortage".to_owned(),
                    dur: 4,
                    cal: None,
                }],
                links: vec![],
                ties: vec![],
                snet: None,
            },
        };

        let res = window_attribution(&WindowAttributionRequest {
            revisions: vec![r0.clone(), r1.clone()],
            events: vec![ev_emp, ev_con],
        });
        assert!(res.ok);
        assert_eq!(res.windows.len(), 1);
        let w = &res.windows[0];
        assert_eq!(w.total_delay_wd, 5);
        assert_eq!(w.employer_wd, 5);
        assert_eq!(w.contractor_wd, 4);
        assert_eq!(w.concurrent_wd, 3);
        assert_eq!(w.compensable_wd, 2);
        assert_eq!(w.net_eot_wd, 5);
        assert!(w.concurrency_flag);
        assert_eq!(w.overlap_from.as_deref(), Some("2024-07-18"));
        assert_eq!(w.overlap_to.as_deref(), Some("2024-07-22"));

        let ab = as_planned_vs_as_built(&AsBuiltRequest {
            base: r0,
            current: r1,
        });
        assert!(ab.ok);
        assert_eq!(ab.completion_wd, 5);
        assert_eq!(ab.slipped_count, 2);
        assert_eq!(ab.rows.len(), 3);
    }

    #[test]
    fn insert_fragnets_preserves_multi_link_types() {
        let rev = ForensicRevision {
            label: "U1".to_owned(),
            start_date: "2024-07-15".to_owned(),
            project: sample_project(0, 10),
        };
        let ev = TiaEvent {
            id: "EV-01".to_owned(),
            title: "Ladder delay".to_owned(),
            date: "2024-07-15".to_owned(),
            tag: "employer".to_owned(),
            fragnet: TiaFragnet {
                acts: vec![FragnetAct {
                    id: "F-01".to_owned(),
                    name: "Delay".to_owned(),
                    dur: 6,
                    cal: None,
                }],
                links: vec![],
                ties: vec![
                    FragnetLink {
                        from: "F-01".to_owned(),
                        to: "A2".to_owned(),
                        kind: LinkKind::SS,
                        lag: 2,
                    },
                    FragnetLink {
                        from: "F-01".to_owned(),
                        to: "A2".to_owned(),
                        kind: LinkKind::FF,
                        lag: 3,
                    },
                ],
                snet: None,
            },
        };
        let imp = insert_fragnets(&rev, &[&ev]);
        let a2 = imp
            .project
            .activities
            .iter()
            .find(|a| a.id == "A2")
            .unwrap();
        let f_links: Vec<_> = a2.preds.iter().filter(|p| p.id == "F-01").collect();
        assert_eq!(f_links.len(), 2);
    }
}
