// RS-XLG.4 golden cases of the vessel tracks core (analysis/xlg/tracks.js) for engine-rs/golden/xlg-tracks.json (gen-engine-golden.mjs):
// utmToLatLon points (north, south, zone edges) and vesselTracks runs: the hand-computed campaign of test-xlg-tracks.mjs, edges and
// refusals (output { error }), and 30 seeded synthetic campaigns (seed 4711). Synthetic codes PF-01.. and coordinates only.
import { utmToLatLon, vesselTracks } from '../src/analysis/xlg/tracks.js';

function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const run = (input) => { try { return vesselTracks(input); } catch (e) { return { error: e.message }; } };

const LABELS = [(p) => `${p} JKT`, (p) => `Touch Up Paint ${p}`, (p) => `Remove TS (${p})`, (p) => `${p} Hook Up`, (p) => `${p}JKT`, () => 'WOW', () => 'Transit', () => 'Field move'];

export function synth(seed) {
  const r = rng(seed), int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  const nP = int(3, 8), coords = [];
  for (let i = 1; i <= nP; i++) {
    const code = 'PF-' + String(i).padStart(2, '0');
    coords.push(r() < 0.2 ? { code, lat: 7 + r() * 3, lon: 100 + r() * 3 } : { code, e: 600000 + Math.round(r() * 300000 * 100) / 100, n: 800000 + Math.round(r() * 300000 * 100) / 100 });
  }
  const vessels = Array.from({ length: int(1, 4) }, (_, i) => ['HLV', 'DSV', 'PLB', 'CSV'][i]);
  const acts = [];
  for (const v of vessels) {
    let t = int(0, 4);
    for (let k = 0, n = int(2, 9); k < n; k++) {
      const p = coords[int(0, nP - 1)].code, dur = int(0, 5), lab = LABELS[int(0, LABELS.length - 1)](p);
      acts.push({ id: `${v}-${k + 1}`, label: lab, vessel: v, start: t, end: t + dur });
      t += dur + int(-1, 4);
    }
  }
  return { acts, vessels, coords, zone: 47, south: false, speedKn: [3, 8, 10.5, 12][int(0, 3)] };
}

