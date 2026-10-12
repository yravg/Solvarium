// Spider Project resource-constrained scheduling (RSC "Advance") on the minute CPM.
//
//   readSpiderResourceModel(spiderJson)          -> { resources, skills, demands, prior, alap }   what the levelling needs besides the net
//   solveSpiderRsc(net, model, opts)             -> { ok, S, F, LS, LF, TF, start, finish, delay, assigned, links, order, priority, ... }
//     assigned[i] = [{ res, units, pool? }]: what activity i books (crew members expanded, the pool member picked)
//     LS / LF: resource-constrained late dates, same instants as S / F. TF[i]: total float in working hours of activity i's
//     calendar, clamped at 0 (Spider Reserv). The unlevelled CPM on cpm.TF stays in working units.
//   spiderVariableLoad(source)                   -> { n, items }   assignments flagged Variable = Yes (a load that varies over time: NOT modelled, levelled at Number x Load)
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

import { parseSpiderJSON, spiderLoad } from '../../io/spider.js';
import { networkFromSpider } from './network.js';
import { solveTimeCpm, fitContinuous } from './timeCpm.js';

const num = (v, d = 0) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };

// "1 grd R 100 |3 mch R 100 |1 bull P 100" (crew content) / "R bld  100 |R bl1  100" (skill pool) -> items
export function parseContentCodes(value) {
  const items = [];
  for (const raw of String(value || '').split('|')) {
    const p = raw.trim().split(/\s+/).filter(Boolean);
    if (!p.length) continue;
    if (p[0] === 'R') { if (p.length >= 2) items.push({ kind: 'R', code: p[1], units: 1, load: p.length >= 3 ? num(p[2], 100) : 100 }); continue; }
    if (p.length >= 3) items.push({ kind: p[2], code: p[1], units: num(p[0], 1), load: p.length >= 4 ? num(p[3], 100) : 100 });
  }
  return items;
}

export { spiderVariableLoad } from '../../io/spider.js'; // assignments with a variable load (not modelled; the screens count them)

// Resources, demands (fixed + skill pools) per activity code, activity priority (Prior) and ASAP / ALAP flag.
export function readSpiderResourceModel(input) {
  const sp = parseSpiderJSON(input);
  const resources = new Map();
  for (const r of sp.resources || []) resources.set(String(r.Code), { code: String(r.Code), name: String(r.Name || r.Code), capacity: Math.max(num(r.Number, 1), 1), cal: r.Calen ? String(r.Calen) : null, use: String(r.f_UseInSched || 'Yes') !== 'No' });
  // F57 availability (source.schedmate.availability = { code: [{ s, f, cap }] }, written by workspace/logic/periods.js applyAvailability); absent = constant Number
  const av = (sp.schedmate && sp.schedmate.availability) || {};
  for (const [code, list] of Object.entries(av)) if (resources.has(code) && Array.isArray(list) && list.length) resources.get(code).avail = list;
  const skills = new Map();
  for (const s of sp.resourcesSkills || []) {
    const allowed = parseContentCodes(s.ContentCodes).filter(i => i.kind === 'R' && resources.has(i.code) && resources.get(i.code).use).map(i => i.code);
    skills.set(String(s.Code), { code: String(s.Code), name: String(s.Name || s.Code), allowed });
  }
  const mults = new Map();
  for (const m of sp.resourcesMults || []) mults.set(String(m.Code), parseContentCodes(m.ContentCodes));
  const multRows = {}, assignRows = {};
  for (const r of sp.assignsResourcesMults || []) (multRows[String(r.OperCode)] = multRows[String(r.OperCode)] || []).push(r);
  for (const r of sp.assigns || []) (assignRows[String(r.OperCode)] = assignRows[String(r.OperCode)] || []).push(r);
  const demands = new Map(), prior = new Map(), alap = new Map();
  for (const a of sp.activities || []) {
    const code = String(a.Code);
    prior.set(code, num(a.Prior, 0));
    alap.set(code, String(a.Alap || 'ASAP').toUpperCase() === 'ALAP');
    const fixed = [], pools = [];
    const addFixed = (res, units, load = 100) => { const r = resources.get(res); if (!r || !r.use || load === 0) return; // load 0 books nothing (Spider LoadPlan 0)
       let u = units * load / 100; if (u <= 0) u = 1; fixed.push({ res, units: u, ...(load < 100 && Number.isInteger(units) && units > 0 ? { ch: Array(units).fill(load / 100) } : {}) }); };
    const addPool = (pool, units, load = 100) => {
      const p = skills.get(pool); if (!p || !p.allowed.length) return;
      // members the activity is itself assigned to come first
      const preferred = (assignRows[code] || []).filter(r => p.allowed.includes(String(r.ResCode)) && r.Number !== undefined && r.Number !== '').map(r => String(r.ResCode));
      let u = units * load / 100; if (u <= 0) u = 1;
      pools.push({ pool, allowed: [...new Set([...preferred, ...p.allowed])], units: u });
    };
    for (const mr of multRows[code] || []) for (const it of mults.get(String(mr.Code)) || []) { if (it.kind === 'R') addFixed(it.code, it.units, it.load); else if (it.kind === 'P') addPool(it.code, it.units, it.load); }
    if (!(multRows[code] || []).length) for (const r of assignRows[code] || []) { if (r.Number === undefined || r.Number === '' || spiderLoad(r) <= 0) continue; addFixed(String(r.ResCode), num(r.Number, 1), spiderLoad(r)); } // Load 0 books nothing
    demands.set(code, { fixed, pools });
  }
  return { resources, skills, demands, prior, alap };
}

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

