import { scenarioMeta, changeSet, groupByActivity, applyItems } from '../../workspace/logic/scenarioOps.js';
import { keepList, persistList } from '../../workspace/logic/scenarioStore.ts';
import { stripCarry } from '../../workspace/logic/carry.ts';
import { scenarioLimit } from '../../util/userPrefs.ts';
import { bestEffort } from '../../util/safe.js';
import { fmtDayISO, solveSimpleCpm } from '../../workspace/logic/simpleProgress.ts';
import { finishDayOf } from '../../util/finishDay.js';
import { convertProjectToBaseline, assignBaselineSlot } from '../../analysis/baselines/baselines.js';
import { evaluateProjectValue, evaluateValueDistribution, resolvePlan } from '../../analysis/value/valueFunction.js';
import type {
  AppLike,
  BaselineSlotChoice,
  CanvasBoardState,
  CpmResult,
  LockBaselineResult,
  PromoteResult,
  ScenarioDiffGroup,
  ScenarioDiffItem,
  ScenarioDiffSummary,
  ScenarioEntry,
  ScenarioSource,
  ScheduleActivity,
  ScheduleProject,
  StorageLike,
  WhatIfLabPersistedState,
} from './scenarioTypes.ts';

const scenarioMetaUntyped = scenarioMeta as (
  scenarios: ScenarioEntry[],
  opts: { name?: string; creator?: string; dataDate?: string | null; parent?: string | null },
) => { id: string; name: string; parent: string | null; creator: string; dataDate: string | null; createdAt: number };
const keepListUntyped = keepList as (
  list: ScenarioEntry[],
  cfg: { unlimited?: boolean; cap?: number },
  activeId?: string | null,
) => ScenarioEntry[];
const persistListUntyped = persistList as (
  list: ScenarioEntry[],
  opts: {
    key: string;
    activeId?: string | null;
    write: (k: string, text: string) => void;
    serialize?: (l: ScenarioEntry[]) => string;
  },
) => { ok: boolean; kept: number; dropped: number; list: ScenarioEntry[] | null };

const UNIFIED_PREFIX = 'solv.unifiedScenarios.v1:';
const CANVAS_PREFIX = 'solv.plannerCanvas.v1:';
const WHATIF_LAB_PREFIX = 'solv.whatIfLab.v1:';
const ORG_KIND_SCENARIOS = 'unified_scenarios';
const ORG_KIND_CANVAS = 'scenario_canvas';
const ORG_KIND_WHATIF = 'whatif_lab';
const MAX_LOCAL_SCENARIOS = 40;

function defaultLocalStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch (e) {
    bestEffort('read localStorage availability')(e);
    return null;
  }
}

function defaultSessionStorage(): StorageLike | null {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch (e) {
    bestEffort('read sessionStorage availability')(e);
    return null;
  }
}

export function cloneScheduleProject(p: ScheduleProject | null | undefined): ScheduleProject {
  if (!p) return { name: 'Schedule', activities: [], resources: [] };
  const calendars = p.calendars
    ? Object.fromEntries(Object.entries(p.calendars).map(([k, cal]) => [k, { ...cal }]))
    : undefined;
  return {
    ...p,
    ...(calendars ? { calendars } : {}),
    ext: p.ext ? JSON.parse(JSON.stringify(p.ext)) : undefined,
    resources: (p.resources || []).map((r) => ({ ...r })),
    activities: (p.activities || []).map((a) => ({
      ...a,
      preds: (a.preds || []).map((x) => ({ ...x })),
      req: { ...(a.req || {}) },
      codes: a.codes ? [...a.codes] : undefined,
      crash: a.crash ? { ...a.crash } : null,
    })),
  };
}

export function activeCutoffId(app: AppLike | null | undefined): number | string | null {
  if (!app) return null;
  const fromCustom = app._custom && app._custom.proj && app._custom.proj.cutoffId;
  if (fromCustom != null && fromCustom !== '') return fromCustom;
  try {
    const act = typeof app.projActive === 'function' ? app.projActive() : null;
    if (act && act.cutoff && act.cutoff.id != null) return act.cutoff.id;
  } catch (e) {
    bestEffort('resolve active cutoff id')(e);
  }
  return null;
}

export function resolveScenarioScopeKey(app: AppLike | null | undefined): string {
  if (!app) return 'default';
  const cid = activeCutoffId(app);
  if (cid != null) return 'cutoff:' + String(cid);
  if (typeof app.scenarioKey === 'function') {
    try {
      const k = app.scenarioKey();
      if (k) return k;
    } catch (e) {
      bestEffort('resolve app scenarioKey')(e);
    }
  }
  const tag = typeof app.agentProjectTag === 'function'
    ? app.agentProjectTag()
    : { project: (app.project && app.project.key) || (app.state && app.state.datasetKey) || 'open', version: '' };
  const name = (app.project && app.project.name) || (app.state && app.state.customName) || 'Schedule';
  return 'airl.scenarios.v1:' + tag.project + '|' + tag.version + '|' + name;
}

