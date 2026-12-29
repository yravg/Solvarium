// The resource and assignment model of the open project, as the c05 screens (F11 assignments, F14 loading, F17 resource master,
// F51 crews / skills / teams, F57 periods) read and write it. Pure: every writer returns a NEW project (or { error }), never mutates.
//
// Where the data lives (one rule, so no screen invents a second copy):
//   * a project with a Spider source (project.spiderSource, io/spider.js): everything the Spider calculation reads is written INTO the source
//     (resources.Number / Calen / f_UseInSched, assigns.Number / Load / LoadMin / Variable, resourcesMults / resourcesSkills, assignsResourcesMults,
//     activities.DurPlan) and the day grid mirrors it the way the importer would (spiderToProject: req = max(1, round(sum of Number)), cap likewise,
//     dur = round(DurPlan / hours per day)). When the project was in step with its source before the edit it is in step after it (the two
//     fingerprints are renewed), so the Spider figures recompute and the stale notice does not appear; when it was already stale it stays stale.
//   * a project without one (the Riverside demo, a P6 file, a PSPLIB set): demand is whole units in activity.req, capacity whole units in
//     resource.cap, exactly as the day-grid engine books them. What the day grid cannot hold (a load below 100 %, productivity, minimums, teams,
//     flags, cost components) is kept in project.ext.<featureId> (saved with every version) and used by the c05 reports and calculators.
//   * data of the c05 screens that no engine reads lives in project.ext.F11 / F17 / F51 / F57 in every case.
//
// Hours and cost of an assignment SCALE WITH ITS WORKLOAD: hours = activity working hours x number x load / 100, cost = hours x cost per hour
// (SP-06-21). That is also what Spider calls WorkLoadPlan; the file's own figure is kept next to ours so a difference is visible.
import { spiderFingerprint, spiderResourceFingerprint, spiderLoad } from '../../io/spider.js';
import { parseContentCodes, stepsWork } from '../../analysis/parity/spiderRsc.ts';
import { calendarFactor, normalizeRule, extendShifts } from './overtime.js';
import { weekShifts } from './calShifts.ts';
import { ruleForResource, readOvertimeObjects } from './overtimeObjects.ts';
import { resourceDayCost } from './periods.js';
import { syncActivityAsgFromReq, resourceCalendarOf, resourceOvertimeRateOf } from './parityResCal.ts';

export const num = (v, d = 0) => { if (v === undefined || v === null || v === '') return d; const n = Number(v); return Number.isFinite(n) ? n : d; };
export const str = (v, d = '') => (v === undefined || v === null ? d : String(v));
export const round6 = (x) => Math.round(x * 1e6) / 1e6;
export const keyOf = (act, kind, code) => `${act}|${kind}|${code}`;
export const parseKey = (key) => { const [act, kind, ...rest] = String(key).split('|'); return { act, kind, code: rest.join('|') }; };
const clone = (x) => JSON.parse(JSON.stringify(x));

// Overtime tiers (F57, logic/overtime.js) scale the COST of an assignment by the share of its calendar's working hours that fall in a tier. null = no rule.
export function otRule(project) {
  const o = project && project.ext && project.ext.F57 && project.ext.F57.ot;
  if (!o) return null;
  const r = normalizeRule(o);
  return r.tiers.length || r.weekly.pct > 0 ? r : null;
}
const factorCache = new WeakMap();
/** cost factor of resource `res` (readResources row) on a calendar: per cost component, weighted by the component's cost per hour */
export function otFactor(project, rule0, res, calId) {
  const rule = ruleForResource(project, res.id, rule0); // overtime objects assigned to this resource add their tiers (overtimeObjects.js)
  if (!rule) return 1;
  let m = factorCache.get(rule); if (!m) { m = new Map(); factorCache.set(rule, m); }
  const k = res.id + '|' + calId + '|' + res.costs.map(c => c.comp + ':' + c.perHour).join(',');
  if (m.has(k)) return m.get(k);
  // 'cost-time': the work is done in the week extended by the tier windows, so the tier hours are part of the mix
  const sh0 = weekShifts(project, calId), shifts = rule.applies === 'cost-time' ? extendShifts(rule, sh0) : sh0, tot = res.costs.reduce((a, c) => a + c.perHour, 0);
  // f_CalcOvertime = No on the cost component (ext.F32, matched by code or name): its hours take no surcharge
  const noOt = new Set((((extOf(project, 'F32') || {}).components) || []).filter(c => c.calcOvertime === false).flatMap(c => [c.code, c.name]));
  const f = tot > 0 ? res.costs.reduce((a, c) => a + c.perHour * (noOt.has(c.comp) ? 1 : calendarFactor(rule, shifts, c.comp)), 0) / tot : calendarFactor(rule, shifts, '*');
  m.set(k, f); return f;
}

