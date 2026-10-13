// parity/fix-cpm regression: Spider CPM (resources unlimited) pool pick for Productivity activities, and the v26 reading of a hammock's critical flag.
// Synthetic Spider JSON, hand-computed (2024-01-01 is a Monday, calendar 8-12 + 13-17). The probe-backed numbers (cpm_v2_check 1km_road.002, CPM22 v26) are in the harness.
//
// Usage: npm run test:fix-cpm
import * as NW from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import * as E from '../src/engine/engine.js';
import * as AT from '../src/workspace/logic/activityTypes.js';
import { checkWarnings, WARNING_RULES } from '../src/workspace/logic/calcReport.js';
import { spiderF19Options } from '../src/analysis/parity/api.js';
import { normalizeCalcOptions } from '../src/workspace/logic/calcOptions.js';
import { spiderDelayReasons } from '../src/analysis/parity/spiderDelay.js';
import { spiderExportFields } from '../src/analysis/parity/spiderFloats.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const jeq = (a, b, m) => eq(JSON.stringify(a), JSON.stringify(b), m);
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')); } };
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);

const WK5 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const START = '01/01/24  08:00:00';
const BASE = () => ({
  weeks: [{ Code: '0', Name: 'Blank week' }, { Code: 'W5', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...Object.fromEntries(WK5.map(d => [d, '8'])) }],
  days: [2, 3, 4, 5, 6].flatMap(n => [['8:00', '12:00'], ['13:00', '17:00']].map(([s, f]) => ({ WeekCode: 'W5', DayNumber: String(n), Start: s, Fin: f }))),
  calendars: [{ Code: 'CAL', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'W5', ...Object.fromEntries(WK5.map(d => [d, '8'])) }],
  excepts: [], calendarsExcepts: [],
  resources: [{ Code: 'R1', Name: 'R1', Calen: 'CAL', Number: '1' }, { Code: 'R2', Name: 'R2', Calen: 'CAL', Number: '1' }],
  resourcesSkills: [{ Code: 'S', Name: 'Skill S' }],
  resourcesSkillsCont: [{ ResPoolCode: 'S', ResCode: 'R1', ObjType: 'R', Load: '100' }, { ResPoolCode: 'S', ResCode: 'R2', ObjType: 'R', Load: '100' }],
  assigns: [],
});
const act = (code, h, x = {}) => ({ Code: code, Name: code, Calen: 'CAL', DPH: h ? 'Duration' : 'Milestone', ...(h ? { DurPlan: String(h) } : {}), ...x });
const iso = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
function run(acts, links = [], over = {}, opts = {}, tweak = null) {
  const spj = { ...BASE(), project: { Code: 'SYN', Name: 'Synthetic', CurTime: String(Date.UTC(2024, 0, 1, 8) / 1000) }, obsCont: [{ Calen: 'CAL', AsapStart: START }], activities: acts, links, ...over };
  const net = NW.networkFromSpider(spj, opts);
  if (tweak) tweak(net);
  const res = solveTimeCpm(net), ix = {};
  net.tasks.forEach((tk, i) => { ix[tk.code] = i; });
  return (c) => ({ EF: iso(res.EF[ix[c]]), x: spiderExportFields(res.floats[ix[c]]) });
}
const pool = (rows) => ({ assigns: rows.map(([r, n, p]) => ({ OperCode: 'A', ResCode: r, ...(n ? { Number: n } : {}), Load: '100', Prod: p })) });
const prod = (x = {}) => act('A', 0, { DPH: 'Productivity', VolPlan: '100', ...x });

t('cpmPools: the pool is planned with its slowest member at the booked Number; a stored DurPlan is recomputed', () => {
  // R1 books Number 1 at Prod 10, R2 is the other member at Prod 5: slowest = 5, 100 / 5 = 20 h, stored DurPlan 10 h ignored
  const rows = pool([['R1', '1', '10'], ['R2', '', '5']]);
  eq(run([prod({ DurPlan: '10' })], [], rows, { cpmPools: true })('A').EF, '2024-01-03 12:00', 'cpmPools: 20 h = Mon 8 + Tue 8 + Wed 4, ends Wed 12:00');
  eq(run([prod({ DurPlan: '10' })], [], rows)('A').EF, '2024-01-02 10:00', 'without the option: the stored 10 h stays');
});

