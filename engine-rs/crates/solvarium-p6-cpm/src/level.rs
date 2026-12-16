//! P6 minute-level resource leveling (`LVL-1..6`), `TT_Rsrc` resource-calendar
//! scheduling, 21-point `RSRCCURVDATA` spreading, and structured Leveling Log.

use std::cmp::Ordering;

use crate::calendar::WorkCalendar;
use crate::cpm::solve_p6_cpm;
use crate::model::{
    Assignment, CurveSpreadBucket, LevelInput, LevelLogEntry, LevelOptions, LevelResult,
    LevelSortField, LinkType, OverloadInterval, P6Link, P6Options, P6Task, ResourceCurve,
    ResourceDef, SortDir, TaskStatus, TaskType,
};

/// Built-in 21-point `RSRCCURVDATA` even (linear) distribution.
pub const EVEN_CURVE: [f64; 21] = [
    0.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0,
    5.0, 5.0,
];

/// Spread an assignment's remaining (or budgeted) units over `[start, finish)` on `cal`
/// using a 21-point `RSRCCURVDATA` curve (20 equal 5% working-time intervals).
/// Conserves total units exactly (`sum(bucket.units) == total_units`).
pub fn spread_assignment(
    cal: &WorkCalendar,
    start: i64,
    finish: i64,
    total_units: f64,
    curve_points: Option<&[f64; 21]>,
) -> Vec<CurveSpreadBucket> {
    if total_units <= 0.0 || finish <= start {
        return Vec::new();
    }
    let u0 = cal.idx(start);
    let u1 = cal.idx(finish);
    let span = u1 - u0;
    if span <= 0 {
        return vec![CurveSpreadBucket {
            from: start,
            to: finish,
            units: total_units,
        }];
    }

    let pts = curve_points.unwrap_or(&EVEN_CURVE);
    // P6 21-point curve: point 0 is start (0%), points 1..=20 are the twenty 5% intervals.
    let mut weights = [0.0f64; 20];
    let mut wsum = 0.0f64;
    for k in 0..20 {
        let w = pts[k + 1].max(0.0);
        weights[k] = w;
        wsum += w;
    }
    if wsum <= 0.0 {
        weights = [5.0; 20];
        wsum = 100.0;
    }

    let mut out = Vec::with_capacity(20);
    let mut prev_u = u0;
    let mut allocated = 0.0f64;
    for (k, &w) in weights.iter().enumerate() {
        let next_u = if k == 19 {
            u1
        } else {
            u0 + ((span * (k as i64 + 1)) / 20)
        };
        let b_from = if k == 0 { start } else { cal.start_at(prev_u) };
        let b_to = if k == 19 {
            finish
        } else {
            cal.finish_at(next_u)
        };
        let units = if k == 19 {
            (total_units - allocated).max(0.0)
        } else {
            total_units * (w / wsum)
        };
        allocated += units;
        if b_to > b_from && units > 0.0 {
            out.push(CurveSpreadBucket {
                from: b_from,
                to: b_to,
                units,
            });
        }
        prev_u = next_u;
    }
    out
}

/// Booking interval on a resource timeline.
#[derive(Debug, Clone, Copy)]
struct Booking {
    from: i64,
    to: i64,
    rate: f64,
}

/// Check if adding `(from, to, rate)` on `bookings` exceeds `limit`, returning the
/// earliest moment `> from` where usage drops if overloaded (`Some(next_try)`), or `None` if it fits.
fn first_conflict_end(
    bookings: &[Booking],
    from: i64,
    to: i64,
    rate: f64,
    limit: f64,
) -> Option<i64> {
    if to <= from || rate <= 0.0 {
        return None;
    }
    if rate > limit + 1e-9 {
        // Activity alone exceeds limit; cannot be resolved by shifting.
        return None;
    }
    let mut events: Vec<(i64, f64)> = Vec::with_capacity(bookings.len() * 2 + 2);
    for b in bookings {
        let a = b.from.max(from);
        let z = b.to.min(to);
        if z > a {
            events.push((a, b.rate));
            events.push((z, -b.rate));
        }
    }
    if events.is_empty() {
        return None;
    }
    events.sort_by(|x, y| x.0.cmp(&y.0).then_with(|| x.1.total_cmp(&y.1)));

    let mut cur = 0.0f64;
    let mut idx = 0usize;
    while idx < events.len() {
        let t = events[idx].0;
        while idx < events.len() && events[idx].0 == t {
            cur += events[idx].1;
            idx += 1;
        }
        if cur + rate > limit + 1e-9 {
            // Find the earliest end time of any overlapping booking > t.
            let mut next_t: Option<i64> = None;
            for b in bookings {
                if b.from <= t && b.to > t {
                    next_t = Some(next_t.map_or(b.to, |m| m.min(b.to)));
                }
            }
            return next_t.or(Some(to));
        }
    }
    None
}

