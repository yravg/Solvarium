// Track 1 Unit & Integration Tests: Calendars, Resources, Multi-Resource Assignments, Stacked Histogram & Levelling Parity
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as CB from '../src/workspace/logic/calendarBook.ts';
import * as MST from '../src/workspace/logic/resMaster.ts';
import * as RM from '../src/workspace/logic/resModel.js';
import * as LD from '../src/workspace/logic/loading.ts';
import * as P6R from '../src/workspace/p6bp/resources.ts';
import { buildUsageProfile } from '../src/workspace/p6bp/dockPanes.ts';
import { editActivity } from '../src/workspace/logic/inspector.ts';
import { p6LevelProject } from '../src/workspace/logic/p6LiveEngine.ts';
import {
  computeAssignmentTotals,
  buildStackedHistogram,
  computeWorkdayMask,
  resourceCalendarOf,
  resourceOvertimeRateOf,
  calendarHoursPerDay,
} from '../src/workspace/logic/parityResCal.ts';

let passed = 0;
const ok = (cond, msg) => {
  assert.ok(cond, msg);
  console.log('  PASS ', msg);
  passed++;
};

function makeTestProject() {
  const startIso = '2026-06-01'; // Monday
  const H = 120;
  const wd5 = E.makeCalendar('wd5', '5-day week', [true, true, true, true, true, false, false], 0, H);
  wd5.hoursPerDay = 8;
  return {
    key: 'custom',
    name: 'Parity Test',
    startDate: startIso,
    horizon: H,
    defaultCal: 'wd5',
    currency: '$',
    calendars: { wd5 },
    roles: [{ id: 'R_ENG', code: 'ENG', name: 'Engineer' }],
    resources: [
      { id: 'CREW', name: 'Crew A', cap: 2, rate: 800, type: 'RT_Labor', role: 'R_ENG', color: '#3E7CB1' },
    ],
    activities: [
      { id: 'A1', name: 'Excavation', dur: 5, cal: 'wd5', preds: [], req: { CREW: 2 } },
      { id: 'A2', name: 'Rebar', dur: 5, cal: 'wd5', preds: [], req: { CREW: 2 } },
      { id: 'A3', name: 'Concrete', dur: 3, cal: 'wd5', preds: [{ id: 'A1', type: 'FS', lag: 0 }, { id: 'A2', type: 'FS', lag: 0 }], req: { CREW: 1 } },
    ],
  };
}

