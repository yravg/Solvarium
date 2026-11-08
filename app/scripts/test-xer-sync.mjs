// G31 Schedule Sync: re-import an analysed XER project into the open schedule. Hand-written projects only.
// Usage: node scripts/test-xer-sync.mjs
import * as E from '../src/engine/engine.js';
import { syncPlan, applySync, preview, canSync, ABSENT_FIELD, suggestSync, chosenSync, importRoute } from '../src/workspace/logic/xerSync.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' got ' + JSON.stringify(a)));

const wk = [1, 1, 1, 1, 1, 1, 1];
const act = (id, name, wbs, dur, preds = [], more = {}) => ({
  id, name, wbs, dur, preds: preds.map(p => (typeof p === 'string' ? { id: p, type: 'FS', lag: 0 } : p)), req: {}, cal: 'c', ...more,
});
const proj = (activities, extra = {}) => ({
  key: 'custom', name: extra.name || 'Open', unit: 'd', horizon: 80, defaultCal: 'c',
  calendars: { c: E.makeCalendar('c', 'c', wk, 0, 80) },
  resources: [{ id: 'CR', name: 'Crew', cap: 4, rate: 10 }],
  activities, ...extra,
});

const modes = { A1: [{ name: '2 crews', dur: 3, req: { CR: 2 }, cost: 0 }] };
const cur = proj([
  act('A1', 'Pour', 'Slab', 5, [], { alice: { materials: [{ name: 'Concrete', action: 'Requires', amount: 3 }], rates: ['pour'] }, status: 'Active', actStart: 0, remain: 5 }),
  act('A2', 'Cure', 'Slab', 2, ['A1']),
], {
  ext: {
    OPT: { cfg: { modes } },
    ALICE_RATES: { CR: 12 },
    F49: { fields: [{ code: 'NOTE', name: 'Note', type: 'text', byFormula: true, formula: 'Name' }], values: { A1: { NOTE: 'keep me', [ABSENT_FIELD]: 'not in file' } }, renames: {} },
    F16: { codes: { A1: { Zone: 'North' } }, values: { A1: { Zone: 'North' } }, codeTypes: [{ name: 'Zone', values: ['North'] }] },
    F59: { materials: [{ id: 'M1', code: 'CEM', name: 'Cement' }] },
    F108: { rows: [{ id: 'f1', text: 'NOTE = Name' }] },
  },
  alice: { materials: [{ name: 'Concrete', type: 'Consumable', qty: 10 }], rates: [{ name: 'pour', value: 4 }] },
});
const file = proj([
  act('A1', 'Pour slab', 'Slab', 8, [], { status: 'Active', actStart: 1, remain: 4, phys: 50 }),
  act('B9', 'Cure', 'Slab', 6, ['A1']),
  act('N1', 'Strip', 'Slab', 3, ['B9']),
], { name: 'File', ext: { F16: { codes: { A1: { Resp: 'Civil' }, B9: { Resp: 'Civil' } }, values: {}, codeTypes: [{ name: 'Resp', values: ['Civil'] }] } } });

console.log('suggest');
ok(suggestSync({ counts: { matched: 2, rows: 4 } }) === true, 'exactly half suggests sync');
ok(suggestSync({ counts: { matched: 1, rows: 4 } }) === false, 'below half does not');
ok(suggestSync({ counts: { matched: 0, rows: 0 } }) === false && suggestSync(null) === false, 'no rows does not suggest sync');
let applied = false;
const off = importRoute(chosenSync(undefined, { counts: { matched: 1, rows: 4 } }), () => { applied = true; return 'sync'; }, () => 'load');
ok(off === 'load' && applied === false, 'the default path (sync off) does not call applySync');
applied = false;
const unticked = importRoute(chosenSync(false, { counts: { matched: 4, rows: 4 } }), () => { applied = true; return 'sync'; }, () => 'load');
ok(unticked === 'load' && applied === false, 'an unticked re-import does not call applySync');
ok(importRoute(chosenSync(undefined, { counts: { matched: 2, rows: 4 } }), () => 'sync', () => 'load') === 'sync', 'an untouched tick at half takes sync');

console.log('offer');
eq(preview(null, file).state, 'no-project', 'no open project: no re-import');
ok(canSync(null) === false && canSync({ activities: [] }) === true, 'a blank open project is still a project');
eq(preview(cur, { activities: [] }).state, 'empty', 'empty file');
eq(syncPlan(cur, { activities: [] }).error, 'empty', 'empty file is an error, nothing to write');
ok(suggestSync(syncPlan(cur, { activities: [] })) === false, 'an empty file does not suggest sync');

console.log('match');
const plan = syncPlan(cur, file);
eq(plan.rows.map(r => [r.act, r.state, r.by, r.target]), [['A1', 'matched', 'id', 'A1'], ['B9', 'matched', 'wbsname', 'A2'], ['N1', 'new', '', 'N1']], 'id, then WBS + name, then new');
eq(plan.absent, [], 'both open activities matched');
ok(plan.counts.conflicts === 0 && plan.counts.matched === 2 && plan.counts.new === 1, 'counts');

