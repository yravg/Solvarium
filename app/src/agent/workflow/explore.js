// C5 (docs/roadmap/skedy-principal-planner.md): Skedy explores scenarios the ALICE / PlanLab way. A planner names a what-if
// ("Add a second heavy lift vessel", "Concrete crew works overtime", "Saturate all resources"), presses Find Solutions and gets a
// CLOUD of solutions per scenario on time (calendar days) vs cost, then compares solutions. Pure, deterministic (seeded), browser-safe.
//
// API (stable; the Development folder UI draws the scatter from it):
//   planWhatIfs(project, pack?)            -> [{ id, name, describe, levers }]  what a principal planner would try on this project
//   whatIfFromText(project, text)          -> { levers, name, describe } or { levers: null, reason }   one sentence, rules (no model)
//   findSolutions(project, levers, { seed = 1, n = 20, budget = 150 })
//                                          -> [{ finish (working days), calendarDays, cost, order, holds }]  n distinct schedules; every
//                                             order replays identically through airl(solutionProject(project, levers, sol), sol.order)
//   exploreScenarios(project, whatIfs, opts) -> { base, scenarios: [{ id, name, describe, solutions, best, range: { days, cost } }] }
//   compareSolutions(a, b)                 -> { days, calendarDays, cost }   b against a (negative = sooner / cheaper)
//   solutionProject(project, levers, sol) -> the project one solution was scored on (what-if + its held-back starts)
//   applyLevers(project, levers)           -> { project, warnings }   the what-if project the solutions were scored on
//
// levers = alice whatIf levers { caps: { resId: n }, materials, rates, saturate } plus
//   workforceLimit: N        every crew resource capped at N (shortcut: per crew, not a total of people)
//   overtime: { factor, res? } durations x factor (ceil, min 1) on the activities using res (all work when res is absent), at
//                              OT_PREMIUM x the cost of that work. factor = workdays / (workdays + 1) on a 5 or 6 day calendar (a
//                              Saturday or Sunday is worked); a 7-day calendar has no day to add, so no overtime what-if is offered
//   where the pack's calendar is already 7 days the factor is not offered (the marine spread works 24/7).
//
// Cost: a project that carries its own rates (a resource rate or dayCost) is scored as the ALICE what-if is (direct + engine costs).
// A project with none gets the synthetic table below, applied the same way to every scenario so the comparison is fair.
import { airl, makeOrder, computeCosts, createOptimizer, mulberry32, solveCPM } from '../../engine/engine.js';
import { whatIf } from '../../analysis/alice/whatIf.js';
import { costReport } from '../../analysis/alice/costReport.js';

// shortcut: synthetic day rates by kind (currency units / day), not real prices; replace with the project's own rates when it has them.
export const SYNTHETIC = { hlv: 150000, vessel: 60000, crane: 2500, equipment: 1500, crew: 1200, labourDay: 1500, overheadDay: 5000 };
export const OT_PREMIUM = 1.5;
const HIRE = new Set(['hlv', 'vessel', 'crane', 'equipment']); // on hire from first to last use: peak units x working days held
const r2 = (x) => Math.round(x * 100) / 100;

/** 'hlv' | 'vessel' | 'crane' | 'equipment' | 'crew' of a resource (its pack kind when the pack lists it, else its name). */
export function kindOf(r, pack) {
  const pr = pack && (pack.resources || []).find(x => x.name.toLowerCase() === String(r.name || r.id).toLowerCase());
  const name = String(r.name || r.id);
  if (/heavy lift|\bhlv\b/i.test(name)) return 'hlv';
  if (/vessel|barge|\bdsv\b|\btug\b|\bship\b|\brig\b/i.test(name)) return 'vessel';
  if (/crane/i.test(name)) return 'crane';
  if (/crew|gang|team|labou?r|worker/i.test(name) || (pr && pr.kind === 'labour')) return 'crew';
  return 'equipment';
}

const hasOwnRates = (p) => (p.dayCost || 0) > 0 || p.resources.some(r => (r.rate || 0) > 0);
const workdaysOf = (p) => { const c = p.calendars[p.defaultCal]; let n = 0; for (let t = 0; t < 7; t++) n += c.isWork[t] ? 1 : 0; return n; };
const otFactor = (p) => { const w = workdaysOf(p); return w >= 7 ? null : w / (w + 1); };