console.log('1. Calendars: workweek, hours/day, holidays, activity & resource calendar assignment + F9');
{
  const p0 = makeTestProject();
  const baseCpm = E.solveCPM(p0);
  ok(baseCpm.ok && baseCpm.F.A1 === 5, `baseline A1 finishes day 5 (got ${baseCpm.F.A1})`);

  // Create new calendar CAL1 with 10h/day Mon-Fri and a holiday on 2026-06-03 (Wednesday, day 2)
  let book = CB.readBook(p0, { startIso: p0.startDate });
  ok(book.resources.length === 1 && book.resources[0].code === 'CREW', 'readBook exposes resources on non-Spider projects');

  const added = CB.addCalendar(book, { code: 'CAL1', name: 'Site 10h', preset: 'monsat10' });
  ok(!added.error, 'addCalendar CAL1 succeeded');
  book = added.book;
  const cal1 = book.calendars.find(c => c.code === 'CAL1');
  const exc = CB.addException(book, 'CAL1', { from: '2026-06-03', to: '2026-06-03', weekCode: '0', name: 'Site Holiday' });
  ok(!exc.error, 'addException holiday on 2026-06-03 succeeded');
  book = exc.book;

  // Assign CAL1 to resource CREW in F03 book
  const rcal = CB.setResourceCalendar(book, 'CREW', 'CAL1');
  ok(!rcal.error, 'setResourceCalendar works on non-Spider projects');
  book = rcal.book;

  const wr = CB.writeBook(p0, book, { E, startIso: p0.startDate });
  ok(!wr.error, 'writeBook succeeded');
  let p1 = wr.project;

  ok(Math.abs(p1.calendars.CAL1.hoursPerDay - 10) < 1e-6, `CAL1 preserves hoursPerDay = 10 (got ${p1.calendars.CAL1.hoursPerDay})`);
  ok(p1.calendars.CAL1.isWork[2] === 0, 'CAL1 marks 2026-06-03 (day 2) as non-working holiday');
  ok(p1.calendars.CAL1.isWork[5] === 1, 'CAL1 marks Saturday (day 5) as working under Mon-Sat 10h');
  ok(p1.calendars.CAL1.isWork[6] === 0, 'CAL1 marks Sunday (day 6) as non-working');
  ok(resourceCalendarOf(p1, p1.resources[0]) === 'CAL1' && p1.resources[0].cal === 'CAL1', 'resource calendar synced to r.cal and ext.F17');

  const used = CB.whereUsed(p1, CB.readBook(p1, { startIso: p1.startDate }), 'CAL1');
  ok(used.resources.includes('CREW'), 'whereUsed counts resource calendars on non-Spider projects');

  // Assign CAL1 to A1 and run F9 (solveCPM): 5 working days with day 2 holiday -> occupies days 0,1,3,4,5 -> F = 6
  const edCal = editActivity(p1, 'A1', 'cal', 'CAL1');
  ok(edCal.ok, 'assign CAL1 to activity A1');
  p1 = edCal.project;
  const cpm1 = E.solveCPM(p1);
  ok(cpm1.ok && cpm1.F.A1 === 6, `F9 respects CAL1 holiday + Sat workweek: A1 finishes day 6 (got ${cpm1.F.A1})`);
  ok(calendarHoursPerDay(p1, 'CAL1') === 10, 'calendarHoursPerDay reads 10h/day for CAL1');
}

