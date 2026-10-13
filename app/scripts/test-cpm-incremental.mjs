// SCH-014 (PRD parity §3) + NFR-001 / NFR-002: incremental recalculation and the CPM / RCS performance gates.
//   1. The incremental kernel (analysis/risk/cpmKernel.js `update`): after an edit of some durations it re-solves forward and backward only
//      from the edited nodes and gives the arrays of a full solve, on random networks (four link types, lags both ways, three calendars with
//      exceptions, progress, date constraints), chains of edits, and the engine's solveCPM. It must touch fewer nodes than a full solve.
//   2. Timings (reported, never asserted tight): the PRD budget x 3 is the failure line, so a slow CI machine does not flake and a
//      regression of an order of magnitude still fails. Budgets: edit re-solve on 5,000 activities <= 50 ms (SCH-014), full CPM on
//      10,000 activities / ~15,000 links <= 1 s (NFR-001), RCS on 5,000 activities x 100 resources <= 5 s (NFR-002).
//   npm run test:cpm-incremental
import { randomProject, rngf } from './mc-lib.mjs';
import { solveCPM } from '../src/engine/engine.js';
import * as E from '../src/engine/engine.js';
import { runBench, BENCHES } from '../src/workspace/logic/perfMonitor.js';
import { prepare } from '../src/analysis/risk/mc.js';
import { buildKernel } from '../src/analysis/risk/cpmKernel.js';
import { benchSpiderFile } from './spider-bench-synth.mjs';
import { networkFromSpider } from '../src/analysis/parity/network.js';
import { solveTimeCpm, solveTimeCpmFrom } from '../src/analysis/parity/timeCpm.js';
import { commitEdit } from '../src/state/commit.js';
import { readSpiderResourceModel, solveSpiderRsc } from '../src/analysis/parity/spiderRsc.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const FIELDS = ['ES', 'EF', 'S', 'F', 'LS', 'LF', 'RLS', 'crit'];
const same = (a, b) => FIELDS.find(f => a[f].length !== b[f].length || a[f].some((v, i) => v !== b[f][i])) || (a.makespan !== b.makespan ? 'makespan' : '');
const ms = (t0) => Math.round((performance.now() - t0) * 10) / 10;
const median = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1];

console.log('the incremental kernel gives the arrays of a full solve');
{
  let kernels = 0, edits = 0, bad = [], visitedFwd = 0, visitedBwd = 0, nodes = 0;
  for (let sd = 1; sd <= 16; sd++) {
    const Pr = randomProject(sd, 60 + sd * 20, { progress: sd % 2 === 0, cstr: sd % 3 !== 0 }), project = prepare(Pr, { inputs: {} }).project;
    const K = buildKernel(project), F = buildKernel(project); // F: the full solve every edit is compared with
    if (!K.ok) { bad.push('seed ' + sd + ': ' + K.reason); continue; }
    kernels++;
    const n = project.activities.length, r = rngf(sd * 31);
    const D = Int32Array.from(project.activities, a => a.dur), REM = Int32Array.from(project.activities, a => (a.remain == null ? -1 : a.remain));
    K.solve(D, REM);
    for (let rep = 0; rep < 40; rep++) {
      const changed = [];
      for (let k = 0, m = 1 + Math.floor(r() * 3); k < m; k++) {
        const i = Math.floor(r() * n), a = project.activities[i];
        if (a.status === 'Active' && r() < 0.5) REM[i] = Math.floor(r() * 9); else D[i] = Math.max(0, D[i] + Math.floor(r() * 9) - 4);
        changed.push(i);
      }
      const st = K.update(D, REM, changed);
      F.solve(D, REM);
      const d = same(K, F);
      edits++; nodes += n; visitedFwd += st.fwd; visitedBwd += st.bwd;
      if (d) { bad.push(`seed ${sd} edit ${rep}: ${d} differs`); break; }
    }
  }
  ok(kernels === 16 && !bad.length, `${edits} edits on ${kernels} random networks: ES / EF / S / F / LS / LF / RLS / critical flag / makespan equal a full solve${bad.length ? ' · ' + bad.slice(0, 3).join('; ') : ''}`);
  ok(visitedFwd < nodes * 0.6, `the forward pass touched ${Math.round(visitedFwd / nodes * 100)} % of the nodes a full solve would (backward ${Math.round(visitedBwd / nodes * 100)} %: a changed makespan re-walks it)`);
}

