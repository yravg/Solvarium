// ALICE durations from production rates on any schedule (G5, docs/roadmap/alice-parity.md; TCM paper: duration = work / (rate x crews)):
// a task with a quantity and a crew that has a rate gets dur = ceil(quantity / (rate x crews)) working days; a task marked fixed, without a
// quantity or without a rated crew keeps its duration; the crew ranges of G11 follow the rate. Deterministic, on a copy. Usage: npm run test:alice
import { rateDurations } from '../src/analysis/alice/rateDur.js';
import { autoParametrize } from '../src/analysis/alice/autoParam.js';

let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };

const act = (id, dur, req, extra = {}) => ({ id, name: id, dur, req, preds: [], ...extra });
const project = { name: 'rates', resources: [{ id: 'pave', name: 'Paving crew', cap: 4 }, { id: 'dig', name: 'Excavation crew', cap: 2 }],
  activities: [act('P1', 10, { pave: 2 }, { volume: 1200 }), act('P2', 3, { pave: 1 }, { volume: 250 }), act('P3', 7, { pave: 1 }, { volume: 500, durFixed: true }),
    act('X1', 4, { dig: 1 }, { volume: 80 }), act('N', 5, { pave: 1 }), act('Q', 6, {}, { volume: 99 })],
  ext: { F32: { volumes: { N: { qty: 300 } } } } };

const r = rateDurations(project, { pave: 100 });
const D = (id) => r.project.activities.find(a => a.id === id).dur;
ok(D('P1') === 6 && D('P2') === 3, 'P1: 1200 / (100 x 2) = 6 days; P2: 250 / 100 = 2.5 -> 3 days');
ok(D('N') === 3, 'a quantity kept by the cost entries counts too: 300 / 100 = 3');
ok(D('P3') === 7 && D('X1') === 4 && D('Q') === 6, 'fixed task, crew without a rate, task without a crew keep their duration');
ok(r.changed.map(c => c.id).sort().join() === 'N,P1' && r.changed.find(c => c.id === 'P1').from === 10, 'changes listed with the old duration (P2 was already 3)');
ok(r.project.ext.ALICE_RATES.pave === 100 && project.activities[0].dur === 10 && !project.ext.ALICE_RATES, 'rates kept on the project copy; input untouched');
ok(JSON.stringify(rateDurations(project, { pave: 100 }).project.activities) === JSON.stringify(r.project.activities), 'deterministic');
ok(rateDurations(project, { pave: 0 }).changed.length === 0 && rateDurations(project, { pave: -5 }).changed.length === 0, 'a rate of 0 or below changes nothing');

const m = autoParametrize(r.project).project.ext.OPT.cfg.modes.P1;
ok(m && m.map(x => x.req.pave + ':' + x.dur).join() === '1:12,3:4,4:3', 'crew ranges follow the rate: 1 / 3 / 4 crews take 12 / 4 / 3 days');

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
