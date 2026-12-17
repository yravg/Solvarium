// F10 Calculation report: what stopped or worried a calculation and what changed against the run before. Pure (no React, no app):
// the window and the calculation commands (calcCommands.js) call it with the project and the plan on screen.
//
//   checkAborts(project)                 -> { rules, aborts }   the abort catalogue (Spider's rules); an abort means NO schedule is produced
//   checkWarnings(project, plan, ctx)    -> { rules, warnings } warnings still produce a schedule (overloads, quantity above capacity ...)
//   snapshotRun(project, plan, o)        -> the numbers a run is compared on (finish, duration, cost, critical, overloaded res-days)
//   runDelta(prev, cur)                  -> { finishWd, cost, critical, overResDays } (null fields when a side has no value)
//   resolvedKeys(prevRun, curRun)        -> warning / abort keys of the run before that are gone now
//   createRunLog(storage, key)           -> per-project list of runs (newest last), kept in a { get, set } store (api.prefs)
//
// Every rule has a state: 'fail' (found), 'pass' (checked, nothing found) or 'na' (not evaluated, with the reason: SchedMate's data model has
// no such field). Items carry the activity ids so every row can jump to the Gantt; the window turns { rule, vals } into text (i18n).
import { findLoops } from '../../analysis/quality/integrity.js';
import { computeCosts } from '../../engine/engine.js';
import { parseSpiderJSON, spiderVariableLoad } from '../../io/spider.js';
import { varLoadMode } from './varLoad.js';
import { readSkills, whereUsed } from './crews.js';
import { readSpiderResourceModel } from '../../analysis/parity/spiderRsc.js';
import { dphOf, volumeOf, workloadOf } from './activityTypes.js';

export const ABORT_RULES = ['negDuration', 'negVolume', 'negProductivity', 'prodNoProductivity', 'hammockNoFinish', 'teamCalendar', 'skillNoProductivity', 'linkCycle', 'prevVersionMissing', 'portfolioNoPortfolio'];
export const WARNING_RULES = ['overload', 'overAssigned', 'constraintViolation', 'negativeFloat', 'variableLoad', 'spiderNote', 'materialOverrun', 'workloadOver'];

