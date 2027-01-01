// Monte Carlo suite (T-45-11, WP4 / US-MC01): zero-variance equality, seed repeatability, the typed-array CPM kernel
// against solveCPM, block seeding and the worker pool (results independent of the worker count), streaming results,
// the iteration defaults, and a real 10,000-iteration x 5,000-activity timing run. Usage: npm run test:montecarlo
// (MC_BIG=1 adds the 100,000 x 5,000 memory run, about a minute; MC_WORKERS=n sets the pool size, default min(cores, 8)).
import os from 'node:os';
import { datasets, solveCPM, makeCalendar } from '../src/engine/engine.js';
import { simulate, simulateSteps, createRunner, prepare, BLOCK, hourEvery, streamFingerprint, HOUR_FULL_BUDGET, HOUR_KERNEL_BUDGET } from '../src/analysis/risk/mc.js';
import { buildKernel } from '../src/analysis/risk/cpmKernel.ts';
import { percentiles } from '../src/analysis/risk/sensitivity.ts';
import { blockSeed } from '../src/analysis/risk/sample.ts';
import { runFingerprint } from '../src/analysis/risk/fingerprint.ts';
import { startSimulation, DEFAULT_ITERATIONS, MIN_ITERATIONS, MAX_ITERATIONS, LOW_ITERATIONS, clampIterations, iterationAdvice, estimateSeconds } from '../src/analysis/risk/mcPool.ts';
import { stressProject, triInputs } from '../src/analysis/risk/benchmark.ts';
import { randomProject, randomCfg, plainResult, firstDiff, kernelEqualsEngine, nodeWorkers, rngf } from './mc-lib.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const tri = P => Object.fromEntries(P.activities.filter(a => a.dur >= 3).map(a => [a.id, { o: Math.round(a.dur * 0.9), ml: a.dur, p: Math.round(a.dur * 1.4), dist: 'tri' }]));
const P = datasets.construction();
const workers = Math.max(1, +process.env.MC_WORKERS || Math.min(os.cpus().length, 8));

console.log('zero variance');
{ const flat = Object.fromEntries(P.activities.map(a => [a.id, { o: a.dur, ml: a.dur, p: a.dur, dist: 'tri' }]));
  const det = solveCPM(P), r = simulate(P, { inputs: flat }, { iterations: 200, seed: 5 });
  ok(r.ok && r.tracked.every((id, k) => r.finish[k].every(f => f === det.EF[id])), `O = ML = P on every activity → every iteration finishes on the deterministic CPM finish (${det.EF[r.tracked[0]]})`); }

console.log('seed repeatability');
{ const inputs = tri(P), a = simulate(P, { inputs }, { iterations: 500, seed: 42 }), b = simulate(P, { inputs }, { iterations: 500, seed: 42 }), c = simulate(P, { inputs }, { iterations: 500, seed: 43 });
  ok(JSON.stringify(a.finish) === JSON.stringify(b.finish) && JSON.stringify(percentiles(a, 0)) === JSON.stringify(percentiles(b, 0)) && a.fingerprint === b.fingerprint, 'same seed → same histogram draws, P-values and fingerprint');
  ok(c.fingerprint !== a.fingerprint, 'another seed → another fingerprint'); }

console.log('hour-resolution CPM per iteration (T-45-07)');
{ const { simulateSteps, runBlock } = await import('../src/analysis/risk/mc.js');
  const { analysisDates } = await import('../src/analysis/parity/api.ts');
  const H = { hours: true, startDate: '2026-10-05' };
  const flat = Object.fromEntries(P.activities.map(a => [a.id, { o: a.dur, ml: a.dur, p: a.dur, dist: 'tri' }]));
  const z = simulate(P, { inputs: flat }, { iterations: 100, seed: 5, ...H });
  const gantt = analysisDates({ project: P, startDate: '2026-10-05' }).finish; // the deterministic analysis CPM finish
  ok(z.hours && z.hours.finish.every(f => f === z.hours.det) && Math.floor(z.hours.det / 3600000) === Math.floor(gantt / 3600000), 'zero uncertainty: every iteration finishes on the deterministic CPM finish to the hour (' + new Date(z.hours.det).toISOString().slice(0, 16) + ')');
  const inputs = tri(P), a = simulate(P, { inputs }, { iterations: 300, seed: 42, ...H }), b = simulate(P, { inputs }, { iterations: 300, seed: 42, ...H }), c = simulate(P, { inputs }, { iterations: 300, seed: 43, ...H });
  ok(JSON.stringify(a.hours.finish) === JSON.stringify(b.hours.finish) && a.fingerprint === b.fingerprint && c.fingerprint !== a.fingerprint, 'hour finishes repeat with the seed and enter the fingerprint');
  ok(new Set(a.hours.finish.map(t => new Date(t).getUTCHours())).size > 2, 'sampled finishes land on different hours of the working day, not only on day ends');
  const g = simulateSteps(P, { inputs }, { iterations: 300, seed: 42, ...H });
  let r = g.next(), k = 0;
  while (!r.done) r = g.next(++k >= 120 ? 'stop' : undefined);
  const part = r.value;
  ok(part.cancelled && part.cancelled.at === 120 && part.cancelled.of === 300 && part.iterations === 120 && JSON.stringify(part.finish[0]) === JSON.stringify(a.finish[0].slice(0, 120)) && part.hours.finish.length === 120, 'cancel at 120 of 300 keeps the 120 iterations done, labelled cancelled');
  ok(runBlock(P) === null, 'a clean schedule may run');
  const open = runBlock({ ...P, activities: [...P.activities, { id: 'X9', name: 'dangling', dur: 2, preds: [{ id: P.activities[0].id, type: 'FS', lag: 0 }], req: {} }] });
  ok(open && open.code === 'open' && open.ids.includes('X9'), 'an open end blocks Run and names the activity');
  const loopP = { ...P, activities: P.activities.map((a, i) => (i === 0 ? { ...a, preds: [...a.preds, { id: P.activities[P.activities.length - 1].id, type: 'FS', lag: 0 }] } : a)) };
  ok((runBlock(loopP) || {}).code === 'loop', 'a logic loop blocks Run');
  ok((runBlock({ ...P, calendars: {} }) || {}).code === 'nocal', 'no calendar blocks Run'); }

