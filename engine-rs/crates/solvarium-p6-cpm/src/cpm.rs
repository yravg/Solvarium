//! Minute-level P6 CPM solver supporting:
//! - Progress (`NotStart`, `Active`, `Complete`), data date, planned start
//! - All 9 primary + secondary constraints (`CS_*`), `Must Finish By`
//! - Out-of-sequence modes: `RetainedLogic`, `ProgressOverride`, `ActualDates`
//! - Native Expected Finish (`use_expect_end`)
//! - Suspend / Resume dates on in-progress work
//! - Level of Effort (`TT_LOE`) and WBS Summary (`TT_WBS`)
//! - Per-link driving flag and relationship free float
//! - Longest Path and Multiple Float Paths

use std::collections::{HashMap, VecDeque};

use crate::calendar::WorkCalendar;
use crate::float_paths::extract_float_paths;
use crate::model::{
    ConstraintType, CriticalType, FloatType, LagCalMode, LinkType, OuterDepend, P6Link, P6NetInput,
    P6Options, P6Result, P6Task, ProgressMode, TaskStatus, TaskType,
};

fn is_loe_or_wbs(t: &P6Task) -> bool {
    matches!(t.task_type, TaskType::Loe | TaskType::Wbs)
}

fn topo_order(n: usize, links: &[P6Link]) -> Option<Vec<usize>> {
    let mut indeg = vec![0usize; n];
    let mut succ: Vec<Vec<usize>> = vec![Vec::new(); n];
    for l in links {
        if l.from < n && l.to < n {
            succ[l.from].push(l.to);
            indeg[l.to] += 1;
        }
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
        for &s in &succ[u] {
            indeg[s] -= 1;
            if indeg[s] == 0 {
                q.push_back(s);
            }
        }
    }
    if order.len() == n { Some(order) } else { None }
}

fn loop_members(n: usize, links: &[P6Link]) -> Vec<usize> {
    let mut indeg = vec![0usize; n];
    let mut outdeg = vec![0usize; n];
    let mut succ: Vec<Vec<usize>> = vec![Vec::new(); n];
    let mut pred: Vec<Vec<usize>> = vec![Vec::new(); n];
    for l in links {
        if l.from < n && l.to < n {
            succ[l.from].push(l.to);
            pred[l.to].push(l.from);
            indeg[l.to] += 1;
            outdeg[l.from] += 1;
        }
    }
    let mut gone = vec![false; n];
    let mut q = VecDeque::new();
    for i in 0..n {
        if indeg[i] == 0 || outdeg[i] == 0 {
            gone[i] = true;
            q.push_back(i);
        }
    }
    while let Some(u) = q.pop_front() {
        for &s in &succ[u] {
            if !gone[s] {
                indeg[s] = indeg[s].saturating_sub(1);
                if indeg[s] == 0 {
                    gone[s] = true;
                    q.push_back(s);
                }
            }
        }
        for &p in &pred[u] {
            if !gone[p] {
                outdeg[p] = outdeg[p].saturating_sub(1);
                if outdeg[p] == 0 {
                    gone[p] = true;
                    q.push_back(p);
                }
            }
        }
    }
    (0..n).filter(|&i| !gone[i]).collect()
}

/// Solve a deserialized `P6NetInput`.
pub fn solve_p6_input(input: P6NetInput) -> P6Result {
    let unit = if input.unit > 0 { input.unit } else { 60_000 };
    let cals: Vec<WorkCalendar> = input
        .cals
        .into_iter()
        .map(|c| c.into_calendar(unit))
        .collect();
    solve_p6_cpm(
        &cals,
        &input.tasks,
        &input.links,
        input.data_date,
        &input.options,
    )
}

