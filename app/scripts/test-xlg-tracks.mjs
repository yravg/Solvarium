// XLG-8 vessel tracks (src/analysis/xlg/tracks.js): UTM -> WGS84 against published conversions, the coordinate cell text, haversine, and a
// hand-computed synthetic 3-platform campaign (work / transit / idle per day, transits, SIMOPS, visit chain). Synthetic only (PF-01..).
// Optional: the owner's vessel workbooks (fixtures.local.json keys xlsx-client-*) print coordinate counts only; SKIP without them.
import { existsSync, readFileSync } from 'node:fs';
import { strToU8 } from 'fflate';
import { utmToLatLon, parseUtmText, nmiBetween, vesselTracks } from '../src/analysis/xlg/tracks.js';
import { readFieldCoords, readGanttWorkbook, ganttToProject } from '../src/io/xlsxGantt.js';
import * as E from '../src/engine/engine.js';
import { serializeProject, reviveProject } from '../src/projects/store.js';
import { synthBook } from './xlg-synth.mjs';
import { clientFixture } from './fixtures.mjs';
import { tracksInput, projector, chainX } from '../src/workspace/logic/xlgMap.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('PASS  ' + msg); } else { fail++; console.log('FAIL  ' + msg); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };

// --- UTM inverse. GeographicLib GeoConvert(1) man page: 38n 444500 3688500 = 33:20:03.25N 044:24:13.06E (0.01" printed: +-0.005" = 1.4e-6 deg)
{
  const p = utmToLatLon({ e: 444500, n: 3688500, zone: 38 });
  const lat = 33 + 20 / 60 + 3.25 / 3600, lon = 44 + 24 / 60 + 13.06 / 3600, tol = 0.005 / 3600 + 1e-9;
  ok(near(p.lat, lat, tol) && near(p.lon, lon, tol), `GeoConvert 38n 444500 3688500 -> ${p.lat}, ${p.lon} (want ${lat.toFixed(7)}, ${lon.toFixed(7)} +-0.005")`);
}
// direwolf utm2ll(1): 19T 306130 4726010 = 42.662139, -71.365553 (6 decimals printed: +-5e-7, so within 1e-6)
{
  const p = utmToLatLon({ e: 306130, n: 4726010, zone: 19 });
  ok(near(p.lat, 42.662139, 1e-6) && near(p.lon, -71.365553, 1e-6), `utm2ll 19T 306130 4726010 -> ${p.lat}, ${p.lon} (want 42.662139, -71.365553 to 1e-6)`);
}
// exact by construction: the central meridian of zone 47 is 99 E; the equator is northing 0 (north) / 10,000 km (south)
{
  const a = utmToLatLon({ e: 500000, n: 0, zone: 47 }), b = utmToLatLon({ e: 500000, n: 10000000, zone: 47, south: true });
  ok(a.lat === 0 && a.lon === 99 && b.lat === 0 && b.lon === 99, 'zone 47 central meridian on the equator = 0, 99 (north and south)');
  const n = utmToLatLon({ e: 612345, n: 456789, zone: 47 }), s = utmToLatLon({ e: 612345, n: 10000000 - 456789, zone: 47, south: true });
  ok(n.lat === -s.lat && n.lon === s.lon, `south mirrors north: ${n.lat} / ${s.lat}`);
  // WGS84 quarter meridian 10,001,965.729 m (published): the pole sits at northing 0.9996 x that on the central meridian
  ok(near(utmToLatLon({ e: 500000, n: 0.9996 * 10001965.729, zone: 47 }).lat, 90, 1e-6), 'quarter meridian x k0 = 90 N');
  ok(throws(() => utmToLatLon({ e: 1, n: 1, zone: 61 }), /zone/), 'zone 61 refused');
}