export function isHostedOrgSyncAvailable(app: AppLike | null | undefined): boolean {
  const cid = activeCutoffId(app);
  return !!(
    app &&
    app.projApi &&
    cid != null &&
    typeof app.projApi.loadRecords === 'function' &&
    typeof app.projApi.saveRecord === 'function'
  );
}

function serializeEntryForStorage(entry: ScenarioEntry): Record<string, unknown> {
  const proj = entry.project || { activities: [] };
  const defaultCalKey = proj.defaultCal || 'wd5';
  const cals = proj.calendars as Record<string, { day0?: number }> | undefined;
  const day0 = entry.day0 ?? (cals && cals[defaultCalKey] ? cals[defaultCalKey].day0 : 0);
  return {
    ...entry,
    day0,
    res: undefined,
    project: {
      ...proj,
      calendars: undefined,
      spiderSource: undefined,
      ext: proj.ext ? stripCarry(proj.ext) : undefined,
    },
  };
}

function reviveScenarioEntry(raw: ScenarioEntry, liveProject: ScheduleProject | null | undefined): ScenarioEntry {
  const proj = raw.project ? cloneScheduleProject(raw.project) : { name: raw.name, activities: [], resources: [] };
  if (!proj.calendars && liveProject && liveProject.calendars) {
    proj.calendars = Object.fromEntries(Object.entries(liveProject.calendars).map(([k, c]) => [k, { ...c }]));
  }
  if (!proj.resources && liveProject && liveProject.resources) {
    proj.resources = liveProject.resources.map((r) => ({ ...r }));
  }
  return {
    ...raw,
    id: String(raw.id || ('sc' + Date.now().toString(36))),
    name: String(raw.name || 'Scenario'),
    createdAt: Number(raw.createdAt) || Date.now(),
    updatedAt: Number(raw.updatedAt) || Number(raw.createdAt) || Date.now(),
    creator: raw.creator || 'user',
    source: raw.source || (raw.creator === 'agent' ? 'agent' : 'f80'),
    project: proj,
  };
}

function readJsonFromStorage<T>(storage: StorageLike | null, key: string, fallback: T): T {
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed == null ? fallback : (parsed as T);
  } catch (e) {
    bestEffort('read scenario storage json')(e);
    return fallback;
  }
}

function mergeScenarioLists(
  lists: ScenarioEntry[][],
  liveProject: ScheduleProject | null | undefined,
): ScenarioEntry[] {
  const byId = new Map<string, ScenarioEntry>();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      if (!raw || typeof raw !== 'object' || !raw.id || !raw.project) continue;
      const revived = reviveScenarioEntry(raw, liveProject);
      const prev = byId.get(revived.id);
      if (!prev) {
        byId.set(revived.id, revived);
      } else {
        const prevTs = prev.updatedAt || prev.createdAt || 0;
        const nextTs = revived.updatedAt || revived.createdAt || 0;
        if (nextTs >= prevTs) {
          byId.set(revived.id, { ...prev, ...revived });
        }
      }
    }
  }
  return [...byId.values()].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

export function hydrateScenarios(
  app: AppLike | null | undefined,
  opts: { storage?: StorageLike | null } = {},
): ScenarioEntry[] {
  if (!app) return [];
  const storage = opts.storage !== undefined ? opts.storage : defaultLocalStorage();
  const scopeKey = resolveScenarioScopeKey(app);
  const f80Key = typeof app.scenarioKey === 'function' ? app.scenarioKey() : scopeKey;
  const memList = Array.isArray(app.scenarios) ? app.scenarios : [];
  const f80Stored = readJsonFromStorage<ScenarioEntry[]>(storage, f80Key, []);
  const unifiedStored = readJsonFromStorage<ScenarioEntry[]>(storage, UNIFIED_PREFIX + scopeKey, []);
  let orgStored: ScenarioEntry[] = [];
  if (isHostedOrgSyncAvailable(app)) {
    const cid = activeCutoffId(app);
    try {
      const rows = app.projApi!.loadRecords!(cid!, ORG_KIND_SCENARIOS) || [];
      const rec = rows.find((r) => r && r.id === 'list') || rows[0];
      if (rec && Array.isArray(rec.items)) {
        orgStored = rec.items as ScenarioEntry[];
      }
    } catch (e) {
      bestEffort('load org scenario records')(e);
    }
  }
  const merged = mergeScenarioLists([f80Stored, unifiedStored, orgStored, memList], app.project);
  app.scenarios = merged;
  return merged;
}

