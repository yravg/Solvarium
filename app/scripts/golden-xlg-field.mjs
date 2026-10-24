// RS-XLG.9 golden cases of the field cores (rows 10-11): day / clock helpers (analysis/xlg/fieldUtil.js), downtime by cause
// (fieldDowntime.js), the gates on the look-ahead (fieldGates.js) and the OCR plan of a scan (io/fieldPdf.js, RS-XLG.28) for engine-rs/golden/xlg-field.json (gen-engine-golden.mjs).
// Hand-made cases with refusals (output { error }) plus seeded synthetic rows (seed 1011). Synthetic vessels and platforms only.
import { dayNo, isoOf, clock, span, momentIso, atMoment, h2, r1 } from '../src/analysis/xlg/fieldUtil.js';
import { mapCause, downtimeEvents, downtimeSummary } from '../src/analysis/xlg/fieldDowntime.js';
import { mwsChain, passagePlans, handover, gateWarnings, lookahead } from '../src/analysis/xlg/fieldGates.js';
import { inkOf, ocrPlan } from '../src/io/fieldPdf.js';

function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const ex = (f) => { try { return { out: f() }; } catch (e) { return { error: e.message }; } };
const FNS = {
  dayNo: (i) => dayNo(i.iso), isoOf: (i) => isoOf(i.n), clock: (i) => clock(i.s), span: (i) => span(i.from, i.to), momentIso: (i) => momentIso(i.t),
  atMoment: (i) => atMoment(i.s), h2: (i) => h2(i.min), r1: (i) => r1(i.x),
  mapCause: (i) => mapCause(i.raw, i.causes), downtimeEvents: (i) => downtimeEvents(i.rows, i.causes ? { causes: i.causes } : {}),
  downtimeSummary: (i) => downtimeSummary(i.events, { calendar: i.calendar, reported: i.reported }),
  mwsChain: (i) => mwsChain(i), passagePlans: (i) => passagePlans(i.plans, i.leadMin == null ? {} : { leadMin: i.leadMin }),
  handover: (i) => handover(i.h, i.firstNo == null ? {} : { firstNo: i.firstNo }), gateWarnings: (i) => gateWarnings(i), lookahead: (i) => lookahead(i.activities, i.reg),
  inkOf: (i) => inkOf(i.rgba, i.w, i.h, i.rect), ocrPlan: (i) => ocrPlan(i),
};
const C = (fn, name, input) => ({ fn, name: fn + '/' + name, input, ...ex(() => FNS[fn](input)) });

function utilCases(r) {
  const out = [];
  ['2026-02-13', '1970-01-01', '1969-12-31', '2000-02-29', '1900-02-29', '2024-02-30', '2024-13-01', '2024-00-10', '0099-01-01', '0100-03-01', '9999-12-31', '26-02-13', 'x', '2026-2-13']
    .forEach((iso, k) => out.push(C('dayNo', k, { iso })));
  [0, -1, 20497, -719162, 2932896, -25000].forEach((n, k) => out.push(C('isoOf', k, { n })));
  ['06:00', '6.30', '24:00', '24:01', '23:60', ' 7:05 ', '7:5', '123:00', '', null, 'noon', 615].forEach((s, k) => out.push(C('clock', k, { s })));
  [['21:00', '06:00'], ['06:00', '06:00'], ['06:00', '07:30'], ['00:00', '24:00'], ['24:00', '00:00'], ['x', '06:00'], ['11:45', null]].forEach(([from, to], k) => out.push(C('span', k, { from, to })));
  [0, -1, 1439, 1440, 29497 * 1440 + 390, -1440 * 400 - 7].forEach((t, k) => out.push(C('momentIso', k, { t })));
  ['2026-02-04 06:00', '2026-02-04T23:59', '2026-02-04', ' 2026-02-04 6:00 ', '2026-02-30 06:00', '2026-02-04 25:00', '2026-02-04 06:00:00', null, ''].forEach((s, k) => out.push(C('atMoment', k, { s })));
  [0, 1, 45, 90, 1, 7, 13, 0.5, -45, 1e7 + 3].forEach((min, k) => out.push(C('h2', k, { min })));
  [0, 0.05, 0.15, 75.7, -0.05, 2.25, 1 / 3, 99.95].forEach((x, k) => out.push(C('r1', k, { x })));
  for (let k = 0; k < 20; k++) {
    const a = Math.floor(r() * 1441), b = Math.floor(r() * 1441), hm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    out.push(C('span', 'seed-' + k, { from: hm(a), to: hm(b) }));
    out.push(C('h2', 'seed-' + k, { min: Math.floor(r() * 100000) }));
    out.push(C('r1', 'seed-' + k, { x: Math.floor(r() * 100000) / 1000 }));
  }
  return out;
}

