export type StageRunStatus =
  | 'pending'
  | 'running'
  | 'done'
  | 'gate'
  | 'rework'
  | 'rejected'
  | 'failed';

export type WorkflowRunStatus =
  | 'running'
  | 'waiting_human'
  | 'completed'
  | 'rejected'
  | 'failed';

export type GateAction = 'approve' | 'reject' | 'rework';

export interface WorkflowGroup {
  id: string;
  label: string;
  nestedLabel: string;
  worker: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WorkflowStage {
  id: string;
  label: string;
  parent?: string;
  type?: 'terminal' | string;
  icon: string;
  worker: string;
  x: number;
  y: number;
  w: number;
  desc: string;
  prompt: string;
  humanGate: boolean;
  inputs: string;
  outputs: string;
  tool: string;
  openTarget?: string;
  legacyId?: string;
  chatPlaybook?: string;
  cadence?: string;
  mode?: string;
}

export interface WorkflowTransition {
  id: string;
  from: string;
  to: string;
  rule: string;
  rework?: boolean;
  skip?: boolean;
}

export interface WorkflowBlueprint {
  id: string;
  label: string;
  version: string;
  groups: WorkflowGroup[];
  stages: WorkflowStage[];
  transitions: WorkflowTransition[];
}

export interface StageOverride {
  worker?: string;
  prompt?: string;
  humanGate?: boolean;
}

export type BlueprintOverrides = Record<string, Record<string, StageOverride>>;

export type StageMetricValue = string | number | boolean | null;
export type StageMetrics = Record<string, StageMetricValue>;

export interface TimelineStep {
  id: string;
  stage: string;
  stageLabel: string;
  worker: string;
  prompt: string;
  engine: string;
  status: StageRunStatus;
  startedAtMs: number;
  elapsedMs: number;
  dur: string;
  out: string;
  metrics?: StageMetrics;
  sources?: string[];
  error?: string;
  decision?: GateAction;
  note?: string;
  reworkTarget?: string;
  attempt: number;
}

export interface WorkflowArtifact {
  name: string;
  kind: string;
  stage: string;
  detail?: string;
}

export interface WorkflowRunRecord {
  id: string;
  title: string;
  bpId: string;
  status: WorkflowRunStatus;
  currentStage: string;
  startedAt: string;
  startedAtMs: number;
  elapsedMs: number;
  duration: string;
  reworkCount: number;
  artifacts: WorkflowArtifact[];
  timeline: TimelineStep[];
  lastNote?: string;
  error?: string;
}

export interface GateDecisionInput {
  action: GateAction;
  targetStageId?: string;
  note?: string;
}

export interface ReworkOption {
  stageId: string;
  stageLabel: string;
  rule: string;
  fromTransition: boolean;
}

export interface WorkflowStoreState {
  version: number;
  overrides: BlueprintOverrides;
  runs: WorkflowRunRecord[];
  updatedAt: string;
}

export type SyncStatus = 'local' | 'synced' | 'saving' | 'offline';
