import assert from 'node:assert/strict';
import {
  PLANNER_ROLES,
  START_HERE_STEPS,
  readPlannerOnboarding,
  setPlannerRole,
  tickPlannerStep,
  togglePlannerStep,
  dismissPlannerWelcome,
  reopenPlannerWelcome,
  setChecklistOpen,
  hideChecklist,
  resetPlannerOnboarding,
  markTourDone,
  plannerProgress,
  shouldShowWelcome,
  projectSignature,
} from '../src/onboarding/plannerOnboarding.ts';
import { GUIDED_TOURS, getGuidedTour, getTourStep, roleNoteForStep } from '../src/onboarding/guidedTours.ts';
import { getScreenHelp } from '../src/onboarding/screenHelp.ts';
import { formatToolbarTip, p6EquivalentFor } from '../src/onboarding/p6Tooltips.ts';

function makeMemStore() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
  };
}

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('  ✓ ' + name);
}

console.log('planner onboarding unit tests');

test('4 roles and 6 start-here steps defined', () => {
  assert.deepEqual(PLANNER_ROLES.map(r => r.id), ['new', 'p6', 'msp', 'spider']);
  assert.deepEqual(START_HERE_STEPS.map(s => s.id), ['demo', 'import', 'gantt', 'baseline', 'progress', 'report']);
});

test('first-run state shows welcome and 0/6 progress', () => {
  const st = makeMemStore();
  const s = readPlannerOnboarding(st);
  assert.equal(shouldShowWelcome(s), true);
  assert.equal(s.role, null);
  const p = plannerProgress(s);
  assert.equal(p.doneCount, 0);
  assert.equal(p.total, 6);
  assert.equal(p.pct, 0);
  assert.equal(p.nextStep.id, 'demo');
});

test('selecting a role dismisses welcome and persists across reads', () => {
  const st = makeMemStore();
  setPlannerRole('p6', { st });
  const reread = readPlannerOnboarding(st);
  assert.equal(reread.role, 'p6');
  assert.equal(shouldShowWelcome(reread), false);
  assert.equal(reread.checklistOpen, true);
});

test('invalid role is ignored', () => {
  const st = makeMemStore();
  setPlannerRole('unknown', { st });
  assert.equal(readPlannerOnboarding(st).role, null);
});

test('ticking and toggling checklist steps persists accurately', () => {
  const st = makeMemStore();
  tickPlannerStep('demo', { st, now: 1000 });
  tickPlannerStep('gantt', { st, now: 2000 });
  tickPlannerStep('gantt', { st, now: 3000 });
  let s = readPlannerOnboarding(st);
  assert.equal(plannerProgress(s).doneCount, 2);
  assert.equal(s.done.gantt, new Date(2000).toISOString());

  togglePlannerStep('gantt', { st });
  s = readPlannerOnboarding(st);
  assert.equal(plannerProgress(s).doneCount, 1);
  assert.equal(s.done.gantt, undefined);
});

test('completing all 6 steps reaches 100% complete', () => {
  const st = makeMemStore();
  for (const step of START_HERE_STEPS) tickPlannerStep(step.id, { st });
  const p = plannerProgress(readPlannerOnboarding(st));
  assert.equal(p.doneCount, 6);
  assert.equal(p.pct, 100);
  assert.equal(p.complete, true);
  assert.equal(p.nextStep, null);
});

test('dismiss, minimize, reopen, and reset transitions work', () => {
  const st = makeMemStore();
  dismissPlannerWelcome({ st });
  assert.equal(shouldShowWelcome(readPlannerOnboarding(st)), false);
  setChecklistOpen(false, { st });
  assert.equal(readPlannerOnboarding(st).checklistOpen, false);
  reopenPlannerWelcome({ st });
  assert.equal(shouldShowWelcome(readPlannerOnboarding(st)), true);
  setPlannerRole('msp', { st });
  markTourDone('gantt', { st });
  assert.ok(readPlannerOnboarding(st).toursDone.gantt);
  resetPlannerOnboarding({ st });
  assert.equal(readPlannerOnboarding(st).role, null);
  assert.equal(Object.keys(readPlannerOnboarding(st).toursDone).length, 0);
});

test('pill can be hidden, stays hidden on read, and reopens from the checklist menu', () => {
  const st = makeMemStore();
  setPlannerRole('p6', { st });
  setChecklistOpen(false, { st });
  assert.equal(readPlannerOnboarding(st).pillHidden, false);
  hideChecklist({ st });
  let s = readPlannerOnboarding(st);
  assert.equal(s.pillHidden, true);
  assert.equal(s.checklistOpen, false);
  assert.equal(s.checklistMinimized, true);
  setChecklistOpen(true, { st });
  s = readPlannerOnboarding(st);
  assert.equal(s.pillHidden, false);
  assert.equal(s.checklistOpen, true);
  hideChecklist({ st });
  setPlannerRole('msp', { st });
  assert.equal(readPlannerOnboarding(st).pillHidden, false);
  hideChecklist({ st });
  reopenPlannerWelcome({ st });
  assert.equal(readPlannerOnboarding(st).pillHidden, false);
});

test('5 guided tours exist with role-specific notes', () => {
  assert.equal(GUIDED_TOURS.length, 5);
  for (const id of ['home', 'gantt', 'activities', 'baselines', 'progress']) {
    const tour = getGuidedTour(id);
    assert.ok(tour && tour.steps.length >= 2, `tour ${id} should have >=2 steps`);
    const first = getTourStep(id, 0);
    assert.ok(roleNoteForStep(first.step, 'p6').length > 5);
    assert.ok(roleNoteForStep(first.step, 'msp').length > 5);
    assert.ok(roleNoteForStep(first.step, 'spider').length > 5);
    assert.ok(roleNoteForStep(first.step, 'new').length > 5);
  }
});

test('window help provides summary, P6 note, 3 actions, and guide for known and unknown screens', () => {
  for (const id of ['F01', 'F24', 'F209', 'F218', 'U01', 'F999']) {
    const h = getScreenHelp(id, { id, short: 'Test Screen', category: 'plan' });
    assert.ok(h.summary.length > 15);
    assert.ok(h.p6.includes('P6:'));
    assert.equal(h.actions.length, 3);
    assert.ok(h.guide.length > 0);
  }
});

test('toolbar tooltips include P6 equivalents', () => {
  assert.ok(p6EquivalentFor('tab:gantt').includes('P6:'));
  assert.equal(formatToolbarTip('tab:gantt', 'Activity Gantt'), 'Activity Gantt (P6: Activities + Gantt Chart)');
  assert.equal(formatToolbarTip('lk:pinput', 'Performance input'), 'Performance input (P6: Update Progress / Data Date)');
  assert.equal(formatToolbarTip('unknown:key', 'Custom'), 'Custom');
});

test('UX-005: project signature moves only on a real project open', () => {
  assert.equal(projectSignature(null), '|');
  assert.equal(projectSignature({}), '|');
  // version/cutoff advancement, baseline saves and data-date edits keep the same identity
  assert.equal(projectSignature({ key: 'construction', code: 'PRJ' }), projectSignature({ key: 'construction', code: 'PRJ' }));
  // opening another project (demo load, confirmed import, switcher) changes it
  assert.notEqual(projectSignature({ key: 'construction' }), projectSignature({ key: 'custom', code: 'DEMO-MEUPREDIO' }));
  assert.notEqual(projectSignature({ key: 'a', code: 'X' }), projectSignature({ key: 'a' }));
});

console.log(`✓ planner onboarding unit suite passed (${passed} tests)`);
