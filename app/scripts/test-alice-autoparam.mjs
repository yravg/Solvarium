// ALICE automatic parametrization on upload (G11, docs/roadmap/alice-parity.md; One Pager: every task gets a variable range without manual
// setup): any schedule, not only a Recipe Matrix, gets per task a crew range (half to double its crew, within the pool) as strategy modes,
// duration scaled by crew count; done, started, zero-length and crew-less tasks are left alone; modes already set are kept. Usage: npm run test:alice
import { autoParametrize } from '../src/analysis/alice/autoParam.js';
import { generateStrategies } from '../src/workspace/logic/generate.js';
import { airl, makeOrder, makeCalendar } from '../src/engine/engine.js';

let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };

const cal = makeCalendar('wd5', '5 day week', [true, true, true, true, true, false, false], 0, 400);
const act = (id, dur, req, preds = [], extra = {}) => ({ id, name: id, dur, req, preds: preds.map(p => ({ id: p, type: 'FS', lag: 0 })), cal: 'wd5', ...extra });
const project = { name: 'auto', defaultCal: 'wd5', calendars: { wd5: cal }, horizon: 400,
  resources: [{ id: 'crew', name: 'Concrete crew', cap: 4, rate: 400 }, { id: 'crane', name: 'Crane', cap: 1, rate: 900 }, { id: 'mat', name: 'Rebar', type: 'RT_Mat', cap: 99 }],
  activities: [act('A', 8, { crew: 2 }), act('B', 6, { crew: 1, crane: 1 }, ['A']), act('C', 4, { crew: 2, mat: 5 }, ['A']), act('M', 0, {}, ['B', 'C']),
    act('D', 5, { crew: 2 }, [], { status: 'Complete', actStart: 0, actFinish: 5 }), act('E', 3, {}, [])],
  ext: { OPT: { cfg: { modes: { C: [{ name: 'kept', dur: 2, req: { crew: 4, mat: 5 }, cost: 0 }] } } } } };

const r = autoParametrize(project);
const modes = r.project.ext.OPT.cfg.modes;
ok(modes.A && modes.A.map(m => m.req.crew).join() === '1,3,4' && modes.A.map(m => m.dur).join() === '16,6,4', 'A (2 crews, 8 days): 1 / 3 / 4 crews take 16 / 6 / 4 days: ' + JSON.stringify(modes.A && modes.A.map(m => [m.req.crew, m.dur])));
ok(modes.B && modes.B.map(m => m.req.crew).join() === '2' && modes.B[0].req.crane === 1 && modes.B[0].dur === 3, 'B: the crew range moves, the crane stays, 6 days with 2 crews = 3');
ok(modes.C.length === 1 && modes.C[0].name === 'kept', 'modes already set are kept');
ok(!modes.M && !modes.D && !modes.E, 'milestone, completed and crew-less tasks are left alone');
ok(Object.values(modes).every(ms => ms.every(m => m.req.mat == null || m.req.mat === 5)), 'materials (RT_Mat) are not scaled');
ok(r.added === 2 && !(project.ext.OPT.cfg.modes.A), 'two tasks parametrized, on a copy');
ok(autoParametrize(r.project).added === 0, 'running it twice adds nothing');

const base = airl(r.project, makeOrder(r.project, 'LST'));
const g = generateStrategies(r.project, { budgetMs: 1500, maxStrategies: 4, objective: 'finish' });
ok(g.strategies.length > 0 && g.strategies[0].finish < base.makespanWd && g.strategies.every(s => airl(s.project, s.order).makespanWd === s.finish), `the generator varies the new ranges: ${base.makespanWd} -> ${g.strategies[0] && g.strategies[0].finish} wd, best orders replay`);

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