/// Solve a minute-level P6 network directly from calendars, tasks, links, data date, and options.
pub fn solve_p6_cpm(
    cals: &[WorkCalendar],
    tasks: &[P6Task],
    links: &[P6Link],
    dd: i64,
    o: &P6Options,
) -> P6Result {
    let n = tasks.len();
    let fallback_cal = WorkCalendar::cal_24h(cals.first().map_or(60_000, WorkCalendar::unit_ms));
    let cal_of = |i: usize| -> &WorkCalendar {
        tasks
            .get(i)
            .and_then(|t| {
                let cid = if t.task_type == TaskType::Rsrc {
                    t.rsrc_cal.unwrap_or(t.cal)
                } else {
                    t.cal
                };
                cals.get(cid)
            })
            .unwrap_or(&fallback_cal)
    };
    let lag_cal = |pi: usize, si: usize| -> &WorkCalendar {
        match o.lag_cal {
            LagCalMode::Successor => cal_of(si),
            LagCalMode::Cal24 => o.cal24.and_then(|c| cals.get(c)).unwrap_or(&fallback_cal),
            LagCalMode::Project => o
                .proj_cal
                .and_then(|c| cals.get(c))
                .unwrap_or_else(|| cal_of(pi)),
            LagCalMode::Predecessor => cal_of(pi),
        }
    };

    // Prepare topological order (dropping completed-to-completed links if needed to break a loop).
    let live_links: Vec<P6Link> = links
        .iter()
        .copied()
        .filter(|l| {
            l.from < n && l.to < n && !is_loe_or_wbs(&tasks[l.from]) && !is_loe_or_wbs(&tasks[l.to])
        })
        .collect();
    let (drive, order) = match topo_order(n, &live_links) {
        Some(ord) => (live_links, ord),
        None => {
            let filtered: Vec<P6Link> = live_links
                .iter()
                .copied()
                .filter(|l| {
                    !(tasks[l.from].status == TaskStatus::Complete
                        && tasks[l.to].status == TaskStatus::Complete)
                })
                .collect();
            match topo_order(n, &filtered) {
                Some(ord) => (filtered, ord),
                None => {
                    let loops = loop_members(n, &filtered);
                    return P6Result {
                        ok: false,
                        error: Some("loop in logic".into()),
                        loops,
                        es: vec![None; n],
                        ef: vec![None; n],
                        ls: vec![None; n],
                        lf: vec![None; n],
                        tf: vec![None; n],
                        ff: vec![None; n],
                        rs: vec![None; n],
                        critical: vec![false; n],
                        longest_path: vec![false; n],
                        start_driven: vec![false; n],
                        drv: vec![Vec::new(); n],
                        link_driving: vec![false; links.len()],
                        link_ff: vec![None; links.len()],
                        effective_dur: tasks.iter().map(|t| t.dur).collect(),
                        float_paths: Vec::new(),
                        order: Vec::new(),
                        finish: None,
                        late_from: None,
                    };
                }
            }
        }
    };

    let mut pred: Vec<Vec<P6Link>> = vec![Vec::new(); n];
    let mut succ: Vec<Vec<P6Link>> = vec![Vec::new(); n];
    for &l in &drive {
        pred[l.to].push(l);
        succ[l.from].push(l);
    }

    let is_override = o.progress_mode == ProgressMode::ProgressOverride;
    let is_actual_dates = o.progress_mode == ProgressMode::ActualDates;

    let ext_start = matches!(o.outer, OuterDepend::Start | OuterDepend::Both);
    let ext_finish = matches!(o.outer, OuterDepend::Finish | OuterDepend::Both);

    let off = |l: &P6Link| -> bool {
        is_override
            && tasks[l.to].status == TaskStatus::Active
            && matches!(l.link_type, LinkType::FS | LinkType::SS)
    };

    let mut es: Vec<Option<i64>> = vec![None; n];
    let mut ef: Vec<Option<i64>> = vec![None; n];
    let mut ls: Vec<Option<i64>> = vec![None; n];
    let mut lf: Vec<Option<i64>> = vec![None; n];
    let mut lsx: Vec<Option<i64>> = vec![None; n];
    let mut rs: Vec<Option<i64>> = vec![None; n];
    let mut tf: Vec<Option<i64>> = vec![None; n];
    let mut ff: Vec<Option<i64>> = vec![None; n];
    let mut pushed = vec![false; n];
    let mut start_driven = vec![false; n];
    let mut drv: Vec<Vec<usize>> = vec![Vec::new(); n];
    let mut done_es: Vec<Option<i64>> = vec![None; n];
    let mut effective_dur: Vec<i64> = tasks.iter().map(|t| t.dur).collect();
    let mut cands_of: HashMap<usize, Vec<(bool, i64, usize, i64)>> = HashMap::new();

    // ---- Forward pass
    for &i in &order {
        let t = &tasks[i];
        if is_loe_or_wbs(t) {
            continue;
        }
        let is_done = t.status == TaskStatus::Complete;
        if is_done && (is_override || is_actual_dates || pred[i].is_empty()) {
            let s = t.act_start.unwrap_or(dd);
            es[i] = Some(s);
            ef[i] = Some(t.act_end.unwrap_or(s));
            continue;
        }

        let c = cal_of(i);
        let use_exp = o.use_expect_end
            && !is_done
            && t.exp_end.is_some()
            && !matches!(t.task_type, TaskType::Start | TaskType::Finish);
        let mut d = if is_done { 0 } else { t.dur };

        let init_start = if t.status == TaskStatus::NotStart {
            match o.plan_start {
                Some(ps) if ps > dd => ps,
                _ => dd,
            }
        } else {
            dd
        };
        let mut cur_es = if is_done {
            i64::MIN
        } else {
            c.snap_start(init_start)
        };
        let mut ef_min: Option<i64> = None;
        let mut cands: Vec<(bool, i64, usize, i64)> = Vec::new();

        for l in &pred[i] {
            if off(l) {
                continue;
            }
            let p = l.from;
            let pt = &tasks[p];
            if is_done && pt.status == TaskStatus::Complete && !pushed[p] {
                continue;
            }
            // REL-10: a successor with Expected Finish in use discards finish-side ties.
            if use_exp && matches!(l.link_type, LinkType::FF | LinkType::SF) {
                continue;
            }
            let lc = lag_cal(p, i);
            let start_side_pred = matches!(l.link_type, LinkType::SS | LinkType::SF);
            let raw = {
                let mut v = if start_side_pred {
                    es[p].unwrap_or(dd)
                } else {
                    ef[p].unwrap_or(dd)
                };
                let act = if start_side_pred {
                    pt.act_start
                } else {
                    pt.act_end
                };
                let p_rs = if pt.status == TaskStatus::Active && start_side_pred {
                    rs[p]
                } else {
                    None
                };

                if is_actual_dates {
                    // Actual Dates mode (REL-8..9): completed predecessor drives from actual date + full lag;
                    // started predecessor drives from actual start (SS/SF) or remaining finish (FS/FF).
                    if pt.status == TaskStatus::Complete {
                        v = act.unwrap_or(v);
                    } else if pt.status == TaskStatus::Active && start_side_pred {
                        v = pt.act_start.unwrap_or(v);
                    }
                    let lag0 = if is_done && pt.status == TaskStatus::Complete {
                        0
                    } else {
                        l.lag
                    };
                    if lag0 != 0 {
                        v = lc.add(v, lag0, lag0 < 0);
                    }
                    v
                } else {
                    // Retained Logic / Progress Override
                    if pt.status == TaskStatus::Complete && !pushed[p] {
                        v = v.min(dd);
                    }
                    if let Some(prs) = p_rs {
                        if is_override && l.lag == 0 {
                            v = dd;
                        } else {
                            v = prs.max(dd);
                        }
                    }
                    let lag0 = if is_done && pt.status == TaskStatus::Complete {
                        0
                    } else {
                        l.lag
                    };
                    let lag = if (pushed[p] || p_rs.is_some()) && lag0 > 0 {
                        let elapsed = (lc.idx(dd) - lc.idx(act.unwrap_or(dd))).max(0);
                        (lag0 - elapsed).max(0)
                    } else {
                        lag0
                    };
                    if lag != 0 {
                        v = lc.add(v, lag, lag < 0);
                    }
                    if let Some(prs) = p_rs {
                        if is_override && l.lag == 0 {
                            v
                        } else {
                            v.max(prs)
                        }
                    } else {
                        v
                    }
                }
            };

            let to_start = matches!(l.link_type, LinkType::FS | LinkType::SS);
            let snapped = if to_start {
                c.snap_start(raw)
            } else {
                c.snap_finish(raw)
            };
            cands.push((to_start, snapped, p, raw));
        }

        for &(to_start, m, _, _) in &cands {
            if to_start {
                cur_es = cur_es.max(m);
            } else {
                ef_min = Some(ef_min.map_or(m, |cur| cur.max(m)));
            }
        }
        if ext_start
            && t.status == TaskStatus::NotStart
            && let Some(ees) = t.ext_es
        {
            cur_es = cur_es.max(c.snap_start(ees));
        }
        // Suspend / Resume floor on in-progress work.
        if t.status == TaskStatus::Active
            && let Some(res_date) = t.resume
        {
            cur_es = cur_es.max(c.snap_start(res_date));
        }
        if !is_done {
            for k in &t.cstr {
                let Some(kt) = k.t else { continue };
                if k.kind == ConstraintType::StartOn && t.status == TaskStatus::Active {
                    continue;
                }
                match k.kind {
                    ConstraintType::StartOnOrAfter | ConstraintType::StartOn => {
                        cur_es = cur_es.max(c.snap_start(kt));
                    }
                    ConstraintType::MandatoryStart => {
                        cur_es = c.snap_start(kt);
                    }
                    ConstraintType::FinishOnOrAfter | ConstraintType::FinishOn => {
                        let f = c.snap_finish(kt);
                        ef_min = Some(ef_min.map_or(f, |cur| cur.max(f)));
                    }
                    _ => {}
                }
            }
        }

        // EXP-1..2: native Expected Finish recomputes remaining duration in-pass.
        if use_exp && let Some(exp_end) = t.exp_end {
            let exp_fin = c.snap_finish(exp_end);
            d = (c.idx(exp_fin) - c.idx(cur_es)).max(0);
            effective_dur[i] = d;
        }

        start_driven[i] = true;
        if let Some(em) = ef_min {
            let back = c.start_at((c.idx(em) - d).max(0));
            if back > cur_es {
                cur_es = back;
                start_driven[i] = false;
            }
        }
        if !is_done {
            for k in &t.cstr {
                if k.kind == ConstraintType::MandatoryFinish
                    && let Some(kt) = k.t
                {
                    cur_es = c.start_at(c.idx(c.snap_finish(kt)) - d);
                }
            }
        }

        for &(to_start, m, p, _) in &cands {
            if to_start {
                if m == cur_es && !drv[i].contains(&p) {
                    drv[i].push(p);
                }
            } else if ef_min == Some(m) && !start_driven[i] && !drv[i].contains(&p) {
                drv[i].push(p);
            }
        }
        if t.cstr
            .iter()
            .any(|k| k.kind == ConstraintType::AsLateAsPossible)
        {
            cands_of.insert(i, cands.clone());
        }

        if is_done {
            if cur_es == i64::MIN {
                let s = t.act_start.unwrap_or(dd);
                es[i] = Some(s);
                ef[i] = Some(t.act_end.unwrap_or(s));
                continue;
            }
            done_es[i] = Some(cur_es);
            let cur_ef =
                if t.task_type == TaskType::Finish || (ef_min.is_some() && !start_driven[i]) {
                    c.snap_finish(cur_es)
                } else {
                    cur_es
                };
            if cur_ef < t.act_end.unwrap_or(dd) {
                let s = t.act_start.unwrap_or(dd);
                es[i] = Some(s);
                ef[i] = Some(t.act_end.unwrap_or(s));
            } else {
                es[i] = Some(cur_es);
                ef[i] = Some(cur_ef);
                pushed[i] = true;
            }
            continue;
        }

        if t.status == TaskStatus::Active {
            es[i] = Some(t.act_start.unwrap_or(dd));
            rs[i] = Some(cur_es);
            let cur_ef = if d > 0 {
                c.add(cur_es, d, false)
            } else {
                c.snap_finish(cur_es)
            };
            ef[i] = Some(cur_ef);
            for &(to_start, m, p, _) in &cands {
                if !to_start && m == cur_ef && !drv[i].contains(&p) {
                    drv[i].push(p);
                }
            }
            continue;
        }

        es[i] = Some(cur_es);
        let at_dd = drv[i].iter().all(|&p| {
            pushed[p]
                && !pred[i].iter().any(|l| {
                    if l.from != p {
                        return false;
                    }
                    let lc = lag_cal(l.from, i);
                    let pt = &tasks[l.from];
                    let act = if matches!(l.link_type, LinkType::FS | LinkType::FF) {
                        pt.act_end
                    } else {
                        pt.act_start
                    };
                    let left = l.lag - (lc.idx(dd) - lc.idx(act.unwrap_or(dd))).max(0);
                    left > 0
                })
        }) && ef_min.is_none()
            && t.cstr.is_empty();

        let mut cur_ef = if d > 0 {
            c.add(cur_es, d, false)
        } else if t.task_type == TaskType::Finish && !at_dd {
            c.snap_finish(cur_es)
        } else {
            cur_es
        };
        ef[i] = Some(cur_ef);
        for &(to_start, m, p, _) in &cands {
            if !to_start && m == cur_ef && !drv[i].contains(&p) {
                drv[i].push(p);
            }
        }
        if t.task_type == TaskType::Finish {
            let has_hard_cstr = t.cstr.iter().any(|q| {
                matches!(
                    q.kind,
                    ConstraintType::StartOnOrAfter
                        | ConstraintType::StartOn
                        | ConstraintType::FinishOnOrAfter
                        | ConstraintType::FinishOn
                        | ConstraintType::MandatoryStart
                        | ConstraintType::MandatoryFinish
                )
            });
            if !at_dd && !has_hard_cstr {
                let ef_idx = c.idx(cur_ef);
                let mut max_raw: Option<i64> = None;
                for &(_, _, p, raw) in &cands {
                    if drv[i].contains(&p) && c.idx(raw) == ef_idx {
                        max_raw = Some(max_raw.map_or(raw, |cur| cur.max(raw)));
                    }
                }
                if let Some(r) = max_raw {
                    cur_ef = if c.snap_start(r) == r || c.snap_finish(r) == r {
                        r
                    } else {
                        c.snap_start(r)
                    };
                    ef[i] = Some(cur_ef);
                }
            }
            es[i] = Some(cur_ef);
        }
    }

    // ---- Project finish for backward pass
    let mut finish: Option<i64> = None;
    for i in 0..n {
        if let Some(f) = ef[i]
            && tasks[i].status != TaskStatus::Complete
        {
            finish = Some(finish.map_or(f, |cur| cur.max(f)));
        }
    }
    if finish.is_none() {
        for f in ef.iter().flatten() {
            finish = Some(finish.map_or(*f, |cur| cur.max(*f)));
        }
    }
    let late_from = if o.use_project_end && o.project_end.is_some() {
        o.project_end
    } else {
        finish
    };
    let late_from_val = late_from.unwrap_or(dd);

    // REL-6: backward lag helper.
    let lag_out = |l: &P6Link, lc: &WorkCalendar| -> i64 {
        if is_actual_dates {
            return l.lag;
        }
        let t = &tasks[l.from];
        let active_start_tie =
            t.status == TaskStatus::Active && matches!(l.link_type, LinkType::SS | LinkType::SF);
        if !(pushed[l.from] || active_start_tie) || l.lag <= 0 {
            return l.lag;
        }
        let act = if matches!(l.link_type, LinkType::FS | LinkType::FF) {
            t.act_end
        } else {
            t.act_start
        };
        let elapsed = (lc.idx(dd) - lc.idx(act.unwrap_or(dd))).max(0);
        (l.lag - elapsed).max(0)
    };

    // ---- Backward pass
    for &i in order.iter().rev() {
        let t = &tasks[i];
        if is_loe_or_wbs(t) || es[i].is_none() || (t.status == TaskStatus::Complete && !pushed[i]) {
            continue;
        }
        let c = cal_of(i);
        let d = if t.status == TaskStatus::Complete {
            0
        } else {
            effective_dur[i]
        };

        if t.task_type == TaskType::Start {
            let mut m = late_from_val;
            let mut open = true;
            for l in &succ[i] {
                if off(l) {
                    continue;
                }
                let s = l.to;
                let (Some(s_lsx), Some(s_lf)) = (lsx[s], lf[s]) else {
                    continue;
                };
                open = false;
                let lc = lag_cal(i, s);
                let lg = lag_out(l, lc);
                let v = match l.link_type {
                    LinkType::FS | LinkType::SS => {
                        if lg != 0 {
                            lc.add(s_lsx, -lg, true)
                        } else {
                            s_lsx
                        }
                    }
                    LinkType::FF => {
                        if lg != 0 {
                            lc.add(s_lf, -lg, false)
                        } else {
                            s_lf
                        }
                    }
                    LinkType::SF => lc.add(s_lf, -lg, true),
                };
                m = m.min(v);
            }
            if open
                && o.open_critical
                && let Some(cur_ef) = ef[i]
            {
                m = m.min(cur_ef);
            }
            if ext_finish && let Some(elf) = t.ext_lf {
                m = m.min(elf);
            }
            if t.status != TaskStatus::Complete {
                for q in &t.cstr {
                    let Some(qt) = q.t else { continue };
                    match q.kind {
                        ConstraintType::FinishOnOrBefore
                        | ConstraintType::FinishOn
                        | ConstraintType::StartOnOrBefore
                        | ConstraintType::StartOn
                        | ConstraintType::MandatoryFinish
                        | ConstraintType::MandatoryStart => {
                            if matches!(
                                q.kind,
                                ConstraintType::MandatoryFinish | ConstraintType::MandatoryStart
                            ) {
                                m = qt;
                            } else {
                                m = m.min(qt);
                            }
                        }
                        _ => {}
                    }
                }
            }
            let snapped = c.snap_back(m);
            ls[i] = Some(snapped);
            lf[i] = Some(snapped);
            lsx[i] = Some(snapped);
            continue;
        }

        let mut cur_lf = c.snap_finish(late_from_val);
        let mut ls_raw: Option<i64> = None;
        let mut open = true;

        for l in &succ[i] {
            if off(l) {
                continue;
            }
            let s = l.to;
            let (Some(s_lsx), Some(s_lf)) = (lsx[s], lf[s]) else {
                continue;
            };
            open = false;
            let lc = lag_cal(i, s);
            let lg = lag_out(l, lc);
            match l.link_type {
                LinkType::FS => {
                    let v = c.snap_finish(if lg != 0 {
                        lc.add(s_lsx, -lg, true)
                    } else {
                        s_lsx
                    });
                    if v < cur_lf {
                        cur_lf = v;
                        ls_raw = None;
                    }
                }
                LinkType::FF => {
                    let v = c.snap_finish(if lg != 0 {
                        lc.add(s_lf, -lg, false)
                    } else {
                        s_lf
                    });
                    if v < cur_lf {
                        cur_lf = v;
                        ls_raw = None;
                    }
                }
                LinkType::SS => {
                    let raw = if lg != 0 {
                        lc.add(s_lsx, -lg, true)
                    } else {
                        s_lsx
                    };
                    let v = c.add(c.snap_start(raw), d, false);
                    if v < cur_lf {
                        cur_lf = v;
                        ls_raw = Some(raw);
                    }
                }
                LinkType::SF => {
                    let raw = lc.add(s_lf, -lg, true);
                    let v = c.add(c.snap_start(raw), d, false);
                    if v < cur_lf {
                        cur_lf = v;
                        ls_raw = Some(raw);
                    }
                }
            }
        }
        if open
            && o.open_critical
            && let Some(cur_ef) = ef[i]
            && cur_ef < cur_lf
        {
            cur_lf = cur_ef;
            ls_raw = None;
        }
        if ext_finish && let Some(elf) = t.ext_lf {
            let v = c.snap_finish(elf);
            if v < cur_lf {
                cur_lf = v;
                ls_raw = None;
            }
        }
        if t.status != TaskStatus::Complete {
            for q in &t.cstr {
                let Some(qt) = q.t else { continue };
                match q.kind {
                    ConstraintType::FinishOnOrBefore | ConstraintType::FinishOn => {
                        let v = c.snap_finish(qt);
                        if v < cur_lf {
                            cur_lf = v;
                            ls_raw = None;
                        }
                    }
                    ConstraintType::StartOnOrBefore | ConstraintType::StartOn => {
                        if t.status == TaskStatus::Active {
                            continue;
                        }
                        let v = c.add(c.snap_start(qt), d, false);
                        if v < cur_lf {
                            cur_lf = v;
                            ls_raw = if d > 0 { None } else { Some(qt) };
                        }
                    }
                    ConstraintType::MandatoryFinish => {
                        cur_lf = c.snap_finish(qt);
                        ls_raw = None;
                    }
                    ConstraintType::MandatoryStart => {
                        if t.status == TaskStatus::Active {
                            continue;
                        }
                        cur_lf = c.add(c.snap_start(qt), d, false);
                        ls_raw = Some(qt);
                    }
                    _ => {}
                }
            }
        }

        lf[i] = Some(cur_lf);
        let cur_ls = if d > 0 {
            if let Some(raw) = ls_raw {
                c.snap_back(raw)
            } else {
                c.start_at(c.idx(cur_lf).saturating_sub(d).max(0))
            }
        } else {
            cur_lf
        };
        ls[i] = Some(cur_ls);
        lsx[i] = Some(cur_ls);
    }

    // ---- As Late As Possible (ALAP) slide within free float
    for &i in order.iter().rev() {
        let t = &tasks[i];
        if t.status == TaskStatus::Complete
            || !t
                .cstr
                .iter()
                .any(|q| q.kind == ConstraintType::AsLateAsPossible)
            || es[i].is_none()
        {
            continue;
        }
        let c = cal_of(i);
        let d = effective_dur[i];
        let mut slid_ef: Option<i64> = None;
        let mut meets: Vec<(usize, i64, P6Link, i64)> = Vec::new();
        for &l in &succ[i] {
            if off(&l) {
                continue;
            }
            let s = l.to;
            if (tasks[s].status == TaskStatus::Complete && !pushed[s]) || es[s].is_none() {
                continue;
            }
            let lc = lag_cal(i, s);
            let lag = lag_out(&l, lc);
            let st = rs[s].or(es[s]).unwrap_or(dd);
            let s_ef = ef[s].unwrap_or(st);
            let v = match l.link_type {
                LinkType::FS => c.snap_finish(if lag != 0 { lc.add(st, -lag, true) } else { st }),
                LinkType::FF => c.snap_finish(if lag != 0 {
                    lc.add(s_ef, -lag, false)
                } else {
                    s_ef
                }),
                LinkType::SS => {
                    let s0 = if lag != 0 { lc.add(st, -lag, true) } else { st };
                    c.add(c.snap_start(s0), d, false)
                }
                LinkType::SF => {
                    let s0 = lc.add(s_ef, -lag, true);
                    c.add(c.snap_start(s0), d, false)
                }
            };
            slid_ef = Some(slid_ef.map_or(v, |cur| cur.min(v)));
            meets.push((s, v, l, lag));
        }
        if slid_ef.is_none() && t.status == TaskStatus::Active {
            continue;
        }
        if slid_ef.is_none() {
            slid_ef = Some(c.snap_finish(finish.unwrap_or(dd)));
        }
        let Some(new_ef) = slid_ef else { continue };
        if ef[i].is_some_and(|cur| new_ef <= cur) {
            continue;
        }
        ef[i] = Some(new_ef);
        let slid_start = if t.status == TaskStatus::Active {
            None
        } else if d > 0 {
            Some(c.start_at((c.idx(new_ef) - d).max(0)))
        } else if t.task_type == TaskType::Start {
            Some(c.snap_start(new_ef))
        } else {
            Some(new_ef)
        };
        let from_t = if t.status == TaskStatus::Active {
            c.start_at((c.idx(new_ef) - d).max(0))
        } else {
            slid_start.unwrap_or(new_ef)
        };
        for &(s, v, l, lag) in &meets {
            let lc = lag_cal(i, s);
            let raw = if matches!(l.link_type, LinkType::FS | LinkType::FF) {
                if lag != 0 {
                    lc.add(new_ef, lag, lag < 0)
                } else {
                    new_ef
                }
            } else if lag != 0 {
                lc.add(from_t, lag, lag < 0)
            } else {
                from_t
            };
            let cs = cal_of(s);
            let anchor = if matches!(l.link_type, LinkType::FS | LinkType::SS) {
                rs[s].or(es[s]).unwrap_or(dd)
            } else {
                ef[s].unwrap_or(dd)
            };
            if v == new_ef && cs.idx(raw) == cs.idx(anchor) && !drv[s].contains(&i) {
                drv[s].push(i);
            }
        }
        if let Some(cands) = cands_of.get(&i) {
            drv[i] = cands
                .iter()
                .filter(|&&(to_start, m, _, _)| {
                    if to_start {
                        slid_start == Some(m)
                    } else {
                        m == new_ef
                    }
                })
                .map(|&(_, _, p, _)| p)
                .collect();
        }
        if t.status == TaskStatus::Active {
            rs[i] = Some(c.start_at((c.idx(new_ef) - d).max(0)));
        } else {
            let new_es = if d > 0 {
                c.start_at((c.idx(new_ef) - d).max(0))
            } else if t.task_type != TaskType::Finish {
                c.snap_start(new_ef)
            } else {
                new_ef
            };
            if t.task_type == TaskType::Finish {
                es[i] = Some(new_ef);
            } else {
                es[i] = Some(new_es);
                if d == 0 {
                    ef[i] = Some(new_es);
                }
            }
        }
    }

    // ---- LOE and WBS summary early & late dates
    let wbs_or_loe: Vec<usize> = (0..n).filter(|&i| is_loe_or_wbs(&tasks[i])).collect();
    if !wbs_or_loe.is_empty() {
        let mut loe_in: HashMap<usize, Vec<P6Link>> = HashMap::new();
        let mut loe_out_links: HashMap<usize, Vec<P6Link>> = HashMap::new();
        for &l in links {
            if l.from < n && l.to < n {
                if tasks[l.to].task_type == TaskType::Loe {
                    loe_in.entry(l.to).or_default().push(l);
                }
                if tasks[l.from].task_type == TaskType::Loe {
                    loe_out_links.entry(l.from).or_default().push(l);
                }
            }
        }
        for _pass in 0..=wbs_or_loe.len() {
            let mut changed = false;
            for &i in &wbs_or_loe {
                let t = &tasks[i];
                if t.task_type == TaskType::Wbs {
                    let mut min_es: Option<i64> = None;
                    let mut max_ef: Option<i64> = None;
                    let mut min_ls: Option<i64> = None;
                    let mut max_lf: Option<i64> = None;
                    for &j in &t.members {
                        if j < n
                            && let (Some(e_s), Some(e_f)) = (es[j], ef[j])
                        {
                            min_es = Some(min_es.map_or(e_s, |c| c.min(e_s)));
                            max_ef = Some(max_ef.map_or(e_f, |c| c.max(e_f)));
                        }
                        if j < n
                            && let (Some(l_s), Some(l_f)) = (ls[j], lf[j])
                        {
                            min_ls = Some(min_ls.map_or(l_s, |c| c.min(l_s)));
                            max_lf = Some(max_lf.map_or(l_f, |c| c.max(l_f)));
                        }
                    }
                    if min_es.is_some() {
                        es[i] = min_es;
                        ef[i] = max_ef;
                        ls[i] = min_ls;
                        lf[i] = max_lf;
                    }
                    continue;
                }
                if t.task_type != TaskType::Loe {
                    continue;
                }
                let mut s: Option<i64> = None;
                let mut f: Option<i64> = None;
                if let Some(inc) = loe_in.get(&i) {
                    for l in inc {
                        if es[l.from].is_some() && tasks[l.from].task_type != TaskType::Wbs {
                            let v0 = if matches!(l.link_type, LinkType::SS | LinkType::SF) {
                                es[l.from].unwrap_or(dd)
                            } else {
                                ef[l.from].unwrap_or(dd)
                            };
                            let v = if l.lag != 0 {
                                lag_cal(l.from, i).add(v0, l.lag, false)
                            } else {
                                v0
                            };
                            if matches!(l.link_type, LinkType::FS | LinkType::SS) {
                                s = Some(s.map_or(v, |c| c.min(v)));
                            } else {
                                f = Some(f.map_or(v, |c| c.max(v)));
                            }
                        }
                    }
                }
                if let Some(out) = loe_out_links.get(&i) {
                    for l in out {
                        if es[l.to].is_some()
                            && !is_loe_or_wbs(&tasks[l.to])
                            && matches!(l.link_type, LinkType::FS | LinkType::FF)
                        {
                            let v0 = if l.link_type == LinkType::FF {
                                ef[l.to].unwrap_or(dd)
                            } else {
                                es[l.to].unwrap_or(dd)
                            };
                            let v = if l.lag != 0 {
                                lag_cal(i, l.to).add(v0, -l.lag, true)
                            } else {
                                v0
                            };
                            f = Some(f.map_or(v, |c| c.max(v)));
                        }
                    }
                }
                let c = cal_of(i);
                let cur_es = if t.status != TaskStatus::NotStart
                    && let Some(as_t) = t.act_start
                {
                    as_t
                } else {
                    c.snap_start(s.unwrap_or(dd))
                };
                let cur_ef = if t.status == TaskStatus::Complete
                    && let Some(ae_t) = t.act_end
                {
                    ae_t
                } else if let Some(fv) = f {
                    c.snap_finish(fv.max(cur_es))
                } else {
                    c.add(cur_es, effective_dur[i], false)
                };
                if es[i] != Some(cur_es) || ef[i] != Some(cur_ef) {
                    es[i] = Some(cur_es);
                    ls[i] = Some(cur_es);
                    ef[i] = Some(cur_ef);
                    lf[i] = Some(cur_ef);
                    changed = true;
                }
            }
            if !changed {
                break;
            }
        }
    }

    // LOE driving links
    for l in links {
        if l.from < n
            && l.to < n
            && tasks[l.to].task_type == TaskType::Loe
            && tasks[l.to].status != TaskStatus::Complete
            && es[l.to].is_some()
            && es[l.from].is_some()
            && !drv[l.to].contains(&l.from)
        {
            drv[l.to].push(l.from);
        }
        let (i, s) = (l.from, l.to);
        if i >= n
            || s >= n
            || tasks[i].task_type != TaskType::Loe
            || is_loe_or_wbs(&tasks[s])
            || tasks[s].status == TaskStatus::Complete
        {
            continue;
        }
        let (base, target) = match l.link_type {
            LinkType::SS => (es[i], es[s]),
            LinkType::SF => (es[i], ef[s]),
            LinkType::FS => (ef[i], es[s]),
            LinkType::FF => (ef[i], ef[s]),
        };
        if let (Some(base), Some(target)) = (base, target) {
            let required = if l.lag == 0 {
                base
            } else {
                lag_cal(i, s).add(base, l.lag, false)
            };
            let cal = cal_of(s);
            if cal.idx(required) == cal.idx(target) && !drv[s].contains(&i) {
                drv[s].push(i);
            }
        }
    }

    // Completed activities report actual dates
    for i in 0..n {
        let t = &tasks[i];
        if t.status == TaskStatus::Complete && !is_loe_or_wbs(t) {
            let s = t.act_start.unwrap_or(dd);
            let f = t.act_end.unwrap_or(s);
            es[i] = Some(s);
            ls[i] = Some(s);
            ef[i] = Some(f);
            lf[i] = Some(f);
        }
    }

    // LOE late dates & TF
    let loes: Vec<usize> = (0..n)
        .filter(|&i| {
            tasks[i].task_type == TaskType::Loe
                && tasks[i].status != TaskStatus::Complete
                && es[i].is_some()
        })
        .collect();
    if !loes.is_empty() {
        let mut loe_adj: HashMap<usize, Vec<P6Link>> = HashMap::new();
        for &l in links {
            if l.from < n && l.to < n {
                if tasks[l.from].task_type == TaskType::Loe {
                    loe_adj.entry(l.from).or_default().push(l);
                }
                if tasks[l.to].task_type == TaskType::Loe && l.to != l.from {
                    loe_adj.entry(l.to).or_default().push(l);
                }
            }
        }
        let mut loe_known = vec![false; n];
        for _pass in 0..=loes.len() {
            let mut changed = false;
            for &i in &loes {
                let mut s: Option<i64> = None;
                let mut f: Option<i64> = None;
                let mut pf: Option<i64> = None;
                if let Some(adj) = loe_adj.get(&i) {
                    for l in adj {
                        let out = l.from == i;
                        let j = if out { l.to } else { l.from };
                        if j >= n {
                            continue;
                        }
                        let q = &tasks[j];
                        if q.status == TaskStatus::Complete
                            || q.task_type == TaskType::Wbs
                            || (q.task_type == TaskType::Loe && (!out || !loe_known[j]))
                            || ls[j].is_none()
                        {
                            continue;
                        }
                        let start_side = if out {
                            matches!(l.link_type, LinkType::SS | LinkType::SF)
                        } else {
                            matches!(l.link_type, LinkType::FS | LinkType::SS)
                        };
                        let v0 = if out {
                            if matches!(l.link_type, LinkType::FF | LinkType::SF) {
                                lf[j].unwrap_or(dd)
                            } else {
                                ls[j].unwrap_or(dd)
                            }
                        } else if matches!(l.link_type, LinkType::SS | LinkType::SF) {
                            ls[j].unwrap_or(dd)
                        } else {
                            lf[j].unwrap_or(dd)
                        };
                        let v = if l.lag == 0 {
                            v0
                        } else if out {
                            lag_cal(i, j).add(v0, -l.lag, true)
                        } else {
                            lag_cal(j, i).add(v0, l.lag, false)
                        };
                        if start_side {
                            s = Some(s.map_or(v, |c| c.min(v)));
                        } else {
                            f = Some(f.map_or(v, |c| c.max(v)));
                        }
                        if !out && let Some(jlf) = lf[j] {
                            pf = Some(pf.map_or(jlf, |c| c.max(jlf)));
                        }
                    }
                }
                let Some(fv) = f.or(pf) else { continue };
                let lsv = s.map_or(fv, |sv| sv.min(fv));
                if !loe_known[i] || lf[i] != Some(fv) || ls[i] != Some(lsv) {
                    lf[i] = Some(fv);
                    ls[i] = Some(lsv);
                    loe_known[i] = true;
                    changed = true;
                }
            }
            if !changed {
                break;
            }
        }
        for &i in &loes {
            if loe_known[i]
                && let (Some(l_f), Some(e_f)) = (lf[i], ef[i])
            {
                let c = cal_of(i);
                tf[i] = Some(c.idx(l_f) - c.idx(e_f));
            }
        }
    }

    // ---- Per-link relationship free float & driving flag
    let mut link_ff: Vec<Option<i64>> = vec![None; links.len()];
    let mut link_driving: Vec<bool> = vec![false; links.len()];
    for (li, l) in links.iter().enumerate() {
        if l.from >= n || l.to >= n {
            continue;
        }
        let u = l.from;
        let v = l.to;
        let tu = &tasks[u];
        let tv = &tasks[v];
        if is_loe_or_wbs(tu) || is_loe_or_wbs(tv) || es[u].is_none() || es[v].is_none() {
            continue;
        }
        let to_start = matches!(l.link_type, LinkType::FS | LinkType::SS);
        let from_finish = matches!(l.link_type, LinkType::FS | LinkType::FF);
        if is_override
            && (tv.status == TaskStatus::Complete
                || (tv.status == TaskStatus::Active && to_start)
                || (tu.status == TaskStatus::Active && !from_finish))
        {
            continue;
        }
        let cu = cal_of(u);
        let cv = cal_of(v);
        let base = if from_finish {
            ef[u].unwrap_or(dd)
        } else if tu.status == TaskStatus::Active && !is_actual_dates {
            rs[u].or(es[u]).unwrap_or(dd)
        } else {
            es[u].unwrap_or(dd)
        };
        let lc = lag_cal(u, v);
        let lg = lag_out(l, lc);
        let req = if lg != 0 {
            lc.add(base, lg, lg < 0)
        } else {
            base
        };
        let mut at = if tv.status == TaskStatus::Complete {
            done_es[v].unwrap_or(dd).max(dd)
        } else if !to_start {
            ef[v].unwrap_or(dd)
        } else if tv.status == TaskStatus::Active {
            rs[v].or(es[v]).unwrap_or(dd)
        } else {
            es[v].unwrap_or(dd)
        };
        if !to_start && req > at && cv.idx(req) == cv.idx(at) {
            at = cv.snap_start(at);
        }
        let gap = cu.idx(at) - cu.idx(req);
        link_ff[li] = Some(gap);
        if drv[v].contains(&u) {
            let snapped_req = if to_start {
                cv.snap_start(req)
            } else {
                cv.snap_finish(req)
            };
            if snapped_req == at || cv.idx(req) == cv.idx(at) {
                link_driving[li] = true;
            }
        }
    }

    // ---- Total Float, Free Float, Longest Path & Criticality
    let mut min_link_ff: Vec<Option<i64>> = vec![None; n];
    for (li, l) in links.iter().enumerate() {
        if l.from < n
            && let Some(gap) = link_ff[li]
        {
            min_link_ff[l.from] = Some(min_link_ff[l.from].map_or(gap, |cur| cur.min(gap)));
        }
    }
    for i in 0..n {
        let t = &tasks[i];
        if lf[i].is_none() || t.status == TaskStatus::Complete || is_loe_or_wbs(t) {
            continue;
        }
        let c = cal_of(i);
        let (Some(e_s), Some(e_f), Some(l_s), Some(l_f)) = (es[i], ef[i], ls[i], lf[i]) else {
            continue;
        };
        let fin_f = c.idx(l_f) - c.idx(e_f);
        let sta_f = c.idx(l_s) - c.idx(e_s);
        tf[i] = Some(
            if t.status == TaskStatus::Active || o.float_type == FloatType::FinishFloat {
                fin_f
            } else if o.float_type == FloatType::StartFloat {
                sta_f
            } else {
                fin_f.min(sta_f)
            },
        );

        let mut g = min_link_ff[i];
        for x in &t.ext_succ {
            let base = if matches!(x.link_type, LinkType::FS | LinkType::FF) {
                e_f
            } else {
                e_s
            };
            let req = if x.lag != 0 {
                c.add(base, x.lag, false)
            } else {
                base
            };
            let target_t = if matches!(x.link_type, LinkType::FS | LinkType::SS) {
                x.es
            } else {
                x.ef
            };
            let d = c.idx(target_t) - c.idx(req);
            g = Some(g.map_or(d, |cur| cur.min(d)));
        }
        let pinned = (o.use_expect_end && t.exp_end.is_some())
            || t.cstr.iter().any(|k| {
                matches!(
                    k.kind,
                    ConstraintType::MandatoryStart | ConstraintType::MandatoryFinish
                )
            });
        let raw_ff = g.unwrap_or_else(|| c.idx(finish.unwrap_or(e_f)) - c.idx(e_f));
        ff[i] = Some(if pinned { 0 } else { raw_ff.max(0) });
    }

    // Longest path (driving_path_flag)
    let mut longest_path = vec![false; n];
    if let Some(fin) = finish {
        let mut stack: Vec<usize> = (0..n)
            .filter(|&i| {
                tasks[i].status != TaskStatus::Complete
                    && !is_loe_or_wbs(&tasks[i])
                    && ef[i] == Some(fin)
            })
            .collect();
        while let Some(u) = stack.pop() {
            if longest_path[u] {
                continue;
            }
            longest_path[u] = true;
            for &p in &drv[u] {
                if tasks[p].task_type != TaskType::Wbs {
                    stack.push(p);
                }
            }
        }
    }

    // Critical set
    let mut critical = vec![false; n];
    match o.critical_type {
        CriticalType::LongestPath => {
            for i in 0..n {
                if longest_path[i] && tasks[i].status != TaskStatus::Complete {
                    critical[i] = true;
                }
            }
        }
        CriticalType::TotalFloat => {
            for i in 0..n {
                if let Some(v) = tf[i]
                    && v <= o.critical_units
                {
                    critical[i] = true;
                }
            }
        }
    }

    // Multiple Float Paths
    let float_paths = if o.multi_float_paths {
        extract_float_paths(
            tasks,
            links,
            &ef,
            &tf,
            &ff,
            &drv,
            &link_ff,
            finish,
            o.float_path_order,
            o.float_path_count.unwrap_or(10),
            o.float_path_target,
        )
    } else {
        Vec::new()
    };

    P6Result {
        ok: true,
        error: None,
        loops: Vec::new(),
        es,
        ef,
        ls,
        lf,
        tf,
        ff,
        rs,
        critical,
        longest_path,
        start_driven,
        drv,
        link_driving,
        link_ff,
        effective_dur,
        float_paths,
        order,
        finish,
        late_from,
    }
}
