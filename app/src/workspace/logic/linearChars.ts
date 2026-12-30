// Linear characteristics reference book (Spider help idx 525): a value given for a stretch of the linear object (from..to, e.g. km) is shared out to the
// activities by the length of their Start Location .. End Location that lies inside the stretch. Rows are stored on the project (ext.F72.linear) and the shares
// are written as an F72 grid field named after the characteristic (ext.F72.fields[CHAR].values), so the Time-location chart and its field catalog read them.
//   share of a stretch = value x overlap(activity span, stretch) / stretch length
// An activity at one point (Start = End) has no length and gets nothing; it is listed in `skipped`. Nothing here touches the schedule or the engine.
import { extOf, withExt } from './resModel.js';
import { setupOf, fieldValue } from './lob.ts';

export interface LinearCharRow {
  char: string;
  from: number;
  to: number;
  value: number;
}

export interface LinearCharInput {
  char?: unknown;
  from?: unknown;
  to?: unknown;
  value?: unknown;
}

export type CheckCharResult = { row: LinearCharRow; error?: undefined } | { error: string; row?: undefined };

export interface DistributeResult {
  values: Record<string, Record<string, number>>;
  skipped: string[];
}

export interface ApplyCharsResult<P = Record<string, unknown>> {
  project: P;
  fields: string[];
  skipped: string[];
}

const num = (v: unknown): number | null => (v === '' || v == null ? null : Number.isFinite(+(v as number)) ? +(v as number) : null);
export const readChars = (project: Record<string, unknown>): LinearCharRow[] =>
  (((extOf(project, 'F72') || {}) as { linear?: LinearCharRow[] }).linear || []).map(r => ({ ...r }));

/** { char, from, to, value } checked: a code, from < to, a number; -> { row } | { error } */
export function checkChar(r: LinearCharInput | null | undefined): CheckCharResult {
  const char = String((r && r.char) || '').trim(), from = num(r && r.from), to = num(r && r.to), value = num(r && r.value);
  if (!char) return { error: 'a characteristic needs a code' };
  if (from == null || to == null || to <= from) return { error: 'the stretch needs a From and a To location, To above From' };
  if (value == null) return { error: 'the value must be a number' };
  return { row: { char, from, to, value } };
}

/** the share of every activity, per characteristic: { values: { CHAR: { actId: number } }, skipped: [actId] } */
export function distribute(project: { activities: Array<{ id: string; [key: string]: unknown }>; [key: string]: unknown }): DistributeResult {
  const ext = { F72: extOf(project, 'F72') || {} }, setup = setupOf(ext) as { xStart: string; xFinish: string }, chars = readChars(project);
  const values: Record<string, Record<string, number>> = {}, skipped: string[] = [];
  for (const a of project.activities) {
    const xs = num(fieldValue(project, a, setup.xStart, ext)), xf = num(fieldValue(project, a, setup.xFinish, ext));
    if (xs == null || xf == null) continue;
    const lo = Math.min(xs, xf), hi = Math.max(xs, xf);
    if (hi <= lo) { skipped.push(a.id); continue; }
    for (const c of chars) {
      const ov = Math.min(hi, c.to) - Math.max(lo, c.from);
      if (ov > 0) { const m = values[c.char] || (values[c.char] = {}); m[a.id] = (m[a.id] || 0) + c.value * ov / (c.to - c.from); }
    }
  }
  return { values, skipped };
}

/** write the shares as F72 grid fields (one per characteristic; the activities with no share are cleared). -> { project, fields, skipped } */
export function applyChars<P extends { activities: Array<{ id: string; [key: string]: unknown }>; [key: string]: unknown }>(project: P): ApplyCharsResult<P> {
  const { values, skipped } = distribute(project);
  const f72 = (extOf(project, 'F72') || {}) as { fields?: Record<string, { name?: string; values?: Record<string, number>; [key: string]: unknown }>; [key: string]: unknown };
  const fields: Record<string, { name?: string; values?: Record<string, number>; [key: string]: unknown }> = { ...(f72.fields || {}) };
  const codes = new Set(readChars(project).map(c => c.char));
  for (const k of codes) fields[k] = { ...(fields[k] || {}), name: (fields[k] && fields[k].name) || k, values: Object.fromEntries(Object.entries(values[k] || {}).map(([id, v]) => [id, Math.round(v * 1e6) / 1e6])) };
  return { project: withExt(project, 'F72', { ...f72, fields }) as P, fields: [...codes], skipped };
}
