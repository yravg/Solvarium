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
import { unitsForAssign } from '../../analysis/alice/assignDefault.js';

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function codeTypes(project) {
  const codes = (project && project.ext && project.ext.F16 && project.ext.F16.codes) || {}, by = new Map();
  for (const a of project.activities || []) {
    if (!(a.dur > 0)) continue;
    for (const [type, raw] of Object.entries(codes[a.id] || {})) {
      const value = raw == null ? '' : String(raw).trim();
      if (!value) continue;
      if (!by.has(type)) by.set(type, new Map());
      const vals = by.get(type);
      if (!vals.has(value)) vals.set(value, []);
      vals.get(value).push(a.id);
    }
  }
  return [...by].sort((x, y) => cmp(x[0], y[0])).map(([type, vals]) => ({ type, values: [...vals].sort((x, y) => cmp(x[0], y[0])).map(([value, ids]) => ({ value, ids })) }));
}

export function loadByCode(project, type, picks) {
  const t = codeTypes(project).find(x => x.type === type);
  if (!t) return { error: 'type' };
  const chosen = t.values.filter(v => picks && picks[v.value] && picks[v.value].rid);
  if (!chosen.length) return { error: 'empty' };
  let p = project, added = 0, skipped = 0;
  const byValue = [];
  for (const v of chosen) {
    const { rid, units } = picks[v.value], res = (p.resources || []).find(r => r.id === rid);
    if (!res) return { error: 'unknown' };
    const n = unitsForAssign(res, units, { whole: true });
    if (n == null) return { error: 'units' };
    const r = RM.addAssignmentToGroup(p, v.ids, rid, n);
    if (r.error === 'exists') { skipped += v.ids.length; byValue.push({ value: v.value, added: 0, skipped: v.ids.length }); continue; }
    if (r.error) return { error: r.error };
    p = r.project; added += r.added; skipped += r.skipped; byValue.push({ value: v.value, added: r.added, skipped: r.skipped });
  }
  return added ? { project: p, added, skipped, byValue } : { error: 'exists' };
}
