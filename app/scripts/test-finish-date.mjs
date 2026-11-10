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
import { actFinishDay, actStartDay, isFinishMilestone, spanDays } from '../src/util/finishDay.js';
import { prep, finishIso } from '../src/analysis/forensics/rev.js';
import { finishDay as evaFinishDay } from '../src/workspace/logic/eva.js';
import { fragnetAnswer } from '../src/agent/analysisLive.js';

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

// WF-T21: a closing finish milestone prints the status-bar finish, not the morning after. Construction demo: A29 (6 d) ends Wed 20-Nov-24
// (exclusive index 129 = makespan), A30 Handover (FS from A28, A29) sits at index 129 = Thu 21-Nov-24 as a start index, and prints Wed 20-Nov-24.
{ const ms = p.activities.find(a => a.id === 'A30'), ntp = p.activities.find(a => a.id === 'A1');
  ok(cpm.F.A30 === cpm.makespan && iso(actFinishDay(ms, cpm.F.A30)) === kpi && iso(actStartDay(ms, cpm.S.A30)) === kpi, 'A30 Handover (finish milestone) prints ' + iso(actFinishDay(ms, cpm.F.A30)) + ' = KPI finish ' + kpi);
  ok(actFinishDay(ntp, cpm.F.A1) === 0 && actStartDay(ntp, cpm.S.A1) === 0, 'A1 Notice to proceed (start milestone, no predecessor) stays on day 0');
  const w = p.activities.find(a => a.id === 'A29');
  ok(actFinishDay(w, 129) === 128 && actStartDay(w, 123) === 123, 'work: finish index 129 -> day 128, start unchanged');
  const cases = [...p.activities, { dur: 0 }, { dur: 0, preds: [{ id: 'X' }] }, { dur: 0, msKind: 'start', preds: [{ id: 'X' }] }, { dur: 0, msKind: 'finish' }, { dur: 4, preds: [{ id: 'X' }] }];
  ok(cases.every(a => isFinishMilestone(a) === (E.milestoneKind(a) === 'finish')), 'isFinishMilestone agrees with engine milestoneKind on the demo and the msKind cases');
  ok(actFinishDay({ dur: 0, msKind: 'start', preds: [{ id: 'X' }] }, 10) === 10 && actFinishDay({ dur: 0, msKind: 'finish' }, 10) === 9, 'an imported TT_Mile keeps its day, an imported TT_FinMile reads the day before');
  const r = prep({ label: 'Demo', startDate: '2024-07-15', project: p });
  ok(finishIso(r, 'A30') === kpi, 'forensics finishIso (TIA, as-built) of A30 = KPI finish: ' + finishIso(r, 'A30'));
  ok(evaFinishDay(p, cpm) === E.finishDayOf(cpm.makespan), 'forensic project finish day (eva.finishDay) = KPI finish day');
  // WF-T21 #2: the fragnet answer on the demo landed on Saturday 23-Nov-24. 2 wd before A29 (critical, ends Wed 20-Nov) -> Fri 22-Nov-24.
  const fa = fragnetAnswer('fragnet: late steel 2 days before A29', { project: p, meta: { rev: 'Demo', name: 'Demo', startDate: '2024-07-15' } }, {});
  const head = fa.text.slice(0, 2).map(x => (typeof x === 'string' ? x : x.b)).join('');
  ok(head === 'Completion 20/11/2024 → 22/11/2024 (+2 wd)', 'demo fragnet: completion Wed 20/11/2024 -> Fri 22/11/2024 (+2 wd), no Saturday: ' + head);
}
// no screen prints a finish as "dur > 0 ? F - 1 : F" (that puts a closing milestone a day after the status bar): actFinishDay instead
// kept: scenarioOps.js prints a finish constraint's own day (xer.js cstrOut rule); spiderFields/ print Spider's Fin, Spider has one Milestone
// type dated by its export (test:spider-fields-golden)
{ const bare = [], keep = /workspace\/logic\/(scenarioOps\.js|spiderFields\/)/;
  for (const f of files.filter(x => !keep.test(x.replace(/\\/g, '/')))) readFileSync(f, 'utf8').split(/\r?\n/).forEach((l, i) => { if (/dur\s*>\s*0\s*\?\s*([\w.]+(\[[\w.]+\])?)\s*-\s*1\s*:\s*\1(?![\w.[])/.test(l)) bare.push(f.slice(root.length + 1) + ':' + (i + 1)); });
  ok(bare.length === 0, 'no finish printed as dur > 0 ? F - 1 : F' + (bare.length ? ': ' + bare.join(', ') : '')); }

// WF-T21 defect 1: a scope or WBS span prints the status-bar finish too. A finish milestone alone (A30, S = F = 129) reads 20/11, not 21/11,
// and a span of work plus that milestone ends on the same day as the status bar. The listed screens print spans through spanDays.
{ const a30 = p.activities.find(a => a.id === 'A30'), a29 = p.activities.find(a => a.id === 'A29');
  const s1 = spanDays([a30], cpm.S, cpm.F), s2 = spanDays([a29, a30], cpm.S, cpm.F);
  ok(iso(s1.finish) === kpi && iso(s1.start) === kpi, 'span of the closing milestone alone prints ' + iso(s1.finish) + ' = KPI finish ' + kpi);
  ok(iso(s2.finish) === kpi && s2.start === cpm.S.A29, 'span of A29 + A30 ends on the status-bar finish ' + iso(s2.finish));
  // (ganttView's compare-only rows keep no activity kind, so they stay as they are; the WBS group row of the table uses spanDays)
  const spanFiles = ['state/agent.js', 'state/ganttEdit.js', 'workspace/logic/appOps.js', 'agent/contextAnswer.js'], offBy = [];
  for (const f of spanFiles) readFileSync(join(root, f), 'utf8').split(/\r?\n/).forEach((l, i) => { if (/Math\.max\([^()]*\b(?:E?F|F\[[^\]]+\]|F\.\w+\[[^\]]+\])\s*-\s*1\)/.test(l)) offBy.push(f + ':' + (i + 1)); });
  ok(/spanDays\(node\.all, dd\.S, dd\.F\)\.finish/.test(readFileSync(join(root, 'state/ganttView.js'), 'utf8')), 'the Gantt table WBS group row prints its span through spanDays');
  ok(offBy.length === 0, 'no span prints Math.max(start, F - 1) (a closing milestone one day late)' + (offBy.length ? ': ' + offBy.join(', ') : '')); }

console.log(fail ? '\n' + fail + ' check(s) FAILED' : '\nAll checks passed');
process.exit(fail ? 1 : 0);
