// Resource tagging level (R-12) and default units on assign (R-13). Hand-written projects only. Usage: node scripts/test-resource-level.mjs
// (also spawned by test-alice.mjs; package.json is claimed by another session, so there is no separate npm script yet).
import { resourceLevel } from '../src/analysis/alice/resourceLevel.js';
import { defaultUnits, unitsForAssign } from '../src/analysis/alice/assignDefault.js';
import { assignResource, setAssignment, assignmentRows } from '../src/workspace/p6bp/resources.js';

let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };

const act = (id, dur, extra = {}) => ({ id, name: id, dur, preds: [], req: {}, ...extra });
const res = (id, name, extra = {}) => ({ id, name, cap: 4, ...extra });

const e = resourceLevel({ activities: [], resources: [] });
ok(e.level === 'L1' && e.hint === 'L1' && e.counts.L1 === 0 && e.counts.L2 === 0 && e.counts.L3 === 0 && e.counts.L4 === 0, 'empty schedule is L1, with the hint and zero counts');

const bare = resourceLevel({ resources: [res('C', 'Crew')], activities: [act('A', 5), act('M', 0)] });
ok(bare.level === 'L1' && bare.counts.L1 === 1 && bare.counts.L2 === 0, 'work with no assignment is L1; a zero-duration activity is not counted');

const ph = resourceLevel({
  resources: [res('C', 'Crew')],
  activities: [act('A', 4, { req: { C: 1 } }), act('B', 2, { req: { C: 1 } })],
});
ok(ph.level === 'L2' && ph.counts.L2 === 2 && ph.hint === 'L2', 'one placeholder trade on each activity is L2');

const named = resourceLevel({
  resources: [res('CARP', 'Carpenter', { type: 'RT_Labor', trade: 'Carpentry' })],
  activities: [act('A', 4, { req: { CARP: 2 }, wbs: 'S1' }), act('B', 3, { req: { CARP: 2 }, wbs: 'S1' })],
});
ok(named.level === 'L3' && named.counts.L3 === 2 && named.hint === 'L3', 'the same named trade across a work package is L3');

const det = resourceLevel({
  resources: [res('CARP', 'Carpenter', { type: 'RT_Labor', trade: 'Carpentry' })],
  activities: [act('A', 4, { asg: [{ rsrc: 'CARP', unitsPerDay: 2, budgeted: 80 }] })],
});
ok(det.level === 'L4' && det.counts.L4 === 1 && det.hint === 'L4', 'budgeted labour units on a trade assignment are L4');

const mix = resourceLevel({
  resources: [res('CARP', 'Carpenter', { type: 'RT_Labor', trade: 'Carpentry' })],
  activities: [act('A', 4, { asg: [{ rsrc: 'CARP', unitsPerDay: 2, budgeted: 80 }] }), act('B', 2)],
});
ok(mix.level === 'L1' && mix.counts.L1 === 1 && mix.counts.L4 === 1, 'the schedule level is its weakest activity; the counts keep both');

ok(resourceLevel({
  resources: [res('X', 'East gang', { placeholder: true })],
  activities: [act('A', 1, { req: { X: 1 } })],
}).level === 'L2', 'placeholder: true is a placeholder even when the name is specific');

const crew = res('LAB', 'Labour', { def_qty_per_hr: 6 });
ok(defaultUnits(crew) === 6 && defaultUnits(res('A', 'A')) == null && defaultUnits(res('B', 'B', { def_qty_per_hr: 0 })) == null, 'def_qty_per_hr is the default units per day; missing or 0 is none');
ok(unitsForAssign(crew, '', { whole: true }) === 6 && unitsForAssign(crew, '2', { whole: true }) === 2, 'an empty amount uses the default; a typed amount wins');
ok(unitsForAssign(res('A', 'A'), '', { whole: true }) == null, 'an empty amount with no default is not filled');
ok(unitsForAssign(res('F', 'F', { def_qty_per_hr: 0.5 }), '', { whole: true }) === 1, 'a fractional default rounds to a whole unit, at least 1');

const grid = { resources: [crew, res('H', 'Helper')], activities: [act('A1', 5)] };
let r = assignResource(grid, 'A1', 'LAB');
const filled = r.project.activities.find(a => a.id === 'A1');
ok(filled.asg[0].unitsPerDay === 6 && filled.req.LAB === 6 && r.project !== grid, 'assigning with no amount pre-fills the default, as one new project');
ok(assignResource(grid, 'A1', 'H', 2).project.activities.find(a => a.id === 'A1').asg[0].unitsPerDay === 2, 'a typed amount is kept');
ok(assignResource({ resources: [res('H', 'Helper')], activities: [act('A1', 5)] }, 'A1', 'H').project.activities.find(a => a.id === 'A1').req.H === 1, 'no default still assigns 1 unit');
r = setAssignment(assignResource(grid, 'A1', 'LAB').project, 'A1', 0, { unitsPerDay: '' });
ok(r.project.activities.find(a => a.id === 'A1').asg[0].unitsPerDay === 6, 'clearing the amount in the grid restores the default');

const g2 = {
  resources: [res('CREW', 'Pour crew', { type: 'RT_Labor' }), res('HELP', 'Helper', { type: 'RT_Labor' })],
  activities: [act('A1', 4)],
};
let q = assignResource(g2, 'A1', 'CREW', 4);
q = assignResource(q.project, 'A1', 'HELP', 1);
q = setAssignment(q.project, 'A1', 1, { unitsPerDay: 'num_crews * 2' });
ok(q.project.activities.find(a => a.id === 'A1').asg[1].unitsPerDay === 8 && !q.project.activities.find(a => a.id === 'A1').asg[1].formulaError, 'num_crews * 2 links the secondary amount to the other crew');
q = setAssignment(q.project, 'A1', 1, { unitsPerDay: 'res.CREW * 0.5' });
ok(q.project.activities.find(a => a.id === 'A1').asg[1].unitsPerDay === 2, 'res.<id> * 0.5 uses the other assignment');
q = setAssignment(q.project, 'A1', 1, { unitsPerDay: 'nope' });
const badRow = q.project.activities.find(a => a.id === 'A1');
ok(badRow.asg[1].unitsPerDay === 2 && badRow.asg[1].formulaError === '#VALUE' && badRow.req.HELP === 2, 'a bad formula is #VALUE and the amount is not applied');
ok(assignmentRows(q.project, badRow, null)[1].formulaError === '#VALUE', 'the assignment row carries #VALUE');

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
