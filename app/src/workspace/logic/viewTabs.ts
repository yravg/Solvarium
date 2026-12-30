export const MAX_VIEW_TABS = 14;

export type ViewTabKind = 'tab' | 'win';

export interface ViewTabMeta {
  id: string;
  code: string;
  label: string;
  tone: string;
  kind: ViewTabKind;
  target: string;
  cat: string;
}

export interface PickerViewTabMeta extends ViewTabMeta {
  open: boolean;
}

export type RawViewTabInput = string | Partial<ViewTabMeta> | null | undefined;

export interface CloseTabResult {
  tabs: ViewTabMeta[];
  activeId: string | null;
}

export interface ActivateViewTabOptions {
  store?: { openView?: (tab: ViewTabMeta) => unknown } | null;
  app?: {
    wsOpen?: (target: string, props?: unknown, mode?: string) => void;
    wsMin?: (gid: string, min: boolean) => void;
    setState?: (patch: Record<string, unknown>) => void;
    state?: { ws?: { groups?: Array<{ gid: string; mode?: string; zone?: string; min?: boolean } | null> } };
  } | null;
}

export const VIEW_CATALOG: ViewTabMeta[] = [
  { id: 'gantt', code: 'GNT', label: 'Activities & Gantt', tone: 'plan', kind: 'tab', target: 'gantt', cat: 'views' },
  { id: 'data', code: 'DAT', label: 'Data Grid', tone: 'plan', kind: 'tab', target: 'data', cat: 'views' },
  { id: 'F19', code: 'WBS', label: 'WBS Hierarchy', tone: 'plan', kind: 'win', target: 'F19', cat: 'views' },
  { id: 'timecost', code: 'RES', label: 'Resources & Cost', tone: 'cost', kind: 'tab', target: 'timecost', cat: 'views' },
  { id: 'drag', code: 'CPM', label: 'Critical Path', tone: 'crit', kind: 'tab', target: 'drag', cat: 'views' },
  { id: 'risk', code: 'RSK', label: 'Risk Analysis', tone: 'warn', kind: 'tab', target: 'risk', cat: 'views' },
  { id: 'dash', code: 'EVM', label: 'Dashboard & EVM', tone: 'cost', kind: 'tab', target: 'dash', cat: 'views' },
  { id: 'forensics', code: 'FOR', label: 'Forensics & Delay', tone: 'warn', kind: 'tab', target: 'forensics', cat: 'views' },
  { id: 'assurance', code: 'CHK', label: 'Health & Checks', tone: 'tool', kind: 'tab', target: 'assurance', cat: 'views' },
  { id: 'reports', code: 'RPT', label: 'Reports & Print', tone: 'tool', kind: 'tab', target: 'reports', cat: 'views' },
  { id: 'valid', code: 'VAL', label: 'Validation', tone: 'tool', kind: 'tab', target: 'valid', cat: 'views' },
  { id: 'F217', code: 'F217', label: 'Schedule Chat', tone: 'ai', kind: 'win', target: 'F217', cat: 'ai' },
  { id: 'F206', code: 'F206', label: 'Skills & Playbooks', tone: 'ai', kind: 'win', target: 'F206', cat: 'ai' },
  { id: 'F215', code: 'F215', label: 'AI & Agents Hub', tone: 'ai', kind: 'win', target: 'F215', cat: 'ai' },
  { id: 'F173', code: 'F173', label: 'MCP & CLI', tone: 'ai', kind: 'win', target: 'F173', cat: 'ai' },
  { id: 'F212', code: 'F212', label: 'SLV Benchmarks', tone: 'tool', kind: 'win', target: 'F212', cat: 'ai' },
  { id: 'U08', code: 'U08', label: 'Compare vs Baseline', tone: 'tool', kind: 'win', target: 'U08', cat: 'ai' },
  { id: 'F24', code: 'F24', label: 'Resources', tone: 'cost', kind: 'win', target: 'F24', cat: 'views' },
];

const BY_ID = new Map<string, ViewTabMeta>(VIEW_CATALOG.map((v) => [v.id, v]));

export const DEFAULT_VIEW_TAB: ViewTabMeta = VIEW_CATALOG[0];

export function tabMetaFor(id: string | null | undefined, fallbackLabel = ''): ViewTabMeta {
  if (!id) return { ...DEFAULT_VIEW_TAB };
  const hit = BY_ID.get(id);
  if (hit) return { ...hit };
  if (/^[FU]\d{2,3}$/.test(String(id))) {
    return {
      id: String(id),
      code: String(id),
      label: fallbackLabel || String(id),
      tone: 'tool',
      kind: 'win',
      target: String(id),
      cat: 'ai',
    };
  }
  const clean = String(id).slice(0, 32);
  return {
    id: clean,
    code: clean.slice(0, 3).toUpperCase(),
    label: fallbackLabel || clean,
    tone: 'plan',
    kind: 'tab',
    target: clean,
    cat: 'views',
  };
}

