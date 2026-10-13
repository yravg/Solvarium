// Parity chain "structs" task 3 (RES-005, W-05 / W-06 / W-07 / W-27): recurring productivity periods, the overtime "cost-time" mode read by cost and
// working time, the skill priority order by an additional field and skill fixing by WBS, NumPlan / NumFact / WorkLoadAvailability / Quantity [Deficit] columns.
// Spider statements this suite follows (PRD Spider Project, 7.3 / 7.4 / RES-005 / RES-006 / RSC43 probe):
//   * "Productivity periods: productivity varies by period (e.g. seasonal)"; "Resource periods (availability and cost with recurrence and % change)"
//   * "Overtime rules (week + calendar + % per cost component) applied to costs and optionally to working time"
//   * "Skill priority order: the resource's priority within the skill -> an additional field -> the cheaper resource" (PRIORPOOL / PRIORPOOLFIELD / POOLORDERASC;
//     probe RSC43: equal priority, field Code ascending picks R1, descending picks R2)
//   * "Fix resource skills and a WBS for skill fixing: reuse the same resource within a phase"
//   * resource columns NumPlan, NumFact, WorkLoadAvailability, f_NumberDeficit (Quantity [Deficit])
// ASSUMED (the docs do not say, marked "ASSUMED:" in the code): the recurrence units of a productivity period are the ones of a resource period; overtime that also
// lengthens working time adds the tier hours to the days the calendar already works; WorkLoadAvailability = available units x hours over the plan's working days;
// a skill field is the resource Code or Name; the phase of skill fixing is the WBS node at a given depth. Every number is hand-computed. No client data.
// There is no real Spider export on this machine for these columns, so no real-export gate runs (it would SKIP).
// Usage: node scripts/test-res-periods.mjs
import * as E from '../src/engine/engine.js';
import * as SP from '../src/io/spider.js';
import { build, act } from './spider-synth.mjs';
import * as RM from '../src/workspace/logic/resModel.js';
import * as PR from '../src/workspace/logic/periods.js';
import * as OT from '../src/workspace/logic/overtime.js';
import * as CR from '../src/workspace/logic/crews.js';
import * as MST from '../src/workspace/logic/resMaster.js';
import { weekShifts } from '../src/workspace/logic/calShifts.js';
import { readSpiderResourceModel } from '../src/analysis/parity/spiderRsc.js';
import { runSpiderLevel } from '../src/analysis/parity/spiderLevel.js';
import { createSession } from '../src/workspace/logic/cmdSession.js';
import { effectOf } from '../src/workspace/logic/cmdRegistry.js';
import { spiderFromSource } from '../src/io/spiderCarry.js';
import { SPIDER_DIR } from './fixtures.mjs';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

let fails = 0, passes = 0, skips = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); ok(x === y, `${m}${x === y ? '' : `  [got ${x}, want ${y}]`}`); };
const near = (a, b, m, tol = 1e-9) => ok(Math.abs(a - b) <= tol, `${m}${Math.abs(a - b) <= tol ? '' : `  [got ${a}, want ${b}]`}`);
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 5).join(' | ')); } };
const D = (y, m, d) => Date.UTC(y, m - 1, d);

