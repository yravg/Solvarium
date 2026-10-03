// Cluster c01 (activity and data editing): pure logic of F01 properties, F09 table engine, F20 layouts, F24 filters, F26 bulk edits,
// F49 user fields and formulas. Hand-computed expectations on the Riverside demo; scheduling numbers cross-checked with engine.solveCPM.
// Usage: node scripts/test-ws-c01.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { checkCode, activityState, propsOf, applyProps, renameActivity, pagesFor, calculatedOf, PAGE_IDS } from '../src/workspace/logic/activityProps.js';
import { nextActivityId, defaultNewActivity, dayOfIso, isoOfDay, workDaysBetween, withHorizon } from '../src/workspace/logic/projectEdit.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const section = (s) => console.log('  ' + s);
const P0 = E.buildConstruction();
const DAY0 = Date.UTC(2024, 6, 15); // Riverside day 0 = Mon 15-Jul-2024 (the app's default start date)
const ctx = { E, day0: DAY0 };
const solve = (p) => { const r = E.solveCPM(p); assert.ok(r.ok, r.error); return r; };
const base = solve(P0);

// ---------------------------------------------------------------- F01 activity properties
section('F01 activity properties');
ok(checkCode('4.3.1', P0, 'A4').ok, 'dotted code 4.3.1 accepted');
ok(checkCode('A-4_b#1', P0, 'A4').ok, 'letters digits # _ - accepted');
ok(checkCode('x$%&@~', P0, 'A4').ok, '$ % & @ ~ accepted');
eq(checkCode('A 4', P0, 'A4').key, 'space', 'space rejected');
const dup = checkCode('A7', P0, 'A4');
ok(dup.key === 'dup' && /Piling — zone A/.test(dup.reason), 'duplicate names the activity that holds the code');
ok(checkCode('A4', P0, 'A4').ok, 'own code is not a duplicate');
eq(checkCode('A/1', P0, 'A4').key, 'char', 'slash rejected');
eq(checkCode('4..1', P0, 'A4').key, 'dots', 'empty dotted segment rejected');
eq(checkCode('', P0, 'A4').key, 'empty', 'empty rejected');

eq(nextActivityId(P0), 'A31', 'next id follows the A-pattern');
const neu = defaultNewActivity(P0);
ok(neu.id === 'A31' && neu.dur === 5 && neu.cal === 'wd5' && !neu.cstr && !neu.kind, 'default new activity: A31, 5 wd, Duration, ASAP');
eq(defaultNewActivity({ ...P0, defaultDur: 3 }).dur, 3, 'project default duration wins');
eq(nextActivityId({ activities: [{ id: 'J001' }, { id: 'J009' }] }), 'J010', 'zero padded ids keep their width');

const st = (a, p) => activityState(a, p || P0).key;
eq(st({ id: 'x' }), 'notStarted', 'not started');
eq(st({ status: 'Active', actStart: 0 }), 'inProgress', 'in progress');
eq(st({ status: 'Complete', actStart: 0, actFinish: 3 }), 'completed', 'completed');
eq(st({ cancelled: true }), 'cancelled', 'cancelled');
eq(st({ status: 'Active', actStart: 0, suspendDay: 2 }, { dataDate: 5 }), 'interrupted', 'interrupted when suspended before the data date');
eq(st({ status: 'Active', actStart: 0, suspendDay: 2, resumeDay: 4 }, { dataDate: 5 }), 'inProgress', 'resumed = in progress again');

eq(dayOfIso('2024-07-22', DAY0), 7, 'ISO -> day index');
eq(isoOfDay(7, DAY0), '2024-07-22', 'day index -> ISO');
eq(workDaysBetween(P0.calendars.wd5, 0, 10), 8, 'Mon..Wed next week = 8 working days');