/** the work content of an activity whose duration an overtime cost-time apply shortened (periods.js applyOvertimeTime): the hours before it, while the duration is still the one written */
export function otBaseHours(project, a, hours) {
  const e = project && project.ext && project.ext.F57 && project.ext.F57.otApplied && project.ext.F57.otApplied[a.id];
  return e && Math.abs(e.hours - hours) < 1e-6 ? e.baseHours : hours;
}

export const srcOf = (project) => (project && project.spiderSource) || null;
export const extOf = (project, id) => (project && project.ext && project.ext[id]) || null;
export function withExt(project, id, data) {
  const ext = { ...(project.ext || {}) };
  if (data == null) delete ext[id]; else ext[id] = data;
  return { ...project, ext };
}

// ------------------------------------------------------------------------------------------------------------ hours
// MeanWorkDay of every calendar of the Spider file (the importer's rule: MeanWorkDay, else WorkHours / WorkDays)
function sourceHpd(src) {
  const m = new Map();
  if (!src) return m;
  const wk = new Map((src.weeks || []).map(w => [str(w.Code), w]));
  for (const c of src.calendars || []) {
    const w = wk.get(str(c.WeekCode)) || {};
    let h = num(c.MeanWorkDay) || num(w.MeanWorkDay);
    if (!h) { const wh = num(c.WorkHours) || num(w.WorkHours), wd = num(c.WorkDays) || num(w.WorkDays); h = wd ? wh / wd : 0; }
    if (h) m.set(str(c.Code), h);
  }
  return m;
}
const hpdCache = new WeakMap();
/** working hours of one working day of a calendar (the Spider file's MeanWorkDay, else the day-grid calendar's, else 8) */
export function hoursPerDay(project, calId) {
  const src = srcOf(project);
  if (src) {
    let m = hpdCache.get(src); if (!m) { m = sourceHpd(src); hpdCache.set(src, m); }
    if (calId != null && m.has(str(calId))) return m.get(str(calId));
    const main = str(src.obsCont && src.obsCont[0] && src.obsCont[0].Calen);
    if (calId == null && main && m.has(main)) return m.get(main);
  }
  const c = project && project.calendars && project.calendars[calId == null ? project.defaultCal : calId];
  return (c && c.hoursPerDay) || 8;
}
/** exact working hours of an activity: the Spider DurPlan when the file has it (47.619 h stays 47.619), else duration x hours per day */
export function activityHours(project, a) {
  const src = srcOf(project);
  if (src) { const row = (src.activities || []).find(r => str(r.Code) === a.id); if (row && row.DurPlan !== undefined && row.DurPlan !== '') return num(row.DurPlan); }
  return (a.dur || 0) * hoursPerDay(project, a.cal || project.defaultCal);
}

// ------------------------------------------------------------------------------------------------------------ resources
const P6_TYPE = { RT_Labor: 'labour', RT_Equip: 'nonlabour', RT_Mat: 'material' };

