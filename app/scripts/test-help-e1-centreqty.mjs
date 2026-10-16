// Help wave E1 (resource centre properties, audit 250-252): "Calculate Quantity [Scheduled] as a simple sum". Yes = sum of each assigned member's
// maximum quantity (number x load); No = the most members working at the same moment. Windows ({ rid: [from, to) }) say when a member works; default = whole activity.
// Usage: node scripts/test-help-e1-centreqty.mjs   (npm run test:help-e1-centreqty)
import assert from 'node:assert/strict';
import * as M from '../src/workspace/logic/resMaster.js';

let n = 0; const eq = (a, b, m) => { assert.equal(a, b, m); n++; };
const base = { resources: [{ id: 'R1', cap: 5 }, { id: 'R2', cap: 5 }, { id: 'R3', cap: 5 }], acts: [{ id: 'A', req: { R1: 2, R2: 3, R3: 4 }, load: { R1: 50 } }], ext: {} };
const withC = (simple) => M.setCentre(base, { id: 'C', name: 'Crew', members: ['R1', 'R2'], simpleSum: simple }).project;
const centre = (p) => M.readCentres(p)[0], act = base.acts[0];
eq(centre(withC(true)).simpleSum, true, 'flag stored');
eq(centre(withC(undefined)).simpleSum, false, 'off by default');
eq(M.centreQuantity(centre(withC(true)), act), 4, 'simple: 2 x 50% + 3 = 4, R3 is not a member');
eq(M.centreQuantity(centre(withC(false)), act), 4, 'no windows: everybody works together = 4');
const w = { R1: [0, 5], R2: [5, 10] };
eq(M.centreQuantity(centre(withC(true)), act, w), 4, 'simple sum ignores timing');
eq(M.centreQuantity(centre(withC(false)), act, w), 3, 'max-sum: R1 then R2 never together, peak = 3');
eq(M.centreQuantity(centre(withC(false)), act, { R1: [0, 6], R2: [5, 10] }), 4, 'overlap 5..6 = 1 + 3');
eq(M.centreQuantity(centre(withC(true)), { id: 'B', req: { R3: 1 } }), 0, 'no member assigned = 0');
import * as T from '../src/workspace/logic/tableEngine.js';
const col = T.catalog('activities', withC(true)).find(f => f.key === 'rcq.C');
eq(!!col, true, 'the Gantt column registry offers the centre column');
eq(col.get(act), 4, 'column value = centre quantity');
console.log('help-e1-centreqty: ' + n + ' checks passed');
