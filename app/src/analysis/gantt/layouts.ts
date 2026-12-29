// Gantt layouts (SPG-30 / F53, F54). A layout is a named bundle of every display setting.
// Phase 1: per user, keyed by (owner, project), handed to a colleague as JSON.
// Phase 2 (F54): project-scope layouts live with the project; admins publish, rename and retire them;
// users copy one into their own and edit the copy. Every record carries `owner` and `scope`
// ('user' | 'project') from day one, so phase 1 data needs no conversion.
import { DEFAULT_SETTINGS, normalizeSettings } from './settings.js';
import { evaAvailable } from './progress.ts';
export { DEFAULT_SETTINGS, normalizeSettings };

export type LayoutScope = 'user' | 'project';

export interface LayoutStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export interface GanttLayoutRecord {
  id: string;
  name: string;
  owner: string;
  scope: LayoutScope;
  project: string;
  builtin?: boolean;
  retired?: boolean;
  ext?: string | boolean;
  settings: Record<string, unknown>;
  savedAt: number;
  [key: string]: unknown;
}

export interface MakeLayoutInput {
  name?: string;
  settings?: Record<string, unknown>;
  owner: string;
  project?: string;
  scope?: LayoutScope;
  id?: string;
}

export interface LayoutProjectLike {
  activities?: Array<{ wbs?: string; codes?: unknown[]; cost?: number; dur?: number; req?: Record<string, number>; reqRaw?: Record<string, number> }>;
  resources?: Array<{ id: string; rate?: number }>;
}

export const LAYOUT_FORMAT = 'schedmate.gantt.layout';
export const STORE_KEY = 'schedmate.gantt.layouts.v1';
/** Only an owner/admin of the project may write project-scope layouts (projects/role.ts: owner). */
export const canPublish = (role: string | undefined): boolean => role === 'owner' || role === 'admin';

let seq = 0;
const newId = (): string => 'L' + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6);

export function makeLayout({ name, settings, owner, project, scope = 'user', id }: MakeLayoutInput): GanttLayoutRecord {
  if (!owner) throw new Error('a layout needs an owner');
  return { id: id || newId(), name: String(name || 'Layout').trim() || 'Layout', owner, scope, project: project || '', settings: normalizeSettings(settings), savedAt: Date.now() };
}

const BUILTIN: Array<[string, string, Record<string, unknown>]> = [
  ['b:planner', 'Planner (CPM)', { floatKind: 'tf', showCompared: true }],
  ['b:critical', 'Critical path', { colorPreset: 'criticality', drivingBold: true, longestPath: true, showAlap: true, labelFields: ['name', 'dur', 'tf'] }],
  // more critical path views (owner request 2026-10-10): display settings only, 'b:critical' above stays as it was
  ['b:critical-driving', 'Critical path: driving links only', { colorPreset: 'criticality', links: true, linkDrivingOnly: true, drivingBold: true, longestPath: true, labelFields: ['name', 'tf'] }],
  ['b:critical-float', 'Critical and near-critical (by float)', { colorPreset: 'float', sortKey: 'tf', sortDir: 'asc', floatKind: 'tf', labelFields: ['name', 'tf', 'ff'] }],
  ['b:critical-wbs', 'Critical path by WBS', { colorPreset: 'criticality', structure: 'wbs', wbs: true, expandLevel: 1, groupInsight: 'critical', groupTint: true, showGroupBars: true, labelFields: ['name', 'tf'] }],
  ['b:critical-resource', 'Critical path with resources', { colorPreset: 'criticality', drivingBold: true, longestPath: true, panels: ['workload'], histAvail: true, highlightOver: true, labelFields: ['name', 'res', 'tf'] }],
  ['b:critical-logic', 'Critical path: logic of the selected activity', { colorPreset: 'criticality', links: true, linkBeam: true, drivingBold: true, labelFields: ['name', 'dur', 'tf'], tipFields: ['id', 'name', 'es', 'ls', 'tf', 'ff', 'drv'] }],
  ['b:progress', 'Progress update', { progressField: 'phys', twoTone: true, labelFields: ['name', 'pct'] }],
  ['b:resource', 'Resource loading', { panels: ['workload'], histAvail: true, colorPreset: 'resource' }],
  ['b:baseline', 'Baseline comparison', { showCompared: true, showOnlyInCompared: true, compareKey: 'baseline', labelFields: ['name', 'sd', 'fd'] }],
];
export const builtinLayouts = (): GanttLayoutRecord[] => BUILTIN.map(([id, name, settings]) => ({ id, name, owner: 'system', scope: 'project', project: '', builtin: true, settings: normalizeSettings(settings), savedAt: 0 }));

