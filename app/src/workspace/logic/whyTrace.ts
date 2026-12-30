// F53 "Why?" trace: explains one date (start, finish) or the cost of an activity from the schedule the app shows. Pure: nothing here edits a project,
// calls the engine to schedule, or builds a second CPM; the driving chain reads the same CPM result the Validation tab scores (`cpm`), and a levelled
// plan (AIRL or Spider RSC, `plan.events`) is read as the engine placed it.
//
//   explainWhy({ project, cpm, plan, id, field, spiderRow }) -> { ok, id, name, field, day, early, placedLater, reason, links, driver, upstream,
//                                                                    constraints, calendar, resource, formula, cost, intervals }
//   delayReasons({ project, cpm, plan, spiderRows })        -> { byId: Map id -> reason, counts: { resource, limit, link, constraint, empty, total } }
//   workingIntervals(project, plan, id)                     -> { runs: [{ from, to, days, hours }], days, hours, gaps: [{ from, to }] }
//   reasonText(reason, fmt)                                 -> the short text of the "Reason of delay" column
//
// Definitions (Spider semantics, state/../analysis/parity/spiderRsc.js: delay[i] kind 'resource' | 'logic'):
//   precedence date  the earliest start the logic, the data date and the early date constraints allow (the engine's `precStart`)
//   reason 'resource'    the plan starts the activity LATER than its precedence date: the resources it needs were busy; names the binding resource
//                        (the scarcest one that was short on the last working day before the start) and the activities that held it
//   reason 'constraint'  an early date constraint (SNET, SO, FNET, FO, MSO, MFO) is later than the logic: it controls the start
//   reason 'link'        the start is later than the project start and the logic (a driving predecessor link with its lag) fixes it
//   reason ''            the activity starts at the project start (or is complete / started): nothing delays it
// SNLT, FNLT and ALAP act on the late dates only: they never move a start, so they are listed as 'late' constraints, never as the reason.
import * as E from '../../engine/engine.js';

const calOf = (project: any, a: any) => project.calendars[(a && a.cal) || project.defaultCal];
const byIdOf = (project: any): Map<string, any> => new Map(project.activities.map((a: any) => [a.id, a]));
const isLOE = (a: any) => a.kind === 'LOE';
const statusOf = (a: any) => a.status || 'NotStart';
const cstrs = (a: any): any[] => [a.cstr, a.cstr2].filter(c => c && c.type);
const EARLY = ['SNET', 'SO', 'FNET', 'FO', 'MSO', 'MFO'];

/** implied earliest start of `succ` from one link, given the predecessor's start / finish (finish exclusive) in the plan */
export function impliedStart(project: any, pred: any, link: any, succ: any, Si: number, Fi: number, dSucc: number) {
  const cp = calOf(project, pred), cs = calOf(project, succ), lag = link.lag || 0;
  switch (link.type || 'FS') {
    case 'SS': return E.advanceWork(cp, Si, lag);
    case 'FF': return E.minStartForFinish(cs, E.advanceWork(cp, Fi, lag), dSucc);
    case 'SF': return E.minStartForFinish(cs, E.advanceWork(cp, Si, lag), dSucc);
    default: return E.advanceWork(cp, Fi, lag);
  }
}

/** the first `d` working days of calendar `cal` at or after `s` (the days an activity of duration d starting at s occupies) */
export function occupiedDays(cal: any, s: number, d: number): number[] {
  const out: number[] = []; if (d <= 0) return out;
  let i = cal.firstIdxAtOrAfter[Math.max(0, Math.min(s, cal.horizon))];
  for (let k = 0; k < d && i + k < cal.workList.length; k++) out.push(cal.workList[i + k]);
  return out;
}

/** the working days a placed activity holds: the pieces of a split (res.pieces, P1) when it has them, else a run of d working days from s */
const daysOf = (plan: any, id: string, cal: any, s: number, d: number): number[] => {
  const pc = plan.pieces && plan.pieces[id];
  return pc ? cal.workList.filter((t: number) => pc.some(([x, y]: [number, number]) => t >= x && t < y)) : occupiedDays(cal, s, d);
};

const remainOf = (a: any): number => (statusOf(a) === 'Active' ? Math.max(0, a.remain == null ? a.dur : a.remain) : a.dur);