console.log('block seeding: the draws of an iteration depend on (seed, iteration), not on the split');
{ ok(blockSeed(7, 0) === 7 && blockSeed(0, 0) === 1, 'block 0 keeps the plain seed (a run of one block draws what the single-stream sampler drew)');
  ok([1, 42, 99999].every(sd => new Set(Array.from({ length: 4000 }, (_, b) => blockSeed(sd, b))).size === 4000) && blockSeed(42, 3) !== blockSeed(43, 3), 'block seeds are distinct per block and per seed');
  const inputs = tri(P), a = simulate(P, { inputs }, { iterations: 3 * BLOCK, seed: 9 }), b = simulate(P, { inputs }, { iterations: BLOCK, seed: 9 }), c = simulate(P, { inputs }, { iterations: 2 * BLOCK + 7, seed: 9 });
  ok(JSON.stringify(a.finish[0].slice(0, BLOCK)) === JSON.stringify(b.finish[0]) && JSON.stringify(c.finish[0].slice(0, 2 * BLOCK + 7)) === JSON.stringify(a.finish[0].slice(0, 2 * BLOCK + 7)), `the first ${BLOCK} iterations are the same in a ${BLOCK}- and a ${3 * BLOCK}-iteration run, and a longer run never changes an earlier iteration`); }

console.log('typed-array CPM kernel = solveCPM (same seed → identical finishes, criticality, percentiles, paths, costs)');
{ const full = { events: true, groups: true, branches: true, weather: true, cost: true };
  // the construction demo with the plain ranges, then with every risk feature on
  let r = kernelEqualsEngine(P, { inputs: tri(P) }, { iterations: 600, seed: 42 });
  ok(r.ok, 'construction demo, ranges only, 600 iterations (' + (r.why || r.fingerprint) + ')');
  { const cfg = { inputs: tri(P), events: [{ id: 'E1', acts: ['A10', 'A11'], prob: 0.5, o: 1, ml: 3, p: 6, cost: 10 }], groups: [{ id: 'G1', acts: ['A25', 'A26'], rho: 0.8 }], branches: [{ id: 'B1', name: 'rework', prob: 0.3, after: 'A20', o: 2, ml: 4, p: 9 }], weather: { acts: ['A18', 'A28'], monthly: Array(12).fill(0.6), allowanceWd: 3, treatment: 'claimable', day0Month: 6 }, cost: { items: { A10: { timeDep: 5, fixed: 3 }, A11: { timeDep: 4, fixed: 0 } } } };
    r = kernelEqualsEngine(P, cfg, { iterations: 600, seed: 7, hours: true, startDate: '2026-10-05' });
    ok(r.ok, 'construction demo with events, correlation, a branch, weather, cost and hour resolution (' + (r.why || r.fingerprint) + ')'); }
  let bad = [], used = new Set();
  const feats = [];
  for (let sd = 1; sd <= 30; sd++) {
    const opt = { progress: sd % 2 === 0, cstr: sd % 3 !== 0, events: sd % 2 === 1 || sd % 5 === 0, groups: sd % 5 === 0, branches: sd % 7 === 0, weather: sd % 4 === 1, cost: sd % 3 === 1 };
    const Pr = randomProject(sd, 30 + (sd % 9) * 25, opt), cfg = randomCfg(Pr, sd, opt);
    const k = kernelEqualsEngine(Pr, cfg, { iterations: BLOCK + 20 + (sd % 3) * 40, seed: sd, hours: sd % 10 === 0, startDate: '2026-10-05' });
    for (const f of Object.keys(opt)) if (opt[f]) used.add(f);
    if (!k.ok) bad.push('seed ' + sd + ': ' + k.why);
  }
  ok(!bad.length, `30 random networks (all four link types, lags both ways, calendars with exceptions, progress, date constraints, ${[...used].join(' / ')}) → identical results across two blocks${bad.length ? ' · ' + bad.slice(0, 3).join('; ') : ''}`);
  // the kernel itself, durations drawn at random per solve: dates and the critical set against solveCPM
  { let diff = 0, solves = 0, kernels = 0;
    for (let sd = 41; sd <= 52; sd++) {
      const Pr = randomProject(sd, 60 + sd, { progress: sd % 2 === 0, cstr: true }), prep = prepare(Pr, { inputs: {} }), K = buildKernel(prep.project);
      if (!K.ok) { diff++; continue; }
      kernels++;
      const acts = prep.project.activities, r = rngf(sd * 13), D = new Int32Array(acts.length), REM = new Int32Array(acts.length);
      for (let rep = 0; rep < 25; rep++) {
        const ov = {};
        acts.forEach((a, i) => { D[i] = a.dur; REM[i] = a.remain == null ? -1 : a.remain; if (r() < 0.4 && a.status !== 'Active') { D[i] = Math.max(0, a.dur + Math.floor(r() * 7) - 2); ov[a.id] = D[i]; } if (a.status === 'Active' && r() < 0.5) REM[i] = Math.floor(r() * 9); });
        const saved = acts.map(a => a.remain);
        acts.forEach((a, i) => { if (a.status === 'Active' && REM[i] >= 0) a.remain = REM[i]; });
        const res = solveCPM(prep.project, { durOverride: ov });
        acts.forEach((a, i) => { a.remain = saved[i]; });
        K.solve(D, REM); solves++;
        acts.forEach((a, i) => { if (res.ES[a.id] !== K.ES[i] || res.EF[a.id] !== K.EF[i] || res.S[a.id] !== K.S[i] || res.F[a.id] !== K.F[i] || res.critical.has(a.id) !== !!K.crit[i]) diff++; });
      }
    }
    ok(kernels === 12 && diff === 0, `kernel solves: ${solves} random-duration solves on 12 networks, ES / EF / S / F and the critical set equal solveCPM on every activity`); }
}

