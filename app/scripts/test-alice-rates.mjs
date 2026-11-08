// ALICE durations from production rates on any schedule (G5, docs/roadmap/alice-parity.md; TCM paper: duration = work / (rate x crews)):
// a task with a quantity and a crew that has a rate gets dur = ceil(quantity / (rate x crews)) working days; a task marked fixed, without a
// quantity or without a rated crew keeps its duration; the crew ranges of G11 follow the rate. Deterministic, on a copy. Usage: npm run test:alice
import { rateDurations } from '../src/analysis/alice/rateDur.js';
import { autoParametrize } from '../src/analysis/alice/autoParam.js';
import { roundUpDays } from '../src/analysis/alice/roundUp.js';
import { recipeProject } from '../src/analysis/alice/recipeMatrix.js';
import { rebuild } from '../src/analysis/alice/recipeEdit.js';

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

ok(roundUpDays(6, 1) === 6 && roundUpDays(2.5, 1) === 3 && roundUpDays(6, 5) === 10 && roundUpDays(5, 5) === 5 && roundUpDays(3, 10) === 10 && roundUpDays(0, 5) === 0, 'round up to 1, 5 or 10 working days; 0 stays 0');
ok(roundUpDays(6, 7) === 6, 'an interval other than 1, 5 or 10 is 1');
const up = rateDurations(project, { pave: 100 }, 5);
ok(up.project.activities.find(a => a.id === 'P1').dur === 10 && up.project.activities.find(a => a.id === 'P2').dur === 5 && up.project.activities.find(a => a.id === 'N').dur === 5, 'rate durations round up to the interval (6 -> 10, 3 -> 5)');
ok(rateDurations(project, { pave: 100 }, 1).project.activities.find(a => a.id === 'P1').dur === 6 && up.project.ext.ALICE_ROUND === 5, 'interval 1 matches today; the chosen interval is kept on the project');

const pool = { crews: [], equipment: [], cranes: [], materials: [], rateList: [], rates: { pouring: 25 } };
const model = { warnings: [], pool, recipes: [{ uid: 1, name: 'Pour', type: 'Construction', ops: [{
  num: 1, name: 'Pour', precedence: '', crew: 'Pour crew', min: 1, max: 1, equipment: [], cranes: [], materials: [], rates: [], duration: '16',
}] }] };
ok(recipeProject(model).project.activities.find(a => a.id === 'Pour.1').dur === 2, 'a 16 h formula is 2 working days when the interval is 1');
ok(recipeProject(model, { roundUp: 5 }).project.activities.find(a => a.id === 'Pour.1').dur === 5, 'the same formula rounds up to 5 working days');
const again = rebuild({ ...recipeProject(model).project, ext: { ...recipeProject(model).project.ext, ALICE_ROUND: 10 } }, model);
ok(again.project.activities.find(a => a.id === 'Pour.1').dur === 10 && again.project.ext.ALICE_ROUND === 10, 'recipe rebuild reads the saved interval');

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
