// test:fld-attrs — RS-FLD.3 the attribute fields of Spider's Other / Primary groups (logic/spiderFields/attrs.js): stored attributes read from the
// Spider file (source or carry) or their SchedMate / P6 equivalent, derived ones computed. Synthetic hand-computed cases (CI) and the optional
// golden check on the owner's CPM exports (AIRL_SPIDER_DIR + AIRL_SPIDER_MAP; SKIP without them).
import { existsSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { fieldColumns } from '../src/workspace/logic/spiderFieldList.js';
import { daygridAnalysis } from '../src/workspace/logic/reserveView.js';
import { openExport, scoreExport, spiderMoment } from './spider-fields-golden-lib.mjs';
import { build, act, link, sd } from './spider-synth.mjs';
import { spiderFixture, SPIDER_KEYS, SPIDER_PROGRESS_KEYS } from './fixtures.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const CODES = ['Type', 'f_UniId', 'ObjCode', 'f_CodeIdent', 'Folder', 'f_FontColor', 'f_RowColor', 'f_Error', 'f_SpecType', 'f_AutoMileStone', 'f_TakeInSched', 'f_UseFormula',
  'f_Aggregated', 'f_UsePercProdAssign', 'f_PercProdAssign', 'f_InterruptCode', 'f_InterruptNotLongDur', 'f_SplitDatesText', 'LocStart', 'LocFin', 'f_PortBoundBeg', 'f_PortBoundEnd',
  'f_BrokenLink', 'f_BrokenLink2', 'f_NotedStart', 'f_CompStatus', 'f_CompStatusCompared', 'CalcDif', 'FinSuperAlap', 'ResCentQuan', 'ResCentHour'];

// 1. a Spider file. CAL = Mon-Fri 8-12 + 13-17, 2024-01-01 a Monday. A 16 h -> B 8 h (the link broken by the progress), C 8 h alone.
// A Mon 08:00 - Tue 17:00, B Wed, C Mon; project finish Wed 17:00. Finish [Latest] = EF + super reserve: A Tue 17:00 (B's late start is Wed 08:00), B and C Wed 17:00.
// D 8 h Mon -> E 8 h FS with an 8 h lag: E Wed 08:00 - 17:00, D no super reserve. D's Finish [Latest] = E's late start less the lag = Tue 08:00: Spider writes that start
// moment, not Mon 17:00 (FinMat X1). F 8 h Mon -> G 4 h FS +8 h: G Wed 08:00 - 12:00 (late Wed 13:00 - 17:00); F's super reserve 4 h, Finish [Latest] stays
// at the shift end, Tue 12:00 (FinMat: 16 lagged links with a super reserve, all at the end).
console.log('1. a Spider file');
{
  const syn = build({
    acts: [act('A', 16, { Type: 'drl', f_UniId: '256', f_CodeIdent: 'X1', Folder: 'C:/docs', f_AutoMileStone: 'Yes' }), act('B', 8, { f_UniId: '257' }), act('C', 8, { f_UniId: '258', f_CompStatus: 'Differs in baseline' }), act('D', 8), act('E', 8), act('F', 8), act('G', 4)],
    links: [{ ...link('A', 'B'), f_BrokenLink: 'Yes' }, link('D', 'E', 'FS', 8), link('F', 'G', 'FS', 8)],
  });
  const ex = openExport(syn);
  ok(!ex.error, 'opens like the app' + (ex.error ? ': ' + ex.error : ''));
  const by = new Map(ex.cols.map(r => [r.code, r])), v = (code, id) => ex.value(by.get(code), ex.project.activities.find(a => a.id === id));
  ok(CODES.every(c => by.has(c)), 'every RS-FLD.3 code is a computed column: ' + CODES.filter(c => !by.has(c)).join(' '));
  ok(v('Type', 'A') === 'drl' && v('f_UniId', 'A') === '256' && v('f_UniId', 'C') === '258' && v('f_CodeIdent', 'A') === 'X1' && v('Folder', 'A') === 'C:/docs', 'stored attributes read from the file (f_UniId from the carry, Type from the source)');
  ok(v('f_AutoMileStone', 'A') === 'Yes' && v('f_AutoMileStone', 'B') === 'No' && v('f_TakeInSched', 'B') === 'Yes' && v('f_UseFormula', 'B') === 'Yes' && v('CalcDif', 'B') === 'No', 'flags: the file value, else the default every export writes');
  ok(v('f_BrokenLink', 'B') === 'Yes' && v('f_BrokenLink', 'A') === 'No' && v('f_BrokenLink', 'C') === 'No', 'f_BrokenLink: a preceding link of the file is broken');
  ok(v('f_CompStatus', 'C') === 'Differs in baseline' && v('f_CompStatus', 'A') === '', 'comparison status without a baseline here: the status Spider stored');
  ok(v('FinSuperAlap', 'A') === '2024-01-02 17:00' && v('FinSuperAlap', 'B') === '2024-01-03 17:00' && v('FinSuperAlap', 'C') === '2024-01-03 17:00' && v('FinSuperAlap', 'D') === '2024-01-02 08:00' && v('FinSuperAlap', 'F') === '2024-01-02 12:00', 'Finish [Latest] by hand: ' + ['A', 'B', 'C', 'D', 'F'].map(id => v('FinSuperAlap', id)).join(', '));
}

