// Spider "Optimization" pass on the minute RSC model: Solvarium's own ordering search ON TOP of the exact Spider dispatch.
//
//   spiderOptimize(net, model, opts)      -> { ok, res, order, priorityValues, workingUnits, workingH, evaluated, seeds, verify, improved }
//   verifySpiderSchedule(net, model, res) -> { ok, problems: [string] }   feasibility of any levelled result on the minute model
//
// What it is: the serial priority-list kernel of spiderRsc.js (solveSpiderRsc) placed with a priority order the search chooses
// (opts.priorityValues = one rank per task), so every start still comes from Spider's rules: effective calendars (activity AND resource
// calendars, lunch shifts), the data date and StartDir floors, link lags in their calendars, capacity = Number, demand = Number x Load / 100,
// crews, teams (ASG-003: team calendar overlap, members from their start lag, shared-volume split, the same helpers the leveller uses), skill pools (first allowed member that fits the whole duration), hammocks after the fact, a start that rolls to the next shift and
// a finish that stays at shift end. The search only decides WHICH eligible activity the kernel places next. It never relaxes a constraint:
// the best schedule is re-checked by verifySpiderSchedule (calendar instants, precedence with lags, floors, capacity per working segment,
// pool members allowed) before it is returned, and a schedule that fails the check is refused (ok: false), never reported.
//
// What it is NOT: Spider's Optimization / Optimization Plus. Spider's search scheme is in no export; this is the same simulated annealing
// over priority orders the AIRL optimiser uses on the day grid (scripts/bench-optim.mjs: fixed seed, fixed evaluation count, never
// wall-clock, so every machine gets the same result). Seeds = the placement orders of the ten dispatch variants (bestOfDispatchVariants);
// the pass can only match or improve on the best variant. RSC Advance (solveSpiderRsc with a priority field) is untouched: it stays the
// parity engine and the default.
//
// Objective: the working time of the project calendar between the first start and the last finish (Spider's project window), ties by the
// mean working index of the finishes (a schedule that finishes its activities earlier on average is preferred among equal windows).
import { mulberry32 } from '../../engine/engine.js';
import { solveSpiderRsc, segmentsOf, capacityAt, calOfRun, teamDemandsOf, teamWeights, DISPATCH_VARIANTS } from './spiderRsc.js';

export const OPT_SEED = 12, OPT_ITERS = 1500;

