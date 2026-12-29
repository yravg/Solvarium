// "Show me" step executor for Practice Lessons (F221).
import { commitEdit } from '../state/commit.ts';
import { recordLearnSignal } from './learnStore.js';

export interface LearnPredLike {
  id: string;
  type?: string;
  lag?: number;
}

export interface LearnActivityLike {
  id: string;
  name: string;
  wbs: string;
  dur: number;
  cal: string;
  preds: LearnPredLike[];
  req: Record<string, number>;
  pct: number;
  milestone?: boolean;
  status?: string;
}

export interface LearnProjectLike {
  activities: LearnActivityLike[];
  resources?: Array<Record<string, unknown>>;
  calendars?: Record<string, unknown>;
  dataDate?: number;
  _learnSandbox?: boolean;
  _learnLessonId?: string;
  [k: string]: unknown;
}

export interface LearnAppLike {
  project?: LearnProjectLike | null;
  baseline?: { critical?: Iterable<string>; TF?: Record<string, number>; makespan?: number } | null;
  changeBaseline?: unknown;
  cloneProject?: (p: LearnProjectLike) => LearnProjectLike;
  setState?: (patch: Record<string, unknown>) => void;
  wsOpen?: (fid: string, props?: Record<string, unknown>) => void;
  setChangeBaselineNow?: () => void;
  snapshotChangeBaseline?: (p: LearnProjectLike, b: unknown) => unknown;
  [k: string]: unknown;
}

function cloneProj(app: LearnAppLike | null | undefined): LearnProjectLike | null {
  if (!app || !app.project) return null;
  if (typeof app.cloneProject === 'function') {
    const p = app.cloneProject(app.project);
    p._learnSandbox = true;
    p._learnLessonId = app.project._learnLessonId;
    p.calendars = app.project.calendars;
    return p;
  }
  return {
    ...app.project,
    activities: (app.project.activities || []).map((a) => ({
      ...a,
      preds: (a.preds || []).map((x) => ({ ...x })),
      req: { ...(a.req || {}) },
    })),
    resources: (app.project.resources || []).map((r) => ({ ...r })),
    _learnSandbox: true,
  };
}

function applySandboxEdit(app: LearnAppLike, label: string, mutator: (p: LearnProjectLike) => void): boolean {
  const next = cloneProj(app);
  if (!next) return false;
  mutator(next);
  const res = commitEdit(app as never, label, next as never, { parity: false, toast: false, undo: false } as never);
  if (res && res.ok && app.project) {
    app.project._learnSandbox = true;
    return true;
  }
  return false;
}

function openWin(app: LearnAppLike | null | undefined, fid: string, props?: Record<string, unknown>): void {
  if (app && typeof app.wsOpen === 'function') {
    app.wsOpen(fid, props);
  }
}

