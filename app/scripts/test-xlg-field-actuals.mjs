// XLG-120..123 DPR to schedule (src/analysis/xlg/fieldActuals.js), board 51. Synthetic DSV Petrel tie-in book, cut-off 10 Feb 06:00 to
// 14 Feb 06:00: DPR-109..112 confirmed (9 time-log rows each, day 06:00-06:00), DPR-113 not yet confirmed. DPR-112 is the board's log.
import { logbookRows, actualsFromLog, forecastRerun, writeBackPlan, inWindow } from '../src/analysis/xlg/fieldActuals.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };

const TYPES = [['Flange Protector Install / Remove - Divers', 'Operational'], ['Spool Tie-in - Divers', 'Operational'], ['BREAKDOWN ROV', 'Breakdown'],
  ['Vessel In/Out 500m', 'Operational'], ['INTRA FIELD TRANSIT', 'Operational'], ['Spool Metrology - Divers', 'Operational'], ['STAND BY - CPY', 'Standby'],
  ['STAND BY - WEATHER', 'Standby'], ['Bolt Tensioning - Divers', 'Operational'], ...Array.from({ length: 29 }, (_, i) => ['Other type ' + i, 'Operational'])].map(([name, category]) => ({ name, category }));
const R = (from, to, type, desc, activity, extra = {}) => ({ from, to, type, desc, activity, ...extra });
const dpr112 = { id: 'DPR-112', date: '2026-02-13', confirmed: true, streams: [
  { name: 'Divers', rows: [
    R('06:00', '07:30', 'Flange Protector Install / Remove - Divers', 'Remove protector, Spool 2-1 flange', 'A-170'),
    R('07:30', '11:45', 'Spool Tie-in - Divers', 'Lift and stab Spool 2-1, first bolts', 'A-171'),
    R('11:45', '13:15', 'BREAKDOWN ROV', 'DPR-112 ROV breakdown on A-171', 'A-171'),
    R('13:15', '18:30', 'Spool Tie-in - Divers', 'Bolt tensioning and leak test 2-1', 'A-171'),
    R('18:30', '19:30', 'Vessel In/Out 500m', 'Out of PB-04 500 m zone', 'A-172'),
    R('19:30', '21:00', 'INTRA FIELD TRANSIT', 'Move to PB-05', 'A-172'),
    R('21:00', '22:00', 'Vessel in-out 500 m zone, DP set-up', 'Into PB-05 500 m zone, DP set-up', 'A-172'),
    R('22:00', '02:30', 'Spool Metrology - Divers', 'Metrology Spool 3-1, 4 of 6 points', 'A-173'),
    R('02:30', '06:00', 'Stand-by Company', 'DPR-112 weather 02:30-06:00, forecast to 09:00', 'A-173', { until: '09:00' }),
  ] },
  { name: 'ROV dive #188', meanwhile: true, rows: [R('08:00', '10:00', 'ROV survey', 'survey', null)] },
] };
const day = (id, date, rows) => ({ id, date, confirmed: true, streams: [{ name: 'Divers', rows }] });
const hh = (m) => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
// pad a day to 9 rows that close at 06:00 next morning
const fill = (lead) => {
  const out = [...lead], t = out.length ? out[out.length - 1].to : '06:00';
  let m = +t.slice(0, 2) * 60 + +t.slice(3); if (m <= 360 && out.length) m += 1440; if (!out.length) m = 360;
  const left = 1800 - m, n = 9 - out.length;
  for (let k = 0; k < n; k++) out.push(R(hh(m + Math.round(left * k / n)), hh(m + Math.round(left * (k + 1) / n)), 'INTRA FIELD TRANSIT', 'transit', null));
  return out;
};
const dprs = [
  day('DPR-109', '2026-02-10', fill([])),
  day('DPR-110', '2026-02-11', fill([R('06:00', '15:00', 'STAND BY - WEATHER', 'DPR-110 weather standby PB-04 (Hs over dive limit)', 'A-169')])),
  day('DPR-111', '2026-02-12', fill([R('06:00', '11:00', 'Bolt Tensioning - Divers', 'DPR-111 Spool 1-2 bolt tension rework', 'A-169', { rework: true })])),
  dpr112,
  { ...day('DPR-113', '2026-02-14', fill([])), confirmed: false },
];

