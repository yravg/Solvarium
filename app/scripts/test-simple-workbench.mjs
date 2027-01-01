import * as E from '../src/engine/engine.js';
import { buildEpciTiDemo, SIMPLE_DEMOS } from '../src/data/demoEpciTi.ts';
import { SIMPLE_PLAYBOOKS, runSimplePlaybook, answerOfflineQuestion } from '../src/agent/simplePlaybooks.ts';
import { computeSimpleKpis, buildLookaheadRows, buildExecutiveBriefHtml, buildLookaheadHtml, buildActivitiesCsv, buildSimpleXerText } from '../src/analysis/reports/simpleBrief.ts';
import { runHealth } from '../src/agent/dcma.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS ', m); } else { fail++; console.error('FAIL ', m); } };

const epci = buildEpciTiDemo();
const cpm = E.solveCPM(epci);
const health = runHealth(epci, cpm) || [];
const order = E.makeOrder(epci, 'LST');
const schedule = {
  cpm: (p) => E.solveCPM(p),
  levelAsync: async (ord, p) => E.airl(p, ord || E.makeOrder(p, 'LST')),
};

ok(SIMPLE_DEMOS.some(d => d.key === 'epci-ti'), 'EPCI demo registered in SIMPLE_DEMOS');
ok(epci.activities.length >= 40, 'EPCI demo has >= 40 activities (' + epci.activities.length + ')');
ok(cpm.ok && cpm.makespan > 80, 'EPCI demo solves cleanly with CPM');
ok((cpm.overloads || []).length > 0, 'EPCI demo has real resource overloads (' + (cpm.overloads || []).length + ')');

const kpis = computeSimpleKpis(epci, cpm, health, '2026-06-15');
ok(kpis.total === epci.activities.length && kpis.critical > 0, 'KPIs compute live activity & critical counts');
ok(kpis.blFinishISO !== '—' && kpis.bac > 0, 'KPIs compute live baseline finish & BAC');

const la21 = buildLookaheadRows(epci, cpm, '2026-06-15', 21);
ok(la21.length > 0, '3W lookahead returns upcoming activities (' + la21.length + ')');
const briefHtml = buildExecutiveBriefHtml(epci, cpm, health, '2026-06-15');
ok(briefHtml.includes('Executive Status Brief') && briefHtml.includes('North Star Offshore EPCI'), 'Executive Brief HTML renders live project title');
const laHtml = buildLookaheadHtml(epci, cpm, '2026-06-15', 21);
ok(laHtml.includes('3-Week Lookahead'), 'Lookahead HTML renders');
const csv = buildActivitiesCsv(epci, cpm, '2026-06-15');
ok(csv.split('\n').length > 40 && csv.includes('A2030'), 'CSV export contains all activity rows');
const xer = buildSimpleXerText(epci, cpm, '2026-06-15');
ok(xer.includes('ERMHDR') && xer.includes('%T\tTASK') && xer.includes('%T\tTASKPRED'), 'XER export emits valid Primavera tables');

ok(SIMPLE_PLAYBOOKS.length === 6, '6 daily planning playbooks defined');
for (const pb of SIMPLE_PLAYBOOKS) {
  const res = await runSimplePlaybook(pb.id, { project: epci, cpm, schedule, order, startISO: '2026-06-15' });
  ok(res.ok && res.engine === 'Local Engine' && res.summary.length > 10, `Offline playbook ${pb.id} executes deterministically`);
}
const tia = await runSimplePlaybook('pb-tia', { project: epci, cpm, schedule, order, startISO: '2026-06-15' });
ok(tia.applyPlan && tia.applyPlan.kind === 'tia' && tia.applyPlan.delta === 10, 'TIA playbook produces structured +10d applyPlan');
const qa = await answerOfflineQuestion('Why is the welding crew overloaded?', { project: epci, cpm, schedule, order, startISO: '2026-06-15' });
ok(qa.ok && qa.engine === 'Local Engine', 'Free-text offline Q&A resolves deterministically');

// PBL-3STATE: the Baseline Variance reply must state the real baseline state in all three situations.
const stripBl = (p) => { for (const a of p.activities) { delete a.blStart; delete a.blFinish; delete a.blDur; } return p; };
const pNoBl = stripBl(buildEpciTiDemo());
const rNoBl = await runSimplePlaybook('pb-bl', { project: pNoBl, cpm: E.solveCPM(pNoBl), schedule, order, startISO: '2026-06-15' });
ok(rNoBl.ok && rNoBl.summary.startsWith('No baseline saved yet.') && rNoBl.summary.includes('Set Current as Baseline') && !rNoBl.summary.includes('No baseline variance recorded'),
  'pb-bl unsaved state names the real control and drops the false "variance recorded" claim');

const pMatch = buildEpciTiDemo();
const cpmMatch = E.solveCPM(pMatch);
for (const a of pMatch.activities) if (cpmMatch.F && a.id in cpmMatch.F) { a.blStart = cpmMatch.S[a.id]; a.blFinish = cpmMatch.F[a.id]; a.blDur = a.dur || 0; }
const rMatch = await runSimplePlaybook('pb-bl', { project: pMatch, cpm: cpmMatch, schedule, order, startISO: '2026-06-15' });
ok(rMatch.ok && rMatch.summary.includes('matches the current plan') && !rMatch.summary.includes('Set Current as Baseline'),
  'pb-bl matched state reports zero variance instead of re-asking to lock a reference');

const pDrift = stripBl(buildEpciTiDemo());
const cpmDrift = E.solveCPM(pDrift);
const driftAct = pDrift.activities[0];
driftAct.blStart = (cpmDrift.S && cpmDrift.S[driftAct.id]) || 0;
driftAct.blFinish = ((cpmDrift.F && cpmDrift.F[driftAct.id]) || 0) - 3;
const rDrift = await runSimplePlaybook('pb-bl', { project: pDrift, cpm: cpmDrift, schedule, order, startISO: '2026-06-15' });
ok(rDrift.ok && rDrift.summary.startsWith('1 activity(ies) vary from Baseline.') && rDrift.summary.includes('at +3d.'),
  'pb-bl drift state reports the single slipped activity with its sign');

console.log(`simple-workbench: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
