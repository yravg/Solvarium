export interface SimpleFullTarget {
  tab?: string;
  view?: string;
  window?: string;
}

export interface SimpleKindSpec {
  label: string;
  icon: string;
  full: SimpleFullTarget;
}

export const KINDS: Record<string, SimpleKindSpec> = { // Simple mode (owner, 2026-12-12): chat on the left, browser-style tabs on the right; each kind names the Full view it mirrors
  gantt: { label: 'ws.simple.k_gantt', icon: 'p6:gantt', full: { tab: 'gantt', view: 'act' } },
  res: { label: 'ws.simple.k_res', icon: 'p6:resources', full: { tab: 'gantt', view: 'res' } },
  timeline: { label: 'ws.simple.k_timeline', icon: 'p6:timescaled', full: { tab: 'gantt', view: 'tl' } },
  reports: { label: 'ws.simple.k_reports', icon: 'p6:reports', full: { tab: 'reports' } },
  dash: { label: 'ws.simple.k_dash', icon: 'p6:chart-view', full: { tab: 'dash' } },
  data: { label: 'ws.simple.k_data', icon: 'p6:table', full: { tab: 'data' } },
  checks: { label: 'ws.simple.k_checks', icon: 'p6:checker', full: { tab: 'valid' } },
  pipeline: { label: 'ws.simple.k_pipeline', icon: 'flow', full: { window: 'F207' } },
  compare: { label: 'ws.simple.k_compare', icon: 'p6:sched-compare', full: { window: 'F208' } },
  progress: { label: 'ws.simple.k_progress', icon: 'p6:progress', full: { window: 'F218' } },
  whatif: { label: 'ws.simple.k_whatif', icon: 'p6:whatif', full: { window: 'F219' } },
};

export interface SimpleTab {
  id: string;
  kind: string;
  by: 'user' | 'agent';
}

export interface SimpleModeState {
  on: boolean;
  sample: boolean;
  sampleGen: number;
  tabs: SimpleTab[];
  active: string | null;
  back: string | null;
  refs: string | number | null;
  hold: Record<string, 'agent' | 'user'>;
  undo: boolean;
  compare: Record<string, unknown> | null;
}

export interface SimpleCompareRow {
  id: string;
  name: string;
  s0: number;
  f0: number;
  s1: number;
  f1: number;
  moved: number;
}

export const OPENABLE = Object.keys(KINDS).filter(k => k !== 'compare');
export const DEFAULT_TABS = ['gantt', 'res', 'reports'];
export const NARROW = 1024;

export const chatWidth = (vw: number): number => (vw <= NARROW ? 300 : 360);
export const isModeKey = (e: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; altKey?: boolean; key?: string; code?: string } | null | undefined): boolean =>
  !!e && !!(e.ctrlKey || e.metaKey) && !!e.shiftKey && !e.altKey && (e.key === 'm' || e.key === 'M' || e.code === 'KeyM');
export const fullTarget = (kind: string): SimpleFullTarget => (KINDS[kind] ? KINDS[kind].full : KINDS.gantt.full);

export function initial(on = false): SimpleModeState {
  return { on: on === true, sample: false, sampleGen: 0, tabs: DEFAULT_TABS.map(k => ({ id: k, kind: k, by: 'user' })), active: DEFAULT_TABS[0], back: null, refs: null, hold: {}, undo: false, compare: null };
}

export function sanitize(s: unknown): SimpleModeState { // app state is rebuilt from this on every change: unknown kinds, duplicates and a dangling active id never survive
  const base = initial(false);
  if (!s || typeof s !== 'object') return base;
  const r = s as Record<string, unknown>;
  const seen = new Set<string>();
  const tabs: SimpleTab[] = (Array.isArray(r.tabs) ? r.tabs : [])
    .filter((t): t is { id: string; kind: string; by?: string } => !!t && typeof t === 'object' && !!KINDS[(t as { kind: string }).kind] && !seen.has(String((t as { id: string }).id)) && (seen.add(String((t as { id: string }).id)), true))
    .map(t => ({ id: String(t.id), kind: t.kind, by: t.by === 'agent' ? 'agent' : 'user' }));
  const has = (id: unknown): id is string => typeof id === 'string' && tabs.some(t => t.id === id);
  const hold: Record<string, 'agent' | 'user'> = {};
  for (const [k, v] of Object.entries((r.hold as Record<string, unknown>) || {})) if (has(k) && (v === 'agent' || v === 'user')) hold[k] = v;
  return {
    on: r.on === true,
    sample: r.sample === true,
    sampleGen: typeof r.sampleGen === 'number' && Number.isInteger(r.sampleGen) && r.sampleGen > 0 ? r.sampleGen : 0,
    tabs,
    active: has(r.active) ? r.active : (tabs[0] ? tabs[0].id : null),
    back: has(r.back) ? r.back : null,
    refs: typeof r.refs === 'string' || typeof r.refs === 'number' ? r.refs : null,
    hold,
    undo: r.undo === true,
    compare: r.compare && typeof r.compare === 'object' && has('compare') ? (r.compare as Record<string, unknown>) : null,
  };
}

