import * as E from '../src/engine/engine.js';
import { buildEpciTiDemo, SIMPLE_DEMOS } from '../src/data/demoEpciTi.js';
import { SIMPLE_PLAYBOOKS, runSimplePlaybook, answerOfflineQuestion } from '../src/agent/simplePlaybooks.js';
import { computeSimpleKpis, buildLookaheadRows, buildExecutiveBriefHtml, buildLookaheadHtml, buildActivitiesCsv, buildSimpleXerText } from '../src/analysis/reports/simpleBrief.js';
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

console.log(`simple-workbench: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
