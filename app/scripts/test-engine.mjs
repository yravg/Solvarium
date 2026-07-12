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

console.log(fail ? `\n${fail} check(s) FAILED` : '\nAll checks passed');
process.exit(fail ? 1 : 0);
