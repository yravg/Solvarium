import { collabClient, orgRequest, workflowId } from '../../workspace/logic/collab.ts';
import { auditOrg } from '../../projects/auditLog.ts';
import { bestEffort } from '../../util/safe.js';
import type {
  BlueprintOverrides,
  StageOverride,
  SyncStatus,
  TimelineStep,
  WorkflowArtifact,
  WorkflowRunRecord,
  WorkflowStoreState,
} from './workflowTypes.ts';

const STORAGE_PREFIX = 'solv.warpWorkflows.v2:';
const LEGACY_SESSION_PREFIX = 'solv.warpWorkflows.v1:';
const MAX_RUNS = 20;
const MAX_TIMELINE_STEPS = 60;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface WorkflowPersistOptions {
  scope: string;
  org?: string | number | null;
  local?: StorageLike | null;
  session?: StorageLike | null;
  fetchImpl?: typeof globalThis.fetch;
}

export function emptyWorkflowStore(): WorkflowStoreState {
  return {
    version: 1,
    overrides: {},
    runs: [],
    updatedAt: '',
  };
}

export function workflowRecordId(scope: string): string {
  const clean = workflowId(scope || 'default');
  return 'warp.' + clean.slice(0, 50);
}

export function workflowStorageKey(scope: string): string {
  return STORAGE_PREFIX + (scope || 'default');
}

function sanitizeOverrides(raw: unknown): BlueprintOverrides {
  if (!raw || typeof raw !== 'object') return {};
  const out: BlueprintOverrides = {};
  for (const [bpKey, stageMap] of Object.entries(raw as Record<string, unknown>)) {
    if (!stageMap || typeof stageMap !== 'object') continue;
    const cleanStages: Record<string, StageOverride> = {};
    for (const [stageId, patch] of Object.entries(stageMap as Record<string, unknown>)) {
      if (!patch || typeof patch !== 'object') continue;
      const p = patch as Record<string, unknown>;
      const next: StageOverride = {};
      if (typeof p.worker === 'string' && p.worker.trim()) next.worker = p.worker;
      if (typeof p.prompt === 'string') next.prompt = p.prompt;
      if (typeof p.humanGate === 'boolean') next.humanGate = p.humanGate;
      if (Object.keys(next).length) cleanStages[stageId] = next;
    }
    if (Object.keys(cleanStages).length) out[bpKey] = cleanStages;
  }
  return out;
}

function sanitizeStep(raw: unknown, idx: number): TimelineStep | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  const stage = typeof s.stage === 'string' ? s.stage : '';
  if (!stage) return null;
  const rawStatus = typeof s.status === 'string' ? s.status : 'done';
  const status = rawStatus === 'running' ? 'failed' : (rawStatus as TimelineStep['status']);
  const out = typeof s.out === 'string'
    ? (rawStatus === 'running' ? 'Interrupted before completion — retry stage to continue.' : s.out)
    : '';
  const step: TimelineStep = {
    id: typeof s.id === 'string' && s.id ? s.id : `${stage}-${idx}`,
    stage,
    stageLabel: typeof s.stageLabel === 'string' && s.stageLabel ? s.stageLabel : stage,
    worker: typeof s.worker === 'string' ? s.worker : '',
    prompt: typeof s.prompt === 'string' ? s.prompt : '',
    engine: typeof s.engine === 'string' ? s.engine : 'local',
    status,
    startedAtMs: typeof s.startedAtMs === 'number' && Number.isFinite(s.startedAtMs) ? s.startedAtMs : 0,
    elapsedMs: typeof s.elapsedMs === 'number' && Number.isFinite(s.elapsedMs) ? s.elapsedMs : 0,
    dur: rawStatus === 'running' ? 'Interrupted' : (typeof s.dur === 'string' ? s.dur : '0ms'),
    out,
    attempt: typeof s.attempt === 'number' && s.attempt >= 1 ? Math.floor(s.attempt) : 1,
  };
  if (s.metrics && typeof s.metrics === 'object' && !Array.isArray(s.metrics)) {
    const cleanMetrics: Record<string, string | number | boolean | null> = {};
    for (const [k, v] of Object.entries(s.metrics as Record<string, unknown>)) {
      if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        cleanMetrics[k] = v;
      }
    }
    if (Object.keys(cleanMetrics).length) step.metrics = cleanMetrics;
  }
  if (Array.isArray(s.sources)) {
    step.sources = s.sources.filter((x): x is string => typeof x === 'string').slice(0, 20);
  }
  if (typeof s.error === 'string' && s.error) step.error = s.error;
  else if (rawStatus === 'running') step.error = 'Interrupted by page reload';
  if (s.decision === 'approve' || s.decision === 'reject' || s.decision === 'rework') step.decision = s.decision;
  if (typeof s.note === 'string' && s.note) step.note = s.note;
  if (typeof s.reworkTarget === 'string' && s.reworkTarget) step.reworkTarget = s.reworkTarget;
  return step;
}

