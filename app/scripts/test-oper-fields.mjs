// F23 / ACT-002 activity field audit: PRD 5.3 lists the Spider `oper` fields; each one is an F09 column (catalogue `alt` = the Spider export name;
// Type and f_DelayReason, once listed as not columns, are Select-fields columns since RS-FLD and pinned below). Also pins the values of the new columns (hand-computed on the Riverside demo) and the key-volume flag that
// F01 and F04 must share (a.keyVol). Usage: node scripts/test-oper-fields.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as TE from '../src/workspace/logic/tableEngine.js';
import { propsOf, applyProps } from '../src/workspace/logic/activityProps.js';
import * as AT from '../src/workspace/logic/activityTypes.js';
import { evaCompute } from '../src/workspace/logic/eva.js';
import { readFileSync } from 'node:fs';
import * as SP from '../src/io/spider.js';
import { spiderAnalysis } from '../src/analysis/parity/api.js';
import { computeSpiderDrag } from '../src/analysis/parity/spiderDrag.js';
import { simulate } from '../src/analysis/risk/mc.js';
import { isoOfDay } from '../src/util/dates.js';
import { analyseProject } from '../src/workspace/logic/financeCommands.js';
import { build, act, link } from './spider-synth.mjs';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const day0 = Date.UTC(2024, 6, 15);

// PRD 5.3, Activity (oper), the named fields. Covered = an F09 column with that alt. The rest carry the reason.
const COVERED = ['Code', 'Name', 'ShortName', 'Calen', 'DPH', 'Prior', 'Alap', 'Split', 'VolPlan', 'Unit', 'MultSpend', 'StartDir', 'FinDir', 'AsapStart', 'AsapFin', 'AlapStart', 'AlapFin',
  'FactStart', 'FactFin', 'Reserv', 'f_FreeReservH', 'f_ContinuousWork', 'f_InterruptNotLong', 'f_InterruptNotLongUnit', 'f_PriorRelative', 'f_Adjusted', 'Formula', 'TargetStart', 'TargetFin',
  'f_SwitchState', 'f_SwitchCondition', 'f_CritType', 'f_DRAGH', 'f_DRAGD', 'f_FlexStartH', 'f_FlexStartD', 'f_FlexFinH', 'f_FlexFinD', 'ReservSuperH', 'ReservSuperD', 'ProbTerm', 'f_CritIndex', 'f_DoMC', 'f_TriggerProb', 'ACWP', 'BCWP', 'BCWS', 'CV', 'CPI', 'SPI', 'RiskCode', 'f_Canceled', 'f_IsSatellite', 'f_KeyVolume', 'f_Critical', 'Type', 'f_DelayReason'];
const P0 = E.buildConstruction();
const alts = new Set(TE.catalog('activities', P0, {}).map(f => f.alt));
for (const f of COVERED) ok(alts.has(f), 'F09 has a column for ' + f);

const cpm = E.solveCPM(P0), ctx = { E, cpm, day0, unit: 'wd' };
const val = (P, alt, id, c = ctx) => { const f = TE.catalog('activities', P, c).find(x => x.alt === alt); return TE.valueOf(f, P.activities.find(x => x.id === id), {}); };

// defaults: a plain activity carries none of the flags
for (const alt of ['Split', 'f_ContinuousWork', 'MultSpend', 'f_KeyVolume', 'f_IsSatellite', 'f_Canceled', 'f_DoMC']) eq(val(P0, alt, 'A4'), 'No', alt + ' defaults to No');
eq([val(P0, 'f_PriorRelative', 'A4'), val(P0, 'RiskCode', 'A4'), val(P0, 'TargetStart', 'A4'), val(P0, 'TargetFin', 'A4'), val(P0, 'f_SwitchState', 'A4'), val(P0, 'f_TriggerProb', 'A4')], [null, '', '', '', '', null], 'unset values are blank');

// the day-grid model: A4 carries every flag; target finish is stored exclusive (day 9 = last working day 8)
const P1 = { ...P0, activities: P0.activities.map(a => a.id === 'A4' ? { ...a, scalable: true, keyVol: true, satellite: true, mc: true, relPriority: 7, riskCode: 'R1', targetStart: 3, targetFin: 9,
  intr: { split: true, continuous: true, minChunk: 4, minChunkUnit: 'Hour' } } : a.id === 'A5' ? { ...a, cancelled: true } : a) };