// ================================================================= W-07 recurring productivity periods
t('W-07 productivity periods recur like resource periods', () => {
  const months = Array(12).fill(100);
  const f = (dated, day) => PR.seasonalFactor({ months, dated }, day);
  eq(f([{ start: '2024-11-04', finish: '2024-11-08', pct: 50 }], D(2025, 11, 5)), 1, 'a dated period without repeat does not come back');
  eq(f([{ start: '2024-11-04', finish: '2024-11-08', pct: 50, repeat: 'yearly' }], D(2025, 11, 5)), 0.5, 'yearly: 5 Nov 2025 is inside 4-8 Nov');
  eq(f([{ start: '2024-11-04', finish: '2024-11-08', pct: 50, repeat: 'yearly' }], D(2025, 11, 10)), 1, 'yearly: 10 Nov 2025 is outside it');
  eq(f([{ start: '2024-01-15', finish: '2024-01-16', pct: 80, repeat: 'monthly' }], D(2024, 5, 15)), 0.8, 'monthly: the 15th of May');
  eq(f([{ start: '2024-01-15', finish: '2024-01-16', pct: 80, repeat: 'monthly' }], D(2024, 5, 17)), 1, 'monthly: the 17th is outside');
  eq(f([{ start: '2024-10-28', finish: '2024-10-29', pct: 50, repeat: 'weekly' }], D(2024, 11, 11)), 0.5, 'weekly: Monday 11 Nov');
  eq(f([{ start: '2024-10-28', finish: '2024-10-29', pct: 50, repeat: 'weekly' }], D(2024, 11, 13)), 1, 'weekly: Wednesday 13 Nov is outside');
  eq(f([{ start: '2024-10-28', finish: '2024-10-29', pct: 50, repeat: 'weekly' }], D(2024, 10, 21)), 1, 'a period does not reach back before its first instance');
  const two = [{ start: '2024-11-01', finish: '2024-11-30', pct: 90, repeat: 'yearly' }, { start: '2024-11-04', finish: '2024-11-08', pct: 50, repeat: 'yearly' }];
  eq([f(two, D(2025, 11, 5)), f(two, D(2025, 11, 20))], [0.5, 0.9], 'the instance that starts last wins (a week inside a month)');
  // 16 h from Monday 4 Nov 2024 with 50 % on Monday and Tuesday of every week: 4 + 4 + 8 productive hours = 3 working days
  const wd = (i) => { const d = new Date(D(2024, 11, 4) + i * 86400000).getUTCDay(); return d >= 1 && d <= 5; };
  const season = { months, dated: [{ start: '2024-10-28', finish: '2024-10-29', pct: 50, repeat: 'weekly' }] };
  near(PR.seasonalDays({ hours: 16, hpd: 8, start: 0, day0Ms: D(2024, 11, 4), isWork: wd, season }), 3, '16 h with 50 % on Mon + Tue: 4 + 4 + 8 = 3 days');
  // validation and storage
  let p = E.buildConstruction();
  const set = (dated) => PR.setSeason(p, 'CRP', { months, dated });
  eq(set([{ start: '2024-11-04', finish: '2024-11-08', pct: 50, repeat: 'daily' }]).error, 'repeat', 'an unknown repeat is refused');
  const r = set([{ start: '2024-11-04', finish: '2024-11-08', pct: 50, repeat: 'yearly' }, { start: '2024-12-01', finish: '2024-12-02', pct: 70, repeat: 'none' }]);
  eq(r.project.ext.F57.prod.CRP.dated, [{ start: '2024-11-04', finish: '2024-11-08', pct: 50, repeat: 'yearly' }, { start: '2024-12-01', finish: '2024-12-02', pct: 70 }], 'repeat is stored when it is not "none"');
  eq(PR.seasonOf(r.project, 'CRP').dated[0].repeat, 'yearly', 'and read back');
  // it reaches the durations: a yearly 50 % week in Nov 2025 stretches the driven activity (day grid, the existing seasonalEffect path)
  p = RM.setAssignment(p, 'A26|r|CRP', { prod: 5 }).project;
  p = PR.setSeason(p, 'CRP', { months, dated: [{ start: '2020-11-01', finish: '2020-11-30', pct: 50, repeat: 'yearly' }] }).project;
  const c = E.solveCPM(p), eff = PR.seasonalEffect(p, 'CRP', { S: c.S }, D(2024, 7, 15), E);
  ok(eff.rows[0].dur > eff.rows[0].base, 'A26 (in Nov 2024) is stretched by a recurring November period that started in 2020: ' + eff.rows[0].base + ' -> ' + eff.rows[0].dur + ' wd');
});

