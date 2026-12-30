import { wdBefore } from '../../engine/engine.js';
import { engineApi } from '../../engine/engineApi.js';
import { networkFromProject, networkFromXer } from '../../analysis/parity/network.ts';
import { solveTimeCpm, levelP6Resources } from '../../analysis/parity/timeCpm.ts';
import { PROGRESS_MODES, CRITICAL_TYPES, registerP6LiveSolver } from './calcEngine.ts';
import { resourceCalendarOf } from './parityResCal.ts';

const DAY = 86400000;

export function applyP6Overrides(net: any, project: any) {
  const rec = (project && project.ext && project.ext.F19 && project.ext.F19.p6) || {};
  const U = 3600000 / (net.unit || 60000);
  const o = { ...(net.options || {}) };
  if (PROGRESS_MODES.includes(rec.progress)) {
    o.progress = rec.progress;
    o.override = rec.progress === 'Progress override';
    o.actualDates = rec.progress === 'Actual dates';
    o.retained = !o.override && !o.actualDates;
  }
  if (CRITICAL_TYPES.includes(rec.criticalType)) o.criticalType = rec.criticalType;
  if (rec.lagCal) o.lagCal = rec.lagCal;
  if (rec.floatType) o.floatType = rec.floatType;
  if (Number.isFinite(rec.criticalHours)) o.criticalUnits = Math.round(rec.criticalHours * U);
  if (typeof rec.useExpectEnd === 'boolean') o.useExpectEnd = rec.useExpectEnd;
  if (typeof rec.multiPath === 'boolean') o.multiPath = rec.multiPath;
  if (rec.floatPathOrder) o.floatPathOrder = rec.floatPathOrder;
  if (Number.isInteger(rec.floatPathCount) && rec.floatPathCount > 0) o.floatPathCount = rec.floatPathCount;
  return { ...net, _prep: undefined, options: o };
}

