// Help wave E1 (team assignment properties, help idh_dlgassteamprop / idh_teamcreate, audit 293-294): a team with Fixed on takes a fixed part of the activity volume
// (units or percent) or a fixed duration; the volume left is distributed among the other teams. Hand-computed on A4: volume 6,400 m3, T1 rate 70 / h, T2 rate 30 / h, T2 lag 8 h.
//   no Fixed: T1 4,480 m3 (64 h), T2 1,920 m3 (64 h, 8..72) -> 72 h
//   T1 fixed 2,800 m3: 40 h; T2 gets 3,600 m3 = 120 h, 8..128 -> 128 h
//   T1 fixed 25 %: 1,600 m3 = 22.857143 h; T2 4,800 m3 = 160 h, 8..168 -> 168 h
//   T1 fixed duration 10 h: 700 m3; T2 5,700 m3 = 190 h, 8..198 -> 198 h
//   Fixed off again: back to 72 h
// Usage: node scripts/test-help-e1-teamfixed.mjs   (npm run test:help-e1-teamfixed)
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as RM from '../src/workspace/logic/resModel.js';
import * as CR from '../src/workspace/logic/crews.js';
import * as PK from '../src/workspace/logic/propsKit.js';

let n = 0; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
let p = E.buildConstruction();
p = RM.setVolume(p, 'A4', 6400, 'm3').project;
const asg = (q, key, patch) => RM.setAssignment(q, key, patch).project;
p = asg(p, 'A4|r|EXC', { prod: 35, team: 'T1' }); p = asg(p, 'A4|r|LAB', { prod: 10, team: 'T2' });
p = CR.setTeam(p, 'A4', 'T2', { lag: 8 }).project;
const fix = (q, patch) => { const r = PK.setProps(q, 'team', ['A4|T1'], patch); assert.ok(!r.error, 'setProps ' + r.error); return r.project; };
const rows = (q) => CR.teamModel(q, 'A4').teams.map(t => [t.id, t.vol, t.hours, t.start, t.finish]);
eq(CR.teamModel(p, 'A4').hours, 72, 'no Fixed: 72 h');
let m = CR.teamModel(fix(p, { fixedMode: 'units', fixedValue: 2800 }), 'A4');
eq([m.hours, ...rows(fix(p, { fixedMode: 'units', fixedValue: 2800 })).flat()], [128, 'T1', 2800, 40, 0, 40, 'T2', 3600, 120, 8, 128], 'T1 fixed 2,800 m3');
m = CR.teamModel(fix(p, { fixedMode: 'percent', fixedValue: 25 }), 'A4');
eq([m.hours, m.teams[0].vol, m.teams[0].hours, m.teams[1].vol, m.teams[1].hours], [168, 1600, 22.857143, 4800, 160], 'T1 fixed 25 %');
m = CR.teamModel(fix(p, { fixedMode: 'duration', fixedValue: 10 }), 'A4');
eq([m.hours, m.teams[0].vol, m.teams[0].hours, m.teams[1].vol, m.teams[1].hours], [198, 700, 10, 5700, 190], 'T1 fixed 10 h');
eq(CR.teamModel(fix(fix(p, { fixedMode: 'units', fixedValue: 2800 }), { fixedMode: 'none' }), 'A4').hours, 72, 'Fixed off: 72 h');
console.log('help-e1-teamfixed: ' + n + ' checks passed');