console.log('and the engine\'s solveCPM');
{
  let diff = 0, solves = 0;
  for (let sd = 21; sd <= 28; sd++) {
    const Pr = randomProject(sd, 150, { progress: sd % 2 === 0, cstr: true }), project = prepare(Pr, { inputs: {} }).project, K = buildKernel(project);
    if (!K.ok) { diff++; continue; }
    const acts = project.activities, r = rngf(sd * 7), D = Int32Array.from(acts, a => a.dur), REM = Int32Array.from(acts, a => (a.remain == null ? -1 : a.remain)), ov = {};
    K.solve(D, REM);
    for (let rep = 0; rep < 15; rep++) {
      const i = Math.floor(r() * acts.length);
      if (acts[i].status === 'Active' || acts[i].status === 'Complete') continue; // the engine reads their remaining / actual dates, not durOverride
      D[i] = Math.max(0, D[i] + Math.floor(r() * 9) - 4); ov[acts[i].id] = D[i];
      K.update(D, REM, [i]); solves++;
      const res = solveCPM(project, { durOverride: ov });
      acts.forEach((a, j) => { if (res.ES[a.id] !== K.ES[j] || res.EF[a.id] !== K.EF[j] || res.critical.has(a.id) !== !!K.crit[j] || (a.status !== 'Complete' && (res.LS[a.id] !== K.LS[j] || res.LF[a.id] !== K.LF[j]))) diff++; }); // a completed activity has no late dates in the kernel
    }
  }
  ok(solves > 30 && diff === 0, `${solves} single-activity edits: dates, late dates and the critical set equal solveCPM on every activity`);
}