export function projectP6CpmToDayGrid(project: any, net: any, p6Res: any, day0: number) {
  const idx = new Map<any, number>(net.tasks.map((t: any, i: number) => [t.code, i]));
  const S: Record<string, number> = {}, F: Record<string, number> = {}, ES: Record<string, number> = {}, EF: Record<string, number> = {}, LS: Record<string, number> = {}, LF: Record<string, number> = {}, TF: Record<string, number> = {}, FF: Record<string, number> = {}, RS: Record<string, number> = {}, REM: Record<string, number> = {};
  const critical = new Set<string>(), longestPath = new Set<string>();
  let makespan = 0;
  const sDay = (ms: any) => (ms == null ? 0 : Math.max(0, Math.floor((ms - day0) / DAY)));
  const fDay = (sMs: any, fMs: any, sd: number) => (fMs == null || sMs == null || fMs <= sMs ? sd : Math.max(sd + 1, Math.ceil((fMs - day0) / DAY)));
  for (const a of project.activities || []) {
    const i = idx.get(a.id);
    if (i == null) { S[a.id] = F[a.id] = ES[a.id] = EF[a.id] = LS[a.id] = LF[a.id] = TF[a.id] = FF[a.id] = RS[a.id] = REM[a.id] = 0; continue; }
    const t = net.tasks[i], cal = net.cals[t.cal], upd = (cal && cal.unitsPerDay()) || 480;
    const es = sDay(p6Res.ES[i]), ef = fDay(p6Res.ES[i], p6Res.EF[i], es);
    const ls = sDay(p6Res.LS[i]), lf = fDay(p6Res.LS[i], p6Res.LF[i], ls);
    S[a.id] = ES[a.id] = es; F[a.id] = EF[a.id] = ef; LS[a.id] = ls; LF[a.id] = lf;
    RS[a.id] = sDay(p6Res.RS ? p6Res.RS[i] : p6Res.ES[i]);
    REM[a.id] = Math.round(((p6Res.effectiveDur ? p6Res.effectiveDur[i] : t.dur) || 0) / upd * 100) / 100;
    TF[a.id] = p6Res.TF[i] == null ? 0 : Math.round((p6Res.TF[i] / upd) * 100) / 100;
    FF[a.id] = p6Res.FF && p6Res.FF[i] != null ? Math.round((p6Res.FF[i] / upd) * 100) / 100 : 0;
    if (p6Res.critical && p6Res.critical[i]) critical.add(a.id);
    if (p6Res.longestPath && p6Res.longestPath[i]) longestPath.add(a.id);
    if (ef > makespan) makespan = ef;
  }
  const H = Math.max(project.horizon || 0, makespan) + 2;
  const usage: Record<string, Int16Array> = {}, overloads: any[] = [];
  for (const r of project.resources || []) usage[r.id] = new Int16Array(H);
  for (const a of project.activities || []) {
    const req = a.req || {}, keys = Object.keys(req);
    if (!keys.length) continue;
    const cal = (project.calendars && (project.calendars[a.cal] || project.calendars[project.defaultCal])) || null;
    for (let d = S[a.id]; d < F[a.id] && d < H; d++) {
      if (cal && cal.isWork && !cal.isWork[d]) continue;
      for (const rid of keys) if (usage[rid] && req[rid] > 0) usage[rid][d] += req[rid];
    }
  }
  for (const r of project.resources || []) {
    const u = usage[r.id]; let from = -1, peak = 0;
    for (let d = 0; d <= makespan; d++) {
      if (u[d] > r.cap) { if (from < 0) from = d; if (u[d] > peak) peak = u[d]; }
      else if (from >= 0) { overloads.push({ res: r.id, from, to: d - 1, peak }); from = -1; peak = 0; }
    }
    if (from >= 0) overloads.push({ res: r.id, from, to: makespan, peak });
  }
  const drivingLinks = new Set<string>();
  (net.links || []).forEach((l: any, k: number) => {
    if (p6Res.linkDriving && p6Res.linkDriving[k] && net.tasks[l.from] && net.tasks[l.to]) {
      drivingLinks.add(net.tasks[l.from].code + '>' + net.tasks[l.to].code);
    }
  });
  const floatPathRank: Record<string, any> = {};
  const floatPaths = (p6Res.floatPaths || []).map((fp: any) => {
    const codes = (fp.tasks || []).map((ti: number) => net.tasks[ti]?.code).filter(Boolean);
    for (const c of codes) if (floatPathRank[c] == null) floatPathRank[c] = fp.path_no;
    return { ...fp, codes };
  });
  const defCal = project.calendars && project.calendars[project.defaultCal];
  const order = (p6Res.order || []).map((i: number) => net.tasks[i]?.code).filter(Boolean);
  return {
    ok: true, mode: 'cpm', S, F, ES, EF, LS, LF, TF, FF, RS, REM,
    critical, longestPath, drivingLinks, linkDriving: p6Res.linkDriving || [], floatPaths, floatPathRank,
    makespan, makespanWd: defCal ? wdBefore(defCal, makespan) : makespan,
    usage, overloads, order, dataDate: project.dataDate || 0, loeDur: {}, violations: [],
    p6Minute: { res: p6Res, net, engine: engineApi.lastEngine, project },
  };
}

export function solveP6Live(project: any, extra: any = {}) {
  const startIso = extra.startDate || project.startDate || '2024-07-15';
  const day0 = Date.parse(startIso + 'T00:00:00Z');
  const rawNet = extra.xer ? networkFromXer(extra.xer, { unit: 60000 }) : networkFromProject(project, startIso, { unit: 60000 });
  const net = applyP6Overrides(rawNet, project);
  const p6Res = engineApi.p6Cpm(net, {}, solveTimeCpm);
  if (!p6Res || !p6Res.ok) {
    return { ok: false, error: (p6Res && p6Res.error) || 'loop in logic', cycle: ((p6Res && p6Res.loops) || []).map((i: number) => net.tasks[i]?.code).filter(Boolean) };
  }
  return projectP6CpmToDayGrid(project, net, p6Res, day0);
}