/** every resource with what the day grid, the Spider source and ext.F17 say about it */
export function readResources(project) {
  const src = srcOf(project), rows = new Map(((src && src.resources) || []).map(r => [str(r.Code), r]));
  const x17 = (extOf(project, 'F17') || {}).res || {};
  return (project.resources || []).map(r => {
    const row = rows.get(r.id), e = x17[r.id] || {};
    const cap = row ? (num(row.Number) || num(row.NumPlan) || r.cap) : r.cap;
    const calendar = row ? str(row.Calen) : resourceCalendarOf(project, r);
    const hpd = hoursPerDay(project, calendar || project.defaultCal);
    const costs = Array.isArray(e.costs) && e.costs.length ? e.costs.map(c => ({ comp: str(c.comp), perHour: num(c.perHour) })) : null;
    const perHour = costs ? costs.reduce((s, c) => s + c.perHour, 0) : (r.rate || 0) / (hpd || 8);
    const overtimeRate = resourceOvertimeRateOf(project, r);
    return {
      id: r.id, name: r.name, color: r.color, cap, capDay: r.cap, rate: r.rate || 0, perHour, overtimeRate,
      numPlan: row ? (row.NumPlan !== undefined && row.NumPlan !== '' ? num(row.NumPlan) : (num(row.Number) || r.cap)) : r.cap, numFact: row && row.NumFact !== undefined && row.NumFact !== '' ? num(row.NumFact) : null, // NumPlan / NumFact of the Spider file
      costs: costs || [{ comp: 'Hire', perHour }], costsSet: !!costs,
      calendar, use: row ? str(row.f_UseInSched, 'Yes') !== 'No' : e.use !== false,
      type: e.type || P6_TYPE[r.type] || 'labour', typeSet: !!(e.type || P6_TYPE[r.type]), pool: str(e.pool), peak: e.peak !== false, aggregate: e.aggregate !== false,
      notify: str(e.notify), email: str(e.email), inSource: !!row,
    };
  });
}

// ------------------------------------------------------------------------------------------------------------ assignments
const yes = (v) => String(v || '').toLowerCase() === 'yes';
/**
 * Every assignment of the project: one row per activity x resource, crew or skill pool.
 *   opts.assigned  Map(activity code -> [{ res, units, pool? }])  what a Spider levelling booked (resolves a skill pool to the member it picked)
 *   opts.plan      { S, F, day0 } of the plan shown (activity id -> start / finish day, day0 in ms): the resource cost periods (F57) then price the days of each activity; without it the base day rate applies
 *   opts.delays    Map(activity code -> { resource, blocker, text })  the delay reason of the plan on screen (the flag column)
 * -> { rows, byAct: Map(act -> rows), res: Map(id -> resource) }
 */
