import * as E from '../src/engine/engine.js';
import {
  cloneScheduleProject,
  computeScenarioDiff,
  createScenarioEntry,
  deleteScenario,
  duplicateScenario,
  hydrateScenarios,
  isHostedOrgSyncAvailable,
  loadCanvasBoard,
  loadScenarioIntoLive,
  loadWhatIfLabState,
  lockScenarioAsBaseline,
  promoteScenarioToLive,
  renameScenario,
  restoreLiveFromScenario,
  saveCanvasBoard,
  saveWhatIfLabState,
  togglePinScenario,
} from '../src/views/simple/scenarioStore.ts';
import { buildMultiScenarioMatrix } from '../src/views/simple/scenarioMatrixModel.ts';
import { readBaselines } from '../src/analysis/baselines/baselines.js';
import { runRecoveryLab, runSimpleTia } from '../src/workspace/logic/simpleWhatIf.js';

let pass = 0;
let fail = 0;
const ok = (cond, msg, detail) => {
  if (cond) {
    pass++;
    console.log('PASS ', msg);
  } else {
    fail++;
    console.error('FAIL ', msg, detail !== undefined ? JSON.stringify(detail) : '');
  }
};

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    keys: () => [...map.keys()],
  };
}

function makeMockProjApi() {
  const bag = new Map();
  return {
    loadRecords(cid, kind) {
      const k = `${cid}:${kind}`;
      return (bag.get(k) || []).map((r) => ({ ...r }));
    },
    saveRecord(cid, kind, rec) {
      const k = `${cid}:${kind}`;
      const list = bag.get(k) || [];
      const idx = list.findIndex((r) => r.id === rec.id);
      if (idx >= 0) list[idx] = { ...rec };
      else list.push({ ...rec });
      bag.set(k, list);
      return rec;
    },
    deleteRecord(cid, kind, id) {
      const k = `${cid}:${kind}`;
      const list = bag.get(k) || [];
      bag.set(k, list.filter((r) => r.id !== id));
      return true;
    },
    dump: () => bag,
  };
}

function makeApp(project, { hosted = false, cutoffId = 42 } = {}) {
  const undoStack = [];
  const projApi = hosted ? makeMockProjApi() : null;
  const app = {
    project: cloneScheduleProject(project),
    E,
    scenarios: [],
    activeScenarioId: null,
    _scenarioBase: null,
    changeBaseline: null,
    order: E.makeOrder(project, 'LST'),
    orderRule: 'LST',
    state: { startDate: '2026-06-15', datasetKey: 'construction', scenRev: 0 },
    _custom: hosted ? { proj: { id: 7, cutoffId, code: 'PROJ-7', label: 'Update 1' } } : null,
    projApi,
    undoStack,
    schedule: () => ({
      cpm: (p) => E.solveCPM(p),
      costs: (p, r) => E.computeCosts(p, r),
    }),
    scenarioKey() {
      return `airl.scenarios.v1:${this.project.key || 'demo'}|${hosted ? 'Update 1' : ''}|${this.project.name}`;
    },
    snapUndo(label) {
      undoStack.push({ label, project: cloneScheduleProject(this.project) });
    },
    setState(updater) {
      const next = typeof updater === 'function' ? updater(this.state) : updater;
      if (next) this.state = { ...this.state, ...next };
    },
    forceUpdate() {},
  };
  app.baseline = E.solveCPM(app.project);
  return app;
}

const baseProject = E.buildConstruction();
const startISO = '2026-06-15';

