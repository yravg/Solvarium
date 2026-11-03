// ALICE materials (G7, docs/roadmap/alice-parity.md; Recipe Matrix "Material / Action / Qty", Resource pool "Type" Consumable | Reusable):
// a reusable material is held from the operation that Requires it to the operation of the same element that Supplies it back; the pool
// quantity caps what is held at once. Consumables are totalled and costed. Usage: npm run test:alice
import * as E from '../src/engine/engine.js';
import { stockCheck, resolveStock } from '../src/analysis/alice/materials.js';

let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };

function slabs(k = 3, shutters = 1) {
  const H = 200, acts = [];
  for (let i = 1; i <= k; i++) {
    const el = 'Slab' + i, al = (num, materials) => ({ element: el, num, materials });
    acts.push({ id: el + '.1', name: 'Install formwork', dur: 2, preds: [], req: {}, cal: 'wd5', crash: null, wbs: el, alice: al(1, [{ name: 'Shutters', action: 'Requires', qty: '1', amount: 1 }]) });
    acts.push({ id: el + '.2', name: 'Pour', dur: 1, preds: [{ id: el + '.1', type: 'FS', lag: 0 }], req: {}, cal: 'wd5', crash: null, wbs: el, alice: al(2, [{ name: 'Concrete', action: 'Requires', qty: 'el.volume', amount: 10 * i }]) });
    acts.push({ id: el + '.3', name: 'Strip formwork', dur: 1, preds: [{ id: el + '.2', type: 'FS', lag: 0 }], req: {}, cal: 'wd5', crash: null, wbs: el, alice: al(3, [{ name: 'Shutters', action: 'Supplies', qty: '1', amount: 1 }]) });
  }
  return { key: 'custom', name: 'slabs', unit: 'd', horizon: H, defaultCal: 'wd5', calendars: { wd5: E.makeCalendar('wd5', 'Mon-Fri', [1, 1, 1, 1, 1, 0, 0], 0, H) },
    resources: [], activities: acts, dayCost: 0, deadlineWd: null, penaltyPerDay: 0,
    alice: { materials: [{ name: 'Shutters', type: 'Reusable', qty: shutters, unitCost: 0 }, { name: 'Concrete', type: 'Consumable', qty: null, unitCost: 120 }] } };
}
const lev = (p) => E.airl(p, E.makeOrder(p, 'LST'));

const p = slabs();
const c0 = stockCheck(p, lev(p));
ok(c0.violations.length > 0 && c0.violations[0].material === 'Shutters' && c0.violations[0].use === 3, 'three slabs hold the one set of shutters at once: violation');
ok(c0.consumables.length === 1 && c0.consumables[0].total === 60 && c0.consumables[0].cost === 7200, 'concrete 10 + 20 + 30 = 60 at 120 = 7200');
const r = resolveStock(p);
ok(r.ok && stockCheck(r.project, r.res).violations.length === 0, 'resolved: never more shutters held than the pool has');
ok(r.res.makespanWd === 12, 'one set: slabs one after the other, 3 x 4 days = 12 (' + r.res.makespanWd + ')');
ok(r.project.activities.every(a => a.preds.every(l => !l.soft || l.run === 'mat')) && !E.findCycle(r.project.activities), 'added links soft, tagged mat, no loop');
const r2 = resolveStock(slabs(3, 2));
ok(r2.ok && r2.res.makespanWd === 8 && stockCheck(r2.project, r2.res).violations.length === 0, 'two sets: two slabs at a time, 8 days (' + r2.res.makespanWd + ')');
const lone = slabs(1); lone.activities = lone.activities.filter(a => a.id !== 'Slab1.3');
ok(stockCheck(lone, lev(lone)).warnings.some(w => /Supplies/.test(w)), 'Requires without a Supplies back in the element: held to the end, warned');
ok(stockCheck(slabs(), lev(slabs())).violations.length === c0.violations.length, 'input project untouched');

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