export function readAssignments(project, opts = {}) {
  const src = srcOf(project), resList = readResources(project), res = new Map(resList.map(r => [r.id, r]));
  const x11 = extOf(project, 'F11') || {}, xa = x11.asg || {}, xv = x11.vol || {}, norms = x11.norms || [];
  const rows = [], byAct = new Map();
  const mults = new Map(((src && src.resourcesMults) || []).map(m => [str(m.Code), m]));
  const skills = new Map(((src && src.resourcesSkills) || []).map(s => [str(s.Code), s]));
  const assignRows = new Map(), multRows = new Map();
  if (src) {
    for (const r of src.assigns || []) { const k = str(r.OperCode); if (!assignRows.has(k)) assignRows.set(k, []); assignRows.get(k).push(r); }
    for (const r of src.assignsResourcesMults || []) { const k = str(r.OperCode); if (!multRows.has(k)) multRows.set(k, []); multRows.get(k).push(r); }
  }
  const rule = otRule(project), hasObj = readOvertimeObjects(project).length > 0;
  const pl = opts.plan && opts.plan.S ? opts.plan : null, hasCostPer = !!pl && Object.values((extOf(project, 'F57') || {}).avail || {}).some(l => (l || []).some(x => x.cost != null && x.cost !== ''));
  let curAct = null; // mean of the cost-period rate over the days of the activity being read, relative to the base day rate
  const periodFactor = (rid) => {
    const r = res.get(rid) || {}, s0 = Math.floor(pl.S[curAct]), e0 = Math.max(s0 + 1, Math.ceil(pl.F[curAct]));
    if (!(r.rate > 0) || !Number.isFinite(s0) || !Number.isFinite(e0)) return 1;
    let t = 0; for (let d = s0; d < e0; d++) t += resourceDayCost(project, rid, r.rate, pl.day0 + d * 86400000);
    return t / ((e0 - s0) * r.rate);
  };
  const costOf = (rid, h, calId) => { const r = res.get(rid) || {}; return h * (r.perHour || 0) * (r.id && (rule || hasObj) ? otFactor(project, rule, r, calId) : 1) * (hasCostPer && curAct != null ? periodFactor(rid) : 1); };
  for (const a of project.activities) {
    curAct = a.id;
    const durH = otBaseHours(project, a, activityHours(project, a)), list = [];
    const common = (key, kind, code, name, extra) => {
      const e = xa[key] || {};
      return {
        key, act: a.id, actName: a.name, kind, code, name, durH, prod: e.prod != null ? num(e.prod) : null, unit: str(e.unit || (xv[a.id] && xv[a.id].unit) || (a.spider && a.spider.unit)),
        team: str(e.team), typeKey: str(e.typeKey), numberMin: e.numberMin != null ? num(e.numberMin) : null, ...extra,
      };
    };
    if (src) {
      const per = new Map();
      for (const r of assignRows.get(a.id) || []) { const k = str(r.ResCode); if (!per.has(k)) per.set(k, []); per.get(k).push(r); }
      for (const [rid, rs] of per) {
        const first = rs[0], number = rs.reduce((s, r) => s + (num(r.Number) || num(r.NumPlan)), 0);
        if (!(number > 0)) continue; // a row without a Number asks for nothing (the levelling skips it too)
        const load = spiderLoad(first); // Load 0 (no Load key, LoadPlan 0) books nothing in Spider and in the levelling
        // a booked variable row (RCS-014) works at the units of its steps: hours = Spider's WorkLoadSum, not durH x Number x Load
        const got = ((opts.assigned && opts.assigned.get(a.id)) || []).filter(b => b.res === rid && !b.pool), vs = got.filter(b => b.steps);
        const hours = vs.length ? got.reduce((s, b) => s + (b.steps ? stepsWork(b.steps).hours : durH * b.units), 0) : durH * number * load / 100;
        const wl = rs.some(r => r.WorkLoadPlan !== undefined && r.WorkLoadPlan !== '') ? rs.reduce((s, r) => s + num(r.WorkLoadPlan), 0) : null;
        list.push(common(keyOf(a.id, 'r', rid), 'res', rid, (res.get(rid) || {}).name || rid, {
          number, load, loadMin: first.LoadMin !== undefined && first.LoadMin !== '' ? num(first.LoadMin) : null, ...(first.NumberMin !== undefined && first.NumberMin !== '' ? { numberMin: num(first.NumberMin) } : {}), variable: yes(first.Variable),
          hours, cost: costOf(rid, hours, a.cal || project.defaultCal), workloadFile: wl, delta: wl == null ? null : hours - wl, members: null, editable: { number: true, load: true },
        }));
      }
      for (const mr of multRows.get(a.id) || []) {
        const code = str(mr.Code), m = mults.get(code), content = m ? parseContentCodes(m.ContentCodes) : [];
        const single = content.length === 1 && content[0].kind === 'P';
        const picked = opts.assigned && opts.assigned.get(a.id);
        let hours = 0, cost = 0;
        const members = content.map(it => {
          let rid = it.code, pool = null;
          if (it.kind === 'P') { pool = it.code; const pk = picked && picked.find(x => x.pool === it.code); const sk = skills.get(it.code); const allowed = sk ? parseContentCodes(sk.ContentCodes).filter(i => i.kind === 'R').map(i => i.code) : []; rid = pk ? pk.res : allowed[0] || null; }
          const h = durH * it.units * it.load / 100, c = rid ? costOf(rid, h, a.cal || project.defaultCal) : 0; hours += h; cost += c;
          return { kind: it.kind, code: it.code, units: it.units, load: it.load, res: rid, pool, hours: h, cost: c };
        });
        list.push(common(keyOf(a.id, 'c', code), single ? 'skill' : 'crew', single ? content[0].code : code, single ? ((skills.get(content[0].code) || {}).Name || content[0].code) : str((m || {}).Name, code), {
          number: single ? content[0].units : 1, load: 100, loadMin: null, variable: yes(mr.Variable), hours, cost, workloadFile: null, delta: null, members, crew: code, editable: { number: false, load: false },
        }));
      }
    } else {
      for (const [rid, n] of Object.entries(a.req || {})) {
        if (!(n > 0)) continue;
        const e = xa[keyOf(a.id, 'r', rid)] || {}, load = e.load != null ? num(e.load, 100) : 100, hours = durH * n * load / 100;
        list.push(common(keyOf(a.id, 'r', rid), 'res', rid, (res.get(rid) || {}).name || rid, { number: n, load, loadMin: e.loadMin != null ? num(e.loadMin) : null, variable: !!e.variable, hours, cost: costOf(rid, hours, a.cal || project.defaultCal), workloadFile: null, delta: null, members: null, editable: { number: true, load: true } }));
      }
    }
    for (const r of list) {
      r.units = r.members ? null : r.number * (r.load == null ? 100 : r.load) / 100;
      const cap = r.members ? null : (res.get(r.code) || {}).cap;
      r.overCap = cap != null && r.units > cap + 1e-9; // a demand above the capacity can never be levelled
      const hit = r.typeKey && norms.find(n => n.key === r.typeKey);
      r.norm = hit || null; r.normMissing = !!r.typeKey && !hit;
      const d = opts.delays && opts.delays.get(a.id);
      r.delayFlag = !!(d && (d.resource === r.code || (r.members && r.members.some(m => m.code === d.resource || m.pool === d.resource))));
      r.delay = r.delayFlag ? d : null;
    }
    rows.push(...list); byAct.set(a.id, list);
  }
  return { rows, byAct, res };
}