/** the what-if project: alice levers (caps, materials, rates, saturate) + workforceLimit + overtime. */
export function applyLevers(project, levers = {}) {
  const { overtime, workforceLimit, ...alice } = levers;
  const w = whatIf(project, alice);
  let p = w.project, warnings = [...w.warnings];
  if (workforceLimit != null) {
    const N = Math.floor(+workforceLimit);
    if (!(N >= 1)) warnings.push(`workforce limit ${workforceLimit} is not a whole count of 1 or more`);
    else p = { ...p, resources: p.resources.map(r => (kindOf(r) === 'crew' ? { ...r, cap: Math.max(N, ...p.activities.map(a => (a.req || {})[r.id] || 0)) } : r)) }; // never below the largest single demand
  }
  if (overtime) {
    const f = overtime.factor ?? otFactor(project);
    if (!f) warnings.push('this calendar already works every day: no overtime day to add');
    else {
      const ot = {};
      p = { ...p, activities: p.activities.map(a => {
        const hit = a.dur > 0 && (!overtime.res || (a.req || {})[overtime.res]);
        if (!hit) return a;
        ot[a.id] = true;
        return { ...a, dur: Math.max(1, Math.ceil(a.dur * f)) };
      }), explore: { ot } };
    }
  }
  return { project: p, warnings };
}

/** cost of one levelled result: the project's own rates when it has them, else the synthetic table. */
function costOf(p, res) {
  if (hasOwnRates(p)) return r2(costReport(p, res).total.direct + computeCosts(p, res).total);
  const ot = (p.explore && p.explore.ot) || {}, cal = p.calendars[p.defaultCal];
  let c = SYNTHETIC.overheadDay * res.makespanWd;
  for (const r of p.resources) {
    const k = kindOf(r), rate = SYNTHETIC[k], u = res.usage[r.id] || [];
    let busy = 0, peak = 0, first = -1, last = -1, span = 0;
    for (let t = 0; t <= res.makespan; t++) if (u[t] > 0) { busy += u[t]; peak = Math.max(peak, u[t]); if (first < 0) first = t; last = t; }
    if (first >= 0) for (let t = first; t <= last; t++) if (cal.isWork[t]) span++;
    c += rate * (HIRE.has(k) ? peak * span : busy);
  }
  for (const a of p.activities) { // general labour on activities with no resource; overtime pays the premium on every hit activity
    if (!Object.keys(a.req || {}).length) c += SYNTHETIC.labourDay * a.dur;
    if (ot[a.id]) c += (OT_PREMIUM - 1) * SYNTHETIC.labourDay * a.dur;
  }
  return r2(c);
}

const sig = (p, res) => p.activities.map(a => res.S[a.id]).join(',');

/** the what-if project with a solution's held-back starts (start-no-earlier-than day per activity) set; replay: airl(solutionProject(...), sol.order). */
export function solutionProject(project, levers, sol) {
  const { project: p } = applyLevers(project, levers);
  const h = (sol && sol.holds) || {};
  return Object.keys(h).length ? { ...p, activities: p.activities.map(a => (h[a.id] != null ? { ...a, cstr: { type: 'SNET', day: h[a.id] } } : a)) } : p;
}

/**
 * n distinct levelled schedules of the what-if project: priority rules, the optimizer's best, then seeded jitters of the LST order, every
 * other one also holding back some activities (a vessel mobilised later, a crew started later: float used for cost, or time given up).
 * -> [{ finish (working days), calendarDays, cost, order, holds: { actId: SNET day } }]
 */