export function saveScenariosUnified(
  app: AppLike | null | undefined,
  nextList: ScenarioEntry[],
  opts: { storage?: StorageLike | null } = {},
): { ok: boolean; list: ScenarioEntry[]; syncedToOrg: boolean; dropped: number } {
  if (!app) return { ok: false, list: [], syncedToOrg: false, dropped: 0 };
  const storage = opts.storage !== undefined ? opts.storage : defaultLocalStorage();
  const scopeKey = resolveScenarioScopeKey(app);
  const f80Key = typeof app.scenarioKey === 'function' ? app.scenarioKey() : scopeKey;
  const limitCfg = (() => {
    try {
      return scenarioLimit();
    } catch (e) {
      bestEffort('read scenario limit')(e);
      return { unlimited: true, cap: MAX_LOCAL_SCENARIOS };
    }
  })();
  const kept = keepListUntyped(nextList, limitCfg, app.activeScenarioId || null);
  app.scenarios = kept;
  let dropped = Math.max(0, nextList.length - kept.length);
  const serialize = (l: ScenarioEntry[]) => JSON.stringify(l.map(serializeEntryForStorage));
  if (storage) {
    const resUnified = persistListUntyped(kept, {
      key: UNIFIED_PREFIX + scopeKey,
      activeId: app.activeScenarioId || null,
      write: (k: string, text: string) => storage.setItem(k, text),
      serialize,
    });
    dropped = Math.max(dropped, resUnified.dropped || 0);
    if (f80Key !== UNIFIED_PREFIX + scopeKey) {
      persistListUntyped(kept, {
        key: f80Key,
        activeId: app.activeScenarioId || null,
        write: (k: string, text: string) => storage.setItem(k, text),
        serialize,
      });
    }
  }
  if (typeof app.saveScenarios === 'function' && storage === defaultLocalStorage()) {
    try {
      app.saveScenarios();
    } catch (e) {
      bestEffort('sync F80 saveScenarios')(e);
    }
  }
  let syncedToOrg = false;
  if (isHostedOrgSyncAvailable(app)) {
    const cid = activeCutoffId(app);
    try {
      app.projApi!.saveRecord!(
        cid!,
        ORG_KIND_SCENARIOS,
        {
          id: 'list',
          updatedAt: Date.now(),
          items: kept.map(serializeEntryForStorage),
        },
        { carry: true },
      );
      syncedToOrg = true;
    } catch (e) {
      bestEffort('save org scenario record')(e);
    }
  }
  if (typeof app.setState === 'function') {
    app.setState((s: Record<string, unknown> | null) => ({
      ...(s || {}),
      scenRev: (Number(s && s.scenRev) || 0) + 1,
    }));
  }
  return { ok: true, list: kept, syncedToOrg, dropped };
}

function solveWithApp(app: AppLike | null | undefined, project: ScheduleProject): CpmResult {
  const schedule = app && typeof app.schedule === 'function' ? app.schedule() : null;
  if (schedule && typeof schedule.cpm === 'function') {
    try {
      const r = schedule.cpm(project);
      if (r && r.ok !== false && r.S && r.F) return r;
    } catch (e) {
      bestEffort('solveWithApp schedule.cpm')(e);
    }
  }
  return solveSimpleCpm(project, schedule) as CpmResult;
}

