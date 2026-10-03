// Navigator model (U03): the WBS and the OBS (who does the work) as a tree of groups and activities, with counts and critical marks,
// a filter, expand / collapse all, the re-parent edit for a dragged activity, and the recent-items list. Pure: no React, no engine.
// WBS paths use ' / ' as the level separator (the Gantt's groupKeyOf / levelOf use the same). OBS groups an activity under the resource
// it uses most (analysis/gantt/filters.js groupKeyOf 'obs'), named by the resource.
export const SEP = ' / ';
export const ROOT = '·root';

const mainRes = (a) => Object.keys(a.req || {}).sort((x, y) => (a.req[y] || 0) - (a.req[x] || 0) || x.localeCompare(y))[0] || null;
const resName = (p, id) => { const r = (p.resources || []).find(x => x.id === id); return r && r.name ? r.name : id; };

// structure: 'wbs' | 'obs'. critical: Set of critical activity ids (the profile's own: Spider CPM, RSC plan or the day grid).
// Returns { root, groups: Map(key -> node), acts: Map(id -> node) }; node = { key, kind, label, path, parent, kids: [], acts: [ids], n, crit }
// where n / crit count activities (milestones included) of the whole subtree.
export function buildTree(project, structure, critical) {
  const crit = critical || new Set();
  const root = { key: ROOT, kind: 'group', label: (project && project.name) || '', path: '', parent: null, kids: [], acts: [], n: 0, crit: 0 };
  const groups = new Map([[ROOT, root]]);
  const acts = new Map();
  const ensure = (path, label) => {
    if (groups.has(path)) return groups.get(path);
    const parts = path.split(SEP), up = parts.length > 1 ? ensure(parts.slice(0, -1).join(SEP)) : root;
    const g = { key: path, kind: 'group', label: label || parts[parts.length - 1], path, parent: up, kids: [], acts: [], n: 0, crit: 0 };
    up.kids.push(g); groups.set(path, g);
    return g;
  };
  for (const a of (project && project.activities) || []) {
    let g;
    if (structure === 'obs') { const r = mainRes(a); g = ensure(r ? 'obs:' + r : 'obs:-', r ? resName(project, r) : 'Unassigned'); }
    else g = a.wbs ? ensure(String(a.wbs)) : ensure('Other');
    g.acts.push(a.id);
    acts.set(a.id, { key: a.id, kind: 'act', label: a.name, id: a.id, parent: g, crit: crit.has(a.id), milestone: (a.dur || 0) === 0 });
    for (let x = g; x; x = x.parent) { x.n++; if (crit.has(a.id)) x.crit++; }
  }
  return { root, groups, acts, structure };
}

const norm = (s) => String(s || '').toLowerCase();

// Rows to draw, in order. collapsed: { [groupKey]: true } (an absent key is open). A filter matches an activity's name, id or resource
// name; matching branches are shown open, everything else is hidden. Returns { rows, matches }.
export function flatten(tree, project, { collapsed = {}, filter = '' } = {}) {
  const q = norm(filter).trim();
  const byId = new Map(((project && project.activities) || []).map(a => [a.id, a]));
  const hit = (id) => {
    if (!q) return true;
    const a = byId.get(id); if (!a) return false;
    const res = Object.keys(a.req || {}).map(r => resName(project, r) + ' ' + r).join(' ');
    return norm(a.name).includes(q) || norm(a.id).includes(q) || norm(res).includes(q);
  };
  let matches = 0;
  const walk = (g, depth) => {
    const open = q ? true : !collapsed[g.key];
    const kids = [];
    for (const k of g.kids) kids.push(...walk(k, depth + 1));
    const own = g.acts.filter(hit);
    if (q && !own.length && !kids.length) return [];
    const row = { type: 'group', key: g.key, depth, label: g.label, n: g.n, crit: g.crit, open, hasKids: g.kids.length + g.acts.length > 0, path: g.path };
    if (!open) return [row];
    matches += own.length;
    return [row, ...kids, ...own.map(id => { const t = tree.acts.get(id); return { type: 'act', key: id, depth: depth + 1, label: t.label, id, crit: t.crit, milestone: t.milestone }; })];
  };
  const rows = walk(tree.root, 0);
  return { rows, matches };
}

export const collapseAll = (tree) => { const o = {}; for (const [k, g] of tree.groups) if (k !== ROOT && (g.kids.length || g.acts.length)) o[k] = true; return o; };
export const expandAll = () => ({});

// Dragging activity rows onto a WBS group: the edited project with those activities moved to that group's path (undefined when nothing changes).
// Only the WBS structure re-parents (a resource group is not a place an activity "lives"); the root takes them out of any phase.
export function reparent(project, ids, targetPath) {
  const set = new Set(ids);
  if (!set.size || targetPath == null || String(targetPath).startsWith('obs:')) return null;
  const to = targetPath === '' || targetPath === ROOT ? null : String(targetPath);
  let changed = 0;
  const activities = project.activities.map(a => {
    if (!set.has(a.id) || (a.wbs || null) === to) return a;
    changed++;
    const { wbs, ...rest } = a; void wbs;
    return to ? { ...rest, wbs: to } : rest;
  });
  return changed ? { project: { ...project, activities }, moved: changed } : null;
}

export const RECENT_MAX = 12;
// Recent items: activities the user selected and views / screens they opened, newest first, one entry per kind+id.
export function pushRecentItem(list, item, now = Date.now(), max = RECENT_MAX) {
  if (!item || !item.kind || item.id == null) return list || [];
  return [{ ...item, at: now }, ...(list || []).filter(x => !(x.kind === item.kind && x.id === item.id))].slice(0, max);
}
export function ago(ms, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return s + ' s';
  const m = Math.round(s / 60); if (m < 60) return m + ' min';
  const h = Math.round(m / 60); return h < 48 ? h + ' h' : Math.round(h / 24) + ' d';
}

// A name for "Save current view": trimmed, and numbered when the user already has one with that name.
export function nextViewName(existing, wanted) {
  const base = String(wanted || '').trim() || 'My view';
  if (!existing.includes(base)) return base;
  let n = 2; while (existing.includes(base + ' ' + n)) n++;
  return base + ' ' + n;
}
