// RS-XLG.8 golden cases of the CD rule engine (analysis/xlg/cdRules.js) and the pure part of the CD book import (io/xlsxCdBook.js
// readCdBook) for engine-rs/golden/xlg-cd.json (gen-engine-golden.mjs). Hand-made cases with refusals (output { error }) plus seeded
// synthetic NTPs and books (seed 4242). Synthetic platform codes PC-nn only, never client data.
import { edate, cdFromNtp, ntpChain, timeToCd, DEFAULT_ADJ } from '../src/analysis/xlg/cdRules.js';
import { readCdBook } from '../src/io/xlsxCdBook.js';

function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const ex = (f) => { try { return { out: f() }; } catch (e) { return { error: e.message }; } };
const ser = (iso) => Math.round(Date.parse(iso + 'T00:00:00Z') / 86400000) + 25569;
const isoAdd = (iso, d) => new Date(Date.parse(iso + 'T00:00:00Z') + d * 86400000).toISOString().slice(0, 10);
const CODES = Object.keys(DEFAULT_ADJ);

function edateCases() {
  const list = [['2024-01-31', 1], ['2025-01-31', 1], ['2024-02-29', 12], ['2024-03-31', -1], ['2024-12-31', 14], ['2023-03-31', -13], ['2000-02-29', 1200],
    ['0000-01-31', 1], ['9999-12-31', 0], ['9999-12-31', 1], ['0000-01-01', -1], ['2024-02-30', 1], ['2024-13-01', 1], ['24-01-01', 1], ['2024-03-08', 1.5], ['2024-03-08', '3'], [null, 1], ['2024-03-08', null]];
  const r = rng(4242);
  for (let i = 0; i < 40; i++) list.push([isoAdd('1990-01-01', Math.floor(r() * 20000)), Math.floor(r() * 400) - 200]);
  return list.map(([iso, months], i) => ({ name: 'edate/' + i, input: { iso, months }, ...ex(() => edate(iso, months)) }));
}

const ntp1 = {
  effective: '2024-03-08', months: 14,
  first: [{ code: 'P', qty: 5, platform: 'PC-01' }, { code: 'S', qty: 1, platform: 'PC-01' }],
  further: [{ code: 'O', qty: 4, platform: 'PC-02..06' }, { code: 'V', qty: 2, platform: 'PC-03' }, { code: 'P', qty: 3, platform: 'PC-05' }, { code: 'Q', qty: 2, platform: 'PC-06' }],
};
function cdCases() {
  const hand = [
    ['worked', ntp1],
    ['struck', { ...ntp1, further: [...ntp1.further, { code: 'T', qty: 1, platform: 'PC-06', struck: 'INS-39' }] }],
    ['ext', { ...ntp1, extensions: [{ id: 'CO-03', days: 7, cd: 'CD2', status: 'approved' }, { id: 'EOT-11', days: 18, cd: 'CD2', status: 'submitted' }, { id: 'CO-21', days: -9, cd: 'CD1', status: 'approved' }, { id: 'X-1', days: 3, cd: 'CD2' }] }],
    ['reading', { ...ntp1, further: [{ code: 'R', qty: 1, platform: 'PC-04' }] }, { ...DEFAULT_ADJ, R: { ...DEFAULT_ADJ.R, days: 21 } }],
    ['empty', { effective: '2024-01-31', months: 1 }],
    ['no-platform', { effective: '2024-01-31', months: 1, first: [{ code: 'U', qty: 3 }, { code: 'W', qty: -2, platform: '' }] }],
    ['bad-code', { ...ntp1, first: [{ code: 'Z', qty: 1 }] }],
    ['bad-qty', { ...ntp1, first: [{ code: 'P', qty: 2.5 }] }],
    ['bad-ext', { ...ntp1, extensions: [{ id: 'CO-01', days: 1.5, cd: 'CD1', status: 'approved' }] }],
    ['bad-date', { ...ntp1, effective: '2024-02-30' }],
    ['bad-months', { ...ntp1, months: '14' }],
  ];
  const cases = hand.map(([n, ntp, cat]) => ({ name: 'cd/' + n, input: { ntp, ...(cat ? { catalogue: cat } : {}) }, ...ex(() => cdFromNtp(ntp, cat)) }));
  const r = rng(77), int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1)), pick = (a) => a[Math.floor(r() * a.length)];
  const item = (p) => ({ code: pick(CODES), qty: int(0, 6), platform: p, ...(r() < 0.1 ? { struck: 'INS-' + int(1, 60) } : {}) });
  for (let c = 0; c < 30; c++) {
    const ntp = {
      effective: isoAdd('2023-01-01', int(0, 900)), months: int(6, 30),
      first: Array.from({ length: int(0, 3) }, () => item('PC-01')),
      further: Array.from({ length: int(0, 6) }, () => item('PC-0' + int(2, 9))),
      extensions: Array.from({ length: int(0, 3) }, (_, i) => ({ id: pick(['CO-', 'EOT-', 'VO-']) + i, days: int(-10, 30), cd: pick(['CD1', 'CD2']), status: pick(['approved', 'submitted', 'rejected']) })),
    };
    cases.push({ name: 'cd/seed-' + c, input: { ntp }, ...ex(() => cdFromNtp(ntp)) });
  }
  return cases;
}