function sanitizeArtifact(raw: unknown): WorkflowArtifact | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  if (typeof a.name !== 'string' || !a.name) return null;
  const art: WorkflowArtifact = {
    name: a.name,
    kind: typeof a.kind === 'string' ? a.kind : 'Output',
    stage: typeof a.stage === 'string' ? a.stage : '',
  };
  if (typeof a.detail === 'string' && a.detail) art.detail = a.detail;
  return art;
}

function sanitizeRun(raw: unknown): WorkflowRunRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id || typeof r.bpId !== 'string' || !r.bpId) return null;
  const rawStatus = typeof r.status === 'string' ? r.status : 'completed';
  const status: WorkflowRunRecord['status'] =
    rawStatus === 'running'
      ? 'failed'
      : rawStatus === 'waiting_human' || rawStatus === 'completed' || rawStatus === 'rejected' || rawStatus === 'failed'
        ? rawStatus
        : 'completed';
  const timeline = Array.isArray(r.timeline)
    ? r.timeline.slice(-MAX_TIMELINE_STEPS).map((s, i) => sanitizeStep(s, i)).filter((x): x is TimelineStep => x !== null)
    : [];
  const artifacts = Array.isArray(r.artifacts)
    ? r.artifacts.map(sanitizeArtifact).filter((x): x is WorkflowArtifact => x !== null).slice(-30)
    : [];
  const rec: WorkflowRunRecord = {
    id: r.id,
    title: typeof r.title === 'string' ? r.title : r.id,
    bpId: r.bpId,
    status,
    currentStage: typeof r.currentStage === 'string' ? r.currentStage : 'start',
    startedAt: typeof r.startedAt === 'string' ? r.startedAt : '',
    startedAtMs: typeof r.startedAtMs === 'number' && Number.isFinite(r.startedAtMs) ? r.startedAtMs : 0,
    elapsedMs: typeof r.elapsedMs === 'number' && Number.isFinite(r.elapsedMs) ? r.elapsedMs : 0,
    duration: typeof r.duration === 'string' ? r.duration : '0ms',
    reworkCount: typeof r.reworkCount === 'number' && r.reworkCount >= 0 ? Math.floor(r.reworkCount) : 0,
    artifacts,
    timeline,
  };
  if (typeof r.lastNote === 'string' && r.lastNote) rec.lastNote = r.lastNote;
  if (typeof r.error === 'string' && r.error) rec.error = r.error;
  else if (rawStatus === 'running') rec.error = 'Interrupted by page reload — retry stage to continue.';
  return rec;
}

export function sanitizeWorkflowStore(raw: unknown): WorkflowStoreState {
  if (!raw || typeof raw !== 'object') return emptyWorkflowStore();
  const obj = raw as Record<string, unknown>;
  const runs = Array.isArray(obj.runs)
    ? obj.runs.map(sanitizeRun).filter((x): x is WorkflowRunRecord => x !== null).slice(0, MAX_RUNS)
    : [];
  return {
    version: 1,
    overrides: sanitizeOverrides(obj.overrides),
    runs,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : '',
  };
}

export function mergeWorkflowStores(local: WorkflowStoreState, remote: WorkflowStoreState): WorkflowStoreState {
  const remoteNewer = Boolean(remote.updatedAt && (!local.updatedAt || remote.updatedAt >= local.updatedAt));
  const firstOv = remoteNewer ? local.overrides : remote.overrides;
  const secondOv = remoteNewer ? remote.overrides : local.overrides;
  const mergedOv: BlueprintOverrides = {};
  const bpIds = new Set([...Object.keys(firstOv), ...Object.keys(secondOv)]);
  for (const bpId of bpIds) {
    const a = firstOv[bpId] || {};
    const b = secondOv[bpId] || {};
    const stageIds = new Set([...Object.keys(a), ...Object.keys(b)]);
    const stages: Record<string, StageOverride> = {};
    for (const sid of stageIds) {
      stages[sid] = { ...(a[sid] || {}), ...(b[sid] || {}) };
    }
    if (Object.keys(stages).length) mergedOv[bpId] = stages;
  }

  const runMap = new Map<string, WorkflowRunRecord>();
  const primaryRuns = remoteNewer ? remote.runs : local.runs;
  const secondaryRuns = remoteNewer ? local.runs : remote.runs;
  for (const r of primaryRuns) runMap.set(r.id, r);
  for (const r of secondaryRuns) {
    const existing = runMap.get(r.id);
    if (!existing || r.timeline.length > existing.timeline.length) runMap.set(r.id, r);
  }
  const mergedRuns = [...runMap.values()]
    .sort((a, b) => (b.startedAtMs || 0) - (a.startedAtMs || 0))
    .slice(0, MAX_RUNS);

  return {
    version: 1,
    overrides: mergedOv,
    runs: mergedRuns,
    updatedAt: remoteNewer ? (remote.updatedAt || local.updatedAt) : (local.updatedAt || remote.updatedAt),
  };
}

function getLocalStorage(custom?: StorageLike | null): StorageLike | null {
  if (custom !== undefined) return custom;
  try {
    return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
  } catch (err) {
    bestEffort('workflow localStorage access')(err);
    return null;
  }
}

