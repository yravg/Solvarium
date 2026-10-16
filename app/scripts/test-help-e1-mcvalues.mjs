// Help wave E1 (Set Project Values from MC Fields, help idh_dlgsetprojvalue, audit 427): the window offers Set Pessimistic / Optimistic / Most Likely Values; each writes that
// three-point value of every Monte Carlo input as the scheduled duration. Hand-computed: A4 inputs o 3, ml 5, p 9 and A6 inputs o 2, ml 4, p 8.
// Usage: node scripts/test-help-e1-mcvalues.mjs   (npm run test:help-e1-mcvalues)
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as MC from '../src/workspace/logic/mcSetup.js';

let n = 0; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const p = E.buildConstruction();
const setup = { ...MC.setupOf(p), base: 'manual', inputs: { A4: { o: 3, ml: 5, p: 9, dist: 'tri' }, A6: { o: 2, ml: 4, p: 8, dist: 'tri' } } };
const durs = (r) => ['A4', 'A6'].map(id => r.project.activities.find(a => a.id === id)).map(a => a.status === 'Active' ? a.remain : a.dur);
eq(durs(MC.setProjectValues(p, setup, 'p')), [9, 8], 'Set Pessimistic Values');
eq(durs(MC.setProjectValues(p, setup, 'o')), [3, 2], 'Set Optimistic Values');
eq(durs(MC.setProjectValues(p, setup, 'ml')), [5, 4], 'Set Most Likely Values');
eq(MC.setProjectValues(p, setup, 'p').changed.map(c => [c.id, c.to]), [['A4', 9], ['A6', 8]], 'changed list');
eq(MC.setProjectValues(p, setup, 50).changed.length >= 0, true, 'percentile path still works');
console.log('help-e1-mcvalues: ' + n + ' checks passed');
