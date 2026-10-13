// Probe-pack parity, material / cost / combination probes (MAT, COST, COMBO): regression cases taken from the probes.
// Part 1..n  tiny hand-built Spider JSON with numbers worked out on paper (2024-01-01 is a Monday; CAL = Mon-Fri 8-12 + 13-17).
// Last part  optional gate against the probe pack (PROBE_PACK or the owner's copy; SKIPs without it).
// Usage: npm run test:probe-matcost
import { existsSync, readFileSync } from 'node:fs';
import { sprjToSpiderJSON } from '../src/io/sprj.js';
import * as NW from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import { runSpiderLevel } from '../src/analysis/parity/spiderLevel.js';
import { build, act, link, sd, iso } from './spider-synth.mjs';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.message) || e).split('\n')[0]); } };
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);
const near = (a, b, m, tol = 1e-6) => ok(typeof a === 'number' && Math.abs(a - b) <= tol, `${m}${typeof a === 'number' && Math.abs(a - b) <= tol ? '' : `  [got ${a}, want ${b}]`}`);

function run(spj) {
  const net = NW.networkFromSpider(spj, { unit: 1000 }), res = solveTimeCpm(net), ix = {};
  net.tasks.forEach((tk, i) => { ix[tk.code] = i; });
  return { net, res, F: (c) => res.floats[ix[c]], R: (c) => ({ ES: iso(res.ES[ix[c]]), EF: iso(res.EF[ix[c]]) }) };
}

// ---------------------------------------------------------------- 1. an isolated milestone (no link at all) reserves up to the project finish
// Probes MAT02 S, MAT04 S1 / S2, COST02 F1, COST04 F1, CPM17 B (Academy cpm): a stock / funding milestone with no link has Super = FlexFin = TF = finish - EF
// (ReservSuperH 8, f_FlexFinH 8 ...), where a milestone with a link keeps super / flex 0 (test-spider-floats.mjs part 3).
// Here: S (milestone, data date Mon 08:00), L 40 h (Mon-Fri). Project finish Fri 17:00 = w40; S: ES w0, TF 40 h, super 40, flex finish 40, flex start 0, free 40.
await t('isolated milestone: super and flex finish reserve = finish - EF (probe MAT02 / COST02 / CPM17 cpm)', () => {
  const { F } = run(build({ acts: [act('S', 0), act('L', 40)] }));
  const s = F('S');
  near(s.tfH, 40, 'S total float 40 h'); near(s.superH, 40, 'S super 40 h'); near(s.superD, 5, 'S super 5 days'); near(s.superOwnH, 40, 'S super (own) 40 h');
  near(s.flexFinH, 40, 'S flex finish 40 h'); near(s.flexStartH, 0, 'S flex start 0'); near(s.freeH, 40, 'S free float 40 h');
});
await t('milestone with a link keeps super / flex 0 (18 owner milestone rows)', () => {
  const { F } = run(build({ acts: [act('A', 8), act('M', 0), act('L', 40)], links: [link('A', 'M')] }));
  const m = F('M'); near(m.superH, 0, 'M super 0'); near(m.flexFinH, 0, 'M flex finish 0');
});

// ---------------------------------------------------------------- 2. delay reason: of equal finish-start drivers Spider names the last link
// Probes COST02 / COST04 rsc_cost, RSC05 rsc_adv: A(16 h) and B(16 h) both end Tue 17:00, both link FS to C; the export names "Activity B" (the later link), never A.
const levelled = (acts, links) => runSpiderLevel({ spiderSource: build({ acts, links }) }, { field: 'start', direction: 'asc', variant: 'advance', unit: 1000 });
await t('levelled delay reason: tied finish-start predecessors name the last link (probes COST02, COST04, RSC05)', () => {
  const r = levelled([act('A', 16), act('B', 16), act('C', 8)], [link('A', 'C'), link('B', 'C')]);
  ok(r.ok, 'levelled');
  const d = r.rows.get('C').delay;
  eq(d.kind, 'logic', 'C is held by the logic'); eq(d.driver && d.driver.pred + ' ' + d.driver.type, 'B FS', 'C driver = B FS (last of the tied links)');
});
await t('levelled delay reason: a later finish still wins over link order', () => {
  eq(levelled([act('A', 24), act('B', 16), act('C', 8)], [link('A', 'C'), link('B', 'C')]).rows.get('C').delay.driver.pred, 'A', 'C driver = A (finishes last)');
});