console.log('per-operation weather (US-WW01) and the indirect rate (US-CRA01) in the iteration loop');
{ const season = Array.from({ length: 12 }, (_, i) => 0.2 + 0.05 * i), flat = Array(12).fill(0.6);
  const wxc = { acts: ['A18', 'A28'], perAct: { A18: season, A28: flat }, allowanceAct: { A18: 2, A28: 0 }, treatment: 'included', day0Month: 6 };
  const cfg = { inputs: tri(P), weather: wxc, cost: { items: { A10: { timeDep: 5, fixed: 3 }, A11: { timeDep: 4, fixed: 0 } }, indirect: { ratePerWeek: 7, endId: 'A29', detWeeks: 10 } } };
  let r = kernelEqualsEngine(P, cfg, { iterations: 600, seed: 7, hours: true, startDate: '2026-10-05' });
  ok(r.ok, 'per-operation weather (month at the sampled start, own allowance) and the indirect rate: kernel and solveCPM give identical results (' + (r.why || r.fingerprint) + ')');
  r = kernelEqualsEngine(P, { ...cfg, weather: { ...wxc, startMonth: 'planned' } }, { iterations: 600, seed: 7 });
  ok(r.ok, 'the planned-start month mode is equal on both engine paths too');
  // randomised networks with per-operation weather and indirect cost
  { const bad = [];
    for (let sd = 61; sd <= 68; sd++) {
      const Pr = randomProject(sd, 50 + sd, { progress: sd % 2 === 0, cstr: sd % 3 !== 0 }), cf = randomCfg(Pr, sd, { events: true });
      const ids = Pr.activities.filter(a => a.dur > 0 && a.status !== 'Complete').slice(0, 3).map(a => a.id);
      cf.weather = { acts: ids, perAct: Object.fromEntries(ids.map((id, i) => [id, Array.from({ length: 12 }, (_, m) => 0.3 + 0.05 * ((m + i) % 12))])), treatment: sd % 2 ? 'claimable' : 'included', day0Month: sd % 12 };
      cf.cost = { items: Object.fromEntries(ids.map(id => [id, { timeDep: 3, fixed: 1 }])), indirect: { ratePerWeek: 5, detWeeks: 12 } };
      const k = kernelEqualsEngine(Pr, cf, { iterations: BLOCK + 30, seed: sd });
      if (!k.ok) bad.push('seed ' + sd + ': ' + k.why);
    }
    ok(!bad.length, 'eight random networks with per-operation weather and indirect cost: identical across engines' + (bad.length ? ' · ' + bad[0] : '')); }
  // indirect: with no uncertainty every iteration pays rate x (finish of the end activity - data date) / 7 on top of the items
  { const flat0 = Object.fromEntries(P.activities.map(a => [a.id, { o: a.dur, ml: a.dur, p: a.dur, dist: 'tri' }])), det = solveCPM(P);
    const base = simulate(P, { inputs: flat0, cost: { items: { A10: { timeDep: 5, fixed: 3 } } } }, { iterations: 30, seed: 2 });
    const ind = simulate(P, { inputs: flat0, cost: { items: { A10: { timeDep: 5, fixed: 3 } }, indirect: { ratePerWeek: 14, endId: 'A29' } } }, { iterations: 30, seed: 2 });
    const want = 14 * (det.EF.A29 - (P.dataDate | 0)) / 7;
    ok(ind.hasCost && ind.cost.every((c, i) => Math.abs(c - base.cost[i] - want) < 1e-9) && ind.costParts.time.every((t, i) => Math.abs(t - base.costParts.time[i] - want) < 1e-9) && want > 0, `the indirect rate adds rate x duration in weeks to the time-dependent cost of every iteration (${want.toFixed(2)})`);
    const noRate = simulate(P, { inputs: flat0, cost: { items: { A10: { timeDep: 5, fixed: 3 } }, indirect: { ratePerWeek: 0 } } }, { iterations: 30, seed: 2 });
    ok(JSON.stringify(noRate.cost) === JSON.stringify(base.cost), 'a blank indirect rate adds nothing (missing, never 0 charged)');
    const onlyInd = simulate(P, { inputs: flat0, cost: { items: {}, indirect: { ratePerWeek: 14, endId: 'A29' } } }, { iterations: 30, seed: 2 });
    ok(onlyInd.hasCost && onlyInd.cost.every(c => Math.abs(c - want) < 1e-9), 'indirect alone makes a cost run'); }
  // the pool: the result is the same on 1 and 3 workers
  { const NW0 = nodeWorkers(), pr = (w) => new Promise((res, rej) => { startSimulation({ project: P, cfg, opts: { iterations: 3 * BLOCK + 50, seed: 7 } }, { onDone: res, onError: rej }, { spawn: NW0.spawn, workers: w }); });
    const ref = plainResult(simulate(P, cfg, { iterations: 3 * BLOCK + 50, seed: 7 }));
    const d1 = firstDiff(plainResult(await pr(1)), ref), d3 = firstDiff(plainResult(await pr(3)), ref);
    ok(d1 === '' && d3 === '', `per-operation weather: 1 and 3 workers give simulate()'s result field for field (${d1 || 'identical'} / ${d3 || 'identical'})`); }
}

console.log('what the kernel does not model falls back to solveCPM, and says so');
{ const inputs = tri(P);
  const loe = { ...P, activities: P.activities.map((a, i) => (i === 3 ? { ...a, kind: 'LOE' } : a)) };
  const alap = { ...P, activities: P.activities.map((a, i) => (i === 5 ? { ...a, cstr: { type: 'ALAP', day: 0 } } : a)) };
  const frac = { ...P, activities: P.activities.map((a, i) => (i === 7 ? { ...a, dur: a.dur + 0.5 } : a)) };
  const out = (Q, o = {}) => simulate(Q, { inputs: Object.fromEntries(Object.entries(inputs).filter(([id]) => Q.activities.find(a => a.id === id && a.kind !== 'LOE'))) }, { iterations: 40, seed: 3, ...o });
  const a = out(P), l = out(loe), p = out(alap), f = out(frac), rc = out(P, { rc: true });
  ok(a.engine === 'kernel' && a.engineWhy === '', 'a plain project runs on the kernel');
  ok(l.ok && l.engine === 'solveCPM' && /level-of-effort/.test(l.engineWhy), 'level-of-effort activity → solveCPM · ' + l.engineWhy);
  ok(p.ok && p.engine === 'solveCPM' && /ALAP/.test(p.engineWhy), 'ALAP constraint → solveCPM · ' + p.engineWhy);
  ok(f.ok && f.engine === 'solveCPM' && /fractional/.test(f.engineWhy), 'fractional duration → solveCPM · ' + f.engineWhy);
  ok(rc.ok && rc.rc && rc.engine === 'solveCPM' && /resource-constrained/.test(rc.engineWhy), 'resource-constrained iterations (opts.rc) → AIRL through the engine · ' + rc.engineWhy); }

