import { DEFAULT_VIEW_TAB, MAX_VIEW_TABS, normalizeTab, ensureTab, closeTab, closeOtherTabs, closeTabsToRight, tabMetaFor } from './viewTabs.ts';
import type { RawViewTabInput, ViewTabMeta } from './viewTabs.ts';

export const TAB_STATE_KEY = 'solv.tabState.v1';

export interface TabStorageLike {
  getItem?: (key: string) => string | null;
  setItem?: (key: string, value: string) => void;
}

export interface TabIsolationState {
  tabId: string;
  projectId: string | number | null;
  projectCode: string | null;
  cutoffId: string | number | null;
  versionLabel: string | null;
  activeViewId: string | null;
  activeRightWin: string | null;
  openViewTabs: ViewTabMeta[];
  perProjectTabs: Record<string, ViewTabMeta[]>;
}

export interface BootUrlViewLike {
  project?: string | null;
  version?: string | null;
  tab?: string | null;
  right?: string | null;
}

export interface BootTarget {
  source: 'url' | 'session' | 'mru';
  projectId: string | number | null;
  projectCode: string | null;
  cutoffId: string | number | null;
  versionLabel: string | null;
  tab: string | null;
  right: string | null;
}

export interface ActiveProjectInput {
  projectId?: string | number | null;
  projectCode?: string | null;
  cutoffId?: string | number | null;
  versionLabel?: string | null;
  defaultTab?: RawViewTabInput;
}

export interface SyncRouteInput {
  tab?: string | null;
  right?: string | null;
  rightLabel?: string;
}

export interface TabIsolationStore {
  get: () => TabIsolationState;
  version: () => number;
  subscribe: (fn: () => void) => () => boolean;
  setActiveProject: (input?: ActiveProjectInput) => TabIsolationState;
  openView: (rawTab: RawViewTabInput) => TabIsolationState;
  closeView: (id: string) => TabIsolationState;
  closeOtherViews: (id: string) => TabIsolationState;
  closeRightViews: (id: string) => TabIsolationState;
  syncFromRoute: (input?: SyncRouteInput) => TabIsolationState;
}

const genTabId = (): string => 'tab-' + Math.random().toString(36).slice(2, 8);

const SKIP_ROUTE_TABS = new Set(['home', 'projects', 'notfound', 'mobile']);

export function projectNamespaceKey(projectId: string | number | null | undefined, projectCode: string | null | undefined): string {
  if (projectId != null) return 'id:' + String(projectId);
  if (projectCode) return 'code:' + String(projectCode);
  return 'draft';
}

export function defaultTabState(tabId: string = genTabId()): TabIsolationState {
  return {
    tabId,
    projectId: null,
    projectCode: null,
    cutoffId: null,
    versionLabel: null,
    activeViewId: DEFAULT_VIEW_TAB.id,
    activeRightWin: null,
    openViewTabs: [{ ...DEFAULT_VIEW_TAB }],
    perProjectTabs: {},
  };
}