/// Collect all overload intervals across all bookings on one resource.
fn find_overloads(res_idx: usize, bookings: &[Booking], limit: f64) -> Vec<OverloadInterval> {
    if bookings.is_empty() {
        return Vec::new();
    }
    let mut events: Vec<(i64, f64)> = Vec::with_capacity(bookings.len() * 2);
    for b in bookings {
        if b.to > b.from && b.rate > 0.0 {
            events.push((b.from, b.rate));
            events.push((b.to, -b.rate));
        }
    }
    events.sort_by(|x, y| x.0.cmp(&y.0).then_with(|| x.1.total_cmp(&y.1)));
    let mut out = Vec::new();
    let mut cur = 0.0f64;
    let mut idx = 0usize;
    while idx < events.len() {
        let t = events[idx].0;
        while idx < events.len() && events[idx].0 == t {
            cur += events[idx].1;
            idx += 1;
        }
        if idx < events.len() {
            let next_t = events[idx].0;
            if next_t > t && cur > limit + 1e-9 {
                out.push(OverloadInterval {
                    resource: res_idx,
                    from: t,
                    to: next_t,
                    required: cur,
                    limit,
                });
            }
        }
    }
    out
}

/// Solve a deserialized `LevelInput` (minute-level P6 CPM + P6 Resource Leveling).
pub fn level_p6_input(input: LevelInput) -> LevelResult {
    let unit = if input.net.unit > 0 {
        input.net.unit
    } else {
        60_000
    };
    let cals: Vec<WorkCalendar> = input
        .net
        .cals
        .into_iter()
        .map(|c| c.into_calendar(unit))
        .collect();
    level_p6_resources(
        &cals,
        &input.net.tasks,
        &input.net.links,
        input.net.data_date,
        &input.net.options,
        &input.resources,
        &input.curves,
        &input.assignments,
        &input.level_options,
    )
}

