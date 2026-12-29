import { collabClient, orgRequest, workflowId } from '../../workspace/logic/collab.ts';
import { bestEffort } from '../../util/safe.js';
import {
  IMPORT_FORMATS,
  formatTriggerSummary,
  matchServerTriggerEvents,
} from './triggerTypes.ts';
import type {
  BlueprintTriggerKind,
  BlueprintTriggerRule,
  CadenceUnit,
  ImportFormatKind,
  ServerTriggerEvent,
  TriggerStoreState,
  WatchdogLogEntry,
  WatchdogMetricKind,
} from './triggerTypes.ts';
import type { StorageLike } from './workflowStore.ts';
import type { SyncStatus } from './workflowTypes.ts';

const STORAGE_PREFIX = 'solv.warpTriggers.v1:';
const RECORD_PREFIX = 'triggers.warp.';
const MAX_RULES = 40;
const MAX_LOGS = 30;
export const WATCHDOG_LOG_EVENT = 'solv:watchdog-log-updated';

export interface TriggerPersistOptions {
  scope: string;
  org?: string | number | null;
  local?: StorageLike | null;
  fetchImpl?: typeof globalThis.fetch;
}

export function emptyTriggerStore(): TriggerStoreState {
  return { version: 1, rules: [], logs: [], updatedAt: '' };
}

export function triggerStorageKey(scope: string): string {
  return STORAGE_PREFIX + (scope || 'default');
}

export function triggerRecordId(scope: string): string {
  return RECORD_PREFIX + workflowId(scope || 'default').slice(0, 46);
}

function getLocal(custom?: StorageLike | null): StorageLike | null {
  if (custom !== undefined) return custom;
  try {
    return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
  } catch (err) {
    bestEffort('trigger localStorage access')(err);
    return null;
  }
}

function sanitizeRule(raw: unknown): BlueprintTriggerRule | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const id = typeof o.id === 'string' && o.id.trim() ? o.id.trim() : '';
  const bpId = typeof o.bpId === 'string' && o.bpId.trim() ? o.bpId.trim() : '';
  if (!id || !bpId) return null;
  const k = o.kind;
  const kind: BlueprintTriggerKind =
    k === 'import' || k === 'schedule-update' || k === 'cadence' || k === 'watchdog'
      ? k
      : 'watchdog';
  const formats = Array.isArray(o.formats)
    ? o.formats.filter((f): f is ImportFormatKind => f === 'xer' || f === 'sprj' || f === 'slv')
    : undefined;
  const c = o.cadence;
  const cadence: CadenceUnit | undefined =
    c === 'hourly' || c === 'daily' || c === 'weekly' || c === 'monthly' ? c : undefined;
  const m = o.metric;
  const metric: WatchdogMetricKind | undefined =
    m === 'float_erosion_days' ||
    m === 'finish_slip_days' ||
    m === 'resource_overloads' ||
    m === 'dcma_score_below'
      ? m
      : undefined;
  const rule: BlueprintTriggerRule = {
    id,
    bpId,
    label: typeof o.label === 'string' && o.label.trim() ? o.label.trim() : '',
    kind,
    enabled: o.enabled !== false,
    formats: kind === 'import' ? (formats && formats.length ? formats : [...IMPORT_FORMATS]) : undefined,
    cadence: kind === 'cadence' ? (cadence || 'weekly') : undefined,
    dayOfWeek: kind === 'cadence' && typeof o.dayOfWeek === 'string' ? o.dayOfWeek : kind === 'cadence' ? 'Monday' : undefined,
    timeOfDay: kind === 'cadence' && typeof o.timeOfDay === 'string' ? o.timeOfDay : kind === 'cadence' ? '08:00' : undefined,
    metric: kind === 'watchdog' ? (metric || 'float_erosion_days') : undefined,
    threshold: kind === 'watchdog' && Number.isFinite(Number(o.threshold)) ? Number(o.threshold) : kind === 'watchdog' ? 3 : undefined,
    lastFiredAt: typeof o.lastFiredAt === 'string' && o.lastFiredAt ? o.lastFiredAt : undefined,
    lastRunId: typeof o.lastRunId === 'string' && o.lastRunId ? o.lastRunId : undefined,
    createdAt: typeof o.createdAt === 'string' ? o.createdAt : '',
  };
  if (!rule.label) rule.label = formatTriggerSummary(rule);
  return rule;
}

