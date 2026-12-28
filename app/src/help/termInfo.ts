export interface TermInfoEntry {
  title: string;
  meaning: string;
  glossary: string;
  guideId: string;
}

export interface ResolveTermInfoInput {
  term?: string;
  title?: string;
  meaning?: string;
  glossary?: string;
  guideId?: string;
}

export const TERM_INFO: Record<string, TermInfoEntry> = {
  'total float': {
    title: 'Total Float (TF)',
    meaning: 'Working days an activity can slip before it delays the project finish date. Activities with 0d float are on the critical path.',
    glossary: 'Total Float',
    guideId: 'schedule-f9-critical-path',
  },
  'free float': {
    title: 'Free Float (FF)',
    meaning: 'Working days an activity can slip without delaying the early start of any immediate successor.',
    glossary: 'Free Float',
    guideId: 'schedule-f9-critical-path',
  },
  'critical path drag': {
    title: 'Critical Path Drag',
    meaning: 'Working days a critical activity adds to the project duration. Shortening it by this amount pulls the finish earlier.',
    glossary: 'Critical Path Drag',
    guideId: 'schedule-f9-critical-path',
  },
  superfloat: {
    title: 'Superfloat',
    meaning: 'Float calculated with resource limits applied, showing how much an activity can move without breaking crew capacity.',
    glossary: 'Superfloat',
    guideId: 'resources-and-levelling',
  },
  'trace logic': {
    title: 'Driving Logic / Why?',
    meaning: 'Shows which predecessor, calendar, constraint, or resource limit is driving an activity’s start and finish dates.',
    glossary: 'Trace Logic',
    guideId: 'schedule-f9-critical-path',
  },
  'resource levelling': {
    title: 'Resource Over-allocation & Levelling',
    meaning: 'Highlights when assigned crew or equipment demand exceeds available capacity, and shifts work to resolve peaks.',
    glossary: 'Resource levelling',
    guideId: 'resources-and-levelling',
  },
  'resource assignments': {
    title: 'Peak Resource Load',
    meaning: 'Highest crew or equipment demand required on any working day across the activity or period.',
    glossary: 'Resource assignments',
    guideId: 'resources-and-levelling',
  },
  'resource dictionary': {
    title: 'Resource Capacity',
    meaning: 'Maximum available crew or equipment units per working day defined in the resource dictionary.',
    glossary: 'Resource dictionary',
    guideId: 'resources-and-levelling',
  },
  cpm: {
    title: 'Schedule Stages (Baseline · CPM · Levelled)',
    meaning: 'Baseline is your saved target; CPM calculates critical path dates (ignoring crew limits); Levelled shifts activities to fit crew capacity.',
    glossary: 'Critical Path',
    guideId: 'schedule-f9-critical-path',
  },
  baseline: {
    title: 'Baseline Schedule',
    meaning: 'A frozen target copy of your plan used to measure finish slip, variance, and earned progress over time.',
    glossary: 'Baseline',
    guideId: 'baselines-and-compare',
  },
  leveling: {
    title: 'Resource Levelling',
    meaning: 'Adjusts activity dates so daily resource demand stays within crew and equipment limits.',
    glossary: 'Leveling',
    guideId: 'resources-and-levelling',
  },
  optimized: {
    title: 'Resource-Optimised Schedule',
    meaning: 'Searches alternative priority orders to find the shortest feasible finish within your resource limits.',
    glossary: 'Leveling',
    guideId: 'resources-and-levelling',
  },
  'auto-recalc': {
    title: 'Auto-Recalculate (F9)',
    meaning: 'When on, Solvarium recalculates dates and float automatically after every edit. Turn off to batch edits and press F9 manually.',
    glossary: 'Schedule (F9)',
    guideId: 'schedule-f9-critical-path',
  },
  incremental: {
    title: 'Incremental CPM',
    meaning: 'Recalculates only the activities affected by your last edit so large schedules stay fast. Press F9 anytime for a full pass.',
    glossary: 'Schedule (F9)',
    guideId: 'schedule-f9-critical-path',
  },
  dcma: {
    title: 'SolvaHealth (DCMA 14-Point Check)',
    meaning: 'Scores schedule quality across 14 industry checks (missing logic, high float, lags, constraints, invalid dates) before submission.',
    glossary: 'DCMA',
    guideId: 'health-check-and-reports',
  },
  percent_complete: {
    title: 'Percent Complete Type',
    meaning: 'Duration % drives remaining duration; Physical % lets you enter site progress independently; Units % tracks work hours or crew units.',
    glossary: 'Percent Complete',
    guideId: 'weekly-progress-lookahead',
  },
  p6_date_check: {
    title: 'P6 Date Check (Parity)',
    meaning: 'Compares Solvarium’s calculated early/late dates and float against Classic Layout dates stored in an imported XER/XML file.',
    glossary: 'Classic Layout',
    guideId: 'import-p6-msp-spider',
  },
  'working days': {
    title: 'Working Days (d)',
    meaning: 'Durations and float are counted in working days on the activity’s calendar (excluding weekends and holidays).',
    glossary: 'Working Days',
    guideId: 'calendars-and-working-time',
  },
};

export function resolveTermInfo({
  term = '',
  title = '',
  meaning = '',
  glossary = '',
  guideId = '',
}: ResolveTermInfoInput = {}): TermInfoEntry {
  const key = String(term || glossary || title || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const hit =
    TERM_INFO[key] ||
    TERM_INFO[key.replace(/\s+/g, '_')] ||
    Object.entries(TERM_INFO).find(([k]) => Boolean(key && (key.includes(k) || k.includes(key))))?.[1] ||
    null;
  return {
    title: title || (hit && hit.title) || term || 'Planner term',
    meaning:
      meaning ||
      (hit && hit.meaning) ||
      'Open the Glossary for the P6, MS Project, and Spider equivalent, or read the step-by-step Guide.',
    glossary: glossary || (hit && hit.glossary) || term || title || '',
    guideId: guideId || (hit && hit.guideId) || 'getting-started',
  };
}
