// W04 resource load by activity code (ALICE workflow W04, G45). Pure: no React, never mutates, returns a NEW project or { error }.
//
// codeTypes(project) -> [{ type, values: [{ value, ids }] }]   activity code types and the work activities (dur > 0) holding each value,
//   read from project.ext.F16.codes[activityId][type] (what the P6 import keeps). Types and values are sorted by name; ids keep schedule order.
//   ASSUMED: a zero-duration activity is a milestone, not work, so it is never loaded (same rule as resourceLevel.js).
// loadByCode(project, type, picks) -> { project, added, skipped, byValue: [{ value, added, skipped }] } | { error }
//   picks = { [value]: { rid, units } }. units '' takes the resource's default units (def_qty_per_hr, assignDefault.js) and is refused
//   when there is none; a typed number is kept. Each value goes through resModel.addAssignmentToGroup, so an activity that already has the
//   resource is skipped. Errors: 'type' (unknown code type), 'empty' (no value picked), 'unknown' (resource), 'units', 'exists' (nothing new).
import * as RM from './resModel.js';
import { unitsForAssign } from '../../analysis/alice/assignDefault.ts';

export interface CodeValueGroup {
  value: string;
  ids: string[];
}

export interface CodeTypeGroup {
  type: string;
  values: CodeValueGroup[];
}

export interface CodeLoadPick {
  rid: string;
  units?: string | number;
}

export interface CodeLoadByValue {
  value: string;
  added: number;
  skipped: number;
}

export type LoadByCodeResult<P = Record<string, unknown>> =
  | { project: P; added: number; skipped: number; byValue: CodeLoadByValue[]; error?: undefined }
  | { error: string; project?: undefined; added?: number; skipped?: number; byValue?: CodeLoadByValue[] };

export interface CodeLoadProject {
  activities?: Array<{ id: string; dur: number; [key: string]: unknown }>;
  resources?: Array<{ id: string; [key: string]: unknown }>;
  ext?: { F16?: { codes?: Record<string, Record<string, unknown>> }; [key: string]: unknown };
  [key: string]: unknown;
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function codeTypes(project: CodeLoadProject | null | undefined): CodeTypeGroup[] {
  const codes = (project && project.ext && project.ext.F16 && project.ext.F16.codes) || {};
  const by = new Map<string, Map<string, string[]>>();
  for (const a of (project && project.activities) || []) {
    if (!(a.dur > 0)) continue;
    for (const [type, raw] of Object.entries(codes[a.id] || {})) {
      const value = raw == null ? '' : String(raw).trim();
      if (!value) continue;
      if (!by.has(type)) by.set(type, new Map());
      const vals = by.get(type)!;
      if (!vals.has(value)) vals.set(value, []);
      vals.get(value)!.push(a.id);
    }
  }
  return [...by].sort((x, y) => cmp(x[0], y[0])).map(([type, vals]) => ({ type, values: [...vals].sort((x, y) => cmp(x[0], y[0])).map(([value, ids]) => ({ value, ids })) }));
}

export function loadByCode<P extends CodeLoadProject>(project: P, type: string, picks: Record<string, CodeLoadPick | undefined> | null | undefined): LoadByCodeResult<P> {
  const t = codeTypes(project).find(x => x.type === type);
  if (!t) return { error: 'type' };
  const chosen = t.values.filter(v => picks && picks[v.value] && picks[v.value]!.rid);
  if (!chosen.length) return { error: 'empty' };
  let p: P = project, added = 0, skipped = 0;
  const byValue: CodeLoadByValue[] = [];
  for (const v of chosen) {
    const { rid, units } = picks![v.value]!;
    const res = (p.resources || []).find(r => r.id === rid);
    if (!res) return { error: 'unknown' };
    const n = unitsForAssign(res as never, units as string | number, { whole: true });
    if (n == null) return { error: 'units' };
    const r = RM.addAssignmentToGroup(p, v.ids, rid, n) as { project?: P; added?: number; skipped?: number; error?: string };
    if (r.error === 'exists') { skipped += v.ids.length; byValue.push({ value: v.value, added: 0, skipped: v.ids.length }); continue; }
    if (r.error) return { error: r.error };
    p = r.project as P; added += r.added || 0; skipped += r.skipped || 0; byValue.push({ value: v.value, added: r.added || 0, skipped: r.skipped || 0 });
  }
  return added ? { project: p, added, skipped, byValue } : { error: 'exists' };
}
