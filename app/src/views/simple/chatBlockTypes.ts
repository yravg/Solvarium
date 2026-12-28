export type ContextPillKind =
  | 'activity'
  | 'wbs'
  | 'resource'
  | 'code'
  | 'specialist'
  | 'scenario'
  | 'run';

export interface ParsedContextPill {
  kind: ContextPillKind;
  token: string;
  id: string;
  label: string;
}

export interface RichAtCandidate {
  id: string;
  name: string;
  domain: string;
  kind: 'team' | 'app' | 'scenario' | 'run';
  pillKind: 'specialist' | 'scenario' | 'run';
  inApp: boolean;
  badge: string;
  token: string;
}

export interface RichMentionEntity {
  key: string;
  kind: 'activity' | 'wbs' | 'resource' | 'code';
  insert: string;
  label: string;
  title?: string;
  detail?: string;
}

export interface RichMentionGroups {
  activity: RichMentionEntity[];
  wbs: RichMentionEntity[];
  resource: RichMentionEntity[];
  code: RichMentionEntity[];
}

export type StepTraceState = 'pending' | 'running' | 'done' | 'failed';

export interface ChatStepTrace {
  id: string;
  label: string;
  detail?: string;
  state: StepTraceState;
  startedAt: number;
  elapsedMs: number;
}

export interface ActivityDiffRow {
  actId: string;
  name: string;
  field: string;
  before: string;
  after: string;
  delta?: string;
  change: string;
  agentId?: string;
}

export interface ProposalMetrics {
  finishBefore: string;
  finishAfter: string;
  overBefore: number;
  overAfter: number;
  affected: number;
}

export interface ProposalValueMeta {
  deltaFinishWd?: number;
  deltaEV?: number;
  deltaV?: number;
  deltaPTarget?: number;
  deltaBufferPct?: number;
  topPDrag?: string;
  zone?: string;
  afterEV?: number;
  afterPTarget?: number;
  bufferPct?: number;
}

export interface ChatProposalData {
  id?: string;
  ok?: boolean;
  engine?: string;
  title: string;
  summary: string;
  metrics?: ProposalMetrics | null;
  valueMeta?: ProposalValueMeta | null;
  sources: string[];
  changes: Array<{ actId: string; name: string; change: string; fromPct?: number; toPct?: number }>;
  diffRows: ActivityDiffRow[];
  applyPlan?: Record<string, any> | null;
  forkSpec?: Record<string, any> | null;
}

export interface BlockRollbackSnapshot {
  capturedAt: number;
  startDate: string;
  order: string[];
  wasLeveled: boolean;
  project: Record<string, any>;
}

export type ParallelAgentStatus = 'running' | 'done' | 'failed';

export interface ParallelAgentRun {
  agentId: string;
  agentName: string;
  domain: string;
  status: ParallelAgentStatus;
  startedAt: number;
  elapsedMs: number;
  summary: string;
  sources: string[];
  diffRows: ActivityDiffRow[];
  proposal: ChatProposalData | null;
  included: boolean;
  error?: string;
}

export interface ParallelConflict {
  actId: string;
  field: string;
  agents: string[];
}

export type ChatBlockKind = 'turn' | 'playbook' | 'cadence' | 'parallel' | 'compare';
export type ChatBlockStatus = 'running' | 'done' | 'applied' | 'rolled_back' | 'failed';

export interface ChatBlockRerunSpec {
  mode: 'question' | 'playbook' | 'cadence' | 'parallel' | 'compare';
  prompt?: string;
  playbookId?: string;
  cadenceId?: string;
  specialistIds?: string[];
}

export interface ChatActionBlock {
  id: string;
  kind: ChatBlockKind;
  createdAt: number;
  updatedAt: number;
  elapsedMs: number;
  inputSummary: string;
  inputPills: ParsedContextPill[];
  title: string;
  summary: string;
  engine: string;
  status: ChatBlockStatus;
  collapsed: boolean;
  steps: ChatStepTrace[];
  sources: string[];
  proposal: ChatProposalData | null;
  parallelRuns?: ParallelAgentRun[];
  parallelConflicts?: ParallelConflict[];
  unifiedDiffRows?: ActivityDiffRow[];
  rollbackSnapshot: BlockRollbackSnapshot | null;
  rerunSpec: ChatBlockRerunSpec;
  appliedAt?: number;
  rolledBackAt?: number;
}

export interface PersistedChatThread {
  version: 1;
  projectScope: string;
  updatedAt: number;
  blocks: ChatActionBlock[];
}