// ================================================================= W-06 overtime cost-time
// CAL = Mon-Fri 8-12 + 13-17. Tier 17:00-19:00 +50 % on Mon-Fri.
const rule = (applies) => ({ tiers: [{ comp: '*', from: '17:00', to: '19:00', days: [0, 1, 2, 3, 4], pct: 50 }], weekly: { regular: 40, pct: 0 }, applies });
const otFile = () => build({
  acts: [act('a', 40), act('b', 16)], links: [{ PredCode: 'a', SuccCode: 'b', TypeSF: 'Finish-Start', LagType: 'Time' }],
  over: { resources: [{ Code: 'R2', Name: 'Crew', Calen: 'CAL', Number: '1' }], resourcesCosts: [{ ResCode: 'R2', CostCode: 'x', Hour: '10' }], assigns: [{ OperCode: 'a', ResCode: 'R2', Number: '1', Load: '100' }, { OperCode: 'b', ResCode: 'R2', Number: '1', Load: '100' }] },
});
const otProj = () => SP.spiderToProject(otFile()).project;
t('W-06 overtime cost-time: the shifts the rule adds and the factors on them', () => {
  const cal = [0, 1, 2, 3, 4].map(() => [[480, 720], [780, 1020]]).concat([[], []]);
  const ext = OT.extendShifts(rule('cost-time'), cal);
  eq(ext[0], [[480, 720], [780, 1140]], 'Monday: 8-12 + 13-19 (the 17-19 tier hours join the working day, merged with 13-17)');
  eq([ext[5], ext[6]], [[], []], 'a day the calendar does not work stays off (overtime lengthens a working day, it does not open a day)');
  near(OT.timeFactor(rule('cost-time'), cal), 1.25, 'working time: 50 h a week against 40 h = 1.25');
  near(OT.calendarFactor(rule('cost-time'), cal), 1, 'cost mode on the regular shifts: no tier hour inside 8-17: factor 1');
  near(OT.calendarFactor(rule('cost-time'), ext), 1.1, 'cost-time on the extended week: (8 h x 1 + 2 h x 1.5) / 10 h = 1.1');
  eq(OT.timeFactor({ tiers: [], weekly: { regular: 40, pct: 0 }, applies: 'cost-time' }, cal), 1, 'no tier, no extra time');
  // a tier that overlaps the regular day only merges: 16:00-18:00 on 8-12 + 13-17 gives 13-18
  eq(OT.extendShifts({ tiers: [{ comp: '*', from: '16:00', to: '18:00', days: [0], pct: 20 }], weekly: { regular: 40, pct: 0 } }, cal)[0], [[480, 720], [780, 1080]], 'a tier overlapping the day extends it to 18:00');
});
t('W-06 overtime cost-time: cost reads the mode, the working time is applied on request', () => {
  const p0 = otProj(), rowA = (p) => RM.readAssignments(p).rows.find(x => x.key === 'a|r|R2');
  near(rowA(p0).cost, 400, 'no rule: 40 h x 10 = 400');
  const cost = PR.setOvertime(p0, rule('cost')).project, both = PR.setOvertime(p0, rule('cost-time')).project;
  near(rowA(cost).cost, 400, 'cost mode: the tier lies outside the working day, no surcharge');
  near(rowA(both).cost, 440, 'cost-time: the work is done with the overtime hours, 40 h x 10 x 1.1 = 440');
  eq(PR.overtimeTimeEffect(cost).rows, [], 'cost mode shortens nothing');
  const eff = PR.overtimeTimeEffect(both);
  eq(eff.rows.map(r => [r.act, r.baseHours, r.hours]), [['a', 40, 32], ['b', 16, 12.8]], 'working time: 40 h -> 32 h, 16 h -> 12.8 h (divided by 1.25)');
  const ap = PR.applyOvertimeTime(both);
  ok(!ap.error, 'applied');
  const row = (p, c) => p.spiderSource.activities.find(r => r.Code === c).DurPlan;
  eq([row(ap.project, 'a'), row(ap.project, 'b')], ['32', '12.8'], 'DurPlan written in the Spider source');
  eq(ap.project.ext.F57.otApplied.a.baseHours, 40, 'the work content is remembered');
  near(rowA(ap.project).hours, 40, 'the assignment still carries the 40 resource-hours of work');
  near(rowA(ap.project).cost, 440, 'and its cost does not change when the duration is applied');
  eq(PR.applyOvertimeTime(ap.project).project.spiderSource.activities.find(r => r.Code === 'a').DurPlan, '32', 'a second apply does not shorten twice');
  const back = PR.applyOvertimeTime(ap.project, { remove: true }).project;
  eq([row(back, 'a'), back.ext.F57.otApplied], ['40', undefined], 'Remove restores 40 h');
  eq(PR.applyOvertimeTime(cost).error, 'mode', 'apply is refused unless the rule is in cost-time mode');
  eq(PR.applyOvertimeTime(p0).error, 'mode', 'and without a rule');
});
t('W-06 overtime cost-time on the day grid: whole days, rounded up', () => {
  // Riverside wd5 is 08-16 on weekdays; tier 16-18 +50 %: week 50 h / 40 h = 1.25, cost factor (8 + 2 x 1.5) / 10 = 1.1
  const r = { tiers: [{ comp: '*', from: '16:00', to: '18:00', days: [0, 1, 2, 3, 4], pct: 50 }], weekly: { regular: 40, pct: 0 }, applies: 'cost-time' };
  const p = PR.setOvertime(E.buildConstruction(), r).project, base = E.buildConstruction();
  near(RM.readAssignments(p).rows.find(x => x.key === 'A4|r|EXC').cost / RM.readAssignments(base).rows.find(x => x.key === 'A4|r|EXC').cost, 1.1, 'A4 EXC costs x 1.1');
  const ap = PR.applyOvertimeTime(p).project, a4 = (q) => q.activities.find(a => a.id === 'A4').dur;
  eq([a4(base), a4(ap)], [8, 7], 'A4: 8 wd = 64 h -> 51.2 h = 6.4 days, rounded up to 7 (the day grid holds whole days)');
  near(RM.readAssignments(ap).rows.find(x => x.key === 'A4|r|EXC').hours, 128, 'the work content stays 64 h x 2 units');
  eq(a4(PR.applyOvertimeTime(ap, { remove: true }).project), 8, 'Remove restores 8 wd');
});

