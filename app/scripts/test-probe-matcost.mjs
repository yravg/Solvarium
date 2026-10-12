// Probe-pack parity, material / cost / combination probes (MAT, COST, COMBO): regression cases taken from the probes.
// Part 1..n  tiny hand-built Spider JSON with numbers worked out on paper (2024-01-01 is a Monday; CAL = Mon-Fri 8-12 + 13-17).
// Last part  optional gate against the probe pack (PROBE_PACK or the owner's copy; SKIPs without it).
// Usage: npm run test:probe-matcost
import { existsSync } from 'node:fs';
import * as NW from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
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

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
