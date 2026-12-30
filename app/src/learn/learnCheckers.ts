// Pure catalog & deterministic step-checker functions for Hands-on Practice Lessons (F221).
// Zero React/DOM imports so Node unit tests verify every lesson step directly.

export interface LearnLessonStep {
  id: string;
  titleKey: string;
  bodyKey: string;
  hintKey: string;
  selector: string;
}

export interface LearnLesson {
  id: string;
  order: number;
  minutes: number;
  titleKey: string;
  subKey: string;
  guideId: string;
  steps: LearnLessonStep[];
}

export interface LearnCheckResult {
  passed: boolean;
  detail: string;
}

export const LEARN_LESSONS: LearnLesson[] = [
  {
    id: 'add-activities',
    order: 1,
    minutes: 3,
    titleKey: 'learn.l1.title',
    subKey: 'learn.l1.sub',
    guideId: 'build-schedule-from-scratch',
    steps: [
      {
        id: 'add-row',
        titleKey: 'learn.l1.s1.title',
        bodyKey: 'learn.l1.s1.body',
        hintKey: 'learn.l1.s1.hint',
        selector: '[data-testid="tab-data"], [data-testid="data-add-act"], .data-tab',
      },
      {
        id: 'set-dur',
        titleKey: 'learn.l1.s2.title',
        bodyKey: 'learn.l1.s2.body',
        hintKey: 'learn.l1.s2.hint',
        selector: '[data-testid="tab-data"], .data-tab',
      },
      {
        id: 'add-milestone',
        titleKey: 'learn.l1.s3.title',
        bodyKey: 'learn.l1.s3.body',
        hintKey: 'learn.l1.s3.hint',
        selector: '[data-testid="tab-data"], .data-tab',
      },
    ],
  },
  {
    id: 'link-relationships',
    order: 2,
    minutes: 4,
    titleKey: 'learn.l2.title',
    subKey: 'learn.l2.sub',
    guideId: 'build-schedule-from-scratch',
    steps: [
      {
        id: 'link-fs',
        titleKey: 'learn.l2.s1.title',
        bodyKey: 'learn.l2.s1.body',
        hintKey: 'learn.l2.s1.hint',
        selector: '[data-testid="tab-data"], .data-tab',
      },
      {
        id: 'link-ss-lag',
        titleKey: 'learn.l2.s2.title',
        bodyKey: 'learn.l2.s2.body',
        hintKey: 'learn.l2.s2.hint',
        selector: '[data-testid="tab-data"], .data-tab',
      },
      {
        id: 'link-ff',
        titleKey: 'learn.l2.s3.title',
        bodyKey: 'learn.l2.s3.body',
        hintKey: 'learn.l2.s3.hint',
        selector: '[data-testid="tab-data"], .data-tab',
      },
    ],
  },
  {
    id: 'run-f9-cpm',
    order: 3,
    minutes: 4,
    titleKey: 'learn.l3.title',
    subKey: 'learn.l3.sub',
    guideId: 'run-f9-cpm-and-float',
    steps: [
      {
        id: 'run-f9',
        titleKey: 'learn.l3.s1.title',
        bodyKey: 'learn.l3.s1.body',
        hintKey: 'learn.l3.s1.hint',
        selector: '[data-testid="btn-calc"], [data-testid="tab-gantt"]',
      },
      {
        id: 'select-critical',
        titleKey: 'learn.l3.s2.title',
        bodyKey: 'learn.l3.s2.body',
        hintKey: 'learn.l3.s2.hint',
        selector: '[data-testid="tab-gantt"], .gantt-wrap',
      },
      {
        id: 'inspect-float',
        titleKey: 'learn.l3.s3.title',
        bodyKey: 'learn.l3.s3.body',
        hintKey: 'learn.l3.s3.hint',
        selector: '[data-testid="tab-gantt"], .gantt-wrap',
      },
    ],
  },
  {
    id: 'calendars-basics',
    order: 4,
    minutes: 3,
    titleKey: 'learn.l4.title',
    subKey: 'learn.l4.sub',
    guideId: 'build-schedule-from-scratch',
    steps: [
      {
        id: 'open-f03',
        titleKey: 'learn.l4.s1.title',
        bodyKey: 'learn.l4.s1.body',
        hintKey: 'learn.l4.s1.hint',
        selector: '.ws-win[data-fid="F03"], [data-testid="tab-data"]',
      },
      {
        id: 'assign-cal',
        titleKey: 'learn.l4.s2.title',
        bodyKey: 'learn.l4.s2.body',
        hintKey: 'learn.l4.s2.hint',
        selector: '[data-testid="tab-data"], .data-tab',
      },
      {
        id: 'check-gantt',
        titleKey: 'learn.l4.s3.title',
        bodyKey: 'learn.l4.s3.body',
        hintKey: 'learn.l4.s3.hint',
        selector: '[data-testid="tab-gantt"]',
      },
    ],
  },
  {
    id: 'baseline-compare',
    order: 5,
    minutes: 4,
    titleKey: 'learn.l5.title',
    subKey: 'learn.l5.sub',
    guideId: 'baselines-and-compare',
    steps: [
      {
        id: 'set-bl',
        titleKey: 'learn.l5.s1.title',
        bodyKey: 'learn.l5.s1.body',
        hintKey: 'learn.l5.s1.hint',
        selector: '[data-testid="btn-baseline"], .ws-win[data-fid="F209"]',
      },
      {
        id: 'slip-dur',
        titleKey: 'learn.l5.s2.title',
        bodyKey: 'learn.l5.s2.body',
        hintKey: 'learn.l5.s2.hint',
        selector: '[data-testid="tab-data"], [data-testid="tab-gantt"]',
      },
      {
        id: 'compare-f209',
        titleKey: 'learn.l5.s3.title',
        bodyKey: 'learn.l5.s3.body',
        hintKey: 'learn.l5.s3.hint',
        selector: '.ws-win[data-fid="F209"]',
      },
    ],
  },
  {
    id: 'weekly-progress',
    order: 6,
    minutes: 5,
    titleKey: 'learn.l6.title',
    subKey: 'learn.l6.sub',
    guideId: 'weekly-progress-lookahead',
    steps: [
      {
        id: 'advance-dd',
        titleKey: 'learn.l6.s1.title',
        bodyKey: 'learn.l6.s1.body',
        hintKey: 'learn.l6.s1.hint',
        selector: '.ws-win[data-fid="F218"], [data-testid="f218-dd"]',
      },
      {
        id: 'complete-a1',
        titleKey: 'learn.l6.s2.title',
        bodyKey: 'learn.l6.s2.body',
        hintKey: 'learn.l6.s2.hint',
        selector: '.ws-win[data-fid="F218"]',
      },
      {
        id: 'progress-a2',
        titleKey: 'learn.l6.s3.title',
        bodyKey: 'learn.l6.s3.body',
        hintKey: 'learn.l6.s3.hint',
        selector: '.ws-win[data-fid="F218"]',
      },
    ],
  },
  {
    id: 'three-week-lookahead',
    order: 7,
    minutes: 4,
    titleKey: 'learn.l7.title',
    subKey: 'learn.l7.sub',
    guideId: 'weekly-progress-lookahead',
    steps: [
      {
        id: 'open-lookahead',
        titleKey: 'learn.l7.s1.title',
        bodyKey: 'learn.l7.s1.body',
        hintKey: 'learn.l7.s1.hint',
        selector: '.ws-win[data-fid="F218"]',
      },
      {
        id: 'select-3w',
        titleKey: 'learn.l7.s2.title',
        bodyKey: 'learn.l7.s2.body',
        hintKey: 'learn.l7.s2.hint',
        selector: '.ws-win[data-fid="F218"]',
      },
      {
        id: 'copy-3w',
        titleKey: 'learn.l7.s3.title',
        bodyKey: 'learn.l7.s3.body',
        hintKey: 'learn.l7.s3.hint',
        selector: '.ws-win[data-fid="F218"]',
      },
    ],
  },
  {
    id: 'export-report',
    order: 8,
    minutes: 3,
    titleKey: 'learn.l8.title',
    subKey: 'learn.l8.sub',
    guideId: 'reports-and-export',
    steps: [
      {
        id: 'health-check',
        titleKey: 'learn.l8.s1.title',
        bodyKey: 'learn.l8.s1.body',
        hintKey: 'learn.l8.s1.hint',
        selector: '[data-testid="tab-valid"]',
      },
      {
        id: 'open-f85',
        titleKey: 'learn.l8.s2.title',
        bodyKey: 'learn.l8.s2.body',
        hintKey: 'learn.l8.s2.hint',
        selector: '.ws-win[data-fid="F85"]',
      },
      {
        id: 'trigger-export',
        titleKey: 'learn.l8.s3.title',
        bodyKey: 'learn.l8.s3.body',
        hintKey: 'learn.l8.s3.hint',
        selector: '.ws-win[data-fid="F85"]',
      },
    ],
  },
];

