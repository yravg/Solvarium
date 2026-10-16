// Help wave E1 (team start lag, help idh_dlgassteamprop / idh_teamcreate, audit 293-294): the lag of a team is Time (Hours or Days) or Volume (Units of volume or Percent of
// the activity volume), counted from the start of the first team. Hand-computed on A4 (8 h a day): volume 6,400 m3, T1 rate 70 / h, T2 rate 30 / h.
//   T2 lag 1 day = 8 h: T1 64 h, T2 8..72 -> 72 h
//   T2 lag 40 units: T1 alone makes 2,800 m3 in 40 h, T2 starts at 40, works 64 h -> 104 h
//   T2 lag 25 %: 1,600 m3 -> T1 at 1,600 / 70 = 22.857143 h, T2 22.857143..86.857143 -> 86.857143 h
//   volume lag larger than the first team can make: the calculation stops ('lag-volume')
// Usage: node scripts/test-help-e1-teamlag.mjs   (npm run test:help-e1-teamlag)
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as RM from '../src/workspace/logic/resModel.js';
import * as CR from '../src/workspace/logic/crews.js';

let n = 0; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
let p = E.buildConstruction();
p = RM.setVolume(p, 'A4', 6400, 'm3').project;
const asg = (q, key, patch) => RM.setAssignment(q, key, patch).project;
p = asg(p, 'A4|r|EXC', { prod: 35, team: 'T1' }); p = asg(p, 'A4|r|LAB', { prod: 10, team: 'T2' });
const lag = (v, unit) => { const r = CR.setTeam(p, 'A4', 'T2', { lag: v, lagUnit: unit }); assert.ok(!r.error, 'setTeam ' + r.error); return CR.teamModel(r.project, 'A4'); };
let m = lag(1, 'd');
eq([m.hours, m.teams[1].start, m.teams[1].finish], [72, 8, 72], 'lag 1 day = 8 h');
m = lag(2800, 'units');
eq([m.hours, m.teams[1].start, m.teams[1].finish], [104, 40, 104], 'lag 2,800 m3 -> wait for the first team');
m = lag(25, 'percent');
eq([m.hours, m.teams[1].start, m.teams[1].finish], [86.857143, 22.857143, 86.857143], 'lag 25 %');
eq(lag(9000, 'units').error, 'lag-volume', 'lag beyond what the first team makes stops');
eq(CR.setTeam(p, 'A4', 'T2', { lagUnit: 'weeks' }).error, 'lagUnit', 'unknown unit refused');
eq(lag(8, 'h').hours, 72, 'hours as before');
console.log('help-e1-teamlag: ' + n + ' checks passed');