/** the precedence date of one activity in a plan: each link's implied start, the data date, the early constraints */
function precedence(project: any, plan: any, byId: Map<string, any>, a: any) {
  const d = remainOf(a), DD = project.dataDate | 0, cal = calOf(project, a);
  const links: any[] = [];
  let logic = 0;
  for (const p of a.preds || []) {
    const pa = byId.get(p.id);
    if (!pa || isLOE(pa) || plan.S[p.id] === undefined) continue;
    const Si = plan.ES && plan.ES[p.id] !== undefined ? plan.ES[p.id] : plan.S[p.id];
    const Fi = plan.EF && plan.EF[p.id] !== undefined ? plan.EF[p.id] : plan.F[p.id];
    const imp = impliedStart(project, pa, p, a, Si, Fi, d);
    links.push({ id: p.id, name: pa.name, type: p.type || 'FS', lag: p.lag || 0, implied: imp, predS: plan.S[p.id], predF: plan.F[p.id] });
    logic = Math.max(logic, imp);
  }
  let es = Math.max(DD, logic);
  const logicEs = es;
  const cs: any[] = [];
  for (const c of cstrs(a)) {
    const day = c.day | 0, early = EARLY.includes(c.type);
    let pushes: number | null = null;
    if (early) {
      if (c.type === 'SNET' || c.type === 'SO') pushes = day;
      else if (c.type === 'FNET' || c.type === 'FO') pushes = d > 0 ? E.minStartForFinish(cal, day, d) : day;
      else if (c.type === 'MSO') pushes = day;
      else if (c.type === 'MFO') pushes = d > 0 ? E.minStartForFinish(cal, day, d) : day;
    }
    cs.push({ type: c.type, day, early, startAt: pushes });
  }
  for (const c of cs) {
    if (c.startAt == null) continue;
    if (c.type === 'MSO' || c.type === 'MFO') es = c.startAt; else es = Math.max(es, c.startAt);
  }
  for (const c of cs) {
    if (!c.early) { c.binding = false; c.effect = 'late'; continue; }
    const mandatory = c.type === 'MSO' || c.type === 'MFO';
    c.binding = mandatory ? c.startAt !== logicEs : c.startAt > logicEs;
    c.equals = !c.binding && c.startAt === logicEs;
    c.effect = c.binding ? (mandatory && c.startAt < logicEs ? 'pins-earlier' : 'pushes') : c.equals ? 'equals' : 'earlier';
  }
  const snap = d > 0 ? E.snapStart(cal, es, d) : es;
  return { links, logic, logicEs, es, precStart: snap, constraints: cs, DD };
}

/** working days of the activity's calendar between two day indices (a - b is negative when b is later) */
const wdBetween = (cal: any, s: number, f: number) => (f > s ? E.wdBefore(cal, f) - E.wdBefore(cal, s) : -(E.wdBefore(cal, s) - E.wdBefore(cal, f)));