function sanitizeLog(raw: unknown): WatchdogLogEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id || typeof o.bpId !== 'string' || !o.bpId) return null;
  const k = o.triggerKind;
  const triggerKind: BlueprintTriggerKind =
    k === 'import' || k === 'schedule-update' || k === 'cadence' || k === 'watchdog'
      ? k
      : 'watchdog';
  const md = o.mode;
  const mode: WatchdogLogEntry['mode'] =
    md === 'test' || md === 'event' || md === 'cadence' || md === 'watchdog' ? md : 'test';
  return {
    id: o.id,
    triggerId: typeof o.triggerId === 'string' ? o.triggerId : '',
    triggerLabel: typeof o.triggerLabel === 'string' ? o.triggerLabel : '',
    triggerKind,
    bpId: o.bpId,
    bpLabel: typeof o.bpLabel === 'string' ? o.bpLabel : o.bpId,
    runId: typeof o.runId === 'string' ? o.runId : '',
    runStatus: typeof o.runStatus === 'string' ? o.runStatus : 'completed',
    mode,
    breached: Boolean(o.breached),
    summary: typeof o.summary === 'string' ? o.summary : '',
    detail: typeof o.detail === 'string' ? o.detail : '',
    at: typeof o.at === 'string' ? o.at : '',
  };
}

export function sanitizeTriggerStore(raw: unknown): TriggerStoreState {
  if (!raw || typeof raw !== 'object') return emptyTriggerStore();
  const obj = raw as Record<string, unknown>;
  const rules = Array.isArray(obj.rules)
    ? obj.rules.map(sanitizeRule).filter((x): x is BlueprintTriggerRule => x !== null).slice(0, MAX_RULES)
    : [];
  const logs = Array.isArray(obj.logs)
    ? obj.logs.map(sanitizeLog).filter((x): x is WatchdogLogEntry => x !== null).slice(0, MAX_LOGS)
    : [];
  return {
    version: 1,
    rules,
    logs,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : '',
  };
}

export function mergeTriggerStores(local: TriggerStoreState, remote: TriggerStoreState): TriggerStoreState {
  const remoteNewer = Boolean(remote.updatedAt && (!local.updatedAt || remote.updatedAt >= local.updatedAt));
  const primaryRules = remoteNewer ? remote.rules : local.rules;
  const secondaryRules = remoteNewer ? local.rules : remote.rules;
  const ruleMap = new Map<string, BlueprintTriggerRule>();
  for (const r of primaryRules) ruleMap.set(r.id, r);
  for (const r of secondaryRules) {
    if (!ruleMap.has(r.id)) ruleMap.set(r.id, r);
  }
  const logMap = new Map<string, WatchdogLogEntry>();
  for (const l of [...remote.logs, ...local.logs]) {
    if (!logMap.has(l.id)) logMap.set(l.id, l);
  }
  const mergedLogs = [...logMap.values()]
    .sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))
    .slice(0, MAX_LOGS);
  return {
    version: 1,
    rules: [...ruleMap.values()].slice(0, MAX_RULES),
    logs: mergedLogs,
    updatedAt: remoteNewer ? (remote.updatedAt || local.updatedAt) : (local.updatedAt || remote.updatedAt),
  };
}

export function loadLocalTriggerStore(scope: string, local?: StorageLike | null): TriggerStoreState {
  const ls = getLocal(local);
  if (!ls) return emptyTriggerStore();
  try {
    const raw = ls.getItem(triggerStorageKey(scope));
    if (!raw) return emptyTriggerStore();
    return sanitizeTriggerStore(JSON.parse(raw));
  } catch (err) {
    bestEffort('trigger localStorage read')(err);
    return emptyTriggerStore();
  }
}

export function saveLocalTriggerStore(
  scope: string,
  state: TriggerStoreState,
  local?: StorageLike | null,
): TriggerStoreState {
  const stamped: TriggerStoreState = {
    ...sanitizeTriggerStore(state),
    updatedAt: state.updatedAt || new Date().toISOString(),
  };
  const ls = getLocal(local);
  if (ls) {
    try {
      ls.setItem(triggerStorageKey(scope), JSON.stringify(stamped));
    } catch (err) {
      bestEffort('trigger localStorage write')(err);
    }
  }
  return stamped;
}

