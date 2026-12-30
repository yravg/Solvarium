// Pure unit tests for Hands-on Practice Lessons (Learn Mode, F221).
import test from 'node:test';
import assert from 'node:assert/strict';
import { solveCPM } from '../src/engine/engine.js';
import { LEARN_LESSONS, checkLessonStep, getLessonById } from '../src/learn/learnCheckers.ts';
import { buildLearnSandboxProject, enterLearnSandbox, exitLearnSandbox } from '../src/learn/learnSandbox.ts';
import {
  readLearnProgress,
  markLessonComplete,
  resetLessonProgress,
  learnProgressSummary,
  startLearnSession,
  advanceLearnStep,
  getLearnSession,
  closeLearnSession,
} from '../src/learn/learnStore.ts';
import { lt } from '../src/learn/learnI18n.ts';

function makeMemoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

test('catalog has 8 lessons, 3 steps each, and every i18n key resolves to non-raw English text', () => {
  assert.equal(LEARN_LESSONS.length, 8);
  for (const lesson of LEARN_LESSONS) {
    assert.equal(lesson.steps.length, 3, `${lesson.id} has 3 steps`);
    assert.notEqual(lt(lesson.titleKey), lesson.titleKey, `${lesson.titleKey} resolved`);
    assert.notEqual(lt(lesson.subKey), lesson.subKey, `${lesson.subKey} resolved`);
    for (const s of lesson.steps) {
      assert.notEqual(lt(s.titleKey), s.titleKey, `${s.titleKey} resolved`);
      assert.notEqual(lt(s.bodyKey), s.bodyKey, `${s.bodyKey} resolved`);
      assert.notEqual(lt(s.hintKey), s.hintKey, `${s.hintKey} resolved`);
    }
  }
});

test('L1 add-activities pure checkers fail initially and pass after each edit', () => {
  const project = buildLearnSandboxProject('add-activities');
  assert.equal(project._learnSandbox, true);
  assert.equal(checkLessonStep('add-activities', 0, { project }).passed, false);
  assert.equal(checkLessonStep('add-activities', 1, { project }).passed, false);
  assert.equal(checkLessonStep('add-activities', 2, { project }).passed, false);

  project.activities.push({ id: 'A9', name: 'Commissioning', wbs: '1.4', dur: 3, cal: 'wd5', preds: [], req: {} });
  assert.equal(checkLessonStep('add-activities', 0, { project }).passed, true);
  assert.equal(checkLessonStep('add-activities', 1, { project }).passed, false);

  project.activities[project.activities.length - 1].dur = 5;
  assert.equal(checkLessonStep('add-activities', 1, { project }).passed, true);
  assert.equal(checkLessonStep('add-activities', 2, { project }).passed, false);

  project.activities.push({ id: 'M1', name: 'Handover', wbs: '1.4', dur: 0, milestone: true, cal: 'wd5', preds: [], req: {} });
  assert.equal(checkLessonStep('add-activities', 2, { project }).passed, true);
});

test('L2 link-relationships pure checkers verify FS, SS+lag, and FF', () => {
  const project = buildLearnSandboxProject('link-relationships');
  const byId = Object.fromEntries(project.activities.map((a) => [a.id, a]));
  assert.equal(checkLessonStep('link-relationships', 0, { project }).passed, false);
  assert.equal(checkLessonStep('link-relationships', 1, { project }).passed, false);
  assert.equal(checkLessonStep('link-relationships', 2, { project }).passed, false);

  byId.A3.preds.push({ id: 'A2', type: 'FS', lag: 0 });
  assert.equal(checkLessonStep('link-relationships', 0, { project }).passed, true);

  byId.A5.preds.push({ id: 'A4', type: 'SS', lag: 2 });
  assert.equal(checkLessonStep('link-relationships', 1, { project }).passed, true);

  byId.A6.preds.push({ id: 'A5', type: 'FF', lag: 0 });
  assert.equal(checkLessonStep('link-relationships', 2, { project }).passed, true);
});