console.log('2. Resources & Multi-Resource Assignments: types, rates, overtime, budgeted work & live cost');
{
  let p = makeTestProject();
  // Create Equipment and Material resources with overtime rate and calendar
  const rEq = MST.addResource(p, { id: 'CRANE', name: 'Tower Crane', cap: 1, perHour: 150, overtimeRate: 225, type: 'nonlabour', calendar: 'wd5' });
  ok(!rEq.error, 'addResource equipment with overtimeRate & calendar');
  p = rEq.project;
  const rMat = MST.addResource(p, { id: 'CONC', name: 'Concrete m3', cap: 50, perHour: 20, overtimeRate: 0, type: 'material' });
  ok(!rMat.error, 'addResource material');
  p = rMat.project;

  const eqRes = p.resources.find(r => r.id === 'CRANE');
  ok(eqRes.type === 'RT_Equip' && eqRes.cal === 'wd5' && resourceOvertimeRateOf(p, eqRes) === 225, 'Equipment resource persists RT_Equip, calendar, overtimeRate');
  const eqChoices = P6R.resourceChoices(p, { display: 'nonlabor' });
  ok(eqChoices.some(r => r.id === 'CRANE') && !eqChoices.some(r => r.id === 'CREW'), 'P6BP resourceChoices filters Equipment accurately');
  const matChoices = P6R.resourceChoices(p, { display: 'material' });
  ok(matChoices.some(r => r.id === 'CONC'), 'P6BP resourceChoices filters Material accurately');

  // Edit overtime rate via setResource
  const edRes = MST.setResource(p, 'CREW', { overtimeRate: 150, type: 'labour' });
  ok(!edRes.error && resourceOvertimeRateOf(edRes.project, edRes.project.resources.find(r => r.id === 'CREW')) === 150, 'setResource updates overtimeRate');
  p = edRes.project;

  // Assign multiple resources to A1 (CREW 2 + CRANE 1) via P6BP and verify live units, budgeted work & cost
  const asg1 = P6R.assignResource(p, 'A1', 'CRANE', 1);
  ok(!asg1.error, 'assign second resource CRANE to A1');
  p = asg1.project;
  const tot1 = computeAssignmentTotals(p, p.activities.find(a => a.id === 'A1'));
  ok(tot1.count === 2 && tot1.totalUnits === 3, `multi-resource totals: 2 resources, 3 u/d (got ${tot1.count}, ${tot1.totalUnits})`);
  // A1 dur=5, 8h/d -> CREW: 2*5*8=80h @ $100/h = $8000; CRANE: 1*5*8=40h @ $150/h = $6000 -> total 120h, $14000
  ok(tot1.totalHours === 120 && tot1.totalCost === 14000, `live work & cost: 120h, $14000 (got ${tot1.totalHours}h, $${tot1.totalCost})`);

  // Edit budgeted work in P6BP -> unitsPerDay & remaining recalculate live!
  const a1 = p.activities.find(a => a.id === 'A1');
  const craneIdx = a1.asg.findIndex(g => g.rsrc === 'CRANE');
  const edBud = P6R.setAssignment(p, 'A1', craneIdx, { budgeted: 10 }); // 10 units over 5 days = 2 u/d
  ok(!edBud.error, 'edit budgeted work on CRANE');
  p = edBud.project;
  const a1AfterBud = p.activities.find(a => a.id === 'A1');
  ok(a1AfterBud.asg[craneIdx].unitsPerDay === 2 && a1AfterBud.asg[craneIdx].remaining === 10 && a1AfterBud.req.CRANE === 2,
    `budgeted=10 recalcs unitsPerDay=2, remaining=10, req.CRANE=2 (got u=${a1AfterBud.asg[craneIdx].unitsPerDay}, rem=${a1AfterBud.asg[craneIdx].remaining}, req=${a1AfterBud.req.CRANE})`);

  // Edit units via Inspector -> keeps a.asg in sync!
  const edInsp = editActivity(p, 'A1', 'req:CRANE', '1');
  ok(edInsp.ok, 'edit req:CRANE via Inspector');
  p = edInsp.project;
  const a1AfterInsp = p.activities.find(a => a.id === 'A1');
  ok(a1AfterInsp.asg[craneIdx].unitsPerDay === 1 && a1AfterInsp.asg[craneIdx].budgeted === 5,
    `Inspector edit keeps a.asg synced (unitsPerDay=${a1AfterInsp.asg[craneIdx].unitsPerDay}, budgeted=${a1AfterInsp.asg[craneIdx].budgeted})`);

  // Edit units via resModel (F11) -> keeps a.asg in sync too!
  const edF11 = RM.setAssignment(p, RM.keyOf('A1', 'r', 'CREW'), { number: 3 });
  ok(!edF11.error, 'edit CREW units via F11 resModel');
  p = edF11.project;
  const crewAsg = p.activities.find(a => a.id === 'A1').asg.find(g => g.rsrc === 'CREW');
  ok(crewAsg.unitsPerDay === 3 && crewAsg.budgeted === 15, `F11 edit keeps a.asg synced (u=${crewAsg.unitsPerDay}, bud=${crewAsg.budgeted})`);
}

