// Cluster c01 (activity and data editing): pure logic of F01 properties, F09 table engine, F20 layouts, F24 filters, F26 bulk edits,
// F49 user fields and formulas. Hand-computed expectations on the Riverside demo; scheduling numbers cross-checked with engine.solveCPM.
// Usage: node scripts/test-ws-c01.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { checkCode, activityState, propsOf, applyProps, renameActivity, pagesFor, calculatedOf, PAGE_IDS } from '../src/workspace/logic/activityProps.js';
import { nextActivityId, defaultNewActivity, dayOfIso, isoOfDay, workDaysBetween, withHorizon } from '../src/workspace/logic/projectEdit.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; if (process.env.VERBOSE) console.log('    ' + m); };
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
  { // SP-05-16: Type DPH offers Productivity (F01 select and Type column); leaving it restores a plain Duration
    const pr = applyProps(P0, 'A4', { ...f0, dph: 'Productivity' }, ctx), a4p = pr.project.activities.find(a => a.id === 'A4');
    ok(!pr.errors.length && a4p.dph === 'Productivity' && a4p.dur === 8 && !a4p.kind && propsOf(pr.project, 'A4', ctx).dph === 'Productivity', 'F01 Type Productivity: stored, keeps the duration, read back');
    const back = applyProps(pr.project, 'A4', { ...propsOf(pr.project, 'A4', ctx), dph: 'Duration' }, ctx).project.activities.find(a => a.id === 'A4');
    ok(!('dph' in back) && !('durH' in back), 'back to Duration clears the Productivity marks');
  }
  const r = applyProps(P0, 'A4', { ...f0, req: { ...f0.req, LAB: '5', EXC: '' } }, ctx), a4 = r.project.activities.find(a => a.id === 'A4');
  ok(a4.req.LAB === 5 && !('EXC' in a4.req), 'demand edit: LAB 5, EXC cleared');
  ok(/longer than the duration/.test(applyProps(P0, 'A4', { ...f0, crashCut: '9' }, ctx).errors[0].msg), 'crash cut longer than the duration rejected');
  const r2 = applyProps(P0, 'A6', { ...propsOf(P0, 'A6', ctx), preds: [{ id: 'A4', type: 'FS', lag: '0' }] }, ctx);
  ok(solve(r2.project).S.A6 === base.F.A4, 'A6 SS+3 -> FS: starts when A4 finishes');
  ok(applyProps(P0, 'A6', { ...propsOf(P0, 'A6', ctx), preds: [{ id: 'NOPE', type: 'FS', lag: '0' }] }, ctx).errors.length === 1, 'unknown predecessor rejected');
  ok(applyProps(P0, 'A4', { ...f0, dur: '2.5' }, ctx).errors[0].field === 'dur', 'fractional days rejected on the day grid');
  const r3 = applyProps(P0, 'A4', { ...f0, shortName: 'EXC-A', priority: '500', volume: '6400', volUnit: 'm3', color: '#C2410C', notes: 'Wet season risk', scalable: true }, ctx);
  const a = r3.project.activities.find(x => x.id === 'A4');
  ok(a.shortName === 'EXC-A' && a.priority === 500 && a.volume === 6400 && a.volUnit === 'm3' && a.color === '#C2410C' && a.notes === 'Wet season risk' && a.scalable === true, 'Data-page fields stored on the activity');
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
  const rich = applyProps(P0, 'A4', { ...f0, shortName: 'EXC-A', priority: '500', volume: '6400', volUnit: 'm3', color: '#C2410C', notes: 'n', scalable: true, snet: '2024-07-29' }, ctx).project;
  const holiday = { ...rich, calendars: { ...rich.calendars, wd5: E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], 0, rich.horizon, { nonWorkDays: [24] }) } };
  const app = { E, project: holiday, state: { draft: null, anim: {}, dragLab: {}, editRev: 0, convRev: 0, datasetKey: 'construction' }, _undo: { before: 0 },
    setState(o) { Object.assign(this.state, typeof o === 'function' ? o(this.state) : o); }, snapUndo() {}, toastUndo() {}, span: (r) => r.makespanWd, unit: () => 'wd',
    spiderRunOf: () => null, spiderSyncEdit: (p) => p, stopLoop() {}, parityStale() {}, spiderOn: () => false, pushUpdate() {} };
  Object.assign(app, dataTabActions);
  const d = draftOf(holiday); d.activities.find(a => a.id === 'A5').dur = '9'; app.state.draft = d;
  app.applyDraft();
  const a4 = app.project.activities.find(a => a.id === 'A4');
  ok(app.project.activities.find(a => a.id === 'A5').dur === 9, 'Data Apply wrote the edited cell');
  ok(a4.shortName === 'EXC-A' && a4.priority === 500 && a4.volume === 6400 && a4.color === '#C2410C' && a4.notes === 'n' && a4.scalable && a4.cstr.type === 'SNET' && a4.codes[1] === 'EXC', 'Data Apply kept every other activity field');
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