// --- coordinate cell text
{
  ok(JSON.stringify(parseUtmText('E 612 345.00 m\nN 9 123 456.78 m')) === '{"e":612345,"n":9123456.78}', 'parse "E 612 345.00 m / N 9 123 456.78 m"');
  ok(JSON.stringify(parseUtmText('E: 612 345,5 m  N: 456 789 m')) === '{"e":612345.5,"n":456789}', 'parse no-break spaces and a decimal comma');
  ok(JSON.stringify(parseUtmText('E 612,345.00 m N 9,123,456.78 m')) === '{"e":612345,"n":9123456.78}', 'parse comma thousands');
  ok(JSON.stringify(parseUtmText('E 756 300 m\r\nN 1 078.000,00 m')) === '{"e":756300,"n":1078000}', 'parse dot thousands + decimal comma');
  ok(parseUtmText('N 9 123 456 m') === null && parseUtmText('PF-01') === null && parseUtmText(42) === null, 'no easting / not text -> null');
}

// --- haversine: 1 degree of the equator on the mean radius = 2 pi 6371008.8 / 360 / 1852 = 60.040540 nmi
const DEG1 = 60.040540;
ok(near(nmiBetween({ lat: 0, lon: 99 }, { lat: 0, lon: 100 }), DEG1, 1e-6), `1 deg of the equator = ${nmiBetween({ lat: 0, lon: 99 }, { lat: 0, lon: 100 })} nmi`);