console.log('hour-resolution CPM: forward-only kernel = solveTimeCpm, and the cost rule');
{ const { networkFromProject } = await import('../src/analysis/parity/network.ts'), { solveTimeCpm } = await import('../src/analysis/parity/timeCpm.ts'), { hourKernelFor } = await import('../src/analysis/risk/hourKernel.ts');
  const H = 3600000, DAY = 86400000;
  let bad = 0, tot = 0;
  for (let sd = 1; sd <= 60; sd++) {
    const r = rngf(sd * 7 + 3), pick = xs => xs[Math.floor(r() * xs.length)];
    const Pr = randomProject(sd, 30 + (sd % 11) * 20, { progress: sd % 3 !== 0 }), net = networkFromProject(Pr, '2026-10-05', { unit: H });
    net.options = { ...net.options, lagCal: pick(['rcal_Predecessor', 'rcal_Successor', 'rcal_24hr', 'rcal_Project']), cal24: Object.keys(net.cals)[1], projCal: Object.keys(net.cals)[0], override: r() < 0.4, outer: pick(['SD_None', 'SD_Start', 'SD_Both']) };
    net.tasks.forEach(t => {
      if (r() < 0.1) t.cstr = [{ type: pick(['CS_MSO', 'CS_MSOA', 'CS_MANDSTART', 'CS_MEO', 'CS_MEOA', 'CS_MANDFIN', 'CS_MSOB']), t: net.dataDate + Math.floor(r() * 60) * DAY }];
      if (r() < 0.05) t.extES = net.dataDate + Math.floor(r() * 30) * DAY;
      if (r() < 0.05 && t.type === 'task') t.type = pick(['start', 'finish']);
    });
    if (!solveTimeCpm(net).ok) continue;
    const hk = hourKernelFor(net);
    for (let rep = 0; rep < 5; rep++) {
      const d = {}, flipped = [];
      net.tasks.forEach((t, i) => { if (r() < 0.5) d[i] = Math.max(0, Math.round(t.dur * (0.5 + r()))); });
      hk.begin();
      for (const i in d) { const t = net.tasks[i], asTask = d[i] > 0 && (t.type === 'start' || t.type === 'finish'); hk.set(+i, d[i], asTask); if (asTask) flipped.push([+i, t.type]); }
      const a = hk.finish();
      for (const [i] of flipped) net.tasks[i].type = 'task';
      const b = solveTimeCpm(net, { dur: d }).finish;
      for (const [i, ty] of flipped) net.tasks[i].type = ty;
      tot++; if (a !== b) bad++;
    }
  }
  ok(tot > 250 && bad === 0, `forward-only hour finish = solveTimeCpm(...).finish on ${tot} random solves (progress, constraints, external dates, all lag-calendar and progress options, lengthened milestones)`);
  const Pr = randomProject(5, 120, { progress: true }), cfg = randomCfg(Pr, 5, { events: true }), o = { iterations: 300, seed: 5, hours: true, startDate: '2026-10-05' };
  const fast = simulate(Pr, cfg, o), slow = simulate(Pr, cfg, { ...o, noHourKernel: true });
  ok(fast.hours.kernel && !slow.hours.kernel && JSON.stringify(fast.hours.finish) === JSON.stringify(slow.hours.finish) && fast.fingerprint === slow.fingerprint, 'a whole run with the hour kernel and with the full analysis CPM: identical hour finishes and fingerprint');
  ok(hourEvery(35, 10000, false) === 1 && hourEvery(800, 10000, false) === 1 && hourEvery(5000, 10000, true) === 1 && hourEvery(5000, 100000, true) === Math.ceil(5e8 / HOUR_KERNEL_BUDGET) && hourEvery(5000, 10000, false) === Math.ceil(5e7 / HOUR_FULL_BUDGET),
    `cost rule: every iteration is solved on the hour grid for small schedules (35 or 800 activities, 10,000 iterations) and for the kernel at 5,000 × 10,000; 5,000 × 100,000 solves every ${hourEvery(5000, 100000, true)}nd, a large run on the full CPM every ${hourEvery(5000, 10000, false)}th`);
  const th = simulate(Pr, cfg, { ...o, noHourKernel: true, hourBudget: Pr.activities.length * 300 / 3 });
  ok(th.hours.every === 3 && th.hours.finish.every((v, i) => (i % 3 === 0 ? v === slow.hours.finish[i] : Number.isNaN(v) || v === null)) && th.hours.finish.filter(Number.isFinite).length === 100 && th.hours.finish.length === 300, 'a thinned hour pass (every 3rd global iteration) equals the full pass on those iterations; the others stay NaN and are reported as skipped (hours.every = 3)'); }

console.log('streaming results');
{ const inputs = tri(P), cfgS = { inputs, events: [{ id: 'E1', acts: ['A10', 'A11'], prob: 0.5, o: 1, ml: 3, p: 6, cost: 10 }] }, res = simulate(P, cfgS, { iterations: 6000, seed: 21, hours: true, startDate: '2026-10-05' });
  ok(ArrayBuffer.isView(res.firedBits) && res.fingerprint === runFingerprint({ ...res, firedBits: Array.from(res.firedBits) }) && res.fingerprint === streamFingerprint(res), 'the streaming fingerprint equals runFingerprint on plain arrays');
  // merge nodes: P80 start of every merge node is exact, and the kept points reproduce it by nearest rank
  const rn = createRunner(P, cfgS, { iterations: 6000, seed: 21 }), es = Array.from(rn.rcx.mrg, () => []);
  for (let b = 0; b < rn.rcx.nBlocks; b++) { const g = rn.job(b, 'main'); let r = g.next(); while (!r.done) r = g.next(); r.value.mergeEs.forEach((a, k) => es[k].push(...a)); }
  const exact = es.map(a => { const s = a.slice().sort((x, y) => x - y); return s[Math.ceil(0.8 * s.length) - 1]; });
  const { pct } = await import('../src/analysis/risk/sample.ts');
  ok(res.merges.length === rn.rcx.mrg.length && res.merges.length > 0 && res.merges.every((m, k) => m.p80 === exact[k] && pct(m.es, 0.8) === exact[k] && m.es.length === 5000 && m.n === 6000), `merge nodes (${res.merges.length}): the P80 start of 6,000 iterations is exact from 5,000 kept quantile points`);
  const small = simulate(P, { inputs }, { iterations: 800, seed: 21 });
  ok(small.merges.every(m => m.es.length === 800 && m.p80 === pct(m.es, 0.8)), 'at most 5,000 iterations every start date is kept');
  ok(Math.abs(res.paths.reduce((a, p) => a + p.index, 0) - 1) < 1e-9 && res.pathOf.length === 6000 && Math.max(...res.pathOf) < res.paths.length && res.paths.every((p, i, a) => i === 0 || a[i - 1].index >= p.index), 'driving paths cover every iteration, sorted by share, pathOf indexes them');
  // correlation-group scatter data is capped by memory: floor(5,000,000 / iterations) members, at least 8
  const Q = randomProject(3, 150, {}), live = Q.activities.filter(a => a.dur > 0).slice(0, 60).map(a => a.id), qcfg = { inputs: Object.fromEntries(live.map(id => [id, { o: 1, ml: 2, p: 4 }])), groups: [{ id: 'G', acts: live, rho: 0.5 }] };
  const a10 = createRunner(Q, qcfg, { iterations: 10000 }), a100 = createRunner(Q, qcfg, { iterations: 100000 });
  ok(a10.meta.gMemIds.length === 60 && a100.meta.gMemIds.length === 50 && a100.meta.gMemOf === 60, `group members kept: all 60 at 10,000 iterations, ${a100.meta.gMemIds.length} of ${a100.meta.gMemOf} at 100,000`); }