const num = (v) => { if (v === undefined || v === null || v === '') return null; const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
const srcOf = (project) => {
  if (!project || !project.spiderSource) return null;
  try { return parseSpiderJSON(project.spiderSource); } catch { return null; }
};
const rule = (id, state, items = [], reason = null) => ({ id, state: state === 'check' ? (items.length ? 'fail' : 'pass') : state, items, reason });

/** The abort catalogue on the day-grid project and, when it carries one, its Spider source. */
export function checkAborts(project, ctx = {}) {
  const src = srcOf(project), rules = [];
  const acts = (project && project.activities) || [];
  const seen = new Set();
  // negative duration: the day grid, and the Spider DurPlan (hours) the minute engine reads
  const negDur = [];
  // the Spider value (hours, what the minute engine reads) first; the day grid for the rest
  if (src) for (const a of src.activities || []) { const d = num(a.DurPlan); const c = String(a.Code); if (d != null && d < 0) { seen.add(c); negDur.push({ ids: [c], vals: { id: c, name: String(a.Name || ''), dur: d, unit: 'h' } }); } }
  for (const a of acts) if (typeof a.dur === 'number' && a.dur < 0 && !seen.has(a.id)) negDur.push({ ids: [a.id], vals: { id: a.id, name: a.name || '', dur: a.dur, unit: 'wd' } });
  rules.push(rule('negDuration', 'check', negDur));
  // negative volume / quantity: resource quantity of an assignment (req units), the Spider VolPlan
  const negVol = [];
  for (const a of acts) for (const [r, u] of Object.entries(a.req || {})) if (u < 0) negVol.push({ ids: [a.id], vals: { id: a.id, name: a.name || '', what: r, value: u } });
  if (src) for (const a of src.activities || []) { const v = num(a.VolPlan); if (v != null && v < 0) negVol.push({ ids: [String(a.Code)], vals: { id: String(a.Code), name: String(a.Name || ''), what: 'VolPlan', value: v } }); }
  rules.push(rule('negVolume', 'check', negVol));
  // negative productivity / workload: Spider assignment Number, Load, WorkLoadPlan (the day grid has no productivity)
  if (src) {
    const neg = [];
    for (const r of src.assigns || []) for (const f of ['Number', 'Load', 'WorkLoadPlan']) { const v = num(r[f]); if (v != null && v < 0) neg.push({ ids: [String(r.OperCode)], vals: { id: String(r.OperCode), what: String(r.ResCode) + '.' + f, value: v } }); }
    rules.push(rule('negProductivity', 'check', neg));
    // a productivity activity derives its duration from volume / productivity: no volume, or no assignment to take the productivity from, cannot be calculated.
    // A complete one keeps its actual dates and DurFact (io/spider.js spiderProgress) and Spider stores only VolFact for it: nothing to derive (review F114).
    const assigned = new Set([...(src.assigns || []), ...(src.assignsResourcesMults || [])].map(r => String(r.OperCode)));
    const done = new Set(acts.filter(a => a.status === 'Complete').map(a => String(a.id)));
    const prod = [];
    for (const a of src.activities || []) {
      if (String(a.DPH) !== 'Productivity' || done.has(String(a.Code))) continue;
      const v = num(a.VolPlan), c = String(a.Code);
      if (!(v > 0) || !assigned.has(c)) prod.push({ ids: [c], vals: { id: c, name: String(a.Name || ''), why: !(v > 0) ? 'volume' : 'assignment' } });
    }
    rules.push(rule('prodNoProductivity', 'check', prod));
    // a hammock takes its finish from finish-side predecessors (FF, SF); with none it has no finish condition
    const finSide = new Set((src.links || []).filter(l => /^(Finish-Finish|Start-Finish)$/.test(String(l.TypeSF))).map(l => String(l.SuccCode)));
    const ham = (src.activities || []).filter(a => String(a.DPH) === 'Hammock' && !finSide.has(String(a.Code))).map(a => ({ ids: [String(a.Code)], vals: { id: String(a.Code), name: String(a.Name || '') } }));
    rules.push(rule('hammockNoFinish', 'check', ham));
    rules.push(rule('teamCalendar', 'check', teamCalendarItems(src)));
  } else {
    const why = 'no Spider source: the day grid has no productivity, hammock or team calendars';
    for (const id of ['negProductivity', 'prodNoProductivity', 'hammockNoFinish', 'teamCalendar']) rules.push(rule(id, 'na', [], why));
  }
  // a skill of productivity type (F51) whose members carry no productivity cannot derive a duration (Spider PRD 6.1). ASSUMED: "no productivity" = no member has one, and only a skill some activity uses can abort (an unused one derives no duration, and its item would select nothing).
  const noProd = readSkills(project).filter(k => k.type === 'productivity' && !k.members.some(m => m.prod > 0))
    .map(k => ({ ids: [...new Set(whereUsed(project, 'skill', k.code).map(u => u.act))], k: k.code + ':', vals: { skill: k.code, name: k.name } })).filter(it => it.ids.length);
  rules.push(rule('skillNoProductivity', 'check', noProd));
  const loops = acts.length ? findLoops(project) : [];
  rules.push(rule('linkCycle', 'check', loops.map(l => ({ ids: l.slice(), vals: { path: [...l, l[0]].join(' → '), n: l.length } }))));
  rules.push(ctx.method === 'previous'
    ? rule('prevVersionMissing', 'check', ctx.previousVersion ? [] : [{ ids: [], vals: {} }])
    : rule('prevVersionMissing', 'na', [], 'only for the Previous version levelling method'));
  // the portfolio flag of the project properties (F23, project.ext.F23.portfolio): a member of a portfolio that names none
  const pf = project && project.ext && project.ext.F23 && project.ext.F23.portfolio;
  rules.push(rule('portfolioNoPortfolio', 'check', pf && pf.member && !String(pf.name || '').trim() ? [{ ids: [], vals: {} }] : []));
  const aborts = rules.flatMap(r => r.items.map(it => ({ rule: r.id, ...it, key: r.id + ':' + (it.k || '') + it.ids.join(',') })));
  return { rules, aborts };
}

// activities whose own calendar and the calendars of their resources never work at the same time (Spider aborts; the minute CPM falls back to the
// activity calendar alone and warns). Weekly working hours per calendar code from the weeks table: an intersection with no common working day is empty.
function teamCalendarItems(src) {
  const weekOf = new Map((src.weeks || []).map(w => [String(w.Code), w]));
  const calWeek = new Map((src.calendars || []).map(c => [String(c.Code), weekOf.get(String(c.WeekCode)) || c]));
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const workDays = (code) => { const w = calWeek.get(code); if (!w) return null; return DAYS.filter(d => num(w[d]) > 0); };
  const dayRows = new Map();
  for (const r of src.days || []) { const k = String(r.WeekCode) + '|' + r.DayNumber; (dayRows.get(k) || dayRows.set(k, []).get(k)).push([hm(r.Start), hm(r.Fin)]); }
  const shifts = (code, d) => { const c = (src.calendars || []).find(x => String(x.Code) === code); const w = c ? String(c.WeekCode) : code; return dayRows.get(w + '|' + (d + 2 > 7 ? 1 : d + 2)) || null; };
  const resCal = new Map((src.resources || []).map(r => [String(r.Code), r.Calen ? String(r.Calen) : null]));
  const byAct = new Map();
  for (const r of src.assigns || []) { const c = resCal.get(String(r.ResCode)); if (c) (byAct.get(String(r.OperCode)) || byAct.set(String(r.OperCode), new Set()).get(String(r.OperCode))).add(c); }
  const projCal = String(((src.obsCont || [])[0] || {}).Calen || '');
  const out = [];
  for (const a of src.activities || []) {
    const rc = byAct.get(String(a.Code)); if (!rc || !rc.size) continue;
    const codes = [...new Set([String(a.Calen || projCal), ...rc])].filter(Boolean);
    if (codes.length < 2 || codes.some(c => !calWeek.has(c))) continue;
    let common = false;
    for (let d = 0; d < 7 && !common; d++) {
      if (!codes.every(c => (workDays(c) || []).includes(DAYS[d]))) continue;
      // same working day: the shifts of that day must overlap too (when the file has intra-day rows)
      let acc = null;
      for (const c of codes) { const s = shifts(c, d); if (!s) { acc = acc || [[0, 1440]]; continue; } acc = acc ? overlap(acc, s) : s; }
      if (!acc || acc.length) common = true;
    }
    if (!common) out.push({ ids: [String(a.Code)], vals: { id: String(a.Code), name: String(a.Name || ''), calendars: codes.join(' AND ') } });
  }
  return out;
}
const hm = (s) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? +m[1] * 60 + +m[2] : 0; };
function overlap(a, b) {
  const out = [];
  for (const [s1, e1] of a) for (const [s2, e2] of b) { const s = Math.max(s1, s2), e = Math.min(e1, e2); if (e > s) out.push([s, e]); }
  return out;
}