// ---------------------------------------------------------------- F01 Part A: Data, Resources and Switch / Trigger pages at Spider parity
section('F01 Part A: Data, Resources, Switch / Trigger');
{
  const RM = await import('../src/workspace/logic/resModel.js'), CR = await import('../src/workspace/logic/crews.js');
  const { calcAssignment, engineGated } = await import('../src/workspace/logic/activityProps.js');
  const { build, act, link } = await import('./spider-synth.mjs'), SPI = await import('../src/io/spider.js');
  const A = (p, id) => p.activities.find(a => a.id === id);
  const actRow = (p, id) => p.spiderSource.activities.find(r => String(r.Code) === id);
  const f4 = propsOf(P0, 'A4', ctx);

  // Type list: six types
  { const r = applyProps(P0, 'A4', { ...f4, dph: 'Switch' }, ctx), a = A(r.project, 'A4');
    ok(!r.errors.length && a.dph === 'Switch' && a.dur === 0 && a.sw.state === 'Yes' && propsOf(r.project, 'A4', ctx).dph === 'Switch', 'Type Switch: zero duration, state Yes, read back');
    ok(solve(r.project).ok, 'a project with a switch solves');
    const t = applyProps(r.project, 'A4', { ...propsOf(r.project, 'A4', ctx), dph: 'Trigger' }, ctx);
    ok(A(t.project, 'A4').dph === 'Trigger' && A(t.project, 'A4').trig.prob === 30 && propsOf(t.project, 'A4', ctx).trigProb === '30', 'Switch -> Trigger: probability 30 default');
    const back = applyProps(t.project, 'A4', { ...propsOf(t.project, 'A4', ctx), dph: 'Duration', dur: '6' }, ctx);
    ok(propsOf(back.project, 'A4', ctx).dph === 'Duration' && A(back.project, 'A4').dur === 6, 'Trigger -> Duration with a duration');
  }
  // Volume [Remaining]
  { const r = applyProps(P0, 'A4', { ...f4, volume: '100', volDone: '40', volUnit: 'm3' }, ctx), a = A(r.project, 'A4'), g = propsOf(r.project, 'A4', ctx);
    ok(!r.errors.length && a.volume === 100 && a.vol.plan === 100 && a.vol.done === 40 && g.volRem === '60' && g.volDone === '40', 'volume 100, done 40: remaining 60');
    ok(applyProps(P0, 'A4', { ...f4, volume: '10', volDone: '40' }, ctx).errors[0].field === 'volDone', 'done above the plan rejected');
  }
  // target dates, risk code, Monte Carlo flag
  { const r = applyProps(P0, 'A4', { ...f4, targetStart: '2024-07-22', targetFin: '2024-08-02', riskCode: 'R-12', mc: true }, ctx), g = propsOf(r.project, 'A4', ctx);
    ok(!r.errors.length && g.targetStart === '2024-07-22' && g.targetFin === '2024-08-02' && g.riskCode === 'R-12' && g.mc === true, 'target start / finish, risk code, Monte Carlo flag stored and read back');
    ok(applyProps(P0, 'A4', { ...f4, targetStart: '2024-08-02', targetFin: '2024-07-22' }, ctx).errors[0].field === 'targetFin', 'target finish before target start rejected');
    ok(solve(r.project).makespanWd === base.makespanWd, 'target dates do not move the CPM');
  }
  // engine-gated fields are shown, never faked
  { const g = engineGated(P0, 'A4'); eq(g.map(x => x.key), ['split', 'continuous', 'adjust', 'relPriority'], 'four engine-gated fields'); ok(g.every(x => x.engine === 'off'), 'all flagged engine support off'); }
  // Resources: add, remove, Prod / Load / Variable / Team / type key (F11 store on a day-grid project)
  { const g = propsOf(P0, 'A4', ctx);
    ok(g.asg.EXC.load === '100' && g.asg.EXC.prod === '' && g.asg.EXC.variable === false, 'assignment defaults: load 100, no prod, not variable');
    const r = applyProps(P0, 'A4', { ...g, asg: { ...g.asg, EXC: { ...g.asg.EXC, prod: '12.5', load: '80', loadMin: '50', variable: true, numberMin: '1', team: 'T1', typeKey: 'ZEM_EX' } } }, ctx);
    const h = propsOf(r.project, 'A4', ctx).asg.EXC;
    ok(!r.errors.length && h.prod === '12.5' && h.load === '80' && h.loadMin === '50' && h.variable === true && h.numberMin === '1' && h.team === 'T1' && h.typeKey === 'ZEM_EX', 'Prod, Load, LoadMin, Variable, NumberMin, Team, type key stored and read back');
    ok(RM.readAssignments(r.project).rows.find(x => x.key === 'A4|r|EXC').prod === 12.5, 'F11 reads the same value');
    { const e = applyProps(P0, 'A4', { ...g, asg: { ...g.asg, EXC: { ...g.asg.EXC, load: '120' } } }, ctx).errors; ok(e.length === 1 && e[0].field === 'asg.EXC.load' && e[0].key === 'err_load', 'load above 100 % rejected, on the Load field only'); }
    const add = applyProps(P0, 'A4', { ...g, req: { ...g.req, STL: '2' } }, ctx);
    ok(!add.errors.length && A(add.project, 'A4').req.STL === 2 && propsOf(add.project, 'A4', ctx).asg.STL, 'add an assignment (STL x 2)');
    const rm = applyProps(P0, 'A4', { ...g, req: { ...g.req, LAB: '' } }, ctx);
    ok(!('LAB' in A(rm.project, 'A4').req) && !propsOf(rm.project, 'A4', ctx).asg.LAB, 'remove an assignment (LAB)');
    ok(/whole number/.test(applyProps(P0, 'A4', { ...g, req: { ...g.req, EXC: '2.5' } }, ctx).errors[0].msg), 'day grid holds whole units');
    ok(solve(add.project).ok, 'project with the edited assignments solves');
  }
  // Calculate workload / productivity (ASG-002): vol 64 over 8 d x 8 h = 64 h; 1 per unit-hour x 2 units -> workload 50 %; at 100 % load the rate is 0.5 per unit-hour
  { const g = { ...propsOf(P0, 'A4', ctx), volume: '64' }; g.asg = { ...g.asg, EXC: { ...g.asg.EXC, prod: '1' } };
    const w = calcAssignment(P0, 'A4', g, 'EXC', 'workload'); ok(w.ok && Math.abs(w.value - 50) < 1e-9, 'Calculate workload = 50 % (' + w.value + ')');
    const p = calcAssignment(P0, 'A4', g, 'EXC', 'productivity'); ok(p.ok && Math.abs(p.value - 0.5) < 1e-9, 'Calculate productivity = 0.5 per unit-hour (' + p.value + ')');
    ok(!calcAssignment(P0, 'A4', { ...g, volume: '' }, 'EXC', 'workload').ok, 'no volume: nothing to calculate');
  }
  // crews
  { const c = CR.addCrew(P0, { code: 'CRW1', name: 'Dig crew', members: [{ kind: 'R', code: 'EXC', units: 1, load: 100 }, { kind: 'R', code: 'LAB', units: 2, load: 100 }] });
    ok(c.project, 'crew made (' + (c.error || '') + ')'); const pc = c.project, g = propsOf(pc, 'A5', ctx);
    eq(g.crews, [], 'no crew on A5');
    const r = applyProps(pc, 'A5', { ...g, crews: ['CRW1'] }, ctx);
    ok(!r.errors.length && propsOf(r.project, 'A5', ctx).crews.join() === 'CRW1', 'assign a crew');
    const u = applyProps(r.project, 'A5', { ...propsOf(r.project, 'A5', ctx), crews: [] }, ctx);
    ok(!u.errors.length && propsOf(u.project, 'A5', ctx).crews.length === 0, 'unassign it');
  }
  // Switch / Trigger page: state, formula, outgoing-link conditions, trigger probability and Monte Carlo
  { const sw = applyProps(P0, 'A4', { ...f4, dph: 'Switch' }, ctx).project, g = propsOf(sw, 'A4', ctx);
    eq(Object.keys(g.cond).sort(), ['A6|SS', 'A7|FS'], 'two outgoing links listed'); eq(g.cond['A7|FS'], 'Always', 'default condition Always');
    const r = applyProps(sw, 'A4', { ...g, cond: { ...g.cond, 'A7|FS': 'No' }, swState: 'No' }, ctx);
    ok(!r.errors.length && propsOf(r.project, 'A4', ctx).swState === 'No' && propsOf(r.project, 'A4', ctx).cond['A7|FS'] === 'No', 'state No and link condition No stored');
    ok(!A(r.project, 'A7').cancelled && solve(r.project).ok, 'link A7 (condition No) is taken when the state is No');
    const r2 = applyProps(sw, 'A4', { ...g, cond: { ...g.cond, 'A7|FS': 'Yes' }, swState: 'No' }, ctx);
    ok(A(r2.project, 'A7').cancelled === true, 'condition Yes with state No: A7 is cancelled (branch not taken)');
    const f = applyProps(sw, 'A4', { ...g, swMode: 'formula', swFormula: 'Dur[A5] > 3' }, ctx);
    ok(!f.errors.length && propsOf(f.project, 'A4', ctx).swState === 'Yes' && A(f.project, 'A4').sw.mode === 'formula', 'formula mode: Dur[A5] > 3 is Yes');
    ok(applyProps(sw, 'A4', { ...g, swMode: 'formula', swFormula: 'Dur[' }, ctx).errors[0].field === 'swFormula', 'a bad formula is an error on the field');
    const tr = applyProps(P0, 'A4', { ...f4, dph: 'Trigger' }, ctx).project, tg = propsOf(tr, 'A4', ctx);
    const t = applyProps(tr, 'A4', { ...tg, trigProb: '45', trigMc: false, trigDesc: 'Rain' }, ctx), h = propsOf(t.project, 'A4', ctx);
    ok(!t.errors.length && h.trigProb === '45' && h.trigMc === false && h.trigDesc === 'Rain' && h.mc === false, 'trigger probability 45, Monte Carlo off');
    ok(applyProps(tr, 'A4', { ...tg, trigProb: '150' }, ctx).errors[0].field === 'trigProb', 'probability above 100 rejected');
  }
  // Spider project: the same edits land in the Spider source
  { const sp = SPI.spiderToProject(build({ acts: [act('P', 16), act('Q', 8), act('R', 8)], links: [link('P', 'Q'), link('P', 'R')], over: { resources: [{ Code: 'R1', Name: 'Crew', Calen: 'CAL', Number: '4' }], assigns: [{ OperCode: 'Q', ResCode: 'R1', Number: '2', Load: '100' }] } })).project;
    const sctx = { E, day0: Date.UTC(2024, 0, 1), spider: true }, g = propsOf(sp, 'Q', sctx);
    ok(g.asg.R1 && g.req.R1 === '2', 'Spider assignment read: R1 x 2');
    const r = applyProps(sp, 'Q', { ...g, req: { ...g.req, R1: '2.5' }, asg: { ...g.asg, R1: { ...g.asg.R1, load: '60', variable: true, loadMin: '30' } } }, sctx);
    const row = r.project.spiderSource.assigns.find(x => x.OperCode === 'Q' && x.ResCode === 'R1');
    ok(!r.errors.length && row.Number === '2.5' && row.Load === '60' && row.Variable === 'Yes' && row.LoadMin === '30', 'Spider source: Number 2.5 (fractions allowed), Load 60, LoadMin 30, Variable Yes');
    ok(propsOf(r.project, 'Q', sctx).req.R1 === '2.5', 'the precise number reads back');
    const s2 = applyProps(sp, 'P', { ...propsOf(sp, 'P', sctx), dph: 'Switch' }, sctx);
    ok(!s2.errors.length && actRow(s2.project, 'P').DPH === 'Switch' && actRow(s2.project, 'P').f_SwitchState === 'Yes', 'Spider source: P is a Switch with state Yes');
    const s3 = applyProps(s2.project, 'P', { ...propsOf(s2.project, 'P', sctx), cond: { 'Q|FS': 'No' } }, sctx);
    ok(s3.project.spiderSource.links.find(l => l.PredCode === 'P' && l.SuccCode === 'Q').f_LinkCondition === 'No', 'Spider source: link P -> Q condition No');
    const v = applyProps(sp, 'Q', { ...propsOf(sp, 'Q', sctx), volume: '30', volDone: '10' }, sctx);
    ok(actRow(v.project, 'Q').VolPlan === '30' && actRow(v.project, 'Q').VolDone === '10', 'Spider source: VolPlan 30, VolDone 10');
    const m = applyProps(sp, 'Q', { ...propsOf(sp, 'Q', sctx), mc: true }, sctx);
    ok(actRow(m.project, 'Q').f_DoMC === 'Yes', 'Spider source: f_DoMC Yes');
    eq(engineGated(sp, 'Q').map(x => x.value), ['', '', '', ''], 'engine-gated values read from the source (none set)');
  }
}

