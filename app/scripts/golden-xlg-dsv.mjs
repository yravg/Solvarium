// RS-XLG.11-16 golden cases of the DSV book cores (analysis/xlg/dsvTime.js, dsvGantt.js, dsvRevisions.js, dsvLog.js, dsvRegisters.js,
// dsvDash.js) for engine-rs/golden/xlg-dsv.json (gen-engine-golden.mjs). Each case is { name, fn, args, out | error }: the
// arguments as JSON (a Map as [key, value] entries, a Set as a list, a catOf callback as a { type: category } table), the JS result through
// the same JSON (Maps as entries, functions dropped). Inputs come from the synthetic book of scripts/xlg-dsv-synth.mjs plus hand-made edges
// and seeded fuzz (seed 2026). Synthetic data only.
import * as T from '../src/analysis/xlg/dsvTime.js';
import * as G from '../src/analysis/xlg/dsvGantt.js';
import * as V from '../src/analysis/xlg/dsvRevisions.js';
import * as L from '../src/analysis/xlg/dsvLog.js';
import * as RG from '../src/analysis/xlg/dsvRegisters.js';
import * as DB from '../src/analysis/xlg/dsvDash.js';
import * as BH from '../src/analysis/xlg/bookHealth.js';
import { tmin } from '../src/analysis/xlg/dsvTime.js';
import { dsvChain, chainSheet, dsvGanttSheets, CUTOFFS, SCROLL, CAMPAIGN_START, dsvLog, CATEGORIES, dsvSteps, dsvSpools, SPOOL_MENTIONS, PUNCH, CERTIFICATES, FRAGNET, dsvDeliverables,
  SEALINES, DATA_DATE, PREV_DATE, SNAPSHOT_PCT, dsvDashSheet, dsvBook } from './xlg-dsv-synth.mjs';

const J = (x) => JSON.parse(JSON.stringify(x, (k, v) => (v instanceof Map ? [...v] : v instanceof Set ? [...v] : typeof v === 'function' ? undefined : v)) ?? 'null');
function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

// the JS side of a name: the module function, or an adapter that turns the JSON forms back into what the function takes
const FN = { ...T, ...G, ...V, ...L, ...RG, ...DB, ...BH };
const cat = (tab) => (t) => (Object.hasOwn(tab, t) ? tab[t] : undefined);
const ADAPT = {
  revDiff: (o) => V.revDiff({ ...o, waiting: o.waiting === undefined ? undefined : new Set(o.waiting) }),
  breakdowns: (d, tab) => L.breakdowns(d, cat(tab)),
  logToSchedule: (d, tab, acts) => L.logToSchedule(d, cat(tab), acts),
  pickLists: (reg, sl) => { const p = L.pickLists(reg); return { ...p, spools: p.spools(sl) }; },
  hoursBy: (d, k) => L.hoursBy(d, (r) => r[k]),
  charterTable: (d, o) => { const t = L.charterTable(d, o); return { ...t, perDay: t.months.map((m) => [m, t.perDay(m)]) }; },
  weighted: (items, k) => DB.weighted(items, (s) => s[k]),
  dashKpis: (o) => DB.dashKpis({ ...o, catOf: cat(o.catOf) }),
  dprBlock: (o) => DB.dprBlock({ ...o, catOf: cat(o.catOf) }),
  dprText: (b) => DB.dprText(dprIn(b)),
  dashboardCells: (o) => DB.dashboardCells({ ...o, register: { ...o.register, byLine: new Map(o.register.byLine) }, dpr: dprIn(o.dpr) }),
  staleCheck: (sh, c, o) => DB.staleCheck(new Map(sh), c, o),
  writePlan: (sh, c, o) => DB.writePlan(new Map(sh), c, o),
  logCharts: (d, tab, o) => DB.logCharts(d, cat(tab), o),
};
const dprIn = (b) => ({ ...b, past: { ...b.past, byCat: new Map(b.past.byCat) } });

