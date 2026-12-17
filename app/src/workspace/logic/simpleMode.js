export const KINDS = { // Simple mode (owner, 2026-12-12): chat on the left, browser-style tabs on the right; each kind names the Full view it mirrors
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
export const OPENABLE = Object.keys(KINDS).filter(k => k !== 'compare');
export const DEFAULT_TABS = ['gantt', 'res', 'reports'];
export const NARROW = 1024;

export const chatWidth = (vw) => (vw <= NARROW ? 300 : 360);
export const isModeKey = (e) => !!e && !!(e.ctrlKey || e.metaKey) && !!e.shiftKey && !e.altKey && (e.key === 'm' || e.key === 'M' || e.code === 'KeyM');
export const fullTarget = (kind) => (KINDS[kind] ? KINDS[kind].full : KINDS.gantt.full);

export function initial(on = false) {
  return { on: on === true, sample: false, sampleGen: 0, tabs: DEFAULT_TABS.map(k => ({ id: k, kind: k, by: 'user' })), active: DEFAULT_TABS[0], back: null, refs: null, hold: {}, undo: false, compare: null };
}

export function sanitize(s) { // app state is rebuilt from this on every change: unknown kinds, duplicates and a dangling active id never survive
  const base = initial(false);
  if (!s || typeof s !== 'object') return base;
  const seen = new Set();
  const tabs = (Array.isArray(s.tabs) ? s.tabs : []).filter(t => t && KINDS[t.kind] && !seen.has(t.id) && seen.add(t.id)).map(t => ({ id: String(t.id), kind: t.kind, by: t.by === 'agent' ? 'agent' : 'user' }));
  const has = (id) => tabs.some(t => t.id === id);
  const hold = {};
  for (const [k, v] of Object.entries(s.hold || {})) if (has(k) && (v === 'agent' || v === 'user')) hold[k] = v;
  return { on: s.on === true, sample: s.sample === true, sampleGen: Number.isInteger(s.sampleGen) && s.sampleGen > 0 ? s.sampleGen : 0, tabs, active: has(s.active) ? s.active : (tabs[0] ? tabs[0].id : null), back: has(s.back) ? s.back : null, refs: typeof s.refs === 'string' || typeof s.refs === 'number' ? s.refs : null, hold, undo: s.undo === true, compare: s.compare && typeof s.compare === 'object' && has('compare') ? s.compare : null };
}

export const tabOf = (s, id) => (s.tabs || []).find(t => t.id === id) || null;
export const activeTab = (s) => tabOf(s, s.active);

export function openTab(s, kind, by = 'user') { // one tab per kind: the views share the app's one schedule state, so a second copy would mirror the first
  if (!KINDS[kind]) return s;
  const have = tabOf(s, kind);
  const tabs = have ? s.tabs : [...s.tabs, { id: kind, kind, by: by === 'agent' ? 'agent' : 'user' }];
  const hold = by === 'agent' ? { ...s.hold, [kind]: 'agent' } : s.hold;
  return { ...s, tabs, active: kind, back: s.active !== kind ? s.active : s.back, hold };
}

export function closeTab(s, id) {
  const i = s.tabs.findIndex(t => t.id === id);
  if (i < 0) return s;
  const tabs = s.tabs.filter(t => t.id !== id);
  const hold = { ...s.hold }; delete hold[id];
  let active = s.active;
  if (active === id) active = s.back && tabs.some(t => t.id === s.back) ? s.back : tabs[Math.min(i, tabs.length - 1)] ? tabs[Math.min(i, tabs.length - 1)].id : null;
  return { ...s, tabs, active, back: s.back === id ? null : s.back, hold, compare: id === 'compare' ? null : s.compare, refs: s.refs };
}

export const activate = (s, id) => (tabOf(s, id) && s.active !== id ? { ...s, active: id, back: s.active } : s);
export const setHold = (s, id, who) => (tabOf(s, id) ? { ...s, hold: { ...s.hold, [id]: who === 'agent' ? 'agent' : 'user' } } : s);
export const heldByAgent = (s, id) => s.hold && s.hold[id] === 'agent';
export const toggleRefs = (s, key) => ({ ...s, refs: s.refs === key ? null : key });

export function appStateFor(kind, gantt) { // what App state shows a kind's view (the same keys Full reads, so Open in Full lands on the same view)
  const f = fullTarget(kind);
  if (!f.tab) return null;
  return f.view ? { tab: f.tab, gantt: { ...(gantt || {}), view: f.view } } : { tab: f.tab };
}

export function compareRows(project, now, lev, limit = 40) { // the activities the levelling moves first, then the rest by start; days on the engine grid
  const acts = (project && project.activities) || [];
  const rows = acts.filter(a => now && lev && now.S && lev.S && a.id in now.S && a.id in lev.S).map(a => ({ id: a.id, name: a.name || a.id, s0: now.S[a.id], f0: now.F[a.id], s1: lev.S[a.id], f1: lev.F[a.id], moved: lev.S[a.id] - now.S[a.id] }));
  rows.sort((x, y) => (Math.abs(y.moved) > 0) - (Math.abs(x.moved) > 0) || x.s0 - y.s0 || String(x.id).localeCompare(String(y.id)));
  return rows.slice(0, limit);
}