export function notifyWatchdogUpdated(scope: string): void {
  try {
    if (typeof globalThis.window !== 'undefined' && typeof globalThis.CustomEvent === 'function') {
      globalThis.window.dispatchEvent(new globalThis.CustomEvent(WATCHDOG_LOG_EVENT, { detail: { scope } }));
    }
  } catch (err) {
    bestEffort('watchdog update event')(err);
  }
}

export async function loadTriggerStore(
  opts: TriggerPersistOptions,
): Promise<{ state: TriggerStoreState; sync: SyncStatus }> {
  const localState = loadLocalTriggerStore(opts.scope, opts.local);
  if (opts.org == null || opts.org === '') {
    return { state: localState, sync: 'local' };
  }
  try {
    const req = orgRequest(opts.fetchImpl || globalThis.fetch);
    const recId = triggerRecordId(opts.scope);
    const r = await req(
      'GET',
      `/api/orgs/${encodeURIComponent(String(opts.org))}/records/setting/${encodeURIComponent(recId)}?optional=1`,
      null,
    );
    if (r.status !== 200 || !r.body) {
      return { state: localState, sync: 'offline' };
    }
    const body = r.body as Record<string, unknown>;
    if (body.missing || !body.data) {
      return { state: localState, sync: 'synced' };
    }
    const rawData = typeof body.data === 'string' ? JSON.parse(body.data) : body.data;
    const remoteState = sanitizeTriggerStore({
      ...(rawData && typeof rawData === 'object' ? (rawData as Record<string, unknown>) : {}),
      updatedAt: typeof body.updatedAt === 'string' ? body.updatedAt : '',
    });
    const merged = mergeTriggerStores(localState, remoteState);
    saveLocalTriggerStore(opts.scope, merged, opts.local);
    return { state: merged, sync: 'synced' };
  } catch (err) {
    bestEffort('trigger org record load')(err);
    return { state: localState, sync: 'offline' };
  }
}

export async function persistTriggerStore(
  state: TriggerStoreState,
  opts: TriggerPersistOptions,
): Promise<{ state: TriggerStoreState; sync: SyncStatus }> {
  const stamped = saveLocalTriggerStore(
    opts.scope,
    { ...state, updatedAt: new Date().toISOString() },
    opts.local,
  );
  notifyWatchdogUpdated(opts.scope);
  if (opts.org == null || opts.org === '') {
    return { state: stamped, sync: 'local' };
  }
  try {
    const req = orgRequest(opts.fetchImpl || globalThis.fetch);
    const recId = triggerRecordId(opts.scope);
    const r = await req(
      'PUT',
      `/api/orgs/${encodeURIComponent(String(opts.org))}/records/setting/${encodeURIComponent(recId)}`,
      { data: stamped },
    );
    return { state: stamped, sync: r.status === 200 ? 'synced' : 'offline' };
  } catch (err) {
    bestEffort('trigger org record save')(err);
    return { state: stamped, sync: 'offline' };
  }
}

export async function pollOrgTriggerEvents(opts: {
  org: string | number;
  rules: BlueprintTriggerRule[];
  lastRuns?: Record<string, number>;
  nowMs?: number;
  fetchImpl?: typeof globalThis.fetch;
  take?: boolean;
}): Promise<{
  ok: boolean;
  events: ServerTriggerEvent[];
  matchedRules: BlueprintTriggerRule[];
  taken: number;
  error?: string;
}> {
  const client = collabClient(orgRequest(opts.fetchImpl || globalThis.fetch), opts.org);
  const res = await client.triggers();
  if (!res.ok) {
    return { ok: false, events: [], matchedRules: [], taken: 0, error: String(res.error || 'Could not poll triggers') };
  }
  const events: ServerTriggerEvent[] = Array.isArray(res.events) ? res.events : [];
  if (!events.length) {
    return { ok: true, events: [], matchedRules: [], taken: 0 };
  }
  const { matchedRules, takeIds } = matchServerTriggerEvents(
    opts.rules,
    events,
    opts.lastRuns || {},
    opts.nowMs ?? Date.now(),
  );
  let taken = 0;
  if (opts.take !== false && takeIds.length > 0) {
    const tRes = await client.takeTriggers(takeIds);
    if (tRes.ok) taken = Number(tRes.taken || takeIds.length);
  }
  return { ok: true, events, matchedRules, taken };
}