// ---------------------------------------------------------------- 3. material / funding limits of Spider v26 (probes MAT02, MAT04, MAT05, COST02)
// The limit record of the engine: { id, label, use: { activity: amount }, lead: { activity: ms }, supplies: [{ code, time, amount }] }; a supply is the start of a producer
// (a milestone: instantaneous), the whole amount of an activity must be in stock at its start, a Fix consumer starts 2 working seconds before the supply (ASSUMED, MAT02).
// Dates: the data date is Mon 2024-01-01 08:00 (the probes: Mon 2026-01-19), so a probe date minus 18 days is the date below.
const U = Date.UTC, at = (d, h = 8, mi = 0, s = 0) => U(2024, 0, d, h, mi, s);
const lvl = (acts, links, limits) => runSpiderLevel({ spiderSource: build({ acts, links }) }, { field: 'alapStart', direction: 'asc', variant: 'advance', unit: 1000, limits });
const days = (r, c) => { const d = r.rows.get(c).delay; return d && d.kind === 'limit' ? (d.to - d.from) / 86400000 : null; };

await t('material Fix: the whole amount in stock at the start, the start is 2 working seconds before the supply (probe MAT02)', () => {
  const r = lvl([act('S', 0, { StartDir: sd(2024, 1, 3, 8) }), act('A', 16), act('B', 8)], [link('A', 'B')],
    [{ id: 'M', label: 'Material "Mat M" (Code: M)', use: { A: 100 }, lead: { A: 2000 }, supplies: [{ code: 'S', time: at(3), amount: 100 }] }]);
  ok(r.ok, 'levelled ' + (r.error || ''));
  eq(r.rows.get('A').S, at(2, 16, 59, 58), 'A start to the second');
  eq(r.rows.get('A').F, at(4, 16, 59, 58), 'A finish to the second');
  eq(r.rows.get('B').S, at(4, 16, 59, 58), 'B follows A');
  const d = r.rows.get('A').delay;
  eq(d && d.kind, 'limit', 'A delay kind limit'); eq(d && d.limit && d.limit.label, 'Material "Mat M" (Code: M)', 'A names the material');
  near(days(r, 'A'), 1 + (8 * 3600 + 59 * 60 + 58) / 86400, 'A delay in 24-hour days = 1.37497685', 1e-9);
  eq(r.rows.get('B').delay.kind, 'logic', 'B is held by its link');
  eq(r.res.LS[r.rows.get('S').i], at(3), 'S late start = its own date: the milestone feeding a stock snaps to the next working start, not to 17:00 of the day before');
});
await t('material Hour: no epsilon, the start is the supply that completes the amount (probe MAT04)', () => {
  const r = lvl([act('S1', 0), act('S2', 0, { StartDir: sd(2024, 1, 8, 8) }), act('A', 40), act('B', 8)], [link('A', 'B')],
    [{ id: 'M', label: 'Material "Mat M" (Code: M)', use: { A: 100 }, supplies: [{ code: 'S1', time: at(1), amount: 40 }, { code: 'S2', time: at(8), amount: 60 }] }]);
  eq(r.rows.get('A').S, at(8), 'A starts Mon 08:00 when the second supply completes 100'); eq(days(r, 'A'), 7, 'A waits 7 days');
  eq(r.rows.get('B').S, at(15), 'B Mon 08:00 a week later');
});
await t('material compete: the earlier alap start takes the first stock, the other waits for the next supply (probe MAT05)', () => {
  const r = lvl([act('S', 0), act('S2', 0, { StartDir: sd(2024, 1, 8, 8) }), act('A', 16), act('B', 24), act('D', 8)], [link('A', 'D'), link('B', 'D')],
    [{ id: 'M', label: 'Material "Mat M" (Code: M)', use: { A: 100, B: 100 }, lead: { A: 2000, B: 2000 }, supplies: [{ code: 'S', time: at(1), amount: 100 }, { code: 'S2', time: at(8), amount: 100 }] }]);
  eq(r.rows.get('B').S, at(1), 'B (alap earlier) takes the first stock at the data date'); eq(r.rows.get('A').S, at(5, 16, 59, 58), 'A waits for the second supply, 2 s before it');
  near(days(r, 'A'), 4 + (8 * 3600 + 59 * 60 + 58) / 86400, 'A waits 4.37497685 days', 1e-9);
  eq(r.rows.get('D').S, at(9, 16, 59, 58), 'D after A');
  eq(days(r, 'B'), 0, 'B still names the material, 0 days (ASSUMED: a Fix consumer starting when its stock arrives)');
});
await t('funding: the whole cost at the start from the cumulative funding, no epsilon (probe COST02); resource-constrained float through the funding dates', () => {
  const r = lvl([act('F1', 0), act('F2', 0, { StartDir: sd(2024, 1, 8, 8) }), act('A', 16), act('B', 16), act('C', 8)], [link('A', 'C'), link('B', 'C')],
    [{ id: 'TOTAL', label: 'Object "Total cost"', use: { A: 1000, B: 1000 }, supplies: [{ code: 'F1', time: at(1), amount: 1000 }, { code: 'F2', time: at(8), amount: 1000 }] }]);
  eq(r.rows.get('A').S, at(1), 'A starts at once'); eq(r.rows.get('B').S, at(8), 'B starts when the second funding arrives'); eq(days(r, 'B'), 7, 'B waits 7 days');
  eq(r.rows.get('B').delay.limit.label, 'Object "Total cost"', 'B names the object'); eq(r.rows.get('A').delay && r.rows.get('A').delay.kind, 'logic', 'A has no limit reason');
  eq(r.rows.get('C').S, at(10), 'C follows B');
  near(r.rows.get('A').rcTfH, 40, 'A float 40 h (bounded by C)'); near(r.rows.get('F1').rcTfH, 40, 'F1 float 40 h (its funding is A)');
  near(r.rows.get('B').rcTfH, 0, 'B critical'); near(r.rows.get('F2').rcTfH, 0, 'F2 critical');
});