console.log('1. Unified Scenario Store CRUD + localStorage reload persistence');
{
  const storage = makeMemoryStorage();
  const app = makeApp(baseProject, { hosted: false });
  ok(!isHostedOrgSyncAvailable(app), 'standalone mode reports local storage (no org sync)');

  const baseCpm = E.solveCPM(app.project);
  const rec = runRecoveryLab(app.project, baseCpm, app.schedule(), {
    targetId: 'A7',
    crashDays: 4,
    overlapLag: 3,
    shiftCalendar: 'wd6',
    levers: { crash: true, fastTrack: false, calendarShift: false, levelCrew: false },
    startISO,
  });
  ok(rec.ok && rec.daysSaved > 0, 'recovery lab produces accelerated schedule', { daysSaved: rec.daysSaved });

  const s1 = createScenarioEntry(app, {
    name: 'Fast-Track Crash',
    project: rec.nextProject,
    note: 'Crash A7 by 4d',
    source: 'simple_recovery',
    startISO,
    storage,
  });
  ok(!!s1 && s1.name === 'Fast-Track Crash' && app.scenarios.length === 1, 'created scenario 1');

  const tia = runSimpleTia(app.project, baseCpm, app.schedule(), {
    id: 'VO-09',
    name: 'Permit Delay',
    dur: 8,
    type: 'FS',
    lag: 0,
    linkToIds: ['A7'],
  }, startISO);
  ok(tia.ok && tia.deltaDays > 0, 'TIA produces delayed schedule', { deltaDays: tia.deltaDays });

  const s2 = createScenarioEntry(app, {
    name: 'Permit Delay TIA',
    project: tia.nextProject,
    note: 'VO-09 8d slip',
    source: 'simple_tia',
    startISO,
    storage,
  });
  ok(!!s2 && app.scenarios.length === 2, 'created scenario 2');

  const renamed = renameScenario(app, s1.id, 'Fast-Track Crash R1', { storage });
  ok(renamed && renamed.name === 'Fast-Track Crash R1', 'renamed scenario cleanly');

  const dup = duplicateScenario(app, s2.id, { storage });
  ok(dup && dup.id !== s2.id && /Copy/.test(dup.name) && app.scenarios.length === 3, 'duplicated scenario');

  const pinned = togglePinScenario(app, s1.id, { storage });
  ok(pinned && pinned.pinned === true, 'toggled pin state');

  const deleted = deleteScenario(app, dup.id, { storage });
  ok(deleted && app.scenarios.length === 2, 'deleted duplicated scenario');

  const freshApp = makeApp(baseProject, { hosted: false });
  const reloaded = hydrateScenarios(freshApp, { storage });
  ok(
    reloaded.length === 2 &&
      reloaded.some((s) => s.id === s1.id && s.name === 'Fast-Track Crash R1' && s.pinned) &&
      reloaded.some((s) => s.id === s2.id && s.name === 'Permit Delay TIA'),
    'fresh app hydrates all saved scenarios across reload from localStorage',
  );

  const loadedRes = loadScenarioIntoLive(freshApp, s1.id, { storage });
  ok(loadedRes.ok && freshApp.activeScenarioId === s1.id, 'loaded scenario into live app');
  const restored = restoreLiveFromScenario(freshApp);
  ok(restored && freshApp.activeScenarioId === null, 'restored live schedule base');
}

console.log('2. Hosted Org Record Sync (/api/orgs/:org/records/scenario/:cid via projApi.saveRecord)');
{
  const storageA = makeMemoryStorage();
  const storageB = makeMemoryStorage();
  const hostedApp = makeApp(baseProject, { hosted: true, cutoffId: 99 });
  ok(isHostedOrgSyncAvailable(hostedApp), 'hosted app detects org sync via projApi + cutoffId');

  const entry = createScenarioEntry(hostedApp, {
    name: 'Org Synced Option',
    note: 'Synced across devices',
    source: 'user',
    startISO,
    storage: storageA,
  });
  ok(!!entry, 'created org-synced scenario');

  const otherBrowserApp = makeApp(baseProject, { hosted: true, cutoffId: 99 });
  otherBrowserApp.projApi = hostedApp.projApi;
  const hydrated = hydrateScenarios(otherBrowserApp, { storage: storageB });
  ok(
    hydrated.length === 1 && hydrated[0].name === 'Org Synced Option',
    'second browser hydrates scenario from org record store even with empty localStorage',
  );
}

