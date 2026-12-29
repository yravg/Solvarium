// F20 selector bar and layouts: the choices the bar offers for a project (object view, structure, level, phase, time scale) with the reason
// when one is unavailable, and the layout payload. A layout is a record of the existing Gantt layout store (analysis/gantt/layouts.js: per user
// + project, owner / scope, project scope written by an admin, file export / import); its settings carry every Gantt display key AND the c01
// table state (`tables`: column set, titles, widths, structure per table view; `sorts`; `filterDef`: the F24 filter definition), so one layout
// reproduces the Gantt and every table. normalizeSettings keeps unknown keys, so the Gantt panel and older layouts load these records unchanged.
import { structuresAvailable } from '../../analysis/gantt/filters.ts';
import { listCodeTypes } from '../../analysis/codes/activityCodes.ts';
import { extOf } from './userFields.js';
import { ZOOMS, ZOOM_PPD } from '../../analysis/gantt/settings.js';

export interface ObjectViewSpec {
  id: 'act' | 'res' | 'mat';
  table: string | null;
}

export interface ObjectViewOption extends ObjectViewSpec {
  available: boolean;
  reason: string;
}

export interface StructureOption {
  id: string;
  label: string;
  type: string;
  available: boolean;
  reason: string;
  tableOnly?: boolean;
}

export interface LayoutContentChip {
  k: string;
  label: string;
}

export interface LayoutManagerRow {
  id: string;
  name: string;
  owner: string;
  scope: string;
  project: string;
  lastUsed: number | null;
  mine: boolean;
  shared: boolean;
  builtin: boolean;
}

export const OBJECT_VIEWS: readonly ObjectViewSpec[] = [{ id: 'act', table: 'activities' }, { id: 'res', table: 'assignments' }, { id: 'mat', table: null }];

/** Object views with availability: Materials only when the project has materials. */
export function objectViews(project: any): ObjectViewOption[] {
  const mat = (project.materials || []).length > 0;
  return OBJECT_VIEWS.map(v => ({ ...v, available: v.id !== 'mat' || mat, reason: v.id === 'mat' && !mat ? 'no materials in this project' : '' }));
}

/** Structures (row grouping): WBS, OBS (main resource), activity code, every enumerated user field; RBS / MBS listed disabled with the reason. */
export function structures(project: any): StructureOption[] {
  const av = structuresAvailable(project), ext = extOf(project);
  const out: StructureOption[] = [
    { id: 'wbs', label: 'WBS 1 (Code: struct_main)', type: 'WBS', available: av.wbs, reason: av.wbs ? '' : 'no WBS in this project' },
    { id: 'obs', label: 'OBS 1 (Code: struct_obs)', type: 'OBS', available: av.obs, reason: av.obs ? '' : 'no resource demand' },
    { id: 'code', label: 'Code: activity code', type: 'activity code', available: av.code, reason: av.code ? '' : 'no activity codes' },
    { id: 'responsible', label: 'Responsible / Contractor', type: 'responsible', available: true, reason: '', tableOnly: true },
  ];
  for (const ct of listCodeTypes(project)) {
    out.push({ id: 'code.' + ct.name, label: 'Code: ' + ct.name, type: 'activity code', available: true, reason: '', tableOnly: true });
  }
  for (const d of ext.fields.filter((f: any) => f.type === 'enum')) {
    const used = Object.values<any>(ext.values).some(r => r[d.code] != null && r[d.code] !== '');
    out.push({ id: 'uf.' + d.code, label: 'Code: ' + d.name, type: 'user field', available: used, reason: used ? '' : 'no field values', tableOnly: true });
  }
  out.push({ id: 'rbs', label: 'RBS 1 (Code: struct_rbs)', type: 'RBS', available: false, reason: 'resource breakdown structures are not part of the day-grid model' });
  out.push({ id: 'mbs', label: 'MBS 1', type: 'materials', available: false, reason: (project.materials || []).length ? 'material breakdown is not modelled' : 'no materials' });
  return out;
}