await t('hidden stock links: a material binds every supply its draw overlaps (MAT04), a cost limit only the supply under the START of the draw (ASSUMED, COMBO02 rescost / resmatcost)', () => {
  const sup = [{ code: 'S1', time: at(1), amount: 40 }, { code: 'S2', time: at(8), amount: 60 }];
  const from = (id, label) => { const r = lvl([act('S1', 0), act('S2', 0, { StartDir: sd(2024, 1, 8, 8) }), act('A', 8)], [], [{ id, label, use: { A: 100 }, supplies: sup }]); return r.res.limitLinks.map(l => r.rows.get('S1').i === l.from ? 'S1' : 'S2').join(); };
  eq(from('M', 'Material "Mat M" (Code: M)'), 'S1,S2', 'material: both supplies');
  eq(from('TOTAL', 'Object "Total cost"'), 'S1', 'cost limit: the supply under the start of the draw only');
});

await t('material produced by an activity with a duration: supplied at its start, the consumer does not wait for its finish (probe MAT03)', () => {
  const r = lvl([act('A', 16), act('B', 16)], [], [{ id: 'M', label: 'Material "Mat M" (Code: M)', use: { B: 50 }, lead: { B: 2000 }, supplies: [{ code: 'A', time: at(1), amount: 50 }] }]);
  eq(r.rows.get('B').S, at(1), 'B starts with A'); eq(r.res.LS[r.rows.get('A').i], at(1), 'A late start = the data date (start-to-start stock link, not finish-to-start)');
  near(r.rows.get('A').rcTfH, 0, 'A critical'); near(r.rows.get('B').rcTfH, 0, 'B critical');
});