console.log('3. ScenarioCanvas & WhatIfLab persistence (including sessionStorage migration)');
{
  const storage = makeMemoryStorage();
  const session = makeMemoryStorage();
  const app = makeApp(baseProject, { hosted: true, cutoffId: 55 });

  session.setItem(
    'solv.plannerCanvas.v1:scope-a',
    JSON.stringify({ positions: { live0: { x: 10, y: 20 } }, extra: [{ id: 'n1', x: 50, y: 60, body: 'Legacy sticky' }], view: { x: 0, y: 0, z: 1 } }),
  );
  const migrated = loadCanvasBoard(app, 'scope-a', { storage, session });
  ok(migrated.extra.length === 1 && migrated.extra[0].body === 'Legacy sticky', 'migrates legacy sessionStorage canvas notes into persistent storage');

  const savedOk = saveCanvasBoard(app, 'scope-a', {
    positions: { live0: { x: 40, y: 80 } },
    extra: [{ id: 'n2', x: 100, y: 120, title: 'Pinned card', body: 'Persist me' }],
    view: { x: 12, y: 24, z: 0.9 },
    branches: { b1: [{ id: 't1', body: 'Branch task' }] },
  }, { storage });
  ok(savedOk, 'saved canvas board to local + org record');

  const reloadedBoard = loadCanvasBoard(app, 'scope-a', { storage: makeMemoryStorage(), session: makeMemoryStorage() });
  ok(reloadedBoard.extra.length === 1 && reloadedBoard.extra[0].body === 'Persist me', 'canvas board hydrates from org record across reload');

  const labSaved = saveWhatIfLabState(app, 'Riverside.xlsx', {
    cases: [{ name: 'Case A', edits: [{ kind: 'duration', id: 'A7', value: 5 }], spare: {}, reviewed: true }],
    edits: [{ kind: 'duration', id: 'A7', value: 5 }],
    target: 'A12',
    deadline: '2026-09-01',
    spare: {},
  }, { storage });
  ok(labSaved, 'saved WhatIfLab pinned cases');

  const labLoaded = loadWhatIfLabState(app, 'Riverside.xlsx', { storage: makeMemoryStorage() });
  ok(
    labLoaded.cases.length === 1 &&
      labLoaded.cases[0].name === 'Case A' &&
      labLoaded.target === 'A12' &&
      labLoaded.deadline === '2026-09-01',
    'WhatIfLab pinned cases, target, and deadline persist cleanly across reload',
  );
}

console.log('4. Multi-Scenario Matrix (KPIs, Overlaid Gantt Delta Bars, Milestones, Tornado Drivers)');
{
  const storage = makeMemoryStorage();
  const app = makeApp(baseProject, { hosted: false });
  const baseCpm = E.solveCPM(app.project);

  const rec = runRecoveryLab(app.project, baseCpm, app.schedule(), {
    targetId: 'A7',
    crashDays: 4,
    overlapLag: 2,
    shiftCalendar: 'wd6',
    levers: { crash: true, fastTrack: false, calendarShift: false, levelCrew: false },
    startISO,
  });
  const tia = runSimpleTia(app.project, baseCpm, app.schedule(), {
    id: 'VO-12',
    name: 'Steel Delay',
    dur: 10,
    type: 'FS',
    lag: 0,
    linkToIds: ['A7'],
  }, startISO);

  const sFast = createScenarioEntry(app, { name: 'Accelerated', project: rec.nextProject, source: 'simple_recovery', startISO, storage });
  const sSlow = createScenarioEntry(app, { name: 'Delayed VO-12', project: tia.nextProject, source: 'simple_tia', startISO, storage });

  const matrix = buildMultiScenarioMatrix([sFast, sSlow], app.project, startISO, {
    includeLiveReference: true,
    solveFn: (p) => E.solveCPM(p),
    costFn: (p, r) => E.computeCosts(p, r).total,
  });

  ok(matrix.columns.length === 3, 'matrix compares Live + 2 saved scenarios side-by-side', { cols: matrix.columns.length });
  const colFast = matrix.columns.find((c) => c.id === sFast.id);
  const colSlow = matrix.columns.find((c) => c.id === sSlow.id);
  ok(colFast && colFast.finishDelta < 0, 'accelerated scenario has negative finish delta', colFast);
  ok(colSlow && colSlow.finishDelta > 0, 'delayed scenario has positive finish delta', colSlow);
  ok(colFast && colFast.cost != null && colFast.expectedV != null, 'matrix computes cost and E[V]', { cost: colFast?.cost, ev: colFast?.expectedV });
  ok(matrix.ganttRows.length > 0 && matrix.ganttRows[0].bars.length >= 2, 'overlaid Gantt rows contain aligned comparison bars');
  ok(matrix.ganttRows.some((r) => r.changed && r.maxFinishSpread > 0), 'changed activities carry non-zero finish spread');
  ok(matrix.tornadoDrivers.length > 0 && matrix.tornadoDrivers[0].spreadDays > 0 && matrix.tornadoDrivers[0].barPct === 100, 'tornado sensitivity drivers rank top variance drivers');
  ok(matrix.ticks.length === 6 && matrix.maxDay > matrix.minDay, 'shared Gantt axis ticks generated cleanly');
}