eq(['Split', 'f_ContinuousWork', 'MultSpend', 'f_KeyVolume', 'f_IsSatellite', 'f_DoMC'].map(f => val(P1, f, 'A4')), ['Yes', 'Yes', 'Yes', 'Yes', 'Yes', 'Yes'], 'model flags read as Yes');
eq([val(P1, 'f_InterruptNotLong', 'A4'), val(P1, 'f_InterruptNotLongDur', 'A4'), val(P1, 'f_InterruptNotLongUnit', 'A4'), val(P1, 'f_PriorRelative', 'A4'), val(P1, 'RiskCode', 'A4')], ['Yes', 4, 'Hour', 7, 'R1'], 'restricted interruptions, minimum chunk, its unit, relative priority, risk code');
eq([val(P1, 'TargetStart', 'A4'), val(P1, 'TargetFin', 'A4')], ['2024-07-18', '2024-07-23'], 'target dates: day 3 = 18 Jul, last day 8 = 23 Jul');
eq(val(P1, 'f_Canceled', 'A5'), 'Yes', 'a cancelled branch');

// Spider source fallback (model silent): Split, f_Adjusted, f_PriorRelative come from the activity row
const P2 = { ...P0, spiderSource: { activities: [{ Code: 'A6', Split: 'Yes', f_ContinuousWork: 'Yes', f_Adjusted: 'Yes', f_PriorRelative: '3', f_InterruptNotLong: 'Yes', f_InterruptNotLongDur: '2', f_InterruptNotLongUnit: 'Day' }] } };
eq(['Split', 'f_ContinuousWork', 'f_Adjusted', 'f_PriorRelative', 'f_InterruptNotLong', 'f_InterruptNotLongDur', 'f_InterruptNotLongUnit'].map(f => val(P2, f, 'A6')), ['Yes', 'Yes', 'Yes', 3, 'Yes', 2, 'Day'], 'source row fills what the model does not hold');
eq(val({ ...P0, spiderSource: { activities: [{ Code: 'A6', Type: 'Concrete' }] } }, 'Type', 'A6'), 'Concrete', 'Type: the Spider activity type from the source row');
eq(val(P0, 'f_DelayReason', 'A6', { ...ctx, sp: (id) => (id === 'A6' ? { fields: { f_DelayReason: 'Resource LAB' } } : null) }), 'Resource LAB', 'f_DelayReason: the leveller result row (ctx.sp)');
eq(val(P0, 'f_DelayReason', 'A6'), null, 'f_DelayReason without a leveller result: blank');
eq(val(P2, 'Split', 'A7'), 'No', 'an activity without a source row reads No');
eq(val({ ...P1, spiderSource: { activities: [{ Code: 'A4', Split: 'No' }] } }, 'Split', 'A4'), 'Yes', 'the model wins over the source');

// early / late dates: ASAP = forward pass, ALAP = backward pass (finish shown as the last working day)
eq([val(P0, 'AsapStart', 'A2'), val(P0, 'AsapFin', 'A2')], [cpm.ES.A2, cpm.EF.A2 - 1], 'A2: early start and last early day');
eq([val(P0, 'AlapStart', 'A3'), val(P0, 'AlapFin', 'A3')], [cpm.LS.A3, cpm.LF.A3 - 1], 'A3: late start and last late day');
eq([cpm.EF.A2 - cpm.ES.A2], [5], 'A2 spans 5 days');

// EVA per activity: A2 complete (3 LAB x 220 x 5 d = 3300), A3 half done (4 LAB + 1 EXC = 1480 x 6 d = 8880, 3 of 6 left = 4440); no actuals, so CV and CPI stay blank
const P3 = { ...P0, dataDate: 10, activities: P0.activities.map(a => a.id === 'A2' ? { ...a, status: 'Complete' } : a.id === 'A3' ? { ...a, status: 'Active', remain: 3 } : a) };
const c3 = { E, cpm: E.solveCPM(P3), day0, unit: 'wd' }, ev = evaCompute({ project: P3 }).activities.find(x => x.id === 'A3');
eq([val(P3, 'BCWP', 'A2', c3), val(P3, 'BCWP', 'A3', c3)], [3300, 4440], 'BCWP = BAC x earned share');
eq(['ACWP', 'BCWS', 'CV', 'CPI', 'SPI'].map(f => val(P3, f, 'A3', c3)), [ev.acwp, ev.bcws, ev.cv, ev.cpi, ev.spi], 'the other indicators are the F46 numbers');
eq(val(P3, 'CPI', 'A3', c3), null, 'no actual cost: CPI is blank, not 0');