// --- XLG-120 time log to Logbook rows
const W = inWindow(dprs, '2026-02-10', '2026-02-14');
ok(W.posted.map(d => d.id).join(',') === 'DPR-109,DPR-110,DPR-111,DPR-112' && inWindow(dprs, '2026-02-10', '2026-02-15').waiting.map(d => d.id).join() === 'DPR-113', 'the cut-off window posts the 4 confirmed DPRs; unconfirmed DPR-113 waits');
const L = W.posted.map(d => logbookRows(d, { types: TYPES }));
const L112 = L[3];
ok(L112.rows.length === 9 && L112.total === 24 && L112.closes, `DPR-112 gives ${L112.rows.length} rows that sum to ${L112.total.toFixed(2)} h`);
ok(L112.toConfirm.length === 2 && L112.toConfirm.map(r => r.from + ' ' + r.type).join(', ') === '21:00 Vessel In/Out 500m, 02:30 STAND BY - CPY', '2 unsure types wait: ' + L112.toConfirm.map(r => r.from + ' ' + r.type).join(', '));
ok(L112.leftOut.join() === 'ROV dive #188' && L.every(l => l.closes) && L.reduce((s, l) => s + l.rows.length, 0) === 36, 'the ROV meanwhile stream is left out; 4 / 4 days close at 24.00 h; 36 rows');
ok(L112.rows[8].date === '2026-02-14' && L112.rows[0].date === '2026-02-13', 'rows after midnight belong to the next calendar day of the same report day');
const short = logbookRows({ id: 'DPR-X', date: '2026-02-13', streams: [{ name: 'D', rows: [R('06:00', '18:00', 'INTRA FIELD TRANSIT', '', null)] }] }, { types: TYPES });
ok(!short.closes && short.total === 12, 'a day that does not close at 24 h is flagged (blocks the write-back)');

// --- XLG-121 actuals
const rows = L.flatMap(l => l.rows), plan = { 'A-170': 1.5, 'A-171': 9.5, 'A-172': 3.5, 'A-173': 6.0, 'A-174': 15.0 };
const A = actualsFromLog(rows, plan, {});
ok(['A-170', 'A-171', 'A-172'].every(id => A[id].progress === 1 && A[id].status === 'Complete'), 'A-170..172 read 1');
ok(A['A-173'].progress === 0.75 && A['A-173'].remainingH === 1.5 && A['A-173'].finish === null && A['A-173'].start === '2026-02-13 22:00', 'A-173 reads 0.75 with 1.5 h left (standby is not progress)');
ok(A['A-171'].start === '2026-02-13 07:30' && A['A-171'].finish === '2026-02-13 18:30' && A['A-172'].finish === '2026-02-13 22:00' && A['A-174'].status === 'Not started', 'actual start / finish = first start / last end of the log rows');

// --- XLG-122 forecast re-run
const open = [...Array.from({ length: 14 }, (_, i) => ({ id: 'O-' + i })), ...Array.from({ length: 3 }, (_, i) => ({ id: 'F-' + i, offPath: true }))];
const F = forecastRerun({ finish: '2026-02-27 14:00', dprs: W.posted.map((d, i) => ({ ...d, rows: L[i].rows })), buffer: { id: 'A-176', remainingH: 2.0 }, open });
ok(F.before === '2026-02-27 14:00' && F.after === '2026-02-28 10:00' && F.deltaH === 20, `the finish moves ${F.before} to ${F.after} (+${F.deltaH} h)`);
ok(F.lines.map(l => l.h).join(' ') === '9 5 1.5 6.5 -2', '5 driver lines add up to +20 h: ' + F.lines.map(l => l.text + ' ' + l.h).join('; '));
ok(F.shifted === 14 && F.stay === 3, '14 open rows shift, 3 off-path rows stay');

// --- XLG-123 write-back
const book = { rows: [
  ...Array.from({ length: 185 }, (_, i) => ({ id: 'D-' + i, name: i < 5 ? 'Move to PB-05' : 'done ' + i, progress: 1 })),
  { id: 'A-170', progress: 0, start: { value: null }, finish: { value: null } }, { id: 'A-171', progress: 0, start: { value: '2026-02-13 07:00', f: 'A-170.finish' }, finish: { value: null } },
  { id: 'A-172', name: 'Move to PB-05', progress: 0, start: { value: null }, finish: { value: null } }, { id: 'A-173', progress: 0, start: { value: null }, finish: { value: null } },
  ...Array.from({ length: 16 }, (_, i) => ({ id: 'N-' + i, progress: 0 })),
] };
const P = writeBackPlan(book, { logbook: rows, actuals: A });
ok(P.append === 36 && P.complete === 188 && P.wasComplete === 185 && P.total === 205, `the book shows ${P.complete} / ${P.total} complete (was ${P.wasComplete}), 36 Logbook rows appended`);
ok(P.progress === 4 && P.starts === 4 && P.finishes === 3 && P.formulasOverwritten === 0, '4 progress, 4 actual start, 3 actual finish, 0 formula cells overwritten');
ok(P.cells.find(c => c.id === 'A-171' && /start/.test(c.col)).col === 'solvarium start' && P.cells.filter(c => /^D-/.test(c.id)).length === 0, 'the formula start cell keeps its formula; stable-ID match leaves the other "Move to PB-05" rows alone');

console.log(`\nfield actuals: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
