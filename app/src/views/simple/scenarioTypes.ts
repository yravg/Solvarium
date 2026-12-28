export type ScenarioSource = 'f80' | 'simple_recovery' | 'simple_tia' | 'demo_scenarios' | 'canvas' | 'whatif_lab' | 'agent' | 'user';

export interface ActivityPred {
  id: string;
  type?: string;
  lag?: number;
  soft?: boolean;
}

export interface ScheduleActivity {
  id: string;
  name?: string;
  wbs?: string;
  dur?: number;
  origDur?: number;
  remDur?: number;
  cal?: string;
  pct?: number;
  pctComplete?: number;
  milestone?: boolean;
  preds?: ActivityPred[];
  req?: Record<string, number>;
  cost?: number;
  fixedCost?: number;
  budgetCost?: number;
  blStart?: number;
  blFinish?: number;
  blDur?: number;
  es?: number;
  ef?: number;
  crash?: Record<string, unknown> | null;
  codes?: string[];
  [key: string]: unknown;
}

export interface ScheduleResource {
  id: string;
  name?: string;
  cap?: number;
  rate?: number;
  color?: string;
  [key: string]: unknown;
}

export interface ScheduleProject {
  key?: string;
  name?: string;
  code?: string;
  unit?: string;
  horizon?: number;
  defaultCal?: string;
  startDate?: string;
  dataDate?: number;
  currency?: string;
  penaltyPerDay?: number;
  dayCost?: number;
  calendars?: Record<string, Record<string, unknown>>;
  resources?: ScheduleResource[];
  activities: ScheduleActivity[];
  ext?: Record<string, unknown>;
  spiderSource?: unknown;
  [key: string]: unknown;
}

export interface CpmResult {
  ok?: boolean;
  makespan: number;
  makespanWd?: number;
  S: Record<string, number>;
  F: Record<string, number>;
  TF?: Record<string, number>;
  FF?: Record<string, number>;
  critical?: Set<string> | string[];
  usage?: Record<string, number[]>;
  order?: string[];
  overloads?: unknown[];
  error?: string;
}

export interface ScenarioValueEval {
  expectedV?: number;
  value?: number;
  finishWd?: number;
  pTarget?: number;
  bufferPct?: number;
}

export interface ScenarioEntry {
  id: string;
  name: string;
  parent?: string | null;
  creator?: 'user' | 'agent' | string;
  source?: ScenarioSource;
  dataDate?: string | null;
  createdAt: number;
  updatedAt?: number;
  day0?: number;
  pinned?: boolean;
  note?: string;
  prompt?: string;
  simop?: string;
  variantOf?: string | null;
  variant?: string | null;
  project: ScheduleProject;
  base?: ScheduleActivity[] | null;
  order?: string[];
  orderRule?: string;
  changeBaseline?: unknown;
  wasLeveled?: boolean;
  res?: CpmResult | null;
  valueEval?: ScenarioValueEval | null;
  caveats?: string[];
  evaluation?: unknown[];
}

export interface CanvasExtraItem {
  id: string;
  x: number;
  y: number;
  title?: string;
  body: string;
}

export interface CanvasView {
  x: number;
  y: number;
  z: number;
}

export interface CanvasBoardState {
  positions: Record<string, { x: number; y: number }>;
  extra: CanvasExtraItem[];
  view: CanvasView | null;
  branches?: Record<string, unknown[]>;
  updatedAt?: number;
}

export interface PersistedWhatIfCase {
  name: string;
  edits: unknown[];
  spare?: Record<string, unknown>;
  reviewed?: boolean;
  savedAt?: number;
}

export interface WhatIfLabPersistedState {
  cases: PersistedWhatIfCase[];
  edits: unknown[];
  target: string;
  deadline: string;
  spare?: Record<string, unknown>;
  updatedAt?: number;
}

export interface ScenarioDiffItem {
  key: string;
  id: string;
  name: string;
  kind: 'added' | 'changed' | 'removed';
  field: string;
  before: unknown;
  after: unknown;
}

export interface ScenarioDiffGroup {
  id: string;
  name: string;
  items: ScenarioDiffItem[];
  startBefore?: number | null;
  finishBefore?: number | null;
  startAfter?: number | null;
  finishAfter?: number | null;
  durBefore?: number | null;
  durAfter?: number | null;
  finishDelta?: number | null;
}

export interface ScenarioDiffSummary {
  items: ScenarioDiffItem[];
  groups: ScenarioDiffGroup[];
  finishBefore: number;
  finishAfter: number;
  finishDelta: number;
  finishBeforeISO: string;
  finishAfterISO: string;
  criticalAdded: string[];
  criticalRemoved: string[];
}

export type BaselineSlotChoice = 'BL1' | 'BL2';