export function normalizeTab(raw: RawViewTabInput): ViewTabMeta | null {
  if (!raw) return null;
  if (typeof raw === 'string') return tabMetaFor(raw);
  if (typeof raw !== 'object' || !raw.id) return null;
  const base = tabMetaFor(raw.id, raw.label);
  return {
    id: String(raw.id),
    code: String(raw.code || base.code),
    label: String(raw.label || base.label),
    tone: String(raw.tone || base.tone),
    kind: raw.kind === 'win' ? 'win' : (raw.kind === 'tab' ? 'tab' : base.kind),
    target: String(raw.target || base.target || raw.id),
    cat: raw.cat || base.cat || 'views',
  };
}

export function ensureTab(tabs: RawViewTabInput[] | null | undefined, rawTab: RawViewTabInput, activeId: string | null = null, max = MAX_VIEW_TABS): ViewTabMeta[] {
  const tab = normalizeTab(rawTab);
  const list = Array.isArray(tabs) ? tabs.map(normalizeTab).filter((t): t is ViewTabMeta => Boolean(t)) : [];
  if (!tab) return list.length ? list : [{ ...DEFAULT_VIEW_TAB }];
  const idx = list.findIndex((t) => t.id === tab.id);
  if (idx >= 0) {
    return list.map((t, i) => (i === idx ? { ...t, ...tab } : t));
  }
  const next = [...list, tab];
  while (next.length > max) {
    const dropIdx = next.findIndex((t) => t.id !== tab.id && t.id !== activeId);
    next.splice(dropIdx < 0 ? 0 : dropIdx, 1);
  }
  return next;
}

export function closeTab(tabs: RawViewTabInput[] | null | undefined, activeId: string | null, id: string): CloseTabResult {
  const list = Array.isArray(tabs) ? tabs.map(normalizeTab).filter((t): t is ViewTabMeta => Boolean(t)) : [];
  if (list.length <= 1) {
    const only = list[0] || { ...DEFAULT_VIEW_TAB };
    return { tabs: [only], activeId: only.id };
  }
  const idx = list.findIndex((t) => t.id === id);
  if (idx < 0) return { tabs: list, activeId: activeId || list[0].id };
  const next = list.filter((t) => t.id !== id);
  let nextActive: string | null = activeId;
  if (activeId === id) {
    const pick = next[idx] || next[idx - 1] || next[0];
    nextActive = pick ? pick.id : null;
  }
  return { tabs: next, activeId: nextActive };
}

export function closeOtherTabs(tabs: RawViewTabInput[] | null | undefined, id: string): CloseTabResult {
  const list = Array.isArray(tabs) ? tabs.map(normalizeTab).filter((t): t is ViewTabMeta => Boolean(t)) : [];
  const hit = list.find((t) => t.id === id);
  if (!hit) return { tabs: list.length ? [list[0]] : [{ ...DEFAULT_VIEW_TAB }], activeId: (list[0] || DEFAULT_VIEW_TAB).id };
  return { tabs: [hit], activeId: hit.id };
}

export function closeTabsToRight(tabs: RawViewTabInput[] | null | undefined, activeId: string | null, id: string): CloseTabResult {
  const list = Array.isArray(tabs) ? tabs.map(normalizeTab).filter((t): t is ViewTabMeta => Boolean(t)) : [];
  const idx = list.findIndex((t) => t.id === id);
  if (idx < 0) return { tabs: list, activeId };
  const next = list.slice(0, idx + 1);
  const stillActive = next.some((t) => t.id === activeId);
  return { tabs: next, activeId: stillActive ? activeId : id };
}

export function filterPickerViews(query = '', category = 'all', openIds: string[] = []): PickerViewTabMeta[] {
  const q = String(query || '').trim().toLowerCase();
  const openSet = new Set(Array.isArray(openIds) ? openIds : []);
  return VIEW_CATALOG
    .filter((v) => (category === 'all' || v.cat === category))
    .filter((v) => !q || v.label.toLowerCase().includes(q) || v.code.toLowerCase().includes(q) || v.id.toLowerCase().includes(q))
    .map((v) => ({ ...v, open: openSet.has(v.id) }));
}

export const VIEW_TAB_DOCK_MODE = 'dock-center';

export function usesCenterWindowMenu(mode: string, uiMode: string, simple: boolean): boolean {
  return mode === 'spider' && uiMode === 'new' && !simple;
}

export function revealMainView(app: NonNullable<ActivateViewTabOptions['app']>): void {
  const groups = app.state?.ws?.groups;
  const centerGroup = Array.isArray(groups) && groups.find(g => g?.mode === 'dock' && g.zone === 'center' && !g.min);
  if (centerGroup) app.wsMin?.(centerGroup.gid, true);
}

export function activateViewTab(rawTab: RawViewTabInput, { store = null, app = null }: ActivateViewTabOptions = {}): ViewTabMeta | null {
  const tab = normalizeTab(rawTab);
  if (!tab) return null;
  if (store && typeof store.openView === 'function') store.openView(tab);
  if (!app) return tab;
  if (tab.kind === 'win' && typeof app.wsOpen === 'function') {
    app.wsOpen(tab.target, undefined, VIEW_TAB_DOCK_MODE);
    return tab;
  }
  revealMainView(app);
  if (typeof app.setState === 'function') {
    app.setState({ tab: tab.target, tour: -1 });
  }
  return tab;
}
