// T-07 (F01 Data page): Volume [Remaining] (editable until progress exists, derived after, none for Milestone / Trigger), relative priority (stored on the activity,
// the schedule ignores it, the same value F09 shows), target dates (the error text of the mock), the risk code list (carried `risks` table), the edition gate of the
// Switch / Trigger kinds. Synthetic data, hand-computed. Usage: node scripts/test-f01-data.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { propsOf, applyProps, volRemOf, riskCodes, kindLocked, PRO_KINDS, engineGated, prodOf, prodSet } from '../src/workspace/logic/activityProps.js';
import * as TE from '../src/workspace/logic/tableEngine.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const section = (s) => console.log('  ' + s);
const day0 = Date.UTC(2024, 6, 15), ctx = { E, day0 };
const P0 = E.buildConstruction(), id = P0.activities.find(a => a.dur > 0).id;

section('Volume [Remaining]');
eq(volRemOf({ dph: 'Duration', volume: '10000', volDone: '' }), { value: '10000', editable: true, why: 'plan' }, 'no progress: equals the plan and is editable');
eq(volRemOf({ dph: 'Productivity', volume: '10000', volDone: '0' }), { value: '10000', editable: true, why: 'plan' }, 'volume done 0 counts as no progress');
eq(volRemOf({ dph: 'Duration', volume: '100', volDone: '40' }), { value: '60', editable: false, why: 'progress' }, 'progress: plan minus done, read-only');
eq(volRemOf({ dph: 'Duration', volume: '10', volDone: '40' }), { value: '0', editable: false, why: 'progress' }, 'never negative');
eq(volRemOf({ dph: 'Milestone', volume: '5', volDone: '' }), { value: '0', editable: false, why: 'novol' }, 'Milestone has no volume');
eq(volRemOf({ dph: 'Trigger', volume: '5', volDone: '2' }), { value: '0', editable: false, why: 'novol' }, 'Trigger has no volume');
const p1 = applyProps(P0, id, { ...propsOf(P0, id, ctx), volume: '250' }, ctx);
ok(!p1.errors.length && propsOf(p1.project, id, ctx).volRem === '250', 'editing the remaining volume (it writes the plan) round-trips');

section('relative priority');
eq(propsOf(P0, id, ctx).relPriority, '', 'blank when never set');
const r1 = applyProps(P0, id, { ...propsOf(P0, id, ctx), relPriority: '2' }, ctx);
ok(!r1.errors.length && r1.project.activities.find(a => a.id === id).relPriority === 2 && r1.changed.includes('relPriority'), 'stored as a number on the activity');
ok(propsOf(r1.project, id, ctx).relPriority === '2', 'read back');
ok(TE.rowsOf('activities', r1.project, { ...ctx, unit: 'wd' }).length > 0 && TE.valueOf(TE.catalog('activities', r1.project, { ...ctx, unit: 'wd' }).find(f => f.key === 'relPrior'), TE.rowsOf('activities', r1.project, { ...ctx, unit: 'wd' }).find(r => r.id === id)) === 2, 'F09 shows the same value');
ok(JSON.stringify(E.solveCPM(r1.project)) === JSON.stringify(E.solveCPM(P0)), 'the schedule ignores it');
eq(r1.notCarried, [], 'a day-grid project: nothing is left out of a Spider source');
ok(/must be a number/.test(applyProps(P0, id, { ...propsOf(P0, id, ctx), relPriority: 'abc' }, ctx).errors[0].msg), 'a non-number is refused');
const r0 = applyProps(r1.project, id, { ...propsOf(r1.project, id, ctx), relPriority: '' }, ctx);
ok(!r0.errors.length && r0.project.activities.find(a => a.id === id).relPriority === undefined, 'blank clears it');
const SP = { ...P0, spiderSource: { v: 1, activities: [{ Code: id, f_PriorRelative: 7 }] } };
ok(applyProps(SP, id, { ...propsOf(SP, id, { ...ctx, spider: true }), relPriority: '3' }, { ...ctx, spider: true }).notCarried.includes('relPriority'), 'on a Spider project the source does not carry it: reported');
ok(engineGated(r1.project, id).find(g => g.key === 'relPriority').value === '2', 'the "engine support off" chip shows the edited value');