// ---------------------------------------------------------------- F01 Part B: production, cost, materials, performance pages on the models
section('F01 Part B: production events, cost entries, materials, performance');
{
  const { floatCells, costCentreOf, costFormulaComps } = await import('../src/workspace/logic/activityProps.js');
  const CM = await import('../src/workspace/logic/costModel.js'), MT = await import('../src/workspace/logic/materials.js'), RM = await import('../src/workspace/logic/resModel.js');
  const PE = await import('../src/workspace/logic/periods.js'), PI = await import('../src/workspace/logic/perfInput.js'), CC = await import('../src/workspace/logic/costCentres.js');
  const { build, act, link } = await import('./spider-synth.mjs'), SPI = await import('../src/io/spider.js');
  const g0 = propsOf(P0, 'A4', ctx), rid = Object.keys(g0.asg)[0];
  ok(rid && g0.prodEvents.length === 0 && g0.costEntries.length === 0 && g0.matEntries.length === 0, 'a project without the models: empty rows, resource ' + rid);
  eq(Object.keys(g0.perf).sort(), ['durSpentH', 'matConsumed', 'matFixed', 'qtyActual', 'resHours', 'workload'], 'perf form keys');

  // pages: the model decides, not project.materials
  { ok(!pagesFor(P0, 'A4', P0.ext).find(p => p.id === 'materials').available, 'no F59: Materials page hidden');
    let M = MT.emptyMaterials(); M = MT.addMaterial(M, { code: 'CEM', name: 'Cement', unit: 't' }).model;
    const q = RM.withExt(P0, 'F59', M), pg = (p, id) => pagesFor(p, 'A4', p.ext).find(x => x.id === id);
    ok(pg(q, 'materials').available && !pg(q, 'materialSets').available, 'F59 with a material: Materials on, Material sets off until a set exists');
    ok(pg(q, 'performance').available && pg(q, 'references').available, 'Performance and References available');
    ok(pg(RM.withExt(P0, 'F49', { fields: [{ code: 'u1', name: 'U1', type: 'text' }], values: {} }), 'userFields').available, 'F49 fields: User fields on');
  }
  // production events
  { const f = { ...g0, prodEvents: [{ id: '', rid, kind: 'start', date: '', offset: '2', delta: '1' }, { id: '', rid, kind: 'date', date: '2024-08-05', offset: '', delta: '-1' }] };
    const r = applyProps(P0, 'A4', f, ctx), g = propsOf(r.project, 'A4', ctx);
    ok(!r.errors.length && g.prodEvents.length === 2, 'two events written ' + JSON.stringify(r.errors));
    const e1 = g.prodEvents.find(e => e.kind === 'start'), e2 = g.prodEvents.find(e => e.kind === 'date');
    ok(e1.offset === '2' && e1.delta === '1' && e2.date === '2024-08-05' && e2.delta === '-1' && e1.id && e1.id !== e2.id, 'start +1 offset 2 and date -1 read back with distinct ids');
    ok(RM.extOf(r.project, 'F57').events[rid].find(e => e.kind === 'start').act === 'A4', 'a start event names this activity');
    const other = PE.setEvents(r.project, rid, [...RM.extOf(r.project, 'F57').events[rid], { id: 'z', kind: 'finish', act: 'A7', offset: 0, delta: 3 }]).project;
    const kept = applyProps(other, 'A4', { ...propsOf(other, 'A4', ctx), prodEvents: [] }, ctx);
    eq(RM.extOf(kept.project, 'F57').events[rid].map(e => e.id), ['z'], 'removing this page rows keeps the event of another activity');
    ok(applyProps(P0, 'A4', { ...g0, prodEvents: [{ id: '', rid, kind: 'start', date: '', offset: '0', delta: '0' }] }, ctx).errors[0].field === 'prodEvents', 'delta 0 rejected');
    ok(applyProps(P0, 'A4', { ...g0, prodEvents: [{ id: '', rid, kind: 'date', date: 'x', offset: '', delta: '1' }] }, ctx).errors.length === 1, 'bad date rejected');
  }
  // cost entries
  { let m = CM.normalizeModel(null, P0); const c1 = CM.addComponent(m, { code: 'LAB', name: 'Labour', basis: 'hour', unitCost: 10 }); m = c1.model;
    const c2 = CM.addComponent(m, { code: 'FRM', name: 'Formula part', basis: 'formula', formula: '1' }); m = c2.model;
    const CP = RM.withExt(P0, 'F32', m), g = propsOf(CP, 'A4', ctx), sys = m.components.find(c => c.system);
    const ce = (o) => ({ id: '', comp: c1.id, res: '', fix: '', hour: '', vol: '', volume: '', fact: '', ...o });
    const r = applyProps(CP, 'A4', { ...g, costEntries: [ce({ fix: '100', hour: '5' }), ce({ res: rid, fix: '0', hour: '2', fact: '40' })] }, ctx), h = propsOf(r.project, 'A4', ctx);
    ok(!r.errors.length && h.costEntries.length === 2, 'two cost entries added ' + JSON.stringify(r.errors));
    const a1 = h.costEntries.find(e => !e.res), a2 = h.costEntries.find(e => e.res);
    ok(a1.fix === '100' && a1.hour === '5' && a2.res === rid && a2.fact === '40', 'activity-level and assignment-level entries read back');
    eq(RM.extOf(r.project, 'F32').entries.find(e => e.id === a2.id).obj, 'A4|' + rid, 'assignment entry obj is act|res');
    const u = applyProps(r.project, 'A4', { ...h, costEntries: h.costEntries.map(e => (e.id === a1.id ? { ...e, fix: '250' } : e)) }, ctx);
    eq(propsOf(u.project, 'A4', ctx).costEntries.find(e => e.id === a1.id).fix, '250', 'entry updated');
    const d = applyProps(u.project, 'A4', { ...propsOf(u.project, 'A4', ctx), costEntries: [] }, ctx);
    eq(propsOf(d.project, 'A4', ctx).costEntries.length, 0, 'entries removed');
    ok(applyProps(CP, 'A4', { ...g, costEntries: [ce({ comp: c2.id, fix: '1' })] }, ctx).errors[0].field === 'costEntries', 'a formula component takes no entries');
    if (sys) ok(applyProps(CP, 'A4', { ...g, costEntries: [ce({ comp: sys.id, fix: '1' })] }, ctx).errors.length === 1, 'a default component takes no entries');
    ok(applyProps(CP, 'A4', { ...g, costEntries: [ce({ fix: 'abc' })] }, ctx).errors.length === 1, 'a text amount is rejected');
    ok(applyProps(P0, 'A4', { ...g0, costEntries: [ce({ comp: 'C1', fix: '1' })] }, ctx).errors.length === 1, 'cost entry without a cost model is an error, not a crash');
    // centres: applied / ignored
    let cm = CC.emptyCentres(); cm = CC.addCentre(cm, { code: 'OPEX', name: 'Opex' }).model;
    cm = CC.setMember(cm, cm.centres[0].id, 'component', c1.id, true); cm = CC.updateCentre(cm, cm.centres[0].id, { ignoreUnitCost: true }).model;
    eq(costCentreOf(RM.withExt(CP, 'F58', cm), c1.id), { code: 'OPEX', mode: 'ignored' }, 'component in a centre that ignores the unit cost');
    eq(costCentreOf(CP, c1.id), null, 'no centre: none');
    eq(costFormulaComps(CP).map(c => c.code), ['FRM'], 'formula components listed');
  }
  // materials, kits, profile mode
  { let M = MT.emptyMaterials(); M = MT.addMaterial(M, { code: 'CEM', name: 'Cement', unit: 't' }).model; M = MT.addMaterial(M, { code: 'SND', name: 'Sand', unit: 't' }).model;
    const mid = M.materials[0].id, s2 = M.materials[1].id; M = MT.sets.add(M, { code: 'KIT', name: 'Mix kit' }).model; const sid = M.sets[0].id;
    const MP = RM.withExt(P0, 'F59', M), g = propsOf(MP, 'A4', ctx);
    const row = (o) => ({ id: '', mat: mid, res: '', mode: 'fixed', qty: '3', rate: '', timing: 'even', atStart: '', atFinish: '', volume: '', ...o });
    const r = applyProps(MP, 'A4', { ...g, matEntries: [row({}), row({ mat: s2, mode: 'hour', rate: '0.5', timing: 'start' }), row({ mat: sid, res: rid, mode: 'volume', qty: '1', volume: '20' }), row({ mat: s2, mode: 'profile', qty: '4' })] }, ctx);
    ok(!r.errors.length, 'four material rows written: ' + JSON.stringify(r.errors));
    const h = propsOf(r.project, 'A4', ctx);
    eq(h.matEntries.map(e => e.mode).sort(), ['fixed', 'hour', 'profile', 'volume'], 'fixed / hour / volume / profile modes read back');
    ok(h.matEntries.find(e => e.mat === sid).res === rid, 'a kit (set id as mat) assigned on one resource');
    eq(RM.extOf(r.project, 'F59').entries.find(e => e.mat === sid).obj, 'A4|' + rid, 'kit assignment obj act|res');
    const bad = applyProps(MP, 'A4', { ...g, matEntries: [row({ mat: 'nope' })] }, ctx);
    ok(bad.errors.length === 1 && bad.errors[0].field === 'matEntries', 'unknown material is a visible error');
    const del = applyProps(r.project, 'A4', { ...h, matEntries: h.matEntries.slice(1) }, ctx);
    eq(propsOf(del.project, 'A4', ctx).matEntries.length, 3, 'one row removed');
  }
  // performance record F34
  { const r = applyProps(P0, 'A4', { ...g0, perf: { ...g0.perf, durSpentH: '12', qtyActual: '3.5', resHours: '30' } }, ctx), h = propsOf(r.project, 'A4', ctx);
    ok(!r.errors.length && h.perf.durSpentH === '12' && h.perf.qtyActual === '3.5' && h.perf.resHours === '30', 'performance input stored on ext.F34 and read back ' + JSON.stringify(r.errors));
    ok(PI.readRecord(r.project).input.ids.includes('A4'), 'activity joins the input list');
    ok(applyProps(P0, 'A4', { ...g0, perf: { ...g0.perf, durSpentH: '-1' } }, ctx).errors[0].field === 'perf', 'a negative spent duration rejected');
  }
  // imported Spider models read back through propsOf
  { const acts = [act('A', 8), act('B', 16)], over = {
      costs: [{ Code: 'LAB', Name: 'Labour', Cost: '2' }], activitiesCosts: [{ CostCode: 'LAB', OperCode: 'A', Fix: '100', Hour: '5' }], assignsCosts: [{ CostCode: 'LAB', OperCode: 'B', ResCode: 'R1', Fix: '7' }],
      materials: [{ Code: 'CEM', Name: 'Cement', Unit: 't' }], activitiesMaterials: [{ MatCode: 'CEM', OperCode: 'A', Fix: '3' }], assigns: [{ OperCode: 'B', ResCode: 'R1', Number: '1' }] };
    const sp = SPI.spiderToProject(build({ acts, links: [link('A', 'B')], over })).project, sctx = { E, day0: Date.UTC(2024, 0, 1), spider: true };
    const gA = propsOf(sp, 'A', sctx), gB = propsOf(sp, 'B', sctx);
    ok(gA.costEntries.length === 1 && gA.costEntries[0].fix === '100' && gA.costEntries[0].hour === '5' && !gA.costEntries[0].res, 'imported activity cost entry shows on Cost components');
    ok(gB.costEntries.length === 1 && gB.costEntries[0].res === 'R1' && gB.costEntries[0].fix === '7', 'imported assignment cost entry shows with its resource');
    ok(gA.matEntries.length === 1 && gA.matEntries[0].mode === 'fixed' && gA.matEntries[0].qty === '3', 'imported material consumption shows on Materials');
    ok(pagesFor(sp, 'A', sp.ext).find(p => p.id === 'materials').available && pagesFor(sp, 'A', sp.ext).find(p => p.id === 'costs').available, 'imported models switch the pages on');
    const r = applyProps(sp, 'A', { ...gA, costEntries: [{ ...gA.costEntries[0], fix: '150' }] }, sctx);
    eq(propsOf(r.project, 'A', sctx).costEntries[0].fix, '150', 'imported entry edited');
  }
  // float display: the Gantt cell formatters, never 4.014916666666666 d
  { const row = { tf: 1, tfH: 32.119333333333, tfD: 4.014916666667, free: 1, freeH: -8, freeD: -1, finFloat: 1, finFloatH: 32.1, finFloatD: 4.01, dayH: 8 };
    eq(floatCells(row, 'd'), { tf: '4.01d', ff: '−1d' }, 'days: 2 decimals like the Gantt, signed free float with a true minus');
    eq(floatCells(row, 'h'), { tf: '32.12h', ff: '−8h' }, 'hours');
    eq(floatCells(null, 'd'), { tf: '—', ff: '—' }, 'no Spider row: dash');
    eq(floatCells({ ...row, freeH: 0, freeD: 0 }, 'd').ff, '0d', 'zero free float');
  }
}

