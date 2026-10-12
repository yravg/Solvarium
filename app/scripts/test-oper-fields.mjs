// F23 / ACT-002 activity field audit: PRD 5.3 lists the Spider `oper` fields; each one is either an F09 column (catalogue `alt` = the Spider export name) or
// named below with the reason it is not. Also pins the values of the new columns (hand-computed on the Riverside demo) and the key-volume flag that
// F01 and F04 must share (a.keyVol). Usage: node scripts/test-oper-fields.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as TE from '../src/workspace/logic/tableEngine.js';
import { propsOf, applyProps } from '../src/workspace/logic/activityProps.js';
import * as AT from '../src/workspace/logic/activityTypes.js';
import { evaCompute } from '../src/workspace/logic/eva.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const day0 = Date.UTC(2024, 6, 15);

// PRD 5.3, Activity (oper), the named fields. Covered = an F09 column with that alt. The rest carry the reason.
const COVERED = ['Code', 'Name', 'ShortName', 'Calen', 'DPH', 'Prior', 'Alap', 'Split', 'VolPlan', 'Unit', 'MultSpend', 'StartDir', 'FinDir', 'AsapStart', 'AsapFin', 'AlapStart', 'AlapFin',
  'FactStart', 'FactFin', 'Reserv', 'f_FreeReservH', 'f_ContinuousWork', 'f_InterruptNotLong', 'f_InterruptNotLongUnit', 'f_PriorRelative', 'f_Adjusted', 'Formula', 'TargetStart', 'TargetFin',
  'f_SwitchState', 'f_DoMC', 'f_TriggerProb', 'ACWP', 'BCWP', 'BCWS', 'CV', 'CPI', 'SPI', 'RiskCode', 'f_Canceled', 'f_IsSatellite', 'f_KeyVolume', 'f_Critical'];
const NOT_A_COLUMN = {
  Type: 'the activity type code is the "Activity code" column (key codes)',
  f_CritType: 'Spider minute-CPM result, shown in the F01 Calculation tab (spiderCell); the table has no Spider analysis in its context',
  f_DRAGH: 'Spider drag, F01 Calculation tab only', f_FlexStartH: 'Spider flexible dates, F01 Calculation tab only', ReservSuperH: 'Spider super reserve, F01 Calculation tab only',
  f_DelayReason: 'a leveller result (F19 delay report), not an attribute of the activity',
  f_SwitchCondition: 'PRD names the field but not its meaning (the per-branch condition is the link field f_LinkCondition)',
  ProbTerm: 'Monte Carlo result', f_CritIndex: 'Monte Carlo result', NPV: 'project-level, F73', IRR: 'project-level, F73', MIRR: 'project-level, F73',
};
const P0 = E.buildConstruction();
const alts = new Set(TE.catalog('activities', P0, {}).map(f => f.alt));
for (const f of COVERED) ok(alts.has(f), 'F09 has a column for ' + f);
for (const f of Object.keys(NOT_A_COLUMN)) ok(!alts.has(f), f + ' is documented as not a column: ' + NOT_A_COLUMN[f]);

const cpm = E.solveCPM(P0), ctx = { E, cpm, day0, unit: 'wd' };
const val = (P, alt, id, c = ctx) => { const f = TE.catalog('activities', P, c).find(x => x.alt === alt); return TE.valueOf(f, P.activities.find(x => x.id === id), {}); };

// defaults: a plain activity carries none of the flags
for (const alt of ['Split', 'f_ContinuousWork', 'MultSpend', 'f_KeyVolume', 'f_IsSatellite', 'f_Canceled', 'f_DoMC']) eq(val(P0, alt, 'A4'), 'No', alt + ' defaults to No');
eq([val(P0, 'f_PriorRelative', 'A4'), val(P0, 'RiskCode', 'A4'), val(P0, 'TargetStart', 'A4'), val(P0, 'TargetFin', 'A4'), val(P0, 'f_SwitchState', 'A4'), val(P0, 'f_TriggerProb', 'A4')], [null, '', '', '', '', null], 'unset values are blank');

// the day-grid model: A4 carries every flag; target finish is stored exclusive (day 9 = last working day 8)
const P1 = { ...P0, activities: P0.activities.map(a => a.id === 'A4' ? { ...a, scalable: true, keyVol: true, satellite: true, mc: true, relPriority: 7, riskCode: 'R1', targetStart: 3, targetFin: 9,
  intr: { split: true, continuous: true, minChunk: 4, minChunkUnit: 'Hour' } } : a.id === 'A5' ? { ...a, cancelled: true } : a) };
eq(['Split', 'f_ContinuousWork', 'MultSpend', 'f_KeyVolume', 'f_IsSatellite', 'f_DoMC'].map(f => val(P1, f, 'A4')), ['Yes', 'Yes', 'Yes', 'Yes', 'Yes', 'Yes'], 'model flags read as Yes');
eq([val(P1, 'f_InterruptNotLong', 'A4'), val(P1, 'f_InterruptNotLongUnit', 'A4'), val(P1, 'f_PriorRelative', 'A4'), val(P1, 'RiskCode', 'A4')], [4, 'Hour', 7, 'R1'], 'minimum chunk, its unit, relative priority, risk code');
eq([val(P1, 'TargetStart', 'A4'), val(P1, 'TargetFin', 'A4')], ['2024-07-18', '2024-07-23'], 'target dates: day 3 = 18 Jul, last day 8 = 23 Jul');
eq(val(P1, 'f_Canceled', 'A5'), 'Yes', 'a cancelled branch');

// Spider source fallback (model silent): Split, f_Adjusted, f_PriorRelative come from the activity row
const P2 = { ...P0, spiderSource: { activities: [{ Code: 'A6', Split: 'Yes', f_ContinuousWork: 'Yes', f_Adjusted: 'Yes', f_PriorRelative: '3', f_InterruptNotLong: '2', f_InterruptNotLongUnit: 'Day' }] } };
eq(['Split', 'f_ContinuousWork', 'f_Adjusted', 'f_PriorRelative', 'f_InterruptNotLong', 'f_InterruptNotLongUnit'].map(f => val(P2, f, 'A6')), ['Yes', 'Yes', 'Yes', 3, 2, 'Day'], 'source row fills what the model does not hold');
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
console.log(n + ' checks passed');
