// C5 (docs/roadmap/skedy-principal-planner.md): Skedy explores scenarios the ALICE / PlanLab way. A planner names a what-if
// ("Add a second heavy lift vessel", "Concrete crew works overtime", "Saturate all resources"), presses Find Solutions and gets a
// CLOUD of solutions per scenario on time (calendar days) vs cost, then compares solutions. Pure, deterministic (seeded), browser-safe.
//
// API (stable; the Development folder UI draws the scatter from it):
//   planWhatIfs(project, pack?)            -> [{ id, name, describe, levers }]  what a principal planner would try on this project
//   whatIfFromText(project, text)          -> { levers, name, describe } or { levers: null, reason }   one sentence, rules (no model)
//   findSolutions(project, levers, { seed = 1, n = 24, budget = 150 })
//                                          -> [{ finish (working days), calendarDays, cost, order, holds }]  n distinct schedules; every
//                                             order replays identically through airl(solutionProject(project, levers, sol), sol.order)
//   exploreScenarios(project, whatIfs, opts) -> { base, scenarios: [{ id, name, describe, solutions, best, range: { days, cost } }] }
//   compareSolutions(a, b)                 -> { days, calendarDays, cost }   b against a (negative = sooner / cheaper)
//   solutionProject(project, levers, sol) -> the project one solution was scored on (what-if + its held-back starts)
//   applyLevers(project, levers)           -> { project, warnings }   the what-if project the solutions were scored on
//
// levers = alice whatIf levers { caps: { resId: n }, materials, rates, saturate, locked: [resId] } plus
//   workforceLimit: N        at most N labour crews working at once (exploreDeep.js pool); every crew resource capped at N too
//   overtime: { factor, res? } durations x factor (ceil, min 1) on the activities using res (all work when res is absent), at
//                              OT_PREMIUM x the cost of that work. factor = workdays / (workdays + 1) on a 5 or 6 day calendar (a
//                              Saturday or Sunday is worked); a 7-day calendar has no day to add, so no overtime what-if is offered
//   where the pack's calendar is already 7 days the factor is not offered (the marine spread works 24/7).
//
// Cost: a project that carries its own rates (a resource rate or dayCost) is scored as the ALICE what-if is (direct + engine costs).
// A project with none gets the synthetic table below, applied the same way to every scenario so the comparison is fair.
import { airl, makeOrder, computeCosts, createOptimizer, mulberry32, solveCPM } from '../../engine/engine.js';
import { whatIf } from '../../analysis/alice/whatIf.js';
import { saturateCaps } from '../../analysis/saturateLock.js';
import { costReport } from '../../analysis/alice/costReport.js';
import { LAB, MAX_CREW, NOMINAL, GANG_RATE_DAY, addGangs, withCrews, crewHist, peakCrews } from './exploreDeep.js';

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

export const hasOwnRates = (p) => (p.dayCost || 0) > 0 || p.resources.some(r => (r.rate || 0) > 0);
const workdaysOf = (p) => { const c = p.calendars[p.defaultCal]; let n = 0; for (let t = 0; t < 7; t++) n += c.isWork[t] ? 1 : 0; return n; };
export const otFactor = (p) => { const w = workdaysOf(p); return w >= 7 ? null : w / (w + 1); };

/** the project's labour-gang day rate when it has its own rates: the mean of its crew rates, else the synthetic gang rate. */
export const HOURS = 8; // working hours per day: the editor shows $ per crew-hour
export const gangRate = (p) => (hasOwnRates(p) ? ownGangRate(p) : GANG_RATE_DAY);
const ownGangRate = (p) => { const rs = p.resources.filter(r => (r.rate || 0) > 0 && kindOf(r) === 'crew').map(r => r.rate); return rs.length ? r2(rs.reduce((a, b) => a + b, 0) / rs.length) : GANG_RATE_DAY; };

/**
 * the what-if project: alice levers (caps, materials, rates, saturate) + workforceLimit (crews working at once, and every crew resource
 * capped) + overtime + resRate ({ resId: rate per day }) + lead ({ materialName: days a task needing it cannot start before }) + the
 * labour-gang pool of crew allocation (exploreDeep.js).
 */