function getSessionStorage(custom?: StorageLike | null): StorageLike | null {
  if (custom !== undefined) return custom;
  try {
    return typeof globalThis.sessionStorage !== 'undefined' ? globalThis.sessionStorage : null;
  } catch (err) {
    bestEffort('workflow sessionStorage access')(err);
    return null;
  }
}

export function resolveActiveOrg(app?: Record<string, unknown> | null): string | number | null {
  const fromAudit = auditOrg();
  if (fromAudit != null && fromAudit !== '') return fromAudit;
  const st = app && typeof app === 'object' ? (app.state as Record<string, unknown> | undefined) : undefined;
  const acc = st && typeof st.account === 'object' ? (st.account as Record<string, unknown> | null) : null;
  if (acc && acc.org != null && acc.org !== '') return acc.org as string | number;
  const storage = app && typeof app.storage === 'object' ? (app.storage as Record<string, unknown> | null) : null;
  if (storage && storage.org != null && storage.org !== '') return storage.org as string | number;
  return null;
}

export function loadLocalWorkflowStore(
  scope: string,
  local?: StorageLike | null,
  session?: StorageLike | null,
): WorkflowStoreState {
  const ls = getLocalStorage(local);
  const key = workflowStorageKey(scope);
  if (ls) {
    try {
      const raw = ls.getItem(key);
      if (raw) return sanitizeWorkflowStore(JSON.parse(raw));
    } catch (err) {
      bestEffort('workflow localStorage read')(err);
    }
  }
  const ss = getSessionStorage(session);
  if (ss) {
    try {
      const legacy = ss.getItem(LEGACY_SESSION_PREFIX + (scope || 'default'));
      if (legacy) {
        const parsed = sanitizeWorkflowStore(JSON.parse(legacy));
        if (ls) {
          try {
            ls.setItem(key, JSON.stringify(parsed));
          } catch (err) {
            bestEffort('workflow localStorage migrate')(err);
          }
        }
        return parsed;
      }
    } catch (err) {
      bestEffort('workflow sessionStorage read')(err);
    }
  }
  return emptyWorkflowStore();
}

export function saveLocalWorkflowStore(
  scope: string,
  state: WorkflowStoreState,
  local?: StorageLike | null,
): WorkflowStoreState {
  const stamped: WorkflowStoreState = {
    ...sanitizeWorkflowStore(state),
    updatedAt: state.updatedAt || new Date().toISOString(),
  };
  const ls = getLocalStorage(local);
  if (ls) {
    try {
      ls.setItem(workflowStorageKey(scope), JSON.stringify(stamped));
    } catch (err) {
      bestEffort('workflow localStorage save')(err);
    }
  }
  return stamped;
}

export async function loadWorkflowStore(
  opts: WorkflowPersistOptions,
): Promise<{ state: WorkflowStoreState; sync: SyncStatus }> {
  const localState = loadLocalWorkflowStore(opts.scope, opts.local, opts.session);
  if (opts.org == null || opts.org === '') {
    return { state: localState, sync: 'local' };
  }
  try {
    const client = collabClient(orgRequest(opts.fetchImpl), opts.org);
    const recId = workflowRecordId(opts.scope);
    const res = await client.loadWorkflow(recId);
    if (!res.ok) {
      return { state: localState, sync: 'offline' };
    }
    if (!res.data) {
      return { state: localState, sync: 'synced' };
    }
    const rawData = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
    const remoteState = sanitizeWorkflowStore({
      ...(rawData && typeof rawData === 'object' ? rawData : {}),
      updatedAt: (rawData && typeof rawData === 'object' && typeof (rawData as Record<string, unknown>).updatedAt === 'string'
        ? (rawData as Record<string, unknown>).updatedAt
        : res.updatedAt) || '',
    });
    const merged = mergeWorkflowStores(localState, remoteState);
    saveLocalWorkflowStore(opts.scope, merged, opts.local);
    return { state: merged, sync: 'synced' };
  } catch (err) {
    bestEffort('workflow org record load')(err);
    return { state: localState, sync: 'offline' };
  }
}

export async function persistWorkflowStore(
  state: WorkflowStoreState,
  opts: WorkflowPersistOptions,
): Promise<{ state: WorkflowStoreState; sync: SyncStatus; updatedAt?: string }> {
  const stamped = saveLocalWorkflowStore(
    opts.scope,
    { ...state, updatedAt: new Date().toISOString() },
    opts.local,
  );
  if (opts.org == null || opts.org === '') {
    return { state: stamped, sync: 'local' };
  }
  try {
    const client = collabClient(orgRequest(opts.fetchImpl), opts.org);
    const recId = workflowRecordId(opts.scope);
    const res = await client.saveWorkflow(recId, stamped);
    if (!res.ok) {
      return { state: stamped, sync: 'offline' };
    }
    const updatedAt = typeof res.updatedAt === 'string' ? res.updatedAt : stamped.updatedAt;
    const finalState = updatedAt ? { ...stamped, updatedAt } : stamped;
    saveLocalWorkflowStore(opts.scope, finalState, opts.local);
    return { state: finalState, sync: 'synced', updatedAt };
  } catch (err) {
    bestEffort('workflow org record save')(err);
    return { state: stamped, sync: 'offline' };
  }
}
