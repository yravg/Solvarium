// Help wave E1 (cost component periods, help idh_costperprop, audit 127-129): a cost period has a Start, a Finish, a Recurrence period and a "Use in calculations" flag,
// and its value is a unit cost or a % of the previous value. Hand-computed on one component with unit cost 10, day 0 = Mon 2024-07-15:
//   period 17-19 Jul at 20 -> days 2, 3, 4 cost 20, day 5 is back at 10;  as +50 % of the previous value -> 15
//   weekly repeat -> the same three days of the next week (days 9, 10, 11);  Use off -> ignored;  no Finish -> open-ended as before (a rate holds on).
// Usage: node scripts/test-help-e1-costperiods.mjs   (npm run test:help-e1-costperiods)
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as C from '../src/workspace/logic/costModel.js';

let n = 0; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const START = '2024-07-15', p = E.buildConstruction();
const m0 = C.seedModel(p), comp = m0.components.find(c => c.system === 'td') || m0.components[0];
const withComp = { ...m0, components: m0.components.map(c => (c.id === comp.id ? { ...c, unitCost: 10 } : c)) };
const c10 = withComp.components.find(c => c.id === comp.id);
const set = (list) => { const r = C.setPeriods(withComp, comp.id, list); assert.ok(r.ok, r.error); return r.model; };
const rates = (m, ts) => ts.map(t => C.rateAt(m, c10, t, START));
const T = [0, 1, 2, 3, 4, 5, 6, 9, 10, 11, 12];

eq(rates(withComp, T), T.map(() => 10), 'no periods: the base unit cost');
eq(rates(set([{ date: '2024-07-17', finish: '2024-07-19', rate: 20 }]), T), [10, 10, 20, 20, 20, 10, 10, 10, 10, 10, 10], 'a finished period holds from Start to Finish inclusive, then the previous value is back');
eq(rates(set([{ date: '2024-07-17', finish: '2024-07-19', pct: 50 }]), [1, 2, 4, 5]), [10, 15, 15, 10], 'a % period is the % of the previous value');
eq(rates(set([{ date: '2024-07-17', finish: '2024-07-19', rate: 20, repeat: 'weekly' }]), T), [10, 10, 20, 20, 20, 10, 10, 20, 20, 20, 10], 'weekly: the same three days of the next week');
eq(rates(set([{ date: '2024-07-17', finish: '2024-07-19', rate: 20, use: false }]), T), T.map(() => 10), 'Use in calculations off: ignored');
eq(rates(set([{ date: '2024-07-17', rate: 20 }]), [1, 2, 9]), [10, 20, 20], 'no Finish: open-ended as before');
eq(rates(set([{ date: '2024-07-17', rate: 20 }, { date: '2024-07-18', finish: '2024-07-18', rate: 99 }]), [2, 3, 4]), [20, 99, 20], 'a one-day period inside an open-ended one wins on its day');
eq(rates(set([{ date: '2024-07-17', rate: 20 }, { date: '2024-07-22', rate: '', pct: 50 }]), [2, 7]), [20, 30], 'open-ended % periods chain as before');
// validation at the boundary
eq(C.setPeriods(withComp, comp.id, [{ date: '2024-07-19', finish: '2024-07-17', rate: 5 }]).ok, false, 'Finish before Start refused');
eq(C.setPeriods(withComp, comp.id, [{ date: '2024-07-17', finish: '2024-07-19', rate: 5, repeat: 'daily' }]).ok, false, 'unknown recurrence refused');
eq(C.setPeriods(withComp, comp.id, [{ date: '2024-07-17', finish: 'x', rate: 5 }]).ok, false, 'bad Finish refused');
// the roll-up reads them
console.log('help-e1-costperiods: ' + n + ' checks passed');