/** totals: per resource (hours, cost), per activity, grand total; a crew's hours go to its member resources */
export function rollup(project, rows) {
  const byRes = new Map(), byAct = new Map();
  let hours = 0, cost = 0;
  const addRes = (rid, h, c) => { const o = byRes.get(rid) || { hours: 0, cost: 0 }; o.hours += h; o.cost += c; byRes.set(rid, o); };
  const res = new Map(readResources(project).map(r => [r.id, r]));
  for (const r of rows) {
    if (r.members) for (const m of r.members) { const rid = m.res; if (rid) addRes(rid, m.hours, m.cost != null ? m.cost : m.hours * ((res.get(rid) || {}).perHour || 0)); } else addRes(r.code, r.hours, r.cost);
    const o = byAct.get(r.act) || { hours: 0, cost: 0 }; o.hours += r.hours; o.cost += r.cost; byAct.set(r.act, o);
    hours += r.hours; cost += r.cost;
  }
  return { byRes, byAct, hours, cost };
}

// ------------------------------------------------------------------------------------------------------------ writers
const wasFresh = (p) => !!srcOf(p) && p.spiderFp !== undefined && p.spiderFp === spiderFingerprint(p) && p.spiderFpR === spiderResourceFingerprint(p);
/** after a source edit: the day grid mirrors it (importer rules) and, when the project was in step before, it stays in step */
function finish(before, after, fresh) {
  if (fresh) { after.spiderFp = spiderFingerprint(after); after.spiderFpR = spiderResourceFingerprint(after); }
  return after;
}
const mirrorReq = (src, actId, resIds) => {
  const sum = {};
  for (const r of src.assigns || []) if (str(r.OperCode) === actId) { const n = num(r.Number) || num(r.NumPlan); if (n > 0) sum[str(r.ResCode)] = (sum[str(r.ResCode)] || 0) + n; }
  const out = {};
  for (const [rid, n] of Object.entries(sum)) if (resIds.has(rid)) out[rid] = Math.max(1, Math.round(n));
  return out;
};
const withActivity = (project, actId, fn) => ({ ...project, activities: project.activities.map(a => (a.id === actId ? fn(a) : a)) });
const setReq = (a, rid, n) => { const req = { ...(a.req || {}) }; if (n > 0) req[rid] = n; else delete req[rid]; return syncActivityAsgFromReq({ ...a, req }, rid, n); };