/** who held the resources in the way: the placed-before activities on the binding resource in the window of the last failed start */
function resourceReason(project: any, plan: any, byId: Map<string, any>, a: any, ev: any, evIndex: number) {
  const cal = calOf(project, a), d = a.dur;
  if (!a.req || !(d > 0)) return null;
  const caps: Record<string, any> = Object.fromEntries((project.resources || []).map((r: any) => [r.id, r]));
  const before = new Set<string>(); for (let i = 0; i < evIndex; i++) before.add(plan.events[i].id);
  const holders = (rid: string, t: number) => {
    const out: any[] = [];
    for (const id of before) {
      const b = byId.get(id), u = b && b.req && b.req[rid]; if (!u || !(b.dur > 0) || plan.S[id] === undefined) continue;
      if (statusOf(b) === 'Complete') continue;
      const days = daysOf(plan, id, calOf(project, b), plan.S[id], remainOf(b));
      if (days.includes(t)) out.push({ id, name: b.name, units: u, from: plan.S[id], to: plan.F[id] });
    }
    return out;
  };
  const usedAt = (rid: string, t: number) => holders(rid, t).reduce((s, h) => s + h.units, 0);
  // the last working day before the start: the window of the start the engine tried last and rejected
  let p = ev.start - 1; while (p > ev.precStart && !cal.isWork[p]) p--;
  const tryFrom = (s: number) => {
    const days = occupiedDays(cal, s, d), found: any[] = [];
    for (const [rid, units] of Object.entries<any>(a.req)) {
      if (!units || !caps[rid]) continue;
      for (const t of days) if (usedAt(rid, t) + units > caps[rid].cap) found.push({ rid, t, units });
    }
    return found;
  };
  let conflicts = tryFrom(p);
  let from = p;
  if (!conflicts.length) { for (let s = ev.precStart; s < ev.start && !conflicts.length; s++) { conflicts = tryFrom(s); from = s; } }
  if (!conflicts.length) return null;
  // the scarcest resource (smallest capacity, ties in demand order), as Spider names it
  const order = Object.keys(a.req);
  let best = conflicts[0];
  for (const c of conflicts) {
    const cc = caps[c.rid].cap, bc = caps[best.rid].cap;
    if (cc < bc || (cc === bc && order.indexOf(c.rid) < order.indexOf(best.rid))) best = c;
  }
  const rid = best.rid, r = caps[rid], days = occupiedDays(cal, from, d);
  const seen = new Map<string, any>();
  for (const t of days) for (const h of holders(rid, t)) if (!seen.has(h.id)) seen.set(h.id, h);
  const blockers = [...seen.values()].sort((x, y) => y.to - x.to || x.id.localeCompare(y.id));
  const lo = Math.max(0, ev.precStart - 2), hi = ev.start + 2;
  const histogram: any[] = [];
  for (let t = lo; t <= hi; t++) histogram.push({ day: t, used: usedAt(rid, t), work: !!cal.isWork[t], mine: t >= ev.start && daysOf(plan, a.id, cal, ev.start, d).includes(t) ? best.units : 0 });
  return { resource: rid, name: r.name || rid, cap: r.cap, units: best.units, conflictDay: best.t, used: usedAt(rid, best.t), blockers, freeFrom: ev.start, windowFrom: from, histogram };
}

const costOf = (project: any, a: any) => {
  const rates: Record<string, any> = Object.fromEntries((project.resources || []).map((r: any) => [r.id, r]));
  const lines = Object.entries<any>(a.req || {}).filter(([, u]) => +u > 0).map(([rid, u]) => {
    const r = rates[rid] || {}, rate = +r.rate || 0;
    return { resource: rid, name: r.name || rid, units: +u, days: a.dur, rate, amount: (+u) * rate * (a.dur || 0) };
  });
  const sumLines = lines.reduce((t, l) => t + l.amount, 0);
  const fixed = a.cost > 0 ? a.cost : 0;
  // activityBac: a stated activity cost replaces the resource build-up
  return { lines, fixed, total: fixed > 0 ? fixed : sumLines, source: fixed > 0 ? 'fixed' : lines.length ? 'resources' : 'none' };
};

export function workingIntervals(project: any, plan: any, id: string) {
  const a = byIdOf(project).get(id);
  if (!a || plan.S[id] === undefined) return { runs: [], days: 0, hours: 0, gaps: [] };
  const cal = calOf(project, a), S = plan.S[id], F = plan.F[id];
  const st = statusOf(a);
  let days: number[];
  if (st === 'Complete' || (st === 'Active' && a.actStart != null)) {
    days = []; for (let t = (a.actStart == null ? S : a.actStart); t < F; t++) if (cal.isWork[t]) days.push(t);
  } else days = daysOf(plan, id, cal, S, remainOf(a));
  const hpd = cal.hoursPerDay || 8, runs: any[] = [];
  for (const t of days) {
    const last = runs[runs.length - 1];
    if (last && last.to === t) { last.to = t + 1; last.days++; } else runs.push({ from: t, to: t + 1, days: 1 });
  }
  for (const r of runs) r.hours = r.days * hpd;
  const gaps: any[] = []; for (let i = 1; i < runs.length; i++) gaps.push({ from: runs[i - 1].to, to: runs[i].from });
  return { runs, days: days.length, hours: days.length * hpd, gaps, hoursPerDay: hpd };
}

/**
 * the driving chain back to a start, earliest first: [{ id, via }] where `via` is how this node drives the next one ('link' or 'resource': a levelled
 * activity that was placed later than its precedence date is driven by the activity that held its resource, not by its predecessor link)
 */
