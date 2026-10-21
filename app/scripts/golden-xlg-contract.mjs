// RS-XLG.10 golden cases of the Solvarium Contract cores (analysis/xlg/cdRegister.js, cdMonitor.js, cdRisk.js, excChecks.js) for
// engine-rs/golden/xlg-contract.json (gen-engine-golden.mjs). The models (the synthetic PFCC contract and PFDD Exhibit C pack of contractDemo.js
// and variants of them) are stored once under `models`; a case names its model. Cases with refusals carry { error }. Synthetic codes only.
import { PFCC, PFDD, demoSamples } from '../src/analysis/xlg/contractDemo.js';
import { cdBook, cdRegister, ntpRegister, keyDates, scopeTree, strikeEffect, basesTable, cdTerms, cdHistory, addHistory, defaultDriver, forecastOf } from '../src/analysis/xlg/cdRegister.js';
import { DEFAULT_ADJ } from '../src/analysis/xlg/cdRules.js';
import { monitorRows, sourceSpread, drivingPath, interfaces } from '../src/analysis/xlg/cdMonitor.js';
import { pDates, ldExposure, disputeReadings, eotTracker, paymentShifts } from '../src/analysis/xlg/cdRisk.js';
import { autoChecks, manualChecks, manualResult, attachEvidence, markPass, checkSummary, submissionCalendar, lookAhead } from '../src/analysis/xlg/excChecks.js';

const ex = (f) => { try { return { out: f() }; } catch (e) { return { error: e.message }; } };
const clone = (x) => JSON.parse(JSON.stringify(x));
// the golden keeps only what the cores read: no source file names, one generic vessel name
const pfcc = () => { const c = JSON.parse(JSON.stringify(PFCC).replaceAll('Condor', 'Vessel')); for (const s of c.sources) delete s.file; return c; };

const models = {
  PFCC: pfcc(),
  PFCC_EOT: { ...pfcc(), lines: PFCC.lines.map((l) => (l.id === 'EOT-11' ? { ...l, status: 'approved' } : l)) },
  PFCC_OPT1: { ...pfcc(), basis: 'opt1' },
  PFCC_INITIAL: { ...pfcc(), basis: 'initial' },
  PFCC_BAD: { ...pfcc(), basis: 'nope' },
  PFCC_LATE: { ...pfcc(), sources: pfcc().sources.map((s) => (s.id === 'spider' ? { ...s, dataDate: '2026-09-21' } : s)) },
  PFCC_NOAPPROVED: { ...pfcc(), sources: pfcc().sources.map((s) => ({ ...s, status: 'working' })).reverse() },
  PFCC_NOSRC: { ...pfcc(), sources: [], interfaces: {}, disputes: [{ ...PFCC.disputes[0], ntp: 'E#9' }] },
  PFCC_RESEQ: { ...pfcc(), ntps: PFCC.ntps.map((n) => (n.id === 'E#5' ? { ...n, stated: '2025-03-10' } : n.id === 'F#1' ? { ...n, interval: 45 } : n)),
    keyDates: [...PFCC.keyDates, { id: 'KD12', ntp: 'F#2', label: 'no date yet', months: 19 }, { id: 'KD3', ntp: 'E#1', label: 'early', months: 2, forecast: '2024-04-01' }] },
  PFCC_NOPROG: { ...pfcc(), progress: undefined },
  PFCC_SEASON: { ...pfcc(), interfaces: { seasonal: { from: '06-01', to: '08-31', clause: 'c', status: 'confirmed' } } },
  PFCC_BADKD: { ...pfcc(), keyDates: [{ id: 'KD1', ntp: 'E#9', months: 3 }] },
  PFCC_NOBOOK: { ...pfcc(), disputes: [{ ...PFCC.disputes[0], readings: PFCC.disputes[0].readings.map((r) => ({ ...r, book: false })) }] },
  PFCC_ONEREADING: { ...pfcc(), disputes: [{ ...PFCC.disputes[0], readings: PFCC.disputes[0].readings.slice(0, 1) }] },
  PFDD: clone(PFDD),
  PFDD_LATER: { ...clone(PFDD), dataDate: '2026-10-20' },
  PFDD_BARE: { ...clone(PFDD), facts: { openEnds: { noSucc: 0, noPred: 0 } } },
  PFDD_FAILS: { ...clone(PFDD), facts: {
    wbs: { levels: 3, withoutL4: 12 }, rollup: { coded: 1800, of: 1842 }, calendars: [], floats: { free: true, total: false }, critical: { count: 0, method: 'total float' },
    openEnds: { noSucc: 0, noPred: 0 }, timeBasis: { unit: 'hour', hourOnly: 4 }, file: { name: 'dwts.xml', format: 'xml' }, lookAhead: { rev: 50, issued: '2026-08-31' },
    keyDates: { required: ['KD1', 'KD2'], mapped: ['KD1', 'KD2'] }, settlement: [{ id: 'PD-02', piles: '2027-01-01', handover: '2027-03-01' }], firstOffshore: '2027-04-02',
    cds: [{ id: 'CD1', date: '2027-12-01' }, { id: 'CD2', date: '2027-08-23' }], lastBay: { id: 'PD-02', date: '2026-09-01' }, spreads: [{ id: 'T1', float: 3 }] } },
  PFDD_UNORDERED: { ...clone(PFDD), facts: { ...clone(PFDD.facts), cds: [{ id: 'CD1', date: '2027-09-01' }, { id: 'CD2', date: '2027-08-23' }] } },
  PFDD_BADKIND: { ...clone(PFDD), auto: [{ id: 'C-99', clause: '1', req: 'x', kind: 'nope' }] },
  PFDD_BADSUB: { ...clone(PFDD), submissions: [{ id: 'S-1', label: 'x', basis: 'NTP9', offset: 3 }] },
  PFDD_EVERY: { ...clone(PFDD), submissions: [{ id: 'S-2', label: 'fortnightly', basis: 'ED', every: 14 }, { id: 'S-3', label: 'weekly due', basis: 'NTP2', every: 7, submitted: null }] },
};