t('cpmPools: duration is ceiled to the second', () => {
  const rows = pool([['R1', '1', '3'], ['R2', '', '3']]); // 100 / 3 = 33.3333.. h
  const net = NW.networkFromSpider({ ...BASE(), project: { Code: 'SYN', Name: 'S', CurTime: String(Date.UTC(2024, 0, 1, 8) / 1000) }, obsCont: [{ Calen: 'CAL', AsapStart: START }], activities: [prod()], links: [], ...rows }, { cpmPools: true, unit: 1000 });
  eq(net.tasks[0].dur, Math.ceil(100 / 3 * 3600), 'dur in seconds = ceil(120000 / 3 s)');
});

t('cpmPools: several booked members of one pool, or a started activity, keep the stored duration', () => {
  const two = pool([['R1', '1', '10'], ['R2', '1', '5']]);
  eq(run([prod({ DurPlan: '10' })], [], two, { cpmPools: true })('A').EF, '2024-01-02 10:00', 'two Numbers on one pool: stored 10 h');
  const started = pool([['R1', '1', '10'], ['R2', '', '5']]);
  eq(run([prod({ DurPlan: '10', FactStart: '01/01/24  08:00:00' })], [], started, { cpmPools: true })('A').EF, '2024-01-02 10:00', 'started activity: stored 10 h');
});

t('hammockCritical = false (v26): a zero-float hammock is not critical; default keeps it critical', () => {
  const acts = [act('P', 16), { Code: 'H', Name: 'H', Calen: 'CAL', DPH: 'Hammock' }];
  const L = [{ PredCode: 'P', SuccCode: 'H', TypeSF: 'Start-Start', Lag: '0', LagUnit: 'Hour', LagCal: 'CAL' }, { PredCode: 'P', SuccCode: 'H', TypeSF: 'Finish-Finish', Lag: '0', LagUnit: 'Hour', LagCal: 'CAL' }];
  eq(run(acts, L)('H').x.f_Critical, '1', 'default: critical');
  const v26 = run(acts, L, {}, {}, (net) => { net.options = { ...(net.options || {}), hammockCritical: false }; })('H');
  ok(v26.x.f_Critical !== '1', 'v26: f_Critical blank, got ' + JSON.stringify(v26.x.f_Critical));
  eq(run(acts, L, {}, {}, (net) => { net.options = { ...(net.options || {}), hammockCritical: false }; })('P').x.f_Critical, '1', 'the driving activity stays critical');
});

t('SCH-008 day grid: a Duration activity whose entered productivity cannot deliver the volume gets a workloadOver warning (125 %), 75 % none', () => {
  const R = (r) => { if (r.error) throw new Error(r.error); return r.project; };
  let p = R(AT.setVolume(E.buildConstruction(), 'A10', { plan: 300, unit: 'm2' }));
  p = R(AT.setQuantity(p, 'A10', 'LAB', 2)); p = R(AT.setQuantity(p, 'A10', 'CRP', 0));
  p = { ...p, activities: p.activities.map(a => (a.id === 'A10' ? { ...a, dur: 5 } : a)) };
  const rule = (q) => checkWarnings(q, { usage: {}, makespan: 0 }).rules.find(r => r.id === 'workloadOver');
  ok(WARNING_RULES.includes('workloadOver'), 'listed in WARNING_RULES');
  eq(rule(R(AT.setProductivity(p, 'A10', 'LAB', 5))).state, 'pass', '2 x 5 = 10 m2/h for 7.5 needed: 75 %, pass');
  const bad = rule(R(AT.setProductivity(p, 'A10', 'LAB', 3)));
  eq(bad.state + ' ' + bad.items[0].ids[0] + ' ' + bad.items[0].vals.workload + ' ' + bad.items[0].vals.hours, 'fail A10 125 40', '2 x 3 = 6 m2/h: 125 % of 40 h');
});