export const tabOf = (s: SimpleModeState, id: string | null): SimpleTab | null => (s.tabs || []).find(t => t.id === id) || null;
export const activeTab = (s: SimpleModeState): SimpleTab | null => tabOf(s, s.active);

export function openTab(s: SimpleModeState, kind: string, by: 'user' | 'agent' = 'user'): SimpleModeState { // one tab per kind: the views share the app's one schedule state, so a second copy would mirror the first
  if (!KINDS[kind]) return s;
  const have = tabOf(s, kind);
  const tabs: SimpleTab[] = have ? s.tabs : [...s.tabs, { id: kind, kind, by: by === 'agent' ? 'agent' : 'user' }];
  const hold: Record<string, 'agent' | 'user'> = by === 'agent' ? { ...s.hold, [kind]: 'agent' } : s.hold;
  return { ...s, tabs, active: kind, back: s.active !== kind ? s.active : s.back, hold };
}

export function closeTab(s: SimpleModeState, id: string): SimpleModeState {
  const i = s.tabs.findIndex(t => t.id === id);
  if (i < 0) return s;
  const tabs = s.tabs.filter(t => t.id !== id);
  const hold = { ...s.hold }; delete hold[id];
  let active = s.active;
  if (active === id) active = s.back && tabs.some(t => t.id === s.back) ? s.back : tabs[Math.min(i, tabs.length - 1)] ? tabs[Math.min(i, tabs.length - 1)].id : null;
  return { ...s, tabs, active, back: s.back === id ? null : s.back, hold, compare: id === 'compare' ? null : s.compare, refs: s.refs };
}

export const activate = (s: SimpleModeState, id: string): SimpleModeState => (tabOf(s, id) && s.active !== id ? { ...s, active: id, back: s.active } : s);
export const setHold = (s: SimpleModeState, id: string, who: string): SimpleModeState => (tabOf(s, id) ? { ...s, hold: { ...s.hold, [id]: who === 'agent' ? 'agent' : 'user' } } : s);
export const heldByAgent = (s: SimpleModeState, id: string): boolean => !!(s.hold && s.hold[id] === 'agent');
export const toggleRefs = (s: SimpleModeState, key: string | number | null): SimpleModeState => ({ ...s, refs: s.refs === key ? null : key });

export function appStateFor(kind: string, gantt?: Record<string, unknown> | null): { tab: string; gantt?: Record<string, unknown> } | null { // what App state shows a kind's view (the same keys Full reads, so Open in Full lands on the same view)
  const f = fullTarget(kind);
  if (!f.tab) return null;
  return f.view ? { tab: f.tab, gantt: { ...(gantt || {}), view: f.view } } : { tab: f.tab };
}

export function compareRows(
  project: { activities?: Array<{ id: string; name?: string }> } | null | undefined,
  now: { S?: Record<string, number>; F?: Record<string, number> } | null | undefined,
  lev: { S?: Record<string, number>; F?: Record<string, number> } | null | undefined,
  limit = 40,
): SimpleCompareRow[] { // the activities the levelling moves first, then the rest by start; days on the engine grid
  const acts = (project && project.activities) || [];
  const rows: SimpleCompareRow[] = acts
    .filter(a => now && lev && now.S && lev.S && a.id in now.S && a.id in lev.S)
    .map(a => ({ id: a.id, name: a.name || a.id, s0: now!.S![a.id], f0: now!.F![a.id], s1: lev!.S![a.id], f1: lev!.F![a.id], moved: lev!.S![a.id] - now!.S![a.id] }));
  rows.sort((x, y) => Number(Math.abs(y.moved) > 0) - Number(Math.abs(x.moved) > 0) || x.s0 - y.s0 || String(x.id).localeCompare(String(y.id)));
  return rows.slice(0, limit);
}