export function p6LevelProject(project: any, extra: any = {}) {
  const startIso = extra.startDate || project.startDate || '2024-07-15';
  const day0 = Date.parse(startIso + 'T00:00:00Z');
  const rawNet = extra.xer ? networkFromXer(extra.xer, { unit: 60000 }) : networkFromProject(project, startIso, { unit: 60000 });
  const net = applyP6Overrides(rawNet, project);
  const unit = net.unit || 60000;
  const defCalKey = (net.options && net.options.projCal && net.cals[net.options.projCal]) ? net.options.projCal : Object.keys(net.cals)[0];
  const resList = (project.resources || []).map((r: any) => {
    const rc = resourceCalendarOf(project, r);
    return {
      id: String(r.id), name: String(r.name || r.id),
      cal: rc && net.cals[rc] ? rc : defCalKey,
      maxUnitsPerHour: Math.max(0, Number(r.cap) || 1),
    };
  });
  const resIdx = new Map<string, number>(resList.map((r: any, i: number) => [r.id, i]));
  const taskIdx = new Map<any, number>(net.tasks.map((t: any, i: number) => [t.code, i]));
  const curves = ((project.ext && project.ext.F210 && project.ext.F210.curves) || []).filter((c: any) => Array.isArray(c.points) && c.points.length === 21);
  const assignments: any[] = [];
  for (const a of project.activities || []) {
    const ti = taskIdx.get(a.id);
    if (ti == null) continue;
    const durH = ((net.tasks[ti].dur || 0) * unit) / 3600000;
    for (const [rid, u] of Object.entries<any>(a.req || {})) {
      const ri = resIdx.get(String(rid));
      if (ri == null || !(Number(u) > 0)) continue;
      const qty = Number(u) * durH;
      assignments.push({ task: ti, resource: ri, unitsPerHour: Number(u), budgetedUnits: qty, remainingUnits: qty, curve: null, lag: 0 });
    }
  }
  const levelOptions = extra.levelOptions || {};
  const lvl = engineApi.p6Level(
    { net, resources: resList, curves, assignments, levelOptions },
    (inp: any) => levelP6Resources(inp.net, inp.resources, inp.curves, inp.assignments, inp.levelOptions),
  );
  if (!lvl || !lvl.ok) return { ok: false, error: (lvl && lvl.error) || 'Minute resource leveling failed' };
  const S: Record<string, number> = {}, F: Record<string, number> = {}, events: any[] = [];
  let makespan = 0;
  const sDay = (ms: any) => (ms == null ? 0 : Math.max(0, Math.floor((ms - day0) / DAY)));
  const fDay = (sMs: any, fMs: any, sd: number) => (fMs == null || sMs == null || fMs <= sMs ? sd : Math.max(sd + 1, Math.ceil((fMs - day0) / DAY)));
  for (const a of project.activities || []) {
    const i = taskIdx.get(a.id);
    if (i == null) { S[a.id] = F[a.id] = 0; continue; }
    const es = sDay(lvl.leveledES[i]), ef = fDay(lvl.leveledES[i], lvl.leveledEF[i], es);
    const baseEs = sDay(lvl.cpm && lvl.cpm.ES ? lvl.cpm.ES[i] : lvl.leveledES[i]);
    S[a.id] = es; F[a.id] = ef;
    if (ef > makespan) makespan = ef;
    events.push({ id: a.id, start: es, finish: ef, precStart: baseEs, delayed: Math.max(0, es - baseEs) });
  }
  events.sort((x, y) => x.start - y.start || x.finish - y.finish || (x.id > y.id ? 1 : -1));
  const H = Math.max(project.horizon || 0, makespan) + 2;
  const usage: Record<string, Int16Array> = {}, overloads: any[] = [];
  for (const r of project.resources || []) usage[r.id] = new Int16Array(H);
  for (const a of project.activities || []) {
    const req = a.req || {}, keys = Object.keys(req);
    if (!keys.length) continue;
    const cal = (project.calendars && (project.calendars[a.cal] || project.calendars[project.defaultCal])) || null;
    for (let d = S[a.id]; d < F[a.id] && d < H; d++) {
      if (cal && cal.isWork && !cal.isWork[d]) continue;
      for (const rid of keys) if (usage[rid] && req[rid] > 0) usage[rid][d] += req[rid];
    }
  }
  for (const r of project.resources || []) {
    const u = usage[r.id]; let from = -1, peak = 0;
    for (let d = 0; d <= makespan; d++) {
      if (u[d] > r.cap) { if (from < 0) from = d; if (u[d] > peak) peak = u[d]; }
      else if (from >= 0) { overloads.push({ res: r.id, from, to: d - 1, peak }); from = -1; peak = 0; }
    }
    if (from >= 0) overloads.push({ res: r.id, from, to: makespan, peak });
  }
  const defCal = project.calendars && project.calendars[project.defaultCal];
  return {
    ok: true, mode: 'p6-level', S, F, makespan, makespanWd: defCal ? wdBefore(defCal, makespan) : makespan,
    usage, overloads, events,
    p6Level: { res: lvl, net, resources: resList, levelOptions, engine: engineApi.lastEngine, project },
  };
}

registerP6LiveSolver(solveP6Live);
