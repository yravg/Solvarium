// Navigator model (U03): the WBS and the OBS (who does the work) as a tree of groups and activities, with counts and critical marks,
// a filter, expand / collapse all, the re-parent edit for a dragged activity, and the recent-items list. Pure: no React, no engine.
// WBS paths use ' / ' as the level separator (the Gantt's groupKeyOf / levelOf use the same). OBS groups an activity under the resource
// it uses most (analysis/gantt/filters.ts groupKeyOf 'obs'), named by the resource.
import { wbsLabel, sortWbsPaths } from '../../analysis/gantt/filters.ts';

export interface NavTreeGroup {
  key: string;
  kind: 'group';
  label: string;
  path: string;
  parent: NavTreeGroup | null;
  kids: NavTreeGroup[];
  acts: string[];
  n: number;
  crit: number;
  w: number;
  pw: number;
  pct?: number;
}

export interface NavTreeAct {
  key: string;
  kind: 'act';
  label: string;
  id: string;
  parent: NavTreeGroup;
  crit: boolean;
  milestone: boolean;
}

export interface NavTree {
  root: NavTreeGroup;
  groups: Map<string, NavTreeGroup>;
  acts: Map<string, NavTreeAct>;
  structure: string;
}

export const SEP = ' / ';
export const ROOT = '·root';

const mainRes = (a: any): string | null => Object.keys(a.req || {}).sort((x, y) => (a.req[y] || 0) - (a.req[x] || 0) || x.localeCompare(y))[0] || null;
const resName = (p: any, id: string): string => { const r = (p.resources || []).find((x: any) => x.id === id); return r && r.name ? r.name : id; };
const actPct = (a: any): number => {
  const p = a.p6 && a.p6.phys != null ? +a.p6.phys : +a.pct;
  return Number.isFinite(p) ? Math.max(0, Math.min(100, p)) : 0;
};

// structure: 'wbs' | 'obs'. critical: Set of critical activity ids (the profile's own: Spider CPM, RSC plan or the day grid).
// Returns { root, groups: Map(key -> node), acts: Map(id -> node) }; node = { key, kind, label, path, parent, kids: [], acts: [ids], n, crit }
// where n / crit count activities (milestones included) of the whole subtree.
export function buildTree(project: any, structure: string, critical?: Set<string>): NavTree {
  const crit = critical || new Set<string>();
  const root: NavTreeGroup = { key: ROOT, kind: 'group', label: (project && project.name) || '', path: '', parent: null, kids: [], acts: [], n: 0, crit: 0, w: 0, pw: 0 };
  const groups = new Map<string, NavTreeGroup>([[ROOT, root]]);
  const acts = new Map<string, NavTreeAct>();
  const ensure = (path: string, label?: string): NavTreeGroup => {
    if (groups.has(path)) return groups.get(path)!;
    const parts = path.split(SEP), up = parts.length > 1 ? ensure(parts.slice(0, -1).join(SEP)) : root;
    const g: NavTreeGroup = { key: path, kind: 'group', label: label || wbsLabel(project, path), path, parent: up, kids: [], acts: [], n: 0, crit: 0, w: 0, pw: 0 };
    up.kids.push(g); groups.set(path, g);
    return g;
  };
  for (const a of (project && project.activities) || []) {
    let g: NavTreeGroup;
    if (structure === 'obs') { const r = mainRes(a); g = ensure(r ? 'obs:' + r : 'obs:-', r ? resName(project, r) : 'Unassigned'); }
    else g = a.wbs ? ensure(String(a.wbs)) : ensure('Other');
    g.acts.push(a.id);
    const ms = (a.dur || 0) === 0, wt = Math.max(a.dur || 0, 1), pc = ms ? 0 : actPct(a);
    acts.set(a.id, { key: a.id, kind: 'act', label: a.name, id: a.id, parent: g, crit: crit.has(a.id), milestone: ms });
    for (let x: NavTreeGroup | null = g; x; x = x.parent) { x.n++; x.w += wt; x.pw += wt * pc; if (crit.has(a.id)) x.crit++; }
  }
  for (const node of groups.values()) node.pct = node.w ? Math.round(node.pw / node.w) : 0;
  if (structure !== 'obs') for (const node of groups.values()) { const at = new Map(node.kids.map(k => [k.key, k])); node.kids = sortWbsPaths(project, [...at.keys()]).map((k: string) => at.get(k)!); }
  return { root, groups, acts, structure };
}

// Activities that sit on a day a resource they use is over its cap. plan is displayData ({ S, F, usage, makespan }).
export function overActs(project: any, plan: any): any[] {
  const out: any[] = [];
  if (!plan || !plan.usage || !plan.S || !project) return out;
  const daysOf = new Map<string, number[]>();
  for (const r of project.resources || []) {
    const u = plan.usage[r.id];
    if (!u || !(r.cap > 0)) continue;
    const days: number[] = [];
    const n = Math.min(u.length, (plan.makespan | 0) + 1);
    for (let t = 0; t < n; t++) if (u[t] > r.cap) days.push(t);
    if (days.length) daysOf.set(r.id, days);
  }
  if (!daysOf.size) return out;
  const overlaps = (a: any, rid: string): boolean => {
    if (!((a.req || {})[rid] > 0)) return false;
    const s = plan.S[a.id], f = plan.F[a.id];
    if (s == null || f == null) return false;
    for (const t of daysOf.get(rid)!) { if (t >= f) break; if (t >= s) return true; }
    return false;
  };
  for (const a of project.activities || []) for (const rid of daysOf.keys()) if (overlaps(a, rid)) { out.push(a); break; }
  return out;
}