console.log('worker pool: the result does not depend on the number of workers');
const NW = nodeWorkers();
let cancelLater = () => {};
const runPool = (project, cfg, opts, o = {}) => new Promise((res, rej) => { const h = startSimulation({ project, cfg, opts }, { onDone: res, onError: rej, onProgress: o.onProgress }, { spawn: NW.spawn, workers: o.workers }); if (o.after) o.after(h); });
{ const opt = { events: true, groups: true, branches: true, weather: true, cost: true, progress: true, cstr: true };
  const Pr = randomProject(8, 140, opt), cfg = randomCfg(Pr, 8, opt), o = { iterations: 4 * BLOCK + 100, seed: 8, hours: true, startDate: '2026-10-05' };
  const ref = plainResult(simulate(Pr, cfg, o));
  const same = {};
  for (const w of [1, 2, 3]) same[w] = firstDiff(plainResult(await runPool(Pr, cfg, o, { workers: w })), ref);
  ok(Object.values(same).every(d => d === ''), `1, 2 and 3 workers give the result of simulate() in one process, field for field, with events, correlation (incl. the no-correlation P80 run), a branch, weather, cost and hours (${Object.entries(same).map(([w, d]) => w + ':' + (d || 'identical')).join(' ')})`);
  const res = await runPool(Pr, cfg, o, { workers: 3 });
  ok(res.runInfo.mode === 'workers' && res.runInfo.workers === 3 && res.noCorr && res.noCorr.finish0.length === o.iterations, 'runInfo names the workers; the P80 without correlation comes back from the pool too');
  // Cancel keeps the longest contiguous prefix: the first n iterations of the full run
  const Q = randomProject(4, 40, {}), qcfg = randomCfg(Q, 4, {}), big = { iterations: 30000, seed: 4 };
  const full = simulate(Q, qcfg, big);
  const part = await runPool(Q, qcfg, big, { workers: 3, onProgress: (() => { let once = false; return (d) => { if (d >= 1500 && !once) { once = true; cancelLater(); } }; })(), after: h => { cancelLater = () => h.cancel(); } });
  const n = part.iterations;
  ok(part.cancelled && part.cancelled.of === 30000 && part.cancelled.at === n && n > 0 && n < 30000 && JSON.stringify(part.finish[0]) === JSON.stringify(full.finish[0].slice(0, n)) && JSON.stringify(part.cost) === JSON.stringify(full.cost.slice(0, n)), `cancel at ${n} of 30,000: the partial result is exactly the first ${n} iterations of the full run`);
  ok(part.finish.every(a => a.length === n) && part.conv[part.conv.length - 1].n === n, 'every partial array has the cancelled length, the convergence series ends there'); }

{ const cfg = { inputs: tri(P) }, opts = { iterations: 12 * BLOCK, seed: 17 }, runner = createRunner(P, cfg, opts);
  const initialized = [], jobs = [];
  let result;
  const spawn = () => {
    const worker = {
      postMessage(message) {
        if (message.type === 'init') initialized.push(worker);
        if (message.type === 'job') jobs.push({ worker, message });
      },
      terminate() {},
    };
    return worker;
  };
  startSimulation({ project: P, cfg, opts }, {
    onDone(value) { result = value; },
    onError(message) { throw new Error(message); },
  }, { spawn, workers: 2 });
  for (const worker of initialized) worker.onmessage({ data: { type: 'ready', meta: runner.meta, withPlain: false } });
  const complete = index => {
    const [{ worker, message }] = jobs.splice(index, 1);
    const run = runner.job(message.b, message.variant);
    let step = run.next();
    while (!step.done) step = run.next();
    worker.onmessage({ data: { type: 'block', variant: message.variant, partial: step.value } });
  };
  let completedAhead = 0;
  for (let next = jobs.findIndex(job => job.message.b > 0); next >= 0; next = jobs.findIndex(job => job.message.b > 0)) {
    complete(next);
    completedAhead++;
  }
  ok(completedAhead === 3, 'two workers keep at most three completed blocks ahead of a delayed first block');
  while (jobs.length) complete(0);
  ok(result?.iterations === opts.iterations && firstDiff(plainResult(result), plainResult(simulate(P, cfg, opts))) === '',
    'the delayed-block run resumes and returns the same exact results'); }

