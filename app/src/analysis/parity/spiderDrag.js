// Activity DRAG in hours on the Spider minute CPM (net.options.profile === 'spider', built by networkFromSpider).
//
//   computeSpiderDrag(net, { calendar, only, adjust }) -> { ok, calendar, finish, base, hours[], days[], meanDay[] }
//   solveSpiderAdjusted(net, { dur })                   -> the Spider CPM result with duration adjustment applied (see rule 4)
//
// Drag is REMOVAL drag, as Spider computes it (f_DRAGH / f_DRAGD of a withCPD export): set the activity's duration to 0, re-run the CPM,
// drag = how much the project FINISH moves earlier. The rules below were settled on the owner's Spider exports (golden gate,
// scripts/test-spider-golden.mjs; per-sample match rates in HANDOFF.md, 'Spider golden gate and drag'):
//   1. The unit is the working hour of the DRAG CALENDAR: the activity's own calendar (default, `calendar: 'activity'`; its own Calen
//      WITHOUT the calendars of its resources), the project calendar, or clock hours ('24h'). days = hours / MeanWorkDay of that calendar
//      (24 for '24h'). Evidence: a 16 h activity in sample e (spider-client-e) lasts 16 h on a 7 h/day effective calendar and drags 18 h = 2.25 d of the 8 h/day
//      calendar; an 80 h activity drags 91 h = 11.375 d (Spider's own 'DRAG/Dur (%)' field shows 112.5 % and 113.75 %).
//   2. Not capped at the activity's duration and signed. A removal can move the finish later: a milestone left by the removal sits at the
//      FF bound of its predecessor and its SS successors start later (1 km road: snb -19.67 h, stb -6.56 h, blb -4.17 h, srf -5.22 h, 17 / 17).
//      The cap 'drag <= duration' that earlier notes assumed never binds in any export and is refuted in hours of the effective calendar.
//   3. A volume lag ('% of volume', 'Unit of volume') is a share of its reference activity's CURRENT duration (predecessor for FS / SS,
//      successor for FF / SF): zeroing the reference zeroes the lag (net link fields volK / volRef). With fixed lags the 1 km road
//      matches 10 / 17, with them 17 / 17.
//   4. Duration adjustment: an activity flagged f_Adjusted with BOTH a start-side (FS / SS) and a finish-side (FF / SF) predecessor is
//      stretched between them: its duration is the working time between the start bound and the finish bound, never below its workload
//      at the highest load (task.spider.minDurH; ASSUMED: without a workload, never below its own stored duration). On the plan it equals DurPlan (Duration Adjustment export: activity 2, 64 h = the window).
//      After a removal upstream the window shrinks and so does the activity: that is why Spider drags activities 1 and 3 of that export
//      8 h each and activity 2 nothing (plain removal gives 0 / -56 / 0). `adjust: false` switches the stretch off.
//   5. Hammocks and milestones (zero duration) have drag 0; a hammock never drives, the finish ignores it.
// Reads solveTimeCpm only (solveSpiderCpm is untouched); the day-grid engine (engine.js computeDragTable) is not involved.
import { solveTimeCpm } from './timeCpm.js';

