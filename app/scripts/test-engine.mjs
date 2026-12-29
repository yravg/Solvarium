import './test-parity-cpm-engine.mjs';
// Headless engine verification: runs the in-app self-test suite plus the two
// deterministic search checks the design leans on (j30 optimum = 43, and the
// stored 227-day order for j12051_2 replaying exactly through airl()).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as E from '../src/engine/engine.js';
import { buildKernel } from '../src/analysis/risk/cpmKernel.ts';

const root = dirname(fileURLToPath(import.meta.url));
let fail = 0;

console.log('— engine self-tests —');
for (const t of E.runSelfTests()) {
  const ok = t.pass;
  if (!ok) fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${t.name}\n      expected: ${t.expected}\n      got:      ${t.got}`);
}

console.log('\n— j30 memetic search hits the proven optimum (43) —');
{
  const p = E.buildJ30();
  const opt = E.createOptimizer(p, { objective: 'time', seed: 12, iters: 20000 });
  while (opt.iter < opt.total) opt.step();
  const best = opt.best.res.makespan;
  const ok = best === 43;
  if (!ok) fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  best makespan ${best} (proven optimum 43)`);
}

console.log('\n— memetic search uses no platform-dependent Math (same result on every OS) —');
{
  // V8's Math.pow calls the C library's pow, which differs by an ulp between platforms; one ulp in a sampling weight
  // changes which order is drawn. The search may only use + - * / and Math.sqrt (correctly rounded by IEEE 754).
  const pow = Math.pow; let calls = 0;
  Math.pow = (x, y) => { calls++; return pow(x, y); };
  try {
    const opt = E.createOptimizer(E.buildJ30(), { objective: 'time', seed: 12, iters: 3000 });
    while (opt.iter < opt.total) opt.step();
  } finally { Math.pow = pow; }
  const ok = calls === 0;
  if (!ok) fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  Math.pow calls during the j30 search: ${calls}`);
}

console.log('\n— annealing search uses no platform-dependent Math (same result on every OS) —');
{
  // The construction demo is off the fast path, so createOptimizer runs createLegacyOptimizer. Its cooling factor
  // was Math.pow (the C library's); Math.exp is V8's own fdlibm port and stays.
  const p = E.buildConstruction();
  const pow = Math.pow; let calls = 0;
  Math.pow = (x, y) => { calls++; return pow(x, y); };
  try {
    const opt = E.createOptimizer(p, { objective: 'time', seed: 12, iters: 200 });
    for (let k = 0; k < 200; k++) opt.step();
  } finally { Math.pow = pow; }
  const ok = !E.isFastProject(p) && calls === 0;
  if (!ok) fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  Math.pow calls during the construction search: ${calls}`);
}