test('L3 run-f9-cpm pure checkers verify F9 run, critical selection (TF=0), and non-critical float', () => {
  const project = buildLearnSandboxProject('run-f9-cpm');
  const baseline = solveCPM(project);
  assert.equal(baseline.ok, true);
  assert.equal(checkLessonStep('run-f9-cpm', 0, { project, baseline, openWindows: [] }, {}).passed, false);
  assert.equal(checkLessonStep('run-f9-cpm', 0, { project, baseline, openWindows: [] }, { f9Run: true }).passed, true);

  const critId = [...baseline.critical][0];
  assert.equal(checkLessonStep('run-f9-cpm', 1, { project, baseline, tab: 'gantt', selection: 'A7' }, {}).passed, false);
  assert.equal(checkLessonStep('run-f9-cpm', 1, { project, baseline, tab: 'gantt', selection: critId }, {}).passed, true);

  assert.equal(checkLessonStep('run-f9-cpm', 2, { project, baseline, tab: 'gantt', selection: critId }, {}).passed, false);
  assert.equal(checkLessonStep('run-f9-cpm', 2, { project, baseline, tab: 'gantt', selection: 'A7' }, {}).passed, true);
});

test('L4 calendars-basics pure checkers verify F03 open, calendar switch on A4, and Gantt check', () => {
  const project = buildLearnSandboxProject('calendars-basics');
  assert.equal(checkLessonStep('calendars-basics', 0, { project, openWindows: [] }).passed, false);
  assert.equal(checkLessonStep('calendars-basics', 0, { project, openWindows: ['F03'] }).passed, true);
  assert.equal(checkLessonStep('calendars-basics', 1, { project }).passed, false);

  project.activities.find((a) => a.id === 'A4').cal = 'all7';
  assert.equal(checkLessonStep('calendars-basics', 1, { project }).passed, true);
  assert.equal(checkLessonStep('calendars-basics', 2, { project, tab: 'data' }).passed, false);
  assert.equal(checkLessonStep('calendars-basics', 2, { project, tab: 'gantt' }).passed, true);
});

test('L5 baseline-compare pure checkers verify baseline lock, +3d slip, and F209 comparison', () => {
  const project = buildLearnSandboxProject('baseline-compare');
  const baseline0 = solveCPM(project);
  assert.equal(checkLessonStep('baseline-compare', 0, { project, baseline: baseline0, changeBaseline: null }).passed, false);

  const changeBaseline = { makespan: baseline0.makespan };
  assert.equal(checkLessonStep('baseline-compare', 0, { project, baseline: baseline0, changeBaseline }).passed, true);
  assert.equal(checkLessonStep('baseline-compare', 1, { project, baseline: baseline0, changeBaseline }).passed, false);

  project.activities.find((a) => a.id === 'A4').dur += 3;
  const baseline1 = solveCPM(project);
  assert.equal(checkLessonStep('baseline-compare', 1, { project, baseline: baseline1, changeBaseline }).passed, true);
  assert.equal(checkLessonStep('baseline-compare', 2, { project, baseline: baseline1, changeBaseline, openWindows: [] }).passed, false);
  assert.equal(checkLessonStep('baseline-compare', 2, { project, baseline: baseline1, changeBaseline, openWindows: ['F209'] }).passed, true);
});

test('L6 weekly-progress pure checkers verify dataDate >= 7, A1=100%, A2 in-progress', () => {
  const project = buildLearnSandboxProject('weekly-progress');
  assert.equal(checkLessonStep('weekly-progress', 0, { project }).passed, false);
  assert.equal(checkLessonStep('weekly-progress', 1, { project }).passed, false);
  assert.equal(checkLessonStep('weekly-progress', 2, { project }).passed, false);

  project.dataDate = 7;
  assert.equal(checkLessonStep('weekly-progress', 0, { project }).passed, true);

  project.activities.find((a) => a.id === 'A1').pct = 100;
  assert.equal(checkLessonStep('weekly-progress', 1, { project }).passed, true);

  project.activities.find((a) => a.id === 'A2').pct = 50;
  assert.equal(checkLessonStep('weekly-progress', 2, { project }).passed, true);
});

test('L7 three-week-lookahead pure checkers verify open F218, 3W window, and copy', () => {
  const project = buildLearnSandboxProject('three-week-lookahead');
  assert.equal(checkLessonStep('three-week-lookahead', 0, { project, openWindows: [] }, {}).passed, false);
  assert.equal(checkLessonStep('three-week-lookahead', 0, { project, openWindows: ['F218'] }, {}).passed, true);
  assert.equal(checkLessonStep('three-week-lookahead', 1, { project }, { lookaheadWeeks: 2 }).passed, false);
  assert.equal(checkLessonStep('three-week-lookahead', 1, { project }, { lookaheadWeeks: 3 }).passed, true);
  assert.equal(checkLessonStep('three-week-lookahead', 2, { project }, { lookaheadWeeks: 3, copiedLookahead: false }).passed, false);
  assert.equal(checkLessonStep('three-week-lookahead', 2, { project }, { lookaheadWeeks: 3, copiedLookahead: true }).passed, true);
});