const CAUSES = { list: [{ cause: 'WEATHER', group: 'Weather' }, { cause: 'STANDBY CLIENT', group: 'Operator' }, { cause: 'Rig move', group: 'Contractor' }, { cause: 'GENSET', group: 'Equipment' }, { cause: 'genset', group: 'Contractor' }],
  aliases: { 'GEN SET': 'GENSET', 'WX': 'weather' } };
const RAW = ['WEATHER', 'weather ', ' Weather', 'OPR B', 'operator b', 'STANDBY - CPY', 'WELDING REPAIR (RISER)', 'WELDING REPAIR', 'ANCHOR HANDLING DELAY', 'WOW', 'WOW-2', 'SWOW', 'HS over limit',
  'stand by for company', 'standby client', 'PERMIT TO WORK', 'CRANE FAULT', 'ROV', 'ROVER', 'winch', 'TRANSIT', '', null, 42, 'TENSIONER  JAMMED', 'Equipment'];

function downtimeCases(r) {
  const out = [];
  RAW.forEach((raw, k) => out.push(C('mapCause', k, { raw })));
  ['GEN SET', 'genset', 'GENSET', 'wx', 'RIG MOVE', 'RIG MOVE (PB-04)', 'standby client', 'other'].forEach((raw, k) => out.push(C('mapCause', 'list-' + k, { raw, causes: CAUSES })));
  const rows = [
    { vessel: 'HLV Condor', date: '2025-03-01', from: '00:00', to: '06:00', cause: 'WEATHER', weather: 'Agreed', critical: 'Y', sheet: 'DOWNTIME', source: 'DPR-1', platform: 'PB-04' },
    { vessel: 'HLV Condor', date: '2025-03-01', from: '06:00', to: '08:30', cause: 'WEATHER ', weather: 'Not agreed', critical: 'y', sheet: 'DOWNTIME', source: 'DPR-1', response: 'Operator: swell under limit' },
    { vessel: 'HLV Condor', date: '2025-03-02', from: '22:00', to: '02:00', cause: 'Weather', weather: '', critical: true, sheet: 'DOWNTIME', source: 'DPR-2' },
    { vessel: 'HLV Condor', date: '2025-03-02', from: '02:00', to: '04:15', cause: 'OPR B', critical: 'N', sheet: 'DOWNTIME', source: 'DPR-2' },
    { vessel: 'HLV Condor', date: '2025-03-01', from: '00:00', to: '06:00', cause: 'WEATHER', weather: 'Agreed', critical: 'Y', sheet: 'DOWNTIME (2)', source: 'DPR-1' },
    { vessel: 'HLV Condor', date: '2025-03-03', from: '07:00', to: 'x', cause: 'EQUIPMENT', critical: 'Y', sheet: 'DOWNTIME', source: 'DPR-3' },
    { vessel: 'HLV Condor', date: '2025-03-03', from: '09:00', to: '10:00', cause: 'WELDING REPAIR (RISER)', critical: 'no', sheet: 'DOWNTIME', source: 'DPR-3' },
    { vessel: 'PLB Kestrel', date: '2025-10-03', from: '12:00', to: '18:00', cause: 'STAND BY - CPY', weather: 'Yes', critical: 1 },
    { vessel: 'PLB Kestrel', date: '2025-10-04', from: '12:00', to: '12:00', cause: 'stand by - cpy', weather: 'disagreed', critical: 0 },
    { vessel: 'PLB Kestrel', date: '2025-10-04', from: '01:00', to: '03:00', cause: 'TRANSIT DELAY', critical: 'Y' },
    { vessel: 'PLB Kestrel', date: '2025-10-04', from: '03:00', to: '05:30', cause: 'BREAKDOWN ROV', critical: 'TRUE', weather: 'Agreed' },
    { vessel: 'DSV Petrel', date: '2025-10-23', from: '05:00', to: '06:00', cause: 'WOW', weather: 'n', critical: 'Y', sheet: 'DT (1)' },
    { vessel: 'DSV Petrel', date: '2025-10-23', from: '06:00', to: '07:00', cause: 'WOW', weather: 'a', critical: 'Y', sheet: 'DT' },
  ];
  out.push(C('downtimeEvents', 'hand', { rows }));
  out.push(C('downtimeEvents', 'list', { rows: rows.slice(0, 4).map(x => ({ ...x, cause: x.cause === 'OPR B' ? 'GEN SET' : x.cause })), causes: CAUSES }));
  out.push(C('downtimeEvents', 'empty', { rows: [] }));
  const ev = downtimeEvents(rows).events;
  out.push(C('downtimeSummary', 'hand', { events: ev, calendar: { 'HLV Condor': 72, 'PLB Kestrel': 0 }, reported: { 'HLV Condor': 14.75, 'PLB Kestrel': 99, 'DSV Petrel': 2 } }));
  out.push(C('downtimeSummary', 'bare', { events: ev }));
  out.push(C('downtimeSummary', 'empty', { events: [] }));
  const V = ['HLV Condor', 'HLV Aurora', 'PLB Heron', 'CSV Meridian'], CAUSE = [...RAW.filter(x => typeof x === 'string' && x), 'STAND BY - CTR', 'EQUIPMENT'];
  const WX = ['Agreed', 'Not agreed', '', null, 'agreed', 'No', 'Yes'], SHEET = [undefined, undefined, 'DOWNTIME', 'DOWNTIME (1)', 'DOWNTIME (3)', 'Summary'];
  const pick = (a) => a[Math.floor(r() * a.length)], q = () => { const m = Math.floor(r() * 96) * 15; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  for (let c = 0; c < 12; c++) {
    const list = Array.from({ length: 5 + Math.floor(r() * 40) }, (_, i) => {
      const row = { vessel: pick(V), date: isoOf(dayNo('2025-01-01') + Math.floor(r() * 30)), from: q(), to: r() < 0.05 ? '25:00' : q(), cause: pick(CAUSE), weather: pick(WX),
        critical: pick(['Y', 'N', true, false, '']), platform: r() < 0.5 ? 'PB-0' + Math.floor(r() * 9) : '', source: 'DPR-' + i };
      const sh = pick(SHEET); if (sh) row.sheet = sh;
      return row;
    });
    out.push(C('downtimeEvents', 'seed-' + c, { rows: list }));
    const e = downtimeEvents(list).events, cal = {}, rep = {};
    for (const v of V) { if (r() < 0.7) cal[v] = Math.floor(r() * 2000); if (r() < 0.5) rep[v] = h2(e.filter(x => x.vessel === v).reduce((a, x) => a + x.min, 0)) + (r() < 0.3 ? 0.25 : 0); }
    out.push(C('downtimeSummary', 'seed-' + c, { events: e, calendar: cal, reported: rep }));
  }
  return out;
}

function gateCases(r) {
  const out = [];
  const certs = [{ id: 'COA-PB04', type: 'MWS CoA', platform: 'PB-04', date: '2026-01-20' }, { id: 'COA-PB04-R1', type: 'MWS CoA', platform: 'PB-04', date: '2026-01-12', scan: true, file: 'scan.pdf' },
    { id: 'CERT-9', type: 'Certificate of Approval', platform: 'PB-05', date: '2026-01-25' }, { id: 'coa-pb06', type: 'Survey', platform: 'PB-06', date: '2026-02-01', scan: 'Y' },
    { id: 'INS-1', type: 'Insurance', platform: 'PB-07', date: '2026-01-01' }, { id: 'COA-X', type: 'MWS CoA', date: '2026-01-01' }];
  const rfis = [{ platform: 'PB-04', date: '2026-01-28' }, { platform: 'PB-04', date: '2026-01-26' }, { platform: 'PB-08' }, { platform: 'PB-05', date: '2026-01-29' }];
  const installs = [{ platform: 'PB-04', date: '2026-02-02' }, { platform: 'PB-05', planned: '2026-02-20' }, { platform: 'PB-09', planned: '2026-02-22', coa: 'COA-PB09' }, { platform: 'PB-08' }, { platform: 'PB-05', date: '2026-01-30' }];
  out.push(C('mwsChain', 'hand', { certs, rfis, installs }));
  out.push(C('mwsChain', 'empty', {}));
  const chain = mwsChain({ certs, rfis, installs });
  const plans = [{ id: 'PP-01', route: 'PB-04 to PB-05', steps: [{ who: 'Master', date: '2026-02-01' }, { who: 'Marine Warranty', date: '2026-02-02' }], transit: '2026-02-04 06:00' },
    { id: 'PP-02', route: 'PB-05 to PB-09', steps: [{ who: 'Master', date: '2026-02-03' }, { who: 'Marine Warranty' }, { who: 'Operator B' }], transit: '2026-02-06T18:30' },
    { id: 'PP-03', status: 'Cancelled', steps: [{ who: 'Master' }], transit: '2026-02-07' }, { id: 'PP-04', steps: [], transit: 'soon' }, { id: 'PP-05' }];
  out.push(C('passagePlans', 'hand', { plans }));
  out.push(C('passagePlans', 'lead', { plans, leadMin: 90 }));
  out.push(C('passagePlans', 'empty', {}));
  const h1 = { platform: 'PB-04', effective: '2026-02-10', punch: ['Grating clip', 'Paint touch-up'], vessel: 'CSV Meridian', prefix: 'A-M-', siteMemo: '2026-02-12', qcMemo: null };
  const h2c = { platform: 'PB-05', effective: '2026-02-11', qcMemo: '2026-02-25', siteMemo: '2026-02-11' };
  out.push(C('handover', 'punch', { h: h1, firstNo: 7 }));
  out.push(C('handover', 'done', { h: h2c }));
  out.push(C('handover', 'bad-date', { h: { ...h1, siteMemo: '2026-02-30' } }));
  out.push(C('handover', 'no-effective', { h: { platform: 'PB-06', punch: ['x'] } }));
  const hos = [handover(h1, { firstNo: 7 }), handover(h2c)];
  out.push(C('gateWarnings', 'hand', { chain, handovers: hos, certs }));
  out.push(C('gateWarnings', 'empty', {}));
  const pp = passagePlans(plans);
  const acts = [{ id: 'A-1', gate: 'PP-01' }, { id: 'A-2', gate: 'PP-02' }, { id: 'A-3', gate: 'HO-PB-04', punch: true }, { id: 'A-4', gate: 'HO-PB-05' }, { id: 'A-5', gate: 'COA-PB04' },
    { id: 'A-6', gate: 'CERT-9' }, { id: 'A-7', gate: 'COA-PB09' }, { id: 'A-8', gate: 'MISSING' }, { id: 'A-9', gate: '-' }, { id: 'A-10' }, { id: 'A-11', gate: 'HO-PB-05', punch: 1 }];
  out.push(C('lookahead', 'hand', { activities: acts, reg: { certs, chain, pp, handovers: hos } }));
  out.push(C('lookahead', 'bare', { activities: acts, reg: {} }));
  const P = ['PB-01', 'PB-02', 'PB-03', 'PB-04'], day = () => isoOf(dayNo('2026-01-01') + Math.floor(r() * 40));
  for (let c = 0; c < 10; c++) {
    const n = (k) => Math.floor(r() * k);
    const cs = Array.from({ length: n(6) }, (_, i) => ({ id: (r() < 0.6 ? 'COA-' : 'C-') + i, type: r() < 0.7 ? 'MWS CoA' : 'Other', platform: P[n(4)], date: day(), scan: r() < 0.3 }));
    const rs = Array.from({ length: n(4) }, () => ({ platform: P[n(4)], date: day() }));
    const is = Array.from({ length: n(5) }, () => (r() < 0.5 ? { platform: P[n(4)], date: day() } : { platform: P[n(4)], planned: day(), coa: 'COA-' + n(5) }));
    out.push(C('mwsChain', 'seed-' + c, { certs: cs, rfis: rs, installs: is }));
    const ch = mwsChain({ certs: cs, rfis: rs, installs: is });
    const ps = Array.from({ length: n(4) }, (_, i) => ({ id: 'PP-' + i, route: 'R' + i, status: r() < 0.2 ? 'cancelled' : '', steps: Array.from({ length: n(4) }, () => ({ who: 'W' + n(3), date: r() < 0.6 ? day() : null })), transit: day() + ' ' + String(n(24)).padStart(2, '0') + ':00' }));
    out.push(C('passagePlans', 'seed-' + c, { plans: ps, leadMin: 60 * n(24) }));
    const hs = P.slice(0, n(3)).map(p => handover({ platform: p, effective: day(), punch: Array.from({ length: n(3) }, (_, i) => 'item ' + i), qcMemo: r() < 0.5 ? day() : null }));
    out.push(C('gateWarnings', 'seed-' + c, { chain: ch, handovers: hs, certs: cs }));
    const gates = [...cs.map(x => x.id), ...ps.map(x => x.id), ...hs.map(h => 'HO-' + h.platform), 'COA-' + n(5), 'none'];
    const as = Array.from({ length: n(8) }, (_, i) => ({ id: 'A-' + i, gate: gates[n(gates.length)], ...(r() < 0.3 ? { punch: true } : {}) }));
    out.push(C('lookahead', 'seed-' + c, { activities: as, reg: { certs: cs, chain: ch, pp: passagePlans(ps), handovers: hs } }));
  }
  return out;
}

// a w x h RGBA page as a plain array, dark boxes [x, y, bw, bh] in a grey; alpha 0 where see-through
function page(w, h, boxes = [], grey = 20, alpha = 255) {
  const px = new Array(w * h * 4).fill(255);
  for (const [x0, y0, bw, bh] of boxes) for (let y = y0; y < Math.min(h, y0 + bh); y++) for (let x = x0; x < Math.min(w, x0 + bw); x++) px.splice((y * w + x) * 4, 4, grey, grey, grey, alpha);
  return px;
}

function ocrCases(r) {
  const out = [], p = page(10, 8, [[0, 0, 3, 2], [6, 5, 4, 3]]);
  out.push(C('inkOf', 'whole', { rgba: p, w: 10, h: 8 }));
  [{ left: 0, top: 0, width: 5, height: 4 }, { left: 6, top: 5, width: 9, height: 9 }, { left: -3, top: -3, width: 5, height: 5 }, { left: 20, top: 0, width: 3, height: 3 },
    { left: 2, top: 1, width: 0, height: 4 }, { left: 1.5, top: 0, width: 3, height: 2 }].forEach((rect, k) => out.push(C('inkOf', 'rect-' + k, { rgba: p, w: 10, h: 8, rect })));
  out.push(C('inkOf', 'grey-127', { rgba: page(4, 4, [[0, 0, 4, 4]], 127), w: 4, h: 4 }));
  out.push(C('inkOf', 'grey-128', { rgba: page(4, 4, [[0, 0, 4, 4]], 128), w: 4, h: 4 }));
  out.push(C('inkOf', 'see-through', { rgba: page(4, 4, [[0, 0, 2, 2]], 0, 0), w: 4, h: 4 }));
  out.push(C('inkOf', 'short-buffer', { rgba: p.slice(0, 37), w: 10, h: 8 }));
  out.push(C('inkOf', 'colour', { rgba: [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 90, 160, 60, 255], w: 4, h: 1 }));
  out.push(C('ocrPlan', 'twin', { name: 'x.pdf', twin: 'x.xlsx', zones: [{ field: 'a' }] }));
  out.push(C('ocrPlan', 'name-only', { name: 'Survey 0099.pdf' }));
  out.push(C('ocrPlan', 'checklist', { name: 'Checklist 0007.pdf', pages: [{ ink: 0.06, sigBoxes: 1 }, { ink: 0.05, sigBoxes: 1 }, { ink: 0.0004 }], zones: ['Line', 'KP start', 'KP end', 'Time'].map(f => ({ field: f, page: 2 })) }));
  out.push(C('ocrPlan', 'read', { name: 'Checklist 0007.pdf', pages: [{ ink: 0.05 }, { ink: 0.001 }, { ink: 0.04 }],
    zones: [{ field: 'KP start', page: 1, text: ' KP  12.345 \n', confidence: 71.5 }, { field: 'Remarks', page: 2, text: 'x' }, { field: 'Checked by', page: 3, kind: 'signature', ink: 0.13 },
      { field: 'Witness', page: 3, kind: 'signature', ink: 0.004 }, { field: 'Blank sig', page: 2, kind: 'signature', ink: 0.5 }, { field: 'Water depth', page: 3, text: '', confidence: 0 }, { field: 'No page', text: 'y', confidence: -2.5 }] }));
  out.push(C('ocrPlan', 'strings', { name: 'Form.pdf', zones: ['a', 'b'] }));
  [['CoA-SV-0001-C1111 L-01.pdf', 'C1111'], ['coa C12345.pdf', 'C12345'], ['COA_C12345.pdf', 'none: _ is a word character'], ['CoA C123456.pdf', 'six digits'], ['CoA xC1234.pdf', 'no start boundary'],
    ['CoA C123 C4567.pdf', 'second'], ['Report C1111.pdf', 'no coa'], ['CoA-C1111-r1.pdf', 'dash bounded']].forEach(([name], k) => out.push(C('ocrPlan', 'coa-' + k, { name, pages: [{ ink: 0.05, sigBoxes: k % 3 }] })));
  out.push(C('ocrPlan', 'null-ink', { name: 'n.pdf', pages: [{ ink: null }, {}, { ink: 0.002 }], zones: [{ field: 'a', page: 1 }, { field: 'b', page: 2 }, { field: 'c', page: 3 }, { field: 'd', page: 0 }, { field: 'e', page: 9 }] }));
  for (let c = 0; c < 12; c++) {
    const n = (k) => Math.floor(r() * k), w = 3 + n(8), h = 3 + n(8), boxes = Array.from({ length: n(4) }, () => [n(w), n(h), 1 + n(4), 1 + n(4)]), px = page(w, h, boxes, n(200));
    out.push(C('inkOf', 'seed-' + c, { rgba: px, w, h }));
    out.push(C('inkOf', 'seed-rect-' + c, { rgba: px, w, h, rect: { left: n(w), top: n(h), width: n(w + 2), height: n(h + 2) } }));
    const pages = Array.from({ length: 1 + n(4) }, () => ({ ink: r() < 0.3 ? n(3) / 1000 : r() / 10, ...(r() < 0.4 ? { sigBoxes: n(3) } : {}) }));
    const zones = Array.from({ length: n(6) }, (_, i) => ({ field: 'F' + i, page: 1 + n(pages.length + 1), ...(r() < 0.3 ? { kind: 'signature', ink: r() / 20 } : { text: r() < 0.7 ? ' T ' + n(100) + '  x ' : '', confidence: r() < 0.8 ? r() * 100 : null }) }));
    out.push(C('ocrPlan', 'seed-' + c, { name: r() < 0.4 ? 'CoA-' + n(99) + ' C' + (1000 + n(99000)) + '.pdf' : 'Scan ' + c + '.pdf', pages, zones }));
  }
  return out;
}

export function xlgFieldGolden() {
  const r = rng(1011);
  return { cases: [...utilCases(r), ...downtimeCases(r), ...gateCases(r), ...ocrCases(r)] };
}