// ---------------------------------------------------------------- F01 Part C: Calculated data, Links, Additional on the models
section('F01 Part C: calculated data, links, additional');
{
  const AC = await import('../src/workspace/logic/activityCalc.js'), SPI = await import('../src/io/spider.js');
  const ST = await import('../src/workspace/logic/structures.js'), IN = await import('../src/workspace/logic/interruptions.js');
  const { spiderAnalysis } = await import('../src/analysis/parity/api.js');
  const { build, act, link } = await import('./spider-synth.mjs');
  const sp = SPI.spiderToProject(build({ acts: [act('A', 16), act('B', 32), act('C', 8)], links: [link('A', 'C'), link('B', 'C', 'SS', 4, 'Hour', 'RC'), { ...link('B', 'C', 'FF'), f_UseInSched: 'No' }] })).project;
  const an = spiderAnalysis(sp), by = (c) => an.byCode.get(c), txt = (rows, k) => rows.find(r => r.key === k);
  const rowsA = AC.calcMoreOf(sp, 'A', { srow: by('A') }), rowsB = AC.calcMoreOf(sp, 'B', { srow: by('B') });
  ok(an.ok && by('A').tfH === 8 && by('B').tfH === 0, 'synthetic network: A has 8 h total float, B none');
  eq(txt(rowsA, 'tf').text, '8h · 1d', 'total float in hours and days like the Gantt');
  eq(txt(rowsB, 'tf').text, '0h · 0d', 'zero float');
  ok(['finFloat', 'ff', 'super', 'flexStart', 'flexFin', 'drag', 'critType'].every(k => txt(rowsA, k) && !txt(rowsA, k).off), 'finish, free, super, flex, drag and critical type rows come from the Spider row');
  eq(txt(AC.calcMoreOf(sp, 'B', { srow: by('B'), drag: new Map([['B', { h: 8, d: 1 }]]) }), 'drag').text, '8h · 1d', 'drag from the drag map');
  ok(txt(AC.calcMoreOf(sp, 'B', { srow: by('B'), dragPending: true }), 'drag').pending, 'drag pending flagged while the workers run');
  eq(txt(rowsA, 'delay'), { key: 'delay', off: true, hint: 'level' }, 'no run: delay reason says run the levelling');
  eq(txt(AC.calcMoreOf(sp, 'A', { srow: by('A'), hasRun: true }), 'delay').text, '—', 'run without delay: dash');
  eq(txt(AC.calcMoreOf(sp, 'A', { srow: by('A'), hasRun: true, delayText: 'Waiting for R1' }), 'delay').text, 'Waiting for R1', 'delay text from the run');
  ok(['npv', 'irr', 'mirr', 'critIndex', 'prob'].every(k => txt(rowsA, k).off), 'NPV, IRR, MIRR, critical index, probability: engine support off');
  { const r = AC.calcMoreOf(P0, 'A4', {}); ok(['tf', 'finFloat', 'ff', 'super', 'flexStart', 'flexFin', 'drag', 'critType'].every(k => txt(r, k).off && txt(r, k).hint === 'spider'), 'off the Spider profile: float set rows off, nothing invented'); }
  // EVA on Riverside: A4 at 50 % physical, nothing spent
  { const P = { ...P0, dataDate: 10, activities: P0.activities.map(a => (a.id === 'A4' ? { ...a, p6: { ...(a.p6 || {}), phys: 50 } } : a)) };
    const ev = AC.evaOf(P, 'A4', DAY0);
    ok(!ev.off && ev.acwp === 0 && ev.bcwp > 0, 'EVA: BCWP > 0, ACWP 0 for 50 % physical and no actuals ' + JSON.stringify(ev));
    const rows = AC.calcMoreOf(P, 'A4', { startDate: DAY0 });
    ok(!txt(rows, 'bcwp').off && txt(rows, 'acwp').text === '0' && txt(rows, 'spi').text === '—', 'EVA rows: ACWP 0, SPI dash without actuals');
    eq(AC.evaOf(P, 'nope', DAY0).off, true, 'activity without a budget: off, not zero'); }

  // links
  { const cpm = E.solveCPM(sp), L = AC.linksOf(sp, 'C', { cpm }), live = L.rows.filter(r => r.state === 'live');
    ok(L.rows.length === 3 && live.length === 2, 'two live links and one kept off the schedule (f_UseInSched No)');
    const ab = L.rows.find(r => r.id === 'A'), bb = L.rows.find(r => r.id === 'B' && r.type === 'SS');
    ok(ab.type === 'FS' && ab.calendar === 'CAL' && ab.cond === 'Always' && ab.lag2 === null, 'A->C finish-start, link calendar CAL, condition Always, no second lag');
    ok(bb.type === 'SS' && bb.calendar === 'RC' && bb.lagUnit === 'Hour', 'B->C start-start with its own calendar and lag unit');
    ok(typeof ab.drives === 'boolean' && typeof bb.drives === 'boolean' && (ab.drives || bb.drives), 'driving flag computed for live links, one of them drives');
    ok(L.rows.find(r => r.state === 'off' && r.id === 'B' && r.type === 'FF'), 'the unused link is listed as off');
    ok(L.off.includes('remainingLag'), 'remaining lag has no model: engine support off');
    const src2 = { ...sp.spiderSource, links: sp.spiderSource.links.map(l => (l.PredCode === 'A' ? { ...l, f_Double: 'Yes', f_Lag2: '3', f_LagUnit2: 'Hour', f_Calen2: 'C24' } : { ...l, f_BrokenLink: l.f_UseInSched === 'No' ? 'Yes' : 'No' })) };
    const L2 = AC.linksOf({ ...sp, spiderSource: src2 }, 'C', { cpm });
    eq(L2.rows.find(r => r.id === 'A').lag2, { value: '3', unit: 'Hour', calendar: 'C24' }, 'second lag with its unit and calendar');
    ok(L2.rows.find(r => r.type === 'FF').state === 'broken', 'f_BrokenLink Yes shows as broken');
    const a7 = P0.activities.find(a => (a.preds || []).length), D = AC.linksOf(P0, a7.id, { cpm: base });
    ok(D.rows.length === a7.preds.length && D.rows.every(r => r.calendar === null && r.lagUnit === null && r.cond === 'Always'), 'day-grid links: calendar and lag unit empty, condition Always');
    ok(D.rows.some(r => r.drives === true), 'day-grid links: a driving link found');
    const cx = { ...P0, activities: P0.activities.map(a => (a.id === a7.id ? { ...a, predsOff: [{ id: a7.preds[0].id, type: 'FS', lag: 0, cx: true, cond: 'No' }] } : a)) };
    ok(AC.linksOf(cx, a7.id, { cpm: base }).rows.some(r => r.state === 'condition' && r.cond === 'No'), 'link off by a branch condition: state condition, condition No'); }

  // additional: structures, phase manager, interruptions
  { let q = ST.addStructure(P0, { name: 'Org', type: 'OBS' }); const code = q.code; q = q.project;
    const nd = ST.addNode(q, code, { name: 'Civil team' }); q = ST.assignMember(nd.project, code, 'A4', nd.node).project;
    q = ST.setPhaseAttrs(q, code, nd.node, { manager: 'R. Putra' }).project;
    const add = AC.additionalOf(q, 'A4'), m = add.members.find(x => x.code === code);
    ok(add.members[0].code === ST.MAIN && add.members[0].node, 'WBS 1 listed first with the phase of the activity');
    ok(m && m.type === 'OBS' && m.node === 'Civil team' && m.manager === 'R. Putra', 'OBS membership with its phase manager');
    ok(AC.additionalOf(q, 'A7').members.find(x => x.code === code).node === null, 'an activity outside the node shows no member');
    eq(add.interruptions, null, 'no interruption data: none');
    let w = IN.setInterruptible(q, 'A4', { split: true, minChunk: 2 }).project; w = IN.setStages(w, 'A4', [{ pct: 40, lag: 1 }, { pct: 60, lag: 0 }]).project;
    const ia = AC.additionalOf(w, 'A4').interruptions;
    ok(ia && ia.split && ia.minChunk === 2 && ia.stages.length === 2 && ia.stages[0].pct === 40, 'interruptions: split, minimum chunk and stages read back');
    eq(AC.additionalOf(P0, 'nope'), null, 'unknown activity: null'); }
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

// ---------------------------------------------------------------- F09 table engine
section('F09 table engine');
{
  const TE = await import('../src/workspace/logic/tableEngine.js');
  const tctx = { E, cpm: base, day0: DAY0, unit: 'wd' };
  const cat = TE.catalog('activities', P0, tctx);
  ok(TE.editCell('activities', P0, 'A4', 'dph', 'Productivity', tctx).project.activities.find(a => a.id === 'A4').dph === 'Productivity', 'Type column accepts Productivity');
  ok(TE.catalog('activities', P0, tctx).find(f => f.key === 'dph').options.some(o => o.value === 'Productivity'), 'Type column lists Productivity');
  { const tc = cat.find(f => f.key === 'typeColor'), a4 = P0.activities.find(a => a.id === 'A4'); // T-04: the read-only type colour names the type it comes from
    ok(tc.why === 'type_colour_ro' && tc.from(a4) === 'Duration' && tc.from({ ...a4, dur: 0, type: undefined }) === 'Milestone' && tc.from({ ...a4, type: 'Hammock' }) === 'Hammock', 'Type colour names its type (Duration / Milestone / Hammock)'); }
  ok(cat.find(f => f.key === 'dur').alt === 'DurPlan' && cat.find(f => f.key === 'finish').alt === 'Fin' && cat.find(f => f.key === 'tf').alt === 'Reserv', 'alternative (Spider) names');
  ok(['durFact', 'durSum', 'volFact', 'volSum', 'costFact', 'costTotal'].every(k => cat.some(f => f.key === k)), 'Plan / Fact / Total triples for duration, volume, cost');
  ok(cat.filter(f => f.group === 'assign').map(f => f.key).join() === 'req.LAB,req.EXC,req.PIL,req.CRP,req.STL,req.MEP', 'one units column per resource');
  ok(TE.GROUPS.every(g => typeof g === 'string') && cat.every(f => TE.GROUPS.includes(f.group)), 'every field in a chooser group');
  const flat = TE.buildRows('activities', P0, {}, tctx);
  ok(flat.length === 30 && flat[0].row.id === 'A1' && flat[29].n === 30, 'flat rows in initial order');
  const g = TE.buildRows('activities', P0, { structure: 'wbs' }, tctx);
  ok(g.length === 36 && g[0].kind === 'group' && g[0].name === 'Set-up & enabling' && g[0].count === 3, 'WBS structure: 6 phase rows + 30 activities');
  ok(TE.buildRows('activities', P0, { structure: 'wbs', level: 1 }, tctx).every(r => r.kind === 'group'), 'expand to level 1: phases only');
  eq(TE.buildRows('activities', P0, { structure: 'wbs', collapsed: { 'Groundworks & foundations': true } }, tctx).length, 26, 'a collapsed phase hides its 10 rows');
  const sorted = TE.buildRows('activities', P0, { structure: 'wbs', sort: { key: 'dur', dir: 'desc' } }, tctx).filter(r => r.kind === 'row').map(r => r.row.id);
  ok(sorted.slice(0, 3).join() === 'A3,A2,A1' && sorted.slice(3, 6).join() === 'A7,A4,A8', 'sort inside the WBS parent, ties keep the initial order');
  eq(TE.buildRows('activities', P0, { sort: { key: 'tf', dir: 'asc' } }, tctx).filter(r => r.row && base.TF[r.row.id] === 0).length, Object.values(base.TF).filter(v => v === 0).length, 'sort by TF');
  eq(TE.buildRows('activities', P0, { filterIds: new Set(['A4', 'A5']) }, tctx).length, 2, 'filtered rows');
  const links = TE.rowsOf('links', P0, tctx);
  eq(links.length, P0.activities.reduce((s, a) => s + a.preds.length, 0), 'one link row per link (41)');
  ok(links.find(l => l.id === 'A6<A4:SS').driving === true && links.find(l => l.id === 'A12<A11:FS').driving === false, 'driving flag from the forward pass: A4 SS+3 drives A6; A11 does not drive A12');
  const resRows = TE.rowsOf('resources', P0, tctx), lab = resRows.find(r => r.id === 'LAB');
  eq(lab.unitDays, P0.activities.reduce((s, a) => s + (a.req.LAB || 0) * a.dur, 0), 'LAB unit-days');
  eq(TE.rowsOf('assignments', P0, tctx).length, P0.activities.reduce((s, a) => s + Object.values(a.req).filter(u => u > 0).length, 0), 'one assignment row per demand');
  eq(TE.rowsOf('calendars', P0, tctx).find(c => c.id === 'wd5').week, 'MTWTF--', 'calendar week pattern');
  // editing with validation
  const e1 = TE.editCell('activities', P0, 'A13', 'dur', '-2', tctx);
  ok(e1.error && /whole number/.test(e1.error) && e1.project === P0, 'invalid duration refused, project unchanged');
  const e2 = TE.editCell('activities', P0, 'A4', 'dur', '10', tctx);
  ok(!e2.error && solve(e2.project).makespanWd === base.makespanWd + 2, 'valid duration edit re-solves +2 wd');
  ok(/computed/.test(TE.editCell('activities', P0, 'A4', 'start', '2024-08-01', tctx).error), 'Start is computed (edit Start [NET] instead)');
  ok(/Unknown calendar/.test(TE.editCell('activities', P0, 'A4', 'cal', 'nope', tctx).error), 'unknown calendar refused');
  ok(TE.editCell('activities', P0, 'A4', 'alap', 'ALAP', tctx).project.activities.find(a => a.id === 'A4').cstr.type === 'ALAP', 'enum edit ALAP');
  ok(TE.editCell('activities', P0, 'A4', 'req.LAB', '5', tctx).project.activities.find(a => a.id === 'A4').req.LAB === 5, 'units edit');
  const lk = TE.editCell('links', P0, 'A6<A4:SS', 'lag', '4', tctx);
  { const c = P0.calendars.wd5, at = E.advanceWork(c, base.S.A4, 4); ok(!lk.error && base.S.A6 === 18 && solve(lk.project).S.A6 === c.workList[c.firstIdxAtOrAfter[at]] && solve(lk.project).S.A6 === 21, 'link lag SS+3 -> SS+4: A6 from Fri day 18 to the next working day, Mon day 21'); }
  ok(/whole working days/.test(TE.editCell('links', P0, 'A6<A4:SS', 'lag', '1.5', tctx).error), 'fractional lag refused');
  ok(TE.editCell('resources', P0, 'LAB', 'cap', '10', tctx).project.resources.find(r => r.id === 'LAB').cap === 10 && TE.editCell('resources', P0, 'LAB', 'cap', '0', tctx).error, 'resource capacity edit and its rule');
  ok(!('EXC' in TE.editCell('assignments', P0, 'A4|EXC', 'units', '0', tctx).project.activities.find(a => a.id === 'A4').req), 'assignment units 0 removes the demand');
  ok(/read-only/.test(TE.editCell('calendars', P0, 'wd5', 'name', 'x', tctx).error), 'calendars are read-only here (calendar editor: F03)');
  // modifiers
  const av = TE.modAvailability(P0, tctx);
  ok(/no baseline/.test(av.baseline) && /Monte Carlo/.test(av.risk) && av.perVolume !== '', 'modifier availability with the reason');
  const cost = cat.find(f => f.key === 'cost'), a4 = P0.activities.find(a => a.id === 'A4');
  eq(TE.valueOf(cost, a4, { exp: 'plan' }), 14880, 'CostPlan A4 = 2 x 600 x 8 + 3 x 220 x 8');
  const act4 = { ...a4, status: 'Active', actStart: 0, remain: 6 };
  ok(TE.valueOf(cost, act4, { exp: 'actual' }) === 14880 * 2 / 8 && TE.valueOf(cost, act4, { exp: 'remaining' }) === 14880 * 6 / 8, 'Actual / Remaining cost by duration done (2 of 8)');
  eq(TE.valueOf(cost, a4, { exp: 'perHour' }), 14880 / 64, 'cost per hour');
  const blp = { ...P0, activities: P0.activities.map(a => (a.id === 'A4' ? { ...a, blStart: base.S.A4 - 7, blFinish: base.F.A4 - 7 } : a)) };
  const cat2 = TE.catalog('activities', blp, tctx), a4b = blp.activities.find(a => a.id === 'A4');
  ok(TE.valueOf(cat2.find(f => f.key === 'start'), a4b, { cmp: 'baseline' }) === base.S.A4 - 7 && TE.valueOf(cat2.find(f => f.key === 'start'), a4b, { cmp: 'difference' }) === 5, 'From baseline / Difference (+5 wd = one week later)');
  ok(TE.colId({ key: 'cost', exp: 'actual', cmp: 'current' }) === 'cost|actual' && TE.parseCol('cost|actual').exp === 'actual' && TE.parseCol('dur').cmp === 'current', 'column ids carry the modifiers');
  // statistics, autofit
  eq(TE.stats([8, 7, 6, 9, 8, 7, 'x']), { n: 7, numeric: 6, sum: 45, min: 6, max: 9, avg: 7.5 }, 'selection statistics');
  eq(TE.autofit({ name: 'Dur' }, ['8', '10']), 51, 'autofit to the header');
  eq(TE.autofit({ name: 'Activity' }, ['Bulk excavation — zone A']), 184, 'autofit to the longest text');
  eq(TE.autofit({ name: 'x' }, ['y'.repeat(500)]), 700, 'autofit capped at 700 px');
  // user fields in the table
  const U = await import('../src/workspace/logic/userFields.js');
  const pu = U.saveField(U.migrateCodes(P0), { code: 'Rate', name: 'Rate', type: 'number' });
  const cu = TE.catalog('activities', pu, tctx);
  ok(cu.some(f => f.key === 'uf.Discipline' && f.group === 'user' && f.type === 'enum'), 'user fields in the User defined group');
  ok(/not a value of Discipline/.test(TE.editCell('activities', pu, 'A4', 'uf.Discipline', 'Bogus', tctx).error), 'enum user field checks its values');
  ok(/not a number/.test(TE.editCell('activities', pu, 'A4', 'uf.Rate', 'abc', tctx).error) && U.extOf(TE.editCell('activities', pu, 'A4', 'uf.Rate', '1.8', tctx).project).values.A4.Rate === '1.8', 'number user field');
  const pr = U.setRename(P0, 'DurPlan', { alt: 'Duração', short: 'Dur' });
  ok(TE.catalog('activities', pr, tctx).find(f => f.key === 'dur').name === 'Duração', 'standard-field rename shows in the table header');
  // SP-05-26: enum labels of a standard field (State: Not started -> Waiting, ...), shown by the table; the stored value is untouched
  { const pe = U.setRename(P0, 'State', { enumLabels: { 'Not started': 'Waiting', Completed: 'Done' } });
    eq(pe.ext.F49.renames.State.enumLabels.Completed, 'Done', 'enum labels stored on the standard field');
    const sf = TE.catalog('activities', pe, tctx).find(f => f.key === 'state'), a4 = P0.activities.find(a => a.id === 'A4');
    eq(TE.formatValue(sf, TE.valueOf(sf, a4, {}), tctx), 'Waiting', 'State cell shows the project label');
    eq(TE.formatValue(sf, TE.valueOf(sf, { ...a4, status: 'Complete', actStart: 0, actFinish: 3 }, {}), tctx), 'Done', 'Completed -> Done');
    const dp = U.setRename(P0, 'DPH', { enumLabels: { Hammock: 'Summary' } });
    eq(TE.catalog('activities', dp, tctx).find(f => f.key === 'dph').options.find(o => o.value === 'Hammock').label, 'Summary', 'Type column option label changes, value stays');
    ok(!U.setRename(pe, 'State', { enumLabels: {} }).ext.F49.renames.State, 'no labels, no alias: the rename row goes');
    ok(U.setRename(P0, 'State', { enumLabels: { Completed: ' ' } }).ext.F49.renames.State === undefined, 'a blank label means the standard one');
  }
  // 100,000 rows: the row model is linear and the visible window formats in one frame
  const big = { ...P0, activities: Array.from({ length: 100000 }, (_, i) => ({ id: 'B' + i, name: 'Activity ' + i, dur: (i * 7) % 13, preds: [], req: {}, cal: 'wd5', wbs: 'Zone ' + (i % 50) })) };
  let t0 = Date.now(); const bigRows = TE.buildRows('activities', big, { structure: 'wbs', sort: { key: 'dur', dir: 'asc' } }, { unit: 'wd' }); const tBuild = Date.now() - t0;
  ok(bigRows.length === 100050 && tBuild < 4000, '100,000 rows grouped and sorted in ' + tBuild + ' ms');
  const fieldsBig = TE.catalog('activities', big, { unit: 'wd' }), cols = Array.from({ length: 200 }, (_, i) => fieldsBig[i % fieldsBig.length]);
  t0 = performance.now(); for (const r of bigRows.slice(5000, 5040)) if (r.row) for (const f of cols) TE.formatValue(f, TE.valueOf(f, r.row, {}), {}); const tFrame = performance.now() - t0;
  ok(tFrame < 50, 'one window of 40 rows x 200 columns formats in ' + tFrame.toFixed(1) + ' ms');
}

// T-03 board round 1: the Delay reason analysis field, the discount-rate check behind the disabled Investment fields
{
  const TE = await import('../src/workspace/logic/tableEngine.js');
  const dr = TE.catalog('activities', P0, { E, cpm: base, day0: DAY0, unit: 'wd' }).find(f => f.key === 'delayReason');
  ok(dr && dr.group === 'reserves' && dr.alt === 'f_DelayReason' && dr.type === 'text' && !dr.editable, 'T-03: Delay reason is a read-only text field of the Analysis group (f_DelayReason)');
  ok(dr.get(P0.activities[0]) == null, 'T-03: Delay reason is blank without a Spider source');
  ok(TE.hasDiscountRate(P0) === true, 'T-03: a project with the default investment settings has a discount rate');
  const off = { ...P0, ext: { ...(P0.ext || {}), F73: { src: 'project', settings: { useDiscount: false } } } };
  ok(TE.hasDiscountRate(off) === false, 'T-03: discounting switched off = no discount rate');
  const zero = { ...P0, ext: { ...(P0.ext || {}), F73: { src: 'project', comps: [{ rate: 0 }, { rate: 0 }] } } };
  ok(TE.hasDiscountRate(zero) === false, 'T-03: every rate 0 = no discount rate');
  ok(TE.RATE_FIELDS.includes('actNpv') && TE.RATE_FIELDS.includes('npv') && !TE.RATE_FIELDS.includes('cost'), 'T-03: NPV / IRR / MIRR fields need the rate, cost fields do not');
}

// ---------------------------------------------------------------- F26 bulk editing
section('F26 bulk editing');
{
  const B = await import('../src/workspace/logic/bulkEdit.js');
  const tctx = { E, cpm: base, day0: DAY0, unit: 'wd' };
  const m = B.searchMatches(P0, { find: 'zone', scope: 'project' });
  eq(m.map(x => x.id), ['A4', 'A5', 'A7', 'A8'], '"zone" in A4 / A5 / A7 / A8 names');
  eq(B.searchMatches(P0, { find: 'Zone', scope: 'project', matchCase: true }).length, 0, 'match case');
  eq(B.searchMatches(P0, { find: 'Handover', scope: 'project', whole: 'cell' }).map(x => x.id), ['A30'], 'whole cell');
  eq(B.searchMatches(P0, { find: 'A', scope: 'project', whole: 'word', matchCase: true }).map(x => x.id), ['A4', 'A7', 'A9', 'A12', 'A14', 'A18', 'A21'], 'whole word');
  eq(B.searchMatches(P0, { find: 'zone', scope: 'table', ids: ['A4', 'A5'] }).length, 2, 'table scope = the rows of the table');
  eq(B.searchMatches(P0, { find: 'zone', scope: 'column', field: 'notes' }).length, 0, 'column scope = one column');
  ok(B.searchMatches(P0, { find: 'excavation', scope: 'project' }).some(x => x.field === 'codes' && x.id === 'A4') === false, 'the code column holds EXC (no match on the name text)');
  const r = B.replaceMatches(P0, B.searchMatches(P0, { find: 'zone', replace: 'Zone', scope: 'project', matchCase: true }));
  ok(r.changed === 4 && r.project.activities.find(a => a.id === 'A4').name === 'Bulk excavation — Zone A' && r.project.activities.find(a => a.id === 'A4').dur === 8, 'Replace all: 4 names, durations untouched');
  ok(B.replaceMatches(P0, [{ id: 'A30', field: 'name', after: ' ' }]).errors.length === 1, 'a name cannot be replaced by nothing');
  const gw = ['A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'A11', 'A12', 'A13'];
  const gv = B.groupValues(P0, gw, tctx);
  ok(!gv.cal.mixed && gv.cal.value === 'wd5' && gv.dur.mixed && gv['req.LAB'].mixed, 'group properties: calendar common, duration and LAB mixed');
  const ga = B.applyGroup(P0, gw, { cal: 'all7' }, tctx);
  ok(ga.errors.length === 0 && ga.rows.length === 10 && ga.project.activities.filter(a => gw.includes(a.id)).every(a => a.cal === 'all7') && solve(ga.project).ok, 'group set calendar on 10 rows: one edited project');
  ok(ga.project.activities.find(a => a.id === 'A4').dur === 8, 'only the edited field changes');
  ok(B.applyGroup(P0, ['A4', 'A5'], { dur: '-1' }, tctx).errors.length === 2, 'group edit validated per row');
  ok(B.fill('activities', P0, ['A4', 'A5'], 'dur', '5', tctx).project.activities.filter(a => a.id === 'A4' || a.id === 'A5').every(a => a.dur === 5), 'fill selection');
  const pd = B.propagateDown('activities', P0, ['A5', 'A6', 'A7'], 'dur', tctx).project;
  ok(['A6', 'A7'].every(id => pd.activities.find(a => a.id === id).dur === 7), 'propagate downward: A5 = 7 to A6, A7');
  const di = B.distribute('activities', P0, ['A4', 'A5', 'A6'], 'req.LAB', 10, tctx).project;
  eq(['A4', 'A5', 'A6'].map(id => di.activities.find(a => a.id === id).req.LAB), [4, 3, 3], 'distribute 10 LAB over 3 rows = 4 + 3 + 3');
  eq(B.series([1, 3], 3), ['5', '7', '9'], 'series continues the step');
  eq(B.series(['Zone 1'], 2), ['Zone 2', 'Zone 3'], 'text series counts on');
  eq(B.series(['x', 'y'], 3), ['x', 'y', 'x'], 'other text repeats');
  eq(B.series(['5'], 2, 'repeat'), ['5', '5'], 'repeat mode');
  const df = B.dragFill('activities', P0, ['A4', 'A5', 'A6', 'A7'], 'priority', 1, 'increment', tctx);
  ok(df.errors.length === 0 && df.changed === 0 || df.project === P0, 'drag-fill of an empty seed changes nothing');
  const df2 = B.dragFill('activities', B.fill('activities', P0, ['A4'], 'priority', '100', tctx).project, ['A4', 'A5', 'A6'], 'priority', 1, 'increment', tctx).project;
  eq(['A5', 'A6'].map(id => df2.activities.find(a => a.id === id).priority), [101, 102], 'drag-fill increments 100 -> 101, 102');
  const clip = B.copyRows(P0, ['A4', 'A6']);
  const pasted = B.pasteRows(P0, clip, 'A6');
  ok(pasted.ids.join() === 'A31,A32' && pasted.project.activities.find(a => a.id === 'A32').preds.length === 1 && pasted.project.activities.find(a => a.id === 'A32').preds[0].id === 'A31' && pasted.project.activities.find(a => a.id === 'A32').preds[0].type === 'SS', 'paste: new ids, internal link A31 -> A32 SS+3 kept');
  ok(pasted.project.activities.find(a => a.id === 'A31').preds.length === 0 && pasted.project.activities.findIndex(a => a.id === 'A31') === P0.activities.findIndex(a => a.id === 'A6') + 1, 'links to rows outside the copy dropped; pasted after A6');
  ok(solve(pasted.project).ok, 'pasted rows solve');
  ok(B.pasteRows(P0, clip, 'A16', { sameLevel: true }).project.activities.find(a => a.id === 'A31').wbs === 'Superstructure', 'paste at the same level takes the anchor phase');
  // SP-17-42: Ctrl+X = copy + delete in one project value; the payload pastes back like a copy
  const cut = B.cutRows(P0, ['A4', 'A6']);
  ok(cut.payload.acts.map(a => a.id).join() === 'A4,A6' && !cut.project.activities.some(a => a.id === 'A4' || a.id === 'A6') && cut.bridged.length === 2, 'cut: payload holds A4, A6; both rows leave the project; successors bridged');
  const back = B.pasteRows(cut.project, cut.payload, cut.project.activities[3].id);
  ok(back.ids.length === 2 && solve(back.project).ok && solve(cut.project).ok, 'cut then paste: pasted rows solve');
  const pt = B.pasteText('activities', P0, ['A4', 'A5', 'A6'], ['name', 'dur', 'priority'], 'Zone A\t8\t80\nZone B\t7\t80\nZone C\t6\t70\n', tctx);
  ok(pt.filled === 9 && pt.project.activities.find(a => a.id === 'A6').name === 'Zone C' && pt.project.activities.find(a => a.id === 'A6').priority === 70, 'paste text from Excel: 3 rows x 3 cells');
  const pt2 = B.pasteText('activities', P0, ['A4', 'A5'], ['name', 'start'], 'X\t2024-01-01\nY\t2024-01-01', tctx);
  ok(pt2.filled === 2 && pt2.skipped === 2, 'protected cells skipped and counted');
  ok(B.rowsToTsv(P0, ['A4'], ['id', 'name', 'dur'], tctx) === 'ID\tActivity\tDur\nA4\tBulk excavation — zone A\t8', 'copy rows as TSV');
  const ins = B.insertRow(P0, 'A4');
  ok(ins.id === 'A31' && ins.project.activities[4].id === 'A31' && ins.project.activities[4].wbs === 'Groundworks & foundations' && ins.project.activities[4].dur === 5, 'Ins: new 5 wd row after A4 in its phase');
  const del = B.deleteRows(P0, ['A11']);
  ok(del.project.activities.find(a => a.id === 'A12').preds.map(l => l.id).sort().join() === 'A6,A9' && del.project.activities.find(a => a.id === 'A13').preds.map(l => l.id).sort().join() === 'A10,A6', 'Del A11 bridges A6 -> A12 and A6 -> A13');
  ok(solve(del.project).ok && del.bridged[0].succ.join() === 'A12,A13', 'deleted schedule solves; bridged successors reported');
  eq(B.parseIds('A4..A9, A12', P0).ids, ['A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A12'], 'typed selection with a range');
  eq(B.parseIds('A6-A4 X1', P0), { ids: ['A4', 'A5', 'A6'], unknown: ['X1'] }, 'reversed range and an unknown id');
  const ph = B.newPhase(P0, 'A4', 'same');
  ok(ph.wbs === 'New phase' && ph.project.activities.findIndex(a => a.id === ph.id) === P0.activities.findIndex(a => a.id === 'A13') + 1, 'Alt+Ins: new phase at the same level after the anchor phase');
  ok(B.newPhase(P0, 'A4', 'below').wbs === 'Groundworks & foundations / New phase', 'Ctrl+Alt+Ins: new phase one level below');
}

// ---------------------------------------------------------------- F24 filters and sort
section('F24 filters, saved filters, sort');
{
  const Fb = await import('../src/workspace/logic/filterBuilder.js');
  const { openEndInfo } = await import('../src/agent/dcma.js');
  const fctx = { E, cpm: base, day0: DAY0 };
  const r1 = Fb.evalFilter(P0, { conds: [{ field: 'tf', op: '≤', value: '0' }, { join: 'AND', field: 'resource', op: '=', value: 'LAB' }] }, fctx);
  eq([...r1.ids].sort(), P0.activities.filter(a => base.TF[a.id] <= 0 && a.req.LAB > 0).map(a => a.id).sort(), 'Float <= 0 AND resource = LAB');
  ok(r1.ids.size === 10 && r1.chips[0].id === 'value', '10 critical LAB activities (A2 A3 A4 A7 A9 A12 A17 A23 A24 A27), a status-bar chip');
  const or = Fb.evalFilter(P0, { conds: [{ field: 'dur', op: '>', value: '8' }, { join: 'OR', field: 'name', op: 'contains', value: 'roof' }, { join: 'AND', field: 'tf', op: '=', value: '0' }] }, fctx);
  eq([...or.ids].sort(), P0.activities.filter(a => a.dur > 8 || (/roof/i.test(a.name) && base.TF[a.id] === 0)).map(a => a.id).sort(), 'AND binds tighter than OR');
  eq([...Fb.evalFilter(P0, { conds: [{ field: 'start', op: '≥', value: '2024-10-01' }] }, fctx).ids].sort(), P0.activities.filter(a => base.S[a.id] >= 78).map(a => a.id).sort(), 'date condition against the CPM start (day 78 = 1-Oct-24)');
  { // the toolbar menu (Gantt and Data toolbars): saved filters with counts, one filter state for every view, sorting rows
    const FM = await import('../src/workspace/logic/filterMenu.js');
    const pf = { ...P0, ext: { ...(P0.ext || {}), F24: Fb.saveFilter(P0, 'Critical LAB', { conds: [{ field: 'tf', op: '≤', value: '0' }, { join: 'AND', field: 'resource', op: '=', value: 'LAB' }] }) } };
    const rows = FM.savedRows(pf, fctx);
    ok(rows.length === 1 && rows[0].name === 'Critical LAB' && rows[0].count === 10 && rows[0].of === 30, 'saved filter listed with its row count (10 of 30)');
    const fs = FM.filterState(pf, rows[0].def, fctx, 'Critical LAB');
    ok(fs && fs.ids.length === 10 && fs.label === 'Critical LAB' && fs.chips[0].id === 'f' && fs.def === rows[0].def, 'filter state: ids, label, chip, definition');
    eq(FM.filterState(pf, { conds: [] }, fctx, 'x'), null, 'an empty definition is no filter');
    eq(FM.hiddenCount(fs, 30), 20, '20 rows hidden by the filter');
    eq(FM.hiddenCount(null, 30), 0, 'no filter, nothing hidden');
    const items = [{ id: 'A2', name: 'b', dur: '10' }, { id: 'A10', name: 'a', dur: '9' }, { id: 'A1', name: 'c', dur: '9' }];
    eq(FM.sortRows(items, { key: 'id', dir: 'asc' }).map(x => x.id), ['A1', 'A2', 'A10'], 'ID sorts naturally (A2 before A10)');
    eq(FM.sortRows(items, { key: 'dur', dir: 'desc' }).map(x => x.id), ['A2', 'A10', 'A1'], 'duration descending, ties keep the input order');
    eq(FM.sortRows(items, null).map(x => x.id), ['A2', 'A10', 'A1'], 'no sort = initial order');
    eq(FM.sortRows(items, { key: 'tf', dir: 'asc' }).map(x => x.id), ['A2', 'A10', 'A1'], 'a key the table does not carry leaves the order');
  }
  const bm = Fb.beam(P0, 'A14', fctx);
  ok(bm.size === 23 && ['A1', 'A2', 'A3', 'A4', 'A6', 'A7', 'A9', 'A11', 'A12'].every(id => bm.has(id)) && bm.has('A30') && !bm.has('A5'), 'beam of A14: 9 before + itself + 13 after = 23 rows');
  const bd = Fb.beam(P0, 'A14', fctx, true);
  ok(bd.size < bm.size && bd.has('A12') && !bd.has('A11'), 'driving beam keeps driving links only (A11 does not drive A12)');
  const info = openEndInfo(P0, base);
  ok(Fb.evalFilter(P0, { topology: 'noPred' }, fctx).count === info.openStarts.length && Fb.evalFilter(P0, { topology: 'noSucc' }, fctx).count === info.openEnds.length, 'no-predecessor / no-successor counts equal the DCMA open ends');
  const lp = Fb.evalFilter(P0, { topology: 'driving' }, fctx);
  ok(lp.ids.has('A30') && lp.ids.has('A14') && [...lp.ids].every(id => base.TF[id] === 0), 'driving path: all on the critical path');
  const pdd = { ...P0, dataDate: 10 };
  eq([...Fb.performanceSet(pdd, base)].sort(), ['A1', 'A2', 'A3'], 'Performance Input at data date day 10: A1 A2 A3');
  ok(Fb.evalFilter(P0, { uses: { kind: 'resource', id: 'PIL' } }, fctx).count === 2, 'only activities that use PIL: A7 A8');
  ok(Fb.evalFilter(P0, { uses: { kind: 'resource', id: 'PIL' }, invert: true }, fctx).count === 28, 'invert');
  ok(Fb.evalFilter(P0, { sel: { mode: 'only', ids: ['A4', 'A5'] } }, fctx).count === 2 && Fb.evalFilter(P0, { sel: { mode: 'hide', ids: ['A4', 'A5'] } }, fctx).count === 28, 'show only / hide selected');
  ok(Fb.evalFilter(P0, { uses: { kind: 'resource', id: 'LAB' }, combine: new Set(['A4', 'A14']) }, fctx).count === 1, 'combine with the current filter');
  const lf = Fb.evalFilter(P0, { linkConds: [{ field: 'lag', op: '≠', value: '0' }] }, fctx);
  ok(lf.links.size === 3 && [...lf.links].sort().join() === 'A25<A23:SS,A27<A24:FS,A6<A4:SS' && lf.count === 6, 'link filter Lag ≠ 0: 3 links, 6 activities with filtered links');
  ok(Fb.evalFilter(P0, { linkConds: [{ field: 'lag', op: '≠', value: '0' }], linkMode: 'links' }, fctx).count === 30, 'filtered links only: rows untouched');
  ok(Fb.evalFilter(P0, { conds: [{ field: 'notes', op: 'is empty', value: '' }] }, fctx).count === 30, 'is empty');
  const sv = Fb.saveFilter(P0, 'Critical groundworks', { conds: [{ field: 'tf', op: '≤', value: '0' }, { join: 'AND', field: 'wbs', op: '=', value: 'Groundworks & foundations' }] });
  const pS = { ...P0, ext: { F24: sv } };
  eq([...Fb.evalFilter(pS, Fb.savedOf(pS)[0].def, fctx).ids].sort(), ['A12', 'A4', 'A7', 'A9'], 'saved filter Critical groundworks: A4 A7 A9 A12');
  ok(Fb.removeFilter(pS, 'Critical groundworks').saved.length === 0 && JSON.parse(JSON.stringify(sv)).saved[0].name === 'Critical groundworks', 'saved filters are plain JSON on the project; remove');
  ok(/tf ≤ 0 · |tf ≤ 0 AND/.test(Fb.describe(Fb.savedOf(pS)[0].def)), 'describe: ' + Fb.describe(Fb.savedOf(pS)[0].def));
}

// ---------------------------------------------------------------- F20 selector bar and layouts
section('F20 selector bar and layouts');
{
  const SB = await import('../src/workspace/logic/selectorBar.js');
  const L = await import('../src/analysis/gantt/layouts.js');
  const U = await import('../src/workspace/logic/userFields.js');
  const TE = await import('../src/workspace/logic/tableEngine.js');
  const st = SB.structures(P0), by = Object.fromEntries(st.map(s => [s.id, s]));
  ok(by.wbs.available && by.obs.available && by.code.available && !by.rbs.available && /not part of the day-grid/.test(by.rbs.reason) && !by.mbs.available, 'structures: WBS / OBS / code available, RBS / MBS disabled with the reason');
  ok(SB.structures(U.migrateCodes(P0)).find(s => s.id === 'uf.Discipline').available, 'an enumerated user field is a code dimension');
  ok(!SB.objectViews(P0).find(v => v.id === 'mat').available, 'Materials view hidden until the project has materials');
  eq(SB.maxLevel(P0), 1, 'Riverside WBS depth 1');
  eq(SB.currentPhase(P0, base, 'A14'), 'Superstructure', 'phase of the selection');
  eq(SB.currentPhase(P0, base, null), 'Set-up & enabling', 'phase working at the data date');
  const g = TE.buildRows('activities', P0, { structure: 'code' }, { cpm: base });
  ok(g[0].kind === 'group' && g.filter(r => r.kind === 'group').length === 8 && g.filter(r => r.kind === 'row').length === 30, 'table grouped by activity code: 7 codes + "No code"');
  const gu = TE.buildRows('activities', U.migrateCodes(P0), { structure: 'uf.Discipline' }, { cpm: base });
  ok(gu.find(r => r.kind === 'group' && r.name === 'Excavation').count === 2, 'table grouped by the Discipline user field');
  // layouts: the Gantt store carries the tables; reload and file round trip identical
  const store = (() => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } }; })();
  const tables = { activities: { cols: [{ id: 'id' }, { id: 'name', w: 200, title: 'Task' }, { id: 'dur' }], structure: 'wbs', altNames: false } };
  const settings = SB.layoutSettings({ ...L.DEFAULT_SETTINGS, zoom: 'month', structure: 'wbs', expandLevel: 1 }, tables, { activities: { key: 'tf', dir: 'asc' } }, { name: 'Critical only', conds: [{ field: 'tf', op: '≤', value: '0' }] });
  const rec = L.saveLayout(store, L.makeLayout({ name: 'TAM', settings, owner: 'u1', project: 'P' }));
  const back = L.listLayouts(store, { user: 'u1', project: 'P' }).find(l => l.id === rec.id);
  eq(back.settings.tables, tables, 'a saved layout keeps the table columns, widths and renamed titles');
  ok(back.settings.sorts.activities.key === 'tf' && back.settings.filterDef.name === 'Critical only' && back.settings.zoom === 'month', 'sort, filter and time scale ride along');
  const file = L.exportLayout(back), imp = L.importLayout(store, file, { user: 'u2', project: 'P' });
  eq(imp.settings.tables, tables, 'save to file / load from file: identical tables');
  ok(imp.owner === 'u2' && imp.scope === 'user', 'an imported layout becomes the importer\'s own');
  assert.throws(() => L.publishLayout(store, { name: 'x', settings, owner: 'u1', project: 'P' }, { role: 'editor' }), /admin/); n++;
  ok(L.publishLayout(store, { name: 'Team', settings, owner: 'u1', project: 'P' }, { role: 'owner' }).scope === 'project', 'publish to project: admin only');
  const rows = SB.managerRows(L.listLayouts(store, { user: 'u1', project: 'P' }), { [rec.id]: 5 }, 'u1');
  ok(rows.find(r => r.name === 'TAM').mine && rows.find(r => r.name === 'TAM').lastUsed === 5 && rows.find(r => r.name === 'Team').shared && rows.some(r => r.builtin), 'manager rows: owner, scope, last used');
  const chips = SB.layoutContents(settings).map(c => c.k);
  ok(['columns', 'widths', 'titles', 'sort', 'filter', 'structure', 'level', 'scale'].every(k => chips.includes(k)), 'what a layout stores: ' + chips.join(', '));
}