test('L8 export-report pure checkers verify health check, F85 open, and export', () => {
  const project = buildLearnSandboxProject('export-report');
  assert.equal(checkLessonStep('export-report', 0, { project, openWindows: [], tab: 'gantt' }, {}).passed, false);
  assert.equal(checkLessonStep('export-report', 0, { project, tab: 'valid' }, {}).passed, true);
  assert.equal(checkLessonStep('export-report', 1, { project, openWindows: [] }, {}).passed, false);
  assert.equal(checkLessonStep('export-report', 1, { project, openWindows: ['F85'] }, {}).passed, true);
  assert.equal(checkLessonStep('export-report', 2, { project }, {}).passed, false);
  assert.equal(checkLessonStep('export-report', 2, { project }, { exportedReport: true }).passed, true);
});

test('sandbox enter/exit isolates user project and restores original state', () => {
  const realProject = { name: 'Real Client Refinery', code: 'REAL-01', activities: [{ id: 'R1', dur: 10, preds: [], req: {} }], resources: [] };
  const savedProject = { ...realProject, activities: [{ ...realProject.activities[0], dur: 8 }] };
  const app = {
    project: realProject,
    _custom: { kind: 'PRJ', name: 'Real Client Refinery', project: savedProject, proj: { id: 'real-1', cutoffId: 'c1' } },
    state: { datasetKey: 'custom', startDate: '2026-01-01', tab: 'gantt', simple: { on: false } },
    changeBaseline: { makespan: 10 },
    _hist: { steps: ['unsaved duration change'] },
    _histDirty: 1,
    histCapture() { return { project: this.project }; },
    histRestore(snapshot) { this.project = snapshot.project; },
    cloneProject: (p) => JSON.parse(JSON.stringify(p)),
    setCustom(kind, name, project) { this._custom = { kind, name, project, proj: null }; },
    setState(patch) { Object.assign(this.state, patch); },
    initDataset(key) {
      this.state.datasetKey = key;
      this.project = key === 'custom' && this._custom ? this._custom.project : realProject;
    },
  };

  enterLearnSandbox(app, 'add-activities');
  assert.equal(app.project._learnSandbox, true);
  assert.equal(app.changeBaseline, null);
  assert.equal(app._hist, null);
  assert.equal(app._custom.proj, null);
  assert.notEqual(app.project.name, 'Real Client Refinery');

  exitLearnSandbox(app);
  assert.equal(app.project.name, 'Real Client Refinery');
  assert.equal(app.project.activities[0].dur, 10);
  assert.equal(app._custom.project.activities[0].dur, 8);
  assert.equal(app._custom.proj.id, 'real-1');
  assert.equal(app.changeBaseline.makespan, 10);
  assert.deepEqual(app._hist.steps, ['unsaved duration change']);
  assert.equal(app._histDirty, 1);
});

test('progress persistence, session advance, and completion badges work cleanly', () => {
  const st = makeMemoryStorage();
  assert.equal(learnProgressSummary(readLearnProgress(st)).doneCount, 0);

  startLearnSession('add-activities', st);
  assert.equal(getLearnSession().lessonId, 'add-activities');
  assert.equal(getLearnSession().stepIndex, 0);

  advanceLearnStep(st);
  assert.equal(getLearnSession().stepIndex, 1);
  advanceLearnStep(st);
  assert.equal(getLearnSession().stepIndex, 2);
  advanceLearnStep(st);
  assert.equal(getLearnSession().completedNow, true);

  const prog = readLearnProgress(st);
  assert.ok(prog.completed['add-activities']);
  assert.equal(learnProgressSummary(prog).doneCount, 1);

  markLessonComplete('export-report', st);
  assert.equal(learnProgressSummary(readLearnProgress(st)).doneCount, 2);

  resetLessonProgress('add-activities', st);
  assert.equal(learnProgressSummary(readLearnProgress(st)).doneCount, 1);
  assert.equal(getLessonById('export-report').order, 8);
  closeLearnSession();
  assert.equal(getLearnSession().lessonId, null);
});