export function createScenarioEntry(
  app: AppLike | null | undefined,
  opts: {
    name?: string;
    project?: ScheduleProject;
    baseActivities?: ScheduleActivity[];
    note?: string;
    prompt?: string;
    source?: ScenarioSource;
    creator?: 'user' | 'agent';
    pinned?: boolean;
    wasLeveled?: boolean;
    startISO?: string;
    storage?: StorageLike | null;
  } = {},
): ScenarioEntry | null {
  if (!app || !app.project) return null;
  const list = hydrateScenarios(app, { storage: opts.storage });
  const startISO = opts.startISO || (app.state && app.state.startDate) || app.project.startDate || '2026-06-15';
  const meta = scenarioMetaUntyped(list, {
    name: opts.name || '',
    creator: opts.creator || 'user',
    dataDate: startISO,
    parent: app.activeScenarioId || null,
  });
  const targetProject = cloneScheduleProject(opts.project || app.project);
  if (!targetProject.calendars && app.project.calendars) {
    targetProject.calendars = Object.fromEntries(
      Object.entries(app.project.calendars).map(([k, cal]) => [k, { ...cal }]),
    );
  }
  const baseActs = opts.baseActivities
    ? cloneScheduleProject({ ...app.project, activities: opts.baseActivities }).activities
    : cloneScheduleProject(app.project).activities;
  const solvedPlan = solveWithApp(app, targetProject);
  let valueEval: ScenarioEntry['valueEval'] = null;
  try {
    const planForVal = resolvePlan(targetProject, solvedPlan);
    const evNow = evaluateProjectValue(targetProject, planForVal);
    const dist = (targetProject.activities || []).length < 500
      ? evaluateValueDistribution(targetProject, planForVal, {}, { iterations: 80 })
      : null;
    valueEval = {
      expectedV: dist ? dist.expectedV : evNow.projections.joint.value,
      value: evNow.projections.joint.value,
      finishWd: evNow.finishWd,
      pTarget: dist ? dist.pTarget : 100,
      bufferPct: dist ? dist.bufferConsumedPct : 0,
    };
  } catch (e) {
    bestEffort('compute scenario valueEval')(e);
  }
  const entry: ScenarioEntry = {
    ...meta,
    updatedAt: meta.createdAt,
    source: opts.source || 'user',
    note: opts.note || '',
    prompt: opts.prompt || '',
    pinned: !!opts.pinned,
    project: targetProject,
    base: baseActs,
    order: ((solvedPlan && solvedPlan.order) || app.order || []).slice(),
    orderRule: app.orderRule || 'LST',
    changeBaseline: app.changeBaseline || null,
    wasLeveled: !!opts.wasLeveled,
    res: solvedPlan,
    valueEval,
  };
  saveScenariosUnified(app, [...list, entry], { storage: opts.storage });
  return entry;
}

export function renameScenario(
  app: AppLike | null | undefined,
  id: string,
  nextName: string,
  opts: { storage?: StorageLike | null } = {},
): ScenarioEntry | null {
  const clean = String(nextName || '').trim();
  if (!app || !clean) return null;
  const list = hydrateScenarios(app, { storage: opts.storage });
  const target = list.find((s) => s.id === id);
  if (!target) return null;
  const now = Date.now();
  const updated: ScenarioEntry = { ...target, name: clean.slice(0, 80), updatedAt: now };
  saveScenariosUnified(
    app,
    list.map((s) => (s.id === id ? updated : s)),
    { storage: opts.storage },
  );
  return updated;
}

export function duplicateScenario(
  app: AppLike | null | undefined,
  id: string,
  opts: { storage?: StorageLike | null } = {},
): ScenarioEntry | null {
  if (!app) return null;
  const list = hydrateScenarios(app, { storage: opts.storage });
  const src = list.find((s) => s.id === id);
  if (!src) return null;
  const meta = scenarioMetaUntyped(list, {
    name: src.name + ' (Copy)',
    creator: src.creator || 'user',
    dataDate: src.dataDate || (app.state && app.state.startDate) || null,
    parent: src.id,
  });
  const copy: ScenarioEntry = {
    ...src,
    ...meta,
    updatedAt: meta.createdAt,
    pinned: false,
    project: cloneScheduleProject(src.project),
    base: src.base ? cloneScheduleProject({ ...src.project, activities: src.base }).activities : null,
    order: (src.order || []).slice(),
  };
  saveScenariosUnified(app, [...list, copy], { storage: opts.storage });
  return copy;
}

export function deleteScenario(
  app: AppLike | null | undefined,
  id: string,
  opts: { storage?: StorageLike | null } = {},
): boolean {
  if (!app) return false;
  const list = hydrateScenarios(app, { storage: opts.storage });
  const next = list.filter((s) => s.id !== id);
  if (next.length === list.length) return false;
  if (app.activeScenarioId === id) {
    app.activeScenarioId = null;
  }
  saveScenariosUnified(app, next, { storage: opts.storage });
  return true;
}

export function togglePinScenario(
  app: AppLike | null | undefined,
  id: string,
  opts: { storage?: StorageLike | null } = {},
): ScenarioEntry | null {
  if (!app) return null;
  const list = hydrateScenarios(app, { storage: opts.storage });
  const target = list.find((s) => s.id === id);
  if (!target) return null;
  const updated: ScenarioEntry = { ...target, pinned: !target.pinned, updatedAt: Date.now() };
  saveScenariosUnified(
    app,
    list.map((s) => (s.id === id ? updated : s)),
    { storage: opts.storage },
  );
  return updated;
}