/** Feasibility of a levelled result on the Spider minute model. Pure check, independent of the kernel's own bookkeeping. */
export function verifySpiderSchedule(net, model, res) {
  const problems = [];
  if (!res || !res.ok) return { ok: false, problems: ['no schedule'] };
  const { tasks, links, cals } = net, n = tasks.length;
  const isHam = (i) => tasks[i].type === 'hammock';
  const calOf = (i) => calOfRun(net, res, i); // the activity calendar joined by the calendars of its teams (ASG-003), as the leveller placed it
  const teamsOpt = res.options && res.options.teams, teamOf = (i) => (tasks[i].status !== 'Complete' && durOf(i) > 0 ? teamDemandsOf(teamsOpt, model, tasks[i].code) : null);
  const lagCal = (l) => (l.cal && cals[l.cal]) || cals[net.options.projCal] || calOf(l.from);
  const shift = (v, lag, c) => (lag ? c.add(v, lag, false) : v);
  const durOf = (i) => Math.max(0, res.options && res.options.dur && i in res.options.dur ? res.options.dur[i] : tasks[i].dur);
  const iso = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
  const segsOf = new Array(n).fill(null);
  // progress, the kernel's rules (spiderRsc.js solveSpiderRsc): a Complete activity keeps its actual dates and takes no logic, floor or duration;
  // the remaining work of an Active one ignores its FS / SS predecessors, and an SS / SF successor of it anchors on its actual start (review F102)
  const startOf = (l) => (tasks[l.from].status === 'Active' && tasks[l.from].actStart != null && !l.fromRem ? tasks[l.from].actStart : res.S[l.from]);
  for (let i = 0; i < n; i++) {
    if (isHam(i)) continue;
    const S = res.S[i], F = res.F[i], c = calOf(i), dd = durOf(i);
    if (S == null || F == null) { problems.push(`${tasks[i].code}: not placed`); continue; }
    if (tasks[i].status === 'Complete' && tasks[i].actEnd != null) {
      if (S !== (tasks[i].actStart ?? tasks[i].actEnd) || F !== tasks[i].actEnd) problems.push(`${tasks[i].code}: complete, but ${iso(S)} / ${iso(F)} are not its actual dates`);
      continue;
    }
    // floors: the data date and StartDir
    let floor = net.dataDate; for (const k of tasks[i].cstr || []) if (k.type === 'CS_MSOA' && k.t != null) floor = Math.max(floor, k.t);
    if (S < floor) problems.push(`${tasks[i].code}: starts ${iso(S)} before its floor ${iso(floor)}`);
    if (dd > 0) {
      const segs = res.pieces && res.pieces[i] ? res.pieces[i] : segmentsOf(c, c.startAt(c.idx(S)), dd);
      // calendar: the start is a working instant of the effective calendar, the finish is the end of the dd-th working unit
      if (c.startAt(c.idx(S)) !== S) problems.push(`${tasks[i].code}: start ${iso(S)} is not a working instant of its calendar`);
      const want = segs.reduce((s, [a, b]) => s + Math.floor((b - a) / c.unit), 0);
      if (want !== dd) problems.push(`${tasks[i].code}: ${want} working units booked, duration ${dd}`);
      if (segs.length && (segs[0][0] !== S || segs[segs.length - 1][1] !== F)) problems.push(`${tasks[i].code}: finish ${iso(F)} is not the end of its ${dd} working units from ${iso(S)}`);
      segsOf[i] = segs;
    } else if (F !== S) problems.push(`${tasks[i].code}: a milestone with start ${iso(S)} and finish ${iso(F)}`);
    // precedence with lags, in working units of the successor's calendar (FF / SF bind the finish)
    for (const l of links) {
      if (l.to !== i || isHam(l.from) || (tasks[i].status === 'Active' && (l.type === 'FS' || l.type === 'SS'))) continue;
      const base = l.type === 'FS' || l.type === 'FF' ? res.F[l.from] : startOf(l);
      if (base == null) continue;
      const x = shift(base, l.lag, lagCal(l));
      const okLink = l.type === 'FF' || l.type === 'SF' ? c.idx(F) >= c.idx(x) : c.idx(S) >= c.idx(x);
      if (!okLink) problems.push(`${tasks[i].code}: ${l.type} link from ${tasks[l.from].code} (lag ${l.lag || 0}) not respected (${iso(S)} / ${iso(F)} vs ${iso(x)})`);
    }
  }
  // capacity per resource, over every working segment of every occupant (occupancy 'work': an activity uses a resource only while it works)
  const occ = new Map();
  for (let i = 0; i < n; i++) {
    if (isHam(i) || durOf(i) <= 0) continue;
    const dem = model.demands.get(tasks[i].code) || { fixed: [], pools: [] }, tm = teamOf(i), fixedD = tm ? tm.fixed : dem.fixed; // teams: their members replace the demands of the activity
    const booked = res.assigned && res.assigned[i] ? res.assigned[i] : fixedD;
    // every fixed demand is booked with its units, every pool demand with an allowed member
    for (const a of fixedD) if (!booked.some(b => b.res === a.res && !b.pool && Math.abs(b.units - a.units) < 1e-9)) problems.push(`${tasks[i].code}: fixed demand ${a.res} x ${a.units} not booked`);
    for (const p of dem.pools) { // review F112: a pool demand may be spread over several distinct members; together they book its units
      const bs = booked.filter(x => x.pool === p.pool);
      if (!bs.length) problems.push(`${tasks[i].code}: skill pool ${p.pool} not booked`);
      for (const b of bs) if (!p.allowed.includes(b.res)) problems.push(`${tasks[i].code}: pool ${p.pool} member ${b.res} is not allowed`);
      if (bs.length > 1 && (new Set(bs.map(b => b.res)).size < bs.length || Math.abs(bs.reduce((s, b) => s + b.units, 0) - p.units) > 1e-9)) problems.push(`${tasks[i].code}: pool ${p.pool} members ${bs.map(b => b.res + ' x ' + b.units).join(', ')} do not book its ${p.units} units once each`);
    }
    for (const b of booked) {
      if (!occ.has(b.res)) occ.set(b.res, []);
      // a variable assignment books the units of each of its steps (RCS-014), anything else its flat units over the whole activity
      if (b.steps) for (const st of b.steps) occ.get(b.res).push({ i, u: st.u, segs: (segsOf[i] || []).map(([a, e]) => [Math.max(a, st.s), Math.min(e, st.f)]).filter(([a, e]) => e > a) });
      else if (b.lag > 0) { const c = calOf(i); occ.get(b.res).push({ i, u: b.units, segs: b.lag < durOf(i) ? segmentsOf(c, c.startAt(c.idx(res.S[i]) + b.lag), durOf(i) - b.lag) : [] }); } // a team books from its start lag to the finish
      else occ.get(b.res).push({ i, u: b.units, segs: segsOf[i] || [] });
    }
    // shared volume: the share of every team is the one the F51 rule gives (teamWeights), and the shares add up to the volume
    if (tm && tm.volume > 0 && res.teams && res.teams[i]) {
      const w1 = teamWeights(tm.ordered, durOf(i)), tot = w1.reduce((q, v) => q + v, 0);
      if (tot > 0) res.teams[i].forEach((x, k) => { const want = tm.volume * w1[k] / tot; if (Math.abs((x.share || 0) - want) > 1e-9 * Math.max(1, tm.volume)) problems.push(`${tasks[i].code}: team ${x.id} has volume share ${x.share}, the rule gives ${want}`); });
    }
  }
  for (const [rc, list] of occ) {
    const r = model.resources.get(rc); if (!r) { problems.push(`unknown resource ${rc}`); continue; }
    if (!r.use) continue; // f_UseInSched = No: unlimited
    const pts = new Set(); for (const o of list) for (const [a, b] of o.segs) { pts.add(a); pts.add(b); }
    for (const p of r.avail || []) { pts.add(p.s); pts.add(p.f); } // the Number changes at the edges of an availability period
    const P = [...pts].sort((a, b) => a - b);
    for (let k = 0; k + 1 < P.length; k++) {
      const l = P[k], rr = P[k + 1];
      let load = 0; const who = [];
      for (const o of list) if (o.segs.some(([a, b]) => a < rr && b > l)) { load += o.u; who.push(tasks[o.i].code); }
      const cap = capacityAt(r, l);
      if (load > cap + 1e-9) { problems.push(`resource ${rc}: ${load} of ${cap} at ${iso(l)} (${who.join(', ')})`); break; }
    }
  }
  return { ok: !problems.length, problems };
}

