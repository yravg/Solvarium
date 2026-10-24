// XLG-234 golden cases of the scenario and vessel cores for engine-rs/golden/xlg-vessels.json (gen-engine-golden.mjs): weatherDowntime
// (analysis/xlg/weather.js), vesselUtilisation and simopsWindows (vesselUse.js), transitLeg and distanceTable (tracks.js). The hand-computed
// campaign of test-xlg-vessels.mjs, edges and refusals (output { error }), and 30 seeded synthetic campaigns (seed 5150, the tracks generator).
// Synthetic codes PF-01.. only.
import { weatherDowntime } from '../src/analysis/xlg/weather.js';
import { vesselUtilisation, simopsWindows } from '../src/analysis/xlg/vesselUse.js';
import { vesselTracks, transitLeg, distanceTable } from '../src/analysis/xlg/tracks.js';
import { synth } from './golden-xlg-tracks.mjs';

const run = (fn, input) => { try { return fn(input); } catch (e) { return { error: e.message }; } };
function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const OPS = ['JKT', 'TS', 'HKP', 'TIEIN', 'PAINT', 'OTHER'];

export function xlgVesselsGolden() {
  const limits = [{ op: 'JKT', hs: 1.5, wind: 15 }, { op: 'TS', hs: 1.2, wind: 12 }, { op: 'HKP', hs: 2.5, wind: 18 }, { op: 'TIEIN', hs: 2, wind: null }, { op: 'PAINT' }];
  const S = [[1.0, 10], [1.8, 10], [1.0, 16], [1.0, 10], [1.0, 10], [2.6, 10], [2.0, 10], [2.0, 19], [1.0, 5], [1.0, 10], [1.1, 13], [1.3, 10], [1.0, 10]].map(([hs, wind], day) => ({ day, hs, wind }));
  const wa = [{ id: 'H1', vessel: 'HLV', op: 'JKT', start: 0, end: 3 }, { id: 'H3', vessel: 'HLV', op: 'PAINT', start: 4, end: 6 }, { id: 'H4', vessel: 'HLV', op: 'TS', start: 9, end: 11 }, { id: 'D1', vessel: 'DSV', op: 'HKP', start: 5, end: 7 }];
  const weather = [
    ['campaign', { acts: wa, limits, series: S }],
    ['no series', { acts: wa, limits }],
    ['empty', {}],
    ['milestone and no vessel', { acts: [{ id: 'M', vessel: 'HLV', op: 'JKT', start: 2, end: 2 }, { id: 'x', op: 'JKT', start: 1, end: 2 }, { id: 'y', vessel: null, op: 'TS', start: 2, end: 4 }], limits, series: S }],
    ['null values and repeated day', { acts: wa, limits, series: [...S, { day: 1, hs: null, wind: 30 }, { day: 5, hs: 1, wind: null }] }],
    ['overlap on one vessel', { acts: [{ id: 'a', vessel: 'V', op: 'JKT', start: 0, end: 4 }, { id: 'b', vessel: 'V', op: 'TS', start: 2, end: 3 }, { id: 'c', vessel: 'V', op: 'TS', start: 2, end: 5 }], limits, series: S }],
    ['refuse fractional', { acts: [{ id: 'x', start: 0.5, end: 2 }] }],
    ['refuse end before start', { acts: [{ id: 'x', start: 3, end: 2 }] }],
    ['refuse series day', { series: [{ day: 1.5, hs: 1 }] }],
    ['refuse limit', { limits: [{ op: 'JKT', hs: -1 }] }],
    ['refuse limit text', { limits: [{ op: 'TS', wind: '12' }] }],
    ['refuse never workable', { acts: [{ id: 'x', op: 'JKT', start: 0, end: 1 }], limits, series: Array.from({ length: 3700 }, (_, day) => ({ day, hs: 9 })) }],
  ];
  const util = [], simops = [], transit = [], table = [];
  const camp = synth(1); // a fixed seeded campaign of the tracks golden
  for (let s = 0; s < 30; s++) {
    const input = synth(5150 + s), r = rng(5150 + s), tr = vesselTracks(input);
    weather.push([`synthetic ${5150 + s}`, {
      acts: input.acts.map((a, i) => ({ id: a.id, vessel: r() < 0.1 ? null : a.vessel, op: OPS[i % OPS.length], start: a.start, end: a.end })), limits,
      series: Array.from({ length: 40 }, (_, day) => ({ day: day - 2, hs: Math.round(r() * 300) / 100, wind: r() < 0.1 ? null : Math.round(r() * 250) / 10 })),
    }]);
    util.push([`synthetic ${5150 + s}`, { tracks: tr, period: 1 + (s % 9), rates: Object.fromEntries(input.vessels.map((v, i) => [v, i * 37.5])) }]);
    simops.push([`synthetic ${5150 + s}`, tr.simops]);
    const ps = tr.platforms;
    transit.push([`synthetic ${5150 + s}`, { a: { code: ps[0].code, lat: ps[0].lat, lon: ps[0].lon }, b: { code: ps[ps.length - 1].code, lat: ps[ps.length - 1].lat, lon: ps[ps.length - 1].lon }, speedKn: [0, 3, 8, 12.5, 25, 26][s % 6], allowPct: [0, 15, 100, -1, 101][s % 5], departH: s * 1.25 }]);
    table.push([`synthetic ${5150 + s}`, ps]);
  }
  util.push(['no vessels', { tracks: { vessels: [] } }], ['never works', { tracks: { vessels: [{ id: 'X', days: [{ day: 4, state: 'idle' }, { day: 5, state: 'idle' }] }] }, period: 1 }],
    ['refuse period', { tracks: vesselTracks(camp), period: 0 }], ['refuse rate', { tracks: vesselTracks(camp), rates: { HLV: '9' } }]);
  simops.push(['joined', [1, 2, 3, 5].map(day => ({ day, platform: 'PF-01', kind: 'work', vessels: ['A', 'B'], standby: [] })).concat([{ day: 2, platform: 'PF-02', kind: 'standby', vessels: ['A'], standby: ['C'] }])], ['empty', []],
    ['refuse day', [{ day: 1.5, platform: 'PF-01', kind: 'work', vessels: ['A'], standby: [] }]]);
  const P1 = { code: 'PF-01', lat: 0, lon: 99 }, P2 = { code: 'PF-02', lat: 0, lon: 100 };
  transit.push(['leg', { a: P1, b: P2, speedKn: 10, allowPct: 15, departH: 18 }], ['same', { a: P1, b: P1, speedKn: 10 }], ['defaults', { a: P1, b: P2, speedKn: 8 }], ['bad', { a: P1, b: P2, speedKn: 30, allowPct: 120 }]);
  table.push(['campaign', [P1, P2, { code: 'PF-03', lat: 0, lon: 109 }]], ['empty', []]);
  const out = (fn, list) => list.map(([label, input]) => ({ label, input, output: run(fn, input) }));
  return { weather: out(weatherDowntime, weather), util: out(vesselUtilisation, util), simops: out(simopsWindows, simops), transit: out(transitLeg, transit), table: out(distanceTable, table) };
}