// 2. a day-grid project (no Spider file), 5-day weeks from Mon 2024-07-15, 8 h days. A 3 d (2 Crew, two stages of 1 d with a 1 d pause) -> B 2 d FS; C 1 d alone.
console.log('2. a day-grid project');
{
  const wk5 = [0, 1, 1, 1, 1, 1, 0], H = 60, day0 = Date.UTC(2024, 6, 15);
  const p = { key: 'x', name: 'T', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'c', wk5, 1, H) }, resources: [{ id: 'R', name: 'Crew', cap: 2 }], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '',
    activities: [
      { id: 'A', name: 'Dig', dur: 3, preds: [], req: { R: 2 }, p6: { taskId: '1001' }, intr: { stages: [{ pct: 50, lag: 1 }, { pct: 50, lag: 0 }], workDur: 2 }, blStart: 0, blFinish: 3,
        refs: [{ kind: 'document', target: 'https://x.test/doc' }, { kind: 'activity', target: 'B' }] },
      { id: 'B', name: 'Pour', dur: 2, preds: [{ id: 'A', type: 'FS', lag: 0 }], intr: { split: true, minChunk: 4 }, blStart: 4, blFinish: 6, sw: { mode: 'manual' } },
      { id: 'C', name: 'Sign', dur: 1, preds: [] }],
    ext: { F17: { centres: [{ id: 'K', name: 'Crews', members: ['R'] }] }, F72: { fields: { xs: { values: { A: 10 } }, xf: { values: { A: 25 } } } },
      F73: { generated: [{ id: 'C', kind: 'advance' }] }, F74: { org: { notices: [{ activity: 'A', status: 'sent' }, { activity: 'B', status: 'pending' }] } } } };
  const cpm = E.solveCPM(p), dg = daygridAnalysis(p, '2024-07-15');
  const fc = fieldColumns(p, CODES, { cpm: { ...cpm, violations: [{ id: 'B', type: 'MSO', msg: 'B: mandatory start day 2 is before logic allows (3)' }] }, day0, compared: { S: { A: 0, B: 4 }, F: { A: 3, B: 6 } }, sp: dg.ok ? (id) => dg.a.byCode.get(id) : null });
  const v = (code, id) => { const r = fc.cols.find(c => c.code === code); return r ? fc.value(r, p.activities.find(a => a.id === id)) : 'missing'; };
  ok(cpm.S.A === 0 && cpm.S.B === 3 && cpm.S.C === 0, 'the CPM: A day 0, B day 3, C day 0');
  ok(v('f_UniId', 'A') === '1001' && v('f_UniId', 'C') === '', 'Identifier = the P6 task_id (MSP UID), blank without one');
  ok(v('Folder', 'A') === 'https://x.test/doc' && v('Folder', 'B') === '', 'References (URL) = the document references of the activity');
  ok(v('f_Error', 'B') === 'B: mandatory start day 2 is before logic allows (3)' && v('f_Error', 'A') === '', 'Error = the calculation report of the activity');
  ok(v('f_SpecType', 'C') === 'Advance' && v('f_SpecType', 'A') === '', 'Special type = the payment schedule milestone kind');
  ok(v('f_UseFormula', 'B') === 'No' && v('f_UseFormula', 'A') === 'Yes', 'Use formula: a manual switch No, else Yes');
  ok(v('f_InterruptNotLongDur', 'B') === '4' && v('f_InterruptNotLongDur', 'A') === '', 'Restrict interruptions [Duration] = the minimum continuous performance');
  ok(v('f_SplitDatesText', 'A') === '2024-07-15 - 2024-07-15; 2024-07-17 - 2024-07-17' && v('f_SplitDatesText', 'C') === '', 'Interruptions: the dates of each stage: ' + v('f_SplitDatesText', 'A'));
  ok(v('LocStart', 'A') === '10' && v('LocFin', 'A') === '25' && v('LocStart', 'B') === '', 'Start / finish location = the time-location chart X start / finish');
  { const p2 = { ...p, activities: p.activities.map(a => (a.id === 'B' ? { ...a, status: 'Active', remain: 1 } : a)) }, f2 = fieldColumns(p2, ['f_BrokenLink'], { cpm }), b = (id) => f2.value(f2.cols[0], p2.activities.find(a => a.id === id));
    ok(b('B') === 'Yes' && b('A') === 'No' && v('f_BrokenLink', 'B') === 'No', 'f_BrokenLink: B started before its FS predecessor finished (out of sequence); not started: No'); }
  ok(v('f_NotedStart', 'A') === 'Yes' && v('f_NotedStart', 'B') === 'No', 'Notification sent: a sent notice of the activity');
  ok(v('f_CompStatus', 'A') === '' && v('f_CompStatus', 'B') === 'Differs in baseline' && v('f_CompStatus', 'C') === 'Absent in baseline', 'comparison with the baseline: A same, B moved (day 3 not 4), C has none');
  ok(v('f_CompStatusCompared', 'A') === '' && v('f_CompStatusCompared', 'B') === 'Differs in compared' && v('f_CompStatusCompared', 'C') === 'Absent in compared', 'comparison with the compared schedule');
  ok(v('ResCentQuan', 'A') === 2 && v('ResCentHour', 'A') === 48 && v('ResCentQuan', 'C') === 0, 'resource centre: A 2 Crew, 3 d x 8 h x 2 = 48 resource-hours');
  // super reserve: A none (B follows at once), B and C reach the project finish (day 5): last days 2, 4, 4
  ok(v('FinSuperAlap', 'A') === '2024-07-17' && v('FinSuperAlap', 'B') === '2024-07-19' && v('FinSuperAlap', 'C') === '2024-07-19', 'Finish [Latest] on the day grid: ' + ['A', 'B', 'C'].map(id => v('FinSuperAlap', id)).join(', '));
}