const f0 = propsOf(P0, 'A4', ctx);
ok(f0.name === 'Bulk excavation — zone A' && f0.dur === '8' && f0.dph === 'Duration' && f0.cal === 'wd5' && f0.req.EXC === '2' && f0.req.LAB === '3', 'A4 form');
ok(f0.crashCut === '2' && f0.crashCost === '1800' && f0.typeCode === 'EXC', 'A4 crash and type code');
eq(applyProps(P0, 'A4', f0, ctx).changed, [], 'an untouched form changes nothing');

{ // duration on the critical path: +2 wd on the project (A4 has TF 0)
  ok(base.TF.A4 === 0, 'A4 is critical in the demo');
  const r = applyProps(P0, 'A4', { ...f0, dur: '10' }, ctx); const c = solve(r.project);
  ok(r.errors.length === 0 && c.makespanWd === base.makespanWd + 2, 'A4 8 -> 10 wd moves the finish by 2 wd (' + base.makespanWd + ' -> ' + c.makespanWd + ')');
  ok(r.project.activities.find(a => a.id === 'A4').crash.maxCut === 2, 'other fields ride along');
  ok(P0.activities.find(a => a.id === 'A4').dur === 8, 'input project never mutated');
}
{ // Start [NET] = SNET, Finish [NLT] = FNLT (inclusive last day shown, exclusive stored)
  const f = propsOf(P0, 'A2', ctx);
  const r = applyProps(P0, 'A2', { ...f, snet: '2024-07-22' }, ctx); const c = solve(r.project);
  ok(c.S.A2 === 7 && r.project.activities.find(a => a.id === 'A2').cstr.type === 'SNET', 'SNET 22-Jul pushes A2 to day 7');
  const r2 = applyProps(P0, 'A2', { ...f, fnlt: '2024-07-19' }, ctx), a2 = r2.project.activities.find(a => a.id === 'A2'); const c2 = solve(r2.project);
  ok(a2.cstr.type === 'FNLT' && a2.cstr.day === 5 && c2.LF.A2 === 5, 'FNLT 19-Jul (Friday) caps the late finish at day 5');
  eq(propsOf(r2.project, 'A2', ctx).fnlt, '2024-07-19', 'NLT reads back as the inclusive date');
  ok(applyProps(P0, 'A2', { ...f, snet: '2024-07-22', fnlt: '2024-07-19' }, ctx).errors[0].field === 'fnlt', 'NLT before NET rejected');
  ok(/at most two/.test(applyProps(P0, 'A2', { ...f, snet: '2024-07-22', fnlt: '2024-08-30', alap: true }, ctx).errors[0].msg), 'three constraints rejected');
  const r3 = applyProps(P0, 'A2', { ...f, alap: true }, ctx); const c3 = solve(r3.project);
  ok(r3.project.activities.find(a => a.id === 'A2').cstr.type === 'ALAP' && c3.ok, 'ALAP stored as the engine constraint');
  const mso = { ...P0, activities: P0.activities.map(a => (a.id === 'A2' ? { ...a, cstr: { type: 'MSO', day: 0 } } : a)) };
  const r4 = applyProps(mso, 'A2', { ...propsOf(mso, 'A2', ctx), fnlt: '2024-08-30' }, ctx).project.activities.find(a => a.id === 'A2');
  ok(r4.cstr.type === 'MSO' && r4.cstr2.type === 'FNLT', 'an imported constraint (MSO) is kept beside the new NLT');
}
{ // actual dates
  const f = propsOf(P0, 'A2', ctx);
  ok(/after the data date/.test(applyProps(P0, 'A2', { ...f, factStart: '2024-07-15' }, ctx).errors[0]?.msg || '') === false, 'FactStart on the data date (day 0) is allowed');
  const pd = { ...P0, dataDate: 3 };
  const r = applyProps(pd, 'A2', { ...propsOf(pd, 'A2', ctx), factStart: '2024-07-15' }, ctx), a2 = r.project.activities.find(a => a.id === 'A2');
  ok(a2.status === 'Active' && a2.actStart === 0 && a2.remain === 2, 'FactStart 15-Jul, data date day 3: in progress, 5 - 3 = 2 wd remaining');
  eq(activityState(a2, pd).key, 'inProgress', 'derived state in progress');
  ok(solve(r.project).ok, 'progressed schedule solves');
  const r2 = applyProps(pd, 'A2', { ...propsOf(pd, 'A2', ctx), factStart: '2024-07-15', factFin: '2024-07-16' }, ctx), b2 = r2.project.activities.find(a => a.id === 'A2');
  ok(b2.status === 'Complete' && b2.actFinish === 2, 'FactFin 16-Jul stored exclusive (day 2): completed');
  eq(propsOf(r2.project, 'A2', ctx).factFin, '2024-07-16', 'FactFin reads back inclusive');
  ok(/after the data date/.test(applyProps(pd, 'A2', { ...propsOf(pd, 'A2', ctx), factStart: '2024-07-22' }, ctx).errors[0].msg), 'FactStart after the data date rejected');
  ok(/needs an actual start/.test(applyProps(pd, 'A2', { ...propsOf(pd, 'A2', ctx), factFin: '2024-07-16' }, ctx).errors[0].msg), 'FactFin without FactStart rejected');
}
{ // code rename: links follow
  const r = applyProps(P0, 'A4', { ...f0, code: '4.3.1' }, ctx), p = r.project;
  ok(!p.activities.some(a => a.id === 'A4') && p.activities.find(a => a.id === 'A6').preds.some(l => l.id === '4.3.1' && l.type === 'SS' && l.lag === 3), 'A6 now links 4.3.1 SS+3');
  ok(p.activities.find(a => a.id === 'A7').preds[0].id === '4.3.1', 'A7 follows the rename');
  eq(solve(p).makespanWd, base.makespanWd, 'a rename does not move the schedule');
  ok(/already used/.test(applyProps(P0, 'A4', { ...f0, code: 'A7' }, ctx).errors[0].msg), 'duplicate code blocked on apply');
  ok(/Spider source/.test(applyProps(P0, 'A4', { ...f0, code: 'Z9' }, { ...ctx, spider: true }).errors[0].msg), 'Spider project: rename blocked with the reason');
  const withUf = { ...P0, ext: { F49: { fields: [{ code: 'X' }], values: { A4: { X: 1 } } } } };
  ok(renameActivity(withUf, 'A4', 'Q4').ext.F49.values.Q4.X === 1, 'user-field values follow a rename');
}
{ // type, resources, crash, links
  ok(applyProps(P0, 'A4', { ...f0, dph: 'Milestone' }, ctx).project.activities.find(a => a.id === 'A4').dur === 0, 'Milestone = 0 duration');
  ok(applyProps(P0, 'A4', { ...f0, dph: 'Hammock' }, ctx).project.activities.find(a => a.id === 'A4').kind === 'LOE', 'Hammock = level of effort');
  const r = applyProps(P0, 'A4', { ...f0, req: { ...f0.req, LAB: '5', EXC: '' } }, ctx), a4 = r.project.activities.find(a => a.id === 'A4');
  ok(a4.req.LAB === 5 && !('EXC' in a4.req), 'demand edit: LAB 5, EXC cleared');
  ok(/longer than the duration/.test(applyProps(P0, 'A4', { ...f0, crashCut: '9' }, ctx).errors[0].msg), 'crash cut longer than the duration rejected');
  const r2 = applyProps(P0, 'A6', { ...propsOf(P0, 'A6', ctx), preds: [{ id: 'A4', type: 'FS', lag: '0' }] }, ctx);
  ok(solve(r2.project).S.A6 === base.F.A4, 'A6 SS+3 -> FS: starts when A4 finishes');
  ok(applyProps(P0, 'A6', { ...propsOf(P0, 'A6', ctx), preds: [{ id: 'NOPE', type: 'FS', lag: '0' }] }, ctx).errors.length === 1, 'unknown predecessor rejected');
  ok(applyProps(P0, 'A4', { ...f0, dur: '2.5' }, ctx).errors[0].field === 'dur', 'fractional days rejected on the day grid');
  const r3 = applyProps(P0, 'A4', { ...f0, shortName: 'EXC-A', priority: '500', volume: '6400', volUnit: 'm3', color: '#D9482B', notes: 'Wet season risk', scalable: true }, ctx);
  const a = r3.project.activities.find(x => x.id === 'A4');
  ok(a.shortName === 'EXC-A' && a.priority === 500 && a.volume === 6400 && a.volUnit === 'm3' && a.color === '#D9482B' && a.notes === 'Wet season risk' && a.scalable === true, 'Data-page fields stored on the activity');
  ok(applyProps(P0, 'A4', { ...f0, priority: '500' }, { ...ctx, spider: true }).notCarried.includes('priority'), 'Spider project: priority named as not carried');
}
{
  const pages = pagesFor(P0, 'A4', P0.ext);
  ok(pages.length === 14 && pages.map(p => p.id).join() === PAGE_IDS.join(), '14 pages');
  const av = Object.fromEntries(pages.map(p => [p.id, p.available]));
  ok(av.resources && av.costs && !av.materials && !av.materialSets && !av.userFields, 'Riverside: resources and costs yes; materials, material sets, user fields no');
  ok(pagesFor(P0, 'A4', { F49: { fields: [{ code: 'X' }] } }).find(p => p.id === 'userFields').available, 'user fields page when F49 defines fields');
  const c = calculatedOf(P0, base, 'A4');
  ok(c.TF === 0 && c.critical && c.S === base.S.A4 && c.FF === 0, 'calculated data of A4 from the CPM');
  const c5 = calculatedOf(P0, base, 'A5');
  ok(c5.TF === base.TF.A5 && c5.TF > 0 && !c5.critical, 'A5 has float');
}
{ // horizon grows with longer durations (the Data tab rule)
  const long = { ...P0, activities: P0.activities.map(a => (a.id === 'A29' ? { ...a, dur: 200 } : a)) };
  const g = withHorizon(E, long, P0);
  ok(g.horizon > P0.horizon && solve(g).ok, 'horizon grown for a longer chain');
  ok(withHorizon(E, P0, P0) === P0, 'unchanged project keeps its horizon');
}