const cases = { register: [], monitor: [], risk: [], exc: [] };
const add = (group, name, input, f) => cases[group].push({ name, input, ...ex(() => f(resolve(input))) });
function resolve(input) {
  const o = clone(input);
  for (const k of ['contract', 'pack']) if (typeof o[k] === 'string') o[k] = clone(models[o[k]]);
  return o;
}

// ---- cdRegister.js
for (const m of ['PFCC', 'PFCC_EOT', 'PFCC_OPT1', 'PFCC_INITIAL', 'PFCC_BAD', 'PFCC_RESEQ']) add('register', 'cdBook/' + m, { fn: 'cdBook', contract: m }, (i) => cdBook(i.contract, i.basis));
for (const b of ['opt1', 'opt2', 'initial', 'ins12', 'nope']) add('register', 'cdBook/basis-' + b, { fn: 'cdBook', contract: 'PFCC', basis: b }, (i) => cdBook(i.contract, i.basis));
add('register', 'cdBook/catalogue', { fn: 'cdBook', contract: 'PFCC', basis: 'opt2', catalogue: { ...DEFAULT_ADJ, R: { label: 'Total reuse', days: 21, unit: 'each' } } }, (i) => cdBook(i.contract, i.basis, i.catalogue));
const { R, ...noR } = DEFAULT_ADJ;
add('register', 'cdBook/catalogue-no-R', { fn: 'cdBook', contract: 'PFCC', basis: 'opt2', catalogue: noR }, (i) => cdBook(i.contract, i.basis, i.catalogue));
for (const m of ['PFCC', 'PFCC_EOT', 'PFCC_OPT1', 'PFCC_NOAPPROVED', 'PFCC_NOSRC', 'PFCC_BAD']) add('register', 'cdRegister/' + m, { fn: 'cdRegister', contract: m }, (i) => cdRegister(i.contract, i.opts));
for (const d of ['p6', 'spider', 'excel', 'airl', 'msp']) add('register', 'cdRegister/driver-' + d, { fn: 'cdRegister', contract: 'PFCC', opts: { driver: d } }, (i) => cdRegister(i.contract, i.opts));
add('register', 'cdRegister/forecasts', { fn: 'cdRegister', contract: 'PFCC', opts: { forecasts: { 'F#2/CD2': '2027-03-20', 'E#1/CD1': '2030-01-01', 'F#3/CD1': '2027-05-01' } } }, (i) => cdRegister(i.contract, i.opts));
for (const m of ['PFCC', 'PFCC_RESEQ']) add('register', 'ntpRegister/' + m, { fn: 'ntpRegister', contract: m }, (i) => ntpRegister(i.contract));
for (const m of ['PFCC', 'PFCC_RESEQ', 'PFCC_BADKD']) add('register', 'keyDates/' + m, { fn: 'keyDates', contract: m }, (i) => keyDates(i.contract));
for (const n of ['E#1', 'E#2', 'E#4', 'E#3', 'E#5', 'E#6', 'F#1', 'F#2', 'F#3', 'G#1', 'X#1']) add('register', 'scopeTree/' + n, { fn: 'scopeTree', contract: 'PFCC', ntp: n }, (i) => scopeTree(i.contract, i.ntp));
for (const l of ['INS-39', 'INS-29', 'CO-02', 'CO-21', 'EOT-11', 'INS-99']) add('register', 'strikeEffect/' + l, { fn: 'strikeEffect', contract: 'PFCC', line: l }, (i) => strikeEffect(i.contract, i.line));
add('register', 'strikeEffect/eot-approved', { fn: 'strikeEffect', contract: 'PFCC_EOT', line: 'EOT-11' }, (i) => strikeEffect(i.contract, i.line));
for (const [nm, opts] of [['default', undefined], ['phase-F', { phase: 'F' }], ['cd1', { cd: 'CD1' }], ['phase-G', { phase: 'G' }]]) add('register', 'basesTable/' + nm, { fn: 'basesTable', contract: 'PFCC', opts }, (i) => basesTable(i.contract, i.opts));
add('register', 'basesTable/initial-basis', { fn: 'basesTable', contract: 'PFCC_INITIAL' }, (i) => basesTable(i.contract, i.opts));
for (const k of cdRegister(PFCC).rows.map((r) => r.key).concat(['E#5', 'X#9/CD1', 'E#5/CD3', '/CD1'])) add('register', 'cdTerms/' + k, { fn: 'cdTerms', contract: 'PFCC', key: k }, (i) => cdTerms(i.contract, i.key));
add('register', 'cdTerms/opt1', { fn: 'cdTerms', contract: 'PFCC_OPT1', key: 'E#5/CD2' }, (i) => cdTerms(i.contract, i.key));
const extra = [{ cd: 'E#5/CD2', date: '2026-09-15', source: 'INS-44', change: 'x', effect: '-3 d' }, { cd: 'E#5/CD2', date: '2024-10-01', source: 'letter', change: 'y', effect: '' }, { cd: 'F#2/CD2', date: '2026-01-01', source: 's', change: 'z', effect: '' }];
add('register', 'cdHistory/E5', { fn: 'cdHistory', contract: 'PFCC', key: 'E#5/CD2' }, (i) => cdHistory(i.contract, i.key, i.added));
add('register', 'cdHistory/added', { fn: 'cdHistory', contract: 'PFCC', key: 'E#5/CD2', added: extra }, (i) => cdHistory(i.contract, i.key, i.added));
add('register', 'cdHistory/other', { fn: 'cdHistory', contract: 'PFCC', key: 'F#2/CD2', added: extra }, (i) => cdHistory(i.contract, i.key, i.added));
add('register', 'cdHistory/none', { fn: 'cdHistory', contract: 'PFCC', key: 'E#1/CD1' }, (i) => cdHistory(i.contract, i.key, i.added));
for (const [nm, entry] of [['ok', { cd: 'E#5/CD2', date: '2026-09-15', source: ' INS-44 ', change: ' PC-23 cold cut removed ', effect: ' -3 d ' }], ['no-effect', { cd: 'E#5/CD2', date: '2026-09-15', source: 'a', change: 'b' }],
  ['no-source', { cd: 'E#5/CD2', date: '2026-09-15', source: '', change: 'x' }], ['blank-change', { cd: 'E#5/CD2', date: '2026-09-15', source: 'a', change: '  ' }], ['bad-date', { cd: 'E#5/CD2', date: '15 Sep 2026', source: 'a', change: 'b' }],
  ['no-cd', { date: '2026-09-15', source: 'a', change: 'b' }]]) add('register', 'addHistory/' + nm, { fn: 'addHistory', list: extra.slice(0, 1), entry }, (i) => addHistory(i.list, i.entry));
