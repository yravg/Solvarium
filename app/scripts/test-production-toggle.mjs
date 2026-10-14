// T-08 production switch (ext.F01.useProduction, default off): the Prod / Load of an assignment drive the duration of a Productivity activity.
//   off = the assignment keeps the productivity, the duration stays; on = Duration[Rem] = Volume[Rem] / sum(Prod x Number x Load / 100), the F04 rule.
import * as E from '../src/engine/engine.js';
import * as RM from '../src/workspace/logic/resModel.js';
import * as AT from '../src/workspace/logic/activityTypes.js';
import { applyProps, propsOf, mirrorProduction, syncProduction } from '../src/workspace/logic/activityProps.js';
import { useProduction } from '../src/workspace/logic/engineOptions.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ' - got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b));

const H = 60;
const mk = (ext) => ({
  key: 'pt', name: 'pt', unit: 'd', horizon: H, defaultCal: 'all7', calendars: { all7: E.makeCalendar('all7', 'Continuous', [1, 1, 1, 1, 1, 1, 1], 0, H) },
  resources: [{ id: 'R', name: 'R', cap: 5, rate: 10 }],
  activities: [
    { id: 'P', name: 'P', dur: 1, preds: [], req: { R: 2 }, cal: 'all7', crash: null, dph: 'Productivity', vol: { plan: 160, done: 0, unit: 'm' }, prod: {}, load: {} },
    { id: 'D', name: 'D', dur: 3, preds: [], req: { R: 2 }, cal: 'all7', crash: null },
  ],
  dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '', ext: ext || {},
});
const on = (p) => ({ ...p, ext: { ...p.ext, F01: { useProduction: true } } });
const hpd = AT.hpdFor(mk(), 'all7');

ok(!useProduction(mk()) && !useProduction(mk({ F01: { useProduction: 'yes' } })), 'default off; only true turns it on');
ok(useProduction(on(mk())), 'on');

// off: the productivity is stored on the assignment, the duration stays
const p0 = RM.setAssignment(mk(), 'P|r|R', { prod: 5, load: 100 }).project;
eq(RM.readAssignments(p0).rows.find(r => r.act === 'P').prod, 5, 'productivity stored with the assignment');
const m0 = mirrorProduction(p0, 'P', 'R');
ok(m0.project === p0, 'off: mirrorProduction returns the same project');
eq(p0.activities[0].dur, 1, 'off: duration stays');

// on: rate = 5 x 2 x 100 % = 10 / h, 160 / 10 = 16 h
const p1 = on(p0), m1 = mirrorProduction(p1, 'P', 'R');
eq(m1.project.activities[0].prod, { R: 5 }, 'on: Prod mirrored to the activity');
eq(m1.project.activities[0].durH, 16, 'on: 16 hours');
eq(m1.project.activities[0].dur, Math.max(1, Math.round(16 / hpd)), 'on: whole days from the work day (' + hpd + ' h)');
ok(m1.project.activities[1].prod === undefined && m1.project.activities[1].dur === 3, 'a Duration activity is never touched');

// Load 50 % halves the rate
const p2 = on(RM.setAssignment(mk(), 'P|r|R', { prod: 5, load: 50 }).project);
eq(mirrorProduction(p2, 'P', 'R').project.activities[0].durH, 32, 'Load 50 %: 32 hours');

// switch turned on: every Productivity activity follows
const s = syncProduction(on(p0));
eq(s.project.activities[0].durH, 16, 'sync: Productivity activity recomputed');
eq(s.project.activities[1].dur, 3, 'sync: Duration activity untouched');
ok(syncProduction(p0).project.activities[0].durH === undefined, 'sync with the switch off changes nothing');

// no productivity typed: nothing to mirror, no error
ok(mirrorProduction(on(mk()), 'P', 'R').project.activities[0].dur === 1, 'no Prod: unchanged');

// through applyProps (the Resources page Apply): the edit mirrors only when on
const form = (p) => { const f = propsOf(p, 'P'); return { ...f, asg: { ...f.asg, R: { ...f.asg.R, prod: '5' } } }; };
const a1 = applyProps(on(mk()), 'P', form(on(mk())));
ok(!a1.errors.length, 'applyProps: no error ' + JSON.stringify(a1.errors));
eq(a1.project.activities[0].durH, 16, 'applyProps on: duration follows the productivity typed');
const a0 = applyProps(mk(), 'P', form(mk()));
ok(!a0.errors.length && a0.project.activities[0].dur === 1 && a0.project.activities[0].durH === undefined, 'applyProps off: duration stays');

console.log(`production-toggle: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
