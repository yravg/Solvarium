// F22 context-menu commands that reuse the logic of other screens: Paste / Cut / Fill / Fill down / Clear / Filter by value (F26 bulk editing, F09 table
// engine), New phase / Exclude / Enclose (F21 structures, F26 phases) and Add to Performance Input (F34). Pure: every plan returns the EDITED project and
// a label (the caller commits it through wsCommit: one undo step), or { ok: false, reason, text? } with the reason the menu shows.
//
//   cellKeyOf(columnKey)                          the table field behind a Gantt column (null = none)
//   planPaste / planCut                           clipboard rows (bulkEdit.copyRows payload) after / out of an activity
//   planFill(project, order, id, key, { scope })  'row': the value of the row above into this row; 'column': this row's value down its phase
//   planClear(project, id, key)                   empty one cell, through the same rules as the property dialog
//   planFilterValue(project, id, key)             the activities that share this cell's value -> { ids, label } (the Gantt focus filter)
//   planNewPhase / planExclude / planEnclose      structure commands on the day grid's WBS paths
//   planAddToPerformance(project, id)             list the activity in the F34 input
import { copyRows, pasteRows, fill, newPhase } from './bulkEdit.js';
import { catalog, editCell, editText, valueOf, formatValue } from './tableEngine.js';
import { moveActivities, enclose } from './structures.js';
import { readRecord, withRecord } from './perfInput.js';
import { planDelete, cellKeyOf } from './ganttEdit.js';
export { cellKeyOf, copyRows };


const act = (project, id) => project.activities.find(a => a.id === id);
const field = (project, key, ctx) => catalog('activities', project, ctx).find(f => f.key === key);
const text = (f, a, project, ctx) => formatValue(f, valueOf(f, a, {}), ctx);

export function planPaste(project, payload, afterId, o = {}) {
  if (o.role === 'viewer') return { ok: false, reason: 'viewer' };
  if (!payload || !payload.acts || !payload.acts.length) return { ok: false, reason: 'noclip' };
  const r = pasteRows(project, payload, afterId, { sameLevel: true });
  return { ok: true, edited: r.project, ids: r.ids, label: 'Paste ' + r.ids.join(', ') };
}

export function planCut(project, id, o = {}) {
  if (!act(project, id)) return { ok: false, reason: 'missing' };
  const del = planDelete(project, id, o);
  return del.ok ? { ...del, clip: copyRows(project, [id]), label: 'Cut ' + id } : del;
}

export function planFill(project, order, id, key, o = {}, ctx = {}) {
  if (o.role === 'viewer') return { ok: false, reason: 'viewer' };
  const f = field(project, key, ctx), a = act(project, id), i = order.indexOf(id);
  if (!a || i < 0) return { ok: false, reason: 'missing' };
  if (!f || !f.editable) return { ok: false, reason: 'cell' };
  let src, targets;
  if (o.scope === 'column') {
    src = a; targets = [];
    for (const x of order.slice(i + 1)) { const b = act(project, x); if (b && (b.wbs || '') === (a.wbs || '')) targets.push(x); }
  } else {
    if (i === 0) return { ok: false, reason: 'first' };
    src = act(project, order[i - 1]); targets = [id];
    if (!src) return { ok: false, reason: 'missing' };
  }
  const value = editText(f, src, project, ctx);
  const todo = targets.filter(x => editText(f, act(project, x), project, ctx) !== value);
  if (!todo.length) return { ok: false, reason: 'unchanged' };
  const r = fill('activities', project, todo, key, value, ctx);
  if (r.errors.length && !r.changed) return { ok: false, reason: 'cell', text: r.errors[0] };
  return { ok: true, edited: r.project, changed: r.changed, errors: r.errors, label: 'Fill ' + f.name + ' ' + (o.scope === 'column' ? id + ' down' : id) };
}

export function planClear(project, id, key, o = {}, ctx = {}) {
  if (o.role === 'viewer') return { ok: false, reason: 'viewer' };
  const f = field(project, key, ctx), a = act(project, id);
  if (!a) return { ok: false, reason: 'missing' };
  if (!f || !f.editable) return { ok: false, reason: 'cell' };
  if (editText(f, a, project, ctx) === '') return { ok: false, reason: 'unchanged' };
  const r = editCell('activities', project, id, key, '', ctx);
  if (r.error) return { ok: false, reason: 'cell', text: r.error };
  return { ok: true, edited: r.project, label: 'Clear ' + f.name + ' ' + id };
}