// ================================================================= W-27 skill priority order by an additional field, skill fixing by WBS
const skFile = () => build({
  acts: [act('a1', 8), act('a2', 8), act('a3', 8), act('a4', 8)],
  over: {
    resources: [{ Code: 'R1', Name: 'Zed team', Calen: 'CAL', Number: '1' }, { Code: 'R2', Name: 'Alpha team', Calen: 'CAL', Number: '1' }],
    resourcesCosts: [{ ResCode: 'R1', CostCode: 'x', Hour: '20' }, { ResCode: 'R2', CostCode: 'x', Hour: '10' }],
    resourcesSkills: [{ Code: 'S', Name: 'Skill S', ContentCodes: 'R R1 100 |R R2 100' }],
    resourcesMults: [{ Code: 'ONE', Name: 'One of S', ContentCodes: '1 S P 100' }],
    assignsResourcesMults: ['a1', 'a2', 'a3', 'a4'].map(a => ({ OperCode: a, Code: 'ONE', Number: '1' })),
  },
});
const skProj = () => { const p = SP.spiderToProject(skFile()).project; const wbs = { a1: 'P1 / x', a2: 'P1 / y', a3: 'P2 / x', a4: 'P2 / y' }; return { ...p, activities: p.activities.map(a => ({ ...a, wbs: wbs[a.id] })) }; };
const withSkill = (p, prio1, prio2) => CR.setSkill(p, { code: 'S', name: 'Skill S', type: 'quantity', members: [{ res: 'R1', priority: prio1 }, { res: 'R2', priority: prio2 }] }).project;
const order = (p) => CR.readSkills(p).find(s => s.code === 'S').resolves;
const pickOf = (p) => { const run = runSpiderLevel(p, {}); return Object.fromEntries(run.net.tasks.map((tk, i) => [tk.code, (run.res.assigned[i].find(x => x.pool) || {}).res])); };
t('W-27 skill priority order: priority, then the additional field, then the cheaper resource', () => {
  const p = withSkill(skProj(), 1, 1);
  eq(order(p), ['R2', 'R1'], 'equal priority, no field: the cheaper first (R2 at 10 before R1 at 20)');
  const asc = CR.setSkillOrder(p, { use: true, field: 'code', asc: true }), desc = CR.setSkillOrder(p, { use: true, field: 'code', asc: false });
  eq([order(asc.project), order(desc.project)], [['R1', 'R2'], ['R2', 'R1']], 'field Code: ascending R1 first, descending R2 first (probe RSC43)');
  eq(order(CR.setSkillOrder(p, { use: true, field: 'name', asc: true }).project), ['R2', 'R1'], 'field Name ascending: Alpha team (R2) before Zed team (R1)');
  eq(order(CR.setSkillOrder(p, { use: false, field: 'code', asc: true }).project), ['R2', 'R1'], 'the field is ignored while "use" is off');
  eq(order(CR.setSkillOrder(withSkill(skProj(), 1, 2), { use: true, field: 'name', asc: false }).project), ['R1', 'R2'], 'priority comes before the field: R1 has priority 1');
  eq(asc.project.spiderSource.resourcesSkills[0].ContentCodes, 'R R1 100 |R R2 100', 'ContentCodes rewritten in pick order (the levelling takes the first member that fits)');
  eq([pickOf(asc.project).a1, pickOf(desc.project).a1], ['R1', 'R2'], 'the Spider levelling picks R1 ascending and R2 descending');
  eq(CR.skillOrder(asc.project), { use: true, field: 'code', asc: true }, 'the option reads back');
  eq(CR.skillOrder(skProj()), { use: false, field: 'code', asc: true }, 'default: off');
  eq([CR.setSkillOrder(p, { use: true, field: 'cost', asc: true }).error, CR.setSkillOrder(p, null).error], ['field', 'field'], 'an unknown field is refused');
  // setSkill honours it too
  const again = CR.setSkill(asc.project, { code: 'S', name: 'Skill S', type: 'quantity', members: [{ res: 'R2', priority: 1 }, { res: 'R1', priority: 1 }] }).project;
  eq(again.spiderSource.resourcesSkills[0].ContentCodes, 'R R1 100 |R R2 100', 'a skill saved afterwards follows the order option');
});
t('W-27 skill fixing by WBS: one resource per skill within a phase', () => {
  const p0 = skProj();
  eq(pickOf(p0), { a1: 'R1', a2: 'R2', a3: 'R1', a4: 'R2' }, 'before: the parallel activities spread over R1 and R2');
  const run = runSpiderLevel(p0, {}), picked = new Map(run.net.tasks.map((tk, i) => [tk.code, run.res.assigned[i]])), starts = new Map(run.net.tasks.map((tk, i) => [tk.code, run.rows.get(tk.code).S]));
  eq(CR.phaseOf(p0, 'a2', 1), 'P1', 'the phase at depth 1 is P1');
  eq(CR.phaseOf(p0, 'a2', 2), 'P1 / y', 'at depth 2 it is P1 / y');
  eq(CR.phaseOf({ activities: [{ id: 'z' }] }, 'z', 1), '', 'an activity without a WBS has no phase');
  const plan = CR.fixSkillsPlan(p0, picked, { level: 1, starts });
  eq(plan.rows.map(r => [r.act, r.pool, r.from, r.to, r.changed]), [['a1', 'S', 'R1', 'R1', false], ['a2', 'S', 'R2', 'R1', true], ['a3', 'S', 'R1', 'R1', false], ['a4', 'S', 'R2', 'R1', true]], 'level 1: the first pick of each phase is kept by the others');
  const fx = CR.fixSkills(p0, picked, { level: 1, starts });
  ok(!fx.error, 'fixed'); eq(fx.fixed, 4, 'four skill demands turned into resources');
  const dem = (p, a) => readSpiderResourceModel(p.spiderSource).demands.get(a);
  eq(['a1', 'a2', 'a3', 'a4'].map(a => [dem(fx.project, a).fixed.map(d => d.res), dem(fx.project, a).pools.length]), [[['R1'], 0], [['R1'], 0], [['R1'], 0], [['R1'], 0]], 'the levelling reads plain R1 demands now, no pool left');
  eq(CR.readCrews(fx.project).filter(c => /~\d+$/.test(c.code)).length, 1, 'one fixed copy of the crew, shared by activities with the same content');
  // the copy keeps the original crew for every other use
  eq(CR.readCrews(fx.project).find(c => c.code === 'ONE').usedBy, [], 'no activity uses the original any more'); eq(CR.readSkills(fx.project).length, 1, 'the skill itself stays');
  // two phases: a1/a2 in P1 and a3/a4 in P2 with different first picks
  const picked2 = new Map([['a1', [{ res: 'R1', units: 1, pool: 'S' }]], ['a2', [{ res: 'R2', units: 1, pool: 'S' }]], ['a3', [{ res: 'R2', units: 1, pool: 'S' }]], ['a4', [{ res: 'R1', units: 1, pool: 'S' }]]]);
  const starts2 = new Map([['a1', 0], ['a2', 1], ['a3', 2], ['a4', 3]]);
  const pl2 = CR.fixSkillsPlan(p0, picked2, { level: 1, starts: starts2 });
  eq(pl2.rows.map(r => r.to), ['R1', 'R1', 'R2', 'R2'], 'P1 keeps R1, P2 keeps R2');
  eq(pl2.phases.map(x => [x.phase, x.pool, x.res, x.acts.length, x.changed]), [['P1', 'S', 'R1', 2, 1], ['P2', 'S', 'R2', 2, 1]], 'the phase table: resource, activities, how many change');
  const fx2 = CR.fixSkills(p0, picked2, { level: 1, starts: starts2 });
  eq(['a1', 'a2', 'a3', 'a4'].map(a => dem(fx2.project, a).fixed.map(d => d.res)[0]), ['R1', 'R1', 'R2', 'R2'], 'written per phase');
  eq(pickOf(fx2.project), { a1: undefined, a2: undefined, a3: undefined, a4: undefined }, 'no pool left to pick');
  // level 0 (no WBS): every activity keeps what the levelling picked for it
  eq(CR.fixSkillsPlan(p0, picked2, { level: 0, starts: starts2 }).rows.map(r => r.to), ['R1', 'R2', 'R2', 'R1'], 'without a WBS level each activity is fixed to its own pick');
  // the plan after fixing: P1 shares R1, so a1 and a2 can no longer run side by side
  const run2 = runSpiderLevel(fx2.project, {});
  const s = (c) => run2.rows.get(c).S, f = (c) => run2.rows.get(c).F;
  ok(s('a2') >= f('a1') || s('a1') >= f('a2'), 'a1 and a2 (same phase, same resource) are in series after re-levelling');
  // input checks and the day grid
  eq([CR.setSkillFixing(p0, -1).error, CR.setSkillFixing(p0, 1.5).error, CR.setSkillFixing(p0, 'x').error], ['level', 'level', 'level'], 'the level is a whole number >= 0');
  eq(CR.skillFixing(CR.setSkillFixing(p0, 2).project), { level: 2 }, 'the WBS level is kept in ext.F51'); eq(CR.skillFixing(CR.setSkillFixing(CR.setSkillFixing(p0, 2).project, null).project), null, 'null clears it');
  eq(CR.fixSkills(E.buildConstruction(), new Map(), { level: 1 }).error, 'no-source', 'a day-grid project has no pool levelling: nothing to fix');
  eq(CR.fixSkills(p0, new Map(), { level: 1 }).fixed, 0, 'a plan without skill picks fixes nothing');
});