const EXT_FIELDS = ['prod', 'numberMin', 'team', 'typeKey', 'unit'];
const SRC_FIELDS = { load: 'Load', loadMin: 'LoadMin', numberMin: 'NumberMin' }; // L-11: Number min is the Spider column too (the leveller reads it from the source row), kept in the F11 ext as well
const valid = (patch) => {
  if (patch.number !== undefined && !(Number.isFinite(patch.number) && patch.number >= 0)) return 'number';
  if (patch.load !== undefined && !(Number.isFinite(patch.load) && patch.load > 0 && patch.load <= 100)) return 'load';
  if (patch.loadMin !== undefined && patch.loadMin !== null && !(Number.isFinite(patch.loadMin) && patch.loadMin > 0 && patch.loadMin <= 100)) return 'loadMin';
  if (patch.prod !== undefined && patch.prod !== null && !(Number.isFinite(patch.prod) && patch.prod > 0)) return 'prod';
  if (patch.numberMin !== undefined && patch.numberMin !== null && !(Number.isFinite(patch.numberMin) && patch.numberMin >= 0)) return 'numberMin';
  return null;
};

/**
 * Change one assignment. patch: { number, load, loadMin, variable, prod, numberMin, team, typeKey, unit } (null clears an optional value).
 * -> { project } or { error: 'number' | 'load' | 'fraction' | 'crew-number' | 'unknown' ... }.
 * Number 0 removes the assignment. A project without a Spider source holds whole units only (error 'fraction' for 2.5).
 */
export function setAssignment(project, key, patch) {
  const { act, kind, code } = parseKey(key);
  const a = project.activities.find(x => x.id === act);
  if (!a) return { error: 'unknown' };
  const bad = valid(patch); if (bad) return { error: bad };
  const src = srcOf(project), fresh = wasFresh(project);
  let next = project;
  const ext = {};
  for (const f of EXT_FIELDS) if (patch[f] !== undefined) ext[f] = patch[f];
  if (kind === 'c') {
    if (patch.number !== undefined || patch.load !== undefined || patch.loadMin !== undefined) return { error: 'crew-number' };
    if (patch.variable !== undefined && src) {
      const s = clone(src); for (const r of s.assignsResourcesMults || []) if (str(r.OperCode) === act && str(r.Code) === code) r.Variable = patch.variable ? 'Yes' : 'No';
      next = finish(project, { ...project, spiderSource: s }, fresh);
    }
  } else if (src) {
    const s = clone(src), rows = (s.assigns || []).filter(r => str(r.OperCode) === act && str(r.ResCode) === code);
    if (!rows.length && patch.number === undefined) return { error: 'unknown' };
    let acts = project.activities;
    if (patch.number !== undefined) {
      if (patch.number === 0) s.assigns = (s.assigns || []).filter(r => !(str(r.OperCode) === act && str(r.ResCode) === code));
      else if (rows.length) { rows[0].Number = String(round6(patch.number)); rows[0].NumPlan = rows[0].Number; s.assigns = s.assigns.filter(r => !(str(r.OperCode) === act && str(r.ResCode) === code) || r === rows[0]); }
      else (s.assigns = s.assigns || []).push({ OperCode: act, ResCode: code, Number: String(round6(patch.number)), NumPlan: String(round6(patch.number)), Load: '100' });
    }
    const row = (s.assigns || []).find(r => str(r.OperCode) === act && str(r.ResCode) === code);
    if (row) {
      for (const [f, col] of Object.entries(SRC_FIELDS)) if (patch[f] !== undefined) { if (patch[f] === null) delete row[col]; else row[col] = String(round6(patch[f])); }
      if (patch.variable !== undefined) row.Variable = patch.variable ? 'Yes' : 'No';
    }
    const ids = new Set(project.resources.map(r => r.id)), req = mirrorReq(s, act, ids);
    next = finish(project, { ...project, spiderSource: s, activities: acts.map(x => (x.id === act ? { ...x, req } : x)) }, fresh);
  } else {
    if (patch.number !== undefined) {
      if (!Number.isInteger(patch.number)) return { error: 'fraction' };
      next = withActivity(project, act, x => setReq(x, code, patch.number));
    }
    for (const f of ['load', 'loadMin', 'variable']) if (patch[f] !== undefined) ext[f] = patch[f];
  }
  if (Object.keys(ext).length) {
    const x11 = clone(extOf(next, 'F11') || { v: 1 }), asg = x11.asg || (x11.asg = {});
    const e = { ...(asg[key] || {}) };
    for (const [f, v] of Object.entries(ext)) { if (v === null || v === '' || v === undefined) delete e[f]; else e[f] = v; }
    if (patch.number === 0) delete asg[key]; else if (Object.keys(e).length) asg[key] = e; else delete asg[key];
    next = withExt(next, 'F11', x11);
  } else if (patch.number === 0 && extOf(next, 'F11') && extOf(next, 'F11').asg && extOf(next, 'F11').asg[key]) {
    const x11 = clone(extOf(next, 'F11')); delete x11.asg[key]; next = withExt(next, 'F11', x11);
  }
  return { project: next };
}

