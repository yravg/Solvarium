// Headless engine verification: runs the in-app self-test suite plus the two
// deterministic search checks the design leans on (j30 optimum = 43, and the
// stored 227-day order for j12051_2 replaying exactly through airl()).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as E from '../src/engine/engine.js';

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
}

console.log(fail ? `\n${fail} check(s) FAILED` : '\nAll checks passed');
process.exit(fail ? 1 : 0);
