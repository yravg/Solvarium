// G2 gate (IMP-003 / NFR-013 on real files): every real P6 schedule under AIRL_P6_DIR goes import -> export -> import and must come back
// exact: activities, links, durations, lags, WBS paths, WBS names, WBS tree order and the CPM finish. At least 20 schedules of 200
// activities or more must be checked. Files are read in place (never copied); SKIP when the folder is missing or synthetic (CI).
// Only files over MIN_BYTES (default 300 KB) are read, to keep the run to a few minutes on the VPS. No client name is printed.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { P6_DIR, SYNTHETIC } from './fixtures.mjs';
import { roundTrip, decodeXERBytes } from '../src/io/xer.js';
import { solveCPM } from '../src/engine/engine.js';

const MIN_BYTES = +process.env.MIN_BYTES || 300000, MIN_ACTS = 200, NEED = 20;
if (!existsSync(P6_DIR) || SYNTHETIC) { console.log('SKIP test:xer-roundtrip-real: no real P6 folder (AIRL_P6_DIR)'); process.exit(0); }

const files = [];
(function walk(d) {
  for (const f of readdirSync(d)) {
    if (f.startsWith('._')) continue;
    const p = join(d, f), st = statSync(p);
    if (st.isDirectory()) walk(p); else if (/\.xer$/i.test(f) && st.size > MIN_BYTES) files.push(p);
  }
})(P6_DIR);

const sorted = (o) => JSON.stringify(Object.entries(o || {}).sort());
let big = 0, bad = 0;
files.forEach((p, i) => {
  let rt;
  try { rt = roundTrip(decodeXERBytes(readFileSync(p))); } catch (e) { bad++; console.log('FAIL  file ' + (i + 1) + ': ' + String(e.message).slice(0, 120)); return; }
  const A = rt.first.project, B = rt.second.project;
  const m1 = solveCPM(A).makespan, m2 = solveCPM(B).makespan;
  const why = [];
  if (!rt.ok) why.push(JSON.stringify(rt.mismatches));
  if (m1 !== m2) why.push('finish ' + m1 + ' -> ' + m2);
  if (sorted(A.wbsNames) !== sorted(B.wbsNames)) why.push('WBS names');
  if (JSON.stringify(A.wbsOrder || []) !== JSON.stringify(B.wbsOrder || [])) why.push('WBS order');
  if (A.activities.length >= MIN_ACTS) big++;
  if (why.length) bad++;
  console.log((why.length ? 'FAIL  ' : 'PASS  ') + 'file ' + (i + 1) + ': ' + A.activities.length + ' activities, ' + rt.counts.links + ' links, finish ' + m1 + (why.length ? ' :: ' + why.join('; ') : ''));
});
console.log('\n' + files.length + ' files, ' + big + ' with ' + MIN_ACTS + '+ activities, ' + bad + ' failed');
if (big < NEED) { console.log('FAIL  fewer than ' + NEED + ' schedules of ' + MIN_ACTS + '+ activities were checked'); process.exit(1); }
process.exit(bad ? 1 : 0);