// 3. the owner's exports: every RS-FLD.3 column the CPM exports carry, and Finish [Latest] to the minute
console.log('3. golden: the owner\'s Spider CPM exports');
const files = [...new Set([...SPIDER_KEYS, ...SPIDER_KEYS.map(k => k + '-cpd'), ...SPIDER_PROGRESS_KEYS].map(spiderFixture))].filter(existsSync);
if (!files.length) console.log('  SKIP: no Spider exports (set AIRL_SPIDER_DIR and AIRL_SPIDER_MAP)');
else {
  const tot = new Map(), fsa = { m: 0, n: 0, miss: [] };
  for (const file of files) {
    const e = openExport(file); if (e.error) { ok(false, 'opens: ' + e.error); continue; }
    const has = new Set(e.json.activities.flatMap(r => Object.keys(r)));
    for (const [code, s] of scoreExport(e, { codes: CODES })) { if (!has.has(code)) continue; const t = tot.get(code) || tot.set(code, { m: 0, n: 0, miss: [] }).get(code); t.m += s.matched; t.n += s.compared; t.miss.push(...s.misses); }
    const r = e.cols.find(c => c.code === 'FinSuperAlap');
    for (const a of e.project.activities) { const w = spiderMoment((e.src.get(String(a.id)) || {}).FinSuperAlap); if (w == null) continue; fsa.n++; const g = e.value(r, a); if (g === new Date(w).toISOString().slice(0, 16).replace('T', ' ')) fsa.m++; else if (fsa.miss.length < 3) fsa.miss.push([a.id, g, new Date(w).toISOString()]); }
  }
  console.log('  ' + files.length + ' exports; field, matched / compared');
  for (const [code, t] of [...tot].sort()) console.log('  ' + code.padEnd(22) + (t.m + ' / ' + t.n).padEnd(12) + (100 * t.m / t.n).toFixed(1).padStart(6) + ' %  ' + (t.m < t.n ? JSON.stringify(t.miss.slice(0, 3)).slice(0, 200) : ''));
  console.log('  FinSuperAlap to the minute: ' + fsa.m + ' / ' + fsa.n + ' ' + (fsa.miss.length ? JSON.stringify(fsa.miss) : ''));
  for (const [code, t] of tot) if (code !== 'FinSuperAlap') ok(t.m === t.n, code + ' matches every cell');
  ok(fsa.n && fsa.m === fsa.n, 'FinSuperAlap to the minute on every CPM activity');
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