/** Deepest WBS level (1 when the project has no WBS). */
export function maxLevel(project: any): number {
  let m = lvOf.get(project.activities);
  if (!m) { m = 1; for (const a of project.activities) if (a.wbs) m = Math.max(m, a.wbs.split(' / ').length); lvOf.set(project.activities, m); }
  return m;
}
const lvOf = new WeakMap<object, number>(); // per activities array (an edit makes a new one): the selector bar renders on every Gantt scroll frame (IMP-007)
/** The phase the bar names: the selected activity's phase, else the phase working at the data date, else the first phase. */
export function currentPhase(project: any, cpm: any, selected?: string | null, byId?: Map<string, any> | null): string {
  const sel = selected && (byId ? byId.get(selected) : project.activities.find((a: any) => a.id === selected));
  if (sel && sel.wbs) return sel.wbs;
  const dd = project.dataDate | 0;
  if (cpm && cpm.S) { const at = project.activities.find((a: any) => a.wbs && cpm.S[a.id] <= dd && cpm.F[a.id] > dd); if (at) return at.wbs; }
  const first = project.activities.find((a: any) => a.wbs); return first ? first.wbs : '';
}
/** Time scale steps for the slider: the zoom presets from fine to coarse; arrows move one step. */
export const SCALE: Array<{ id: string; ppd: number }> = ZOOMS.map((z: string) => ({ id: z, ppd: (ZOOM_PPD as Record<string, number>)[z] }));
export const scaleIndex = (zoom: string): number => Math.max(0, SCALE.findIndex(s => s.id === zoom));

/** What a layout stores, for the chips of the manager. */
export function layoutContents(settings: any): LayoutContentChip[] {
  const s = settings || {}, out: LayoutContentChip[] = [];
  const t: Record<string, any> = s.tables || {};
  for (const [view, tb] of Object.entries(t)) if (tb && tb.cols) out.push({ k: 'columns', label: view + ': ' + tb.cols.length + ' columns' });
  if (Object.values(t).some(tb => tb && tb.cols && tb.cols.some((c: any) => c.w))) out.push({ k: 'widths', label: 'widths' });
  if (Object.values(t).some(tb => tb && tb.cols && tb.cols.some((c: any) => c.title))) out.push({ k: 'titles', label: 'renamed columns' });
  if (s.sorts && Object.values(s.sorts).some(Boolean)) out.push({ k: 'sort', label: 'sort' });
  if (s.filterDef) out.push({ k: 'filter', label: 'filter ' + (s.filterDef.name || '') });
  out.push({ k: 'structure', label: 'structure ' + (s.structure || 'wbs').toUpperCase() });
  if (s.expandLevel != null) out.push({ k: 'level', label: 'level ' + s.expandLevel });
  if ((s.panels || []).length) out.push({ k: 'panes', label: 'lower panes ' + s.panels.map((e: any) => (typeof e === 'string' ? e : (e && e.desc && e.desc.title) || 'pane')).join(', ') }); // a pane is a key or { desc } (DSH step 3)
  if (s.colorPreset && s.colorPreset !== 'none') out.push({ k: 'colours', label: 'colours ' + s.colorPreset });
  out.push({ k: 'scale', label: 'time scale ' + (s.zoom || 'week') });
  return out;
}

/** The settings a layout saves: the Gantt keys (app.gtSettingsNow) plus the tables, sorts and the filter definition. */
export function layoutSettings(ganttSettings: Record<string, any>, tables?: Record<string, any> | null, sorts?: Record<string, any> | null, filterDef?: any): Record<string, any> {
  return { ...ganttSettings, tables: tables || {}, sorts: sorts || {}, filterDef: filterDef || null };
}
/** Rows of the layout manager: name, owner, scope, project, last used (per user, from the prefs map id -> ms). */
export function managerRows(layouts: any[], lastUsed: any, user: string): LayoutManagerRow[] {
  return layouts.map(l => ({ id: l.id, name: l.name, owner: l.builtin ? 'system' : l.owner, scope: l.builtin ? 'built-in' : l.scope, project: l.builtin ? 'all' : (l.project || ''), lastUsed: (lastUsed || {})[l.id] || null, mine: !l.builtin && l.scope === 'user' && l.owner === user, shared: !l.builtin && l.scope === 'project', builtin: !!l.builtin }));
}