{ // SP-05-53: the Data tab's Apply writes only the cells that changed; every other activity and calendar field rides along
  const { dataTabActions, draftOf } = await import('../src/state/dataTab.js');
  const rich = applyProps(P0, 'A4', { ...f0, shortName: 'EXC-A', priority: '500', volume: '6400', volUnit: 'm3', color: '#D9482B', notes: 'n', scalable: true, snet: '2024-07-29' }, ctx).project;
  const holiday = { ...rich, calendars: { ...rich.calendars, wd5: E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], 0, rich.horizon, { nonWorkDays: [24] }) } };
  const app = { E, project: holiday, state: { draft: null, anim: {}, dragLab: {}, editRev: 0, convRev: 0, datasetKey: 'construction' }, _undo: { before: 0 },
    setState(o) { Object.assign(this.state, typeof o === 'function' ? o(this.state) : o); }, snapUndo() {}, toastUndo() {}, span: (r) => r.makespanWd, unit: () => 'wd',
    spiderRunOf: () => null, spiderSyncEdit: (p) => p, stopLoop() {}, parityStale() {}, spiderOn: () => false, pushUpdate() {} };
  Object.assign(app, dataTabActions);
  const d = draftOf(holiday); d.activities.find(a => a.id === 'A5').dur = '9'; app.state.draft = d;
  app.applyDraft();
  const a4 = app.project.activities.find(a => a.id === 'A4');
  ok(app.project.activities.find(a => a.id === 'A5').dur === 9, 'Data Apply wrote the edited cell');
  ok(a4.shortName === 'EXC-A' && a4.priority === 500 && a4.volume === 6400 && a4.color === '#D9482B' && a4.notes === 'n' && a4.scalable && a4.cstr.type === 'SNET' && a4.codes[1] === 'EXC', 'Data Apply kept every other activity field');
  ok(app.project.calendars.wd5.exceptions.includes(24), 'Data Apply kept the calendar exception');
}