t('probe CPM21_ALAP: an activity slid late by its ALAP flag reads "ALAP; N days" (N = calendar days from its ASAP start); an ASAP one keeps its link text', () => {
  const link = (p, s) => ({ PredCode: p, SuccCode: s, TypeSF: 'Finish-Start', Lag: '0', LagUnit: 'Hour', LagCal: 'CAL' });
  const spj = { ...BASE(), project: { Code: 'SYN', Name: 'S', CurTime: String(Date.UTC(2024, 0, 1, 8) / 1000) }, obsCont: [{ Calen: 'CAL', AsapStart: START }], activities: [act('A', 16), act('B', 8, { Alap: 'ALAP' }), act('C', 8)], links: [link('A', 'C'), link('B', 'C')] };
  const net = NW.networkFromSpider(spj), res = solveTimeCpm(net), dr = spiderDelayReasons(net, res), ix = (c) => net.tasks.findIndex(t => t.code === c);
  eq(dr[ix('B')] && dr[ix('B')].text, 'ALAP; 1 days', 'B: ASAP Mon 08:00, placed Tue 08:00');
  eq(dr[ix('C')] && dr[ix('C')].kind, 'link', 'C keeps its link reason');
  eq(dr[ix('A')], null, 'A: none');
});

t('LNK-005 modes: all = in-progress only, exceptInProgress = none (ASSUMED)', () => {
  const o = (restoreBroken) => spiderF19Options({ ext: { F19: { restoreBroken } } }).restoreBroken;
  eq([o('none'), o('inProgress'), o('all'), o('exceptInProgress')].join(','), ',inProgress,inProgress,', 'F19 record -> net.options.restoreBroken');
  eq(normalizeCalcOptions({ restoreBroken: 'all' }).restoreBroken + ' ' + normalizeCalcOptions({ restoreBroken: 'exceptInProgress' }).restoreBroken + ' ' + normalizeCalcOptions({ restoreBroken: 'bogus' }).restoreBroken, 'all exceptInProgress none', 'the F19 record keeps the four modes');
});

t('SCH-002 day grid: backward from a target finish and global ALAP are opt-in; the ASAP network and the default call do not change', () => {
  const H = 60, wk7 = [1, 1, 1, 1, 1, 1, 1];
  const proj = () => ({ key: 'custom', name: 't', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', '7 days', wk7, 0, H) }, resources: [], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '',
    activities: [{ id: 'A', dur: 2 }, { id: 'B', dur: 1 }, { id: 'C', dur: 1, preds: [{ id: 'A', type: 'FS', lag: 0 }] }].map(a => ({ preds: [], req: {}, crash: null, cal: 'c', name: a.id, ...a })) });
  const base = E.solveCPM(proj());
  jeq([base.S.A, base.S.B, base.S.C, base.makespan, base.placed || null], [0, 0, 2, 3, null], 'default: A 0-2, B 0-1, C 2-3, no placed');
  const alap = E.solveCPM(proj(), { asap: 'alap' });
  jeq([alap.placed.S.A, alap.placed.S.B, alap.placed.S.C, alap.S.B, alap.TF.B], [0, 2, 2, 0, 2], 'alap: B placed at its late start 2, the ASAP network and its float (2) stay');
  const back = E.solveCPM(proj(), { direction: 'backward', targetFinish: 6 });
  jeq([back.TF.A, back.TF.B, back.placed.S.A, back.placed.S.B, back.placed.S.C, back.placed.makespan], [3, 5, 3, 3, 5, 6], 'backward from day 6: A late start 3, so the project starts day 3 and B (parallel) starts there too');
  eq(E.solveCPM(proj(), { direction: 'backward' }).placed.S.A, 0, 'backward without a target: the forward finish is the target, the start stays at the data date');
  eq(E.solveCPM(proj(), { targetFinish: 6 }).TF.A, 0, 'a target without direction backward is ignored');
});

console.log(`\n${fails ? '✗' : '✓'} fix-cpm suite: ${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
