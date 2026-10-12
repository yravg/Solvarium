// RCS-012 Hammock minimum quantity / workload under levelling: spiderRsc.js hammockBooking, spiderLevel.js (options, usage), calcOptions.js (F18 record).
//
// What Spider documents (PRD 6.5, "Hammocks under levelling"): a hammock never drives; its resource demand follows its span, which the levelling moves; the
// "hammock minimum" setting changed the House A result ("hammock min 0" vs "hammock minimum = quantity"); the product must expose the control. The assignment
// fields NumberMin ("Quantity [Minimal]") and LoadMin ("Workload [Minimal]") are in the Spider field list. No export or document gives the arithmetic, so:
// ASSUMED (spiderRsc.js hammockBooking): after the levelling, in table order, a hammock takes from each resource what its assignment asks for (Number x Load / 100), at most
// what the other activities leave free over its whole span (constant over the span), never below its minimum: 'zero' = 0, 'quantity' = the asked units x NumberMin / Number
// (NumberMin blank: the whole asked quantity), 'workload' = the asked units x LoadMin / Load (blank: the whole). Units above the free capacity are reported (`over`) and
// shown as an overload; they never move an activity (a hammock stays non-driving). Default (option absent) = nothing booked, byte for byte as before.
// Hand calculation (calendar Mon-Fri 08:00-12:00 + 13:00-17:00, 8 h a day; Monday 2024-01-01; RX capacity 3):
//   A 16 h (RX 2) Mon-Tue; B 8 h (RX 1) after A, Wed. Hammock H and H2 from the start of A (SS) to the finish of B (FF): Mon 08:00 - Wed 17:00 = 24 working hours.
//   Others use RX: Mon-Tue 2, Wed 1 -> free = 1 over the span.
//   H : Number 3, Load 100, NumberMin 2, LoadMin 50.   H2: Number 3, Load 100, no minimum.   (H is placed first, H2 sees what H took)
//   zero    : H takes min(3, max(0, 1)) = 1; H2 free = 1 - 1 = 0 -> 0.                                   no overload
//   quantity: H floor 3 x 2/3 = 2 -> 2, over 2 - 1 = 1;  H2 free = 1 - 2 < 0 -> 0, floor 3 -> 3, over 3.   Monday RX = 2 + 2 + 3 = 7 > 3
//   workload: H floor 3 x 50/100 = 1.5 -> 1.5, over 0.5;  H2 floor 3 -> 3, over 3.                           Monday RX = 2 + 1.5 + 3 = 6.5
// Optional real-export gate: none exists (no Spider export in hand carries a hammock with an assignment under levelling): the suite prints it as SKIP.
//
// Usage: npm run test:hammock-min
import * as RSC from '../src/analysis/parity/spiderRsc.js';
import * as NW from '../src/analysis/parity/network.js';
import * as SP from '../src/io/spider.js';
import { runSpiderLevel, levelledForApp, normalizeLevelOptions } from '../src/analysis/parity/spiderLevel.js';
import { normalizeRcsOptions, rcsLevelExtras, RCS_SUPPORT } from '../src/workspace/logic/calcOptions.js';
import { build, act, link, iso } from './spider-synth.mjs';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const t = (name, fn) => {
  console.log(name);
  try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')); }
};
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}${JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`}`);
const near = (a, b, m) => ok(Math.abs(a - b) < 1e-9, `${m}${Math.abs(a - b) < 1e-9 ? '' : `  [got ${a}, want ${b}]`}`);

const asg = (op, rc, number, load = 100, x = {}) => ({ OperCode: op, ResCode: rc, Number: String(number), Load: String(load), ...x });
const HM = () => build({
  acts: [act('A', 16), act('B', 8), act('H', 100, { DPH: 'Hammock' }), act('H2', 100, { DPH: 'Hammock' })],
  links: [link('A', 'B'), link('A', 'H', 'SS'), link('B', 'H', 'FF'), link('A', 'H2', 'SS'), link('B', 'H2', 'FF')],
  over: {
    resources: [{ Code: 'RX', Name: 'Res RX', Number: '3', Calen: 'CAL' }],
    assigns: [asg('A', 'RX', 2), asg('B', 'RX', 1), asg('H', 'RX', 3, 100, { NumberMin: '2', LoadMin: '50' }), asg('H2', 'RX', 3)],
  },
});
const solve = () => { const spj = HM(), net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj); return { net, model, res: RSC.solveSpiderRsc(net, model, {}) }; };
const row = (b, code) => b.find(h => h.code === code);

