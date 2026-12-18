import { tr } from '../i18n/index.js';

export const PLANNER_ONBOARDING_KEY = 'solv.plannerOnboarding.v1';
export const PLANNER_ONBOARDING_EVENT = 'solvarium:planner-onboarding';
export const PLANNER_TOUR_EVENT = 'solvarium:planner-tour';

export const PLANNER_ROLES = [
  {
    id: 'new',
    label: 'New to scheduling',
    short: 'New planner',
    badge: 'Plain English',
    tip: 'Starts with the clean-room MeuPredio training schedule and plain-English terms.',
    recommendedTour: 'home',
  },
  {
    id: 'p6',
    label: 'Primavera P6 user',
    short: 'Primavera P6',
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
    label: 'Spider Project user',
    short: 'Spider Project',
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
    detail: 'Bring in an existing Primavera P6 (.xer/.xml), MS Project (.xml), or Excel schedule.',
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

const VALID_ROLES = new Set(PLANNER_ROLES.map(r => r.id));
const VALID_STEPS = new Set(START_HERE_STEPS.map(s => s.id));

const defaultStore = () => {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
};

const emit = (name, detail) => {
  if (typeof window !== 'undefined' && window.dispatchEvent) {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  }
};

export function blankPlannerOnboarding() {
  return {
    role: null,
    welcomeDismissed: false,
    checklistOpen: true,
    checklistMinimized: false,
    done: {},
    toursDone: {},
    updatedAt: null,
  };
}

export function readPlannerOnboarding(st = defaultStore()) {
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
      done: parsed.done && typeof parsed.done === 'object' ? { ...parsed.done } : {},
      toursDone: parsed.toursDone && typeof parsed.toursDone === 'object' ? { ...parsed.toursDone } : {},
    };
  } catch {
    return base;
  }
}

function writePlannerOnboarding(next, st = defaultStore()) {
  const payload = { ...next, updatedAt: new Date().toISOString() };
  try {
    if (st) st.setItem(PLANNER_ONBOARDING_KEY, JSON.stringify(payload));
  } catch {
    void 0;
  }
  emit(PLANNER_ONBOARDING_EVENT, payload);
  return payload;
}

export function setPlannerRole(role, { st = defaultStore() } = {}) {
  if (!VALID_ROLES.has(role)) return readPlannerOnboarding(st);
  const cur = readPlannerOnboarding(st);
  return writePlannerOnboarding({
    ...cur,
    role,
    welcomeDismissed: true,
    checklistOpen: true,
    checklistMinimized: false,
  }, st);
}

export function tickPlannerStep(stepId, { st = defaultStore(), now = Date.now() } = {}) {
  if (!VALID_STEPS.has(stepId)) return readPlannerOnboarding(st);
  const cur = readPlannerOnboarding(st);
  if (cur.done[stepId]) return cur;
  const done = { ...cur.done, [stepId]: new Date(now).toISOString() };
  return writePlannerOnboarding({ ...cur, done }, st);
}

export function togglePlannerStep(stepId, { st = defaultStore(), now = Date.now() } = {}) {
  if (!VALID_STEPS.has(stepId)) return readPlannerOnboarding(st);
  const cur = readPlannerOnboarding(st);
  const done = { ...cur.done };
  if (done[stepId]) delete done[stepId];
  else done[stepId] = new Date(now).toISOString();
  return writePlannerOnboarding({ ...cur, done }, st);
}

export function markTourDone(tourId, { st = defaultStore(), now = Date.now() } = {}) {
  if (!tourId) return readPlannerOnboarding(st);
  const cur = readPlannerOnboarding(st);
  const toursDone = { ...cur.toursDone, [tourId]: new Date(now).toISOString() };
  return writePlannerOnboarding({ ...cur, toursDone }, st);
}

export function dismissPlannerWelcome({ st = defaultStore() } = {}) {
  const cur = readPlannerOnboarding(st);
  return writePlannerOnboarding({ ...cur, welcomeDismissed: true }, st);
}

export function reopenPlannerWelcome({ st = defaultStore() } = {}) {
  const cur = readPlannerOnboarding(st);
  return writePlannerOnboarding({ ...cur, welcomeDismissed: false, checklistOpen: true, checklistMinimized: false }, st);
}

export function setChecklistOpen(open, { st = defaultStore() } = {}) {
  const cur = readPlannerOnboarding(st);
  return writePlannerOnboarding({ ...cur, checklistOpen: !!open, checklistMinimized: !open }, st);
}

export function resetPlannerOnboarding({ st = defaultStore() } = {}) {
  return writePlannerOnboarding(blankPlannerOnboarding(), st);
}

export function plannerProgress(state) {
  const done = (state && state.done) || {};
  const total = START_HERE_STEPS.length;
  const doneCount = START_HERE_STEPS.filter(s => !!done[s.id]).length;
  const nextStep = START_HERE_STEPS.find(s => !done[s.id]) || null;
  const pct = total ? Math.round((doneCount / total) * 100) : 0;
  return { doneCount, total, pct, nextStep, complete: doneCount === total };
}

export function shouldShowWelcome(state) {
  return !state.welcomeDismissed && !state.role;
}

export function getRoleMeta(roleId) {
  return PLANNER_ROLES.find(r => r.id === roleId) || PLANNER_ROLES[0];
}

export function roleText(role) {
  const id = (role && role.id) || 'new';
  return {
    label: tr(`ws.ph.onb.role_${id}_label`),
    short: tr(`ws.ph.onb.role_${id}_short`),
    badge: tr(`ws.ph.onb.role_${id}_badge`),
    tip: tr(`ws.ph.onb.role_${id}_tip`),
  };
}

export function stepText(step) {
  const id = step && step.id;
  return {
    label: tr(`ws.ph.onb.step_${id}_label`),
    detail: tr(`ws.ph.onb.step_${id}_detail`),
    actionLabel: tr(`ws.ph.onb.step_${id}_action`),
  };
}

export function startGuidedTour(tourId, stepIndex = 0) {
  emit(PLANNER_TOUR_EVENT, { action: 'start', tourId, stepIndex });
}

export function closeGuidedTour() {
  emit(PLANNER_TOUR_EVENT, { action: 'close' });
}
