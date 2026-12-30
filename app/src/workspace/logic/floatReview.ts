// F06 Float, drag and criticality: the review model behind the window (pure, no React, no state).
//
//   reviewModel(project, startDate, opts)  -> { ok, source, rows[], counts, note, ... }   one row per activity, hours and days side by side
//   thresholdCritical(project, cpm)        -> Set of ids | null   the day-grid critical set under the saved threshold (null = the engine's own set)
//   consistency(project, startDate)        -> { agree, day[], minute[], onlyDay[], onlyMinute[], unmapped[] }   two CPMs, one set of flags
//   fnltExample() / dragSamples()          -> the worked examples of the screen, computed by the engine (never typed in)
//
// Where the numbers come from (nothing is calculated here, this file only picks, converts and classifies):
//   * a project that carries a live Spider source: spiderAnalysis(project), the Spider float set (analysis/parity/spiderFloats.js);
//   * any other project: the SAME Spider float set computed on the day grid project, through a minute net built from it
//     (networkFromProject, profile 'spider'). SNET and FNLT are carried into the net as Spider's StartDir / FinDir; the other
//     constraint types are not, and are listed in `unmapped` (the consistency check then says so instead of claiming a match).
// Criticality is a pure function of the float: float <= threshold (hours) on the chosen basis (start float = LS - ES, finish float
// = LF - EF). Type: P = project-critical (the late dates come from the project finish), M = target-critical (a finish or start
// directive, FNLT / SNLT / FinDir, tightens the late dates of the activity or of something it drives; HANDOFF.md: Spider never
// exported an M, so this is the stated rule, not a measured one).
import * as E from '../../engine/engine.js';
import { networkFromProject } from '../../analysis/parity/network.ts';
import { solveTimeCpm } from '../../analysis/parity/timeCpm.ts';
import { spiderAnalysis } from '../../analysis/parity/api.ts';
import { computeSpiderDrag } from '../../analysis/parity/spiderDrag.ts';
import { constraintMarks } from '../../analysis/gantt/layers.ts';
import { BASES, DRAG_CALS, reviewSettings, thresholdCritical } from './critThreshold.ts';

const DAY = 86400000;
export const CRIT_H_DEFAULT = 0.01; // Spider: critical when total float <= 0.01 h
export { BASES, DRAG_CALS, reviewSettings, thresholdCritical };

const cstrOf = (a?: any) => [a.cstr, a.cstr2].filter((c?: any) => c && c.type);

/** Minute net of a day-grid project in the Spider profile. SNET / FNLT become StartDir / FinDir; the rest is listed as unmapped. */
export function dayGridNet(project?: any, startDate?: any, unit = 60000) {
  const net = networkFromProject(project, startDate, { unit });
  const U = 3600000 / unit;
  const day0 = Date.UTC(+startDate.slice(0, 4), +startDate.slice(5, 7) - 1, +startDate.slice(8, 10));
  const projCal = project.defaultCal && (net.cals as Record<string, any>)[project.defaultCal] ? project.defaultCal : Object.keys(net.cals)[0];
  net.options = { ...net.options, profile: 'spider', projCal, floatType: 'FT_SF', criticalUnits: Math.floor(CRIT_H_DEFAULT * U + 1e-9), lagCal: 'rcal_Predecessor' } as any;
  const unmapped: any[] = [];
  project.activities.forEach((a?: any, i?: any) => {
    const t = net.tasks[i]; t.plainCal = t.cal; t.cstr = [];
    for (const c of cstrOf(a)) {
      const at = day0 + (c.day | 0) * DAY;
      if (c.type === 'SNET') t.cstr.push({ type: 'CS_MSOA', t: at });
      else if (c.type === 'FNLT') t.cstr.push({ type: 'CS_MEOB', t: at });
      else unmapped.push(a.id + ':' + c.type);
    }
  });
  (net as any).unmapped = unmapped;
  return net;
}

/** The net and its Spider result for the review: the live Spider source, else the day grid project. */
export function reviewNet(project?: any, startDate?: any, opts: any = {}) {
  const a = project && project.spiderSource ? spiderAnalysis(project) : null;
  if (a && a.ok && !a.stale) return { source: 'spider', net: a.net, res: a.res, unmapped: [], analysis: a };
  const net = dayGridNet(project, startDate, opts.unit || 60000);
  const res = solveTimeCpm(net, opts.floats === false ? { floats: false } : {});
  return { source: 'daygrid', net, res, unmapped: (net as any).unmapped, stale: !!(a && a.stale) };
}