console.log('main-thread fallback (single-file build): chunks, progress, cancel');
{ const Q = randomProject(6, 60, { progress: true }), qcfg = randomCfg(Q, 6, { events: true }), o = { iterations: 3000, seed: 6, hours: true, startDate: '2026-10-05' };
  const ref = plainResult(simulate(Q, qcfg, o));
  let ticks = 0, progress = [];
  const iv = setInterval(() => { ticks++; }, 1);
  const res = await new Promise((resolve, reject) => startSimulation({ project: Q, cfg: qcfg, opts: o }, { onDone: resolve, onError: reject, onProgress: (d, t) => progress.push([d, t]) }, { spawn: () => null }));
  clearInterval(iv);
  ok(res.runInfo.mode === 'inline' && firstDiff(plainResult(res), ref) === '', 'no worker available: the run goes on the page and equals simulate() field for field');
  // a run that never yields fires 0 ticks; 4 were seen in 160 ms on a loaded CI runner, so the line is 2 (not 5)
  ok(ticks >= 2, `the page stays responsive: a 1 ms timer fired ${ticks} times during the ${res.runInfo.ms} ms run (the run yields between slices)`);
  ok(progress.length >= 1 && progress.every(([d, t], i) => t === 3000 && d <= 3000 && (!i || d >= progress[i - 1][0])), `progress callbacks: ${progress.length}, never backwards`);
  // a page that creates the Worker object but cannot load the script (file:// origin): the first worker error sends the run to the page
  const dead = () => { const a = { postMessage() { setTimeout(() => a.onerror && a.onerror({ message: 'script blocked' }), 0); }, terminate() {} }; return a; };
  const viaDead = await new Promise((resolve, reject) => startSimulation({ project: Q, cfg: qcfg, opts: { ...o, iterations: 500 } }, { onDone: resolve, onError: reject }, { spawn: dead, workers: 2 }));
  ok(viaDead.runInfo.mode === 'inline' && firstDiff(plainResult(viaDead), plainResult(simulate(Q, qcfg, { ...o, iterations: 500 }))) === '', 'workers that cannot load their script: the run falls back to the page and still gives the same result');
  const big = { iterations: 60000, seed: 6 }, Z = randomProject(2, 40, {}), zcfg = randomCfg(Z, 2, {}), full = simulate(Z, zcfg, big);
  let handle; const part = await new Promise((resolve, reject) => { handle = startSimulation({ project: Z, cfg: zcfg, opts: big }, { onDone: resolve, onError: reject }, { spawn: () => null }); setTimeout(() => handle.cancel(), 250); });
  ok(part.cancelled && part.iterations < 60000 && part.iterations > 0 && JSON.stringify(part.finish[0]) === JSON.stringify(full.finish[0].slice(0, part.iterations)), `cancel on the page after ${part.iterations.toLocaleString('en-GB')} of 60,000: the partial result is the first iterations of the full run`); }

console.log('5,000 activities, 10,000 iterations (US-MC01: < 60 s)');
{ // ponytail: the construction network copied in parallel until it holds 5,000 activities (stressProject)
  const B = stressProject(P, 5000), cfg = { inputs: triInputs(B) }, H = { hours: true, startDate: '2026-10-05' };
  // one process: the typed kernel against the engine path it replaced (hours on, as the app runs it)
  simulate(B, cfg, { iterations: 150, seed: 1, ...H }); // warm-up: JIT and the one-off network set-up stay out of the per-iteration figure
  let t = Date.now();
  const k = simulate(B, cfg, { iterations: 600, seed: 1, ...H }), kMs = (Date.now() - t) / 600;
  t = Date.now();
  const e = simulate(B, cfg, { iterations: 40, seed: 1, ...H, engine: 'solveCPM', noHourKernel: true }), eMs = (Date.now() - t) / 40;
  ok(k.ok && k.engine === 'kernel' && e.ok && e.engine === 'solveCPM' && JSON.stringify(k.finish[0].slice(0, 40)) === JSON.stringify(e.finish[0]) && JSON.stringify(k.hours.finish.slice(0, 40)) === JSON.stringify(e.hours.finish), '5,000 activities: the first 40 iterations (day finishes and hour finishes) are identical on the kernel and on solveCPM + the full hour CPM');
  console.log(`    one core, hours on: kernel ${kMs.toFixed(2)} ms per iteration, solveCPM + full hour CPM ${eMs.toFixed(1)} ms per iteration (${(eMs / kMs).toFixed(1)}x); 10,000 iterations on one core: about ${(kMs * 10).toFixed(0)} s against ${(eMs * 10).toFixed(0)} s before`);
  ok(kMs * 3 < eMs, `the kernel path is at least 3x faster per iteration (${(eMs / kMs).toFixed(1)}x)`);
  // the pool: 10,000 iterations, the PRD run
  t = Date.now();
  const r = await runPool(B, cfg, { iterations: 10000, seed: 1, ...H }, { workers });
  const sec = (Date.now() - t) / 1000;
  ok(r.ok && r.iterations === 10000 && r.finish[0].length === 10000 && r.hours.finish.length === 10000 && r.hours.every === 1 && r.hours.finish.every(Number.isFinite) && r.runInfo.workers === Math.min(workers, 40), `10,000 iterations of 5,000 activities completed on ${r.runInfo.workers} worker(s), every iteration also solved on the hour grid`);
  console.log(`    10,000 iterations x 5,000 activities (hours on): ${sec.toFixed(1)} s on ${r.runInfo.workers} worker(s) of ${os.cpus().length} cores`);
  ok(sec < 60, `US-MC01: ${sec.toFixed(1)} s < 60 s for 10,000 iterations on a 5,000-activity schedule`);
  ok(percentiles(r, 0)[80] >= percentiles(r, 0)[50] && r.durStats.length > 1000 && Object.keys(r.crit).length > 4000 && r.paths.length > 0, 'the full result is there: percentiles, criticality of every live activity, duration statistics, paths'); }

console.log('100,000 iterations (the upper limit): memory');
{ const big = { iterations: 100000, seed: 2 };
  const r = await runPool(P, { inputs: tri(P), events: [{ id: 'E1', acts: ['A10', 'A11'], prob: 0.5, o: 1, ml: 3, p: 6, cost: 10 }] }, { ...big, hours: true, startDate: '2026-10-05' }, { workers });
  ok(r.ok && r.iterations === 100000 && r.finish[0].length === 100000 && r.hours.finish.length === 100000 && r.conv.length >= 20, '100,000 iterations of the demo schedule through the pool: the whole arrays come back');
  const peakKiB = process.resourceUsage().maxRSS;
  ok(peakKiB < 1.5e6, `peak resident memory ${peakKiB.toLocaleString('en-US')} KiB (limit 1,500,000 KiB)`);
  if (process.env.MC_BIG) {
    const B = stressProject(P, 5000), t = Date.now();
    const big5 = await runPool(B, { inputs: triInputs(B) }, { iterations: 100000, seed: 1, hours: true, startDate: '2026-10-05' }, { workers });
    const peak = process.resourceUsage().maxRSS / 1024, sec = (Date.now() - t) / 1000;
    console.log(`    MC_BIG: 100,000 x 5,000 activities: ${sec.toFixed(0)} s on ${big5.runInfo.workers} workers, hour pass every ${big5.hours.every} iteration(s), peak resident ${peak.toFixed(0)} MB`);
    ok(big5.ok && big5.iterations === 100000 && peak < 2500, `100,000 x 5,000: completed, peak ${peak.toFixed(0)} MB (limit 2,500 MB)`);
  } }