export function makeSpiderSolver(net, { adjust = true } = {}) {
  const { tasks, cals } = net, o = net.options || {}, U = 3600000 / net.unit;
  const work = { ...net, links: net.links.map(l => ({ ...l })), _prep: undefined }; // own link objects: lags are rewritten per run, the prepared order is built once
  const volLinks = []; work.links.forEach((l, k) => { if (l.volK != null) volLinks.push(k); });
  const isHam = (i) => tasks[i].type === 'hammock';
  const hasStart = new Set(), hasFinish = new Set();
  for (const l of net.links) { if (isHam(l.from) || isHam(l.to)) continue; (l.type === 'FS' || l.type === 'SS' ? hasStart : hasFinish).add(l.to); }
  const adjList = [];
  if (adjust) tasks.forEach((t, i) => { if (t.spider && t.spider.adjusted && !isHam(i) && hasStart.has(i) && hasFinish.has(i)) adjList.push(i); });
  const predOf = adjList.length ? adjList.map(i => work.links.filter(l => l.to === i && !isHam(l.from))) : [];
  const dir = (i) => { for (const k of tasks[i].cstr || []) if (k.type === 'CS_MSOA' && k.t != null) return k.t; return null; };
  const lagCal = (l) => (l.cal && cals[l.cal]) || cals[o.projCal] || cals[tasks[l.from].cal];
  const shift = (v, lag, c) => (lag ? c.add(v, lag, false) : v);

  const run = (dur, lite) => { // lite: the removal re-solves of the drag loop only read dates and the finish, never a float (SCH-005)
    for (const k of volLinks) { const l = work.links[k]; if (l.volRef in dur) l.lag = Math.round(l.volK * dur[l.volRef]); else l.lag = net.links[k].lag; }
    return solveTimeCpm(work, lite ? { dur, floats: false } : { dur });
  };
  // removed: index whose duration was forced to 0 by the caller (a removed stretched activity has no workload left, floor 0)
  const solve = (over = {}, removed = null) => {
    const dur = { ...(over.dur || {}) };
    let res = run(dur, removed != null);
    for (let it = 0; res.ok && adjList.length && it <= adjList.length + 1; it++) {
      let changed = false;
      adjList.forEach((i, n) => {
        const c = cals[tasks[i].cal];
        let sb = c.idx(net.dataDate), fb = null; const sDir = dir(i); if (sDir != null) sb = Math.max(sb, c.idx(sDir));
        for (const l of predOf[n]) {
          if (res.ES[l.from] == null) continue;
          const w = c.idx(shift(l.type === 'FS' || l.type === 'FF' ? res.EF[l.from] : res.ES[l.from], l.lag, lagCal(l)));
          if (l.type === 'FS' || l.type === 'SS') sb = Math.max(sb, w); else fb = fb == null ? w : Math.max(fb, w);
        }
        // ASSUMED: no workload (no resource assignment) = no known shortest duration, so the activity never goes below its own stored one (no source says it can shrink to nothing)
        const floor = i === removed ? 0 : tasks[i].spider.minDurH ? Math.round(tasks[i].spider.minDurH * U) : tasks[i].dur;
        const want = Math.max(floor, fb == null ? 0 : fb - sb);
        const cur = i in dur ? dur[i] : tasks[i].dur;
        if (want !== cur) { dur[i] = want; changed = true; }
      });
      if (!changed) break;
      res = run(dur, removed != null);
    }
    return res;
  };
  return { solve, work, U };
}

export function solveSpiderAdjusted(net, over = {}) { return makeSpiderSolver(net).solve(over); }

export function computeSpiderDrag(net, opts = {}) {
  const calendar = opts.calendar || 'activity', { tasks, cals, calMeta } = net, U = 3600000 / net.unit;
  const S = makeSpiderSolver(net, { adjust: opts.adjust !== false });
  const base = S.solve({});
  const n = tasks.length, hours = new Array(n).fill(null), days = new Array(n).fill(null), meanDay = new Array(n).fill(null);
  if (!base.ok) return { ok: false, error: base.error, loops: base.loops, calendar, finish: null, base, hours, days, meanDay };
  const only = opts.only ? new Set(opts.only) : null;
  // backward run with a target (SCH-002; probes MODE02_cpm_bwd, RSC33_rsc_backward cpm_bwd): the finish is pinned, so the drag is how far the project START moves later when the activity is
  // removed, counted from the data date (ASSUMED reading: exports 64 / 64 h and 56 / 48 / 56 h; "forward removal drag + the slack to the target" gives the same numbers on both)
  const back = net.options.direction === 'backward' && net.options.targetFinish != null;
  const startOf = (r) => Math.min(...tasks.map((t, i) => (t.type === 'hammock' || t.status === 'Complete' || t.status === 'Active' || r.LS[i] == null ? Infinity : r.LS[i])));
  const projCal = net.options && net.options.projCal;
  const calOf = (i) => (calendar === 'project' ? projCal : tasks[i].ownCal || tasks[i].cal);
  for (let i = 0; i < n; i++) {
    if (only && !only.has(i)) continue;
    const t = tasks[i];
    const key = calendar === '24h' ? null : calOf(i), c = key ? cals[key] : null;
    meanDay[i] = calendar === '24h' ? 24 : (calMeta && calMeta[key] && calMeta[key].hoursPerDay) || 8;
    if (t.type === 'hammock' || t.type === 'loe' || t.type === 'wbs' || !(t.dur > 0) || base.ES[i] == null) { hours[i] = 0; days[i] = 0; continue; }
    // speed option: an activity with float is not re-solved. Exact on every Spider export tried (all non-critical activities drag 0 there);
    // not provable in general (an FF milestone left by a removal can push an SS successor later than the float), so it is opt-in.
    if (opts.criticalOnly && base.TF[i] > (net.options.criticalUnits || 0)) { hours[i] = 0; days[i] = 0; continue; }
    const r = S.solve({ dur: { [i]: 0 } }, i);
    if (!r.ok) { hours[i] = null; continue; }
    const [a, b] = back ? [startOf(r), net.dataDate] : [base.finish, r.finish];
    const h = calendar === '24h' ? (a - b) / 3600000 : (c.idx(a) - c.idx(b)) / U;
    hours[i] = back ? Math.max(0, h) : h; // backward: a target before the data date is infeasible, Spider shows no negative drag (ASSUMED, no probe)
    days[i] = hours[i] / meanDay[i];
  }
  return { ok: true, calendar, finish: base.finish, base, hours, days, meanDay };
}