// P / M: re-solve with the directives removed from the late pass; an activity whose late finish a directive tightens is target-critical.
export function critTypes(net?: any, res?: any, critical?: any) {
  const out = new Map<any, any>();
  const noDir = { ...net, tasks: net.tasks.map((t?: any) => ({ ...t, cstr: (t.cstr || []).filter((k?: any) => k.type !== 'CS_MEOB' && k.type !== 'CS_MEO') })), _prep: undefined };
  const hasDir = net.tasks.some((t?: any) => (t.cstr || []).some((k?: any) => k.type === 'CS_MEOB' || k.type === 'CS_MEO'));
  const r2 = hasDir ? solveTimeCpm(noDir, { floats: false }) : res;
  net.tasks.forEach((t?: any, i?: any) => {
    if (!critical[i]) return;
    out.set(t.code, hasDir && res.LF[i] != null && r2.LF[i] != null && res.LF[i] < r2.LF[i] ? 'M' : 'P');
  });
  return out;
}

/**
 * The review: one row per activity.
 *   opts { thresholdH, basis, dragCal, floats (false = no float table, DRAG only), withDrag }
 * row = { id, name, cal, calName, hpd, milestone, hammock, marks, tfH tfD finH finD freeH freeD superH superD flexSH flexSD flexFH flexFD, dragH dragD, floatH (the basis float),
 *         critical, type, neg }
 */
export function reviewModel(project?: any, startDate?: any, opts: any = {}) {
  const s = reviewSettings(opts);
  const { source, net, res, unmapped, stale } = reviewNet(project, startDate, { floats: s.floats });
  if (!res.ok) return { ok: false, source, error: res.error || 'loop in logic', rows: [], counts: { critical: 0, total: 0 }, settings: s };
  const U = 3600000 / net.unit;
  const byId = new Map(project.activities.map((a?: any) => [a.id, a]));
  let drag: any = null;
  if (opts.withDrag !== false) drag = computeSpiderDrag(net, { calendar: s.dragCal, adjust: !!net.options.adjust });
  const flags = net.tasks.map((t?: any, i?: any) => {
    const f = res.floats ? res.floats[i] : null;
    if (f) return (s.basis === 'finish' ? f.finFloatH : f.tfH) <= s.thresholdH + 1e-9;
    return res.TF[i] != null && res.TF[i] / U <= s.thresholdH + 1e-9;
  });
  const types = critTypes(net, res, flags);
  const rows = net.tasks.map((t?: any, i?: any) => {
    const f = res.floats ? res.floats[i] : null, a = byId.get(t.code);
    const meta = (net.calMeta && net.calMeta[t.cal]) || {};
    const row = {
      i, id: t.code, name: t.name, cal: t.cal, calName: meta.name || t.cal, hpd: meta.hoursPerDay || 8,
      milestone: !!(f && f.milestone), hammock: t.type === 'hammock', marks: a ? constraintMarks(a) : [],
      tfH: f ? f.tfH : null, tfD: f ? f.tfD : null, finH: f ? f.finFloatH : null, finD: f ? f.finFloatD : null,
      freeH: f ? f.freeH : null, freeD: f ? f.freeD : null, superH: f ? f.superH : null, superD: f ? f.superD : null,
      flexSH: f ? f.flexStartH : null, flexSD: f ? f.flexStartD : null, flexFH: f ? f.flexFinH : null, flexFD: f ? f.flexFinD : null,
      dragH: drag && drag.hours[i] != null ? drag.hours[i] : null, dragD: drag && drag.days[i] != null ? drag.days[i] : null,
      critical: !!flags[i], type: types.get(t.code) || null,
    };
    (row as any).floatH = s.basis === 'finish' ? row.finH : row.tfH;
    (row as any).neg = (row as any).floatH != null && (row as any).floatH < -1e-9;
    return row;
  });
  return {
    ok: true, source, stale: !!stale, settings: s, rows, unmapped, net,
    counts: { critical: rows.filter((r?: any) => r.critical).length, total: rows.length, p: rows.filter((r?: any) => r.type === 'P').length, m: rows.filter((r?: any) => r.type === 'M').length, negative: rows.filter((r?: any) => r.neg).length },
    finish: res.finish,
    note: source === 'spider' ? 'Spider float set of the Spider source' : 'Spider float set computed on the day-grid schedule' + (unmapped.length ? ' (' + unmapped.length + ' constraint(s) not carried)' : ''),
  };
}