console.log('3. Resource Histogram & Over-allocation: stacked demand, capacity line, role filter, driving activities');
{
  let p = makeTestProject();
  p = MST.addResource(p, { id: 'CRANE', name: 'Tower Crane', cap: 1, perHour: 150, type: 'nonlabour' }).project;
  p = editActivity(p, 'A1', 'req:CRANE', '1').project;
  const cpm = E.solveCPM(p);
  const R = RM.readResources(p);
  const lm = LD.loadingModel({ project: p, resources: R, usage: cpm.usage, S: cpm.S, F: cpm.F, makespan: cpm.makespan });

  // Units mode stacked histogram for CREW (A1=2 + A2=2 = 4 > cap 2 in week 1)
  const histUnits = buildStackedHistogram({
    project: p,
    rows: lm.res,
    S: cpm.S,
    F: cpm.F,
    span: lm.span,
    bucket: 'week',
    mode: 'units',
    day0: Date.parse('2026-06-01T00:00:00Z'),
    hpd: 8,
    selectedResourceId: 'CREW',
  });
  ok(histUnits.overCount >= 1 && histUnits.peak === 4 && histUnits.capPeak === 2,
    `CREW units histogram flags overload (peak=${histUnits.peak}, cap=${histUnits.capPeak}, over=${histUnits.overCount})`);
  const ovB = histUnits.buckets.find(b => b.over);
  ok(ovB.drivers.some(d => d.actId === 'A1') && ovB.drivers.some(d => d.actId === 'A2'),
    'over-allocated bucket identifies both driving activities A1 and A2');

  // Hours mode respects 5-day workweek (5 workdays * 2 cap * 8h = 80h cap, NOT 7*2*8=112h!)
  const histHrs = buildStackedHistogram({
    project: p,
    rows: lm.res,
    S: cpm.S,
    F: cpm.F,
    span: lm.span,
    bucket: 'week',
    mode: 'hours',
    day0: Date.parse('2026-06-01T00:00:00Z'),
    hpd: 8,
    selectedResourceId: 'CREW',
  });
  ok(histHrs.buckets[0].cap === 80 && histHrs.buckets[0].total === 160 && histHrs.buckets[0].over === true,
    `hours mode respects 5-day calendar capacity (total=${histHrs.buckets[0].total}h, cap=${histHrs.buckets[0].cap}h)`);

  // Role/Type filter isolates Equipment only
  const histEq = buildStackedHistogram({
    project: p,
    rows: lm.res,
    S: cpm.S,
    F: cpm.F,
    span: lm.span,
    bucket: 'week',
    mode: 'units',
    day0: Date.parse('2026-06-01T00:00:00Z'),
    hpd: 8,
    selectedResourceId: '__all__',
    roleFilter: 'type:nonlabour',
  });
  ok(histEq.peak === 1 && histEq.capPeak === 1 && histEq.overCount === 0,
    `role/type filter isolates Equipment (peak=${histEq.peak}, cap=${histEq.capPeak}, over=${histEq.overCount})`);

  // P6BP Usage Profile respects calendar workdays & populates drivers
  const prof = buildUsageProfile(p, cpm, 'CREW', { bucketDays: 7 });
  ok(prof.buckets[0].cap === 10 && prof.buckets[0].units === 20 && prof.buckets[0].overload === 10,
    `P6BP UsageProfile skips Sat/Sun in 7-day bucket (units=${prof.buckets[0].units}, cap=${prof.buckets[0].cap}, over=${prof.buckets[0].overload})`);
  ok(prof.buckets[0].drivers.some(d => d.actId === 'A1') && prof.buckets[0].drivers.some(d => d.actId === 'A2'),
    'P6BP UsageProfile exposes driving activities for clicked bar');

  // Verify workday mask helper directly
  const wdMask = computeWorkdayMask(p, 'wd5');
  ok(wdMask(0) === true && wdMask(5) === false && wdMask(6) === false, 'computeWorkdayMask accurately flags Mon working, Sat/Sun off');
}

console.log('4. Resource Levelling: resolves over-allocations & shows before/after finish impact');
{
  const p = makeTestProject();
  const cpm = E.solveCPM(p);
  ok(cpm.overloads.length > 0 && cpm.makespanWd === 8, `unlevelled has overloads (${cpm.overloads.length}) and 8 wd makespan`);

  const order = E.makeOrder(p, 'LST', 1, cpm);
  const airl = E.airl(p, order);
  ok(airl.ok !== false && airl.overloads.length === 0 && airl.makespanWd > cpm.makespanWd,
    `AIRL levelling resolves all overloads (over=${airl.overloads.length}) and shifts finish ${cpm.makespanWd} -> ${airl.makespanWd} wd`);

  const p6Lvl = p6LevelProject(p, { startDate: p.startDate });
  ok(p6Lvl.ok && p6Lvl.overloads.length === 0 && p6Lvl.makespanWd > cpm.makespanWd,
    `P6 minute levelling resolves all overloads (over=${p6Lvl.overloads.length}) and shifts finish ${cpm.makespanWd} -> ${p6Lvl.makespanWd} wd`);
}

console.log(`\ntest-parity-resources-calendars: ${passed}/${passed} passed`);