export function loadScenarioIntoLive(
  app: AppLike | null | undefined,
  id: string,
  opts: { storage?: StorageLike | null } = {},
): { ok: boolean; scenario?: ScenarioEntry; error?: string } {
  if (!app) return { ok: false, error: 'No active app' };
  const list = hydrateScenarios(app, { storage: opts.storage });
  const sc = list.find((s) => s.id === id);
  if (!sc) return { ok: false, error: 'Scenario not found' };
  if (typeof app.restoreScenario === 'function') {
    app.restoreScenario(id);
    return { ok: true, scenario: sc };
  }
  if (!app._scenarioBase && app.project) {
    app._scenarioBase = {
      project: cloneScheduleProject(app.project),
      order: (app.order || []).slice(),
      orderRule: app.orderRule || 'LST',
      changeBaseline: app.changeBaseline || null,
    };
  }
  const nextProj = cloneScheduleProject(sc.project);
  if (!nextProj.calendars && app.project && app.project.calendars) {
    nextProj.calendars = Object.fromEntries(Object.entries(app.project.calendars).map(([k, c]) => [k, { ...c }]));
  }
  app.project = nextProj;
  app.baseline = solveWithApp(app, nextProj);
  app.leveled = null;
  app.activeScenarioId = id;
  if (typeof app.setState === 'function') {
    app.setState((s: Record<string, unknown> | null) => ({
      ...(s || {}),
      scenRev: (Number(s && s.scenRev) || 0) + 1,
    }));
  }
  return { ok: true, scenario: sc };
}

export function restoreLiveFromScenario(app: AppLike | null | undefined): boolean {
  if (!app) return false;
  if (typeof app.restoreBase === 'function') {
    return !!app.restoreBase();
  }
  const base = app._scenarioBase as { project?: ScheduleProject; order?: string[]; orderRule?: string } | null;
  if (!base || !base.project) return false;
  app.project = cloneScheduleProject(base.project);
  app.order = (base.order || []).slice();
  app.orderRule = base.orderRule || 'LST';
  app.baseline = solveWithApp(app, app.project);
  app.leveled = null;
  app.activeScenarioId = null;
  app._scenarioBase = null;
  return true;
}

const EMPTY_CANVAS: CanvasBoardState = { positions: {}, extra: [], view: null, branches: {} };

function validCanvasBoard(raw: unknown): raw is CanvasBoardState {
  if (!raw || typeof raw !== 'object') return false;
  const b = raw as Partial<CanvasBoardState>;
  return (
    !!b.positions &&
    typeof b.positions === 'object' &&
    Array.isArray(b.extra) &&
    b.extra.every((e) => typeof e?.id === 'string' && typeof e?.body === 'string')
  );
}

export function loadCanvasBoard(
  app: AppLike | null | undefined,
  scope: string,
  opts: { storage?: StorageLike | null; session?: StorageLike | null } = {},
): CanvasBoardState {
  const storage = opts.storage !== undefined ? opts.storage : defaultLocalStorage();
  const session = opts.session !== undefined ? opts.session : defaultSessionStorage();
  const key = CANVAS_PREFIX + (scope || resolveScenarioScopeKey(app));
  if (isHostedOrgSyncAvailable(app)) {
    const cid = activeCutoffId(app);
    try {
      const rows = app!.projApi!.loadRecords!(cid!, ORG_KIND_CANVAS) || [];
      const hit = rows.find((r) => r && r.id === key) || rows.find((r) => r && r.id === 'board');
      if (hit && validCanvasBoard(hit.board)) return hit.board;
    } catch (e) {
      bestEffort('load org canvas board')(e);
    }
  }
  const fromLocal = readJsonFromStorage<unknown>(storage, key, null);
  if (validCanvasBoard(fromLocal)) return fromLocal;
  const fromSession = readJsonFromStorage<unknown>(session, key, null);
  if (validCanvasBoard(fromSession)) {
    if (storage) {
      try {
        storage.setItem(key, JSON.stringify(fromSession));
      } catch (e) {
        bestEffort('migrate canvas board from sessionStorage')(e);
      }
    }
    return fromSession;
  }
  return { positions: {}, extra: [], view: null, branches: {} };
}

export function saveCanvasBoard(
  app: AppLike | null | undefined,
  scope: string,
  board: CanvasBoardState,
  opts: { storage?: StorageLike | null } = {},
): boolean {
  const storage = opts.storage !== undefined ? opts.storage : defaultLocalStorage();
  const key = CANVAS_PREFIX + (scope || resolveScenarioScopeKey(app));
  const payload: CanvasBoardState = {
    positions: board.positions || {},
    extra: Array.isArray(board.extra) ? board.extra : [],
    view: board.view || null,
    branches: board.branches || {},
    updatedAt: Date.now(),
  };
  let ok = false;
  if (storage) {
    try {
      storage.setItem(key, JSON.stringify(payload));
      ok = true;
    } catch (e) {
      bestEffort('save canvas board to localStorage')(e);
    }
  }
  if (isHostedOrgSyncAvailable(app)) {
    const cid = activeCutoffId(app);
    try {
      app!.projApi!.saveRecord!(cid!, ORG_KIND_CANVAS, { id: key, board: payload, updatedAt: payload.updatedAt }, { carry: true });
      ok = true;
    } catch (e) {
      bestEffort('save canvas board to org record')(e);
    }
  }
  return ok;
}