/** Day-grid critical set (engine) against the minute net's, so the two CPMs can be seen to agree. */
export function consistency(project?: any, startDate?: any) {
  const cpm = E.solveCPM(project);
  if (!cpm.ok) return { ok: false, agree: false, error: cpm.error, day: [], minute: [], onlyDay: [], onlyMinute: [], unmapped: [] };
  const net = dayGridNet(project, startDate), res = solveTimeCpm(net, {});
  if (!res.ok) return { ok: false, agree: false, error: (res as any).error, day: [], minute: [], onlyDay: [], onlyMinute: [], unmapped: (net as any).unmapped };
  const day = [...cpm.critical].sort(), minute = net.tasks.filter((t?: any, i?: any) => (res as any).critical[i]).map((t?: any) => t.code).sort();
  const dset = new Set(day), mset = new Set(minute);
  const onlyDay = day.filter((x?: any) => !mset.has(x)), onlyMinute = minute.filter((x?: any) => !dset.has(x));
  return { ok: true, agree: !onlyDay.length && !onlyMinute.length && !(net as any).unmapped.length, setsEqual: !onlyDay.length && !onlyMinute.length, day, minute, onlyDay, onlyMinute, unmapped: (net as any).unmapped };
}

/** The worked example of the screen: a 5-5-5 chain on a Mon-Fri calendar with FNLT on B at day 8, solved by the engine. */
export function fnltExample() {
  const H = 60, wk5 = [true, true, true, true, true, false, false];
  const mk = (cstr?: any) => ({
    key: 'fnlt-example', name: 'FNLT example', unit: 'd', horizon: H, defaultCal: 'wd5', calendars: { wd5: E.makeCalendar('wd5', '5-day week', wk5, 0, H) },
    resources: [], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '',
    activities: ['A', 'B', 'C'].map((id?: any, i?: any) => ({ id, name: id, dur: 5, cal: 'wd5', preds: i ? [{ id: ['A', 'B'][i - 1], type: 'FS', lag: 0 }] : [], req: {}, ...(id === 'B' && cstr ? { cstr } : {}) })),
  });
  const plain = mk(null), withC = mk({ type: 'FNLT', day: 8 });
  const a = E.solveCPM(plain), b = E.solveCPM(withC);
  const rows = ['A', 'B', 'C'].map((id?: any) => ({ id, tf: b.TF[id], tfWithout: a.TF[id], type: b.TF[id] <= 0 ? (b.LF[id] < a.LF[id] ? 'M' : 'P') : null, lf: b.LF[id], lfWithout: a.LF[id] }));
  return { project: withC, makespan: b.makespan, makespanWd: b.makespanWd, makespanWithout: a.makespan, rows };
}

/** The three drag samples the screen quotes (Fig1, reverse path, calendar), in days of the engine's day grid. */
export function dragSamples() {
  const t = (p?: any) => Object.fromEntries(E.computeDragTable(p, { mode: 'cpm' }).rows.map((r?: any) => [r.id, r.dragWd]));
  const fig1 = E.buildDragFig1(), rev = E.buildDragReverse(), cal = E.buildDragCalendar();
  const dr = t(fig1), rr = t(rev), cr = t(cal);
  return { fig1: { A: dr.A, B: dr.B, C: dr.C, D: dr.D || 0 }, reverse: { path: rr.B, dur: 5 }, calendar: { drag: cr.L, dur: cal.activities.find((a?: any) => a.id === 'L')!.dur } };
}

/** DRG-003: the drag table of the screen as an export table (tableExport.js), in the unit shown ('h' | 'd'). rows = reviewModel(...).rows with the drag filled in. */
export function dragTable(rows?: any, unit = 'h') {
  const u = unit === 'd' ? 'd' : 'h', v = (x?: any) => (x == null || !Number.isFinite(x) ? '' : Math.round(x * 100) / 100);
  return {
    title: 'Drag table',
    cols: ['Activity', 'Name', 'Drag (' + u + ')', 'Total float (' + u + ')', 'Critical', 'Drag calendar'],
    rows: rows.map((r?: any) => [r.id, r.name, v(u === 'd' ? r.dragD : r.dragH), v(u === 'd' ? r.tfD : r.tfH), r.critical ? 'Yes' : 'No', r.calName || '']),
  };
}