// ---------------------------------------------------------------- board T-08: Cost components and Materials pages
section('T-08 cost components per component, materials plan');
{
  const CM = await import('../src/workspace/logic/costModel.js'), MT = await import('../src/workspace/logic/materials.js'), RM = await import('../src/workspace/logic/resModel.js');
  const { costComponentRows, materialPlanRows } = await import('../src/workspace/logic/f01Plan.js'), { makeCtx } = await import('../src/workspace/logic/ctx.js');
  const comp = (id, code, extra) => ({ id, code, name: code + ' name', basis: 'fixed', unitCost: 1, system: null, ...extra });
  let m = CM.seedModel(P0);
  m = { ...m, components: [...m.components, comp('sp_inc', 'inc'), comp('sp_cnc', 'cnc'), comp('sp_calc', 'clc', { basis: 'formula', formula: 'inc * 2' })],
    entries: [{ id: 'E1', comp: 'sp_cnc', kind: 'activity', obj: 'A4', fix: 450000, hour: null, vol: null, volume: null, fact: null }] };
  let Q = RM.withExt(P0, 'F32', m);
  Q = RM.withExt(Q, 'F17', { v: 1, res: { EXC: { costs: [{ comp: 'sp_inc', perHour: 10 }] } } });
  const ctx2 = makeCtx(Q, base, '2024-07-15'), calc = CM.calcModel(m, ctx2);
  const a4 = Q.activities.find(a => a.id === 'A4'), hrs = RM.readAssignments({ ...Q, activities: [a4] }).byAct.get('A4').find(r => r.code === 'EXC').hours;
  const form = propsOf(Q, 'A4', ctx).costEntries, rows = costComponentRows(Q, 'A4', form, calc), by = Object.fromEntries(rows.map(r => [r.code, r]));
  eq(rows.map(r => r.code), ['FX', 'inc', 'cnc', 'clc'], 'one row per non-system component (hire / time-related components excluded)');
  ok(hrs > 0 && Math.abs(by.inc.fromRes - Math.round(hrs * 10 * 100) / 100) < 0.011, 'inc From resources = assignment hours x per-hour amount of F17 (' + hrs + ' h x 10)');
  ok(by.cnc.entry === 0 && by.cnc.fix === '450000' && by.cnc.fromRes === 0 && by.cnc.total === 450000, 'cnc: the activity entry gives Fixed 450000, From resources 0, Total 450000');
  ok(by.inc.entry === -1 && by.inc.fix === '' && by.inc.total === by.inc.fromRes, 'inc: no entry, Total = From resources');
  ok(by.clc.calculated && !by.inc.calculated, 'a formula component is marked calculated (takes no entry)');
  eq(costComponentRows(Q, 'A4', form, null).map(r => r.total), [null, null, null, null], 'no calc: Total unknown, never a guess');
  eq(costComponentRows(P0, 'A4', [], null), [], 'no F32: no rows');
  // materials: a per-hour entry on a resource of A4 shows on A4 (the board's Fuel: plan total = the sum over the resources of the activity)
  let M = MT.addMaterial(MT.emptyMaterials(), { code: 'Fuel', name: 'Fuel', unit: 'l' }).model;
  const mid = M.materials[0].id;
  M = MT.addEntry(M, { mat: mid, kind: 'resource', obj: 'EXC', mode: 'hour', rate: 20 }).model;
  M = MT.addEntry(M, { mat: mid, kind: 'activity', obj: 'A4', mode: 'fixed', qty: -50 }).model;
  const MP = RM.withExt(Q, 'F59', M), ev = MT.consumptionEvents(M, makeCtx(MP, base, '2024-07-15')).filter(e => e.act === 'A4');
  const mr = materialPlanRows(MP, 'A4', makeCtx(MP, base, '2024-07-15'));
  eq(mr.length, 1, 'one material row for A4');
  ok(mr[0].modes.includes('hour') && mr[0].modes.includes('fixed'), 'modes: per hour (resource entry) and fixed (own entry)');
  ok(Math.abs(mr[0].consumption - ev.filter(e => e.qty > 0).reduce((s, e) => s + e.qty, 0)) < 1e-9 && mr[0].consumption > 0, 'Consumption = the per-hour entry over the resource hours (' + mr[0].consumption + ')');
  ok(mr[0].supply === 50 && Math.abs(mr[0].total - (mr[0].consumption - 50)) < 1e-9, 'Supply = a negative quantity, Plan total = Consumption - Supply');
  eq(materialPlanRows(MP, MP.activities.find(a => !((a.req || {}).EXC > 0)).id, makeCtx(MP, base, '2024-07-15')).length, 0, 'an activity no entry reaches has no material rows');
  eq(materialPlanRows(P0, 'A4', makeCtx(P0, base, '2024-07-15')), [], 'no F59: no rows');
}