function upstreamOf(project: any, plan: any, byId: Map<string, any>, id: string) {
  const out: any[] = [], seen = new Set<string>(); let cur: string = id, via = 'start';
  const idx = plan.events && plan.mode !== 'cpm' ? firstEventIndex(plan) : null;
  while (cur && !seen.has(cur)) {
    seen.add(cur); out.push({ id: cur, via });
    const a = byId.get(cur); if (!a) break;
    if (statusOf(a) === 'Complete') break;
    const ev = idx && idx.has(cur) ? plan.events[idx.get(cur)!] : null;
    if (ev && ev.delayed > 0) {
      const rr = resourceReason(project, plan, byId, a, ev, idx!.get(cur)!);
      if (rr && rr.blockers.length) { cur = rr.blockers[0].id; via = 'resource'; continue; }
    }
    const pr = precedence(project, plan, byId, a);
    const drivers = pr.links.filter(l => l.implied >= pr.logic && !isLOE(byId.get(l.id) || {}) && statusOf(byId.get(l.id) || {}) !== 'Complete');
    if (!drivers.length) break;
    drivers.sort((x, y) => (y.predF - x.predF) || x.id.localeCompare(y.id));
    cur = drivers[0].id; via = 'link';
  }
  return out.reverse().map((n, i, arr) => ({ id: n.id, via: i === arr.length - 1 ? 'end' : n.via }));
}

function firstEventIndex(plan: any): Map<string, number> { const m = new Map<string, number>(); (plan.events || []).forEach((e: any, i: number) => m.set(e.id, i)); return m; }

export function explainWhy({ project, cpm, plan, id, field = 'start', spiderRow = null }: any) {
  const byId = byIdOf(project), a = byId.get(id);
  if (!a) return { ok: false, error: 'no such activity' };
  const pl = plan || cpm;
  if (!pl || !pl.S || pl.S[id] === undefined) return { ok: false, error: 'no dates for this activity' };
  const cal = calOf(project, a), st = statusOf(a);
  const levelled = !!(pl.events && pl.mode !== 'cpm' && pl.events.length && pl !== cpm);
  const evIdx = firstEventIndex(pl), ev = levelled && evIdx.has(id) ? pl.events[evIdx.get(id)!] : null;
  const pr = precedence(project, pl, byId, a);
  const early = { S: cpm && cpm.S[id] !== undefined ? cpm.S[id] : pl.S[id], F: cpm && cpm.F[id] !== undefined ? cpm.F[id] : pl.F[id], TF: cpm && cpm.TF ? cpm.TF[id] : null };
  const S = pl.S[id], F = pl.F[id];
  const placedLater = ev && ev.delayed > 0 ? ev.delayed : 0;
  const placedLaterWd = ev && placedLater > 0 ? Math.max(0, wdBetween(cal, ev.precStart, ev.start)) : 0;
  // the reason (see the header): resource > constraint > link > none
  const driving = pr.links.filter(l => l.implied >= pr.logic && !isLOE(byId.get(l.id) || {}));
  const bindingC = pr.constraints.find(c => c.binding && c.early) || null;
  const done = st === 'Complete' || st === 'Active';
  let reason = '';
  if (!done && S > (project.dataDate | 0)) {
    if (placedLater > 0) reason = 'resource';
    else if (spiderRow && spiderRow.delay && spiderRow.delay.kind === 'limit') reason = 'limit'; // RCS-015: a funding / material limit held the start
    else if (bindingC) reason = 'constraint';
    else if (driving.length && pr.es > (project.dataDate | 0)) reason = 'link';
  }
  const driver = driving.length ? driving.slice().sort((x, y) => (y.predF - x.predF) || x.id.localeCompare(y.id))[0] : null;
  let resource: any = null;
  if (ev && placedLater > 0) resource = resourceReason(project, pl, byId, a, ev, evIdx.get(id)!);
  else if (spiderRow && spiderRow.delay && spiderRow.delay.kind === 'resource') resource = { spider: true, resource: spiderRow.delay.resource, name: spiderRow.delay.resourceName || spiderRow.delay.resource, blockers: [{ id: spiderRow.delay.blocker }], blockerCodes: (spiderRow.delay.blockers || []).map((b: any) => b.code || b.blocker).filter(Boolean), delayH: spiderRow.delay.delayMs == null ? null : spiderRow.delay.delayMs / 3600000, freeFrom: S };
  if (!resource && reason === 'limit') { const d = spiderRow.delay; resource = { spider: true, limit: true, resource: d.resource, name: d.resource, blockers: [], delayH: d.delayMs == null ? null : d.delayMs / 3600000, period: { from: d.from, to: d.to }, freeFrom: S }; }
  const calendar = {
    id: cal.id, name: cal.name || cal.id, week: Array.from(cal.week || []).map(Boolean), hoursPerDay: cal.hoursPerDay || 8,
    day: field === 'finish' ? Math.max(S, F - 1) : S,
    startWorking: !!cal.isWork[S], exceptions: [...(cal.exceptions || [])].filter((t: number) => t >= S - 7 && t <= F + 7).map((t: number) => ({ day: t, kind: 'off' })),
    workingDays: cal.week ? Array.from(cal.week).filter(Boolean).length : 0, calendarDays0: cal.day0,
    precedenceDay: pr.es, precedenceWorking: !!cal.isWork[pr.es],
  };
  const out: any = {
    ok: true, id, name: a.name, field, status: st, levelled, mode: pl.mode || (pl === cpm ? 'cpm' : 'plan'),
    day: field === 'finish' ? F : S, S, F, dur: a.dur, early, placedLater, placedLaterWd,
    reason, driver, links: pr.links.map(l => ({ ...l, drives: l.implied >= pr.logic })), logic: pr.logic, precStart: ev ? ev.precStart : pr.precStart,
    upstream: upstreamOf(project, pl, byId, id), constraints: pr.constraints, bindingConstraint: bindingC,
    calendar, resource, intervals: workingIntervals(project, pl, id), cost: costOf(project, a),
  };
  out.formula = { precedence: pr.logicEs, constraint: bindingC ? bindingC.startAt : null, resource: resource ? S : null, start: S };
  return out;
}

