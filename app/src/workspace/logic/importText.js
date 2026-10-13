// A-04 F4 "Import from text": pasted lines (ID, Name, Duration) become new activities. Pure: no React, no DOM.
// The cells are written through tableEngine.editCell, the same rules as a typed or pasted F09 cell (no path stores what the property dialog refuses);
// a line that fails is shown with its reason and left out, the rest are added to a copy of the project (the caller commits it as one undo step).
// ASSUMED: Spider's own F4 layout is not documented, this dialog is our design: fixed columns ID, Name, Duration (working days); new activities go to
//   the end of the list without links; an empty duration takes the project default; at most 2000 lines.
import { cloneProject, defaultNewActivity } from './projectEdit.js';
import { editCell } from './tableEngine.js';

export const SEPARATORS = { tab: '\t', semicolon: ';', comma: ',' };
export const MAX_LINES = 2000;

/** The lines of the pasted text with their 1-based line number in the text (blank lines are dropped, the header line is skipped when asked). */
export function splitLines(text, sep = 'tab', header = false) {
  const ch = SEPARATORS[sep] || SEPARATORS.tab;
  const all = String(text == null ? '' : text).replace(/\r/g, '').split('\n').map((s, i) => ({ line: i + 1, raw: s })).filter(l => l.raw.trim() !== '');
  return (header ? all.slice(1) : all).map(l => ({ line: l.line, cells: l.raw.split(ch).map(c => c.trim()) }));
}

/**
 * Check every line against a copy of the project and add the good ones.
 * Returns { rows: [{ line, id, name, dur, ok, error }], project (with the ok lines added), ready (how many), tooMany, total }.
 * error is a plain English reason from the shared rules (the dialog shows it as it is, like an F09 cell error).
 */
export function parseImport(project, text, { sep = 'tab', header = false, ctx = {} } = {}) {
  const lines = splitLines(text, sep, header), tooMany = lines.length > MAX_LINES;
  let p = cloneProject(project);
  const seen = new Map(), rows = [];
  for (const { line, cells } of tooMany ? [] : lines) {
    const [id = '', name = '', dur = ''] = cells, row = { line, id, name, dur, ok: false, error: '' };
    rows.push(row);
    if (!id) { row.error = 'ID is empty'; continue; }
    if (p.activities.some(a => a.id === id)) { row.error = seen.has(id) ? 'ID repeats line ' + seen.get(id) : 'ID already exists in the project'; continue; }
    const act = defaultNewActivity(p, { id, name: name || undefined });
    const q = { ...p, activities: [...p.activities, act] };
    let r = editCell('activities', q, id, 'name', name, ctx);
    if (!r.error && dur !== '') r = editCell('activities', r.project, id, 'dur', dur, ctx);
    if (r.error) { row.error = r.error; continue; }
    p = r.project; row.ok = true; seen.set(id, line);
  }
  const ready = rows.filter(r => r.ok).length;
  return { rows, project: p, ready, tooMany, total: lines.length };
}