// ---------------------------------------------------------------- board T-08 round 2: Assigned as, Load message
section('T-08 r2 assigned-as options');
{
  const CR = await import('../src/workspace/logic/crews.js'), { assignAsOptions } = await import('../src/workspace/logic/f01Plan.js');
  const m = (await import('../src/i18n/ws/c01.js')).default;
  ok(m.en['ws.f01.err_load'] === 'Load must be between 0 and 100.' && m.id['ws.f01.err_load'], 'board text for a Load out of range, en + id');
  let Q = CR.addCrew(P0, { code: 'CRW1', name: 'Dig crew', members: [{ kind: 'R', code: 'EXC', units: 1, load: 100 }] }).project;
  Q = CR.setSkill(Q, { code: 'SK1', name: 'Diggers', type: 'quantity', members: [{ res: 'EXC', priority: 1, load: 100 }] }).project;
  Q = CR.addCrew(Q, { code: 'CSK1', name: 'Digger pool', members: [{ kind: 'P', code: 'SK1', units: 1, load: 100 }] }).project;
  const o = assignAsOptions(Q, 'EXC', []);
  eq(o.crew, ['CRW1'], 'crew options: crews that list the resource'); eq(o.skill, ['CSK1'], 'skill options: single-pool crews whose skill resolves to the resource');
  eq(assignAsOptions(Q, 'EXC', ['CRW1']).crew, [], 'a crew already on the activity is not offered again');
  eq(assignAsOptions(Q, 'LAB', []), { crew: [], skill: [] }, 'no crew or skill holds LAB: nothing to offer');
}

console.log('test-ws-c01: ' + n + ' checks passed');
