import { tr } from '../i18n/index.ts';

export const PLANNER_ONBOARDING_KEY = 'solv.plannerOnboarding.v1';
export const PLANNER_ONBOARDING_EVENT = 'solvarium:planner-onboarding';
export const PLANNER_TOUR_EVENT = 'solvarium:planner-tour';

export const PLANNER_ROLES = [
  {
    id: 'new',
    label: 'New to scheduling',
    short: 'New planner',
    badge: 'Plain English',
    tip: 'A plain-English Simple workspace; the guided start-here checklist loads the clean-room MeuPredio practice schedule.',
    recommendedTour: 'home',
  },
  {
    id: 'p6',
    label: 'Classic Layout user',
    short: 'Classic Layout',
    badge: 'F9 · XER · Float',
    tip: 'Maps Solvarium tools to P6 equivalents: Activities, WBS, Relationships, Total Float, Baselines, and Data Date.',
    recommendedTour: 'gantt',
  },
  {
    id: 'msp',
    label: 'MS Project user',
    short: 'MS Project',
    badge: 'MPP/XML · Slack',
    tip: 'Maps Solvarium tools to MS Project terms: Task Sheet, Gantt Chart, Predecessors, Slack, and Status Date.',
    recommendedTour: 'gantt',
  },
  {
    id: 'spider',
    label: 'SDPM Layout user',
    short: 'SDPM Layout',
    badge: 'Crews · Skills',
    tip: 'Highlights multi-resources (crews), performance input, resource-constrained levelling, and scenarios.',
    recommendedTour: 'activities',
  },
];

export const START_HERE_STEPS = [
  {
    id: 'demo',
    label: 'Open demo project',
    detail: 'Load the clean-room MeuPredio training schedule with WBS, logic, and crews.',
    actionLabel: 'Open demo',
    p6Term: 'Sample Project',
    guideId: 'open-demo-project',
  },
  {
    id: 'import',
    label: 'Import XER / MPP / XML',
    detail: 'Bring in an existing Classic Layout (.xer/.xml), MS Project (.xml), or Excel schedule.',
    actionLabel: 'Import file',
    p6Term: 'File > Import (XER/XML)',
    guideId: 'import-schedules',
  },
  {
    id: 'gantt',
    label: 'View Gantt & critical path',
    detail: 'Inspect activity bars, logic links, and zero-float critical path activities.',
    actionLabel: 'Open Gantt',
    p6Term: 'Activities + Gantt (F9)',
    guideId: 'schedule-f9-critical-path',
  },
  {
    id: 'baseline',
    label: 'Set baseline',
    detail: 'Save a baseline snapshot to track schedule variance against your target plan.',
    actionLabel: 'Baselines',
    p6Term: 'Maintain / Assign Baselines',
    guideId: 'baselines-and-compare',
  },
  {
    id: 'progress',
    label: 'Update progress',
    detail: 'Move the Data Date, enter % complete or actuals, and check look-ahead tasks.',
    actionLabel: 'Update progress',
    p6Term: 'Update Progress / Data Date',
    guideId: 'weekly-progress-lookahead',
  },
  {
    id: 'report',
    label: 'Run report',
    detail: 'Generate a schedule scorecard, DCMA 14-point check, or status report pack.',
    actionLabel: 'Open reports',
    p6Term: 'Reports / Schedule Log',
    guideId: 'reports-and-export',
  },
];

export interface PlannerOnboardingState {
  role: string | null;
  welcomeDismissed: boolean;
  checklistOpen: boolean;
  checklistMinimized: boolean;
  pillHidden: boolean;
  done: Record<string, string>;
  toursDone: Record<string, string>;
  updatedAt: string | null;
}

export interface OnboardingStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const VALID_ROLES = new Set(PLANNER_ROLES.map(r => r.id));
const VALID_STEPS = new Set(START_HERE_STEPS.map(s => s.id));

const defaultStore = (): OnboardingStorage | null => {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
};

const emit = (name: string, detail: unknown): void => {
  if (typeof window !== 'undefined' && window.dispatchEvent) {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  }
};

export function blankPlannerOnboarding(): PlannerOnboardingState {
  return {
    role: null,
    welcomeDismissed: false,
    checklistOpen: true,
    checklistMinimized: false,
    pillHidden: false,
    done: {},
    toursDone: {},
    updatedAt: null,
  };
}