export function readTabState(storage?: TabStorageLike | null): TabIsolationState | null {
  if (!storage || typeof storage.getItem !== 'function') return null;
  try {
    const raw = storage.getItem(TAB_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const tabs = Array.isArray(parsed.openViewTabs)
      ? parsed.openViewTabs.map(normalizeTab).filter((t: ViewTabMeta | null): t is ViewTabMeta => Boolean(t)).slice(0, MAX_VIEW_TABS)
      : [];
    const safeTabs = tabs.length ? tabs : [{ ...DEFAULT_VIEW_TAB }];
    const activeViewId = safeTabs.some((t: ViewTabMeta) => t.id === parsed.activeViewId)
      ? parsed.activeViewId
      : safeTabs[0].id;
    const perProjectTabs: Record<string, ViewTabMeta[]> = {};
    if (parsed.perProjectTabs && typeof parsed.perProjectTabs === 'object') {
      for (const [k, v] of Object.entries(parsed.perProjectTabs)) {
        if (Array.isArray(v)) {
          const norm = v.map(normalizeTab).filter((t: ViewTabMeta | null): t is ViewTabMeta => Boolean(t)).slice(0, MAX_VIEW_TABS);
          if (norm.length) perProjectTabs[k] = norm;
        }
      }
    }
    return {
      tabId: typeof parsed.tabId === 'string' && parsed.tabId ? parsed.tabId : genTabId(),
      projectId: parsed.projectId ?? null,
      projectCode: typeof parsed.projectCode === 'string' ? parsed.projectCode : null,
      cutoffId: parsed.cutoffId ?? null,
      versionLabel: typeof parsed.versionLabel === 'string' ? parsed.versionLabel : null,
      activeViewId,
      activeRightWin: typeof parsed.activeRightWin === 'string' ? parsed.activeRightWin : null,
      openViewTabs: safeTabs,
      perProjectTabs,
    };
  } catch {
    return null;
  }
}

export function writeTabState(storage: TabStorageLike | null | undefined, state: TabIsolationState | null | undefined): boolean {
  if (!storage || typeof storage.setItem !== 'function' || !state) return false;
  try {
    storage.setItem(TAB_STATE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function resolveBootTarget({ urlView = null, tabState = null }: { urlView?: BootUrlViewLike | null; tabState?: TabIsolationState | null } = {}): BootTarget {
  if (urlView && urlView.project) {
    return {
      source: 'url',
      projectId: null,
      projectCode: urlView.project,
      cutoffId: null,
      versionLabel: urlView.version || null,
      tab: urlView.tab || null,
      right: urlView.right || null,
    };
  }
  if (tabState && (tabState.projectId != null || tabState.projectCode)) {
    return {
      source: 'session',
      projectId: tabState.projectId,
      projectCode: tabState.projectCode,
      cutoffId: tabState.cutoffId,
      versionLabel: tabState.versionLabel,
      tab: (urlView && urlView.tab) || tabState.activeViewId || null,
      right: (urlView && urlView.right) || tabState.activeRightWin || null,
    };
  }
  if (urlView && (urlView.right === 'F220' || urlView.right === 'F221') && !urlView.project) {
    return {
      source: 'url',
      projectId: null,
      projectCode: null,
      cutoffId: null,
      versionLabel: null,
      tab: urlView.tab || null,
      right: urlView.right,
    };
  }
  return {
    source: 'mru',
    projectId: null,
    projectCode: null,
    cutoffId: null,
    versionLabel: null,
    tab: (urlView && urlView.tab) || null,
    right: (urlView && urlView.right) || null,
  };
}

export function createTabIsolationStore(storage?: TabStorageLike | null): TabIsolationStore {
  let state = readTabState(storage) || defaultTabState();
  let ver = 0;
  const subs = new Set<() => void>();

  const commit = (next: TabIsolationState): TabIsolationState => {
    state = next;
    writeTabState(storage, state);
    ver++;
    subs.forEach((fn) => { try { fn(); } catch { /* listener failure stays isolated */ } });
    return state;
  };

  return {
    get: () => state,
    version: () => ver,
    subscribe(fn: () => void) { subs.add(fn); return () => subs.delete(fn); },

    setActiveProject({ projectId = null, projectCode = null, cutoffId = null, versionLabel = null, defaultTab = DEFAULT_VIEW_TAB }: ActiveProjectInput = {}) {
      const prevKey = projectNamespaceKey(state.projectId, state.projectCode);
      const nextKey = projectNamespaceKey(projectId, projectCode);
      const sameProject = prevKey === nextKey && (projectId != null || projectCode != null);
      const perProjectTabs = { ...state.perProjectTabs };
      if (state.openViewTabs && state.openViewTabs.length) {
        perProjectTabs[prevKey] = state.openViewTabs;
      }
      let nextTabs = state.openViewTabs;
      let nextActive = state.activeViewId;
      if (!sameProject) {
        const saved = perProjectTabs[nextKey];
        const fallback = normalizeTab(defaultTab) || { ...DEFAULT_VIEW_TAB };
        nextTabs = Array.isArray(saved) && saved.length ? saved : [fallback];
        nextActive = nextTabs.some((t) => t.id === nextActive) ? nextActive : nextTabs[0].id;
      }
      return commit({
        ...state,
        projectId,
        projectCode,
        cutoffId,
        versionLabel,
        openViewTabs: nextTabs,
        activeViewId: nextActive,
        perProjectTabs,
      });
    },

    openView(rawTab: RawViewTabInput) {
      const tab = normalizeTab(rawTab);
      if (!tab) return state;
      const openViewTabs = ensureTab(state.openViewTabs, tab, state.activeViewId, MAX_VIEW_TABS);
      const key = projectNamespaceKey(state.projectId, state.projectCode);
      const activeRightWin = tab.kind === 'win' ? tab.target : state.activeRightWin;
      return commit({
        ...state,
        activeViewId: tab.id,
        activeRightWin,
        openViewTabs,
        perProjectTabs: { ...state.perProjectTabs, [key]: openViewTabs },
      });
    },

    closeView(id: string) {
      const res = closeTab(state.openViewTabs, state.activeViewId, id);
      const key = projectNamespaceKey(state.projectId, state.projectCode);
      const activeRightWin = state.activeRightWin === id ? null : state.activeRightWin;
      return commit({
        ...state,
        openViewTabs: res.tabs,
        activeViewId: res.activeId,
        activeRightWin,
        perProjectTabs: { ...state.perProjectTabs, [key]: res.tabs },
      });
    },

    closeOtherViews(id: string) {
      const res = closeOtherTabs(state.openViewTabs, id);
      const key = projectNamespaceKey(state.projectId, state.projectCode);
      return commit({
        ...state,
        openViewTabs: res.tabs,
        activeViewId: res.activeId,
        perProjectTabs: { ...state.perProjectTabs, [key]: res.tabs },
      });
    },

    closeRightViews(id: string) {
      const res = closeTabsToRight(state.openViewTabs, state.activeViewId, id);
      const key = projectNamespaceKey(state.projectId, state.projectCode);
      return commit({
        ...state,
        openViewTabs: res.tabs,
        activeViewId: res.activeId,
        perProjectTabs: { ...state.perProjectTabs, [key]: res.tabs },
      });
    },

    syncFromRoute({ tab = null, right = null, rightLabel = '' }: SyncRouteInput = {}) {
      let nextTabs = state.openViewTabs;
      let nextActive = state.activeViewId;
      let nextRight = right || null;
      if (tab && !SKIP_ROUTE_TABS.has(tab)) {
        const tMeta = tabMetaFor(tab);
        nextTabs = ensureTab(nextTabs, tMeta, nextActive, MAX_VIEW_TABS);
        if (!right) nextActive = tMeta.id;
      }
      if (right && /^[FU]\d{2,3}$/.test(String(right)) && right !== 'U01') {
        const wMeta = tabMetaFor(right, rightLabel);
        nextTabs = ensureTab(nextTabs, wMeta, nextActive, MAX_VIEW_TABS);
        nextActive = wMeta.id;
      }
      const sameTabs = nextTabs.length === state.openViewTabs.length
        && nextTabs.every((t, i) => t.id === state.openViewTabs[i].id);
      if (sameTabs && nextActive === state.activeViewId && nextRight === state.activeRightWin) {
        return state;
      }
      const key = projectNamespaceKey(state.projectId, state.projectCode);
      return commit({
        ...state,
        openViewTabs: nextTabs,
        activeViewId: nextActive,
        activeRightWin: nextRight,
        perProjectTabs: { ...state.perProjectTabs, [key]: nextTabs },
      });
    },
  };
}

let sharedTabStore: TabIsolationStore | null = null;
export function getTabIsolationStore(): TabIsolationStore {
  if (!sharedTabStore) {
    let ss: Storage | null = null;
    try { ss = typeof sessionStorage !== 'undefined' ? sessionStorage : null; } catch { ss = null; }
    sharedTabStore = createTabIsolationStore(ss);
  }
  return sharedTabStore;
}
