// Spider Project resource-constrained scheduling (RSC "Advance") on the minute CPM.
//
//   readSpiderResourceModel(spiderJson)          -> { resources, skills, demands, prior, alap }   what the levelling needs besides the net
//   solveSpiderRsc(net, model, opts)             -> { ok, S, F, LS, LF, TF, start, finish, delay, assigned, links, order, priority, ... }
//     assigned[i] = [{ res, units, pool? }]: what activity i books (crew members expanded, the pool member picked)
//     LS / LF: resource-constrained late dates, same instants as S / F. TF[i]: total float in working hours of activity i's
//     calendar, clamped at 0 (Spider Reserv). The unlevelled CPM on cpm.TF stays in working units.
//     a variable assignment (Variable = Yes, NumberMin / LoadMin) also carries steps [{ s, f, u }]: the units it works at once the free capacity is taken up
//   spiderVariableLoad(source)                   -> { n, items }   assignments flagged Variable = Yes; item.covered: the leveller books the range (floor, then top-up), else Number x Load
//   levelSpider(spiderJson, opts)                -> { net, model, res }                            one call from a Spider export
//   rscDrag(net, model, opts)                    -> RSC drag per activity: removal + full re-levelling (may exceed the duration)
//   bestOfDispatchVariants(net, model, opts)     -> SchedMate's explicit "Optimization (dispatch variants)": see the end of this file
//
// Net = networkFromSpider(): effective calendars (activity AND assigned-resource calendars, lunch shifts), link-calendar lags, hammocks
// that never drive, StartDir as an early-start floor. Every moment is an absolute instant, every duration a count of working units
// (minutes, or seconds with { unit: 1000 }) of the activity's effective calendar. A start rolls to the next shift, a finish stays at the
// end of its shift (WorkCalendar.startAt / finishAt), exactly as in the CPM.
//
// THE SCHEME (evidence: the owner's Spider RSC exports, HANDOFF.md 'Spider resource-constrained scheduling'):
//   * serial priority-list scheme. Repeat: among the activities whose logic predecessors are all placed, take the one with the best
//     priority key and give it the EARLIEST resource-feasible start at or after its logic start. Later (lower priority) activities
//     fill earlier holes, they never push a placed one. The 99-activity sample (resource calendars, lunch shifts) needs exactly this: a time-driven
//     (non-delay) scheme starts the earlier-ready, lower-priority activity first and misses 44 of 98.
//   * the search for the feasible start is event driven: when a resource lacks capacity inside the working time of the candidate the
//     start jumps to the finish of the earliest-finishing activity that blocks it (instant on the minute grid, never earlier), and
//     the blocking resource and activity are recorded: that is Spider's "Resource X (Code: x)" delay reason and the generated
//     finish-to-start resource dependency blocker -> activity.
//   * priority key: [ field value, -Prior, shorter duration, total float, order ]. The field is Spider's "priority field" run option,
//     ascending unless told otherwise: 'start' = Start [ALAP] (the early start of an ASAP activity, the late start of an ALAP one; the
//     default), 'alapStart', 'asapStart', 'alapFinish', 'asapFinish', or the values the file itself exported ('exportedAlapStart' /
//     'exportedAsapStart', the state of a project that was levelled before). Prior is the Spider activity priority, HIGHER FIRST, and
//     breaks ties of the field. It does NOT outrank the field by default (Prior first fails the 11-activity sample). It IS propagated to
//     predecessors as max(own, successors) (RSC30 export; priorityModel.effective:false switches it off); the tie key is then the effective Prior, then the own
//     Prior (ASSUMED: with the effective Prior alone the Bridge tail activities and the 11-activity samples p/q lose resource links).
//     Opt-in priorityModel.first = PRIOROPER Y as the Bridge probes show it: the effective Prior (max over the successors, ASSUMED) outranks the field
//     (Start / Fin of all 36 Bridge activities exact in 4 runs).
//     The field values come from the CPM of the logic network PLUS the resource dependencies the file already carries
//     (f_ResourLink = Yes): the late start of a project that was levelled before is resource-aware, and re-levelling it reproduces it.
//   * resource demand = Number x Load / 100 per assignment (a partial Load packs into whole units, a unit being one person: see fits(), RSC42); a crew (resourcesMults) expands to its members, a skill pool (kind P) takes
//     units from the first allowed member that fits the whole duration, members the activity is assigned to first. A resource flagged
//     f_UseInSched = No is not levelled (unlimited). Capacity = Number of the resource.
//   * a Hammock never drives and uses nothing: its dates come from the levelled predecessors afterwards.
//   * after placement, a backward pass gives the late dates. Late finish of an activity with no FS successor = project finish; any other
//     late finish is the earliest successor late start (FS logic plus the generated resource links), lag shifted on the link calendar,
//     with finish semantics. Late start = late finish minus the placed duration on the activity calendar. Total float = late start minus
//     early start, working hours of the activity calendar, clamped at 0. Hammocks are left unset. SS / FF / SF are not constraints of this
//     pass. Activities go latest levelled finish first and the late dates are RESOURCE-FEASIBLE (lateFeasible): a late slot that overlaps a
//     later-placed activity on a resource without spare capacity moves earlier (Spider: Bridge 13 late dates exact).
//     A drag run (o.dur) keeps the plain FS pass. Priority is not changed here.

import { parseSpiderJSON, spiderLoad, spiderVarMin, spiderVariableLoad } from '../../io/spider.js';
import { networkFromSpider } from './network.js';
import { solveTimeCpm, fitContinuous } from './timeCpm.js';
import { resourceRates, orderPoolMembers, directSkillAssigns } from './spiderPools.js';

const num = (v, d = 0) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };

// "1 grd R 100 |3 mch R 100 |1 bull P 100" (crew content) / "R bld  100 |R bl1  100" (skill pool) -> items
export function parseContentCodes(value) {
  const items = [];
  for (const raw of String(value || '').split('|')) {
    const p = raw.trim().split(/\s+/).filter(Boolean);
    if (!p.length) continue;
    if (p[0] === 'R') { // skill member "R code prior load" (prior blank: "R code  load"); a 3-token form "R code load" is the load alone
      if (p.length >= 2) { const q = raw.trim().split(' '), pr = q.length >= 4 && q[2] !== '' ? num(q[2], null) : null; items.push({ kind: 'R', code: p[1], units: 1, load: q.length >= 4 ? num(q[3], 100) : p.length >= 3 ? num(p[2], 100) : 100, ...(pr != null ? { prior: pr } : {}) }); }
      continue;
    }
    if (p.length >= 3) items.push({ kind: p[2], code: p[1], units: num(p[0], 1), load: p.length >= 4 ? num(p[3], 100) : 100 });
  }
  return items;
}

// unit-hours and working hours of a variable assignment's steps [{ s, f, u }] (they cover working time only): hours = what Spider reports as WorkLoadSum, avg = hours / span
export const stepsWork = (steps) => { let h = 0, w = 0; for (const x of steps) { h += (x.f - x.s) * x.u; w += x.f - x.s; } return { hours: h / 3600000, avg: w ? h / w : 0 }; };

export { spiderVariableLoad } from '../../io/spider.js'; // assignments with a variable load (item.covered = modelled here; the screens count the rest)

// Resources, demands (fixed + skill pools) per activity code, activity priority (Prior) and ASAP / ALAP flag.
export function readSpiderResourceModel(input) {
  const sp = parseSpiderJSON(input);
  const resources = new Map();
  for (const r of sp.resources || []) resources.set(String(r.Code), { code: String(r.Code), name: String(r.Name || r.Code), capacity: Math.max(num(r.Number, 1), 1), cal: r.Calen ? String(r.Calen) : null, use: String(r.f_UseInSched || 'Yes') !== 'No' });
  // F57 availability (source.schedmate.availability = { code: [{ s, f, cap }] }, written by workspace/logic/periods.js applyAvailability); absent = constant Number
  const av = (sp.schedmate && sp.schedmate.availability) || {};
  for (const [code, list] of Object.entries(av)) if (resources.has(code) && Array.isArray(list) && list.length) resources.get(code).avail = list;
  const skills = new Map(), rates = resourceRates(sp);
  for (const s of sp.resourcesSkills || []) {
    const allowed = orderPoolMembers(parseContentCodes(s.ContentCodes).filter(i => i.kind === 'R' && resources.has(i.code) && resources.get(i.code).use), rates); // Prior, then the cheaper one (spiderPools.js)
    skills.set(String(s.Code), { code: String(s.Code), name: String(s.Name || s.Code), allowed });
  }
  const mults = new Map();
  for (const m of sp.resourcesMults || []) mults.set(String(m.Code), parseContentCodes(m.ContentCodes));
  const multRows = {}, assignRows = {};
  for (const r of sp.assignsResourcesMults || []) (multRows[String(r.OperCode)] = multRows[String(r.OperCode)] || []).push(r);
  for (const r of sp.assigns || []) (assignRows[String(r.OperCode)] = assignRows[String(r.OperCode)] || []).push(r);
  const directSkills = directSkillAssigns(sp);
  const hamMin = new Map(); // RCS-012: hammock code -> resource -> { quantity, workload } = NumberMin / Number and LoadMin / Load of its assignment (null: blank)
  const demands = new Map(), prior = new Map(), alap = new Map(), variable = new Set(spiderVariableLoad(sp).items.map(x => x.activity));
  for (const a of sp.activities || []) {
    const code = String(a.Code);
    prior.set(code, num(a.Prior, 0));
    alap.set(code, String(a.Alap || 'ASAP').toUpperCase() === 'ALAP');
    const fixed = [], pools = [];
    const lmOf = (r) => (r.LoadMin !== undefined && r.LoadMin !== '' ? num(r.LoadMin, null) : null), isVar = (r) => String(r.Variable || '').toLowerCase() === 'yes';
    // RCS-014 (ASSUMED, no Spider evidence): with opts.useLoadMin (default off) a Variable = Yes assignment whose LoadMin is below its Load books Number x LoadMin (unitsMin) for the whole duration,
    // replacing the range (floor + top-up) of that assignment; off, the demands are the ones read here.
    // Load 0 books nothing (Spider LoadPlan 0; probes RSC09 B, RSC40 B and C, RSC41 X); a partial Load of whole units is one person per unit (ch, RSC42 export, ASSUMED)
    const addFixed = (res, units, load = 100, min = null, loadMin = null, variable = false, vmin = null) => { const r = resources.get(res); if (!r || !r.use || load <= 0) return; let u = units * load / 100; if (u <= 0) u = 1; fixed.push({ res, units: u, ...minUnits(units, load, loadMin, variable), ...(min != null && min < u ? { min } : {}), ...(vmin != null && vmin > 0 && vmin < u ? { vmin } : {}), ...(load < 100 && Number.isInteger(units) && units > 0 ? { ch: Array(units).fill(load / 100) } : {}) }); };
    const addPool = (pool, units, load = 100, loadMin = null, variable = false, vmin = null) => {
      const p = skills.get(pool); if (!p || !p.allowed.length) return;
      // members the activity is itself assigned to come first
      const preferred = (assignRows[code] || []).filter(r => p.allowed.includes(String(r.ResCode)) && r.Number !== undefined && r.Number !== '').map(r => String(r.ResCode));
      let u = units * load / 100; if (u <= 0) u = 1;
      pools.push({ pool, allowed: [...new Set([...preferred, ...p.allowed])], units: u, ...minUnits(units, load, loadMin, variable), ...(vmin != null && vmin > 0 && vmin < u ? { vmin } : {}) });
    };
    // L-11 (opts.varLoad spider / extend, ASSUMED: no Spider evidence): a crew row flagged Variable with a LoadMin below its Load works every member at LoadMin / Load of its units (the floor `vmin`);
    // a skill assigned straight to the activity with a range takes spiderVarMin. Off, vmin is never read.
    const crewRatio = (mr) => { const lo = lmOf(mr), l = mr.Load !== undefined && mr.Load !== '' ? num(mr.Load, 100) : 100; return isVar(mr) && lo != null && lo > 0 && l > 0 && lo < l ? lo / l : null; };
    for (const mr of multRows[code] || []) { const k = crewRatio(mr); for (const it of mults.get(String(mr.Code)) || []) { const vm = k ? it.units * it.load / 100 * k : null; if (it.kind === 'R') addFixed(it.code, it.units, it.load, null, null, false, vm); else if (it.kind === 'P') addPool(it.code, it.units, it.load, null, false, vm); } }
    // a skill assigned straight to the activity (assignrespool): a pool demand; the assigns rows of its members are the pick Spider stored, not a second demand (spiderPools.js)
    // a skill row of an activity whose crew holds that skill is the crew's result even when the file names no ResMultCode (the .sprj decoder does not fill it; Spider's own export always does, 1km_road.002): not a second demand
    const crewPools = new Set(); for (const mr of multRows[code] || []) for (const it of mults.get(String(mr.Code)) || []) if (it.kind === 'P') crewPools.add(it.code);
    const own = new Set();
    for (const r of directSkills.get(code) || []) { const l = spiderLoad(r); if (!skills.has(String(r.Code)) || l <= 0 || crewPools.has(String(r.Code))) continue; addPool(String(r.Code), num(r.Number, 1), l, lmOf(r), isVar(r), spiderVarMin(r, a)); for (const m of skills.get(String(r.Code)).allowed) own.add(m); }
    if (!(multRows[code] || []).length) for (const r of assignRows[code] || []) { if (r.Number === undefined || r.Number === '' || spiderLoad(r) <= 0 || own.has(String(r.ResCode))) continue; addFixed(String(r.ResCode), num(r.Number, 1), spiderLoad(r), spiderVarMin(r, a), lmOf(r), isVar(r)); } // Load 0 books nothing
    demands.set(code, { fixed, pools, variable: variable.has(code) }); // variable: an assignment with Variable = Yes; only minimizeParallel reads it
    if (String(a.DPH || '').toLowerCase() === 'hammock') {
      const ratio = (min, of) => (String(min ?? '').trim() !== '' && num(of) > 0 ? Math.min(Math.max(num(min) / num(of), 0), 1) : null);
      hamMin.set(code, new Map((assignRows[code] || []).map(r => [String(r.ResCode), { quantity: ratio(r.NumberMin, r.Number), workload: ratio(r.LoadMin, r.Load ?? 100) }])));
    }
  }
  return { resources, skills, demands, prior, alap, hamMin };
}

