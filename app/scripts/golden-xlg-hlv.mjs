// RS-XLG.21 golden cases of the HLV book cores (analysis/xlg/fieldTime.js, fieldIssue.js, hlvGantt.js, hlvLifts.js, hlvHookup.js,
// hlvSimops.js, hlvDash.js) for engine-rs/golden/xlg-hlv.json (gen-engine-golden.mjs): { label, fn, args, output } per call, a refusal
// as { error }. The synthetic HLV Aurora book of hlvSample.js (the calls of test-xlg-hlv.mjs), edges, every refusal and seeded
// synthetic calls (seed 9091). Synthetic names only.
import * as FT from '../src/analysis/xlg/fieldTime.js';
import * as FI from '../src/analysis/xlg/fieldIssue.js';
import * as HG from '../src/analysis/xlg/hlvGantt.js';
import * as HL from '../src/analysis/xlg/hlvLifts.js';
import * as HH from '../src/analysis/xlg/hlvHookup.js';
import * as HS from '../src/analysis/xlg/hlvSimops.js';
import * as HD from '../src/analysis/xlg/hlvDash.js';
import * as S from '../src/analysis/xlg/hlvSample.js';

const FNS = { ...FT, ...FI, ...HG, ...HL, ...HH, ...HS, ...HD };
function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const rt = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