await t('constrained supplier: the stock arrives at the levelled start of the supplier, not its CPM start (ASSUMED: no probe has a constrained supplier)', () => {
  // X takes crew R2 on Monday, so the producer P (same crew) is levelled to Tuesday 08:00; C (listed before P, needs 50) must wait for P, not for P's CPM start
  const asg = (op) => ({ OperCode: op, ResCode: 'R2', Number: '1', Load: '100' });
  const r = runSpiderLevel({ spiderSource: build({ acts: [act('X', 8), act('C', 8), act('P', 8)], links: [], over: { assigns: [asg('X'), asg('P')] } }) },
    { field: 'alapStart', direction: 'asc', variant: 'advance', unit: 1000, limits: [{ id: 'M', label: 'Material "Mat M" (Code: M)', use: { C: 50 }, supplies: [{ code: 'P', time: at(1), amount: 50 }] }] });
  ok(r.ok, 'levelled ' + (r.error || ''));
  eq(r.rows.get('P').S, at(2), 'P levelled to Tuesday 08:00 by the crew'); eq(r.rows.get('C').S, at(2), 'C starts when P starts (its levelled start), not on Monday');
  eq(r.rows.get('C').delay && r.rows.get('C').delay.kind, 'limit', 'C waits for the material');
});
await t('consumption without any supply: the consumer is not held (ASSUMED: no probe levels a consumption without a supply)', () => {
  const r = lvl([act('A', 8)], [], [{ id: 'M', label: 'Material "Mat M" (Code: M)', use: { A: 100 }, supplies: [] }]);
  eq(r.rows.get('A').S, at(1), 'A starts at the data date'); eq(r.rows.get('A').delay && r.rows.get('A').delay.kind, 'logic', 'no limit reason');
});

await t('limits change the dispatch order: the priority list is the resource-feasible late start of the resource-only levelling (probe COMBO02 rescost)', () => {
  // R has 2 units; A (16 h) B (16 h) C (24 h) all feed D, F2 (funding 1000, Wed Jan 10) ends the project. CPM late starts: C Thu Jan 4 < A = B Fri Jan 5, so a plain CPM list is C, A, B and the cost limit
  // would let C take the whole first funding (A and B wait for F2). Spider starts A and B and holds C: the list is A, C, B (late starts 5 Jan 1 / 4 Jan 3 of the resource-only levelling: A Jan 3, C Jan 4, B Jan 5).
  const asg = (op) => ({ OperCode: op, ResCode: 'RX', Number: '1', Load: '100' });
  const r = runSpiderLevel({ spiderSource: build({ acts: [act('F1', 0), act('F2', 0, { StartDir: sd(2024, 1, 10, 8) }), act('A', 16), act('B', 16), act('C', 24), act('D', 8)], links: [link('A', 'D'), link('B', 'D'), link('C', 'D')],
    over: { resources: [{ Code: 'RX', Name: 'RX', Calen: 'CAL', Number: '2' }], assigns: [asg('A'), asg('B'), asg('C')] } }) },
  { field: 'alapStart', direction: 'asc', variant: 'advance', unit: 1000, limits: [{ id: 'TOTAL', label: 'Object "Total cost"', use: { A: 500, B: 500, C: 1000 }, supplies: [{ code: 'F1', time: at(1), amount: 1000 }, { code: 'F2', time: at(10), amount: 1000 }] }] });
  ok(r.ok, 'levelled ' + (r.error || ''));
  eq(r.rows.get('A').S, at(1), 'A starts at the data date'); eq(r.rows.get('B').S, at(1), 'B starts at the data date (funded by the first tranche)');
  eq(r.rows.get('C').S, at(10), 'C waits for the second funding'); eq(days(r, 'C'), 9, 'C waits 9 days'); eq(r.rows.get('D').S, at(15), 'D after C');
});