/** Resource overloads of a day-grid shaped plan ({ usage, makespan }): per resource the days over capacity, the peak and the first / last such day.
 *  capOf(resource, day) is the Number of that day (a Spider availability period raises or lowers it); capOf(resource) the highest Number; none = the base cap. */
export function overloadRows(project, plan, capOf = null) {
  const out = [];
  if (!plan || !plan.usage) return out;
  for (const r of project.resources || []) {
    const u = plan.usage[r.id]; if (!u) continue;
    const capAt = (t) => (capOf ? capOf(r, t) : r.cap);
    let days = 0, peak = 0, from = -1, to = -1, sum = 0;
    for (let t = 0; t <= (plan.makespan || 0) && t < u.length; t++) {
      const cap = capAt(t);
      if (u[t] > cap + 1e-9) { days++; sum += u[t] - cap; peak = Math.max(peak, u[t]); if (from < 0) from = t; to = t; }
    }
    if (days) out.push({ res: r.id, name: r.name || r.id, cap: capAt(from), peak: Math.round(peak * 100) / 100, days, excess: Math.round(sum * 100) / 100, from, to });
  }
  return out;
}

/** Warnings of the plan on screen. ctx: { cpm (the CPM the screens show: TF, violations), spider (spiderAnalysis or null), levelled (bool), capOf, limits (F18 limits in engine shape), startMs (activity id -> start in ms) } */
export function checkWarnings(project, plan, ctx = {}) {
  const rules = [];
  const ov = overloadRows(project, plan, ctx.capOf);
  rules.push(rule('overload', 'check', ov.map(o => ({ ids: idsUsing(project, o.res, plan, o.from, o.to), res: o.res, vals: o }))));
  const cap = new Map((project.resources || []).map(r => [r.id, ctx.capOf ? ctx.capOf(r) : r.cap]));
  const over = [];
  for (const a of project.activities || []) for (const [r, u] of Object.entries(a.req || {})) if (cap.has(r) && u > cap.get(r)) over.push({ ids: [a.id], vals: { id: a.id, name: a.name || '', res: r, need: u, cap: cap.get(r) } });
  // review F110: a crew's make-up lives only in the Spider model (its members are fixed demands there, not day-grid req); a member wanted above its Number is booked anyway, so say so
  const src = srcOf(project);
  if (src) {
    const m = readSpiderResourceModel(src), nameOf = new Map((project.activities || []).map(a => [String(a.id), a.name || '']));
    for (const [code, d] of m.demands) for (const x of d.fixed) {
      const r = m.resources.get(x.res);
      if (r && x.units > r.capacity + 1e-9 && !over.some(o => o.vals.id === code && o.vals.res === x.res)) over.push({ ids: [code], vals: { id: code, name: nameOf.get(code) || '', res: x.res, need: x.units, cap: r.capacity } });
    }
  }
  rules.push(rule('overAssigned', 'check', over));
  const viol = (ctx.cpm && ctx.cpm.violations) || [];
  rules.push(rule('constraintViolation', 'check', viol.map(v => ({ ids: [v.id], vals: { id: v.id, type: v.type, msg: v.msg || '' } }))));
  const tf = (ctx.cpm && ctx.cpm.TF) || {};
  const neg = (project.activities || []).filter(a => tf[a.id] != null && tf[a.id] < 0);
  rules.push(rule('negativeFloat', 'check', neg.length ? [{ ids: neg.map(a => a.id), vals: { n: neg.length, worst: Math.min(...neg.map(a => tf[a.id])) } }] : []));
  if (project.spiderSource) {
    const vl = spiderVariableLoad(project.spiderSource, varLoadMode(project));
    rules.push(rule('variableLoad', 'check', vl.items.filter(it => !it.covered).map(it => ({ ids: [it.activity], vals: it }))));
    const notes = (ctx.spider && ctx.spider.ok ? ctx.spider.warnings : []) || [];
    rules.push(rule('spiderNote', 'check', notes.map(w => ({ ids: [], vals: { text: w } }))));
  } else {
    rules.push(rule('variableLoad', 'na', [], 'no Spider source'));
    rules.push(rule('spiderNote', 'na', [], 'no Spider source'));
  }
  rules.push(rule('materialOverrun', 'check', limitOverruns(ctx.limits, ctx.startMs)));
  // SCH-008: a Duration activity with a volume whose entered productivity cannot deliver it in the set duration (workload above 100 %); the schedule is still produced
  const wlOver = [];
  for (const a of project.activities || []) {
    if (dphOf(a) !== 'Duration') continue;
    const w = workloadOf(project, a);
    if (w && w.over) wlOver.push({ ids: [a.id], vals: { id: a.id, name: a.name || '', workload: Math.round(w.workload * 100) / 100, vol: volumeOf(a).rem, hours: w.hours } });
  }
  rules.push(rule('workloadOver', 'check', wlOver));
  const warnings = rules.flatMap(r => r.items.map(it => ({ rule: r.id, ...it, key: r.id + ':' + (it.res || '') + it.ids.slice(0, 6).join(',') + (it.vals && it.vals.text ? it.vals.text : '') })));
  return { rules, warnings };
}
/**
 * Material / cost overruns: the F18 limits (limitUse.js limitsForEngine shape: { id, use: { activity: amount }, cumulative, periods: [{ from, to, cap }] } in ms) against the plan on screen.
 * The whole amount of an activity is drawn at its start (the same rule as the Spider leveller); startOf(id) is that start in ms (null = not scheduled). A draw equal to the cap is fine.
 */