// --- synthetic campaign. PF-01 (0, 99), PF-02 (0, 100), PF-03 (0, 109) on the equator; 10 kn.
// HLV: PF-01 JKT d0-2, WOW d3 (no platform), Touch Up Paint PF-02 d4-5, Remove TS (PF-03) d9-10.
//   d3: left PF-01 at d3, 60.040540 nmi = 6.004054 h; mid-day d3 = 12 h > 6.0 h -> arrived: idle at PF-02
//   d6-8: PF-02 -> PF-03 9 deg = 540.364861 nmi = 54.036486 h; fraction 12/h, 36/h, 60/h > 1 -> d6, d7 transit, d8 idle at PF-03
// DSV: PF-02 hookup d5-6 -> SIMOPS d5 at PF-02 (HLV d4-5). Before d5 / after d6: standby (idle) at PF-02 (owner decision 2026-10-19),
//   so d4 (HLV works PF-02, DSV stands by there) is a 'standby' SIMOPS; d3 (HLV idle, DSV idle, nobody works) is none.
{
  const coords = [{ code: 'PF-01', lat: 0, lon: 99 }, { code: 'PF-02', lat: 0, lon: 100 }, { code: 'PF-03', lat: 0, lon: 109 }];
  const acts = [
    { id: 'H1', label: 'PF-01 JKT', vessel: 'HLV', start: 0, end: 3 },
    { id: 'H2', label: 'WOW', vessel: 'HLV', start: 3, end: 4 },
    { id: 'H3', label: 'Touch Up Paint PF-02', vessel: 'HLV', start: 4, end: 6 },
    { id: 'H4', label: 'Remove TS (PF-03)', vessel: 'HLV', start: 9, end: 11 },
    { id: 'D1', label: 'PF-02 hookup', vessel: 'DSV', start: 5, end: 7 },
  ];
  const r = vesselTracks({ acts, vessels: ['HLV', 'DSV'], coords, speedKn: 10 });
  const H = r.vessels[0], D = r.vessels[1], st = (v) => v.days.map(x => x.state[0] + (x.at || x.to || '-').slice(-1)).join(' ');
  ok(st(H) === 'w1 w1 w1 i2 w2 w2 t3 t3 i3 w3 w3', `HLV days ${st(H)}`);
  ok(st(D) === 'i2 i2 i2 i2 i2 w2 w2 i2 i2 i2 i2', `DSV days ${st(D)}`);
  const t0 = H.transits[0], t1 = H.transits[1];
  ok(H.transits.length === 2 && t0.from === 'PF-01' && t0.to === 'PF-02' && t0.leave === 3 && t0.arrive === 4 && near(t0.nmi, DEG1, 1e-6) && near(t0.hours, 6.004054, 1e-6) && near(t0.slackH, 24 - 6.004054, 1e-6),
    `HLV transit 1 ${JSON.stringify(t0)}`);
  ok(near(t1.nmi, 540.364861, 2e-6) && near(t1.hours, 54.036486, 1e-6) && t1.leave === 6 && t1.arrive === 9 && near(t1.slackH, 72 - 54.036486, 1e-6), `HLV transit 2 ${JSON.stringify(t1)}`);
  const d6 = H.days[6], d7 = H.days[7];
  ok(d6.from === 'PF-02' && d6.to === 'PF-03' && d6.lat === 0 && near(d6.lon, 100 + 9 * 12 / 54.036486, 1e-8) && near(d7.lon, 100 + 9 * 36 / 54.036486, 1e-8), `transit positions d6 ${d6.lon}, d7 ${d7.lon}`);
  ok(JSON.stringify(Object.keys(H.days[0])) === '["day","state","act","at","lat","lon"]' && JSON.stringify(Object.keys(d6)) === '["day","state","from","to","lat","lon"]' && H.days[0].act === 'H1', 'day key order');
  ok(JSON.stringify(r.simops) === '[{"day":4,"platform":"PF-02","kind":"standby","vessels":["HLV"],"standby":["DSV"]},{"day":5,"platform":"PF-02","kind":"work","vessels":["HLV","DSV"],"standby":[]}]', `SIMOPS ${JSON.stringify(r.simops)}`);
  // two working + one standing by stays 'work' and lists the standby vessel; a vessel in transit never counts
  const r4 = vesselTracks({ acts: [{ id: 'a', label: 'PF-01', vessel: 'A', start: 0, end: 2 }, { id: 'b', label: 'PF-01', vessel: 'B', start: 1, end: 2 }, { id: 'c', label: 'PF-01', vessel: 'C', start: 0, end: 1 }, { id: 'd', label: 'PF-02', vessel: 'C', start: 9, end: 10 }],
    vessels: ['A', 'B', 'C'], coords: [{ code: 'PF-01', lat: 0, lon: 99 }, { code: 'PF-02', lat: 0, lon: 109 }], speedKn: 10, day1: 2 });
  ok(JSON.stringify(r4.simops) === '[{"day":0,"platform":"PF-01","kind":"work","vessels":["A","C"],"standby":["B"]},{"day":1,"platform":"PF-01","kind":"work","vessels":["A","B"],"standby":[]}]',
    `SIMOPS kinds: d0 A + C work, B stands by (before its first bar); d1 C sails, A + B work ${JSON.stringify(r4.simops)}`);
  ok(r.chain.map(c => c.code + '@' + c.first).join(' ') === 'PF-01@0 PF-02@4 PF-03@9' && near(r.chain[2].nmi, DEG1 + 540.364861, 3e-6), `chain ${JSON.stringify(r.chain)}`);
  ok(r.unlocated === 1 && JSON.stringify(Object.keys(r)) === '["platforms","vessels","simops","chain","unlocated"]', 'one unlocated act, output key order');
  // longest code wins (PF-1 vs PF-10), a code inside a longer token does not match
  const c2 = [{ code: 'PF-1', lat: 0, lon: 99 }, { code: 'PF-10', lat: 1, lon: 99 }];
  const r2 = vesselTracks({ acts: [{ id: 'a', label: 'Jacket PF-10', vessel: 'V', start: 0, end: 1 }, { id: 'b', label: 'XPF-1Y', vessel: 'V', start: 1, end: 2 }], vessels: ['V', 'W'], coords: c2 });
  ok(r2.vessels[0].days[0].at === 'PF-10' && r2.unlocated === 1 && r2.vessels[1].days[0].at === null, 'longest token wins; vessel with no act idle at null');
  // UTM coords go through utmToLatLon with the zone
  const r3 = vesselTracks({ acts: [{ id: 'a', label: 'PF-01', vessel: 'V', start: 0, end: 1 }], vessels: ['V'], coords: [{ code: 'PF-01', e: 500000, n: 0 }], zone: 47 });
  ok(r3.platforms[0].lat === 0 && r3.platforms[0].lon === 99, 'UTM coords converted in zone 47');
  ok(throws(() => vesselTracks({ acts, vessels: [], coords, speedKn: 0 }), /speedKn/) && throws(() => vesselTracks({ acts: [{ id: 'x', label: '', vessel: 'V', start: 0.5, end: 2 }], vessels: [], coords }), /integer/), 'speed 0 and a fractional day refused');
}