function chainCases() {
  const hand = [
    ['campaign', [
      { id: 'NTP#1', stated: '2024-03-08', interval: [{ label: '(6-1) x 15', days: 75 }, { label: 'km over 7', days: 8 }, { label: 'optional work', days: 27 }] },
      { id: 'NTP#2', stated: '2024-07-01', interval: 60 }, { id: 'NTP#4', interval: 45 }, { id: 'NTP#3', stated: '2024-10-01', interval: 30 }]],
    ['no-first', [{ id: 'NTP#1', interval: 10 }]],
    ['bad-interval', [{ id: 'NTP#1', stated: '2024-03-08', interval: 2.5 }]],
    ['bad-stated', [{ id: 'NTP#1', stated: '2024-03-08', interval: 5 }, { id: 'NTP#2', stated: '2024-31-01', interval: 5 }]],
    ['empty', []],
  ];
  return hand.map(([n, ntps]) => ({ name: 'chain/' + n, input: ntps, ...ex(() => ntpChain(ntps)) }));
}

function timeCases() {
  const hand = [
    { start: '2025-08-08', required: '2027-03-22', dataDate: '2026-09-14', progress: 0.44, forecasts: [{ source: 'P6', finish: '2027-03-26', stamp: 'P6 R14' }, { source: 'Spider', finish: '2027-03-20' }] },
    { start: '2025-03-08', required: '2026-07-31', dataDate: '2026-09-14' },
    { start: '2025-03-08', required: '2026-07-31', dataDate: '2026-09-14', actual: '2026-08-02' },
    { start: '2026-01-01', required: '2026-10-14', dataDate: '2026-09-14' },
    { start: '2026-01-01', required: '2026-10-15', dataDate: '2026-09-14', progress: null },
    { start: '2026-01-01', required: '2026-12-13', dataDate: '2026-09-14' },
    { start: '2026-10-15', required: '2026-10-15', dataDate: '2026-09-14' },
    { start: '2026-01-01', required: '2026-02-30', dataDate: '2026-09-14' },
    { start: '2026-01-01', required: '2026-10-15', dataDate: 'today' },
    { start: '2026-01-01', required: '2026-10-15', dataDate: '2026-09-14', forecasts: [{ source: 'AIRL', finish: '2026-13-01' }] },
  ];
  return hand.map((input, i) => ({ name: 'time/' + i, input, ...ex(() => timeToCd(input)) }));
}

// the synthetic CD book of test-xlg-cd.mjs, plus edge sheets and seeded books
function bookCells() {
  const c = [], put = (ref, v, f = null) => c.push({ ref, v, f });
  put('A3', 'Option 2 considering contract terms'); put('J4', 'PLATFORM');
  put('D5', ser('2024-03-08')); put('E5', 110); put('G5', ser('2025-05-08'), 'EDATE(D5,14)'); put('H5', 'NTP#1');
  ['PC-01', 'PC-02', 'PC-03', 'PC-04', 'PC-05', 'PC-06'].forEach((p, i) => put('J' + (5 + i), p));
  put('K5', ser('2025-05-20'), 'G5+P5+S5'); put('P5', 5); put('S5', 7); put('M5', ser('2025-05-20'));
  put('O6', 15); put('O7', 15); put('V7', 6); put('O8', 15); put('P8', 3); put('O10', 15); put('Q10', 14);
  put('L10', ser('2025-08-11'), 'K5+SUM(O6:X10)'); put('N10', ser('2025-08-04'));
  put('D11', ser('2024-06-26'), 'D5+E5'); put('G11', ser('2025-08-26'), 'EDATE(D11,14)'); put('H11', 'NTP#2'); put('J11', 'PC-07'); put('J12', 'PC-08');
  put('K11', ser('2025-09-16'), 'G11+P11+S11+12'); put('P11', 2); put('S11', 7); put('Y10', '*12 days for platform replacement by CO-02');
  put('O12', 15); put('L12', ser('2025-10-01'), 'K11+SUM(O12:X12)');
  put('D13', ser('2024-08-25')); put('G13', ser('2025-10-25'), 'EDATE(D13,14)'); put('H13', 'NTP#4'); put('J13', 'PC-09');
  put('K13', ser('2025-11-07'), 'G13+P13+U12+12'); put('P13', 1);
  put('D14', ser('2024-10-09')); put('G14', ser('2025-12-09'), 'EDATE(D14,14)'); put('H14', 'NTP#3'); put('J14', 'PC-10');
  put('K14', ser('2025-12-12'), 'G14+P14'); put('P14', 2); put('M14', ser('2025-12-11')); put('N14', ser('2025-12-07'), 'M14+5-9');
  put('A16', '  Option 3 '); put('J17', 'platform');
  put('D18', ser('2024-01-31')); put('G18', 0, 'edate( $D$18 , -1 )'); put('H18', 7); put('J18', 12);
  put('K18', ser('2024-01-03'), '=G18 + sum(p18:q18) - 2'); put('P18', '4'); put('Q18', 7); put('Z17', 'COP-12 adds 2 day, VO-1 2 days');
  put('L19', 0, 'K18+O19'); put('J19', 'PC-12'); put('O19', 20);
  put('H21', 'NTP#9'); put('J21', 'PC-13'); put('D21', ser('2024-05-01')); put('G21', 0, 'D21+400'); put('K21', 0, 'G21+P21*2'); put('M21', 0, 'IF(1,2)');
  put('H22', 'NTP#10'); put('J22', 'PC-14'); put('D22', 'tbc'); put('G22', 0, 'EDATE(D22,3)'); put('K22', 0, 'G22+-1'); put('N22', 0, '-3+M22');
  put('J23', 'PC-15'); put('H23', ' NTP#11 '); put('D23', ser('2024-05-01')); put('G23', 0, 'EDATE(D23,2)'); put('K23', 0, 'G23+OP23'); put('OP23', 3);
  put('J24', 'PC-16'); put('H24', 'NTP#12'); put('D24', ser('2024-05-01')); put('G24', 0, 'EDATE(D24,2)'); put('K24', 0, 'G24+P24+1.50'); put('P24', 0); put('Y24', 'EOT-4 is 1.5 days');
  return c;
}

