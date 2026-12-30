// Pure throwaway sandbox builder & session isolator for Practice Lessons (F221).
import { makeCalendar } from '../engine/engine.js';

export const LEARN_SANDBOX_START_DATE = '2026-06-15';

export interface LearnSandboxPred {
  id: string;
  type: 'FS' | 'SS' | 'FF' | 'SF';
  lag: number;
}

export interface LearnSandboxActivity {
  id: string;
  name: string;
  wbs: string;
  dur: number;
  cal: string;
  preds: LearnSandboxPred[];
  req: Record<string, number>;
  pct: number;
  milestone?: boolean;
}

export interface LearnSandboxProject {
  name: string;
  code: string;
  unit: string;
  defaultCal: string;
  calendars: Record<string, ReturnType<typeof makeCalendar>>;
  resources: Array<{ id: string; name: string; cap: number; rate: number; color: string }>;
  activities: LearnSandboxActivity[];
  dayCost: number;
  dataDate: number;
  _learnSandbox: boolean;
  _learnLessonId: string;
}

export interface LearnReturnSnapshot {
  custom: Record<string, unknown> | null;
  customName: unknown;
  customText: unknown;
  stateCustomName: unknown;
  stateCustomKind: unknown;
  working: unknown;
  history: unknown;
  historyDirty: unknown;
  historyCleared: unknown;
  undo: unknown;
  datasetKey: string;
  startDate: string;
  tab: string;
  simpleOn: boolean;
  changeBaseline: unknown;
}

export interface LearnSandboxAppLike {
  project?: { activities: Array<{ id: string; dur?: number }>; _learnSandbox?: boolean; _learnLessonId?: string; dataDate?: number } | null;
  baseline?: { makespan?: number } | null;
  state?: {
    customName?: unknown;
    customKind?: unknown;
    datasetKey?: string;
    startDate?: string;
    tab?: string;
    simple?: { on?: boolean };
  };
  _learnReturnSnapshot?: LearnReturnSnapshot | null;
  _learnInitialBaselineSpan?: number | null;
  _learnInitialA4Dur?: number;
  _custom?: Record<string, unknown> | null;
  _customName?: unknown;
  _customText?: unknown;
  _hist?: unknown;
  _histDirty?: unknown;
  _histCleared?: unknown;
  _undo?: unknown;
  changeBaseline?: unknown;
  histCapture?: () => unknown;
  histRestore?: (snap: unknown, label: string) => void;
  simpleOn?: () => boolean;
  simpleSet?: (on: boolean) => void;
  setCustom?: (kind: string, name: string, proj: LearnSandboxProject, opts: Record<string, unknown>) => void;
  setState?: (patch: Record<string, unknown>) => void;
  initDataset?: (key: string, reset?: boolean) => void;
}

function makeCalendars(horizon = 180): Record<string, ReturnType<typeof makeCalendar>> {
  return {
    wd5: makeCalendar('wd5', '5-Day Standard (Mon-Fri)', [1, 1, 1, 1, 1, 0, 0], 0, horizon),
    wd6: makeCalendar('wd6', '6-Day Overtime (Mon-Sat)', [1, 1, 1, 1, 1, 1, 0], 0, horizon),
    all7: makeCalendar('all7', '7-Day Continuous (24/7)', [1, 1, 1, 1, 1, 1, 1], 0, horizon),
  };
}

function baseActivities(): LearnSandboxActivity[] {
  return [
    { id: 'A1', name: 'Site Mobilisation', wbs: '1.1', dur: 4, cal: 'wd5', preds: [], req: { crew: 2 }, pct: 0 },
    { id: 'A2', name: 'Site Prep & Survey', wbs: '1.1', dur: 5, cal: 'wd5', preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: { crew: 3 }, pct: 0 },
    { id: 'A3', name: 'Foundations & Slab', wbs: '1.2', dur: 6, cal: 'wd5', preds: [{ id: 'A2', type: 'FS', lag: 0 }], req: { crew: 4 }, pct: 0 },
    { id: 'A4', name: 'Steel Frame Erection', wbs: '1.2', dur: 8, cal: 'wd5', preds: [{ id: 'A3', type: 'FS', lag: 0 }], req: { crew: 4 }, pct: 0 },
    { id: 'A5', name: 'MEP Rough-In', wbs: '1.3', dur: 6, cal: 'wd5', preds: [{ id: 'A4', type: 'SS', lag: 2 }], req: { crew: 3 }, pct: 0 },
    { id: 'A6', name: 'Testing & Commissioning', wbs: '1.3', dur: 4, cal: 'wd5', preds: [{ id: 'A5', type: 'FF', lag: 0 }], req: { crew: 2 }, pct: 0 },
    { id: 'A7', name: 'Site Fencing (Non-Critical)', wbs: '1.4', dur: 3, cal: 'wd5', preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: { crew: 1 }, pct: 0 },
    { id: 'A8', name: 'Practical Completion', wbs: '1.4', dur: 0, milestone: true, cal: 'wd5', preds: [{ id: 'A6', type: 'FS', lag: 0 }, { id: 'A7', type: 'FS', lag: 0 }], req: {}, pct: 0 },
  ];
}