console.log('\n— stored best order (227 d) replays exactly on j12051_2 —');
{
  const sm = readFileSync(join(root, '../public/uploads/j12051_2.sm'), 'utf8');
  const bo = JSON.parse(readFileSync(join(root, '../public/best-order-227.json'), 'utf8'));
  const p = E.buildFromSMText(sm, 'j12051_2.sm');
  const res = E.airl(p, bo.order);
  const audit = E.auditSchedule(p, res);
  const ok = res.ok && audit.ok && res.makespan === bo.mk && bo.mk === 227;
  if (!ok) fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  makespan ${res.makespan} (stored ${bo.mk}) · audit ${audit.ok ? 'clean' : 'FAILED'}`);
}

console.log('\n— P6 extensions: absent fields ⇒ identical schedules; present fields ⇒ P6 rules —');
{
  const chk = (cond, msg) => { if (!cond) fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); };
  const c = E.buildConstruction();
  const cpm = E.solveCPM(c);
  chk(cpm.makespan === 129 && cpm.violations.length === 0 && cpm.dataDate === 0 && E.isPlainProject(c), 'construction CPM 129 wd-grid, no violations, plain project');
  chk(E.solveCPM(E.buildJ30()).makespan === 38 && E.isFastProject(E.buildJ30()), 'j30 CPM 38 and still fast-kernel eligible');
  const wk7 = [1, 1, 1, 1, 1, 1, 1];
  const mk = (over) => ({ key: 'custom', unit: 'd', horizon: 40, defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'c', wk7, 0, 40, over.cal || {}) }, resources: [],
    activities: [{ id: 'A', name: 'A', dur: 3, preds: [], req: {}, ...(over.A || {}) }, { id: 'B', name: 'B', dur: 4, preds: [{ id: 'A', type: 'FS', lag: 0 }], req: {}, ...(over.B || {}) }], dataDate: over.dd || 0 });
  chk(E.solveCPM(mk({ cal: { nonWorkDays: [1] } })).F.B === 8, 'holiday on day 1 pushes the chain finish 7 → 8');
  chk(E.solveCPM(mk({ B: { cstr: { type: 'SNET', day: 10 } } })).ES.B === 10, 'SNET pushes ES');
  const f = E.solveCPM(mk({ B: { cstr: { type: 'FNLT', day: 5 } } }));
  chk(f.TF.B === -2 && f.critical.has('B'), 'FNLT gives negative float (−2) and marks critical');
  const m = E.solveCPM(mk({ B: { cstr: { type: 'MSO', day: 1 } } }));
  chk(m.ES.B === 1 && m.violations.length === 1, 'MSO overrides logic and records a violation');
  const r = E.solveCPM(mk({ dd: 5, A: { status: 'Complete', actStart: 0, actFinish: 2 }, B: { status: 'Active', actStart: 2, remain: 1 } }));
  chk(r.F.A === 2 && r.S.B === 2 && r.RS.B === 5 && r.F.B === 6, 'completed frozen; active remaining work continues at the data date');
  // QA-10: negative float propagates back through a lagged link below project day 0 (no clamp at day 0)
  const neg = { key: 'custom', unit: 'd', horizon: 40, defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'c', wk7, 0, 40) }, resources: [], dataDate: 0,
    activities: [{ id: 'A', name: 'A', dur: 5, preds: [], req: {} }, { id: 'B', name: 'B', dur: 2, preds: [{ id: 'A', type: 'FS', lag: 5 }], req: {}, cstr: { type: 'FNLT', day: 3 } }] };
  const nr = E.solveCPM(neg);
  chk(nr.TF.B === -9 && nr.TF.A === -9 && nr.LF.A === -4 && nr.LS.A === -9, 'FNLT B day 3 behind A -FS+5-> B: TF A = TF B = -9, LF A = -4 (got TF ' + nr.TF.A + '/' + nr.TF.B + ', LF A ' + nr.LF.A + ')');
  const kn = buildKernel(neg); kn.solve(Int32Array.from([5, 2]), new Int32Array(2).fill(-1));
  chk(kn.crit[0] === 1 && kn.crit[1] === 1, 'Monte Carlo kernel marks both critical on the same case');
  // same with SS +5: A late start must reach below day 0 too (SS lf = addWork(ls, d) from a negative ls)
  const negSS = JSON.parse(JSON.stringify(neg)); negSS.calendars = neg.calendars; negSS.activities[1].preds[0].type = 'SS';
  const ns = E.solveCPM(negSS);
  // B: ES 5, LS 1 -> TF B -4; A: LS = 1 - 5 = -4 -> TF A -4
  chk(ns.TF.B === -4 && ns.TF.A === -4, 'SS+5 under FNLT: TF A = TF B = -4 (got ' + ns.TF.A + '/' + ns.TF.B + ')');
  // QA-12: SS from a started activity to a started / complete successor (the open in-progress parity gap, gated as a ceiling in
  // test:analysis-parity). Pins the day-grid rule of the backward pass so a change to it is deliberate: a Complete successor never limits
  // its predecessor; an Active successor limits it through its REMAINING late start (RLS), not its frozen actual start.
  const ssp = { key: 'custom', unit: 'd', horizon: 60, defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'c', wk7, 0, 60) }, resources: [], dataDate: 5, activities: [
    { id: 'A', name: 'A', dur: 6, preds: [], req: {}, status: 'Active', actStart: 0, remain: 3 },
    { id: 'B', name: 'B', dur: 6, preds: [{ id: 'A', type: 'SS', lag: 2 }], req: {}, status: 'Active', actStart: 2, remain: 4 },
    { id: 'D', name: 'D', dur: 2, preds: [{ id: 'A', type: 'SS', lag: 1 }], req: {}, status: 'Complete', actStart: 1, actFinish: 3 },
    { id: 'C', name: 'C', dur: 2, preds: [{ id: 'B', type: 'FS', lag: 0 }, { id: 'A', type: 'FS', lag: 0 }], req: {} }] };
  const sr = E.solveCPM(ssp);
  chk(sr.EF.A === 8 && sr.RS.B === 5 && sr.EF.B === 9 && sr.makespan === 11, 'SS to started successor: forward pass A EF 8, B resumes at the data date 5, finish 11');
  chk(sr.LF.B === 9 && sr.TF.B === 0 && sr.LF.D === 3 && sr.TF.D === 0, 'started successor B LF 9 (TF 0); complete successor D frozen (TF 0)');
  const noD = JSON.parse(JSON.stringify(ssp)); noD.calendars = ssp.calendars; noD.activities = noD.activities.filter(a => a.id !== 'D');
  chk(E.solveCPM(noD).LF.A === sr.LF.A, 'the complete successor D does not change A late finish');
  chk(sr.LF.A === 6 && sr.TF.A === -2, 'A late finish from B remaining late start 5 - lag 2 + remain 3 = 6, TF -2 (P6 gap: see test:analysis-parity; got LF ' + sr.LF.A + ', TF ' + sr.TF.A + ')');
}

console.log('\n— ALAP stays on its late start when that day is free —');
{
  const wk = [1, 1, 1, 1, 1, 1, 1];
  const cal = E.makeCalendar('c7', 'All', wk, 0, 40);
  const p = {
    key: 't', name: 't', calendars: { c7: cal }, defaultCal: 'c7', horizon: 40, dataDate: 0,
    resources: [{ id: 'R', name: 'R', cap: 5 }],
    activities: [
      { id: 'C', name: 'Long', dur: 10, preds: [], req: {}, cal: 'c7' },
      { id: 'A', name: 'Late', dur: 1, preds: [], req: {}, cal: 'c7', cstr: { type: 'ALAP', day: 0 } },
    ],
  };
  const cpm = E.solveCPM(p);
  const lv = E.airl(p, ['C', 'A']);
  const held = cpm.ok && cpm.ES.A === 9 && lv.ok && lv.S.A === 9;
  if (!held) fail++;
  console.log(`${held ? 'PASS' : 'FAIL'}  ALAP start stays at day 9 under level (CPM ${cpm.ES && cpm.ES.A}, level ${lv.S && lv.S.A})`);
  const busy = { ...p, resources: [{ id: 'R', name: 'R', cap: 1 }], activities: p.activities.map(a => ({ ...a, req: { R: 1 } })) };
  const lvB = E.airl(busy, ['C', 'A']);
  const later = lvB.ok && lvB.S.A === 10 && lvB.overloads.length === 0;
  if (!later) fail++;
  console.log(`${later ? 'PASS' : 'FAIL'}  a busy late day pushes the ALAP activity to day 10, not earlier (level start ${lvB.S && lvB.S.A})`);
}

console.log(fail ? `\n${fail} check(s) FAILED` : '\nAll checks passed');
process.exit(fail ? 1 : 0);