for (const m of ['PFCC', 'PFCC_NOAPPROVED', 'PFCC_NOSRC']) add('register', 'defaultDriver/' + m, { fn: 'defaultDriver', contract: m }, (i) => defaultDriver(i.contract));
for (const [k, s, x] of [['F#2/CD2', 'p6'], ['F#2/CD2', 'msp'], ['E#1/CD1', 'p6'], ['F#2/CD2', 'p6', { 'F#2/CD2': '2027-01-01' }], ['F#2/CD2', 'spider', { 'E#5/CD2': '2027-01-01' }]]) add('register', `forecastOf/${k}-${s}${x ? '-extra' : ''}`, { fn: 'forecastOf', contract: 'PFCC', key: k, source: s, extra: x }, (i) => forecastOf(i.contract, i.key, i.source, i.extra));

// ---- cdMonitor.js
for (const m of ['PFCC', 'PFCC_EOT', 'PFCC_LATE', 'PFCC_NOAPPROVED', 'PFCC_OPT1', 'PFCC_NOPROG', 'PFCC_NOSRC']) add('monitor', 'monitorRows/' + m, { fn: 'monitorRows', contract: m }, (i) => monitorRows(i.contract, i.opts));
for (const d of ['spider', 'excel', 'airl', 'msp']) add('monitor', 'monitorRows/driver-' + d, { fn: 'monitorRows', contract: 'PFCC_LATE', opts: { driver: d } }, (i) => monitorRows(i.contract, i.opts));
add('monitor', 'monitorRows/forecasts', { fn: 'monitorRows', contract: 'PFCC', opts: { forecasts: { 'F#2/CD2': '2027-03-19', 'E#6/CD2': '2026-08-30' } } }, (i) => monitorRows(i.contract, i.opts));
add('monitor', 'sourceSpread/PFCC', { fn: 'sourceSpread', rows: monitorRows(PFCC).rows }, (i) => sourceSpread(i.rows));
add('monitor', 'sourceSpread/empty', { fn: 'sourceSpread', rows: [{ key: 'A', forecasts: [{ finish: null }] }, { key: 'B', forecasts: [{ finish: '2027-01-02' }, { finish: '2026-12-30' }] }] }, (i) => sourceSpread(i.rows));
const path = models.PFCC.paths['F#2/CD2'];
for (const t of ['A3360', 'A3340', 'A3350', 'A3200', 'NOPE']) add('monitor', 'drivingPath/' + t, { fn: 'drivingPath', acts: path, target: t }, (i) => drivingPath(i.acts, i.target));
add('monitor', 'drivingPath/loop', { fn: 'drivingPath', acts: [{ id: 'A', name: 'a', finish: '2027-01-01', tf: 0, preds: ['B'] }, { id: 'B', name: 'b', finish: '2026-12-01', tf: 0, preds: ['A'] }], target: 'A' }, (i) => drivingPath(i.acts, i.target));
add('monitor', 'drivingPath/tie-missing', { fn: 'drivingPath', acts: [{ id: 'A', name: 'a', finish: '2027-01-05', tf: 0, preds: ['B', 'C', 'Z'] }, { id: 'B', name: 'b', finish: '2027-01-01', tf: 1, drag: null }, { id: 'C', name: 'c', finish: '2027-01-01', tf: 1, drag: 2, preds: [] }], target: 'A' }, (i) => drivingPath(i.acts, i.target));
for (const [m, d] of [['PFCC', undefined], ['PFCC', 'airl'], ['PFCC', 'msp'], ['PFCC_NOSRC', undefined], ['PFCC_EOT', 'spider']]) add('monitor', `interfaces/${m}-${d || 'default'}`, { fn: 'interfaces', contract: m, opts: d ? { driver: d } : undefined }, (i) => interfaces(i.contract, i.opts));
add('monitor', 'interfaces/rows', { fn: 'interfaces', contract: 'PFCC', opts: { rows: [{ key: 'X/CD1', required: '2027-11-01' }, { key: 'Y/CD1', required: '2027-10-31' }, { key: 'Z/CD1', required: '2028-02-28' }] } }, (i) => interfaces(i.contract, i.opts));
add('monitor', 'interfaces/window-in-year', { fn: 'interfaces', contract: 'PFCC_SEASON', opts: { rows: [{ key: 'X/CD1', required: '2027-06-15' }, { key: 'Y/CD1', required: '2027-09-15' }] } }, (i) => interfaces(i.contract, i.opts));