// --- FIELD COORDINATES sheet (xlsxGantt.readFieldCoords): codes from the column left of each "coordinates" header, donor in "(Donor is X)"
{
  const cell = (ref, s) => `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${s}</t></is></c>`;
  const row = (r, cells) => `<row r="${r}">${cells.map(([c, s]) => cell(c + r, s)).join('')}</row>`;
  const xml = '<worksheet><sheetData>'
    + row(1, [['A', 'Pipeline ID'], ['B', 'New PF'], ['C', 'New PF Coordinates'], ['D', 'Donor PF'], ['E', 'Donor PF Coordinates'], ['G', 'PLATFORM'], ['H', 'PIPELINE ID'], ['I', 'COORDINATES']])
    + row(2, [['A', 'PL-01'], ['B', 'PF-01'], ['C', 'E 612 345.00 m\nN 456 789.00 m'], ['D', 'TTR (Donor is PF-02)'], ['E', 'E 620 000.00 m\nN 460 000.00 m'], ['G', 'PF-01'], ['H', 'PL-01'], ['I', 'E 1 m\nN 1 m']])
    + row(3, [['A', 'PL-02'], ['B', 'PF-03 (new)'], ['C', 'E 600 000 m\nN 1 078.000,00 m'], ['D', 'NA'], ['E', 'NA'], ['G', 'PF-04'], ['I', 'E 630 000.00 m\nN 470 000.00 m']])
    + '</sheetData></worksheet>';
  const pkg = { 'xl/worksheets/sheet9.xml': strToU8(xml) };
  const got = readFieldCoords(pkg, [{ name: 'FIELD COORDINATES', path: 'xl/worksheets/sheet9.xml' }], []);
  ok(JSON.stringify(got) === '[{"code":"PF-01","e":612345,"n":456789},{"code":"PF-02","e":620000,"n":460000},{"code":"PF-03","e":600000,"n":1078000},{"code":"PF-04","e":630000,"n":470000}]', `readFieldCoords ${JSON.stringify(got)}`);
  ok(readFieldCoords(pkg, [], []).length === 0, 'no FIELD COORDINATES sheet -> []');
}
// a code glued to JKT / TS still names the platform; a longer letter run does not
{
  const r = vesselTracks({ acts: [{ id: 'a', label: 'PF-01JKT', vessel: 'V', start: 0, end: 1 }, { id: 'b', label: 'PF-01x', vessel: 'V', start: 1, end: 2 }], vessels: ['V'], coords: [{ code: 'PF-01', lat: 0, lon: 99 }] });
  ok(r.vessels[0].days[0].state === 'work' && r.unlocated === 1, '"<PF>JKT" located, "<PF>x" not (sequence.js platformOf)');
  const d = vesselTracks({ acts: [{ id: 'r', label: 'Remove TS (DN-01)', vessel: 'V', start: 0, end: 1 }], vessels: ['V'], coords: [{ code: 'PF-01', lat: 0, lon: 99 }, { code: 'PF-02', donor: 'DN-01', lat: 0, lon: 100 }] });
  ok(d.vessels[0].days[0].at === 'PF-02', 'a removal naming the donor works at the platform it feeds');
}