const EMPTY_WHATIF_LAB: WhatIfLabPersistedState = {
  cases: [],
  edits: [],
  target: '',
  deadline: '',
  spare: {},
};

export function whatIfLabScopeKey(app: AppLike | null | undefined, name: string): string {
  const base = app ? resolveScenarioScopeKey(app) : 'standalone';
  const cleanName = String(name || 'schedule').trim().toLowerCase().slice(0, 80);
  return WHATIF_LAB_PREFIX + base + '|' + cleanName;
}

export function loadWhatIfLabState(
  app: AppLike | null | undefined,
  name: string,
  opts: { storage?: StorageLike | null } = {},
): WhatIfLabPersistedState {
  const storage = opts.storage !== undefined ? opts.storage : defaultLocalStorage();
  const key = whatIfLabScopeKey(app, name);
  if (isHostedOrgSyncAvailable(app)) {
    const cid = activeCutoffId(app);
    try {
      const rows = app!.projApi!.loadRecords!(cid!, ORG_KIND_WHATIF) || [];
      const hit = rows.find((r) => r && r.id === key) || rows.find((r) => r && r.id === 'lab');
      if (hit && hit.state && typeof hit.state === 'object') {
        const s = hit.state as Partial<WhatIfLabPersistedState>;
        return {
          cases: Array.isArray(s.cases) ? s.cases : [],
          edits: Array.isArray(s.edits) ? s.edits : [],
          target: typeof s.target === 'string' ? s.target : '',
          deadline: typeof s.deadline === 'string' ? s.deadline : '',
          spare: s.spare && typeof s.spare === 'object' ? s.spare : {},
          updatedAt: Number(s.updatedAt) || undefined,
        };
      }
    } catch (e) {
      bestEffort('load org whatif lab state')(e);
    }
  }
  const fromLocal = readJsonFromStorage<Partial<WhatIfLabPersistedState> | null>(storage, key, null);
  if (fromLocal && typeof fromLocal === 'object') {
    return {
      cases: Array.isArray(fromLocal.cases) ? fromLocal.cases : [],
      edits: Array.isArray(fromLocal.edits) ? fromLocal.edits : [],
      target: typeof fromLocal.target === 'string' ? fromLocal.target : '',
      deadline: typeof fromLocal.deadline === 'string' ? fromLocal.deadline : '',
      spare: fromLocal.spare && typeof fromLocal.spare === 'object' ? fromLocal.spare : {},
      updatedAt: Number(fromLocal.updatedAt) || undefined,
    };
  }
  return { ...EMPTY_WHATIF_LAB };
}

export function saveWhatIfLabState(
  app: AppLike | null | undefined,
  name: string,
  state: WhatIfLabPersistedState,
  opts: { storage?: StorageLike | null } = {},
): boolean {
  const storage = opts.storage !== undefined ? opts.storage : defaultLocalStorage();
  const key = whatIfLabScopeKey(app, name);
  const payload: WhatIfLabPersistedState = {
    cases: Array.isArray(state.cases)
      ? state.cases.map((c) => ({
          name: String(c.name || 'Case'),
          edits: Array.isArray(c.edits) ? c.edits : [],
          spare: c.spare && typeof c.spare === 'object' ? c.spare : {},
          reviewed: !!c.reviewed,
          savedAt: Number(c.savedAt) || Date.now(),
        }))
      : [],
    edits: Array.isArray(state.edits) ? state.edits : [],
    target: String(state.target || ''),
    deadline: String(state.deadline || ''),
    spare: state.spare && typeof state.spare === 'object' ? state.spare : {},
    updatedAt: Date.now(),
  };
  let ok = false;
  if (storage) {
    try {
      storage.setItem(key, JSON.stringify(payload));
      ok = true;
    } catch (e) {
      bestEffort('save whatif lab state to localStorage')(e);
    }
  }
  if (isHostedOrgSyncAvailable(app)) {
    const cid = activeCutoffId(app);
    try {
      app!.projApi!.saveRecord!(cid!, ORG_KIND_WHATIF, { id: key, state: payload, updatedAt: payload.updatedAt }, { carry: true });
      ok = true;
    } catch (e) {
      bestEffort('save whatif lab state to org record')(e);
    }
  }
  return ok;
}

function criticalSetOf(plan: CpmResult | null | undefined): Set<string> {
  if (!plan) return new Set();
  if (plan.critical instanceof Set) return plan.critical;
  if (Array.isArray(plan.critical)) return new Set(plan.critical);
  const out = new Set<string>();
  const tf = plan.TF || {};
  for (const [id, val] of Object.entries(tf)) {
    if (Number(val) <= 0) out.add(id);
  }
  return out;
}

