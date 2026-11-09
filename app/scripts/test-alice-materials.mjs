// ALICE materials (G7 + G39 cash, docs/roadmap/alice-parity.md; Recipe Matrix "Material / Action / Qty", Resource pool "Type" Consumable | Reusable):
// a reusable material is held from the operation that Requires it to the operation of the same element that Supplies it back; the pool
// quantity caps what is held at once. A consumable is totalled and costed; with a Provides delivery it is also a balance that may not go below 0. Usage: npm run test:alice
import * as E from '../src/engine/engine.js';
import { stockCheck, resolveStock, cashCheck } from '../src/analysis/alice/materials.js';
import { describeFromSettings, editorFor, editorReduce } from '../src/agent/workflow/scenarioEditor.js';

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

// G39 cash: a consumable with Provides is a balance (Provides on finish, Requires on start). No Provides: totals only.
function cashJob(opts = {}) {
  const H = 40, provides = opts.provides !== false, aAmt = opts.aAmt ?? 60, bAmt = opts.bAmt ?? 60;
  const al = (materials) => ({ element: 'Job', materials });
  const row = (id, name, dur, day, materials) => ({ id, name, dur, preds: [], req: {}, cal: 'all', crash: null, wbs: id, alice: al(materials), ...(day != null ? { cstr: { type: 'SNET', day } } : {}) });
  const pays = opts.pays || [{ id: 'Pay', name: 'Funding', day: 10, amount: 100 }];
  const acts = [
    ...pays.map(p => row(p.id, p.name, 0, p.day, provides ? [{ name: 'Cash', action: 'Provides', amount: p.amount }] : [])),
    row('C1', 'Buy A', 2, null, [{ name: 'Cash', action: 'Requires', amount: aAmt }]),
    row('C2', 'Buy B', 2, null, [{ name: 'Cash', action: 'Requires', amount: bAmt }]),
  ];
  return { key: 'custom', name: 'cash', unit: 'd', horizon: H, defaultCal: 'all', calendars: { all: E.makeCalendar('all', 'All', [1, 1, 1, 1, 1, 1, 1], 0, H) },
    resources: [], activities: acts, dayCost: 0, deadlineWd: null, penaltyPerDay: 0,
    alice: { materials: [{ name: 'Cash', type: 'Consumable', qty: null, unitCost: 1 }] } };
}
const open = cashJob({ provides: false });
const openLev = lev(open), openFix = resolveStock(open);
ok(!cashCheck(open, openLev).limited.length && cashCheck(open, openLev).warnings.some(w => w.code === 'no-provider' && w.name === 'Cash'), 'Requires and no Provides: no cash limit, a missing-provider warning');
ok(openFix.ok && openFix.res.makespan === openLev.makespan && openFix.res.S.C1 === 0 && openFix.res.S.C2 === 0 && openFix.project.activities.every(a => a.preds.every(l => l.run !== 'mat')), 'no Provides: the plan is unchanged');
ok(stockCheck(open, openLev).consumables[0].total === 120 && stockCheck(open, openLev).consumables[0].cost === 120, 'no Provides: totals and cost stay');

const over = cashJob();
const over0 = cashCheck(over, lev(over));
ok(over0.limited[0].short.includes(0) && over0.limited[0].short.includes(10), 'two draws of 60 at day 0 against a day-10 delivery of 100: short from day 0');
const overFix = resolveStock(over);
const overRes = overFix.res || lev(overFix.project);
ok(overRes.S.C2 === 10 && overRes.S.C1 === 10, 'both draws wait for the delivery; the second starts on day 10 (' + overRes.S.C2 + ')');
ok(overFix.project.activities.find(a => a.id === 'C2').preds.some(l => l.id === 'Pay' && l.type === 'FS' && l.soft && l.run === 'mat'), 'the wait is a soft FS from the provider, run mat');
const overCash = cashCheck(overFix.project, overRes);
ok(!overFix.ok && overCash.limited[0].short[0] === 10 && overCash.limited[0].weeks[0].end === 0 && overCash.limited[0].weeks[1].end === -20, '60+60 cannot be covered by 100: still short from day 10, week balances 0 then -20 (' + JSON.stringify(overCash.limited[0].weeks) + ')');

const fit = cashJob({ aAmt: 50, bAmt: 50 });
const fitFix = resolveStock(fit);
ok(fitFix.ok && fitFix.res.S.C1 === 10 && fitFix.res.S.C2 === 10, '50+50 is covered on the delivery day');
const fitCash = fitFix.cash.limited[0];
ok(fitCash.short.length === 0 && JSON.stringify(fitCash.weeks) === JSON.stringify([{ week: 0, end: 0, min: 0 }, { week: 1, end: 0, min: 0 }]), 'hand balance: week 0 ends 0, week 1 (through the delivery) ends 0 (' + JSON.stringify(fitCash.weeks) + ')');
const replay = E.airl(fitFix.project, fitFix.order);
ok(replay.ok && replay.makespan === fitFix.res.makespan && replay.S.C1 === fitFix.res.S.C1 && replay.S.C2 === fitFix.res.S.C2, 'the repaired order replays through plain airl');
const src = cashJob(), snap = JSON.stringify(src.activities);
resolveStock(src);
ok(JSON.stringify(src.activities) === snap, 'resolve does not edit the input project');

const early = cashJob({ pays: [{ id: 'P5', name: 'Small', day: 5, amount: 10 }, { id: 'P10', name: 'Main', day: 10, amount: 100 }], aAmt: 60, bAmt: 0 });
const earlyFix = resolveStock(early);
ok(earlyFix.ok && earlyFix.res.S.C1 === 10 && earlyFix.project.activities.find(a => a.id === 'C1').preds.some(l => l.id === 'P10' && l.run === 'mat') && !earlyFix.project.activities.find(a => a.id === 'C1').preds.some(l => l.id === 'P5'), 'the earliest Provides that covers 60 is day 10, not the day-5 delivery of 10');

const formula = cashJob({ aAmt: '30*2', bAmt: 40 });
const formulaFix = resolveStock(formula);
ok(formulaFix.ok && formulaFix.cash.limited[0].weeks[1].end === 0, 'a formula amount is evalAmount (30*2 = 60); with 40 the delivery of 100 ends at 0');

const scen = { activities: [], resources: [{ id: 'C', name: 'Crew', cap: 1, rate: 0 }], alice: {} };
const s1 = editorReduce(scen, editorFor(scen), { type: 'avail', id: 'C', value: 2 });
const s2 = editorReduce(scen, editorFor(scen), { type: 'avail', id: 'C', value: 3 });
ok(describeFromSettings(scen, s1) === 'Crew available 2 (base 1).', 'one lever fills one sentence');
ok(describeFromSettings(scen, s2) === 'Crew available 3 (base 1).', 'a second scenario that differs in that lever gets its own sentence');
ok(describeFromSettings(scen, s1, 'id') === 'Crew tersedia 2 (dasar 1).', 'the same sentence in Indonesian');
ok(editorReduce(scen, s1, { type: 'from-settings' }).describe === 'Crew available 2 (base 1).', 'Describe from settings writes that sentence onto the scenario');

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