export interface PromoteResult {
  ok: boolean;
  error?: string;
  appliedCount: number;
  finishBeforeISO: string;
  finishAfterISO: string;
  deltaDays: number;
}

export interface LockBaselineResult {
  ok: boolean;
  error?: string;
  slot: BaselineSlotChoice;
  baselineId?: string;
  baselineName?: string;
}

export interface ScenarioKpiColumn {
  id: string;
  name: string;
  isReference: boolean;
  colorIndex: number;
  source: string;
  finishDay: number;
  finishISO: string;
  makespan: number;
  finishDelta: number;
  criticalCount: number;
  cpAddedCount: number;
  cpRemovedCount: number;
  cpFlipCount: number;
  minFloat: number;
  avgFloat: number;
  resourcePeak: number;
  overloadDays: number;
  cost: number | null;
  costDelta: number | null;
  expectedV: number | null;
  deltaEV: number | null;
  pTarget: number | null;
  editCount: number;
}

export interface MilestoneComparisonRow {
  id: string;
  name: string;
  wbs: string;
  values: Array<{
    scenarioId: string;
    finishDay: number | null;
    finishISO: string;
    deltaDays: number | null;
  }>;
}

export interface OverlaidGanttBar {
  scenarioId: string;
  scenarioName: string;
  colorIndex: number;
  start: number;
  finish: number;
  dur: number;
  startISO: string;
  finishISO: string;
  isCritical: boolean;
  startDelta: number;
  finishDelta: number;
}

export interface OverlaidGanttRow {
  id: string;
  name: string;
  wbs: string;
  isMilestone: boolean;
  changed: boolean;
  maxFinishSpread: number;
  bars: OverlaidGanttBar[];
}

export interface SensitivityDriver {
  id: string;
  name: string;
  wbs: string;
  minFinish: number;
  maxFinish: number;
  spreadDays: number;
  durSpreadDays: number;
  refFinish: number;
  criticalAcross: number;
  totalScenarios: number;
  criticalFlip: boolean;
  sensitivityScore: number;
  barPct: number;
  drivingScenarioName: string;
}

export interface MultiScenarioMatrixModel {
  columns: ScenarioKpiColumn[];
  milestones: MilestoneComparisonRow[];
  ganttRows: OverlaidGanttRow[];
  tornadoDrivers: SensitivityDriver[];
  minDay: number;
  maxDay: number;
  ticks: Array<{ day: number; iso: string; pct: number }>;
  startISO: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface ProjApiLike {
  loadRecords?(cid: number | string, kind: string): Array<Record<string, unknown>>;
  saveRecord?(cid: number | string, kind: string, rec: Record<string, unknown>, opts?: { carry?: boolean }): Record<string, unknown>;
  deleteRecord?(cid: number | string, kind: string, id: number | string): boolean;
}

export interface AppLike {
  project?: ScheduleProject | null;
  baseline?: CpmResult | null;
  leveled?: CpmResult | null;
  scenarios?: ScenarioEntry[];
  activeScenarioId?: string | null;
  _scenarioBase?: unknown;
  changeBaseline?: unknown;
  order?: string[];
  orderRule?: string;
  state?: {
    startDate?: string;
    datasetKey?: string;
    customName?: string;
    scenRev?: number;
    [key: string]: unknown;
  };
  _custom?: {
    proj?: { id?: number | string; cutoffId?: number | string; code?: string; label?: string };
    name?: string;
    [key: string]: unknown;
  } | null;
  projApi?: ProjApiLike | null;
  E?: {
    solveCPM?: (p: ScheduleProject) => CpmResult;
    computeCosts?: (p: ScheduleProject, r: CpmResult) => { total: number };
    makeCalendar?: (...args: unknown[]) => Record<string, unknown>;
    [key: string]: unknown;
  };
  schedule?: () => {
    cpm: (p: ScheduleProject) => CpmResult;
    costs?: (p: ScheduleProject, r: CpmResult) => { total: number };
  };
  scenarioKey?: () => string;
  agentProjectTag?: () => { project: string; version: string };
  saveScenarios?: () => void;
  loadScenarios?: () => ScenarioEntry[];
  cloneProject?: (p: ScheduleProject) => ScheduleProject;
  restoreScenario?: (id: string) => void;
  restoreBase?: () => boolean;
  wsCommit?: (p: ScheduleProject, label: string) => { ok?: boolean; error?: string } | CpmResult;
  snapUndo?: (label: string) => void;
  setState?: (updater: unknown) => void;
  forceUpdate?: () => void;
  toast?: (msg: string) => void;
  span?: (r: CpmResult) => number;
  unit?: () => string;
  projActive?: () => { project?: { id?: number | string; name?: string }; cutoff?: { id?: number | string; label?: string } } | null;
}