export function findSolutions(project, levers = {}, { seed = 1, n = 20, budget = 150 } = {}) {
  const { project: p } = applyLevers(project, levers);
  const cpm = solveCPM(p);
  if (!cpm.ok) return [];
  const out = [], seen = new Set();
  const take = (order, holds = {}) => {
    const q = Object.keys(holds).length ? solutionProject(project, levers, { holds }) : p;
    const res = airl(q, order);
    if (!res.ok) return null;
    const s = sig(p, res);
    if (seen.has(s)) return res;
    seen.add(s);
    out.push({ finish: res.makespanWd, calendarDays: res.makespan, cost: costOf(q, res), order: res.order || order, holds });
    return res;
  };
  let first = null;
  for (const rule of ['LST', 'LFT', 'SLK', 'ES', 'MTS']) { const r = take(makeOrder(p, rule, seed, cpm)); first = first || r; }
  const opt = createOptimizer(p, { objective: 'time', seed, iters: budget });
  for (let i = 0; i < budget && i < (opt.total ?? budget); i++) opt.step();
  take(opt.best.order);
  const rnd = mulberry32(seed), amp = [0.02, 0.05, 0.1, 0.2, 0.4], ids = p.activities.map(x => x.id);
  for (let k = 0; out.length < n && k < n * 12; k++) {
    const a = amp[k % amp.length] * cpm.makespan;
    const key = Object.fromEntries(ids.map(id => [id, cpm.LS[id] + rnd() * a]));
    const holds = {};
    if (k % 2) for (const x of p.activities) if (x.dur > 0 && rnd() < 0.3) holds[x.id] = Math.floor(first.S[x.id] + rnd() * a);
    take(ids.slice().sort((x, y) => key[x] - key[y] || (x > y ? 1 : -1)), holds);
  }
  return out.slice(0, n);
}

/** earliest finish, then cheapest. */
const bestOf = (sols) => sols.reduce((b, s) => (!b || s.finish < b.finish || (s.finish === b.finish && s.cost < b.cost) ? s : b), null);
const rangeOf = (sols) => ({ days: [Math.min(...sols.map(s => s.calendarDays)), Math.max(...sols.map(s => s.calendarDays))], cost: [Math.min(...sols.map(s => s.cost)), Math.max(...sols.map(s => s.cost))] });
const cloud = (project, levers, opts) => { const solutions = findSolutions(project, levers, opts); return { solutions, best: bestOf(solutions), range: solutions.length ? rangeOf(solutions) : null }; };

/** b against a: negative = sooner / cheaper. */
export const compareSolutions = (a, b) => ({ days: b.finish - a.finish, calendarDays: b.calendarDays - a.calendarDays, cost: r2(b.cost - a.cost) });

export function exploreScenarios(project, whatIfs, opts = {}) {
  return {
    base: { id: 'base', name: 'Base plan', ...cloud(project, {}, opts) },
    scenarios: whatIfs.map(w => ({ id: w.id, name: w.name, describe: w.describe, ...cloud(project, w.levers, opts) })),
  };
}

// ---------- what a principal planner would try ----------
const lc = (s) => String(s).toLowerCase();
/** the what-ifs for this project; pack (an INDUSTRY_PACKS entry) only sharpens the resource kinds. */
export function planWhatIfs(project, pack = null) {
  const total = (id) => project.activities.reduce((s, a) => s + ((a.req || {})[id] || 0) * a.dur, 0);
  const used = project.resources.filter(r => total(r.id) > 0).sort((a, b) => total(b.id) - total(a.id)).slice(0, 4);
  const list = [];
  for (const r of used) {
    const k = kindOf(r, pack), name = r.name || r.id;
    list.push({ id: `plus-${r.id}`, name: r.cap === 1 ? `Second ${lc(name)}` : `${name} ${r.cap} to ${r.cap + 1}`,
      describe: `${name} available ${r.cap} -> ${r.cap + 1}${HIRE.has(k) ? ' (extra unit on hire only while it works)' : ''}`, levers: { caps: { [r.id]: r.cap + 1 } } });
  }
  const f = otFactor(project), crew = used.find(r => kindOf(r, pack) === 'crew');
  if (f) list.push({ id: 'overtime', name: crew ? `${crew.name} works overtime` : 'Work Saturdays',
    describe: `durations x ${r2(f)} (a ${workdaysOf(project) + 1}-day week) at ${OT_PREMIUM}x cost` + (crew ? `, on ${crew.name} work only` : ', on all work'), levers: { overtime: { factor: f, res: crew ? crew.id : undefined } } });
  list.push({ id: 'saturate', name: 'Saturate all resources', describe: 'every resource has as many units as every activity could ever ask for: nothing waits', levers: { saturate: true } });
  const cut = project.resources.find(r => r.cap > 1 && total(r.id) > 0);
  if (cut) list.push({ id: `cut-${cut.id}`, name: `${cut.name || cut.id} ${cut.cap} to ${cut.cap - 1}`, describe: `${cut.name || cut.id} available ${cut.cap} -> ${cut.cap - 1}`, levers: { caps: { [cut.id]: cut.cap - 1 } } });
  return list;
}