// key volume: F04 (a.keyVol) and F01 (form keyVolume) are one flag
const k1 = AT.setFlags(P0, 'A4', { keyVol: true }).project;
ok(propsOf(k1, 'A4').keyVolume === true, 'F01 shows the key volume F04 set');
const k2 = applyProps(P0, 'A5', { ...propsOf(P0, 'A5'), keyVolume: true });
ok(k2.errors.length === 0 && k2.project.activities.find(a => a.id === 'A5').keyVol === true, 'F01 writes the flag F04 reads (a.keyVol)');
eq(val(k2.project, 'f_KeyVolume', 'A5'), 'Yes', 'and the table shows it');
// Spider analysis columns: S (milestone) -> A 16 h -> C 8 h -> E 8 h ; S -> B 8 h -> D 8 h -> E ; F 8 h alone (the project of test-agent-spider.mjs, hand-computed there):
// A, C, E critical (TF 0, drag 8 h each), B and D float 8 h, F floats 24 h. Mon-Fri 8 h days, so hours / 8 = days.
const spj = build({ acts: [act('S', 0), act('A', 16), act('B', 8), act('C', 8), act('D', 8), act('E', 8), act('F', 8)],
  links: [link('S', 'A'), link('S', 'B'), link('A', 'C'), link('B', 'D'), link('C', 'E'), link('D', 'E')] });
const PS = SP.spiderToProject(spj).project, an = spiderAnalysis(PS), dr = computeSpiderDrag(an.net, { calendar: 'activity' }), dm = new Map();
an.net.tasks.forEach((t, i) => { if (dr.hours[i] != null) dm.set(t.code, { h: dr.hours[i], d: dr.days[i] }); });
const cs = { E, cpm: E.solveCPM(PS), day0, unit: 'wd', sp: (id) => an.byCode.get(id), drag: (id) => dm.get(id) };
const spv = (alt, id, c = cs) => val(PS, alt, id, c);
eq(['A', 'C', 'E'].map(id => spv('f_DRAGH', id)), [8, 8, 8], 'drag of the critical chain, hours');
eq(['A', 'C', 'E'].map(id => spv('f_DRAGD', id)), [1, 1, 1], 'drag in days');
eq([spv('f_DRAGH', 'B'), spv('f_DRAGH', 'F')], [0, 0], 'a non-critical activity has no drag');
eq([spv('f_DRAGH', 'A', { ...cs, drag: null }), spv('ReservSuperH', 'A', {})], [null, null], 'no Spider result in the context: blank, not 0');
for (const id of ['A', 'B', 'F']) for (const alt of ['f_CritType', 'f_FlexStartH', 'f_FlexStartD', 'f_FlexFinH', 'f_FlexFinD', 'ReservSuperH', 'ReservSuperD']) {
  const w = an.byCode.get(id).fields[alt]; eq(spv(alt, id), w == null || w === '' ? null : w, id + ' ' + alt + ' is the Spider analysis row value');
}
ok(spv('f_CritType', 'A') !== null || an.byCode.get('A').fields.f_CritType === '', 'critical type read from the row');
eq(spv('f_SwitchCondition', 'A'), 'Yes', 'f_SwitchCondition defaults to Yes (Spider writes Yes on every row)');
eq(val({ ...PS, spiderSource: { ...PS.spiderSource, activities: PS.spiderSource.activities.map(r => r.Code === 'B' ? { ...r, f_SwitchCondition: 'x > 1' } : r) } }, 'f_SwitchCondition', 'B', cs), 'x > 1', 'the source cell wins over the default');

// Monte Carlo columns: a deterministic run (no uncertainty on A..F beyond the default three-point of 400 iterations) gives a criticality share and the tracked P80
const mc = simulate(P0, { inputs: {} }, { iterations: 200, seed: 3 }), cm = { E, cpm, day0, unit: 'wd', risk: mc };
const tk = mc.tracked[0], pa = P0.activities.find(a => a.id === tk), p80 = Array.from(mc.finish[0]).sort((a, b) => a - b)[Math.ceil(0.8 * mc.finish[0].length) - 1];
const pct = (alt, id) => val(P0, alt, id, cm);
eq(pct('ProbTerm', tk), isoOfDay(day0, pa.dur > 0 ? p80 - 1 : p80), 'ProbTerm of the tracked activity = its P80 finish (last working day)');
eq(val(P0, 'ProbTerm', tk, ctx), '', 'ProbTerm is blank without a Monte Carlo result');
eq(val(P0, 'f_CritIndex', tk, ctx), null, 'f_CritIndex is blank without a Monte Carlo result');
ok(P0.activities.every(a => { const v = pct('f_CritIndex', a.id); return v === null || (v >= 0 && v <= 1); }), 'f_CritIndex is a share 0..1');
eq(P0.activities.filter(a => a.id !== tk && !(a.id in mc.crit)).every(a => pct('ProbTerm', a.id) === ''), true, 'an untracked activity has no ProbTerm');