export function planFilterValue(project, id, key, ctx = {}, o = {}) {
  const f = key ? field(project, key, ctx) : null, a = act(project, id);
  if (!a || (!f && !(o.texts && o.texts.has(a.id)))) return { ok: false, reason: 'cell' };
  const valOf = (x) => { const t = o.texts && o.texts.get(x.id); return t !== undefined ? t : (f ? text(f, x, project, ctx) : ''); };
  const v = valOf(a);
  const ids = project.activities.filter(x => valOf(x) === v).map(x => x.id);
  const name = (f && f.name) || o.label || String(key || '');
  return { ok: true, ids, value: v, label: name + ' = ' + (v === '' ? '(empty)' : v) };
}

export function planNewPhase(project, o = {}) {
  if (o.role === 'viewer') return { ok: false, reason: 'viewer' };
  let anchor = o.id && act(project, o.id) ? o.id : null;
  if (!anchor && o.wbs) { const last = [...project.activities].reverse().find(a => (a.wbs || '') === o.wbs || String(a.wbs || '').startsWith(o.wbs + ' / ')); anchor = last ? last.id : null; }
  const r = newPhase(project, anchor, o.below ? 'below' : 'same');
  return { ok: true, edited: r.project, id: r.id, wbs: r.wbs, label: 'New phase ' + r.wbs };
}

export function planExclude(project, id, o = {}) {
  if (o.role === 'viewer') return { ok: false, reason: 'viewer' };
  const a = act(project, id);
  if (!a) return { ok: false, reason: 'missing' };
  if (!a.wbs) return { ok: false, reason: 'nophase' };
  const r = moveActivities(project, [id], '');
  return r.error ? { ok: false, reason: 'cell', text: r.error } : { ok: true, edited: r.project, label: 'Exclude ' + id };
}

export function planEnclose(project, id, o = {}) {
  if (o.role === 'viewer') return { ok: false, reason: 'viewer' };
  if (!act(project, id)) return { ok: false, reason: 'missing' };
  const r = enclose(project, { ids: [id] });
  return r.error ? { ok: false, reason: 'cell', text: r.error } : { ok: true, edited: r.project, label: 'Enclose ' + id };
}

export function planAddToPerformance(project, id, o = {}) {
  if (o.role === 'viewer') return { ok: false, reason: 'viewer' };
  if (!act(project, id)) return { ok: false, reason: 'missing' };
  const rec = readRecord(project);
  if (rec.input.ids.includes(id)) return { ok: false, reason: 'already' };
  return { ok: true, edited: withRecord(project, { ...rec, input: { ...rec.input, ids: [...rec.input.ids, id] } }), label: 'Add ' + id + ' to Performance Input' };
}

/** the text the cell editor starts with (null: the cell is computed, it cannot be edited) */
export function cellText(project, id, key, ctx = {}) {
  const f = key && field(project, key, ctx), a = act(project, id);
  return f && f.editable && a ? editText(f, a, project, ctx) : null;
}
export function fieldOf(project, key, ctx = {}) {
  return key ? field(project, key, ctx) : null;
}
export function fastFieldText(f, a, project, ctx = {}) {
  return f && a ? text(f, a, project, ctx) : '';
}
export function displayedText(project, id, key, ctx = {}) {
  const f = key && field(project, key, ctx), a = act(project, id);
  return f && a ? text(f, a, project, ctx) : '';
}
/** F2 on a cell: the typed text through the same rules as the property dialog */
export function planCellEdit(project, id, key, value, o = {}, ctx = {}) {
  if (o.role === 'viewer') return { ok: false, reason: 'viewer' };
  if (!act(project, id)) return { ok: false, reason: 'missing' };
  const r = editCell('activities', project, id, key, value, ctx);
  return r.error ? { ok: false, reason: 'cell', text: r.error } : { ok: true, edited: r.project, label: 'Edit ' + key + ' ' + id };
}