// --- XLG-9 window glue (workspace/logic/xlgMap.js)
{
  const project = { resources: [{ id: 'V' }, { id: 'W' }], activities: [
    { id: 'START', name: 'start', req: {} }, { id: 'a', name: 'PF-01 JKT', req: { V: 1 } }, { id: 'b', name: 'PF-02', req: { V: 1, W: 1 } }, { id: 'c', name: 'PF-02', req: { W: 1 } }] };
  const cpm = { ES: { START: 0, a: 0, b: 2, c: 3 }, EF: { START: 0, a: 2, b: 4, c: 5 } };
  const inp = tracksInput(project, cpm, [{ code: 'PF-01', e: 1, n: 2 }], { speedKn: 10 });
  ok(JSON.stringify(inp) === '{"acts":[{"id":"a","label":"PF-01 JKT","vessel":"V","start":0,"end":2},{"id":"b","label":"PF-02","vessel":"V","start":2,"end":4},{"id":"b","label":"PF-02","vessel":"W","start":2,"end":4},{"id":"c","label":"PF-02","vessel":"W","start":3,"end":5}],"vessels":["V","W"],"coords":[{"code":"PF-01","e":1,"n":2}],"zone":47,"south":false,"speedKn":10}',
    'tracksInput: one act per vessel of each activity (b on V and W puts both at PF-02), ES .. EF');
  ok(tracksInput(project, null, []).acts.length === 0, 'tracksInput: no CPM yet -> no acts');
  const pr = projector([{ lat: 0, lon: 99 }, { lat: 1, lon: 100 }], 240, 140, 20);
  const [x0, y0] = pr(0, 99), [x1, y1] = pr(1, 100);
  ok(near(x1 - x0, 100, 0.01) && near(y0 - y1, 100, 1e-3) && near(x0, 70, 0.01) && near(y0, 120, 1e-3), `projector: 1 deg square fits 100 px, centred, north up (${x0},${y0} ${x1},${y1})`);
  const coords = [{ code: 'PF-01', lat: 0, lon: 99 }, { code: 'PF-02', lat: 0, lon: 100 }];
  const r = vesselTracks({ acts: [{ id: 'a', label: 'PF-01', vessel: 'V', start: 0, end: 1 }, { id: 'b', label: 'PF-02', vessel: 'V', start: 9, end: 10 }], vessels: ['V'], coords, speedKn: 1 });
  const by = new Map(r.platforms.map(p => [p.code, p])), d = r.vessels[0].days;
  ok(chainX(d[0], r.chain, by, 200, 0) === 0 && chainX(d[9], r.chain, by, 200, 0) === 200, 'chainX: platforms at the chain ends');
  ok(near(chainX(d[1], r.chain, by, 200, 0), 200 * (0.5 * 24) / 60.04054, 0.05), `chainX: first transit day at the mid-day fraction (${chainX(d[1], r.chain, by, 200, 0)})`);
  ok(chainX({ day: 0, state: 'idle', at: null, lat: null, lon: null }, r.chain, by, 200) === null, 'chainX: no position -> null');
}

// --- the coordinates ride on the project, so a saved version keeps the map (store.js serializeProject / reviveProject)
{
  const g = readGanttWorkbook(synthBook().book), coords = [{ code: 'PF-01', e: 612345, n: 456789 }];
  g.meta.fieldCoords = coords;
  const back = reviveProject(E, serializeProject(ganttToProject(g).project));
  ok(JSON.stringify(back.fieldCoords) === JSON.stringify(coords), `saved version keeps fieldCoords ${JSON.stringify(back.fieldCoords)}`);
  g.meta.fieldCoords = [];
  ok(!('fieldCoords' in ganttToProject(g).project), 'a workbook without coordinates adds no project field');
}

// --- optional: the owner's workbooks, counts only
{
  const keys = Object.keys(JSON.parse(existsSync(new URL('./fixtures.local.json', import.meta.url)) ? readFileSync(new URL('./fixtures.local.json', import.meta.url), 'utf8') : '{}')).filter(k => k.startsWith('xlsx-client-'));
  let files = 0, withCoords = 0, pts = 0;
  for (const k of keys) {
    const p = clientFixture(k);
    if (!existsSync(p)) continue;
    files++;
    try { const g = readGanttWorkbook(readFileSync(p)); const n = (g.meta.fieldCoords || []).length; if (n) { withCoords++; pts += n; } } catch { /* not a vessel Gantt */ }
  }
  console.log(files ? `real workbooks: ${files} read, ${withCoords} with field coordinates, ${pts} platforms` : 'SKIP  real workbooks (no xlsx-client-* fixtures)');
}

console.log(`\nxlg-tracks: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
