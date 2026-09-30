// Gantt layouts (SPG-30 / F53). A layout is a named bundle of display settings.
// Phase 1: per user, keyed by (owner, project), handed to a colleague as JSON.
// Every record carries `owner` and `scope` ('user' | 'project') from day one so the shared
// project layouts of phase 2 (F54 admin portal) need no data conversion.
export const LAYOUT_FORMAT = 'schedmate.gantt.layout';
export const STORE_KEY = 'schedmate.gantt.layouts.v1';
export const LINK_STYLES = ['spider', 'p6'];
export const PROGRESS_FIELDS = ['phys', 'dur', 'eva'];

/** Settings a fresh layout starts from: Spider arrows (SPG-13), physical % fill (SPG-10). */
export const DEFAULT_SETTINGS = Object.freeze({ linkStyle: 'spider', progressField: 'phys', zoom: 'week', links: null, twoTone: false });

/** Force every setting into its allowed range; unknown keys are kept (later cards add theirs). */
export function normalizeSettings(s) {
  const o = { ...DEFAULT_SETTINGS, ...(s && typeof s === 'object' ? s : {}) };
  if (!LINK_STYLES.includes(o.linkStyle)) o.linkStyle = DEFAULT_SETTINGS.linkStyle;
  if (!PROGRESS_FIELDS.includes(o.progressField)) o.progressField = DEFAULT_SETTINGS.progressField;
  return o;
}

let seq = 0;
const newId = () => 'L' + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6);

export function makeLayout({ name, settings, owner, project, scope = 'user', id }) {
  if (!owner) throw new Error('a layout needs an owner');
  return { id: id || newId(), name: String(name || 'Layout').trim() || 'Layout', owner, scope, project: project || '', settings: normalizeSettings(settings), savedAt: Date.now() };
}

const BUILTIN = [
  ['b:planner', 'Planner (CPM)', {}],
  ['b:critical', 'Critical path', {}],
  ['b:progress', 'Progress update', { progressField: 'phys' }],
  ['b:resource', 'Resource loading', {}],
  ['b:baseline', 'Baseline comparison', {}],
];
export const builtinLayouts = () => BUILTIN.map(([id, name, settings]) => ({ id, name, owner: 'system', scope: 'project', project: '', builtin: true, settings: normalizeSettings(settings), savedAt: 0 }));

function readAll(store) {
  try { const j = JSON.parse(store.getItem(STORE_KEY) || '[]'); return Array.isArray(j) ? j : []; } catch { return []; }
}
const writeAll = (store, list) => store.setItem(STORE_KEY, JSON.stringify(list));

/** Layouts one user sees in one project: their own, plus project-scoped ones (phase 2). Never another user's. */
export function listLayouts(store, { user, project }) {
  const mine = readAll(store).filter(l => l && ((l.scope === 'user' && l.owner === user) || l.scope === 'project') && l.project === (project || ''));
  return [...builtinLayouts(), ...mine.map(l => ({ ...l, settings: normalizeSettings(l.settings) }))];
}

/** Save (insert or replace by id). Only the owner replaces a user layout; project scope needs the admin portal (F54). */
export function saveLayout(store, layout) {
  if (layout.builtin) throw new Error('built-in layouts cannot be overwritten; save as new');
  if (layout.scope !== 'user') throw new Error('only user-scope layouts can be saved before the admin portal exists');
  const all = readAll(store);
  const rec = { ...layout, settings: normalizeSettings(layout.settings), savedAt: Date.now() };
  const i = all.findIndex(l => l.id === rec.id);
  if (i >= 0) { if (all[i].owner !== rec.owner) throw new Error('not your layout'); all[i] = rec; } else all.push(rec);
  writeAll(store, all);
  return rec;
}

export function deleteLayout(store, id, user) {
  const all = readAll(store), keep = all.filter(l => !(l.id === id && l.owner === user && l.scope === 'user'));
  writeAll(store, keep);
  return keep.length !== all.length;
}

export function exportLayout(layout) {
  const { name, settings } = layout;
  return JSON.stringify({ format: LAYOUT_FORMAT, version: 1, name, owner: layout.owner, scope: layout.scope, settings: normalizeSettings(settings) }, null, 2);
}

/** Import a colleague's file: it becomes the importer's own layout (new id, owner = importer, scope 'user'). */
export function importLayout(store, text, { user, project }) {
  let j; try { j = JSON.parse(text); } catch { throw new Error('not a layout file (invalid JSON)'); }
  if (!j || j.format !== LAYOUT_FORMAT) throw new Error('not a SchedMate Gantt layout file');
  return saveLayout(store, makeLayout({ name: j.name, settings: j.settings, owner: user, project, scope: 'user' }));
}
