// The detail strip of the inspector (PlanLab GNT-013): the eleven tabs and their keyboard order, and the Codes tab. Loaded with the lazy
// inspector body only. Activity codes are the ones an XER import kept on the project (workspace/logic/importWizard.js xerUserData):
//   project.ext.F16 = { codeTypes: [{ id, name, values: [short name] }], codes: { <activityId>: { <code type name>: <short name> } } }
// and the soft code of the built-in projects (a.codes = [name, short], the Gantt's "by code" grouping), listed first under type ''.
// Pure: an edit returns an edited COPY of the project for api.commit (one undo step, like every other inspector edit).
import { applyProps } from './activityProps.ts';
import { keptCounts } from '../../agent/agent.ts';

export type InspectorDetailTab = 'general' | 'status' | 'resources' | 'preds' | 'succs' | 'trace' | 'notes' | 'codes' | 'udfs' | 'tags' | 'expect';

export interface ActivityCodeRow {
  type: string;
  value: string;
  options: string[];
}

export type SetCodeResult =
  | { ok: true; project: any; label: string; same: boolean }
  | { ok: false; error: 'code' | 'role' | 'commit'; detail?: string };

export interface InspectorCodeApi {
  role: () => string;
  project: () => any;
  commit: (project: any, label: string) => { ok?: boolean; error?: string } | null | undefined;
}

export const DETAIL: readonly InspectorDetailTab[] = ['general', 'status', 'resources', 'preds', 'succs', 'trace', 'notes', 'codes', 'udfs', 'tags', 'expect'];
/** The tab an arrow key, Home or End moves to from `cur` (the row wraps); null for any other key. */
export function nextDetail(cur: InspectorDetailTab, key: string): InspectorDetailTab | null {
  const i = DETAIL.indexOf(cur), n = DETAIL.length;
  const j = key === 'ArrowRight' ? i + 1 : key === 'ArrowLeft' ? i - 1 : key === 'Home' ? 0 : key === 'End' ? n - 1 : null;
  return j == null ? null : DETAIL[(j + n) % n];
}

const softOf = (a: { codes?: string[] }): string => (a.codes || [])[1] || (a.codes || [])[0] || '';
/** One row per code type of the project: [{ type, value, options }]; value '' = not assigned, options = the values of that type. */
export function codeRows(project: any, id: string): ActivityCodeRow[] {
  const a = project && project.activities.find((x: { id: string }) => x.id === id);
  if (!a) return [];
  const k = (project.ext && project.ext.F16) || {}, all: Record<string, Record<string, string>> = k.codes || {};
  const by = new Map<string, Set<string>>((k.codeTypes || []).map((t: { name: string; values?: string[] }) => [t.name, new Set(t.values || [])]));
  for (const c of Object.values(all)) for (const [t, v] of Object.entries(c)) { if (!by.has(t)) by.set(t, new Set()); if (v !== '') by.get(t)!.add(v); }
  const soft = [...new Set<string>(project.activities.map(softOf).filter(Boolean))].sort();
  return [...(soft.length ? [{ type: '', value: softOf(a), options: soft }] : []), ...[...by].map(([type, s]) => ({ type, value: (all[id] || {})[type] || '', options: [...s].sort() }))];
}
/** Assign, change or clear ('') one code value. -> { ok: true, project, label, same } | { ok: false, error: 'code' } (unknown activity, type or value). */
export function setCode(project: any, id: string, type: string, raw: unknown): SetCodeResult {
  const row = codeRows(project, id).find(r => r.type === type), v = String(raw == null ? '' : raw);
  if (!row || (v !== '' && !row.options.includes(v))) return { ok: false, error: 'code' };
  const label = id + ' code ' + (type ? type + ' ' : '') + (row.value || 'none') + ' to ' + (v || 'none');
  if (v === row.value) return { ok: true, same: true, project, label };
  if (!type) return { ok: true, same: false, project: applyProps(project, id, { typeCode: v }).project, label }; // the soft code: the F01 "Type code" edit
  const k = project.ext.F16, codes: Record<string, Record<string, string>> = { ...k.codes, [id]: { ...(k.codes || {})[id] } };
  if (v) codes[id][type] = v; else delete codes[id][type];
  if (!Object.keys(codes[id]).length) delete codes[id];
  return { ok: true, same: false, project: { ...project, ext: { ...project.ext, F16: keptCounts({ ...k, codes }) } }, label };
}
/** The whole edit: a read-only role is refused, a valid change goes through api.commit. -> setCode's result, or { ok: false, error: 'role' | 'commit', detail }. */
export function commitCode(api: InspectorCodeApi, id: string, type: string, raw: unknown): SetCodeResult {
  if (api.role() === 'viewer') return { ok: false, error: 'role' };
  const r = setCode(api.project(), id, type, raw);
  if (!r.ok || r.same) return r;
  const res = api.commit(r.project, r.label);
  return res && res.ok ? r : { ok: false, error: 'commit', detail: (res && res.error) || '' };
}
