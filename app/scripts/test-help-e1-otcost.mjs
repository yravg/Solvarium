// Help wave E1 (overtime in the cost roll-up, audit 256-259 / calcOvertime): the RES cost component of the cost model (F32 total) carries the overtime surcharge the
// assignment cost already had: an overtime object +100 % on a Sat + Sun calendar over a 56 h week costs 72 / 56 of the plain resource cost; a component with
// "Calculate overtime" off takes none. Hand-computed on the 24/7 day-grid project j30.
// Usage: node scripts/test-help-e1-otcost.mjs   (npm run test:help-e1-otcost)
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { makeCtx } from '../src/workspace/logic/ctx.js';
import * as C from '../src/workspace/logic/costModel.js';
import * as RM from '../src/workspace/logic/resModel.js';
import * as OO from '../src/workspace/logic/overtimeObjects.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const near = (a, b, m, tol = 1e-6) => { assert.ok(Math.abs(a - b) <= tol, m + ' expected ' + b + ' got ' + a); n++; };
const j = E.buildJ30(), withWE = { ...j, calendars: { ...j.calendars, WE: { ...j.calendars[j.defaultCal], week: [0, 0, 0, 0, 0, 1, 1] } } };
const r0 = RM.readAssignments(withWE).rows[0], rid = r0.code;
const withOT = OO.setOvertimeObjects(withWE, [{ code: 'OT1', name: 'Weekend', calendar: 'WE', comps: [{ comp: '*', pct: 100 }], resources: [rid] }]).project;
const resCost = (proj, edit) => {
  const m = C.seedModel(proj); if (edit) edit(m.components.find(c => c.system === 'res'));
  const c = C.calcModel(m, makeCtx(proj, E.solveCPM(proj), '2024-07-15'));
  return c.lines.filter(l => l.comp === 'RES' && l.res === rid).reduce((s, l) => s + l.daily.reduce((q, d) => q + d[1], 0), 0);
};
const plain = resCost(withWE);
ok(plain > 0, 'fixture: the resource has a RES cost');
near(resCost(withOT) / plain, 72 / 56, 'overtime object +100 % on the weekend calendar: 72 / 56');
near(resCost(withOT, c => { c.calcOvertime = false; }) / plain, 1, 'Calculate overtime off on the RES component: no surcharge');
console.log('help-e1-otcost: ' + n + ' checks passed');