/// Run P6 minute-level serial resource leveling (`LVL-1..6`).
#[allow(clippy::too_many_arguments)]
pub fn level_p6_resources(
    cals: &[WorkCalendar],
    raw_tasks: &[P6Task],
    links: &[P6Link],
    dd: i64,
    cpm_opts: &P6Options,
    resources: &[ResourceDef],
    curves: &[ResourceCurve],
    assignments: &[Assignment],
    lvl_opts: &LevelOptions,
) -> LevelResult {
    let n = raw_tasks.len();
    let fallback_cal = WorkCalendar::cal_24h(cals.first().map_or(60_000, WorkCalendar::unit_ms));

    // Resolve TT_Rsrc effective calendar from first assigned resource if not explicitly set.
    let mut tasks = raw_tasks.to_vec();
    for a in assignments {
        if a.task < n
            && a.resource < resources.len()
            && tasks[a.task].task_type == TaskType::Rsrc
            && tasks[a.task].rsrc_cal.is_none()
        {
            tasks[a.task].rsrc_cal = Some(resources[a.resource].cal);
        }
    }

    let cpm = solve_p6_cpm(cals, &tasks, links, dd, cpm_opts);
    if !cpm.ok {
        return LevelResult {
            ok: false,
            error: cpm.error.clone(),
            leveled_es: vec![None; n],
            leveled_ef: vec![None; n],
            leveled_finish: None,
            log: Vec::new(),
            overloads: Vec::new(),
            spreads: Vec::new(),
            cpm,
        };
    }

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

    // Map assignments by task.
    let mut task_asgns: Vec<Vec<usize>> = vec![Vec::new(); n];
    for (ai, a) in assignments.iter().enumerate() {
        if a.task < n && a.resource < resources.len() {
            task_asgns[a.task].push(ai);
        }
    }

    let leveled_set: Vec<bool> = (0..resources.len())
        .map(|ri| {
            lvl_opts.resources_to_level.is_empty() || lvl_opts.resources_to_level.contains(&ri)
        })
        .collect();

    let limit_of = |ri: usize| -> f64 {
        let base = resources
            .get(ri)
            .map_or(1.0, |r| r.max_units_per_hour.max(0.0));
        base * (1.0 + lvl_opts.max_over_alloc_pct.max(0.0) / 100.0)
    };

    let criteria: Vec<(LevelSortField, SortDir)> = if lvl_opts.sort_criteria.is_empty() {
        vec![
            (LevelSortField::TotalFloat, SortDir::Asc),
            (LevelSortField::EarlyStart, SortDir::Asc),
            (LevelSortField::Priority, SortDir::Asc),
            (LevelSortField::ActivityId, SortDir::Asc),
        ]
    } else {
        lvl_opts.sort_criteria.clone()
    };

    let cmp_tasks = |a: usize, b: usize| -> Ordering {
        for &(field, dir) in &criteria {
            let ord = match field {
                LevelSortField::TotalFloat => cpm.tf[a]
                    .unwrap_or(i64::MAX)
                    .cmp(&cpm.tf[b].unwrap_or(i64::MAX)),
                LevelSortField::EarlyStart => cpm.es[a]
                    .unwrap_or(i64::MAX)
                    .cmp(&cpm.es[b].unwrap_or(i64::MAX)),
                LevelSortField::LateStart => cpm.ls[a]
                    .unwrap_or(i64::MAX)
                    .cmp(&cpm.ls[b].unwrap_or(i64::MAX)),
                LevelSortField::Priority => tasks[a].priority.cmp(&tasks[b].priority),
                LevelSortField::ActivityId => tasks[a].code.cmp(&tasks[b].code),
                LevelSortField::FreeFloat => cpm.ff[a]
                    .unwrap_or(i64::MAX)
                    .cmp(&cpm.ff[b].unwrap_or(i64::MAX)),
                LevelSortField::OriginalDuration => tasks[a].dur.cmp(&tasks[b].dur),
            };
            let directed = if dir == SortDir::Desc {
                ord.reverse()
            } else {
                ord
            };
            if directed != Ordering::Equal {
                return directed;
            }
        }
        a.cmp(&b)
    };

    // Build predecessor/successor graph for serial eligible-set selection.
    let is_loe_or_wbs = |i: usize| matches!(tasks[i].task_type, TaskType::Loe | TaskType::Wbs);
    let mut indeg = vec![0usize; n];
    let mut preds: Vec<Vec<P6Link>> = vec![Vec::new(); n];
    let mut succs: Vec<Vec<usize>> = vec![Vec::new(); n];
    for &l in links {
        if l.from < n && l.to < n && !is_loe_or_wbs(l.from) && !is_loe_or_wbs(l.to) {
            preds[l.to].push(l);
            succs[l.from].push(l.to);
            indeg[l.to] += 1;
        }
    }

    let mut leveled_es = cpm.es.clone();
    let mut leveled_ef = cpm.ef.clone();
    let mut bookings: Vec<Vec<Booking>> = vec![Vec::new(); resources.len()];
    let mut log: Vec<LevelLogEntry> = Vec::new();
    let mut done = vec![false; n];
    let mut ready: Vec<usize> = (0..n)
        .filter(|&i| !is_loe_or_wbs(i) && indeg[i] == 0)
        .collect();

    while !ready.is_empty() {
        ready.sort_by(|&a, &b| cmp_tasks(a, b));
        let i = ready.remove(0);
        if done[i] {
            continue;
        }
        done[i] = true;

        let t = &tasks[i];
        let c = cal_of(i);
        let d = if t.status == TaskStatus::Complete {
            0
        } else {
            cpm.effective_dur[i]
        };

        if t.status != TaskStatus::Complete {
            // Compute earliest logic-valid start from leveled predecessors.
            let base_es = if t.status == TaskStatus::Active {
                cpm.rs[i].or(cpm.es[i]).unwrap_or(dd)
            } else {
                cpm.es[i].unwrap_or(dd)
            };
            let mut min_start = base_es;
            for l in &preds[i] {
                let p = l.from;
                let anchor = if matches!(l.link_type, LinkType::SS | LinkType::SF) {
                    leveled_es[p].unwrap_or(dd)
                } else {
                    leveled_ef[p].unwrap_or(dd)
                };
                let shifted = if l.lag != 0 {
                    cal_of(p).add(anchor, l.lag, l.lag < 0)
                } else {
                    anchor
                };
                let cand = match l.link_type {
                    LinkType::FS | LinkType::SS => c.snap_start(shifted),
                    LinkType::FF | LinkType::SF => {
                        c.start_at((c.idx(c.snap_finish(shifted)) - d).max(0))
                    }
                };
                min_start = min_start.max(cand);
            }

            let float_ceiling = if lvl_opts.within_total_float {
                cpm.ls[i]
            } else {
                None
            };

            // Search for earliest resource-feasible start >= min_start.
            let mut cur_s = min_start;
            let mut cur_f = if d > 0 {
                c.add(cur_s, d, false)
            } else {
                c.snap_finish(cur_s)
            };
            let mut blockers: Vec<usize> = Vec::new();
            let mut float_capped = false;

            if !task_asgns[i].is_empty() && d > 0 {
                for _iter in 0..2048 {
                    let mut jump_to: Option<i64> = None;
                    for &ai in &task_asgns[i] {
                        let asgn = &assignments[ai];
                        let ri = asgn.resource;
                        if !leveled_set[ri] {
                            continue;
                        }
                        let r_cal = cals.get(resources[ri].cal).unwrap_or(&fallback_cal);
                        let a_start = if asgn.lag != 0 {
                            r_cal.add(cur_s, asgn.lag, true)
                        } else {
                            cur_s
                        };
                        let a_end = cur_f.max(a_start);
                        if let Some(next_t) = first_conflict_end(
                            &bookings[ri],
                            a_start,
                            a_end,
                            asgn.units_per_hour,
                            limit_of(ri),
                        ) {
                            if !blockers.contains(&ri) {
                                blockers.push(ri);
                            }
                            let shifted_s = if asgn.lag != 0 {
                                c.snap_start(r_cal.add(next_t, -asgn.lag, true))
                            } else {
                                c.snap_start(next_t)
                            };
                            let next_s = shifted_s.max(cur_s + c.unit_ms());
                            jump_to = Some(jump_to.map_or(next_s, |m| m.max(next_s)));
                        }
                    }
                    let Some(ns) = jump_to else {
                        break;
                    };
                    if let Some(ceil) = float_ceiling
                        && ns > ceil
                    {
                        float_capped = true;
                        break;
                    }
                    cur_s = ns;
                    cur_f = c.add(cur_s, d, false);
                }
            }

            if t.status == TaskStatus::Active {
                leveled_es[i] = cpm.es[i];
                leveled_ef[i] = Some(cur_f);
            } else {
                leveled_es[i] = Some(cur_s);
                leveled_ef[i] = Some(cur_f);
            }

            // Record bookings for all assignments of this activity.
            for &ai in &task_asgns[i] {
                let asgn = &assignments[ai];
                let ri = asgn.resource;
                let r_cal = cals.get(resources[ri].cal).unwrap_or(&fallback_cal);
                let a_start = if asgn.lag != 0 {
                    r_cal.add(cur_s, asgn.lag, true)
                } else {
                    cur_s
                };
                bookings[ri].push(Booking {
                    from: a_start,
                    to: cur_f.max(a_start),
                    rate: asgn.units_per_hour,
                });
            }

            let delay = (c.idx(cur_s) - c.idx(base_es)).max(0);
            if delay > 0 || float_capped {
                let reason = if float_capped {
                    "overloaded: within-total-float limit reached".to_string()
                } else if !blockers.is_empty() {
                    "delayed by resource limit".to_string()
                } else {
                    "delayed by leveled predecessor".to_string()
                };
                log.push(LevelLogEntry {
                    task: i,
                    code: t.code.clone(),
                    early_start: base_es,
                    leveled_start: cur_s,
                    early_finish: cpm.ef[i].unwrap_or(cur_f),
                    leveled_finish: cur_f,
                    delay_units: delay,
                    reason,
                    blocking_resources: blockers,
                });
            }
        }

        for &s in &succs[i] {
            indeg[s] = indeg[s].saturating_sub(1);
            if indeg[s] == 0 {
                ready.push(s);
            }
        }
    }

    let mut leveled_finish: Option<i64> = None;
    for i in 0..n {
        if let Some(f) = leveled_ef[i]
            && tasks[i].status != TaskStatus::Complete
        {
            leveled_finish = Some(leveled_finish.map_or(f, |cur| cur.max(f)));
        }
    }

    let mut overloads = Vec::new();
    for (ri, bks) in bookings.iter().enumerate() {
        overloads.extend(find_overloads(ri, bks, limit_of(ri)));
    }

    // Compute 21-point curve spreads for every assignment.
    let mut spreads = Vec::with_capacity(assignments.len());
    for asgn in assignments {
        if asgn.task < n && asgn.resource < resources.len() {
            let r_cal = cals
                .get(resources[asgn.resource].cal)
                .unwrap_or(&fallback_cal);
            let s = leveled_es[asgn.task].unwrap_or(dd);
            let f = leveled_ef[asgn.task].unwrap_or(s);
            let pts = asgn
                .curve
                .and_then(|ci| curves.get(ci))
                .map(|cv| &cv.points);
            let qty = if asgn.remaining_units > 0.0 {
                asgn.remaining_units
            } else {
                asgn.budgeted_units
            };
            spreads.push(spread_assignment(r_cal, s, f, qty, pts));
        } else {
            spreads.push(Vec::new());
        }
    }

    LevelResult {
        ok: true,
        error: None,
        cpm,
        leveled_es,
        leveled_ef,
        leveled_finish,
        log,
        overloads,
        spreads,
    }
}