export function xlgHlvGolden() {
  const cases = [];
  const c = (label, fn, ...args) => {
    if (args.some(a => a === undefined)) throw new Error(`golden-xlg-hlv: ${label} has an undefined argument`);
    const a = rt(args);
    let output;
    try { output = rt(FNS[fn](...a)); } catch (e) { output = { error: e.message }; }
    cases.push({ label, fn, args: a, output: output === undefined ? null : output });
  };
  const m = FT.toMin, day = (s) => FT.toMin(s) / FT.DAY;

  // fieldTime
  for (const s of ['2026-02-01', '2026-02-01 06:00', '2026-02-01T23:59', '0099-03-01', '0000-01-01 00:00', '1969-12-31 23:59', '2024-02-29', '2023-02-29', '2026-13-01', '2026-00-10', '2026-04-31', '2026-02-01 24:00', '2026-02-01 06:60', '2026-2-01', '26-02-01', ' 2026-02-01', 'x', '', '2026-02-01 6:00', '9999-12-31 23:59'])
    c(`toMin ${s}`, 'toMin', s);
  c('toMin number', 'toMin', 20260201); c('toMin null', 'toMin', null);
  for (const x of [0, -1, 1440, 29502720, 29502721.5, -2000000, 1e9, 1e12]) { c(`isoOf ${x}`, 'isoOf', x); c(`fmtDay ${x}`, 'fmtDay', x); c(`fmt ${x}`, 'fmt', x); }
  for (const x of [0, 1, 6, 7, -1, -8, 20485, 3.5]) c(`weekday ${x}`, 'weekday', x);
  for (const [x, dp] of [[1.005, 2], [2.5, undefined], [-2.5, undefined], [-0.5, 0], [1234.5678, 1], [0.1 + 0.2, 3], [1e21, 2], [-1.25, 1], [98.44999, 1], [7, 22]])
    if (dp === undefined) c(`round ${x}`, 'round', x); else c(`round ${x} ${dp}`, 'round', x, dp);
  for (const [x, dp] of [[1.005, 2], [0, 1], [-0.05, 1], [12.345, 0], [98.4, 3], [-1e-7, 2], [123456789.123, 4], [2.5, 0], [-2.5, 0], [5e-324, 20], [1e20, 2]]) c(`fixed ${x} ${dp}`, 'fixed', x, dp);

  // fieldIssue
  for (const x of [S.CUTOFF, m('2026-02-01 00:00'), m('2026-02-01 00:01'), 0, 1]) { c(`issueDay ${x}`, 'issueDay', x); c(`sheetName ${x}`, 'sheetName', 'Aurora', x); }
  c('fileName sample', 'fileName', { project: 'P1', type: 'HLV', vessel: 'Aurora', kind: '2WLA', cutoff: S.CUTOFF, rev: 0 });
  c('fileName default rev', 'fileName', { project: 'P1', type: 'HLV', vessel: 'Aurora', kind: '2WLA', cutoff: m('2026-01-01 00:00') });
  c('fileName rev 3', 'fileName', { project: 'P9', type: 'PLV', vessel: 'Kite', kind: 'DPR', cutoff: m('2031-12-31 06:00'), rev: 3 });
  for (const n of ['P1-HLV_Aurora_2WLA_260201_R0.xlsx', 'P1-HLV_Aurora_2WLA_260229_R0.xlsx', 'P1-HLV_Aurora_2WLA_240229_R12.xlsx', 'P1-HLV_Aurora_2WLA_261301_R0.xlsx', 'Aurora book.xlsx', 'P1-HLV_Aurora_2WLA_260201_R.xlsx', 'P1-HLV_Au-rora_2WLA_260201_R0.xlsx', ''])
    c(`parseFileName ${n}`, 'parseFileName', n);
  c('parseFileName null', 'parseFileName', null);
  for (const s of ['Aurora-Sch. 01-FEB', '  Aurora-Sch.05-jan ', 'Aurora-Sch. 01-Feb', 'A-B-Sch. 31-DEC', 'Aurora-Sch. 1-FEB', 'Aurora Sch. 01-FEB', 'Aurora-Sch. 01-XYZ', '']) c(`parseSheetName ${s}`, 'parseSheetName', s);
  const iss = S.issues();
  iss.forEach((x, i) => c(`checkIssue sample ${i}`, 'checkIssue', { name: x.name, sheet: x.sheet, cutoffCell: x.cutoffCell }));
  c('checkIssue data date', 'checkIssue', { name: 'P1-HLV_Aurora_2WLA_260201_R0.xlsx', sheet: 'Aurora-Sch. 01-FEB', cutoffCell: S.CUTOFF, dataDate: S.CUTOFF });
  c('checkIssue all wrong', 'checkIssue', { name: 'P1-HLV_Aurora_2WLA_260201_R0.xlsx', sheet: 'Aurora-Sch. 02-FEB', cutoffCell: m('2026-02-03 06:00'), dataDate: m('2026-01-01 06:00') });
  c('checkIssue bad sheet', 'checkIssue', { name: 'P1-HLV_Aurora_2WLA_260201_R0.xlsx', sheet: 'Aurora' });
  c('checkIssue bad name', 'checkIssue', { name: 'Aurora book.xlsx' });
  for (const v of [{ b: 1, a: [1, 'x'] }, { a: [1, 'x'], b: 1 }, null, 0, -0, 1.5, 1e21, 'naïve 楼梯', [], {}, [null, true, { z: { y: 2.25 } }], iss[0].content]) { c('canon', 'canon', v); c('contentHash', 'contentHash', v); }
  c('changeLog sample', 'changeLog', iss.map(x => ({ name: x.name, content: x.content })));
  c('changeLog empty', 'changeLog', []);
  c('diffIssues sample', 'diffIssues', iss[4].content, iss[5].content);
  c('diffIssues empty', 'diffIssues', {}, { acts: [{ id: 'A', finish: 1, actual: true }], items: [{ no: 1 }, { no: 1 }] });
  const last = iss[7];
  c('reissue same', 'reissue', { prevName: last.name, prev: last.content, next: last.content, reason: 'typo' });
  c('reissue no reason', 'reissue', { prevName: last.name, prev: last.content, next: { ...last.content, items: [] }, reason: '  ' });
  c('reissue change', 'reissue', { prevName: last.name, prev: last.content, next: { ...last.content, items: [...last.content.items, { no: 29 }] }, reason: ' item 29 added ' });
  c('reissue bad name', 'reissue', { prevName: 'book.xlsx', prev: {}, next: {}, reason: 'x' });

  // hlvGantt
  c('alignCutoff filled', 'alignCutoff', { dataEnd: m('2026-02-01 00:00'), logbook: [{ start: m('2026-02-01 00:00'), end: m('2026-02-01 06:00') }] });
  c('alignCutoff flagged', 'alignCutoff', { dataEnd: m('2026-02-01 00:00'), logbook: [{ start: m('2026-02-01 00:00'), end: m('2026-02-01 02:30') }] });
  c('alignCutoff none', 'alignCutoff', { dataEnd: m('2026-02-01 06:00') });
  S.LEGACY_FILES.forEach(x => c(`alignCutoff ${x.name}`, 'alignCutoff', { dataEnd: x.dataEnd, logbook: S.NIGHT_LOG }));
  c('alignCutoff overlaps', 'alignCutoff', { dataEnd: 100, dayStart: 0, logbook: [{ start: 50, end: 400 }, { start: 300, end: 900 }, { start: 1500, end: 1600 }, { start: 200, end: 250 }] });
  c('alignCutoff refuse', 'alignCutoff', { dataEnd: 1.5 });
  c('alignCutoff refuse logbook', 'alignCutoff', { dataEnd: 0, logbook: [{ start: 0, end: 'x' }] });
  const from = m('2026-01-30 06:00'), to = m('2026-02-06 06:00'), hol = day('2026-02-02');
  c('timescale 24/7', 'timescale', { from, to, colMin: 360, cal: { ...HG.CAL_247, holidays: [hol] } });
  c('timescale 5-day', 'timescale', { from, to, colMin: 360, cal: { name: '5-day', week: [1, 1, 1, 1, 1, 0, 0], holidays: [hol], continuous: false } });
  c('timescale default', 'timescale', { from, to: from + 2 * FT.DAY });
  c('timescale 1 h midnight', 'timescale', { from: m('2026-01-31 00:00'), to: m('2026-02-01 12:00'), colMin: 60, dayStart: 0 });
  for (const [l, a] of [['edge', { from: from + 60, to, colMin: 360 }], ['colMin', { from, to, colMin: 7 }], ['zero', { from, to, colMin: 0 }], ['window', { from, to: from }], ['long', { from, to: from + 2001 * 360 }], ['whole', { from: 0.5, to }]])
    c(`timescale refuse ${l}`, 'timescale', a);
  for (const v of ['=6/24', '6/24', ' = 1.25 / 24 ', 0.25, 1 / 3, 'six', null, '', '=6/12', Infinity, true]) c(`hoursOf ${v}`, 'hoursOf', v);
  const legacy = S.legacyRows();
  c('pairLegacyRows sample', 'pairLegacyRows', legacy);
  c('pairLegacyRows refuse', 'pairLegacyRows', { rows: [] });
  c('pairLegacyRows merges', 'pairLegacyRows', [
    { row: 3, id: 'A', text: 'A one', kind: 'Plan', start: 0, finish: 60, dur: '=1/24' },
    { row: 1, id: 'A', text: 'A one', kind: 'Plan', start: 120, finish: null, dur: 0.5 },
    { row: 4, id: ' ', text: 'twin', kind: 'Plan', start: 10, finish: 20, dur: 'x', pred: '=Q3+$Q$1+Q99' },
    { row: 5, id: '', text: 'Twin ', kind: 'Plan', start: 30, finish: 40, pred: '=Q4' },
    { row: 6, text: ' TWIN', kind: 'Actual', start: 31, finish: 41 },
    { row: 2, text: 'twin', kind: 'Forecast', start: 5, finish: 6 },
    { row: 7, id: 'Z', text: 'new', kind: 'Forecast', start: 50, finish: 60, pred: 'Q5 Q5 Q7' },
    { row: 8, id: 'L', text: 'log', kind: 'Actual', start: 1 },
    { row: 9, text: '  note  ', kind: 'Remark' }, { row: 10, text: '   ' },
  ]);
  const imp = HG.pairLegacyRows(legacy), acts = imp.activities;
  const p110 = { dpr: 'DPR-110', from: m('2026-01-30 06:00'), to: m('2026-01-31 06:00'), closedAt: m('2026-01-31 07:12') };
  c('closePeriod DPR-111', 'closePeriod', { periods: [p110], dpr: 'DPR-111', from: m('2026-01-31 06:00'), to: S.CUTOFF, at: m('2026-02-01 07:40'), acts });
  c('closePeriod first', 'closePeriod', { dpr: 'DPR-1', from: 0, to: 1440, at: 1500 });
  c('closePeriod twice', 'closePeriod', { periods: [p110], dpr: 'DPR-110', from: m('2026-01-31 06:00'), to: S.CUTOFF, at: 0 });
  c('closePeriod order', 'closePeriod', { periods: [p110], dpr: 'DPR-113', from: m('2026-02-02 06:00'), to: m('2026-02-03 06:00'), at: 0 });
  c('closePeriod empty', 'closePeriod', { dpr: 'X', from: 10, to: 10, at: 0 });
  c('closePeriod whole', 'closePeriod', { dpr: 'X', from: 10, to: 20 });
  const dsv = acts.find(a => a.id === 'P5-INT-DSV'), succ = { id: 'X-1', text: 'after', base: { start: dsv.actual.finish, finish: dsv.actual.finish + 360 }, actual: null, forecast: null, preds: ['P5-INT-DSV'] };
  c('moveWithLock locked', 'moveWithLock', { acts: [dsv, succ], closedUntil: S.CUTOFF, id: 'P5-INT-DSV', delta: 600 });
  const open = { id: 'O-1', base: { start: m('2026-01-29 06:00'), finish: m('2026-01-30 06:00') }, preds: [] };
  const closed = { id: 'C-1', base: { start: m('2026-01-30 06:00'), finish: m('2026-01-31 06:00') }, actual: { start: m('2026-01-30 06:00'), finish: m('2026-01-31 06:00') }, preds: ['O-1'] };
  const free = { id: 'F-1', base: { start: m('2026-01-30 06:00'), finish: m('2026-01-30 12:00') }, preds: ['O-1'] };
  const started = { id: 'S-1', base: { start: m('2026-01-31 00:00'), finish: m('2026-02-02 00:00') }, actual: { start: m('2026-01-31 00:00') }, preds: ['F-1', 'O-1'] };
  c('moveWithLock push', 'moveWithLock', { acts: [open, closed, free, started], closedUntil: S.CUTOFF, id: 'O-1', delta: 2880 });
  c('moveWithLock back', 'moveWithLock', { acts: [open, closed, free], closedUntil: S.CUTOFF, id: 'O-1', delta: -720 });
  c('moveWithLock missing', 'moveWithLock', { acts: [open], closedUntil: 0, id: 'Q', delta: 0 });
  c('moveWithLock whole', 'moveWithLock', { acts: [open], closedUntil: 0, id: 'O-1', delta: 0.5 });
  c('moveWithLock all', 'moveWithLock', { acts: acts.slice(260), closedUntil: S.CUTOFF, id: 'P5-HUC-STR', delta: 360 });
  for (const s of ['Stairways and gratings 楼梯与格栅', 'Campaign close-out', '  楼梯 ', 'ROV ROV 调查 x', '', null, 'Ä 𝄞 ok']) {
    c(`splitText ${s}`, 'splitText', s);
    for (const md of ['en', 'local', 'both']) c(`textOf ${s} ${md}`, 'textOf', { text: s }, md);
  }
  c('textOf default', 'textOf', { text: 'A 楼' });
  for (const [nm, kn] of [[1620, 9], [0, 1], [100, 0], [-1, 5], [312, 6.5], ['50', '4']]) c(`transitHours ${nm} ${kn}`, 'transitHours', nm, kn);
  for (const [a, v] of [[{ party: 'DSV Petrel' }, 'HLV Aurora'], [{}, 'HLV Aurora'], [{ party: 'HLV Aurora' }, 'HLV Aurora'], [{ party: '' }, 'x']]) c('isInterface', 'isInterface', a, v);
  c('printPlan sample', 'printPlan', { acts, windowFrom: m('2026-01-30 06:00'), days: 16 });
  c('printPlan options', 'printPlan', { acts: acts.slice(250), windowFrom: m('2026-02-01 06:00'), days: 3, colMin: 720, rowsPerPage: 7, headerRows: 2, paper: 'A4' });
  c('printPlan none', 'printPlan', { acts: [], windowFrom: 0 });
  c('printPlan refuse days', 'printPlan', { acts: [], windowFrom: 0, days: 0 });
  c('printPlan refuse rows', 'printPlan', { acts: [], windowFrom: 0, rowsPerPage: 0 });

  // hlvLifts
  const lifts = S.lifts(), bars = S.liftBars();
  lifts.forEach(l => c(`liftRow ${l.id}`, 'liftRow', l));
  c('liftRow daf 1.25', 'liftRow', { ...lifts.find(l => l.id === 'TS-T05'), daf: 1.25 });
  for (const [k, v] of [['dry', -1], ['rig', 'x'], ['daf', 0.9], ['cont', null], ['cap', 0], ['cap', -5], ['dry', Infinity]]) c(`liftRow refuse ${k} ${v}`, 'liftRow', { dry: 1, rig: 0, daf: 1, cont: 0, cap: 10, [k]: v });
  c('liftRegister sample', 'liftRegister', { lifts, bars });
  c('liftRegister moved', 'liftRegister', { lifts, bars: { ...bars, 'P5-TS-LIFT': { actualFinish: m('2026-01-29 18:00') } } });
  c('liftRegister no bars', 'liftRegister', { lifts });
  c('liftRegister refuse', 'liftRegister', { lifts: [{ id: 'x', dry: 1, rig: 0, daf: 1, cont: 0, cap: 0 }] });
  const piles = S.piles(), p6 = piles.find(p => p.platform === 'PB-05' && p.pile === 'P6');
  c('closePile signed', 'closePile', p6); c('closePile unsigned', 'closePile', { ...p6, signOff: null }); c('closePile blank', 'closePile', { ...p6, signOff: '  ' }); c('closePile ok', 'closePile', piles[0]);
  c('pileSteps PB-05', 'pileSteps', piles.filter(p => p.platform === 'PB-05'));
  c('pileSteps template', 'pileSteps', piles.slice(4, 7), ['Stab', 'Re-strike', 'Grout']);
  c('liftKpis sample', 'liftKpis', { lifts, bars, piles, from: m('2026-01-31 06:00'), to: S.CUTOFF, ops: [{ op: 'Lift', plan: 10, actual: 12.34 }, { op: 'Pile', plan: 8 }] });
  c('liftKpis bare', 'liftKpis', { lifts: [], from: 0, to: 1 });

  // hlvHookup
  const rwIn = S.remainingWorks(), rw = HH.importRemainingWorks(rwIn);
  const p5 = { id: 'PB-05', rev: 'Rev.1', items: rw.items, coats: rw.coats, links: rw.links }, CUT = day('2026-02-01');
  c('importRemainingWorks sample', 'importRemainingWorks', rwIn);
  c('importRemainingWorks empty', 'importRemainingWorks', {});
  c('importRemainingWorks chain', 'importRemainingWorks', { rows: [
    { row: 5, no: 1, cells: { C: { v: 10, checked: true }, D: { f: '=C5 + 2' }, E: { f: '=D5+1' }, F: { f: '= E5 - 3 ' }, G: { f: '=H9' }, H: { v: null, f: 'text' } } },
    { row: 6, no: 2, text: 't', cells: { C: { f: '=F5' }, D: { v: 4, f: '=C6+ 1', red: true }, E: { v: 0 } } },
    { row: 7, no: 3, cells: null }, { row: 8, no: 4 },
  ], coatRows: [{ row: 9, no: 'C1', bar: 'PNT', cells: { C: { v: 3, checked: true }, D: { f: '=C9-1' }, G: { v: 9, red: 1 }, H: { v: 1 } } }] });
  c('counts sample', 'counts', p5);
  c('counts empty', 'counts', { items: [] });
  c('rollup sample', 'rollup', p5, { paintBar: 'P5-HUC-PNT', summary: 'P5-HUC' });
  c('rollup no summary', 'rollup', p5, { paintBar: 'P5-HUC-PNT' });
  for (const [no, key] of [[12, 'V'], ['12', 'V'], [1, 'C'], [1, 'F'], [99, 'F'], ['C4', 'C2'], ['C4', 'BP'], ['C1', 'TOP'], ['C1', 'WASH'], ['C5', 'TU']]) c(`tick ${no}.${key}`, 'tick', p5, { no, key }, CUT);
  c('tick no cut-off', 'tick', p5, { no: 12, key: 'V' });
  c('tick frozen', 'tick', { ...p5, frozen: true, rev: 'Rev.0' }, { no: 12, key: 'V' }, CUT);
  for (const cut of [CUT, CUT - 3, CUT + 2, CUT + 30]) {
    c(`delays ${cut}`, 'delays', p5, cut);
    c(`stepPlan ${cut}`, 'stepPlan', p5, cut);
  }
  c('stepPlan 2 days', 'stepPlan', p5, CUT, 2);
  c('stepPlan null days', 'stepPlan', p5, CUT, null);

  // hlvSimops
  const mx = S.matrix(), sh = S.shifts();
  c('shiftHours sample', 'shiftHours', { matrix: mx, shifts: sh });
  c('shiftHours moved', 'shiftHours', { matrix: HS.moveCut(mx, 'A1', 0, 'S2'), shifts: sh });
  c('shiftHours 4 per dive', 'shiftHours', { matrix: mx, shifts: sh, cutsPerDive: 4 });
  c('shiftHours refuse cuts', 'shiftHours', { matrix: mx, shifts: sh, cutsPerDive: 0 });
  c('shiftHours refuse shift', 'shiftHours', { matrix: HS.moveCut(mx, 'B1', 3, 'S9'), shifts: sh });
  c('moveCut', 'moveCut', mx, 'A1', 0, 'S2'); c('moveCut none', 'moveCut', mx, 'Z9', 0, 'S2'); c('moveCut depth text', 'moveCut', mx, 'B2', '1', 'S3');
  c('checkMain sample', 'checkMain', { tasks: S.tasks(), shifts: sh });
  c('checkMain no room', 'checkMain', { tasks: [{ id: 'T', cls: 'Main', start: sh[3].start + 60, h: 30 }], shifts: sh });
  c('checkMain none', 'checkMain', { tasks: [], shifts: sh });
  S.barges().forEach(b => c(`releaseBarge ${b.id}`, 'releaseBarge', b));
  c('releaseBarge one point', 'releaseBarge', { id: 'X', sfTotal: 3, sfCut: 2 });
  c('transit sample', 'transit', { nm: 312, kn: 6.5, depart: m('2026-02-03 18:00') });
  c('transit refuse', 'transit', { nm: -1, kn: 5, depart: 0 }); c('transit refuse kn', 'transit', { nm: 1, kn: 0, depart: 0 });
  c('bargeScenario sample', 'bargeScenario', { barges: S.barges(), campaignEnd: S.CAMPAIGN_END });
  c('bargeScenario ties', 'bargeScenario', { barges: [{ id: 'CB-b', kind: 'cargo', lastUse: 5 }, { id: 'CB-a', kind: 'cargo', lastUse: 5 }, { id: 'CB-A', kind: 'cargo', lastUse: 5 }, { id: 'x', kind: 'cargo', lastUse: 50 }], campaignEnd: 20 });
  c('bargeScenario none', 'bargeScenario', { barges: [{ id: 'D', kind: 'dumb', lastUse: 1 }], campaignEnd: 20 });
  c('vesselPool sample', 'vesselPool', S.bookings());
  c('vesselPool many', 'vesselPool', [{ vessel: 'V', project: 'a', start: 0, end: 10 }, { vessel: 'W', project: 'a', start: 0, end: 10 }, { vessel: 'V', project: 'b', start: 5, end: 8 }, { vessel: 'V', project: 'c', start: 7, end: 30 }, { vessel: 'V', project: 'a', start: 9, end: 12 }, { vessel: 'V', project: 'b', start: 30, end: 40 }]);
  c('fuelPlan sample', 'fuelPlan', S.fuel());
  c('fuelPlan no bunker', 'fuelPlan', { ...S.fuel(), rob: 2000, minFrac: 0.1 });
  c('fuelPlan below floor', 'fuelPlan', { ...S.fuel(), rob: 300 });
  c('fuelPlan refuse', 'fuelPlan', { ...S.fuel(), capacity: 0 }); c('fuelPlan refuse rob', 'fuelPlan', { ...S.fuel(), rob: -1 });
  c('fuelPlan refuse rate', 'fuelPlan', { ...S.fuel(), legs: [{ mode: 'jacked', start: 0, hours: 1 }] });

  // hlvDash
  const vt = HD.vesselTime({ rows: S.timeRows(), cutoff: S.CUTOFF });
  c('vesselTime sample', 'vesselTime', { rows: S.timeRows(), cutoff: S.CUTOFF });
  c('vesselTime empty', 'vesselTime', { rows: [], cutoff: 0 });
  c('vesselTime refuse', 'vesselTime', { rows: [{ cls: 'Lunch', start: 0, end: 1 }], cutoff: 10 });
  const hu = HH.rollup(p5, { paintBar: 'P5-HUC-PNT', summary: 'P5-HUC' }).summary;
  const cur = { id: 'PB-05', weight: 0.25, actual: S.PB05_ACTUAL, plan: S.PB05_PLAN, hookup: hu };
  const plats = ['PB-02', 'PB-03', 'PB-04'].map(id => ({ id, weight: 0.25, complete: true }));
  c('wbsRows sample', 'wbsRows', { platforms: plats, current: cur });
  c('wbsRows no hookup', 'wbsRows', { platforms: plats, current: { ...cur, hookup: null, actual: { Lift: 0.5, Piling: '1' } } });
  c('wbsRows empty hookup', 'wbsRows', { current: { ...cur, hookup: { done: 0, total: 0 } } });
  c('wbsRows platforms only', 'wbsRows', { platforms: [{ id: 'A', weight: 1, complete: false }] });
  const wrows = HD.wbsRows({ platforms: plats, current: cur });
  c('weightedProgress sample', 'weightedProgress', wrows);
  c('weightedProgress tick', 'weightedProgress', HD.wbsRows({ platforms: plats, current: { ...cur, hookup: HH.counts(HH.tick(p5, { no: 12, key: 'V' }, CUT).platform) } }));
  c('weightedProgress no plan', 'weightedProgress', [{ id: 'a', weight: 0.4, progress: 0.5, plan: 0 }, { id: 'b', weight: 0.6, progress: 0, plan: 0 }]);
  c('weightedProgress refuse', 'weightedProgress', [{ id: 'a', weight: 0.6, progress: 1, plan: 1 }]);
  c('weightedProgress refuse empty', 'weightedProgress', []);
  const w = HD.weightedProgress(wrows), lk = HL.liftKpis({ lifts, bars, piles, from: m('2026-01-31 06:00'), to: S.CUTOFF });
  c('hlvTiles sample', 'hlvTiles', { wbs: w, hookup: { ...hu, late: 4, platform: 'PB-05' }, lifts: lk, piles: { platforms: 4, platformsDone: 4, driven: 32, total: 32 }, time: vt, finish: S.FINISH, punch: S.PUNCH });
  c('hlvTiles negative finish', 'hlvTiles', { wbs: { ...w, spi: null }, hookup: hu, lifts: lk, piles: {}, time: vt, finish: { varDays: -2 }, punch: {} });

  // seeded synthetic calls
  const r = rng(9091), int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1)), pick = (a) => a[int(0, a.length - 1)];
  for (let s = 0; s < 40; s++) {
    const t = int(-50000, 40000000);
    c(`fuzz ${s} isoOf`, 'fmt', t);
    c(`fuzz ${s} round`, 'round', (r() - 0.5) * 10 ** int(0, 6), int(0, 4));
    c(`fuzz ${s} fixed`, 'fixed', (r() - 0.5) * 10 ** int(0, 6), int(0, 4));
    c(`fuzz ${s} toMin`, 'toMin', FT.isoOf(int(0, 60000000)));
    const f0 = 360 + int(0, 3000) * 1440;
    c(`fuzz ${s} timescale`, 'timescale', { from: f0, to: f0 + int(1, 40) * 360, colMin: pick([60, 120, 360, 720, 1440]), cal: { week: Array.from({ length: 7 }, () => int(0, 1)), holidays: [Math.floor(f0 / 1440) + int(0, 5)], continuous: r() < 0.3 } });
    const nl = int(1, 6), ls = Array.from({ length: nl }, (_, i) => ({ id: 'L' + i, dry: Math.round(r() * 20000) / 10, rig: int(0, 80), daf: pick([1, 1.1, 1.15, 1.3]), cont: pick([0, 0.03, 0.05]), cap: int(50, 3000), coa: pick(['P-1', 'none', '', 'memo']), status: pick(['Ready', 'Set', 'Closed', 'Planned']), bar: 'B' + int(0, 4), signOff: r() < 0.5 ? 'ENG-' + int(1, 9) : null }));
    const bs = Object.fromEntries(Array.from({ length: 5 }, (_, i) => ['B' + i, r() < 0.6 ? { actualFinish: int(0, 100) } : {}]));
    c(`fuzz ${s} liftKpis`, 'liftKpis', { lifts: ls, bars: bs, piles: Array.from({ length: int(0, 5) }, () => ({ pen: int(-1, 3), hours: r() < 0.8 ? Math.round(r() * 200) / 10 : null })), from: int(0, 40), to: int(40, 100) });
    const items = Array.from({ length: int(1, 6) }, (_, i) => ({ no: i + 1, bar: 'B' + int(0, 2), steps: Object.fromEntries(HH.STEPS.filter(() => r() < 0.6).map(k => [k, { target: int(0, 12), done: r() < 0.4 ? int(0, 12) : null }])) }));
    const coats = Array.from({ length: int(0, 3) }, (_, i) => ({ no: 'C' + (i + 1), coats: Object.fromEntries(HH.COATS.filter(() => r() < 0.6).map(k => [k, { target: int(0, 12), done: r() < 0.4 ? int(0, 12) : null }])) }));
    const links = Array.from({ length: int(0, 3) }, () => ({ from: `${int(1, 3)}.${pick(HH.STEPS)}`, to: `C1.${pick(HH.COATS)}` }));
    const pl = { id: 'PF-' + s, rev: 'R0', items, coats, links }, cut = int(2, 10);
    c(`fuzz ${s} delays`, 'delays', pl, cut);
    c(`fuzz ${s} stepPlan`, 'stepPlan', pl, cut, int(1, 8));
    c(`fuzz ${s} rollup`, 'rollup', pl, { paintBar: 'PNT', summary: 'SUM' });
    const tr = pick([...items.map(i => i.no), ...coats.map(x => x.no)]);
    c(`fuzz ${s} tick`, 'tick', pl, { no: tr, key: pick(typeof tr === 'string' ? HH.COATS : HH.STEPS) }, cut);
    const shs = Array.from({ length: int(1, 4) }, (_, i) => ({ id: 'S' + (i + 1), start: i * 720 + int(0, 2) * 60, aH: int(3, 8), bH: int(2, 6), lars: 1.5, bottom: pick([2, 4, 5.5]), recover: 1.5 }));
    const mxs = { legs: Array.from({ length: int(1, 4) }, (_, i) => ({ leg: 'L' + i, cells: Array.from({ length: int(1, 10) }, () => pick(shs).id) })) };
    c(`fuzz ${s} shiftHours`, 'shiftHours', { matrix: mxs, shifts: shs, cutsPerDive: int(1, 12) });
    c(`fuzz ${s} checkMain`, 'checkMain', { tasks: Array.from({ length: int(1, 5) }, (_, i) => ({ id: 'T' + i, cls: pick(['Main', 'Meanwhile']), start: int(0, 3000), h: pick([1, 2.5, 6, 12]) })), shifts: shs });
    c(`fuzz ${s} fuelPlan`, 'fuelPlan', { capacity: int(500, 3000), rob: int(100, 3000), rates: { transit: int(10, 50), dp: int(5, 30), anchored: int(0, 10) }, legs: Array.from({ length: int(1, 5) }, (_, i) => ({ mode: pick(['transit', 'dp', 'anchored']), start: i * 5000, hours: int(1, 200) })), minFrac: pick([0.1, 0.2, 0.25]) });
    c(`fuzz ${s} vesselPool`, 'vesselPool', Array.from({ length: int(1, 6) }, () => { const a = int(0, 50); return { vessel: pick(['V', 'W']), project: pick(['a', 'b', 'c']), start: a, end: a + int(1, 30) }; }));
    c(`fuzz ${s} bargeScenario`, 'bargeScenario', { barges: Array.from({ length: int(1, 5) }, (_, i) => ({ id: pick(['CB-', 'cb-', 'Cb ']) + int(1, 3), kind: pick(['cargo', 'cargo', 'dumb']), lastUse: r() < 0.8 ? int(0, 9) : null })), campaignEnd: int(3, 12) * 1440 });
    const ws = [int(1, 500), int(1, 500), int(1, 500)], tw = ws[0] + ws[1] + ws[2];
    c(`fuzz ${s} weightedProgress`, 'weightedProgress', ws.map((x, i) => ({ id: 'w' + i, weight: x / tw, progress: Math.round(r() * 100) / 100, plan: Math.round(r() * 100) / 100 })));
    c(`fuzz ${s} vesselTime`, 'vesselTime', { rows: Array.from({ length: int(1, 8) }, () => { const a = int(0, 5000); return { cls: pick(HD.TIME_CLASSES), start: a, end: a + int(0, 900) }; }), cutoff: int(1000, 6000) });
    c(`fuzz ${s} alignCutoff`, 'alignCutoff', { dataEnd: int(0, 10000), dayStart: pick([0, 360]), logbook: Array.from({ length: int(0, 4) }, () => { const a = int(0, 10000); return { start: a, end: a + int(0, 800) }; }) });
  }
  return { cases };
}