export function applyLevers(project, levers = {}) {
  const { overtime, workforceLimit, resRate, lead, saturate, locked, ...alice } = levers;
  const own = hasOwnRates(project);
  const held = Array.isArray(locked) && locked.length > 0;
  const w = whatIf(project, saturate && !held ? { ...alice, saturate: true } : alice); // no locks: whatIf's own saturate, so that path stays as it is
  let p = w.project, warnings = [...w.warnings];
  if (saturate && held) {
    const sat = saturateCaps(p.resources, p.activities, locked);
    warnings.push(...sat.warnings);
    if (!sat.noop) p = { ...p, resources: p.resources.map(r => (sat.caps[r.id] != null && sat.caps[r.id] !== r.cap ? { ...r, cap: sat.caps[r.id] } : r)) };
  }
  const N = workforceLimit != null ? Math.floor(+workforceLimit) : null;
  if (workforceLimit != null) {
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
  const rate = {};
  for (const [id, v] of Object.entries(resRate || {})) {
    if (id !== LAB && !p.resources.some(r => r.id === id)) warnings.push(`no resource ${id}`);
    else if (!(+v >= 0)) warnings.push(`${id}: rate ${v} is not a number of 0 or more`);
    else rate[id] = +v;
  }
  if (own) p = { ...p, resources: p.resources.map(r => (rate[r.id] != null ? { ...r, rate: rate[r.id] } : r)) };
  for (const [name, days] of Object.entries(lead || {})) { // a material that arrives late: its tasks cannot start before
    const d = Math.floor(+days), hit = p.activities.filter(a => ((a.alice && a.alice.materials) || []).some(m => m.name === name && m.action === 'Requires'));
    if (!(d >= 0) || !hit.length) { warnings.push(`no task needs material ${name}`); continue; }
    p = { ...p, activities: p.activities.map(a => (hit.includes(a) ? { ...a, cstr: { type: 'SNET', day: Math.max(d, (a.cstr && a.cstr.day) || 0) } } : a)) };
  }
  const asset = new Set(p.resources.filter(r => /^(hlv|vessel)$/.test(kindOf(r))).map(r => r.id));
  p = addGangs(p, { bound: (id) => asset.has(id), limit: N >= 1 ? N : null, rate: own ? (rate[LAB] ?? ownGangRate(project)) : 0 });
  p.explore = { ...p.explore, own, ...(own ? {} : { rate }) };
  return { project: p, warnings };
}

/** cost of one levelled result: the project's own rates when it has them, else the synthetic table. */
function costOf(p, res) {
  if (p.explore.own) return r2(costReport(p, res).total.direct + computeCosts(p, res).total);
  const ot = p.explore.ot || {}, rates = p.explore.rate || {}, cal = p.calendars[p.defaultCal];
  let c = SYNTHETIC.overheadDay * res.makespanWd;
  for (const r of p.resources) {
    const k = kindOf(r), rate = rates[r.id] ?? (r.id === LAB ? GANG_RATE_DAY : SYNTHETIC[k]), u = res.usage[r.id] || [];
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

/** crew counts and held-back starts of one solution laid on the what-if project. */
const shape = (p, sol) => {
  const q = withCrews(p, sol && sol.crews), h = (sol && sol.holds) || {};
  return Object.keys(h).length ? { ...q, activities: q.activities.map(a => (h[a.id] != null ? { ...a, cstr: { type: 'SNET', day: h[a.id] } } : a)) } : q;
};

/** the what-if project with a solution's crews and held-back starts (start-no-earlier-than day per activity) set; replay: airl(solutionProject(...), sol.order). */
export const solutionProject = (project, levers, sol) => shape(applyLevers(project, levers).project, sol);

/** the plan Apply saves: the solution's crew durations and dates on the project, without the explorer's labour-crew pool, its state or the doubled
 *  horizon. Where the pool held an activity back, a start-no-earlier-than on its solution start keeps the date (the pool itself is not a
 *  resource of the project). */
export function savedPlan(project, levers, sol) {
  const q = solutionProject(project, levers, sol), want = airl(q, sol.order);
  if (!want.ok) throw new Error('the solution does not replay');
  const { explore, ...p } = q;
  const plain = { ...p, horizon: Math.max(project.horizon || 0, want.makespan), resources: p.resources.filter(r => r.id !== LAB),
    activities: p.activities.map(a => { if (!a.req || a.req[LAB] == null) return a; const { [LAB]: _, ...req } = a.req; return { ...a, req }; }) };
  const cpm = solveCPM(plain), hard = (a) => a.cstr && a.cstr.type && a.cstr.type !== 'SNET';
  return { ...plain, activities: plain.activities.map(a => (want.S[a.id] > cpm.ES[a.id] && !hard(a) ? { ...a, cstr: { type: 'SNET', day: want.S[a.id] } } : a)) };
}

const RULES = ['LST', 'LFT', 'SLK', 'ES', 'MTS'];
/**
 * Solutions of the what-if project, one at a time as they are found (the UI draws them as they come). Each gives every activity a crew
 * count (1..MAX_CREW gangs, within the workforce limit) and a sequence: a priority rule or a seeded optimizer run on THAT crew plan,
 * every other one also holding back some activities. Distinct by (calendar days, cost). Anchors first: the nominal plan under every rule,
 * the optimizer's best, all crews at the minimum, all at the maximum; then seeded random crew biases from lean to heavy.
 */
export function* solutionStream(project, levers = {}, { seed = 1, budget = 150 } = {}) {
  const { project: p } = applyLevers(project, levers);
  if (!solveCPM(p).ok) return;
  const rnd = mulberry32(seed), cids = p.explore.crewIds || [], cap = Math.min(MAX_CREW, p.explore.gangCap || 1), nom = Math.min(NOMINAL, cap), seen = new Set();
  const iters = Math.max(10, Math.min(budget, 40));
  const make = (crews, how, amp = 0) => { try { return build(crews, how, amp); } catch { return null; } }; // an optimizer that finds no plan inside the horizon is no solution
  const build = (crews, how, amp) => {
    const q0 = withCrews(p, crews), cq = solveCPM(q0);
    if (!cq.ok) return null;
    let order;
    if (how === 'opt') { const opt = createOptimizer(q0, { objective: 'time', seed, iters }); for (let i = 0; i < iters && i < (opt.total ?? iters); i++) opt.step(); order = opt.best.order; }
    else order = makeOrder(q0, how, seed, cq);
    let holds = {}, q = q0;
    if (amp) {
      const f = airl(q0, order), a = amp * cq.makespan;
      if (f.ok) { for (const x of q0.activities) if (x.dur > 0 && rnd() < 0.3) holds[x.id] = Math.floor(f.S[x.id] + rnd() * a); q = shape(p, { crews, holds }); }
    }
    const res = airl(q, order);
    if (!res.ok) return null;
    const cost = costOf(q, res), key = res.makespan + '|' + cost;
    if (seen.has(key)) return null;
    seen.add(key);
    return { finish: res.makespanWd, calendarDays: res.makespan, cost, order: res.order || order, holds, crews, peak: peakCrews(res) };
  };
  const all = (k) => Object.fromEntries(cids.map(id => [id, k]));
  for (const [c, how] of [...RULES.map(r => [{}, r]), [{}, 'opt'], [all(1), 'LST'], [all(cap), 'LST']]) { const s = make(c, how); if (s) yield s; }
  for (let i = 0; i < 600; i++) {
    const bias = 1 + (cap - 1) * rnd(), crews = {};
    for (const id of cids) { const k = Math.max(1, Math.min(cap, Math.round(bias + (rnd() - 0.5) * 2.4))); if (k !== nom) crews[id] = k; }
    const s = make(crews, i % 7 === 6 ? 'opt' : RULES[i % RULES.length], i % 2 ? [0.02, 0.05, 0.1, 0.2][i % 4] : 0);
    if (s) yield s;
  }
}

/**
 * n distinct solutions of the what-if project (default 24).
 * -> [{ finish (working days), calendarDays, cost, order, holds: { actId: SNET day }, crews: { actId: gangs }, peak (gangs at once) }]
 */
export function findSolutions(project, levers = {}, { seed = 1, n = 24, budget = 150 } = {}) {
  const out = [];
  for (const s of solutionStream(project, levers, { seed, budget })) { out.push(s); if (out.length >= n) break; }
  return out;
}

/** one solution replayed: start day per activity, peak gangs and a crew histogram over `span` days (for Compare Solutions). */
export function solutionDetail(project, levers, sol, buckets = 12, span) {
  const res = airl(solutionProject(project, levers, sol), sol.order);
  return { S: res.S, makespan: res.makespan, peak: peakCrews(res), hist: crewHist(res, buckets, span ?? res.makespan) };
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
const lcName = (s) => String(s).replace(/\b[A-Za-z][a-z]*\b/g, w => w.toLowerCase()); // in a what-if name, acronyms such as HLV keep their capitals
/** the what-ifs for this project; pack (an INDUSTRY_PACKS entry) only sharpens the resource kinds. */
export function planWhatIfs(project, pack = null) {
  const total = (id) => project.activities.reduce((s, a) => s + ((a.req || {})[id] || 0) * a.dur, 0);
  const used = project.resources.filter(r => total(r.id) > 0).sort((a, b) => total(b.id) - total(a.id)).slice(0, 4);
  const list = [];
  // a lever is offered only when it gives the planner a new choice: the time-cost front (solutions no other beats on both days and cost) of a
  // small anchor cloud (nominal crews under every rule, optimizer best, all crews min / max) moves; points inside the cloud can shift and still
  // leave the base's best plan the best
  const front = (sols) => sols.filter(s => !sols.some(o => o.calendarDays <= s.calendarDays && o.cost <= s.cost && (o.calendarDays < s.calendarDays || o.cost < s.cost)))
    .map(s => s.calendarDays + '/' + s.cost).sort().join(',');
  const plan = (lv) => { const q = applyLevers(project, lv).project;
    return { res: airl(q, makeOrder(q, 'LST')), sig: front(findSolutions(project, lv, { n: 8, budget: 20 })) }; };
  const base = plan({}), binds = (lv) => plan(lv).sig !== base.sig;
  for (const r of used) {
    const k = kindOf(r, pack), name = r.name || r.id;
    if (!binds({ caps: { [r.id]: r.cap + 1 } })) continue;
    list.push({ id: `plus-${r.id}`, name: r.cap === 1 ? `Second ${lcName(name)}` : `${name} ${r.cap} to ${r.cap + 1}`,
      describe: `${name} available ${r.cap} -> ${r.cap + 1}${HIRE.has(k) ? ' (extra unit on hire only while it works)' : ''}`, levers: { caps: { [r.id]: r.cap + 1 } } });
  }
  const f = otFactor(project), crew = used.find(r => kindOf(r, pack) === 'crew');
  if (f) list.push({ id: 'overtime', name: crew ? `${crew.name} works overtime` : 'Work Saturdays',
    describe: `durations x ${r2(f)} (a ${workdaysOf(project) + 1}-day week) at ${OT_PREMIUM}x cost` + (crew ? `, on ${crew.name} work only` : ', on all work'), levers: { overtime: { factor: f, res: crew ? crew.id : undefined } } });
  const peak = base.res.ok ? peakCrews(base.res) : 0;
  for (const [id, share] of [['workforce', 0.6], ['workforce-tight', 0.35]]) { // a limit below the nominal plan's peak: crews queue, the plan stretches
    const lim = Math.max(2, Math.round(peak * share));
    if (peak >= 4 && !list.some(w => w.levers.workforceLimit === lim) && binds({ workforceLimit: lim })) list.push({ id, name: `Workforce limit ${lim}`, describe: `no more than ${lim} crews working at once (the nominal plan peaks at ${peak})`, levers: { workforceLimit: lim } });
  }
  if (peak >= 1) list.push({ id: 'crew-rate', name: 'Crew rate +25%', describe: `labour crews cost 25% more per crew-hour (${r2(gangRate(project) / HOURS)} -> ${r2(gangRate(project) * 1.25 / HOURS)})`, levers: { resRate: { [LAB]: r2(gangRate(project) * 1.25) } } });
  if (binds({ saturate: true })) list.push({ id: 'saturate', name: 'Saturate all resources', describe: 'every resource has as many units as every activity could ever ask for: nothing waits', levers: { saturate: true } });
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
    return n === key || initials(r.name || r.id) === key.replace(/ /g, '') || nm.join('') === initials(phrase.replace(/b(a|an|the|second|third|another|extra|additional|one more)b/gi, '')) || nm.join('') === key.replace(/ /g, '')
      || (ph.length && ph.every(w => nm.includes(w))) || (nm.filter(w => !STOP.has(w)).length && nm.filter(w => !STOP.has(w)).every(w => ph.includes(w))); }) || null;
}
/** a resource, or the labour-crew pool for "crews" / "labour" / "gang". */
const crewOrRes = (project, phrase) => (/^\s*(?:the\s+)?(?:labou?r(?:\s+crews?)?|crews?|gangs?)\s*$/i.test(phrase) ? { id: LAB, name: 'Labour crew' } : findRes(project, phrase));
const refuse = (reason) => ({ levers: null, reason });

export function whatIfFromText(project, text) {
  const t = String(text || '').trim();
  if (!t) return refuse('empty sentence');
  if (/^saturate\b|saturate (all )?resources?/i.test(t)) return { levers: { saturate: true }, name: 'Saturate all resources', describe: 'nothing waits for a resource' };
  let m = t.match(/workforce limit(?: of| to| at)?\s*(\d+)/i);
  if (m) return +m[1] >= 1 ? { levers: { workforceLimit: +m[1] }, name: `Workforce limit ${m[1]}`, describe: `no more than ${m[1]} crews working at once` } : refuse("a workforce limit is 1 crew or more");
  m = t.match(/(?:rate|price|cost)\s+(?:of|for)\s+(.+?)\s*(?:to|at|is|=)?\s*\$?(\d+(?:\.\d+)?)\s*(?:\/|per)?\s*(?:crew[- ]?)?(?:hr|hour)?\s*$/i);
  if (m) {
    const r = crewOrRes(project, m[1]);
    if (!r) return refuse(`no resource called "${m[1].trim()}" in this schedule`);
    return { levers: { resRate: { [r.id]: r2(+m[2] * HOURS) } }, name: `${r.name || r.id} rate ${m[2]}`, describe: `${r.name || r.id} costs ${m[2]} per crew-hour` };
  }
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
