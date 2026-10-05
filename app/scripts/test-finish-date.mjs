// UX-04: one finish-date convention. The day grid keeps exclusive finish indices (work of [S, F) ends on day F-1), so the project finish
// date is day makespan-1 (engine finishDayOf). The Comparison window (F36 planFinishes), the KPI strip, the Gantt header, the agent, the
// scenario list and the tutorial must print the same day: before the fix F36 said Wed 20-Nov-24 and the KPI strip Thu 21-Nov-24.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import * as C from '../src/workspace/logic/compare.js';
import { tutorialResult } from '../src/workspace/logic/tutorials.js';
import { solve as c02solve } from '../src/workspace/logic/c02common.js';

let fail = 0;
const ok = (c, m) => { if (!c) fail++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };
const iso = (t) => new Date(Date.UTC(2024, 6, 15) + t * 86400000).toISOString().slice(0, 10);

ok(E.finishDayOf(129) === 128 && E.finishDayOf(0) === 0 && E.finishDayOf(-3) === 0 && E.finishDayOf(12.5) === 12, 'finishDayOf: exclusive index t -> day t-1 (fractions round up first)');

const p = E.buildConstruction(), cpm = E.solveCPM(p), lev = E.airl(p, E.makeOrder(p, 'LST'));
const last = p.activities.filter(a => a.dur > 0).reduce((b, a) => (cpm.F[a.id] > cpm.F[b.id] ? a : b));
const ganttRowFinish = iso(cpm.F[last.id] - 1); // the Gantt row: fmtDate(F - 1) for work
const kpi = iso(E.finishDayOf(cpm.makespan));
ok(kpi === '2024-11-20' && kpi === ganttRowFinish, 'construction demo: KPI finish ' + kpi + ' = the last activity row on the Gantt (' + last.id + ' ' + ganttRowFinish + ')');
const pf = C.planFinishes({ cpm, lev, startDate: '2024-07-15', wd: true });
ok(pf.rows[0].finish === kpi, 'F36 CPM finish ' + pf.rows[0].finish + ' = KPI finish ' + kpi);
ok(pf.rows[1].finish === iso(E.finishDayOf(lev.makespan)), 'F36 levelled finish ' + pf.rows[1].finish + ' = KPI finish of the levelled plan');
ok(pf.rows[1].deltaWd === lev.makespanWd - cpm.makespanWd && pf.rows[0].wd === 93, 'F36 carries working days (93 wd) next to calendar days, as the KPI strip');
ok(tutorialResult(E, p).finish === kpi, 'tutorial result finish = KPI finish');
ok(new Date(c02solve(p, { E }).finish).toISOString().slice(0, 10) === kpi, 'c02 windows (F03 result) finish = KPI finish');

// every screen that prints a plan finish goes through finishDayOf: no bare fmtDate(x.makespan) left in the source
const root = join(dirname(fileURLToPath(import.meta.url)), '../src');
const files = []; const walk = (d) => { for (const n of readdirSync(d)) { const f = join(d, n); if (statSync(f).isDirectory()) walk(f); else if (/\.(js|jsx)$/.test(n)) files.push(f); } }; walk(root);
const bad = [];
for (const f of files) {
  const lines = readFileSync(f, 'utf8').split(/\r?\n/);
  lines.forEach((l, i) => { if (/fmtDate\((this\.)?[\w.]*\.makespan(After)?\)/.test(l) || /(addDays|dayToIso)\([^)]*,\s*(Math\.ceil\()?[\w.]*\.makespan\)/.test(l)) bad.push(f.slice(root.length + 1) + ':' + (i + 1)); });
}
ok(bad.length === 0, 'no finish printed from the exclusive index directly' + (bad.length ? ': ' + bad.join(', ') : ''));

console.log(fail ? '\n' + fail + ' check(s) FAILED' : '\nAll checks passed');
process.exit(fail ? 1 : 0);