/** The search. opts: { seed = 12, iters = 1500, kernel = {} (options handed to solveSpiderRsc: resourceDependencies, occupancy, dur ...),
 *  shouldStop = (iteration, evaluated) => boolean (RCS-011: the caller's time budget or Cancel; the kernel reads no clock, NFR-004. When it answers true the
 *  search ends and the best schedule found so far is returned with stopped: true; a count-based hook keeps the run deterministic) } */
export function spiderOptimize(net, model, opts = {}) {
  const seed = opts.seed ?? OPT_SEED, iters = opts.iters ?? OPT_ITERS, kernel = { ...(opts.kernel || {}), optim: true };
  if (!net.options || net.options.profile !== 'spider') return { ok: false, error: 'a Spider net (networkFromSpider) is required' };
  const { tasks } = net, n = tasks.length, pc = net.cals[net.options.projCal], U = 3600000 / net.unit;
  const real = []; for (let i = 0; i < n; i++) if (tasks[i].type !== 'hammock') real.push(i);
  if (!real.length) return { ok: false, error: 'nothing to level' };
  const rankOf = (order) => { const v = new Array(n).fill(0); order.forEach((i, k) => { v[i] = k; }); return v; };
  const evalOrder = (order) => {
    const res = solveSpiderRsc(net, model, { ...kernel, priorityValues: rankOf(order) });
    if (!res.ok) return null;
    const units = pc.idx(res.finish) - pc.idx(res.start);
    let sum = 0; for (const i of real) sum += pc.idx(res.F[i]);
    return { order, res, units, score: units + (sum / real.length) / (units + 1) * 1e-3 };
  };
  // seeds: the placement orders of the dispatch variants (each exactly reproducible by its ranks)
  const seeds = [];
  for (const v of DISPATCH_VARIANTS) {
    const r = solveSpiderRsc(net, model, { ...kernel, field: v.field, direction: v.direction });
    if (!r.ok) continue;
    const e = evalOrder(r.order.slice());
    if (e) seeds.push({ name: v.field + (v.direction === 'desc' ? '-' : ''), units: e.units, e });
  }
  if (!seeds.length) return { ok: false, error: 'no dispatch variant could be levelled' };
  // ASSUMED (COMBO01 / COMBO02 optplus keep the order of the configured priority, AlapStart): among equal results the run's own priority field comes first, so the search leaves it only for a strictly better order
  const pref = seeds.findIndex(s => s.name === (opts.field || 'start') + (opts.direction === 'desc' ? '-' : ''));
  if (pref > 0) seeds.unshift(...seeds.splice(pref, 1));
  seeds.sort((a, b) => a.e.score - b.e.score);
  const base = seeds[0];
  let best = base.e, cur = base.e, evaluated = seeds.length, stopped = false;
  const rnd = mulberry32(seed);
  const span0 = Math.max(1, best.units);
  let T = Math.max(1, span0 * 0.06);
  const cool = Math.pow(0.02 / T, 1 / Math.max(1, iters));
  // the activities worth moving: those a resource delayed and the chain that ends at the finish; falls back to every activity
  const pool = (e) => { const out = []; for (const i of real) { const d = e.res.delay[i]; if (d && d.kind === 'resource') out.push(i); if (e.res.F[i] === e.res.finish) out.push(i); } return out.length ? out : real; };
  for (let it = 0; it < iters; it++) {
    if (opts.shouldStop && opts.shouldStop(it, evaluated)) { stopped = true; break; }
    const ord = cur.order.slice(), idx = new Map(ord.map((i, k) => [i, k]));
    const cand = pool(cur), a = cand[Math.floor(rnd() * cand.length)], i = idx.get(a);
    const roll = rnd();
    if (roll < 0.55) { const w = Math.max(2, Math.floor(ord.length * 0.25)); const j = Math.max(0, Math.min(ord.length - 1, i + Math.floor((rnd() * 2 - 1) * w))); const [x] = ord.splice(i, 1); ord.splice(j, 0, x); }
    else if (roll < 0.85) { const b = cand[Math.floor(rnd() * cand.length)], j = idx.get(b); [ord[i], ord[j]] = [ord[j], ord[i]]; }
    else { const j = Math.min(ord.length - 1, i + 1); [ord[i], ord[j]] = [ord[j], ord[i]]; }
    const e = evalOrder(ord); evaluated++;
    if (!e) { T *= cool; continue; }
    const dE = e.score - cur.score;
    if (dE <= 0 || rnd() < Math.exp(-dE / T)) cur = e;
    if (e.score < best.score - 1e-12) best = e;
    T *= cool;
  }
  // the best order replays identically through the kernel, and the schedule passes the independent feasibility check
  const replay = evalOrder(best.order.slice());
  const same = replay && replay.units === best.units && real.every(i => replay.res.S[i] === best.res.S[i] && replay.res.F[i] === best.res.F[i]);
  let verify = verifySpiderSchedule(net, model, best.res), fallback = null;
  if (!same) return { ok: false, error: 'the best order does not replay identically', verify };
  if (!verify.ok) { // review F102: give the best dispatch variant that passes the check rather than no plan; say why
    const s = seeds.find(x => verifySpiderSchedule(net, model, x.e.res).ok);
    if (!s) return { ok: false, error: 'the best schedule fails the feasibility check: ' + verify.problems.slice(0, 3).join(' | '), verify };
    fallback = { variant: s.name, problems: verify.problems.slice(0, 3) };
    best = s.e; verify = verifySpiderSchedule(net, model, best.res);
  }
  return {
    fallback,
    ok: true, res: best.res, order: best.order.slice(), priorityValues: rankOf(best.order), workingUnits: best.units, workingH: best.units / U,
    evaluated, stopped, seed, iters, seeds: seeds.map(s => ({ name: s.name, workingUnits: s.units, workingH: s.units / U })), base: base.name, baseWorkingH: base.units / U,
    improved: best.units < base.units, verify,
  };
}
