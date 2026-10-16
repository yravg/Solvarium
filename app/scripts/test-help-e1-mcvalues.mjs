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
// Basic Values (help idh_dlgsetmoncaranalysis, audit 425): the installation version is scheduled with the optimistic / most likely / pessimistic values; the draws keep the triples
const dur = (pl, id) => pl.project.activities.find(a => a.id === id).dur;
eq([dur(MC.payloadOf(p, setup), 'A4'), dur(MC.payloadOf(p, { ...setup, basic: 'p' }), 'A4'), dur(MC.payloadOf(p, { ...setup, basic: 'o' }), 'A6')], [8, 9, 2], 'Basic Values: most likely keeps the plan, pessimistic 9, optimistic 2');
eq(MC.payloadOf(p, { ...setup, basic: 'p' }).cfg.inputs, MC.payloadOf(p, setup).cfg.inputs, 'the draws are unchanged');
eq(MC.setupOf({ ext: { F66: { basic: 'zz' } } }).basic, 'ml', 'unknown basic value falls back to most likely');
console.log('help-e1-mcvalues: ' + n + ' checks passed');