function readAll(store: LayoutStorageLike | null | undefined): GanttLayoutRecord[] {
  try { const j = JSON.parse(store!.getItem(STORE_KEY) || '[]'); return Array.isArray(j) ? (j as GanttLayoutRecord[]) : []; } catch { return []; }
}
const writeAll = (store: LayoutStorageLike | null | undefined, list: GanttLayoutRecord[]): void => store!.setItem(STORE_KEY, JSON.stringify(list));

/** What one user sees in one project: built-ins, their own, and the project's published layouts. Never another user's. */
export function listLayouts(store: LayoutStorageLike | null | undefined, { user, project }: { user: string; project?: string }): GanttLayoutRecord[] {
  // PLG-010: a layout an extension installed (`ext`) shows in every project of its owner
  const mine = readAll(store).filter(l => l && (l.project === (project || '') || l.ext) && !l.retired && ((l.scope === 'user' && l.owner === user) || l.scope === 'project'));
  return [...builtinLayouts(), ...mine.map(l => ({ ...l, settings: normalizeSettings(l.settings) }))];
}
/** Admin view: every project-scope layout including retired ones. */
export const listShared = (store: LayoutStorageLike | null | undefined, { project }: { project?: string }): GanttLayoutRecord[] =>
  readAll(store).filter(l => l && l.scope === 'project' && l.project === (project || ''));

export interface GanttLayoutInput {
  id?: string;
  name?: string;
  owner?: string;
  scope?: LayoutScope | string;
  project?: string;
  builtin?: boolean;
  retired?: boolean;
  ext?: string | boolean;
  settings?: Record<string, unknown>;
  savedAt?: number;
  [key: string]: unknown;
}

/** Save (insert or replace by id). Users replace only their own; project scope needs an admin role. */
export function saveLayout(store: LayoutStorageLike | null | undefined, layout: GanttLayoutInput, { role = 'editor' }: { role?: string } = {}): GanttLayoutRecord {
  if (layout.builtin) throw new Error('built-in layouts cannot be overwritten; save as new');
  if (layout.scope !== 'user' && layout.scope !== 'project') throw new Error('unknown layout scope');
  if (layout.scope === 'project' && !canPublish(role)) throw new Error('only admins can save shared layouts');
  const all = readAll(store);
  const rec: GanttLayoutRecord = { ...layout, id: layout.id || newId(), name: String(layout.name || 'Layout'), owner: layout.owner || '', scope: layout.scope, project: layout.project || '', settings: normalizeSettings(layout.settings), savedAt: Date.now() };
  const i = all.findIndex(l => l.id === rec.id);
  if (i >= 0) {
    if (all[i].scope === 'user' && all[i].owner !== rec.owner) throw new Error('not your layout');
    if (all[i].scope === 'project' && !canPublish(role)) throw new Error('a shared layout cannot be edited in place by a non-admin; copy it first');
    all[i] = rec;
  } else all.push(rec);
  writeAll(store, all);
  return rec;
}

export function deleteLayout(store: LayoutStorageLike | null | undefined, id: string, user: string): boolean {
  const all = readAll(store), keep = all.filter(l => !(l.id === id && l.owner === user && l.scope === 'user'));
  writeAll(store, keep);
  return keep.length !== all.length;
}

