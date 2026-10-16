// Pop-up of an assignment row on the Gantt (help 272, 278-284): target key + kind, delete. Hand-computed.
import { asgTarget, deleteAsg } from '../src/workspace/logic/ganttAsgMenu.js';
import { readAssignments } from '../src/workspace/logic/resModel.js';
let fails = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) fails++; console.log((ok ? '  ok  ' : '  FAIL ') + m + (ok ? '' : '  got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b))); };
const p = { name: 't', defaultCal: 'C', calendars: { C: { work: [1, 1, 1, 1, 1, 0, 0] } },
  resources: [{ id: 'R1', name: 'Crew', cap: 2, rate: 80 }, { id: 'R2', name: 'Crane', cap: 1, rate: 200 }],
  activities: [{ id: 'A', name: 'A', dur: 3, preds: [], req: { R1: 2, R2: 1 } }], ext: {} };
eq(asgTarget('A', { kind: 'res', code: 'R1', lvl: 1 }), { kind: 'asg', key: 'A|r|R1', canDelete: true, res: 'R1', act: 'A' }, 'a resource row opens the assignment window with key A|r|R1');
eq(asgTarget('A', { kind: 'crew', code: 'K', lvl: 1 }), { kind: 'asgMulti', key: 'A|c|K', act: 'A' }, 'a crew row is a multi-resource assignment and cannot be deleted here');
eq(deleteAsg(p, { kind: 'asgMulti', key: 'A|c|K' }).error, 'unknown', 'deleting an unknown crew is refused');
eq([asgTarget('A', { kind: 'res', code: 'R1', lvl: 2 }), asgTarget('A', { kind: 'pool', code: 'S', lvl: 1 }), asgTarget('A', null)], [null, null, null], 'crew members, skill pools and no row have no menu');
const r = deleteAsg(p, asgTarget('A', { kind: 'res', code: 'R1', lvl: 1 }));
eq(readAssignments(r.project).rows.map(x => x.key), ['A|r|R2'], 'Delete removes only that assignment');
eq(deleteAsg(p, { kind: 'asg', key: 'A|r|ZZ' }).error, 'unknown', 'an unknown assignment is refused');
if (fails) { console.log(fails + ' failed'); process.exit(1); } console.log('all passed');