t('W-27 SM_FIXSKILLS stays a report (viewers may run it); SM_FIXSKILLSBYWBS fixes the skills of the levelled plan', () => {
  eq([effectOf('SM_FIXSKILLS'), effectOf('SM_FIXSKILLSBYWBS')], ['read', 'write'], 'the report is a read command, the fixing a write command');
  const rep = createSession({ E, project: skProj() }), before = JSON.stringify(rep.project().spiderSource.assignsResourcesMults);
  eq([rep.run('SM_FIXSKILLS ();').exit, JSON.stringify(rep.project().spiderSource.assignsResourcesMults) === before], [0, true], 'SM_FIXSKILLS changes nothing');
  eq([rep.run('SM_FIXSKILLS (1);').exit !== 0, JSON.stringify(rep.project().spiderSource.assignsResourcesMults) === before], [true, true], 'it takes no level (that is SM_FIXSKILLSBYWBS), and still changes nothing');
  const ses = createSession({ E, project: skProj() }), r = ses.run('SM_FIXSKILLSBYWBS (1);');
  eq([r.exit, r.log.filter(e => e.command === 'SM_FIXSKILLSBYWBS').map(e => e.status)], [0, ['ok']], 'runs, exit 0');
  eq(pickOf(ses.project()), { a1: undefined, a2: undefined, a3: undefined, a4: undefined }, 'no pool left to pick after it');
  eq(ses.project().spiderSource.assignsResourcesMults.map(x => x.Code), ['ONE~1', 'ONE~1', 'ONE~1', 'ONE~1'], 'the four activities use the one fixed copy of the crew');
  const bad = createSession({ E, project: skProj() }).run('SM_FIXSKILLSBYWBS (-1);');
  ok(bad.exit !== 0, 'a negative level is refused: exit ' + bad.exit);
  const day = createSession({ E, project: E.buildConstruction() }).run('SM_FIXSKILLSBYWBS (1);');
  eq(day.exit, 0, 'a day-grid project only says it needs a Spider source');
});