function cases() {
  const out = [];
  const add = (fn, label, ...args) => {
    while (args.length && args.at(-1) === undefined) args.pop();
    const a = J(args);
    let r;
    try { r = { out: J((ADAPT[fn] || FN[fn])(...a)) }; } catch (e) { r = { error: e.message }; }
    out.push({ name: `${fn}/${label}`, fn, args: a, ...r });
  };
  const r = rng(2026);
  const pick = (a) => a[Math.floor(r() * a.length)];

  // ---- dsvTime
  for (const t of ['2026-02-14 06:00', '2026-02-14', '2026-02-14T23:59', '2024-02-29', '2025-02-29', '2026-13-01', '2026-00-10', '0050-01-01', '2026-02-14 24:00',
    '2026-02-14 06:60', '2026-2-14', ' 2026-02-14', '2026-02-14 06:00:00', null, undefined, 20260214]) add('tmin', String(t), t);
  for (const [m, o] of [[tmin('2026-02-14 06:00')], [tmin('2026-02-14 06:00'), { year: true }], [tmin('2025-12-31 23:59'), { time: false }], [null], ['x'],
    [tmin('1969-12-31 18:30'), { year: true }], [tmin('2026-02-14 06:00') + 0.5], [tmin('0999-01-01'), { year: true }], [0, null]]) add('fmtMin', String(m), m, o);

  // ---- dsvGantt: durations, views, print
  for (const d of ['19h', '0.79d', '19:00', '3h20m', '200m', '200min', '3.33h', '19 hours', '', ' 3 H 20 M ', '1.5', '0d', '0h', '12:60', '1:05', '2.d', 'h', 'm', '3hm', null, 7]) add('parseDuration', String(d), d);
  for (let i = 0; i < 20; i++) { const h = Math.floor(r() * 40), m = Math.floor(r() * 60); add('parseDuration', 'fuzz' + i, pick([`${h}h${m}m`, `${h}:${String(m).padStart(2, '0')}`, `${(h + m / 60).toFixed(2)}h`, `${(h / 24).toFixed(2)}d`, `${h * 60 + m}min`])); }
  for (const m of [1140, 200, 45, 0, 60, 61, -30]) add('fmtDuration', String(m), m);
  const DD = tmin('2026-02-14 06:00');
  add('openView', 'dd', { dataDate: DD });
  add('openView', 'early', { dataDate: tmin('2026-02-14 05:59'), dayStartHour: 6, daysBefore: 2 });
  add('timescale', 'default', { start: DD - 1440 });
  add('timescale', 'snap', { start: tmin('2026-02-13 09:00'), days: 2, intervalMin: 120 });
  add('timescale', 'h0', { start: DD, days: 1, intervalMin: 60, dayStartHour: 0 });
  for (const iv of [70, 0, -60, 1.5, '240', null]) add('timescale', 'bad' + iv, { start: DD, intervalMin: iv });
  for (const d of [1, -1, 7, -7, 0.5]) add('scrollView', String(d), DD, d);
  add('scrollView', 'iv', DD, 2, 120);
  add('dataDateCheck', 'ok', { start: CAMPAIGN_START, scrollDays: 125, dataDate: DD });
  add('dataDateCheck', 'off', { start: CAMPAIGN_START, scrollDays: 122, dataDate: DD });
  add('printSetup', 'cut', { sheet: 'DSV-Sch. 14-FEB', headerRows: [29, 33], taskCols: ['B', 'R'] });
  add('printSetup', 'quote', { sheet: "Tie-in's", headerRows: [1, 2], taskCols: ['A', 'C'] });

  // ---- dsvGantt: rows, colours, formulas, links, the hour pass
  const Tk = (no, text, loc, hr, progress, s, level = 3) => ({ no, text, loc, level, progress, start: tmin(s), end: tmin(s) + hr * 60 });
  const block = [
    Tk(168, 'Diver survey SL-04 riser flange', 'PB-05', 8, 1, '2026-02-13 06:00'), Tk(169, 'Install spool 3 (CS) SL-04', 'PB-05', 12, 1, '2026-02-13 14:00'),
    Tk(170, 'Bolt tensioning flange 1500# R71', 'PB-05', 12, 0.33, '2026-02-14 02:00'), Tk(171, 'FLOAT / BUFFER to PB-05 SD', 'PB-05', 16, 0, '2026-02-14 14:00'),
    Tk(172, 'PB-05 shutdown window (SD)', 'PB-05', 24, 2e-5, '2026-02-15 06:00'), Tk(173, 'Leak test SL-04 spool 3 (Operator)', 'PB-05', 8, 3e-5, '2026-02-15 06:00'),
    Tk(174, 'Valve line-up by Operator', 'PB-05', 4, 3e-5, '2026-02-15 14:00'), Tk(175, 'Move to PB-04 (92.5m)', 'PB-04', 4, 0, '2026-02-15 22:00'),
    Tk(176, 'Fabricate spool 2 clamp on deck', 'PB-04', 16, 1e-5, '2026-02-14 06:00'), Tk(177, 'Diver decompression', 'PB-04', 12, null, '2026-02-16 02:00'),
    Tk(178, 'Remove temporary brace SL-03', 'PB-04', 8, 0, '2026-02-16 14:00'), Tk(179, 'Install spool 2 (CS) SL-03', 'PB-04', 16, 0, '2026-02-16 22:00'),
    Tk(180, 'Leak test SL-03 spool 2 (Operator)', 'PB-04', 8, 3e-5, '2026-02-17 14:00'), Tk(181, 'Hold for buffering', 'PB-04', 6, null, '2026-02-13 20:00'),
    Tk(182, 'Floatover prep', 'PB-04', 6, 1.4, '2026-02-13 20:00'), Tk(183, 'Zero span', 'PB-04', 0, null, '2026-02-13 20:00'),
  ];
  add('decodeRows', 'block', block, DD);
  add('summaryPct', 'block', block, DD);
  add('summaryPct', 'empty', [], DD);
  const nested = [Tk(1, 'Package', 'PB-05', 40, 0.2, '2026-02-13 06:00', 1), Tk(2, 'SL-04', 'PB-05', 20, null, '2026-02-13 06:00', 2), ...block.slice(0, 5),
    Tk(3, 'SL-03', 'PB-04', 20, 0, '2026-02-15 06:00', 2), ...block.slice(7, 12), Tk(4, 'Empty summary', 'PB-04', 5, 0, '2026-02-16 06:00', 2), Tk(5, 'Tail', 'PB-04', 5, 0, '2026-02-16 06:00', 1)];
  add('decodeRows', 'nested', nested, DD);
  add('decodeRows', 'nulllevel', [{ ...block[0], level: null }, { ...block[1], level: null }], DD);
  const { cur, old } = dsvGanttSheets();
  add('decodeRows', 'sheet', cur.map(({ key, ...x }) => x), DD);
  for (const l of ['PB-01', 'PB-06', 'PB-05 to PB-04', 'Transit', 'PB-07', 'xPB-03y', null, 5]) add('locationColor', String(l), l);
  for (const l of [1, 2, 3, 9, 0, null, -4, 1.5, undefined]) add('wbsColor', String(l), l);
  for (const fx of ['=MAX(O210,O211)', '=O208+4/24', '=N204+TIME(4,0,0)', '=MIN(N202:N214)', '=SUM(N2,N3)', '=average(N2)', '= $O$12 - 2/24 + 30/1440', '=MAX(O5+1/24,MAX(N6,O7))+0.5',
    '=1/24+N5', '=N5*2', '=n5', '=ABCD5', '=MAX()', '=O5-TIME(1,30,0)', 'N5', '=(O5)', '=O5+(1/24)', '=O5+1.25', '=MAX(O5,O6)-1/24', null, 12]) add('parseFormula', String(fx), fx);
  add('formulaLinks', 'sheet', { rows: cur.map(({ key, ...x }) => x), older: { rows: old.map(({ key, ...x }) => x) } });
  add('formulaLinks', 'cols', {
    rows: [{ no: 1, row: 5, text: 'A', loc: 'PB-01', startF: '=E4', endF: '=D5+1/24' }, { no: 2, row: 6, text: 'B', loc: 'PB-01', startF: '=E5+2/24', endF: '=MAX(E5,D6+3/24)' },
      { no: 3, row: 7, text: 'C', loc: 'PB-01', endF: '=D6' }, { no: 4, row: 7, text: 'Dup', loc: 'PB-01', startF: '=D5' }, { no: 5, row: 9, text: 'E', loc: 'PB-02', startF: '=Z5' }],
    startCol: 'D', endCol: 'E',
    older: { rows: [{ no: 10, row: 3, text: 'A', loc: 'PB-01' }, { no: 11, row: 4, text: 'c', loc: ' pb-01 ', startF: '=E3' }], startCol: 'D', endCol: 'E' },
  });
  const tasks = [{ id: 'A', dur: 480, start: tmin('2026-02-13 06:00') }, { id: 'B', dur: 720, aStart: tmin('2026-02-13 14:00'), aFinish: tmin('2026-02-14 02:00') }, { id: 'C', dur: 720 }];
  const links = [{ from: 'A', to: 'B', type: 'FS', lagMin: 0 }, { from: 'B', to: 'C', type: 'FS', lagMin: 240 }];
  add('placeHours', 'actual', { tasks, links });
  add('placeHours', 'cycle', { tasks, links: [...links, { from: 'C', to: 'A', type: 'FS', lagMin: 0 }] });
  add('placeHours', 'unknown', { tasks, links: [{ from: 'A', to: 'Z' }] });
  add('placeHours', 'nostart', { tasks: [{ id: 1, dur: 60 }], links: [] });
  add('placeHours', 'empty', { tasks: [], links: [] });
  add('placeHours', 'types', {
    tasks: [{ id: 1, dur: 600, start: 0 }, { id: 2, dur: 300, snet: 100 }, { id: 3, dur: 120 }, { id: 4, dur: 240 }, { id: 5, dur: 60, aStart: 50 }, { id: 6, dur: 30 }],
    links: [{ from: 1, to: 2, type: 'SS', lagMin: 60 }, { from: 1, to: 3, type: 'FF', lagMin: -30 }, { from: 2, to: 4, type: 'SF', lagMin: 400 }, { from: 3, to: 4, type: 'FS' }, { from: 5, to: 6, type: 'XX', lagMin: null }, { from: 4, to: 6 }],
  });
  for (let k = 0; k < 6; k++) {
    const n = 6 + Math.floor(r() * 30), tk = [], lk = [];
    for (let i = 0; i < n; i++) tk.push({ id: 't' + i, dur: 30 * Math.floor(r() * 40), ...(r() < 0.3 ? { start: Math.floor(r() * 5000) } : {}), ...(r() < 0.2 ? { snet: Math.floor(r() * 4000) } : {}), ...(r() < 0.1 ? { aStart: Math.floor(r() * 3000) } : {}) });
    tk[0].start = 0;
    for (let i = 1; i < n; i++) for (let j = 0; j < 2; j++) if (r() < 0.6) lk.push({ from: 't' + Math.floor(r() * i), to: 't' + i, type: pick(['FS', 'SS', 'FF', 'SF']), lagMin: 30 * Math.floor(r() * 9) - 60 });
    for (let i = 1; i < n; i++) if (!lk.some((l) => l.to === 't' + i) && tk[i].start == null) tk[i].start = 100 * i;
    add('placeHours', 'fuzz' + k, { tasks: tk, links: lk });
  }

  // ---- dsvRevisions
  for (const n of ['DSV-Sch. 14-FEB', 'DSV-Sch. (20-Dec)', 'DSV-Sch.', 'dsv-sch', 'DSV-Sch 3 January', 'DSV-Sch. 31-Feb', 'DSV-Sch. 32-Jan', 'DSV-Sch. 00-Jan', 'DSV-Sch. 123-Jan',
    'DSV-Sch. 14Feb', 'DSV-Sch. 14-Fe', 'DSV-Sch. 14-Foo', 'Post-PSD', ' DSV-Sch. ( 5 Mar ) ', 'DSV-Sch..', null]) add('parseSheetName', String(n), n);
  for (const n of ['DSV_Petrel_Sch_260206 (19).xlsx', 'x_251213_1850.xlsx', 'no date.xlsx', 'x_261301.xlsx', 'x_260100.xlsx', 'x_2602061.xlsx', 'a_12_260206_1200x', 'x_260206_12345', 'x_260206_', null]) add('fileStamp', String(n), n);
  for (const t of ['', 'a', 'DSV|1|2|0.5', 'ünïcode ✓']) add('fnv', t, t);
  const chain = dsvChain(), sheets = CUTOFFS.map((_, i) => chainSheet(chain, i));
  const strip = (rows) => rows.map(({ key, ...x }) => x);
  const STAMP = ['251205', '251213_1850', '251220', '251227', '260103', '260110', '260116', '260124'];
  const sheetOf = (i, rows = sheets[i]) => ({ name: CUTOFFS[i].sheet, scroll: SCROLL[i], stats: V.sheetStats(rows, CUTOFFS[i].dataDate) });
  const files = [], file = (name, saved, active, sh) => files.push({ name, saved: typeof saved === 'number' ? saved : tmin(saved), active, sheets: sh });
  const extra = { 1: 1, 3: 1, 5: 1 };
  for (let i = 0; i < 8; i++) {
    file(`DSV_Petrel_Sch_${STAMP[i]}.xlsx`, CUTOFFS[i].dataDate + 120, CUTOFFS[i].sheet, [sheetOf(i)]);
    if (extra[i]) file(`DSV_Petrel_Sch_${STAMP[i].slice(0, 6)} (1).xlsx`, CUTOFFS[i].dataDate + 60, CUTOFFS[i].sheet, [sheetOf(i)]);
  }
  const s9 = sheets[9], st = (n) => sheetOf(9, s9.slice(0, n));
  file('DSV_Petrel_Sch_260206.xlsx', '2026-02-06 09:00', 'DSV-Sch. 06-FEB', [st(187)]);
  file('DSV_Petrel_Sch_260206 (2).xlsx', '2026-02-06 11:40', 'DSV-Sch. 06-FEB', [st(187)]);
  file('DSV_Petrel_Sch_260206 (7).xlsx', '2026-02-07 15:05', 'DSV-Sch. 06-FEB', [st(190)]);
  file('DSV_Petrel_Sch_260206 (19).xlsx', '2026-02-10 08:12', 'DSV-Sch. 06-FEB', [st(193)]);
  file('DSV_Petrel_Sch_260210.xlsx', '2026-02-10 09:30', 'DSV-Sch. 10-FEB', [sheetOf(10)]);
  file('DSV_Petrel_Sch_260214.xlsx', '2026-02-14 08:00', 'DSV-Sch. 14-FEB', [sheetOf(11)]);
  file('DSV_Petrel_Sch_260214 (1).xlsx', '2026-02-14 07:10', 'DSV-Sch. 14-FEB', [sheetOf(11)]);
  file('Tie-in templates.xlsx', '2026-01-05 10:00', 'Mech. Connector', [{ name: 'Mech. Connector', stats: V.sheetStats(sheets[0].slice(0, 5), 0) }, { name: 'Post-PSD', hidden: true, stats: V.sheetStats(sheets[0].slice(5, 9), 0) }]);
  file('Mech_Connector_template.xlsx', '2026-01-04 10:00', 'Mech. Connector', [{ name: 'Mech. Connector', stats: V.sheetStats(sheets[0].slice(0, 5), 0) }, { name: 'Empty', stats: null }]);
  file('DSV_Petrel_Sch_260214_final.xlsx', '2026-02-14 09:20', 'DSV-Sch. 14-FEB', [{ ...sheetOf(8), hidden: true }, { ...st(193), hidden: true }, sheetOf(11)]);
  file('undated.xlsx', '2026-02-14 09:30', 'DSV-Sch.', [{ name: 'DSV-Sch.', stats: V.sheetStats(sheets[0].slice(0, 3), 0) }]);
  file('same_260110.xlsx', CUTOFFS[5].dataDate + 120, 'other', [sheetOf(5)]);
  add('sheetStats', 'cut', strip(sheets[3]), CUTOFFS[3].dataDate);
  add('sheetStats', 'empty', [], 0);
  add('readCutoffs', 'book', { files, campaignStart: CAMPAIGN_START });
  add('readCutoffs', 'hour0', { files: files.slice(0, 6), campaignStart: CAMPAIGN_START, dayStartHour: 0 });
  add('readCutoffs', 'none', { files: [], campaignStart: CAMPAIGN_START });
  add('readCutoffs', 'leap', { files: [{ name: 'a.xlsx', saved: 1, active: 'DSV-Sch. 29-Feb', sheets: [{ name: 'DSV-Sch. 29-Feb', stats: { tasks: 1, done: 0, finish: 5, fingerprint: 'x' } }] }], campaignStart: tmin('2025-03-01') });
  const R = V.readCutoffs({ files, campaignStart: CAMPAIGN_START });
  add('exportSheetName', 'cut', CUTOFFS[11].dataDate);
  add('finishTrend', 'book', R.cutoffs);
  add('finishTrend', 'empty', []);
  for (const [a, b] of [['PB-03 riser clamp rectification', 'PB-03 riser clamp rectifications'], ['', ''], ['a', 'a'], ['Leak test', 'leak  TEST'], ['ROV metrology, PB-02 flange', 'Metrology PB-02 riser flange'], ['ab', 'ba'], ['!!', '??x']]) {
    add('similarity', a + '|' + b, a, b); add('pairKey', a + '|' + b, a, b);
  }
  const sA = strip(sheets[8]), sB = strip(sheets[11]);
  const dec = { [V.pairKey('CP reading SL-03 PB-03 riser', 'CP reading at PB-03 riser base, SL-03')]: 'same', [V.pairKey('Metrology PB-02 riser flange', 'ROV metrology, PB-02 flange')]: 'same',
    [V.pairKey('Survey PLEM-B approach and landing', 'PLEM-B landing survey')]: 'different' };
  add('matchSheets', '31jan-14feb', sA, sB, { decisions: dec });
  add('matchSheets', 'tight', sA.slice(0, 60), sB.slice(0, 70), { threshold: 0.95, floor: 0.3 });
  add('matchSheets', 'repeat', [{ text: 'A' }, { text: 'B' }, { text: 'A' }, { text: 'C' }], [{ text: 'A' }, { text: 'A' }, { text: 'C' }, { text: 'D' }]);
  add('matchSheets', 'empty', [], [{ text: 'x' }]);
  add('chainIds', 'last4', sheets.slice(8).map(strip), dec);
  add('chainIds', 'small', [[{ text: 'a' }, { text: 'b' }], [{ text: 'b' }, { text: 'c' }, { text: 'a' }], []]);
  const ch = V.chainIds([sA, sB], dec), cWait = new Set(V.matchSheets(sA, sB, { decisions: dec }).pairs.filter((p) => p.how === 'waiting').map((p) => ch.ids[1][p.b]));
  const fin = (rows) => rows.map((x) => ({ text: x.text, finish: x.end, progress: x.progress }));
  add('revDiff', '31jan-14feb', { left: fin(sA), right: fin(sB), leftIds: ch.ids[0], rightIds: ch.ids[1], base: fin(sA), baseIds: ch.ids[0], waiting: [...cWait] });
  add('revDiff', 'traps', { left: [{ text: 'Bell run', finish: 600 }, { text: 'Bell run', finish: 900 }, { text: 'x', finish: 0 }], right: [{ text: 'Bell run', finish: 660, progress: 1 }, { text: 'y', finish: 30 }],
    leftIds: ['A', 'B', 'C'], rightIds: ['A', 'D'] });
  add('pickBaseline', 'oldest', R.cutoffs.slice(0, 3));
  add('pickBaseline', 'stored', R.cutoffs.slice(0, 3), R.cutoffs[1].key);
  add('pickBaseline', 'named', R.cutoffs.slice(0, 3), { name: 'Rev B', key: R.cutoffs[2].key });
  add('pickBaseline', 'gone', R.cutoffs.slice(0, 3), { name: 'Old' , key: 5 });
  add('pickBaseline', 'none', []);

  // ---- dsvLog (windows of the synthetic 1,880-row Logbook keep the file small; the day check and the fix read it whole)
  const LG = dsvLog(), D = L.deriveLog(LG.rows, { end: LG.end }), tab = Object.fromEntries(LG.lookup.map((t) => [t.type, t.category]));
  const win = (a, i, j) => a.slice(i, j);
  const slim = (a) => a.map(({ i, start, end, dur, day, type, platform, act, note }) => ({ i, start, end, dur, day, type, platform, act, note }));
  const DT = slim(win(D, -80)), DW = slim(win(D, 600, 800));
  add('deriveLog', 'tail', win(LG.rows, -60), { end: LG.end });
  add('deriveLog', 'short', [{ start: tmin('2026-02-15 21:00') }, { start: tmin('2026-02-16 01:30') }], { end: tmin('2026-02-16 06:00') });
  add('deriveLog', 'after', [{ start: 100 }, { start: 50 }], { end: 200 });
  add('deriveLog', 'lastafter', [{ start: 100 }], { end: 50 });
  add('deriveLog', 'empty', [], { end: 0 });
  const DY = DT.map(({ i, day }) => ({ i, day }));
  add('lastDays', 'tail', DY);
  for (const n of [1, 3, 30, 0, -2, null]) add('lastDays', 'n' + n, DY, n);
  add('lastDays', 'empty', []);
  const RW = win(LG.rows, 0, 160), RE = { end: LG.rows[160].start }, RT = win(LG.rows, -120);
  add('dayCheck', 'head', RW, RE);
  add('dayCheck', 'tail', RT, { end: LG.end });
  add('dayCheck', 'fixed', L.fixDays(RW, RE).rows, RE);
  add('fixDays', 'head', RW, RE);
  add('fixDays', 'tail', RT, { end: LG.end });
  add('fixDays', 'gap', [{ start: tmin('2026-01-01 22:00'), type: 'WOW', note: 'x', endRef: 0 }, { start: tmin('2026-01-04 03:00'), endRef: 1 }], { end: tmin('2026-01-04 05:00') });
  const tiny = [{ start: 0, endRef: 2 }, { start: 600 }, { start: 600 }, { start: 1500, endRef: 3 }];
  add('dayCheck', 'tiny', tiny, { end: 3000 });
  add('fixDays', 'tiny', tiny, { end: 3000 });
  add('dayCheck', 'empty', [], { end: 0 });
  add('breakdowns', 'tail', DT, tab);
  add('breakdowns', 'window', DW, tab);
  add('breakdowns', 'open', L.deriveLog([{ start: 0, type: 'Breakdown - Crane', platform: 'PB-01' }, { start: 60, type: 'WOW', platform: 'PB-01' }, { start: 120, type: 'Bell run', platform: 'PB-02' }], { end: 240 }), tab);
  add('typePicker', 'lookup', LG.lookup);
  add('typePicker', 'ref', [{ type: '#REF!', category: '' }, { type: 'x', category: 'Weather' }, { type: 'N/A #n/a', category: 'W' }, { category: 'W' }]);
  add('typePicker', 'empty', []);
  const regs = { sealines: ['SL-01', 'SL-02', 'SL-03', 'SL-04', 'SL-05'].map((id) => ({ id })), platforms: ['PB-01', 'PB-02', 'PB-03', 'PB-04', 'PB-05', 'PB-06'],
    spools: [{ id: 'SP-04-01', sealine: 'SL-04' }, { id: 'SP-04-02', sealine: 'SL-04' }, { id: 'SP-02-02', sealine: 'SL-02' }] };
  for (const sl of ['SL-04', '', 'SL-09', undefined]) add('pickLists', String(sl), regs, sl);
  add('logToSchedule', 'tail', DT, tab, LG.acts);
  add('logToSchedule', 'window', DW, tab);
  add('logToSchedule', 'mixed', [{ i: 0, start: 0, end: 60, dur: 60, act: 7, type: 'Bell run' }, { i: 1, start: 60, end: 90, dur: 30, act: '7', type: 'Breakdown - ROV' }, { i: 2, start: 90, end: 90, dur: 0, act: '' },
    { i: 3, start: 90, end: 200, dur: 110, act: 7, type: 'Breakdown - ROV' }, { i: 4, start: 200, end: 210, dur: 10, act: null }], tab, { 7: { plannedMin: 0 }, '8': 5 });
  for (const k of ['type', 'platform', 'act', 'spool', 'nothing']) add('hoursBy', k, DT, k);
  add('mapTypes', 'lookup', LG.lookup, CATEGORIES.map(([c]) => c));
  add('mapTypes', 'partial', [...LG.lookup.slice(0, 5), { type: 'WOW', category: 'Typhoon', account: '' }, { type: 'X', category: 'Weather' }], ['Weather', 'Operational', 'Nope']);
  const lean = D.map(({ i, start, end, type, note, platform }) => ({ i, start, end, type, note, platform }));
  const greys = lean.filter((r, i) => r.type === 'Grey area' || i % 16 === 0);
  add('greyArea', 'book', greys);
  add('greyArea', 'noted', greys.map((r) => (r.type === 'Grey area' ? { ...r, note: r.note || 'noted' } : r)));
  add('greyArea', 'noend', LG.rows.filter((r, i) => r.type === 'Grey area' || i % 16 === 0));
  add('greyArea', 'typed', [{ start: 0, type: 'G', note: '  a ' }, { start: 30, type: 'G', end: 45, platform: 'PB-01', note: 5 }, { start: 90, type: 'G' }], { firstRow: 10, type: 'G' });
  add('greyArea', 'nullopt', [], null);
  const shares = Object.fromEntries(CATEGORIES);
  add('charterTable', 'book', lean, { lookup: LG.lookup, rateDay: 48000, shares });
  add('charterTable', 'window', DW, { lookup: LG.lookup, rateDay: 41000, shares: { Weather: 0.5 }, claimCats: ['Weather', 'Breakdown', 'Nope'] });
  add('charterTable', 'missing', [{ i: 4, start: 0, end: 10, type: 'Unknown' }], { lookup: LG.lookup, rateDay: 1, shares });
  add('charterTable', 'cross', [{ i: 0, start: tmin('2026-01-31 20:00'), end: tmin('2026-02-02 03:00'), type: 'WOW' }, { i: 1, start: tmin('2026-02-02 03:00'), end: tmin('2026-02-02 03:00'), type: 'Bell run' }],
    { lookup: [...LG.lookup, { type: 'WOW', category: '7', account: 'Operator B' }], rateDay: 30000, shares: { 7: 0.25 } });
  const tb = ADAPT.charterTable(D, { lookup: LG.lookup, rateDay: 48000, shares });
  for (const [label, o] of [['book', { days: 114 }], ['opts', { days: 60, breakdownH: 12, perDays: 7, standbyDays: 3 }], ['nodays', {}]]) add('allowances', label, J({ ...tb, perDay: undefined }), o);
  add('allowances', 'empty', { cat: {} }, { days: 30 });
  for (const [label, o] of [['open', { onHire: tmin('2025-10-25 00:00') }], ['window', { onHire: tmin('2025-10-25 06:00'), offHire: tmin('2026-02-15 21:00') }], ['none', {}]]) add('charterPeriod', label, DT, o);
  add('charterSheet', 'book', J({ ...tb, perDay: undefined }), { title: 'Charter summary · DSV Petrel', categories: CATEGORIES.map(([c]) => c) });
  add('charterSheet', 'names', J({ ...tb, perDay: undefined }), { title: 'S', categories: ['Weather', 'Nope'], claimFrom: 'Contractor C', claimTo: 'Operator D' });

  // ---- dsvRegisters
  const steps = dsvSteps(), spools = dsvSpools(steps);
  add('spoolStatus', 'book', spools, steps);
  add('spoolStatus', 'edges', [{ id: 'A', kind: 'removal' }, { id: 'B', kind: 'removal' }, { id: 'C' }, { id: 'D' }, { id: 'A', kind: 'new' }],
    [{ spool: 'A', weight: 2, prog14: 100, aFinish: 50, sealine: 'SL-01', code: 'x1' }, { spool: 'A', weight: 1, prog14: 100, aFinish: null, code: 2 },
      { spool: 'B', weight: 1, prog14: 30, fFinish: 70 }, { spool: 'C', weight: 0, prog14: 0 }, { spool: 'D', weight: 3, prog14: 99.96, fFinish: 9 }]);
  for (const fl of ['18" SW 900#', '1500# RTJ', ' weld ', 'Existing', 'mech. conn.', 'MECH CONN', 'mechconn.', 'mech.  conn', '-', '', null, undefined, '2500#', '600# x 900#']) add('gasketOf', String(fl), fl);
  add('gasketOf', 'rules', '1500# RTJ', [['15', 'A'], ['1500#', 'B']]);
  add('gasketOf', 'norule', '1500# RTJ', []);
  add('register', 'book', spools, steps);
  add('register', 'rules', spools, steps, [['900#', 'R70']]);
  add('register', 'styles', [{ id: 'X', sealine: 1, kind: 'new', side: 'export', fab: 'Closing spool' }, { id: 'Y', sealine: 1, kind: 'new', side: 'receiving', fab: 'gn' },
    { id: 'Z', sealine: 2, kind: 'removal', fab: null }], []);
  add('register', 'noside', [{ id: 'X', sealine: 'SL-01', kind: 'new' }], []);
  add('tieInCounts', 'book', spools);
  add('tieInCounts', 'rules', spools, [['900#', 'R70']]);
  add('tieInCounts', 'custom', spools, [['900#', 'R72'], ['1500#', 'total']]);
  for (const sp of spools.filter((x) => x.kind === 'removal')) add('removalLog', sp.id, sp);
  add('removalLog', 'nan', { kind: 'removal', dry: 0, events: [{ at: 5, e: 'a' }, { e: 'b' }, { at: 1, e: 'c' }, { at: null, e: 'd' }, { at: 5, e: 'e' }] });
  add('mergeVariants', 'book', SPOOL_MENTIONS, spools);
  const sv = ['Spool 3', 'SP-03', 'spool #03 (CS)', '3 sp', '3spool', 'sp3spool', 'spool', 'CS spool 3', 'Spool 3 cs', 'Sp.3', '003', 'spool 3x', 'cs3', 'Sp_3 (cs)', 'Spool\t3', '3 sp spool'];
  add('mergeVariants', 'names', sv.map((text, i) => ({ sealine: 'SL-04', text, rows: i, sheet: 'S' + (i % 3), register: i % 5 === 0 })), [{ id: 'SP-04-03', sealine: 'SL-04', kind: 'new', name: 'Spool 3' }, { id: 'SP-04-03b', sealine: 'SL-04', kind: 'new', name: 'spool 03' }]);
  for (const sl of ['SL-01', 'SL-02', 'SL-03', 'SL-04', 'SL-05', 'SL-09']) add('spoolChain', sl, spools, sl);
  add('spoolChain', 'loop', [{ id: 'SP-09-01', sealine: 'SL-09', kind: 'new', from: '09-02', to: '09-02' }, { id: 'SP-09-02', sealine: 'SL-09', kind: 'new', from: '09-01', to: '09-01' }], 'SL-09');
  add('liftCheck', 'book', spools, { swl: 50 });
  add('liftCheck', 'none', [{ kind: 'removal', dry: 3, id: 'R' }, { kind: 'new', id: 'N' }], { swl: 10 });
  add('liftCheck', 'tie', [{ kind: 'new', dry: 4, id: 'A' }, { kind: 'new', dry: 4, id: 'B' }, { kind: 'new', dry: 0 }], { swl: 0 });
  add('punchSummary', 'book', PUNCH, { dueBy: tmin('2026-02-22') });
  add('punchSummary', 'nodue', PUNCH, {});
  const p1 = PUNCH[0];
  for (const [label, o] of [['ok', { evidence: 'survey 15-02.pdf', by: 'R-1', at: tmin('2026-02-15') }], ['noev', { evidence: '', by: 'R-1', at: 0 }], ['noname', { evidence: 'x', by: ' ', at: 0 }],
    ['nodate', { evidence: 'x', by: 'R-1' }], ['numev', { evidence: 5, by: 'R-1', at: 1.5 }]]) add('closePunch', label, p1, o);
  add('certificates', 'book', PUNCH, CERTIFICATES);
  add('fragnet', 'book', FRAGNET, { predecessorFinish: FRAGNET.predecessorFinish });
  add('fragnet', 'later', FRAGNET, { predecessorFinish: FRAGNET.predecessorFinish + 1440 });
  add('fragnet', 'ss', { inLagH: 2, steps: [['a', 4], ['b', 3, 'SS'], ['c', 2], ['d', 1, 'SS'], ['e', 5]] }, { predecessorFinish: 600 });
  add('fragnet', 'empty', { steps: [] }, { predecessorFinish: 0 });
  add('deliverables', 'book', dsvDeliverables());
  add('archiveSheet', 'name', 'DSV-Sch. 31-JAN');

  // ---- dsvDash (the log compacted: adjacent rows of one type and platform merged, so every sum stays exact)
  {
  const lg = dsvLog(), D0 = L.deriveLog(lg.rows, { end: lg.end }), C = [];
  for (const x of D0) {
    const l = C.at(-1);
    if (l && l.type === x.type && l.platform === x.platform && l.end === x.start) { l.end = x.end; l.dur += x.dur; } else C.push({ start: x.start, end: x.end, dur: x.dur, type: x.type, platform: x.platform });
  }
  const cot = Object.fromEntries(lg.lookup.map((x) => [x.type, x.category]));
  const near = C.filter((x) => x.end > DATA_DATE - 2880 && x.start < DATA_DATE + 1440);
  const reg = RG.register(spools, steps), rgl = J({ byLine: reg.byLine, total: reg.total });
  for (const k of ['prog14', 'prog10', 'nope']) add('weighted', k, steps.slice(0, 12), k);
  add('weighted', 'empty', [], 'prog14');
  add('weighted', 'nullw', [{ weight: null, p: 5 }, { weight: 2, p: null }, { weight: 2, p: 50 }], 'p');
  const TB = DB.stepTable(steps, SEALINES);
  add('stepTable', 'book', steps, SEALINES);
  add('stepTable', 'edges', [{ sealine: 'A', weight: 2, prog10: 0, prog14: 50, aStart: 0, aFinish: null, fStart: 10, start: 'kept', prev: 'x' },
    { sealine: 'A', weight: 0, prog10: null, prog14: 100, aStart: 100, aFinish: 1540 }, { weight: 1, prog14: 10, fFinish: 5 }], [{ id: 'A', name: 'a' }, { id: 'B' }, {}]);
  add('stepTable', 'noweight', [{ sealine: 'A', weight: 0, prog10: 0, prog14: 0 }], [{ id: 'A' }]);
  for (const [a, b] of [[DATA_DATE, D0[0].start], [tmin('2025-10-25 18:00'), D0[0].start], [0, 1439], [-1, 0], [null, 5], [undefined, 0]]) add('dprNo', String(a), a, b);
  const cur = CUTOFFS.at(-1), prev = CUTOFFS.at(-2);
  const kin = { table: J({ total: TB.total }), cutoff: cur, prevCutoff: prev, derived: C, catOf: cot, logEnd: lg.end };
  const K = DB.dashKpis({ ...kin, catOf: cat(cot) });
  add('dashKpis', 'book', kin);
  add('dashKpis', 'near', { ...kin, derived: near, prevCutoff: null });
  add('dashKpis', 'empty', { ...kin, derived: [] });
  add('dashKpis', 'unknown', { ...kin, derived: [{ start: 0, end: 60, type: 'X' }, { start: 60, end: 30, type: 'WOW' }], catOf: {} });
  const pin = { derived: near, catOf: cot, table: J(TB), punch: PUNCH, dataDate: DATA_DATE, dueBy: tmin('2026-02-22') };
  const P = DB.dprBlock({ ...pin, catOf: cat(cot) });
  add('dprBlock', 'book', pin);
  add('dprBlock', 'nodue', { ...pin, dueBy: undefined, dataDate: tmin('2026-02-18 06:00') });
  add('dprBlock', 'tie', { derived: [], catOf: {}, table: { blocks: [{ steps: [{ code: 'a', weight: 2, today: 5, cum: 50 }, { code: 'b', weight: 1, today: 10, cum: 60 },
    { code: 'c', weight: 5, today: 1, cum: 100 }, { code: 'd', weight: 1, today: 10, cum: 20, fStart: 0, fFinish: 10 }] }] }, punch: [], dataDate: 0 });
  add('dprText', 'book', J(P));
  add('dprText', 'empty', { past: { byCat: [], mover: null }, next: [], lookahead: [], concerns: { open: 0, dueBy: [null] } });
  add('dprText', 'mover', { past: { byCat: [['Operational', 61], ['Weather', 0]], mover: { code: 'S', prev: 0, cum: 12.5 } }, next: [{ sealine: 'SL-01', code: 'x' }], lookahead: [],
    concerns: { open: 2, dueBy: ['P-01', 'P-02'] } });
  const din = { table: J(TB), register: rgl, kpis: J(K), dpr: J(P), dataDate: DATA_DATE };
  const cells = DB.dashboardCells({ ...din, register: { ...rgl, byLine: new Map(rgl.byLine) }, dpr: dprIn(J(P)) });
  add('dashboardCells', 'book', din);
  add('dashboardCells', 'nosl4', { ...din, table: { blocks: [] } });
  const sheet = J(dsvDashSheet(steps));
  add('staleCheck', 'book', sheet, cells);
  add('staleCheck', 'tol', sheet, cells, { tolMin: 600 });
  add('staleCheck', 'kinds', [['A', { v: ' x ' }], ['B', { v: '12.04' }], ['C', { v: 0, f: '=now()' }], ['D', { v: '' }], ['E', null], ['F', { v: 100, f: 5 }], ['G', { v: 'b' }], ['G', { v: 3 }]],
    [{ ref: 'A', v: 'x', topic: 't', kind: 'text' }, { ref: 'B', v: 12, topic: 'n', kind: 'number' }, { ref: 'C', v: 0, topic: 't', kind: 'number' }, { ref: 'D', v: 1, topic: 't' },
      { ref: 'E', v: 1, topic: 't' }, { ref: 'F', v: 160, topic: 'd', kind: 'date' }, { ref: 'G', v: 3, topic: 'n', kind: 'number' }, { ref: 'H', topic: 'x' }, { ref: 'A', v: 'y', kind: 'text' }]);
  add('writePlan', 'book', sheet, cells);
  add('writePlan', 'keep', sheet, cells, { decisions: { dates: 'keep', today: 'use', span: 1 } });
  add('writePlan', 'kinds', [['A', { v: 'a' }], ['B', { v: 2, f: '=TODAY()' }]],
    [{ ref: 'A', v: 'b', topic: 't', kind: 'text' }, { ref: 'B', v: 2, topic: 'u', kind: 'number' }, { ref: 'C', v: 7, topic: 't' }, { ref: 'C', v: 8, topic: 't' }], { decisions: { u: 'keep' }, tolMin: 0 });
  const E = DB.periodEnds({ firstDay: D0[0].start, dataDate: DATA_DATE, finish: cur.finish });
  add('periodEnds', 'book', { firstDay: D0[0].start, dataDate: DATA_DATE, finish: cur.finish });
  add('periodEnds', 'early', { firstDay: tmin('2025-10-10 06:00'), dataDate: tmin('2025-12-31 00:00'), finish: tmin('2025-12-01') });
  add('periodEnds', 'stub', { firstDay: tmin('2025-12-17'), dataDate: tmin('2026-01-01 00:00'), finish: tmin('2026-01-01 00:00') });
  add('periodEnds', 'year50', { firstDay: tmin('0050-11-20'), dataDate: tmin('0051-01-10'), finish: tmin('0051-03-01') });
  const PL = DB.plannedCurve(steps, E);
  add('plannedCurve', 'book', steps, E);
  add('plannedCurve', 'nobase', steps.slice(0, 3).map(({ pStart, ...x }) => x), E);
  add('plannedCurve', 'empty', [], E);
  add('plannedCurve', 'null', null, E);
  add('plannedCurve', 'flat', [{ weight: 1, pStart: 10, pFinish: 10 }, { weight: 3, pStart: 0, pFinish: 40 }], [{ at: 5 }, { at: 10 }, { at: 30 }, {}]);
  const pts = [{ at: D0[0].start, pct: 0 }, ...CUTOFFS.slice(0, 10).map((c, k) => ({ at: c.dataDate, pct: SNAPSHOT_PCT[k] })), { at: PREV_DATE, pct: TB.total.prevPct }, { at: DATA_DATE, pct: TB.total.pct }];
  const AC = DB.actualCurve(pts, E, DATA_DATE);
  add('actualCurve', 'book', pts, E, DATA_DATE);
  add('actualCurve', 'shuffled', [...pts].reverse(), E, DATA_DATE);
  add('actualCurve', 'edges', [{ at: 100, pct: 50 }, { at: 50, pct: 10 }], [{ at: 0 }, { at: 50 }, { at: 75 }, { at: 200 }, { at: 400 }], 300);
  add('actualCurve', 'none', [], [{ at: 0 }], -1);
  add('actualCurve', 'empty', [], [{ at: 0 }], 10);
  const FC = DB.forecastCurve(steps, E, DATA_DATE);
  add('forecastCurve', 'book', steps, E, DATA_DATE);
  add('forecastCurve', 'finish', steps, [{ at: cur.finish }, { at: cur.finish - 60 }], DATA_DATE);
  add('forecastCurve', 'edges', [{ weight: 1, prog14: 40, fStart: null, fFinish: 100 }, { weight: 1, prog14: 100 }, { weight: 2, prog14: 0, fStart: 50 }], [{ at: 0 }, { at: 25 }, { at: 60 }, { at: 100 }], 0);
  const SC = DB.spoolCurve(reg.rows, E, DATA_DATE);
  add('spoolCurve', 'book', J(reg.rows.map(({ status, date }) => ({ status, date }))), E, DATA_DATE);
  add('spoolCurve', 'late', [{ status: 'installed', date: 1e9 }, { status: 'recovered', date: null }, { status: 'open' }], [{ at: 0 }, { at: 10 }], 5);
  add('spoolCurve', 'noends', [{ status: 'installed', date: 1 }], [], 5);
  add('logCharts', 'book', C, cot);
  add('logCharts', 'transit', near, cot, { transitType: 'Bell run' });
  add('logCharts', 'keys', [{ type: 'a', platform: 'PB 2', dur: 5 }, { type: 'a', platform: 'PB-2', dur: 1 }, { type: 'a', platform: 'P', dur: 2 }, { type: 'b', platform: 'Z9', dur: 3 },
    { type: 'a', platform: 7, dur: 1 }, { type: 'a', platform: 'PB-2' }, { type: 'a', platform: 'PB-2', dur: 4 }], { a: 'Operational', b: 'Operational' }, { transitType: 'b' });
  const si = { ends: E, planned: PL, actual: AC, forecast: FC, spools: SC, baseLabel: '05 Dec', dataLabel: '14 Feb' };
  const VS = DB.scurveSheet(si);
  add('scurveSheet', 'book', si);
  add('scurveSheet', 'nobase', { ...si, planned: null, baseLabel: '-' });
  add('scurveSheet', 'short', { ends: [{ label: 'a', kind: 'data' }, { kind: 'forecast' }], planned: [10, null], actual: [5, null], forecast: [], spools: { done: [1], forecast: 4, cum: [1, 5] } });
  add('scurveSheet', 'long', { ...si, ends: [...E, E[0]], planned: [...PL, 1], actual: [...AC, 1], forecast: [...FC, 1], spools: { ...SC, done: [...SC.done, 0], cum: [...SC.cum, 0] } });
  add('scurveWrite', 'old', ['DSV-Sch. 14-FEB', 'Dashboard', 'S-Curve'], VS);
  add('scurveWrite', 'new', ['Dashboard'], [[1]]);
  add('scurveWrite', 'typed', ['S-Curve', 'S-Curve (typed)'], VS);

  // ---- bookHealth (RS-XLG.17): the full book once for readTemplate; the rest on a slim copy (Logbook cut to 250 rows) and small books
  const book = J(dsvBook());
  add('readTemplate', 'book', book);
  const slim = J(book), slg = slim.sheets.find((s) => s.name === 'Logbook');
  slg.rows = [...slg.rows.slice(0, 253), ['Last Row', slg.rows[253][1]]];
  const moved = J(slim), lgm = moved.sheets.find((s) => s.name === 'Logbook');
  lgm.rows.unshift([], []); moved.sheets.find((s) => s.name === 'Pivot').rows.unshift([], [], []);
  lgm.rows.forEach((row) => row.forEach((x) => { if (x && x.f && /^=B\d+$/.test(x.f)) x.f = '=B' + (+x.f.slice(2) + 2); }));
  add('readTemplate', 'moved', moved);
  const nos = J(slim); nos.sheets.find((s) => s.name === 'Logbook').rows.pop();
  add('readTemplate', 'nosentinel', nos);
  const tiny = { sheets: [
    { name: 'DSV-Sch. 03-MAR', rows: [[], [null, 'No', 'Task', 'Progress', 'Actual start', 'Task', '', 7, 'No'],
      [null, { v: 1, f: '=ROW()-2' }, ' a ', '50', null, 'x'], [null, { v: 2, f: '=ROW()-3' }, { v: 'b' }, { v: '', f: '=X' }, 5], [null, { f: '=ROW()-2' }, 'c', true, { v: null }],
      [null, 4, 'd', 'x', { f: '=A1' }], [null, null, 'e', -0, []], [null, 6, 'f', ' 0x10 '], [null, 7, '']] },
    { name: 'DSV-Sch. 3 Mar', rows: [] }, { name: 'DSV-Sch. (01-Mar)', rows: [['Task', 'Progress']] }, { name: 'DSV-Sch.', rows: [] }, { name: 'DSV-Sch. 09-Apr', hidden: true, rows: [] },
    { name: 'Logbook', rows: [['Date', 'End', 'Start', 'Activity type', 'Platform'], [0, { f: '=B4' }, 60, 'Dive', 'A'], [0, { v: 1, f: '=B5' }, 120, '#n/a', 'A'],
      [0, { f: 5 }, 1500, '#N/A', 'B'], [0, {}, 1600, 'Dive', 'B'], [0, { f: '=B02' }, 1700, ' #N/A ', 'A'], ['x', 'Last Row', 3000], ['Last Row', 'ignored']],
      validations: [{ range: 'D2:D9', list: '=#ref!' }, { range: 'D2:D9', list: 'ok' }] },
    { name: 'Lists', rows: [[], [null, null, 'Category Drop Down List.'], [null, null, 'Dive', 'Operational'], [null, null, '#N/A'], [null, null, 7, null], [null, null, '']],
      cf: [{ range: 'A1', formula: '=$C$3>0' }, { range: 'A1', formula: '=ABCD2' }, { range: '#ref!', formula: '1' }, { range: 'A2', formula: '=$AB$99999999999999999999+B0' }],
      shapes: ['Shutdown (1 - 22 Mar 2026) a', 'Shutdown (01 - 03 MAR 2026)', 'Shutdown (123 - 3 Mar 2026)', 7, ' Shutdown (1 - 2 Mar 2026)'] },
    { name: 'Spools', rows: [[], [], [], ['S1', { v: 2 }, { f: '=1' }], [], [' ', 1], ['S2'], ['Total Tie-in Points = 2']] },
    { name: 'Punch List', rows: [['No'], [1, { v: 'a' }], [2, null], [null]] },
    { name: 'Dashboard', rows: [[0, 1, 2, 3, 4, 5, 6, 'SL-1'], null, [0, 1, 2, 3, 4, 5, 6, ' SL-22 '], [0, 1, 2, 3, 4, 5, 6, 'SL-x'], [0, 1, 2, 3, 4, 5, 6, 'SL-']] },
    { name: 'Final Deliverables', rows: [['x']] }, { name: 'Old', rows: [[null, '2024-25 CHARTER rates']], hidden: true }],
  names: [{ name: 'a', ref: '#ref!$A$1' }, { name: 'b', ref: 'Sheet1!$A$1' }, { ref: '#REF!' }],
  links: [{ target: 'a.xlsx', found: null }, { target: 'b.xlsx' }, { target: 'c.xlsx', found: true }],
  pivots: [{ sheet: 'Lists', name: 'P1', cacheRows: 4 }, { sheet: 'Lists', name: 'P2', cacheRows: 2 }], charts: [{ sheet: 'S', title: 'inspection Chart 9' }, { sheet: 'S', title: 'Other' }] };
  add('readTemplate', 'tiny', tiny);
  // XLG-24: the activity table of a named sheet (a bracketed cut-off, a sheet with no header, a hidden one, an unknown name, null = default)
  for (const [k, sheet] of [['bracket', 'DSV-Sch. (01-Mar)'], ['nohead', 'Lists'], ['hidden', 'DSV-Sch. 09-Apr'], ['unknown', 'Nope'], ['nullsheet', null]]) add('readTemplate', 'tiny-' + k, tiny, { sheet });
  const bare = { sheets: [{ name: 'Sheet1', rows: [] }], names: [], links: [], pivots: [{ cacheRows: 0 }], charts: [] };
  add('readTemplate', 'bare', bare);
  const RS = BH.readTemplate(slim), RT = BH.readTemplate(J(tiny)), RB = BH.readTemplate(J(bare));
  const stale = J({ findings: DB.staleCheck(new Map(sheet), cells).findings });
  const hopt = { dashStale: stale, mentions: SPOOL_MENTIONS, spools };
  add('bookHealth', 'slim', slim, RS, hopt);
  const unk = J(tiny); unk.links = [...unk.links.map((l) => ({ ...l, found: null })), { target: 'd.xlsx', found: false }];
  add('bookHealth', 'dead', unk, RT, { mentions: SPOOL_MENTIONS, spools });
  add('bookHealth', 'unchecked', { ...unk, links: unk.links.slice(0, 3) }, RT, { mentions: [], spools: [] });
  add('bookHealth', 'tiny', tiny, RT, { dashStale: { findings: [{ topic: 'today' }, { topic: 'dates', cells: [{ ref: 'M4' }, {}] }] }, mentions: SPOOL_MENTIONS.slice(0, 3), spools });
  add('bookHealth', 'tinynostale', tiny, RT);
  add('bookHealth', 'bare', bare, RB, { dashStale: { findings: [] } });
  const FS = BH.bookHealth(slim, RS, hopt), FT = BH.bookHealth(J(tiny), RT, { dashStale: { findings: [{ topic: 'dates', cells: [{ ref: 'M4' }] }] } });
  for (const [label, sel] of [['all', FS.map((f) => f.id)], ['names', ['names']], ['open', ['days', 'pivots', 'leftovers']], ['none', []]]) add('fixOps', label, FS, sel, { types: RS.types });
  add('fixOps', 'tiny', FT, FT.map((f) => f.id), { types: RT.types });
  add('decide', 'ok', FS, { days: { ignore: 'log split across two files on 17 Jan' }, names: { fixed: true }, nope: { ignore: '' } });
  add('decide', 'blank', FS, { days: { ignore: ' ' } });
  add('decide', 'empty', FT, { links: { ignore: '' } });
  add('reportSheet', 'slim', FS, { days: { ignore: 'log split' }, names: { fixed: true }, cf: { ignore: null }, links: 0 });
  add('reportSheet', 'nodec', FS);
  add('reportSheet', 'cut', FT, {}, { maxCells: 1 });
  add('reportSheet', 'zero', FT, { rownums: { fixed: false } }, { maxCells: 0 });
  add('reportSheet', 'neg', FT, {}, { maxCells: -1 });
  add('reportSheet', 'default', FT, {}, {});
  }
  return out;
}

export function xlgDsvGolden() {
  return { source: 'app/src/analysis/xlg/dsv*.js', seed: 2026, cases: cases() };
}