export function computeScenarioDiff(
  liveProject: ScheduleProject,
  scenario: ScenarioEntry,
  startISO: string,
  solveFn?: (p: ScheduleProject) => CpmResult,
): ScenarioDiffSummary {
  const solver = solveFn || ((p: ScheduleProject) => solveSimpleCpm(p, null) as CpmResult);
  const liveWithCal = cloneScheduleProject(liveProject);
  const scProj = cloneScheduleProject(scenario.project);
  if (!scProj.calendars && liveWithCal.calendars) scProj.calendars = liveWithCal.calendars;
  const items = changeSet(liveWithCal, scProj) as ScenarioDiffItem[];
  const rawGroups = groupByActivity(items) as Array<{ id: string; name: string; items: ScenarioDiffItem[] }>;
  const cpmBefore = solver(liveWithCal);
  const cpmAfter = solver(scProj);
  const liveById = new Map((liveWithCal.activities || []).map((a) => [a.id, a]));
  const scById = new Map((scProj.activities || []).map((a) => [a.id, a]));
  const groups: ScenarioDiffGroup[] = rawGroups.map((g) => {
    const a0 = liveById.get(g.id);
    const a1 = scById.get(g.id);
    const s0 = cpmBefore && cpmBefore.S && g.id in cpmBefore.S ? cpmBefore.S[g.id] : null;
    const f0 = cpmBefore && cpmBefore.F && g.id in cpmBefore.F ? cpmBefore.F[g.id] : null;
    const s1 = cpmAfter && cpmAfter.S && g.id in cpmAfter.S ? cpmAfter.S[g.id] : null;
    const f1 = cpmAfter && cpmAfter.F && g.id in cpmAfter.F ? cpmAfter.F[g.id] : null;
    return {
      ...g,
      startBefore: s0,
      finishBefore: f0,
      startAfter: s1,
      finishAfter: f1,
      durBefore: a0 ? Number(a0.dur || 0) : null,
      durAfter: a1 ? Number(a1.dur || 0) : null,
      finishDelta: f0 != null && f1 != null ? f1 - f0 : null,
    };
  });
  const crit0 = criticalSetOf(cpmBefore);
  const crit1 = criticalSetOf(cpmAfter);
  const criticalAdded = [...crit1].filter((id) => !crit0.has(id));
  const criticalRemoved = [...crit0].filter((id) => !crit1.has(id));
  const fin0 = Number(cpmBefore.makespan || 0);
  const fin1 = Number(cpmAfter.makespan || 0);
  return {
    items,
    groups,
    finishBefore: fin0,
    finishAfter: fin1,
    finishDelta: fin1 - fin0,
    finishBeforeISO: fmtDayISO(startISO, finishDayOf(fin0)),
    finishAfterISO: fmtDayISO(startISO, finishDayOf(fin1)),
    criticalAdded,
    criticalRemoved,
  };
}

export function promoteScenarioToLive(
  app: AppLike | null | undefined,
  scenario: ScenarioEntry,
  selectedKeys: string[],
  opts: {
    startISO?: string;
    onCommit?: (label: string, mutator: (p: ScheduleProject) => void) => unknown;
  } = {},
): PromoteResult {
  if (!app || !app.project) {
    return { ok: false, error: 'No live schedule open', appliedCount: 0, finishBeforeISO: '', finishAfterISO: '', deltaDays: 0 };
  }
  const startISO = opts.startISO || (app.state && app.state.startDate) || app.project.startDate || '2026-06-15';
  const liveBefore = cloneScheduleProject(app.project);
  const scProj = cloneScheduleProject(scenario.project);
  if (!scProj.calendars && liveBefore.calendars) scProj.calendars = liveBefore.calendars;
  const allDiff = changeSet(liveBefore, scProj) as ScenarioDiffItem[];
  const keysToApply = selectedKeys.length ? selectedKeys : allDiff.map((i) => i.key);
  if (!keysToApply.length) {
    const cpm0 = solveWithApp(app, liveBefore);
    const iso = fmtDayISO(startISO, finishDayOf(cpm0.makespan || 0));
    return { ok: true, appliedCount: 0, finishBeforeISO: iso, finishAfterISO: iso, deltaDays: 0 };
  }
  const cpmBefore = solveWithApp(app, liveBefore);
  const merged = applyItems(liveBefore, scProj, keysToApply) as ScheduleProject;
  if (scProj.calendars) {
    merged.calendars = { ...(liveBefore.calendars || {}), ...scProj.calendars };
  }
  const label = `Promote scenario: ${scenario.name}`;
  if (typeof opts.onCommit === 'function') {
    opts.onCommit(label, (p) => {
      p.activities = merged.activities;
      if (merged.calendars) p.calendars = merged.calendars;
      if (merged.resources) p.resources = merged.resources;
    });
  } else if (typeof app.wsCommit === 'function') {
    const r = app.wsCommit(merged, label) as { ok?: boolean; error?: string } | null;
    if (r && r.ok === false) {
      return {
        ok: false,
        error: r.error || 'Commit failed',
        appliedCount: 0,
        finishBeforeISO: fmtDayISO(startISO, finishDayOf(cpmBefore.makespan || 0)),
        finishAfterISO: fmtDayISO(startISO, finishDayOf(cpmBefore.makespan || 0)),
        deltaDays: 0,
      };
    }
  } else {
    if (typeof app.snapUndo === 'function') app.snapUndo(label);
    app.project = merged;
    app.baseline = solveWithApp(app, merged);
    app.leveled = null;
    if (typeof app.forceUpdate === 'function') app.forceUpdate();
  }
  const cpmAfter = solveWithApp(app, app.project || merged);
  const fin0 = Number(cpmBefore.makespan || 0);
  const fin1 = Number(cpmAfter.makespan || 0);
  return {
    ok: true,
    appliedCount: keysToApply.length,
    finishBeforeISO: fmtDayISO(startISO, finishDayOf(fin0)),
    finishAfterISO: fmtDayISO(startISO, finishDayOf(fin1)),
    deltaDays: fin1 - fin0,
  };
}