// The limits come from the file itself (option fileLimits = the MAT / TOTALCOST / COST flags of the run), no harness in between: what the app calls.
const fromFile = (over, fileLimits, acts, links = []) => runSpiderLevel({ spiderSource: build({ acts, links, over }) }, { field: 'alapStart', direction: 'asc', variant: 'advance', unit: 1000, fileLimits });
await t('limits derived from the file: material rows (a negative Fix supplies) give the MAT02 result with no limits passed in', () => {
  const over = { materials: [{ Code: 'M', Name: 'Mat M' }], activitiesMaterials: [{ MatCode: 'M', OperCode: 'S', Fix: '-100' }, { MatCode: 'M', OperCode: 'A', Fix: '100' }] };
  const r = fromFile(over, { mat: true }, [act('S', 0, { StartDir: sd(2024, 1, 3, 8) }), act('A', 16), act('B', 8)], [link('A', 'B')]);
  ok(r.ok, 'levelled ' + (r.error || ''));
  eq(r.rows.get('A').S, at(2, 16, 59, 58), 'A starts 2 s before the supply'); eq(r.rows.get('A').delay.limit.label, 'Material "Mat M" (Code: M)', 'A names the material');
  eq(fromFile(over, null, [act('S', 0, { StartDir: sd(2024, 1, 3, 8) }), act('A', 16), act('B', 8)], [link('A', 'B')]).rows.get('A').S, at(1), 'without the flag the rows are inert');
});
await t('limits derived from the file: cost rows with TOTALCOST give the funding limit (probe COST02)', () => {
  const over = { activitiesCosts: [{ CostCode: 'C', OperCode: 'F1', Fix: '-1000' }, { CostCode: 'C', OperCode: 'F2', Fix: '-1000' }, { CostCode: 'C', OperCode: 'A', Fix: '1000' }, { CostCode: 'C', OperCode: 'B', Fix: '1000' }] };
  const r = fromFile(over, { totalCost: true }, [act('F1', 0), act('F2', 0, { StartDir: sd(2024, 1, 8, 8) }), act('A', 16), act('B', 16)]);
  ok(r.ok, 'levelled ' + (r.error || '')); eq(r.rows.get('A').S, at(1), 'A is funded at once'); eq(r.rows.get('B').S, at(8), 'B waits for the second funding'); eq(r.rows.get('B').delay.limit.label, 'Object "Total cost"', 'B names the object');
});

// ---------------------------------------------------------------- 4. pack gate: the .sprj material Fix input (skips without the probe pack)
const PACK = (process.env.PROBE_PACK || 'E:/devReference/Spider Import/Grok files/Spider-Probes-Pack/Spider-Probes-Pack').replace(/\\/g, '/').replace(/\/?$/, '/');
const decode = (rel) => sprjToSpiderJSON(new Uint8Array(readFileSync(PACK + rel)), { name: rel });
const HAVE_PACK = existsSync(PACK + 'MANIFEST.csv');
if (!HAVE_PACK) console.log('\nSKIP pack gate: no probe pack at ' + PACK);
else await t('sprj decoder: a material Fix input (a supply is negative) is read (probes MAT02, MAT04)', () => {
  const m = (j) => Object.fromEntries(j.activitiesMaterials.map(r => [r.OperCode, r]));
  const a = m(decode('sprj/v26/MAT02_stock_delay.001.sprj'));
  eq(a.S && a.S.Fix, '-100', 'MAT02 S supplies Fix -100'); eq(a.A && a.A.Fix, '100', 'MAT02 A consumes Fix 100'); eq(a.A && a.A.Plan, '100', 'MAT02 A planned amount = its Fix'); eq(a.B, undefined, 'MAT02 B has no material row');
  const b = m(decode('sprj/v26/MAT04_two_supplies.001.sprj'));
  eq(b.S1 && b.S1.Fix, '-40', 'MAT04 S1 supplies 40'); eq(b.S2 && b.S2.Fix, '-60', 'MAT04 S2 supplies 60'); eq(b.A && b.A.Hour, '2.5', 'MAT04 A consumes 2.5 per hour'); eq(b.A && b.A.Fix, undefined, 'MAT04 A has no Fix');
});

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
