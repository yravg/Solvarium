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

// ---------------------------------------------------------------- 3. pack gate: the .sprj material Fix input (skips without the probe pack)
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