export function lockScenarioAsBaseline(
  app: AppLike | null | undefined,
  scenario: ScenarioEntry,
  slotChoice: BaselineSlotChoice = 'BL1',
  opts: {
    startISO?: string;
    onCommit?: (label: string, mutator: (p: ScheduleProject) => void) => unknown;
  } = {},
): LockBaselineResult {
  if (!app || !app.project) {
    return { ok: false, error: 'No live schedule open', slot: slotChoice };
  }
  const startISO = opts.startISO || (app.state && app.state.startDate) || app.project.startDate || '2026-06-15';
  const scProj = cloneScheduleProject(scenario.project);
  if (!scProj.calendars && app.project.calendars) scProj.calendars = app.project.calendars;
  const scCpm = solveWithApp(app, scProj);
  const hydratedScProj: ScheduleProject = {
    ...scProj,
    activities: (scProj.activities || []).map((a) => ({
      ...a,
      es: scCpm && scCpm.S && a.id in scCpm.S ? scCpm.S[a.id] : Number(a.es || 0),
      ef: scCpm && scCpm.F && a.id in scCpm.F ? scCpm.F[a.id] : Number(a.ef || a.dur || 0),
    })),
  };
  const slotName = slotChoice === 'BL2' ? 'secondary' : 'primary';
  const blLabel = `${scenario.name} (${slotChoice})`;
  const converted = convertProjectToBaseline(cloneScheduleProject(app.project), hydratedScProj, {
    name: blLabel,
    type: 'Scenario Study',
    dataDateIso: startISO,
  }) as { project: ScheduleProject; baseline: { id: string; name: string } };
  const assigned = assignBaselineSlot(converted.project, slotName, converted.baseline.id) as {
    ok: boolean;
    project?: ScheduleProject;
    error?: string;
  };
  if (!assigned.ok || !assigned.project) {
    return { ok: false, error: assigned.error || 'Baseline assignment failed', slot: slotChoice };
  }
  const nextProject = assigned.project;
  if (slotChoice === 'BL1') {
    const scActsById = new Map((hydratedScProj.activities || []).map((a) => [a.id, a]));
    nextProject.activities = (nextProject.activities || []).map((a) => {
      const snap = scActsById.get(a.id);
      if (!snap) return a;
      return {
        ...a,
        blStart: Number(snap.es || 0),
        blFinish: Number(snap.ef || 0),
        blDur: Number(snap.dur || 0),
      };
    });
  }
  const label = `Lock ${slotChoice} Baseline: ${scenario.name}`;
  if (typeof opts.onCommit === 'function') {
    opts.onCommit(label, (p) => {
      p.ext = nextProject.ext;
      p.activities = nextProject.activities;
    });
  } else if (typeof app.wsCommit === 'function') {
    app.wsCommit(nextProject, label);
  } else {
    if (typeof app.snapUndo === 'function') app.snapUndo(label);
    app.project = nextProject;
    app.baseline = solveWithApp(app, nextProject);
    if (typeof app.forceUpdate === 'function') app.forceUpdate();
  }
  return {
    ok: true,
    slot: slotChoice,
    baselineId: converted.baseline.id,
    baselineName: converted.baseline.name,
  };
}