// ---------- one sentence -> levers (PlanLab "scenario from a single prompt"), rules only ----------
const STOP = new Set(['a', 'an', 'the', 'second', 'third', 'another', 'extra', 'additional', 'crew', 'crews', 'team', 'gang', 'vessel', 'of', 'one', 'more', 'available']);
const words = (s) => lc(s).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
const initials = (s) => words(s).map(w => w[0]).join('');
/** the resource a phrase names: whole name, initials ("hlv"), or the same significant words. */
function findRes(project, phrase) {
  const ph = words(phrase).filter(w => !STOP.has(w)), key = ph.join(' ');
  if (!key) return null;
  return project.resources.find(r => { const nm = words(r.name || r.id), n = nm.join(' ');
    return n === key || initials(r.name || r.id) === key.replace(/ /g, '') || nm.join('') === initials(phrase.replace(/(a|an|the|second|third|another|extra|additional|one more)/gi, '')) || nm.join('') === key.replace(/ /g, '')
      || (ph.length && ph.every(w => nm.includes(w))) || (nm.filter(w => !STOP.has(w)).length && nm.filter(w => !STOP.has(w)).every(w => ph.includes(w))); }) || null;
}
const refuse = (reason) => ({ levers: null, reason });

export function whatIfFromText(project, text) {
  const t = String(text || '').trim();
  if (!t) return refuse('empty sentence');
  if (/saturate (all )?resources?/i.test(t)) return { levers: { saturate: true }, name: 'Saturate all resources', describe: 'nothing waits for a resource' };
  let m = t.match(/workforce limit(?: of| to| at)?\s*(\d+)/i);
  if (m) return { levers: { workforceLimit: +m[1] }, name: `Workforce limit ${m[1]}`, describe: `every crew capped at ${m[1]}` };
  m = t.match(/(?:add|get|hire|bring in|need)\s+(?:a |an |one )?(second|third|another|extra|additional|one more)\s+(.+?)\s*$/i);
  if (m) {
    const r = findRes(project, m[2]);
    if (!r) return refuse(`no resource called "${m[2].trim()}" in this schedule`);
    const add = /third/i.test(m[1]) ? 2 : 1;
    return { levers: { caps: { [r.id]: r.cap + add } }, name: `${/third/i.test(m[1]) ? 'Third' : 'Second'} ${lc(r.name || r.id)}`, describe: `${r.name || r.id} available ${r.cap} -> ${r.cap + add}` };
  }
  m = t.match(/(.+?)\s+(?:available\s+)?(?:crews?\s+)?(?:changed\s+)?(?:from\s+)?(\d+)\s*(?:to|->|→)\s*(\d+)/i);
  if (m) {
    const r = findRes(project, m[1].replace(/^available\s+/i, ''));
    if (!r) return refuse(`no resource called "${m[1].trim()}" in this schedule`);
    if (+m[3] < 1) return refuse('a count must be 1 or more');
    return { levers: { caps: { [r.id]: +m[3] } }, name: `${r.name || r.id} ${m[2]} to ${m[3]}`, describe: `${r.name || r.id} available ${r.cap} -> ${m[3]}` };
  }
  m = t.match(/(.+?)\s+(?:works?|working)\s+overtime|overtime\s+(?:for|on)\s+(.+)/i);
  if (m) {
    const phrase = (m[1] || m[2] || '').trim(), r = findRes(project, phrase);
    const f = otFactor(project);
    if (!f) return refuse('this calendar already works every day: no overtime day to add');
    if (phrase && !r && !/^(everyone|all|the crews?|we)$/i.test(phrase)) return refuse(`no resource called "${phrase}" in this schedule`);
    return { levers: { overtime: { factor: f, res: r ? r.id : undefined } }, name: `${r ? r.name || r.id : 'All work'} overtime`, describe: `durations x ${r2(f)} at ${OT_PREMIUM}x cost` };
  }
  return refuse('not a what-if this parser knows: try "add a second <resource>", "<crew> 2 to 3", "<crew> works overtime", "saturate all resources" or "workforce limit N"');
}