// Group keys that hold such an activity.
export function overKeys(project: any, structure: string, plan: any): Set<string> {
  const out = new Set<string>();
  for (const a of overActs(project, plan)) {
    if (structure === 'obs') { const r = mainRes(a); out.add(r ? 'obs:' + r : 'obs:-'); }
    else { let path = a.wbs ? String(a.wbs) : 'Other'; while (path) { out.add(path); const i = path.lastIndexOf(SEP); path = i < 0 ? '' : path.slice(0, i); } }
  }
  return out;
}

const norm = (s: unknown): string => String(s || '').toLowerCase();

// id -> does the activity match the filter text (name, id or resource name); an empty filter matches all.
function matcher(project: any, filter?: string): (id: string) => boolean {
  const q = norm(filter).trim();
  const byId = new Map<string, any>(((project && project.activities) || []).map((a: any) => [a.id, a]));
  return (id: string): boolean => {
    if (!q) return true;
    const a = byId.get(id); if (!a) return false;
    const res = Object.keys(a.req || {}).map(r => resName(project, r) + ' ' + r).join(' ');
    return norm(a.name).includes(q) || norm(a.id).includes(q) || norm(res).includes(q);
  };
}

// The header count: activities in `ids` (null = every one) that match the filter text. Follows the Gantt focus (scope, quick chips) and the search.
export function visibleCount(project: any, ids: string[] | null | undefined, filter?: string): number {
  const hit = matcher(project, filter), all: string[] = ((project && project.activities) || []).map((a: any) => a.id);
  const pool = ids ? new Set(ids) : null;
  return all.filter(id => (!pool || pool.has(id)) && hit(id)).length;
}

// Rows to draw, in order. collapsed: { [groupKey]: true } (an absent key is open). A filter matches an activity's name, id or resource
// name; matching branches are shown open, everything else is hidden. Returns { rows, matches }.
export function flatten(tree: NavTree, project: any, { collapsed = {}, filter = '' }: { collapsed?: Record<string, boolean>; filter?: string } = {}): { rows: any[]; matches: number } {
  const q = norm(filter).trim(), hit = matcher(project, filter);
  let matches = 0;
  const walk = (g: NavTreeGroup, depth: number): any[] => {
    const open = q ? true : !collapsed[g.key];
    const kids: any[] = [];
    for (const k of g.kids) kids.push(...walk(k, depth + 1));
    const own = g.acts.filter(hit);
    if (q && !own.length && !kids.length) return [];
    const row = { type: 'group', key: g.key, depth, label: g.label, n: g.n, crit: g.crit, pct: g.pct || 0, open, hasKids: g.kids.length + g.acts.length > 0, path: g.path };
    if (!open) return [row];
    matches += own.length;
    return [row, ...kids, ...own.map(id => { const t = tree.acts.get(id)!; return { type: 'act', key: id, depth: depth + 1, label: t.label, id, crit: t.crit, milestone: t.milestone }; })];
  };
  const rows = walk(tree.root, 0);
  return { rows, matches };
}

// Fold every group at `level` or deeper (the phases are level 1): level 1 is "collapse all", level 2 keeps the phases open.
const levelOfGroup = (g: NavTreeGroup): number => { let n = 0; for (let x = g; x.parent; x = x.parent) n++; return n; };
export const collapseAll = (tree: NavTree, level = 1): Record<string, boolean> => { const o: Record<string, boolean> = {}; for (const [k, g] of tree.groups) if (k !== ROOT && (g.kids.length || g.acts.length) && levelOfGroup(g) >= level) o[k] = true; return o; };
export const expandAll = (): Record<string, boolean> => ({});

// Dragging activity rows onto a WBS group: the edited project with those activities moved to that group's path (undefined when nothing changes).
// Only the WBS structure re-parents (a resource group is not a place an activity "lives"); the root takes them out of any phase.
export function reparent(project: any, ids: string[], targetPath: string | null | undefined): { project: any; moved: number } | null {
  const set = new Set(ids);
  if (!set.size || targetPath == null || String(targetPath).startsWith('obs:')) return null;
  const to = targetPath === '' || targetPath === ROOT ? null : String(targetPath);
  let changed = 0;
  const activities = project.activities.map((a: any) => {
    if (!set.has(a.id) || (a.wbs || null) === to) return a;
    changed++;
    const { wbs, ...rest } = a; void wbs;
    return to ? { ...rest, wbs: to } : rest;
  });
  return changed ? { project: { ...project, activities }, moved: changed } : null;
}

export const RECENT_MAX = 12;
// Recent items: activities the user selected and views / screens they opened, newest first, one entry per kind+id.
export function pushRecentItem(list: any[] | null | undefined, item: any, now = Date.now(), max = RECENT_MAX): any[] {
  if (!item || !item.kind || item.id == null) return list || [];
  return [{ ...item, at: now }, ...(list || []).filter(x => !(x.kind === item.kind && x.id === item.id))].slice(0, max);
}
export function ago(ms: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return s + ' s';
  const m = Math.round(s / 60); if (m < 60) return m + ' min';
  const h = Math.round(m / 60); return h < 48 ? h + ' h' : Math.round(h / 24) + ' d';
}

// A name for "Save current view": trimmed, and numbered when the user already has one with that name.
export function nextViewName(existing: string[], wanted?: string): string {
  const base = String(wanted || '').trim() || 'My view';
  if (!existing.includes(base)) return base;
  let n = 2; while (existing.includes(base + ' ' + n)) n++;
  return base + ' ' + n;
}