export { reasonText } from './whyReason.js';

/**
 * Reason of delay for every activity of a plan. spiderRows (Map code -> row of runSpiderLevel) are used when the plan is a Spider RSC run: its
 * own delay record names the resource and the blocker, a 'logic' record the driving link.
 */
export function delayReasons({ project, cpm, plan, spiderRows = null }: any) {
  const byId = byIdOf(project), pl = plan || cpm;
  const out = new Map<string, any>(), counts: Record<string, number> = { resource: 0, limit: 0, link: 0, constraint: 0, empty: 0, total: 0 };
  if (!pl || !pl.S) return { byId: out, counts };
  const levelled = !!(pl.events && pl !== cpm), evIdx = levelled ? firstEventIndex(pl) : null;
  for (const a of project.activities) {
    if (pl.S[a.id] === undefined || isLOE(a)) continue;
    counts.total++;
    const sr = spiderRows && spiderRows.get ? spiderRows.get(a.id) : null;
    let r: any = { kind: '' };
    if (sr && sr.delay) {
      const d = sr.delay;
      if (d.kind === 'resource') r = { kind: 'resource', resource: d.resource, resourceName: d.resourceName, blocker: d.blocker, wd: d.delayMs ? Math.max(1, Math.round(d.delayMs / 86400000)) : 0 };
      else if (d.kind === 'limit') r = { kind: 'limit', resource: d.resource, from: d.from, to: d.to, delayMs: d.delayMs };
      else if (d.driver) r = { kind: 'link', pred: d.driver.pred, linkType: d.driver.type, lag: d.driver.lag || 0 };
    } else if (!sr) {
      const st = statusOf(a), DD = project.dataDate | 0;
      if (st !== 'Complete' && st !== 'Active' && pl.S[a.id] > DD) {
        const ev = evIdx && evIdx.has(a.id) ? pl.events[evIdx.get(a.id)!] : null;
        const pr = precedence(project, pl, byId, a), cal = calOf(project, a);
        const bc = pr.constraints.find(c => c.binding && c.early);
        if (ev && ev.delayed > 0) {
          const rr = resourceReason(project, pl, byId, a, ev, evIdx!.get(a.id)!);
          r = { kind: 'resource', resource: rr ? rr.resource : '', resourceName: rr ? rr.name : '', blocker: rr && rr.blockers[0] ? rr.blockers[0].id : '', wd: Math.max(0, wdBetween(cal, ev.precStart, ev.start)) };
        } else if (bc) r = { kind: 'constraint', type: bc.type, day: bc.day };
        else {
          const drv = pr.links.filter(l => l.implied >= pr.logic).sort((x, y) => (y.predF - x.predF) || x.id.localeCompare(y.id))[0];
          if (drv && pr.es > DD) r = { kind: 'link', pred: drv.id, linkType: drv.type, lag: drv.lag };
        }
      }
    }
    out.set(a.id, r);
    counts[r.kind || 'empty']++;
  }
  return { byId: out, counts };
}