{ // SP-05-19 / SP-05-20: Spider StartDir / FinDir arrive as NET / NLT, FactStart / FactFin ride along on the activity
  const { readSpider } = await import('../src/io/spider.js').then(m => ({ readSpider: m.spiderToProject }));
  const { build, act, link, sd } = await import('./spider-synth.mjs');
  const r = readSpider(build({ acts: [act('A', 16, { StartDir: sd(2024, 1, 3, 8), FactStart: sd(2024, 1, 3, 8) }), act('B', 8, { FinDir: sd(2024, 1, 12, 17), FactFin: sd(2024, 1, 4, 17) })], links: [link('A', 'B')] }));
  const a = r.project.activities.find(x => x.id === 'A'), b = r.project.activities.find(x => x.id === 'B');
  const day0 = Date.UTC(2024, 0, 1);
  ok(propsOf(r.project, 'A', { day0 }).snet === '2024-01-03' && propsOf(r.project, 'B', { day0 }).fnlt === '2024-01-12', 'StartDir / FinDir show as Start [NET] / Finish [NLT]');
  ok(a.spider.factStart === sd(2024, 1, 3, 8) && b.spider.factFin === sd(2024, 1, 4, 17), 'FactStart / FactFin kept from the Spider file');
}

// ---------------------------------------------------------------- F49 formula language
section('F49 formula language and user fields');
{
  const F = await import('../src/workspace/logic/formula.js');
  const v = (t, vars = {}, extra = {}) => { const r = F.run(t, { get: (k) => (k in vars ? vars[k] : new Error('unknown field ' + k)), ...extra }); assert.ok(r.ok, t + ': ' + JSON.stringify(r.error)); return r.value; };
  const e = (t, vars = {}, opts) => { const r = F.run(t, { get: (k) => vars[k] }, opts); assert.ok(!r.ok, t + ' should fail'); return r.error; };
  eq(v('1 + 2 * 3'), 7, 'precedence * over +');
  eq(v('(1 + 2) * 3'), 9, 'parentheses');
  eq(v('2 ^ 3 ^ 2'), 512, 'power is right-associative');
  eq(v('-2 ^ 2'), -4, 'power binds tighter than the sign');
  eq(v('10 - 4 - 3'), 3, 'minus is left-associative');
  eq(v('7 / 2'), 3.5, 'division');
  eq(v('1 + 2 < 4 and 3 > 2'), true, 'comparison below arithmetic, and below comparison');
  eq(v('1 = 1 or 1 / 0 = 1'), true, 'or short-circuits');
  eq(v('not 1 > 2'), true, 'not over a comparison');
  eq(v('if(A >= 900, 3, if(A >= 300, 2, 1))', { A: 300 }), 2, 'nested if');
  eq(v('mod(-7, 3)'), 2, 'mod is floored');
  eq(v('round(2.345, 2) + abs(-1) + max(1, 5, 3) + min(4, 2)'), 2.35 + 1 + 5 + 2, 'functions');
  eq(v('adddays("2024-07-15", 7)'), '2024-07-22', 'adddays');
  eq(v('diffdays("2024-07-15", "2024-08-01")'), 17, 'diffdays');
  eq(v('concat(upper(left("excavation", 3)), "-", len("ab"))'), 'EXC-2', 'text functions');
  eq(v('"a" & 1'), 'a1', '& joins text');
  eq(v('COD_US030 × COD_US040', { COD_US030: '10', COD_US040: '30' }), 300, 'x sign and enum text values multiply as numbers');
  eq(v('X = "05"', { X: '5' }), true, 'numeric text compares as numbers');
  eq(v('DurSum[Code, "Groundworks"]', {}, { agg: (k, f, s) => (k === 'Sum' && f === 'Duration' && s === 'Groundworks' ? 66 : NaN) }), 66, 'Spider aggregate spelling DurSum[Code, "Phase"]');
  eq(v('Sum[Duration] / Count[Duration]', {}, { agg: (k) => (k === 'Sum' ? 30 : 3) }), 10, 'Sum[] and Count[]');
  const err1 = e('if(COD_US050 >= 900, 3, if(COD_US050 >= 300, 2, ', { COD_US050: 1 });
  ok(err1.pos === 49 && /expected a value or "\)"/.test(err1.message), 'error position at the end of the text (' + err1.pos + ': ' + err1.message + ')');
  ok(e('1 +* 2').pos === 4, 'position of the bad token');
  ok(/unknown field Foo/.test(F.compile('Foo + 1', { fields: ['Bar'] }).error.message), 'unknown field named');
  ok(F.compile('Foo + 1', { fields: ['Bar'] }).error.pos === 1, 'unknown field position');
  ok(/unknown function/.test(e('frob(1)').message), 'unknown function');
  ok(/takes 2/.test(e('mod(1)').message), 'arity checked');
  ok(/division by zero/.test(e('1 / (2 - 2)').message), 'division by zero');
  ok(/not closed/.test(e('"abc').message), 'unclosed text');
  ok(/unexpected character/.test(e('1 # 2').message), 'bad character');
  ok(/not a number/.test(e('X * 2', { X: 'abc' }).message), 'text in arithmetic');
  eq(F.fieldCycles([{ code: 'COD_US070', formula: 'COD_US080 + 1' }, { code: 'COD_US080', formula: 'COD_US070 * 2' }, { code: 'B', formula: 'Duration' }]), [['COD_US070', 'COD_US080', 'COD_US070']], 'cycle path');
  eq(F.fieldCycles([{ code: 'X', formula: 'Sum[X] + 1' }]), [['X', 'X']], 'an aggregate over itself is a cycle');
  eq(F.fieldCycles([{ code: 'A', formula: 'B' }, { code: 'B', formula: 'Duration' }]), [], 'no cycle');
  eq(F.evalOrder([{ code: 'A', formula: 'B + C' }, { code: 'B', formula: 'C' }, { code: 'C', formula: '1' }]).order, ['C', 'B', 'A'], 'dependency order');
  const src = 'eval("1")'; ok(!F.compile(src).ok, 'eval is just an unknown function'); ok(!F.compile('constructor.constructor("x")()').ok, 'no property access');
}
{ // TAM worked example on synthetic rows (the users table of the PRD with synthetic names)
  const U = await import('../src/workspace/logic/userFields.js');
  const users = [['U1', 'Sponsor', '10', '30'], ['U2', 'Site manager', '30', '30'], ['U3', 'Consent officer', '05', '03'], ['U4', 'Package lead', '10', '10']];
  let p = { name: 'TAM', defaultCal: 'wd5', calendars: P0.calendars, resources: [], activities: users.map(([id, name]) => ({ id, name, dur: 0, preds: [], req: {} })) };
  const enumOf = (vals) => vals.map(x => ({ value: x, label: x }));
  for (const f of [
    { code: 'COD_US030', name: 'Interest', type: 'enum', options: enumOf(['30', '10', '05', '03', '01']) },
    { code: 'COD_US040', name: 'Authority', type: 'enum', options: enumOf(['30', '10', '05', '03', '01']) },
    { code: 'COD_US050', name: 'Score', type: 'number', byFormula: true, formula: 'COD_US030 × COD_US040', sumToPhase: 'sum' },
    { code: 'COD_US060', name: 'Class', type: 'number', byFormula: true, formula: 'if(COD_US050 >= 900, 3, if(COD_US050 >= 300, 2, if(COD_US050 >= 100, 4, 1)))' },
    { code: 'COD_SIG01', name: 'Signal', type: 'signal', byFormula: true, formula: 'COD_US060', options: [{ value: '1', label: 'M', color: 'yellow' }, { value: '2', label: 'S', color: 'green' }, { value: '3', label: 'C', color: 'red' }, { value: '4', label: 'I', color: 'blue' }] },
  ]) { ok(U.checkField(f, [...U.extOf(p).fields, f]).length === 0, f.code + ' valid'); p = U.saveField(p, f); }
  for (const [id, , i, au] of users) { p = U.setUserValue(p, id, 'COD_US030', i); p = U.setUserValue(p, id, 'COD_US040', au); }
  const t = U.computeTable(p, {});
  eq(users.map(([id]) => t.values.get(id).COD_US050), [300, 900, 15, 100], 'COD_US050 = 300 / 900 / 15 / 100');
  eq(users.map(([id]) => t.values.get(id).COD_US060), [2, 3, 1, 4], 'COD_US060 nested if = 2 / 3 / 1 / 4');
  const sig = U.extOf(p).fields.find(f => f.code === 'COD_SIG01');
  eq(users.map(([id]) => U.display(sig, t.values.get(id).COD_SIG01)), ['2 S', '3 C', '1 M', '4 I'], 'signal labels');
  eq(U.signalOf(sig, 3).color, 'red', 'signal colour');
  ok(JSON.parse(JSON.stringify(p.ext)).F49.fields.length === 5, 'definitions are plain JSON (saved with the version)');
  const cyc = { code: 'COD_US070', name: 'x', type: 'number', byFormula: true, formula: 'COD_US080 + 1' };
  const p2 = U.saveField(U.saveField(p, { code: 'COD_US080', name: 'y', type: 'number', byFormula: true, formula: 'COD_US070 * 2' }), cyc);
  ok(/Cycle: COD_US070 → COD_US080 → COD_US070/.test(U.checkField(cyc, U.extOf(p2).fields)[0].msg), 'cycle message names the path');
  ok(/Cycle/.test(U.computeTable(p2, {}).values.get('U1').COD_US070.message), 'a field on a cycle is not evaluated');
  eq(U.computeTable(p2, {}).values.get('U1').COD_US050, 300, 'other fields still evaluate beside a cycle');
  const bad = { code: 'Z', name: 'z', type: 'number', byFormula: true, formula: 'if(COD_US050 >= 900, 3, if(COD_US050 >= 300, 2, ' };
  ok(/^Error at position 49: expected a value or "\)"/.test(U.checkField(bad, [...U.extOf(p).fields, bad])[0].msg), 'definition error with position');
  ok(/standard field/.test(U.checkField({ code: 'Duration', name: 'd', type: 'number' }, [])[0].msg), 'standard names are reserved');
}
{ // user fields on the Riverside demo: standard fields, roll-up to phases, batch fill, change values, migration
  const U = await import('../src/workspace/logic/userFields.js');
  const mig = U.codesToMigrate(P0);
  ok(mig.codes.length === 7 && mig.activities === 15, 'Riverside soft codes: 7 codes on 15 activities');
  let p = U.migrateCodes(P0);
  const disc = U.extOf(p).fields[0];
  ok(disc.code === 'Discipline' && disc.type === 'enum' && disc.options.some(o => o.value === 'Excavation'), 'migrated to enum Discipline');
  ok(U.extOf(p).values.A4.Discipline === 'Excavation' && p.activities.find(a => a.id === 'A4').codes[0] === 'excavation', 'values set, soft codes kept');
  p = U.saveField(p, { code: 'Rate', name: 'Unit rate', type: 'number' });
  p = U.saveField(p, { code: 'Factor', name: 'Factor', type: 'number' });
  p = U.saveField(p, { code: 'CostComp', name: 'Cost component', type: 'number', byFormula: true, formula: 'Volume * Rate * Factor', role: 'cost' });
  p = U.saveField(p, { code: 'Sw', name: 'Switch', type: 'number', byFormula: true, formula: 'if(Volume > 6000, 1, 0)', role: 'switch' });
  p = U.saveField(p, { code: 'DurX', name: 'Dur x2', type: 'number', byFormula: true, formula: 'Duration * 2', sumToPhase: 'sum' });
  p = U.saveField(p, { code: 'Late', name: 'Late start', type: 'date', byFormula: true, formula: 'adddays(Start, TotalFloat)' });
  p = U.saveField(p, { code: 'PhaseDur', name: 'Phase duration', type: 'number', byFormula: true, formula: 'Sum[Duration]' });
  p = { ...p, activities: p.activities.map(a => (a.id === 'A4' ? { ...a, volume: 6400 } : a)) };
  p = U.setUserValue(U.setUserValue(p, 'A4', 'Rate', '1.8'), 'A4', 'Factor', '1.15');
  const t = U.computeTable(p, { cpm: base, day0: DAY0 }), a4 = t.values.get('A4');
  eq(a4.CostComp, 13248, 'cost component 6,400 x 1.80 x 1.15 = 13,248');
  eq(a4.Sw, 1, 'switch state on (volume > 6000)');
  eq(t.values.get('A5').Sw, 0, 'switch off on A5');
  eq(a4.Late, isoOfDay(base.S.A4 + base.TF.A4, DAY0), 'date formula over Start and TotalFloat');
  eq(a4.PhaseDur, 8 + 7 + 6 + 9 + 8 + 7 + 6 + 5 + 6 + 6, 'Sum[Duration] over the Groundworks phase = 68');
  const roll = U.rollup(p, t, 'DurX', 'sum');
  eq(roll.get('Groundworks & foundations'), 136, 'roll-up to the phase: 2 x 68');
  const fp = U.fillPreview(p, 'Rate', 'if(Critical, 2, 1)', ['A4', 'A5'], { cpm: base, day0: DAY0 });
  ok(fp.ok && fp.rows.length === 2 && fp.rows[0].after === 2 && fp.rows[1].after === 1 && fp.rows[0].before === 1.8, 'batch fill preview for the filter: A4 critical 2, A5 1');
  const pf = U.fillApply(p, 'Rate', fp.rows);
  ok(U.extOf(pf).values.A4.Rate === '2' && U.extOf(pf).values.A5.Rate === '1' && !U.extOf(pf).values.A6?.Rate, 'batch fill wrote only the filtered rows');
  ok(!U.fillPreview(p, 'Rate', 'Rate + 1', null, {}).ok, 'a fill cannot read its own column');
  eq(U.changePreview(p, 'Discipline', 'Excavation').map(r => r.id), ['A4', 'A5'], 'change values preview: A4 A5');
  const pc = U.changeApply(p, 'Discipline', 'Excavation', 'Earthworks');
  ok(U.extOf(pc).values.A5.Discipline === 'Earthworks' && U.extOf(pc).fields[0].options.some(o => o.value === 'Earthworks') && !U.extOf(pc).fields[0].options.some(o => o.value === 'Excavation'), 'values changed everywhere, enum option renamed');
  const rows = U.userFieldRows(p, 'A4', { cpm: base, day0: DAY0 });
  ok(rows.find(r => r.code === 'Discipline').display === 'Excavation' && rows.find(r => r.code === 'CostComp').role === 'cost', 'property-sheet rows for A4');
  ok(U.setRename(p, 'Duration', { alt: 'Duração', short: 'Dur' }).ext.F49.renames.Duration.short === 'Dur', 'standard-field rename stored');
  ok(U.removeField(p, 'Rate').ext.F49.values.A4.Rate === undefined, 'remove field drops its values');
}

console.log('test-ws-c01: ' + n + ' checks passed');