export function xlgTracksGolden() {
  const utm = [
    { e: 444500, n: 3688500, zone: 38, south: false }, { e: 306130, n: 4726010, zone: 19, south: false },
    { e: 500000, n: 0, zone: 47, south: false }, { e: 500000, n: 10000000, zone: 47, south: true },
    { e: 612345, n: 456789, zone: 47, south: false }, { e: 612345, n: 9543211, zone: 47, south: true },
    { e: 166021, n: 0, zone: 1, south: false }, { e: 833978, n: 9999999, zone: 60, south: false }, { e: 400000, n: 1078000, zone: 48, south: false },
  ].map(input => ({ input, output: utmToLatLon(input) }));
  const camp = {
    acts: [
      { id: 'H1', label: 'PF-01 JKT', vessel: 'HLV', start: 0, end: 3 }, { id: 'H2', label: 'WOW', vessel: 'HLV', start: 3, end: 4 },
      { id: 'H3', label: 'Touch Up Paint PF-02', vessel: 'HLV', start: 4, end: 6 }, { id: 'H4', label: 'Remove TS (PF-03)', vessel: 'HLV', start: 9, end: 11 },
      { id: 'D1', label: 'PF-02 hookup', vessel: 'DSV', start: 5, end: 7 },
    ],
    vessels: ['HLV', 'DSV'], coords: [{ code: 'PF-01', lat: 0, lon: 99 }, { code: 'PF-02', lat: 0, lon: 100 }, { code: 'PF-03', lat: 0, lon: 109 }], speedKn: 10,
  };
  const inputs = [
    ['campaign', camp],
    ['campaign/window', { ...camp, day0: -2, day1: 14 }],
    ['utm coords', { acts: [{ id: 'a', label: 'PF-01', vessel: 'V', start: 0, end: 2 }, { id: 'b', label: 'PF-02 JKT', vessel: 'V', start: 3, end: 4 }], vessels: ['V'], coords: [{ code: 'PF-01', e: 612345, n: 456789 }, { code: 'PF-02', e: 640000.5, n: 470000.25 }], zone: 47, speedKn: 4 }],
    ['south', { acts: [{ id: 'a', label: 'PF-01', vessel: 'V', start: 0, end: 1 }, { id: 'b', label: 'PF-02', vessel: 'V', start: 1, end: 2 }], vessels: ['V'], coords: [{ code: 'PF-01', e: 512345, n: 9543211 }, { code: 'PF-02', e: 520000, n: 9500000 }], zone: 50, south: true }],
    ['longest token', { acts: [{ id: 'a', label: 'Jacket PF-10', vessel: 'V', start: 0, end: 1 }, { id: 'b', label: 'XPF-1Y', vessel: 'V', start: 1, end: 2 }, { id: 'c', label: 'PF-1 TS', vessel: 'W', start: 0, end: 2 }], vessels: ['V', 'W', 'X'], coords: [{ code: 'PF-1', lat: 0, lon: 99 }, { code: 'PF-10', lat: 1, lon: 99 }] }],
    ['overlap and same platform', { acts: [{ id: 'a', label: 'PF-01', vessel: 'V', start: 0, end: 4 }, { id: 'b', label: 'PF-02', vessel: 'V', start: 2, end: 3 }, { id: 'c', label: 'PF-02 again', vessel: 'V', start: 6, end: 7 }, { id: 'd', label: 'PF-02', vessel: 'V', start: 9, end: 10 }, { id: 'e', label: 'PF-01', vessel: 'V', start: 5, end: 5 }], vessels: ['V'], coords: [{ code: 'PF-01', lat: 7.5, lon: 101 }, { code: 'PF-02', lat: 7.6, lon: 101.2 }], speedKn: 1 }],
    ['donor and glued tokens', { acts: [{ id: 'a', label: 'Remove TS (DN-01)', vessel: 'V', start: 0, end: 2 }, { id: 'b', label: 'PF-01JKT', vessel: 'V', start: 3, end: 4 }, { id: 'c', label: 'PF-01x', vessel: 'V', start: 4, end: 5 }, { id: 'd', label: 'DN-01 hookup PF-01', vessel: 'W', start: 0, end: 1 }], vessels: ['V', 'W'], coords: [{ code: 'PF-01', lat: 7, lon: 101 }, { code: 'PF-02', donor: 'DN-01', lat: 7.3, lon: 101.1 }] }],
    ['duplicate code', { acts: [{ id: 'a', label: 'PF-01', vessel: 'V', start: 0, end: 1 }, { id: 'b', label: 'PF-01', vessel: 'W', start: 0, end: 1 }, { id: 'c', label: 'PF-02', vessel: 'V', start: 3, end: 4 }], vessels: ['V', 'W'], coords: [{ code: 'PF-01', lat: 7, lon: 101 }, { code: 'PF-02', lat: 7.2, lon: 101 }, { code: 'PF-01', lat: 7.1, lon: 101.1 }] }],
    ['no acts', { acts: [], vessels: ['V'], coords: [{ code: 'PF-01', lat: 7, lon: 101 }] }],
    ['no acts, window', { acts: [], vessels: ['V'], coords: [], day0: 0, day1: 3 }],
    ['refuse speed', { ...camp, speedKn: 0 }],
    ['refuse zone', { ...camp, coords: [{ code: 'PF-01', e: 1, n: 1 }], zone: 0 }],
    ['refuse fractional day', { ...camp, acts: [{ id: 'x', label: 'PF-01', vessel: 'HLV', start: 0.5, end: 2 }] }],
    ['refuse long window', { ...camp, day0: 0, day1: 20001 }],
  ];
  for (let s = 0; s < 30; s++) inputs.push([`synthetic seed 4711+${s}`, synth(4711 + s)]);
  return { utm, cases: inputs.map(([label, input]) => ({ label, input, output: run(input) })) };
}