/** add an assignment (activity x resource, number units, load 100 %) */
export function addAssignment(project, act, rid, number = 1) {
  if (!project.resources.some(r => r.id === rid)) return { error: 'unknown' };
  if (!project.activities.some(a => a.id === act)) return { error: 'unknown' };
  const exists = readAssignments(project).rows.some(r => r.key === keyOf(act, 'r', rid));
  if (exists) return { error: 'exists' };
  return setAssignment(project, keyOf(act, 'r', rid), { number });
}
/** 268: the same resource on a group of activities (the ones that do not have it yet) in one step. -> { project, added, skipped } */
export function addAssignmentToGroup(project, acts, rid, number = 1) {
  if (!project.resources.some(r => r.id === rid)) return { error: 'unknown' };
  let p = project, added = 0, skipped = 0;
  for (const act of acts) { const r = addAssignment(p, act, rid, number); if (r.error) skipped++; else { p = r.project; added++; } }
  return added ? { project: p, added, skipped } : { error: 'exists' };
}
export const removeAssignment = (project, key) => setAssignment(project, key, { number: 0 });

/** the activity's working hours (calculate duration): the Spider DurPlan keeps the exact hours, the day grid the rounded days (min 1) */
export function setActivityHours(project, act, hours) {
  const a = project.activities.find(x => x.id === act);
  if (!a || !(hours > 0)) return { error: 'hours' };
  const src = srcOf(project), fresh = wasFresh(project), cal = a.cal || project.defaultCal, hpd = hoursPerDay(project, cal);
  const dur = Math.max(1, Math.round(hours / hpd));
  if (src) {
    const s = clone(src), row = (s.activities || []).find(r => str(r.Code) === act);
    if (!row) return { error: 'unknown' };
    row.DPH = 'Duration'; row.DurPlan = String(round6(hours)); row.DurPlanD = String(round6(hours / hpd));
    return { project: finish(project, { ...project, spiderSource: s, activities: project.activities.map(x => (x.id === act ? { ...x, dur } : x)) }, fresh), dur, rounded: dur * hpd !== hours };
  }
  return { project: withActivity(project, act, x => ({ ...x, dur })), dur, rounded: dur * hpd !== hours };
}