export function getLessonById(lessonId: string): LearnLesson | null {
  return LEARN_LESSONS.find((l) => l.id === lessonId) || null;
}

function hasPred(act: any, predId: string | null, type: string | null, minLag: number | null = null): boolean {
  if (!act || !Array.isArray(act.preds)) return false;
  return act.preds.some((p: any) => {
    const t = (p.type || 'FS').toUpperCase();
    if (predId && p.id !== predId) return false;
    if (type && t !== type) return false;
    if (minLag !== null && !(Number(p.lag || 0) >= minLag)) return false;
    return true;
  });
}

function isWindowOpen(snap: any, fid: string): boolean {
  const open = (snap && snap.openWindows) || [];
  return open.includes(fid);
}

export function checkLessonStep(lessonId: string, stepIndex: number, snap: Record<string, any> = {}, signals: Record<string, any> = {}): LearnCheckResult {
  const project = snap.project || {};
  const acts: any[] = Array.isArray(project.activities) ? project.activities : [];
  const byId: Record<string, any> = Object.fromEntries(acts.map((a) => [a.id, a]));
  const baseline = snap.baseline || null;
  const savedBaseline = project.ext?.F209?.list?.[0];
  const changeBaseline = snap.changeBaseline || (savedBaseline && { makespan: savedBaseline.finishDay });
  const tab = snap.tab || '';
  const sel = snap.selection || null;

  if (lessonId === 'add-activities') {
    const extras = acts.filter((a) => !['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'].includes(a.id));
    if (stepIndex === 0) {
      const ok = extras.length >= 1;
      return { passed: ok, detail: ok ? `Added ${extras[0].id}` : 'Add at least 1 new activity' };
    }
    if (stepIndex === 1) {
      const ok = extras.some((a) => Number(a.dur) >= 5);
      return { passed: ok, detail: ok ? 'New activity has duration >= 5d' : 'Set new activity duration >= 5d' };
    }
    if (stepIndex === 2) {
      const ok = acts.some((a) => Number(a.dur) === 0);
      return { passed: ok, detail: ok ? 'Zero-duration milestone added' : 'Add a 0-day milestone' };
    }
  }

  if (lessonId === 'link-relationships') {
    if (stepIndex === 0) {
      const ok = hasPred(byId.A3, 'A2', 'FS');
      return { passed: ok, detail: ok ? 'A2 -> A3 (FS) linked' : 'Link A2 to A3 as FS' };
    }
    if (stepIndex === 1) {
      const ok = hasPred(byId.A5, 'A4', 'SS', 1);
      return { passed: ok, detail: ok ? 'A4 -> A5 (SS+lag) linked' : 'Link A4 to A5 as SS with positive lag' };
    }
    if (stepIndex === 2) {
      const ok = hasPred(byId.A6, 'A5', 'FF');
      return { passed: ok, detail: ok ? 'A5 -> A6 (FF) linked' : 'Link A5 to A6 as FF' };
    }
  }

  if (lessonId === 'run-f9-cpm') {
    const critSet = baseline && baseline.critical ? (baseline.critical instanceof Set ? baseline.critical : new Set(baseline.critical)) : new Set();
    const tfMap = (baseline && baseline.TF) || {};
    if (stepIndex === 0) {
      const ok = Boolean(signals.f9Run);
      return { passed: ok, detail: ok ? 'F9 CPM calculation run' : 'Run a CPM calculation' };
    }
    if (stepIndex === 1) {
      const selCrit = Boolean(sel && (critSet.has(sel) || tfMap[sel] === 0));
      const ok = Boolean((tab === 'gantt' && selCrit) || signals.inspectedCritical);
      return { passed: ok, detail: ok ? `Critical activity ${sel || 'selected'} (TF=0)` : 'Select a critical activity on Gantt' };
    }
    if (stepIndex === 2) {
      const selFloat = Boolean(sel && typeof tfMap[sel] === 'number' && tfMap[sel] > 0);
      const ok = Boolean(selFloat || isWindowOpen(snap, 'F10') || signals.inspectedFloat);
      return { passed: ok, detail: ok ? `Non-critical float inspected` : 'Select a non-critical activity (TF > 0) or open F10' };
    }
  }

  if (lessonId === 'calendars-basics') {
    if (stepIndex === 0) {
      const ok = Boolean(isWindowOpen(snap, 'F03') || signals.openedCalendars);
      return { passed: ok, detail: ok ? 'Calendars (F03) opened' : 'Open Calendars (F03)' };
    }
    if (stepIndex === 1) {
      const a4 = byId.A4;
      const ok = Boolean(a4 && a4.cal && a4.cal !== 'wd5');
      return { passed: ok, detail: ok ? `A4 calendar set to ${a4.cal}` : 'Assign wd6 or all7 calendar to A4' };
    }
    if (stepIndex === 2) {
      const a4 = byId.A4;
      const ok = Boolean(a4 && a4.cal !== 'wd5' && (tab === 'gantt' || signals.checkedCalendarGantt));
      return { passed: ok, detail: ok ? 'Updated calendar verified on Gantt' : 'View recalculated schedule on Gantt' };
    }
  }

  if (lessonId === 'baseline-compare') {
    if (stepIndex === 0) {
      const ok = Boolean(changeBaseline && changeBaseline.makespan > 0);
      return { passed: ok, detail: ok ? `Baseline locked (${changeBaseline.makespan}d)` : 'Set a Baseline snapshot' };
    }
    if (stepIndex === 1) {
      const ok = Boolean(changeBaseline && baseline && baseline.makespan >= changeBaseline.makespan + 3);
      return { passed: ok, detail: ok ? `Schedule slipped +${baseline.makespan - changeBaseline.makespan}d vs baseline` : 'Add >= 3 days to a critical activity' };
    }
    if (stepIndex === 2) {
      const ok = Boolean(changeBaseline && baseline && baseline.makespan > changeBaseline.makespan && (isWindowOpen(snap, 'F209') || signals.comparedBaseline));
      return { passed: ok, detail: ok ? 'Baseline variance reviewed in F209' : 'Open F209 Baselines Manager to compare' };
    }
  }

  if (lessonId === 'weekly-progress') {
    if (stepIndex === 0) {
      const dd = Number(project.dataDate || 0);
      const ok = dd >= 7;
      return { passed: ok, detail: ok ? `Data Date advanced to day ${dd}` : 'Advance Data Date by >= 7 days' };
    }
    if (stepIndex === 1) {
      const a1 = byId.A1;
      const ok = Boolean(a1 && (Number(a1.pct) >= 100 || a1.status === 'done'));
      return { passed: ok, detail: ok ? 'A1 marked 100% complete' : 'Mark A1 100% complete' };
    }
    if (stepIndex === 2) {
      const a2 = byId.A2;
      const pct = a2 ? Number(a2.pct || 0) : 0;
      const ok = pct >= 10 && pct <= 90;
      return { passed: ok, detail: ok ? `A2 updated to ${pct}% complete` : 'Set A2 % complete between 10% and 90%' };
    }
  }

  if (lessonId === 'three-week-lookahead') {
    if (stepIndex === 0) {
      const ok = Boolean(isWindowOpen(snap, 'F218') || signals.openedLookahead);
      return { passed: ok, detail: ok ? 'Look-Ahead workspace open' : 'Open F218 Look-Ahead' };
    }
    if (stepIndex === 1) {
      const ok = Boolean(Number(signals.lookaheadWeeks) === 3);
      return { passed: ok, detail: ok ? '3-Week (21-day) look-ahead active' : 'Select 3-Week (3W) window' };
    }
    if (stepIndex === 2) {
      const ok = Boolean(signals.copiedLookahead && Number(signals.lookaheadWeeks) === 3);
      return { passed: ok, detail: ok ? '3-Week look-ahead copied' : 'Copy or confirm 3-Week look-ahead' };
    }
  }

  if (lessonId === 'export-report') {
    if (stepIndex === 0) {
      const ok = Boolean(tab === 'valid' || signals.ranHealthCheck);
      return { passed: ok, detail: ok ? 'Schedule health check opened' : 'Open the Validation tab' };
    }
    if (stepIndex === 1) {
      const ok = Boolean(isWindowOpen(snap, 'F85') || signals.openedReports);
      return { passed: ok, detail: ok ? 'Reports (F85) opened' : 'Open Reports (F85)' };
    }
    if (stepIndex === 2) {
      const ok = Boolean(signals.exportedReport);
      return { passed: ok, detail: ok ? 'Practice report export generated' : 'Generate practice report export' };
    }
  }

  return { passed: false, detail: 'Unknown lesson step' };
}
