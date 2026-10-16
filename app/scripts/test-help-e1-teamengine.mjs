// Help wave E1 (teams in the Spider leveller, audit 293-294): teamsForEngine hands the leveller the shares and start hours of F51 teamModel when a team is Fixed or has a
// volume lag, so the leveller honours them. Hand-computed on A4 (6,400 m3, T1 70 / h, T2 30 / h, T2 lag 8 h, perHour 1):
//   plain: no share, lags 0 / 8          T1 fixed 2,800 m3: shares 43.75 / 56.25, lags 0 / 8
//   T2 lag 2,800 units: lags 0 / 40 (T1 alone makes 2,800 m3 in 40 h), shares 70 / 30
// Usage: node scripts/test-help-e1-teamengine.mjs   (npm run test:help-e1-teamengine)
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
const out = (q) => CR.teamsForEngine(q, 1).A4.teams.map(t => [t.id, t.lag, t.share == null ? null : Math.round(t.share * 1e4) / 1e4]);
eq(out(p), [['T1', 0, null], ['T2', 8, null]], 'plain teams');
const fx = PK.setProps(p, 'team', ['A4|T1'], { fixedMode: 'units', fixedValue: 2800 }).project;
eq(out(fx), [['T1', 0, 43.75], ['T2', 8, 56.25]], 'T1 fixed 2,800 m3');
const vl = CR.setTeam(p, 'A4', 'T2', { lag: 2800, lagUnit: 'units' }).project;
eq(out(vl), [['T1', 0, 70], ['T2', 40, 30]], 'T2 volume lag 2,800');
console.log('help-e1-teamengine: ' + n + ' checks passed');