// 'durPlan' = the planned duration (RSC32 export: PRIOR = DurPlan, ORDERASC Y shortest first, N longest first); a parity field, not offered in the app (LEVEL_FIELDS)
export const PRIORITY_FIELDS = ['start', 'alapStart', 'asapStart', 'alapFinish', 'asapFinish', 'exportedAlapStart', 'exportedAsapStart', 'durPlan'];

// opts: { field = 'start', direction = 'asc', teams = { activityCode: { volume, maxTeams, teams: [{ id, lag, priority, members: [{ res, units }] }] } } (ASG-003), loadProfile = { activityCode: [{ dur, pct }] } (RCS-014, fixed demands), previous = { starts: { code: instant }, dur: { code: units } } (RCS-009, see previousVersionOf in spiderLevel.js), priorityModel = { effective, relative: {code: n}, phase: {code: n} } (RCS-002), resourceDependencies = true, dur = { taskIndex: units } (what-if, drag),
//         occupancy = 'work' | 'span', priorityValues = [signed field values] (fixed priorities, e.g. kept from a base run),
//         resourceLinks = [{ from, to }] (task indexes; replaces the resource dependencies of the file),
//         limits = [{ id, use: { code: amount }, cumulative?, periods: [{ from, to, cap }] }] (RCS-015 funding / material limits inside the leveller; assumptions: test-spider-rsc.mjs 6i) }
export function solveSpiderRsc(net, model, opts = {}) {
  const o = { field: 'start', direction: 'asc', resourceDependencies: true, occupancy: 'work', ...opts };
  if (!net.options || net.options.profile !== 'spider') return { ok: false, error: 'a Spider net (networkFromSpider) is required' };
  const { tasks, links, cals } = net, n = tasks.length;
  const durOf = (i) => Math.max(0, o.dur && i in o.dur ? o.dur[i] : tasks[i].dur);
  const cpmOf = (ls) => solveTimeCpm(ls === links ? net : { ...net, _prep: undefined, links: ls }, o.dur ? { dur: o.dur } : {});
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
  const startOf = (l) => (tasks[l.from].status === 'Active' && tasks[l.from].actStart != null && !l.fromRem ? tasks[l.from].actStart : S[l.from]); // what a SS / SF successor anchors on
  const calOf = (i) => cals[tasks[i].cal];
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
  const fieldOf = (i) => {
    const t = tasks[i];
    switch (o.field) {
      case 'alapStart': return aug.LS[i];
      case 'alapFinish': return aug.LF[i];
      case 'asapStart': return aug.ES[i];
      case 'asapFinish': return aug.EF[i];
      case 'durPlan': return durOf(i);
      case 'exportedAlapStart': return t.spider && t.spider.LS != null ? t.spider.LS : aug.LS[i];
      case 'exportedAsapStart': return t.spider && t.spider.ES != null ? t.spider.ES : aug.ES[i];
      default: return (model.alap.get(t.code) ? aug.LS : aug.ES)[i]; // 'start' = Start [ALAP]
    }
  };
  const fv = o.priorityValues ? o.priorityValues.slice() : tasks.map((_, i) => dir * (fieldOf(i) ?? 0));
  // opts.previous (RCS-009): the order of a chosen version, { starts: { code: instant }, dur: { code: units } }; the start of the version replaces the field value of an
  // activity it has and whose duration is unchanged, any other activity keeps its own key
  if (o.previous && o.previous.starts && !o.priorityValues) tasks.forEach((t, i) => { const p = o.previous.starts[t.code], d = o.previous.dur && o.previous.dur[t.code]; if (p != null && (d == null || d === durOf(i))) fv[i] = dir * p; });
  const keyOf = (i) => {
    const k = [fv[i], -(eff || own)[i], ...(eff ? [-own[i]] : []), durOf(i), logic.TF[i] ?? 0, i];
    if (pm && pm.first) k.unshift(-eff[i]); // Spider with PRIOROPER Y: the propagated Prior outranks the field (Bridge probe, every priority field); opt-in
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
    const c = calOf(i), dd = durOf(i), t = tasks[i], dem = model.demands.get(t.code) || { fixed: [], pools: [] };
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
  }).filter(Boolean), drawn = lims.map(() => []), taken = lims.map(() => 0), limLinks = [], atSupply = new Map();
  const leadOf = (L, code) => (L.lead && L.lead[code] > 0 ? Math.round(L.lead[code] / net.unit) : 0);
  const limitJump = (code, w, c) => {
    for (let k = 0; k < lims.length; k++) {
      const L = lims[k], a = +L.use[code] || 0; if (a <= 0) continue;
      if (L.sup) flow(L);
      const ld = leadOf(L, code), st = c.startAt(w + ld);
      let next = null;
      for (const p of L.periods) {
        if (L.cumulative ? p.to <= st : st < p.from || st >= p.to) continue;
        const sum = drawn[k].reduce((q, d) => (L.cumulative ? d.s < p.to : d.s >= p.from && d.s < p.to) ? q + d.a : q, 0);
        if (sum + a > p.cap + 1e-9 && (next == null || p.to < next)) next = p.to;
      }
      if (next != null) return { next, id: L.id, label: L.label, lead: ld };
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
    driver[i] = drv;
    return w;
  };
  let floorS = null;
  const teamInfo = [];
  // opts.teams (ASG-003): the members of the teams replace the demands of the activity; a team books from its start lag to the finish (the teams in priority order, maxTeams kept)
  const teamsOf = (code) => {
    const d = o.teams && o.teams[code]; if (!d || !d.teams || !d.teams.length) return null;
    const ordered = d.teams.map((x, k) => [x, k]).sort((a, b) => (b[0].priority || 0) - (a[0].priority || 0) || a[1] - b[1]).map(x => x[0]).slice(0, d.maxTeams > 0 ? d.maxTeams : undefined);
    const fixed = [];
    for (const tm of ordered) for (const m of tm.members || []) { const r = model.resources.get(m.res); if (!r || !r.use) continue; fixed.push({ res: m.res, units: m.units > 0 ? m.units : 1, lag: tm.lag > 0 ? tm.lag : 0, team: tm.id }); }
    return { fixed, ordered, volume: d.volume };
  };
  while (left > 0) {
    let pick = -1, pk = null;
    for (let i = 0; i < n; i++) {
      if (isHam(i) || done[i] || !pred[i].every(l => done[l.from])) continue;
      const k = keyOf(i); if (pk == null || cmp(k, pk) < 0) { pick = i; pk = k; }
    }
    if (pick < 0) return { ok: false, error: 'RSC stalled' };
    // a consumer of a stock goes after the producers of it: a ready supplier is placed first, its levelled start is the supply time (ASSUMED, no probe has a constrained supplier)
    for (const seen = new Set([pick]); ;) {
      let nx = -1;
      for (const L of lims) if (L.sup && +L.use[tasks[pick].code] > 0) for (const x of L.sup) { const j = limIx.get(x.code); if (nx < 0 && j != null && !seen.has(j) && !isHam(j) && !done[j] && pred[j].every(l => done[l.from])) nx = j; }
      if (nx < 0) break;
      seen.add(nx); pick = nx;
    }
    const i = pick, c = calOf(i), dd = durOf(i), t = tasks[i], dem = model.demands.get(t.code) || { fixed: [], pools: [] };
    if (t.status === 'Complete' && t.actEnd != null) { // behind the data date: books no resource
      S[i] = t.actStart ?? t.actEnd; F[i] = t.actEnd; done[i] = 1; left--; order.push(i); assigned[i] = [];
      continue;
    }
    const w0 = wLogic(i);
    // minimizeParallel (assumption, no Spider rule): activities are placed as a sequence, none starts before the one placed just before it
    let w = o.minimizeParallel && dd > 0 && floorS != null ? Math.max(w0, c.idx(floorS)) : w0, start, finish, chosen = [], lastRes = null;
    const blockers = [];
    let partsOf = new Map(); // per fixed demand: the stretches it books when that is not the whole activity (load profile steps, team window)
    const tm = dd > 0 ? teamsOf(t.code) : null, fixedD = tm ? tm.fixed : dem.fixed;
    const prof = !tm && o.loadProfile && o.loadProfile[t.code] && o.loadProfile[t.code].length ? o.loadProfile[t.code] : null; // fixed demands only; an interruptible activity keeps the flat load
    const sp = dd > 0 && intr && t.split && !t.continuous && !dem.pools.length && !prof && !tm ? placeSplit(i, w) : null;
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
        const segs = segmentsOf(c, start, dd), steps = prof ? stepsOf(segs, c.unit, prof) : null;
        let blk = null; chosen = []; const fails = [];
        partsOf = new Map();
        for (const a of fixedD) {
          const r = model.resources.get(a.res);
          let cf = null;
          const pts = a.lag != null ? (a.lag < dd ? [partOf(segmentsOf(c, c.startAt(w + a.lag), dd - a.lag))] : []) : steps;
          if (pts) partsOf.set(a, pts);
          if (pts) { for (const st of pts) if (a.units * st.pct > 0 && (cf = firstConflict(st.segs, occ.get(a.res) || [], a.units * st.pct / 100, r.capacity, o.occupancy === 'span', r.avail))) break; }
          else cf = firstConflict(segs, occ.get(a.res) || [], a.units, r.capacity, o.occupancy === 'span', r.avail, a.ch);
          if (cf) { if (!blk) { blk = cf; lastRes = a.res; } fails.push({ resource: a.res, next: cf.next, blocker: cf.blocker }); continue; }
          chosen.push(a);
        }
        if (!blk) for (const p of dem.pools) {
          let pick2 = null, best = null;
          for (const rc of p.allowed) {
            const mine = chosen.filter(x => x.res === rc).map(x => ({ s: start, f: finish, u: x.units, ch: x.ch, code: t.code, segs }));
            const cf = firstConflict(segs, [...(occ.get(rc) || []), ...mine], p.units, model.resources.get(rc).capacity, o.occupancy === 'span', model.resources.get(rc).avail);
            if (!cf) { pick2 = rc; break; }
            if (!best || cf.next < best.next) best = cf;
          }
          if (!pick2) { blk = best; lastRes = p.pool; break; }
          chosen.push({ res: pick2, units: p.units, pool: p.pool });
        }
        if (!blk) {
          const lj = lims.length ? limitJump(t.code, w, c) : null;
          if (!lj) break;
          blockers.push({ code: null, resource: lj.id, conflicts: [], limit: true, label: lj.label });
          const lw = c.idx(lj.next) - lj.lead; w = lw > w ? lw : w + 1;
          continue;
        }
        blockers.push({ code: blk.blocker, resource: lastRes, conflicts: fails });
        const nw = c.idx(blk.next);
        w = nw > w ? nw : w + 1;
      }
      logicStart[i] = c.startAt(w0);
      lims.forEach((L, k) => {
        const a = +L.use[t.code] || 0; if (a <= 0) return;
        const es = c.startAt(c.idx(start) + leadOf(L, t.code)); drawn[k].push({ s: es, a, i });
        // hidden dependency supplier -> consumer for the resource-constrained float (probes COST02, MAT05): FIFO, the lag is the lead when the start is before the supply;
        // a producer with a duration supplies at its start (start-to-start, probe MAT03: the consumer does not wait for its finish)
        if (L.ev) { const d0 = taken[k]; taken[k] += a; for (const e of L.ev) if (e.from < taken[k] && e.to > d0 && limIx.has(e.code) && limIx.get(e.code) !== i) { if (leadOf(L, t.code) && e.time >= start && durOf(limIx.get(e.code)) === 0 && !atSupply.has(i)) atSupply.set(i, L); limLinks.push({ from: limIx.get(e.code), to: i, type: durOf(limIx.get(e.code)) > 0 ? 'SS' : 'FS', lag: Math.min(0, c.idx(start) - c.idx(e.time)), cal: net.options.projCal, limit: L.id }); } }
      });
      const segs = segmentsOf(c, start, dd);
      for (const a of chosen) {
        if (!occ.has(a.res)) occ.set(a.res, []);
        if (partsOf.has(a)) for (const st of partsOf.get(a)) occ.get(a.res).push({ s: st.s, f: st.f, u: a.units * st.pct / 100, code: t.code, segs: st.segs });
        else occ.get(a.res).push({ s: start, f: finish, u: a.units, ch: a.ch, code: t.code, segs });
      }
    }
    S[i] = start; F[i] = finish; done[i] = 1; left--; order.push(i);
    if (dd > 0) floorS = start;
    if (tm) {
      const w1 = tm.ordered.map(x => (x.members || []).reduce((q, m) => q + (m.units > 0 ? m.units : 1), 0) * Math.max(dd - (x.lag > 0 ? x.lag : 0), 0)), tot = w1.reduce((q, v) => q + v, 0);
      teamInfo[i] = tm.ordered.map((x, k) => ({ id: x.id, lag: x.lag > 0 ? x.lag : 0, start: x.lag < dd ? c.startAt(w + (x.lag > 0 ? x.lag : 0)) : null, finish, members: (x.members || []).map(m => m.res), ...(tm.volume > 0 && tot > 0 ? { share: tm.volume * w1[k] / tot } : {}) }));
    }
    assigned[i] = dd > 0 ? chosen : []; // what the activity books: its fixed demands, the members of a crew and the member of each skill pool Spider's rule picked
    if (blockers.length) {
      // the reason is the binding (last) jump; when several resources block at once Spider names the scarcest one (smallest capacity, ties in
      // demand order): road stb names bld (1) over grd (2), road rds names bl1 (1) over trc (9)
      const same = blockers.filter(b => !!b.limit === !!blockers[0].limit), last = same[same.length - 1]; // the first jump decides what the activity waited for (COMBO01: a resource first, then the stock -> Resource), the last jump of that kind names it
      let named = last.conflicts.length ? last.conflicts[0] : { resource: last.resource, blocker: last.code };
      for (const cf of last.conflicts) if (model.resources.get(cf.resource).capacity < model.resources.get(named.resource).capacity) named = cf;
      delay[i] = { kind: last.limit ? 'limit' : 'resource', resource: named.resource, resourceName: (model.resources.get(named.resource) || model.skills.get(named.resource) || {}).name || named.resource, blocker: named.blocker, blockers, from: logicStart[i], to: start, delayMs: start - logicStart[i], assignments: chosen, ...(last.limit ? { limit: { id: last.resource, label: last.label } } : {}) };
    } else if (atSupply.has(i) && start === logicStart[i]) { // a Fix consumer that starts when its stock arrives: Spider still names the material, 0 days (probes MAT05 B, COMBO01 A; assumed)
      const L = atSupply.get(i); delay[i] = { kind: 'limit', resource: L.id, resourceName: L.id, blocker: null, blockers: [], from: logicStart[i], to: start, delayMs: 0, assignments: chosen, limit: { id: L.id, label: L.label } };
    } else if (dd > 0) delay[i] = { kind: 'logic', driver: driver[i] ? { pred: tasks[driver[i].from].code, type: driver[i].type, lag: driver[i].lag } : null, assignments: chosen };
  }
  // hammocks: from the levelled predecessors, never drive (ES = earliest start-side predecessor, EF = latest finish-side one)
  for (let i = 0; i < n; i++) {
    if (!isHam(i)) continue;
    const c = calOf(i); let s = null, f = null;
    for (const l of links) {
      if (l.to !== i || S[l.from] == null || isHam(l.from)) continue;
      const v = shift(l.type === 'FS' || l.type === 'FF' ? F[l.from] : S[l.from], l.lag, lagCal(l));
      if (l.type === 'FS' || l.type === 'SS') s = s == null ? v : Math.min(s, v); else f = f == null ? v : Math.max(f, v);
    }
    S[i] = c.snapStart(s ?? net.dataDate);
    F[i] = f != null ? c.snapFinish(Math.max(f, S[i])) : durOf(i) > 0 ? c.add(S[i], durOf(i), false) : S[i];
  }
  // generated finish-to-start resource dependencies: blocker -> delayed activity, unless a logic FS link already says so
  const code2i = new Map(tasks.map((t, i) => [t.code, i])), fsPairs = new Set(links.filter(l => l.type === 'FS').map(l => l.from + '>' + l.to));
  const gen = [], seen = new Set();
  for (const i of order) {
    const d = delay[i]; if (!d || d.kind !== 'resource' || d.blocker == null) continue; // blocker null: the shortage is an availability period
    const b = code2i.get(d.blocker), key = b + '>' + i;
    if (fsPairs.has(key) || seen.has(key)) continue;
    seen.add(key); gen.push({ from: b, to: i, pred: d.blocker, succ: tasks[i].code, resource: d.resource, delayMs: d.delayMs });
  }
  let finish = -Infinity, start0 = Infinity;
  for (let i = 0; i < n; i++) if (!isHam(i) && F[i] != null && tasks[i].status !== 'Complete') { finish = Math.max(finish, F[i]); start0 = Math.min(start0, S[i]); }
  // Backward pass. FS logic links and the generated resource links. Terminal late finish is the project finish.
  // Elsewhere it is the earliest successor late start (lag on the link calendar). Late start walks the placed duration
  // back on the activity calendar. TF is working hours, clamped at 0. No f_ReservNeg on this result. Hammocks stay null.
  const fsSucc = Array.from({ length: n }, () => []);
  for (const l of links) if (l.type === 'FS' && !isHam(l.from) && !isHam(l.to) && tasks[l.to].status !== 'Complete') fsSucc[l.from].push(l);
  for (const l of gen) if (!isHam(l.from) && !isHam(l.to)) fsSucc[l.from].push({ from: l.from, to: l.to, type: 'FS', lag: 0, cal: net.options.projCal });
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
  const projF = finish === -Infinity ? net.dataDate : finish, Uh = 3600000 / net.unit;
  // Resource-feasible late dates (Bridge probe, 36/36 late starts and finishes of rsc_adv/std/stored): the activities are taken latest levelled finish first and each is
  // placed as late as the resources allow, given the late dates already placed. Mirror of the forward search: a conflict moves the late finish back to the latest late
  // start among the blockers at the last violated instant. Off for a what-if duration (drag needs the finish only). ASSUMED: fixed demands, no availability periods.
  const feas = !o.dur, lateOcc = new Map();
  while (ready.length) {
    let k = ready.length - 1;
    if (feas) for (let j = 0; j < ready.length; j++) { const a = ready[j], b = ready[k]; if (F[a] > F[b] || (F[a] === F[b] && S[a] > S[b])) k = j; }
    const i = ready.splice(k, 1)[0], c = calOf(i), d = durOf(i), outs = fsSucc[i];
    if (tasks[i].status === 'Complete') continue; // no late dates behind the data date (its predecessor links were left out above)
    const anchors = outs.filter(l => LS[l.to] != null);
    const ss = anchors.filter(l => l.type === 'SS'), fa = anchors.filter(l => l.type !== 'SS'); // SS: only the hidden stock links of a producer with a duration
    let wLF = c.idx(projF);
    if (fa.length) { let m = Infinity; for (const l of fa) m = Math.min(m, c.idx(shift(LS[l.to], -l.lag, lagCal(l)))); if (m < Infinity) wLF = m; }
    if (d <= 0) {
      // a milestone that feeds a stock link (limit) starts at the next working start, never at a finish edge (probes MAT02, MAT05: S 21/01 08:00 for A 20/01 16:59:58)
      const vs = anchors.map(l => { const v = shift(LS[l.to], -l.lag, lagCal(l)); return l.limit ? c.snapStart(v) : v; });
      LS[i] = LF[i] = vs.length ? Math.min(...vs) : projF;
    } else {
      LF[i] = c.finishAt(wLF);
      LS[i] = c.add(LF[i], -d, true);
      if (ss.length) { const cap = Math.min(...ss.map(l => c.snapStart(shift(LS[l.to], -l.lag, lagCal(l))))); if (cap < LS[i]) { LS[i] = cap; LF[i] = c.add(cap, d, false); } }
      if (feas && assigned[i] && assigned[i].length) {
        for (let guard = 0; guard < 10000; guard++) {
          let jump = null;
          for (const a of assigned[i]) {
            const cap = (model.resources.get(a.res) || {}).capacity, ov = (lateOcc.get(a.res) || []).filter(b => b.ls < LF[i] && b.lf > LS[i]);
            if (!(cap > 0) || !ov.length) continue;
            for (const t of [LS[i], ...ov.map(b => b.ls).filter(x => x > LS[i])].sort((x, y) => y - x)) {
              const act = ov.filter(b => b.ls <= t && b.lf > t);
              if (act.reduce((q, b) => q + b.u, 0) + a.units > cap + 1e-9) { const m = Math.max(...act.map(b => b.ls)); jump = jump == null ? m : Math.min(jump, m); break; }
            }
          }
          const nf = jump == null ? null : c.finishAt(c.idx(jump));
          if (nf == null || nf >= LF[i]) break;
          LF[i] = nf; LS[i] = c.add(nf, -d, true);
        }
        for (const a of assigned[i]) { if (!lateOcc.has(a.res)) lateOcc.set(a.res, []); lateOcc.get(a.res).push({ ls: LS[i], lf: LF[i], u: a.units }); }
      }
    }
    const rawH = S[i] == null ? 0 : (c.idx(LS[i]) - c.idx(S[i])) / Uh;
    TF[i] = rawH < 0 ? 0 : rawH;
    for (const p of fsPred[i]) { pend[p]--; if (pend[p] === 0 && !isHam(p)) ready.push(p); }
  }
  return { ok: true, S, F, LS, LF, TF, start: start0, finish, delay, assigned, links: gen, orderLinks, limitLinks: limLinks, lateFeasible: feas, order, priority: { field: o.field, direction: o.direction, values: fv, own, ...(eff ? { eff } : {}) }, cpm: logic, augmented: aug, options: o, pieces, interruptions, ...(teamInfo.length ? { teams: teamInfo } : {}) };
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
// with every priority-field variant (field x ascending / descending, the same kernel) and keeps the shortest project; a tie keeps the
// first variant in this fixed order. NOT Spider's algorithm: Spider's search scheme is in no export.
// What the exports say (HANDOFF.md): on identical data Advance and Optimization Plus agree on 5 of 6 projects; the one that differs
// (the road, 332.92 h -> 317.14 h, -4.7 %) is exactly the schedule of the variant 'alapStart' ascending, so the variants reproduce it.
// The bridge pair (2135 h -> 1823 h, -14.6 %) is not comparable: the Optimization Plus export has another Prep capacity (8, not 4)
// and a Prior; on that data the plain kernel already reproduces it 36 of 36.
export const DISPATCH_VARIANTS = ['start', 'alapStart', 'asapStart', 'alapFinish', 'asapFinish'].flatMap(field => ['asc', 'desc'].map(direction => ({ field, direction })));
export function bestOfDispatchVariants(net, model, opts = {}) {
  const variants = [];
  let best = null;
  const pc = net.cals[net.options.projCal];
  for (const v of DISPATCH_VARIANTS) {
    const res = solveSpiderRsc(net, model, { ...opts, field: v.field, direction: v.direction });
    if (!res.ok) continue;
    const row = { ...v, name: v.field + (v.direction === 'desc' ? '-' : ''), finish: res.finish, workingUnits: pc.idx(res.finish) - pc.idx(res.start) };
    variants.push(row);
    if (!best || row.workingUnits < best.workingUnits) best = { ...row, res };
  }
  return { ok: !!best, best, variants };
}