export function readPlannerOnboarding(st: OnboardingStorage | null = defaultStore()): PlannerOnboardingState {
  const base = blankPlannerOnboarding();
  if (!st) return base;
  try {
    const raw = st.getItem(PLANNER_ONBOARDING_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return base;
    return {
      ...base,
      ...parsed,
      role: VALID_ROLES.has(parsed.role) ? parsed.role : null,
      pillHidden: !!parsed.pillHidden,
      done: parsed.done && typeof parsed.done === 'object' ? { ...parsed.done } : {},
      toursDone: parsed.toursDone && typeof parsed.toursDone === 'object' ? { ...parsed.toursDone } : {},
    };
  } catch {
    return base;
  }
}

function writePlannerOnboarding(next: PlannerOnboardingState, st: OnboardingStorage | null = defaultStore()): PlannerOnboardingState {
  const payload: PlannerOnboardingState = { ...next, updatedAt: new Date().toISOString() };
  try {
    if (st) st.setItem(PLANNER_ONBOARDING_KEY, JSON.stringify(payload));
  } catch {
    void 0;
  }
  emit(PLANNER_ONBOARDING_EVENT, payload);
  return payload;
}

export function setPlannerRole(role: string, { st = defaultStore() }: { st?: OnboardingStorage | null } = {}): PlannerOnboardingState {
  if (!VALID_ROLES.has(role)) return readPlannerOnboarding(st);
  const cur = readPlannerOnboarding(st);
  return writePlannerOnboarding({
    ...cur,
    role,
    welcomeDismissed: true,
    checklistOpen: true,
    checklistMinimized: false,
    pillHidden: false,
  }, st);
}

export function tickPlannerStep(stepId: string, { st = defaultStore(), now = Date.now() }: { st?: OnboardingStorage | null; now?: number } = {}): PlannerOnboardingState {
  if (!VALID_STEPS.has(stepId)) return readPlannerOnboarding(st);
  const cur = readPlannerOnboarding(st);
  if (cur.done[stepId]) return cur;
  const done = { ...cur.done, [stepId]: new Date(now).toISOString() };
  return writePlannerOnboarding({ ...cur, done }, st);
}

export function togglePlannerStep(stepId: string, { st = defaultStore(), now = Date.now() }: { st?: OnboardingStorage | null; now?: number } = {}): PlannerOnboardingState {
  if (!VALID_STEPS.has(stepId)) return readPlannerOnboarding(st);
  const cur = readPlannerOnboarding(st);
  const done = { ...cur.done };
  if (done[stepId]) delete done[stepId];
  else done[stepId] = new Date(now).toISOString();
  return writePlannerOnboarding({ ...cur, done }, st);
}

export function markTourDone(tourId: string, { st = defaultStore(), now = Date.now() }: { st?: OnboardingStorage | null; now?: number } = {}): PlannerOnboardingState {
  if (!tourId) return readPlannerOnboarding(st);
  const cur = readPlannerOnboarding(st);
  const toursDone = { ...cur.toursDone, [tourId]: new Date(now).toISOString() };
  return writePlannerOnboarding({ ...cur, toursDone }, st);
}

export function dismissPlannerWelcome({ st = defaultStore() }: { st?: OnboardingStorage | null } = {}): PlannerOnboardingState {
  const cur = readPlannerOnboarding(st);
  return writePlannerOnboarding({ ...cur, welcomeDismissed: true }, st);
}

export function reopenPlannerWelcome({ st = defaultStore() }: { st?: OnboardingStorage | null } = {}): PlannerOnboardingState {
  const cur = readPlannerOnboarding(st);
  return writePlannerOnboarding({ ...cur, welcomeDismissed: false, checklistOpen: true, checklistMinimized: false, pillHidden: false }, st);
}

export function setChecklistOpen(open: boolean, { st = defaultStore() }: { st?: OnboardingStorage | null } = {}): PlannerOnboardingState {
  const cur = readPlannerOnboarding(st);
  return writePlannerOnboarding({ ...cur, checklistOpen: !!open, checklistMinimized: !open, pillHidden: open ? false : cur.pillHidden }, st);
}

export function hideChecklist({ st = defaultStore() }: { st?: OnboardingStorage | null } = {}): PlannerOnboardingState {
  const cur = readPlannerOnboarding(st);
  return writePlannerOnboarding({ ...cur, checklistOpen: false, checklistMinimized: true, pillHidden: true }, st);
}

export function resetPlannerOnboarding({ st = defaultStore() }: { st?: OnboardingStorage | null } = {}): PlannerOnboardingState {
  return writePlannerOnboarding(blankPlannerOnboarding(), st);
}

/** Stable identity of the open project: the dataset key plus the project code. Neither moves when a
 * version/cutoff is added, a baseline saved or the data date edited, so a change here means a real
 * project was opened (demo load, import confirm, switcher) - the only moment the Start-here dock yields. */
export function projectSignature(p?: { key?: string; code?: string } | null): string {
  return `${p && p.key ? p.key : ''}|${p && p.code ? p.code : ''}`;
}

export function plannerProgress(state?: Partial<PlannerOnboardingState> | null) {
  const done = (state && state.done) || {};
  const total = START_HERE_STEPS.length;
  const doneCount = START_HERE_STEPS.filter(s => !!done[s.id]).length;
  const nextStep = START_HERE_STEPS.find(s => !done[s.id]) || null;
  const pct = total ? Math.round((doneCount / total) * 100) : 0;
  return { doneCount, total, pct, nextStep, complete: doneCount === total };
}

export function shouldShowWelcome(state: PlannerOnboardingState): boolean {
  return !state.welcomeDismissed && !state.role;
}

export function getRoleMeta(roleId?: string | null) {
  return PLANNER_ROLES.find(r => r.id === roleId) || PLANNER_ROLES[0];
}

export function roleText(role?: { id?: string } | null) {
  const id = (role && role.id) || 'new';
  return {
    label: tr(`ws.ph.onb_role_${id}_label`),
    short: tr(`ws.ph.onb_role_${id}_short`),
    badge: tr(`ws.ph.onb_role_${id}_badge`),
    tip: tr(`ws.ph.onb_role_${id}_tip`),
  };
}

export function stepText(step?: { id?: string } | null) {
  const id = step && step.id;
  return {
    label: tr(`ws.ph.onb_step_${id}_label`),
    detail: tr(`ws.ph.onb_step_${id}_detail`),
    actionLabel: tr(`ws.ph.onb_step_${id}_action`),
  };
}

export function startGuidedTour(tourId: string | null, stepIndex = 0): void {
  emit(PLANNER_TOUR_EVENT, { action: 'start', tourId, stepIndex });
}