/** activity volume (m3, m2 ...) for the calculators. The imported volume (Spider VolPlan) stays the one the volume lags read; this one is the planner's input. */
export function setVolume(project, act, vol, unit) {
  if (!project.activities.some(a => a.id === act)) return { error: 'unknown' };
  const x11 = clone(extOf(project, 'F11') || { v: 1 }), v = x11.vol || (x11.vol = {});
  if (vol == null || vol === '') delete v[act]; else if (!(Number(vol) >= 0)) return { error: 'vol' }; else v[act] = { vol: Number(vol), unit: str(unit) };
  return { project: withExt(project, 'F11', x11) };
}
/** volume of an activity: the planner's (ext.F11.vol) or the imported one (Spider VolPlan), { vol, unit, imported } or null */
export function volumeOf(project, act) {
  const e = ((extOf(project, 'F11') || {}).vol || {})[act];
  if (e && e.vol != null) return { vol: e.vol, unit: e.unit || '', imported: false };
  const a = project.activities.find(x => x.id === act);
  const v = a && a.spider && a.spider.volPlan;
  const src = srcOf(project), row = src && (src.activities || []).find(r => str(r.Code) === act);
  const vp = row && num(row.VolPlan, null) != null && row.VolPlan !== '' ? num(row.VolPlan) : v;
  return vp > 0 && a && a.spider && a.spider.dph !== 'Milestone' ? { vol: vp, unit: (a.spider && a.spider.unit) || '', imported: true } : null;
}

/** assignment type key = activity type + '_' + resource type, upper case ("ZEM_EX"); the activity type is a.atype / a.type of the day grid when it is a short code */
export function suggestTypeKey(project, act, rid) {
  const a = project.activities.find(x => x.id === act), r = readResources(project).find(x => x.id === rid);
  const at = a && (a.atype || (typeof a.type === 'string' && /^[A-Za-z0-9]{1,6}$/.test(a.type) ? a.type : ''));
  const rt = r && (r.pool || (r.typeSet ? { labour: 'LB', nonlabour: 'EQ', material: 'MT' }[r.type] : ''));
  return at && rt ? (String(at) + '_' + rt).toUpperCase() : '';
}
/** norms (type key -> productivity) and the assignments whose key has none */
export function norms(project) { return ((extOf(project, 'F11') || {}).norms || []).map(n => ({ key: str(n.key), prod: num(n.prod), unit: str(n.unit) })); }
export function setNorms(project, list) {
  const clean = list.filter(n => str(n.key).trim() && num(n.prod) > 0).map(n => ({ key: str(n.key).trim().toUpperCase(), prod: num(n.prod), unit: str(n.unit) }));
  const x11 = clone(extOf(project, 'F11') || { v: 1 }); x11.norms = clean;
  return withExt(project, 'F11', x11);
}
export function normReport(project, rows) {
  const ns = norms(project), matched = [], missing = [];
  for (const r of rows) { if (!r.typeKey) continue; const n = ns.find(x => x.key === r.typeKey); (n ? matched : missing).push({ row: r, norm: n || null }); }
  return { matched, missing, keys: ns };
}

/**
 * Spider import round trip (SP-06-23): per assignment the file's workload (WorkLoadPlan) against hours = duration x number x load, per activity the
 * file's exact hours against the day grid's whole days. -> { rows: [{ act, key, hours, workloadFile, delta, ok }], acts: [{ act, durH, durWd, spiderWd, rounded }], ok }
 */
export function roundTrip(project, assignments, tol = 0.005) {
  const src = srcOf(project); if (!src) return null;
  const rows = assignments.rows.filter(r => r.workloadFile != null).map(r => ({ act: r.act, key: r.key, code: r.code, hours: r.hours, workloadFile: r.workloadFile, delta: r.delta, ok: Math.abs(r.delta) <= tol }));
  const acts = [];
  for (const a of project.activities) {
    const row = (src.activities || []).find(r => str(r.Code) === a.id);
    if (!row || row.DurPlan === undefined || row.DurPlan === '') continue;
    const h = num(row.DurPlan), hpd = hoursPerDay(project, a.cal || project.defaultCal);
    acts.push({ act: a.id, durH: h, durWd: a.dur, spiderWd: h / hpd, rounded: Math.abs(a.dur - h / hpd) > 1e-9 });
  }
  return { rows, acts, ok: rows.every(r => r.ok) };
}