export function limitOverruns(limits, startOf) {
  const out = [], day = (ms) => new Date(ms).toISOString().slice(0, 10);
  if (!startOf) return out;
  for (const L of limits || []) {
    const draws = Object.entries(L.use || {}).filter(([, a]) => a > 0).map(([id, a]) => ({ id, a, s: startOf(id) })).filter(d => d.s != null);
    for (const p of L.periods || []) {
      const hit = draws.filter(d => (L.cumulative ? d.s < p.to : d.s >= p.from && d.s < p.to));
      const used = hit.reduce((q, d) => q + d.a, 0);
      if (used > p.cap + 1e-9) out.push({ ids: hit.map(d => d.id), res: L.id + '@' + p.from, vals: { limit: L.id, used: Math.round(used * 100) / 100, cap: p.cap, from: day(p.from), to: day(p.to) } });
    }
  }
  return out;
}
function idsUsing(project, res, plan, from, to) {
  return (project.activities || []).filter(a => (a.req || {})[res] > 0 && plan.S[a.id] != null && plan.S[a.id] <= to && plan.F[a.id] > from).map(a => a.id);
}

/** The numbers two runs are compared on. plan = day-grid shaped result; o: { kind, critical (Set|array), finishMs, finishText, ms, engine, options, status } */
export function snapshotRun(project, plan, o = {}) {
  const ok = !!(plan && plan.ok !== false && plan.S);
  let cost = null;
  if (ok && plan.usage && plan.makespanWd != null && project.calendars && project.calendars[project.defaultCal]) {
    try { const c = computeCosts(project, plan); cost = Math.round(c.total * 100) / 100; } catch { cost = null; }
  }
  const crit = o.critical ? (o.critical instanceof Set ? o.critical.size : o.critical.length) : null;
  const ov = ok ? overloadRows(project, plan, o.capOf) : [];
  return {
    at: o.at != null ? o.at : Date.now(), kind: o.kind || 'cpm', status: o.status || (ok ? 'ok' : 'aborted'), engine: o.engine || '', options: o.options || null, ms: o.ms == null ? null : Math.round(o.ms * 10) / 10,
    finishWd: ok ? (o.finishWd != null ? o.finishWd : plan.makespanWd ?? plan.makespan) : null, finishDay: ok ? plan.makespan : null, finishText: o.finishText || null,
    cost, critical: crit, overResDays: ok ? ov.reduce((s, x) => s + x.days, 0) : null,
    aborts: (o.aborts || []).map(x => x.key), warnings: (o.warnings || []).map(x => x.key), seed: o.seed ?? null,
    items: [...(o.aborts || []), ...(o.warnings || [])].slice(0, 40).map(x => ({ key: x.key, rule: x.rule, vals: x.vals || {} })), // what a later run can name as resolved
  };
}