export function runShowMe(app: LearnAppLike | null | undefined, lessonId: string, stepIndex: number): boolean {
  if (!app || !app.project) return false;

  if (lessonId === 'add-activities') {
    if (stepIndex === 0) {
      if (app.setState) app.setState({ tab: 'data', menu: null });
      return applySandboxEdit(app, 'Learn: Add activity A9', (p) => {
        if (!p.activities.some((a) => a.id === 'A9')) {
          p.activities.push({
            id: 'A9',
            name: 'Final Commissioning',
            wbs: '1.4',
            dur: 3,
            cal: 'wd5',
            preds: [{ id: 'A6', type: 'FS', lag: 0 }],
            req: { crew: 2 },
            pct: 0,
          });
        }
      });
    }
    if (stepIndex === 1) {
      if (app.setState) app.setState({ tab: 'data', menu: null });
      return applySandboxEdit(app, 'Learn: Set A9 duration to 5d', (p) => {
        const target = p.activities.find((a) => !['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'].includes(a.id));
        if (target) {
          target.dur = Math.max(5, Number(target.dur) || 5);
        } else {
          p.activities.push({
            id: 'A9',
            name: 'Final Commissioning',
            wbs: '1.4',
            dur: 5,
            cal: 'wd5',
            preds: [{ id: 'A6', type: 'FS', lag: 0 }],
            req: { crew: 2 },
            pct: 0,
          });
        }
      });
    }
    if (stepIndex === 2) {
      if (app.setState) app.setState({ tab: 'data', menu: null });
      return applySandboxEdit(app, 'Learn: Add Handover Milestone', (p) => {
        if (!p.activities.some((a) => Number(a.dur) === 0)) {
          const lastId = p.activities[p.activities.length - 1]?.id || 'A6';
          p.activities.push({
            id: 'M1',
            name: 'Handover Complete',
            wbs: '1.4',
            dur: 0,
            milestone: true,
            cal: 'wd5',
            preds: [{ id: lastId, type: 'FS', lag: 0 }],
            req: {},
            pct: 0,
          });
        }
      });
    }
  }

  if (lessonId === 'link-relationships') {
    if (stepIndex === 0) {
      if (app.setState) app.setState({ tab: 'data', menu: null });
      return applySandboxEdit(app, 'Learn: Link A2 -> A3 (FS)', (p) => {
        const a3 = p.activities.find((a) => a.id === 'A3');
        if (a3 && !a3.preds.some((x) => x.id === 'A2' && (x.type || 'FS') === 'FS')) {
          a3.preds.push({ id: 'A2', type: 'FS', lag: 0 });
        }
      });
    }
    if (stepIndex === 1) {
      if (app.setState) app.setState({ tab: 'data', menu: null });
      return applySandboxEdit(app, 'Learn: Link A4 -> A5 (SS+2d)', (p) => {
        const a5 = p.activities.find((a) => a.id === 'A5');
        if (a5 && !a5.preds.some((x) => x.id === 'A4' && x.type === 'SS' && Number(x.lag) >= 1)) {
          a5.preds.push({ id: 'A4', type: 'SS', lag: 2 });
        }
      });
    }
    if (stepIndex === 2) {
      if (app.setState) app.setState({ tab: 'data', menu: null });
      return applySandboxEdit(app, 'Learn: Link A5 -> A6 (FF)', (p) => {
        const a6 = p.activities.find((a) => a.id === 'A6');
        if (a6 && !a6.preds.some((x) => x.id === 'A5' && x.type === 'FF')) {
          a6.preds.push({ id: 'A5', type: 'FF', lag: 0 });
        }
      });
    }
  }

  if (lessonId === 'run-f9-cpm') {
    if (stepIndex === 0) {
      const solved = applySandboxEdit(app, 'Learn: F9 Schedule Calculation', () => {});
      if (solved) recordLearnSignal({ f9Run: true });
      return solved;
    }
    if (stepIndex === 1) {
      const crit = app.baseline && app.baseline.critical ? [...app.baseline.critical] : [];
      const firstCrit = crit[0] || 'A1';
      if (app.setState) app.setState({ tab: 'gantt', selection: firstCrit, menu: null });
      recordLearnSignal({ inspectedCritical: true });
      return true;
    }
    if (stepIndex === 2) {
      const tf = (app.baseline && app.baseline.TF) || {};
      const nonCrit = (app.project.activities || []).find((a) => Number(tf[a.id]) > 0)?.id || 'A7';
      if (app.setState) app.setState({ tab: 'gantt', selection: nonCrit, menu: null });
      openWin(app, 'F10');
      recordLearnSignal({ inspectedFloat: true });
      return true;
    }
  }

  if (lessonId === 'calendars-basics') {
    if (stepIndex === 0) {
      openWin(app, 'F03');
      recordLearnSignal({ openedCalendars: true });
      return true;
    }
    if (stepIndex === 1) {
      if (app.setState) app.setState({ tab: 'data', menu: null });
      return applySandboxEdit(app, 'Learn: Assign 7-day calendar to A4', (p) => {
        const a4 = p.activities.find((a) => a.id === 'A4');
        if (a4) a4.cal = 'all7';
      });
    }
    if (stepIndex === 2) {
      if (app.setState) app.setState({ tab: 'gantt', menu: null });
      recordLearnSignal({ checkedCalendarGantt: true });
      return true;
    }
  }

  if (lessonId === 'baseline-compare') {
    if (stepIndex === 0) {
      if (typeof app.setChangeBaselineNow === 'function') {
        app.setChangeBaselineNow();
      } else if (typeof app.snapshotChangeBaseline === 'function') {
        app.changeBaseline = app.snapshotChangeBaseline(app.project, app.baseline);
      }
      return true;
    }
    if (stepIndex === 1) {
      return applySandboxEdit(app, 'Learn: Add +3d delay on A4', (p) => {
        const a4 = p.activities.find((a) => a.id === 'A4');
        if (a4) a4.dur = Number(a4.dur || 8) + 3;
      });
    }
    if (stepIndex === 2) {
      openWin(app, 'F209');
      recordLearnSignal({ comparedBaseline: true });
      return true;
    }
  }

  if (lessonId === 'weekly-progress') {
    if (stepIndex === 0) {
      openWin(app, 'F218');
      return applySandboxEdit(app, 'Learn: Advance Data Date +7d', (p) => {
        p.dataDate = Math.max(7, Number(p.dataDate || 0) + 7);
      });
    }
    if (stepIndex === 1) {
      return applySandboxEdit(app, 'Learn: Mark A1 100% complete', (p) => {
        const a1 = p.activities.find((a) => a.id === 'A1');
        if (a1) {
          a1.pct = 100;
          a1.status = 'done';
        }
      });
    }
    if (stepIndex === 2) {
      return applySandboxEdit(app, 'Learn: Update A2 to 50% complete', (p) => {
        const a2 = p.activities.find((a) => a.id === 'A2');
        if (a2) {
          a2.pct = 50;
          a2.status = 'inprog';
        }
      });
    }
  }

  if (lessonId === 'three-week-lookahead') {
    if (stepIndex === 0) {
      openWin(app, 'F218');
      recordLearnSignal({ openedLookahead: true });
      return true;
    }
    if (stepIndex === 1) {
      openWin(app, 'F218');
      recordLearnSignal({ openedLookahead: true, lookaheadWeeks: 3 });
      return true;
    }
    if (stepIndex === 2) {
      recordLearnSignal({ openedLookahead: true, lookaheadWeeks: 3, copiedLookahead: true });
      return true;
    }
  }

  if (lessonId === 'export-report') {
    if (stepIndex === 0) {
      app.setState?.({ tab: 'valid', menu: null });
      recordLearnSignal({ ranHealthCheck: true });
      return true;
    }
    if (stepIndex === 1) {
      openWin(app, 'F85');
      recordLearnSignal({ openedReports: true });
      return true;
    }
    if (stepIndex === 2) {
      openWin(app, 'F85');
      recordLearnSignal({ openedReports: true, exportedReport: true });
      return true;
    }
  }

  return false;
}