export function buildLearnSandboxProject(lessonId: string): LearnSandboxProject {
  const activities: LearnSandboxActivity[] = baseActivities().map((a) => ({
    ...a,
    preds: a.preds.map((p) => ({ ...p })),
    req: { ...a.req },
  }));

  if (lessonId === 'add-activities') {
    activities.pop();
  } else if (lessonId === 'link-relationships') {
    const byId = Object.fromEntries(activities.map((a) => [a.id, a]));
    byId.A3.preds = [];
    byId.A5.preds = [];
    byId.A6.preds = [{ id: 'A4', type: 'FS', lag: 0 }];
  } else if (lessonId === 'weekly-progress' || lessonId === 'three-week-lookahead') {
    if (lessonId === 'three-week-lookahead') {
      activities[0].pct = 100;
      activities[1].pct = 50;
    }
  }

  return {
    name: 'Practice Sandbox — Riverside Mini',
    code: 'LEARN-SANDBOX',
    unit: 'd',
    defaultCal: 'wd5',
    calendars: makeCalendars(180),
    resources: [
      { id: 'crew', name: 'Site Crew', cap: 6, rate: 450, color: '#2b6cb0' },
    ],
    activities,
    dayCost: 600,
    dataDate: lessonId === 'three-week-lookahead' ? 7 : 0,
    _learnSandbox: true,
    _learnLessonId: lessonId,
  };
}

export function captureUserProjectSnapshot(app: LearnSandboxAppLike | null | undefined): void {
  if (!app || app._learnReturnSnapshot) return;
  if (app.project && app.project._learnSandbox) return;
  app._learnReturnSnapshot = {
    custom: app._custom ? { ...app._custom } : null,
    customName: app._customName,
    customText: app._customText,
    stateCustomName: app.state?.customName,
    stateCustomKind: app.state?.customKind,
    working: app.histCapture?.(),
    history: app._hist,
    historyDirty: app._histDirty,
    historyCleared: app._histCleared,
    undo: app._undo,
    datasetKey: app.state?.datasetKey || 'construction',
    startDate: app.state?.startDate || LEARN_SANDBOX_START_DATE,
    tab: app.state?.tab || 'gantt',
    simpleOn: !!(app.state && app.state.simple && app.state.simple.on),
    changeBaseline: app.changeBaseline || null,
  };
}

export function enterLearnSandbox(app: LearnSandboxAppLike | null | undefined, lessonId: string): boolean {
  if (!app) return false;
  captureUserProjectSnapshot(app);
  app._hist = null;
  app.changeBaseline = null;
  const proj = buildLearnSandboxProject(lessonId);
  if (app.simpleSet && app.simpleOn && app.simpleOn()) {
    app.simpleSet(false);
  }
  if (typeof app.setCustom === 'function') {
    app.setCustom('PRJ', proj.name, proj, {});
    if (app._custom) app._custom.proj = null;
  }
  if (typeof app.setState === 'function') {
    app.setState({
      customName: proj.name,
      customKind: 'PRJ',
      startDate: LEARN_SANDBOX_START_DATE,
      tab: lessonId === 'add-activities' || lessonId === 'link-relationships' ? 'data' : 'gantt',
      menu: null,
    });
  }
  if (typeof app.initDataset === 'function') {
    app.initDataset('custom', false);
  }
  if (app.project) {
    app.project._learnSandbox = true;
    app.project._learnLessonId = lessonId;
    app.project.dataDate = proj.dataDate;
  }
  app._learnInitialBaselineSpan = app.baseline?.makespan ?? null;
  app._learnInitialA4Dur = app.project?.activities.find((a) => a.id === 'A4')?.dur || 8;
  return true;
}

export function exitLearnSandbox(app: LearnSandboxAppLike | null | undefined): boolean {
  if (!app) return false;
  const snap = app._learnReturnSnapshot;
  app._learnReturnSnapshot = null;
  if (!snap) return false;
  if (snap.custom && typeof app.setCustom === 'function') {
    app._custom = snap.custom;
  } else {
    app._custom = null;
  }
  app._customName = snap.customName;
  app._customText = snap.customText;
  if (typeof app.initDataset === 'function') {
    app.initDataset(snap.datasetKey || 'construction', false);
  }
  if (snap.working && app.histRestore) app.histRestore(snap.working, 'Exit practice lesson');
  app._hist = snap.history;
  app._histDirty = snap.historyDirty;
  app._histCleared = snap.historyCleared;
  app._undo = snap.undo;
  if (typeof app.setState === 'function') {
    app.setState({
      customName: snap.stateCustomName ?? null,
      customKind: snap.stateCustomKind ?? null,
      startDate: snap.startDate,
      tab: snap.tab || 'gantt',
    });
  }
  app.changeBaseline = snap.changeBaseline;
  if (snap.simpleOn && app.simpleSet) {
    app.simpleSet(true);
  }
  return true;
}