console.log('performance gates (fail above 3x the PRD budget)');
const gate = (name, took, budget) => ok(took <= budget * 3, `${name}: ${took} ms (PRD budget ${budget} ms, fails above ${budget * 3} ms)`);
{
  const P = prepare(randomProject(7, 5000, {}), { inputs: {} }).project, n = P.activities.length;
  const K = buildKernel(P), D = Int32Array.from(P.activities, a => a.dur), REM = new Int32Array(n).fill(-1), r = rngf(5);
  K.solve(D, REM);
  const t = [], tc = [], crit = [];
  for (let i = 0; i < n; i++) if (K.crit[i] && P.activities[i].status !== 'Complete') crit.push(i);
  for (let k = 0; k < 40; k++) { const i = Math.floor(r() * n); D[i] = Math.max(0, D[i] + 1 + Math.floor(r() * 3)); const t0 = performance.now(); K.update(D, REM, [i]); t.push(performance.now() - t0); }
  for (let k = 0; k < 20; k++) { const i = crit[Math.floor(r() * crit.length)]; D[i] += 2; const t0 = performance.now(); K.update(D, REM, [i]); tc.push(performance.now() - t0); } // the worst case: the makespan moves
  const worst = (xs) => Math.round(Math.max(...xs) * 10) / 10;
  gate(`SCH-014 incremental re-solve after one edit, ${n} activities (worst of 40 random edits; median ${Math.round(median(t) * 100) / 100} ms)`, worst(t), 50);
  gate(`SCH-014 incremental re-solve after a critical edit that moves the finish, ${n} activities (worst of 20; median ${Math.round(median(tc) * 100) / 100} ms)`, worst(tc), 50);
}
// the day-grid benches of the F25 monitor (workspace/logic/perfMonitor.js BENCHES), the same figures the monitor shows
for (const [id, what] of [['edit5k', 'SCH-014 the commit path today (a full solveCPM after one edit)'], ['cpm10k', 'NFR-001 full day-grid CPM'], ['cpm100k', 'NFR-001 full day-grid CPM'], ['rcs5k6', 'NFR-002 AIRL levelling x 6 resources'], ['rcs5k100', 'NFR-002 AIRL levelling x 100 resources']]) {
  const r = runBench(E, id);
  gate(`${what}, ${r.n} activities / ${r.links} links (median of ${BENCHES.find(x => x.id === id).heavy ? 1 : 3})`, r.ms.median, r.budgetMs);
}
{
  const f = benchSpiderFile(10000), net = networkFromSpider(f, { unit: 60000 }), t = [];
  for (let k = 0; k < 3; k++) { net._prep = undefined; const t0 = performance.now(); const s = solveTimeCpm(net); t.push(performance.now() - t0); if (!s.ok) ok(false, 'the 10,000 activity network solves'); }
  gate(`NFR-001 full Spider CPM (F9), ${net.tasks.length} activities / ${net.links.length} links (median of 3)`, Math.round(median(t)), 1000);
  const g = benchSpiderFile(5000), n5 = networkFromSpider(g, { unit: 60000 }), t5 = [];
  for (let k = 0; k < 3; k++) { n5._prep = undefined; const t0 = performance.now(); solveTimeCpm(n5); t5.push(performance.now() - t0); }
  gate(`SCH-014 Spider profile, one edit = a full solveTimeCpm (order recomputed), ${n5.tasks.length} activities (median of 3)`, Math.round(median(t5)), 50);
  // the dirty-set solve (W-23): same edit, solveTimeCpmFrom from the previous result
  const hour = 3600000 / n5.unit, ti = [];
  let prev = solveTimeCpm(n5), cur = n5;
  for (let k = 0; k < 15; k++) { const i = (k * 7919 + 13) % n5.tasks.length, tasks = cur.tasks.slice(); tasks[i] = { ...tasks[i], dur: Math.max(hour, tasks[i].dur + (k % 2 ? hour : -hour)) }; cur = { ...cur, tasks }; const t0 = performance.now(); prev = solveTimeCpmFrom(prev, cur); ti.push(performance.now() - t0); }
  ok(prev.incremental, 'the Spider edit ran the dirty-set pass');
  gate(`SCH-014 Spider profile, one edit = solveTimeCpmFrom (dirty set), ${n5.tasks.length} activities (median of 15, drops the first 3)`, Math.round(median(ti.slice(3)) * 10) / 10, 50);
}
{
  // day grid: the whole commit path (solve + validation + order) after one edit, 5,000 activities
  const p0 = prepare(randomProject(9, 5000, {}), { inputs: {} }).project, n = p0.activities.length, tm = [];
  const app = { E, project: p0, baseline: E.solveCPM(p0), order: null, _undo: null, leveled: null, snapUndo() {}, toastUndo() {}, spiderRunOf: () => null, spiderOn: () => false, spiderSyncEdit: (p) => p, stopLoop() {}, setState() {}, parityStale() {}, pushUpdate() {}, spiderLevelRun() {} };
  for (let k = 0; k < 15; k++) { const i = (k * 7919 + 5) % n, p = app.project, acts = p.activities.slice(); acts[i] = { ...acts[i], dur: Math.max(1, acts[i].dur + (k % 2 ? 1 : -1)) }; const t0 = performance.now(); const r = commitEdit(app, 'Edit', { ...p, activities: acts }); tm.push(performance.now() - t0); if (!r.ok) ok(false, 'commitEdit refused: ' + JSON.stringify(r.errors || r.error || r).slice(0, 120)); }
  ok(app.baseline.incremental, 'commitEdit ran the dirty-set solve');
  gate(`SCH-014 commitEdit (solveCPMFrom + validation + order), ${n} activities (median of 15, drops the first 3)`, Math.round(median(tm.slice(3)) * 10) / 10, 50);
}
for (const nRes of [100, 6]) {
  const f = benchSpiderFile(5000, 7, nRes), net = networkFromSpider(f, { unit: 60000 }), model = readSpiderResourceModel(f);
  const t0 = performance.now(), s = solveSpiderRsc(net, model), took = Math.round(performance.now() - t0);
  ok(s.ok, `the ${nRes}-resource levelling solves (${s.ok ? s.links.length + ' generated dependencies' : s.error})`);
  gate(`NFR-002 RCS, ${net.tasks.length} activities x ${nRes} resources`, took, 5000);
}

console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