// units booked when opts.useLoadMin is on: Number x LoadMin / 100 for a Variable = Yes assignment whose LoadMin is below its Load (else none)
const minUnits = (units, load, loadMin, variable) => (variable && loadMin != null && loadMin > 0 && loadMin < load ? { unitsMin: units * loadMin / 100 } : {});

// working segments [a, b) of an effective calendar from instant s for n units (exported for the feasibility checker of spiderOptimize.js)
export function segmentsOf(c, s, n) {
  const out = [];
  if (n <= 0) return out;
  const U = c.unit;
  let lo = 0, hi = c.starts.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (c.starts[m] <= s) lo = m + 1; else hi = m; }
  let i = Math.max(lo - 1, 0), t = Math.max(s, c.starts[i]), rem = n;
  while (rem > 0 && i < c.starts.length) {
    if (t >= c.ends[i]) { i++; if (i < c.starts.length) t = c.starts[i]; continue; }
    const use = Math.min(Math.floor((c.ends[i] - t) / U), rem);
    if (use > 0) { out.push([t, t + use * U]); rem -= use; }
    i++; if (i < c.starts.length) t = c.starts[i];
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------------
// RCS-012 hammock minimum quantity / workload under levelling. A hammock never drives (the levelling above leaves it out); this is run on a finished result
// (res.S / F / assigned / pieces) and only reports what the hammock would take from each resource over its span, so it works for every variant of the run.
// Spider documents the control ("hammock minimum", PRD 6.5: House A, minimum 0 against minimum = quantity changed the cost) and the fields NumberMin
// ("Quantity [Minimal]") and LoadMin ("Workload [Minimal]"), not the arithmetic. ASSUMED:
//   * in table order a hammock takes, per assignment, what is asked (Number x Load / 100), at most what the other activities (and the hammocks before it) leave free over
//     its whole span, constant over the span (a variable share over time is not modelled), and never below its minimum;
//   * minimum: 'zero' = 0; 'quantity' = asked x NumberMin / Number; 'workload' = asked x LoadMin / Load; a blank NumberMin / LoadMin (or a crew row) = the whole asked quantity.
//   * what the minimum forces above the free capacity is `over`: reported and shown as an overload, never an activity that moves.
// -> null (mode not one of the three) | [{ code, S, F, hours, use: [{ res, want, free, min, units, over }] }]   free: capacity left over the span (>= 0)
// ASG-003 overlap rule: the calendar an activity works on once the calendars of its used teams (res.teamCal[i], F51) join its own: the key of net.cals, null when they never work together.
export const teamCalKey = (net, i, codes) => (codes || []).reduce((k, c) => k && net.calWith(k, c), net.tasks[i].cal);
export const calOfRun = (net, res, i) => net.cals[teamCalKey(net, i, res.teamCal && res.teamCal[i])];
// ASG-003 teams, the two rules the leveller and the Optimization verifier (spiderOptimize.js) share:
//  teamDemandsOf: the members of the teams used (priority order, maxTeams kept) replace the demands of the activity; a team books from its start lag to the finish.
//  teamWeights: the share rule of F51 teamModel (crews.js): the percentage on every team (manual rule), else rate / total rate, rate = member units x productivity.
//   ASSUMED: productivity 1 when none (F51 reports no-prod), and a team whose lag reaches the finish works no hours, so it takes no volume (the duration is fixed here, F51 derives it from the volume).
export function teamDemandsOf(teams, model, code) {
  const d = teams && teams[code]; if (!d || !d.teams || !d.teams.length) return null;
  const ordered = d.teams.map((x, k) => [x, k]).sort((a, b) => (b[0].priority || 0) - (a[0].priority || 0) || a[1] - b[1]).map(x => x[0]).slice(0, d.maxTeams > 0 ? d.maxTeams : undefined);
  const fixed = [];
  for (const tm of ordered) for (const m of tm.members || []) { const r = model.resources.get(m.res); if (!r || !r.use) continue; fixed.push({ res: m.res, units: m.units > 0 ? m.units : 1, lag: tm.lag > 0 ? tm.lag : 0, team: tm.id }); }
  return { fixed, ordered, volume: d.volume };
}
export function teamWeights(ordered, dd) {
  const man = ordered.every(x => x.share >= 0) && ordered.some(x => x.share > 0);
  return ordered.map(x => { const win = Math.max(dd - (x.lag > 0 ? x.lag : 0), 0); return win > 0 ? (man ? x.share : (x.members || []).reduce((q, m) => q + (m.units > 0 ? m.units : 1) * (m.prod > 0 ? m.prod : 1), 0)) : 0; });
}
export const HAMMOCK_MODES = ['zero', 'quantity', 'workload'];
export function hammockBooking(net, model, res, mode) {
  if (!HAMMOCK_MODES.includes(mode) || !res || !res.ok) return null;
  const { tasks, cals } = net, Uh = 3600000 / net.unit, occ = new Map();
  const put = (rc, segs, u) => { if (!occ.has(rc)) occ.set(rc, []); occ.get(rc).push({ segs, u }); };
  tasks.forEach((t, i) => {
    const booked = res.assigned && res.assigned[i]; if (t.type === 'hammock' || res.S[i] == null || !booked || !booked.length) return;
    const c = calOfRun(net, res, i), dd = Math.max(0, res.options && res.options.dur && i in res.options.dur ? res.options.dur[i] : t.dur);
    const segs = res.pieces && res.pieces[i] ? res.pieces[i] : segmentsOf(c, c.startAt(c.idx(res.S[i])), dd);
    for (const b of booked) put(b.res, segs, b.units);
  });
  const freeOver = (segs, list, r) => { // the least capacity left over the working segments of the span
    let free = Infinity;
    for (const [a, b] of segs) {
      const pts = new Set([a, b]);
      for (const e of list) for (const [x, y] of e.segs) if (x < b && y > a) { pts.add(Math.max(a, x)); pts.add(Math.min(b, y)); }
      if (r.avail) for (const p of r.avail) { if (p.s > a && p.s < b) pts.add(p.s); if (p.f > a && p.f < b) pts.add(p.f); }
      const P = [...pts].sort((x, y) => x - y);
      for (let k = 0; k + 1 < P.length; k++) {
        const l = P[k]; let cap = r.capacity; if (r.avail) for (const p of r.avail) if (p.s <= l && l < p.f) cap = p.cap;
        free = Math.min(free, cap - list.reduce((s, e) => s + (e.segs.some(([x, y]) => x <= l && y >= P[k + 1]) ? e.u : 0), 0));
      }
    }
    return free === Infinity ? r.capacity : Math.max(0, free);
  };
  const out = [];
  tasks.forEach((t, i) => {
    if (t.type !== 'hammock' || res.S[i] == null || res.F[i] == null) return;
    const c = cals[t.cal], ps = res.pieces && res.pieces[i], dem = model.demands.get(t.code); // a satellite books the working pieces of its main (ACT-005)
    const n = ps ? ps.reduce((q, [a, b]) => q + (b - a) / c.unit, 0) : Math.max(0, c.idx(res.F[i]) - c.idx(res.S[i])), segs = ps || segmentsOf(c, res.S[i], n);
    const use = ((dem && dem.fixed) || []).map(a => {
      const r = model.resources.get(a.res), ratio = mode === 'zero' ? 0 : (((model.hamMin && model.hamMin.get(t.code) || new Map()).get(a.res) || {})[mode] ?? 1);
      const free = freeOver(segs, occ.get(a.res) || [], r), min = a.units * ratio, units = Math.min(a.units, Math.max(min, free));
      if (units > 0) put(a.res, segs, units);
      return { res: a.res, want: a.units, free, min, units, over: Math.max(0, units - free) };
    });
    out.push({ code: t.code, S: res.S[i], F: res.F[i], hours: n / Uh, use });
  });
  return out;
}

// first moment the demand does not fit inside the candidate's working segments: { next, blocker } = finish of the earliest-finishing
// occupant active there. An occupant works on its own working segments (o.segs), or on its whole span ([s, f), the 'span' variant).
// av (optional, F57 availability): [{ s, f, cap }] sorted instants, the Number of the resource inside [s, f) is cap. Inside such a stretch a
// demand above cap that no occupant explains jumps to the stretch end (blocker null); without av the code below is the original.
// opts.loadProfile (RCS-014): the working segments of an activity cut into the steps of its load profile [{ dur, pct }] (working units; the last step runs on)
function stepsOf(segs, U, prof) {
  const out = prof.map(p => ({ segs: [], pct: p.pct }));
  let k = 0, rem = prof[0].dur * U;
  for (let [a, b] of segs) while (a < b) {
    const last = k === prof.length - 1, take = last ? b - a : Math.min(b - a, rem);
    out[k].segs.push([a, a + take]); a += take; rem -= take;
    if (!last && rem <= 0) { k++; rem = prof[k].dur * U; }
  }
  return out.filter(x => x.segs.length).map(x => partOf(x.segs, x.pct));
}

const partOf = (segs, pct = 100) => ({ segs, pct, s: segs[0][0], f: segs[segs.length - 1][1] });

// the Number of a resource at instant t: the F57 availability period covering it, else the base Number (what firstConflict levels against)
export const capacityAt = (r, t) => { let c = r.capacity; if (r.avail) for (const p of r.avail) if (p.s <= t && t < p.f) c = p.cap; return c; };
// F69 work interruption stages: the working pieces of a rigid pattern starting at working index w. dd includes the lags (Spider: the duration counts them), the work
// is dd minus the lags split by the stage volumes (the last stage takes the rounding rest); a lag is dd-calendar working time in which nothing works.
// gaps = the planned pauses between two stages ({ from, to, by: [], planned: true }); calendar breaks inside a stage are not pauses.
function stageSegs(c, w, dd, stg) {
  const work = dd - stg.reduce((q, x) => q + x.lag, 0), segs = [], gaps = [];
  let pos = w, left = work;
  stg.forEach((x, k) => {
    const len = k === stg.length - 1 ? left : Math.round(work * x.pct / 100);
    left -= len;
    const ss = len > 0 ? segmentsOf(c, c.startAt(pos), len) : [];
    if (ss.length && segs.length && k && stg[k - 1].lag > 0) gaps.push({ from: segs[segs.length - 1][1], to: ss[0][0], by: [], planned: true });
    for (const s of ss) { const p = segs[segs.length - 1]; if (p && p[1] === s[0]) p[1] = s[1]; else segs.push([s[0], s[1]]); }
    pos += len + x.lag;
  });
  return { segs, gaps };
}
// Does `items` (+ the request) fit into a resource of `cap` units? Whole units: the sum decides. With a partial Load (RSC42 export, ASSUMED) a unit is one person:
// an assignment of Number units at Load % takes Number persons at that share each, and a person cannot be split over two assignments beyond 100 %
// (three 60 % assignments on 2 units: only two run together although 1.8 <= 2). First-fit decreasing of the shares into the unit bins.
const fits = (items, req, reqCh, cap) => {
  if (items.reduce((s, o) => s + o.u, 0) + req > cap + 1e-9) return false;
  if (!reqCh && !items.some(o => o.ch)) return true;
  const shares = [];
  const add = (u, ch) => { if (ch) { shares.push(...ch); return; } for (let k = 1; k <= u + 1e-9; k++) shares.push(1); const r = u - Math.floor(u + 1e-9); if (r > 1e-9) shares.push(r); };
  for (const o of items) add(o.u, o.ch);
  add(req, reqCh);
  const bins = Array.from({ length: Math.floor(cap + 1e-9) }, () => 1); if (cap - bins.length > 1e-9) bins.push(cap - bins.length);
  for (const sh of shares.sort((a, b) => b - a)) { const k = bins.findIndex(b => b >= sh - 1e-9); if (k < 0) return false; bins[k] -= sh; }
  return true;
};
// review F112: the members a skill demand of `units` books. Number N on a skill is N units spread over distinct members in pool order, each up to
// its own Number, when the pool holds that many; a one-unit demand or a pool smaller than the demand keeps the single-member booking (it runs
// over capacity like a fixed demand). fits(rc, u) -> null or a conflict { next }. -> { picks: [{ res, units }] } or { blk }.
// shortcut: a member takes min(left, its Number) or nothing (no partial take of a half-busy member); upgrade if a probe shows Spider splitting finer.
export function poolPicks(units, allowed, capOf, fits) {
  const total = allowed.reduce((s, rc) => s + capOf(rc), 0);
  let best = null;
  if (units <= 1 + 1e-9 || total < units - 1e-9) {
    for (const rc of allowed) { const cf = fits(rc, units); if (!cf) return { picks: [{ res: rc, units }] }; if (!best || cf.next < best.next) best = cf; }
    return { blk: best };
  }
  let left = units; const picks = [];
  for (const rc of allowed) {
    if (left <= 1e-9) break;
    const take = Math.min(left, capOf(rc)), cf = fits(rc, take);
    if (!cf) { picks.push({ res: rc, units: take }); left -= take; } else if (!best || cf.next < best.next) best = cf;
  }
  return left > 1e-9 ? { blk: best } : { picks };
}

function firstConflict(segs, occ, req, cap, spanOcc, av = null, reqCh = null) {
  const live = (o, l, r) => (spanOcc ? o.s < r && o.f > l : o.segs.some(([x, y]) => x < r && y > l));
  const capOf = (l) => { let c = cap, end = null; if (av) for (const p of av) if (p.s <= l && l < p.f) { c = p.cap; end = p.f; } return { c, end }; };
  for (const [a, b] of segs) {
    const ov = occ.filter(o => o.s < b && o.f > a);
    if (!ov.length && !av) continue;
    const pts = new Set([a, b]);
    for (const o of ov) { if (spanOcc) { pts.add(Math.max(a, o.s)); pts.add(Math.min(b, o.f)); } else for (const [x, y] of o.segs) { if (x < b && y > a) { pts.add(Math.max(a, x)); pts.add(Math.min(b, y)); } } }
    if (av) for (const p of av) { if (p.s > a && p.s < b) pts.add(p.s); if (p.f > a && p.f < b) pts.add(p.f); }
    const P = [...pts].sort((x, y) => x - y);
    for (let k = 0; k + 1 < P.length; k++) {
      const l = P[k], r = P[k + 1]; if (l >= r) continue;
      const act = ov.filter(o => live(o, l, r)), cp = capOf(l);
      if (cp.end != null && req > cp.c + 1e-9) return { next: cp.end, blocker: null, at: l };
      if (!act.length) continue;
      if (!fits(act, req, reqCh, cp.c)) { let bl = act[0]; for (const o of act) if (o.f < bl.f) bl = o; return { next: bl.f, blocker: bl.code, at: l }; }
    }
  }
  return null;
}

/** A limit period ending here or later never ends (a stock with no further delivery, funding with no further tranche): waiting cannot help, so the start stays and warns. */
export const LIMIT_OPEN = 8.64e15;
// 'durPlan' = the planned duration (RSC32 export: PRIOR = DurPlan, ORDERASC Y shortest first, N longest first); a parity field, not offered in the app (LEVEL_FIELDS)
export const PRIORITY_FIELDS = ['start', 'alapStart', 'asapStart', 'alapFinish', 'asapFinish', 'exportedAlapStart', 'exportedAsapStart', 'durPlan'];

// opts: { field = 'start', direction = 'asc', teams = { activityCode: { volume, maxTeams, teams: [{ id, lag, priority, calendar, share, members: [{ res, units, prod }] }] } } (ASG-003), loadProfile = { activityCode: [{ dur, pct }] } (RCS-014, fixed demands), previous = { starts: { code: instant }, dur: { code: units } } (RCS-009, see previousVersionOf in spiderLevel.js), priorityModel = { effective, relative: {code: n}, phase: {code: n} } (RCS-002), resourceDependencies = true, dur = { taskIndex: units } (what-if, drag),
//         occupancy = 'work' | 'span', priorityValues = [signed field values] (fixed priorities, e.g. kept from a base run),
//         resourceLinks = [{ from, to }] (task indexes; replaces the resource dependencies of the file),
//         limits = [{ id, use: { code: amount }, cumulative?, strict?, periods: [{ from, to, cap }] }] (RCS-015 funding / material limits inside the leveller; assumptions: test-spider-rsc.mjs 6i; a negative amount of a cumulative limit is supply made by the activity, credited at its FINISH to later starts: ASSUMED, test-spider-matfund.mjs) }
export function solveSpiderRsc(net, model, opts = {}) {
  const o = { field: 'start', direction: 'asc', resourceDependencies: true, occupancy: 'work', ...opts };
  if (!net.options || net.options.profile !== 'spider') return { ok: false, error: 'a Spider net (networkFromSpider) is required' };
  const { tasks, links, cals } = net, n = tasks.length;
  // opts.backward + opts.targetFinish (Spider DIRFORW N, probe RSC33 rsc_adv_bwd; opt-in, absent = nothing below changes): levelling from the target finish, see the late pass
  const back = o.backward === true, tgt = o.targetFinish ?? net.options.targetFinish;
  if (back && tgt == null) return { ok: false, error: 'backward levelling needs a target finish (opts.targetFinish or the project DirTime)' };
  if (back && ((o.limits && o.limits.length) || o.teams || (o.interruptions !== undefined ? o.interruptions : net.options.interruptions))) return { ok: false, error: 'backward levelling does not combine with limits, teams or interruptions' };
  const netC = back ? { ...net, _prep: undefined, options: { ...net.options, direction: 'backward', targetFinish: tgt } } : net;
  const durOf = (i) => Math.max(0, o.dur && i in o.dur ? o.dur[i] : tasks[i].dur);
  const cpmOf = (ls) => solveTimeCpm(ls === links ? netC : { ...netC, _prep: undefined, links: ls }, o.dur ? { dur: o.dur } : {});
  const logic = cpmOf(links);
  if (!logic.ok) return { ok: false, error: logic.error };
  const rlSrc = o.resourceLinks || net.resourceLinks;
  const rl = o.resourceDependencies && rlSrc && rlSrc.length ? rlSrc.map(l => ({ from: l.from, to: l.to, type: 'FS', lag: 0, cal: net.options.projCal })) : [];
  const aug = rl.length ? cpmOf([...links, ...rl]) : logic;
  if (!aug.ok) return { ok: false, error: 'resource dependencies close a loop' };
  const isHam = (i) => tasks[i].type === 'hammock';
  const pred = Array.from({ length: n }, () => []), succ = Array.from({ length: n }, () => []);
  // progress (same rules as solveSpiderCpm): a Complete activity keeps its actuals and takes no logic; the remaining work of an Active one
  // starts at the data date and ignores its FS / SS predecessors
  for (const l of links) if (!isHam(l.from) && !isHam(l.to) && tasks[l.to].status !== 'Complete' && !(tasks[l.to].status === 'Active' && (l.type === 'FS' || l.type === 'SS'))) { pred[l.to].push(l); succ[l.from].push(l.to); }
  // the FS / SS links an Active activity ignores (its actual start stands): with opts.parallel Spider still names the latest of them as the delay reason (1km_road.002 rsc_adv_alapstart pnd: Main link drl SS 50 % of volume, broken by the actual start)
  const brokenIn = Array.from({ length: n }, () => []);
  if (o.parallel) for (const l of links) if (!isHam(l.from) && !isHam(l.to) && tasks[l.to].status === 'Active' && (l.type === 'FS' || l.type === 'SS')) brokenIn[l.to].push(l);
  const startOf = (l) => (tasks[l.from].status === 'Active' && tasks[l.from].actStart != null && !l.fromRem ? tasks[l.from].actStart : S[l.from]); // what a SS / SF successor anchors on
  const teamCal = {}, teamKey = {}; // ASG-003: per task index the calendars of its used teams and the resulting effective calendar (filled before the placement loop)
  const calOf = (i) => cals[teamKey[i] || tasks[i].cal];
  // opts.useLoadMin (RCS-014, ASSUMED): a Variable = Yes assignment books Number x LoadMin instead of Number x Load; absent = the demands as read
  const demCache = new Map(), lm = (a) => { if (a.unitsMin == null) return a; const { min, ch, ...r } = a; return { ...r, units: a.unitsMin }; }; // the constant share replaces the range (min) and the per-person loads (ch)
  // opts.varLoad 'spider' | 'extend' (L-11, ASSUMED): the floor of a crew row or a skill pool (vmin) becomes its range (min), booked while placing and topped up afterwards like a plain assignment's
  const vm = (a) => (a.vmin != null && a.min == null ? { ...a, min: a.vmin } : a), vOn = (o.varLoad === 'spider' || o.varLoad === 'extend') && !o.useLoadMin;
  const demOf = (code) => { const d = model.demands.get(code) || { fixed: [], pools: [] }; if (!o.useLoadMin && !vOn) return d; if (!demCache.has(code)) demCache.set(code, o.useLoadMin ? { ...d, fixed: d.fixed.map(lm), pools: d.pools.map(lm) } : { ...d, fixed: d.fixed.map(vm), pools: d.pools.map(vm) }); return demCache.get(code); };
  const lagCal = (l) => (l.cal && cals[l.cal]) || cals[net.options.projCal] || calOf(l.from);
  const shift = (v, lag, c) => (lag ? c.add(v, lag, false) : v);
  const settle = (c, v) => { const w = c.idx(v), lo = c.finishAt(w), hi = c.startAt(w); return v <= lo || v >= hi ? v : hi; };

  // priority field value
  const dir = o.direction === 'desc' ? -1 : 1;
  const own = tasks.map(t => model.prior.get(t.code) || 0);
  // RCS-002 priority model (opts.priorityModel; absent = the original key, nothing below runs):
  //   effective (the DEFAULT, off only with effective:false; RSC30 export): the Prior that breaks ties of the field is max(own, effective Prior of every logic successor), the own Prior is the next key
  //   first: the effective Prior OUTRANKS the field (Bridge probe, Spider v26 with PRIOROPER Y; ASSUMED to be what the Spider option does for every project, the JSON export carries no PRIOROPER). Opt-in, not the default.
  //   relative {code: n}: outranks the field, not propagated; phase {code: n}: superior to relative and to the field. Higher first (assumptions: test-spider-rsc.mjs 6d)
  const pm = o.priorityModel || null;
  let eff = null;
  if (!(pm && pm.effective === false) || (pm && pm.first)) {
    eff = own.slice();
    const outs = succ.map(s => s.length), stack = [];
    for (let i = 0; i < n; i++) if (!outs[i]) stack.push(i);
    while (stack.length) { const i = stack.pop(); for (const l of pred[i]) { if (eff[i] > eff[l.from]) eff[l.from] = eff[i]; if (--outs[l.from] === 0) stack.push(l.from); } }
  }
  const lead = (m) => (m ? tasks.map(t => -(+m[t.code] || 0)) : null), phaseV = pm && lead(pm.phase), relV = pm && lead(pm.relative);
  // ASSUMED: the CPM dates behind a priority field come from the CPM plan (net.poolDur: slowest pool member), not from the member the levelling picks (1km_road.002 rsc_adv_alapstart: trn before snb)
  const pa = net.poolDur && !rl.length && !o.dur ? solveTimeCpm({ ...net, _prep: undefined }, { dur: net.poolDur }) : aug;
  const fieldOf = (i) => {
    const t = tasks[i];
    switch (o.field) {
      case 'alapStart': return pa.LS[i];
      case 'alapFinish': return pa.LF[i];
      case 'asapStart': return pa.ES[i];
      case 'asapFinish': return pa.EF[i];
      case 'durPlan': return durOf(i);
      case 'exportedAlapStart': return t.spider && t.spider.LS != null ? t.spider.LS : aug.LS[i];
      case 'exportedAsapStart': return t.spider && t.spider.ES != null ? t.spider.ES : aug.ES[i];
      default: return (model.alap.get(t.code) ? aug.LS : aug.ES)[i]; // 'start' = Start [ALAP]
    }
  };
  // ASSUMED (probe COMBO02 rescost, Spider-observed): with material/funding limits and an AlapStart list, Spider orders by the resource-feasible late start of the resource-only levelling,
  // not by the unlimited CPM late start. One extra pass with the limits off supplies it; a documented Spider rule is missing (see docs/prds/spider-probe-baseline.md).
  if (o.limits && o.limits.length && !o.priorityValues && o.field === 'alapStart') {
    const b = solveSpiderRsc(net, model, { ...opts, limits: undefined });
    if (b.ok && b.LS) o.priorityValues = b.LS.map((v, i) => dir * (v ?? aug.LS[i]));
  }
  const fv = o.priorityValues ? o.priorityValues.slice() : tasks.map((_, i) => dir * (fieldOf(i) ?? 0));
  // opts.previous (RCS-009): the order of a chosen version, { starts: { code: instant }, dur: { code: units } }; the start of the version replaces the field value of an
  // activity it has and whose duration is unchanged, any other activity keeps its own key
  if (o.previous && o.previous.starts && !o.priorityValues) tasks.forEach((t, i) => { const p = o.previous.starts[t.code], d = o.previous.dur && o.previous.dur[t.code]; if (p != null && (d == null || d === durOf(i))) fv[i] = dir * p; });
  const keyOf = (i) => {
    const k = [fv[i], o.ignorePrior ? 0 : -(eff || own)[i], ...(eff && !o.ignorePrior ? [-own[i]] : []), durOf(i), logic.TF[i] ?? 0, i]; // ignorePrior (PRIOROPER : N, probe RSC31): the Prior column breaks no tie
    if (pm && pm.first && !o.ignorePrior) k.unshift(-eff[i]); // Spider with PRIOROPER Y: the propagated Prior outranks the field (Bridge probe, every priority field); opt-in
    if (relV) k.unshift(relV[i]);
    if (phaseV) k.unshift(phaseV[i]);
    return k;
  };
  const cmp = (a, b) => { for (let k = 0; k < a.length; k++) { if (a[k] < b[k]) return -1; if (a[k] > b[k]) return 1; } return 0; };

  const S = new Array(n).fill(null), F = new Array(n).fill(null);
  const occ = new Map(), done = new Uint8Array(n), order = [], delay = new Array(n).fill(null), assigned = new Array(n).fill(null);
  // F69 interruptions (net.options.interruptions from source.schedmate, or opts.interruptions): null = every activity continuous (default)
  const intr = o.interruptions !== undefined ? o.interruptions : (net.options.interruptions || null);
  const pieces = new Array(n).fill(null), interruptions = new Array(n).fill(null);
  // an interruptible (Split = Yes) activity is placed in pieces: it works while its resources are free and pauses when one is short (a
  // higher-priority activity placed before it holds the resource); a free window shorter than its minimum continuous chunk is skipped unless it
  // finishes the work; with 'restrict' a pause longer than the limit restarts the activity after that pause. Calendar breaks are not
  // interruptions: pauses are counted in working units of the activity's calendar. Fixed demands only (an activity on a skill pool stays whole).
  const placeSplit = (i, wStart) => {
    const c = calOf(i), dd = durOf(i), t = tasks[i], dem = demOf(t.code);
    const minChunk = t.minChunk || 0, restrict = intr.restrict == null ? null : intr.restrict;
    let w = wStart;
    for (let attempt = 0; attempt < 10000; attempt++) {
      let rem = dd, cur = w, lastEnd = null, restartAt = null, pendingBy = [];
      const got = [], interrupts = [], blockers = [];
      for (let guard = 0; rem > 0 && guard < 100000; guard++) {
        const s0 = c.startAt(cur), segs = segmentsOf(c, s0, rem);
        let at = null, next = null, who = null;
        for (const a of dem.fixed) {
          const cf = firstConflict(segs, occ.get(a.res) || [], a.units, model.resources.get(a.res).capacity, o.occupancy === 'span', model.resources.get(a.res).avail, a.ch);
          if (cf && (at == null || cf.at < at)) { at = cf.at; next = cf.next; who = { code: cf.blocker, resource: a.res }; }
        }
        const run = at == null ? rem : Math.max(0, c.idx(at) - c.idx(s0));
        if (run > 0 && (run >= minChunk || run >= rem)) {
          const take = Math.min(run, rem), w0p = c.idx(s0);
          if (lastEnd != null && w0p > lastEnd) {
            if (restrict != null && w0p - lastEnd > restrict) { restartAt = w0p; break; }
            interrupts.push({ from: c.finishAt(lastEnd), to: s0, by: [...new Set(pendingBy)] });
          }
          got.push(...segmentsOf(c, s0, take)); rem -= take; lastEnd = w0p + take; pendingBy = [];
          if (rem <= 0) break;
        }
        if (at == null) break;
        blockers.push({ code: who.code, resource: who.resource, conflicts: [] });
        if (lastEnd != null && who.code) pendingBy.push(who.code); // an availability period names no activity
        const nw = c.idx(next);
        cur = nw > cur ? nw : cur + Math.max(1, run);
      }
      if (restartAt != null) { w = restartAt; continue; }
      return { start: got[0][0], finish: got[got.length - 1][1], pieces: got, interrupts, blockers, chosen: dem.fixed.slice() };
    }
    return null;
  };
  // RCS-015 limits (opts.limits; absent = nothing below runs): the whole amount of an activity is drawn at its start. First violated period -> the start jumps to its end.
  // A limit may carry supplies = [{ code, time, amount }] instead of periods (a stock or funding: the start of a producer adds its amount from that instant on, probes MAT02..MAT05,
  // COST02, COST04): the periods are then the cumulative supply, cumulative = true. lead = { code: ms } (ASSUMED, probe MAT02): a Fix consumer is checked and starts that many
  // working milliseconds before the supply it needs. label is the text of the delay reason ("Material ... (Code: M)", "Object ..."), kept on delay.limit.
  // A supplier that is an activity of the net supplies at its levelled start (the pick below places it before its consumer); one not placed yet (or a hammock) keeps the time it was given.
  const limIx = new Map(tasks.map((t, i) => [t.code, i]));
  const supplyAt = (x) => { const j = limIx.get(x.code); return j != null && S[j] != null ? S[j] : x.time; };
  const flow = (L) => { // the periods (cumulative supply) and the first-in-first-out stretches of a supplies limit, from the supply instants known now
    const ev = L.sup.map(x => ({ code: x.code, amount: x.amount, time: supplyAt(x) })).sort((p, q) => p.time - q.time);
    const periods = []; let cum = 0, from = 0, by = [];
    for (let k = 0; k < ev.length;) {
      let m = k; while (m < ev.length && ev[m].time === ev[k].time) { cum += ev[m].amount; by = by.concat(ev[m].code); m++; }
      periods.push({ from, to: ev[k].time, cap: cum - ev.slice(k, m).reduce((q, x) => q + x.amount, 0), by: by.slice(0, by.length - (m - k)) });
      from = ev[k].time; k = m;
    }
    periods.push({ from, to: 8.64e15, cap: cum, by });
    let c0 = 0; // the supplies in time order with their stretch of the running total: the first stock is used first (FIFO)
    L.periods = periods; L.ev = ev.map(x => ({ code: x.code, time: x.time, from: c0, to: (c0 += x.amount) }));
  };
  const lims = (o.limits || []).map(L => {
    if (!L || !L.use) return null;
    if (L.periods && L.periods.length) return L;
    const sup = (L.supplies || []).filter(x => x.amount > 0);
    if (!sup.length) return null; // ASSUMED: a consumption with no supply at all is not a limit (no probe levels that; Spider may wait, warn or ignore)
    const M = { ...L, cumulative: true, sup }; flow(M); return M;
  }).filter(Boolean), drawn = lims.map(() => []), taken = lims.map(() => 0), limitWarnings = [], limLinks = [], atSupply = new Map();
  // ASSUMED: the 0-day material reason of a Fix consumer that starts at its stock is absent while a cost limit (Object / Cost component) is active: COMBO02 resmatcost + resmatcostcomp A none, material-only runs name it
  const isFund = (L) => L.strict || /^(Object|Cost component)/.test(L.label || ''), fundingOn = lims.some(isFund);
  const leadOf = (L, code) => (L.lead && L.lead[code] > 0 ? Math.round(L.lead[code] / net.unit) : 0);
  // skip: limits already reported open for this activity (never replenished): the others still hold it back
  const limitJump = (code, w, c, skip) => {
    for (let k = 0; k < lims.length; k++) {
      const L = lims[k], a = +L.use[code] || 0; if (a <= 0 || skip.has(k)) continue;
      if (L.sup) flow(L);
      const ld = leadOf(L, code), st = c.startAt(w + ld);
      let next = null;
      for (const p of L.periods) {
        if (L.cumulative ? p.to <= st : st < p.from || st >= p.to) continue;
        const sum = drawn[k].reduce((q, d) => (d.a < 0 ? d.s <= st : L.cumulative ? d.s < p.to : d.s >= p.from && d.s < p.to) ? q + d.a : q, 0);
        if (sum + a > p.cap + 1e-9) { const sup = drawn[k].reduce((m, d) => (d.a < 0 && d.s > st && d.s < m ? d.s : m), p.to); if (next == null || sup < next) next = sup; } // a supplier already placed that finishes later also ends the wait
      }
      // ASSUMED (Spider does not document it): a strict cumulative limit (L.strict, the funding kind) whose violated period is the last one never lets the activity fit; flagged `short`, the start is not jumped past every period (that would silently start it unconstrained years later). A material stock (not strict) keeps the jump past the last delivery
      if (next != null) return { next, id: L.id, k, label: L.label, lead: ld, ...(isFund(L) ? { fund: true } : {}), ...(L.cumulative && L.strict && next >= Math.max(...L.periods.map(p => p.to)) ? { short: true } : {}) };
    }
    return null;
  };
  const logicStart = new Array(n).fill(null);
  let left = 0; for (let i = 0; i < n; i++) if (!isHam(i)) left++;
  // nothing starts before the data date or its StartDir (early-start floor)
  const floorOf = (i) => { let v = net.dataDate; for (const k of tasks[i].cstr || []) if (k.type === 'CS_MSOA' && k.t != null) v = Math.max(v, k.t); return v; };
  const driver = new Array(n).fill(null); // the logic link that fixes the logic start (Spider's "Activity X; Type: ...; Lag" delay reason)
  // logic start of an activity in working units of its calendar: the floor and every placed predecessor (FF / SF back off the duration)
  const wLogic = (i) => {
    const c = calOf(i), dd = durOf(i);
    let w = c.idx(floorOf(i)), drv = null;
    for (const l of pred[i]) {
      const x = c.idx(shift(l.type === 'FS' || l.type === 'FF' ? F[l.from] : startOf(l), l.lag, lagCal(l)));
      const v = l.type === 'FF' || l.type === 'SF' ? x - dd : x;
      if (v >= w) { w = v; drv = l; } // ASSUMED (d): a tie between logic links shows the last one in the table (RSC05); the pack cannot tell it from the highest predecessor code
    }
    if (!drv && brokenIn[i].length) { let bx = -Infinity; for (const l of brokenIn[i]) { const x = c.idx(shift(l.type === 'FS' ? F[l.from] : startOf(l), l.lag, lagCal(l))); if (Number.isFinite(x) && x > bx) { bx = x; drv = l; } } }
    driver[i] = drv;
    return w;
  };
  let floorS = null;
  const teamInfo = [];
  // opts.teams (ASG-003): the members of the teams replace the demands of the activity; a team books from its start lag to the finish (the teams in priority order, maxTeams kept)
  const teamsOf = (code) => teamDemandsOf(o.teams, model, code);
  // the overlap rule (Spider, CAL-002: an activity with a team works where its calendar and the resource calendars are open; no common working time aborts): the calendar of a
  // team that is used (maxTeams kept) joins the activity calendar. The team calendars of F51 join like resource calendars: the F03 overlap option (activity / code) applies to them too (net.calWith).
  for (let i = 0; o.teams && i < n; i++) {
    const tm = tasks[i].status !== 'Complete' && durOf(i) > 0 ? teamsOf(tasks[i].code) : null; if (!tm) continue;
    let key = tasks[i].cal; const codes = [];
    for (const x of tm.ordered) if (x.calendar) {
      const k = net.calWith(key, x.calendar);
      if (!k) return { ok: false, error: `activity ${tasks[i].code}: the calendar ${x.calendar} of team ${x.id} is not in the file or never works at the same time as ${key}, scheduling aborted` };
      key = k; codes.push(x.calendar);
    }
    if (codes.length) { teamCal[i] = codes; teamKey[i] = key; }
  }
  // opts.parallel (Bridge probe, Spider v26): the ready activity that can START earliest (instant, resources included; 1km_road.002 rsc_adv_alapstart: trn 16:36:54 goes before snb 16:44:13 of the same day) goes first, the key breaks the tie. ASSUMED which
  // Spider runs use it: the older owner exports (spider-rsc-d/-i/-j/-l) fit the plain priority list only, so the list stays the default.
  const feasDay = (i) => {
    const c = calOf(i), dd = durOf(i), t = tasks[i], dem = demOf(t.code), span = o.occupancy === 'span';
    if (t.status === 'Complete') return -Infinity;
    let w = wLogic(i);
    if (dd > 0) for (let g = 0; g < 100000; g++) {
      const segs = segmentsOf(c, c.startAt(w), dd), chosen = []; let blk = null;
      for (const a of dem.fixed) { const r = model.resources.get(a.res), cf = firstConflict(segs, occ.get(a.res) || [], a.units, r.capacity, span, r.avail, a.ch); if (cf) { blk = cf; break; } chosen.push(a); }
      if (!blk) for (const p of dem.pools) {
        const fits = (rc, u) => { const mine = chosen.filter(x => x.res === rc).map(x => ({ s: 0, f: 0, u: x.units, ch: x.ch, code: t.code, segs })); return firstConflict(segs, [...(occ.get(rc) || []), ...mine], u, model.resources.get(rc).capacity, span, model.resources.get(rc).avail); };
        const pk = p.min != null ? poolPicks(1, p.allowed, () => 1, (rc) => fits(rc, p.units)) : poolPicks(p.units, p.allowed, (rc) => model.resources.get(rc).capacity, fits);
        if (pk.blk) { blk = pk.blk; break; }
        for (const x of pk.picks) chosen.push({ res: x.res, units: p.min != null ? p.units : x.units });
      }
      if (!blk) break;
      const nw = c.idx(blk.next); w = nw > w ? nw : w + 1;
    }
    return c.startAt(w);
  };
  const tiers = (phaseV ? 1 : 0) + (relV ? 1 : 0) + (pm && pm.first && !o.ignorePrior ? 1 : 0);
  while (left > 0) {
    let pick = -1, pk = null;
    for (let i = 0; i < n; i++) {
      if (isHam(i) || done[i] || !pred[i].every(l => done[l.from])) continue;
      const k = keyOf(i);
      if (o.parallel) k.splice(tiers, 0, feasDay(i));
      if (pk == null || cmp(k, pk) < 0) { pick = i; pk = k; }
    }
    if (pick < 0) return { ok: false, error: 'RSC stalled' };
    // a consumer of a stock goes after the producers of it: a ready supplier is placed first, its levelled start is the supply time (ASSUMED, no probe has a constrained supplier)
    for (const seen = new Set([pick]); ;) {
      let nx = -1;
      for (const L of lims) if (L.sup && +L.use[tasks[pick].code] > 0) for (const x of L.sup) { const j = limIx.get(x.code); if (nx < 0 && j != null && !seen.has(j) && !isHam(j) && !done[j] && pred[j].every(l => done[l.from])) nx = j; }
      if (nx < 0) break;
      seen.add(nx); pick = nx;
    }
    const i = pick, c = calOf(i), dd = durOf(i), t = tasks[i], dem = demOf(t.code);
    if (t.status === 'Complete' && t.actEnd != null) { // behind the data date: books no resource
      S[i] = t.actStart ?? t.actEnd; F[i] = t.actEnd; done[i] = 1; left--; order.push(i); assigned[i] = [];
      continue;
    }
    const w0 = wLogic(i);
    // minimizeParallel, ASSUMED (Spider gives the option's name and its scope, variable assignments, but no rule): an activity with a variable assignment is placed as part of a sequence, it does not start before the one placed just before it
    let w = o.minimizeParallel && dem.variable && dd > 0 && floorS != null ? Math.max(w0, c.idx(floorS)) : w0, start, finish, chosen = [], lastRes = null;
    const blockers = [], openLim = new Set();
    let partsOf = new Map(); // per fixed demand: the stretches it books when that is not the whole activity (load profile steps, team window)
    const tm = dd > 0 ? teamsOf(t.code) : null, fixedD = tm ? tm.fixed : dem.fixed;
    // variable workload (RCS-014 / RCS-003): a plain Duration assignment with a range books its floor (a.min) here and is topped up after the placement (top-up pass after the loop)
    // ASSUMED: !minimizeParallel is the switch. The Spider PRD ties "works at the minimum, absorbs more when free" to Minimize parallel activities (which would make
    // it the ON behaviour), but the only probe that shows the range at work, RSC23, is titled MINPARALL=N and shows it with the option off; the option is stored in no
    // file of the pack (.sprj, spider_json, raw config), so the Spider profile cannot read it from the source and takes the F18 setting. Not confirmed against Spider.
    const varOn = !tm && !o.minimizeParallel && o.occupancy === 'work', need = (a) => (varOn && a.min != null ? a.min : a.units), chOf = (a) => (need(a) === a.units ? a.ch : null);
    const prof = !tm && o.loadProfile && o.loadProfile[t.code] && o.loadProfile[t.code].length ? o.loadProfile[t.code] : null; // fixed demands only; an interruptible activity keeps the flat load
    // planned work interruption stages (F69 table): a rigid pattern of working pieces and lags, whether or not the project allows levelling interruptions. ASSUMED: nothing works in a lag,
    // so the resources are free there; a conflict moves the whole pattern by the length of the blocking stretch (Spider gives no rule); fixed demands only, and only while the duration is the planned one.
    const stg = dd > 0 && t.stages && dd === t.dur && !t.continuous && !dem.pools.length && !prof && !tm ? t.stages : null;
    const sp = dd > 0 && !stg && intr && t.split && !t.continuous && !dem.pools.length && !prof && !tm ? placeSplit(i, w) : null;
    if (dd <= 0) {
      let v = floorOf(i);
      for (const l of pred[i]) v = Math.max(v, shift(l.type === 'FS' || l.type === 'FF' ? F[l.from] : startOf(l), l.lag, lagCal(l)));
      start = finish = settle(c, v); logicStart[i] = start;
    } else if (sp) {
      start = sp.start; finish = sp.finish; chosen = sp.chosen; blockers.push(...sp.blockers);
      pieces[i] = sp.pieces; interruptions[i] = sp.interrupts;
      logicStart[i] = c.startAt(w0);
      for (const a of chosen) { if (!occ.has(a.res)) occ.set(a.res, []); occ.get(a.res).push({ s: start, f: finish, u: a.units, ch: a.ch, code: t.code, segs: sp.pieces }); }
    } else {
      for (let guard = 0; guard < 100000; guard++) {
        if (t.continuous) w = fitContinuous(c, w, dd); // F69: no calendar break inside a continuous activity
        start = c.startAt(w); finish = c.finishAt(w + dd);
        const segs = stg ? stageSegs(c, w, dd, stg).segs : segmentsOf(c, start, dd), steps = prof ? stepsOf(segs, c.unit, prof) : null;
        let blk = null; chosen = []; const fails = [];
        partsOf = new Map();
        for (const a of fixedD) {
          const r = model.resources.get(a.res);
          let cf = null;
          const pts = a.lag != null ? (a.lag < dd ? [partOf(segmentsOf(c, c.startAt(w + a.lag), dd - a.lag))] : []) : steps;
          if (pts) partsOf.set(a, pts);
          if (pts) { for (const st of pts) if (a.units * st.pct > 0 && (cf = firstConflict(st.segs, occ.get(a.res) || [], a.units * st.pct / 100, r.capacity, o.occupancy === 'span', r.avail))) break; }
          else cf = firstConflict(segs, occ.get(a.res) || [], need(a), r.capacity, o.occupancy === 'span', r.avail, chOf(a));
          if (cf) { if (!blk) { blk = cf; lastRes = a.res; } fails.push({ resource: a.res, next: cf.next, blocker: cf.blocker }); continue; }
          chosen.push(a);
        }
        if (!blk) for (const p of dem.pools) {
          const fits = (rc, u) => {
            const mine = chosen.filter(x => x.res === rc).map(x => ({ s: start, f: finish, u: need(x), ch: chOf(x), code: t.code, segs }));
            return firstConflict(segs, [...(occ.get(rc) || []), ...mine], u, model.resources.get(rc).capacity, o.occupancy === 'span', model.resources.get(rc).avail);
          };
          // a variable pool demand (min set) keeps one member: its floor and top-up are per assignment
          const pk = p.min != null ? poolPicks(1, p.allowed, () => 1, (rc) => fits(rc, need(p))) : poolPicks(p.units, p.allowed, (rc) => model.resources.get(rc).capacity, fits);
          if (pk.blk) { blk = pk.blk; lastRes = p.pool; break; }
          for (const x of pk.picks) chosen.push({ res: x.res, units: p.min != null ? p.units : x.units, pool: p.pool, ...(p.min != null ? { min: p.min } : {}) });
        }
        if (!blk) {
          const lj = lims.length ? limitJump(t.code, w, c, openLim) : null;
          if (!lj) break;
          if (lj.next >= LIMIT_OPEN) { limitWarnings.push({ act: t.code, limit: lj.id }); openLim.add(lj.k); continue; } // never replenished: reported, the other limits still apply (RCS-004, MAT-003)
          blockers.push({ code: null, resource: lj.id, conflicts: [], limit: true, label: lj.label, ...(lj.fund ? { fund: true } : {}), ...(lj.short ? { short: true } : {}) });
          if (lj.short) break; // left at its earliest start, delay.limitShort says the limit is never met
          const lw = c.idx(lj.next) - lj.lead; w = lw > w ? lw : w + 1;
          continue;
        }
        blockers.push({ code: blk.blocker, resource: lastRes, conflicts: fails });
        const nw = c.idx(blk.next);
        w = stg ? w + Math.max(1, nw - c.idx(blk.at)) : nw > w ? nw : w + 1;
      }
      logicStart[i] = c.startAt(w0);
      lims.forEach((L, k) => {
        const a = +L.use[t.code] || 0; if (a <= 0) return;
        const es = c.startAt(c.idx(start) + leadOf(L, t.code)); drawn[k].push({ s: es, a, i });
        // hidden dependency supplier -> consumer for the resource-constrained float (probes COST02, MAT05): FIFO, the lag is the lead when the start is before the supply;
        // a producer with a duration supplies at its start (start-to-start, probe MAT03: the consumer does not wait for its finish)
        // ASSUMED (probes COMBO02 rescost / resmatcost / resmatcostcomp vs MAT04): a cost limit (fund) binds only the supply under the START of the draw, its lag is at most the Fix lead; a material binds every supply the draw overlaps
        if (L.ev) { const d0 = taken[k], fund = isFund(L); taken[k] += a; for (const e of L.ev) if ((fund ? e.from <= d0 && d0 < e.to : e.from < taken[k] && e.to > d0) && limIx.has(e.code) && limIx.get(e.code) !== i) { if (leadOf(L, t.code) && e.time >= start && durOf(limIx.get(e.code)) === 0 && !atSupply.has(i) && !fundingOn) atSupply.set(i, L); limLinks.push({ from: limIx.get(e.code), to: i, type: durOf(limIx.get(e.code)) > 0 ? 'SS' : 'FS', lag: fund ? Math.max(-leadOf(L, t.code), Math.min(0, c.idx(start) - c.idx(e.time))) : Math.min(0, c.idx(start) - c.idx(e.time)), cal: net.options.projCal, limit: L.id }); } }
      });
      const sg = stg ? stageSegs(c, w, dd, stg) : null, segs = sg ? sg.segs : segmentsOf(c, start, dd);
      if (sg) { start = segs[0][0]; finish = segs[segs.length - 1][1]; pieces[i] = segs; interruptions[i] = sg.gaps; }
      for (const a of chosen) {
        if (!occ.has(a.res)) occ.set(a.res, []);
        if (partsOf.has(a)) for (const st of partsOf.get(a)) occ.get(a.res).push({ s: st.s, f: st.f, u: a.units * st.pct / 100, code: t.code, segs: st.segs });
        else occ.get(a.res).push({ s: start, f: finish, u: need(a), ch: chOf(a), code: t.code, segs, ...(varOn && a.min != null ? { max: a.units, dem: a } : {}) });
      }
    }
    S[i] = start; F[i] = finish; done[i] = 1; left--; order.push(i);
    lims.forEach((L, k) => { const a = +L.use[t.code] || 0; if (a < 0 && L.cumulative) drawn[k].push({ s: finish, a }); }); // supply made by the activity (a milestone or an interrupted one too)
    if (dd > 0) floorS = start;
    if (tm) {
      // share rule: teamWeights (above)
      const w1 = teamWeights(tm.ordered, dd), tot = w1.reduce((q, v) => q + v, 0);
      teamInfo[i] = tm.ordered.map((x, k) => ({ id: x.id, lag: x.lag > 0 ? x.lag : 0, start: x.lag < dd ? c.startAt(w + (x.lag > 0 ? x.lag : 0)) : null, finish, members: (x.members || []).map(m => m.res), ...(tm.volume > 0 && tot > 0 ? { share: tm.volume * w1[k] / tot } : {}) }));
    }
    assigned[i] = dd > 0 ? chosen : []; // what the activity books: its fixed demands, the members of a crew and the member of each skill pool Spider's rule picked
    if (blockers.length) {
      // the reason is the binding (last) jump; when several resources block at once Spider names the scarcest one (smallest capacity, ties in
      // demand order): road stb names bld (1) over grd (2), road rds names bl1 (1) over trc (9)
      const same = blockers.filter(b => !!b.limit === !!blockers[0].limit), last = blockers[blockers.length - 1].fund ? blockers[blockers.length - 1] : same[same.length - 1]; // a funding limit that binds last names the delay (COMBO02 C: Cost component, ASSUMED);  the first jump decides what the activity waited for (COMBO01: a resource first, then the stock -> Resource), the last jump of that kind names it
      let named = last.conflicts.length ? last.conflicts[0] : { resource: last.resource, blocker: last.code };
      // ASSUMED (1km_road.002, one sample each): in the MINPARALL Y runs (opts.parallel) the first failing resource in the demand order is named (rds: wrk, not bl1); the stored-settings list run names the scarcest (rds: bl1, trn: grd). No static rule fits both
      for (const cf of o.parallel ? [] : last.conflicts) if (model.resources.get(cf.resource).capacity < model.resources.get(named.resource).capacity) named = cf;
      delay[i] = { kind: last.limit ? 'limit' : 'resource', resource: named.resource, resourceName: (model.resources.get(named.resource) || model.skills.get(named.resource) || {}).name || named.resource, blocker: named.blocker, blockers, from: logicStart[i], to: start, delayMs: start - logicStart[i], assignments: chosen, ...(blockers.some(b => b.short) ? { limitShort: true } : {}), ...(last.limit ? { limit: { id: last.resource, label: last.label } } : {}) };
    } else if (atSupply.has(i) && start === logicStart[i] && !o.optim) { // a Fix consumer that starts when its stock arrives: Spider still names the material, 0 days (probes MAT05 B, COMBO01 A; assumed). Not in an Optimization run: COMBO01 / COMBO02 optplus name nothing for A
      const L = atSupply.get(i); delay[i] = { kind: 'limit', resource: L.id, resourceName: L.id, blocker: null, blockers: [], from: logicStart[i], to: start, delayMs: 0, assignments: chosen, limit: { id: L.id, label: L.label } };
    } else if (dd > 0 || driver[i]) delay[i] = { kind: 'logic', driver: driver[i] ? { pred: tasks[driver[i].from].code, type: driver[i].type, lag: driver[i].lag } : null, assignments: chosen };
  }
  // variable workload, top-up: the activities keep the dates they were placed at; where a resource has capacity left, a variable assignment (placement order = priority
  // order) rises from its floor towards its maximum. steps [{ s, f, u }] on assigned[i] hold the units it works at (spiderUsage / verifySpiderSchedule read them).
  // ASSUMED (Spider: "works at the minimum, absorbs more when free"; RSC23 export: dates fixed, workload 48 = 1 unit beside the parallel activity + 2 alone).
  const topped = new Map();
  for (const [rc, list] of occ) {
    const vs = list.filter(e => e.max != null); if (!vs.length) continue;
    const r = model.resources.get(rc), pts = new Set();
    for (const e of list) for (const [a, b] of e.segs) { pts.add(a); pts.add(b); }
    const P = [...pts].sort((x, y) => x - y), got = new Map(vs.map(e => [e, []]));
    for (let k = 0; k + 1 < P.length; k++) {
      const l = P[k], rr = P[k + 1], live = list.filter(e => e.segs.some(([a, b]) => a <= l && b >= rr));
      if (!live.some(e => e.max != null)) continue;
      let free = r.capacity; if (r.avail) for (const p of r.avail) if (p.s <= l && l < p.f) free = p.cap;
      for (const e of live) free -= e.u;
      for (const e of live) {
        if (e.max == null) continue;
        const add = Math.max(0, Math.min(free, e.max - e.u)); free -= add;
        const st = got.get(e), last = st[st.length - 1];
        if (last && last.f === l && Math.abs(last.u - (e.u + add)) < 1e-9) last.f = rr; else st.push({ s: l, f: rr, u: e.u + add });
      }
    }
    for (const [e, st] of got) topped.set(e.dem, st);
  }
  if (topped.size) for (let i = 0; i < n; i++) if (assigned[i]) assigned[i] = assigned[i].map(a => (topped.has(a) ? { ...a, steps: topped.get(a) } : a));
  // hammocks: from the levelled predecessors, never drive (ES = earliest start-side predecessor, EF = latest finish-side one)
  const placeHammocks = () => { for (let i = 0; i < n; i++) {
    if (!isHam(i)) continue;
    const c = calOf(i); let s = null, f = null;
    for (const l of links) {
      if (l.to !== i || S[l.from] == null || isHam(l.from)) continue;
      const v = shift(l.type === 'FS' || l.type === 'FF' ? F[l.from] : S[l.from], l.lag, lagCal(l));
      if (l.type === 'FS' || l.type === 'SS') s = s == null ? v : Math.min(s, v); else f = f == null ? v : Math.max(f, v);
    }
    S[i] = c.snapStart(s ?? net.dataDate);
    F[i] = f != null ? c.snapFinish(Math.max(f, S[i])) : durOf(i) > 0 ? c.add(S[i], durOf(i), false) : S[i];
    if (F[i] < S[i]) S[i] = F[i]; // F167: an inverted hammock (end node precedes start node) collapses to zero length at the end, as Spider stores it
    // ACT-005 satellite: it works where its main works inside its own span, so it pauses where the main pauses (ASSUMED; the span stays the links')
    const m = tasks[i].main, mp = m != null && pieces[m];
    if (mp) {
      pieces[i] = mp.map(([a, b]) => [Math.max(a, S[i]), Math.min(b, F[i])]).filter(([a, b]) => b > a);
      interruptions[i] = (interruptions[m] || []).filter(g => g.to > S[i] && g.from < F[i]);
    }
  } };
  placeHammocks();
  // generated finish-to-start resource dependencies: blocker -> delayed activity, unless a logic FS link already says so
  const code2i = new Map(tasks.map((t, i) => [t.code, i])), fsPairs = new Set(links.filter(l => l.type === 'FS').map(l => l.from + '>' + l.to));
  const gen = [], seen = new Set();
  for (const i of back ? [] : order) { // backward: the dependencies come from the late pass below
    const d = delay[i]; if (!d || d.kind !== 'resource' || d.blocker == null) continue; // blocker null: the shortage is an availability period
    const b = code2i.get(d.blocker), key = b + '>' + i;
    if (fsPairs.has(key) || seen.has(key)) continue;
    seen.add(key); gen.push({ from: b, to: i, pred: d.blocker, succ: tasks[i].code, resource: d.resource, delayMs: d.delayMs });
  }
  let finish, start0;
  const spanOf = () => { finish = -Infinity; start0 = Infinity; for (let i = 0; i < n; i++) if (!isHam(i) && F[i] != null && tasks[i].status !== 'Complete') { finish = Math.max(finish, F[i]); start0 = Math.min(start0, S[i]); } };
  spanOf();
  // Backward pass. FS logic links and the generated resource links. Terminal late finish is the project finish.
  // Elsewhere it is the earliest successor late start (lag on the link calendar). Late start walks the placed duration
  // back on the activity calendar. TF is working hours, clamped at 0. No f_ReservNeg on this result. Hammocks stay null.
  const fsSucc = Array.from({ length: n }, () => []);
  for (const l of links) if (!isHam(l.from) && !isHam(l.to) && tasks[l.to].status !== 'Complete') fsSucc[l.from].push(l);
  // ASSUMED (probe 1km_road.002 rsc_adv_alapstart: Spider has no resource-link row and drc finishes AFTER its forward successor snb starts): the resource-feasible late dates below place an activity
  // after its forward blocker themselves (same capacity test as the forward pass, channels included, RSC42), so the generated links bind only a what-if duration (drag), which skips that search.
  for (const l of gen) if (o.dur && !back && !isHam(l.from) && !isHam(l.to)) fsSucc[l.from].push({ from: l.from, to: l.to, type: 'FS', lag: 0, cal: net.options.projCal });
  // resource order (RSC35 / RSC36 exports): an activity that was placed before another one that it cannot share a resource with (units together above the
  // capacity) is also bound by the late start of that one, not only by the generated dependency that fixed its start. ASSUMED reading of Spider's late dates.
  // OPT-IN (resourceOrder: true): the resource-feasible late dates below (lateFeasible, the default) reproduce RSC35 / RSC36 and the 36 Bridge late dates; these links on top of them break Bridge (3.2.1).
  const orderLinks = [];
  if (o.resourceOrder === true) {
    const byRes = new Map();
    for (let i = 0; i < n; i++) if (!isHam(i) && S[i] != null && durOf(i) > 0 && assigned[i]) for (const a of assigned[i]) { if (!byRes.has(a.res)) byRes.set(a.res, []); byRes.get(a.res).push({ i, u: a.units }); }
    for (const [r, list] of byRes) {
      const cap = (model.resources.get(r) || {}).capacity;
      if (!(cap > 0)) continue;
      list.sort((p, q) => S[p.i] - S[q.i]);
      for (const x of list) {
        const chosen = []; // y behind a chosen z that also conflicts with y is reached through z->y: same late dates, no O(k^2) links
        for (const y of list) {
          if (x.i === y.i || F[x.i] > S[y.i] || x.u + y.u <= cap || tasks[y.i].status === 'Complete' || tasks[x.i].status === 'Complete') continue;
          if (chosen.some(z => F[z.i] <= S[y.i] && z.u + y.u > cap)) continue;
          chosen.push(y);
          if (!fsSucc[x.i].some(l => l.to === y.i)) { fsSucc[x.i].push({ from: x.i, to: y.i, type: 'FS', lag: 0, cal: net.options.projCal }); orderLinks.push({ from: x.i, to: y.i }); }
        }
      }
    }
  }
  for (const l of limLinks) if (!isHam(l.from) && !isHam(l.to)) fsSucc[l.from].push(l);
  const LS = new Array(n).fill(null), LF = new Array(n).fill(null), TF = new Array(n).fill(null);
  const fsPred = Array.from({ length: n }, () => []), pend = new Array(n).fill(0), ready = [];
  for (let i = 0; i < n; i++) for (const l of fsSucc[i]) { fsPred[l.to].push(i); pend[i]++; }
  for (let i = 0; i < n; i++) if (!isHam(i) && pend[i] === 0) ready.push(i);
  const projF = back ? tgt : finish === -Infinity ? net.dataDate : finish, Uh = 3600000 / net.unit;
  // Resource-feasible late dates (Bridge probe, 36/36 late starts and finishes of rsc_adv/std/stored): the activities are taken latest levelled finish first and each is
  // placed as late as the resources allow, given the late dates already placed. Mirror of the forward search: a conflict moves the late finish back to the latest late
  // start among the blockers at the last violated instant. Off for a what-if duration (drag needs the finish only). ASSUMED: fixed demands, no availability periods.
  const feas = !o.dur || back, lateOcc = new Map(), lateU = (a) => (!o.minimizeParallel && o.occupancy === 'work' && a.min != null ? a.min : a.units); // a ranged variable load books its floor, as in the forward pass (RSC23: B shares R with A)
  // Backward levelling (opts.backward): these resource-feasible late dates ARE the schedule. The activities are taken in priority order (the key of the forward pass, from the
  // backward CPM) instead of latest levelled finish, so the first in the list takes the latest slot and the others go before it (RSC33: A, first in the list, 27-29 Jan, B before it 23-26 Jan).
  const lateOrder = [], moves = [];
  while (ready.length) {
    let k = ready.length - 1;
    if (back) { let pk = null; ready.forEach((x, j) => { const kx = keyOf(x); if (pk == null || cmp(kx, pk) < 0) { k = j; pk = kx; } }); }
    else if (feas) for (let j = 0; j < ready.length; j++) { const a = ready[j], b = ready[k]; if (F[a] > F[b] || (F[a] === F[b] && S[a] > S[b])) k = j; }
    const i = ready.splice(k, 1)[0], c = calOf(i), d = durOf(i), outs = fsSucc[i];
    if (tasks[i].status === 'Complete') continue; // no late dates behind the data date (its predecessor links were left out above)
    lateOrder.push(i);
    const anchors = outs.filter(l => LS[l.to] != null);
    // ASSUMED: a logic link of any type bounds the late dates as in the CPM backward pass (FS: LF <= LS(succ) - lag, FF: LF <= LF(succ) - lag, SS: LS <= LS(succ) - lag, SF: LS <= LF(succ) - lag); 1km_road.002 rsc_stored: ct2 LF 02/01 17:30:13 = LF(srf) - FF lag
    const ss = anchors.filter(l => l.type === 'SS' || l.type === 'SF'), fa = anchors.filter(l => l.type === 'FS' || l.type === 'FF');
    const bound = (l) => shift(l.type === 'FF' || l.type === 'SF' ? LF[l.to] : LS[l.to], -l.lag, lagCal(l));
    let wLF = c.idx(projF);
    if (fa.length) { let m = Infinity; for (const l of fa) m = Math.min(m, c.idx(bound(l))); if (m < Infinity) wLF = m; }
    if (d <= 0) {
      // a milestone that feeds a stock link (limit) starts at the next working start, never at a finish edge (probes MAT02, MAT05: S 21/01 08:00 for A 20/01 16:59:58)
      // ASSUMED: a lead link (lag < 0, the 2 s Fix lead) floors the supplier time to the minute first, so the lead never leaks into the late date (08:00:00 not 08:00:02; COMBO02 resmatcost)
      const vs = anchors.map(l => { const v = bound(l); return l.limit ? c.snapStart(l.lag < 0 ? Math.floor(v / 60000) * 60000 : v) : v; });
      LS[i] = LF[i] = vs.length ? Math.min(...vs) : projF;
    } else {
      LF[i] = c.finishAt(wLF);
      LS[i] = c.add(LF[i], -d, true);
      if (ss.length) { const cap = Math.min(...ss.map(l => c.snapStart(bound(l)))); if (cap < LS[i]) { LS[i] = cap; LF[i] = c.add(cap, d, false); } }
      if (feas && assigned[i] && assigned[i].length) {
        let lastJump = null;
        for (let guard = 0; guard < 10000; guard++) {
          let jump = null, jr = null;
          for (const a of assigned[i]) {
            const cap = (model.resources.get(a.res) || {}).capacity, ov = (lateOcc.get(a.res) || []).filter(b => b.ls < LF[i] && b.lf > LS[i]);
            if (!(cap > 0) || !ov.length) continue;
            for (const t of [LS[i], ...ov.map(b => b.ls).filter(x => x > LS[i])].sort((x, y) => y - x)) {
              const act = ov.filter(b => b.ls <= t && b.lf > t);
              if (!fits(act, lateU(a), lateU(a) === a.units ? a.ch : null, cap)) { const m = Math.max(...act.map(b => b.ls)); if (jump == null || m < jump) { jump = m; jr = { res: a.res, by: act.find(b => b.ls === m).i }; } break; }
            }
          }
          const nf = jump == null ? null : c.finishAt(c.idx(jump));
          if (nf == null || nf >= LF[i]) break;
          LF[i] = nf; LS[i] = c.add(nf, -d, true); lastJump = jr;
        }
        if (back && lastJump) moves.push({ i, ...lastJump }); // placed before the activity that held the resource at its last jump
        for (const a of assigned[i]) { if (!lateOcc.has(a.res)) lateOcc.set(a.res, []); lateOcc.get(a.res).push({ i, ls: LS[i], lf: LF[i], u: lateU(a), ch: lateU(a) === a.units ? a.ch : null }); }
      }
    }
    const rawH = S[i] == null ? 0 : (c.idx(LS[i]) - c.idx(S[i])) / Uh;
    TF[i] = rawH < 0 ? 0 : rawH;
    for (const p of fsPred[i]) { pend[p]--; if (pend[p] === 0 && !isHam(p)) ready.push(p); }
  }
  if (back) {
    // The late dates are the dates. A started activity keeps its actuals. Every start is its resource-feasible late start, so the float is 0 (ASSUMED, one probe: RSC33 Reserv blank, all critical).
    // The dependency runs from the activity placed earlier in time to the one that held the resource (RSC33 B -> A); the delay reason sits on the later one, its days = the start of the later activity
    // minus the start of the earlier one (ASSUMED: one probe, 4 days = A 27 Jan - B 23 Jan; B.EarlyStart - B.Start gives the same). The rest of the forward pass (pieces, topped-up loads) is dropped.
    for (let i = 0; i < n; i++) {
      if (isHam(i) || LS[i] == null || tasks[i].status === 'Active') continue;
      S[i] = LS[i]; F[i] = LF[i]; TF[i] = 0; pieces[i] = interruptions[i] = null;
      if (assigned[i]) assigned[i] = assigned[i].map(({ steps: _s, ...a }) => a);
    }
    placeHammocks(); spanOf();
    order.length = 0; order.push(...lateOrder);
    delay.fill(null); gen.length = 0;
    const seenB = new Set();
    for (const m of moves) {
      const key = m.i + '>' + m.by, ms = LS[m.by] - LS[m.i], cur = delay[m.by];
      if (seenB.has(key)) continue;
      seenB.add(key); gen.push({ from: m.i, to: m.by, pred: tasks[m.i].code, succ: tasks[m.by].code, resource: m.res, delayMs: ms });
      if (!cur || ms > cur.delayMs) delay[m.by] = { kind: 'resource', resource: m.res, resourceName: (model.resources.get(m.res) || model.skills.get(m.res) || {}).name || m.res, blocker: tasks[m.i].code, blockers: [], from: LS[m.i], to: LS[m.by], delayMs: ms, assignments: assigned[m.by] || [] };
    }
    for (let i = 0; i < n; i++) if (!isHam(i) && !delay[i] && durOf(i) > 0 && tasks[i].status !== 'Complete') { wLogic(i); delay[i] = { kind: 'logic', driver: driver[i] ? { pred: tasks[driver[i].from].code, type: driver[i].type, lag: driver[i].lag } : null, assignments: assigned[i] || [] }; }
  }
  const limitShort = order.filter(i => delay[i] && delay[i].limitShort).map(i => tasks[i].code); // RCS-015: activities the funding / material limit never covers
  return { ok: true, S, F, LS, LF, TF, start: start0, finish, delay, ...(limitShort.length ? { limitShort } : {}), assigned, links: gen, orderLinks, limitLinks: limLinks, lateFeasible: feas, ...(back ? { backward: true } : {}), order, priority: { field: o.field, direction: o.direction, values: fv, own, ...(eff ? { eff } : {}) }, cpm: logic, augmented: aug, options: o, pieces, interruptions, ...(limitWarnings.length ? { limitWarnings } : {}), ...(teamInfo.length ? { teams: teamInfo } : {}), ...(Object.keys(teamCal).length ? { teamCal } : {}) };
}

// Spider JSON (text or object) -> net + resource model + levelling. opts.net = networkFromSpider options ({ unit: 1000 } for seconds).
export function levelSpider(input, opts = {}) {
  const { net: netOpts, ...rest } = opts;
  const sp = parseSpiderJSON(input);
  const net = networkFromSpider(sp, netOpts || {});
  const model = readSpiderResourceModel(sp);
  return { net, model, res: solveSpiderRsc(net, model, rest) };
}

// ---------------------------------------------------------------------------------------------------------------------------
// RSC drag: remove the activity (duration 0, links stay, it takes no resource), LEVEL AGAIN from scratch with the same options and
// report how much the project finish moved, in working hours of the project calendar. Unlike the CPM drag it is not capped at the
// duration (the re-levelled order changes) and it can be negative (a worse order after the removal).
// Evidence (owner's *_RSC_advance_withCPD exports, f_DRAGH): the 99-activity sample 7 of 7, the 3-activity sample 2 of 2, the 17-activity
// road 5 of 13, the 36-activity bridge 16 of 29. The others (bridge 9.1.1: Spider 46.67 h, here 156.67 h; negative values on non-critical
// activities) come from a re-levelling path of Spider that none of the priority variants, with or without the file's resource
// dependencies or a state carried from one removal to the next, reproduces: the export does not say what Spider re-levelled with.
// opts = the options of solveSpiderRsc, plus { only: [task indexes] }. Returns { ok, base, hours[i] | null (hammock, milestone), units[i] }.
// The same in pieces, so the app can spread the removals over Web Workers or time slices (rscDragCore.js, spiderDragPool.js) and get exactly these numbers:
//   rscDragPrepare(net, model, o) -> { ok, net, model, o, base, pc, U, todo }   the base levelling once, `todo` = the task indexes that get a removal (not a hammock, duration > 0)
//   rscDragOne(ctx, i)            -> working units of the project calendar the finish moves when task i is removed (null when the re-levelling fails)
export function rscDragPrepare(net, model, o = {}) {
  const base = solveSpiderRsc(net, model, o);
  if (!base.ok) return { ok: false, error: base.error };
  const todo = [];
  net.tasks.forEach((t, i) => { if (t.type !== 'hammock' && t.dur > 0) todo.push(i); });
  return { ok: true, net, model, o, base, pc: net.cals[net.options.projCal], U: 3600000 / net.unit, todo };
}
export function rscDragOne(ctx, i) {
  const res = solveSpiderRsc(ctx.net, ctx.model, { ...ctx.o, dur: { ...(ctx.o.dur || {}), [i]: 0 } });
  // backward levelling (probe RSC33 rsc_adv_bwd): the finish is pinned at the target, the drag is how far the project START moves later, counted from the data date (as spiderDrag.js, clamped at 0)
  if (ctx.base.backward) return res.ok ? Math.max(0, ctx.pc.idx(res.start) - ctx.pc.idx(ctx.net.dataDate)) : null;
  return res.ok ? ctx.pc.idx(ctx.base.finish) - ctx.pc.idx(res.finish) : null;
}
export function rscDrag(net, model, opts = {}) {
  const { only, ...o } = opts;
  const ctx = rscDragPrepare(net, model, o);
  if (!ctx.ok) return { ok: false, error: ctx.error };
  const hours = new Array(net.tasks.length).fill(null), units = new Array(net.tasks.length).fill(null);
  for (const i of ctx.todo) {
    if (only && !only.includes(i)) continue;
    const u = rscDragOne(ctx, i);
    if (u == null) continue;
    units[i] = u; hours[i] = u / ctx.U;
  }
  return { ok: true, base: ctx.base, hours, units };
}

// ---------------------------------------------------------------------------------------------------------------------------
// "Optimization (dispatch variants)": SchedMate's own, deterministic stand-in for Spider's Optimization / Optimization Plus. It levels
// with every priority-field variant (field x ascending / descending, the same kernel) and keeps the earliest REAL WORK finish (see
// bestDispatchScore); a tie keeps the least-float rule (alapFinish), then the fewest resource-days. NOT Spider's algorithm: Spider's
// search scheme is in no export.
// What the exports say (HANDOFF.md): on identical data Advance and Optimization Plus agree on 5 of 6 projects; the one that differs
// (the road, 332.92 h -> 317.14 h, -4.7 %) is exactly the schedule of the variant 'alapStart' ascending, so the variants reproduce it.
// The bridge pair (2135 h -> 1823 h, -14.6 %) is not comparable: the Optimization Plus export has another Prep capacity (8, not 4)
// and a Prior; on that data the plain kernel already reproduces it 36 of 36.
export const DISPATCH_VARIANTS = ['start', 'alapStart', 'asapStart', 'alapFinish', 'asapFinish'].flatMap(field => ['asc', 'desc'].map(direction => ({ field, direction })));

// F164: the score a dispatch variant is ranked by. The finish is that of the REAL WORK — a positive-duration task that is not a hammock
// (a milestone has no duration, a hammock spans its links) — so a Target Finish milestone or a cost-of-delay hammock does not pin every
// variant to the same date. A tie breaks towards the least-float rule (alapFinish), then fewer resource-days. Shared with rscSearch.js.
export function bestDispatchScore(net, res, field) {
  const { tasks } = net, pc = net.cals[net.options.projCal];
  let rf = -Infinity;
  for (let i = 0; i < tasks.length; i++) { const t = tasks[i]; if (t.type === 'hammock' || t.dur <= 0 || t.status === 'Complete' || res.F[i] == null) continue; if (res.F[i] > rf) rf = res.F[i]; }
  const realFinish = rf === -Infinity ? res.finish : rf;
  let resourceDays = 0;
  for (let i = 0; i < tasks.length; i++) { const t = tasks[i]; if (t.type === 'hammock' || res.S[i] == null || res.F[i] == null || !res.assigned || !res.assigned[i]) continue; const u = res.assigned[i].reduce((s, a) => s + (a.units || 0), 0); resourceDays += u * (pc.idx(res.F[i]) - pc.idx(res.S[i])); }
  const workingUnits = pc.idx(realFinish) - pc.idx(res.start);
  return { realFinish, workingUnits, key: [workingUnits, field === 'alapFinish' ? 0 : 1, resourceDays] };
}
const cmpKey = (a, b) => { for (let k = 0; k < a.length; k++) { if (a[k] < b[k]) return -1; if (a[k] > b[k]) return 1; } return 0; };

export function bestOfDispatchVariants(net, model, opts = {}) {
  const variants = [];
  let best = null, bestKey = null;
  for (const v of DISPATCH_VARIANTS) {
    const res = solveSpiderRsc(net, model, { ...opts, field: v.field, direction: v.direction });
    if (!res.ok) continue;
    const s = bestDispatchScore(net, res, v.field);
    const row = { ...v, name: v.field + (v.direction === 'desc' ? '-' : ''), finish: res.finish, workingUnits: s.workingUnits, realFinish: s.realFinish };
    variants.push(row);
    if (!bestKey || cmpKey(s.key, bestKey) < 0) { bestKey = s.key; best = { ...row, res }; }
  }
  return { ok: !!best, best, variants };
}