section('target dates');
const t1 = applyProps(P0, id, { ...propsOf(P0, id, ctx), targetStart: '2024-08-01', targetFin: '2024-07-31' }, ctx);
ok(t1.errors.length === 1 && t1.errors[0].field === 'targetFin' && t1.errors[0].msg === 'Target finish is before target start.', 'finish before start: the mock text, on the finish field');
ok(!applyProps(P0, id, { ...propsOf(P0, id, ctx), targetStart: '2024-08-01', targetFin: '2024-08-01' }, ctx).errors.length, 'the same day is allowed');

section('target times');
const tt = applyProps(P0, id, { ...propsOf(P0, id, ctx), targetStart: '2024-08-01', targetStartT: '08:00', targetFin: '2024-08-02', targetFinT: '17:00' }, ctx), tg = propsOf(tt.project, id, ctx);
ok(!tt.errors.length && tg.targetStartT === '08:00' && tg.targetFinT === '17:00' && tg.targetStart === '2024-08-01' && tg.targetFin === '2024-08-02', 'time of day stored beside the day, read back');
const sd = applyProps(P0, id, { ...propsOf(P0, id, ctx), targetStart: '2024-08-01', targetStartT: '17:00', targetFin: '2024-08-01', targetFinT: '08:00' }, ctx);
ok(sd.errors.length === 1 && sd.errors[0].field === 'targetFin' && sd.errors[0].msg === 'Target finish is before target start.', 'same day, finish time before start time: the same error');
ok(!applyProps(P0, id, { ...propsOf(P0, id, ctx), targetStart: '2024-08-01', targetStartT: '08:00', targetFin: '2024-08-01', targetFinT: '17:00' }, ctx).errors.length, 'same day, finish after start: allowed');
ok(applyProps(P0, id, { ...propsOf(P0, id, ctx), targetStartT: '25:00' }, ctx).errors[0].field === 'targetStartT', 'a time must be hh:mm');
ok(propsOf(applyProps(tt.project, id, { ...tg, targetStartT: '' }, ctx).project, id, ctx).targetStartT === '', 'a blank time clears it');
ok(applyProps({ ...P0, spiderSource: SP.spiderSource }, id, { ...propsOf(P0, id, { ...ctx, spider: true }), targetFinT: '17:00' }, { ...ctx, spider: true }).notCarried.includes('targetFinT'), 'on a Spider project the time stays on the day grid: reported');

section('productivity (Data page)');
{ const f = { req: { a: '2', b: '0' }, asg: { a: { prod: '100', load: '50' }, b: { prod: '9', load: '100' } } };
  eq(prodOf(f), { total: 100, single: 'a' }, 'sum of Prod x Number x Load / 100 over the assigned resources; one assignment: editable');
  eq(prodSet(f, '305').a.prod, '305', 'typed total 305 = Prod x 2 x 50 % -> Prod 305');
  ok(prodSet({ ...f, req: { a: '2', b: '1' } }, '5') === null && prodOf({ ...f, req: { a: '2', b: '1' } }).single === null, 'two assignments: not editable here');
  ok(prodSet({ req: {}, asg: {} }, '5') === null && prodSet(f, '') === null && prodSet(f, '-1') === null, 'none assigned / blank / negative: not set'); }

section('risk codes');
eq(riskCodes(P0), [], 'no risks table: no codes');
const PR = { ...P0, ext: { ...(P0.ext || {}), F13: { tables: { risks: { fields: ['Code', 'Name'], rows: [['R-GRD', 'Ground'], ['R-WET', 'Weather'], ['R-GRD', 'dup'], ['', 'blank']] } } } } };
eq(riskCodes(PR), ['R-GRD', 'R-WET'], 'codes of the carried risks table, unique, blanks dropped');
eq(riskCodes({ ...P0, ext: { F13: { tables: { risks: { fields: ['Id', 'Name'], rows: [['x1', 'a']] } } } } }), ['x1'], 'ASSUMED: the first column when none is named Code');

section('edition gate (ASSUMED)');
eq(PRO_KINDS, ['Switch', 'Trigger'], 'Switch and Trigger');
ok(kindLocked('Switch', 'free') && kindLocked('Trigger', 'lite') && !kindLocked('Switch', 'pro') && !kindLocked('Switch', 'open') && !kindLocked('Duration', 'free'), 'Free and Lite lock them, nothing else is locked');

console.log('test-f01-data: ' + n + ' checks passed');
