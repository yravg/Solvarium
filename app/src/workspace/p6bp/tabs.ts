// P6 Activity Details registry. These ids are the Activity Details panel only.
export interface ActivityDetailTab {
  id: string;
  icon: string;
  body: string;
  grid?: boolean;
  hidden?: boolean;
}

export interface ActivityTabMenuState {
  hide: boolean;
  customize: boolean;
  columns: boolean;
  grid: string;
}

export const ACTIVITY: ActivityDetailTab[] = [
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
  { id: 'value', icon: 'trend', body: 'value' },
  { id: 'tasks', icon: 'check', hidden: true, body: 'tasks' },
  { id: 'cmdocs', icon: 'doc', hidden: true, body: 'cmdocs' },
];

export const DEFAULT_DISPLAY: string[] = ['preds', 'succs', 'resources', 'general', 'status'];
export const P6_DEFAULT: string[] = ['general', 'status', 'resources', 'preds', 'succs'];
export const P6_ACTIVE = 'general';

export function isP6Tab(id: string): boolean {
  return ACTIVITY.some(t => t.id === id);
}

export function dockStrip(display?: string[] | null): string[] {
  const act: string[] = [];
  for (const id of display || DEFAULT_DISPLAY) if (isP6Tab(id) && !act.includes(id)) act.push(id);
  return act;
}

export function displayOf(raw: unknown): string[] {
  const known = new Set(ACTIVITY.map(t => t.id));
  if (!Array.isArray(raw)) return DEFAULT_DISPLAY.slice();
  const out: string[] = [];
  for (const id of raw) if (typeof id === 'string' && known.has(id) && !out.includes(id)) out.push(id);
  return out.slice(0, 24);
}

export function iconOf(id: string): string {
  const a = ACTIVITY.find(t => t.id === id);
  return (a && a.icon) || 'doc';
}

const TAB_KEYS: Record<string, string> = {
  general: 'ws.p6bp.tab_general', status: 'ws.p6bp.tab_status', resources: 'ws.p6bp.tab_resources', preds: 'ws.p6bp.tab_preds', succs: 'ws.p6bp.tab_succs',
  codes: 'ws.p6bp.tab_codes', discussion: 'ws.p6bp.tab_discussion', expenses: 'ws.p6bp.tab_expenses', feedback: 'ws.p6bp.tab_feedback', notebook: 'ws.p6bp.tab_notebook',
  relationships: 'ws.p6bp.tab_relationships', risks: 'ws.p6bp.tab_risks', steps: 'ws.p6bp.tab_steps', summary: 'ws.p6bp.tab_summary', udf: 'ws.p6bp.tab_udf',
  wpdocs: 'ws.p6bp.tab_wpdocs', tasks: 'ws.p6bp.tab_tasks', cmdocs: 'ws.p6bp.tab_cmdocs',
};
export function tabKey(id: string): string {
  return TAB_KEYS[id] || ('ws.bp.tab_' + id);
}

export function isActivityDock(id: string): boolean {
  return isP6Tab(id);
}

export function bodyOf(id: string): string {
  const a = ACTIVITY.find(t => t.id === id);
  return (a && a.body) || '';
}

export function menuFor(id: string): ActivityTabMenuState {
  const grid = ACTIVITY.find(t => t.id === id && t.grid);
  return { hide: true, customize: true, columns: !!grid, grid: grid ? id : '' };
}

export function headerLocked(project: Record<string, any> | null | undefined, ids: string[] | null | undefined): boolean {
  if (!ids || ids.length !== 1) return true;
  return !(project && (project.activities || []).some((a: any) => a.id === ids[0]));
}

export function projectShort(project: Record<string, any> | null | undefined): string {
  if (!project) return '';
  return String(project.code || project.shortName || project.name || '');
}

export function neighborActivity(rows: Array<Record<string, any>> | null | undefined, id: string, dir: number): string | null {
  const ids: string[] = [];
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
