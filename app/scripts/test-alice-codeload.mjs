// W04 resource load by activity code (G45): pick an activity code type, give each value a resource and units, and every activity that carries
// the value gets that assignment in one step. Hand-computed on a 4-activity schedule. Usage: npm run test:alice
import { codeTypes, loadByCode } from '../src/workspace/logic/codeLoad.js';
import * as RM from '../src/workspace/logic/resModel.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails++; };
const act = (id, dur) => ({ id, name: id, dur, req: {}, preds: [] });
const P = {
  name: 'Codes sample', defaultCal: 'std', activities: [act('A', 2), act('B', 3), act('C', 1), act('M', 0)],
  resources: [{ id: 'CARP', name: 'Carpenters', cap: 4, def_qty_per_hr: 2 }, { id: 'STEEL', name: 'Steel crew', cap: 3 }],
  ext: { F16: { codes: { A: { Area: 'North' }, B: { Area: 'North' }, C: { Area: 'South' }, M: { Area: 'North' } } } },
};

const types = codeTypes(P);
ok(types.length === 1 && types[0].type === 'Area', 'one code type: Area');
ok(JSON.stringify(types[0].values) === JSON.stringify([{ value: 'North', ids: ['A', 'B'] }, { value: 'South', ids: ['C'] }]),
  'North holds A and B (the zero-duration milestone M is not work), South holds C');

const r = loadByCode(P, 'Area', { North: { rid: 'CARP', units: '' }, South: { rid: 'STEEL', units: '2' } });
ok(!r.error && r.added === 3 && r.skipped === 0, 'three assignments written, none skipped');
const rows = RM.readAssignments(r.project).rows;
const num = (act, code) => (rows.find(x => x.act === act && x.code === code) || {}).number;
ok(num('A', 'CARP') === 2 && num('B', 'CARP') === 2, 'blank units use the resource default: 2 per day on A and B');
ok(num('C', 'STEEL') === 2 && !rows.some(x => x.act === 'M'), 'typed units 2 on C; the milestone gets nothing');
ok(JSON.stringify(r.byValue) === JSON.stringify([{ value: 'North', added: 2, skipped: 0 }, { value: 'South', added: 1, skipped: 0 }]), 'a count per value');
ok(P.activities[0].req.CARP === undefined, 'the input project was not changed');

const again = loadByCode(r.project, 'Area', { North: { rid: 'CARP', units: '' } });
ok(again.error === 'exists', 'a second run changes nothing (error exists)');
ok(loadByCode(P, 'Area', { North: { rid: 'NOPE', units: '1' } }).error === 'unknown', 'an unknown resource is refused');
ok(loadByCode(P, 'Area', { North: { rid: 'STEEL', units: '' } }).error === 'units', 'blank units and no resource default is refused, not guessed');
ok(loadByCode(P, 'Nope', { North: { rid: 'CARP', units: '1' } }).error === 'type', 'an unknown code type is refused');
ok(loadByCode(P, 'Area', {}).error === 'empty', 'no value picked is refused');

if (fails) { console.log('\n' + fails + ' failed'); process.exit(1); }
console.log('\ncode load ok');