// ---- cdRisk.js
const open = cdRegister(PFCC).rows.filter((r) => !r.actual);
for (const k of ['F#2/CD2', 'E#5/CD2', 'F#1/CD1']) {
  const r = open.find((x) => x.key === k), samples = demoSamples(PFCC.risk.anchors[k], r.required, PFCC.risk.iterations);
  add('risk', 'pDates/' + k, { fn: 'pDates', samples, required: r.required }, (i) => pDates(i.samples, i.required, i.pValues));
  if (k === 'F#2/CD2') add('risk', 'pDates/' + k + '-pv', { fn: 'pDates', samples, required: r.required, pValues: [0, 1, 10, 25, 33, 75, 99, 100, 120, -5] }, (i) => pDates(i.samples, i.required, i.pValues));
}
for (const [nm, s, req, pv] of [['tiny', [5, 1, 3], '1970-01-04'], ['one', [20000], '2024-10-01', [50]], ['ties', [7, 7, 7, 8, 9, 9, 10, 11, 12, 30, 31, 40, 41, 42, 50, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 126, 127, 128, 129, 130, 131, 132, 133, 134, 135, 136, 137, 138, 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151], '1970-03-01', [50, 80, 90, 95]],
  ['negative', [-3, -10, 4], '1969-12-30'], ['half', [10, 20], '1970-01-15', [50]], ['half-mean', Array.from({ length: 150 }, (_, i) => i + 1), '1970-03-01', [50]], ['empty', [], '2027-01-01'], ['fraction', [1.5, 2], '2027-01-01'], ['not-list', 'x', '2027-01-01'], ['string-item', [1, '2'], '2027-01-01']]) add('risk', 'pDates/' + nm, { fn: 'pDates', samples: s, required: req, pValues: pv }, (i) => pDates(i.samples, i.required, i.pValues));