/** Admin: publish the given settings as a shared layout of the project. */
export function publishLayout(
  store: LayoutStorageLike | null | undefined,
  { name, settings, owner, project }: MakeLayoutInput,
  { role }: { role?: string },
): GanttLayoutRecord {
  return saveLayout(store, makeLayout({ name, settings, owner, project, scope: 'project' }), { role });
}
const editShared = (
  store: LayoutStorageLike | null | undefined,
  id: string,
  role: string | undefined,
  fn: (layout: GanttLayoutRecord) => GanttLayoutRecord,
): GanttLayoutRecord => {
  if (!canPublish(role)) throw new Error('only admins can change shared layouts');
  const all = readAll(store), i = all.findIndex(l => l.id === id && l.scope === 'project');
  if (i < 0) throw new Error('shared layout not found');
  all[i] = fn({ ...all[i] }); writeAll(store, all); return all[i];
};
export const renameShared = (store: LayoutStorageLike | null | undefined, id: string, name: string, { role }: { role?: string }): GanttLayoutRecord =>
  editShared(store, id, role, l => ({ ...l, name: String(name || l.name).trim() || l.name, savedAt: Date.now() }));
/** Retiring hides it from every dropdown; users' copies are separate records and stay. */
export const retireShared = (store: LayoutStorageLike | null | undefined, id: string, { role }: { role?: string }): GanttLayoutRecord =>
  editShared(store, id, role, l => ({ ...l, retired: true, savedAt: Date.now() }));
/** A user copies a shared layout into their own (new id, owner = user, scope 'user') and edits the copy. */
export function copyToUser(store: LayoutStorageLike | null | undefined, layout: GanttLayoutInput, { user, project }: { user: string; project?: string }): GanttLayoutRecord {
  return saveLayout(store, makeLayout({ name: (layout.name || 'Layout') + ' (copy)', settings: layout.settings, owner: user, project, scope: 'user' }));
}

export function exportLayout(layout: GanttLayoutInput): string {
  return JSON.stringify({ format: LAYOUT_FORMAT, version: 1, name: layout.name, owner: layout.owner, scope: layout.scope, settings: normalizeSettings(layout.settings) }, null, 2);
}

/** Settings of a layout this project's data cannot honour (the import names them instead of dropping silently). */
export function unsupportedSettings(settings: Record<string, unknown>, project: LayoutProjectLike | null | undefined): string[] {
  const out: string[] = [], acts = (project && project.activities) || [], res = (project && project.resources) || [];
  if (settings.progressField === 'eva' && !evaAvailable({ activities: acts, resources: res })) out.push('EVA % fill (cost not set up)');
  if (settings.structure === 'code' && !acts.some(a => (a.codes || []).length)) out.push('code structure (no activity codes)');
  if (settings.structure === 'wbs' && !acts.some(a => a.wbs)) out.push('WBS structure (no WBS)');
  if (settings.filterRes && !res.some(r => r.id === settings.filterRes)) out.push('resource filter ' + String(settings.filterRes));
  if (settings.panelRes && !res.some(r => r.id === settings.panelRes)) out.push('workload resource ' + String(settings.panelRes));
  return out;
}

/** Import a colleague's file: it becomes the importer's own layout (new id, owner = importer, scope 'user'). */
export function importLayout(store: LayoutStorageLike | null | undefined, text: string, { user, project }: { user: string; project?: string }): GanttLayoutRecord {
  let j: { format?: string; name?: string; settings?: Record<string, unknown> };
  try { j = JSON.parse(text); } catch { throw new Error('not a layout file (invalid JSON)'); }
  if (!j || j.format !== LAYOUT_FORMAT) throw new Error('not a Solvarium Gantt layout file');
  return saveLayout(store, makeLayout({ name: j.name, settings: j.settings, owner: user, project, scope: 'user' }));
}
