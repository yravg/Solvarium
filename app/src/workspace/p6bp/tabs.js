// P6 Activity Details registry (wave W1). The shell keeps the twelve dock ids it already stores
// (pred, succ, assign, resources = the histogram, …) so a saved layout and test:ws-w2 stay valid.
// canonTab is the P6 id (resources on a stored "resources" means the histogram). dockOf maps either spelling onto the id the body already switches on.

export const ACTIVITY = [
  { id: 'general', icon: 'info', body: 'general' },
  { id: 'status', icon: 'check', body: 'status' },
  { id: 'resources', icon: 'users', body: 'assign', grid: true },
  { id: 'preds', icon: 'predin', body: 'pred', grid: true },
  { id: 'succs', icon: 'succout', body: 'succ', grid: true },
  { id: 'codes', icon: 'tag', body: 'codes' },
  { id: 'discussion', icon: 'note', body: 'discussion' },
  { id: 'expenses', icon: 'trend', body: 'expenses', grid: true },
  { id: 'feedback', icon: 'alert', body: 'feedback' },
  { id: 'notebook', icon: 'note', body: 'notebook' },
  { id: 'relationships', icon: 'route', body: 'relationships' },
  { id: 'risks', icon: 'alert', body: 'risks' },
  { id: 'steps', icon: 'check', body: 'steps' },
  { id: 'summary', icon: 'doc', body: 'summary' },
  { id: 'udf', icon: 'sliders', body: 'udf' },
  { id: 'wpdocs', icon: 'doc', body: 'wpdocs' },
  { id: 'tasks', icon: 'check', hidden: true, body: 'tasks' },
  { id: 'cmdocs', icon: 'doc', hidden: true, body: 'cmdocs' },
];

// The five activity tabs the dock already shows, in today's order. Customize > Default uses P6_DEFAULT instead.
export const DEFAULT_DISPLAY = ['preds', 'succs', 'resources', 'general', 'status'];
export const P6_DEFAULT = ['general', 'status', 'resources', 'preds', 'succs'];
export const P6_ACTIVE = 'general';
export const PROJECT_DOCK = ['problems', 'log', 'report', 'resources', 'eva', 'console', 'notes'];

const ALIAS = { pred: 'preds', succ: 'succs', assign: 'resources', resources: 'histogram', general: 'general', status: 'status' };
const P6_DOCK = { preds: 'pred', succs: 'succ', resources: 'assign' };
const PROJECT_ICON = { problems: 'alert', log: 'history', report: 'doc', resources: 'bars', eva: 'trend', console: 'term', notes: 'note' };

export function canonTab(id) {
  return Object.prototype.hasOwnProperty.call(ALIAS, id) ? ALIAS[id] : id;
}

// A P6 activity id as stored in the display list (resources = the activity tab, not the histogram).
export function dockOfP6(id) {
  return P6_DOCK[id] || id;
}

// Any stored id (old dock id, new P6 id, or histogram) onto the id the shell paints.
export function dockOf(id) {
  const c = canonTab(id);
  if (c === 'histogram') return 'resources';
  return P6_DOCK[c] || c;
}

export function p6OfDock(dock) {
  if (dock === 'pred') return 'preds';
  if (dock === 'succ') return 'succs';
  if (dock === 'assign') return 'resources';
  if (dock === 'resources') return 'histogram';
  return dock;
}

export function dockIds() {
  const ids = ['pred', 'succ', 'assign', 'general', 'status', ...PROJECT_DOCK];
  for (const t of ACTIVITY) { const d = dockOfP6(t.id); if (!ids.includes(d)) ids.push(d); }
  return ids;
}

export function dockStrip(display) {
  const act = [];
  for (const id of display || DEFAULT_DISPLAY) { const d = dockOfP6(id); if (!act.includes(d)) act.push(d); }
  return [...act, ...PROJECT_DOCK];
}

export function displayOf(raw) {
  const known = new Set(ACTIVITY.map(t => t.id));
  if (!Array.isArray(raw)) return DEFAULT_DISPLAY.slice();
  const out = [];
  for (const id of raw) if (typeof id === 'string' && known.has(id) && !out.includes(id)) out.push(id);
  return out.slice(0, 24);
}

export function iconOf(dock) {
  const p6 = p6OfDock(dock);
  const a = ACTIVITY.find(t => t.id === p6);
  if (a) return a.icon;
  return PROJECT_ICON[dock] || 'doc';
}

const TAB_KEYS = {
  general: 'ws.p6bp.tab.general', status: 'ws.p6bp.tab.status', resources: 'ws.p6bp.tab.resources', preds: 'ws.p6bp.tab.preds', succs: 'ws.p6bp.tab.succs',
  codes: 'ws.p6bp.tab.codes', discussion: 'ws.p6bp.tab.discussion', expenses: 'ws.p6bp.tab.expenses', feedback: 'ws.p6bp.tab.feedback', notebook: 'ws.p6bp.tab.notebook',
  relationships: 'ws.p6bp.tab.relationships', risks: 'ws.p6bp.tab.risks', steps: 'ws.p6bp.tab.steps', summary: 'ws.p6bp.tab.summary', udf: 'ws.p6bp.tab.udf',
  wpdocs: 'ws.p6bp.tab.wpdocs', tasks: 'ws.p6bp.tab.tasks', cmdocs: 'ws.p6bp.tab.cmdocs',
};
export function tabKey(dock) {
  return TAB_KEYS[p6OfDock(dock)] || ('ws.bp.tab_' + dock);
}

export function isActivityDock(dock) {
  return ACTIVITY.some(t => t.id === p6OfDock(dock));
}

// The BottomBody branch for this dock tab, or '' when the tab has no body yet.
export function bodyOf(dock) {
  const p6 = p6OfDock(dock);
  const a = ACTIVITY.find(t => t.id === p6);
  if (a) return a.body || '';
  return PROJECT_DOCK.includes(dock) ? dock : '';
}

export function menuFor(dock) {
  const p6 = p6OfDock(dock);
  const grid = ACTIVITY.find(t => t.id === p6 && t.grid);
  return { hide: true, customize: true, columns: !!grid, grid: grid ? p6 : '' };
}

export function headerLocked(project, ids) {
  if (!ids || ids.length !== 1) return true;
  return !(project && (project.activities || []).some(a => a.id === ids[0]));
}

export function projectShort(project) {
  if (!project) return '';
  return String(project.code || project.shortName || project.name || '');
}

// rows: Gantt table rows in visible order ({ aid, isGroup, isAsg, wbs }). dir -1 / +1.
export function neighborActivity(rows, id, dir) {
  const ids = [];
  for (const r of rows || []) {
    if (!r || r.isGroup || r.isAsg || r.wbs || r.kind === 'wbs') continue;
    const aid = r.aid || r.id;
    if (aid) ids.push(aid);
  }
  const i = ids.indexOf(id);
  if (i < 0) return null;
  const j = i + (dir < 0 ? -1 : 1);
  return j >= 0 && j < ids.length ? ids[j] : null;
}