const ldRows = open.map((r) => ({ key: r.key, required: r.required, forecast: r.forecast, p80: PFCC.risk.anchors[r.key].p80 }));
add('risk', 'ldExposure/PFCC', { fn: 'ldExposure', rows: ldRows, ld: PFCC.ld }, (i) => ldExposure(i.rows, i.ld));
add('risk', 'ldExposure/no-cap', { fn: 'ldExposure', rows: [...ldRows.slice(0, 2), { key: 'X', required: '2026-01-01' }], ld: { rate: 1000, status: 'draft' } }, (i) => ldExposure(i.rows, i.ld));
add('risk', 'ldExposure/zero-cap', { fn: 'ldExposure', rows: ldRows.slice(0, 1), ld: { rate: 10, status: 'confirmed', cap: { pct: 0, of: 5, status: 'draft' } } }, (i) => ldExposure(i.rows, i.ld));
add('risk', 'ldExposure/empty', { fn: 'ldExposure', rows: [], ld: PFCC.ld }, (i) => ldExposure(i.rows, i.ld));
for (const [nm, m, id, o] of [['forecast', 'PFCC', 'D-02', { forecast: '2026-09-22', p80: '2026-10-01' }], ['bare', 'PFCC', 'D-02'], ['early', 'PFCC', 'D-02', { forecast: '2026-07-01' }], ['eot', 'PFCC_EOT', 'D-02', { p80: '2026-08-05' }], ['unknown', 'PFCC', 'D-99'], ['bad-cd', 'PFCC_NOSRC', 'D-02'], ['no-book', 'PFCC_NOBOOK', 'D-02'], ['one-reading', 'PFCC_ONEREADING', 'D-02']])
  add('risk', 'disputeReadings/' + nm, { fn: 'disputeReadings', contract: m, id, opts: o }, (i) => disputeReadings(i.contract, i.id, i.opts));