// ================================================================= W-05 NumPlan / NumFact / WorkLoadAvailability / Quantity [Deficit]
t('W-05 NumPlan: a NumPlan of 0 in the file stays 0, the Number is the fallback only when the file has no NumPlan', () => {
  const p = SP.spiderToProject(build({ acts: [act('a', 8)], over: { resources: [{ Code: 'R1', Name: 'One', Calen: 'CAL', Number: '3', NumPlan: '0' }, { Code: 'R2', Name: 'Two', Calen: 'CAL', Number: '3' }] } })).project;
  eq(RM.readResources(p).map(r => [r.id, r.cap, r.numPlan]), [['R1', 3, 0], ['R2', 3, 3]], 'R1 NumPlan 0 stays 0; R2 has none and shows its Number');
});

t('W-05 resource columns', () => {
  const file = build({
    acts: [act('a', 24)],
    over: { resources: [{ Code: 'R1', Name: 'One', Calen: 'CAL', Number: '2', NumPlan: '3', NumFact: '1' }, { Code: 'R2', Name: 'Two', Calen: 'CAL', Number: '1' }], assigns: [{ OperCode: 'a', ResCode: 'R1', Number: '3', Load: '100' }] },
  });
  const p = SP.spiderToProject(file).project, A = RM.readAssignments(p);
  const R = RM.readResources(p);
  eq(R.map(r => [r.id, r.cap, r.numPlan, r.numFact]), [['R1', 2, 3, 1], ['R2', 1, 1, null]], 'NumPlan from the file (else the Number), NumFact only when the file has it');
  const day0 = D(2024, 1, 1); // a Monday
  const plan = { usage: { R1: [3, 3, 3, 0, 0, 0, 0], R2: [] }, S: { a: 0 }, F: { a: 3 }, makespan: 5, day0 };
  const row = (tb, id) => tb.find(r => r.id === id);
  let tb = MST.resourceTable(p, A, plan);
  eq([row(tb, 'R1').numPlan, row(tb, 'R1').numFact, row(tb, 'R2').numFact], [3, 1, null], 'the table carries them');
  // available over days 0..4 (the plan window), Mon-Fri worked: 5 days x 2 units x 8 h = 80 h; Quantity [Deficit] = 3 - 2 = 1
  near(row(tb, 'R1').workloadAvail, 80, 'WorkLoadAvailability: 5 working days x 2 x 8 h = 80 h');
  near(row(tb, 'R1').deficit, 1, 'Quantity [Deficit]: demand 3 against 2 available = 1');
  near(row(tb, 'R2').deficit, 0, 'no demand, no deficit');
  // an availability period lowers R1 to 1 on Mon + Tue: (1 + 1 + 2 + 2 + 2) x 8 = 64 h, deficit 3 - 1 = 2
  const per = PR.setPeriods(p, 'R1', [{ start: '2024-01-01', finish: '2024-01-02', qty: 1 }]).project;
  tb = MST.resourceTable(per, RM.readAssignments(per), plan);
  near(row(tb, 'R1').workloadAvail, 64, 'with the 1-unit period: 64 h'); near(row(tb, 'R1').deficit, 2, 'and a deficit of 2');
  const off = RM.readResources(per);
  eq(off.map(r => r.cap), [2, 1], 'the base quantity is untouched');
  // columns: chooser and export
  ok(['num_plan', 'num_fact', 'wl_avail', 'deficit'].every(k => MST.EXTRA_COLUMNS.includes(k)), 'the four columns are in the chooser');
  eq(MST.visibleColumns(['num_plan', 'deficit']).filter(k => MST.EXTRA_COLUMNS.includes(k)), ['num_plan', 'deficit'], 'a chosen column is kept');
  ok(!MST.visibleColumns(null).includes('num_plan'), 'the default twelve are unchanged');
  const ex = MST.tableForExport(tb, ['code', 'num_plan', 'num_fact', 'wl_avail', 'deficit'], (k) => k, () => '');
  eq(ex.rows[0], ['R1', 3, 1, 64, 2], 'the export carries them');
  eq(ex.rows[1], ['R2', 1, '', 8 * 5, 0], 'a missing NumFact exports blank');
});