console.log('5. Review Diff & Selective Promote to Live + Lock as Baseline (BL1 / BL2)');
{
  const storage = makeMemoryStorage();
  const app = makeApp(baseProject, { hosted: false });
  const baseCpm = E.solveCPM(app.project);
  const modified = cloneScheduleProject(app.project);
  const actA7 = modified.activities.find((a) => a.id === 'A7');
  const origDurA7 = actA7.dur;
  actA7.dur = Math.max(1, origDurA7 - 4);
  const actA8 = modified.activities.find((a) => a.id === 'A8');
  const origDurA8 = actA8.dur;
  actA8.dur = Math.max(1, origDurA8 - 2);

  const sc = createScenarioEntry(app, {
    name: 'Winning Recovery Plan',
    project: modified,
    source: 'simple_recovery',
    startISO,
    storage,
  });

  const diff = computeScenarioDiff(app.project, sc, startISO, (p) => E.solveCPM(p));
  ok(diff.items.length === 2 && diff.groups.length === 2, 'diff detects exact 2 activity changes via F80 changeSet/groupByActivity', { items: diff.items.length });
  ok(diff.finishDelta < 0, 'diff previews finish improvement before promote', { finishDelta: diff.finishDelta });

  const bl1 = lockScenarioAsBaseline(app, sc, 'BL1', { startISO });
  ok(bl1.ok && bl1.slot === 'BL1', 'locked scenario as BL1 baseline', bl1);
  const blState1 = readBaselines(app.project);
  ok(blState1.slots.primary === bl1.baselineId && blState1.list.length === 1, 'F209 primary baseline slot points to locked scenario');
  const liveA7AfterBl = app.project.activities.find((a) => a.id === 'A7');
  ok(liveA7AfterBl.blDur === actA7.dur && liveA7AfterBl.dur === origDurA7, 'BL1 sets activity blDur/blStart/blFinish without mutating live duration');

  const bl2 = lockScenarioAsBaseline(app, sc, 'BL2', { startISO });
  ok(bl2.ok && bl2.slot === 'BL2' && readBaselines(app.project).slots.secondary === bl2.baselineId, 'locked scenario as BL2 secondary baseline');

  const onlyA7Key = diff.items.find((i) => i.id === 'A7').key;
  const promoted = promoteScenarioToLive(app, sc, [onlyA7Key], { startISO });
  ok(promoted.ok && promoted.appliedCount === 1, 'selective promote applies only the chosen edit key', promoted);
  ok(
    app.project.activities.find((a) => a.id === 'A7').dur === actA7.dur &&
      app.project.activities.find((a) => a.id === 'A8').dur === origDurA8,
    'selective merge updated A7 while leaving unchecked A8 untouched',
  );
  ok(app.undoStack.length >= 1, 'promote records an undo checkpoint');
  ok(E.solveCPM(app.project).makespan < baseCpm.makespan, 'live schedule finish improved after promote');
}

console.log(`\ntest-unified-scenarios: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