for (const dd of ['2026-09-14', '2026-09-15', '2026-09-16', '2026-07-01']) add('risk', 'eotTracker/' + dd, { fn: 'eotTracker', eot: PFCC.eot, dataDate: dd }, (i) => eotTracker(i.eot, i.dataDate));
add('risk', 'eotTracker/late-notify-only', { fn: 'eotTracker', eot: { notifyDays: 2, noticeDays: 10, events: [{ id: 'E1', first: '2026-01-01', label: 'a', notified: '2026-01-05', noticed: '2026-01-11' }, { id: 'E2', first: '2026-01-01', label: 'b', noticed: '2026-01-02' }] }, dataDate: '2026-02-01' }, (i) => eotTracker(i.eot, i.dataDate));
for (const d of ['p6', 'airl', 'spider']) add('risk', 'paymentShifts/' + d, { fn: 'paymentShifts', contract: 'PFCC', rows: cdRegister(PFCC, { driver: d }).rows }, (i) => paymentShifts(i.contract, i.rows));
add('risk', 'paymentShifts/missing', { fn: 'paymentShifts', contract: 'PFCC', rows: [{ key: 'X/CD1', phase: 'G', required: null }] }, (i) => paymentShifts(i.contract, i.rows));

// ---- excChecks.js
for (const m of ['PFDD', 'PFDD_LATER', 'PFDD_BARE', 'PFDD_FAILS', 'PFDD_UNORDERED', 'PFDD_BADKIND']) add('exc', 'autoChecks/' + m, { fn: 'autoChecks', pack: m }, (i) => autoChecks(i.pack));
add('exc', 'manualChecks/PFDD', { fn: 'manualChecks', pack: 'PFDD' }, (i) => manualChecks(i.pack));
const c20 = PFDD.manual.find((x) => x.id === 'C-20'), c16 = PFDD.manual.find((x) => x.id === 'C-16');
for (const c of [...PFDD.manual, { ...c20, ticked: { by: 'p', at: 'd' } }, { ...c20, matched: { n: 34, of: 34 } }, { ...c20, matched: { n: 34, of: 34 }, ticked: { by: 'p' } }, { id: 'C-x' }])
  add('exc', 'manualResult/' + c.id + (c.ticked ? '-ticked' : '') + (c.matched && c.matched.n === 34 ? '-matched' : ''), { fn: 'manualResult', check: c }, (i) => manualResult(i.check));
for (const [nm, c, f] of [['ok', c16, { name: ' histograms.pdf ', by: 'planner', at: '2026-09-14' }], ['no-meta', c20, { name: 'x.pdf' }], ['no-list', { id: 'C-x' }, { name: 'y' }], ['blank', c16, { name: '  ' }], ['none', c16, null], ['number', c16, { name: 7 }]])
  add('exc', 'attachEvidence/' + nm, { fn: 'attachEvidence', check: c, file: f }, (i) => attachEvidence(i.check, i.file));
for (const [nm, c, w] of [['ok', c20, { by: 'planner', at: '2026-09-14' }], ['no-who', PFDD.manual[1]], ['no-evidence', c16, { by: 'planner' }], ['no-list', { id: 'C-x' }, {}]])
  add('exc', 'markPass/' + nm, { fn: 'markPass', check: c, who: w }, (i) => markPass(i.check, i.who));
add('exc', 'checkSummary/PFDD', { fn: 'checkSummary', rows: [...autoChecks(PFDD), ...manualChecks(PFDD)] }, (i) => checkSummary(i.rows));
add('exc', 'checkSummary/empty', { fn: 'checkSummary', rows: [] }, (i) => checkSummary(i.rows));
for (const m of ['PFDD', 'PFDD_LATER', 'PFDD_BADSUB', 'PFDD_EVERY']) add('exc', 'submissionCalendar/' + m, { fn: 'submissionCalendar', pack: m }, (i) => submissionCalendar(i.pack));
for (const [m, d] of [['PFDD'], ['PFDD', 30], ['PFDD', 1], ['PFDD_LATER'], ['PFDD', 120]]) add('exc', `lookAhead/${m}-${d || 60}`, { fn: 'lookAhead', pack: m, days: d }, (i) => lookAhead(i.pack, i.days));

export function xlgContractGolden() {
  return { models, ...cases };
}