// T-03 board: Analysis / Monte Carlo groups, P50 / P80 finish and the probability of meeting the term (ASSUMED field names, see tableEngine.js)
const fin0 = Array.from(mc.finish[0]), s50 = fin0.slice().sort((a, b) => a - b)[Math.ceil(0.5 * fin0.length) - 1], at = (x) => isoOfDay(day0, pa.dur > 0 ? x - 1 : x);
eq([pct('f_P50Fin', tk), pct('f_P80Fin', tk)], [at(s50), at(p80)], 'P50 / P80 finish of the tracked activity = the 50th / 80th percentile of its finish (last working day)');
eq(val(P0, 'f_P50Fin', tk, ctx), '', 'P50 finish is blank without a Monte Carlo result');
eq(pct('f_P50Fin', P0.activities.find(a => a.id !== tk && !mc.tracked.includes(a.id)).id), '', 'an untracked activity has no P50');
eq(pct('f_ProbTermPct', tk), Math.round(fin0.filter(x => x <= cpm.F[tk]).length / fin0.length * 10000) / 100, 'Prob. term = share of iterations finishing by the CPM finish, in percent');
const PT = { ...P0, activities: P0.activities.map(a => (a.id === tk ? { ...a, targetFin: cpm.F[tk] + 3 } : a)) };
eq(val(PT, 'f_ProbTermPct', tk, cm), Math.round(fin0.filter(x => x <= cpm.F[tk] + 3).length / fin0.length * 10000) / 100, 'a target finish is the term when the activity has one');
eq(val(P0, 'f_ProbTermPct', tk, ctx), null, 'Prob. term is blank without a Monte Carlo result');
const grp = Object.fromEntries(TE.catalog('activities', P0, ctx).map(f => [f.alt, f.group]));
eq([grp.f_CritIndex, grp.ReservFinH, grp.ReservSuperH, grp.f_DRAGD, grp.f_P50Fin, grp.f_P80Fin, grp.f_ProbTermPct, grp.ProbTerm], ['reserves', 'reserves', 'reserves', 'reserves', 'mc', 'mc', 'mc', 'mc'], 'Analysis (reserves) and Monte Carlo groups');
ok(TE.GROUPS.indexOf('mc') === TE.GROUPS.indexOf('reserves') + 1 && TE.GROUPS.includes('investment'), 'the groups are listed Analysis, Monte Carlo, Investment');
eq(TE.riskModifierValues({ events: [{ id: 'Weather', prob: 12 }, { id: 'Ground', prob: 0.5 }] }), [{ name: 'Weather', shown: '+12.0 % (Weather)' }, { name: 'Ground', shown: '+0.5 % (Ground)' }], 'risk modifier values: the number with the modifier name in brackets');
eq(TE.riskModifierValues(null), [], 'no run, no modifier values');

// project view: NPV / IRR / MIRR / ProbTerm of the project, read-only, blank without a schedule
const pv = TE.catalog('project', P0, ctx), prow = TE.rowsOf('project', P0, cm)[0];
eq(['NPV', 'IRR', 'MIRR', 'ProbTerm'].every(a => pv.some(f => f.alt === a)), true, 'project view has NPV, IRR, MIRR, ProbTerm columns');
eq(pv.every(f => !f.editable), true, 'project view is read-only');
eq(TE.rowsOf('project', P0, {}).map(r => [r.npv, r.irr, r.mirr, r.probTerm]), [[null, null, null, '']], 'no schedule: blank');
ok(prow.id === 'project' && TE.DEFAULT_COLS.project.every(k => pv.some(f => f.key === k)), 'one project row, default columns exist');
const an0 = analyseProject(P0, cpm, isoOfDay(day0, 0)).result;
eq([prow.npv, prow.irr, prow.mirr, prow.probTerm], [an0.npv, an0.irr, an0.mirr, pct('ProbTerm', tk)], 'project row = the F73 analysis and the P80 of the first tracked finish');
// F09 must not run the drag synchronously in render (a CPM re-solve per activity): it reads the app's deferred spiderDragState, like the Gantt and F01
const f09 = readFileSync(new URL('../src/workspace/windows/F09Window.jsx', import.meta.url), 'utf8');
ok(!f09.includes('spiderDragNow') && f09.includes('spiderDragState'), 'F09 reads the deferred drag (spiderDragState), never the blocking spiderDragNow');
console.log(n + ' checks passed');