// ================================================================= W-12 remainder: component tiers vs f_CalcOvertime, cost-time in the minute leveller, overtime objects on import
// Spider statements: "Overtime rules (week + calendar + % per cost component) applied to costs and optionally to working time" (PRD 7.3); f_CalcOvertime per cost component (cost.txt, Yes / No).
// ASSUMED (no doc or probe says): a component with f_CalcOvertime = No takes no surcharge even when a tier names it (the flag wins over the tier); a tier that names another component
// leaves it at its base cost; the minute leveller reads the cost-time effect through the durations that "Apply working time" wrote (DurPlan), it does not place work inside the tier windows.
t('W-12 tiers per cost component against f_CalcOvertime (24/7 day grid, weekend +100 %: a week of 56 h pays 72 / 56 on a covered component)', () => {
  const j = E.buildJ30(), rid = RM.readResources(j)[0].id, week = 72 / 56;
  const withCosts = { ...j, ext: { ...(j.ext || {}), F17: { v: 1, res: { [rid]: { costs: [{ comp: 'Hire', perHour: 10 }, { comp: 'Fuel', perHour: 5 }] } } } } };
  const cost = (p) => RM.readAssignments(p).rows[0].cost, base = cost(withCosts);
  const tier = (comp) => ({ tiers: [{ comp, from: '00:00', to: '24:00', days: [5, 6], pct: 100 }], weekly: { regular: 40, pct: 0 }, applies: 'cost' });
  const comps = (fuelOt, hireOt = true) => ({ components: [{ id: 'H', code: 'Hire', name: 'Hire', calcOvertime: hireOt }, { id: 'F', code: 'Fuel', name: 'Fuel', calcOvertime: fuelOt }], entries: [] });
  const run = (comp, c) => { const q = PR.setOvertime(withCosts, tier(comp)).project; return cost({ ...q, ext: { ...q.ext, F32: c } }) / base; };
  near(run('*', comps(true)), week, 'a tier for every component, both flags on: the whole cost takes 72 / 56', 1e-12);
  near(run('*', comps(false)), (10 * week + 5) / 15, 'Fuel off: only Hire (10 of 15 per hour) takes the surcharge = 25 / 21', 1e-12);
  near(run('Hire', comps(true)), (10 * week + 5) / 15, 'a tier that names Hire leaves Fuel at its base cost: 25 / 21', 1e-12);
  near(run('Fuel', comps(true)), (10 + 5 * week) / 15, 'a tier that names Fuel surcharges only Fuel: 23 / 21', 1e-12);
  near(run('Fuel', comps(false)), 1, 'a tier that names Fuel while Fuel has overtime off: nothing is surcharged', 1e-12);
  near(run('*', comps(false, false)), 1, 'both off: the cost is unchanged', 1e-12);
});
t('W-12 cost-time reaches the minute leveller through the applied durations', () => {
  const at = (r, c) => { const x = r.rows.get(c); return [new Date(x.S).toISOString().slice(0, 16), new Date(x.F).toISOString().slice(0, 16), x.dur]; };
  const p0 = otProj(), both = PR.setOvertime(p0, rule('cost-time')).project, ap = PR.applyOvertimeTime(both).project;
  const r0 = runSpiderLevel(p0, {}), r1 = runSpiderLevel(ap, {}), rUn = runSpiderLevel(both, {});
  ok(r0.ok && r1.ok, 'both levellings run');
  eq([at(r0, 'a'), at(r0, 'b')], [['2024-01-01T08:00', '2024-01-05T17:00', 40], ['2024-01-08T08:00', '2024-01-09T17:00', 16]], 'before: a 40 h Mon-Fri, then b 16 h = two days (CAL 8-12 + 13-17)');
  eq([at(rUn, 'a'), at(rUn, 'b')], [at(r0, 'a'), at(r0, 'b')], 'storing the rule alone moves nothing in the levelling (only the cost reads it)');
  eq([at(r1, 'a'), at(r1, 'b')], [['2024-01-01T08:00', '2024-01-04T17:00', 32], ['2024-01-05T08:00', '2024-01-08T13:48', 12.8]], 'applied: a 32 h ends Thursday; b 12.8 h = 8 h on Friday + 4.8 h on Monday, ends 13:48');
  const back = runSpiderLevel(PR.applyOvertimeTime(ap, { remove: true }).project, {});
  eq([at(back, 'a'), at(back, 'b')], [at(r0, 'a'), at(r0, 'b')], 'Remove restores the first levelling');
});
t('W-12 overtime week / calendar objects (overTimes, overTimesCosts, resOverTimes) travel with the Spider file', () => {
  const f = build({ acts: [act('a', 8)], over: { overTimes: [{ Code: 'W1', Name: 'Week OT' }], overTimesCosts: [{ OverTimeCode: 'W1', CostCode: 'x' }], resOverTimes: [{ ResCode: 'R', OverTimeCode: 'W1' }] } });
  const r = SP.spiderToProject(f), out = spiderFromSource(r.project.spiderSource, r.project.ext.F13j);
  ok(!!r.project, 'the import does not stop on rows of a table it does not model');
  eq([out.overTimes, out.overTimesCosts, out.resOverTimes].map(x => (x || []).length), [1, 1, 1], 'the rows come back in the re-export (the carry keeps them, column names unknown)');
  // the real exports: none holds a row in these tables, so their columns are unknown and importing them would be a guess (docs/prds/spider-import-map.md)
  if (!process.env.AIRL_SPIDER_DIR || !existsSync(SPIDER_DIR)) { skips++; console.log('  - SKIP real exports (no AIRL_SPIDER_DIR)'); return; }
  let files = 0, rows = 0;
  for (const n of readdirSync(SPIDER_DIR).filter(x => /\.json$/i.test(x))) {
    let j; try { j = JSON.parse(readFileSync(SPIDER_DIR + n, 'utf8').replace(/^\uFEFF/, '')); } catch { continue; }
    if (!Array.isArray(j.weeks)) continue; // the trimmed exports without the calendar tables
    files++; rows += ['overTimes', 'overTimesCosts', 'resOverTimes'].reduce((s, k) => s + (Array.isArray(j[k]) ? j[k].length : 0), 0);
  }
  ok(files > 0, files + ' real exports read');
  eq(rows, 0, 'no real export holds an overtime row (if this fails, an export finally shows the columns: import them)');
});

console.log(`
${passes} passed, ${fails} failed${skips ? `, ${skips} skipped` : ''}`);
process.exit(fails ? 1 : 0);