t('hammockBooking: zero / quantity / workload on the hand-computed project', () => {
  const { net, model, res } = solve();
  ok(res.ok && !res.hammocks, 'the plain levelling reports no hammock booking (opt-in)');
  const Uh = 3600000 / net.unit;
  const z = RSC.hammockBooking(net, model, res, 'zero'), q = RSC.hammockBooking(net, model, res, 'quantity'), w = RSC.hammockBooking(net, model, res, 'workload');
  eq(z.map(h => h.code), ['H', 'H2'], 'one entry per hammock, table order');
  eq([iso(row(z, 'H').S), iso(row(z, 'H').F), row(z, 'H').hours], ['2024-01-01 08:00', '2024-01-03 17:00', 24], 'H spans Mon 08:00 - Wed 17:00 = 24 working hours (the levelled dates of the predecessors)');
  const u = (b, c) => row(b, c).use.map(x => [x.res, +x.want.toFixed(6), +x.free.toFixed(6), +x.units.toFixed(6), +x.over.toFixed(6)]);
  eq(u(z, 'H'), [['RX', 3, 1, 1, 0]], 'zero, H: asks 3, 1 free, takes 1');
  eq(u(z, 'H2'), [['RX', 3, 0, 0, 0]], 'zero, H2: H took the free unit: 0');
  eq(u(q, 'H'), [['RX', 3, 1, 2, 1]], 'quantity, H: floor 3 x 2/3 = 2 beats the 1 free: over by 1');
  eq(u(q, 'H2'), [['RX', 3, 0, 3, 3]], 'quantity, H2: no NumberMin = the whole quantity 3, free 0 (H took 2 of 1): over by 3');
  eq(u(w, 'H'), [['RX', 3, 1, 1.5, 0.5]], 'workload, H: floor 3 x 50 / 100 = 1.5: over by 0.5');
  eq(u(w, 'H2'), [['RX', 3, 0, 3, 3]], 'workload, H2: no LoadMin = the whole quantity: over by 3');
  ok(Uh > 0, 'unit-aware (seconds net)');
  eq(RSC.hammockBooking(net, model, res, 'bogus'), null, 'an unknown mode books nothing');
  eq(RSC.hammockBooking(net, model, res, undefined), null, 'no mode books nothing');
});

t('a hammock stays non-driving: the levelled dates are identical with and without the option', () => {
  const { project } = SP.spiderToProject(HM());
  const off = runSpiderLevel(project, {}), on = runSpiderLevel(project, { hammockMin: 'quantity' });
  ok(off.ok && on.ok, 'both level');
  const dates = (r) => JSON.stringify([...r.rows.values()].map(x => [x.code, x.S, x.F]));
  eq(dates(on), dates(off), 'every start and finish (hammocks included) is the same');
  eq(off.res.hammocks, undefined, 'off: no booking on the run');
  eq(on.res.hammocks.map(h => h.code), ['H', 'H2'], 'on: the run carries the booking');
  eq(runSpiderLevel(project, { hammockMin: 'bogus' }).res.hammocks, undefined, 'an unknown value is dropped by the option check');
});

t('the booking is on the resource: usage and overloads follow the minimum', () => {
  const { project } = SP.spiderToProject(HM());
  const day0 = Date.UTC(2024, 0, 1), peak = (hm) => { const run = runSpiderLevel(project, hm ? { hammockMin: hm } : {}); return { u: levelledForApp(project, run, { day0 }).usage.RX, ov: levelledForApp(project, run, { day0 }).overloads }; };
  const off = peak(), z = peak('zero'), q = peak('quantity'), w = peak('workload');
  eq([off.u[0], off.u[1], off.u[2]], [2, 2, 1], 'off: the hammocks use nothing (A 2, A 2, B 1)');
  eq(off.ov.length, 0, 'off: no overload');
  eq([z.u[0], z.u[2]], [3, 2], 'zero: Monday 2 + 1 + 0 = 3, Wednesday 1 + 1 = 2');
  eq(z.ov.length, 0, 'zero: never above the capacity');
  eq([q.u[0], q.u[1], q.u[2]], [7, 7, 6], 'quantity: Monday 2 + 2 + 3 = 7; Wednesday 1 + 2 + 3 = 6');
  eq(q.ov.map(o => [o.res, o.from, o.to, o.peak]), [['RX', 0, 3, 7]], 'quantity: RX overloaded Mon-Wed, peak 7 (capacity 3)');
  eq([w.u[0], w.u[2]], [6.5, 5.5], 'workload: Monday 2 + 1.5 + 3 = 6.5');
});

t('NumberMin is kept in the Spider source and read by the model', () => {
  ok(SP.KEEP_COLS.assigns.includes('NumberMin'), 'the reduced source keeps the NumberMin column');
  const m = RSC.readSpiderResourceModel(HM());
  near(m.hamMin.get('H').get('RX').quantity, 2 / 3, 'H: NumberMin 2 of Number 3');
  near(m.hamMin.get('H').get('RX').workload, 0.5, 'H: LoadMin 50 of Load 100');
  eq(m.hamMin.get('H2').get('RX'), { quantity: null, workload: null }, 'H2: blank minimums');
  eq([...m.hamMin.keys()], ['H', 'H2'], 'only hammocks');
});

t('options: the F18 record, the engine option and the support flag', () => {
  eq([normalizeRcsOptions(null).hammockMin, normalizeRcsOptions({ hammockMin: 'quantity' }).hammockMin, normalizeRcsOptions({ hammockMin: 'x' }).hammockMin], ['off', 'quantity', 'off'], 'off by default; only the three modes are kept');
  eq([rcsLevelExtras(normalizeRcsOptions({})).hammockMin, rcsLevelExtras(normalizeRcsOptions({ hammockMin: 'workload' })).hammockMin], [null, 'workload'], 'a run without it clears it (explicit null), a run with it passes the mode');
  eq([normalizeLevelOptions({ hammockMin: 'zero' }).hammockMin, normalizeLevelOptions({ hammockMin: null }).hammockMin, normalizeLevelOptions({ hammockMin: 7 }).hammockMin], ['zero', undefined, undefined], 'the levelling option check');
  eq(RCS_SUPPORT.hammockMin, 'yes', 'flag yes: booked, reported and shown as an overload (proven above)');
});

console.log('real-export gate: SKIP (no Spider export with a levelled hammock that carries an assignment is available)');
console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