function seededBook(seed) {
  const r = rng(seed), int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1)), pick = (a) => a[Math.floor(r() * a.length)], c = [];
  const put = (ref, v, f = null) => c.push({ ref, v, f });
  put('A1', 'Option ' + seed); put('J2', 'PLATFORM');
  let row = 3;
  for (let g = 0; g < int(1, 4); g++) {
    const r1 = row, n = int(1, 5), months = int(6, 24), eff = isoAdd('2023-06-01', int(0, 700));
    put('H' + r1, 'NTP#' + (g + 1)); put('D' + r1, ser(eff)); put('G' + r1, 0, `EDATE(D${r1},${months})`); put('E' + r1, int(10, 90));
    for (let i = 0; i < n; i++) put('J' + (r1 + i), 'PC-' + String(seed % 50 + g * 5 + i).padStart(2, '0'));
    const kCols = [pick('PQRSTUVWX'), pick('PQRSTUVWX')], k = [`G${r1}`];
    for (const col of kCols) { put(col + r1, DEFAULT_ADJ[col].days * int(0, 3)); k.push(col + r1); }
    if (r() < 0.4) { const d = int(1, 20); k.push(String(d)); put('Y' + r1, `${d} days by CO-${int(1, 30)}`); }
    put('K' + r1, ser(eff) + int(0, 30), k.join('+'));
    if (n > 1) {
      for (let i = 1; i < n; i++) { put('O' + (r1 + i), 15); if (r() < 0.5) put(pick('PQRSTUVWX') + (r1 + i), r() < 0.1 ? 5 : DEFAULT_ADJ.P.days * int(1, 4)); }
      put('L' + (r1 + n - 1), 0, `K${r1}+SUM(O${r1 + 1}:X${r1 + n - 1})` + (r() < 0.2 ? `+U${r1 + n}` : ''));
    }
    if (r() < 0.5) put('M' + r1, ser(eff) + int(0, 40));
    row += n + int(0, 2);
  }
  return c;
}

function bookCases() {
  const cases = [{ name: 'book/synthetic', input: { cells: bookCells() }, ...ex(() => readCdBook(bookCells())) }];
  const cat = { ...DEFAULT_ADJ, P: { ...DEFAULT_ADJ.P, days: 2 }, Q: { label: 'Q', days: 0 } };
  cases.push({ name: 'book/catalogue', input: { cells: bookCells(), catalogue: cat }, ...ex(() => readCdBook(bookCells(), cat)) });
  const nonAdj = [{ ref: 'J1', v: 'PLATFORM' }, { ref: 'H2', v: 'NTP#1' }, { ref: 'J2', v: 'PC-01' }, { ref: 'D2', v: ser('2024-01-01') }, { ref: 'G2', f: 'EDATE(D2,14)', v: 0 }, { ref: 'K2', f: 'G2+Z2', v: 0 }];
  cases.push({ name: 'book/non-adjustment', input: { cells: nonAdj }, ...ex(() => readCdBook(nonAdj)) });
  cases.push({ name: 'book/empty', input: { cells: [] }, ...ex(() => readCdBook([])) });
  for (let s = 0; s < 20; s++) { const cells = seededBook(4242 + s); cases.push({ name: 'book/seed-' + s, input: { cells }, ...ex(() => readCdBook(cells)) }); }
  return cases;
}

export function xlgCdGolden() {
  return { edate: edateCases(), cd: cdCases(), chain: chainCases(), time: timeCases(), book: bookCases() };
}