console.log('apply keeps Solvarium fields and takes the file schedule');
const before = JSON.stringify(cur);
const out = applySync(cur, file, plan, { keep: true });
ok(JSON.stringify(cur) === before, 'inputs are not mutated');
const a1 = out.activities.find(a => a.id === 'A1');
eq(a1.dur, 8, 'duration comes from the file');
eq([a1.status, a1.actStart, a1.remain, a1.phys], ['Active', 1, 4, 50], 'progress comes from the file');
eq(a1.name, 'Pour slab', 'name comes from the file');
eq(a1.alice.materials, [{ name: 'Concrete', action: 'Requires', amount: 3 }], 'activity materials stay');
eq(a1.alice.rates, ['pour'], 'activity rates stay');
eq(out.ext.OPT.cfg.modes, modes, 'crew range ext.OPT.cfg.modes stays');
eq(out.ext.ALICE_RATES, { CR: 12 }, 'production rates stay');
eq(out.ext.F49.fields[0].formula, 'Name', 'user-field formula stays');
eq(out.ext.F49.values.A1.NOTE, 'keep me', 'user-field value stays');
ok(out.ext.F49.values.A1[ABSENT_FIELD] == null, 'a matched activity is not flagged absent');
eq(out.ext.F16.codes.A1, { Zone: 'North', Resp: 'Civil' }, 'app code stays, file code is added');
eq(out.ext.F59.materials[0].code, 'CEM', 'material book stays');
eq(out.ext.F108.rows[0].text, 'NOTE = Name', 'formula table stays');
eq(out.alice.materials[0].name, 'Concrete', 'ALICE material pool stays');
eq(out.alice.rates, [{ name: 'pour', value: 4 }], 'ALICE rate list stays');
const a2 = out.activities.find(a => a.id === 'A2');
eq(a2.dur, 6, 'WBS + name match takes the file duration onto the open id');
eq(a2.preds, [{ id: 'A1', type: 'FS', lag: 0 }], 'logic is remapped onto open ids');
eq(out.ext.F16.codes.A2, { Resp: 'Civil' }, 'file code follows the WBS + name match');
eq(out.activities.map(a => a.id), ['A1', 'A2', 'N1'], 'open order, then the new activity');
eq(out.activities.find(a => a.id === 'N1').preds, [{ id: 'A2', type: 'FS', lag: 0 }], 'a new activity keeps its link');

console.log('absent is kept and flagged');
const cur2 = proj([act('A1', 'Pour', 'Slab', 5, [], { status: 'Active', actStart: 2, remain: 3 }), act('A2', 'Cure', 'Slab', 2, ['A1'])]);
const file2 = proj([act('A1', 'Pour', 'Slab', 9)], { name: 'File' });
const p2 = syncPlan(cur2, file2);
eq(p2.absent, ['A2'], 'the open activity the file lacks');
const kept = applySync(cur2, file2, p2, { keep: true });
eq(kept.activities.map(a => a.id), ['A1', 'A2'], 'absent activity stays');
eq(kept.ext.F49.values.A2[ABSENT_FIELD], 'not in file', 'flagged in XER_STATUS');
eq(kept.activities.find(a => a.id === 'A1').dur, 9, 'matched duration still comes from the file');
ok(kept.activities.find(a => a.id === 'A1').status == null && kept.activities.find(a => a.id === 'A1').remain == null, 'progress the file does not carry is cleared');
const dropped = applySync(cur2, file2, p2, { keep: false });
eq(dropped.activities.map(a => a.id), ['A1'], 'unticked keep removes the absent activity');
ok(!dropped.ext || !dropped.ext.F49 || !dropped.ext.F49.values || !dropped.ext.F49.values.A2, 'a removed activity is not flagged');

console.log('duplicate key is a conflict');
const dupOpen = proj([act('P1', 'Pour', 'Slab', 5), act('P2', 'Pour', 'Slab', 6)]);
const dupFile = proj([act('X', 'Pour', 'Slab', 7), act('Y', 'Pour', 'Slab', 8)], { name: 'File' });
const pd = syncPlan(dupOpen, dupFile);
ok(pd.rows.every(r => r.state === 'conflict' && r.reason === 'dup-open'), 'two open activities with the same WBS + name are a conflict');
eq(preview(dupOpen, dupFile).state, 'conflicts', 'all conflicts');
const sameId = proj([act('A1', 'Pour', 'Slab', 4)], { name: 'File' });
sameId.activities.push(act('A1', 'Pour again', 'Other', 9));
const pi = syncPlan(cur2, sameId);
eq(pi.rows.map(r => [r.state, r.reason]), [['matched', ''], ['conflict', 'dup-file']], 'a repeated Activity ID is a conflict; the first row still matches');

console.log('CPM');
const cpm = E.solveCPM(out);
ok(cpm.ok === true && cpm.makespan >= 8, 'the merged project solves, makespan ' + (cpm.ok ? cpm.makespan : cpm.error));
const cpm2 = E.solveCPM(kept);
ok(cpm2.ok === true, 'the kept-absent project solves');

console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
