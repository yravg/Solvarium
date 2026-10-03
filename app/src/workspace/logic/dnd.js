// Drag and drop everywhere (U07): the pure rules behind the drag layer (workspace/quick/DndLayer.jsx). A drop is one edit through the one commit
// path, so it is one undo step; each rule says why a drop is refused (viewer role, a milestone cannot carry a crew, a loop) so the cursor and the
// tooltip can say it. Nothing here touches the DOM or the engine's maths: durations and links reuse logic/selectionOps.js and the engine's calendars.
import { addLink } from './selectionOps.js';

// ---------- files ----------
// What a dropped schedule file is, from its name and first bytes (the same sniffing state/io.js importFile does): the toast names it
// right after the drop, the import preview then shows the same badge. head = the first bytes as a Uint8Array.
export const FORMATS = {
  XLSX: 'Excel workbook (.xlsx / .xlsm)', XER: 'Primavera P6 XER', P6XML: 'Primavera P6 XML', MSPXML: 'Microsoft Project XML', SPJ: 'Spider Project JSON', SM: 'PSPLIB .sm',
};
export function detectFormat(name, head) {
  const ext = String(name || '').toLowerCase().split('.').pop();
  const b = head || new Uint8Array(0);
  const text = new TextDecoder('latin1').decode(b.subarray(0, 4096)).trimStart();
  let kind;
  if ((b[0] === 0x50 && b[1] === 0x4B) || ext === 'xlsx' || ext === 'xlsm') kind = 'XLSX';
  else if (text.startsWith('ERMHDR') || ext === 'xer') kind = 'XER';
  else if (text.startsWith('<') || ext === 'xml') kind = /schemas\.microsoft\.com\/project/i.test(text) ? 'MSPXML' : 'P6XML';
  else if (text.startsWith('{') || text.startsWith('[') || ext === 'json') kind = 'SPJ';
  else kind = 'SM';
  return { kind, label: FORMATS[kind], ext };
}

// ---------- rows: re-order and re-parent ----------
const unchanged = (project, note) => ({ project, changed: 0, note });
const orderOf = (p, ids) => { const s = new Set(ids); return p.activities.filter(a => s.has(a.id)); };

// Move the rows `ids` before / after the row `targetId`; they join the target's WBS phase (re-parent) when it differs.
// where: 'before' | 'after'. Refused when the target is one of the moved rows.
export function moveRows(project, ids, targetId, where = 'before') {
  const moved = orderOf(project, ids);
  if (!moved.length) return unchanged(project, 'none');
  if (moved.some(a => a.id === targetId)) return unchanged(project, 'self');
  const target = project.activities.find(a => a.id === targetId);
  if (!target) return unchanged(project, 'missing');
  const rest = project.activities.filter(a => !moved.includes(a));
  const at = rest.indexOf(target) + (where === 'after' ? 1 : 0);
  const wbs = target.wbs;
  const placed = moved.map(a => (wbs !== undefined && (a.wbs || '') !== (wbs || '') ? { ...a, wbs } : a));
  const acts = [...rest.slice(0, at), ...placed, ...rest.slice(at)];
  const same = acts.every((a, i) => a === project.activities[i] || (a.id === project.activities[i].id && a.wbs === project.activities[i].wbs));
  return same ? unchanged(project, 'same') : { project: { ...project, activities: acts }, changed: moved.length, note: '' };
}

// Drop rows onto a phase: they take its WBS name and go to the end of that phase.
export function reparentRows(project, ids, wbs) {
  const moved = orderOf(project, ids);
  if (!moved.length) return unchanged(project, 'none');
  const name = String(wbs || '');
  if (!name) return unchanged(project, 'nophase');
  const rest = project.activities.filter(a => !moved.includes(a));
  let last = -1; rest.forEach((a, i) => { if ((a.wbs || '') === name) last = i; });
  const placed = moved.map(a => ((a.wbs || '') === name ? a : { ...a, wbs: name }));
  const acts = last < 0 ? [...rest, ...placed] : [...rest.slice(0, last + 1), ...placed, ...rest.slice(last + 1)];
  const same = acts.every((a, i) => a.id === project.activities[i].id && (a.wbs || '') === (project.activities[i].wbs || ''));
  return same ? unchanged(project, 'same') : { project: { ...project, activities: acts }, changed: moved.length, note: '' };
}

// The keyboard alternative of a row drag: one row up (-1) or down (+1) past its nearest unselected neighbour.
export function stepRows(project, ids, dir) {
  const sel = new Set(ids), acts = project.activities;
  const idx = acts.map((a, i) => (sel.has(a.id) ? i : -1)).filter(i => i >= 0);
  if (!idx.length) return unchanged(project, 'none');
  let nb = null;
  if (dir < 0) { for (let i = idx[0] - 1; i >= 0; i--) if (!sel.has(acts[i].id)) { nb = acts[i]; break; } } else { for (let i = idx[idx.length - 1] + 1; i < acts.length; i++) if (!sel.has(acts[i].id)) { nb = acts[i]; break; } }
  if (!nb) return unchanged(project, 'edge');
  return moveRows(project, ids, nb.id, dir < 0 ? 'before' : 'after');
}

// ---------- the drop rules ----------
// kind: 'res' (a resource chip), 'rows' (rows being moved), 'file'. target: { id?, group?, milestone? }.  -> { ok, reason }
export function dropRule({ kind, canEdit, target = {}, sourceIds = [] }) {
  if (!canEdit) return { ok: false, reason: 'viewer' };
  if (kind === 'file') return { ok: true, reason: '' };
  if (kind === 'res') {
    if (target.group) return { ok: false, reason: 'phase' };
    if (!target.id) return { ok: false, reason: 'notarget' };
    if (target.milestone) return { ok: false, reason: 'milestone' };
    return { ok: true, reason: '' };
  }
  if (kind === 'rows') {
    if (target.id && sourceIds.includes(target.id)) return { ok: false, reason: 'self' };
    if (!target.id && !target.group) return { ok: false, reason: 'notarget' };
    return { ok: true, reason: '' };
  }
  return { ok: false, reason: 'notarget' };
}

// Which half of a row the pointer is in decides before / after.
export const halfOf = (y, top, height) => (y < top + height / 2 ? 'before' : 'after');

// ---------- bar edge drag (duration) ----------
// The new duration in working days when the finish edge of `id` is dragged `dxDays` calendar days (day grid): the working days of the
// activity's own calendar between its early start and the new finish. At least 1 (a milestone stays a milestone: dur 0 is not draggable).
export function durationFromDrag(project, E, cpm, id, dxDays) {
  const a = project.activities.find(x => x.id === id);
  if (!a || !(a.dur > 0) || !cpm || cpm.ES[id] == null) return null;
  const cal = project.calendars[a.cal || project.defaultCal] || project.calendars[project.defaultCal];
  const target = Math.round(cpm.EF[id] + dxDays);
  return Math.max(1, E.wdBetween(cal, cpm.ES[id], target));
}

// ---------- link handle drag ----------
// Modifier -> link type: none FS, Shift SS, Alt FF, Shift+Alt SF.
export const linkTypeFor = (m = {}) => (m.shift && m.alt ? 'SF' : m.shift ? 'SS' : m.alt ? 'FF' : 'FS');
// The link a handle drop would make, or the reason it is refused ('same' | 'exists' | 'loop' | 'missing').
export function linkPreview(project, from, to, type) {
  const r = addLink(project, from, to, type, 0);
  return r.ok ? { ok: true, reason: '', project: r.project } : { ok: false, reason: r.reason, project };
}