NW.cleanup();

console.log('iteration defaults and clamps (US-MC01)');
{ ok(DEFAULT_ITERATIONS === 10000 && MIN_ITERATIONS === 100 && MAX_ITERATIONS === 100000 && LOW_ITERATIONS === 10000, 'default 10,000, range 100 to 100,000, low-count warning below 10,000');
  ok(clampIterations(5) === 100 && clampIterations('abc') === 100 && clampIterations(250000) === 100000 && clampIterations(12345) === 12345 && clampIterations('2500.4') === 2500, 'the iteration box clamps to 100–100,000');
  ok(iterationAdvice(100, 5000, 4).low && !iterationAdvice(100, 10000, 4).low && !iterationAdvice(100, 100000, 4).low, 'low-count warning below 10,000 and not at 10,000 (it was 1,000)');
  const big = iterationAdvice(5000, 5000, 1), fast = iterationAdvice(5000, 10000, 8);
  ok(big.low && big.seconds10k > 20 && big.seconds10k < 30 && !big.slow && iterationAdvice(5000, 100000, 1).slow && !fast.slow, `slow-run note: 5,000 activities x 100,000 iterations on one core is flagged (${Math.round(estimateSeconds(5000, 100000, 1))} s), 10,000 on eight workers is not (${Math.round(fast.secondsNow)} s)`);
  // the run bar on screen
  const { build } = await import('esbuild'), { mkdtempSync, rmSync, writeFileSync } = await import('node:fs'), { join, dirname } = await import('node:path'), { fileURLToPath, pathToFileURL } = await import('node:url');
  const { makeAnalysisContext } = await import('../src/analysis/context.ts');
  const here = dirname(fileURLToPath(import.meta.url)), tmp = mkdtempSync(join(here, '../node_modules/.an-mc-')), norm = f => JSON.stringify(f.split(String.fromCharCode(92)).join('/'));
  writeFileSync(join(tmp, 'entry.jsx'), `export { default as RISK } from ${norm(join(here, '../src/views/analysis/risk/index.ts'))};
export { riskState } from ${norm(join(here, '../src/views/analysis/risk/common.tsx'))};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
  let M;
  try {
    await build({ entryPoints: [join(tmp, 'entry.jsx')], bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'bundle.mjs'), jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
    M = await import(pathToFileURL(join(tmp, 'bundle.mjs')).href);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  const mk = (risk, project = P) => makeAnalysisContext({ tab: 'risk', subState: { risk: 'results' }, go: () => {}, v: {}, E: null, project, cpm: solveCPM(project), datasetKey: 'construction', an: { risk }, setAn: () => {}, toast: () => {} });
  const html = (risk, project) => M.renderToString(M.createElement(M.RISK.results, { ctx: mk(risk, project) })).replace(/<!-- -->/g, '');
  ok(M.riskState(mk({})).iterations === 10000, 'a fresh Risk tab starts at 10,000 iterations');
  let h = html({});
  ok(/aria-label="iterations"[^>]*value="10000"|value="10000"[^>]*aria-label="iterations"/.test(h) && !/risk-low-iterations-setting/.test(h), 'the run bar shows 10,000 and no low-count warning');
  h = html({ iterations: 5000 });
  ok(/data-testid="risk-low-iterations-setting"/.test(h) && /Under 10,000 iterations/.test(h), 'at 5,000 iterations the run bar carries the low-count tag');
  h = html({ iterations: 100000 }, stressProject(P, 5000));
  ok(/data-testid="risk-slow-run"/.test(h) && !/risk-low-iterations-setting/.test(h) , '5,000 activities x 100,000 iterations: the run bar adds the "About n s" note'); }

console.log('review F58: the levelled plan and Spider\'s scenario files');
{ const { existsSync, readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { officialDemoDir } = await import('./fixtures.mjs');
  const { readSchedule } = await import('../src/io/readSchedule.js');
  const { siblingNames, loadSiblingInputs } = await import('../src/analysis/risk/scenarioSiblings.ts');
  const { levelledShown } = await import('../src/analysis/risk/runState.ts');
  const dir = officialDemoDir('spider/sprj');
  ok(JSON.stringify(siblingNames('1km_road.005.sprj')) === JSON.stringify({ opt: '1km_road_opt.005.sprj', exp: '1km_road_exp.005.sprj', pes: '1km_road_pes.005.sprj' }) && siblingNames('1km_road_opt.005.sprj') === null && siblingNames('x.xer') === null, 'siblingNames: the plan names its three scenario files; a scenario file or another format has none');
  ok(levelledShown({ plan: { ok: true } }) && !levelledShown({ plan: null }) && !levelledShown({ plan: { ok: false } }), 'resource-constrained is the default when a levelled plan exists');
  if (!dir || !existsSync(join(dir, '1km_road.005.sprj'))) {
    console.log('  SKIP official Spider .sprj scenario corpus (set SOLVARIUM_PROJECT_DIR to run)');
  } else {
  const bytes = async (n) => { try { const b = readFileSync(join(dir, n)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } catch { return null; } };
  const read = (b, n) => readSchedule(b, n, {});
  const base = await read(await bytes('1km_road.005.sprj'), '1km_road.005.sprj'), p = base.project;
  const got = await loadSiblingInputs('1km_road.005.sprj', p, bytes, read);
  const trn = got && got.inputs.trn;
  ok(got && Object.keys(got.inputs).length === 6 && trn && trn.o === 8 && trn.ml === 8 && trn.p === 11 && !got.inputs.drl, 'the three files give three-point inputs on the 6 unfinished activities with a spread (trn, active: remaining 8 / 8 / 11); complete rows stay out');
  ok((await loadSiblingInputs('1km_road.005.sprj', p, async (n) => (n.includes('_pes') ? null : bytes(n)), read)) === null, 'a missing scenario file gives no inputs (the run keeps the inputs on screen)');
  const day0 = Date.parse(String(base.meta.day0).slice(0, 10)), target = (Date.UTC(2020, 1, 8) - day0) / 864e5;
  const P = (rc) => { const r = simulate(p, { inputs: got.inputs, events: [], groups: [], branches: [] }, { iterations: 500, seed: 42, rc }); const f = r.finish[0]; return f.filter(x => x <= target).length / f.length; };
  const pCpm = P(false), pLev = P(true);
  console.log('    P(finish <= 08 Feb 2020): CPM ' + (pCpm * 100).toFixed(1) + '%, levelled (AIRL day grid) ' + (pLev * 100).toFixed(1) + '% (Spider: about 0%)');
  ok(pLev < pCpm && pLev === P(true), 'the levelled sample is below the CPM one and repeats with the same seed');
  // step B: every iteration levelled by the Spider RSC kernel (opts.spiderRsc)
  const cfgB = { inputs: got.inputs, events: [], groups: [], branches: [] }, oB = { iterations: 500, seed: 42, spiderRsc: true, startDate: base.meta.day0 };
  const t0 = performance.now(), rB = simulate(p, cfgB, oB), msB = performance.now() - t0;
  const fB = rB.ok ? rB.finish[0] : [], pB = fB.filter(x => x <= target).length / (fB.length || 1);
  console.log('    Spider RSC sampler: P(finish <= 08 Feb 2020) ' + (pB * 100).toFixed(1) + '% (Spider: about 0%), 500 iterations in ' + Math.round(msB) + ' ms');
  ok(rB.ok && rB.engine === 'spiderRsc' && pB === 0 && Math.min(...fB) === 16, 'B: levelled by the Spider kernel the earliest finish is day 16 (10 Feb 2020) and P(finish <= 08 Feb 2020) is 0%, as Spider');
  ok(JSON.stringify(plainResult(simulate(p, cfgB, oB))) === JSON.stringify(plainResult(rB)), 'B: the same seed gives the same result');
  // budget: measured 207-511 ms on the dev machine (17 activities, 500 iterations, cold in the suite); 2x headroom
  ok(msB < 1100, 'B: 500 iterations of the 17-activity demo in under 1100 ms (' + Math.round(msB) + ' ms)');
  const big = { ...p, activities: [...p.activities, ...Array.from({ length: 500 }, (_, i) => ({ id: 'X' + i, name: 'X' + i, dur: 1, preds: [], req: {}, cal: p.activities[0].cal }))] };
  const rBig = simulate(big, { inputs: {}, events: [], groups: [], branches: [] }, { ...oB, rc: true, iterations: BLOCK }); // the Risk tab sets spiderRsc only with rc on
  ok(rBig.ok && rBig.engine === 'solveCPM' && rBig.spiderRscSkipped === 'size' && rBig.rc, 'B: over 500 activities the run falls back to AIRL (step A) and says why (spiderRscSkipped: size)');
  const pr = (w) => new Promise((res, rej) => { startSimulation({ project: p, cfg: cfgB, opts: oB }, { onDone: res, onError: rej }, { spawn: nodeWorkers().spawn, workers: w }); });
  const d1 = firstDiff(plainResult(await pr(1)), plainResult(rB)), d3 = firstDiff(plainResult(await pr(3)), plainResult(rB));
  ok(d1 === '' && d3 === '', 'B: 1 and 3 workers give simulate()\'s result (' + (d1 || 'identical') + ' / ' + (d3 || 'identical') + ')');
  // the Risk menu window (F66): mode RCS on a Spider project takes the same sampler
  const { payloadOf } = await import('../src/workspace/logic/mcSetup.ts');
  const p66 = { ...p, ext: { F66: { mode: 'rcs', base: 'manual', inputs: got.inputs, iterations: 500, seed: 42 } } };
  const pl = payloadOf(p66, undefined, base.meta.day0), plCpm = payloadOf({ ...p66, ext: { F66: { ...p66.ext.F66, mode: 'sched' } } }, undefined, base.meta.day0);
  ok(pl.ok && pl.opts.spiderRsc && pl.project.spiderSource && !plCpm.opts.spiderRsc && payloadOf(p66).opts.spiderRsc === undefined, 'F66: mode RCS on a Spider project with a start date asks for the Spider sampler; Scheduling mode or no start date does not');
  const r66 = pl.ok ? simulate(pl.project, pl.cfg, pl.opts) : { ok: false }, f66 = r66.ok ? r66.finish[0] : [];
  ok(r66.ok && r66.engine === 'spiderRsc' && f66.length && f66.every(x => x > target), 'F66: the run is levelled by the Spider kernel and P(finish <= 08 Feb 2020) is 0% (' + (r66.engine || r66.error) + ')');
  }
}

console.log('F151: the saved Level options (Spider) and adopted order (AIRL) drive the samples');
{ const { spiderToProject } = await import('../src/io/spider.js');
  const { runSpiderLevel, levelledForApp } = await import('../src/analysis/parity/spiderLevel.ts');
  const { build, act, link } = await import('./spider-synth.mjs');
  // A(16h) and B(8h) share crew R2 (capacity 1); C(8h) follows A, M waits on B and C. field 'start' ties A and B, the shorter
  // duration B goes first (M at day 4); field 'alapStart' puts the critical A first (M at day 3). The saved option must change the sample.
  const asg = (op) => ({ OperCode: op, ResCode: 'R2', Number: '1', Load: '100' });
  const base = spiderToProject(build({ acts: [act('A', 16), act('B', 8), act('C', 8), act('M', 0)], links: [link('A', 'C'), link('B', 'M'), link('C', 'M')], over: { assigns: [asg('A'), asg('B')] } }));
  const p = base.project, day0 = Date.parse(String(base.meta.day0).slice(0, 10));
  const lev = runSpiderLevel(p, { field: 'alapStart' });
  ok(lev.ok, 'F151: runSpiderLevel with a non-default field (alapStart) levels');
  const plan = levelledForApp(p, lev, { day0 });
  const det = simulate(p, { inputs: {}, events: [], groups: [], branches: [] }, { iterations: 30, seed: 1, spiderRsc: true, startDate: base.meta.day0, spiderLevel: { field: 'alapStart' } });
  ok(det.ok && det.engine === 'spiderRsc' && det.finish[0].every(x => x === plan.makespan), `F151: the deterministic sample with the saved option equals the adopted plan (day ${plan.makespan}; got ${det.ok ? det.finish[0][0] : det.error})`);
  const dDef = simulate(p, { inputs: {}, events: [], groups: [], branches: [] }, { iterations: 30, seed: 1, spiderRsc: true, startDate: base.meta.day0 });
  ok(dDef.finish[0][0] !== plan.makespan, `F151: the default sampler (day ${dDef.finish[0][0]}) differs from the adopted alapStart plan (day ${plan.makespan})`);
}

console.log(fails ? `\n✗ ${fails} failed` : '\n✓ Monte Carlo suite passed');
process.exit(fails ? 1 : 0);