const diff = (a, b) => (a == null || b == null ? null : Math.round((b - a) * 100) / 100);
export function runDelta(prev, cur) {
  if (!prev || !cur) return null;
  return { finishWd: diff(prev.finishWd, cur.finishWd), cost: diff(prev.cost, cur.cost), critical: diff(prev.critical, cur.critical), overResDays: diff(prev.overResDays, cur.overResDays) };
}
export function resolvedKeys(prev, cur) {
  if (!prev || !cur) return [];
  const now = new Set([...(cur.aborts || []), ...(cur.warnings || [])]);
  return [...(prev.aborts || []), ...(prev.warnings || [])].filter(k => !now.has(k));
}
/** the resolved items with their rule and values (for text), from the run before */
export function resolvedItems(prev, cur) {
  const keys = new Set(resolvedKeys(prev, cur));
  return ((prev && prev.items) || []).filter(it => keys.has(it.key));
}

const demoRunLogs = new Map();
/** Runs of one project, newest last, at most `max`, kept in store.get / store.set (api.prefs('F10')). */
export function createRunLog(store, key, max = 20) {
  const k = 'runs:' + key;
  const demo = typeof window !== 'undefined' && !!window.__SOLV_DEMO__;
  const read = () => { const v = demo ? (demoRunLogs.get(k) || []) : store.get(k, []); return Array.isArray(v) ? v : []; };
  const write = (list) => (demo ? demoRunLogs.set(k, list) : store.set(k, list));
  return {
    list: read,
    push(run) { const cur = read(); const list = [...cur, { ...run, n: (cur.slice(-1)[0] || { n: 0 }).n + 1 }].slice(-max); write(list); return list[list.length - 1]; },
    last: () => read().slice(-1)[0] || null,
    lastGood: () => read().filter(r => r.status === 'ok').slice(-1)[0] || null,
    clear: () => write([]),
  };
}
